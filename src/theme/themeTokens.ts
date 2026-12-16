export type ThemeMode = 'dark' | 'light';
export type ThemeStyle = 'classic' | 'blue-trade' | 'slate-emerald' | 'school-absence';

export type AppearanceKey = `${ThemeMode}:${ThemeStyle}`;
export type ValidAppearanceKey =
  | 'light:classic'
  | 'light:blue-trade'
  | 'light:slate-emerald'
  | 'light:school-absence'
  | 'dark:classic'
  | 'dark:blue-trade'
  | 'dark:slate-emerald';

export interface SemanticStatusPalette {
  success: string;
  warning: string;
  danger: string;
  info: string;
  purple: string;
}

export interface KpiGradientToken {
  id: 'students' | 'classes' | 'sections' | 'completed' | 'missing';
  tailwindClass: string;
  cssGradient: string;
  subtitleColor: string;
}

export const SCHOOL_ABSENCE_KPI_GRADIENTS: readonly KpiGradientToken[] = [
  {
    id: 'students',
    tailwindClass: 'from-emerald-600 via-teal-600 to-cyan-700',
    cssGradient: 'linear-gradient(135deg, #059669 0%, #0D9488 50%, #0E7490 100%)',
    subtitleColor: '#D1FAE5',
  },
  {
    id: 'classes',
    tailwindClass: 'from-blue-600 via-indigo-600 to-violet-700',
    cssGradient: 'linear-gradient(135deg, #2563EB 0%, #4F46E5 50%, #6D28D9 100%)',
    subtitleColor: '#DBEAFE',
  },
  {
    id: 'sections',
    tailwindClass: 'from-amber-500 via-orange-600 to-rose-600',
    cssGradient: 'linear-gradient(135deg, #F59E0B 0%, #EA580C 50%, #E11D48 100%)',
    subtitleColor: '#FEF3C7',
  },
  {
    id: 'completed',
    tailwindClass: 'from-sky-600 via-cyan-600 to-teal-700',
    cssGradient: 'linear-gradient(135deg, #0284C7 0%, #0891B2 50%, #0F766E 100%)',
    subtitleColor: '#E0F2FE',
  },
  {
    id: 'missing',
    tailwindClass: 'from-rose-600 via-pink-600 to-fuchsia-700',
    cssGradient: 'linear-gradient(135deg, #E11D48 0%, #DB2777 50%, #A21CAF 100%)',
    subtitleColor: '#FFE4E6',
  },
] as const;

export type SchoolAbsenceKpiTone = 'emerald' | 'blue' | 'amber' | 'sky' | 'rose';
export type SchoolAbsenceStatTone =
  | 'emerald'
  | 'teal'
  | 'blue'
  | 'violet'
  | 'amber'
  | 'orange'
  | 'rose';

export interface SchoolAbsenceStatusToken {
  bg: string;
  bgHover: string;
  border: string;
  text: string;
  iconBg: string;
  solid: string;
  solidHover: string;
}

/**
 * Centralized visual tokens scoped exclusively to `light:school-absence`
 * ("هوية نظام الغيابات"). Mirrored as `--sa-*` CSS variables under
 * `html.light.school-absence` in `src/index.css`.
 */
export const SCHOOL_ABSENCE_THEME = {
  base: {
    bg: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceSubtle: '#F1F5F9',
    border: '#E2E8F0',
    borderStrong: '#CBD5E1',
    text: '#0F172A',
    textSecondary: '#64748B',
    textMuted: '#94A3B8',
  },
  brand: {
    emerald: '#059669',
    emeraldHover: '#047857',
    teal: '#0F766E',
    tealHover: '#115E59',
  },
  kpiGradients: {
    emerald: SCHOOL_ABSENCE_KPI_GRADIENTS[0].cssGradient,
    blue: SCHOOL_ABSENCE_KPI_GRADIENTS[1].cssGradient,
    amber: SCHOOL_ABSENCE_KPI_GRADIENTS[2].cssGradient,
    sky: SCHOOL_ABSENCE_KPI_GRADIENTS[3].cssGradient,
    rose: SCHOOL_ABSENCE_KPI_GRADIENTS[4].cssGradient,
  } satisfies Record<SchoolAbsenceKpiTone, string>,
  statuses: {
    emerald: {
      bg: '#ECFDF5',
      bgHover: '#D1FAE5',
      border: '#A7F3D0',
      text: '#065F46',
      iconBg: '#D1FAE5',
      solid: '#059669',
      solidHover: '#047857',
    },
    teal: {
      bg: '#F0FDFA',
      bgHover: '#CCFBF1',
      border: '#99F6E4',
      text: '#115E59',
      iconBg: '#CCFBF1',
      solid: '#0F766E',
      solidHover: '#115E59',
    },
    blue: {
      bg: '#EFF6FF',
      bgHover: '#DBEAFE',
      border: '#BFDBFE',
      text: '#1E40AF',
      iconBg: '#DBEAFE',
      solid: '#0284C7',
      solidHover: '#0369A1',
    },
    violet: {
      bg: '#F5F3FF',
      bgHover: '#EDE9FE',
      border: '#DDD6FE',
      text: '#5B21B6',
      iconBg: '#EDE9FE',
      solid: '#7C3AED',
      solidHover: '#6D28D9',
    },
    amber: {
      bg: '#FFFBEB',
      bgHover: '#FEF3C7',
      border: '#FDE68A',
      text: '#92400E',
      iconBg: '#FEF3C7',
      solid: '#D97706',
      solidHover: '#B45309',
    },
    orange: {
      bg: '#FFF7ED',
      bgHover: '#FFEDD5',
      border: '#FED7AA',
      text: '#9A3412',
      iconBg: '#FFEDD5',
      solid: '#EA580C',
      solidHover: '#C2410C',
    },
    rose: {
      bg: '#FFF1F2',
      bgHover: '#FFE4E6',
      border: '#FECDD3',
      text: '#9F1239',
      iconBg: '#FFE4E6',
      solid: '#E11D48',
      solidHover: '#BE123C',
    },
  } satisfies Record<SchoolAbsenceStatTone, SchoolAbsenceStatusToken>,
} as const;

export interface ThemePaletteTokens {
  key: ValidAppearanceKey;
  mode: ThemeMode;
  style: ThemeStyle;
  bg: string;
  surface: string;
  surfaceElevated: string;
  inner: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryHover: string;
  onPrimary: string;
  secondaryAccent: string;
  semantic: SemanticStatusPalette;
}

export interface ThemeAppearanceOption {
  key: ValidAppearanceKey;
  mode: ThemeMode;
  style: ThemeStyle;
  title: string;
  subtitle: string;
  description: string;
  tokens: ThemePaletteTokens;
}

export const THEME_STORAGE_KEYS = {
  mode: 'school_app_theme',
  style: 'school_app_theme_style',
} as const;

export const THEME_TOKENS: Record<ValidAppearanceKey, ThemePaletteTokens> = {
  'light:classic': {
    key: 'light:classic',
    mode: 'light',
    style: 'classic',
    bg: '#F4F6FA',
    surface: '#FFFFFF',
    surfaceElevated: '#F8FAFC',
    inner: '#EDF1F7',
    border: '#DCE3ED',
    borderStrong: '#CBD5E1',
    text: '#1E293B',
    textSecondary: '#475569',
    textMuted: '#64748B',
    primary: '#3156C9',
    primaryHover: '#2749B0',
    onPrimary: '#FFFFFF',
    secondaryAccent: '#2785F5',
    semantic: {
      success: '#10B981',
      warning: '#D69B42',
      danger: '#E35D6A',
      info: '#2785F5',
      purple: '#8B5CF6',
    },
  },
  'light:blue-trade': {
    key: 'light:blue-trade',
    mode: 'light',
    style: 'blue-trade',
    bg: '#F1F5FC',
    surface: '#FFFFFF',
    surfaceElevated: '#F6F8FE',
    inner: '#F4F7FE',
    border: '#D5DFF3',
    borderStrong: '#B9CCF0',
    text: '#17233C',
    textSecondary: '#52627E',
    textMuted: '#687A98',
    primary: '#2447D8',
    primaryHover: '#1D3DBD',
    onPrimary: '#FFFFFF',
    secondaryAccent: '#315BFF',
    semantic: {
      success: '#0F9B73',
      warning: '#B7791F',
      danger: '#D94B61',
      info: '#315BFF',
      purple: '#7654D6',
    },
  },
  'light:slate-emerald': {
    key: 'light:slate-emerald',
    mode: 'light',
    style: 'slate-emerald',
    bg: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceElevated: '#F1F5F9',
    inner: '#F1F5F9',
    border: '#E2E8F0',
    borderStrong: '#CBD5E1',
    text: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',
    primary: '#059669',
    primaryHover: '#047857',
    onPrimary: '#FFFFFF',
    secondaryAccent: '#0F766E',
    semantic: {
      success: '#059669',
      warning: '#D97706',
      danger: '#DC2626',
      info: '#0284C7',
      purple: '#7C3AED',
    },
  },
  'light:school-absence': {
    key: 'light:school-absence',
    mode: 'light',
    style: 'school-absence',
    bg: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceElevated: '#F1F5F9',
    inner: '#F1F5F9',
    border: '#E2E8F0',
    borderStrong: '#CBD5E1',
    text: '#0F172A',
    textSecondary: '#64748B',
    textMuted: '#94A3B8',
    primary: '#059669',
    primaryHover: '#047857',
    onPrimary: '#FFFFFF',
    secondaryAccent: '#0F766E',
    semantic: {
      success: '#059669',
      warning: '#D97706',
      danger: '#E11D48',
      info: '#0284C7',
      purple: '#7C3AED',
    },
  },
  'dark:classic': {
    key: 'dark:classic',
    mode: 'dark',
    style: 'classic',
    bg: '#000000',
    surface: '#0D0D0D',
    surfaceElevated: '#151515',
    inner: '#080808',
    border: '#242424',
    borderStrong: '#363636',
    text: '#FFFFFF',
    textSecondary: '#A3A3A3',
    textMuted: '#A3A3A3',
    primary: '#00D878',
    primaryHover: '#00BF6A',
    onPrimary: '#000000',
    secondaryAccent: '#00D878',
    semantic: {
      success: '#00D878',
      warning: '#F59E0B',
      danger: '#EF4444',
      info: '#60A5FA',
      purple: '#C084FC',
    },
  },
  'dark:blue-trade': {
    key: 'dark:blue-trade',
    mode: 'dark',
    style: 'blue-trade',
    bg: '#030914',
    surface: '#111D35',
    surfaceElevated: '#172644',
    inner: '#0A1429',
    border: '#283250',
    borderStrong: '#40558A',
    text: '#FFFFFF',
    textSecondary: '#A8B7D4',
    textMuted: '#8FA2C5',
    primary: '#315BFF',
    primaryHover: '#244BE8',
    onPrimary: '#FFFFFF',
    secondaryAccent: '#9BB5FD',
    semantic: {
      success: '#35C99A',
      warning: '#F4B860',
      danger: '#F07183',
      info: '#7EA2FF',
      purple: '#B39BFF',
    },
  },
  'dark:slate-emerald': {
    key: 'dark:slate-emerald',
    mode: 'dark',
    style: 'slate-emerald',
    bg: '#020617',
    surface: '#0F172A',
    surfaceElevated: '#1E293B',
    inner: '#1E293B',
    border: '#1E293B',
    borderStrong: '#334155',
    text: '#F1F5F9',
    textSecondary: '#94A3B8',
    textMuted: '#94A3B8',
    primary: '#34D399',
    primaryHover: '#10B981',
    onPrimary: '#020617',
    secondaryAccent: '#2DD4BF',
    semantic: {
      success: '#34D399',
      warning: '#FBBF24',
      danger: '#F87171',
      info: '#38BDF8',
      purple: '#A78BFA',
    },
  },
};

export const THEME_APPEARANCE_OPTIONS: readonly ThemeAppearanceOption[] = [
  {
    key: 'light:classic',
    mode: 'light',
    style: 'classic',
    title: 'نهاري كلاسيكي',
    subtitle: 'Classic Light',
    description: 'Windows Fluent — التصميم الحالي',
    tokens: THEME_TOKENS['light:classic'],
  },
  {
    key: 'light:blue-trade',
    mode: 'light',
    style: 'blue-trade',
    title: 'نهاري Blue Trade',
    subtitle: 'Blue Trade Light',
    description: 'أبيض بارد وأزرق واضح',
    tokens: THEME_TOKENS['light:blue-trade'],
  },
  {
    key: 'light:slate-emerald',
    mode: 'light',
    style: 'slate-emerald',
    title: 'نهاري الزمردي',
    subtitle: 'Slate Emerald',
    description: 'سلاتي هادئ مع أخضر زمردي موحّد',
    tokens: THEME_TOKENS['light:slate-emerald'],
  },
  {
    key: 'light:school-absence',
    mode: 'light',
    style: 'school-absence',
    title: 'هوية نظام الغيابات',
    subtitle: 'School Absence Identity',
    description: 'سلاتي فاتح نقي مع تيل وزمردي وبطاقات إحصائية متدرجة',
    tokens: THEME_TOKENS['light:school-absence'],
  },
  {
    key: 'dark:classic',
    mode: 'dark',
    style: 'classic',
    title: 'داكن كلاسيكي',
    subtitle: 'Classic Dark',
    description: 'الأسود والأخضر — التصميم الحالي',
    tokens: THEME_TOKENS['dark:classic'],
  },
  {
    key: 'dark:blue-trade',
    mode: 'dark',
    style: 'blue-trade',
    title: 'داكن Blue Trade',
    subtitle: 'Blue Trade Dark',
    description: 'كحلي عميق وأزرق كهربائي',
    tokens: THEME_TOKENS['dark:blue-trade'],
  },
  {
    key: 'dark:slate-emerald',
    mode: 'dark',
    style: 'slate-emerald',
    title: 'داكن الزمردي',
    subtitle: 'Slate Emerald Dark',
    description: 'سلاتي داكن مريح مع زمردي وتيل',
    tokens: THEME_TOKENS['dark:slate-emerald'],
  },
] as const;

export function normalizeThemeMode(value: string | null | undefined): ThemeMode {
  return value === 'light' ? 'light' : 'dark';
}

export function normalizeThemeStyle(value: string | null | undefined): ThemeStyle {
  if (value === 'blue-trade' || value === 'slate-emerald' || value === 'school-absence') {
    return value;
  }
  return 'classic';
}

export function resolveThemeStyleForMode(mode: ThemeMode, style: ThemeStyle): ThemeStyle {
  if (mode === 'dark' && style === 'school-absence') {
    return 'slate-emerald';
  }
  return style;
}

export function getThemeTokens(mode: ThemeMode, style: ThemeStyle): ThemePaletteTokens {
  const effectiveStyle = resolveThemeStyleForMode(mode, style);
  return THEME_TOKENS[`${mode}:${effectiveStyle}` as ValidAppearanceKey];
}
