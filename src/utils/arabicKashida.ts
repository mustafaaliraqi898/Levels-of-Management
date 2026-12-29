/**
 * Display-only Arabic Kashida (Tatweel U+0640) justification engine for narrow
 * single-line RTL table cells (specifically the Subject column of Admin Grade Card).
 *
 * Design guarantees:
 * - Never mutates source strings or database records.
 * - Never inserts Tatweel after non-joining Arabic letters or inside Lam-Alef ligatures.
 * - Never inserts Tatweel between a letter and its combining diacritics (tashkeel).
 * - Never stretches medium/long names that already occupy >= 78% of cell width.
 * - Never wraps onto a second line or truncates with ellipsis (...).
 * - Uses Canvas measureText (with a safe deterministic fallback in non-DOM runtimes)
 *   to match exact font family, size, and weight.
 * - Returns segmented output so callers can wrap inserted Tatweel glyphs in
 *   non-selectable `aria-hidden` <span> nodes, keeping copy/paste & screen-readers clean.
 */

export const TATWEEL_CHAR = '\u0640';

/** Right-joining only Arabic letters (NEVER connect forward to the next letter). */
const NON_CONNECTING_FORWARD = new Set([
  '\u0621', // ء
  '\u0622', // آ
  '\u0623', // أ
  '\u0624', // ؤ
  '\u0625', // إ
  '\u0627', // ا
  '\u0629', // ة
  '\u062F', // د
  '\u0630', // ذ
  '\u0631', // ر
  '\u0632', // ز
  '\u0648', // و
  '\u0649', // ى
  '\u0671', // ٱ
  '\u0688', // ڈ
  '\u0691', // ڑ
  '\u0698', // ژ
  '\u06BA', // ں
  '\u06C0', // ۀ
  '\u06C3', // ۃ
  '\u06D2', // ے
]);

/** Alef variants that form mandatory Lam-Alef ligatures (لا، لأ، لإ، لآ، لٱ). */
const ALEF_LIGATURE_FOLLOWERS = new Set([
  '\u0622', // آ
  '\u0623', // أ
  '\u0625', // إ
  '\u0627', // ا
  '\u0671', // ٱ
]);

/** Dual-joining Arabic letters eligible to emit a Tatweel before a following Arabic letter. */
const DUAL_JOINING_LETTERS = new Set([
  '\u0626', // ئ
  '\u0628', // ب
  '\u062A', // ت
  '\u062B', // ث
  '\u062C', // ج
  '\u062D', // ح
  '\u062E', // خ
  '\u0633', // س
  '\u0634', // ش
  '\u0635', // ص
  '\u0636', // ض
  '\u0637', // ط
  '\u0638', // ظ
  '\u0639', // ع
  '\u063A', // غ
  '\u0641', // ف
  '\u0642', // ق
  '\u0643', // ك
  '\u0644', // ل
  '\u0645', // م
  '\u0646', // ن
  '\u0647', // ه
  '\u064A', // ي
  '\u067E', // پ
  '\u0686', // چ
  '\u06A9', // ک
  '\u06AF', // گ
  '\u06CC', // ی
]);

/** Combining Arabic diacritics / marks that must remain attached to their base letter. */
const ARABIC_MARK_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/;

/**
 * Typographic elongation priority (higher = preferred connection point in Arabic Naskh/formal style).
 * Based on classic Arabic Kashida aesthetics:
 *   4: Seen/Sheen/Sad/Dad/Tah/Zah/Baa/Taa/Thaa/Noon/Yaa connections (most natural & flat baseline)
 *   3: Kaf/Meem/Faa/Qaf/Ain/Ghain/Haa/Jheem/Khaa/Heh connections
 *   2: Lam connections (never Lam-Alef)
 */
const HIGH_PRIORITY_KASHIDA = new Set([
  '\u0633', // س
  '\u0634', // ش
  '\u0635', // ص
  '\u0636', // ض
  '\u0637', // ط
  '\u0638', // ظ
  '\u0628', // ب
  '\u062A', // ت
  '\u062B', // ث
  '\u0646', // ن
  '\u064A', // ي
  '\u06CC', // ی
]);

const MID_PRIORITY_KASHIDA = new Set([
  '\u0643', // ك
  '\u06A9', // ک
  '\u0645', // م
  '\u0641', // ف
  '\u0642', // ق
  '\u0639', // ع
  '\u063A', // غ
  '\u062C', // ج
  '\u062D', // ح
  '\u062E', // خ
  '\u0647', // ه
  '\u0626', // ئ
  '\u067E', // پ
  '\u0686', // چ
  '\u06AF', // گ
]);

export interface ArabicGraphemeCluster {
  base: string;
  marks: string;
  raw: string;
}

export interface KashidaSlot {
  /** Index in the grapheme cluster array AFTER which Tatweel may be inserted. */
  afterClusterIndex: number;
  /** Typographic priority (higher = preferred). */
  priority: number;
  /** Distance bias toward middle/end of word for balanced visual appearance. */
  orderScore: number;
  /** Count of Tatweel characters placed at this slot. */
  count: number;
}

export interface KashidaSegment {
  text: string;
  isTatweel: boolean;
}

export interface KashidaFormatOptions {
  /** Available inner cell width in CSS pixels (96dpi). */
  maxWidthPx: number;
  /** Effective CSS font-family stack matching the rendered table cell. */
  fontFamilyCss: string;
  /** Desired font size in pt. */
  fontSizePt: number;
  /** Numeric font weight (default 800 for Admin Card subject cells). */
  fontWeight?: number;
  /** Minimum fill ratio before skipping Kashida (default 0.78). */
  skipThresholdRatio?: number;
  /** Desired horizontal fill ratio when stretching short names (default 0.88). */
  targetFillRatio?: number;
  /** Maximum tatweel glyphs inserted into any single slot (default 4). */
  maxPerSlot?: number;
  /** Optional custom measurement function (used in tests or SSR). */
  measureWidthPx?: (text: string, fontSizePt: number) => number;
}

export interface KashidaFormatResult {
  /** Original unmodified text from the database. */
  originalText: string;
  /** Rendered display string including any smart Kashida glyphs. */
  displayText: string;
  /** Display segments separating original letters from copy-excluded Tatweel spans. */
  segments: KashidaSegment[];
  /** Whether any Kashida extension was applied. */
  appliedKashida: boolean;
  /** Total count of Tatweel characters inserted for display. */
  tatweelCount: number;
  /** Final font size in pt (unchanged unless ultra-long name would overflow one line). */
  effectiveFontSizePt: number;
  /** Measured width of original text in px. */
  naturalWidthPx: number;
  /** Estimated width of displayed text in px. */
  displayWidthPx: number;
  /** Whether font size was gently scaled down to keep an ultra-long name on one line. */
  scaledDownToFit: boolean;
}

/** Converts millimeters to CSS pixels at 96 DPI. */
export function mmToPx(mm: number): number {
  return (mm * 96) / 25.4;
}

/** Splits text into base-character + following-combining-marks clusters. */
export function splitArabicGraphemes(text: string): ArabicGraphemeCluster[] {
  const clusters: ArabicGraphemeCluster[] = [];
  for (const ch of Array.from(text)) {
    if (ARABIC_MARK_RE.test(ch) && clusters.length > 0) {
      const prev = clusters[clusters.length - 1];
      prev.marks += ch;
      prev.raw += ch;
    } else {
      clusters.push({ base: ch, marks: '', raw: ch });
    }
  }
  return clusters;
}

function isArabicConnectableFollower(ch: string): boolean {
  if (!ch || ch === TATWEEL_CHAR) return false;
  if (ch === '\u0621') return false; // isolated hamza ء never connects
  return DUAL_JOINING_LETTERS.has(ch) || NON_CONNECTING_FORWARD.has(ch);
}

/**
 * Discovers all typographically valid Arabic Kashida insertion slots inside `clusters`,
 * honoring joining rules, Lam-Alef ligature protection, and existing Tatweel characters.
 */
export function findValidKashidaSlots(clusters: ArabicGraphemeCluster[]): KashidaSlot[] {
  const slots: KashidaSlot[] = [];

  for (let i = 0; i < clusters.length - 1; i += 1) {
    const cur = clusters[i].base;
    const next = clusters[i + 1].base;

    // Must be a dual-joining Arabic letter (excludes non-connecting, spaces, digits, Latin, existing tatweel)
    if (!DUAL_JOINING_LETTERS.has(cur)) continue;

    // Following character must accept a right-side connection
    if (!isArabicConnectableFollower(next)) continue;

    // Never break Lam-Alef ligatures (لا، لأ، لإ، لآ، لٱ)
    if (cur === '\u0644' && ALEF_LIGATURE_FOLLOWERS.has(next)) continue;

    // Never double-wrap around an existing tatweel
    if (next === TATWEEL_CHAR || (i > 0 && clusters[i - 1].base === TATWEEL_CHAR)) continue;

    let priority = 2;
    if (HIGH_PRIORITY_KASHIDA.has(cur)) {
      priority = 4;
    } else if (MID_PRIORITY_KASHIDA.has(cur)) {
      priority = 3;
    }

    // Prefer medial/later slots within a word (classic Arabic justification favors end-of-word flow)
    const orderScore = i;
    slots.push({ afterClusterIndex: i, priority, orderScore, count: 0 });
  }

  // Sort by highest priority first, then later positions first (authentic Arabic justification feel)
  slots.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return b.orderScore - a.orderScore;
  });

  return slots;
}

let cachedCanvasCtx: CanvasRenderingContext2D | null | undefined;
function getMeasureContext(): CanvasRenderingContext2D | null {
  if (cachedCanvasCtx !== undefined) return cachedCanvasCtx;
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    cachedCanvasCtx = null;
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    cachedCanvasCtx = canvas.getContext('2d');
  } catch {
    cachedCanvasCtx = null;
  }
  return cachedCanvasCtx;
}

/**
 * Deterministic fallback width estimator for non-DOM environments (Node tests / SSR)
 * tuned against real Times New Roman 12pt Arabic measurements in Chromium.
 */
function estimateTextWidthFallbackPx(text: string, fontSizePt: number): number {
  const pxScale = (fontSizePt * 96) / 72 / 16; // 1.0 at 12pt (16px)
  let width = 0;
  for (const ch of Array.from(text)) {
    if (ARABIC_MARK_RE.test(ch)) continue;
    if (ch === TATWEEL_CHAR) width += 5.0;
    else if (ch === ' ') width += 3.8;
    else if (ch === '\u0627' || ch === '\u0623' || ch === '\u0625' || ch === '\u0622') width += 4.4;
    else if (ch === '\u0644') width += 4.8;
    else if (ch === '\u0633' || ch === '\u0634' || ch === '\u0635' || ch === '\u0636') width += 10.2;
    else if (ch === '\u0648' || ch === '\u0631' || ch === '\u0632' || ch === '\u062F' || ch === '\u0630') width += 6.0;
    else if (ch === '\u0629' || ch === '\u0647') width += 6.4;
    else width += 7.6;
  }
  return width * pxScale;
}

function createMeasurer(
  fontFamilyCss: string,
  fontWeight: number,
  custom?: (text: string, fontSizePt: number) => number
): (text: string, fontSizePt: number) => number {
  if (custom) return custom;
  const ctx = getMeasureContext();
  if (!ctx) return estimateTextWidthFallbackPx;
  return (text: string, fontSizePt: number) => {
    try {
      ctx.font = `${fontWeight} ${fontSizePt}pt ${fontFamilyCss}`;
      const measured = ctx.measureText(text).width;
      if (Number.isFinite(measured) && measured > 0) return measured;
    } catch {
      // fallback below
    }
    return estimateTextWidthFallbackPx(text, fontSizePt);
  };
}

function buildResultFromCounts(
  originalText: string,
  clusters: ArabicGraphemeCluster[],
  slotCounts: Map<number, number>
): { displayText: string; segments: KashidaSegment[]; tatweelCount: number } {
  const segments: KashidaSegment[] = [];
  let plainBuffer = '';
  let displayText = '';
  let tatweelCount = 0;

  for (let i = 0; i < clusters.length; i += 1) {
    const raw = clusters[i].raw;
    plainBuffer += raw;
    displayText += raw;

    const count = slotCounts.get(i) || 0;
    if (count > 0) {
      if (plainBuffer.length > 0) {
        segments.push({ text: plainBuffer, isTatweel: false });
        plainBuffer = '';
      }
      const tat = TATWEEL_CHAR.repeat(count);
      segments.push({ text: tat, isTatweel: true });
      displayText += tat;
      tatweelCount += count;
    }
  }

  if (plainBuffer.length > 0) {
    segments.push({ text: plainBuffer, isTatweel: false });
  }

  return { displayText, segments, tatweelCount };
}

/**
 * Computes display-only smart Arabic Kashida formatting for a single-line subject cell.
 * - Short names stretch smoothly with authentic Arabic Tatweel toward `targetFillRatio`.
 * - Medium/long names (>= `skipThresholdRatio`) keep their natural shape untouched.
 * - Ultra-long names (> `maxWidthPx`) gently reduce font size (min 5.5pt) to stay on
 *   exactly one line without ellipsis or clipping.
 */
export function formatSubjectWithKashida(
  rawText: string,
  options: KashidaFormatOptions
): KashidaFormatResult {
  const originalText = String(rawText ?? '');
  const trimmed = originalText.trim();
  const baseFontSizePt = Math.max(5.5, options.fontSizePt || 10);
  const fontWeight = options.fontWeight ?? 800;
  const maxWidthPx = Math.max(12, options.maxWidthPx || 0);
  const skipThresholdRatio = options.skipThresholdRatio ?? 0.78;
  const targetFillRatio = options.targetFillRatio ?? 0.88;
  const maxPerSlot = Math.max(1, Math.min(6, options.maxPerSlot ?? 4));
  const measure = createMeasurer(options.fontFamilyCss, fontWeight, options.measureWidthPx);

  if (!trimmed) {
    return {
      originalText,
      displayText: originalText,
      segments: originalText ? [{ text: originalText, isTatweel: false }] : [],
      appliedKashida: false,
      tatweelCount: 0,
      effectiveFontSizePt: baseFontSizePt,
      naturalWidthPx: 0,
      displayWidthPx: 0,
      scaledDownToFit: false,
    };
  }

  const naturalWidthPx = measure(trimmed, baseFontSizePt);

  // Case 1: Ultra-long name that would overflow single-line cell width.
  // Never add Kashida and never clip with ellipsis — gently shrink font size to fit 1 line.
  if (naturalWidthPx > maxWidthPx * 0.96) {
    const ratio = (maxWidthPx * 0.95) / naturalWidthPx;
    const fittedPt = Math.max(5.5, Math.floor(baseFontSizePt * ratio * 10) / 10);
    const fittedWidth = measure(trimmed, fittedPt);
    return {
      originalText,
      displayText: trimmed,
      segments: [{ text: trimmed, isTatweel: false }],
      appliedKashida: false,
      tatweelCount: 0,
      effectiveFontSizePt: fittedPt,
      naturalWidthPx,
      displayWidthPx: fittedWidth,
      scaledDownToFit: fittedPt < baseFontSizePt,
    };
  }

  // Case 2: Name already fills enough of the cell width (>= 78%) — keep natural shape untouched.
  if (naturalWidthPx >= maxWidthPx * skipThresholdRatio) {
    return {
      originalText,
      displayText: trimmed,
      segments: [{ text: trimmed, isTatweel: false }],
      appliedKashida: false,
      tatweelCount: 0,
      effectiveFontSizePt: baseFontSizePt,
      naturalWidthPx,
      displayWidthPx: naturalWidthPx,
      scaledDownToFit: false,
    };
  }

  // Case 3: Short subject name — find authentic Arabic Tatweel insertion slots.
  const clusters = splitArabicGraphemes(trimmed);
  const slots = findValidKashidaSlots(clusters);
  if (slots.length === 0) {
    return {
      originalText,
      displayText: trimmed,
      segments: [{ text: trimmed, isTatweel: false }],
      appliedKashida: false,
      tatweelCount: 0,
      effectiveFontSizePt: baseFontSizePt,
      naturalWidthPx,
      displayWidthPx: naturalWidthPx,
      scaledDownToFit: false,
    };
  }

  const targetWidthPx = maxWidthPx * targetFillRatio;
  const maxWidthAllowedPx = maxWidthPx * 0.94;
  // Cap total extension gracefully so very short 2-3 letter names stay elegant and legible
  const maxAllowedGrowthPx = Math.max(12, Math.min(targetWidthPx - naturalWidthPx, naturalWidthPx * 0.95));
  const desiredWidthPx = Math.min(maxWidthAllowedPx, naturalWidthPx + maxAllowedGrowthPx);

  const slotCounts = new Map<number, number>();
  let currentWidthPx = naturalWidthPx;
  let totalAdded = 0;

  // Measure single tatweel step accurately in the active font
  const probeText = buildResultFromCounts(
    trimmed,
    clusters,
    new Map([[slots[0].afterClusterIndex, 1]])
  ).displayText;
  const tatweelStepPx = Math.max(1.5, measure(probeText, baseFontSizePt) - naturalWidthPx);

  // Round-robin distribution across prioritized valid slots
  const maxTotalTatweels = slots.length * maxPerSlot;
  while (totalAdded < maxTotalTatweels && currentWidthPx + tatweelStepPx <= desiredWidthPx + 0.5) {
    let addedInPass = false;
    for (const slot of slots) {
      if (slot.count >= maxPerSlot) continue;
      if (currentWidthPx + tatweelStepPx > desiredWidthPx + 0.5) break;

      slot.count += 1;
      slotCounts.set(slot.afterClusterIndex, slot.count);
      totalAdded += 1;

      const candidate = buildResultFromCounts(trimmed, clusters, slotCounts).displayText;
      const measuredCandidate = measure(candidate, baseFontSizePt);
      if (measuredCandidate > maxWidthAllowedPx) {
        // Revert last tatweel to guarantee zero overflow
        slot.count -= 1;
        if (slot.count === 0) slotCounts.delete(slot.afterClusterIndex);
        else slotCounts.set(slot.afterClusterIndex, slot.count);
        totalAdded -= 1;
        addedInPass = false;
        break;
      }

      currentWidthPx = measuredCandidate;
      addedInPass = true;
    }
    if (!addedInPass) break;
  }

  if (totalAdded === 0) {
    return {
      originalText,
      displayText: trimmed,
      segments: [{ text: trimmed, isTatweel: false }],
      appliedKashida: false,
      tatweelCount: 0,
      effectiveFontSizePt: baseFontSizePt,
      naturalWidthPx,
      displayWidthPx: naturalWidthPx,
      scaledDownToFit: false,
    };
  }

  const built = buildResultFromCounts(trimmed, clusters, slotCounts);
  return {
    originalText,
    displayText: built.displayText,
    segments: built.segments,
    appliedKashida: true,
    tatweelCount: built.tatweelCount,
    effectiveFontSizePt: baseFontSizePt,
    naturalWidthPx,
    displayWidthPx: currentWidthPx,
    scaledDownToFit: false,
  };
}
