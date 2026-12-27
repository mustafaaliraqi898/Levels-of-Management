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

export interface PrintProgress {
  completed: number;
  total: number;
  percent: number;
  phase: 'preparing' | 'serializing' | 'exporting';
}

export interface BuildIsolatedReportOptions {
  /** Embed bundled Zahra Arabic base64 fonts into HTML. Set false over Electron IPC since Main caches and injects them locally. */
  includeEmbeddedFonts?: boolean;
  /** Deduplicate repeated data:image/... URIs into an out-of-band assets map. */
  deduplicateImages?: boolean;
}

export interface IsolatedReportPayload {
  html: string;
  assets: Record<string, string>;
  stats: {
    domNodes: number;
    htmlBytes: number;
    deduplicatedAssetCount: number;
    savedBytes: number;
    batchPages: number;
    usedFastPath: boolean;
  };
}

export interface PrintExecutionOptions {
  landscape?: boolean;
  silent?: boolean;
  deviceName?: string;
  element?: HTMLElement | null;
  pageSize?: PaperSize;
  copies?: number;
  signal?: AbortSignal;
  onProgress?: (progress: PrintProgress) => void;
}

export interface PdfExportOptions {
  title: string;
  landscape?: boolean;
  element?: HTMLElement | null;
  pageSize?: PaperSize;
  batchSize?: number;
  signal?: AbortSignal;
  onProgress?: (progress: PrintProgress) => void;
}

/**
 * Checks if running inside the Electron desktop application
 */
export function isElectron(): boolean {
  return typeof window !== 'undefined' && Boolean(window.electronAPI?.print);
}

let cachedBundledPrintFontCss: string | null = null;
let preloadBundledPrintFontsPromise: Promise<string> | null = null;

// Bounded cache for rasterized same-origin images (invalidated automatically when src or dimensions change)
const MAX_IMAGE_DATA_URL_CACHE = 64;
const cachedImageDataUrls = new Map<string, string>();

// Cache for extracted & sanitized document.styleSheets text keyed by live stylesheet signature
let cachedStylesSignature = '';
let cachedRawInlinedStyles = '';
let cachedSanitizedInlinedStyles = '';
let cachedHeadLinksHtml = '';
let cachedHeadLinksSignature = '';

// Concurrency guard to prevent overlapping print/PDF operations from racing on @page CSS or temp state
let activePrintJobInProgress = false;

export function isPrintJobActive(): boolean {
  return activePrintJobInProgress;
}

/**
 * Clears cached stylesheets and image data URLs (call if school logo, theme, or fonts are replaced).
 * Keeps bundled static font CSS unless includeFonts=true.
 */
export function invalidatePrintResourceCaches(options?: { includeFonts?: boolean }): void {
  cachedImageDataUrls.clear();
  cachedStylesSignature = '';
  cachedRawInlinedStyles = '';
  cachedSanitizedInlinedStyles = '';
  cachedHeadLinksSignature = '';
  cachedHeadLinksHtml = '';
  if (options?.includeFonts) {
    cachedBundledPrintFontCss = null;
  }
}

function getCachedImageDataUrl(orig: HTMLImageElement): string {
  const rawSrc = orig.src;
  if (!rawSrc || rawSrc.startsWith('data:') || !orig.complete || orig.naturalWidth <= 0 || orig.naturalHeight <= 0) {
    return rawSrc;
  }
  const cacheKey = `${rawSrc}|${orig.naturalWidth}x${orig.naturalHeight}`;
  const hit = cachedImageDataUrls.get(cacheKey);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  try {
    canvas.width = orig.naturalWidth;
    canvas.height = orig.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawSrc;
    ctx.drawImage(orig, 0, 0);
    const dataUrl = canvas.toDataURL('image/png');
    if (cachedImageDataUrls.size >= MAX_IMAGE_DATA_URL_CACHE) {
      const oldestKey = cachedImageDataUrls.keys().next().value;
      if (oldestKey !== undefined) cachedImageDataUrls.delete(oldestKey);
    }
    cachedImageDataUrls.set(cacheKey, dataUrl);
    return dataUrl;
  } catch {
    return rawSrc;
  } finally {
    // Release backing bitmap memory immediately
    canvas.width = 0;
    canvas.height = 0;
  }
}

function extractDocumentStylesCached(
  excludeDynamicPageStyle: boolean,
  sanitizeIsolatedCss: boolean = excludeDynamicPageStyle
): string {
  if (typeof document === 'undefined' || !document.styleSheets) return '';
  let sig = `${excludeDynamicPageStyle ? '1' : '0'}|${sanitizeIsolatedCss ? '1' : '0'}|${document.styleSheets.length}`;
  for (let i = 0; i < document.styleSheets.length; i++) {
    const sheet = document.styleSheets[i];
    const owner = sheet.ownerNode as HTMLElement | null;
    const ownerId = owner?.id || '';
    const href = sheet.href || '';
    let len = -1;
    try {
      len = (sheet.cssRules || sheet.rules)?.length ?? 0;
    } catch {
      len = -2;
    }
    sig += `|${ownerId}:${href}:${len}`;
  }

  if (sig === cachedStylesSignature) {
    return sanitizeIsolatedCss ? cachedSanitizedInlinedStyles : cachedRawInlinedStyles;
  }

  const chunks: string[] = [];
  try {
    for (let i = 0; i < document.styleSheets.length; i++) {
      const sheet = document.styleSheets[i];
      if (
        excludeDynamicPageStyle &&
        sheet.ownerNode &&
        (sheet.ownerNode as HTMLElement).id === 'dynamic-print-page-orientation-style'
      ) {
        continue;
      }
      try {
        const rules = sheet.cssRules || sheet.rules;
        if (rules) {
          for (let j = 0; j < rules.length; j++) {
            chunks.push(rules[j].cssText);
          }
        }
      } catch {
        if (sheet.href) {
          chunks.push(`@import url("${sheet.href}");`);
        }
      }
    }
  } catch (err) {
    console.warn('Could not extract document.styleSheets:', err);
  }

  const raw = chunks.join('\n');
  cachedStylesSignature = sig;
  if (sanitizeIsolatedCss) {
    cachedSanitizedInlinedStyles = sanitizeCssForIsolatedPrint(raw);
    cachedRawInlinedStyles = raw;
    return cachedSanitizedInlinedStyles;
  }
  cachedRawInlinedStyles = raw;
  cachedSanitizedInlinedStyles = '';
  return raw;
}

const DATA_IMAGE_SRC_REGEX = /src\s*=\s*(["'])(data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+)\1/gi;

function deduplicateInlineDataImages(
  htmlBody: string,
  minOccurrences = 2,
  minLength = 1024,
  maxAssets = 64
): { html: string; assets: Record<string, string>; deduplicatedCount: number; savedBytes: number } {
  const counts = new Map<string, number>();
  DATA_IMAGE_SRC_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = DATA_IMAGE_SRC_REGEX.exec(htmlBody)) !== null) {
    const uri = m[2];
    if (uri.length < minLength) continue;
    counts.set(uri, (counts.get(uri) || 0) + 1);
  }

  const uriToFile = new Map<string, string>();
  const assets: Record<string, string> = {};
  let nextIdx = 0;
  for (const [uri, count] of counts.entries()) {
    if (count < minOccurrences) continue;
    if (nextIdx >= maxAssets) break;
    const extMatch = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.exec(uri);
    const rawExt = extMatch ? extMatch[1].toLowerCase() : 'png';
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
    const fileName = `sg_print_asset_${nextIdx}.${ext}`;
    uriToFile.set(uri, fileName);
    assets[fileName] = uri;
    nextIdx += 1;
  }

  if (uriToFile.size === 0) {
    return { html: htmlBody, assets, deduplicatedCount: 0, savedBytes: 0 };
  }

  let savedBytes = 0;
  DATA_IMAGE_SRC_REGEX.lastIndex = 0;
  const html = htmlBody.replace(DATA_IMAGE_SRC_REGEX, (full, quote: string, uri: string) => {
    const fileName = uriToFile.get(uri);
    if (!fileName) return full;
    savedBytes += Math.max(0, uri.length - fileName.length);
    return `src=${quote}${fileName}${quote}`;
  });
  return { html, assets, deduplicatedCount: uriToFile.size, savedBytes };
}

interface StreamingImageDeduplicator {
  processChunk: (chunk: string) => string;
  finalize: (chunks: string[]) => { assets: Record<string, string>; deduplicatedCount: number; savedBytes: number };
}

function createStreamingImageDeduplicator(
  minOccurrences = 2,
  minLength = 1024,
  maxAssets = 64
): StreamingImageDeduplicator {
  const counts = new Map<string, number>();
  const uriToFile = new Map<string, string>();
  const assets: Record<string, string> = {};
  const firstChunkRef = new Map<string, number>();
  let chunkIndex = 0;
  let nextIdx = 0;
  let savedBytes = 0;

  return {
    processChunk(chunk: string): string {
      if (!chunk || chunk.indexOf('data:image/') === -1) {
        chunkIndex += 1;
        return chunk;
      }
      DATA_IMAGE_SRC_REGEX.lastIndex = 0;
      const out = chunk.replace(DATA_IMAGE_SRC_REGEX, (full, quote: string, uri: string) => {
        if (uri.length < minLength) return full;
        const existingFile = uriToFile.get(uri);
        if (existingFile) {
          savedBytes += Math.max(0, uri.length - existingFile.length);
          return `src=${quote}${existingFile}${quote}`;
        }
        const nextCount = (counts.get(uri) || 0) + 1;
        counts.set(uri, nextCount);
        if (nextCount === 1) {
          firstChunkRef.set(uri, chunkIndex);
          return full;
        }
        if (nextCount >= minOccurrences && nextIdx < maxAssets) {
          const extMatch = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.exec(uri);
          const rawExt = extMatch ? extMatch[1].toLowerCase() : 'png';
          const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
          const fileName = `sg_print_asset_${nextIdx}.${ext}`;
          uriToFile.set(uri, fileName);
          assets[fileName] = uri;
          nextIdx += 1;
          savedBytes += Math.max(0, uri.length - fileName.length);
          return `src=${quote}${fileName}${quote}`;
        }
        return full;
      });
      chunkIndex += 1;
      return out;
    },
    finalize(chunks: string[]) {
      // Back-patch the first chunk that originally held each deduplicated URI
      if (uriToFile.size > 0) {
        const touched = new Map<number, boolean>();
        for (const [uri] of uriToFile.entries()) {
          const idx = firstChunkRef.get(uri);
          if (idx !== undefined && idx >= 0 && idx < chunks.length) {
            touched.set(idx, true);
          }
        }
        touched.forEach((_, idx) => {
          let c = chunks[idx];
          DATA_IMAGE_SRC_REGEX.lastIndex = 0;
          chunks[idx] = c.replace(DATA_IMAGE_SRC_REGEX, (full, quote: string, uri: string) => {
            const fileName = uriToFile.get(uri);
            if (!fileName) return full;
            savedBytes += Math.max(0, uri.length - fileName.length);
            return `src=${quote}${fileName}${quote}`;
          });
        });
      }
      return { assets, deduplicatedCount: uriToFile.size, savedBytes };
    },
  };
}

function serializeSingleNodeForPrint(
  origNode: HTMLElement,
  stripExcluded: boolean,
  isRootCardSheet: boolean
): { html: string; usedFastPath: boolean } {
  const hasCanvas =
    typeof origNode.getElementsByTagName === 'function'
      ? origNode.getElementsByTagName('canvas').length > 0
      : typeof origNode.querySelectorAll === 'function' && origNode.querySelectorAll('canvas').length > 0;
  const origImgs =
    typeof origNode.getElementsByTagName === 'function'
      ? origNode.getElementsByTagName('img')
      : typeof origNode.querySelectorAll === 'function'
      ? origNode.querySelectorAll<HTMLImageElement>('img')
      : [];
  let needsImgRewrite = false;
  for (let i = 0; i < origImgs.length; i++) {
    const img = origImgs[i] as HTMLImageElement;
    if (img.src && !img.src.startsWith('data:') && img.complete && img.naturalWidth > 0) {
      needsImgRewrite = true;
      break;
    }
  }
  const hasExcluded =
    stripExcluded &&
    typeof origNode.querySelectorAll === 'function' &&
    origNode.querySelectorAll('.no-print, [data-measure-page]').length > 0;

  // Fast path: read outerHTML directly without cloning the subtree in DOM memory!
  if (!hasCanvas && !needsImgRewrite && !hasExcluded && !isRootCardSheet && typeof origNode.outerHTML === 'string') {
    return { html: origNode.outerHTML, usedFastPath: true };
  }

  // Slow path: clone ONLY this single page node (not the entire batch!)
  const clone = origNode.cloneNode(true) as HTMLElement;

  if (hasCanvas) {
    const origCanvases = origNode.querySelectorAll<HTMLCanvasElement>('canvas');
    const cloneCanvases = clone.querySelectorAll<HTMLCanvasElement>('canvas');
    origCanvases.forEach((orig, i) => {
      const cl = cloneCanvases[i];
      if (!cl) return;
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
    });
  }

  if (origImgs.length > 0) {
    const cloneImgs = clone.querySelectorAll<HTMLImageElement>('img');
    for (let i = 0; i < origImgs.length; i++) {
      const orig = origImgs[i];
      const cl = cloneImgs[i];
      if (cl && orig.src) {
        cl.loading = 'eager';
        if (needsImgRewrite && !orig.src.startsWith('data:') && orig.complete && orig.naturalWidth > 0) {
          cl.src = getCachedImageDataUrl(orig);
        } else {
          cl.src = orig.src;
        }
      }
    }
  }

  if (hasExcluded) {
    const excludedNodes = Array.from(clone.querySelectorAll('.no-print, [data-measure-page]'));
    for (let i = 0; i < excludedNodes.length; i++) {
      excludedNodes[i]?.parentNode?.removeChild?.(excludedNodes[i]);
    }
  }

  return { html: clone.outerHTML, usedFastPath: false };
}

function getBatchPageNodes(element: HTMLElement): HTMLElement[] | null {
  if (typeof element.querySelectorAll !== 'function') return null;

  let batchEl: HTMLElement | null = null;
  if (element.classList?.contains?.('student-grade-card-batch')) {
    batchEl = element;
  } else if (typeof element.querySelector === 'function') {
    const found = element.querySelector<HTMLElement>('.student-grade-card-batch');
    // Only unwrap when the batch container holds all visible page nodes (no extra sibling content dropped)
    if (found) {
      const parentOfBatch = found.parentElement;
      const isSingleWrapper =
        parentOfBatch === element ||
        (parentOfBatch &&
          parentOfBatch.parentElement === element &&
          parentOfBatch.children.length === 1);
      if (isSingleWrapper && parentOfBatch && parentOfBatch.children.length === 1) {
        batchEl = found;
      } else if (found.parentElement === element && element.children.length === 1) {
        batchEl = found;
      }
    }
  }

  if (!batchEl) return null;

  const directPages = Array.from(
    batchEl.querySelectorAll<HTMLElement>(':scope > .student-grade-card-batch-page')
  );
  if (directPages.length >= 1) return directPages;

  const fallbackPages = Array.from(
    batchEl.querySelectorAll<HTMLElement>('.student-grade-card-batch-page')
  );
  if (fallbackPages.length >= 1) return fallbackPages;

  return null;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error('تم إلغاء عملية التصدير.');
    (err as any).name = 'AbortError';
    throw err;
  }
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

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

  // 1. Wait for bundled & web fonts readiness (including any per-run rich-text fonts)
  if (document.fonts) {
    try {
      const fontLoadTasks: Promise<unknown>[] = [
        document.fonts.load('400 12px "Zahra Arabic"').catch(() => {}),
        document.fonts.load('700 12px "Zahra Arabic"').catch(() => {}),
        document.fonts.load('400 12px "Zahra Arabic Bold"').catch(() => {}),
      ];
      if (containerEl && typeof containerEl.querySelectorAll === 'function') {
        const usedFamilies = new Set<string>();
        const styledNodes = containerEl.querySelectorAll<HTMLElement>('[style*="font-family"]');
        styledNodes.forEach((node) => {
          const fam = node.style?.fontFamily || '';
          fam.split(',').forEach((part) => {
            const cleaned = part.replace(/['"]/g, '').trim();
            if (
              cleaned &&
              !/^(serif|sans-serif|monospace|cursive|fantasy|system-ui|inherit|initial)$/i.test(
                cleaned
              )
            ) {
              usedFamilies.add(cleaned);
            }
          });
        });
        usedFamilies.forEach((family) => {
          if (family === 'Zahra Arabic' || family === 'Zahra Arabic Bold') return;
          fontLoadTasks.push(
            document.fonts.load(`400 12px "${family}"`).catch(() => {}),
            document.fonts.load(`700 12px "${family}"`).catch(() => {})
          );
        });
      }
      fontLoadTasks.push(document.fonts.ready || Promise.resolve());
      await Promise.race([
        Promise.all(fontLoadTasks),
        new Promise((resolve) => setTimeout(resolve, 1500)),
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
function buildReportHeadAndCss(
  element: HTMLElement,
  landscape: boolean,
  pageSize: PaperSize,
  includeEmbeddedFonts: boolean
): {
  headHtml: string;
  orientation: 'landscape' | 'portrait';
  isFixedA4ZeroMarginDoc: boolean;
  isBatchCards: boolean;
  isFullPageSheet: boolean;
  isAdminGradeCard: boolean;
  isStudentIndex: boolean;
  isHonorRoll: boolean;
  isExamSlips: boolean;
  isSeatingMap: boolean;
  printablePageHeightMm: number;
} {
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
  const sheetNodes = element.querySelectorAll
    ? Array.from(element.querySelectorAll('.student-grade-card-sheet'))
    : [];
  const isBatchCards =
    !isStudentIndex &&
    !isHonorRoll &&
    !isExamSlips &&
    !isSeatingMap &&
    Boolean(
      element.classList?.contains?.('student-grade-card-batch') ||
        (element.querySelector && element.querySelector('.student-grade-card-batch')) ||
        sheetNodes.length > 1
    );
  const isFullPageSheet =
    !isStudentIndex &&
    !isHonorRoll &&
    !isExamSlips &&
    !isSeatingMap &&
    !isBatchCards &&
    Boolean(
      element.classList?.contains?.('student-grade-card-sheet') || sheetNodes.length === 1
    );
  const isStudentCardReport = isFullPageSheet || isBatchCards;

  const preserveModernTailwindAndAlmarai =
    isAdminGradeCard || isStudentIndex || isHonorRoll || isExamSlips || isSeatingMap;
  const sanitizeIsolatedCss = preserveModernTailwindAndAlmarai || isStudentCardReport;
  const excludeDynamicPageStyle = preserveModernTailwindAndAlmarai || isStudentCardReport;

  // 1. Reuse cached extracted & sanitized CSS rules from document.styleSheets
  const inlinedStyles = extractDocumentStylesCached(excludeDynamicPageStyle, sanitizeIsolatedCss);

  const elementUsesAlmaraiFont =
    isStudentCardReport &&
    Boolean(
      (element.querySelector &&
        element.querySelector('[style*="Almarai"], [style*="almarai"]')) ||
        /almarai/i.test(String(element.getAttribute?.('style') || ''))
    );
  const includeAlmaraiFontLink = preserveModernTailwindAndAlmarai || elementUsesAlmaraiFont;

  // Cache head stylesheet links signature
  const linkNodes = document.querySelectorAll('link[rel="stylesheet"]');
  let linkSig = `${includeAlmaraiFontLink ? '1' : '0'}|${linkNodes.length}`;
  linkNodes.forEach((n) => {
    linkSig += `|${(n as HTMLLinkElement).href || ''}`;
  });
  let headElementsHtml: string;
  if (linkSig === cachedHeadLinksSignature && cachedHeadLinksHtml) {
    headElementsHtml = cachedHeadLinksHtml;
  } else {
    const headElements: string[] = [];
    headElements.push(
      includeAlmaraiFontLink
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
    linkNodes.forEach((node) => {
      headElements.push(node.outerHTML);
    });
    headElementsHtml = headElements.join('\n');
    cachedHeadLinksSignature = linkSig;
    cachedHeadLinksHtml = headElementsHtml;
  }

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

  // In Electron IPC mode, omit redundant Base64 font data because electron/main.cjs injects its cached local font copy.
  const bundledFontCss = includeEmbeddedFonts
    ? cachedBundledPrintFontCss ||
      buildZahraArabicFontFaceCss(
        resolveFallbackFontUrl('./fonts/ArbFONTS-18618-zahra.arabic.otf'),
        resolveFallbackFontUrl('./fonts/ArbFONTS-18617-zahra.arabic.bold.otf')
      )
    : '';

  const orientation = landscape ? 'landscape' : 'portrait';
  const { spec, marginMm } = getPaperDimensionsMm(pageSize, landscape);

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
  const hasCustomCardMargins = hasMarginTopAttr(firstCardSheet as HTMLElement | null);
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
    .index-print-page > header {
      display: grid !important;
      grid-template-columns: 1fr 2fr 1fr !important;
      align-items: center !important;
      gap: 0.5rem !important;
      width: 100% !important;
    }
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

  const bundledFontStyleTag = bundledFontCss
    ? `  <style data-bundled-fonts="zahra-arabic">
    ${bundledFontCss}
  </style>`
    : '';

  const styleBlockOrder = preserveModernTailwindAndAlmarai
    ? `
  <style>
    ${inlinedStyles}
  </style>
${bundledFontStyleTag}`
    : `
${bundledFontStyleTag}
  <style>
    ${inlinedStyles}
  </style>`;

  const headHtml = `<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>تقرير مدرسي</title>
  ${headElementsHtml}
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
</head>`;

  return {
    headHtml,
    orientation,
    isFixedA4ZeroMarginDoc,
    isBatchCards,
    isFullPageSheet,
    isAdminGradeCard,
    isStudentIndex,
    isHonorRoll,
    isExamSlips,
    isSeatingMap,
    printablePageHeightMm,
  };
}

function serializeRootElementNonBatch(
  element: HTMLElement,
  isFixedA4ZeroMarginDoc: boolean,
  isFullPageSheet: boolean,
  isBatchCards: boolean,
  printablePageHeightMm: number
): { html: string; usedFastPath: boolean } {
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
  clone.classList?.remove?.('shadow-[0_20px_50px_rgba(0,0,0,0.6)]', 'border', 'border-slate-300');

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

  const origImgs = element.querySelectorAll<HTMLImageElement>('img');
  const cloneImgs = clone.querySelectorAll<HTMLImageElement>('img');
  for (let i = 0; i < origImgs.length; i++) {
    const orig = origImgs[i];
    const cl = cloneImgs[i];
    if (cl && orig.src) {
      cl.loading = 'eager';
      cl.src = getCachedImageDataUrl(orig);
    }
  }

  if (isFixedA4ZeroMarginDoc && typeof clone.querySelectorAll === 'function') {
    const excludedNodes = Array.from(clone.querySelectorAll('.no-print, [data-measure-page]'));
    for (let i = 0; i < excludedNodes.length; i++) {
      excludedNodes[i]?.parentNode?.removeChild?.(excludedNodes[i]);
    }
  }

  return { html: clone.outerHTML, usedFastPath: false };
}

/**
 * Serializes an isolated report into compact HTML plus optional deduplicated image assets.
 * For large multi-page batches (.student-grade-card-batch), serializes one page at a time
 * instead of cloning tens of thousands of DOM nodes in memory simultaneously.
 */
function hasMarginTopAttr(
  element?: { getAttribute?: (name: string) => string | null } | null
): boolean {
  return Boolean(
    element &&
      typeof element.getAttribute === 'function' &&
      element.getAttribute('data-margin-top-mm') !== null
  );
}

function hasCustomStudentCardMargins(element?: HTMLElement | null): boolean {
  if (!element) return false;
  const sheetEl = element.classList?.contains?.('student-grade-card-sheet')
    ? element
    : element.querySelector?.('.student-grade-card-sheet');
  return hasMarginTopAttr(sheetEl as HTMLElement | null);
}

function assembleIsolatedReportPayload(
  element: HTMLElement,
  meta: ReturnType<typeof buildReportHeadAndCss>,
  options: BuildIsolatedReportOptions = {}
): IsolatedReportPayload {
  const deduplicateImages = options.deduplicateImages !== false;
  const domNodes = typeof element.querySelectorAll === 'function' ? element.querySelectorAll('*').length : 0;
  const batchPages = meta.isBatchCards ? getBatchPageNodes(element) : null;

  let bodyHtml: string;
  let usedFastPath = false;
  let batchPageCount = 0;
  let assets: Record<string, string> = {};
  let deduplicatedAssetCount = 0;
  let savedBytes = 0;

  if (batchPages && batchPages.length > 0) {
    batchPageCount = batchPages.length;
    const streamDedup = deduplicateImages ? createStreamingImageDeduplicator() : null;
    const pageChunks: string[] = [];
    let allFast = true;
    for (let i = 0; i < batchPages.length; i++) {
      const pageResult = serializeSingleNodeForPrint(batchPages[i], meta.isFixedA4ZeroMarginDoc, false);
      if (!pageResult.usedFastPath) allFast = false;
      pageChunks.push(streamDedup ? streamDedup.processChunk(pageResult.html) : pageResult.html);
    }
    if (streamDedup) {
      const dedupRes = streamDedup.finalize(pageChunks);
      assets = dedupRes.assets;
      deduplicatedAssetCount = dedupRes.deduplicatedCount;
      savedBytes = dedupRes.savedBytes;
    }
    const wrapperOpen = `<div class="student-grade-card-batch${meta.isAdminGradeCard ? ' admin-grade-card-print-root' : ''}" dir="rtl" style="margin:0 auto;width:100%;padding:0;min-height:auto;height:auto;display:block;background:transparent;transform:none;box-shadow:none;border:none;">`;
    bodyHtml = `${wrapperOpen}${pageChunks.join('')}</div>`;
    usedFastPath = allFast;
  } else {
    const res = serializeSingleNodeForPrintNonBatchFallback(
      element,
      meta.isFixedA4ZeroMarginDoc,
      meta.isFullPageSheet,
      meta.isBatchCards,
      meta.printablePageHeightMm
    );
    bodyHtml = res.html;
    usedFastPath = res.usedFastPath;
    if (deduplicateImages) {
      const dedup = deduplicateInlineDataImages(bodyHtml);
      bodyHtml = dedup.html;
      assets = dedup.assets;
      deduplicatedAssetCount = dedup.deduplicatedCount;
      savedBytes = dedup.savedBytes;
    }
  }

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
${meta.headHtml}
<body class="print-${meta.orientation}">
  <div class="print-isolated-sheet">
    ${bodyHtml}
  </div>
</body>
</html>`;

  return {
    html,
    assets,
    stats: {
      domNodes,
      htmlBytes: html.length,
      deduplicatedAssetCount,
      savedBytes,
      batchPages: batchPageCount || 1,
      usedFastPath,
    },
  };
}

export function buildIsolatedReportPayload(
  element: HTMLElement,
  landscape: boolean,
  pageSize: PaperSize = 'A4',
  options: BuildIsolatedReportOptions = {}
): IsolatedReportPayload {
  if (typeof document === 'undefined') {
    return {
      html: '',
      assets: {},
      stats: { domNodes: 0, htmlBytes: 0, deduplicatedAssetCount: 0, savedBytes: 0, batchPages: 0, usedFastPath: false },
    };
  }

  const includeEmbeddedFonts = options.includeEmbeddedFonts !== false;
  const meta = buildReportHeadAndCss(element, landscape, pageSize, includeEmbeddedFonts);
  return assembleIsolatedReportPayload(element, meta, options);
}

function serializeSingleNodeForPrintNonBatchFallback(
  element: HTMLElement,
  isFixedA4ZeroMarginDoc: boolean,
  isFullPageSheet: boolean,
  isBatchCards: boolean,
  printablePageHeightMm: number
): { html: string; usedFastPath: boolean } {
  return serializeRootElementNonBatch(
    element,
    isFixedA4ZeroMarginDoc,
    isFullPageSheet,
    isBatchCards,
    printablePageHeightMm
  );
}

/**
 * Chunked async serialization for large batches: processes pages in small batches,
 * yields to the event loop between chunks so the UI remains responsive, reports progress,
 * and supports AbortSignal cancellation cleanly.
 */
export async function buildIsolatedReportPayloadAsync(
  element: HTMLElement,
  landscape: boolean,
  pageSize: PaperSize = 'A4',
  options: BuildIsolatedReportOptions & {
    batchSize?: number;
    signal?: AbortSignal;
    onProgress?: (progress: PrintProgress) => void;
  } = {}
): Promise<IsolatedReportPayload> {
  if (typeof document === 'undefined') {
    return buildIsolatedReportPayload(element, landscape, pageSize, options);
  }
  throwIfAborted(options.signal);

  const includeEmbeddedFonts = options.includeEmbeddedFonts !== false;
  const deduplicateImages = options.deduplicateImages !== false;
  const batchSize = Math.max(5, Math.min(100, options.batchSize ?? 25));

  const meta = buildReportHeadAndCss(element, landscape, pageSize, includeEmbeddedFonts);
  const batchPages = meta.isBatchCards ? getBatchPageNodes(element) : null;

  if (!batchPages || batchPages.length <= batchSize) {
    const payload = assembleIsolatedReportPayload(element, meta, options);
    options.onProgress?.({ completed: payload.stats.batchPages, total: payload.stats.batchPages, percent: 100, phase: 'serializing' });
    return payload;
  }

  const total = batchPages.length;
  const domNodes = typeof element.querySelectorAll === 'function' ? element.querySelectorAll('*').length : 0;
  const streamDedup = deduplicateImages ? createStreamingImageDeduplicator() : null;
  const pageChunks: string[] = [];
  let allFast = true;

  for (let start = 0; start < total; start += batchSize) {
    throwIfAborted(options.signal);
    const end = Math.min(total, start + batchSize);
    for (let i = start; i < end; i++) {
      const pageResult = serializeSingleNodeForPrint(batchPages[i], meta.isFixedA4ZeroMarginDoc, false);
      if (!pageResult.usedFastPath) allFast = false;
      pageChunks.push(streamDedup ? streamDedup.processChunk(pageResult.html) : pageResult.html);
    }
    options.onProgress?.({
      completed: end,
      total,
      percent: Math.round((end / total) * 100),
      phase: 'serializing',
    });
    if (end < total) {
      await yieldToEventLoop();
    }
  }

  throwIfAborted(options.signal);

  let assets: Record<string, string> = {};
  let deduplicatedAssetCount = 0;
  let savedBytes = 0;
  if (streamDedup) {
    const dedupRes = streamDedup.finalize(pageChunks);
    assets = dedupRes.assets;
    deduplicatedAssetCount = dedupRes.deduplicatedCount;
    savedBytes = dedupRes.savedBytes;
  }
  const wrapperOpen = `<div class="student-grade-card-batch${meta.isAdminGradeCard ? ' admin-grade-card-print-root' : ''}" dir="rtl" style="margin:0 auto;width:100%;padding:0;min-height:auto;height:auto;display:block;background:transparent;transform:none;box-shadow:none;border:none;">`;
  const bodyHtml = `${wrapperOpen}${pageChunks.join('')}</div>`;

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
${meta.headHtml}
<body class="print-${meta.orientation}">
  <div class="print-isolated-sheet">
    ${bodyHtml}
  </div>
</body>
</html>`;

  return {
    html,
    assets,
    stats: {
      domNodes,
      htmlBytes: html.length,
      deduplicatedAssetCount,
      savedBytes,
      batchPages: total,
      usedFastPath: allFast,
    },
  };
}

/**
 * Serializes an isolated HTMLElement into a standalone, full-fledged HTML document
 * containing all inlined stylesheets, offline Arabic typography fallbacks, exact print CSS,
 * and base64-resolved image assets.
 */
export function buildIsolatedReportHtml(
  element: HTMLElement,
  landscape: boolean,
  pageSize: PaperSize = 'A4',
  options?: BuildIsolatedReportOptions
): string {
  // Standalone HTML output always keeps inline images self-contained unless caller explicitly opts in
  const payload = buildIsolatedReportPayload(element, landscape, pageSize, {
    includeEmbeddedFonts: options?.includeEmbeddedFonts ?? true,
    deduplicateImages: options?.deduplicateImages ?? false,
  });
  return payload.html;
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
    let cleanupTimer: ReturnType<typeof setTimeout> | null = null;
    let safetyTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (cleanupTimer) {
        clearTimeout(cleanupTimer);
        cleanupTimer = null;
      }
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      if (iframe && document.body.contains(iframe)) {
        try {
          if (iframe.contentWindow) {
            iframe.contentWindow.removeEventListener('afterprint', cleanup);
          }
        } catch {
          // ignore cross-origin/detached errors
        }
        document.body.removeChild(iframe);
        iframe = null;
      }
    };

    const finish = (result: { success: boolean; error?: string }) => {
      if (hasResolved) return;
      hasResolved = true;
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      resolve(result);
      // Clean up immediately on failure; otherwise remove on afterprint or fallback delay
      if (!result.success) {
        cleanup();
      } else {
        cleanupTimer = setTimeout(cleanup, 1200);
      }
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

      iframe.contentWindow.addEventListener('afterprint', cleanup, { once: true });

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
      safetyTimer = setTimeout(() => {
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
): Promise<{ success: boolean; canceled?: boolean; error?: string }> {
  if (activePrintJobInProgress) {
    return { success: false, error: 'توجد عملية طباعة أو تصدير قيد التنفيذ حالياً. يرجى الانتظار حتى اكتمالها.' };
  }
  activePrintJobInProgress = true;

  try {
    throwIfAborted(options.signal);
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
    const desktopMode = isElectron();

    options.onProgress?.({ completed: 0, total: 1, percent: 5, phase: 'preparing' });
    await waitForFontsAndImages(options.element);
    throwIfAborted(options.signal);

    if (!isFixedA4Portrait) {
      applyPrintPageOrientation(landscape, pageSize);
    }

    const payload = options.element
      ? await buildIsolatedReportPayloadAsync(options.element, landscape, pageSize, {
          includeEmbeddedFonts: !desktopMode,
          deduplicateImages: desktopMode,
          signal: options.signal,
          onProgress: options.onProgress,
        })
      : undefined;
    throwIfAborted(options.signal);

    if (desktopMode) {
      const hasCustomCardMargins = hasCustomStudentCardMargins(options.element);
      options.onProgress?.({ completed: 1, total: 1, percent: 95, phase: 'exporting' });
      return await window.electronAPI!.print.printDocument({
        silent: options.silent || false,
        deviceName: options.deviceName || '',
        landscape,
        printBackground: true,
        pageSize,
        copies: options.copies || 1,
        margins: {
          marginType: hasCustomCardMargins || isFixedA4Portrait || isExamSlips || isSeatingMap ? 'none' : 'printableArea',
        },
        html: payload?.html,
        assets: payload?.assets,
      });
    }

    if (payload?.html) {
      return await printViaHiddenIframe(payload.html);
    }

    window.focus();
    window.print();
    return { success: true };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { success: false, canceled: true, error: 'تم إلغاء عملية الطباعة.' };
    }
    console.error('executePrint failed:', err);
    return { success: false, error: err?.message || 'فشلت عملية الطباعة' };
  } finally {
    activePrintJobInProgress = false;
  }
}

/**
 * Unified PDF generation and saving pipeline:
 * In Electron, generates a crisp PDF with exact backgrounds and prompts native save dialog.
 * Supports chunked batch serialization, deduplicated image assets, AbortSignal cancellation,
 * and prevents concurrent conflicting exports.
 */
export async function exportToPdf(
  options: PdfExportOptions
): Promise<{ success: boolean; filePath?: string; canceled?: boolean; error?: string }> {
  if (activePrintJobInProgress) {
    return { success: false, error: 'توجد عملية طباعة أو تصدير قيد التنفيذ حالياً. يرجى الانتظار حتى اكتمالها.' };
  }
  activePrintJobInProgress = true;

  try {
    throwIfAborted(options.signal);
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
    const desktopMode = isElectron();

    options.onProgress?.({ completed: 0, total: 1, percent: 5, phase: 'preparing' });
    await waitForFontsAndImages(options.element);
    throwIfAborted(options.signal);

    if (!isFixedA4Portrait) {
      applyPrintPageOrientation(landscape, pageSize);
    }

    const payload = options.element
      ? await buildIsolatedReportPayloadAsync(options.element, landscape, pageSize, {
          includeEmbeddedFonts: !desktopMode,
          deduplicateImages: desktopMode,
          batchSize: options.batchSize,
          signal: options.signal,
          onProgress: options.onProgress,
        })
      : undefined;
    throwIfAborted(options.signal);

    if (desktopMode) {
      const isAdminGradeCard = Boolean(
        options.element &&
          (options.element.classList?.contains?.('admin-grade-card-print-root') ||
            options.element.querySelector?.('.admin-grade-card-print-root'))
      );
      const hasCustomCardMargins = hasCustomStudentCardMargins(options.element);
      const safeTitle = options.title.replace(/[\\/:*?"<>|]/g, '_').trim();
      options.onProgress?.({ completed: 1, total: 1, percent: 95, phase: 'exporting' });
      return await window.electronAPI!.print.savePdf({
        title: safeTitle,
        landscape,
        printBackground: true,
        pageSize,
        ...(isAdminGradeCard || isFixedA4Portrait || isExamSlips || isSeatingMap || hasCustomCardMargins
          ? { margins: { top: 0, bottom: 0, left: 0, right: 0 } }
          : {}),
        html: payload?.html,
        assets: payload?.assets,
      });
    }

    if (payload?.html) {
      const iframeRes = await printViaHiddenIframe(payload.html);
      if (!iframeRes.success) {
        return { success: false, error: iframeRes.error || 'تعذر تشغيل نافذة الطباعة لتصدير PDF' };
      }
      return {
        success: true,
        error: 'يرجى اختيار «حفظ كملف PDF» أو «Save as PDF» من وجهة الطباعة في المتصفح.',
      };
    }

    window.focus();
    window.print();
    return {
      success: true,
      error: 'يرجى اختيار «حفظ كملف PDF» أو «Save as PDF» من وجهة الطباعة في المتصفح.',
    };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { success: false, canceled: true, error: 'تم إلغاء تصدير ملف PDF.' };
    }
    console.error('exportToPdf failed:', err);
    return { success: false, error: err?.message || 'فشل تصدير ملف PDF' };
  } finally {
    activePrintJobInProgress = false;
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
  if (activePrintJobInProgress) {
    return { success: false, error: 'توجد عملية طباعة أو تصدير قيد التنفيذ حالياً. يرجى الانتظار حتى اكتمالها.' };
  }
  activePrintJobInProgress = true;
  try {
    throwIfAborted(options.signal);
    await waitForFontsAndImages(options.element);
    throwIfAborted(options.signal);
    if (!isElectron()) {
      return { success: false, error: 'تصدير الصور متاح حالياً في نسخة Electron المكتبية.' };
    }
    const payload = await buildIsolatedReportPayloadAsync(options.element, false, options.pageSize || 'A4', {
      includeEmbeddedFonts: false,
      deduplicateImages: true,
      batchSize: options.batchSize,
      signal: options.signal,
      onProgress: options.onProgress,
    });
    const safeTitle = options.title.replace(/[\\/:*?"<>|]/g, '_').trim();
    return await window.electronAPI!.print.saveImages({
      title: safeTitle,
      landscape: false,
      pageSize: options.pageSize || 'A4',
      html: payload.html,
      assets: payload.assets,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { success: false, canceled: true, error: 'تم إلغاء تصدير الصور.' };
    }
    console.error('Electron image export failed:', err);
    return { success: false, error: err?.message || 'فشل تصدير صفحات المعاينة كصور.' };
  } finally {
    activePrintJobInProgress = false;
  }
}
