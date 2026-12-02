import { defineEventHandler, getQuery, createError } from 'h3';
import { z } from 'zod';
import { getCachedToolData, setCachedToolData } from '../../utils/tools-helpers';

const SUPPORTED_CURRENCIES = ['USD', 'INR', 'EUR', 'GBP', 'JPY', 'AED', 'SGD', 'AUD', 'CAD', 'CHF', 'CNY'] as const;

const querySchema = z.object({
  base: z.enum(SUPPORTED_CURRENCIES).default('USD')
});

const FOREX_CACHE_TTL_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 7000;

export default defineEventHandler(async (event) => {
  if (!event.context.user) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  }

  const parsed = querySchema.safeParse(getQuery(event));
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Unsupported base currency'
    });
  }

  const { base } = parsed.data;
  const cacheKey = `forex:${base}`;
  const cached = getCachedToolData<{ rates: Record<string, number>; source: string; timestamp: string }>(cacheKey);
  if (cached) {
    return {
      success: true,
      base,
      rates: cached.rates,
      source: cached.source,
      timestamp: cached.timestamp
    };
  }

  let rates: Record<string, number> | null = null;
  let source = 'frankfurter';

  const fetchHeaders = {
    'User-Agent': 'Mozilla/5.0 (compatible; BusinessProSuite/1.0)',
    'Accept': 'application/json'
  };

  // Try Frankfurter (primary + mirror) and supplement missing currencies (e.g. AED) from open.er-api
  const [frankfurterDevRes, frankfurterAppRes, erApiRes] = await Promise.allSettled([
    fetch(`https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(base)}`, {
      headers: fetchHeaders,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    }),
    fetch(`https://api.frankfurter.app/latest?from=${encodeURIComponent(base)}`, {
      headers: fetchHeaders,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    }),
    fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`, {
      headers: fetchHeaders,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    })
  ]);

  const merged: Record<string, number> = { [base]: 1 };

  if (erApiRes.status === 'fulfilled' && erApiRes.value.ok) {
    try {
      const erJson = await erApiRes.value.json();
      if (erJson?.rates && typeof erJson.rates === 'object') {
        for (const code of SUPPORTED_CURRENCIES) {
          if (typeof erJson.rates[code] === 'number' && Number.isFinite(erJson.rates[code])) {
            merged[code] = erJson.rates[code];
          }
        }
        source = 'open.er-api';
      }
    } catch {
      // Ignore parse error; check Frankfurter results
    }
  }

  for (const ffRes of [frankfurterAppRes, frankfurterDevRes]) {
    if (ffRes.status === 'fulfilled' && ffRes.value.ok) {
      try {
        const ffJson = await ffRes.value.json();
        if (ffJson?.rates && typeof ffJson.rates === 'object') {
          for (const code of SUPPORTED_CURRENCIES) {
            if (typeof ffJson.rates[code] === 'number' && Number.isFinite(ffJson.rates[code])) {
              merged[code] = ffJson.rates[code];
            }
          }
          source = 'frankfurter';
        }
      } catch {
        // Ignore parse error
      }
    }
  }

  if (Object.keys(merged).length > 1) {
    rates = merged;
  }

  if (!rates) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Unable to fetch live currency exchange rates'
    });
  }

  const timestamp = new Date().toISOString();
  setCachedToolData(cacheKey, { rates, source, timestamp }, FOREX_CACHE_TTL_MS);

  return {
    success: true,
    base,
    rates,
    source,
    timestamp
  };
});
