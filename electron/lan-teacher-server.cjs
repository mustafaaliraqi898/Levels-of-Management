const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const SESSION_COOKIE = 'school_teacher_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 8;

function normalizeAddress(address) {
  if (!address) return '';
  return address.startsWith('::ffff:') ? address.slice(7) : address;
}

function isPrivateLanAddress(address) {
  const ip = normalizeAddress(address);
  if (!ip || net.isIP(ip) === 0) return false;
  if (ip === '::1' || ip === '127.0.0.1') return true;

  if (net.isIP(ip) === 4) {
    const parts = ip.split('.').map(Number);
    return parts[0] === 10 ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      parts[0] === 127;
  }

  const lower = ip.toLowerCase();
  return lower.startsWith('fc') || lower.startsWith('fd') ||
    lower.startsWith('fe80:') || lower === '::1';
}

function classifyNetworkInterface(interfaceName, address) {
  const normalizedName = String(interfaceName || '').toLowerCase();
  const isHotspot = /local area connection(?:\s*\*|\s+\d+)?/.test(normalizedName) ||
    /wi-?fi direct|wireless direct|mobile hotspot|\bhotspot\b/.test(normalizedName) ||
    String(address || '').startsWith('192.168.137.');
  if (isHotspot) return { kind: 'hotspot', label: 'نقطة اتصال Windows' };

  if (/wi.?fi|wireless|wlan|802\.11/.test(normalizedName)) {
    return { kind: 'wifi', label: 'شبكة Wi-Fi / راوتر' };
  }
  if (/ethernet|\blan\b|\beth[0-9]*\b|以太网|إيثرنت/.test(normalizedName)) {
    return { kind: 'ethernet', label: 'اتصال سلكي / راوتر' };
  }
  return { kind: 'network', label: String(interfaceName || 'شبكة محلية') };
}

function getLanAddresses(port, interfaces = os.networkInterfaces()) {
  const addresses = [];
  for (const [interfaceName, entries] of Object.entries(interfaces || {})) {
    for (const entry of entries || []) {
      const family = entry.family;
      // Only advertise usable private IPv4 addresses. Skip loopback, IPv6 and
      // link-local/APIPA addresses (169.254/16), which are not reliable LAN routes.
      if (entry.internal || (family !== 'IPv4' && family !== 4) || !isPrivateLanAddress(entry.address)) continue;
      const classification = classifyNetworkInterface(interfaceName, entry.address);
      addresses.push({
        interfaceName,
        kind: classification.kind,
        label: classification.label,
        address: entry.address,
        url: `http://${entry.address}:${port}/teacher`,
      });
    }
  }
  const priority = { hotspot: 0, wifi: 1, ethernet: 2, network: 3 };
  return addresses.sort((a, b) =>
    (priority[a.kind] ?? 9) - (priority[b.kind] ?? 9) ||
    a.interfaceName.localeCompare(b.interfaceName) ||
    a.address.localeCompare(b.address)
  );
}

function parseCookies(header = '') {
  const cookies = {};
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (!key) continue;
    try { cookies[key] = decodeURIComponent(value); } catch { /* ignore malformed cookie */ }
  }
  return cookies;
}

function createLanTeacherServer({ db, appPath, onGradeSaved, isLicenseValid = () => true, port = Number(process.env.SCHOOL_GRADES_LAN_PORT || 4177), host = '0.0.0.0' }) {
  if (!db || typeof db.verifyCredentials !== 'function' || typeof db.getTeacherWorkspace !== 'function') {
    throw new Error('خدمات قاعدة البيانات المطلوبة لبوابة المدرسين غير متاحة.');
  }

  const web = express();
  const sessions = new Map();
  const loginAttempts = new Map();
  const teacherPresence = new Map();
  const PRESENCE_TTL_MS = 70 * 1000;
  let isClosing = false;
  const distPath = path.join(appPath, 'dist');
  const teacherHtmlPath = path.join(distPath, 'teacher.html');

  web.disable('x-powered-by');
  web.use((req, res, next) => {
    if (!isPrivateLanAddress(req.socket.remoteAddress)) {
      return res.status(403).json({ error: 'بوابة المدرسين متاحة من الشبكة الداخلية فقط.' });
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  web.use(express.json({ limit: '32kb', strict: true }));

  web.use('/api/teacher', (_req, res, next) => {
    if (isClosing) {
      return res.status(403).json({ error: 'الإدخال مغلق حالياً لأن برنامج الإدارة قيد الإغلاق.' });
    }
    if (typeof isLicenseValid === 'function' && !isLicenseValid()) {
      return res.status(403).json({ error: 'انتهت صلاحية ترخيص البرنامج أو الترخيص غير نشط.' });
    }
    next();
  });

  const clearCookie = (res) => res.setHeader('Set-Cookie',
    `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);

  function getClientKey(req) {
    return normalizeAddress(req.socket.remoteAddress) || 'unknown';
  }

  function isRateLimited(key) {
    const now = Date.now();
    const entry = loginAttempts.get(key);
    if (!entry || now - entry.startedAt >= LOGIN_WINDOW_MS) {
      loginAttempts.set(key, { startedAt: now, count: 0 });
      return false;
    }
    return entry.count >= LOGIN_MAX_ATTEMPTS;
  }

  function recordFailedLogin(key) {
    const now = Date.now();
    const entry = loginAttempts.get(key);
    if (!entry || now - entry.startedAt >= LOGIN_WINDOW_MS) {
      loginAttempts.set(key, { startedAt: now, count: 1 });
    } else {
      entry.count += 1;
    }
  }

  function clearFailedLogins(key) {
    loginAttempts.delete(key);
  }

  function requireSameOrigin(req, res, next) {
    const origin = req.get('origin');
    if (origin) {
      try {
        const parsed = new URL(origin);
        const hostHeader = req.get('host');
        if (parsed.protocol !== 'http:' || parsed.host !== hostHeader) return res.status(403).json({ error: 'طلب غير مسموح.' });
      } catch {
        return res.status(403).json({ error: 'مصدر الطلب غير صالح.' });
      }
    }
    next();
  }

  function requireTeacher(req, res, next) {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    const session = token ? sessions.get(token) : null;
    if (!session || session.expiresAt <= Date.now()) {
      if (token) sessions.delete(token);
      clearCookie(res);
      return res.status(401).json({ error: 'انتهت جلسة الدخول. يرجى تسجيل الدخول مجدداً.' });
    }
    req.teacherSession = session;
    next();
  }

  web.post('/api/teacher/login', requireSameOrigin, async (req, res) => {
    const key = getClientKey(req);
    if (isRateLimited(key)) {
      return res.status(429).json({ error: 'محاولات الدخول كثيرة. يرجى الانتظار 15 دقيقة ثم المحاولة.' });
    }

    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!username || !password || username.length > 120 || password.length > 1024) {
      recordFailedLogin(key);
      return res.status(400).json({ error: 'أدخل اسم المستخدم وكلمة المرور.' });
    }

    try {
      const result = await db.verifyCredentials(username, password);
      if (!result?.success || !result.user || result.user.role !== 'teacher') {
        recordFailedLogin(key);
        return res.status(401).json({ error: result?.user?.role === 'admin'
          ? 'هذه البوابة مخصصة للمدرسين. استخدم برنامج الإدارة على الجهاز الرئيسي.'
          : (result?.error || 'اسم المستخدم أو كلمة المرور غير صحيحة.') });
      }

      clearFailedLogins(key);
      const token = crypto.randomBytes(32).toString('hex');
      const session = {
        user: {
          id: result.user.id,
          username: result.user.username,
          fullName: result.user.fullName || '',
          role: 'teacher',
        },
        createdAt: Date.now(),
        expiresAt: Date.now() + SESSION_TTL_MS,
      };
      sessions.set(token, session);
      if (typeof db.updateUserLastLogin === 'function') {
        await db.updateUserLastLogin(result.user.id);
      }
      res.setHeader('Set-Cookie',
        `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`);
      return res.json({ success: true, user: session.user });
    } catch (error) {
      console.error('Teacher LAN login failed:', error);
      return res.status(500).json({ error: 'تعذر إكمال تسجيل الدخول حالياً.' });
    }
  });

  web.post('/api/teacher/heartbeat', requireSameOrigin, requireTeacher, async (req, res) => {
    try {
      const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
      const now = new Date().toISOString();
      const existing = teacherPresence.get(token);
      const gradeEntryEnabled = await db.getTeacherGradeEntryPermission(req.teacherSession.user.id);
      teacherPresence.set(token, {
        teacherId: req.teacherSession.user.id,
        username: req.teacherSession.user.username,
        fullName: req.teacherSession.user.fullName || '',
        connectedAt: existing?.connectedAt || now,
        lastSeenAt: now,
      });
      res.json({ success: true, gradeEntryEnabled });
    } catch (error) {
      res.status(500).json({ error: error.message || 'تعذر تحديث حالة الاتصال.' });
    }
  });

  web.post('/api/teacher/disconnect', requireSameOrigin, requireTeacher, (req, res) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    teacherPresence.delete(token);
    res.json({ success: true });
  });

  web.post('/api/teacher/logout', requireSameOrigin, requireTeacher, (req, res) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    teacherPresence.delete(token);
    sessions.delete(token);
    clearCookie(res);
    res.json({ success: true });
  });

  web.get('/api/teacher/me', requireTeacher, async (req, res) => {
    try {
      const workspace = await db.getTeacherWorkspace(req.teacherSession.user.id);
      res.json({ success: true, workspace });
    } catch (error) {
      const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
      sessions.delete(token);
      clearCookie(res);
      res.status(403).json({ error: error.message || 'حساب المدرس غير متاح.' });
    }
  });

  web.get('/api/teacher/assignments/:assignmentId/roster', requireTeacher, async (req, res) => {
    try {
      const roster = await db.getTeacherClassRoster(req.teacherSession.user.id, req.params.assignmentId);
      res.json({ success: true, ...roster });
    } catch (error) {
      res.status(403).json({ error: error.message || 'تعذر تحميل سجل الشعبة.' });
    }
  });

  web.put('/api/teacher/assignments/:assignmentId/grades/:studentId', requireSameOrigin, requireTeacher, async (req, res) => {
    try {
      const rawValue = req.body?.value;
      let value = null;
      if (rawValue !== null && rawValue !== '') {
        value = typeof rawValue === 'number' ? rawValue : Number(rawValue);
        if (!Number.isFinite(value)) return res.status(400).json({ error: 'الدرجة المدخلة غير صالحة.' });
      }
      const field = typeof req.body?.field === 'string' ? req.body.field : '';
      const record = await db.saveTeacherGrade(
        req.teacherSession.user.id,
        req.params.assignmentId,
        req.params.studentId,
        field,
        value
      );
      if (typeof onGradeSaved === 'function') {
        try { onGradeSaved({ assignmentId: req.params.assignmentId, studentId: req.params.studentId, field }); }
        catch (error) { console.warn('Teacher grade update notification failed:', error); }
      }
      res.json({ success: true, record });
    } catch (error) {
      const status = /مغلق|غير موجود ضمن صلاحيات|لا ينتمي|غير مسموح|حساب المدرس غير متاح/.test(error.message || '') ? 403 : 400;
      res.status(status).json({ error: error.message || 'تعذر حفظ الدرجة.' });
    }
  });

  web.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'teacher-portal' }));

  if (fs.existsSync(distPath)) {
    web.use(express.static(distPath, {
      index: false,
      etag: true,
      maxAge: '1h',
      setHeaders(res, filePath) {
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-store');
      },
    }));
  }

  // Open the teacher portal by default when users scan or type the bare LAN URL.
  web.get('/', (_req, res) => res.redirect(302, '/teacher'));

  web.get('/teacher', (_req, res) => {
    if (!fs.existsSync(teacherHtmlPath)) {
      return res.status(503).send('بوابة المدرسين غير مبنية بعد. يرجى إعادة بناء التطبيق.');
    }
    res.sendFile(teacherHtmlPath);
  });

  web.use('/api', (_req, res) => res.status(404).json({ error: 'الخدمة المطلوبة غير موجودة.' }));

  const server = web.listen(port, host);
  server.on('error', (error) => {
    console.error('Teacher LAN server error:', error);
  });

  return {
    server,
    port,
    host,
    getAddresses: () => getLanAddresses(port),
    getConnectedTeachers: async () => {
      const now = Date.now();
      const latest = new Map();
      for (const [token, presence] of teacherPresence.entries()) {
        const session = sessions.get(token);
        const seen = Date.parse(presence.lastSeenAt);
        if (!session || session.expiresAt <= now || !Number.isFinite(seen) || now - seen > PRESENCE_TTL_MS) {
          teacherPresence.delete(token);
          continue;
        }
        const previous = latest.get(presence.teacherId);
        if (!previous || Date.parse(previous.lastSeenAt) < seen) latest.set(presence.teacherId, presence);
      }
      const items = await Promise.all(Array.from(latest.values()).map(async (presence) => ({
        teacherId: presence.teacherId,
        username: presence.username,
        fullName: presence.fullName,
        status: 'connected',
        isConnected: true,
        connectedAt: presence.connectedAt,
        lastSeenAt: presence.lastSeenAt,
        gradeEntryEnabled: await db.getTeacherGradeEntryPermission(presence.teacherId),
      })));
      items.sort((a, b) => a.fullName.localeCompare(b.fullName, 'ar'));
      const allowedEntryCount = items.filter((item) => item.gradeEntryEnabled).length;
      return { items, summary: { totalConnected: items.length, allowedEntryCount, stoppedEntryCount: items.length - allowedEntryCount }, updatedAt: new Date().toISOString() };
    },
    close: () => new Promise((resolve, reject) => {
      isClosing = true;
      teacherPresence.clear();
      for (const token of sessions.keys()) sessions.delete(token);
      server.close((error) => error ? reject(error) : resolve(true));
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
    }),
  };
}

module.exports = { createLanTeacherServer, isPrivateLanAddress, getLanAddresses, classifyNetworkInterface };
