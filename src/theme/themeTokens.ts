export type ThemeMode = 'dark' | 'light';
export type ThemeStyle = 'classic' | 'blue-trade' | 'slate-emerald';

export type AppearanceKey = `${ThemeMode}:${ThemeStyle}`;

export interface SemanticStatusPalette {
  success: string;
  warning: string;
  danger: string;
  info: string;
  purple: string;
}

export interface ThemePaletteTokens {
  key: AppearanceKey;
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
  key: AppearanceKey;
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

export const THEME_TOKENS: Record<AppearanceKey, ThemePaletteTokens> = {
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
  if (value === 'blue-trade' || value === 'slate-emerald') {
    return value;
  }
  return 'classic';
}

export function getThemeTokens(mode: ThemeMode, style: ThemeStyle): ThemePaletteTokens {
  return THEME_TOKENS[`${mode}:${style}`];
}
