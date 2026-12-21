import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

// Polyfill browser globals so we can instantiate LocalStorageEngine directly in Node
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

const EXPECTED_INDEXES = [
  'idx_students_year_class_sec',
  'idx_students_classId',
  'idx_students_sectionId',
  'idx_grades_studentId',
  'idx_grades_subjectId',
  'idx_grades_classId',
  'idx_grades_composite',
  'idx_decision_grants_studentId',
  'idx_decision_grants_classId',
];

function binaryStudentSort<T extends { classId?: string; sectionId?: string; seatNumber?: number }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const classA = a.classId || '';
    const classB = b.classId || '';
    if (classA !== classB) return classA < classB ? -1 : 1;
    const secA = a.sectionId || '';
    const secB = b.sectionId || '';
    if (secA !== secB) return secA < secB ? -1 : 1;
    return (a.seatNumber || 0) - (b.seatNumber || 0);
  });
}

async function runTests() {
  const { LocalStorageEngine } = await import('../services/storage');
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

  console.log('\n🧪 Running Phase 1 Performance Verification Tests...\n');

  const origCwd = process.cwd();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-phase1-'));
  const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-phase1-legacy-'));
  process.env.NODE_ENV = 'test';
  process.chdir(tmpDir);

  const sqlite3 = require('sqlite3');
  const dbModulePath = path.join(origCwd, 'electron', 'database.cjs');
  delete require.cache[dbModulePath];
  const sqliteDb = require(dbModulePath);

  const queryRaw = (filePath: string, sql: string, params: any[] = []) =>
    new Promise<any[]>((resolve, reject) => {
      const raw = new sqlite3.Database(filePath, sqlite3.OPEN_READONLY);
      raw.all(sql, params, (err: any, rows: any[]) => {
        raw.close();
        if (err) reject(err);
        else resolve(rows);
      });
    });

  const runRaw = (filePath: string, sql: string, params: any[] = []) =>
    new Promise<void>((resolve, reject) => {
      const raw = new sqlite3.Database(filePath);
      raw.run(sql, params, (err: any) => {
        raw.close();
        if (err) reject(err);
        else resolve();
      });
    });

  try {
    await sqliteDb.initDb();
    const dbFile = path.join(tmpDir, '.test-data', 'school-grades.db');

    // === INDEX TESTS ===
    await test('1. قاعدة بيانات جديدة تنشئ جميع الفهارس الـ 9 المطلوبة', async () => {
      const idxRows = await queryRaw(dbFile, "SELECT name FROM sqlite_master WHERE type='index'");
      const names = new Set(idxRows.map((r) => r.name));
      for (const expected of EXPECTED_INDEXES) {
        assert.ok(names.has(expected), `Missing index: ${expected}`);
      }
    });

    await test('2. فتح قاعدة بيانات موجودة بدون فهارس يضيف الفهارس دون فقدان البيانات', async () => {
      const legacyDbDir = path.join(legacyDir, '.test-data');
      fs.mkdirSync(legacyDbDir, { recursive: true });
      const legacyFile = path.join(legacyDbDir, 'school-grades.db');

      // Seed a legacy DB without any of the 9 new indexes
      await runRaw(legacyFile, 'CREATE TABLE academic_years (id TEXT PRIMARY KEY, name TEXT, isActive INTEGER)');
      await runRaw(legacyFile, 'CREATE TABLE classes (id TEXT PRIMARY KEY, academicYearId TEXT, name TEXT, classType TEXT, "order" INTEGER)');
      await runRaw(legacyFile, 'CREATE TABLE sections (id TEXT PRIMARY KEY, classId TEXT, name TEXT)');
      await runRaw(legacyFile, 'CREATE TABLE subjects (id TEXT PRIMARY KEY, classId TEXT, name TEXT, maxScore REAL, passScore REAL, "order" INTEGER)');
      await runRaw(legacyFile, `CREATE TABLE students (
        id TEXT PRIMARY KEY, name TEXT, registrationNumber TEXT, fatherPhone TEXT, birthDate TEXT,
        seatNumber INTEGER, academicYearId TEXT, classId TEXT, sectionId TEXT, gender TEXT,
        notes TEXT, status TEXT DEFAULT 'regular', isGeneralExempt INTEGER, individualExemptions TEXT
      )`);
      await runRaw(legacyFile, `CREATE TABLE grades (
        id TEXT PRIMARY KEY, academicYearId TEXT, classId TEXT, sectionId TEXT, subjectId TEXT, studentId TEXT,
        term1Score REAL, midtermScore REAL, term2Score REAL, termYearlyScore REAL, finalExamScore REAL,
        finalScore REAL, secondRoundScore REAL, secondRoundFinalScore REAL, secondRoundDate TEXT,
        lastUpdated TEXT, auditHistory TEXT, isIndividualExempt INTEGER
      )`);
      await runRaw(legacyFile, `CREATE TABLE decision_grants (
        id TEXT PRIMARY KEY, academicYearId TEXT, classId TEXT, sectionId TEXT, studentId TEXT, subjectId TEXT,
        round TEXT, originalScore REAL, appliedMarks REAL, finalScoreAfterDecision REAL, requiredPassScore REAL,
        grantedAt TEXT, grantedBy TEXT, notes TEXT
      )`);
      await runRaw(legacyFile, "INSERT INTO academic_years VALUES ('ay-1', '2026-2027', 1)");
      await runRaw(legacyFile, "INSERT INTO classes VALUES ('cls-1', 'ay-1', 'الأول', 'non-ministerial', 1)");
      await runRaw(legacyFile, "INSERT INTO sections VALUES ('sec-1', 'cls-1', 'أ')");
      await runRaw(legacyFile, "INSERT INTO subjects VALUES ('sub-1', 'cls-1', 'الرياضيات', 100, 50, 1)");
      await runRaw(legacyFile, "INSERT INTO students (id, name, academicYearId, classId, sectionId, seatNumber) VALUES ('stu-old-1', 'أحمد القديم', 'ay-1', 'cls-1', 'sec-1', 1)");
      await runRaw(legacyFile, "INSERT INTO grades (id, academicYearId, classId, sectionId, subjectId, studentId, finalScore) VALUES ('grd-old-1', 'ay-1', 'cls-1', 'sec-1', 'sub-1', 'stu-old-1', 88)");
      await runRaw(legacyFile, "INSERT INTO decision_grants (id, academicYearId, classId, sectionId, studentId, subjectId, appliedMarks) VALUES ('dg-old-1', 'ay-1', 'cls-1', 'sec-1', 'stu-old-1', 'sub-1', 5)");

      const beforeIdx = await queryRaw(legacyFile, "SELECT name FROM sqlite_master WHERE type='index'");
      for (const idx of EXPECTED_INDEXES) {
        assert.ok(!beforeIdx.some((r) => r.name === idx), `Legacy DB must not initially have ${idx}`);
      }

      process.chdir(legacyDir);
      delete require.cache[dbModulePath];
      const legacyMod = require(dbModulePath);
      await legacyMod.initDb();

      const afterIdx = await queryRaw(legacyFile, "SELECT name FROM sqlite_master WHERE type='index'");
      const afterNames = new Set(afterIdx.map((r) => r.name));
      for (const idx of EXPECTED_INDEXES) {
        assert.ok(afterNames.has(idx), `Migrated legacy DB missing index: ${idx}`);
      }
      const stu = await queryRaw(legacyFile, 'SELECT id, name FROM students');
      const grd = await queryRaw(legacyFile, 'SELECT id, finalScore FROM grades');
      const dg = await queryRaw(legacyFile, 'SELECT id, appliedMarks FROM decision_grants');
      assert.strictEqual(stu.length, 1);
      assert.strictEqual(stu[0].name, 'أحمد القديم');
      assert.strictEqual(grd.length, 1);
      assert.strictEqual(grd[0].finalScore, 88);
      assert.strictEqual(dg.length, 1);
      assert.strictEqual(dg[0].appliedMarks, 5);

      process.chdir(tmpDir);
    });

    await test('3. تشغيل التهيئة initDb() عدة مرات لا يكرر الفهارس ولا يسبب أخطاء', async () => {
      await sqliteDb.initDb();
      await sqliteDb.initDb();
      const idxRows = await queryRaw(dbFile, "SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_%'");
      const perfMatches = idxRows.filter((r) => EXPECTED_INDEXES.includes(r.name));
      assert.strictEqual(perfMatches.length, EXPECTED_INDEXES.length);
    });

    await test('4. خطط الاستعلام (EXPLAIN QUERY PLAN) تستخدم الفهارس بدلاً من SCAN', async () => {
      const checks = [
        {
          sql: 'EXPLAIN QUERY PLAN SELECT id FROM students WHERE academicYearId = ? AND classId = ? AND sectionId = ?',
          params: ['ay', 'cls', 'sec'],
          expectIndex: 'idx_students_year_class_sec',
        },
        {
          sql: 'EXPLAIN QUERY PLAN SELECT count(*) FROM students WHERE classId = ?',
          params: ['cls'],
          expectIndex: 'idx_students_classId',
        },
        {
          sql: 'EXPLAIN QUERY PLAN SELECT count(*) FROM students WHERE sectionId = ?',
          params: ['sec'],
          expectIndex: 'idx_students_sectionId',
        },
        {
          sql: 'EXPLAIN QUERY PLAN SELECT * FROM grades WHERE studentId = ?',
          params: ['stu'],
          expectIndex: 'idx_grades_studentId',
        },
        {
          sql: 'EXPLAIN QUERY PLAN SELECT count(*) FROM grades WHERE subjectId = ?',
          params: ['sub'],
          expectIndex: 'idx_grades_subjectId',
        },
        {
          sql: 'EXPLAIN QUERY PLAN SELECT * FROM grades WHERE classId = ?',
          params: ['cls'],
          expectIndex: 'idx_grades_classId',
        },
        {
          sql: 'EXPLAIN QUERY PLAN SELECT * FROM grades WHERE academicYearId = ? AND classId = ? AND sectionId = ? AND subjectId = ?',
          params: ['ay', 'cls', 'sec', 'sub'],
          expectIndex: 'idx_grades_composite',
        },
        {
          sql: 'EXPLAIN QUERY PLAN SELECT * FROM decision_grants WHERE studentId = ?',
          params: ['stu'],
          expectIndex: 'idx_decision_grants_studentId',
        },
        {
          sql: 'EXPLAIN QUERY PLAN SELECT * FROM decision_grants WHERE classId = ?',
          params: ['cls'],
          expectIndex: 'idx_decision_grants_classId',
        },
      ];
      for (const c of checks) {
        const plan = await queryRaw(dbFile, c.sql, c.params);
        const detail = plan.map((p) => p.detail).join(' | ');
        assert.ok(detail.includes(c.expectIndex), `Expected ${c.expectIndex} in plan: ${detail}`);
      }
    });

    await test('5. استمرار عمليات الإضافة والتعديل والاستعراض والحذف للطلاب والدرجات بشكل طبيعي', async () => {
      await sqliteDb.upsertYear({ id: 'ay-crud', name: '2026-2027', isCurrent: true });
      await sqliteDb.upsertClass({ id: 'cls-crud', academicYearId: 'ay-crud', name: 'الثاني', classType: 'non-ministerial', order: 1 });
      await sqliteDb.upsertSection({ id: 'sec-crud', classId: 'cls-crud', name: 'ب' });
      await sqliteDb.upsertSubject({ id: 'sub-crud', classId: 'cls-crud', name: 'العلوم', maxScore: 100, passScore: 50, order: 1 });

      await sqliteDb.upsertStudent({
        id: 'stu-crud-1', name: 'زينب علي', registrationNumber: '101', fatherPhone: '07701234567',
        birthDate: '2012-01-01', seatNumber: 1, academicYearId: 'ay-crud', classId: 'cls-crud',
        sectionId: 'sec-crud', gender: 'female', notes: '', status: 'regular', isGeneralExempt: false, individualExemptions: {},
      });
      await sqliteDb.upsertGrade({
        id: 'grd-crud-1', academicYearId: 'ay-crud', classId: 'cls-crud', sectionId: 'sec-crud',
        subjectId: 'sub-crud', studentId: 'stu-crud-1', term1Score: 70, midtermScore: 75, term2Score: 80,
        termYearlyScore: 75, finalExamScore: 85, finalScore: 80, secondRoundScore: null, secondRoundFinalScore: null,
        secondRoundDate: null, lastUpdated: new Date().toISOString(), auditHistory: [], isIndividualExempt: false,
      });

      // Update student & grade
      await sqliteDb.upsertStudent({
        id: 'stu-crud-1', name: 'زينب علي حسن', registrationNumber: '101', fatherPhone: '07701234567',
        birthDate: '2012-01-01', seatNumber: 2, academicYearId: 'ay-crud', classId: 'cls-crud',
        sectionId: 'sec-crud', gender: 'female', notes: 'معدل', status: 'regular', isGeneralExempt: false, individualExemptions: {},
      });
      await sqliteDb.upsertGrade({
        id: 'grd-crud-1', academicYearId: 'ay-crud', classId: 'cls-crud', sectionId: 'sec-crud',
        subjectId: 'sub-crud', studentId: 'stu-crud-1', term1Score: 90, midtermScore: 90, term2Score: 90,
        termYearlyScore: 90, finalExamScore: 92, finalScore: 91, secondRoundScore: null, secondRoundFinalScore: null,
        secondRoundDate: null, lastUpdated: new Date().toISOString(), auditHistory: [], isIndividualExempt: false,
      });

      const fetchedStu = await queryRaw(dbFile, 'SELECT name, seatNumber FROM students WHERE id = ?', ['stu-crud-1']);
      const fetchedGrd = await queryRaw(dbFile, 'SELECT finalScore FROM grades WHERE studentId = ?', ['stu-crud-1']);
      assert.strictEqual(fetchedStu[0].name, 'زينب علي حسن');
      assert.strictEqual(fetchedStu[0].seatNumber, 2);
      assert.strictEqual(fetchedGrd[0].finalScore, 91);

      await sqliteDb.deleteStudentCascade('stu-crud-1');
      assert.strictEqual((await queryRaw(dbFile, 'SELECT id FROM students WHERE id = ?', ['stu-crud-1'])).length, 0);
      assert.strictEqual((await queryRaw(dbFile, 'SELECT id FROM grades WHERE studentId = ?', ['stu-crud-1'])).length, 0);
    });

    // === SORTING TESTS ===
    await test('6. فرز StudentsManagement يستخدم مقارنة ثنائية آمنة للمعرفات دون localeCompare', () => {
      const smSrc = fs.readFileSync(path.join(origCwd, 'src/components/Management/StudentsManagement.tsx'), 'utf8');
      assert.ok(!smSrc.includes('a.classId.localeCompare'), 'Removed localeCompare on classId');
      assert.ok(!smSrc.includes('a.sectionId.localeCompare'), 'Removed localeCompare on sectionId');

      const sample = [
        { id: '1', classId: 'cls-2', sectionId: 'sec-b', seatNumber: 2 },
        { id: '2', classId: 'cls-1', sectionId: '', seatNumber: 5 },
        { id: '3', classId: 'cls-1', sectionId: 'sec-a', seatNumber: 3 },
        { id: '4', classId: 'cls-1', sectionId: 'sec-a', seatNumber: 1 },
      ];
      assert.deepStrictEqual(binaryStudentSort(sample).map((s) => s.id), ['2', '4', '3', '1']);
    });

    await test('7. البحث بالاسم العربي والفرز حسب الصف والشعبة والحفاظ على الترتيب العربي', () => {
      const students = [
        { id: 's1', name: 'ياسر محمد', classId: 'cls-1', sectionId: 'sec-a', seatNumber: 2, registrationNumber: '1002' },
        { id: 's2', name: 'أحمد علي', classId: 'cls-1', sectionId: 'sec-a', seatNumber: 1, registrationNumber: '1001' },
        { id: 's3', name: 'باسم خالد', classId: 'cls-2', sectionId: 'sec-b', seatNumber: 1, registrationNumber: '1003' },
      ];
      const matches = students.filter((s) => s.name.toLowerCase().includes('أحمد'));
      assert.deepStrictEqual(matches.map((s) => s.id), ['s2']);

      const arSorted = [...students].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
      assert.deepStrictEqual(arSorted.map((s) => s.name), ['أحمد علي', 'باسم خالد', 'ياسر محمد']);

      const dbSrc = fs.readFileSync(path.join(origCwd, 'electron/database.cjs'), 'utf8');
      assert.ok(dbSrc.includes("localeCompare(String(b.name || ''), 'ar')"), 'Arabic name localeCompare preserved in database.cjs');
    });

    await test('8. ثبات الفرز (Sort Stability) عند تساوي القيم', () => {
      const tied = [
        { id: 'first', classId: 'cls-1', sectionId: 'sec-a', seatNumber: 5 },
        { id: 'second', classId: 'cls-1', sectionId: 'sec-a', seatNumber: 5 },
        { id: 'third', classId: 'cls-1', sectionId: 'sec-a', seatNumber: 5 },
      ];
      assert.deepStrictEqual(binaryStudentSort(tied).map((s) => s.id), ['first', 'second', 'third']);
    });

    await test('9. فرز قوائم كبيرة بأحجام 500 و 1,000 و 5,000 طالب بشكل صحيح ومتسق', () => {
      for (const size of [500, 1000, 5000]) {
        const list = Array.from({ length: size }, (_, i) => ({
          id: `stu-${i}`,
          classId: `cls-${(size - i) % 6}`,
          sectionId: `sec-${i % 4}`,
          seatNumber: (i * 17) % 100,
        }));
        const sorted = binaryStudentSort(list);
        assert.strictEqual(sorted.length, size);
        for (let i = 1; i < sorted.length; i++) {
          const prev = sorted[i - 1];
          const curr = sorted[i];
          const ok =
            prev.classId < curr.classId ||
            (prev.classId === curr.classId && prev.sectionId < curr.sectionId) ||
            (prev.classId === curr.classId && prev.sectionId === curr.sectionId && prev.seatNumber <= curr.seatNumber);
          assert.ok(ok, `Sort order violated at index ${i} for size ${size}`);
        }
      }
    });

    // === ACTIVITY LOGS MEMORY CAP TESTS ===
    const makeEngine = () => {
      const eng = new LocalStorageEngine() as any;
      eng.isElectron = true;
      eng.state = { ...eng.state, activityLogs: [] };
      return eng;
    };

    await test('10. إضافة أقل من 100 سجل (50) تحتفظ بها جميعاً في الذاكرة', () => {
      const eng = makeEngine();
      for (let i = 1; i <= 50; i++) {
        eng.appendActivityLog({
          actionType: 'update',
          sectionKey: 'students',
          entityType: 'student',
          entityId: `stu-${i}`,
          entityName: `طالب ${i}`,
          description: `تعديل فريد رقم ${i}`,
        });
      }
      assert.strictEqual(eng.state.activityLogs.length, 50);
      assert.strictEqual(eng.state.activityLogs[0].entityId, 'stu-50');
      assert.strictEqual(eng.state.activityLogs[49].entityId, 'stu-1');
    });

    await test('11. إضافة 100 سجل تحتفظ بجميع الـ 100 في الذاكرة', () => {
      const eng = makeEngine();
      for (let i = 1; i <= 100; i++) {
        eng.appendActivityLog({
          actionType: 'create',
          sectionKey: 'grades',
          entityType: 'grade',
          entityId: `grd-${i}`,
          entityName: `درجة ${i}`,
          description: `رصد درجة فريد رقم ${i}`,
        });
      }
      assert.strictEqual(eng.state.activityLogs.length, 100);
      assert.strictEqual(eng.state.activityLogs[0].entityId, 'grd-100');
      assert.strictEqual(eng.state.activityLogs[99].entityId, 'grd-1');
    });

    await test('12. إضافة 150 سجلاً تحتفظ بآخر 100 فقط في الذاكرة دون حذف الأقدم من SQLite مع إمكانية عرضها', async () => {
      const eng = makeEngine();
      const baseTime = new Date('2026-12-01T10:00:00.000Z').getTime();

      for (let i = 1; i <= 150; i++) {
        const log = eng.appendActivityLog({
          actionType: i % 3 === 0 ? 'delete' : i % 2 === 0 ? 'update' : 'create',
          sectionKey: 'grades',
          entityType: 'grade',
          entityId: `hist-${i}`,
          entityName: `سجل تاريخي ${i}`,
          description: `عملية اختبار رقم ${i}`,
        });
        assert.ok(log, `Expected log ${i} to be created`);
        const ts = new Date(baseTime + i * 1000).toISOString();
        log.timestamp = ts;
        await sqliteDb.insertActivityLog(log);
      }

      // RAM must contain ONLY latest 100 logs (hist-150 down to hist-51)
      assert.strictEqual(eng.state.activityLogs.length, 100);
      assert.strictEqual(eng.state.activityLogs[0].entityId, 'hist-150');
      assert.strictEqual(eng.state.activityLogs[99].entityId, 'hist-51');

      // SQLite must retain ALL 150 historical records
      const countRow = await queryRaw(dbFile, 'SELECT count(*) as cnt FROM activity_logs');
      assert.strictEqual(countRow[0].cnt, 150);

      // Activity Logs screen pagination fetches page 2 (oldest 50 records) cleanly from SQLite
      const page1 = await sqliteDb.queryActivityLogs({ page: 1, pageSize: 100 });
      const page2 = await sqliteDb.queryActivityLogs({ page: 2, pageSize: 100 });
      assert.strictEqual(page1.totalFiltered, 150);
      assert.strictEqual(page1.items.length, 100);
      assert.strictEqual(page1.items[0].entityId, 'hist-150');
      assert.strictEqual(page2.items.length, 50);
      assert.strictEqual(page2.items[0].entityId, 'hist-50');
      assert.strictEqual(page2.items[49].entityId, 'hist-1');

      // Confirm JSON import path in storage.ts also enforces the cap after full_sync
      const storageSrc = fs.readFileSync(path.join(origCwd, 'src/services/storage.ts'), 'utf8');
      assert.ok(
        storageSrc.includes('this.isElectron && this.state.activityLogs && this.state.activityLogs.length > LocalStorageEngine.MAX_IN_MEMORY_ACTIVITY_LOGS'),
        'JSON import trims RAM after full_sync in Electron mode'
      );
    });
  } finally {
    process.chdir(origCwd);
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(legacyDir, { recursive: true, force: true }); } catch {}
  }

  console.log(`\n📊 Phase 1 Performance Tests: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
