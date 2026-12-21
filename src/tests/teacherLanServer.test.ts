import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createLanTeacherServer, isPrivateLanAddress, getLanAddresses, classifyNetworkInterface } = require('../../electron/lan-teacher-server.cjs');
const db = require('../../electron/database.cjs');

async function run() {
  assert.equal(isPrivateLanAddress('192.168.1.20'), true);
  assert.equal(isPrivateLanAddress('10.0.0.8'), true);
  assert.equal(isPrivateLanAddress('172.20.1.2'), true);
  assert.equal(isPrivateLanAddress('127.0.0.1'), true);
  assert.equal(isPrivateLanAddress('::ffff:192.168.1.20'), true);
  assert.equal(isPrivateLanAddress('8.8.8.8'), false);
  assert.equal(isPrivateLanAddress('172.32.0.1'), false);
  assert.equal(isPrivateLanAddress('169.254.10.20'), false, 'link-local APIPA addresses must not be advertised');
  assert.equal(isPrivateLanAddress('not-an-ip'), false);
  assert.equal(classifyNetworkInterface('Local Area Connection* 12', '192.168.137.1').kind, 'hotspot');
  assert.equal(classifyNetworkInterface('Wi-Fi', '192.168.1.12').kind, 'wifi');
  assert.equal(classifyNetworkInterface('Ethernet 2', '10.0.0.12').kind, 'ethernet');

  const discovered = getLanAddresses(4177, {
    'Ethernet 2': [
      { address: '10.0.0.12', family: 'IPv4', internal: false },
      { address: 'fe80::1', family: 'IPv6', internal: false },
    ],
    'Wi-Fi': [{ address: '192.168.1.12', family: 4, internal: false }],
    'Local Area Connection* 12': [{ address: '192.168.137.1', family: 'IPv4', internal: false }],
    'Virtual Adapter': [{ address: '169.254.10.20', family: 'IPv4', internal: false }],
    'Loopback Pseudo-Interface': [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
    'Public Adapter': [{ address: '8.8.8.8', family: 'IPv4', internal: false }],
  });
  assert.deepEqual(discovered.map((item: { kind: string }) => item.kind), ['hotspot', 'wifi', 'ethernet']);
  assert.equal(discovered[0].url, 'http://192.168.137.1:4177/teacher');
  assert.equal(discovered[1].url, 'http://192.168.1.12:4177/teacher');
  assert.equal(discovered[2].url, 'http://10.0.0.12:4177/teacher');

  const teacherWorkspace = {
    teacher: { id: 'teacher-1', username: 'teacher1', fullName: 'مدرس تجريبي', mustChangePassword: false },
    assignments: [{ id: 'assignment-1', classId: 'class-1', className: 'الخامس العلمي', sectionId: 'section-a', sectionName: 'أ', subjectId: 'math', subjectName: 'الرياضيات', academicYearId: 'year-1', academicYearName: '2026-2027', maxScore: 100, passScore: 50 }],
  };
  const fakeDb = {
    verifyCredentials: async (username: string, password: string) => {
      if (username === 'teacher1' && password === 'secret123') {
        return { success: true, user: { id: 'teacher-1', username, fullName: 'مدرس تجريبي', role: 'teacher' } };
      }
      if (username === 'admin' && password === 'secret123') {
        return { success: true, user: { id: 'admin-1', username, role: 'admin' } };
      }
      return { success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
    },
    updateUserLastLogin: async () => true,
    getTeacherWorkspace: async (id: string) => {
      assert.equal(id, 'teacher-1');
      return teacherWorkspace;
    },
    getTeacherGradeEntryPermission: async () => true,
    getTeacherClassRoster: async (teacherId: string, assignmentId: string) => {
      assert.equal(teacherId, 'teacher-1');
      assert.equal(assignmentId, 'assignment-1');
      return { assignment: teacherWorkspace.assignments[0], students: [{ id: 'student-1', name: 'طالب', term1Score: null }], gradeEntryControl: { activeField: 'term1Score' } };
    },
    saveTeacherGrade: async (teacherId: string, assignmentId: string, studentId: string, field: string, value: number | null) => {
      assert.equal(teacherId, 'teacher-1');
      assert.equal(assignmentId, 'assignment-1');
      assert.equal(studentId, 'student-1');
      assert.equal(field, 'term1Score');
      return { id: 'grade-1', term1Score: value };
    },
  };

  let notifiedGradeChange: any = null;
  const portal = createLanTeacherServer({
    db: fakeDb,
    appPath: process.cwd(),
    onGradeSaved: (change: any) => { notifiedGradeChange = change; },
    port: 0,
    host: '127.0.0.1',
  });
  try {
    await new Promise((resolve, reject) => {
      portal.server.once('listening', resolve);
      portal.server.once('error', reject);
    });
    const address = portal.server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const rootResponse = await fetch(baseUrl, { redirect: 'manual' });
    assert.equal(rootResponse.status, 302, 'the LAN root URL must redirect to the teacher portal');
    assert.equal(rootResponse.headers.get('location'), '/teacher');

    const adminLogin = await fetch(`${baseUrl}/api/teacher/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: baseUrl },
      body: JSON.stringify({ username: 'admin', password: 'secret123' }),
    });
    assert.equal(adminLogin.status, 401, 'administrator accounts must not enter the teacher portal');

    const login = await fetch(`${baseUrl}/api/teacher/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: baseUrl },
      body: JSON.stringify({ username: 'teacher1', password: 'secret123' }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie') || '';
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    const token = cookie.match(/school_teacher_session=([^;]+)/)?.[1];
    assert.ok(token, 'login must issue an HttpOnly session cookie');

    const me = await fetch(`${baseUrl}/api/teacher/me`, { headers: { cookie: `school_teacher_session=${token}` } });
    assert.equal(me.status, 200);
    const payload = await me.json();
    assert.equal(payload.workspace.teacher.id, 'teacher-1');
    assert.equal(payload.workspace.assignments.length, 1);

    const heartbeat = await fetch(`${baseUrl}/api/teacher/heartbeat`, { method: 'POST', headers: { cookie: `school_teacher_session=${token}`, origin: baseUrl, 'content-type': 'application/json' }, body: JSON.stringify({ page: 'grade_entry' }) });
    assert.equal(heartbeat.status, 200);
    assert.equal((await heartbeat.json()).gradeEntryEnabled, true);
    const connected = await portal.getConnectedTeachers();
    assert.equal(connected.summary.totalConnected, 1);
    assert.equal(connected.items[0].teacherId, 'teacher-1');

    const roster = await fetch(`${baseUrl}/api/teacher/assignments/assignment-1/roster`, {
      headers: { cookie: `school_teacher_session=${token}` },
    });
    assert.equal(roster.status, 200);
    const rosterPayload = await roster.json();
    assert.equal(rosterPayload.students[0].name, 'طالب');
    assert.equal(rosterPayload.gradeEntryControl.activeField, 'term1Score');

    const gradeSave = await fetch(`${baseUrl}/api/teacher/assignments/assignment-1/grades/student-1`, {
      method: 'PUT',
      headers: { cookie: `school_teacher_session=${token}`, origin: baseUrl, 'content-type': 'application/json' },
      body: JSON.stringify({ field: 'term1Score', value: 85 }),
    });
    assert.equal(gradeSave.status, 200);
    assert.equal((await gradeSave.json()).record.term1Score, 85);
    assert.deepEqual(notifiedGradeChange, {
      assignmentId: 'assignment-1',
      studentId: 'student-1',
      field: 'term1Score',
    }, 'successful LAN grade saves must notify the desktop app');

    const noSession = await fetch(`${baseUrl}/api/teacher/me`);
    assert.equal(noSession.status, 401);

    const logout = await fetch(`${baseUrl}/api/teacher/logout`, {
      method: 'POST',
      headers: { cookie: `school_teacher_session=${token}`, origin: baseUrl },
    });
    assert.equal(logout.status, 200);
    assert.equal((await portal.getConnectedTeachers()).summary.totalConnected, 0);

    const afterLogout = await fetch(`${baseUrl}/api/teacher/me`, { headers: { cookie: `school_teacher_session=${token}` } });
    assert.equal(afterLogout.status, 401);
  } finally {
    await portal.close();
  }

  // Exercise the real SQLite assignment and grade-period guards.
  await db._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data');
  if (fs.existsSync(testDataDir)) fs.rmSync(testDataDir, { recursive: true, force: true });
  fs.mkdirSync(testDataDir, { recursive: true });
  db._reopenDb();
  try {
    await db.initDb();
    const created = await db.createTeacherAccount({
      username: 'lan.teacher',
      fullName: 'مدرس الشبكة',
      password: 'secure123',
    });
    const teacherId = created.id;
    await db.upsertYear({ id: 'year-lan', name: '2026-2027', isCurrent: true });
    await db.upsertClass({ id: 'class-lan', name: 'الخامس العلمي', stage: 'الخامس', order: 1, academicYearId: 'year-lan', classType: 'non_final' });
    await db.upsertSection({ id: 'section-lan-a', classId: 'class-lan', name: 'أ' });
    await db.upsertSubject({ id: 'subject-lan-math', classId: 'class-lan', name: 'الرياضيات', maxScore: 100, passScore: 50, order: 1 });
    // Deliberately make seat order differ from Arabic alphabetical order.
    await db.upsertStudent({ id: 'student-lan-1', name: 'زيد تجريبي', seatNumber: 1, academicYearId: 'year-lan', classId: 'class-lan', sectionId: 'section-lan-a' });
    await db.upsertStudent({ id: 'student-lan-2', name: 'أحمد تجريبي', seatNumber: 3, academicYearId: 'year-lan', classId: 'class-lan', sectionId: 'section-lan-a' });
    await db.upsertStudent({ id: 'student-lan-3', name: 'محمد تجريبي', seatNumber: 2, academicYearId: 'year-lan', classId: 'class-lan', sectionId: 'section-lan-a' });
    await db.saveTeacherAssignments(teacherId, [{
      id: 'assignment-lan-1',
      teacherId,
      classId: 'class-lan',
      sectionId: 'section-lan-a',
      subjectId: 'subject-lan-math',
      academicYearId: 'year-lan',
      createdAt: new Date().toISOString(),
    }]);

    assert.equal(await db.getTeacherGradeEntryPermission(teacherId), true);
    await db.setTeacherGradeEntryPermission(teacherId, false);
    assert.equal((await db.getTeacherWorkspace(teacherId)).teacher.gradeEntryEnabled, false);
    await db.saveTeacherGradeEntryControl('year-lan', 'term1Score', teacherId);
    await assert.rejects(() => db.saveTeacherGrade(teacherId, 'assignment-lan-1', 'student-lan-1', 'term1Score', 77), /تم إيقاف صلاحية إدخال الدرجات/);
    await db.setTeacherGradeEntryPermission(teacherId, true);

    const initialRoster = await db.getTeacherClassRoster(teacherId, 'assignment-lan-1');
    assert.equal(initialRoster.students.length, 3);
    assert.deepEqual(
      initialRoster.students.map((student: { name: string }) => student.name),
      ['زيد تجريبي', 'محمد تجريبي', 'أحمد تجريبي'],
      'teacher roster must use the same ascending seat-number order as administration grade entry',
    );
    assert.equal(
      initialRoster.gradeEntryControl.activeField,
      'term1Score',
      're-enabling a teacher must preserve the grade-entry period independently controlled by the manager',
    );

    await db.saveTeacherGradeEntryControl('year-lan', 'term1Score', teacherId);
    await assert.rejects(
      () => db.saveTeacherGrade(teacherId, 'assignment-lan-1', 'student-lan-1', 'midtermScore', 75),
      /الإدخال مغلق/,
      'teacher cannot write a grade field outside the manager-opened period',
    );
    await db.saveTeacherGrade(teacherId, 'assignment-lan-1', 'student-lan-1', 'term1Score', 80);

    await db.saveTeacherGradeEntryControl('year-lan', 'midtermScore', teacherId);
    await db.saveTeacherGrade(teacherId, 'assignment-lan-1', 'student-lan-1', 'midtermScore', 90);

    await db.saveTeacherGradeEntryControl('year-lan', 'term2Score', teacherId);
    const saved = await db.saveTeacherGrade(teacherId, 'assignment-lan-1', 'student-lan-1', 'term2Score', 91);
    assert.equal(saved.termYearlyScore, 87, 'annual pursuit score must be recalculated with the existing standard rounding rule');

    const refreshedRoster = await db.getTeacherClassRoster(teacherId, 'assignment-lan-1');
    const updatedStudent = refreshedRoster.students.find((student: { id: string }) => student.id === 'student-lan-1');
    assert.ok(updatedStudent, 'saved grades must remain attached to the correct student after seat-number sorting');
    assert.equal(updatedStudent.term1Score, 80);
    assert.equal(updatedStudent.midtermScore, 90);
    assert.equal(updatedStudent.term2Score, 91);
    assert.equal(updatedStudent.termYearlyScore, 87);

    await db.saveTeacherGradeEntryControl('year-lan', null, teacherId);
    await assert.rejects(
      () => db.saveTeacherGrade(teacherId, 'assignment-lan-1', 'student-lan-1', 'term2Score', 70),
      /الإدخال مغلق/,
      'closing the period must block further teacher writes',
    );
    const otherTeacher = await db.createTeacherAccount({ username: 'other.teacher', fullName: 'مدرس آخر', password: 'secure123' });
    await assert.rejects(
      () => db.getTeacherClassRoster(otherTeacher.id, 'assignment-lan-1'),
      /غير موجود ضمن صلاحيات/,
      'an active teacher must not access another teacher assignment',
    );
    await db.upsertUser({ id: teacherId, username: 'lan.teacher', fullName: 'مدرس الشبكة', role: 'teacher', isActive: false, mustChangePassword: false });
    await assert.rejects(
      () => db.getTeacherClassRoster(teacherId, 'assignment-lan-1'),
      /حساب المدرس غير متاح/,
      'disabled teacher accounts must lose access to the roster immediately',
    );
    await assert.rejects(
      () => db.saveTeacherGrade(teacherId, 'assignment-lan-1', 'student-lan-1', 'term2Score', 75),
      /حساب المدرس غير متاح/,
      'disabled teacher accounts must not save grades',
    );
  } finally {
    await db._closeDb();
  }

  console.log('Teacher LAN portal tests passed.');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});