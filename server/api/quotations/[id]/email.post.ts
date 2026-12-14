import { defineEventHandler, getRouterParam, readBody, createError } from 'h3';
import mongoose from 'mongoose';
import Quotation from '../../../models/Quotation';
import Firm from '../../../models/Firm';
import { requireAuthSession } from '../../../utils/auth';
import { exportQuotationToPdfBuffer } from '../../../utils/quotations/quotation-pdf';
import { resolveQuotationTotals } from '../../../utils/quotations/quotation-summary';
import { formatDate } from '~~/shared/utils/date-format';
import { formatInrNumber } from '~~/shared/utils/quotation-doc';
import { parseValidEmailList } from '~~/shared/utils/email-validation';
import { buildDocumentEmailContent, sanitizeAttachmentFilename } from '~~/shared/utils/mail-template';
import { dispatchMailWithAttachments, validateSmtpPayload } from '../../../utils/mail-dispatch';

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, 'id');

  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid Quotation ID is required' });
  }

  const body = (await readBody(event)) || {};
  const smtp = validateSmtpPayload(body);

  const quotation: any = await Quotation.findOne({ _id: id, firm_id: session.firm_id });
  if (!quotation) {
    throw createError({ statusCode: 404, statusMessage: 'Quotation not found' });
  }

  const requestedTo = parseValidEmailList(body.to);
  const fallbackCustomerEmail = parseValidEmailList(quotation.customer_snapshot?.email);
  const recipients = requestedTo.length > 0 ? requestedTo : fallbackCustomerEmail;

  if (recipients.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'A valid recipient email address is required' });
  }

  const firm: any = await Firm.findById(session.firm_id).lean();
  const firmName = String(firm?.name || 'Sales Department');

  let attachmentBuffer: Buffer;
  let attachmentFilename: string;
  let attachmentContentType = 'application/pdf';

  if (quotation.body_mode === 'EXTERNAL_FILE' && quotation.external_attachment?.data_base64) {
    attachmentBuffer = Buffer.from(quotation.external_attachment.data_base64, 'base64');
    attachmentFilename = sanitizeAttachmentFilename(quotation.external_attachment.filename || 'quotation.pdf', 'quotation.pdf');
    attachmentContentType = quotation.external_attachment.mime_type || 'application/pdf';
  } else {
    attachmentBuffer = await exportQuotationToPdfBuffer(quotation.toObject(), firm);
    const safeNo = sanitizeAttachmentFilename(quotation.quotation_no || 'quotation', 'quotation').replace(/[^a-zA-Z0-9._-]/g, '_');
    const revSuffix = quotation.revision_no > 0 ? `_Rev${quotation.revision_no}` : '';
    attachmentFilename = `${safeNo}${revSuffix}.pdf`;
  }

  const totals = resolveQuotationTotals(quotation.body_doc, quotation.summary_config);
  const docLabel = String(quotation.doc_kind || 'Quotation');
  const displayNo = `${quotation.quotation_no}${quotation.revision_no > 0 ? ` (Rev ${quotation.revision_no})` : ''}`;
  const formattedDate = formatDate(quotation.issue_date, quotation.issue_date || '');
  const recipientName = String(quotation.customer_snapshot?.company || quotation.customer_snapshot?.name || 'Valued Partner');

  const subject = String(body.subject || '').trim() || `${docLabel} ${displayNo} - ${quotation.subject || ''}`;
  const highlights = [
    { label: 'Document Type', value: docLabel },
    { label: 'Reference #', value: displayNo },
    { label: 'Date', value: formattedDate || '-' },
    { label: 'Subject', value: String(quotation.subject || '-') },
    ...(totals.enabled ? [{ label: 'Total Amount', value: `${totals.currency} ${formatInrNumber(totals.grandTotal)}` }] : []),
  ];

  const { html, text } = buildDocumentEmailContent({
    title: `${docLabel} #${displayNo}`,
    subtitle: `Dated ${formattedDate}`,
    firmName,
    recipientName,
    message: typeof body.message === 'string' ? body.message : undefined,
    highlights,
    footerNote: `Please find the ${docLabel.toLowerCase()} attached (${attachmentFilename}). Generated via ${firmName}.`,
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
        filename: attachmentFilename,
        content: attachmentBuffer,
        contentType: attachmentContentType,
      },
    ],
  });

  if (quotation.status === 'DRAFT' || quotation.status === 'REVISED') {
    quotation.status = 'SENT';
    quotation.updated_by = session._id.toString();
    await quotation.save();
  }

  return {
    success: true,
    messageId: dispatched.messageId,
    sentTo: dispatched.to,
    message: `Quotation emailed to ${dispatched.to.join(', ')}`,
  };
});
