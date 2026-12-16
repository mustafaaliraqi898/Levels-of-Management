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
  THEME_APPEARANCE_OPTIONS,
  THEME_STORAGE_KEYS,
  THEME_TOKENS,
  getThemeTokens,
  normalizeThemeMode,
  normalizeThemeStyle,
} = await import('../theme/themeTokens');
const { SettingsView } = await import('../components/Settings/SettingsView');
import type { AppSettings } from '../types';

console.log('--- Running Slate Emerald & Six-Theme Appearance Tests ---');

// 1. Validate 6 theme options (3 Light + 3 Dark) and exact palette tokens
console.log('Test 1: Verify 6 appearance options (3 Light + 3 Dark) and exact Slate Emerald tokens...');
{
  assert.strictEqual(THEME_APPEARANCE_OPTIONS.length, 6, 'Must expose exactly 6 theme options');
  const lightOptions = THEME_APPEARANCE_OPTIONS.filter((o) => o.mode === 'light');
  const darkOptions = THEME_APPEARANCE_OPTIONS.filter((o) => o.mode === 'dark');
  assert.strictEqual(lightOptions.length, 3, 'Must expose 3 light theme options');
  assert.strictEqual(darkOptions.length, 3, 'Must expose 3 dark theme options');

  // Exact Slate Emerald Light palette
  const lightEmerald = getThemeTokens('light', 'slate-emerald');
  assert.strictEqual(lightEmerald.bg, '#F8FAFC');
  assert.strictEqual(lightEmerald.surface, '#FFFFFF');
  assert.strictEqual(lightEmerald.border, '#E2E8F0');
  assert.strictEqual(lightEmerald.text, '#0F172A');
  assert.strictEqual(lightEmerald.textMuted, '#64748B');
  assert.strictEqual(lightEmerald.primary, '#059669');
  assert.strictEqual(lightEmerald.secondaryAccent, '#0F766E');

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

  // Semantic colors remain distinct across both Slate Emerald modes
  for (const tokens of [lightEmerald, darkEmerald]) {
    const semanticSet = new Set(Object.values(tokens.semantic));
    assert.strictEqual(semanticSet.size, 5, `Semantic colors must stay distinct in ${tokens.key}`);
  }

  // Existing Classic and Blue Trade palettes remain 100% preserved
  assert.strictEqual(THEME_TOKENS['light:classic'].primary, '#3156C9');
  assert.strictEqual(THEME_TOKENS['dark:classic'].bg, '#000000');
  assert.strictEqual(THEME_TOKENS['dark:classic'].primary, '#00D878');
  assert.strictEqual(THEME_TOKENS['light:blue-trade'].bg, '#F1F5FC');
  assert.strictEqual(THEME_TOKENS['dark:blue-trade'].bg, '#030914');

  // Safe normalization & defaults
  assert.strictEqual(normalizeThemeMode(null), 'dark');
  assert.strictEqual(normalizeThemeMode('light'), 'light');
  assert.strictEqual(normalizeThemeStyle(null), 'classic');
  assert.strictEqual(normalizeThemeStyle('unknown'), 'classic');
  assert.strictEqual(normalizeThemeStyle('blue-trade'), 'blue-trade');
  assert.strictEqual(normalizeThemeStyle('slate-emerald'), 'slate-emerald');
}

// 2. Verify SettingsView renders all 6 visual preview cards and tracks active selection
console.log('Test 2: Render SettingsView with all 6 visual appearance previews...');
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
      themeStyle: 'slate-emerald',
      onSelectAppearance: () => {},
    })
  );

  for (const label of [
    'الوضع النهاري (3 مظاهر)',
    'الوضع الليلي (3 مظاهر)',
    'نهاري كلاسيكي',
    'نهاري Blue Trade',
    'نهاري الزمردي',
    'داكن كلاسيكي',
    'داكن Blue Trade',
    'داكن الزمردي',
    'Slate Emerald',
  ]) {
    assert.ok(lightHtml.includes(label), `SettingsView must include "${label}"`);
  }

  assert.ok(
    lightHtml.includes('data-theme-option="light:slate-emerald"') &&
      lightHtml.includes('aria-pressed="true"'),
    'Selected Light Slate Emerald card must have aria-pressed="true"'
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

// 3. Verify src/index.css Slate Emerald block hygiene and preservation of Classic/Blue Trade/Print
console.log('Test 3: Verify src/index.css defines Slate Emerald Light/Dark safely without [class*=...] leaks...');
{
  const css = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf-8');
  const marker = 'Slate Emerald (الهوية الزمردية)';
  const idx = css.indexOf(marker);
  assert.ok(idx > 0, 'Expected Slate Emerald CSS block in src/index.css');

  const slateEmeraldSection = css.slice(idx);
  assert.ok(
    !slateEmeraldSection.includes('[class*='),
    'Slate Emerald CSS must strictly use exact [class~=...] selectors and avoid [class*=...]'
  );

  for (const required of [
    'html.light.slate-emerald',
    'html.dark.slate-emerald',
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
  ]) {
    assert.ok(slateEmeraldSection.includes(required), `Missing Slate Emerald CSS rule/token: ${required}`);
  }
}

// 4. Verify App.tsx wires persistence and root class toggling for slate-emerald
console.log('Test 4: Verify App.tsx persistence keys and slate-emerald root class toggle...');
{
  const appSource = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf-8');
  assert.ok(appSource.includes("root.classList.toggle('slate-emerald', themeStyle === 'slate-emerald')"));
  assert.ok(appSource.includes("root.classList.toggle('blue-trade', themeStyle === 'blue-trade')"));
  assert.strictEqual(THEME_STORAGE_KEYS.mode, 'school_app_theme');
  assert.strictEqual(THEME_STORAGE_KEYS.style, 'school_app_theme_style');
}

console.log('✅ All Slate Emerald theme tests passed.');
