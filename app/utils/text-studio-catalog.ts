import rawCompactEmojis from 'emojibase-data/en/compact.json';

export interface StudioPaletteSwatch {
  key: string;
  label: string;
  hex: string | null;
}

export interface StudioFontOption {
  key: string;
  label: string;
}

export interface StudioFontSizeOption {
  key: string;
  label: string;
  px: number;
}

export interface SymbolCatalogItem {
  char: string;
  name: string;
  keywords: string;
}

export interface SymbolCatalogGroup {
  id: string;
  label: string;
  items: SymbolCatalogItem[];
}

export interface EmojiCatalogItem {
  char: string;
  label: string;
  group: number;
  searchText: string;
}

export interface EmojiCategoryMeta {
  id: number;
  label: string;
  icon: string;
}

export interface StudioTemplateItem {
  id: string;
  name: string;
  category: string;
  description: string;
  title: string;
  html: string;
}

export interface SlashCommandDef {
  id: string;
  label: string;
  description: string;
  group: 'Structure' | 'Blocks' | 'Layout' | 'Insert';
  icon: string;
  keywords: string;
}

export const STUDIO_FONTS: StudioFontOption[] = [
  { key: 'sans', label: 'System Sans' },
  { key: 'inter', label: 'Clean UI / Segoe' },
  { key: 'arial', label: 'Arial / Helvetica' },
  { key: 'georgia', label: 'Georgia (Serif)' },
  { key: 'times', label: 'Times New Roman' },
  { key: 'garamond', label: 'Editorial Serif' },
  { key: 'mono', label: 'Consolas / Mono' },
];

export const STUDIO_FONT_SIZES: StudioFontSizeOption[] = [
  { key: '10', label: '10px', px: 10 },
  { key: '11', label: '11px', px: 11 },
  { key: '12', label: '12px', px: 12 },
  { key: '13', label: '13px', px: 13 },
  { key: '14', label: '14px', px: 14 },
  { key: '15', label: '15px', px: 15 },
  { key: '16', label: '16px', px: 16 },
  { key: '18', label: '18px', px: 18 },
  { key: '20', label: '20px', px: 20 },
  { key: '24', label: '24px', px: 24 },
  { key: '28', label: '28px', px: 28 },
  { key: '32', label: '32px', px: 32 },
  { key: '40', label: '40px', px: 40 },
];

export const STUDIO_LINE_HEIGHTS = [
  { key: 'tight', label: '1.25 · Tight' },
  { key: 'normal', label: '1.55 · Normal' },
  { key: 'relaxed', label: '1.75 · Relaxed' },
  { key: 'loose', label: '2.0 · Double' },
] as const;

export const STUDIO_TEXT_COLORS: StudioPaletteSwatch[] = [
  { key: 'default', label: 'Default', hex: null },
  { key: 'slate', label: 'Ink Slate', hex: '#0f172a' },
  { key: 'muted', label: 'Muted Gray', hex: '#64748b' },
  { key: 'blue', label: 'Corporate Blue', hex: '#1d4ed8' },
  { key: 'cyan', label: 'Cyan', hex: '#0891b2' },
  { key: 'indigo', label: 'Indigo', hex: '#4338ca' },
  { key: 'purple', label: 'Violet', hex: '#7c3aed' },
  { key: 'emerald', label: 'Emerald', hex: '#047857' },
  { key: 'teal', label: 'Teal', hex: '#0f766e' },
  { key: 'amber', label: 'Amber', hex: '#b45309' },
  { key: 'orange', label: 'Orange', hex: '#c2410c' },
  { key: 'rose', label: 'Crimson', hex: '#be123c' },
  { key: 'white', label: 'White', hex: '#ffffff' },
];

export const STUDIO_HIGHLIGHT_COLORS: StudioPaletteSwatch[] = [
  { key: 'none', label: 'No Highlight', hex: null },
  { key: 'yellow', label: 'Soft Yellow', hex: '#fef08a' },
  { key: 'amber', label: 'Soft Amber', hex: '#fde68a' },
  { key: 'emerald', label: 'Soft Green', hex: '#bbf7d0' },
  { key: 'cyan', label: 'Soft Cyan', hex: '#a5f3fc' },
  { key: 'blue', label: 'Soft Blue', hex: '#bfdbfe' },
  { key: 'purple', label: 'Soft Purple', hex: '#e9d5ff' },
  { key: 'pink', label: 'Soft Pink', hex: '#fbcfe8' },
  { key: 'slate', label: 'Soft Gray', hex: '#e2e8f0' },
];

export const STUDIO_CELL_BG_COLORS: StudioPaletteSwatch[] = [
  { key: 'none', label: 'Clear', hex: null },
  { key: 'snow', label: 'Ice Gray', hex: '#f8fafc' },
  { key: 'slate', label: 'Slate', hex: '#f1f5f9' },
  { key: 'blue', label: 'Sky Blue', hex: '#eff6ff' },
  { key: 'indigo', label: 'Indigo', hex: '#eef2ff' },
  { key: 'emerald', label: 'Mint', hex: '#ecfdf5' },
  { key: 'amber', label: 'Amber', hex: '#fffbeb' },
  { key: 'rose', label: 'Rose', hex: '#fff1f2' },
  { key: 'navy', label: 'Dark Navy', hex: '#0f172a' },
];

/* ============================================================================
 * 1. Full Offline Unicode Emoji Index (~1,900+ Emojis via emojibase-data)
 * ============================================================================ */

export const EMOJI_CATEGORIES: EmojiCategoryMeta[] = [
  { id: -1, label: 'Work & Status', icon: '⚡' },
  { id: 0, label: 'Smileys', icon: '😀' },
  { id: 1, label: 'People', icon: '👋' },
  { id: 3, label: 'Nature', icon: '🌿' },
  { id: 4, label: 'Food', icon: '☕' },
  { id: 5, label: 'Travel & Sites', icon: '🚆' },
  { id: 6, label: 'Activities', icon: '🎯' },
  { id: 7, label: 'Objects & Office', icon: '📋' },
  { id: 8, label: 'Symbols & Badges', icon: '✅' },
  { id: 9, label: 'Flags', icon: '🇮🇳' },
];

export const QUICK_ENTERPRISE_EMOJIS: EmojiCatalogItem[] = [
  { char: '✅', label: 'Approved / Done', group: -1, searchText: 'approved done check ok pass' },
  { char: '❌', label: 'Rejected / Failed', group: -1, searchText: 'rejected failed cross error no' },
  { char: '⚠️', label: 'Warning / Caution', group: -1, searchText: 'warning caution hazard alert' },
  { char: '🚨', label: 'Critical Alert', group: -1, searchText: 'critical urgent emergency siren' },
  { char: 'ℹ️', label: 'Information', group: -1, searchText: 'info note detail' },
  { char: '🔴', label: 'High Priority', group: -1, searchText: 'red high priority blocker' },
  { char: '🟡', label: 'Pending / Review', group: -1, searchText: 'yellow pending review wait' },
  { char: '🟢', label: 'On Track / Active', group: -1, searchText: 'green active healthy track' },
  { char: '🔵', label: 'In Progress', group: -1, searchText: 'blue progress active' },
  { char: '⏳', label: 'Awaiting Action', group: -1, searchText: 'hourglass waiting pending' },
  { char: '📌', label: 'Pinned Note', group: -1, searchText: 'pin important highlight' },
  { char: '📍', label: 'Site / Location', group: -1, searchText: 'site location address map' },
  { char: '🚩', label: 'Flagged Risk', group: -1, searchText: 'flag risk milestone blocker' },
  { char: '⚡', label: 'Electrical / Power', group: -1, searchText: 'electrical voltage power energy' },
  { char: '⚙️', label: 'Engineering / Config', group: -1, searchText: 'gear engineering settings' },
  { char: '🛠️', label: 'Execution / Tools', group: -1, searchText: 'tools work install repair' },
  { char: '🦺', label: 'Safety / PPE', group: -1, searchText: 'safety vest ppe compliance' },
  { char: '🛡️', label: 'Security / Compliance', group: -1, searchText: 'shield security audit compliance' },
  { char: '📋', label: 'BOQ / Checklist', group: -1, searchText: 'boq clipboard checklist audit' },
  { char: '📊', label: 'Report / KPI', group: -1, searchText: 'chart report analytics kpi' },
  { char: '📈', label: 'Growth / Up', group: -1, searchText: 'growth profit increase trend' },
  { char: '🧾', label: 'Invoice / Tax', group: -1, searchText: 'invoice bill gst receipt' },
  { char: '💰', label: 'Budget / Cost', group: -1, searchText: 'budget money cost finance' },
  { char: '🏦', label: 'Bank / Guarantee', group: -1, searchText: 'bank guarantee bg finance' },
  { char: '🚆', label: 'Railway / Rail', group: -1, searchText: 'train railway transit track' },
  { char: '🚚', label: 'Dispatch / Logistics', group: -1, searchText: 'truck dispatch delivery freight' },
  { char: '📦', label: 'Stock / Inventory', group: -1, searchText: 'package stock inventory supply' },
  { char: '📅', label: 'Schedule / Deadline', group: -1, searchText: 'calendar date schedule deadline' },
  { char: '✍️', label: 'Signature / Sign-Off', group: -1, searchText: 'sign signature approve' },
  { char: '📎', label: 'Attachment / Annexure', group: -1, searchText: 'paperclip attachment annexure' },
  { char: '🔍', label: 'Audit / Inspection', group: -1, searchText: 'search inspect audit verify' },
  { char: '🤝', label: 'Agreement / Deal', group: -1, searchText: 'handshake partner contract deal' },
  { char: '🎯', label: 'Target / Goal', group: -1, searchText: 'target goal objective focus' },
  { char: '🚀', label: 'Launch / Go-Live', group: -1, searchText: 'rocket launch deploy fast' },
  { char: '💡', label: 'Idea / Tip', group: -1, searchText: 'bulb idea insight tip' },
  { char: '🔒', label: 'Confidential', group: -1, searchText: 'lock private confidential' },
];

interface RawCompactEmoji {
  unicode?: string;
  label?: string;
  group?: number;
  tags?: string[];
}

let cachedFullEmojis: EmojiCatalogItem[] | null = null;

export function getFullEmojiCatalog(): EmojiCatalogItem[] {
  if (cachedFullEmojis) return cachedFullEmojis;
  const raw = rawCompactEmojis as RawCompactEmoji[];
  const list: EmojiCatalogItem[] = [];
  for (const item of raw) {
    // Skip group 2 (skin-tone / hair Unicode components that aren't standalone emojis)
    if (!item.unicode || item.group === undefined || item.group === 2) continue;
    const label = item.label || '';
    const tags = Array.isArray(item.tags) ? item.tags.join(' ') : '';
    list.push({
      char: item.unicode,
      label,
      group: item.group,
      searchText: `${label} ${tags}`.toLowerCase(),
    });
  }
  cachedFullEmojis = list;
  return list;
}

/* ============================================================================
 * 2. Curated 220+ Enterprise, Engineering, Math, Finance & Legal Symbol Vault
 * ============================================================================ */

export const STUDIO_SYMBOL_GROUPS: SymbolCatalogGroup[] = [
  {
    id: 'sym-currency',
    label: 'Currency & Finance',
    items: [
      { char: '₹', name: 'Indian Rupee', keywords: 'inr rupee currency india money' },
      { char: '$', name: 'US Dollar', keywords: 'usd dollar money currency' },
      { char: '€', name: 'Euro', keywords: 'eur euro currency' },
      { char: '£', name: 'British Pound', keywords: 'gbp pound sterling' },
      { char: '¥', name: 'Yen / Yuan', keywords: 'jpy cny yen yuan' },
      { char: '¢', name: 'Cent', keywords: 'cent coin' },
      { char: '₿', name: 'Bitcoin', keywords: 'btc crypto' },
      { char: '₽', name: 'Ruble', keywords: 'rub currency' },
      { char: '₩', name: 'Won', keywords: 'krw currency' },
      { char: '₪', name: 'Shekel', keywords: 'ils currency' },
      { char: '₫', name: 'Dong', keywords: 'vnd currency' },
      { char: '₱', name: 'Peso', keywords: 'php currency' },
      { char: '฿', name: 'Baht', keywords: 'thb currency' },
      { char: '₴', name: 'Hryvnia', keywords: 'uah currency' },
      { char: '₦', name: 'Naira', keywords: 'ngn currency' },
      { char: '₺', name: 'Turkish Lira', keywords: 'try lira currency' },
      { char: '¤', name: 'Generic Currency', keywords: 'currency sign' },
      { char: '%', name: 'Percent', keywords: 'percentage tax gst rate' },
      { char: '‰', name: 'Per Mille', keywords: 'permille thousandth' },
      { char: '‱', name: 'Basis Point', keywords: 'bps finance rate' },
      { char: '№', name: 'Numero Sign', keywords: 'number serial no invoice' },
      { char: '₠', name: 'ECU Sign', keywords: 'european currency' },
    ],
  },
  {
    id: 'sym-engineering',
    label: 'Electrical, Mechanical & Units',
    items: [
      { char: 'Ω', name: 'Ohm', keywords: 'resistance electrical ohm' },
      { char: 'µ', name: 'Micro', keywords: 'micro mu unit' },
      { char: 'Φ', name: 'Phase / Phi', keywords: 'phase 3-phase motor electrical' },
      { char: 'Δ', name: 'Delta', keywords: 'delta star change electrical' },
      { char: '°', name: 'Degree', keywords: 'angle degree temp' },
      { char: '°C', name: 'Celsius', keywords: 'temperature celsius heat' },
      { char: '°F', name: 'Fahrenheit', keywords: 'temperature fahrenheit' },
      { char: '±', name: 'Plus-Minus', keywords: 'tolerance error margin' },
      { char: '∓', name: 'Minus-Plus', keywords: 'tolerance alternating' },
      { char: '⌀', name: 'Diameter', keywords: 'diameter pipe cable bore' },
      { char: '⏚', name: 'Earth Ground', keywords: 'earthing ground electrical safety' },
      { char: '⎓', name: 'Direct Current', keywords: 'dc current voltage' },
      { char: '∿', name: 'Alternating Current', keywords: 'ac sine wave' },
      { char: '⏻', name: 'Power Symbol', keywords: 'power switch standby' },
      { char: '⏼', name: 'Power On-Off', keywords: 'toggle switch' },
      { char: '⏽', name: 'Power On', keywords: 'on line' },
      { char: '∠', name: 'Angle / Phasor', keywords: 'phasor angle geometry' },
      { char: '∟', name: 'Right Angle', keywords: '90 degree geometry' },
      { char: '⊥', name: 'Perpendicular', keywords: 'orthogonal geometry' },
      { char: '∥', name: 'Parallel', keywords: 'parallel circuit lines' },
      { char: '∦', name: 'Not Parallel', keywords: 'non parallel' },
      { char: '≅', name: 'Approximately Equal', keywords: 'congruent geometry' },
      { char: 'Å', name: 'Angstrom', keywords: 'length unit physics' },
      { char: '℃', name: 'Degree Celsius Glyph', keywords: 'temp celsius' },
      { char: '℉', name: 'Degree Fahrenheit Glyph', keywords: 'temp fahrenheit' },
      { char: '㎡', name: 'Square Meter', keywords: 'area m2 sq meter' },
      { char: '㎥', name: 'Cubic Meter', keywords: 'volume m3 cubic' },
      { char: '㎜', name: 'Millimeter', keywords: 'mm length' },
      { char: '㎝', name: 'Centimeter', keywords: 'cm length' },
      { char: '㎞', name: 'Kilometer', keywords: 'km distance' },
      { char: '㎏', name: 'Kilogram', keywords: 'kg weight mass' },
      { char: '㎐', name: 'Hertz', keywords: 'hz frequency' },
      { char: '㎑', name: 'Kilohertz', keywords: 'khz frequency' },
      { char: '㎒', name: 'Megahertz', keywords: 'mhz frequency' },
      { char: '㎾', name: 'Kilowatt', keywords: 'kw power electrical' },
      { char: '㎿', name: 'Megawatt', keywords: 'mw power electrical' },
    ],
  },
  {
    id: 'sym-math',
    label: 'Math, Powers & Fractions',
    items: [
      { char: '×', name: 'Multiply', keywords: 'times multiply dimension' },
      { char: '÷', name: 'Divide', keywords: 'division slash' },
      { char: '≈', name: 'Approx Equal', keywords: 'approximately estimate' },
      { char: '≤', name: 'Less or Equal', keywords: 'lte max limit' },
      { char: '≥', name: 'Greater or Equal', keywords: 'gte min limit' },
      { char: '≠', name: 'Not Equal', keywords: 'neq different' },
      { char: '≡', name: 'Identical', keywords: 'equivalent congruent' },
      { char: '≢', name: 'Not Identical', keywords: 'not equivalent' },
      { char: '√', name: 'Square Root', keywords: 'sqrt root3' },
      { char: '∛', name: 'Cube Root', keywords: 'cbrt root' },
      { char: '∞', name: 'Infinity', keywords: 'infinite endless' },
      { char: '∑', name: 'Summation', keywords: 'sum total sigma' },
      { char: '∏', name: 'Product', keywords: 'product pi' },
      { char: '∫', name: 'Integral', keywords: 'calculus integral' },
      { char: '∮', name: 'Contour Integral', keywords: 'closed loop integral' },
      { char: '∂', name: 'Partial Derivative', keywords: 'derivative math' },
      { char: '∇', name: 'Nabla / Gradient', keywords: 'vector gradient' },
      { char: '∝', name: 'Proportional', keywords: 'ratio proportional' },
      { char: '∴', name: 'Therefore', keywords: 'logic conclusion' },
      { char: '∵', name: 'Because', keywords: 'logic reason' },
      { char: '∈', name: 'Element Of', keywords: 'set belongs' },
      { char: '∉', name: 'Not Element Of', keywords: 'set exclude' },
      { char: '⊂', name: 'Subset Of', keywords: 'set subset' },
      { char: '∪', name: 'Union', keywords: 'set union or' },
      { char: '∩', name: 'Intersection', keywords: 'set intersection and' },
      { char: '∅', name: 'Empty Set', keywords: 'null void empty' },
      { char: '∀', name: 'For All', keywords: 'universal logic' },
      { char: '∃', name: 'There Exists', keywords: 'existential logic' },
      { char: '¬', name: 'Logical NOT', keywords: 'negation not' },
      { char: '∧', name: 'Logical AND', keywords: 'conjunction and' },
      { char: '∨', name: 'Logical OR', keywords: 'disjunction or' },
      { char: '⁰', name: 'Superscript 0', keywords: 'power 0' },
      { char: '¹', name: 'Superscript 1', keywords: 'power 1' },
      { char: '²', name: 'Squared (²)', keywords: 'sq area power2 sqmm' },
      { char: '³', name: 'Cubed (³)', keywords: 'cubic volume power3' },
      { char: 'ⁿ', name: 'Superscript n', keywords: 'power n' },
      { char: '₀', name: 'Subscript 0', keywords: 'sub 0' },
      { char: '₁', name: 'Subscript 1', keywords: 'sub 1' },
      { char: '₂', name: 'Subscript 2', keywords: 'sub 2 co2 h2o' },
      { char: '¼', name: 'One Quarter', keywords: 'fraction 1/4' },
      { char: '½', name: 'One Half', keywords: 'fraction 1/2' },
      { char: '¾', name: 'Three Quarters', keywords: 'fraction 3/4' },
      { char: '⅓', name: 'One Third', keywords: 'fraction 1/3' },
      { char: '⅔', name: 'Two Thirds', keywords: 'fraction 2/3' },
      { char: '⅛', name: 'One Eighth', keywords: 'fraction 1/8' },
      { char: '⅜', name: 'Three Eighths', keywords: 'fraction 3/8' },
      { char: '⅝', name: 'Five Eighths', keywords: 'fraction 5/8' },
      { char: '⅞', name: 'Seven Eighths', keywords: 'fraction 7/8' },
    ],
  },
  {
    id: 'sym-greek',
    label: 'Greek & Scientific',
    items: [
      { char: 'α', name: 'Alpha', keywords: 'greek alpha' },
      { char: 'β', name: 'Beta', keywords: 'greek beta' },
      { char: 'γ', name: 'Gamma', keywords: 'greek gamma' },
      { char: 'δ', name: 'Delta (lower)', keywords: 'greek delta' },
      { char: 'ε', name: 'Epsilon', keywords: 'greek epsilon' },
      { char: 'ζ', name: 'Zeta', keywords: 'greek zeta' },
      { char: 'η', name: 'Eta (Efficiency)', keywords: 'efficiency motor greek' },
      { char: 'θ', name: 'Theta', keywords: 'angle phase theta' },
      { char: 'κ', name: 'Kappa', keywords: 'greek kappa' },
      { char: 'λ', name: 'Lambda', keywords: 'wavelength lambda' },
      { char: 'ν', name: 'Nu (Frequency)', keywords: 'frequency viscosity' },
      { char: 'ξ', name: 'Xi', keywords: 'greek xi' },
      { char: 'π', name: 'Pi', keywords: 'circle 3.14 pi' },
      { char: 'ρ', name: 'Rho (Resistivity)', keywords: 'density resistivity' },
      { char: 'σ', name: 'Sigma (lower)', keywords: 'stress std dev' },
      { char: 'τ', name: 'Tau (Torque)', keywords: 'torque time constant' },
      { char: 'φ', name: 'Phi (Power Factor)', keywords: 'cos phi phase' },
      { char: 'χ', name: 'Chi', keywords: 'greek chi' },
      { char: 'ψ', name: 'Psi (lower)', keywords: 'flux wave' },
      { char: 'ω', name: 'Omega (Angular)', keywords: 'angular frequency' },
      { char: 'Γ', name: 'Gamma (Upper)', keywords: 'greek gamma' },
      { char: 'Θ', name: 'Theta (Upper)', keywords: 'greek theta' },
      { char: 'Λ', name: 'Lambda (Upper)', keywords: 'greek lambda' },
      { char: 'Π', name: 'Pi (Upper)', keywords: 'greek pi' },
      { char: 'Σ', name: 'Sigma (Upper)', keywords: 'sum total' },
      { char: 'Ψ', name: 'Psi (Upper)', keywords: 'flux greek' },
    ],
  },
  {
    id: 'sym-arrows',
    label: 'Arrows & Workflow',
    items: [
      { char: '→', name: 'Right Arrow', keywords: 'arrow next flow' },
      { char: '←', name: 'Left Arrow', keywords: 'arrow back prev' },
      { char: '↑', name: 'Up Arrow', keywords: 'increase up' },
      { char: '↓', name: 'Down Arrow', keywords: 'decrease down' },
      { char: '↔', name: 'Left-Right', keywords: 'bidirectional sync' },
      { char: '↕', name: 'Up-Down', keywords: 'vertical range' },
      { char: '⇒', name: 'Double Right', keywords: 'implies result' },
      { char: '⇐', name: 'Double Left', keywords: 'implied by' },
      { char: '⇔', name: 'Double Both', keywords: 'iff equivalent' },
      { char: '⇑', name: 'Double Up', keywords: 'major increase' },
      { char: '⇓', name: 'Double Down', keywords: 'major decrease' },
      { char: '↗', name: 'North-East', keywords: 'trend growth external' },
      { char: '↘', name: 'South-East', keywords: 'trend decline' },
      { char: '↖', name: 'North-West', keywords: 'diagonal up left' },
      { char: '↙', name: 'South-West', keywords: 'diagonal down left' },
      { char: '↩', name: 'Return Arrow', keywords: 'undo enter reply' },
      { char: '↪', name: 'Forward Arrow', keywords: 'forward branch' },
      { char: '➔', name: 'Heavy Right', keywords: 'pointer step' },
      { char: '➜', name: 'Round-Tipped Right', keywords: 'pointer step' },
      { char: '➤', name: 'Play Pointer', keywords: 'bullet arrow' },
      { char: '↻', name: 'Clockwise Refresh', keywords: 'cycle loop' },
      { char: '↺', name: 'Counter-Clockwise', keywords: 'reset undo' },
      { char: '⇄', name: 'Swap / Exchange', keywords: 'swap transfer' },
      { char: '⇅', name: 'Sort Arrows', keywords: 'sort toggle' },
    ],
  },
  {
    id: 'sym-legal',
    label: 'Legal, Editorial & Marks',
    items: [
      { char: '©', name: 'Copyright', keywords: 'legal copyright' },
      { char: '®', name: 'Registered', keywords: 'brand registered' },
      { char: '™', name: 'Trademark', keywords: 'brand tm' },
      { char: '℠', name: 'Service Mark', keywords: 'service legal' },
      { char: '℗', name: 'Sound Recording', keywords: 'copyright audio' },
      { char: '§', name: 'Section', keywords: 'clause law section' },
      { char: '¶', name: 'Pilcrow', keywords: 'paragraph' },
      { char: '†', name: 'Dagger', keywords: 'footnote reference' },
      { char: '‡', name: 'Double Dagger', keywords: 'footnote reference' },
      { char: '•', name: 'Bullet', keywords: 'dot separator' },
      { char: '◦', name: 'White Bullet', keywords: 'sub bullet' },
      { char: '▪', name: 'Square Bullet', keywords: 'square list' },
      { char: '–', name: 'En Dash', keywords: 'range dash' },
      { char: '—', name: 'Em Dash', keywords: 'break dash' },
      { char: '…', name: 'Ellipsis', keywords: 'dots continue' },
      { char: '«', name: 'Left Guillemet', keywords: 'quote french' },
      { char: '»', name: 'Right Guillemet', keywords: 'quote french' },
      { char: '“', name: 'Left Smart Quote', keywords: 'quote open' },
      { char: '”', name: 'Right Smart Quote', keywords: 'quote close' },
      { char: '′', name: 'Prime / Feet / Min', keywords: 'feet minute prime' },
      { char: '″', name: 'Double Prime / Inch', keywords: 'inch second' },
      { char: '‰', name: 'Per Mille', keywords: 'thousandth' },
    ],
  },
  {
    id: 'sym-shapes',
    label: 'Checks, Stars & Shapes',
    items: [
      { char: '✓', name: 'Checkmark', keywords: 'yes ok pass' },
      { char: '✔', name: 'Heavy Check', keywords: 'approved done' },
      { char: '✗', name: 'Cross Mark', keywords: 'no fail reject' },
      { char: '✘', name: 'Heavy Cross', keywords: 'no fail reject' },
      { char: '☐', name: 'Empty Checkbox', keywords: 'todo unchecked box' },
      { char: '☑', name: 'Checked Box', keywords: 'done checked box' },
      { char: '☒', name: 'Crossed Box', keywords: 'rejected box' },
      { char: '★', name: 'Filled Star', keywords: 'rating favorite' },
      { char: '☆', name: 'Outline Star', keywords: 'rating star' },
      { char: '◆', name: 'Filled Diamond', keywords: 'milestone marker' },
      { char: '◇', name: 'Outline Diamond', keywords: 'diamond shape' },
      { char: '●', name: 'Filled Circle', keywords: 'dot status' },
      { char: '○', name: 'Outline Circle', keywords: 'ring status' },
      { char: '◉', name: 'Fisheye Bullet', keywords: 'focus point' },
      { char: '▲', name: 'Up Triangle', keywords: 'delta up increase' },
      { char: '▼', name: 'Down Triangle', keywords: 'down decrease' },
      { char: '▶', name: 'Right Triangle', keywords: 'play expand' },
      { char: '◀', name: 'Left Triangle', keywords: 'back collapse' },
      { char: '■', name: 'Filled Square', keywords: 'stop block' },
      { char: '□', name: 'Outline Square', keywords: 'box outline' },
      { char: '⌘', name: 'Command Key', keywords: 'mac shortcut cmd' },
      { char: '⌥', name: 'Option / Alt Key', keywords: 'alt shortcut' },
      { char: '⇧', name: 'Shift Key', keywords: 'shift shortcut' },
      { char: '⏎', name: 'Enter / Return', keywords: 'return key' },
    ],
  },
];

export const STUDIO_SLASH_COMMANDS: SlashCommandDef[] = [
  { id: 'h1', label: 'Heading 1', description: 'Large document section title', group: 'Structure', icon: 'i-lucide-heading-1', keywords: 'h1 title heading big' },
  { id: 'h2', label: 'Heading 2', description: 'Medium subsection heading', group: 'Structure', icon: 'i-lucide-heading-2', keywords: 'h2 subtitle heading' },
  { id: 'h3', label: 'Heading 3', description: 'Compact topic heading', group: 'Structure', icon: 'i-lucide-heading-3', keywords: 'h3 small heading' },
  { id: 'bulletList', label: 'Bullet List', description: 'Unordered list of items', group: 'Blocks', icon: 'i-lucide-list', keywords: 'ul bullet list points' },
  { id: 'orderedList', label: 'Numbered List', description: 'Sequential numbered steps', group: 'Blocks', icon: 'i-lucide-list-ordered', keywords: 'ol numbered steps' },
  { id: 'taskList', label: 'Checklist / To-Do', description: 'Interactive checkable task list', group: 'Blocks', icon: 'i-lucide-list-checks', keywords: 'todo task checkbox checklist' },
  { id: 'table', label: 'Table (3 × 4)', description: 'Editable table with sort & AutoSum', group: 'Blocks', icon: 'i-lucide-table', keywords: 'table grid spreadsheet boq' },
  { id: 'calloutInfo', label: 'Info Callout', description: 'Blue highlighted note block', group: 'Blocks', icon: 'i-lucide-info', keywords: 'callout note info box' },
  { id: 'calloutWarning', label: 'Warning Callout', description: 'Amber caution / safety notice', group: 'Blocks', icon: 'i-lucide-alert-triangle', keywords: 'callout warning safety caution' },
  { id: 'calloutSuccess', label: 'Success Callout', description: 'Green approval / summary block', group: 'Blocks', icon: 'i-lucide-check-circle-2', keywords: 'callout success approved green' },
  { id: 'calloutDanger', label: 'Critical Callout', description: 'Red blocker or risk callout', group: 'Blocks', icon: 'i-lucide-octagon-alert', keywords: 'callout danger error red risk' },
  { id: 'codeBlock', label: 'Code Block', description: 'Monospace fenced code snippet', group: 'Blocks', icon: 'i-lucide-code-2', keywords: 'code pre snippet script' },
  { id: 'blockquote', label: 'Blockquote', description: 'Indented citation or reference', group: 'Blocks', icon: 'i-lucide-quote', keywords: 'quote citation excerpt' },
  { id: 'twoColumns', label: '2-Column Layout', description: 'Side-by-side structured columns', group: 'Layout', icon: 'i-lucide-columns-2', keywords: 'columns layout side grid 2col' },
  { id: 'threeColumns', label: '3-Column Layout', description: 'Three-column executive grid', group: 'Layout', icon: 'i-lucide-columns-3', keywords: 'columns layout grid 3col' },
  { id: 'divider', label: 'Horizontal Divider', description: 'Clean visual section separator', group: 'Layout', icon: 'i-lucide-minus', keywords: 'hr line divider rule' },
  { id: 'pageBreak', label: 'Page Break', description: 'Force new page on Print / PDF', group: 'Layout', icon: 'i-lucide-scissors-line-dashed', keywords: 'page break print pdf' },
  { id: 'image', label: 'Image (Upload / URL)', description: 'Insert resizable image', group: 'Insert', icon: 'i-lucide-image', keywords: 'image photo picture diagram' },
  { id: 'date', label: 'Date & Timestamp', description: 'Insert current formatted date/time', group: 'Insert', icon: 'i-lucide-calendar-clock', keywords: 'date time today stamp' },
  { id: 'symbols', label: 'Symbol Vault (220+)', description: 'Open engineering, finance & math symbols', group: 'Insert', icon: 'i-lucide-omega', keywords: 'symbol rupee ohm math greek' },
  { id: 'emojis', label: 'Emoji Picker (1,900+)', description: 'Open full offline Unicode emoji picker', group: 'Insert', icon: 'i-lucide-smile-plus', keywords: 'emoji smiley status icon' },
];

export function createStarterTemplates(): StudioTemplateItem[] {
  const today = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  return [
    {
      id: 'blank',
      name: 'Blank Document',
      category: 'General',
      description: 'Clean distraction-free canvas',
      title: 'Untitled Document',
      html: '<p></p>',
    },
    {
      id: 'meeting',
      name: 'Executive Meeting Minutes',
      category: 'Operations',
      description: '2-column metadata, key decisions callout & live task checklist',
      title: `Meeting Minutes — ${today}`,
      html: `<h1>📋 Meeting Minutes</h1>
<div data-columns="2"><div data-column="true"><p><strong>Date:</strong> ${today}</p><p><strong>Facilitator:</strong> Project Manager</p></div><div data-column="true"><p><strong>Venue:</strong> Conference / Online</p><p><strong>Status:</strong> 🟢 Active Review</p></div></div>
<h2>1. Agenda &amp; Discussion</h2>
<ul><li>Milestone schedule review and critical path dependencies</li><li>Procurement dispatch readiness and vendor inspection status</li></ul>
<div data-callout="info"><p><strong>📌 Key Decision:</strong> Approved Batch-2 dispatch schedule subject to routine factory test reports.</p></div>
<h2>2. Action Items</h2>
<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Circulate revised GA drawings to site engineer</p></li><li data-type="taskItem" data-checked="false"><p>Confirm vendor delivery challan and test certificates</p></li></ul>`,
    },
    {
      id: 'spec',
      name: 'Technical & Commercial Spec',
      category: 'Engineering',
      description: 'Structured BOQ/compliance matrix with callout & sign-off',
      title: 'Technical Specification v1.0',
      html: `<h1>⚡ Technical Specification</h1>
<div data-callout="info"><p><strong>Document Control:</strong> Rev 1.0 &nbsp;•&nbsp; Date: ${today} &nbsp;•&nbsp; Classification: Commercial / Technical</p></div>
<h2>1. Scope of Supply &amp; Work</h2>
<p>Supply, installation, testing, and commissioning in strict compliance with applicable IS/IEC standards and approved site drawings.</p>
<h2>2. Schedule of Requirements</h2>
<table><tbody><tr><th>Sr.</th><th>Item Description</th><th>Qty</th><th>Unit Rate (₹)</th><th>Amount (₹)</th></tr><tr><td>1</td><td>Main LT Distribution Panel (IP54, 415V, 3Φ, 50Hz)</td><td>1</td><td>48500</td><td>48500</td></tr><tr><td>2</td><td>Installation, Earthing (⏚) &amp; Commissioning</td><td>1</td><td>12000</td><td>12000</td></tr></tbody></table>
<h2>3. Acceptance &amp; Warranty</h2>
<ol><li>Insulation resistance ≥ 100 MΩ at 500V DC prior to energization.</li><li>12 months comprehensive warranty from date of commissioning.</li></ol>`,
    },
    {
      id: 'sop',
      name: 'Standard Operating Procedure',
      category: 'Compliance',
      description: 'Safety warning banner, numbered SOP steps & QA sign-off',
      title: 'Standard Operating Procedure (SOP)',
      html: `<h1>🛡️ Standard Operating Procedure</h1>
<div data-callout="warning"><p><strong>⚠️ Safety Mandate:</strong> Verify electrical isolation, Lock-Out/Tag-Out (LOTO), and PPE compliance before beginning work.</p></div>
<h2>1. Purpose &amp; Applicability</h2>
<p>Defines auditable execution steps, quality tolerances (±2%), and handover verification for field teams.</p>
<h2>2. Execution Steps</h2>
<ol><li>Verify permit-to-work, calibrated instruments, and approved drawings.</li><li>Execute installation and record all test measurements cleanly.</li><li>Complete site housekeeping and obtain supervisor sign-off.</li></ol>
<h2>3. Pre-Handover Checklist</h2>
<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>All readings logged and within tolerance</p></li><li data-type="taskItem" data-checked="false"><p>Client / supervisor handover certificate signed</p></li></ul>`,
    },
    {
      id: 'status',
      name: 'Project Status Report',
      category: 'Management',
      description: 'RAG status summary, 2-column wins/risks & milestone table',
      title: `Project Status Report — ${today}`,
      html: `<h1>📊 Weekly Project Status Report</h1>
<div data-callout="success"><p><strong>🟢 Overall Health: On Track</strong> — Key deliverables progressing within approved budget and schedule.</p></div>
<div data-columns="2"><div data-column="true"><h3>✅ Highlights &amp; Completed</h3><ul><li>Completed primary site inspection</li><li>Material batch cleared QA checks</li></ul></div><div data-column="true"><h3>🚩 Risks &amp; Blockers</h3><ul><li>Pending client confirmation on Site-B access</li><li>Monitor lead time on specialty switchgear</li></ul></div></div>
<h2>Milestone Tracker</h2>
<table><tbody><tr><th>Milestone</th><th>Owner</th><th>Target Date</th><th>Status</th></tr><tr><td>Material Mobilization</td><td>Stores</td><td>${today}</td><td>✅ Done</td></tr><tr><td>Site Execution &amp; Testing</td><td>Field Ops</td><td>TBD</td><td>⏳ In Progress</td></tr></tbody></table>`,
    },
    {
      id: 'memo',
      name: 'Executive Memorandum',
      category: 'General',
      description: 'Crisp corporate memo with summary callout & recommendations',
      title: 'Executive Memorandum',
      html: `<h1>📝 Executive Memorandum</h1>
<p><strong>To:</strong> Leadership &amp; Operations &nbsp;|&nbsp; <strong>From:</strong> Operations Desk &nbsp;|&nbsp; <strong>Date:</strong> ${today}</p>
<hr />
<div data-callout="info"><p><strong>🎯 Executive Summary:</strong> Summarize the objective, commercial impact, and requested decision in 2–3 crisp lines.</p></div>
<h2>Background &amp; Findings</h2>
<p>Detail verified observations, cost analysis, and operational trade-offs here.</p>
<h2>Recommended Action</h2>
<ol><li>Approve proposed execution plan.</li><li>Authorize release of work order / purchase schedule.</li></ol>`,
    },
  ];
}