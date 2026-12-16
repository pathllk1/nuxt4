import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Superscript from '@tiptap/extension-superscript';
import Subscript from '@tiptap/extension-subscript';
import { sanitizeQuotationDoc } from '../../shared/utils/quotation-doc.ts';
import {
  QuotationCallout,
  QuotationImage,
  QuotationPageBreak,
  QuotationSearchHighlight,
  QuotationTable,
  QuotationTableCell,
  QuotationTableHeader,
  QuotationTableRow,
  QuotationTextAlign,
  QuotationTextStyle,
  buildQuotationTableFromTabularText,
} from '../../app/utils/quotation-editor-extensions.ts';
import { getColoredBadgePngFallback } from '../../server/utils/quotations/quotation-letterhead.ts';
import { exportQuotationToPdfBuffer } from '../../server/utils/quotations/quotation-pdf.ts';
import { exportQuotationToDocxBuffer } from '../../server/utils/quotations/quotation-docx.ts';

describe('Quotation Editor Upgrades (AST, Extensions, TSV Paste & Exports)', () => {
  it('registers upgraded TipTap schema (Callout, Image attrs, Superscript, Subscript, Highlight)', () => {
    const schema = getSchema([
      StarterKit,
      Superscript,
      Subscript,
      QuotationImage,
      QuotationTextAlign,
      QuotationTextStyle,
      QuotationPageBreak,
      QuotationCallout,
      QuotationSearchHighlight,
      QuotationTable,
      QuotationTableRow,
      QuotationTableHeader,
      QuotationTableCell,
    ]);
    assert.ok(schema.nodes.callout);
    assert.ok(schema.marks.superscript);
    assert.ok(schema.marks.subscript);
    assert.ok(schema.nodes.image?.spec.attrs?.widthPct);
    assert.ok(schema.nodes.image?.spec.attrs?.align);
    assert.ok(schema.marks.textStyle?.spec.attrs?.highlight);
  });

  it('sanitizes callout tone, highlight hex, superscript/subscript, and image widthPct/align', () => {
    const pngDataUri = `data:image/png;base64,${getColoredBadgePngFallback('#1D4ED8').toString('base64')}`;
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'callout',
          attrs: { tone: 'warning' },
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: 'Highlighted', marks: [{ type: 'textStyle', attrs: { highlight: '#fef08a' } }] },
                { type: 'text', text: '2', marks: [{ type: 'superscript' }] },
                { type: 'text', text: 'O', marks: [{ type: 'subscript' }] },
              ],
            },
          ],
        },
        {
          type: 'callout',
          attrs: { tone: 'invalid-tone' },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Fallback info' }] }],
        },
        {
          type: 'image',
          attrs: { src: pngDataUri, alt: 'Diagram', widthPct: '50', align: 'center' },
        },
        {
          type: 'image',
          attrs: { src: pngDataUri, widthPct: '999', align: 'diagonal' },
        },
      ],
    };

    const clean = sanitizeQuotationDoc(doc);
    assert.equal(clean.content![0]!.attrs?.tone, 'warning');
    assert.equal(clean.content![1]!.attrs?.tone, 'info');

    const p0 = clean.content![0]!.content![0]!;
    assert.equal(p0.content![0]!.marks![0]!.attrs?.highlight, '#fef08a');
    assert.equal(p0.content![1]!.marks![0]!.type, 'superscript');
    assert.equal(p0.content![2]!.marks![0]!.type, 'subscript');

    assert.equal(clean.content![2]!.attrs?.widthPct, '50');
    assert.equal(clean.content![2]!.attrs?.align, 'center');
    assert.equal(clean.content![3]!.attrs?.widthPct, undefined);
    assert.equal(clean.content![3]!.attrs?.align, undefined);
  });

  it('converts multi-line tab-separated clipboard text into a structured table and ignores non-TSV', () => {
    assert.equal(buildQuotationTableFromTabularText('Single line\tonly'), null);
    assert.equal(buildQuotationTableFromTabularText('Line 1\nLine 2'), null);

    const table = buildQuotationTableFromTabularText('Item\tQty\tRate\nACB 1600A\t1\t48000\nMCCB 400A\t4\t12500');
    assert.ok(table);
    assert.equal(table.type, 'table');
    assert.equal(table.content.length, 3);
    assert.equal(table.content[0].content[0].type, 'tableHeader');
    assert.equal(table.content[1].content[0].type, 'tableCell');
    assert.equal(table.content[1].content[0].content[0].content[0].text, 'ACB 1600A');
  });

  it('exports callouts, highlights, superscript/subscript, and sized images cleanly to PDF & DOCX', async () => {
    const pngDataUri = `data:image/png;base64,${getColoredBadgePngFallback('#1D4ED8').toString('base64')}`;
    const quotation = {
      quotation_no: 'QT/2026-27/0301',
      revision_no: 0,
      doc_kind: 'QUOTATION',
      issue_date: '2026-12-16',
      subject: 'Upgraded Rich Formatting Export Test',
      customer_snapshot: { name: 'Client Lead' },
      body_doc: {
        type: 'doc',
        content: [
          {
            type: 'callout',
            attrs: { tone: 'warning' },
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: 'EXCLUDED: Civil foundation ', marks: [{ type: 'textStyle', attrs: { highlight: '#fef08a' } }] },
                  { type: 'text', text: '10mm' },
                  { type: 'text', text: '2', marks: [{ type: 'superscript' }] },
                  { type: 'text', text: ' H' },
                  { type: 'text', text: '2', marks: [{ type: 'subscript' }] },
                  { type: 'text', text: 'O' },
                ],
              },
            ],
          },
          {
            type: 'image',
            attrs: { src: pngDataUri, alt: 'Badge', widthPct: '50', align: 'center' },
          },
        ],
      },
      summary_config: { enabled: false, currency: 'INR', show_gst_breakdown: false, gst_mode: 'none', gst_rate: 18, subtotal_override: null, tax_amount: null, grand_total: null, amount_in_words: false },
    };

    const firm = { name: 'Apex Electrical Engineering' };
    const [pdfBuf, docxBuf] = await Promise.all([
      exportQuotationToPdfBuffer(quotation, firm),
      exportQuotationToDocxBuffer(quotation, firm),
    ]);

    assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');
    assert.equal(docxBuf.subarray(0, 2).toString('utf8'), 'PK');

    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(docxBuf);
    const docXml = await zip.file('word/document.xml')?.async('string');
    assert.ok(docXml?.includes('EXCLUDED: Civil foundation'), 'DOCX should include callout text');
    assert.ok(docXml?.includes('FEF08A'), 'DOCX should include highlight shading');
    assert.ok(docXml?.includes('superscript'), 'DOCX should include superscript');
    assert.ok(docXml?.includes('subscript'), 'DOCX should include subscript');
  });
});
