import { defineEventHandler, createError, getQuery } from 'h3';
import { lookupGstinWithCache } from '../../../utils/gstin-cache';
import { GstinValidationError } from '../../../utils/gst-portal';

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const gstin = String(query.gstin || '').trim();
  const forceRefresh = query.refresh === 'true' || query.refresh === '1';

  if (!gstin) {
    throw createError({ statusCode: 400, statusMessage: 'GSTIN is required', message: 'GSTIN is required' });
  }

  if (gstin.length !== 15) {
    throw createError({
      statusCode: 400,
      statusMessage: 'GSTIN must be exactly 15 characters',
      message: 'GSTIN must be exactly 15 characters',
    });
  }

  try {
    return await lookupGstinWithCache(gstin, forceRefresh);
  } catch (error: any) {
    const statusCode = error instanceof GstinValidationError ? 400 : error.statusCode || 502;
    const msg = error.statusMessage || error.message || 'Failed to lookup GSTIN';
    console.error('[GST_LOOKUP] Error:', msg);
    throw createError({
      statusCode,
      statusMessage: msg,
      message: msg,
    });
  }
});
