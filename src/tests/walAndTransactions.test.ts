import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sqliteDb = require('../../electron/database.cjs');

async function runWalAndTransactionsTests() {
  console.log('--------------------------------------------------');
  console.log('⚡ Running SQLite WAL, Pragmas & Atomic Transactions Tests...');
  console.log('--------------------------------------------------\n');

  process.env.NODE_ENV = 'test';
  await sqliteDb._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data-wal');
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testDataDir, { recursive: true });

  sqliteDb._reopenDb();
  await sqliteDb.initDb();

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      console.log(`  ✅ PASSED: ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  ❌ FAILED: ${name}`);
      console.error(`     ${err?.stack || err?.message || err}`);
      failed++;
    }
  }

  const suffix = Date.now();
  const ayId = `ay-wal-${suffix}`;
  const clsId = `cls-wal-${suffix}`;
  const secId = `sec-wal-${suffix}`;

  await test('1. WAL Journal Mode & Pragmas are correctly configured', async () => {
    const journalModeRow = await sqliteDb.get('PRAGMA journal_mode');
    assert.strictEqual(
      String(journalModeRow?.journal_mode || '').toLowerCase(),
      'wal',
      'SQLite journal_mode must be WAL'
    );

    const syncRow = await sqliteDb.get('PRAGMA synchronous');
    assert.ok(syncRow !== null, 'synchronous pragma should be readable');

    const fkRow = await sqliteDb.get('PRAGMA foreign_keys');
    assert.strictEqual(Number(fkRow?.foreign_keys || 0), 1, 'foreign_keys must be ON (1)');
  });

  await test('2. Atomic Transactions: Successful Commit', async () => {
    const res = await sqliteDb.withTransaction(async (tx: any) => {
      await tx.run('INSERT INTO academic_years (id, name, isCurrent) VALUES (?, ?, ?)', [ayId, '2026-2027', 1]);
      await tx.run('INSERT INTO classes (id, name, stage, "order", academicYearId) VALUES (?, ?, ?, ?, ?)', [
        clsId,
        'السادس الإعدادي',
        'إعدادي',
        1,
        ayId,
      ]);
      await tx.run('INSERT INTO sections (id, classId, name) VALUES (?, ?, ?)', [
        secId,
        clsId,
        'أ',
      ]);
      return { success: true };
    });

    assert.strictEqual(res.success, true);
    const cls = await sqliteDb.get('SELECT * FROM classes WHERE id = ?', [clsId]);
    assert.ok(cls, 'Class should be persisted after transaction commit');
    assert.strictEqual(cls.name, 'السادس الإعدادي');
  });

  await test('3. Atomic Transactions: Rollback on Error', async () => {
    const countBefore = await sqliteDb.get('SELECT count(*) as cnt FROM students');
    
    let caughtError = false;
    try {
      await sqliteDb.withTransaction(async (tx: any) => {
        await tx.run('INSERT INTO students (id, name, academicYearId, classId, sectionId) VALUES (?, ?, ?, ?, ?)', [
          `stu-rollback-${suffix}`,
          'طالب للتراجع',
          ayId,
          clsId,
          secId,
        ]);
        await tx.run('INSERT INTO students (id, name, academicYearId, classId, sectionId) VALUES (?, ?, ?, ?, ?)', [
          `stu-rollback-${suffix}`,
          'طالب مكرر يسبب خطأ',
          ayId,
          clsId,
          secId,
        ]);
      });
    } catch {
      caughtError = true;
    }

    assert.strictEqual(caughtError, true, 'Transaction must throw on error');
    const countAfter = await sqliteDb.get('SELECT count(*) as cnt FROM students');
    assert.strictEqual(countAfter.cnt, countBefore.cnt, 'All changes within failed transaction must be rolled back');
  });

  await test('4. Backup with WAL checkpoint and Restore integrity', async () => {
    // Insert test data
    await sqliteDb.upsertStudent({
      id: `stu-backup-${suffix}`,
      name: 'طالب النسخة الاحتياطية',
      academicYearId: ayId,
      classId: clsId,
      sectionId: secId,
      seatNumber: 10,
    });

    const backupRes = await sqliteDb.createBackup();
    assert.strictEqual(backupRes.success, true, 'Backup creation must succeed');
    assert.ok(backupRes.path && fs.existsSync(backupRes.path), 'Backup file must exist on disk');

    // Mutate data
    await sqliteDb.upsertStudent({
      id: `stu-backup-${suffix}`,
      name: 'طالب معدل بعد النسخة',
      academicYearId: ayId,
      classId: clsId,
      sectionId: secId,
      seatNumber: 10,
    });

    // Restore from backup
    const restoreRes = await sqliteDb.restoreDb(backupRes.path);
    assert.strictEqual(restoreRes.success, true, 'Restore database must succeed');

    const restoredStu = await sqliteDb.get('SELECT * FROM students WHERE id = ?', [`stu-backup-${suffix}`]);
    assert.strictEqual(restoredStu.name, 'طالب النسخة الاحتياطية', 'Restored data must match backup state');
  });

  await sqliteDb._closeDb();
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }

  console.log('\n--------------------------------------------------');
  console.log(`⚡ WAL & Transactions Test Results: ${passed} Passed, ${failed} Failed`);
  console.log('--------------------------------------------------');

  if (failed > 0) {
    process.exit(1);
  }
}

runWalAndTransactionsTests().catch((err) => {
  console.error('Fatal WAL & transactions test error:', err);
  process.exit(1);
});
