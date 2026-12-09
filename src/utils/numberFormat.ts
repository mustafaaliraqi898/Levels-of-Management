export type NumeralStyle = 'western' | 'arabic';

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'] as const;
const NUMERAL_STYLE_STORAGE_KEY = 'school_app_numeral_style';

let activeNumeralStyle: NumeralStyle = (() => {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(NUMERAL_STYLE_STORAGE_KEY);
      if (saved === 'arabic' || saved === 'western') {
        return saved;
      }
    }
  } catch {
    // ignore storage read failures
  }
  return 'western';
})();

export function normalizeNumeralStyle(style?: string | null): NumeralStyle {
  return style === 'arabic' ? 'arabic' : 'western';
}

export function getActiveNumeralStyle(): NumeralStyle {
  return activeNumeralStyle;
}

export function setActiveNumeralStyle(style?: string | null): NumeralStyle {
  const normalized = normalizeNumeralStyle(style);
  activeNumeralStyle = normalized;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(NUMERAL_STYLE_STORAGE_KEY, normalized);
    }
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.dataset.numeralStyle = normalized;
    }
  } catch {
    // ignore browser environment write errors
  }
  return normalized;
}

export function toArabicDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (digit) => ARABIC_INDIC_DIGITS[Number(digit)] ?? digit);
}

export function toWesternDigits(input: string | number): string {
  return String(input).replace(/[٠-٩]/g, (digit) => {
    const idx = ARABIC_INDIC_DIGITS.indexOf(digit as (typeof ARABIC_INDIC_DIGITS)[number]);
    return idx >= 0 ? String(idx) : digit;
  });
}

export function formatNumeralString(value: string | number, style?: NumeralStyle): string {
  const resolvedStyle = style ? normalizeNumeralStyle(style) : activeNumeralStyle;
  const raw = String(value);
  return resolvedStyle === 'arabic' ? toArabicDigits(raw) : toWesternDigits(raw);
}

export function formatDisplayNumber(
  value: number | null | undefined,
  style?: NumeralStyle,
  fallback = '—'
): string {
  if (value === null || value === undefined || typeof value !== 'number' || Number.isNaN(value)) {
    return fallback;
  }
  return formatNumeralString(String(value), style);
}

export function formatDisplayScore(
  score: number | null | undefined,
  style?: NumeralStyle,
  fallback = '—'
): string {
  return formatDisplayNumber(score, style, fallback);
}

export function formatLocalizedCount(
  value: number | null | undefined,
  style?: NumeralStyle,
  fallback = '—'
): string {
  if (value === null || value === undefined || typeof value !== 'number' || Number.isNaN(value)) {
    return fallback;
  }
  const formatted = value.toLocaleString('en-US');
  return formatNumeralString(formatted, style);
}
