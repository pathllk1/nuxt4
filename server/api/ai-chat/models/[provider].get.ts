import { defineEventHandler, getHeader, createError } from 'h3';
import { getModels } from '../../../utils/ai-chat/aiChatService';
import { requireAuthSession } from '../../../utils/auth';

export default defineEventHandler(async (event) => {
  await requireAuthSession(event);
  const provider = event.context.params?.provider;
  const headerKey = getHeader(event, 'x-ai-api-key');
  const apiKey = typeof headerKey === 'string' ? headerKey.trim() : '';

  if (!provider) {
    throw createError({ statusCode: 400, statusMessage: 'Provider is required' });
  }

  try {
    const models = await getModels(provider, apiKey);
    return {
      success: true,
      data: models,
      message: 'Available models',
    };
  } catch (err: any) {
    throw createError({ statusCode: err?.statusCode || 400, statusMessage: err.message || 'Failed to fetch models' });
  }
});
