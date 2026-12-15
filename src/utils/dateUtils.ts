/**
 * Centralized date and age calculation utilities for Gregorian birth dates (YYYY-MM-DD).
 */

export interface AgeResult {
  years: number;
  months: number;
  days?: number;
  text: string;
}

/**
 * Parses a date string (YYYY-MM-DD) or returns null if invalid.
 */
export function parseDateString(dateStr?: string | null): Date | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  // Support YYYY-MM-DD
  const regex = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
  const match = trimmed.match(regex);
  if (!match) return null;

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10) - 1;
  const day = parseInt(match[3], 10);

  const date = new Date(year, month, day);
  if (date.getFullYear() === year && date.getMonth() === month && date.getDate() === day) {
    return date;
  }
  return null;
}

/**
 * Validates if a string is a valid Gregorian date in YYYY-MM-DD format and not in the future.
 */
export function isValidBirthDate(dateStr?: string | null): boolean {
  if (!dateStr || !dateStr.trim()) return true; // Optional field
  const date = parseDateString(dateStr);
  if (!date) return false;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Birth date cannot be in the future
  if (date > today) return false;

  // Reasonable bounds: year >= 1900
  if (date.getFullYear() < 1900) return false;

  return true;
}

/**
 * Calculates age in years and months from a birth date string (YYYY-MM-DD) to a target date (default today).
 */
export function calculateAge(birthDateStr?: string | null, targetDate: Date = new Date()): AgeResult | null {
  const birthDate = parseDateString(birthDateStr);
  if (!birthDate) return null;

  let years = targetDate.getFullYear() - birthDate.getFullYear();
  let months = targetDate.getMonth() - birthDate.getMonth();
  let days = targetDate.getDate() - birthDate.getDate();

  if (days < 0) {
    months--;
    // Get days in previous month
    const prevMonth = new Date(targetDate.getFullYear(), targetDate.getMonth(), 0);
    days += prevMonth.getDate();
  }

  if (months < 0) {
    years--;
    months += 12;
  }

  if (years < 0) {
    return { years: 0, months: 0, text: 'تاريخ غير صالح' };
  }

  let text = '';
  if (years > 0 && months > 0) {
    text = `${years} سنة و ${months} شهر`;
  } else if (years > 0) {
    text = `${years} سنة`;
  } else if (months > 0) {
    text = `${months} شهر`;
  } else {
    text = 'أقل من شهر';
  }

  return { years, months, days, text };
}

/**
 * Formats a Date object to YYYY-MM-DD string.
 */
export function formatDateToISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Converts Excel serial number or date string to YYYY-MM-DD format.
 */
export function parseExcelDateValue(val: any): string {
  if (!val) return '';
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (parseDateString(trimmed)) return trimmed;
    // Try DD/MM/YYYY or DD-MM-YYYY
    const dmyRegex = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/;
    const m = trimmed.match(dmyRegex);
    if (m) {
      const day = m[1].padStart(2, '0');
      const month = m[2].padStart(2, '0');
      const year = m[3];
      return `${year}-${month}-${day}`;
    }
    return trimmed;
  }
  if (typeof val === 'number') {
    // Excel serial date number
    const excelEpoch = new Date(1899, 11, 30);
    const msPerDay = 24 * 60 * 60 * 1000;
    const date = new Date(excelEpoch.getTime() + val * msPerDay);
    if (!isNaN(date.getTime())) {
      return formatDateToISO(date);
    }
  }
  if (val instanceof Date && !isNaN(val.getTime())) {
    return formatDateToISO(val);
  }
  return '';
}
