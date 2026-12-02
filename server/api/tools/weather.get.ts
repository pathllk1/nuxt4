import { defineEventHandler, getQuery, createError } from 'h3';
import { z } from 'zod';
import { getCachedToolData, setCachedToolData } from '../../utils/tools-helpers';

const querySchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180)
});

const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

export default defineEventHandler(async (event) => {
  if (!event.context.user) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  }

  const parsed = querySchema.safeParse(getQuery(event));
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid coordinates provided'
    });
  }

  const { latitude, longitude } = parsed.data;
  const cacheKey = `weather:${latitude.toFixed(2)}:${longitude.toFixed(2)}`;
  const cached = getCachedToolData<Record<string, unknown>>(cacheKey);
  if (cached) {
    return { success: true, data: cached };
  }

  const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(String(latitude))}&longitude=${encodeURIComponent(String(longitude))}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto`;
  const aqiUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${encodeURIComponent(String(latitude))}&longitude=${encodeURIComponent(String(longitude))}&current=us_aqi,european_aqi,pm2_5,pm10`;

  const [forecastRes, aqiRes] = await Promise.allSettled([
    fetch(forecastUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }),
    fetch(aqiUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
  ]);

  if (forecastRes.status !== 'fulfilled' || !forecastRes.value.ok) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Weather service is temporarily unavailable'
    });
  }

  const forecastData = await forecastRes.value.json();
  let airQuality: Record<string, unknown> | null = null;

  if (aqiRes.status === 'fulfilled' && aqiRes.value.ok) {
    try {
      const aqiJson = await aqiRes.value.json();
      if (aqiJson?.current) {
        airQuality = aqiJson.current;
      }
    } catch {
      airQuality = null;
    }
  }

  const combined = {
    ...forecastData,
    airQuality
  };

  setCachedToolData(cacheKey, combined, WEATHER_CACHE_TTL_MS);

  return {
    success: true,
    data: combined
  };
});
