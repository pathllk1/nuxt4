import { timingSafeEqual } from 'node:crypto';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Only Back-Office grades are eligible to receive firm-level document expiry alerts.
 * Site Supervisors and Subcontractors are intentionally excluded for least-privilege isolation.
 */
export const ALLOWED_DOCUMENT_NOTIFICATION_GRADES = new Set([
  'Owner',
  'Admin',
  'Manager',
  'Staff',
]);

/**
 * Ordered from smallest (most urgent) to largest daysBefore so catch-up picks the right tier.
 */
export const REMINDER_TIERS = [
  { daysBefore: 0, tier: '0d' },
  { daysBefore: 1, tier: '1d' },
  { daysBefore: 7, tier: '7d' },
  { daysBefore: 30, tier: '30d' },
] as const;

export type ReminderTierCode = (typeof REMINDER_TIERS)[number]['tier'] | `ovd-${string}`;

/**
 * Constant-time string comparison. Returns false if either input is missing/empty.
 */
export function safeEqual(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Extracts firm IDs on a MongoDB User document where the user holds a back-office grade.
 */
export function getEligibleUserFirmIds(userDoc: any): string[] {
  if (!userDoc || !Array.isArray(userDoc.firms)) return [];
  const firmIds: string[] = [];

  for (const entry of userDoc.firms) {
    if (!entry?.firm) continue;
    const grade = String(entry.grade || 'Staff');
    if (!ALLOWED_DOCUMENT_NOTIFICATION_GRADES.has(grade)) continue;
    const rawId = entry.firm?._id ? String(entry.firm._id) : String(entry.firm);
    if (rawId && !firmIds.includes(rawId)) {
      firmIds.push(rawId);
    }
  }

  return firmIds;
}

/**
 * Escapes HTML special characters for Telegram HTML parse_mode.
 */
export function escapeTelegramHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Splits a list of self-contained HTML blocks into Telegram messages strictly under `limit` (default 4000, max 4096).
 * Never slices inside an HTML tag.
 */
export function splitTelegramBlocks(
  blocks: string[],
  options: { header?: string; footer?: string; limit?: number } = {}
): string[] {
  const limit = Math.min(Math.max(options.limit ?? 4000, 500), 4096);
  const header = options.header ? `${options.header}\n\n` : '';
  const footer = options.footer ? `\n\n${options.footer}` : '';

  if (blocks.length === 0) {
    const single = `${header}${footer}`.trim();
    return single ? [single] : [];
  }

  const messages: string[] = [];
  let current = header;

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i] ?? '';
    const sep = current && !current.endsWith('\n\n') ? '\n' : '';
    const candidate = `${current}${sep}${block}`;

    if (candidate.length + footer.length > limit && current.trim().length > 0 && current !== header) {
      messages.push(current.trimEnd());
      current = block;
    } else {
      current = candidate;
    }
  }

  if (current.trim().length > 0) {
    const withFooter = `${current}${footer}`;
    if (withFooter.length <= limit) {
      messages.push(withFooter.trimEnd());
    } else {
      messages.push(current.trimEnd());
      if (footer.trim()) {
        messages.push(footer.trim());
      }
    }
  }

  return messages;
}

/**
 * Returns today's calendar date as YYYY-MM-DD in the configured timezone (e.g., Asia/Kolkata).
 */
export function getTodayYmdInTimezone(timeZone = 'Asia/Kolkata', now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Adds `days` calendar days to a YYYY-MM-DD string using pure UTC date math.
 */
export function addDaysToYmd(ymd: string, days: number): string {
  const date = new Date(`${ymd}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Returns integer calendar-day difference: targetYmd - baseYmd.
 */
export function diffDaysYmd(targetYmd: string, baseYmd: string): number {
  const targetMs = new Date(`${targetYmd}T00:00:00.000Z`).getTime();
  const baseMs = new Date(`${baseYmd}T00:00:00.000Z`).getTime();
  return Math.round((targetMs - baseMs) / DAY_MS);
}

/**
 * Returns ISO-8601 week key for weekly overdue reminders, e.g. "ovd-2026-W48".
 */
export function getIsoWeekKey(ymd: string): `ovd-${string}` {
  const date = new Date(`${ymd}T00:00:00.000Z`);
  const dayNum = date.getUTCDay() || 7; // Mon=1 .. Sun=7
  date.setUTCDate(date.getUTCDate() + 4 - dayNum); // Nearest Thursday
  const isoYear = date.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
  return `ovd-${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Catch-up tier selection:
 * - For upcoming/today docs (daysLeft >= 0): smallest reminder tier >= daysLeft.
 * - For already-expired open docs (daysLeft < 0): weekly overdue tier ("ovd-YYYY-Www").
 */
export function pickReminderTier(daysLeft: number, todayYmd?: string): { tier: ReminderTierCode } | undefined {
  if (daysLeft < 0) {
    if (!todayYmd) return undefined;
    return { tier: getIsoWeekKey(todayYmd) };
  }
  return REMINDER_TIERS.find((t) => t.daysBefore >= daysLeft);
}

export function formatDaysLeftLabel(daysLeft: number): string {
  if (daysLeft < 0) {
    const overdueDays = Math.abs(daysLeft);
    return `Expired ${overdueDays} day${overdueDays === 1 ? '' : 's'} ago`;
  }
  if (daysLeft === 0) return 'Expires TODAY';
  if (daysLeft === 1) return 'Expires TOMORROW';
  return `Expires in ${daysLeft} days`;
}
