/**
 * Formats the current YYYY-MM calendar month in the requested timezone.
 */
function getCurrentYearMonthInTimezone(timeZone = 'Asia/Kolkata'): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  if (!year || !month) {
    return new Date().toISOString().slice(0, 7);
  }
  return `${year}-${month}`;
}

/**
 * Parses common boolean query parameter flags ('1', 'true', 'yes').
 */
export function parseCronBoolFlag(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  if (typeof value !== 'string') return false;
  const normalized = value.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

/**
 * Validates and clamps an integer query option within [min, max].
 */
export function parseCronInt(value: unknown, fallback: number, min: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(Math.max(Math.trunc(num), min), max);
}

/**
 * Resolves the target YYYY-MM string in the given timezone, or validates an explicit override.
 */
export function resolveRetainerTargetMonth(overrideMonth: unknown, timeZone = 'Asia/Kolkata'): string {
  if (typeof overrideMonth === 'string' && overrideMonth.trim()) {
    const trimmed = overrideMonth.trim();
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed)) {
      throw new Error('Invalid month format. Expected YYYY-MM.');
    }
    return trimmed;
  }

  return getCurrentYearMonthInTimezone(timeZone);
}

/**
 * Determines whether a recurring template with a given frequency is due in targetMonth (YYYY-MM).
 * Supported frequencies:
 * - monthly (or empty/unknown): every month
 * - quarterly: Jan (01), Apr (04), Jul (07), Oct (10)
 * - half_yearly / semiannual: Jan (01), Jul (07)
 * - yearly / annual: Jan (01)
 */
export function isTemplateDueForMonth(frequency: unknown, targetMonth: string): boolean {
  const monthPart = Number(targetMonth.split('-')[1]);
  if (!Number.isInteger(monthPart) || monthPart < 1 || monthPart > 12) {
    return false;
  }

  const normalized = String(frequency || 'monthly').trim().toLowerCase().replace(/[\s-]+/g, '_');

  switch (normalized) {
    case 'quarterly':
      return monthPart === 1 || monthPart === 4 || monthPart === 7 || monthPart === 10;
    case 'half_yearly':
    case 'semiannual':
    case 'semi_annual':
      return monthPart === 1 || monthPart === 7;
    case 'yearly':
    case 'annual':
    case 'annually':
      return monthPart === 1;
    case 'monthly':
    case '':
    default:
      return true;
  }
}

/**
 * Builds a deterministic fingerprint for deduplicating monthly retainer work generation.
 */
export function buildRetainerWorkKey(clientId: number | string, workType: string, dateAssigned: string): string {
  return `${String(clientId)}::${String(workType || '').trim().toLowerCase()}::${dateAssigned}`;
}

/**
 * Formats an INR currency amount compactly for Telegram watchdog digests.
 */
export function formatInrAmount(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(safe);
}
