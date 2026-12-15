<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'

const emit = defineEmits(['close'])

interface DocSnapshot {
  id: string
  label: string
  title: string
  content: string
  createdAt: string
}

interface DocumentItem {
  id: string
  title: string
  content: string
  modified: string
  pinned?: boolean
  snapshots?: DocSnapshot[]
}

type MenuKey = null | 'file' | 'edit' | 'insert' | 'view' | 'symbols' | 'tableGrid' | 'callouts' | 'templates'
type PanelKey = null | 'find' | 'link' | 'image' | 'code'
type SidebarTab = 'docs' | 'outline' | 'history'
type ZoomLevel = '85' | '100' | '115' | '125'

const STORAGE_KEY = 'enterprise-notepad-docs'
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024

const FONT_OPTIONS = [
  { key: 'sans', label: 'System Sans' },
  { key: 'inter', label: 'Segoe / Clean UI' },
  { key: 'arial', label: 'Arial / Helvetica' },
  { key: 'georgia', label: 'Georgia (Serif)' },
  { key: 'times', label: 'Times New Roman' },
  { key: 'mono', label: 'Monospace / Code' },
] as const

const FONT_SIZE_OPTIONS = [
  { key: 'xs', label: '11px · Fine' },
  { key: 'sm', label: '13px · Compact' },
  { key: 'base', label: '14px · Normal' },
  { key: 'lg', label: '16px · Lead' },
  { key: 'xl', label: '20px · Large' },
  { key: '2xl', label: '26px · Display' },
] as const

const TEXT_COLORS = [
  { key: 'default', label: 'Default' },
  { key: 'slate', label: 'Ink Slate' },
  { key: 'muted', label: 'Muted Gray' },
  { key: 'blue', label: 'Corporate Blue' },
  { key: 'indigo', label: 'Indigo' },
  { key: 'emerald', label: 'Emerald' },
  { key: 'amber', label: 'Amber' },
  { key: 'rose', label: 'Rose Red' },
  { key: 'purple', label: 'Purple' },
] as const

const HIGHLIGHT_COLORS = [
  { key: 'none', label: 'None' },
  { key: 'yellow', label: 'Yellow' },
  { key: 'emerald', label: 'Green' },
  { key: 'sky', label: 'Blue' },
  { key: 'amber', label: 'Amber' },
  { key: 'pink', label: 'Pink' },
] as const

const CELL_BG_OPTIONS = [
  { key: 'none', label: 'Clear' },
  { key: 'slate', label: 'Slate' },
  { key: 'blue', label: 'Blue' },
  { key: 'emerald', label: 'Green' },
  { key: 'amber', label: 'Amber' },
  { key: 'rose', label: 'Red' },
] as const

const BUSINESS_SYMBOLS = [
  { char: '₹', name: 'Rupee' },
  { char: '$', name: 'Dollar' },
  { char: '€', name: 'Euro' },
  { char: '£', name: 'Pound' },
  { char: 'Ω', name: 'Ohm' },
  { char: 'Φ', name: 'Phase / Phi' },
  { char: 'µ', name: 'Micro' },
  { char: 'Δ', name: 'Delta' },
  { char: '°C', name: 'Celsius' },
  { char: '±', name: 'Plus-Minus' },
  { char: '⌀', name: 'Diameter' },
  { char: '×', name: 'Multiply' },
  { char: '÷', name: 'Divide' },
  { char: '≤', name: 'Less/Equal' },
  { char: '≥', name: 'Greater/Equal' },
  { char: '≠', name: 'Not Equal' },
  { char: '≈', name: 'Approx' },
  { char: '²', name: 'Squared' },
  { char: '©', name: 'Copyright' },
  { char: '®', name: 'Registered' },
  { char: '™', name: 'Trademark' },
  { char: '§', name: 'Section' },
  { char: '✓', name: 'Check' },
  { char: '✗', name: 'Cross' },
  { char: '→', name: 'Arrow' },
  { char: '•', name: 'Bullet' },
  { char: '—', name: 'Em Dash' },
  { char: '№', name: 'Numero' },
] as const

const TEMPLATES: Array<{ id: string; name: string; desc: string; title: string; html: string }> = [
  {
    id: 'blank',
    name: 'Blank Document',
    desc: 'Clean slate for notes or drafting',
    title: 'Untitled Document',
    html: '<p><br></p>',
  },
  {
    id: 'meeting',
    name: 'Meeting Minutes',
    desc: 'Agenda, attendees, decisions & action checklist',
    title: 'Meeting Minutes',
    html: `<h1>Meeting Minutes</h1>
<p><strong>Date:</strong> ${new Date().toLocaleDateString()} &nbsp;|&nbsp; <strong>Facilitator:</strong> Team Lead &nbsp;|&nbsp; <strong>Location:</strong> Conference / Online</p>
<h2>1. Key Discussion Points</h2>
<ul><li>Project milestone review and delivery timeline</li><li>Resource allocation and procurement dependencies</li></ul>
<h2>2. Decisions Taken</h2>
<div data-callout="info"><p><strong>Decision:</strong> Approved revised execution schedule and vendor dispatch batch.</p></div>
<h2>3. Action Items</h2>
<ul data-task-list="true"><li><label><input type="checkbox" data-task-checkbox="true" /><span> Share finalized specification sheet with stakeholders</span></label></li><li><label><input type="checkbox" data-task-checkbox="true" /><span> Confirm vendor lead times and inspection dates</span></label></li></ul>`,
  },
  {
    id: 'spec',
    name: 'Technical Specification',
    desc: 'Executive summary, requirements table & sign-off',
    title: 'Technical Specification',
    html: `<h1>Technical Specification</h1>
<div data-callout="info"><p><strong>Document Status:</strong> Draft v1.0 &nbsp;•&nbsp; <strong>Owner:</strong> Engineering</p></div>
<h2>1. Objective &amp; Scope</h2>
<p>Define functional, electrical, and compliance parameters required for execution and acceptance testing.</p>
<h2>2. Bill of Requirements</h2>
<table><thead><tr><th>Sr.</th><th>Parameter / Item</th><th>Specification</th><th>Compliance</th></tr></thead><tbody><tr><td>1</td><td>Primary Assembly</td><td>As per approved GA drawing</td><td>Mandatory</td></tr><tr><td>2</td><td>Testing &amp; QA</td><td>Factory routine test certificate</td><td>Mandatory</td></tr></tbody></table>
<h2>3. Acceptance Criteria</h2>
<ol><li>Visual and dimensional inspection against drawings.</li><li>Operational verification under rated load conditions.</li></ol>`,
  },
  {
    id: 'sop',
    name: 'Standard Operating Procedure',
    desc: 'Purpose, safety warning, numbered steps & verification',
    title: 'Standard Operating Procedure',
    html: `<h1>Standard Operating Procedure (SOP)</h1>
<div data-callout="warning"><p><strong>Safety Notice:</strong> Verify isolation, PPE compliance, and permit-to-work clearance before starting.</p></div>
<h2>1. Purpose</h2>
<p>Establish a repeatable, auditable workflow for field and office operations.</p>
<h2>2. Step-by-Step Procedure</h2>
<ol><li>Inspect tools, records, and prerequisites prior to execution.</li><li>Execute primary task following approved quality tolerances.</li><li>Log readings and obtain supervisor verification sign-off.</li></ol>
<h2>3. Pre-Completion Checklist</h2>
<ul data-task-list="true"><li><label><input type="checkbox" data-task-checkbox="true" /><span> All readings documented accurately</span></label></li><li><label><input type="checkbox" data-task-checkbox="true" /><span> Site cleared and handover signed</span></label></li></ul>`,
  },
  {
    id: 'memo',
    name: 'Executive Memo',
    desc: 'Structured business briefing with summary callout',
    title: 'Executive Memorandum',
    html: `<h1>Executive Memorandum</h1>
<p><strong>To:</strong> Management &amp; Operations &nbsp;|&nbsp; <strong>From:</strong> Project Office &nbsp;|&nbsp; <strong>Date:</strong> ${new Date().toLocaleDateString()}</p>
<hr />
<div data-callout="success"><p><strong>Executive Summary:</strong> Concise takeaway, financial impact, and recommended next action.</p></div>
<h2>Background &amp; Analysis</h2>
<p>Outline key context, verified numbers, and risk mitigations here.</p>
<h2>Recommended Next Steps</h2>
<ul><li>Approve budget allocation and timeline.</li><li>Issue formal purchase / work order confirmation.</li></ul>`,
  },
]

const DEFAULT_DOC_HTML = `<h1>Text Studio Pro</h1>
<p>Draft technical specs, meeting minutes, SOPs, and commercial notes with live outlines, smart tables, checklists, and instant Markdown/HTML export.</p>
<div data-callout="info"><p><strong>Pro Tip:</strong> Use <strong>Ctrl+F</strong> for scoped Find &amp; Replace, <strong>Ctrl+Shift+M</strong> for Zen Focus Mode, or click inside any table to reveal contextual row/column controls.</p></div>`

const docs = ref<DocumentItem[]>([])
const activeDocId = ref<string>('')
const documentTitle = ref('')

// Workspace layout & UI state
const showSidebar = ref(true)
const showMobileSidebar = ref(false)
const sidebarTab = ref<SidebarTab>('docs')
const docSearch = ref('')
const isFullscreen = ref(false)
const isZenMode = ref(false)
const canvasMode = ref<'paper' | 'fluid'>('paper')
const canvasZoom = ref<ZoomLevel>('100')

// Menus, Popovers & Modals
const openMenu = ref<MenuKey>(null)
const activePanel = ref<PanelKey>(null)
const panelError = ref('')
const pendingDeleteDocId = ref<string | null>(null)
const tableGridHover = ref({ r: 0, c: 0 })
const snapshotNote = ref('')
const toastMsg = ref<{ text: string; tone: 'success' | 'info' | 'warning' } | null>(null)

// Forms
const findForm = ref({ find: '', replace: '', matchCase: false, wholeWord: false })
const findMatchCount = ref(0)
const findMatchIndex = ref(-1)
const linkForm = ref({ text: '', url: '' })
const imageForm = ref({ url: '', alt: 'Inserted image' })
const codeForm = ref({ language: 'javascript', content: '' })

// Active selection / toolbar formatting state
const fontNameSelect = ref('sans')
const fontSizeSelect = ref('base')
const blockFormatSelect = ref('p')
const activeFormat = ref({
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  ul: false,
  ol: false,
  align: 'left' as 'left' | 'center' | 'right' | 'justify',
  inTable: false,
})

// Status & telemetry
const status = ref<'saved' | 'saving' | 'editing'>('saved')
const statusLabel = ref('Saved')
const wordCount = ref(0)
const charCount = ref(0)
const lineCount = ref(1)
const paraCount = ref(0)
const selectedWordCount = ref(0)
const outlineHeadings = ref<Array<{ index: number; level: number; text: string }>>([])

// Refs & timers
const modalRootRef = ref<HTMLElement | null>(null)
const editorRef = ref<HTMLDivElement | null>(null)
const importInputRef = ref<HTMLInputElement | null>(null)
const imageFileInputRef = ref<HTMLInputElement | null>(null)

const savedRange = ref<Range | null>(null)
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null
let pendingSaveDocId: string | null = null
let toastTimer: ReturnType<typeof setTimeout> | null = null
let isSyncingEditor = false

const activeDoc = computed<DocumentItem | null>(() => {
  return docs.value.find(d => d.id === activeDocId.value) || docs.value[0] || null
})

const readingTimeLabel = computed(() => {
  if (wordCount.value === 0) return '0 min read'
  const mins = Math.max(1, Math.ceil(wordCount.value / 220))
  return `~${mins} min read`
})

const filteredDocs = computed(() => {
  const q = docSearch.value.trim().toLowerCase()
  const list = q
    ? docs.value.filter(
        d =>
          d.title.toLowerCase().includes(q) ||
          stripHtmlToText(d.content).toLowerCase().includes(q)
      )
    : [...docs.value]

  return list.sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1
    return new Date(b.modified).getTime() - new Date(a.modified).getTime()
  })
})

const activeSnapshots = computed(() => activeDoc.value?.snapshots || [])

const showToast = (text: string, tone: 'success' | 'info' | 'warning' = 'info') => {
  toastMsg.value = { text, tone }
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastMsg.value = null
  }, 2800)
}

const escapeHtml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const escapeRegExp = (value: string) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const sanitizeFilename = (value = 'document') =>
  String(value).trim().replace(/[^a-z0-9-_]+/gi, '_') || 'document'

const stripHtmlToText = (html: string) =>
  String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

const isSafeHref = (rawUrl: string) => {
  const v = rawUrl.trim()
  if (v.startsWith('#')) return true
  try {
    const parsed = new URL(v)
    return ['https:', 'http:', 'mailto:', 'tel:'].includes(parsed.protocol)
  } catch {
    return false
  }
}

const isSafeImgSrc = (rawUrl: string) => {
  const v = rawUrl.trim()
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=\s]+$/i.test(v)) return true
  try {
    const parsed = new URL(v)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

const ALLOWED_DATA_ATTRS = new Set([
  'data-font-family',
  'data-font-size',
  'data-text-color',
  'data-highlight',
  'data-align',
  'data-indent',
  'data-lang',
  'data-callout',
  'data-cell-bg',
  'data-task-list',
  'data-task-checkbox',
])

const sanitizeEditorHtml = (html: string): string => {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') return html
  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')

  doc.querySelectorAll('script, iframe, object, embed, style, link, meta, base, form').forEach(el => el.remove())

  doc.body.querySelectorAll('*').forEach((el) => {
    const tag = el.tagName.toLowerCase()
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      const val = attr.value.trim()

      if (name.startsWith('on') || name === 'style' || name === 'srcdoc') {
        el.removeAttribute(attr.name)
      } else if (name === 'href' && !isSafeHref(val)) {
        el.removeAttribute(attr.name)
      } else if (name === 'src' && !isSafeImgSrc(val)) {
        el.removeAttribute(attr.name)
      } else if (name.startsWith('data-') && !ALLOWED_DATA_ATTRS.has(name)) {
        el.removeAttribute(attr.name)
      } else if (tag === 'input' && name === 'type' && val.toLowerCase() !== 'checkbox') {
        el.remove()
      }
    }
  })

  return doc.body.innerHTML
}

const createDocument = (title = `Document ${docs.value.length + 1}`, content = DEFAULT_DOC_HTML): DocumentItem => ({
  id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  title,
  content: content.trim(),
  modified: new Date().toISOString(),
  pinned: false,
  snapshots: [],
})

const persistDocuments = () => {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        docs: docs.value,
        activeDocId: activeDocId.value,
      })
    )
    return true
  } catch {
    showToast('Local storage limit reached. Export or remove large images.', 'warning')
    return false
  }
}

const loadDocuments = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    docs.value = Array.isArray(parsed.docs) ? parsed.docs : []
    activeDocId.value = parsed.activeDocId || ''

    if (docs.value.length === 0) {
      const initial = createDocument('Workspace Document')
      docs.value = [initial]
      activeDocId.value = initial.id
    }

    if (!docs.value.some(d => d.id === activeDocId.value)) {
      activeDocId.value = docs.value[0]!.id
    }
  } catch {
    const initial = createDocument('Workspace Document')
    docs.value = [initial]
    activeDocId.value = initial.id
  }
}

// Synchronously flushes any pending edits to the EXACT doc that was being edited
const flushSaveNow = () => {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer)
    autoSaveTimer = null
  }
  const targetId = pendingSaveDocId || activeDocId.value
  const target = docs.value.find(d => d.id === targetId)
  if (!target || !editorRef.value) {
    pendingSaveDocId = null
    return
  }

  target.title = documentTitle.value.trim() || 'Untitled Document'
  target.content = editorRef.value.innerHTML
  target.modified = new Date().toISOString()
  pendingSaveDocId = null

  if (persistDocuments()) {
    status.value = 'saved'
    statusLabel.value = 'Saved'
  }
}

const queueSave = (label = 'Saving...') => {
  status.value = 'saving'
  statusLabel.value = label
  pendingSaveDocId = activeDocId.value
  if (autoSaveTimer) clearTimeout(autoSaveTimer)
  autoSaveTimer = setTimeout(() => {
    flushSaveNow()
  }, 350)
}

const updateCountsAndOutline = () => {
  const editor = editorRef.value
  if (!editor) return

  const text = editor.innerText || ''
  const trimmed = text.trim()
  wordCount.value = trimmed ? trimmed.split(/\s+/).length : 0
  charCount.value = text.length
  lineCount.value = text ? text.split(/\n/).length : 1
  paraCount.value = editor.querySelectorAll('p, h1, h2, h3, h4, li, blockquote').length

  const headings: Array<{ index: number; level: number; text: string }> = []
  editor.querySelectorAll('h1, h2, h3').forEach((el, idx) => {
    const t = (el.textContent || '').trim()
    if (t) {
      headings.push({
        index: idx,
        level: Number(el.tagName.slice(1)) || 1,
        text: t,
      })
    }
  })
  outlineHeadings.value = headings
}

const syncEditorFromState = () => {
  const doc = activeDoc.value
  if (!doc) return

  isSyncingEditor = true
  documentTitle.value = doc.title
  if (editorRef.value) {
    editorRef.value.innerHTML = sanitizeEditorHtml(doc.content || '<p><br></p>')
  }
  isSyncingEditor = false
  savedRange.value = null
  updateCountsAndOutline()
  status.value = 'saved'
  statusLabel.value = 'Saved'
}

const saveSelection = () => {
  const editor = editorRef.value
  const selection = window.getSelection()
  if (!editor || !selection || selection.rangeCount === 0) return

  const range = selection.getRangeAt(0)
  if (!editor.contains(range.commonAncestorContainer)) return
  savedRange.value = range.cloneRange()

  const selText = selection.toString().trim()
  selectedWordCount.value = selText ? selText.split(/\s+/).length : 0
  refreshActiveFormats()
}

const restoreSelection = () => {
  const editor = editorRef.value
  if (!editor || !savedRange.value) return false

  try {
    if (!editor.contains(savedRange.value.commonAncestorContainer)) return false
    const selection = window.getSelection()
    if (selection) {
      selection.removeAllRanges()
      selection.addRange(savedRange.value)
      return true
    }
  } catch {
    return false
  }
  return false
}

const focusEditor = () => {
  const editor = editorRef.value
  if (!editor) return null
  editor.focus()
  restoreSelection()
  return editor
}

const BLOCK_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'DIV', 'PRE', 'TD', 'TH'])

const findClosestElement = (node: Node | null, predicate: (el: HTMLElement) => boolean): HTMLElement | null => {
  const editor = editorRef.value
  if (!editor || !node) return null
  let cur: HTMLElement | null = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement)
  while (cur && cur !== editor) {
    if (predicate(cur)) return cur
    cur = cur.parentElement
  }
  return null
}

const getSelectedBlocks = (): HTMLElement[] => {
  const editor = editorRef.value
  const sel = window.getSelection()
  if (!editor || !sel || sel.rangeCount === 0) return []
  const range = sel.getRangeAt(0)
  if (!editor.contains(range.commonAncestorContainer)) return []

  const results: HTMLElement[] = []
  const addUnique = (el: HTMLElement | null) => {
    if (el && !results.includes(el)) results.push(el)
  }

  if (range.collapsed) {
    addUnique(findClosestElement(range.startContainer, el => BLOCK_TAGS.has(el.nodeName) && !el.hasAttribute('data-callout')))
    return results
  }

  const candidates = editor.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, td, th')
  candidates.forEach((node) => {
    try {
      if (range.intersectsNode(node)) {
        addUnique(node as HTMLElement)
      }
    } catch {}
  })

  if (results.length === 0) {
    addUnique(findClosestElement(range.startContainer, el => BLOCK_TAGS.has(el.nodeName)))
  }
  return results
}

const refreshActiveFormats = () => {
  const editor = editorRef.value
  const sel = window.getSelection()
  if (!editor || !sel || sel.rangeCount === 0) return
  const range = sel.getRangeAt(0)
  if (!editor.contains(range.commonAncestorContainer)) return

  try {
    activeFormat.value.bold = document.queryCommandState('bold')
    activeFormat.value.italic = document.queryCommandState('italic')
    activeFormat.value.underline = document.queryCommandState('underline')
    activeFormat.value.strike = document.queryCommandState('strikeThrough')
    activeFormat.value.ul = document.queryCommandState('insertUnorderedList')
    activeFormat.value.ol = document.queryCommandState('insertOrderedList')
  } catch {}

  const block = findClosestElement(range.startContainer, el => ['P', 'H1', 'H2', 'H3', 'BLOCKQUOTE', 'PRE'].includes(el.nodeName))
  blockFormatSelect.value = block ? block.nodeName.toLowerCase() : 'p'

  const alignNode = findClosestElement(range.startContainer, el => el.hasAttribute('data-align'))
  const alignVal = (alignNode?.getAttribute('data-align') || 'left') as 'left' | 'center' | 'right' | 'justify'
  activeFormat.value.align = alignVal

  const fontNode = findClosestElement(range.startContainer, el => el.hasAttribute('data-font-family'))
  fontNameSelect.value = fontNode?.getAttribute('data-font-family') || 'sans'

  const sizeNode = findClosestElement(range.startContainer, el => el.hasAttribute('data-font-size'))
  fontSizeSelect.value = sizeNode?.getAttribute('data-font-size') || 'base'

  activeFormat.value.inTable = Boolean(findClosestElement(range.startContainer, el => el.nodeName === 'TD' || el.nodeName === 'TH'))
}

const ensureSemanticExecMode = () => {
  try {
    document.execCommand('styleWithCSS', false, 'false')
  } catch {}
}

const exec = (command: string, value: string | null = null) => {
  focusEditor()
  ensureSemanticExecMode()
  document.execCommand(command, false, value || undefined)
  saveSelection()
  updateCountsAndOutline()
  queueSave()
}

const insertHtml = (html: string) => {
  focusEditor()
  ensureSemanticExecMode()
  document.execCommand('insertHTML', false, html)
  saveSelection()
  updateCountsAndOutline()
  queueSave()
}

const applyInlineDataAttr = (attrName: string, attrValue: string | null) => {
  const editor = focusEditor()
  if (!editor) return
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return
  const range = selection.getRangeAt(0)
  if (!editor.contains(range.commonAncestorContainer)) return

  if (range.collapsed) {
    // If cursor is inside an existing span with this attribute, update or unwrap it
    const existing = findClosestElement(range.startContainer, el => el.tagName === 'SPAN' && el.hasAttribute(attrName))
    if (existing) {
      if (!attrValue || attrValue === 'default' || attrValue === 'none') {
        existing.removeAttribute(attrName)
      } else {
        existing.setAttribute(attrName, attrValue)
      }
      queueSave()
      refreshActiveFormats()
    } else {
      showToast('Select text first to apply style', 'info')
    }
    return
  }

  const fragment = range.extractContents()
  // Clean nested conflicting spans inside the extracted fragment
  fragment.querySelectorAll(`span[${attrName}]`).forEach((el) => {
    el.removeAttribute(attrName)
    if (el.attributes.length === 0) {
      el.replaceWith(...Array.from(el.childNodes))
    }
  })

  if (!attrValue || attrValue === 'default' || attrValue === 'none') {
    range.insertNode(fragment)
  } else {
    const span = document.createElement('span')
    span.setAttribute(attrName, attrValue)
    span.appendChild(fragment)
    range.insertNode(span)
    range.selectNodeContents(span)
    selection.removeAllRanges()
    selection.addRange(range)
  }

  saveSelection()
  updateCountsAndOutline()
  queueSave()
}

const applyAlignment = (align: 'left' | 'center' | 'right' | 'justify') => {
  focusEditor()
  const blocks = getSelectedBlocks()
  if (blocks.length === 0) return

  blocks.forEach((b) => {
    if (align === 'left') b.removeAttribute('data-align')
    else b.setAttribute('data-align', align)
  })
  activeFormat.value.align = align
  saveSelection()
  queueSave()
}

const applyIndent = (delta: 1 | -1) => {
  focusEditor()
  const blocks = getSelectedBlocks()
  if (blocks.length === 0) return

  blocks.forEach((b) => {
    const current = Number(b.getAttribute('data-indent') || 0)
    const next = Math.max(0, Math.min(4, current + delta))
    if (next === 0) b.removeAttribute('data-indent')
    else b.setAttribute('data-indent', String(next))
  })
  saveSelection()
  queueSave()
}

const clearFormatting = () => {
  const editor = focusEditor()
  if (!editor) return
  ensureSemanticExecMode()
  document.execCommand('removeFormat')

  const sel = window.getSelection()
  if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
    const range = sel.getRangeAt(0)
    if (editor.contains(range.commonAncestorContainer)) {
      const frag = range.extractContents()
      frag.querySelectorAll('span, font, code').forEach((el) => {
        el.replaceWith(...Array.from(el.childNodes))
      })
      range.insertNode(frag)
    }
  }

  getSelectedBlocks().forEach((b) => {
    b.removeAttribute('data-align')
    b.removeAttribute('data-indent')
  })

  saveSelection()
  updateCountsAndOutline()
  queueSave()
  showToast('Formatting cleared', 'info')
}

const insertInlineCode = () => {
  const editor = focusEditor()
  if (!editor) return
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return
  const range = selection.getRangeAt(0)
  const text = range.collapsed ? 'code' : range.toString()
  insertHtml(`<code>${escapeHtml(text)}</code>`)
}

const insertCallout = (tone: 'info' | 'warning' | 'success' | 'danger') => {
  const labels = { info: 'Note', warning: 'Warning', success: 'Approved', danger: 'Critical' }
  openMenu.value = null
  insertHtml(`<div data-callout="${tone}"><p><strong>${labels[tone]}:</strong> Write callout details here...</p></div><p><br></p>`)
}

const insertChecklist = () => {
  openMenu.value = null
  insertHtml(
    `<ul data-task-list="true"><li><label><input type="checkbox" data-task-checkbox="true" /><span> First action item</span></label></li><li><label><input type="checkbox" data-task-checkbox="true" /><span> Second action item</span></label></li></ul><p><br></p>`
  )
}

const insertSymbol = (ch: string) => {
  insertHtml(escapeHtml(ch))
}

const insertTableBySize = (rows: number, cols: number) => {
  const rCount = Math.max(1, Math.min(20, rows))
  const cCount = Math.max(1, Math.min(10, cols))
  openMenu.value = null

  let html = '<table><thead><tr>'
  for (let c = 0; c < cCount; c++) {
    html += `<th>Header ${c + 1}</th>`
  }
  html += '</tr></thead><tbody>'
  for (let r = 0; r < rCount; r++) {
    html += '<tr>'
    for (let c = 0; c < cCount; c++) {
      html += '<td><br></td>'
    }
    html += '</tr>'
  }
  html += '</tbody></table><p><br></p>'
  insertHtml(html)
}

// Contextual Table Manipulation
const getActiveTableCell = () => {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const cell = findClosestElement(sel.getRangeAt(0).startContainer, el => el.nodeName === 'TD' || el.nodeName === 'TH') as HTMLTableCellElement | null
  if (!cell) return null
  const row = cell.closest('tr') as HTMLTableRowElement | null
  const table = cell.closest('table') as HTMLTableElement | null
  if (!row || !table) return null
  return { cell, row, table }
}

const mutateTable = (action: 'rowAbove' | 'rowBelow' | 'delRow' | 'colLeft' | 'colRight' | 'delCol' | 'delTable') => {
  focusEditor()
  const ctx = getActiveTableCell()
  if (!ctx) return
  const { cell, row, table } = ctx
  const colIdx = cell.cellIndex

  if (action === 'delTable') {
    table.remove()
  } else if (action === 'rowAbove' || action === 'rowBelow') {
    const newRow = document.createElement('tr')
    const colCount = row.cells.length
    for (let i = 0; i < colCount; i++) {
      const td = document.createElement('td')
      td.innerHTML = '<br>'
      newRow.appendChild(td)
    }
    if (action === 'rowAbove') {
      row.parentNode?.insertBefore(newRow, row)
    } else {
      const targetBody = row.closest('thead') ? (table.tBodies[0] || table) : row.parentNode
      if (row.closest('thead') && targetBody instanceof HTMLTableSectionElement) {
        targetBody.insertBefore(newRow, targetBody.firstChild)
      } else {
        row.parentNode?.insertBefore(newRow, row.nextSibling)
      }
    }
  } else if (action === 'delRow') {
    if (table.rows.length <= 1) {
      table.remove()
    } else {
      row.remove()
    }
  } else if (action === 'colLeft' || action === 'colRight') {
    const insertIdx = action === 'colLeft' ? colIdx : colIdx + 1
    Array.from(table.rows).forEach((r) => {
      const isHead = Boolean(r.closest('thead')) || r.cells[0]?.nodeName === 'TH'
      const newCell = document.createElement(isHead ? 'th' : 'td')
      newCell.innerHTML = isHead ? 'Column' : '<br>'
      const refCell = r.cells[insertIdx] || null
      r.insertBefore(newCell, refCell)
    })
  } else if (action === 'delCol') {
    if (row.cells.length <= 1) {
      table.remove()
    } else {
      Array.from(table.rows).forEach((r) => {
        if (r.cells[colIdx]) r.deleteCell(colIdx)
      })
    }
  }

  saveSelection()
  updateCountsAndOutline()
  queueSave()
}

const setTableCellBg = (bgKey: string) => {
  focusEditor()
  const ctx = getActiveTableCell()
  if (!ctx) return
  if (bgKey === 'none') ctx.cell.removeAttribute('data-cell-bg')
  else ctx.cell.setAttribute('data-cell-bg', bgKey)
  queueSave()
}

// Scoped Find & Replace (strictly inside editorRef)
const collectEditorMatches = () => {
  const editor = editorRef.value
  const term = findForm.value.find
  if (!editor || !term) return []

  const flags = findForm.value.matchCase ? 'g' : 'gi'
  const pattern = findForm.value.wholeWord ? `\\b${escapeRegExp(term)}\\b` : escapeRegExp(term)
  const regex = new RegExp(pattern, flags)

  const matches: Array<{ node: Text; start: number; end: number }> = []
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
  let current = walker.nextNode()
  while (current) {
    const textNode = current as Text
    const text = textNode.nodeValue || ''
    regex.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = regex.exec(text)) !== null) {
      if (m[0].length === 0) break
      matches.push({ node: textNode, start: m.index, end: m.index + m[0].length })
    }
    current = walker.nextNode()
  }
  return matches
}

const selectMatchAt = (index: number) => {
  const matches = collectEditorMatches()
  findMatchCount.value = matches.length
  if (matches.length === 0) {
    findMatchIndex.value = -1
    return
  }
  const safeIdx = ((index % matches.length) + matches.length) % matches.length
  findMatchIndex.value = safeIdx
  const target = matches[safeIdx]!

  const range = document.createRange()
  range.setStart(target.node, target.start)
  range.setEnd(target.node, target.end)

  const sel = window.getSelection()
  if (sel) {
    sel.removeAllRanges()
    sel.addRange(range)
  }
  savedRange.value = range.cloneRange()
  target.node.parentElement?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

const findStep = (dir: 1 | -1) => {
  const nextIdx = findMatchIndex.value < 0 ? (dir === 1 ? 0 : -1) : findMatchIndex.value + dir
  selectMatchAt(nextIdx)
}

const replaceCurrentMatch = () => {
  const matches = collectEditorMatches()
  if (matches.length === 0) return
  const idx = findMatchIndex.value >= 0 && findMatchIndex.value < matches.length ? findMatchIndex.value : 0
  const target = matches[idx]!

  const range = document.createRange()
  range.setStart(target.node, target.start)
  range.setEnd(target.node, target.end)

  const sel = window.getSelection()
  if (sel) {
    sel.removeAllRanges()
    sel.addRange(range)
  }
  editorRef.value?.focus()
  document.execCommand('insertText', false, findForm.value.replace)
  updateCountsAndOutline()
  queueSave()
  nextTick(() => selectMatchAt(idx))
}

const replaceAllMatches = () => {
  const matches = collectEditorMatches()
  if (matches.length === 0) {
    showToast('No matches found', 'warning')
    return
  }
  const count = matches.length
  // Replace in reverse document order so offsets stay valid
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i]!
    const text = m.node.nodeValue || ''
    m.node.nodeValue = text.slice(0, m.start) + findForm.value.replace + text.slice(m.end)
  }
  findMatchCount.value = 0
  findMatchIndex.value = -1
  updateCountsAndOutline()
  queueSave()
  showToast(`Replaced ${count} occurrence${count === 1 ? '' : 's'}`, 'success')
}

watch(
  () => [findForm.value.find, findForm.value.matchCase, findForm.value.wholeWord],
  () => {
    if (activePanel.value === 'find') {
      findMatchCount.value = collectEditorMatches().length
      findMatchIndex.value = -1
    }
  }
)

// Insert Panel Actions
const openLinkPanel = () => {
  openMenu.value = null
  const selText = savedRange.value?.toString().trim() || ''
  linkForm.value = { text: selText, url: '' }
  panelError.value = ''
  activePanel.value = 'link'
}

const insertLink = () => {
  const rawUrl = linkForm.value.url.trim()
  if (!rawUrl) return
  const normalized = /^(https?:|mailto:|tel:|#)/i.test(rawUrl) ? rawUrl : `https://${rawUrl}`
  if (!isSafeHref(normalized)) {
    panelError.value = 'Enter a valid https://, http://, mailto:, or tel: link.'
    return
  }
  const label = linkForm.value.text.trim() || normalized
  insertHtml(`<a href="${escapeHtml(normalized)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`)
  closePanels()
}

const insertImageFromUrl = () => {
  const url = imageForm.value.url.trim()
  if (!url) return
  if (!isSafeImgSrc(url)) {
    panelError.value = 'Enter a valid http:// or https:// image URL.'
    return
  }
  insertHtml(`<img src="${escapeHtml(url)}" alt="${escapeHtml(imageForm.value.alt || 'Image')}" /><p><br></p>`)
  imageForm.value = { url: '', alt: 'Inserted image' }
  closePanels()
}

const handleImageFileUpload = (e: Event) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (file.size > MAX_IMAGE_BYTES) {
    panelError.value = 'Image exceeds 1.5 MB limit. Please compress it first.'
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    const dataUri = String(reader.result || '')
    if (!isSafeImgSrc(dataUri)) {
      panelError.value = 'Unsupported image format. Use PNG, JPG, WebP, or GIF.'
      return
    }
    insertHtml(`<img src="${escapeHtml(dataUri)}" alt="${escapeHtml(imageForm.value.alt || file.name)}" /><p><br></p>`)
    imageForm.value = { url: '', alt: 'Inserted image' }
    closePanels()
  }
  reader.readAsDataURL(file)
}

const insertCodeBlock = () => {
  if (!codeForm.value.content.trim()) return
  insertHtml(`<pre data-lang="${escapeHtml(codeForm.value.language)}"><code>${escapeHtml(codeForm.value.content)}</code></pre><p><br></p>`)
  codeForm.value.content = ''
  closePanels()
}

// Document Management
const createNewDoc = (templateId?: string) => {
  flushSaveNow()
  openMenu.value = null
  const tpl = TEMPLATES.find(t => t.id === templateId)
  const doc = tpl
    ? createDocument(tpl.title, tpl.html)
    : createDocument(`Document ${docs.value.length + 1}`)
  docs.value.unshift(doc)
  activeDocId.value = doc.id
  persistDocuments()
  syncEditorFromState()
  nextTick(() => focusEditor())
  showToast(tpl ? `Created from "${tpl.name}"` : 'Created new document', 'success')
}

const duplicateDoc = (docId: string) => {
  flushSaveNow()
  const source = docs.value.find(d => d.id === docId)
  if (!source) return
  const copy: DocumentItem = {
    ...source,
    id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title: `${source.title} (Copy)`,
    modified: new Date().toISOString(),
    pinned: false,
    snapshots: [],
  }
  docs.value.unshift(copy)
  activeDocId.value = copy.id
  persistDocuments()
  syncEditorFromState()
  showToast('Document duplicated', 'info')
}

const togglePinDoc = (docId: string) => {
  const target = docs.value.find(d => d.id === docId)
  if (!target) return
  target.pinned = !target.pinned
  persistDocuments()
}

const confirmDeleteDoc = (docId: string) => {
  pendingDeleteDocId.value = null
  if (pendingSaveDocId === docId && autoSaveTimer) {
    clearTimeout(autoSaveTimer)
    autoSaveTimer = null
    pendingSaveDocId = null
  }
  if (docs.value.length === 1) {
    const initial = createDocument('Workspace Document')
    docs.value = [initial]
    activeDocId.value = initial.id
    persistDocuments()
    syncEditorFromState()
    return
  }
  docs.value = docs.value.filter(d => d.id !== docId)
  if (activeDocId.value === docId) {
    activeDocId.value = docs.value[0]!.id
  }
  persistDocuments()
  syncEditorFromState()
  showToast('Document deleted', 'info')
}

const selectDoc = (docId: string) => {
  if (docId === activeDocId.value) {
    showMobileSidebar.value = false
    return
  }
  flushSaveNow()
  activeDocId.value = docId
  pendingDeleteDocId.value = null
  showMobileSidebar.value = false
}

// Version Snapshots
const createSnapshot = () => {
  flushSaveNow()
  const doc = activeDoc.value
  if (!doc || !editorRef.value) return
  const snap: DocSnapshot = {
    id: `snap_${Date.now()}`,
    label: snapshotNote.value.trim() || `Checkpoint ${(doc.snapshots?.length || 0) + 1}`,
    title: doc.title,
    content: editorRef.value.innerHTML,
    createdAt: new Date().toISOString(),
  }
  doc.snapshots = [snap, ...(doc.snapshots || [])].slice(0, 15)
  snapshotNote.value = ''
  persistDocuments()
  showToast(`Saved snapshot "${snap.label}"`, 'success')
}

const restoreSnapshot = (snap: DocSnapshot) => {
  const doc = activeDoc.value
  if (!doc) return
  doc.title = snap.title
  doc.content = snap.content
  doc.modified = new Date().toISOString()
  persistDocuments()
  syncEditorFromState()
  showToast(`Restored "${snap.label}"`, 'success')
}

const deleteSnapshot = (snapId: string) => {
  const doc = activeDoc.value
  if (!doc || !doc.snapshots) return
  doc.snapshots = doc.snapshots.filter(s => s.id !== snapId)
  persistDocuments()
}

// Outline Navigation
const jumpToHeading = (headingIndex: number) => {
  const editor = editorRef.value
  if (!editor) return
  const el = editor.querySelectorAll('h1, h2, h3')[headingIndex] as HTMLElement | undefined
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  showMobileSidebar.value = false
}

// HTML <-> Markdown Conversion, Import & Export
const htmlToMarkdown = (root: HTMLElement): string => {
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || ''
    if (node.nodeType !== Node.ELEMENT_NODE) return ''
    const el = node as HTMLElement
    const tag = el.tagName.toLowerCase()
    const inner = () => Array.from(el.childNodes).map(walk).join('')

    if (tag === 'h1') return `# ${inner().trim()}\n\n`
    if (tag === 'h2') return `## ${inner().trim()}\n\n`
    if (tag === 'h3') return `### ${inner().trim()}\n\n`
    if (tag === 'p') return `${inner().trim()}\n\n`
    if (tag === 'br') return '\n'
    if (tag === 'hr') return '---\n\n'
    if (tag === 'strong' || tag === 'b') return `**${inner()}**`
    if (tag === 'em' || tag === 'i') return `*${inner()}*`
    if (tag === 's' || tag === 'strike' || tag === 'del') return `~~${inner()}~~`
    if (tag === 'code' && el.parentElement?.tagName.toLowerCase() !== 'pre') return `\`${inner()}\``
    if (tag === 'pre') {
      const lang = el.getAttribute('data-lang') || ''
      return `\`\`\`${lang}\n${el.textContent || ''}\n\`\`\`\n\n`
    }
    if (tag === 'a') return `[${inner()}](${el.getAttribute('href') || ''})`
    if (tag === 'img') return `![${el.getAttribute('alt') || 'image'}](${el.getAttribute('src') || ''})\n\n`
    if (tag === 'blockquote' || el.hasAttribute('data-callout')) {
      return `${inner().trim().split('\n').map(l => `> ${l}`).join('\n')}\n\n`
    }
    if (tag === 'ul') {
      const isTask = el.getAttribute('data-task-list') === 'true'
      return `${Array.from(el.children)
        .map((li) => {
          if (isTask) {
            const cb = li.querySelector('input[type="checkbox"]') as HTMLInputElement | null
            const mark = cb?.checked ? 'x' : ' '
            return `- [${mark}] ${(li.textContent || '').trim()}`
          }
          return `- ${walk(li).trim()}`
        })
        .join('\n')}\n\n`
    }
    if (tag === 'ol') {
      return `${Array.from(el.children).map((li, i) => `${i + 1}. ${walk(li).trim()}`).join('\n')}\n\n`
    }
    if (tag === 'table') {
      const rows = Array.from(el.querySelectorAll('tr')).map(tr =>
        Array.from(tr.cells).map(c => (c.textContent || '').trim().replace(/\|/g, '\\|'))
      )
      if (rows.length === 0) return ''
      const header = `| ${rows[0]!.join(' | ')} |`
      const sep = `| ${rows[0]!.map(() => '---').join(' | ')} |`
      const body = rows.slice(1).map(r => `| ${r.join(' | ')} |`).join('\n')
      return `${header}\n${sep}${body ? `\n${body}` : ''}\n\n`
    }
    return inner()
  }

  return Array.from(root.childNodes).map(walk).join('').replace(/\n{3,}/g, '\n\n').trim()
}

const markdownToSimpleHtml = (md: string): string => {
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let inCode = false
  let codeBuf: string[] = []

  const inline = (s: string) =>
    escapeHtml(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (inCode) {
        out.push(`<pre data-lang="text"><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`)
        codeBuf = []
        inCode = false
      } else {
        inCode = true
      }
      continue
    }
    if (inCode) {
      codeBuf.push(line)
      continue
    }
    if (/^###\s+/.test(line)) out.push(`<h3>${inline(line.replace(/^###\s+/, ''))}</h3>`)
    else if (/^##\s+/.test(line)) out.push(`<h2>${inline(line.replace(/^##\s+/, ''))}</h2>`)
    else if (/^#\s+/.test(line)) out.push(`<h1>${inline(line.replace(/^#\s+/, ''))}</h1>`)
    else if (/^>\s+/.test(line)) out.push(`<blockquote><p>${inline(line.replace(/^>\s+/, ''))}</p></blockquote>`)
    else if (/^---\s*$/.test(line)) out.push('<hr />')
    else if (line.trim() === '') continue
    else out.push(`<p>${inline(line)}</p>`)
  }
  return out.join('\n') || '<p><br></p>'
}

const handleImportFile = (e: Event) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  openMenu.value = null

  const reader = new FileReader()
  reader.onload = () => {
    const raw = String(reader.result || '')
    const baseTitle = file.name.replace(/\.[^.]+$/, '')
    const ext = file.name.split('.').pop()?.toLowerCase()
    const html =
      ext === 'html' || ext === 'htm'
        ? sanitizeEditorHtml(raw)
        : ext === 'md' || ext === 'markdown'
          ? markdownToSimpleHtml(raw)
          : raw.split(/\r?\n/).map(l => `<p>${escapeHtml(l) || '<br>'}</p>`).join('')

    flushSaveNow()
    const imported = createDocument(baseTitle, html)
    docs.value.unshift(imported)
    activeDocId.value = imported.id
    persistDocuments()
    syncEditorFromState()
    showToast(`Imported "${file.name}"`, 'success')
  }
  reader.readAsText(file)
}

const exportDoc = (format: 'txt' | 'html' | 'md') => {
  flushSaveNow()
  openMenu.value = null
  const doc = activeDoc.value
  const editor = editorRef.value
  if (!doc || !editor) return

  const content =
    format === 'html'
      ? sanitizeEditorHtml(editor.innerHTML)
      : format === 'md'
        ? htmlToMarkdown(editor)
        : editor.innerText

  const mime =
    format === 'html'
      ? 'text/html;charset=utf-8'
      : format === 'md'
        ? 'text/markdown;charset=utf-8'
        : 'text/plain;charset=utf-8'

  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${sanitizeFilename(doc.title)}.${format}`
  link.click()
  URL.revokeObjectURL(url)
  showToast(`Exported ${format.toUpperCase()}`, 'success')
}

const copyAs = async (format: 'text' | 'md') => {
  openMenu.value = null
  const editor = editorRef.value
  if (!editor) return
  const payload = format === 'md' ? htmlToMarkdown(editor) : editor.innerText
  try {
    await navigator.clipboard.writeText(payload)
    showToast(format === 'md' ? 'Copied as Markdown' : 'Copied plain text', 'success')
  } catch {
    showToast('Clipboard access denied by browser', 'warning')
  }
}

const printDoc = () => {
  flushSaveNow()
  openMenu.value = null
  const editor = editorRef.value
  if (!editor) return

  const title = escapeHtml(documentTitle.value || 'Document')
  const sanitizedBody = sanitizeEditorHtml(editor.innerHTML)
  const docHtml = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${title}</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; padding: 36px; color: #0f172a; line-height: 1.65; max-width: 820px; margin: 0 auto; }
      h1 { font-size: 26px; margin: 0 0 12px; } h2 { font-size: 20px; margin: 20px 0 8px; } h3 { font-size: 16px; margin: 16px 0 6px; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; }
      th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
      th { background: #f1f5f9; font-weight: 700; }
      pre { background: #0f172a; color: #f8fafc; padding: 14px; border-radius: 8px; overflow-x: auto; font-size: 12px; }
      code { background: #f1f5f9; padding: 2px 5px; border-radius: 4px; font-family: monospace; }
      pre code { background: transparent; padding: 0; }
      blockquote { border-left: 4px solid #2563eb; padding-left: 12px; color: #334155; font-style: italic; }
      [data-callout] { padding: 10px 14px; border-radius: 8px; margin: 12px 0; border-left: 4px solid #2563eb; background: #eff6ff; }
      [data-callout="warning"] { border-left-color: #f59e0b; background: #fffbeb; }
      [data-callout="success"] { border-left-color: #10b981; background: #ecfdf5; }
      [data-callout="danger"] { border-left-color: #e11d48; background: #fff1f2; }
      [data-align="center"] { text-align: center; } [data-align="right"] { text-align: right; } [data-align="justify"] { text-align: justify; }
      img { max-width: 100%; border-radius: 8px; }
    </style>
  </head>
  <body>${sanitizedBody}</body>
</html>`

  const blob = new Blob([docHtml], { type: 'text/html;charset=utf-8' })
  const blobUrl = URL.createObjectURL(blob)
  const printWindow = window.open(blobUrl, '_blank', 'noopener,noreferrer')
  if (!printWindow) {
    URL.revokeObjectURL(blobUrl)
    showToast('Popup blocked. Allow popups to print.', 'warning')
    return
  }
  printWindow.addEventListener(
    'load',
    () => {
      printWindow.focus()
      printWindow.print()
      URL.revokeObjectURL(blobUrl)
    },
    { once: true }
  )
}

// Editor Event Handlers
const handleEditorInput = () => {
  if (isSyncingEditor) return
  updateCountsAndOutline()
  status.value = 'editing'
  statusLabel.value = 'Editing'
  queueSave()
}

const handleEditorClick = (e: MouseEvent) => {
  const target = e.target as HTMLElement | null
  if (target instanceof HTMLInputElement && target.hasAttribute('data-task-checkbox')) {
    if (target.checked) target.setAttribute('checked', 'checked')
    else target.removeAttribute('checked')
    queueSave()
  }
}

const handleEditorKeyDown = (e: KeyboardEvent) => {
  if (e.key === 'Tab') {
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return
    const startNode = sel.getRangeAt(0).startContainer

    // Tab navigation inside Tables (Excel-style)
    const cellCtx = getActiveTableCell()
    if (cellCtx) {
      e.preventDefault()
      const allCells = Array.from(cellCtx.table.querySelectorAll('th, td')) as HTMLElement[]
      const idx = allCells.indexOf(cellCtx.cell)
      const nextIdx = e.shiftKey ? idx - 1 : idx + 1
      if (nextIdx >= 0 && nextIdx < allCells.length) {
        const range = document.createRange()
        range.selectNodeContents(allCells[nextIdx]!)
        range.collapse(false)
        sel.removeAllRanges()
        sel.addRange(range)
        saveSelection()
      } else if (!e.shiftKey && nextIdx === allCells.length) {
        mutateTable('rowBelow')
        const updatedCells = Array.from(cellCtx.table.querySelectorAll('th, td')) as HTMLElement[]
        const firstNewCell = updatedCells[allCells.length]
        if (firstNewCell) {
          const range = document.createRange()
          range.selectNodeContents(firstNewCell)
          range.collapse(true)
          sel.removeAllRanges()
          sel.addRange(range)
          saveSelection()
        }
      }
      return
    }

    // Tab inside Code blocks inserts 2 spaces
    const preNode = findClosestElement(startNode, el => el.nodeName === 'PRE')
    if (preNode) {
      e.preventDefault()
      document.execCommand('insertText', false, '  ')
      return
    }

    // Tab inside lists/paragraphs indents or outdents
    e.preventDefault()
    applyIndent(e.shiftKey ? -1 : 1)
  }
}

const handleTitleInput = () => {
  status.value = 'editing'
  statusLabel.value = 'Editing'
  queueSave()
}

const handleCloseModal = () => {
  flushSaveNow()
  emit('close')
}

const closePanels = () => {
  activePanel.value = null
  panelError.value = ''
}

const toggleMenu = (key: Exclude<MenuKey, null>) => {
  openMenu.value = openMenu.value === key ? null : key
}

const handleOutsideMouseDown = (e: MouseEvent) => {
  if (!openMenu.value) return
  const target = e.target as HTMLElement | null
  if (!target?.closest('[data-studio-menu]')) {
    openMenu.value = null
  }
}

const handleGlobalKeyDown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') {
    if (activePanel.value) {
      event.preventDefault()
      closePanels()
      return
    }
    if (openMenu.value) {
      event.preventDefault()
      openMenu.value = null
      return
    }
    if (isZenMode.value) {
      event.preventDefault()
      isZenMode.value = false
      return
    }
    return
  }

  if (!(event.ctrlKey || event.metaKey)) return
  const key = event.key.toLowerCase()

  if (key === 's') {
    event.preventDefault()
    flushSaveNow()
    showToast('Saved to workspace', 'success')
  } else if (key === 'f' || key === 'h') {
    event.preventDefault()
    activePanel.value = 'find'
    nextTick(() => {
      const input = modalRootRef.value?.querySelector('[data-find-input]') as HTMLInputElement | null
      input?.focus()
    })
  } else if (key === 'k') {
    event.preventDefault()
    openLinkPanel()
  } else if (key === 'p') {
    event.preventDefault()
    printDoc()
  } else if (key === '\\') {
    event.preventDefault()
    showSidebar.value = !showSidebar.value
  } else if (event.shiftKey && key === 'm') {
    event.preventDefault()
    isZenMode.value = !isZenMode.value
  } else if (key === '`') {
    event.preventDefault()
    insertInlineCode()
  }
}

const formatTimestamp = (value: string) =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))

watch(activeDocId, () => {
  syncEditorFromState()
  closePanels()
})

onMounted(() => {
  loadDocuments()
  ensureSemanticExecMode()
  window.addEventListener('keydown', handleGlobalKeyDown)
  document.addEventListener('mousedown', handleOutsideMouseDown)
  document.addEventListener('selectionchange', saveSelection)
  nextTick(() => {
    syncEditorFromState()
    focusEditor()
  })
})

onBeforeUnmount(() => {
  flushSaveNow()
  window.removeEventListener('keydown', handleGlobalKeyDown)
  document.removeEventListener('mousedown', handleOutsideMouseDown)
  document.removeEventListener('selectionchange', saveSelection)
  if (toastTimer) clearTimeout(toastTimer)
})
</script>

<template>
  <div
    ref="modalRootRef"
    class="fixed inset-0 z-[100000] flex items-center justify-center bg-slate-950/55 dark:bg-black/80 backdrop-blur-md transition-all"
    :class="isFullscreen ? 'p-0' : 'p-2 sm:p-4'"
  >
    <div
      class="bg-white dark:bg-zinc-950 border border-slate-200/90 dark:border-zinc-800 shadow-2xl w-full overflow-hidden flex flex-col transition-all duration-200"
      :class="isFullscreen ? 'h-screen max-w-none rounded-none border-0' : 'max-w-[90rem] h-[95vh] sm:h-[92vh] rounded-2xl'"
    >
      <!-- 1. Enterprise Command & Menu Bar -->
      <header class="relative z-40 flex items-center gap-2 border-b border-slate-200 dark:border-zinc-800 bg-slate-900 dark:bg-zinc-950 px-3 sm:px-4 h-11 shrink-0 text-xs text-slate-200">
        <!-- Brand Badge -->
        <div class="flex items-center gap-2 pr-2 border-r border-slate-700/80">
          <span class="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-cyan-400 text-[11px] font-black text-white shadow-xs">
            T
          </span>
          <span class="hidden sm:inline font-black tracking-tight text-white">Text Studio</span>
          <span class="hidden md:inline rounded bg-blue-500/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-widest text-cyan-300">
            Pro
          </span>
        </div>

        <!-- Working Dropdown Menus -->
        <nav v-if="!isZenMode" class="flex items-center gap-0.5 text-[11px] font-semibold" data-studio-menu>
          <!-- File Menu -->
          <div class="relative">
            <button
              type="button"
              class="rounded-lg px-2.5 py-1 transition hover:bg-white/10 hover:text-white cursor-pointer"
              :class="{ 'bg-white/15 text-white': openMenu === 'file' }"
              @click="toggleMenu('file')"
            >
              File
            </button>
            <div v-if="openMenu === 'file'" class="studio-dropdown left-0 w-56">
              <button type="button" class="studio-menu-item" @click="createNewDoc('blank')">
                <span>New Blank Document</span><kbd>Ctrl+N</kbd>
              </button>
              <button type="button" class="studio-menu-item" @click="openMenu = 'templates'">
                <span>New from Template…</span><span class="text-slate-400">▸</span>
              </button>
              <button type="button" class="studio-menu-item" @click="importInputRef?.click()">
                <span>Import (.md / .html / .txt)</span>
              </button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="flushSaveNow(); openMenu = null; showToast('Saved', 'success')">
                <span>Save Now</span><kbd>Ctrl+S</kbd>
              </button>
              <button type="button" class="studio-menu-item" @click="createSnapshot(); openMenu = null">
                <span>Save Version Snapshot</span>
              </button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="exportDoc('md')"><span>Export Markdown (.md)</span></button>
              <button type="button" class="studio-menu-item" @click="exportDoc('html')"><span>Export HTML (.html)</span></button>
              <button type="button" class="studio-menu-item" @click="exportDoc('txt')"><span>Export Plain Text (.txt)</span></button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="printDoc">
                <span>Print / Save as PDF</span><kbd>Ctrl+P</kbd>
              </button>
            </div>
          </div>

          <!-- Edit Menu -->
          <div class="relative">
            <button
              type="button"
              class="rounded-lg px-2.5 py-1 transition hover:bg-white/10 hover:text-white cursor-pointer"
              :class="{ 'bg-white/15 text-white': openMenu === 'edit' }"
              @click="toggleMenu('edit')"
            >
              Edit
            </button>
            <div v-if="openMenu === 'edit'" class="studio-dropdown left-0 w-56">
              <button type="button" class="studio-menu-item" @click="exec('undo'); openMenu = null"><span>Undo</span><kbd>Ctrl+Z</kbd></button>
              <button type="button" class="studio-menu-item" @click="exec('redo'); openMenu = null"><span>Redo</span><kbd>Ctrl+Y</kbd></button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="activePanel = 'find'; openMenu = null"><span>Find &amp; Replace</span><kbd>Ctrl+F</kbd></button>
              <button type="button" class="studio-menu-item" @click="copyAs('md')"><span>Copy Document as Markdown</span></button>
              <button type="button" class="studio-menu-item" @click="copyAs('text')"><span>Copy Plain Text</span></button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="clearFormatting(); openMenu = null"><span>Clear Formatting</span></button>
            </div>
          </div>

          <!-- Insert Menu -->
          <div class="relative">
            <button
              type="button"
              class="rounded-lg px-2.5 py-1 transition hover:bg-white/10 hover:text-white cursor-pointer"
              :class="{ 'bg-white/15 text-white': openMenu === 'insert' }"
              @click="toggleMenu('insert')"
            >
              Insert
            </button>
            <div v-if="openMenu === 'insert'" class="studio-dropdown left-0 w-56">
              <button type="button" class="studio-menu-item" @click="openMenu = 'tableGrid'"><span>Table Grid…</span><span class="text-slate-400">▸</span></button>
              <button type="button" class="studio-menu-item" @click="insertChecklist"><span>Interactive Checklist</span></button>
              <button type="button" class="studio-menu-item" @click="openMenu = 'callouts'"><span>Callout Box…</span><span class="text-slate-400">▸</span></button>
              <button type="button" class="studio-menu-item" @click="activePanel = 'code'; openMenu = null"><span>Code Block</span></button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="openLinkPanel"><span>Hyperlink</span><kbd>Ctrl+K</kbd></button>
              <button type="button" class="studio-menu-item" @click="activePanel = 'image'; openMenu = null"><span>Image (Upload / URL)</span></button>
              <button type="button" class="studio-menu-item" @click="insertHtml('<hr /><p><br></p>'); openMenu = null"><span>Horizontal Divider</span></button>
              <button type="button" class="studio-menu-item" @click="exec('insertText', new Date().toLocaleString()); openMenu = null"><span>Current Date &amp; Time</span></button>
            </div>
          </div>

          <!-- View Menu -->
          <div class="relative">
            <button
              type="button"
              class="rounded-lg px-2.5 py-1 transition hover:bg-white/10 hover:text-white cursor-pointer"
              :class="{ 'bg-white/15 text-white': openMenu === 'view' }"
              @click="toggleMenu('view')"
            >
              View
            </button>
            <div v-if="openMenu === 'view'" class="studio-dropdown left-0 w-56">
              <button type="button" class="studio-menu-item" @click="canvasMode = canvasMode === 'paper' ? 'fluid' : 'paper'; openMenu = null">
                <span>{{ canvasMode === 'paper' ? 'Switch to Fluid Wide' : 'Switch to A4 Paper Sheet' }}</span>
              </button>
              <button type="button" class="studio-menu-item" @click="showSidebar = !showSidebar; openMenu = null">
                <span>{{ showSidebar ? 'Hide Side Panel' : 'Show Side Panel' }}</span><kbd>Ctrl+\</kbd>
              </button>
              <button type="button" class="studio-menu-item" @click="sidebarTab = 'outline'; showSidebar = true; openMenu = null">
                <span>Document Outline (TOC)</span>
              </button>
              <button type="button" class="studio-menu-item" @click="sidebarTab = 'history'; showSidebar = true; openMenu = null">
                <span>Version Snapshots</span>
              </button>
              <div class="studio-menu-sep" />
              <button type="button" class="studio-menu-item" @click="isZenMode = !isZenMode; openMenu = null">
                <span>Focus / Zen Mode</span><kbd>Ctrl+⇧+M</kbd>
              </button>
              <button type="button" class="studio-menu-item" @click="isFullscreen = !isFullscreen; openMenu = null">
                <span>{{ isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Studio' }}</span>
              </button>
            </div>
          </div>

          <!-- Templates Popover (Triggered from File or Toolbar) -->
          <div v-if="openMenu === 'templates'" class="studio-dropdown left-2 w-72 p-2 space-y-1">
            <p class="px-2 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400">Starter Templates</p>
            <button
              v-for="tpl in TEMPLATES"
              :key="tpl.id"
              type="button"
              class="w-full text-left rounded-lg px-2.5 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              @click="createNewDoc(tpl.id)"
            >
              <span class="block text-xs font-bold text-slate-900 dark:text-white">{{ tpl.name }}</span>
              <span class="block text-[10px] text-slate-500 dark:text-zinc-400">{{ tpl.desc }}</span>
            </button>
          </div>
        </nav>

        <!-- Center Document Title Inline Pill -->
        <div class="hidden lg:flex items-center gap-2 ml-3 min-w-0 flex-1 max-w-md">
          <input
            v-model="documentTitle"
            type="text"
            placeholder="Untitled Document"
            class="w-full h-7 rounded-lg bg-white/8 border border-white/10 px-2.5 text-xs font-bold text-white placeholder-slate-400 outline-none focus:border-cyan-400 focus:bg-white/12 transition"
            @input="handleTitleInput"
          />
        </div>

        <!-- Right Status & Window Controls -->
        <div class="ml-auto flex items-center gap-1.5">
          <span
            class="hidden sm:inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider"
            :class="
              status === 'saved'
                ? 'bg-emerald-500/15 text-emerald-300'
                : status === 'saving'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-sky-500/20 text-sky-300'
            "
          >
            <span
              class="h-1.5 w-1.5 rounded-full"
              :class="status === 'saved' ? 'bg-emerald-400' : status === 'saving' ? 'bg-amber-400 animate-pulse' : 'bg-sky-400'"
            />
            {{ statusLabel }}
          </span>

          <button
            type="button"
            :title="isZenMode ? 'Exit Zen Mode (Esc)' : 'Zen Focus Mode (Ctrl+Shift+M)'"
            class="h-7 px-2 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition cursor-pointer"
            :class="isZenMode ? 'bg-cyan-500 text-slate-950' : 'bg-white/8 text-slate-300 hover:bg-white/15 hover:text-white'"
            @click="isZenMode = !isZenMode"
          >
            {{ isZenMode ? 'Exit Zen' : 'Zen' }}
          </button>

          <button
            type="button"
            :title="isFullscreen ? 'Restore Window' : 'Fullscreen'"
            class="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/8 text-slate-300 hover:bg-white/15 hover:text-white transition cursor-pointer"
            @click="isFullscreen = !isFullscreen"
          >
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path v-if="!isFullscreen" d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
              <path v-else d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
            </svg>
          </button>

          <button
            type="button"
            title="Toggle Side Panel (Ctrl+\)"
            class="hidden md:inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/8 text-slate-300 hover:bg-white/15 hover:text-white transition cursor-pointer"
            @click="showSidebar = !showSidebar"
          >
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" /><line x1="15" y1="3" x2="15" y2="21" />
            </svg>
          </button>

          <button
            type="button"
            class="md:hidden h-7 px-2 rounded-lg bg-blue-500/20 text-blue-300 text-[10px] font-black uppercase cursor-pointer"
            @click="showMobileSidebar = !showMobileSidebar"
          >
            Panel
          </button>

          <button
            type="button"
            title="Close Text Studio"
            class="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/8 text-slate-300 hover:bg-rose-500 hover:text-white transition cursor-pointer"
            @click="handleCloseModal"
          >
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
      </header>

      <!-- 2. Enterprise Formatting Ribbon -->
      <div
        v-if="!isZenMode"
        class="relative z-30 shrink-0 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/95 dark:bg-zinc-900/95 px-3 py-1.5 space-y-1.5"
        data-studio-menu
      >
        <div class="flex flex-wrap items-center gap-1.5">
          <!-- History -->
          <div class="tb-group">
            <button type="button" class="tb-btn" title="Undo (Ctrl+Z)" @click="exec('undo')">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6" /><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" /></svg>
            </button>
            <button type="button" class="tb-btn" title="Redo (Ctrl+Y)" @click="exec('redo')">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 7v6h-6" /><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7" /></svg>
            </button>
          </div>

          <!-- Typography Controls -->
          <div class="tb-group px-1 gap-1">
            <select
              v-model="blockFormatSelect"
              aria-label="Block Format"
              class="tb-select"
              @change="exec('formatBlock', ($event.target as HTMLSelectElement).value)"
            >
              <option value="p">Normal</option>
              <option value="h1">Heading 1</option>
              <option value="h2">Heading 2</option>
              <option value="h3">Heading 3</option>
              <option value="blockquote">Quote</option>
            </select>

            <select
              v-model="fontNameSelect"
              aria-label="Font Family"
              class="tb-select"
              @change="applyInlineDataAttr('data-font-family', ($event.target as HTMLSelectElement).value === 'sans' ? null : ($event.target as HTMLSelectElement).value)"
            >
              <option v-for="f in FONT_OPTIONS" :key="f.key" :value="f.key">{{ f.label }}</option>
            </select>

            <select
              v-model="fontSizeSelect"
              aria-label="Font Size"
              class="tb-select"
              @change="applyInlineDataAttr('data-font-size', ($event.target as HTMLSelectElement).value === 'base' ? null : ($event.target as HTMLSelectElement).value)"
            >
              <option v-for="s in FONT_SIZE_OPTIONS" :key="s.key" :value="s.key">{{ s.label }}</option>
            </select>
          </div>

          <!-- Inline Marks -->
          <div class="tb-group">
            <button type="button" class="tb-btn font-black" :class="{ 'tb-active': activeFormat.bold }" title="Bold (Ctrl+B)" @click="exec('bold')">B</button>
            <button type="button" class="tb-btn italic font-serif" :class="{ 'tb-active': activeFormat.italic }" title="Italic (Ctrl+I)" @click="exec('italic')">I</button>
            <button type="button" class="tb-btn underline" :class="{ 'tb-active': activeFormat.underline }" title="Underline (Ctrl+U)" @click="exec('underline')">U</button>
            <button type="button" class="tb-btn line-through" :class="{ 'tb-active': activeFormat.strike }" title="Strikethrough" @click="exec('strikeThrough')">S</button>
            <button type="button" class="tb-btn font-mono text-[11px]" title="Inline Code (Ctrl+`)" @click="insertInlineCode">&lt;/&gt;</button>
            <button type="button" class="tb-btn" title="Clear Formatting" @click="clearFormatting">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" /><path d="M22 21H7" /></svg>
            </button>
          </div>

          <!-- Text Colors & Highlights -->
          <div class="tb-group px-1.5 gap-1">
            <span class="text-[9px] font-black uppercase text-slate-400 mr-0.5">A</span>
            <button
              v-for="c in TEXT_COLORS"
              :key="c.key"
              type="button"
              :title="`Text: ${c.label}`"
              class="swatch-dot h-4 w-4 rounded-full border border-slate-300 dark:border-zinc-600 hover:scale-110 transition cursor-pointer"
              :data-swatch-text="c.key"
              @click="applyInlineDataAttr('data-text-color', c.key)"
            />
            <span class="mx-1 h-3.5 w-px bg-slate-200 dark:bg-zinc-700" />
            <span class="text-[9px] font-black uppercase text-slate-400 mr-0.5">H</span>
            <button
              v-for="h in HIGHLIGHT_COLORS"
              :key="h.key"
              type="button"
              :title="`Highlight: ${h.label}`"
              class="swatch-dot h-4 w-4 rounded-sm border border-slate-300 dark:border-zinc-600 hover:scale-110 transition cursor-pointer"
              :data-swatch-hl="h.key"
              @click="applyInlineDataAttr('data-highlight', h.key)"
            />
          </div>

          <!-- Alignment -->
          <div class="tb-group">
            <button type="button" class="tb-btn" :class="{ 'tb-active': activeFormat.align === 'left' }" title="Align Left" @click="applyAlignment('left')">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M3 12h12M3 18h16" /></svg>
            </button>
            <button type="button" class="tb-btn" :class="{ 'tb-active': activeFormat.align === 'center' }" title="Align Center" @click="applyAlignment('center')">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M6 12h12M4 18h16" /></svg>
            </button>
            <button type="button" class="tb-btn" :class="{ 'tb-active': activeFormat.align === 'right' }" title="Align Right" @click="applyAlignment('right')">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M9 12h12M5 18h16" /></svg>
            </button>
            <button type="button" class="tb-btn" :class="{ 'tb-active': activeFormat.align === 'justify' }" title="Justify" @click="applyAlignment('justify')">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M3 12h18M3 18h18" /></svg>
            </button>
          </div>

          <!-- Lists & Indent -->
          <div class="tb-group">
            <button type="button" class="tb-btn" :class="{ 'tb-active': activeFormat.ul }" title="Bullet List" @click="exec('insertUnorderedList')">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>
            </button>
            <button type="button" class="tb-btn" :class="{ 'tb-active': activeFormat.ol }" title="Numbered List" @click="exec('insertOrderedList')">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1" /></svg>
            </button>
            <button type="button" class="tb-btn" title="Interactive Checklist" @click="insertChecklist">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="6" height="6" rx="1" /><path d="m3 17 2 2 4-4M13 6h8M13 12h8M13 18h8" /></svg>
            </button>
            <button type="button" class="tb-btn" title="Outdent (Shift+Tab)" @click="applyIndent(-1)">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 6H11M21 12H11M21 18H11M7 8l-4 4 4 4" /></svg>
            </button>
            <button type="button" class="tb-btn" title="Indent (Tab)" @click="applyIndent(1)">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 6H11M21 12H11M21 18H11M3 8l4 4-4 4" /></svg>
            </button>
          </div>

          <!-- Rich Inserts (Table Grid, Callout, Link, Image, Code, Symbols, Find) -->
          <div class="tb-group">
            <!-- Visual 6x6 Table Grid Picker -->
            <div class="relative">
              <button type="button" class="tb-btn px-2 gap-1 text-[11px] font-bold" :class="{ 'tb-active': openMenu === 'tableGrid' }" title="Insert Table" @click="toggleMenu('tableGrid')">
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M3 15h18M9 3v18M15 3v18" /></svg>
                <span>Table</span>
              </button>
              <div v-if="openMenu === 'tableGrid'" class="studio-dropdown left-0 w-52 p-2.5 space-y-2">
                <div class="flex items-center justify-between text-[10px] font-extrabold uppercase text-slate-500">
                  <span>Insert Table</span>
                  <span class="font-mono text-blue-600 dark:text-blue-400">{{ tableGridHover.r || 3 }} × {{ tableGridHover.c || 3 }}</span>
                </div>
                <div class="grid grid-cols-6 gap-1" @mouseleave="tableGridHover = { r: 0, c: 0 }">
                  <template v-for="r in 6" :key="r">
                    <button
                      v-for="c in 6"
                      :key="`${r}-${c}`"
                      type="button"
                      class="h-5 rounded border transition cursor-pointer"
                      :class="r <= tableGridHover.r && c <= tableGridHover.c ? 'bg-blue-500 border-blue-600' : 'bg-slate-50 dark:bg-zinc-800 border-slate-300 dark:border-zinc-700'"
                      @mouseenter="tableGridHover = { r, c }"
                      @click="insertTableBySize(r, c)"
                    />
                  </template>
                </div>
              </div>
            </div>

            <!-- Callout Box Picker -->
            <div class="relative">
              <button type="button" class="tb-btn px-2 gap-1 text-[11px] font-bold" :class="{ 'tb-active': openMenu === 'callouts' }" title="Insert Callout Box" @click="toggleMenu('callouts')">
                <span>Callout</span>
              </button>
              <div v-if="openMenu === 'callouts'" class="studio-dropdown left-0 w-44 p-1 space-y-0.5">
                <button type="button" class="studio-menu-item text-blue-700 dark:text-blue-300" @click="insertCallout('info')"><span>Info Note</span></button>
                <button type="button" class="studio-menu-item text-amber-700 dark:text-amber-300" @click="insertCallout('warning')"><span>Warning Notice</span></button>
                <button type="button" class="studio-menu-item text-emerald-700 dark:text-emerald-300" @click="insertCallout('success')"><span>Success / Approved</span></button>
                <button type="button" class="studio-menu-item text-rose-700 dark:text-rose-300" @click="insertCallout('danger')"><span>Critical Alert</span></button>
              </div>
            </div>

            <!-- Symbols Toolbox -->
            <div class="relative">
              <button type="button" class="tb-btn px-2 text-[11px] font-bold" :class="{ 'tb-active': openMenu === 'symbols' }" title="Business & Engineering Symbols" @click="toggleMenu('symbols')">
                Ω
              </button>
              <div v-if="openMenu === 'symbols'" class="studio-dropdown right-0 sm:left-0 w-64 p-2.5 space-y-2">
                <p class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Business &amp; Engineering Symbols</p>
                <div class="grid grid-cols-7 gap-1">
                  <button
                    v-for="sym in BUSINESS_SYMBOLS"
                    :key="sym.char"
                    type="button"
                    :title="sym.name"
                    class="h-7 rounded-md bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs font-bold text-slate-800 dark:text-zinc-100 hover:bg-blue-50 hover:border-blue-400 hover:text-blue-700 dark:hover:bg-blue-950/60 cursor-pointer"
                    @click="insertSymbol(sym.char)"
                  >
                    {{ sym.char }}
                  </button>
                </div>
              </div>
            </div>

            <button type="button" class="tb-btn px-2 text-[11px] font-bold" title="Insert Link (Ctrl+K)" @click="openLinkPanel">Link</button>
            <button type="button" class="tb-btn px-2 text-[11px] font-bold" title="Insert Image" @click="activePanel = 'image'">Img</button>
            <button type="button" class="tb-btn px-2 text-[11px] font-bold" title="Insert Code Block" @click="activePanel = 'code'">Code</button>
            <button type="button" class="tb-btn px-2 text-[11px] font-bold" title="Find & Replace (Ctrl+F)" @click="activePanel = 'find'">Find</button>
          </div>
        </div>

        <!-- Contextual Table Manipulation Strip (Auto-Visible Inside Tables) -->
        <div
          v-if="activeFormat.inTable"
          class="flex flex-wrap items-center gap-1 pt-1.5 border-t border-slate-200 dark:border-zinc-800 text-[11px]"
        >
          <span class="text-[10px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400 mr-1">Table Tools:</span>
          <button type="button" class="tb-pill" @click="mutateTable('rowAbove')">+ Row ↑</button>
          <button type="button" class="tb-pill" @click="mutateTable('rowBelow')">+ Row ↓</button>
          <button type="button" class="tb-pill" @click="mutateTable('delRow')">- Row</button>
          <button type="button" class="tb-pill" @click="mutateTable('colLeft')">+ Col ←</button>
          <button type="button" class="tb-pill" @click="mutateTable('colRight')">+ Col →</button>
          <button type="button" class="tb-pill" @click="mutateTable('delCol')">- Col</button>
          <span class="mx-1 h-3.5 w-px bg-slate-300 dark:bg-zinc-700" />
          <span class="text-[10px] font-bold text-slate-500 mr-0.5">Cell Fill:</span>
          <button
            v-for="bg in CELL_BG_OPTIONS"
            :key="bg.key"
            type="button"
            :title="`Cell fill: ${bg.label}`"
            class="swatch-dot h-4 w-4 rounded border border-slate-300 dark:border-zinc-600 hover:scale-110 transition cursor-pointer"
            :data-swatch-cell="bg.key"
            @click="setTableCellBg(bg.key)"
          />
          <button type="button" class="ml-auto tb-pill text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50" @click="mutateTable('delTable')">Delete Table</button>
        </div>
      </div>

      <!-- Hidden File Input for Markdown / HTML / TXT Import -->
      <input ref="importInputRef" type="file" accept=".md,.markdown,.html,.htm,.txt" class="hidden" @change="handleImportFile" />

      <!-- 3. Main Split Workspace -->
      <div class="relative flex min-h-0 flex-1 overflow-hidden bg-slate-100/90 dark:bg-zinc-950">
        <!-- Document Canvas Column -->
        <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
          <!-- Mobile/Tablet Title Bar -->
          <div class="lg:hidden flex items-center gap-2 px-3 py-2 border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shrink-0">
            <input
              v-model="documentTitle"
              type="text"
              placeholder="Document title"
              class="flex-1 h-8 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500"
              @input="handleTitleInput"
            />
          </div>

          <!-- Paper / Fluid Scrollable Canvas -->
          <div class="flex-1 min-h-0 overflow-y-auto p-3 sm:p-6 md:p-8">
            <div
              class="mx-auto bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 shadow-sm transition-all duration-200 min-h-full"
              :class="[
                canvasMode === 'paper' ? 'max-w-[210mm] rounded-md p-6 sm:p-10 md:p-12' : 'max-w-none rounded-xl p-5 sm:p-8',
                `canvas-zoom-${canvasZoom}`,
              ]"
            >
              <div
                ref="editorRef"
                class="studio-editor min-h-[55vh] outline-none text-sm leading-7 text-slate-800 dark:text-zinc-200"
                contenteditable="true"
                spellcheck="true"
                @mouseup="saveSelection"
                @keyup="saveSelection"
                @input="handleEditorInput"
                @click="handleEditorClick"
                @keydown="handleEditorKeyDown"
              />
            </div>
          </div>
        </div>

        <!-- Right Enterprise Side Panel (Docs · Outline · Snapshots) -->
        <aside
          v-show="!isZenMode && (showSidebar || showMobileSidebar)"
          class="absolute md:relative right-0 top-0 bottom-0 z-30 w-76 shrink-0 flex flex-col border-l border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl md:shadow-none"
        >
          <!-- Sidebar Tabs -->
          <div class="flex items-center border-b border-slate-200 dark:border-zinc-800 px-2 pt-2 gap-1 bg-slate-50/70 dark:bg-zinc-950/60 shrink-0">
            <button
              type="button"
              class="flex-1 pb-2 text-[10px] font-black uppercase tracking-wider border-b-2 transition cursor-pointer"
              :class="sidebarTab === 'docs' ? 'border-blue-600 text-blue-600 dark:text-blue-400' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-zinc-200'"
              @click="sidebarTab = 'docs'"
            >
              Docs ({{ docs.length }})
            </button>
            <button
              type="button"
              class="flex-1 pb-2 text-[10px] font-black uppercase tracking-wider border-b-2 transition cursor-pointer"
              :class="sidebarTab === 'outline' ? 'border-blue-600 text-blue-600 dark:text-blue-400' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-zinc-200'"
              @click="sidebarTab = 'outline'"
            >
              Outline ({{ outlineHeadings.length }})
            </button>
            <button
              type="button"
              class="flex-1 pb-2 text-[10px] font-black uppercase tracking-wider border-b-2 transition cursor-pointer"
              :class="sidebarTab === 'history' ? 'border-blue-600 text-blue-600 dark:text-blue-400' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-zinc-200'"
              @click="sidebarTab = 'history'"
            >
              History ({{ activeSnapshots.length }})
            </button>
            <button
              type="button"
              class="md:hidden mb-1.5 h-6 w-6 rounded-md text-slate-400 hover:bg-slate-200 dark:hover:bg-zinc-800 cursor-pointer"
              @click="showMobileSidebar = false"
            >
              ✕
            </button>
          </div>

          <!-- TAB 1: Documents Directory -->
          <template v-if="sidebarTab === 'docs'">
            <div class="p-3 space-y-2 border-b border-slate-200 dark:border-zinc-800 shrink-0">
              <div class="flex items-center gap-1.5">
                <input
                  v-model="docSearch"
                  type="text"
                  placeholder="Search docs..."
                  class="flex-1 h-8 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  class="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-[10px] font-black uppercase tracking-wider text-white transition cursor-pointer"
                  @click="createNewDoc()"
                >
                  + New
                </button>
              </div>
              <div class="grid grid-cols-3 gap-1">
                <button type="button" class="side-action-btn" @click="exportDoc('md')">MD</button>
                <button type="button" class="side-action-btn" @click="exportDoc('html')">HTML</button>
                <button type="button" class="side-action-btn" @click="exportDoc('txt')">TXT</button>
              </div>
            </div>

            <div class="flex-1 overflow-y-auto p-2.5 space-y-2">
              <p v-if="filteredDocs.length === 0" class="py-10 text-center text-xs text-slate-400">
                No matching documents.
              </p>
              <div
                v-for="doc in filteredDocs"
                :key="doc.id"
                class="rounded-xl border transition overflow-hidden"
                :class="
                  doc.id === activeDocId
                    ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                    : 'border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-950/40 text-slate-800 dark:text-zinc-200 hover:border-slate-300 dark:hover:border-zinc-700'
                "
              >
                <button type="button" class="w-full text-left px-3 py-2.5 cursor-pointer" @click="selectDoc(doc.id)">
                  <div class="flex items-center justify-between gap-2">
                    <span class="truncate text-xs font-bold">{{ doc.title || 'Untitled' }}</span>
                    <span v-if="doc.pinned" class="text-[10px]" :class="doc.id === activeDocId ? 'text-amber-300' : 'text-amber-500'">★</span>
                  </div>
                  <p class="mt-0.5 truncate text-[10px]" :class="doc.id === activeDocId ? 'text-blue-100/90' : 'text-slate-500 dark:text-zinc-400'">
                    {{ stripHtmlToText(doc.content).slice(0, 56) || 'Empty document' }}
                  </p>
                  <p class="mt-1 font-mono text-[9px]" :class="doc.id === activeDocId ? 'text-blue-200' : 'text-slate-400'">
                    {{ formatTimestamp(doc.modified) }}
                  </p>
                </button>
                <div class="flex items-center justify-end gap-1 px-2.5 pb-2">
                  <template v-if="pendingDeleteDocId === doc.id">
                    <button type="button" class="rounded px-2 py-0.5 text-[9px] font-black uppercase bg-rose-600 text-white hover:bg-rose-500 cursor-pointer" @click.stop="confirmDeleteDoc(doc.id)">Confirm</button>
                    <button type="button" class="rounded px-2 py-0.5 text-[9px] font-black uppercase bg-slate-200 text-slate-800 cursor-pointer" @click.stop="pendingDeleteDocId = null">Cancel</button>
                  </template>
                  <template v-else>
                    <button
                      type="button"
                      class="rounded px-1.5 py-0.5 text-[9px] font-black uppercase cursor-pointer"
                      :class="doc.id === activeDocId ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-slate-200/70 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'"
                      @click.stop="togglePinDoc(doc.id)"
                    >
                      {{ doc.pinned ? 'Unpin' : 'Pin' }}
                    </button>
                    <button
                      type="button"
                      class="rounded px-1.5 py-0.5 text-[9px] font-black uppercase cursor-pointer"
                      :class="doc.id === activeDocId ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-slate-200/70 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'"
                      @click.stop="duplicateDoc(doc.id)"
                    >
                      Copy
                    </button>
                    <button
                      type="button"
                      class="rounded px-1.5 py-0.5 text-[9px] font-black uppercase cursor-pointer"
                      :class="doc.id === activeDocId ? 'bg-rose-500/35 text-white hover:bg-rose-500/60' : 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'"
                      @click.stop="pendingDeleteDocId = doc.id"
                    >
                      Del
                    </button>
                  </template>
                </div>
              </div>
            </div>
          </template>

          <!-- TAB 2: Live Document Outline (TOC) -->
          <div v-else-if="sidebarTab === 'outline'" class="flex-1 overflow-y-auto p-3 space-y-1">
            <p class="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2">Table of Contents</p>
            <div v-if="outlineHeadings.length === 0" class="py-10 text-center text-xs text-slate-400">
              Add Heading 1, 2, or 3 blocks to build an interactive document outline.
            </div>
            <button
              v-for="h in outlineHeadings"
              :key="h.index"
              type="button"
              class="w-full text-left rounded-lg px-2.5 py-1.5 text-xs hover:bg-slate-100 dark:hover:bg-zinc-800 transition truncate cursor-pointer"
              :class="
                h.level === 1
                  ? 'font-bold text-slate-900 dark:text-white'
                  : h.level === 2
                    ? 'pl-5 font-semibold text-slate-700 dark:text-zinc-300'
                    : 'pl-8 text-slate-500 dark:text-zinc-400'
              "
              @click="jumpToHeading(h.index)"
            >
              {{ h.text }}
            </button>
          </div>

          <!-- TAB 3: Version History Snapshots -->
          <div v-else class="flex-1 flex flex-col min-h-0">
            <div class="p-3 border-b border-slate-200 dark:border-zinc-800 space-y-2 shrink-0">
              <input
                v-model="snapshotNote"
                type="text"
                placeholder="Checkpoint label (optional)"
                class="w-full h-8 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500"
                @keydown.enter="createSnapshot"
              />
              <button
                type="button"
                class="w-full h-8 rounded-lg bg-blue-600 hover:bg-blue-700 text-[10px] font-black uppercase tracking-wider text-white transition cursor-pointer"
                @click="createSnapshot"
              >
                + Save Version Snapshot
              </button>
            </div>
            <div class="flex-1 overflow-y-auto p-3 space-y-2">
              <p v-if="activeSnapshots.length === 0" class="py-8 text-center text-xs text-slate-400">
                No snapshots yet for this document.
              </p>
              <div
                v-for="snap in activeSnapshots"
                :key="snap.id"
                class="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/50 p-2.5 space-y-1.5"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs font-bold text-slate-900 dark:text-white truncate">{{ snap.label }}</span>
                  <span class="font-mono text-[9px] text-slate-400 shrink-0">{{ formatTimestamp(snap.createdAt) }}</span>
                </div>
                <div class="flex items-center justify-end gap-1.5">
                  <button type="button" class="rounded bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 cursor-pointer" @click="restoreSnapshot(snap)">Restore</button>
                  <button type="button" class="rounded bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400 cursor-pointer" @click="deleteSnapshot(snap.id)">Remove</button>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <!-- 4. Dialog Panels (Scoped Find & Replace, Link, Image Upload/URL, Code Block) -->
      <div v-if="activePanel" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-xs">
        <div class="absolute inset-0" @click="closePanels" />

        <!-- Scoped Find & Replace -->
        <div v-if="activePanel === 'find'" class="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-2xl space-y-3">
          <div class="flex items-center justify-between">
            <h4 class="text-sm font-black text-slate-900 dark:text-white">Find &amp; Replace</h4>
            <span class="font-mono text-[11px] font-bold text-slate-500">
              {{ findForm.find ? (findMatchCount > 0 ? `${findMatchIndex >= 0 ? findMatchIndex + 1 : 0} / ${findMatchCount}` : '0 matches') : 'Ready' }}
            </span>
          </div>

          <div class="space-y-2">
            <input
              v-model="findForm.find"
              data-find-input
              type="text"
              placeholder="Find inside document..."
              class="panel-input"
              @keydown.enter.prevent="findStep(1)"
            />
            <input v-model="findForm.replace" type="text" placeholder="Replace with..." class="panel-input" />
            <div class="flex items-center gap-4 pt-0.5 text-xs font-semibold text-slate-600 dark:text-zinc-300">
              <label class="inline-flex items-center gap-1.5 cursor-pointer">
                <input v-model="findForm.matchCase" type="checkbox" class="accent-blue-600" />
                <span>Match case (Aa)</span>
              </label>
              <label class="inline-flex items-center gap-1.5 cursor-pointer">
                <input v-model="findForm.wholeWord" type="checkbox" class="accent-blue-600" />
                <span>Whole word</span>
              </label>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-1.5 pt-2">
            <button type="button" class="panel-btn-primary" @click="findStep(-1)">Prev</button>
            <button type="button" class="panel-btn-primary" @click="findStep(1)">Next</button>
            <button type="button" class="panel-btn-accent" @click="replaceCurrentMatch">Replace</button>
            <button type="button" class="panel-btn-success" @click="replaceAllMatches">Replace All</button>
            <button type="button" class="ml-auto panel-btn-ghost" @click="closePanels">Close</button>
          </div>
        </div>

        <!-- Link Panel -->
        <div v-if="activePanel === 'link'" class="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-2xl space-y-3">
          <h4 class="text-sm font-black text-slate-900 dark:text-white">Insert Hyperlink</h4>
          <input v-model="linkForm.text" type="text" placeholder="Display text (optional)" class="panel-input" />
          <input v-model="linkForm.url" type="url" placeholder="[https://example.com](https://example.com) or mailto:info@company.com" class="panel-input" @keydown.enter.prevent="insertLink" />
          <p v-if="panelError" class="text-xs font-bold text-rose-600">{{ panelError }}</p>
          <div class="flex justify-end gap-2 pt-1">
            <button type="button" class="panel-btn-ghost" @click="closePanels">Cancel</button>
            <button type="button" class="panel-btn-primary" @click="insertLink">Insert Link</button>
          </div>
        </div>

        <!-- Image Panel (Local Upload + URL) -->
        <div v-if="activePanel === 'image'" class="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-2xl space-y-3">
          <h4 class="text-sm font-black text-slate-900 dark:text-white">Insert Image</h4>
          <input v-model="imageForm.alt" type="text" placeholder="Alt description" class="panel-input" />
          <div class="rounded-xl border-2 border-dashed border-slate-300 dark:border-zinc-700 p-4 text-center space-y-2">
            <p class="text-xs text-slate-500 dark:text-zinc-400">Upload PNG, JPG, WebP, or GIF (max 1.5 MB)</p>
            <input ref="imageFileInputRef" type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden" @change="handleImageFileUpload" />
            <button type="button" class="panel-btn-accent" @click="imageFileInputRef?.click()">Choose Local Image</button>
          </div>
          <div class="flex items-center gap-2 text-[10px] font-bold uppercase text-slate-400">
            <span class="flex-1 h-px bg-slate-200 dark:bg-zinc-800" /><span>or external URL</span><span class="flex-1 h-px bg-slate-200 dark:bg-zinc-800" />
          </div>
          <input v-model="imageForm.url" type="url" placeholder="[https://example.com/diagram.png](https://example.com/diagram.png)" class="panel-input" @keydown.enter.prevent="insertImageFromUrl" />
          <p v-if="panelError" class="text-xs font-bold text-rose-600">{{ panelError }}</p>
          <div class="flex justify-end gap-2 pt-1">
            <button type="button" class="panel-btn-ghost" @click="closePanels">Cancel</button>
            <button type="button" class="panel-btn-primary" @click="insertImageFromUrl">Insert URL</button>
          </div>
        </div>

        <!-- Code Block Panel -->
        <div v-if="activePanel === 'code'" class="relative w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-2xl space-y-3">
          <h4 class="text-sm font-black text-slate-900 dark:text-white">Insert Code Block</h4>
          <select v-model="codeForm.language" class="panel-input cursor-pointer">
            <option value="javascript">JavaScript / TypeScript</option>
            <option value="html">HTML / Vue</option>
            <option value="css">CSS / Tailwind</option>
            <option value="json">JSON</option>
            <option value="sql">SQL</option>
            <option value="python">Python</option>
            <option value="bash">Bash / Shell</option>
            <option value="text">Plain Text</option>
          </select>
          <textarea v-model="codeForm.content" rows="9" placeholder="Paste code snippet here..." class="w-full rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 p-3 font-mono text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500" />
          <div class="flex justify-end gap-2">
            <button type="button" class="panel-btn-ghost" @click="closePanels">Cancel</button>
            <button type="button" class="panel-btn-primary" @click="insertCodeBlock">Insert Code</button>
          </div>
        </div>
      </div>

      <!-- 5. Enterprise Telemetry, Toast & Zoom Footer -->
      <footer class="h-8 px-3 sm:px-4 bg-slate-900 dark:bg-zinc-950 border-t border-slate-800 shrink-0 flex items-center justify-between gap-3 text-[10px] font-bold text-slate-400">
        <div class="flex items-center gap-3 tabular-nums overflow-x-auto whitespace-nowrap">
          <span>Words: <strong class="text-white font-mono">{{ wordCount }}</strong></span>
          <span v-if="selectedWordCount > 0" class="text-cyan-400">Selected: <strong class="font-mono">{{ selectedWordCount }}</strong></span>
          <span class="hidden sm:inline">Chars: <strong class="text-white font-mono">{{ charCount }}</strong></span>
          <span class="hidden md:inline">Lines: <strong class="text-white font-mono">{{ lineCount }}</strong></span>
          <span class="hidden lg:inline">Blocks: <strong class="text-white font-mono">{{ paraCount }}</strong></span>
          <span class="hidden sm:inline text-slate-500">•</span>
          <span class="hidden sm:inline text-slate-300">{{ readingTimeLabel }}</span>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <span
            v-if="toastMsg"
            class="hidden md:inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold"
            :class="
              toastMsg.tone === 'success'
                ? 'bg-emerald-500/20 text-emerald-300'
                : toastMsg.tone === 'warning'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-sky-500/20 text-sky-300'
            "
          >
            {{ toastMsg.text }}
          </span>

          <!-- Canvas Mode & Zoom Controls -->
          <button
            type="button"
            class="hidden sm:inline-flex rounded px-1.5 py-0.5 text-[10px] font-bold bg-white/8 text-slate-300 hover:bg-white/15 cursor-pointer"
            @click="canvasMode = canvasMode === 'paper' ? 'fluid' : 'paper'"
          >
            {{ canvasMode === 'paper' ? 'A4' : 'Wide' }}
          </button>

          <div class="inline-flex items-center gap-0.5">
            <button
              v-for="z in (['85', '100', '115', '125'] as ZoomLevel[])"
              :key="z"
              type="button"
              class="rounded px-1.5 py-0.5 text-[10px] font-mono font-bold transition cursor-pointer"
              :class="canvasZoom === z ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-white/10 hover:text-white'"
              @click="canvasZoom = z"
            >
              {{ z }}%
            </button>
          </div>
        </div>
      </footer>
    </div>
  </div>
</template>

<style scoped>
/* Reusable Component Utilities */
.tb-group {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 0.5rem;
  border: 1px solid var(--color-slate-200, #e2e8f0);
  background: #ffffff;
}
.dark .tb-group {
  border-color: var(--color-zinc-800, #27272a);
  background: var(--color-zinc-950, #09090b);
}
.tb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.65rem;
  height: 1.65rem;
  padding: 0 0.35rem;
  border-radius: 0.375rem;
  font-size: 0.75rem;
  color: var(--color-slate-700, #334155);
  cursor: pointer;
  transition: background-color 0.15s, color 0.15s;
}
.tb-btn:hover {
  background: var(--color-slate-100, #f1f5f9);
  color: var(--color-slate-950, #020617);
}
.dark .tb-btn {
  color: var(--color-zinc-300, #d4d4d8);
}
.dark .tb-btn:hover {
  background: var(--color-zinc-800, #27272a);
  color: #ffffff;
}
.tb-active {
  background: var(--color-blue-600, #2563eb) !important;
  color: #ffffff !important;
}
.tb-select {
  height: 1.65rem;
  border-radius: 0.375rem;
  border: 1px solid var(--color-slate-200, #e2e8f0);
  background: var(--color-slate-50, #f8fafc);
  padding: 0 0.4rem;
  font-size: 11px;
  font-weight: 700;
  color: var(--color-slate-700, #334155);
  outline: none;
  cursor: pointer;
}
.dark .tb-select {
  border-color: var(--color-zinc-700, #3f3f46);
  background: var(--color-zinc-900, #18181b);
  color: var(--color-zinc-200, #e4e4e7);
}
.tb-pill {
  padding: 0.15rem 0.5rem;
  border-radius: 0.375rem;
  font-size: 10px;
  font-weight: 800;
  background: #ffffff;
  border: 1px solid var(--color-slate-200, #e2e8f0);
  color: var(--color-slate-700, #334155);
  cursor: pointer;
}
.tb-pill:hover {
  background: var(--color-slate-100, #f1f5f9);
}
.dark .tb-pill {
  background: var(--color-zinc-950, #09090b);
  border-color: var(--color-zinc-700, #3f3f46);
  color: var(--color-zinc-200, #e4e4e7);
}
.studio-dropdown {
  position: absolute;
  top: 100%;
  margin-top: 0.35rem;
  border-radius: 0.75rem;
  border: 1px solid var(--color-slate-200, #e2e8f0);
  background: #ffffff;
  padding: 0.35rem;
  box-shadow: 0 20px 30px -10px rgba(15, 23, 42, 0.25);
  z-index: 60;
}
.dark .studio-dropdown {
  border-color: var(--color-zinc-700, #3f3f46);
  background: var(--color-zinc-900, #18181b);
}
.studio-menu-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.4rem 0.6rem;
  border-radius: 0.5rem;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-slate-700, #334155);
  text-align: left;
  cursor: pointer;
}
.studio-menu-item:hover {
  background: var(--color-slate-100, #f1f5f9);
  color: var(--color-slate-950, #020617);
}
.dark .studio-menu-item {
  color: var(--color-zinc-200, #e4e4e7);
}
.dark .studio-menu-item:hover {
  background: var(--color-zinc-800, #27272a);
  color: #ffffff;
}
.studio-menu-item kbd {
  font-family: monospace;
  font-size: 9px;
  font-weight: 700;
  padding: 1px 4px;
  border-radius: 3px;
  background: var(--color-slate-100, #f1f5f9);
  color: var(--color-slate-500, #64748b);
}
.dark .studio-menu-item kbd {
  background: var(--color-zinc-800, #27272a);
  color: var(--color-zinc-400, #a1a1aa);
}
.studio-menu-sep {
  height: 1px;
  margin: 0.25rem 0;
  background: var(--color-slate-100, #f1f5f9);
}
.dark .studio-menu-sep {
  background: var(--color-zinc-800, #27272a);
}
.side-action-btn {
  border-radius: 0.5rem;
  border: 1px solid var(--color-slate-200, #e2e8f0);
  background: var(--color-slate-50, #f8fafc);
  padding: 0.3rem 0.4rem;
  font-size: 10px;
  font-weight: 800;
  color: var(--color-slate-700, #334155);
  cursor: pointer;
}
.side-action-btn:hover {
  background: var(--color-slate-100, #f1f5f9);
}
.dark .side-action-btn {
  border-color: var(--color-zinc-700, #3f3f46);
  background: var(--color-zinc-950, #09090b);
  color: var(--color-zinc-300, #d4d4d8);
}
.panel-input {
  width: 100%;
  height: 2.25rem;
  border-radius: 0.75rem;
  border: 1px solid var(--color-slate-200, #e2e8f0);
  background: var(--color-slate-50, #f8fafc);
  padding: 0 0.75rem;
  font-size: 0.75rem;
  color: var(--color-slate-900, #0f172a);
  outline: none;
}
.panel-input:focus {
  border-color: var(--color-blue-500, #3b82f6);
  background: #ffffff;
}
.dark .panel-input {
  border-color: var(--color-zinc-700, #3f3f46);
  background: var(--color-zinc-950, #09090b);
  color: #ffffff;
}
.panel-btn-primary,
.panel-btn-accent,
.panel-btn-success,
.panel-btn-ghost {
  padding: 0.45rem 0.85rem;
  border-radius: 0.6rem;
  font-size: 10px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  cursor: pointer;
}
.panel-btn-primary { background: #0f172a; color: #ffffff; }
.dark .panel-btn-primary { background: #2563eb; }
.panel-btn-accent { background: #2563eb; color: #ffffff; }
.panel-btn-success { background: #059669; color: #ffffff; }
.panel-btn-ghost { border: 1px solid #cbd5e1; color: #475569; }
.dark .panel-btn-ghost { border-color: #3f3f46; color: #d4d4d8; }

/* Zoom Presets */
.canvas-zoom-85 { zoom: 0.85; }
.canvas-zoom-100 { zoom: 1; }
.canvas-zoom-115 { zoom: 1.15; }
.canvas-zoom-125 { zoom: 1.25; }

/* CSP-Safe Swatch Previews */
.swatch-dot[data-swatch-text='default'] { background: linear-gradient(135deg, #ffffff 45%, #ef4444 45%, #ef4444 55%, #ffffff 55%); }
.swatch-dot[data-swatch-text='slate'] { background: #0f172a; }
.swatch-dot[data-swatch-text='muted'] { background: #64748b; }
.swatch-dot[data-swatch-text='blue'] { background: #1d4ed8; }
.swatch-dot[data-swatch-text='indigo'] { background: #4338ca; }
.swatch-dot[data-swatch-text='emerald'] { background: #059669; }
.swatch-dot[data-swatch-text='amber'] { background: #d97706; }
.swatch-dot[data-swatch-text='rose'] { background: #e11d48; }
.swatch-dot[data-swatch-text='purple'] { background: #7c3aed; }

.swatch-dot[data-swatch-hl='none'],
.swatch-dot[data-swatch-cell='none'] { background: linear-gradient(135deg, #ffffff 45%, #94a3b8 45%, #94a3b8 55%, #ffffff 55%); }
.swatch-dot[data-swatch-hl='yellow'] { background: #fef08a; }
.swatch-dot[data-swatch-hl='emerald'],
.swatch-dot[data-swatch-cell='emerald'] { background: #bbf7d0; }
.swatch-dot[data-swatch-hl='sky'],
.swatch-dot[data-swatch-cell='blue'] { background: #bae6fd; }
.swatch-dot[data-swatch-hl='amber'],
.swatch-dot[data-swatch-cell='amber'] { background: #fde68a; }
.swatch-dot[data-swatch-hl='pink'],
.swatch-dot[data-swatch-cell='rose'] { background: #fbcfe8; }
.swatch-dot[data-swatch-cell='slate'] { background: #e2e8f0; }

/* Editor Document Typography & CSP-Safe Data Rules */
.studio-editor :deep(h1) { font-size: 1.75rem; font-weight: 800; line-height: 1.25; margin: 0 0 0.75rem; color: #0f172a; }
.studio-editor :deep(h2) { font-size: 1.3rem; font-weight: 800; line-height: 1.3; margin: 1.25rem 0 0.5rem; color: #0f172a; }
.studio-editor :deep(h3) { font-size: 1.05rem; font-weight: 700; line-height: 1.35; margin: 1rem 0 0.4rem; color: #1e293b; }
.dark .studio-editor :deep(h1),
.dark .studio-editor :deep(h2),
.dark .studio-editor :deep(h3) { color: #f8fafc; }

.studio-editor :deep(p) { margin: 0 0 0.65rem; }
.studio-editor :deep(hr) { border: 0; border-top: 1px solid #cbd5e1; margin: 1.25rem 0; }
.dark .studio-editor :deep(hr) { border-top-color: #3f3f46; }
.studio-editor :deep(a) { color: #2563eb; text-decoration: underline; }
.dark .studio-editor :deep(a) { color: #60a5fa; }
.studio-editor :deep(ul) { list-style-type: disc; padding-left: 1.5rem; margin: 0.5rem 0; }
.studio-editor :deep(ol) { list-style-type: decimal; padding-left: 1.5rem; margin: 0.5rem 0; }
.studio-editor :deep(blockquote) { border-left: 4px solid #2563eb; padding: 0.25rem 0 0.25rem 1rem; margin: 0.85rem 0; font-style: italic; color: #475569; }
.dark .studio-editor :deep(blockquote) { color: #a1a1aa; }
.studio-editor :deep(code) { border-radius: 4px; background: #f1f5f9; padding: 1px 5px; font-family: ui-monospace, monospace; font-size: 0.85em; color: #be123c; }
.dark .studio-editor :deep(code) { background: #27272a; color: #fb7185; }
.studio-editor :deep(pre) { margin: 0.9rem 0; overflow-x: auto; border-radius: 0.75rem; background: #0f172a; padding: 1rem; font-family: ui-monospace, monospace; font-size: 12.5px; line-height: 1.55; color: #f1f5f9; }
.studio-editor :deep(pre code) { background: transparent; padding: 0; color: inherit; }
.studio-editor :deep(img) { max-width: 100%; height: auto; border-radius: 0.5rem; margin: 0.75rem 0; border: 1px solid #e2e8f0; }
.dark .studio-editor :deep(img) { border-color: #3f3f46; }

/* Interactive Checklists */
.studio-editor :deep(ul[data-task-list='true']) { list-style: none; padding-left: 0.25rem; }
.studio-editor :deep(ul[data-task-list='true'] li label) { display: inline-flex; align-items: flex-start; gap: 0.5rem; cursor: pointer; }
.studio-editor :deep(ul[data-task-list='true'] input[type='checkbox']) { margin-top: 0.35rem; accent-color: #2563eb; cursor: pointer; }

/* Callout Boxes */
.studio-editor :deep([data-callout]) { border-radius: 0.65rem; padding: 0.75rem 1rem; margin: 0.85rem 0; border-left: 4px solid #2563eb; background: #eff6ff; color: #1e3a8a; }
.studio-editor :deep([data-callout='warning']) { border-left-color: #f59e0b; background: #fffbeb; color: #78350f; }
.studio-editor :deep([data-callout='success']) { border-left-color: #10b981; background: #ecfdf5; color: #065f46; }
.studio-editor :deep([data-callout='danger']) { border-left-color: #e11d48; background: #fff1f2; color: #881337; }
.dark .studio-editor :deep([data-callout]) { background: rgba(37, 99, 235, 0.16); color: #dbeafe; }
.dark .studio-editor :deep([data-callout='warning']) { background: rgba(245, 158, 11, 0.16); color: #fef3c7; }
.dark .studio-editor :deep([data-callout='success']) { background: rgba(16, 185, 129, 0.16); color: #d1fae5; }
.dark .studio-editor :deep([data-callout='danger']) { background: rgba(225, 29, 72, 0.16); color: #ffe4e6; }
.studio-editor :deep([data-callout] p:last-child) { margin-bottom: 0; }

/* Tables */
.studio-editor :deep(table) { width: 100%; border-collapse: collapse; margin: 0.9rem 0; font-size: 13px; }
.studio-editor :deep(th),
.studio-editor :deep(td) { border: 1px solid #cbd5e1; padding: 6px 10px; vertical-align: top; }
.studio-editor :deep(th) { background: #eff6ff; color: #1e3a8a; font-weight: 700; text-align: left; }
.dark .studio-editor :deep(th),
.dark .studio-editor :deep(td) { border-color: #3f3f46; }
.dark .studio-editor :deep(th) { background: rgba(30, 58, 138, 0.35); color: #bfdbfe; }
.studio-editor :deep([data-cell-bg='slate']) { background: #f1f5f9; }
.studio-editor :deep([data-cell-bg='blue']) { background: #eff6ff; }
.studio-editor :deep([data-cell-bg='emerald']) { background: #ecfdf5; }
.studio-editor :deep([data-cell-bg='amber']) { background: #fffbeb; }
.studio-editor :deep([data-cell-bg='rose']) { background: #fff1f2; }
.dark .studio-editor :deep([data-cell-bg='slate']) { background: #27272a; }
.dark .studio-editor :deep([data-cell-bg='blue']) { background: rgba(30, 58, 138, 0.32); }
.dark .studio-editor :deep([data-cell-bg='emerald']) { background: rgba(6, 78, 59, 0.32); }
.dark .studio-editor :deep([data-cell-bg='amber']) { background: rgba(120, 53, 15, 0.32); }
.dark .studio-editor :deep([data-cell-bg='rose']) { background: rgba(136, 19, 55, 0.32); }

/* Alignment & Indentation */
.studio-editor :deep([data-align='left']) { text-align: left; }
.studio-editor :deep([data-align='center']) { text-align: center; }
.studio-editor :deep([data-align='right']) { text-align: right; }
.studio-editor :deep([data-align='justify']) { text-align: justify; }
.studio-editor :deep([data-indent='1']) { padding-left: 2rem; }
.studio-editor :deep([data-indent='2']) { padding-left: 4rem; }
.studio-editor :deep([data-indent='3']) { padding-left: 6rem; }
.studio-editor :deep([data-indent='4']) { padding-left: 8rem; }

/* Font Families & Sizes */
.studio-editor :deep([data-font-family='inter']) { font-family: 'Segoe UI', system-ui, sans-serif; }
.studio-editor :deep([data-font-family='arial']) { font-family: Arial, Helvetica, sans-serif; }
.studio-editor :deep([data-font-family='georgia']) { font-family: Georgia, serif; }
.studio-editor :deep([data-font-family='times']) { font-family: 'Times New Roman', Times, serif; }
.studio-editor :deep([data-font-family='mono']) { font-family: Consolas, ui-monospace, monospace; }

.studio-editor :deep([data-font-size='xs']) { font-size: 11px; }
.studio-editor :deep([data-font-size='sm']) { font-size: 13px; }
.studio-editor :deep([data-font-size='base']) { font-size: 14px; }
.studio-editor :deep([data-font-size='lg']) { font-size: 16px; }
.studio-editor :deep([data-font-size='xl']) { font-size: 20px; }
.studio-editor :deep([data-font-size='2xl']) { font-size: 26px; }

/* Text Colors & Highlights */
.studio-editor :deep([data-text-color='slate']) { color: #0f172a; }
.studio-editor :deep([data-text-color='muted']) { color: #64748b; }
.studio-editor :deep([data-text-color='blue']) { color: #1d4ed8; }
.studio-editor :deep([data-text-color='indigo']) { color: #4338ca; }
.studio-editor :deep([data-text-color='emerald']) { color: #059669; }
.studio-editor :deep([data-text-color='amber']) { color: #b45309; }
.studio-editor :deep([data-text-color='rose']) { color: #be123c; }
.studio-editor :deep([data-text-color='purple']) { color: #7c3aed; }
.dark .studio-editor :deep([data-text-color='slate']) { color: #f8fafc; }
.dark .studio-editor :deep([data-text-color='blue']) { color: #60a5fa; }
.dark .studio-editor :deep([data-text-color='indigo']) { color: #818cf8; }
.dark .studio-editor :deep([data-text-color='emerald']) { color: #34d399; }
.dark .studio-editor :deep([data-text-color='amber']) { color: #fbbf24; }
.dark .studio-editor :deep([data-text-color='rose']) { color: #fb7185; }
.dark .studio-editor :deep([data-text-color='purple']) { color: #a78bfa; }

.studio-editor :deep([data-highlight='yellow']) { background: #fef08a; border-radius: 3px; padding: 0 2px; }
.studio-editor :deep([data-highlight='emerald']) { background: #bbf7d0; border-radius: 3px; padding: 0 2px; }
.studio-editor :deep([data-highlight='sky']) { background: #bae6fd; border-radius: 3px; padding: 0 2px; }
.studio-editor :deep([data-highlight='amber']) { background: #fde68a; border-radius: 3px; padding: 0 2px; }
.studio-editor :deep([data-highlight='pink']) { background: #fbcfe8; border-radius: 3px; padding: 0 2px; }
.dark .studio-editor :deep([data-highlight='yellow']) { background: rgba(234, 179, 8, 0.32); }
.dark .studio-editor :deep([data-highlight='emerald']) { background: rgba(16, 185, 129, 0.32); }
.dark .studio-editor :deep([data-highlight='sky']) { background: rgba(14, 165, 233, 0.32); }
.dark .studio-editor :deep([data-highlight='amber']) { background: rgba(245, 158, 11, 0.32); }
.dark .studio-editor :deep([data-highlight='pink']) { background: rgba(236, 72, 153, 0.32); }
</style>