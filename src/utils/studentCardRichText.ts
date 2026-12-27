import type {
  StudentCardElement,
  StudentCardFontWeight,
  StudentCardRichLine,
  StudentCardTextRun,
  StudentCardTextRunStyle,
} from '../types';

export const RICH_TEXT_MIN_FONT_SIZE = 5;
export const RICH_TEXT_MAX_FONT_SIZE = 72;

export const RICH_TEXT_FONT_WEIGHTS: ReadonlySet<StudentCardFontWeight> = new Set([
  '300',
  '400',
  '500',
  '600',
  '700',
  '800',
  '900',
  'normal',
  'bold',
  'black',
]);

export const RICH_TEXT_FONT_STYLES: ReadonlySet<'normal' | 'italic'> = new Set([
  'normal',
  'italic',
]);

export const RICH_TEXT_DECORATIONS: ReadonlySet<
  'none' | 'underline' | 'line-through' | 'underline line-through'
> = new Set(['none', 'underline', 'line-through', 'underline line-through']);

export const RICH_TEXT_ALIGNS: ReadonlySet<'right' | 'center' | 'left'> = new Set([
  'right',
  'center',
  'left',
]);

export const RICH_TEXT_DIRECTIONS: ReadonlySet<'rtl' | 'ltr'> = new Set(['rtl', 'ltr']);

/** Fonts reliably bundled or loaded via Google Fonts in index.html / app bundle */
export const RICH_TEXT_CORE_FONTS = [
  'Zahra Arabic',
  'Zahra Arabic Bold',
  'Almarai',
  'Cairo',
  'Amiri',
  'Tajawal',
] as const;

export const RICH_TEXT_COLOR_PALETTE = [
  '#000000',
  '#0F172A',
  '#334155',
  '#64748B',
  '#991B1B',
  '#DC2626',
  '#B45309',
  '#C5A15A',
  '#065F46',
  '#059669',
  '#1E3A8A',
  '#2563EB',
  '#6D28D9',
  '#FFFFFF',
] as const;

export interface RichTextLineRange {
  lineIndex: number;
  start: number;
  end: number;
  text: string;
}

export interface RichTextSelectionStyle {
  fontFamily: string;
  fontSize: number;
  fontWeight: StudentCardFontWeight;
  fontStyle: 'normal' | 'italic';
  textDecoration: 'none' | 'underline' | 'line-through' | 'underline line-through';
  fontColor: string;
  align: 'right' | 'center' | 'left';
  direction: 'rtl' | 'ltr';
  isBold: boolean;
  isItalic: boolean;
  isUnderline: boolean;
  isStrikethrough: boolean;
  hasMixedFontFamily: boolean;
  hasMixedFontSize: boolean;
  hasMixedFontColor: boolean;
  hasMixedFontWeight: boolean;
  /** Raw run-level style overrides for typing continuation */
  runStyle?: StudentCardTextRunStyle;
}

/**
 * Validates and normalizes a HEX color (#RGB or #RRGGBB). Returns undefined if invalid.
 * Strictly rejects CSS functions, expressions, or arbitrary strings to prevent CSS injection.
 */
export function normalizeHexColor(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  if (/^#[0-9a-fA-F]{6}$/.test(withHash)) {
    return withHash.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(withHash)) {
    const r = withHash[1];
    const g = withHash[2];
    const b = withHash[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return undefined;
}

/**
 * Sanitizes a font family name against CSS injection characters.
 */
export function sanitizeFontFamily(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const cleaned = val
    .replace(/['"`;:{}<>()\\/[\]\r\n\t\0]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length > 100) return undefined;
  return cleaned;
}

export function sanitizeFontSize(val: unknown): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  const clamped = Math.max(RICH_TEXT_MIN_FONT_SIZE, Math.min(RICH_TEXT_MAX_FONT_SIZE, val));
  return Math.round(clamped * 10) / 10;
}

export function resolveNumericWeight(weight?: StudentCardFontWeight): number {
  if (!weight) return 600;
  if (weight === 'normal') return 400;
  if (weight === 'bold') return 700;
  if (weight === 'black') return 900;
  const num = parseInt(weight, 10);
  return Number.isFinite(num) ? num : 600;
}

export function composeTextDecoration(
  underline: boolean,
  strikethrough: boolean
): 'none' | 'underline' | 'line-through' | 'underline line-through' {
  if (underline && strikethrough) return 'underline line-through';
  if (underline) return 'underline';
  if (strikethrough) return 'line-through';
  return 'none';
}

export function parseTextDecoration(
  value?: 'none' | 'underline' | 'line-through' | 'underline line-through'
): { underline: boolean; strikethrough: boolean } {
  const str = value || 'none';
  return {
    underline: str.includes('underline'),
    strikethrough: str.includes('line-through'),
  };
}

export function sanitizeRunStyle(raw: unknown): StudentCardTextRunStyle | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  const out: StudentCardTextRunStyle = {};

  const fontFamily = sanitizeFontFamily(src.fontFamily);
  if (fontFamily) out.fontFamily = fontFamily;

  const fontSize = sanitizeFontSize(src.fontSize);
  if (fontSize !== undefined) out.fontSize = fontSize;

  if (
    typeof src.fontWeight === 'string' &&
    RICH_TEXT_FONT_WEIGHTS.has(src.fontWeight as StudentCardFontWeight)
  ) {
    out.fontWeight = src.fontWeight as StudentCardFontWeight;
  }

  if (
    typeof src.fontStyle === 'string' &&
    RICH_TEXT_FONT_STYLES.has(src.fontStyle as 'normal' | 'italic')
  ) {
    out.fontStyle = src.fontStyle as 'normal' | 'italic';
  }

  if (
    typeof src.textDecoration === 'string' &&
    RICH_TEXT_DECORATIONS.has(
      src.textDecoration as 'none' | 'underline' | 'line-through' | 'underline line-through'
    )
  ) {
    out.textDecoration = src.textDecoration as
      | 'none'
      | 'underline'
      | 'line-through'
      | 'underline line-through';
  }

  const fontColor = normalizeHexColor(src.fontColor);
  if (fontColor) out.fontColor = fontColor;

  return Object.keys(out).length > 0 ? out : undefined;
}

export function areRunStylesEqual(
  a?: StudentCardTextRunStyle,
  b?: StudentCardTextRunStyle
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    a.fontFamily === b.fontFamily &&
    a.fontSize === b.fontSize &&
    a.fontWeight === b.fontWeight &&
    a.fontStyle === b.fontStyle &&
    a.textDecoration === b.textDecoration &&
    a.fontColor === b.fontColor
  );
}

function cloneRunStyle(style?: StudentCardTextRunStyle): StudentCardTextRunStyle | undefined {
  if (!style) return undefined;
  const cleaned = sanitizeRunStyle(style);
  return cleaned;
}

export function mergeRunStyles(
  base?: StudentCardTextRunStyle,
  patch?: Partial<StudentCardTextRunStyle>
): StudentCardTextRunStyle | undefined {
  if (!base && !patch) return undefined;
  const merged: Record<string, unknown> = { ...(base || {}) };
  if (patch) {
    for (const key of Object.keys(patch) as Array<keyof StudentCardTextRunStyle>) {
      const value = patch[key];
      if (value === undefined) {
        delete merged[key];
      } else {
        merged[key] = value;
      }
    }
  }
  return sanitizeRunStyle(merged);
}

export function mergeAdjacentRuns(runs: StudentCardTextRun[]): StudentCardTextRun[] {
  const result: StudentCardTextRun[] = [];
  for (const run of runs) {
    if (!run || typeof run.text !== 'string') continue;
    const style = cloneRunStyle(run.style);
    if (run.text.length === 0) continue;
    const last = result[result.length - 1];
    if (last && areRunStylesEqual(last.style, style)) {
      last.text += run.text;
    } else {
      result.push(style ? { text: run.text, style } : { text: run.text });
    }
  }
  if (result.length === 0) {
    // Preserve style of first run if present so typing into an empty line retains its format
    const firstStyle = runs.length > 0 ? cloneRunStyle(runs[0]?.style) : undefined;
    return [firstStyle ? { text: '', style: firstStyle } : { text: '' }];
  }
  return result;
}

export function sanitizeRichTextLines(raw: unknown): StudentCardRichLine[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const lines: StudentCardRichLine[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const srcLine = item as Record<string, unknown>;
    const rawRuns = Array.isArray(srcLine.runs) ? srcLine.runs : [];
    const cleanedRuns: StudentCardTextRun[] = [];

    for (const rawRun of rawRuns) {
      if (!rawRun || typeof rawRun !== 'object' || Array.isArray(rawRun)) continue;
      const srcRun = rawRun as Record<string, unknown>;
      if (typeof srcRun.text !== 'string') continue;
      // Strip embedded newlines inside individual runs so line structure stays canonical
      const safeText = srcRun.text.replace(/\r?\n/g, '');
      const style = sanitizeRunStyle(srcRun.style);
      cleanedRuns.push(style ? { text: safeText, style } : { text: safeText });
    }

    const line: StudentCardRichLine = {
      runs: mergeAdjacentRuns(cleanedRuns),
    };

    if (
      typeof srcLine.align === 'string' &&
      RICH_TEXT_ALIGNS.has(srcLine.align as 'right' | 'center' | 'left')
    ) {
      line.align = srcLine.align as 'right' | 'center' | 'left';
    }

    if (
      typeof srcLine.direction === 'string' &&
      RICH_TEXT_DIRECTIONS.has(srcLine.direction as 'rtl' | 'ltr')
    ) {
      line.direction = srcLine.direction as 'rtl' | 'ltr';
    }

    lines.push(line);
  }

  return lines.length > 0 ? lines : undefined;
}

export function cloneRichLines(lines: StudentCardRichLine[]): StudentCardRichLine[] {
  return lines.map((line) => ({
    ...(line.align ? { align: line.align } : {}),
    ...(line.direction ? { direction: line.direction } : {}),
    runs: line.runs.map((run) => {
      const style = cloneRunStyle(run.style);
      return style ? { text: run.text, style } : { text: run.text };
    }),
  }));
}

export function plainTextToRichLines(text: string): StudentCardRichLine[] {
  const normalized = String(text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return normalized.split('\n').map((lineText) => ({
    runs: [{ text: lineText }],
  }));
}

export function ensureRichLines(
  el: Pick<StudentCardElement, 'text' | 'richText'>
): StudentCardRichLine[] {
  const sanitized = sanitizeRichTextLines(el.richText);
  if (sanitized && sanitized.length > 0) {
    return sanitized;
  }
  return plainTextToRichLines(el.text || '');
}

export function richLinesToPlainText(lines: StudentCardRichLine[]): string {
  return lines.map((line) => line.runs.map((r) => r.text).join('')).join('\n');
}

export function hasRichFormatting(
  el: Pick<StudentCardElement, 'richText'>
): boolean {
  if (!Array.isArray(el.richText) || el.richText.length === 0) return false;
  return el.richText.some(
    (line) =>
      Boolean(line.align || line.direction) ||
      (line.runs || []).some((run) => Boolean(run.style && Object.keys(run.style).length > 0))
  );
}

/**
 * Compacts richText to `undefined` if there are no per-run or per-line overrides left,
 * keeping legacy plain-text templates minimal and clean.
 */
export function compactRichLines(
  lines: StudentCardRichLine[]
): StudentCardRichLine[] | undefined {
  const sanitized = sanitizeRichTextLines(lines);
  if (!sanitized) return undefined;
  const anyOverride = sanitized.some(
    (line) =>
      Boolean(line.align || line.direction) ||
      line.runs.some((run) => Boolean(run.style && Object.keys(run.style).length > 0))
  );
  return anyOverride ? sanitized : undefined;
}

export function getLineRanges(lines: StudentCardRichLine[]): RichTextLineRange[] {
  const ranges: RichTextLineRange[] = [];
  let offset = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const text = lines[i].runs.map((r) => r.text).join('');
    ranges.push({
      lineIndex: i,
      start: offset,
      end: offset + text.length,
      text,
    });
    offset += text.length + 1; // +1 for '\n'
  }
  return ranges;
}

function clampOffset(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.round(value)));
}

function normalizeSelectionRange(
  totalLength: number,
  start: number,
  end: number
): { start: number; end: number } {
  const s = clampOffset(start, totalLength);
  const e = clampOffset(end, totalLength);
  return s <= e ? { start: s, end: e } : { start: e, end: s };
}

/**
 * Applies a run style patch to all characters inside [start, end).
 * Splits runs at exact selection boundaries and merges adjacent runs with identical styles.
 */
export function applyStyleToRange(
  lines: StudentCardRichLine[],
  start: number,
  end: number,
  patch: Partial<StudentCardTextRunStyle>
): StudentCardRichLine[] {
  const plain = richLinesToPlainText(lines);
  const range = normalizeSelectionRange(plain.length, start, end);
  if (range.start === range.end) {
    return cloneRichLines(lines);
  }

  const lineRanges = getLineRanges(lines);
  return lines.map((line, lineIdx) => {
    const lr = lineRanges[lineIdx];
    const lineMeta: Pick<StudentCardRichLine, 'align' | 'direction'> = {
      ...(line.align ? { align: line.align } : {}),
      ...(line.direction ? { direction: line.direction } : {}),
    };

    if (range.end <= lr.start || range.start >= lr.end) {
      return {
        ...lineMeta,
        runs: mergeAdjacentRuns(line.runs),
      };
    }

    const nextRuns: StudentCardTextRun[] = [];
    let cursor = lr.start;

    for (const run of line.runs) {
      const runStart = cursor;
      const runEnd = cursor + run.text.length;
      cursor = runEnd;

      if (run.text.length === 0) continue;

      // Completely outside selection
      if (range.end <= runStart || range.start >= runEnd) {
        nextRuns.push({
          text: run.text,
          ...(run.style ? { style: cloneRunStyle(run.style) } : {}),
        });
        continue;
      }

      const localSelStart = Math.max(0, range.start - runStart);
      const localSelEnd = Math.min(run.text.length, range.end - runStart);

      if (localSelStart > 0) {
        const before = run.text.slice(0, localSelStart);
        nextRuns.push({
          text: before,
          ...(run.style ? { style: cloneRunStyle(run.style) } : {}),
        });
      }

      const middle = run.text.slice(localSelStart, localSelEnd);
      if (middle.length > 0) {
        const mergedStyle = mergeRunStyles(run.style, patch);
        nextRuns.push(mergedStyle ? { text: middle, style: mergedStyle } : { text: middle });
      }

      if (localSelEnd < run.text.length) {
        const after = run.text.slice(localSelEnd);
        nextRuns.push({
          text: after,
          ...(run.style ? { style: cloneRunStyle(run.style) } : {}),
        });
      }
    }

    return {
      ...lineMeta,
      runs: mergeAdjacentRuns(nextRuns),
    };
  });
}

/**
 * Applies paragraph-level alignment and/or direction to every line touched by [start, end].
 */
export function applyParagraphStyleToRange(
  lines: StudentCardRichLine[],
  start: number,
  end: number,
  patch: { align?: 'right' | 'center' | 'left'; direction?: 'rtl' | 'ltr' }
): StudentCardRichLine[] {
  const plain = richLinesToPlainText(lines);
  const range = normalizeSelectionRange(plain.length, start, end);
  const lineRanges = getLineRanges(lines);

  return lines.map((line, lineIdx) => {
    const lr = lineRanges[lineIdx];
    const isTouched =
      range.start === range.end
        ? range.start >= lr.start && range.start <= lr.end
        : range.start <= lr.end && range.end >= lr.start;

    // Exclude line where selection ends strictly at the start of the line (after a trailing newline)
    const isZeroOverlapNextLine =
      range.start !== range.end && range.end === lr.start && lineIdx > 0;

    if (!isTouched || isZeroOverlapNextLine) {
      return {
        ...(line.align ? { align: line.align } : {}),
        ...(line.direction ? { direction: line.direction } : {}),
        runs: mergeAdjacentRuns(line.runs),
      };
    }

    const nextAlign =
      'align' in patch ? patch.align : line.align;
    const nextDirection =
      'direction' in patch ? patch.direction : line.direction;

    return {
      ...(nextAlign ? { align: nextAlign } : {}),
      ...(nextDirection ? { direction: nextDirection } : {}),
      runs: mergeAdjacentRuns(line.runs),
    };
  });
}

/**
 * Slices all runs inside [start, end) from a rich text document into a standalone
 * array of lines suitable for safe internal clipboard copy/paste (no HTML).
 */
export function extractRichSlice(
  lines: StudentCardRichLine[],
  start: number,
  end: number
): StudentCardRichLine[] {
  const plain = richLinesToPlainText(lines);
  const range = normalizeSelectionRange(plain.length, start, end);
  if (range.start === range.end) return [];

  const lineRanges = getLineRanges(lines);
  const sliced: StudentCardRichLine[] = [];

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const line = lines[lineIdx];
    const lr = lineRanges[lineIdx];
    if (range.end < lr.start || range.start > lr.end) continue;
    // Skip trailing newline landing cleanly on next line start
    if (range.end === lr.start && lineIdx > 0) continue;

    const runs: StudentCardTextRun[] = [];
    let cursor = lr.start;
    for (const run of line.runs) {
      const runStart = cursor;
      const runEnd = cursor + run.text.length;
      cursor = runEnd;
      if (run.text.length === 0) continue;
      const localStart = Math.max(0, range.start - runStart);
      const localEnd = Math.min(run.text.length, range.end - runStart);
      if (localStart < localEnd) {
        const style = cloneRunStyle(run.style);
        runs.push(
          style
            ? { text: run.text.slice(localStart, localEnd), style }
            : { text: run.text.slice(localStart, localEnd) }
        );
      }
    }

    sliced.push({
      ...(line.align ? { align: line.align } : {}),
      ...(line.direction ? { direction: line.direction } : {}),
      runs: mergeAdjacentRuns(runs),
    });
  }

  return sliced;
}

function getStyleAtOffsetForInsertion(
  lines: StudentCardRichLine[],
  offset: number
): StudentCardTextRunStyle | undefined {
  const lineRanges = getLineRanges(lines);
  for (let i = 0; i < lines.length; i += 1) {
    const lr = lineRanges[i];
    if (offset < lr.start || offset > lr.end) continue;
    const line = lines[i];
    const localOffset = offset - lr.start;
    let cursor = 0;

    // Prefer style of character immediately BEFORE caret (natural continuation)
    if (localOffset > 0) {
      for (const run of line.runs) {
        const nextCursor = cursor + run.text.length;
        if (localOffset <= nextCursor && run.text.length > 0) {
          return cloneRunStyle(run.style);
        }
        cursor = nextCursor;
      }
    }

    // At start of line, pick first run's style (covers empty styled lines too)
    if (line.runs.length > 0) {
      return cloneRunStyle(line.runs[0].style);
    }
  }
  return undefined;
}

function getStyleAtOffsetForReplacement(
  lines: StudentCardRichLine[],
  offset: number
): StudentCardTextRunStyle | undefined {
  const lineRanges = getLineRanges(lines);
  for (let i = 0; i < lines.length; i += 1) {
    const lr = lineRanges[i];
    if (offset < lr.start || offset > lr.end) continue;
    const line = lines[i];
    const localOffset = offset - lr.start;
    let cursor = 0;

    // Prefer style of the character AT `offset` (first character being replaced)
    for (const run of line.runs) {
      const nextCursor = cursor + run.text.length;
      if (localOffset < nextCursor && run.text.length > 0) {
        return cloneRunStyle(run.style);
      }
      cursor = nextCursor;
    }

    if (line.runs.length > 0) {
      return cloneRunStyle(line.runs[line.runs.length - 1].style);
    }
  }
  return undefined;
}

function splitRunsAtOffset(
  runs: StudentCardTextRun[],
  localOffset: number
): { before: StudentCardTextRun[]; after: StudentCardTextRun[] } {
  const before: StudentCardTextRun[] = [];
  const after: StudentCardTextRun[] = [];
  let cursor = 0;

  for (const run of runs) {
    const runStart = cursor;
    const runEnd = cursor + run.text.length;
    cursor = runEnd;

    if (run.text.length === 0) continue;

    if (runEnd <= localOffset) {
      before.push({
        text: run.text,
        ...(run.style ? { style: cloneRunStyle(run.style) } : {}),
      });
    } else if (runStart >= localOffset) {
      after.push({
        text: run.text,
        ...(run.style ? { style: cloneRunStyle(run.style) } : {}),
      });
    } else {
      const cut = localOffset - runStart;
      const style = cloneRunStyle(run.style);
      const bText = run.text.slice(0, cut);
      const aText = run.text.slice(cut);
      if (bText) before.push(style ? { text: bText, style } : { text: bText });
      if (aText) after.push(style ? { text: aText, style } : { text: aText });
    }
  }

  return { before, after };
}

/**
 * Replaces [start, end) with plain text (supporting multi-line '\n') while
 * preserving exact styles of all unaffected text before and after the edit.
 */
export function replaceTextRange(
  lines: StudentCardRichLine[],
  start: number,
  end: number,
  insertedText: string,
  typingStyle?: StudentCardTextRunStyle | null
): { lines: StudentCardRichLine[]; nextCaret: number } {
  const safeLines = lines.length > 0 ? lines : [{ runs: [{ text: '' }] }];
  const plain = richLinesToPlainText(safeLines);
  const range = normalizeSelectionRange(plain.length, start, end);
  const normalizedInsert = String(insertedText ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const insertedLines = normalizedInsert.split('\n');

  const lineRanges = getLineRanges(safeLines);

  let startLineIdx = 0;
  let endLineIdx = safeLines.length - 1;
  for (let i = 0; i < lineRanges.length; i += 1) {
    const lr = lineRanges[i];
    if (range.start >= lr.start && range.start <= lr.end) {
      startLineIdx = i;
    }
    if (range.end >= lr.start && range.end <= lr.end) {
      endLineIdx = i;
    }
  }

  const startLocal = range.start - lineRanges[startLineIdx].start;
  const endLocal = range.end - lineRanges[endLineIdx].start;

  const startLine = safeLines[startLineIdx];
  const endLine = safeLines[endLineIdx];

  const { before } = splitRunsAtOffset(startLine.runs, startLocal);
  const { after } = splitRunsAtOffset(endLine.runs, endLocal);

  // Determine active style for newly inserted text:
  // - Explicit typingStyle override wins
  // - Replacing a non-empty range preserves the style of the replaced text
  // - Collapsed insertion continues the style immediately BEFORE the caret
  const insertStyle: StudentCardTextRunStyle | undefined =
    typingStyle === null
      ? undefined
      : typingStyle !== undefined
      ? cloneRunStyle(typingStyle)
      : range.end > range.start
      ? getStyleAtOffsetForReplacement(safeLines, range.start)
      : getStyleAtOffsetForInsertion(safeLines, range.start);

  const startMeta: Pick<StudentCardRichLine, 'align' | 'direction'> = {
    ...(startLine.align ? { align: startLine.align } : {}),
    ...(startLine.direction ? { direction: startLine.direction } : {}),
  };

  const makeRun = (text: string): StudentCardTextRun =>
    insertStyle ? { text, style: cloneRunStyle(insertStyle) } : { text };

  const newMiddleLines: StudentCardRichLine[] = [];

  if (insertedLines.length === 1) {
    const combinedRuns: StudentCardTextRun[] = [...before];
    if (insertedLines[0].length > 0) {
      combinedRuns.push(makeRun(insertedLines[0]));
    }
    combinedRuns.push(...after);
    const merged = mergeAdjacentRuns(combinedRuns);
    // If deleting made the line completely empty, retain style so subsequent typing inherits it
    if (merged.length === 1 && merged[0].text === '' && !merged[0].style && insertStyle) {
      merged[0].style = cloneRunStyle(insertStyle);
    }
    newMiddleLines.push({
      ...startMeta,
      runs: merged,
    });
  } else {
    // First line keeps `before` + first inserted line
    const firstRuns: StudentCardTextRun[] = [...before];
    if (insertedLines[0].length > 0) firstRuns.push(makeRun(insertedLines[0]));
    const mergedFirst = mergeAdjacentRuns(firstRuns);
    if (mergedFirst.length === 1 && mergedFirst[0].text === '' && !mergedFirst[0].style && insertStyle) {
      mergedFirst[0].style = cloneRunStyle(insertStyle);
    }
    newMiddleLines.push({
      ...startMeta,
      runs: mergedFirst,
    });

    // Middle inserted lines
    for (let i = 1; i < insertedLines.length - 1; i += 1) {
      const midText = insertedLines[i];
      newMiddleLines.push({
        ...startMeta,
        runs: [makeRun(midText)],
      });
    }

    // Last inserted line + `after`
    const lastText = insertedLines[insertedLines.length - 1];
    const lastRuns: StudentCardTextRun[] = [];
    if (lastText.length > 0) lastRuns.push(makeRun(lastText));
    lastRuns.push(...after);
    const mergedLast = mergeAdjacentRuns(lastRuns);
    if (mergedLast.length === 1 && mergedLast[0].text === '' && !mergedLast[0].style && insertStyle) {
      mergedLast[0].style = cloneRunStyle(insertStyle);
    }
    newMiddleLines.push({
      ...startMeta,
      runs: mergedLast,
    });
  }

  const nextLines = [
    ...cloneRichLines(safeLines.slice(0, startLineIdx)),
    ...newMiddleLines,
    ...cloneRichLines(safeLines.slice(endLineIdx + 1)),
  ];

  return {
    lines: nextLines,
    nextCaret: range.start + normalizedInsert.length,
  };
}

/**
 * Replaces [start, end) with previously copied structured rich-text lines,
 * keeping each pasted run's independent formatting and surrounding lines intact.
 */
export function replaceRangeWithRichSlice(
  lines: StudentCardRichLine[],
  start: number,
  end: number,
  pastedSlice: StudentCardRichLine[]
): { lines: StudentCardRichLine[]; nextCaret: number } {
  const sanitized = sanitizeRichTextLines(pastedSlice);
  if (!sanitized || sanitized.length === 0) {
    return replaceTextRange(lines, start, end, '');
  }

  const safeLines = lines.length > 0 ? lines : [{ runs: [{ text: '' }] }];
  const plain = richLinesToPlainText(safeLines);
  const range = normalizeSelectionRange(plain.length, start, end);
  const lineRanges = getLineRanges(safeLines);

  let startLineIdx = 0;
  let endLineIdx = safeLines.length - 1;
  for (let i = 0; i < lineRanges.length; i += 1) {
    const lr = lineRanges[i];
    if (range.start >= lr.start && range.start <= lr.end) startLineIdx = i;
    if (range.end >= lr.start && range.end <= lr.end) endLineIdx = i;
  }

  const startLocal = range.start - lineRanges[startLineIdx].start;
  const endLocal = range.end - lineRanges[endLineIdx].start;
  const startLine = safeLines[startLineIdx];
  const endLine = safeLines[endLineIdx];
  const { before } = splitRunsAtOffset(startLine.runs, startLocal);
  const { after } = splitRunsAtOffset(endLine.runs, endLocal);

  const startMeta: Pick<StudentCardRichLine, 'align' | 'direction'> = {
    ...(startLine.align ? { align: startLine.align } : {}),
    ...(startLine.direction ? { direction: startLine.direction } : {}),
  };

  const middleLines: StudentCardRichLine[] = [];
  if (sanitized.length === 1) {
    middleLines.push({
      ...startMeta,
      runs: mergeAdjacentRuns([...before, ...sanitized[0].runs, ...after]),
    });
  } else {
    middleLines.push({
      ...startMeta,
      runs: mergeAdjacentRuns([...before, ...sanitized[0].runs]),
    });
    for (let i = 1; i < sanitized.length - 1; i += 1) {
      middleLines.push({
        ...(sanitized[i].align ? { align: sanitized[i].align } : startMeta.align ? { align: startMeta.align } : {}),
        ...(sanitized[i].direction
          ? { direction: sanitized[i].direction }
          : startMeta.direction
          ? { direction: startMeta.direction }
          : {}),
        runs: mergeAdjacentRuns(sanitized[i].runs),
      });
    }
    const lastSlice = sanitized[sanitized.length - 1];
    middleLines.push({
      ...(lastSlice.align ? { align: lastSlice.align } : startMeta.align ? { align: startMeta.align } : {}),
      ...(lastSlice.direction
        ? { direction: lastSlice.direction }
        : startMeta.direction
        ? { direction: startMeta.direction }
        : {}),
      runs: mergeAdjacentRuns([...lastSlice.runs, ...after]),
    });
  }

  const pastedPlainLength = richLinesToPlainText(sanitized).length;
  return {
    lines: [
      ...cloneRichLines(safeLines.slice(0, startLineIdx)),
      ...middleLines,
      ...cloneRichLines(safeLines.slice(endLineIdx + 1)),
    ],
    nextCaret: range.start + pastedPlainLength,
  };
}

/**
 * Computes minimal prefix/suffix diff between old plain text of `lines` and `nextPlainText`
 * so sidebar plain-text edits preserve formatting of all untouched runs.
 */
export function diffAndSyncPlainText(
  lines: StudentCardRichLine[],
  nextPlainText: string
): StudentCardRichLine[] {
  const prevPlain = richLinesToPlainText(lines);
  const nextPlain = String(nextPlainText ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (prevPlain === nextPlain) return cloneRichLines(lines);

  let prefix = 0;
  const minLen = Math.min(prevPlain.length, nextPlain.length);
  while (prefix < minLen && prevPlain[prefix] === nextPlain[prefix]) {
    prefix += 1;
  }

  let prevEnd = prevPlain.length;
  let nextEnd = nextPlain.length;
  while (prevEnd > prefix && nextEnd > prefix && prevPlain[prevEnd - 1] === nextPlain[nextEnd - 1]) {
    prevEnd -= 1;
    nextEnd -= 1;
  }

  const inserted = nextPlain.slice(prefix, nextEnd);
  return replaceTextRange(lines, prefix, prevEnd, inserted).lines;
}

/**
 * Inspects the effective formatting at the current selection or caret position.
 */
export function getStyleAtSelection(
  lines: StudentCardRichLine[],
  start: number,
  end: number,
  baseElement: Pick<
    StudentCardElement,
    | 'fontFamily'
    | 'fontSize'
    | 'fontWeight'
    | 'fontStyle'
    | 'textDecoration'
    | 'fontColor'
    | 'textAlign'
    | 'direction'
  >
): RichTextSelectionStyle {
  const baseFontFamily = baseElement.fontFamily || 'Cairo';
  const baseFontSize = baseElement.fontSize ?? 10;
  const baseFontWeight: StudentCardFontWeight = baseElement.fontWeight || '600';
  const baseFontStyle: 'normal' | 'italic' = baseElement.fontStyle || 'normal';
  const baseDecoration = baseElement.textDecoration || 'none';
  const baseColor = normalizeHexColor(baseElement.fontColor) || '#000000';
  const baseAlign = baseElement.textAlign || 'right';
  const baseDirection = baseElement.direction || 'rtl';

  const safeLines = lines.length > 0 ? lines : [{ runs: [{ text: '' }] }];
  const plain = richLinesToPlainText(safeLines);
  const range = normalizeSelectionRange(plain.length, start, end);
  const lineRanges = getLineRanges(safeLines);

  // Locate active line for paragraph align/direction
  let activeLine = safeLines[0];
  for (let i = 0; i < lineRanges.length; i += 1) {
    const lr = lineRanges[i];
    if (range.start >= lr.start && range.start <= lr.end) {
      activeLine = safeLines[i];
      break;
    }
  }

  const touchedStyles: StudentCardTextRunStyle[] = [];

  if (range.start === range.end) {
    const caretStyle = getStyleAtOffsetForInsertion(safeLines, range.start);
    touchedStyles.push(caretStyle || {});
  } else {
    for (let i = 0; i < safeLines.length; i += 1) {
      const lr = lineRanges[i];
      if (range.end <= lr.start || range.start >= lr.end) continue;
      let cursor = lr.start;
      for (const run of safeLines[i].runs) {
        const rStart = cursor;
        const rEnd = cursor + run.text.length;
        cursor = rEnd;
        if (run.text.length === 0) continue;
        if (range.end > rStart && range.start < rEnd) {
          touchedStyles.push(run.style || {});
        }
      }
    }
    if (touchedStyles.length === 0) {
      touchedStyles.push({});
    }
  }

  const families = new Set(touchedStyles.map((s) => s.fontFamily || baseFontFamily));
  const sizes = new Set(touchedStyles.map((s) => s.fontSize ?? baseFontSize));
  const colors = new Set(touchedStyles.map((s) => normalizeHexColor(s.fontColor) || baseColor));
  const weights = new Set(touchedStyles.map((s) => s.fontWeight || baseFontWeight));

  const first = touchedStyles[0];
  const fontFamily = first.fontFamily || baseFontFamily;
  const fontSize = first.fontSize ?? baseFontSize;
  const fontWeight = first.fontWeight || baseFontWeight;
  const fontStyle = first.fontStyle || baseFontStyle;
  const textDecoration = first.textDecoration || baseDecoration;
  const fontColor = normalizeHexColor(first.fontColor) || baseColor;
  const { underline, strikethrough } = parseTextDecoration(textDecoration);

  return {
    fontFamily,
    fontSize,
    fontWeight,
    fontStyle,
    textDecoration,
    fontColor,
    align: activeLine.align || baseAlign,
    direction: activeLine.direction || baseDirection,
    isBold: resolveNumericWeight(fontWeight) >= 700,
    isItalic: fontStyle === 'italic',
    isUnderline: underline,
    isStrikethrough: strikethrough,
    hasMixedFontFamily: families.size > 1,
    hasMixedFontSize: sizes.size > 1,
    hasMixedFontColor: colors.size > 1,
    hasMixedFontWeight: weights.size > 1,
    runStyle: cloneRunStyle(first),
  };
}

/**
 * Resolves dynamic tokens and numeral formatting per run while preserving every run's style.
 */
export function resolveRichLinesForDisplay(
  lines: StudentCardRichLine[],
  resolveText: (text: string) => string,
  formatNumerals: (text: string) => string
): StudentCardRichLine[] {
  return lines.map((line) => ({
    ...(line.align ? { align: line.align } : {}),
    ...(line.direction ? { direction: line.direction } : {}),
    runs: line.runs.map((run) => {
      const resolved = resolveText(run.text);
      const formatted = formatNumerals(resolved);
      return run.style ? { text: formatted, style: run.style } : { text: formatted };
    }),
  }));
}

/**
 * Collects all font family names referenced on a StudentCardElement,
 * including both element default and per-run rich-text fonts.
 */
export function collectElementFonts(el: StudentCardElement): string[] {
  const seen = new Set<string>();
  const fonts: string[] = [];
  const push = (raw?: string) => {
    const clean = sanitizeFontFamily(raw);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      fonts.push(clean);
    }
  };
  push(el.fontFamily);
  if (Array.isArray(el.richText)) {
    for (const line of el.richText) {
      if (!line || !Array.isArray(line.runs)) continue;
      for (const run of line.runs) {
        if (run?.style?.fontFamily) {
          push(run.style.fontFamily);
        }
      }
    }
  }
  return fonts;
}

/**
 * Returns a deduplicated font list putting the app's bundled & web fonts first,
 * followed by genuinely installed device fonts (without duplicates).
 */
export function mergeAvailableRichTextFonts(deviceFonts: string[]): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  const add = (raw: string) => {
    const clean = sanitizeFontFamily(raw);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(clean);
    }
  };
  for (const core of RICH_TEXT_CORE_FONTS) {
    add(core);
  }
  for (const df of deviceFonts || []) {
    add(df);
  }
  return merged;
}
