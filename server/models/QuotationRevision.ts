import mongoose, { Schema, Document } from 'mongoose';
import type { QuotationTermsConfig } from '~~/shared/utils/quotation-doc';

export interface IQuotationRevision extends Document {
  firm_id: mongoose.Types.ObjectId;
  quotation_id: mongoose.Types.ObjectId;
  quotation_no: string;
  revision_no: number;
  subject: string;
  customer_snapshot: Record<string, any>;
  body_doc: Record<string, any>;
  summary_config: Record<string, any>;
  terms_config?: QuotationTermsConfig;
  change_note?: string;
  created_by: string;
  created_at: Date;
}

const QuotationRevisionSchema = new Schema<IQuotationRevision>(
  {
    firm_id: { type: Schema.Types.ObjectId, ref: 'Firm', required: true, index: true },
    quotation_id: { type: Schema.Types.ObjectId, ref: 'Quotation', required: true, index: true },
    quotation_no: { type: String, required: true },
    revision_no: { type: Number, required: true, min: 0 },
    subject: { type: String, required: true },
    customer_snapshot: { type: Schema.Types.Mixed, required: true },
    body_doc: { type: Schema.Types.Mixed, required: true },
    summary_config: { type: Schema.Types.Mixed, required: true },
    terms_config: { type: Schema.Types.Mixed, default: undefined },
    change_note: { type: String, maxlength: 500 },
    created_by: { type: String, required: true },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: false },
  }
);

QuotationRevisionSchema.index({ quotation_id: 1, revision_no: -1 }, { unique: true });

export default (mongoose.models.QuotationRevision || mongoose.model<IQuotationRevision>('QuotationRevision', QuotationRevisionSchema)) as mongoose.Model<IQuotationRevision>;
