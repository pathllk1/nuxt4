import { defineEventHandler, getQuery, createError } from 'h3';
import { z } from 'zod';
import {
  getCachedToolData,
  setCachedToolData,
  parseGoogleNewsRss,
  enrichNewsImages,
  type ParsedNewsItem
} from '../../utils/tools-helpers';

const querySchema = z.object({
  lang: z.enum(['hi', 'bn']).default('hi'),
  topic: z.enum(['business', 'politics']).default('business')
});

const NEWS_CACHE_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

function buildFeedUrls(lang: 'hi' | 'bn', topic: 'business' | 'politics'): string[] {
  const params = `hl=${lang}&gl=IN&ceid=IN:${lang}`;

  if (topic === 'business') {
    const query = lang === 'bn'
      ? 'ব্যবসা OR অর্থনীতি OR শেয়ার বাজার'
      : 'व्यापार OR अर्थव्यवस्था OR शेयर बाजार';
    return [
      `https://news.google.com/rss/headlines/section/topic/BUSINESS?${params}`,
      `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${params}`
    ];
  }

  const politicsQuery = lang === 'bn'
    ? 'রাজনীতি OR নির্বাচন OR সরকার'
    : 'राजनीति OR चुनाव OR सरकार';
  return [
    `https://news.google.com/rss/search?q=${encodeURIComponent(politicsQuery)}&${params}`,
    `https://news.google.com/rss/headlines/section/topic/NATION?${params}`
  ];
}

export default defineEventHandler(async (event) => {
  if (!event.context.user) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  }

  const parsed = querySchema.safeParse(getQuery(event));
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid news query parameters'
    });
  }

  const { lang, topic } = parsed.data;
  const cacheKey = `news:${lang}:${topic}`;
  const cached = getCachedToolData<{ data: ParsedNewsItem[]; timestamp: string }>(cacheKey);
  if (cached) {
    return {
      success: true,
      data: cached.data,
      timestamp: cached.timestamp
    };
  }

  const urls = buildFeedUrls(lang, topic);
  let items: ParsedNewsItem[] = [];

  for (const feedUrl of urls) {
    try {
      const response = await fetch(feedUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; BusinessProSuite/1.0)',
          'Accept': 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8'
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      });

      if (!response.ok) {
        continue;
      }

      const xml = await response.text();
      const parsedItems = parseGoogleNewsRss(xml, 24);
      if (parsedItems.length > 0) {
        items = parsedItems;
        break;
      }
    } catch (err) {
      console.warn(`[Tools:News] Upstream fetch failed for ${lang}/${topic}:`, err instanceof Error ? err.message : err);
    }
  }

  if (items.length === 0) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Unable to load news feed right now. Please try again shortly.'
    });
  }

  const enrichedItems = await enrichNewsImages(items.slice(0, 20), {
    maxItems: 16,
    concurrency: 8,
    overallTimeoutMs: 6500
  });

  const timestamp = new Date().toISOString();
  setCachedToolData(cacheKey, { data: enrichedItems, timestamp }, NEWS_CACHE_TTL_MS);

  return {
    success: true,
    data: enrichedItems,
    timestamp
  };
});
