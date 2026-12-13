import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import React, { act } from 'react';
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
const dbMigrations = require('../../electron/db-migrations.cjs');

// Setup DOM & browser globals before importing React components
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
  (globalThis as any).requestAnimationFrame = (cb: FrameRequestCallback) =>
    setTimeout(() => cb(Date.now()), 0) as unknown as number;
}
if (typeof globalThis.cancelAnimationFrame === 'undefined') {
  (globalThis as any).cancelAnimationFrame = (id: number) => clearTimeout(id);
}
if (typeof (globalThis as any).IS_REACT_ACT_ENVIRONMENT === 'undefined') {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
}

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div><div id="portal-root"></div></body></html>', {
  url: 'http://localhost:3000/',
});
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).HTMLElement = dom.window.HTMLElement;
(globalThis as any).HTMLInputElement = dom.window.HTMLInputElement;
(globalThis as any).HTMLSelectElement = dom.window.HTMLSelectElement;
(globalThis as any).Element = dom.window.Element;
(globalThis as any).Node = dom.window.Node;
(globalThis as any).MouseEvent = dom.window.MouseEvent;
(globalThis as any).InputEvent = dom.window.InputEvent;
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

const ReactDOMClient = (await import('react-dom/client')).default;
const { TeachersManagement } = await import('../components/Management/TeachersManagement');
const TeacherPortalApp = (await import('../teacher-portal/TeacherPortalApp')).default;
const { db: storageDb } = await import('../services/storage');
import type {
  AcademicYear,
  ConnectedTeachersResponse,
  SchoolClass,
  Section,
  Subject,
  UserAccount,
} from '../types';

function createMockIpcEvent(senderId: number, urlString = 'http://localhost:3000/') {
  return {
    sender: { id: senderId },
    senderFrame: { url: urlString },
  };
}

async function flushEffects(ms = 120) {
  // Do not put a wall-clock timer inside async act(). TeachersManagement
  // mounts asynchronous IPC effects and a recurring presence poll; waiting
  // for real time inside act can leave the act scope pending indefinitely.
  // Let external promises/timers settle first, then synchronously flush React.
  await new Promise((resolve) => setTimeout(resolve, ms));
  await Promise.resolve();
  act(() => {});
}

function setInputValue(input: HTMLInputElement, value: string) {
  const prevValue = input.value;
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')?.set;
  assert.ok(setter, 'HTMLInputElement value setter must exist');
  setter.call(input, value);
  const tracker = (input as any)._valueTracker;
  if (tracker) {
    tracker.setValue(prevValue);
  }
  input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
}

function setSelectValue(select: HTMLSelectElement, value: string) {
  const prevValue = select.value;
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value')?.set;
  assert.ok(setter, 'HTMLSelectElement value setter must exist');
  setter.call(select, value);
  const tracker = (select as any)._valueTracker;
  if (tracker) {
    tracker.setValue(prevValue);
  }
  select.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
}

async function run() {
  console.log('--- Running Connected Teachers & Permission Control Tests ---');
  const originalSetInterval = globalThis.setInterval;
  const originalClearInterval = globalThis.clearInterval;
  let nextFakeIntervalId = 1;
  const fakeIntervalIds = new Set<number>();

  await db._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data-connected-teachers');
  if (fs.existsSync(testDataDir)) fs.rmSync(testDataDir, { recursive: true, force: true });
  fs.mkdirSync(testDataDir, { recursive: true });
  process.env.SCHOOL_GRADES_DATA_DIR = testDataDir;
  db._reopenDb();

  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  const originalFetch = globalThis.fetch;

  let portal: any = null;
  let adminRoot: ReturnType<typeof ReactDOMClient.createRoot> | null = null;
  let portalRoot: ReturnType<typeof ReactDOMClient.createRoot> | null = null;
  let nowMs = Date.now();
  const presenceListeners = new Set<(payload: ConnectedTeachersResponse) => void>();

  try {
    await db.initDb();
    assert.ok(
      (await db.getSchemaVersion()) >= dbMigrations.getLatestDefinedSchemaVersion(),
      'Migration v3 must apply cleanly'
    );

    // Seed academic context
    await db.upsertYear({ id: 'ay-2026', name: '2026-2027', isCurrent: true });
    await db.upsertClass({
      id: 'cls-1',
      name: 'الثالث المتوسط',
      stage: 'متوسط',
      order: 1,
      academicYearId: 'ay-2026',
      classType: 'final',
    });
    await db.upsertSection({ id: 'sec-a', classId: 'cls-1', name: 'أ' });
    await db.upsertSubject({
      id: 'sub-math',
      classId: 'cls-1',
      name: 'الرياضيات',
      maxScore: 100,
      passScore: 50,
      order: 1,
    });
    await db.upsertStudent({
      id: 'stu-1',
      name: 'مصطفى علي كاظم',
      seatNumber: 1,
      academicYearId: 'ay-2026',
      classId: 'cls-1',
      sectionId: 'sec-a',
      status: 'regular',
    });
    await db.saveTeacherGradeEntryControl('ay-2026', 'term1Score');

    // Seed admin, 2 teachers, and viewer
    await db.setupFirstAdmin('admin.master', 'AdminPass123!');
    const t1 = await db.createTeacherAccount({
      username: 'ali.math',
      fullName: 'علي حسن',
      password: 'TeacherPass1!',
    });
    const t2 = await db.createTeacherAccount({
      username: 'noor.math',
      fullName: 'نور كريم',
      password: 'TeacherPass2!',
    });
    await db.upsertUser({
      id: 'usr-viewer',
      username: 'viewer.user',
      fullName: 'مراقب',
      role: 'user',
      isActive: true,
      mustChangePassword: false,
    });

    await db.saveTeacherAssignments(t1.id, [
      {
        id: 'ta-t1-1',
        teacherId: t1.id,
        classId: 'cls-1',
        sectionId: 'sec-a',
        subjectId: 'sub-math',
        academicYearId: 'ay-2026',
        createdAt: new Date().toISOString(),
      },
    ]);
    await db.saveTeacherAssignments(t2.id, [
      {
        id: 'ta-t2-1',
        teacherId: t2.id,
        classId: 'cls-1',
        sectionId: 'sec-a',
        subjectId: 'sub-math',
        academicYearId: 'ay-2026',
        createdAt: new Date().toISOString(),
      },
    ]);

    // Start LAN teacher server with controllable clock & short timeout for deterministic tests
    portal = createLanTeacherServer({
      db,
      appPath: process.cwd(),
      port: 0,
      host: '127.0.0.1',
      presenceTimeoutMs: 160,
      nowProvider: () => nowMs,
      onPresenceChanged: (snapshot: ConnectedTeachersResponse) => {
        for (const listener of presenceListeners) {
          listener(snapshot);
        }
      },
    });
    await new Promise<void>((resolve, reject) => {
      portal.server.once('listening', resolve);
      portal.server.once('error', reject);
    });
    const baseUrl = `http://127.0.0.1:${portal.server.address().port}`;

    // Register IPC handlers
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
        lanTeacherServer: portal,
        getLanTeacherServer: () => portal,
        licenseManager: { assertActivated: () => {} },
        onLicenseActivated: () => {},
        updaterService: null,
      }
    );

    sessionManager.activeSessions.clear();
    const adminEvent = createMockIpcEvent(801);
    const teacherEvent = createMockIpcEvent(802);
    const viewerEvent = createMockIpcEvent(803);
    const guestEvent = createMockIpcEvent(804);
    const evilEvent = createMockIpcEvent(801, 'https://evil.example.com/');

    sessionManager.createSession(801, { id: 'admin-1', username: 'admin.master', role: 'admin' });
    sessionManager.createSession(802, { id: t1.id, username: 'ali.math', role: 'teacher' });
    sessionManager.createSession(803, { id: 'usr-viewer', username: 'viewer.user', role: 'user' });

    const getConnectedHandler = ipcHandlers.get('teacher:getConnectedTeachers')!;
    const setPermissionHandler = ipcHandlers.get('teacher:setTeacherGradeEntryPermission')!;
    const getAssignmentsHandler = ipcHandlers.get('db:getTeacherAssignments')!;
    const saveAssignmentsHandler = ipcHandlers.get('db:saveTeacherAssignments')!;
    const upsertUserHandler = ipcHandlers.get('db:upsertUser')!;
    const deleteEntityHandler = ipcHandlers.get('db:deleteEntity')!;
    const checkDeletionHandler = ipcHandlers.get('db:checkUserDeletion')!;
    const createTeacherHandler = ipcHandlers.get('auth:createTeacherAccount')!;
    const adminResetPwdHandler = ipcHandlers.get('auth:adminResetUserPassword')!;

    assert.equal(typeof getConnectedHandler, 'function', 'Connected teachers IPC handler must be registered');
    assert.equal(typeof setPermissionHandler, 'function', 'Teacher permission IPC handler must be registered');

    // =========================================================================
    // 1. IPC Security RBAC
    // =========================================================================
    console.log('1. Testing IPC RBAC for connected teachers and permission control...');
    await assert.rejects(() => getConnectedHandler(teacherEvent), /مرفوضة أمنياً/);
    await assert.rejects(() => getConnectedHandler(viewerEvent), /مرفوضة أمنياً/);
    await assert.rejects(() => getConnectedHandler(guestEvent), /يجب تسجيل الدخول/);
    await assert.rejects(() => getConnectedHandler(evilEvent), /Unauthorized sender origin/);

    await assert.rejects(() => setPermissionHandler(teacherEvent, t1.id, false), /مرفوضة أمنياً/);
    await assert.rejects(() => setPermissionHandler(viewerEvent, t1.id, false), /مرفوضة أمنياً/);
    await assert.rejects(() => setPermissionHandler(guestEvent, t1.id, false), /يجب تسجيل الدخول/);
    await assert.rejects(() => setPermissionHandler(evilEvent, t1.id, false), /Unauthorized sender origin/);

    // =========================================================================
    // 2. Render TeachersManagement: layout order, 3 KPIs, Create Teacher Modal
    // =========================================================================
    console.log('2. Testing TeachersManagement layout order, KPI cards & Create Teacher Modal...');
    const helper = await db.loadAll();
    let usersProp: UserAccount[] = helper.users.map((u: any) => ({
      ...u,
      isActive: !!u.isActive,
      gradeEntryEnabled: u.gradeEntryEnabled === undefined || u.gradeEntryEnabled === null ? true : !!u.gradeEntryEnabled,
      mustChangePassword: !!u.mustChangePassword,
    }));
    const academicYearsProp: AcademicYear[] = helper.academicYears.map((y: any) => ({
      ...y,
      isCurrent: !!y.isCurrent,
    }));
    const classesProp: SchoolClass[] = helper.classes;
    const sectionsProp: Section[] = helper.sections;
    const subjectsProp: Subject[] = helper.subjects;

    const adminContainer = dom.window.document.getElementById('root')!;
    adminRoot = ReactDOMClient.createRoot(adminContainer);

    const renderAdminView = async () => {
      // Rendering itself is synchronous; keep async act for the explicit
      // effects flushed below. Async act around a tree with polling effects
      // can remain pending in the JSDOM runner and stall the entire workflow.
      act(() => {
        adminRoot!.render(
          React.createElement(TeachersManagement, {
            classes: classesProp,
            sections: sectionsProp,
            subjects: subjectsProp,
            academicYears: academicYearsProp,
            users: usersProp,
          })
        );
      });
      await flushEffects();
    };

    (storageDb as any).reloadDataFromSqlite = async () => {
      const latest = await db.loadAll();
      usersProp = latest.users.map((u: any) => ({
        ...u,
        isActive: !!u.isActive,
        gradeEntryEnabled: u.gradeEntryEnabled === undefined || u.gradeEntryEnabled === null ? true : !!u.gradeEntryEnabled,
        mustChangePassword: !!u.mustChangePassword,
      }));
      act(() => {
        adminRoot!.render(
          React.createElement(TeachersManagement, {
            classes: classesProp,
            sections: sectionsProp,
            subjects: subjectsProp,
            academicYears: academicYearsProp,
            users: usersProp,
          })
        );
      });
    };

    const mockElectronAPI = {
      db: {
        getTeacherAssignments: (tid?: string) => getAssignmentsHandler(adminEvent, tid),
        saveTeacherAssignments: (tid: string, rows: any[]) => saveAssignmentsHandler(adminEvent, tid, rows),
        upsertUser: (user: any) => upsertUserHandler(adminEvent, user),
        deleteEntity: (table: string, id: string) => deleteEntityHandler(adminEvent, table, id),
        checkUserDeletion: (id: string) => checkDeletionHandler(adminEvent, id),
      },
      auth: {
        createTeacherAccount: (payload: any) => createTeacherHandler(adminEvent, payload),
        adminResetUserPassword: (userId: string, newPassword: string) =>
          adminResetPwdHandler(adminEvent, userId, newPassword),
      },
      teacher: {
        getLanStatus: async () => ({ enabled: true, port: portal.server.address().port, addresses: [] }),
        getGradeEntryControl: async () => ({ activeField: 'term1Score' }),
        saveGradeEntryControl: async (_y: string, f: string | null) => ({ activeField: f }),
        openHotspotSettings: async () => ({ success: true }),
        getConnectedTeachers: () => getConnectedHandler(adminEvent),
        setTeacherGradeEntryPermission: (tid: string, enabled: boolean) =>
          setPermissionHandler(adminEvent, tid, enabled),
        onPresenceUpdated: (cb: (payload: ConnectedTeachersResponse) => void) => {
          presenceListeners.add(cb);
          return () => {
            presenceListeners.delete(cb);
          };
        },
      },
    };
    (dom.window as any).electronAPI = mockElectronAPI;
    (globalThis as any).window.electronAPI = mockElectronAPI;

    // The component starts a 5-second presence polling interval. React's async
    // act() flush waits for scheduled work; a live recurring interval prevents
    // the act scope from settling in JSDOM. Presence changes are delivered
    // deterministically through onPresenceUpdated in this integration test,
    // so suppress browser polling timers while keeping real timeouts enabled.
    globalThis.setInterval = ((..._args: any[]) => {
      const id = nextFakeIntervalId++;
      fakeIntervalIds.add(id);
      return id as any;
    }) as typeof globalThis.setInterval;
    globalThis.clearInterval = ((id: any) => {
      if (typeof id === 'number' && fakeIntervalIds.has(id)) fakeIntervalIds.delete(id);
      else originalClearInterval(id);
    }) as typeof globalThis.clearInterval;

    await renderAdminView();
    console.log('   ✓ Admin view mounted and initial effects settled.');

    // Verify inline create form is removed from main page
    assert.equal(
      adminContainer.querySelector('[data-create-teacher-form="true"]'),
      null,
      'Create teacher form must NOT be always visible on the main page'
    );
    const openCreateBtn = adminContainer.querySelector('[data-open-create-teacher-modal="true"]') as HTMLButtonElement;
    assert.ok(openCreateBtn, 'Prominent button "إضافة حساب مدرس جديد" must exist at top');
    assert.ok(openCreateBtn.textContent?.includes('إضافة حساب مدرس جديد'));

    // Verify Connected Teachers section sits ABOVE Teacher Accounts section
    const connectedSection = adminContainer.querySelector('[data-connected-teachers-section="true"]')!;
    const accountsSection = adminContainer.querySelector('[data-teacher-accounts-section="true"]')!;
    assert.ok(connectedSection && accountsSection);
    assert.ok(
      Boolean(connectedSection.compareDocumentPosition(accountsSection) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING),
      'Connected Teachers section MUST sit above Teacher Accounts table'
    );

    // Verify 3 KPI cards start at 0
    assert.ok(adminContainer.querySelector('[data-kpi-connected-total="true"]')?.textContent?.includes('0'));
    assert.ok(adminContainer.querySelector('[data-kpi-connected-allowed="true"]')?.textContent?.includes('0'));
    assert.ok(adminContainer.querySelector('[data-kpi-connected-stopped="true"]')?.textContent?.includes('0'));

    // Open Create Teacher Modal & test validations + cancel + valid create
    await act(async () => {
      openCreateBtn.click();
    });
    await flushEffects();

    let createForm = adminContainer.querySelector('[data-create-teacher-form="true"]') as HTMLFormElement;
    assert.ok(createForm, 'Create Teacher Modal form must open');
    console.log('   ✓ Create Teacher modal opened.');

    const fullNameInput = createForm.querySelector('#create-teacher-fullname') as HTMLInputElement;
    const usernameInput = createForm.querySelector('#create-teacher-username') as HTMLInputElement;
    const pwdInput = createForm.querySelector('#create-teacher-password') as HTMLInputElement;
    const confirmPwdInput = createForm.querySelector('#create-teacher-confirm-password') as HTMLInputElement;

    // Validation 1: short password
    await act(async () => {
      setInputValue(fullNameInput, 'مدرس جديد');
      setInputValue(usernameInput, 'new.teacher');
      setInputValue(pwdInput, '123');
      setInputValue(confirmPwdInput, '123');
    });
    await act(async () => {
      createForm.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    });
    await flushEffects(60);
    assert.ok(createForm.querySelector('[role="alert"]')?.textContent?.includes('6 أحرف'));

    // Validation 2: mismatch password
    await act(async () => {
      setInputValue(pwdInput, 'StrongPass1!');
      setInputValue(confirmPwdInput, 'MismatchPass2!');
    });
    await act(async () => {
      createForm.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    });
    await flushEffects(60);
    assert.ok(createForm.querySelector('[role="alert"]')?.textContent?.includes('غير متطابقتين'));

    // Cancel discards entered fields and closes modal
    const cancelCreateBtn = Array.from(createForm.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'إلغاء'
    )!;
    await act(async () => {
      cancelCreateBtn.click();
    });
    await flushEffects();
    assert.equal(adminContainer.querySelector('[data-create-teacher-form="true"]'), null);

    // Re-open, fill valid teacher + initial assignment, submit -> auto-closes & updates table
    await act(async () => {
      (adminContainer.querySelector('[data-open-create-teacher-modal="true"]') as HTMLButtonElement).click();
    });
    await flushEffects();
    createForm = adminContainer.querySelector('[data-create-teacher-form="true"]') as HTMLFormElement;
    await act(async () => {
      setInputValue(createForm.querySelector('#create-teacher-fullname') as HTMLInputElement, 'زينب فاضل');
      setInputValue(createForm.querySelector('#create-teacher-username') as HTMLInputElement, 'zainab.math');
      setInputValue(createForm.querySelector('#create-teacher-password') as HTMLInputElement, 'ZainabPass1!');
      setInputValue(createForm.querySelector('#create-teacher-confirm-password') as HTMLInputElement, 'ZainabPass1!');
    });
    const createSelects = Array.from(createForm.querySelectorAll('select')) as HTMLSelectElement[];
    await act(async () => {
      setSelectValue(createSelects[0], 'cls-1');
    });
    const secACheck = Array.from(createForm.querySelectorAll('input[type="checkbox"]')).find(
      (cb) => cb.parentElement?.textContent?.trim() === 'أ'
    ) as HTMLInputElement;
    await act(async () => {
      secACheck.click();
    });
    const createSelects2 = Array.from(createForm.querySelectorAll('select')) as HTMLSelectElement[];
    await act(async () => {
      setSelectValue(createSelects2[1], 'sub-math');
      setSelectValue(createSelects2[2], 'ay-2026');
    });
    const submitCreateBtn = Array.from(createForm.querySelectorAll('button[type="submit"]'))[0] as HTMLButtonElement;
    await act(async () => {
      submitCreateBtn.click();
    });
    await flushEffects(220);

    assert.equal(adminContainer.querySelector('[data-create-teacher-form="true"]'), null, 'Modal must close after save');
    assert.ok(adminContainer.textContent?.includes('زينب فاضل'));
    assert.ok(adminContainer.textContent?.includes('1 تكليف دراسي'));
    console.log('   ✓ Create Teacher modal validation and save completed.');

    // =========================================================================
    // 3. True Grade-Entry Presence (login does NOT connect; heartbeat DOES)
    // =========================================================================
    console.log('3. Testing true presence: login alone does NOT mark connected, grade_entry heartbeat DOES...');
    const t1Login = await originalFetch(`${baseUrl}/api/teacher/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: baseUrl },
      body: JSON.stringify({ username: 'ali.math', password: 'TeacherPass1!' }),
    });
    assert.equal(t1Login.status, 200);
    const t1Cookie = (t1Login.headers.get('set-cookie') || '').match(/school_teacher_session=([^;]+)/)![1];

    // Still 0 connected after login only!
    let connectedSnap = await getConnectedHandler(adminEvent);
    assert.equal(connectedSnap.summary.totalConnected, 0, 'Login alone must NOT count teacher as connected');

    // Non-grade-entry page heartbeat must NOT mark connected
    const nonGradeHb = await originalFetch(`${baseUrl}/api/teacher/heartbeat`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: baseUrl,
        cookie: `school_teacher_session=${t1Cookie}`,
      },
      body: JSON.stringify({ page: 'home' }),
    });
    assert.equal(nonGradeHb.status, 200);
    connectedSnap = await getConnectedHandler(adminEvent);
    assert.equal(connectedSnap.summary.totalConnected, 0);

    // Active grade_entry heartbeat marks t1 connected
    const t1Hb = await originalFetch(`${baseUrl}/api/teacher/heartbeat`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: baseUrl,
        cookie: `school_teacher_session=${t1Cookie}`,
      },
      body: JSON.stringify({ page: 'grade_entry' }),
    });
    assert.equal(t1Hb.status, 200);
    await flushEffects(80);

    assert.ok(adminContainer.querySelector('[data-kpi-connected-total="true"]')?.textContent?.includes('1'));
    assert.ok(adminContainer.querySelector('[data-kpi-connected-allowed="true"]')?.textContent?.includes('1'));
    assert.ok(adminContainer.querySelector('[data-kpi-connected-stopped="true"]')?.textContent?.includes('0'));
    assert.ok(adminContainer.querySelector(`[data-connected-row="${t1.id}"]`)?.textContent?.includes('متصل الآن'));

    // Teacher 2 connects as well
    const t2Login = await originalFetch(`${baseUrl}/api/teacher/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: baseUrl },
      body: JSON.stringify({ username: 'noor.math', password: 'TeacherPass2!' }),
    });
    assert.equal(t2Login.status, 200);
    const t2Cookie = (t2Login.headers.get('set-cookie') || '').match(/school_teacher_session=([^;]+)/)![1];
    await originalFetch(`${baseUrl}/api/teacher/heartbeat`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: baseUrl,
        cookie: `school_teacher_session=${t2Cookie}`,
      },
      body: JSON.stringify({ page: 'grade_entry' }),
    });
    await flushEffects(80);

    assert.ok(adminContainer.querySelector('[data-kpi-connected-total="true"]')?.textContent?.includes('2'));
    assert.ok(adminContainer.querySelector('[data-kpi-connected-allowed="true"]')?.textContent?.includes('2'));

    // =========================================================================
    // 4. Stop permission from Connected Table + Read-only Teacher Portal + Audit Log
    // =========================================================================
    console.log('4. Testing Stop toggle from Connected table -> TeacherPortalApp read-only + 403 + Audit Log...');
    const stopBtnT1 = adminContainer.querySelector(`[data-toggle-connected-permission="${t1.id}"]`) as HTMLButtonElement;
    assert.ok(stopBtnT1 && stopBtnT1.textContent?.includes('إيقاف'));
    await act(async () => {
      stopBtnT1.click();
    });
    await flushEffects(160);

    assert.ok(adminContainer.querySelector('[data-kpi-connected-total="true"]')?.textContent?.includes('2'));
    assert.ok(adminContainer.querySelector('[data-kpi-connected-allowed="true"]')?.textContent?.includes('1'));
    assert.ok(adminContainer.querySelector('[data-kpi-connected-stopped="true"]')?.textContent?.includes('1'));

    const t1ConnRow = adminContainer.querySelector(`[data-connected-row="${t1.id}"]`)!;
    assert.ok(t1ConnRow.textContent?.includes('موقوف'));
    assert.ok(t1ConnRow.querySelector(`[data-toggle-connected-permission="${t1.id}"]`)?.textContent?.includes('تشغيل'));

    // Confirm Teacher 1 remains active (isActive=true) while gradeEntryEnabled=false
    const t1DbRow = (await db.loadAll()).users.find((u: any) => u.id === t1.id);
    assert.equal(Boolean(t1DbRow.isActive), true, 'Stopping grade entry must NOT disable account login');
    assert.equal(Boolean(t1DbRow.gradeEntryEnabled), false, 'gradeEntryEnabled must be false in DB');

    // Confirm audit log entry recorded
    const logsAfterStop = await db.queryActivityLogs({ limit: 10 });
    const stopLog = logsAfterStop.find((l: any) => l.entityId === t1.id && l.actionType === 'UPDATE_USER');
    assert.ok(stopLog, 'Stopping grade entry must create an activity_logs record');
    assert.ok(stopLog.description.includes('إيقاف صلاحية إدخال الدرجات'));

    // Verify GET /api/teacher/me returns 200, PUT returns 403 GRADE_ENTRY_DISABLED
    const meWhenStopped = await originalFetch(`${baseUrl}/api/teacher/me`, {
      headers: { cookie: `school_teacher_session=${t1Cookie}` },
    });
    assert.equal(meWhenStopped.status, 200);
    const mePayload = (await meWhenStopped.json()) as any;
    assert.equal(mePayload.workspace.teacher.gradeEntryEnabled, false);

    const putWhenStopped = await originalFetch(`${baseUrl}/api/teacher/assignments/ta-t1-1/grades/stu-1`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        origin: baseUrl,
        cookie: `school_teacher_session=${t1Cookie}`,
      },
      body: JSON.stringify({ field: 'term1Score', value: 88 }),
    });
    assert.equal(putWhenStopped.status, 403);
    const putErrPayload = (await putWhenStopped.json()) as any;
    assert.equal(putErrPayload.code, 'GRADE_ENTRY_DISABLED');

    // Render TeacherPortalApp against real LAN server for t1 and assert read-only banner + plain-text cells
    (globalThis as any).fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input.toString();
      const targetUrl = urlStr.startsWith('/') ? `${baseUrl}${urlStr}` : urlStr;
      return originalFetch(targetUrl, {
        ...init,
        headers: {
          ...(init?.headers || {}),
          origin: baseUrl,
          cookie: `school_teacher_session=${t1Cookie}`,
        },
      });
    };

    const portalContainer = dom.window.document.getElementById('portal-root')!;
    portalRoot = ReactDOMClient.createRoot(portalContainer);
    await act(async () => {
      portalRoot!.render(React.createElement(TeacherPortalApp));
    });
    await flushEffects(220);

    // Open section roster inside TeacherPortalApp
    const openSectionBtn = Array.from(portalContainer.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('فتح سجل الدرجات')
    );
    assert.ok(openSectionBtn, 'TeacherPortalApp should show section button in read-only mode');
    await act(async () => {
      openSectionBtn!.click();
    });
    await flushEffects(220);

    const stoppedBanner = portalContainer.querySelector('[data-grade-entry-stopped-banner="true"]');
    assert.ok(stoppedBanner, 'Stopped permission banner must be visible on TeacherPortalApp');
    assert.ok(
      stoppedBanner!.textContent?.includes('تم إيقاف صلاحية إدخال الدرجات من قبل مدير النظام. يمكنك معاينة البيانات فقط.')
    );
    assert.equal(
      portalContainer.querySelectorAll('table input').length,
      0,
      'Grade inputs MUST be replaced with read-only text cells when permission is stopped'
    );
    assert.ok(portalContainer.textContent?.includes('مصطفى علي كاظم'));

    // Unmount TeacherPortalApp cleanly
    await act(async () => {
      portalRoot!.unmount();
    });
    portalRoot = null;

    // =========================================================================
    // 5. Persistence across DB restart + Re-enable via Edit Modal
    // =========================================================================
    console.log('5. Testing persistence across restart and Edit Teacher Modal permission toggle...');
    await db._closeDb();
    db._reopenDb();
    await db.initDb();
    const persistedUser = (await db.loadAll()).users.find((u: any) => u.id === t1.id);
    assert.equal(Boolean(persistedUser.gradeEntryEnabled), false, 'Stopped permission MUST persist across restart');

    // Re-open Edit Modal for t1 -> assert button shows stopped -> click Enable -> save
    const editBtnT1 = Array.from(
      adminContainer.querySelector(`tr[data-teacher-row="${t1.id}"]`)!.querySelectorAll('button')
    ).find((b) => b.textContent?.includes('تعديل'))!;
    await act(async () => {
      editBtnT1.click();
    });
    await flushEffects(150);

    const enablePermBtn = adminContainer.querySelector('[data-edit-grade-permission="enable"]') as HTMLButtonElement;
    const disablePermBtn = adminContainer.querySelector('[data-edit-grade-permission="disable"]') as HTMLButtonElement;
    assert.ok(enablePermBtn && disablePermBtn);
    assert.equal(disablePermBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(enablePermBtn.getAttribute('aria-pressed'), 'false');

    await act(async () => {
      enablePermBtn.click();
    });
    const saveEditBtn = Array.from(adminContainer.querySelectorAll('button[type="submit"]')).find((b) =>
      b.textContent?.includes('حفظ التعديلات')
    ) as HTMLButtonElement;
    await act(async () => {
      saveEditBtn.click();
    });
    await flushEffects(220);

    const reEnabledUser = (await db.loadAll()).users.find((u: any) => u.id === t1.id);
    assert.equal(Boolean(reEnabledUser.gradeEntryEnabled), true);
    assert.ok(adminContainer.querySelector('[data-kpi-connected-allowed="true"]')?.textContent?.includes('2'));
    assert.ok(adminContainer.querySelector('[data-kpi-connected-stopped="true"]')?.textContent?.includes('0'));

    // Teacher 1 can now write grades again (HTTP 200)
    const putWhenEnabled = await originalFetch(`${baseUrl}/api/teacher/assignments/ta-t1-1/grades/stu-1`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        origin: baseUrl,
        cookie: `school_teacher_session=${t1Cookie}`,
      },
      body: JSON.stringify({ field: 'term1Score', value: 91 }),
    });
    assert.equal(putWhenEnabled.status, 200);

    // =========================================================================
    // 6. Real disconnect, logout, and heartbeat timeout sweep cleanup
    // =========================================================================
    console.log('6. Testing disconnect, logout, and heartbeat timeout removal (no phantom sessions)...');
    await originalFetch(`${baseUrl}/api/teacher/disconnect`, {
      method: 'POST',
      headers: { origin: baseUrl, cookie: `school_teacher_session=${t1Cookie}` },
    });
    connectedSnap = await getConnectedHandler(adminEvent);
    assert.equal(connectedSnap.summary.totalConnected, 1, 'Disconnect must remove teacher immediately');

    await originalFetch(`${baseUrl}/api/teacher/logout`, {
      method: 'POST',
      headers: { origin: baseUrl, cookie: `school_teacher_session=${t2Cookie}` },
    });
    connectedSnap = await getConnectedHandler(adminEvent);
    assert.equal(connectedSnap.summary.totalConnected, 0, 'Logout must remove teacher immediately');

    // Heartbeat expiry sweep test
    const t2Relogin = await originalFetch(`${baseUrl}/api/teacher/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: baseUrl },
      body: JSON.stringify({ username: 'noor.math', password: 'TeacherPass2!' }),
    });
    const t2Cookie2 = (t2Relogin.headers.get('set-cookie') || '').match(/school_teacher_session=([^;]+)/)![1];
    await originalFetch(`${baseUrl}/api/teacher/heartbeat`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: baseUrl,
        cookie: `school_teacher_session=${t2Cookie2}`,
      },
      body: JSON.stringify({ page: 'grade_entry' }),
    });
    assert.equal((await getConnectedHandler(adminEvent)).summary.totalConnected, 1);

    nowMs += 500;
    await new Promise((resolve) => setTimeout(resolve, 220));
    assert.equal(
      (await getConnectedHandler(adminEvent)).summary.totalConnected,
      0,
      'Expired heartbeat sessions must be swept automatically'
    );

    console.log('✅ All Connected Teachers & Permission Control Tests PASSED!');
  } finally {
    globalThis.setInterval = originalSetInterval;
    globalThis.clearInterval = originalClearInterval;
    fakeIntervalIds.clear();
    globalThis.fetch = originalFetch;
    process.env.NODE_ENV = prevEnv;
    delete process.env.SCHOOL_GRADES_DATA_DIR;
    if (portalRoot) {
      await act(async () => {
        portalRoot!.unmount();
      });
    }
    if (adminRoot) {
      await act(async () => {
        adminRoot!.unmount();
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

run()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
