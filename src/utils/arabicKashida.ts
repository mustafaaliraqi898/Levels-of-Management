/**
 * Display-only Arabic Kashida (Tatweel U+0640) dynamic fit engine for the
 * Subject column of Admin Grade Card.
 *
 * Dynamic rules (measured against the original text BEFORE inserting any Tatweel):
 * - If original width < available inner cell width:
 *     Insert Tatweel (U+0640) gradually in valid Arabic joining slots until
 *     the text approaches the available inner width without exceeding cell bounds.
 * - If original width >= available inner cell width:
 *     Insert ZERO Tatweel and signal `shouldWrap: true` so the cell wraps naturally
 *     onto two or more lines.
 *
 * Guarantees:
 * - Never mutates source strings or database records.
 * - Never changes font size, family, weight, or color.
 * - Never uses letter-spacing, font shrinking, clipping, or ellipsis (...).
 * - Never inserts Tatweel after non-joining Arabic letters or inside Lam-Alef ligatures.
 * - Never inserts Tatweel between a letter and its combining diacritics (tashkeel).
 * - Outputs a single unbroken Unicode string so HarfBuzz / DirectWrite / SkPDF
 *   shape the entire Arabic word as one continuous cursive run.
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
  /** Available inner cell width in CSS pixels (96dpi), AFTER subtracting cell padding/borders. */
  maxWidthPx: number;
  /** Effective CSS font-family stack matching the rendered table cell. */
  fontFamilyCss: string;
  /** Desired font size in pt (never modified). */
  fontSizePt: number;
  /** Numeric font weight (default 800 for Admin Card subject cells). */
  fontWeight?: number;
  /** Skip Kashida if original text already fills >= this ratio (default 1.0 = stretch any shorter text). */
  skipThresholdRatio?: number;
  /** Desired horizontal fill ratio when stretching shorter names (default 0.96). */
  targetFillRatio?: number;
  /** Hard ceiling ratio strictly inside cell borders (default 0.99). */
  maxFillRatio?: number;
  /** Maximum tatweel glyphs inserted into any single slot (default 16). */
  maxPerSlot?: number;
  /** Optional custom measurement function (used in tests or SSR). */
  measureWidthPx?: (text: string, fontSizePt: number) => number;
}

export interface KashidaFormatResult {
  /** Original unmodified text from the database. */
  originalText: string;
  /** Rendered display string including any smart Kashida glyphs. */
  displayText: string;
  /** Display segments separating original letters from inserted Tatweels. */
  segments: KashidaSegment[];
  /** Whether any Kashida extension was applied. */
  appliedKashida: boolean;
  /** Whether the original text exceeded the available cell width and should wrap naturally without Kashida. */
  shouldWrap: boolean;
  /** Total count of Tatweel characters inserted for display. */
  tatweelCount: number;
  /** Final font size in pt (ALWAYS identical to configured input font size). */
  effectiveFontSizePt: number;
  /** Measured width of original text in px. */
  naturalWidthPx: number;
  /** Measured/estimated width of displayed text in px. */
  displayWidthPx: number;
  /** Always false (font shrinking is strictly disabled). */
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

    // Lower priority for the Lam of an initial definite article "ال" so Kashida
    // prefers natural stem connections (e.g. الفيزيــاء instead of الــفيزياء).
    const isInitialDefiniteArticleLam =
      cur === '\u0644' &&
      i >= 1 &&
      (clusters[i - 1].base === '\u0627' || clusters[i - 1].base === '\u0671') &&
      (i === 1 || clusters[i - 2].base === ' ');

    let priority = 2;
    if (isInitialDefiniteArticleLam) {
      priority = 1;
    } else if (HIGH_PRIORITY_KASHIDA.has(cur)) {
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
    if (ch === TATWEEL_CHAR) width += 4.3;
    else if (ch === ' ') width += 4.2;
    else if (ch === '\u0627' || ch === '\u0623' || ch === '\u0625' || ch === '\u0622') width += 5.0;
    else if (ch === '\u0644') width += 5.6;
    else if (ch === '\u0633' || ch === '\u0634' || ch === '\u0635' || ch === '\u0636') width += 11.4;
    else if (ch === '\u0648' || ch === '\u0631' || ch === '\u0632' || ch === '\u062F' || ch === '\u0630') width += 6.8;
    else if (ch === '\u0629' || ch === '\u0647') width += 7.3;
    else width += 8.8;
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
 * Dynamically formats an Arabic subject name inside a table cell based on the
 * measured width of the ORIGINAL text before adding any Kashida:
 * - If original width < available inner width:
 *     Insert Tatweel (U+0640) gradually in valid Arabic joining slots until
 *     the text approaches `targetFillRatio` without ever exceeding `maxFillRatio`.
 * - If original width >= available inner width:
 *     Return ZERO Tatweel and `shouldWrap: true` so the cell wraps naturally.
 * - NEVER changes font size, family, weight, or color, and NEVER truncates with ellipsis.
 */
export function formatSubjectWithKashida(
  rawText: string,
  options: KashidaFormatOptions
): KashidaFormatResult {
  const originalText = String(rawText ?? '');
  const trimmed = originalText.trim();
  const baseFontSizePt = Math.max(1, options.fontSizePt || 10);
  const fontWeight = options.fontWeight ?? 800;
  const maxWidthPx = Math.max(12, options.maxWidthPx || 0);
  const skipThresholdRatio = Math.max(0.5, Math.min(1.0, options.skipThresholdRatio ?? 1.0));
  const targetFillRatio = Math.max(0.5, Math.min(0.995, options.targetFillRatio ?? 0.96));
  const maxFillRatio = Math.max(targetFillRatio, Math.min(0.995, options.maxFillRatio ?? 0.99));
  const maxPerSlot = Math.max(1, Math.min(32, options.maxPerSlot ?? 16));
  const measure = createMeasurer(options.fontFamilyCss, fontWeight, options.measureWidthPx);

  if (!trimmed) {
    return {
      originalText,
      displayText: originalText,
      segments: originalText ? [{ text: originalText, isTatweel: false }] : [],
      appliedKashida: false,
      shouldWrap: false,
      tatweelCount: 0,
      effectiveFontSizePt: baseFontSizePt,
      naturalWidthPx: 0,
      displayWidthPx: 0,
      scaledDownToFit: false,
    };
  }

  const naturalWidthPx = measure(trimmed, baseFontSizePt);

  // Case 1: Original text exceeds available inner cell width -> ZERO Kashida, wrap naturally
  if (naturalWidthPx > maxWidthPx) {
    return {
      originalText,
      displayText: trimmed,
      segments: [{ text: trimmed, isTatweel: false }],
      appliedKashida: false,
      shouldWrap: true,
      tatweelCount: 0,
      effectiveFontSizePt: baseFontSizePt,
      naturalWidthPx,
      displayWidthPx: naturalWidthPx,
      scaledDownToFit: false,
    };
  }

  // Case 2: Original text fits on 1 line, already at or above optional skipThresholdRatio -> keep natural
  if (naturalWidthPx >= maxWidthPx * skipThresholdRatio) {
    return {
      originalText,
      displayText: trimmed,
      segments: [{ text: trimmed, isTatweel: false }],
      appliedKashida: false,
      shouldWrap: false,
      tatweelCount: 0,
      effectiveFontSizePt: baseFontSizePt,
      naturalWidthPx,
      displayWidthPx: naturalWidthPx,
      scaledDownToFit: false,
    };
  }

  // Case 3: Original text is shorter than available inner cell width -> discover valid Arabic slots
  const clusters = splitArabicGraphemes(trimmed);
  const slots = findValidKashidaSlots(clusters);
  if (slots.length === 0) {
    return {
      originalText,
      displayText: trimmed,
      segments: [{ text: trimmed, isTatweel: false }],
      appliedKashida: false,
      shouldWrap: false,
      tatweelCount: 0,
      effectiveFontSizePt: baseFontSizePt,
      naturalWidthPx,
      displayWidthPx: naturalWidthPx,
      scaledDownToFit: false,
    };
  }

  const targetWidthPx = maxWidthPx * targetFillRatio;
  const maxWidthAllowedPx = maxWidthPx * maxFillRatio;
  const desiredWidthPx = Math.min(maxWidthAllowedPx, Math.max(naturalWidthPx, targetWidthPx));

  const slotCounts = new Map<number, number>();
  let currentWidthPx = naturalWidthPx;
  let totalAdded = 0;

  // Measure single tatweel step accurately in the active font
  const probeText = buildResultFromCounts(
    trimmed,
    clusters,
    new Map([[slots[0].afterClusterIndex, 1]])
  ).displayText;
  const tatweelStepPx = Math.max(0.5, measure(probeText, baseFontSizePt) - naturalWidthPx);

  // Round-robin distribution: fill word-stem slots (priority >= 2) first,
  // only falling back to the initial definite-article "ال" slot if needed to approach cell width.
  const stemSlots = slots.filter((s) => s.priority >= 2);
  const articleSlots = slots.filter((s) => s.priority < 2);
  const slotPasses = stemSlots.length > 0 ? [stemSlots, articleSlots] : [slots];

  for (const activeSlots of slotPasses) {
    if (activeSlots.length === 0) continue;
    const maxPassTatweels = activeSlots.length * maxPerSlot;
    let addedInGroup = 0;
    while (addedInGroup < maxPassTatweels && currentWidthPx + tatweelStepPx <= maxWidthAllowedPx) {
      let addedInPass = false;
      for (const slot of activeSlots) {
        if (slot.count >= maxPerSlot) continue;
        // Stop once we are already close to target width and another step would overshoot
        if (currentWidthPx >= desiredWidthPx - tatweelStepPx * 0.4) break;

        slot.count += 1;
        slotCounts.set(slot.afterClusterIndex, slot.count);
        totalAdded += 1;
        addedInGroup += 1;

        const candidate = buildResultFromCounts(trimmed, clusters, slotCounts).displayText;
        const measuredCandidate = measure(candidate, baseFontSizePt);
        if (measuredCandidate > maxWidthAllowedPx) {
          // Revert last tatweel to guarantee zero overflow beyond cell inner width
          slot.count -= 1;
          if (slot.count === 0) slotCounts.delete(slot.afterClusterIndex);
          else slotCounts.set(slot.afterClusterIndex, slot.count);
          totalAdded -= 1;
          addedInGroup -= 1;
          addedInPass = false;
          break;
        }

        currentWidthPx = measuredCandidate;
        addedInPass = true;
      }
      if (!addedInPass) break;
    }
  }

  if (totalAdded === 0) {
    return {
      originalText,
      displayText: trimmed,
      segments: [{ text: trimmed, isTatweel: false }],
      appliedKashida: false,
      shouldWrap: false,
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
    shouldWrap: false,
    tatweelCount: built.tatweelCount,
    effectiveFontSizePt: baseFontSizePt,
    naturalWidthPx,
    displayWidthPx: currentWidthPx,
    scaledDownToFit: false,
  };
}
