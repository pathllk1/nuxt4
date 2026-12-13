import { defineEventHandler, readBody, createError } from 'h3';
import mongoose from 'mongoose';
import Firm from '../../../models/Firm';
import { requireAuthSession } from '../../../utils/auth';
import { LedgerService } from '../../../utils/accounting/ledger.service';
import {
  exportBalanceSheetToPdfBuffer,
  exportProfitLossToPdfBuffer,
} from '../../../utils/accounting/pdf-export.utils';
import { formatDate, formatDateRange } from '~~/shared/utils/date-format';
import { parseValidEmailList } from '~~/shared/utils/email-validation';
import { buildDocumentEmailContent } from '~~/shared/utils/mail-template';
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

    const statementType = String(body.statementType || 'PL').toUpperCase() === 'BS' ? 'BS' : 'PL';
    const fromDate = body.fromDate ? String(body.fromDate) : undefined;
    const toDate = body.toDate ? String(body.toDate) : undefined;

    const firmIdObj = new mongoose.Types.ObjectId(String(session.firm_id));
    const firm: any = await Firm.findById(session.firm_id).lean();
    const firmName = String(firm?.name || 'Company');

    let pdfBuffer: Buffer;
    let filename: string;
    let title: string;
    let periodText: string;

    if (statementType === 'BS') {
      const bsModel = await LedgerService.getBalanceSheetModel(firmIdObj, toDate);
      periodText = toDate ? `As of ${formatDate(toDate, toDate)}` : 'As of Today';
      pdfBuffer = await exportBalanceSheetToPdfBuffer({ firmName, periodText, bsModel });
      filename = 'Balance_Sheet.pdf';
      title = 'Balance Sheet';
    } else {
      const plModel = await LedgerService.getProfitAndLossModel(firmIdObj, fromDate, toDate);
      periodText = formatDateRange(fromDate, toDate, 'All Time');
      pdfBuffer = await exportProfitLossToPdfBuffer({ firmName, periodText, plModel });
      filename = 'Profit_and_Loss.pdf';
      title = 'Profit & Loss Statement';
    }

    const subject = String(body.subject || '').trim() || `${title} (${periodText}) - ${firmName}`;
    const { html, text } = buildDocumentEmailContent({
      title,
      subtitle: periodText,
      firmName,
      recipientName: 'Audit / Management Team',
      message: body.message,
      highlights: [
        { label: 'Statement', value: title },
        { label: 'Period', value: periodText },
      ],
      footerNote: `${title} PDF attached. Generated from ${firmName}.`,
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
      statusMessage: error?.statusMessage || error?.message || 'Failed to email financial statement',
    });
  }
});
