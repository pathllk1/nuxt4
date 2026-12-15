<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { EditorContent, useEditor } from '@tiptap/vue-3';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Underline from '@tiptap/extension-underline';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import Superscript from '@tiptap/extension-superscript';
import Subscript from '@tiptap/extension-subscript';
import Typography from '@tiptap/extension-typography';
import { DOMSerializer } from '@tiptap/pm/model';
import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  deleteColumn,
  deleteRow,
  deleteTable,
  isInTable,
  mergeCells,
  splitCell,
  toggleHeaderRow,
} from '@tiptap/pm/tables';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import TurndownService from 'turndown';
import {
  EMOJI_CATEGORIES,
  QUICK_ENTERPRISE_EMOJIS,
  STUDIO_CELL_BG_COLORS,
  STUDIO_FONTS,
  STUDIO_FONT_SIZES,
  STUDIO_HIGHLIGHT_COLORS,
  STUDIO_LINE_HEIGHTS,
  STUDIO_SLASH_COMMANDS,
  STUDIO_SYMBOL_GROUPS,
  STUDIO_TEXT_COLORS,
  createStarterTemplates,
  getFullEmojiCatalog,
  type EmojiCatalogItem,
  type StudioTemplateItem,
} from '@/utils/text-studio-catalog';
import {
  StudioBlockAttrs,
  StudioCallout,
  StudioColumn,
  StudioColumns,
  StudioImage,
  StudioPageBreak,
  StudioSearchHighlight,
  StudioTable,
  StudioTableCell,
  StudioTableHeader,
  StudioTableRow,
  StudioTextStyle,
  autoSumActiveTableColumn,
  buildTableNodeFromTabularText,
  createSimpleTableJson,
  replaceActiveStudioMatch,
  replaceAllStudioMatches,
  sortActiveTableByColumn,
  studioSearchPluginKey,
  transformSelectionCase,
  updateStudioSearch,
  type StudioAlign,
  type StudioCalloutTone,
  type StudioImageAlign,
  type StudioImageFrame,
  type StudioImageWidth,
  type StudioLineHeight,
  type StudioSearchState,
} from '@/utils/text-studio-extensions';

const emit = defineEmits(['close']);

interface DocSnapshot {
  id: string;
  label: string;
  title: string;
  content: string;
  createdAt: string;
}

interface StudioSnippet {
  id: string;
  name: string;
  html: string;
  createdAt: string;
}

interface DocumentItem {
  id: string;
  title: string;
  folder: string;
  content: string;
  modified: string;
  pinned?: boolean;
  snapshots?: DocSnapshot[];
}

interface PageSetupConfig {
  paperSize: 'a4' | 'letter' | 'legal';
  orientation: 'portrait' | 'landscape';
  margins: 'narrow' | 'normal' | 'wide';
  watermark: string;
  showPrintHeader: boolean;
  showPrintFooter: boolean;
}

type ViewMode = 'rich' | 'split' | 'source';
type SidebarTab = 'docs' | 'outline' | 'snippets' | 'history';
type ZoomLevel = '85' | '100' | '115' | '125';
type MenuKey =
  | null | 'file' | 'edit' | 'insert' | 'view'
  | 'tableGrid' | 'textColor' | 'highlight' | 'cellBg' | 'cellText'
  | 'callouts' | 'caseMenu' | 'vault' | 'templates';
type ModalKey = null | 'link' | 'image' | 'code' | 'pageSetup' | 'commandPalette';

const STORAGE_KEY = 'enterprise-notepad-docs';
const EXTRAS_STORAGE_KEY = 'enterprise-notepad-studio-extras';
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;

const DEFAULT_DOC_HTML = `<h1>✨ Text Studio Pro</h1>
<p>Type <code>/</code> anywhere for the <strong>Slash Command Palette</strong>, press <strong>Ctrl+Shift+P</strong> for global commands, or toggle <strong>Split MD</strong> to edit Rich Text and Markdown side by side.</p>
<div data-callout="info"><p><strong>⚡ Dynamic Engine:</strong> Paste rows from Excel straight into editable tables, drop or paste images, sort/AutoSum columns, browse 1,900+ offline emojis &amp; 220+ engineering symbols, and run inline Regex Find &amp; Replace.</p></div>`;

const starterTemplates = createStarterTemplates();

const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-',
});
turndown.addRule('taskItem', {
  filter: (node) => node.nodeName === 'LI' && node.getAttribute('data-type') === 'taskItem',
  replacement: (content, node) => `- [${(node as HTMLElement).getAttribute('data-checked') === 'true' ? 'x' : ' '}] ${content.trim()}\n`,
});
turndown.addRule('callout', {
  filter: (node) => node.nodeName === 'DIV' && Boolean((node as HTMLElement).getAttribute('data-callout')),
  replacement: (content) => `\n${content.trim().split('\n').map(l => `> ${l}`).join('\n')}\n\n`,
});

// Workspace State
const docs = ref<DocumentItem[]>([]);
const openTabIds = ref<string[]>([]);
const activeDocId = ref('');
const documentTitle = ref('');
const userSnippets = ref<StudioSnippet[]>([]);
const recentChars = ref<string[]>(['₹', '✅', '⚡', 'Ω', 'Φ', '⚠️', '📌', '°C', '±', '🎯', '⌀', '✓']);

const pageSetup = ref<PageSetupConfig>({
  paperSize: 'a4',
  orientation: 'portrait',
  margins: 'normal',
  watermark: '',
  showPrintHeader: true,
  showPrintFooter: true,
});

// View & Layout State
const viewMode = ref<ViewMode>('rich');
const showSidebar = ref(true);
const showMobileSidebar = ref(false);
const sidebarTab = ref<SidebarTab>('docs');
const isFullscreen = ref(false);
const isZenMode = ref(false);
const canvasMode = ref<'paper' | 'fluid'>('paper');
const canvasZoom = ref<ZoomLevel>('100');

// Filters, Inputs & Drafts
const docSearch = ref('');
const folderFilter = ref('ALL');
const pendingDeleteDocId = ref<string | null>(null);
const snapshotLabel = ref('');
const newSnippetName = ref('');
const markdownDraft = ref('');
const htmlSourceDraft = ref('');

// Menus, Modals & Inline Bars
const openMenu = ref<MenuKey>(null);
const activeModal = ref<ModalKey>(null);
const modalError = ref('');
const showFindBar = ref(false);
const tableGridHover = ref({ r: 0, c: 0 });
const linkForm = ref({ text: '', url: '' });
const imageForm = ref({ url: '', alt: 'Document image' });
const codeForm = ref({ language: 'typescript', content: '' });

// Vault, Slash & Command Palette State
const vaultTab = ref<'symbols' | 'emojis'>('emojis');
const vaultSearch = ref('');
const activeEmojiCategory = ref<number>(-1);
const slashOpen = ref(false);
const slashQuery = ref('');
const slashRange = ref<{ from: number; to: number } | null>(null);
const slashSelectedIndex = ref(0);
const cmdQuery = ref('');
const cmdSelectedIndex = ref(0);

// Live Search State
const findQuery = ref('');
const replaceQuery = ref('');
const findMatchCase = ref(false);
const findWholeWord = ref(false);
const findUseRegex = ref(false);
const searchState = ref<StudioSearchState>({
  query: '',
  matchCase: false,
  wholeWord: false,
  useRegex: false,
  activeIndex: -1,
  matches: [],
  error: null,
});

// Active Context & Telemetry
const saveStatus = ref<'saved' | 'saving' | 'editing'>('saved');
const saveStatusLabel = ref('Saved');
const toastMsg = ref<{ text: string; tone: 'success' | 'info' | 'warning' } | null>(null);

const hasTextSelection = ref(false);
const selectedWordCount = ref(0);
const inTableActive = ref(false);
const inCalloutActive = ref(false);
const activeCalloutTone = ref<StudioCalloutTone>('info');
const imageSelected = ref(false);
const activeImageAttrs = ref<{ widthPct: StudioImageWidth; align: StudioImageAlign; frame: StudioImageFrame; alt: string }>({
  widthPct: '100',
  align: 'left',
  frame: 'border',
  alt: '',
});

const activeFont = ref('sans');
const activeFontSize = ref('14');
const activeLineHeight = ref<StudioLineHeight>('normal');
const activeAlign = ref<StudioAlign>('left');
const activeBlockType = ref('p');
const activeTextColor = ref('default');
const activeHighlight = ref('none');

const wordCount = ref(0);
const charCount = ref(0);
const sentenceCount = ref(0);
const paragraphCount = ref(0);
const outlineHeadings = ref<Array<{ pos: number; level: number; text: string }>>([]);
const topKeywords = ref<Array<{ word: string; count: number }>>([]);

const modalRootRef = ref<HTMLElement | null>(null);
const importFileRef = ref<HTMLInputElement | null>(null);
const backupFileRef = ref<HTMLInputElement | null>(null);
const imageFileRef = ref<HTMLInputElement | null>(null);

let isHydratingEditor = false;
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSaveDocId: string | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let mdSyncTimer: ReturnType<typeof setTimeout> | null = null;

function showToast(text: string, tone: 'success' | 'info' | 'warning' = 'info') {
  toastMsg.value = { text, tone };
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastMsg.value = null; }, 2800);
}

function sanitizeHtml(raw: string): string {
  if (typeof window === 'undefined') return raw || '';
  return DOMPurify.sanitize(raw || '', {
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'style', 'link', 'meta', 'form'],
    FORBID_ATTR: ['style', 'srcdoc'],
    ADD_ATTR: [
      'data-font-family', 'data-font-size', 'data-text-color', 'data-highlight',
      'data-align', 'data-lh', 'data-indent', 'data-callout', 'data-columns', 'data-column',
      'data-page-break', 'data-img-width', 'data-img-align', 'data-img-frame',
      'data-cell-bg', 'data-cell-text-color', 'data-row-role', 'data-colwidth',
      'data-type', 'data-checked', 'target', 'rel',
    ],
  });
}

function isSafeLink(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  if (s.startsWith('#')) return true;
  try {
    return ['https:', 'http:', 'mailto:', 'tel:'].includes(new URL(s).protocol);
  } catch {
    return false;
  }
}

function isSafeImageSrc(raw: string): boolean {
  const s = raw.trim();
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=\s]+$/i.test(s)) return true;
  try {
    const p = new URL(s).protocol;
    return p === 'https:' || p === 'http:';
  } catch {
    return false;
  }
}

function stripTags(html: string): string {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function sanitizeFilename(name: string): string {
  return String(name || 'document').trim().replace(/[^a-z0-9-_]+/gi, '_') || 'document';
}

function formatTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function createDocument(title = `Document ${docs.value.length + 1}`, content = DEFAULT_DOC_HTML, folder = 'General'): DocumentItem {
  return {
    id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title,
    folder,
    content: content.trim(),
    modified: new Date().toISOString(),
    pinned: false,
    snapshots: [],
  };
}

function readImageFileAsDataUri(file: File, onReady: (dataUri: string) => void) {
  if (!file.type.startsWith('image/')) {
    showToast('Unsupported file. Use PNG, JPG, WebP, or GIF.', 'warning');
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    showToast('Image exceeds 1.5 MB limit. Compress it first.', 'warning');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const uri = String(reader.result || '');
    if (isSafeImageSrc(uri)) onReady(uri);
  };
  reader.readAsDataURL(file);
}

function isEditorAlive(ed: any): boolean {
  return Boolean(ed && !ed.isDestroyed && ed.state?.doc && ed.view && !ed.view.isDestroyed);
}

function safeGetEditorHtml(ed: any): string | null {
  if (!ed || !ed.state?.doc) return null;
  if (isEditorAlive(ed)) {
    try {
      return ed.getHTML();
    } catch {
      // Fallback to schema serializer if ProseMirror view desc was already torn down
    }
  }
  try {
    const container = document.createElement('div');
    const frag = DOMSerializer.fromSchema(ed.schema).serializeFragment(ed.state.doc.content);
    container.appendChild(frag);
    return container.innerHTML;
  } catch {
    return null;
  }
}

// Register save-flush BEFORE useEditor so unmount persists content prior to TipTap tearing down the view
onBeforeUnmount(() => {
  flushSaveNow();
});

const editor = useEditor({
  content: DEFAULT_DOC_HTML,
  extensions: [
    StarterKit.configure({ link: false, underline: false }),
    Underline,
    Link.configure({
      openOnClick: false,
      validate: href => isSafeLink(href),
      HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Placeholder.configure({ placeholder: 'Start writing, paste from Excel, or type "/" for commands…' }),
    Superscript,
    Subscript,
    Typography,
    StudioTextStyle,
    StudioBlockAttrs,
    StudioCallout,
    StudioColumn,
    StudioColumns,
    StudioPageBreak,
    StudioImage.configure({ inline: false, allowBase64: true }),
    StudioTable,
    StudioTableRow,
    StudioTableHeader,
    StudioTableCell,
    StudioSearchHighlight,
  ],
  editorProps: {
    handlePaste: (_view, event) => {
      const ed = editor.value;
      if (!ed) return false;
      const imgItem = Array.from(event.clipboardData?.items || []).find(i => i.type.startsWith('image/'));
      if (imgItem) {
        const file = imgItem.getAsFile();
        if (file) {
          event.preventDefault();
          readImageFileAsDataUri(file, (src) => {
            ed.chain().focus().setImage({ src, alt: file.name || 'Pasted image' }).run();
            showToast('Image pasted into document', 'success');
          });
          return true;
        }
      }
      const plain = event.clipboardData?.getData('text/plain') || '';
      const html = event.clipboardData?.getData('text/html') || '';
      if (plain && !html.includes('<table')) {
        const tableNode = buildTableNodeFromTabularText(plain);
        if (tableNode) {
          event.preventDefault();
          ed.chain().focus().insertContent([tableNode, { type: 'paragraph' }]).run();
          showToast('Converted pasted spreadsheet rows into a table', 'success');
          return true;
        }
      }
      return false;
    },
    handleDrop: (_view, event) => {
      const ed = editor.value;
      const imgFile = Array.from(event.dataTransfer?.files || []).find(f => f.type.startsWith('image/'));
      if (!imgFile || !ed) return false;
      event.preventDefault();
      readImageFileAsDataUri(imgFile, (src) => {
        ed.chain().focus().setImage({ src, alt: imgFile.name }).run();
        showToast(`Inserted "${imgFile.name}"`, 'success');
      });
      return true;
    },
    handleKeyDown: (_view, event) => {
      if (!slashOpen.value) return false;
      const len = filteredSlashCommands.value.length;
      if (event.key === 'ArrowDown' && len > 0) {
        event.preventDefault();
        slashSelectedIndex.value = (slashSelectedIndex.value + 1) % len;
        return true;
      }
      if (event.key === 'ArrowUp' && len > 0) {
        event.preventDefault();
        slashSelectedIndex.value = (slashSelectedIndex.value - 1 + len) % len;
        return true;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        const cmd = filteredSlashCommands.value[slashSelectedIndex.value];
        if (cmd) executeSlashCommand(cmd.id);
        return true;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        slashOpen.value = false;
        return true;
      }
      return false;
    },
  },
  onCreate: ({ editor: ed }) => {
    refreshEditorTelemetry(ed);
    refreshSelectionContext(ed);
  },
  onUpdate: ({ editor: ed }) => {
    if (isHydratingEditor) return;
    refreshEditorTelemetry(ed);
    refreshSelectionContext(ed);
    detectSlashTrigger(ed);
    if (viewMode.value === 'split') syncRichToMarkdownDebounced(ed);
    if (viewMode.value === 'source') htmlSourceDraft.value = ed.getHTML();
    saveStatus.value = 'editing';
    saveStatusLabel.value = 'Editing';
    queueSave();
  },
  onSelectionUpdate: ({ editor: ed }) => {
    refreshSelectionContext(ed);
    detectSlashTrigger(ed);
  },
});

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'your', 'will', 'are', 'was',
  'were', 'been', 'into', 'upon', 'shall', 'must', 'per', 'all', 'any', 'not', 'but', 'can',
]);

function refreshEditorTelemetry(ed: any) {
  if (!ed) return;
  const text: string = ed.getText({ blockSeparator: '\n' }) || '';
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/) : [];
  wordCount.value = words.length;
  charCount.value = text.length;
  sentenceCount.value = trimmed ? trimmed.split(/[.!?]+/).filter(Boolean).length : 0;

  let paras = 0;
  const headings: Array<{ pos: number; level: number; text: string }> = [];
  ed.state.doc.descendants((node: any, pos: number) => {
    if (node.type.name === 'paragraph' && node.textContent.trim()) paras++;
    if (node.type.name === 'heading') {
      const hText = node.textContent.trim();
      if (hText) headings.push({ pos, level: Number(node.attrs?.level || 1), text: hText });
    }
  });
  paragraphCount.value = paras;
  outlineHeadings.value = headings;

  const freq = new Map<string, number>();
  for (const w of words) {
    const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (clean.length < 4 || STOP_WORDS.has(clean)) continue;
    freq.set(clean, (freq.get(clean) || 0) + 1);
  }
  topKeywords.value = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([word, count]) => ({ word, count }));

  const sState = studioSearchPluginKey.getState(ed.state);
  if (sState) searchState.value = sState;
}

function refreshSelectionContext(ed: any) {
  if (!ed) return;
  const { from, to, empty } = ed.state.selection;
  hasTextSelection.value = !empty && !ed.isActive('image');
  const selStr = empty ? '' : ed.state.doc.textBetween(from, to, ' ').trim();
  selectedWordCount.value = selStr ? selStr.split(/\s+/).length : 0;

  inTableActive.value = isInTable(ed.state);
  inCalloutActive.value = ed.isActive('callout');
  if (inCalloutActive.value) activeCalloutTone.value = (ed.getAttributes('callout')?.tone || 'info') as StudioCalloutTone;

  imageSelected.value = ed.isActive('image');
  if (imageSelected.value) {
    const a = ed.getAttributes('image') || {};
    activeImageAttrs.value = {
      widthPct: (a.widthPct || '100') as StudioImageWidth,
      align: (a.align || 'left') as StudioImageAlign,
      frame: (a.frame || 'border') as StudioImageFrame,
      alt: String(a.alt || ''),
    };
  }

  const ts = ed.getAttributes('studioTextStyle') || {};
  activeFont.value = ts.fontFamily || 'sans';
  activeFontSize.value = ts.fontSize || '14';
  activeTextColor.value = ts.color || 'default';
  activeHighlight.value = ts.highlight || 'none';

  const blk = ed.isActive('heading') ? ed.getAttributes('heading') : ed.isActive('blockquote') ? ed.getAttributes('blockquote') : ed.getAttributes('paragraph');
  activeAlign.value = (blk?.textAlign || 'left') as StudioAlign;
  activeLineHeight.value = (blk?.lineHeight || 'normal') as StudioLineHeight;

  if (ed.isActive('heading', { level: 1 })) activeBlockType.value = 'h1';
  else if (ed.isActive('heading', { level: 2 })) activeBlockType.value = 'h2';
  else if (ed.isActive('heading', { level: 3 })) activeBlockType.value = 'h3';
  else if (ed.isActive('blockquote')) activeBlockType.value = 'blockquote';
  else if (ed.isActive('codeBlock')) activeBlockType.value = 'codeBlock';
  else activeBlockType.value = 'p';
}

function detectSlashTrigger(ed: any) {
  const { $from, empty } = ed.state.selection;
  if (!empty || ed.isActive('codeBlock')) {
    slashOpen.value = false;
    return;
  }
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\0', '\0');
  const match = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9_-]{0,20})$/);
  if (match) {
    const token = match[1] || '';
    slashQuery.value = token;
    slashRange.value = { from: $from.pos - token.length - 1, to: $from.pos };
    slashSelectedIndex.value = 0;
    slashOpen.value = true;
  } else {
    slashOpen.value = false;
  }
}

const filteredSlashCommands = computed(() => {
  const q = slashQuery.value.trim().toLowerCase();
  const all = [
    ...STUDIO_SLASH_COMMANDS,
    ...userSnippets.value.map(s => ({
      id: `snippet:${s.id}`,
      label: s.name,
      description: 'Insert saved reusable snippet',
      group: 'Insert' as const,
      icon: 'i-lucide-bookmark',
      keywords: `snippet ${s.name.toLowerCase()}`,
    })),
  ];
  if (!q) return all;
  return all.filter(i => i.label.toLowerCase().includes(q) || i.keywords.includes(q) || i.group.toLowerCase().includes(q));
});

function executeSlashCommand(cmdId: string) {
  const ed = editor.value;
  if (!ed) return;
  if (slashRange.value) ed.chain().focus().deleteRange(slashRange.value).run();
  slashOpen.value = false;
  slashRange.value = null;

  if (cmdId.startsWith('snippet:')) {
    const found = userSnippets.value.find(s => s.id === cmdId.slice(8));
    if (found) ed.chain().focus().insertContent(sanitizeHtml(found.html)).run();
    return;
  }
  const map: Record<string, () => void> = {
    h1: () => ed.chain().focus().toggleHeading({ level: 1 }).run(),
    h2: () => ed.chain().focus().toggleHeading({ level: 2 }).run(),
    h3: () => ed.chain().focus().toggleHeading({ level: 3 }).run(),
    bulletList: () => ed.chain().focus().toggleBulletList().run(),
    orderedList: () => ed.chain().focus().toggleOrderedList().run(),
    taskList: () => ed.chain().focus().toggleTaskList().run(),
    table: () => ed.chain().focus().insertContent([createSimpleTableJson(3, 4), { type: 'paragraph' }]).run(),
    calloutInfo: () => ed.chain().focus().insertStudioCallout('info').run(),
    calloutWarning: () => ed.chain().focus().insertStudioCallout('warning').run(),
    calloutSuccess: () => ed.chain().focus().insertStudioCallout('success').run(),
    calloutDanger: () => ed.chain().focus().insertStudioCallout('danger').run(),
    codeBlock: () => ed.chain().focus().toggleCodeBlock().run(),
    blockquote: () => ed.chain().focus().toggleBlockquote().run(),
    twoColumns: () => ed.chain().focus().insertStudioColumns(2).run(),
    threeColumns: () => ed.chain().focus().insertStudioColumns(3).run(),
    divider: () => ed.chain().focus().setHorizontalRule().run(),
    pageBreak: () => ed.chain().focus().insertContent({ type: 'pageBreak' }).run(),
    image: () => openModal('image'),
    date: () => ed.chain().focus().insertContent(new Date().toLocaleString('en-IN')).run(),
    symbols: () => { vaultTab.value = 'symbols'; openMenu.value = 'vault'; },
    emojis: () => { vaultTab.value = 'emojis'; openMenu.value = 'vault'; },
  };
  map[cmdId]?.();
}

// Computed Workspace Collections
const activeDoc = computed(() => docs.value.find(d => d.id === activeDocId.value) || docs.value[0] || null);
const openTabDocs = computed(() => openTabIds.value.map(id => docs.value.find(d => d.id === id)).filter((d): d is DocumentItem => Boolean(d)));
const folders = computed(() => Array.from(new Set(['ALL', 'General', ...docs.value.map(d => d.folder || 'General')])));
const filteredDocs = computed(() => {
  const q = docSearch.value.trim().toLowerCase();
  return [...docs.value]
    .filter((d) => {
      if (folderFilter.value !== 'ALL' && (d.folder || 'General') !== folderFilter.value) return false;
      if (!q) return true;
      return d.title.toLowerCase().includes(q) || stripTags(d.content).toLowerCase().includes(q);
    })
    .sort((a, b) => (Boolean(a.pinned) !== Boolean(b.pinned) ? (a.pinned ? -1 : 1) : new Date(b.modified).getTime() - new Date(a.modified).getTime()));
});
const readingTimeLabel = computed(() => (wordCount.value === 0 ? '0 min read' : `~${Math.max(1, Math.ceil(wordCount.value / 220))} min read`));
const speakingTimeLabel = computed(() => (wordCount.value === 0 ? '0 min speak' : `~${Math.max(1, Math.ceil(wordCount.value / 135))} min speak`));

function persistAll(): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ docs: docs.value, activeDocId: activeDocId.value, openTabIds: openTabIds.value }));
    localStorage.setItem(EXTRAS_STORAGE_KEY, JSON.stringify({ snippets: userSnippets.value, recentChars: recentChars.value, pageSetup: pageSetup.value }));
    return true;
  } catch {
    showToast('Storage quota reached. Download a JSON backup or remove large images.', 'warning');
    return false;
  }
}

function loadWorkspace() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    docs.value = Array.isArray(parsed.docs) ? parsed.docs.map((d: any) => ({ ...d, folder: d.folder || 'General', snapshots: d.snapshots || [] })) : [];
    activeDocId.value = parsed.activeDocId || '';
    openTabIds.value = Array.isArray(parsed.openTabIds) ? parsed.openTabIds : [];
    if (docs.value.length === 0) {
      const init = createDocument('Workspace Document');
      docs.value = [init];
      activeDocId.value = init.id;
      openTabIds.value = [init.id];
    }
    if (!docs.value.some(d => d.id === activeDocId.value)) activeDocId.value = docs.value[0]!.id;
    openTabIds.value = openTabIds.value.filter(id => docs.value.some(d => d.id === id));
    if (!openTabIds.value.includes(activeDocId.value)) openTabIds.value.unshift(activeDocId.value);

    const extras = JSON.parse(localStorage.getItem(EXTRAS_STORAGE_KEY) || '{}');
    if (Array.isArray(extras.snippets)) userSnippets.value = extras.snippets;
    if (Array.isArray(extras.recentChars) && extras.recentChars.length > 0) recentChars.value = extras.recentChars;
    if (extras.pageSetup) pageSetup.value = { ...pageSetup.value, ...extras.pageSetup };
  } catch {
    const init = createDocument('Workspace Document');
    docs.value = [init];
    activeDocId.value = init.id;
    openTabIds.value = [init.id];
  }
}

function flushSaveNow() {
  if (autoSaveTimer) { clearTimeout(autoSaveTimer); autoSaveTimer = null; }
  const target = docs.value.find(d => d.id === (pendingSaveDocId || activeDocId.value));
  pendingSaveDocId = null;
  const html = safeGetEditorHtml(editor.value);
  if (!target || html === null) return;
  target.title = documentTitle.value.trim() || 'Untitled Document';
  target.content = html;
  target.modified = new Date().toISOString();
  if (persistAll()) {
    saveStatus.value = 'saved';
    saveStatusLabel.value = 'Saved';
  }
}

function queueSave(label = 'Saving…') {
  saveStatus.value = 'saving';
  saveStatusLabel.value = label;
  pendingSaveDocId = activeDocId.value;
  if (autoSaveTimer) clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(flushSaveNow, 350);
}

function hydrateEditorForActiveDoc() {
  const doc = activeDoc.value;
  const ed = editor.value;
  if (!doc || !ed) return;
  isHydratingEditor = true;
  documentTitle.value = doc.title;
  ed.commands.setContent(sanitizeHtml(doc.content || '<p></p>'), { emitUpdate: false });
  isHydratingEditor = false;
  markdownDraft.value = turndown.turndown(ed.getHTML());
  htmlSourceDraft.value = ed.getHTML();
  refreshEditorTelemetry(ed);
  refreshSelectionContext(ed);
  saveStatus.value = 'saved';
  saveStatusLabel.value = 'Saved';
}

function syncRichToMarkdownDebounced(ed: any) {
  if (mdSyncTimer) clearTimeout(mdSyncTimer);
  mdSyncTimer = setTimeout(() => {
    const html = safeGetEditorHtml(ed);
    if (html !== null) markdownDraft.value = turndown.turndown(html);
  }, 220);
}

function applyMarkdownDraftToRich() {
  const ed = editor.value;
  if (!ed) return;
  const clean = sanitizeHtml(marked.parse(markdownDraft.value || '', { async: false }) as string);
  isHydratingEditor = true;
  ed.commands.setContent(clean, { emitUpdate: false });
  isHydratingEditor = false;
  refreshEditorTelemetry(ed);
  queueSave();
}

function applySourceHtmlToRich() {
  const ed = editor.value;
  if (!ed) return;
  isHydratingEditor = true;
  ed.commands.setContent(sanitizeHtml(htmlSourceDraft.value || '<p></p>'), { emitUpdate: false });
  isHydratingEditor = false;
  refreshEditorTelemetry(ed);
  queueSave();
  showToast('Applied sanitized HTML source', 'success');
}

function setViewMode(mode: ViewMode) {
  openMenu.value = null;
  if (editor.value) {
    if (mode === 'split') markdownDraft.value = turndown.turndown(editor.value.getHTML());
    if (mode === 'source') htmlSourceDraft.value = editor.value.getHTML();
  }
  viewMode.value = mode;
}

function openDocInTab(docId: string) {
  if (!openTabIds.value.includes(docId)) openTabIds.value.push(docId);
  if (docId === activeDocId.value) { showMobileSidebar.value = false; return; }
  flushSaveNow();
  activeDocId.value = docId;
  pendingDeleteDocId.value = null;
  showMobileSidebar.value = false;
  persistAll();
}

function closeTab(docId: string) {
  if (openTabIds.value.length <= 1) return;
  if (docId === activeDocId.value) flushSaveNow();
  const idx = openTabIds.value.indexOf(docId);
  openTabIds.value = openTabIds.value.filter(id => id !== docId);
  if (activeDocId.value === docId) activeDocId.value = openTabIds.value[Math.max(0, idx - 1)] || openTabIds.value[0]!;
  persistAll();
}

function createNewDoc(template?: StudioTemplateItem) {
  flushSaveNow();
  openMenu.value = null;
  const doc = template
    ? createDocument(template.title, template.html, template.category || 'General')
    : createDocument(`Document ${docs.value.length + 1}`, '<p></p>', folderFilter.value === 'ALL' ? 'General' : folderFilter.value);
  docs.value.unshift(doc);
  openTabIds.value.push(doc.id);
  activeDocId.value = doc.id;
  persistAll();
  nextTick(() => { hydrateEditorForActiveDoc(); editor.value?.commands.focus(); });
  showToast(template ? `Created from "${template.name}"` : 'Created new document', 'success');
}

function duplicateDoc(docId: string) {
  flushSaveNow();
  const src = docs.value.find(d => d.id === docId);
  if (!src) return;
  const copy: DocumentItem = {
    ...src,
    id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title: `${src.title} (Copy)`,
    modified: new Date().toISOString(),
    pinned: false,
    snapshots: [],
  };
  docs.value.unshift(copy);
  openTabIds.value.push(copy.id);
  activeDocId.value = copy.id;
  persistAll();
  showToast('Document duplicated', 'info');
}

function togglePinDoc(docId: string) {
  const target = docs.value.find(d => d.id === docId);
  if (!target) return;
  target.pinned = !target.pinned;
  persistAll();
}

function confirmDeleteDoc(docId: string) {
  pendingDeleteDocId.value = null;
  if (pendingSaveDocId === docId && autoSaveTimer) { clearTimeout(autoSaveTimer); autoSaveTimer = null; pendingSaveDocId = null; }
  if (docs.value.length === 1) {
    const fresh = createDocument('Workspace Document');
    docs.value = [fresh];
    openTabIds.value = [fresh.id];
    activeDocId.value = fresh.id;
    persistAll();
    hydrateEditorForActiveDoc();
    return;
  }
  docs.value = docs.value.filter(d => d.id !== docId);
  openTabIds.value = openTabIds.value.filter(id => id !== docId);
  if (activeDocId.value === docId) {
    activeDocId.value = openTabIds.value[0] || docs.value[0]!.id;
    if (!openTabIds.value.includes(activeDocId.value)) openTabIds.value.unshift(activeDocId.value);
  }
  persistAll();
  showToast('Document deleted', 'info');
}

// Formatting, Table, Image & Vault Actions
function setBlockType(val: string) {
  const ed = editor.value;
  if (!ed) return;
  if (val === 'h1') ed.chain().focus().toggleHeading({ level: 1 }).run();
  else if (val === 'h2') ed.chain().focus().toggleHeading({ level: 2 }).run();
  else if (val === 'h3') ed.chain().focus().toggleHeading({ level: 3 }).run();
  else if (val === 'blockquote') ed.chain().focus().toggleBlockquote().run();
  else if (val === 'codeBlock') ed.chain().focus().toggleCodeBlock().run();
  else ed.chain().focus().setParagraph().run();
}

function stepFontSize(dir: 1 | -1) {
  const idx = STUDIO_FONT_SIZES.findIndex(s => s.key === activeFontSize.value);
  const next = STUDIO_FONT_SIZES[Math.max(0, Math.min(STUDIO_FONT_SIZES.length - 1, (idx >= 0 ? idx : 4) + dir))];
  if (next) editor.value?.chain().focus().setStudioFontSize(next.key).run();
}

function clearAllFormatting() {
  editor.value?.chain().focus().unsetAllMarks().resetStudioBlockAttrs().run();
  showToast('Formatting cleared', 'info');
}

function applyCaseTransform(mode: 'upper' | 'lower' | 'title' | 'sentence') {
  openMenu.value = null;
  if (!editor.value || !transformSelectionCase(editor.value, mode)) {
    showToast('Highlight text first to transform case', 'info');
  }
}

function runTablePm(fn: (state: any, dispatch: any) => boolean) {
  editor.value?.chain().focus().command(({ state, dispatch }) => fn(state, dispatch)).run();
}

function insertTable(rows: number, cols: number) {
  openMenu.value = null;
  editor.value?.chain().focus().insertContent([createSimpleTableJson(rows + 1, cols), { type: 'paragraph' }]).run();
}

function handleTableSort(dir: 'asc' | 'desc') {
  if (!editor.value) return;
  const res = sortActiveTableByColumn(editor.value, dir);
  showToast(res.message, res.ok ? 'success' : 'warning');
}

function handleTableAutoSum() {
  if (!editor.value) return;
  const res = autoSumActiveTableColumn(editor.value);
  showToast(res.message, res.ok ? 'success' : 'warning');
}

function updateImageAttr(patch: Partial<{ widthPct: StudioImageWidth; align: StudioImageAlign; frame: StudioImageFrame; alt: string }>) {
  editor.value?.chain().focus().updateAttributes('image', patch).run();
  activeImageAttrs.value = { ...activeImageAttrs.value, ...patch };
}

const filteredSymbolGroups = computed(() => {
  const q = vaultSearch.value.trim().toLowerCase();
  if (!q) return STUDIO_SYMBOL_GROUPS;
  return STUDIO_SYMBOL_GROUPS.map(g => ({
    ...g,
    items: g.items.filter(it => it.name.toLowerCase().includes(q) || it.keywords.includes(q) || it.char.includes(q)),
  })).filter(g => g.items.length > 0);
});

const visibleEmojis = computed<EmojiCatalogItem[]>(() => {
  const q = vaultSearch.value.trim().toLowerCase();
  if (q) return getFullEmojiCatalog().filter(e => e.searchText.includes(q) || e.char.includes(q)).slice(0, 140);
  if (activeEmojiCategory.value === -1) return QUICK_ENTERPRISE_EMOJIS;
  return getFullEmojiCatalog().filter(e => e.group === activeEmojiCategory.value).slice(0, 160);
});

function insertCharFromVault(ch: string) {
  editor.value?.chain().focus().insertContent(ch).run();
  recentChars.value = [ch, ...recentChars.value.filter(c => c !== ch)].slice(0, 12);
  persistAll();
}

// Inline Live Find & Replace
function syncSearch(activeIndexOverride?: number) {
  if (!editor.value) return;
  searchState.value = updateStudioSearch(editor.value, {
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
  searchState.value = replaceActiveStudioMatch(editor.value, replaceQuery.value);
}

function replaceAllMatches() {
  if (!editor.value) return;
  const count = replaceAllStudioMatches(editor.value, replaceQuery.value);
  syncSearch();
  showToast(count > 0 ? `Replaced ${count} match${count === 1 ? '' : 'es'}` : 'No matches found', count > 0 ? 'success' : 'warning');
}

function openFindBar() {
  openMenu.value = null;
  showFindBar.value = true;
  nextTick(() => {
    const input = modalRootRef.value?.querySelector('[data-find-input]') as HTMLInputElement | null;
    input?.focus();
    input?.select();
  });
}

function closeFindBar() {
  showFindBar.value = false;
  findQuery.value = '';
  if (editor.value) searchState.value = updateStudioSearch(editor.value, { query: '' });
}

watch([findQuery, findMatchCase, findWholeWord, findUseRegex], () => {
  if (showFindBar.value) syncSearch(0);
});

// Modals
function openModal(key: Exclude<ModalKey, null>) {
  openMenu.value = null;
  modalError.value = '';
  if (key === 'link' && editor.value) {
    const { from, to } = editor.value.state.selection;
    linkForm.value = { text: editor.value.state.doc.textBetween(from, to, ' '), url: String(editor.value.getAttributes('link')?.href || '') };
  }
  if (key === 'commandPalette') { cmdQuery.value = ''; cmdSelectedIndex.value = 0; }
  activeModal.value = key;
  nextTick(() => (modalRootRef.value?.querySelector('[data-modal-autofocus]') as HTMLInputElement | null)?.focus());
}

function applyLinkModal() {
  const ed = editor.value;
  if (!ed) return;
  const raw = linkForm.value.url.trim();
  if (!raw) { ed.chain().focus().extendMarkRange('link').unsetLink().run(); activeModal.value = null; return; }
  const normalized = /^(https?:|mailto:|tel:|#)/i.test(raw) ? raw : `https://${raw}`;
  if (!isSafeLink(normalized)) { modalError.value = 'Enter a valid https://, http://, mailto:, or tel: URL.'; return; }
  if (ed.state.selection.empty) {
    ed.chain().focus().insertContent({ type: 'text', text: linkForm.value.text.trim() || normalized, marks: [{ type: 'link', attrs: { href: normalized } }] }).run();
  } else {
    ed.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
  }
  activeModal.value = null;
}

function insertImageFromModalUrl() {
  const url = imageForm.value.url.trim();
  if (!isSafeImageSrc(url)) { modalError.value = 'Enter a valid https:// or http:// image URL.'; return; }
  editor.value?.chain().focus().setImage({ src: url, alt: imageForm.value.alt || 'Image' }).run();
  imageForm.value = { url: '', alt: 'Document image' };
  activeModal.value = null;
}

function handleLocalImageSelect(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  readImageFileAsDataUri(file, (src) => {
    editor.value?.chain().focus().setImage({ src, alt: imageForm.value.alt || file.name }).run();
    imageForm.value = { url: '', alt: 'Document image' };
    activeModal.value = null;
  });
}

function insertCodeBlockModal() {
  if (!codeForm.value.content.trim()) return;
  editor.value?.chain().focus().insertContent([
    { type: 'codeBlock', attrs: { language: codeForm.value.language }, content: [{ type: 'text', text: codeForm.value.content }] },
    { type: 'paragraph' },
  ]).run();
  codeForm.value.content = '';
  activeModal.value = null;
}

// Rich Snippets & Version Snapshots
function saveSelectionAsSnippet() {
  const ed = editor.value;
  if (!ed) return;
  const label = newSnippetName.value.trim();
  if (!label) { showToast('Enter a snippet name first', 'warning'); return; }

  let html = ed.getHTML();
  if (!ed.state.selection.empty) {
    const div = document.createElement('div');
    const frag = DOMSerializer.fromSchema(ed.schema).serializeFragment(ed.state.selection.content().content);
    div.appendChild(frag);
    html = div.innerHTML;
  }

  userSnippets.value.unshift({ id: `snip_${Date.now()}`, name: label, html: sanitizeHtml(html), createdAt: new Date().toISOString() });
  newSnippetName.value = '';
  persistAll();
  showToast(`Saved snippet "${label}" (also in "/" menu)`, 'success');
}

function insertSnippet(snip: StudioSnippet) {
  editor.value?.chain().focus().insertContent(sanitizeHtml(snip.html)).run();
  showToast(`Inserted "${snip.name}"`, 'success');
}

function deleteSnippet(id: string) {
  userSnippets.value = userSnippets.value.filter(s => s.id !== id);
  persistAll();
}

function createSnapshot() {
  flushSaveNow();
  const doc = activeDoc.value;
  if (!doc || !editor.value) return;
  const snap: DocSnapshot = {
    id: `snap_${Date.now()}`,
    label: snapshotLabel.value.trim() || `Checkpoint ${(doc.snapshots?.length || 0) + 1}`,
    title: doc.title,
    content: editor.value.getHTML(),
    createdAt: new Date().toISOString(),
  };
  doc.snapshots = [snap, ...(doc.snapshots || [])].slice(0, 20);
  snapshotLabel.value = '';
  persistAll();
  showToast(`Snapshot "${snap.label}" saved`, 'success');
}

function restoreSnapshot(snap: DocSnapshot) {
  const doc = activeDoc.value;
  if (!doc) return;
  doc.title = snap.title;
  doc.content = snap.content;
  doc.modified = new Date().toISOString();
  persistAll();
  hydrateEditorForActiveDoc();
  showToast(`Restored "${snap.label}"`, 'success');
}

function deleteSnapshot(id: string) {
  if (!activeDoc.value?.snapshots) return;
  activeDoc.value.snapshots = activeDoc.value.snapshots.filter(s => s.id !== id);
  persistAll();
}

function jumpToHeadingPos(pos: number) {
  editor.value?.chain().focus().setTextSelection(pos + 1).scrollIntoView().run();
  showMobileSidebar.value = false;
}

// Import, Export, Backup & Print Engine
function exportDocument(format: 'md' | 'html' | 'txt') {
  flushSaveNow();
  openMenu.value = null;
  const doc = activeDoc.value;
  const ed = editor.value;
  if (!doc || !ed) return;
  const content = format === 'html' ? sanitizeHtml(ed.getHTML()) : format === 'md' ? turndown.turndown(ed.getHTML()) : ed.getText({ blockSeparator: '\n' });
  const mime = format === 'html' ? 'text/html;charset=utf-8' : format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFilename(doc.title)}.${format}`;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Exported ${format.toUpperCase()}`, 'success');
}

function exportWorkspaceBackup() {
  flushSaveNow();
  openMenu.value = null;
  const url = URL.createObjectURL(new Blob([JSON.stringify({ docs: docs.value, snippets: userSnippets.value, pageSetup: pageSetup.value }, null, 2)], { type: 'application/json;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `text-studio-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Workspace JSON backup downloaded', 'success');
}

function handleImportDocFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  openMenu.value = null;
  const reader = new FileReader();
  reader.onload = () => {
    const raw = String(reader.result || '');
    const ext = file.name.split('.').pop()?.toLowerCase();
    const html = ext === 'md' || ext === 'markdown'
      ? sanitizeHtml(marked.parse(raw, { async: false }) as string)
      : ext === 'html' || ext === 'htm'
        ? sanitizeHtml(raw)
        : raw.split(/\r?\n/).map(line => `<p>${DOMPurify.sanitize(line) || '<br>'}</p>`).join('');
    flushSaveNow();
    const doc = createDocument(file.name.replace(/\.[^.]+$/, ''), html);
    docs.value.unshift(doc);
    openTabIds.value.push(doc.id);
    activeDocId.value = doc.id;
    persistAll();
    nextTick(() => hydrateEditorForActiveDoc());
    showToast(`Imported "${file.name}"`, 'success');
  };
  reader.readAsText(file);
}

function handleRestoreBackupFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  openMenu.value = null;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || '{}'));
      if (!Array.isArray(parsed.docs) || parsed.docs.length === 0) { showToast('Invalid backup file', 'warning'); return; }
      docs.value = parsed.docs.map((d: any) => ({
        id: String(d.id || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
        title: String(d.title || 'Restored Document'),
        folder: String(d.folder || 'General'),
        content: sanitizeHtml(String(d.content || '<p></p>')),
        modified: String(d.modified || new Date().toISOString()),
        pinned: Boolean(d.pinned),
        snapshots: Array.isArray(d.snapshots) ? d.snapshots : [],
      }));
      if (Array.isArray(parsed.snippets)) userSnippets.value = parsed.snippets;
      if (parsed.pageSetup) pageSetup.value = { ...pageSetup.value, ...parsed.pageSetup };
      activeDocId.value = docs.value[0]!.id;
      openTabIds.value = [activeDocId.value];
      persistAll();
      nextTick(() => hydrateEditorForActiveDoc());
      showToast(`Restored ${docs.value.length} documents`, 'success');
    } catch {
      showToast('Could not parse backup JSON', 'warning');
    }
  };
  reader.readAsText(file);
}

async function copyDocumentAs(kind: 'md' | 'text') {
  openMenu.value = null;
  if (!editor.value) return;
  const out = kind === 'md' ? turndown.turndown(editor.value.getHTML()) : editor.value.getText({ blockSeparator: '\n' });
  try {
    await navigator.clipboard.writeText(out);
    showToast(kind === 'md' ? 'Copied as Markdown' : 'Copied plain text', 'success');
  } catch {
    showToast('Clipboard write blocked by browser', 'warning');
  }
}

function printDocument() {
  flushSaveNow();
  openMenu.value = null;
  if (!editor.value) return;
  const cfg = pageSetup.value;
  const marginCss = cfg.margins === 'narrow' ? '12mm' : cfg.margins === 'wide' ? '26mm' : '18mm';
  const safeTitle = DOMPurify.sanitize(documentTitle.value || 'Document');
  const safeWatermark = DOMPurify.sanitize(cfg.watermark.trim());
  const dateStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  const printHtml = `<!doctype html><html><head><meta charset="utf-8" /><title>${safeTitle}</title><style>
@page { size: ${cfg.paperSize.toUpperCase()} ${cfg.orientation}; margin: ${marginCss}; }
body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: #0f172a; font-size: 13px; line-height: 1.6; }
.ph { display:flex; justify-content:space-between; border-bottom:1px solid #cbd5e1; padding-bottom:6px; margin-bottom:14px; font-size:11px; color:#64748b; }
.pf { margin-top:22px; border-top:1px solid #e2e8f0; padding-top:6px; font-size:10px; color:#64748b; text-align:right; }
.wm { position:fixed; inset:0; display:flex; align-items:center; justify-content:center; pointer-events:none; z-index:-1; font-size:70px; font-weight:900; letter-spacing:.2em; color:rgba(148,163,184,.16); transform:rotate(-32deg); }
h1{font-size:24px;margin:0 0 10px;} h2{font-size:18px;margin:16px 0 6px;} h3{font-size:14px;margin:12px 0 4px;}
table{width:100%;border-collapse:collapse;margin:12px 0;} th,td{border:1px solid #cbd5e1;padding:6px 9px;vertical-align:top;} th{background:#eff6ff;color:#1e3a8a;font-weight:700;text-align:left;}
pre{background:#0f172a;color:#f8fafc;padding:12px;border-radius:6px;overflow-x:auto;font-size:11.5px;} code{background:#f1f5f9;padding:1px 4px;border-radius:3px;font-family:monospace;} pre code{background:transparent;padding:0;}
blockquote{border-left:3px solid #2563eb;padding-left:12px;color:#475569;font-style:italic;}
[data-callout]{padding:10px 14px;border-radius:6px;margin:10px 0;border-left:4px solid #2563eb;background:#eff6ff;}
[data-callout="warning"]{border-left-color:#f59e0b;background:#fffbeb;} [data-callout="success"]{border-left-color:#10b981;background:#ecfdf5;} [data-callout="danger"]{border-left-color:#e11d48;background:#fff1f2;}
[data-columns="2"]{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:10px 0;} [data-columns="3"]{display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px;margin:10px 0;}
[data-page-break]{page-break-before:always;break-before:page;height:0;overflow:hidden;}
[data-align="center"]{text-align:center;} [data-align="right"]{text-align:right;} [data-align="justify"]{text-align:justify;}
[data-img-width="25"]{width:25%;} [data-img-width="50"]{width:50%;} [data-img-width="75"]{width:75%;} [data-img-align="center"]{display:block;margin:0 auto;} [data-img-align="right"]{display:block;margin-left:auto;}
img{max-width:100%;height:auto;border-radius:6px;} ul[data-type="taskList"]{list-style:none;padding-left:4px;} ul[data-type="taskList"] li{display:flex;align-items:flex-start;gap:6px;}
</style></head><body>${safeWatermark ? `<div class="wm">${safeWatermark}</div>` : ''}${cfg.showPrintHeader ? `<div class="ph"><strong>${safeTitle}</strong><span>${dateStr}</span></div>` : ''}${sanitizeHtml(editor.value.getHTML())}${cfg.showPrintFooter ? `<div class="pf">${safeTitle} • Text Studio Pro</div>` : ''}</body></html>`;

  const blobUrl = URL.createObjectURL(new Blob([printHtml], { type: 'text/html;charset=utf-8' }));
  const w = window.open(blobUrl, '_blank', 'noopener,noreferrer');
  if (!w) { URL.revokeObjectURL(blobUrl); showToast('Allow popups to open Print / PDF', 'warning'); return; }
  w.addEventListener('load', () => { w.focus(); w.print(); URL.revokeObjectURL(blobUrl); }, { once: true });
}

// Command Palette (Ctrl+Shift+P)
interface PaletteCommand { id: string; label: string; group: string; shortcut?: string; run: () => void; }
const allPaletteCommands = computed<PaletteCommand[]>(() => [
  { id: 'new-doc', label: 'New Blank Document', group: 'File', shortcut: 'Alt+N', run: () => createNewDoc() },
  { id: 'save-snap', label: 'Save Version Snapshot', group: 'File', run: () => createSnapshot() },
  { id: 'page-setup', label: 'Page Setup (Paper, Margins, Watermark)', group: 'File', run: () => openModal('pageSetup') },
  { id: 'export-md', label: 'Export Markdown (.md)', group: 'Export', run: () => exportDocument('md') },
  { id: 'export-html', label: 'Export HTML (.html)', group: 'Export', run: () => exportDocument('html') },
  { id: 'export-txt', label: 'Export Plain Text (.txt)', group: 'Export', run: () => exportDocument('txt') },
  { id: 'export-backup', label: 'Download Workspace JSON Backup', group: 'Export', run: () => exportWorkspaceBackup() },
  { id: 'print', label: 'Print / Save as PDF', group: 'Export', shortcut: 'Ctrl+P', run: () => printDocument() },
  { id: 'mode-rich', label: 'View: Rich Document Canvas', group: 'View', run: () => setViewMode('rich') },
  { id: 'mode-split', label: 'View: Split Rich ↔ Live Markdown', group: 'View', run: () => setViewMode('split') },
  { id: 'mode-source', label: 'View: Clean HTML Source', group: 'View', run: () => setViewMode('source') },
  { id: 'toggle-zen', label: 'Toggle Zen Focus Mode', group: 'View', shortcut: 'Ctrl+⇧+M', run: () => { isZenMode.value = !isZenMode.value; } },
  { id: 'toggle-full', label: 'Toggle Fullscreen Studio', group: 'View', run: () => { isFullscreen.value = !isFullscreen.value; } },
  { id: 'find', label: 'Find & Replace (Inline Regex)', group: 'Edit', shortcut: 'Ctrl+F', run: () => openFindBar() },
  { id: 'ins-table', label: 'Insert Table (3 × 4)', group: 'Insert', run: () => insertTable(3, 4) },
  { id: 'ins-cols', label: 'Insert 2-Column Layout', group: 'Insert', run: () => editor.value?.chain().focus().insertStudioColumns(2).run() },
  { id: 'ins-check', label: 'Insert Interactive Checklist', group: 'Insert', run: () => editor.value?.chain().focus().toggleTaskList().run() },
  { id: 'ins-emoji', label: 'Open Emoji Picker (1,900+)', group: 'Insert', run: () => { vaultTab.value = 'emojis'; openMenu.value = 'vault'; } },
  { id: 'ins-symbol', label: 'Open Symbol Vault (220+)', group: 'Insert', run: () => { vaultTab.value = 'symbols'; openMenu.value = 'vault'; } },
  ...starterTemplates.map(t => ({ id: `tpl-${t.id}`, label: `Template: ${t.name}`, group: 'Templates', run: () => createNewDoc(t) })),
  ...docs.value.map(d => ({ id: `open-${d.id}`, label: `Open Document: ${d.title}`, group: 'Documents', run: () => openDocInTab(d.id) })),
]);

const filteredPaletteCommands = computed(() => {
  const q = cmdQuery.value.trim().toLowerCase();
  if (!q) return allPaletteCommands.value.slice(0, 14);
  return allPaletteCommands.value.filter(c => c.label.toLowerCase().includes(q) || c.group.toLowerCase().includes(q)).slice(0, 14);
});

function runPaletteCommand(cmd: PaletteCommand) {
  activeModal.value = null;
  cmd.run();
}

function toggleMenu(key: Exclude<MenuKey, null>) {
  openMenu.value = openMenu.value === key ? null : key;
}

function handleDocumentMouseDown(e: MouseEvent) {
  if (openMenu.value && !(e.target as HTMLElement | null)?.closest('[data-studio-menu]')) {
    openMenu.value = null;
  }
}

function handleGlobalKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (activeModal.value) { e.preventDefault(); activeModal.value = null; return; }
    if (openMenu.value) { e.preventDefault(); openMenu.value = null; return; }
    if (showFindBar.value) { e.preventDefault(); closeFindBar(); return; }
    if (isZenMode.value) { e.preventDefault(); isZenMode.value = false; return; }
    return;
  }
  if (activeModal.value === 'commandPalette') {
    const len = filteredPaletteCommands.value.length;
    if (e.key === 'ArrowDown' && len > 0) { e.preventDefault(); cmdSelectedIndex.value = (cmdSelectedIndex.value + 1) % len; return; }
    if (e.key === 'ArrowUp' && len > 0) { e.preventDefault(); cmdSelectedIndex.value = (cmdSelectedIndex.value - 1 + len) % len; return; }
    if (e.key === 'Enter') { e.preventDefault(); const t = filteredPaletteCommands.value[cmdSelectedIndex.value]; if (t) runPaletteCommand(t); return; }
  }
  if (e.altKey && e.key.toLowerCase() === 'n') { e.preventDefault(); createNewDoc(); return; }
  if (!(e.ctrlKey || e.metaKey)) return;
  const k = e.key.toLowerCase();
  if (e.shiftKey && k === 'p') { e.preventDefault(); openModal('commandPalette'); }
  else if (e.shiftKey && k === 'm') { e.preventDefault(); isZenMode.value = !isZenMode.value; }
  else if (k === 's') { e.preventDefault(); flushSaveNow(); showToast('Saved to workspace', 'success'); }
  else if (k === 'f' || k === 'h') { e.preventDefault(); openFindBar(); }
  else if (k === 'k') { e.preventDefault(); openModal('link'); }
  else if (k === 'p') { e.preventDefault(); printDocument(); }
  else if (k === '\\') { e.preventDefault(); showSidebar.value = !showSidebar.value; }
}

watch(activeDocId, hydrateEditorForActiveDoc);
watch(() => editor.value, (ed) => { if (ed) hydrateEditorForActiveDoc(); });

onMounted(() => {
  loadWorkspace();
  window.addEventListener('keydown', handleGlobalKeyDown);
  document.addEventListener('mousedown', handleDocumentMouseDown);
  nextTick(() => { hydrateEditorForActiveDoc(); editor.value?.commands.focus(); });
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeyDown);
  document.removeEventListener('mousedown', handleDocumentMouseDown);
  if (autoSaveTimer) { clearTimeout(autoSaveTimer); autoSaveTimer = null; }
  if (toastTimer) clearTimeout(toastTimer);
  if (mdSyncTimer) clearTimeout(mdSyncTimer);
  if (editor.value && !editor.value.isDestroyed) {
    editor.value.destroy();
  }
});

function handleClose() {
  flushSaveNow();
  emit('close');
}
</script>

<template>
  <div
    ref="modalRootRef"
    class="fixed inset-0 z-[100000] flex items-center justify-center bg-slate-950/60 dark:bg-black/80 backdrop-blur-md transition-all"
    :class="isFullscreen ? 'p-0' : 'p-2 sm:p-4'"
  >
    <div
      class="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 shadow-2xl w-full overflow-hidden flex flex-col transition-all duration-200"
      :class="isFullscreen ? 'h-screen max-w-none rounded-none border-0' : 'max-w-[96rem] h-[96vh] sm:h-[93vh] rounded-2xl'"
    >
      <!-- 1. Enterprise Command & Menu Bar -->
      <header class="relative z-40 flex items-center gap-2 border-b border-slate-800 bg-slate-900 dark:bg-zinc-950 px-3 h-11 shrink-0 text-xs text-slate-200">
        <div class="flex items-center gap-2 pr-2 border-r border-slate-700/80">
          <span class="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 via-cyan-400 to-amber-400 text-[11px] font-black text-slate-950">T</span>
          <span class="hidden sm:inline font-black tracking-tight text-white">Text Studio</span>
          <span class="hidden md:inline rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-widest text-cyan-300">Enterprise</span>
        </div>

        <nav v-if="!isZenMode" class="flex items-center gap-0.5 text-[11px] font-semibold" data-studio-menu>
          <div class="relative">
            <button type="button" class="px-2.5 py-1 rounded-lg hover:bg-white/10 hover:text-white cursor-pointer" :class="{ 'bg-white/15 text-white': openMenu === 'file' }" @click="toggleMenu('file')">File</button>
            <div v-if="openMenu === 'file'" class="studio-dropdown left-0 w-60">
              <button type="button" class="studio-menu-item" @click="createNewDoc()"><span>New Blank Document</span><kbd>Alt+N</kbd></button>
              <button type="button" class="studio-menu-item" @click="openMenu = 'templates'"><span>New from Template…</span><span>▸</span></button>
              <button type="button" class="studio-menu-item" @click="importFileRef?.click()"><span>Import (.md / .html / .txt)</span></button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="flushSaveNow(); openMenu = null; showToast('Saved', 'success')"><span>Save Now</span><kbd>Ctrl+S</kbd></button>
              <button type="button" class="studio-menu-item" @click="createSnapshot(); openMenu = null"><span>Save Version Snapshot</span></button>
              <button type="button" class="studio-menu-item" @click="openModal('pageSetup')"><span>Page Setup &amp; Watermark…</span></button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="exportDocument('md')"><span>Export Markdown (.md)</span></button>
              <button type="button" class="studio-menu-item" @click="exportDocument('html')"><span>Export HTML (.html)</span></button>
              <button type="button" class="studio-menu-item" @click="exportDocument('txt')"><span>Export Plain Text (.txt)</span></button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="exportWorkspaceBackup"><span>Backup Workspace (.json)</span></button>
              <button type="button" class="studio-menu-item" @click="backupFileRef?.click()"><span>Restore Backup (.json)</span></button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="printDocument"><span>Print / Save as PDF</span><kbd>Ctrl+P</kbd></button>
            </div>
          </div>

          <div class="relative">
            <button type="button" class="px-2.5 py-1 rounded-lg hover:bg-white/10 hover:text-white cursor-pointer" :class="{ 'bg-white/15 text-white': openMenu === 'edit' }" @click="toggleMenu('edit')">Edit</button>
            <div v-if="openMenu === 'edit'" class="studio-dropdown left-0 w-56">
              <button type="button" class="studio-menu-item" @click="editor?.chain().focus().undo().run(); openMenu = null"><span>Undo</span><kbd>Ctrl+Z</kbd></button>
              <button type="button" class="studio-menu-item" @click="editor?.chain().focus().redo().run(); openMenu = null"><span>Redo</span><kbd>Ctrl+Y</kbd></button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="openFindBar"><span>Find &amp; Replace (Regex)</span><kbd>Ctrl+F</kbd></button>
              <button type="button" class="studio-menu-item" @click="copyDocumentAs('md')"><span>Copy as Markdown</span></button>
              <button type="button" class="studio-menu-item" @click="copyDocumentAs('text')"><span>Copy Plain Text</span></button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="clearAllFormatting(); openMenu = null"><span>Clear Formatting</span></button>
            </div>
          </div>

          <div class="relative">
            <button type="button" class="px-2.5 py-1 rounded-lg hover:bg-white/10 hover:text-white cursor-pointer" :class="{ 'bg-white/15 text-white': openMenu === 'insert' }" @click="toggleMenu('insert')">Insert</button>
            <div v-if="openMenu === 'insert'" class="studio-dropdown left-0 w-60">
              <button type="button" class="studio-menu-item" @click="openMenu = 'tableGrid'"><span>Table Grid…</span><span>▸</span></button>
              <button type="button" class="studio-menu-item" @click="editor?.chain().focus().toggleTaskList().run(); openMenu = null"><span>Interactive Checklist</span></button>
              <button type="button" class="studio-menu-item" @click="openMenu = 'callouts'"><span>Callout Box…</span><span>▸</span></button>
              <button type="button" class="studio-menu-item" @click="editor?.chain().focus().insertStudioColumns(2).run(); openMenu = null"><span>2-Column Grid</span></button>
              <button type="button" class="studio-menu-item" @click="editor?.chain().focus().insertStudioColumns(3).run(); openMenu = null"><span>3-Column Grid</span></button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="openModal('link')"><span>Hyperlink</span><kbd>Ctrl+K</kbd></button>
              <button type="button" class="studio-menu-item" @click="openModal('image')"><span>Image (Upload / URL)</span></button>
              <button type="button" class="studio-menu-item" @click="openModal('code')"><span>Code Block</span></button>
              <button type="button" class="studio-menu-item" @click="vaultTab = 'emojis'; openMenu = 'vault'"><span>Emoji Picker (1,900+)</span></button>
              <button type="button" class="studio-menu-item" @click="vaultTab = 'symbols'; openMenu = 'vault'"><span>Symbol Vault (220+)</span></button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="editor?.chain().focus().setHorizontalRule().run(); openMenu = null"><span>Horizontal Divider</span></button>
              <button type="button" class="studio-menu-item" @click="editor?.chain().focus().insertContent({ type: 'pageBreak' }).run(); openMenu = null"><span>Page Break</span></button>
            </div>
          </div>

          <div class="relative">
            <button type="button" class="px-2.5 py-1 rounded-lg hover:bg-white/10 hover:text-white cursor-pointer" :class="{ 'bg-white/15 text-white': openMenu === 'view' }" @click="toggleMenu('view')">View</button>
            <div v-if="openMenu === 'view'" class="studio-dropdown left-0 w-60">
              <button type="button" class="studio-menu-item" @click="setViewMode('rich')"><span>Rich Document View</span></button>
              <button type="button" class="studio-menu-item" @click="setViewMode('split')"><span>Split Rich ↔ Live Markdown</span></button>
              <button type="button" class="studio-menu-item" @click="setViewMode('source')"><span>Clean HTML Source</span></button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="canvasMode = canvasMode === 'paper' ? 'fluid' : 'paper'; openMenu = null"><span>{{ canvasMode === 'paper' ? 'Fluid Wide Canvas' : 'A4 Paper Sheet' }}</span></button>
              <button type="button" class="studio-menu-item" @click="showSidebar = !showSidebar; openMenu = null"><span>Toggle Inspector Panel</span><kbd>Ctrl+\</kbd></button>
              <button type="button" class="studio-menu-item" @click="isZenMode = !isZenMode; openMenu = null"><span>Zen Focus Mode</span><kbd>Ctrl+⇧+M</kbd></button>
              <button type="button" class="studio-menu-item" @click="isFullscreen = !isFullscreen; openMenu = null"><span>{{ isFullscreen ? 'Exit Fullscreen' : 'Fullscreen' }}</span></button>
            </div>
          </div>

          <div v-if="openMenu === 'templates'" class="studio-dropdown left-2 w-76 p-2 space-y-1">
            <p class="px-2 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400">Enterprise Templates</p>
            <button v-for="tpl in starterTemplates" :key="tpl.id" type="button" class="w-full text-left rounded-lg px-2.5 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer" @click="createNewDoc(tpl)">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold text-slate-900 dark:text-white">{{ tpl.name }}</span>
                <span class="rounded bg-slate-100 dark:bg-zinc-800 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500">{{ tpl.category }}</span>
              </div>
              <span class="block text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5">{{ tpl.description }}</span>
            </button>
          </div>
        </nav>

        <!-- Mode Switcher -->
        <div v-if="!isZenMode" class="hidden lg:inline-flex items-center rounded-lg bg-white/8 p-0.5 ml-2 text-[10px] font-extrabold uppercase tracking-wider">
          <button type="button" class="px-2 py-1 rounded-md cursor-pointer" :class="viewMode === 'rich' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'" @click="setViewMode('rich')">Rich</button>
          <button type="button" class="px-2 py-1 rounded-md cursor-pointer" :class="viewMode === 'split' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'" @click="setViewMode('split')">Split MD</button>
          <button type="button" class="px-2 py-1 rounded-md cursor-pointer" :class="viewMode === 'source' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'" @click="setViewMode('source')">HTML</button>
        </div>

        <button type="button" class="hidden xl:inline-flex items-center gap-2 ml-2 h-7 px-2.5 rounded-lg bg-white/8 border border-white/10 text-[11px] text-slate-300 hover:bg-white/15 hover:text-white cursor-pointer" @click="openModal('commandPalette')">
          <UIcon name="i-lucide-search" class="w-3.5 h-3.5 text-cyan-400" />
          <span>Commands…</span>
          <kbd class="px-1 py-0.5 rounded bg-white/10 font-mono text-[9px]">Ctrl+⇧+P</kbd>
        </button>

        <div class="ml-auto flex items-center gap-1.5">
          <span class="hidden sm:inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider" :class="saveStatus === 'saved' ? 'bg-emerald-500/15 text-emerald-300' : saveStatus === 'saving' ? 'bg-amber-500/20 text-amber-300' : 'bg-sky-500/20 text-sky-300'">
            <span class="h-1.5 w-1.5 rounded-full" :class="saveStatus === 'saved' ? 'bg-emerald-400' : saveStatus === 'saving' ? 'bg-amber-400 animate-pulse' : 'bg-sky-400'" />
            {{ saveStatusLabel }}
          </span>
          <button type="button" class="h-7 px-2 rounded-lg text-[10px] font-extrabold uppercase cursor-pointer" :class="isZenMode ? 'bg-cyan-400 text-slate-950' : 'bg-white/8 text-slate-300 hover:bg-white/15 hover:text-white'" @click="isZenMode = !isZenMode">{{ isZenMode ? 'Exit Zen' : 'Zen' }}</button>
          <button type="button" title="Fullscreen" class="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/8 text-slate-300 hover:bg-white/15 hover:text-white cursor-pointer" @click="isFullscreen = !isFullscreen">
            <UIcon :name="isFullscreen ? 'i-lucide-minimize-2' : 'i-lucide-maximize-2'" class="w-3.5 h-3.5" />
          </button>
          <button type="button" title="Toggle Inspector (Ctrl+\)" class="hidden md:inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/8 text-slate-300 hover:bg-white/15 hover:text-white cursor-pointer" @click="showSidebar = !showSidebar">
            <UIcon name="i-lucide-panel-right" class="w-3.5 h-3.5" />
          </button>
          <button type="button" class="md:hidden h-7 px-2 rounded-lg bg-blue-500/25 text-blue-300 text-[10px] font-black uppercase cursor-pointer" @click="showMobileSidebar = !showMobileSidebar">Panel</button>
          <button type="button" title="Close Studio" class="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/8 text-slate-300 hover:bg-rose-500 hover:text-white cursor-pointer" @click="handleClose">
            <UIcon name="i-lucide-x" class="w-4 h-4" />
          </button>
        </div>
      </header>

      <!-- 2. Multi-Tab Document Bar -->
      <div v-if="!isZenMode" class="shrink-0 flex items-center gap-1 px-2.5 pt-1.5 bg-slate-100 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 overflow-x-auto">
        <div
          v-for="tab in openTabDocs"
          :key="tab.id"
          class="inline-flex items-center gap-1.5 max-w-52 px-2.5 py-1.5 rounded-t-lg text-xs font-bold border border-b-0 transition cursor-pointer shrink-0"
          :class="tab.id === activeDocId ? 'bg-white dark:bg-zinc-950 border-slate-200 dark:border-zinc-800 text-blue-600 dark:text-blue-400' : 'bg-slate-200/60 dark:bg-zinc-900/60 border-transparent text-slate-600 dark:text-zinc-400 hover:bg-slate-200 dark:hover:bg-zinc-800'"
          @click="openDocInTab(tab.id)"
        >
          <span v-if="tab.pinned" class="text-[10px] text-amber-500">★</span>
          <span class="truncate">{{ tab.title || 'Untitled' }}</span>
          <button v-if="openTabDocs.length > 1" type="button" title="Close tab" class="ml-1 rounded p-0.5 opacity-60 hover:opacity-100 hover:bg-slate-200 dark:hover:bg-zinc-700 cursor-pointer" @click.stop="closeTab(tab.id)">
            <UIcon name="i-lucide-x" class="w-3 h-3" />
          </button>
        </div>

        <button type="button" title="New Document Tab" class="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-zinc-800 cursor-pointer shrink-0" @click="createNewDoc()">
          <UIcon name="i-lucide-plus" class="w-3.5 h-3.5" />
        </button>

        <div class="ml-auto flex items-center gap-2 pb-1 pl-3 min-w-44 max-w-xs">
          <input v-model="documentTitle" type="text" placeholder="Document title…" class="w-full h-6.5 rounded-md border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500" @input="saveStatus = 'editing'; saveStatusLabel = 'Editing'; queueSave()" />
        </div>
      </div>

      <!-- 3. Enterprise Formatting Ribbon & Contextual Bars -->
      <div v-if="!isZenMode && editor && viewMode !== 'source'" class="relative z-[35] shrink-0 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/95 dark:bg-zinc-900/95 px-2.5 py-1.5 space-y-1.5" data-studio-menu>
        <div class="flex flex-wrap items-center gap-1">
          <div class="tb-group">
            <button type="button" class="tb-btn" title="Undo (Ctrl+Z)" :disabled="!editor.can().undo()" @click="editor.chain().focus().undo().run()"><UIcon name="i-lucide-undo-2" class="w-3.5 h-3.5" /></button>
            <button type="button" class="tb-btn" title="Redo (Ctrl+Y)" :disabled="!editor.can().redo()" @click="editor.chain().focus().redo().run()"><UIcon name="i-lucide-redo-2" class="w-3.5 h-3.5" /></button>
          </div>

          <div class="tb-group px-1 gap-1">
            <select :value="activeBlockType" aria-label="Block Type" class="tb-select" @change="setBlockType(($event.target as HTMLSelectElement).value)">
              <option value="p">Normal</option>
              <option value="h1">Heading 1</option>
              <option value="h2">Heading 2</option>
              <option value="h3">Heading 3</option>
              <option value="blockquote">Quote</option>
              <option value="codeBlock">Code Block</option>
            </select>
            <select :value="activeFont" aria-label="Font Family" class="tb-select" @change="editor.chain().focus().setStudioFontFamily(($event.target as HTMLSelectElement).value).run()">
              <option v-for="f in STUDIO_FONTS" :key="f.key" :value="f.key">{{ f.label }}</option>
            </select>
            <div class="inline-flex items-center">
              <button type="button" class="tb-btn w-5" title="Smaller" @click="stepFontSize(-1)">−</button>
              <select :value="activeFontSize" aria-label="Font Size" class="tb-select w-16 text-center" @change="editor.chain().focus().setStudioFontSize(($event.target as HTMLSelectElement).value).run()">
                <option v-for="sz in STUDIO_FONT_SIZES" :key="sz.key" :value="sz.key">{{ sz.label }}</option>
              </select>
              <button type="button" class="tb-btn w-5" title="Larger" @click="stepFontSize(1)">+</button>
            </div>
            <select :value="activeLineHeight" aria-label="Line Spacing" class="tb-select hidden xl:block" @change="editor.chain().focus().setStudioLineHeight(($event.target as HTMLSelectElement).value as StudioLineHeight).run()">
              <option v-for="lh in STUDIO_LINE_HEIGHTS" :key="lh.key" :value="lh.key">{{ lh.label }}</option>
            </select>
          </div>

          <div class="tb-group">
            <button type="button" class="tb-btn font-black" :class="{ 'tb-active': editor.isActive('bold') }" title="Bold (Ctrl+B)" @click="editor.chain().focus().toggleBold().run()">B</button>
            <button type="button" class="tb-btn italic font-serif" :class="{ 'tb-active': editor.isActive('italic') }" title="Italic (Ctrl+I)" @click="editor.chain().focus().toggleItalic().run()">I</button>
            <button type="button" class="tb-btn underline" :class="{ 'tb-active': editor.isActive('underline') }" title="Underline (Ctrl+U)" @click="editor.chain().focus().toggleUnderline().run()">U</button>
            <button type="button" class="tb-btn line-through" :class="{ 'tb-active': editor.isActive('strike') }" title="Strike" @click="editor.chain().focus().toggleStrike().run()">S</button>
            <button type="button" class="tb-btn text-[10px] font-bold" :class="{ 'tb-active': editor.isActive('superscript') }" title="Superscript" @click="editor.chain().focus().toggleSuperscript().run()">X²</button>
            <button type="button" class="tb-btn text-[10px] font-bold" :class="{ 'tb-active': editor.isActive('subscript') }" title="Subscript" @click="editor.chain().focus().toggleSubscript().run()">X₂</button>
            <button type="button" class="tb-btn font-mono text-[10px]" :class="{ 'tb-active': editor.isActive('code') }" title="Inline Code" @click="editor.chain().focus().toggleCode().run()">&lt;/&gt;</button>

            <div class="relative">
              <button type="button" class="tb-btn flex-col gap-0.5" title="Text Color" @click="toggleMenu('textColor')">
                <span class="text-[11px] font-black leading-none">A</span>
                <span class="swatch-bar h-1 w-3.5 rounded-full" :data-swatch-text="activeTextColor" />
              </button>
              <div v-if="openMenu === 'textColor'" class="studio-dropdown left-0 w-56 p-2.5 space-y-2">
                <div class="flex items-center justify-between text-[10px] font-extrabold uppercase text-slate-400">
                  <span>Text Color</span>
                  <button type="button" class="text-blue-600 hover:underline cursor-pointer" @click="editor.chain().focus().setStudioTextColor(null).run(); openMenu = null">Reset</button>
                </div>
                <div class="grid grid-cols-5 gap-1.5">
                  <button v-for="sw in STUDIO_TEXT_COLORS" :key="sw.key" type="button" :title="sw.label" class="swatch-dot h-6 rounded-md border border-slate-300 dark:border-zinc-600 hover:scale-105 cursor-pointer" :class="{ 'ring-2 ring-blue-500': activeTextColor === sw.key }" :data-swatch-text="sw.key" @click="editor.chain().focus().setStudioTextColor(sw.key).run(); openMenu = null" />
                </div>
              </div>
            </div>

            <div class="relative">
              <button type="button" class="tb-btn flex-col gap-0.5" title="Highlight Color" @click="toggleMenu('highlight')">
                <UIcon name="i-lucide-highlighter" class="w-3 h-3" />
                <span class="swatch-bar h-1 w-3.5 rounded-full" :data-swatch-hl="activeHighlight" />
              </button>
              <div v-if="openMenu === 'highlight'" class="studio-dropdown left-0 w-52 p-2.5 space-y-2">
                <div class="flex items-center justify-between text-[10px] font-extrabold uppercase text-slate-400">
                  <span>Highlight</span>
                  <button type="button" class="text-blue-600 hover:underline cursor-pointer" @click="editor.chain().focus().setStudioHighlight(null).run(); openMenu = null">None</button>
                </div>
                <div class="grid grid-cols-5 gap-1.5">
                  <button v-for="sw in STUDIO_HIGHLIGHT_COLORS" :key="sw.key" type="button" :title="sw.label" class="swatch-dot h-6 rounded-md border border-slate-300 dark:border-zinc-600 hover:scale-105 cursor-pointer" :class="{ 'ring-2 ring-blue-500': activeHighlight === sw.key }" :data-swatch-hl="sw.key" @click="editor.chain().focus().setStudioHighlight(sw.key).run(); openMenu = null" />
                </div>
              </div>
            </div>

            <div class="relative">
              <button type="button" class="tb-btn text-[10px] font-extrabold" title="Transform Case" @click="toggleMenu('caseMenu')">Aa</button>
              <div v-if="openMenu === 'caseMenu'" class="studio-dropdown left-0 w-40">
                <button type="button" class="studio-menu-item" @click="applyCaseTransform('upper')"><span>UPPERCASE</span></button>
                <button type="button" class="studio-menu-item" @click="applyCaseTransform('lower')"><span>lowercase</span></button>
                <button type="button" class="studio-menu-item" @click="applyCaseTransform('title')"><span>Title Case</span></button>
                <button type="button" class="studio-menu-item" @click="applyCaseTransform('sentence')"><span>Sentence case</span></button>
              </div>
            </div>

            <button type="button" class="tb-btn" title="Clear Formatting" @click="clearAllFormatting"><UIcon name="i-lucide-remove-formatting" class="w-3.5 h-3.5" /></button>
          </div>

          <div class="tb-group">
            <button type="button" class="tb-btn" :class="{ 'tb-active': activeAlign === 'left' }" title="Align Left" @click="editor.chain().focus().setStudioAlign('left').run()"><UIcon name="i-lucide-align-left" class="w-3.5 h-3.5" /></button>
            <button type="button" class="tb-btn" :class="{ 'tb-active': activeAlign === 'center' }" title="Align Center" @click="editor.chain().focus().setStudioAlign('center').run()"><UIcon name="i-lucide-align-center" class="w-3.5 h-3.5" /></button>
            <button type="button" class="tb-btn" :class="{ 'tb-active': activeAlign === 'right' }" title="Align Right" @click="editor.chain().focus().setStudioAlign('right').run()"><UIcon name="i-lucide-align-right" class="w-3.5 h-3.5" /></button>
            <button type="button" class="tb-btn" :class="{ 'tb-active': activeAlign === 'justify' }" title="Justify" @click="editor.chain().focus().setStudioAlign('justify').run()"><UIcon name="i-lucide-align-justify" class="w-3.5 h-3.5" /></button>
          </div>

          <div class="tb-group">
            <button type="button" class="tb-btn" :class="{ 'tb-active': editor.isActive('bulletList') }" title="Bullet List" @click="editor.chain().focus().toggleBulletList().run()"><UIcon name="i-lucide-list" class="w-3.5 h-3.5" /></button>
            <button type="button" class="tb-btn" :class="{ 'tb-active': editor.isActive('orderedList') }" title="Numbered List" @click="editor.chain().focus().toggleOrderedList().run()"><UIcon name="i-lucide-list-ordered" class="w-3.5 h-3.5" /></button>
            <button type="button" class="tb-btn" :class="{ 'tb-active': editor.isActive('taskList') }" title="Checklist" @click="editor.chain().focus().toggleTaskList().run()"><UIcon name="i-lucide-list-checks" class="w-3.5 h-3.5" /></button>
            <button type="button" class="tb-btn" title="Outdent" @click="editor.chain().focus().adjustStudioIndent(-1).run()"><UIcon name="i-lucide-outdent" class="w-3.5 h-3.5" /></button>
            <button type="button" class="tb-btn" title="Indent" @click="editor.chain().focus().adjustStudioIndent(1).run()"><UIcon name="i-lucide-indent" class="w-3.5 h-3.5" /></button>
          </div>

          <div class="tb-group">
            <div class="relative">
              <button type="button" class="tb-btn px-1.5 gap-1 text-[11px] font-bold" :class="{ 'tb-active': openMenu === 'tableGrid' }" title="Insert Table" @click="toggleMenu('tableGrid')">
                <UIcon name="i-lucide-table" class="w-3.5 h-3.5" /><span class="hidden sm:inline">Table</span>
              </button>
              <div v-if="openMenu === 'tableGrid'" class="studio-dropdown left-0 w-56 p-2.5 space-y-2">
                <div class="flex items-center justify-between text-[10px] font-extrabold uppercase text-slate-400">
                  <span>Grid Table</span>
                  <span class="font-mono text-blue-600 dark:text-blue-400">{{ tableGridHover.r || 3 }} × {{ tableGridHover.c || 4 }}</span>
                </div>
                <div class="grid grid-cols-6 gap-1" @mouseleave="tableGridHover = { r: 0, c: 0 }">
                  <template v-for="r in 6" :key="r">
                    <button v-for="c in 6" :key="`${r}-${c}`" type="button" class="h-5 rounded border cursor-pointer" :class="r <= tableGridHover.r && c <= tableGridHover.c ? 'bg-blue-500 border-blue-600' : 'bg-slate-50 dark:bg-zinc-800 border-slate-300 dark:border-zinc-700'" @mouseenter="tableGridHover = { r, c }" @click="insertTable(r, c)" />
                  </template>
                </div>
              </div>
            </div>

            <div class="relative">
              <button type="button" class="tb-btn px-1.5" :class="{ 'tb-active': openMenu === 'callouts' }" title="Callout Box" @click="toggleMenu('callouts')"><UIcon name="i-lucide-message-square-warning" class="w-3.5 h-3.5" /></button>
              <div v-if="openMenu === 'callouts'" class="studio-dropdown left-0 w-44">
                <button type="button" class="studio-menu-item text-blue-600 dark:text-blue-400" @click="editor.chain().focus().insertStudioCallout('info').run(); openMenu = null"><span>ℹ️ Info Note</span></button>
                <button type="button" class="studio-menu-item text-amber-600 dark:text-amber-400" @click="editor.chain().focus().insertStudioCallout('warning').run(); openMenu = null"><span>⚠️ Warning</span></button>
                <button type="button" class="studio-menu-item text-emerald-600 dark:text-emerald-400" @click="editor.chain().focus().insertStudioCallout('success').run(); openMenu = null"><span>✅ Approved</span></button>
                <button type="button" class="studio-menu-item text-rose-600 dark:text-rose-400" @click="editor.chain().focus().insertStudioCallout('danger').run(); openMenu = null"><span>🚨 Critical</span></button>
              </div>
            </div>

            <button type="button" class="tb-btn" title="Insert 2-Column Grid" @click="editor.chain().focus().insertStudioColumns(2).run()"><UIcon name="i-lucide-columns-2" class="w-3.5 h-3.5" /></button>
            <button type="button" class="tb-btn" title="Hyperlink (Ctrl+K)" :class="{ 'tb-active': editor.isActive('link') }" @click="openModal('link')"><UIcon name="i-lucide-link" class="w-3.5 h-3.5" /></button>
            <button type="button" class="tb-btn" title="Insert Image" @click="openModal('image')"><UIcon name="i-lucide-image" class="w-3.5 h-3.5" /></button>
            <button type="button" class="tb-btn" title="Code Block" @click="openModal('code')"><UIcon name="i-lucide-code-2" class="w-3.5 h-3.5" /></button>

            <!-- Unified 1,900+ Offline Emoji & 220+ Symbol Vault -->
            <div class="relative">
              <button type="button" class="tb-btn px-2 text-[11px] font-extrabold" :class="{ 'tb-active': openMenu === 'vault' }" title="Symbols (220+) & Emojis (1,900+)" @click="toggleMenu('vault')">Ω / 😊</button>
              <div v-if="openMenu === 'vault'" class="studio-dropdown right-0 w-88 sm:w-96 max-w-[calc(100vw-2rem)] p-3 space-y-2.5">
                <div class="flex items-center justify-between gap-2">
                  <div class="inline-flex rounded-lg bg-slate-100 dark:bg-zinc-800 p-0.5 text-[11px] font-extrabold">
                    <button type="button" class="px-2.5 py-1 rounded-md cursor-pointer" :class="vaultTab === 'emojis' ? 'bg-white dark:bg-zinc-900 text-blue-600 dark:text-blue-400 shadow-xs' : 'text-slate-500'" @click="vaultTab = 'emojis'">😊 Emojis (1,900+)</button>
                    <button type="button" class="px-2.5 py-1 rounded-md cursor-pointer" :class="vaultTab === 'symbols' ? 'bg-white dark:bg-zinc-900 text-blue-600 dark:text-blue-400 shadow-xs' : 'text-slate-500'" @click="vaultTab = 'symbols'">Ω Symbols (220+)</button>
                  </div>
                  <button type="button" class="text-[10px] font-bold text-slate-400 hover:text-slate-700 cursor-pointer" @click="openMenu = null">✕</button>
                </div>

                <div class="flex items-center gap-1 overflow-x-auto pb-1.5 border-b border-slate-100 dark:border-zinc-800">
                  <span class="text-[9px] font-extrabold uppercase text-slate-400 mr-1 shrink-0">Recent</span>
                  <button v-for="ch in recentChars" :key="`r-${ch}`" type="button" class="h-7 min-w-7 px-1 rounded-md bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100 text-sm cursor-pointer shrink-0" @click="insertCharFromVault(ch)">{{ ch }}</button>
                </div>

                <input v-model="vaultSearch" type="text" :placeholder="vaultTab === 'emojis' ? 'Search 1,900+ emojis (check, fire, train, money…)' : 'Search symbols (rupee, ohm, phase, degree, arrow…)'" class="panel-input h-8" />

                <template v-if="vaultTab === 'emojis'">
                  <div v-if="!vaultSearch.trim()" class="flex items-center gap-1 overflow-x-auto pb-1">
                    <button v-for="cat in EMOJI_CATEGORIES" :key="cat.id" type="button" :title="cat.label" class="h-7 px-2 rounded-lg text-xs font-bold shrink-0 cursor-pointer" :class="activeEmojiCategory === cat.id ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700'" @click="activeEmojiCategory = cat.id">{{ cat.icon }}</button>
                  </div>
                  <div class="max-h-60 overflow-y-auto grid grid-cols-8 gap-1 pr-0.5">
                    <button v-for="(emo, idx) in visibleEmojis" :key="`${emo.char}-${idx}`" type="button" :title="emo.label" class="h-8 rounded-lg hover:bg-blue-50 dark:hover:bg-zinc-800 text-lg flex items-center justify-center cursor-pointer" @click="insertCharFromVault(emo.char)">{{ emo.char }}</button>
                    <p v-if="visibleEmojis.length === 0" class="col-span-8 py-6 text-center text-xs text-slate-400">No matching emojis.</p>
                  </div>
                </template>

                <div v-else class="max-h-64 overflow-y-auto space-y-2.5 pr-0.5">
                  <div v-for="grp in filteredSymbolGroups" :key="grp.id" class="space-y-1">
                    <p class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">{{ grp.label }}</p>
                    <div class="grid grid-cols-7 gap-1">
                      <button v-for="sym in grp.items" :key="`${grp.id}-${sym.char}`" type="button" :title="`${sym.name} (${sym.char})`" class="h-8 rounded-md bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm font-semibold hover:bg-blue-50 hover:border-blue-400 hover:text-blue-700 dark:hover:bg-blue-950/60 cursor-pointer" @click="insertCharFromVault(sym.char)">{{ sym.char }}</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <button type="button" class="tb-btn" title="Find & Replace (Ctrl+F)" :class="{ 'tb-active': showFindBar }" @click="openFindBar"><UIcon name="i-lucide-search" class="w-3.5 h-3.5" /></button>
          </div>
        </div>

        <!-- Contextual Selection Bar -->
        <div v-if="hasTextSelection && !inTableActive && !imageSelected" class="flex flex-wrap items-center gap-1 pt-1 border-t border-slate-200/80 dark:border-zinc-800 text-[11px]">
          <span class="text-[10px] font-black uppercase tracking-wider text-cyan-600 dark:text-cyan-400 mr-1">Selection ({{ selectedWordCount }}w):</span>
          <button type="button" class="tb-pill" @click="editor.chain().focus().toggleBold().run()">Bold</button>
          <button type="button" class="tb-pill" @click="editor.chain().focus().toggleItalic().run()">Italic</button>
          <button type="button" class="tb-pill" @click="editor.chain().focus().toggleUnderline().run()">Underline</button>
          <button type="button" class="tb-pill" @click="editor.chain().focus().setStudioHighlight('yellow').run()">Highlight</button>
          <button type="button" class="tb-pill" @click="openModal('link')">Link</button>
          <button type="button" class="tb-pill" @click="applyCaseTransform('upper')">UPPER</button>
          <button type="button" class="tb-pill" @click="applyCaseTransform('title')">Title</button>
          <button type="button" class="tb-pill" @click="sidebarTab = 'snippets'; showSidebar = true">Save Snippet</button>
        </div>

        <!-- Contextual Table Studio Bar -->
        <div v-if="inTableActive" class="flex flex-wrap items-center gap-1 pt-1 border-t border-slate-200 dark:border-zinc-800 text-[11px]">
          <span class="text-[10px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400 mr-1">Table:</span>
          <button type="button" class="tb-pill" @click="runTablePm(addRowBefore)">+ Row ↑</button>
          <button type="button" class="tb-pill" @click="runTablePm(addRowAfter)">+ Row ↓</button>
          <button type="button" class="tb-pill" @click="runTablePm(deleteRow)">− Row</button>
          <button type="button" class="tb-pill" @click="runTablePm(addColumnBefore)">+ Col ←</button>
          <button type="button" class="tb-pill" @click="runTablePm(addColumnAfter)">+ Col →</button>
          <button type="button" class="tb-pill" @click="runTablePm(deleteColumn)">− Col</button>
          <button type="button" class="tb-pill" @click="runTablePm(mergeCells)">Merge</button>
          <button type="button" class="tb-pill" @click="runTablePm(splitCell)">Split</button>
          <button type="button" class="tb-pill" @click="runTablePm(toggleHeaderRow)">Header</button>
          <button type="button" class="tb-pill" @click="handleTableSort('asc')">Sort ↑</button>
          <button type="button" class="tb-pill" @click="handleTableSort('desc')">Sort ↓</button>
          <button type="button" class="tb-pill text-amber-700 dark:text-amber-300" @click="handleTableAutoSum">Σ AutoSum</button>

          <div class="relative">
            <button type="button" class="tb-pill" @click="toggleMenu('cellBg')">Cell Fill ▾</button>
            <div v-if="openMenu === 'cellBg'" class="studio-dropdown left-0 w-48 p-2 grid grid-cols-3 gap-1">
              <button v-for="bg in STUDIO_CELL_BG_COLORS" :key="bg.key" type="button" class="flex items-center gap-1 rounded px-1.5 py-1 text-[10px] font-bold border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer" @click="editor.chain().focus().setStudioCellBg(bg.key).run(); openMenu = null">
                <span class="swatch-dot h-3 w-3 rounded border border-slate-300" :data-swatch-cell="bg.key" />
                <span class="truncate">{{ bg.label.split(' ').pop() }}</span>
              </button>
            </div>
          </div>

          <div class="relative">
            <button type="button" class="tb-pill" @click="toggleMenu('cellText')">Cell Text ▾</button>
            <div v-if="openMenu === 'cellText'" class="studio-dropdown left-0 w-48 p-2 grid grid-cols-5 gap-1">
              <button v-for="sw in STUDIO_TEXT_COLORS" :key="sw.key" type="button" :title="sw.label" class="swatch-dot h-6 rounded border border-slate-300 dark:border-zinc-600 cursor-pointer" :data-swatch-text="sw.key" @click="editor.chain().focus().setStudioCellTextColor(sw.key).run(); openMenu = null" />
            </div>
          </div>

          <button type="button" class="ml-auto tb-pill text-rose-600 dark:text-rose-400" @click="runTablePm(deleteTable)">Delete Table</button>
        </div>

        <!-- Contextual Image Toolbar -->
        <div v-if="imageSelected" class="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200 dark:border-zinc-800 text-[11px]">
          <span class="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">Image:</span>
          <button v-for="w in (['25', '50', '75', '100'] as StudioImageWidth[])" :key="w" type="button" class="tb-pill" :class="{ 'tb-active': activeImageAttrs.widthPct === w }" @click="updateImageAttr({ widthPct: w })">{{ w }}%</button>
          <span class="h-3.5 w-px bg-slate-300 dark:bg-zinc-700" />
          <button v-for="al in (['left', 'center', 'right'] as StudioImageAlign[])" :key="al" type="button" class="tb-pill capitalize" :class="{ 'tb-active': activeImageAttrs.align === al }" @click="updateImageAttr({ align: al })">{{ al }}</button>
          <span class="h-3.5 w-px bg-slate-300 dark:bg-zinc-700" />
          <button v-for="fr in (['none', 'border', 'shadow'] as StudioImageFrame[])" :key="fr" type="button" class="tb-pill capitalize" :class="{ 'tb-active': activeImageAttrs.frame === fr }" @click="updateImageAttr({ frame: fr })">{{ fr }}</button>
          <button type="button" class="ml-auto tb-pill text-rose-600 dark:text-rose-400" @click="editor.chain().focus().deleteSelection().run()">Remove</button>
        </div>

        <!-- Contextual Callout Switcher -->
        <div v-if="inCalloutActive && !inTableActive" class="flex flex-wrap items-center gap-1 pt-1 border-t border-slate-200 dark:border-zinc-800 text-[11px]">
          <span class="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mr-1">Callout Style:</span>
          <button v-for="t in (['info', 'warning', 'success', 'danger'] as StudioCalloutTone[])" :key="t" type="button" class="tb-pill capitalize" :class="{ 'tb-active': activeCalloutTone === t }" @click="editor.chain().focus().setStudioCalloutTone(t).run()">{{ t }}</button>
        </div>
      </div>

      <input ref="importFileRef" type="file" accept=".md,.markdown,.html,.htm,.txt" class="hidden" @change="handleImportDocFile" />
      <input ref="backupFileRef" type="file" accept=".json" class="hidden" @change="handleRestoreBackupFile" />

      <!-- 4. Main Workspace Area -->
      <div class="relative z-10 flex min-h-0 flex-1 overflow-hidden bg-slate-100/90 dark:bg-zinc-950">
        <!-- Document Canvas / Split Markdown / Source -->
        <div class="relative z-10 flex-1 min-w-0 min-h-0 flex overflow-hidden">
          <!-- Non-Blocking Inline Regex Find & Replace -->
          <div v-if="showFindBar" class="absolute right-4 top-3 z-30 w-88 max-w-[calc(100%-2rem)] rounded-2xl border border-slate-200 dark:border-zinc-700 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md p-3 shadow-2xl space-y-2 text-xs">
            <div class="flex items-center gap-1.5">
              <input v-model="findQuery" data-find-input type="text" placeholder="Find in document…" class="panel-input h-7.5 flex-1" @keydown.enter.prevent="stepSearch(1)" />
              <span class="font-mono text-[10px] font-bold text-slate-500 min-w-12 text-center">{{ searchState.matches.length > 0 ? `${searchState.activeIndex + 1}/${searchState.matches.length}` : '0/0' }}</span>
              <button type="button" class="tb-pill" @click="stepSearch(-1)">↑</button>
              <button type="button" class="tb-pill" @click="stepSearch(1)">↓</button>
              <button type="button" class="tb-pill" @click="closeFindBar">✕</button>
            </div>
            <div class="flex items-center gap-1.5">
              <input v-model="replaceQuery" type="text" placeholder="Replace with…" class="panel-input h-7.5 flex-1" @keydown.enter.prevent="replaceOneMatch" />
              <button type="button" class="tb-pill" @click="replaceOneMatch">One</button>
              <button type="button" class="tb-pill text-emerald-700 dark:text-emerald-400" @click="replaceAllMatches">All</button>
            </div>
            <div class="flex items-center gap-2 text-[10px] font-bold">
              <button type="button" class="tb-pill" :class="{ 'tb-active': findMatchCase }" title="Case Sensitive" @click="findMatchCase = !findMatchCase">Aa</button>
              <button type="button" class="tb-pill" :class="{ 'tb-active': findWholeWord }" title="Whole Word" @click="findWholeWord = !findWholeWord">W</button>
              <button type="button" class="tb-pill font-mono" :class="{ 'tb-active': findUseRegex }" title="Regular Expression" @click="findUseRegex = !findUseRegex">.*</button>
              <span v-if="searchState.error" class="text-rose-600 truncate">{{ searchState.error }}</span>
            </div>
          </div>

          <!-- Slash Command Palette ("/") -->
          <div v-if="slashOpen && filteredSlashCommands.length > 0" class="absolute left-6 top-4 z-30 w-76 max-w-[calc(100%-2rem)] max-h-80 overflow-y-auto rounded-2xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-2 shadow-2xl space-y-0.5">
            <div class="flex items-center justify-between px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              <span>Slash Commands {{ slashQuery ? `/${slashQuery}` : '' }}</span><span>↑↓ ↵</span>
            </div>
            <button v-for="(cmd, idx) in filteredSlashCommands" :key="cmd.id" type="button" class="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition cursor-pointer" :class="idx === slashSelectedIndex ? 'bg-blue-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-100'" @mousedown.prevent="executeSlashCommand(cmd.id)">
              <UIcon :name="cmd.icon" class="w-4 h-4 shrink-0" :class="idx === slashSelectedIndex ? 'text-white' : 'text-blue-600 dark:text-blue-400'" />
              <div class="min-w-0 flex-1">
                <p class="text-xs font-bold truncate">{{ cmd.label }}</p>
                <p class="text-[10px] truncate" :class="idx === slashSelectedIndex ? 'text-blue-100' : 'text-slate-500 dark:text-zinc-400'">{{ cmd.description }}</p>
              </div>
            </button>
          </div>

          <div v-show="viewMode !== 'source'" class="flex-1 min-w-0 min-h-0 overflow-y-auto p-3 sm:p-6 md:p-8">
            <div
              class="mx-auto bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 shadow-sm transition-all duration-200 min-h-full flex flex-col"
              :class="[canvasMode === 'paper' ? (pageSetup.orientation === 'landscape' ? 'max-w-[297mm] rounded-md p-6 sm:p-10' : 'max-w-[210mm] rounded-md p-6 sm:p-10 md:p-12') : 'max-w-none rounded-xl p-5 sm:p-8', `canvas-zoom-${canvasZoom}`]"
            >
              <EditorContent :editor="editor" class="studio-prosemirror flex-1 flex flex-col" />
            </div>
          </div>

          <div v-if="viewMode === 'split'" class="w-1/2 border-l border-slate-200 dark:border-zinc-800 bg-slate-950 text-slate-100 flex flex-col min-h-0">
            <div class="h-8 px-3 border-b border-slate-800 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-cyan-400 shrink-0">
              <span>Live Markdown (Bi-Directional)</span><span class="text-slate-500">Syncs live</span>
            </div>
            <textarea v-model="markdownDraft" class="flex-1 w-full bg-transparent p-4 font-mono text-xs leading-6 text-slate-100 outline-none resize-none" placeholder="# Write Markdown here…" @input="applyMarkdownDraftToRich" />
          </div>

          <div v-if="viewMode === 'source'" class="flex-1 bg-slate-950 text-slate-100 flex flex-col min-h-0">
            <div class="h-9 px-4 border-b border-slate-800 flex items-center justify-between text-xs shrink-0">
              <span class="font-extrabold uppercase tracking-wider text-amber-400 text-[10px]">Sanitized HTML Source</span>
              <div class="flex items-center gap-2">
                <button type="button" class="tb-pill bg-blue-600 text-white border-blue-500" @click="applySourceHtmlToRich">Apply HTML</button>
                <button type="button" class="tb-pill" @click="setViewMode('rich')">Back to Rich</button>
              </div>
            </div>
            <textarea v-model="htmlSourceDraft" class="flex-1 w-full bg-transparent p-4 font-mono text-xs leading-6 text-emerald-300 outline-none resize-none" />
          </div>
        </div>

        <!-- 4-Tab Side Inspector -->
        <aside v-show="!isZenMode && (showSidebar || showMobileSidebar)" class="absolute md:relative right-0 top-0 bottom-0 z-30 md:z-10 w-80 shrink-0 flex flex-col border-l border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl md:shadow-none">
          <div class="flex items-center border-b border-slate-200 dark:border-zinc-800 px-1.5 pt-2 gap-0.5 bg-slate-50/70 dark:bg-zinc-950/60 shrink-0">
            <button type="button" class="side-tab" :class="{ 'side-tab-active': sidebarTab === 'docs' }" @click="sidebarTab = 'docs'">Docs</button>
            <button type="button" class="side-tab" :class="{ 'side-tab-active': sidebarTab === 'outline' }" @click="sidebarTab = 'outline'">Outline</button>
            <button type="button" class="side-tab" :class="{ 'side-tab-active': sidebarTab === 'snippets' }" @click="sidebarTab = 'snippets'">Snippets</button>
            <button type="button" class="side-tab" :class="{ 'side-tab-active': sidebarTab === 'history' }" @click="sidebarTab = 'history'">History</button>
            <button type="button" class="md:hidden mb-1.5 h-6 w-6 rounded text-slate-400 cursor-pointer" @click="showMobileSidebar = false">✕</button>
          </div>

          <template v-if="sidebarTab === 'docs'">
            <div class="p-3 space-y-2 border-b border-slate-200 dark:border-zinc-800 shrink-0">
              <div class="flex items-center gap-1.5">
                <input v-model="docSearch" type="text" placeholder="Search documents…" class="panel-input h-8 flex-1" />
                <button type="button" class="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-[10px] font-black uppercase text-white cursor-pointer" @click="createNewDoc()">+ New</button>
              </div>
              <div class="flex items-center gap-1.5">
                <select v-model="folderFilter" class="panel-input h-7 text-[11px] font-bold flex-1">
                  <option v-for="f in folders" :key="f" :value="f">{{ f === 'ALL' ? 'All Folders' : f }}</option>
                </select>
                <button type="button" class="tb-pill h-7" @click="exportDocument('md')">MD</button>
                <button type="button" class="tb-pill h-7" @click="exportDocument('html')">HTML</button>
                <button type="button" class="tb-pill h-7" @click="printDocument">PDF</button>
              </div>
            </div>
            <div class="flex-1 overflow-y-auto p-2.5 space-y-2">
              <div v-for="doc in filteredDocs" :key="doc.id" class="rounded-xl border transition overflow-hidden" :class="doc.id === activeDocId ? 'border-blue-600 bg-blue-600 text-white shadow-sm' : 'border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/50 text-slate-800 dark:text-zinc-200 hover:border-slate-300 dark:hover:border-zinc-700'">
                <button type="button" class="w-full text-left px-3 py-2.5 cursor-pointer" @click="openDocInTab(doc.id)">
                  <div class="flex items-center justify-between gap-2">
                    <span class="truncate text-xs font-bold">{{ doc.title || 'Untitled' }}</span>
                    <span class="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded shrink-0" :class="doc.id === activeDocId ? 'bg-white/20 text-white' : 'bg-slate-200/80 dark:bg-zinc-800 text-slate-500'">{{ doc.folder || 'General' }}</span>
                  </div>
                  <p class="mt-0.5 truncate text-[10px]" :class="doc.id === activeDocId ? 'text-blue-100' : 'text-slate-500 dark:text-zinc-400'">{{ stripTags(doc.content).slice(0, 62) || 'Empty document' }}</p>
                  <p class="mt-1 font-mono text-[9px]" :class="doc.id === activeDocId ? 'text-blue-200' : 'text-slate-400'">{{ formatTimestamp(doc.modified) }}</p>
                </button>
                <div class="flex items-center justify-end gap-1 px-2.5 pb-2">
                  <template v-if="pendingDeleteDocId === doc.id">
                    <button type="button" class="rounded px-2 py-0.5 text-[9px] font-black uppercase bg-rose-600 text-white cursor-pointer" @click.stop="confirmDeleteDoc(doc.id)">Confirm</button>
                    <button type="button" class="rounded px-2 py-0.5 text-[9px] font-black uppercase bg-slate-200 text-slate-800 cursor-pointer" @click.stop="pendingDeleteDocId = null">Cancel</button>
                  </template>
                  <template v-else>
                    <button type="button" class="doc-mini-btn" :class="{ 'doc-mini-active': doc.id === activeDocId }" @click.stop="togglePinDoc(doc.id)">{{ doc.pinned ? 'Unpin' : 'Pin' }}</button>
                    <button type="button" class="doc-mini-btn" :class="{ 'doc-mini-active': doc.id === activeDocId }" @click.stop="duplicateDoc(doc.id)">Copy</button>
                    <button type="button" class="rounded px-1.5 py-0.5 text-[9px] font-black uppercase cursor-pointer" :class="doc.id === activeDocId ? 'bg-rose-500/35 text-white' : 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'" @click.stop="pendingDeleteDocId = doc.id">Del</button>
                  </template>
                </div>
              </div>
            </div>
          </template>

          <div v-else-if="sidebarTab === 'outline'" class="flex-1 overflow-y-auto p-3 space-y-1">
            <p class="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2">Interactive Table of Contents</p>
            <p v-if="outlineHeadings.length === 0" class="py-10 text-center text-xs text-slate-400">Add H1, H2, or H3 headings to navigate your document.</p>
            <button v-for="h in outlineHeadings" :key="h.pos" type="button" class="w-full text-left rounded-lg px-2.5 py-1.5 text-xs hover:bg-slate-100 dark:hover:bg-zinc-800 truncate cursor-pointer" :class="h.level === 1 ? 'font-bold text-slate-900 dark:text-white' : h.level === 2 ? 'pl-5 font-semibold text-slate-700 dark:text-zinc-300' : 'pl-8 text-slate-500 dark:text-zinc-400'" @click="jumpToHeadingPos(h.pos)">{{ h.text }}</button>
          </div>

          <div v-else-if="sidebarTab === 'snippets'" class="flex-1 flex flex-col min-h-0">
            <div class="p-3 border-b border-slate-200 dark:border-zinc-800 space-y-2 shrink-0">
              <p class="text-[10px] font-bold text-slate-500">Highlight rich text (or leave empty for full doc) to save a reusable snippet.</p>
              <input v-model="newSnippetName" type="text" placeholder="Snippet name (e.g. Warranty Clause)" class="panel-input h-8" @keydown.enter="saveSelectionAsSnippet" />
              <button type="button" class="w-full h-8 rounded-lg bg-blue-600 hover:bg-blue-700 text-[10px] font-black uppercase text-white cursor-pointer" @click="saveSelectionAsSnippet">+ Save Reusable Snippet</button>
            </div>
            <div class="flex-1 overflow-y-auto p-3 space-y-2">
              <p v-if="userSnippets.length === 0" class="py-8 text-center text-xs text-slate-400">No custom snippets saved yet.</p>
              <div v-for="snip in userSnippets" :key="snip.id" class="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/40 p-2.5 space-y-1.5">
                <p class="text-xs font-bold text-slate-900 dark:text-white truncate">{{ snip.name }}</p>
                <p class="text-[10px] text-slate-500 line-clamp-2">{{ stripTags(snip.html) }}</p>
                <div class="flex justify-end gap-1.5">
                  <button type="button" class="rounded bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300 cursor-pointer" @click="insertSnippet(snip)">Insert</button>
                  <button type="button" class="rounded bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400 cursor-pointer" @click="deleteSnippet(snip.id)">Remove</button>
                </div>
              </div>
            </div>
          </div>

          <div v-else class="flex-1 flex flex-col min-h-0 overflow-y-auto">
            <div class="p-3 border-b border-slate-200 dark:border-zinc-800 space-y-2">
              <p class="text-[10px] font-black uppercase tracking-wider text-slate-400">Document Analytics</p>
              <div class="grid grid-cols-2 gap-1.5 text-[11px]">
                <div class="rounded-lg bg-slate-50 dark:bg-zinc-950 p-2 border border-slate-200/80 dark:border-zinc-800"><span class="block text-[9px] uppercase text-slate-400 font-bold">Words</span><strong class="font-mono text-sm">{{ wordCount }}</strong></div>
                <div class="rounded-lg bg-slate-50 dark:bg-zinc-950 p-2 border border-slate-200/80 dark:border-zinc-800"><span class="block text-[9px] uppercase text-slate-400 font-bold">Sentences</span><strong class="font-mono text-sm">{{ sentenceCount }}</strong></div>
                <div class="rounded-lg bg-slate-50 dark:bg-zinc-950 p-2 border border-slate-200/80 dark:border-zinc-800"><span class="block text-[9px] uppercase text-slate-400 font-bold">Read Time</span><strong class="text-xs text-blue-600 dark:text-blue-400">{{ readingTimeLabel }}</strong></div>
                <div class="rounded-lg bg-slate-50 dark:bg-zinc-950 p-2 border border-slate-200/80 dark:border-zinc-800"><span class="block text-[9px] uppercase text-slate-400 font-bold">Speak Time</span><strong class="text-xs text-emerald-600 dark:text-emerald-400">{{ speakingTimeLabel }}</strong></div>
              </div>
              <div v-if="topKeywords.length > 0" class="flex flex-wrap gap-1 pt-1">
                <span v-for="kw in topKeywords" :key="kw.word" class="rounded-full bg-slate-100 dark:bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-zinc-300">{{ kw.word }} <strong class="text-blue-600 dark:text-blue-400">×{{ kw.count }}</strong></span>
              </div>
            </div>
            <div class="p-3 border-b border-slate-200 dark:border-zinc-800 space-y-2">
              <p class="text-[10px] font-black uppercase tracking-wider text-slate-400">Version Snapshots</p>
              <input v-model="snapshotLabel" type="text" placeholder="Checkpoint note…" class="panel-input h-8" @keydown.enter="createSnapshot" />
              <button type="button" class="w-full h-8 rounded-lg bg-blue-600 hover:bg-blue-700 text-[10px] font-black uppercase text-white cursor-pointer" @click="createSnapshot">+ Save Snapshot</button>
            </div>
            <div class="p-3 space-y-2">
              <p v-if="!activeDoc?.snapshots?.length" class="py-6 text-center text-xs text-slate-400">No snapshots for this document.</p>
              <div v-for="snap in activeDoc?.snapshots || []" :key="snap.id" class="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/50 p-2.5 space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs font-bold truncate">{{ snap.label }}</span>
                  <span class="font-mono text-[9px] text-slate-400 shrink-0">{{ formatTimestamp(snap.createdAt) }}</span>
                </div>
                <div class="flex justify-end gap-1.5">
                  <button type="button" class="rounded bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300 cursor-pointer" @click="restoreSnapshot(snap)">Restore</button>
                  <button type="button" class="rounded bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400 cursor-pointer" @click="deleteSnapshot(snap.id)">Remove</button>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <!-- 5. Modals -->
      <div v-if="activeModal" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
        <div class="absolute inset-0" @click="activeModal = null" />

        <div v-if="activeModal === 'commandPalette'" class="relative w-full max-w-xl rounded-2xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
          <div class="flex items-center gap-2 px-4 py-3 border-b border-slate-200 dark:border-zinc-800">
            <UIcon name="i-lucide-terminal" class="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <input v-model="cmdQuery" data-modal-autofocus type="text" placeholder="Type a command, template, or document…" class="flex-1 bg-transparent text-sm font-semibold outline-none" />
            <kbd class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 font-mono text-[10px] text-slate-500">ESC</kbd>
          </div>
          <div class="max-h-80 overflow-y-auto p-2 space-y-0.5">
            <button v-for="(cmd, idx) in filteredPaletteCommands" :key="cmd.id" type="button" class="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs cursor-pointer" :class="idx === cmdSelectedIndex ? 'bg-blue-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-zinc-800'" @click="runPaletteCommand(cmd)">
              <span class="font-bold truncate">{{ cmd.label }}</span>
              <span class="flex items-center gap-2 shrink-0">
                <span class="text-[9px] font-extrabold uppercase opacity-70">{{ cmd.group }}</span>
                <kbd v-if="cmd.shortcut" class="px-1.5 py-0.5 rounded font-mono text-[9px]" :class="idx === cmdSelectedIndex ? 'bg-white/20 text-white' : 'bg-slate-200/70 dark:bg-zinc-800 text-slate-500'">{{ cmd.shortcut }}</kbd>
              </span>
            </button>
          </div>
        </div>

        <div v-if="activeModal === 'link'" class="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-2xl space-y-3">
          <h4 class="text-sm font-black">Insert / Edit Hyperlink</h4>
          <input v-model="linkForm.text" type="text" placeholder="Display text" class="panel-input" />
          <input v-model="linkForm.url" data-modal-autofocus type="url" placeholder="https://example.com or mailto:..." class="panel-input" @keydown.enter.prevent="applyLinkModal" />
          <p v-if="modalError" class="text-xs font-bold text-rose-600">{{ modalError }}</p>
          <div class="flex justify-end gap-2">
            <button type="button" class="panel-btn-ghost" @click="activeModal = null">Cancel</button>
            <button type="button" class="panel-btn-primary" @click="applyLinkModal">Apply</button>
          </div>
        </div>

        <div v-if="activeModal === 'image'" class="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-2xl space-y-3">
          <h4 class="text-sm font-black">Insert Image</h4>
          <input v-model="imageForm.alt" type="text" placeholder="Alt / description" class="panel-input" />
          <div class="rounded-xl border-2 border-dashed border-slate-300 dark:border-zinc-700 p-4 text-center space-y-2">
            <p class="text-xs text-slate-500">Upload PNG, JPG, WebP, or GIF (max 1.5 MB) — or paste/drop directly onto canvas</p>
            <input ref="imageFileRef" type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden" @change="handleLocalImageSelect" />
            <button type="button" class="panel-btn-accent" @click="imageFileRef?.click()">Upload Local Image</button>
          </div>
          <input v-model="imageForm.url" data-modal-autofocus type="url" placeholder="Or paste https:// image URL…" class="panel-input" @keydown.enter.prevent="insertImageFromModalUrl" />
          <p v-if="modalError" class="text-xs font-bold text-rose-600">{{ modalError }}</p>
          <div class="flex justify-end gap-2">
            <button type="button" class="panel-btn-ghost" @click="activeModal = null">Cancel</button>
            <button type="button" class="panel-btn-primary" @click="insertImageFromModalUrl">Insert URL</button>
          </div>
        </div>

        <div v-if="activeModal === 'code'" class="relative w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-2xl space-y-3">
          <h4 class="text-sm font-black">Insert Code Block</h4>
          <select v-model="codeForm.language" class="panel-input">
            <option value="typescript">TypeScript / JavaScript</option>
            <option value="vue">Vue / HTML</option>
            <option value="css">CSS / Tailwind</option>
            <option value="json">JSON</option>
            <option value="sql">SQL</option>
            <option value="python">Python</option>
            <option value="bash">Bash / Shell</option>
          </select>
          <textarea v-model="codeForm.content" data-modal-autofocus rows="9" placeholder="Paste code…" class="w-full rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 p-3 font-mono text-xs outline-none focus:border-blue-500" />
          <div class="flex justify-end gap-2">
            <button type="button" class="panel-btn-ghost" @click="activeModal = null">Cancel</button>
            <button type="button" class="panel-btn-primary" @click="insertCodeBlockModal">Insert</button>
          </div>
        </div>

        <div v-if="activeModal === 'pageSetup'" class="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-2xl space-y-3 text-xs">
          <h4 class="text-sm font-black">Page Setup &amp; Print Options</h4>
          <div class="grid grid-cols-3 gap-2">
            <label class="space-y-1"><span class="text-[10px] font-bold uppercase text-slate-400">Paper</span><select v-model="pageSetup.paperSize" class="panel-input h-8"><option value="a4">A4</option><option value="letter">Letter</option><option value="legal">Legal</option></select></label>
            <label class="space-y-1"><span class="text-[10px] font-bold uppercase text-slate-400">Orientation</span><select v-model="pageSetup.orientation" class="panel-input h-8"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
            <label class="space-y-1"><span class="text-[10px] font-bold uppercase text-slate-400">Margins</span><select v-model="pageSetup.margins" class="panel-input h-8"><option value="narrow">Narrow</option><option value="normal">Normal</option><option value="wide">Wide</option></select></label>
          </div>
          <label class="block space-y-1"><span class="text-[10px] font-bold uppercase text-slate-400">Print Watermark (Optional)</span><input v-model="pageSetup.watermark" type="text" placeholder="e.g. DRAFT, CONFIDENTIAL" class="panel-input" /></label>
          <div class="flex flex-col gap-1.5 pt-1 font-semibold">
            <label class="inline-flex items-center gap-2 cursor-pointer"><input v-model="pageSetup.showPrintHeader" type="checkbox" class="accent-blue-600" /><span>Include Title &amp; Date header on Print / PDF</span></label>
            <label class="inline-flex items-center gap-2 cursor-pointer"><input v-model="pageSetup.showPrintFooter" type="checkbox" class="accent-blue-600" /><span>Include Footer on Print / PDF</span></label>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" class="panel-btn-ghost" @click="activeModal = null">Close</button>
            <button type="button" class="panel-btn-primary" @click="persistAll(); activeModal = null; showToast('Page setup saved', 'success')">Save</button>
          </div>
        </div>
      </div>

      <!-- 6. Telemetry, Toast & Zoom Footer -->
      <footer class="h-8 px-3 bg-slate-900 dark:bg-zinc-950 border-t border-slate-800 shrink-0 flex items-center justify-between gap-3 text-[10px] font-bold text-slate-400">
        <div class="flex items-center gap-3 tabular-nums overflow-x-auto whitespace-nowrap">
          <span>Words: <strong class="text-white font-mono">{{ wordCount }}</strong></span>
          <span v-if="selectedWordCount > 0" class="text-cyan-400">Selected: <strong class="font-mono">{{ selectedWordCount }}</strong></span>
          <span class="hidden sm:inline">Chars: <strong class="text-white font-mono">{{ charCount }}</strong></span>
          <span class="hidden md:inline">Paras: <strong class="text-white font-mono">{{ paragraphCount }}</strong></span>
          <span class="hidden sm:inline text-slate-300">{{ readingTimeLabel }}</span>
          <span class="hidden lg:inline text-slate-500">Type <kbd class="px-1 rounded bg-white/10 text-slate-300 font-mono">/</kbd> for blocks</span>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <span v-if="toastMsg" class="hidden md:inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold" :class="toastMsg.tone === 'success' ? 'bg-emerald-500/20 text-emerald-300' : toastMsg.tone === 'warning' ? 'bg-amber-500/20 text-amber-300' : 'bg-sky-500/20 text-sky-300'">{{ toastMsg.text }}</span>
          <button type="button" class="hidden sm:inline-flex rounded px-1.5 py-0.5 text-[10px] font-bold bg-white/10 text-slate-300 hover:bg-white/15 cursor-pointer" @click="canvasMode = canvasMode === 'paper' ? 'fluid' : 'paper'">{{ canvasMode === 'paper' ? pageSetup.paperSize.toUpperCase() : 'Fluid' }}</button>
          <div class="inline-flex items-center gap-0.5">
            <button v-for="z in (['85', '100', '115', '125'] as ZoomLevel[])" :key="z" type="button" class="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold cursor-pointer" :class="canvasZoom === z ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-white/10 hover:text-white'" @click="canvasZoom = z">{{ z }}%</button>
          </div>
        </div>
      </footer>
    </div>
  </div>
</template>

<style scoped>
/* Chrome & Controls */
.tb-group { display: inline-flex; align-items: center; gap: 2px; padding: 2px; border-radius: 0.5rem; border: 1px solid var(--color-slate-200, #e2e8f0); background: #fff; }
.dark .tb-group { border-color: #27272a; background: #09090b; }
.tb-btn { display: inline-flex; align-items: center; justify-content: center; min-width: 1.65rem; height: 1.65rem; padding: 0 0.3rem; border-radius: 0.375rem; font-size: 0.75rem; color: #334155; cursor: pointer; }
.tb-btn:hover:not(:disabled) { background: #f1f5f9; color: #0f172a; }
.tb-btn:disabled { opacity: 0.35; cursor: not-allowed; }
.dark .tb-btn { color: #d4d4d8; }
.dark .tb-btn:hover:not(:disabled) { background: #27272a; color: #fff; }
.tb-active { background: #2563eb !important; color: #fff !important; border-color: #2563eb !important; }
.tb-select { height: 1.65rem; border-radius: 0.375rem; border: 1px solid #e2e8f0; background: #f8fafc; padding: 0 0.35rem; font-size: 11px; font-weight: 700; color: #334155; outline: none; cursor: pointer; }
.dark .tb-select { border-color: #3f3f46; background: #18181b; color: #e4e4e7; }
.tb-pill { padding: 0.15rem 0.48rem; border-radius: 0.375rem; font-size: 10px; font-weight: 800; background: #fff; border: 1px solid #e2e8f0; color: #334155; cursor: pointer; }
.tb-pill:hover { background: #f1f5f9; }
.dark .tb-pill { background: #09090b; border-color: #3f3f46; color: #e4e4e7; }
.studio-dropdown { position: absolute; top: 100%; margin-top: 0.35rem; border-radius: 0.75rem; border: 1px solid #e2e8f0; background: #fff; padding: 0.35rem; box-shadow: 0 20px 30px -10px rgba(15, 23, 42, 0.25); z-index: 60; }
.dark .studio-dropdown { border-color: #3f3f46; background: #18181b; }
.studio-menu-item { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.38rem 0.6rem; border-radius: 0.5rem; font-size: 11px; font-weight: 600; color: #334155; text-align: left; cursor: pointer; }
.studio-menu-item:hover { background: #f1f5f9; color: #0f172a; }
.dark .studio-menu-item { color: #e4e4e7; }
.dark .studio-menu-item:hover { background: #27272a; color: #fff; }
.studio-menu-item kbd { font-family: monospace; font-size: 9px; font-weight: 700; padding: 1px 4px; border-radius: 3px; background: #f1f5f9; color: #64748b; }
.dark .studio-menu-item kbd { background: #27272a; color: #a1a1aa; }
.studio-menu-sep { height: 1px; margin: 0.25rem 0; background: #f1f5f9; }
.dark .studio-menu-sep { background: #27272a; }
.side-tab { flex: 1; padding-bottom: 0.45rem; font-size: 10px; font-weight: 900; text-transform: uppercase; border-bottom: 2px solid transparent; color: #64748b; cursor: pointer; }
.side-tab-active { border-bottom-color: #2563eb; color: #2563eb; }
.dark .side-tab-active { color: #60a5fa; border-bottom-color: #60a5fa; }
.doc-mini-btn { border-radius: 0.25rem; padding: 2px 6px; font-size: 9px; font-weight: 900; text-transform: uppercase; background: rgba(148, 163, 184, 0.2); color: #475569; cursor: pointer; }
.dark .doc-mini-btn { color: #d4d4d8; }
.doc-mini-active { background: rgba(255, 255, 255, 0.18) !important; color: #fff !important; }
.panel-input { width: 100%; height: 2.2rem; border-radius: 0.65rem; border: 1px solid #e2e8f0; background: #f8fafc; padding: 0 0.7rem; font-size: 0.75rem; color: #0f172a; outline: none; }
.panel-input:focus { border-color: #2563eb; background: #fff; }
.dark .panel-input { border-color: #3f3f46; background: #09090b; color: #fff; }
.panel-btn-primary, .panel-btn-accent, .panel-btn-ghost { padding: 0.45rem 0.85rem; border-radius: 0.6rem; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; cursor: pointer; }
.panel-btn-primary { background: #2563eb; color: #fff; }
.panel-btn-accent { background: #0f172a; color: #fff; }
.dark .panel-btn-accent { background: #3f3f46; }
.panel-btn-ghost { border: 1px solid #cbd5e1; color: #475569; }
.dark .panel-btn-ghost { border-color: #3f3f46; color: #d4d4d8; }

/* Zoom Presets */
.canvas-zoom-85 { zoom: 0.85; }
.canvas-zoom-100 { zoom: 1; }
.canvas-zoom-115 { zoom: 1.15; }
.canvas-zoom-125 { zoom: 1.25; }

/* Swatches */
.swatch-dot[data-swatch-text='default'], .swatch-bar[data-swatch-text='default'] { background: #94a3b8; }
.swatch-dot[data-swatch-text='slate'], .swatch-bar[data-swatch-text='slate'] { background: #0f172a; }
.swatch-dot[data-swatch-text='muted'], .swatch-bar[data-swatch-text='muted'] { background: #64748b; }
.swatch-dot[data-swatch-text='blue'], .swatch-bar[data-swatch-text='blue'] { background: #1d4ed8; }
.swatch-dot[data-swatch-text='cyan'], .swatch-bar[data-swatch-text='cyan'] { background: #0891b2; }
.swatch-dot[data-swatch-text='indigo'], .swatch-bar[data-swatch-text='indigo'] { background: #4338ca; }
.swatch-dot[data-swatch-text='purple'], .swatch-bar[data-swatch-text='purple'] { background: #7c3aed; }
.swatch-dot[data-swatch-text='emerald'], .swatch-bar[data-swatch-text='emerald'] { background: #047857; }
.swatch-dot[data-swatch-text='teal'], .swatch-bar[data-swatch-text='teal'] { background: #0f766e; }
.swatch-dot[data-swatch-text='amber'], .swatch-bar[data-swatch-text='amber'] { background: #b45309; }
.swatch-dot[data-swatch-text='orange'], .swatch-bar[data-swatch-text='orange'] { background: #c2410c; }
.swatch-dot[data-swatch-text='rose'], .swatch-bar[data-swatch-text='rose'] { background: #be123c; }
.swatch-dot[data-swatch-text='white'], .swatch-bar[data-swatch-text='white'] { background: #fff; }
.swatch-dot[data-swatch-hl='none'], .swatch-bar[data-swatch-hl='none'], .swatch-dot[data-swatch-cell='none'] { background: transparent; }
.swatch-dot[data-swatch-hl='yellow'], .swatch-bar[data-swatch-hl='yellow'] { background: #fef08a; }
.swatch-dot[data-swatch-hl='amber'], .swatch-bar[data-swatch-hl='amber'], .swatch-dot[data-swatch-cell='amber'] { background: #fde68a; }
.swatch-dot[data-swatch-hl='emerald'], .swatch-bar[data-swatch-hl='emerald'], .swatch-dot[data-swatch-cell='emerald'] { background: #bbf7d0; }
.swatch-dot[data-swatch-hl='cyan'], .swatch-bar[data-swatch-hl='cyan'] { background: #a5f3fc; }
.swatch-dot[data-swatch-hl='blue'], .swatch-bar[data-swatch-hl='blue'], .swatch-dot[data-swatch-cell='blue'] { background: #bfdbfe; }
.swatch-dot[data-swatch-hl='purple'], .swatch-bar[data-swatch-hl='purple'], .swatch-dot[data-swatch-cell='indigo'] { background: #e0e7ff; }
.swatch-dot[data-swatch-hl='pink'], .swatch-bar[data-swatch-hl='pink'], .swatch-dot[data-swatch-cell='rose'] { background: #fecdd3; }
.swatch-dot[data-swatch-hl='slate'], .swatch-bar[data-swatch-hl='slate'], .swatch-dot[data-swatch-cell='slate'] { background: #e2e8f0; }
.swatch-dot[data-swatch-cell='snow'] { background: #f8fafc; }
.swatch-dot[data-swatch-cell='navy'] { background: #0f172a; }

/* ProseMirror Enterprise Canvas */
.studio-prosemirror :deep(.ProseMirror) { outline: none; flex: 1; min-height: 55vh; font-size: 14px; line-height: 1.65; color: #1e293b; }
.dark .studio-prosemirror :deep(.ProseMirror) { color: #e4e4e7; }
.studio-prosemirror :deep(p.is-editor-empty:first-child::before) { content: attr(data-placeholder); float: left; color: #94a3b8; pointer-events: none; height: 0; }
.studio-prosemirror :deep(h1) { font-size: 1.85rem; font-weight: 800; line-height: 1.25; margin: 0 0 0.75rem; color: #0f172a; }
.studio-prosemirror :deep(h2) { font-size: 1.35rem; font-weight: 800; line-height: 1.3; margin: 1.2rem 0 0.5rem; color: #0f172a; }
.studio-prosemirror :deep(h3) { font-size: 1.08rem; font-weight: 700; line-height: 1.35; margin: 0.95rem 0 0.35rem; color: #1e293b; }
.dark .studio-prosemirror :deep(h1), .dark .studio-prosemirror :deep(h2), .dark .studio-prosemirror :deep(h3) { color: #f8fafc; }
.studio-prosemirror :deep(p) { margin: 0 0 0.6rem; }
.studio-prosemirror :deep(hr) { border: 0; border-top: 1px solid #cbd5e1; margin: 1.25rem 0; }
.dark .studio-prosemirror :deep(hr) { border-top-color: #3f3f46; }
.studio-prosemirror :deep(a) { color: #2563eb; text-decoration: underline; }
.dark .studio-prosemirror :deep(a) { color: #60a5fa; }
.studio-prosemirror :deep(ul) { list-style-type: disc; padding-left: 1.5rem; margin: 0.45rem 0; }
.studio-prosemirror :deep(ol) { list-style-type: decimal; padding-left: 1.5rem; margin: 0.45rem 0; }
.studio-prosemirror :deep(blockquote) { border-left: 4px solid #2563eb; padding: 0.2rem 0 0.2rem 1rem; margin: 0.85rem 0; font-style: italic; color: #475569; }
.dark .studio-prosemirror :deep(blockquote) { color: #a1a1aa; }
.studio-prosemirror :deep(code) { border-radius: 4px; background: #f1f5f9; padding: 1px 5px; font-family: ui-monospace, monospace; font-size: 0.86em; color: #be123c; }
.dark .studio-prosemirror :deep(code) { background: #27272a; color: #fb7185; }
.studio-prosemirror :deep(pre) { margin: 0.9rem 0; overflow-x: auto; border-radius: 0.75rem; background: #0f172a; padding: 1rem; font-family: ui-monospace, monospace; font-size: 12.5px; line-height: 1.55; color: #f1f5f9; }
.studio-prosemirror :deep(pre code) { background: transparent; padding: 0; color: inherit; }

/* Task Lists */
.studio-prosemirror :deep(ul[data-type='taskList']) { list-style: none; padding-left: 0.25rem; }
.studio-prosemirror :deep(ul[data-type='taskList'] li) { display: flex; align-items: flex-start; gap: 0.5rem; margin: 0.25rem 0; }
.studio-prosemirror :deep(ul[data-type='taskList'] li > label) { margin-top: 0.2rem; user-select: none; }
.studio-prosemirror :deep(ul[data-type='taskList'] li > label input) { accent-color: #2563eb; cursor: pointer; }
.studio-prosemirror :deep(ul[data-type='taskList'] li[data-checked='true'] > div) { text-decoration: line-through; opacity: 0.6; }

/* Callouts & Multi-Column Grids */
.studio-prosemirror :deep([data-callout]) { border-radius: 0.65rem; padding: 0.75rem 1rem; margin: 0.85rem 0; border-left: 4px solid #2563eb; background: #eff6ff; color: #1e3a8a; }
.studio-prosemirror :deep([data-callout='warning']) { border-left-color: #f59e0b; background: #fffbeb; color: #78350f; }
.studio-prosemirror :deep([data-callout='success']) { border-left-color: #10b981; background: #ecfdf5; color: #065f46; }
.studio-prosemirror :deep([data-callout='danger']) { border-left-color: #e11d48; background: #fff1f2; color: #881337; }
.dark .studio-prosemirror :deep([data-callout]) { background: rgba(37, 99, 235, 0.16); color: #dbeafe; }
.dark .studio-prosemirror :deep([data-callout='warning']) { background: rgba(245, 158, 11, 0.16); color: #fef3c7; }
.dark .studio-prosemirror :deep([data-callout='success']) { background: rgba(16, 185, 129, 0.16); color: #d1fae5; }
.dark .studio-prosemirror :deep([data-callout='danger']) { background: rgba(225, 29, 72, 0.16); color: #ffe4e6; }
.studio-prosemirror :deep([data-callout] p:last-child) { margin-bottom: 0; }
.studio-prosemirror :deep([data-columns='2']) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; margin: 0.9rem 0; }
.studio-prosemirror :deep([data-columns='3']) { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.9rem; margin: 0.9rem 0; }
.studio-prosemirror :deep([data-column='true']) { border: 1px dashed #cbd5e1; border-radius: 0.6rem; padding: 0.65rem 0.85rem; min-width: 0; }
.dark .studio-prosemirror :deep([data-column='true']) { border-color: #3f3f46; }

/* Tables, Cells & Resize Handles */
.studio-prosemirror :deep(.tableWrapper) { overflow-x: auto; margin: 0.85rem 0; width: 100%; }
.studio-prosemirror :deep(table) { border-collapse: collapse; table-layout: fixed; width: 100%; border: 1px solid #cbd5e1; }
.dark .studio-prosemirror :deep(table) { border-color: #3f3f46; }
.studio-prosemirror :deep(th), .studio-prosemirror :deep(td) { border: 1px solid #cbd5e1; padding: 6px 9px; vertical-align: top; min-width: 52px; position: relative; }
.dark .studio-prosemirror :deep(th), .dark .studio-prosemirror :deep(td) { border-color: #3f3f46; }
.studio-prosemirror :deep(th) { background: #eff6ff; color: #1e3a8a; font-weight: 700; font-size: 12.5px; text-align: left; }
.dark .studio-prosemirror :deep(th) { background: rgba(30, 58, 138, 0.35); color: #bfdbfe; }
.studio-prosemirror :deep(th p), .studio-prosemirror :deep(td p) { margin: 0; }
.studio-prosemirror :deep(tr[data-row-role='total_row'] td) { font-weight: 800; border-top: 2px solid #93c5fd; }
.studio-prosemirror :deep(.selectedCell::after) { content: ''; position: absolute; inset: 0; z-index: 2; background: rgba(59, 130, 246, 0.16); pointer-events: none; }
.studio-prosemirror :deep(.column-resize-handle) { position: absolute; right: -2px; top: 0; bottom: 0; width: 4px; z-index: 20; background: #3b82f6; pointer-events: none; }
.studio-prosemirror :deep(.ProseMirror.resize-cursor) { cursor: col-resize; }
.studio-prosemirror :deep([data-cell-bg='snow']) { background: #f8fafc; }
.studio-prosemirror :deep([data-cell-bg='slate']) { background: #f1f5f9; }
.studio-prosemirror :deep([data-cell-bg='blue']) { background: #eff6ff; }
.studio-prosemirror :deep([data-cell-bg='indigo']) { background: #eef2ff; }
.studio-prosemirror :deep([data-cell-bg='emerald']) { background: #ecfdf5; }
.studio-prosemirror :deep([data-cell-bg='amber']) { background: #fffbeb; }
.studio-prosemirror :deep([data-cell-bg='rose']) { background: #fff1f2; }
.studio-prosemirror :deep([data-cell-bg='navy']) { background: #0f172a; color: #fff; }
.dark .studio-prosemirror :deep([data-cell-bg='snow']) { background: #1f1f23; }
.dark .studio-prosemirror :deep([data-cell-bg='slate']) { background: #27272a; }
.dark .studio-prosemirror :deep([data-cell-bg='blue']) { background: rgba(30, 58, 138, 0.35); }
.dark .studio-prosemirror :deep([data-cell-bg='indigo']) { background: rgba(49, 46, 129, 0.35); }
.dark .studio-prosemirror :deep([data-cell-bg='emerald']) { background: rgba(6, 78, 59, 0.35); }
.dark .studio-prosemirror :deep([data-cell-bg='amber']) { background: rgba(120, 53, 15, 0.35); }
.dark .studio-prosemirror :deep([data-cell-bg='rose']) { background: rgba(136, 19, 55, 0.35); }

/* Images, Page Break & Live Search Highlights */
.studio-prosemirror :deep(img) { max-width: 100%; height: auto; border-radius: 0.5rem; margin: 0.65rem 0; cursor: pointer; }
.studio-prosemirror :deep(img.ProseMirror-selectednode) { outline: 2px solid #2563eb; outline-offset: 2px; }
.studio-prosemirror :deep(img[data-img-width='25']) { width: 25%; }
.studio-prosemirror :deep(img[data-img-width='50']) { width: 50%; }
.studio-prosemirror :deep(img[data-img-width='75']) { width: 75%; }
.studio-prosemirror :deep(img[data-img-align='center']) { display: block; margin-left: auto; margin-right: auto; }
.studio-prosemirror :deep(img[data-img-align='right']) { display: block; margin-left: auto; }
.studio-prosemirror :deep(img[data-img-frame='border']) { border: 1px solid #cbd5e1; }
.studio-prosemirror :deep(img[data-img-frame='shadow']) { box-shadow: 0 12px 24px -8px rgba(15, 23, 42, 0.22); }
.studio-prosemirror :deep(.studio-page-break) { border-top: 2px dashed #94a3b8; margin: 1.25rem 0; text-align: center; }
.studio-prosemirror :deep(.studio-page-break span) { position: relative; top: -10px; background: #fff; padding: 0 8px; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; }
.dark .studio-prosemirror :deep(.studio-page-break span) { background: #18181b; }
.studio-prosemirror :deep(.studio-search-match) { background: #fde047; color: #0f172a; border-radius: 2px; }
.studio-prosemirror :deep(.studio-search-active) { background: #f97316; color: #fff; border-radius: 2px; }

/* CSP-Safe Typography, Alignment, Spacing, Colors & Highlights */
.studio-prosemirror :deep([data-align='center']) { text-align: center; }
.studio-prosemirror :deep([data-align='right']) { text-align: right; font-variant-numeric: tabular-nums; }
.studio-prosemirror :deep([data-align='justify']) { text-align: justify; }
.studio-prosemirror :deep([data-lh='tight']) { line-height: 1.25; }
.studio-prosemirror :deep([data-lh='relaxed']) { line-height: 1.75; }
.studio-prosemirror :deep([data-lh='loose']) { line-height: 2; }
.studio-prosemirror :deep([data-indent='1']) { padding-left: 2rem; }
.studio-prosemirror :deep([data-indent='2']) { padding-left: 4rem; }
.studio-prosemirror :deep([data-indent='3']) { padding-left: 6rem; }
.studio-prosemirror :deep([data-indent='4']) { padding-left: 8rem; }
.studio-prosemirror :deep([data-font-family='inter']) { font-family: 'Segoe UI', system-ui, sans-serif; }
.studio-prosemirror :deep([data-font-family='arial']) { font-family: Arial, Helvetica, sans-serif; }
.studio-prosemirror :deep([data-font-family='georgia']) { font-family: Georgia, serif; }
.studio-prosemirror :deep([data-font-family='times']) { font-family: 'Times New Roman', Times, serif; }
.studio-prosemirror :deep([data-font-family='garamond']) { font-family: Garamond, Georgia, serif; }
.studio-prosemirror :deep([data-font-family='mono']) { font-family: Consolas, ui-monospace, monospace; }
.studio-prosemirror :deep([data-font-size='10']) { font-size: 10px; }
.studio-prosemirror :deep([data-font-size='11']) { font-size: 11px; }
.studio-prosemirror :deep([data-font-size='12']) { font-size: 12px; }
.studio-prosemirror :deep([data-font-size='13']) { font-size: 13px; }
.studio-prosemirror :deep([data-font-size='14']) { font-size: 14px; }
.studio-prosemirror :deep([data-font-size='15']) { font-size: 15px; }
.studio-prosemirror :deep([data-font-size='16']) { font-size: 16px; }
.studio-prosemirror :deep([data-font-size='18']) { font-size: 18px; }
.studio-prosemirror :deep([data-font-size='20']) { font-size: 20px; }
.studio-prosemirror :deep([data-font-size='24']) { font-size: 24px; }
.studio-prosemirror :deep([data-font-size='28']) { font-size: 28px; }
.studio-prosemirror :deep([data-font-size='32']) { font-size: 32px; }
.studio-prosemirror :deep([data-font-size='40']) { font-size: 40px; }
.studio-prosemirror :deep([data-text-color='slate']), .studio-prosemirror :deep([data-cell-text-color='slate']) { color: #0f172a; }
.studio-prosemirror :deep([data-text-color='muted']), .studio-prosemirror :deep([data-cell-text-color='muted']) { color: #64748b; }
.studio-prosemirror :deep([data-text-color='blue']), .studio-prosemirror :deep([data-cell-text-color='blue']) { color: #1d4ed8; }
.studio-prosemirror :deep([data-text-color='cyan']), .studio-prosemirror :deep([data-cell-text-color='cyan']) { color: #0891b2; }
.studio-prosemirror :deep([data-text-color='indigo']), .studio-prosemirror :deep([data-cell-text-color='indigo']) { color: #4338ca; }
.studio-prosemirror :deep([data-text-color='purple']), .studio-prosemirror :deep([data-cell-text-color='purple']) { color: #7c3aed; }
.studio-prosemirror :deep([data-text-color='emerald']), .studio-prosemirror :deep([data-cell-text-color='emerald']) { color: #047857; }
.studio-prosemirror :deep([data-text-color='teal']), .studio-prosemirror :deep([data-cell-text-color='teal']) { color: #0f766e; }
.studio-prosemirror :deep([data-text-color='amber']), .studio-prosemirror :deep([data-cell-text-color='amber']) { color: #b45309; }
.studio-prosemirror :deep([data-text-color='orange']), .studio-prosemirror :deep([data-cell-text-color='orange']) { color: #c2410c; }
.studio-prosemirror :deep([data-text-color='rose']), .studio-prosemirror :deep([data-cell-text-color='rose']) { color: #be123c; }
.studio-prosemirror :deep([data-text-color='white']), .studio-prosemirror :deep([data-cell-text-color='white']) { color: #fff; }
.dark .studio-prosemirror :deep([data-text-color='slate']), .dark .studio-prosemirror :deep([data-cell-text-color='slate']) { color: #f8fafc; }
.dark .studio-prosemirror :deep([data-text-color='blue']), .dark .studio-prosemirror :deep([data-cell-text-color='blue']) { color: #60a5fa; }
.dark .studio-prosemirror :deep([data-text-color='cyan']), .dark .studio-prosemirror :deep([data-cell-text-color='cyan']) { color: #22d3ee; }
.dark .studio-prosemirror :deep([data-text-color='indigo']), .dark .studio-prosemirror :deep([data-cell-text-color='indigo']) { color: #818cf8; }
.dark .studio-prosemirror :deep([data-text-color='purple']), .dark .studio-prosemirror :deep([data-cell-text-color='purple']) { color: #a78bfa; }
.dark .studio-prosemirror :deep([data-text-color='emerald']), .dark .studio-prosemirror :deep([data-cell-text-color='emerald']) { color: #34d399; }
.dark .studio-prosemirror :deep([data-text-color='teal']), .dark .studio-prosemirror :deep([data-cell-text-color='teal']) { color: #2dd4bf; }
.dark .studio-prosemirror :deep([data-text-color='amber']), .dark .studio-prosemirror :deep([data-cell-text-color='amber']) { color: #fbbf24; }
.dark .studio-prosemirror :deep([data-text-color='orange']), .dark .studio-prosemirror :deep([data-cell-text-color='orange']) { color: #fb923c; }
.dark .studio-prosemirror :deep([data-text-color='rose']), .dark .studio-prosemirror :deep([data-cell-text-color='rose']) { color: #fb7185; }
.studio-prosemirror :deep([data-highlight='yellow']) { background: #fef08a; border-radius: 3px; padding: 0 2px; }
.studio-prosemirror :deep([data-highlight='amber']) { background: #fde68a; border-radius: 3px; padding: 0 2px; }
.studio-prosemirror :deep([data-highlight='emerald']) { background: #bbf7d0; border-radius: 3px; padding: 0 2px; }
.studio-prosemirror :deep([data-highlight='cyan']) { background: #a5f3fc; border-radius: 3px; padding: 0 2px; }
.studio-prosemirror :deep([data-highlight='blue']) { background: #bfdbfe; border-radius: 3px; padding: 0 2px; }
.studio-prosemirror :deep([data-highlight='purple']) { background: #e9d5ff; border-radius: 3px; padding: 0 2px; }
.studio-prosemirror :deep([data-highlight='pink']) { background: #fbcfe8; border-radius: 3px; padding: 0 2px; }
.studio-prosemirror :deep([data-highlight='slate']) { background: #e2e8f0; border-radius: 3px; padding: 0 2px; }
.dark .studio-prosemirror :deep([data-highlight='yellow']) { background: rgba(234, 179, 8, 0.34); }
.dark .studio-prosemirror :deep([data-highlight='amber']) { background: rgba(245, 158, 11, 0.34); }
.dark .studio-prosemirror :deep([data-highlight='emerald']) { background: rgba(16, 185, 129, 0.34); }
.dark .studio-prosemirror :deep([data-highlight='cyan']) { background: rgba(6, 182, 212, 0.34); }
.dark .studio-prosemirror :deep([data-highlight='blue']) { background: rgba(59, 130, 246, 0.34); }
.dark .studio-prosemirror :deep([data-highlight='purple']) { background: rgba(168, 85, 247, 0.34); }
.dark .studio-prosemirror :deep([data-highlight='pink']) { background: rgba(236, 72, 153, 0.34); }
.dark .studio-prosemirror :deep([data-highlight='slate']) { background: rgba(148, 163, 184, 0.28); }
</style>