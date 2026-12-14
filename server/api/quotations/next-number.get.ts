import { defineEventHandler, getQuery } from 'h3';
import { requireAuthSession } from '../../utils/auth';
import { previewNextQuotationNumber } from '../../utils/quotations/quotation-sequence';

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const query = getQuery(event);

  const preview = await previewNextQuotationNumber(
    session.firm_id,
    query.docKind,
    typeof query.issueDate === 'string' ? query.issueDate : undefined
  );

  return {
    success: true,
    data: preview,
  };
});
