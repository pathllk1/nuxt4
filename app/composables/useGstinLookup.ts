import { ref } from 'vue';
import { useApi } from '@/utils/api';

export interface GstinLookupResponse {
  success: boolean;
  data?: any;
  cached?: boolean;
  source?: string;
  cached_at?: string;
  requires_captcha?: boolean;
  gstin?: string;
  message?: string;
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[0-9A-Z]{1}Z[0-9A-Z]{1}$/;

export const gstinCaptchaState = ref<{
  open: boolean;
  gstin: string;
  image: string;
  captchaToken: string;
  isLoadingCaptcha: boolean;
  isVerifying: boolean;
  error: string | null;
}>({
  open: false,
  gstin: '',
  image: '',
  captchaToken: '',
  isLoadingCaptcha: false,
  isVerifying: false,
  error: null,
});

let pendingResolve: ((res: GstinLookupResponse | null) => void) | null = null;

export async function refreshGstinCaptcha(): Promise<void> {
  const api = useApi();
  gstinCaptchaState.value.isLoadingCaptcha = true;
  gstinCaptchaState.value.error = null;

  try {
    const cap: any = await api.get('/accounting/gst/captcha');
    gstinCaptchaState.value.image = cap?.image || '';
    gstinCaptchaState.value.captchaToken = cap?.captcha_token || '';
  } catch (err: any) {
    gstinCaptchaState.value.image = '';
    gstinCaptchaState.value.captchaToken = '';
    gstinCaptchaState.value.error = err?.message || 'Unable to load GST Portal CAPTCHA.';
  } finally {
    gstinCaptchaState.value.isLoadingCaptcha = false;
  }
}

export function closeGstinCaptchaModal(result: GstinLookupResponse | null = null): void {
  const resolver = pendingResolve;
  pendingResolve = null;
  gstinCaptchaState.value.open = false;
  gstinCaptchaState.value.isVerifying = false;
  gstinCaptchaState.value.error = null;
  if (resolver) resolver(result);
}

export async function submitGstinCaptcha(captchaText: string): Promise<boolean> {
  const code = (captchaText || '').trim();
  if (!code) {
    gstinCaptchaState.value.error = 'Enter the CAPTCHA characters shown above.';
    return false;
  }
  if (!gstinCaptchaState.value.captchaToken) {
    gstinCaptchaState.value.error = 'CAPTCHA session missing. Refreshing...';
    await refreshGstinCaptcha();
    return false;
  }

  const api = useApi();
  gstinCaptchaState.value.isVerifying = true;
  gstinCaptchaState.value.error = null;

  try {
    const res: GstinLookupResponse = await api.post('/accounting/gst/verify', {
      gstin: gstinCaptchaState.value.gstin,
      captcha: code,
      captcha_token: gstinCaptchaState.value.captchaToken,
    });

    if (res?.success && res?.data) {
      closeGstinCaptchaModal(res);
      return true;
    }

    gstinCaptchaState.value.error = res?.message || 'GSTIN verification failed.';
    return false;
  } catch (err: any) {
    const errMsg = err?.message || 'Verification failed. Please check CAPTCHA and try again.';
    await refreshGstinCaptcha();
    gstinCaptchaState.value.error = errMsg;
    return false;
  } finally {
    gstinCaptchaState.value.isVerifying = false;
  }
}

/**
 * Cache-first GSTIN lookup:
 * 1. Checks Upstash Redis and MongoDB GstinCache.
 * 2. If uncached (or forceRefresh=true), opens the Official GST Portal CAPTCHA modal
 *    and caches the verified taxpayer record for all future lookups.
 */
export async function verifyGstinWithCacheOrCaptcha(
  rawGstin: string,
  options?: { endpoint?: string; forceRefresh?: boolean }
): Promise<GstinLookupResponse | null> {
  const normalized = (rawGstin || '').trim().toUpperCase();
  if (!normalized || normalized.length !== 15) {
    throw new Error('GSTIN must be exactly 15 characters.');
  }
  if (!GSTIN_REGEX.test(normalized)) {
    throw new Error('Invalid GSTIN format. Must be 15 alphanumeric characters (e.g. 27AABCA1234F1Z5).');
  }

  const api = useApi();
  const baseEndpoint = options?.endpoint || '/accounting/gst/lookup';
  const params: Record<string, string> = { gstin: normalized };
  if (options?.forceRefresh) {
    params.refresh = 'true';
  }

  const res: GstinLookupResponse = await api.get(baseEndpoint, { params });
  if (res?.success && res?.data) {
    return res;
  }

  if (res?.requires_captcha) {
    if (pendingResolve) {
      closeGstinCaptchaModal(null);
    }
    gstinCaptchaState.value = {
      open: true,
      gstin: normalized,
      image: '',
      captchaToken: '',
      isLoadingCaptcha: true,
      isVerifying: false,
      error: null,
    };
    void refreshGstinCaptcha();

    return await new Promise<GstinLookupResponse | null>((resolve) => {
      pendingResolve = resolve;
    });
  }

  return null;
}

export function useGstinLookup() {
  const isLookingUp = ref(false);

  const lookupGstin = async (
    rawGstin: string,
    options?: { endpoint?: string; forceRefresh?: boolean }
  ): Promise<GstinLookupResponse | null> => {
    isLookingUp.value = true;
    try {
      return await verifyGstinWithCacheOrCaptcha(rawGstin, options);
    } finally {
      isLookingUp.value = false;
    }
  };

  return {
    isLookingUp,
    lookupGstin,
    verifyGstinWithCacheOrCaptcha,
  };
}
