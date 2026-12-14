import mongoose, { Schema, Document } from 'mongoose';

export interface IQuotationSequence extends Document {
  firmId: mongoose.Types.ObjectId;
  docKind: 'QUOTATION' | 'ESTIMATE' | 'RATE_SCHEDULE' | 'PROPOSAL';
  financialYear: string;
  prefix: string;
  lastNo: number;
}

const QuotationSequenceSchema = new Schema<IQuotationSequence>({
  firmId: { type: Schema.Types.ObjectId, ref: 'Firm', required: true },
  docKind: {
    type: String,
    enum: ['QUOTATION', 'ESTIMATE', 'RATE_SCHEDULE', 'PROPOSAL'],
    required: true,
  },
  financialYear: { type: String, required: true },
  prefix: { type: String, required: true },
  lastNo: { type: Number, default: 0 },
});

QuotationSequenceSchema.index({ firmId: 1, docKind: 1, financialYear: 1 }, { unique: true });

export default (mongoose.models.QuotationSequence || mongoose.model<IQuotationSequence>('QuotationSequence', QuotationSequenceSchema)) as mongoose.Model<IQuotationSequence>;
