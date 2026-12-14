import { defineEventHandler, getQuery } from 'h3';
import Quotation from '../../models/Quotation';
import { requireAuthSession } from '../../utils/auth';
import { resolveQuotationTotals } from '../../utils/quotations/quotation-summary';

function escapeRegex(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const query = getQuery(event);

  const filter: Record<string, any> = { firm_id: session.firm_id };

  if (query.status && String(query.status) !== 'ALL') {
    filter.status = String(query.status).toUpperCase();
  }
  if (query.docKind && String(query.docKind) !== 'ALL') {
    filter.doc_kind = String(query.docKind).toUpperCase();
  }
  if (query.search && String(query.search).trim()) {
    const rx = new RegExp(escapeRegex(String(query.search).trim()), 'i');
    filter.$or = [
      { quotation_no: rx },
      { subject: rx },
      { reference: rx },
      { 'customer_snapshot.name': rx },
      { 'customer_snapshot.company': rx },
    ];
  }

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    Quotation.find(filter)
      .select('-external_attachment.data_base64')
      .sort({ updated_at: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Quotation.countDocuments(filter),
  ]);

  const items = docs.map((q: any) => ({
    ...q,
    id: q._id.toString(),
    computed_totals: resolveQuotationTotals(q.body_doc, q.summary_config),
  }));

  const statusCountsRaw = await Quotation.aggregate([
    { $match: { firm_id: session.firm_id } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const statusCounts: Record<string, number> = {};
  for (const row of statusCountsRaw) {
    statusCounts[row._id] = row.count;
  }

  return {
    success: true,
    data: items,
    total,
    page,
    limit,
    statusCounts,
  };
});
