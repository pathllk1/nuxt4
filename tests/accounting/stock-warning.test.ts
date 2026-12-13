import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateStockWarning,
  getStockCartKey,
  shouldCheckOutwardStock
} from '../../app/utils/stock-warning.ts';

const sampleStocks = [
  {
    _id: 'stk-neg',
    item: 'Cement Bag',
    qty: -3,
    uom: 'BAG',
    batches: []
  },
  {
    _id: 'stk-low',
    item: 'Steel Rod',
    qty: 2,
    uom: 'PCS',
    batches: []
  },
  {
    _id: 'stk-batch',
    item: 'Paint Drum',
    qty: 10,
    uom: 'LTR',
    batches: [
      { batch: 'B1', qty: -1, uom: 'LTR' },
      { batch: 'B2', qty: 11, uom: 'LTR' }
    ]
  }
];

describe('Outward Stock Warning Rules', () => {
  it('checks outward stock only for SALES, DELIVERY_NOTE, and DEBIT_NOTE (purchase return)', () => {
    assert.equal(shouldCheckOutwardStock({ mode: 'sales', btype: 'SALES', isReturnMode: false }), true);
    assert.equal(shouldCheckOutwardStock({ mode: 'sales', btype: 'DELIVERY_NOTE', isReturnMode: false }), true);
    assert.equal(shouldCheckOutwardStock({ mode: 'sales', btype: 'PROFORMA', isReturnMode: false }), false);
    assert.equal(shouldCheckOutwardStock({ mode: 'sales', btype: 'SALES', isReturnMode: true }), false); // Credit Note
    assert.equal(shouldCheckOutwardStock({ mode: 'purchase', btype: 'PURCHASE', isReturnMode: false }), false);
    assert.equal(shouldCheckOutwardStock({ mode: 'purchase', btype: 'PURCHASE', isReturnMode: true }), true); // Debit Note
  });

  it('warns when selecting negative stock in SALES and DELIVERY_NOTE', () => {
    const item = { stockId: 'stk-neg', item: 'Cement Bag', qty: 1, uom: 'BAG', itemType: 'GOODS' };

    const salesWarn = evaluateStockWarning({
      item,
      stocks: sampleStocks,
      cart: [item],
      mode: 'sales',
      btype: 'SALES'
    });
    assert.ok(salesWarn?.shouldWarn);
    assert.equal(salesWarn?.kind, 'negative_or_zero');
    assert.equal(salesWarn?.availableQty, -3);
    assert.equal(salesWarn?.projectedQty, -4);

    const challanWarn = evaluateStockWarning({
      item,
      stocks: sampleStocks,
      cart: [item],
      mode: 'sales',
      btype: 'DELIVERY_NOTE'
    });
    assert.ok(challanWarn?.shouldWarn);
    assert.equal(challanWarn?.kind, 'negative_or_zero');
  });

  it('does NOT warn for PURCHASE, PROFORMA, or CREDIT_NOTE (sales return)', () => {
    const item = { stockId: 'stk-neg', item: 'Cement Bag', qty: 1, returnQty: 1, uom: 'BAG', itemType: 'GOODS' };

    assert.equal(
      evaluateStockWarning({ item, stocks: sampleStocks, cart: [item], mode: 'purchase', isReturnMode: false }),
      null
    );
    assert.equal(
      evaluateStockWarning({ item, stocks: sampleStocks, cart: [item], mode: 'sales', btype: 'PROFORMA' }),
      null
    );
    assert.equal(
      evaluateStockWarning({ item, stocks: sampleStocks, cart: [item], mode: 'sales', isReturnMode: true }),
      null
    );
  });

  it('warns when requested qty across duplicate cart lines exceeds available stock', () => {
    const line1 = { stockId: 'stk-low', item: 'Steel Rod', qty: 2, uom: 'PCS', itemType: 'GOODS' };
    const line2 = { stockId: 'stk-low', item: 'Steel Rod', qty: 1, uom: 'PCS', itemType: 'GOODS' };

    const okResult = evaluateStockWarning({
      item: line1,
      stocks: sampleStocks,
      cart: [line1],
      mode: 'sales',
      btype: 'SALES'
    });
    assert.equal(okResult, null);

    const warnResult = evaluateStockWarning({
      item: line1,
      stocks: sampleStocks,
      cart: [line1, line2],
      mode: 'sales',
      btype: 'SALES'
    });
    assert.ok(warnResult?.shouldWarn);
    assert.equal(warnResult?.kind, 'exceeds_available');
    assert.equal(warnResult?.availableQty, 2);
    assert.equal(warnResult?.requestedQty, 3);
    assert.equal(warnResult?.projectedQty, -1);
  });

  it('evaluates stock at batch level when batch is selected', () => {
    const negBatchItem = { stockId: 'stk-batch', item: 'Paint Drum', batch: 'B1', qty: 1, uom: 'LTR', itemType: 'GOODS' };
    const okBatchItem = { stockId: 'stk-batch', item: 'Paint Drum', batch: 'B2', qty: 5, uom: 'LTR', itemType: 'GOODS' };

    const negWarn = evaluateStockWarning({
      item: negBatchItem,
      stocks: sampleStocks,
      cart: [negBatchItem],
      mode: 'sales',
      btype: 'SALES'
    });
    assert.ok(negWarn?.shouldWarn);
    assert.equal(negWarn?.availableQty, -1);

    const okWarn = evaluateStockWarning({
      item: okBatchItem,
      stocks: sampleStocks,
      cart: [okBatchItem],
      mode: 'sales',
      btype: 'SALES'
    });
    assert.equal(okWarn, null);
  });

  it('warns on DEBIT_NOTE (purchase return) only when returnQty > 0 and pushes stock negative', () => {
    const zeroReturn = { stockId: 'stk-neg', item: 'Cement Bag', qty: 5, returnQty: 0, uom: 'BAG', itemType: 'GOODS' };
    assert.equal(
      evaluateStockWarning({ item: zeroReturn, stocks: sampleStocks, cart: [zeroReturn], mode: 'purchase', isReturnMode: true }),
      null
    );

    const returnFromLow = { stockId: 'stk-low', item: 'Steel Rod', qty: 5, returnQty: 3, uom: 'PCS', itemType: 'GOODS' };
    const warn = evaluateStockWarning({
      item: returnFromLow,
      stocks: sampleStocks,
      cart: [returnFromLow],
      mode: 'purchase',
      isReturnMode: true
    });
    assert.ok(warn?.shouldWarn);
    assert.equal(warn?.kind, 'exceeds_available');
    assert.equal(warn?.projectedQty, -1);
  });

  it('restores original bill qty in edit mode before checking limits', () => {
    const editedItem = { stockId: 'stk-neg', item: 'Cement Bag', qty: 4, uom: 'BAG', itemType: 'GOODS' };
    const key = getStockCartKey('stk-neg', '');
    // Stock currently shows -3 because original bill deducted 8; restoring 8 gives +5 available
    const ok = evaluateStockWarning({
      item: editedItem,
      stocks: sampleStocks,
      cart: [editedItem],
      mode: 'sales',
      btype: 'SALES',
      originalQtyMap: { [key]: 8 }
    });
    assert.equal(ok, null);

    // Increasing to 6 exceeds restored +5 available
    const overItem = { ...editedItem, qty: 6 };
    const warn = evaluateStockWarning({
      item: overItem,
      stocks: sampleStocks,
      cart: [overItem],
      mode: 'sales',
      btype: 'SALES',
      originalQtyMap: { [key]: 8 }
    });
    assert.ok(warn?.shouldWarn);
    assert.equal(warn?.availableQty, 5);
    assert.equal(warn?.projectedQty, -1);
  });

  it('ignores SERVICE lines', () => {
    const srv = { item: 'Delivery Charge', qty: 1, uom: 'SRV', itemType: 'SERVICE' };
    assert.equal(
      evaluateStockWarning({ item: srv, stocks: sampleStocks, cart: [srv], mode: 'sales', btype: 'SALES' }),
      null
    );
  });
});
