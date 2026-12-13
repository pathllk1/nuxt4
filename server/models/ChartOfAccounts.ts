import mongoose, { Schema, Document } from 'mongoose';

export interface IChartOfAccounts extends Document {
  firm_id: mongoose.Types.ObjectId;
  firmId?: mongoose.Types.ObjectId;
  account_name: string;
  account_type: string;
  /** P&L vs Balance Sheet classification. Used by year-end closing wizard.
   *  When null, the engine derives this from account_type at runtime. */
  bs_classification?: 'PNL' | 'BALANCE_SHEET' | null;
  pan?: string | null;
  aadhaar_number?: string | null;
  gstin?: string | null;
  phone?: string | null;
  email?: string | null;
  hsn_sac?: string | null;
  gst_rate?: number | null;
  description?: string | null;
  bank_name?: string | null;
  account_number?: string | null;
  ifsc_code?: string | null;
  branch_name?: string | null;
  account_type_code?: string | null;
  account_code?: string | null;
  is_system: boolean;
  is_active: boolean;
  created_by?: mongoose.Types.ObjectId | null;
  updated_by?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const chartOfAccountsSchema = new Schema<IChartOfAccounts>(
  {
    firm_id: {
      type: Schema.Types.ObjectId,
      ref: 'Firm',
      required: true,
      index: true,
    },
    firmId: {
      type: Schema.Types.ObjectId,
      ref: 'Firm',
      index: true,
    },
    account_name: {
      type: String,
      required: true,
      trim: true,
    },
    account_type: {
      type: String,
      required: true,
    },
    bs_classification: {
      type: String,
      enum: ['PNL', 'BALANCE_SHEET', null],
      default: null,
    },
    pan: {
      type: String,
      default: null,
      trim: true,
      uppercase: true,
    },
    aadhaar_number: {
      type: String,
      default: null,
      trim: true,
    },
    gstin: {
      type: String,
      default: null,
      trim: true,
      uppercase: true,
    },
    phone: {
      type: String,
      default: null,
      trim: true,
    },
    email: {
      type: String,
      default: null,
      trim: true,
      lowercase: true,
    },
    hsn_sac: {
      type: String,
      default: null,
      trim: true,
    },
    gst_rate: {
      type: Number,
      default: null,
    },
    description: {
      type: String,
      default: null,
      trim: true,
    },
    bank_name: {
      type: String,
      default: null,
      trim: true,
    },
    account_number: {
      type: String,
      default: null,
      trim: true,
    },
    ifsc_code: {
      type: String,
      default: null,
      trim: true,
      uppercase: true,
    },
    branch_name: {
      type: String,
      default: null,
      trim: true,
    },
    account_type_code: {
      type: String,
      default: '10',
      trim: true,
    },
    account_code: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    is_system: {
      type: Boolean,
      default: false,
    },
    is_active: {
      type: Boolean,
      default: true,
    },
    created_by: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updated_by: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

chartOfAccountsSchema.pre('save', function () {
  if (this.firmId && !this.firm_id) this.firm_id = this.firmId;
  if (this.firm_id && !this.firmId) this.firmId = this.firm_id;
});

chartOfAccountsSchema.index(
  { firm_id: 1, account_name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } }
);
chartOfAccountsSchema.index(
  { firmId: 1, account_name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } }
);
chartOfAccountsSchema.index({ firmId: 1, account_code: 1 });
chartOfAccountsSchema.index({ firm_id: 1, account_code: 1 });

export default (mongoose.models.ChartOfAccounts as mongoose.Model<IChartOfAccounts>) || mongoose.model<IChartOfAccounts>('ChartOfAccounts', chartOfAccountsSchema);
