import { defineEventHandler, getQuery } from 'h3';
import QuotationTemplate from '../../models/QuotationTemplate';
import { requireAuthSession } from '../../utils/auth';

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const query = getQuery(event);

  const filter: Record<string, any> = { firm_id: session.firm_id };
  if (query.scope === 'FULL_DOC' || query.scope === 'SNIPPET') {
    filter.scope = query.scope;
  }
  if (query.category && String(query.category) !== 'ALL') {
    filter.category = String(query.category).toUpperCase();
  }

  const docs = await QuotationTemplate.find(filter).sort({ updated_at: -1 }).lean();
  return {
    success: true,
    data: docs.map((t: any) => ({ ...t, id: t._id.toString() })),
  };
});
