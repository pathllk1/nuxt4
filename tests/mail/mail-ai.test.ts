import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMailAiMessages,
  cleanGeneratedSubject,
  parseMailAiResponse,
  splitDraftAndQuotedThread,
} from '../../shared/utils/mail-ai.ts';

describe('shared/utils/mail-ai prompt & parser', () => {
  it('splits active reply draft from quoted email history cleanly', () => {
    const raw = `Please dispatch tomorrow.\n\n--- Original Message ---\nOn Mon, Buyer wrote:\nSend ETA please.`;
    const { activeDraft, quotedSuffix } = splitDraftAndQuotedThread(raw);
    assert.equal(activeDraft, 'Please dispatch tomorrow.');
    assert.ok(quotedSuffix.includes('--- Original Message ---'));
  });

  it('keeps body untouched when no quote delimiter exists', () => {
    const { activeDraft, quotedSuffix } = splitDraftAndQuotedThread('Hello team, please check invoice.');
    assert.equal(activeDraft, 'Hello team, please check invoice.');
    assert.equal(quotedSuffix, '');
  });

  it('builds contextual prompts with instruction, recipients, and subject directive', () => {
    const msgs = buildMailAiMessages({
      action: 'reminder',
      instruction: 'Ask B.R. Infotech for pending Rs 45,000 gently',
      to: ['accounts@brinfotech.in'],
      senderName: 'Anjan Paul',
      includeSubject: true,
    });
    assert.equal(msgs.length, 2);
    assert.equal(msgs[0]?.role, 'system');
    assert.ok(msgs[0]?.content.includes('"subject"'));
    assert.ok(msgs[1]?.content.includes('accounts@brinfotech.in'));
    assert.ok(msgs[1]?.content.includes('Anjan Paul'));
  });

  it('parses fenced JSON responses including auto-generated subject and body', () => {
    const raw = '```json\n{"subject":"Payment Reminder: Invoice Pending","body":"Dear Sir,\\n\\nKindly share an update."}\n```';
    const parsed = parseMailAiResponse(raw, true);
    assert.equal(parsed.subject, 'Payment Reminder: Invoice Pending');
    assert.equal(parsed.body, 'Dear Sir,\n\nKindly share an update.');
  });

  it('parses plain text fallback with leading Subject header and suppresses subject if includeSubject=false', () => {
    const raw = 'Subject: Dispatch Confirmation\r\n\r\nWe have dispatched the material today.';
    const withSubj = parseMailAiResponse(raw, true);
    assert.equal(withSubj.subject, 'Dispatch Confirmation');
    assert.equal(withSubj.body, 'We have dispatched the material today.');

    const noSubj = parseMailAiResponse(raw, false);
    assert.equal(noSubj.subject, null);
    assert.equal(noSubj.body, 'We have dispatched the material today.');
  });

  it('sanitizes header injection characters from generated subjects', () => {
    assert.equal(cleanGeneratedSubject("Hello\r\nBcc: evil@test.com"), 'Hello Bcc: evil@test.com');
    assert.equal(cleanGeneratedSubject('   '), null);
  });
});
