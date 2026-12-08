import type postgres from 'postgres';

/**
 * Ensures the `documents` table and its Work Order child tables
 * (variations, running bills, payments, attachments) exist and are migrated non-destructively.
 */
export const initDocumentsPgSchema = async (clientSql: postgres.Sql<any> | null): Promise<void> => {
  if (!clientSql) return;

  try {
    // 1. Master documents / work orders table
    await clientSql`
      CREATE TABLE IF NOT EXISTS documents (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          firm_id VARCHAR(24) NOT NULL,
          user_id VARCHAR(24) NOT NULL,
          doc_category VARCHAR(32) NOT NULL DEFAULT 'CLIENT_WO',
          name VARCHAR(255) NOT NULL,
          reference_number VARCHAR(255) NOT NULL,
          party_name VARCHAR(255),
          project_site VARCHAR(255),
          description TEXT,
          start_date DATE,
          original_expiry_date DATE,
          closed_date DATE,
          extended_expiry_date DATE,
          value DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
          base_value DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
          status VARCHAR(50) NOT NULL DEFAULT 'Active',
          file_url TEXT,
          file_name VARCHAR(255),
          file_size BIGINT,
          file_type VARCHAR(100),
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // Safe non-destructive migrations for existing live tables
    await clientSql`
      ALTER TABLE documents
      ADD COLUMN IF NOT EXISTS doc_category VARCHAR(32) NOT NULL DEFAULT 'CLIENT_WO',
      ADD COLUMN IF NOT EXISTS party_name VARCHAR(255),
      ADD COLUMN IF NOT EXISTS project_site VARCHAR(255),
      ADD COLUMN IF NOT EXISTS base_value DECIMAL(15, 2);
    `;

    // Make original_expiry_date optional for open-ended Work Orders
    await clientSql`
      ALTER TABLE documents
      ALTER COLUMN original_expiry_date DROP NOT NULL;
    `;

    // Upgrade file_url from VARCHAR(1000) to TEXT to prevent length errors
    await clientSql`
      ALTER TABLE documents
      ALTER COLUMN file_url TYPE TEXT;
    `;

    // Backfill base_value from existing value column on first migration
    await clientSql`
      UPDATE documents
      SET base_value = COALESCE(value, 0.00)
      WHERE base_value IS NULL;
    `;

    await clientSql`
      ALTER TABLE documents
      ALTER COLUMN base_value SET DEFAULT 0.00;
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_documents_firm ON documents(firm_id);
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_documents_firm_category ON documents(firm_id, doc_category);
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_documents_expiry ON documents(extended_expiry_date, original_expiry_date);
    `;

    // 2. Work Order Variations / Amendments
    await clientSql`
      CREATE TABLE IF NOT EXISTS document_variations (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          firm_id VARCHAR(24) NOT NULL,
          variation_no VARCHAR(100) NOT NULL,
          variation_date DATE NOT NULL,
          variation_type VARCHAR(20) NOT NULL DEFAULT 'ADDITION',
          amount DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
          extended_expiry_date DATE,
          remarks TEXT,
          file_url TEXT,
          file_name VARCHAR(255),
          file_size BIGINT,
          file_type VARCHAR(100),
          created_by VARCHAR(24),
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_doc_variations_doc ON document_variations(document_id, variation_date ASC);
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_doc_variations_firm ON document_variations(firm_id);
    `;

    // 3. Running Account (RA) Bills
    await clientSql`
      CREATE TABLE IF NOT EXISTS document_running_bills (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          firm_id VARCHAR(24) NOT NULL,
          bill_no VARCHAR(100) NOT NULL,
          bill_date DATE NOT NULL,
          bill_amount DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
          remarks TEXT,
          file_url TEXT,
          file_name VARCHAR(255),
          file_size BIGINT,
          file_type VARCHAR(100),
          created_by VARCHAR(24),
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_doc_ra_bills_doc ON document_running_bills(document_id, bill_date ASC);
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_doc_ra_bills_firm ON document_running_bills(firm_id);
    `;

    // 4. Payments Received / Paid
    await clientSql`
      CREATE TABLE IF NOT EXISTS document_payments (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          running_bill_id UUID REFERENCES document_running_bills(id) ON DELETE SET NULL,
          firm_id VARCHAR(24) NOT NULL,
          payment_date DATE NOT NULL,
          amount DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
          payment_mode VARCHAR(50) NOT NULL DEFAULT 'Bank / NEFT',
          reference_no VARCHAR(255),
          remarks TEXT,
          file_url TEXT,
          file_name VARCHAR(255),
          file_size BIGINT,
          file_type VARCHAR(100),
          created_by VARCHAR(24),
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_doc_payments_doc ON document_payments(document_id, payment_date ASC);
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_doc_payments_bill ON document_payments(running_bill_id);
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_doc_payments_firm ON document_payments(firm_id);
    `;

    // 5. Additional Attachments per Document / Work Order
    await clientSql`
      CREATE TABLE IF NOT EXISTS document_attachments (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          firm_id VARCHAR(24) NOT NULL,
          label VARCHAR(255),
          file_url TEXT NOT NULL,
          file_name VARCHAR(255) NOT NULL,
          file_size BIGINT,
          file_type VARCHAR(100),
          created_by VARCHAR(24),
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_doc_attachments_doc ON document_attachments(document_id, created_at DESC);
    `;

    console.log('✅ PostgreSQL `documents` & Work Order tracking tables verified/initialized');
  } catch (err: any) {
    console.error('⚠️ Failed to initialize `documents` schema:', err?.message || err);
    throw err;
  }
};
