// @ts-ignore - pdfmake server-side entry point
import pdfMake from 'pdfmake';
import { dejavuVfs } from '../accounting/vfs-dejavu-fonts';
import { registerPdfMakeFonts } from '../../../shared/utils/pdfmake-fonts';
import { formatDate } from '../../../shared/utils/date-format';
import { formatInrNumber, type ProseMirrorNode } from '../../../shared/utils/quotation-doc';
import { resolveQuotationTotals } from './quotation-summary';

async function createQuotationPdfBuffer(docDefinition: any): Promise<Buffer> {
  if (!docDefinition.defaultStyle) docDefinition.defaultStyle = {};
  if (!docDefinition.defaultStyle.font) docDefinition.defaultStyle.font = 'DejaVuSans';
  registerPdfMakeFonts(pdfMake, dejavuVfs);

  const doc = (pdfMake as any).createPdf(docDefinition);
  const stream = await doc.getStream();

  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', (err: any) => reject(err));
    stream.end();
  });
}

function inlineNodeToPdfRun(node: ProseMirrorNode): any {
  if (node.type === 'hardBreak') {
    return { text: '\n' };
  }
  const text = node.text || '';
  const marks = node.marks || [];
  const run: any = { text };

  for (const m of marks) {
    if (m.type === 'bold') run.bold = true;
    if (m.type === 'italic') run.italics = true;
    if (m.type === 'underline') run.decoration = 'underline';
    if (m.type === 'strike') run.decoration = 'lineThrough';
    if (m.type === 'code') {
      run.background = '#F1F5F9';
      run.color = '#0F172A';
    }
    if (m.type === 'textStyle') {
      if (m.attrs?.color) {
        run.color = m.attrs.color;
      }
      if (m.attrs?.fontSize) {
        const px = Number.parseFloat(String(m.attrs.fontSize));
        if (Number.isFinite(px) && px >= 8 && px <= 48) {
          run.fontSize = Math.round(px * 0.72 * 10) / 10;
        }
      }
    }
    if (m.type === 'link' && m.attrs?.href) {
      run.link = m.attrs.href;
      run.color = '#2563EB';
      run.decoration = 'underline';
    }
  }
  return run;
}

function blockToPdfInlineRuns(node: ProseMirrorNode): any[] {
  if (!Array.isArray(node.content) || node.content.length === 0) {
    return [{ text: ' ' }];
  }
  return node.content.map(inlineNodeToPdfRun);
}

function renderListToPdf(listNode: ProseMirrorNode, ordered: boolean, depth = 0): any {
  const items = (listNode.content || []).filter(n => n.type === 'listItem');
  const renderedItems = items.map((item) => {
    const subBlocks = (item.content || []).map(child => {
      if (child.type === 'bulletList') return renderListToPdf(child, false, depth + 1);
      if (child.type === 'orderedList') return renderListToPdf(child, true, depth + 1);
      return convertBlockNodeToPdf(child);
    }).flat();

    if (subBlocks.length === 1) return subBlocks[0];
    return { stack: subBlocks, margin: [0, 1, 0, 2] };
  });

  if (ordered) {
    return {
      ol: renderedItems,
      margin: [depth > 0 ? 10 : 4, 2, 0, 4],
      type: depth % 2 === 1 ? 'lower-alpha' : 'decimal',
    };
  }
  return {
    ul: renderedItems,
    margin: [depth > 0 ? 10 : 4, 2, 0, 4],
  };
}

function renderTableToPdf(tableNode: ProseMirrorNode): any {
  const rows = (tableNode.content || []).filter(n => n.type === 'tableRow');
  if (rows.length === 0) return { text: '' };

  // Compute physical column count accounting for colspan on row 0
  let colCount = 0;
  for (const cell of rows[0]!.content || []) {
    colCount += Number(cell.attrs?.colspan || 1);
  }
  if (colCount <= 0) colCount = 1;

  // Build proportional widths from stored colwidth or smart defaults
  const firstRowCells = rows[0]!.content || [];
  const rawWidths: Array<number | null> = [];
  for (const cell of firstRowCells) {
    const span = Number(cell.attrs?.colspan || 1);
    const cw = Array.isArray(cell.attrs?.colwidth) ? cell.attrs.colwidth : [];
    for (let s = 0; s < span; s++) {
      rawWidths.push(typeof cw[s] === 'number' && cw[s] > 0 ? cw[s] : null);
    }
  }

  let widths: any[];
  if (rawWidths.length === colCount && rawWidths.every(w => w !== null)) {
    const sum = rawWidths.reduce((a, b) => (a || 0) + (b || 0), 0) || 1;
    widths = rawWidths.map(w => `${Math.max(8, Math.round(((w || 50) / sum) * 100))}%`);
  } else if (colCount === 2) {
    widths = ['32%', '*'];
  } else {
    widths = Array.from({ length: colCount }, (_, idx) => (idx === 0 || (colCount >= 4 && idx === 1) ? '*' : 'auto'));
    if (widths.every(w => w === 'auto')) widths[0] = '*';
  }

  // Track occupied grid slots for rowspan/colspan placeholder cells required by pdfmake
  const occupied: boolean[][] = Array.from({ length: rows.length }, () => Array(colCount).fill(false));
  const body: any[][] = [];

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!;
    const pdfRow: any[] = [];
    const rowCells = row.content || [];
    let cIdx = 0;
    let srcIdx = 0;

    while (cIdx < colCount) {
      if (occupied[r]![cIdx]) {
        pdfRow.push({});
        cIdx++;
        continue;
      }

      const cell = rowCells[srcIdx++];
      if (!cell) {
        pdfRow.push({ text: '' });
        cIdx++;
        continue;
      }

      const colSpan = Math.min(colCount - cIdx, Math.max(1, Number(cell.attrs?.colspan || 1)));
      const rowSpan = Math.min(rows.length - r, Math.max(1, Number(cell.attrs?.rowspan || 1)));
      const isHeader = cell.type === 'tableHeader';
      const isSectionHeader = row.attrs?.rowRole === 'section_header' || cell.attrs?.cellRole === 'section_header';
      const isTotalRow = row.attrs?.rowRole === 'total_row' || cell.attrs?.cellRole === 'total_row';

      for (let rr = r; rr < r + rowSpan; rr++) {
        for (let cc = cIdx; cc < cIdx + colSpan; cc++) {
          if (rr !== r || cc !== cIdx) {
            if (occupied[rr]) occupied[rr]![cc] = true;
          }
        }
      }

      const cellStack = (cell.content || []).map(child => convertBlockNodeToPdf(child, true)).flat();
      const alignAttr = cell.attrs?.textAlign || cell.content?.[0]?.attrs?.textAlign;
      const customBg = typeof cell.attrs?.background === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(cell.attrs.background)
        ? cell.attrs.background
        : undefined;
      const customTextColor = typeof cell.attrs?.textColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(cell.attrs.textColor)
        ? cell.attrs.textColor
        : undefined;

      const cellStyle: Record<string, any> = isHeader
        ? { fillColor: '#0F172A', color: '#FFFFFF', bold: true, fontSize: 8.5 }
        : isSectionHeader
          ? { fillColor: customBg || '#F1F5F9', bold: true, color: customTextColor || '#0F172A' }
          : isTotalRow
            ? { fillColor: customBg || '#F8FAFC', bold: true, color: customTextColor || '#0F172A' }
            : {
                ...(customBg ? { fillColor: customBg } : {}),
                ...(customTextColor ? { color: customTextColor } : {}),
              };

      const pdfCell: any = {
        stack: cellStack.length > 0 ? cellStack : [{ text: '' }],
        ...(colSpan > 1 ? { colSpan } : {}),
        ...(rowSpan > 1 ? { rowSpan } : {}),
        ...(alignAttr ? { alignment: alignAttr } : {}),
        ...cellStyle,
        margin: [4, 4, 4, 4],
      };

      pdfRow.push(pdfCell);
      cIdx++;
    }

    body.push(pdfRow);
  }

  const firstRowIsHeader = rows[0]!.content?.every(c => c.type === 'tableHeader') ?? false;

  return {
    table: {
      headerRows: firstRowIsHeader ? 1 : 0,
      dontBreakRows: true,
      widths,
      body,
    },
    layout: {
      hLineWidth: () => 0.6,
      vLineWidth: () => 0.6,
      hLineColor: () => '#CBD5E1',
      vLineColor: () => '#CBD5E1',
      paddingLeft: () => 2,
      paddingRight: () => 2,
      paddingTop: () => 2,
      paddingBottom: () => 2,
    },
    margin: [0, 6, 0, 8],
  };
}

function convertBlockNodeToPdf(node: ProseMirrorNode, insideCell = false): any[] {
  switch (node.type) {
    case 'paragraph': {
      const align = node.attrs?.textAlign;
      const runs = blockToPdfInlineRuns(node);
      return [
        {
          text: runs,
          ...(align ? { alignment: align } : {}),
          margin: insideCell ? [0, 1, 0, 1] : [0, 2, 0, 4],
          fontSize: insideCell ? 8.5 : 9.5,
          lineHeight: 1.3,
        },
      ];
    }
    case 'heading': {
      const level = Number(node.attrs?.level || 2);
      const fontSize = level === 1 ? 15 : level === 2 ? 12.5 : 10.5;
      return [
        {
          text: blockToPdfInlineRuns(node),
          bold: true,
          fontSize,
          color: '#0F172A',
          ...(node.attrs?.textAlign ? { alignment: node.attrs.textAlign } : {}),
          margin: [0, 8, 0, 4],
        },
      ];
    }
    case 'bulletList':
      return [renderListToPdf(node, false)];
    case 'orderedList':
      return [renderListToPdf(node, true)];
    case 'blockquote': {
      const inner = (node.content || []).map(c => convertBlockNodeToPdf(c, true)).flat();
      return [
        {
          table: {
            widths: ['*'],
            body: [[{ stack: inner, margin: [8, 4, 4, 4], border: [true, false, false, false] }]],
          },
          layout: {
            vLineWidth: (i: number) => (i === 0 ? 2.5 : 0),
            hLineWidth: () => 0,
            vLineColor: () => '#64748B',
          },
          margin: [0, 4, 0, 6],
        },
      ];
    }
    case 'codeBlock': {
      const codeText = (node.content || []).map(c => c.text || '').join('');
      return [
        {
          table: {
            widths: ['*'],
            body: [[{ text: codeText || ' ', fontSize: 8, fillColor: '#F8FAFC', margin: [6, 5, 6, 5] }]],
          },
          layout: 'noBorders',
          margin: [0, 4, 0, 6],
        },
      ];
    }
    case 'horizontalRule':
      return [
        {
          canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.75, lineColor: '#CBD5E1' }],
          margin: [0, 6, 0, 6],
        },
      ];
    case 'pageBreak':
      return [{ text: '', pageBreak: 'before' }];
    case 'image': {
      const src = node.attrs?.src;
      if (typeof src === 'string' && src.startsWith('data:image/')) {
        return [{ image: src, fit: [480, 260], margin: [0, 6, 0, 6] }];
      }
      return [{ text: `[Image: ${node.attrs?.alt || src || 'Attached'}]`, italics: true, color: '#64748B', fontSize: 8.5 }];
    }
    case 'table':
      return [renderTableToPdf(node)];
    default:
      return [];
  }
}

function getKindTitle(kind?: string): string {
  const map: Record<string, string> = {
    QUOTATION: 'QUOTATION',
    ESTIMATE: 'ESTIMATE',
    RATE_SCHEDULE: 'RATE SCHEDULE',
    PROPOSAL: 'COMMERCIAL PROPOSAL',
  };
  return map[String(kind || '').toUpperCase()] || 'QUOTATION';
}

export async function exportQuotationToPdfBuffer(quotation: any, firm: any): Promise<Buffer> {
  const firmName = String(firm?.name || firm?.legal_name || 'Company');
  const activeLoc =
    firm?.locations?.find((l: any) => l.gst_number && l.gst_number === quotation.firm_gstin) ||
    firm?.locations?.find((l: any) => l.is_default) ||
    firm?.locations?.[0];

  const firmAddress = activeLoc?.address || firm?.address || '';
  const firmCityState = [activeLoc?.city || firm?.city, activeLoc?.state || firm?.state, activeLoc?.pincode || firm?.pincode]
    .filter(Boolean)
    .join(', ');
  const firmGstin = quotation.firm_gstin || activeLoc?.gst_number || firm?.gst_number || '';
  const firmContact = [firm?.phone_number ? `Ph: ${firm.phone_number}` : '', firm?.email ? `Email: ${firm.email}` : '']
    .filter(Boolean)
    .join('  |  ');

  const cust = quotation.customer_snapshot || {};
  const issueDateStr = formatDate(quotation.issue_date, quotation.issue_date || '');
  const validUntilStr = quotation.valid_until ? formatDate(quotation.valid_until, quotation.valid_until) : '';
  const revLabel = quotation.revision_no > 0 ? ` (Rev ${quotation.revision_no})` : '';

  const bodyNodes: any[] = [];
  const docContent = quotation.body_doc?.content || [];
  for (const node of docContent) {
    bodyNodes.push(...convertBlockNodeToPdf(node));
  }

  const resolvedTotals = resolveQuotationTotals(quotation.body_doc, quotation.summary_config);
  const summaryNodes: any[] = [];

  if (resolvedTotals.enabled) {
    const curPrefix = resolvedTotals.currency === 'INR' ? '₹ ' : `${resolvedTotals.currency} `;
    const summaryBody: any[][] = [
      [{ text: 'Taxable / Subtotal', bold: true }, { text: `${curPrefix}${formatInrNumber(resolvedTotals.subtotal)}`, alignment: 'right' }],
    ];
    if (resolvedTotals.cgst > 0 || resolvedTotals.sgst > 0) {
      summaryBody.push(
        [{ text: 'CGST' }, { text: `${curPrefix}${formatInrNumber(resolvedTotals.cgst)}`, alignment: 'right' }],
        [{ text: 'SGST' }, { text: `${curPrefix}${formatInrNumber(resolvedTotals.sgst)}`, alignment: 'right' }]
      );
    }
    if (resolvedTotals.igst > 0) {
      summaryBody.push([{ text: 'IGST' }, { text: `${curPrefix}${formatInrNumber(resolvedTotals.igst)}`, alignment: 'right' }]);
    }
    summaryBody.push([
      { text: 'Grand Total', bold: true, fillColor: '#0F172A', color: '#FFFFFF' },
      { text: `${curPrefix}${formatInrNumber(resolvedTotals.grandTotal)}`, bold: true, alignment: 'right', fillColor: '#0F172A', color: '#FFFFFF' },
    ]);

    summaryNodes.push({
      columns: [
        {
          width: '*',
          text: resolvedTotals.amountInWords ? `Amount in Words:\n${resolvedTotals.amountInWords}` : '',
          fontSize: 8.5,
          color: '#334155',
          margin: [0, 4, 12, 0],
        },
        {
          width: 220,
          table: {
            widths: ['*', 95],
            body: summaryBody,
          },
          layout: {
            hLineWidth: () => 0.6,
            vLineWidth: () => 0.6,
            hLineColor: () => '#CBD5E1',
            vLineColor: () => '#CBD5E1',
          },
        },
      ],
      margin: [0, 10, 0, 10],
    });
  }

  const docDefinition = {
    pageSize: 'A4',
    pageMargins: [36, 36, 36, 44],
    defaultStyle: { font: 'DejaVuSans', fontSize: 9.5, color: '#1E293B' },
    footer: (currentPage: number, pageCount: number) => ({
      columns: [
        { text: `${quotation.quotation_no}${revLabel}  •  ${firmName}`, fontSize: 7.5, color: '#64748B', margin: [36, 12, 0, 0] },
        { text: `Page ${currentPage} of ${pageCount}`, alignment: 'right', fontSize: 7.5, color: '#64748B', margin: [0, 12, 36, 0] },
      ],
    }),
    content: [
      // Firm Letterhead Header
      {
        columns: [
          {
            width: '*',
            stack: [
              { text: firmName.toUpperCase(), fontSize: 15, bold: true, color: '#0F172A' },
              ...(firmAddress ? [{ text: firmAddress, fontSize: 8.5, color: '#475569', margin: [0, 2, 0, 0] }] : []),
              ...(firmCityState ? [{ text: firmCityState, fontSize: 8.5, color: '#475569' }] : []),
              ...(firmGstin ? [{ text: `GSTIN: ${firmGstin}`, fontSize: 8.5, bold: true, color: '#0F172A', margin: [0, 2, 0, 0] }] : []),
              ...(firmContact ? [{ text: firmContact, fontSize: 8, color: '#64748B', margin: [0, 1, 0, 0] }] : []),
            ],
          },
          {
            width: 190,
            alignment: 'right',
            stack: [
              { text: getKindTitle(quotation.doc_kind), fontSize: 14, bold: true, color: '#1D4ED8' },
              { text: `${quotation.quotation_no}${revLabel}`, fontSize: 10.5, bold: true, color: '#0F172A', margin: [0, 2, 0, 0] },
              { text: `Date: ${issueDateStr}`, fontSize: 8.5, color: '#475569', margin: [0, 2, 0, 0] },
              ...(validUntilStr ? [{ text: `Valid Until: ${validUntilStr}`, fontSize: 8.5, color: '#475569' }] : []),
              ...(quotation.reference ? [{ text: `Ref: ${quotation.reference}`, fontSize: 8, color: '#64748B' }] : []),
            ],
          },
        ],
        margin: [0, 0, 0, 8],
      },
      {
        canvas: [{ type: 'line', x1: 0, y1: 0, x2: 523, y2: 0, lineWidth: 1.5, lineColor: '#0F172A' }],
        margin: [0, 0, 0, 10],
      },
      // Customer & Subject Box
      {
        table: {
          widths: ['*'],
          body: [
            [
              {
                stack: [
                  { text: 'TO,', fontSize: 7.5, bold: true, color: '#64748B' },
                  { text: cust.company || cust.name || 'Valued Customer', fontSize: 10.5, bold: true, color: '#0F172A', margin: [0, 1, 0, 0] },
                  ...(cust.attention ? [{ text: `Kind Attn: ${cust.attention}`, fontSize: 8.5, color: '#334155' }] : []),
                  ...(cust.address ? [{ text: cust.address, fontSize: 8.5, color: '#475569' }] : []),
                  ...([cust.state, cust.gstin ? `GSTIN: ${cust.gstin}` : '', cust.phone ? `Ph: ${cust.phone}` : '', cust.email ? `Email: ${cust.email}` : ''].filter(Boolean).length > 0
                    ? [{
                        text: [cust.state, cust.gstin ? `GSTIN: ${cust.gstin}` : '', cust.phone ? `Ph: ${cust.phone}` : '', cust.email ? `Email: ${cust.email}` : '']
                          .filter(Boolean)
                          .join('  |  '),
                        fontSize: 8,
                        color: '#64748B',
                        margin: [0, 2, 0, 0],
                      }]
                    : []),
                  {
                    text: [{ text: 'Subject: ', bold: true }, { text: quotation.subject || '' }],
                    fontSize: 9.5,
                    color: '#0F172A',
                    margin: [0, 5, 0, 0],
                  },
                ],
                fillColor: '#F8FAFC',
                margin: [8, 6, 8, 6],
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
          hLineColor: () => '#CBD5E1',
          vLineColor: () => '#CBD5E1',
        },
        margin: [0, 0, 0, 10],
      },
      // Dynamic Body
      ...bodyNodes,
      // Optional Commercial Summary
      ...summaryNodes,
      // Signatory Block
      {
        columns: [
          { width: '*', text: '' },
          {
            width: 210,
            alignment: 'right',
            stack: [
              { text: `For ${firmName}`, bold: true, fontSize: 9, color: '#0F172A', margin: [0, 18, 0, 28] },
              { text: 'Authorized Signatory', fontSize: 8.5, color: '#64748B' },
            ],
          },
        ],
      },
    ],
  };

  return createQuotationPdfBuffer(docDefinition);
}
