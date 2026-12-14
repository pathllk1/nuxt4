import mongoose from 'mongoose';
import AiMemory, { type AiMemoryCategory } from '../../models/AiMemory';

export interface FormattedAiMemory {
  id: string;
  user_id: string;
  content: string;
  category: AiMemoryCategory;
  source_conversation_id?: string;
  created_at: string;
  updated_at: string;
}

const ALLOWED_CATEGORIES: Set<AiMemoryCategory> = new Set([
  'preference',
  'fact',
  'context',
  'instruction',
]);

const MAX_MEMORY_LENGTH = 1000;
const MAX_PROMPT_MEMORY_CHARS = 4000;

function formatMemoryDoc(doc: any): FormattedAiMemory {
  return {
    id: doc._id.toString(),
    user_id: doc.user_id,
    content: doc.content,
    category: doc.category || 'fact',
    source_conversation_id: doc.source_conversation_id || undefined,
    created_at: doc.created_at ? new Date(doc.created_at).toISOString() : new Date().toISOString(),
    updated_at: doc.updated_at ? new Date(doc.updated_at).toISOString() : new Date().toISOString(),
  };
}

/**
 * Retrieves saved persistent cross-conversation memories for a user.
 */
export async function getUserMemories(userId: string, limit = 50): Promise<FormattedAiMemory[]> {
  if (!userId) throw new Error('User ID is required');
  const docs: any[] = await AiMemory.find({ user_id: userId })
    .sort({ updated_at: -1 })
    .limit(limit)
    .lean();
  return docs.map(formatMemoryDoc);
}

/**
 * Persists a new memory (or refreshes timestamp/category if an exact duplicate exists for the user).
 */
export async function addUserMemory(
  userId: string,
  rawContent: string,
  rawCategory: string = 'fact',
  sourceConversationId?: string
): Promise<FormattedAiMemory> {
  if (!userId) throw new Error('User ID is required');
  const content = typeof rawContent === 'string' ? rawContent.trim() : '';
  if (!content) {
    throw new Error('Memory content cannot be empty');
  }
  if (content.length > MAX_MEMORY_LENGTH) {
    throw new Error(`Memory content exceeds ${MAX_MEMORY_LENGTH} characters`);
  }

  const normalizedCat = String(rawCategory || 'fact').toLowerCase() as AiMemoryCategory;
  const category: AiMemoryCategory = ALLOWED_CATEGORIES.has(normalizedCat) ? normalizedCat : 'fact';

  const existing: any = await AiMemory.findOne({ user_id: userId, content });
  if (existing) {
    existing.category = category;
    if (sourceConversationId) existing.source_conversation_id = sourceConversationId;
    await existing.save();
    return formatMemoryDoc(existing.toObject());
  }

  const created: any = await AiMemory.create({
    user_id: userId,
    content,
    category,
    source_conversation_id: sourceConversationId,
  });
  return formatMemoryDoc(created.toObject());
}

/**
 * Deletes a single memory item owned by the given user.
 */
export async function deleteUserMemory(id: string, userId: string): Promise<boolean> {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return false;
  const res = await AiMemory.deleteOne({ _id: id, user_id: userId });
  return (res.deletedCount || 0) > 0;
}

/**
 * Deletes all saved memories owned by the given user.
 */
export async function clearUserMemories(userId: string): Promise<number> {
  if (!userId) throw new Error('User ID is required');
  const res = await AiMemory.deleteMany({ user_id: userId });
  return res.deletedCount || 0;
}

/**
 * Formats user memories into a bounded system prompt block without exceeding TPM limits.
 */
export function buildMemorySystemPrompt(memories: FormattedAiMemory[]): string | null {
  if (!memories || memories.length === 0) return null;

  const lines: string[] = [
    '--- Persistent User Memory ---',
    'The following verified preferences and facts were saved by this user across previous conversations. Apply them naturally when relevant:',
  ];

  let usedChars = lines.join('\n').length;
  for (const m of memories) {
    const entry = `- [${m.category}] ${m.content}`;
    if (usedChars + entry.length + 1 > MAX_PROMPT_MEMORY_CHARS) break;
    lines.push(entry);
    usedChars += entry.length + 1;
  }

  lines.push('--- End Persistent User Memory ---');
  return lines.join('\n');
}
