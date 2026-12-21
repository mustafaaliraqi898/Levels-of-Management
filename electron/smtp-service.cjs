const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');
let electron = null;
if (process.versions && process.versions.electron) {
  try {
    electron = require('electron');
  } catch {
    // Fallback
  }
}
const app = electron ? electron.app : null;
const safeStorage = electron ? electron.safeStorage : null;

const os = require('os');

function getSmtpConfigFile() {
  let userDataPath;
  if (app && typeof app.getPath === 'function') {
    try {
      userDataPath = app.getPath('userData');
    } catch {
      userDataPath = path.join(os.homedir(), '.school-app-data');
    }
  } else if (process.env.NODE_ENV === 'test') {
    userDataPath = path.join(process.cwd(), '.test-data');
  } else {
    userDataPath = path.join(os.homedir(), '.school-app-data');
  }

  if (!fs.existsSync(userDataPath)) {
    try {
      fs.mkdirSync(userDataPath, { recursive: true, mode: 0o700 });
    } catch { /* ignore */ }
  }

  const targetFile = path.join(userDataPath, 'smtp-config.json');
  const legacyFile = path.join('/tmp', 'school_app_userData', 'smtp-config.json');

  if (!fs.existsSync(targetFile) && fs.existsSync(legacyFile)) {
    try {
      fs.copyFileSync(legacyFile, targetFile);
      fs.chmodSync(targetFile, 0o600);
    } catch (e) {
      console.error('Failed to migrate legacy SMTP config:', e);
    }
  }

  return targetFile;
}

/**
 * Safely decrypt a password string if it's encrypted.
 */
function decryptPassword(encryptedHex) {
  if (!encryptedHex) return '';
  if (safeStorage && safeStorage.isEncryptionAvailable()) {
    try {
      const buffer = Buffer.from(encryptedHex, 'hex');
      return safeStorage.decryptString(buffer);
    } catch (e) {
      console.error('Failed to decrypt SMTP password:', e.message);
      return '';
    }
  }
  // Fallback for container unit tests
  if (process.env.NODE_ENV === 'test') {
    return Buffer.from(encryptedHex, 'hex').toString('utf8');
  }
  return '';
}

/**
 * Safely encrypt a password string.
 */
function encryptPassword(plainText) {
  if (!plainText) return '';
  if (safeStorage && safeStorage.isEncryptionAvailable()) {
    try {
      const buffer = safeStorage.encryptString(plainText);
      return buffer.toString('hex');
    } catch (e) {
      console.error('Failed to encrypt SMTP password:', e.message);
      return '';
    }
  }
  // Fallback for container unit tests
  if (process.env.NODE_ENV === 'test') {
    return Buffer.from(plainText, 'utf8').toString('hex');
  }
  return '';
}

function loadSmtpConfig() {
  const configFile = getSmtpConfigFile();
  let fileConfig = {};
  if (fs.existsSync(configFile)) {
    try {
      const content = fs.readFileSync(configFile, 'utf8');
      fileConfig = JSON.parse(content);
    } catch (e) {
      console.error('Failed to parse smtp-config.json:', e);
    }
  }

  // Priority: environment variables -> configFile
  const user = process.env.GMAIL_USER || fileConfig.user || '';
  
  // Use environment variable if present, otherwise decrypt from file
  let pass = process.env.GMAIL_APP_PASSWORD || process.env.GMAIL_PASS || '';
  if (!pass && fileConfig.encryptedPass) {
    pass = decryptPassword(fileConfig.encryptedPass);
  } else if (!pass && fileConfig.pass) {
    // Legacy support for plain text (if any exists), though we aim to eliminate it
    pass = fileConfig.pass;
  }

  const host = process.env.GMAIL_HOST || fileConfig.host || 'smtp.gmail.com';
  const port = parseInt(process.env.GMAIL_PORT || fileConfig.port || '587', 10);
  const secure = fileConfig.secure !== undefined ? fileConfig.secure : (port === 465);

  return { host, port, secure, user, pass };
}

function saveSmtpConfig(config) {
  const configFile = getSmtpConfigFile();
  const current = loadSmtpConfig();
  
  const rawPort = config && (config.port !== undefined && config.port !== null && config.port !== '')
    ? config.port
    : current.port;
  const port = parseInt(rawPort || '587', 10);
  const secure = config && config.secure !== undefined
    ? Boolean(config.secure)
    : (port === 465);

  const rawUser = config && config.user !== undefined && config.user !== null
    ? config.user
    : current.user;
  const user = String(rawUser || '').trim();

  const updated = {
    host: String((config && config.host) || current.host || 'smtp.gmail.com').trim(),
    port,
    secure,
    user,
    updatedAt: new Date().toISOString(),
  };

  // Strip all internal and external whitespace from App Password
  let plainPass = '';
  if (config && config.pass !== undefined && config.pass !== null && config.pass !== '') {
    plainPass = String(config.pass).replace(/\s+/g, '');
  } else {
    plainPass = current.pass;
  }

  if (plainPass) {
    const enc = encryptPassword(plainPass);
    if (!enc) {
      return {
        success: false,
        error: 'تعذر تشفير كلمة مرور التطبيق بأمان على هذا النظام (خدمة safeStorage غير متاحة). لم يتم حفظ كلمة المرور.',
      };
    }
    updated.encryptedPass = enc;
  } else if (user) {
    return {
      success: false,
      error: 'كلمة مرور التطبيقات (App Password) مطلوبة لإكمال حفظ إعدادات البريد.',
    };
  }

  // Never save plain text 'pass' to file and set mode 0o600
  fs.writeFileSync(configFile, JSON.stringify(updated, null, 2), { encoding: 'utf8', mode: 0o600 });
  return { success: true };
}

function isSmtpConfigured() {
  const config = loadSmtpConfig();
  return Boolean(config.user && config.pass);
}

function getSmtpStatus() {
  const config = loadSmtpConfig();
  const isConfigured = Boolean(config.user && config.pass);
  let maskedEmail = '';
  if (config.user) {
    const parts = config.user.split('@');
    if (parts.length === 2) {
      const local = parts[0];
      const maskedLocal = local.length > 2 ? `${local[0]}•••••${local[local.length - 1]}` : `${local[0]}•••••`;
      maskedEmail = `${maskedLocal}@${parts[1]}`;
    }
  }

  // CRITICAL: NEVER return config.pass or raw secrets to Renderer via IPC
  return {
    isConfigured,
    host: config.host,
    port: config.port,
    userEmail: maskedEmail,
  };
}

async function testSmtpConnection(testConfig) {
  const current = loadSmtpConfig();
  
  // Merge testConfig with current saved configuration (undefined means keep current saved setting)
  const rawPort = testConfig && (testConfig.port !== undefined && testConfig.port !== null && testConfig.port !== '')
    ? testConfig.port
    : current.port;
  const port = parseInt(rawPort || '587', 10);
  const secure = testConfig && testConfig.secure !== undefined
    ? Boolean(testConfig.secure)
    : (port === 465);

  const host = testConfig && testConfig.host
    ? String(testConfig.host).trim()
    : (current.host || 'smtp.gmail.com');

  const rawUser = testConfig && testConfig.user !== undefined && testConfig.user !== null && testConfig.user !== ''
    ? testConfig.user
    : current.user;
  const user = String(rawUser || '').trim();

  let pass = '';
  if (testConfig && testConfig.pass !== undefined && testConfig.pass !== null && testConfig.pass !== '') {
    pass = String(testConfig.pass).replace(/\s+/g, '');
  } else {
    pass = current.pass || '';
  }

  const config = { host, port, secure, user, pass };

  if (!config.user || !config.pass) {
    return { success: false, error: 'عنوان البريد الإلكتروني وكلمة مرور التطبيق (App Password) مطلوبان لتهيئة الاتصال.' };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      requireTLS: !config.secure, // Ensure STARTTLS is used when not explicit TLS
      auth: {
        user: config.user,
        pass: config.pass,
      },
      tls: {
        rejectUnauthorized: true, // Strictly enforce certificate verification
      },
      connectionTimeout: 10000,
    });

    await transporter.verify();
    return { success: true, message: 'تم الاتصال بخدمة Gmail SMTP واختبار الاعتماد بنجاح!' };
  } catch (err) {
    let errorMsg = 'تعذر الاتصال بخادم SMTP.';
    const portLabel = config.port || 587;
    const safeDetail = [err.code, err.responseCode].filter(Boolean).join(' - ');
    if (err.code === 'EAUTH' || (err.message && err.message.includes('Invalid login'))) {
      errorMsg = 'فشل المصادقة مع Gmail: يرجى التأكد من عنوان البريد وكلمة مرور التطبيقات (App Password) المكونة من 16 حرفاً بعد إزالة المسافات.';
    } else if (err.code === 'ESOCKET' || err.code === 'ETIMEDOUT' || err.code === 'ENOTFOUND') {
      errorMsg = `تعذر الوصول إلى خادم Gmail SMTP عبر المنفذ ${portLabel}: يرجى التأكد من الاتصال بالإنترنت وعدم حظر المنفذ.`;
    } else if (err.message) {
      errorMsg = `خطأ في الاتصال: ${err.message}`;
    }
    if (safeDetail && !errorMsg.includes(safeDetail)) {
      errorMsg += ` [${safeDetail}]`;
    }
    return { success: false, error: errorMsg };
  }
}

async function sendPasswordResetEmail(toEmail, username, code) {
  const config = loadSmtpConfig();
  if (!config.user || !config.pass) {
    return { success: false, error: 'خدمة البريد الإلكتروني غير مجهزة في النظام.' };
  }

  const cleanTo = String(toEmail || '').trim();
  if (!cleanTo || !cleanTo.includes('@')) {
    return { success: false, error: 'عنوان البريد الإلكتروني للمستلم غير صالح.' };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      requireTLS: !config.secure,
      auth: {
        user: config.user,
        pass: config.pass,
      },
      tls: {
        rejectUnauthorized: true,
      },
      connectionTimeout: 12000,
    });

    const safeUsername = String(username || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

    const mailOptions = {
      from: `"نظام إدارة الدرجات المدرسية" <${config.user}>`,
      to: cleanTo,
      subject: 'رمز إعادة تعيين كلمة المرور - نظام إدارة الدرجات المدرسية',
      html: `
        <div dir="rtl" style="font-family: Arial, sans-serif; background-color: #0f172a; color: #f8fafc; padding: 24px; border-radius: 16px; max-width: 500px; margin: 0 auto;">
          <h2 style="color: #10b981; margin-top: 0; text-align: center;">نظام إدارة الدرجات المدرسية</h2>
          <hr style="border: none; border-top: 1px solid #334155; margin: 16px 0;" />
          <p style="font-size: 14px; line-height: 1.6;">مرحباً <strong>${safeUsername}</strong>،</p>
          <p style="font-size: 14px; line-height: 1.6;">تم استلام طلب لإعادة تعيين كلمة المرور لحسابك. رمز التحقق الخاص بك هو:</p>
          <div style="text-align: center; margin: 24px 0;">
            <span style="font-family: monospace; font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #34d399; background-color: #1e293b; padding: 12px 24px; border-radius: 12px; border: 1px solid #059669; display: inline-block;">
              ${code}
            </span>
          </div>
          <p style="font-size: 13px; color: #94a3b8; line-height: 1.5; text-align: center;">
            * هذا الرمز صالح لمدة <strong>5 دقائق</strong> فقط للاستخدام لمرة واحدة.<br/>
            * الحد الأقصى للمحاولات الخاطئة هو 5 محاولات.<br/>
            * إذا لم تطلب هذا الرمز، يرجى تجاهل هذه الرسالة.
          </p>
          <hr style="border: none; border-top: 1px solid #334155; margin: 16px 0;" />
          <p style="font-size: 11px; color: #64748b; text-align: center; margin-bottom: 0;">
            هذه رسالة تلقائية صادرة من نظام إدارة الدرجات المدرسية المحلي.
          </p>
        </div>
      `,
    };

    const info = await transporter.sendMail(mailOptions);
    const accepted = Array.isArray(info?.accepted) ? info.accepted : [];
    const isAccepted = accepted.some((addr) => String(addr).toLowerCase() === cleanTo.toLowerCase());
    if (!isAccepted || (info?.rejected && info.rejected.length > 0 && accepted.length === 0)) {
      return {
        success: false,
        error: `لم يقبل خادم البريد تسليم الرسالة إلى (${cleanTo}). يرجى التحقق من صحة البريد وحالة الحساب.`,
      };
    }

    return { success: true };
  } catch (err) {
    let errorMsg = 'تعذر إرسال البريد الإلكتروني.';
    const portLabel = config.port || 587;
    const safeDetail = [err.code, err.responseCode].filter(Boolean).join(' - ');
    if (err.code === 'EAUTH') {
      errorMsg = 'فشل المصادقة مع Gmail. يرجى التحقق من كلمة مرور التطبيق (App Password).';
    } else if (err.code === 'ESOCKET' || err.code === 'ETIMEDOUT' || err.code === 'ENOTFOUND') {
      errorMsg = `تعذر الاتصال بالإنترنت لإرسال البريد عبر المنفذ ${portLabel}. يرجى التأكد من شبكة الاتصال وعدم حظر المنفذ.`;
    } else if (err.message) {
      errorMsg = `فشل إرسال البريد: ${err.message}`;
    }
    if (safeDetail && !errorMsg.includes(safeDetail)) {
      errorMsg += ` [${safeDetail}]`;
    }
    return { success: false, error: errorMsg };
  }
}

async function sendTestEmail(toEmail) {
  const config = loadSmtpConfig();
  if (!config.user || !config.pass) {
    return { success: false, error: 'خدمة البريد الإلكتروني غير مجهزة في النظام (اسم المستخدم وكلمة مرور التطبيق مطلوبان).' };
  }

  const cleanTo = String(toEmail || config.user).trim();
  if (!cleanTo || !cleanTo.includes('@')) {
    return { success: false, error: 'يرجى إدخال عنوان بريد إلكتروني صالح لإرسال رسالة الاختبار.' };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      requireTLS: !config.secure,
      auth: {
        user: config.user,
        pass: config.pass,
      },
      tls: {
        rejectUnauthorized: true,
      },
      connectionTimeout: 12000,
    });

    const mailOptions = {
      from: `"نظام إدارة الدرجات المدرسية" <${config.user}>`,
      to: cleanTo,
      subject: 'رسالة اختبار إعدادات Gmail SMTP - نظام إدارة الدرجات المدرسية',
      html: `
        <div dir="rtl" style="font-family: Arial, sans-serif; background-color: #0f172a; color: #f8fafc; padding: 24px; border-radius: 16px; max-width: 500px; margin: 0 auto;">
          <h2 style="color: #10b981; margin-top: 0; text-align: center;">نظام إدارة الدرجات المدرسية</h2>
          <hr style="border: none; border-top: 1px solid #334155; margin: 16px 0;" />
          <p style="font-size: 14px; line-height: 1.6;">مرحباً بك،</p>
          <p style="font-size: 14px; line-height: 1.6;">هذه رسالة اختبارية لتأكيد نجاح اتصال خدمة Gmail SMTP وقبول تسليم الرسائل عبر النظام المكتبي.</p>
          <div style="text-align: center; margin: 20px 0;">
            <span style="font-size: 14px; color: #34d399; background-color: #1e293b; padding: 8px 18px; border-radius: 8px; border: 1px solid #059669; display: inline-block;">
              اتصال Gmail يعمل بنجاح
            </span>
          </div>
          <hr style="border: none; border-top: 1px solid #334155; margin: 16px 0;" />
          <p style="font-size: 11px; color: #64748b; text-align: center; margin-bottom: 0;">
            تاريخ ووقت الإرسال: ${new Date().toLocaleString('ar-IQ')}
          </p>
        </div>
      `,
    };

    const info = await transporter.sendMail(mailOptions);
    const accepted = Array.isArray(info?.accepted) ? info.accepted : [];
    const isAccepted = accepted.some((addr) => String(addr).toLowerCase() === cleanTo.toLowerCase());
    if (!isAccepted || (info?.rejected && info.rejected.length > 0 && accepted.length === 0)) {
      return { success: false, error: `لم يقبل خادم البريد تسليم الرسالة إلى (${cleanTo}).` };
    }

    return { success: true, message: `تم إرسال وقبول رسالة الاختبار بنجاح إلى (${cleanTo})!` };
  } catch (err) {
    let errorMsg = 'تعذر إرسال بريد الاختبار.';
    const portLabel = config.port || 587;
    const safeDetail = [err.code, err.responseCode].filter(Boolean).join(' - ');
    if (err.code === 'EAUTH') {
      errorMsg = 'فشل المصادقة مع Gmail. يرجى التحقق من كلمة مرور التطبيق (App Password).';
    } else if (err.code === 'ESOCKET' || err.code === 'ETIMEDOUT' || err.code === 'ENOTFOUND') {
      errorMsg = `تعذر الوصول إلى خادم Gmail SMTP عبر المنفذ ${portLabel}: يرجى التأكد من الاتصال بالإنترنت وعدم حظر المنفذ.`;
    } else if (err.message) {
      errorMsg = `فشل إرسال بريد الاختبار: ${err.message}`;
    }
    if (safeDetail && !errorMsg.includes(safeDetail)) {
      errorMsg += ` [${safeDetail}]`;
    }
    return { success: false, error: errorMsg };
  }
}

module.exports = {
  loadSmtpConfig,
  saveSmtpConfig,
  isSmtpConfigured,
  getSmtpStatus,
  testSmtpConnection,
  sendPasswordResetEmail,
  sendTestEmail,
};

