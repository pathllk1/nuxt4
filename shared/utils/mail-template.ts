const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export interface EphemeralSmtpPayload {
  accountId?: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  username: string;
  password: string;
  displayName?: string;
  from?: string;
}

/**
 * Escapes untrusted strings before interpolating into HTML email templates.
 */
export function escapeHtml(value: unknown): string {
  const str = String(value ?? '');
  return str.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] || ch);
}

/**
 * Strips CR/LF/NUL characters from email header fields to prevent SMTP header injection.
 */
export function sanitizeHeaderText(value: unknown, fallback = ''): string {
  const cleaned = String(value ?? '').replace(/[\r\n\0]+/g, ' ').trim();
  return cleaned || fallback;
}

/**
 * Sanitizes attachment filenames without platform path traversal segments.
 */
export function sanitizeAttachmentFilename(filename: unknown, fallback = 'document.pdf'): string {
  const raw = String(filename || fallback).replace(/[\r\n\0]+/g, '_');
  const segments = raw.split(/[/\\]+/).filter(Boolean);
  const last = (segments[segments.length - 1] || fallback).trim();
  if (!last || last === '.' || last === '..') return fallback;
  return last;
}

/**
 * Builds an escaped HTML + plain-text email body for ERP accounting documents.
 */
export function buildDocumentEmailContent(opts: {
  title: string;
  subtitle?: string;
  firmName: string;
  recipientName?: string;
  message?: string;
  highlights?: Array<{ label: string; value: string }>;
  footerNote?: string;
}): { html: string; text: string } {
  const safeFirm = escapeHtml(opts.firmName || 'Accounts Team');
  const safeTitle = escapeHtml(opts.title);
  const safeSubtitle = opts.subtitle ? escapeHtml(opts.subtitle) : '';
  const safeRecipient = opts.recipientName ? escapeHtml(opts.recipientName) : 'Sir/Madam';
  const rawMessage = String(opts.message || '').trim();
  const safeMessageHtml = rawMessage
    ? escapeHtml(rawMessage).replace(/\r?\n/g, '<br />')
    : 'Please find attached the requested document PDF for your records.';

  const highlights = (opts.highlights || []).filter((h) => h && h.label && h.value);
  const highlightRowsHtml = highlights
    .map(
      (h) => `
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:12px;font-weight:700;text-transform:uppercase;">${escapeHtml(h.label)}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-weight:700;text-align:right;">${escapeHtml(h.value)}</td>
        </tr>`
    )
    .join('');

  const summaryTableHtml = highlights.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;border:1px solid #e2e8f0;border-radius:8px;border-collapse:collapse;background:#f8fafc;">${highlightRowsHtml}</table>`
    : '';

  const footerText = opts.footerNote || `Sent from ${opts.firmName || 'Accounts Desk'}`;

  const html = `
<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="padding:20px 24px;background:#1e1b4b;color:#ffffff;">
        <div style="font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#a5b4fc;font-weight:700;">${safeFirm}</div>
        <div style="font-size:18px;font-weight:800;margin-top:4px;">${safeTitle}</div>
        ${safeSubtitle ? `<div style="font-size:12px;color:#c7d2fe;margin-top:2px;">${safeSubtitle}</div>` : ''}
      </td>
    </tr>
    <tr>
      <td style="padding:24px;font-size:14px;line-height:1.6;color:#334155;">
        <p style="margin:0 0 12px 0;">Dear ${safeRecipient},</p>
        <p style="margin:0 0 14px 0;">${safeMessageHtml}</p>
        ${summaryTableHtml}
        <p style="margin:16px 0 0 0;font-size:13px;color:#475569;">Regards,<br /><strong>${safeFirm}</strong></p>
      </td>
    </tr>
    <tr>
      <td style="padding:12px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
        ${escapeHtml(footerText)}
      </td>
    </tr>
  </table>
</body>
</html>`.trim();

  const textLines = [
    `${opts.firmName || 'Accounts Team'} - ${opts.title}`,
    opts.subtitle || '',
    '',
    `Dear ${opts.recipientName || 'Sir/Madam'},`,
    rawMessage || 'Please find attached the requested document PDF for your records.',
    '',
    ...highlights.map((h) => `${h.label}: ${h.value}`),
    '',
    'Regards,',
    opts.firmName || 'Accounts Team',
  ].filter((l) => l !== '');

  return { html, text: textLines.join('\n') };
}

/**
 * Validates SMTP credential fields from a request body.
 * Throws an Error with statusCode 400 if required fields are missing.
 */
export function parseSmtpCredentials(body: any): EphemeralSmtpPayload {
  const smtpHost = sanitizeHeaderText(body?.smtpHost);
  const username = sanitizeHeaderText(body?.username);
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!smtpHost || !username || !password) {
    const err: any = new Error('Recipient and SMTP credentials are required');
    err.statusCode = 400;
    err.statusMessage = err.message;
    throw err;
  }

  return {
    accountId: body?.accountId ? String(body.accountId) : undefined,
    smtpHost,
    smtpPort: Number(body?.smtpPort) || 465,
    smtpSecure: body?.smtpSecure !== false,
    username,
    password,
    displayName: body?.displayName ? sanitizeHeaderText(body.displayName) : undefined,
    from: body?.from ? sanitizeHeaderText(body.from) : undefined,
  };
}
