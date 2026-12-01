/**
 * Shared Master Roll Field Schema, Normalization & Validation
 *
 * Single source of truth used by:
 * - Excel Template Generator (/api/master-rolls/export/template)
 * - Bulk Import UI (app/components/master-roll/MasterRollImport.vue)
 * - Bulk Import API (/api/master-rolls/import)
 */

export type FieldRequirementTier = 'required' | 'recommended' | 'optional';

export interface MasterRollColumnSpec {
  key: string;
  label: string;
  header: string;
  aliases: string[];
  tier: FieldRequirementTier;
  required: boolean;
  width: number;
  textFormat?: boolean;
  isDate?: boolean;
  isNumber?: boolean;
  formatHint: string;
  rules: string;
  sampleValue: string | number;
}

export const MASTER_ROLL_DEFAULT_CATEGORIES = [
  'UNSKILLED',
  'SEMI-SKILLED',
  'SKILLED',
  'HIGHLY-SKILLED',
  'SUPERVISOR',
  'ENGINEER',
  'TECHNICIAN',
  'HELPER',
  'FOREMAN',
  'FITTER',
  'WELDER',
  'ELECTRICIAN',
  'MASON',
  'CARPENTER',
  'DRIVER',
  'OPERATOR',
  'SECURITY',
  'STAFF',
  'PLUMBER',
  'PAINTER',
  'RIGGER',
  'STEEL FIXER',
] as const;

export const MASTER_ROLL_STATUSES = ['Active', 'Inactive', 'Left'] as const;

export const MASTER_ROLL_COLUMNS: MasterRollColumnSpec[] = [
  // ── 1. Required Identity, Contact & Banking Fields ──────────────────────────
  {
    key: 'employee_name',
    label: 'Employee Name',
    header: 'Employee Name *',
    aliases: ['employee name', 'employee_name', 'name', 'worker name'],
    tier: 'required',
    required: true,
    width: 26,
    formatHint: 'REQUIRED • Full Name',
    rules: 'Required. Full legal name of the employee.',
    sampleValue: 'Ramesh Kumar Verma',
  },
  {
    key: 'father_husband_name',
    label: 'Father / Husband Name',
    header: 'Father/Husband Name *',
    aliases: ['father/husband name', 'father / husband name', 'father_husband_name', 'father name', 'husband name', 'guardian name'],
    tier: 'required',
    required: true,
    width: 25,
    formatHint: 'REQUIRED • Guardian Name',
    rules: 'Required. Father or husband full name (used in Appointment Letter & I-Card).',
    sampleValue: 'Suresh Prasad Verma',
  },
  {
    key: 'date_of_birth',
    label: 'Date of Birth',
    header: 'Date of Birth *',
    aliases: ['date of birth', 'date_of_birth', 'dob', 'birth date'],
    tier: 'required',
    required: true,
    width: 18,
    textFormat: true,
    isDate: true,
    formatHint: 'REQUIRED • YYYY-MM-DD',
    rules: 'Required. Format YYYY-MM-DD (or DD-MM-YYYY). Employee must be at least 18 years old.',
    sampleValue: '1992-08-15',
  },
  {
    key: 'aadhar',
    label: 'Aadhaar Number',
    header: 'Aadhar *',
    aliases: ['aadhar', 'aadhaar', 'aadhar number', 'aadhaar number', 'aadhar no', 'aadhaar no'],
    tier: 'required',
    required: true,
    width: 20,
    textFormat: true,
    formatHint: 'REQUIRED • 12 Digits',
    rules: 'Required & Unique per firm. Exactly 12 digits (starts with 2-9, no spaces).',
    sampleValue: '348291047562',
  },
  {
    key: 'phone_no',
    label: 'Phone Number',
    header: 'Phone No *',
    aliases: ['phone no', 'phone number', 'phone_no', 'phone', 'mobile', 'mobile no', 'contact no'],
    tier: 'required',
    required: true,
    width: 18,
    textFormat: true,
    formatHint: 'REQUIRED • 10 Digits',
    rules: 'Required. 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
    sampleValue: '9835412076',
  },
  {
    key: 'address',
    label: 'Permanent Address',
    header: 'Address *',
    aliases: ['address', 'permanent address'],
    tier: 'required',
    required: true,
    width: 34,
    formatHint: 'REQUIRED • Full Address',
    rules: 'Required. Complete residential/permanent address with village/street, district, state.',
    sampleValue: 'Ward 4, Sector 12, Bokaro Steel City, Jharkhand 827001',
  },
  {
    key: 'bank',
    label: 'Bank Name',
    header: 'Bank *',
    aliases: ['bank', 'bank name'],
    tier: 'required',
    required: true,
    width: 24,
    formatHint: 'REQUIRED • Bank Name',
    rules: 'Required. Bank name for salary/wage disbursement.',
    sampleValue: 'State Bank of India',
  },
  {
    key: 'account_no',
    label: 'Account Number',
    header: 'Account No *',
    aliases: ['account no', 'account number', 'account_no', 'a/c no', 'ac no', 'bank account', 'bank account no', 'bank account number'],
    tier: 'required',
    required: true,
    width: 22,
    textFormat: true,
    formatHint: 'REQUIRED • 9-18 Digits',
    rules: 'Required. Bank account number (9 to 18 digits). Formatted as Text to prevent truncation.',
    sampleValue: '30987654321',
  },
  {
    key: 'ifsc',
    label: 'IFSC Code',
    header: 'IFSC *',
    aliases: ['ifsc', 'ifsc code'],
    tier: 'required',
    required: true,
    width: 18,
    textFormat: true,
    formatHint: 'REQUIRED • 11 Chars',
    rules: 'Required. 11-character IFSC code (4 letters + 0 + 6 alphanumeric, e.g. SBIN0001234).',
    sampleValue: 'SBIN0001234',
  },
  {
    key: 'date_of_joining',
    label: 'Date of Joining',
    header: 'Date of Joining *',
    aliases: ['date of joining', 'date_of_joining', 'doj', 'joining date'],
    tier: 'required',
    required: true,
    width: 19,
    textFormat: true,
    isDate: true,
    formatHint: 'REQUIRED • YYYY-MM-DD',
    rules: 'Required. Joining date in YYYY-MM-DD format (must be after Date of Birth).',
    sampleValue: '2025-04-01',
  },

  // ── 2. Recommended (Payroll & Deployment / Quality Audit Critical) ──────────
  {
    key: 'category',
    label: 'Skill Category',
    header: 'Category',
    aliases: ['category', 'skill category', 'skill category / designation', 'designation'],
    tier: 'recommended',
    required: false,
    width: 20,
    formatHint: 'RECOMMENDED • e.g. SKILLED',
    rules: 'Recommended (Audit Critical). Defaults to UNSKILLED if blank. Select from dropdown or enter trade.',
    sampleValue: 'SKILLED',
  },
  {
    key: 'p_day_wage',
    label: 'Daily Wage Rate',
    header: 'Daily Wage',
    aliases: ['daily wage', 'daily wage rate', 'p_day_wage', 'wage', 'rate'],
    tier: 'recommended',
    required: false,
    width: 18,
    isNumber: true,
    formatHint: 'RECOMMENDED • Amount (₹)',
    rules: 'Recommended (Audit Critical). Daily wage rate in INR (positive number, e.g. 650).',
    sampleValue: 650,
  },
  {
    key: 'project',
    label: 'Project',
    header: 'Project',
    aliases: ['project', 'project name'],
    tier: 'recommended',
    required: false,
    width: 22,
    formatHint: 'RECOMMENDED • Project',
    rules: 'Recommended (Audit Critical). Assigned project name (used in wages, transfers & appointment letters).',
    sampleValue: 'Metro Line 3',
  },
  {
    key: 'site',
    label: 'Site / Location',
    header: 'Site',
    aliases: ['site', 'site / location', 'site location', 'location'],
    tier: 'recommended',
    required: false,
    width: 22,
    formatHint: 'RECOMMENDED • Site',
    rules: 'Recommended (Audit Critical). Work site or plant location (printed on I-Cards & transfer register).',
    sampleValue: 'Station 4',
  },

  // ── 3. Optional Banking, Statutory, I-Card & Separation Fields ─────────────
  {
    key: 'branch',
    label: 'Bank Branch',
    header: 'Branch',
    aliases: ['branch', 'branch name', 'bank branch'],
    tier: 'optional',
    required: false,
    width: 20,
    formatHint: 'OPTIONAL • Branch Name',
    rules: 'Optional. Bank branch name or city.',
    sampleValue: 'Bokaro Main Branch',
  },
  {
    key: 'status',
    label: 'Employment Status',
    header: 'Status',
    aliases: ['status', 'employment status'],
    tier: 'optional',
    required: false,
    width: 15,
    formatHint: 'OPTIONAL • Active/Inactive/Left',
    rules: 'Optional. Defaults to Active. Automatically set to Left if Date of Exit is provided.',
    sampleValue: 'Active',
  },
  {
    key: 'pan',
    label: 'PAN Number',
    header: 'PAN',
    aliases: ['pan', 'pan number', 'pan no'],
    tier: 'optional',
    required: false,
    width: 18,
    textFormat: true,
    formatHint: 'OPTIONAL • ABCDE1234F',
    rules: 'Optional. 10-character PAN (5 letters, 4 digits, 1 letter).',
    sampleValue: 'ABCDE1234F',
  },
  {
    key: 'uan',
    label: 'UAN (EPFO)',
    header: 'UAN',
    aliases: ['uan', 'uan (epfo)', 'uan (provident fund)', 'uan no'],
    tier: 'optional',
    required: false,
    width: 18,
    textFormat: true,
    formatHint: 'OPTIONAL • 12 Digits',
    rules: 'Optional. 12-digit EPFO Universal Account Number.',
    sampleValue: '100123456789',
  },
  {
    key: 'esic_no',
    label: 'ESIC Number',
    header: 'ESIC No',
    aliases: ['esic no', 'esic', 'esic number', 'esic_no'],
    tier: 'optional',
    required: false,
    width: 22,
    textFormat: true,
    formatHint: 'OPTIONAL • 10 or 17 Digits',
    rules: 'Optional. 10-digit or 17-digit ESIC Insurance Number.',
    sampleValue: '31001234560001001',
  },
  {
    key: 's_kalyan_no',
    label: 'Shramik Kalyan No',
    header: 'S. Kalyan No',
    aliases: ['s. kalyan no', 's kalyan no', 's. kalyan', 'shramik kalyan no', 'shramik kalyan / welfare no', 's_kalyan_no', 'welfare no'],
    tier: 'optional',
    required: false,
    width: 20,
    textFormat: true,
    formatHint: 'OPTIONAL • Welfare No',
    rules: 'Optional. State labour welfare / Shramik Kalyan card number.',
    sampleValue: 'SK98765',
  },
  {
    key: 'card_valid_until',
    label: 'I-Card Valid Until',
    header: 'Card Valid Until',
    aliases: ['card valid until', 'i-card valid until', 'icard valid until', 'card_valid_until'],
    tier: 'optional',
    required: false,
    width: 19,
    textFormat: true,
    isDate: true,
    formatHint: 'OPTIONAL • YYYY-MM-DD',
    rules: 'Optional. Expiry date printed on Employee I-Card and Dossier (YYYY-MM-DD).',
    sampleValue: '2027-03-31',
  },
  {
    key: 'resignation_notice_period',
    label: 'Notice Period (Days)',
    header: 'Notice Period (Days)',
    aliases: ['notice period (days)', 'notice period', 'resignation_notice_period'],
    tier: 'optional',
    required: false,
    width: 22,
    isNumber: true,
    formatHint: 'OPTIONAL • Days (0-365)',
    rules: 'Optional. Resignation notice period in days (0-365; defaults to 30 in Appointment Letter).',
    sampleValue: 30,
  },
  {
    key: 'date_of_exit',
    label: 'Date of Exit',
    header: 'Date of Exit',
    aliases: ['date of exit', 'date_of_exit', 'doe', 'exit date'],
    tier: 'optional',
    required: false,
    width: 18,
    textFormat: true,
    isDate: true,
    formatHint: 'OPTIONAL • YYYY-MM-DD',
    rules: 'Optional. Separation date in YYYY-MM-DD format (must be >= Date of Joining).',
    sampleValue: '',
  },
  {
    key: 'doe_rem',
    label: 'Separation / Remarks',
    header: 'Remarks',
    aliases: ['remarks', 'reason for leaving / remarks', 'exit reason', 'doe_rem'],
    tier: 'optional',
    required: false,
    width: 28,
    formatHint: 'OPTIONAL • Exit Reason',
    rules: 'Optional. Reason for leaving or general employment remarks.',
    sampleValue: '',
  },
];

export const MASTER_ROLL_REQUIRED_KEYS = MASTER_ROLL_COLUMNS.filter((c) => c.required).map((c) => c.key);

const HEADER_ALIAS_MAP = new Map<string, string>();

export function normalizeHeaderName(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/\*/g, '')
    .replace(/\(required\)|\(optional\)|\(recommended\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

for (const col of MASTER_ROLL_COLUMNS) {
  HEADER_ALIAS_MAP.set(normalizeHeaderName(col.key), col.key);
  HEADER_ALIAS_MAP.set(normalizeHeaderName(col.header), col.key);
  HEADER_ALIAS_MAP.set(normalizeHeaderName(col.label), col.key);
  for (const alias of col.aliases) {
    HEADER_ALIAS_MAP.set(normalizeHeaderName(alias), col.key);
  }
}

export function resolveMasterRollFieldKey(header: string): string | null {
  const norm = normalizeHeaderName(header);
  return HEADER_ALIAS_MAP.get(norm) || null;
}

const PLACEHOLDER_VALUES = new Set(['n/a', 'na', 'none', 'null', 'undefined', '-', '--', 'nil']);

export function isBlankOrPlaceholder(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  const str = String(value).trim();
  if (!str) return true;
  return PLACEHOLDER_VALUES.has(str.toLowerCase());
}

/**
 * Normalizes a string/date value to YYYY-MM-DD when possible.
 * Returns undefined for empty values.
 * Note: For raw Excel serial numbers, prefer XLSX.SSF.parse_date_code on the client first.
 */
export function normalizeMasterRollDate(val: unknown): string | undefined {
  if (val === undefined || val === null) return undefined;
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return undefined;
    const yyyy = val.getFullYear();
    const mm = String(val.getMonth() + 1).padStart(2, '0');
    const dd = String(val.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  const s = String(val).trim();
  if (!s) return undefined;

  // YYYY-MM-DD or YYYY/MM/DD (with optional ISO time suffix)
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|T|\s)/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')}`;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${y}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')}`;
  }

  return s;
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [yStr, mStr, dStr] = dateStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Detects whether a parsed row is the template's Row 2 guide/hint banner.
 */
export function isTemplateHintRow(rawRow: Record<string, any>): boolean {
  const values = Object.values(rawRow)
    .map((v) => String(v ?? '').trim().toUpperCase())
    .filter(Boolean);
  if (values.length === 0) return false;

  const hintPrefixes = ['REQUIRED •', 'RECOMMENDED •', 'OPTIONAL •', 'FORMAT:'];
  const matchCount = values.filter((v) => hintPrefixes.some((p) => v.startsWith(p))).length;
  return matchCount >= 3;
}

export function mapRawExcelRowToEmployee(rawRow: Record<string, any>): Record<string, any> {
  const mapped: Record<string, any> = {};
  for (const [header, val] of Object.entries(rawRow)) {
    const key = resolveMasterRollFieldKey(header);
    if (key && mapped[key] === undefined) {
      mapped[key] = val;
    }
  }
  return mapped;
}

function cleanString(val: unknown): string | undefined {
  if (val === undefined || val === null) return undefined;
  let str = String(val).trim();
  if (!str) return undefined;
  // Strip accidental trailing .0 from numeric Excel values
  if (/^\d+\.0+$/.test(str)) {
    str = str.replace(/\.0+$/, '');
  }
  return str;
}

function cleanDigitsString(val: unknown): string | undefined {
  const str = cleanString(val);
  if (!str) return undefined;
  return str.replace(/\s+/g, '');
}

function normalizeStatusValue(val: unknown, hasExitDate: boolean): string {
  const raw = cleanString(val);
  if (!raw) return hasExitDate ? 'Left' : 'Active';
  const lower = raw.toLowerCase();
  if (lower === 'active') return hasExitDate ? 'Left' : 'Active';
  if (lower === 'inactive') return 'Inactive';
  if (lower === 'left') return 'Left';
  if (lower === 'terminated') return 'Terminated';
  return raw;
}

export function normalizeMasterRollImportRow(input: Record<string, any>): Record<string, any> {
  const date_of_birth = normalizeMasterRollDate(input.date_of_birth);
  const date_of_joining = normalizeMasterRollDate(input.date_of_joining);
  const date_of_exit = normalizeMasterRollDate(input.date_of_exit);
  const card_valid_until = normalizeMasterRollDate(input.card_valid_until);

  const aadhar = cleanDigitsString(input.aadhar);
  const phone_no = cleanDigitsString(input.phone_no);
  const account_no = cleanDigitsString(input.account_no);
  const uan = cleanDigitsString(input.uan);
  const esic_no = cleanDigitsString(input.esic_no);
  const pan = cleanDigitsString(input.pan)?.toUpperCase();
  const ifsc = cleanDigitsString(input.ifsc)?.toUpperCase();

  const categoryRaw = cleanString(input.category);
  const category = categoryRaw ? categoryRaw.toUpperCase() : undefined;

  let p_day_wage: number | undefined;
  if (input.p_day_wage !== undefined && input.p_day_wage !== null && String(input.p_day_wage).trim() !== '') {
    const num = Number(String(input.p_day_wage).replace(/[₹,\s]/g, ''));
    p_day_wage = Number.isFinite(num) ? num : NaN;
  }

  let resignation_notice_period: number | undefined;
  if (
    input.resignation_notice_period !== undefined &&
    input.resignation_notice_period !== null &&
    String(input.resignation_notice_period).trim() !== ''
  ) {
    const num = Number(input.resignation_notice_period);
    resignation_notice_period = Number.isFinite(num) ? num : NaN;
  }

  const out: Record<string, any> = {
    employee_name: cleanString(input.employee_name),
    father_husband_name: cleanString(input.father_husband_name),
    date_of_birth,
    aadhar,
    phone_no,
    address: cleanString(input.address),
    bank: cleanString(input.bank),
    account_no,
    ifsc,
    branch: cleanString(input.branch),
    date_of_joining,
    status: normalizeStatusValue(input.status, Boolean(date_of_exit)),
    pan,
    uan,
    esic_no,
    s_kalyan_no: cleanString(input.s_kalyan_no),
    category,
    p_day_wage,
    project: cleanString(input.project),
    site: cleanString(input.site),
    date_of_exit,
    doe_rem: cleanString(input.doe_rem),
    resignation_notice_period,
    card_valid_until,
  };

  // Drop undefined keys so Mongoose defaults (e.g. category = 'UNSKILLED') apply cleanly
  for (const k of Object.keys(out)) {
    if (out[k] === undefined) {
      delete out[k];
    }
  }

  return out;
}

export interface RowValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateNormalizedMasterRollRow(emp: Record<string, any>): RowValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Required fields check
  for (const col of MASTER_ROLL_COLUMNS) {
    if (col.required && isBlankOrPlaceholder(emp[col.key])) {
      errors.push(`${col.label} is required`);
    }
  }

  // 2. Format validations
  if (!isBlankOrPlaceholder(emp.aadhar)) {
    const s = String(emp.aadhar);
    if (!/^\d{12}$/.test(s)) {
      errors.push('Aadhaar must be exactly 12 digits');
    } else if (!/^[2-9]/.test(s)) {
      errors.push('Aadhaar cannot start with 0 or 1');
    } else if (/^(\d)\1{11}$/.test(s)) {
      errors.push('Aadhaar contains repeated dummy digits');
    } else if ('01234567890123456789'.includes(s) || '98765432109876543210'.includes(s)) {
      errors.push('Aadhaar contains sequential dummy digits');
    }
  }

  if (!isBlankOrPlaceholder(emp.phone_no)) {
    const s = String(emp.phone_no);
    if (!/^\d{10}$/.test(s)) {
      errors.push('Phone No must be exactly 10 digits');
    } else if (!/^[6-9]/.test(s)) {
      errors.push('Phone No must start with 6-9');
    } else if (/^(\d)\1{9}$/.test(s)) {
      errors.push('Phone No contains repeated dummy digits');
    } else if ('0123456789876543210'.includes(s)) {
      errors.push('Phone No contains sequential dummy digits');
    }
  }

  if (!isBlankOrPlaceholder(emp.ifsc)) {
    const s = String(emp.ifsc).toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(s)) {
      errors.push('IFSC must be 11 chars (4 letters, 0, 6 alphanumeric e.g. SBIN0001234)');
    }
  }

  if (!isBlankOrPlaceholder(emp.account_no)) {
    const s = String(emp.account_no);
    if (!/^\d{9,18}$/.test(s)) {
      errors.push('Account No must be 9 to 18 digits');
    } else if (/^(\d)\1{8,}$/.test(s)) {
      errors.push('Account No contains repeated dummy digits');
    }
  }

  if (!isBlankOrPlaceholder(emp.pan)) {
    const s = String(emp.pan).toUpperCase();
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(s)) {
      errors.push('PAN format invalid (expected ABCDE1234F)');
    }
  }

  if (!isBlankOrPlaceholder(emp.uan)) {
    const s = String(emp.uan);
    if (!/^\d{12}$/.test(s)) {
      errors.push('UAN must be exactly 12 digits');
    } else if (/^(\d)\1{11}$/.test(s)) {
      errors.push('UAN contains repeated dummy digits');
    }
  }

  if (!isBlankOrPlaceholder(emp.esic_no)) {
    const s = String(emp.esic_no);
    if (!/^\d{10}$|^\d{17}$/.test(s)) {
      errors.push('ESIC No must be 10 or 17 digits');
    }
  }

  // 3. Date format & chronology checks
  const dobValid = !isBlankOrPlaceholder(emp.date_of_birth) && isValidIsoDate(String(emp.date_of_birth));
  if (!isBlankOrPlaceholder(emp.date_of_birth) && !dobValid) {
    errors.push('Date of Birth must be a valid date (YYYY-MM-DD)');
  }

  const dojValid = !isBlankOrPlaceholder(emp.date_of_joining) && isValidIsoDate(String(emp.date_of_joining));
  if (!isBlankOrPlaceholder(emp.date_of_joining) && !dojValid) {
    errors.push('Date of Joining must be a valid date (YYYY-MM-DD)');
  }

  const doeValid = !isBlankOrPlaceholder(emp.date_of_exit) && isValidIsoDate(String(emp.date_of_exit));
  if (!isBlankOrPlaceholder(emp.date_of_exit) && !doeValid) {
    errors.push('Date of Exit must be a valid date (YYYY-MM-DD)');
  }

  if (!isBlankOrPlaceholder(emp.card_valid_until) && !isValidIsoDate(String(emp.card_valid_until))) {
    errors.push('Card Valid Until must be a valid date (YYYY-MM-DD)');
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (dobValid) {
    const dob = new Date(`${emp.date_of_birth}T00:00:00`);
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
      age--;
    }
    if (age < 18) {
      errors.push(`Age ${age} is below statutory minimum of 18 years`);
    } else if (age > 75) {
      warnings.push(`Calculated age is ${age} years (> 75)`);
    }
  }

  if (dojValid) {
    const doj = new Date(`${emp.date_of_joining}T00:00:00`);
    if (doj > today) {
      warnings.push('Date of Joining is in the future');
    }
    if (dobValid && emp.date_of_joining <= emp.date_of_birth) {
      errors.push('Date of Joining must be after Date of Birth');
    }
    if (doeValid && emp.date_of_exit < emp.date_of_joining) {
      errors.push('Date of Exit cannot be before Date of Joining');
    }
  }

  // 4. Numeric & enum checks
  if (emp.p_day_wage !== undefined) {
    if (typeof emp.p_day_wage !== 'number' || Number.isNaN(emp.p_day_wage)) {
      errors.push('Daily Wage must be a valid number');
    } else if (emp.p_day_wage < 0 || emp.p_day_wage > 999999) {
      errors.push('Daily Wage must be between 0 and 999999');
    } else if (emp.p_day_wage === 0) {
      warnings.push('Daily Wage is ₹0 (Quality Audit recommends positive wage)');
    }
  }

  if (emp.resignation_notice_period !== undefined) {
    if (typeof emp.resignation_notice_period !== 'number' || Number.isNaN(emp.resignation_notice_period)) {
      errors.push('Notice Period must be a valid number of days');
    } else if (emp.resignation_notice_period < 0 || emp.resignation_notice_period > 365) {
      errors.push('Notice Period must be between 0 and 365 days');
    }
  }

  if (emp.status && !['Active', 'Inactive', 'Left', 'Terminated'].includes(emp.status)) {
    errors.push('Status must be Active, Inactive, or Left');
  }

  // 5. Recommended Quality Audit warnings
  if (isBlankOrPlaceholder(emp.project)) warnings.push('Project is blank (Audit critical)');
  if (isBlankOrPlaceholder(emp.site)) warnings.push('Site is blank (Audit critical)');
  if (isBlankOrPlaceholder(emp.category)) warnings.push('Category is blank (defaults to UNSKILLED)');
  if (emp.p_day_wage === undefined) warnings.push('Daily Wage is blank (Audit critical)');

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
