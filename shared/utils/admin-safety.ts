const FORBIDDEN_SQL_KEYWORD_REGEX =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|REPLACE|GRANT|REVOKE|COPY|EXECUTE|EXEC|CALL|DO|VACUUM|REINDEX|CLUSTER|LOCK|COMMENT|SECURITY|SET\s+ROLE|RESET\s+ROLE)\b/i;

/**
 * Strips SQL comments and string literals, checks for a single statement,
 * and ensures the query is strictly read-only (SELECT, WITH, EXPLAIN, SHOW).
 */
export function isReadOnlySqlQuery(rawQuery: string): { allowed: boolean; reason?: string } {
  const input = String(rawQuery || '').trim();
  if (!input) {
    return { allowed: false, reason: 'Query string cannot be empty.' };
  }

  // Strip block comments /* ... */ and line comments -- ...
  let stripped = input
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .trim();

  // Strip single-quoted and double-quoted literals before checking keywords/semicolons
  const withoutStrings = stripped
    .replace(/'(?:''|[^'])*'/g, "''")
    .replace(/"(?:""|[^"])*"/g, '""');

  // Allow optional single trailing semicolon, disallow multiple statements
  const noTrailingSemi = withoutStrings.replace(/;\s*$/, '').trim();
  if (noTrailingSemi.includes(';')) {
    return { allowed: false, reason: 'Multiple SQL statements are not allowed in read-only mode.' };
  }

  const firstToken = noTrailingSemi.split(/\s+/)[0]?.toUpperCase() || '';
  if (!['SELECT', 'WITH', 'EXPLAIN', 'SHOW'].includes(firstToken)) {
    return {
      allowed: false,
      reason: `Read-only mode only permits SELECT, WITH, EXPLAIN, or SHOW queries (got "${firstToken || 'EMPTY'}").`,
    };
  }

  if (FORBIDDEN_SQL_KEYWORD_REGEX.test(noTrailingSemi)) {
    return {
      allowed: false,
      reason: 'Write, DDL, or privilege-altering SQL keywords are blocked in read-only mode. Unlock Write Mode to execute mutations.',
    };
  }

  return { allowed: true };
}

const SENSITIVE_KEY_PATTERNS = [
  /password/i,
  /secret/i,
  /token/i,
  /apikey/i,
  /api_key/i,
  /^pan$/i,
  /pan_?number/i,
  /aadhaar/i,
  /account_?number/i,
  /^ifsc/i,
  /fingerprint/i,
  /session/i,
];

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERNS.some((rx) => rx.test(key));
}

function redactValue(key: string, val: unknown): unknown {
  if (val === null || val === undefined) return val;

  if (isSensitiveKey(key)) {
    const str = String(val);
    if (!str) return '';
    if (str.length <= 4) return '****';
    return `${'*'.repeat(Math.min(8, str.length - 4))}${str.slice(-4)}`;
  }

  if (typeof val === 'string' && val.startsWith('data:') && val.length > 120) {
    return `[REDACTED_DATA_URL:${val.length}_chars]`;
  }

  if (Buffer.isBuffer(val) || ArrayBuffer.isView(val)) {
    return `[BINARY:${val.byteLength}_bytes]`;
  }

  // Preserve MongoDB BSON primitives (ObjectId, Decimal128, Long, UUID) as readable strings
  if (typeof val === 'object' && '_bsontype' in (val as Record<string, unknown>)) {
    return String(val);
  }

  if (Array.isArray(val)) {
    return val.map((item) => {
      if (item && typeof item === 'object') {
        if ('_bsontype' in (item as Record<string, unknown>)) return String(item);
        if (!(item instanceof Date)) return redactRecord(item as Record<string, unknown>);
      }
      return item;
    });
  }

  if (typeof val === 'object' && !(val instanceof Date)) {
    return redactRecord(val as Record<string, unknown>);
  }

  return val;
}

function redactRecord(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = redactValue(k, v);
  }
  return out;
}

/**
 * Redacts PII, credentials, tokens, and inline base64 blobs from database sample rows
 * before previewing or sending them to external AI providers.
 */
export function redactSensitiveFields<T>(rows: T[]): T[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    if (row && typeof row === 'object') {
      return redactRecord(row as unknown as Record<string, unknown>) as unknown as T;
    }
    return row;
  });
}
