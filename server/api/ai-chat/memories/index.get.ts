import { defineEventHandler } from 'h3';
import { getUserMemories } from '../../../utils/ai-chat/memoryService';
import { requireAuthSession } from '../../../utils/auth';

export default defineEventHandler(async (event) => {
  const auth = await requireAuthSession(event);
  const userId = auth._id.toString();

  const memories = await getUserMemories(userId);
  return {
    success: true,
    data: memories,
    message: 'Memories retrieved',
  };
});
