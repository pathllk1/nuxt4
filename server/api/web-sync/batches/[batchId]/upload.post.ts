import { createError, defineEventHandler, getRouterParam, readBody } from 'h3';
import { requireWebSyncFirmAdmin } from '../../../../utils/web-sync/ws-auth';
import { requireWebSyncSql, type WsEntity } from '../../../../utils/web-sync/ws-pg-schema';
import {
  assertBatchId,
  assertHash,
  assertKey,
  cleanBool,
  cleanDate,
  cleanInt,
  cleanNum,
  cleanStr,
  validateUploadChunkRequest,
} from '../../../../utils/web-sync/ws-validators';

/**
 * POST /api/web-sync/batches/:batchId/upload
 * Uploads a chunk (<=500 records) for one entity into SUPA_POSTGRESS inside a single transaction,
 * strictly enforcing firm_id isolation and batch ownership.
 */
export default defineEventHandler(async (event) => {
  const batchId = assertBatchId(getRouterParam(event, 'batchId'));
  const req = validateUploadChunkRequest(await readBody(event));
  const { firm } = await requireWebSyncFirmAdmin(event, req.firmId);
  const sql = await requireWebSyncSql();

  const [batch] = await sql`
    SELECT batch_id, firm_id, status, uploaded_counts
    FROM ws_sync_batches
    WHERE batch_id = ${batchId} AND firm_id = ${firm.firmId}
  `;

  if (!batch) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found', message: 'Sync batch not found for this firm.' });
  }
  if (batch.status !== 'Planned' && batch.status !== 'Uploading') {
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      message: `Cannot upload to batch in status '${batch.status}'.`,
    });
  }

  let upserted = 0;

  await sql.begin(async (tx: any) => {
    for (const r of req.records) {
      await upsertEntityRow(tx, req.entity, firm.firmId, batchId, r);
      upserted++;
    }

    const currentCounts = (batch.uploaded_counts || {}) as Record<string, number>;
    currentCounts[req.entity] = Number(currentCounts[req.entity] || 0) + upserted;

    await tx`
      UPDATE ws_sync_batches
      SET status = 'Uploading',
          uploaded_counts = ${tx.json(currentCounts)},
          updated_at = NOW()
      WHERE batch_id = ${batchId} AND firm_id = ${firm.firmId}
    `;
  });

  return {
    success: true,
    batchId,
    entity: req.entity,
    upserted,
  };
});

async function upsertEntityRow(
  tx: any,
  entity: WsEntity,
  firmId: string,
  batchId: string,
  r: Record<string, unknown>
): Promise<void> {
  const key = assertKey(r.record_key, `${entity}.record_key`);
  const hash = assertHash(r.row_hash);

  switch (entity) {
    case 'company':
      await tx`
        INSERT INTO ws_company (firm_id, record_key, name, gstin, state, country, email, phone, address, guid, tally_version, row_hash, sync_batch_id, is_deleted, synced_at)
        VALUES (${firmId}, ${key}, ${cleanStr(r.name, 200)}, ${cleanStr(r.gstin, 20)}, ${cleanStr(r.state, 100)}, ${cleanStr(r.country, 100)}, ${cleanStr(r.email, 200)}, ${cleanStr(r.phone, 50)}, ${cleanStr(r.address, 1000)}, ${cleanStr(r.guid, 128)}, ${cleanStr(r.tally_version, 64)}, ${hash}, ${batchId}, FALSE, NOW())
        ON CONFLICT (firm_id, record_key) DO UPDATE SET
          name = EXCLUDED.name, gstin = EXCLUDED.gstin, state = EXCLUDED.state, country = EXCLUDED.country,
          email = EXCLUDED.email, phone = EXCLUDED.phone, address = EXCLUDED.address, guid = EXCLUDED.guid,
          tally_version = EXCLUDED.tally_version, row_hash = EXCLUDED.row_hash, sync_batch_id = EXCLUDED.sync_batch_id,
          is_deleted = FALSE, synced_at = NOW()
      `;
      break;

    case 'groups':
      await tx`
        INSERT INTO ws_groups (firm_id, record_key, seq, name, parent_seq, parent_name, primary_group, guid, row_hash, sync_batch_id, is_deleted, synced_at)
        VALUES (${firmId}, ${key}, ${cleanInt(r.seq)}, ${cleanStr(r.name, 255)}, ${cleanInt(r.parent_seq)}, ${cleanStr(r.parent_name, 255)}, ${cleanStr(r.primary_group, 255)}, ${cleanStr(r.guid, 128)}, ${hash}, ${batchId}, FALSE, NOW())
        ON CONFLICT (firm_id, record_key) DO UPDATE SET
          seq = EXCLUDED.seq, name = EXCLUDED.name, parent_seq = EXCLUDED.parent_seq, parent_name = EXCLUDED.parent_name,
          primary_group = EXCLUDED.primary_group, guid = EXCLUDED.guid, row_hash = EXCLUDED.row_hash,
          sync_batch_id = EXCLUDED.sync_batch_id, is_deleted = FALSE, synced_at = NOW()
      `;
      break;

    case 'ledgers':
      await tx`
        INSERT INTO ws_ledgers (firm_id, record_key, seq, name, parent_seq, parent_name, opening_balance, gstin, pan, gst_reg_type, state, pincode, country, address, email, mobile, guid, row_hash, sync_batch_id, is_deleted, synced_at)
        VALUES (${firmId}, ${key}, ${cleanInt(r.seq)}, ${cleanStr(r.name, 255)}, ${cleanInt(r.parent_seq)}, ${cleanStr(r.parent_name, 255)}, ${cleanNum(r.opening_balance)}, ${cleanStr(r.gstin, 20)}, ${cleanStr(r.pan, 20)}, ${cleanStr(r.gst_reg_type, 80)}, ${cleanStr(r.state, 100)}, ${cleanStr(r.pincode, 20)}, ${cleanStr(r.country, 100)}, ${cleanStr(r.address, 1000)}, ${cleanStr(r.email, 200)}, ${cleanStr(r.mobile, 40)}, ${cleanStr(r.guid, 128)}, ${hash}, ${batchId}, FALSE, NOW())
        ON CONFLICT (firm_id, record_key) DO UPDATE SET
          seq = EXCLUDED.seq, name = EXCLUDED.name, parent_seq = EXCLUDED.parent_seq, parent_name = EXCLUDED.parent_name,
          opening_balance = EXCLUDED.opening_balance, gstin = EXCLUDED.gstin, pan = EXCLUDED.pan, gst_reg_type = EXCLUDED.gst_reg_type,
          state = EXCLUDED.state, pincode = EXCLUDED.pincode, country = EXCLUDED.country, address = EXCLUDED.address,
          email = EXCLUDED.email, mobile = EXCLUDED.mobile, guid = EXCLUDED.guid, row_hash = EXCLUDED.row_hash,
          sync_batch_id = EXCLUDED.sync_batch_id, is_deleted = FALSE, synced_at = NOW()
      `;
      break;

    case 'stock_items':
      await tx`
        INSERT INTO ws_stock_items (firm_id, record_key, seq, name, parent_name, base_unit, hsn_code, gst_rate, opening_qty, opening_rate, opening_value, costing_method, guid, row_hash, sync_batch_id, is_deleted, synced_at)
        VALUES (${firmId}, ${key}, ${cleanInt(r.seq)}, ${cleanStr(r.name, 255)}, ${cleanStr(r.parent_name, 255)}, ${cleanStr(r.base_unit, 64)}, ${cleanStr(r.hsn_code, 32)}, ${cleanNum(r.gst_rate)}, ${cleanNum(r.opening_qty)}, ${cleanNum(r.opening_rate)}, ${cleanNum(r.opening_value)}, ${cleanStr(r.costing_method, 64)}, ${cleanStr(r.guid, 128)}, ${hash}, ${batchId}, FALSE, NOW())
        ON CONFLICT (firm_id, record_key) DO UPDATE SET
          seq = EXCLUDED.seq, name = EXCLUDED.name, parent_name = EXCLUDED.parent_name, base_unit = EXCLUDED.base_unit,
          hsn_code = EXCLUDED.hsn_code, gst_rate = EXCLUDED.gst_rate, opening_qty = EXCLUDED.opening_qty,
          opening_rate = EXCLUDED.opening_rate, opening_value = EXCLUDED.opening_value, costing_method = EXCLUDED.costing_method,
          guid = EXCLUDED.guid, row_hash = EXCLUDED.row_hash, sync_batch_id = EXCLUDED.sync_batch_id,
          is_deleted = FALSE, synced_at = NOW()
      `;
      break;

    case 'godowns':
      await tx`
        INSERT INTO ws_godowns (firm_id, record_key, seq, name, parent_name, address, guid, row_hash, sync_batch_id, is_deleted, synced_at)
        VALUES (${firmId}, ${key}, ${cleanInt(r.seq)}, ${cleanStr(r.name, 255)}, ${cleanStr(r.parent_name, 255)}, ${cleanStr(r.address, 500)}, ${cleanStr(r.guid, 128)}, ${hash}, ${batchId}, FALSE, NOW())
        ON CONFLICT (firm_id, record_key) DO UPDATE SET
          seq = EXCLUDED.seq, name = EXCLUDED.name, parent_name = EXCLUDED.parent_name, address = EXCLUDED.address,
          guid = EXCLUDED.guid, row_hash = EXCLUDED.row_hash, sync_batch_id = EXCLUDED.sync_batch_id,
          is_deleted = FALSE, synced_at = NOW()
      `;
      break;

    case 'vouchers':
      await tx`
        INSERT INTO ws_vouchers (firm_id, record_key, seq, voucher_date, voucher_type_name, voucher_type_parent, voucher_number, reference, party_ledger_name, party_gstin, party_state, place_of_supply, narration, master_id, total_debit, total_credit, voucher_amount, is_balanced, is_optional, is_cancelled, guid, row_hash, sync_batch_id, is_deleted, synced_at)
        VALUES (${firmId}, ${key}, ${cleanInt(r.seq)}, ${cleanDate(r.voucher_date)}, ${cleanStr(r.voucher_type_name, 120)}, ${cleanStr(r.voucher_type_parent, 120)}, ${cleanStr(r.voucher_number, 120)}, ${cleanStr(r.reference, 200)}, ${cleanStr(r.party_ledger_name, 255)}, ${cleanStr(r.party_gstin, 20)}, ${cleanStr(r.party_state, 100)}, ${cleanStr(r.place_of_supply, 100)}, ${cleanStr(r.narration, 2000)}, ${cleanStr(r.master_id, 128)}, ${cleanNum(r.total_debit)}, ${cleanNum(r.total_credit)}, ${cleanNum(r.voucher_amount)}, ${cleanBool(r.is_balanced)}, ${cleanBool(r.is_optional)}, ${cleanBool(r.is_cancelled)}, ${cleanStr(r.guid, 128)}, ${hash}, ${batchId}, FALSE, NOW())
        ON CONFLICT (firm_id, record_key) DO UPDATE SET
          seq = EXCLUDED.seq, voucher_date = EXCLUDED.voucher_date, voucher_type_name = EXCLUDED.voucher_type_name,
          voucher_type_parent = EXCLUDED.voucher_type_parent, voucher_number = EXCLUDED.voucher_number,
          reference = EXCLUDED.reference, party_ledger_name = EXCLUDED.party_ledger_name,
          party_gstin = EXCLUDED.party_gstin, party_state = EXCLUDED.party_state, place_of_supply = EXCLUDED.place_of_supply,
          narration = EXCLUDED.narration, master_id = EXCLUDED.master_id, total_debit = EXCLUDED.total_debit,
          total_credit = EXCLUDED.total_credit, voucher_amount = EXCLUDED.voucher_amount,
          is_balanced = EXCLUDED.is_balanced, is_optional = EXCLUDED.is_optional, is_cancelled = EXCLUDED.is_cancelled,
          guid = EXCLUDED.guid, row_hash = EXCLUDED.row_hash, sync_batch_id = EXCLUDED.sync_batch_id,
          is_deleted = FALSE, synced_at = NOW()
      `;
      break;

    case 'voucher_ledger_entries':
      await tx`
        INSERT INTO ws_voucher_ledger_entries (firm_id, record_key, voucher_seq, line_no, ledger_seq, ledger_name, is_party, is_deemed_positive, amount_signed, debit, credit, row_hash, sync_batch_id, is_deleted, synced_at)
        VALUES (${firmId}, ${key}, ${cleanInt(r.voucher_seq) ?? 0}, ${cleanInt(r.line_no) ?? 0}, ${cleanInt(r.ledger_seq)}, ${cleanStr(r.ledger_name, 255)}, ${cleanBool(r.is_party)}, ${cleanBool(r.is_deemed_positive)}, ${cleanNum(r.amount_signed)}, ${cleanNum(r.debit)}, ${cleanNum(r.credit)}, ${hash}, ${batchId}, FALSE, NOW())
        ON CONFLICT (firm_id, record_key) DO UPDATE SET
          voucher_seq = EXCLUDED.voucher_seq, line_no = EXCLUDED.line_no, ledger_seq = EXCLUDED.ledger_seq,
          ledger_name = EXCLUDED.ledger_name, is_party = EXCLUDED.is_party, is_deemed_positive = EXCLUDED.is_deemed_positive,
          amount_signed = EXCLUDED.amount_signed, debit = EXCLUDED.debit, credit = EXCLUDED.credit,
          row_hash = EXCLUDED.row_hash, sync_batch_id = EXCLUDED.sync_batch_id, is_deleted = FALSE, synced_at = NOW()
      `;
      break;

    case 'voucher_inventory_entries':
      await tx`
        INSERT INTO ws_voucher_inventory_entries (firm_id, record_key, voucher_seq, line_no, stock_item_seq, stock_item_name, hsn_code, godown_name, quantity, unit_symbol, rate, amount_signed, amount_abs, discount_or_extra, batch_name, description, row_hash, sync_batch_id, is_deleted, synced_at)
        VALUES (${firmId}, ${key}, ${cleanInt(r.voucher_seq) ?? 0}, ${cleanInt(r.line_no) ?? 0}, ${cleanInt(r.stock_item_seq)}, ${cleanStr(r.stock_item_name, 255)}, ${cleanStr(r.hsn_code, 32)}, ${cleanStr(r.godown_name, 255)}, ${cleanNum(r.quantity)}, ${cleanStr(r.unit_symbol, 64)}, ${cleanNum(r.rate)}, ${cleanNum(r.amount_signed)}, ${cleanNum(r.amount_abs)}, ${cleanNum(r.discount_or_extra)}, ${cleanStr(r.batch_name, 128)}, ${cleanStr(r.description, 1000)}, ${hash}, ${batchId}, FALSE, NOW())
        ON CONFLICT (firm_id, record_key) DO UPDATE SET
          voucher_seq = EXCLUDED.voucher_seq, line_no = EXCLUDED.line_no, stock_item_seq = EXCLUDED.stock_item_seq,
          stock_item_name = EXCLUDED.stock_item_name, hsn_code = EXCLUDED.hsn_code, godown_name = EXCLUDED.godown_name,
          quantity = EXCLUDED.quantity, unit_symbol = EXCLUDED.unit_symbol, rate = EXCLUDED.rate,
          amount_signed = EXCLUDED.amount_signed, amount_abs = EXCLUDED.amount_abs,
          discount_or_extra = EXCLUDED.discount_or_extra, batch_name = EXCLUDED.batch_name, description = EXCLUDED.description,
          row_hash = EXCLUDED.row_hash, sync_batch_id = EXCLUDED.sync_batch_id, is_deleted = FALSE, synced_at = NOW()
      `;
      break;

    case 'ledger_period_balances':
      await tx`
        INSERT INTO ws_ledger_period_balances (firm_id, record_key, ledger_seq, ledger_name, period_index, debit, credit, closing_balance, row_hash, sync_batch_id, is_deleted, synced_at)
        VALUES (${firmId}, ${key}, ${cleanInt(r.ledger_seq)}, ${cleanStr(r.ledger_name, 255)}, ${cleanInt(r.period_index) ?? 0}, ${cleanNum(r.debit)}, ${cleanNum(r.credit)}, ${cleanNum(r.closing_balance)}, ${hash}, ${batchId}, FALSE, NOW())
        ON CONFLICT (firm_id, record_key) DO UPDATE SET
          ledger_seq = EXCLUDED.ledger_seq, ledger_name = EXCLUDED.ledger_name, period_index = EXCLUDED.period_index,
          debit = EXCLUDED.debit, credit = EXCLUDED.credit, closing_balance = EXCLUDED.closing_balance,
          row_hash = EXCLUDED.row_hash, sync_batch_id = EXCLUDED.sync_batch_id, is_deleted = FALSE, synced_at = NOW()
      `;
      break;
  }
}
