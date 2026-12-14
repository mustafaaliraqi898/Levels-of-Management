import assert from 'node:assert/strict';

const localStore = new Map<string, string>();
const sessionStore = new Map<string, string>();
const scheduledFrames: Array<() => void> = [];

(globalThis as any).localStorage = {
  getItem: (key: string) => localStore.get(key) ?? null,
  setItem: (key: string, value: string) => localStore.set(key, String(value)),
  removeItem: (key: string) => localStore.delete(key),
  clear: () => localStore.clear(),
};
(globalThis as any).sessionStorage = {
  getItem: (key: string) => sessionStore.get(key) ?? null,
  setItem: (key: string, value: string) => sessionStore.set(key, String(value)),
  removeItem: (key: string) => sessionStore.delete(key),
  clear: () => sessionStore.clear(),
};
(globalThis as any).requestAnimationFrame = (callback: () => void) => {
  scheduledFrames.push(callback);
  return scheduledFrames.length;
};

const { LocalStorageEngine } = await import('../services/storage.js');

async function run() {
  const engine = new LocalStorageEngine();
  await (engine as any).initPromise;

  // Ignore the initialization notification; this test covers subsequent changes.
  while (scheduledFrames.length) scheduledFrames.shift()!();

  let notifications = 0;
  const unsubscribe = engine.subscribe(() => {
    notifications += 1;
  });

  const notify = (engine as any).notifyListenersOnly.bind(engine);
  notify();
  notify();
  notify();

  assert.equal(scheduledFrames.length, 1, 'a synchronous burst should schedule one animation frame');
  scheduledFrames.shift()!();
  assert.equal(notifications, 1, 'listeners should be notified once for the coalesced frame');

  notify();
  assert.equal(scheduledFrames.length, 1, 'a later burst should schedule a fresh frame');
  scheduledFrames.shift()!();
  assert.equal(notifications, 2, 'listeners should be notified again on the next frame');

  // A successful save must reach storage before React subscribers are notified.
  const savedStudent = { id: 'phase3-save-test', name: 'طالب اختبار الحفظ' };
  (engine as any).state.students.push(savedStudent);
  await (engine as any).notify({ type: 'full_sync' });

  const persisted = JSON.parse(localStore.get('school_grades_offline_db_v3') || '{}');
  assert.ok(
    persisted.students?.some((student: any) => student.id === savedStudent.id),
    'the saved state should be persisted before the notification is dispatched'
  );
  assert.equal(notifications, 2, 'subscribers should not run before the scheduled frame');
  assert.equal(scheduledFrames.length, 1, 'a successful save should schedule one subscriber notification');
  scheduledFrames.shift()!();
  assert.equal(notifications, 3, 'subscribers should see the successfully persisted state');

  // A failed save must roll back the optimistic in-memory change and expose the error.
  const failedStudent = { id: 'phase3-rollback-test', name: 'طالب اختبار التراجع' };
  (engine as any).state.students.push(failedStudent);
  const originalSetItem = (globalThis as any).localStorage.setItem;
  (globalThis as any).localStorage.setItem = () => {
    throw new Error('simulated persistence failure');
  };

  await assert.rejects(
    (engine as any).notify(
      { type: 'full_sync' },
      () => {
        (engine as any).state.students = (engine as any).state.students.filter(
          (student: any) => student.id !== failedStudent.id
        );
      }
    ),
    /simulated persistence failure/
  );

  (globalThis as any).localStorage.setItem = originalSetItem;
  assert.equal(
    (engine as any).state.students.some((student: any) => student.id === failedStudent.id),
    false,
    'a failed save should restore the previous in-memory state'
  );
  assert.equal(
    engine.getLastPersistenceError(),
    'simulated persistence failure',
    'the persistence failure should remain available to the caller'
  );
  assert.equal(scheduledFrames.length, 1, 'rollback should schedule a state notification');
  scheduledFrames.shift()!();
  assert.equal(notifications, 4, 'subscribers should be notified after rollback');

  // Concurrent edits to the same student's grades must not race rollback against a newer save.
  const raceStudentId = 'phase3-grade-race-student';
  const raceSubjectId = 'phase3-grade-race-subject';
  const raceClassId = 'phase3-grade-race-class';
  const raceYearId = 'phase3-grade-race-year';
  (engine as any).state.students.push({
    id: raceStudentId, name: 'طالب اختبار التزامن', academicYearId: raceYearId,
    classId: raceClassId, sectionId: '', seatNumber: 1,
  });
  (engine as any).state.classes.push({
    id: raceClassId, name: 'صف اختبار', stage: 'إعدادي', classType: 'non_final', order: 1,
    academicYearId: raceYearId,
  });
  (engine as any).state.subjects.push({
    id: raceSubjectId, classId: raceClassId, name: 'مادة اختبار', maxScore: 100, passScore: 50, order: 1,
  });

  const originalPersistToDisk = (engine as any).persistToDisk.bind(engine);
  let failFirstGradeWrite = true;
  (engine as any).persistToDisk = async (state: any, operation: any) => {
    if (operation.type === 'grade' && operation.data.studentId === raceStudentId && failFirstGradeWrite) {
      failFirstGradeWrite = false;
      await new Promise((resolve) => setTimeout(resolve, 20));
      throw new Error('simulated first grade write failure');
    }
    return originalPersistToDisk(state, operation);
  };

  const firstGradeSave = engine.saveGradeField(
    raceYearId, raceClassId, '', raceSubjectId, raceStudentId, 'term1Score', 'درجة الفصل الأول', 10
  );
  const secondGradeSave = engine.saveGradeField(
    raceYearId, raceClassId, '', raceSubjectId, raceStudentId, 'term1Score', 'درجة الفصل الأول', 20
  );
  const [firstGradeResult, secondGradeResult] = await Promise.all([firstGradeSave, secondGradeSave]);
  (engine as any).persistToDisk = originalPersistToDisk;

  const raceGradeKey = `${raceYearId}_${raceClassId}__${raceSubjectId}_${raceStudentId}`;
  assert.equal(firstGradeResult.success, false, 'the deliberately failed first grade save should report failure');
  assert.equal(secondGradeResult.success, true, 'the later grade save should proceed after the failed save');
  assert.equal(
    (engine as any).state.grades[raceGradeKey]?.term1Score,
    20,
    'rollback from an earlier failed save must not erase the newer successful in-memory grade'
  );
  const persistedAfterRace = JSON.parse(localStore.get('school_grades_offline_db_v3') || '{}');
  assert.equal(
    persistedAfterRace.grades?.[raceGradeKey]?.term1Score,
    20,
    'the newer grade must remain persisted after the earlier save fails'
  );

  unsubscribe();
  console.log('PASS: notification batching, save-before-notify ordering, and persistence rollback.');
}

await run();
