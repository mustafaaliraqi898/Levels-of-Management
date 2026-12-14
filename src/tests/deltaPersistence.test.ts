import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sqliteDb = require('../../electron/database.cjs');

// Polyfill browser globals before importing storage module
const localStore = new Map<string, string>();
const sessionStore = new Map<string, string>();

const storageMock = (store: Map<string, string>) => ({
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, val: string) => {
    store.set(key, String(val));
  },
  removeItem: (key: string) => {
    store.delete(key);
  },
  clear: () => {
    store.clear();
  },
});

if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = storageMock(localStore);
}
if (typeof (globalThis as any).sessionStorage === 'undefined') {
  (globalThis as any).sessionStorage = storageMock(sessionStore);
}
if (typeof (globalThis as any).requestAnimationFrame === 'undefined') {
  (globalThis as any).requestAnimationFrame = (cb: () => void) => {
    cb();
    return 1;
  };
}

function setAdminSession() {
  sessionStorage.setItem(
    'school_app_auth_session',
    JSON.stringify({
      user: {
        id: 'usr-admin-delta-1',
        username: 'admin_delta',
        role: 'admin',
        email: 'delta@school.test',
        isActive: true,
      },
      token: 'delta-test-token',
      loginTime: new Date().toISOString(),
    })
  );
}

type SpyCounts = Record<string, number>;
const ipcCalls: Array<{ method: string; args: any[] }> = [];
const counts: SpyCounts = {};
let failNextCall: { method: string; message?: string } | null = null;
let restoreBackupFilePath = '';
let listenerNotifyCount = 0;

function resetSpy() {
  ipcCalls.length = 0;
  Object.keys(counts).forEach((k) => delete counts[k]);
  failNextCall = null;
  listenerNotifyCount = 0;
}

function recordCall(method: string, args: any[]) {
  ipcCalls.push({ method, args });
  counts[method] = (counts[method] || 0) + 1;
  if (failNextCall && failNextCall.method === method) {
    const msg = failNextCall.message || `Simulated failure on ${method}`;
    failNextCall = null;
    throw new Error(msg);
  }
}

function countWriteCalls(excludeReadOps = true): number {
  const readOps = new Set(['init', 'loadAll', 'getBackupsInfo', 'queryActivityLogs']);
  return Object.entries(counts).reduce((sum, [method, count]) => {
    if (excludeReadOps && readOps.has(method)) return sum;
    return sum + count;
  }, 0);
}

// Configure mock Electron API backed by REAL SQLite database
const electronApiMock = {
  isElectron: true,
  auth: {
    getCurrentUser: async () => ({
      id: 'usr-admin-delta-1',
      username: 'admin_delta',
      role: 'admin',
      email: 'delta@school.test',
    }),
    setAccessCode: async (code: string) => sqliteDb.setAccessCode(code),
    verifyAccessCode: async (code: string) => sqliteDb.verifyAccessCode(code),
    isAccessCodeConfigured: async () => sqliteDb.isAccessCodeConfigured(),
  },
  db: {
    init: async () => {
      recordCall('init', []);
      await sqliteDb.initDb();
      return { success: true };
    },
    loadAll: async () => {
      recordCall('loadAll', []);
      return await sqliteDb.loadAll();
    },
    saveSettings: async (key: string, value: any) => {
      recordCall('saveSettings', [key]);
      return await sqliteDb.saveSettings(key, value);
    },
    upsertUser: async (user: any) => {
      recordCall('upsertUser', [user?.id]);
      return await sqliteDb.upsertUser(user);
    },
    upsertYear: async (year: any) => {
      recordCall('upsertYear', [year?.id]);
      return await sqliteDb.upsertYear(year);
    },
    upsertClass: async (cls: any) => {
      recordCall('upsertClass', [cls?.id]);
      return await sqliteDb.upsertClass(cls);
    },
    upsertSection: async (sec: any) => {
      recordCall('upsertSection', [sec?.id]);
      return await sqliteDb.upsertSection(sec);
    },
    upsertSubject: async (sub: any) => {
      recordCall('upsertSubject', [sub?.id]);
      return await sqliteDb.upsertSubject(sub);
    },
    upsertStudent: async (stu: any) => {
      recordCall('upsertStudent', [stu?.id]);
      return await sqliteDb.upsertStudent(stu);
    },
    upsertGrade: async (grade: any) => {
      recordCall('upsertGrade', [grade?.id]);
      return await sqliteDb.upsertGrade(grade);
    },
    saveExemptionSettings: async (settings: any) => {
      recordCall('saveExemptionSettings', [settings?.academicYearId]);
      return await sqliteDb.saveExemptionSettings(settings);
    },
    saveDecisionSettings: async (settings: any) => {
      recordCall('saveDecisionSettings', [settings?.academicYearId]);
      return await sqliteDb.saveDecisionSettings(settings);
    },
    upsertDecisionGrant: async (grant: any) => {
      recordCall('upsertDecisionGrant', [grant?.id]);
      return await sqliteDb.upsertDecisionGrant(grant);
    },
    saveCertificateTemplate: async (config: any, imageData?: string) => {
      recordCall('saveCertificateTemplate', []);
      return await sqliteDb.saveCertificateTemplate(config, imageData);
    },
    upsertPromotionLog: async (log: any) => {
      recordCall('upsertPromotionLog', [log?.id]);
      return await sqliteDb.upsertPromotionLog(log);
    },
    executeStudentPromotionBatch: async (students: any[], promotionLog: any, activityLog?: any) => {
      recordCall('executeStudentPromotionBatch', [students?.length, promotionLog?.id]);
      return await sqliteDb.executeStudentPromotionBatch(students, promotionLog, activityLog);
    },
    executeGradeSaveBatch: async (grade: any, removedGrantIds: string[], activityLog?: any) => {
      recordCall('executeGradeSaveBatch', [grade?.id, removedGrantIds?.length || 0]);
      return await sqliteDb.executeGradeSaveBatch(grade, removedGrantIds, activityLog);
    },
    executeStudentTransferBatch: async (student: any, updatedGrades: any[], deletedGradeIds: string[], activityLog?: any) => {
      recordCall('executeStudentTransferBatch', [student?.id, updatedGrades?.length || 0, deletedGradeIds?.length || 0]);
      return await sqliteDb.executeStudentTransferBatch(student, updatedGrades, deletedGradeIds, activityLog);
    },
    executeStudentsBatch: async (students: any[], activityLog: any) => {
      recordCall('executeStudentsBatch', [students?.length]);
      return await sqliteDb.executeStudentsBatch(students, activityLog);
    },
    executeClassWithSectionsBatch: async (schoolClass: any, sections: any[], activityLogs: any[]) => {
      recordCall('executeClassWithSectionsBatch', [sections?.length]);
      return await sqliteDb.executeClassWithSectionsBatch(schoolClass, sections, activityLogs);
    },
    executeSubjectsBatch: async (classId: string, subjects: any[], activityLog: any) => {
      recordCall('executeSubjectsBatch', [classId, subjects?.length, activityLog?.id]);
      return await sqliteDb.executeSubjectsBatch(classId, subjects, activityLog);
    },
    insertActivityLog: async (log: any) => {
      recordCall('insertActivityLog', [log?.id, log?.entityType]);
      return await sqliteDb.insertActivityLog(log);
    },
    queryActivityLogs: async (params: any) => {
      recordCall('queryActivityLogs', [params]);
      return await sqliteDb.queryActivityLogs(params);
    },
    deleteEntity: async (table: string, id: string) => {
      recordCall('deleteEntity', [table, id]);
      return await sqliteDb.deleteEntity(table, id);
    },
    deleteStudentCascade: async (studentId: string, activityLog?: any) => {
      recordCall('deleteStudentCascade', [studentId]);
      return await sqliteDb.deleteStudentCascade(studentId, activityLog);
    },
    deleteClassCascade: async (classId: string, activityLog?: any) => {
      recordCall('deleteClassCascade', [classId]);
      return await sqliteDb.deleteClassCascade(classId, activityLog);
    },
    createBackup: async () => {
      recordCall('createBackup', []);
      const res = await sqliteDb.createBackup();
      if (res?.path) restoreBackupFilePath = res.path;
      return res;
    },
    getBackupsInfo: async () => {
      recordCall('getBackupsInfo', []);
      return await sqliteDb.getBackupsInfo();
    },
    exportSql: async () => {
      recordCall('exportSql', []);
      return await sqliteDb.exportSql();
    },
    restoreDb: async () => {
      recordCall('restoreDb', [restoreBackupFilePath]);
      return await sqliteDb.restoreDb(restoreBackupFilePath);
    },
  },
};

if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = {};
}
(globalThis as any).window.electronAPI = electronApiMock;

async function runDeltaPersistenceTests() {
  console.log('--------------------------------------------------');
  console.log('⚡ Running Phase 1 Delta / Entity-Level Persistence Tests...');
  console.log('--------------------------------------------------\n');

  process.env.NODE_ENV = 'test';
  await sqliteDb._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data');
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testDataDir, { recursive: true });
  sqliteDb._reopenDb();

  setAdminSession();

  // Seed baseline real SQLite data BEFORE initializing LocalStorageEngine singleton
  await sqliteDb.initDb();
  await sqliteDb.upsertUser({
    id: 'usr-admin-delta-1',
    username: 'admin_delta',
    role: 'admin',
    email: 'delta@school.test',
    isActive: true,
    mustChangePassword: false,
    createdAt: new Date().toISOString(),
  });
  await sqliteDb.upsertYear({ id: 'ay-delta-1', name: '2026-2027', isCurrent: true });
  await sqliteDb.upsertClass({
    id: 'cls-delta-1',
    name: 'الأول المتوسط',
    stage: 'متوسطة',
    classType: 'non_final',
    order: 1,
    academicYearId: 'ay-delta-1',
    isArchived: false,
  });
  await sqliteDb.upsertClass({
    id: 'cls-delta-empty',
    name: 'صف مؤقت للحذف',
    stage: 'متوسطة',
    classType: 'non_final',
    order: 2,
    academicYearId: 'ay-delta-1',
    isArchived: false,
  });
  await sqliteDb.upsertSection({ id: 'sec-delta-a', classId: 'cls-delta-1', name: 'أ' });
  await sqliteDb.upsertSection({ id: 'sec-delta-b', classId: 'cls-delta-1', name: 'ب' });
  await sqliteDb.upsertSubject({
    id: 'sub-delta-1',
    classId: 'cls-delta-1',
    name: 'الرياضيات',
    maxScore: 100,
    passScore: 50,
    order: 1,
  });
  await sqliteDb.upsertSubject({
    id: 'sub-delta-2',
    classId: 'cls-delta-1',
    name: 'اللغة العربية',
    maxScore: 100,
    passScore: 50,
    order: 2,
  });

  // Pre-seed 20 existing students and 10 grades to represent a populated database
  for (let i = 1; i <= 20; i++) {
    const stuId = `stu-seed-${i}`;
    await sqliteDb.upsertStudent({
      id: stuId,
      name: `طالب مبدئي ${i}`,
      academicYearId: 'ay-delta-1',
      classId: 'cls-delta-1',
      sectionId: 'sec-delta-a',
      seatNumber: i,
      gender: 'male',
      status: 'regular',
    });
    if (i <= 10) {
      await sqliteDb.upsertGrade({
        id: `ay-delta-1_cls-delta-1_sec-delta-a_sub-delta-1_${stuId}`,
        academicYearId: 'ay-delta-1',
        classId: 'cls-delta-1',
        sectionId: 'sec-delta-a',
        subjectId: 'sub-delta-1',
        studentId: stuId,
        term1Score: 70 + i,
      });
    }
  }

  const { db, LocalStorageEngine, buildGradeKey } = await import('../services/storage');
  const { createClassWithSections } = await import('../utils/classCreation');

  await db.whenReady();
  await db.flushPersistence();

  const unsubscribe = db.subscribe(() => {
    listenerNotifyCount++;
  });

  let passed = 0;
  let failed = 0;
  const measurements: Array<{ scenario: string; beforeFullDumpCalls: number; afterDeltaCalls: number }> = [];

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      resetSpy();
      await fn();
      console.log(`  ✅ PASSED: ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  ❌ FAILED: ${name}`);
      console.error(`     ${err?.stack || err?.message || err}`);
      failed++;
    }
  }

  const estimatePrePhase1FullDumpCalls = () => {
    const s = db.getState();
    return (
      2 + // app_settings + database_version
      (s.users?.length || 0) +
      s.academicYears.length +
      s.classes.length +
      s.sections.length +
      s.subjects.length +
      s.students.length +
      Object.keys(s.grades || {}).length +
      Object.keys(s.exemptionSettings || {}).length +
      Object.keys(s.decisionSettings || {}).length +
      Object.keys(s.decisionGrants || {}).length +
      1 + // template
      (s.systemNotifications ? 1 : 0) +
      (s.promotionLogs?.length || 0)
    );
  };

  let createdStudentId = '';
  let createdBatchStudentId = '';

  await test('1. Single addStudent triggers ONLY 1 upsertStudent + 1 insertActivityLog (0 full dumps)', async () => {
    const beforeEstimate = estimatePrePhase1FullDumpCalls();
    const res: any = db.addStudent({
      name: 'طالب تفاضلي منفرد',
      academicYearId: 'ay-delta-1',
      classId: 'cls-delta-1',
      sectionId: 'sec-delta-a',
      gender: 'male',
    });
    assert.ok(res && res.id, 'Student must be created');
    createdStudentId = res.id;
    await db.flushPersistence();

    assert.strictEqual(counts.upsertStudent || 0, 1);
    assert.strictEqual(counts.insertActivityLog || 0, 1);
    assert.strictEqual(counts.upsertGrade || 0, 0);
    assert.strictEqual(counts.upsertClass || 0, 0);
    assert.strictEqual(counts.upsertSection || 0, 0);
    assert.strictEqual(counts.upsertSubject || 0, 0);
    assert.strictEqual(counts.saveSettings || 0, 0);
    assert.strictEqual(counts.upsertUser || 0, 0);
    assert.strictEqual(countWriteCalls(), 2);

    measurements.push({
      scenario: 'Single addStudent',
      beforeFullDumpCalls: beforeEstimate + 1,
      afterDeltaCalls: countWriteCalls(),
    });
  });

  await test('2. updateStudent triggers ONLY 1 upsertStudent + 1 insertActivityLog', async () => {
    const existing = db.getState().students.find((s) => s.id === createdStudentId)!;
    const updRes = db.updateStudent({ ...existing, name: 'طالب تفاضلي محدث' });
    assert.strictEqual(updRes.success, true);
    await db.flushPersistence();

    assert.strictEqual(counts.upsertStudent || 0, 1);
    assert.strictEqual(counts.insertActivityLog || 0, 1);
    assert.strictEqual(counts.upsertGrade || 0, 0);
    assert.strictEqual(counts.saveSettings || 0, 0);
    assert.strictEqual(countWriteCalls(), 2);
  });

  await test('3. addStudentsBatch(50) performs 50 upsertStudent + 1 insertActivityLog (no grades/settings)', async () => {
    const batch = Array.from({ length: 50 }, (_, idx) => ({
      name: `طالب دفعة ${idx + 1}`,
      academicYearId: 'ay-delta-1',
      classId: 'cls-delta-1',
      sectionId: 'sec-delta-b',
      gender: idx % 2 === 0 ? 'male' : 'female',
    }));
    const batchRes = db.addStudentsBatch(batch);
    assert.strictEqual(batchRes.addedCount, 50);
    createdBatchStudentId = db.getState().students[db.getState().students.length - 1].id;
    await db.flushPersistence();

    const beforeEstimate = estimatePrePhase1FullDumpCalls();
    assert.strictEqual(counts.executeStudentsBatch || 0, 1);
    assert.strictEqual(counts.upsertGrade || 0, 0);
    assert.strictEqual(counts.saveSettings || 0, 0);
    assert.strictEqual(counts.upsertClass || 0, 0);
    assert.strictEqual(countWriteCalls(), 1);

    measurements.push({
      scenario: 'addStudentsBatch(50)',
      beforeFullDumpCalls: beforeEstimate,
      afterDeltaCalls: countWriteCalls(),
    });
  });

  let createdClassWithSecsId = '';
  let createdSectionIds: string[] = [];

  await test('4. createClassWithSections saves 1 class + 4 sections in ONE batch notification', async () => {
    const beforeEstimate = estimatePrePhase1FullDumpCalls();
    const res = createClassWithSections({
      name: 'الرابع العلمي المطور',
      stage: 'إعدادي',
      classType: 'non_final',
      presetSections: { أ: true, ب: true, ج: true, د: true },
      manualSectionsInput: '',
      academicYearId: 'ay-delta-1',
      existingClassesCountForYear: 2,
    });
    assert.strictEqual(res.success, true);
    if (!res.success) return;

    createdClassWithSecsId = res.schoolClass.id;
    createdSectionIds = res.sections.map((s) => s.id);
    await db.flushPersistence();

    assert.strictEqual(counts.executeClassWithSectionsBatch || 0, 1);
    assert.strictEqual(counts.upsertStudent || 0, 0);
    assert.strictEqual(counts.upsertGrade || 0, 0);
    assert.strictEqual(counts.saveSettings || 0, 0);
    assert.strictEqual(listenerNotifyCount, 1, 'Compound class+sections emits exactly 1 UI notification');

    measurements.push({
      scenario: 'createClassWithSections(4)',
      beforeFullDumpCalls: beforeEstimate * 5, // previously 5 full dumps (1 class + 4 sections)
      afterDeltaCalls: countWriteCalls(),
    });
  });

  let addedBatchSubjectId = '';

  await test('5. addSubjectsBatch(8) persists 8 subjects + activity log in ONE SQLite batch transaction', async () => {
    const beforeEstimate = estimatePrePhase1FullDumpCalls();
    const items = [
      'التربية الإسلامية',
      'اللغة الإنجليزية',
      'الفيزياء',
      'الكيمياء',
      'الأحياء',
      'الحاسوب',
      'التربية الفنية',
      'التربية الرياضية',
    ].map((name, idx) => ({ name, maxScore: 100, passScore: 50, order: idx + 1 }));

    const res = db.addSubjectsBatch(createdClassWithSecsId, items);
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.addedSubjects.length, 8);
    addedBatchSubjectId = res.addedSubjects[0].id;
    await db.flushPersistence();

    assert.strictEqual(counts.executeSubjectsBatch || 0, 1, 'All eight subjects must use one batch IPC/database operation');
    assert.strictEqual(counts.upsertSubject || 0, 0, 'Batch subject persistence must not fall back to individual upserts');
    assert.strictEqual(counts.insertActivityLog || 0, 0, 'Activity log must be committed inside the same batch transaction');
    const batchCall = ipcCalls.find((call) => call.method === 'executeSubjectsBatch');
    assert.strictEqual(batchCall?.args[0], createdClassWithSecsId, 'Batch must target the selected class');
    assert.strictEqual(batchCall?.args[1], 8, 'Batch must contain all eight subjects');
    assert.ok(batchCall?.args[2], 'Activity log must be included in the atomic batch');
    const savedBatchSubjects = await sqliteDb.query('SELECT id FROM subjects WHERE classId = ?', [createdClassWithSecsId]);
    assert.strictEqual(savedBatchSubjects.length, 8, 'All eight subjects must be persisted in the real SQLite database');
    assert.strictEqual(counts.upsertStudent || 0, 0);
    assert.strictEqual(counts.upsertGrade || 0, 0);
    assert.strictEqual(counts.saveSettings || 0, 0);
    assert.strictEqual(listenerNotifyCount, 1, 'Batch subject add emits exactly 1 UI notification');

    measurements.push({
      scenario: 'addSubjectsBatch(8)',
      beforeFullDumpCalls: beforeEstimate * 8,
      afterDeltaCalls: countWriteCalls(),
    });
  });

  await test('6. updateSettings saves ONLY app_settings key + 1 insertActivityLog', async () => {
    const beforeEstimate = estimatePrePhase1FullDumpCalls();
    db.updateSettings({ schoolName: 'ثانوية التفوق المركزية' });
    await db.flushPersistence();

    assert.strictEqual(counts.saveSettings || 0, 1);
    const saveCall = ipcCalls.find((c) => c.method === 'saveSettings');
    assert.strictEqual(saveCall?.args[0], 'app_settings');
    assert.strictEqual(counts.insertActivityLog || 0, 1);
    assert.strictEqual(counts.upsertStudent || 0, 0);
    assert.strictEqual(counts.upsertGrade || 0, 0);
    assert.strictEqual(countWriteCalls(), 2);

    measurements.push({
      scenario: 'updateSettings(schoolName)',
      beforeFullDumpCalls: beforeEstimate,
      afterDeltaCalls: countWriteCalls(),
    });
  });

  await test('7. saveGradeField with invalidated decision grant deletes grant via delta without full dump + rolls back on error', async () => {
    // Prepare decision settings & decision grant on failing score (46 < passScore 50)
    db.saveDecisionSettings({
      academicYearId: 'ay-delta-1',
      maxFailedSubjectsAllowed: 4,
      primaryAssistanceMarks: 10,
      secondRoundAdditionalAssistanceMarks: 0,
      notes: 'اختبار',
      updatedAt: new Date().toISOString(),
    });
    await db.saveGradeField(
      'ay-delta-1',
      'cls-delta-1',
      'sec-delta-a',
      'sub-delta-1',
      createdStudentId,
      'term1Score',
      'الفصل الأول',
      46
    );
    await db.saveGradeField(
      'ay-delta-1',
      'cls-delta-1',
      'sec-delta-a',
      'sub-delta-1',
      createdStudentId,
      'midtermScore',
      'نصف السنة',
      46
    );
    await db.saveGradeField(
      'ay-delta-1',
      'cls-delta-1',
      'sec-delta-a',
      'sub-delta-1',
      createdStudentId,
      'term2Score',
      'الفصل الثاني',
      46
    );
    await db.saveGradeField(
      'ay-delta-1',
      'cls-delta-1',
      'sec-delta-a',
      'sub-delta-1',
      createdStudentId,
      'finalExamScore',
      'الامتحان النهائي',
      46
    );
    const grantRes = db.grantDecision({
      academicYearId: 'ay-delta-1',
      classId: 'cls-delta-1',
      sectionId: 'sec-delta-a',
      studentId: createdStudentId,
      subjectId: 'sub-delta-1',
      round: 'round1',
    });
    assert.strictEqual(grantRes.success, true);
    await db.flushPersistence();
    assert.strictEqual(Object.keys(db.getState().decisionGrants || {}).length, 1);

    // Clear counters and trigger revalidation grant removal by upgrading finalExamScore to 54 (finalScore -> 50)
    resetSpy();
    const beforeEstimate = estimatePrePhase1FullDumpCalls();
    const saveRes = await db.saveGradeField(
      'ay-delta-1',
      'cls-delta-1',
      'sec-delta-a',
      'sub-delta-1',
      createdStudentId,
      'finalExamScore',
      'الامتحان النهائي',
      54
    );
    assert.strictEqual(saveRes.success, true);
    assert.strictEqual(Object.keys(db.getState().decisionGrants || {}).length, 0);

    assert.strictEqual(counts.executeGradeSaveBatch || 0, 1);
    assert.strictEqual(counts.upsertGrade || 0, 0);
    assert.strictEqual(counts.deleteEntity || 0, 0);
    const gradeBatchCall = ipcCalls.find((c) => c.method === 'executeGradeSaveBatch');
    assert.strictEqual(gradeBatchCall?.args[1], 1, 'The invalidated decision grant must be removed in the same grade transaction');
    assert.strictEqual(counts.insertActivityLog || 0, 0);
    assert.strictEqual(counts.upsertStudent || 0, 0);
    assert.strictEqual(counts.saveSettings || 0, 0);
    assert.strictEqual(countWriteCalls(), 1);

    // Verify grant is also gone from SQLite
    const persistedAfter = await sqliteDb.loadAll();
    assert.strictEqual(persistedAfter.decisionGrants.length, 0);

    // Now re-grant and verify rollback if deleteEntity fails
    await db.saveGradeField(
      'ay-delta-1',
      'cls-delta-1',
      'sec-delta-a',
      'sub-delta-1',
      createdStudentId,
      'finalExamScore',
      'الامتحان النهائي',
      46
    );
    const regrantRes = db.grantDecision({
      academicYearId: 'ay-delta-1',
      classId: 'cls-delta-1',
      sectionId: 'sec-delta-a',
      studentId: createdStudentId,
      subjectId: 'sub-delta-1',
      round: 'round1',
    });
    assert.strictEqual(regrantRes.success, true);
    await db.flushPersistence();
    const grantsBeforeFail = Object.keys(db.getState().decisionGrants || {}).length;
    assert.strictEqual(grantsBeforeFail, 1);

    resetSpy();
    failNextCall = { method: 'executeGradeSaveBatch', message: 'Simulated grade transaction failure' };
    const failSave = await db.saveGradeField(
      'ay-delta-1',
      'cls-delta-1',
      'sec-delta-a',
      'sub-delta-1',
      createdStudentId,
      'finalExamScore',
      'الامتحان النهائي',
      58
    );
    assert.strictEqual(failSave.success, false);
    assert.strictEqual(Object.keys(db.getState().decisionGrants || {}).length, 1, 'Invalidated grant rolled back cleanly on error');
    const rolledBackGradeKey = buildGradeKey('ay-delta-1', 'cls-delta-1', 'sec-delta-a', 'sub-delta-1', createdStudentId);
    assert.strictEqual(db.getState().grades[rolledBackGradeKey].finalExamScore, 46, 'Grade field rolled back cleanly on grant deletion failure');

    measurements.push({
      scenario: 'saveGradeField(+grant revoke)',
      beforeFullDumpCalls: beforeEstimate,
      afterDeltaCalls: 1,
    });
  });

  await test('8. Deletes, transfers, persistQueue causal order, rollback & full-dump guard', async () => {
    // Guard against legacy untyped notify() / notify(true)
    await assert.rejects(
      async () => await (db as any).notify(),
      /عملية حفظ غير معروفة/
    );
    await assert.rejects(
      async () => await (db as any).notify(true),
      /عملية حفظ غير معروفة/
    );

    // Transfer without class change (no grade migration)
    resetSpy();
    const tRes = db.transferStudent(createdStudentId, 'cls-delta-1', 'sec-delta-b', { isCorrection: false });
    assert.strictEqual(tRes.success, true);
    await db.flushPersistence();
    assert.strictEqual(counts.executeStudentTransferBatch || 0, 1);
    assert.strictEqual(counts.upsertStudent || 0, 0);
    assert.strictEqual(counts.upsertGrade || 0, 0);

    // Transfer with isCorrection=true across classes migrating grade record & deleting old grade row
    const trStu: any = db.addStudent({
      name: 'طالب تصحيح نقل',
      academicYearId: 'ay-delta-1',
      classId: 'cls-delta-1',
      sectionId: 'sec-delta-a',
    });
    await db.saveGradeField('ay-delta-1', 'cls-delta-1', 'sec-delta-a', 'sub-delta-1', trStu.id, 'term1Score', 'الفصل الأول', 82);
    const oldTrGradeKey = buildGradeKey('ay-delta-1', 'cls-delta-1', 'sec-delta-a', 'sub-delta-1', trStu.id);
    const newTrGradeKey = buildGradeKey('ay-delta-1', createdClassWithSecsId, createdSectionIds[0], 'sub-delta-1', trStu.id);
    resetSpy();
    const trCorrectionRes = db.transferStudent(trStu.id, createdClassWithSecsId, createdSectionIds[0], { isCorrection: true });
    assert.strictEqual(trCorrectionRes.success, true);
    await db.flushPersistence();
    assert.strictEqual(counts.executeStudentTransferBatch || 0, 1);
    assert.strictEqual(counts.upsertStudent || 0, 0);
    assert.strictEqual(counts.upsertGrade || 0, 0);
    assert.strictEqual(counts.deleteEntity || 0, 0);
    assert.ok(!db.getState().grades[oldTrGradeKey], 'Old grade key removed after correction transfer');
    assert.ok(db.getState().grades[newTrGradeKey], 'Migrated grade key exists after correction transfer');
    await db.deleteStudent(trStu.id);

    // Update section + delete unused section + delete unused subject + delete empty class
    resetSpy();
    const secToEdit = db.getState().sections.find((s) => s.id === createdSectionIds[0])!;
    db.updateSection({ ...secToEdit, name: 'أ المعدلة' });
    db.deleteSection(createdSectionIds[3]);
    db.deleteSubject(addedBatchSubjectId);
    db.deleteClass('cls-delta-empty');
    await db.flushPersistence();

    assert.strictEqual(counts.upsertSection || 0, 1);
    assert.strictEqual(counts.deleteEntity || 0, 3);
    assert.strictEqual(counts.upsertStudent || 0, 0);

    // Sequential causal order test: add -> update -> delete same student back-to-back
    resetSpy();
    const seqAdded: any = db.addStudent({
      name: 'طالب تسلسل زمني',
      academicYearId: 'ay-delta-1',
      classId: 'cls-delta-1',
      sectionId: 'sec-delta-a',
    });
    db.updateStudent({ ...seqAdded, name: 'طالب تسلسل معدل' });
    const seqDelPromise = db.deleteStudent(seqAdded.id);
    const seqDelRes = await seqDelPromise;
    await db.flushPersistence();
    assert.strictEqual(seqDelRes.success, true);
    const dbAfterSeq = await sqliteDb.loadAll();
    assert.strictEqual(
      dbAfterSeq.students.some((s: any) => s.id === seqAdded.id),
      false,
      'Sequential add -> update -> delete must execute in causal order via persistQueue'
    );

    // Rollback test for queued sync addStudent failure
    resetSpy();
    const studentCountBeforeFail = db.getState().students.length;
    const logsCountBeforeFail = db.getActivityLogs().length;
    failNextCall = { method: 'upsertStudent', message: 'Simulated disk full on addStudent' };
    const failedQueued: any = db.addStudent({
      name: 'طالب فاشل للتراجع',
      academicYearId: 'ay-delta-1',
      classId: 'cls-delta-1',
      sectionId: 'sec-delta-a',
    });
    assert.ok(failedQueued.id);
    await db.flushPersistence();
    assert.ok(db.getLastPersistenceError()?.includes('Simulated disk full'), 'Last persistence error recorded');
    assert.strictEqual(db.getState().students.length, studentCountBeforeFail, 'Failed addStudent rolled back in memory');
    assert.strictEqual(db.getActivityLogs().length, logsCountBeforeFail, 'Failed activity log rolled back in memory');

    // Next valid write clears persistence error
    db.updateSettings({ directorName: 'الأستاذ كريم' });
    await db.flushPersistence();
    assert.strictEqual(db.getLastPersistenceError(), null);

    // Delete batch student cascade
    resetSpy();
    const cascadeDel = await db.deleteStudent(createdBatchStudentId);
    assert.strictEqual(cascadeDel.success, true);
    assert.strictEqual(counts.deleteStudentCascade || 0, 1);
    assert.strictEqual(counts.insertActivityLog || 0, 0);
    assert.strictEqual(counts.upsertStudent || 0, 0);
  });

  await test('9. Simulated restart loads all delta-persisted records accurately from SQLite', async () => {
    const snapshotState = db.getState();
    const freshEngine = new LocalStorageEngine();
    await freshEngine.whenReady();
    const reloaded = freshEngine.getState();

    assert.strictEqual(reloaded.settings.schoolName, 'ثانوية التفوق المركزية');
    assert.strictEqual(reloaded.settings.directorName, 'الأستاذ كريم');
    assert.strictEqual(reloaded.students.length, snapshotState.students.length);
    assert.strictEqual(reloaded.classes.length, snapshotState.classes.length);
    assert.strictEqual(reloaded.sections.length, snapshotState.sections.length);
    assert.strictEqual(reloaded.subjects.length, snapshotState.subjects.length);
    assert.ok(reloaded.students.some((s) => s.id === createdStudentId && s.sectionId === 'sec-delta-b'));
    assert.ok(reloaded.classes.some((c) => c.id === createdClassWithSecsId && c.name === 'الرابع العلمي المطور'));
    assert.ok(!reloaded.students.some((s) => s.id === createdBatchStudentId));
  });

  await test('10. Backup, JSON export/import full_sync, and SQLite restore work cleanly', async () => {
    const backupRes = await db.createManualBackup();
    assert.strictEqual(backupRes.success, true);
    assert.ok(restoreBackupFilePath && fs.existsSync(restoreBackupFilePath), 'SQLite backup file created');

    const exportedJson = db.exportJSON();
    // Mutate after backup & JSON export
    db.updateSettings({ schoolName: 'اسم مؤقت قبل الاستعادة' });
    await db.flushPersistence();
    assert.strictEqual(db.getState().settings.schoolName, 'اسم مؤقت قبل الاستعادة');

    // Restore from SQLite backup
    resetSpy();
    const restoreRes = await db.restoreDbFromFile();
    assert.strictEqual(restoreRes.success, true);
    assert.strictEqual(db.getState().settings.schoolName, 'ثانوية التفوق المركزية');
    assert.strictEqual(counts.restoreDb || 0, 1);
    assert.strictEqual(counts.loadAll || 0, 1);
    assert.strictEqual(counts.insertActivityLog || 0, 1);
    assert.strictEqual(counts.upsertStudent || 0, 0, 'SQLite restore must NOT rewrite students via full dump');

    // Export / import JSON explicit full_sync path
    resetSpy();
    const importRes = await db.importJSON(exportedJson);
    assert.strictEqual(importRes.success, true);
    assert.ok((counts.upsertStudent || 0) >= 60, 'Explicit importJSON performs full_sync');
    assert.strictEqual(db.getState().settings.schoolName, 'ثانوية التفوق المركزية');
  });

  unsubscribe();
  await sqliteDb._closeDb();
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }

  console.log('\n📊 Before (Full Dump) vs. After (Delta Persistence) IPC Call Comparison:');
  for (const m of measurements) {
    console.log(`   - ${m.scenario}: Before = ${m.beforeFullDumpCalls} calls | After = ${m.afterDeltaCalls} calls`);
  }

  console.log('\n--------------------------------------------------');
  console.log(`⚡ Delta Persistence Test Results: ${passed} Passed, ${failed} Failed`);
  console.log('--------------------------------------------------');

  if (failed > 0) {
    process.exit(1);
  }
}

runDeltaPersistenceTests().catch((err) => {
  console.error('Fatal delta persistence test error:', err);
  process.exit(1);
});
