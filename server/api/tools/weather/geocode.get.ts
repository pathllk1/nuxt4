import { defineEventHandler, getQuery, createError } from 'h3';
import { z } from 'zod';
import { getCachedToolData, setCachedToolData } from '../../../utils/tools-helpers';

const querySchema = z.object({
  query: z.string().trim().min(1).max(100)
});

const GEOCODE_CACHE_TTL_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;

export default defineEventHandler(async (event) => {
  if (!event.context.user) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  }

  const parsed = querySchema.safeParse(getQuery(event));
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid location query'
    });
  }

  const q = parsed.data.query;
  const cacheKey = `geocode:${q.toLowerCase()}`;
  const cached = getCachedToolData<Record<string, unknown>>(cacheKey);
  if (cached) {
    return { success: true, data: cached };
  }

  try {
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=10&language=en&format=json`,
      { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
    );

    if (!res.ok) {
      throw new Error(`Geocode HTTP ${res.status}`);
    }

    const data = await res.json();
    setCachedToolData(cacheKey, data, GEOCODE_CACHE_TTL_MS);

    return {
      success: true,
      data
    };
  } catch (err) {
    console.warn('[Tools:Geocode] Upstream fetch failed:', err instanceof Error ? err.message : err);
    throw createError({
      statusCode: 502,
      statusMessage: 'Location search is temporarily unavailable'
    });
  }
});
