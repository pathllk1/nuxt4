export const PDFMAKE_FONTS = {
  DejaVuSans: {
    normal: 'DejaVuSans.ttf',
    bold: 'DejaVuSans-Bold.ttf',
    italics: 'DejaVuSans-Oblique.ttf',
    bolditalics: 'DejaVuSans-BoldOblique.ttf',
  },
  Helvetica: {
    normal: 'Helvetica',
    bold: 'Helvetica-Bold',
    italics: 'Helvetica-Oblique',
    bolditalics: 'Helvetica-BoldOblique',
  },
};

/**
 * Registers virtual font files into pdfmake's sharedVirtualfs (v0.3.x) and
 * virtualfs fallback, plus registers font descriptors and access policies.
 */
export function registerPdfMakeFonts(
  pdfMakeInstance: any,
  vfsEntries: Record<string, string>
): void {
  if (!pdfMakeInstance) return;

  const vfsTargets = [pdfMakeInstance.sharedVirtualfs, pdfMakeInstance.virtualfs].filter(
    (vfs) => vfs && typeof vfs.writeFileSync === 'function'
  );

  for (const vfs of vfsTargets) {
    for (const [fontFile, base64Data] of Object.entries(vfsEntries)) {
      if (typeof vfs.existsSync !== 'function' || !vfs.existsSync(fontFile)) {
        vfs.writeFileSync(fontFile, base64Data, 'base64');
      }
    }
  }

  if (typeof pdfMakeInstance.addFonts === 'function') {
    pdfMakeInstance.addFonts(PDFMAKE_FONTS);
  } else if (typeof pdfMakeInstance.setFonts === 'function') {
    pdfMakeInstance.setFonts({
      ...(pdfMakeInstance.fonts || {}),
      ...PDFMAKE_FONTS,
    });
  }

  if (typeof pdfMakeInstance.setUrlAccessPolicy === 'function') {
    pdfMakeInstance.setUrlAccessPolicy(() => false);
  }
  if (typeof pdfMakeInstance.setLocalAccessPolicy === 'function') {
    pdfMakeInstance.setLocalAccessPolicy(() => true);
  }
}
