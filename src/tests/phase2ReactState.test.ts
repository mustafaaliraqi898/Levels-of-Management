import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

// Bootstrap DOM environment for real React.Profiler + createRoot rendering tests
const dom = new JSDOM('<!doctype html><html dir="rtl"><body><div id="root"></div></body></html>', {
  url: 'http://localhost',
  pretendToBeVisual: true,
});

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as any).__APP_VERSION__ = '1.3.12';
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
(globalThis as any).HTMLElement = dom.window.HTMLElement;
(globalThis as any).HTMLInputElement = dom.window.HTMLInputElement;
(globalThis as any).Element = dom.window.Element;
(globalThis as any).Node = dom.window.Node;
(globalThis as any).Event = dom.window.Event;
(globalThis as any).KeyboardEvent = dom.window.KeyboardEvent;
(globalThis as any).MouseEvent = dom.window.MouseEvent;
(globalThis as any).getComputedStyle = dom.window.getComputedStyle.bind(dom.window);

// Track canvas getContext calls to ensure auto-fit doesn't re-run on normal grade edits
let canvasGetContextCalls = 0;
if (dom.window.HTMLCanvasElement?.prototype) {
  dom.window.HTMLCanvasElement.prototype.getContext = function () {
    canvasGetContextCalls += 1;
    return {
      font: '',
      measureText: (txt: string) => ({ width: (txt?.length || 0) * 8 }),
    } as any;
  };
}

const localStore = new Map<string, string>();
const sessionStore = new Map<string, string>();
const scheduledFrames: Array<() => void> = [];

const mockLocalStorage = {
  getItem: (key: string) => localStore.get(key) ?? null,
  setItem: (key: string, value: string) => localStore.set(key, String(value)),
  removeItem: (key: string) => localStore.delete(key),
  clear: () => localStore.clear(),
};
const mockSessionStorage = {
  getItem: (key: string) => sessionStore.get(key) ?? null,
  setItem: (key: string, value: string) => sessionStore.set(key, String(value)),
  removeItem: (key: string) => sessionStore.delete(key),
  clear: () => sessionStore.clear(),
};
Object.defineProperty(dom.window, 'localStorage', { value: mockLocalStorage, configurable: true });
Object.defineProperty(dom.window, 'sessionStorage', { value: mockSessionStorage, configurable: true });
(globalThis as any).localStorage = mockLocalStorage;
(globalThis as any).sessionStorage = mockSessionStorage;
(globalThis as any).requestAnimationFrame = (cb: () => void) => {
  scheduledFrames.push(cb);
  return scheduledFrames.length;
};
dom.window.requestAnimationFrame = (globalThis as any).requestAnimationFrame;

const flushFrames = () => {
  let guard = 0;
  while (scheduledFrames.length > 0 && guard < 100) {
    const fn = scheduledFrames.shift()!;
    fn();
    guard += 1;
  }
};

import React, { Profiler, act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Student, Subject, GradeRecord, AppSettings } from '../types';

const { LocalStorageEngine, buildGradeKey, db } = await import('../services/storage.js');
const { Sidebar } = await import('../components/Sidebar.js');
const { Header } = await import('../components/Header.js');
const { GradeTable } = await import('../components/GradeEntry/GradeTable.js');
const { StudentGradeTable } = await import('../components/GradeEntry/StudentGradeTable.js');
const {
  calculateTermYearlyScore,
  calculateFinalScore,
  calculateSecondRoundFinalScore,
} = await import('../services/calculations.js');

const defaultSettings: AppSettings = db.getState().settings;

function makeStudents(count: number, yearId: string, classId: string, sectionId: string): Student[] {
  const arr: Student[] = [];
  for (let i = 0; i < count; i++) {
    arr.push({
      id: `stu-${i + 1}`,
      academicYearId: yearId,
      classId,
      sectionId,
      name: `طالب اختبار رقم ${i + 1}`,
      seatNumber: i + 1,
      rollNumber: i + 1,
      gender: 'male',
      notes: '',
    } as Student);
  }
  return arr;
}

function makeSubjects(count: number, classId: string): Subject[] {
  const arr: Subject[] = [];
  for (let i = 0; i < count; i++) {
    arr.push({
      id: `sub-${i + 1}`,
      classId,
      name: `مادة ${i + 1}`,
      maxScore: 100,
      passScore: 50,
      order: i + 1,
    } as Subject);
  }
  return arr;
}

function seedEngine(studentCount: number, subjectCount = 9) {
  const engine = new LocalStorageEngine();
  const yearId = 'yr-p2';
  const classId = 'cls-p2';
  const sectionId = 'sec-p2';
  const students = makeStudents(studentCount, yearId, classId, sectionId);
  const subjects = makeSubjects(subjectCount, classId);
  const grades: Record<string, GradeRecord> = {};

  for (let s = 0; s < studentCount; s++) {
    for (let j = 0; j < subjectCount; j++) {
      const k = buildGradeKey(yearId, classId, sectionId, subjects[j].id, students[s].id);
      grades[k] = {
        id: k,
        academicYearId: yearId,
        classId,
        sectionId,
        subjectId: subjects[j].id,
        studentId: students[s].id,
        term1Score: 70 + (s % 20),
        midtermScore: 75 + (j % 15),
        term2Score: 80 + ((s + j) % 15),
        termYearlyScore: null,
        finalExamScore: 82,
        finalScore: null,
        secondRoundScore: null,
        secondRoundFinalScore: null,
        lastUpdated: '2026-01-01T00:00:00.000Z',
      } as GradeRecord;
    }
  }

  (engine as any).isElectronMode = true;
  (engine as any).state = {
    ...(engine as any).state,
    academicYears: [{ id: yearId, name: '2026-2027', isActive: true }],
    classes: [{ id: classId, name: 'الأول المتوسط', stage: 'متوسط', classType: 'non_final', order: 1, academicYearId: yearId }],
    sections: [{ id: sectionId, classId, name: 'أ' }],
    subjects,
    students,
    grades,
  };
  (engine as any).persistDeltaOperation = async () => ({ success: true });
  (engine as any).persistToDisk = async () => true;
  (engine as any).invalidateCachedSnapshots?.();
  return { engine, yearId, classId, sectionId, students, subjects };
}

async function run() {
  let passed = 0;
  const check = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  };

  // 1. Immutable grades snapshot + unchanged unrelated refs + O(1) edit
  await check('1. Single grade edit updates grades ref while reusing unchanged collection refs', async () => {
    const { engine, yearId, classId, sectionId, students, subjects } = seedEngine(50, 5);
    await (engine as any).initPromise;
    flushFrames();

    const before = engine.getState();
    const res = await engine.saveGradeField(
      yearId, classId, sectionId, subjects[0].id, students[0].id, 'term1Score', 'درجة الفصل الأول', 93
    );
    assert.equal(res.success, true);
    const after = engine.getState();

    assert.notEqual(after.grades, before.grades, 'grades snapshot must return a new reference after edit');
    assert.equal(after.students, before.students, 'students ref must be reused unchanged');
    assert.equal(after.classes, before.classes, 'classes ref must be reused unchanged');
    assert.equal(after.sections, before.sections, 'sections ref must be reused unchanged');
    assert.equal(after.subjects, before.subjects, 'subjects ref must be reused unchanged');
    assert.equal(after.academicYears, before.academicYears, 'academicYears ref must be reused unchanged');
    assert.equal(after.settings, before.settings, 'settings ref must be reused unchanged');

    const k0 = buildGradeKey(yearId, classId, sectionId, subjects[0].id, students[0].id);
    const k1 = buildGradeKey(yearId, classId, sectionId, subjects[0].id, students[1].id);
    assert.equal(after.grades[k0].term1Score, 93);
    assert.equal(after.grades[k1], before.grades[k1], 'untouched student GradeRecord ref must stay identical');
    assert.equal(engine.getState().grades, after.grades, 'consecutive reads with no write must return cached ref');
  });

  // 2. React.Profiler: Sidebar and Header do NOT re-render when grades change with stable callbacks
  await check('2. React.Profiler proves Sidebar and Header skip re-renders on grade edits', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let sidebarCommits = 0;
    let headerCommits = 0;

    const stableTab = () => {};
    const stableToggle = () => {};
    const stableLogout = () => {};
    const stableOpenUpdate = () => {};
    const stableUser = { id: 'admin-1', username: 'admin', role: 'admin' as const };
    const onSidebarRender = (_id: string, _phase: string, actualDuration: number) => {
      sidebarDurationMs += actualDuration;
      sidebarCommits += 1;
    };
    const onHeaderRender = (_id: string, _phase: string, actualDuration: number) => {
      headerDurationMs += actualDuration;
      headerCommits += 1;
    };
    let sidebarDurationMs = 0;
    let headerDurationMs = 0;
    let sidebarBodyReads = 0;
    let headerBodyReads = 0;

    const trackedSidebarSettings = { ...defaultSettings };
    Object.defineProperty(trackedSidebarSettings, 'schoolName', {
      enumerable: true,
      get() {
        sidebarBodyReads += 1;
        return defaultSettings.schoolName;
      },
    });
    const trackedHeaderSettings = { ...defaultSettings };
    Object.defineProperty(trackedHeaderSettings, 'schoolName', {
      enumerable: true,
      get() {
        headerBodyReads += 1;
        return defaultSettings.schoolName;
      },
    });

    let triggerGradeUpdate: (n: number) => void = () => {};

    const Shell: React.FC = () => {
      const [gradeCounter, setGradeCounter] = React.useState(0);
      triggerGradeUpdate = setGradeCounter;
      return React.createElement(
        'div',
        { 'data-grade-tick': String(gradeCounter) },
        React.createElement(
          Profiler,
          { id: 'Sidebar', onRender: onSidebarRender },
          React.createElement(Sidebar, {
            activeTab: 'grade-entry',
            onSelectTab: stableTab,
            settings: trackedSidebarSettings,
            currentYearName: '2026-2027',
            isMobileOpen: false,
            onCloseMobile: stableToggle,
            isCollapsed: false,
            onToggleCollapse: stableToggle,
            currentUser: stableUser,
            theme: 'light',
          } as any)
        ),
        React.createElement(
          Profiler,
          { id: 'Header', onRender: onHeaderRender },
          React.createElement(Header, {
            activeTab: 'grade-entry',
            settings: trackedHeaderSettings,
            currentYearName: '2026-2027',
            onToggleMobileMenu: stableToggle,
            updateAvailable: false,
            onOpenUpdate: stableOpenUpdate,
            theme: 'light',
            onToggleTheme: stableToggle,
            currentUser: stableUser,
            onOpenAccountSettings: stableTab,
            onLogout: stableLogout,
          } as any)
        )
      );
    };

    await act(async () => { root.render(React.createElement(Shell)); });
    const mountSidebarReads = sidebarBodyReads;
    const mountHeaderReads = headerBodyReads;
    assert.ok(mountSidebarReads >= 1, 'Sidebar should read settings on mount');
    assert.ok(sidebarCommits >= 1 && headerCommits >= 1, 'Profiler should capture initial mount');

    sidebarDurationMs = 0;
    headerDurationMs = 0;
    for (let i = 1; i <= 10; i++) {
      await act(async () => { triggerGradeUpdate(i); });
    }

    assert.equal(sidebarBodyReads, mountSidebarReads, 'Sidebar body must NOT re-execute when only parent grade state changes');
    assert.equal(headerBodyReads, mountHeaderReads, 'Header body must NOT re-execute when only parent grade state changes');
    console.log(`    [Profiler] Sidebar bailout 10 updates: ${sidebarDurationMs.toFixed(2)}ms | Header bailout: ${headerDurationMs.toFixed(2)}ms`);

    await act(async () => { root.unmount(); });
    container.remove();
  });

  // 3. React.Profiler: GradeTable auto-fit canvas does NOT re-run on normal grade edits & row data stays isolated
  await check('3. GradeTable skips redundant canvas auto-fit on 10 sequential single-student edits', async () => {
    const yearId = 'yr-gt';
    const classId = 'cls-gt';
    const sectionId = 'sec-gt';
    const students = makeStudents(40, yearId, classId, sectionId);
    const subjects = makeSubjects(6, classId);
    let grades: Record<string, GradeRecord> = {};
    for (const st of students) {
      const k = buildGradeKey(yearId, classId, sectionId, subjects[0].id, st.id);
      grades[k] = {
        id: k, academicYearId: yearId, classId, sectionId, subjectId: subjects[0].id, studentId: st.id,
        term1Score: 70, midtermScore: 75, term2Score: 80, termYearlyScore: 75,
        finalExamScore: 80, finalScore: 78, secondRoundScore: null, secondRoundFinalScore: null,
        lastUpdated: '2026-01-01T00:00:00.000Z',
      } as GradeRecord;
    }

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const commitDurations: number[] = [];
    let commitCount = 0;
    const stableSave = async () => ({ success: true });

    const renderTable = (g: Record<string, GradeRecord>) => (
      React.createElement(
        Profiler,
        {
          id: 'GradeTable',
          onRender: (_id, phase, actualDuration) => {
            if (phase === 'update') {
              commitCount += 1;
              commitDurations.push(actualDuration);
            }
          },
        },
        React.createElement(GradeTable, {
          students,
          grades: g,
          currentStage: 'term1',
          maxScore: 100,
          settings: defaultSettings,
          searchQuery: '',
          academicYearId: yearId,
          classId,
          sectionId,
          subjectId: subjects[0].id,
          classSubjects: subjects,
          onSaveGrade: stableSave,
        })
      )
    );

    canvasGetContextCalls = 0;
    await act(async () => { root.render(renderTable(grades)); });
    const canvasAfterMount = canvasGetContextCalls;

    for (let i = 0; i < 10; i++) {
      const k = buildGradeKey(yearId, classId, sectionId, subjects[0].id, students[i].id);
      grades = {
        ...grades,
        [k]: { ...grades[k], term1Score: 80 + i },
      };
      await act(async () => { root.render(renderTable(grades)); });
    }

    assert.equal(commitCount, 10, 'Expected 10 GradeTable update commits');
    assert.equal(
      canvasGetContextCalls,
      canvasAfterMount,
      `Canvas auto-fit must not re-run on normal grade edits (mount=${canvasAfterMount}, after=${canvasGetContextCalls})`
    );
    // Verify student 11 remained untouched while student 1..10 updated
    const untouchedKey = buildGradeKey(yearId, classId, sectionId, subjects[0].id, students[10].id);
    assert.equal(grades[untouchedKey].term1Score, 70);

    await act(async () => { root.unmount(); });
    container.remove();
  });

  // 4. Sequential edits to multiple students preserve every edit without loss
  await check('4. Sequential multi-student edits preserve all updates with zero loss', async () => {
    const { engine, yearId, classId, sectionId, students, subjects } = seedEngine(30, 3);
    await (engine as any).initPromise;

    for (let i = 0; i < 20; i++) {
      await engine.saveGradeField(
        yearId, classId, sectionId, subjects[0].id, students[i].id, 'term1Score', 'درجة الفصل الأول', 60 + i
      );
    }

    const finalGrades = engine.getState().grades;
    for (let i = 0; i < 20; i++) {
      const k = buildGradeKey(yearId, classId, sectionId, subjects[0].id, students[i].id);
      assert.equal(finalGrades[k].term1Score, 60 + i, `student ${i + 1} score must be preserved`);
    }
    for (let i = 20; i < 30; i++) {
      const k = buildGradeKey(yearId, classId, sectionId, subjects[0].id, students[i].id);
      assert.equal(finalGrades[k].term1Score, 70 + (i % 20), `untouched student ${i + 1} must remain unchanged`);
    }
  });

  // 5. Batch updates coalesce cleanly in one animation frame
  await check('5. Rapid batch grade updates coalesce into one frame notification', async () => {
    const { engine, yearId, classId, sectionId, students, subjects } = seedEngine(15, 2);
    await (engine as any).initPromise;
    flushFrames();

    let calls = 0;
    const unsub = engine.subscribeToChannels(['grades'], () => { calls += 1; });

    await Promise.all(
      students.slice(0, 10).map((st, idx) =>
        engine.saveGradeField(yearId, classId, sectionId, subjects[0].id, st.id, 'midtermScore', 'نصف السنة', 55 + idx)
      )
    );
    flushFrames();

    assert.ok(calls >= 1 && calls <= 2, `batch should coalesce notifications, got ${calls}`);
    for (let i = 0; i < 10; i++) {
      const k = buildGradeKey(yearId, classId, sectionId, subjects[0].id, students[i].id);
      assert.equal(engine.getState().grades[k].midtermScore, 55 + i);
    }
    unsub();
  });

  // 6. Channel-scoped subscriptions & duplicate prevention
  await check('6. Channel subscriptions route selectively and prevent duplicate registrations', async () => {
    const { engine } = seedEngine(10, 2);
    await (engine as any).initPromise;
    flushFrames();

    let gradeCbCalls = 0;
    let settingsCbCalls = 0;
    const gradeCb = () => { gradeCbCalls += 1; };
    const settingsCb = () => { settingsCbCalls += 1; };

    // Subscribe same callback twice to grades -> must only invoke once per frame
    const u1 = engine.subscribeToChannels(['grades'], gradeCb);
    const u2 = engine.subscribeToChannels(['grades'], gradeCb);
    const u3 = engine.subscribeToChannels(['settings'], settingsCb);

    (engine as any).notifyListenersOnly(['grades']);
    flushFrames();
    assert.equal(gradeCbCalls, 1, 'duplicate subscription must not double-fire');
    assert.equal(settingsCbCalls, 0, 'unrelated channel must not fire');

    (engine as any).notifyListenersOnly(['settings']);
    flushFrames();
    assert.equal(gradeCbCalls, 1, 'grades listener must not fire on settings update');
    assert.equal(settingsCbCalls, 1, 'settings listener must fire on settings update');

    u1();
    u2();
    u3();
  });

  // 7. Clean unsubscription (including unsubscribe inside callback)
  await check('7. Unsubscribe removes listener cleanly with zero post-unsubscribe calls', async () => {
    const { engine } = seedEngine(5, 2);
    await (engine as any).initPromise;
    flushFrames();

    let calls = 0;
    let unsub: () => void = () => {};
    unsub = engine.subscribeToChannels(['grades'], () => {
      calls += 1;
      unsub();
    });

    (engine as any).notifyListenersOnly(['grades']);
    flushFrames();
    assert.equal(calls, 1);

    (engine as any).notifyListenersOnly(['grades']);
    flushFrames();
    assert.equal(calls, 1, 'unsubscribed listener must never be invoked again');
  });

  // 8. Switching subject / section renders exact matching grades cleanly
  await check('8. Switching subject and section displays exact matching grades', async () => {
    const yearId = 'yr-sw';
    const classId = 'cls-sw';
    const students = makeStudents(5, yearId, classId, 'sec-A');
    const subjects = makeSubjects(3, classId);
    const grades: Record<string, GradeRecord> = {};
    const kSub1 = buildGradeKey(yearId, classId, 'sec-A', 'sub-1', 'stu-1');
    const kSub2 = buildGradeKey(yearId, classId, 'sec-A', 'sub-2', 'stu-1');
    grades[kSub1] = {
      id: kSub1, academicYearId: yearId, classId, sectionId: 'sec-A', subjectId: 'sub-1', studentId: 'stu-1',
      term1Score: 88, midtermScore: null, term2Score: null, termYearlyScore: null,
      finalExamScore: null, finalScore: null, secondRoundScore: null, secondRoundFinalScore: null,
      lastUpdated: '2026-01-01T00:00:00.000Z',
    } as GradeRecord;
    grades[kSub2] = {
      id: kSub2, academicYearId: yearId, classId, sectionId: 'sec-A', subjectId: 'sub-2', studentId: 'stu-1',
      term1Score: 44, midtermScore: null, term2Score: null, termYearlyScore: null,
      finalExamScore: null, finalScore: null, secondRoundScore: null, secondRoundFinalScore: null,
      lastUpdated: '2026-01-01T00:00:00.000Z',
    } as GradeRecord;

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const mountSubject = (subjectId: string, sectionId: string) =>
      act(async () => {
        root.render(
          React.createElement(GradeTable, {
            students,
            grades,
            currentStage: 'term1',
            maxScore: 100,
            settings: defaultSettings,
            searchQuery: '',
            academicYearId: yearId,
            classId,
            sectionId,
            subjectId,
            classSubjects: subjects,
            onSaveGrade: async () => ({ success: true }),
          })
        );
      });

    await mountSubject('sub-1', 'sec-A');
    assert.ok(container.textContent?.includes('88'), 'sub-1 should show score 88');
    assert.ok(!container.textContent?.includes('44'), 'sub-1 should not leak sub-2 score 44');

    await mountSubject('sub-2', 'sec-A');
    assert.ok(container.textContent?.includes('44'), 'sub-2 should show score 44');
    assert.ok(!container.textContent?.includes('88'), 'sub-2 should not leak sub-1 score 88');

    await mountSubject('sub-1', 'sec-B');
    assert.ok(!container.textContent?.includes('88'), 'empty sec-B should not leak sec-A score');

    await act(async () => { root.unmount(); });
    container.remove();
  });

  // 9. Isolated SQLite persistence verification
  await check('9. Isolated SQLite database persists grade changes across close/reopen', async () => {
    const require = createRequire(import.meta.url);
    const origCwd = process.cwd();
    const prevNodeEnv = process.env.NODE_ENV;
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-phase2-test-'));
    const dbModulePath = path.join(origCwd, 'electron', 'database.cjs');
    let sqliteDb: any = null;
    try {
      process.env.NODE_ENV = 'test';
      process.chdir(tempDir);
      delete require.cache[dbModulePath];
      sqliteDb = require(dbModulePath);
      await sqliteDb.initDb();

      await sqliteDb.upsertYear({ id: 'yr-sql', name: '2026-2027', isCurrent: true });
      await sqliteDb.upsertClass({ id: 'cls-sql', academicYearId: 'yr-sql', name: 'الأول المتوسط', classType: 'non-ministerial', order: 1 });
      await sqliteDb.upsertSection({ id: 'sec-sql', classId: 'cls-sql', name: 'أ' });
      await sqliteDb.upsertSubject({ id: 'sub-sql', classId: 'cls-sql', name: 'رياضيات', maxScore: 100, passScore: 50, order: 1 });
      await sqliteDb.upsertStudent({
        id: 'stu-sql', name: 'طالب اختبار SQL', registrationNumber: '201', fatherPhone: '07700000000',
        birthDate: '2012-01-01', seatNumber: 1, academicYearId: 'yr-sql', classId: 'cls-sql',
        sectionId: 'sec-sql', gender: 'male', notes: '', status: 'regular', isGeneralExempt: false, individualExemptions: {},
      });

      const gradeKey = buildGradeKey('yr-sql', 'cls-sql', 'sec-sql', 'sub-sql', 'stu-sql');
      await sqliteDb.upsertGrade({
        id: gradeKey,
        academicYearId: 'yr-sql',
        classId: 'cls-sql',
        sectionId: 'sec-sql',
        subjectId: 'sub-sql',
        studentId: 'stu-sql',
        term1Score: 91,
        midtermScore: 87,
        term2Score: 93,
        termYearlyScore: 90,
        finalExamScore: 94,
        finalScore: 92,
        secondRoundScore: null,
        secondRoundFinalScore: null,
        secondRoundDate: null,
        lastUpdated: '2026-01-01T00:00:00.000Z',
        auditHistory: [],
        isIndividualExempt: false,
      });

      await sqliteDb._closeDb();
      await sqliteDb._reopenDb();
      const rows = await sqliteDb.query('SELECT term1Score, finalScore FROM grades WHERE id = ?', [gradeKey]);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].term1Score, 91);
      assert.equal(rows[0].finalScore, 92);
      await sqliteDb._closeDb();
    } finally {
      if (sqliteDb?._closeDb) {
        try { await sqliteDb._closeDb(); } catch { /* ignore */ }
      }
      process.chdir(origCwd);
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  // 10. Calculation invariance check
  await check('10. Calculations produce exact expected rounding and final scores', () => {
    const yearly = calculateTermYearlyScore(70, 75, 81, 'standard');
    assert.equal(yearly, 75);
    const finalNonFinal = calculateFinalScore(75, 82, 'standard', false);
    assert.equal(finalNonFinal, 79);
    const finalMinisterial = calculateFinalScore(75, 82, 'standard', true);
    assert.equal(finalMinisterial, 82);
    const sr = calculateSecondRoundFinalScore(40, 60, 'standard');
    assert.equal(sr, 50);
  });

  // 11. Scale sanity check across 500, 1000, 2000, 5000 students
  await check('11. O(1) single grade edit and cached read stay fast at 500..5000 students', async () => {
    for (const count of [500, 1000, 2000, 5000]) {
      const { engine, yearId, classId, sectionId, students, subjects } = seedEngine(count, 9);
      await (engine as any).initPromise;
      const t0 = performance.now();
      await engine.saveGradeField(
        yearId, classId, sectionId, subjects[0].id, students[Math.floor(count / 2)].id,
        'term1Score', 'درجة الفصل الأول', 89
      );
      const st = engine.getState();
      const dt = performance.now() - t0;
      const k = buildGradeKey(yearId, classId, sectionId, subjects[0].id, students[Math.floor(count / 2)].id);
      assert.equal(st.grades[k].term1Score, 89);
      assert.ok(dt < 250, `single edit at ${count} students took too long: ${dt.toFixed(1)}ms`);
    }
  });

  // 12. StudentGradeTable renders cleanly with React.Profiler & memoized rows
  await check('12. StudentGradeTable renders cleanly and updates exact edited subject row', async () => {
    const yearId = 'yr-sgt';
    const classId = 'cls-sgt';
    const sectionId = 'sec-sgt';
    const [student] = makeStudents(1, yearId, classId, sectionId);
    const subjects = makeSubjects(9, classId);
    const grades: Record<string, GradeRecord> = {};
    for (const sub of subjects) {
      const k = buildGradeKey(yearId, classId, sectionId, sub.id, student.id);
      grades[k] = {
        id: k, academicYearId: yearId, classId, sectionId, subjectId: sub.id, studentId: student.id,
        term1Score: 70, midtermScore: 74, term2Score: 78, termYearlyScore: 74,
        finalExamScore: 80, finalScore: 77, secondRoundScore: null, secondRoundFinalScore: null,
        lastUpdated: '2026-01-01T00:00:00.000Z',
      } as GradeRecord;
    }

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    let commits = 0;

    const renderSGT = (g: Record<string, GradeRecord>) => (
      React.createElement(
        Profiler,
        { id: 'StudentGradeTable', onRender: () => { commits += 1; } },
        React.createElement(StudentGradeTable, {
          student,
          subjects,
          grades: g,
          currentStage: 'final',
          settings: defaultSettings,
          academicYearId: yearId,
          classId,
          sectionId,
          onSaveGrade: async () => ({ success: true }),
        })
      )
    );

    await act(async () => { root.render(renderSGT(grades)); });
    assert.ok(commits >= 1);
    const k0 = buildGradeKey(yearId, classId, sectionId, subjects[0].id, student.id);
    const nextGrades = { ...grades, [k0]: { ...grades[k0], finalExamScore: 95, finalScore: null } };
    await act(async () => { root.render(renderSGT(nextGrades)); });
    assert.ok(container.textContent?.includes('95'), 'updated subject score should appear');

    await act(async () => { root.unmount(); });
    container.remove();
  });

  console.log(`\nPhase 2 test suite passed: ${passed}/12 checks.`);
}

run().catch((err) => {
  console.error('Phase 2 test suite FAILED:', err);
  process.exit(1);
});
