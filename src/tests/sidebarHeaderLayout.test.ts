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
const { SchoolLogo } = await import('../components/Common/SchoolLogo');
import type { AppSettings } from '../types';

console.log('--- Running Sidebar & Header Refinement Tests ---');

const baseSettings: AppSettings = {
  schoolName: 'إعدادية النور النموذجية',
  directorName: 'أ. محمد كريم',
  examCommitteeHead: 'أ. علي حسين',
  city: 'بغداد',
  roundingRule: 'standard',
  maxScoreDefault: 100,
  passScoreDefault: 50,
  confirmPreviousTermEdits: true,
  theme: 'dark',
  numeralStyle: 'western',
};

const customLogoDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// 1. Sidebar displays settings.schoolLogo cleanly in expanded and collapsed states
console.log('Test 1: Sidebar displays settings.schoolLogo with aspect-ratio preservation...');
{
  const expandedHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(Sidebar, {
      activeTab: 'dashboard',
      onSelectTab: () => {},
      settings: { ...baseSettings, schoolLogo: customLogoDataUrl },
      currentYearName: '2026-2027',
      isCollapsed: false,
      onToggleCollapse: () => {},
      theme: 'dark',
    })
  );
  assert.ok(expandedHtml.includes(`src="${customLogoDataUrl}"`), 'Sidebar must render live settings.schoolLogo');
  assert.ok(expandedHtml.includes('object-contain'), 'Logo image must use object-contain to prevent distortion');
  assert.ok(expandedHtml.includes(baseSettings.schoolName), 'Sidebar must display schoolName');

  const collapsedHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(Sidebar, {
      activeTab: 'dashboard',
      onSelectTab: () => {},
      settings: { ...baseSettings, schoolLogo: customLogoDataUrl },
      currentYearName: '2026-2027',
      isCollapsed: true,
      onToggleCollapse: () => {},
      theme: 'light',
    })
  );
  assert.ok(collapsedHtml.includes(`src="${customLogoDataUrl}"`), 'Collapsed sidebar must keep showing schoolLogo');
}

// 2. Sidebar falls back to School icon when schoolLogo is unset, and SchoolLogo resets error on logoUrl update
console.log('Test 2: Sidebar fallback icon when schoolLogo is missing & SchoolLogo error reset...');
{
  const noLogoHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(Sidebar, {
      activeTab: 'dashboard',
      onSelectTab: () => {},
      settings: { ...baseSettings, schoolLogo: undefined },
      currentYearName: '2026-2027',
      isCollapsed: false,
      onToggleCollapse: () => {},
      theme: 'dark',
    })
  );
  assert.ok(!noLogoHtml.includes('<img'), 'Sidebar must not render an <img> when schoolLogo is absent');
  assert.ok(
    noLogoHtml.includes(`aria-label="${baseSettings.schoolName}"`),
    'Sidebar must render the School icon fallback badge'
  );

  const logoSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/Common/SchoolLogo.tsx'),
    'utf-8'
  );
  assert.ok(
    logoSrc.includes('setHasError(false)') && logoSrc.includes('[logoUrl]'),
    'SchoolLogo must reset hasError when logoUrl updates'
  );

  // Direct fallback check on SchoolLogo component
  const fallbackMarkup = ReactDOMServer.renderToStaticMarkup(
    React.createElement(SchoolLogo, {
      logoUrl: '',
      schoolName: baseSettings.schoolName,
      fallbackIcon: React.createElement('span', { 'data-testid': 'fallback-school-icon' }, 'fallback'),
    })
  );
  assert.ok(fallbackMarkup.includes('data-testid="fallback-school-icon"'));
}

// 3. Header removes duplicate schoolName while keeping dashboard title & balanced alignment
console.log('Test 3: Top Header removes duplicate schoolName and keeps dashboard title centered...');
{
  const headerDarkHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(Header, {
      activeTab: 'dashboard',
      settings: { ...baseSettings, schoolLogo: customLogoDataUrl },
      currentYearName: '2026-2027',
      onToggleMobileMenu: () => {},
      updateAvailable: false,
      onOpenUpdate: () => {},
      theme: 'dark',
      onToggleTheme: () => {},
    })
  );
  assert.ok(
    !headerDarkHtml.includes(baseSettings.schoolName),
    'Header must NOT repeat schoolName anywhere'
  );
  assert.ok(
    headerDarkHtml.includes('لوحة التحكم والإحصائيات العامة'),
    'Header must still render the dashboard title'
  );

  const headerLightHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(Header, {
      activeTab: 'settings',
      settings: baseSettings,
      currentYearName: '2026-2027',
      onToggleMobileMenu: () => {},
      updateAvailable: false,
      onOpenUpdate: () => {},
      theme: 'light',
      onToggleTheme: () => {},
    })
  );
  assert.ok(!headerLightHtml.includes(baseSettings.schoolName));
  assert.ok(headerLightHtml.includes('إعدادات النظام والتقريب الحسابي'));
}

// 4. Academic year card emphasis, RTL layout, and dynamic year updates
console.log('Test 4: Academic year card prominence & dynamic updates...');
{
  const dom2026 = new JSDOM(
    ReactDOMServer.renderToStaticMarkup(
      React.createElement(Sidebar, {
        activeTab: 'dashboard',
        onSelectTab: () => {},
        settings: baseSettings,
        currentYearName: '2025-2026',
        isCollapsed: false,
        onToggleCollapse: () => {},
        theme: 'dark',
      })
    )
  );
  const card = dom2026.window.document.querySelector('[data-testid="sidebar-academic-year-card"]');
  const yearVal = dom2026.window.document.querySelector('[data-testid="sidebar-academic-year-value"]');
  assert.ok(card, 'Academic year card must render in expanded sidebar');
  assert.strictEqual(card?.getAttribute('dir'), 'rtl', 'Academic year card must explicitly support RTL');
  assert.ok(card?.textContent?.includes('العام الدراسي'));
  assert.strictEqual(yearVal?.textContent?.trim(), '2025-2026');
  assert.ok(
    yearVal?.className.includes('text-sm') && yearVal?.className.includes('font-black'),
    'Academic year value must have stronger visual hierarchy than the label'
  );

  // Switching currentYearName & numeralStyle reflects immediately
  const updatedHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(Sidebar, {
      activeTab: 'dashboard',
      onSelectTab: () => {},
      settings: { ...baseSettings, numeralStyle: 'arabic' },
      currentYearName: '2027-2028',
      isCollapsed: false,
      onToggleCollapse: () => {},
      theme: 'light',
    })
  );
  assert.ok(updatedHtml.includes('٢٠٢٧-٢٠٢٨'), 'Academic year card must reflect updated year & numeral style');
}

// 5. Preserve theme tokens (dark/light/blue-trade) & sidebar menu group order
console.log('Test 5: Theme tokens & sidebar menu ordering preserved...');
{
  const sidebarSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/Sidebar.tsx'), 'utf-8');
  const headerSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/Header.tsx'), 'utf-8');

  assert.ok(sidebarSrc.includes('dark:bg-[#000000]') && sidebarSrc.includes('dark:bg-[#0D0D0D]'));
  assert.ok(sidebarSrc.includes('dark:border-[#242424]') && sidebarSrc.includes('dark:text-[#00D878]'));
  assert.ok(headerSrc.includes('dark:bg-[#0D0D0D]/95') && headerSrc.includes('border-[#DCE3ED]'));

  // Verify menu group order did not shift
  const groupIndices = [
    sidebarSrc.indexOf("id: 'main'"),
    sidebarSrc.indexOf("id: 'school_management'"),
    sidebarSrc.indexOf("id: 'grades_results'"),
    sidebarSrc.indexOf("id: 'reports_cards'"),
    sidebarSrc.indexOf("id: 'student_affairs'"),
    sidebarSrc.indexOf("id: 'system_security'"),
  ];
  for (let i = 1; i < groupIndices.length; i++) {
    assert.ok(groupIndices[i] > groupIndices[i - 1], 'Sidebar menu groups order must remain intact');
  }
}

// 6. Top Bar unified 36px (h-9) element heights & Quick Backup button removal
console.log('Test 6: Top Bar uniform 36px height across all items & Quick Backup removal...');
{
  for (const mode of ['dark', 'light'] as const) {
    const renderedHeader = ReactDOMServer.renderToStaticMarkup(
      React.createElement(Header, {
        activeTab: 'dashboard',
        settings: { ...baseSettings, theme: mode },
        currentYearName: '2026-2027',
        onToggleMobileMenu: () => {},
      updateAvailable: false,
      onOpenUpdate: () => {},
        theme: mode,
        onToggleTheme: () => {},
        currentUser: { id: 'admin-1', username: 'admin', role: 'admin' },
        onOpenAccountSettings: () => {},
        onLogout: () => {},
      })
    );

    // Quick backup button must be completely removed
    assert.ok(
      !renderedHeader.includes('حفظ نسخة احتياطية'),
      `Quick backup button text must not exist in ${mode} mode Header`
    );
    assert.ok(
      !renderedHeader.includes('تنزيل نسخة احتياطية سريعة'),
      `Quick backup button tooltip must not exist in ${mode} mode Header`
    );

    const headerDom = new JSDOM(renderedHeader);
    const doc = headerDom.window.document;
    const itemTestIds = [
      'topbar-offline-badge',
      'topbar-clock',
      'topbar-notifications-button',
      'topbar-theme-toggle',
      'topbar-user-button',
      'topbar-logout-button',
    ];
    for (const testId of itemTestIds) {
      const el = doc.querySelector(`[data-testid="${testId}"]`);
      assert.ok(el, `${testId} must render in ${mode} mode Header`);
      assert.ok(
        el.className.includes('h-9'),
        `${testId} must enforce uniform 36px height (h-9) in ${mode} mode, got: ${el.className}`
      );
      assert.ok(
        el.className.includes('rounded-[10px]'),
        `${testId} must share uniform rounded-[10px] radius`
      );
    }

    const mobileMenuBtn = doc.querySelector('[aria-label="القائمة الجانبية"]');
    assert.ok(mobileMenuBtn?.className.includes('h-9'), 'Mobile menu button must also use h-9');
  }

  // BackupRestoreView & Sidebar backup navigation remain intact
  const backupViewSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/Backup/BackupRestoreView.tsx'),
    'utf-8'
  );
  const sidebarSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/Sidebar.tsx'),
    'utf-8'
  );
  assert.ok(backupViewSrc.includes('يتم حفظ نسخة احتياطية تلقائياً عند كل إغلاق للبرنامج'));
  assert.ok(sidebarSrc.includes("id: 'backup'"));
}

// 7. Sidebar omits bottom Current User Card while preserving role filtering, Footer, and Top Bar user controls
console.log('Test 7: Sidebar omits bottom Current User Card while preserving role filtering, Footer, and Top Bar...');
{
  const adminUser = { id: 'admin-1', username: 'admin', role: 'admin' as const };
  const normalUser = { id: 'user-1', username: 'viewer', role: 'user' as const };

  for (const mode of ['dark', 'light'] as const) {
    for (const isCollapsed of [false, true]) {
      const html = ReactDOMServer.renderToStaticMarkup(
        React.createElement(Sidebar, {
          activeTab: 'dashboard',
          onSelectTab: () => {},
          settings: { ...baseSettings, theme: mode },
          currentYearName: '2026-2027',
          isCollapsed,
          onToggleCollapse: () => {},
          currentUser: adminUser,
          theme: mode,
        })
      );

      assert.ok(!html.includes('مدير النظام'), `Sidebar must not render role subtitle in ${mode}/collapsed=${isCollapsed}`);
      assert.ok(!html.includes('مدير كامل'), `Sidebar must not render full-admin badge in ${mode}/collapsed=${isCollapsed}`);
      assert.ok(!html.includes('>حسابي<'), `Sidebar must not render حسابي button in ${mode}/collapsed=${isCollapsed}`);
      assert.ok(!html.includes('>خروج<'), `Sidebar must not render خروج button in ${mode}/collapsed=${isCollapsed}`);
      assert.ok(!html.includes('انقر لفتح حسابي'), `Sidebar must not render collapsed account tooltip in ${mode}/collapsed=${isCollapsed}`);
      assert.ok(!html.includes('title="حسابي"'), `Sidebar must not render collapsed account icon button in ${mode}/collapsed=${isCollapsed}`);

      // Role filtering & Sidebar Footer must remain intact
      assert.ok(html.includes('إدارة حسابات المدرسين'), 'Admin user must still see teachers_management link');
      assert.ok(html.includes('جميع الحقوق محفوظة © 2026'), 'Sidebar footer copyright must remain intact');
      assert.ok(html.includes('v1.1.7'), 'Sidebar footer version must remain intact');
    }
  }

  const viewerHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(Sidebar, {
      activeTab: 'dashboard',
      onSelectTab: () => {},
      settings: baseSettings,
      currentYearName: '2026-2027',
      isCollapsed: false,
      onToggleCollapse: () => {},
      currentUser: normalUser,
      theme: 'light',
    })
  );
  assert.ok(!viewerHtml.includes('إدارة حسابات المدرسين'), 'Non-admin user must still hide teachers_management link');
  assert.ok(!viewerHtml.includes('معاينة فقط'), 'Sidebar must not render viewer user card badge');

  // Top Bar still keeps user info, badge, account button, and logout button
  const headerHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(Header, {
      activeTab: 'dashboard',
      settings: baseSettings,
      currentYearName: '2026-2027',
      onToggleMobileMenu: () => {},
      updateAvailable: false,
      onOpenUpdate: () => {},
      theme: 'light',
      onToggleTheme: () => {},
      currentUser: adminUser,
      onOpenAccountSettings: () => {},
      onLogout: () => {},
    })
  );
  assert.ok(headerHtml.includes('admin') && headerHtml.includes('مدير كامل'));
  assert.ok(headerHtml.includes('topbar-user-button') && headerHtml.includes('topbar-logout-button'));
}

console.log('✅ All Sidebar & Header refinement tests PASSED!');
