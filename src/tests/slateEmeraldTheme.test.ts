import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { JSDOM } from 'jsdom';

const memStore: Record<string, string> = {};
if (typeof (globalThis as any).__APP_VERSION__ === 'undefined') {
  (globalThis as any).__APP_VERSION__ = '1.3.10';
}
if (typeof globalThis.localStorage === 'undefined') {
  (globalThis as any).localStorage = {
    getItem: (key: string) => (key in memStore ? memStore[key] : null),
    setItem: (key: string, value: string) => {
      memStore[key] = String(value);
    },
    removeItem: (key: string) => {
      delete memStore[key];
    },
    clear: () => {
      for (const k of Object.keys(memStore)) delete memStore[k];
    },
  };
}
if (typeof globalThis.requestAnimationFrame === 'undefined') {
  (globalThis as any).requestAnimationFrame = (cb: Function) => setTimeout(cb, 0);
}
if (typeof globalThis.document === 'undefined') {
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  (globalThis as any).document = dom.window.document;
  (globalThis as any).window = dom.window;
}

const {
  SCHOOL_ABSENCE_KPI_GRADIENTS,
  SCHOOL_ABSENCE_THEME,
  THEME_APPEARANCE_OPTIONS,
  THEME_STORAGE_KEYS,
  THEME_TOKENS,
  getThemeTokens,
  normalizeThemeMode,
  normalizeThemeStyle,
  resolveThemeStyleForMode,
} = await import('../theme/themeTokens');
const { SettingsView } = await import('../components/Settings/SettingsView');
import type { AppSettings } from '../types';

console.log('--- Running Theme & Seven-Appearance Tests (4 Light + 3 Dark) ---');

// 1. Validate 7 theme options (4 Light + 3 Dark) and exact palette tokens
console.log('Test 1: Verify 7 appearance options (4 Light + 3 Dark), Slate Emerald, and School Absence Identity tokens...');
{
  assert.strictEqual(THEME_APPEARANCE_OPTIONS.length, 7, 'Must expose exactly 7 theme options');
  const lightOptions = THEME_APPEARANCE_OPTIONS.filter((o) => o.mode === 'light');
  const darkOptions = THEME_APPEARANCE_OPTIONS.filter((o) => o.mode === 'dark');
  assert.strictEqual(lightOptions.length, 4, 'Must expose 4 light theme options');
  assert.strictEqual(darkOptions.length, 3, 'Must expose 3 dark theme options');
  assert.ok(!darkOptions.some((o) => o.style === 'school-absence'), 'School Absence Identity must be Light Mode only');

  // Exact Slate Emerald Light palette
  const lightEmerald = getThemeTokens('light', 'slate-emerald');
  assert.strictEqual(lightEmerald.bg, '#F8FAFC');
  assert.strictEqual(lightEmerald.surface, '#FFFFFF');
  assert.strictEqual(lightEmerald.border, '#E2E8F0');
  assert.strictEqual(lightEmerald.text, '#0F172A');
  assert.strictEqual(lightEmerald.textMuted, '#64748B');
  assert.strictEqual(lightEmerald.primary, '#059669');
  assert.strictEqual(lightEmerald.secondaryAccent, '#0F766E');

  // Exact School Absence Identity (4th Light Theme) palette
  const lightAbsence = getThemeTokens('light', 'school-absence');
  assert.strictEqual(lightAbsence.bg, '#F8FAFC');
  assert.strictEqual(lightAbsence.surface, '#FFFFFF');
  assert.strictEqual(lightAbsence.inner, '#F1F5F9');
  assert.strictEqual(lightAbsence.border, '#E2E8F0');
  assert.strictEqual(lightAbsence.text, '#0F172A');
  assert.strictEqual(lightAbsence.textSecondary, '#64748B');
  assert.strictEqual(lightAbsence.textMuted, '#94A3B8');
  assert.strictEqual(lightAbsence.primary, '#059669');
  assert.strictEqual(lightAbsence.secondaryAccent, '#0F766E');

  // Exact 5 KPI Gradients for School Absence Identity
  assert.strictEqual(SCHOOL_ABSENCE_KPI_GRADIENTS.length, 5);
  assert.deepStrictEqual(
    SCHOOL_ABSENCE_KPI_GRADIENTS.map((g) => g.tailwindClass),
    [
      'from-emerald-600 via-teal-600 to-cyan-700',
      'from-blue-600 via-indigo-600 to-violet-700',
      'from-amber-500 via-orange-600 to-rose-600',
      'from-sky-600 via-cyan-600 to-teal-700',
      'from-rose-600 via-pink-600 to-fuchsia-700',
    ]
  );

  // Exact Slate Emerald Dark palette
  const darkEmerald = getThemeTokens('dark', 'slate-emerald');
  assert.strictEqual(darkEmerald.bg, '#020617');
  assert.strictEqual(darkEmerald.surface, '#0F172A');
  assert.strictEqual(darkEmerald.inner, '#1E293B');
  assert.strictEqual(darkEmerald.border, '#1E293B');
  assert.strictEqual(darkEmerald.text, '#F1F5F9');
  assert.strictEqual(darkEmerald.textMuted, '#94A3B8');
  assert.strictEqual(darkEmerald.primary, '#34D399');
  assert.strictEqual(darkEmerald.secondaryAccent, '#2DD4BF');

  // Semantic colors remain distinct across Slate Emerald & School Absence themes
  for (const tokens of [lightEmerald, lightAbsence, darkEmerald]) {
    const semanticSet = new Set(Object.values(tokens.semantic));
    assert.strictEqual(semanticSet.size, 5, `Semantic colors must stay distinct in ${tokens.key}`);
  }

  // Existing Classic and Blue Trade palettes remain 100% preserved
  assert.strictEqual(THEME_TOKENS['light:classic'].primary, '#3156C9');
  assert.strictEqual(THEME_TOKENS['dark:classic'].bg, '#000000');
  assert.strictEqual(THEME_TOKENS['dark:classic'].primary, '#00D878');
  assert.strictEqual(THEME_TOKENS['light:blue-trade'].bg, '#F1F5FC');
  assert.strictEqual(THEME_TOKENS['dark:blue-trade'].bg, '#030914');

  // Safe normalization & dark-mode fallback for light-only school-absence
  assert.strictEqual(normalizeThemeMode(null), 'dark');
  assert.strictEqual(normalizeThemeMode('light'), 'light');
  assert.strictEqual(normalizeThemeStyle(null), 'classic');
  assert.strictEqual(normalizeThemeStyle('unknown'), 'classic');
  assert.strictEqual(normalizeThemeStyle('blue-trade'), 'blue-trade');
  assert.strictEqual(normalizeThemeStyle('slate-emerald'), 'slate-emerald');
  assert.strictEqual(normalizeThemeStyle('school-absence'), 'school-absence');
  assert.strictEqual(resolveThemeStyleForMode('light', 'school-absence'), 'school-absence');
  assert.strictEqual(resolveThemeStyleForMode('dark', 'school-absence'), 'slate-emerald');
  assert.strictEqual(getThemeTokens('dark', 'school-absence').key, 'dark:slate-emerald');
}

// 2. Verify SettingsView renders all 7 visual preview cards (4 Light + 3 Dark) and tracks active selection
console.log('Test 2: Render SettingsView with all 7 visual appearance previews...');
{
  const baseSettings: AppSettings = {
    schoolName: 'ثانوية داقوق للبنين',
    directorName: 'أ. مصطفى',
    examCommitteeHead: 'أ. سالم',
    city: 'كركوك',
    roundingRule: 'standard',
    maxScoreDefault: 100,
    passScoreDefault: 50,
    confirmPreviousTermEdits: true,
    theme: 'light',
    numeralStyle: 'western',
  };

  const lightHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(SettingsView, {
      settings: baseSettings,
      userRole: 'admin',
      theme: 'light',
      themeStyle: 'school-absence',
      onSelectAppearance: () => {},
    })
  );

  for (const label of [
    'الوضع النهاري (4 مظاهر)',
    'الوضع الليلي (3 مظاهر)',
    'نهاري كلاسيكي',
    'نهاري Blue Trade',
    'نهاري الزمردي',
    'هوية نظام الغيابات',
    'School Absence Identity',
    'داكن كلاسيكي',
    'داكن Blue Trade',
    'داكن الزمردي',
    'Slate Emerald',
  ]) {
    assert.ok(lightHtml.includes(label), `SettingsView must include "${label}"`);
  }

  assert.ok(
    lightHtml.includes('data-theme-option="light:school-absence"') &&
      lightHtml.includes('aria-pressed="true"'),
    'Selected Light School Absence Identity card must have aria-pressed="true"'
  );
  assert.ok(
    !lightHtml.includes('data-theme-option="dark:school-absence"'),
    'Dark Mode must not expose a school-absence option'
  );

  const darkHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(SettingsView, {
      settings: { ...baseSettings, theme: 'dark' },
      userRole: 'admin',
      theme: 'dark',
      themeStyle: 'slate-emerald',
      onSelectAppearance: () => {},
    })
  );

  const pressedMatches = darkHtml.match(/aria-pressed="true"/g) || [];
  assert.strictEqual(pressedMatches.length, 1, 'Exactly one appearance card must be marked active');
  assert.ok(
    darkHtml.includes('data-theme-option="dark:slate-emerald"'),
    'Dark Slate Emerald option card must render cleanly'
  );
}

// 3. Verify src/index.css Slate Emerald & School Absence blocks hygiene and preservation of Classic/Blue Trade/Print
console.log('Test 3: Verify src/index.css defines Slate Emerald & School Absence safely without [class*=...] leaks...');
{
  const css = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf-8');
  const marker = 'Slate Emerald (الهوية الزمردية)';
  const idx = css.indexOf(marker);
  assert.ok(idx > 0, 'Expected Slate Emerald CSS block in src/index.css');

  const absenceMarker = 'School Absence Identity (هوية نظام الغيابات)';
  const absenceIdx = css.indexOf(absenceMarker);
  assert.ok(absenceIdx > idx, 'Expected School Absence CSS block after Slate Emerald in src/index.css');

  const extendedThemesSection = css.slice(idx);
  assert.ok(
    !extendedThemesSection.includes('[class*='),
    'Extended theme CSS must strictly use exact [class~=...] selectors and avoid [class*=...]'
  );

  for (const required of [
    'html.light.slate-emerald',
    'html.dark.slate-emerald',
    'html.light.school-absence',
    '--app-bg: #F8FAFC',
    '--app-primary: #059669',
    '--app-accent: #0F766E',
    '--app-bg: #020617',
    '--app-surface: #0F172A',
    '--app-inner: #1E293B',
    '--app-primary: #34D399',
    '--app-accent: #2DD4BF',
    'html.light.slate-emerald .dashboard-warm',
    'html.slate-emerald body',
    'html.light.school-absence .dashboard-warm',
    'linear-gradient(135deg, #059669 0%, #0D9488 50%, #0E7490 100%)',
    'linear-gradient(135deg, #2563EB 0%, #4F46E5 50%, #6D28D9 100%)',
    'linear-gradient(135deg, #F59E0B 0%, #EA580C 50%, #E11D48 100%)',
    'linear-gradient(135deg, #0284C7 0%, #0891B2 50%, #0F766E 100%)',
    'linear-gradient(135deg, #E11D48 0%, #DB2777 50%, #A21CAF 100%)',
    'html.school-absence body',
  ]) {
    assert.ok(extendedThemesSection.includes(required), `Missing extended theme CSS rule/token: ${required}`);
  }
}

// 4. Verify App.tsx wires persistence and root class toggling for slate-emerald & school-absence
console.log('Test 4: Verify App.tsx persistence keys and theme root class toggles...');
{
  const appSource = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf-8');
  assert.ok(appSource.includes("root.classList.toggle('slate-emerald', themeStyle === 'slate-emerald')"));
  assert.ok(appSource.includes("root.classList.toggle('blue-trade', themeStyle === 'blue-trade')"));
  assert.ok(appSource.includes("root.classList.toggle('school-absence', theme === 'light' && themeStyle === 'school-absence')"));
  assert.strictEqual(THEME_STORAGE_KEYS.mode, 'school_app_theme');
  assert.strictEqual(THEME_STORAGE_KEYS.style, 'school_app_theme_style');
}

// 5. Verify centralized SCHOOL_ABSENCE_THEME tokens, --sa-* CSS vars, scoped data-sa-* rules & strict isolation
console.log('Test 5: Verify SCHOOL_ABSENCE_THEME centralization, 5 KPI gradients, 7 semantic families & strict isolation...');
{
  const kpiTones = ['emerald', 'blue', 'amber', 'sky', 'rose'] as const;
  assert.deepStrictEqual(Object.keys(SCHOOL_ABSENCE_THEME.kpiGradients), [...kpiTones]);
  assert.strictEqual(SCHOOL_ABSENCE_THEME.kpiGradients.emerald, SCHOOL_ABSENCE_KPI_GRADIENTS[0].cssGradient);
  assert.strictEqual(SCHOOL_ABSENCE_THEME.kpiGradients.blue, SCHOOL_ABSENCE_KPI_GRADIENTS[1].cssGradient);
  assert.strictEqual(SCHOOL_ABSENCE_THEME.kpiGradients.amber, SCHOOL_ABSENCE_KPI_GRADIENTS[2].cssGradient);
  assert.strictEqual(SCHOOL_ABSENCE_THEME.kpiGradients.sky, SCHOOL_ABSENCE_KPI_GRADIENTS[3].cssGradient);
  assert.strictEqual(SCHOOL_ABSENCE_THEME.kpiGradients.rose, SCHOOL_ABSENCE_KPI_GRADIENTS[4].cssGradient);

  const statTones = ['emerald', 'teal', 'blue', 'violet', 'amber', 'orange', 'rose'] as const;
  const requiredFields = ['bg', 'bgHover', 'border', 'text', 'iconBg', 'solid', 'solidHover'] as const;
  assert.deepStrictEqual(Object.keys(SCHOOL_ABSENCE_THEME.statuses), [...statTones]);

  const distinctBg = new Set<string>();
  const distinctText = new Set<string>();
  const distinctSolid = new Set<string>();
  for (const tone of statTones) {
    const entry = SCHOOL_ABSENCE_THEME.statuses[tone];
    for (const field of requiredFields) {
      assert.match(entry[field], /^#[0-9A-Fa-f]{6}$/, `SCHOOL_ABSENCE_THEME.statuses.${tone}.${field} must be a hex color`);
    }
    distinctBg.add(entry.bg.toUpperCase());
    distinctText.add(entry.text.toUpperCase());
    distinctSolid.add(entry.solid.toUpperCase());
  }
  assert.strictEqual(distinctBg.size, 7, 'All 7 semantic status backgrounds must be distinct');
  assert.strictEqual(distinctText.size, 7, 'All 7 semantic status text colors must be distinct');
  assert.strictEqual(distinctSolid.size, 7, 'All 7 semantic status solid colors must be distinct');

  const css = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf-8');
  for (const tone of kpiTones) {
    assert.ok(
      css.includes(`--sa-kpi-${tone}: ${SCHOOL_ABSENCE_THEME.kpiGradients[tone]};`),
      `src/index.css must mirror --sa-kpi-${tone}`
    );
  }
  for (const tone of statTones) {
    const entry = SCHOOL_ABSENCE_THEME.statuses[tone];
    assert.ok(css.includes(`--sa-${tone}-bg: ${entry.bg};`), `Missing --sa-${tone}-bg`);
    assert.ok(css.includes(`--sa-${tone}-bg-hover: ${entry.bgHover};`), `Missing --sa-${tone}-bg-hover`);
    assert.ok(css.includes(`--sa-${tone}-border: ${entry.border};`), `Missing --sa-${tone}-border`);
    assert.ok(css.includes(`--sa-${tone}-text: ${entry.text};`), `Missing --sa-${tone}-text`);
    assert.ok(css.includes(`--sa-${tone}-icon-bg: ${entry.iconBg};`), `Missing --sa-${tone}-icon-bg`);
    assert.ok(css.includes(`--sa-${tone}-solid: ${entry.solid};`), `Missing --sa-${tone}-solid`);
    assert.ok(css.includes(`--sa-${tone}-solid-hover: ${entry.solidHover};`), `Missing --sa-${tone}-solid-hover`);
  }

  for (const selector of [
    'html.light.school-absence [data-sa-kpi]',
    'html.light.school-absence [data-sa-stat]',
    'html.light.school-absence [data-sa-surface="panel"]',
    'html.light.school-absence [data-sa-surface="banner"]',
    'html.light.school-absence [data-sa-fluent-card="primary"]',
    'html.light.school-absence [data-sa-btn="primary"]',
    'html.light.school-absence [data-sa-badge="blue"]',
    'html.light.school-absence [data-sa-alert="info"]',
    'html.light.school-absence [data-sa-tone="amber"]',
    '[data-sa-print-paper="true"]',
    '--nav-active-bg: var(--sa-emerald-bg);',
  ]) {
    assert.ok(css.includes(selector), `Missing expected School Absence CSS rule/token: ${selector}`);
  }

  // Every selector line referencing data-sa- in src/index.css must be scoped strictly under School Absence or Slate Emerald (never classic/blue-trade)
  const allowedDataSaPrefixes = [
    'html.light.school-absence',
    'html.school-absence',
    'html.light.slate-emerald',
    'html.dark.slate-emerald',
    'html.slate-emerald',
  ];
  const dataSaLines = css
    .split('\n')
    .map((line, i) => ({ line: line.trim(), num: i + 1 }))
    .filter(({ line }) => line.includes('[data-sa-'));
  assert.ok(dataSaLines.length > 20, 'Expected comprehensive data-sa-* selector coverage');
  for (const { line, num } of dataSaLines) {
    assert.ok(
      allowedDataSaPrefixes.some((prefix) => line.startsWith(prefix)),
      `Line ${num} leaks [data-sa-*] outside School Absence / Slate Emerald: ${line}`
    );
    if (line.includes('[data-sa-kpi')) {
      assert.ok(
        line.startsWith('html.light.school-absence') || line.startsWith('html.school-absence'),
        `Line ${num} leaks [data-sa-kpi] outside School Absence: ${line}`
      );
    }
  }

  // Confirm other 6 themes stay untouched and no dark:school-absence or 5th light theme exists
  assert.strictEqual(Object.keys(THEME_TOKENS).length, 7);
  assert.ok(!css.includes('html.dark.school-absence'), 'Must not define a dark school-absence theme');
  assert.strictEqual(THEME_TOKENS['light:classic'].bg, '#F4F6FA');
  assert.strictEqual(THEME_TOKENS['light:blue-trade'].primary, '#2447D8');
  assert.strictEqual(THEME_TOKENS['light:slate-emerald'].semantic.danger, '#DC2626');
  assert.strictEqual(THEME_TOKENS['dark:classic'].surface, '#0D0D0D');
  assert.strictEqual(THEME_TOKENS['dark:blue-trade'].primary, '#315BFF');
  assert.strictEqual(THEME_TOKENS['dark:slate-emerald'].primary, '#34D399');
}

// 6. Verify Slate Emerald --sa-* mirroring, mapped legacy tokens, and alignment across the 4 audited views
console.log('Test 6: Verify Slate Emerald alignment across ActivityLogs, GeneralExemption, Teachers, and Subjects...');
{
  const css = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf-8');
  const extractBlock = (selector: string): string => {
    const start = css.indexOf(`${selector} {`);
    assert.ok(start >= 0, `Expected CSS block for ${selector}`);
    const end = css.indexOf('\n}', start);
    assert.ok(end > start, `Expected closing brace for ${selector}`);
    return css.slice(start, end);
  };

  for (const selector of ['html.light.slate-emerald', 'html.dark.slate-emerald']) {
    const block = extractBlock(selector);
    for (const varName of [
      '--sa-bg:',
      '--sa-surface:',
      '--sa-on-emerald:',
      '--sa-blue-bg:',
      '--sa-amber-text:',
      '--sa-rose-solid:',
      '--sa-teal-bg:',
      '--sa-emerald-bg:',
    ]) {
      assert.ok(block.includes(varName), `Missing ${varName} inside ${selector}`);
    }
  }

  for (const mappedToken of [
    'border-[#5B8DEF]',
    'border-[#B8C7E2]',
    'bg-[#FCFDFF]',
    'bg-[#111C2A]/75',
    'dark:bg-[#E35D6A]/10',
    'dark:bg-[#D69B42]/10',
    'dark:placeholder:text-[#A3A3A3]/70',
    'dark:placeholder:text-[#666666]',
    'dark:bg-[#E35D6A]',
    'dark:hover:bg-[#CE4A57]',
  ]) {
    assert.ok(css.includes(`[class~="${mappedToken}"]`), `Missing exact CSS mapping for ${mappedToken}`);
  }

  const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf-8');

  const logsSrc = read('src/components/ActivityLogs/SystemActivityLogsView.tsx');
  for (const marker of ['data-sa-surface="banner"', 'data-sa-surface="panel"', 'data-sa-badge="blue"', 'data-sa-badge="neutral"', 'data-sa-row-hover="true"', 'data-sa-kpi="blue"', 'data-sa-kpi="emerald"', 'data-sa-kpi="amber"', 'data-sa-kpi="rose"', 'data-sa-kpi-icon="true"']) {
    assert.ok(logsSrc.includes(marker), `SystemActivityLogsView missing ${marker}`);
  }

  const exemptionSrc = read('src/components/Exemption/GeneralExemptionPredictionView.tsx');
  for (const marker of ['data-sa-surface="banner"', 'data-sa-surface="sub"', 'data-sa-surface="panel"', 'data-sa-alert="danger"', 'data-sa-alert="info"', 'data-sa-tone="rose"', 'data-sa-row-hover="true"', 'data-sa-kpi="blue"', 'data-sa-kpi="emerald"', 'data-sa-kpi="rose"', 'data-sa-kpi="amber"', 'data-sa-kpi-icon="true"']) {
    assert.ok(exemptionSrc.includes(marker), `GeneralExemptionPredictionView missing ${marker}`);
  }
  const predictionKpiBlockStart = exemptionSrc.indexOf('ملخص توقعات الإعفاء العام للشعبة');
  const predictionKpiBlockEnd = exemptionSrc.indexOf('5. Status Filter Tabs', predictionKpiBlockStart);
  assert.ok(predictionKpiBlockStart > 0 && predictionKpiBlockEnd > predictionKpiBlockStart, 'Expected prediction KPI summary block');
  const predictionKpiBlock = exemptionSrc.slice(predictionKpiBlockStart, predictionKpiBlockEnd);
  assert.ok(!predictionKpiBlock.includes('data-sa-tone='), 'Prediction KPI gradient cards must not contain data-sa-tone overrides');
  assert.ok(!predictionKpiBlock.includes('data-sa-stat='), 'Prediction main KPI cards must use data-sa-kpi instead of data-sa-stat');

  const exemptionViewSrc = read('src/components/Exemption/ExemptionView.tsx');
  for (const marker of ['data-sa-kpi="blue"', 'data-sa-kpi="emerald"', 'data-sa-kpi="sky"', 'data-sa-kpi="amber"', 'data-sa-kpi-icon="true"']) {
    assert.ok(exemptionViewSrc.includes(marker), `ExemptionView missing ${marker}`);
  }

  const teachersSrc = read('src/components/Management/TeachersManagement.tsx');
  for (const marker of ['data-sa-surface="panel"', 'data-sa-alert="warning"', 'data-sa-alert="danger"', 'data-sa-alert="success"', 'accent-[#3156C9]', 'bg-white p-4 dark:bg-white']) {
    assert.ok(teachersSrc.includes(marker), `TeachersManagement missing ${marker}`);
  }
  const previewStart = teachersSrc.indexOf('key="teacher-preview-modal"');
  assert.ok(previewStart > 0, 'Expected teacher-preview-modal in TeachersManagement');
  const previewSnippet = teachersSrc.slice(previewStart, previewStart + 900);
  assert.ok(previewSnippet.includes('dark:bg-[#0D0D0D]'), 'Teacher preview modal must include dark:bg-[#0D0D0D]');
  assert.ok(previewSnippet.includes('dark:border-[#242424]'), 'Teacher preview modal must include dark:border-[#242424]');

  const subjectsSrc = read('src/components/Management/SubjectsManagement.tsx');
  for (const marker of ['data-sa-surface="banner"', 'data-sa-surface="panel"', 'data-sa-badge="teal"', 'data-sa-badge="blue"', 'data-sa-badge="success"', 'data-sa-alert="danger"', 'bg-[#3156C9]/10', 'data-sa-kpi={item.tone}', 'data-sa-kpi-icon="true"']) {
    assert.ok(subjectsSrc.includes(marker), `SubjectsManagement missing ${marker}`);
  }
  for (const forbidden of ['text-blue-600', 'hover:bg-blue-50', 'text-red-500', 'hover:bg-red-50']) {
    assert.ok(!subjectsSrc.includes(forbidden), `SubjectsManagement must not contain hardcoded ${forbidden}`);
  }
}

console.log('✅ All 7-Theme, Slate Emerald & School Absence Identity tests passed.');
