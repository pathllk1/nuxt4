import { defineEventHandler, readBody, createError } from 'h3';
import Firm from '../../../models/Firm';
import { requireAuthSession } from '../../../utils/auth';
import { fetchFullGSTR1Data } from '../../../utils/gst/gstr1DataAggregator';
import { fetchFullGSTR3BData } from '../../../utils/gst/gstr3bDataAggregator';
import { getGSTR1PDFDefinition, getGSTR3BPDFDefinition } from '../../../utils/gst/gstPdfGenerator';
import { createPdfBufferFromDocDef } from '../../../utils/accounting/pdf-export.utils';
import { formatDateRange } from '~~/shared/utils/date-format';
import { parseValidEmailList } from '~~/shared/utils/email-validation';
import {
  buildDocumentEmailContent,
  sanitizeAttachmentFilename,
} from '~~/shared/utils/mail-template';
import {
  dispatchMailWithAttachments,
  validateSmtpPayload,
} from '../../../utils/mail-dispatch';

export default defineEventHandler(async (event) => {
  try {
    const session = await requireAuthSession(event);
    const body = (await readBody(event)) || {};
    const smtp = validateSmtpPayload(body);

    const recipients = parseValidEmailList(body.to);
    if (recipients.length === 0) {
      throw createError({ statusCode: 400, statusMessage: 'Valid recipient email address is required' });
    }

    const reportType = String(body.reportType || 'GSTR1').toUpperCase() === 'GSTR3B' ? 'GSTR3B' : 'GSTR1';
    const startDate = body.startDate ? String(body.startDate) : '';
    const endDate = body.endDate ? String(body.endDate) : '';
    const firmGstin = body.firmGstin ? String(body.firmGstin) : '';

    const firmIdStr = String(session.firm_id);
    const firm: any = await Firm.findById(session.firm_id).lean();
    const firmName = String(firm?.name || 'Company');
    const periodText = formatDateRange(startDate, endDate, 'All Dates');

    let docDefinition: any;
    if (reportType === 'GSTR3B') {
      const report = await fetchFullGSTR3BData(firmIdStr, firmGstin, startDate, endDate);
      docDefinition = getGSTR3BPDFDefinition(report, firm);
    } else {
      const { summary, tables } = await fetchFullGSTR1Data(firmIdStr, firmGstin, startDate, endDate);
      docDefinition = getGSTR1PDFDefinition({ summary, tables }, firm);
    }

    const pdfBuffer = await createPdfBufferFromDocDef(docDefinition);
    const safeGstin = (firmGstin || 'REPORT').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = sanitizeAttachmentFilename(`${reportType}_${safeGstin}.pdf`, `${reportType}.pdf`);
    const subject = String(body.subject || '').trim() || `${reportType} Return Summary (${periodText}) - ${firmName}`;

    const { html, text } = buildDocumentEmailContent({
      title: `${reportType} Return Summary`,
      subtitle: `Period: ${periodText}`,
      firmName,
      recipientName: 'Tax / Compliance Desk',
      message: body.message,
      highlights: [
        { label: 'Return Type', value: reportType },
        { label: 'Period', value: periodText },
        ...(firmGstin ? [{ label: 'GSTIN', value: firmGstin }] : []),
      ],
      footerNote: `${reportType} return PDF attached. Generated from ${firmName}.`,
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
          filename,
          contentType: 'application/pdf',
          content: pdfBuffer,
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
      statusMessage: error?.statusMessage || error?.message || 'Failed to email GST return PDF',
    });
  }
});
