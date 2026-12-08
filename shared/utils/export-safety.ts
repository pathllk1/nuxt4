export const MAX_ADMIN_EXPORT_ROWS = 5000;

const FORMULA_INJECTION_PREFIX_REGEX = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel injection) on string cells
 * while preserving genuine numbers, booleans, Dates, and explicit Excel formula objects.
 */
export function sanitizeSpreadsheetCell(value: unknown): any {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  if (typeof value === 'boolean' || value instanceof Date) return value;

  // Preserve intentional ExcelJS formula objects { formula: 'SUM(...)' }
  if (typeof value === 'object' && 'formula' in (value as Record<string, unknown>)) {
    return value;
  }

  const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (FORMULA_INJECTION_PREFIX_REGEX.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Applies formula-injection neutralization across an entire array row or plain record.
 */
export function sanitizeSpreadsheetRow<T extends Record<string, unknown> | unknown[]>(row: T): T {
  if (Array.isArray(row)) {
    return row.map((cell) => sanitizeSpreadsheetCell(cell)) as T;
  }
  if (row && typeof row === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      out[k] = sanitizeSpreadsheetCell(v);
    }
    return out as T;
  }
  return row;
}

function escapeCsvField(value: unknown): string {
  const safe = sanitizeSpreadsheetCell(value);
  const str = safe instanceof Date ? safe.toISOString() : String(safe ?? '');
  const escaped = str.replace(/"/g, '""');
  return /[",\r\n]/.test(escaped) ? `"${escaped}"` : escaped;
}

/**
 * Serializes headers and rows into RFC-4180 CSV with formula-injection neutralization.
 */
export function serializeCsv(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map((h) => escapeCsvField(h)).join(',');
  const dataLines = rows.map((r) => r.map((cell) => escapeCsvField(cell)).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

/**
 * Sanitizes a download filename to prevent header injection or path traversal.
 */
export function sanitizeExportFilename(rawName: string, fallback = 'export'): string {
  const cleaned = String(rawName || '')
    .replace(/\.\.+/g, '.')
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '');
  return cleaned || fallback;
}

/**
 * Formats a Date or ISO string consistently in Asia/Kolkata (IST) for export headers and timestamps.
 * Empty/nullish inputs return '—' rather than silently defaulting to the current time.
 */
export function formatIstTimestamp(input?: Date | string | number | null): string {
  if (input === null || input === undefined || input === '') return '—';
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return String(input);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date) + ' IST';
}
