import mongoose from 'mongoose';
import { getNextBillNumber } from './bill-utils';

/**
 * @deprecated Use `getNextBillNumber` from `./bill-utils` directly.
 * Kept as a delegating wrapper so any caller shares FY-scoped sequence locking.
 */
export class BillNumberGenerator {
  static async getNextBillNumber(
    firmId: mongoose.Types.ObjectId,
    btype: 'SALES' | 'PURCHASE' | 'CREDIT_NOTE' | 'DEBIT_NOTE' | 'PROFORMA' | 'DELIVERY_NOTE',
    billDate?: string | Date
  ): Promise<string> {
    return getNextBillNumber(firmId, btype, billDate);
  }
}
