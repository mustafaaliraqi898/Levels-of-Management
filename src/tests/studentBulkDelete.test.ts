import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { paginateStudents, toggleFilteredStudentSelection } from '../utils/studentPagination';

process.env.NODE_ENV = 'test';
const require = createRequire(import.meta.url);
const sqliteDb = require('../../electron/database.cjs');

// Polyfill browser globals before importing storage module
const localStore = new Map<string, string>();
const sessionStore = new Map<string, string>();
let localStorageQuotaLimitBytes: number | null = null;
let localStorageSetCount = 0;

function makeQuotaError(): Error & { name: string; code: number } {
  const err = new Error(
    "QuotaExceededError: Failed to execute 'setItem' on 'Storage': Setting the value of 'school_grades_offline_db_v3' exceeded the quota."
  ) as Error & { name: string; code: number };
  err.name = 'QuotaExceededError';
  err.code = 22;
  return err;
}

(globalThis as any).localStorage = {
  getItem: (k: string) => localStore.get(k) ?? null,
  setItem: (k: string, v: string) => {
    const str = String(v);
    localStorageSetCount++;
    if (localStorageQuotaLimitBytes !== null && str.length > localStorageQuotaLimitBytes) {
      throw makeQuotaError();
    }
    localStore.set(k, str);
  },
  removeItem: (k: string) => {
    localStore.delete(k);
  },
  clear: () => {
    localStore.clear();
  },
};

(globalThis as any).sessionStorage = {
  getItem: (k: string) => sessionStore.get(k) ?? null,
  setItem: (k: string, v: string) => {
    sessionStore.set(k, String(v));
  },
  removeItem: (k: string) => {
    sessionStore.delete(k);
  },
  clear: () => {
    sessionStore.clear();
  },
};

if (typeof (globalThis as any).requestAnimationFrame === 'undefined') {
  (globalThis as any).requestAnimationFrame = (cb: () => void) => {
    cb();
    return 1;
  };
}

// Lightweight IndexedDB mock for browser QuotaExceededError overflow fallback tests
function createIndexedDbMock() {
  const databases = new Map<string, Map<string, Map<string, any>>>();

  return {
    open(name: string) {
      const req: any = {
        result: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      };
      queueMicrotask(() => {
        let stores = databases.get(name);
        const needsUpgrade = !stores;
        if (!stores) {
          stores = new Map();
          databases.set(name, stores);
        }
        const dbHandle: any = {
          objectStoreNames: {
            contains: (storeName: string) => stores!.has(storeName),
          },
          createObjectStore: (storeName: string) => {
            if (!stores!.has(storeName)) stores!.set(storeName, new Map());
          },
          close: () => undefined,
          transaction: (storeName: string) => {
            const storeMap = stores!.get(storeName) || new Map();
            stores!.set(storeName, storeMap);
            const tx: any = {
              error: null,
              oncomplete: null,
              onerror: null,
              onabort: null,
              objectStore: () => ({
                put: (value: any, key: string) => {
                  storeMap.set(key, structuredClone(value));
                },
                get: (key: string) => {
                  const getReq: any = { result: undefined, onsuccess: null, onerror: null };
                  queueMicrotask(() => {
                    getReq.result = storeMap.has(key) ? structuredClone(storeMap.get(key)) : undefined;
                    getReq.onsuccess?.();
                  });
                  return getReq;
                },
                delete: (key: string) => {
                  storeMap.delete(key);
                },
              }),
            };
            queueMicrotask(() => {
              tx.oncomplete?.();
            });
            return tx;
          },
        };
        req.result = dbHandle;
        if (needsUpgrade && typeof req.onupgradeneeded === 'function') {
          req.onupgradeneeded();
        }
        req.onsuccess?.();
      });
      return req;
    },
  };
}

function setAdminSession() {
  sessionStorage.setItem(
    'school_app_auth_session',
    JSON.stringify({
      user: {
        id: 'usr-admin-bulkdel',
        username: 'admin',
        role: 'admin',
        isActive: true,
      },
      token: 'bulkdel-token',
      loginTime: new Date().toISOString(),
    })
  );
}

let sqliteBatchCalls = 0;
let failNextSqliteBulkDelete: string | null = null;

const electronApiMock = {
  isElectron: true,
  auth: {
    getCurrentUser: async () => ({ id: 'usr-admin-bulkdel', username: 'admin', role: 'admin' }),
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
    executeStudentsBatch: async (students: any[], log?: any) => sqliteDb.executeStudentsBatch(students, log),
    upsertGrade: async (g: any) => sqliteDb.upsertGrade(g),
    executeGradeSaveBatch: async (g: any, removedIds: string[], log?: any) =>
      sqliteDb.executeGradeSaveBatch(g, removedIds, log),
    saveExemptionSettings: async (s: any) => sqliteDb.saveExemptionSettings(s),
    saveDecisionSettings: async (s: any) => sqliteDb.saveDecisionSettings(s),
    upsertDecisionGrant: async (g: any) => sqliteDb.upsertDecisionGrant(g),
    saveCertificateTemplate: async (c: any, i: any) => sqliteDb.saveCertificateTemplate(c, i),
    upsertPromotionLog: async (l: any) => sqliteDb.upsertPromotionLog(l),
    insertActivityLog: async (l: any) => sqliteDb.insertActivityLog(l),
    queryActivityLogs: async (p: any) => sqliteDb.queryActivityLogs(p),
    deleteEntity: async (t: string, id: string) => sqliteDb.deleteEntity(t, id),
    deleteStudentCascade: async (id: string, log?: any) => sqliteDb.deleteStudentCascade(id, log),
    executeStudentsDeleteBatch: async (studentIds: string[], log?: any) => {
      sqliteBatchCalls++;
      if (failNextSqliteBulkDelete) {
        const msg = failNextSqliteBulkDelete;
        failNextSqliteBulkDelete = null;
        throw new Error(msg);
      }
      return sqliteDb.executeStudentsDeleteBatch(studentIds, log);
    },
    deleteClassCascade: async (id: string, log?: any) => sqliteDb.deleteClassCascade(id, log),
    createBackup: async () => sqliteDb.createBackup(),
    restoreDb: async (p: string) => sqliteDb.restoreDb(p),
    exportSql: async () => sqliteDb.exportSql(),
  },
};

async function runBulkDeleteTests() {
  console.log('--------------------------------------------------');
  console.log('Running Atomic Student Bulk Delete & Quota Fallback Tests...');
  console.log('--------------------------------------------------\n');

  setAdminSession();
  const { LocalStorageEngine } = await import('../services/storage');

  // =========================================================================
  // PART 1: BROWSER MODE (localStorage + IndexedDB fallback + Rollback)
  // =========================================================================
  (globalThis as any).window = {};
  delete (globalThis as any).indexedDB;
  localStore.clear();
  localStorageQuotaLimitBytes = null;
  localStorageSetCount = 0;

  const browserDb = new LocalStorageEngine();
  await browserDb.whenReady();

  browserDb.addAcademicYear({ name: '2026-2027', isCurrent: true });
  const browserYearId = browserDb.getState().academicYears[0].id;
  const classRes1 = browserDb.addClass({ name: 'الأول المتوسط', academicYearId: browserYearId, classType: 'non_final' });
  const secRes1 = browserDb.addSection({ classId: classRes1.id!, name: 'أ' });
  const classRes2 = browserDb.addClass({ name: 'الثاني المتوسط', academicYearId: browserYearId, classType: 'non_final' });
  const secRes2 = browserDb.addSection({ classId: classRes2.id!, name: 'أ' });
  const subRes1 = browserDb.addSubject({ classId: classRes1.id!, name: 'الرياضيات' });
  const subRes2 = browserDb.addSubject({ classId: classRes2.id!, name: 'العلوم' });
  await browserDb.flushPersistence();

  // Seed 600 students in class 1 and 50 unselected students in class 2 (plus 1 single test student)
  const batchStudentsClass1 = Array.from({ length: 600 }, (_, i) => ({
    name: `طالب متفوق ${i + 1}`,
    registrationNumber: `REG-B-${i + 1}`,
    academicYearId: browserYearId,
    classId: classRes1.id!,
    sectionId: secRes1.id!,
    status: 'regular' as const,
  }));
  const addBatch1 = browserDb.addStudentsBatch(batchStudentsClass1);
  assert.equal(addBatch1.addedCount, 600);

  const batchStudentsClass2 = Array.from({ length: 50 }, (_, i) => ({
    name: `طالب باقي ${i + 1}`,
    registrationNumber: `REG-KEEP-${i + 1}`,
    academicYearId: browserYearId,
    classId: classRes2.id!,
    sectionId: secRes2.id!,
    status: 'regular' as const,
  }));
  const addBatch2 = browserDb.addStudentsBatch(batchStudentsClass2);
  assert.equal(addBatch2.addedCount, 50);
  await browserDb.flushPersistence();

  // Add grades for all class 2 (unselected) students and first 30 class 1 students
  const seededStudents = browserDb.getState().students;
  const class1Students = seededStudents.filter((s) => s.classId === classRes1.id!);
  const class2Students = seededStudents.filter((s) => s.classId === classRes2.id!);

  for (const stu of class2Students) {
    await browserDb.saveGradeField(
      browserYearId,
      classRes2.id!,
      secRes2.id!,
      subRes2.id!,
      stu.id,
      'term1Score',
      'الفصل الأول',
      88
    );
  }
  for (const stu of class1Students.slice(0, 30)) {
    await browserDb.saveGradeField(
      browserYearId,
      classRes1.id!,
      secRes1.id!,
      subRes1.id!,
      stu.id,
      'term1Score',
      'الفصل الأول',
      75
    );
  }

  // Test 1: Single student deletion
  const singleTarget = class1Students[0];
  const singleDelRes = await browserDb.deleteStudent(singleTarget.id);
  assert.equal(singleDelRes.success, true);
  assert.equal(
    browserDb.getState().students.some((s) => s.id === singleTarget.id),
    false,
    'Single deleted student must be removed'
  );

  // Test 2: Delete 25 students from current page (page 1 of 25)
  const remainingAfterSingle = browserDb
    .getState()
    .students.filter((s) => s.classId === classRes1.id!);
  const page1Ids = paginateStudents(remainingAfterSingle, 1, 25).map((s) => s.id);
  assert.equal(page1Ids.length, 25);

  localStorageSetCount = 0;
  const page1DeleteRes = await browserDb.deleteStudentsBatch(page1Ids);
  assert.equal(page1DeleteRes.success, true);
  assert.equal(page1DeleteRes.deletedCount, 25);
  assert.equal(localStorageSetCount, 1, 'Deleting 25 students must persist in a single write');

  // Test 3: Select ALL filtered students across multiple pages (75 students = 3 pages) and delete atomically
  const class1PoolForMultiPage = browserDb
    .getState()
    .students.filter((s) => s.classId === classRes1.id!)
    .slice(0, 75);
  const selectedAcross3Pages = toggleFilteredStudentSelection(
    [],
    class1PoolForMultiPage.map((s) => s.id)
  );
  assert.equal(selectedAcross3Pages.length, 75);

  localStorageSetCount = 0;
  const multiPageDelRes = await browserDb.deleteStudentsBatch(selectedAcross3Pages);
  assert.equal(multiPageDelRes.success, true);
  assert.equal(multiPageDelRes.deletedCount, 75);
  assert.equal(localStorageSetCount, 1, 'Multi-page select-all delete must write to storage only once');

  // Test 4, 5, 6: Remaining 499 class 1 students deleted in large batch; unselected class 2 + grades untouched
  const remainingClass1Ids = browserDb
    .getState()
    .students.filter((s) => s.classId === classRes1.id!)
    .map((s) => s.id);
  assert.equal(remainingClass1Ids.length, 499);

  const logsBeforeBatch = browserDb.getState().activityLogs?.length || 0;
  localStorageSetCount = 0;
  const largeBrowserBatchRes = await browserDb.deleteStudentsBatch(remainingClass1Ids);
  assert.equal(largeBrowserBatchRes.success, true);
  assert.equal(largeBrowserBatchRes.deletedCount, 499);
  assert.equal(localStorageSetCount, 1, 'Deleting 499 students in browser must perform exactly 1 disk save');
  assert.equal(
    (browserDb.getState().activityLogs?.length || 0) - logsBeforeBatch,
    1,
    'Bulk delete must write only 1 compact summary activity log'
  );

  // Verify unselected class 2 students & grades are completely intact
  const postBatchState = browserDb.getState();
  assert.equal(
    postBatchState.students.filter((s) => s.classId === classRes2.id!).length,
    50,
    'Unselected students must remain untouched'
  );
  assert.equal(
    Object.values(postBatchState.grades).filter((g) => g.classId === classRes2.id!).length,
    50,
    'Unselected students grades must remain untouched'
  );
  assert.equal(
    Object.values(postBatchState.grades).filter((g) => g.classId === classRes1.id!).length,
    0,
    'All linked grades of deleted students must be removed'
  );
  console.log('✓ Scenarios 1, 2, 3, 5, 6 (Browser mode single, 25-page, multi-page, large batch & untouched check) passed');

  // Test 8a: QuotaExceededError WITHOUT IndexedDB -> full atomic rollback, zero partial deletion
  const rollbackBatch = Array.from({ length: 40 }, (_, i) => ({
    name: `طالب تراجع ${i + 1}`,
    registrationNumber: `REG-RB-${i + 1}`,
    academicYearId: browserYearId,
    classId: classRes1.id!,
    sectionId: secRes1.id!,
    status: 'regular' as const,
  }));
  const addRollbackRes = browserDb.addStudentsBatch(rollbackBatch);
  assert.equal(addRollbackRes.addedCount, 40);
  await browserDb.flushPersistence();
  const studentsBeforeFail = browserDb.getState().students;
  const targetRollbackIds = studentsBeforeFail
    .filter((s) => s.classId === classRes1.id!)
    .map((s) => s.id);
  assert.equal(targetRollbackIds.length, 40);
  const rawStorageBeforeFail = localStorage.getItem('school_grades_offline_db_v3');

  // Simulate strict localStorage quota failure WITH no IndexedDB
  localStorageQuotaLimitBytes = 500;
  delete (globalThis as any).indexedDB;

  const failDeleteRes = await browserDb.deleteStudentsBatch(targetRollbackIds);
  assert.equal(failDeleteRes.success, false, 'Bulk delete must return success: false on persistence failure');
  assert.equal(failDeleteRes.deletedCount, 0, 'deletedCount must be 0 on persistence failure');
  assert.ok(failDeleteRes.error, 'Failure must include explicit error message');
  assert.equal(
    browserDb.getState().students.filter((s) => s.classId === classRes1.id!).length,
    40,
    'Zero partial deletions: all 40 students must be restored in memory after QuotaExceededError'
  );
  assert.equal(
    localStorage.getItem('school_grades_offline_db_v3'),
    rawStorageBeforeFail,
    'localStorage snapshot must remain unchanged after rollback'
  );
  console.log('✓ Scenario 8a (Browser QuotaExceededError rollback without IndexedDB) passed');

  // Test 7a: QuotaExceededError WITH IndexedDB fallback -> saves cleanly and survives restart
  (globalThis as any).indexedDB = createIndexedDbMock();
  // Set quota threshold below serialized size (~80KB) so setItem fails, while 55-byte pointer succeeds
  localStorageQuotaLimitBytes = 1024;

  const idbFallbackRes = await browserDb.deleteStudentsBatch(targetRollbackIds.slice(0, 30));
  assert.equal(idbFallbackRes.success, true, 'IndexedDB fallback must handle QuotaExceededError cleanly');
  assert.equal(idbFallbackRes.deletedCount, 30);

  const markerRaw = localStorage.getItem('school_grades_offline_db_v3');
  assert.ok(markerRaw && markerRaw.includes('__idbRedirect'), 'localStorage must hold __idbRedirect marker');

  // Restart fresh browser engine and verify persistence
  localStorageQuotaLimitBytes = null;
  const restartedBrowserDb = new LocalStorageEngine();
  await restartedBrowserDb.whenReady();
  assert.equal(restartedBrowserDb.getDbError(), null, 'Restarting from IndexedDB fallback must succeed without errors');
  assert.equal(
    restartedBrowserDb.getState().students.filter((s) => s.classId === classRes1.id!).length,
    10,
    'Restarted browser DB must retain the post-bulk-delete 10 remaining class 1 students'
  );
  assert.equal(
    restartedBrowserDb.getState().students.filter((s) => s.classId === classRes2.id!).length,
    50,
    'Restarted browser DB must preserve all 50 untouched class 2 students'
  );
  console.log('✓ Scenario 7a (Browser IndexedDB quota fallback & restart persistence) passed');

  // =========================================================================
  // PART 2: SQLITE / ELECTRON MODE (Large batch 1,000+ students, Chunking, Reload, Rollback)
  // =========================================================================
  delete (globalThis as any).indexedDB;
  localStore.clear();
  localStorageQuotaLimitBytes = null;
  process.env.NODE_ENV = 'test';

  await sqliteDb._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data');
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testDataDir, { recursive: true });
  sqliteDb._reopenDb();

  (globalThis as any).window = { electronAPI: electronApiMock };
  const sqliteEngine = new LocalStorageEngine();
  await sqliteEngine.whenReady();
  assert.equal(sqliteEngine.getDbError(), null);

  await sqliteDb.upsertUser({
    id: 'usr-admin-bulkdel',
    username: 'admin',
    role: 'admin',
    isActive: 1,
    mustChangePassword: 0,
    createdAt: new Date().toISOString(),
  });
  await sqliteDb.upsertYear({ id: 'ay-sq-1', name: '2026-2027', isCurrent: 1 });
  // Reload after seeding year/user cleanly
  await sqliteEngine.reloadDataFromSqlite();

  const sqClass1 = sqliteEngine.addClass({ name: 'الثالث المتوسط', academicYearId: 'ay-sq-1', classType: 'non_final' });
  const sqSec1 = sqliteEngine.addSection({ classId: sqClass1.id!, name: 'أ' });
  const sqClass2 = sqliteEngine.addClass({ name: 'الرابع العلمي', academicYearId: 'ay-sq-1', classType: 'non_final' });
  const sqSec2 = sqliteEngine.addSection({ classId: sqClass2.id!, name: 'أ' });
  const sqSub1 = sqliteEngine.addSubject({ classId: sqClass1.id!, name: 'الفيزياء' });
  const sqSub2 = sqliteEngine.addSubject({ classId: sqClass2.id!, name: 'الكيمياء' });
  await sqliteEngine.flushPersistence();

  // Seed 1,000 students to delete + 50 students to keep in SQLite
  const sqBatchDeleteStudents = Array.from({ length: 1000 }, (_, i) => ({
    name: `طالب كبير ${i + 1}`,
    registrationNumber: `SQ-DEL-${i + 1}`,
    academicYearId: 'ay-sq-1',
    classId: sqClass1.id!,
    sectionId: sqSec1.id!,
    status: 'regular' as const,
  }));
  const sqBatchKeepStudents = Array.from({ length: 50 }, (_, i) => ({
    name: `طالب باقي سيكوال ${i + 1}`,
    registrationNumber: `SQ-KEEP-${i + 1}`,
    academicYearId: 'ay-sq-1',
    classId: sqClass2.id!,
    sectionId: sqSec2.id!,
    status: 'regular' as const,
  }));

  assert.equal(sqliteEngine.addStudentsBatch(sqBatchDeleteStudents).addedCount, 1000);
  assert.equal(sqliteEngine.addStudentsBatch(sqBatchKeepStudents).addedCount, 50);
  await sqliteEngine.flushPersistence();

  const sqAll = sqliteEngine.getState().students;
  const sqToDeleteIds = sqAll.filter((s) => s.classId === sqClass1.id!).map((s) => s.id);
  const sqKeepStudents = sqAll.filter((s) => s.classId === sqClass2.id!);
  assert.equal(sqToDeleteIds.length, 1000);
  assert.equal(sqKeepStudents.length, 50);

  // Add grades to sample deleted students + all kept students
  for (const stuId of sqToDeleteIds.slice(0, 20)) {
    await sqliteEngine.saveGradeField(
      'ay-sq-1',
      sqClass1.id!,
      sqSec1.id!,
      sqSub1.id!,
      stuId,
      'term1Score',
      'الفصل الأول',
      65
    );
  }
  for (const stu of sqKeepStudents) {
    await sqliteEngine.saveGradeField(
      'ay-sq-1',
      sqClass2.id!,
      sqSec2.id!,
      sqSub2.id!,
      stu.id,
      'term1Score',
      'الفصل الأول',
      94
    );
  }

  // Test 8b: SQLite transaction / IPC failure -> zero partial deletion in BOTH SQLite & memory
  failNextSqliteBulkDelete = 'Simulated SQLite transaction lock failure';
  const sqFailRes = await sqliteEngine.deleteStudentsBatch(sqToDeleteIds.slice(0, 50));
  assert.equal(sqFailRes.success, false);
  assert.equal(sqFailRes.deletedCount, 0);
  assert.equal(
    sqliteEngine.getState().students.filter((s) => s.classId === sqClass1.id!).length,
    1000,
    'SQLite failure must roll back all memory deletions'
  );
  const loadedAfterFail = await sqliteDb.loadAll();
  assert.equal(
    loadedAfterFail.students.filter((s: any) => s.classId === sqClass1.id!).length,
    1000,
    'SQLite DB must still contain all 1000 students after failure'
  );

  // Also test real SQLite mid-batch invalid ID rollback (after first chunk >400)
  const mixedInvalidChunkIds = [...sqToDeleteIds.slice(0, 405), '   '];
  let directDbThrow = false;
  try {
    await sqliteDb.executeStudentsDeleteBatch(mixedInvalidChunkIds);
  } catch {
    directDbThrow = true;
  }
  assert.equal(directDbThrow, true, 'Invalid ID inside large SQLite batch must reject transaction');
  const loadedAfterInvalidChunk = await sqliteDb.loadAll();
  assert.equal(
    loadedAfterInvalidChunk.students.filter((s: any) => s.classId === sqClass1.id!).length,
    1000,
    'SQLite must roll back before committing any chunk when batch fails'
  );
  console.log('✓ Scenario 8b (SQLite failure & transaction rollback) passed');

  // Test 4 & 7b: Large batch 1,000 students in 1 IPC call across SQLite 400-row chunks + restart verify
  sqliteBatchCalls = 0;
  const sqLargeRes = await sqliteEngine.deleteStudentsBatch(sqToDeleteIds);
  assert.equal(sqLargeRes.success, true);
  assert.equal(sqLargeRes.deletedCount, 1000);
  assert.equal(sqliteBatchCalls, 1, 'Deleting 1,000 students must execute in 1 IPC/SQLite call');

  // Restart/reload fresh engine from SQLite file
  const restartedSqliteEngine = new LocalStorageEngine();
  await restartedSqliteEngine.whenReady();
  assert.equal(restartedSqliteEngine.getDbError(), null);
  const reloadedState = restartedSqliteEngine.getState();

  assert.equal(
    reloadedState.students.filter((s) => s.classId === sqClass1.id!).length,
    0,
    'All 1,000 deleted students must stay deleted after SQLite restart'
  );
  assert.equal(
    reloadedState.students.filter((s) => s.classId === sqClass2.id!).length,
    50,
    'All 50 unselected students must survive SQLite restart'
  );
  assert.equal(
    Object.values(reloadedState.grades).filter((g) => g.classId === sqClass1.id!).length,
    0,
    'All grades of 1,000 deleted students must be deleted from SQLite'
  );
  assert.equal(
    Object.values(reloadedState.grades).filter((g) => g.classId === sqClass2.id!).length,
    50,
    'All 50 grades of unselected students must remain intact after SQLite restart'
  );
  console.log('✓ Scenarios 4 & 7b (SQLite 1,000-student atomic delete + restart persistence) passed');

  await sqliteDb._closeDb();
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }

  console.log('\n🎉 ALL 8 BULK DELETE & STORAGE QUOTA TEST SCENARIOS PASSED!');
}

runBulkDeleteTests().catch((err) => {
  console.error('❌ Bulk delete test suite failed:', err);
  process.exit(1);
});
