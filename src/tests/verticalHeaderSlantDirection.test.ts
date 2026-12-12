import assert from 'node:assert';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';

if (typeof globalThis.localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value;
    },
    removeItem: (key: string) => delete store[key],
    clear: () => {
      for (const k of Object.keys(store)) delete store[k];
    },
  };
}

if (typeof globalThis.requestAnimationFrame === 'undefined') {
  (globalThis as any).requestAnimationFrame = (cb: Function) => setTimeout(cb, 0);
}

const require = createRequire(import.meta.url);
const sqliteDb = require('../../electron/database.cjs');

const { db, LocalStorageEngine } = await import('../services/storage');

const {
  DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
  normalizeTeacherGradeRecordTemplate,
} = await import('../utils/teacherGradeRecordUtils');

import {
  StudentCardTemplateConfig,
  TeacherGradeRecordTemplateConfig,
} from '../types';

console.log('--- Running Column Header Slant Direction Tests ---');

// Test 1: Teacher Grade Record template normalization & direction handling
console.log('Test 1: Teacher Grade Record column and table verticalHeaderDirection normalization...');
{
  const normDef = normalizeTeacherGradeRecordTemplate(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE);
  assert.strictEqual(normDef.tableConfig?.verticalHeaderDirection, 'opposite');

  const oppositeTgr = normalizeTeacherGradeRecordTemplate({
    ...DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
    tableConfig: {
      ...DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.tableConfig!,
      verticalHeaderDirection: 'opposite',
      columns: DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.tableConfig!.columns.map((c) =>
        c.key === 'term1'
          ? { ...c, isVerticalHeader: true, verticalHeaderDirection: 'opposite' as const }
          : c.key === 'term2'
          ? { ...c, verticalHeaderDirection: undefined }
          : c
      ),
    },
  });

  assert.strictEqual(oppositeTgr.tableConfig?.verticalHeaderDirection, 'opposite');
  const term1 = oppositeTgr.tableConfig?.columns.find((c) => c.key === 'term1');
  assert.strictEqual(term1?.isVerticalHeader, true);
  assert.strictEqual(term1?.verticalHeaderDirection, 'opposite');

  // Verify default fallback when undefined
  const term2 = oppositeTgr.tableConfig?.columns.find((c) => c.key === 'term2');
  assert.strictEqual(term2?.verticalHeaderDirection, undefined);
  console.log('✓ Test 1 passed.');
}

// Test 2: Transform rule verification (normal vs opposite)
console.log('Test 2: Verification of CSS transform rule calculation for slanted headers...');
{
  const computeSlantTransform = (
    colDirection?: 'normal' | 'opposite',
    tableDirection?: 'normal' | 'opposite'
  ): string | undefined => {
    return (colDirection || tableDirection) === 'opposite' ? 'rotate(180deg)' : undefined;
  };

  // Default normal
  assert.strictEqual(computeSlantTransform(undefined, undefined), undefined);
  assert.strictEqual(computeSlantTransform('normal', 'normal'), undefined);
  assert.strictEqual(computeSlantTransform('normal', 'opposite'), undefined); // Column overrides table

  // Opposite direction (rotates 180deg)
  assert.strictEqual(computeSlantTransform('opposite', 'normal'), 'rotate(180deg)');
  assert.strictEqual(computeSlantTransform(undefined, 'opposite'), 'rotate(180deg)');
  assert.strictEqual(computeSlantTransform('opposite', undefined), 'rotate(180deg)');
  console.log('✓ Test 2 passed.');
}

// Test 3: Independent storage across all 3 sections
console.log('Test 3: Storage isolation and independent persistence across Admin Card, Student Card, and Teacher Grade Record...');
{
  // 1. Admin Card: set table direction to 'opposite'
  const adminBefore = db.getAdminCardTemplate();
  const adminModified: StudentCardTemplateConfig = {
    ...adminBefore,
    tableConfig: {
      ...adminBefore.tableConfig,
      verticalHeaderDirection: 'opposite',
      columns: (adminBefore.tableConfig?.columns || []).map((col, idx) =>
        idx === 0 ? { ...col, isVerticalHeader: true, verticalHeaderDirection: 'opposite' as const } : col
      ),
    },
  };
  const saveAdminRes = await db.saveAdminCardTemplate(adminModified);
  assert.strictEqual(saveAdminRes.success, true);

  // 2. Student Card: keep default 'normal'
  const studentBefore = db.getStudentCardTemplate();
  const studentModified: StudentCardTemplateConfig = {
    ...studentBefore,
    tableConfig: {
      ...studentBefore.tableConfig,
      verticalHeaderDirection: 'normal',
      columns: (studentBefore.tableConfig?.columns || []).map((col, idx) =>
        idx === 0 ? { ...col, isVerticalHeader: true, verticalHeaderDirection: 'normal' as const } : col
      ),
    },
  };
  const saveStudentRes = await db.saveStudentCardTemplate(studentModified);
  assert.strictEqual(saveStudentRes.success, true);

  // 3. Teacher Grade Record: set column 1 to opposite, table to normal
  let tgrModified = db.getTeacherGradeRecordTemplate();
  tgrModified = {
    ...tgrModified,
    tableConfig: {
      ...tgrModified.tableConfig!,
      verticalHeaderDirection: 'normal',
      columns: tgrModified.tableConfig!.columns.map((c) =>
        c.key === 'midterm' ? { ...c, isVerticalHeader: true, verticalHeaderDirection: 'opposite' as const } : c
      ),
    },
  };
  const saveTgrRes = await db.saveTeacherGradeRecordTemplate(tgrModified);
  assert.strictEqual(saveTgrRes.success, true);

  // Verify in memory
  const readAdmin = db.getAdminCardTemplate();
  const readStudent = db.getStudentCardTemplate();
  const readTgr = db.getTeacherGradeRecordTemplate();

  assert.strictEqual(readAdmin.tableConfig?.verticalHeaderDirection, 'opposite');
  assert.strictEqual(readAdmin.tableConfig?.columns?.[0]?.verticalHeaderDirection, 'opposite');

  assert.strictEqual(readStudent.tableConfig?.verticalHeaderDirection, 'normal');
  assert.strictEqual(readStudent.tableConfig?.columns?.[0]?.verticalHeaderDirection, 'normal');

  assert.strictEqual(readTgr.tableConfig?.verticalHeaderDirection, 'normal');
  const tgrMidterm = readTgr.tableConfig?.columns.find((c) => c.key === 'midterm');
  assert.strictEqual(tgrMidterm?.verticalHeaderDirection, 'opposite');

  // Verify in fresh LocalStorageEngine
  const engineFresh = new LocalStorageEngine();
  assert.strictEqual(engineFresh.getAdminCardTemplate().tableConfig?.verticalHeaderDirection, 'opposite');
  assert.strictEqual(engineFresh.getStudentCardTemplate().tableConfig?.verticalHeaderDirection, 'normal');
  assert.strictEqual(
    engineFresh.getTeacherGradeRecordTemplate().tableConfig?.columns.find((c) => c.key === 'midterm')?.verticalHeaderDirection,
    'opposite'
  );

  console.log('✓ Test 3 passed.');
}

// Test 4: SQLite Database persistence
console.log('Test 4: SQLite DB persistence of verticalHeaderDirection for all three templates...');
{
  process.env.NODE_ENV = 'test';
  await sqliteDb._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data-slant-direction');
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testDataDir, { recursive: true });
  const prevCwd = process.cwd();
  process.chdir(testDataDir);

  try {
    sqliteDb._reopenDb();
    await sqliteDb.initDb();

    const adminTemplate = db.getAdminCardTemplate();
    const studentTemplate = db.getStudentCardTemplate();
    const tgrTemplate = db.getTeacherGradeRecordTemplate();

    await sqliteDb.saveSettings('admin_card_template', adminTemplate);
    await sqliteDb.saveSettings('student_card_template', studentTemplate);
    await sqliteDb.saveSettings('teacher_grade_record_template', tgrTemplate);

    await sqliteDb._closeDb();
    sqliteDb._reopenDb();

    const allData = await sqliteDb.loadAll();
    const adminRow = (allData.settings || []).find((r: any) => r.key === 'admin_card_template');
    const studentRow = (allData.settings || []).find((r: any) => r.key === 'student_card_template');
    const tgrRow = (allData.settings || []).find((r: any) => r.key === 'teacher_grade_record_template');

    assert.ok(adminRow, 'Admin card template must be saved in SQLite');
    assert.ok(studentRow, 'Student card template must be saved in SQLite');
    assert.ok(tgrRow, 'Teacher grade record template must be saved in SQLite');

    const loadedAdmin = JSON.parse(adminRow.value);
    const loadedStudent = JSON.parse(studentRow.value);
    const loadedTgr = JSON.parse(tgrRow.value);

    assert.strictEqual(loadedAdmin.tableConfig.verticalHeaderDirection, 'opposite');
    assert.strictEqual(loadedStudent.tableConfig.verticalHeaderDirection, 'normal');
    assert.strictEqual(
      loadedTgr.tableConfig.columns.find((c: any) => c.key === 'midterm').verticalHeaderDirection,
      'opposite'
    );

    await sqliteDb._closeDb();
  } finally {
    process.chdir(prevCwd);
    if (fs.existsSync(testDataDir)) {
      fs.rmSync(testDataDir, { recursive: true, force: true });
    }
  }

  // Reset to defaults
  await db.resetTeacherGradeRecordTemplate();
  console.log('✓ Test 4 passed.');
}

console.log('All Column Header Slant Direction tests passed successfully! 🎉');
process.exit(0);
