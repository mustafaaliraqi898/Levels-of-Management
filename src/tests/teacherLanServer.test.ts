import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createLanTeacherServer, isPrivateLanAddress } = require('../../electron/lan-teacher-server.cjs');

async function run() {
  assert.equal(isPrivateLanAddress('192.168.1.20'), true);
  assert.equal(isPrivateLanAddress('10.0.0.8'), true);
  assert.equal(isPrivateLanAddress('172.20.1.2'), true);
  assert.equal(isPrivateLanAddress('127.0.0.1'), true);
  assert.equal(isPrivateLanAddress('::ffff:192.168.1.20'), true);
  assert.equal(isPrivateLanAddress('8.8.8.8'), false);
  assert.equal(isPrivateLanAddress('172.32.0.1'), false);
  assert.equal(isPrivateLanAddress('not-an-ip'), false);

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
  };

  const portal = createLanTeacherServer({ db: fakeDb, appPath: process.cwd(), port: 0, host: '127.0.0.1' });
  try {
    await new Promise((resolve, reject) => {
      portal.server.once('listening', resolve);
      portal.server.once('error', reject);
    });
    const address = portal.server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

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

    const noSession = await fetch(`${baseUrl}/api/teacher/me`);
    assert.equal(noSession.status, 401);

    const logout = await fetch(`${baseUrl}/api/teacher/logout`, {
      method: 'POST',
      headers: { cookie: `school_teacher_session=${token}`, origin: baseUrl },
    });
    assert.equal(logout.status, 200);

    const afterLogout = await fetch(`${baseUrl}/api/teacher/me`, { headers: { cookie: `school_teacher_session=${token}` } });
    assert.equal(afterLogout.status, 401);
  } finally {
    await portal.close();
  }

  console.log('Teacher LAN portal tests passed.');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});