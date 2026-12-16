import mongoose, { Schema, Document } from 'mongoose';
import type { QuotationKind, QuotationTemplateCategory, QuotationTermsConfig } from '~~/shared/utils/quotation-doc';

export interface IQuotationTemplate extends Document {
  firm_id: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  category: QuotationTemplateCategory;
  scope: 'FULL_DOC' | 'SNIPPET';
  doc_kind: QuotationKind;
  body_doc: Record<string, any>;
  summary_config?: Record<string, any>;
  terms_config?: QuotationTermsConfig;
  created_by: string;
  updated_by?: string;
  created_at: Date;
  updated_at: Date;
}

const QuotationTemplateSchema = new Schema<IQuotationTemplate>(
  {
    firm_id: { type: Schema.Types.ObjectId, ref: 'Firm', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 400 },
    category: {
      type: String,
      enum: ['PANEL_BOQ', 'RATE_MATRIX', 'SERVICE_PROPOSAL', 'TERMS_SNIPPET', 'GENERAL'],
      default: 'GENERAL',
    },
    scope: {
      type: String,
      enum: ['FULL_DOC', 'SNIPPET'],
      default: 'FULL_DOC',
    },
    doc_kind: {
      type: String,
      enum: ['QUOTATION', 'ESTIMATE', 'RATE_SCHEDULE', 'PROPOSAL'],
      default: 'QUOTATION',
    },
    body_doc: { type: Schema.Types.Mixed, required: true },
    summary_config: { type: Schema.Types.Mixed },
    terms_config: { type: Schema.Types.Mixed, default: undefined },
    created_by: { type: String, required: true },
    updated_by: { type: String },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

QuotationTemplateSchema.index({ firm_id: 1, scope: 1, updated_at: -1 });

export default (mongoose.models.QuotationTemplate || mongoose.model<IQuotationTemplate>('QuotationTemplate', QuotationTemplateSchema)) as mongoose.Model<IQuotationTemplate>;
