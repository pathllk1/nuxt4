import { defineEventHandler, createError } from 'h3';
import { truncateLastTurn } from '../../../../utils/ai-chat/aiChatService';
import { requireAuthSession } from '../../../../utils/auth';

export default defineEventHandler(async (event) => {
  const auth = await requireAuthSession(event);
  const userId = auth._id.toString();

  const id = event.context.params?.id;
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Conversation ID is required' });
  }

  const result = await truncateLastTurn(id, userId);
  if (!result) {
    throw createError({ statusCode: 404, statusMessage: 'Conversation not found' });
  }

  return {
    success: true,
    data: result,
    message: 'Last turn removed for regeneration',
  };
});
