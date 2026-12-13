import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore - pdfmake server entry
import pdfMake from 'pdfmake';
import { registerPdfMakeFonts } from '../../shared/utils/pdfmake-fonts.ts';
import { dejavuVfs } from '../../server/utils/accounting/vfs-dejavu-fonts.ts';

describe('pdfmake sharedVirtualfs DejaVuSans registration', () => {
  it('populates sharedVirtualfs and generates a valid PDF buffer for all DejaVuSans weights without reading disk CWD', async () => {
    registerPdfMakeFonts(pdfMake, dejavuVfs);

    const doc = (pdfMake as any).createPdf({
      defaultStyle: { font: 'DejaVuSans', fontSize: 10 },
      content: [
        { text: 'Normal text ₹ 1,234.56' },
        { text: 'Bold heading TAX INVOICE', bold: true },
        { text: 'Italic subtitle', italics: true },
        { text: 'Bold italic note', bold: true, italics: true },
      ],
    });

    const stream = await doc.getStream();
    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
      stream.on('error', (err: any) => reject(err));
      stream.end();
    });

    assert.ok(buffer.length > 1000, 'Generated PDF buffer should be non-empty');
    assert.equal(buffer.subarray(0, 5).toString('utf8'), '%PDF-');
  });
});
