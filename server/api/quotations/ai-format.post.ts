import { defineEventHandler, readBody, createError } from 'h3';
import { requireAuthSession } from '../../utils/auth';
import { structureNotesToQuotationDoc } from '../../utils/quotations/quotation-ai';
import { isValidModelId } from '../../utils/ai-chat/providers/base';

export default defineEventHandler(async (event) => {
  await requireAuthSession(event);

  const body = (await readBody(event)) || {};
  const provider = String(body.provider || '').trim().toLowerCase();
  const model = String(body.model || '').trim();
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  const rawNotes = typeof body.rawNotes === 'string' ? body.rawNotes.trim() : '';
  const docKind = typeof body.docKind === 'string' ? body.docKind.trim() : 'QUOTATION';

  if (!provider || provider === 'tavily') {
    throw createError({ statusCode: 400, statusMessage: 'A valid LLM AI provider is required' });
  }
  if (!apiKey) {
    throw createError({ statusCode: 400, statusMessage: 'Configured AI API key is required' });
  }
  if (!model || !isValidModelId(model)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid AI model identifier is required' });
  }
  if (!rawNotes) {
    throw createError({ statusCode: 400, statusMessage: 'Paste rough notes, BOQ text, or specifications first' });
  }

  try {
    const doc = await structureNotesToQuotationDoc({
      provider,
      model,
      apiKey,
      rawNotes,
      docKind,
    });
    return {
      success: true,
      data: { body_doc: doc },
      message: 'Notes structured into dynamic quotation layout',
    };
  } catch (err: any) {
    throw createError({
      statusCode: 502,
      statusMessage: err?.message || 'Failed to format quotation notes with AI',
    });
  }
});
