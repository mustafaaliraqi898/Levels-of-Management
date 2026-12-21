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

// Setup DOM & browser globals before importing react-dom/client or UI components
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

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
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
const { db: storageDb, buildGradeKey } = await import('../services/storage');
import type {
  AcademicYear,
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

async function flushEffects(ms = 240) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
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
  console.log('--- Running Teachers Management Overhaul Tests ---');

  await db._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data');
  if (fs.existsSync(testDataDir)) fs.rmSync(testDataDir, { recursive: true, force: true });
  fs.mkdirSync(testDataDir, { recursive: true });
  db._reopenDb();

  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';

  let portal: any = null;
  let root: ReturnType<typeof ReactDOMClient.createRoot> | null = null;

  try {
    await db.initDb();

    // Seed academic data
    await db.upsertYear({ id: 'ay-2026', name: '2026-2027', isCurrent: true });
    await db.upsertClass({
      id: 'cls-1',
      name: 'الأول المتوسط',
      stage: 'متوسط',
      order: 1,
      academicYearId: 'ay-2026',
      classType: 'non_final',
    });
    await db.upsertSection({ id: 'sec-a', classId: 'cls-1', name: 'أ' });
    await db.upsertSection({ id: 'sec-b', classId: 'cls-1', name: 'ب' });
    await db.upsertSubject({
      id: 'sub-ar',
      classId: 'cls-1',
      name: 'اللغة العربية',
      maxScore: 100,
      passScore: 50,
      order: 1,
    });
    await db.upsertSubject({
      id: 'sub-en',
      classId: 'cls-1',
      name: 'اللغة الإنكليزية',
      maxScore: 100,
      passScore: 50,
      order: 2,
    });
    await db.upsertStudent({
      id: 'stu-1',
      name: 'حيدر جاسم',
      seatNumber: 1,
      academicYearId: 'ay-2026',
      classId: 'cls-1',
      sectionId: 'sec-a',
      status: 'regular',
    });

    // Seed users
    await db.setupFirstAdmin('admin.master', 'AdminPass123!', 'admin.master@school.edu.iq');
    const linkedTeacher = await db.createTeacherAccount({
      username: 'ahmad.ar',
      fullName: 'أحمد العراقي',
      password: 'TeacherPass1!',
    });
    const unlinkedTeacher = await db.createTeacherAccount({
      username: 'zaid.temp',
      fullName: 'زيد المؤقت',
      password: 'TempPass123!',
    });
    const disabledTeacher = await db.createTeacherAccount({
      username: 'sara.en',
      fullName: 'سارة جبار',
      password: 'SaraPass123!',
    });
    await db.upsertUser({
      id: disabledTeacher.id,
      username: 'sara.en',
      fullName: 'سارة جبار',
      role: 'teacher',
      isActive: false,
      mustChangePassword: false,
    });
    await db.upsertUser({
      id: 'usr-viewer',
      username: 'viewer.user',
      fullName: 'مشاهد فقط',
      role: 'user',
      isActive: true,
      mustChangePassword: false,
    });

    // Give linkedTeacher an assignment + grade + activity log
    await db.saveTeacherAssignments(linkedTeacher.id, [
      {
        id: 'ta-ahmad-1',
        teacherId: linkedTeacher.id,
        classId: 'cls-1',
        sectionId: 'sec-a',
        subjectId: 'sub-ar',
        academicYearId: 'ay-2026',
        createdAt: new Date().toISOString(),
      },
    ]);
    await db.upsertGrade({
      id: buildGradeKey('ay-2026', 'cls-1', 'sec-a', 'sub-ar', 'stu-1'),
      academicYearId: 'ay-2026',
      classId: 'cls-1',
      sectionId: 'sec-a',
      subjectId: 'sub-ar',
      studentId: 'stu-1',
      term1Score: 84,
      midtermScore: null,
      term2Score: null,
      termYearlyScore: null,
      finalExamScore: null,
      finalScore: null,
      secondRoundScore: null,
      secondRoundFinalScore: null,
      lastUpdated: new Date().toISOString(),
    });
    await db.insertActivityLog({
      id: 'log-1',
      timestamp: new Date().toISOString(),
      actorId: linkedTeacher.id,
      actorUsername: 'ahmad.ar',
      actorRole: 'teacher',
      actionType: 'UPDATE_GRADE',
      sectionKey: 'grades',
      sectionLabel: 'رصد الدرجات',
      entityType: 'grade',
      entityId: 'stu-1',
      entityName: 'حيدر جاسم',
      description: 'رصد درجة الفصل الأول',
    });

    // =========================================================================
    // 1. Register real IPC handlers & verify RBAC + Deletion Safeguards
    // =========================================================================
    console.log('1. Testing IPC RBAC and checkUserDeletion / deleteEntity safeguards...');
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

    assert.ok(
      ipcHandlers.has('db:checkUserDeletion') &&
        ipcHandlers.has('db:deleteEntity') &&
        ipcHandlers.has('db:upsertUser') &&
        ipcHandlers.has('auth:adminResetUserPassword')
    );
    const checkDeletionHandler = ipcHandlers.get('db:checkUserDeletion')!;
    const deleteEntityHandler = ipcHandlers.get('db:deleteEntity')!;
    const upsertUserHandler = ipcHandlers.get('db:upsertUser')!;
    const adminResetPwdHandler = ipcHandlers.get('auth:adminResetUserPassword')!;
    const getAssignmentsHandler = ipcHandlers.get('db:getTeacherAssignments')!;
    const saveAssignmentsHandler = ipcHandlers.get('db:saveTeacherAssignments')!;
    const createTeacherHandler = ipcHandlers.get('auth:createTeacherAccount')!;

    sessionManager.activeSessions.clear();
    const adminEvent = createMockIpcEvent(701);
    const teacherEvent = createMockIpcEvent(702);
    const viewerEvent = createMockIpcEvent(703);
    const guestEvent = createMockIpcEvent(704);
    const evilEvent = createMockIpcEvent(701, 'https://evil.example.com/');

    sessionManager.createSession(701, { id: 'admin-1', username: 'admin.master', role: 'admin' });
    sessionManager.createSession(702, { id: linkedTeacher.id, username: 'ahmad.ar', role: 'teacher' });
    sessionManager.createSession(703, { id: 'usr-viewer', username: 'viewer.user', role: 'user' });

    // Security rejection checks
    assert.throws(() => checkDeletionHandler(teacherEvent, unlinkedTeacher.id), /مرفوضة أمنياً/);
    assert.throws(() => checkDeletionHandler(viewerEvent, unlinkedTeacher.id), /مرفوضة أمنياً/);
    assert.throws(() => checkDeletionHandler(guestEvent, unlinkedTeacher.id), /يجب تسجيل الدخول/);
    assert.throws(() => checkDeletionHandler(evilEvent, unlinkedTeacher.id), /Unauthorized sender origin/);

    // Linked teacher MUST be blocked from deletion & suggest disabling
    const linkedCheck = await checkDeletionHandler(adminEvent, linkedTeacher.id);
    assert.equal(linkedCheck.allowed, false);
    assert.equal(linkedCheck.suggestDisable, true);
    assert.equal(linkedCheck.counts.assignments, 1);
    assert.equal(linkedCheck.counts.grades, 1);
    assert.equal(linkedCheck.counts.activityLogs, 1);
    assert.ok(linkedCheck.reason?.includes('تعطيل الحساب'));

    await assert.rejects(
      () => deleteEntityHandler(adminEvent, 'users', linkedTeacher.id),
      /لا يمكن حذف حساب/
    );
    // Ensure assignments & grades were NOT wiped
    assert.equal((await db.getTeacherAssignments(linkedTeacher.id)).length, 1);
    assert.equal((await db.loadAll()).grades.length, 1);

    // Unlinked teacher passes checkUserDeletion
    const unlinkedCheck = await checkDeletionHandler(adminEvent, unlinkedTeacher.id);
    assert.equal(unlinkedCheck.allowed, true);
    assert.equal(unlinkedCheck.suggestDisable, false);

    // =========================================================================
    // 2. Render TeachersManagement in JSDOM & verify RTL table + Search + Filters
    // =========================================================================
    console.log('2. Testing RTL tabular display, search, and status filtering...');
    const helper = await db.loadAll();
    let usersProp: UserAccount[] = helper.users.map((u: any) => ({
      ...u,
      isActive: !!u.isActive,
      mustChangePassword: !!u.mustChangePassword,
    }));
    const academicYearsProp: AcademicYear[] = helper.academicYears.map((y: any) => ({
      ...y,
      isCurrent: !!y.isCurrent,
    }));
    const classesProp: SchoolClass[] = helper.classes;
    const sectionsProp: Section[] = helper.sections;
    const subjectsProp: Subject[] = helper.subjects;

    const refreshUsersFromSqlite = async () => {
      const latest = await db.loadAll();
      usersProp = latest.users.map((u: any) => ({
        ...u,
        isActive: !!u.isActive,
        mustChangePassword: !!u.mustChangePassword,
      }));
    };

    const container = dom.window.document.getElementById('root')!;
    root = ReactDOMClient.createRoot(container);

    const renderComponent = async () => {
      await act(async () => {
        root!.render(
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

    // Wire window.electronAPI backed by real IPC handlers & storageDb reload hook
    (storageDb as any).reloadDataFromSqlite = async () => {
      await refreshUsersFromSqlite();
      root!.render(
        React.createElement(TeachersManagement, {
          classes: classesProp,
          sections: sectionsProp,
          subjects: subjectsProp,
          academicYears: academicYearsProp,
          users: usersProp,
        })
      );
    };
    const mockElectronAPI = {
      db: {
        getTeacherAssignments: (tid?: string) => getAssignmentsHandler(adminEvent, tid),
        saveTeacherAssignments: (tid: string, rows: any[]) =>
          saveAssignmentsHandler(adminEvent, tid, rows),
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
        getLanStatus: async () => ({ enabled: true, port: 4510, addresses: [] }),
        getGradeEntryControl: async () => ({ activeField: null }),
        saveGradeEntryControl: async (_y: string, f: string | null) => ({ activeField: f }),
        openHotspotSettings: async () => ({ success: true }),
      },
    };
    (dom.window as any).electronAPI = mockElectronAPI;
    (globalThis as any).window.electronAPI = mockElectronAPI;

    await renderComponent();

    // Verify RTL table headers and rows
    const table = container.querySelector('table[dir="rtl"]');
    assert.ok(table, 'Teachers list must be rendered inside an RTL table');
    const headers = Array.from(table!.querySelectorAll('thead th')).map((th) => th.textContent?.trim());
    assert.deepEqual(headers, ['اسم المدرس', 'اسم المستخدم', 'حالة الحساب', 'الإجراءات']);

    const rows = Array.from(table!.querySelectorAll('tbody tr[data-teacher-row]'));
    assert.equal(rows.length, 3, 'All 3 teachers (2 active, 1 disabled) must appear initially');

    // Verify row action buttons (Edit primary + Delete red)
    const ahmadRow = table!.querySelector(`tr[data-teacher-row="${linkedTeacher.id}"]`)!;
    assert.ok(ahmadRow.textContent?.includes('أحمد العراقي'));
    assert.ok(ahmadRow.textContent?.includes('@ahmad.ar'));
    assert.ok(ahmadRow.textContent?.includes('مفعّل'));
    assert.ok(ahmadRow.textContent?.includes('1 تكليف دراسي'));

    const ahmadEditBtn = Array.from(ahmadRow.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('تعديل')
    );
    const ahmadDeleteBtn = Array.from(ahmadRow.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('حذف')
    );
    assert.ok(ahmadEditBtn && ahmadDeleteBtn, 'Each row must end with Edit and Delete buttons');
    assert.ok(ahmadEditBtn!.className.includes('#3156C9'), 'Edit button must use primary color');
    assert.ok(ahmadDeleteBtn!.className.includes('#C83D4B'), 'Delete button must use red danger color');

    // Search by name & username
    const searchInput = container.querySelector(
      'input[aria-label="ابحث باسم المدرس أو اسم المستخدم"]'
    ) as HTMLInputElement;
    assert.ok(searchInput, 'Search input must exist');

    await act(async () => {
      setInputValue(searchInput, 'sara.en');
    });
    assert.equal(table!.querySelectorAll('tbody tr[data-teacher-row]').length, 1);
    assert.ok(table!.textContent?.includes('سارة جبار'));

    await act(async () => {
      setInputValue(searchInput, 'العراقي');
    });
    assert.equal(table!.querySelectorAll('tbody tr[data-teacher-row]').length, 1);
    assert.ok(table!.textContent?.includes('أحمد العراقي'));

    await act(async () => {
      setInputValue(searchInput, '');
    });

    // Status filter buttons
    const activeFilterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'الحسابات المفعّلة'
    )!;
    const disabledFilterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'الحسابات المعطّلة'
    )!;
    const allFilterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'جميع الحسابات'
    )!;

    await act(async () => {
      activeFilterBtn.click();
    });
    assert.equal(table!.querySelectorAll('tbody tr[data-teacher-row]').length, 2);

    await act(async () => {
      disabledFilterBtn.click();
    });
    assert.equal(table!.querySelectorAll('tbody tr[data-teacher-row]').length, 1);
    assert.ok(table!.textContent?.includes('سارة جبار'));

    await act(async () => {
      allFilterBtn.click();
    });
    assert.equal(table!.querySelectorAll('tbody tr[data-teacher-row]').length, 3);

    // =========================================================================
    // 3. Edit Modal: blank password keeps old password, cancel discards, save persists
    // =========================================================================
    console.log('3. Testing Edit Modal flows (cancel, profile + assignments without password, password reset)...');
    const ahmadEditBtnFresh = Array.from(
      container.querySelector(`tr[data-teacher-row="${linkedTeacher.id}"]`)!.querySelectorAll('button')
    ).find((b) => b.textContent?.includes('تعديل'))!;
    await act(async () => {
      ahmadEditBtnFresh.click();
    });
    await flushEffects();

    const editModalTitle = Array.from(container.querySelectorAll('h4')).find((h) =>
      h.textContent?.includes('تعديل حساب المدرس')
    );
    assert.ok(editModalTitle, 'Edit modal must open over the current page');

    const pwdField = container.querySelector('#edit-teacher-new-password') as HTMLInputElement;
    assert.ok(pwdField, 'New password input must exist in Edit modal');
    assert.equal(pwdField.value, '', 'New password field MUST start empty and never reveal old password');

    // Modify name & hit Cancel -> must discard changes
    const modalRoot = editModalTitle!.closest('div.flex.flex-col')!;
    const nameInputInModal = modalRoot.querySelector('input[type="text"]:not([dir="ltr"])') as HTMLInputElement;
    await act(async () => {
      setInputValue(nameInputInModal, 'اسم مؤقت لن يُحفظ');
    });
    const cancelModalBtn = Array.from(modalRoot.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'إلغاء'
    )!;
    await act(async () => {
      cancelModalBtn.click();
    });
    await flushEffects();
    assert.ok(!container.textContent?.includes('اسم مؤقت لن يُحفظ'), 'Cancel must close modal and discard unsaved edits');

    // Re-open Edit Modal, update name, add another assignment, leave password BLANK, and Save
    const reopenedEditBtn = Array.from(
      container.querySelector(`tr[data-teacher-row="${linkedTeacher.id}"]`)!.querySelectorAll('button')
    ).find((b) => b.textContent?.includes('تعديل'))!;
    await act(async () => {
      reopenedEditBtn.click();
    });
    await flushEffects();

    const modal2Root = Array.from(container.querySelectorAll('h4'))
      .find((h) => h.textContent?.includes('تعديل حساب المدرس'))!
      .closest('div.flex.flex-col')!;
    const nameInput2 = modal2Root.querySelector('input[type="text"]:not([dir="ltr"])') as HTMLInputElement;
    await act(async () => {
      setInputValue(nameInput2, 'أحمد العراقي المعدل');
    });

    // Add second assignment in modal (cls-1, sec-b, sub-en, ay-2026)
    const modalSelects = Array.from(modal2Root.querySelectorAll('select')) as HTMLSelectElement[];
    // In modal: [0]=class, [1]=subject, [2]=year (when filter selects appear after assignments > 0: filterClass, filterSubject, copySection)
    const addClassSelect = modalSelects[0];
    await act(async () => {
      setSelectValue(addClassSelect, 'cls-1');
    });
    const secBCheckbox = Array.from(modal2Root.querySelectorAll('input[type="checkbox"]')).find(
      (cb) => cb.parentElement?.textContent?.trim() === 'ب'
    ) as HTMLInputElement;
    assert.ok(secBCheckbox, 'Section ب checkbox must exist');
    await act(async () => {
      secBCheckbox.click();
    });
    const modalSelectsAfterClass = Array.from(modal2Root.querySelectorAll('select')) as HTMLSelectElement[];
    await act(async () => {
      setSelectValue(modalSelectsAfterClass[1], 'sub-en');
      setSelectValue(modalSelectsAfterClass[2], 'ay-2026');
    });
    const addStagedBtn = Array.from(modal2Root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('إضافة التكليف إلى القائمة')
    )!;
    await act(async () => {
      addStagedBtn.click();
    });
    assert.ok(
      modal2Root.textContent?.includes('التكليفات والصلاحيات (2)'),
      'Staged assignments count inside Edit modal must update to 2'
    );

    const saveModalBtn = Array.from(modal2Root.querySelectorAll('button[type="submit"]')).find((b) =>
      b.textContent?.includes('حفظ التعديلات')
    ) as HTMLButtonElement;
    await act(async () => {
      saveModalBtn.click();
    });
    await flushEffects(300);

    // Verify DB & rendered UI updated immediately, and old password STILL works!
    const refreshedRow = container.querySelector(`tr[data-teacher-row="${linkedTeacher.id}"]`)!;
    assert.ok(refreshedRow.textContent?.includes('أحمد العراقي المعدل'));
    assert.ok(refreshedRow.textContent?.includes('2 تكليف دراسي'));
    const verifyOldPwd = await db.verifyCredentials('ahmad.ar', 'TeacherPass1!');
    assert.equal(verifyOldPwd.success, true, 'Leaving password blank must preserve existing password');

    // Re-open Edit Modal to set a new password -> verify old password fails and new works
    const editBtnForPwd = Array.from(refreshedRow.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('تعديل')
    )!;
    await act(async () => {
      editBtnForPwd.click();
    });
    await flushEffects();
    const pwdInput2 = container.querySelector('#edit-teacher-new-password') as HTMLInputElement;
    await act(async () => {
      setInputValue(pwdInput2, 'NewSecret99!');
    });
    const savePwdModalBtn = Array.from(container.querySelectorAll('button[type="submit"]')).find((b) =>
      b.textContent?.includes('حفظ التعديلات')
    ) as HTMLButtonElement;
    await act(async () => {
      savePwdModalBtn.click();
    });
    await flushEffects(300);

    assert.equal((await db.verifyCredentials('ahmad.ar', 'TeacherPass1!')).success, false);
    assert.equal((await db.verifyCredentials('ahmad.ar', 'NewSecret99!')).success, true);

    // =========================================================================
    // 4. Delete Modal: blocked linked teacher offers Disable -> blocks LAN & desktop login
    // =========================================================================
    console.log('4. Testing Delete Modal block + Disable fallback + LAN portal block...');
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
    const lanLoginBeforeDisable = await fetch(`${baseUrl}/api/teacher/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: baseUrl },
      body: JSON.stringify({ username: 'ahmad.ar', password: 'NewSecret99!' }),
    });
    assert.equal(lanLoginBeforeDisable.status, 200);
    const cookieHeader = lanLoginBeforeDisable.headers.get('set-cookie') || '';
    const sessionToken = cookieHeader.match(/school_teacher_session=([^;]+)/)?.[1];
    assert.ok(sessionToken);

    const ahmadDeleteBtnNow = Array.from(
      container.querySelector(`tr[data-teacher-row="${linkedTeacher.id}"]`)!.querySelectorAll('button')
    ).find((b) => b.textContent?.includes('حذف'))!;
    await act(async () => {
      ahmadDeleteBtnNow.click();
    });
    await flushEffects(350);

    assert.ok(container.textContent?.includes('تأكيد حذف حساب المدرس'));
    assert.ok(
      container.textContent?.includes('سجل درجات مرتبط'),
      `Expected delete block reason with grade count, got: ${container.textContent}`
    );
    const disableInsteadBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('تعطيل الحساب بدلاً من الحذف')
    );
    assert.ok(disableInsteadBtn, 'Delete modal must offer disabling the linked active account');

    await act(async () => {
      disableInsteadBtn!.click();
    });
    await flushEffects(300);

    // Verify account is disabled in table & login/LAN access is blocked while assignments remain intact
    const disabledAhmadRow = container.querySelector(`tr[data-teacher-row="${linkedTeacher.id}"]`)!;
    assert.ok(disabledAhmadRow.textContent?.includes('معطّل'));
    assert.equal((await db.getTeacherAssignments(linkedTeacher.id)).length, 2, 'Assignments must stay intact after disabling');

    const desktopLoginBlocked = await db.verifyCredentials('ahmad.ar', 'NewSecret99!');
    assert.equal(desktopLoginBlocked.success, false, 'Disabled teacher must not log in on desktop');

    const lanMeAfterDisable = await fetch(`${baseUrl}/api/teacher/me`, {
      headers: { cookie: `school_teacher_session=${sessionToken}` },
    });
    assert.equal(lanMeAfterDisable.status, 403, 'Disabled teacher must be blocked on LAN /api/teacher/me immediately');

    const lanPutAfterDisable = await fetch(`${baseUrl}/api/teacher/assignments/ta-ahmad-1/grades/stu-1`, {
      method: 'PUT',
      headers: {
        cookie: `school_teacher_session=${sessionToken}`,
        origin: baseUrl,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ field: 'term1Score', value: 99 }),
    });
    assert.ok(
      lanPutAfterDisable.status === 401 || lanPutAfterDisable.status === 403,
      `Disabled teacher must be blocked from writing grades on LAN, got ${lanPutAfterDisable.status}`
    );

    // =========================================================================
    // 5. Delete Modal: unlinked teacher deletes cleanly after confirmation
    // =========================================================================
    console.log('5. Testing confirmed deletion of unlinked teacher...');
    const zaidDeleteBtn = Array.from(
      container.querySelector(`tr[data-teacher-row="${unlinkedTeacher.id}"]`)!.querySelectorAll('button')
    ).find((b) => b.textContent?.includes('حذف'))!;
    await act(async () => {
      zaidDeleteBtn.click();
    });
    await flushEffects();

    const confirmDeleteBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('تأكيد الحذف')
    );
    assert.ok(confirmDeleteBtn, 'Unlinked teacher must show Confirm Delete button');

    await act(async () => {
      confirmDeleteBtn!.click();
    });
    await flushEffects(300);

    assert.equal(
      container.querySelector(`tr[data-teacher-row="${unlinkedTeacher.id}"]`),
      null,
      'Deleted teacher row must be removed from table immediately'
    );
    const remainingTeachers = (await db.loadAll()).users.filter((u: any) => u.role === 'teacher');
    assert.equal(remainingTeachers.length, 2);

    console.log('✅ All Teachers Management Overhaul Tests PASSED!');
  } finally {
    process.env.NODE_ENV = prevEnv;
    delete process.env.SCHOOL_GRADES_DATA_DIR;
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
