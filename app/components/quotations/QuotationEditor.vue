<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { EditorContent, useEditor } from '@tiptap/vue-3';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Underline from '@tiptap/extension-underline';
import Superscript from '@tiptap/extension-superscript';
import Subscript from '@tiptap/extension-subscript';
import { Placeholder } from '@tiptap/extensions';
import { TextSelection } from '@tiptap/pm/state';
import {
  TableMap,
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  deleteColumn,
  deleteRow,
  deleteTable,
  findTable,
  isInTable,
  mergeCells,
  splitCell,
  toggleHeaderRow,
} from '@tiptap/pm/tables';
import {
  QUOTATION_CELL_BG_PALETTE,
  QUOTATION_FONT_SIZES,
  QUOTATION_HIGHLIGHT_PALETTE,
  QUOTATION_TEXT_COLOR_PALETTE,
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
  getTableColumnHeaders,
  recalculateBoqTableInPlace,
  replaceActiveQuotationMatch,
  replaceAllQuotationMatches,
  resolveCellBgKey,
  resolveFontSizeKey,
  resolveHighlightKey,
  resolveTextColorKey,
  runTableAutoSum,
  sortActiveQuotationTableByColumn,
  transformQuotationSelectionCase,
  updateQuotationSearch,
  type QuotationCalloutTone,
  type QuotationImageAlign,
  type QuotationImageWidth,
  type QuotationSearchState,
  type QuotationTextAlignValue,
  type TableColumnHeaderInfo,
} from '@/utils/quotation-editor-extensions';
import { STUDIO_SYMBOL_GROUPS } from '@/utils/text-studio-catalog';
import {
  createDynamicTableNode,
  createMotorWindingRatePreset,
  createPanelBoardBoqPreset,
  formatInrNumber,
  isSafeLinkHref,
  type ProseMirrorNode,
  type TableColumnRoles,
} from '~~/shared/utils/quotation-doc';
import { api } from '@/utils/api';

const props = withDefaults(
  defineProps<{
    modelValue: ProseMirrorNode;
    readonly?: boolean;
    fullHeight?: boolean;
    currency?: string;
    showTermsButton?: boolean;
    activeTermsCount?: number;
    zenMode?: boolean;
    templates?: Array<{ id: string; name: string; scope: string; category?: string; body_doc: ProseMirrorNode }>;
  }>(),
  {
    readonly: false,
    fullHeight: false,
    currency: 'INR',
    showTermsButton: false,
    activeTermsCount: 0,
    zenMode: false,
    templates: () => [],
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', doc: ProseMirrorNode): void;
  (e: 'open-stock-picker'): void;
  (e: 'open-ai-modal'): void;
  (e: 'open-terms'): void;
  (e: 'toggle-zen'): void;
}>();

type PopoverKey =
  | 'table'
  | 'fontSize'
  | 'textColor'
  | 'highlight'
  | 'caseMenu'
  | 'callouts'
  | 'outline'
  | 'cellBg'
  | 'cellTextColor'
  | 'symbols'
  | 'link'
  | 'snippets'
  | null;

type CanvasZoomMode = '85' | '100' | '115' | 'wide';

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
};

const currencySymbol = computed(() => CURRENCY_SYMBOLS[props.currency] || props.currency || '₹');

function formatMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (props.currency === 'INR') {
    return formatInrNumber(safe);
  }
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

const toolbarRootRef = ref<HTMLElement | null>(null);
const editorRootRef = ref<HTMLElement | null>(null);
const excelInputRef = ref<HTMLInputElement | null>(null);
const imageInputRef = ref<HTMLInputElement | null>(null);

const activePopover = ref<PopoverKey>(null);
const showColRoleBar = ref(false);
const canvasZoom = ref<CanvasZoomMode>('100');

// Inline Find & Replace state
const showFindBar = ref(false);
const findQuery = ref('');
const replaceQuery = ref('');
const findMatchCase = ref(false);
const findWholeWord = ref(false);
const findUseRegex = ref(false);
const searchState = ref<QuotationSearchState>({
  query: '',
  matchCase: false,
  wholeWord: false,
  useRegex: false,
  activeIndex: -1,
  matches: [],
  error: null,
});

// Slash Command Palette state
const slashOpen = ref(false);
const slashQuery = ref('');
const slashRange = ref<{ from: number; to: number } | null>(null);
const slashSelectedIndex = ref(0);

// Visual 8x8 Table Grid Picker state
const gridHoverRows = ref(0);
const gridHoverCols = ref(0);
const newTableRows = ref(4);
const newTableCols = ref(5);
const newTableBoqMode = ref(false);

// Link Popover state
const linkUrlInput = ref('');

// Symbol Toolbox state
const symbolSearch = ref('');
const recentSymbols = ref<string[]>(['₹', 'Ω', 'Φ', '°C', '±', '⌀', '×', '✓']);

// Active Selection & Table Context
const inTableActive = ref(false);
const currentTableIsBoq = ref(false);
const autoRecalcBoq = ref(true);
const activeAlign = ref<QuotationTextAlignValue | null>(null);
const activeFontSizeKey = ref<string | null>(null);
const activeTextColorKey = ref<string | null>(null);
const activeHighlightKey = ref<string | null>(null);
const activeCellBgKey = ref<string | null>(null);
const activeCellTextColorKey = ref<string | null>(null);
const hasTextSelection = ref(false);
const selectedWordCount = ref(0);
const inCalloutActive = ref(false);
const activeCalloutTone = ref<QuotationCalloutTone>('info');
const imageSelected = ref(false);
const activeImageAttrs = ref<{ widthPct: QuotationImageWidth; align: QuotationImageAlign }>({
  widthPct: '100',
  align: 'left',
});
const outlineHeadings = ref<Array<{ pos: number; level: number; text: string }>>([]);
const activeRowRole = ref<string>('normal');
const activeTableHeaders = ref<TableColumnHeaderInfo[]>([]);
const activeColRoles = ref<TableColumnRoles>({
  descCol: 1,
  qtyCol: 2,
  rateCol: 4,
  discCol: null,
  amountCol: 5,
});

// Status & Telemetry
const statusHint = ref<string | null>(null);
const statusTone = ref<'success' | 'warning' | 'info'>('success');
const wordCount = ref(0);
const tableCount = ref(0);

let lastEmittedDoc: ProseMirrorNode | null = null;
let isRecalculating = false;
let statusTimer: ReturnType<typeof setTimeout> | null = null;
let autoRecalcTimer: ReturnType<typeof setTimeout> | null = null;

function showStatus(msg: string, tone: 'success' | 'warning' | 'info' = 'success') {
  statusHint.value = msg;
  statusTone.value = tone;
  if (statusTimer) clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    if (statusHint.value === msg) statusHint.value = null;
  }, 3500);
}

function togglePopover(key: Exclude<PopoverKey, null>) {
  if (activePopover.value === key) {
    activePopover.value = null;
    return;
  }
  if (key === 'link' && editor.value) {
    linkUrlInput.value = String(editor.value.getAttributes('link')?.href || '');
  }
  if (key === 'symbols') {
    symbolSearch.value = '';
  }
  activePopover.value = key;
}

function closePopovers() {
  activePopover.value = null;
}

function handleDocumentClick(e: MouseEvent) {
  if (!activePopover.value) return;
  const target = e.target as HTMLElement | null;
  if (toolbarRootRef.value && target && !toolbarRootRef.value.contains(target)) {
    activePopover.value = null;
  }
}

function handleGlobalKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (slashOpen.value) {
      slashOpen.value = false;
      return;
    }
    if (activePopover.value) {
      activePopover.value = null;
      return;
    }
    if (showFindBar.value) {
      closeFindBar();
      return;
    }
  }
  if (!props.readonly && (e.ctrlKey || e.metaKey) && ['f', 'h'].includes(e.key.toLowerCase())) {
    if (editor.value?.isFocused || showFindBar.value) {
      e.preventDefault();
      openFindBar();
      return;
    }
  }
  // Excel-standard Alt+= triggers AutoSum when editing inside a table
  if (e.altKey && (e.key === '=' || e.code === 'Equal') && !props.readonly && editor.value?.isFocused && inTableActive.value) {
    e.preventDefault();
    triggerAutoSum();
  }
}

function findAncestorNode($pos: any, typeName: string): { node: any; pos: number; depth: number } | null {
  for (let d = $pos.depth; d > 0; d--) {
    const node = $pos.node(d);
    if (node.type.name === typeName) {
      return { node, pos: $pos.before(d), depth: d };
    }
  }
  return null;
}

function findEnclosingCell($pos: any): { node: any; pos: number; depth: number } | null {
  for (let d = $pos.depth; d > 0; d--) {
    const node = $pos.node(d);
    if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') {
      return { node, pos: $pos.before(d), depth: d };
    }
  }
  return null;
}

function computeTelemetry(doc: any) {
  if (!doc) return;
  const text = doc.textContent || '';
  const trimmed = text.trim();
  wordCount.value = trimmed ? trimmed.split(/\s+/).length : 0;
  let tables = 0;
  const headings: Array<{ pos: number; level: number; text: string }> = [];
  doc.descendants((node: any, pos: number) => {
    if (node.type.name === 'table') tables++;
    if (node.type.name === 'heading') {
      const hText = node.textContent.trim();
      if (hText) headings.push({ pos, level: Number(node.attrs?.level || 2), text: hText });
    }
  });
  tableCount.value = tables;
  outlineHeadings.value = headings;
}

function updateEditorContext(ed: any) {
  const state = ed?.state;
  if (!state) return;

  // Text style marks (font size, color & highlight)
  const textStyleAttrs = ed.getAttributes('textStyle') || {};
  activeFontSizeKey.value = resolveFontSizeKey(textStyleAttrs.fontSize);
  activeTextColorKey.value = resolveTextColorKey(textStyleAttrs.color);
  activeHighlightKey.value = resolveHighlightKey(textStyleAttrs.highlight);

  // Selection telemetry
  const { from, to, empty } = state.selection;
  hasTextSelection.value = !empty;
  if (!empty) {
    const selText = state.doc.textBetween(from, to, ' ').trim();
    selectedWordCount.value = selText ? selText.split(/\s+/).length : 0;
  } else {
    selectedWordCount.value = 0;
  }

  // Callout & Image contexts
  inCalloutActive.value = ed.isActive('callout');
  if (inCalloutActive.value) {
    activeCalloutTone.value = (ed.getAttributes('callout')?.tone || 'info') as QuotationCalloutTone;
  }
  imageSelected.value = ed.isActive('image');
  if (imageSelected.value) {
    const imgAttrs = ed.getAttributes('image') || {};
    activeImageAttrs.value = {
      widthPct: (imgAttrs.widthPct || '100') as QuotationImageWidth,
      align: (imgAttrs.align || 'left') as QuotationImageAlign,
    };
  }

  // Active alignment from paragraph, heading, or enclosing cell
  const paraAlign = ed.getAttributes('paragraph')?.textAlign;
  const headAlign = ed.getAttributes('heading')?.textAlign;
  const cellAncestor = findEnclosingCell(state.selection.$from);
  const cellAlign = cellAncestor?.node?.attrs?.textAlign;
  activeAlign.value = (paraAlign || headAlign || cellAlign || null) as QuotationTextAlignValue | null;

  // Cell styling & Row role
  activeCellBgKey.value = resolveCellBgKey(cellAncestor?.node?.attrs?.background);
  activeCellTextColorKey.value = resolveTextColorKey(cellAncestor?.node?.attrs?.textColor);
  const rowAncestor = findAncestorNode(state.selection.$from, 'tableRow');
  activeRowRole.value = String(rowAncestor?.node?.attrs?.rowRole || 'normal');

  // Table context
  inTableActive.value = isInTable(state);
  const found = findTable(state.selection.$from);
  if (!found) {
    currentTableIsBoq.value = false;
    activeTableHeaders.value = [];
    showColRoleBar.value = false;
    return;
  }

  currentTableIsBoq.value = found.node.attrs?.tableMode === 'boq';
  const headers = getTableColumnHeaders(found.node);
  activeTableHeaders.value = headers;

  if (found.node.attrs?.columnRoles) {
    activeColRoles.value = {
      descCol: found.node.attrs.columnRoles.descCol ?? 0,
      qtyCol: found.node.attrs.columnRoles.qtyCol ?? null,
      rateCol: found.node.attrs.columnRoles.rateCol ?? null,
      discCol: found.node.attrs.columnRoles.discCol ?? null,
      amountCol: found.node.attrs.columnRoles.amountCol ?? null,
    };
  } else {
    const colCount = Math.max(1, headers.length);
    const labels = headers.map(h => h.label.toLowerCase());
    const findHeader = (rx: RegExp, fallback: number | null) => {
      const idx = labels.findIndex(h => rx.test(h));
      return idx >= 0 ? idx : fallback;
    };
    activeColRoles.value = {
      descCol: findHeader(/desc|particular|item|name|motor/, 0),
      qtyCol: findHeader(/qty|qnty|quantity|nos/, colCount >= 4 ? Math.min(1, colCount - 1) : null),
      rateCol: findHeader(/rate|price|unit price/, colCount >= 4 ? Math.max(0, colCount - 2) : null),
      discCol: findHeader(/disc/, null),
      amountCol: findHeader(/amount|total|amt|value/, colCount >= 2 ? colCount - 1 : 0),
    };
  }
}

function scheduleAutoRecalc(ed: any) {
  if (!autoRecalcBoq.value || props.readonly || isRecalculating || !ed) return;
  const found = findTable(ed.state.selection.$from);
  if (!found || found.node.attrs?.tableMode !== 'boq') return;

  // Avoid overwriting while user is actively typing inside the Amount column itself
  const roles: TableColumnRoles = found.node.attrs?.columnRoles || {};
  const enclosing = findEnclosingCell(ed.state.selection.$from);
  if (enclosing && typeof roles.amountCol === 'number') {
    const map = TableMap.get(found.node);
    const cellRect = map.findCell(enclosing.pos - (found.pos + 1));
    if (cellRect.left === roles.amountCol) return;
  }

  if (autoRecalcTimer) clearTimeout(autoRecalcTimer);
  autoRecalcTimer = setTimeout(() => {
    if (!editor.value || isRecalculating) return;
    const activeTable = findTable(editor.value.state.selection.$from);
    if (!activeTable || activeTable.node.attrs?.tableMode !== 'boq') return;
    isRecalculating = true;
    try {
      recalculateBoqTableInPlace(editor.value, {
        formatAmount: formatMoney,
        currencySymbol: currencySymbol.value,
      });
    } finally {
      isRecalculating = false;
    }
  }, 350);
}

const editor = useEditor({
  editable: !props.readonly,
  content: props.modelValue as any,
  extensions: [
    StarterKit.configure({
      link: false,
      underline: false,
    }),
    Underline,
    Superscript,
    Subscript,
    Placeholder.configure({
      placeholder: 'Type / for commands, paste Excel cells, or start drafting your quotation…',
    }),
    Link.configure({
      openOnClick: false,
      validate: href => isSafeLinkHref(href),
    }),
    QuotationImage.configure({
      inline: false,
      allowBase64: true,
    }),
    QuotationTextAlign,
    QuotationTextStyle,
    QuotationPageBreak,
    QuotationCallout,
    QuotationSearchHighlight,
    QuotationTable,
    QuotationTableRow,
    QuotationTableHeader,
    QuotationTableCell,
  ],
  editorProps: {
    handleKeyDown: (_view, event) => {
      if (slashOpen.value && filteredSlashCommands.value.length > 0) {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          slashSelectedIndex.value = (slashSelectedIndex.value + 1) % filteredSlashCommands.value.length;
          return true;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          slashSelectedIndex.value =
            (slashSelectedIndex.value - 1 + filteredSlashCommands.value.length) % filteredSlashCommands.value.length;
          return true;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          const chosen = filteredSlashCommands.value[slashSelectedIndex.value];
          if (chosen) executeSlashCommand(chosen.id);
          return true;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          slashOpen.value = false;
          return true;
        }
      }
      return false;
    },
    handlePaste: (view, event) => {
      if (props.readonly || isInTable(view.state) || editor.value?.isActive('codeBlock')) {
        return false;
      }
      const html = event.clipboardData?.getData('text/html') || '';
      if (html.toLowerCase().includes('<table')) {
        return false;
      }
      const rawText = event.clipboardData?.getData('text/plain') || '';
      const tableJson = buildQuotationTableFromTabularText(rawText);
      if (!tableJson) return false;

      event.preventDefault();
      editor.value?.chain().focus().insertContent([tableJson as any, { type: 'paragraph' }]).run();
      showStatus('Pasted tabular data as an editable table', 'success');
      return true;
    },
  },
  onCreate: ({ editor: ed }) => {
    computeTelemetry(ed.state.doc);
    updateEditorContext(ed);
  },
  onUpdate: ({ editor: ed }) => {
    const json = ed.getJSON() as ProseMirrorNode;
    lastEmittedDoc = json;
    emit('update:modelValue', json);
    computeTelemetry(ed.state.doc);
    updateEditorContext(ed);
    detectSlashTrigger(ed);
    scheduleAutoRecalc(ed);
  },
  onSelectionUpdate: ({ editor: ed }) => {
    updateEditorContext(ed);
    detectSlashTrigger(ed);
  },
});

watch(
  () => props.modelValue,
  (val) => {
    if (!editor.value || !val) return;
    if (val === lastEmittedDoc) return;
    const currentStr = JSON.stringify(editor.value.getJSON());
    const nextStr = JSON.stringify(val);
    if (currentStr !== nextStr) {
      editor.value.commands.setContent(val as any, { emitUpdate: false });
      computeTelemetry(editor.value.state.doc);
      updateEditorContext(editor.value);
    }
  }
);

watch(
  () => props.readonly,
  (ro) => {
    editor.value?.setEditable(!ro);
  }
);

onMounted(() => {
  document.addEventListener('mousedown', handleDocumentClick);
  window.addEventListener('keydown', handleGlobalKeydown);
});

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', handleDocumentClick);
  window.removeEventListener('keydown', handleGlobalKeydown);
  if (statusTimer) clearTimeout(statusTimer);
  if (autoRecalcTimer) clearTimeout(autoRecalcTimer);
  editor.value?.destroy();
});

function runPmCommand(fn: (state: any, dispatch: any) => boolean) {
  const ed = editor.value;
  if (!ed) return;
  ed.chain().focus().command(({ state, dispatch }) => fn(state, dispatch)).run();
}

function setAlign(align: QuotationTextAlignValue) {
  editor.value?.chain().focus().setQuotationTextAlign(align).run();
}

function applyFontSize(key: string | null) {
  const ed = editor.value;
  if (!ed) return;
  if (!key) {
    ed.chain().focus().unsetFontSize().run();
  } else {
    ed.chain().focus().setFontSize(key).run();
  }
  closePopovers();
}

function applyTextColor(key: string) {
  const ed = editor.value;
  if (!ed) return;
  if (key === 'default') {
    ed.chain().focus().unsetTextColor().run();
  } else {
    ed.chain().focus().setTextColor(key).run();
  }
  closePopovers();
}

function applyHighlight(key: string) {
  const ed = editor.value;
  if (!ed) return;
  if (key === 'none') {
    ed.chain().focus().unsetHighlight().run();
  } else {
    ed.chain().focus().setHighlight(key).run();
  }
  closePopovers();
}

function stepFontSize(dir: 1 | -1) {
  const curKey = activeFontSizeKey.value || '13.5';
  const idx = QUOTATION_FONT_SIZES.findIndex(s => s.key === curKey);
  const next = QUOTATION_FONT_SIZES[Math.max(0, Math.min(QUOTATION_FONT_SIZES.length - 1, (idx >= 0 ? idx : 3) + dir))];
  if (next) applyFontSize(next.key);
}

function applyCaseTransform(mode: 'upper' | 'lower' | 'title' | 'sentence') {
  closePopovers();
  if (!editor.value || !transformQuotationSelectionCase(editor.value, mode)) {
    showStatus('Highlight text first to transform case.', 'info');
  }
}

function handleTableSort(dir: 'asc' | 'desc') {
  if (!editor.value) return;
  const res = sortActiveQuotationTableByColumn(editor.value, dir);
  showStatus(res.message, res.ok ? 'success' : 'warning');
}

function updateImageAttr(patch: Partial<{ widthPct: QuotationImageWidth; align: QuotationImageAlign }>) {
  editor.value?.chain().focus().updateAttributes('image', patch).run();
  activeImageAttrs.value = { ...activeImageAttrs.value, ...patch };
}

function jumpToHeadingPos(pos: number) {
  closePopovers();
  editor.value?.chain().focus().setTextSelection(pos + 1).scrollIntoView().run();
}

// Inline Live Find & Replace
function syncSearch(activeIndexOverride?: number) {
  if (!editor.value) return;
  searchState.value = updateQuotationSearch(editor.value, {
    query: findQuery.value,
    matchCase: findMatchCase.value,
    wholeWord: findWholeWord.value,
    useRegex: findUseRegex.value,
    ...(activeIndexOverride !== undefined ? { activeIndex: activeIndexOverride } : {}),
  });
}

function stepSearch(delta: 1 | -1) {
  if (!editor.value || searchState.value.matches.length === 0) return;
  syncSearch(searchState.value.activeIndex < 0 ? 0 : searchState.value.activeIndex + delta);
}

function replaceOneMatch() {
  if (!editor.value) return;
  searchState.value = replaceActiveQuotationMatch(editor.value, replaceQuery.value);
}

function replaceAllMatches() {
  if (!editor.value) return;
  const count = replaceAllQuotationMatches(editor.value, replaceQuery.value);
  syncSearch();
  showStatus(count > 0 ? `Replaced ${count} match${count === 1 ? '' : 'es'}` : 'No matches found', count > 0 ? 'success' : 'warning');
}

function openFindBar() {
  closePopovers();
  showFindBar.value = true;
  nextTick(() => {
    const input = editorRootRef.value?.querySelector('[data-q-find-input]') as HTMLInputElement | null;
    input?.focus();
    input?.select();
  });
}

function closeFindBar() {
  showFindBar.value = false;
  findQuery.value = '';
  if (editor.value) {
    searchState.value = updateQuotationSearch(editor.value, { query: '' });
  }
}

watch([findQuery, findMatchCase, findWholeWord, findUseRegex], () => {
  if (showFindBar.value) syncSearch(0);
});

// Slash Command Palette ("/")
interface QuotationSlashCommand {
  id: string;
  label: string;
  description: string;
  icon: string;
  keywords: string;
}

const SLASH_COMMANDS = computed<QuotationSlashCommand[]>(() => [
  { id: 'h1', label: 'Heading 1', description: 'Large section title', icon: 'i-lucide-heading-1', keywords: 'h1 title heading' },
  { id: 'h2', label: 'Heading 2', description: 'Medium subsection heading', icon: 'i-lucide-heading-2', keywords: 'h2 subtitle heading' },
  { id: 'h3', label: 'Heading 3', description: 'Compact item heading', icon: 'i-lucide-heading-3', keywords: 'h3 small heading' },
  { id: 'boqTable', label: 'BOQ Table (Qty × Rate)', description: 'Auto-calculating schedule table', icon: 'i-lucide-calculator', keywords: 'boq table price math schedule' },
  { id: 'plainTable', label: 'Plain Grid Table (4 × 4)', description: 'Standard specification table', icon: 'i-lucide-table', keywords: 'table grid matrix' },
  { id: 'panelPreset', label: 'Panel Board BOQ Preset', description: 'Insert hierarchical Panel BOQ', icon: 'i-lucide-layers', keywords: 'panel boq preset' },
  { id: 'motorPreset', label: 'Motor RPM Matrix', description: 'Insert 3-speed rate table', icon: 'i-lucide-grid-2x2', keywords: 'motor rpm rate matrix' },
  { id: 'calloutInfo', label: 'Info Note Box', description: 'Highlighted blue note callout', icon: 'i-lucide-info', keywords: 'callout info note box' },
  { id: 'calloutWarn', label: 'Warning / Exclusion Box', description: 'Amber caution or exclusion note', icon: 'i-lucide-alert-triangle', keywords: 'callout warning exclusion caution' },
  { id: 'calloutOk', label: 'Approved / Compliance Box', description: 'Green confirmation note', icon: 'i-lucide-check-circle-2', keywords: 'callout success approved' },
  { id: 'bulletList', label: 'Bullet List', description: 'Unordered scope points', icon: 'i-lucide-list', keywords: 'bullet list ul' },
  { id: 'orderedList', label: 'Numbered List', description: 'Numbered points (1, 2, 3)', icon: 'i-lucide-list-ordered', keywords: 'numbered list ol' },
  { id: 'divider', label: 'Horizontal Divider', description: 'Section separator line', icon: 'i-lucide-minus', keywords: 'hr line divider' },
  { id: 'pageBreak', label: 'Page Break', description: 'Start next PDF/DOCX page', icon: 'i-lucide-scissors-line-dashed', keywords: 'page break print' },
  { id: 'stock', label: 'Insert Stock Item (F2)', description: 'Pick product from inventory', icon: 'i-lucide-package-plus', keywords: 'stock inventory item f2' },
  { id: 'ai', label: 'AI Body Structurer', description: 'Convert notes to BOQ / clauses', icon: 'i-lucide-sparkles', keywords: 'ai generate format' },
  ...(props.showTermsButton
    ? [{ id: 'terms', label: 'Terms & Conditions', description: 'Select preset & custom T&C', icon: 'i-lucide-file-check-2', keywords: 'terms conditions tc validity warranty' }]
    : []),
]);

const filteredSlashCommands = computed(() => {
  const q = slashQuery.value.trim().toLowerCase();
  const list = SLASH_COMMANDS.value;
  if (!q) return list;
  return list.filter(
    c => c.label.toLowerCase().includes(q) || c.description.toLowerCase().includes(q) || c.keywords.includes(q)
  );
});

function detectSlashTrigger(ed: any) {
  if (props.readonly || !ed) {
    slashOpen.value = false;
    return;
  }
  const { from, empty } = ed.state.selection;
  if (!empty || ed.isActive('codeBlock')) {
    slashOpen.value = false;
    return;
  }
  const $from = ed.state.selection.$from;
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\ufffc', '\ufffc');
  const match = textBefore.match(/(?:^|\s)\/([a-z0-9 ]{0,20})$/i);
  if (match) {
    const tokenLen = match[1]!.length + 1;
    slashQuery.value = match[1]!;
    slashRange.value = { from: from - tokenLen, to: from };
    slashSelectedIndex.value = 0;
    slashOpen.value = true;
  } else {
    slashOpen.value = false;
  }
}

function executeSlashCommand(id: string) {
  const ed = editor.value;
  if (!ed) return;
  if (slashRange.value) {
    ed.chain().focus().deleteRange(slashRange.value).run();
  }
  slashOpen.value = false;
  slashRange.value = null;

  if (id === 'h1') ed.chain().focus().toggleHeading({ level: 1 }).run();
  else if (id === 'h2') ed.chain().focus().toggleHeading({ level: 2 }).run();
  else if (id === 'h3') ed.chain().focus().toggleHeading({ level: 3 }).run();
  else if (id === 'boqTable') {
    newTableBoqMode.value = true;
    insertCustomTable(4, 5);
  } else if (id === 'plainTable') {
    newTableBoqMode.value = false;
    insertCustomTable(4, 4);
  } else if (id === 'panelPreset') insertPanelBoqTable();
  else if (id === 'motorPreset') insertMotorRateMatrix();
  else if (id === 'calloutInfo') ed.chain().focus().insertQuotationCallout('info').run();
  else if (id === 'calloutWarn') ed.chain().focus().insertQuotationCallout('warning').run();
  else if (id === 'calloutOk') ed.chain().focus().insertQuotationCallout('success').run();
  else if (id === 'bulletList') ed.chain().focus().toggleBulletList().run();
  else if (id === 'orderedList') ed.chain().focus().toggleOrderedList().run();
  else if (id === 'divider') ed.chain().focus().setHorizontalRule().run();
  else if (id === 'pageBreak') ed.chain().focus().insertContent({ type: 'pageBreak' }).run();
  else if (id === 'stock') emit('open-stock-picker');
  else if (id === 'ai') emit('open-ai-modal');
  else if (id === 'terms') emit('open-terms');
}

function applyCellBackground(key: string) {
  const ed = editor.value;
  if (!ed) return;
  ed.chain().focus().setCellBackground(key === 'none' ? null : key).run();
  closePopovers();
}

function applyCellTextColor(key: string) {
  const ed = editor.value;
  if (!ed) return;
  ed.chain().focus().setCellTextColor(key === 'default' ? null : key).run();
  closePopovers();
}

function clearFormatting() {
  const ed = editor.value;
  if (!ed) return;
  ed.chain().focus().unsetAllMarks().unsetQuotationTextAlign().run();
  showStatus('Cleared text formatting', 'info');
}

function applyLink() {
  const ed = editor.value;
  if (!ed) return;
  const raw = linkUrlInput.value.trim();
  if (!raw) {
    ed.chain().focus().extendMarkRange('link').unsetLink().run();
    closePopovers();
    return;
  }
  const normalized = /^(https?:|mailto:|tel:)/i.test(raw) ? raw : `https://${raw}`;
  if (!isSafeLinkHref(normalized)) {
    showStatus('Blocked unsafe link protocol. Use https://, mailto:, or tel:.', 'warning');
    return;
  }
  ed.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
  closePopovers();
}

function removeLink() {
  editor.value?.chain().focus().extendMarkRange('link').unsetLink().run();
  linkUrlInput.value = '';
  closePopovers();
}

function insertSymbol(char: string) {
  const ed = editor.value;
  if (!ed) return;
  ed.chain().focus().insertContent(char).run();
  recentSymbols.value = [char, ...recentSymbols.value.filter(s => s !== char)].slice(0, 10);
}

const filteredSymbolGroups = computed(() => {
  const q = symbolSearch.value.trim().toLowerCase();
  if (!q) return STUDIO_SYMBOL_GROUPS;
  return STUDIO_SYMBOL_GROUPS.map(g => ({
    ...g,
    items: g.items.filter(
      s => s.name.toLowerCase().includes(q) || s.keywords.includes(q) || s.char.toLowerCase().includes(q) || g.label.toLowerCase().includes(q)
    ),
  })).filter(g => g.items.length > 0);
});

function insertCustomTable(rowsOverride?: number, colsOverride?: number) {
  const ed = editor.value;
  if (!ed) return;
  const cols = Math.min(12, Math.max(1, Number(colsOverride ?? newTableCols.value) || 3));
  const rows = Math.min(30, Math.max(2, Number(rowsOverride ?? newTableRows.value) || 3));

  const headers =
    newTableBoqMode.value && cols >= 4
      ? ['Description', 'Qty', 'Unit', 'Rate', 'Amount', ...Array(Math.max(0, cols - 5)).fill('Notes')].slice(0, cols)
      : Array.from({ length: cols }, (_, i) => `Column ${i + 1}`);

  const dataRows = Array.from({ length: Math.max(1, rows - 1) }, () => Array(cols).fill(''));

  const tableNode = createDynamicTableNode({
    headers,
    rows: dataRows,
    tableMode: newTableBoqMode.value ? 'boq' : 'plain',
    columnRoles:
      newTableBoqMode.value && cols >= 4
        ? { descCol: 0, qtyCol: 1, rateCol: cols >= 5 ? 3 : 2, discCol: null, amountCol: cols >= 5 ? 4 : 3 }
        : undefined,
  });

  ed.chain().focus().insertContent([tableNode as any, { type: 'paragraph' }]).run();
  closePopovers();
}

function insertMotorRateMatrix() {
  const preset = createMotorWindingRatePreset();
  const table = preset.body_doc.content?.find(n => n.type === 'table');
  if (table && editor.value) {
    editor.value.chain().focus().insertContent([table as any, { type: 'paragraph' }]).run();
  }
  closePopovers();
}

function insertPanelBoqTable() {
  const preset = createPanelBoardBoqPreset();
  const table = preset.body_doc.content?.find(n => n.type === 'table');
  if (table && editor.value) {
    editor.value.chain().focus().insertContent([table as any, { type: 'paragraph' }]).run();
  }
  closePopovers();
}

function toggleRowRole(targetRole: 'section_header' | 'total_row') {
  const ed = editor.value;
  if (!ed || !inTableActive.value) return;
  ed.chain()
    .focus()
    .command(({ tr, state }) => {
      const rowAncestor = findAncestorNode(state.selection.$from, 'tableRow');
      if (!rowAncestor) return false;
      const { node: rowNode, pos: rowPos } = rowAncestor;
      const nextRole = rowNode.attrs?.rowRole === targetRole ? 'normal' : targetRole;
      const bg = nextRole === 'section_header' ? '#f1f5f9' : nextRole === 'total_row' ? '#f8fafc' : null;
      tr.setNodeMarkup(rowPos, undefined, { ...rowNode.attrs, rowRole: nextRole });

      let cellOffset = rowPos + 1;
      rowNode.forEach((cellNode: any) => {
        if (cellNode.type.name === 'tableCell' || cellNode.type.name === 'tableHeader') {
          tr.setNodeMarkup(cellOffset, undefined, {
            ...cellNode.attrs,
            background: bg,
            cellRole: nextRole,
          });
        }
        cellOffset += cellNode.nodeSize;
      });
      return true;
    })
    .run();
}

function applyBoqRolesAndRecalc() {
  const ed = editor.value;
  if (!ed) return;
  const found = findTable(ed.state.selection.$from);
  if (!found) return;

  const cleanRoles: TableColumnRoles = {
    descCol: typeof activeColRoles.value.descCol === 'number' ? activeColRoles.value.descCol : 0,
    qtyCol: typeof activeColRoles.value.qtyCol === 'number' ? activeColRoles.value.qtyCol : null,
    rateCol: typeof activeColRoles.value.rateCol === 'number' ? activeColRoles.value.rateCol : null,
    discCol: typeof activeColRoles.value.discCol === 'number' ? activeColRoles.value.discCol : null,
    amountCol: typeof activeColRoles.value.amountCol === 'number' ? activeColRoles.value.amountCol : null,
  };

  ed.chain()
    .focus()
    .command(({ tr }) => {
      tr.setNodeMarkup(found.pos, undefined, {
        ...found.node.attrs,
        tableMode: 'boq',
        columnRoles: cleanRoles,
      });
      return true;
    })
    .run();

  showColRoleBar.value = false;
  recalculateActiveTable(false);
}

function disableBoqModeOnActiveTable() {
  const ed = editor.value;
  if (!ed) return;
  const found = findTable(ed.state.selection.$from);
  if (!found) return;
  ed.chain()
    .focus()
    .command(({ tr }) => {
      tr.setNodeMarkup(found.pos, undefined, {
        ...found.node.attrs,
        tableMode: 'plain',
      });
      return true;
    })
    .run();
  currentTableIsBoq.value = false;
  showColRoleBar.value = false;
  showStatus('Switched table to Plain / Rate-Matrix mode (no auto math)', 'info');
}

function recalculateActiveTable(silent = false) {
  const ed = editor.value;
  if (!ed) return;
  isRecalculating = true;
  try {
    const res = recalculateBoqTableInPlace(ed, {
      formatAmount: formatMoney,
      currencySymbol: currencySymbol.value,
    });
    if (!silent) {
      showStatus(res.message, res.ok ? 'success' : 'warning');
    }
  } finally {
    isRecalculating = false;
  }
}

function triggerAutoSum() {
  const ed = editor.value;
  if (!ed) return;
  isRecalculating = true;
  try {
    const res = runTableAutoSum(ed, {
      formatAmount: formatMoney,
      currencySymbol: currencySymbol.value,
    });
    showStatus(res.message, res.ok ? 'success' : 'warning');
  } finally {
    isRecalculating = false;
  }
}

async function handleExcelUpload(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || !editor.value) return;

  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await api.upload('/quotations/import-excel', formData);
    if (res?.data?.tableNode) {
      editor.value.chain().focus().insertContent([res.data.tableNode, { type: 'paragraph' }]).run();
      showStatus(res.message || 'Imported Excel sheet as dynamic table', 'success');
    }
  } catch (err: any) {
    showStatus(err?.message || 'Excel import failed', 'warning');
  }
}

function handleImageUpload(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || !editor.value) return;
  if (file.size > 480 * 1024) {
    showStatus('Please choose an image smaller than 480 KB', 'warning');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const dataUri = String(reader.result || '');
    if (dataUri.startsWith('data:image/')) {
      editor.value?.chain().focus().setImage({ src: dataUri, alt: file.name }).run();
    }
  };
  reader.readAsDataURL(file);
}

function insertSnippetContent(snippetDoc: ProseMirrorNode) {
  closePopovers();
  if (!editor.value || !Array.isArray(snippetDoc?.content)) return;
  editor.value.chain().focus().insertContent(snippetDoc.content as any).run();
  showStatus('Inserted snippet into quotation body', 'success');
}

/**
 * Atomic, rowspan-safe stock insertion that ALWAYS inserts a brand-new row
 * without overwriting the active row (and inserts above total_row if cursor is on total_row).
 */
function insertStockItemIntoEditor(stock: any) {
  const ed = editor.value;
  if (!ed) return;
  const batch = stock.selectedBatch;
  const rate = Number(batch?.rate ?? stock.rate ?? 0) || 0;
  const uom = batch?.uom || stock.uom || 'PCS';
  const desc = [stock.item, stock.hsn ? `(HSN ${stock.hsn})` : '', batch?.batch ? `[Batch ${batch.batch}]` : '']
    .filter(Boolean)
    .join(' ');

  if (isInTable(ed.state)) {
    const found = findTable(ed.state.selection.$from);
    if (found) {
      const tableNode = found.node;
      const tableStart = found.pos + 1;
      const map = TableMap.get(tableNode);
      const colCount = Math.max(1, map.width);
      const roles: TableColumnRoles = tableNode.attrs?.columnRoles || {};
      const headers = getTableColumnHeaders(tableNode);
      const headerLabels = headers.map(h => h.label.toLowerCase());

      // Determine safe insertion row index
      const enclosing = findEnclosingCell(ed.state.selection.$from);
      let insertRowIndex = map.height;
      if (enclosing) {
        const cellRect = map.findCell(enclosing.pos - tableStart);
        const curRowRole = String(tableNode.child(cellRect.top)?.attrs?.rowRole || 'normal');
        if (curRowRole === 'total_row') {
          insertRowIndex = cellRect.top;
        } else {
          let afterRow = cellRect.bottom - 1;
          while (afterRow < map.height - 1) {
            let crosses = false;
            for (let c = 0; c < map.width; c++) {
              if (map.map[afterRow * map.width + c] === map.map[(afterRow + 1) * map.width + c]) {
                crosses = true;
                break;
              }
            }
            if (!crosses) break;
            afterRow++;
          }
          insertRowIndex = afterRow + 1;
        }
      }

      const assignedCols = new Set<number>(
        [roles.descCol, roles.qtyCol, roles.rateCol, roles.discCol, roles.amountCol].filter(
          (v): v is number => typeof v === 'number'
        )
      );

      const uomIdx = headerLabels.findIndex((h, idx) => !assignedCols.has(idx) && /\b(unit|uom)\b/i.test(h));
      const serialIdx = headerLabels.findIndex((h, idx) => !assignedCols.has(idx) && /s\.?\s*no|sr\.?\s*no|sl\.?\s*no|#/i.test(h));

      const cells: ProseMirrorNode[] = Array.from({ length: colCount }, () => ({
        type: 'tableCell',
        attrs: { colspan: 1, rowspan: 1, colwidth: null },
        content: [{ type: 'paragraph' }],
      }));

      const descIdx =
        typeof roles.descCol === 'number' && roles.descCol < colCount
          ? roles.descCol
          : serialIdx === 0 && colCount > 1
            ? 1
            : 0;

      if (serialIdx >= 0 && serialIdx < colCount && serialIdx !== descIdx) {
        cells[serialIdx] = {
          type: 'tableCell',
          attrs: { colspan: 1, rowspan: 1, colwidth: null, textAlign: 'center' },
          content: [{ type: 'paragraph', attrs: { textAlign: 'center' }, content: [{ type: 'text', text: '•' }] }],
        };
      }

      cells[descIdx] = {
        type: 'tableCell',
        attrs: { colspan: 1, rowspan: 1, colwidth: null },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: desc }] }],
      };

      if (typeof roles.qtyCol === 'number' && roles.qtyCol < colCount) {
        cells[roles.qtyCol] = {
          type: 'tableCell',
          attrs: { colspan: 1, rowspan: 1, colwidth: null, textAlign: 'right' },
          content: [{ type: 'paragraph', attrs: { textAlign: 'right' }, content: [{ type: 'text', text: '1' }] }],
        };
      }

      if (uomIdx >= 0 && uomIdx < colCount) {
        cells[uomIdx] = {
          type: 'tableCell',
          attrs: { colspan: 1, rowspan: 1, colwidth: null, textAlign: 'center' },
          content: [{ type: 'paragraph', attrs: { textAlign: 'center' }, content: [{ type: 'text', text: uom }] }],
        };
      }

      if (typeof roles.rateCol === 'number' && roles.rateCol < colCount) {
        cells[roles.rateCol] = {
          type: 'tableCell',
          attrs: { colspan: 1, rowspan: 1, colwidth: null, textAlign: 'right' },
          content: [{ type: 'paragraph', attrs: { textAlign: 'right' }, content: [{ type: 'text', text: formatMoney(rate) }] }],
        };
      }

      if (typeof roles.amountCol === 'number' && roles.amountCol < colCount) {
        cells[roles.amountCol] = {
          type: 'tableCell',
          attrs: { colspan: 1, rowspan: 1, colwidth: null, textAlign: 'right' },
          content: [{ type: 'paragraph', attrs: { textAlign: 'right' }, content: [{ type: 'text', text: formatMoney(rate) }] }],
        };
      }

      if (colCount >= 3 && typeof roles.rateCol !== 'number' && typeof roles.amountCol !== 'number') {
        cells[colCount - 1] = {
          type: 'tableCell',
          attrs: { colspan: 1, rowspan: 1, colwidth: null, textAlign: 'right' },
          content: [
            {
              type: 'paragraph',
              attrs: { textAlign: 'right' },
              content: [{ type: 'text', text: `${formatMoney(rate)} / ${uom}` }],
            },
          ],
        };
      }

      ed.chain()
        .focus()
        .command(({ tr, state }) => {
          let relOffset = 0;
          for (let r = 0; r < insertRowIndex; r++) {
            relOffset += tableNode.child(r).nodeSize;
          }
          const absInsertPos = tableStart + relOffset;
          const newRowNode = state.schema.nodeFromJSON({ type: 'tableRow', content: cells });
          tr.insert(absInsertPos, newRowNode);

          // Move cursor neatly into the newly inserted row
          const targetCellPos = Math.min(absInsertPos + 2, tr.doc.content.size - 1);
          tr.setSelection(TextSelection.near(tr.doc.resolve(targetCellPos)));
          return true;
        })
        .run();

      if (currentTableIsBoq.value) {
        recalculateActiveTable(true);
      }
      showStatus(`Inserted "${stock.item}" into new table row`, 'success');
      return;
    }
  }

  ed.chain()
    .focus()
    .insertContent({
      type: 'paragraph',
      content: [{ type: 'text', text: `${desc} — ${currencySymbol.value} ${formatMoney(rate)} / ${uom}` }],
    } as any)
    .run();
  showStatus(`Inserted "${stock.item}"`, 'success');
}

function replaceOrInsertContent(doc: ProseMirrorNode, mode: 'replace' | 'append') {
  if (!editor.value) return;
  if (mode === 'replace') {
    editor.value.commands.setContent(doc as any, { emitUpdate: true });
  } else {
    editor.value.chain().focus().insertContent((doc.content || []) as any).run();
  }
}

function parseRoleSelect(val: string): number | null {
  if (val === '') return null;
  const n = Number(val);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

const snippetTemplates = computed(() => props.templates.filter(t => t.scope === 'SNIPPET'));

const activeFontSizeLabel = computed(() => {
  if (!activeFontSizeKey.value) return '13.5px';
  return `${activeFontSizeKey.value}px`;
});

const sheetClasses = computed(() => {
  const base =
    'mx-auto bg-white dark:bg-zinc-900 inset-ring-1 inset-ring-slate-900/10 dark:inset-ring-white/10 shadow-sm flex flex-col transition-[max-width] duration-200';
  const width = canvasZoom.value === 'wide' ? 'max-w-none w-full' : 'max-w-[210mm] w-full';
  const zoomClass =
    canvasZoom.value === '85'
      ? 'canvas-zoom-85'
      : canvasZoom.value === '115'
        ? 'canvas-zoom-115'
        : 'canvas-zoom-100';
  const padding = props.fullHeight ? 'p-6 md:p-10 min-h-full rounded-sm' : 'p-6 min-h-[360px] rounded-xl';
  return `${base} ${width} ${zoomClass} ${padding}`;
});

defineExpose({
  insertStockItemIntoEditor,
  replaceOrInsertContent,
  recalculateActiveTable,
  runAutoSum: triggerAutoSum,
  getJSON: () => editor.value?.getJSON() as ProseMirrorNode,
});
</script>

<template>
  <div
    ref="editorRootRef"
    :class="
      fullHeight
        ? 'flex-1 min-h-0 h-full bg-white dark:bg-zinc-900 flex flex-col'
        : 'rounded-xl bg-white dark:bg-zinc-900 inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-800 shadow-sm flex flex-col'
    "
  >
    <!-- Enterprise Word / Spreadsheet Ribbon Toolbar -->
    <div
      v-if="!readonly && editor"
      ref="toolbarRootRef"
      class="relative z-20 shrink-0 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/95 dark:bg-zinc-950/95 px-2.5 py-1.5 space-y-1.5"
      :class="{ 'rounded-t-xl': !fullHeight }"
    >
      <!-- Row 1: Primary Formatting, Font Size, Colors, Alignment, Lists & Inserts -->
      <div class="flex flex-wrap items-center gap-1">
        <!-- Headings Group -->
        <div class="inline-flex items-center rounded-md bg-white dark:bg-zinc-900 p-0.5 inset-ring-1 inset-ring-slate-200/90 dark:inset-ring-zinc-800">
          <UButton size="xs" :variant="editor.isActive('heading', { level: 1 }) ? 'solid' : 'ghost'" color="neutral" label="H1" class="font-bold cursor-pointer" @click="editor.chain().focus().toggleHeading({ level: 1 }).run()" />
          <UButton size="xs" :variant="editor.isActive('heading', { level: 2 }) ? 'solid' : 'ghost'" color="neutral" label="H2" class="font-bold cursor-pointer" @click="editor.chain().focus().toggleHeading({ level: 2 }).run()" />
          <UButton size="xs" :variant="editor.isActive('heading', { level: 3 }) ? 'solid' : 'ghost'" color="neutral" label="H3" class="font-bold cursor-pointer" @click="editor.chain().focus().toggleHeading({ level: 3 }).run()" />
        </div>

        <!-- Font Size Stepper & Dropdown -->
        <div class="inline-flex items-center rounded-md bg-white dark:bg-zinc-900 inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-800">
          <button type="button" title="Decrease Font Size" class="h-7 w-5 inline-flex items-center justify-center rounded-l-md text-xs font-bold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer" @click="stepFontSize(-1)">−</button>
          <div class="relative">
            <button
              type="button"
              title="Font Size"
              class="h-7 inline-flex items-center gap-1 px-1.5 text-[11px] font-bold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer tabular-nums"
              @click="togglePopover('fontSize')"
            >
              <UIcon name="i-lucide-a-large-small" class="w-3.5 h-3.5 text-slate-500" />
              <span>{{ activeFontSizeLabel }}</span>
              <UIcon name="i-lucide-chevron-down" class="w-3 h-3 text-slate-400" />
            </button>

            <div
              v-if="activePopover === 'fontSize'"
              class="absolute left-0 mt-1.5 w-44 rounded-xl bg-white dark:bg-zinc-900 p-1.5 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-50 space-y-0.5"
            >
              <button
                type="button"
                class="w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                :class="!activeFontSizeKey ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-bold' : 'text-slate-600 dark:text-zinc-300'"
                @click="applyFontSize(null)"
              >
                <span>Reset Default</span>
                <span class="text-[10px] font-mono opacity-70">13.5px</span>
              </button>
              <div class="my-1 border-t border-slate-100 dark:border-zinc-800" />
              <button
                v-for="sz in QUOTATION_FONT_SIZES"
                :key="sz.key"
                type="button"
                class="w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                :class="activeFontSizeKey === sz.key ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-bold' : 'text-slate-700 dark:text-zinc-200'"
                @click="applyFontSize(sz.key)"
              >
                <span>{{ sz.label }}</span>
                <UIcon v-if="activeFontSizeKey === sz.key" name="i-lucide-check" class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <button type="button" title="Increase Font Size" class="h-7 w-5 inline-flex items-center justify-center rounded-r-md text-xs font-bold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer" @click="stepFontSize(1)">+</button>
        </div>

        <!-- Inline Text Marks, Highlight, Case & Color Group -->
        <div class="inline-flex items-center rounded-md bg-white dark:bg-zinc-900 p-0.5 inset-ring-1 inset-ring-slate-200/90 dark:inset-ring-zinc-800">
          <UButton size="xs" :variant="editor.isActive('bold') ? 'solid' : 'ghost'" color="neutral" label="B" title="Bold (Ctrl+B)" class="font-black cursor-pointer" @click="editor.chain().focus().toggleBold().run()" />
          <UButton size="xs" :variant="editor.isActive('italic') ? 'solid' : 'ghost'" color="neutral" label="I" title="Italic (Ctrl+I)" class="italic font-serif cursor-pointer" @click="editor.chain().focus().toggleItalic().run()" />
          <UButton size="xs" :variant="editor.isActive('underline') ? 'solid' : 'ghost'" color="neutral" label="U" title="Underline (Ctrl+U)" class="underline cursor-pointer" @click="editor.chain().focus().toggleUnderline().run()" />
          <UButton size="xs" :variant="editor.isActive('strike') ? 'solid' : 'ghost'" color="neutral" label="S" title="Strikethrough" class="line-through cursor-pointer" @click="editor.chain().focus().toggleStrike().run()" />
          <UButton size="xs" :variant="editor.isActive('superscript') ? 'solid' : 'ghost'" color="neutral" label="X²" title="Superscript" class="text-[10px] font-bold cursor-pointer" @click="editor.chain().focus().toggleSuperscript().run()" />
          <UButton size="xs" :variant="editor.isActive('subscript') ? 'solid' : 'ghost'" color="neutral" label="X₂" title="Subscript" class="text-[10px] font-bold cursor-pointer" @click="editor.chain().focus().toggleSubscript().run()" />
          <UButton size="xs" :variant="editor.isActive('code') ? 'solid' : 'ghost'" color="neutral" label="</>" title="Inline Code" class="font-mono text-[10px] cursor-pointer" @click="editor.chain().focus().toggleCode().run()" />

          <!-- Text Color Swatch Popover -->
          <div class="relative">
            <button
              type="button"
              title="Text Color"
              class="h-6 px-1.5 inline-flex flex-col items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              @click="togglePopover('textColor')"
            >
              <span class="text-[11px] font-black leading-none text-slate-800 dark:text-zinc-100">A</span>
              <span class="swatch-bar mt-0.5 h-1 w-3.5 rounded-full" :data-swatch-text="activeTextColorKey || 'default'" />
            </button>

            <div
              v-if="activePopover === 'textColor'"
              class="absolute left-0 mt-1.5 w-52 rounded-xl bg-white dark:bg-zinc-900 p-2.5 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-50 space-y-2"
            >
              <div class="flex items-center justify-between">
                <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Text Color</span>
                <button
                  type="button"
                  class="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                  @click="applyTextColor('default')"
                >
                  Reset
                </button>
              </div>
              <div class="grid grid-cols-5 gap-1.5">
                <button
                  v-for="sw in QUOTATION_TEXT_COLOR_PALETTE"
                  :key="sw.key"
                  type="button"
                  :title="sw.label"
                  class="swatch-dot h-7 w-full rounded-md inset-ring-1 inset-ring-slate-300 dark:inset-ring-zinc-600 hover:scale-105 transition-transform cursor-pointer flex items-center justify-center"
                  :class="{ 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-zinc-900': (activeTextColorKey || 'default') === sw.key }"
                  :data-swatch-text="sw.key"
                  @click="applyTextColor(sw.key)"
                >
                  <UIcon v-if="sw.key === 'default'" name="i-lucide-ban" class="w-3.5 h-3.5 text-slate-400" />
                </button>
              </div>
            </div>
          </div>

          <!-- Text Highlight Popover -->
          <div class="relative">
            <button
              type="button"
              title="Highlight Text"
              class="h-6 px-1.5 inline-flex flex-col items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              @click="togglePopover('highlight')"
            >
              <UIcon name="i-lucide-highlighter" class="w-3 h-3 text-slate-700 dark:text-zinc-200" />
              <span class="swatch-bar mt-0.5 h-1 w-3.5 rounded-full" :data-swatch-hl="activeHighlightKey || 'none'" />
            </button>

            <div
              v-if="activePopover === 'highlight'"
              class="absolute left-0 mt-1.5 w-52 rounded-xl bg-white dark:bg-zinc-900 p-2.5 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-50 space-y-2"
            >
              <div class="flex items-center justify-between">
                <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Highlight</span>
                <button type="button" class="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer" @click="applyHighlight('none')">None</button>
              </div>
              <div class="grid grid-cols-5 gap-1.5">
                <button
                  v-for="sw in QUOTATION_HIGHLIGHT_PALETTE"
                  :key="sw.key"
                  type="button"
                  :title="sw.label"
                  class="swatch-dot h-7 w-full rounded-md inset-ring-1 inset-ring-slate-300 dark:inset-ring-zinc-600 hover:scale-105 transition-transform cursor-pointer flex items-center justify-center"
                  :class="{ 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-zinc-900': (activeHighlightKey || 'none') === sw.key }"
                  :data-swatch-hl="sw.key"
                  @click="applyHighlight(sw.key)"
                >
                  <UIcon v-if="sw.key === 'none'" name="i-lucide-ban" class="w-3.5 h-3.5 text-slate-400" />
                </button>
              </div>
            </div>
          </div>

          <!-- Case Transform Popover -->
          <div class="relative">
            <button
              type="button"
              title="Transform Case (Selection)"
              class="h-6 px-1.5 inline-flex items-center justify-center rounded text-[10px] font-extrabold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              @click="togglePopover('caseMenu')"
            >
              Aa
            </button>
            <div
              v-if="activePopover === 'caseMenu'"
              class="absolute left-0 mt-1.5 w-40 rounded-xl bg-white dark:bg-zinc-900 p-1.5 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-50 space-y-0.5 text-xs"
            >
              <button type="button" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 font-semibold cursor-pointer" @click="applyCaseTransform('upper')">UPPERCASE</button>
              <button type="button" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 font-semibold cursor-pointer" @click="applyCaseTransform('lower')">lowercase</button>
              <button type="button" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 font-semibold cursor-pointer" @click="applyCaseTransform('title')">Title Case</button>
              <button type="button" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 font-semibold cursor-pointer" @click="applyCaseTransform('sentence')">Sentence case</button>
            </div>
          </div>

          <!-- Link Popover -->
          <div class="relative">
            <UButton
              size="xs"
              :variant="editor.isActive('link') ? 'solid' : 'ghost'"
              color="neutral"
              icon="i-lucide-link"
              title="Insert / Edit Link"
              class="cursor-pointer"
              @click="togglePopover('link')"
            />
            <div
              v-if="activePopover === 'link'"
              class="absolute left-0 mt-1.5 w-72 rounded-xl bg-white dark:bg-zinc-900 p-3 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-50 space-y-2"
            >
              <p class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Hyperlink URL</p>
              <input
                v-model="linkUrlInput"
                type="url"
                placeholder="https://example.com or mailto:..."
                class="w-full h-8 rounded-lg border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2.5 text-xs outline-none focus:border-blue-600"
                @keydown.enter.prevent="applyLink"
              />
              <div class="flex items-center justify-between gap-2">
                <UButton v-if="editor.isActive('link')" size="xs" color="error" variant="ghost" label="Remove" class="cursor-pointer" @click="removeLink" />
                <div class="ml-auto flex items-center gap-1.5">
                  <UButton size="xs" color="neutral" variant="outline" label="Cancel" class="cursor-pointer" @click="closePopovers" />
                  <UButton size="xs" color="primary" label="Apply" class="cursor-pointer" @click="applyLink" />
                </div>
              </div>
            </div>
          </div>

          <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-remove-formatting" title="Clear Formatting" class="cursor-pointer" @click="clearFormatting" />
        </div>

        <!-- Alignment Group (Left, Center, Right, Justify) -->
        <div class="inline-flex items-center rounded-md bg-white dark:bg-zinc-900 p-0.5 inset-ring-1 inset-ring-slate-200/90 dark:inset-ring-zinc-800">
          <UButton size="xs" :variant="activeAlign === 'left' ? 'solid' : 'ghost'" color="neutral" icon="i-lucide-align-left" title="Align Left" class="cursor-pointer" @click="setAlign('left')" />
          <UButton size="xs" :variant="activeAlign === 'center' ? 'solid' : 'ghost'" color="neutral" icon="i-lucide-align-center" title="Align Center" class="cursor-pointer" @click="setAlign('center')" />
          <UButton size="xs" :variant="activeAlign === 'right' ? 'solid' : 'ghost'" color="neutral" icon="i-lucide-align-right" title="Align Right" class="cursor-pointer" @click="setAlign('right')" />
          <UButton size="xs" :variant="activeAlign === 'justify' ? 'solid' : 'ghost'" color="neutral" icon="i-lucide-align-justify" title="Align Justify" class="cursor-pointer" @click="setAlign('justify')" />
        </div>

        <!-- Lists & Structure Group -->
        <div class="inline-flex items-center rounded-md bg-white dark:bg-zinc-900 p-0.5 inset-ring-1 inset-ring-slate-200/90 dark:inset-ring-zinc-800">
          <UButton size="xs" :variant="editor.isActive('bulletList') ? 'solid' : 'ghost'" color="neutral" icon="i-lucide-list" title="Bullet List" class="cursor-pointer" @click="editor.chain().focus().toggleBulletList().run()" />
          <UButton size="xs" :variant="editor.isActive('orderedList') ? 'solid' : 'ghost'" color="neutral" icon="i-lucide-list-ordered" title="Numbered List (1, a, i)" class="cursor-pointer" @click="editor.chain().focus().toggleOrderedList().run()" />
          <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-minus" title="Horizontal Divider" class="cursor-pointer" @click="editor.chain().focus().setHorizontalRule().run()" />
          <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-scissors-line-dashed" title="Insert Page Break" label="Break" class="cursor-pointer" @click="editor.chain().focus().insertContent({ type: 'pageBreak' }).run()" />
        </div>

        <!-- Visual Table Creator Popover -->
        <div class="relative">
          <UButton
            size="xs"
            :variant="activePopover === 'table' ? 'solid' : 'soft'"
            color="primary"
            icon="i-lucide-table"
            label="Table"
            class="cursor-pointer font-bold"
            @click="togglePopover('table')"
          />

          <div
            v-if="activePopover === 'table'"
            class="absolute left-0 mt-1.5 w-72 rounded-xl bg-white dark:bg-zinc-900 p-3 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-50 space-y-2.5 text-xs"
          >
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Insert Grid Table</span>
              <span class="font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                {{ gridHoverRows || newTableRows }} × {{ gridHoverCols || newTableCols }}
              </span>
            </div>

            <!-- Interactive 8x8 Hover Grid -->
            <div
              class="grid grid-cols-8 gap-1 p-1.5 rounded-lg bg-slate-50 dark:bg-zinc-950 inset-ring-1 inset-ring-slate-200/80 dark:inset-ring-zinc-800"
              @mouseleave="gridHoverRows = 0; gridHoverCols = 0"
            >
              <template v-for="r in 8" :key="r">
                <button
                  v-for="c in 8"
                  :key="`${r}-${c}`"
                  type="button"
                  :aria-label="`Insert ${r} by ${c} table`"
                  class="h-5 rounded-[3px] border transition-colors cursor-pointer"
                  :class="
                    r <= (gridHoverRows || 0) && c <= (gridHoverCols || 0)
                      ? 'bg-blue-500 border-blue-600'
                      : 'bg-white dark:bg-zinc-900 border-slate-300 dark:border-zinc-700 hover:border-blue-400'
                  "
                  @mouseenter="gridHoverRows = r; gridHoverCols = c"
                  @click="insertCustomTable(Math.max(2, r), c)"
                />
              </template>
            </div>

            <label class="inline-flex items-center gap-1.5 cursor-pointer select-none text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
              <input v-model="newTableBoqMode" type="checkbox" class="accent-blue-600 cursor-pointer" />
              <span>Enable BOQ Qty × Rate = Amount math</span>
            </label>

            <!-- Custom Exact Dimensions -->
            <div class="flex items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-zinc-800">
              <input v-model.number="newTableRows" type="number" min="2" max="30" aria-label="Rows" class="w-14 h-7 px-2 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs font-mono tabular-nums" />
              <span class="text-slate-400">×</span>
              <input v-model.number="newTableCols" type="number" min="1" max="12" aria-label="Columns" class="w-14 h-7 px-2 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs font-mono tabular-nums" />
              <UButton size="xs" color="primary" label="Create" class="ml-auto cursor-pointer" @click="insertCustomTable()" />
            </div>

            <!-- Domain Presets -->
            <div class="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-100 dark:border-zinc-800">
              <UButton size="xs" color="neutral" variant="soft" icon="i-lucide-layers" label="Panel BOQ" class="justify-center cursor-pointer font-bold" @click="insertPanelBoqTable" />
              <UButton size="xs" color="neutral" variant="soft" icon="i-lucide-grid-2x2" label="RPM Matrix" class="justify-center cursor-pointer font-bold" @click="insertMotorRateMatrix" />
            </div>
          </div>
        </div>

        <!-- Business Symbol Insert Toolbox Popover -->
        <div class="relative">
          <UButton
            size="xs"
            :variant="activePopover === 'symbols' ? 'solid' : 'outline'"
            color="neutral"
            label="Ω Symbols"
            title="Insert Business, Currency & Engineering Symbols"
            class="cursor-pointer font-bold"
            @click="togglePopover('symbols')"
          />

          <div
            v-if="activePopover === 'symbols'"
            class="absolute left-0 mt-1.5 w-80 rounded-xl bg-white dark:bg-zinc-900 p-3 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-50 space-y-2.5 text-xs"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Business Symbol Toolbox</span>
              <span class="text-[10px] text-slate-400">Click to insert</span>
            </div>

            <!-- Quick / Recent Strip -->
            <div class="flex flex-wrap items-center gap-1 pb-2 border-b border-slate-100 dark:border-zinc-800">
              <button
                v-for="ch in recentSymbols"
                :key="ch"
                type="button"
                class="h-7 min-w-7 px-1.5 rounded-md bg-blue-50/70 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold text-sm hover:bg-blue-100 dark:hover:bg-blue-900/70 cursor-pointer"
                @click="insertSymbol(ch)"
              >
                {{ ch }}
              </button>
            </div>

            <input
              v-model="symbolSearch"
              type="text"
              placeholder="Filter (e.g. rupee, ohm, degree, phase...)"
              class="w-full h-7 rounded-lg border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2.5 text-xs outline-none focus:border-blue-600"
            />

            <div class="max-h-60 overflow-y-auto space-y-2.5 pr-0.5">
              <div v-for="group in filteredSymbolGroups" :key="group.id" class="space-y-1">
                <p class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">{{ group.label }}</p>
                <div class="grid grid-cols-6 gap-1">
                  <button
                    v-for="sym in group.items"
                    :key="`${group.id}-${sym.char}`"
                    type="button"
                    :title="`${sym.name} (${sym.char})`"
                    class="h-8 rounded-md bg-slate-50 dark:bg-zinc-800/80 inset-ring-1 inset-ring-slate-200/80 dark:inset-ring-zinc-700 text-sm font-semibold text-slate-800 dark:text-zinc-100 hover:bg-blue-50 hover:text-blue-700 hover:inset-ring-blue-300 dark:hover:bg-blue-950/60 dark:hover:text-blue-300 transition-colors cursor-pointer"
                    @click="insertSymbol(sym.char)"
                  >
                    {{ sym.char }}
                  </button>
                </div>
              </div>
              <p v-if="filteredSymbolGroups.length === 0" class="py-4 text-center text-[11px] text-slate-400">
                No matching symbols found.
              </p>
            </div>
          </div>
        </div>

        <!-- Callout Box Popover -->
        <div class="relative">
          <UButton
            size="xs"
            :variant="activePopover === 'callouts' || inCalloutActive ? 'solid' : 'outline'"
            color="neutral"
            icon="i-lucide-message-square-warning"
            title="Insert Callout / Note Box"
            class="cursor-pointer"
            @click="togglePopover('callouts')"
          />
          <div
            v-if="activePopover === 'callouts'"
            class="absolute left-0 mt-1.5 w-48 rounded-xl bg-white dark:bg-zinc-900 p-1.5 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-50 space-y-0.5 text-xs"
          >
            <button type="button" class="w-full text-left px-2.5 py-1.5 rounded-lg text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 font-semibold cursor-pointer" @click="editor.chain().focus().insertQuotationCallout('info').run(); closePopovers()">Info Note</button>
            <button type="button" class="w-full text-left px-2.5 py-1.5 rounded-lg text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-semibold cursor-pointer" @click="editor.chain().focus().insertQuotationCallout('warning').run(); closePopovers()">Warning / Exclusion</button>
            <button type="button" class="w-full text-left px-2.5 py-1.5 rounded-lg text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold cursor-pointer" @click="editor.chain().focus().insertQuotationCallout('success').run(); closePopovers()">Approved / Compliance</button>
            <button type="button" class="w-full text-left px-2.5 py-1.5 rounded-lg text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold cursor-pointer" @click="editor.chain().focus().insertQuotationCallout('danger').run(); closePopovers()">Critical Notice</button>
          </div>
        </div>

        <!-- Excel, Image, Stock, AI, Snippets, Outline, Find -->
        <UButton size="xs" variant="soft" color="success" icon="i-lucide-file-spreadsheet" label="Excel" title="Import .xlsx / .xls (or Ctrl+V paste cells directly)" class="cursor-pointer font-bold" @click="excelInputRef?.click()" />
        <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-image" title="Insert Image (max 480 KB)" class="cursor-pointer" @click="imageInputRef?.click()" />
        <UButton size="xs" variant="soft" color="info" icon="i-lucide-package-plus" label="Stock (F2)" class="cursor-pointer font-bold" @click="emit('open-stock-picker')" />
        <UButton size="xs" variant="soft" color="secondary" icon="i-lucide-sparkles" label="AI" title="AI Structure Notes" class="cursor-pointer font-bold" @click="emit('open-ai-modal')" />

        <div v-if="outlineHeadings.length > 0" class="relative">
          <UButton size="xs" :variant="activePopover === 'outline' ? 'solid' : 'outline'" color="neutral" icon="i-lucide-list-tree" title="Jump to Heading (Document Outline)" class="cursor-pointer" @click="togglePopover('outline')" />
          <div
            v-if="activePopover === 'outline'"
            class="absolute right-0 sm:left-0 mt-1.5 w-60 rounded-xl bg-white dark:bg-zinc-900 p-1.5 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-50 space-y-0.5 max-h-64 overflow-y-auto text-xs"
          >
            <p class="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Document Outline</p>
            <button
              v-for="h in outlineHeadings"
              :key="h.pos"
              type="button"
              class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 truncate cursor-pointer"
              :class="h.level === 1 ? 'font-bold text-slate-900 dark:text-white' : h.level === 2 ? 'pl-4 font-semibold text-slate-700 dark:text-zinc-300' : 'pl-6 text-slate-500 dark:text-zinc-400'"
              @click="jumpToHeadingPos(h.pos)"
            >
              {{ h.text }}
            </button>
          </div>
        </div>

        <UButton size="xs" :variant="showFindBar ? 'solid' : 'ghost'" color="neutral" icon="i-lucide-search" title="Find & Replace (Ctrl+F)" class="cursor-pointer" @click="showFindBar ? closeFindBar() : openFindBar()" />

        <div v-if="snippetTemplates.length > 0" class="relative">
          <UButton size="xs" :variant="activePopover === 'snippets' ? 'solid' : 'outline'" color="neutral" icon="i-lucide-bookmark" label="Snippets" class="cursor-pointer" @click="togglePopover('snippets')" />
          <div
            v-if="activePopover === 'snippets'"
            class="absolute right-0 sm:left-0 mt-1.5 w-64 rounded-xl bg-white dark:bg-zinc-900 p-1.5 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-50 space-y-0.5 max-h-64 overflow-y-auto"
          >
            <button
              v-for="snip in snippetTemplates"
              :key="snip.id"
              type="button"
              class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              @click="insertSnippetContent(snip.body_doc)"
            >
              <span class="font-bold text-slate-800 dark:text-zinc-100 block truncate">{{ snip.name }}</span>
              <span class="text-[10px] text-slate-400 uppercase">{{ snip.category }}</span>
            </button>
          </div>
        </div>

        <!-- Undo / Redo -->
        <div class="ml-auto inline-flex items-center rounded-md bg-white dark:bg-zinc-900 p-0.5 inset-ring-1 inset-ring-slate-200/90 dark:inset-ring-zinc-800">
          <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-undo-2" title="Undo (Ctrl+Z)" :disabled="!editor.can().undo()" class="cursor-pointer" @click="editor.chain().focus().undo().run()" />
          <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-redo-2" title="Redo (Ctrl+Y)" :disabled="!editor.can().redo()" class="cursor-pointer" @click="editor.chain().focus().redo().run()" />
        </div>
      </div>

      <!-- Row 2: Contextual Table Bar (Rows, Cols, Cell Fill, Cell Text Color, Roles, AutoSum, BOQ Math) -->
      <div
        v-if="inTableActive"
        class="flex flex-wrap items-center gap-1 pt-1.5 border-t border-slate-200 dark:border-zinc-800"
      >
        <span class="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mr-1">
          <UIcon name="i-lucide-table-2" class="w-3.5 h-3.5" />
          <span>Table</span>
        </span>

        <UButton size="xs" variant="ghost" color="neutral" label="+ Row ↑" title="Insert Row Above" class="cursor-pointer" @click="runPmCommand(addRowBefore)" />
        <UButton size="xs" variant="ghost" color="neutral" label="+ Row ↓" title="Insert Row Below" class="cursor-pointer" @click="runPmCommand(addRowAfter)" />
        <UButton size="xs" variant="ghost" color="neutral" label="- Row" title="Delete Row" class="cursor-pointer" @click="runPmCommand(deleteRow)" />
        <UButton size="xs" variant="ghost" color="neutral" label="+ Col ←" title="Insert Column Left" class="cursor-pointer" @click="runPmCommand(addColumnBefore)" />
        <UButton size="xs" variant="ghost" color="neutral" label="+ Col →" title="Insert Column Right" class="cursor-pointer" @click="runPmCommand(addColumnAfter)" />
        <UButton size="xs" variant="ghost" color="neutral" label="- Col" title="Delete Column" class="cursor-pointer" @click="runPmCommand(deleteColumn)" />
        <UButton size="xs" variant="ghost" color="neutral" label="Merge" title="Merge Selected Cells" class="cursor-pointer" @click="runPmCommand(mergeCells)" />
        <UButton size="xs" variant="ghost" color="neutral" label="Split" title="Split Merged Cell" class="cursor-pointer" @click="runPmCommand(splitCell)" />
        <UButton size="xs" variant="ghost" color="neutral" label="Header" title="Toggle Header Row" class="cursor-pointer" @click="runPmCommand(toggleHeaderRow)" />
        <UButton size="xs" variant="ghost" color="neutral" label="Sort ↑" title="Sort Column Ascending" class="cursor-pointer" @click="handleTableSort('asc')" />
        <UButton size="xs" variant="ghost" color="neutral" label="Sort ↓" title="Sort Column Descending" class="cursor-pointer" @click="handleTableSort('desc')" />

        <span class="h-4 w-px bg-slate-200 dark:bg-zinc-700 mx-0.5" />

        <!-- Cell Fill Color Picker -->
        <div class="relative">
          <button
            type="button"
            title="Table Cell Background Fill (supports multi-cell selection)"
            class="h-6 px-2 inline-flex items-center gap-1.5 rounded-md bg-white dark:bg-zinc-900 inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 text-[11px] font-bold text-slate-700 dark:text-zinc-200 cursor-pointer"
            @click="togglePopover('cellBg')"
          >
            <UIcon name="i-lucide-paint-bucket" class="w-3.5 h-3.5 text-slate-500" />
            <span class="swatch-dot h-3 w-3 rounded-sm inset-ring-1 inset-ring-slate-300 dark:inset-ring-zinc-600" :data-swatch-bg="activeCellBgKey || 'none'" />
          </button>

          <div
            v-if="activePopover === 'cellBg'"
            class="absolute left-0 mt-1.5 w-56 rounded-xl bg-white dark:bg-zinc-900 p-2.5 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-50 space-y-2"
          >
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Cell Fill Color</span>
              <button type="button" class="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer" @click="applyCellBackground('none')">Clear</button>
            </div>
            <div class="grid grid-cols-3 gap-1.5">
              <button
                v-for="sw in QUOTATION_CELL_BG_PALETTE"
                :key="sw.key"
                type="button"
                class="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[10px] font-bold inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer"
                :class="{ 'ring-2 ring-blue-500': (activeCellBgKey || 'none') === sw.key }"
                @click="applyCellBackground(sw.key)"
              >
                <span class="swatch-dot h-3.5 w-3.5 shrink-0 rounded inset-ring-1 inset-ring-slate-300 dark:inset-ring-zinc-600" :data-swatch-bg="sw.key" />
                <span class="truncate text-slate-700 dark:text-zinc-200">{{ sw.label.split(' ').pop() }}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Cell Text Color Picker -->
        <div class="relative">
          <button
            type="button"
            title="Table Cell Text Color (supports multi-cell selection)"
            class="h-6 px-2 inline-flex items-center gap-1.5 rounded-md bg-white dark:bg-zinc-900 inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 text-[11px] font-bold text-slate-700 dark:text-zinc-200 cursor-pointer"
            @click="togglePopover('cellTextColor')"
          >
            <span class="text-[11px] font-black">Cell A</span>
            <span class="swatch-dot h-3 w-3 rounded-full inset-ring-1 inset-ring-slate-300 dark:inset-ring-zinc-600" :data-swatch-text="activeCellTextColorKey || 'default'" />
          </button>

          <div
            v-if="activePopover === 'cellTextColor'"
            class="absolute left-0 mt-1.5 w-52 rounded-xl bg-white dark:bg-zinc-900 p-2.5 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-50 space-y-2"
          >
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Cell Text Color</span>
              <button type="button" class="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer" @click="applyCellTextColor('default')">Reset</button>
            </div>
            <div class="grid grid-cols-5 gap-1.5">
              <button
                v-for="sw in QUOTATION_TEXT_COLOR_PALETTE"
                :key="sw.key"
                type="button"
                :title="sw.label"
                class="swatch-dot h-7 w-full rounded-md inset-ring-1 inset-ring-slate-300 dark:inset-ring-zinc-600 hover:scale-105 transition-transform cursor-pointer flex items-center justify-center"
                :class="{ 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-zinc-900': (activeCellTextColorKey || 'default') === sw.key }"
                :data-swatch-text="sw.key"
                @click="applyCellTextColor(sw.key)"
              >
                <UIcon v-if="sw.key === 'default'" name="i-lucide-ban" class="w-3.5 h-3.5 text-slate-400" />
              </button>
            </div>
          </div>
        </div>

        <span class="h-4 w-px bg-slate-200 dark:bg-zinc-700 mx-0.5" />

        <!-- Row Semantic Roles -->
        <UButton
          size="xs"
          :variant="activeRowRole === 'section_header' ? 'solid' : 'soft'"
          :color="activeRowRole === 'section_header' ? 'primary' : 'neutral'"
          label="Section Row"
          title="Mark row as Item Group / Section Header (excluded from math)"
          class="cursor-pointer"
          @click="toggleRowRole('section_header')"
        />
        <UButton
          size="xs"
          :variant="activeRowRole === 'total_row' ? 'solid' : 'soft'"
          :color="activeRowRole === 'total_row' ? 'primary' : 'neutral'"
          label="Total Row"
          title="Mark row as Table Subtotal / Total Row"
          class="cursor-pointer"
          @click="toggleRowRole('total_row')"
        />

        <!-- Excel-Style AutoSum -->
        <UButton
          size="xs"
          variant="soft"
          color="warning"
          icon="i-lucide-sigma"
          label="AutoSum"
          title="Excel AutoSum for selected rows/cells or active column (Alt + =)"
          class="cursor-pointer font-bold"
          @click="triggerAutoSum"
        />

        <!-- BOQ Row Math Config & Recalc -->
        <UButton
          size="xs"
          :variant="showColRoleBar ? 'solid' : 'soft'"
          :color="currentTableIsBoq ? 'success' : 'neutral'"
          icon="i-lucide-calculator"
          label="Row Math"
          class="cursor-pointer font-bold"
          @click="showColRoleBar = !showColRoleBar"
        />
        <UButton
          v-if="currentTableIsBoq"
          size="xs"
          variant="solid"
          color="success"
          icon="i-lucide-refresh-cw"
          label="Recalc"
          title="Recalculate Qty × Rate (- Disc %) = Amount"
          class="cursor-pointer font-bold"
          @click="recalculateActiveTable(false)"
        />

        <UButton size="xs" variant="ghost" color="error" icon="i-lucide-trash-2" title="Delete Entire Table" class="cursor-pointer ml-auto" @click="runPmCommand(deleteTable)" />
      </div>

      <!-- Row 3: Human-Readable BOQ Column Role Mapping Bar -->
      <div
        v-if="inTableActive && showColRoleBar"
        class="flex flex-wrap items-center gap-2 rounded-lg bg-indigo-50/75 dark:bg-indigo-950/35 px-2.5 py-2 inset-ring-1 inset-ring-indigo-200/80 dark:inset-ring-indigo-800/60 text-xs"
      >
        <span class="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">BOQ Columns:</span>

        <label class="inline-flex items-center gap-1">
          <span class="text-[10px] font-bold text-slate-600 dark:text-zinc-300">Desc</span>
          <select
            :value="activeColRoles.descCol ?? ''"
            class="h-6 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 text-[11px] font-semibold"
            @change="activeColRoles.descCol = parseRoleSelect(($event.target as HTMLSelectElement).value) ?? 0"
          >
            <option v-for="col in activeTableHeaders" :key="`desc-${col.index}`" :value="col.index">{{ col.label }}</option>
          </select>
        </label>

        <label class="inline-flex items-center gap-1">
          <span class="text-[10px] font-bold text-slate-600 dark:text-zinc-300">Qty</span>
          <select
            :value="activeColRoles.qtyCol ?? ''"
            class="h-6 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 text-[11px] font-semibold"
            @change="activeColRoles.qtyCol = parseRoleSelect(($event.target as HTMLSelectElement).value)"
          >
            <option value="">None</option>
            <option v-for="col in activeTableHeaders" :key="`qty-${col.index}`" :value="col.index">{{ col.label }}</option>
          </select>
        </label>

        <label class="inline-flex items-center gap-1">
          <span class="text-[10px] font-bold text-slate-600 dark:text-zinc-300">Rate</span>
          <select
            :value="activeColRoles.rateCol ?? ''"
            class="h-6 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 text-[11px] font-semibold"
            @change="activeColRoles.rateCol = parseRoleSelect(($event.target as HTMLSelectElement).value)"
          >
            <option value="">None</option>
            <option v-for="col in activeTableHeaders" :key="`rate-${col.index}`" :value="col.index">{{ col.label }}</option>
          </select>
        </label>

        <label class="inline-flex items-center gap-1">
          <span class="text-[10px] font-bold text-slate-600 dark:text-zinc-300">Disc %</span>
          <select
            :value="activeColRoles.discCol ?? ''"
            class="h-6 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 text-[11px] font-semibold"
            @change="activeColRoles.discCol = parseRoleSelect(($event.target as HTMLSelectElement).value)"
          >
            <option value="">None</option>
            <option v-for="col in activeTableHeaders" :key="`disc-${col.index}`" :value="col.index">{{ col.label }}</option>
          </select>
        </label>

        <label class="inline-flex items-center gap-1">
          <span class="text-[10px] font-bold text-slate-600 dark:text-zinc-300">Amount</span>
          <select
            :value="activeColRoles.amountCol ?? ''"
            class="h-6 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 text-[11px] font-semibold"
            @change="activeColRoles.amountCol = parseRoleSelect(($event.target as HTMLSelectElement).value)"
          >
            <option value="">None</option>
            <option v-for="col in activeTableHeaders" :key="`amt-${col.index}`" :value="col.index">{{ col.label }}</option>
          </select>
        </label>

        <label class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-zinc-300 cursor-pointer">
          <input v-model="autoRecalcBoq" type="checkbox" class="accent-emerald-600 cursor-pointer" />
          <span>Auto-calc</span>
        </label>

        <div class="ml-auto flex items-center gap-1.5">
          <UButton size="xs" color="primary" label="Apply & Calculate" class="cursor-pointer font-bold" @click="applyBoqRolesAndRecalc" />
          <UButton v-if="currentTableIsBoq" size="xs" color="neutral" variant="outline" label="Plain Table" class="cursor-pointer" @click="disableBoqModeOnActiveTable" />
        </div>
      </div>

      <!-- Contextual Selection Mini-Bar -->
      <div
        v-if="hasTextSelection && !inTableActive && !imageSelected"
        class="flex flex-wrap items-center gap-1 pt-1.5 border-t border-slate-200/80 dark:border-zinc-800 text-[11px]"
      >
        <span class="text-[10px] font-black uppercase tracking-wider text-cyan-600 dark:text-cyan-400 mr-1">Selection ({{ selectedWordCount }}w):</span>
        <UButton size="xs" variant="soft" color="neutral" label="Bold" class="cursor-pointer" @click="editor.chain().focus().toggleBold().run()" />
        <UButton size="xs" variant="soft" color="neutral" label="Italic" class="cursor-pointer" @click="editor.chain().focus().toggleItalic().run()" />
        <UButton size="xs" variant="soft" color="neutral" label="Highlight" class="cursor-pointer" @click="applyHighlight('yellow')" />
        <UButton size="xs" variant="soft" color="neutral" label="UPPER" class="cursor-pointer" @click="applyCaseTransform('upper')" />
        <UButton size="xs" variant="soft" color="neutral" label="Title" class="cursor-pointer" @click="applyCaseTransform('title')" />
        <UButton size="xs" variant="soft" color="neutral" label="Link" class="cursor-pointer" @click="togglePopover('link')" />
      </div>

      <!-- Contextual Image Bar -->
      <div
        v-if="imageSelected"
        class="flex flex-wrap items-center gap-1 pt-1.5 border-t border-slate-200/80 dark:border-zinc-800 text-[11px]"
      >
        <span class="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mr-1">Image:</span>
        <UButton
          v-for="w in (['25', '50', '75', '100'] as QuotationImageWidth[])"
          :key="`iw-${w}`"
          size="xs"
          :variant="activeImageAttrs.widthPct === w ? 'solid' : 'soft'"
          :color="activeImageAttrs.widthPct === w ? 'primary' : 'neutral'"
          :label="`${w}%`"
          class="cursor-pointer"
          @click="updateImageAttr({ widthPct: w })"
        />
        <span class="h-3.5 w-px bg-slate-300 dark:bg-zinc-700 mx-0.5" />
        <UButton
          v-for="al in (['left', 'center', 'right'] as QuotationImageAlign[])"
          :key="`ia-${al}`"
          size="xs"
          :variant="activeImageAttrs.align === al ? 'solid' : 'soft'"
          :color="activeImageAttrs.align === al ? 'primary' : 'neutral'"
          :label="al.charAt(0).toUpperCase() + al.slice(1)"
          class="cursor-pointer"
          @click="updateImageAttr({ align: al })"
        />
        <UButton size="xs" variant="ghost" color="error" icon="i-lucide-trash-2" label="Remove" class="ml-auto cursor-pointer" @click="editor.chain().focus().deleteSelection().run()" />
      </div>

      <!-- Contextual Callout Switcher -->
      <div
        v-if="inCalloutActive && !inTableActive && !imageSelected"
        class="flex flex-wrap items-center gap-1 pt-1.5 border-t border-slate-200/80 dark:border-zinc-800 text-[11px]"
      >
        <span class="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mr-1">Callout Style:</span>
        <UButton
          v-for="t in (['info', 'warning', 'success', 'danger'] as QuotationCalloutTone[])"
          :key="`ct-${t}`"
          size="xs"
          :variant="activeCalloutTone === t ? 'solid' : 'soft'"
          :color="activeCalloutTone === t ? 'primary' : 'neutral'"
          :label="t.charAt(0).toUpperCase() + t.slice(1)"
          class="cursor-pointer"
          @click="editor.chain().focus().setQuotationCalloutTone(t).run()"
        />
      </div>

      <!-- Inline Feedback Banner -->
      <p
        v-if="statusHint"
        class="text-[11px] font-semibold px-1 flex items-center gap-1.5"
        :class="
          statusTone === 'warning'
            ? 'text-amber-700 dark:text-amber-400'
            : statusTone === 'info'
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-emerald-600 dark:text-emerald-400'
        "
      >
        <UIcon :name="statusTone === 'warning' ? 'i-lucide-alert-circle' : 'i-lucide-check-circle-2'" class="w-3.5 h-3.5 shrink-0" />
        <span>{{ statusHint }}</span>
      </p>
    </div>

    <!-- Hidden File Inputs -->
    <input ref="excelInputRef" type="file" accept=".xlsx,.xls" class="hidden" @change="handleExcelUpload" />
    <input ref="imageInputRef" type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden" @change="handleImageUpload" />

    <!-- Paper-Fidelity Document Canvas -->
    <div
      class="relative"
      :class="
        fullHeight
          ? 'p-4 md:p-6 bg-slate-100/85 dark:bg-zinc-950/75 flex-1 min-h-0 overflow-y-auto'
          : 'p-4 md:p-6 bg-slate-100/75 dark:bg-zinc-950/50 flex-1 overflow-y-auto'
      "
    >
      <!-- Inline Live Regex Find & Replace Bar -->
      <div
        v-if="!readonly && showFindBar"
        class="sticky top-2 ml-auto mb-3 z-30 w-84 max-w-full rounded-2xl border border-slate-200 dark:border-zinc-700 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md p-3 shadow-xl space-y-2 text-xs"
      >
        <div class="flex items-center gap-1.5">
          <input
            v-model="findQuery"
            data-q-find-input
            type="text"
            placeholder="Find in quotation…"
            class="h-7 flex-1 rounded-lg border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-xs outline-none focus:border-blue-600"
            @keydown.enter.prevent="stepSearch(1)"
          />
          <span class="font-mono text-[10px] font-bold text-slate-500 min-w-11 text-center tabular-nums">
            {{ searchState.matches.length > 0 ? `${searchState.activeIndex + 1}/${searchState.matches.length}` : '0/0' }}
          </span>
          <button type="button" title="Previous match" class="h-7 px-2 rounded-md border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer" @click="stepSearch(-1)">↑</button>
          <button type="button" title="Next match" class="h-7 px-2 rounded-md border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer" @click="stepSearch(1)">↓</button>
          <button type="button" title="Close" class="h-7 px-2 rounded-md border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer" @click="closeFindBar">✕</button>
        </div>
        <div class="flex items-center gap-1.5">
          <input
            v-model="replaceQuery"
            type="text"
            placeholder="Replace with…"
            class="h-7 flex-1 rounded-lg border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-xs outline-none focus:border-blue-600"
            @keydown.enter.prevent="replaceOneMatch"
          />
          <button type="button" class="h-7 px-2.5 rounded-md bg-slate-100 dark:bg-zinc-800 font-bold hover:bg-slate-200 dark:hover:bg-zinc-700 cursor-pointer" @click="replaceOneMatch">One</button>
          <button type="button" class="h-7 px-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold hover:bg-emerald-100 cursor-pointer" @click="replaceAllMatches">All</button>
        </div>
        <div class="flex items-center gap-1.5 text-[10px] font-bold">
          <button type="button" class="px-2 py-0.5 rounded border cursor-pointer" :class="findMatchCase ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300'" title="Match Case" @click="findMatchCase = !findMatchCase">Aa</button>
          <button type="button" class="px-2 py-0.5 rounded border cursor-pointer" :class="findWholeWord ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300'" title="Whole Word" @click="findWholeWord = !findWholeWord">W</button>
          <button type="button" class="px-2 py-0.5 rounded border font-mono cursor-pointer" :class="findUseRegex ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300'" title="Regular Expression" @click="findUseRegex = !findUseRegex">.*</button>
          <span v-if="searchState.error" class="text-rose-600 truncate">{{ searchState.error }}</span>
        </div>
      </div>

      <!-- Slash Command Palette ("/") -->
      <div
        v-if="!readonly && slashOpen && filteredSlashCommands.length > 0"
        class="sticky top-2 z-30 w-76 max-w-full max-h-72 overflow-y-auto rounded-2xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-1.5 shadow-2xl space-y-0.5 mb-2"
      >
        <div class="flex items-center justify-between px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
          <span>Slash Commands {{ slashQuery ? `/${slashQuery}` : '' }}</span>
          <span>↑↓ ↵</span>
        </div>
        <button
          v-for="(cmd, idx) in filteredSlashCommands"
          :key="cmd.id"
          type="button"
          class="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition cursor-pointer"
          :class="idx === slashSelectedIndex ? 'bg-blue-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-100'"
          @mousedown.prevent="executeSlashCommand(cmd.id)"
        >
          <UIcon :name="cmd.icon" class="w-4 h-4 shrink-0" :class="idx === slashSelectedIndex ? 'text-white' : 'text-blue-600 dark:text-blue-400'" />
          <div class="min-w-0 flex-1">
            <p class="text-xs font-bold truncate">{{ cmd.label }}</p>
            <p class="text-[10px] truncate" :class="idx === slashSelectedIndex ? 'text-blue-100' : 'text-slate-500 dark:text-zinc-400'">{{ cmd.description }}</p>
          </div>
        </button>
      </div>

      <div :class="sheetClasses">
        <EditorContent :editor="editor" class="quotation-prosemirror flex-1 flex flex-col" />
      </div>
    </div>

    <!-- Bottom Telemetry & Canvas Zoom Footer -->
    <footer
      v-if="!readonly"
      class="shrink-0 h-7 px-3 border-t border-slate-200 dark:border-zinc-800 bg-slate-50/90 dark:bg-zinc-950/90 flex items-center justify-between gap-3 text-[10px] font-semibold text-slate-500 dark:text-zinc-400"
      :class="{ 'rounded-b-xl': !fullHeight }"
    >
      <div class="flex items-center gap-3 tabular-nums">
        <span>{{ wordCount }} words</span>
        <span>{{ tableCount }} {{ tableCount === 1 ? 'table' : 'tables' }}</span>
        <span
          v-if="inTableActive"
          class="hidden sm:inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider"
          :class="
            currentTableIsBoq
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'bg-slate-200/70 text-slate-600 dark:bg-zinc-800 dark:text-zinc-300'
          "
        >
          {{ currentTableIsBoq ? (autoRecalcBoq ? 'BOQ Auto-Math ON' : 'BOQ Manual Math') : 'Plain / Rate Table' }}
        </span>
        <span v-if="inTableActive" class="hidden md:inline text-slate-400">Tip: Select rows &amp; press <kbd class="px-1 rounded bg-slate-200 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-mono">Alt+=</kbd> for AutoSum</span>

        <button
          v-if="showTermsButton"
          type="button"
          title="Configure Terms & Conditions (prints in PDF, DOCX & Excel)"
          class="inline-flex items-center gap-1.5 rounded px-2 py-0.5 transition-colors cursor-pointer"
          :class="
            activeTermsCount > 0
              ? 'bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60 inset-ring-1 inset-ring-blue-200 dark:inset-ring-blue-800/70'
              : 'text-slate-600 hover:bg-slate-200/80 dark:text-zinc-300 dark:hover:bg-zinc-800'
          "
          @click="emit('open-terms')"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="w-3.5 h-3.5 shrink-0"
            aria-hidden="true"
          >
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <path d="m9 15 2 2 4-4" />
          </svg>
          <span class="font-bold">T&amp;C</span>
          <span
            class="rounded-full px-1.5 py-0 text-[9px] font-extrabold tabular-nums"
            :class="
              activeTermsCount > 0
                ? 'bg-blue-600 text-white'
                : 'bg-slate-200 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400'
            "
          >
            {{ activeTermsCount }}
          </span>
        </button>
      </div>

      <div class="inline-flex items-center gap-1">
        <button
          v-if="fullHeight"
          type="button"
          title="Toggle Zen Focus Mode"
          class="px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer mr-1"
          :class="zenMode ? 'bg-cyan-500 text-slate-950' : 'text-slate-500 hover:bg-slate-200/80 dark:text-zinc-400 dark:hover:bg-zinc-800'"
          @click="emit('toggle-zen')"
        >
          {{ zenMode ? 'Exit Zen' : 'Zen' }}
        </button>
        <button
          v-for="z in (['85', '100', '115', 'wide'] as CanvasZoomMode[])"
          :key="z"
          type="button"
          class="px-1.5 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer"
          :class="
            canvasZoom === z
              ? 'bg-blue-600 text-white'
              : 'text-slate-500 hover:bg-slate-200/80 dark:text-zinc-400 dark:hover:bg-zinc-800'
          "
          @click="canvasZoom = z"
        >
          {{ z === 'wide' ? 'Fit' : `${z}%` }}
        </button>
      </div>
    </footer>
  </div>
</template>

<style scoped>
/* Canvas Zoom Presets (CSP-safe, compatible across all Tailwind v4.x builds) */
.canvas-zoom-85 {
  zoom: 0.85;
}
.canvas-zoom-100 {
  zoom: 1;
}
.canvas-zoom-115 {
  zoom: 1.15;
}

/* Swatch Palette Previews (Zero inline style attributes) */
.swatch-dot[data-swatch-bg='none'] { background: transparent; }
.swatch-dot[data-swatch-bg='snow'] { background: #f8fafc; }
.swatch-dot[data-swatch-bg='slate'] { background: #e2e8f0; }
.swatch-dot[data-swatch-bg='blue'] { background: #dbeafe; }
.swatch-dot[data-swatch-bg='indigo'] { background: #e0e7ff; }
.swatch-dot[data-swatch-bg='emerald'] { background: #d1fae5; }
.swatch-dot[data-swatch-bg='amber'] { background: #fef3c7; }
.swatch-dot[data-swatch-bg='rose'] { background: #ffe4e6; }
.swatch-dot[data-swatch-bg='navy'] { background: #0f172a; }

.swatch-dot[data-swatch-text='default'],
.swatch-bar[data-swatch-text='default'] { background: #94a3b8; }
.swatch-dot[data-swatch-text='slate'],
.swatch-bar[data-swatch-text='slate'] { background: #0f172a; }
.swatch-dot[data-swatch-text='muted'],
.swatch-bar[data-swatch-text='muted'] { background: #64748b; }
.swatch-dot[data-swatch-text='blue'],
.swatch-bar[data-swatch-text='blue'] { background: #1d4ed8; }
.swatch-dot[data-swatch-text='indigo'],
.swatch-bar[data-swatch-text='indigo'] { background: #4338ca; }
.swatch-dot[data-swatch-text='emerald'],
.swatch-bar[data-swatch-text='emerald'] { background: #047857; }
.swatch-dot[data-swatch-text='amber'],
.swatch-bar[data-swatch-text='amber'] { background: #b45309; }
.swatch-dot[data-swatch-text='rose'],
.swatch-bar[data-swatch-text='rose'] { background: #be123c; }
.swatch-dot[data-swatch-text='purple'],
.swatch-bar[data-swatch-text='purple'] { background: #6d28d9; }
.swatch-dot[data-swatch-text='white'],
.swatch-bar[data-swatch-text='white'] { background: #ffffff; }

.swatch-dot[data-swatch-hl='none'],
.swatch-bar[data-swatch-hl='none'] { background: #cbd5e1; }
.swatch-dot[data-swatch-hl='yellow'],
.swatch-bar[data-swatch-hl='yellow'] { background: #fef08a; }
.swatch-dot[data-swatch-hl='amber'],
.swatch-bar[data-swatch-hl='amber'] { background: #fde68a; }
.swatch-dot[data-swatch-hl='emerald'],
.swatch-bar[data-swatch-hl='emerald'] { background: #bbf7d0; }
.swatch-dot[data-swatch-hl='cyan'],
.swatch-bar[data-swatch-hl='cyan'] { background: #a5f3fc; }
.swatch-dot[data-swatch-hl='blue'],
.swatch-bar[data-swatch-hl='blue'] { background: #bfdbfe; }
.swatch-dot[data-swatch-hl='purple'],
.swatch-bar[data-swatch-hl='purple'] { background: #e9d5ff; }
.swatch-dot[data-swatch-hl='rose'],
.swatch-bar[data-swatch-hl='rose'] { background: #fecdd3; }
.swatch-dot[data-swatch-hl='slate'],
.swatch-bar[data-swatch-hl='slate'] { background: #e2e8f0; }

/* ProseMirror Document Typography & Layout */
.quotation-prosemirror {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.quotation-prosemirror :deep(.ProseMirror) {
  outline: none;
  flex: 1;
  min-height: 320px;
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--color-slate-800, #1e293b);
}
.dark .quotation-prosemirror :deep(.ProseMirror) {
  color: var(--color-zinc-200, #e4e4e7);
}
.quotation-prosemirror :deep(h1) {
  font-size: 1.5rem;
  font-weight: 800;
  margin: 0.75rem 0 0.4rem;
}
.quotation-prosemirror :deep(h2) {
  font-size: 1.2rem;
  font-weight: 800;
  margin: 0.75rem 0 0.35rem;
}
.quotation-prosemirror :deep(h3) {
  font-size: 1.02rem;
  font-weight: 700;
  margin: 0.65rem 0 0.3rem;
}
.quotation-prosemirror :deep(p) {
  margin: 0.25rem 0 0.45rem;
}
.quotation-prosemirror :deep(a) {
  color: var(--color-blue-600, #2563eb);
  text-decoration: underline;
  cursor: pointer;
}
.dark .quotation-prosemirror :deep(a) {
  color: var(--color-blue-400, #60a5fa);
}
.quotation-prosemirror :deep(ul) {
  list-style-type: disc;
  padding-left: 1.5rem;
  margin: 0.35rem 0;
}
.quotation-prosemirror :deep(ol) {
  list-style-type: decimal;
  padding-left: 1.5rem;
  margin: 0.35rem 0;
}
.quotation-prosemirror :deep(ol ol) {
  list-style-type: lower-alpha;
}

/* CSP-Safe Text Alignment (Including Justify) */
.quotation-prosemirror :deep([data-text-align='left']) { text-align: left; }
.quotation-prosemirror :deep([data-text-align='center']) { text-align: center; }
.quotation-prosemirror :deep([data-text-align='right']) { text-align: right; font-variant-numeric: tabular-nums; }
.quotation-prosemirror :deep([data-text-align='justify']) { text-align: justify; }

/* CSP-Safe Font Sizes */
.quotation-prosemirror :deep([data-font-size='10']) { font-size: 10px; }
.quotation-prosemirror :deep([data-font-size='11']) { font-size: 11px; }
.quotation-prosemirror :deep([data-font-size='12']) { font-size: 12px; }
.quotation-prosemirror :deep([data-font-size='13.5']) { font-size: 13.5px; }
.quotation-prosemirror :deep([data-font-size='15']) { font-size: 15px; }
.quotation-prosemirror :deep([data-font-size='18']) { font-size: 18px; }
.quotation-prosemirror :deep([data-font-size='22']) { font-size: 22px; }
.quotation-prosemirror :deep([data-font-size='26']) { font-size: 26px; }

/* CSP-Safe Inline & Cell Text Colors */
.quotation-prosemirror :deep([data-text-color='slate']),
.quotation-prosemirror :deep([data-cell-text-color='slate']) { color: #0f172a; }
.quotation-prosemirror :deep([data-text-color='muted']),
.quotation-prosemirror :deep([data-cell-text-color='muted']) { color: #64748b; }
.quotation-prosemirror :deep([data-text-color='blue']),
.quotation-prosemirror :deep([data-cell-text-color='blue']) { color: #1d4ed8; }
.quotation-prosemirror :deep([data-text-color='indigo']),
.quotation-prosemirror :deep([data-cell-text-color='indigo']) { color: #4338ca; }
.quotation-prosemirror :deep([data-text-color='emerald']),
.quotation-prosemirror :deep([data-cell-text-color='emerald']) { color: #047857; }
.quotation-prosemirror :deep([data-text-color='amber']),
.quotation-prosemirror :deep([data-cell-text-color='amber']) { color: #b45309; }
.quotation-prosemirror :deep([data-text-color='rose']),
.quotation-prosemirror :deep([data-cell-text-color='rose']) { color: #be123c; }
.quotation-prosemirror :deep([data-text-color='purple']),
.quotation-prosemirror :deep([data-cell-text-color='purple']) { color: #6d28d9; }
.quotation-prosemirror :deep([data-text-color='white']),
.quotation-prosemirror :deep([data-cell-text-color='white']) { color: #ffffff; }

.dark .quotation-prosemirror :deep([data-text-color='slate']),
.dark .quotation-prosemirror :deep([data-cell-text-color='slate']) { color: #f8fafc; }
.dark .quotation-prosemirror :deep([data-text-color='blue']),
.dark .quotation-prosemirror :deep([data-cell-text-color='blue']) { color: #60a5fa; }
.dark .quotation-prosemirror :deep([data-text-color='indigo']),
.dark .quotation-prosemirror :deep([data-cell-text-color='indigo']) { color: #818cf8; }
.dark .quotation-prosemirror :deep([data-text-color='emerald']),
.dark .quotation-prosemirror :deep([data-cell-text-color='emerald']) { color: #34d399; }
.dark .quotation-prosemirror :deep([data-text-color='amber']),
.dark .quotation-prosemirror :deep([data-cell-text-color='amber']) { color: #fbbf24; }
.dark .quotation-prosemirror :deep([data-text-color='rose']),
.dark .quotation-prosemirror :deep([data-cell-text-color='rose']) { color: #fb7185; }
.dark .quotation-prosemirror :deep([data-text-color='purple']),
.dark .quotation-prosemirror :deep([data-cell-text-color='purple']) { color: #a78bfa; }

/* Tables */
.quotation-prosemirror :deep(.tableWrapper) {
  overflow-x: auto;
  margin: 0.75rem 0;
  width: 100%;
}
.quotation-prosemirror :deep(table) {
  border-collapse: collapse;
  table-layout: fixed;
  width: 100%;
  margin: 0;
  border: 1px solid var(--color-slate-300, #cbd5e1);
}
.dark .quotation-prosemirror :deep(table) {
  border-color: var(--color-zinc-700, #3f3f46);
}
.quotation-prosemirror :deep(th),
.quotation-prosemirror :deep(td) {
  border: 1px solid var(--color-slate-300, #cbd5e1);
  padding: 6px 8px;
  vertical-align: top;
  box-sizing: border-box;
  min-width: 56px;
  position: relative;
}
.quotation-prosemirror :deep(th p),
.quotation-prosemirror :deep(td p) {
  margin: 0;
}
.dark .quotation-prosemirror :deep(th),
.dark .quotation-prosemirror :deep(td) {
  border-color: var(--color-zinc-700, #3f3f46);
}
.quotation-prosemirror :deep(th) {
  background: var(--color-slate-900, #0f172a);
  color: #ffffff;
  font-weight: 700;
  font-size: 12px;
}

/* CSP-Safe Cell Backgrounds (Light + Dark Modes) */
.quotation-prosemirror :deep([data-cell-bg='snow']) { background: #f8fafc; }
.quotation-prosemirror :deep([data-cell-bg='slate']) { background: #f1f5f9; }
.quotation-prosemirror :deep([data-cell-bg='blue']) { background: #eff6ff; }
.quotation-prosemirror :deep([data-cell-bg='indigo']) { background: #eef2ff; }
.quotation-prosemirror :deep([data-cell-bg='emerald']) { background: #ecfdf5; }
.quotation-prosemirror :deep([data-cell-bg='amber']) { background: #fffbeb; }
.quotation-prosemirror :deep([data-cell-bg='rose']) { background: #fff1f2; }
.quotation-prosemirror :deep([data-cell-bg='navy']) { background: #0f172a; color: #ffffff; }

.dark .quotation-prosemirror :deep([data-cell-bg='snow']) { background: #1f1f23; }
.dark .quotation-prosemirror :deep([data-cell-bg='slate']) { background: #27272a; }
.dark .quotation-prosemirror :deep([data-cell-bg='blue']) { background: rgba(30, 58, 138, 0.35); }
.dark .quotation-prosemirror :deep([data-cell-bg='indigo']) { background: rgba(49, 46, 129, 0.38); }
.dark .quotation-prosemirror :deep([data-cell-bg='emerald']) { background: rgba(6, 78, 59, 0.38); }
.dark .quotation-prosemirror :deep([data-cell-bg='amber']) { background: rgba(120, 53, 15, 0.38); }
.dark .quotation-prosemirror :deep([data-cell-bg='rose']) { background: rgba(136, 19, 55, 0.38); }
.dark .quotation-prosemirror :deep([data-cell-bg='navy']) { background: #09090b; color: #ffffff; }

/* Semantic Row Roles */
.quotation-prosemirror :deep(tr[data-row-role='section_header'] td),
.quotation-prosemirror :deep(td[data-cell-role='section_header']) {
  font-weight: 700;
}
.quotation-prosemirror :deep(tr[data-row-role='total_row'] td),
.quotation-prosemirror :deep(td[data-cell-role='total_row']) {
  font-weight: 800;
  border-top: 2px solid var(--color-slate-400, #94a3b8);
}
.dark .quotation-prosemirror :deep(tr[data-row-role='total_row'] td),
.dark .quotation-prosemirror :deep(td[data-cell-role='total_row']) {
  border-top-color: var(--color-zinc-500, #71717a);
}

/* Selection & Resize Handles */
.quotation-prosemirror :deep(.selectedCell::after) {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 2;
  background: rgba(59, 130, 246, 0.16);
  pointer-events: none;
}
.quotation-prosemirror :deep(.column-resize-handle) {
  position: absolute;
  right: -2px;
  top: 0;
  bottom: 0;
  width: 4px;
  z-index: 10;
  background: var(--color-blue-500, #3b82f6);
  pointer-events: none;
}
.quotation-prosemirror :deep(.ProseMirror.resize-cursor) {
  cursor: col-resize;
}

/* Page Break & Images */
.quotation-prosemirror :deep(.quotation-page-break) {
  border-top: 2px dashed var(--color-slate-400, #94a3b8);
  margin: 1rem 0;
  position: relative;
  text-align: center;
}
.quotation-prosemirror :deep(.quotation-page-break span) {
  position: relative;
  top: -10px;
  background: #ffffff;
  padding: 0 8px;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--color-slate-500, #64748b);
}
.dark .quotation-prosemirror :deep(.quotation-page-break span) {
  background: var(--color-zinc-900, #18181b);
}
.quotation-prosemirror :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: 6px;
  margin: 0.5rem 0;
}
.quotation-prosemirror :deep(img[data-img-width='25']) { width: 25%; }
.quotation-prosemirror :deep(img[data-img-width='50']) { width: 50%; }
.quotation-prosemirror :deep(img[data-img-width='75']) { width: 75%; }
.quotation-prosemirror :deep(img[data-img-width='100']) { width: 100%; }
.quotation-prosemirror :deep(img[data-img-align='center']) { display: block; margin-left: auto; margin-right: auto; }
.quotation-prosemirror :deep(img[data-img-align='right']) { display: block; margin-left: auto; }

/* Highlight Marks, Code, Placeholder, Callouts & Search Highlights */
.quotation-prosemirror :deep([data-highlight='yellow']) { background: #fef08a; color: #0f172a; padding: 0 2px; border-radius: 2px; }
.quotation-prosemirror :deep([data-highlight='amber']) { background: #fde68a; color: #0f172a; padding: 0 2px; border-radius: 2px; }
.quotation-prosemirror :deep([data-highlight='emerald']) { background: #bbf7d0; color: #0f172a; padding: 0 2px; border-radius: 2px; }
.quotation-prosemirror :deep([data-highlight='cyan']) { background: #a5f3fc; color: #0f172a; padding: 0 2px; border-radius: 2px; }
.quotation-prosemirror :deep([data-highlight='blue']) { background: #bfdbfe; color: #0f172a; padding: 0 2px; border-radius: 2px; }
.quotation-prosemirror :deep([data-highlight='purple']) { background: #e9d5ff; color: #0f172a; padding: 0 2px; border-radius: 2px; }
.quotation-prosemirror :deep([data-highlight='rose']) { background: #fecdd3; color: #0f172a; padding: 0 2px; border-radius: 2px; }
.quotation-prosemirror :deep([data-highlight='slate']) { background: #e2e8f0; color: #0f172a; padding: 0 2px; border-radius: 2px; }

.quotation-prosemirror :deep(code) {
  background: #f1f5f9;
  color: #0f172a;
  padding: 1px 4px;
  border-radius: 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.9em;
}
.dark .quotation-prosemirror :deep(code) {
  background: #27272a;
  color: #e4e4e7;
}

.quotation-prosemirror :deep(.quotation-callout) {
  border-left: 4px solid #2563eb;
  background: #eff6ff;
  border-radius: 0.5rem;
  padding: 0.6rem 0.85rem;
  margin: 0.5rem 0;
}
.quotation-prosemirror :deep(.quotation-callout[data-callout='warning']) {
  border-left-color: #d97706;
  background: #fffbeb;
}
.quotation-prosemirror :deep(.quotation-callout[data-callout='success']) {
  border-left-color: #059669;
  background: #ecfdf5;
}
.quotation-prosemirror :deep(.quotation-callout[data-callout='danger']) {
  border-left-color: #e11d48;
  background: #fff1f2;
}
.dark .quotation-prosemirror :deep(.quotation-callout) { background: rgba(30, 58, 138, 0.28); }
.dark .quotation-prosemirror :deep(.quotation-callout[data-callout='warning']) { background: rgba(120, 53, 15, 0.28); }
.dark .quotation-prosemirror :deep(.quotation-callout[data-callout='success']) { background: rgba(6, 78, 59, 0.28); }
.dark .quotation-prosemirror :deep(.quotation-callout[data-callout='danger']) { background: rgba(136, 19, 55, 0.28); }

.quotation-prosemirror :deep(.quotation-search-match) {
  background: #fde047;
  color: #0f172a;
  border-radius: 2px;
}
.quotation-prosemirror :deep(.quotation-search-active) {
  background: #f97316;
  color: #ffffff;
  border-radius: 2px;
}
.quotation-prosemirror :deep(p.is-editor-empty:first-child::before) {
  content: attr(data-placeholder);
  float: left;
  color: #94a3b8;
  pointer-events: none;
  height: 0;
}
</style>