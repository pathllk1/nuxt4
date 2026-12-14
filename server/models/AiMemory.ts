import mongoose, { Schema, Document } from 'mongoose';

export type AiMemoryCategory = 'preference' | 'fact' | 'context' | 'instruction';

export interface IAiMemory extends Document {
  user_id: string;
  content: string;
  category: AiMemoryCategory;
  source_conversation_id?: string;
  created_at: Date;
  updated_at: Date;
}

const AiMemorySchema: Schema = new Schema({
  user_id: { type: String, required: true, index: true },
  content: { type: String, required: true, trim: true, maxlength: 1000 },
  category: {
    type: String,
    enum: ['preference', 'fact', 'context', 'instruction'],
    default: 'fact',
  },
  source_conversation_id: { type: String },
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
});

AiMemorySchema.index({ user_id: 1, updated_at: -1 });

export default (mongoose.models.AiMemory || mongoose.model<IAiMemory>('AiMemory', AiMemorySchema)) as mongoose.Model<IAiMemory>;
