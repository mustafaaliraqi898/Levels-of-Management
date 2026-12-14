import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sqliteDb = require('../../electron/database.cjs');

// Mock localStorage/sessionStorage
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

const ipcCalls: Array<{ method: string; args: any[] }> = [];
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
    upsertStudent: async (s: any) => sqliteDb.upsertStudent(s),
    upsertGrade: async (g: any) => sqliteDb.upsertGrade(g),
    saveExemptionSettings: async (s: any) => sqliteDb.saveExemptionSettings(s),
    saveDecisionSettings: async (s: any) => sqliteDb.saveDecisionSettings(s),
    upsertDecisionGrant: async (g: any) => sqliteDb.upsertDecisionGrant(g),
    saveCertificateTemplate: async (c: any, i: any) => sqliteDb.saveCertificateTemplate(c, i),
    upsertPromotionLog: async (l: any) => sqliteDb.upsertPromotionLog(l),
    executeStudentPromotionBatch: async (s: any, l: any, activityLog: any) => sqliteDb.executeStudentPromotionBatch(s, l, activityLog),
    executeStudentTransferBatch: async (student: any, grades: any[], deletedIds: string[], log: any) => sqliteDb.executeStudentTransferBatch(student, grades, deletedIds, log),
    executeStudentsBatch: async (students: any[], log: any) => {
      ipcCalls.push({ method: 'executeStudentsBatch', args: [students.length] });
      return sqliteDb.executeStudentsBatch(students, log);
    },
    executeClassWithSectionsBatch: async (cls: any, secs: any[], logs: any[]) => {
      ipcCalls.push({ method: 'executeClassWithSectionsBatch', args: [secs.length] });
      return sqliteDb.executeClassWithSectionsBatch(cls, secs, logs);
    },
    executeSubjectsBatch: async (classId: string, subs: any[], log: any) => {
      ipcCalls.push({ method: 'executeSubjectsBatch', args: [subs.length] });
      return sqliteDb.executeSubjectsBatch(classId, subs, log);
    },
    executeStructureCopyBatch: async (classes: any[], sections: any[], subjects: any[], log: any) => {
      ipcCalls.push({ method: 'executeStructureCopyBatch', args: [classes.length, sections.length, subjects.length] });
      return sqliteDb.executeStructureCopyBatch(classes, sections, subjects, log);
    },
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

async function runBulkTransactionsIntegrationTests() {
  console.log('--------------------------------------------------');
  console.log('⚡ Running Bulk Save & SQLite Transactions Integration Tests...');
  console.log('--------------------------------------------------\n');

  process.env.NODE_ENV = 'test';
  await sqliteDb._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data-bulk-trans');
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testDataDir, { recursive: true });

  sqliteDb._reopenDb();
  await sqliteDb.initDb();

  // Seed baseline data BEFORE importing storage engine
  await sqliteDb.upsertUser({
    id: 'usr-admin-1',
    username: 'admin',
    role: 'admin',
    isActive: 1,
    mustChangePassword: 0,
    createdAt: new Date().toISOString(),
  });
  await sqliteDb.upsertYear({ id: 'ay-bulk-1', name: '2026-2027', isCurrent: 1 });

  sessionStorage.setItem(
    'school_app_auth_session',
    JSON.stringify({
      user: { id: 'usr-admin-1', username: 'admin', role: 'admin', isActive: true },
    })
  );

  const { db } = await import('../services/storage');
  const { createClassWithSections } = await import('../utils/classCreation');

  await db.whenReady();
  await db.flushPersistence();

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      ipcCalls.length = 0;
      await fn();
      console.log(`  ✅ PASSED: ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  ❌ FAILED: ${name}`);
      console.error(`     ${err?.stack || err?.message || err}`);
      failed++;
    }
  }

  await test('1. Add 50 students uses exactly 1 IPC call and 1 SQLite transaction', async () => {
    const baselineStudents = await sqliteDb.get('SELECT count(*) as cnt FROM students');
    const clsRes = createClassWithSections({
      name: 'الصف الخامس العلمي',
      stage: 'إعدادي',
      classType: 'non_final',
      presetSections: { أ: true },
      manualSectionsInput: '',
      academicYearId: 'ay-bulk-1',
      existingClassesCountForYear: 0,
    });
    assert.strictEqual(clsRes.success, true);
    const classId = clsRes.schoolClass!.id;
    const sectionId = clsRes.sections[0].id;

    // Finish the prerequisite class/section write before measuring the student batch.
    await db.flushPersistence();
    const persistedClass = await sqliteDb.get('SELECT id FROM classes WHERE id = ?', [classId]);
    const persistedSection = await sqliteDb.get('SELECT id FROM sections WHERE id = ?', [sectionId]);
    assert.ok(persistedClass, 'Prerequisite class must be persisted before measuring student batch transactions');
    assert.ok(persistedSection, 'Prerequisite section must be persisted before measuring student batch transactions');

    ipcCalls.length = 0;
    sqliteDb.resetTransactionCount();
    const batch = Array.from({ length: 50 }, (_, i) => ({
      name: `طالب تجريبي ${i + 1}`,
      academicYearId: 'ay-bulk-1',
      classId,
      sectionId,
      gender: 'male',
    }));

    const res = db.addStudentsBatch(batch);
    assert.strictEqual(res.addedCount, 50);
    await db.flushPersistence();

    const batchCalls = ipcCalls.filter((c) => c.method === 'executeStudentsBatch');
    assert.strictEqual(batchCalls.length, 1, 'Must execute exactly 1 IPC write batch call');
    assert.strictEqual(sqliteDb.getTransactionCount(), 1, 'Must execute exactly 1 BEGIN IMMEDIATE transaction');

    const totalStudents = await sqliteDb.get('SELECT count(*) as cnt FROM students');
    assert.strictEqual(totalStudents.cnt - baselineStudents.cnt, 50);
  });

  await test('2. Add Class with 4 sections uses exactly 1 IPC call and 1 SQLite transaction', async () => {
    ipcCalls.length = 0;
    sqliteDb.resetTransactionCount();
    const res = createClassWithSections({
      name: 'الصف السادس الأدبي',
      stage: 'إعدادي',
      classType: 'final',
      presetSections: { أ: true, ب: true, ج: true, د: true },
      manualSectionsInput: '',
      academicYearId: 'ay-bulk-1',
      existingClassesCountForYear: 1,
    });
    assert.strictEqual(res.success, true);
    await db.flushPersistence();

    const classBatchCalls = ipcCalls.filter((c) => c.method === 'executeClassWithSectionsBatch');
    assert.strictEqual(classBatchCalls.length, 1, 'Must execute exactly 1 IPC call for class + 4 sections');
    assert.strictEqual(sqliteDb.getTransactionCount(), 1, 'Class and sections must share exactly 1 SQLite transaction');
    const classRow = await sqliteDb.get('SELECT id FROM classes WHERE id = ?', [res.schoolClass!.id]);
    const sectionRows = await sqliteDb.query('SELECT id FROM sections WHERE classId = ?', [res.schoolClass!.id]);
    assert.ok(classRow, 'Class must be committed');
    assert.strictEqual(sectionRows.length, 4, 'All four sections must be committed');
  });

  await test('3. Add 8 subjects uses exactly 1 IPC call and 1 SQLite transaction', async () => {
    const cls = db.getState().classes.find((c) => c.name === 'الصف الخامس العلمي');
    ipcCalls.length = 0;
    sqliteDb.resetTransactionCount();
    const items = [
      'التربية الإسلامية',
      'اللغة العربية',
      'اللغة الإنجليزية',
      'الرياضيات',
      'الفيزياء',
      'الكيمياء',
      'الأحياء',
      'الحاسوب',
    ].map((name, idx) => ({ name, maxScore: 100, passScore: 50, order: idx + 1 }));

    const res = db.addSubjectsBatch(cls!.id, items);
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.addedSubjects.length, 8);
    await db.flushPersistence();

    const subBatchCalls = ipcCalls.filter((c) => c.method === 'executeSubjectsBatch');
    assert.strictEqual(subBatchCalls.length, 1, 'Must execute exactly 1 IPC call for 8 subjects batch');
    assert.strictEqual(sqliteDb.getTransactionCount(), 1, 'All eight subjects must share exactly 1 SQLite transaction');
    const savedSubjects = await sqliteDb.query('SELECT id FROM subjects WHERE classId = ?', [cls!.id]);
    assert.strictEqual(savedSubjects.length, 8, 'All eight subjects must be committed');
  });

  await test('4. Batch transaction rolls back every inserted student when activity log fails', async () => {
    // Seed valid parent records so the students are inserted before the activity-log validation fails.
    await sqliteDb.upsertClass({
      id: 'cls-rollback',
      name: 'صف اختبار التراجع',
      stage: 'إعدادي',
      order: 99,
      academicYearId: 'ay-bulk-1',
      isArchived: false,
      classType: 'non_final',
    });
    await sqliteDb.upsertSection({
      id: 'sec-rollback',
      classId: 'cls-rollback',
      name: 'أ',
    });
    const before = await sqliteDb.get('SELECT count(*) as cnt FROM students');
    const rollbackStudents = [
      { id: 'stu-rollback-batch-1', name: 'طالب تراجع 1', academicYearId: 'ay-bulk-1', classId: 'cls-rollback', sectionId: 'sec-rollback', gender: 'male' },
      { id: 'stu-rollback-batch-2', name: 'طالب تراجع 2', academicYearId: 'ay-bulk-1', classId: 'cls-rollback', sectionId: 'sec-rollback', gender: 'male' },
    ];
    sqliteDb.resetTransactionCount();
    await assert.rejects(
      sqliteDb.executeStudentsBatch(rollbackStudents, {
        id: 'activity-invalid-batch',
        actorUsername: 'admin',
        actionType: 'create',
        // sectionKey intentionally omitted to force a failure AFTER student inserts.
        timestamp: new Date().toISOString(),
      }),
      /بيانات سجل النشاط غير مكتملة/
    );
    assert.strictEqual(sqliteDb.getTransactionCount(), 1, 'Failed batch must use one transaction');
    const after = await sqliteDb.get('SELECT count(*) as cnt FROM students');
    assert.strictEqual(after.cnt, before.cnt, 'All student inserts must be rolled back when the activity log fails');
    const partialRows = await sqliteDb.query('SELECT id FROM students WHERE id IN (?, ?)', ['stu-rollback-batch-1', 'stu-rollback-batch-2']);
    assert.strictEqual(partialRows.length, 0, 'No partial student rows may survive a failed batch');
  });

  await test('5. Structure copy uses one SQLite transaction and rolls back every inserted entity on failure', async () => {
    const copiedClass = {
      id: 'cls-structure-atomic-test',
      name: 'صف اختبار النسخ الذري',
      stage: 'إعدادي',
      order: 99,
      academicYearId: 'ay-bulk-1',
      isArchived: false,
      classType: 'non_final',
    };
    const copiedSection = {
      id: 'sec-structure-atomic-test',
      classId: copiedClass.id,
      name: 'أ',
    };
    const copiedSubject = {
      id: 'sub-structure-atomic-test',
      classId: copiedClass.id,
      name: 'مادة اختبار النسخ',
      maxScore: 100,
      passScore: 50,
      order: 1,
    };

    sqliteDb.resetTransactionCount();
    await assert.rejects(
      sqliteDb.executeStructureCopyBatch(
        [copiedClass],
        [copiedSection],
        [copiedSubject],
        {
          id: 'activity-invalid-structure-copy',
          actorUsername: 'admin',
          actionType: 'create',
          timestamp: new Date().toISOString(),
        } as any
      ),
      /بيانات سجل النشاط غير مكتملة/
    );

    assert.strictEqual(sqliteDb.getTransactionCount(), 1, 'Structure copy must execute in exactly one transaction');
    const classRow = await sqliteDb.get('SELECT id FROM classes WHERE id = ?', [copiedClass.id]);
    const sectionRow = await sqliteDb.get('SELECT id FROM sections WHERE id = ?', [copiedSection.id]);
    const subjectRow = await sqliteDb.get('SELECT id FROM subjects WHERE id = ?', [copiedSubject.id]);
    assert.strictEqual(classRow, null, 'Class insert must roll back');
    assert.strictEqual(sectionRow, null, 'Section insert must roll back');
    assert.strictEqual(subjectRow, null, 'Subject insert must roll back');
  });

  await test('6. Student promotion and activity log roll back together on failure', async () => {
    const targetClass = {
      id: 'cls-promotion-atomic-test',
      name: 'صف اختبار الترحيل',
      stage: 'إعدادي',
      order: 98,
      academicYearId: 'ay-bulk-1',
      isArchived: false,
      classType: 'non_final',
    };
    const targetSection = {
      id: 'sec-promotion-atomic-test',
      classId: targetClass.id,
      name: 'أ',
    };
    await sqliteDb.upsertClass(targetClass);
    await sqliteDb.upsertSection(targetSection);
    const promotedStudent = {
      id: 'stu-promotion-atomic-test',
      name: 'طالب اختبار الترحيل الذري',
      academicYearId: 'ay-bulk-1',
      classId: targetClass.id,
      sectionId: targetSection.id,
      seatNumber: 1,
      gender: 'male',
    };
    const promotionLog = {
      id: 'promotion-atomic-test',
      date: new Date().toISOString(),
      sourceYearId: 'ay-bulk-1',
      sourceYearName: '2026-2027',
      targetYearId: 'ay-bulk-1',
      targetYearName: '2026-2027',
      promotedCount: 1,
      repeatingCount: 0,
      graduatedCount: 0,
      excludedCount: 0,
      totalProcessedCount: 1,
      executedBy: 'admin',
    };

    sqliteDb.resetTransactionCount();
    await assert.rejects(
      sqliteDb.executeStudentPromotionBatch(
        [promotedStudent],
        promotionLog,
        {
          id: 'activity-invalid-promotion',
          actorUsername: 'admin',
          actionType: 'create',
          timestamp: new Date().toISOString(),
        } as any
      ),
      /بيانات سجل النشاط غير مكتملة/
    );

    assert.strictEqual(sqliteDb.getTransactionCount(), 1, 'Promotion must execute in exactly one transaction');
    assert.strictEqual(await sqliteDb.get('SELECT id FROM students WHERE id = ?', [promotedStudent.id]), null);
    assert.strictEqual(await sqliteDb.get('SELECT id FROM promotion_logs WHERE id = ?', [promotionLog.id]), null);
  });

  await test('7. Grade, removed decision grants, and activity log roll back together', async () => {
    const cls = { id: 'cls-grade-atomic', name: 'صف حفظ الدرجة الذري', stage: 'إعدادي', order: 90, academicYearId: 'ay-bulk-1', isArchived: false, classType: 'non_final' };
    const section = { id: 'sec-grade-atomic', classId: cls.id, name: 'أ' };
    const subject = { id: 'sub-grade-atomic', classId: cls.id, name: 'مادة حفظ الدرجة', maxScore: 100, passScore: 50, order: 1 };
    const student = { id: 'stu-grade-atomic', name: 'طالب حفظ الدرجة', academicYearId: 'ay-bulk-1', classId: cls.id, sectionId: section.id, seatNumber: 1, gender: 'male' };
    const grade = { id: 'grade-atomic-write', academicYearId: 'ay-bulk-1', classId: cls.id, sectionId: section.id, subjectId: subject.id, studentId: student.id, term1Score: 75, midtermScore: null, term2Score: null, termYearlyScore: null, finalExamScore: null, finalScore: null, secondRoundScore: null, secondRoundFinalScore: null, secondRoundDate: null, lastUpdated: new Date().toISOString(), auditHistory: [], isIndividualExempt: false };
    await sqliteDb.upsertClass(cls); await sqliteDb.upsertSection(section); await sqliteDb.upsertSubject(subject); await sqliteDb.upsertStudent(student);
    sqliteDb.resetTransactionCount();
    await assert.rejects(sqliteDb.executeGradeSaveBatch(grade, [], { id: 'invalid-grade-log' }), /بيانات سجل النشاط غير مكتملة/);
    assert.strictEqual(sqliteDb.getTransactionCount(), 1);
    assert.strictEqual(await sqliteDb.get('SELECT id FROM grades WHERE id = ?', [grade.id]), null, 'grade write must roll back when activity logging fails');
  });

  await test('8. Student transfer and activity log roll back together', async () => {
    const sourceClass = { id: 'cls-transfer-source', name: 'صف مصدر النقل', stage: 'إعدادي', order: 91, academicYearId: 'ay-bulk-1', isArchived: false, classType: 'non_final' };
    const targetClass = { id: 'cls-transfer-target', name: 'صف هدف النقل', stage: 'إعدادي', order: 92, academicYearId: 'ay-bulk-1', isArchived: false, classType: 'non_final' };
    const sourceSection = { id: 'sec-transfer-source', classId: sourceClass.id, name: 'أ' };
    const targetSection = { id: 'sec-transfer-target', classId: targetClass.id, name: 'أ' };
    const subject = { id: 'sub-transfer-test', classId: sourceClass.id, name: 'مادة النقل', maxScore: 100, passScore: 50, order: 1 };
    const student = { id: 'stu-transfer-test', name: 'طالب اختبار النقل', academicYearId: 'ay-bulk-1', classId: sourceClass.id, sectionId: sourceSection.id, seatNumber: 1, gender: 'male' };
    const oldGrade = { id: 'grade-transfer-old', academicYearId: 'ay-bulk-1', classId: sourceClass.id, sectionId: sourceSection.id, subjectId: subject.id, studentId: student.id, term1Score: 70, midtermScore: null, term2Score: null, termYearlyScore: null, finalExamScore: null, finalScore: null, secondRoundScore: null, secondRoundFinalScore: null, secondRoundDate: null, lastUpdated: new Date().toISOString(), auditHistory: [], isIndividualExempt: false };
    const movedGrade = { ...oldGrade, id: 'grade-transfer-new', classId: targetClass.id, sectionId: targetSection.id };
    await sqliteDb.upsertClass(sourceClass); await sqliteDb.upsertClass(targetClass);
    await sqliteDb.upsertSection(sourceSection); await sqliteDb.upsertSection(targetSection); await sqliteDb.upsertSubject(subject);
    await sqliteDb.upsertStudent(student); await sqliteDb.upsertGrade(oldGrade);
    sqliteDb.resetTransactionCount();
    await assert.rejects(sqliteDb.executeStudentTransferBatch({ ...student, classId: targetClass.id, sectionId: targetSection.id }, [movedGrade], [oldGrade.id], { id: 'invalid-transfer-log' }), /بيانات سجل النشاط غير مكتملة/);
    assert.strictEqual(sqliteDb.getTransactionCount(), 1);
    assert.strictEqual((await sqliteDb.get('SELECT classId FROM students WHERE id = ?', [student.id])).classId, sourceClass.id);
    assert.ok(await sqliteDb.get('SELECT id FROM grades WHERE id = ?', [oldGrade.id]));
    assert.strictEqual(await sqliteDb.get('SELECT id FROM grades WHERE id = ?', [movedGrade.id]), null);
  });

  await test('9. Student cascade deletion and activity log roll back together', async () => {
    const cls = { id: 'cls-delete-student-atomic', name: 'صف حذف الطالب', stage: 'إعدادي', order: 93, academicYearId: 'ay-bulk-1', isArchived: false, classType: 'non_final' };
    const section = { id: 'sec-delete-student-atomic', classId: cls.id, name: 'أ' };
    const student = { id: 'stu-delete-student-atomic', name: 'طالب حذف ذري', academicYearId: 'ay-bulk-1', classId: cls.id, sectionId: section.id, seatNumber: 1, gender: 'male' };
    const subject = { id: 'sub-delete-student-atomic', classId: cls.id, name: 'مادة حذف الطالب', maxScore: 100, passScore: 50, order: 1 };
    const grade = { id: 'grade-delete-student-atomic', academicYearId: 'ay-bulk-1', classId: cls.id, sectionId: section.id, subjectId: subject.id, studentId: student.id, term1Score: 60, midtermScore: null, term2Score: null, termYearlyScore: null, finalExamScore: null, finalScore: null, secondRoundScore: null, secondRoundFinalScore: null, secondRoundDate: null, lastUpdated: new Date().toISOString(), auditHistory: [], isIndividualExempt: false };
    await sqliteDb.upsertClass(cls); await sqliteDb.upsertSection(section); await sqliteDb.upsertSubject(subject); await sqliteDb.upsertStudent(student); await sqliteDb.upsertGrade(grade);
    sqliteDb.resetTransactionCount();
    await assert.rejects(sqliteDb.deleteStudentCascade(student.id, { id: 'invalid-student-delete-log' }), /بيانات سجل النشاط غير مكتملة/);
    assert.strictEqual(sqliteDb.getTransactionCount(), 1);
    assert.ok(await sqliteDb.get('SELECT id FROM students WHERE id = ?', [student.id]));
    assert.ok(await sqliteDb.get('SELECT id FROM grades WHERE id = ?', [grade.id]));
  });

  await test('10. Class cascade deletion and activity log roll back together', async () => {
    const cls = { id: 'cls-delete-class-atomic', name: 'صف حذف ذري', stage: 'إعدادي', order: 94, academicYearId: 'ay-bulk-1', isArchived: false, classType: 'non_final' };
    const section = { id: 'sec-delete-class-atomic', classId: cls.id, name: 'أ' };
    const subject = { id: 'sub-delete-class-atomic', classId: cls.id, name: 'مادة حذف ذري', maxScore: 100, passScore: 50, order: 1 };
    const student = { id: 'stu-delete-class-atomic', name: 'طالب حذف الصف', academicYearId: 'ay-bulk-1', classId: cls.id, sectionId: section.id, seatNumber: 1, gender: 'male' };
    const grade = { id: 'grade-delete-class-atomic', academicYearId: 'ay-bulk-1', classId: cls.id, sectionId: section.id, subjectId: subject.id, studentId: student.id, term1Score: 60, midtermScore: null, term2Score: null, termYearlyScore: null, finalExamScore: null, finalScore: null, secondRoundScore: null, secondRoundFinalScore: null, secondRoundDate: null, lastUpdated: new Date().toISOString(), auditHistory: [], isIndividualExempt: false };
    await sqliteDb.upsertClass(cls); await sqliteDb.upsertSection(section); await sqliteDb.upsertSubject(subject);
    await sqliteDb.upsertStudent(student); await sqliteDb.upsertGrade(grade);
    sqliteDb.resetTransactionCount();
    await assert.rejects(sqliteDb.deleteClassCascade(cls.id, { id: 'invalid-class-delete-log' }), /بيانات سجل النشاط غير مكتملة/);
    assert.strictEqual(sqliteDb.getTransactionCount(), 1);
    assert.ok(await sqliteDb.get('SELECT id FROM classes WHERE id = ?', [cls.id]));
    assert.ok(await sqliteDb.get('SELECT id FROM sections WHERE id = ?', [section.id]));
    assert.ok(await sqliteDb.get('SELECT id FROM subjects WHERE id = ?', [subject.id]));
    assert.ok(await sqliteDb.get('SELECT id FROM students WHERE id = ?', [student.id]));
    assert.ok(await sqliteDb.get('SELECT id FROM grades WHERE id = ?', [grade.id]));
  });

  await test('11. Performance and Data Integrity test with 500 students and 4,500 grades', async () => {
    const clsRes = createClassWithSections({
      name: 'الصف الرابع العلمي',
      stage: 'إعدادي',
      classType: 'non_final',
      presetSections: { أ: true },
      manualSectionsInput: '',
      academicYearId: 'ay-bulk-1',
      existingClassesCountForYear: 2,
    });
    assert.strictEqual(clsRes.success, true);
    const classId = clsRes.schoolClass!.id;
    const sectionId = clsRes.sections[0].id;

    // Add subjects for grades
    const subjects = ['الرياضيات', 'الفيزياء', 'الكيمياء', 'الأحياء', 'اللغة العربية', 'اللغة الإنجليزية', 'التربية الإسلامية', 'الحاسوب', 'الفرنسية'].map((name, i) => ({
      id: `sub-perf-${i}`,
      classId,
      name,
      maxScore: 100,
      passScore: 50,
      order: i + 1,
    }));
    for (const sub of subjects) {
      await sqliteDb.upsertSubject(sub);
    }

    const tStart = Date.now();
    const students500 = Array.from({ length: 500 }, (_, i) => ({
      id: `stu-perf-${i}`,
      name: `طالب أداء ${i + 1}`,
      academicYearId: 'ay-bulk-1',
      classId,
      sectionId,
      seatNumber: i + 1,
      gender: i % 2 === 0 ? 'male' : 'female',
    }));

    const batchRes = db.addStudentsBatch(students500);
    assert.strictEqual(batchRes.addedCount, 500);
    await db.flushPersistence();

    // Insert 4,500 grades (500 students * 9 subjects)
    const gradesBatch: any[] = [];
    for (const stu of students500) {
      for (const sub of subjects) {
        gradesBatch.push({
          id: `ay-bulk-1_${classId}_${sectionId}_${sub.id}_${stu.id}`,
          academicYearId: 'ay-bulk-1',
          classId,
          sectionId,
          subjectId: sub.id,
          studentId: stu.id,
          term1Score: 75,
          midtermScore: 80,
          term2Score: 70,
          finalExamScore: 85,
        });
      }
    }

    const startGrades = Date.now();
    for (const g of gradesBatch) {
      await sqliteDb.upsertGrade(g);
    }
    const gradesTime = Date.now() - startGrades;
    const totalTime = Date.now() - tStart;

    console.log(`     ⏱️ 500 students + 4,500 grades batch time: ${totalTime}ms (grades write: ${gradesTime}ms)`);

    const stuCount = await sqliteDb.get('SELECT count(*) as cnt FROM students WHERE classId = ?', [classId]);
    const gradeCount = await sqliteDb.get('SELECT count(*) as cnt FROM grades WHERE classId = ?', [classId]);
    assert.strictEqual(stuCount.cnt, 500);
    assert.strictEqual(gradeCount.cnt, 4500);
  });

  await sqliteDb._closeDb();
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }

  console.log('\n--------------------------------------------------');
  console.log(`⚡ Bulk Transactions Integration Results: ${passed} Passed, ${failed} Failed`);
  console.log('--------------------------------------------------');

  if (failed > 0) {
    process.exit(1);
  }
}

runBulkTransactionsIntegrationTests().catch((err) => {
  console.error('Fatal bulk transactions integration test error:', err);
  process.exit(1);
});
