import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidEmail,
  normalizeEmail,
  parseValidEmailList,
  resolveEntityEmail,
} from '../../shared/utils/email-validation.ts';
import {
  escapeHtml,
  sanitizeHeaderText,
  sanitizeAttachmentFilename,
  buildDocumentEmailContent,
  parseSmtpCredentials,
} from '../../shared/utils/mail-template.ts';

describe('shared/utils/email-validation', () => {
  it('normalizes valid email strings and rejects empty input', () => {
    assert.equal(normalizeEmail('  Billing@Railway.GOV.IN  '), 'billing@railway.gov.in');
    assert.equal(normalizeEmail('   '), null);
    assert.equal(normalizeEmail(null), null);
  });

  it('validates real email formats and rejects header injection or malformed strings', () => {
    assert.equal(isValidEmail('accounts@indianrail.gov.in'), true);
    assert.equal(isValidEmail('user.name+gst@company.co.in'), true);

    assert.equal(isValidEmail(''), false);
    assert.equal(isValidEmail('not-an-email'), false);
    assert.equal(isValidEmail('missing@domain'), false);
    assert.equal(isValidEmail("bad@example.com\r\nBcc:evil@attacker.com"), false);
    assert.equal(isValidEmail("bad@example.com\nSubject:injected"), false);
  });

  it('parses comma/semicolon lists with deduplication and invalid filtering', () => {
    assert.deepEqual(
      parseValidEmailList('Accounts@Co.com; invalid-email, accounts@co.com, Audit@Co.in '),
      ['accounts@co.com', 'audit@co.in']
    );

    assert.deepEqual(
      parseValidEmailList([{ address: 'ONE@firm.in' }, 'two@firm.in', 'bad']),
      ['one@firm.in', 'two@firm.in']
    );
  });

  it('resolves email from direct field, populated partyId, or primary GST location', () => {
    assert.equal(resolveEntityEmail({ email: 'Direct@Firm.in' }), 'direct@firm.in');
    assert.equal(
      resolveEntityEmail({
        partyName: 'Indian Railway',
        partyId: { email: '  ERHQ@Rail.GOV.in ' },
      }),
      'erhq@rail.gov.in'
    );

    assert.equal(
      resolveEntityEmail({
        email: 'invalid-email',
        partyId: {
          gstLocations: [
            { gstin: '19AAA', isPrimary: false, email: 'branch@rail.in' },
            { gstin: '19BBB', isPrimary: true, email: 'HQ@Rail.in' },
          ],
        },
      }),
      'hq@rail.in'
    );

    assert.equal(resolveEntityEmail({ partyId: { name: 'Cash Party' } }), null);
  });
});

describe('shared/utils/mail-template security & templates', () => {
  it('escapes HTML special characters against XSS', () => {
    assert.equal(
      escapeHtml('<script>alert("xss")</script> & \'test\''),
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;'
    );
  });

  it('strips CRLF/NUL characters from email headers', () => {
    assert.equal(
      sanitizeHeaderText("Invoice #01\r\nBcc: evil@test.com\0"),
      'Invoice #01 Bcc: evil@test.com'
    );
  });

  it('strips directory traversal from attachment filenames', () => {
    assert.equal(sanitizeAttachmentFilename('../../etc/passwd/Invoice_01.pdf'), 'Invoice_01.pdf');
    assert.equal(sanitizeAttachmentFilename('..\\..\\secret.pdf'), 'secret.pdf');
    assert.equal(sanitizeAttachmentFilename('..'), 'document.pdf');
  });

  it('builds escaped HTML and plain text email content', () => {
    const { html, text } = buildDocumentEmailContent({
      title: 'Tax Invoice #ASI/01',
      subtitle: 'Dated 13-12-2026',
      firmName: 'A&S <Infra>',
      recipientName: 'Railway "HQ"',
      message: 'Line 1\n<img src=x onerror=alert(1)>',
      highlights: [{ label: 'Total', value: '₹ 1,000.00' }],
    });

    assert.equal(html.includes('<img src=x'), false);
    assert.equal(html.includes('&lt;img src=x onerror=alert(1)&gt;'), true);
    assert.equal(html.includes('A&amp;S &lt;Infra&gt;'), true);
    assert.equal(html.includes('Railway &quot;HQ&quot;'), true);
    assert.equal(text.includes('Total: ₹ 1,000.00'), true);
  });

  it('rejects incomplete SMTP payloads with 400 error', () => {
    assert.throws(() => parseSmtpCredentials({ smtpHost: 'smtp.gmail.com' }));
    const valid = parseSmtpCredentials({
      smtpHost: 'smtp.gmail.com',
      smtpPort: 465,
      smtpSecure: true,
      username: 'user@gmail.com',
      password: 'secret',
      accountId: 'acc_1',
    });
    assert.equal(valid.smtpHost, 'smtp.gmail.com');
    assert.equal(valid.username, 'user@gmail.com');
  });
});
