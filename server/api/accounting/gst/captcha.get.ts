import { defineEventHandler, createError, getRequestIP } from 'h3';
import { requireAuthSession } from '../../../utils/auth';
import { checkGstPortalRateLimit, fetchGstPortalCaptcha } from '../../../utils/gst-portal';

export default defineEventHandler(async (event) => {
  const user = await requireAuthSession(event);
  const subjectKey = String(user._id || getRequestIP(event) || 'anon');

  const allowed = await checkGstPortalRateLimit(subjectKey, 'captcha', 25, 60);
  if (!allowed) {
    const msg = 'Too many CAPTCHA requests. Please wait a minute and try again.';
    throw createError({ statusCode: 429, statusMessage: msg, message: msg });
  }

  try {
    return await fetchGstPortalCaptcha();
  } catch (error: any) {
    const msg = error?.message || 'Could not reach GST Portal for CAPTCHA.';
    throw createError({ statusCode: 502, statusMessage: msg, message: msg });
  }
});
