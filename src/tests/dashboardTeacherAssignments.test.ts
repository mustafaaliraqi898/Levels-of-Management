import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import React, { act } from 'react';
import ReactDOMClient from 'react-dom/client';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);

// Stub electron before loading electron/ipc-handlers.cjs under Node test runtime
const originalModuleLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'electron') {
    return {
      dialog: {},
      shell: { openExternal: async () => {} },
    };
  }
  return originalModuleLoad.call(this, request, parent, isMain);
};

const { registerIpcHandlers } = require('../../electron/ipc-handlers.cjs');
const sessionManager = require('../../electron/session-manager.cjs');
const { createLanTeacherServer } = require('../../electron/lan-teacher-server.cjs');
const db = require('../../electron/database.cjs');

// Setup DOM & browser globals before importing DashboardView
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
  (globalThis as any).requestAnimationFrame = (cb: FrameRequestCallback) =>
    setTimeout(() => cb(Date.now()), 0) as unknown as number;
}
if (typeof globalThis.cancelAnimationFrame === 'undefined') {
  (globalThis as any).cancelAnimationFrame = (id: number) => clearTimeout(id);
}
if (typeof (globalThis as any).IS_REACT_ACT_ENVIRONMENT === 'undefined') {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
}

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost:3000/',
});
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).HTMLElement = dom.window.HTMLElement;
(globalThis as any).Element = dom.window.Element;
(globalThis as any).Node = dom.window.Node;
(globalThis as any).MouseEvent = dom.window.MouseEvent;
(globalThis as any).Event = dom.window.Event;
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

const { DashboardView, computeTeacherCompletionStats } = await import('../components/Dashboard/DashboardView');
const { buildGradeKey } = await import('../services/storage');
import type {
  AcademicYear,
  AppSettings,
  GradeRecord,
  SchoolClass,
  Section,
  Student,
  Subject,
  TeacherAssignment,
  UserAccount,
} from '../types';

function createMockIpcEvent(senderId: number, urlString = 'http://localhost:3000/') {
  return {
    sender: { id: senderId },
    senderFrame: { url: urlString },
  };
}

function mapRawGradesToRecord(rows: any[]): Record<string, GradeRecord> {
  const map: Record<string, GradeRecord> = {};
  for (const row of rows) {
    const key = buildGradeKey(row.academicYearId, row.classId, row.sectionId || '', row.subjectId, row.studentId);
    map[key] = { ...row, id: key };
  }
  return map;
}

async function flushEffects() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 260));
  });
}

async function run() {
  console.log('--- Running Dashboard Teacher Assignments & Completion Tracking Tests ---');

  await db._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data');
  if (fs.existsSync(testDataDir)) fs.rmSync(testDataDir, { recursive: true, force: true });
  fs.mkdirSync(testDataDir, { recursive: true });
  db._reopenDb();

  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';

  let portal: any = null;
  let root: ReactDOMClient.Root | null = null;

  try {
    await db.initDb();

    // Seed academic year, classes (with section & without section), subjects, students
    await db.upsertYear({ id: 'ay-2026', name: '2026-2027', isCurrent: true });
    await db.upsertClass({
      id: 'cls-4-sci',
      name: 'الرابع العلمي',
      stage: 'إعدادي',
      order: 1,
      academicYearId: 'ay-2026',
      classType: 'non_final',
    });
    await db.upsertClass({
      id: 'cls-5-nosec',
      name: 'الخامس الأدبي',
      stage: 'إعدادي',
      order: 2,
      academicYearId: 'ay-2026',
      classType: 'non_final',
    });
    await db.upsertSection({ id: 'sec-a', classId: 'cls-4-sci', name: 'أ' });
    await db.upsertSection({ id: 'sec-5', classId: 'cls-5-nosec', name: 'أ' });
    await db.upsertSubject({
      id: 'sub-math',
      classId: 'cls-4-sci',
      name: 'الرياضيات',
      maxScore: 100,
      passScore: 50,
      order: 1,
    });
    await db.upsertSubject({
      id: 'sub-phys',
      classId: 'cls-4-sci',
      name: 'الفيزياء',
      maxScore: 100,
      passScore: 50,
      order: 2,
    });
    await db.upsertSubject({
      id: 'sub-hist',
      classId: 'cls-5-nosec',
      name: 'التاريخ',
      maxScore: 100,
      passScore: 50,
      order: 1,
    });

    await db.upsertStudent({
      id: 'stu-1',
      name: 'علي حسين',
      seatNumber: 1,
      academicYearId: 'ay-2026',
      classId: 'cls-4-sci',
      sectionId: 'sec-a',
      status: 'regular',
    });
    await db.upsertStudent({
      id: 'stu-2',
      name: 'مريم كريم',
      seatNumber: 2,
      academicYearId: 'ay-2026',
      classId: 'cls-4-sci',
      sectionId: 'sec-a',
      status: 'regular',
    });
    await db.upsertStudent({
      id: 'stu-3',
      name: 'حسن عادل',
      seatNumber: 3,
      academicYearId: 'ay-2026',
      classId: 'cls-4-sci',
      sectionId: 'sec-a',
      status: 'regular',
    });
    await db.upsertStudent({
      id: 'stu-4',
      name: 'نور الهدى',
      seatNumber: 4,
      academicYearId: 'ay-2026',
      classId: 'cls-5-nosec',
      sectionId: 'sec-5',
      status: 'regular',
    });

    // Create two teachers + one viewer + admin
    await db.setupFirstAdmin('admin.user', 'AdminPass123!', 'admin.user@school.edu.iq');
    const mathTeacher = await db.createTeacherAccount({
      username: 'math.teacher',
      fullName: 'مدرس الرياضيات',
      password: 'MathPass123!',
    });
    const physTeacher = await db.createTeacherAccount({
      username: 'phys.teacher',
      fullName: 'مدرس الفيزياء',
      password: 'PhysPass123!',
    });
    await db.upsertUser({
      id: 'usr-viewer',
      username: 'viewer.user',
      fullName: 'مستخدم مشاهد',
      role: 'user',
      isActive: true,
      mustChangePassword: false,
    });

    await db.saveTeacherAssignments(mathTeacher.id, [
      {
        id: 'assign-math-4a',
        teacherId: mathTeacher.id,
        classId: 'cls-4-sci',
        sectionId: 'sec-a',
        subjectId: 'sub-math',
        academicYearId: 'ay-2026',
        createdAt: new Date().toISOString(),
      },
    ]);
    await db.saveTeacherAssignments(physTeacher.id, [
      {
        id: 'assign-phys-4a',
        teacherId: physTeacher.id,
        classId: 'cls-4-sci',
        sectionId: 'sec-a',
        subjectId: 'sub-phys',
        academicYearId: 'ay-2026',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'assign-hist-5',
        teacherId: physTeacher.id,
        classId: 'cls-5-nosec',
        sectionId: 'sec-5',
        subjectId: 'sub-hist',
        academicYearId: 'ay-2026',
        createdAt: new Date().toISOString(),
      },
    ]);

    // =========================================================================
    // 1. Direct DB contract: all assignments vs scoped single teacher vs invalid
    // =========================================================================
    console.log('1. Testing db.getTeacherAssignments() for all vs single teacher...');
    const allAssignments = await db.getTeacherAssignments();
    assert.equal(allAssignments.length, 3, 'getTeacherAssignments() without teacherId must return all assignments');

    const mathAssignments = await db.getTeacherAssignments(mathTeacher.id);
    assert.equal(mathAssignments.length, 1);
    assert.equal(mathAssignments[0].id, 'assign-math-4a');

    const physAssignments = await db.getTeacherAssignments(physTeacher.id);
    assert.equal(physAssignments.length, 2);

    await assert.rejects(() => db.getTeacherAssignments(''), /معرف المدرس غير صالح/);
    await assert.rejects(() => db.getTeacherAssignments('   '), /معرف المدرس غير صالح/);
    await assert.rejects(() => db.getTeacherAssignments(123 as any), /معرف المدرس غير صالح/);

    // =========================================================================
    // 2. Real IPC handler RBAC checks
    // =========================================================================
    console.log('2. Testing IPC db:getTeacherAssignments and teacher:getWorkspace RBAC...');
    const ipcHandlers = new Map<string, (...args: any[]) => any>();
    registerIpcHandlers(
      {
        handle: (channel: string, handler: (...args: any[]) => any) => {
          ipcHandlers.set(channel, handler);
        },
      },
      {
        app: { getAppPath: () => process.cwd() },
        mainWindow: null,
        db,
        smtpService: {},
        resetService: {},
        sessionManager,
        validateSender: sessionManager.validateSender,
        requireAuth: sessionManager.requireAuth,
        requireAdminRole: sessionManager.requireAdminRole,
        handleInitDb: async () => ({ initialized: true }),
        lanTeacherServer: null,
        getLanTeacherServer: () => null,
        licenseManager: { assertActivated: () => {} },
        onLicenseActivated: () => {},
        updaterService: null,
      }
    );

    const getAssignmentsHandler = ipcHandlers.get('db:getTeacherAssignments');
    const getWorkspaceHandler = ipcHandlers.get('teacher:getWorkspace');
    assert.ok(getAssignmentsHandler && getWorkspaceHandler, 'IPC handlers must be registered');

    sessionManager.activeSessions.clear();
    const adminEvent = createMockIpcEvent(901);
    const teacherEvent = createMockIpcEvent(902);
    const viewerEvent = createMockIpcEvent(903);
    const guestEvent = createMockIpcEvent(904);
    const evilOriginEvent = createMockIpcEvent(901, 'https://evil.example.com/');

    sessionManager.createSession(901, { id: 'admin-1', username: 'admin.user', role: 'admin' });
    sessionManager.createSession(902, { id: mathTeacher.id, username: 'math.teacher', role: 'teacher' });
    sessionManager.createSession(903, { id: 'usr-viewer', username: 'viewer.user', role: 'user' });

    const ipcAll = await getAssignmentsHandler!(adminEvent);
    assert.equal(ipcAll.length, 3, 'Admin IPC call without teacherId must return all assignments');

    const ipcSingle = await getAssignmentsHandler!(adminEvent, mathTeacher.id);
    assert.equal(ipcSingle.length, 1, 'Admin IPC call with teacherId must return scoped assignments');

    await assert.rejects(
      () => getAssignmentsHandler!(adminEvent, 42),
      /معرف المدرس غير صالح/,
      'Non-string teacherId must be rejected by IPC handler'
    );
    assert.throws(
      () => getAssignmentsHandler!(teacherEvent),
      /مرفوضة أمنياً/,
      'Teacher account must NOT access all assignments via db:getTeacherAssignments'
    );
    assert.throws(
      () => getAssignmentsHandler!(teacherEvent, physTeacher.id),
      /مرفوضة أمنياً/,
      'Teacher account must NOT access another teacher assignments'
    );
    assert.throws(
      () => getAssignmentsHandler!(viewerEvent),
      /مرفوضة أمنياً/,
      'Viewer account must NOT access db:getTeacherAssignments'
    );
    assert.throws(
      () => getAssignmentsHandler!(guestEvent),
      /يجب تسجيل الدخول/,
      'Unauthenticated window must be rejected'
    );
    assert.throws(
      () => getAssignmentsHandler!(evilOriginEvent),
      /Unauthorized sender origin/,
      'Untrusted origin must be rejected'
    );

    const workspace = await getWorkspaceHandler!(teacherEvent);
    assert.equal(workspace.assignments.length, 1);
    assert.equal(workspace.assignments[0].teacherId, mathTeacher.id);

    // =========================================================================
    // 3. Real SQLite + LAN mobile grade entry + DashboardView live state update
    // =========================================================================
    console.log('3. Testing DashboardView completion card with 0 grades and live mobile updates...');

    // Insert a midterm-only grade for stu-1 BEFORE term1 is entered: term1 MUST stay uncounted
    await db.upsertGrade({
      id: buildGradeKey('ay-2026', 'cls-4-sci', 'sec-a', 'sub-math', 'stu-1'),
      academicYearId: 'ay-2026',
      classId: 'cls-4-sci',
      sectionId: 'sec-a',
      subjectId: 'sub-math',
      studentId: 'stu-1',
      term1Score: null,
      midtermScore: 77,
      term2Score: null,
      termYearlyScore: null,
      finalExamScore: null,
      finalScore: null,
      secondRoundScore: null,
      secondRoundFinalScore: null,
      lastUpdated: new Date().toISOString(),
    });

    const settings: AppSettings = {
      schoolName: 'إعدادية المستقبل',
      directorName: 'المدير العام',
      examCommitteeHead: 'رئيس اللجنة',
      city: 'بغداد',
      roundingRule: 'standard',
      maxScoreDefault: 100,
      passScoreDefault: 50,
      confirmPreviousTermEdits: true,
      theme: 'light',
      numeralStyle: 'western',
    };

    const assignmentApiCalls: Array<string | undefined> = [];
    (dom.window as any).electronAPI = {
      db: {
        getTeacherAssignments: async (tid?: string) => {
          assignmentApiCalls.push(tid);
          return getAssignmentsHandler!(adminEvent, tid);
        },
      },
    };
    (globalThis as any).window.electronAPI = (dom.window as any).electronAPI;

    const loadDashboardProps = async () => {
      const loaded = await db.loadAll();
      const users: UserAccount[] = loaded.users.map((u: any) => ({
        ...u,
        isActive: !!u.isActive,
        mustChangePassword: !!u.mustChangePassword,
      }));
      const academicYears: AcademicYear[] = loaded.academicYears.map((y: any) => ({
        ...y,
        isCurrent: !!y.isCurrent,
      }));
      const classes: SchoolClass[] = loaded.classes;
      const sections: Section[] = loaded.sections;
      const subjects: Subject[] = loaded.subjects;
      const students: Student[] = loaded.students;
      const grades = mapRawGradesToRecord(loaded.grades);
      const assignments: TeacherAssignment[] = loaded.teacherAssignments;
      return {
        academicYears,
        classes,
        sections,
        subjects,
        students,
        grades,
        users,
        assignments,
      };
    };

    const initialData = await loadDashboardProps();
    const zeroStats = computeTeacherCompletionStats({
      teacherAssignments: initialData.assignments,
      users: initialData.users,
      effectiveYearId: 'ay-2026',
      activeClasses: initialData.classes,
      activeSections: initialData.sections,
      activeStudents: initialData.students,
      subjects: initialData.subjects,
      grades: initialData.grades,
      selectedStage: 'term1',
    });
    const mathInitial = zeroStats.find((item) => item.teacher.id === mathTeacher.id);
    assert.ok(mathInitial, 'Math teacher assignment MUST appear even when 0 grades are entered');
    assert.equal(mathInitial!.expected, 3);
    assert.equal(mathInitial!.entered, 0, 'Midterm-only record must NOT count toward term1');
    assert.equal(mathInitial!.missing, 3);
    assert.equal(mathInitial!.percent, 0);

    // A duplicated upstream student record must not duplicate the dashboard
    // missing-students list or inflate completion totals.
    const duplicateRosterStats = computeTeacherCompletionStats({
      teacherAssignments: initialData.assignments,
      users: initialData.users,
      effectiveYearId: 'ay-2026',
      activeClasses: initialData.classes,
      activeSections: initialData.sections,
      activeStudents: [...initialData.students, initialData.students[0]],
      subjects: initialData.subjects,
      grades: initialData.grades,
      selectedStage: 'term1',
    });
    const mathWithDuplicate = duplicateRosterStats.find((item) => item.teacher.id === mathTeacher.id);
    assert.ok(mathWithDuplicate, 'Math teacher stats should remain available with duplicate source rows');
    assert.equal(mathWithDuplicate!.expected, 3, 'Duplicate student IDs must not inflate expected totals');
    assert.equal(mathWithDuplicate!.missing, 3, 'Duplicate student IDs must not inflate missing totals');
    assert.equal(
      new Set(mathWithDuplicate!.details[0].missingStudents.map((student) => student.id)).size,
      mathWithDuplicate!.details[0].missingStudents.length,
      'Missing student list must contain unique student IDs'
    );

    const physInitial = zeroStats.find((item) => item.teacher.id === physTeacher.id);
    assert.ok(physInitial, 'Physics teacher assignment (including no-section class) MUST appear');
    assert.equal(physInitial!.expected, 4); // 3 in cls-4-sci + 1 in cls-5-nosec
    assert.equal(physInitial!.entered, 0);

    const container = dom.window.document.getElementById('root')!;
    root = ReactDOMClient.createRoot(container);
    await act(async () => {
      root!.render(
        React.createElement(DashboardView, {
          academicYears: initialData.academicYears,
          classes: initialData.classes,
          sections: initialData.sections,
          subjects: initialData.subjects,
          students: initialData.students,
          grades: initialData.grades,
          users: initialData.users,
          settings,
          onNavigate: () => {},
        })
      );
    });
    await flushEffects();

    // "حسب الصفوف" view shows all classes cleanly without selecting any class/teacher
    assert.ok(container.textContent?.includes('الرابع العلمي'), 'Classes tab should show الرابع العلمي');
    assert.ok(container.textContent?.includes('الخامس الأدبي'), 'Classes tab should show الخامس الأدبي');

    // Switch to "حسب المدرسين"
    const byTeachersBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('حسب المدرسين')
    );
    assert.ok(byTeachersBtn, '"حسب المدرسين" tab button must exist');
    await act(async () => {
      byTeachersBtn!.click();
    });
    await flushEffects();

    assert.ok(assignmentApiCalls.length >= 1, 'DashboardView must call window.electronAPI.db.getTeacherAssignments()');
    assert.equal(assignmentApiCalls[0], undefined, 'DashboardView must invoke getTeacherAssignments() without teacherId');

    const htmlInitial = container.textContent || '';
    assert.ok(
      !htmlInitial.includes('لا توجد تكليفات مدرسين مسجلة لهذا العام الدراسي'),
      'Dashboard MUST NOT display empty assignments message when assignments exist'
    );
    assert.ok(htmlInitial.includes('مدرس الرياضيات'), `Dashboard must list مدرس الرياضيات. Got: ${htmlInitial.slice(0, 300)}`);
    assert.ok(htmlInitial.includes('مدرس الفيزياء'), 'Dashboard must list مدرس الفيزياء');
    assert.ok(htmlInitial.includes('0 / 3 درجة مدخلة'), 'Math teacher must initially show 0 / 3');

    // Start LAN teacher portal, open term1Score, and submit grades from teacher mobile
    portal = createLanTeacherServer({
      db,
      appPath: process.cwd(),
      port: 0,
      host: '127.0.0.1',
    });
    await new Promise((resolve, reject) => {
      portal.server.once('listening', resolve);
      portal.server.once('error', reject);
    });
    const baseUrl = `http://127.0.0.1:${portal.server.address().port}`;
    await db.saveTeacherGradeEntryControl('ay-2026', 'term1Score', 'admin-1');

    const loginRes = await fetch(`${baseUrl}/api/teacher/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: baseUrl },
      body: JSON.stringify({ username: 'math.teacher', password: 'MathPass123!' }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.get('set-cookie') || '';
    const token = cookie.match(/school_teacher_session=([^;]+)/)?.[1];
    assert.ok(token);

    // Submit score = 0 for stu-1 and 88 for stu-2 via mobile LAN endpoint
    for (const [sid, val] of [
      ['stu-1', 0],
      ['stu-2', 88],
    ] as const) {
      const putRes: Response = await fetch(`${baseUrl}/api/teacher/assignments/assign-math-4a/grades/${sid}`, {
        method: 'PUT',
        headers: {
          cookie: `school_teacher_session=${token}`,
          origin: baseUrl,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ field: 'term1Score', value: val }),
      });
      assert.equal(putRes.status, 200, `mobile grade entry for ${sid} must succeed`);
    }

    // Reload from SQLite and update DashboardView props (mirrors onTeacherGradesUpdated -> reloadDataFromSqlite)
    const afterPartial = await loadDashboardProps();
    await act(async () => {
      root!.render(
        React.createElement(DashboardView, {
          academicYears: afterPartial.academicYears,
          classes: afterPartial.classes,
          sections: afterPartial.sections,
          subjects: afterPartial.subjects,
          students: afterPartial.students,
          grades: afterPartial.grades,
          users: afterPartial.users,
          settings,
          onNavigate: () => {},
        })
      );
    });
    await flushEffects();

    const partialStats = computeTeacherCompletionStats({
      teacherAssignments: afterPartial.assignments,
      users: afterPartial.users,
      effectiveYearId: 'ay-2026',
      activeClasses: afterPartial.classes,
      activeSections: afterPartial.sections,
      activeStudents: afterPartial.students,
      subjects: afterPartial.subjects,
      grades: afterPartial.grades,
      selectedStage: 'term1',
    });
    const mathPartial = partialStats.find((item) => item.teacher.id === mathTeacher.id)!;
    assert.equal(mathPartial.entered, 2, 'Score 0 and 88 must both count as entered');
    assert.equal(mathPartial.missing, 1);
    assert.equal(mathPartial.percent, 67);

    const htmlPartial = container.textContent || '';
    assert.ok(htmlPartial.includes('2 / 3 درجة مدخلة'), 'Dashboard UI must auto-update to 2 / 3');
    assert.ok(htmlPartial.includes('67%'), 'Dashboard UI must auto-update percentage to 67%');

    // Complete stu-3 via mobile LAN endpoint
    const finalPutRes: Response = await fetch(`${baseUrl}/api/teacher/assignments/assign-math-4a/grades/stu-3`, {
      method: 'PUT',
      headers: {
        cookie: `school_teacher_session=${token}`,
        origin: baseUrl,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ field: 'term1Score', value: 94 }),
    });
    assert.equal(finalPutRes.status, 200);

    const afterComplete = await loadDashboardProps();
    await act(async () => {
      root!.render(
        React.createElement(DashboardView, {
          academicYears: afterComplete.academicYears,
          classes: afterComplete.classes,
          sections: afterComplete.sections,
          subjects: afterComplete.subjects,
          students: afterComplete.students,
          grades: afterComplete.grades,
          users: afterComplete.users,
          settings,
          onNavigate: () => {},
        })
      );
    });
    await flushEffects();

    const htmlComplete = container.textContent || '';
    assert.ok(htmlComplete.includes('3 / 3 درجة مدخلة'), 'Dashboard UI must auto-update to 3 / 3');
    assert.ok(htmlComplete.includes('100%'), 'Dashboard UI must auto-update to 100%');
    assert.ok(htmlComplete.includes('مكتمل'), 'Dashboard UI must show مكتمل once all grades entered');

    // A transient IPC failure must not be presented as a genuine empty assignment list.
    const originalGetAssignments = (dom.window as any).electronAPI.db.getTeacherAssignments;
    (dom.window as any).electronAPI.db.getTeacherAssignments = async () => {
      throw new Error('temporary IPC failure');
    };
    await act(async () => {
      root!.render(
        React.createElement(DashboardView, {
          academicYears: afterComplete.academicYears,
          classes: afterComplete.classes,
          sections: afterComplete.sections,
          subjects: afterComplete.subjects,
          students: afterComplete.students,
          grades: afterComplete.grades,
          users: [...afterComplete.users],
          settings,
          onNavigate: () => {},
        })
      );
    });
    await flushEffects();
    const failedLoadText = container.textContent || '';
    assert.ok(failedLoadText.includes('تعذر تحديث تكليفات المدرسين'), 'Dashboard must expose assignment refresh failures');
    assert.ok(!failedLoadText.includes('لا توجد تكليفات مدرسين مسجلة لهذا العام الدراسي'), 'A failed request must not be shown as a confirmed empty list');
    assert.ok(failedLoadText.includes('مدرس الرياضيات'), 'Last successful assignment data must remain visible after a transient failure');

    (dom.window as any).electronAPI.db.getTeacherAssignments = originalGetAssignments;
    const retryBtn = Array.from(container.querySelectorAll('button')).find((button) => button.textContent?.includes('إعادة المحاولة'));
    assert.ok(retryBtn, 'Dashboard must offer retry after assignment loading fails');
    await act(async () => {
      retryBtn!.click();
    });
    await flushEffects();
    const retriedText = container.textContent || '';
    assert.ok(!retriedText.includes('تعذر تحديث تكليفات المدرسين'), 'Successful retry must clear the load error');
    assert.ok(retriedText.includes('مدرس الرياضيات'), 'Successful retry must restore the current assignment view');

    console.log('✅ All Dashboard Teacher Assignments & Completion Tracking Tests PASSED!');
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (root) {
      await act(async () => {
        root!.unmount();
      });
    }
    if (portal) {
      await portal.close();
    }
    await db._closeDb();
    if (fs.existsSync(testDataDir)) {
      fs.rmSync(testDataDir, { recursive: true, force: true });
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
