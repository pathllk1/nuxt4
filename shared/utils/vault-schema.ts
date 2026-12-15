export const VAULT_CATEGORIES = [
  'GENERAL',
  'BANKING',
  'TAX_PORTAL',
  'CLOUD_DEV',
  'EMAIL_SOCIAL',
  'OTHER',
] as const;

export type VaultCategory = (typeof VAULT_CATEGORIES)[number];

export const VAULT_CATEGORY_LABELS: Record<VaultCategory, string> = {
  GENERAL: 'General',
  BANKING: 'Banking & Finance',
  TAX_PORTAL: 'GST / Govt Portals',
  CLOUD_DEV: 'Cloud & Servers',
  EMAIL_SOCIAL: 'Email & Accounts',
  OTHER: 'Other Secrets',
};

export interface VaultKdfParams {
  algorithm: 'argon2id';
  memoryKib: number;
  iterations: number;
  parallelism: number;
  hashLength: number;
}

export const DEFAULT_VAULT_KDF_PARAMS: VaultKdfParams = {
  algorithm: 'argon2id',
  memoryKib: 65536,
  iterations: 3,
  parallelism: 4,
  hashLength: 32,
};

export interface AesGcmEnvelope {
  v: 1;
  alg: 'AES-256-GCM';
  iv: string; // base64, 12 bytes
  ct: string; // base64 ciphertext + 16-byte GCM tag
}

export interface VaultCustomField {
  label: string;
  value: string;
  hidden?: boolean;
}

export interface DecryptedVaultItemPayload {
  title: string;
  username: string;
  password: string;
  url?: string;
  notes?: string;
  totpSecret?: string;
  customFields?: VaultCustomField[];
}

export interface VaultEncryptedItemRecord {
  id: string;
  category: VaultCategory;
  is_favorite: boolean;
  encrypted_payload: string;
  enc_version: number;
  created_at: string;
  updated_at: string;
}

export interface VaultStatusResponse {
  configured: boolean;
  dbReady: boolean;
  initialized: boolean;
  unlocked: boolean;
  kdfSalt?: string;
  kdfParams?: VaultKdfParams;
  lockedUntil?: string | null;
  failedAttempts?: number;
  vaultVersion?: number;
}

export interface MasterPasswordAssessment {
  ok: boolean;
  score: number; // 0..100
  label: 'Weak' | 'Fair' | 'Strong' | 'Enterprise Grade';
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasDigit: boolean;
    hasSymbol: boolean;
    noWeakPattern: boolean;
  };
  feedback: string | null;
}

const WEAK_SUBSTRINGS = [
  'password',
  '123456',
  'qwerty',
  'admin123',
  'letmein',
  'welcome',
  'pass@123',
  'abc123',
  'iloveyou',
];

export function evaluateMasterPasswordStrength(raw: string): MasterPasswordAssessment {
  const pw = typeof raw === 'string' ? raw : '';
  const minLength = pw.length >= 12;
  const hasUpper = /[A-Z]/.test(pw);
  const hasLower = /[a-z]/.test(pw);
  const hasDigit = /\d/.test(pw);
  const hasSymbol = /[^A-Za-z0-9\s]/.test(pw);
  const lower = pw.toLowerCase();
  const hasRepeatedRun = /(.)\1{3,}/.test(pw);
  const hasWeakSubstr = WEAK_SUBSTRINGS.some(w => lower.includes(w));
  const noWeakPattern = !hasRepeatedRun && !hasWeakSubstr;

  let score = 0;
  if (pw.length >= 8) score += 10;
  if (minLength) score += 20;
  if (pw.length >= 16) score += 15;
  if (hasUpper) score += 12;
  if (hasLower) score += 12;
  if (hasDigit) score += 12;
  if (hasSymbol) score += 14;
  if (noWeakPattern && pw.length > 0) score += 5;
  if (!noWeakPattern) score = Math.min(score, 35);
  score = Math.max(0, Math.min(100, score));

  const ok = minLength && hasUpper && hasLower && hasDigit && hasSymbol && noWeakPattern;
  const label: MasterPasswordAssessment['label'] = !ok
    ? score >= 45
      ? 'Fair'
      : 'Weak'
    : pw.length >= 16
      ? 'Enterprise Grade'
      : 'Strong';

  let feedback: string | null = null;
  if (!minLength) feedback = 'Master password must be at least 12 characters (16+ recommended).';
  else if (!hasUpper || !hasLower) feedback = 'Include both uppercase and lowercase letters.';
  else if (!hasDigit) feedback = 'Include at least one digit (0-9).';
  else if (!hasSymbol) feedback = 'Include at least one special character (!@#$%^&*).';
  else if (!noWeakPattern) feedback = 'Avoid dictionary passwords or 4+ repeated characters.';

  return {
    ok,
    score,
    label,
    checks: { minLength, hasUpper, hasLower, hasDigit, hasSymbol, noWeakPattern },
    feedback,
  };
}

export function isUuidV4(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val)
  );
}

export function isValidBase64String(val: unknown, minDecodedBytes = 1, maxDecodedBytes = 200_000): boolean {
  if (typeof val !== 'string' || !val || val.length > Math.ceil(maxDecodedBytes * 1.4) + 16) return false;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(val) || val.length % 4 !== 0) return false;
  const padLen = val.endsWith('==') ? 2 : val.endsWith('=') ? 1 : 0;
  const decodedBytes = (val.length / 4) * 3 - padLen;
  return decodedBytes >= minDecodedBytes && decodedBytes <= maxDecodedBytes;
}

export function isValidVerifierInput(val: unknown): val is string {
  // Base64-encoded 32-byte HKDF verifier derived client-side (44 chars)
  return isValidBase64String(val, 32, 64);
}

export function isValidAesGcmEnvelopeString(raw: unknown, maxBytes = 128_000): boolean {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > maxBytes) return false;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return false;
    if (parsed.v !== 1 || parsed.alg !== 'AES-256-GCM') return false;
    // 12-byte IV, ciphertext + 16-byte tag (>= 16 bytes)
    return isValidBase64String(parsed.iv, 12, 16) && isValidBase64String(parsed.ct, 16, maxBytes);
  } catch {
    return false;
  }
}

export function sanitizeVaultCategory(raw: unknown): VaultCategory {
  if (typeof raw === 'string' && (VAULT_CATEGORIES as readonly string[]).includes(raw)) {
    return raw as VaultCategory;
  }
  return 'GENERAL';
}

export interface PasswordGeneratorOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  digits: boolean;
  symbols: boolean;
  avoidAmbiguous?: boolean;
}

export function generateStrongPassword(opts: PasswordGeneratorOptions): string {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.getRandomValues) {
    throw new Error('Cryptographically secure random generator is unavailable in this environment');
  }

  const filterAmbiguous = (s: string) => (opts.avoidAmbiguous ? s.replace(/[0O1lI]/g, '') : s);
  const pools: string[] = [];
  if (opts.uppercase) pools.push(filterAmbiguous('ABCDEFGHJKLMNPQRSTUVWXYZIO'));
  if (opts.lowercase) pools.push(filterAmbiguous('abcdefghijkmnpqrstuvwxyzlo'));
  if (opts.digits) pools.push(filterAmbiguous('2345678901'));
  if (opts.symbols) pools.push('!@#$%^&*-_=+?');

  if (pools.length === 0) {
    pools.push('abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789');
  }

  const targetLen = Math.max(12, Math.min(64, Math.floor(opts.length || 20)));
  const combined = pools.join('');

  const pickUniform = (charset: string): string => {
    const limit = Math.floor(256 / charset.length) * charset.length;
    const buf = new Uint8Array(1);
    while (true) {
      cryptoObj.getRandomValues(buf);
      const b = buf[0]!;
      if (b < limit) return charset[b % charset.length]!;
    }
  };

  // Guarantee at least 1 character from each enabled pool
  const chars: string[] = pools.map(p => pickUniform(p));
  while (chars.length < targetLen) {
    chars.push(pickUniform(combined));
  }

  // Fisher-Yates shuffle using CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const limit = Math.floor(256 / (i + 1)) * (i + 1);
    const buf = new Uint8Array(1);
    let r = 0;
    while (true) {
      cryptoObj.getRandomValues(buf);
      if (buf[0]! < limit) {
        r = buf[0]! % (i + 1);
        break;
      }
    }
    const tmp = chars[i]!;
    chars[i] = chars[r]!;
    chars[r] = tmp;
  }

  return chars.join('');
}
