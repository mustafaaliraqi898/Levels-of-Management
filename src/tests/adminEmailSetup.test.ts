import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

// Polyfill browser globals required by storage/auth modules in Node CLI
const makeStorage = () => {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
};
if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = makeStorage();
}
if (typeof (globalThis as any).sessionStorage === 'undefined') {
  (globalThis as any).sessionStorage = makeStorage();
}
if (typeof (globalThis as any).requestAnimationFrame === 'undefined') {
  (globalThis as any).requestAnimationFrame = (cb: () => void) => setTimeout(cb, 0);
}

import {
  isValidAdminEmail,
  validateAdminEmail,
  shouldPromptMissingAdminEmail,
} from '../utils/adminEmail';

async function runTests() {
  const { db: memoryDb } = await import('../services/storage');
  const { authService } = await import('../services/auth');
  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      console.log(`  ✅ PASSED: ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  ❌ FAILED: ${name}`);
      console.error(`     ${err?.message || err}`);
      failed++;
    }
  }

  console.log('\n🧪 Running Admin Email Setup & Legacy Reminder Tests...\n');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-admin-email-'));
  const origCwd = process.cwd();
  process.env.NODE_ENV = 'test';
  process.chdir(tmpDir);

  let sqliteDb: any = null;
  const sqlite3 = require('sqlite3');
  const dbModulePath = path.join(origCwd, 'electron', 'database.cjs');
  delete require.cache[dbModulePath];
  sqliteDb = require(dbModulePath);
  const passwordHasher = require(path.join(origCwd, 'electron', 'password-hasher.cjs'));

  try {
    await sqliteDb.initDb();
    const dbFile = path.join(tmpDir, '.test-data', 'school-grades.db');
    const inspectDb = () =>
      new Promise<any[]>((resolve, reject) => {
        const raw = new sqlite3.Database(dbFile, sqlite3.OPEN_READONLY);
        raw.all('SELECT id, username, role, email, passwordHash, salt, isActive, mustChangePassword FROM users', (err: any, rows: any[]) => {
          raw.close();
          if (err) reject(err);
          else resolve(rows);
        });
      });

    // 1. Reject empty email in SQLite setupFirstAdmin & helper & authService
    await test('1. رفض إنشاء المدير الأولي بدون بريد إلكتروني (SQLite + authService + validator)', async () => {
      assert.strictEqual(validateAdminEmail('').valid, false);
      assert.strictEqual(validateAdminEmail('   ').valid, false);

      const sqlRes = await sqliteDb.setupFirstAdmin('admin', 'StrongPass123!', '');
      assert.strictEqual(sqlRes.success, false);
      assert.ok(sqlRes.error && sqlRes.error.includes('البريد الإلكتروني'));

      const rowsAfter = await inspectDb();
      assert.strictEqual(rowsAfter.length, 0, 'No admin row created when email is missing');

      const authRes = await authService.setupFirstAdmin({ username: 'admin', email: '', password: 'StrongPass123!' });
      assert.strictEqual(authRes.success, false);
    });

    // 2. Reject invalid email format
    await test('2. رفض إنشاء المدير الأولي ببريد إلكتروني غير صالح', async () => {
      for (const bad of ['invalid', 'admin@', '@school.iq', 'admin@school', 'a b@school.iq']) {
        assert.strictEqual(validateAdminEmail(bad).valid, false, `Expected invalid: ${bad}`);
        const sqlRes = await sqliteDb.setupFirstAdmin('admin', 'StrongPass123!', bad);
        assert.strictEqual(sqlRes.success, false, `SQLite should reject: ${bad}`);
      }
      const rowsAfter = await inspectDb();
      assert.strictEqual(rowsAfter.length, 0);
    });

    // 3. First-time setup with valid email persists to SQLite users.email
    await test('3. نجاح الإعداد الأولي وحفظ البريد الإلكتروني فعلياً في قاعدة بيانات SQLite', async () => {
      const res = await sqliteDb.setupFirstAdmin('main_admin', 'StrongPass123!', '  director@school.edu.iq  ');
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.user.email, 'director@school.edu.iq');
      assert.strictEqual(res.user.role, 'admin');

      const rows = await inspectDb();
      assert.strictEqual(rows.length, 1);
      assert.strictEqual(rows[0].username, 'main_admin');
      assert.strictEqual(rows[0].email, 'director@school.edu.iq');

      // Re-running setupFirstAdmin must still fail (single bootstrap)
      const second = await sqliteDb.setupFirstAdmin('other', 'StrongPass123!', 'other@school.edu.iq');
      assert.strictEqual(second.success, false);

      // Login returns the saved email
      const loginRes = await sqliteDb.verifyCredentials('main_admin', 'StrongPass123!');
      assert.strictEqual(loginRes.success, true);
      assert.strictEqual(loginRes.user.email, 'director@school.edu.iq');
      assert.strictEqual(shouldPromptMissingAdminEmail(loginRes.user), false);
    });

    // 4. Web fallback setupFirstAdmin saves exact user-provided email (no hardcoded admin@demo.local)
    await test('4. المسار الاحتياطي للمتصفح يحفظ البريد الذي أدخله المستخدم فعلياً', async () => {
      (memoryDb as any).state.users = [];
      (globalThis as any).sessionStorage.clear();
      const res = await authService.setupFirstAdmin({
        username: 'web_admin',
        email: 'real.owner@school.edu.iq',
        password: 'WebPassword123!',
      });
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.session?.user.email, 'real.owner@school.edu.iq');
      assert.strictEqual(memoryDb.getUsers()[0].email, 'real.owner@school.edu.iq');
    });

    // 5. Legacy admin account with empty/null email triggers reminder; valid email does not
    await test('5. اكتشاف حساب المدير القديم بدون بريد وعدم تنبيه الحساب الذي يملك بريداً', async () => {
      const legacyId = 'usr-legacy-admin';
      const legacySalt = passwordHasher.generateSalt();
      const legacyHash = passwordHasher.hashPasswordScrypt('LegacyPass123!', legacySalt);

      await new Promise<void>((resolve, reject) => {
        const raw = new sqlite3.Database(dbFile);
        raw.run(
          'INSERT INTO users (id, username, passwordHash, salt, role, isActive, mustChangePassword, createdAt, email) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [legacyId, 'legacy_admin', legacyHash, legacySalt, 'admin', 1, 0, '2025-01-01T00:00:00.000Z', null],
          (err: any) => { raw.close(); if (err) reject(err); else resolve(); }
        );
      });

      const loginLegacy = await sqliteDb.verifyCredentials('legacy_admin', 'LegacyPass123!');
      assert.strictEqual(loginLegacy.success, true);
      assert.strictEqual(loginLegacy.user.email, null);
      assert.strictEqual(shouldPromptMissingAdminEmail(loginLegacy.user), true);
      assert.strictEqual(shouldPromptMissingAdminEmail({ role: 'admin', email: '', mustChangePassword: false }), true);
      assert.strictEqual(shouldPromptMissingAdminEmail({ role: 'admin', email: '   ', mustChangePassword: false }), true);
      assert.strictEqual(shouldPromptMissingAdminEmail({ role: 'admin', email: 'not-an-email', mustChangePassword: false }), true);
      assert.strictEqual(shouldPromptMissingAdminEmail({ role: 'admin', email: 'valid@school.iq', mustChangePassword: false }), false);
      assert.strictEqual(shouldPromptMissingAdminEmail({ role: 'user', email: null, mustChangePassword: false }), false);
      assert.strictEqual(shouldPromptMissingAdminEmail({ role: 'teacher', email: null, mustChangePassword: false }), false);
      assert.strictEqual(shouldPromptMissingAdminEmail({ role: 'admin', email: null, mustChangePassword: true }), false);
    });

    // 6. Updating legacy admin email preserves username/password/role and clears reminder on next login
    await test('6. تحديث بريد المدير القديم يحفظ بياناته السابقة ويوقف التنبيه عند الدخول التالي', async () => {
      const beforeRows = await inspectDb();
      const legacyBefore = beforeRows.find((r) => r.username === 'legacy_admin');
      assert.ok(legacyBefore);

      await sqliteDb.upsertUser({
        id: legacyBefore.id,
        username: legacyBefore.username,
        role: legacyBefore.role,
        isActive: true,
        mustChangePassword: false,
        email: 'recovered.admin@school.edu.iq',
      });

      const afterRows = await inspectDb();
      const legacyAfter = afterRows.find((r) => r.id === legacyBefore.id);
      assert.strictEqual(legacyAfter.username, legacyBefore.username);
      assert.strictEqual(legacyAfter.role, legacyBefore.role);
      assert.strictEqual(legacyAfter.passwordHash, legacyBefore.passwordHash);
      assert.strictEqual(legacyAfter.salt, legacyBefore.salt);
      assert.strictEqual(legacyAfter.email, 'recovered.admin@school.edu.iq');

      const relogin = await sqliteDb.verifyCredentials('legacy_admin', 'LegacyPass123!');
      assert.strictEqual(relogin.success, true);
      assert.strictEqual(relogin.user.email, 'recovered.admin@school.edu.iq');
      assert.strictEqual(shouldPromptMissingAdminEmail(relogin.user), false);

      // Existing main_admin record must remain completely untouched
      const mainAfter = afterRows.find((r) => r.username === 'main_admin');
      assert.strictEqual(mainAfter.email, 'director@school.edu.iq');
      assert.strictEqual(isValidAdminEmail(mainAfter.email), true);
    });

    // 7. Static wiring verification for SetupWizard, MissingAdminEmailModal, App, SettingsView, UserManagementSection
    await test('7. التحقق من ربط الواجهات والتدفق الكامل (مرة واحدة لكل جلسة، توجيه تلقائي، تركيز على البريد)', () => {
      const setupSrc = fs.readFileSync(path.join(origCwd, 'src/components/Auth/SetupWizard.tsx'), 'utf8');
      assert.ok(setupSrc.includes('البريد الإلكتروني'), 'SetupWizard has Arabic email label');
      assert.ok(setupSrc.includes('<Mail'), 'SetupWizard uses Mail icon');
      assert.ok(setupSrc.includes('noValidate'), 'SetupWizard shows Arabic inline validation below field');
      assert.ok(setupSrc.includes('validateAdminEmail'), 'SetupWizard validates email');

      const modalSrc = fs.readFileSync(path.join(origCwd, 'src/components/Auth/MissingAdminEmailModal.tsx'), 'utf8');
      assert.ok(modalSrc.includes('يرجى إضافة البريد الإلكتروني لحساب المدير'), 'Exact title present');
      assert.ok(modalSrc.includes('حساب المدير لا يحتوي على بريد إلكتروني مسجل. نوصي بإضافة بريدك الإلكتروني لضمان إمكانية استعادة كلمة المرور واستقبال رسائل التحقق مستقبلاً.'), 'Exact body present');
      assert.ok(modalSrc.includes('إضافة البريد الإلكتروني'), 'Add email button present');
      assert.ok(modalSrc.includes('لاحقاً'), 'Later button present');

      const appSrc = fs.readFileSync(path.join(origCwd, 'src/App.tsx'), 'utf8');
      assert.ok(appSrc.includes('checkedMissingEmailSessionKeyRef'), 'Prompt guarded to once per login session');
      assert.ok(appSrc.includes('MissingAdminEmailModal'), 'Modal mounted in App');
      assert.ok(appSrc.includes("section: 'users'"), 'Add email navigates to users settings');
      assert.ok(appSrc.includes("focusField: 'email'"), 'Focuses email field');

      const umSrc = fs.readFileSync(path.join(origCwd, 'src/components/Settings/UserManagementSection.tsx'), 'utf8');
      assert.ok(umSrc.includes('editEmailInputRef'), 'Email input ref exists for auto-focus');
      assert.ok(umSrc.includes('updateCurrentSessionUser'), 'Session email updates immediately on save');

      const ipcSrc = fs.readFileSync(path.join(origCwd, 'electron/ipc-handlers.cjs'), 'utf8');
      assert.ok(ipcSrc.includes('db.setupFirstAdmin(username, password, email)'), 'IPC forwards email to SQLite');

      const resetSrc = fs.readFileSync(path.join(origCwd, 'electron/reset-service.cjs'), 'utf8');
      assert.ok(resetSrc.includes('LOWER(email) = ?'), 'Password recovery continues using users.email');
    });

    // 8. Reminder logic: dismiss ("لاحقاً") allows normal continuation and re-prompts on next login if still empty
    await test('8. التحقق من منطق "لاحقاً" وإعادة التذكير في جلسة دخول جديدة', () => {
      const appSrc = fs.readFileSync(path.join(origCwd, 'src/App.tsx'), 'utf8');
      assert.ok(appSrc.includes('onLater={() => {\n              setIsMissingEmailModalOpen(false);'), 'Later closes modal only');
      assert.ok(appSrc.includes('checkedMissingEmailSessionKeyRef.current = null;') && appSrc.includes('handleLogout'), 'Logout resets session check so next login reminds again');
    });
  } finally {
    process.chdir(origCwd);
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }

  console.log(`\n📊 Admin Email Setup Tests: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
