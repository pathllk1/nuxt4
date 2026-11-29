import { createError, getHeader, type H3Event } from 'h3';
import type postgres from 'postgres';
import User from '../models/User';
import { connectDB } from '../plugins/mongodb';
import { connectPostgres, getSql } from './pg.config';
import { ensureTelegramPgTables } from './pg-telegram-schema';
import {
  ALLOWED_DOCUMENT_NOTIFICATION_GRADES,
  getEligibleUserFirmIds,
  safeEqual,
} from './telegram-pure';

/**
 * Resolves the secret from runtimeConfig or process.env fallback.
 */
function resolveConfigSecret(runtimeVal: unknown, envName: string): string {
  if (typeof runtimeVal === 'string' && runtimeVal.trim().length > 0) {
    return runtimeVal.trim();
  }
  const envVal = process.env[envName];
  return typeof envVal === 'string' ? envVal.trim() : '';
}

/**
 * Rejects cron requests unless Authorization: Bearer <CRON_SECRET> matches in constant time.
 */
export function assertCronAuth(event: H3Event): void {
  const config = useRuntimeConfig();
  const expectedSecret = resolveConfigSecret(config.cronSecret, 'CRON_SECRET');
  const authHeader = getHeader(event, 'authorization') || '';

  if (!expectedSecret || !safeEqual(authHeader, `Bearer ${expectedSecret}`)) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized cron request',
    });
  }
}

/**
 * Rejects webhook requests unless X-Telegram-Bot-Api-Secret-Token matches TELEGRAM_WEBHOOK_SECRET.
 */
export function assertTelegramWebhookSecret(event: H3Event): void {
  const config = useRuntimeConfig();
  const expectedSecret = resolveConfigSecret(config.telegramWebhookSecret, 'TELEGRAM_WEBHOOK_SECRET');
  const receivedSecret = getHeader(event, 'x-telegram-bot-api-secret-token') || '';

  if (!expectedSecret || !safeEqual(receivedSecret, expectedSecret)) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized Telegram webhook',
    });
  }
}

export interface AuthenticatedTelegramUser {
  userId: string;
  name: string;
  email: string;
  role: string;
  eligibleFirmIds: string[];
}

/**
 * Resolves the currently logged-in user from auth.global.ts context (NEVER from request body).
 * Ensures account is active, unlocked, and authorized for back-office document notifications.
 */
export async function requireTelegramEligibleUser(event: H3Event): Promise<AuthenticatedTelegramUser> {
  const userId = String(event.context.user?.id || event.context.user?._id || '');
  if (!userId) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized: Please log in first.',
    });
  }

  await connectDB();
  const userDoc: any = event.context.userDoc || await User.findById(userId).lean();
  if (!userDoc) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized: User account not found.',
    });
  }

  if (userDoc.isAccountLocked) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Forbidden: User account is locked.',
    });
  }

  if (userDoc.role !== 'superadmin' && userDoc.status !== 'active') {
    throw createError({
      statusCode: 403,
      statusMessage: 'Forbidden: User account is not active.',
    });
  }

  const eligibleFirmIds = getEligibleUserFirmIds(userDoc);
  if (userDoc.role !== 'superadmin' && eligibleFirmIds.length === 0) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Forbidden: Telegram document notifications are restricted to back-office firm users.',
    });
  }

  return {
    userId: String(userDoc._id),
    name: String(userDoc.name || 'User'),
    email: String(userDoc.email || ''),
    role: String(userDoc.role || 'standard'),
    eligibleFirmIds,
  };
}

/**
 * Returns an initialized PostgreSQL client with Telegram tables guaranteed to exist.
 */
export async function requireTelegramSql(): Promise<postgres.Sql<any>> {
  let sql = getSql();
  if (!sql) {
    sql = await connectPostgres();
  }
  if (!sql) {
    throw createError({
      statusCode: 530,
      statusMessage: 'PostgreSQL connection not available',
    });
  }
  await ensureTelegramPgTables(sql);
  return sql;
}
