/**
 * Canonical Isomorphic Date Formatting Utility (dd-mm-yyyy)
 *
 * Single source of truth for both Vue frontend (`app/`) and Nitro backend (`server/`).
 * Guarantees:
 * - Uniform `dd-mm-yyyy` display across UI, PDFs, and Excel exports
 * - Zero SSR/CSR hydration mismatch (independent of browser/server locale)
 * - Zero off-by-one UTC timezone shifts on date-only strings or IST timestamps
 *
 * NOTE: Internal storage, HTML `<input type="date">`, API query params, and
 * financial-year math continue to use ISO `YYYY-MM-DD`.
 */

export const IST_TIMEZONE = 'Asia/Kolkata';

export type DateInput = Date | string | number | null | undefined;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidCalendarParts(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

function formatPartsInIst(d: Date): { day: string; month: string; year: string } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(d);

  const day = parts.find((p) => p.type === 'day')?.value || pad2(d.getUTCDate());
  const month = parts.find((p) => p.type === 'month')?.value || pad2(d.getUTCMonth() + 1);
  const year = parts.find((p) => p.type === 'year')?.value || String(d.getUTCFullYear());
  return { day, month, year };
}

/**
 * Format any date string, Date object, or epoch timestamp as `dd-mm-yyyy`.
 *
 * Examples:
 * - `"2026-12-13"` -> `"13-12-2026"`
 * - `"2026-12-12T19:00:00.000Z"` (00:30 IST on Dec 13) -> `"13-12-2026"`
 * - `"13/12/2026"` or `"13-12-2026"` -> `"13-12-2026"`
 * - `null` / `""` / invalid -> `fallback` (default `""`)
 */
export function formatDate(input: DateInput, fallback: string = ''): string {
  if (input === null || input === undefined) return fallback;

  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return fallback;
    const { day, month, year } = formatPartsInIst(input);
    return `${day}-${month}-${year}`;
  }

  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return fallback;
    const d = new Date(input);
    if (Number.isNaN(d.getTime())) return fallback;
    const { day, month, year } = formatPartsInIst(d);
    return `${day}-${month}-${year}`;
  }

  const s = String(input).trim();
  if (!s) return fallback;

  // 1. Literal ISO calendar date or naive midnight without timezone offset: YYYY-MM-DD[T00:00:00[.000]]
  const isoLiteralMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ]00:00:00(?:\.0+)?)?$/);
  if (isoLiteralMatch) {
    const year = Number(isoLiteralMatch[1]);
    const month = Number(isoLiteralMatch[2]);
    const day = Number(isoLiteralMatch[3]);
    if (isValidCalendarParts(year, month, day)) {
      return `${pad2(day)}-${pad2(month)}-${year}`;
    }
    return fallback;
  }

  // 2. Already Indian DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (isValidCalendarParts(year, month, day)) {
      return `${pad2(day)}-${pad2(month)}-${year}`;
    }
  }

  // 3. Full ISO timestamp or JS Date string
  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime())) return fallback;

  const { day, month, year } = formatPartsInIst(parsed);
  return `${day}-${month}-${year}`;
}

/**
 * Format a date/timestamp as `dd-mm-yyyy, hh:mm AM/PM` (in IST).
 */
export function formatDateTime(
  input: DateInput,
  fallback: string = '',
  options: { includeSeconds?: boolean; hour12?: boolean } = {}
): string {
  if (input === null || input === undefined || input === '') return fallback;

  const datePart = formatDate(input, '');
  if (!datePart) return fallback;

  let d: Date;
  if (input instanceof Date) {
    d = input;
  } else if (typeof input === 'number') {
    d = new Date(input);
  } else {
    const s = String(input).trim();
    // If date-only string was provided, return datePart without fabricating a time
    if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(s) || /^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/.test(s)) {
      return datePart;
    }
    d = new Date(s);
  }

  if (Number.isNaN(d.getTime())) return datePart;

  const { includeSeconds = false, hour12 = true } = options;
  const timePart = new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
    hour12,
  })
    .format(d)
    .replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());

  return `${datePart}, ${timePart}`;
}

/**
 * Format only the time portion in IST (e.g. `"02:42 PM"`).
 */
export function formatTimeOnly(
  input: DateInput,
  fallback: string = '',
  options: { includeSeconds?: boolean; hour12?: boolean } = {}
): string {
  if (input === null || input === undefined || input === '') return fallback;
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return fallback;

  const { includeSeconds = false, hour12 = true } = options;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
    hour12,
  })
    .format(d)
    .replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());
}

/**
 * Format a date range cleanly using `dd-mm-yyyy` for reports and UI subtitles.
 */
export function formatDateRange(
  from?: DateInput,
  to?: DateInput,
  emptyLabel: string = 'All Time'
): string {
  const fromStr = formatDate(from, '');
  const toStr = formatDate(to, '');
  if (fromStr && toStr) return `${fromStr} to ${toStr}`;
  if (fromStr) return `From ${fromStr}`;
  if (toStr) return `Up to ${toStr}`;
  return emptyLabel;
}
