import { dejavuVfs } from './accounting/vfs-dejavu-fonts';
import { registerPdfMakeFonts } from '~~/shared/utils/pdfmake-fonts';

/**
 * Ensures DejaVuSans virtual fonts are populated on the server pdfmake instance.
 */
export function ensurePdfMakeFonts(pdfMakeInstance: any): void {
  registerPdfMakeFonts(pdfMakeInstance, dejavuVfs);
}
