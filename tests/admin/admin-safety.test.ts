import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { isReadOnlySqlQuery, redactSensitiveFields } from '../../shared/utils/admin-safety.ts';

describe('Postgres Console Read-Only SQL Guard', () => {
  it('permits clean SELECT, WITH, EXPLAIN, and SHOW queries', () => {
    assert.equal(isReadOnlySqlQuery('SELECT * FROM documents LIMIT 10;').allowed, true);
    assert.equal(isReadOnlySqlQuery('WITH t AS (SELECT id FROM documents) SELECT * FROM t').allowed, true);
    assert.equal(isReadOnlySqlQuery('EXPLAIN SELECT COUNT(*) FROM labor_periods').allowed, true);
    assert.equal(isReadOnlySqlQuery('SHOW server_version').allowed, true);
  });

  it('allows string literals containing SQL words inside SELECT queries', () => {
    const res = isReadOnlySqlQuery("SELECT * FROM documents WHERE status != 'DELETE' AND name = 'UPDATE TEST'");
    assert.equal(res.allowed, true);
  });

  it('blocks write/DDL statements, multi-statements, and comment-hidden mutations', () => {
    assert.equal(isReadOnlySqlQuery('DELETE FROM documents').allowed, false);
    assert.equal(isReadOnlySqlQuery('UPDATE documents SET status = \'Closed\'').allowed, false);
    assert.equal(isReadOnlySqlQuery('DROP TABLE documents').allowed, false);
    assert.equal(isReadOnlySqlQuery('/* harmless */ TRUNCATE TABLE documents').allowed, false);
    assert.equal(isReadOnlySqlQuery('SELECT 1; DELETE FROM documents').allowed, false);
    assert.equal(isReadOnlySqlQuery('WITH d AS (DELETE FROM documents RETURNING id) SELECT * FROM d').allowed, false);
    assert.equal(isReadOnlySqlQuery('   ').allowed, false);
  });
});

describe('AI Data Analyzer PII & Secret Redaction', () => {
  it('masks passwords, tokens, PAN, Aadhaar, bank accounts, and large inline Data URLs', () => {
    const sample = [
      {
        _id: 'user-1',
        name: 'Aarav Sharma',
        email: 'aarav@example.com',
        password: '$2b$10$hashedpasswordvalue1234',
        refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig',
        panNumber: 'ABCDE1234F',
        aadhaar_number: '123456789012',
        accountNumber: '987654321098',
        ifscCode: 'HDFC0001234',
        file_url: `data:application/pdf;base64,${'A'.repeat(200)}`,
        nested: { apiKey: 'sk-secret-key-9988' },
      },
    ];

    const [redacted] = redactSensitiveFields(sample);
    assert.ok(redacted);
    assert.equal(redacted.name, 'Aarav Sharma');
    assert.equal(redacted.email, 'aarav@example.com');
    assert.ok(String(redacted.password).startsWith('****'));
    assert.ok(!String(redacted.password).includes('$2b$10$'));
    assert.ok(!String(redacted.refreshToken).includes('eyJhbG'));
    assert.equal(redacted.panNumber, '******234F');
    assert.equal(redacted.aadhaar_number, '********9012');
    assert.equal(redacted.accountNumber, '********1098');
    assert.equal(redacted.ifscCode, '*******1234');
    assert.match(String(redacted.file_url), /^\[REDACTED_DATA_URL:/);
    assert.ok(!String(redacted.nested.apiKey).includes('sk-secret'));
  });

  it('preserves BSON-like ObjectId primitives cleanly instead of expanding internal buffers', () => {
    const fakeObjectId = {
      _bsontype: 'ObjectId',
      buffer: Uint8Array.from([1, 2, 3, 4]),
      toString() {
        return '6a1169ad578a11687824aaeb';
      },
    };
    const [redacted] = redactSensitiveFields([{ _id: fakeObjectId, name: 'Test Firm' }]);
    assert.ok(redacted);
    assert.equal(redacted._id, '6a1169ad578a11687824aaeb');
    assert.equal(redacted.name, 'Test Firm');
  });
});
