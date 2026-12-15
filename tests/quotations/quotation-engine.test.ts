import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { tableNodeTypes } from '@tiptap/pm/tables';
import {
  QuotationPageBreak,
  QuotationTable,
  QuotationTableCell,
  QuotationTableHeader,
  QuotationTableRow,
  QuotationTextAlign,
  QuotationTextStyle,
} from '../../app/utils/quotation-editor-extensions.ts';

import {
  sanitizeQuotationDoc,
  computeBoqTableSummary,
  computeDocumentBoqSubtotal,
  createPanelBoardBoqPreset,
  createMotorWindingRatePreset,
} from '../../shared/utils/quotation-doc.ts';
import { resolveQuotationTotals, indianAmountToWords } from '../../server/utils/quotations/quotation-summary.ts';
import { exportQuotationToPdfBuffer } from '../../server/utils/quotations/quotation-pdf.ts';
import { exportQuotationToDocxBuffer } from '../../server/utils/quotations/quotation-docx.ts';
import {
  exportQuotationToExcelBuffer,
  importExcelBufferToProsemirrorTable,
} from '../../server/utils/quotations/quotation-excel.ts';

describe('Dynamic Quotation Document AST & Sanitization', () => {
  it('validates ProseMirror AST, preserves merges/section rows, and strips unsafe links', () => {
    const preset = createPanelBoardBoqPreset();
    const docWithUnsafeLink = {
      type: 'doc',
      content: [
        ...(preset.body_doc.content || []),
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Bad link',
              marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
            },
            {
              type: 'text',
              text: 'Safe link',
              marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
            },
          ],
        },
      ],
    };

    const sanitized = sanitizeQuotationDoc(docWithUnsafeLink);
    const lastPara = sanitized.content![sanitized.content!.length - 1]!;
    assert.equal(lastPara.content![0]?.marks, undefined);
    assert.equal(lastPara.content![1]?.marks?.[0]?.attrs?.href, 'https://example.com');

    assert.throws(() => sanitizeQuotationDoc({ type: 'doc', content: [{ type: 'scriptTag' }] }), /Unsupported document node type/);
  });

  it('preserves textStyle color/fontSize, cell textColor/background, and tel: links while rejecting invalid sizes', () => {
    const richDoc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Sized & Colored',
              marks: [{ type: 'textStyle', attrs: { fontSize: '18px', color: '#1d4ed8' } }],
            },
            {
              type: 'text',
              text: 'Size Only',
              marks: [{ type: 'textStyle', attrs: { fontSize: '15px' } }],
            },
            {
              type: 'text',
              text: 'Out of Range Size',
              marks: [{ type: 'textStyle', attrs: { fontSize: '999px' } }],
            },
            {
              type: 'text',
              text: 'Call Office',
              marks: [{ type: 'link', attrs: { href: 'tel:+919876543210' } }],
            },
          ],
        },
        {
          type: 'table',
          attrs: { tableMode: 'plain', showTotalRow: true },
          content: [
            {
              type: 'tableRow',
              attrs: { rowRole: 'total_row' },
              content: [
                {
                  type: 'tableCell',
                  attrs: { colspan: 1, rowspan: 1, background: '#fef9c3', textColor: '#991b1b', cellRole: 'total_row' },
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: '100.00' }] }],
                },
              ],
            },
          ],
        },
      ],
    };

    const sanitized = sanitizeQuotationDoc(richDoc);
    const para = sanitized.content![0]!;
    assert.deepEqual(para.content![0]?.marks?.[0]?.attrs, { color: '#1d4ed8', fontSize: '18px' });
    assert.deepEqual(para.content![1]?.marks?.[0]?.attrs, { fontSize: '15px' });
    assert.equal(para.content![2]?.marks, undefined);
    assert.equal(para.content![3]?.marks?.[0]?.attrs?.href, 'tel:+919876543210');

    const cell = sanitized.content![1]!.content![0]!.content![0]!;
    assert.equal(cell.attrs?.background, '#fef9c3');
    assert.equal(cell.attrs?.textColor, '#991b1b');
    assert.equal(cell.attrs?.cellRole, 'total_row');
  });

  it('computes hierarchical Panel BOQ totals while ignoring non-numeric group header rows', () => {
    const preset = createPanelBoardBoqPreset();
    const res = computeDocumentBoqSubtotal(preset.body_doc);

    assert.equal(res.hasBoqTables, true);
    assert.equal(res.extractedRows.length, 4);
    // 48000 + (4 * 12500) + 22000 + 65000 = 185000
    assert.equal(res.subtotal, 185000);

    const totals = resolveQuotationTotals(preset.body_doc, preset.summary_config);
    assert.equal(totals.enabled, true);
    assert.equal(totals.subtotal, 185000);
    assert.equal(totals.cgst, 16650);
    assert.equal(totals.sgst, 16650);
    assert.equal(totals.grandTotal, 218300);
    assert.ok(indianAmountToWords(218300).includes('Two Lakh Eighteen Thousand Three Hundred'));
  });

  it('leaves plain multi-column rate matrices untouched with summary disabled', () => {
    const motor = createMotorWindingRatePreset();
    const tableNode = motor.body_doc.content!.find(n => n.type === 'table')!;
    const tableSummary = computeBoqTableSummary(tableNode);

    assert.equal(tableSummary.isBoq, false);
    assert.equal(tableSummary.totalAmount, 0);

    const totals = resolveQuotationTotals(motor.body_doc, motor.summary_config);
    assert.equal(totals.enabled, false);
    assert.equal(totals.grandTotal, 0);
  });

  it('registers distinct ProseMirror tableRoles for table, row, header_cell, and cell in TipTap schema', () => {
    const schema = getSchema([
      StarterKit,
      QuotationTextAlign,
      QuotationTextStyle,
      QuotationPageBreak,
      QuotationTable,
      QuotationTableRow,
      QuotationTableHeader,
      QuotationTableCell,
    ]);
    const nodeTypes = tableNodeTypes(schema);
    assert.equal(nodeTypes.table?.name, 'table');
    assert.equal(nodeTypes.row?.name, 'tableRow');
    assert.equal(nodeTypes.header_cell?.name, 'tableHeader');
    assert.equal(nodeTypes.cell?.name, 'tableCell');
    assert.equal(schema.nodes.paragraph?.spec.tableRole, undefined);
  });
});

describe('Dynamic Quotation PDF, DOCX & Excel Converters', () => {
  const sampleFirm = {
    name: 'Apex Electrical Engineering',
    address: 'Plot 42, Industrial Estate',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411018',
    gst_number: '27AABCU9603R1ZM',
    pan_number: 'AABCU9603R',
    phone_number: '+91 9876543210',
    email: 'sales@apexelectrical.example',
    website: 'www.apexelectrical.example',
  };

  it('generates valid PDF, DOCX, and XLSX buffers for hierarchical Panel Board BOQ', async () => {
    const preset = createPanelBoardBoqPreset();
    const quotation = {
      quotation_no: 'QT/2026-27/0001',
      revision_no: 1,
      doc_kind: preset.doc_kind,
      issue_date: '2026-12-14',
      valid_until: '2027-01-14',
      subject: preset.subject,
      customer_snapshot: {
        name: 'Rajesh Kulkarni',
        company: 'Western Manufacturing Ltd',
        email: 'procurement@western.example',
        state: 'Maharashtra',
      },
      body_doc: preset.body_doc,
      summary_config: preset.summary_config,
    };

    const pdfBuf = await exportQuotationToPdfBuffer(quotation, sampleFirm);
    assert.ok(pdfBuf.length > 1000);
    assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');

    const docxBuf = await exportQuotationToDocxBuffer(quotation, sampleFirm);
    assert.ok(docxBuf.length > 1000);
    assert.equal(docxBuf.subarray(0, 2).toString('utf8'), 'PK');

    const xlsxBuf = await exportQuotationToExcelBuffer(quotation, sampleFirm);
    assert.ok(xlsxBuf.length > 1000);
    assert.equal(xlsxBuf.subarray(0, 2).toString('utf8'), 'PK');
  });

  it('generates PDF & imports Excel matrix cleanly for Motor Winding Rate Schedule', async () => {
    const motor = createMotorWindingRatePreset();
    const quotation = {
      quotation_no: 'RS/2026-27/0001',
      revision_no: 0,
      doc_kind: motor.doc_kind,
      issue_date: '2026-12-14',
      subject: motor.subject,
      customer_snapshot: { name: 'Plant Maintenance Team' },
      body_doc: motor.body_doc,
      summary_config: motor.summary_config,
    };

    const pdfBuf = await exportQuotationToPdfBuffer(quotation, sampleFirm);
    assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');

    const xlsxBuf = await exportQuotationToExcelBuffer(quotation, sampleFirm);
    const imported = await importExcelBufferToProsemirrorTable(xlsxBuf);
    assert.ok(imported.rowCount >= 4);
    assert.ok(imported.colCount >= 4);
    assert.equal(imported.tableNode.type, 'table');
  });

  it('exports styled text, custom cell shading/colors, and explicit total_row cleanly across PDF/DOCX/XLSX', async () => {
    const quotation = {
      quotation_no: 'QT/2026-27/0099',
      revision_no: 0,
      doc_kind: 'QUOTATION',
      issue_date: '2026-12-14',
      subject: 'Rich Formatted Test',
      customer_snapshot: { name: 'Tester' },
      body_doc: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Headline', marks: [{ type: 'textStyle', attrs: { fontSize: '18px', color: '#1d4ed8' } }] }],
          },
          {
            type: 'table',
            attrs: { tableMode: 'boq', showTotalRow: true, columnRoles: { descCol: 0, qtyCol: 1, rateCol: 2, amountCol: 3 } },
            content: [
              {
                type: 'tableRow',
                content: ['Desc', 'Qty', 'Rate', 'Amount'].map(h => ({
                  type: 'tableHeader',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: h }] }],
                })),
              },
              {
                type: 'tableRow',
                content: [
                  { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Item A' }] }] },
                  { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '2' }] }] },
                  { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '500' }] }] },
                  { type: 'tableCell', attrs: { background: '#dcfce7', textColor: '#166534' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: '1,000.00' }] }] },
                ],
              },
              {
                type: 'tableRow',
                attrs: { rowRole: 'total_row' },
                content: [
                  { type: 'tableCell', attrs: { colspan: 3, cellRole: 'total_row' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Total' }] }] },
                  { type: 'tableCell', attrs: { cellRole: 'total_row', background: '#f8fafc' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: '1,000.00' }] }] },
                ],
              },
            ],
          },
        ],
      },
      summary_config: { enabled: false, currency: 'INR', show_gst_breakdown: false, gst_mode: 'none', gst_rate: 18, subtotal_override: null, tax_amount: null, grand_total: null, amount_in_words: false },
    };

    const firmWithProprietorLegalName = { ...sampleFirm, legal_name: 'Ramesh Proprietor' };
    const [pdfBuf, docxBuf, xlsxBuf] = await Promise.all([
      exportQuotationToPdfBuffer(quotation, firmWithProprietorLegalName),
      exportQuotationToDocxBuffer(quotation, firmWithProprietorLegalName),
      exportQuotationToExcelBuffer(quotation, firmWithProprietorLegalName),
    ]);
    assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');
    assert.equal(docxBuf.subarray(0, 2).toString('utf8'), 'PK');
    assert.equal(xlsxBuf.subarray(0, 2).toString('utf8'), 'PK');

    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxBuf as any);
    assert.equal(wb.getWorksheet('Quotation')?.getCell('A1').value, 'Apex Electrical Engineering');
  });

  it('safely handles PNG/GIF/malformed-SVG logos, 3-digit hex, codeBlock, links, and valid OOXML headers in PDF & DOCX', async () => {
    const { getColoredBadgePngFallback } = await import('../../server/utils/quotations/quotation-letterhead.ts');
    const pngLogo = `data:image/png;base64,${getColoredBadgePngFallback('#1D4ED8').toString('base64')}`;
    const gifLogo = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
    const malformedSvgLogo = `data:image/svg+xml;base64,${Buffer.from('<svg><rect/></svg>').toString('base64')}`;

    const edgeDoc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'ShortHex', marks: [{ type: 'textStyle', attrs: { color: '#abc', fontSize: '14px' } }] },
            { type: 'text', text: 'InlineCode', marks: [{ type: 'code' }] },
            { type: 'text', text: 'BothDeco', marks: [{ type: 'underline' }, { type: 'strike' }] },
            { type: 'text', text: 'TelLink', marks: [{ type: 'link', attrs: { href: 'tel:+919876543210' } }] },
          ],
        },
        {
          type: 'codeBlock',
          content: [{ type: 'text', text: 'SPEC: 415V 3-Phase' }],
        },
        {
          type: 'orderedList',
          attrs: { start: 3 },
          content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Third item' }] }] }],
        },
        {
          type: 'table',
          attrs: { tableMode: 'plain' },
          content: [
            {
              type: 'tableRow',
              content: [
                { type: 'tableHeader', attrs: { background: '#1e293b' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'DarkHdr' }] }] },
                { type: 'tableHeader', attrs: { background: '#def', textColor: '#123' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ShortHexHdr' }] }] },
              ],
            },
          ],
        },
      ],
    };

    const baseQuote = {
      quotation_no: 'QT/2026-27/0100',
      doc_kind: 'PROPOSAL',
      issue_date: '2026-12-15',
      subject: 'Edge Case Audit Test',
      customer_snapshot: { name: 'Tester', address: 'Line 1\nLine 2' },
      body_doc: edgeDoc,
      summary_config: { enabled: false, currency: 'INR', show_gst_breakdown: false, gst_mode: 'none', gst_rate: 18, subtotal_override: null, tax_amount: null, grand_total: null, amount_in_words: false },
    };

    const firmPng = { ...sampleFirm, logo_url: pngLogo, msme_number: 'UDYAM-MH-01-0001' };
    const firmGif = { ...sampleFirm, logo_url: gifLogo };
    const firmBadSvg = { ...sampleFirm, logo_url: malformedSvgLogo };

    const [pdfPng, docxPng, pdfGif, pdfBadSvg, docxBadSvg] = await Promise.all([
      exportQuotationToPdfBuffer(baseQuote, firmPng),
      exportQuotationToDocxBuffer(baseQuote, firmPng),
      exportQuotationToPdfBuffer(baseQuote, firmGif),
      exportQuotationToPdfBuffer(baseQuote, firmBadSvg),
      exportQuotationToDocxBuffer(baseQuote, firmBadSvg),
    ]);

    assert.equal(pdfPng.subarray(0, 5).toString('utf8'), '%PDF-');
    assert.equal(pdfGif.subarray(0, 5).toString('utf8'), '%PDF-');
    assert.equal(pdfBadSvg.subarray(0, 5).toString('utf8'), '%PDF-');
    assert.equal(docxPng.subarray(0, 2).toString('utf8'), 'PK');
    assert.equal(docxBadSvg.subarray(0, 2).toString('utf8'), 'PK');

    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(docxPng);
    const docXml = await zip.file('word/document.xml')?.async('string');
    assert.ok(docXml?.includes('SPEC: 415V 3-Phase'), 'codeBlock content should be present in DOCX');
    assert.ok(docXml?.includes('w:hyperlink'), 'link mark should emit ExternalHyperlink in DOCX');
    const hdrFiles = Object.keys(zip.files).filter(f => /^word\/header\d+\.xml$/.test(f));
    for (const f of hdrFiles) {
      const xml = await zip.file(f)!.async('string');
      assert.ok(xml.includes('<w:p'), `${f} must contain at least one paragraph for OOXML validity`);
    }
  });
});
