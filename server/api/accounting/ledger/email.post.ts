import { defineEventHandler, readBody, createError } from 'h3';
import mongoose from 'mongoose';
import Firm from '../../../models/Firm';
import { requireAuthSession } from '../../../utils/auth';
import { LedgerService } from '../../../utils/accounting/ledger.service';
import { exportLedgerToPdfBuffer } from '../../../utils/accounting/pdf-export.utils';
import { resolveAccountEmail } from '../../../utils/accounting/account-email-resolver';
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

function formatInr(val: unknown): string {
  const num = Number(val) || 0;
  return '₹ ' + new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export default defineEventHandler(async (event) => {
  try {
    const session = await requireAuthSession(event);
    const body = (await readBody(event)) || {};
    const smtp = validateSmtpPayload(body);

    const accountHead = String(body.accountHead || '').trim();
    if (!accountHead) {
      throw createError({ statusCode: 400, statusMessage: 'accountHead is required' });
    }

    const fromDate = body.fromDate ? String(body.fromDate) : undefined;
    const toDate = body.toDate ? String(body.toDate) : undefined;
    const firmIdObj = new mongoose.Types.ObjectId(String(session.firm_id));

    const [ledgerData, firm, fallbackEmail] = await Promise.all([
      LedgerService.getLedger(firmIdObj, accountHead, fromDate, toDate),
      Firm.findById(session.firm_id).lean(),
      resolveAccountEmail(firmIdObj, accountHead),
    ]);

    const requestedTo = parseValidEmailList(body.to);
    const recipients = requestedTo.length > 0 ? requestedTo : (fallbackEmail ? [fallbackEmail] : []);

    if (recipients.length === 0) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Party or account does not have a valid email address',
      });
    }

    const firmName = String((firm as any)?.name || 'Accounts Department');
    const periodText = formatDateRange(fromDate, toDate, 'All Time');

    const pdfBuffer = await exportLedgerToPdfBuffer({
      firmName,
      periodText,
      accountHead,
      startingBal: ledgerData.startingBal,
      mappedEntries: ledgerData.entries,
      totalDebits: ledgerData.totalDebits,
      totalCredits: ledgerData.totalCredits,
      finalBalance: ledgerData.finalBalance,
      finalBalanceType: ledgerData.finalBalanceType,
    });

    const safeHead = sanitizeAttachmentFilename(accountHead.replace(/[^a-zA-Z0-9._-]+/g, '_'), 'Account');
    const attachmentName = `Ledger_${safeHead}.pdf`;
    const subject =
      String(body.subject || '').trim() ||
      `Account Statement: ${accountHead} (${periodText}) - ${firmName}`;

    const closingLabel = `${formatInr(ledgerData.finalBalance)} ${ledgerData.finalBalanceType || 'DR'}`;
    const { html, text } = buildDocumentEmailContent({
      title: `Account Statement - ${accountHead}`,
      subtitle: `Period: ${periodText}`,
      firmName,
      recipientName: accountHead,
      message: body.message,
      highlights: [
        { label: 'Account Head', value: accountHead },
        { label: 'Statement Period', value: periodText },
        { label: 'Total Debits (DR)', value: formatInr(ledgerData.totalDebits) },
        { label: 'Total Credits (CR)', value: formatInr(ledgerData.totalCredits) },
        { label: 'Closing Balance', value: closingLabel },
      ],
      footerNote: `Account statement PDF attached. Issued by ${firmName}.`,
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

    return {
      success: true,
      messageId: dispatched.messageId,
      sentTo: dispatched.to,
    };
  } catch (error: any) {
    throw createError({
      statusCode: error?.statusCode || 500,
      statusMessage: error?.statusMessage || error?.message || 'Failed to email ledger statement',
    });
  }
});
