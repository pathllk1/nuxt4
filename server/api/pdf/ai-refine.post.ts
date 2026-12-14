import { defineEventHandler, readBody, createError } from 'h3';
import { requireAuthSession } from '../../utils/auth';
import { getProvider } from '../../utils/ai-chat/providers';
import { isValidModelId } from '../../utils/ai-chat/providers/base';

const ALLOWED_PROVIDERS = new Set(['gemini', 'groq', 'openrouter', 'cloudflare']);
const MAX_ROWS_INPUT = 250;
const MAX_PAYLOAD_CHARS = 18000;

export default defineEventHandler(async (event) => {
  await requireAuthSession(event);

  const body = (await readBody(event)) || {};
  const providerName = String(body.provider || '').trim().toLowerCase();
  const model = String(body.model || '').trim();
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';

  if (!ALLOWED_PROVIDERS.has(providerName)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid AI LLM provider is required' });
  }
  if (!apiKey) {
    throw createError({ statusCode: 400, statusMessage: 'Configured AI API key is required' });
  }
  if (!model || !isValidModelId(model)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid AI model identifier is required' });
  }

  const rawRows = Array.isArray(body.rows) ? body.rows.slice(0, MAX_ROWS_INPUT) : [];
  if (rawRows.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No table rows supplied for AI cleanup' });
  }

  const serialized = JSON.stringify(rawRows);
  if (serialized.length > MAX_PAYLOAD_CHARS) {
    throw createError({ statusCode: 413, statusMessage: 'Table payload too large for AI pass (max 18KB per batch)' });
  }

  const aiProvider = getProvider(providerName);
  const messages = [
    {
      role: 'system' as const,
      content: [
        'You clean noisy OCR or PDF-extracted financial/ERP spreadsheet tables.',
        'Fix OCR typos ONLY when obvious in headers/labels (never invent or change numbers/amounts/dates).',
        'Merge obvious wrapped description fragment rows into the parent row description cell and remove blank spacer rows.',
        'Return STRICT JSON ONLY (no markdown code fences) as: {"rows": [["col1", "col2", ...], ...]}.',
      ].join(' '),
    },
    {
      role: 'user' as const,
      content: `Clean and align these extracted table rows while preserving every original number verbatim:\n${serialized}`,
    },
  ];

  let rawResponse = '';
  for await (const chunk of aiProvider.chat({
    apiKey,
    model,
    messages,
    temperature: 0.1,
    maxTokens: 2500,
  })) {
    if (chunk.error) {
      throw createError({ statusCode: 502, statusMessage: chunk.error });
    }
    if (chunk.content) rawResponse += chunk.content;
  }

  const trimmed = rawResponse.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || !Array.isArray(parsed.rows)) {
      return { success: true, rows: rawRows, aiApplied: false };
    }
    const cleanRows = parsed.rows
      .slice(0, MAX_ROWS_INPUT)
      .filter((r: unknown) => Array.isArray(r))
      .map((r: unknown[]) => r.slice(0, 30).map(c => (c === null || c === undefined ? '' : String(c).slice(0, 500))));

    return {
      success: true,
      rows: cleanRows.length > 0 ? cleanRows : rawRows,
      aiApplied: cleanRows.length > 0,
    };
  } catch {
    return { success: true, rows: rawRows, aiApplied: false };
  }
});
