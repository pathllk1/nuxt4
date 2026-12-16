// @ts-ignore - pdfmake server-side entry point
import pdfMake from 'pdfmake';
import { dejavuVfs } from '../accounting/vfs-dejavu-fonts';
import { registerPdfMakeFonts } from '../../../shared/utils/pdfmake-fonts';
import { formatDate } from '../../../shared/utils/date-format';
import { formatInrNumber, isSafeLinkHref, resolveActiveQuotationTerms, type ProseMirrorNode } from '../../../shared/utils/quotation-doc';
import { resolveQuotationTotals } from './quotation-summary';
import {
  buildBrandMonogramSvg,
  buildCornerWatermarkSvg,
  buildVectorIconSvg,
  extractFirmLetterheadProfile,
  extractSafeSvgLogoMarkup,
  getKindTheme,
  isDarkHexColor,
  type FirmLetterheadProfile,
  type FirmStatutoryBadge,
  type LetterheadIconName,
  type LetterheadTheme,
} from './quotation-letterhead';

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
  const decorations = new Set<string>();

  for (const m of marks) {
    if (m.type === 'bold') run.bold = true;
    if (m.type === 'italic') run.italics = true;
    if (m.type === 'underline') decorations.add('underline');
    if (m.type === 'strike') decorations.add('lineThrough');
    if (m.type === 'superscript') run.sup = true;
    if (m.type === 'subscript') run.sub = true;
    if (m.type === 'code') {
      run.background = '#F1F5F9';
      run.color = '#0F172A';
    }
    if (m.type === 'textStyle') {
      if (m.attrs?.color) {
        run.color = m.attrs.color;
      }
      if (m.attrs?.highlight && !run.background) {
        run.background = m.attrs.highlight;
      }
      if (m.attrs?.fontSize) {
        const px = Number.parseFloat(String(m.attrs.fontSize));
        if (Number.isFinite(px) && px >= 8 && px <= 48) {
          run.fontSize = Math.round(px * 0.72 * 10) / 10;
        }
      }
    }
    if (m.type === 'link' && isSafeLinkHref(m.attrs?.href)) {
      run.link = String(m.attrs!.href).trim();
      if (!run.color) run.color = '#2563EB';
      decorations.add('underline');
    }
  }

  if (decorations.size === 1) {
    run.decoration = Array.from(decorations)[0];
  } else if (decorations.size > 1) {
    run.decoration = Array.from(decorations);
  }
  return run;
}

function blockToPdfInlineRuns(node: ProseMirrorNode): any[] {
  if (!Array.isArray(node.content) || node.content.length === 0) {
    return [{ text: ' ' }];
  }
  return node.content.map(inlineNodeToPdfRun);
}

function renderListToPdf(listNode: ProseMirrorNode, ordered: boolean, theme: LetterheadTheme, depth = 0): any {
  const items = (listNode.content || []).filter(n => n.type === 'listItem');
  const renderedItems = items.map((item) => {
    const subBlocks = (item.content || [])
      .map((child) => {
        if (child.type === 'bulletList') return renderListToPdf(child, false, theme, depth + 1);
        if (child.type === 'orderedList') return renderListToPdf(child, true, theme, depth + 1);
        return convertBlockNodeToPdf(child, theme);
      })
      .flat();

    if (subBlocks.length === 1) return subBlocks[0];
    return { stack: subBlocks, margin: [0, 1, 0, 2] };
  });

  if (ordered) {
    const startNum = typeof listNode.attrs?.start === 'number' && listNode.attrs.start > 1
      ? Math.floor(listNode.attrs.start)
      : undefined;
    return {
      ol: renderedItems,
      ...(startNum ? { start: startNum } : {}),
      margin: [depth > 0 ? 10 : 4, 2, 0, 4],
      type: depth % 2 === 1 ? 'lower-alpha' : 'decimal',
    };
  }
  return {
    ul: renderedItems,
    margin: [depth > 0 ? 10 : 4, 2, 0, 4],
  };
}

function renderTableToPdf(tableNode: ProseMirrorNode, theme: LetterheadTheme): any {
  const rows = (tableNode.content || []).filter(n => n.type === 'tableRow');
  if (rows.length === 0) return { text: '' };

  let colCount = 0;
  for (const cell of rows[0]!.content || []) {
    colCount += Number(cell.attrs?.colspan || 1);
  }
  if (colCount <= 0) colCount = 1;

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

      const cellStack = (cell.content || []).map(child => convertBlockNodeToPdf(child, theme, true)).flat();
      const alignAttr = cell.attrs?.textAlign || cell.content?.[0]?.attrs?.textAlign;
      const customBg =
        typeof cell.attrs?.background === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(cell.attrs.background)
          ? cell.attrs.background
          : undefined;
      const customTextColor =
        typeof cell.attrs?.textColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(cell.attrs.textColor)
          ? cell.attrs.textColor
          : undefined;

      const isDarkCustomBg = isDarkHexColor(customBg);
      const effectiveTextColor = customTextColor || (isDarkCustomBg ? '#FFFFFF' : undefined);

      const cellStyle: Record<string, any> = isHeader
        ? {
            fillColor: customBg || theme.softBg,
            color: effectiveTextColor || theme.deepAccent,
            bold: true,
            fontSize: 8.2,
            characterSpacing: 0.25,
          }
        : isSectionHeader
          ? { fillColor: customBg || '#F1F5F9', bold: true, color: effectiveTextColor || '#0F172A' }
          : isTotalRow
            ? { fillColor: customBg || theme.softBg, bold: true, color: effectiveTextColor || theme.deepAccent }
            : {
                ...(customBg ? { fillColor: customBg } : r % 2 === 0 ? { fillColor: theme.subtleBg } : {}),
                ...(effectiveTextColor ? { color: effectiveTextColor } : {}),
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
      hLineWidth: (i: number) => (i === 1 ? 1 : 0.45),
      vLineWidth: (i: number, node: any) => (i === 0 || i === node.table.widths.length ? 0.5 : 0.35),
      hLineColor: (i: number) => (i === 1 ? theme.strongBorder : '#E2E8F0'),
      vLineColor: (i: number, node: any) => (i === 0 || i === node.table.widths.length ? '#CBD5E1' : '#F1F5F9'),
      paddingLeft: () => 2,
      paddingRight: () => 2,
      paddingTop: () => 2,
      paddingBottom: () => 2,
    },
    margin: [0, 6, 0, 8],
  };
}

function convertBlockNodeToPdf(node: ProseMirrorNode, theme: LetterheadTheme, insideCell = false): any[] {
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
      return [renderListToPdf(node, false, theme)];
    case 'orderedList':
      return [renderListToPdf(node, true, theme)];
    case 'blockquote': {
      const inner = (node.content || []).map(c => convertBlockNodeToPdf(c, theme, true)).flat();
      return [
        {
          table: {
            widths: ['*'],
            body: [[{ stack: inner, margin: [8, 4, 4, 4], border: [true, false, false, false] }]],
          },
          layout: {
            vLineWidth: (i: number) => (i === 0 ? 2.5 : 0),
            hLineWidth: () => 0,
            vLineColor: () => theme.highlight,
          },
          margin: [0, 4, 0, 6],
        },
      ];
    }
    case 'callout': {
      const tone = String(node.attrs?.tone || 'info');
      const palette =
        tone === 'warning'
          ? { fill: '#FFFBEB', border: '#D97706' }
          : tone === 'success'
            ? { fill: '#ECFDF5', border: '#059669' }
            : tone === 'danger'
              ? { fill: '#FFF1F2', border: '#E11D48' }
              : { fill: '#EFF6FF', border: '#2563EB' };
      const inner = (node.content || []).map(c => convertBlockNodeToPdf(c, theme, true)).flat();
      return [
        {
          table: {
            widths: ['*'],
            dontBreakRows: true,
            body: [
              [
                {
                  stack: inner.length > 0 ? inner : [{ text: ' ' }],
                  fillColor: palette.fill,
                  margin: [8, 5, 8, 5],
                  border: [true, false, false, false],
                },
              ],
            ],
          },
          layout: {
            vLineWidth: (i: number) => (i === 0 ? 3 : 0),
            hLineWidth: () => 0,
            vLineColor: () => palette.border,
            paddingLeft: () => 0,
            paddingRight: () => 0,
            paddingTop: () => 0,
            paddingBottom: () => 0,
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
          canvas: [{ type: 'line', x1: 0, y1: 0, x2: 531, y2: 0, lineWidth: 0.75, lineColor: '#CBD5E1' }],
          margin: [0, 6, 0, 6],
        },
      ];
    case 'pageBreak':
      return [{ text: '', pageBreak: 'before' }];
    case 'image': {
      const src = typeof node.attrs?.src === 'string' ? node.attrs.src.trim() : '';
      const maxW = insideCell ? 150 : 490;
      const maxH = insideCell ? 95 : 260;
      const widthPct = Number(node.attrs?.widthPct);
      const scaledW =
        Number.isFinite(widthPct) && [25, 50, 75, 100].includes(widthPct)
          ? Math.round((maxW * widthPct) / 100)
          : maxW;
      const imgFit = [scaledW, maxH];
      const align = ['left', 'center', 'right'].includes(node.attrs?.align) ? node.attrs?.align : undefined;
      if (/^data:image\/(png|jpeg|jpg);base64,/i.test(src)) {
        return [{ image: src, fit: imgFit, ...(align ? { alignment: align } : {}), margin: [0, 4, 0, 4] }];
      }
      const svgMatch = src.match(/^data:image\/svg\+xml;base64,([a-zA-Z0-9+/=\s]+)$/i);
      if (svgMatch?.[1]) {
        const safeSvg = extractSafeSvgLogoMarkup(svgMatch[1].replace(/\s+/g, ''));
        if (safeSvg) {
          return [{ svg: safeSvg, fit: imgFit, ...(align ? { alignment: align } : {}), margin: [0, 4, 0, 4] }];
        }
      }
      return [{ text: `[Image: ${node.attrs?.alt || 'Attached'}]`, italics: true, color: '#64748B', fontSize: 8.5 }];
    }
    case 'table':
      return [renderTableToPdf(node, theme)];
    default:
      return [];
  }
}

function buildPdfLogoNode(firmProfile: FirmLetterheadProfile, theme: LetterheadTheme) {
  let inner: any = null;
  if (firmProfile.logo) {
    if (firmProfile.logo.ext === 'svg') {
      const safeSvg = extractSafeSvgLogoMarkup(firmProfile.logo.base64);
      if (safeSvg) {
        inner = { svg: safeSvg, width: 42, height: 42 };
      }
    } else if (firmProfile.logo.ext === 'png' || firmProfile.logo.ext === 'jpg') {
      inner = { image: firmProfile.logo.dataUri, fit: [42, 42] };
    }
  }
  if (!inner) {
    inner = {
      svg: buildBrandMonogramSvg(firmProfile.initials, theme.accent, theme.highlight, theme.warmAccent),
      width: 42,
      height: 42,
    };
  }
  return {
    width: 52,
    stack: [{ ...inner, margin: [0, 1, 0, 0] }],
  };
}

function buildPdfStatutoryPill(badge: FirmStatutoryBadge, theme: LetterheadTheme) {
  const palette =
    badge.tone === 'amber'
      ? { fill: theme.warmSoft, border: theme.warmBorder, labelColor: theme.warmInk, valColor: '#78350F' }
      : badge.tone === 'cyan'
        ? { fill: '#ECFEFF', border: '#A5F3FC', labelColor: '#0E7490', valColor: '#155E75' }
        : { fill: '#FFFFFF', border: theme.strongBorder, labelColor: theme.accent, valColor: '#0F172A' };

  return {
    width: 'auto',
    table: {
      widths: ['auto'],
      body: [
        [
          {
            text: [
              { text: `${badge.label}: `, bold: true, color: palette.labelColor },
              { text: badge.value, bold: true, color: palette.valColor },
            ],
            fontSize: 6.9,
            fillColor: palette.fill,
            margin: [4, 1.5, 4, 1.5],
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => 0.5,
      vLineWidth: () => 0.5,
      hLineColor: () => palette.border,
      vLineColor: () => palette.border,
      paddingLeft: () => 1,
      paddingRight: () => 1,
      paddingTop: () => 0.5,
      paddingBottom: () => 0.5,
    },
    margin: [0, 0, 5, 0],
  };
}

function buildPdfStatutoryRows(badges: FirmStatutoryBadge[], theme: LetterheadTheme) {
  if (badges.length === 0) return [];
  const rows: any[] = [];
  for (let i = 0; i < badges.length; i += 3) {
    rows.push({
      columns: badges.slice(i, i + 3).map(b => buildPdfStatutoryPill(b, theme)),
      margin: [0, i === 0 ? 4 : 2.5, 0, 0],
    });
  }
  return rows;
}

function pdfContactChip(icon: LetterheadIconName, text: string, iconColor: string, textColor = '#334155', bold = false) {
  return {
    width: 'auto',
    columns: [
      { svg: buildVectorIconSvg(icon, iconColor), width: 8.5, height: 8.5, margin: [0, 1, 3.5, 0] },
      { text, fontSize: 7.5, color: textColor, bold, width: 'auto' },
    ],
    margin: [0, 0, 14, 0],
  };
}

export async function exportQuotationToPdfBuffer(quotation: any, firm: any): Promise<Buffer> {
  const firmProfile = extractFirmLetterheadProfile(quotation, firm);
  const firmName = firmProfile.firmName;
  const kindTheme = getKindTheme(quotation.doc_kind);

  const cust = quotation.customer_snapshot || {};
  const issueDateStr = formatDate(quotation.issue_date, quotation.issue_date || '');
  const validUntilStr = quotation.valid_until ? formatDate(quotation.valid_until, quotation.valid_until) : '';
  const revLabel = quotation.revision_no > 0 ? ` (Rev ${quotation.revision_no})` : '';

  const recipientPrimary = String(cust.company || cust.name || 'Valued Customer').trim();
  const recipientAttn = cust.attention
    ? String(cust.attention).trim()
    : cust.company && cust.name && cust.company.trim() !== cust.name.trim()
      ? String(cust.name).trim()
      : '';
  const addressLines = String(cust.address || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (
    cust.state &&
    !addressLines.some(l => l.toLowerCase().includes(String(cust.state).trim().toLowerCase()))
  ) {
    addressLines.push(String(cust.state).trim());
  }
  const recipientMetaLine = [
    cust.phone ? `Ph: ${cust.phone}` : '',
    cust.email ? `Email: ${cust.email}` : '',
    cust.gstin ? `GSTIN: ${cust.gstin}` : '',
  ]
    .filter(Boolean)
    .join('  •  ');

  // 2-Row Overflow-Safe Contact Stack (Row 1: Full-width Address, Row 2: Direct Channels)
  const directContactChips: any[] = [];
  if (firmProfile.phone) {
    directContactChips.push(pdfContactChip('phone', firmProfile.phone, kindTheme.iconColors.phone, '#0F172A', true));
  }
  if (firmProfile.email) {
    directContactChips.push(pdfContactChip('mail', firmProfile.email, kindTheme.iconColors.mail, '#334155'));
  }
  if (firmProfile.website) {
    directContactChips.push(pdfContactChip('globe', firmProfile.website, kindTheme.iconColors.globe, kindTheme.accent, true));
  }

  const contactStripStack: any[] = [];
  if (firmProfile.fullAddress) {
    contactStripStack.push({
      columns: [
        { svg: buildVectorIconSvg('pin', kindTheme.iconColors.pin), width: 8.5, height: 8.5, margin: [0, 1, 4, 0] },
        { text: firmProfile.fullAddress, fontSize: 7.5, color: '#334155', width: '*', lineHeight: 1.25 },
      ],
      margin: [0, 0, 0, directContactChips.length > 0 ? 3 : 0],
    });
  }
  if (directContactChips.length > 0) {
    contactStripStack.push({
      columns: directContactChips,
    });
  }

  const rawSpecRows: Array<{ icon: LetterheadIconName; iconColor: string; label: string; value: string; valueColor: string; valueSize: number; valueBold: boolean }> = [
    { icon: 'hash', iconColor: kindTheme.accent, label: 'REFERENCE', value: `${quotation.quotation_no || 'DRAFT'}${revLabel}`, valueColor: kindTheme.accent, valueSize: 8.5, valueBold: true },
    { icon: 'calendar', iconColor: kindTheme.highlight, label: 'ISSUE DATE', value: issueDateStr, valueColor: '#0F172A', valueSize: 8.5, valueBold: true },
  ];
  if (validUntilStr) {
    rawSpecRows.push({ icon: 'clock', iconColor: kindTheme.warmAccent, label: 'VALID UNTIL', value: validUntilStr, valueColor: '#334155', valueSize: 8.3, valueBold: true });
  }
  if (quotation.reference) {
    rawSpecRows.push({ icon: 'doc', iconColor: '#475569', label: 'YOUR RFQ / REF', value: String(quotation.reference), valueColor: '#334155', valueSize: 8.2, valueBold: false });
  }
  const metaSpecRows: any[][] = rawSpecRows.map((row, idx) => {
    const zebraFill = idx % 2 === 0 ? kindTheme.subtleBg : undefined;
    return [
      {
        columns: [
          { svg: buildVectorIconSvg(row.icon, row.iconColor), width: 7.5, height: 7.5, margin: [0, 1.5, 3, 0] },
          { text: row.label, fontSize: 6.8, bold: true, color: '#64748B', characterSpacing: 0.5 },
        ],
        ...(zebraFill ? { fillColor: zebraFill } : {}),
      },
      {
        text: row.value,
        fontSize: row.valueSize,
        bold: row.valueBold,
        color: row.valueColor,
        alignment: 'right',
        ...(zebraFill ? { fillColor: zebraFill } : {}),
      },
    ];
  });

  const bodyNodes: any[] = [];
  const docContent = quotation.body_doc?.content || [];
  for (const node of docContent) {
    bodyNodes.push(...convertBlockNodeToPdf(node, kindTheme));
  }

  const resolvedTotals = resolveQuotationTotals(quotation.body_doc, quotation.summary_config);
  const summaryNodes: any[] = [];

  if (resolvedTotals.enabled) {
    const curPrefix = resolvedTotals.currency === 'INR' ? '₹ ' : `${resolvedTotals.currency} `;
    const summaryBody: any[][] = [
      [{ text: 'Taxable / Subtotal', bold: true, color: '#334155' }, { text: `${curPrefix}${formatInrNumber(resolvedTotals.subtotal)}`, alignment: 'right', color: '#0F172A' }],
    ];
    if (resolvedTotals.cgst > 0 || resolvedTotals.sgst > 0) {
      summaryBody.push(
        [{ text: 'CGST', color: '#475569' }, { text: `${curPrefix}${formatInrNumber(resolvedTotals.cgst)}`, alignment: 'right', color: '#0F172A' }],
        [{ text: 'SGST', color: '#475569' }, { text: `${curPrefix}${formatInrNumber(resolvedTotals.sgst)}`, alignment: 'right', color: '#0F172A' }]
      );
    }
    if (resolvedTotals.igst > 0) {
      summaryBody.push([{ text: 'IGST', color: '#475569' }, { text: `${curPrefix}${formatInrNumber(resolvedTotals.igst)}`, alignment: 'right', color: '#0F172A' }]);
    }
    summaryBody.push([
      { text: 'Grand Total', bold: true, fillColor: kindTheme.softBg, color: kindTheme.deepAccent, fontSize: 9.5 },
      { text: `${curPrefix}${formatInrNumber(resolvedTotals.grandTotal)}`, bold: true, alignment: 'right', fillColor: kindTheme.softBg, color: kindTheme.deepAccent, fontSize: 9.5 },
    ]);

    summaryNodes.push({
      unbreakable: true,
      columns: [
        {
          width: '*',
          text: resolvedTotals.amountInWords ? `Amount in Words:\n${resolvedTotals.amountInWords}` : '',
          fontSize: 8.5,
          color: '#475569',
          margin: [0, 4, 12, 0],
        },
        {
          width: 220,
          table: {
            widths: ['*', 95],
            body: summaryBody,
          },
          layout: {
            hLineWidth: (i: number, node: any) => (i === node.table.body.length - 1 || i === node.table.body.length ? 1 : 0.5),
            vLineWidth: () => 0.5,
            hLineColor: (i: number, node: any) => (i >= node.table.body.length - 1 ? kindTheme.accent : '#CBD5E1'),
            vLineColor: () => '#CBD5E1',
          },
        },
      ],
      margin: [0, 10, 0, 10],
    });
  }

  const activeTerms = resolveActiveQuotationTerms(quotation.terms_config);
  const termsNodes: any[] = [];
  if (activeTerms.length > 0) {
    const termsHeading =
      typeof quotation.terms_config?.heading === 'string' && quotation.terms_config.heading.trim()
        ? quotation.terms_config.heading.trim()
        : 'Terms & Conditions';

    const termsHeaderNode = {
      stack: [
        {
          text: termsHeading.toUpperCase(),
          fontSize: 8.2,
          bold: true,
          color: kindTheme.accent,
          characterSpacing: 0.6,
          margin: [0, 0, 0, 2.5],
        },
        {
          canvas: [
            { type: 'line', x1: 0, y1: 0, x2: 531, y2: 0, lineWidth: 0.6, lineColor: kindTheme.border },
          ],
          margin: [0, 0, 0, 4],
        },
      ],
    };

    const makeTermItemNode = (term: (typeof activeTerms)[number], idx: number) => ({
      unbreakable: true,
      columns: [
        {
          width: 15,
          text: `${idx + 1}.`,
          fontSize: 8.1,
          bold: true,
          color: kindTheme.accent,
        },
        {
          width: '*',
          text: term.title
            ? [
                { text: `${term.title}: `, bold: true, color: '#0F172A' },
                { text: term.text, color: '#334155' },
              ]
            : term.text,
          fontSize: 8.1,
          color: '#334155',
          lineHeight: 1.28,
        },
      ],
      margin: [0, 0, 0, 2.5],
    });

    termsNodes.push({
      margin: [0, 8, 0, 4],
      stack: [
        {
          unbreakable: true,
          stack: [termsHeaderNode, makeTermItemNode(activeTerms[0]!, 0)],
        },
        ...activeTerms.slice(1).map((term, i) => makeTermItemNode(term, i + 1)),
      ],
    });
  }

  // Option A Executive Tri-Tone Letterhead Card
  const letterheadTableBody: any[][] = [
    [
      {
        fillColor: kindTheme.softBg,
        margin: [10, 9, 10, 8],
        columns: [
          buildPdfLogoNode(firmProfile, kindTheme),
          {
            width: '*',
            stack: [
              { text: firmName.toUpperCase(), fontSize: 16.5, bold: true, color: '#0F172A', characterSpacing: 0.45, lineHeight: 1.05 },
              ...(firmProfile.tagline
                ? [{ text: firmProfile.tagline, fontSize: 8.2, bold: true, color: kindTheme.accent, margin: [0, 2, 0, 0] }]
                : []),
              ...buildPdfStatutoryRows(firmProfile.statutoryBadges, kindTheme),
            ],
            margin: [0, 0, 8, 0],
          },
          {
            width: 138,
            table: {
              widths: ['*'],
              body: [
                [
                  {
                    fillColor: '#FFFFFF',
                    margin: [7, 5, 7, 5],
                    alignment: 'right',
                    stack: [
                      { text: kindTheme.title, fontSize: 11.5, bold: true, color: kindTheme.accent, characterSpacing: 1.1 },
                      { text: kindTheme.subtitle, fontSize: 6.2, bold: true, color: '#64748B', characterSpacing: 0.7, margin: [0, 1.5, 0, 3] },
                      {
                        canvas: [
                          { type: 'rect', x: 34, y: 0, w: 62, h: 1.6, color: kindTheme.highlight },
                          { type: 'rect', x: 96, y: 0, w: 26, h: 1.6, color: kindTheme.warmAccent },
                        ],
                      },
                    ],
                  },
                ],
              ],
            },
            layout: {
              hLineWidth: () => 0.6,
              vLineWidth: (i: number) => (i === 0 ? 2.5 : 0.6),
              hLineColor: () => kindTheme.border,
              vLineColor: (i: number) => (i === 0 ? kindTheme.warmAccent : kindTheme.border),
              paddingLeft: () => 0,
              paddingRight: () => 0,
              paddingTop: () => 0,
              paddingBottom: () => 0,
            },
          },
        ],
      },
    ],
  ];

  if (contactStripStack.length > 0) {
    letterheadTableBody.push([
      {
        fillColor: '#FFFFFF',
        margin: [10, 5.5, 10, 5.5],
        stack: contactStripStack,
      },
    ]);
  }

  const docDefinition = {
    pageSize: 'A4',
    // 34pt top margin gives Page 2+ running header clean clearance above body text
    pageMargins: [32, 34, 32, 44],
    defaultStyle: { font: 'DejaVuSans', fontSize: 9.2, color: '#1E293B' },
    background: (currentPage: number) => {
      if (currentPage !== 1) return null;
      return [
        // Full-bleed Option A Tri-Tone Signature Ribbon (58% Cobalt · 27% Cyan · 15% Warm Amber)
        {
          canvas: [
            { type: 'rect', x: 0, y: 0, w: 345, h: 4.5, color: kindTheme.accent },
            { type: 'rect', x: 345, y: 0, w: 160, h: 4.5, color: kindTheme.highlight },
            { type: 'rect', x: 505, y: 0, w: 91, h: 4.5, color: kindTheme.warmAccent },
          ],
        },
        // Light Tri-Tone Geometric Corner Ribbon
        {
          svg: buildCornerWatermarkSvg(kindTheme.accent, kindTheme.highlight, kindTheme.warmAccent),
          width: 170,
          height: 84,
          absolutePosition: { x: 426, y: 4.5 },
        },
      ];
    },
    header: (currentPage: number, pageCount: number) => {
      if (currentPage === 1) return null;
      return {
        margin: [32, 9, 32, 0],
        stack: [
          {
            columns: [
              { text: `${firmName.toUpperCase()}  •  ${quotation.quotation_no}${revLabel}`, fontSize: 7.2, bold: true, color: kindTheme.accent, characterSpacing: 0.4 },
              { text: `${recipientPrimary}  |  Page ${currentPage} of ${pageCount}`, alignment: 'right', fontSize: 7.2, color: '#64748B' },
            ],
          },
          {
            canvas: [
              { type: 'line', x1: 0, y1: 3, x2: 531, y2: 3, lineWidth: 0.5, lineColor: '#CBD5E1' },
              { type: 'line', x1: 0, y1: 3, x2: 96, y2: 3, lineWidth: 1.2, lineColor: kindTheme.accent },
              { type: 'line', x1: 96, y1: 3, x2: 132, y2: 3, lineWidth: 1.2, lineColor: kindTheme.highlight },
              { type: 'line', x1: 132, y1: 3, x2: 154, y2: 3, lineWidth: 1.2, lineColor: kindTheme.warmAccent },
            ],
          },
        ],
      };
    },
    footer: (currentPage: number, pageCount: number) => ({
      margin: [32, 8, 32, 0],
      stack: [
        {
          canvas: [
            { type: 'line', x1: 0, y1: 0, x2: 531, y2: 0, lineWidth: 0.45, lineColor: '#CBD5E1' },
            { type: 'line', x1: 0, y1: 0, x2: 64, y2: 0, lineWidth: 1.3, lineColor: kindTheme.accent },
            { type: 'line', x1: 64, y1: 0, x2: 92, y2: 0, lineWidth: 1.3, lineColor: kindTheme.highlight },
            { type: 'line', x1: 92, y1: 0, x2: 108, y2: 0, lineWidth: 1.3, lineColor: kindTheme.warmAccent },
          ],
        },
        {
          columns: [
            {
              width: '*',
              columns: [
                { svg: buildVectorIconSvg('shield', kindTheme.accent), width: 7.5, height: 7.5, margin: [0, 1.5, 3, 0] },
                {
                  text: [firmName, firmProfile.gstin ? `GSTIN ${firmProfile.gstin}` : '', firmProfile.website || ''].filter(Boolean).join('  •  '),
                  fontSize: 7.2,
                  color: '#64748B',
                },
              ],
            },
            {
              width: 'auto',
              text: `${quotation.quotation_no}${revLabel}  |  Page ${currentPage} of ${pageCount}`,
              alignment: 'right',
              fontSize: 7.2,
              color: '#64748B',
            },
          ],
          margin: [0, 3.5, 0, 0],
        },
      ],
    }),
    content: [
      // 1. Enterprise Option A Executive Tri-Tone Letterhead Card
      {
        table: {
          widths: ['*'],
          body: letterheadTableBody,
        },
        layout: {
          hLineWidth: (i: number, node: any) =>
            i === 0 ? 0.6 : i === node.table.body.length ? 1.5 : 0.6,
          vLineWidth: () => 0.6,
          hLineColor: (i: number, node: any) =>
            i === node.table.body.length ? kindTheme.accent : kindTheme.border,
          vLineColor: () => kindTheme.border,
          paddingLeft: () => 0,
          paddingRight: () => 0,
          paddingTop: () => 0,
          paddingBottom: () => 0,
        },
        margin: [0, 0, 0, 10],
      },
      // 2. Executive Split Header: Business Letter "To," Left (58%) + Quotation Spec Grid Right (42%)
      {
        columns: [
          {
            width: '*',
            stack: [
              { text: 'TO,', fontSize: 7.5, bold: true, color: kindTheme.accent, characterSpacing: 0.8, margin: [0, 0, 0, 1.5] },
              { text: recipientPrimary, fontSize: 10.2, bold: true, color: '#0F172A' },
              ...addressLines.map(line => ({ text: line, fontSize: 8.6, color: '#334155', margin: [0, 1, 0, 0] })),
              ...(recipientMetaLine
                ? [{ text: recipientMetaLine, fontSize: 7.5, color: '#64748B', margin: [0, 2.5, 0, 0] }]
                : []),
              ...(recipientAttn
                ? [
                    {
                      columns: [
                        { svg: buildVectorIconSvg('user', kindTheme.accent), width: 7.8, height: 7.8, margin: [0, 1.5, 3, 0] },
                        {
                          text: [{ text: 'Kind Attn: ', bold: true, color: '#475569' }, { text: recipientAttn, bold: true, color: '#0F172A' }],
                          fontSize: 8.5,
                        },
                      ],
                      margin: [0, 3.5, 0, 0],
                    },
                  ]
                : []),
            ],
            margin: [0, 0, 14, 0],
          },
          {
            width: 208,
            table: {
              widths: [78, '*'],
              body: metaSpecRows,
            },
            layout: {
              hLineWidth: (i: number, node: any) => (i === 0 || i === node.table.body.length ? 0.8 : 0.4),
              vLineWidth: (i: number, node: any) => (i === 0 || i === node.table.widths.length ? 0.6 : 0),
              hLineColor: (i: number, node: any) => (i === 0 || i === node.table.body.length ? kindTheme.strongBorder : '#E2E8F0'),
              vLineColor: () => kindTheme.border,
              paddingLeft: () => 5,
              paddingRight: () => 5,
              paddingTop: () => 3,
              paddingBottom: () => 3,
            },
          },
        ],
        margin: [0, 0, 0, 9],
      },
      // 3. Standalone Subject Anchor with Cobalt Left Accent Line + Soft Sky Wash
      ...(quotation.subject
        ? [
            {
              table: {
                widths: ['*'],
                body: [
                  [
                    {
                      columns: [
                        { svg: buildVectorIconSvg('doc', kindTheme.accent), width: 8.5, height: 8.5, margin: [0, 1.5, 4.5, 0] },
                        {
                          text: [
                            { text: 'Sub: ', bold: true, color: kindTheme.accent },
                            { text: quotation.subject, bold: true, color: '#0F172A' },
                          ],
                          fontSize: 9.3,
                        },
                      ],
                      border: [true, false, false, false],
                      fillColor: kindTheme.softBg,
                      margin: [7, 3.5, 6, 3.5],
                    },
                  ],
                ],
              },
              layout: {
                vLineWidth: (i: number) => (i === 0 ? 2.2 : 0),
                hLineWidth: () => 0,
                vLineColor: () => kindTheme.accent,
                paddingLeft: () => 2,
                paddingRight: () => 0,
                paddingTop: () => 1,
                paddingBottom: () => 1,
              },
              margin: [0, 0, 0, 9],
            },
          ]
        : []),
      // 4. Dynamic Body
      ...bodyNodes,
      // 5. Optional Commercial Summary
      ...summaryNodes,
      // 6. Selected Terms & Conditions
      ...termsNodes,
      // 7. Formal Letter Closing & Signatory Block
      {
        unbreakable: true,
        margin: [0, 14, 0, 0],
        columns: [
          {
            width: '*',
            text: 'Thanking you and assuring you of our best services at all times.',
            fontSize: 8.5,
            italics: true,
            color: '#475569',
            margin: [0, 4, 16, 0],
          },
          {
            width: 185,
            alignment: 'right',
            stack: [
              { text: `For ${firmName}`, bold: true, fontSize: 9.2, color: '#0F172A', margin: [0, 0, 0, 24] },
              {
                canvas: [
                  { type: 'line', x1: 55, y1: 0, x2: 145, y2: 0, lineWidth: 0.9, lineColor: kindTheme.accent },
                  { type: 'line', x1: 145, y1: 0, x2: 185, y2: 0, lineWidth: 0.9, lineColor: kindTheme.warmAccent },
                ],
              },
              { text: 'Authorized Signatory', fontSize: 7.8, bold: true, color: '#64748B', margin: [0, 3, 0, 0] },
            ],
          },
        ],
      },
    ],
  };

  return createQuotationPdfBuffer(docDefinition);
}