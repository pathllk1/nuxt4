export const BUSINESS_TYPE_OPTIONS: string[] = [
  'Private Limited',
  'Public Limited',
  'Partnership',
  'LLP',
  'Proprietorship',
  'HUF',
  'Trust / Society',
  'Government / PSU',
  'Other',
];

export const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
};

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[0-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function isValidGstinFormat(gstin: string): boolean {
  return GSTIN_REGEX.test(String(gstin || '').trim().toUpperCase());
}

export function isValidPanFormat(pan: string): boolean {
  return PAN_REGEX.test(String(pan || '').trim().toUpperCase());
}

export function isValidIfscFormat(ifsc: string): boolean {
  return IFSC_REGEX.test(String(ifsc || '').trim().toUpperCase());
}

export function derivePanFromGstin(gstin: string): string {
  const clean = String(gstin || '').trim().toUpperCase();
  if (clean.length < 12) return '';
  const candidate = clean.substring(2, 12);
  return PAN_REGEX.test(candidate) ? candidate : candidate;
}

export function deriveStateFromGstin(gstin: string): { stateCode: string; stateName: string } {
  const clean = String(gstin || '').trim().toUpperCase();
  if (clean.length < 2 || !/^\d{2}/.test(clean)) {
    return { stateCode: '', stateName: '' };
  }
  const stateCode = clean.substring(0, 2);
  return {
    stateCode,
    stateName: GST_STATE_CODES[stateCode] || '',
  };
}

/**
 * Normalizes diverse GST portal constitution strings into BUSINESS_TYPE_OPTIONS.
 */
export function normalizeBusinessType(raw: unknown): string {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'Private Limited';
  if (s.includes('private limited') || s.includes('pvt ltd') || s.includes('pvt. ltd')) return 'Private Limited';
  if (s.includes('public limited')) return 'Public Limited';
  if (s.includes('limited liability partnership') || s === 'llp') return 'LLP';
  if (s.includes('partnership')) return 'Partnership';
  if (s.includes('proprietor')) return 'Proprietorship';
  if (s.includes('hindu undivided') || s === 'huf') return 'HUF';
  if (s.includes('trust') || s.includes('society') || s.includes('association')) return 'Trust / Society';
  if (s.includes('government') || s.includes('psu') || s.includes('local authority') || s.includes('statutory')) {
    return 'Government / PSU';
  }
  const exact = BUSINESS_TYPE_OPTIONS.find((opt) => opt.toLowerCase() === s);
  return exact || 'Other';
}

/**
 * Generates a clean uppercase tenant code suggestion from a firm display name.
 */
export function suggestFirmCode(name: string): string {
  const cleaned = String(name || '')
    .toUpperCase()
    .replace(/\b(PVT|PRIVATE|LTD|LIMITED|LLP|CO|COMPANY|INC|ENTERPRISES|SOLUTIONS|INDIA)\b/g, ' ')
    .replace(/[^A-Z0-9\s]/g, ' ')
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) {
    return `${words[0]!.slice(0, 6)}01`;
  }
  const initials = words.map((w) => w[0]).join('').slice(0, 4);
  const firstPart = words[0]!.slice(0, 4);
  const stem = firstPart.length >= 3 ? firstPart : initials;
  return `${stem}01`;
}

const ALLOWED_FIRM_FIELDS = new Set([
  'name',
  'legal_name',
  'code',
  'description',
  'country',
  'phone_number',
  'secondary_phone',
  'email',
  'website',
  'business_type',
  'industry_type',
  'establishment_year',
  'employee_count',
  'registration_number',
  'registration_date',
  'cin_number',
  'pan_number',
  'tax_id',
  'vat_number',
  'bank_account_number',
  'bank_name',
  'bank_branch',
  'ifsc_code',
  'payment_terms',
  'status',
  'license_numbers',
  'insurance_details',
  'currency',
  'timezone',
  'fiscal_year_start',
  'invoice_prefix',
  'quote_prefix',
  'po_prefix',
  'logo_url',
  'invoice_template',
  'enable_e_invoice',
  'locations',
]);

/**
 * Filters a raw request body to only persistable Firm schema fields,
 * preventing computed fields (_id, memberCount, owner, admin_account, etc.)
 * from leaking into MongoDB $set updates.
 */
export function pickAllowedFirmFields(raw: Record<string, any> | null | undefined): Record<string, any> {
  const out: Record<string, any> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, val] of Object.entries(raw)) {
    if (ALLOWED_FIRM_FIELDS.has(key) && val !== undefined) {
      out[key] = val;
    }
  }
  if (typeof out.pan_number === 'string') out.pan_number = out.pan_number.trim().toUpperCase();
  if (typeof out.cin_number === 'string') out.cin_number = out.cin_number.trim().toUpperCase();
  if (typeof out.ifsc_code === 'string') out.ifsc_code = out.ifsc_code.trim().toUpperCase();
  if (typeof out.code === 'string') out.code = out.code.trim().toUpperCase();
  if (typeof out.name === 'string') out.name = out.name.trim();
  if (typeof out.legal_name === 'string') out.legal_name = out.legal_name.trim();
  return out;
}
