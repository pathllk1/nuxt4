export type QuotationKind = 'QUOTATION' | 'ESTIMATE' | 'RATE_SCHEDULE' | 'PROPOSAL';
export type QuotationStatus =
  | 'DRAFT'
  | 'SENT'
  | 'REVISED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'CONVERTED';

export type QuotationTemplateCategory =
  | 'PANEL_BOQ'
  | 'RATE_MATRIX'
  | 'SERVICE_PROPOSAL'
  | 'TERMS_SNIPPET'
  | 'GENERAL';

export interface TableColumnRoles {
  qtyCol?: number | null;
  rateCol?: number | null;
  discCol?: number | null;
  amountCol?: number | null;
  descCol?: number | null;
}

export interface QuotationSummaryConfig {
  enabled: boolean;
  currency: string;
  show_gst_breakdown: boolean;
  gst_mode: 'intra-state' | 'inter-state' | 'inclusive' | 'none';
  gst_rate: number;
  subtotal_override: number | null;
  tax_amount: number | null;
  grand_total: number | null;
  amount_in_words: boolean;
}

export interface QuotationTermField {
  key: string;
  label: string;
  type: 'number' | 'text';
  value: number | string;
  unit?: string;
  min?: number;
  max?: number;
}

export interface QuotationPresetTermItem {
  id: string;
  title: string;
  template: string;
  enabled: boolean;
  fields: QuotationTermField[];
}

export interface QuotationCustomTermItem {
  id: string;
  title?: string;
  text: string;
  enabled: boolean;
}

export interface QuotationTermsConfig {
  heading: string;
  presets: QuotationPresetTermItem[];
  custom: QuotationCustomTermItem[];
}

export interface ResolvedQuotationTerm {
  id: string;
  title?: string;
  text: string;
  formatted: string;
  isCustom: boolean;
}

export type QuotationTemplateSegment =
  | { kind: 'text'; text: string }
  | { kind: 'field'; field: QuotationTermField };

export interface ProseMirrorNode {
  type: string;
  attrs?: Record<string, any>;
  content?: ProseMirrorNode[];
  marks?: Array<{ type: string; attrs?: Record<string, any> }>;
  text?: string;
}

const ALLOWED_NODE_TYPES = new Set([
  'doc',
  'paragraph',
  'heading',
  'text',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'callout',
  'codeBlock',
  'hardBreak',
  'horizontalRule',
  'pageBreak',
  'image',
  'table',
  'tableRow',
  'tableHeader',
  'tableCell',
]);

const ALLOWED_MARK_TYPES = new Set([
  'bold',
  'italic',
  'underline',
  'strike',
  'superscript',
  'subscript',
  'code',
  'link',
  'textStyle',
]);

const MAX_AST_DEPTH = 32;
const MAX_JSON_BYTES = 2_500_000;
const MAX_IMAGE_DATA_URI_CHARS = 700_000;

export function roundQuotationMoney(value: number): number {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

export function formatInrNumber(value: number): string {
  return roundQuotationMoney(value).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Parses currency/formatted strings like "₹ 12,500.50" or "45,000" safely.
 * Returns null if the cell does not represent a pure number.
 */
export function parseNumericCell(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/[₹$€£,\s]/g, '')
    .replace(/^INR/i, '')
    .replace(/%$/, '')
    .trim();
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return null;
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function isSafeLinkHref(rawHref: unknown): boolean {
  if (typeof rawHref !== 'string') return false;
  const trimmed = rawHref.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    return false;
  }
  return (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('tel:') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('#')
  );
}

export function isSafeImageSrc(rawSrc: unknown): boolean {
  if (typeof rawSrc !== 'string') return false;
  const trimmed = rawSrc.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('https://') || trimmed.startsWith('/')) {
    return trimmed.length <= 2048;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= MAX_IMAGE_DATA_URI_CHARS;
  }
  return false;
}

function sanitizeNodeAttrs(type: string, attrs: Record<string, any> | undefined): Record<string, any> | undefined {
  if (!attrs || typeof attrs !== 'object') return undefined;
  const out: Record<string, any> = {};

  if (type === 'heading') {
    const lvl = Number(attrs.level);
    out.level = lvl >= 1 && lvl <= 4 ? lvl : 2;
  }
  if (type === 'paragraph' || type === 'heading' || type === 'tableHeader' || type === 'tableCell') {
    if (['left', 'center', 'right', 'justify'].includes(attrs.textAlign)) {
      out.textAlign = attrs.textAlign;
    }
  }
  if (type === 'orderedList') {
    if (typeof attrs.start === 'number' && attrs.start >= 1) {
      out.start = Math.floor(attrs.start);
    }
  }
  if (type === 'callout') {
    out.tone = ['info', 'warning', 'success', 'danger'].includes(attrs.tone) ? attrs.tone : 'info';
  }
  if (type === 'image') {
    if (!isSafeImageSrc(attrs.src)) {
      throw new Error('Image source must be an https:// URL or a PNG/JPEG/WEBP/GIF data URI under 500 KB');
    }
    out.src = String(attrs.src).trim();
    if (typeof attrs.alt === 'string') out.alt = attrs.alt.slice(0, 300);
    if (typeof attrs.title === 'string') out.title = attrs.title.slice(0, 300);
    if (['25', '50', '75', '100'].includes(String(attrs.widthPct))) {
      out.widthPct = String(attrs.widthPct);
    }
    if (['left', 'center', 'right'].includes(attrs.align)) {
      out.align = attrs.align;
    }
  }
  if (type === 'table') {
    out.tableMode = attrs.tableMode === 'boq' ? 'boq' : 'plain';
    out.showTotalRow = Boolean(attrs.showTotalRow);
    if (attrs.columnRoles && typeof attrs.columnRoles === 'object') {
      const roles: TableColumnRoles = {};
      for (const key of ['qtyCol', 'rateCol', 'discCol', 'amountCol', 'descCol'] as const) {
        const v = attrs.columnRoles[key];
        if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 30) {
          roles[key] = v;
        }
      }
      out.columnRoles = roles;
    }
  }
  if (type === 'tableRow') {
    if (['normal', 'section_header', 'total_row'].includes(attrs.rowRole)) {
      out.rowRole = attrs.rowRole;
    }
  }
  if (type === 'tableHeader' || type === 'tableCell') {
    out.colspan = typeof attrs.colspan === 'number' && attrs.colspan >= 1 ? Math.min(30, Math.floor(attrs.colspan)) : 1;
    out.rowspan = typeof attrs.rowspan === 'number' && attrs.rowspan >= 1 ? Math.min(50, Math.floor(attrs.rowspan)) : 1;
    if (Array.isArray(attrs.colwidth)) {
      out.colwidth = attrs.colwidth
        .slice(0, 30)
        .map((w: any) => (typeof w === 'number' && w > 0 ? Math.min(2000, Math.round(w)) : null));
    } else {
      out.colwidth = null;
    }
    if (typeof attrs.background === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(attrs.background)) {
      out.background = attrs.background;
    }
    if (typeof attrs.textColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(attrs.textColor)) {
      out.textColor = attrs.textColor;
    }
    if (['normal', 'section_header', 'total_row'].includes(attrs.cellRole)) {
      out.cellRole = attrs.cellRole;
    }
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeFontSizeAttr(rawSize: unknown): string | undefined {
  if (typeof rawSize === 'number' && Number.isFinite(rawSize) && rawSize >= 8 && rawSize <= 48) {
    return `${rawSize}px`;
  }
  if (typeof rawSize !== 'string') return undefined;
  const trimmed = rawSize.trim().toLowerCase();
  const match = trimmed.match(/^(\d{1,2}(?:\.\d{1,2})?)px$/);
  if (!match) return undefined;
  const px = Number(match[1]);
  if (!Number.isFinite(px) || px < 8 || px > 48) return undefined;
  return `${px}px`;
}

function sanitizeMarks(marks: any): Array<{ type: string; attrs?: Record<string, any> }> | undefined {
  if (!Array.isArray(marks) || marks.length === 0) return undefined;
  const sanitized: Array<{ type: string; attrs?: Record<string, any> }> = [];
  for (const m of marks) {
    if (!m || typeof m.type !== 'string' || !ALLOWED_MARK_TYPES.has(m.type)) continue;
    if (m.type === 'link') {
      if (!isSafeLinkHref(m.attrs?.href)) continue;
      sanitized.push({
        type: 'link',
        attrs: {
          href: String(m.attrs.href).trim(),
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      });
    } else if (m.type === 'textStyle') {
      const attrs: Record<string, any> = {};
      if (typeof m.attrs?.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(m.attrs.color)) {
        attrs.color = m.attrs.color;
      }
      if (typeof m.attrs?.highlight === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(m.attrs.highlight)) {
        attrs.highlight = m.attrs.highlight;
      }
      const fontSize = sanitizeFontSizeAttr(m.attrs?.fontSize);
      if (fontSize) {
        attrs.fontSize = fontSize;
      }
      if (Object.keys(attrs).length > 0) {
        sanitized.push({ type: 'textStyle', attrs });
      }
    } else {
      sanitized.push({ type: m.type });
    }
  }
  return sanitized.length > 0 ? sanitized : undefined;
}

function sanitizeNode(node: any, depth: number): ProseMirrorNode {
  if (depth > MAX_AST_DEPTH) {
    throw new Error(`Document nesting exceeds maximum allowed depth (${MAX_AST_DEPTH})`);
  }
  if (!node || typeof node !== 'object' || typeof node.type !== 'string') {
    throw new Error('Invalid document node structure');
  }
  if (!ALLOWED_NODE_TYPES.has(node.type)) {
    throw new Error(`Unsupported document node type: "${node.type}"`);
  }

  const clean: ProseMirrorNode = { type: node.type };
  const attrs = sanitizeNodeAttrs(node.type, node.attrs);
  if (attrs) clean.attrs = attrs;

  if (node.type === 'text') {
    clean.text = typeof node.text === 'string' ? node.text : '';
  }

  const marks = sanitizeMarks(node.marks);
  if (marks) clean.marks = marks;

  if (Array.isArray(node.content)) {
    clean.content = node.content.map((child: any) => sanitizeNode(child, depth + 1));
  }

  return clean;
}

/**
 * Validates and sanitizes an incoming ProseMirror/TipTap document AST.
 */
export function sanitizeQuotationDoc(rawDoc: unknown): ProseMirrorNode {
  if (!rawDoc || typeof rawDoc !== 'object' || (rawDoc as any).type !== 'doc') {
    throw new Error('Quotation body must be a valid ProseMirror document root ({ type: "doc" })');
  }

  const serializedLen = JSON.stringify(rawDoc).length;
  if (serializedLen > MAX_JSON_BYTES) {
    throw new Error('Quotation document size exceeds the 2.5 MB limit');
  }

  const sanitized = sanitizeNode(rawDoc, 0);
  if (!Array.isArray(sanitized.content) || sanitized.content.length === 0) {
    sanitized.content = [{ type: 'paragraph' }];
  }
  return sanitized;
}

export function extractNodePlainText(node: ProseMirrorNode | undefined | null): string {
  if (!node) return '';
  if (node.type === 'text') return node.text || '';
  if (node.type === 'hardBreak') return '\n';
  if (!Array.isArray(node.content)) return '';
  return node.content.map(extractNodePlainText).join(node.type === 'paragraph' ? '' : ' ').trim();
}

export function extractCellText(cell: ProseMirrorNode | undefined | null): string {
  if (!cell || !Array.isArray(cell.content)) return '';
  return cell.content
    .map(block => {
      if (!block) return '';
      if (block.type === 'text') return block.text || '';
      if (Array.isArray(block.content)) {
        return block.content.map(extractNodePlainText).join('');
      }
      return '';
    })
    .join('\n')
    .trim();
}

function getLogicalCellAtCol(cells: ProseMirrorNode[], targetCol: number): ProseMirrorNode | undefined {
  let col = 0;
  for (const cell of cells) {
    const span = Math.max(1, Number(cell.attrs?.colspan || 1));
    if (targetCol >= col && targetCol < col + span) {
      return cell;
    }
    col += span;
  }
  return undefined;
}

/**
 * Computes optional BOQ totals for tables marked as `tableMode === 'boq'`.
 * Plain/matrix tables (like Motor Winding rate schedules) return total = 0 without touching cells.
 */
export function computeBoqTableSummary(tableNode: ProseMirrorNode): {
  isBoq: boolean;
  rowCount: number;
  totalAmount: number;
  rows: Array<{ desc: string; qty: number; rate: number; disc: number; amount: number }>;
} {
  const isBoq = tableNode.attrs?.tableMode === 'boq';
  const roles: TableColumnRoles = tableNode.attrs?.columnRoles || {};
  if (!isBoq || typeof roles.qtyCol !== 'number' || typeof roles.rateCol !== 'number') {
    return { isBoq: false, rowCount: 0, totalAmount: 0, rows: [] };
  }

  const rows: Array<{ desc: string; qty: number; rate: number; disc: number; amount: number }> = [];
  let totalAmount = 0;

  const trList = (tableNode.content || []).filter(n => n.type === 'tableRow');
  for (const row of trList) {
    if (row.attrs?.rowRole === 'section_header' || row.attrs?.rowRole === 'total_row') {
      continue;
    }
    const cells = row.content || [];
    // Skip header rows
    if (cells.length > 0 && cells.every(c => c.type === 'tableHeader')) {
      continue;
    }

    const qty = parseNumericCell(extractCellText(getLogicalCellAtCol(cells, roles.qtyCol)));
    const rate = parseNumericCell(extractCellText(getLogicalCellAtCol(cells, roles.rateCol)));
    if (qty === null || rate === null) {
      // Group header or text row without numeric qty/rate — intentionally ignored
      continue;
    }

    const disc =
      typeof roles.discCol === 'number'
        ? parseNumericCell(extractCellText(getLogicalCellAtCol(cells, roles.discCol))) || 0
        : 0;

    const amount = roundQuotationMoney(qty * rate * (1 - disc / 100));
    const descColIdx = typeof roles.descCol === 'number' ? roles.descCol : 0;
    const desc = extractCellText(getLogicalCellAtCol(cells, descColIdx)) || 'Item';

    totalAmount = roundQuotationMoney(totalAmount + amount);
    rows.push({ desc, qty, rate, disc, amount });
  }

  return {
    isBoq: true,
    rowCount: rows.length,
    totalAmount,
    rows,
  };
}

/**
 * Walks the document AST and sums all BOQ-enabled tables.
 */
export function computeDocumentBoqSubtotal(doc: ProseMirrorNode): {
  hasBoqTables: boolean;
  subtotal: number;
  extractedRows: Array<{ desc: string; qty: number; rate: number; disc: number; amount: number }>;
} {
  let hasBoqTables = false;
  let subtotal = 0;
  const extractedRows: Array<{ desc: string; qty: number; rate: number; disc: number; amount: number }> = [];

  function walk(node: ProseMirrorNode) {
    if (node.type === 'table') {
      const res = computeBoqTableSummary(node);
      if (res.isBoq) {
        hasBoqTables = true;
        subtotal = roundQuotationMoney(subtotal + res.totalAmount);
        extractedRows.push(...res.rows);
      }
      return;
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        walk(child);
      }
    }
  }

  walk(doc);
  return { hasBoqTables, subtotal, extractedRows };
}

export function createParagraphNode(text: string, bold = false, textAlign?: 'left' | 'center' | 'right'): ProseMirrorNode {
  const node: ProseMirrorNode = {
    type: 'paragraph',
    ...(textAlign ? { attrs: { textAlign } } : {}),
  };
  if (text) {
    node.content = [
      {
        type: 'text',
        text,
        ...(bold ? { marks: [{ type: 'bold' }] } : {}),
      },
    ];
  }
  return node;
}

export function createDynamicTableNode(options: {
  headers: string[];
  rows: string[][];
  tableMode?: 'plain' | 'boq';
  columnRoles?: TableColumnRoles;
  showTotalRow?: boolean;
}): ProseMirrorNode {
  const { headers, rows, tableMode = 'plain', columnRoles, showTotalRow = false } = options;

  const headerRow: ProseMirrorNode = {
    type: 'tableRow',
    content: headers.map(h => ({
      type: 'tableHeader',
      attrs: { colspan: 1, rowspan: 1, colwidth: null },
      content: [createParagraphNode(h, true)],
    })),
  };

  const bodyRows: ProseMirrorNode[] = rows.map(cells => ({
    type: 'tableRow',
    content: headers.map((_h, idx) => ({
      type: 'tableCell',
      attrs: { colspan: 1, rowspan: 1, colwidth: null },
      content: [createParagraphNode(cells[idx] ?? '')],
    })),
  }));

  return {
    type: 'table',
    attrs: {
      tableMode,
      showTotalRow,
      ...(columnRoles ? { columnRoles } : {}),
    },
    content: [headerRow, ...bodyRows],
  };
}

export function createEmptyQuotationDoc(): ProseMirrorNode {
  return {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Subject / Proposal Overview' }],
      },
      createParagraphNode('Thank you for your inquiry. Please find our quotation details below:'),
      createParagraphNode(''),
    ],
  };
}

export function createPanelBoardBoqPreset(): {
  doc_kind: QuotationKind;
  subject: string;
  body_doc: ProseMirrorNode;
  summary_config: QuotationSummaryConfig;
} {
  const table: ProseMirrorNode = {
    type: 'table',
    attrs: {
      tableMode: 'boq',
      showTotalRow: true,
      columnRoles: { descCol: 1, qtyCol: 2, rateCol: 4, amountCol: 5 },
    },
    content: [
      {
        type: 'tableRow',
        content: ['Sr.', 'Description', 'Qty', 'Unit', 'Rate', 'Amount'].map((h, i) => ({
          type: 'tableHeader',
          attrs: { colspan: 1, rowspan: 1, colwidth: null, ...(i >= 2 && i !== 3 ? { textAlign: 'right' } : {}) },
          content: [createParagraphNode(h, true, i >= 2 && i !== 3 ? 'right' : 'left')],
        })),
      },
      {
        type: 'tableRow',
        attrs: { rowRole: 'section_header' },
        content: [
          {
            type: 'tableCell',
            attrs: { colspan: 1, rowspan: 1, colwidth: null, background: '#f1f5f9', cellRole: 'section_header' },
            content: [createParagraphNode('Item 1', true)],
          },
          {
            type: 'tableCell',
            attrs: { colspan: 5, rowspan: 1, colwidth: null, background: '#f1f5f9', cellRole: 'section_header' },
            content: [createParagraphNode('Main LT PCC Distribution Panel Board (415V, 3-Phase, 50Hz)', true)],
          },
        ],
      },
      ...[
        ['a.', '1600A 4P EDO ACB Incoming Feeder with Microprocessor Release', '1', 'Set', '48000', '48000.00'],
        ['b.', '400A 4P MCCB Outgoing Feeders (36kA)', '4', 'Nos', '12500', '50000.00'],
        ['c.', 'Electrolytic Copper Busbar Chamber & Wiring Harness', '1', 'Lot', '22000', '22000.00'],
      ].map(cells => ({
        type: 'tableRow',
        content: cells.map((val, i) => ({
          type: 'tableCell',
          attrs: { colspan: 1, rowspan: 1, colwidth: null, ...(i === 2 || i >= 4 ? { textAlign: 'right' } : {}) },
          content: [createParagraphNode(val, false, i === 2 || i >= 4 ? 'right' : 'left')],
        })),
      })),
      {
        type: 'tableRow',
        attrs: { rowRole: 'section_header' },
        content: [
          {
            type: 'tableCell',
            attrs: { colspan: 1, rowspan: 1, colwidth: null, background: '#f1f5f9', cellRole: 'section_header' },
            content: [createParagraphNode('Item 2', true)],
          },
          {
            type: 'tableCell',
            attrs: { colspan: 5, rowspan: 1, colwidth: null, background: '#f1f5f9', cellRole: 'section_header' },
            content: [createParagraphNode('APFC Automatic Power Factor Correction Panel (150 KVAR)', true)],
          },
        ],
      },
      {
        type: 'tableRow',
        content: ['a.', '150 KVAR Capacitor Duty Contactor & Detuned Reactor Bank', '1', 'Set', '65000', '65000.00'].map((val, i) => ({
          type: 'tableCell',
          attrs: { colspan: 1, rowspan: 1, colwidth: null, ...(i === 2 || i >= 4 ? { textAlign: 'right' } : {}) },
          content: [createParagraphNode(val, false, i === 2 || i >= 4 ? 'right' : 'left')],
        })),
      },
    ],
  };

  return {
    doc_kind: 'QUOTATION',
    subject: 'Quotation for Supply, Testing & Commissioning of LT Control Panels',
    body_doc: {
      type: 'doc',
      content: [
        createParagraphNode('Dear Sir/Madam,'),
        createParagraphNode('With reference to your technical requirement, we are pleased to submit our commercial offer for the following Electrical Panel Boards:'),
        table,
        { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Terms & Conditions' }] },
        {
          type: 'orderedList',
          content: [
            { type: 'listItem', content: [createParagraphNode('Payment Terms: 40% advance with PO, 50% against inspection before dispatch, 10% after commissioning.')] },
            { type: 'listItem', content: [createParagraphNode('Delivery Period: 3–4 weeks from the date of drawing approval.')] },
            { type: 'listItem', content: [createParagraphNode('Warranty: 12 months from commissioning against manufacturing defects.')] },
          ],
        },
      ],
    },
    summary_config: {
      enabled: true,
      currency: 'INR',
      show_gst_breakdown: true,
      gst_mode: 'intra-state',
      gst_rate: 18,
      subtotal_override: null,
      tax_amount: null,
      grand_total: null,
      amount_in_words: true,
    },
  };
}

export function createMotorWindingRatePreset(): {
  doc_kind: QuotationKind;
  subject: string;
  body_doc: ProseMirrorNode;
  summary_config: QuotationSummaryConfig;
} {
  const table = createDynamicTableNode({
    headers: ['Motor Size & Description', '700 RPM Price', '1400 RPM Price', '2800 RPM Price'],
    rows: [
      ['1 HP – 3 HP (3-Phase TEFC Squirrel Cage)', '₹ 2,400.00', '₹ 2,100.00', '₹ 1,950.00'],
      ['5 HP – 7.5 HP (3-Phase TEFC)', '₹ 4,600.00', '₹ 4,100.00', '₹ 3,850.00'],
      ['10 HP – 15 HP (Heavy Duty Class F)', '₹ 7,800.00', '₹ 6,900.00', '₹ 6,400.00'],
      ['20 HP – 30 HP (Industrial Induction)', '₹ 13,500.00', '₹ 11,800.00', '₹ 10,900.00'],
    ],
    tableMode: 'plain',
  });

  return {
    doc_kind: 'RATE_SCHEDULE',
    subject: 'Annual Rate Estimate for Electric Motor Rewinding Services',
    body_doc: {
      type: 'doc',
      content: [
        createParagraphNode('Please find below our standard frame-wise motor rewinding rate schedule using Class-F copper winding wire and varnish impregnation:'),
        table,
        { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Scope Notes' }] },
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [createParagraphNode('Rates above are per-job labour + copper rewinding charges only.')] },
            { type: 'listItem', content: [createParagraphNode('Bearing replacement, shaft sleeving, and end-shield machining will be billed extra at actuals after inspection.')] },
            { type: 'listItem', content: [createParagraphNode('GST @ 18% extra as applicable.')] },
          ],
        },
      ],
    },
    summary_config: {
      enabled: false,
      currency: 'INR',
      show_gst_breakdown: false,
      gst_mode: 'none',
      gst_rate: 18,
      subtotal_override: null,
      tax_amount: null,
      grand_total: null,
      amount_in_words: false,
    },
  };
}

export const DEFAULT_QUOTATION_TERM_PRESETS: readonly QuotationPresetTermItem[] = [
  {
    id: 'validity',
    title: 'Validity',
    template: '{days} days from the date of this quotation.',
    enabled: false,
    fields: [
      { key: 'days', label: 'Validity Days', type: 'number', value: 30, unit: 'days', min: 1, max: 365 },
    ],
  },
  {
    id: 'payment',
    title: 'Payment Terms',
    template: '{advancePct}% advance with Purchase Order, {dispatchPct}% prior to dispatch, and balance {balancePct}% within {creditDays} days of delivery.',
    enabled: false,
    fields: [
      { key: 'advancePct', label: 'Advance %', type: 'number', value: 40, unit: '%', min: 0, max: 100 },
      { key: 'dispatchPct', label: 'Dispatch %', type: 'number', value: 50, unit: '%', min: 0, max: 100 },
      { key: 'balancePct', label: 'Balance %', type: 'number', value: 10, unit: '%', min: 0, max: 100 },
      { key: 'creditDays', label: 'Credit Days', type: 'number', value: 15, unit: 'days', min: 0, max: 365 },
    ],
  },
  {
    id: 'delivery',
    title: 'Delivery Period',
    template: 'Within {days} days ({weeks} weeks) from receipt of technically clear PO and advance.',
    enabled: false,
    fields: [
      { key: 'days', label: 'Delivery Days', type: 'number', value: 21, unit: 'days', min: 1, max: 365 },
      { key: 'weeks', label: 'Weeks', type: 'number', value: 3, unit: 'weeks', min: 1, max: 52 },
    ],
  },
  {
    id: 'taxes',
    title: 'Taxes & Duties',
    template: 'GST @ {gstPct}% and statutory levies extra as applicable at the time of invoicing.',
    enabled: false,
    fields: [
      { key: 'gstPct', label: 'GST %', type: 'number', value: 18, unit: '%', min: 0, max: 100 },
    ],
  },
  {
    id: 'packing_freight',
    title: 'Packing & Freight',
    template: "Packing & forwarding @ {pfPct}% extra; freight and transit insurance to buyer's account.",
    enabled: false,
    fields: [
      { key: 'pfPct', label: 'P&F %', type: 'number', value: 2, unit: '%', min: 0, max: 100 },
    ],
  },
  {
    id: 'warranty',
    title: 'Warranty',
    template: '{months} months from commissioning or {dispatchMonths} months from dispatch, whichever is earlier, against manufacturing defects.',
    enabled: false,
    fields: [
      { key: 'months', label: 'Commissioning', type: 'number', value: 12, unit: 'months', min: 0, max: 120 },
      { key: 'dispatchMonths', label: 'Dispatch', type: 'number', value: 18, unit: 'months', min: 0, max: 120 },
    ],
  },
  {
    id: 'late_interest',
    title: 'Delayed Payment',
    template: 'Payments delayed beyond {graceDays} days will attract interest @ {interestPct}% per annum.',
    enabled: false,
    fields: [
      { key: 'graceDays', label: 'Grace Days', type: 'number', value: 15, unit: 'days', min: 0, max: 365 },
      { key: 'interestPct', label: 'Interest %', type: 'number', value: 18, unit: '% p.a.', min: 0, max: 100 },
    ],
  },
  {
    id: 'jurisdiction',
    title: 'Jurisdiction',
    template: 'All disputes are subject to {city} jurisdiction only.',
    enabled: false,
    fields: [
      { key: 'city', label: 'City', type: 'text', value: 'Local' },
    ],
  },
];

function cloneDefaultPresets(): QuotationPresetTermItem[] {
  return DEFAULT_QUOTATION_TERM_PRESETS.map(p => ({
    id: p.id,
    title: p.title,
    template: p.template,
    enabled: p.enabled,
    fields: p.fields.map(f => ({ ...f })),
  }));
}

export function createDefaultQuotationTermsConfig(): QuotationTermsConfig {
  return {
    heading: 'Terms & Conditions',
    presets: cloneDefaultPresets(),
    custom: [],
  };
}

function sanitizeTermFieldValue(canonical: QuotationTermField, rawValue: unknown): number | string {
  if (canonical.type === 'number') {
    const parsed = typeof rawValue === 'number' ? rawValue : Number(rawValue);
    if (!Number.isFinite(parsed)) {
      return canonical.value;
    }
    let val = parsed;
    if (typeof canonical.min === 'number' && val < canonical.min) val = canonical.min;
    if (typeof canonical.max === 'number' && val > canonical.max) val = canonical.max;
    return Math.round(val * 100) / 100;
  }
  const str = typeof rawValue === 'string' ? rawValue.trim().slice(0, 80) : '';
  return str || canonical.value;
}

export function normalizeQuotationTermsConfig(raw: any): QuotationTermsConfig {
  const defaults = createDefaultQuotationTermsConfig();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const rawHeading = typeof raw.heading === 'string' ? raw.heading.trim().slice(0, 120) : '';
  const heading = rawHeading || defaults.heading;

  const rawPresets = Array.isArray(raw.presets) ? raw.presets : [];
  const rawPresetMap = new Map<string, any>();
  for (const item of rawPresets) {
    if (item && typeof item.id === 'string' && !rawPresetMap.has(item.id)) {
      rawPresetMap.set(item.id, item);
    }
  }

  const presets: QuotationPresetTermItem[] = defaults.presets.map((canonical) => {
    const saved = rawPresetMap.get(canonical.id);
    if (!saved) return canonical;

    const savedFields = Array.isArray(saved.fields) ? saved.fields : [];
    const savedFieldMap = new Map<string, any>();
    for (const f of savedFields) {
      if (f && typeof f.key === 'string' && !savedFieldMap.has(f.key)) {
        savedFieldMap.set(f.key, f);
      }
    }

    return {
      id: canonical.id,
      title: canonical.title,
      template: canonical.template,
      enabled: Boolean(saved.enabled),
      fields: canonical.fields.map((cf) => {
        const sf = savedFieldMap.get(cf.key);
        return {
          ...cf,
          value: sf ? sanitizeTermFieldValue(cf, sf.value) : cf.value,
        };
      }),
    };
  });

  const rawCustom = Array.isArray(raw.custom) ? raw.custom.slice(0, 50) : [];
  const custom: QuotationCustomTermItem[] = rawCustom
    .filter((item: any) => item && typeof item === 'object')
    .map((item: any, idx: number) => ({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 64) : `custom-${idx + 1}`,
      title: typeof item.title === 'string' ? item.title.trim().slice(0, 120) : undefined,
      text: typeof item.text === 'string' ? item.text.trim().slice(0, 1000) : '',
      enabled: Boolean(item.enabled),
    }));

  return { heading, presets, custom };
}

export function sanitizeQuotationTermsConfig(raw: any): QuotationTermsConfig {
  const normalized = normalizeQuotationTermsConfig(raw);
  return {
    ...normalized,
    custom: normalized.custom.filter(item => item.text.length > 0 || Boolean(item.title && item.title.length > 0)),
  };
}

export function formatPresetTermText(preset: QuotationPresetTermItem): string {
  const fieldMap = new Map<string, string>();
  for (const field of preset.fields || []) {
    fieldMap.set(field.key, String(field.value ?? ''));
  }
  return preset.template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key: string) => fieldMap.get(key) ?? '');
}

export function splitPresetTemplateSegments(preset: QuotationPresetTermItem): QuotationTemplateSegment[] {
  const fieldMap = new Map<string, QuotationTermField>();
  for (const field of preset.fields || []) {
    fieldMap.set(field.key, field);
  }
  const segments: QuotationTemplateSegment[] = [];
  const regex = /\{([a-zA-Z0-9_]+)\}/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(preset.template)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', text: preset.template.slice(lastIndex, match.index) });
    }
    const key = match[1]!;
    const field = fieldMap.get(key);
    if (field) {
      segments.push({ kind: 'field', field });
    } else {
      segments.push({ kind: 'text', text: match[0] });
    }
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < preset.template.length) {
    segments.push({ kind: 'text', text: preset.template.slice(lastIndex) });
  }
  return segments;
}

export function resolveActiveQuotationTerms(rawTerms: any): ResolvedQuotationTerm[] {
  if (!rawTerms || typeof rawTerms !== 'object') {
    return [];
  }
  const normalized = normalizeQuotationTermsConfig(rawTerms);
  const out: ResolvedQuotationTerm[] = [];

  for (const preset of normalized.presets) {
    if (!preset.enabled) continue;
    const text = formatPresetTermText(preset).trim();
    if (!text) continue;
    out.push({
      id: preset.id,
      title: preset.title,
      text,
      formatted: preset.title ? `${preset.title}: ${text}` : text,
      isCustom: false,
    });
  }

  for (const item of normalized.custom) {
    if (!item.enabled) continue;
    const text = item.text.trim();
    if (!text) continue;
    const title = item.title?.trim() || undefined;
    out.push({
      id: item.id,
      title,
      text,
      formatted: title ? `${title}: ${text}` : text,
      isCustom: true,
    });
  }

  return out;
}
