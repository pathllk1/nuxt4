import { defineEventHandler, readBody, createError } from 'h3';
import { requireAuthSession } from '../../utils/auth';
import { getProvider } from '../../utils/ai-chat/providers';
import { isValidModelId } from '../../utils/ai-chat/providers/base';
import {
  ALLOWED_MAIL_AI_ACTIONS,
  buildMailAiMessages,
  parseMailAiResponse,
  type MailAiAction,
} from '~~/shared/utils/mail-ai';

export default defineEventHandler(async (event) => {
  await requireAuthSession(event);

  const body = (await readBody(event)) || {};
  const providerName = String(body.provider || '').trim().toLowerCase();
  const model = String(body.model || '').trim();
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  const action = String(body.action || 'draft').trim().toLowerCase() as MailAiAction;

  if (!providerName || providerName === 'tavily') {
    throw createError({ statusCode: 400, statusMessage: 'A valid LLM AI provider is required' });
  }
  if (!apiKey) {
    throw createError({ statusCode: 400, statusMessage: 'Configured AI API key is required' });
  }
  if (!model || !isValidModelId(model)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid AI model identifier is required' });
  }
  if (!ALLOWED_MAIL_AI_ACTIONS.includes(action)) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported AI writing action' });
  }

  const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : '';
  const draftBody = typeof body.draftBody === 'string' ? body.draftBody : '';

  if (!instruction && !draftBody.trim()) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Enter an instruction or write some draft text first',
    });
  }

  const includeSubject = body.includeSubject !== false;
  const aiProvider = getProvider(providerName);
  const messages = buildMailAiMessages({
    action,
    instruction,
    subject: typeof body.subject === 'string' ? body.subject : '',
    draftBody,
    to: Array.isArray(body.to) ? body.to.map(String) : [],
    senderName: typeof body.senderName === 'string' ? body.senderName : '',
    includeSubject,
  });

  let fullContent = '';
  let streamErrorMsg = '';

  try {
    for await (const chunk of aiProvider.chat({
      apiKey,
      model,
      messages,
      temperature: 0.35,
      maxTokens: 900,
    })) {
      if (chunk.error) {
        streamErrorMsg = chunk.error;
        break;
      }
      if (chunk.content) {
        fullContent += chunk.content;
      }
    }
  } catch (err: any) {
    throw createError({
      statusCode: err?.statusCode || 502,
      statusMessage: err?.message || 'AI provider request failed',
    });
  }

  if (streamErrorMsg && !fullContent.trim()) {
    throw createError({
      statusCode: 502,
      statusMessage: streamErrorMsg,
    });
  }

  const parsed = parseMailAiResponse(fullContent, includeSubject);
  if (!parsed.body && !parsed.subject) {
    throw createError({
      statusCode: 502,
      statusMessage: 'AI returned an empty response. Please try again.',
    });
  }

  return {
    success: true,
    data: {
      subject: parsed.subject,
      body: parsed.body,
      provider: providerName,
      model,
    },
  };
});
