/**
 * Server-side Date Formatting Helpers for PDF & Excel Exports
 *
 * Uses `shared/utils/date-format.ts` directly without re-exporting its
 * auto-imported identifiers (preventing Nitro duplicate-import warnings).
 */
import { formatDateTime, formatDate } from '~~/shared/utils/date-format';

/**
 * Current IST export timestamp string (`dd-mm-yyyy, hh:mm AM/PM`).
 */
export function formatExportTimestamp(now: Date = new Date()): string {
  return formatDateTime(now, '');
}

/**
 * Current IST export date string (`dd-mm-yyyy`).
 */
export function formatExportToday(now: Date = new Date()): string {
  return formatDate(now, '');
}
