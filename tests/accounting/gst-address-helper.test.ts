import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractGstDetails } from '../../app/utils/gst-address-helper.ts';

describe('GST Portal Payload Extraction Invariants', () => {
  it('Extracts Official GST Portal taxpayer payload (tradeNam, lgnm, pradr.addr)', () => {
    const portalRaw = {
      gstin: '27AAACA1234B1Z5',
      lgnm: 'ACME INDUSTRIAL SOLUTIONS PRIVATE LIMITED',
      tradeNam: 'ACME SYSTEMS',
      sts: 'Active',
      nba: ['Wholesale Business', 'Supplier of Services'],
      pradr: {
        adr: 'PLOT 42, MIDC PHASE II, ANDHERI EAST, MUMBAI, Maharashtra, 400093',
        addr: {
          bno: 'PLOT 42',
          bnm: 'MIDC TOWER',
          st: 'MIDC PHASE II',
          loc: 'ANDHERI EAST',
          dst: 'MUMBAI',
          stcd: 'Maharashtra',
          pncd: '400093',
        },
      },
    };

    const details = extractGstDetails(portalRaw, '27AAACA1234B1Z5');
    assert.equal(details.gstin, '27AAACA1234B1Z5');
    assert.equal(details.tradeName, 'ACME SYSTEMS');
    assert.equal(details.legalName, 'ACME INDUSTRIAL SOLUTIONS PRIVATE LIMITED');
    assert.equal(details.displayName, 'ACME SYSTEMS');
    assert.equal(details.state, 'Maharashtra');
    assert.equal(details.stateCode, '27');
    assert.equal(details.pincode, '400093');
    assert.equal(details.pan, 'AAACA1234B');
    assert.equal(details.status, 'Active');
    assert.match(details.address, /PLOT 42/);
    assert.match(details.address, /MUMBAI/);
  });

  it('Falls back to flat pradr.adr string when addr object is omitted', () => {
    const flatRaw = {
      gstin: '19APJPD8428D1ZV',
      lgnm: 'EXAMPLE TRADER',
      sts: 'Active',
      pradr: {
        adr: '1128/N, KALPANA CHOWLA SARANI, NABAGRAM, Jalpaiguri, West Bengal, 734007',
      },
    };

    const details = extractGstDetails(flatRaw, '19APJPD8428D1ZV');
    assert.equal(details.displayName, 'EXAMPLE TRADER');
    assert.equal(details.state, 'West Bengal');
    assert.equal(details.stateCode, '19');
    assert.equal(details.pincode, '734007');
    assert.match(details.address, /KALPANA CHOWLA SARANI/);
  });

  it('Preserves complete flat pradr.adr when normalized address object only has city/district', () => {
    const normalizedFlatPortalPayload = {
      gstin: '06ADOPA2627C1Z2',
      trade_name: 'SYNERGY SYSTEMS & SOLUTIONS',
      legal_name: 'VIDHU  AGGARWAL',
      address: 'A-1526, GREEN FIELD COLONY, FARIDABAD, Faridabad, Haryana, 121001',
      city: 'Faridabad',
      state: 'Haryana',
      pincode: '121001',
      place_of_business_principal: {
        adr: 'A-1526, GREEN FIELD COLONY, FARIDABAD, Faridabad, Haryana, 121001',
        address: {
          door_num: '',
          floor_num: '',
          building_name: '',
          street: '',
          location: '',
          district: 'Faridabad',
          city: 'Faridabad',
          state: 'Haryana',
          pin_code: '121001',
        },
      },
    };

    const details = extractGstDetails(normalizedFlatPortalPayload, '06ADOPA2627C1Z2');
    assert.equal(
      details.address,
      'A-1526, GREEN FIELD COLONY, FARIDABAD, Faridabad, Haryana, 121001'
    );
    assert.equal(details.state, 'Haryana');
    assert.equal(details.pincode, '121001');
  });
});
