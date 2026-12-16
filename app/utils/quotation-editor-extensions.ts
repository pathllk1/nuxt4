import { Extension, Mark, Node, mergeAttributes } from '@tiptap/core';
import type { Editor } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import {
  CellSelection,
  TableMap,
  TableView,
  addRowAfter,
  columnResizing,
  findTable,
  goToNextCell,
  isInTable,
  tableEditing,
} from '@tiptap/pm/tables';
import {
  formatInrNumber,
  parseNumericCell,
  roundQuotationMoney,
  type TableColumnRoles,
} from '../../shared/utils/quotation-doc';

/* ============================================================================
 * 1. Allowlisted Palettes, Font Sizes & Business Symbol Catalog (CSP-Safe)
 * ============================================================================ */

export type QuotationTextAlignValue = 'left' | 'center' | 'right' | 'justify';

export const ALLOWED_TEXT_ALIGNS = new Set<QuotationTextAlignValue>([
  'left',
  'center',
  'right',
  'justify',
]);

export interface PaletteSwatch {
  key: string;
  label: string;
  hex: string | null;
}

export const QUOTATION_CELL_BG_PALETTE: PaletteSwatch[] = [
  { key: 'none', label: 'No Fill', hex: null },
  { key: 'snow', label: 'Total Gray', hex: '#f8fafc' },
  { key: 'slate', label: 'Section Slate', hex: '#f1f5f9' },
  { key: 'blue', label: 'Soft Blue', hex: '#eff6ff' },
  { key: 'indigo', label: 'Soft Indigo', hex: '#eef2ff' },
  { key: 'emerald', label: 'Soft Green', hex: '#ecfdf5' },
  { key: 'amber', label: 'Soft Amber', hex: '#fffbeb' },
  { key: 'rose', label: 'Soft Red', hex: '#fff1f2' },
  { key: 'navy', label: 'Header Navy', hex: '#0f172a' },
];

export const QUOTATION_TEXT_COLOR_PALETTE: PaletteSwatch[] = [
  { key: 'default', label: 'Default', hex: null },
  { key: 'slate', label: 'Ink Slate', hex: '#0f172a' },
  { key: 'muted', label: 'Muted Gray', hex: '#64748b' },
  { key: 'blue', label: 'Corporate Blue', hex: '#1d4ed8' },
  { key: 'indigo', label: 'Indigo', hex: '#4338ca' },
  { key: 'emerald', label: 'Approved Green', hex: '#047857' },
  { key: 'amber', label: 'Warning Amber', hex: '#b45309' },
  { key: 'rose', label: 'Alert Red', hex: '#be123c' },
  { key: 'purple', label: 'Accent Purple', hex: '#6d28d9' },
  { key: 'white', label: 'White', hex: '#ffffff' },
];

export const QUOTATION_HIGHLIGHT_PALETTE: PaletteSwatch[] = [
  { key: 'none', label: 'No Highlight', hex: null },
  { key: 'yellow', label: 'Yellow', hex: '#fef08a' },
  { key: 'amber', label: 'Amber', hex: '#fde68a' },
  { key: 'emerald', label: 'Green', hex: '#bbf7d0' },
  { key: 'cyan', label: 'Cyan', hex: '#a5f3fc' },
  { key: 'blue', label: 'Blue', hex: '#bfdbfe' },
  { key: 'purple', label: 'Purple', hex: '#e9d5ff' },
  { key: 'rose', label: 'Pink', hex: '#fecdd3' },
  { key: 'slate', label: 'Gray', hex: '#e2e8f0' },
];

export type QuotationCalloutTone = 'info' | 'warning' | 'success' | 'danger';
export type QuotationImageWidth = '25' | '50' | '75' | '100';
export type QuotationImageAlign = 'left' | 'center' | 'right';

export interface FontSizeOption {
  key: string;
  label: string;
  px: string;
}

export const QUOTATION_FONT_SIZES: FontSizeOption[] = [
  { key: '10', label: '10px · Fine Print', px: '10px' },
  { key: '11', label: '11px · Compact', px: '11px' },
  { key: '12', label: '12px · Table', px: '12px' },
  { key: '13.5', label: '13.5px · Normal', px: '13.5px' },
  { key: '15', label: '15px · Lead', px: '15px' },
  { key: '18', label: '18px · Large', px: '18px' },
  { key: '22', label: '22px · Heading', px: '22px' },
  { key: '26', label: '26px · Banner', px: '26px' },
];

export interface SymbolGroup {
  id: string;
  label: string;
  symbols: Array<{ char: string; name: string }>;
}

export const QUOTATION_BUSINESS_SYMBOLS: SymbolGroup[] = [
  {
    id: 'currency',
    label: 'Currency & Tax',
    symbols: [
      { char: '₹', name: 'Indian Rupee' },
      { char: '$', name: 'US Dollar' },
      { char: '€', name: 'Euro' },
      { char: '£', name: 'British Pound' },
      { char: '¥', name: 'Yen / Yuan' },
      { char: '‰', name: 'Per Mille' },
      { char: '%', name: 'Percent' },
      { char: '№', name: 'Numero Sign' },
    ],
  },
  {
    id: 'engineering',
    label: 'Electrical & Engineering',
    symbols: [
      { char: 'Ω', name: 'Ohm' },
      { char: 'µ', name: 'Micro' },
      { char: 'Φ', name: 'Phase / Phi' },
      { char: 'Δ', name: 'Delta' },
      { char: '°', name: 'Degree' },
      { char: '°C', name: 'Celsius' },
      { char: '±', name: 'Plus-Minus' },
      { char: '⌀', name: 'Diameter' },
      { char: '²', name: 'Squared' },
      { char: '³', name: 'Cubed' },
      { char: '⚡', name: 'High Voltage' },
      { char: 'π', name: 'Pi' },
    ],
  },
  {
    id: 'math',
    label: 'Math & Measurement',
    symbols: [
      { char: '×', name: 'Multiply' },
      { char: '÷', name: 'Divide' },
      { char: '≈', name: 'Approx. Equal' },
      { char: '≤', name: 'Less or Equal' },
      { char: '≥', name: 'Greater or Equal' },
      { char: '≠', name: 'Not Equal' },
      { char: '√', name: 'Square Root' },
      { char: '∞', name: 'Infinity' },
      { char: '¼', name: 'Quarter' },
      { char: '½', name: 'Half' },
      { char: '¾', name: 'Three-Quarters' },
    ],
  },
  {
    id: 'commercial',
    label: 'Commercial & Legal',
    symbols: [
      { char: '©', name: 'Copyright' },
      { char: '®', name: 'Registered' },
      { char: '™', name: 'Trademark' },
      { char: '§', name: 'Section' },
      { char: '¶', name: 'Paragraph' },
      { char: '✓', name: 'Checkmark' },
      { char: '✗', name: 'Cross' },
      { char: '•', name: 'Bullet' },
      { char: '–', name: 'En Dash' },
      { char: '—', name: 'Em Dash' },
      { char: '→', name: 'Right Arrow' },
      { char: '⇒', name: 'Implies' },
    ],
  },
];

/* ============================================================================
 * 2. Normalization & Allowlist Resolution Helpers
 * ============================================================================ */

export function normalizeColorToHex(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim().toLowerCase();
  if (!trimmed) return null;

  if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }

  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/);
  if (rgbMatch) {
    const r = Math.min(255, Number(rgbMatch[1])).toString(16).padStart(2, '0');
    const g = Math.min(255, Number(rgbMatch[2])).toString(16).padStart(2, '0');
    const b = Math.min(255, Number(rgbMatch[3])).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
  }
  return null;
}

export function resolveCellBgKey(hexOrKey: string | null | undefined): string | null {
  if (!hexOrKey) return null;
  const raw = String(hexOrKey).trim().toLowerCase();
  const byKey = QUOTATION_CELL_BG_PALETTE.find(p => p.key === raw);
  if (byKey) return byKey.hex ? byKey.key : null;
  const normalizedHex = normalizeColorToHex(raw);
  if (!normalizedHex) return null;
  const byHex = QUOTATION_CELL_BG_PALETTE.find(p => p.hex?.toLowerCase() === normalizedHex);
  return byHex ? byHex.key : null;
}

export function resolveCellBgHex(hexOrKey: string | null | undefined): string | null {
  const key = resolveCellBgKey(hexOrKey);
  if (!key) return null;
  return QUOTATION_CELL_BG_PALETTE.find(p => p.key === key)?.hex || null;
}

export function resolveTextColorKey(hexOrKey: string | null | undefined): string | null {
  if (!hexOrKey) return null;
  const raw = String(hexOrKey).trim().toLowerCase();
  const byKey = QUOTATION_TEXT_COLOR_PALETTE.find(p => p.key === raw);
  if (byKey) return byKey.hex ? byKey.key : null;
  const normalizedHex = normalizeColorToHex(raw);
  if (!normalizedHex) return null;
  const byHex = QUOTATION_TEXT_COLOR_PALETTE.find(p => p.hex?.toLowerCase() === normalizedHex);
  return byHex ? byHex.key : null;
}

export function resolveTextColorHex(hexOrKey: string | null | undefined): string | null {
  const key = resolveTextColorKey(hexOrKey);
  if (!key) return null;
  return QUOTATION_TEXT_COLOR_PALETTE.find(p => p.key === key)?.hex || null;
}

export function resolveHighlightKey(hexOrKey: string | null | undefined): string | null {
  if (!hexOrKey) return null;
  const raw = String(hexOrKey).trim().toLowerCase();
  const byKey = QUOTATION_HIGHLIGHT_PALETTE.find(p => p.key === raw);
  if (byKey) return byKey.hex ? byKey.key : null;
  const normalizedHex = normalizeColorToHex(raw);
  if (!normalizedHex) return null;
  const byHex = QUOTATION_HIGHLIGHT_PALETTE.find(p => p.hex?.toLowerCase() === normalizedHex);
  return byHex ? byHex.key : null;
}

export function resolveHighlightHex(hexOrKey: string | null | undefined): string | null {
  const key = resolveHighlightKey(hexOrKey);
  if (!key) return null;
  return QUOTATION_HIGHLIGHT_PALETTE.find(p => p.key === key)?.hex || null;
}

export function resolveFontSizeKey(sizeOrKey: string | null | undefined): string | null {
  if (!sizeOrKey) return null;
  const raw = String(sizeOrKey).trim().toLowerCase().replace(/px$/, '');
  const match = QUOTATION_FONT_SIZES.find(f => f.key === raw || f.px.toLowerCase() === `${raw}px`);
  return match ? match.key : null;
}

export function resolveFontSizePx(sizeOrKey: string | null | undefined): string | null {
  const key = resolveFontSizeKey(sizeOrKey);
  if (!key) return null;
  return QUOTATION_FONT_SIZES.find(f => f.key === key)?.px || null;
}

function isCellSelectionLike(sel: any): sel is CellSelection {
  return Boolean(sel && (sel instanceof CellSelection || ('$anchorCell' in sel && '$headCell' in sel)));
}

function findEnclosingCell($pos: any): { node: PmNode; pos: number } | null {
  for (let d = $pos.depth; d > 0; d--) {
    const n = $pos.node(d);
    if (n.type.name === 'tableCell' || n.type.name === 'tableHeader') {
      return { node: n, pos: $pos.before(d) };
    }
  }
  return null;
}

/* ============================================================================
 * 3. Tiptap Command Type Augmentations
 * ============================================================================ */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    quotationTextAlign: {
      setQuotationTextAlign: (align: QuotationTextAlignValue) => ReturnType;
      unsetQuotationTextAlign: () => ReturnType;
    };
    quotationTextStyle: {
      setTextColor: (hexOrKey: string) => ReturnType;
      unsetTextColor: () => ReturnType;
      setHighlight: (hexOrKey: string) => ReturnType;
      unsetHighlight: () => ReturnType;
      setFontSize: (sizeOrKey: string) => ReturnType;
      unsetFontSize: () => ReturnType;
      removeEmptyTextStyle: () => ReturnType;
    };
    quotationCallout: {
      insertQuotationCallout: (tone?: QuotationCalloutTone) => ReturnType;
      setQuotationCalloutTone: (tone: QuotationCalloutTone) => ReturnType;
    };
    quotationTable: {
      setCellBackground: (hexOrKey: string | null) => ReturnType;
      setCellTextColor: (hexOrKey: string | null) => ReturnType;
    };
  }
}

/* ============================================================================
 * 4. Extensions: Text Align (with Justify), Text Style (Color & Font Size)
 * ============================================================================ */

export const QuotationTextAlign = Extension.create({
  name: 'quotationTextAlign',

  addGlobalAttributes() {
    return [
      {
        types: ['heading', 'paragraph', 'tableHeader', 'tableCell'],
        attributes: {
          textAlign: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const raw = (
                element.getAttribute('data-text-align') ||
                element.style.textAlign ||
                ''
              )
                .trim()
                .toLowerCase() as QuotationTextAlignValue;
              return ALLOWED_TEXT_ALIGNS.has(raw) ? raw : null;
            },
            renderHTML: (attributes: Record<string, any>) => {
              const val = String(attributes.textAlign || '').trim().toLowerCase() as QuotationTextAlignValue;
              if (!ALLOWED_TEXT_ALIGNS.has(val)) return {};
              return { 'data-text-align': val };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    const applyAlign =
      (align: QuotationTextAlignValue | null) =>
      ({ state, tr, dispatch }: any) => {
        const sel = state.selection;
        let changed = false;

        if (isCellSelectionLike(sel)) {
          sel.forEachCell((cell: PmNode, pos: number) => {
            const mappedPos = tr.mapping.map(pos);
            tr.setNodeMarkup(mappedPos, undefined, { ...cell.attrs, textAlign: align });
            cell.descendants((child, rel) => {
              if (child.type.name === 'paragraph' || child.type.name === 'heading') {
                const childPos = tr.mapping.map(pos + 1 + rel);
                tr.setNodeMarkup(childPos, undefined, { ...child.attrs, textAlign: align });
              }
            });
            changed = true;
          });
        } else {
          const { from, to } = sel;
          state.doc.nodesBetween(from, to, (node: PmNode, pos: number) => {
            if (node.type.name === 'paragraph' || node.type.name === 'heading') {
              tr.setNodeMarkup(tr.mapping.map(pos), undefined, { ...node.attrs, textAlign: align });
              changed = true;
            }
          });
          const cell = findEnclosingCell(sel.$from);
          if (cell) {
            tr.setNodeMarkup(tr.mapping.map(cell.pos), undefined, { ...cell.node.attrs, textAlign: align });
            changed = true;
          }
        }

        if (changed && dispatch) dispatch(tr);
        return changed;
      };

    return {
      setQuotationTextAlign: (align: QuotationTextAlignValue) => applyAlign(ALLOWED_TEXT_ALIGNS.has(align) ? align : 'left'),
      unsetQuotationTextAlign: () => applyAlign(null),
    };
  },
});

export const QuotationTextStyle = Mark.create({
  name: 'textStyle',

  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (el: HTMLElement) =>
          resolveTextColorHex(el.getAttribute('data-text-color') || el.style.color),
        renderHTML: (attrs: Record<string, any>) => {
          const key = resolveTextColorKey(attrs.color);
          return key ? { 'data-text-color': key } : {};
        },
      },
      highlight: {
        default: null,
        parseHTML: (el: HTMLElement) =>
          resolveHighlightHex(el.getAttribute('data-highlight') || el.style.backgroundColor),
        renderHTML: (attrs: Record<string, any>) => {
          const key = resolveHighlightKey(attrs.highlight);
          return key ? { 'data-highlight': key } : {};
        },
      },
      fontSize: {
        default: null,
        parseHTML: (el: HTMLElement) =>
          resolveFontSizePx(el.getAttribute('data-font-size') || el.style.fontSize),
        renderHTML: (attrs: Record<string, any>) => {
          const key = resolveFontSizeKey(attrs.fontSize);
          return key ? { 'data-font-size': key } : {};
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span',
        getAttrs: (element) => {
          if (typeof element === 'string') return false;
          const el = element as HTMLElement;
          const hasColor = Boolean(resolveTextColorHex(el.getAttribute('data-text-color') || el.style.color));
          const hasHighlight = Boolean(resolveHighlightHex(el.getAttribute('data-highlight') || el.style.backgroundColor));
          const hasSize = Boolean(resolveFontSizePx(el.getAttribute('data-font-size') || el.style.fontSize));
          return hasColor || hasHighlight || hasSize ? {} : false;
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setTextColor:
        (hexOrKey: string) =>
        ({ chain }) => {
          const hex = resolveTextColorHex(hexOrKey);
          if (!hex) return chain().unsetTextColor().run();
          return chain().setMark(this.name, { color: hex }).run();
        },
      unsetTextColor:
        () =>
        ({ chain }) =>
          chain().setMark(this.name, { color: null }).removeEmptyTextStyle().run(),
      setHighlight:
        (hexOrKey: string) =>
        ({ chain }) => {
          const hex = resolveHighlightHex(hexOrKey);
          if (!hex) return chain().unsetHighlight().run();
          return chain().setMark(this.name, { highlight: hex }).run();
        },
      unsetHighlight:
        () =>
        ({ chain }) =>
          chain().setMark(this.name, { highlight: null }).removeEmptyTextStyle().run(),
      setFontSize:
        (sizeOrKey: string) =>
        ({ chain }) => {
          const px = resolveFontSizePx(sizeOrKey);
          if (!px) return chain().unsetFontSize().run();
          return chain().setMark(this.name, { fontSize: px }).run();
        },
      unsetFontSize:
        () =>
        ({ chain }) =>
          chain().setMark(this.name, { fontSize: null }).removeEmptyTextStyle().run(),
      removeEmptyTextStyle:
        () =>
        ({ state, tr, dispatch }) => {
          const markType = state.schema.marks[this.name];
          if (!markType) return false;

          let changed = false;
          const { empty, ranges } = state.selection;

          if (empty) {
            const stored = tr.storedMarks || state.selection.$from.marks();
            const found = stored.find(m => m.type === markType);
            if (found && !found.attrs.color && !found.attrs.highlight && !found.attrs.fontSize) {
              tr.removeStoredMark(markType);
              changed = true;
            }
          } else {
            for (const range of ranges) {
              const rFrom = range.$from.pos;
              const rTo = range.$to.pos;
              state.doc.nodesBetween(rFrom, rTo, (node, pos) => {
                if (!node.isText) return;
                const found = node.marks.find(m => m.type === markType);
                if (found && !found.attrs.color && !found.attrs.highlight && !found.attrs.fontSize) {
                  tr.removeMark(Math.max(rFrom, pos), Math.min(rTo, pos + node.nodeSize), markType);
                  changed = true;
                }
              });
            }
          }

          if (changed && dispatch) dispatch(tr);
          return true;
        },
    };
  },
});

export const QuotationPageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: 'div[data-page-break]' }];
  },

  renderHTML({ HTMLAttributes }: { HTMLAttributes: Record<string, any> }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-page-break': 'true',
        class: 'quotation-page-break',
      }),
      ['span', {}, 'Page Break'],
    ];
  },
});

const ALLOWED_CALLOUT_TONES = new Set<QuotationCalloutTone>(['info', 'warning', 'success', 'danger']);
const ALLOWED_IMAGE_WIDTHS = new Set<QuotationImageWidth>(['25', '50', '75', '100']);
const ALLOWED_IMAGE_ALIGNS = new Set<QuotationImageAlign>(['left', 'center', 'right']);

export const QuotationCallout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      tone: {
        default: 'info',
        parseHTML: (el: HTMLElement) => {
          const t = String(el.getAttribute('data-callout') || 'info').toLowerCase() as QuotationCalloutTone;
          return ALLOWED_CALLOUT_TONES.has(t) ? t : 'info';
        },
        renderHTML: (attrs: Record<string, any>) => {
          const t = String(attrs.tone || 'info').toLowerCase() as QuotationCalloutTone;
          return { 'data-callout': ALLOWED_CALLOUT_TONES.has(t) ? t : 'info' };
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-callout]' }];
  },

  renderHTML({ HTMLAttributes }: { HTMLAttributes: Record<string, any> }) {
    return ['div', mergeAttributes(HTMLAttributes, { class: 'quotation-callout' }), 0];
  },

  addCommands() {
    return {
      insertQuotationCallout:
        (tone: QuotationCalloutTone = 'info') =>
        ({ chain }) => {
          const safeTone = ALLOWED_CALLOUT_TONES.has(tone) ? tone : 'info';
          return chain()
            .insertContent({
              type: 'callout',
              attrs: { tone: safeTone },
              content: [{ type: 'paragraph' }],
            })
            .run();
        },
      setQuotationCalloutTone:
        (tone: QuotationCalloutTone) =>
        ({ commands }) => {
          const safeTone = ALLOWED_CALLOUT_TONES.has(tone) ? tone : 'info';
          return commands.updateAttributes('callout', { tone: safeTone });
        },
    };
  },
});

export const QuotationImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      widthPct: {
        default: '100',
        parseHTML: (el: HTMLElement) => {
          const w = String(el.getAttribute('data-img-width') || '100') as QuotationImageWidth;
          return ALLOWED_IMAGE_WIDTHS.has(w) ? w : '100';
        },
        renderHTML: (attrs: Record<string, any>) => {
          const w = String(attrs.widthPct || '100') as QuotationImageWidth;
          return { 'data-img-width': ALLOWED_IMAGE_WIDTHS.has(w) ? w : '100' };
        },
      },
      align: {
        default: 'left',
        parseHTML: (el: HTMLElement) => {
          const a = String(el.getAttribute('data-img-align') || 'left') as QuotationImageAlign;
          return ALLOWED_IMAGE_ALIGNS.has(a) ? a : 'left';
        },
        renderHTML: (attrs: Record<string, any>) => {
          const a = String(attrs.align || 'left') as QuotationImageAlign;
          return { 'data-img-align': ALLOWED_IMAGE_ALIGNS.has(a) ? a : 'left' };
        },
      },
    };
  },
});

/* ============================================================================
 * 5. Table Extensions (CSP-Safe Attributes, Live TableView Sync, Tab Auto-Row)
 * ============================================================================ */

class QuotationTableView extends TableView {
  constructor(node: PmNode, cellMinWidth: number) {
    super(node, cellMinWidth);
    this.syncTableAttrs(node);
  }

  private syncTableAttrs(node: PmNode) {
    this.table.classList.add('quotation-table');
    this.table.setAttribute('data-table-mode', String(node.attrs?.tableMode || 'plain'));
    if (node.attrs?.showTotalRow) {
      this.table.setAttribute('data-show-total', 'true');
    } else {
      this.table.removeAttribute('data-show-total');
    }
  }

  override update(node: PmNode): boolean {
    const ok = super.update(node);
    if (ok) {
      this.syncTableAttrs(node);
    }
    return ok;
  }
}

export const QuotationTable = Node.create({
  name: 'table',
  group: 'block',
  content: 'tableRow+',
  isolating: true,

  extendNodeSchema(extension: any) {
    const roleMap: Record<string, string> = {
      table: 'table',
      tableRow: 'row',
      tableHeader: 'header_cell',
      tableCell: 'cell',
    };
    const role = roleMap[extension.name];
    return role ? { tableRole: role } : {};
  },

  addAttributes() {
    return {
      tableMode: {
        default: 'plain',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-table-mode') || 'plain',
        renderHTML: (attrs: Record<string, any>) => ({ 'data-table-mode': attrs.tableMode || 'plain' }),
      },
      showTotalRow: {
        default: false,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-show-total') === 'true',
        renderHTML: (attrs: Record<string, any>) => (attrs.showTotalRow ? { 'data-show-total': 'true' } : {}),
      },
      columnRoles: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const raw = element.getAttribute('data-column-roles');
          if (!raw) return null;
          try {
            return JSON.parse(raw);
          } catch {
            return null;
          }
        },
        renderHTML: (attrs: Record<string, any>) =>
          attrs.columnRoles ? { 'data-column-roles': JSON.stringify(attrs.columnRoles) } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'table' }];
  },

  renderHTML({ HTMLAttributes }: { HTMLAttributes: Record<string, any> }) {
    return ['table', mergeAttributes(HTMLAttributes, { class: 'quotation-table' }), ['tbody', 0]];
  },

  addNodeView() {
    return ({ node }) => new QuotationTableView(node, 60);
  },

  addCommands() {
    return {
      setCellBackground:
        (hexOrKey: string | null) =>
        ({ state, tr, dispatch }) => {
          const hex = resolveCellBgHex(hexOrKey);
          const sel = state.selection;
          let changed = false;

          if (isCellSelectionLike(sel)) {
            sel.forEachCell((cell: PmNode, pos: number) => {
              tr.setNodeMarkup(tr.mapping.map(pos), undefined, { ...cell.attrs, background: hex });
              changed = true;
            });
          } else {
            const cell = findEnclosingCell(sel.$from);
            if (cell) {
              tr.setNodeMarkup(tr.mapping.map(cell.pos), undefined, { ...cell.node.attrs, background: hex });
              changed = true;
            }
          }

          if (changed && dispatch) dispatch(tr);
          return changed;
        },

      setCellTextColor:
        (hexOrKey: string | null) =>
        ({ state, tr, dispatch }) => {
          const hex = resolveTextColorHex(hexOrKey);
          const sel = state.selection;
          const markType = state.schema.marks.textStyle;
          let changed = false;

          const updateCell = (cell: PmNode, pos: number) => {
            const mappedPos = tr.mapping.map(pos);
            tr.setNodeMarkup(mappedPos, undefined, { ...cell.attrs, textColor: hex });

            if (markType) {
              // Sync inline color marks inside the cell so existing text immediately reflects the chosen color
              const start = mappedPos + 1;
              const end = mappedPos + cell.nodeSize - 1;
              tr.doc.nodesBetween(start, end, (node, nodePos) => {
                if (!node.isText) return;
                const existing = node.marks.find(m => m.type === markType);
                const from = Math.max(start, nodePos);
                const to = Math.min(end, nodePos + node.nodeSize);
                if (hex) {
                  tr.addMark(
                    from,
                    to,
                    markType.create({ ...(existing?.attrs || {}), color: hex })
                  );
                } else if (existing) {
                  if (existing.attrs.fontSize || existing.attrs.highlight) {
                    tr.addMark(
                      from,
                      to,
                      markType.create({
                        color: null,
                        fontSize: existing.attrs.fontSize || null,
                        highlight: existing.attrs.highlight || null,
                      })
                    );
                  } else {
                    tr.removeMark(from, to, markType);
                  }
                }
              });
            }
            changed = true;
          };

          if (isCellSelectionLike(sel)) {
            sel.forEachCell((cell: PmNode, pos: number) => updateCell(cell, pos));
          } else {
            const cell = findEnclosingCell(sel.$from);
            if (cell) updateCell(cell.node, cell.pos);
          }

          if (changed && dispatch) dispatch(tr);
          return changed;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        if (this.editor.commands.command(({ state, dispatch }) => goToNextCell(1)(state, dispatch))) {
          return true;
        }
        if (isInTable(this.editor.state)) {
          const added = this.editor.commands.command(({ state, dispatch }) => addRowAfter(state, dispatch));
          if (added) {
            return this.editor.commands.command(({ state, dispatch }) => goToNextCell(1)(state, dispatch));
          }
        }
        return false;
      },
      'Shift-Tab': () =>
        this.editor.commands.command(({ state, dispatch }) => goToNextCell(-1)(state, dispatch)),
    };
  },

  addProseMirrorPlugins() {
    return [
      columnResizing({ handleWidth: 5, cellMinWidth: 45, defaultCellMinWidth: 60, View: null }),
      tableEditing(),
    ];
  },
});

export const QuotationTableRow = Node.create({
  name: 'tableRow',
  content: '(tableCell | tableHeader)+',

  addAttributes() {
    return {
      rowRole: {
        default: 'normal',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-row-role') || 'normal',
        renderHTML: (attrs: Record<string, any>) =>
          attrs.rowRole && attrs.rowRole !== 'normal' ? { 'data-row-role': attrs.rowRole } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'tr' }];
  },

  renderHTML({ HTMLAttributes }: { HTMLAttributes: Record<string, any> }) {
    return ['tr', mergeAttributes(HTMLAttributes), 0];
  },
});

function createCellAttributes() {
  return {
    colspan: {
      default: 1,
      parseHTML: (el: HTMLElement) => Math.max(1, Number(el.getAttribute('colspan') || 1)),
      renderHTML: (attrs: Record<string, any>) => (attrs.colspan > 1 ? { colspan: attrs.colspan } : {}),
    },
    rowspan: {
      default: 1,
      parseHTML: (el: HTMLElement) => Math.max(1, Number(el.getAttribute('rowspan') || 1)),
      renderHTML: (attrs: Record<string, any>) => (attrs.rowspan > 1 ? { rowspan: attrs.rowspan } : {}),
    },
    colwidth: {
      default: null,
      parseHTML: (el: HTMLElement) => {
        const raw = el.getAttribute('data-colwidth');
        if (!raw) return null;
        return raw.split(',').map((v: string) => Number(v) || 0);
      },
      renderHTML: (attrs: Record<string, any>) =>
        Array.isArray(attrs.colwidth) && attrs.colwidth.length > 0
          ? { 'data-colwidth': attrs.colwidth.join(',') }
          : {},
    },
    background: {
      default: null,
      parseHTML: (el: HTMLElement) =>
        resolveCellBgHex(el.getAttribute('data-cell-bg') || el.getAttribute('data-bg') || el.style.backgroundColor),
      renderHTML: (attrs: Record<string, any>) => {
        const key = resolveCellBgKey(attrs.background);
        return key ? { 'data-cell-bg': key } : {};
      },
    },
    textColor: {
      default: null,
      parseHTML: (el: HTMLElement) =>
        resolveTextColorHex(el.getAttribute('data-cell-text-color') || el.style.color),
      renderHTML: (attrs: Record<string, any>) => {
        const key = resolveTextColorKey(attrs.textColor);
        return key ? { 'data-cell-text-color': key } : {};
      },
    },
    cellRole: {
      default: 'normal',
      parseHTML: (el: HTMLElement) => el.getAttribute('data-cell-role') || 'normal',
      renderHTML: (attrs: Record<string, any>) =>
        attrs.cellRole && attrs.cellRole !== 'normal' ? { 'data-cell-role': attrs.cellRole } : {},
    },
  };
}

export const QuotationTableHeader = Node.create({
  name: 'tableHeader',
  content: 'block+',
  isolating: true,

  addAttributes() {
    return createCellAttributes();
  },

  parseHTML() {
    return [{ tag: 'th' }];
  },

  renderHTML({ HTMLAttributes }: { HTMLAttributes: Record<string, any> }) {
    return ['th', mergeAttributes(HTMLAttributes), 0];
  },
});

export const QuotationTableCell = Node.create({
  name: 'tableCell',
  content: 'block+',
  isolating: true,

  addAttributes() {
    return createCellAttributes();
  },

  parseHTML() {
    return [{ tag: 'td' }];
  },

  renderHTML({ HTMLAttributes }: { HTMLAttributes: Record<string, any> }) {
    return ['td', mergeAttributes(HTMLAttributes), 0];
  },
});

/* ============================================================================
 * 6. TableMap-Safe Column Inspector, In-Place BOQ Recalc & Excel AutoSum
 * ============================================================================ */

export interface TableColumnHeaderInfo {
  index: number;
  label: string;
}

export function getTableColumnHeaders(tableNode: PmNode): TableColumnHeaderInfo[] {
  const map = TableMap.get(tableNode);
  const cols: TableColumnHeaderInfo[] = [];
  for (let c = 0; c < map.width; c++) {
    const relPos = map.map[c];
    const cell = typeof relPos === 'number' ? tableNode.nodeAt(relPos) : null;
    const rawText = cell?.textContent.trim().replace(/\s+/g, ' ') || '';
    cols.push({
      index: c,
      label: rawText ? `Col ${c + 1}: ${rawText.slice(0, 24)}` : `Col ${c + 1}`,
    });
  }
  return cols;
}

function isRowAllHeaders(tableNode: PmNode, rowIdx: number): boolean {
  const row = tableNode.child(rowIdx);
  if (!row || row.childCount === 0) return false;
  for (let i = 0; i < row.childCount; i++) {
    if (row.child(i).type.name !== 'tableHeader') return false;
  }
  return true;
}

function getRowRole(tableNode: PmNode, rowIdx: number): string {
  return String(tableNode.child(rowIdx)?.attrs?.rowRole || 'normal');
}

function writeCellValue(
  tr: any,
  schema: any,
  originalAbsPos: number,
  formattedValue: string,
  opts: { bold?: boolean; align?: QuotationTextAlignValue; cellRole?: string; background?: string | null } = {}
): boolean {
  const mappedPos = tr.mapping.map(originalAbsPos);
  const liveCell = tr.doc.nodeAt(mappedPos);
  if (!liveCell) return false;

  const align = opts.align ?? 'right';
  const nextAttrs: Record<string, any> = {
    ...liveCell.attrs,
    textAlign: align,
  };
  if (opts.cellRole !== undefined) nextAttrs.cellRole = opts.cellRole;
  if (opts.background !== undefined) nextAttrs.background = opts.background;

  const currentText = liveCell.textContent.trim();
  const firstChild = liveCell.firstChild;
  const hasBoldMark = Boolean(
    firstChild &&
      firstChild.childCount > 0 &&
      firstChild.firstChild?.marks?.some((m: any) => m.type === schema.marks.bold)
  );
  const sameAttrs =
    liveCell.attrs.textAlign === nextAttrs.textAlign &&
    liveCell.attrs.cellRole === nextAttrs.cellRole &&
    liveCell.attrs.background === nextAttrs.background;

  if (currentText === formattedValue && sameAttrs && (!opts.bold || hasBoldMark)) {
    return false;
  }

  tr.setNodeMarkup(mappedPos, undefined, nextAttrs);
  const marks = opts.bold && schema.marks.bold ? [schema.marks.bold.create()] : [];
  const textNode = formattedValue ? schema.text(formattedValue, marks) : null;
  const para = schema.nodes.paragraph.create({ textAlign: align }, textNode ? [textNode] : []);
  tr.replaceWith(mappedPos + 1, mappedPos + liveCell.nodeSize - 1, para);
  return true;
}

function findSafeInsertRowIndex(map: TableMap, afterRowIdx: number): number {
  let target = Math.min(afterRowIdx, map.height - 1);
  while (target < map.height - 1) {
    let crosses = false;
    for (let c = 0; c < map.width; c++) {
      if (map.map[target * map.width + c] === map.map[(target + 1) * map.width + c]) {
        crosses = true;
        break;
      }
    }
    if (!crosses) break;
    target++;
  }
  return target;
}

export interface BoqRecalcResult {
  ok: boolean;
  runningTotal: number;
  updatedCells: number;
  message: string;
}

/**
 * TableMap-safe in-place BOQ recalculation.
 * Handles rowspan/colspan accurately and mutates only Amount / Total cells
 * without replacing the whole table or jumping the cursor.
 */
export function recalculateBoqTableInPlace(
  editor: Editor,
  options: { formatAmount?: (n: number) => string; currencySymbol?: string } = {}
): BoqRecalcResult {
  const { state, view } = editor;
  const found = findTable(state.selection.$from);
  if (!found) {
    return { ok: false, runningTotal: 0, updatedCells: 0, message: 'Place cursor inside a table first.' };
  }

  const tableNode = found.node;
  const tableStart = found.pos + 1;
  const roles: TableColumnRoles = tableNode.attrs?.columnRoles || {};

  if (
    typeof roles.qtyCol !== 'number' ||
    typeof roles.rateCol !== 'number' ||
    typeof roles.amountCol !== 'number'
  ) {
    return {
      ok: false,
      runningTotal: 0,
      updatedCells: 0,
      message: 'Configure Qty, Rate & Amount columns first via "Row Math".',
    };
  }

  const formatAmt = options.formatAmount || formatInrNumber;
  const symbol = options.currencySymbol || '₹';
  const map = TableMap.get(tableNode);
  const tr = state.tr;

  let runningTotal = 0;
  let updatedCells = 0;
  const processedAmountRelPositions = new Set<number>();

  for (let r = 0; r < map.height; r++) {
    const role = getRowRole(tableNode, r);
    if (role === 'section_header' || role === 'total_row') continue;
    if (isRowAllHeaders(tableNode, r)) continue;

    if (roles.qtyCol >= map.width || roles.rateCol >= map.width || roles.amountCol >= map.width) {
      continue;
    }

    const qtyRel = map.map[r * map.width + roles.qtyCol];
    const rateRel = map.map[r * map.width + roles.rateCol];
    const amtRel = map.map[r * map.width + roles.amountCol];
    if (typeof qtyRel !== 'number' || typeof rateRel !== 'number' || typeof amtRel !== 'number') continue;
    if (processedAmountRelPositions.has(amtRel)) continue;

    const qtyNode = tableNode.nodeAt(qtyRel);
    const rateNode = tableNode.nodeAt(rateRel);
    const qty = parseNumericCell(qtyNode?.textContent.trim() || '');
    const rate = parseNumericCell(rateNode?.textContent.trim() || '');
    if (qty === null || rate === null) continue;

    let disc = 0;
    if (typeof roles.discCol === 'number' && roles.discCol >= 0 && roles.discCol < map.width) {
      const discRel = map.map[r * map.width + roles.discCol];
      const discNode = typeof discRel === 'number' ? tableNode.nodeAt(discRel) : null;
      disc = parseNumericCell(discNode?.textContent.trim() || '') || 0;
    }

    const amt = roundQuotationMoney(qty * rate * (1 - disc / 100));
    runningTotal = roundQuotationMoney(runningTotal + amt);
    processedAmountRelPositions.add(amtRel);

    const changed = writeCellValue(tr, state.schema, tableStart + amtRel, formatAmt(amt), {
      align: 'right',
    });
    if (changed) updatedCells++;
  }

  // Update any existing total_row in the same table
  for (let r = 0; r < map.height; r++) {
    if (getRowRole(tableNode, r) !== 'total_row') continue;
    if (roles.amountCol >= map.width) continue;
    const totalRel = map.map[r * map.width + roles.amountCol];
    if (typeof totalRel !== 'number') continue;
    const changed = writeCellValue(tr, state.schema, tableStart + totalRel, formatAmt(runningTotal), {
      bold: true,
      align: 'right',
      cellRole: 'total_row',
      background: '#f8fafc',
    });
    if (changed) updatedCells++;
  }

  if (tr.docChanged) {
    view.dispatch(tr);
  }

  return {
    ok: true,
    runningTotal,
    updatedCells,
    message: `Table subtotal: ${symbol} ${formatAmt(runningTotal)}`,
  };
}

export interface AutoSumResult {
  ok: boolean;
  message: string;
  columnsSummed: number;
  rowsIncluded: number;
  totalSum: number;
  columnTotals: Array<{ col: number; sum: number; count: number }>;
}

/**
 * Excel-like AutoSum for selected table rows/cells or current cursor position.
 * - Multi-cell selection: sums numeric values per column and writes into an empty/total bottom row
 *   or inserts/updates a Total Row right below the selection.
 * - Empty cell cursor (Alt+= style): scans upward to the previous header/section/total boundary
 *   and writes the sum directly into the active cell.
 * - Data cell cursor: sums the contiguous vertical numeric block and writes/inserts a Total Row below it.
 */
export function runTableAutoSum(
  editor: Editor,
  options: { formatAmount?: (n: number) => string; currencySymbol?: string } = {}
): AutoSumResult {
  const { state, view } = editor;
  const found = findTable(state.selection.$from);
  if (!found) {
    return {
      ok: false,
      message: 'Select table rows or place cursor inside a table cell to AutoSum.',
      columnsSummed: 0,
      rowsIncluded: 0,
      totalSum: 0,
      columnTotals: [],
    };
  }

  const formatAmt = options.formatAmount || formatInrNumber;
  const symbol = options.currencySymbol || '₹';
  const tableNode = found.node;
  const tableStart = found.pos + 1;
  const map = TableMap.get(tableNode);
  const sel = state.selection;
  const roles: TableColumnRoles = tableNode.attrs?.columnRoles || {};
  const headers = getTableColumnHeaders(tableNode);

  const shouldSkipColOnFullRowSelect = (col: number): boolean => {
    const label = (headers[col]?.label || '').toLowerCase();
    if (col === 0 && /s\.?\s*no|sr\.?\s*no|sl\.?\s*no|#/.test(label)) return true;
    if (tableNode.attrs?.tableMode === 'boq') {
      if (col === roles.descCol || col === roles.rateCol || col === roles.discCol) return true;
    }
    return false;
  };

  let targetCols: number[] = [];
  let sumStartRow = 0;
  let sumEndRow = -1; // inclusive
  let writeRowIdx: number | null = null;
  let insertAfterRowIdx: number | null = null;

  if (isCellSelectionLike(sel)) {
    const anchorRel = sel.$anchorCell.pos - tableStart;
    const headRel = sel.$headCell.pos - tableStart;
    const rect = map.rectBetween(anchorRel, headRel);
    const isFullRowSelection = rect.left === 0 && rect.right === map.width && map.width > 1;

    for (let c = rect.left; c < rect.right; c++) {
      if (isFullRowSelection && shouldSkipColOnFullRowSelect(c)) continue;
      targetCols.push(c);
    }
    if (targetCols.length === 0) {
      for (let c = rect.left; c < rect.right; c++) targetCols.push(c);
    }

    const lastSelRow = rect.bottom - 1;
    const lastRowIsTarget =
      rect.bottom - rect.top >= 2 &&
      (getRowRole(tableNode, lastSelRow) === 'total_row' ||
        targetCols.every((c) => {
          const rel = map.map[lastSelRow * map.width + c];
          const cell = typeof rel === 'number' ? tableNode.nodeAt(rel) : null;
          return !cell || cell.textContent.trim() === '';
        }));

    sumStartRow = rect.top;
    if (lastRowIsTarget) {
      sumEndRow = lastSelRow - 1;
      writeRowIdx = lastSelRow;
    } else {
      sumEndRow = lastSelRow;
      const belowRow = lastSelRow + 1;
      if (belowRow < map.height && getRowRole(tableNode, belowRow) === 'total_row') {
        writeRowIdx = belowRow;
      } else {
        insertAfterRowIdx = findSafeInsertRowIndex(map, lastSelRow);
      }
    }
  } else {
    const enclosing = findEnclosingCell(sel.$from);
    if (!enclosing) {
      return {
        ok: false,
        message: 'Could not locate active table cell.',
        columnsSummed: 0,
        rowsIncluded: 0,
        totalSum: 0,
        columnTotals: [],
      };
    }

    const cellRect = map.findCell(enclosing.pos - tableStart);
    const col = cellRect.left;
    const curRow = cellRect.top;
    targetCols = [col];

    const curText = enclosing.node.textContent.trim();
    const curIsTarget = curText === '' || getRowRole(tableNode, curRow) === 'total_row';

    if (curIsTarget) {
      // Classic Excel Alt+= behavior: scan upward until header / section_header / total_row
      let top = curRow - 1;
      while (top >= 0) {
        if (
          isRowAllHeaders(tableNode, top) ||
          getRowRole(tableNode, top) === 'section_header' ||
          getRowRole(tableNode, top) === 'total_row'
        ) {
          break;
        }
        top--;
      }
      sumStartRow = top + 1;
      sumEndRow = curRow - 1;
      writeRowIdx = curRow;
    } else {
      // Scan contiguous section around current row and place sum in a Total Row below
      let top = curRow;
      while (top > 0) {
        const prev = top - 1;
        if (
          isRowAllHeaders(tableNode, prev) ||
          getRowRole(tableNode, prev) === 'section_header' ||
          getRowRole(tableNode, prev) === 'total_row'
        ) {
          break;
        }
        top--;
      }
      let bottom = curRow;
      while (bottom < map.height - 1) {
        const next = bottom + 1;
        if (
          isRowAllHeaders(tableNode, next) ||
          getRowRole(tableNode, next) === 'section_header' ||
          getRowRole(tableNode, next) === 'total_row'
        ) {
          break;
        }
        bottom++;
      }
      sumStartRow = top;
      sumEndRow = bottom;
      const belowRow = bottom + 1;
      if (belowRow < map.height && getRowRole(tableNode, belowRow) === 'total_row') {
        writeRowIdx = belowRow;
      } else {
        insertAfterRowIdx = findSafeInsertRowIndex(map, bottom);
      }
    }
  }

  if (sumEndRow < sumStartRow) {
    return {
      ok: false,
      message: 'No data rows above or inside selection to sum.',
      columnsSummed: 0,
      rowsIncluded: 0,
      totalSum: 0,
      columnTotals: [],
    };
  }

  const columnTotals: Array<{ col: number; sum: number; count: number }> = [];
  const countedRowIndices = new Set<number>();

  for (const c of targetCols) {
    const visitedRel = new Set<number>();
    let colSum = 0;
    let colCount = 0;

    for (let r = sumStartRow; r <= sumEndRow; r++) {
      if (r < 0 || r >= map.height) continue;
      const role = getRowRole(tableNode, r);
      if (role === 'section_header' || role === 'total_row') continue;
      if (isRowAllHeaders(tableNode, r)) continue;

      const rel = map.map[r * map.width + c];
      if (typeof rel !== 'number' || visitedRel.has(rel)) continue;
      visitedRel.add(rel);

      const cell = tableNode.nodeAt(rel);
      const val = parseNumericCell(cell?.textContent.trim() || '');
      if (val !== null) {
        colSum = roundQuotationMoney(colSum + val);
        colCount++;
        countedRowIndices.add(r);
      }
    }

    if (colCount > 0) {
      columnTotals.push({ col: c, sum: colSum, count: colCount });
    }
  }

  if (columnTotals.length === 0) {
    return {
      ok: false,
      message: 'No numeric values found in the selected rows/columns.',
      columnsSummed: 0,
      rowsIncluded: 0,
      totalSum: 0,
      columnTotals: [],
    };
  }

  const tr = state.tr;
  const schema = state.schema;
  const summedColSet = new Set(columnTotals.map(ct => ct.col));

  if (writeRowIdx !== null && writeRowIdx >= 0 && writeRowIdx < map.height) {
    const visitedTargetRel = new Set<number>();
    for (const ct of columnTotals) {
      const targetRel = map.map[writeRowIdx * map.width + ct.col];
      if (typeof targetRel !== 'number' || visitedTargetRel.has(targetRel)) continue;
      visitedTargetRel.add(targetRel);
      writeCellValue(tr, schema, tableStart + targetRel, formatAmt(ct.sum), {
        bold: true,
        align: 'right',
        cellRole: getRowRole(tableNode, writeRowIdx) === 'total_row' ? 'total_row' : undefined,
        background: getRowRole(tableNode, writeRowIdx) === 'total_row' ? '#f8fafc' : undefined,
      });
    }
  } else if (insertAfterRowIdx !== null) {
    let relInsertPos = 0;
    for (let r = 0; r <= insertAfterRowIdx; r++) {
      relInsertPos += tableNode.child(r).nodeSize;
    }
    const insertAbsPos = tr.mapping.map(tableStart + relInsertPos);

    const labelCol =
      typeof roles.descCol === 'number' && !summedColSet.has(roles.descCol) && roles.descCol < map.width
        ? roles.descCol
        : Array.from({ length: map.width }, (_, i) => i).find(i => !summedColSet.has(i));

    const paraType = schema.nodes.paragraph;
    const cellType = schema.nodes.tableCell;
    const rowType = schema.nodes.tableRow;
    if (!paraType || !cellType || !rowType) {
      return {
        ok: false,
        message: 'Table schema nodes unavailable',
        columnsSummed: 0,
        rowsIncluded: 0,
        totalSum: 0,
        columnTotals: [],
      };
    }

    const boldMarks = schema.marks.bold ? [schema.marks.bold.create()] : [];
    const totalCells: PmNode[] = [];

    for (let c = 0; c < map.width; c++) {
      const ct = columnTotals.find(item => item.col === c);
      if (ct) {
        const para = paraType.create(
          { textAlign: 'right' },
          [schema.text(formatAmt(ct.sum), boldMarks)]
        );
        totalCells.push(
          cellType.create(
            { colspan: 1, rowspan: 1, colwidth: null, background: '#f8fafc', cellRole: 'total_row', textAlign: 'right' },
            [para]
          )
        );
      } else if (c === labelCol) {
        const para = paraType.create(
          { textAlign: 'left' },
          [schema.text('Total', boldMarks)]
        );
        totalCells.push(
          cellType.create(
            { colspan: 1, rowspan: 1, colwidth: null, background: '#f8fafc', cellRole: 'total_row', textAlign: 'left' },
            [para]
          )
        );
      } else {
        totalCells.push(
          cellType.create(
            { colspan: 1, rowspan: 1, colwidth: null, background: '#f8fafc', cellRole: 'total_row' },
            [paraType.create()]
          )
        );
      }
    }

    const newTotalRow = rowType.create({ rowRole: 'total_row' }, totalCells);
    tr.insert(insertAbsPos, newTotalRow);
  }

  if (tr.docChanged) {
    view.dispatch(tr);
  }

  const primaryTotal = columnTotals[columnTotals.length - 1]!.sum;
  const summaryText =
    columnTotals.length === 1
      ? `AutoSum (${countedRowIndices.size} rows): ${symbol} ${formatAmt(primaryTotal)}`
      : `AutoSum applied across ${columnTotals.length} columns (${countedRowIndices.size} rows)`;

  return {
    ok: true,
    message: summaryText,
    columnsSummed: columnTotals.length,
    rowsIncluded: countedRowIndices.size,
    totalSum: primaryTotal,
    columnTotals,
  };
}

/* ============================================================================
 * 8. Search & Replace, Case Transform, Table Sort & Excel TSV Paste
 * ============================================================================ */

export interface QuotationSearchState {
  query: string;
  matchCase: boolean;
  wholeWord: boolean;
  useRegex: boolean;
  activeIndex: number;
  matches: Array<{ from: number; to: number }>;
  error: string | null;
}

export const quotationSearchPluginKey = new PluginKey<QuotationSearchState>('quotationSearchHighlight');

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildQuotationSearchRegex(
  query: string,
  opts: { matchCase: boolean; wholeWord: boolean; useRegex: boolean }
): { regex: RegExp | null; error: string | null } {
  if (!query) return { regex: null, error: null };
  try {
    const core = opts.useRegex ? query : escapeRegExp(query);
    const pattern = opts.wholeWord ? `\\b(?:${core})\\b` : core;
    const flags = opts.matchCase ? 'g' : 'gi';
    return { regex: new RegExp(pattern, flags), error: null };
  } catch (err: any) {
    return { regex: null, error: err?.message || 'Invalid regular expression' };
  }
}

function scanQuotationDocMatches(
  doc: PmNode,
  query: string,
  opts: { matchCase: boolean; wholeWord: boolean; useRegex: boolean }
): { matches: Array<{ from: number; to: number }>; error: string | null } {
  const { regex, error } = buildQuotationSearchRegex(query, opts);
  if (error || !regex) return { matches: [], error };

  const matches: Array<{ from: number; to: number }> = [];
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    let guard = 0;
    while ((m = regex.exec(node.text)) !== null && guard < 1000) {
      guard++;
      if (m[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      matches.push({ from: pos + m.index, to: pos + m.index + m[0].length });
    }
  });

  return { matches, error: null };
}

export const QuotationSearchHighlight = Extension.create({
  name: 'quotationSearchHighlight',

  addProseMirrorPlugins() {
    return [
      new Plugin<QuotationSearchState>({
        key: quotationSearchPluginKey,
        state: {
          init: (): QuotationSearchState => ({
            query: '',
            matchCase: false,
            wholeWord: false,
            useRegex: false,
            activeIndex: 0,
            matches: [],
            error: null,
          }),
          apply(tr, prev, _oldState, newState): QuotationSearchState {
            const meta = tr.getMeta(quotationSearchPluginKey) as Partial<QuotationSearchState> | undefined;
            if (!meta && !tr.docChanged) return prev;

            const query = meta?.query !== undefined ? meta.query : prev.query;
            const matchCase = meta?.matchCase !== undefined ? meta.matchCase : prev.matchCase;
            const wholeWord = meta?.wholeWord !== undefined ? meta.wholeWord : prev.wholeWord;
            const useRegex = meta?.useRegex !== undefined ? meta.useRegex : prev.useRegex;

            const { matches, error } = scanQuotationDocMatches(newState.doc, query, {
              matchCase,
              wholeWord,
              useRegex,
            });

            let activeIndex = meta?.activeIndex !== undefined ? meta.activeIndex : prev.activeIndex;
            if (matches.length === 0) activeIndex = -1;
            else activeIndex = ((activeIndex % matches.length) + matches.length) % matches.length;

            return { query, matchCase, wholeWord, useRegex, activeIndex, matches, error };
          },
        },
        props: {
          decorations(state) {
            const pluginState = quotationSearchPluginKey.getState(state);
            if (!pluginState || pluginState.matches.length === 0) return DecorationSet.empty;

            const decos = pluginState.matches.map((m, idx) =>
              Decoration.inline(m.from, m.to, {
                class: idx === pluginState.activeIndex ? 'quotation-search-active' : 'quotation-search-match',
              })
            );
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});

export function updateQuotationSearch(editor: Editor, patch: Partial<QuotationSearchState>): QuotationSearchState {
  const tr = editor.state.tr.setMeta(quotationSearchPluginKey, patch);
  editor.view.dispatch(tr);
  const next = quotationSearchPluginKey.getState(editor.state)!;

  if (next.matches.length > 0 && next.activeIndex >= 0 && patch.activeIndex !== undefined) {
    const target = next.matches[next.activeIndex]!;
    const selTr = editor.state.tr
      .setSelection(TextSelection.create(editor.state.doc, target.from, target.to))
      .scrollIntoView();
    editor.view.dispatch(selTr);
  }
  return next;
}

export function replaceActiveQuotationMatch(editor: Editor, replacement: string): QuotationSearchState {
  const cur = quotationSearchPluginKey.getState(editor.state);
  if (!cur || cur.matches.length === 0 || cur.activeIndex < 0) return cur!;
  const target = cur.matches[cur.activeIndex]!;
  const tr = editor.state.tr.insertText(replacement, target.from, target.to);
  editor.view.dispatch(tr);
  return updateQuotationSearch(editor, { activeIndex: cur.activeIndex });
}

export function replaceAllQuotationMatches(editor: Editor, replacement: string): number {
  const cur = quotationSearchPluginKey.getState(editor.state);
  if (!cur || cur.matches.length === 0) return 0;
  const count = cur.matches.length;
  const tr = editor.state.tr;
  for (let i = cur.matches.length - 1; i >= 0; i--) {
    const m = cur.matches[i]!;
    tr.insertText(replacement, m.from, m.to);
  }
  editor.view.dispatch(tr);
  return count;
}

export function transformQuotationSelectionCase(
  editor: Editor,
  mode: 'upper' | 'lower' | 'title' | 'sentence'
): boolean {
  const { from, to, empty } = editor.state.selection;
  if (empty) return false;

  const transform = (text: string) => {
    if (mode === 'upper') return text.toUpperCase();
    if (mode === 'lower') return text.toLowerCase();
    if (mode === 'title') {
      return text.toLowerCase().replace(/\b([a-z])/g, (_, ch) => ch.toUpperCase());
    }
    return text.toLowerCase().replace(/(^\s*[a-z]|[.!?]\s+[a-z])/g, s => s.toUpperCase());
  };

  const tr = editor.state.tr;
  let changed = false;
  const replacements: Array<{ from: number; to: number; text: string; marks: readonly any[] }> = [];

  editor.state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText || !node.text) return;
    const start = Math.max(from, pos);
    const end = Math.min(to, pos + node.nodeSize);
    const slice = node.text.slice(start - pos, end - pos);
    const next = transform(slice);
    if (next !== slice) {
      replacements.push({ from: start, to: end, text: next, marks: node.marks });
    }
  });

  for (let i = replacements.length - 1; i >= 0; i--) {
    const r = replacements[i]!;
    tr.replaceWith(r.from, r.to, editor.state.schema.text(r.text, r.marks));
    changed = true;
  }

  if (changed) {
    tr.setSelection(TextSelection.create(tr.doc, from, to));
    editor.view.dispatch(tr);
  }
  return changed;
}

export function sortActiveQuotationTableByColumn(editor: Editor, direction: 'asc' | 'desc'): { ok: boolean; message: string } {
  const found = findTable(editor.state.selection.$from);
  if (!found) return { ok: false, message: 'Place cursor inside a table column to sort.' };

  const tableNode = found.node;
  const tableStart = found.pos + 1;
  const map = TableMap.get(tableNode);
  const enclosing = findEnclosingCell(editor.state.selection.$from);
  if (!enclosing) return { ok: false, message: 'Could not locate active column.' };

  const colIdx = map.findCell(enclosing.pos - tableStart).left;

  const headerRows: PmNode[] = [];
  const dataRows: PmNode[] = [];
  const footerRows: PmNode[] = [];

  for (let r = 0; r < tableNode.childCount; r++) {
    const row = tableNode.child(r);
    if (row.attrs?.rowRole === 'section_header') {
      return { ok: false, message: 'Sorting is disabled on tables with Section Header rows.' };
    }
    for (let c = 0; c < row.childCount; c++) {
      const cell = row.child(c);
      if (Number(cell.attrs?.rowspan || 1) > 1 || Number(cell.attrs?.colspan || 1) > 1) {
        return { ok: false, message: 'Cannot sort tables with merged cells.' };
      }
    }
    const isHeader =
      row.childCount > 0 &&
      Array.from({ length: row.childCount }, (_, i) => row.child(i)).every(c => c.type.name === 'tableHeader');
    if (r === 0 && isHeader) {
      headerRows.push(row);
    } else if (row.attrs?.rowRole === 'total_row') {
      footerRows.push(row);
    } else {
      dataRows.push(row);
    }
  }

  if (dataRows.length < 2) {
    return { ok: false, message: 'Need at least 2 data rows to sort.' };
  }

  const factor = direction === 'asc' ? 1 : -1;
  const sorted = [...dataRows].sort((a, b) => {
    const aText = (a.childCount > colIdx ? a.child(colIdx).textContent : '').trim();
    const bText = (b.childCount > colIdx ? b.child(colIdx).textContent : '').trim();
    const aNum = parseNumericCell(aText);
    const bNum = parseNumericCell(bText);
    if (aNum !== null && bNum !== null) return (aNum - bNum) * factor;
    return aText.localeCompare(bText, undefined, { numeric: true, sensitivity: 'base' }) * factor;
  });

  const rebuilt = tableNode.type.create(tableNode.attrs, [...headerRows, ...sorted, ...footerRows]);
  const tr = editor.state.tr.replaceWith(found.pos, found.pos + tableNode.nodeSize, rebuilt);
  editor.view.dispatch(tr);

  return { ok: true, message: `Sorted column ${colIdx + 1} (${direction === 'asc' ? 'A→Z / 0→9' : 'Z→A / 9→0'})` };
}

/**
 * Converts pasted tab-separated (Excel / Google Sheets) text into an editable Tiptap table node.
 */
export function buildQuotationTableFromTabularText(rawText: string): Record<string, any> | null {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(l => l.trimEnd())
    .filter(l => l.trim().length > 0);
  if (lines.length < 2) return null;

  const hasTabs = lines.every(l => l.includes('\t'));
  if (!hasTabs) return null;

  const matrix = lines.map(l => l.split('\t').map(cell => cell.trim()));
  const colCount = Math.max(...matrix.map(r => r.length));
  if (colCount < 2 || colCount > 15) return null;

  const rows = matrix.map((cells, rIdx) => ({
    type: 'tableRow',
    content: Array.from({ length: colCount }, (_, cIdx) => ({
      type: rIdx === 0 ? 'tableHeader' : 'tableCell',
      attrs: { colspan: 1, rowspan: 1, colwidth: null },
      content: [
        {
          type: 'paragraph',
          content: cells[cIdx] ? [{ type: 'text', text: cells[cIdx] }] : [],
        },
      ],
    })),
  }));

  return { type: 'table', attrs: { tableMode: 'plain', showTotalRow: false }, content: rows };
}