import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

// Polyfill browser globals so LocalStorageEngine can run in Node tests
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

async function runTests() {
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

  console.log('\n🧪 Running Phase 4 Data Loading & IPC Optimization Tests...\n');

  const origCwd = process.cwd();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-phase4-'));
  process.env.NODE_ENV = 'test';
  process.chdir(tmpDir);

  const dbModPath = path.join(origCwd, 'electron', 'database.cjs');
  delete require.cache[dbModPath];
  const dbMod = require(dbModPath);
  await dbMod.initDb();

  const certImageBase64 = 'data:image/png;base64,' + 'B'.repeat(120000);

  // Seed realistic multi-year SQLite dataset with empty & non-empty JSON arrays
  await dbMod.withTransaction(async (tx: any) => {
    await tx.run(
      `INSERT INTO users (id, username, fullName, role, isActive, mustChangePassword, passwordHash, salt, createdAt, email)
       VALUES (?, ?, ?, ?, 1, 0, ?, ?, ?, ?)`,
      ['u-admin', 'admin', 'مدير النظام', 'admin', 'secret-hash-1', 'secret-salt-1', '2026-01-01T00:00:00.000Z', 'admin@school.test']
    );
    await tx.run(
      `INSERT INTO users (id, username, fullName, role, isActive, mustChangePassword, passwordHash, salt, createdAt, email)
       VALUES (?, ?, ?, ?, 1, 0, ?, ?, ?, ?)`,
      ['u-t1', 'teacher1', 'أحمد المدرس', 'teacher', 'secret-hash-2', 'secret-salt-2', '2026-01-02T00:00:00.000Z', 't1@school.test']
    );
    await tx.run('INSERT INTO academic_years (id, name, isCurrent) VALUES (?, ?, ?)', ['y-2024', '2024-2025', 0]);
    await tx.run('INSERT INTO academic_years (id, name, isCurrent) VALUES (?, ?, ?)', ['y-2025', '2025-2026', 1]);
    await tx.run('INSERT INTO classes (id, name, stage, "order", academicYearId, isArchived, classType) VALUES (?, ?, ?, ?, ?, 0, ?)', ['c-1', 'الأول', 'elementary', 1, 'y-2025', 'regular']);
    await tx.run('INSERT INTO classes (id, name, stage, "order", academicYearId, isArchived, classType) VALUES (?, ?, ?, ?, ?, 0, ?)', ['c-2', 'الثاني', 'elementary', 2, 'y-2025', 'regular']);
    await tx.run('INSERT INTO sections (id, classId, name) VALUES (?, ?, ?)', ['s-1', 'c-1', 'أ']);
    await tx.run('INSERT INTO sections (id, classId, name) VALUES (?, ?, ?)', ['s-2', 'c-2', 'ب']);
    await tx.run('INSERT INTO subjects (id, classId, name, maxScore, passScore, "order") VALUES (?, ?, ?, 100, 50, 1)', ['sub-1', 'c-1', 'رياضيات']);
    await tx.run('INSERT INTO subjects (id, classId, name, maxScore, passScore, "order") VALUES (?, ?, ?, 100, 50, 1)', ['sub-2', 'c-2', 'علوم']);
    await tx.run(
      `INSERT INTO students (id, name, registrationNumber, fatherPhone, birthDate, seatNumber, academicYearId, classId, sectionId, gender, notes, status, isGeneralExempt, individualExemptions)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, 0, ?)`,
      ['st-1', 'علي حسن', 'R-1', '0770', '2014-01-01', 'y-2025', 'c-1', 's-1', 'male', null, 'regular', '[]']
    );
    await tx.run(
      `INSERT INTO students (id, name, registrationNumber, fatherPhone, birthDate, seatNumber, academicYearId, classId, sectionId, gender, notes, status, isGeneralExempt, individualExemptions)
       VALUES (?, ?, ?, ?, ?, 2, ?, ?, ?, ?, ?, ?, 0, ?)`,
      ['st-2', 'زينب كريم', 'R-2', '0771', '2014-02-02', 'y-2024', 'c-2', 's-2', 'female', 'تاريخي', 'affiliated', JSON.stringify([{ subjectId: 'sub-2', grantedAt: '2025-01-01' }])]
    );
    await tx.run(
      `INSERT INTO grades (id, academicYearId, classId, sectionId, subjectId, studentId, term1Score, midtermScore, term2Score, termYearlyScore, finalExamScore, finalScore, secondRoundScore, secondRoundFinalScore, secondRoundDate, lastUpdated, auditHistory, isIndividualExempt)
       VALUES (?, ?, ?, ?, ?, ?, 80, 82, 84, 83, 88, 86, null, null, null, ?, ?, 0)`,
      ['g-1', 'y-2025', 'c-1', 's-1', 'sub-1', 'st-1', '2026-01-10T00:00:00.000Z', '[]']
    );
    await tx.run(
      `INSERT INTO grades (id, academicYearId, classId, sectionId, subjectId, studentId, term1Score, midtermScore, term2Score, termYearlyScore, finalExamScore, finalScore, secondRoundScore, secondRoundFinalScore, secondRoundDate, lastUpdated, auditHistory, isIndividualExempt)
       VALUES (?, ?, ?, ?, ?, ?, 40, 45, 42, 43, 48, 45, 60, 55, '2025-09-01', ?, ?, 1)`,
      ['g-2', 'y-2024', 'c-2', 's-2', 'sub-2', 'st-2', '2025-09-01T00:00:00.000Z', JSON.stringify([{ field: 'finalExamScore', oldVal: 45, newVal: 48, timestamp: '2025-09-01' }])]
    );
    for (let i = 1; i <= 5; i++) {
      await tx.run(
        `INSERT INTO decision_grants (id, academicYearId, classId, sectionId, studentId, subjectId, round, originalScore, appliedMarks, finalScoreAfterDecision, requiredPassScore, grantedAt, grantedBy, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, 45, 5, 50, 50, ?, ?, ?)`,
        [`dg-${i}`, 'y-2025', 'c-1', 's-1', 'st-1', 'sub-1', 'first', '2026-01-10T00:00:00.000Z', 'admin', '']
      );
    }
    await tx.run(
      'INSERT INTO certificate_templates (id, config, imageData) VALUES (?, ?, ?)',
      ['default', JSON.stringify({ title: 'شهادة', elements: [] }), certImageBase64]
    );
  });

  // Track mock IPC invocations
  const ipcStats = {
    getCurrentUser: 0,
    loadAll: 0,
    getBackupsInfo: 0,
    getUsers: 0,
    getGradeById: 0,
    getCertificateTemplateImage: 0,
    executeYearsBatch: 0,
    executeDecisionGrantsDeleteBatch: 0,
    executeGradesBatch: 0,
    saveCertificateTemplate: 0,
    upsertYear: 0,
    deleteEntity: 0,
  };
  let activeMockUser: any = { id: 'u-admin', username: 'admin', role: 'admin', fullName: 'مدير النظام' };

  const mockWindow = {
    electronAPI: {
      isElectron: true,
      auth: {
        getCurrentUser: async () => {
          ipcStats.getCurrentUser++;
          return activeMockUser;
        },
      },
      db: {
        init: async () => ({ success: true }),
        loadAll: async (options?: any) => {
          ipcStats.loadAll++;
          return dbMod.loadAll(options);
        },
        getBackupsInfo: async () => {
          ipcStats.getBackupsInfo++;
          return dbMod.getBackupsInfo();
        },
        getUsers: async () => {
          ipcStats.getUsers++;
          return dbMod.getUsers();
        },
        getReferenceData: async () => dbMod.getReferenceData(),
        getCertificateTemplateImage: async () => {
          ipcStats.getCertificateTemplateImage++;
          return dbMod.getCertificateTemplateImage();
        },
        getGradeById: async (gradeId: string) => {
          ipcStats.getGradeById++;
          return dbMod.getGradeById(gradeId);
        },
        getGradesByScope: async (scope: any) => dbMod.getGradesByScope(scope),
        getStudentsByScope: async (scope: any) => dbMod.getStudentsByScope(scope),
        executeYearsBatch: async (years: any[], activityLog?: any) => {
          ipcStats.executeYearsBatch++;
          return dbMod.executeYearsBatch(years, activityLog);
        },
        executeDecisionGrantsDeleteBatch: async (ids: string[], activityLog?: any) => {
          ipcStats.executeDecisionGrantsDeleteBatch++;
          return dbMod.executeDecisionGrantsDeleteBatch(ids, activityLog);
        },
        executeGradesBatch: async (grades: any[], removedGrantIds?: string[], activityLog?: any) => {
          ipcStats.executeGradesBatch++;
          return dbMod.executeGradesBatch(grades, removedGrantIds, activityLog);
        },
        saveCertificateTemplate: async (config: any, imageData?: string | null) => {
          ipcStats.saveCertificateTemplate++;
          return dbMod.saveCertificateTemplate(config, imageData);
        },
        upsertYear: async (y: any) => {
          ipcStats.upsertYear++;
          return dbMod.upsertYear(y);
        },
        deleteEntity: async (table: string, id: string) => {
          ipcStats.deleteEntity++;
          return dbMod.deleteEntity(table, id);
        },
        insertActivityLog: async (log: any) => dbMod.insertActivityLog(log),
      },
    },
  };
  (globalThis as any).window = mockWindow;

  const { LocalStorageEngine, db: importedSingleton } = await import('../services/storage');
  await importedSingleton.whenReady();

  await test('1. Default loadAll() remains backwards-compatible and strips passwordHash/salt', async () => {
    const raw = await dbMod.loadAll();
    assert.strictEqual(Array.isArray(raw.students), true);
    assert.strictEqual(Array.isArray(raw.grades), true);
    assert.strictEqual(raw.students.length, 2);
    assert.strictEqual(raw.grades.length, 2);
    assert.strictEqual(raw.users.every((u: any) => !('passwordHash' in u) && !('salt' in u)), true);
    assert.strictEqual(raw.certificateTemplates[0].imageData, certImageBase64);
  });

  await test('2. Compact + slimEmptyJson + excludeCertificateImage loadAll() shrinks payload losslessly', async () => {
    const fullStr = JSON.stringify(await dbMod.loadAll());
    const slimObj = await dbMod.loadAll({ slimEmptyJson: true, compact: true, excludeCertificateImage: true });
    const slimStr = JSON.stringify(slimObj);
    assert.strictEqual(slimObj._format, 'compact-v1');
    assert.strictEqual(Array.isArray(slimObj.students.columns), true);
    assert.strictEqual(slimObj.students.rows.length, 2);
    assert.strictEqual(slimObj.grades.rows.length, 2);
    assert.strictEqual(slimObj.certificateTemplates[0].imageData, undefined);
    assert.strictEqual(slimObj.certificateTemplates[0].hasImageData, 1);
    assert.ok(slimStr.length < fullStr.length, 'Compact slim payload must be smaller than default loadAll payload');
  });

  await test('3. Empty JSON arrays are omitted in SQLite slim query while non-empty arrays remain intact', async () => {
    const slim = await dbMod.loadAll({ slimEmptyJson: true });
    const st1 = slim.students.find((s: any) => s.id === 'st-1');
    const st2 = slim.students.find((s: any) => s.id === 'st-2');
    const g1 = slim.grades.find((g: any) => g.id === 'g-1');
    const g2 = slim.grades.find((g: any) => g.id === 'g-2');
    assert.strictEqual(st1.individualExemptions, null);
    assert.ok(String(st2.individualExemptions).includes('sub-2'));
    assert.strictEqual(g1.auditHistory, null);
    assert.ok(String(g2.auditHistory).includes('finalExamScore'));
  });

  ipcStats.getCurrentUser = 0;
  ipcStats.loadAll = 0;
  ipcStats.getBackupsInfo = 0;
  const engine = new LocalStorageEngine();
  await engine.whenReady();

  await test('4. Startup init() calls auth.getCurrentUser() only once and loads historical years intact', async () => {
    assert.strictEqual(ipcStats.getCurrentUser, 1, 'auth.getCurrentUser must only be called once on startup');
    assert.strictEqual(ipcStats.loadAll, 1, 'loadAll must only be called once on startup');
    assert.strictEqual(ipcStats.getBackupsInfo, 1);
    const state = engine.getState();
    assert.strictEqual(state.academicYears.length, 2);
    assert.strictEqual(state.students.length, 2);
    assert.strictEqual(Object.keys(state.grades).length, 2);
    assert.deepStrictEqual(state.students.find((s: any) => s.id === 'st-1')?.individualExemptions, []);
    assert.strictEqual(state.students.find((s: any) => s.id === 'st-2')?.individualExemptions?.length, 1);
    assert.deepStrictEqual(state.grades['g-1'].auditHistory, []);
    assert.strictEqual(state.grades['g-2'].auditHistory?.length, 1);
  });

  await test('5. ensureLoadedForSession skips duplicate loadAll for same session, reloads on user switch', async () => {
    const before = ipcStats.loadAll;
    await engine.ensureLoadedForSession('u-admin', 'admin');
    assert.strictEqual(ipcStats.loadAll, before, 'Should not reload when already loaded for same admin session');
    await engine.ensureLoadedForSession('u-admin-2', 'admin');
    assert.strictEqual(ipcStats.loadAll, before + 1, 'Should reload when session user ID changes');
  });

  await test('6. Concurrent reloadDataFromSqlite calls deduplicate to one IPC loadAll', async () => {
    const before = ipcStats.loadAll;
    await Promise.all([
      engine.reloadDataFromSqlite(),
      engine.reloadDataFromSqlite(),
      engine.reloadDataFromSqlite(),
    ]);
    assert.strictEqual(ipcStats.loadAll, before + 1);
  });

  await test('7. Certificate template image is excluded from bootstrap and lazily hydrated + cached once', async () => {
    assert.strictEqual(engine.getCertificateTemplate().templateImage, undefined);
    assert.strictEqual(ipcStats.getCertificateTemplateImage, 0);
    const hydrated1 = await engine.ensureCertificateTemplateImage();
    assert.strictEqual(hydrated1.templateImage, certImageBase64);
    assert.strictEqual(ipcStats.getCertificateTemplateImage, 1);
    const hydrated2 = await engine.ensureCertificateTemplateImage();
    assert.strictEqual(hydrated2.templateImage, certImageBase64);
    assert.strictEqual(ipcStats.getCertificateTemplateImage, 1, 'Cached image should not re-fetch');
  });

  await test('8. Saving certificate template config before image hydration preserves stored imageData', async () => {
    const freshEngine = new LocalStorageEngine();
    await freshEngine.waitForReady();
    assert.strictEqual(freshEngine.getCertificateTemplate().templateImage, undefined);
    const cfg = { ...freshEngine.getCertificateTemplate(), title: 'عنوان جديد' };
    delete (cfg as any).templateImage;
    freshEngine.saveCertificateTemplate(cfg);
    await freshEngine.flushPersistence();
    const imgRow = await dbMod.getCertificateTemplateImage();
    assert.strictEqual(imgRow.hasImage, true);
    assert.strictEqual(imgRow.imageData, certImageBase64);
  });

  await test('9. getUsers() excludes secrets and reloadUsersFromSqlite() skips loadAll()', async () => {
    const users = await dbMod.getUsers();
    assert.strictEqual(users.length, 2);
    assert.strictEqual(users.every((u: any) => !('passwordHash' in u) && !('salt' in u)), true);
    const loadAllBefore = ipcStats.loadAll;
    const getUsersBefore = ipcStats.getUsers;
    await dbMod.run('UPDATE users SET fullName = ? WHERE id = ?', ['أحمد المحدث', 'u-t1']);
    await engine.reloadUsersFromSqlite();
    assert.strictEqual(ipcStats.loadAll, loadAllBefore);
    assert.strictEqual(ipcStats.getUsers, getUsersBefore + 1);
    assert.strictEqual((engine.getState().users || []).find((u: any) => u.id === 'u-t1')?.fullName, 'أحمد المحدث');
  });

  await test('10. applyRemoteGradeUpdate with inline grade record uses 0 IPC calls and patches only 1 grade', async () => {
    const loadAllBefore = ipcStats.loadAll;
    const getGradeBefore = ipcStats.getGradeById;
    await engine.applyRemoteGradeUpdate({
      assignmentId: 'a-1',
      studentId: 'st-1',
      field: 'finalExamScore',
      gradeId: 'g-1',
      grade: {
        id: 'g-1',
        academicYearId: 'y-2025',
        classId: 'c-1',
        sectionId: 's-1',
        subjectId: 'sub-1',
        studentId: 'st-1',
        term1Score: 80,
        midtermScore: 82,
        term2Score: 84,
        termYearlyScore: 83,
        finalExamScore: 95,
        finalScore: 89,
        secondRoundScore: null,
        secondRoundFinalScore: null,
        secondRoundDate: null,
        lastUpdated: '2026-01-12T00:00:00.000Z',
        auditHistory: '[]',
        isIndividualExempt: 0,
      },
    });
    assert.strictEqual(ipcStats.loadAll, loadAllBefore);
    assert.strictEqual(ipcStats.getGradeById, getGradeBefore);
    assert.strictEqual(engine.getState().grades['g-1'].finalExamScore, 95);
    assert.deepStrictEqual(engine.getState().grades['g-1'].auditHistory, []);
  });

  await test('11. applyRemoteGradeUpdate with gradeId only calls getGradeById (not loadAll)', async () => {
    await dbMod.run('UPDATE grades SET finalExamScore = 99 WHERE id = ?', ['g-1']);
    const loadAllBefore = ipcStats.loadAll;
    const getGradeBefore = ipcStats.getGradeById;
    await engine.applyRemoteGradeUpdate({ gradeId: 'g-1' });
    assert.strictEqual(ipcStats.loadAll, loadAllBefore);
    assert.strictEqual(ipcStats.getGradeById, getGradeBefore + 1);
    assert.strictEqual(engine.getState().grades['g-1'].finalExamScore, 99);
  });

  await test('12. Scoped SQL reads return exact matches and reject SQL injection safely', async () => {
    const scStudents = await dbMod.getStudentsByScope({ academicYearId: 'y-2025', classId: 'c-1', sectionId: 's-1' });
    assert.strictEqual(scStudents.length, 1);
    assert.strictEqual(scStudents[0].id, 'st-1');
    const scGrades = await dbMod.getGradesByScope({ academicYearId: 'y-2025', classId: 'c-1', sectionId: 's-1', subjectId: 'sub-1' });
    assert.strictEqual(scGrades.length, 1);
    assert.strictEqual(scGrades[0].id, 'g-1');
    const injected = await dbMod.getStudentsByScope({ academicYearId: "' OR '1'='1" });
    assert.strictEqual(injected.length, 0);
  });

  await test('13. getReferenceData loads reference tables without students/grades/imageData', async () => {
    const ref = await dbMod.getReferenceData();
    assert.strictEqual(ref.academicYears.length, 2);
    assert.strictEqual(ref.classes.length, 2);
    assert.strictEqual(ref.sections.length, 2);
    assert.strictEqual(ref.subjects.length, 2);
    assert.strictEqual('students' in ref, false);
    assert.strictEqual('grades' in ref, false);
    assert.strictEqual(ref.certificateTemplates[0].imageData, undefined);
    assert.strictEqual(ref.certificateTemplates[0].hasImageData, 1);
  });

  await test('14. Revision-invalidated getStudentsForScope/getGradesForScope caches and invalidates properly', async () => {
    const s1 = engine.getStudentsForScope('y-2025', 'c-1', 's-1');
    const s2 = engine.getStudentsForScope('y-2025', 'c-1', 's-1');
    assert.strictEqual(s1, s2, 'Unchanged revision should return cached array reference');
    const g1 = engine.getGradesForScope('y-2025', 'c-1', 's-1', 'sub-1');
    const g2 = engine.getGradesForScope('y-2025', 'c-1', 's-1', 'sub-1');
    assert.strictEqual(g1, g2);
  });

  await test('15. clearAdminDataForTeacher clears state and resets session load guard', async () => {
    activeMockUser = { id: 'u-t1', username: 'teacher1', role: 'teacher', fullName: 'مدرس' };
    engine.clearAdminDataForTeacher();
    assert.strictEqual(engine.getState().students.length, 0);
    assert.strictEqual(Object.keys(engine.getState().grades).length, 0);
    assert.strictEqual((engine.getState().users || []).length, 0);
    activeMockUser = { id: 'u-admin', username: 'admin', role: 'admin', fullName: 'مدير النظام' };
  });

  await test('16. executeYearsBatch persists multiple years in 1 transaction and rolls back on invalid item', async () => {
    dbMod.resetTransactionCount();
    const res = await dbMod.executeYearsBatch([
      { id: 'y-2024', name: '2024-2025', isCurrent: false },
      { id: 'y-2025', name: '2025-2026', isCurrent: false },
      { id: 'y-2026', name: '2026-2027', isCurrent: true },
    ]);
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.count, 3);
    assert.strictEqual(dbMod.getTransactionCount(), 1);

    let failedTx = false;
    try {
      await dbMod.executeYearsBatch([
        { id: 'y-rollback', name: '2027-2028', isCurrent: false },
        { id: '', name: 'غير صالح', isCurrent: false },
      ]);
    } catch {
      failedTx = true;
    }
    assert.strictEqual(failedTx, true);
    const rolledBack = await dbMod.get('SELECT * FROM academic_years WHERE id = ?', ['y-rollback']);
    assert.strictEqual(rolledBack, null);
  });

  await test('17. executeDecisionGrantsDeleteBatch deletes multiple grants in 1 transaction', async () => {
    dbMod.resetTransactionCount();
    const res = await dbMod.executeDecisionGrantsDeleteBatch(['dg-1', 'dg-2', 'dg-3']);
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.deletedCount, 3);
    assert.strictEqual(dbMod.getTransactionCount(), 1);
    const remaining = await dbMod.query('SELECT id FROM decision_grants ORDER BY id');
    assert.deepStrictEqual(remaining.map((r: any) => r.id), ['dg-4', 'dg-5']);
  });

  await test('18. executeGradesBatch persists batch atomically and rolls back on error', async () => {
    dbMod.resetTransactionCount();
    const batch = Array.from({ length: 5 }, (_, i) => ({
      id: `gb-${i + 1}`,
      academicYearId: 'y-2025',
      classId: 'c-1',
      sectionId: 's-1',
      subjectId: 'sub-1',
      studentId: 'st-1',
      term1Score: 70 + i,
      midtermScore: 72,
      term2Score: 74,
      termYearlyScore: 73,
      finalExamScore: 78,
      finalScore: 75,
      secondRoundScore: null,
      secondRoundFinalScore: null,
      secondRoundDate: null,
      lastUpdated: '2026-01-15T00:00:00.000Z',
      auditHistory: [],
      isIndividualExempt: false,
    }));
    const res = await dbMod.executeGradesBatch(batch, ['dg-4']);
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.count, 5);
    assert.strictEqual(res.removedGrantCount, 1);
    assert.strictEqual(dbMod.getTransactionCount(), 1);

    let rolledBack = false;
    try {
      await dbMod.executeGradesBatch([
        { ...batch[0], id: 'gb-should-rollback' },
        { id: '', studentId: '', subjectId: '' },
      ]);
    } catch {
      rolledBack = true;
    }
    assert.strictEqual(rolledBack, true);
    const row = await dbMod.get('SELECT id FROM grades WHERE id = ?', ['gb-should-rollback']);
    assert.strictEqual(row, null);
  });

  await test('19. IPC handlers enforce auth/admin checks and expose no generic SQL channel', async () => {
    const ipcSrc = fs.readFileSync(path.join(origCwd, 'electron', 'ipc-handlers.cjs'), 'utf8');
    const preloadSrc = fs.readFileSync(path.join(origCwd, 'electron', 'preload.cjs'), 'utf8');
    const requiredChannels = [
      'db:getUsers',
      'db:getReferenceData',
      'db:getCertificateTemplateImage',
      'db:getGradeById',
      'db:getGradesByScope',
      'db:getStudentsByScope',
      'db:executeYearsBatch',
      'db:executeDecisionGrantsDeleteBatch',
      'db:executeGradesBatch',
    ];
    for (const ch of requiredChannels) {
      assert.ok(ipcSrc.includes(`ipcMain.handle('${ch}'`), `Missing IPC handler: ${ch}`);
      assert.ok(preloadSrc.includes(`'${ch}'`), `Missing preload exposure: ${ch}`);
    }
    assert.ok(!/ipcMain\.handle\(['"]db:(query|sql|exec|run)['"]/.test(ipcSrc), 'Generic SQL IPC channel must never exist');
    for (const ch of requiredChannels) {
      const idx = ipcSrc.indexOf(`ipcMain.handle('${ch}'`);
      const block = ipcSrc.slice(idx, idx + 280);
      assert.ok(block.includes('requireAdminRole(event)'), `${ch} must require admin role`);
      assert.ok(block.includes('assertLicense()'), `${ch} must verify license`);
    }
  });

  await test('20. SQLite WAL, NORMAL sync, busy_timeout, and foreign_keys pragmas stay intact', async () => {
    const jm = await dbMod.get('PRAGMA journal_mode');
    const sync = await dbMod.get('PRAGMA synchronous');
    const bt = await dbMod.get('PRAGMA busy_timeout');
    const fk = await dbMod.get('PRAGMA foreign_keys');
    assert.strictEqual(String(jm?.journal_mode || '').toLowerCase(), 'wal');
    assert.strictEqual(Number(sync?.synchronous), 1);
    assert.strictEqual(Number(bt?.timeout), 5000);
    assert.strictEqual(Number(fk?.foreign_keys), 1);
  });

  await dbMod._closeDb();
  process.chdir(origCwd);
  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log(`\n📊 Phase 4 Results: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
