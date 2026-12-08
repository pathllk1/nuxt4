import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  derivePanFromGstin,
  deriveStateFromGstin,
  isValidGstinFormat,
  isValidIfscFormat,
  isValidPanFormat,
  normalizeBusinessType,
  pickAllowedFirmFields,
  suggestFirmCode,
} from '../../shared/utils/firm-onboarding.ts';

describe('Firm onboarding normalization & validation helpers', () => {
  it('normalizes GST portal business constitution strings cleanly', () => {
    assert.equal(normalizeBusinessType('Private Limited Company'), 'Private Limited');
    assert.equal(normalizeBusinessType('Limited Liability Partnership'), 'LLP');
    assert.equal(normalizeBusinessType('Proprietorship'), 'Proprietorship');
    assert.equal(normalizeBusinessType('Hindu Undivided Family'), 'HUF');
    assert.equal(normalizeBusinessType('Partnership Firm'), 'Partnership');
    assert.equal(normalizeBusinessType('Unknown Entity Type'), 'Other');
  });

  it('validates GSTIN, PAN, IFSC and derives state & PAN accurately', () => {
    const gstin = '27AABCA1234F1Z5';
    assert.equal(isValidGstinFormat(gstin), true);
    assert.equal(isValidGstinFormat('27AABCA1234'), false);
    assert.equal(derivePanFromGstin(gstin), 'AABCA1234F');
    assert.equal(isValidPanFormat('AABCA1234F'), true);
    assert.deepEqual(deriveStateFromGstin(gstin), {
      stateCode: '27',
      stateName: 'Maharashtra',
    });
    assert.equal(isValidIfscFormat('HDFC0001234'), true);
    assert.equal(isValidIfscFormat('HDFC1001234'), false);
  });

  it('suggests concise uppercase firm codes from display names', () => {
    assert.equal(suggestFirmCode('Acme Infra Pvt Ltd'), 'ACME01');
    assert.equal(suggestFirmCode('Shree'), 'SHREE01');
    assert.equal(suggestFirmCode(''), '');
  });

  it('strips computed and unrelated fields via pickAllowedFirmFields', () => {
    const cleaned = pickAllowedFirmFields({
      _id: '507f1f77bcf86cd799439011',
      id: '507f1f77bcf86cd799439011',
      memberCount: 12,
      billsCount: 45,
      owner: { name: 'Test' },
      admin_account: { email: 'a@b.com', password: 'secret' },
      name: '  Acme Infra  ',
      code: 'acme01',
      pan_number: 'aabca1234f',
      ifsc_code: 'hdfc0001234',
      status: 'approved',
    });

    assert.equal(cleaned._id, undefined);
    assert.equal(cleaned.memberCount, undefined);
    assert.equal(cleaned.owner, undefined);
    assert.equal(cleaned.admin_account, undefined);
    assert.equal(cleaned.name, 'Acme Infra');
    assert.equal(cleaned.code, 'ACME01');
    assert.equal(cleaned.pan_number, 'AABCA1234F');
    assert.equal(cleaned.ifsc_code, 'HDFC0001234');
    assert.equal(cleaned.status, 'approved');
  });
});
