export type InvoiceMode = 'sales' | 'purchase';
export type InvoiceBillType =
  | 'SALES'
  | 'PURCHASE'
  | 'CREDIT_NOTE'
  | 'DEBIT_NOTE'
  | 'PROFORMA'
  | 'DELIVERY_NOTE';

export interface StockWarningResult {
  shouldWarn: boolean;
  kind: 'negative_or_zero' | 'exceeds_available' | null;
  availableQty: number;
  requestedQty: number;
  projectedQty: number;
  uom: string;
  batchLabel: string;
  title: string;
  description: string;
  badgeText: string;
}

export function getStockCartKey(stockId: string | undefined | null, batch?: string | null): string {
  return `${String(stockId || '')}::${String(batch || '').trim()}`;
}

export function shouldCheckOutwardStock(params: {
  mode: InvoiceMode;
  btype?: string | null;
  isReturnMode?: boolean;
}): boolean {
  const { mode, btype, isReturnMode } = params;
  if (mode === 'sales') {
    if (isReturnMode) return false; // Credit Note / Sales Return adds stock back
    const upperType = String(btype || 'SALES').toUpperCase();
    return upperType === 'SALES' || upperType === 'DELIVERY_NOTE';
  }
  // Purchase Bill increases stock; Debit Note (Purchase Return) deducts stock
  return Boolean(isReturnMode);
}

export function evaluateStockWarning(params: {
  item: any;
  stocks: any[];
  cart: any[];
  mode: InvoiceMode;
  btype?: string | null;
  isReturnMode?: boolean;
  originalQtyMap?: Record<string, number>;
}): StockWarningResult | null {
  const { item, stocks, cart, mode, btype, isReturnMode, originalQtyMap } = params;

  if (!item || item.itemType === 'SERVICE' || !item.stockId) {
    return null;
  }

  if (!shouldCheckOutwardStock({ mode, btype, isReturnMode })) {
    return null;
  }

  const stockIdStr = String(item.stockId);
  const batchLabel = String(item.batch || '').trim();
  const stock = (stocks || []).find((s: any) => String(s?._id) === stockIdStr);
  if (!stock) {
    return null;
  }

  let baseAvailable = Number(stock.qty) || 0;
  let uom = String(item.uom || stock.uom || 'PCS');

  if (batchLabel && Array.isArray(stock.batches) && stock.batches.length > 0) {
    const matchedBatch = stock.batches.find(
      (b: any) => String(b?.batch || '').trim() === batchLabel
    );
    if (matchedBatch) {
      baseAvailable = Number(matchedBatch.qty) || 0;
      uom = String(matchedBatch.uom || uom);
    }
  }

  const key = getStockCartKey(stockIdStr, batchLabel);
  const originalRestoredQty = originalQtyMap ? Number(originalQtyMap[key] || 0) : 0;
  const availableQty = baseAvailable + originalRestoredQty;

  const requestedQty = (cart || []).reduce((sum: number, row: any) => {
    if (!row || row.itemType === 'SERVICE' || !row.stockId) return sum;
    if (getStockCartKey(row.stockId, row.batch) !== key) return sum;
    const rawQty = isReturnMode ? row.returnQty : row.qty;
    return sum + (parseFloat(String(rawQty)) || 0);
  }, 0);

  // In Debit Note return mode, rows start at returnQty = 0; only warn if user actually enters a return qty
  if (isReturnMode && requestedQty <= 0) {
    return null;
  }

  const projectedQty = Number((availableQty - requestedQty).toFixed(4));
  const itemName = String(item.item || stock.item || 'Item');
  const batchSuffix = batchLabel ? ` (Batch ${batchLabel})` : '';

  if (availableQty <= 0) {
    return {
      shouldWarn: true,
      kind: 'negative_or_zero',
      availableQty,
      requestedQty,
      projectedQty,
      uom,
      batchLabel,
      title: isReturnMode ? 'Negative Stock Warning (Debit Note)' : 'Negative / Out of Stock',
      description:
        requestedQty > 0
          ? `${itemName}${batchSuffix} has ${availableQty} ${uom} available (after ${requestedQty} ${uom}: ${projectedQty} ${uom}).`
          : `${itemName}${batchSuffix} has ${availableQty} ${uom} available.`,
      badgeText: `Stock: ${availableQty} ${uom}`
    };
  }

  if (requestedQty > 0 && projectedQty < 0) {
    return {
      shouldWarn: true,
      kind: 'exceeds_available',
      availableQty,
      requestedQty,
      projectedQty,
      uom,
      batchLabel,
      title: isReturnMode ? 'Insufficient Stock for Return' : 'Insufficient Stock Warning',
      description: `${itemName}${batchSuffix}: requested ${requestedQty} ${uom} exceeds available ${availableQty} ${uom} (projected: ${projectedQty} ${uom}).`,
      badgeText: `Avail: ${availableQty} ${uom} (Proj: ${projectedQty})`
    };
  }

  return null;
}
