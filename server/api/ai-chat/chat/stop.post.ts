import mongoose from 'mongoose';
import { defineEventHandler, readBody, createError } from 'h3';
import AiConversation from '../../../models/AiConversation';
import { stopGeneration } from '../../../utils/ai-chat/aiChatService';
import { requireAuthSession } from '../../../utils/auth';

export default defineEventHandler(async (event) => {
  const auth = await requireAuthSession(event);
  const userId = auth._id.toString();

  const body = await readBody(event);
  const { conversationId } = body || {};

  if (!conversationId || typeof conversationId !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Conversation ID is required' });
  }

  if (!mongoose.Types.ObjectId.isValid(conversationId)) {
    throw createError({ statusCode: 404, statusMessage: 'Conversation not found' });
  }

  const owned = await AiConversation.exists({ _id: conversationId, user_id: userId });
  if (!owned) {
    throw createError({ statusCode: 404, statusMessage: 'Conversation not found' });
  }

  const stopped = stopGeneration(conversationId, userId);
  return {
    success: true,
    data: { stopped },
    message: stopped ? 'Generation stopped' : 'No active generation found',
  };
});
