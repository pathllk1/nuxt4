import { defineEventHandler, readBody, createError } from 'h3';
import { addUserMemory } from '../../../utils/ai-chat/memoryService';
import { requireAuthSession } from '../../../utils/auth';

export default defineEventHandler(async (event) => {
  const auth = await requireAuthSession(event);
  const userId = auth._id.toString();

  const body = (await readBody(event)) || {};
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  const category = typeof body.category === 'string' ? body.category : 'fact';
  const sourceConversationId = typeof body.sourceConversationId === 'string' ? body.sourceConversationId : undefined;

  if (!content) {
    throw createError({ statusCode: 400, statusMessage: 'Memory content is required' });
  }

  try {
    const memory = await addUserMemory(userId, content, category, sourceConversationId);
    return {
      success: true,
      data: memory,
      message: 'Memory saved',
    };
  } catch (err: any) {
    throw createError({ statusCode: 400, statusMessage: err?.message || 'Failed to save memory' });
  }
});
