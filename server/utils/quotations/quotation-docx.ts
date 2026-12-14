import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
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
  WidthType,
} from 'docx';
import { formatDate } from '../../../shared/utils/date-format';
import { formatInrNumber, type ProseMirrorNode } from '../../../shared/utils/quotation-doc';
import { resolveQuotationTotals } from './quotation-summary';

function mapAlignment(align?: string) {
  if (align === 'center') return AlignmentType.CENTER;
  if (align === 'right') return AlignmentType.RIGHT;
  if (align === 'justify') return AlignmentType.JUSTIFIED;
  return AlignmentType.LEFT;
}

function inlineNodesToDocxRuns(nodes: ProseMirrorNode[] | undefined, forceBold = false, defaultColorHex?: string): TextRun[] {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return [new TextRun({ text: '', ...(defaultColorHex ? { color: defaultColorHex } : {}) })];
  }
  return nodes.map((n) => {
    if (n.type === 'hardBreak') {
      return new TextRun({ break: 1 });
    }
    const marks = n.marks || [];
    const bold = forceBold || marks.some(m => m.type === 'bold');
    const italics = marks.some(m => m.type === 'italic');
    const underline = marks.some(m => m.type === 'underline' || m.type === 'link');
    const strike = marks.some(m => m.type === 'strike');
    const textStyleMark = marks.find(m => m.type === 'textStyle');
    const colorHex = textStyleMark?.attrs?.color
      ? String(textStyleMark.attrs.color).replace('#', '')
      : marks.some(m => m.type === 'link')
        ? '2563EB'
        : defaultColorHex;
    const rawPx = textStyleMark?.attrs?.fontSize ? Number.parseFloat(String(textStyleMark.attrs.fontSize)) : NaN;
    const sizeHalfPoints = Number.isFinite(rawPx) && rawPx >= 8 && rawPx <= 48 ? Math.round(rawPx * 1.5) : undefined;

    return new TextRun({
      text: n.text || '',
      bold,
      italics,
      strike,
      ...(underline ? { underline: {} } : {}),
      ...(colorHex ? { color: colorHex } : {}),
      ...(sizeHalfPoints ? { size: sizeHalfPoints } : {}),
    });
  });
}

function blockNodesToDocxChildren(nodes: ProseMirrorNode[], insideCell = false, defaultColorHex?: string): Array<Paragraph | Table> {
  const out: Array<Paragraph | Table> = [];

  for (const node of nodes) {
    switch (node.type) {
      case 'paragraph': {
        out.push(
          new Paragraph({
            alignment: mapAlignment(node.attrs?.textAlign),
            spacing: { after: insideCell ? 40 : 120 },
            children: inlineNodesToDocxRuns(node.content, false, defaultColorHex),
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
            children: inlineNodesToDocxRuns(node.content, true),
          })
        );
        break;
      }
      case 'bulletList':
      case 'orderedList': {
        const isOrdered = node.type === 'orderedList';
        const items = (node.content || []).filter(n => n.type === 'listItem');
        items.forEach((item, idx) => {
          const itemChildren = item.content || [];
          itemChildren.forEach((child, childIdx) => {
            if (child.type === 'paragraph') {
              const prefix = childIdx === 0 ? (isOrdered ? `${idx + 1}. ` : '• ') : '   ';
              out.push(
                new Paragraph({
                  indent: { left: 360 },
                  spacing: { after: 60 },
                  children: [new TextRun({ text: prefix, bold: true }), ...inlineNodesToDocxRuns(child.content)],
                })
              );
            } else if (child.type === 'bulletList' || child.type === 'orderedList') {
              const nested = blockNodesToDocxChildren([child], insideCell);
              out.push(...nested);
            }
          });
        });
        break;
      }
      case 'blockquote': {
        for (const child of node.content || []) {
          out.push(
            new Paragraph({
              indent: { left: 360 },
              border: { left: { style: BorderStyle.SINGLE, size: 12, color: '64748B', space: 8 } },
              spacing: { after: 80 },
              children: inlineNodesToDocxRuns(child.content),
            })
          );
        }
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
            out.push(
              new Paragraph({
                spacing: { before: 80, after: 80 },
                children: [
                  new ImageRun({
                    data: Buffer.from(match[2], 'base64'),
                    transformation: { width: 420, height: 240 },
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

        const docxRows = tableRows.map((tr) => {
          const isSectionHeader = tr.attrs?.rowRole === 'section_header';
          const isTotalRow = tr.attrs?.rowRole === 'total_row';
          const cells = (tr.content || []).map((cell) => {
            const isHeader = cell.type === 'tableHeader';
            const colSpan = Math.max(1, Number(cell.attrs?.colspan || 1));
            const rowSpan = Math.max(1, Number(cell.attrs?.rowspan || 1));
            const customBg = typeof cell.attrs?.background === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(cell.attrs.background)
              ? String(cell.attrs.background).replace('#', '').toUpperCase()
              : undefined;
            const customTextColor = typeof cell.attrs?.textColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(cell.attrs.textColor)
              ? String(cell.attrs.textColor).replace('#', '').toUpperCase()
              : undefined;
            const cellParagraphs = blockNodesToDocxChildren(
              cell.content || [{ type: 'paragraph' }],
              true,
              isHeader ? 'FFFFFF' : customTextColor
            ).filter((c): c is Paragraph => c instanceof Paragraph);

            const shadingFill = isHeader
              ? '0F172A'
              : customBg || (isSectionHeader ? 'F1F5F9' : isTotalRow ? 'F8FAFC' : undefined);

            return new TableCell({
              columnSpan: colSpan > 1 ? colSpan : undefined,
              rowSpan: rowSpan > 1 ? rowSpan : undefined,
              margins: { top: 80, bottom: 80, left: 100, right: 100 },
              ...(shadingFill ? { shading: { type: ShadingType.CLEAR, fill: shadingFill } } : {}),
              children:
                cellParagraphs.length > 0
                  ? cellParagraphs.map(p => {
                      if (isHeader) {
                        return new Paragraph({
                          alignment: mapAlignment(cell.attrs?.textAlign || cell.content?.[0]?.attrs?.textAlign),
                          children: (cell.content?.[0]?.content || []).map(
                            n => new TextRun({ text: n.text || '', bold: true, color: 'FFFFFF' })
                          ),
                        });
                      }
                      return p;
                    })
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
  const firmName = String(firm?.name || firm?.legal_name || 'Company');
  const cust = quotation.customer_snapshot || {};
  const revLabel = quotation.revision_no > 0 ? ` (Rev ${quotation.revision_no})` : '';
  const issueDateStr = formatDate(quotation.issue_date, quotation.issue_date || '');
  const validUntilStr = quotation.valid_until ? formatDate(quotation.valid_until, quotation.valid_until) : '';

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      spacing: { after: 40 },
      children: [new TextRun({ text: firmName.toUpperCase(), bold: true, size: 30, color: '0F172A' })],
    }),
    new Paragraph({
      spacing: { after: 120 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: '0F172A', space: 6 } },
      children: [
        new TextRun({
          text: `${quotation.doc_kind || 'QUOTATION'}  •  ${quotation.quotation_no}${revLabel}  •  Date: ${issueDateStr}${validUntilStr ? `  •  Valid Until: ${validUntilStr}` : ''}`,
          bold: true,
          size: 20,
          color: '1D4ED8',
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 120, after: 40 },
      children: [new TextRun({ text: `To: ${cust.company || cust.name || 'Customer'}`, bold: true, size: 22 })],
    }),
    ...(cust.address
      ? [new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: cust.address, size: 19, color: '475569' })] })]
      : []),
    new Paragraph({
      spacing: { before: 80, after: 160 },
      children: [
        new TextRun({ text: 'Subject: ', bold: true, size: 21 }),
        new TextRun({ text: quotation.subject || '', size: 21 }),
      ],
    }),
    ...blockNodesToDocxChildren(quotation.body_doc?.content || []),
  ];

  const resolvedTotals = resolveQuotationTotals(quotation.body_doc, quotation.summary_config);
  if (resolvedTotals.enabled) {
    const curPrefix = resolvedTotals.currency === 'INR' ? '₹ ' : `${resolvedTotals.currency} `;
    const summaryRows: TableRow[] = [
      new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Subtotal', bold: true })] })] }),
          new TableCell({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `${curPrefix}${formatInrNumber(resolvedTotals.subtotal)}` })] })] }),
        ],
      }),
    ];
    if (resolvedTotals.cgst > 0 || resolvedTotals.sgst > 0) {
      summaryRows.push(
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'CGST' })] })] }),
            new TableCell({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `${curPrefix}${formatInrNumber(resolvedTotals.cgst)}` })] })] }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'SGST' })] })] }),
            new TableCell({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `${curPrefix}${formatInrNumber(resolvedTotals.sgst)}` })] })] }),
          ],
        })
      );
    }
    if (resolvedTotals.igst > 0) {
      summaryRows.push(
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'IGST' })] })] }),
            new TableCell({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `${curPrefix}${formatInrNumber(resolvedTotals.igst)}` })] })] }),
          ],
        })
      );
    }
    summaryRows.push(
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: '0F172A' },
            children: [new Paragraph({ children: [new TextRun({ text: 'Grand Total', bold: true, color: 'FFFFFF' })] })],
          }),
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: '0F172A' },
            children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `${curPrefix}${formatInrNumber(resolvedTotals.grandTotal)}`, bold: true, color: 'FFFFFF' })] })],
          }),
        ],
      })
    );

    children.push(
      new Table({
        width: { size: 50, type: WidthType.PERCENTAGE },
        rows: summaryRows,
      })
    );
    if (resolvedTotals.amountInWords) {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 140 },
          children: [new TextRun({ text: `Amount in Words: ${resolvedTotals.amountInWords}`, italics: true, size: 19 })],
        })
      );
    }
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 320 },
      children: [new TextRun({ text: `For ${firmName}`, bold: true, size: 20 })],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 280 },
      children: [new TextRun({ text: 'Authorized Signatory', size: 18, color: '64748B' })],
    })
  );

  const doc = new Document({
    sections: [
      {
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: `${quotation.quotation_no}${revLabel}  •  Page `, size: 16, color: '64748B' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '64748B' }),
                  new TextRun({ text: ' of ', size: 16, color: '64748B' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '64748B' }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
