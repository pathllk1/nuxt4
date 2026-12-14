import { defineEventHandler, readMultipartFormData, createError } from 'h3';
import { requireAuthSession } from '../../utils/auth';
import { importExcelBufferToProsemirrorTable } from '../../utils/quotations/quotation-excel';

export default defineEventHandler(async (event) => {
  await requireAuthSession(event);

  const parts = await readMultipartFormData(event);
  const filePart = parts?.find(p => p.name === 'file' && p.data);
  if (!filePart) {
    throw createError({ statusCode: 400, statusMessage: 'Excel file (.xlsx) is required' });
  }

  try {
    const imported = await importExcelBufferToProsemirrorTable(Buffer.from(filePart.data));
    return {
      success: true,
      data: imported,
      message: `Imported ${imported.rowCount} rows × ${imported.colCount} columns from ${imported.sheetName}`,
    };
  } catch (err: any) {
    throw createError({
      statusCode: err?.statusCode || 400,
      statusMessage: err?.message || 'Failed to import Excel worksheet',
    });
  }
});
