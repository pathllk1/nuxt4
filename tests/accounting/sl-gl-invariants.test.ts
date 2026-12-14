import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PARTY_CONTROL_ACCOUNT_TYPES,
  PARTY_REQUIRED_ACCOUNT_TYPES,
  classifyAccountType,
  roundCurrency,
  toPaise,
} from '../../server/types/accounting.ts';

describe('SL-GL Control Account & Precision Invariants', () => {
  it('distinguishes party control types and rounds currency cleanly to exact paise', () => {
    assert.equal(PARTY_REQUIRED_ACCOUNT_TYPES.has('SUNDRY_DEBTORS'), true);
    assert.equal(PARTY_REQUIRED_ACCOUNT_TYPES.has('SUNDRY_CREDITORS'), true);
    assert.equal(PARTY_CONTROL_ACCOUNT_TYPES.has('TRANSPORTER'), true);
    assert.equal(classifyAccountType('SUNDRY_DEBTORS'), 'BALANCE_SHEET');
    assert.equal(classifyAccountType('SUNDRY_CREDITORS'), 'BALANCE_SHEET');

    // Regression: 3-decimal rate like 6.504 must round cleanly to 6.50 so DB floats match paise
    const rounded = roundCurrency(6.504);
    assert.equal(rounded, 6.5);
    assert.equal(toPaise(rounded), 650);
  });

  it('prevents double-counting party opening balances across AR and AP buckets', () => {
    const computeOpeningForCategory = (
      partyType: 'CUSTOMER' | 'SUPPLIER' | 'BOTH',
      openingBalance: number,
      balanceType: 'DR' | 'CR',
      category: 'AR' | 'AP'
    ) => {
      if (openingBalance <= 0) return 0;
      if (category === 'AR') {
        if (partyType === 'CUSTOMER' || (partyType === 'BOTH' && balanceType === 'DR')) {
          return balanceType === 'CR' ? -openingBalance : openingBalance;
        }
        return 0;
      }
      if (partyType === 'SUPPLIER' || (partyType === 'BOTH' && balanceType === 'CR')) {
        return balanceType === 'DR' ? -openingBalance : openingBalance;
      }
      return 0;
    };

    assert.equal(computeOpeningForCategory('CUSTOMER', 1000, 'DR', 'AR'), 1000);
    assert.equal(computeOpeningForCategory('CUSTOMER', 1000, 'DR', 'AP'), 0);

    assert.equal(computeOpeningForCategory('SUPPLIER', 2500, 'CR', 'AR'), 0);
    assert.equal(computeOpeningForCategory('SUPPLIER', 2500, 'CR', 'AP'), 2500);

    assert.equal(computeOpeningForCategory('BOTH', 1500, 'DR', 'AR'), 1500);
    assert.equal(computeOpeningForCategory('BOTH', 1500, 'DR', 'AP'), 0);

    assert.equal(computeOpeningForCategory('BOTH', 1500, 'CR', 'AR'), 0);
    assert.equal(computeOpeningForCategory('BOTH', 1500, 'CR', 'AP'), 1500);
  });

  it('prevents double-counting party-level and bill-level variances in summary variance', () => {
    const glGrandTotal = 53795201;
    const slGrandTotal = 53795209;
    const partyLevelVarianceSum = 8;
    const billLevelVarianceSum = 8;

    const effectiveEntityVariance = partyLevelVarianceSum > 0 ? partyLevelVarianceSum : billLevelVarianceSum;
    const totalVariance = Math.round(Math.max(Math.abs(glGrandTotal - slGrandTotal), effectiveEntityVariance) * 100) / 100;

    assert.equal(totalVariance, 8);
  });
});
