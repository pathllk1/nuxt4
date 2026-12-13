import { defineEventHandler, getRouterParam, readBody, createError } from 'h3';
import mongoose from 'mongoose';
import Bill from '../../../../models/Bill';
import Firm from '../../../../models/Firm';
import { requireAuthSession } from '../../../../utils/auth';
import { exportSingleBillToPdfBuffer } from '../../../../utils/accounting/pdf-export.utils';
import { formatDate } from '~~/shared/utils/date-format';
import { parseValidEmailList, resolveEntityEmail } from '~~/shared/utils/email-validation';
import {
  buildDocumentEmailContent,
  sanitizeAttachmentFilename,
} from '~~/shared/utils/mail-template';
import {
  dispatchMailWithAttachments,
  validateSmtpPayload,
} from '../../../../utils/mail-dispatch';

function formatInrAmount(val: unknown): string {
  const num = Number(val) || 0;
  return '₹ ' + new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

function getDocLabel(btype?: string): string {
  const map: Record<string, string> = {
    SALES: 'Tax Invoice',
    PROFORMA: 'Proforma Invoice',
    DELIVERY_NOTE: 'Delivery Challan',
    PURCHASE: 'Purchase Voucher',
    CREDIT_NOTE: 'Credit Note',
    DEBIT_NOTE: 'Debit Note',
  };
  return map[String(btype || '').toUpperCase()] || 'Transaction Bill';
}

export default defineEventHandler(async (event) => {
  try {
    const session = await requireAuthSession(event);
    const id = getRouterParam(event, 'id');

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw createError({ statusCode: 400, statusMessage: 'Valid Bill ID is required' });
    }

    const body = (await readBody(event)) || {};
    const smtp = validateSmtpPayload(body);

    const bill: any = await Bill.findOne({
      _id: id,
      $or: [{ firmId: session.firm_id }, { firm_id: session.firm_id as any }],
    })
      .populate('partyId')
      .lean();

    if (!bill) {
      throw createError({ statusCode: 404, statusMessage: 'Bill not found' });
    }

    if (String(bill.status || '').toUpperCase() !== 'ACTIVE') {
      throw createError({
        statusCode: 400,
        statusMessage: `Cannot email a ${String(bill.status || 'non-active').toLowerCase()} bill`,
      });
    }

    const requestedTo = parseValidEmailList(body.to);
    const resolvedPartyEmail = resolveEntityEmail(bill);
    const recipients = requestedTo.length > 0 ? requestedTo : (resolvedPartyEmail ? [resolvedPartyEmail] : []);

    if (recipients.length === 0) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Party does not have a valid email address',
      });
    }

    const firm: any = await Firm.findById(session.firm_id).lean();
    const firmName = String(firm?.name || 'Accounts Department');
    const docLabel = getDocLabel(bill.btype);
    const formattedDate = formatDate(bill.bdate, String(bill.bdate || ''));

    const pdfBuffer = await exportSingleBillToPdfBuffer(bill, firm, body.printConfig || {});
    const safeBno = sanitizeAttachmentFilename(bill.bno || 'invoice', 'invoice').replace(/\s+/g, '_');
    const attachmentName = `Invoice_${safeBno}.pdf`;

    const subject = String(body.subject || '').trim() || `${docLabel} ${bill.bno} from ${firmName}`;
    const { html, text } = buildDocumentEmailContent({
      title: `${docLabel} #${bill.bno}`,
      subtitle: `Dated ${formattedDate}`,
      firmName,
      recipientName: bill.partyName || bill.partyId?.name || 'Valued Partner',
      message: body.message,
      highlights: [
        { label: 'Document Type', value: docLabel },
        { label: 'Bill Number', value: String(bill.bno || '-') },
        { label: 'Date', value: formattedDate || '-' },
        { label: 'Party Name', value: String(bill.partyName || '-') },
        { label: 'Grand Total', value: formatInrAmount(bill.netTotal) },
      ],
      footerNote: `Please find the ${docLabel.toLowerCase()} PDF attached. Generated via ${firmName}.`,
    });

    const dispatched = await dispatchMailWithAttachments({
      session,
      smtp,
      to: recipients,
      cc: body.cc,
      subject,
      bodyHtml: html,
      bodyText: text,
      attachments: [
        {
          filename: attachmentName,
          contentType: 'application/pdf',
          content: pdfBuffer,
        },
      ],
    });

    const sentAt = new Date();
    const sentToStr = dispatched.to.join(', ');

    await (Bill as any).updateOne(
      { _id: bill._id, firmId: bill.firmId },
      {
        $set: {
          lastEmailedAt: sentAt,
          lastEmailedTo: sentToStr,
        },
        $inc: { emailCount: 1 },
        $push: {
          emailLogs: {
            $each: [
              {
                to: sentToStr,
                cc: dispatched.cc,
                subject,
                sentAt,
                sentBy: String(session.username || session.email || session._id),
                messageId: dispatched.messageId,
              },
            ],
            $slice: -20,
          },
        },
      }
    );

    return {
      success: true,
      messageId: dispatched.messageId,
      sentTo: dispatched.to,
      lastEmailedAt: sentAt.toISOString(),
    };
  } catch (error: any) {
    throw createError({
      statusCode: error?.statusCode || 500,
      statusMessage: error?.statusMessage || error?.message || 'Failed to email bill PDF',
    });
  }
});
