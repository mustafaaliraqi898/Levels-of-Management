let sqlite3 = null;
try {
  sqlite3 = require('sqlite3').verbose();
} catch (e) {
  // In production, we MUST have sqlite3. In dev/test, we also want it for these security features.
  console.error('CRITICAL: SQLite3 native addon missing!', e.message);
}

const path = require('path');
let app = null;
if (process.versions && process.versions.electron) {
  try {
    app = require('electron').app;
  } catch {
    // Fallback
  }
}
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const sessionManager = require('./session-manager.cjs');
const dbMigrations = require('./db-migrations.cjs');

function getAppPackageVersion() {
  if (app && typeof app.getVersion === 'function') {
    try {
      const ver = app.getVersion();
      if (ver) return ver;
    } catch {}
  }
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    if (pkg && pkg.version) return String(pkg.version);
  } catch {}
  return '1.0.1';
}

function resolveUserDataPath() {
  if (app && typeof app.getPath === 'function') {
    try {
      return app.getPath('userData');
    } catch {
      // Fallback if app.getPath fails
    }
  }
  if (process.env.NODE_ENV === 'test') {
    return path.join(process.cwd(), '.test-data');
  }
  return path.join(os.homedir(), '.school-app-data');
}

function verifyDatabaseMigrationSync(legacyPath, targetPath) {
  if (!fs.existsSync(targetPath) || !fs.existsSync(legacyPath)) {
    throw new Error('أحد ملفات قاعدة البيانات غير موجود أثناء التحقق من النقل');
  }

  const srcStat = fs.statSync(legacyPath);
  const destStat = fs.statSync(targetPath);
  if (destStat.size === 0 || destStat.size < srcStat.size) {
    throw new Error(`حجم الملف المنقول (${destStat.size} بايت) لا يطابق أو أصغر من قاعدة البيانات الأصلية (${srcStat.size} بايت)`);
  }

  const fd = fs.openSync(targetPath, 'r');
  const buffer = Buffer.alloc(16);
  fs.readSync(fd, buffer, 0, 16, 0);
  fs.closeSync(fd);
  if (buffer.toString('utf8', 0, 15) !== 'SQLite format 3') {
    throw new Error('تنسيق الملف المنقول غير صالح ولا يطابق ترويسة SQLite الرسمية');
  }

  return true;
}

function verifyDatabaseIntegrityAndCounts(legacyPath, targetPath) {
  verifyDatabaseMigrationSync(legacyPath, targetPath);

  if (!sqlite3) {
    return Promise.resolve(true);
  }

  return new Promise((resolve, reject) => {
    const dbTarget = new sqlite3.Database(targetPath, sqlite3.OPEN_READONLY, (err1) => {
      if (err1) return reject(new Error(`تعذر فتح قاعدة البيانات المنقولة: ${err1.message}`));

      dbTarget.get('PRAGMA integrity_check', (err2, row) => {
        if (err2 || !row || Object.values(row)[0] !== 'ok') {
          dbTarget.close();
          return reject(new Error('فشل فحص السلامة الهيكلية لقاعدة البيانات PRAGMA integrity_check'));
        }

        const dbLegacy = new sqlite3.Database(legacyPath, sqlite3.OPEN_READONLY, (err3) => {
          if (err3) {
            dbTarget.close();
            return reject(new Error(`تعذر فتح القاعدة الأصلية للمقارنة: ${err3.message}`));
          }

          const tables = ['users', 'students', 'grades', 'academic_years', 'classes', 'sections', 'subjects'];
          let pending = tables.length;
          let hasMismatch = false;
          let mismatchDetails = '';

          tables.forEach((tableName) => {
            const countSql = `SELECT count(*) as cnt FROM ${tableName}`;
            dbLegacy.get(countSql, (errLeg, rowLeg) => {
              dbTarget.get(countSql, (errTar, rowTar) => {
                pending--;
                if (!errLeg && !errTar && rowLeg && rowTar) {
                  if (rowLeg.cnt !== rowTar.cnt) {
                    hasMismatch = true;
                    mismatchDetails += ` [جدول ${tableName}: الأصلي ${rowLeg.cnt} != المنقول ${rowTar.cnt}]`;
                  }
                }
                if (pending === 0) {
                  dbLegacy.close();
                  dbTarget.close();
                  if (hasMismatch) {
                    return reject(new Error(`عدم تطابق أعداد السجلات بين القاعدة الأصلية والقاعدة المنقولة:${mismatchDetails}`));
                  }
                  resolve(true);
                }
              });
            });
          });
        });
      });
    });
  });
}

function getDatabasePath() {
  const targetDir = resolveUserDataPath();
  if (!fs.existsSync(targetDir)) {
    try {
      fs.mkdirSync(targetDir, { recursive: true, mode: 0o700 });
    } catch (e) {
      console.error('Failed to create user data directory:', e);
    }
  }

  const targetDbPath = path.join(targetDir, 'school-grades.db');
  const legacyPublicDbPath = path.join('/tmp', 'school-app', 'school-grades.db');
  // Preserve databases created by earlier builds that used Electron's default react-example folder.
  const legacyUserDataPath = app && typeof app.getPath === 'function'
    ? path.join(app.getPath('appData'), 'react-example', 'school-grades.db')
    : null;

  const legacySourcePath = legacyUserDataPath && fs.existsSync(legacyUserDataPath)
    ? legacyUserDataPath
    : legacyPublicDbPath;
  if (!fs.existsSync(targetDbPath) && fs.existsSync(legacySourcePath)) {
    try {
      console.log('Migrating legacy database from public temp directory to user data folder...');
      fs.copyFileSync(legacySourcePath, targetDbPath);
      verifyDatabaseMigrationSync(legacySourcePath, targetDbPath);
      console.log('Legacy database migrated and verified successfully.');
    } catch (migErr) {
      if (fs.existsSync(targetDbPath)) {
        try { fs.unlinkSync(targetDbPath); } catch {}
      }
      console.error('Failed to migrate legacy database:', migErr.message);
      throw new Error(`فشل نقل قاعدة البيانات القديمة: ${migErr.message}. تم إيقاف التهيئة لحماية بياناتك الأصلية.`);
    }
  }

  return targetDbPath;
}

const dbPath = getDatabasePath();
let db = sqlite3 ? new sqlite3.Database(dbPath) : null;

const passwordHasher = require('./password-hasher.cjs');

let transactionQueue = Promise.resolve();
let sqliteTransactionCount = 0;
let activeWriteCount = 0;
let writesPaused = false;
let writesPauseReject = false;
let hasEnforcedStartupGradeEntryClosure = false;
let writeDrainWaiters = [];
let writeResumeWaiters = [];

function notifyWriteStateWaiters() {
  if (activeWriteCount <= 0) {
    activeWriteCount = 0;
    const drainList = writeDrainWaiters.splice(0, writeDrainWaiters.length);
    for (const resolveDrain of drainList) {
      try { resolveDrain(); } catch {}
    }
  }
}

function isMutatingStatement(sql) {
  return /^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(String(sql || ''));
}

async function enterWriteSlot(options = {}) {
  if (options && options.internalBypass) {
    return () => {};
  }
  while (writesPaused) {
    if (writesPauseReject) {
      throw new Error('قاعدة البيانات متوقفة مؤقتاً أثناء التحضير لتثبيت التحديث.');
    }
    await new Promise((resolve) => writeResumeWaiters.push(resolve));
  }
  activeWriteCount++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeWriteCount = Math.max(0, activeWriteCount - 1);
    notifyWriteStateWaiters();
  };
}

async function pauseWritesAndDrain(options = {}) {
  const timeoutMs = Number(options.timeoutMs || 10000);
  writesPaused = true;
  writesPauseReject = Boolean(options.rejectIncoming);
  if (activeWriteCount === 0) return { drained: true, activeWriteCount: 0 };

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('انتهت مهلة انتظار اكتمال عمليات الكتابة النشطة على قاعدة البيانات.'));
    }, timeoutMs);
    writeDrainWaiters.push(() => {
      clearTimeout(timer);
      resolve();
    });
  });
  return { drained: true, activeWriteCount: 0 };
}

function resumeWrites() {
  writesPaused = false;
  writesPauseReject = false;
  const resumeList = writeResumeWaiters.splice(0, writeResumeWaiters.length);
  for (const res of resumeList) {
    try { res(); } catch {}
  }
}

function hashPasswordNode(password, salt) {
  return passwordHasher.hashPasswordSha256(password, salt);
}

function query(sql, params = []) {
  return new Promise((resolve, reject) => {
    if (!db) return resolve([]);
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    if (!db) return resolve(null);
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row || null);
    });
  });
}

async function run(sql, params = [], options = {}) {
  if (!db) return { id: 0, changes: 0 };
  if (!options.transactionInternal) await transactionQueue;
  const release = isMutatingStatement(sql) ? await enterWriteSlot(options) : null;
  try {
    return await new Promise((resolve, reject) => {
      db.run(sql, params, function(err) {
        if (err) reject(err);
        else resolve({ id: this ? this.lastID : 0, changes: this ? this.changes : 0 });
      });
    });
  } finally {
    if (release) release();
  }
}

async function initDb(options = {}) {
  if (!db) return;

  if (process.env.NODE_ENV === 'test' && global.__simulateInitDbFailureForRestore) {
    global.__simulateInitDbFailureForRestore = false;
    throw new Error('Simulated initDb failure after file replacement');
  }

  // Enforce WAL mode, normal synchronous, busy_timeout, and foreign key constraints in SQLite
  await run('PRAGMA journal_mode = WAL;');
  await run('PRAGMA synchronous = NORMAL;');
  await run('PRAGMA busy_timeout = 5000;');
  await run('PRAGMA foreign_keys = ON;');
  const journalModeRow = await get('PRAGMA journal_mode');
  const activeJournalMode = String(journalModeRow?.journal_mode || '').toLowerCase();
  if (activeJournalMode !== 'wal') {
    throw new Error(`تعذر تفعيل SQLite WAL؛ الوضع الفعلي هو "${activeJournalMode || 'unknown'}".`);
  }
  const synchronousRow = await get('PRAGMA synchronous');
  const busyTimeoutRow = await get('PRAGMA busy_timeout');
  const foreignKeysRow = await get('PRAGMA foreign_keys');
  if (Number(synchronousRow?.synchronous) !== 1) throw new Error('تعذر ضبط SQLite synchronous=NORMAL.');
  if (Number(busyTimeoutRow?.timeout) !== 5000) throw new Error('تعذر ضبط SQLite busy_timeout=5000.');
  if (Number(foreignKeysRow?.foreign_keys) !== 1) throw new Error('تعذر تفعيل SQLite foreign_keys.');
  console.log('[SQLite] Verified pragmas:', { journalMode: activeJournalMode, synchronous: 1, busyTimeout: 5000, foreignKeys: 1 });

  // 1. Create Core Tables
  await run(`CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE,
    passwordHash TEXT,
    salt TEXT,
    role TEXT,
    isActive INTEGER,
    mustChangePassword INTEGER,
    createdAt TEXT,
    email TEXT,
    lastLogin TEXT
  )`);

  const userColumns = await query('PRAGMA table_info(users)');
  if (!userColumns.some((column) => column.name === 'fullName')) {
    await run('ALTER TABLE users ADD COLUMN fullName TEXT');
  }
  if (!userColumns.some((column) => column.name === 'gradeEntryEnabled')) {
    await run('ALTER TABLE users ADD COLUMN gradeEntryEnabled INTEGER NOT NULL DEFAULT 1');
  }

  await run(`CREATE TABLE IF NOT EXISTS teacher_assignments (
    id TEXT PRIMARY KEY,
    teacherId TEXT NOT NULL,
    classId TEXT NOT NULL,
    sectionId TEXT NOT NULL DEFAULT '',
    subjectId TEXT NOT NULL,
    academicYearId TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    UNIQUE(teacherId, classId, sectionId, subjectId, academicYearId),
    FOREIGN KEY(teacherId) REFERENCES users(id) ON DELETE CASCADE
  )`);
  await run('CREATE INDEX IF NOT EXISTS idx_teacher_assignments_teacher ON teacher_assignments(teacherId)');
  await run('CREATE INDEX IF NOT EXISTS idx_teacher_assignments_class ON teacher_assignments(classId, sectionId)');

  await run(`CREATE TABLE IF NOT EXISTS academic_years (
    id TEXT PRIMARY KEY,
    name TEXT,
    isCurrent INTEGER
  )`);

  await run(`CREATE TABLE IF NOT EXISTS classes (
    id TEXT PRIMARY KEY,
    name TEXT,
    stage TEXT,
    "order" INTEGER,
    academicYearId TEXT,
    isArchived INTEGER DEFAULT 0,
    classType TEXT
  )`);

  await run(`CREATE TABLE IF NOT EXISTS sections (
    id TEXT PRIMARY KEY,
    classId TEXT,
    name TEXT,
    FOREIGN KEY(classId) REFERENCES classes(id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS subjects (
    id TEXT PRIMARY KEY,
    classId TEXT,
    name TEXT,
    maxScore REAL,
    passScore REAL,
    "order" INTEGER,
    FOREIGN KEY(classId) REFERENCES classes(id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    name TEXT,
    registrationNumber TEXT,
    fatherPhone TEXT,
    birthDate TEXT,
    seatNumber INTEGER,
    academicYearId TEXT,
    classId TEXT,
    sectionId TEXT,
    gender TEXT,
    notes TEXT,
    status TEXT DEFAULT 'regular',
    isGeneralExempt INTEGER,
    individualExemptions TEXT,
    FOREIGN KEY(academicYearId) REFERENCES academic_years(id),
    FOREIGN KEY(classId) REFERENCES classes(id),
    FOREIGN KEY(sectionId) REFERENCES sections(id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS grades (
    id TEXT PRIMARY KEY,
    academicYearId TEXT,
    classId TEXT,
    sectionId TEXT,
    subjectId TEXT,
    studentId TEXT,
    term1Score REAL,
    midtermScore REAL,
    term2Score REAL,
    termYearlyScore REAL,
    finalExamScore REAL,
    finalScore REAL,
    secondRoundScore REAL,
    secondRoundFinalScore REAL,
    secondRoundDate TEXT,
    lastUpdated TEXT,
    auditHistory TEXT,
    isIndividualExempt INTEGER,
    FOREIGN KEY(academicYearId) REFERENCES academic_years(id),
    FOREIGN KEY(classId) REFERENCES classes(id),
    FOREIGN KEY(sectionId) REFERENCES sections(id),
    FOREIGN KEY(subjectId) REFERENCES subjects(id),
    FOREIGN KEY(studentId) REFERENCES students(id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  )`);

  await run(`CREATE TABLE IF NOT EXISTS exemption_settings (
    academicYearId TEXT PRIMARY KEY,
    generalMinAverage REAL,
    generalMinSubjectScore REAL,
    enableGeneralJabr INTEGER,
    isGeneralExemptionEnabled INTEGER DEFAULT 1,
    individualMinScore REAL,
    isIndividualExemptionEnabled INTEGER DEFAULT 1,
    isConfigured INTEGER,
    updatedAt TEXT,
    FOREIGN KEY(academicYearId) REFERENCES academic_years(id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS decision_settings (
    academicYearId TEXT PRIMARY KEY,
    maxFailedSubjectsAllowed INTEGER,
    primaryAssistanceMarks INTEGER,
    secondRoundAdditionalAssistanceMarks INTEGER,
    notes TEXT,
    updatedAt TEXT,
    FOREIGN KEY(academicYearId) REFERENCES academic_years(id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS decision_grants (
    id TEXT PRIMARY KEY,
    academicYearId TEXT,
    classId TEXT,
    sectionId TEXT,
    studentId TEXT,
    subjectId TEXT,
    round TEXT,
    originalScore REAL,
    appliedMarks REAL,
    finalScoreAfterDecision REAL,
    requiredPassScore REAL,
    grantedAt TEXT,
    grantedBy TEXT,
    notes TEXT,
    FOREIGN KEY(academicYearId) REFERENCES academic_years(id),
    FOREIGN KEY(classId) REFERENCES classes(id),
    FOREIGN KEY(sectionId) REFERENCES sections(id),
    FOREIGN KEY(studentId) REFERENCES students(id),
    FOREIGN KEY(subjectId) REFERENCES subjects(id)
  )`);

  // Performance indexes aligned with actual WHERE/JOIN clauses (non-destructive)
  await run('CREATE INDEX IF NOT EXISTS idx_students_year_class_sec ON students(academicYearId, classId, sectionId)');
  await run('CREATE INDEX IF NOT EXISTS idx_students_classId ON students(classId)');
  await run('CREATE INDEX IF NOT EXISTS idx_students_sectionId ON students(sectionId)');
  await run('CREATE INDEX IF NOT EXISTS idx_grades_studentId ON grades(studentId)');
  await run('CREATE INDEX IF NOT EXISTS idx_grades_subjectId ON grades(subjectId)');
  await run('CREATE INDEX IF NOT EXISTS idx_grades_classId ON grades(classId)');
  await run('CREATE INDEX IF NOT EXISTS idx_grades_composite ON grades(academicYearId, classId, sectionId, subjectId)');
  await run('CREATE INDEX IF NOT EXISTS idx_decision_grants_studentId ON decision_grants(studentId)');
  await run('CREATE INDEX IF NOT EXISTS idx_decision_grants_classId ON decision_grants(classId)');

  await run(`CREATE TABLE IF NOT EXISTS certificate_templates (
    id TEXT PRIMARY KEY,
    config TEXT,
    imageData TEXT
  )`);

  await run(`CREATE TABLE IF NOT EXISTS promotion_logs (
    id TEXT PRIMARY KEY,
    date TEXT,
    sourceYearId TEXT,
    sourceYearName TEXT,
    targetYearId TEXT,
    targetYearName TEXT,
    promotedCount INTEGER,
    repeatingCount INTEGER,
    graduatedCount INTEGER,
    excludedCount INTEGER,
    totalProcessedCount INTEGER,
    executedBy TEXT
  )`);

  // Immutable system audit trail (no foreign keys so logs persist even after entities are deleted)
  await run(`CREATE TABLE IF NOT EXISTS activity_logs (
    id TEXT PRIMARY KEY,
    actorId TEXT,
    actorUsername TEXT NOT NULL,
    actorRole TEXT,
    actionType TEXT NOT NULL,
    sectionKey TEXT NOT NULL,
    sectionLabel TEXT NOT NULL,
    entityType TEXT NOT NULL,
    entityId TEXT,
    entityName TEXT NOT NULL,
    description TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    changes TEXT,
    metadata TEXT
  )`);

  await run(`CREATE INDEX IF NOT EXISTS idx_activity_logs_timestamp ON activity_logs(timestamp DESC)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_activity_logs_actionType ON activity_logs(actionType, timestamp DESC)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_activity_logs_sectionKey ON activity_logs(sectionKey, timestamp DESC)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_activity_logs_actorUsername ON activity_logs(actorUsername, timestamp DESC)`);

  // 2. Idempotent Schema Migrations
  const userCols = await query("PRAGMA table_info(users)");
  if (userCols && userCols.length > 0) {
    if (!userCols.some(r => r.name === 'email')) {
      await run("ALTER TABLE users ADD COLUMN email TEXT;");
    }
    if (!userCols.some(r => r.name === 'lastLogin')) {
      await run("ALTER TABLE users ADD COLUMN lastLogin TEXT;");
    }
  }

  const classCols = await query("PRAGMA table_info(classes)");
  if (classCols && classCols.length > 0) {
    if (!classCols.some(r => r.name === 'academicYearId')) {
      await run("ALTER TABLE classes ADD COLUMN academicYearId TEXT;");
    }
    if (!classCols.some(r => r.name === 'isArchived')) {
      await run("ALTER TABLE classes ADD COLUMN isArchived INTEGER DEFAULT 0;");
    }
    if (!classCols.some(r => r.name === 'classType')) {
      await run("ALTER TABLE classes ADD COLUMN classType TEXT;");
    }
  }

  const exemptionCols = await query("PRAGMA table_info(exemption_settings)");
  if (exemptionCols && exemptionCols.length > 0) {
    if (!exemptionCols.some(r => r.name === 'isGeneralExemptionEnabled')) {
      await run("ALTER TABLE exemption_settings ADD COLUMN isGeneralExemptionEnabled INTEGER DEFAULT 1;");
    }
    if (!exemptionCols.some(r => r.name === 'isIndividualExemptionEnabled')) {
      await run("ALTER TABLE exemption_settings ADD COLUMN isIndividualExemptionEnabled INTEGER DEFAULT 1;");
    }
  }

  const studentCols = await query("PRAGMA table_info(students)");
  if (studentCols && studentCols.length > 0) {
    if (!studentCols.some(r => r.name === 'notes')) {
      await run("ALTER TABLE students ADD COLUMN notes TEXT;");
    }
    if (!studentCols.some(r => r.name === 'status')) {
      await run("ALTER TABLE students ADD COLUMN status TEXT DEFAULT 'regular';");
    }
    if (!studentCols.some(r => r.name === 'birthDate')) {
      await run("ALTER TABLE students ADD COLUMN birthDate TEXT;");
    }
  }

  const migResult = await dbMigrations.runMigrations(
    {
      run: (sql, params = []) => run(sql, params, { internalBypass: true }),
      get,
      query,
      createPreMigrationSnapshot: (meta) => createPreUpdateBackup(meta),
      restorePreMigrationSnapshot: (snapPath) => restorePreUpdateBackup(snapPath, { skipInitDb: true }),
    },
    { appVersion: getAppPackageVersion() }
  );

  if (!hasEnforcedStartupGradeEntryClosure || (options && options.forceCloseTeacherGradeEntry)) {
    await dbActions.closeAllTeacherGradeEntryPeriods('system-startup');
    hasEnforcedStartupGradeEntryClosure = true;
  }

  const row = await get("SELECT count(*) as count FROM users");
  if (row && row.count === 0) {
    console.log('[SECURITY] Database is empty. First-run setup required.');
  }

  return migResult;
}

function verifyDatabaseLocationSafe() {
  const userDataDir = path.resolve(resolveUserDataPath());
  const resolvedDbPath = path.resolve(dbPath);
  const insideUserData =
    resolvedDbPath === userDataDir ||
    resolvedDbPath.startsWith(userDataDir + path.sep);

  const dangerousDirs = [];
  try {
    if (process.resourcesPath) dangerousDirs.push(path.resolve(process.resourcesPath));
  } catch {}
  try {
    if (process.execPath) dangerousDirs.push(path.resolve(path.dirname(process.execPath)));
  } catch {}
  try {
    if (app && typeof app.getAppPath === 'function') {
      dangerousDirs.push(path.resolve(app.getAppPath()));
    }
  } catch {}

  const insideInstallDir = dangerousDirs.some(
    (dir) =>
      dir &&
      dir !== userDataDir &&
      (resolvedDbPath === dir || resolvedDbPath.startsWith(dir + path.sep))
  );

  if (!insideUserData || insideInstallDir) {
    return {
      safe: false,
      dbPath: resolvedDbPath,
      userDataDir,
      reason: 'مسار قاعدة البيانات الحالي قريب من مجلد التثبيت وليس داخل مجلد بيانات المستخدم المستقل.',
    };
  }

  return {
    safe: true,
    dbPath: resolvedDbPath,
    userDataDir,
  };
}

function getUpdateBackupsDir() {
  return path.join(resolveUserDataPath(), 'update-backups');
}

async function getBackupDir() {
  const defaultDir = path.join(resolveUserDataPath(), 'backups');
  try {
    const row = await get("SELECT value FROM settings WHERE key = 'app_settings'");
    if (row && row.value) {
      const settings = JSON.parse(row.value);
      if (settings.backupPath && fs.existsSync(settings.backupPath)) {
        // Verify write permission
        try {
          const testFile = path.join(settings.backupPath, '.write-test');
          fs.writeFileSync(testFile, '');
          fs.unlinkSync(testFile);
          return settings.backupPath;
        } catch (e) {
          console.warn('Custom backup path not writable, falling back to default:', e);
        }
      }
    }
  } catch (err) {
    console.error('Failed to fetch backup path from settings:', err);
  }
  return defaultDir;
}

async function createBackup() {
  const backupsDir = await getBackupDir();
  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupsDir, `backup-${timestamp}.db`);

  try {
    const checkpoint = await get('PRAGMA wal_checkpoint(TRUNCATE)');
    if (checkpoint && Number(checkpoint.busy || 0) !== 0) {
      return { success: false, error: 'تعذر إكمال WAL checkpoint بسبب وجود اتصال قراءة نشط؛ لم يتم إنشاء نسخة احتياطية.' };
    }
  } catch (checkpointError) {
    return { success: false, error: `فشل WAL checkpoint قبل النسخ الاحتياطي: ${checkpointError.message}` };
  }

  return new Promise((resolve, reject) => {
    // Using VACUUM INTO for a consistent online backup
    db.run(`VACUUM INTO ?`, [backupPath], async (err) => {
      if (err) {
        console.error('Backup failed:', err);
        return resolve({ success: false, error: `فشل إنشاء النسخة الاحتياطية: ${err.message}` });
      }

      // Perform Post-Backup Integrity & Schema Verification
      try {
        const stat = fs.statSync(backupPath);
        if (stat.size === 0) {
          if (fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
          return resolve({ success: false, error: 'حجم النسخة الاحتياطية المُنشأة 0 بايت.' });
        }

        // Verify SQLite Header
        const fd = fs.openSync(backupPath, 'r');
        const buf = Buffer.alloc(16);
        fs.readSync(fd, buf, 0, 16, 0);
        fs.closeSync(fd);
        if (buf.toString('utf8', 0, 15) !== 'SQLite format 3') {
          if (fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
          return resolve({ success: false, error: 'النسخة الاحتياطية ليست قاعدة بيانات SQLite صالحة.' });
        }

        // Open read-only and verify PRAGMA integrity_check and required tables
        const sqliteAddon = sqlite3 || require('sqlite3').verbose();
        await new Promise((resVal, rejVal) => {
          const testDb = new sqliteAddon.Database(backupPath, sqliteAddon.OPEN_READONLY, (err1) => {
            if (err1) return rejVal(new Error(`تعذر فتح النسخة للتحقق: ${err1.message}`));
            testDb.get('PRAGMA integrity_check', (err2, row) => {
              if (err2 || !row || Object.values(row)[0] !== 'ok') {
                testDb.close();
                return rejVal(new Error('فشل فحص PRAGMA integrity_check للنسخة الاحتياطية.'));
              }
              testDb.all("SELECT name FROM sqlite_master WHERE type='table'", (err3, tables) => {
                testDb.close();
                if (err3) return rejVal(err3);
                const tableNames = (tables || []).map(t => t.name);
                const required = ['users', 'academic_years', 'classes', 'sections', 'subjects', 'students', 'grades'];
                const missing = required.filter(t => !tableNames.includes(t));
                if (missing.length > 0) {
                  return rejVal(new Error(`النسخة الاحتياطية تفتقر للجداول الأساسية: ${missing.join(', ')}`));
                }
                resVal(true);
              });
            });
          });
        });

        // Verification succeeded! Safe to clean up old backups and save timestamp
        await cleanupOldBackups(backupsDir);
        await run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['last_auto_backup', JSON.stringify(new Date().toISOString())]);
        resolve({ success: true, path: backupPath });
      } catch (valErr) {
        console.error('Backup verification failed:', valErr.message);
        if (fs.existsSync(backupPath)) {
          try { fs.unlinkSync(backupPath); } catch {}
        }
        resolve({ success: false, error: `فشل التحقق من سلامة النسخة الاحتياطية: ${valErr.message}` });
      }
    });
  });
}

async function cleanupOldBackups(backupsDir) {
  const files = fs.readdirSync(backupsDir)
    .filter(f => f.startsWith('backup-') && f.endsWith('.db'))
    .map(f => ({ name: f, time: fs.statSync(path.join(backupsDir, f)).mtime.getTime() }))
    .sort((a, b) => b.time - a.time);

  if (files.length > 30) {
    const toDelete = files.slice(30);
    for (const file of toDelete) {
      fs.unlinkSync(path.join(backupsDir, file.name));
    }
  }
}

const CORE_TABLES_FOR_VERIFICATION = [
  'users',
  'academic_years',
  'classes',
  'sections',
  'subjects',
  'students',
  'grades',
];

async function getActiveTableCounts() {
  const counts = {};
  for (const tbl of [...CORE_TABLES_FOR_VERIFICATION, 'teacher_assignments', 'settings']) {
    try {
      const r = await get(`SELECT count(*) as cnt FROM ${tbl}`);
      counts[tbl] = Number(r?.cnt || 0);
    } catch {
      counts[tbl] = 0;
    }
  }
  return counts;
}

function computeFileSha256(filePath) {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex');
}

function cleanupWalShmFiles(targetDbPath) {
  for (const suffix of ['-wal', '-shm', '-journal']) {
    const sidecar = `${targetDbPath}${suffix}`;
    if (fs.existsSync(sidecar)) {
      try {
        fs.unlinkSync(sidecar);
      } catch {}
    }
  }
}

async function verifyStandaloneBackupFile(backupPath, expectedCounts = null) {
  if (!backupPath || !fs.existsSync(backupPath)) {
    throw new Error('ملف النسخة الاحتياطية غير موجود.');
  }
  const stat = fs.statSync(backupPath);
  if (stat.size === 0) {
    throw new Error('حجم ملف النسخة الاحتياطية 0 بايت.');
  }
  const fd = fs.openSync(backupPath, 'r');
  try {
    const buf = Buffer.alloc(16);
    fs.readSync(fd, buf, 0, 16, 0);
    if (buf.toString('utf8', 0, 15) !== 'SQLite format 3') {
      throw new Error('ترويسة ملف النسخة الاحتياطية ليست SQLite صالحة.');
    }
  } finally {
    fs.closeSync(fd);
  }

  const sqliteAddon = sqlite3 || require('sqlite3').verbose();
  return new Promise((resolve, reject) => {
    const testDb = new sqliteAddon.Database(backupPath, sqlite3.OPEN_READONLY, (err1) => {
      if (err1) return reject(new Error(`تعذر فتح النسخة الاحتياطية للتحقق: ${err1.message}`));

      testDb.get('PRAGMA integrity_check', (err2, row) => {
        if (err2 || !row || Object.values(row)[0] !== 'ok') {
          testDb.close();
          return reject(new Error('فشل فحص PRAGMA integrity_check للنسخة الاحتياطية.'));
        }

        testDb.all("SELECT name FROM sqlite_master WHERE type='table'", async (err3, tables) => {
          if (err3) {
            testDb.close();
            return reject(err3);
          }
          const tableNames = (tables || []).map((t) => t.name);
          const missing = CORE_TABLES_FOR_VERIFICATION.filter((t) => !tableNames.includes(t));
          if (missing.length > 0) {
            testDb.close();
            return reject(new Error(`النسخة الاحتياطية تفتقر للجداول الأساسية: ${missing.join(', ')}`));
          }

          try {
            let backupSchemaVersion = 0;
            if (tableNames.includes('schema_migrations')) {
              backupSchemaVersion = await new Promise((resMig) => {
                testDb.get('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations', (mErr, mRow) => {
                  resMig(!mErr && mRow ? Number(mRow.version || 0) : 0);
                });
              });
            }

            const counts = {};
            for (const tbl of [...CORE_TABLES_FOR_VERIFICATION, 'teacher_assignments', 'settings']) {
              if (!tableNames.includes(tbl)) {
                counts[tbl] = 0;
                continue;
              }
              counts[tbl] = await new Promise((resCnt, rejCnt) => {
                testDb.get(`SELECT count(*) as cnt FROM ${tbl}`, (cErr, cRow) => {
                  if (cErr) return rejCnt(new Error(`تعذر قراءة الجدول ${tbl} في النسخة الاحتياطية: ${cErr.message}`));
                  resCnt(Number(cRow?.cnt || 0));
                });
              });
            }

            if (expectedCounts) {
              for (const tbl of CORE_TABLES_FOR_VERIFICATION) {
                if (Number(expectedCounts[tbl] || 0) !== Number(counts[tbl] || 0)) {
                  testDb.close();
                  return reject(
                    new Error(`تعارض عدد السجلات في جدول ${tbl}: النشط ${expectedCounts[tbl]} != النسخة ${counts[tbl]}`)
                  );
                }
              }
            }

            testDb.close();
            resolve({ verified: true, fileSize: stat.size, schemaVersion: backupSchemaVersion, tableCounts: counts });
          } catch (readErr) {
            testDb.close();
            reject(readErr);
          }
        });
      });
    });
  });
}

async function createPreUpdateBackup(options = {}) {
  const fromVersion = String(options.fromVersion || getAppPackageVersion());
  const toVersion = String(options.toVersion || 'unknown');
  const label = String(options.label || 'pre-update').replace(/[^a-zA-Z0-9_-]/g, '');
  const keepPausedForShutdown = Boolean(options.keepPausedForShutdown);

  const locationCheck = verifyDatabaseLocationSafe();
  if (!locationCheck.safe) {
    return { success: false, error: locationCheck.reason };
  }

  const backupDir = getUpdateBackupsDir();
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  }

  const safeFrom = fromVersion.replace(/[^a-zA-Z0-9._-]/g, '_');
  const safeTo = toVersion.replace(/[^a-zA-Z0-9._-]/g, '_');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `${label}-${safeFrom}-to-${safeTo}-${timestamp}.db`;
  const backupPath = path.join(backupDir, fileName);
  const metaPath = `${backupPath}.meta.json`;

  await pauseWritesAndDrain({ rejectIncoming: keepPausedForShutdown });

  try {
    // Flush WAL/SHM pages cleanly before snapshotting
    try {
      await get('PRAGMA wal_checkpoint(TRUNCATE)');
    } catch {
      // Safe no-op if DB is in DELETE/TRUNCATE journal mode
    }

    const expectedCounts = await getActiveTableCounts();
    const schemaVersion = await dbMigrations.getCurrentSchemaVersion(query, get);

    await new Promise((resolve, reject) => {
      db.run('VACUUM INTO ?', [backupPath], (err) => {
        if (err) reject(err);
        else resolve(true);
      });
    });

    const verification = await verifyStandaloneBackupFile(backupPath, expectedCounts);
    const sha256 = computeFileSha256(backupPath);
    const meta = {
      id: `${label}-${timestamp}`,
      label,
      fromVersion,
      toVersion,
      schemaVersion: verification.schemaVersion || schemaVersion,
      createdAt: new Date().toISOString(),
      fileName,
      backupPath,
      fileSize: verification.fileSize,
      sha256,
      tableCounts: verification.tableCounts,
      verified: true,
    };

    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), { encoding: 'utf8', mode: 0o600 });
    return { success: true, backupPath, metaPath, meta };
  } catch (err) {
    if (fs.existsSync(backupPath)) {
      try { fs.unlinkSync(backupPath); } catch {}
    }
    if (fs.existsSync(metaPath)) {
      try { fs.unlinkSync(metaPath); } catch {}
    }
    if (keepPausedForShutdown) {
      resumeWrites();
    }
    return {
      success: false,
      error: `فشل إنشاء أو التحقق من النسخة الاحتياطية السابقة للتحديث: ${err.message}`,
    };
  } finally {
    if (!keepPausedForShutdown) {
      resumeWrites();
    }
  }
}

function listPreUpdateBackups() {
  const backupDir = getUpdateBackupsDir();
  if (!fs.existsSync(backupDir)) return [];

  const entries = fs.readdirSync(backupDir).filter((f) => f.endsWith('.db'));
  const results = [];
  for (const fileName of entries) {
    const fullPath = path.join(backupDir, fileName);
    const metaPath = `${fullPath}.meta.json`;
    let meta = null;
    if (fs.existsSync(metaPath)) {
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      } catch {}
    }
    let stat;
    try {
      stat = fs.statSync(fullPath);
    } catch {
      continue;
    }
    results.push({
      fileName,
      backupPath: fullPath,
      metaPath: fs.existsSync(metaPath) ? metaPath : null,
      createdAt: meta?.createdAt || stat.mtime.toISOString(),
      fromVersion: meta?.fromVersion || 'غير معروف',
      toVersion: meta?.toVersion || 'غير معروف',
      schemaVersion: Number(meta?.schemaVersion || 0),
      fileSize: meta?.fileSize || stat.size,
      sha256: meta?.sha256 || null,
      tableCounts: meta?.tableCounts || null,
      verified: Boolean(meta?.verified),
    });
  }
  return results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

function prunePreUpdateBackups(keepCount = 5) {
  const backups = listPreUpdateBackups();
  if (backups.length <= keepCount) return { kept: backups.length, deleted: 0 };
  const toDelete = backups.slice(keepCount);
  let deleted = 0;
  for (const item of toDelete) {
    try {
      if (fs.existsSync(item.backupPath)) fs.unlinkSync(item.backupPath);
      if (item.metaPath && fs.existsSync(item.metaPath)) fs.unlinkSync(item.metaPath);
      deleted++;
    } catch (err) {
      console.warn('Failed to prune old pre-update backup:', err.message);
    }
  }
  return { kept: backups.length - deleted, deleted };
}

async function restorePreUpdateBackup(backupPath, options = {}) {
  if (!backupPath || typeof backupPath !== 'string' || !fs.existsSync(backupPath)) {
    return { success: false, error: 'ملف النسخة الاحتياطية المطلوب غير موجود.' };
  }

  let verification;
  try {
    verification = await verifyStandaloneBackupFile(backupPath, null);
  } catch (verErr) {
    return { success: false, error: `تعذر التحقق من سلامة النسخة الاحتياطية: ${verErr.message}` };
  }

  const maxSupported =
    options.maxSupportedSchemaVersion !== undefined
      ? options.maxSupportedSchemaVersion
      : dbMigrations.getLatestDefinedSchemaVersion();
  if (!options.force) {
    const compat = dbMigrations.isBackupSchemaCompatible(verification.schemaVersion, maxSupported);
    if (!compat.compatible) {
      return { success: false, error: compat.reason };
    }
  }

  const tempSafetyCopy = `${dbPath}.rollback-safety-${Date.now()}`;
  await pauseWritesAndDrain({ rejectIncoming: true });

  try {
    if (fs.existsSync(dbPath)) {
      fs.copyFileSync(dbPath, tempSafetyCopy);
    }
    await _closeDb();
    cleanupWalShmFiles(dbPath);
    fs.copyFileSync(backupPath, dbPath);
    _reopenDb();

    if (!options.skipInitDb) {
      await initDb();
    }

    const integrityRow = await get('PRAGMA integrity_check');
    if (!integrityRow || Object.values(integrityRow)[0] !== 'ok') {
      throw new Error('فشل فحص السلامة PRAGMA integrity_check بعد استعادة النسخة الاحتياطية.');
    }

    if (fs.existsSync(tempSafetyCopy)) {
      try { fs.unlinkSync(tempSafetyCopy); } catch {}
    }

    return {
      success: true,
      restoredFrom: backupPath,
      schemaVersion: verification.schemaVersion,
      tableCounts: verification.tableCounts,
      message: 'تمت استعادة قاعدة البيانات من النسخة الاحتياطية والتحقق من سلامتها بنجاح.',
    };
  } catch (err) {
    try {
      await _closeDb();
      cleanupWalShmFiles(dbPath);
      if (fs.existsSync(tempSafetyCopy)) {
        fs.copyFileSync(tempSafetyCopy, dbPath);
      }
      _reopenDb();
    } catch (rollbackErr) {
      console.error('Critical rollback failure:', rollbackErr);
    } finally {
      if (fs.existsSync(tempSafetyCopy)) {
        try { fs.unlinkSync(tempSafetyCopy); } catch {}
      }
    }
    return { success: false, error: `فشل استرداد النسخة الاحتياطية: ${err.message}` };
  } finally {
    resumeWrites();
  }
}

// Access Code Rate Limiting State & Helpers
const ACCESS_CODE_MAX_ATTEMPTS = 5;
const ACCESS_CODE_LOCKOUT_MS = 5 * 60 * 1000;

let accessCodeRateLimitState = {
  failedAttempts: 0,
  lockoutUntil: 0,
};

function getAccessCodeRateLimitStatus() {
  const now = Date.now();
  if (accessCodeRateLimitState.lockoutUntil > now) {
    const remainingMs = accessCodeRateLimitState.lockoutUntil - now;
    const remainingSec = Math.ceil(remainingMs / 1000);
    const minutes = Math.floor(remainingSec / 60);
    const seconds = remainingSec % 60;
    const timeStr = minutes > 0 ? `${minutes} دقيقة و ${seconds} ثانية` : `${seconds} ثانية`;
    return {
      allowed: false,
      error: `تم قفل محاولات رمز الدخول مؤقتاً بسبب تكرار المحاولات الخاطئة. يرجى الانتظار (${timeStr}) قبل المحاولة مجدداً.`,
      isLockedOut: true,
      remainingSec
    };
  }

  if (accessCodeRateLimitState.lockoutUntil > 0 && accessCodeRateLimitState.lockoutUntil <= now) {
    accessCodeRateLimitState.failedAttempts = 0;
    accessCodeRateLimitState.lockoutUntil = 0;
  }

  return { allowed: true };
}

function recordAccessCodeAttempt(success) {
  if (success) {
    accessCodeRateLimitState.failedAttempts = 0;
    accessCodeRateLimitState.lockoutUntil = 0;
  } else {
    accessCodeRateLimitState.failedAttempts++;
    if (accessCodeRateLimitState.failedAttempts >= ACCESS_CODE_MAX_ATTEMPTS) {
      accessCodeRateLimitState.lockoutUntil = Date.now() + ACCESS_CODE_LOCKOUT_MS;
    }
  }
}

function _resetAccessCodeRateLimitState() {
  accessCodeRateLimitState = { failedAttempts: 0, lockoutUntil: 0 };
}

// Domain-specific methods for safety
async function insertActivityLogInTransaction(tx, log) {
  if (!log || !log.id || !log.actorUsername || !log.actionType || !log.sectionKey || !log.timestamp) {
    throw new Error('بيانات سجل النشاط غير مكتملة');
  }
  return tx.run(`INSERT OR IGNORE INTO activity_logs (id, actorId, actorUsername, actorRole, actionType, sectionKey, sectionLabel, entityType, entityId, entityName, description, timestamp, changes, metadata) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
    log.id, log.actorId || null, log.actorUsername, log.actorRole || null, log.actionType, log.sectionKey, log.sectionLabel || null, log.entityType || null, log.entityId || null, log.entityName || null, log.description || null, log.timestamp, log.changes ? JSON.stringify(log.changes) : null, log.metadata ? JSON.stringify(log.metadata) : null
  ]);
}

const dbActions = {
  loadAll: async () => {
    const data = {};
    // SECURITY: Never return passwordHash or salt to the renderer
    data.users = await query('SELECT id, username, fullName, role, isActive, mustChangePassword, createdAt, email FROM users');
    data.teacherAssignments = await query('SELECT * FROM teacher_assignments');
    data.academicYears = await query('SELECT * FROM academic_years');
    data.classes = await query('SELECT * FROM classes');
    data.sections = await query('SELECT * FROM sections');
    data.subjects = await query('SELECT * FROM subjects');
    data.students = await query('SELECT * FROM students');
    data.grades = await query('SELECT * FROM grades');
    data.settings = await query('SELECT * FROM settings');
    data.exemptionSettings = await query('SELECT * FROM exemption_settings');
    data.decisionSettings = await query('SELECT * FROM decision_settings');
    data.decisionGrants = await query('SELECT * FROM decision_grants');
    data.certificateTemplates = await query('SELECT * FROM certificate_templates');
    data.promotionLogs = await query('SELECT * FROM promotion_logs');
    // Activity logs are queried lazily via LIMIT/OFFSET pagination to avoid loading all rows into memory
    data.activityLogs = [];
    return data;
  },

  getSetupStatus: async () => {
    const row = await get("SELECT count(*) as count FROM users");
    return { setupRequired: row.count === 0 };
  },

  verifyCredentials: async (username, password) => {
    const user = await get("SELECT * FROM users WHERE LOWER(username) = LOWER(?)", [username.trim()]);
    if (!user) return { success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
    if (!user.isActive) return { success: false, error: 'هذا الحساب معطل حالياً من قبل الإدارة.' };

    const verifyRes = passwordHasher.verifyPassword(password, user.salt, user.passwordHash);
    if (!verifyRes.valid) {
      return { success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
    }

    // Transparently upgrade legacy SHA-256 hash to scrypt upon successful login
    if (verifyRes.needsMigration) {
      try {
        const newSalt = passwordHasher.generateSalt();
        const newHash = passwordHasher.hashPasswordScrypt(password, newSalt);
        await run("UPDATE users SET passwordHash = ?, salt = ? WHERE id = ?", [newHash, newSalt, user.id]);
        user.passwordHash = newHash;
        user.salt = newSalt;
      } catch (migrationErr) {
        console.error('Failed to migrate password hash to scrypt:', migrationErr);
      }
    }

    // Return safe user object
    const { passwordHash, salt, ...safeUser } = user;
    return { success: true, user: { ...safeUser, isActive: !!safeUser.isActive, mustChangePassword: !!safeUser.mustChangePassword } };
  },

  setupFirstAdmin: async (username, password, email) => {
    const cleanUsername = typeof username === 'string' ? username.trim() : '';
    if (!cleanUsername) {
      return { success: false, error: 'يرجى إدخال اسم المستخدم للمدير.' };
    }

    const cleanEmail = typeof email === 'string' ? email.trim() : '';
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!cleanEmail) {
      return { success: false, error: 'البريد الإلكتروني لحساب المدير إلزامي ولا يمكن تركه فارغاً.' };
    }
    if (cleanEmail.length > 254 || !emailRegex.test(cleanEmail)) {
      return { success: false, error: 'يرجى إدخال عنوان بريد إلكتروني صحيح.' };
    }

    if (typeof password !== 'string' || password.length < 6) {
      return { success: false, error: 'يجب أن تكون كلمة المرور 6 خانات على الأقل.' };
    }

    return new Promise((resolve, reject) => {
      db.serialize(() => {
        // Use BEGIN IMMEDIATE to lock the database for writing immediately
        db.run('BEGIN IMMEDIATE', (err) => {
          if (err) return resolve({ success: false, error: 'تعذر بدء عملية الإعداد: قاعدة البيانات مشغولة.' });

          db.get("SELECT count(*) as count FROM users", async (countErr, row) => {
            if (countErr || !row || row.count > 0) {
              db.run('ROLLBACK');
              return resolve({ success: false, error: 'عفواً، لا يمكن إتمام الإعداد الأولي: النظام يحتوي بالفعل على حسابات مستخدمين.' });
            }

            try {
              const id = `usr-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
              const salt = passwordHasher.generateSalt();
              const hash = passwordHasher.hashPasswordScrypt(password, salt);
              const createdAt = new Date().toISOString();
              
              db.run('INSERT INTO users (id, username, passwordHash, salt, role, isActive, mustChangePassword, createdAt, email) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [id, cleanUsername, hash, salt, 'admin', 1, 0, createdAt, cleanEmail],
                (insertErr) => {
                  if (insertErr) {
                    db.run('ROLLBACK');
                    return resolve({ success: false, error: 'فشل حفظ بيانات المدير في قاعدة البيانات.' });
                  }

                  db.run('COMMIT', (commitErr) => {
                    if (commitErr) {
                      db.run('ROLLBACK');
                      return resolve({ success: false, error: 'فشل تأكيد عملية حفظ البيانات.' });
                    }

                    resolve({ 
                      success: true, 
                      user: { id, username: cleanUsername, role: 'admin', email: cleanEmail, isActive: true, mustChangePassword: false, createdAt } 
                    });
                  });
                }
              );
            } catch (ex) {
              db.run('ROLLBACK');
              resolve({ success: false, error: 'حدث خطأ غير متوقع أثناء المعالجة التشفيرية.' });
            }
          });
        });
      });
    });
  },

  updateUserLastLogin: (id) => run('UPDATE users SET lastLogin = ? WHERE id = ?', [new Date().toISOString(), id]),

  getTeacherGradeEntryPermission: async (teacherId) => {
    const teacher = await get("SELECT gradeEntryEnabled FROM users WHERE id = ? AND role = 'teacher'", [teacherId]);
    if (!teacher) throw new Error('حساب المدرس غير موجود.');
    return teacher.gradeEntryEnabled === null || teacher.gradeEntryEnabled === undefined ? true : Boolean(teacher.gradeEntryEnabled);
  },

  setTeacherGradeEntryPermission: async (teacherId, enabled) => {
    if (typeof teacherId !== 'string' || !teacherId.trim() || typeof enabled !== 'boolean') throw new Error('بيانات صلاحية إدخال الدرجات غير صحيحة.');
    const result = await run("UPDATE users SET gradeEntryEnabled = ? WHERE id = ? AND role = 'teacher'", [enabled ? 1 : 0, teacherId.trim()]);
    if (!result.changes) throw new Error('حساب المدرس غير موجود.');
    return { success: true, teacherId: teacherId.trim(), gradeEntryEnabled: enabled };
  },

  updateUser: (id, updates) => {
    const fields = [];
    const values = [];
    for (const [key, val] of Object.entries(updates)) {
      if (['passwordHash', 'salt'].includes(key)) continue; // Don't allow updating these via general update
      fields.push(`${key} = ?`);
      values.push(typeof val === 'boolean' ? (val ? 1 : 0) : val);
    }
    if (fields.length === 0) return Promise.resolve({ changes: 0 });
    values.push(id);
    return run(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);
  },

  updateUserPassword: async (id, newPassword) => {
    const salt = passwordHasher.generateSalt();
    const hash = passwordHasher.hashPasswordScrypt(newPassword, salt);
    return run('UPDATE users SET passwordHash = ?, salt = ?, mustChangePassword = 0 WHERE id = ?', [hash, salt, id]);
  },

  checkUserDeletion: async (id) => {
    if (typeof id !== 'string' || !id.trim()) {
      return {
        allowed: false,
        reason: 'معرف الحساب غير صالح.',
        suggestDisable: false,
        alreadyDisabled: false,
        counts: { assignments: 0, grades: 0, activityLogs: 0 },
      };
    }
    const cleanId = id.trim();
    const user = await get(
      'SELECT id, username, fullName, role, isActive FROM users WHERE id = ?',
      [cleanId]
    );
    if (!user) {
      return {
        allowed: false,
        reason: 'الحساب المطلوب غير موجود.',
        suggestDisable: false,
        alreadyDisabled: false,
        counts: { assignments: 0, grades: 0, activityLogs: 0 },
      };
    }
    if (user.role === 'admin' && user.isActive === 1) {
      const activeAdmins = await get(
        "SELECT count(*) as cnt FROM users WHERE role = 'admin' AND isActive = 1 AND id != ?",
        [cleanId]
      );
      if (!activeAdmins || activeAdmins.cnt === 0) {
        return {
          allowed: false,
          reason: 'لا يمكن حذف مدير النظام الوحيد النشط في التطبيق.',
          suggestDisable: false,
          alreadyDisabled: false,
          counts: { assignments: 0, grades: 0, activityLogs: 0 },
        };
      }
    }

    const assignmentsRow = await get(
      'SELECT count(*) as cnt FROM teacher_assignments WHERE teacherId = ?',
      [cleanId]
    );
    const gradesRow = await get(
      `SELECT count(*) as cnt
       FROM grades g
       INNER JOIN teacher_assignments ta
         ON g.academicYearId = ta.academicYearId
        AND g.classId = ta.classId
        AND COALESCE(g.sectionId, '') = COALESCE(ta.sectionId, '')
        AND g.subjectId = ta.subjectId
       WHERE ta.teacherId = ?`,
      [cleanId]
    );
    const logsRow = await get(
      'SELECT count(*) as cnt FROM activity_logs WHERE actorId = ?',
      [cleanId]
    );

    const assignments = Number(assignmentsRow?.cnt || 0);
    const grades = Number(gradesRow?.cnt || 0);
    const activityLogs = Number(logsRow?.cnt || 0);

    if (assignments > 0 || activityLogs > 0) {
      const linkedParts = [];
      if (assignments > 0) linkedParts.push(`${assignments} تكليف دراسي`);
      if (grades > 0) linkedParts.push(`${grades} سجل درجات مرتبط`);
      if (activityLogs > 0) linkedParts.push(`${activityLogs} سجل نشاط تاريخي`);
      const displayName = user.fullName || user.username;
      return {
        allowed: false,
        reason: `لا يمكن حذف حساب "${displayName}" لارتباطه بـ (${linkedParts.join(' و ')})، حيث قد يؤدي الحذف إلى فقدان بيانات أو تكليفات مرتبطة. يُقترح تعطيل الحساب بدلاً من حذفه للحفاظ على السجلات التاريخية.`,
        suggestDisable: user.isActive === 1,
        alreadyDisabled: user.isActive !== 1,
        counts: { assignments, grades, activityLogs },
      };
    }

    return {
      allowed: true,
      reason: null,
      suggestDisable: false,
      alreadyDisabled: user.isActive !== 1,
      counts: { assignments: 0, grades: 0, activityLogs: 0 },
    };
  },

  deleteEntity: async (table, id) => {
    const allowedTables = ['academic_years', 'classes', 'sections', 'subjects', 'students', 'grades', 'users', 'decision_grants', 'promotion_logs'];
    if (!allowedTables.includes(table)) throw new Error('Unauthorized table deletion');

    if (table === 'users') {
      const check = await dbActions.checkUserDeletion(id);
      if (!check.allowed) {
        throw new Error(check.reason || 'لا يمكن حذف هذا الحساب.');
      }
      const res = await run("DELETE FROM users WHERE id = ?", [id.trim()]);
      sessionManager.clearSessionsByUserId(id.trim());
      return res;
    }

    if (table === 'academic_years') {
      const year = await get("SELECT isCurrent FROM academic_years WHERE id = ?", [id]);
      if (year && year.isCurrent === 1) {
        throw new Error('لا يمكن حذف العام الدراسي الحالي.');
      }
      const studentsCount = await get("SELECT count(*) as cnt FROM students WHERE academicYearId = ?", [id]);
      if (studentsCount && studentsCount.cnt > 0) {
        throw new Error('لا يمكن حذف العام الدراسي لأنه يحتوي على طلاب مسجلين.');
      }
    }

    if (table === 'classes') {
      const studentsCount = await get("SELECT count(*) as cnt FROM students WHERE classId = ?", [id]);
      if (studentsCount && studentsCount.cnt > 0) {
        throw new Error('لا يمكن حذف الصف لأنه مرتبط بسجلات طلاب.');
      }
    }

    if (table === 'sections') {
      const studentsCount = await get("SELECT count(*) as cnt FROM students WHERE sectionId = ?", [id]);
      if (studentsCount && studentsCount.cnt > 0) {
        throw new Error('لا يمكن حذف الشعبة لأنها مرتبطة بسجلات طلاب.');
      }
    }

    if (table === 'subjects') {
      const gradesCount = await get("SELECT count(*) as cnt FROM grades WHERE subjectId = ?", [id]);
      if (gradesCount && gradesCount.cnt > 0) {
        throw new Error('لا يمكن حذف المادة لأنها مرتبطة بدرجات مسجلة للطلاب.');
      }
    }

    return run(`DELETE FROM ${table} WHERE id = ?`, [id]);
  },

  saveSettings: (key, value) => run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, JSON.stringify(value)]),
  
  upsertUser: async (u) => {
    if (!u || !u.id) throw new Error('معرف المستخدم مطلوب');
    if (!u.username || typeof u.username !== 'string' || !u.username.trim()) throw new Error('اسم المستخدم مطلوب');
    const duplicateUsername = await get(
      "SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?",
      [u.username.trim(), u.id]
    );
    if (duplicateUsername) throw new Error('اسم المستخدم مستخدم مسبقاً.');
    if (u.role === 'teacher' && (!u.fullName || !String(u.fullName).trim())) {
      throw new Error('اسم المدرس الكامل مطلوب.');
    }
    const existing = await get("SELECT passwordHash, salt, role, isActive, createdAt FROM users WHERE id = ?", [u.id]);

    // Protect last active admin from being disabled or demoted
    if (existing && existing.role === 'admin' && existing.isActive === 1) {
      const isDisabling = (u.isActive === false || u.isActive === 0);
      const isChangingRole = (u.role && u.role !== 'admin');
      if (isDisabling || isChangingRole) {
        const activeAdmins = await get("SELECT count(*) as cnt FROM users WHERE role = 'admin' AND isActive = 1 AND id != ?", [u.id]);
        if (!activeAdmins || activeAdmins.cnt === 0) {
          throw new Error('لا يمكن تعطيل أو تغيير دور مدير النظام الوحيد النشط.');
        }
      }
    }

    const passwordHash = (u.passwordHash !== undefined && u.passwordHash !== null && u.passwordHash !== '') 
      ? u.passwordHash 
      : (existing ? existing.passwordHash : null);
    const salt = (u.salt !== undefined && u.salt !== null && u.salt !== '') 
      ? u.salt 
      : (existing ? existing.salt : null);
    const createdAt = u.createdAt || (existing ? existing.createdAt : new Date().toISOString());

    const res = await run(
      `INSERT INTO users (id, username, passwordHash, salt, role, isActive, mustChangePassword, createdAt, email, fullName)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         username = excluded.username,
         passwordHash = COALESCE(excluded.passwordHash, users.passwordHash),
         salt = COALESCE(excluded.salt, users.salt),
         role = excluded.role,
         isActive = excluded.isActive,
         mustChangePassword = excluded.mustChangePassword,
         createdAt = COALESCE(users.createdAt, excluded.createdAt),
         email = excluded.email,
         fullName = excluded.fullName`,
      [u.id, u.username.trim(), passwordHash, salt, u.role, u.isActive ? 1 : 0, u.mustChangePassword ? 1 : 0, createdAt, u.email || null, u.fullName || null]
    );

    // If user was disabled or role changed, clear active sessions
    if (u.isActive === 0 || u.isActive === false || (existing && existing.role !== u.role)) {
      sessionManager.clearSessionsByUserId(u.id);
    }

    return res;
  },
  setAccessCode: async (code, newAdminPassword) => {
    if (!code || typeof code !== 'string') {
      return { success: false, error: 'رمز الدخول مطلوب' };
    }
    const cleanCode = code.trim();
    if (cleanCode.length < 4 || cleanCode.length > 8) {
      return { success: false, error: 'يجب أن يتكون رمز الدخول من 4 إلى 8 أرقام/أحرف' };
    }

    const salt = passwordHasher.generateSalt();
    const hash = passwordHasher.hashPasswordScrypt(cleanCode, salt);

    await run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [
      'security_access_code',
      JSON.stringify({
        isConfigured: true,
        hash,
        salt,
        createdAt: new Date().toISOString()
      })
    ]);

    if (newAdminPassword && newAdminPassword.length >= 6) {
      const adminUser = await get("SELECT id FROM users WHERE username = 'admin'");
      if (adminUser) {
        await dbActions.updateUserPassword(adminUser.id, newAdminPassword);
        sessionManager.clearSessionsByUserId(adminUser.id);
      }
    }

    return { success: true };
  },

  verifyAccessCode: async (inputCode) => {
    const rateCheck = getAccessCodeRateLimitStatus();
    if (!rateCheck.allowed) {
      return { success: false, error: rateCheck.error, isLockedOut: true, remainingAttempts: 0 };
    }

    if (!inputCode || typeof inputCode !== 'string') {
      recordAccessCodeAttempt(false);
      const postStatus = getAccessCodeRateLimitStatus();
      if (!postStatus.allowed) return { success: false, error: postStatus.error, isLockedOut: true, remainingAttempts: 0 };
      const rem = Math.max(0, ACCESS_CODE_MAX_ATTEMPTS - accessCodeRateLimitState.failedAttempts);
      return { success: false, error: `رمز الدخول غير صالح. المحاولات المتبقية: ${rem}`, remainingAttempts: rem };
    }

    const clean = inputCode.trim();
    const row = await get("SELECT value FROM settings WHERE key = 'security_access_code'");
    if (!row || !row.value) {
      recordAccessCodeAttempt(false);
      const postStatus = getAccessCodeRateLimitStatus();
      if (!postStatus.allowed) return { success: false, error: postStatus.error, isLockedOut: true, remainingAttempts: 0 };
      const rem = Math.max(0, ACCESS_CODE_MAX_ATTEMPTS - accessCodeRateLimitState.failedAttempts);
      return { success: false, error: 'رمز الدخول غير مهيأ بعد.', remainingAttempts: rem };
    }

    try {
      const sec = JSON.parse(row.value);
      if (!sec || !sec.isConfigured || !sec.hash || !sec.salt) {
        recordAccessCodeAttempt(false);
        const postStatus = getAccessCodeRateLimitStatus();
        if (!postStatus.allowed) return { success: false, error: postStatus.error, isLockedOut: true, remainingAttempts: 0 };
        const rem = Math.max(0, ACCESS_CODE_MAX_ATTEMPTS - accessCodeRateLimitState.failedAttempts);
        return { success: false, error: 'رمز الدخول غير مهيأ بعد.', remainingAttempts: rem };
      }

      const verifyRes = passwordHasher.verifyPassword(clean, sec.salt, sec.hash);
      if (verifyRes.valid) {
        recordAccessCodeAttempt(true);
        return { success: true, remainingAttempts: ACCESS_CODE_MAX_ATTEMPTS };
      } else {
        recordAccessCodeAttempt(false);
        const postStatus = getAccessCodeRateLimitStatus();
        if (!postStatus.allowed) {
          return { success: false, error: postStatus.error, isLockedOut: true, remainingAttempts: 0 };
        }
        const rem = Math.max(0, ACCESS_CODE_MAX_ATTEMPTS - accessCodeRateLimitState.failedAttempts);
        return { success: false, error: `رمز الدخول غير صحيح. المحاولات المتبقية: ${rem}`, remainingAttempts: rem };
      }
    } catch (e) {
      recordAccessCodeAttempt(false);
      return { success: false, error: 'حدث خطأ أثناء معالجة رمز الدخول.' };
    }
  },

  isAccessCodeConfigured: async () => {
    const row = await get("SELECT value FROM settings WHERE key = 'security_access_code'");
    if (!row || !row.value) return { isConfigured: false };
    try {
      const sec = JSON.parse(row.value);
      return { isConfigured: !!(sec && sec.isConfigured) };
    } catch (e) {
      return { isConfigured: false };
    }
  },

  createTeacherAccount: async ({ username, fullName, password }) => {
    const cleanUsername = typeof username === 'string' ? username.trim() : '';
    const cleanName = typeof fullName === 'string' ? fullName.trim() : '';
    if (!cleanUsername || !cleanName || typeof password !== 'string' || password.length < 6) {
      throw new Error('بيانات حساب المدرس غير مكتملة أو كلمة المرور قصيرة.');
    }
    const id = `teacher-${crypto.randomUUID()}`;
    const salt = passwordHasher.generateSalt();
    const passwordHash = passwordHasher.hashPasswordScrypt(password, salt);
    await dbActions.upsertUser({
      id,
      username: cleanUsername,
      fullName: cleanName,
      passwordHash,
      salt,
      role: 'teacher',
      isActive: true,
      mustChangePassword: false,
      createdAt: new Date().toISOString(),
    });
    return { success: true, id };
  },

  getTeacherAssignments: async (teacherId) => {
    if (teacherId === undefined || teacherId === null) {
      return query(
        'SELECT * FROM teacher_assignments ORDER BY academicYearId, teacherId, classId, sectionId, subjectId'
      );
    }
    if (typeof teacherId !== 'string' || !teacherId.trim()) {
      throw new Error('معرف المدرس غير صالح.');
    }
    return query(
      'SELECT * FROM teacher_assignments WHERE teacherId = ? ORDER BY academicYearId, classId, sectionId, subjectId',
      [teacherId.trim()]
    );
  },

  // A teacher receives only their own assignment metadata; student and grade records are never included.
  getTeacherWorkspace: async (teacherId) => {
    const teacher = await get(
      "SELECT id, username, fullName, role, isActive, mustChangePassword, gradeEntryEnabled FROM users WHERE id = ?",
      [teacherId]
    );
    if (!teacher || teacher.role !== 'teacher' || !teacher.isActive) {
      throw new Error('حساب المدرس غير متاح. يرجى التواصل مع الإدارة.');
    }
    const assignments = await query(
      `SELECT
         ta.id, ta.teacherId, ta.classId, ta.sectionId, ta.subjectId, ta.academicYearId, ta.createdAt,
         ay.name AS academicYearName,
         c.name AS className,
         COALESCE(s.name, 'بدون شعبة') AS sectionName,
         sub.name AS subjectName,
         sub.maxScore,
         sub.passScore
       FROM teacher_assignments ta
       INNER JOIN academic_years ay ON ay.id = ta.academicYearId
       INNER JOIN classes c ON c.id = ta.classId
       LEFT JOIN sections s ON s.id = ta.sectionId
       INNER JOIN subjects sub ON sub.id = ta.subjectId AND sub.classId = ta.classId
       WHERE ta.teacherId = ?
       ORDER BY ay.isCurrent DESC, ay.name DESC, c."order" ASC, c.name ASC, s.name ASC, sub."order" ASC`,
      [teacherId]
    );
    return {
      teacher: {
        id: teacher.id,
        username: teacher.username,
        fullName: teacher.fullName || '',
        mustChangePassword: !!teacher.mustChangePassword,
        gradeEntryEnabled: teacher.gradeEntryEnabled === null || teacher.gradeEntryEnabled === undefined ? true : Boolean(teacher.gradeEntryEnabled),
      },
      assignments,
    };
  },

  getTeacherGradeEntryControl: async (academicYearId = null) => {
    const row = await get("SELECT value FROM settings WHERE key = ?", ['teacher_grade_entry_control']);
    let controls = {};
    if (row && typeof row.value === 'string') {
      try {
        const parsed = JSON.parse(row.value);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) controls = parsed;
      } catch {
        controls = {};
      }
    }
    return academicYearId ? (controls[academicYearId] || { activeField: null, updatedAt: null }) : controls;
  },

  saveTeacherGradeEntryControl: async (academicYearId, activeField, updatedBy) => {
    const allowedFields = ['term1Score', 'midtermScore', 'term2Score', 'finalExamScore', 'secondRoundScore'];
    if (typeof academicYearId !== 'string' || !academicYearId.trim()) {
      throw new Error('يرجى تحديد العام الدراسي.');
    }
    if (activeField !== null && !allowedFields.includes(activeField)) {
      throw new Error('نوع الدرجة المحدد غير مسموح.');
    }
    const year = await get('SELECT id FROM academic_years WHERE id = ?', [academicYearId]);
    if (!year) throw new Error('العام الدراسي المحدد غير موجود.');

    const current = await dbActions.getTeacherGradeEntryControl();
    current[academicYearId] = {
      activeField,
      updatedAt: new Date().toISOString(),
      updatedBy: typeof updatedBy === 'string' ? updatedBy : null,
    };
    await dbActions.saveSettings('teacher_grade_entry_control', current);
    return current[academicYearId];
  },

  closeAllTeacherGradeEntryPeriods: async (updatedBy = 'app-shutdown') => {
    const current = await dbActions.getTeacherGradeEntryControl();
    const yearRows = await query('SELECT id FROM academic_years');
    const yearIds = new Set([
      ...Object.keys(current || {}),
      ...(yearRows || []).map((row) => row && row.id).filter(Boolean),
    ]);
    const now = new Date().toISOString();
    const next = {};
    for (const yearId of yearIds) {
      next[yearId] = {
        activeField: null,
        updatedAt: now,
        updatedBy: typeof updatedBy === 'string' && updatedBy ? updatedBy : 'app-shutdown',
      };
    }
    await run(
      'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
      ['teacher_grade_entry_control', JSON.stringify(next)],
      { internalBypass: true }
    );
    return next;
  },

  getTeacherClassRoster: async (teacherId, assignmentId) => {
    const activeTeacher = await get("SELECT id FROM users WHERE id = ? AND role = 'teacher' AND isActive = 1", [teacherId]);
    if (!activeTeacher) throw new Error('حساب المدرس غير متاح. يرجى التواصل مع الإدارة.');
    const assignment = await get(
      `SELECT ta.id, ta.teacherId, ta.academicYearId, ta.classId, ta.sectionId, ta.subjectId,
              ay.name AS academicYearName, c.name AS className, c.classType,
              COALESCE(s.name, 'بدون شعبة') AS sectionName,
              sub.name AS subjectName, sub.maxScore, sub.passScore
       FROM teacher_assignments ta
       INNER JOIN academic_years ay ON ay.id = ta.academicYearId
       INNER JOIN classes c ON c.id = ta.classId
       LEFT JOIN sections s ON s.id = ta.sectionId
       INNER JOIN subjects sub ON sub.id = ta.subjectId AND sub.classId = ta.classId
       WHERE ta.id = ? AND ta.teacherId = ?`,
      [assignmentId, teacherId]
    );
    if (!assignment) throw new Error('هذا التكليف غير موجود ضمن صلاحيات حسابك.');

    const students = await query(
      `SELECT s.id, s.name, s.seatNumber, s.sectionId,
              g.term1Score, g.midtermScore, g.term2Score, g.termYearlyScore,
              g.finalExamScore, g.finalScore, g.secondRoundScore, g.secondRoundFinalScore,
              g.lastUpdated
       FROM students s
       LEFT JOIN grades g
         ON g.studentId = s.id
        AND g.academicYearId = s.academicYearId
        AND g.classId = s.classId
        AND COALESCE(g.sectionId, '') = COALESCE(s.sectionId, '')
        AND g.subjectId = ?
       WHERE s.academicYearId = ?
         AND s.classId = ?
         AND COALESCE(s.sectionId, '') = ?`,
      [assignment.subjectId, assignment.academicYearId, assignment.classId, assignment.sectionId || '']
    );
    const orderRow = await get("SELECT value FROM settings WHERE key = ?", ['admin_card_sequence_order']);
    const savedRankMap = new Map();
    if (orderRow?.value) {
      try {
        const parsedOrders = JSON.parse(orderRow.value);
        const yearOrder = parsedOrders?.[assignment.academicYearId];
        const secKey = `${assignment.classId}__${assignment.sectionId || ''}`;
        const savedIds = yearOrder?.studentOrdersBySection?.[secKey];
        if (Array.isArray(savedIds)) {
          savedIds.forEach((rawId, idx) => {
            if (typeof rawId === 'string' && rawId && !savedRankMap.has(rawId)) {
              savedRankMap.set(rawId, idx);
            }
          });
        }
      } catch (e) {
        console.warn('Failed parsing admin_card_sequence_order for teacher roster', e);
      }
    }
    const normalizeArabicForSort = (name) =>
      name ? String(name).trim().replace(/[\u064B-\u065F\u0670]/g, '').replace(/\s+/g, ' ') : '';
    // Keep the teacher roster in the exact same order as the Admin Grade Card reference
    // (saved custom drag-and-drop order first, then Arabic alphabetical fallback, ignoring seatNumber).
    students.sort((a, b) => {
      const rankA = savedRankMap.get(a.id);
      const rankB = savedRankMap.get(b.id);
      if (rankA !== undefined && rankB !== undefined) {
        if (rankA !== rankB) return rankA - rankB;
      } else if (rankA !== undefined) {
        return -1;
      } else if (rankB !== undefined) {
        return 1;
      }
      const nameComp = normalizeArabicForSort(a.name).localeCompare(normalizeArabicForSort(b.name), 'ar');
      if (nameComp !== 0) return nameComp;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
    const storedControl = await dbActions.getTeacherGradeEntryControl(assignment.academicYearId);
    const gradeEntryControl = { activeField: storedControl.activeField || null, updatedAt: storedControl.updatedAt || null };
    return { assignment, students, gradeEntryControl };
  },

  saveTeacherGrade: async (teacherId, assignmentId, studentId, field, value) => {
    const activeTeacher = await get("SELECT id, gradeEntryEnabled FROM users WHERE id = ? AND role = 'teacher' AND isActive = 1", [teacherId]);
    if (!activeTeacher) throw new Error('حساب المدرس غير متاح. يرجى التواصل مع الإدارة.');
    if (activeTeacher.gradeEntryEnabled === 0) throw new Error('تم إيقاف صلاحية إدخال الدرجات لهذا الحساب من قبل الإدارة.');
    const allowedFields = ['term1Score', 'midtermScore', 'term2Score', 'finalExamScore', 'secondRoundScore'];
    const fieldLabels = {
      term1Score: 'درجة الفصل الأول',
      midtermScore: 'درجة نصف السنة',
      term2Score: 'درجة الفصل الثاني',
      finalExamScore: 'درجة الامتحان النهائي',
      secondRoundScore: 'درجة الدور الثاني',
    };
    if (!allowedFields.includes(field)) throw new Error('حقل الدرجة المطلوب غير مسموح بتعديله.');
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value))) {
      throw new Error('الدرجة المدخلة غير صالحة.');
    }

    const assignment = await get(
      `SELECT ta.academicYearId, ta.classId, ta.sectionId, ta.subjectId,
              c.classType, sub.maxScore
       FROM teacher_assignments ta
       INNER JOIN classes c ON c.id = ta.classId
       INNER JOIN subjects sub ON sub.id = ta.subjectId AND sub.classId = ta.classId
       WHERE ta.id = ? AND ta.teacherId = ?`,
      [assignmentId, teacherId]
    );
    if (!assignment) throw new Error('هذا التكليف غير موجود ضمن صلاحيات حسابك.');

    const control = await dbActions.getTeacherGradeEntryControl(assignment.academicYearId);
    if (!control || !control.activeField) {
      throw new Error('الإدخال مغلق حالياً. يرجى مراجعة الإدارة لفتح فترة إدخال الدرجات.');
    }
    if (control.activeField !== field) {
      throw new Error('الإدخال مغلق لهذا النوع من الدرجات. راجع المدير.');
    }

    const student = await get(
      `SELECT id FROM students
       WHERE id = ? AND academicYearId = ? AND classId = ? AND COALESCE(sectionId, '') = ?`,
      [studentId, assignment.academicYearId, assignment.classId, assignment.sectionId || '']
    );
    if (!student) throw new Error('الطالب لا ينتمي إلى الشعبة المحددة.');

    const maxScore = Number(assignment.maxScore) > 0 ? Number(assignment.maxScore) : 100;
    if (value !== null && (value < 0 || value > maxScore)) {
      throw new Error(`الدرجة يجب أن تكون بين 0 و ${maxScore}.`);
    }

    const id = `${assignment.academicYearId}_${assignment.classId}_${assignment.sectionId || ''}_${assignment.subjectId}_${studentId}`;
    const existing = await get('SELECT * FROM grades WHERE id = ?', [id]);
    const record = existing ? { ...existing } : {
      id,
      academicYearId: assignment.academicYearId,
      classId: assignment.classId,
      sectionId: assignment.sectionId || '',
      subjectId: assignment.subjectId,
      studentId,
      term1Score: null,
      midtermScore: null,
      term2Score: null,
      termYearlyScore: null,
      finalExamScore: null,
      finalScore: null,
      secondRoundScore: null,
      secondRoundFinalScore: null,
      secondRoundDate: null,
      isIndividualExempt: 0,
      auditHistory: '[]',
    };

    let auditHistory = [];
    try {
      auditHistory = Array.isArray(record.auditHistory)
        ? record.auditHistory
        : JSON.parse(record.auditHistory || '[]');
    } catch {
      auditHistory = [];
    }
    const oldValue = record[field] === undefined ? null : record[field];
    if (oldValue === value) return { ...record, auditHistory };

    record[field] = value;
    record.lastUpdated = new Date().toISOString();
    auditHistory.push({
      field,
      fieldArabic: fieldLabels[field],
      oldValue,
      newValue: value,
      timestamp: record.lastUpdated,
    });
    record.auditHistory = auditHistory;

    let roundingRule = 'standard';
    const settingsRow = await get("SELECT value FROM settings WHERE key = 'app_settings'");
    if (settingsRow && settingsRow.value) {
      try {
        const appSettings = JSON.parse(settingsRow.value);
        if (appSettings && appSettings.roundingRule) roundingRule = appSettings.roundingRule;
      } catch {
        roundingRule = 'standard';
      }
    }
    const round = (number) => {
      switch (roundingRule) {
        case 'ceil': return Math.ceil(number);
        case 'floor': return Math.floor(number);
        case 'one_decimal': return Math.round(number * 10) / 10;
        case 'two_decimals': return Math.round(number * 100) / 100;
        default: return Math.round(number);
      }
    };

    const term1 = record.term1Score;
    const midterm = record.midtermScore;
    const term2 = record.term2Score;
    const yearly = term1 === null || midterm === null || term2 === null
      ? null
      : round((term1 + midterm + term2) / 3);
    record.termYearlyScore = yearly;

    const finalExam = record.finalExamScore;
    record.finalScore = finalExam === null || finalExam === undefined
      ? null
      : (assignment.classType === 'final'
        ? round(finalExam)
        : (yearly === null ? null : round((yearly + finalExam) / 2)));

    const secondRound = record.secondRoundScore;
    record.secondRoundFinalScore = yearly === null || secondRound === null || secondRound === undefined
      ? null
      : round((yearly + secondRound) / 2);

    await run(
      `INSERT OR REPLACE INTO grades
       (id, academicYearId, classId, sectionId, subjectId, studentId,
        term1Score, midtermScore, term2Score, termYearlyScore, finalExamScore,
        finalScore, secondRoundScore, secondRoundFinalScore, secondRoundDate,
        lastUpdated, auditHistory, isIndividualExempt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id, record.academicYearId, record.classId, record.sectionId, record.subjectId, record.studentId,
        record.term1Score, record.midtermScore, record.term2Score, record.termYearlyScore,
        record.finalExamScore, record.finalScore, record.secondRoundScore, record.secondRoundFinalScore,
        record.secondRoundDate || null, record.lastUpdated, JSON.stringify(auditHistory),
        record.isIndividualExempt ? 1 : 0,
      ]
    );
    return { ...record, auditHistory };
  },

  updateTeacherProfile: async (teacherId, updates = {}) => {
    const teacher = await get(
      "SELECT id, username, fullName, role, isActive, passwordHash, salt FROM users WHERE id = ?",
      [teacherId]
    );
    if (!teacher || teacher.role !== 'teacher' || !teacher.isActive) {
      throw new Error('حساب المدرس غير متاح.');
    }
    const username = typeof updates.username === 'string' ? updates.username.trim() : teacher.username;
    const fullName = typeof updates.fullName === 'string' ? updates.fullName.trim() : (teacher.fullName || '');
    if (!username || username.length < 3) throw new Error('اسم المستخدم يجب ألا يقل عن 3 أحرف.');
    if (!fullName) throw new Error('يرجى إدخال الاسم الكامل.');
    const duplicate = await get(
      "SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?",
      [username, teacherId]
    );
    if (duplicate) throw new Error('اسم المستخدم مستخدم مسبقاً.');

    if (updates.newPassword) {
      if (typeof updates.newPassword !== 'string' || updates.newPassword.length < 6) {
        throw new Error('كلمة المرور الجديدة يجب ألا تقل عن 6 أحرف.');
      }
      if (typeof updates.currentPassword !== 'string' || !updates.currentPassword) {
        throw new Error('يرجى إدخال كلمة المرور الحالية لتأكيد التغيير.');
      }
      const verification = passwordHasher.verifyPassword(
        updates.currentPassword,
        teacher.salt || '',
        teacher.passwordHash || ''
      );
      if (!verification.valid) throw new Error('كلمة المرور الحالية غير صحيحة.');
      await dbActions.updateUserPassword(teacherId, updates.newPassword);
    }

    await run('UPDATE users SET username = ?, fullName = ? WHERE id = ?', [username, fullName, teacherId]);
    return {
      success: true,
      user: { id: teacherId, username, fullName, role: 'teacher' },
    };
  },

  saveTeacherAssignments: async (teacherId, assignments) => {
    if (!teacherId || !Array.isArray(assignments) || assignments.length > 2000) throw new Error('بيانات التكليفات غير صحيحة');
    const user = await get('SELECT role FROM users WHERE id = ?', [teacherId]);
    if (!user || user.role !== 'teacher') throw new Error('الحساب المحدد ليس حساب مدرس');
    const seen = new Set();
    const seenIds = new Set();
    for (const a of assignments) {
      if (!a || a.teacherId !== teacherId || !a.id || !a.classId || !a.subjectId || !a.academicYearId) {
        throw new Error('بيانات التكليف ناقصة أو غير صحيحة');
      }
      if (seenIds.has(a.id)) throw new Error('معرف تكليف مكرر');
      seenIds.add(a.id);
      const sectionId = a.sectionId || '';
      const key = [a.classId, sectionId, a.subjectId, a.academicYearId].join('|');
      if (seen.has(key)) throw new Error('يوجد تكليف مكرر للمدرس نفسه في الصف والشعبة والمادة والعام الدراسي');
      seen.add(key);

      const academicYear = await get('SELECT id FROM academic_years WHERE id = ?', [a.academicYearId]);
      if (!academicYear) throw new Error('العام الدراسي المحدد غير موجود');
      const schoolClass = await get('SELECT id, academicYearId FROM classes WHERE id = ?', [a.classId]);
      if (!schoolClass) throw new Error('الصف الدراسي المحدد غير موجود');
      if (schoolClass.academicYearId && schoolClass.academicYearId !== a.academicYearId) {
        throw new Error('العام الدراسي لا يطابق العام المرتبط بالصف');
      }
      const subject = await get('SELECT id, classId FROM subjects WHERE id = ?', [a.subjectId]);
      if (!subject || subject.classId !== a.classId) throw new Error('المادة لا تتبع الصف المحدد');
      const classSections = await query('SELECT id FROM sections WHERE classId = ?', [a.classId]);
      if (sectionId) {
        if (!classSections.some(section => section.id === sectionId)) throw new Error('الشعبة لا تتبع الصف المحدد');
      } else if (classSections.length > 0) {
        throw new Error('يجب تحديد شعبة محددة؛ لا يتم حفظ تكليف عام يشمل الشعب تلقائياً');
      }
    }
    await run('BEGIN IMMEDIATE');
    try {
      await run('DELETE FROM teacher_assignments WHERE teacherId = ?', [teacherId]);
      for (const a of assignments) {
        await run(
          'INSERT INTO teacher_assignments (id, teacherId, classId, sectionId, subjectId, academicYearId, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [a.id, teacherId, a.classId, a.sectionId || '', a.subjectId, a.academicYearId, a.createdAt || new Date().toISOString()]
        );
      }
      await run('COMMIT');
      return { success: true, count: assignments.length };
    } catch (error) {
      await run('ROLLBACK');
      throw error;
    }
  },

  executeStudentsBatch: async (students, activityLog) => {
    if (!Array.isArray(students) || students.length < 1 || students.length > 5000) {
      throw new Error('قائمة الطلاب غير صالحة أو تتجاوز الحد المسموح.');
    }
    for (const student of students) {
      if (!student || typeof student.id !== 'string' || !student.id.trim() || typeof student.name !== 'string' || !student.name.trim()) {
        throw new Error('بيانات أحد الطلاب غير مكتملة.');
      }
    }
    return dbActions.withTransaction(async (tx) => {
      const sql = `INSERT OR REPLACE INTO students (id, name, registrationNumber, fatherPhone, birthDate, seatNumber, academicYearId, classId, sectionId, gender, notes, status, isGeneralExempt, individualExemptions) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
      for (const s of students) {
        await tx.run(sql, [s.id, s.name.trim(), s.registrationNumber ?? null, s.fatherPhone ?? null, s.birthDate ?? null, s.seatNumber ?? null, s.academicYearId || '', s.classId || '', s.sectionId || '', s.gender || 'male', s.notes ?? null, s.status || 'regular', s.isGeneralExempt ? 1 : 0, JSON.stringify(s.individualExemptions || [])]);
      }
      if (activityLog) await insertActivityLogInTransaction(tx, activityLog);
      return { success: true, count: students.length };
    });
  },

  executeStudentImportBatch: async (newStudents = [], updatedStudents = [], activityLog) => {
    if (!Array.isArray(newStudents) || !Array.isArray(updatedStudents)) {
      throw new Error('بيانات استيراد الطلبة غير صالحة.');
    }
    const totalOps = newStudents.length + updatedStudents.length;
    if (totalOps < 1 || totalOps > 5000) {
      throw new Error('عدد سجلات استيراد الطلبة غير صالح أو يتجاوز الحد المسموح.');
    }

    for (const student of newStudents) {
      if (
        !student ||
        typeof student.id !== 'string' ||
        !student.id.trim() ||
        typeof student.name !== 'string' ||
        !student.name.trim() ||
        typeof student.academicYearId !== 'string' ||
        !student.academicYearId.trim() ||
        typeof student.classId !== 'string' ||
        !student.classId.trim()
      ) {
        throw new Error('بيانات أحد الطلبة المضافين غير مكتملة.');
      }
    }

    const ALLOWED_UPDATE_FIELDS = ['name', 'registrationNumber', 'fatherPhone', 'birthDate'];
    for (const upd of updatedStudents) {
      if (!upd || typeof upd.studentId !== 'string' || !upd.studentId.trim() || !upd.fields || typeof upd.fields !== 'object') {
        throw new Error('بيانات تحديث أحد الطلبة غير صالحة.');
      }
      const fieldKeys = Object.keys(upd.fields).filter((k) => ALLOWED_UPDATE_FIELDS.includes(k));
      if (fieldKeys.length === 0) {
        throw new Error('لم يتم تحديد حقول صالحة لتحديث بيانات الطالب.');
      }
      for (const key of fieldKeys) {
        const val = upd.fields[key];
        if (typeof val !== 'string' || !val.trim()) {
          throw new Error('لا يُسمح باستبدال بيانات الطالب الحالية بقيم فارغة.');
        }
      }
    }

    return dbActions.withTransaction(async (tx) => {
      // Collect affected academic years and build live reg-number collision map in 1 query
      const affectedYears = new Set();
      for (const s of newStudents) affectedYears.add(s.academicYearId);
      for (const u of updatedStudents) {
        if (u.academicYearId) affectedYears.add(u.academicYearId);
      }

      const existingRegsByYear = new Map();
      for (const yrId of affectedYears) {
        const rows = await tx.query(
          'SELECT id, registrationNumber FROM students WHERE academicYearId = ? AND registrationNumber IS NOT NULL AND TRIM(registrationNumber) != ""',
          [yrId]
        );
        const regMap = new Map();
        for (const r of rows) {
          regMap.set(String(r.registrationNumber).trim(), r.id);
        }
        existingRegsByYear.set(yrId, regMap);
      }

      // 1. Apply in-place selective updates FIRST (never alter id, academicYearId, classId, sectionId, or grades)
      for (const upd of updatedStudents) {
        const existingRow = await tx.get(
          'SELECT id, academicYearId, registrationNumber FROM students WHERE id = ?',
          [upd.studentId]
        );
        if (!existingRow) {
          throw new Error(`الطالب المستهدف بالتحديث غير موجود في قاعدة البيانات (${upd.studentId}).`);
        }

        const setClauses = [];
        const params = [];
        for (const key of ALLOWED_UPDATE_FIELDS) {
          if (Object.prototype.hasOwnProperty.call(upd.fields, key) && typeof upd.fields[key] === 'string') {
            const cleanVal = upd.fields[key].trim();
            if (!cleanVal) continue;
            if (key === 'registrationNumber') {
              const yearRegMap = existingRegsByYear.get(existingRow.academicYearId) || new Map();
              const holderId = yearRegMap.get(cleanVal);
              if (holderId && holderId !== upd.studentId) {
                throw new Error(`رقم القيد «${cleanVal}» مسجل مسبقاً لطالب آخر في نفس العام الدراسي.`);
              }
              if (existingRow.registrationNumber) {
                yearRegMap.delete(String(existingRow.registrationNumber).trim());
              }
              yearRegMap.set(cleanVal, upd.studentId);
              existingRegsByYear.set(existingRow.academicYearId, yearRegMap);
            }
            setClauses.push(`${key} = ?`);
            params.push(cleanVal);
          }
        }
        if (setClauses.length === 0) {
          throw new Error('لا توجد قيم صالحة لتحديث سجل الطالب.');
        }
        params.push(upd.studentId);
        const updateRes = await tx.run(
          `UPDATE students SET ${setClauses.join(', ')} WHERE id = ?`,
          params
        );
        if (!updateRes || updateRes.changes !== 1) {
          throw new Error(`تعذر تحديث سجل الطالب (${upd.studentId}).`);
        }
      }

      // 2. Insert new student records / new-year enrollments
      const insertSql = `INSERT INTO students (id, name, registrationNumber, fatherPhone, birthDate, seatNumber, academicYearId, classId, sectionId, gender, notes, status, isGeneralExempt, individualExemptions) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
      for (const s of newStudents) {
        const cleanReg = s.registrationNumber !== undefined && s.registrationNumber !== null
          ? String(s.registrationNumber).trim()
          : '';
        if (cleanReg) {
          const yearRegMap = existingRegsByYear.get(s.academicYearId) || new Map();
          if (yearRegMap.has(cleanReg)) {
            throw new Error(`رقم القيد «${cleanReg}» مسجل مسبقاً في العام الدراسي المستهدف.`);
          }
          yearRegMap.set(cleanReg, s.id);
          existingRegsByYear.set(s.academicYearId, yearRegMap);
        }

        await tx.run(insertSql, [
          s.id,
          s.name.trim(),
          cleanReg || null,
          s.fatherPhone ? String(s.fatherPhone).trim() : null,
          s.birthDate ? String(s.birthDate).trim() : null,
          s.seatNumber ?? null,
          s.academicYearId,
          s.classId,
          s.sectionId || '',
          s.gender || 'male',
          s.notes ?? null,
          s.status || 'regular',
          s.isGeneralExempt ? 1 : 0,
          JSON.stringify(s.individualExemptions || []),
        ]);
      }

      if (activityLog) await insertActivityLogInTransaction(tx, activityLog);
      return {
        success: true,
        addedCount: newStudents.length,
        updatedCount: updatedStudents.length,
      };
    });
  },

  executeClassWithSectionsBatch: async (schoolClass, sections, activityLogs = []) => {
    if (!schoolClass || typeof schoolClass.id !== 'string' || !schoolClass.id.trim() || !Array.isArray(sections) || sections.length > 500) {
      throw new Error('بيانات الصف أو الشعب غير صالحة.');
    }
    for (const section of sections) {
      if (!section || typeof section.id !== 'string' || !section.id.trim() || section.classId !== schoolClass.id || typeof section.name !== 'string' || !section.name.trim()) {
        throw new Error('بيانات إحدى الشعب غير صالحة أو لا تتبع الصف المحدد.');
      }
    }
    return dbActions.withTransaction(async (tx) => {
      await tx.run('INSERT OR REPLACE INTO classes (id, name, stage, "order", academicYearId, isArchived, classType) VALUES (?, ?, ?, ?, ?, ?, ?)', [schoolClass.id, schoolClass.name, schoolClass.stage, schoolClass.order, schoolClass.academicYearId || null, schoolClass.isArchived ? 1 : 0, schoolClass.classType || null]);
      for (const section of sections) {
        await tx.run('INSERT OR REPLACE INTO sections (id, classId, name) VALUES (?, ?, ?)', [section.id, section.classId, section.name]);
      }
      for (const log of activityLogs || []) if (log) await insertActivityLogInTransaction(tx, log);
      return { success: true, sectionCount: sections.length };
    });
  },

  executeSubjectsBatch: async (classId, subjects, activityLog) => {
    if (typeof classId !== 'string' || !classId.trim() || !Array.isArray(subjects) || subjects.length > 500) {
      throw new Error('بيانات المواد غير صالحة.');
    }
    for (const subject of subjects) {
      if (!subject || subject.classId !== classId || typeof subject.id !== 'string' || !subject.id.trim() || typeof subject.name !== 'string' || !subject.name.trim()) {
        throw new Error('بيانات إحدى المواد غير صالحة أو لا تتبع الصف المحدد.');
      }
    }
    return dbActions.withTransaction(async (tx) => {
      for (const s of subjects) {
        await tx.run('INSERT OR REPLACE INTO subjects (id, classId, name, maxScore, passScore, "order") VALUES (?, ?, ?, ?, ?, ?)', [s.id, classId, s.name.trim(), s.maxScore ?? 100, s.passScore ?? 50, s.order ?? null]);
      }
      if (activityLog) await insertActivityLogInTransaction(tx, activityLog);
      return { success: true, count: subjects.length };
    });
  },


  executeStructureCopyBatch: async (classes, sections, subjects, activityLog) => {
    if (!Array.isArray(classes) || classes.length > 500 ||
        !Array.isArray(sections) || sections.length > 2000 ||
        !Array.isArray(subjects) || subjects.length > 5000) {
      throw new Error('بيانات نسخ الهيكل غير صالحة أو تتجاوز الحدود المسموحة.');
    }
    for (const item of classes) {
      if (!item || typeof item.id !== 'string' || !item.id.trim() || typeof item.name !== 'string' || !item.name.trim()) {
        throw new Error('بيانات أحد الصفوف المنسوخة غير مكتملة.');
      }
    }
    for (const item of sections) {
      if (!item || typeof item.id !== 'string' || !item.id.trim() ||
          typeof item.classId !== 'string' || !item.classId.trim() ||
          typeof item.name !== 'string' || !item.name.trim()) {
        throw new Error('بيانات إحدى الشعب المنسوخة غير صالحة أو لا تتبع صفاً ضمن العملية.');
      }
    }
    for (const item of subjects) {
      if (!item || typeof item.id !== 'string' || !item.id.trim() ||
          typeof item.classId !== 'string' || !item.classId.trim() ||
          typeof item.name !== 'string' || !item.name.trim()) {
        throw new Error('بيانات إحدى المواد المنسوخة غير صالحة أو لا تتبع صفاً ضمن العملية.');
      }
    }
    return dbActions.withTransaction(async (tx) => {
      for (const c of classes) {
        await tx.run('INSERT OR REPLACE INTO classes (id, name, stage, "order", academicYearId, isArchived, classType) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [c.id, c.name.trim(), c.stage, c.order, c.academicYearId || null, c.isArchived ? 1 : 0, c.classType || null]);
      }
      for (const section of sections) {
        await tx.run('INSERT OR REPLACE INTO sections (id, classId, name) VALUES (?, ?, ?)',
          [section.id, section.classId, section.name.trim()]);
      }
      for (const subject of subjects) {
        await tx.run('INSERT OR REPLACE INTO subjects (id, classId, name, maxScore, passScore, "order") VALUES (?, ?, ?, ?, ?, ?)',
          [subject.id, subject.classId, subject.name.trim(), subject.maxScore ?? 100, subject.passScore ?? 50, subject.order ?? null]);
      }
      if (activityLog) await insertActivityLogInTransaction(tx, activityLog);
      return { success: true, classCount: classes.length, sectionCount: sections.length, subjectCount: subjects.length };
    });
  },

  upsertYear: (y) => run('INSERT OR REPLACE INTO academic_years (id, name, isCurrent) VALUES (?, ?, ?)', [y.id, y.name, y.isCurrent ? 1 : 0]),

  upsertClass: (c) => run('INSERT OR REPLACE INTO classes (id, name, stage, "order", academicYearId, isArchived, classType) VALUES (?, ?, ?, ?, ?, ?, ?)', 
    [c.id, c.name, c.stage, c.order, c.academicYearId || null, c.isArchived ? 1 : 0, c.classType || null]),

  deleteClassCascade: async (classId, activityLog) => dbActions.withTransaction(async (tx) => {
    await tx.run('DELETE FROM grades WHERE classId = ?', [classId]);
    await tx.run('DELETE FROM decision_grants WHERE classId = ?', [classId]);
    await tx.run('DELETE FROM students WHERE classId = ?', [classId]);
    await tx.run('DELETE FROM subjects WHERE classId = ?', [classId]);
    await tx.run('DELETE FROM sections WHERE classId = ?', [classId]);
    await tx.run('DELETE FROM classes WHERE id = ?', [classId]);
    if (activityLog) await insertActivityLogInTransaction(tx, activityLog);
    return { success: true };
  }),

  upsertSection: (s) => run('INSERT OR REPLACE INTO sections (id, classId, name) VALUES (?, ?, ?)', [s.id, s.classId, s.name]),

  upsertSubject: (s) => run('INSERT OR REPLACE INTO subjects (id, classId, name, maxScore, passScore, "order") VALUES (?, ?, ?, ?, ?, ?)', 
    [s.id, s.classId, s.name, s.maxScore, s.passScore, s.order]),

  upsertStudent: (s) => run(`INSERT OR REPLACE INTO students (id, name, registrationNumber, fatherPhone, birthDate, seatNumber, academicYearId, classId, sectionId, gender, notes, status, isGeneralExempt, individualExemptions) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, 
    [s.id, s.name, (s.registrationNumber !== undefined && s.registrationNumber !== null) ? s.registrationNumber : null, s.fatherPhone ?? null, s.birthDate ?? null, s.seatNumber, s.academicYearId, s.classId, s.sectionId ?? '', s.gender ?? 'male', s.notes ?? null, s.status || 'regular', s.isGeneralExempt ? 1 : 0, JSON.stringify(s.individualExemptions || [])]),

  upsertGrade: (g) => run(`INSERT OR REPLACE INTO grades (id, academicYearId, classId, sectionId, subjectId, studentId, term1Score, midtermScore, term2Score, termYearlyScore, finalExamScore, finalScore, secondRoundScore, secondRoundFinalScore, secondRoundDate, lastUpdated, auditHistory, isIndividualExempt) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, 
    [g.id, g.academicYearId, g.classId, g.sectionId, g.subjectId, g.studentId, g.term1Score, g.midtermScore, g.term2Score, g.termYearlyScore, g.finalExamScore, g.finalScore, g.secondRoundScore, g.secondRoundFinalScore, g.secondRoundDate, g.lastUpdated, JSON.stringify(g.auditHistory || []), g.isIndividualExempt ? 1 : 0]),

  saveExemptionSettings: (s) => run(`INSERT OR REPLACE INTO exemption_settings (academicYearId, generalMinAverage, generalMinSubjectScore, enableGeneralJabr, isGeneralExemptionEnabled, individualMinScore, isIndividualExemptionEnabled, isConfigured, updatedAt) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, 
    [s.academicYearId, s.generalMinAverage, s.generalMinSubjectScore, s.enableGeneralJabr ? 1 : 0, s.isGeneralExemptionEnabled !== false ? 1 : 0, s.individualMinScore, s.isIndividualExemptionEnabled !== false ? 1 : 0, s.isConfigured ? 1 : 0, s.updatedAt]),

  saveDecisionSettings: (s) => run(`INSERT OR REPLACE INTO decision_settings (academicYearId, maxFailedSubjectsAllowed, primaryAssistanceMarks, secondRoundAdditionalAssistanceMarks, notes, updatedAt) 
    VALUES (?, ?, ?, ?, ?, ?)`, 
    [s.academicYearId, s.maxFailedSubjectsAllowed, s.primaryAssistanceMarks, s.secondRoundAdditionalAssistanceMarks, s.notes, s.updatedAt]),

  upsertDecisionGrant: (g) => run(`INSERT OR REPLACE INTO decision_grants (id, academicYearId, classId, sectionId, studentId, subjectId, round, originalScore, appliedMarks, finalScoreAfterDecision, requiredPassScore, grantedAt, grantedBy, notes) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, 
    [g.id, g.academicYearId, g.classId, g.sectionId, g.studentId, g.subjectId, g.round, g.originalScore, g.appliedMarks, g.finalScoreAfterDecision, g.requiredPassScore, g.grantedAt, g.grantedBy, g.notes]),

  saveCertificateTemplate: (config, imageData = null) => run('INSERT OR REPLACE INTO certificate_templates (id, config, imageData) VALUES (?, ?, ?)', ['default', JSON.stringify(config), imageData]),

  upsertPromotionLog: (l) => run(`INSERT OR REPLACE INTO promotion_logs (id, date, sourceYearId, sourceYearName, targetYearId, targetYearName, promotedCount, repeatingCount, graduatedCount, excludedCount, totalProcessedCount, executedBy) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, 
    [l.id, l.date, l.sourceYearId, l.sourceYearName, l.targetYearId, l.targetYearName, l.promotedCount, l.repeatingCount, l.graduatedCount, l.excludedCount, l.totalProcessedCount, l.executedBy]),

  insertActivityLog: (log) => {
    if (!log || !log.id || !log.actorUsername || !log.actionType || !log.sectionKey || !log.timestamp) {
      throw new Error('بيانات سجل النشاط غير مكتملة');
    }
    return run(
      `INSERT OR IGNORE INTO activity_logs (
        id, actorId, actorUsername, actorRole, actionType, sectionKey, sectionLabel,
        entityType, entityId, entityName, description, timestamp, changes, metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        log.id,
        log.actorId || null,
        log.actorUsername,
        log.actorRole || null,
        log.actionType,
        log.sectionKey,
        log.sectionLabel,
        log.entityType,
        log.entityId || null,
        log.entityName,
        log.description,
        log.timestamp,
        log.changes ? JSON.stringify(log.changes) : null,
        log.metadata ? JSON.stringify(log.metadata) : null,
      ]
    );
  },

  queryActivityLogs: async (rawParams = {}) => {
    const allowedPageSizes = [20, 50, 100];
    const requestedSize = Number(rawParams.pageSize);
    const pageSize = allowedPageSizes.includes(requestedSize) ? requestedSize : 20;
    const requestedPage = Number.parseInt(rawParams.page, 10);
    const pageInput = Number.isFinite(requestedPage) && requestedPage >= 1 ? requestedPage : 1;

    const whereClauses = [];
    const whereParams = [];

    if (typeof rawParams.actorUsername === 'string' && rawParams.actorUsername && rawParams.actorUsername !== 'all') {
      whereClauses.push('actorUsername = ?');
      whereParams.push(rawParams.actorUsername);
    }

    if (rawParams.actionType === 'create' || rawParams.actionType === 'update' || rawParams.actionType === 'delete') {
      whereClauses.push('actionType = ?');
      whereParams.push(rawParams.actionType);
    }

    if (typeof rawParams.sectionKey === 'string' && rawParams.sectionKey && rawParams.sectionKey !== 'all') {
      if (rawParams.sectionKey === 'classes_group') {
        whereClauses.push("sectionKey IN ('classes', 'sections')");
      } else {
        whereClauses.push('sectionKey = ?');
        whereParams.push(rawParams.sectionKey);
      }
    }

    if (typeof rawParams.dateFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawParams.dateFrom)) {
      const fromDt = new Date(`${rawParams.dateFrom}T00:00:00`);
      if (!Number.isNaN(fromDt.getTime())) {
        whereClauses.push('timestamp >= ?');
        whereParams.push(fromDt.toISOString());
      }
    }

    if (typeof rawParams.dateTo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawParams.dateTo)) {
      const toDt = new Date(`${rawParams.dateTo}T23:59:59.999`);
      if (!Number.isNaN(toDt.getTime())) {
        whereClauses.push('timestamp <= ?');
        whereParams.push(toDt.toISOString());
      }
    }

    if (typeof rawParams.search === 'string' && rawParams.search.trim().length > 0) {
      const escaped = rawParams.search
        .trim()
        .toLowerCase()
        .replace(/\\/g, '\\\\')
        .replace(/%/g, '\\%')
        .replace(/_/g, '\\_');
      const pattern = `%${escaped}%`;
      whereClauses.push(
        "(LOWER(id) LIKE ? ESCAPE '\\' OR LOWER(entityName) LIKE ? ESCAPE '\\' OR LOWER(description) LIKE ? ESCAPE '\\' OR LOWER(actorUsername) LIKE ? ESCAPE '\\' OR LOWER(sectionLabel) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(metadata, '')) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(changes, '')) LIKE ? ESCAPE '\\')"
      );
      whereParams.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const countRow = await get(`SELECT COUNT(*) AS totalFiltered FROM activity_logs ${whereSql}`, whereParams);
    const totalFiltered = Number(countRow?.totalFiltered || 0);
    const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
    const safePage = Math.min(pageInput, totalPages);
    const offset = (safePage - 1) * pageSize;

    const rows = await query(
      `SELECT id, actorId, actorUsername, actorRole, actionType, sectionKey, sectionLabel, entityType, entityId, entityName, description, timestamp, changes, metadata
       FROM activity_logs
       ${whereSql}
       ORDER BY timestamp DESC, rowid DESC
       LIMIT ? OFFSET ?`,
      [...whereParams, pageSize, offset]
    );

    const statsRow = await get(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN actionType = 'create' THEN 1 ELSE 0 END) AS createCount,
        SUM(CASE WHEN actionType = 'update' THEN 1 ELSE 0 END) AS updateCount,
        SUM(CASE WHEN actionType = 'delete' THEN 1 ELSE 0 END) AS deleteCount
       FROM activity_logs`
    );

    const actorRows = await query(
      "SELECT DISTINCT actorUsername FROM activity_logs WHERE actorUsername IS NOT NULL AND actorUsername != '' ORDER BY actorUsername ASC"
    );

    const items = (rows || []).map((row) => {
      let parsedChanges;
      let parsedMetadata;
      try {
        if (row.changes) parsedChanges = typeof row.changes === 'string' ? JSON.parse(row.changes) : row.changes;
      } catch {
        parsedChanges = undefined;
      }
      try {
        if (row.metadata) parsedMetadata = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata;
      } catch {
        parsedMetadata = undefined;
      }
      return {
        id: row.id,
        actorId: row.actorId || undefined,
        actorUsername: row.actorUsername || 'النظام',
        actorRole: row.actorRole || 'system',
        actionType: row.actionType,
        sectionKey: row.sectionKey,
        sectionLabel: row.sectionLabel,
        entityType: row.entityType,
        entityId: row.entityId || undefined,
        entityName: row.entityName,
        description: row.description,
        timestamp: row.timestamp,
        changes: parsedChanges,
        metadata: parsedMetadata,
      };
    });

    return {
      items,
      totalFiltered,
      page: safePage,
      pageSize,
      totalPages,
      stats: {
        total: Number(statsRow?.total || 0),
        createCount: Number(statsRow?.createCount || 0),
        updateCount: Number(statsRow?.updateCount || 0),
        deleteCount: Number(statsRow?.deleteCount || 0),
      },
      actors: (actorRows || []).map((r) => r.actorUsername).filter(Boolean),
    };
  },

  executeStudentPromotionBatch: async (students, promotionLog, activityLog) => {
    if (!Array.isArray(students) || students.length > 5000) {
      throw new Error('قائمة الطلاب المرحّلين غير صالحة أو تتجاوز الحد المسموح.');
    }
    for (const student of students) {
      if (!student || typeof student.id !== 'string' || !student.id.trim() ||
          typeof student.name !== 'string' || !student.name.trim()) {
        throw new Error('بيانات أحد الطلاب المرحّلين غير مكتملة.');
      }
    }
    return dbActions.withTransaction(async (tx) => {
      const stuSql = `INSERT OR REPLACE INTO students (id, name, registrationNumber, fatherPhone, birthDate, seatNumber, academicYearId, classId, sectionId, gender, notes, status, isGeneralExempt, individualExemptions)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
      for (const student of students) {
        const regVal = student.registrationNumber !== undefined && student.registrationNumber !== null
          ? student.registrationNumber
          : null;
        await tx.run(stuSql, [
          student.id, student.name, regVal, student.fatherPhone ?? null, student.birthDate ?? null, student.seatNumber,
          student.academicYearId, student.classId, student.sectionId || '', student.gender || 'male',
          student.notes ?? null, student.status || 'regular', student.isGeneralExempt ? 1 : 0,
          JSON.stringify(student.individualExemptions || []),
        ]);
      }
      if (promotionLog) {
        const logSql = `INSERT OR REPLACE INTO promotion_logs (id, date, sourceYearId, sourceYearName, targetYearId, targetYearName, promotedCount, repeatingCount, graduatedCount, excludedCount, totalProcessedCount, executedBy)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        await tx.run(logSql, [
          promotionLog.id, promotionLog.date, promotionLog.sourceYearId, promotionLog.sourceYearName,
          promotionLog.targetYearId, promotionLog.targetYearName, promotionLog.promotedCount,
          promotionLog.repeatingCount, promotionLog.graduatedCount, promotionLog.excludedCount,
          promotionLog.totalProcessedCount, promotionLog.executedBy,
        ]);
      }
      if (activityLog) await insertActivityLogInTransaction(tx, activityLog);
      return { success: true, studentCount: students.length };
    });
  },

  executeGradeSaveBatch: async (grade, removedDecisionGrantIds = [], activityLog) => {
    if (!grade || typeof grade.id !== 'string' || !grade.id.trim() ||
        typeof grade.studentId !== 'string' || !grade.studentId.trim() ||
        !Array.isArray(removedDecisionGrantIds)) {
      throw new Error('بيانات حفظ الدرجة غير صالحة.');
    }
    return dbActions.withTransaction(async (tx) => {
      await tx.run(`INSERT OR REPLACE INTO grades (id, academicYearId, classId, sectionId, subjectId, studentId, term1Score, midtermScore, term2Score, termYearlyScore, finalExamScore, finalScore, secondRoundScore, secondRoundFinalScore, secondRoundDate, lastUpdated, auditHistory, isIndividualExempt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
        grade.id, grade.academicYearId, grade.classId, grade.sectionId, grade.subjectId, grade.studentId,
        grade.term1Score, grade.midtermScore, grade.term2Score, grade.termYearlyScore, grade.finalExamScore,
        grade.finalScore, grade.secondRoundScore, grade.secondRoundFinalScore, grade.secondRoundDate,
        grade.lastUpdated, JSON.stringify(grade.auditHistory || []), grade.isIndividualExempt ? 1 : 0,
      ]);
      for (const grantId of removedDecisionGrantIds) {
        await tx.run('DELETE FROM decision_grants WHERE id = ?', [grantId]);
      }
      if (activityLog) await insertActivityLogInTransaction(tx, activityLog);
      return { success: true, removedGrantCount: removedDecisionGrantIds.length };
    });
  },

  executeStudentTransferBatch: async (student, updatedGrades = [], deletedGradeIds = [], activityLog) => {
    if (!student || typeof student.id !== 'string' || !student.id.trim() ||
        !Array.isArray(updatedGrades) || !Array.isArray(deletedGradeIds)) {
      throw new Error('بيانات نقل الطالب غير صالحة.');
    }
    for (const grade of updatedGrades) {
      if (!grade || typeof grade.id !== 'string' || !grade.id.trim() || grade.studentId !== student.id) {
        throw new Error('بيانات إحدى درجات الطالب المنقولة غير صالحة.');
      }
    }
    return dbActions.withTransaction(async (tx) => {
      await tx.run(`INSERT OR REPLACE INTO students (id, name, registrationNumber, fatherPhone, birthDate, seatNumber, academicYearId, classId, sectionId, gender, notes, status, isGeneralExempt, individualExemptions)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
        student.id, student.name, student.registrationNumber ?? null, student.fatherPhone ?? null, student.birthDate ?? null,
        student.seatNumber ?? null, student.academicYearId || '', student.classId || '',
        student.sectionId || '', student.gender || 'male', student.notes ?? null,
        student.status || 'regular', student.isGeneralExempt ? 1 : 0,
        JSON.stringify(student.individualExemptions || []),
      ]);
      for (const grade of updatedGrades) {
        await tx.run(`INSERT OR REPLACE INTO grades (id, academicYearId, classId, sectionId, subjectId, studentId, term1Score, midtermScore, term2Score, termYearlyScore, finalExamScore, finalScore, secondRoundScore, secondRoundFinalScore, secondRoundDate, lastUpdated, auditHistory, isIndividualExempt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
          grade.id, grade.academicYearId, grade.classId, grade.sectionId, grade.subjectId, grade.studentId,
          grade.term1Score, grade.midtermScore, grade.term2Score, grade.termYearlyScore, grade.finalExamScore,
          grade.finalScore, grade.secondRoundScore, grade.secondRoundFinalScore, grade.secondRoundDate,
          grade.lastUpdated, JSON.stringify(grade.auditHistory || []), grade.isIndividualExempt ? 1 : 0,
        ]);
      }
      for (const gradeId of deletedGradeIds) await tx.run('DELETE FROM grades WHERE id = ?', [gradeId]);
      if (activityLog) await insertActivityLogInTransaction(tx, activityLog);
      return { success: true, gradeCount: updatedGrades.length, deletedGradeCount: deletedGradeIds.length };
    });
  },

  deleteStudentCascade: async (studentId, activityLog) => dbActions.withTransaction(async (tx) => {
    await tx.run('DELETE FROM grades WHERE studentId = ?', [studentId]);
    await tx.run('DELETE FROM decision_grants WHERE studentId = ?', [studentId]);
    await tx.run('DELETE FROM students WHERE id = ?', [studentId]);
    if (activityLog) await insertActivityLogInTransaction(tx, activityLog);
    return { success: true };
  }),

  executeStudentsDeleteBatch: async (studentIds = [], activityLog) => {
    if (!Array.isArray(studentIds) || studentIds.length < 1 || studentIds.length > 5000) {
      throw new Error('قائمة الطلبة المحددين للحذف غير صالحة أو تتجاوز الحد المسموح.');
    }
    const cleanIds = [];
    const seen = new Set();
    for (const rawId of studentIds) {
      if (typeof rawId !== 'string' || !rawId.trim()) {
        throw new Error('أحد معرّفات الطلبة المطلوب حذفها غير صالح.');
      }
      const trimmed = rawId.trim();
      if (!seen.has(trimmed)) {
        seen.add(trimmed);
        cleanIds.push(trimmed);
      }
    }
    return dbActions.withTransaction(async (tx) => {
      let deletedCount = 0;
      const CHUNK_SIZE = 400;
      for (let i = 0; i < cleanIds.length; i += CHUNK_SIZE) {
        const chunk = cleanIds.slice(i, i + CHUNK_SIZE);
        const placeholders = chunk.map(() => '?').join(', ');
        await tx.run(`DELETE FROM grades WHERE studentId IN (${placeholders})`, chunk);
        await tx.run(`DELETE FROM decision_grants WHERE studentId IN (${placeholders})`, chunk);
        const delRes = await tx.run(`DELETE FROM students WHERE id IN (${placeholders})`, chunk);
        deletedCount += Number(delRes?.changes || 0);
      }
      if (activityLog) await insertActivityLogInTransaction(tx, activityLog);
      return { success: true, deletedCount };
    });
  },

  withTransaction: async (fn) => {
    if (typeof fn !== 'function') throw new TypeError('withTransaction requires a callback.');
    const execute = async () => {
      const release = await enterWriteSlot();
      let began = false;
      const exec = (sql, params = []) => new Promise((resolve, reject) => {
        db.run(sql, params, function(err) {
          if (err) reject(err);
          else resolve({ id: this ? this.lastID : 0, changes: this ? this.changes : 0 });
        });
      });
      try {
        await exec('BEGIN IMMEDIATE');
        began = true;
        sqliteTransactionCount++;
        const tx = {
          run: exec,
          get: (sql, params = []) => new Promise((resolve, reject) => db.get(sql, params, (err, row) => err ? reject(err) : resolve(row || null))),
          query: (sql, params = []) => new Promise((resolve, reject) => db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows || []))),
        };
        const result = await fn(tx);
        await exec('COMMIT');
        began = false;
        return result;
      } catch (error) {
        if (began) {
          try { await exec('ROLLBACK'); } catch (rollbackError) {
            error.rollbackError = rollbackError;
          }
        }
        throw error;
      } finally {
        release();
      }
    };
    const pending = transactionQueue.then(execute, execute);
    transactionQueue = pending.catch(() => undefined);
    return pending;
  },

  getTransactionCount: () => sqliteTransactionCount,
  resetTransactionCount: () => { sqliteTransactionCount = 0; },
  createBackup,
  getBackupsInfo: async () => {
    const backupsDir = await getBackupDir();
    let lastBackup = null;
    if (fs.existsSync(backupsDir)) {
      const files = fs.readdirSync(backupsDir)
        .filter(f => f.startsWith('backup-') && f.endsWith('.db'))
        .map(f => ({ name: f, time: fs.statSync(path.join(backupsDir, f)).mtime.toISOString() }))
        .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
      
      if (files.length > 0) {
        lastBackup = files[0].time;
      }
    }
    return { lastBackup, backupsCount: fs.existsSync(backupsDir) ? fs.readdirSync(backupsDir).filter(f => f.startsWith('backup-')).length : 0 };
  },

  exportSql: async () => {
    const tables = [
      'users', 'academic_years', 'classes', 'sections', 'subjects', 
      'students', 'grades', 'settings', 'exemption_settings', 
      'decision_settings', 'decision_grants', 'certificate_templates', 
      'promotion_logs', 'activity_logs'
    ];
    let sql = `-- School Grades Database Export\n-- Generated: ${new Date().toISOString()}\n\nPRAGMA foreign_keys=OFF;\nBEGIN TRANSACTION;\n\n`;
    
    for (const table of tables) {
      const rows = await query(`SELECT * FROM ${table}`);
      if (rows.length === 0) continue;
      
      sql += `-- Table: ${table}\n`;
      for (const row of rows) {
        if (table === 'users') {
          delete row.passwordHash;
          delete row.salt;
        }
        if (table === 'settings' && row.key === 'security_access_code') {
          row.value = JSON.stringify({ isConfigured: false });
        }

        const columns = Object.keys(row);
        const values = Object.values(row).map(val => {
          if (val === null || val === undefined) return 'NULL';
          if (typeof val === 'number') return val;
          return "'" + val.toString().replace(/'/g, "''") + "'";
        });
        sql += `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${values.join(', ')});\n`;
      }
      sql += '\n';
    }
    
    sql += 'COMMIT;';
    return sql;
  },

  restoreDb: async (filePath) => {
    if (!filePath || typeof filePath !== 'string' || !fs.existsSync(filePath)) {
      return { success: false, error: 'ملف قاعدة البيانات غير موجود أو تعذر الوصول إليه.' };
    }

    if (dbPath && path.resolve(filePath) === path.resolve(dbPath)) {
      return { success: false, error: 'لا يمكن استعادة ملف قاعدة البيانات النشطة نفسها.' };
    }

    // 1. Check file size > 0
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      return { success: false, error: 'تعذر القراءة من المسار المحدد.' };
    }
    if (stat.size === 0) {
      return { success: false, error: 'ملف قاعدة البيانات فارغ (0 بايت).' };
    }

    // 2. Check SQLite format 3 header
    try {
      const fd = fs.openSync(filePath, 'r');
      const buffer = Buffer.alloc(16);
      fs.readSync(fd, buffer, 0, 16, 0);
      fs.closeSync(fd);
      if (buffer.toString('utf8', 0, 15) !== 'SQLite format 3') {
        return { success: false, error: 'الملف المحدد ليس قاعدة بيانات SQLite صالحة (الترويسة غير مطابقة).' };
      }
    } catch (e) {
      return { success: false, error: 'فشل فحص ترويسة ملف قاعدة البيانات.' };
    }

    // 3. Verify SQLite integrity and required tables using a temporary connection
    if (!sqlite3) {
      return { success: false, error: 'تعذر إجراء فحص الأمان لملف قاعدة البيانات: محرك SQLite الملحق غير متاح.' };
    }

    try {
      await new Promise((res, rej) => {
        const testDb = new sqlite3.Database(filePath, sqlite3.OPEN_READONLY, (err1) => {
          if (err1) return rej(new Error(`تعذر فتح الملف للتحقق: ${err1.message}`));
          testDb.get('PRAGMA integrity_check', (err2, row) => {
            if (err2 || !row || Object.values(row)[0] !== 'ok') {
              testDb.close();
              return rej(new Error('الملف غير صالح أو تالف (فشل فحص PRAGMA integrity_check).'));
            }
            testDb.all("SELECT name FROM sqlite_master WHERE type='table'", (err3, tables) => {
              testDb.close();
              if (err3) return rej(err3);
              const tableNames = (tables || []).map(t => t.name);
              const required = ['users', 'academic_years', 'classes', 'sections', 'subjects', 'students', 'grades'];
              const missing = required.filter(t => !tableNames.includes(t));
              if (missing.length > 0) {
                return rej(new Error(`الملف يفتقر إلى الجداول الأساسية للتطبيق: ${missing.join(', ')}`));
              }
              res(true);
            });
          });
        });
      });
    } catch (valErr) {
      return { success: false, error: valErr.message || 'فشل التحقق من سلامة قاعدة البيانات المراد استعادتها.' };
    }

    // 4. Create temp backup of current active DB
    const tempBackupPath = `${dbPath}.temp-backup-${Date.now()}.db`;
    try {
      const checkpoint = await get('PRAGMA wal_checkpoint(TRUNCATE)');
      if (checkpoint && Number(checkpoint.busy || 0) !== 0) {
        throw new Error('تعذر إكمال WAL checkpoint بسبب وجود اتصال أو قراءة نشطة.');
      }
      await new Promise((resolve, reject) => {
        db.run('VACUUM INTO ?', [tempBackupPath], (err) => err ? reject(err) : resolve(true));
      });
      await verifyStandaloneBackupFile(tempBackupPath, await getActiveTableCounts());
    } catch (backupErr) {
      if (fs.existsSync(tempBackupPath)) { try { fs.unlinkSync(tempBackupPath); } catch {} }
      return { success: false, error: `تعذر إنشاء نسخة أمان متسقة لقاعدة البيانات الحالية: ${backupErr.message}` };
    }

    // 5. Close current connection and copy replacement
    return new Promise((resolve, reject) => {
      db.close(async (closeErr) => {
        if (closeErr) {
          if (fs.existsSync(tempBackupPath)) fs.unlinkSync(tempBackupPath);
          return resolve({ success: false, error: 'تعذر إغلاق قاعدة البيانات الحالية للبدء بالاستعادة.' });
        }

        try {
          fs.copyFileSync(filePath, dbPath);

          // Reopen DB connection
          const sqliteAddon = sqlite3 || require('sqlite3').verbose();
          hasEnforcedStartupGradeEntryClosure = false;
          db = new sqliteAddon.Database(dbPath);
          await initDb({ forceCloseTeacherGradeEntry: true });

          if (fs.existsSync(tempBackupPath)) fs.unlinkSync(tempBackupPath);

          resolve({ success: true, message: 'تمت استعادة قاعدة البيانات وتأكيد سلامة الهيكل بنجاح.' });
        } catch (restoreErr) {
          console.error('Restore failed, rolling back to active DB copy:', restoreErr);
          try {
            if (fs.existsSync(tempBackupPath)) {
              fs.copyFileSync(tempBackupPath, dbPath);
              fs.unlinkSync(tempBackupPath);
            }
            const sqliteAddon = sqlite3 || require('sqlite3').verbose();
            hasEnforcedStartupGradeEntryClosure = false;
            db = new sqliteAddon.Database(dbPath);
            await initDb({ forceCloseTeacherGradeEntry: true });
          } catch (rollbackErr) {
            console.error('Fatal rollback error during restore failure:', rollbackErr);
          }
          resolve({ success: false, error: `فشلت عملية الاستعادة وتم التراجع عن التغييرات: ${restoreErr.message}` });
        }
      });
    });
  },
  verifyDatabaseLocationSafe,
  pauseWritesAndDrain,
  resumeWrites,
  getActiveWriteCount: () => activeWriteCount,
  isWritesPaused: () => writesPaused,
  createPreUpdateBackup,
  listPreUpdateBackups,
  prunePreUpdateBackups,
  restorePreUpdateBackup,
  verifyStandaloneBackupFile,
  getUpdateBackupsDir,
  getSchemaVersion: () => dbMigrations.getCurrentSchemaVersion(query, get),
  getAppliedMigrations: () => dbMigrations.getAppliedMigrations(query, get),
  getLatestDefinedSchemaVersion: () => dbMigrations.getLatestDefinedSchemaVersion(),
  checkDatabaseIntegrity: async () => {
    const row = await get('PRAGMA integrity_check');
    const ok = Boolean(row && Object.values(row)[0] === 'ok');
    const counts = await getActiveTableCounts();
    return { ok, counts };
  },
  recordUpdateHistory: async (entry) => {
    await dbMigrations.ensureMigrationsTable((sql, params) => run(sql, params, { internalBypass: true }));
    await run(`CREATE TABLE IF NOT EXISTS update_history (
      id TEXT PRIMARY KEY,
      fromVersion TEXT NOT NULL,
      toVersion TEXT NOT NULL,
      channel TEXT NOT NULL,
      policy TEXT NOT NULL,
      status TEXT NOT NULL,
      schemaVersionFrom INTEGER,
      schemaVersionTo INTEGER,
      backupPath TEXT,
      installerSha512 TEXT,
      errorMessage TEXT,
      startedAt TEXT NOT NULL,
      completedAt TEXT
    )`, [], { internalBypass: true });
    return run(
      `INSERT OR REPLACE INTO update_history
       (id, fromVersion, toVersion, channel, policy, status, schemaVersionFrom, schemaVersionTo, backupPath, installerSha512, errorMessage, startedAt, completedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.id,
        entry.fromVersion,
        entry.toVersion,
        entry.channel || 'stable',
        entry.policy || 'normal',
        entry.status,
        entry.schemaVersionFrom ?? null,
        entry.schemaVersionTo ?? null,
        entry.backupPath ?? null,
        entry.installerSha512 ?? null,
        entry.errorMessage ?? null,
        entry.startedAt || new Date().toISOString(),
        entry.completedAt ?? null,
      ],
      { internalBypass: true }
    );
  },
  getUpdateHistory: async (limit = 30) => {
    const tableExists = await get("SELECT name FROM sqlite_master WHERE type='table' AND name='update_history'");
    if (!tableExists) return [];
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
    return query('SELECT * FROM update_history ORDER BY startedAt DESC LIMIT ?', [safeLimit]);
  },
};

function _closeDb() {
  hasEnforcedStartupGradeEntryClosure = false;
  return new Promise((resolve) => {
    if (db) {
      db.close(() => {
        db = null;
        resolve(true);
      });
    } else {
      resolve(true);
    }
  });
}

function _reopenDb() {
  hasEnforcedStartupGradeEntryClosure = false;
  const sqliteAddon = sqlite3 || require('sqlite3').verbose();
  db = new sqliteAddon.Database(dbPath);
}

module.exports = {
  initDb,
  ...dbActions,
  get,
  run,
  query,
  _resetAccessCodeRateLimitState,
  _closeDb,
  _reopenDb,
  _getDbPath: () => dbPath,
  _resolveUserDataPath: resolveUserDataPath,
};
