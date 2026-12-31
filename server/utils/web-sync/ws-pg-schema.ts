import type postgres from 'postgres';
import { createError } from 'h3';
import { connectSupaPostgres, getSupaPgStatus } from '../supa-pg.config';

const ensuredPools = new WeakSet<object>();
const ensureInFlight = new WeakMap<object, Promise<void>>();

export const WS_ENTITIES = [
  'company',
  'groups',
  'ledgers',
  'stock_items',
  'godowns',
  'vouchers',
  'voucher_ledger_entries',
  'voucher_inventory_entries',
  'ledger_period_balances',
] as const;

export type WsEntity = (typeof WS_ENTITIES)[number];

/**
 * Idempotently creates the isolated `ws_*` Web Sync schema inside Supabase PostgreSQL (SUPA_POSTGRESS).
 * Completely separate from MongoDB ERP collections and personal Password Vault tables.
 * Every synced row table enforces strict tenant isolation via `firm_id TEXT NOT NULL` in its PRIMARY KEY.
 */
export const ensureWebSyncPgSchema = async (sql: postgres.Sql<any>): Promise<void> => {
  if (ensuredPools.has(sql)) return;

  const existing = ensureInFlight.get(sql);
  if (existing) {
    await existing;
    return;
  }

  const run = (async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS ws_firm_links (
        firm_id       TEXT PRIMARY KEY,
        company_guid  TEXT NOT NULL,
        company_name  TEXT NOT NULL,
        linked_by     TEXT NOT NULL,
        linked_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_sync_at  TIMESTAMPTZ,
        last_batch_id TEXT
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ws_sync_batches (
        batch_id         TEXT PRIMARY KEY,
        firm_id          TEXT NOT NULL,
        company_guid     TEXT NOT NULL,
        company_name     TEXT NOT NULL,
        status           TEXT NOT NULL CHECK (status IN ('Planned', 'Uploading', 'Committed', 'Cancelled')),
        plan_json        JSONB NOT NULL,
        planned_counts   JSONB NOT NULL,
        uploaded_counts  JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_by_id    TEXT NOT NULL,
        created_by_email TEXT NOT NULL,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        committed_at     TIMESTAMPTZ
      )
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS ix_ws_sync_batches_firm_created
      ON ws_sync_batches (firm_id, created_at DESC)
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ws_audit_log (
        audit_id     BIGSERIAL PRIMARY KEY,
        firm_id      TEXT NOT NULL,
        batch_id     TEXT,
        action       TEXT NOT NULL,
        actor_id     TEXT NOT NULL,
        actor_email  TEXT NOT NULL,
        details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS ix_ws_audit_log_firm_created
      ON ws_audit_log (firm_id, created_at DESC)
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ws_company (
        firm_id        TEXT NOT NULL,
        record_key     TEXT NOT NULL,
        name           TEXT,
        gstin          TEXT,
        state          TEXT,
        country        TEXT,
        email          TEXT,
        phone          TEXT,
        address        TEXT,
        guid           TEXT,
        tally_version  TEXT,
        row_hash       TEXT NOT NULL,
        sync_batch_id  TEXT NOT NULL,
        is_deleted     BOOLEAN NOT NULL DEFAULT FALSE,
        synced_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (firm_id, record_key)
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ws_groups (
        firm_id        TEXT NOT NULL,
        record_key     TEXT NOT NULL,
        seq            BIGINT,
        name           TEXT,
        parent_seq     BIGINT,
        parent_name    TEXT,
        primary_group  TEXT,
        guid           TEXT,
        row_hash       TEXT NOT NULL,
        sync_batch_id  TEXT NOT NULL,
        is_deleted     BOOLEAN NOT NULL DEFAULT FALSE,
        synced_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (firm_id, record_key)
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ws_ledgers (
        firm_id         TEXT NOT NULL,
        record_key      TEXT NOT NULL,
        seq             BIGINT,
        name            TEXT,
        parent_seq      BIGINT,
        parent_name     TEXT,
        opening_balance NUMERIC(18, 2),
        gstin           TEXT,
        pan             TEXT,
        gst_reg_type    TEXT,
        state           TEXT,
        pincode         TEXT,
        country         TEXT,
        address         TEXT,
        email           TEXT,
        mobile          TEXT,
        guid            TEXT,
        row_hash        TEXT NOT NULL,
        sync_batch_id   TEXT NOT NULL,
        is_deleted      BOOLEAN NOT NULL DEFAULT FALSE,
        synced_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (firm_id, record_key)
      )
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS ix_ws_ledgers_firm_name
      ON ws_ledgers (firm_id, name) WHERE is_deleted = FALSE
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ws_stock_items (
        firm_id        TEXT NOT NULL,
        record_key     TEXT NOT NULL,
        seq            BIGINT,
        name           TEXT,
        parent_name    TEXT,
        base_unit      TEXT,
        hsn_code       TEXT,
        gst_rate       NUMERIC(8, 4),
        opening_qty    NUMERIC(18, 4),
        opening_rate   NUMERIC(18, 4),
        opening_value  NUMERIC(18, 2),
        costing_method TEXT,
        guid           TEXT,
        row_hash       TEXT NOT NULL,
        sync_batch_id  TEXT NOT NULL,
        is_deleted     BOOLEAN NOT NULL DEFAULT FALSE,
        synced_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (firm_id, record_key)
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ws_godowns (
        firm_id        TEXT NOT NULL,
        record_key     TEXT NOT NULL,
        seq            BIGINT,
        name           TEXT,
        parent_name    TEXT,
        address        TEXT,
        guid           TEXT,
        row_hash       TEXT NOT NULL,
        sync_batch_id  TEXT NOT NULL,
        is_deleted     BOOLEAN NOT NULL DEFAULT FALSE,
        synced_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (firm_id, record_key)
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ws_vouchers (
        firm_id             TEXT NOT NULL,
        record_key          TEXT NOT NULL,
        seq                 BIGINT,
        voucher_date        DATE,
        voucher_type_name   TEXT,
        voucher_type_parent TEXT,
        voucher_number      TEXT,
        reference           TEXT,
        party_ledger_name   TEXT,
        party_gstin         TEXT,
        party_state         TEXT,
        place_of_supply     TEXT,
        narration           TEXT,
        master_id           TEXT,
        total_debit         NUMERIC(18, 2),
        total_credit        NUMERIC(18, 2),
        voucher_amount      NUMERIC(18, 2),
        is_balanced         BOOLEAN NOT NULL DEFAULT FALSE,
        is_optional         BOOLEAN NOT NULL DEFAULT FALSE,
        is_cancelled        BOOLEAN NOT NULL DEFAULT FALSE,
        guid                TEXT,
        row_hash            TEXT NOT NULL,
        sync_batch_id       TEXT NOT NULL,
        is_deleted          BOOLEAN NOT NULL DEFAULT FALSE,
        synced_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (firm_id, record_key)
      )
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS ix_ws_vouchers_firm_date
      ON ws_vouchers (firm_id, voucher_date DESC) WHERE is_deleted = FALSE
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ws_voucher_ledger_entries (
        firm_id            TEXT NOT NULL,
        record_key         TEXT NOT NULL,
        voucher_seq        BIGINT NOT NULL,
        line_no            INTEGER NOT NULL,
        ledger_seq         BIGINT,
        ledger_name        TEXT,
        is_party           BOOLEAN NOT NULL DEFAULT FALSE,
        is_deemed_positive BOOLEAN NOT NULL DEFAULT FALSE,
        amount_signed      NUMERIC(18, 2),
        debit              NUMERIC(18, 2),
        credit             NUMERIC(18, 2),
        row_hash           TEXT NOT NULL,
        sync_batch_id      TEXT NOT NULL,
        is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
        synced_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (firm_id, record_key)
      )
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS ix_ws_vle_firm_voucher
      ON ws_voucher_ledger_entries (firm_id, voucher_seq) WHERE is_deleted = FALSE
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ws_voucher_inventory_entries (
        firm_id          TEXT NOT NULL,
        record_key       TEXT NOT NULL,
        voucher_seq      BIGINT NOT NULL,
        line_no          INTEGER NOT NULL,
        stock_item_seq   BIGINT,
        stock_item_name  TEXT,
        hsn_code         TEXT,
        godown_name      TEXT,
        quantity         NUMERIC(18, 4),
        unit_symbol      TEXT,
        rate             NUMERIC(18, 4),
        amount_signed    NUMERIC(18, 2),
        amount_abs       NUMERIC(18, 2),
        discount_or_extra NUMERIC(18, 2),
        batch_name       TEXT,
        description      TEXT,
        row_hash         TEXT NOT NULL,
        sync_batch_id    TEXT NOT NULL,
        is_deleted       BOOLEAN NOT NULL DEFAULT FALSE,
        synced_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (firm_id, record_key)
      )
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS ix_ws_vie_firm_voucher
      ON ws_voucher_inventory_entries (firm_id, voucher_seq) WHERE is_deleted = FALSE
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ws_ledger_period_balances (
        firm_id         TEXT NOT NULL,
        record_key      TEXT NOT NULL,
        ledger_seq      BIGINT,
        ledger_name     TEXT,
        period_index    INTEGER NOT NULL,
        debit           NUMERIC(18, 2),
        credit          NUMERIC(18, 2),
        closing_balance NUMERIC(18, 2),
        row_hash        TEXT NOT NULL,
        sync_batch_id   TEXT NOT NULL,
        is_deleted      BOOLEAN NOT NULL DEFAULT FALSE,
        synced_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (firm_id, record_key)
      )
    `;

    ensuredPools.add(sql);
  })();

  ensureInFlight.set(sql, run);
  try {
    await run;
  } finally {
    ensureInFlight.delete(sql);
  }
};

/**
 * Returns an active SUPA_POSTGRESS client with `ws_*` tables ready,
 * or fails closed with HTTP 503 if unconfigured or unreachable.
 */
export const requireWebSyncSql = async (): Promise<postgres.Sql<any>> => {
  const sql = await connectSupaPostgres();
  if (!sql) {
    const status = getSupaPgStatus();
    throw createError({
      statusCode: 503,
      statusMessage: 'Service Unavailable',
      message: status.configured
        ? 'Web Sync database (SUPA_POSTGRESS) is currently unreachable.'
        : 'Web Sync database (SUPA_POSTGRESS) is not configured.',
    });
  }

  await ensureWebSyncPgSchema(sql);
  return sql;
};

export const WS_TABLE_MAP: Record<WsEntity, string> = {
  company: 'ws_company',
  groups: 'ws_groups',
  ledgers: 'ws_ledgers',
  stock_items: 'ws_stock_items',
  godowns: 'ws_godowns',
  vouchers: 'ws_vouchers',
  voucher_ledger_entries: 'ws_voucher_ledger_entries',
  voucher_inventory_entries: 'ws_voucher_inventory_entries',
  ledger_period_balances: 'ws_ledger_period_balances',
};
