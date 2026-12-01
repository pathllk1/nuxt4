import https from 'node:https';
import jwt from 'jsonwebtoken';
import { getAccessTokenSecret } from './jwt';
import { useRedis } from './redis';
import { GST_STATE_CODE_MAP } from './accounting/gst-address-helper';

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[0-9A-Z]{1}Z[0-9A-Z]{1}$/;

const GST_PORTAL_SEARCH_URL = 'https://services.gst.gov.in/services/searchtp';
const GST_PORTAL_CAPTCHA_URL = 'https://services.gst.gov.in/services/captcha';
const GST_PORTAL_TAXPAYER_URL = 'https://services.gst.gov.in/services/api/search/taxpayerDetails';

const GST_PORTAL_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-IN,en-GB;q=0.9,en-US;q=0.8,en;q=0.7',
};

const CAPTCHA_TOKEN_TTL_SECONDS = 300;
export const REDIS_GSTIN_KEY_PREFIX = 'erp:gstin:v1:';
export const REDIS_GSTIN_TTL_ACTIVE_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const REDIS_GSTIN_TTL_INACTIVE_SECONDS = 24 * 60 * 60; // 24 hours

export class InvalidCaptchaError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'InvalidCaptchaError';
  }
}

export class GstinNotFoundError extends Error {
  statusCode = 404;
  constructor(message: string) {
    super(message);
    this.name = 'GstinNotFoundError';
  }
}

export class GstinValidationError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'GstinValidationError';
  }
}

interface PortalCookie {
  name: string;
  value: string;
}

interface HttpResponse {
  statusCode: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
}

/**
 * Perform an HTTPS request pinned to IPv4 (services.gst.gov.in often stalls on IPv6).
 */
function httpsRequestIpv4(
  urlStr: string,
  options: {
    method?: 'GET' | 'POST';
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
  } = {}
): Promise<HttpResponse> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const headers: Record<string, string> = { ...(options.headers || {}) };
    if (options.body !== undefined) {
      const hasContentLength = Object.keys(headers).some((k) => k.toLowerCase() === 'content-length');
      if (!hasContentLength) {
        headers['Content-Length'] = String(Buffer.byteLength(options.body, 'utf-8'));
      }
    }

    const req = https.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: parsed.pathname + parsed.search,
        method: options.method || 'GET',
        family: 4,
        headers,
        timeout: options.timeoutMs ?? 12000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('GST Portal request timed out.'));
    });
    req.on('error', (err) => reject(err));

    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

function parseSetCookieHeaders(setCookieHeader: string | string[] | undefined): PortalCookie[] {
  if (!setCookieHeader) return [];
  const rawList = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  const cookies: PortalCookie[] = [];

  for (const raw of rawList) {
    const firstPart = raw.split(';')[0]?.trim();
    if (!firstPart) continue;
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx <= 0) continue;
    cookies.push({
      name: firstPart.slice(0, eqIdx).trim(),
      value: firstPart.slice(eqIdx + 1).trim(),
    });
  }
  return cookies;
}

function mergeCookies(existing: PortalCookie[], incoming: PortalCookie[]): PortalCookie[] {
  const map = new Map<string, string>();
  for (const c of existing) map.set(c.name, c.value);
  for (const c of incoming) map.set(c.name, c.value);
  return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
}

function formatCookieHeader(cookies: PortalCookie[]): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}

function signCaptchaToken(cookies: PortalCookie[]): string {
  return jwt.sign(
    {
      purpose: 'gst_portal_captcha',
      cookies,
    },
    getAccessTokenSecret(),
    { expiresIn: CAPTCHA_TOKEN_TTL_SECONDS }
  );
}

function decodeCaptchaToken(token: string): PortalCookie[] {
  try {
    const claims = jwt.verify(token, getAccessTokenSecret()) as any;
    if (!claims || claims.purpose !== 'gst_portal_captcha' || !Array.isArray(claims.cookies)) {
      throw new InvalidCaptchaError('Invalid CAPTCHA session token.');
    }
    return claims.cookies.map((c: any) => ({
      name: String(c?.name || ''),
      value: String(c?.value || ''),
    }));
  } catch (err: any) {
    if (err instanceof InvalidCaptchaError) throw err;
    if (err?.name === 'TokenExpiredError') {
      throw new InvalidCaptchaError('CAPTCHA session expired. Please refresh the CAPTCHA and try again.');
    }
    throw new InvalidCaptchaError('Invalid CAPTCHA session token. Please refresh the CAPTCHA.');
  }
}

const KNOWN_STATE_NAMES_LOWER = new Set<string>([
  ...Object.values(GST_STATE_CODE_MAP).map((s) => s.toLowerCase()),
  'jammu & kashmir',
  'dadra & nagar haveli and daman & diu',
  'dadra and nagar haveli',
  'daman and diu',
  'andaman & nicobar islands',
  'delhi nct',
  'nct of delhi',
  'orissa',
  'pondicherry',
  'uttaranchal',
]);

function extractCityStatePinFromAdr(
  rawStr: string,
  canonicalState: string = ''
): { city: string; state: string; pincode: string } {
  const cleaned = (rawStr || '').trim();
  if (!cleaned) return { city: '', state: '', pincode: '' };

  const pinMatch = cleaned.match(/\b(\d{6})\b/);
  const pincode = pinMatch?.[1] || '';

  const knownStates = new Set(KNOWN_STATE_NAMES_LOWER);
  if (canonicalState) {
    knownStates.add(canonicalState.trim().toLowerCase());
  }

  const tokens = cleaned
    .split(',')
    .map((t) => t.replace(/^[\s-]+|[\s-]+$/g, ''))
    .filter(Boolean);

  let detectedState = '';
  while (tokens.length > 0) {
    const last = tokens[tokens.length - 1]!;
    const lastNoPin = last.replace(/\b\d{6}\b/g, '').replace(/^[\s-]+|[\s-]+$/g, '');
    if (!lastNoPin) {
      tokens.pop();
      continue;
    }
    if (knownStates.has(lastNoPin.toLowerCase())) {
      if (!detectedState) detectedState = lastNoPin;
      tokens.pop();
      continue;
    }
    let matchedSuffix: string | null = null;
    for (const st of knownStates) {
      if (lastNoPin.toLowerCase().endsWith(` ${st}`)) {
        matchedSuffix = st;
        break;
      }
    }
    if (matchedSuffix) {
      if (!detectedState) detectedState = canonicalState || matchedSuffix;
      const remainder = lastNoPin.slice(0, lastNoPin.length - matchedSuffix.length).replace(/[\s,-]+$/g, '');
      tokens.pop();
      if (remainder) tokens.push(remainder);
      continue;
    }
    break;
  }

  let city = '';
  if (tokens.length >= 2) {
    city = tokens[tokens.length - 1]!.replace(/\b\d{6}\b/g, '').replace(/^[\s-]+|[\s-]+$/g, '');
  } else if (tokens.length === 1 && !/\d/.test(tokens[0]!)) {
    city = tokens[0]!;
  }

  return { city, state: detectedState, pincode };
}

function formatPortalAddressObj(
  addrObj: any,
  fallbackStr: string = '',
  canonicalState: string = ''
): { formatted: string; city: string; state: string; pincode: string; normalizedAddr: Record<string, string> } {
  if (!addrObj || typeof addrObj !== 'object') {
    const rawStr = String(addrObj || fallbackStr || '').trim();
    const { city, state, pincode } = extractCityStatePinFromAdr(rawStr, canonicalState);
    return {
      formatted: rawStr,
      city,
      state,
      pincode,
      normalizedAddr: {
        state: state || canonicalState,
        district: city,
        city,
        pin_code: pincode,
      },
    };
  }

  const parts: string[] = [];
  const orderedFields = [
    'door_num',
    'bno',
    'floor_num',
    'flno',
    'building_name',
    'bnm',
    'street',
    'st',
    'location',
    'loc',
    'district',
    'dst',
    'city',
  ];

  for (const field of orderedFields) {
    const val = String(addrObj[field] || '').trim();
    if (
      val &&
      !['00', '-', '.', 'N/A', 'NA'].includes(val) &&
      !parts.some((p) => p.toLowerCase() === val.toLowerCase())
    ) {
      parts.push(val);
    }
  }

  let city = String(addrObj.district || addrObj.city || addrObj.dst || addrObj.loc || '').trim();
  let state = String(addrObj.state || addrObj.stcd || '').trim();
  let pincode = String(addrObj.pin_code || addrObj.pncd || addrObj.pincode || '').trim();

  let formatted = parts.join(', ');
  if (!formatted && fallbackStr) {
    formatted = fallbackStr.trim();
  }

  if (fallbackStr && (!city || !pincode || !state)) {
    const fb = extractCityStatePinFromAdr(fallbackStr, canonicalState);
    if (!city) city = fb.city;
    if (!state) state = fb.state;
    if (!pincode) pincode = fb.pincode;
  }

  const normalizedAddr: Record<string, string> = {
    door_num: String(addrObj.door_num || addrObj.bno || '').trim(),
    floor_num: String(addrObj.floor_num || addrObj.flno || '').trim(),
    building_name: String(addrObj.building_name || addrObj.bnm || '').trim(),
    street: String(addrObj.street || addrObj.st || '').trim(),
    location: String(addrObj.location || addrObj.loc || '').trim(),
    district: city,
    city,
    state: state || canonicalState,
    pin_code: pincode,
  };

  return { formatted, city, state, pincode, normalizedAddr };
}

function mapBusinessType(rawConstitution: string): string {
  const c = rawConstitution.trim();
  if (!c) return 'Private Limited';
  if (c.includes('Private Limited')) return 'Private Limited';
  if (c.includes('Public Limited')) return 'Public Limited';
  if (c.includes('LLP') || c.includes('Limited Liability Partnership')) return 'LLP';
  if (c.includes('Partnership')) return 'Partnership';
  if (c.includes('Proprietorship') || c.includes('Hindu Undivided Family') || c.includes('HUF')) {
    return 'Proprietorship';
  }
  return c;
}

/**
 * Normalize raw Official GST Portal payload into a unified object compatible with
 * all Nuxt consumers (PartyAccountMasterModal, FirmFormModal, Gstr2aImport, Daybook)
 * as well as the shared Upstash Redis schema used by the reference Python app.
 */
export function normalizeGstPortalPayload(raw: Record<string, any>, gstin: string, source: string = 'gst_portal') {
  const d = raw?.data || raw?.result || raw || {};
  const stateCode = gstin.slice(0, 2);
  const pan = gstin.slice(2, 12);
  const canonicalState = GST_STATE_CODE_MAP[stateCode] || 'Other Territory';

  const tradeName = String(d.trade_name || d.tradeName || d.tradeNam || d.bnm || '').trim();
  const legalName = String(d.legal_name || d.legalName || d.lgnm || tradeName).trim();
  const displayName = tradeName || legalName;

  const regDate = String(d.registration_date || d.rgdt || '').trim();
  let establishmentYear: number | null = null;
  if (regDate) {
    const parts = regDate.replace(/-/g, '/').split('/');
    const yearStr = (parts[parts.length - 1] || '').trim();
    if (/^\d{4}$/.test(yearStr)) {
      establishmentYear = Number(yearStr);
    }
  }

  const rawConstitution = String(d.business_constitution || d.ctb || '').trim();
  const businessType = mapBusinessType(rawConstitution);

  const rawActivities = d.business_activity_nature || d.nba || [];
  const activitiesArray = Array.isArray(rawActivities)
    ? rawActivities.map((a: any) => String(a).trim()).filter(Boolean)
    : String(rawActivities || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
  const industryType = activitiesArray.join(', ') || 'Commercial Services';

  const principal = d.place_of_business_principal || d.principal_place_of_business || d.pradr || {};
  const principalObj = typeof principal === 'object' && principal !== null ? principal : {};
  const addrObj = principalObj.address || principalObj.addr || d.address || {};
  const fallbackAdr = String(principalObj.adr || '').trim();

  const ppob = formatPortalAddressObj(addrObj, fallbackAdr, canonicalState);
  const ppobState = ppob.state && ppob.state.toLowerCase() !== 'null' ? canonicalState || ppob.state : canonicalState;

  const rawStatus = String(d.status || d.sts || '').trim();
  const rawStatusLower = rawStatus.toLowerCase();
  let statusVal = 'pending';
  if (rawStatusLower === 'active') {
    statusVal = 'approved';
  } else if (['cancel', 'suspend', 'inactive'].some((k) => rawStatusLower.includes(k))) {
    statusVal = 'rejected';
  }

  const locations: Array<Record<string, any>> = [
    {
      gst_number: gstin,
      state_code: stateCode,
      state: ppobState,
      registration_type: 'PPOB',
      address: ppob.formatted,
      city: ppob.city,
      pincode: ppob.pincode,
      is_default: true,
    },
  ];

  const additionalPlaces =
    d.place_of_business_additional || d.additional_places_of_business || d.adadr || [];
  const normalizedAdditional: Array<Record<string, any>> = [];

  if (Array.isArray(additionalPlaces)) {
    for (const ap of additionalPlaces) {
      if (!ap || typeof ap !== 'object') continue;
      const apAddrObj = ap.address || ap.addr || ap;
      const apFallback = String(ap.adr || '').trim();
      const parsedAp = formatPortalAddressObj(apAddrObj, apFallback, canonicalState);
      if (parsedAp.formatted || parsedAp.city || parsedAp.pincode) {
        normalizedAdditional.push({
          adr: apFallback || parsedAp.formatted,
          address: parsedAp.normalizedAddr,
        });
        locations.push({
          gst_number: gstin,
          state_code: stateCode,
          state: parsedAp.state || canonicalState,
          registration_type: 'APOB',
          address: parsedAp.formatted,
          city: parsedAp.city,
          pincode: parsedAp.pincode,
          is_default: false,
        });
      }
    }
  }

  return {
    // Standardized / cross-app fields
    gstin,
    gst_number: gstin,
    name: displayName,
    trade_name: tradeName,
    tradeName,
    legal_name: legalName,
    legalName,
    pan,
    pan_number: pan,
    state_code: stateCode,
    state: canonicalState,
    city: ppob.city,
    pincode: ppob.pincode,
    address: ppob.formatted,
    business_type: businessType,
    business_constitution: rawConstitution || businessType,
    industry_type: industryType,
    business_activity_nature: activitiesArray,
    establishment_year: establishmentYear,
    registration_date: regDate,
    gst_status: rawStatus || 'Unknown',
    status: rawStatus || 'Active',
    approval_status: statusVal,
    source,
    place_of_business_principal: {
      adr: fallbackAdr || ppob.formatted,
      address: ppob.normalizedAddr,
      nature: activitiesArray,
    },
    place_of_business_additional: normalizedAdditional,
    locations,
    // Preserve official GST Portal short keys as well
    lgnm: legalName,
    tradeNam: tradeName,
    ctb: rawConstitution,
    rgdt: regDate,
    nba: activitiesArray,
    sts: rawStatus || 'Active',
    pradr: raw.pradr || {
      adr: fallbackAdr || ppob.formatted,
      addr: addrObj && typeof addrObj === 'object' ? addrObj : ppob.normalizedAddr,
    },
    adadr: raw.adadr || normalizedAdditional,
  };
}

export async function cacheGstinInRedis(gstin: string, normalizedData: Record<string, any>): Promise<void> {
  const redis = useRedis();
  if (!redis) return;

  try {
    const nowIso = new Date().toISOString();
    const gstStatusLower = String(normalizedData.gst_status || normalizedData.sts || normalizedData.status || '').toLowerCase();
    const isActive = gstStatusLower === 'active' || normalizedData.approval_status === 'approved';
    const ttl = isActive ? REDIS_GSTIN_TTL_ACTIVE_SECONDS : REDIS_GSTIN_TTL_INACTIVE_SECONDS;

    const payload = {
      ...normalizedData,
      cached_at: nowIso,
      origin_source: normalizedData.source || 'gst_portal',
    };

    await redis.set(`${REDIS_GSTIN_KEY_PREFIX}${gstin}`, JSON.stringify(payload), { ex: ttl });
  } catch (err) {
    console.warn(`[GST_PORTAL] Failed to write Redis cache for ${gstin}:`, err);
  }
}

export async function getGstinFromRedis(gstin: string): Promise<Record<string, any> | null> {
  const redis = useRedis();
  if (!redis) return null;

  try {
    const raw = await redis.get<any>(`${REDIS_GSTIN_KEY_PREFIX}${gstin}`);
    if (!raw) return null;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (parsed && typeof parsed === 'object' && (parsed.gst_number === gstin || parsed.gstin === gstin)) {
      return parsed;
    }
    return null;
  } catch (err) {
    console.warn(`[GST_PORTAL] Failed to read Redis cache for ${gstin}:`, err);
    return null;
  }
}

export async function checkGstPortalRateLimit(
  subjectKey: string,
  action: 'captcha' | 'verify',
  limit: number = 25,
  windowSeconds: number = 60
): Promise<boolean> {
  const redis = useRedis();
  if (!redis) return true;

  try {
    const key = `erp:rl:gstin:${action}:${subjectKey}`;
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, windowSeconds);
    }
    return count <= limit;
  } catch (err) {
    console.warn(`[GST_PORTAL] Rate limit check failed for ${action}:`, err);
    return true;
  }
}

export async function fetchGstPortalCaptcha(): Promise<{
  captcha_token: string;
  image: string;
  expires_in: number;
}> {
  let cookies: PortalCookie[] = [];

  try {
    const r1 = await httpsRequestIpv4(GST_PORTAL_SEARCH_URL, {
      method: 'GET',
      headers: GST_PORTAL_HEADERS,
      timeoutMs: 12000,
    });
    if (r1.statusCode >= 400 || r1.statusCode === 0) {
      throw new Error(`GST Portal search page returned HTTP ${r1.statusCode}`);
    }
    cookies = mergeCookies(cookies, parseSetCookieHeaders(r1.headers['set-cookie']));

    const r2 = await httpsRequestIpv4(GST_PORTAL_CAPTCHA_URL, {
      method: 'GET',
      headers: {
        ...GST_PORTAL_HEADERS,
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        Referer: GST_PORTAL_SEARCH_URL,
        ...(cookies.length > 0 ? { Cookie: formatCookieHeader(cookies) } : {}),
      },
      timeoutMs: 12000,
    });
    cookies = mergeCookies(cookies, parseSetCookieHeaders(r2.headers['set-cookie']));

    const isPng =
      r2.body.length >= 8 &&
      r2.body[0] === 0x89 &&
      r2.body[1] === 0x50 &&
      r2.body[2] === 0x4e &&
      r2.body[3] === 0x47;

    if (r2.statusCode >= 400 || r2.statusCode === 0 || !isPng) {
      throw new Error(`GST Portal CAPTCHA unavailable (HTTP ${r2.statusCode})`);
    }

    const captchaB64 = r2.body.toString('base64');
    const token = signCaptchaToken(cookies);
    return {
      captcha_token: token,
      image: `data:image/png;base64,${captchaB64}`,
      expires_in: CAPTCHA_TOKEN_TTL_SECONDS,
    };
  } catch (err: any) {
    throw new Error(err?.message || 'Could not reach GST Portal for CAPTCHA.');
  }
}

export async function verifyGstPortalWithCaptcha(
  gstin: string,
  captcha: string,
  captchaToken: string
): Promise<{
  normalized: ReturnType<typeof normalizeGstPortalPayload>;
  rawData: Record<string, any>;
}> {
  const normalizedGstin = (gstin || '').trim().toUpperCase();
  if (!GSTIN_REGEX.test(normalizedGstin)) {
    throw new GstinValidationError(
      `Invalid GSTIN format '${normalizedGstin}'. Must be 15 alphanumeric characters (e.g. 27AABCA1234F1Z5).`
    );
  }

  const captchaClean = (captcha || '').trim();
  if (!captchaClean) {
    throw new InvalidCaptchaError('CAPTCHA code is required.');
  }

  const cookies = decodeCaptchaToken(captchaToken);

  let res: HttpResponse;
  try {
    res = await httpsRequestIpv4(GST_PORTAL_TAXPAYER_URL, {
      method: 'POST',
      headers: {
        ...GST_PORTAL_HEADERS,
        Accept: 'application/json, text/plain, */*',
        'Content-Type': 'application/json',
        Origin: 'https://services.gst.gov.in',
        Referer: GST_PORTAL_SEARCH_URL,
        ...(cookies.length > 0 ? { Cookie: formatCookieHeader(cookies) } : {}),
      },
      body: JSON.stringify({ gstin: normalizedGstin, captcha: captchaClean }),
      timeoutMs: 15000,
    });
  } catch (err: any) {
    throw new Error(`Could not reach GST Portal verification service: ${err?.message || err}`);
  }

  if (res.statusCode >= 500) {
    throw new Error(`GST Portal returned HTTP ${res.statusCode}`);
  }
  if (res.statusCode === 403 || res.statusCode === 429) {
    throw new Error(`GST Portal temporarily blocked or rate-limited the request (HTTP ${res.statusCode}).`);
  }

  let rawData: any;
  try {
    rawData = JSON.parse(res.body.toString('utf-8'));
  } catch {
    throw new Error(`GST Portal returned non-JSON response (HTTP ${res.statusCode}).`);
  }

  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
    throw new Error('Unexpected GST Portal response format.');
  }

  const errCode = String(rawData.errorCode || '').trim();
  const errMsg = String(rawData.message || rawData.error || '').trim();
  const combinedErr = `${errCode} ${errMsg}`.toLowerCase();

  if (errCode || (errMsg && !rawData.lgnm && !rawData.tradeNam)) {
    if (
      combinedErr.includes('captcha') ||
      combinedErr.includes('sweb_9035') ||
      combinedErr.includes('sweb_9000')
    ) {
      throw new InvalidCaptchaError(errMsg || 'Invalid CAPTCHA code. Please refresh and try again.');
    }
    if (
      combinedErr.includes('invalid gstin') ||
      combinedErr.includes('not found') ||
      combinedErr.includes('does not exist') ||
      combinedErr.includes('no record')
    ) {
      throw new GstinNotFoundError(errMsg || `GSTIN '${normalizedGstin}' was not found on the GST Portal.`);
    }
    throw new GstinValidationError(errMsg || `GST Portal rejected lookup (${errCode || 'error'}).`);
  }

  if (!rawData.lgnm && !rawData.tradeNam) {
    throw new GstinNotFoundError(`GSTIN '${normalizedGstin}' returned no taxpayer details from GST Portal.`);
  }

  const normalized = normalizeGstPortalPayload(rawData, normalizedGstin, 'gst_portal');
  await cacheGstinInRedis(normalizedGstin, normalized);

  return { normalized, rawData };
}
