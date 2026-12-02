const MAX_CACHE_ENTRIES = 200;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const toolsCache = new Map<string, CacheEntry<unknown>>();

export function getCachedToolData<T>(key: string): T | null {
  const entry = toolsCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    toolsCache.delete(key);
    return null;
  }
  return entry.value as T;
}

export function setCachedToolData<T>(key: string, value: T, ttlMs: number): void {
  if (toolsCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = toolsCache.keys().next().value;
    if (oldestKey) toolsCache.delete(oldestKey);
  }
  toolsCache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs
  });
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // IPv6 loopback, link-local, unique-local, or IPv4-mapped
  if (
    host === '::1' ||
    host === '::' ||
    host.startsWith('fe80:') ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('::ffff:')
  ) {
    return true;
  }

  // IPv4 dotted-quad check
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }

  return false;
}

export function isPublicHttpUrl(rawUrl: string): boolean {
  if (!isSafeHttpUrl(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.username || parsed.password) return false;
    return !isPrivateOrLocalHostname(parsed.hostname);
  } catch {
    return false;
  }
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
};

export function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity: string) => {
      if (entity.startsWith('#x') || entity.startsWith('#X')) {
        const code = parseInt(entity.slice(2), 16);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
      }
      if (entity.startsWith('#')) {
        const code = parseInt(entity.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
      }
      return NAMED_ENTITIES[entity] ?? match;
    });
}

function extractTagContent(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(regex);
  return match?.[1] ? decodeXmlEntities(match[1]).trim() : '';
}

function extractImageUrl(block: string): string | undefined {
  const mediaMatch = block.match(/<(?:media:content|enclosure)\b[^>]*\burl=["']([^"']+)["'][^>]*>/i);
  if (mediaMatch?.[1] && isPublicHttpUrl(mediaMatch[1])) {
    return mediaMatch[1].trim();
  }
  const desc = extractTagContent(block, 'description');
  const imgMatch = desc.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i);
  if (imgMatch?.[1] && isPublicHttpUrl(imgMatch[1])) {
    return imgMatch[1].trim();
  }
  return undefined;
}

export interface ParsedNewsItem {
  title: string;
  link: string;
  source: string;
  pubDate: string;
  imageUrl?: string;
}

/**
 * Parses Google News RSS XML without DTD/entity expansion or DOM evaluation.
 */
export function parseGoogleNewsRss(xml: string, limit: number = 24): ParsedNewsItem[] {
  if (!xml || typeof xml !== 'string') return [];

  const items: ParsedNewsItem[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null && items.length < limit) {
    const block = match[1] || '';
    const rawTitle = extractTagContent(block, 'title');
    const rawLink = extractTagContent(block, 'link');
    const pubDate = extractTagContent(block, 'pubDate');
    const rawSource = extractTagContent(block, 'source');

    if (!rawTitle || !isSafeHttpUrl(rawLink)) {
      continue;
    }

    let source = rawSource || 'Google News';
    let title = rawTitle;

    // Google News titles typically append " - Publisher Name"
    const separatorIdx = rawTitle.lastIndexOf(' - ');
    if (separatorIdx > 0) {
      const candidateSource = rawTitle.slice(separatorIdx + 3).trim();
      if (!rawSource && candidateSource) {
        source = candidateSource;
      }
      if (candidateSource && candidateSource.toLowerCase() === source.toLowerCase()) {
        title = rawTitle.slice(0, separatorIdx).trim();
      }
    }

    const imageUrl = extractImageUrl(block);

    items.push({
      title,
      link: rawLink,
      source,
      pubDate: pubDate || new Date().toISOString(),
      ...(imageUrl ? { imageUrl } : {})
    });
  }

  return items;
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function extractGoogleNewsArticleId(googleNewsUrl: string): string | null {
  try {
    const parsed = new URL(googleNewsUrl);
    if (!parsed.hostname.endsWith('news.google.com')) return null;
    const parts = parsed.pathname.split('/').filter(Boolean);
    const idx = parts.lastIndexOf('articles');
    if (idx === -1 || idx + 1 >= parts.length) return null;
    return parts[idx + 1] || null;
  } catch {
    return null;
  }
}

export function tryDecodeLegacyGoogleNewsUrl(googleNewsUrl: string): string | null {
  const articleId = extractGoogleNewsArticleId(googleNewsUrl);
  if (!articleId) return null;

  try {
    const decoded = Buffer.from(articleId, 'base64url').toString('latin1');
    const urlMatch = decoded.match(/https?:\/\/[^\s\x00-\x1f\x7f-\xff"'<>]+/);
    if (urlMatch?.[0] && isPublicHttpUrl(urlMatch[0])) {
      const candidate = new URL(urlMatch[0]);
      if (!candidate.hostname.endsWith('news.google.com')) {
        return candidate.toString();
      }
    }
  } catch {
    // Not a legacy base64-encoded URL
  }
  return null;
}

export function extractGoogleNewsBatchPayload(html: string): string | null {
  const dataPMatch = html.match(/\bdata-p=["']([^"']+)["']/i);
  if (!dataPMatch?.[1]) return null;

  try {
    const decodedAttr = decodeXmlEntities(dataPMatch[1]);
    if (!decodedAttr.startsWith('%.@.')) return null;
    const parsed = JSON.parse(decodedAttr.replace('%.@.', '["garturlreq",'));
    if (!Array.isArray(parsed) || parsed.length < 8) return null;
    return JSON.stringify([...parsed.slice(0, -6), ...parsed.slice(-2)]);
  } catch {
    return null;
  }
}

export async function decodeGoogleNewsUrl(googleNewsUrl: string, timeoutMs: number = 3500): Promise<string | null> {
  const legacyDecoded = tryDecodeLegacyGoogleNewsUrl(googleNewsUrl);
  if (legacyDecoded) return legacyDecoded;

  const articleId = extractGoogleNewsArticleId(googleNewsUrl);
  if (!articleId) {
    return isPublicHttpUrl(googleNewsUrl) ? googleNewsUrl : null;
  }

  try {
    const pageRes = await fetch(`https://news.google.com/rss/articles/${encodeURIComponent(articleId)}`, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!pageRes.ok) return null;

    const html = await pageRes.text();
    const innerRequest = extractGoogleNewsBatchPayload(html);
    if (!innerRequest) return null;

    const fReq = JSON.stringify([[['Fbv4je', innerRequest, null, 'generic']]]);

    const rpcRes = await fetch('https://news.google.com/_/DotsSplashUi/data/batchexecute?rpcids=Fbv4je', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        'Referer': 'https://news.google.com/',
        'User-Agent': BROWSER_UA
      },
      body: new URLSearchParams({ 'f.req': fReq }),
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!rpcRes.ok) return null;

    const rpcText = await rpcRes.text();
    for (const line of rpcText.split('\n')) {
      if (!line.includes('garturlres')) continue;
      try {
        const parsedOuter = JSON.parse(line);
        const innerArray = JSON.parse(parsedOuter?.[0]?.[2]);
        const originalUrl = innerArray?.[1];
        if (typeof originalUrl === 'string' && isPublicHttpUrl(originalUrl)) {
          return originalUrl;
        }
      } catch {
        // Continue scanning response lines
      }
    }
  } catch {
    return null;
  }

  return null;
}

function getMetaTagAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z0-9:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(tag)) !== null) {
    const key = (match[1] || '').toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    if (key) attrs[key] = decodeXmlEntities(val).trim();
  }
  return attrs;
}

export function extractMetaImage(html: string, baseUrl: string): string | undefined {
  if (!html || typeof html !== 'string') return undefined;

  const targetKeys = new Set([
    'og:image',
    'og:image:secure_url',
    'twitter:image',
    'twitter:image:src'
  ]);

  const metaRegex = /<meta\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  const candidates: string[] = [];

  while ((match = metaRegex.exec(html)) !== null) {
    const attrs = getMetaTagAttributes(match[0]);
    const prop = (attrs.property || attrs.name || '').toLowerCase();
    if (targetKeys.has(prop) && attrs.content) {
      candidates.push(attrs.content);
    }
  }

  const linkRegex = /<link\b[^>]*>/gi;
  while ((match = linkRegex.exec(html)) !== null) {
    const attrs = getMetaTagAttributes(match[0]);
    if ((attrs.rel || '').toLowerCase() === 'image_src' && attrs.href) {
      candidates.push(attrs.href);
    }
  }

  for (const rawCandidate of candidates) {
    try {
      const resolved = new URL(rawCandidate, baseUrl).toString();
      if (!isPublicHttpUrl(resolved)) continue;
      if (/\.(?:ico|svg)(?:$|\?)/i.test(resolved)) continue;
      return resolved;
    } catch {
      // Try next candidate
    }
  }

  return undefined;
}

async function readHtmlHeadChunk(response: Response, maxBytes: number = 131072): Promise<string> {
  if (!response.body) {
    return (await response.text()).slice(0, maxBytes);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let html = '';
  let received = 0;

  try {
    while (received < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      received += value.byteLength;
      html += decoder.decode(value, { stream: true });
      if (/<\/head>/i.test(html)) break;
    }
    html += decoder.decode();
  } finally {
    reader.cancel().catch(() => {});
  }

  return html;
}

export async function fetchArticleImage(articleUrl: string, timeoutMs: number = 3000): Promise<string | undefined> {
  let currentUrl = articleUrl;

  for (let hop = 0; hop < 3; hop++) {
    if (!isPublicHttpUrl(currentUrl)) return undefined;

    try {
      const res = await fetch(currentUrl, {
        headers: {
          'User-Agent': BROWSER_UA,
          'Accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8'
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs)
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) return undefined;
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      if (!res.ok) return undefined;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType && !contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
        return undefined;
      }

      const headHtml = await readHtmlHeadChunk(res);
      return extractMetaImage(headHtml, currentUrl);
    } catch {
      return undefined;
    }
  }

  return undefined;
}

export async function enrichNewsImages(
  items: ParsedNewsItem[],
  options: { maxItems?: number; concurrency?: number; overallTimeoutMs?: number } = {}
): Promise<ParsedNewsItem[]> {
  const maxItems = options.maxItems ?? 14;
  const concurrency = options.concurrency ?? 6;
  const deadline = Date.now() + (options.overallTimeoutMs ?? 4500);

  const enriched = items.map(item => ({ ...item }));
  const queue = enriched
    .slice(0, maxItems)
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => !item.imageUrl);

  let cursor = 0;

  const worker = async () => {
    while (cursor < queue.length && Date.now() < deadline) {
      const entry = queue[cursor++];
      if (!entry) break;
      const remainingMs = Math.max(800, deadline - Date.now());
      const perReqTimeout = Math.min(2800, remainingMs);

      const resolvedUrl = await decodeGoogleNewsUrl(entry.item.link, perReqTimeout);
      if (resolvedUrl && isPublicHttpUrl(resolvedUrl)) {
        entry.item.link = resolvedUrl;
        const img = await fetchArticleImage(resolvedUrl, Math.min(2500, Math.max(800, deadline - Date.now())));
        if (img) {
          entry.item.imageUrl = img;
        }
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, () => worker()));
  return enriched;
}
