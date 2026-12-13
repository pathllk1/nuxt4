import { defineEventHandler, readBody, createError } from 'h3';
import { requireAuthSession } from '../../utils/auth';
import { dispatchMailWithAttachments, validateSmtpPayload } from '../../utils/mail-dispatch';

export default defineEventHandler(async (event) => {
  try {
    const session = await requireAuthSession(event);
    const body = await readBody(event);
    const smtp = validateSmtpPayload(body);

    const result = await dispatchMailWithAttachments({
      session,
      smtp,
      to: body.to,
      cc: body.cc,
      bcc: body.bcc,
      subject: body.subject,
      bodyHtml: body.bodyHtml,
      bodyText: body.bodyText,
      inReplyTo: body.inReplyTo,
      references: body.references,
      threadId: body.threadId,
      importance: body.importance,
      attachments: body.attachments,
    });

    return {
      success: true,
      messageId: result.messageId,
      sentMessage: result.sentMessage,
    };
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'Error sending email',
    });
  }
});
