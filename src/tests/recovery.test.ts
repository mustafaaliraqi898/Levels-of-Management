process.env.NODE_ENV = 'test';
import crypto from 'crypto';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

if (typeof globalThis.localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value;
    },
    removeItem: (key: string) => delete store[key],
    clear: () => {
      for (const k of Object.keys(store)) delete store[k];
    },
  };
}

if (typeof globalThis.requestAnimationFrame === 'undefined') {
  (globalThis as any).requestAnimationFrame = (cb: Function) => setTimeout(cb, 0);
}

// Polyfill electron app before requiring modules if running under Node CLI
try {
  const electron = require('electron');
  if (!electron.app) {
    electron.app = { getPath: () => '/tmp/school_test' };
  }
  // Mock safeStorage for container unit tests
  electron.safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (plainText: string) => Buffer.from(plainText, 'utf8'),
    decryptString: (buffer: Buffer) => buffer.toString('utf8'),
  };
} catch {
  // ignore
}

// In-memory mock DB table for unit test execution in Linux container
const mockUsers = new Map<string, any>();
const mockDb = {
  get: async (sql: string, params: any[]) => {
    if (sql.includes('FROM users WHERE')) {
      const p1 = (params[0] || '').toLowerCase();
      const p2 = (params[1] || '').toLowerCase();
      for (const u of mockUsers.values()) {
        if (
          (u.username && u.username.toLowerCase() === p1) ||
          (u.email && u.email.toLowerCase() === p1) ||
          (u.username && u.username.toLowerCase() === p2) ||
          (u.email && u.email.toLowerCase() === p2)
        ) {
          return u;
        }
      }
      return null;
    }
    return null;
  },
  run: async (sql: string, params: any[]) => {
    if (sql.includes('UPDATE users SET passwordHash')) {
      const [newHash, newSalt, userId] = params;
      for (const [, uObj] of mockUsers.entries()) {
        if (uObj.id === userId) {
          uObj.passwordHash = newHash;
          uObj.salt = newSalt;
          uObj.mustChangePassword = 0;
        }
      }
    } else if (sql.includes('INSERT OR REPLACE INTO users')) {
      const [id, username, passwordHash, salt, role, isActive, mustChangePassword, createdAt, email] = params;
      mockUsers.set(username.toLowerCase(), {
        id,
        username,
        passwordHash,
        salt,
        role,
        isActive,
        mustChangePassword,
        createdAt,
        email,
      });
    }
    return { success: true };
  },
};

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`❌ TEST FAILED: ${message}`);
  }
  console.log(`  ✅ PASSED: ${message}`);
}

async function runRecoveryTests() {
  console.log('--------------------------------------------------');
  console.log('📧 Running Gmail SMTP Password Recovery Test Suite...');
  console.log('--------------------------------------------------');

  // Load db module and attach mockDb for container test
  const db = require('../../electron/database.cjs');
  db.get = mockDb.get;
  db.run = mockDb.run;

  // Load services
  const resetService = require('../../electron/reset-service.cjs');
  const smtpService = require('../../electron/smtp-service.cjs');
  const passwordHasher = require('../../electron/password-hasher.cjs');
  const { authService } = await import('../services/auth');

  // 1. Check code generation length and format
  const testCode = resetService.generateSecure6DigitCode();
  assert(/^\d{6}$/.test(testCode), 'توليد رمز أمان عشوائي مكون من 6 أرقام بالضبط');

  // 2. Check hashing helper
  const hash1 = resetService.hashCode('123456');
  const hash2 = resetService.hashCode('123456');
  assert(hash1 === hash2 && hash1.length === 64, 'تشفير رمز التحقق باستخدام بصمة SHA-256 آمنة');

  // 3. Configure mock/dummy SMTP for testing
  smtpService.saveSmtpConfig({
    user: 'test.admin@gmail.com',
    pass: 'abcd efgh ijkl mnop',
    host: 'smtp.gmail.com',
    port: 587,
  });
  assert(smtpService.isSmtpConfigured() === true, 'التحقق من حالة تهيئة خادم Gmail SMTP');

  // Seed test user
  const username = 'testadmin_recovery';
  const initialSalt = resetService.generateSaltNode(16);
  const initialHash = resetService.hashPasswordNode('OldAdminPass123', initialSalt);
  await mockDb.run(
    `INSERT OR REPLACE INTO users (id, username, passwordHash, salt, role, isActive, mustChangePassword, createdAt, email) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['usr-test-recovery-1', username, initialHash, initialSalt, 'admin', 1, 0, new Date().toISOString(), 'test.admin@gmail.com']
  );

  // Intercept SMTP send so we don't actually hit external network during unit test
  const originalSendEmail = smtpService.sendPasswordResetEmail;
  let lastSentCode = '';
  let mockSendShouldFail = false;
  smtpService.sendPasswordResetEmail = async (toEmail: string, uName: string, code: string) => {
    if (mockSendShouldFail) {
      return { success: false, error: 'محاكاة فشل تسليم البريد الإلكتروني' };
    }
    lastSentCode = code;
    return { success: true };
  };

  // 4. Test rate limiting and email lookup
  resetService.resetTokens.clear();

  // Test 1st request via username
  const req1 = await resetService.requestPasswordResetCode(username);
  assert(req1.success === true, 'الطلب الأول لإرسال رمز التحقق ينجح عبر اسم المستخدم');
  const code1 = lastSentCode;

  // Test 2nd request via registered email
  const req2 = await resetService.requestPasswordResetCode('test.admin@gmail.com');
  assert(req2.success === true, 'الطلب الثاني لإرسال رمز جديد ينجح عبر البريد الإلكتروني المسجل');
  const code2 = lastSentCode;
  assert(code1 !== code2, 'الرمز الجديد يختلف عن الرمز الأول المبطَل');

  // Test 3rd request
  const req3 = await resetService.requestPasswordResetCode(username);
  assert(req3.success === true, 'الطلب الثالث ضمن 15 دقيقة ينجح');

  // Test 4th request (rate limited)
  const req4 = await resetService.requestPasswordResetCode(username);
  assert(req4.success === false && req4.error?.includes('تجاوز عدد طلبات'), 'الطلب الرابع يُرفض بناءً على معدل التكرار (Rate Limit: 3 طلبات/15 دقيقة)');

  // 5. Test non-existent user returns generic message without sending email
  lastSentCode = '';
  const nonExistentReq = await resetService.requestPasswordResetCode('unknown_user_12345');
  assert(nonExistentReq.success === true, 'إرجاع نجاح عام للحساب غير الموجود لمنع كشف الحسابات');
  assert(lastSentCode === '', 'عدم إرسال أي بريد إلكتروني عند عدم وجود الحساب');

  // 6. Test send failure does NOT wipe out active token or consume successful rate limit slot
  resetService.resetTokens.clear();
  mockSendShouldFail = false;
  await resetService.requestPasswordResetCode(username);
  const activeTokenBeforeFail = lastSentCode;
  assert(Boolean(activeTokenBeforeFail), 'تم حفظ رمز نشط صالح بنجاح');

  // Simulate send failure for second attempt
  mockSendShouldFail = true;
  const failAttempt = await resetService.requestPasswordResetCode(username);
  assert(failAttempt.success === false, 'إرجاع فشل صريح عند تعذر إرسال البريد');
  mockSendShouldFail = false;

  // Verify previous token still works!
  const verifyAfterFailedSend = await resetService.verifyResetCodeAndChangePassword(username, activeTokenBeforeFail, 'PassAfterFail123!');
  assert(verifyAfterFailedSend.success === true, 'الحفاظ على الرمز السابق الصالح وعدم مسحه عند فشل إرسال رمز جديد');

  // 7. Verify browser fallback in authService returns clear guidance outside Electron
  const browserRes = await authService.requestPasswordResetCode(username);
  assert(browserRes.success === false, 'رفض الادعاء بنجاح الإرسال خارج تطبيق Electron المكتبي');
  assert(browserRes.message.includes('Electron'), 'إظهار رسالة واضحة تفيد بحصرية خدمة SMTP على تطبيق Electron');

  // 8. Verify wrong code decreases attempt limit
  resetService.resetTokens.clear();
  await resetService.requestPasswordResetCode(username);
  const codeForLimitTest = lastSentCode;
  const wrongRes = await resetService.verifyResetCodeAndChangePassword(username, '000000', 'NewPass123!');
  assert(wrongRes.success === false && wrongRes.error?.includes('المحاولات المتبقية: 4'), 'إدخال رمز خاطئ يقلل عدد المحاولات المتبقية (4 من 5)');

  // 9. Verify password too short
  const shortPassRes = await resetService.verifyResetCodeAndChangePassword(username, codeForLimitTest, '123');
  assert(shortPassRes.success === false && shortPassRes.error?.includes('6 خانات'), 'رفض كلمة المرور الجديدة إن كانت أقل من 6 خانات');

  // 10. Verify valid code resets password
  const validRes = await resetService.verifyResetCodeAndChangePassword(username, codeForLimitTest, 'NewPass123!');
  assert(validRes.success === true, 'تأكيد الرمز صحيح وإعادة تعيين كلمة المرور بنجاح');

  // 11. Verify single-use enforcement (re-using same code must fail)
  const reuseRes = await resetService.verifyResetCodeAndChangePassword(username, codeForLimitTest, 'AnotherPass123!');
  assert(reuseRes.success === false, 'إبطال الرمز فور استخدامه ومنع إعادة الاستخدام مرة أخرى (Single-Use)');

  // 12. Verify updated password hash in SQLite uses scrypt
  const updatedUser = await mockDb.get("SELECT * FROM users WHERE LOWER(username) = ?", [username]);
  assert(updatedUser.passwordHash.startsWith('scrypt$'), 'تشفير كلمة المرور الجديدة باستخدام خوارزمية scrypt بطيئة وآمنة');
  const verifyRes = passwordHasher.verifyPassword('NewPass123!', updatedUser.salt, updatedUser.passwordHash);
  assert(verifyRes.valid === true, 'التحقق من صحة كلمة المرور المحدثة بنجاح عبر scrypt');

  // Restore original SMTP method
  smtpService.sendPasswordResetEmail = originalSendEmail;

  console.log('--------------------------------------------------');
  console.log('📊 All Gmail SMTP Recovery Tests Passed Successfully!');
  console.log('--------------------------------------------------');
}

runRecoveryTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
