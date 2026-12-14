import { defineEventHandler, createError, readBody } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import { getProvider } from '~~/server/utils/ai-chat/providers';
import { isValidModelId } from '~~/server/utils/ai-chat/providers/base';

export default defineEventHandler(async (event) => {
  await requireSuperAdmin(event);

  try {
    const { tableName, dbType, payload, provider, model, apiKey } = await readBody(event);

    if (!payload || !provider || !model || !apiKey) {
      throw createError({ statusCode: 400, statusMessage: 'Payload, provider, model, and apiKey are required' });
    }
    if (!isValidModelId(String(model))) {
      throw createError({ statusCode: 400, statusMessage: 'Valid AI model identifier is required' });
    }

    const p = getProvider(provider);

    const systemPrompt = `You are a Senior Data Analyst and Database Administrator.
Analyze the following redacted CSV data excerpt from table/collection "${tableName}" (${dbType}).
Provide actionable business insights, identify anomalies, data quality issues, and performance optimizations.
Format output in clean plain text / Markdown headings and bullet points (do NOT emit raw HTML tags).`;

    const userPrompt = `Dataset Excerpt (${tableName}):\n\n${payload}\n\nPlease generate diagnostic report.`;

    let assistantResponse = '';

    for await (const chunk of p.chat({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      model,
      apiKey,
    })) {
      if (chunk.error) {
        let parsedError: any = null;
        try {
          parsedError = JSON.parse(chunk.error);
        } catch {
          parsedError = null;
        }
        const statusCode = parsedError?.type === 'RATE_LIMITED' ? 429 : 502;
        throw createError({
          statusCode,
          statusMessage: parsedError?.message || chunk.error,
        });
      }
      if (chunk.content) {
        assistantResponse += chunk.content;
      }
    }

    return {
      success: true,
      analysis: assistantResponse ? assistantResponse.trim() : 'No response generated',
    };
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'AI Data Analysis failed',
    });
  }
});
