import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';

const memStore: Record<string, string> = {};
if (typeof (globalThis as any).__APP_VERSION__ === 'undefined') {
  (globalThis as any).__APP_VERSION__ = '1.1.9';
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
  (globalThis as any).requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 0) as unknown as number;
}
if (typeof globalThis.cancelAnimationFrame === 'undefined') {
  (globalThis as any).cancelAnimationFrame = (id: number) => clearTimeout(id);
}

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost:3000/',
});
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).HTMLElement = dom.window.HTMLElement;
(globalThis as any).Element = dom.window.Element;
(globalThis as any).Node = dom.window.Node;
(globalThis as any).Event = dom.window.Event;
(globalThis as any).MouseEvent = dom.window.MouseEvent;
(globalThis as any).getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
Object.defineProperty(globalThis, 'navigator', {
  value: dom.window.navigator,
  configurable: true,
});
(globalThis as any).ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};
if (!dom.window.matchMedia) {
  dom.window.matchMedia = (() => ({
    matches: false,
    media: '',
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as any;
}
(globalThis as any).matchMedia = dom.window.matchMedia;
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
if (typeof dom.window.Element.prototype.scrollIntoView === 'undefined') {
  dom.window.Element.prototype.scrollIntoView = () => {};
}

const { DashboardView } = await import('../components/Dashboard/DashboardView');
const { buildGradeKey } = await import('../services/storage');
import type { AcademicYear, AppSettings, GradeRecord, SchoolClass, Section, Student, Subject } from '../types';

console.log('--- Running Dashboard Class Cards Light Mode Visual & Regression Tests ---');

const academicYear: AcademicYear = { id: 'ay-2026', name: '2026-2027', isCurrent: true };

const classes: SchoolClass[] = [
  { id: 'c1', name: 'الأول المتوسط', stage: 'متوسط', classType: 'non_final', order: 1, academicYearId: 'ay-2026' },
  { id: 'c2', name: 'الرابع العلمي', stage: 'إعدادي', classType: 'non_final', order: 2, academicYearId: 'ay-2026' },
  { id: 'c3', name: 'الخامس العلمي', stage: 'إعدادي', classType: 'non_final', order: 3, academicYearId: 'ay-2026' },
  { id: 'c4', name: 'السادس العلمي', stage: 'إعدادي', classType: 'final', order: 4, academicYearId: 'ay-2026' },
];

const sections: Section[] = [
  { id: 'sec-1a', classId: 'c1', name: 'أ' },
  { id: 'sec-2a', classId: 'c2', name: 'أ' },
  { id: 'sec-3a', classId: 'c3', name: 'أ' },
  { id: 'sec-4a', classId: 'c4', name: 'أ' },
];

const subjects: Subject[] = [
  { id: 'sub-1', classId: 'c1', name: 'اللغة العربية', maxScore: 100, passScore: 50, order: 1 },
  { id: 'sub-2', classId: 'c2', name: 'الرياضيات', maxScore: 100, passScore: 50, order: 1 },
  { id: 'sub-3', classId: 'c3', name: 'الفيزياء', maxScore: 100, passScore: 50, order: 1 },
  // c4 intentionally has no subjects -> 'لا توجد بيانات'
];

const students: Student[] = [
  { id: 's1', name: 'أحمد علي', seatNumber: 1, academicYearId: 'ay-2026', classId: 'c1', sectionId: 'sec-1a' },
  { id: 's2', name: 'سارة حسن', seatNumber: 2, academicYearId: 'ay-2026', classId: 'c2', sectionId: 'sec-2a' },
  { id: 's3', name: 'ياسر كريم', seatNumber: 3, academicYearId: 'ay-2026', classId: 'c2', sectionId: 'sec-2a' },
  { id: 's4', name: 'زينب جاسم', seatNumber: 4, academicYearId: 'ay-2026', classId: 'c3', sectionId: 'sec-3a' },
  { id: 's5', name: 'مريم طارق', seatNumber: 5, academicYearId: 'ay-2026', classId: 'c4', sectionId: 'sec-4a' },
];

const emptyGradeFields = {
  term1Score: null,
  midtermScore: null,
  term2Score: null,
  termYearlyScore: null,
  finalExamScore: null,
  finalScore: null,
  secondRoundScore: null,
  secondRoundFinalScore: null,
  status: null,
  lastUpdated: '2026-12-13T00:00:00.000Z',
} as const;

const grades: Record<string, GradeRecord> = {
  // c1 complete in term1 (1/1 -> 100%), empty in midterm (0/1 -> 0%)
  [buildGradeKey('ay-2026', 'c1', 'sec-1a', 'sub-1', 's1')]: {
    id: 'g1',
    academicYearId: 'ay-2026',
    classId: 'c1',
    sectionId: 'sec-1a',
    subjectId: 'sub-1',
    studentId: 's1',
    ...emptyGradeFields,
    term1Score: 88,
  },
  // c2 partial in term1 (1/2 -> 50%)
  [buildGradeKey('ay-2026', 'c2', 'sec-2a', 'sub-2', 's2')]: {
    id: 'g2',
    academicYearId: 'ay-2026',
    classId: 'c2',
    sectionId: 'sec-2a',
    subjectId: 'sub-2',
    studentId: 's2',
    ...emptyGradeFields,
    term1Score: 76,
    midtermScore: 80,
  },
  // c3 incomplete in term1 (0/1 -> 0%)
  [buildGradeKey('ay-2026', 'c3', 'sec-3a', 'sub-3', 's4')]: {
    id: 'g3',
    academicYearId: 'ay-2026',
    classId: 'c3',
    sectionId: 'sec-3a',
    subjectId: 'sub-3',
    studentId: 's4',
    ...emptyGradeFields,
    midtermScore: 95,
  },
};

const baseSettings: AppSettings = {
  schoolName: 'ثانوية التميز النموذجية',
  directorName: 'المدير',
  examCommitteeHead: 'رئيس اللجنة',
  city: 'بغداد',
  roundingRule: 'standard',
  maxScoreDefault: 100,
  passScoreDefault: 50,
  confirmPreviousTermEdits: true,
  theme: 'light',
  numeralStyle: 'western',
};

// 1. Static source check: no per-class rainbow card maps or decorative circles on individual class cards, and Dark Mode classes preserved
console.log('Test 1: Verify unified Light Mode tokens and preserved Dark Mode classes in DashboardView.tsx...');
{
  const source = fs.readFileSync(path.join(process.cwd(), 'src/components/Dashboard/DashboardView.tsx'), 'utf-8');

  for (const legacyToken of ['CLASS_CARD_THEMES', 'PINNED_CLASS_THEME_RULES', '#E8F1FE', '#E6F6EE', '#F0EBFF', 'bg-gradient-to']) {
    assert.ok(!source.includes(legacyToken), `DashboardView must not include legacy rainbow/gradient token: ${legacyToken}`);
  }

  for (const requiredToken of [
    'UNIFIED_CLASS_CARD_THEME',
    'border-[#E2E8F0] bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)]',
    'dark:border-[#242424] dark:bg-[#0D0D0D] dark:shadow-[0_6px_18px_rgba(0,0,0,0.28)]',
    'dark:hover:bg-[#151515]',
    'dark:bg-[#080808]',
    'bg-[#DCFCE7] text-[#15803D]',
    'bg-[#FEF3C7] text-[#B45309]',
    'bg-[#FEE2E2] text-[#B91C1C]',
    'bg-[#F1F5F9] text-[#64748B]',
    'dark:bg-[#00D878]/12 dark:text-[#00D878]',
    'dark:bg-[#D69B42]/12 dark:text-amber-400',
    'dark:bg-[#E35D6A]/12 dark:text-rose-400',
    'اكتمال رصد الدرجات',
    'grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-2',
  ]) {
    assert.ok(source.includes(requiredToken), `Missing expected Light/Dark token in DashboardView.tsx: ${requiredToken}`);
  }
}

// 2. Render SSR and inspect parsed DOM nodes for all 4 completion statuses
console.log('Test 2: Inspect all 4 class card states, unified stat boxes, and status badges in DOM...');
{
  const html = ReactDOMServer.renderToStaticMarkup(
    React.createElement(DashboardView, {
      academicYears: [academicYear],
      classes,
      sections,
      subjects,
      students,
      grades,
      settings: baseSettings,
      onNavigate: () => {},
    })
  );

  const parsed = new JSDOM(`<!doctype html><html><body>${html}</body></html>`);
  const doc = parsed.window.document;

  const cards = Array.from(doc.querySelectorAll('[data-class-completion-card]'));
  assert.equal(cards.length, 4, 'Should render all 4 class completion cards');

  for (const card of cards) {
    const cls = card.getAttribute('class') || '';
    assert.ok(cls.includes('bg-white'), 'Every class card must use unified bg-white in Light Mode');
    assert.ok(cls.includes('border-[#E2E8F0]'), 'Every class card must use border-[#E2E8F0] in Light Mode');
    assert.ok(cls.includes('dark:bg-[#0D0D0D]'), 'Every class card must preserve dark:bg-[#0D0D0D]');
    assert.ok(cls.includes('dark:border-[#242424]'), 'Every class card must preserve dark:border-[#242424]');
    assert.ok(!cls.includes('app-card-surface'), 'Individual class cards must not carry decorative .app-card-surface circles');

    const statBoxes = Array.from(card.querySelectorAll('[data-class-stat-box]'));
    assert.equal(statBoxes.length, 3, 'Each card must contain 3 stat boxes (sections, students, subjects)');
    for (const box of statBoxes) {
      const boxCls = box.getAttribute('class') || '';
      assert.ok(boxCls.includes('bg-[#F8FAFC]'), 'Stat box must use neutral bg-[#F8FAFC] in Light Mode');
      assert.ok(boxCls.includes('border-[#E2E8F0]'), 'Stat box must use border-[#E2E8F0] in Light Mode');
      assert.ok(boxCls.includes('dark:bg-[#080808]'), 'Stat box must preserve dark:bg-[#080808]');
      assert.ok(boxCls.includes('dark:border-[#242424]'), 'Stat box must preserve dark:border-[#242424]');
      const svg = box.querySelector('svg');
      assert.ok(svg, 'Stat box must render unified Lucide icon');
      const svgCls = svg?.getAttribute('class') || '';
      assert.ok(svgCls.includes('h-4 w-4'), 'Stat box icon must use unified size h-4 w-4');
      assert.ok(svgCls.includes('text-[#64748B]'), 'Stat box icon must use unified calm slate color in Light Mode');
      assert.ok(svgCls.includes('dark:text-[#00D878]'), 'Stat box icon must preserve dark:text-[#00D878]');
    }
  }

  // Verify exact badge & progress bar colors per status
  const expectations: Array<{
    classId: string;
    label: string;
    badgeClasses: string[];
    fillClasses: string[];
  }> = [
    {
      classId: 'c1',
      label: 'مكتمل',
      badgeClasses: ['bg-[#DCFCE7]', 'text-[#15803D]', 'dark:bg-[#00D878]/12', 'dark:text-[#00D878]'],
      fillClasses: ['bg-[#16A34A]', 'dark:bg-[#00D878]'],
    },
    {
      classId: 'c2',
      label: 'قيد الإنجاز',
      badgeClasses: ['bg-[#FEF3C7]', 'text-[#B45309]', 'dark:bg-[#D69B42]/12', 'dark:text-amber-400'],
      fillClasses: ['bg-[#D97706]', 'dark:bg-[#D69B42]'],
    },
    {
      classId: 'c3',
      label: 'غير مكتمل',
      badgeClasses: ['bg-[#FEE2E2]', 'text-[#B91C1C]', 'dark:bg-[#E35D6A]/12', 'dark:text-rose-400'],
      fillClasses: ['bg-[#DC2626]', 'dark:bg-[#3A3A3A]'],
    },
    {
      classId: 'c4',
      label: 'لا توجد بيانات',
      badgeClasses: ['bg-[#F1F5F9]', 'text-[#64748B]', 'dark:bg-[#080808]', 'dark:text-[#A3A3A3]'],
      fillClasses: ['bg-[#94A3B8]', 'dark:bg-[#3A3A3A]'],
    },
  ];

  for (const exp of expectations) {
    const badge = doc.querySelector(`[data-class-status-badge="${exp.classId}"]`);
    assert.ok(badge, `Missing status badge for ${exp.classId}`);
    assert.equal(badge.textContent?.trim(), exp.label);
    const badgeCls = badge.getAttribute('class') || '';
    for (const token of exp.badgeClasses) {
      assert.ok(badgeCls.includes(token), `Badge ${exp.classId} missing token ${token}: ${badgeCls}`);
    }

    const track = doc.querySelector(`[data-class-progress-track="${exp.classId}"]`);
    assert.ok(track, `Missing progress track for ${exp.classId}`);
    assert.ok((track.getAttribute('class') || '').includes('h-2.5'));
    assert.ok((track.getAttribute('class') || '').includes('bg-[#E2E8F0]'));
    assert.ok((track.getAttribute('class') || '').includes('dark:bg-[#151515]'));

    const fill = doc.querySelector(`[data-class-progress-fill="${exp.classId}"]`);
    assert.ok(fill, `Missing progress fill for ${exp.classId}`);
    const fillCls = fill.getAttribute('class') || '';
    for (const token of exp.fillClasses) {
      assert.ok(fillCls.includes(token), `Fill ${exp.classId} missing token ${token}: ${fillCls}`);
    }
  }
}

// 3. Interactive client test: expand/collapse card, expandAll/collapseAll, stage switcher ('نصف السنة')
console.log('Test 3: Interactive expand/collapse and stage filter switching...');
{
  const container = document.getElementById('root')!;
  const root = createRoot(container);

  await act(async () => {
    root.render(
      React.createElement(DashboardView, {
        academicYears: [academicYear],
        classes,
        sections,
        subjects,
        students,
        grades,
        settings: baseSettings,
        onNavigate: () => {},
      })
    );
  });

  // Expand c1 card
  const c1CardButton = container.querySelector('[data-class-completion-card="c1"] > button') as HTMLButtonElement | null;
  assert.ok(c1CardButton, 'c1 card button must exist');
  assert.equal(c1CardButton.getAttribute('aria-expanded'), 'false');

  await act(async () => {
    c1CardButton.click();
  });
  assert.equal(c1CardButton.getAttribute('aria-expanded'), 'true', 'Clicking card should expand its sections panel');
  assert.ok(container.textContent?.includes('الشعبة أ'), 'Expanded class card should reveal section أ');

  // Switch stage to 'نصف السنة' -> c1 becomes 'غير مكتمل' (0%) and c3 becomes 'مكتمل' (100%)
  const midtermBtn = Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.trim() === 'نصف السنة'
  );
  assert.ok(midtermBtn, 'Midterm stage filter button must exist');

  await act(async () => {
    midtermBtn.click();
  });

  const c1Badge = container.querySelector('[data-class-status-badge="c1"]');
  const c3Badge = container.querySelector('[data-class-status-badge="c3"]');
  assert.equal(c1Badge?.textContent?.trim(), 'غير مكتمل', 'c1 has no midterm grades -> غير مكتمل');
  assert.equal(c3Badge?.textContent?.trim(), 'مكتمل', 'c3 has complete midterm grades -> مكتمل');

  // Test expandAll & collapseAll buttons
  const expandAllBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'توسيع الكل');
  const collapseAllBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'طي الكل');
  assert.ok(expandAllBtn && collapseAllBtn, 'Expand/collapse all buttons must exist');

  await act(async () => {
    expandAllBtn.click();
  });
  for (const id of ['c1', 'c2', 'c3', 'c4']) {
    const btn = container.querySelector(`[data-class-completion-card="${id}"] > button`);
    assert.equal(btn?.getAttribute('aria-expanded'), 'true', `Card ${id} should be expanded after توسيع الكل`);
  }

  await act(async () => {
    collapseAllBtn.click();
  });
  for (const id of ['c1', 'c2', 'c3', 'c4']) {
    const btn = container.querySelector(`[data-class-completion-card="${id}"] > button`);
    assert.equal(btn?.getAttribute('aria-expanded'), 'false', `Card ${id} should be collapsed after طي الكل`);
  }

  await act(async () => {
    root.unmount();
  });
}

console.log('✅ All Dashboard Class Cards Light Mode Visual & Regression Tests PASSED!');
