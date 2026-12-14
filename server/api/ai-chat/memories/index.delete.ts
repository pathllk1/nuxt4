import { defineEventHandler } from 'h3';
import { clearUserMemories } from '../../../utils/ai-chat/memoryService';
import { requireAuthSession } from '../../../utils/auth';

export default defineEventHandler(async (event) => {
  const auth = await requireAuthSession(event);
  const userId = auth._id.toString();

  const deletedCount = await clearUserMemories(userId);
  return {
    success: true,
    data: { deletedCount },
    message: `${deletedCount} memories cleared`,
  };
});
