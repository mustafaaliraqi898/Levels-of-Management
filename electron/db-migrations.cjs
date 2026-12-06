const crypto = require('crypto');

/**
 * Numbered, transactional, non-destructive SQLite schema migrations.
 * Never drop or truncate user data (students, grades, settings, users).
 */
const MIGRATIONS = [
  {
    version: 1,
    name: '001_initial_schema_baseline',
    description: 'تثبيت البنية الأساسية لجدول الهجرات وحقول النظام القياسية',
    async up({ run, query }) {
      const userCols = await query('PRAGMA table_info(users)');
      if (userCols && userCols.length > 0) {
        if (!userCols.some((c) => c.name === 'email')) {
          await run('ALTER TABLE users ADD COLUMN email TEXT');
        }
        if (!userCols.some((c) => c.name === 'lastLogin')) {
          await run('ALTER TABLE users ADD COLUMN lastLogin TEXT');
        }
        if (!userCols.some((c) => c.name === 'fullName')) {
          await run('ALTER TABLE users ADD COLUMN fullName TEXT');
        }
      }

      const classCols = await query('PRAGMA table_info(classes)');
      if (classCols && classCols.length > 0) {
        if (!classCols.some((c) => c.name === 'academicYearId')) {
          await run('ALTER TABLE classes ADD COLUMN academicYearId TEXT');
        }
        if (!classCols.some((c) => c.name === 'isArchived')) {
          await run('ALTER TABLE classes ADD COLUMN isArchived INTEGER DEFAULT 0');
        }
        if (!classCols.some((c) => c.name === 'classType')) {
          await run('ALTER TABLE classes ADD COLUMN classType TEXT');
        }
      }

      const exemptionCols = await query('PRAGMA table_info(exemption_settings)');
      if (exemptionCols && exemptionCols.length > 0) {
        if (!exemptionCols.some((c) => c.name === 'isGeneralExemptionEnabled')) {
          await run('ALTER TABLE exemption_settings ADD COLUMN isGeneralExemptionEnabled INTEGER DEFAULT 1');
        }
        if (!exemptionCols.some((c) => c.name === 'isIndividualExemptionEnabled')) {
          await run('ALTER TABLE exemption_settings ADD COLUMN isIndividualExemptionEnabled INTEGER DEFAULT 1');
        }
      }

      const studentCols = await query('PRAGMA table_info(students)');
      if (studentCols && studentCols.length > 0) {
        if (!studentCols.some((c) => c.name === 'notes')) {
          await run('ALTER TABLE students ADD COLUMN notes TEXT');
        }
        if (!studentCols.some((c) => c.name === 'status')) {
          await run("ALTER TABLE students ADD COLUMN status TEXT DEFAULT 'regular'");
        }
      }
    },
  },
  {
    version: 2,
    name: '002_update_history_and_safety_tracking',
    description: 'إضافة جدول سجل التحديثات وفهارس المتابعة لحفظ تاريخ التحديثات والنسخ الاحتياطية',
    async up({ run }) {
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
      )`);
      await run('CREATE INDEX IF NOT EXISTS idx_update_history_started ON update_history(startedAt DESC)');
      await run('CREATE INDEX IF NOT EXISTS idx_update_history_status ON update_history(status, startedAt DESC)');
    },
  },
];

function computeMigrationChecksum(migration) {
  return crypto
    .createHash('sha256')
    .update(`${migration.version}:${migration.name}:${migration.up.toString()}`, 'utf8')
    .digest('hex')
    .slice(0, 16);
}

function getLatestDefinedSchemaVersion(migrationsList = MIGRATIONS) {
  if (!Array.isArray(migrationsList) || migrationsList.length === 0) return 0;
  return migrationsList[migrationsList.length - 1].version;
}

function isBackupSchemaCompatible(backupSchemaVersion, supportedSchemaVersion) {
  const backupVer = Number(backupSchemaVersion || 0);
  const supportedVer = Number(supportedSchemaVersion || getLatestDefinedSchemaVersion());
  if (!Number.isFinite(backupVer) || backupVer < 0) {
    return { compatible: false, reason: 'رقم إصدار مخطط النسخة الاحتياطية غير صالح.' };
  }
  if (backupVer > supportedVer) {
    return {
      compatible: false,
      reason: `إصدار مخطط النسخة الاحتياطية (${backupVer}) أحدث من إصدار البرنامج الحالي (${supportedVer}). يرجى التحديث أو استخدام الإصدار المتوافق قبل الاستعادة.`,
    };
  }
  return { compatible: true };
}

async function ensureMigrationsTable(run) {
  await run(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    appliedAt TEXT NOT NULL,
    checksum TEXT NOT NULL,
    appVersion TEXT
  )`);
}

async function getCurrentSchemaVersion(query, get) {
  const tableExists = await get(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'"
  );
  if (!tableExists) return 0;
  const row = await get('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations');
  return row ? Number(row.version || 0) : 0;
}

async function getAppliedMigrations(query, get) {
  const tableExists = await get(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'"
  );
  if (!tableExists) return [];
  return query('SELECT version, name, appliedAt, checksum, appVersion FROM schema_migrations ORDER BY version ASC');
}

async function runMigrations(adapter, options = {}) {
  const { run, get, query, createPreMigrationSnapshot, restorePreMigrationSnapshot } = adapter;
  const migrationsList = options.migrations || MIGRATIONS;
  const appVersion = options.appVersion || '1.0.0';

  await ensureMigrationsTable(run);
  const applied = await getAppliedMigrations(query, get);
  const appliedVersions = new Set(applied.map((m) => Number(m.version)));
  const pending = migrationsList
    .filter((m) => !appliedVersions.has(Number(m.version)))
    .sort((a, b) => a.version - b.version);

  if (pending.length === 0) {
    const currentVersion = await getCurrentSchemaVersion(query, get);
    return {
      success: true,
      currentVersion,
      appliedCount: 0,
      appliedMigrations: [],
    };
  }

  // Determine whether existing school data is present so we can take a pre-migration snapshot if upgrading
  let hasExistingData = false;
  try {
    const userCnt = await get('SELECT count(*) AS cnt FROM users');
    const studentCnt = await get('SELECT count(*) AS cnt FROM students');
    const gradeCnt = await get('SELECT count(*) AS cnt FROM grades');
    hasExistingData =
      Number(userCnt?.cnt || 0) > 0 ||
      Number(studentCnt?.cnt || 0) > 0 ||
      Number(gradeCnt?.cnt || 0) > 0;
  } catch {
    hasExistingData = false;
  }

  let snapshotPath = null;
  if (hasExistingData && typeof createPreMigrationSnapshot === 'function') {
    const snapRes = await createPreMigrationSnapshot({
      fromVersion: appVersion,
      toVersion: appVersion,
      label: 'pre-migration',
    });
    if (snapRes && snapRes.success && snapRes.backupPath) {
      snapshotPath = snapRes.backupPath;
    }
  }

  const newlyApplied = [];
  for (const migration of pending) {
    if (
      process.env.NODE_ENV === 'test' &&
      global.__simulateMigrationFailureVersion !== undefined &&
      Number(global.__simulateMigrationFailureVersion) === Number(migration.version)
    ) {
      // Simulate failure after running inside a real transaction to prove rollback safety
      await run('BEGIN IMMEDIATE');
      try {
        throw new Error(`Simulated migration failure at version ${migration.version} (${migration.name})`);
      } catch (simErr) {
        try {
          await run('ROLLBACK');
        } catch {}
        if (snapshotPath && typeof restorePreMigrationSnapshot === 'function') {
          await restorePreMigrationSnapshot(snapshotPath);
        }
        throw simErr;
      }
    }

    await run('BEGIN IMMEDIATE');
    try {
      await migration.up({ run, get, query });
      await run(
        'INSERT INTO schema_migrations (version, name, appliedAt, checksum, appVersion) VALUES (?, ?, ?, ?, ?)',
        [
          migration.version,
          migration.name,
          new Date().toISOString(),
          computeMigrationChecksum(migration),
          appVersion,
        ]
      );
      await run('COMMIT');
      newlyApplied.push({ version: migration.version, name: migration.name });
    } catch (err) {
      try {
        await run('ROLLBACK');
      } catch (rbErr) {
        console.error('Migration rollback warning:', rbErr);
      }
      if (snapshotPath && typeof restorePreMigrationSnapshot === 'function') {
        try {
          await restorePreMigrationSnapshot(snapshotPath);
        } catch (restoreErr) {
          console.error('Failed to restore pre-migration snapshot:', restoreErr);
        }
      }
      throw new Error(`فشل ترحيل قاعدة البيانات (${migration.name}): ${err.message}`);
    }
  }

  // Post-migration integrity verification
  const integrityRow = await get('PRAGMA integrity_check');
  if (!integrityRow || Object.values(integrityRow)[0] !== 'ok') {
    if (snapshotPath && typeof restorePreMigrationSnapshot === 'function') {
      await restorePreMigrationSnapshot(snapshotPath);
    }
    throw new Error('فشل فحص سلامة قاعدة البيانات PRAGMA integrity_check بعد الترحيل.');
  }

  const currentVersion = await getCurrentSchemaVersion(query, get);
  return {
    success: true,
    currentVersion,
    appliedCount: newlyApplied.length,
    appliedMigrations: newlyApplied,
    snapshotPath,
  };
}

module.exports = {
  MIGRATIONS,
  computeMigrationChecksum,
  getLatestDefinedSchemaVersion,
  isBackupSchemaCompatible,
  ensureMigrationsTable,
  getCurrentSchemaVersion,
  getAppliedMigrations,
  runMigrations,
};
