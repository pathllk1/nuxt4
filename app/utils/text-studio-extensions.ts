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
  STUDIO_CELL_BG_COLORS,
  STUDIO_FONTS,
  STUDIO_FONT_SIZES,
  STUDIO_HIGHLIGHT_COLORS,
  STUDIO_LINE_HEIGHTS,
  STUDIO_TEXT_COLORS,
} from './text-studio-catalog';

/* ============================================================================
 * 1. Allowlist Resolvers (Strict CSP-Safe: Zero inline style="" attributes)
 * ============================================================================ */

export type StudioAlign = 'left' | 'center' | 'right' | 'justify';
export type StudioLineHeight = (typeof STUDIO_LINE_HEIGHTS)[number]['key'];
export type StudioCalloutTone = 'info' | 'warning' | 'success' | 'danger';
export type StudioImageWidth = '25' | '50' | '75' | '100';
export type StudioImageAlign = 'left' | 'center' | 'right';
export type StudioImageFrame = 'none' | 'border' | 'shadow';

const ALLOWED_ALIGNS = new Set<StudioAlign>(['left', 'center', 'right', 'justify']);
const ALLOWED_LINE_HEIGHTS = new Set<string>(STUDIO_LINE_HEIGHTS.map(l => l.key));
const ALLOWED_FONTS = new Set<string>(STUDIO_FONTS.map(f => f.key));
const ALLOWED_SIZES = new Set<string>(STUDIO_FONT_SIZES.map(s => s.key));
const ALLOWED_CALLOUTS = new Set<StudioCalloutTone>(['info', 'warning', 'success', 'danger']);
const ALLOWED_IMG_WIDTHS = new Set<StudioImageWidth>(['25', '50', '75', '100']);
const ALLOWED_IMG_ALIGNS = new Set<StudioImageAlign>(['left', 'center', 'right']);
const ALLOWED_IMG_FRAMES = new Set<StudioImageFrame>(['none', 'border', 'shadow']);

function normalizeHex(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return null;
}

export function resolveStudioTextColorKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  const byKey = STUDIO_TEXT_COLORS.find(c => c.key === s);
  if (byKey) return byKey.hex ? byKey.key : null;
  const hex = normalizeHex(s);
  if (!hex) return null;
  const byHex = STUDIO_TEXT_COLORS.find(c => c.hex?.toLowerCase() === hex);
  return byHex ? byHex.key : null;
}

export function resolveStudioHighlightKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  const byKey = STUDIO_HIGHLIGHT_COLORS.find(c => c.key === s);
  if (byKey) return byKey.hex ? byKey.key : null;
  const hex = normalizeHex(s);
  if (!hex) return null;
  const byHex = STUDIO_HIGHLIGHT_COLORS.find(c => c.hex?.toLowerCase() === hex);
  return byHex ? byHex.key : null;
}

export function resolveStudioCellBgKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  const byKey = STUDIO_CELL_BG_COLORS.find(c => c.key === s);
  if (byKey) return byKey.hex ? byKey.key : null;
  const hex = normalizeHex(s);
  if (!hex) return null;
  const byHex = STUDIO_CELL_BG_COLORS.find(c => c.hex?.toLowerCase() === hex);
  return byHex ? byHex.key : null;
}

export function resolveStudioFontKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  if (s === 'sans') return null;
  return ALLOWED_FONTS.has(s) ? s : null;
}

export function resolveStudioFontSizeKey(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const s = String(raw).trim().toLowerCase().replace(/px$/, '');
  return ALLOWED_SIZES.has(s) ? s : null;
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
 * 2. Tiptap Command Type Augmentations
 * ============================================================================ */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    studioTextStyle: {
      setStudioFontFamily: (key: string | null) => ReturnType;
      setStudioFontSize: (key: string | null) => ReturnType;
      setStudioTextColor: (key: string | null) => ReturnType;
      setStudioHighlight: (key: string | null) => ReturnType;
      pruneEmptyStudioTextStyle: () => ReturnType;
    };
    studioBlockAttrs: {
      setStudioAlign: (align: StudioAlign) => ReturnType;
      setStudioLineHeight: (lh: StudioLineHeight | null) => ReturnType;
      adjustStudioIndent: (delta: 1 | -1) => ReturnType;
      resetStudioBlockAttrs: () => ReturnType;
    };
    studioCallout: {
      insertStudioCallout: (tone?: StudioCalloutTone) => ReturnType;
      setStudioCalloutTone: (tone: StudioCalloutTone) => ReturnType;
    };
    studioColumns: {
      insertStudioColumns: (count?: 2 | 3) => ReturnType;
    };
    studioTable: {
      setStudioCellBg: (key: string | null) => ReturnType;
      setStudioCellTextColor: (key: string | null) => ReturnType;
    };
  }
}

/* ============================================================================
 * 3. Inline TextStyle Mark (Font, Size, Text Color, Highlight)
 * ============================================================================ */

export const StudioTextStyle = Mark.create({
  name: 'studioTextStyle',

  addAttributes() {
    return {
      fontFamily: {
        default: null,
        parseHTML: (el: HTMLElement) => resolveStudioFontKey(el.getAttribute('data-font-family')),
        renderHTML: (attrs: Record<string, any>) => {
          const key = resolveStudioFontKey(attrs.fontFamily);
          return key ? { 'data-font-family': key } : {};
        },
      },
      fontSize: {
        default: null,
        parseHTML: (el: HTMLElement) => resolveStudioFontSizeKey(el.getAttribute('data-font-size')),
        renderHTML: (attrs: Record<string, any>) => {
          const key = resolveStudioFontSizeKey(attrs.fontSize);
          return key ? { 'data-font-size': key } : {};
        },
      },
      color: {
        default: null,
        parseHTML: (el: HTMLElement) => resolveStudioTextColorKey(el.getAttribute('data-text-color')),
        renderHTML: (attrs: Record<string, any>) => {
          const key = resolveStudioTextColorKey(attrs.color);
          return key ? { 'data-text-color': key } : {};
        },
      },
      highlight: {
        default: null,
        parseHTML: (el: HTMLElement) => resolveStudioHighlightKey(el.getAttribute('data-highlight')),
        renderHTML: (attrs: Record<string, any>) => {
          const key = resolveStudioHighlightKey(attrs.highlight);
          return key ? { 'data-highlight': key } : {};
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span',
        getAttrs: (el) => {
          if (typeof el === 'string') return false;
          const h = el as HTMLElement;
          const ok =
            Boolean(resolveStudioFontKey(h.getAttribute('data-font-family'))) ||
            Boolean(resolveStudioFontSizeKey(h.getAttribute('data-font-size'))) ||
            Boolean(resolveStudioTextColorKey(h.getAttribute('data-text-color'))) ||
            Boolean(resolveStudioHighlightKey(h.getAttribute('data-highlight')));
          return ok ? {} : false;
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setStudioFontFamily:
        (key: string | null) =>
        ({ chain }) =>
          chain().setMark(this.name, { fontFamily: resolveStudioFontKey(key) }).pruneEmptyStudioTextStyle().run(),
      setStudioFontSize:
        (key: string | null) =>
        ({ chain }) =>
          chain().setMark(this.name, { fontSize: resolveStudioFontSizeKey(key) }).pruneEmptyStudioTextStyle().run(),
      setStudioTextColor:
        (key: string | null) =>
        ({ chain }) =>
          chain().setMark(this.name, { color: resolveStudioTextColorKey(key) }).pruneEmptyStudioTextStyle().run(),
      setStudioHighlight:
        (key: string | null) =>
        ({ chain }) =>
          chain().setMark(this.name, { highlight: resolveStudioHighlightKey(key) }).pruneEmptyStudioTextStyle().run(),
      pruneEmptyStudioTextStyle:
        () =>
        ({ state, tr, dispatch }) => {
          const markType = state.schema.marks[this.name];
          if (!markType) return false;
          const isEmpty = (attrs: Record<string, any>) =>
            !attrs.fontFamily && !attrs.fontSize && !attrs.color && !attrs.highlight;

          let changed = false;
          const { from, to, empty } = state.selection;
          if (empty) {
            const stored = tr.storedMarks || state.selection.$from.marks();
            const m = stored.find(x => x.type === markType);
            if (m && isEmpty(m.attrs)) {
              tr.removeStoredMark(markType);
              changed = true;
            }
          } else {
            state.doc.nodesBetween(from, to, (node, pos) => {
              if (!node.isText) return;
              const m = node.marks.find(x => x.type === markType);
              if (m && isEmpty(m.attrs)) {
                tr.removeMark(Math.max(from, pos), Math.min(to, pos + node.nodeSize), markType);
                changed = true;
              }
            });
          }
          if (changed && dispatch) dispatch(tr);
          return true;
        },
    };
  },
});

/* ============================================================================
 * 4. Multi-Block Attributes Extension (Align, Line Height, Indent)
 * ============================================================================ */

export const StudioBlockAttrs = Extension.create({
  name: 'studioBlockAttrs',

  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading', 'blockquote', 'tableCell', 'tableHeader'],
        attributes: {
          textAlign: {
            default: null,
            parseHTML: (el: HTMLElement) => {
              const v = (el.getAttribute('data-align') || el.style.textAlign || '').trim().toLowerCase() as StudioAlign;
              return ALLOWED_ALIGNS.has(v) && v !== 'left' ? v : null;
            },
            renderHTML: (attrs: Record<string, any>) => {
              const v = String(attrs.textAlign || '').toLowerCase() as StudioAlign;
              return ALLOWED_ALIGNS.has(v) && v !== 'left' ? { 'data-align': v } : {};
            },
          },
          lineHeight: {
            default: null,
            parseHTML: (el: HTMLElement) => {
              const v = (el.getAttribute('data-lh') || '').trim().toLowerCase();
              return ALLOWED_LINE_HEIGHTS.has(v) && v !== 'normal' ? v : null;
            },
            renderHTML: (attrs: Record<string, any>) => {
              const v = String(attrs.lineHeight || '').toLowerCase();
              return ALLOWED_LINE_HEIGHTS.has(v) && v !== 'normal' ? { 'data-lh': v } : {};
            },
          },
          indent: {
            default: 0,
            parseHTML: (el: HTMLElement) => {
              const n = Number(el.getAttribute('data-indent') || 0);
              return Number.isInteger(n) && n >= 1 && n <= 4 ? n : 0;
            },
            renderHTML: (attrs: Record<string, any>) => {
              const n = Number(attrs.indent || 0);
              return n >= 1 && n <= 4 ? { 'data-indent': String(n) } : {};
            },
          },
        },
      },
    ];
  },

  addCommands() {
    const updateBlocks =
      (updater: (node: PmNode) => Record<string, any> | null) =>
      ({ state, tr, dispatch }: any) => {
        const sel = state.selection;
        let changed = false;

        if (isCellSelectionLike(sel)) {
          sel.forEachCell((cell: PmNode, pos: number) => {
            const next = updater(cell);
            if (next) {
              tr.setNodeMarkup(tr.mapping.map(pos), undefined, { ...cell.attrs, ...next });
              changed = true;
            }
            cell.descendants((child, rel) => {
              if (child.type.name === 'paragraph' || child.type.name === 'heading') {
                const childNext = updater(child);
                if (childNext) {
                  tr.setNodeMarkup(tr.mapping.map(pos + 1 + rel), undefined, { ...child.attrs, ...childNext });
                  changed = true;
                }
              }
            });
          });
        } else {
          const { from, to } = sel;
          state.doc.nodesBetween(from, to, (node: PmNode, pos: number) => {
            if (node.type.name === 'paragraph' || node.type.name === 'heading' || node.type.name === 'blockquote') {
              const next = updater(node);
              if (next) {
                tr.setNodeMarkup(tr.mapping.map(pos), undefined, { ...node.attrs, ...next });
                changed = true;
              }
            }
          });
          const cell = findEnclosingCell(sel.$from);
          if (cell) {
            const next = updater(cell.node);
            if (next) {
              tr.setNodeMarkup(tr.mapping.map(cell.pos), undefined, { ...cell.node.attrs, ...next });
              changed = true;
            }
          }
        }

        if (changed && dispatch) dispatch(tr);
        return changed;
      };

    return {
      setStudioAlign: (align: StudioAlign) =>
        updateBlocks(() => ({ textAlign: align === 'left' ? null : align })),
      setStudioLineHeight: (lh: StudioLineHeight | null) =>
        updateBlocks(() => ({ lineHeight: !lh || lh === 'normal' ? null : lh })),
      adjustStudioIndent: (delta: 1 | -1) =>
        updateBlocks((node) => {
          if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') return null;
          const next = Math.max(0, Math.min(4, Number(node.attrs.indent || 0) + delta));
          return { indent: next };
        }),
      resetStudioBlockAttrs: () =>
        updateBlocks(() => ({ textAlign: null, lineHeight: null, indent: 0 })),
    };
  },
});

/* ============================================================================
 * 5. Structural Nodes (Callout, 2/3-Column Grid, Page Break, Resizable Image)
 * ============================================================================ */

export const StudioCallout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      tone: {
        default: 'info',
        parseHTML: (el: HTMLElement) => {
          const t = (el.getAttribute('data-callout') || 'info').toLowerCase() as StudioCalloutTone;
          return ALLOWED_CALLOUTS.has(t) ? t : 'info';
        },
        renderHTML: (attrs: Record<string, any>) => ({
          'data-callout': ALLOWED_CALLOUTS.has(attrs.tone) ? attrs.tone : 'info',
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-callout]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      insertStudioCallout:
        (tone: StudioCalloutTone = 'info') =>
        ({ chain }) => {
          const labels: Record<StudioCalloutTone, string> = {
            info: 'ℹ️ Note: ',
            warning: '⚠️ Warning: ',
            success: '✅ Approved: ',
            danger: '🚨 Critical: ',
          };
          return chain()
            .focus()
            .insertContent([
              {
                type: this.name,
                attrs: { tone },
                content: [
                  {
                    type: 'paragraph',
                    content: [
                      { type: 'text', text: labels[tone], marks: [{ type: 'bold' }] },
                      { type: 'text', text: 'Write key details here...' },
                    ],
                  },
                ],
              },
              { type: 'paragraph' },
            ])
            .run();
        },
      setStudioCalloutTone:
        (tone: StudioCalloutTone) =>
        ({ commands }) =>
          commands.updateAttributes(this.name, { tone }),
    };
  },
});

export const StudioColumn = Node.create({
  name: 'studioColumn',
  content: 'block+',
  isolating: true,

  parseHTML() {
    return [{ tag: 'div[data-column]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-column': 'true' }), 0];
  },
});

export const StudioColumns = Node.create({
  name: 'studioColumns',
  group: 'block',
  content: 'studioColumn{2,3}',
  isolating: true,

  addAttributes() {
    return {
      cols: {
        default: 2,
        parseHTML: (el: HTMLElement) => (Number(el.getAttribute('data-columns')) === 3 ? 3 : 2),
        renderHTML: (attrs: Record<string, any>) => ({ 'data-columns': String(attrs.cols === 3 ? 3 : 2) }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-columns]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      insertStudioColumns:
        (count: 2 | 3 = 2) =>
        ({ chain }) => {
          const columns = Array.from({ length: count }, (_, idx) => ({
            type: 'studioColumn',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: `Column ${idx + 1} content...` }],
              },
            ],
          }));
          return chain()
            .focus()
            .insertContent([
              { type: this.name, attrs: { cols: count }, content: columns },
              { type: 'paragraph' },
            ])
            .run();
        },
    };
  },
});

export const StudioPageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: 'div[data-page-break]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-page-break': 'true', class: 'studio-page-break' }),
      ['span', {}, 'Page Break'],
    ];
  },
});

export const StudioImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      widthPct: {
        default: '100',
        parseHTML: (el: HTMLElement) => {
          const v = (el.getAttribute('data-img-width') || '100') as StudioImageWidth;
          return ALLOWED_IMG_WIDTHS.has(v) ? v : '100';
        },
        renderHTML: (attrs: Record<string, any>) => ({
          'data-img-width': ALLOWED_IMG_WIDTHS.has(attrs.widthPct) ? attrs.widthPct : '100',
        }),
      },
      align: {
        default: 'left',
        parseHTML: (el: HTMLElement) => {
          const v = (el.getAttribute('data-img-align') || 'left') as StudioImageAlign;
          return ALLOWED_IMG_ALIGNS.has(v) ? v : 'left';
        },
        renderHTML: (attrs: Record<string, any>) => ({
          'data-img-align': ALLOWED_IMG_ALIGNS.has(attrs.align) ? attrs.align : 'left',
        }),
      },
      frame: {
        default: 'border',
        parseHTML: (el: HTMLElement) => {
          const v = (el.getAttribute('data-img-frame') || 'border') as StudioImageFrame;
          return ALLOWED_IMG_FRAMES.has(v) ? v : 'border';
        },
        renderHTML: (attrs: Record<string, any>) => ({
          'data-img-frame': ALLOWED_IMG_FRAMES.has(attrs.frame) ? attrs.frame : 'border',
        }),
      },
    };
  },
});

/* ============================================================================
 * 6. Enterprise Tables (Resizable, CSP-Safe Colors, Tab Auto-Row, Sort, AutoSum)
 * ============================================================================ */

class StudioTableView extends TableView {
  constructor(node: PmNode, cellMinWidth: number) {
    super(node, cellMinWidth);
    this.table.classList.add('studio-table');
  }
}

export const StudioTable = Node.create({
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

  parseHTML() {
    return [{ tag: 'table' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['table', mergeAttributes(HTMLAttributes, { class: 'studio-table' }), ['tbody', 0]];
  },

  addNodeView() {
    return ({ node }) => new StudioTableView(node, 60);
  },

  addCommands() {
    return {
      setStudioCellBg:
        (key: string | null) =>
        ({ state, tr, dispatch }) => {
          const resolved = resolveStudioCellBgKey(key);
          const sel = state.selection;
          let changed = false;

          if (isCellSelectionLike(sel)) {
            sel.forEachCell((cell: PmNode, pos: number) => {
              tr.setNodeMarkup(tr.mapping.map(pos), undefined, { ...cell.attrs, background: resolved });
              changed = true;
            });
          } else {
            const cell = findEnclosingCell(sel.$from);
            if (cell) {
              tr.setNodeMarkup(tr.mapping.map(cell.pos), undefined, { ...cell.node.attrs, background: resolved });
              changed = true;
            }
          }
          if (changed && dispatch) dispatch(tr);
          return changed;
        },

      setStudioCellTextColor:
        (key: string | null) =>
        ({ state, tr, dispatch }) => {
          const resolved = resolveStudioTextColorKey(key);
          const sel = state.selection;
          let changed = false;

          if (isCellSelectionLike(sel)) {
            sel.forEachCell((cell: PmNode, pos: number) => {
              tr.setNodeMarkup(tr.mapping.map(pos), undefined, { ...cell.attrs, textColor: resolved });
              changed = true;
            });
          } else {
            const cell = findEnclosingCell(sel.$from);
            if (cell) {
              tr.setNodeMarkup(tr.mapping.map(cell.pos), undefined, { ...cell.node.attrs, textColor: resolved });
              changed = true;
            }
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
    return [columnResizing({ handleWidth: 5, cellMinWidth: 48 }), tableEditing()];
  },
});

export const StudioTableRow = Node.create({
  name: 'tableRow',
  content: '(tableCell | tableHeader)+',

  addAttributes() {
    return {
      rowRole: {
        default: 'normal',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-row-role') || 'normal',
        renderHTML: (attrs: Record<string, any>) =>
          attrs.rowRole && attrs.rowRole !== 'normal' ? { 'data-row-role': attrs.rowRole } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'tr' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['tr', mergeAttributes(HTMLAttributes), 0];
  },
});

function createStudioCellAttrs() {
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
        return raw ? raw.split(',').map(v => Number(v) || 0) : null;
      },
      renderHTML: (attrs: Record<string, any>) =>
        Array.isArray(attrs.colwidth) && attrs.colwidth.length > 0
          ? { 'data-colwidth': attrs.colwidth.join(',') }
          : {},
    },
    background: {
      default: null,
      parseHTML: (el: HTMLElement) => resolveStudioCellBgKey(el.getAttribute('data-cell-bg')),
      renderHTML: (attrs: Record<string, any>) => {
        const key = resolveStudioCellBgKey(attrs.background);
        return key ? { 'data-cell-bg': key } : {};
      },
    },
    textColor: {
      default: null,
      parseHTML: (el: HTMLElement) => resolveStudioTextColorKey(el.getAttribute('data-cell-text-color')),
      renderHTML: (attrs: Record<string, any>) => {
        const key = resolveStudioTextColorKey(attrs.textColor);
        return key ? { 'data-cell-text-color': key } : {};
      },
    },
  };
}

export const StudioTableHeader = Node.create({
  name: 'tableHeader',
  content: 'block+',
  isolating: true,
  addAttributes: createStudioCellAttrs,
  parseHTML: () => [{ tag: 'th' }],
  renderHTML: ({ HTMLAttributes }) => ['th', mergeAttributes(HTMLAttributes), 0],
});

export const StudioTableCell = Node.create({
  name: 'tableCell',
  content: 'block+',
  isolating: true,
  addAttributes: createStudioCellAttrs,
  parseHTML: () => [{ tag: 'td' }],
  renderHTML: ({ HTMLAttributes }) => ['td', mergeAttributes(HTMLAttributes), 0],
});

/* ============================================================================
 * 7. Live Inline Search & Replace Highlight Plugin (Case, Whole Word, Regex)
 * ============================================================================ */

export interface StudioSearchState {
  query: string;
  matchCase: boolean;
  wholeWord: boolean;
  useRegex: boolean;
  activeIndex: number;
  matches: Array<{ from: number; to: number }>;
  error: string | null;
}

export const studioSearchPluginKey = new PluginKey<StudioSearchState>('studioSearchHighlight');

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildSearchRegex(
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

function scanDocMatches(
  doc: PmNode,
  query: string,
  opts: { matchCase: boolean; wholeWord: boolean; useRegex: boolean }
): { matches: Array<{ from: number; to: number }>; error: string | null } {
  const { regex, error } = buildSearchRegex(query, opts);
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

export const StudioSearchHighlight = Extension.create({
  name: 'studioSearchHighlight',

  addProseMirrorPlugins() {
    return [
      new Plugin<StudioSearchState>({
        key: studioSearchPluginKey,
        state: {
          init: (): StudioSearchState => ({
            query: '',
            matchCase: false,
            wholeWord: false,
            useRegex: false,
            activeIndex: 0,
            matches: [],
            error: null,
          }),
          apply(tr, prev, _oldState, newState): StudioSearchState {
            const meta = tr.getMeta(studioSearchPluginKey) as Partial<StudioSearchState> | undefined;
            if (!meta && !tr.docChanged) return prev;

            const query = meta?.query !== undefined ? meta.query : prev.query;
            const matchCase = meta?.matchCase !== undefined ? meta.matchCase : prev.matchCase;
            const wholeWord = meta?.wholeWord !== undefined ? meta.wholeWord : prev.wholeWord;
            const useRegex = meta?.useRegex !== undefined ? meta.useRegex : prev.useRegex;

            const { matches, error } = scanDocMatches(newState.doc, query, {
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
            const pluginState = studioSearchPluginKey.getState(state);
            if (!pluginState || pluginState.matches.length === 0) return DecorationSet.empty;

            const decos = pluginState.matches.map((m, idx) =>
              Decoration.inline(m.from, m.to, {
                class: idx === pluginState.activeIndex ? 'studio-search-active' : 'studio-search-match',
              })
            );
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});

export function updateStudioSearch(editor: Editor, patch: Partial<StudioSearchState>): StudioSearchState {
  const tr = editor.state.tr.setMeta(studioSearchPluginKey, patch);
  editor.view.dispatch(tr);
  const next = studioSearchPluginKey.getState(editor.state)!;

  if (next.matches.length > 0 && next.activeIndex >= 0 && patch.activeIndex !== undefined) {
    const target = next.matches[next.activeIndex]!;
    const selTr = editor.state.tr
      .setSelection(TextSelection.create(editor.state.doc, target.from, target.to))
      .scrollIntoView();
    editor.view.dispatch(selTr);
  }
  return next;
}

export function replaceActiveStudioMatch(editor: Editor, replacement: string): StudioSearchState {
  const cur = studioSearchPluginKey.getState(editor.state);
  if (!cur || cur.matches.length === 0 || cur.activeIndex < 0) return cur!;
  const target = cur.matches[cur.activeIndex]!;
  const tr = editor.state.tr.insertText(replacement, target.from, target.to);
  editor.view.dispatch(tr);
  return updateStudioSearch(editor, { activeIndex: cur.activeIndex });
}

export function replaceAllStudioMatches(editor: Editor, replacement: string): number {
  const cur = studioSearchPluginKey.getState(editor.state);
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

/* ============================================================================
 * 8. Dynamic Power Utilities: Case Transform, Table Sort, AutoSum, TSV Paste
 * ============================================================================ */

export function transformSelectionCase(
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

function parseNumeric(raw: string): number | null {
  const cleaned = raw.replace(/[₹$€£,\s%]/g, '').trim();
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function sortActiveTableByColumn(editor: Editor, direction: 'asc' | 'desc'): { ok: boolean; message: string } {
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
    const aNum = parseNumeric(aText);
    const bNum = parseNumeric(bText);
    if (aNum !== null && bNum !== null) return (aNum - bNum) * factor;
    return aText.localeCompare(bText, undefined, { numeric: true, sensitivity: 'base' }) * factor;
  });

  const rebuilt = tableNode.type.create(tableNode.attrs, [...headerRows, ...sorted, ...footerRows]);
  const tr = editor.state.tr.replaceWith(found.pos, found.pos + tableNode.nodeSize, rebuilt);
  editor.view.dispatch(tr);

  return { ok: true, message: `Sorted column ${colIdx + 1} (${direction === 'asc' ? 'A→Z / 0→9' : 'Z→A / 9→0'})` };
}

export function autoSumActiveTableColumn(editor: Editor): { ok: boolean; message: string } {
  const { state, view } = editor;
  const found = findTable(state.selection.$from);
  if (!found) return { ok: false, message: 'Place cursor inside a table column to AutoSum.' };

  const tableNode = found.node;
  const tableStart = found.pos + 1;
  const map = TableMap.get(tableNode);
  const enclosing = findEnclosingCell(state.selection.$from);
  if (!enclosing) return { ok: false, message: 'Could not find active cell.' };

  const colIdx = map.findCell(enclosing.pos - tableStart).left;
  let sum = 0;
  let count = 0;
  let existingTotalRowIdx = -1;

  for (let r = 0; r < map.height; r++) {
    const row = tableNode.child(r);
    if (row.attrs?.rowRole === 'total_row') {
      existingTotalRowIdx = r;
      continue;
    }
    const rel = map.map[r * map.width + colIdx];
    const cell = typeof rel === 'number' ? tableNode.nodeAt(rel) : null;
    if (!cell || cell.type.name === 'tableHeader') continue;
    const val = parseNumeric(cell.textContent.trim());
    if (val !== null) {
      sum = Math.round((sum + val) * 100) / 100;
      count++;
    }
  }

  if (count === 0) return { ok: false, message: 'No numeric values found in this column.' };

  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: Number.isInteger(sum) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(sum);

  const schema = state.schema;
  const paragraphType = schema.nodes.paragraph;
  const tableCellType = schema.nodes.tableCell;
  const tableRowType = schema.nodes.tableRow;
  if (!paragraphType || !tableCellType || !tableRowType) {
    return { ok: false, message: 'Table schema nodes are unavailable.' };
  }

  const boldMark = schema.marks.bold ? [schema.marks.bold.create()] : [];
  const tr = state.tr;

  if (existingTotalRowIdx >= 0) {
    const targetRel = map.map[existingTotalRowIdx * map.width + colIdx];
    if (typeof targetRel === 'number') {
      const absPos = tableStart + targetRel;
      const cell = tr.doc.nodeAt(absPos);
      if (cell) {
        const para = paragraphType.create({ textAlign: 'right' }, [schema.text(formatted, boldMark)]);
        tr.replaceWith(absPos + 1, absPos + cell.nodeSize - 1, para);
      }
    }
  } else {
    const labelCol = colIdx === 0 ? (map.width > 1 ? 1 : -1) : 0;
    const cells: PmNode[] = [];
    for (let c = 0; c < map.width; c++) {
      if (c === colIdx) {
        cells.push(
          tableCellType.create(
            { background: 'blue', textAlign: 'right' },
            [paragraphType.create({ textAlign: 'right' }, [schema.text(formatted, boldMark)])]
          )
        );
      } else if (c === labelCol) {
        cells.push(
          tableCellType.create(
            { background: 'blue' },
            [paragraphType.create({}, [schema.text('Total', boldMark)])]
          )
        );
      } else {
        cells.push(tableCellType.create({ background: 'blue' }, [paragraphType.create()]));
      }
    }
    const totalRow = tableRowType.create({ rowRole: 'total_row' }, cells);
    tr.insert(found.pos + tableNode.nodeSize - 1, totalRow);
  }

  view.dispatch(tr);
  return { ok: true, message: `AutoSum (${count} cells): ${formatted}` };
}

/**
 * Converts pasted Tab-separated (Excel / Google Sheets) text into an editable Tiptap table node.
 */
export function buildTableNodeFromTabularText(rawText: string): Record<string, any> | null {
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
      content: [
        {
          type: 'paragraph',
          content: cells[cIdx] ? [{ type: 'text', text: cells[cIdx] }] : [],
        },
      ],
    })),
  }));

  return { type: 'table', content: rows };
}

export function createSimpleTableJson(rows: number, cols: number) {
  const rCount = Math.max(2, Math.min(20, rows));
  const cCount = Math.max(1, Math.min(10, cols));
  return {
    type: 'table',
    content: Array.from({ length: rCount }, (_, r) => ({
      type: 'tableRow',
      content: Array.from({ length: cCount }, (_, c) => ({
        type: r === 0 ? 'tableHeader' : 'tableCell',
        content: [
          {
            type: 'paragraph',
            content: r === 0 ? [{ type: 'text', text: `Header ${c + 1}` }] : [],
          },
        ],
      })),
    })),
  };
}