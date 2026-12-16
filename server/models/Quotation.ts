import mongoose, { Schema, Document } from 'mongoose';
import type { QuotationKind, QuotationStatus, QuotationTermsConfig } from '~~/shared/utils/quotation-doc';

export interface IQuotation extends Document {
  firm_id: mongoose.Types.ObjectId;
  quotation_no: string;
  revision_no: number;
  doc_kind: QuotationKind;
  status: QuotationStatus;
  issue_date: string;
  valid_until?: string;
  subject: string;
  reference?: string;
  party_id?: mongoose.Types.ObjectId | null;
  customer_snapshot: {
    name: string;
    company?: string;
    attention?: string;
    email?: string;
    phone?: string;
    gstin?: string;
    address?: string;
    state?: string;
  };
  firm_gstin?: string;
  body_mode: 'DYNAMIC_DOC' | 'EXTERNAL_FILE';
  body_doc: Record<string, any>;
  summary_config: {
    enabled: boolean;
    currency: string;
    show_gst_breakdown: boolean;
    gst_mode: 'intra-state' | 'inter-state' | 'inclusive' | 'none';
    gst_rate: number;
    subtotal_override: number | null;
    tax_amount: number | null;
    grand_total: number | null;
    amount_in_words: boolean;
  };
  terms_config?: QuotationTermsConfig;
  external_attachment?: {
    filename: string;
    mime_type: string;
    size_bytes: number;
    data_base64: string;
    uploaded_at: Date;
  } | null;
  internal_notes?: string;
  estimated_cost?: number | null;
  estimated_margin_pct?: number | null;
  converted_refs?: Array<{
    target_type: 'PROFORMA' | 'SALES' | 'WORK_ORDER';
    target_id: string;
    target_no?: string;
    converted_at: Date;
    converted_by: string;
  }>;
  created_by: string;
  updated_by?: string;
  created_at: Date;
  updated_at: Date;
}

const QuotationSchema = new Schema<IQuotation>(
  {
    firm_id: { type: Schema.Types.ObjectId, ref: 'Firm', required: true, index: true },
    quotation_no: { type: String, required: true, trim: true },
    revision_no: { type: Number, default: 0, min: 0 },
    doc_kind: {
      type: String,
      enum: ['QUOTATION', 'ESTIMATE', 'RATE_SCHEDULE', 'PROPOSAL'],
      default: 'QUOTATION',
      required: true,
    },
    status: {
      type: String,
      enum: ['DRAFT', 'SENT', 'REVISED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CONVERTED'],
      default: 'DRAFT',
      index: true,
    },
    issue_date: { type: String, required: true },
    valid_until: { type: String },
    subject: { type: String, required: true, trim: true, maxlength: 400 },
    reference: { type: String, trim: true, maxlength: 150 },
    party_id: { type: Schema.Types.ObjectId, ref: 'Party', default: null },
    customer_snapshot: {
      name: { type: String, required: true, trim: true, maxlength: 200 },
      company: { type: String, trim: true, maxlength: 200 },
      attention: { type: String, trim: true, maxlength: 200 },
      email: { type: String, trim: true, maxlength: 200 },
      phone: { type: String, trim: true, maxlength: 40 },
      gstin: { type: String, trim: true, maxlength: 20 },
      address: { type: String, trim: true, maxlength: 500 },
      state: { type: String, trim: true, maxlength: 100 },
    },
    firm_gstin: { type: String, trim: true, maxlength: 20 },
    body_mode: {
      type: String,
      enum: ['DYNAMIC_DOC', 'EXTERNAL_FILE'],
      default: 'DYNAMIC_DOC',
    },
    body_doc: { type: Schema.Types.Mixed, required: true },
    summary_config: {
      enabled: { type: Boolean, default: false },
      currency: { type: String, default: 'INR' },
      show_gst_breakdown: { type: Boolean, default: false },
      gst_mode: {
        type: String,
        enum: ['intra-state', 'inter-state', 'inclusive', 'none'],
        default: 'none',
      },
      gst_rate: { type: Number, default: 18 },
      subtotal_override: { type: Number, default: null },
      tax_amount: { type: Number, default: null },
      grand_total: { type: Number, default: null },
      amount_in_words: { type: Boolean, default: true },
    },
    terms_config: { type: Schema.Types.Mixed, default: undefined },
    external_attachment: {
      type: {
        filename: String,
        mime_type: String,
        size_bytes: Number,
        data_base64: String,
        uploaded_at: Date,
      },
      default: null,
    },
    internal_notes: { type: String, maxlength: 4000 },
    estimated_cost: { type: Number, default: null },
    estimated_margin_pct: { type: Number, default: null },
    converted_refs: [
      {
        target_type: { type: String, enum: ['PROFORMA', 'SALES', 'WORK_ORDER'] },
        target_id: { type: String },
        target_no: { type: String },
        converted_at: { type: Date },
        converted_by: { type: String },
      },
    ],
    created_by: { type: String, required: true },
    updated_by: { type: String },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

QuotationSchema.index({ firm_id: 1, quotation_no: 1 }, { unique: true });
QuotationSchema.index({ firm_id: 1, updated_at: -1 });

export default (mongoose.models.Quotation || mongoose.model<IQuotation>('Quotation', QuotationSchema)) as mongoose.Model<IQuotation>;
