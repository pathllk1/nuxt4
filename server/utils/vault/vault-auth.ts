import crypto from 'crypto'
import type postgres from 'postgres'
import jwt from 'jsonwebtoken'
import {
  createError,
  deleteCookie,
  getCookie,
  getHeader,
  setCookie,
  type H3Event
} from 'h3'
import { getAccessTokenSecret } from '../jwt'

export const VAULT_COOKIE_NAME = 'vault_session'
export const VAULT_SESSION_TTL_SECONDS = 600 // 10 minutes
export const VAULT_RECOVERY_TTL_SECONDS = 300 // 5 minutes

export type VaultSessionScope = 'vault' | 'recovery'

export interface VaultSessionClaims {
  sub: string
  aud: 'vault'
  jti: string
  ver: number
  scope: VaultSessionScope
  ua: string
  iat?: number
  exp?: number
}

const USER_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/

const computeUserAgentHash = (event: H3Event): string => {
  const ua = getHeader(event, 'user-agent') || ''
  return crypto.createHash('sha256').update(ua).digest('hex')
}

/**
 * Resolves the authenticated ERP user's personal `userId` from request context.
 * Strictly isolated from `firmId` so the personal vault works with or without a firm selected.
 */
export const requireVaultOwner = (event: H3Event): string => {
  const ctxUser = event.context.user as { id?: unknown; _id?: unknown } | undefined
  const ctxDoc = event.context.userDoc as { _id?: unknown } | undefined
  const rawId = ctxUser?.id ?? ctxUser?._id ?? ctxDoc?._id
  const userId = typeof rawId === 'string'
    ? rawId.trim()
    : rawId != null
      ? String(rawId).trim()
      : ''

  if (!userId || !USER_ID_REGEX.test(userId)) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      message: 'Authentication required to access personal Password Vault.'
    })
  }

  return userId
}

/**
 * Domain-separated JWT signing secret for Vault session tokens.
 * Uses `VAULT_JWT_SECRET` if configured, otherwise derives a dedicated sub-key via HKDF-SHA256.
 * Never falls back to hardcoded defaults.
 */
export const getVaultJwtSecret = (): string => {
  const explicitSecret = process.env.VAULT_JWT_SECRET
  if (explicitSecret && explicitSecret.trim().length > 0) {
    if (explicitSecret.trim().length < 32) {
      throw new Error('VAULT_JWT_SECRET must be at least 32 characters when specified.')
    }
    return explicitSecret.trim()
  }

  const rootSecret = getAccessTokenSecret()
  const derived = crypto.hkdfSync(
    'sha256',
    Buffer.from(rootSecret, 'utf8'),
    Buffer.from('personal-password-vault-jwt-v1', 'utf8'),
    Buffer.from('vault-session-signing-key', 'utf8'),
    32
  )
  return Buffer.from(derived).toString('hex')
}

const getCookieOptions = (maxAgeSeconds: number) => ({
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/api/vault',
  maxAge: maxAgeSeconds
})

/**
 * Issues a short-lived, HttpOnly, SameSite=Strict Vault session cookie scoped strictly to `/api/vault`.
 */
export const issueVaultSessionCookie = (
  event: H3Event,
  userId: string,
  vaultVersion: number,
  scope: VaultSessionScope = 'vault'
): string => {
  const ttl = scope === 'recovery' ? VAULT_RECOVERY_TTL_SECONDS : VAULT_SESSION_TTL_SECONDS
  const jti = crypto.randomUUID()
  const payload: VaultSessionClaims = {
    sub: userId,
    aud: 'vault',
    jti,
    ver: vaultVersion,
    scope,
    ua: computeUserAgentHash(event)
  }

  const token = jwt.sign(payload, getVaultJwtSecret(), {
    algorithm: 'HS256',
    expiresIn: ttl
  })

  setCookie(event, VAULT_COOKIE_NAME, token, getCookieOptions(ttl))
  return jti
}

/**
 * Clears the Vault session cookie and revokes its `jti` in Supabase PostgreSQL.
 */
export const revokeVaultSessionCookie = async (
  event: H3Event,
  sql?: postgres.Sql<any>
): Promise<void> => {
  const token = getCookie(event, VAULT_COOKIE_NAME)

  if (token && sql) {
    try {
      const decoded = jwt.verify(token, getVaultJwtSecret(), {
        algorithms: ['HS256'],
        audience: 'vault'
      }) as VaultSessionClaims

      if (decoded?.jti && decoded?.sub) {
        const expDate = decoded.exp
          ? new Date(decoded.exp * 1000)
          : new Date(Date.now() + VAULT_SESSION_TTL_SECONDS * 1000)
        await sql`
          INSERT INTO vault_revocations (jti, user_id, expires_at)
          VALUES (${decoded.jti}, ${decoded.sub}, ${expDate})
          ON CONFLICT (jti) DO NOTHING
        `
      }
      await sql`DELETE FROM vault_revocations WHERE expires_at < NOW()`
    } catch {
      // Invalid or expired token still gets cleared from cookie jar below
    }
  }

  deleteCookie(event, VAULT_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/vault'
  })
}

const verifyVaultTokenClaims = async (
  event: H3Event,
  sql: postgres.Sql<any>,
  userId: string,
  expectedScope: VaultSessionScope
): Promise<VaultSessionClaims | null> => {
  const token = getCookie(event, VAULT_COOKIE_NAME)
  if (!token) return null

  let decoded: VaultSessionClaims
  try {
    decoded = jwt.verify(token, getVaultJwtSecret(), {
      algorithms: ['HS256'],
      audience: 'vault',
      subject: userId
    }) as VaultSessionClaims
  } catch {
    return null
  }

  if (
    !decoded ||
    decoded.scope !== expectedScope ||
    !decoded.jti ||
    typeof decoded.ver !== 'number'
  ) {
    return null
  }

  const currentUa = computeUserAgentHash(event)
  if (decoded.ua && decoded.ua !== currentUa) {
    return null
  }

  const revokedRows = await sql`
    SELECT 1 FROM vault_revocations WHERE jti = ${decoded.jti} LIMIT 1
  `
  if (revokedRows.length > 0) {
    return null
  }

  const profileRows = await sql`
    SELECT vault_version FROM vault_profiles WHERE user_id = ${userId} LIMIT 1
  `
  if (profileRows.length === 0 || Number(profileRows[0]?.vault_version) !== decoded.ver) {
    return null
  }

  return decoded
}

/**
 * Checks whether the current caller already holds a valid non-recovery Vault session cookie.
 */
export const hasActiveVaultSession = async (
  event: H3Event,
  sql: postgres.Sql<any>,
  userId: string
): Promise<boolean> => {
  const claims = await verifyVaultTokenClaims(event, sql, userId, 'vault')
  return claims !== null
}

/**
 * Enforces an active, unrevoked, user-bound, version-matched Vault session.
 */
export const requireVaultSession = async (
  event: H3Event,
  sql: postgres.Sql<any>,
  expectedScope: VaultSessionScope = 'vault'
): Promise<{ userId: string; claims: VaultSessionClaims }> => {
  const userId = requireVaultOwner(event)
  const claims = await verifyVaultTokenClaims(event, sql, userId, expectedScope)

  if (!claims) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Vault Locked',
      message: expectedScope === 'recovery'
        ? 'Recovery session is missing or expired. Verify your Recovery Key again.'
        : 'Password Vault is locked or session expired. Unlock with your Master Password.'
    })
  }

  return { userId, claims }
}

/**
 * Rejects attempts when an account lockout window is still active.
 */
export const assertVaultNotLocked = (lockedUntilRaw: unknown): void => {
  if (!lockedUntilRaw) return
  const lockedUntil = lockedUntilRaw instanceof Date
    ? lockedUntilRaw
    : new Date(String(lockedUntilRaw))

  if (Number.isFinite(lockedUntil.getTime()) && lockedUntil.getTime() > Date.now()) {
    const retryAfterSec = Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 1000))
    throw createError({
      statusCode: 429,
      statusMessage: 'Too Many Requests',
      message: `Too many failed vault attempts. Try again in ${retryAfterSec} seconds.`,
      data: {
        lockedUntil: lockedUntil.toISOString(),
        retryAfterSec
      }
    })
  }
}

/**
 * Atomically records a failed Master Password or Recovery Key attempt with progressive lockout.
 */
export const recordVaultFailedAttempt = async (
  sql: postgres.Sql<any>,
  userId: string
): Promise<{ failedAttempts: number; lockedUntil: string | null }> => {
  const rows = await sql`
    UPDATE vault_profiles
    SET
      failed_attempts = COALESCE(failed_attempts, 0) + 1,
      locked_until = CASE
        WHEN COALESCE(failed_attempts, 0) + 1 >= 10 THEN NOW() + INTERVAL '60 minutes'
        WHEN COALESCE(failed_attempts, 0) + 1 >= 8 THEN NOW() + INTERVAL '15 minutes'
        WHEN COALESCE(failed_attempts, 0) + 1 >= 5 THEN NOW() + INTERVAL '5 minutes'
        ELSE NULL
      END,
      updated_at = NOW()
    WHERE user_id = ${userId}
    RETURNING failed_attempts, locked_until
  `

  const updated = rows[0]
  return {
    failedAttempts: Number(updated?.failed_attempts || 0),
    lockedUntil: updated?.locked_until ? new Date(updated.locked_until).toISOString() : null
  }
}

/**
 * Resets lockout counters upon successful Master Password or Recovery Key verification.
 */
export const clearVaultLockout = async (
  sql: postgres.Sql<any>,
  userId: string
): Promise<void> => {
  await sql`
    UPDATE vault_profiles
    SET failed_attempts = 0, locked_until = NULL, last_unlocked_at = NOW(), updated_at = NOW()
    WHERE user_id = ${userId}
  `
}
