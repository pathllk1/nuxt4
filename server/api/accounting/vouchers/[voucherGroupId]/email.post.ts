import { defineEventHandler, readBody, createError } from 'h3';
import mongoose from 'mongoose';
import { requireAuthSession } from '../../../../utils/auth';
import { connectDB } from '../../../../plugins/mongodb';
import { buildVoucherPdfPayload } from '../../../../utils/accounting/voucher-pdf-data';
import { resolveAccountEmail } from '../../../../utils/accounting/account-email-resolver';
import { formatDate } from '~~/shared/utils/date-format';
import { parseValidEmailList } from '~~/shared/utils/email-validation';
import {
  buildDocumentEmailContent,
  sanitizeAttachmentFilename,
} from '~~/shared/utils/mail-template';
import {
  dispatchMailWithAttachments,
  validateSmtpPayload,
} from '../../../../utils/mail-dispatch';

function formatInr(val: unknown): string {
  const num = Number(val) || 0;
  return '₹ ' + new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export default defineEventHandler(async (event) => {
  try {
    await connectDB();
    const session = await requireAuthSession(event);
    const firmIdObj = new mongoose.Types.ObjectId(String(session.firm_id));

    const voucherGroupId = event.context.params?.voucherGroupId;
    if (!voucherGroupId || !voucherGroupId.trim()) {
      throw createError({ statusCode: 400, statusMessage: 'Voucher Group ID is required' });
    }

    const body = (await readBody(event)) || {};
    const smtp = validateSmtpPayload(body);

    const voucher = await buildVoucherPdfPayload(firmIdObj, voucherGroupId);
    if (voucher.isVoided) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Cannot email a voided or reversed voucher',
      });
    }

    const partyLeg =
      voucher.orderedEntries.find((e) => e.partyId) ||
      voucher.orderedEntries.find((e) =>
        ['SUNDRY_DEBTORS', 'SUNDRY_CREDITORS', 'TRANSPORTER', 'BOTH', 'LABOR_LEADER'].includes(
          String(e.accountType || '').toUpperCase()
        )
      );
    const fallbackEmail = partyLeg
      ? await resolveAccountEmail(firmIdObj, partyLeg.accountHead, partyLeg.partyId)
      : null;

    const requestedTo = parseValidEmailList(body.to);
    const recipients = requestedTo.length > 0 ? requestedTo : (fallbackEmail ? [fallbackEmail] : []);

    if (recipients.length === 0) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Party associated with this voucher does not have a valid email address',
      });
    }

    const firmName = String(voucher.firm?.name || 'Accounts Department');
    const formattedDate = formatDate(voucher.transactionDate, String(voucher.transactionDate || ''));
    const safeFilename = sanitizeAttachmentFilename(
      `Voucher_${(voucher.voucherNo || voucherGroupId).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`,
      'Voucher.pdf'
    );
    const subject =
      String(body.subject || '').trim() ||
      `${voucher.voucherType} Voucher #${voucher.voucherNo} - ${firmName}`;

    const { html, text } = buildDocumentEmailContent({
      title: `${voucher.voucherType} Voucher #${voucher.voucherNo}`,
      subtitle: `Dated ${formattedDate}`,
      firmName,
      recipientName: partyLeg?.accountHead || 'Valued Partner',
      message: body.message,
      highlights: [
        { label: 'Voucher No', value: String(voucher.voucherNo || '-') },
        { label: 'Voucher Type', value: voucher.voucherType },
        { label: 'Date', value: formattedDate || '-' },
        ...(partyLeg?.accountHead ? [{ label: 'Account / Party', value: String(partyLeg.accountHead) }] : []),
        { label: 'Amount', value: formatInr(Math.max(voucher.totalDebit, voucher.totalCredit)) },
      ],
      footerNote: `Voucher PDF attached for your confirmation. Sent from ${firmName}.`,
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
          filename: safeFilename,
          contentType: 'application/pdf',
          content: voucher.pdfBuffer,
        },
      ],
    });

    return {
      success: true,
      messageId: dispatched.messageId,
      sentTo: dispatched.to,
    };
  } catch (error: any) {
    throw createError({
      statusCode: error?.statusCode || 500,
      statusMessage: error?.statusMessage || error?.message || 'Failed to email voucher PDF',
    });
  }
});
