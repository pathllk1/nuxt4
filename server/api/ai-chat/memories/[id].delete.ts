import { defineEventHandler, createError } from 'h3';
import { deleteUserMemory } from '../../../utils/ai-chat/memoryService';
import { requireAuthSession } from '../../../utils/auth';

export default defineEventHandler(async (event) => {
  const auth = await requireAuthSession(event);
  const userId = auth._id.toString();

  const id = event.context.params?.id;
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Memory ID is required' });
  }

  const deleted = await deleteUserMemory(id, userId);
  if (!deleted) {
    throw createError({ statusCode: 404, statusMessage: 'Memory not found' });
  }

  return {
    success: true,
    data: null,
    message: 'Memory deleted',
  };
});
