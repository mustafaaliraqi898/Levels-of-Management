import { PaperSize, PrinterDevice } from '../types';

export interface PaperSizeSpec {
  id: PaperSize;
  shortLabel: string;
  label: string;
  portraitWidthMm: number;
  portraitHeightMm: number;
  defaultMarginMm: number;
  previewPaddingMm: number;
  cssSize: string;
}

export const PAPER_SIZE_SPECS: Record<PaperSize, PaperSizeSpec> = {
  A5: {
    id: 'A5',
    shortLabel: 'A5',
    label: 'A5 (148 × 210 مم)',
    portraitWidthMm: 148,
    portraitHeightMm: 210,
    defaultMarginMm: 4,
    previewPaddingMm: 4,
    cssSize: 'A5',
  },
  A4: {
    id: 'A4',
    shortLabel: 'A4',
    label: 'A4 (210 × 297 مم)',
    portraitWidthMm: 210,
    portraitHeightMm: 297,
    defaultMarginMm: 8,
    previewPaddingMm: 8,
    cssSize: 'A4',
  },
  Letter: {
    id: 'Letter',
    shortLabel: 'Letter',
    label: 'Letter (216 × 279 مم)',
    portraitWidthMm: 215.9,
    portraitHeightMm: 279.4,
    defaultMarginMm: 8,
    previewPaddingMm: 10,
    cssSize: 'letter',
  },
  A3: {
    id: 'A3',
    shortLabel: 'A3',
    label: 'A3 (297 × 420 مم)',
    portraitWidthMm: 297,
    portraitHeightMm: 420,
    defaultMarginMm: 10,
    previewPaddingMm: 12,
    cssSize: 'A3',
  },
};

export function getPaperDimensionsMm(pageSize: PaperSize = 'A4', landscape: boolean = false) {
  const spec = PAPER_SIZE_SPECS[pageSize] || PAPER_SIZE_SPECS.A4;
  return {
    spec,
    widthMm: landscape ? spec.portraitHeightMm : spec.portraitWidthMm,
    heightMm: landscape ? spec.portraitWidthMm : spec.portraitHeightMm,
    marginMm: spec.defaultMarginMm,
    previewPaddingMm: spec.previewPaddingMm,
  };
}

export interface PrintExecutionOptions {
  landscape?: boolean;
  silent?: boolean;
  deviceName?: string;
  element?: HTMLElement | null;
  pageSize?: PaperSize;
  copies?: number;
}

export interface PdfExportOptions {
  title: string;
  landscape?: boolean;
  element?: HTMLElement | null;
  pageSize?: PaperSize;
}

/**
 * Checks if running inside the Electron desktop application
 */
export function isElectron(): boolean {
  return typeof window !== 'undefined' && Boolean(window.electronAPI?.print);
}

let cachedBundledPrintFontCss: string | null = null;
let preloadBundledPrintFontsPromise: Promise<string> | null = null;

async function fetchFontAsDataUrl(relativePath: string): Promise<string | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  try {
    const resolvedUrl =
      window.location && window.location.href && window.location.href !== 'about:blank'
        ? new URL(relativePath, window.location.href).href
        : `/${relativePath.replace(/^\.\//, '')}`;
    const res = await fetch(resolvedUrl);
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return `data:font/opentype;base64,${btoa(binary)}`;
  } catch {
    return null;
  }
}

export function buildZahraArabicFontFaceCss(regularSrc: string, boldSrc: string): string {
  return `
    @font-face {
      font-family: 'Zahra Arabic';
      src: url("${regularSrc}") format("opentype");
      font-weight: 400;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: 'Zahra Arabic';
      src: url("${boldSrc}") format("opentype");
      font-weight: 700;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: 'Zahra Arabic Bold';
      src: url("${boldSrc}") format("opentype");
      font-weight: 400;
      font-style: normal;
      font-display: swap;
    }
  `;
}

export async function preloadBundledPrintFonts(): Promise<string> {
  if (cachedBundledPrintFontCss) return cachedBundledPrintFontCss;
  if (preloadBundledPrintFontsPromise) return preloadBundledPrintFontsPromise;

  preloadBundledPrintFontsPromise = (async () => {
    const [regularData, boldData] = await Promise.all([
      fetchFontAsDataUrl('./fonts/ArbFONTS-18618-zahra.arabic.otf'),
      fetchFontAsDataUrl('./fonts/ArbFONTS-18617-zahra.arabic.bold.otf'),
    ]);
    if (regularData && boldData) {
      cachedBundledPrintFontCss = buildZahraArabicFontFaceCss(regularData, boldData);
      return cachedBundledPrintFontCss;
    }
    return '';
  })();

  try {
    return await preloadBundledPrintFontsPromise;
  } finally {
    preloadBundledPrintFontsPromise = null;
  }
}

/**
 * Ensures all Arabic web fonts (Zahra Arabic, Cairo, Tajawal, Amiri) and all image assets
 * (school logos, stamps) are fully loaded and rasterized in the DOM before printing.
 */
export async function waitForFontsAndImages(containerEl?: HTMLElement | null): Promise<void> {
  if (typeof window === 'undefined') return;

  await preloadBundledPrintFonts().catch(() => '');

  // 1. Wait for bundled & web fonts readiness
  if (document.fonts) {
    try {
      await Promise.race([
        Promise.all([
          document.fonts.load('400 12px "Zahra Arabic"').catch(() => {}),
          document.fonts.load('700 12px "Zahra Arabic"').catch(() => {}),
          document.fonts.load('400 12px "Zahra Arabic Bold"').catch(() => {}),
          document.fonts.ready || Promise.resolve(),
        ]),
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]);
    } catch (e) {
      console.warn('Waiting for document.fonts.ready encountered an error:', e);
    }
  }

  // 2. Wait for all target images to complete and decode
  const root = containerEl || document.body;
  const images = Array.from(root.querySelectorAll<HTMLImageElement>('img'));

  if (images.length > 0) {
    const imgPromises = images.map((img) => {
      if (img.complete && img.naturalWidth > 0) {
        if ('decode' in img && typeof img.decode === 'function') {
          return img.decode().catch(() => {});
        }
        return Promise.resolve();
      }

      return new Promise<void>((resolve) => {
        const cleanUp = () => {
          img.removeEventListener('load', onLoad);
          img.removeEventListener('error', onError);
          resolve();
        };
        const onLoad = () => cleanUp();
        const onError = () => cleanUp();

        img.addEventListener('load', onLoad, { once: true });
        img.addEventListener('error', onError, { once: true });

        // Fallback timeout in case image fails to trigger events
        setTimeout(cleanUp, 1500);
      });
    });

    await Promise.all(imgPromises);
  }

  // 3. Stabilization tick for CSS layout reflow
  await new Promise((resolve) => setTimeout(resolve, 80));
}

/**
 * Dynamically updates the @page CSS rule and body class to match target paper size and orientation
 */
export function applyPrintPageOrientation(
  landscape: boolean,
  pageSize: PaperSize = 'A4'
): void {
  if (typeof document === 'undefined') return;

  const styleId = 'dynamic-print-page-orientation-style';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;

  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }

  const { spec, marginMm } = getPaperDimensionsMm(pageSize, landscape);
  const orientation = landscape ? 'landscape' : 'portrait';
  styleEl.textContent = `
    @media print {
      @page {
        size: ${spec.cssSize} ${orientation} !important;
        margin: ${marginMm}mm !important;
      }
    }
  `;

  if (landscape) {
    document.body.classList.add('print-landscape');
    document.body.classList.remove('print-portrait');
  } else {
    document.body.classList.add('print-portrait');
    document.body.classList.remove('print-landscape');
  }
}

/**
 * Retrieves the real list of printers installed on the system
 */
export async function getInstalledPrinters(): Promise<PrinterDevice[]> {
  if (isElectron()) {
    try {
      const printers = await window.electronAPI!.print.getPrinters();
      return printers || [];
    } catch (err) {
      console.error('Failed to get system printers from Electron:', err);
      return [];
    }
  }

  // Fallback for browser testing
  return [];
}

export function sanitizeCssForIsolatedPrint(rawCss: string): string {
  if (!rawCss) return '';
  return rawCss
    // Replace Tailwind v4 @property syntax descriptors (e.g. "<length>", "<color>") with "*"
    // so DOMPurify's anti-mXSS parser preserves the <style> block while keeping @property initial-values.
    .replace(
      /(@property\s+[^{]+\{[^}]*?)syntax\s*:\s*["'][^"']*<[^"']*["']/gi,
      '$1syntax:"*"'
    )
    // Remove generic @page rules from app stylesheets so the Admin Grade Card's exact size/margins govern.
    .replace(/@page\s*\{[^}]*\}/gi, '');
}

/**
 * Serializes an isolated HTMLElement into a standalone, full-fledged HTML document
 * containing all inlined stylesheets, offline Arabic typography fallbacks, exact print CSS,
 * and base64-resolved image assets.
 */
export function buildIsolatedReportHtml(
  element: HTMLElement,
  landscape: boolean,
  pageSize: PaperSize = 'A4'
): string {
  if (typeof document === 'undefined') return '';

  const isAdminGradeCard = Boolean(
    element.classList?.contains?.('admin-grade-card-print-root') ||
      element.querySelector?.('.admin-grade-card-print-root')
  );
  const isStudentIndex = Boolean(
    element.classList?.contains?.('index-print-page') ||
      element.querySelector?.('.index-print-page')
  );
  const isHonorRoll = Boolean(
    element.classList?.contains?.('honor-print-page') ||
      element.querySelector?.('.honor-print-page')
  );
  const isExamSlips = Boolean(
    element.classList?.contains?.('exam-slips-print-root') ||
      element.classList?.contains?.('exam-slips-page') ||
      element.querySelector?.('.exam-slips-print-root, .exam-slips-page')
  );
  const isSeatingMap = Boolean(
    element.classList?.contains?.('seating-map-print-root') ||
      element.classList?.contains?.('seating-map-page') ||
      element.querySelector?.('.seating-map-print-root, .seating-map-page')
  );
  const preserveModernTailwindAndAlmarai =
    isAdminGradeCard || isStudentIndex || isHonorRoll || isExamSlips || isSeatingMap;

  // 1. Gather and inline all CSS rules from document.styleSheets
  // This guarantees Tailwind classes and custom table styles are 100% self-contained
  // without relying on relative path resolution or external CSS files.
  let inlinedStyles = '';
  try {
    for (let i = 0; i < document.styleSheets.length; i++) {
      const sheet = document.styleSheets[i];
      if (
        preserveModernTailwindAndAlmarai &&
        sheet.ownerNode &&
        (sheet.ownerNode as HTMLElement).id === 'dynamic-print-page-orientation-style'
      ) {
        continue;
      }
      try {
        const rules = sheet.cssRules || sheet.rules;
        if (rules) {
          for (let j = 0; j < rules.length; j++) {
            inlinedStyles += rules[j].cssText + '\n';
          }
        }
      } catch {
        // Cross-origin stylesheet link (e.g. Google Fonts)
        if (sheet.href) {
          inlinedStyles += `@import url("${sheet.href}");\n`;
        }
      }
    }
  } catch (err) {
    console.warn('Could not extract document.styleSheets:', err);
  }

  if (preserveModernTailwindAndAlmarai) {
    inlinedStyles = sanitizeCssForIsolatedPrint(inlinedStyles);
  }

  // Also include any inline <style> elements directly in document head
  const headElements: string[] = [];

  // Google fonts link as progressive enhancement if online
  headElements.push(
    preserveModernTailwindAndAlmarai
      ? `
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Almarai:wght@400;700;800&family=Amiri:ital,wght@0,400;0,700;1,400;1,700&family=Cairo:wght@400;500;600;700;800;900&family=Tajawal:wght@400;500;700;800;900&display=swap" rel="stylesheet">
  `
      : `
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Amiri:ital,wght@0,400;0,700;1,400&family=Cairo:wght@400;500;600;700;800;900&family=Tajawal:wght@400;500;700;800;900&display=swap" rel="stylesheet">
  `
  );

  document.querySelectorAll('link[rel="stylesheet"]').forEach((node) => {
    headElements.push(node.outerHTML);
  });

  const resolveFallbackFontUrl = (relativePath: string) => {
    if (
      typeof window !== 'undefined' &&
      window.location &&
      window.location.href &&
      window.location.href !== 'about:blank'
    ) {
      try {
        return new URL(relativePath, window.location.href).href;
      } catch {
        // fallback below
      }
    }
    return `/${relativePath.replace(/^\.\//, '')}`;
  };

  const bundledFontCss =
    cachedBundledPrintFontCss ||
    buildZahraArabicFontFaceCss(
      resolveFallbackFontUrl('./fonts/ArbFONTS-18618-zahra.arabic.otf'),
      resolveFallbackFontUrl('./fonts/ArbFONTS-18617-zahra.arabic.bold.otf')
    );

  const orientation = landscape ? 'landscape' : 'portrait';
  const { spec, marginMm } = getPaperDimensionsMm(pageSize, landscape);

  const sheetNodes = element.querySelectorAll
    ? Array.from(element.querySelectorAll('.student-grade-card-sheet'))
    : [];
  // The administrative student index and honor roll are already divided into complete A4 pages.
  // They must use their dedicated stylesheets only; applying the generic batch-card
  // or full-page sheet rules strips the page padding or clips multi-page ties.
  const isBatchCards = !isStudentIndex && !isHonorRoll && !isExamSlips && !isSeatingMap && Boolean(
    element.classList?.contains?.('student-grade-card-batch') ||
      (element.querySelector && element.querySelector('.student-grade-card-batch')) ||
      sheetNodes.length > 1
  );
  const isFullPageSheet =
    !isStudentIndex && !isHonorRoll && !isExamSlips && !isSeatingMap && !isBatchCards &&
    Boolean(
      element.classList?.contains?.('student-grade-card-sheet') ||
        sheetNodes.length === 1
    );

  const firstCardSheet = element.classList?.contains?.('student-grade-card-sheet')
    ? element
    : sheetNodes[0] || null;
  const parseSheetMarginMm = (attr: string, fallback: number): number => {
    const raw =
      firstCardSheet && typeof (firstCardSheet as HTMLElement).getAttribute === 'function'
        ? (firstCardSheet as HTMLElement).getAttribute(attr)
        : null;
    if (raw === null || raw === '') return fallback;
    const parsed = parseFloat(raw);
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= 25 ? parsed : fallback;
  };
  const hasCustomCardMargins = Boolean(
    firstCardSheet &&
      typeof (firstCardSheet as HTMLElement).getAttribute === 'function' &&
      (firstCardSheet as HTMLElement).getAttribute('data-margin-top-mm') !== null
  );
  const isFixedA4ZeroMarginDoc = isStudentIndex || isHonorRoll;
  const isZeroMarginDoc = isFixedA4ZeroMarginDoc || isExamSlips || isSeatingMap;
  const pageMarginTopMm = isZeroMarginDoc ? 0 : hasCustomCardMargins ? parseSheetMarginMm('data-margin-top-mm', 0) : marginMm;
  const pageMarginRightMm = isZeroMarginDoc ? 0 : hasCustomCardMargins ? parseSheetMarginMm('data-margin-right-mm', 0) : marginMm;
  const pageMarginBottomMm = isZeroMarginDoc ? 0 : hasCustomCardMargins ? parseSheetMarginMm('data-margin-bottom-mm', 0) : marginMm;
  const pageMarginLeftMm = isZeroMarginDoc ? 0 : hasCustomCardMargins ? parseSheetMarginMm('data-margin-left-mm', 0) : marginMm;

  const { widthMm: paperWidthMm, heightMm } = getPaperDimensionsMm(pageSize, landscape);
  const printablePageHeightMm = Math.max(
    40,
    Math.round((heightMm - pageMarginTopMm - pageMarginBottomMm - 0.5) * 10) / 10
  );

  // 2. Clone the report element and strip preview-specific scaling & shadows
  const clone = element.cloneNode(true) as HTMLElement;
  const cloneIsCardSheet = Boolean(clone.classList?.contains?.('student-grade-card-sheet'));
  clone.style.transform = 'none';
  clone.style.webkitTransform = 'none';
  clone.style.boxShadow = 'none';
  if (!cloneIsCardSheet) {
    clone.style.border = 'none';
  }
  clone.style.margin = '0 auto';
  clone.style.width = '100%';
  clone.style.padding = '0';
  if (isFullPageSheet) {
    clone.style.minHeight = `${printablePageHeightMm}mm`;
    clone.style.height = `${printablePageHeightMm}mm`;
    clone.style.flex = '1 1 0%';
    clone.style.display = 'flex';
    clone.style.flexDirection = 'column';
  } else if (isBatchCards) {
    clone.style.minHeight = 'auto';
    clone.style.height = 'auto';
    clone.style.display = 'block';
    clone.style.background = 'transparent';
  } else {
    clone.style.minHeight = 'auto';
  }
  clone.classList.remove('shadow-[0_20px_50px_rgba(0,0,0,0.6)]', 'border', 'border-slate-300');

  // Convert any <canvas> elements to <img> data URLs
  const origCanvases = element.querySelectorAll<HTMLCanvasElement>('canvas');
  const cloneCanvases = clone.querySelectorAll<HTMLCanvasElement>('canvas');
  origCanvases.forEach((orig, i) => {
    const cl = cloneCanvases[i];
    if (cl) {
      try {
        const dataUrl = orig.toDataURL('image/png');
        const img = document.createElement('img');
        img.src = dataUrl;
        img.className = cl.className;
        img.style.cssText = cl.style.cssText;
        cl.parentNode?.replaceChild(img, cl);
      } catch {
        // canvas tainted or empty
      }
    }
  });

  // Ensure all <img> tags have absolute resolved URLs or base64 data URLs
  const origImgs = element.querySelectorAll<HTMLImageElement>('img');
  const cloneImgs = clone.querySelectorAll<HTMLImageElement>('img');
  origImgs.forEach((orig, i) => {
    const cl = cloneImgs[i];
    if (cl && orig.src) {
      cl.src = orig.src;
      cl.loading = 'eager';

      // Try converting loaded same-origin images to data URLs for complete offline isolation
      if (!orig.src.startsWith('data:') && orig.complete && orig.naturalWidth > 0) {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = orig.naturalWidth;
          canvas.height = orig.naturalHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(orig, 0, 0);
            cl.src = canvas.toDataURL('image/png');
          }
        } catch {
          // Keep original absolute src if canvas export fails
        }
      }
    }
  });

  // Remove hidden measurement / .no-print blocks ONLY after 1:1 canvas & image mapping
  if (isFixedA4ZeroMarginDoc && typeof clone.querySelectorAll === 'function') {
    const excludedNodes = Array.from(clone.querySelectorAll('.no-print, [data-measure-page]'));
    excludedNodes.forEach((node) => {
      node?.parentNode?.removeChild?.(node);
    });
  }

  const fullPageSheetCss = isBatchCards
    ? `
    html, body {
      height: auto !important;
      min-height: 100% !important;
      max-height: none !important;
      overflow: visible !important;
    }
    .print-isolated-sheet {
      width: 100% !important;
      height: auto !important;
      min-height: 0 !important;
      display: block !important;
      overflow: visible !important;
    }
    .student-grade-card-batch {
      width: 100% !important;
      display: block !important;
      gap: 0 !important;
    }
    .student-grade-card-batch-page {
      width: 100% !important;
      height: ${printablePageHeightMm}mm !important;
      min-height: ${printablePageHeightMm}mm !important;
      max-height: ${printablePageHeightMm}mm !important;
      padding: 0 !important;
      margin: 0 !important;
      border: none !important;
      box-shadow: none !important;
      border-radius: 0 !important;
      background: #ffffff !important;
      display: flex !important;
      flex-direction: column !important;
      overflow: hidden !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      page-break-after: always !important;
      break-after: page !important;
    }
    .student-grade-card-batch-page:last-child {
      page-break-after: auto !important;
      break-after: auto !important;
    }
    .student-grade-card-sheet {
      flex: 1 1 0% !important;
      width: 100% !important;
      height: 100% !important;
      min-height: 0 !important;
      border: none !important;
      border-radius: 0 !important;
      background: #ffffff !important;
      box-shadow: none !important;
    }
    `
    : isFullPageSheet
    ? `
    html, body {
      height: auto !important;
      min-height: 100% !important;
      max-height: none !important;
      overflow: visible !important;
    }
    .print-isolated-sheet {
      width: 100% !important;
      height: ${printablePageHeightMm}mm !important;
      min-height: ${printablePageHeightMm}mm !important;
      max-height: ${printablePageHeightMm}mm !important;
      display: flex !important;
      flex-direction: column !important;
      overflow: hidden !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      page-break-after: avoid !important;
      break-after: avoid !important;
    }
    .print-isolated-sheet > .printable-paper-sheet {
      width: 100% !important;
      height: ${printablePageHeightMm}mm !important;
      min-height: ${printablePageHeightMm}mm !important;
      max-height: ${printablePageHeightMm}mm !important;
      display: flex !important;
      flex-direction: column !important;
      flex: 1 1 0% !important;
      overflow: hidden !important;
    }
    .print-isolated-sheet > .printable-paper-sheet > div {
      width: 100% !important;
      height: 100% !important;
      min-height: 0 !important;
      display: flex !important;
      flex-direction: column !important;
      flex: 1 1 0% !important;
    }
    .student-grade-card-sheet {
      flex: 1 1 0% !important;
      width: 100% !important;
      height: ${printablePageHeightMm}mm !important;
      min-height: ${printablePageHeightMm}mm !important;
      max-height: ${printablePageHeightMm}mm !important;
      display: flex !important;
      flex-direction: column !important;
      border: none !important;
      border-radius: 0 !important;
      background: #ffffff !important;
      box-shadow: none !important;
    }
    @media print {
      html, body {
        width: 100% !important;
        height: auto !important;
        min-height: 100% !important;
        max-height: none !important;
        overflow: visible !important;
      }
    }
    `
    : '';

  // Each index-print-page is a complete A4 page with its own internal padding.
  // @page therefore has zero external margins; otherwise Chromium shrinks or
  // overflows the 297mm preview sheet and can create extra/duplicated pages.
  const studentIndexCss = isStudentIndex
    ? `
    @page {
      size: A4 portrait !important;
      margin: 0 !important;
    }
    html, body {
      width: 210mm !important;
      min-width: 210mm !important;
      max-width: 210mm !important;
      font-size: 16px !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: visible !important;
    }
    @media screen {
      html, body {
        width: 100% !important;
        min-width: 210mm !important;
        max-width: none !important;
      }
      .print-isolated-sheet {
        margin: 0 auto !important;
      }
    }
    @media print {
      html, body {
        width: 210mm !important;
        min-width: 210mm !important;
        max-width: 210mm !important;
        height: auto !important;
        font-size: 16px !important;
        margin: 0 !important;
        padding: 0 !important;
        overflow: visible !important;
      }
    }
    .print-isolated-sheet {
      width: 210mm !important;
      min-width: 210mm !important;
      max-width: 210mm !important;
      margin: 0 !important;
      padding: 0 !important;
    }
    .print-isolated-sheet div:has(> .index-print-page):not(.no-print) {
      display: flex !important;
      flex-direction: column !important;
      gap: 0 !important;
    }
    .index-print-page {
      box-sizing: border-box !important;
      display: flex !important;
      width: 210mm !important;
      min-width: 210mm !important;
      max-width: 210mm !important;
      height: 297mm !important;
      min-height: 297mm !important;
      max-height: 297mm !important;
      margin: 0 !important;
      padding: 10mm 20mm !important;
      overflow: hidden !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
      break-after: page !important;
      page-break-after: always !important;
      box-shadow: none !important;
    }
    /* Preserve the 3-column 1fr 2fr 1fr header separately from the 2-column body grid */
    .index-print-page > header {
      display: grid !important;
      grid-template-columns: 1fr 2fr 1fr !important;
      align-items: center !important;
      gap: 0.5rem !important;
      width: 100% !important;
    }
    /* The index preview body is a two-column layout. Re-declare the grid explicitly
       on div.grid in the isolated PDF document so missing/reordered Tailwind utilities
       cannot collapse the two columns into a single vertical stack. */
    .index-print-page > div.grid {
      display: grid !important;
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      grid-auto-flow: row !important;
      align-items: start !important;
      column-gap: 12px !important;
      row-gap: 0 !important;
      width: 100% !important;
      min-width: 0 !important;
    }
    .index-print-page > div.grid > div {
      display: flex !important;
      flex-direction: column !important;
      min-width: 0 !important;
      width: 100% !important;
    }
    .index-print-page > div.grid table {
      width: 100% !important;
      table-layout: auto !important;
    }
    .index-print-page:last-child {
      break-after: auto !important;
      page-break-after: auto !important;
    }
    `
    : '';

  const honorRollCss = isHonorRoll
    ? `
    @page {
      size: A4 portrait !important;
      margin: 0 !important;
    }
    html, body {
      width: 210mm !important;
      min-width: 210mm !important;
      max-width: 210mm !important;
      font-size: 16px !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: visible !important;
    }
    @media screen {
      html, body {
        width: 100% !important;
        min-width: 210mm !important;
        max-width: none !important;
      }
      .print-isolated-sheet {
        margin: 0 auto !important;
      }
    }
    @media print {
      html, body {
        width: 210mm !important;
        min-width: 210mm !important;
        max-width: 210mm !important;
        height: auto !important;
        font-size: 16px !important;
        margin: 0 !important;
        padding: 0 !important;
        overflow: visible !important;
      }
    }
    .print-isolated-sheet {
      width: 210mm !important;
      min-width: 210mm !important;
      max-width: 210mm !important;
      margin: 0 !important;
      padding: 0 !important;
    }
    .honor-roll-print-root > div {
      display: flex !important;
      flex-direction: column !important;
      gap: 0 !important;
    }
    .honor-print-page {
      box-sizing: border-box !important;
      display: flex !important;
      flex-direction: column !important;
      width: 210mm !important;
      min-width: 210mm !important;
      max-width: 210mm !important;
      height: 297mm !important;
      min-height: 297mm !important;
      max-height: 297mm !important;
      margin: 0 !important;
      padding: 9mm !important;
      overflow: hidden !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
      break-after: page !important;
      page-break-after: always !important;
      box-shadow: none !important;
    }
    .honor-print-page:last-child {
      break-after: auto !important;
      page-break-after: auto !important;
    }
    .honor-print-page .honor-page-header {
      display: grid !important;
      grid-template-columns: 1fr auto 1fr !important;
      align-items: center !important;
      gap: 0.75rem !important;
      width: 100% !important;
    }
    .honor-print-page .honor-podium-pair {
      display: grid !important;
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      gap: 0.75rem !important;
      width: 100% !important;
    }
    .honor-print-page .honor-roll-table {
      width: 100% !important;
      border-collapse: collapse !important;
    }
    .honor-print-page .honor-roll-table thead {
      display: table-header-group !important;
    }
    .honor-print-page .honor-roll-table tr {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    `
    : '';

  const adminCardPrintCss = isAdminGradeCard
    ? `
    @media print {
      @page {
        size: ${spec.cssSize} ${orientation};
        margin: ${pageMarginTopMm}mm ${pageMarginRightMm}mm ${pageMarginBottomMm}mm ${pageMarginLeftMm}mm;
      }
      html, body {
        font-size: 16px !important;
      }
      .printable-paper-sheet .admin-grade-card-print-root .student-grade-card-sheet thead th span.student-card-vertical-header-opposite,
      .print-isolated-sheet .admin-grade-card-print-root .student-grade-card-sheet thead th span.student-card-vertical-header-opposite {
        transform: rotate(180deg) !important;
      }
      .printable-paper-sheet .admin-grade-card-print-root .student-grade-card-sheet thead th span.student-card-vertical-header-normal,
      .print-isolated-sheet .admin-grade-card-print-root .student-grade-card-sheet thead th span.student-card-vertical-header-normal {
        transform: none !important;
      }
    }
    .print-isolated-sheet .admin-grade-card-print-root .student-grade-card-sheet thead th span.student-card-vertical-header-opposite {
      transform: rotate(180deg) !important;
    }
    .print-isolated-sheet .admin-grade-card-print-root .student-grade-card-sheet thead th span.student-card-vertical-header-normal {
      transform: none !important;
    }
    `
    : '';

  const examSlipsCss = isExamSlips
    ? `
    @page {
      size: ${spec.cssSize} ${orientation} !important;
      margin: 0 !important;
    }
    html, body {
      width: ${paperWidthMm}mm !important;
      min-width: ${paperWidthMm}mm !important;
      max-width: ${paperWidthMm}mm !important;
      height: auto !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: visible !important;
      background: #ffffff !important;
      font-family: 'Zahra Arabic', 'Almarai', 'Cairo', 'Tajawal', Tahoma, Arial, sans-serif !important;
    }
    .print-isolated-sheet {
      width: ${paperWidthMm}mm !important;
      min-width: ${paperWidthMm}mm !important;
      max-width: ${paperWidthMm}mm !important;
      margin: 0 !important;
      padding: 0 !important;
    }
    .exam-slips-print-root {
      display: flex !important;
      flex-direction: column !important;
      align-items: stretch !important;
      gap: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      width: ${paperWidthMm}mm !important;
    }
    .exam-slips-page {
      box-sizing: border-box !important;
      width: ${paperWidthMm}mm !important;
      min-width: ${paperWidthMm}mm !important;
      max-width: ${paperWidthMm}mm !important;
      height: ${heightMm}mm !important;
      min-height: ${heightMm}mm !important;
      max-height: ${heightMm}mm !important;
      margin: 0 !important;
      border: none !important;
      box-shadow: none !important;
      overflow: hidden !important;
      transform: none !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
      break-after: page !important;
      page-break-after: always !important;
    }
    .exam-slips-page:last-child {
      break-after: auto !important;
      page-break-after: auto !important;
    }
    .exam-slip-card {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
      overflow: hidden !important;
    }
    `
    : '';

  const seatingMapCss = isSeatingMap
    ? `
    @page {
      size: ${spec.cssSize} ${orientation} !important;
      margin: 0 !important;
    }
    html, body {
      width: ${paperWidthMm}mm !important;
      min-width: ${paperWidthMm}mm !important;
      max-width: ${paperWidthMm}mm !important;
      height: auto !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: visible !important;
      background: #ffffff !important;
      font-family: 'Zahra Arabic', 'Almarai', 'Cairo', 'Tajawal', Tahoma, Arial, sans-serif !important;
    }
    .print-isolated-sheet {
      width: ${paperWidthMm}mm !important;
      min-width: ${paperWidthMm}mm !important;
      max-width: ${paperWidthMm}mm !important;
      margin: 0 !important;
      padding: 0 !important;
    }
    .seating-map-print-root {
      display: flex !important;
      flex-direction: column !important;
      align-items: stretch !important;
      gap: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      width: ${paperWidthMm}mm !important;
    }
    .seating-map-page {
      box-sizing: border-box !important;
      width: ${paperWidthMm}mm !important;
      min-width: ${paperWidthMm}mm !important;
      max-width: ${paperWidthMm}mm !important;
      height: ${heightMm}mm !important;
      min-height: ${heightMm}mm !important;
      max-height: ${heightMm}mm !important;
      margin: 0 !important;
      border: none !important;
      box-shadow: none !important;
      overflow: hidden !important;
      transform: none !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
      break-after: page !important;
      page-break-after: always !important;
    }
    .seating-map-page:last-child {
      break-after: auto !important;
      page-break-after: auto !important;
    }
    .seating-map-seat-cell {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
      overflow: hidden !important;
    }
    `
    : '';

  const pageRuleDeclaration = isAdminGradeCard
    ? `size: ${spec.cssSize} ${orientation};
      margin: ${pageMarginTopMm}mm ${pageMarginRightMm}mm ${pageMarginBottomMm}mm ${pageMarginLeftMm}mm;`
    : `size: ${spec.cssSize} ${orientation} !important;
      margin: ${pageMarginTopMm}mm ${pageMarginRightMm}mm ${pageMarginBottomMm}mm ${pageMarginLeftMm}mm !important;`;

  const bodyFontStack = preserveModernTailwindAndAlmarai
    ? `'Almarai', 'Cairo', 'Tajawal', 'Amiri', 'Segoe UI', Tahoma, 'Traditional Arabic', Arial, sans-serif !important`
    : `'Cairo', 'Tajawal', 'Amiri', 'Segoe UI', Tahoma, 'Traditional Arabic', Arial, sans-serif !important`;

  const styleBlockOrder = preserveModernTailwindAndAlmarai
    ? `
  <style>
    ${inlinedStyles}
  </style>
  <style data-bundled-fonts="zahra-arabic">
    ${bundledFontCss}
  </style>`
    : `
  <style data-bundled-fonts="zahra-arabic">
    ${bundledFontCss}
  </style>
  <style>
    ${inlinedStyles}
  </style>`;

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>تقرير مدرسي</title>
  ${headElements.join('\n')}
  ${styleBlockOrder}
  <style>
    @page {
      ${pageRuleDeclaration}
    }
    *, *::before, *::after {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      box-sizing: border-box !important;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      color: #000000 !important;
      direction: rtl !important;
      font-family: ${bodyFontStack};
      ${preserveModernTailwindAndAlmarai ? 'font-size: 16px !important;' : ''}
      width: 100% !important;
      min-height: 100% !important;
      overflow: visible !important;
    }
    .print-isolated-sheet {
      width: 100% !important;
      margin: 0 auto !important;
      padding: 0 !important;
      background: #ffffff !important;
      box-shadow: none !important;
      border: none !important;
      transform: none !important;
    }
    ${
      isAdminGradeCard || isHonorRoll
        ? ''
        : `.print-isolated-sheet *:not(.student-card-vertical-header-opposite) {
      transform: none !important;
    }`
    }
    /* Universal preserved vertical column header direction rules for all grade cards & reports */
    .printable-paper-sheet thead th span.student-card-vertical-header-opposite,
    .print-isolated-sheet thead th span.student-card-vertical-header-opposite,
    .printable-paper-sheet span.student-card-vertical-header-opposite,
    .print-isolated-sheet span.student-card-vertical-header-opposite {
      transform: rotate(180deg) !important;
    }
    .printable-paper-sheet thead th span.student-card-vertical-header-normal,
    .print-isolated-sheet thead th span.student-card-vertical-header-normal,
    .printable-paper-sheet span.student-card-vertical-header-normal,
    .print-isolated-sheet span.student-card-vertical-header-normal {
      transform: none !important;
    }
    @media print {
      .printable-paper-sheet thead th span.student-card-vertical-header-opposite,
      .print-isolated-sheet thead th span.student-card-vertical-header-opposite,
      .printable-paper-sheet span.student-card-vertical-header-opposite,
      .print-isolated-sheet span.student-card-vertical-header-opposite {
        transform: rotate(180deg) !important;
      }
      .printable-paper-sheet thead th span.student-card-vertical-header-normal,
      .print-isolated-sheet thead th span.student-card-vertical-header-normal,
      .printable-paper-sheet span.student-card-vertical-header-normal,
      .print-isolated-sheet span.student-card-vertical-header-normal {
        transform: none !important;
      }
    }
    ${fullPageSheetCss}
    ${studentIndexCss}
    ${honorRollCss}
    ${adminCardPrintCss}
    ${examSlipsCss}
    ${seatingMapCss}
    table {
      border-collapse: collapse !important;
      width: 100% !important;
      page-break-inside: auto !important;
    }
    thead {
      display: table-header-group !important;
    }
    tfoot {
      display: table-footer-group !important;
    }
    tr {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .no-print, .no-print * {
      display: none !important;
    }
  </style>
</head>
<body class="print-${orientation}">
  <div class="print-isolated-sheet">
    ${clone.outerHTML}
  </div>
</body>
</html>`;
}

/**
 * Prints HTML content via a hidden iframe (used as browser fallback outside Electron).
 * Never triggers window.print() on error to avoid accidentally printing the full app UI.
 */
export async function printViaHiddenIframe(html: string): Promise<{ success: boolean; error?: string }> {
  if (typeof document === 'undefined') {
    return { success: false, error: 'بيئة المستند غير متاحة' };
  }

  return new Promise((resolve) => {
    let iframe: HTMLIFrameElement | null = null;
    let hasResolved = false;

    const cleanup = () => {
      if (iframe && document.body.contains(iframe)) {
        document.body.removeChild(iframe);
        iframe = null;
      }
    };

    const finish = (result: { success: boolean; error?: string }) => {
      if (hasResolved) return;
      hasResolved = true;
      resolve(result);
      setTimeout(cleanup, 3500);
    };

    try {
      iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.style.visibility = 'hidden';
      iframe.setAttribute('aria-hidden', 'true');

      document.body.appendChild(iframe);

      const iframeDoc = iframe.contentWindow?.document || iframe.contentDocument;
      if (!iframeDoc || !iframe.contentWindow) {
        cleanup();
        finish({
          success: false,
          error: 'تعذر تهيئة نافذة الطباعة المعزولة في المتصفح.',
        });
        return;
      }

      iframeDoc.open();
      iframeDoc.write(html);
      iframeDoc.close();

      const triggerPrint = () => {
        try {
          if (!iframe?.contentWindow) {
            finish({ success: false, error: 'تعذر الوصول إلى إطار الطباعة المعزول.' });
            return;
          }
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
          finish({ success: true });
        } catch (e: any) {
          console.error('Hidden iframe print error:', e);
          finish({
            success: false,
            error: e?.message || 'فشلت الطباعة المعزولة عبر المتصفح.',
          });
        }
      };

      if (iframe.contentWindow.document.readyState === 'complete') {
        setTimeout(triggerPrint, 300);
      } else {
        iframe.onload = () => setTimeout(triggerPrint, 300);
      }

      // Safety timeout after 8 seconds
      setTimeout(() => {
        if (!hasResolved) {
          finish({ success: false, error: 'استغرقت عملية تحضير الطباعة وقتاً أطول من المتوقع.' });
        }
      }, 8000);
    } catch (err: any) {
      console.error('Failed to create hidden print iframe:', err);
      cleanup();
      finish({
        success: false,
        error: err?.message || 'تعذر تشغيل أمر الطباعة المعزول في المتصفح.',
      });
    }
  });
}

/**
 * Unified printing pipeline:
 * Handles font pre-loading, orientation injection, exact color preservation,
 * and delegates to Electron IPC or Browser fallback with isolated report content.
 */
export async function executePrint(
  options: PrintExecutionOptions = {}
): Promise<{ success: boolean; error?: string }> {
  const isStudentIndex = Boolean(
    options.element &&
      (options.element.classList?.contains?.('index-print-page') ||
        options.element.querySelector?.('.index-print-page'))
  );
  const isHonorRoll = Boolean(
    options.element &&
      (options.element.classList?.contains?.('honor-print-page') ||
        options.element.querySelector?.('.honor-print-page'))
  );
  const isExamSlips = Boolean(
    options.element &&
      (options.element.classList?.contains?.('exam-slips-print-root') ||
        options.element.classList?.contains?.('exam-slips-page') ||
        options.element.querySelector?.('.exam-slips-print-root, .exam-slips-page'))
  );
  const isSeatingMap = Boolean(
    options.element &&
      (options.element.classList?.contains?.('seating-map-print-root') ||
        options.element.classList?.contains?.('seating-map-page') ||
        options.element.querySelector?.('.seating-map-print-root, .seating-map-page'))
  );
  const isFixedA4Portrait = isStudentIndex || isHonorRoll;
  const landscape = isFixedA4Portrait ? false : options.landscape !== false;
  const pageSize: PaperSize = isFixedA4Portrait ? 'A4' : options.pageSize || 'A4';

  // 1. Ensure fonts & images are ready
  await waitForFontsAndImages(options.element);

  // 2. Set dynamic orientation & page size
  if (!isFixedA4Portrait) {
    applyPrintPageOrientation(landscape, pageSize);
  }

  // 3. Build isolated HTML representation if element is provided
  const isolatedHtml = options.element
    ? buildIsolatedReportHtml(options.element, landscape, pageSize)
    : undefined;

  // 4. Electron IPC Printing
  if (isElectron()) {
    try {
      const sheetEl = options.element
        ? options.element.classList?.contains?.('student-grade-card-sheet')
          ? options.element
          : options.element.querySelector?.('.student-grade-card-sheet')
        : null;
      const hasCustomCardMargins = Boolean(
        sheetEl &&
          typeof sheetEl.getAttribute === 'function' &&
          sheetEl.getAttribute('data-margin-top-mm') !== null
      );
      const result = await window.electronAPI!.print.printDocument({
        silent: options.silent || false,
        deviceName: options.deviceName || '',
        landscape,
        printBackground: true,
        pageSize,
        copies: options.copies || 1,
        margins: {
          marginType: hasCustomCardMargins || isFixedA4Portrait || isExamSlips || isSeatingMap ? 'none' : 'printableArea',
        },
        html: isolatedHtml,
      });

      return result;
    } catch (err: any) {
      console.error('Electron printDocument failed:', err);
      return { success: false, error: err.message || 'فشلت عملية الطباعة' };
    }
  }

  // 5. Browser fallback: print isolated content in hidden iframe
  if (isolatedHtml) {
    return await printViaHiddenIframe(isolatedHtml);
  }

  try {
    window.focus();
    window.print();
    return { success: true };
  } catch (err: any) {
    console.error('Browser window.print failed:', err);
    return { success: false, error: err.message || 'فشلت عملية الطباعة في المتصفح' };
  }
}

/**
 * Unified PDF generation and saving pipeline:
 * In Electron, generates a crisp PDF with exact backgrounds and prompts native save dialog.
 */
export async function exportToPdf(
  options: PdfExportOptions
): Promise<{ success: boolean; filePath?: string; canceled?: boolean; error?: string }> {
  const isStudentIndex = Boolean(
    options.element &&
      (options.element.classList?.contains?.('index-print-page') ||
        options.element.querySelector?.('.index-print-page'))
  );
  const isHonorRoll = Boolean(
    options.element &&
      (options.element.classList?.contains?.('honor-print-page') ||
        options.element.querySelector?.('.honor-print-page'))
  );
  const isExamSlips = Boolean(
    options.element &&
      (options.element.classList?.contains?.('exam-slips-print-root') ||
        options.element.classList?.contains?.('exam-slips-page') ||
        options.element.querySelector?.('.exam-slips-print-root, .exam-slips-page'))
  );
  const isSeatingMap = Boolean(
    options.element &&
      (options.element.classList?.contains?.('seating-map-print-root') ||
        options.element.classList?.contains?.('seating-map-page') ||
        options.element.querySelector?.('.seating-map-print-root, .seating-map-page'))
  );
  const isFixedA4Portrait = isStudentIndex || isHonorRoll;
  const landscape = isFixedA4Portrait ? false : options.landscape !== false;
  const pageSize: PaperSize = isFixedA4Portrait ? 'A4' : options.pageSize || 'A4';

  // 1. Ensure fonts & images are ready
  await waitForFontsAndImages(options.element);

  // 2. Apply page orientation & page size
  if (!isFixedA4Portrait) {
    applyPrintPageOrientation(landscape, pageSize);
  }

  // 3. Build isolated HTML representation if element is provided
  const isolatedHtml = options.element
    ? buildIsolatedReportHtml(options.element, landscape, pageSize)
    : undefined;

  // 4. Electron IPC PDF Save
  if (isElectron()) {
    try {
      const isAdminGradeCard = Boolean(
        options.element &&
          (options.element.classList?.contains?.('admin-grade-card-print-root') ||
            options.element.querySelector?.('.admin-grade-card-print-root'))
      );
      const safeTitle = options.title.replace(/[\\/:*?"<>|]/g, '_').trim();
      const result = await window.electronAPI!.print.savePdf({
        title: safeTitle,
        landscape,
        printBackground: true,
        pageSize,
        ...(isAdminGradeCard || isFixedA4Portrait || isExamSlips || isSeatingMap ? { margins: { top: 0, bottom: 0, left: 0, right: 0 } } : {}),
        html: isolatedHtml,
      });

      return result;
    } catch (err: any) {
      console.error('Electron savePdf failed:', err);
      return { success: false, error: err.message || 'فشل تصدير ملف PDF' };
    }
  }

  // 5. Browser fallback: if isolated HTML is present, trigger print via hidden iframe
  if (isolatedHtml) {
    const iframeRes = await printViaHiddenIframe(isolatedHtml);
    if (!iframeRes.success) {
      return { success: false, error: iframeRes.error || 'تعذر تشغيل نافذة الطباعة لتصدير PDF' };
    }
    return {
      success: true,
      error: 'يرجى اختيار «حفظ كملف PDF» أو «Save as PDF» من وجهة الطباعة في المتصفح.',
    };
  }

  try {
    window.focus();
    window.print();
    return {
      success: true,
      error: 'يرجى اختيار «حفظ كملف PDF» أو «Save as PDF» من وجهة الطباعة في المتصفح.',
    };
  } catch (err: any) {
    return { success: false, error: err.message || 'تعذر تشغيل أمر الطباعة في المتصفح' };
  }
}


/**
 * Exports the already-paginated administrative student index pages as PNG files.
 * The HTML is the same isolated clone used by PDF export; no student pagination
 * or table reconstruction is performed here.
 */
export async function exportToImages(
  options: PdfExportOptions
): Promise<{ success: boolean; files?: string[]; canceled?: boolean; error?: string }> {
  if (!options.element) return { success: false, error: 'محتوى المعاينة غير متاح.' };
  await waitForFontsAndImages(options.element);
  const isolatedHtml = buildIsolatedReportHtml(options.element, false, options.pageSize || 'A4');
  if (!isElectron()) {
    return { success: false, error: 'تصدير الصور متاح حالياً في نسخة Electron المكتبية.' };
  }
  try {
    const safeTitle = options.title.replace(/[\\/:*?"<>|]/g, '_').trim();
    return await window.electronAPI!.print.saveImages({ title: safeTitle, landscape: false, pageSize: options.pageSize || 'A4', html: isolatedHtml });
  } catch (err: any) {
    console.error('Electron image export failed:', err);
    return { success: false, error: err?.message || 'فشل تصدير صفحات المعاينة كصور.' };
  }
}
