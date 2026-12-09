/**
 * Regression Tests: Creating Custom School Classes Directly from Admin Grade Card & Individual Student Card
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

// Polyfill browser globals before importing storage/auth
const localStore = new Map<string, string>();
const sessionStore = new Map<string, string>();

const createStorage = (store: Map<string, string>) => ({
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
  key: (i: number) => Array.from(store.keys())[i] ?? null,
  get length() {
    return store.size;
  },
});

if (typeof (global as any).window === 'undefined') {
  (global as any).window = global;
}
(global as any).localStorage = createStorage(localStore);
(global as any).sessionStorage = createStorage(sessionStore);
if (typeof (global as any).requestAnimationFrame === 'undefined') {
  (global as any).requestAnimationFrame = (cb: () => void) => {
    cb();
    return 1;
  };
}

async function runCustomClassFromCardsTests() {
  console.log('--------------------------------------------------');
  console.log('🏫 Running Custom Class Creation from Cards Tests...');
  console.log('--------------------------------------------------');

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      console.log(`  ✅ PASSED: ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  ❌ FAILED: ${name}`);
      console.error(`     Error: ${err?.stack || err?.message || err}`);
      failed++;
    }
  }

  const { db } = await import('../services/storage');
  const { authService } = await import('../services/auth');
  const {
    autoDetectStage,
    createClassWithSections,
    parseSectionsToCreate,
  } = await import('../utils/classCreation');
  const { filterClassesByAcademicYear } = await import('../utils/academicYearUtils');

  // Authenticate mock admin session for write permissions
  authService.saveSession({
    user: {
      id: 'usr-admin-custom-class-test',
      username: 'admin',
      role: 'admin',
    },
    token: 'test-token',
    loginTime: new Date().toISOString(),
  });
  assert.strictEqual(authService.getCurrentSession()?.user.role, 'admin');

  // Ensure two distinct academic years exist in DB
  const stateBefore = db.getState();
  const year1 =
    stateBefore.academicYears[0] ||
    db.addAcademicYear({ name: '2025-2026', isCurrent: true })?.year;
  assert.ok(year1?.id, 'Primary academic year must exist');

  const existingSecondYear = stateBefore.academicYears.find((y) => y.id !== year1.id);
  const year2 =
    existingSecondYear ||
    db.addAcademicYear({
      name: '2026-2027',
      isCurrent: false,
    })?.year;
  assert.ok(year2?.id && year2.id !== year1.id, 'Secondary academic year must exist');

  // Seed baseline existing class, section, student, and grade to verify non-destructive behavior
  const baselineClass = db.addClass({
    name: 'الأول المتوسط الأساسي - مرجع',
    stage: 'متوسطة',
    classType: 'non_final',
    order: 1,
    academicYearId: year1.id,
  });
  assert.ok(baselineClass?.id, 'Baseline class should be created');

  const baselineSection = db.addSection({
    classId: baselineClass.id,
    name: 'أ',
  });
  assert.ok(baselineSection?.id, 'Baseline section should be created');

  const baselineStudent = db.addStudent({
    name: 'طالب مرجعي محفوظ',
    seatNumber: 9001,
    academicYearId: year1.id,
    classId: baselineClass.id,
    sectionId: baselineSection.id,
  });
  assert.ok(baselineStudent && 'id' in baselineStudent && baselineStudent.id, 'Baseline student should be created');

  const baselineClassesSnapshot = JSON.stringify(db.getState().classes);
  const baselineStudentsSnapshot = JSON.stringify(db.getState().students);
  const baselineGradesSnapshot = JSON.stringify(db.getState().grades);

  await test('1. Auto-detect stage and custom section parsing work accurately', () => {
    assert.strictEqual(autoDetectStage('الثاني المتوسط التجريبي'), 'متوسطة');
    assert.strictEqual(autoDetectStage('الخامس الابتدائي الدمج'), 'ابتدائي');
    assert.strictEqual(autoDetectStage('السادس المهني - فرع الحاسوب'), 'إعدادي');
    assert.strictEqual(autoDetectStage('صف تجريبي خاص'), '');

    const parsedSections = parseSectionsToCreate(
      { أ: true, ج: true, ب: false },
      'متميزين، مسائي; أ, 1'
    );
    assert.deepStrictEqual(parsedSections, ['أ', 'ج', 'متميزين', 'مسائي', '1']);
  });

  let adminCardCreatedClassId = '';

  await test('2. Creating a custom class from Admin Grade Card links to selected year and keeps students empty', () => {
    const yearClassesBefore = filterClassesByAcademicYear(
      db.getState().classes,
      year1.id,
      year1.id
    );
    const totalStudentsBefore = db.getState().students.length;

    const result = createClassWithSections({
      name: 'الصف السابع التجريبي - دمج',
      stage: 'متوسطة',
      classType: 'non_final',
      presetSections: { أ: true, هـ: true },
      manualSectionsInput: '',
      academicYearId: year1.id,
      existingClassesCountForYear: yearClassesBefore.length,
    });

    assert.strictEqual(result.success, true);
    if (!result.success) return;

    adminCardCreatedClassId = result.schoolClass.id;
    assert.strictEqual(result.schoolClass.name, 'الصف السابع التجريبي - دمج');
    assert.strictEqual(result.schoolClass.stage, 'متوسطة');
    assert.strictEqual(result.schoolClass.classType, 'non_final');
    assert.strictEqual(result.schoolClass.academicYearId, year1.id);
    assert.deepStrictEqual(
      result.sections.map((s) => s.name),
      ['أ', 'هـ']
    );

    // Dropdown classes for year1 immediately contain the new custom class
    const year1ClassesAfter = filterClassesByAcademicYear(
      db.getState().classes,
      year1.id,
      year1.id
    );
    assert.ok(year1ClassesAfter.some((c) => c.id === adminCardCreatedClassId));

    // Other academic year must NOT leak this class
    const year2ClassesAfter = filterClassesByAcademicYear(
      db.getState().classes,
      year2.id,
      year1.id
    );
    assert.ok(!year2ClassesAfter.some((c) => c.id === adminCardCreatedClassId));

    // Must NOT create any dummy students
    assert.strictEqual(db.getState().students.length, totalStudentsBefore);
    const studentsInNewClass = db
      .getState()
      .students.filter((s) => s.classId === adminCardCreatedClassId);
    assert.strictEqual(studentsInNewClass.length, 0);
  });

  await test('3. Creating a custom class from Individual Student Card supports custom sections and final classType', () => {
    const yearClassesBefore = filterClassesByAcademicYear(
      db.getState().classes,
      year1.id,
      year1.id
    );

    const result = createClassWithSections({
      name: 'السادس المهني - فرع الحاسوب',
      stage: 'إعدادي',
      classType: 'final',
      presetSections: { ب: true },
      manualSectionsInput: 'شعبة الموهوبين، صباحي; ب',
      academicYearId: year1.id,
      existingClassesCountForYear: yearClassesBefore.length,
    });

    assert.strictEqual(result.success, true);
    if (!result.success) return;

    assert.strictEqual(result.schoolClass.classType, 'final');
    assert.strictEqual(result.schoolClass.academicYearId, year1.id);
    assert.deepStrictEqual(
      result.sections.map((s) => s.name),
      ['ب', 'شعبة الموهوبين', 'صباحي']
    );

    // Selecting first section automatically resolves cleanly with 0 students
    const sectionsForClass = db
      .getState()
      .sections.filter((s) => s.classId === result.schoolClass.id);
    assert.strictEqual(sectionsForClass.length, 3);
    assert.strictEqual(sectionsForClass[0].id, result.sections[0].id);

    const studentsInFirstSection = db
      .getState()
      .students.filter(
        (s) =>
          s.classId === result.schoolClass.id &&
          s.sectionId === sectionsForClass[0].id &&
          s.academicYearId === year1.id
      );
    assert.strictEqual(studentsInFirstSection.length, 0);
  });

  await test('4. Creating a custom class with zero sections works cleanly and clears section/student state', () => {
    const yearClassesBefore = filterClassesByAcademicYear(
      db.getState().classes,
      year1.id,
      year1.id
    );

    const result = createClassWithSections({
      name: 'صف تحضيري بدون شعب',
      stage: 'ابتدائي',
      classType: 'non_final',
      presetSections: {},
      manualSectionsInput: '   ',
      academicYearId: year1.id,
      existingClassesCountForYear: yearClassesBefore.length,
    });

    assert.strictEqual(result.success, true);
    if (!result.success) return;

    assert.strictEqual(result.sections.length, 0);
    const dbSections = db
      .getState()
      .sections.filter((s) => s.classId === result.schoolClass.id);
    assert.strictEqual(dbSections.length, 0);
  });

  await test('5. Validation rejects missing class name or missing classType without mutating DB', () => {
    const classCountBefore = db.getState().classes.length;

    const missingName = createClassWithSections({
      name: '   ',
      stage: 'إعدادي',
      classType: 'non_final',
      presetSections: {},
      manualSectionsInput: '',
      academicYearId: year1.id,
      existingClassesCountForYear: 1,
    });
    assert.strictEqual(missingName.success, false);

    const missingType = createClassWithSections({
      name: 'صف ناقص النوع',
      stage: 'إعدادي',
      classType: '',
      presetSections: {},
      manualSectionsInput: '',
      academicYearId: year1.id,
      existingClassesCountForYear: 1,
    });
    assert.strictEqual(missingType.success, false);
    if (!missingType.success) {
      assert.ok(missingType.error.includes('نوع الصف'));
    }

    assert.strictEqual(db.getState().classes.length, classCountBefore);
  });

  await test('6. Duplicate class name in the SAME academic year is blocked, while allowed in ANOTHER academic year', () => {
    const classCountBefore = db.getState().classes.length;

    const duplicateSameYear = createClassWithSections({
      name: '  الصف السابع التجريبي - دمج  ',
      stage: 'متوسطة',
      classType: 'non_final',
      presetSections: { أ: true },
      manualSectionsInput: '',
      academicYearId: year1.id,
      existingClassesCountForYear: 3,
    });

    assert.strictEqual(duplicateSameYear.success, false);
    if (!duplicateSameYear.success) {
      assert.ok(duplicateSameYear.error.includes('مسجل مسبقاً'));
    }
    assert.strictEqual(db.getState().classes.length, classCountBefore);

    // Same name in year2 MUST succeed
    const sameNameOtherYear = createClassWithSections({
      name: 'الصف السابع التجريبي - دمج',
      stage: 'متوسطة',
      classType: 'non_final',
      presetSections: { أ: true },
      manualSectionsInput: '',
      academicYearId: year2.id,
      existingClassesCountForYear: 0,
    });

    assert.strictEqual(sameNameOtherYear.success, true);
    if (sameNameOtherYear.success) {
      assert.strictEqual(sameNameOtherYear.schoolClass.academicYearId, year2.id);
    }
  });

  await test('7. Existing baseline classes, students, and grades remain completely untouched', () => {
    const originalClasses = JSON.parse(baselineClassesSnapshot);
    const currentClasses = db.getState().classes;

    for (const orig of originalClasses) {
      const found = currentClasses.find((c) => c.id === orig.id);
      assert.deepStrictEqual(found, orig, `Existing class ${orig.id} must remain intact`);
    }

    assert.strictEqual(
      JSON.stringify(db.getState().students),
      baselineStudentsSnapshot,
      'Existing students array must remain completely unmodified'
    );
    assert.strictEqual(
      JSON.stringify(db.getState().grades),
      baselineGradesSnapshot,
      'Existing grades map must remain completely unmodified'
    );
  });

  await test('8. Shared AddClassModal & button are wired in ClassesManagement, AdminGradeCardView, and ReportsView (student_card)', () => {
    const root = process.cwd();
    const classesMgmt = fs.readFileSync(
      path.join(root, 'src/components/Management/ClassesManagement.tsx'),
      'utf8'
    );
    const adminCardView = fs.readFileSync(
      path.join(root, 'src/components/AdminCard/AdminGradeCardView.tsx'),
      'utf8'
    );
    const reportsView = fs.readFileSync(
      path.join(root, 'src/components/Reports/ReportsView.tsx'),
      'utf8'
    );
    const addClassModal = fs.readFileSync(
      path.join(root, 'src/components/Management/AddClassModal.tsx'),
      'utf8'
    );

    assert.ok(classesMgmt.includes('<AddClassModal'), 'ClassesManagement must render shared AddClassModal');
    assert.ok(adminCardView.includes('<AddClassModal'), 'AdminGradeCardView must render shared AddClassModal');
    assert.ok(reportsView.includes('<AddClassModal'), 'ReportsView must render shared AddClassModal');

    assert.ok(adminCardView.includes('إضافة صف جديد'), 'AdminGradeCardView must display "إضافة صف جديد" button');
    assert.ok(reportsView.includes('إضافة صف جديد'), 'ReportsView must display "إضافة صف جديد" button');
    assert.ok(
      reportsView.includes("activeReport === 'student_card'"),
      'ReportsView must scope the Add Class button to student_card'
    );
    assert.ok(addClassModal.includes('dir="rtl"'), 'AddClassModal form must preserve RTL direction');
  });

  console.log('--------------------------------------------------');
  console.log(`📊 Custom Class Creation Results: ${passed} Passed, ${failed} Failed`);
  console.log('--------------------------------------------------');

  if (failed > 0) {
    process.exit(1);
  }
}

runCustomClassFromCardsTests().catch((err) => {
  console.error('Fatal custom class test error:', err);
  process.exit(1);
});
