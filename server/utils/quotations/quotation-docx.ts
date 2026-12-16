import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  Header,
  HeadingLevel,
  HeightRule,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { formatDate } from '../../../shared/utils/date-format';
import { formatInrNumber, isSafeLinkHref, resolveActiveQuotationTerms, type ProseMirrorNode } from '../../../shared/utils/quotation-doc';
import { resolveQuotationTotals } from './quotation-summary';
import {
  buildBrandMonogramSvg,
  buildVectorIconSvg,
  extractFirmLetterheadProfile,
  extractSafeSvgLogoMarkup,
  getColoredBadgePngFallback,
  getKindTheme,
  isDarkHexColor,
  normalizeHex6,
  type FirmLetterheadProfile,
  type LetterheadIconName,
  type LetterheadTheme,
} from './quotation-letterhead';

function createDocxSvgIconRun(icon: LetterheadIconName, sizePx = 11, customColor = '#2563EB'): ImageRun {
  const svgStr = buildVectorIconSvg(icon, customColor);
  return new ImageRun({
    type: 'svg',
    data: Buffer.from(svgStr, 'utf8'),
    transformation: { width: sizePx, height: sizePx },
    fallback: {
      type: 'png',
      data: getColoredBadgePngFallback(customColor),
    },
  });
}

function createDocxLogoRun(firmProfile: FirmLetterheadProfile, theme: LetterheadTheme): ImageRun {
  if (firmProfile.logo) {
    if (firmProfile.logo.ext === 'svg') {
      const safeSvg = extractSafeSvgLogoMarkup(firmProfile.logo.base64);
      if (safeSvg) {
        return new ImageRun({
          type: 'svg',
          data: Buffer.from(safeSvg, 'utf8'),
          transformation: { width: 42, height: 42 },
          fallback: {
            type: 'png',
            data: getColoredBadgePngFallback(theme.accent),
          },
        });
      }
    } else {
      return new ImageRun({
        type: firmProfile.logo.ext,
        data: Buffer.from(firmProfile.logo.base64, 'base64'),
        transformation: { width: 42, height: 42 },
      });
    }
  }

  return new ImageRun({
    type: 'svg',
    data: Buffer.from(
      buildBrandMonogramSvg(firmProfile.initials, theme.accent, theme.highlight, theme.warmAccent),
      'utf8'
    ),
    transformation: { width: 42, height: 42 },
    fallback: {
      type: 'png',
      data: getColoredBadgePngFallback(theme.accent),
    },
  });
}

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

const NO_TABLE_BORDERS = {
  ...NO_BORDERS,
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

function mapAlignment(align?: string) {
  if (align === 'center') return AlignmentType.CENTER;
  if (align === 'right') return AlignmentType.RIGHT;
  if (align === 'justify') return AlignmentType.JUSTIFIED;
  return AlignmentType.LEFT;
}

function inlineNodesToDocxRuns(
  nodes: ProseMirrorNode[] | undefined,
  forceBold = false,
  defaultColorHex?: string,
  defaultSizeHalfPts?: number
): Array<TextRun | ExternalHyperlink> {
  const safeDefaultHex = normalizeHex6(defaultColorHex);
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return [
      new TextRun({
        text: '',
        ...(forceBold ? { bold: true } : {}),
        ...(safeDefaultHex ? { color: safeDefaultHex } : {}),
        ...(defaultSizeHalfPts ? { size: defaultSizeHalfPts } : {}),
      }),
    ];
  }
  return nodes.map((n) => {
    if (n.type === 'hardBreak') {
      return new TextRun({ break: 1 });
    }
    const marks = n.marks || [];
    const bold = forceBold || marks.some(m => m.type === 'bold');
    const italics = marks.some(m => m.type === 'italic');
    const isCode = marks.some(m => m.type === 'code');
    const linkMark = marks.find(m => m.type === 'link' && isSafeLinkHref(m.attrs?.href));
    const underline = marks.some(m => m.type === 'underline') || Boolean(linkMark);
    const strike = marks.some(m => m.type === 'strike');
    const superScript = marks.some(m => m.type === 'superscript');
    const subScript = !superScript && marks.some(m => m.type === 'subscript');
    const textStyleMark = marks.find(m => m.type === 'textStyle');
    const styleHex = normalizeHex6(textStyleMark?.attrs?.color);
    const highlightHex = normalizeHex6(textStyleMark?.attrs?.highlight);
    const colorHex = styleHex || (linkMark ? '2563EB' : isCode ? '0F172A' : safeDefaultHex);
    const rawPx = textStyleMark?.attrs?.fontSize ? Number.parseFloat(String(textStyleMark.attrs.fontSize)) : NaN;
    const sizeHalfPoints =
      Number.isFinite(rawPx) && rawPx >= 8 && rawPx <= 48 ? Math.round(rawPx * 1.5) : defaultSizeHalfPts;

    const textRun = new TextRun({
      text: n.text || '',
      bold,
      italics,
      strike,
      ...(superScript ? { superScript: true } : {}),
      ...(subScript ? { subScript: true } : {}),
      ...(isCode
        ? { font: 'Consolas', shading: { type: ShadingType.CLEAR, fill: 'F1F5F9' } }
        : highlightHex
          ? { shading: { type: ShadingType.CLEAR, fill: highlightHex } }
          : {}),
      ...(underline ? { underline: {} } : {}),
      ...(colorHex ? { color: colorHex } : {}),
      ...(sizeHalfPoints ? { size: sizeHalfPoints } : {}),
    });

    if (linkMark?.attrs?.href) {
      return new ExternalHyperlink({
        link: String(linkMark.attrs.href).trim(),
        children: [textRun],
      });
    }
    return textRun;
  });
}

function blockNodesToDocxChildren(
  nodes: ProseMirrorNode[],
  theme: LetterheadTheme,
  insideCell = false,
  defaultColorHex?: string,
  forceBold = false,
  defaultSizeHalfPts?: number,
  listDepth = 0
): Array<Paragraph | Table> {
  const out: Array<Paragraph | Table> = [];
  const softBgHex = theme.softBg.replace('#', '');
  const subtleBgHex = theme.subtleBg.replace('#', '');
  const deepAccentHex = theme.deepAccent.replace('#', '');
  const strongBorderHex = theme.strongBorder.replace('#', '');
  const highlightHex = theme.highlight.replace('#', '');

  for (const node of nodes) {
    switch (node.type) {
      case 'paragraph': {
        out.push(
          new Paragraph({
            alignment: mapAlignment(node.attrs?.textAlign),
            spacing: { after: insideCell ? 40 : 120 },
            children: inlineNodesToDocxRuns(node.content, forceBold, defaultColorHex, defaultSizeHalfPts),
          })
        );
        break;
      }
      case 'heading': {
        const lvl = Number(node.attrs?.level || 2);
        const heading =
          lvl === 1 ? HeadingLevel.HEADING_1 : lvl === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3;
        out.push(
          new Paragraph({
            heading,
            alignment: mapAlignment(node.attrs?.textAlign),
            spacing: { before: 180, after: 80 },
            children: inlineNodesToDocxRuns(node.content, true, defaultColorHex),
          })
        );
        break;
      }
      case 'bulletList':
      case 'orderedList': {
        const isOrdered = node.type === 'orderedList';
        const startNum = isOrdered && typeof node.attrs?.start === 'number' && node.attrs.start >= 1
          ? Math.floor(node.attrs.start)
          : 1;
        const items = (node.content || []).filter(n => n.type === 'listItem');
        const indentTwips = 360 * (listDepth + 1);
        items.forEach((item, idx) => {
          const itemChildren = item.content || [];
          itemChildren.forEach((child, childIdx) => {
            if (child.type === 'paragraph') {
              const prefix = childIdx === 0 ? (isOrdered ? `${startNum + idx}. ` : '• ') : '   ';
              out.push(
                new Paragraph({
                  alignment: mapAlignment(child.attrs?.textAlign),
                  indent: { left: indentTwips },
                  spacing: { after: 60 },
                  children: [
                    new TextRun({
                      text: prefix,
                      bold: true,
                      ...(defaultColorHex ? { color: normalizeHex6(defaultColorHex) } : {}),
                      ...(defaultSizeHalfPts ? { size: defaultSizeHalfPts } : {}),
                    }),
                    ...inlineNodesToDocxRuns(child.content, forceBold, defaultColorHex, defaultSizeHalfPts),
                  ],
                })
              );
            } else {
              out.push(
                ...blockNodesToDocxChildren(
                  [child],
                  theme,
                  insideCell,
                  defaultColorHex,
                  forceBold,
                  defaultSizeHalfPts,
                  listDepth + 1
                )
              );
            }
          });
        });
        break;
      }
      case 'blockquote': {
        for (const child of node.content || []) {
          if (child.type === 'paragraph') {
            out.push(
              new Paragraph({
                alignment: mapAlignment(child.attrs?.textAlign),
                indent: { left: 360 },
                border: { left: { style: BorderStyle.SINGLE, size: 12, color: highlightHex, space: 8 } },
                spacing: { after: 80 },
                children: inlineNodesToDocxRuns(child.content, false, defaultColorHex, defaultSizeHalfPts),
              })
            );
          } else {
            out.push(
              ...blockNodesToDocxChildren(
                [child],
                theme,
                insideCell,
                defaultColorHex,
                forceBold,
                defaultSizeHalfPts,
                listDepth + 1
              )
            );
          }
        }
        break;
      }
      case 'callout': {
        const tone = String(node.attrs?.tone || 'info');
        const palette =
          tone === 'warning'
            ? { fill: 'FFFBEB', border: 'D97706' }
            : tone === 'success'
              ? { fill: 'ECFDF5', border: '059669' }
              : tone === 'danger'
                ? { fill: 'FFF1F2', border: 'E11D48' }
                : { fill: 'EFF6FF', border: '2563EB' };
        const innerChildren = blockNodesToDocxChildren(
          node.content || [{ type: 'paragraph' }],
          theme,
          true,
          defaultColorHex,
          false,
          defaultSizeHalfPts,
          listDepth
        );
        out.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: NO_TABLE_BORDERS,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    shading: { type: ShadingType.CLEAR, fill: palette.fill },
                    borders: {
                      ...NO_BORDERS,
                      left: { style: BorderStyle.SINGLE, size: 18, color: palette.border },
                    },
                    margins: { top: 90, bottom: 90, left: 140, right: 120 },
                    children:
                      innerChildren.length > 0
                        ? innerChildren
                        : [new Paragraph({ children: [new TextRun({ text: '' })] })],
                  }),
                ],
              }),
            ],
          })
        );
        out.push(new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: '' })] }));
        break;
      }
      case 'codeBlock': {
        const codeText = (node.content || []).map(c => c.text || '').join('');
        out.push(
          new Paragraph({
            shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
            border: {
              top: { style: BorderStyle.SINGLE, size: 3, color: 'E2E8F0', space: 4 },
              bottom: { style: BorderStyle.SINGLE, size: 3, color: 'E2E8F0', space: 4 },
              left: { style: BorderStyle.SINGLE, size: 8, color: '94A3B8', space: 6 },
              right: { style: BorderStyle.SINGLE, size: 3, color: 'E2E8F0', space: 4 },
            },
            spacing: { before: 60, after: 100 },
            children: [new TextRun({ text: codeText || ' ', font: 'Consolas', size: 16, color: '0F172A' })],
          })
        );
        break;
      }
      case 'horizontalRule': {
        out.push(
          new Paragraph({
            border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1', space: 4 } },
            spacing: { before: 80, after: 80 },
            children: [new TextRun({ text: '' })],
          })
        );
        break;
      }
      case 'pageBreak': {
        out.push(new Paragraph({ children: [new PageBreak()] }));
        break;
      }
      case 'image': {
        const src = String(node.attrs?.src || '');
        const match = src.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([a-zA-Z0-9+/=]+)$/i);
        if (match && match[2]) {
          const imgTypeRaw = match[1]!.toLowerCase();
          const imgType = imgTypeRaw === 'jpeg' ? 'jpg' : (imgTypeRaw as 'png' | 'jpg' | 'gif');
          if (imgType === 'png' || imgType === 'jpg' || imgType === 'gif') {
            const widthPct = Number(node.attrs?.widthPct);
            const width =
              Number.isFinite(widthPct) && [25, 50, 75, 100].includes(widthPct)
                ? Math.round((460 * widthPct) / 100)
                : 420;
            const height = Math.round(width * 0.57);
            out.push(
              new Paragraph({
                alignment: mapAlignment(node.attrs?.align),
                spacing: { before: 80, after: 80 },
                children: [
                  new ImageRun({
                    data: Buffer.from(match[2], 'base64'),
                    transformation: { width, height },
                    type: imgType,
                  }),
                ],
              })
            );
          }
        }
        break;
      }
      case 'table': {
        const tableRows = (node.content || []).filter(n => n.type === 'tableRow');
        if (tableRows.length === 0) break;

        const docxRows = tableRows.map((tr, rIdx) => {
          const isSectionHeader = tr.attrs?.rowRole === 'section_header';
          const isTotalRow = tr.attrs?.rowRole === 'total_row';

          const cells = (tr.content || []).map((cell) => {
            const isHeader = cell.type === 'tableHeader';
            const colSpan = Math.max(1, Number(cell.attrs?.colspan || 1));
            const rowSpan = Math.max(1, Number(cell.attrs?.rowspan || 1));
            const customBg = normalizeHex6(cell.attrs?.background);
            const customTextColor = normalizeHex6(cell.attrs?.textColor);

            const effectiveBg = isHeader
              ? customBg || softBgHex
              : customBg ||
                (isSectionHeader
                  ? 'F1F5F9'
                  : isTotalRow
                    ? softBgHex
                    : rIdx % 2 === 0
                      ? subtleBgHex
                      : undefined);
            const isDarkCustomBg = isDarkHexColor(effectiveBg);
            const resolvedTextColor =
              customTextColor ||
              (isDarkCustomBg
                ? 'FFFFFF'
                : isHeader || isTotalRow
                  ? deepAccentHex
                  : undefined);

            const cellAlign = cell.attrs?.textAlign;
            const cellNodes = (cell.content && cell.content.length > 0 ? cell.content : [{ type: 'paragraph' }]).map(
              (child) =>
                (child.type === 'paragraph' || child.type === 'heading') && cellAlign && !child.attrs?.textAlign
                  ? { ...child, attrs: { ...(child.attrs || {}), textAlign: cellAlign } }
                  : child
            );

            // Preserves all paragraphs inside header and data cells cleanly
            const cellParagraphs = blockNodesToDocxChildren(
              cellNodes,
              theme,
              true,
              resolvedTextColor,
              isHeader || isSectionHeader || isTotalRow,
              isHeader ? 17 : undefined
            ).filter((c): c is Paragraph => c instanceof Paragraph);

            const shadingFill = effectiveBg;

            return new TableCell({
              columnSpan: colSpan > 1 ? colSpan : undefined,
              rowSpan: rowSpan > 1 ? rowSpan : undefined,
              margins: { top: 80, bottom: 80, left: 100, right: 100 },
              ...(isHeader
                ? {
                    borders: {
                      top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                      bottom: { style: BorderStyle.SINGLE, size: 10, color: strongBorderHex },
                      left: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                      right: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                    },
                  }
                : {}),
              ...(shadingFill ? { shading: { type: ShadingType.CLEAR, fill: shadingFill } } : {}),
              children:
                cellParagraphs.length > 0
                  ? cellParagraphs
                  : [new Paragraph({ children: [new TextRun({ text: '' })] })],
            });
          });

          return new TableRow({
            tableHeader: tr.content?.every(c => c.type === 'tableHeader') ?? false,
            children: cells,
          });
        });

        out.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              insideHorizontal: { style: BorderStyle.SINGLE, size: 3, color: 'E2E8F0' },
              insideVertical: { style: BorderStyle.SINGLE, size: 2, color: 'F1F5F9' },
            },
            rows: docxRows,
          })
        );
        out.push(new Paragraph({ spacing: { after: 100 }, children: [new TextRun({ text: '' })] }));
        break;
      }
      default:
        break;
    }
  }

  return out;
}

export async function exportQuotationToDocxBuffer(quotation: any, firm: any): Promise<Buffer> {
  const firmProfile = extractFirmLetterheadProfile(quotation, firm);
  const firmName = firmProfile.firmName;
  const kindTheme = getKindTheme(quotation.doc_kind);

  const accentHex = kindTheme.accent.replace('#', '');
  const deepAccentHex = kindTheme.deepAccent.replace('#', '');
  const highlightHex = kindTheme.highlight.replace('#', '');
  const warmHex = kindTheme.warmAccent.replace('#', '');
  const warmInkHex = kindTheme.warmInk.replace('#', '');
  const softBgHex = kindTheme.softBg.replace('#', '');
  const subtleBgHex = kindTheme.subtleBg.replace('#', '');
  const borderHex = kindTheme.border.replace('#', '');
  const strongBorderHex = kindTheme.strongBorder.replace('#', '');

  const cust = quotation.customer_snapshot || {};
  const revLabel = quotation.revision_no > 0 ? ` (Rev ${quotation.revision_no})` : '';
  const issueDateStr = formatDate(quotation.issue_date, quotation.issue_date || '');
  const validUntilStr = quotation.valid_until ? formatDate(quotation.valid_until, quotation.valid_until) : '';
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

  // Statutory Credential Runs (Color-coded Cobalt / Warm Amber / Cyan)
  const statutoryRuns: Array<ImageRun | TextRun> = [];
  firmProfile.statutoryBadges.forEach((badge, idx) => {
    if (idx > 0) {
      statutoryRuns.push(new TextRun({ text: '   |   ', size: 14, color: 'CBD5E1' }));
    }
    const labelColor =
      badge.tone === 'amber' ? warmInkHex : badge.tone === 'cyan' ? '0E7490' : accentHex;
    statutoryRuns.push(new TextRun({ text: `${badge.label}: `, bold: true, size: 15, color: labelColor }));
    statutoryRuns.push(new TextRun({ text: badge.value, bold: true, size: 15, color: '0F172A' }));
  });

  // 2-Row Overflow-Safe Contact Section (Row 1: Full-width Address, Row 2: Direct Channels)
  const contactParagraphs: Paragraph[] = [];
  if (firmProfile.fullAddress) {
    contactParagraphs.push(
      new Paragraph({
        spacing: { after: firmProfile.phone || firmProfile.email || firmProfile.website ? 40 : 0 },
        children: [
          createDocxSvgIconRun('pin', 10, kindTheme.iconColors.pin),
          new TextRun({ text: ` ${firmProfile.fullAddress}`, size: 15, color: '334155' }),
        ],
      })
    );
  }

  const directRuns: Array<ImageRun | TextRun> = [];
  const pushDirectContact = (icon: LetterheadIconName, color: string, val: string, bold = false, textColor = '334155') => {
    if (!val) return;
    if (directRuns.length > 0) {
      directRuns.push(new TextRun({ text: '     ', size: 15 }));
    }
    directRuns.push(createDocxSvgIconRun(icon, 10, color));
    directRuns.push(new TextRun({ text: ` ${val}`, size: 15, bold, color: textColor }));
  };
  pushDirectContact('phone', kindTheme.iconColors.phone, firmProfile.phone, true, '0F172A');
  pushDirectContact('mail', kindTheme.iconColors.mail, firmProfile.email, false, '334155');
  pushDirectContact('globe', kindTheme.iconColors.globe, firmProfile.website, true, accentHex);

  if (directRuns.length > 0) {
    contactParagraphs.push(
      new Paragraph({
        spacing: { after: 0 },
        children: directRuns,
      })
    );
  }

  // Nested Brand Identity + Framed Classification Badge Table inside Soft Sky Band
  const brandInnerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 11, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: NO_BORDERS,
            margins: { top: 20, bottom: 20, left: 0, right: 80 },
            children: [
              new Paragraph({
                spacing: { after: 0 },
                children: [createDocxLogoRun(firmProfile, kindTheme)],
              }),
            ],
          }),
          new TableCell({
            width: { size: 61, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: NO_BORDERS,
            margins: { top: 20, bottom: 20, left: 20, right: 100 },
            children: [
              new Paragraph({
                spacing: { after: 20 },
                children: [new TextRun({ text: firmName.toUpperCase(), bold: true, size: 32, color: '0F172A' })],
              }),
              ...(firmProfile.tagline
                ? [
                    new Paragraph({
                      spacing: { after: statutoryRuns.length > 0 ? 35 : 0 },
                      children: [new TextRun({ text: firmProfile.tagline, bold: true, size: 17, color: accentHex })],
                    }),
                  ]
                : []),
              ...(statutoryRuns.length > 0
                ? [
                    new Paragraph({
                      spacing: { after: 0 },
                      children: [createDocxSvgIconRun('shield', 10, kindTheme.iconColors.shield), new TextRun({ text: ' ', size: 14 }), ...statutoryRuns],
                    }),
                  ]
                : []),
            ],
          }),
          new TableCell({
            width: { size: 28, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            shading: { type: ShadingType.CLEAR, fill: 'FFFFFF' },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
              right: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
              left: { style: BorderStyle.SINGLE, size: 18, color: warmHex },
            },
            margins: { top: 80, bottom: 80, left: 100, right: 100 },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { after: 20 },
                children: [new TextRun({ text: kindTheme.title, bold: true, size: 23, color: accentHex })],
              }),
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { after: 0 },
                border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: highlightHex, space: 3 } },
                children: [new TextRun({ text: kindTheme.subtitle, bold: true, size: 12, color: '64748B' })],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  // Master Option A Executive Tri-Tone Letterhead Card (Row 1: Tri-Color Ribbon, Row 2: Sky Band, Row 3: 2-Row Contacts)
  const letterheadCardRows: TableRow[] = [
    new TableRow({
      height: { value: 70, rule: HeightRule.EXACT },
      children: [
        new TableCell({
          width: { size: 58, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: accentHex },
          borders: NO_BORDERS,
          margins: { top: 0, bottom: 0, left: 0, right: 0 },
          children: [new Paragraph({ spacing: { before: 0, after: 0 }, children: [new TextRun({ text: '', size: 2 })] })],
        }),
        new TableCell({
          width: { size: 27, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: highlightHex },
          borders: NO_BORDERS,
          margins: { top: 0, bottom: 0, left: 0, right: 0 },
          children: [new Paragraph({ spacing: { before: 0, after: 0 }, children: [new TextRun({ text: '', size: 2 })] })],
        }),
        new TableCell({
          width: { size: 15, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: warmHex },
          borders: NO_BORDERS,
          margins: { top: 0, bottom: 0, left: 0, right: 0 },
          children: [new Paragraph({ spacing: { before: 0, after: 0 }, children: [new TextRun({ text: '', size: 2 })] })],
        }),
      ],
    }),
    new TableRow({
      children: [
        new TableCell({
          columnSpan: 3,
          shading: { type: ShadingType.CLEAR, fill: softBgHex },
          borders: {
            top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            left: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
            right: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
            bottom: {
              style: BorderStyle.SINGLE,
              size: contactParagraphs.length > 0 ? 4 : 12,
              color: contactParagraphs.length > 0 ? borderHex : accentHex,
            },
          },
          margins: { top: 110, bottom: 100, left: 130, right: 130 },
          children: [brandInnerTable],
        }),
      ],
    }),
  ];

  if (contactParagraphs.length > 0) {
    letterheadCardRows.push(
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 3,
            shading: { type: ShadingType.CLEAR, fill: 'FFFFFF' },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
              left: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
              right: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
              bottom: { style: BorderStyle.SINGLE, size: 12, color: accentHex },
            },
            margins: { top: 75, bottom: 75, left: 130, right: 130 },
            children: contactParagraphs,
          }),
        ],
      })
    );
  }

  // Quotation Reference Spec Table
  const specRows: TableRow[] = [
    new TableRow({
      children: [
        new TableCell({
          width: { size: 44, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: subtleBgHex },
          borders: {
            top: { style: BorderStyle.SINGLE, size: 6, color: strongBorderHex },
            bottom: { style: BorderStyle.SINGLE, size: 3, color: 'E2E8F0' },
            left: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
            right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          },
          margins: { top: 50, bottom: 50, left: 70, right: 30 },
          children: [
            new Paragraph({
              spacing: { after: 0 },
              children: [
                createDocxSvgIconRun('hash', 9, kindTheme.accent),
                new TextRun({ text: ' REFERENCE', bold: true, size: 14, color: '64748B' }),
              ],
            }),
          ],
        }),
        new TableCell({
          width: { size: 56, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: subtleBgHex },
          borders: {
            top: { style: BorderStyle.SINGLE, size: 6, color: strongBorderHex },
            bottom: { style: BorderStyle.SINGLE, size: 3, color: 'E2E8F0' },
            left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            right: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
          },
          margins: { top: 50, bottom: 50, left: 20, right: 70 },
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              spacing: { after: 0 },
              children: [new TextRun({ text: `${quotation.quotation_no}${revLabel}`, bold: true, size: 17, color: accentHex })],
            }),
          ],
        }),
      ],
    }),
    new TableRow({
      children: [
        new TableCell({
          borders: {
            top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            bottom: {
              style: BorderStyle.SINGLE,
              size: validUntilStr || quotation.reference ? 3 : 6,
              color: validUntilStr || quotation.reference ? 'E2E8F0' : strongBorderHex,
            },
            left: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
            right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          },
          margins: { top: 50, bottom: 50, left: 70, right: 30 },
          children: [
            new Paragraph({
              spacing: { after: 0 },
              children: [
                createDocxSvgIconRun('calendar', 9, kindTheme.highlight),
                new TextRun({ text: ' ISSUE DATE', bold: true, size: 14, color: '64748B' }),
              ],
            }),
          ],
        }),
        new TableCell({
          borders: {
            top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            bottom: {
              style: BorderStyle.SINGLE,
              size: validUntilStr || quotation.reference ? 3 : 6,
              color: validUntilStr || quotation.reference ? 'E2E8F0' : strongBorderHex,
            },
            left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            right: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
          },
          margins: { top: 50, bottom: 50, left: 20, right: 70 },
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              spacing: { after: 0 },
              children: [new TextRun({ text: issueDateStr, bold: true, size: 17, color: '0F172A' })],
            }),
          ],
        }),
      ],
    }),
  ];

  if (validUntilStr) {
    const isLast = !quotation.reference;
    specRows.push(
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: subtleBgHex },
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              bottom: { style: BorderStyle.SINGLE, size: isLast ? 6 : 3, color: isLast ? strongBorderHex : 'E2E8F0' },
              left: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
              right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            },
            margins: { top: 50, bottom: 50, left: 70, right: 30 },
            children: [
              new Paragraph({
                spacing: { after: 0 },
                children: [
                  createDocxSvgIconRun('clock', 9, kindTheme.warmAccent),
                  new TextRun({ text: ' VALID UNTIL', bold: true, size: 14, color: '64748B' }),
                ],
              }),
            ],
          }),
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: subtleBgHex },
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              bottom: { style: BorderStyle.SINGLE, size: isLast ? 6 : 3, color: isLast ? strongBorderHex : 'E2E8F0' },
              left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              right: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
            },
            margins: { top: 50, bottom: 50, left: 20, right: 70 },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { after: 0 },
                children: [new TextRun({ text: validUntilStr, bold: true, size: 16, color: '334155' })],
              }),
            ],
          }),
        ],
      })
    );
  }

  if (quotation.reference) {
    specRows.push(
      new TableRow({
        children: [
          new TableCell({
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              bottom: { style: BorderStyle.SINGLE, size: 6, color: strongBorderHex },
              left: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
              right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            },
            margins: { top: 50, bottom: 50, left: 70, right: 30 },
            children: [
              new Paragraph({
                spacing: { after: 0 },
                children: [
                  createDocxSvgIconRun('doc', 9, '#475569'),
                  new TextRun({ text: ' YOUR RFQ / REF', bold: true, size: 14, color: '64748B' }),
                ],
              }),
            ],
          }),
          new TableCell({
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              bottom: { style: BorderStyle.SINGLE, size: 6, color: strongBorderHex },
              left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              right: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
            },
            margins: { top: 50, bottom: 50, left: 20, right: 70 },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { after: 0 },
                children: [new TextRun({ text: String(quotation.reference), size: 16, color: '334155' })],
              }),
            ],
          }),
        ],
      })
    );
  }

  const splitHeaderTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 58, type: WidthType.PERCENTAGE },
            borders: NO_BORDERS,
            margins: { top: 100, bottom: 60, left: 0, right: 180 },
            children: [
              new Paragraph({
                spacing: { after: 20 },
                children: [new TextRun({ text: 'TO,', bold: true, size: 15, color: accentHex })],
              }),
              new Paragraph({
                spacing: { after: 25 },
                children: [new TextRun({ text: recipientPrimary, bold: true, size: 20, color: '0F172A' })],
              }),
              ...addressLines.map(
                line =>
                  new Paragraph({
                    spacing: { after: 18 },
                    children: [new TextRun({ text: line, size: 17, color: '334155' })],
                  })
              ),
              ...(recipientMetaLine
                ? [
                    new Paragraph({
                      spacing: { before: 20, after: 25 },
                      children: [new TextRun({ text: recipientMetaLine, size: 15, color: '64748B' })],
                    }),
                  ]
                : []),
              ...(recipientAttn
                ? [
                    new Paragraph({
                      spacing: { before: 40, after: 0 },
                      children: [
                        createDocxSvgIconRun('user', 10, kindTheme.accent),
                        new TextRun({ text: ' Kind Attn: ', bold: true, size: 17, color: '475569' }),
                        new TextRun({ text: recipientAttn, bold: true, size: 17, color: '0F172A' }),
                      ],
                    }),
                  ]
                : []),
            ],
          }),
          new TableCell({
            width: { size: 42, type: WidthType.PERCENTAGE },
            borders: NO_BORDERS,
            margins: { top: 100, bottom: 60, left: 80, right: 0 },
            children: [
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                borders: NO_TABLE_BORDERS,
                rows: specRows,
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const children: Array<Paragraph | Table> = [
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: NO_TABLE_BORDERS,
      rows: letterheadCardRows,
    }),
    new Paragraph({ spacing: { before: 0, after: 60 }, children: [new TextRun({ text: '', size: 4 })] }),
    splitHeaderTable,
    ...(quotation.subject
      ? [
          new Paragraph({
            spacing: { before: 70, after: 140 },
            indent: { left: 100 },
            shading: { type: ShadingType.CLEAR, fill: softBgHex },
            border: { left: { style: BorderStyle.SINGLE, size: 18, color: accentHex, space: 8 } },
            children: [
              createDocxSvgIconRun('doc', 11, kindTheme.accent),
              new TextRun({ text: ' Sub: ', bold: true, size: 19, color: accentHex }),
              new TextRun({ text: quotation.subject, bold: true, size: 19, color: '0F172A' }),
            ],
          }),
        ]
      : []),
    ...blockNodesToDocxChildren(quotation.body_doc?.content || [], kindTheme),
  ];

  // Commercial Summary (Right-aligned summary table paired with Amount in Words, matching PDF)
  const resolvedTotals = resolveQuotationTotals(quotation.body_doc, quotation.summary_config);
  if (resolvedTotals.enabled) {
    const curPrefix = resolvedTotals.currency === 'INR' ? '₹ ' : `${resolvedTotals.currency} `;
    const summaryRows: TableRow[] = [
      new TableRow({
        children: [
          new TableCell({
            margins: { top: 60, bottom: 60, left: 90, right: 90 },
            children: [new Paragraph({ spacing: { after: 0 }, children: [new TextRun({ text: 'Taxable / Subtotal', bold: true, color: '334155', size: 18 })] })],
          }),
          new TableCell({
            margins: { top: 60, bottom: 60, left: 90, right: 90 },
            children: [new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 0 }, children: [new TextRun({ text: `${curPrefix}${formatInrNumber(resolvedTotals.subtotal)}`, color: '0F172A', size: 18 })] })],
          }),
        ],
      }),
    ];
    if (resolvedTotals.cgst > 0 || resolvedTotals.sgst > 0) {
      summaryRows.push(
        new TableRow({
          children: [
            new TableCell({
              margins: { top: 55, bottom: 55, left: 90, right: 90 },
              children: [new Paragraph({ spacing: { after: 0 }, children: [new TextRun({ text: 'CGST', color: '475569', size: 18 })] })],
            }),
            new TableCell({
              margins: { top: 55, bottom: 55, left: 90, right: 90 },
              children: [new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 0 }, children: [new TextRun({ text: `${curPrefix}${formatInrNumber(resolvedTotals.cgst)}`, color: '0F172A', size: 18 })] })],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              margins: { top: 55, bottom: 55, left: 90, right: 90 },
              children: [new Paragraph({ spacing: { after: 0 }, children: [new TextRun({ text: 'SGST', color: '475569', size: 18 })] })],
            }),
            new TableCell({
              margins: { top: 55, bottom: 55, left: 90, right: 90 },
              children: [new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 0 }, children: [new TextRun({ text: `${curPrefix}${formatInrNumber(resolvedTotals.sgst)}`, color: '0F172A', size: 18 })] })],
            }),
          ],
        })
      );
    }
    if (resolvedTotals.igst > 0) {
      summaryRows.push(
        new TableRow({
          children: [
            new TableCell({
              margins: { top: 55, bottom: 55, left: 90, right: 90 },
              children: [new Paragraph({ spacing: { after: 0 }, children: [new TextRun({ text: 'IGST', color: '475569', size: 18 })] })],
            }),
            new TableCell({
              margins: { top: 55, bottom: 55, left: 90, right: 90 },
              children: [new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 0 }, children: [new TextRun({ text: `${curPrefix}${formatInrNumber(resolvedTotals.igst)}`, color: '0F172A', size: 18 })] })],
            }),
          ],
        })
      );
    }
    summaryRows.push(
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: softBgHex },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 10, color: accentHex },
              bottom: { style: BorderStyle.SINGLE, size: 10, color: accentHex },
              left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            },
            margins: { top: 75, bottom: 75, left: 90, right: 90 },
            children: [new Paragraph({ spacing: { after: 0 }, children: [new TextRun({ text: 'Grand Total', bold: true, color: deepAccentHex, size: 19 })] })],
          }),
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: softBgHex },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 10, color: accentHex },
              bottom: { style: BorderStyle.SINGLE, size: 10, color: accentHex },
              left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            },
            margins: { top: 75, bottom: 75, left: 90, right: 90 },
            children: [new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 0 }, children: [new TextRun({ text: `${curPrefix}${formatInrNumber(resolvedTotals.grandTotal)}`, bold: true, color: deepAccentHex, size: 19 })] })],
          }),
        ],
      })
    );

    const summaryGrid = new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: NO_TABLE_BORDERS,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 54, type: WidthType.PERCENTAGE },
              borders: NO_BORDERS,
              margins: { top: 60, bottom: 40, left: 0, right: 160 },
              children: resolvedTotals.amountInWords
                ? [
                    new Paragraph({
                      spacing: { after: 20 },
                      children: [new TextRun({ text: 'Amount in Words:', bold: true, size: 16, color: '475569' })],
                    }),
                    new Paragraph({
                      spacing: { after: 0 },
                      children: [new TextRun({ text: resolvedTotals.amountInWords, italics: true, size: 17, color: '334155' })],
                    }),
                  ]
                : [new Paragraph({ children: [new TextRun({ text: '' })] })],
            }),
            new TableCell({
              width: { size: 46, type: WidthType.PERCENTAGE },
              borders: NO_BORDERS,
              margins: { top: 40, bottom: 40, left: 0, right: 0 },
              children: [
                new Table({
                  width: { size: 100, type: WidthType.PERCENTAGE },
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    insideHorizontal: { style: BorderStyle.SINGLE, size: 3, color: 'E2E8F0' },
                    insideVertical: { style: BorderStyle.SINGLE, size: 3, color: 'E2E8F0' },
                  },
                  rows: summaryRows,
                }),
              ],
            }),
          ],
        }),
      ],
    });

    children.push(summaryGrid);
  }

  // Selected Terms & Conditions (Matching PDF, placed before Closing & Signatory)
  const activeTerms = resolveActiveQuotationTerms(quotation.terms_config);
  if (activeTerms.length > 0) {
    const termsHeading =
      typeof quotation.terms_config?.heading === 'string' && quotation.terms_config.heading.trim()
        ? quotation.terms_config.heading.trim()
        : 'Terms & Conditions';

    children.push(
      new Paragraph({
        keepNext: true,
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: borderHex, space: 3 } },
        spacing: { before: 200, after: 80 },
        children: [
          new TextRun({
            text: termsHeading.toUpperCase(),
            bold: true,
            size: 17,
            color: accentHex,
          }),
        ],
      })
    );

    activeTerms.forEach((term, idx) => {
      children.push(
        new Paragraph({
          spacing: { after: 55 },
          indent: { left: 260, hanging: 260 },
          children: [
            new TextRun({ text: `${idx + 1}. `, bold: true, size: 17, color: accentHex }),
            ...(term.title
              ? [new TextRun({ text: `${term.title}: `, bold: true, size: 17, color: '0F172A' })]
              : []),
            new TextRun({ text: term.text, size: 17, color: '334155' }),
          ],
        })
      );
    });
  }

  // Formal Closing & Signatory Block (Matching PDF)
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: NO_TABLE_BORDERS,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 60, type: WidthType.PERCENTAGE },
              borders: NO_BORDERS,
              margins: { top: 260, bottom: 0, left: 0, right: 160 },
              children: [
                new Paragraph({
                  spacing: { after: 0 },
                  children: [
                    new TextRun({
                      text: 'Thanking you and assuring you of our best services at all times.',
                      italics: true,
                      size: 17,
                      color: '475569',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 40, type: WidthType.PERCENTAGE },
              borders: NO_BORDERS,
              margins: { top: 240, bottom: 0, left: 80, right: 0 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  spacing: { after: 320 },
                  children: [new TextRun({ text: `For ${firmName}`, bold: true, size: 19, color: '0F172A' })],
                }),
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  border: { top: { style: BorderStyle.SINGLE, size: 6, color: accentHex, space: 4 } },
                  spacing: { after: 0 },
                  children: [new TextRun({ text: 'Authorized Signatory', bold: true, size: 16, color: '64748B' })],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  const safeQuoteNo = String(quotation.quotation_no || 'DRAFT');

  const buildStandardFooter = () =>
    new Footer({
      children: [
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          border: { top: { style: BorderStyle.SINGLE, size: 6, color: borderHex, space: 4 } },
          children: [
            createDocxSvgIconRun('shield', 9, kindTheme.accent),
            new TextRun({
              text: ` ${firmName}${firmProfile.gstin ? ` • GSTIN ${firmProfile.gstin}` : ''}${firmProfile.website ? ` • ${firmProfile.website}` : ''}   |   ${safeQuoteNo}${revLabel}   |   Page `,
              size: 15,
              color: '64748B',
            }),
            new TextRun({ children: [PageNumber.CURRENT], size: 15, color: '64748B' }),
            new TextRun({ text: ' of ', size: 15, color: '64748B' }),
            new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 15, color: '64748B' }),
          ],
        }),
      ],
    });

  const continuationHeader = new Header({
    children: [
      new Paragraph({
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: accentHex, space: 4 } },
        spacing: { after: 120 },
        children: [
          new TextRun({ text: `${firmName.toUpperCase()}  •  ${safeQuoteNo}${revLabel}`, bold: true, size: 15, color: accentHex }),
          new TextRun({ text: `     |     ${recipientPrimary}`, size: 15, color: '64748B' }),
        ],
      }),
    ],
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          titlePage: true,
          page: {
            margin: { top: 620, bottom: 720, left: 720, right: 720 },
          },
        },
        headers: {
          first: new Header({ children: [new Paragraph({ spacing: { before: 0, after: 0 } })] }),
          default: continuationHeader,
        },
        footers: {
          first: buildStandardFooter(),
          default: buildStandardFooter(),
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}