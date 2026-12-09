import { AppSettings } from '../types';
import { normalizeNumeralStyle } from './numberFormat';

/**
 * Merges incoming `settings` prop updates into local `SettingsView` `formData`
 * without clobbering unsaved user edits (e.g., schoolName, city, directorName)
 * when an unrelated field (e.g., schoolLogo or kuficLogo) is persisted immediately.
 */
export function mergeSettingsPreservingUnsavedEdits(
  currentFormData: AppSettings,
  prevSettings: AppSettings,
  nextSettings: AppSettings
): AppSettings {
  const merged: AppSettings = { ...currentFormData };
  const keys = new Set([
    ...Object.keys(prevSettings),
    ...Object.keys(nextSettings),
  ]) as Set<keyof AppSettings>;

  keys.forEach((key) => {
    const prevVal = prevSettings[key];
    const nextVal = nextSettings[key];
    if (nextVal !== prevVal) {
      (merged as unknown as Record<string, unknown>)[key as string] = nextVal;
    }
  });

  merged.numeralStyle = normalizeNumeralStyle(merged.numeralStyle);
  return merged;
}
