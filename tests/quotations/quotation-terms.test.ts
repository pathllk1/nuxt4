import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultQuotationTermsConfig,
  normalizeQuotationTermsConfig,
  resolveActiveQuotationTerms,
  sanitizeQuotationTermsConfig,
  splitPresetTemplateSegments,
  createEmptyQuotationDoc,
} from '../../shared/utils/quotation-doc.ts';
import { exportQuotationToPdfBuffer } from '../../server/utils/quotations/quotation-pdf.ts';
import { exportQuotationToDocxBuffer } from '../../server/utils/quotations/quotation-docx.ts';
import { exportQuotationToExcelBuffer } from '../../server/utils/quotations/quotation-excel.ts';

describe('Quotation Terms & Conditions Configuration & Sanitization', () => {
  it('returns empty active terms for legacy quotations without terms_config', () => {
    assert.deepEqual(resolveActiveQuotationTerms(undefined), []);
    assert.deepEqual(resolveActiveQuotationTerms(null), []);
  });

  it('interpolates editable preset values, clamps out-of-range numbers, and excludes unchecked items', () => {
    const cfg = createDefaultQuotationTermsConfig();
    const validity = cfg.presets.find(p => p.id === 'validity')!;
    validity.enabled = true;
    validity.fields[0]!.value = 45;

    const payment = cfg.presets.find(p => p.id === 'payment')!;
    payment.enabled = true;
    payment.fields[0]!.value = 150; // should clamp to 100
    payment.fields[3]!.value = 30;

    // Leave delivery unchecked
    const delivery = cfg.presets.find(p => p.id === 'delivery')!;
    delivery.enabled = false;

    cfg.custom = [
      { id: 'c1', title: 'Inspection', text: 'Factory inspection prior to dispatch.', enabled: true },
      { id: 'c2', title: 'Hidden', text: 'Should not appear in export.', enabled: false },
      { id: 'c3', title: '', text: '   ', enabled: true },
    ];

    const sanitized = sanitizeQuotationTermsConfig(cfg);
    assert.equal(sanitized.custom.length, 2); // blank c3 stripped

    const active = resolveActiveQuotationTerms(sanitized);
    assert.equal(active.length, 3);
    assert.ok(active[0]!.formatted.includes('45 days'));
    assert.ok(active[1]!.formatted.includes('100% advance'));
    assert.ok(active[1]!.formatted.includes('30 days'));
    assert.equal(active[2]!.formatted, 'Inspection: Factory inspection prior to dispatch.');
  });

  it('ignores unknown/tampered preset templates and preserves canonical preset definitions', () => {
    const normalized = normalizeQuotationTermsConfig({
      heading: 'Commercial Terms',
      presets: [
        { id: 'validity', title: 'Hacked', template: 'Evil {days}', enabled: true, fields: [{ key: 'days', value: 15 }] },
        { id: 'unknown_id', title: 'Unknown', template: 'Bad', enabled: true, fields: [] },
      ],
    });

    assert.equal(normalized.heading, 'Commercial Terms');
    const validity = normalized.presets.find(p => p.id === 'validity')!;
    assert.equal(validity.title, 'Validity');
    assert.equal(validity.enabled, true);
    assert.equal(validity.fields[0]!.value, 15);
    assert.ok(!normalized.presets.some(p => p.id === 'unknown_id'));

    const segments = splitPresetTemplateSegments(validity);
    assert.ok(segments.some(s => s.kind === 'field' && s.field.key === 'days'));
  });
});

describe('Quotation Terms & Conditions Export Rendering (PDF, DOCX, Excel)', () => {
  const sampleFirm = {
    name: 'Apex Electrical Engineering',
    address: 'Plot 42, Industrial Estate',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411018',
    gst_number: '27AABCU9603R1ZM',
  };

  it('renders only checked preset and custom T&C in PDF, DOCX, and XLSX exports', async () => {
    const terms = createDefaultQuotationTermsConfig();
    terms.heading = 'Terms & Conditions';
    const validity = terms.presets.find(p => p.id === 'validity')!;
    validity.enabled = true;
    validity.fields[0]!.value = 60;

    const warranty = terms.presets.find(p => p.id === 'warranty')!;
    warranty.enabled = false; // unchecked -> must NOT print

    terms.custom = [
      { id: 'c1', title: 'Site Power', text: 'Single-phase 230V power to be arranged by client.', enabled: true },
      { id: 'c2', title: 'Excluded Clause', text: 'THIS_MUST_NOT_BE_EXPORTED', enabled: false },
    ];

    const quotation = {
      quotation_no: 'QT/2026-27/0201',
      revision_no: 0,
      doc_kind: 'QUOTATION',
      issue_date: '2026-12-16',
      subject: 'Switchgear Supply & Commissioning',
      customer_snapshot: { name: 'R. Sharma', company: 'Metro Infra Pvt Ltd' },
      body_doc: createEmptyQuotationDoc(),
      summary_config: {
        enabled: true,
        currency: 'INR',
        show_gst_breakdown: false,
        gst_mode: 'none',
        gst_rate: 18,
        subtotal_override: 50000,
        tax_amount: null,
        grand_total: null,
        amount_in_words: true,
      },
      terms_config: terms,
    };

    const [pdfBuf, docxBuf, xlsxBuf] = await Promise.all([
      exportQuotationToPdfBuffer(quotation, sampleFirm),
      exportQuotationToDocxBuffer(quotation, sampleFirm),
      exportQuotationToExcelBuffer(quotation, sampleFirm),
    ]);

    assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');
    assert.equal(docxBuf.subarray(0, 2).toString('utf8'), 'PK');
    assert.equal(xlsxBuf.subarray(0, 2).toString('utf8'), 'PK');

    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(docxBuf);
    const docXml = await zip.file('word/document.xml')?.async('string');
    assert.ok(docXml?.includes('TERMS &amp; CONDITIONS'), 'DOCX should render Terms & Conditions heading');
    assert.ok(docXml?.includes('60 days from the date of this quotation.'), 'DOCX should include checked validity days');
    assert.ok(docXml?.includes('Single-phase 230V power to be arranged by client.'), 'DOCX should include checked custom term');
    assert.ok(!docXml?.includes('THIS_MUST_NOT_BE_EXPORTED'), 'DOCX must exclude unchecked custom term');
    assert.ok(!docXml?.includes('against manufacturing defects'), 'DOCX must exclude unchecked preset term');

    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxBuf as any);
    const sheet = wb.getWorksheet('Quotation')!;
    const allTexts: string[] = [];
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value !== null && cell.value !== undefined) {
          allTexts.push(String(cell.value));
        }
      });
    });
    const joined = allTexts.join('\n');
    assert.ok(joined.includes('TERMS & CONDITIONS'), 'Excel should render Terms & Conditions header');
    assert.ok(joined.includes('60 days from the date of this quotation.'), 'Excel should include checked validity');
    assert.ok(joined.includes('Single-phase 230V power to be arranged by client.'), 'Excel should include checked custom term');
    assert.ok(!joined.includes('THIS_MUST_NOT_BE_EXPORTED'), 'Excel must exclude unchecked custom term');
    assert.ok(!joined.includes('against manufacturing defects'), 'Excel must exclude unchecked preset term');
  });
});
