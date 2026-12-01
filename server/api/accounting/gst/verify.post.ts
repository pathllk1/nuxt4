import { defineEventHandler, readBody, createError, getRequestIP } from 'h3';
import { z } from 'zod';
import { requireAuthSession } from '../../../utils/auth';
import { connectDB } from '../../../plugins/mongodb';
import { verifyAndCacheGstinWithCaptcha } from '../../../utils/gstin-cache';
import {
  GstinNotFoundError,
  GstinValidationError,
  InvalidCaptchaError,
  checkGstPortalRateLimit,
} from '../../../utils/gst-portal';

const verifySchema = z.object({
  gstin: z.string().trim().length(15, 'GSTIN must be exactly 15 characters'),
  captcha: z.string().trim().min(1, 'CAPTCHA code is required').max(20),
  captcha_token: z.string().trim().min(10, 'CAPTCHA session token is missing'),
});

export default defineEventHandler(async (event) => {
  const user = await requireAuthSession(event);
  const subjectKey = String(user._id || getRequestIP(event) || 'anon');

  const allowed = await checkGstPortalRateLimit(subjectKey, 'verify', 25, 60);
  if (!allowed) {
    const msg = 'Too many GSTIN verification attempts. Please wait a minute and try again.';
    throw createError({ statusCode: 429, statusMessage: msg, message: msg });
  }

  const rawBody = await readBody(event);
  const parsed = verifySchema.safeParse(rawBody);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message || 'Invalid verification payload';
    throw createError({ statusCode: 400, statusMessage: msg, message: msg });
  }

  await connectDB();

  try {
    return await verifyAndCacheGstinWithCaptcha(
      parsed.data.gstin,
      parsed.data.captcha,
      parsed.data.captcha_token
    );
  } catch (error: any) {
    let statusCode = 502;
    if (error instanceof InvalidCaptchaError || error instanceof GstinValidationError) {
      statusCode = 400;
    } else if (error instanceof GstinNotFoundError) {
      statusCode = 404;
    } else if (error?.statusCode) {
      statusCode = error.statusCode;
    }
    const msg = error?.statusMessage || error?.message || 'GSTIN verification failed';
    throw createError({ statusCode, statusMessage: msg, message: msg });
  }
});
