import { createError } from 'h3';
import nodemailer from 'nodemailer';
import type { AuthSession } from './auth';
import { assertAccountAccess } from './mail-auth';
import { MailCouchbaseService } from './mail-couchbase.service';
import { uploadToBackblazeB2, downloadFromBackblazeB2 } from './b2';
import { isValidEmail, parseValidEmailList } from '~~/shared/utils/email-validation';
import {
  buildDocumentEmailContent,
  escapeHtml,
  parseSmtpCredentials,
  sanitizeAttachmentFilename,
  sanitizeHeaderText,
  type EphemeralSmtpPayload,
} from '~~/shared/utils/mail-template';
import type { MailAttachment, MailMessage } from '../../app/types/mail';

export type EphemeralSmtpBody = EphemeralSmtpPayload;

export interface DispatchAttachmentInput {
  filename: string;
  contentType?: string;
  content?: Buffer | string;
  b2Key?: string;
}

export interface DispatchMailParams {
  session: AuthSession;
  smtp: EphemeralSmtpPayload;
  to: unknown;
  cc?: unknown;
  bcc?: unknown;
  subject: string;
  bodyHtml?: string;
  bodyText?: string;
  inReplyTo?: string;
  references?: string;
  threadId?: string;
  importance?: 'high' | 'normal' | 'low';
  attachments?: DispatchAttachmentInput[];
}

/**
 * Validates SMTP credential fields from a request body and converts errors into H3 400 errors.
 */
export function validateSmtpPayload(body: any): EphemeralSmtpPayload {
  try {
    return parseSmtpCredentials(body);
  } catch (err: any) {
    throw createError({
      statusCode: err?.statusCode || 400,
      statusMessage: err?.statusMessage || err?.message || 'Recipient and SMTP credentials are required',
    });
  }
}

/**
 * Dispatches an email via Nodemailer, archives attachments best-effort to Backblaze B2,
 * logs the message in Couchbase Sent folder, and auto-collects recipient contacts.
 */
export async function dispatchMailWithAttachments(params: DispatchMailParams) {
  const { session, smtp } = params;
  const firmId = String(session.firm_id);
  const userId = String(session._id);

  const toAddresses = parseValidEmailList(params.to);
  if (toAddresses.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: 'At least one valid recipient email address is required',
    });
  }

  const ccAddresses = parseValidEmailList(params.cc);
  const bccAddresses = parseValidEmailList(params.bcc);

  if (smtp.accountId) {
    await assertAccountAccess(smtp.accountId, session);
  }

  const transporter = nodemailer.createTransport({
    host: smtp.smtpHost,
    port: Number(smtp.smtpPort) || 465,
    secure: smtp.smtpSecure !== false,
    auth: {
      user: smtp.username,
      pass: smtp.password,
    },
  });

  const safeDisplayName = sanitizeHeaderText(smtp.displayName || smtp.username);
  const safeFromHeader =
    smtp.from && isValidEmail(smtp.from)
      ? `"${safeDisplayName}" <${smtp.from}>`
      : smtp.from || `"${safeDisplayName}" <${smtp.username}>`;
  const safeSubject = sanitizeHeaderText(params.subject, '(No Subject)');

  const bodyTextFallback = String(params.bodyText || '').trim();
  const bodyHtml =
    params.bodyHtml ||
    `<p>${escapeHtml(bodyTextFallback).replace(/\r?\n/g, '<br />')}</p>`;
  const bodyText =
    bodyTextFallback || bodyHtml.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

  const mailOptions: Record<string, any> = {
    from: safeFromHeader,
    to: toAddresses.join(', '),
    subject: safeSubject,
    html: bodyHtml,
    text: bodyText,
  };

  if (ccAddresses.length > 0) mailOptions.cc = ccAddresses.join(', ');
  if (bccAddresses.length > 0) mailOptions.bcc = bccAddresses.join(', ');
  if (params.inReplyTo) mailOptions.inReplyTo = sanitizeHeaderText(params.inReplyTo);
  if (params.references) mailOptions.references = sanitizeHeaderText(params.references);

  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const sentDocId = `msg::${smtp.accountId || 'default'}::sent_${nowMs}`;

  const nodemailerAttachments: Array<{ filename: string; content: Buffer; contentType: string }> = [];
  const savedAttachments: MailAttachment[] = [];

  if (Array.isArray(params.attachments)) {
    for (let idx = 0; idx < params.attachments.length; idx++) {
      const att = params.attachments[idx];
      if (!att) continue;
      const filename = sanitizeAttachmentFilename(att.filename, `attachment_${idx}.pdf`);
      const contentType = sanitizeHeaderText(att.contentType, 'application/octet-stream');
      let buffer: Buffer | null = null;
      let b2Key: string | undefined = att.b2Key;

      if (att.b2Key) {
        try {
          const downloaded = await downloadFromBackblazeB2(att.b2Key);
          if (downloaded) {
            buffer = downloaded.buffer;
          }
        } catch (dlErr: any) {
          console.warn(`[MailDispatch] Could not load B2 attachment ${att.b2Key}:`, dlErr.message);
        }
      } else if (att.content) {
        if (Buffer.isBuffer(att.content)) {
          buffer = att.content;
        } else if (typeof att.content === 'string') {
          const base64Data = att.content.includes(';base64,')
            ? att.content.split(';base64,').pop()
            : att.content;
          buffer = Buffer.from(base64Data || '', 'base64');
        }
      }

      if (buffer && buffer.length > 0) {
        const attId = `att_sent_${nowMs}_${idx}`;

        if (!b2Key) {
          try {
            const b2Prefix = `mail-attachments/${firmId}/${userId}/${smtp.accountId || 'default'}/sent_${nowMs}`;
            const uploadResult = await uploadToBackblazeB2(buffer, filename, b2Prefix);
            b2Key = uploadResult.targetPath;
          } catch (b2Err: any) {
            console.warn(`[MailDispatch] Outgoing attachment upload skipped for ${filename}:`, b2Err.message);
          }
        }

        nodemailerAttachments.push({ filename, content: buffer, contentType });
        savedAttachments.push({
          id: attId,
          filename,
          contentType,
          size: buffer.length,
          b2Key,
          downloadUrl: `/api/mail/attachment?messageId=${encodeURIComponent(sentDocId)}&attachmentId=${encodeURIComponent(attId)}`,
        });
      }
    }
  }

  if (nodemailerAttachments.length > 0) {
    mailOptions.attachments = nodemailerAttachments;
  }

  const info = await transporter.sendMail(mailOptions);

  const sentMailDoc: MailMessage = {
    id: sentDocId,
    type: 'message',
    accountId: smtp.accountId || 'default',
    folderId: 'Sent',
    firmId,
    userId,
    uid: Math.floor(nowMs / 1000),
    messageId: info.messageId || `<${nowMs}@local>`,
    threadId: (params.threadId || params.inReplyTo || info.messageId || String(nowMs)).replace(/[<>]/g, ''),
    subject: safeSubject,
    from: { name: safeDisplayName, address: smtp.username },
    to: toAddresses.map((address) => ({ name: address, address })),
    cc: ccAddresses.map((address) => ({ name: address, address })),
    date: nowIso,
    timestamp: nowMs,
    snippet: bodyText.slice(0, 180),
    bodyHtml,
    hasAttachments: savedAttachments.length > 0,
    attachments: savedAttachments.length > 0 ? savedAttachments : undefined,
    flags: ['\\Seen'],
    isRead: true,
    isFlagged: false,
    isAnswered: false,
    importance: params.importance || 'normal',
    tab: 'focused',
    categories: [],
  };

  try {
    await MailCouchbaseService.saveMessage(sentMailDoc);
    for (const recipient of toAddresses) {
      await MailCouchbaseService.autoCollectContact(firmId, userId, {
        name: recipient.split('@')[0] || recipient,
        address: recipient,
      });
    }
  } catch (cbErr: any) {
    console.warn('[MailDispatch] Sent log sync skipped:', cbErr?.message || cbErr);
  }

  return {
    success: true,
    messageId: info.messageId,
    sentMessage: sentMailDoc,
    to: toAddresses,
    cc: ccAddresses,
  };
}
