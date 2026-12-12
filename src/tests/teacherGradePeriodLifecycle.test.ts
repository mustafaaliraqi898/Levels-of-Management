import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const { createLanTeacherServer } = require('../../electron/lan-teacher-server.cjs');
const db = require('../../electron/database.cjs');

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

const { TeachersManagement } = await import('../components/Management/TeachersManagement');
const TeacherPortalApp = (await import('../teacher-portal/TeacherPortalApp')).default;

async function startPortalWithDb() {
  const portal = createLanTeacherServer({
    db,
    appPath: process.cwd(),
    port: 0,
    host: '127.0.0.1',
  });
  await new Promise((resolve, reject) => {
    portal.server.once('listening', resolve);
    portal.server.once('error', reject);
  });
  const address = portal.server.address();
  return {
    portal,
    baseUrl: `http://127.0.0.1:${address.port}`,
  };
}

async function loginTeacher(baseUrl: string, username: string, password: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/teacher/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: baseUrl },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(res.status, 200, 'teacher login must succeed');
  const cookie = res.headers.get('set-cookie') || '';
  const token = cookie.match(/school_teacher_session=([^;]+)/)?.[1];
  assert.ok(token, 'session cookie token must be present');
  return token!;
}

async function run() {
  console.log('--- Running Teacher Grade Entry Period Auto-Close Lifecycle Tests ---');

  await db._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data');
  if (fs.existsSync(testDataDir)) fs.rmSync(testDataDir, { recursive: true, force: true });
  fs.mkdirSync(testDataDir, { recursive: true });
  db._reopenDb();

  try {
    await db.initDb();

    // Seed academic years, class, section, subject, students, admin & teacher
    await db.upsertYear({ id: 'year-active', name: '2026-2027', isCurrent: true });
    await db.upsertYear({ id: 'year-other', name: '2025-2026', isCurrent: false });
    await db.upsertClass({
      id: 'cls-1',
      name: 'الخامس العلمي',
      stage: 'الخامس',
      order: 1,
      academicYearId: 'year-active',
      classType: 'non_final',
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
      name: 'طالب أول',
      seatNumber: 1,
      academicYearId: 'year-active',
      classId: 'cls-1',
      sectionId: 'sec-a',
    });
    await db.upsertStudent({
      id: 'stu-2',
      name: 'طالب ثاني',
      seatNumber: 2,
      academicYearId: 'year-active',
      classId: 'cls-1',
      sectionId: 'sec-a',
    });

    const teacher = await db.createTeacherAccount({
      username: 'teacher.mobile',
      fullName: 'مدرس الهاتف',
      password: 'password123',
    });
    await db.saveTeacherAssignments(teacher.id, [
      {
        id: 'assign-1',
        teacherId: teacher.id,
        classId: 'cls-1',
        sectionId: 'sec-a',
        subjectId: 'sub-math',
        academicYearId: 'year-active',
        createdAt: new Date().toISOString(),
      },
    ]);

    // Verify clean initial closed state
    const initialControl = await db.getTeacherGradeEntryControl('year-active');
    assert.equal(initialControl.activeField, null, 'initial grade entry state must be closed');

    // =========================================================================
    // Steps 1 & 2: Open Term 1 and submit grades from teacher phone
    // =========================================================================
    console.log('Step 1-2: Open Term 1 and submit grades from teacher phone...');
    let session1 = await startPortalWithDb();
    let cookieToken = await loginTeacher(session1.baseUrl, 'teacher.mobile', 'password123');

    await db.saveTeacherGradeEntryControl('year-active', 'term1Score', 'admin-1');
    const openedControl = await db.getTeacherGradeEntryControl('year-active');
    assert.equal(openedControl.activeField, 'term1Score');

    // UI refresh (re-calling initDb during the SAME running session) must NOT close the period
    await db.initDb();
    assert.equal(
      (await db.getTeacherGradeEntryControl('year-active')).activeField,
      'term1Score',
      'UI refresh / repeated initDb during active session must not close open grade period'
    );

    const insertRes = await fetch(`${session1.baseUrl}/api/teacher/assignments/assign-1/grades/stu-1`, {
      method: 'PUT',
      headers: {
        cookie: `school_teacher_session=${cookieToken}`,
        origin: session1.baseUrl,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ field: 'term1Score', value: 84 }),
    });
    assert.equal(insertRes.status, 200, 'mobile teacher must be able to insert Term 1 grade while open');
    const insertJson = await insertRes.json();
    assert.equal(insertJson.record.term1Score, 84);

    // =========================================================================
    // Steps 3 & 4: Graceful shutdown closes LAN server + persists closed state
    // =========================================================================
    console.log('Step 3-4: Close manager app gracefully and verify mobile requests fail...');
    await session1.portal.close();
    await db.closeAllTeacherGradeEntryPeriods('window-close');

    // Verify stale HTTP request to closed server fails
    await assert.rejects(
      () => fetch(`${session1.baseUrl}/api/teacher/assignments/assign-1/grades/stu-1`, {
        method: 'PUT',
        headers: {
          cookie: `school_teacher_session=${cookieToken}`,
          origin: session1.baseUrl,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ field: 'term1Score', value: 99 }),
      }),
      'mobile HTTP request must be rejected after server shuts down'
    );

    // Verify DB check rejects both edits and new inserts even directly
    await assert.rejects(
      () => db.saveTeacherGrade(teacher.id, 'assign-1', 'stu-1', 'term1Score', 99),
      /الإدخال مغلق/,
      'editing existing grade must be rejected when closed'
    );
    await assert.rejects(
      () => db.saveTeacherGrade(teacher.id, 'assign-1', 'stu-2', 'term1Score', 77),
      /الإدخال مغلق/,
      'inserting new grade must be rejected when closed'
    );

    await db._closeDb();

    // =========================================================================
    // Steps 5, 6 & 7: Restart manager app -> period MUST remain closed & reject mobile writes
    // =========================================================================
    console.log('Step 5-7: Restart manager app, confirm closed state persists, and reject mobile writes...');
    db._reopenDb();
    await db.initDb();

    const controlAfterRestart = await db.getTeacherGradeEntryControl('year-active');
    assert.equal(controlAfterRestart.activeField, null, 'restarted app must keep grade entry closed');

    let session2 = await startPortalWithDb();
    cookieToken = await loginTeacher(session2.baseUrl, 'teacher.mobile', 'password123');

    // Teacher refreshes / opens roster from mobile -> activeField is null
    const rosterAfterRestart = await fetch(`${session2.baseUrl}/api/teacher/assignments/assign-1/roster`, {
      headers: { cookie: `school_teacher_session=${cookieToken}` },
    });
    assert.equal(rosterAfterRestart.status, 200);
    const rosterJson = await rosterAfterRestart.json();
    assert.equal(rosterJson.gradeEntryControl.activeField, null, 'mobile roster must show closed period');
    // Existing grade MUST remain intact (no delete / zeroing)
    const stu1 = rosterJson.students.find((s: any) => s.id === 'stu-1');
    assert.equal(stu1.term1Score, 84, 'previously entered grade must stay intact');

    // Attempt new insert from mobile -> HTTP 403 rejected
    const blockedInsert = await fetch(`${session2.baseUrl}/api/teacher/assignments/assign-1/grades/stu-2`, {
      method: 'PUT',
      headers: {
        cookie: `school_teacher_session=${cookieToken}`,
        origin: session2.baseUrl,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ field: 'term1Score', value: 65 }),
    });
    assert.equal(blockedInsert.status, 403, 'mobile insert while closed must return 403');
    const blockedInsertJson = await blockedInsert.json();
    assert.match(blockedInsertJson.error, /الإدخال مغلق/);

    // Attempt editing existing grade from mobile -> HTTP 403 rejected & original preserved
    const blockedEdit = await fetch(`${session2.baseUrl}/api/teacher/assignments/assign-1/grades/stu-1`, {
      method: 'PUT',
      headers: {
        cookie: `school_teacher_session=${cookieToken}`,
        origin: session2.baseUrl,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ field: 'term1Score', value: 12 }),
    });
    assert.equal(blockedEdit.status, 403, 'mobile edit while closed must return 403');

    const storedAfterBlocked = await db.get('SELECT term1Score FROM grades WHERE studentId = ?', ['stu-1']);
    assert.equal(storedAfterBlocked.term1Score, 84, 'blocked edit must not modify saved grade');

    // =========================================================================
    // Steps 8 & 9: Admin manually re-opens Term 1 -> mobile insert & edit work again
    // =========================================================================
    console.log('Step 8-9: Admin manually re-opens Term 1 and teacher resumes entry...');
    await db.saveTeacherGradeEntryControl('year-active', 'term1Score', 'admin-1');

    const editAfterReopen = await fetch(`${session2.baseUrl}/api/teacher/assignments/assign-1/grades/stu-1`, {
      method: 'PUT',
      headers: {
        cookie: `school_teacher_session=${cookieToken}`,
        origin: session2.baseUrl,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ field: 'term1Score', value: 90 }),
    });
    assert.equal(editAfterReopen.status, 200);
    assert.equal((await editAfterReopen.json()).record.term1Score, 90);

    const insertAfterReopen = await fetch(`${session2.baseUrl}/api/teacher/assignments/assign-1/grades/stu-2`, {
      method: 'PUT',
      headers: {
        cookie: `school_teacher_session=${cookieToken}`,
        origin: session2.baseUrl,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ field: 'term1Score', value: 78 }),
    });
    assert.equal(insertAfterReopen.status, 200);
    assert.equal((await insertAfterReopen.json()).record.term1Score, 78);

    // =========================================================================
    // Step 10: Unexpected crash / power loss simulation -> next startup starts CLOSED
    // =========================================================================
    console.log('Step 10: Simulate unexpected process crash while period was open -> next startup MUST close it...');
    await db.saveTeacherGradeEntryControl('year-active', 'midtermScore', 'admin-1');
    await db.saveTeacherGradeEntryControl('year-other', 'term2Score', 'admin-1');
    assert.equal((await db.getTeacherGradeEntryControl('year-active')).activeField, 'midtermScore');

    // Simulate sudden kill: close LAN server/DB WITHOUT calling closeAllTeacherGradeEntryPeriods
    await session2.portal.close();
    await db._closeDb();

    // Next startup boots and initializes SQLite
    db._reopenDb();
    await db.initDb();

    assert.equal(
      (await db.getTeacherGradeEntryControl('year-active')).activeField,
      null,
      'after unexpected crash, active year MUST start closed'
    );
    assert.equal(
      (await db.getTeacherGradeEntryControl('year-other')).activeField,
      null,
      'after unexpected crash, all years MUST start closed'
    );

    const session3 = await startPortalWithDb();
    try {
      const token3 = await loginTeacher(session3.baseUrl, 'teacher.mobile', 'password123');
      const blockedAfterCrash = await fetch(`${session3.baseUrl}/api/teacher/assignments/assign-1/grades/stu-1`, {
        method: 'PUT',
        headers: {
          cookie: `school_teacher_session=${token3}`,
          origin: session3.baseUrl,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ field: 'midtermScore', value: 88 }),
      });
      assert.equal(blockedAfterCrash.status, 403, 'teacher write after crash-recovery startup must be rejected');

      // Existing grades must remain preserved after crash + restart
      const preservedRoster = await db.getTeacherClassRoster(teacher.id, 'assign-1');
      assert.equal(preservedRoster.students.find((s: any) => s.id === 'stu-1')?.term1Score, 90);
      assert.equal(preservedRoster.students.find((s: any) => s.id === 'stu-2')?.term1Score, 78);
    } finally {
      await session3.portal.close();
    }

    // =========================================================================
    // Step 11: Verify Electron main.cjs shutdown/startup hooks & UI components
    // =========================================================================
    console.log('Step 11: Verify Electron main.cjs hooks & UI components...');
    const mainSrc = fs.readFileSync(path.join(process.cwd(), 'electron/main.cjs'), 'utf-8');
    assert.ok(mainSrc.includes('finalizeAppShutdown'), 'main.cjs must implement centralized shutdown cleanup');
    assert.ok(mainSrc.includes("app.on('before-quit'"), 'main.cjs must handle before-quit');
    assert.ok(mainSrc.includes("mainWindow.on('close'"), 'main.cjs must handle mainWindow close');
    assert.ok(mainSrc.includes("closeAllTeacherGradeEntryPeriods('system-startup')"), 'main.cjs startup must guarantee closed periods before LAN server');

    const adminUiHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(TeachersManagement, {
        classes: [],
        sections: [],
        subjects: [],
        academicYears: [{ id: 'year-active', name: '2026-2027', isCurrent: true }],
        users: [],
      })
    );
    assert.ok(adminUiHtml.includes('إغلاق إدخال الدرجات'), 'Admin UI must include closed option');
    assert.ok(adminUiHtml.includes('الإدخال مغلق'), 'Admin UI must start showing closed badge');
    assert.ok(adminUiHtml.includes('حفظ الفترة'), 'Admin UI must include Save Period button');

    const teacherPreviewHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(TeacherPortalApp as React.ComponentType<{ previewMode?: boolean }>, { previewMode: true })
    );
    assert.ok(teacherPreviewHtml.includes('بوابة المدرّس'));
  } finally {
    await db._closeDb();
  }

  console.log('✅ All Teacher Grade Entry Period Auto-Close Lifecycle Tests PASSED!');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
