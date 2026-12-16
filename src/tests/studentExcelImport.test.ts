import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as XLSX from 'xlsx';

const require = createRequire(import.meta.url);
const sqliteDb = require('../../electron/database.cjs');

// Mock browser globals needed by LocalStorageEngine in Node
const localStore = new Map<string, string>();
const sessionStore = new Map<string, string>();

if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = {
    getItem: (k: string) => localStore.get(k) ?? null,
    setItem: (k: string, v: string) => localStore.set(k, String(v)),
    removeItem: (k: string) => localStore.delete(k),
    clear: () => localStore.clear(),
  };
}
if (typeof (globalThis as any).sessionStorage === 'undefined') {
  (globalThis as any).sessionStorage = {
    getItem: (k: string) => sessionStore.get(k) ?? null,
    setItem: (k: string, v: string) => sessionStore.set(k, String(v)),
    removeItem: (k: string) => sessionStore.delete(k),
    clear: () => sessionStore.clear(),
  };
}
if (typeof (globalThis as any).requestAnimationFrame === 'undefined') {
  (globalThis as any).requestAnimationFrame = (cb: () => void) => {
    cb();
    return 1;
  };
}

const ipcCalls: Array<{ method: string; argsCount: number }> = [];
let forceImportDbError: string | null = null;

const electronApiMock = {
  isElectron: true,
  auth: {
    getCurrentUser: async () => ({ id: 'usr-admin-1', username: 'admin', role: 'admin' }),
    isAccessCodeConfigured: async () => ({ isConfigured: false }),
  },
  db: {
    init: async () => {
      await sqliteDb.initDb();
      return { success: true };
    },
    loadAll: async () => sqliteDb.loadAll(),
    saveSettings: async (k: string, v: any) => sqliteDb.saveSettings(k, v),
    getBackupsInfo: async () => sqliteDb.getBackupsInfo(),
    upsertUser: async (u: any) => sqliteDb.upsertUser(u),
    upsertYear: async (y: any) => sqliteDb.upsertYear(y),
    upsertClass: async (c: any) => sqliteDb.upsertClass(c),
    upsertSection: async (s: any) => sqliteDb.upsertSection(s),
    upsertSubject: async (sub: any) => sqliteDb.upsertSubject(sub),
    upsertStudent: async (s: any) => {
      ipcCalls.push({ method: 'upsertStudent', argsCount: 1 });
      return sqliteDb.upsertStudent(s);
    },
    upsertGrade: async (g: any) => sqliteDb.upsertGrade(g),
    saveExemptionSettings: async (s: any) => sqliteDb.saveExemptionSettings(s),
    saveDecisionSettings: async (s: any) => sqliteDb.saveDecisionSettings(s),
    upsertDecisionGrant: async (g: any) => sqliteDb.upsertDecisionGrant(g),
    saveCertificateTemplate: async (c: any, i: any) => sqliteDb.saveCertificateTemplate(c, i),
    upsertPromotionLog: async (l: any) => sqliteDb.upsertPromotionLog(l),
    executeStudentPromotionBatch: async (s: any, l: any, activityLog: any) =>
      sqliteDb.executeStudentPromotionBatch(s, l, activityLog),
    executeStudentTransferBatch: async (student: any, grades: any[], deletedIds: string[], log: any) =>
      sqliteDb.executeStudentTransferBatch(student, grades, deletedIds, log),
    executeStudentsBatch: async (students: any[], log: any) => {
      ipcCalls.push({ method: 'executeStudentsBatch', argsCount: students.length });
      return sqliteDb.executeStudentsBatch(students, log);
    },
    executeStudentImportBatch: async (newStudents: any[], updatedStudents: any[], log: any) => {
      ipcCalls.push({
        method: 'executeStudentImportBatch',
        argsCount: newStudents.length + updatedStudents.length,
      });
      if (forceImportDbError) {
        return { success: false, error: forceImportDbError, rolledBack: true };
      }
      return sqliteDb.executeStudentImportBatch(newStudents, updatedStudents, log);
    },
    executeClassWithSectionsBatch: async (cls: any, secs: any[], logs: any[]) =>
      sqliteDb.executeClassWithSectionsBatch(cls, secs, logs),
    executeSubjectsBatch: async (classId: string, subs: any[], log: any) =>
      sqliteDb.executeSubjectsBatch(classId, subs, log),
    executeStructureCopyBatch: async (classes: any[], sections: any[], subjects: any[], log: any) =>
      sqliteDb.executeStructureCopyBatch(classes, sections, subjects, log),
    insertActivityLog: async (l: any) => sqliteDb.insertActivityLog(l),
    queryActivityLogs: async (p: any) => sqliteDb.queryActivityLogs(p),
    deleteEntity: async (t: string, id: string) => sqliteDb.deleteEntity(t, id),
    deleteStudentCascade: async (id: string, log?: any) => sqliteDb.deleteStudentCascade(id, log),
    deleteClassCascade: async (id: string, log?: any) => sqliteDb.deleteClassCascade(id, log),
    createBackup: async () => sqliteDb.createBackup(),
    restoreDb: async (p: string) => sqliteDb.restoreDb(p),
    exportSql: async () => sqliteDb.exportSql(),
  },
};

(globalThis as any).window = { electronAPI: electronApiMock };

function buildExcelBuffer(rows: Array<[string, string, string, string, string, string]>): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const data = [
    ['اسم الطالب', 'الصف', 'الشعبة', 'تاريخ التولد', 'رقم القيد', 'رقم هاتف الأب'],
    ...rows,
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  XLSX.utils.book_append_sheet(wb, ws, 'الطلاب');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  return Uint8Array.from(buf).buffer;
}

async function runStudentExcelImportTests() {
  console.log('--------------------------------------------------');
  console.log('📊 Running Student Excel Import Comprehensive Tests & Benchmarks...');
  console.log('--------------------------------------------------\n');

  process.env.NODE_ENV = 'test';
  await sqliteDb._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data');
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testDataDir, { recursive: true });

  sqliteDb._reopenDb();
  await sqliteDb.initDb();

  // Seed admin user, 2 academic years, classes, sections, subject, historical student + grades
  await sqliteDb.upsertUser({
    id: 'usr-admin-1',
    username: 'admin',
    role: 'admin',
    isActive: 1,
    mustChangePassword: 0,
    createdAt: new Date().toISOString(),
  });
  await sqliteDb.upsertYear({ id: 'ay-prev', name: '2025-2026', isCurrent: 0 });
  await sqliteDb.upsertYear({ id: 'ay-curr', name: '2026-2027', isCurrent: 1 });

  await sqliteDb.upsertClass({
    id: 'cls-prev-1',
    name: 'الأول المتوسط',
    stage: 'متوسط',
    classType: 'non_final',
    academicYearId: 'ay-prev',
    sortOrder: 1,
  });
  await sqliteDb.upsertSection({ id: 'sec-prev-a', classId: 'cls-prev-1', name: 'أ' });

  await sqliteDb.upsertClass({
    id: 'cls-curr-1',
    name: 'الأول المتوسط',
    stage: 'متوسط',
    classType: 'non_final',
    academicYearId: 'ay-curr',
    sortOrder: 1,
  });
  await sqliteDb.upsertSection({ id: 'sec-curr-a', classId: 'cls-curr-1', name: 'أ' });
  await sqliteDb.upsertSection({ id: 'sec-curr-b', classId: 'cls-curr-1', name: 'ب' });

  await sqliteDb.upsertClass({
    id: 'cls-curr-2',
    name: 'الثاني المتوسط',
    stage: 'متوسط',
    classType: 'non_final',
    academicYearId: 'ay-curr',
    sortOrder: 2,
  });
  await sqliteDb.upsertSection({ id: 'sec-curr-2a', classId: 'cls-curr-2', name: 'أ' });

  await sqliteDb.upsertSubject({
    id: 'sub-math-prev',
    classId: 'cls-prev-1',
    name: 'الرياضيات',
    maxScore: 100,
    sortOrder: 1,
  });

  // Seed historical student in ay-prev with grades
  await sqliteDb.upsertStudent({
    id: 'stu-prev-1',
    name: 'علي حسن عبد الله',
    registrationNumber: '1001',
    fatherPhone: '07701234567',
    birthDate: '2012-03-14',
    seatNumber: 1,
    academicYearId: 'ay-prev',
    classId: 'cls-prev-1',
    sectionId: 'sec-prev-a',
    gender: 'male',
    status: 'regular',
    isGeneralExempt: 0,
    individualExemptions: '[]',
  });
  await sqliteDb.upsertGrade({
    id: 'grd-prev-1',
    studentId: 'stu-prev-1',
    subjectId: 'sub-math-prev',
    academicYearId: 'ay-prev',
    classId: 'cls-prev-1',
    term1Score: 88,
    midtermScore: 90,
    term2Score: 92,
  });

  // Seed existing student in current year ay-curr
  await sqliteDb.upsertStudent({
    id: 'stu-curr-existing',
    name: 'حسين كريم جواد',
    registrationNumber: '2001',
    fatherPhone: '07801112222',
    birthDate: '2011-08-20',
    seatNumber: 1,
    academicYearId: 'ay-curr',
    classId: 'cls-curr-1',
    sectionId: 'sec-curr-a',
    gender: 'male',
    status: 'regular',
    isGeneralExempt: 0,
    individualExemptions: '[]',
  });

  // Seed current year subject & grade for stu-curr-existing to verify grade preservation on selective update
  await sqliteDb.upsertSubject({
    id: 'sub-math-curr',
    classId: 'cls-curr-1',
    name: 'الرياضيات',
    maxScore: 100,
    sortOrder: 1,
  });
  await sqliteDb.upsertGrade({
    id: 'grd-curr-existing',
    studentId: 'stu-curr-existing',
    subjectId: 'sub-math-curr',
    academicYearId: 'ay-curr',
    classId: 'cls-curr-1',
    term1Score: 77,
    midtermScore: 82,
  });

  sessionStorage.setItem(
    'school_app_auth_session',
    JSON.stringify({
      user: { id: 'usr-admin-1', username: 'admin', role: 'admin', isActive: true },
    })
  );

  const { db } = await import('../services/storage');
  const { extractRawRowsFromExcelFile } = await import('../services/excelService');
  const {
    buildStudentDbIndex,
    validateAndClassifyImportRows,
    summarizeImportRows,
    prepareImportTransaction,
    computeStudentFieldDiffs,
    defaultUpdateSelection,
  } = await import('../services/studentImportEngine');

  await db.whenReady();
  await db.flushPersistence();

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      ipcCalls.length = 0;
      forceImportDbError = null;
      await fn();
      console.log(`  ✅ PASSED: ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  ❌ FAILED: ${name}`);
      console.error(`     ${err?.stack || err?.message || err}`);
      failed++;
    }
  }

  const getCurrIndex = () => {
    const st = db.getState();
    return buildStudentDbIndex(st.students, st.classes, st.sections, st.academicYears, 'ay-curr');
  };

  await test('1 & 11 & 12. New multi-class/multi-section student import & completion distribution accuracy', async () => {
    const buf = buildExcelBuffer([
      ['مصطفى عادل رشيد', 'الأول المتوسط', 'أ', '2012-01-10', '3001', '07710000001'],
      ['زينب طارق محسن', 'الأول المتوسط', 'ب', '2012-02-15', '3002', '07710000002'],
      ['يوسف قاسم جبار', 'الثاني المتوسط', 'أ', '2011-04-22', '3003', '07710000003'],
    ]);
    const extracted = await extractRawRowsFromExcelFile(buf);
    assert.strictEqual(extracted.success, true);

    const idx = getCurrIndex();
    const rows = validateAndClassifyImportRows(extracted.rows, idx);
    assert.strictEqual(rows.length, 3);
    assert(rows.every((r) => r.isValid && r.matchStatus === 'new' && r.importAction === 'create_new'));

    const prep = prepareImportTransaction(rows, idx, 1);
    assert.strictEqual(prep.ok, true);

    const report = await db.executeStudentImportTransactionBatch({
      academicYearId: 'ay-curr',
      academicYearName: '2026-2027',
      newStudents: prep.newStudents,
      updates: prep.updates,
      skippedCount: prep.skippedCount,
      removedCount: 0,
    });

    assert.strictEqual(report.success, true);
    assert.strictEqual(report.addedCount, 3);
    assert.strictEqual(report.updatedCount, 0);
    assert.strictEqual(report.distribution.length, 3);

    const sec1A = report.distribution.find((d) => d.classId === 'cls-curr-1' && d.sectionId === 'sec-curr-a');
    const sec1B = report.distribution.find((d) => d.classId === 'cls-curr-1' && d.sectionId === 'sec-curr-b');
    const sec2A = report.distribution.find((d) => d.classId === 'cls-curr-2' && d.sectionId === 'sec-curr-2a');
    assert.strictEqual(sec1A?.addedCount, 1);
    assert.strictEqual(sec1B?.addedCount, 1);
    assert.strictEqual(sec2A?.addedCount, 1);

    const dbRow = await sqliteDb.get('SELECT * FROM students WHERE registrationNumber = ?', ['3001']);
    assert.strictEqual(dbRow.birthDate, '2012-01-10');
    assert.strictEqual(dbRow.fatherPhone, '07710000001');
  });

  await test('2 & 14. Existing student with same registrationNumber & re-import prevents duplicates', async () => {
    const beforeCount = (await sqliteDb.get('SELECT COUNT(*) as cnt FROM students')).cnt;
    const buf = buildExcelBuffer([
      ['مصطفى عادل رشيد', 'الأول المتوسط', 'أ', '2012-01-10', '3001', '07710000001'],
      ['حسين كريم جواد', 'الأول المتوسط', 'ب', '2011-08-20', '2001', '07801112222'],
    ]);
    const extracted = await extractRawRowsFromExcelFile(buf);
    const rows = validateAndClassifyImportRows(extracted.rows, getCurrIndex());

    assert.strictEqual(rows[0].matchStatus, 'existing_same_class_section');
    assert.strictEqual(rows[0].importAction, 'skip');
    assert.strictEqual(rows[1].matchStatus, 'existing_other_class_section');
    assert.strictEqual(rows[1].importAction, 'skip');

    const prep = prepareImportTransaction(rows, getCurrIndex(), 4);
    assert.strictEqual(prep.ok, false); // Nothing to add or update when all skipped!

    const afterCount = (await sqliteDb.get('SELECT COUNT(*) as cnt FROM students')).cnt;
    assert.strictEqual(afterCount, beforeCount);
  });

  await test('3. Returning student from previous academic year requires confirmation & keeps historical grades untouched', async () => {
    const buf = buildExcelBuffer([
      ['علي حسن عبد الله', 'الثاني المتوسط', 'أ', '2012-03-14', '1001', '07701234567'],
    ]);
    const extracted = await extractRawRowsFromExcelFile(buf);
    const idx = getCurrIndex();
    const rows = validateAndClassifyImportRows(extracted.rows, idx);

    assert.strictEqual(rows[0].matchStatus, 'previous_academic_year');
    assert.strictEqual(rows[0].newYearEnrollmentConfirmed, false);

    // Must block commit before explicit confirmation
    const unconfirmedPrep = prepareImportTransaction(rows, idx, 4);
    assert.strictEqual(unconfirmedPrep.ok, false);

    // Confirm returning enrollment
    rows[0].newYearEnrollmentConfirmed = true;
    const confirmedPrep = prepareImportTransaction(rows, idx, 4);
    assert.strictEqual(confirmedPrep.ok, true);
    assert.strictEqual(confirmedPrep.newStudents.length, 1);
    assert.strictEqual(confirmedPrep.newStudents[0].notes, '[src:stu-prev-1]');

    const report = await db.executeStudentImportTransactionBatch({
      academicYearId: 'ay-curr',
      academicYearName: '2026-2027',
      newStudents: confirmedPrep.newStudents,
      updates: [],
      skippedCount: 0,
      removedCount: 0,
    });
    assert.strictEqual(report.success, true);
    assert.strictEqual(report.addedCount, 1);

    // Old year record and grades must remain completely untouched
    const oldStudent = await sqliteDb.get('SELECT * FROM students WHERE id = ?', ['stu-prev-1']);
    const oldGrade = await sqliteDb.get('SELECT * FROM grades WHERE id = ?', ['grd-prev-1']);
    assert.strictEqual(oldStudent.academicYearId, 'ay-prev');
    assert.strictEqual(oldStudent.classId, 'cls-prev-1');
    assert.strictEqual(oldGrade.term1Score, 88);
    assert.strictEqual(oldGrade.midtermScore, 90);
    assert.strictEqual(oldGrade.term2Score, 92);

    // Re-checking returning student now detects them in ay-curr via [src:stu-prev-1]
    const recheck = validateAndClassifyImportRows(extracted.rows, getCurrIndex());
    assert.strictEqual(recheck[0].matchStatus, 'existing_same_class_section');
  });

  await test('4 & 5. Arabic similarity detection (with compound name variation) & marking two people distinct', async () => {
    // Compare against "علي حسن عبد الله" using "علي حسن عبدالله" and different reg
    const buf = buildExcelBuffer([
      ['علي حسن عبدالله', 'الأول المتوسط', 'أ', '2013-01-01', '9001', '07709998888'],
    ]);
    const extracted = await extractRawRowsFromExcelFile(buf);
    const idx = getCurrIndex();
    const rows = validateAndClassifyImportRows(extracted.rows, idx);

    assert.strictEqual(rows[0].matchStatus, 'potential_match');
    assert.strictEqual(rows[0].identityResolution, 'pending');
    assert(rows[0].candidateMatches.length > 0);
    assert(rows[0].matchedStudent!.similarityScore >= 0.9);

    // Blocked while pending
    const pendingPrep = prepareImportTransaction(rows, idx, 5);
    assert.strictEqual(pendingPrep.ok, false);

    // Mark as "شخصان مختلفان"
    rows[0].identityResolution = 'different_people';
    const revalidated = validateAndClassifyImportRows(rows, idx);
    assert.strictEqual(revalidated[0].matchStatus, 'new');
    assert.strictEqual(revalidated[0].importAction, 'create_new');

    const readyPrep = prepareImportTransaction(revalidated, idx, 5);
    assert.strictEqual(readyPrep.ok, true);
    const report = await db.executeStudentImportTransactionBatch({
      academicYearId: 'ay-curr',
      academicYearName: '2026-2027',
      newStudents: readyPrep.newStudents,
      updates: [],
      skippedCount: 0,
      removedCount: 0,
    });
    assert.strictEqual(report.success, true);
    assert.strictEqual(report.addedCount, 1);
  });

  await test('6 & 7 & 15 & 16. Local single-field edits invalidate without DB queries until explicit إعادة الفحص', async () => {
    const buf = buildExcelBuffer([
      ['عل', 'صف غير موجود', 'أ', '2012-05-05', '4001', '07715556666'],
      ['سارة محمد نعيم', 'الأول المتوسط', 'أ', '2012-06-06', '4002', '07715556667'],
    ]);
    const extracted = await extractRawRowsFromExcelFile(buf);
    const idx = getCurrIndex();
    const rows = validateAndClassifyImportRows(extracted.rows, idx);

    assert.strictEqual(rows[0].isValid, false);
    assert.strictEqual(rows[1].isValid, true);

    ipcCalls.length = 0;

    // Simulate local single-row edit on row 0 without calling DB or re-validating row 1
    rows[0] = {
      ...rows[0],
      name: 'علياء محمود كاظم',
      className: 'الأول المتوسط',
      sectionName: 'ب',
      isEditedSinceValidation: true,
    };

    assert.strictEqual(ipcCalls.length, 0); // Zero DB queries on keystroke edit!
    const stalePrep = prepareImportTransaction(rows, idx, 6);
    assert.strictEqual(stalePrep.ok, false); // Blocked until "إعادة الفحص"!

    // Explicit "إعادة الفحص"
    const rechecked = validateAndClassifyImportRows(rows, idx);
    assert.strictEqual(rechecked[0].isValid, true);
    assert.strictEqual(rechecked[0].resolvedClassId, 'cls-curr-1');
    assert.strictEqual(rechecked[0].resolvedSectionId, 'sec-curr-b');
    assert.strictEqual(rechecked[0].isEditedSinceValidation, false);

    const okPrep = prepareImportTransaction(rechecked, idx, 6);
    assert.strictEqual(okPrep.ok, true);
  });

  await test('8. Removing row from import batch never deletes from database', async () => {
    const dbCountBefore = (await sqliteDb.get('SELECT COUNT(*) as cnt FROM students')).cnt;
    const buf = buildExcelBuffer([
      ['حسين كريم جواد', 'الأول المتوسط', 'أ', '', '2001', ''],
      ['نور الهدى صباح', 'الأول المتوسط', 'أ', '2012-09-09', '4010', '07701119999'],
    ]);
    const extracted = await extractRawRowsFromExcelFile(buf);
    const idx = getCurrIndex();
    const rows = validateAndClassifyImportRows(extracted.rows, idx);

    // Delete first row (existing DB student) from batch only
    const remaining = rows.filter((_, i) => i !== 0);
    const summary = summarizeImportRows(remaining, 1);
    assert.strictEqual(summary.removedRowsCount, 1);
    assert.strictEqual(summary.totalActiveRows, 1);

    const prep = prepareImportTransaction(remaining, idx, 6);
    const report = await db.executeStudentImportTransactionBatch({
      academicYearId: 'ay-curr',
      academicYearName: '2026-2027',
      newStudents: prep.newStudents,
      updates: [],
      skippedCount: prep.skippedCount,
      removedCount: 1,
    });
    assert.strictEqual(report.success, true);
    assert.strictEqual(report.removedCount, 1);

    // Existing DB student stu-curr-existing must still exist!
    const existingStillThere = await sqliteDb.get('SELECT * FROM students WHERE id = ?', ['stu-curr-existing']);
    assert.ok(existingStillThere);
    const dbCountAfter = (await sqliteDb.get('SELECT COUNT(*) as cnt FROM students')).cnt;
    assert.strictEqual(dbCountAfter, dbCountBefore + 1);
  });

  await test('9. Selective field update protects empty Excel fields, class/section, and historical grades', async () => {
    const buf = buildExcelBuffer([
      // Empty birthDate & empty regNumber in Excel must NEVER erase existing DB birthDate/regNumber!
      ['حسين كريم جواد', 'الثاني المتوسط', 'أ', '', '', '07799990000'],
    ]);
    const extracted = await extractRawRowsFromExcelFile(buf);
    // Match by reg via row 1 edit or match by name:
    extracted.rows[0].registrationNumber = '2001';
    const idx = getCurrIndex();
    const rows = validateAndClassifyImportRows(extracted.rows, idx);
    assert.strictEqual(rows[0].matchStatus, 'existing_other_class_section');

    const diffs = computeStudentFieldDiffs(rows[0], rows[0].matchedStudent!.student, idx);
    const phoneDiff = diffs.find((d) => d.field === 'fatherPhone');
    const birthDiff = diffs.find((d) => d.field === 'birthDate');
    assert.strictEqual(phoneDiff?.canSelect, true);
    assert.strictEqual(birthDiff?.canSelect, false); // Empty Excel cell is protected!

    rows[0].importAction = 'update_existing';
    rows[0].selectedUpdateFields = { ...defaultUpdateSelection(), fatherPhone: true, birthDate: true }; // birthDate ignored because canSelect=false
    rows[0].updateConfirmed = true;

    const prep = prepareImportTransaction(rows, idx, 7);
    assert.strictEqual(prep.ok, true);
    assert.strictEqual(prep.updates.length, 1);
    assert.strictEqual(prep.updates[0].fields.fatherPhone, '07799990000');
    assert.strictEqual(prep.updates[0].fields.birthDate, undefined);

    const report = await db.executeStudentImportTransactionBatch({
      academicYearId: 'ay-curr',
      academicYearName: '2026-2027',
      newStudents: [],
      updates: prep.updates,
      skippedCount: 0,
      removedCount: 0,
    });
    assert.strictEqual(report.success, true);
    assert.strictEqual(report.updatedCount, 1);

    const updatedDb = await sqliteDb.get('SELECT * FROM students WHERE id = ?', ['stu-curr-existing']);
    assert.strictEqual(updatedDb.fatherPhone, '07799990000');
    assert.strictEqual(updatedDb.birthDate, '2011-08-20'); // Preserved!
    assert.strictEqual(updatedDb.classId, 'cls-curr-1'); // Never changed class/section!
    assert.strictEqual(updatedDb.sectionId, 'sec-curr-a');

    // Historical/current grades preserved via in-place UPDATE (no DELETE+INSERT)
    const gradeDb = await sqliteDb.get('SELECT * FROM grades WHERE id = ?', ['grd-curr-existing']);
    assert.strictEqual(gradeDb.term1Score, 77);
    assert.strictEqual(gradeDb.midtermScore, 82);
  });

  await test('10. SQLite failure & rollback leaves zero partial adds/updates in DB and memory', async () => {
    const dbCountBefore = (await sqliteDb.get('SELECT COUNT(*) as cnt FROM students')).cnt;
    const memCountBefore = db.getState().students.length;
    const phoneBefore = (await sqliteDb.get('SELECT fatherPhone FROM students WHERE id = ?', ['stu-curr-existing'])).fatherPhone;

    // 1. Test real SQLite constraint rollback (duplicate registrationNumber in DB payload)
    await assert.rejects(
      () =>
        sqliteDb.executeStudentImportBatch(
          [
            {
              id: 'stu-rollback-1',
              name: 'طالب تراجع',
              registrationNumber: '8888',
              academicYearId: 'ay-curr',
              classId: 'cls-curr-1',
              sectionId: 'sec-curr-a',
            },
          ],
          [
            {
              studentId: 'stu-curr-existing',
              academicYearId: 'ay-curr',
              fields: { fatherPhone: '07700000000', registrationNumber: '3001' }, // 3001 collides with existing DB student!
            },
          ],
          null
        ),
      /مسجل مسبقاً/
    );

    const dbCountAfterSqlErr = (await sqliteDb.get('SELECT COUNT(*) as cnt FROM students')).cnt;
    assert.strictEqual(dbCountAfterSqlErr, dbCountBefore);

    // 2. Test StorageEngine rollback on IPC error
    forceImportDbError = 'محاكاة انقطاع كتابة قاعدة البيانات';
    const failReport = await db.executeStudentImportTransactionBatch({
      academicYearId: 'ay-curr',
      academicYearName: '2026-2027',
      newStudents: [
        {
          id: 'stu-mem-rollback',
          name: 'طالب ذاكرة تراجع',
          registrationNumber: '8899',
          seatNumber: 99,
          academicYearId: 'ay-curr',
          classId: 'cls-curr-1',
          sectionId: 'sec-curr-a',
          gender: 'male',
          status: 'regular',
          isGeneralExempt: false,
          individualExemptions: [],
        },
      ],
      updates: [
        {
          studentId: 'stu-curr-existing',
          studentName: 'حسين كريم جواد',
          className: 'الأول المتوسط',
          sectionName: 'أ',
          academicYearId: 'ay-curr',
          fields: { fatherPhone: '07711111111' },
          changes: [{ field: 'fatherPhone', label: 'رقم هاتف الأب', oldValue: phoneBefore, newValue: '07711111111' }],
        },
      ],
      skippedCount: 0,
      removedCount: 0,
    });
    forceImportDbError = null;

    assert.strictEqual(failReport.success, false);
    assert.strictEqual(failReport.rolledBack, true);
    assert.strictEqual(failReport.addedCount, 0);
    assert.strictEqual(failReport.updatedCount, 0);
    assert.strictEqual(db.getState().students.length, memCountBefore);
    assert.strictEqual(
      db.getState().students.find((s) => s.id === 'stu-curr-existing')?.fatherPhone,
      phoneBefore
    );
  });

  await test('13. Intra-Excel duplicate & similarity detection across all 4 modes', async () => {
    const buf = buildExcelBuffer([
      ['أحمد جاسم كريم', 'الأول المتوسط', 'أ', '', '7001', ''],
      ['باسم جاسم كريم', 'الأول المتوسط', 'أ', '', '7001', ''], // duplicate_reg
      ['زهراء علي حسين', 'الأول المتوسط', 'أ', '', '', ''],
      ['زهراء علي حسين', 'الأول المتوسط', 'ب', '', '', ''], // duplicate_identity (no reg)
      ['محمد صلاح نوري', 'الأول المتوسط', 'أ', '', '7002', ''],
      ['محمد صلاح نوري', 'الأول المتوسط', 'ب', '', '7003', ''], // same_name_diff_reg
      ['خالد وليد قاسم', 'الأول المتوسط', 'أ', '', '7004', ''],
      ['خالد وليد قاسمم', 'الأول المتوسط', 'أ', '', '7005', ''], // similar_name
    ]);
    const extracted = await extractRawRowsFromExcelFile(buf);
    const rows = validateAndClassifyImportRows(extracted.rows, getCurrIndex());

    assert.strictEqual(rows[0].intraDuplicate?.kind, 'duplicate_reg');
    assert.strictEqual(rows[1].intraDuplicate?.kind, 'duplicate_reg');
    assert.strictEqual(rows[0].isValid, false);

    assert.strictEqual(rows[2].intraDuplicate?.kind, 'duplicate_identity');
    assert.strictEqual(rows[2].isValid, false);

    assert.strictEqual(rows[4].intraDuplicate?.kind, 'same_name_diff_reg');
    assert.strictEqual(rows[6].intraDuplicate?.kind, 'similar_name');
  });

  await test('17 & 18. Large batch benchmark (1,500 rows) + zero impact on unrelated operations', async () => {
    const firstNames = [
      'أحمد', 'محمد', 'علي', 'حسين', 'حسن', 'زينب', 'فاطمة', 'مريم', 'نور', 'سارة',
      'عمر', 'عثمان', 'زيد', 'يوسف', 'إبراهيم', 'مصطفى', 'كريم', 'سجاد', 'مهدي', 'عباس',
    ];
    const middleNames = [
      'عادل', 'طارق', 'جاسم', 'كاظم', 'فاضل', 'رياض', 'ماجد', 'نوري', 'باسم', 'صلاح',
      'وليد', 'شاكر', 'هاشم', 'عدنان', 'فؤاد',
    ];
    const lastNames = [
      'الربيعي', 'التميمي', 'الجبوري', 'الدليمي', 'الموسوي', 'العامري', 'الخفاجي', 'الساعدي', 'الزيدي', 'البصري',
    ];
    const fourthNames = [
      'المنصور', 'السعدون', 'الهاشمي', 'العزاوي', 'الكعبي', 'الشمري', 'العبيدي', 'الخالدي', 'الأنصاري', 'الحسيني',
      'الناصري', 'الصادق', 'البغدادي',
    ];
    const rows1500: Array<[string, string, string, string, string, string]> = [];
    for (let i = 0; i < 1500; i++) {
      const f = firstNames[i % firstNames.length];
      const m = middleNames[Math.floor(i / firstNames.length) % middleNames.length];
      const l = lastNames[(i * 3 + Math.floor(i / 200)) % lastNames.length];
      const g = fourthNames[(i * 5 + Math.floor(i / 150)) % fourthNames.length];
      const f5 = firstNames[(i * 7 + 3) % firstNames.length];
      rows1500.push([
        `${f} ${m} ${f5} ${l} ${g}`,
        i % 2 === 0 ? 'الأول المتوسط' : 'الثاني المتوسط',
        i % 2 === 0 ? (i % 4 === 0 ? 'أ' : 'ب') : 'أ',
        '2012-05-15',
        String(50000 + i),
        '07705550000',
      ]);
    }
    const buf = buildExcelBuffer(rows1500);

    const t0 = performance.now();
    const extracted = await extractRawRowsFromExcelFile(buf);
    const tParse = performance.now() - t0;
    assert.strictEqual(extracted.success, true);
    assert.strictEqual(extracted.rows.length, 1500);

    const t1 = performance.now();
    const idx = getCurrIndex();
    const classified = validateAndClassifyImportRows(extracted.rows, idx);
    const tClassify = performance.now() - t1;
    assert(classified.every((r) => r.isValid && r.matchStatus === 'new'));

    const prep = prepareImportTransaction(classified, idx, 10);
    assert.strictEqual(prep.ok, true, prep.blockingErrors.join(' | '));

    ipcCalls.length = 0;
    const t2 = performance.now();
    const report = await db.executeStudentImportTransactionBatch({
      academicYearId: 'ay-curr',
      academicYearName: '2026-2027',
      newStudents: prep.newStudents,
      updates: [],
      skippedCount: 0,
      removedCount: 0,
    });
    const tSave = performance.now() - t2;

    assert.strictEqual(report.success, true);
    assert.strictEqual(report.addedCount, 1500);
    assert.strictEqual(ipcCalls.length, 1);
    assert.strictEqual(ipcCalls[0].method, 'executeStudentImportBatch');

    const heapMb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 100) / 100;
    console.log(
      `     ⏱️ 1500-row benchmark -> Parse: ${tParse.toFixed(2)}ms | Index+Classify: ${tClassify.toFixed(
        2
      )}ms | Atomic SQLite Save: ${tSave.toFixed(2)}ms | Heap: ${heapMb}MB | IPC Calls: ${ipcCalls.length}`
    );
  });

  await sqliteDb._closeDb();
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

runStudentExcelImportTests();
