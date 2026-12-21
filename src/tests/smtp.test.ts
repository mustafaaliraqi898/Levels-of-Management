// src/tests/smtp.test.ts
import assert from 'node:assert';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const nodemailer = require('nodemailer');
const smtpService = require('../../electron/smtp-service.cjs');

async function runSmtpTests() {
  console.log('--------------------------------------------------');
  console.log('📧 Running Rigorous SMTP Security & Mock Tests...');
  console.log('--------------------------------------------------\n');

  let passedCount = 0;
  let failedCount = 0;

  async function test(name: string, fn: () => void | Promise<void>) {
    try {
      await fn();
      console.log(`  ✅ PASSED: ${name}`);
      passedCount++;
    } catch (err: any) {
      console.error(`  ❌ FAILED: ${name}`);
      console.error(`     ${err.stack || err.message}\n`);
      failedCount++;
    }
  }

  // Use precisely the test data directory used by electron/smtp-service.cjs when NODE_ENV === 'test'
  const testDataDir = path.join(process.cwd(), '.test-data');
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testDataDir, { recursive: true });

  const originalEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';

  const originalCreateTransport = nodemailer.createTransport;
  let lastTransportConfig: any = null;
  let lastMailOptions: any = null;

  nodemailer.createTransport = (config: any) => {
    lastTransportConfig = config;
    return {
      verify: () => Promise.resolve(true),
      sendMail: (options: any) => {
        lastMailOptions = options;
        return Promise.resolve({ messageId: 'mock-smtp-id' });
      }
    };
  };

  try {
    await test('1. Port 587 enforces requireTLS: true and rejectUnauthorized: true', async () => {
      lastTransportConfig = null;
      await smtpService.testSmtpConnection({
        host: 'smtp.gmail.com',
        port: 587,
        user: 'test@gmail.com',
        pass: 'app-password-placeholder'
      });
      
      assert.ok(lastTransportConfig, 'Transport must be created');
      assert.strictEqual(lastTransportConfig.port, 587);
      assert.strictEqual(lastTransportConfig.secure, false, 'Port 587 is not secure (STARTTLS)');
      assert.strictEqual(lastTransportConfig.requireTLS, true, 'Port 587 must require STARTTLS');
      assert.strictEqual(lastTransportConfig.tls?.rejectUnauthorized, true, 'Certificate verification must be enabled');
    });

    await test('2. Port 465 uses direct secure: true and rejectUnauthorized: true', async () => {
      lastTransportConfig = null;
      await smtpService.testSmtpConnection({
        host: 'smtp.gmail.com',
        port: 465,
        user: 'test@gmail.com',
        pass: 'app-password-placeholder'
      });
      
      assert.ok(lastTransportConfig, 'Transport must be created');
      assert.strictEqual(lastTransportConfig.port, 465);
      assert.strictEqual(lastTransportConfig.secure, true, 'Port 465 must be secure');
      assert.strictEqual(lastTransportConfig.requireTLS, false, 'requireTLS not needed for secure:true');
      assert.strictEqual(lastTransportConfig.tls?.rejectUnauthorized, true, 'Certificate verification must be enabled');
    });

    await test('3. String port "465" from UI correctly converts to number and secure: true', async () => {
      lastTransportConfig = null;
      await smtpService.testSmtpConnection({
        host: 'smtp.gmail.com',
        port: '465' as any,
        user: 'test@gmail.com',
        pass: 'app-password-placeholder'
      });
      
      assert.ok(lastTransportConfig, 'Transport must be created');
      assert.strictEqual(lastTransportConfig.port, 465, 'Port must be numeric 465');
      assert.strictEqual(lastTransportConfig.secure, true, 'String port "465" must enable secure: true');
    });

    await test('4. String port "587" from UI correctly converts to number and STARTTLS', async () => {
      lastTransportConfig = null;
      await smtpService.testSmtpConnection({
        host: 'smtp.gmail.com',
        port: '587' as any,
        user: 'test@gmail.com',
        pass: 'app-password-placeholder'
      });
      
      assert.ok(lastTransportConfig, 'Transport must be created');
      assert.strictEqual(lastTransportConfig.port, 587, 'Port must be numeric 587');
      assert.strictEqual(lastTransportConfig.secure, false, 'String port "587" must have secure: false');
      assert.strictEqual(lastTransportConfig.requireTLS, true, 'Port 587 must require STARTTLS');
    });

    await test('5. Strips internal and external spaces from Gmail App Password', async () => {
      lastTransportConfig = null;
      await smtpService.testSmtpConnection({
        host: 'smtp.gmail.com',
        port: 587,
        user: 'test@gmail.com',
        pass: ' abcd efgh ijkl mnop '
      });
      
      assert.ok(lastTransportConfig, 'Transport must be created');
      assert.strictEqual(lastTransportConfig.auth.pass, 'abcdefghijklmnop', 'Must strip all internal spaces');
    });

    await test('6. rejectUnauthorized: true cannot be bypassed', async () => {
      lastTransportConfig = null;
      await smtpService.testSmtpConnection({
        host: 'smtp.gmail.com',
        port: 587,
        user: 'test@gmail.com',
        pass: 'app-password-placeholder',
        tls: { rejectUnauthorized: false }
      });
      
      assert.strictEqual(lastTransportConfig.tls?.rejectUnauthorized, true, 'Security: rejectUnauthorized: false must be forbidden/overridden');
    });

    await test('7. testSmtpConnection reuses saved credentials when testConfig has undefined user/pass', async () => {
      smtpService.saveSmtpConfig({
        host: 'smtp.gmail.com',
        port: 587,
        user: 'saved.admin@school.iq',
        pass: 'savedapppassword'
      });

      lastTransportConfig = null;
      const res = await smtpService.testSmtpConnection({
        host: 'smtp.gmail.com',
        port: '587' as any,
        user: undefined,
        pass: undefined,
      });

      assert.strictEqual(res.success, true);
      assert.ok(lastTransportConfig, 'Transport must be created using saved credentials');
      assert.strictEqual(lastTransportConfig.auth.user, 'saved.admin@school.iq');
      assert.strictEqual(lastTransportConfig.auth.pass, 'savedapppassword');
    });

    await test('8. sendPasswordResetEmail verifies accepted recipient and fixes Arabic typo', async () => {
      smtpService.saveSmtpConfig({
        host: 'smtp.gmail.com',
        port: 587,
        user: 'admin@school.iq',
        pass: 'apppassword1234'
      });

      // Successful send where recipient is accepted
      nodemailer.createTransport = (config: any) => {
        lastTransportConfig = config;
        return {
          verify: () => Promise.resolve(true),
          sendMail: (options: any) => {
            lastMailOptions = options;
            return Promise.resolve({
              messageId: 'mock-smtp-id',
              accepted: ['target@example.com'],
              rejected: [],
            });
          }
        };
      };

      lastMailOptions = null;
      const sendRes = await smtpService.sendPasswordResetEmail('target@example.com', 'أحمد علي', '654321');

      assert.strictEqual(sendRes.success, true, 'Email send must succeed when recipient is accepted');
      assert.ok(lastMailOptions, 'Email must be sent');
      assert.strictEqual(lastMailOptions.to, 'target@example.com');
      assert.ok(lastMailOptions.subject.includes('رمز إعادة تعيين'));
      assert.ok(lastMailOptions.html.includes('654321'), 'Code must be in HTML');
      assert.ok(lastMailOptions.html.includes('أحمد علي'), 'Username must be in HTML');
      assert.ok(lastMailOptions.html.includes('يرجى تجاهل هذه الرسالة'), 'Typo must be corrected');
      assert.ok(!lastMailOptions.html.includes('يرجى يتجاهل'), 'Old typo must not exist');
    });

    await test('9. sendPasswordResetEmail fails when recipient is rejected or missing from accepted', async () => {
      nodemailer.createTransport = (config: any) => {
        return {
          verify: () => Promise.resolve(true),
          sendMail: () => Promise.resolve({
            messageId: 'mock-smtp-id',
            accepted: [],
            rejected: ['invalid@example.com'],
          })
        };
      };

      const failRes = await smtpService.sendPasswordResetEmail('invalid@example.com', 'أحمد علي', '654321');
      assert.strictEqual(failRes.success, false, 'Send must fail when recipient is not accepted');
      assert.ok(failRes.error?.includes('لم يقبل خادم البريد'));
    });

    await test('10. sendTestEmail validates acceptance and returns user-friendly message', async () => {
      nodemailer.createTransport = (config: any) => {
        return {
          verify: () => Promise.resolve(true),
          sendMail: (options: any) => Promise.resolve({
            messageId: 'mock-test-id',
            accepted: [options.to],
            rejected: [],
          })
        };
      };

      const testEmailRes = await smtpService.sendTestEmail('admin@school.iq');
      assert.strictEqual(testEmailRes.success, true);
      assert.ok(testEmailRes.message?.includes('تم إرسال وقبول رسالة الاختبار'));
    });

  } finally {
    nodemailer.createTransport = originalCreateTransport;
    process.env.NODE_ENV = originalEnv;
    // Cleanup temporary test data directory fully after test completion
    if (fs.existsSync(testDataDir)) {
      fs.rmSync(testDataDir, { recursive: true, force: true });
    }
  }

  console.log('\n--------------------------------------------------');
  console.log(`Results: ${passedCount} Passed, ${failedCount} Failed`);
  console.log('--------------------------------------------------');

  if (failedCount > 0) {
    process.exit(1);
  }
}

runSmtpTests().catch(err => {
  console.error('Fatal SMTP Test Error:', err);
  process.exit(1);
});
