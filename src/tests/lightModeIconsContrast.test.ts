import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { JSDOM } from 'jsdom';

const memStore: Record<string, string> = {};
if (typeof (globalThis as any).__APP_VERSION__ === 'undefined') {
  (globalThis as any).__APP_VERSION__ = '1.1.7';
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

const { Sidebar } = await import('../components/Sidebar');
const { Header } = await import('../components/Header');
const { NotificationBell } = await import('../components/Common/NotificationBell');
const { FluentAlert, FluentBadge, FluentButton } = await import('../components/Common/FluentUI');
const { SettingsView } = await import('../components/Settings/SettingsView');
const { DashboardView } = await import('../components/Dashboard/DashboardView');
import type { AppSettings, SystemNotification } from '../types';

function collectTsxFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsxFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      results.push(full);
    }
  }
  return results;
}

console.log('--- Running Light Mode Icons & Contrast Tests ---');

// 1. Validate index.css Blue Trade selector hygiene (exact class tokens, no substring leaks)
console.log('Test 1: Verify src/index.css uses exact class selectors and preserves translucent icon surfaces...');
{
  const css = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf-8');

  const darkBlueTradeStart = css.indexOf('html.dark.blue-trade [class');
  const printStart = css.indexOf('@media print', darkBlueTradeStart);
  assert.ok(darkBlueTradeStart !== -1 && printStart > darkBlueTradeStart, 'Blue Trade CSS sections must exist');

  const blueTradeSection = css.slice(darkBlueTradeStart, printStart);
  assert.ok(
    !blueTradeSection.includes('[class*='),
    'Blue Trade CSS must never use substring [class*=...] selectors that break translucent /hover/dark icon classes'
  );

  // Verify translucent icon containers remain soft rgba in Light Blue Trade
  for (const token of [
    '[class~="bg-[#3156C9]/8"]',
    '[class~="bg-[#3156C9]/10"]',
    '[class~="bg-[#3156C9]/12"]',
    '[class~="bg-[#3156C9]/15"]',
  ]) {
    assert.ok(blueTradeSection.includes(token), `Missing Light Blue Trade translucent token: ${token}`);
  }

  // Verify hover/group-hover/focus selectors strictly attach pseudo-classes
  const hoverLines = blueTradeSection
    .split('\n')
    .filter((line) => line.includes('hover:') || line.includes('focus:'));
  assert.ok(hoverLines.length > 0, 'Expected scoped hover/focus rules in Blue Trade CSS');
  for (const line of hoverLines) {
    const hasPseudo =
      line.includes(':hover') ||
      line.includes('.group:hover') ||
      line.includes(':focus') ||
      line.includes(':focus-within');
    assert.ok(hasPseudo, `Hover/focus token rule missing pseudo-class scope: ${line}`);
  }

  // Verify Dark Blue Trade translucent emerald icon surfaces are remapped cleanly
  for (const token of [
    '[class~="dark:bg-[#00D878]/10"]',
    '[class~="dark:bg-[#00D878]/12"]',
    '[class~="dark:bg-[#00D878]/15"]',
  ]) {
    assert.ok(blueTradeSection.includes(token), `Missing Dark Blue Trade translucent token: ${token}`);
  }
}

// 2. Scan all TSX components to guarantee no unprefixed dark surfaces or legacy navy hover remnants
console.log('Test 2: Scan all TSX components for unprefixed dark tokens & legacy navy classes...');
{
  const dirs = [
    path.join(process.cwd(), 'src/components'),
    path.join(process.cwd(), 'src/teacher-portal'),
  ];
  const files = dirs.flatMap((d) => (fs.existsSync(d) ? collectTsxFiles(d) : []));
  assert.ok(files.length > 20, 'Expected to scan component TSX files');

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf-8');
    const rel = path.relative(process.cwd(), file);

    assert.ok(
      !content.includes('dark:hover:bg-[#26364B]'),
      `Legacy navy hover token found in ${rel}`
    );

    const lines = content.split('\n');
    lines.forEach((line, idx) => {
      // Ignore intentional dark theme variables / style maps where dark mode is handled explicitly
      if (/(?<!dark:)(?<!:)bg-\[#0D0D0D\]/.test(line)) {
        assert.fail(`Unprefixed bg-[#0D0D0D] found at ${rel}:${idx + 1}: ${line.trim()}`);
      }
      if (/(?<!dark:)(?<!:)border-\[#242424\]/.test(line)) {
        assert.fail(`Unprefixed border-[#242424] found at ${rel}:${idx + 1}: ${line.trim()}`);
      }
      if (/(?<!dark:)(?<!:)text-\[#00D878\]/.test(line)) {
        const contextWindow = lines.slice(Math.max(0, idx - 12), idx + 1).join('\n');
        if (!contextWindow.includes("theme === 'dark'")) {
          assert.fail(`Unprefixed text-[#00D878] outside dark branch at ${rel}:${idx + 1}: ${line.trim()}`);
        }
      }
    });
  }
}

// 3. Verify Light Mode explicit icon/contrast classes in updated critical screens
console.log('Test 3: Verify Light Mode icon contrast classes across updated views...');
{
  const mustIncludePatterns: Array<{ file: string; snippet: string }> = [
    { file: 'src/components/Management/TeachersManagement.tsx', snippet: 'text-[#334155] dark:text-[#A3A3A3]' },
    { file: 'src/components/Settings/SettingsView.tsx', snippet: 'text-[#3156C9] dark:text-[#00D878]' },
    { file: 'src/components/Settings/UpdatesSettingsSection.tsx', snippet: 'text-[#3156C9] dark:text-[#00D878]' },
    { file: 'src/components/GradeEntry/GradeEntryView.tsx', snippet: 'text-[#3156C9] dark:text-[#00D878]' },
    { file: 'src/components/Exemption/ExemptionView.tsx', snippet: 'text-[#3156C9] dark:text-[#00D878]' },
    { file: 'src/components/Updates/UpdateNotificationModal.tsx', snippet: 'text-[#3156C9] dark:text-[#00D878]' },
    { file: 'src/components/TeacherGradeRecord/TeacherGradeRecordDesigner.tsx', snippet: 'text-[#334155] dark:text-[#A3A3A3]' },
    { file: 'src/components/Management/StudentsManagement.tsx', snippet: 'bg-[#1E293B] dark:bg-[#151515]' },
  ];

  for (const check of mustIncludePatterns) {
    const content = fs.readFileSync(path.join(process.cwd(), check.file), 'utf-8');
    assert.ok(
      content.includes(check.snippet),
      `Expected Light/Dark paired icon/surface token "${check.snippet}" in ${check.file}`
    );
  }
}

// 4. Verify React SSR markup across Light <-> Dark toggling (Classic & Blue Trade)
console.log('Test 4: Render core navigation, cards, notifications, settings, and UI primitives across Light/Dark toggles...');
{
  const baseSettings: AppSettings = {
    schoolName: 'ثانوية المعرفة النموذجية',
    directorName: 'أ. سالم فؤاد',
    examCommitteeHead: 'أ. نبيل جاسم',
    city: 'بغداد',
    roundingRule: 'standard',
    maxScoreDefault: 100,
    passScoreDefault: 50,
    confirmPreviousTermEdits: true,
    theme: 'light',
    numeralStyle: 'western',
  };

  const sampleNotifications: SystemNotification[] = [
    {
      id: 'n-1',
      issueKey: 'test-light-icons',
      title: 'تنبيه تجريبي',
      message: 'اختبار تباين أيقونات الإشعارات في الوضع النهاري',
      severity: 'info',
      targetTab: 'settings',
      isRead: false,
      fingerprint: 'fp-test-1',
      createdAt: '2026-12-12T10:00:00.000Z',
      updatedAt: '2026-12-12T10:00:00.000Z',
    },
  ];

  const sequence: Array<{ theme: 'dark' | 'light'; style: 'classic' | 'blue-trade' }> = [
    { theme: 'dark', style: 'classic' },
    { theme: 'light', style: 'classic' },
    { theme: 'dark', style: 'blue-trade' },
    { theme: 'light', style: 'blue-trade' },
    { theme: 'light', style: 'classic' },
  ];

  for (const step of sequence) {
    const settingsForStep: AppSettings = {
      ...baseSettings,
      theme: step.theme,
    };

    const sidebarHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(Sidebar, {
        activeTab: 'dashboard',
        onSelectTab: () => {},
        settings: settingsForStep,
        currentYearName: '2026-2027',
        isCollapsed: false,
        onToggleCollapse: () => {},
        theme: step.theme,
      })
    );
    assert.ok(sidebarHtml.includes('app-nav-sidebar'), 'Sidebar renders floating nav shell class');
    assert.ok(sidebarHtml.includes('app-nav-active-pill'), 'Sidebar active tab renders semantic active pill class');
    const navCss = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf-8');
    assert.ok(navCss.includes('--nav-active-bg: #E2F0E8;'), 'Light Mode active nav pill token must be soft green #E2F0E8');
    assert.ok(navCss.includes('--nav-active-bg: #138748;'), 'Dark Mode active nav pill token must be emerald #138748');
    assert.ok(navCss.includes('--nav-surface: #1F2120;'), 'Dark Mode floating nav surface token must be charcoal #1F2120');

    const headerHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(Header, {
        activeTab: 'dashboard',
        settings: settingsForStep,
        currentYearName: '2026-2027',
        onToggleMobileMenu: () => {},
        updateAvailable: false,
        onOpenUpdate: () => {},
        theme: step.theme,
        onToggleTheme: () => {},
        currentUser: { id: 'admin-1', username: 'admin', role: 'admin' },
        onOpenAccountSettings: () => {},
        onLogout: () => {},
      })
    );
    assert.ok(headerHtml.includes('topbar-theme-toggle'));

    const bellHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(NotificationBell, {
        updateAvailable: false,
        onOpenUpdate: () => {},
      })
    );
    assert.ok(bellHtml.includes('text-[#94A3B8] dark:text-[#525252]'));
    assert.ok(bellHtml.includes('bg-[#EDF1F7] dark:bg-[#080808]'));

    const settingsHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(SettingsView, {
        settings: settingsForStep,
        userRole: 'admin',
        theme: step.theme,
        themeStyle: step.style,
        onSelectAppearance: () => {},
      })
    );
    assert.ok(settingsHtml.includes('text-[#3156C9] dark:text-[#00D878]'));
    assert.ok(settingsHtml.includes('text-[#64748B] dark:text-[#A3A3A3]'));

    const dashboardHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(DashboardView, {
        academicYears: [{ id: 'y1', name: '2026-2027', isCurrent: true }],
        classes: [],
        sections: [],
        subjects: [],
        students: [],
        grades: {},
        settings: settingsForStep,
        onNavigate: () => {},
      })
    );
    assert.ok(dashboardHtml.includes('dashboard-kpi-icon'));

    const primitivesHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(
        'div',
        null,
        React.createElement(FluentBadge, { tone: 'blue', children: 'معلومات' }),
        React.createElement(FluentBadge, { tone: 'success', children: 'نجاح' }),
        React.createElement(FluentAlert, { tone: 'info', title: 'تنبيه', children: 'محتوى التنبيه' }),
        React.createElement(FluentButton, { variant: 'secondary' }, 'زر ثانوي')
      )
    );
    assert.ok(primitivesHtml.includes('bg-[#3156C9]/10') && primitivesHtml.includes('text-[#3156C9]'));
  }
}

console.log('✅ All Light Mode Icons & Contrast Tests PASSED!');
