import GstinCache, { CACHE_TTL_DAYS } from '../models/GstinCache';
import { extractGstDetails } from './accounting/gst-address-helper';
import {
  GSTIN_REGEX,
  GstinValidationError,
  cacheGstinInRedis,
  getGstinFromRedis,
  normalizeGstPortalPayload,
  verifyGstPortalWithCaptcha,
} from './gst-portal';

export interface GstinLookupResult {
  success: boolean;
  data?: any;
  cached?: boolean;
  stale?: boolean;
  source?: string;
  cached_at?: string;
  requires_captcha?: boolean;
  gstin?: string;
  message?: string;
}

/**
 * Extract denormalized fields from GST payload for MongoDB cache indexing.
 */
function extractDenormalized(rawData: any, gstin: string) {
  const details = extractGstDetails(rawData, gstin);
  return {
    tradeName: details.tradeName,
    legalName: details.legalName,
    status: details.status,
    state: details.state,
  };
}

/**
 * Cache-first GSTIN lookup across Upstash Redis and MongoDB GstinCache.
 *
 * Flow:
 * 1. Validate 15-character GSTIN format
 * 2. Check L1 Upstash Redis cache (unless forceRefresh)
 * 3. Check L2 MongoDB GstinCache (unless forceRefresh); warm L1 Redis on hit
 * 4. On cache miss (or forceRefresh) → return `{ success: false, requires_captcha: true, gstin }`
 *    so the client prompts for a live Official GST Portal CAPTCHA.
 */
export async function lookupGstinWithCache(
  gstin: string,
  forceRefresh: boolean = false
): Promise<GstinLookupResult> {
  const normalizedGstin = (gstin || '').trim().toUpperCase();

  // 1. Validate format
  if (!normalizedGstin || normalizedGstin.length !== 15) {
    throw new GstinValidationError('GSTIN must be exactly 15 characters');
  }
  if (!GSTIN_REGEX.test(normalizedGstin)) {
    throw new GstinValidationError('Invalid GSTIN format');
  }

  if (!forceRefresh) {
    // 2. L1 Upstash Redis cache (cross-firm, zero CAPTCHA)
    const redisCached = await getGstinFromRedis(normalizedGstin);
    if (redisCached) {
      const normalized = normalizeGstPortalPayload(redisCached, normalizedGstin, 'upstash_redis');
      return {
        success: true,
        data: normalized,
        cached: true,
        source: 'upstash_redis',
        cached_at: redisCached.cached_at,
      };
    }

    // 3. L2 MongoDB GstinCache
    try {
      const cached = await GstinCache.findOne({ gstin: normalizedGstin });
      if (cached) {
        const now = new Date();
        const isFresh = cached.expiresAt > now;

        if (isFresh) {
          await GstinCache.updateOne(
            { _id: cached._id },
            { $inc: { fetchCount: 1 }, $set: { lastAccessedAt: now } }
          ).catch(() => {});

          const rawPayload = cached.rawData?.data || cached.rawData?.result || cached.rawData;
          const normalized = normalizeGstPortalPayload(rawPayload, normalizedGstin, 'mongodb_cache');
          await cacheGstinInRedis(normalizedGstin, normalized);

          return {
            success: true,
            data: normalized,
            cached: true,
            source: 'mongodb_cache',
            cached_at: cached.fetchedAt?.toISOString?.(),
          };
        }
      }
    } catch (dbErr) {
      console.warn(`[GST_CACHE] MongoDB cache check failed for ${normalizedGstin}:`, dbErr);
    }
  }

  // 4. Cache miss or force refresh -> request live GST Portal CAPTCHA
  return {
    success: false,
    requires_captcha: true,
    gstin: normalizedGstin,
    message: 'Live GST Portal CAPTCHA verification required.',
  };
}

/**
 * Verify a GSTIN against the Official GST Portal using a human-solved CAPTCHA,
 * then persist into both MongoDB GstinCache and Upstash Redis.
 */
export async function verifyAndCacheGstinWithCaptcha(
  gstin: string,
  captcha: string,
  captchaToken: string
): Promise<GstinLookupResult> {
  const normalizedGstin = (gstin || '').trim().toUpperCase();
  const { normalized, rawData } = await verifyGstPortalWithCaptcha(
    normalizedGstin,
    captcha,
    captchaToken
  );

  await upsertGstinCache(normalizedGstin, rawData, 'gst_portal').catch((err) => {
    console.error(`[GST_CACHE] Failed to persist MongoDB cache for ${normalizedGstin}:`, err);
  });

  return {
    success: true,
    data: normalized,
    cached: false,
    source: 'gst_portal',
    cached_at: new Date().toISOString(),
  };
}

/**
 * Batch cache-only lookup for bulk import flows (GSTR-2A, Daybook sync).
 * Checks MongoDB GstinCache and Upstash Redis without triggering external requests.
 */
export async function lookupCachedGstinsBatch(gstins: string[]): Promise<Map<string, any>> {
  const unique = Array.from(
    new Set(gstins.map((g) => (g || '').trim().toUpperCase()).filter((g) => GSTIN_REGEX.test(g)))
  );
  const resultMap = new Map<string, any>();
  if (unique.length === 0) return resultMap;

  // 1. Check MongoDB GstinCache in one query
  try {
    const docs = await GstinCache.find({ gstin: { $in: unique } }).lean();
    for (const doc of docs) {
      const g = String(doc.gstin || '').toUpperCase();
      const rawPayload = doc.rawData?.data || doc.rawData?.result || doc.rawData;
      if (rawPayload) {
        resultMap.set(g, normalizeGstPortalPayload(rawPayload, g, 'mongodb_cache'));
      }
    }
  } catch (err) {
    console.warn('[GST_CACHE] Batch MongoDB lookup failed:', err);
  }

  // 2. For any GSTINs missing from MongoDB, check Upstash Redis (and warm MongoDB if found)
  const missingFromMongo = unique.filter((g) => !resultMap.has(g));
  if (missingFromMongo.length > 0) {
    await Promise.all(
      missingFromMongo.map(async (g) => {
        const redisData = await getGstinFromRedis(g);
        if (redisData) {
          const normalized = normalizeGstPortalPayload(redisData, g, 'upstash_redis');
          resultMap.set(g, normalized);
        }
      })
    );
  }

  return resultMap;
}

/**
 * Upsert the GSTIN cache entry in MongoDB.
 */
export async function upsertGstinCache(
  gstin: string,
  rawData: any,
  source: string = 'gst_portal'
): Promise<void> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CACHE_TTL_DAYS * 24 * 60 * 60 * 1000);
  const denormalized = extractDenormalized(rawData, gstin);

  await GstinCache.findOneAndUpdate(
    { gstin },
    {
      $set: {
        rawData,
        ...denormalized,
        source,
        fetchedAt: now,
        expiresAt,
        lastAccessedAt: now,
      },
      $inc: { fetchCount: 1 },
    },
    { upsert: true, returnDocument: 'after' }
  );
}
