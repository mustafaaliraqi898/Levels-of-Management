/**
 * Discovers fonts genuinely installed or available in the current runtime environment
 * (Electron OS font API -> Chromium Local Font Access API -> document.fonts -> Canvas probe).
 */

export interface DeviceFontsResult {
  fonts: string[];
  source: 'electron-os' | 'local-font-access' | 'browser-probe' | 'webfonts';
}

const BROWSER_PROBE_CANDIDATES = [
  // Common Arabic / Middle Eastern & Windows/Office fonts
  'Traditional Arabic',
  'Simplified Arabic',
  'Arabic Typesetting',
  'Sakkal Majalla',
  'Aldhabi',
  'Andalus',
  'DecoType Naskh',
  'DecoType Thuluth',
  'Diwani Letter',
  'Diwani Bent',
  'Monotype Koufi',
  'AdvertisingBold',
  'Zahra Arabic Bold',
  'Zahra Arabic',
  'GE SS Two',
  'GE Dinar One',
  'Dubai',
  'Sultan normal',
  'Aref Ruqaa',
  'Reem Kufi',
  'Noto Sans Arabic',
  'Noto Naskh Arabic',
  'Noto Kufi Arabic',
  'IBM Plex Sans Arabic',
  'Readex Pro',
  'Rubik',
  'Scheherazade New',
  'Harmattan',
  'Lateef',
  // Standard Windows / macOS / Linux system fonts
  'Arial',
  'Times New Roman',
  'Tahoma',
  'Segoe UI',
  'Calibri',
  'Cambria',
  'Courier New',
  'Verdana',
  'Georgia',
  'Trebuchet MS',
  'Impact',
  'Comic Sans MS',
  'Helvetica',
  'Helvetica Neue',
  'Geeza Pro',
  'Damascus',
  'Baghdad',
  'Al Bayan',
  'Liberation Sans',
  'Liberation Serif',
  'DejaVu Sans',
  'DejaVu Serif',
  'Ubuntu',
  'Roboto',
  'Open Sans',
  'Montserrat',
  'Lato',
];

export const BUNDLED_APP_FONTS = ['Zahra Arabic', 'Zahra Arabic Bold'] as const;

let cachedResult: DeviceFontsResult | null = null;

function normalizeAndSortFonts(names: Iterable<string>): string[] {
  const map = new Map<string, string>();
  for (const raw of names) {
    const clean = String(raw || '').trim().replace(/^["']|["']$/g, '');
    if (!clean || clean.startsWith('@') || clean.startsWith('.')) continue;
    const key = clean.toLowerCase();
    if (!map.has(key)) {
      map.set(key, clean);
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    a.localeCompare(b, 'ar', { sensitivity: 'base' })
  );
}

function getLoadedDocumentFonts(): string[] {
  if (typeof document === 'undefined' || !document.fonts) return [];
  const loaded: string[] = [];
  try {
    document.fonts.forEach((face) => {
      if (face.status === 'loaded' && face.family) {
        loaded.push(face.family);
      }
    });
  } catch {
    // ignore
  }
  return loaded;
}

/**
 * Probes which candidate system fonts are actually installed in a pure browser environment
 * by measuring glyph advance width differences against generic serif/sans-serif/monospace baselines.
 */
function probeInstalledFontsViaCanvas(candidates: string[]): string[] {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return [];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];

  const testString = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي 0123456789 ABCxyz';
  const baseFamilies = ['monospace', 'sans-serif', 'serif'] as const;
  const baseWidths: Record<string, number> = {};

  for (const base of baseFamilies) {
    ctx.font = `48px ${base}`;
    baseWidths[base] = ctx.measureText(testString).width;
  }

  const detected: string[] = [];
  for (const family of candidates) {
    const quoted = `"${family.replace(/"/g, '\\"')}"`;
    let matched = false;
    for (const base of baseFamilies) {
      ctx.font = `48px ${quoted}, ${base}`;
      const width = ctx.measureText(testString).width;
      if (Math.abs(width - baseWidths[base]) > 0.1) {
        matched = true;
        break;
      }
    }
    if (matched) {
      detected.push(family);
    }
  }

  return detected;
}

export async function getAvailableDeviceFonts(
  forceRefresh: boolean = false
): Promise<DeviceFontsResult> {
  if (cachedResult && !forceRefresh) {
    return cachedResult;
  }

  const collected = new Set<string>(BUNDLED_APP_FONTS);
  let source: DeviceFontsResult['source'] = 'webfonts';

  // 1. Eagerly load bundled @font-face fonts and wait briefly for document.fonts readiness
  if (typeof document !== 'undefined' && document.fonts) {
    try {
      const preloadPromises: Promise<unknown>[] = [
        document.fonts.load('400 12px "Zahra Arabic"').catch(() => {}),
        document.fonts.load('700 12px "Zahra Arabic"').catch(() => {}),
        document.fonts.load('400 12px "Zahra Arabic Bold"').catch(() => {}),
      ];
      if (document.fonts.ready) {
        preloadPromises.push(document.fonts.ready);
      }
      await Promise.race([
        Promise.all(preloadPromises),
        new Promise((resolve) => setTimeout(resolve, 700)),
      ]);
    } catch {
      // ignore
    }
  }
  for (const f of getLoadedDocumentFonts()) {
    collected.add(f);
  }

  // 2. Electron Main Process OS font enumeration (primary in desktop mode)
  if (typeof window !== 'undefined' && window.electronAPI?.system?.getInstalledFonts) {
    try {
      const res = await window.electronAPI.system.getInstalledFonts(forceRefresh);
      if (res?.success && Array.isArray(res.fonts) && res.fonts.length > 0) {
        for (const f of res.fonts) collected.add(f);
        source = 'electron-os';
      }
    } catch {
      // fallback below
    }
  }

  // 3. Chromium Local Font Access API (if available in browser / Electron permission granted)
  if (source !== 'electron-os' && typeof window !== 'undefined' && typeof (window as any).queryLocalFonts === 'function') {
    try {
      const localFonts = await (window as any).queryLocalFonts();
      if (Array.isArray(localFonts) && localFonts.length > 0) {
        for (const fontData of localFonts) {
          if (fontData?.family) collected.add(fontData.family);
        }
        source = 'local-font-access';
      }
    } catch {
      // Permission denied or blocked in iframe; silently continue to canvas probe
    }
  }

  // 4. Browser canvas font probing fallback (checks genuinely installed fonts only)
  if (source !== 'electron-os' && source !== 'local-font-access') {
    const probed = probeInstalledFontsViaCanvas(BROWSER_PROBE_CANDIDATES);
    if (probed.length > 0) {
      for (const f of probed) collected.add(f);
      source = 'browser-probe';
    }
  }

  const sorted = normalizeAndSortFonts(collected);
  cachedResult = { fonts: sorted, source };
  return cachedResult;
}

/**
 * Formats a CSS font-family stack cleanly while quoting user-selected font names
 * so multi-word OS fonts (e.g. "Simplified Arabic", "Segoe UI") render identically
 * in Canvas, Preview, Print, and Electron PDF export.
 */
export function buildElementFontFamilyCss(fontFamily?: string): string {
  const clean = String(fontFamily || '').trim().replace(/^["']|["']$/g, '');
  const fallback = "'Cairo', 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif";
  if (!clean) {
    return fallback;
  }
  const escaped = clean.replace(/"/g, '\\"');
  return `"${escaped}", ${fallback}`;
}
