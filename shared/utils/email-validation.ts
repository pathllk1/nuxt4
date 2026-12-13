export const EMAIL_REGEX = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

/**
 * Normalizes a candidate email string (trims whitespace, lowercases).
 * Returns null if empty or not a string.
 */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Validates an email address and blocks header-injection characters.
 */
export function isValidEmail(value: unknown): boolean {
  const email = normalizeEmail(value);
  if (!email) return false;
  if (email.length > 254) return false;
  if (/[\r\n\0]/.test(email)) return false;
  const atIdx = email.indexOf('@');
  if (atIdx <= 0 || atIdx > 64) return false;
  return EMAIL_REGEX.test(email);
}

/**
 * Parses a comma/semicolon-separated string or array of emails into
 * unique, normalized, valid email addresses.
 */
export function parseValidEmailList(input: unknown): string[] {
  const rawItems: string[] = [];
  if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item === 'string') {
        rawItems.push(...item.split(/[;,]/));
      } else if (item && typeof item === 'object' && typeof (item as any).address === 'string') {
        rawItems.push((item as any).address);
      }
    }
  } else if (typeof input === 'string') {
    rawItems.push(...input.split(/[;,]/));
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of rawItems) {
    const normalized = normalizeEmail(raw);
    if (normalized && isValidEmail(normalized) && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

/**
 * Resolves the primary valid email from a Party, populated Bill.partyId,
 * COA account, or GST location list.
 */
export function resolveEntityEmail(entity: any): string | null {
  if (!entity || typeof entity !== 'object') return null;

  const directCandidates = [
    entity.email,
    entity.partyEmail,
    entity.partyId && typeof entity.partyId === 'object' ? entity.partyId.email : null,
  ];

  for (const candidate of directCandidates) {
    const normalized = normalizeEmail(candidate);
    if (normalized && isValidEmail(normalized)) {
      return normalized;
    }
  }

  const locations = Array.isArray(entity.gstLocations)
    ? entity.gstLocations
    : (entity.partyId && typeof entity.partyId === 'object' && Array.isArray(entity.partyId.gstLocations)
        ? entity.partyId.gstLocations
        : []);

  const primaryLoc = locations.find((l: any) => l?.isPrimary && isValidEmail(l?.email));
  if (primaryLoc) return normalizeEmail(primaryLoc.email);

  const anyLoc = locations.find((l: any) => isValidEmail(l?.email));
  if (anyLoc) return normalizeEmail(anyLoc.email);

  return null;
}
