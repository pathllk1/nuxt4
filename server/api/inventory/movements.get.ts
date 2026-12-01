import { defineEventHandler, getQuery } from 'h3';
import mongoose from 'mongoose';
import { requireAuthSession } from '../../utils/auth';
import StockReg from '../../models/StockReg';
import { connectDB } from '../../plugins/mongodb';

export default defineEventHandler(async (event) => {
  await connectDB();
  const user = await requireAuthSession(event);
  const firmIdStr = String(user.firm_id);
  const firmIdObj = mongoose.Types.ObjectId.isValid(firmIdStr) ? new mongoose.Types.ObjectId(firmIdStr) : null;

  const query = getQuery(event);
  const { type, stockId, search, startDate, endDate, page = 1, limit = 50 } = query;

  const andConditions: any[] = [
    {
      $or: [
        { firm_id: firmIdStr },
        { firmId: firmIdStr },
        ...(firmIdObj ? [{ firm_id: firmIdObj }, { firmId: firmIdObj }] : [])
      ]
    }
  ];

  if (type && type !== 'ALL') {
    const types = String(type)
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (types.length === 1) {
      andConditions.push({ type: types[0] });
    } else if (types.length > 1) {
      andConditions.push({ type: { $in: types } });
    }
  }

  if (stockId) {
    const stockIdStr = String(stockId);
    const stockIdObj = mongoose.Types.ObjectId.isValid(stockIdStr) ? new mongoose.Types.ObjectId(stockIdStr) : null;
    andConditions.push({
      $or: [
        { stock_id: stockIdStr },
        { stockId: stockIdStr },
        ...(stockIdObj ? [{ stock_id: stockIdObj }, { stockId: stockIdObj }] : [])
      ]
    });
  }

  if (search && String(search).trim()) {
    const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(escaped, 'i');
    andConditions.push({
      $or: [
        { item: rx },
        { name: rx },
        { bno: rx },
        { supply: rx },
        { partyName: rx },
        { batch: rx },
        { hsn: rx }
      ]
    });
  }

  if (startDate || endDate) {
    const dateCond: Record<string, any> = {};
    if (startDate) dateCond.$gte = String(startDate).trim();
    if (endDate) dateCond.$lte = `${String(endDate).trim()}\uffff`;
    andConditions.push({ bdate: dateCond });
  }

  const filter: any = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(5000, Math.max(1, Number(limit) || 50));

  const [movements, total] = await Promise.all([
    StockReg.find(filter)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum)
      .lean(),
    StockReg.countDocuments(filter)
  ]);

  const formatted = movements.map((m: any) => ({
    ...m,
    id: m._id?.toString() || m.id,
    _id: m._id?.toString() || m._id,
    type: m.type || 'MOVEMENT',
    bno: m.bno || 'MANUAL',
    bdate: m.bdate || (m.createdAt ? new Date(m.createdAt).toISOString().split('T')[0] : ''),
    supply: m.supply || m.partyName || 'INTERNAL',
    item: m.item || m.name || 'Unnamed Item',
    hsn: m.hsn || '',
    batch: m.batch || '',
    qty: m.qty ?? 0,
    uom: m.uom || 'PCS',
    rate: m.rate ?? 0,
    grate: m.grate ?? 0,
    disc: m.disc ?? 0,
    cost_rate: m.cost_rate ?? null,
    total: m.total ?? Math.abs((m.qty || 0) * (m.rate || 0)),
    qtyh: m.qtyh ?? 0,
    item_type: m.item_type || 'GOODS',
    item_narration: m.item_narration || ''
  }));

  return {
    success: true,
    data: formatted,
    total,
    page: pageNum,
    limit: limitNum
  };
});
