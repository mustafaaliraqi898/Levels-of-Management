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

const {
  toArabicDigits,
  toWesternDigits,
  formatNumeralString,
  formatDisplayNumber,
  formatDisplayScore,
  formatLocalizedCount,
  getActiveNumeralStyle,
  setActiveNumeralStyle,
} = await import('../utils/numberFormat');

const {
  calculateTermYearlyScore,
  calculateFinalScore,
  formatScore,
  validateScoreInput,
} = await import('../services/calculations');

const { db, LocalStorageEngine, buildGradeKey } = await import('../services/storage');

const {
  TEACHER_GRADE_RECORD_COLUMNS,
  DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
  buildTeacherGradeRecordEvaluationMap,
  buildTeacherGradeRecordRow,
  isLockedTeacherGradeRecordColumn,
  normalizeTeacherGradeRecordTemplate,
  setTeacherGradeRecordColumnVisibility,
  showAllTeacherGradeRecordColumns,
  resolveTeacherGradeRecordVisibleColumns,
  resolveTeacherGradeRecordTableMetrics,
  paginateTeacherGradeRecordRows,
  detectTeacherGradeRecordOverflow,
} = await import('../utils/teacherGradeRecordUtils');

import {
  AcademicYearDecisionSettings,
  GradeRecord,
  SchoolClass,
  Student,
  Subject,
} from '../types';

console.log('--- Running Numeral Display & Teacher Grade Record Tests ---');

// Test 1: Numeral conversion utilities
console.log('Test 1: Numeral display formatting helpers...');
{
  assert.strictEqual(toArabicDigits('2026-2027 / 95.5'), '٢٠٢٦-٢٠٢٧ / ٩٥.٥');
  assert.strictEqual(toWesternDigits('٢٠٢٦-٢٠٢٧ / ٩٥.٥'), '2026-2027 / 95.5');
  assert.strictEqual(formatNumeralString('123', 'western'), '123');
  assert.strictEqual(formatNumeralString('123', 'arabic'), '١٢٣');
  assert.strictEqual(formatDisplayNumber(87, 'western'), '87');
  assert.strictEqual(formatDisplayNumber(87, 'arabic'), '٨٧');
  assert.strictEqual(formatDisplayScore(null, 'arabic'), '—');
  assert.strictEqual(formatLocalizedCount(1250, 'arabic'), '١,٢٥٠');
  assert.strictEqual(formatLocalizedCount(1250, 'western'), '1,250');
  console.log('✓ Test 1 passed.');
}

// Test 2: Presentation-only separation (calculations, rounding, validation unaffected)
console.log('Test 2: Calculations and input validation remain numeric regardless of numeralStyle...');
{
  setActiveNumeralStyle('arabic');
  assert.strictEqual(getActiveNumeralStyle(), 'arabic');

  // Calculations stay pure numbers
  const yearly = calculateTermYearlyScore(80, 81, 80, 'standard');
  assert.strictEqual(typeof yearly, 'number');
  assert.strictEqual(yearly, 80);

  const finalVal = calculateFinalScore(80, 81, 'standard', false);
  assert.strictEqual(typeof finalVal, 'number');
  assert.strictEqual(finalVal, 81);

  // formatScore reflects numeral style strictly for display
  assert.strictEqual(formatScore(81, 'arabic'), '٨١');
  assert.strictEqual(formatScore(81, 'western'), '81');

  // validateScoreInput parses both Western and Arabic-Indic digits into numeric values
  const resWestern = validateScoreInput('85', 100);
  const resArabic = validateScoreInput('٨٥', 100);
  assert.strictEqual(resWestern.isValid, true);
  assert.strictEqual(resWestern.value, 85);
  assert.strictEqual(resArabic.isValid, true);
  assert.strictEqual(resArabic.value, 85);

  setActiveNumeralStyle('western');
  console.log('✓ Test 2 passed.');
}

// Test 3: AppSettings.numeralStyle persistence in LocalStorageEngine and SQLite
console.log('Test 3: AppSettings.numeralStyle defaults to western and persists arabic across reload...');
{
  assert.strictEqual(db.getState().settings.numeralStyle, 'western');

  const saveRes = db.updateSettings({ numeralStyle: 'arabic' });
  assert.strictEqual(saveRes.success, true);
  assert.strictEqual(db.getState().settings.numeralStyle, 'arabic');
  assert.strictEqual(getActiveNumeralStyle(), 'arabic');

  const engine2 = new LocalStorageEngine();
  assert.strictEqual(engine2.getState().settings.numeralStyle, 'arabic');

  // SQLite persistence check
  process.env.NODE_ENV = 'test';
  await sqliteDb._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data-numeral-style');
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testDataDir, { recursive: true });
  const prevCwd = process.cwd();
  process.chdir(testDataDir);
  try {
    sqliteDb._reopenDb();
    await sqliteDb.initDb();
    await sqliteDb.saveSettings('app_settings', {
      ...db.getState().settings,
      numeralStyle: 'arabic',
    });
    await sqliteDb._closeDb();
    sqliteDb._reopenDb();
    const allData = await sqliteDb.loadAll();
    const row = (allData.settings || []).find((r: any) => r.key === 'app_settings');
    assert.ok(row, 'SQLite app_settings must persist numeralStyle');
    const parsed = JSON.parse(row.value);
    assert.strictEqual(parsed.numeralStyle, 'arabic');
    await sqliteDb._closeDb();
  } finally {
    process.chdir(prevCwd);
    if (fs.existsSync(testDataDir)) {
      fs.rmSync(testDataDir, { recursive: true, force: true });
    }
  }

  // Restore default western
  db.updateSettings({ numeralStyle: 'western' });
  console.log('✓ Test 3 passed.');
}

// Test 4: Teacher Grade Record 8-column header contract & row computation
console.log('Test 4: Teacher Grade Record 8-column structure and independent student row calculations...');
{
  assert.deepStrictEqual(
    TEACHER_GRADE_RECORD_COLUMNS.map((c: any) => c.label),
    [
      'ت',
      'اسم الطالب',
      'معدل الفصل الأول',
      'درجة نصف السنة',
      'معدل الفصل الثاني',
      'السعي السنوي',
      'درجة الامتحان النهائي',
      'الدرجة النهائية',
    ]
  );

  const mockClass: SchoolClass = {
    id: 'c-4sci',
    name: 'الرابع العلمي',
    stage: 'إعدادي',
    classType: 'non_final',
    order: 1,
    academicYearId: 'y2026',
  };
  const mockSubjects: Subject[] = [
    { id: 'sub-math', classId: 'c-4sci', name: 'الرياضيات', maxScore: 100, passScore: 50, order: 1 },
    { id: 'sub-ar', classId: 'c-4sci', name: 'اللغة العربية', maxScore: 100, passScore: 50, order: 2 },
  ];
  const mockStudents: Student[] = [
    {
      id: 'stu-1',
      name: 'علي حسين محمد',
      seatNumber: 1,
      academicYearId: 'y2026',
      classId: 'c-4sci',
      sectionId: 'sec-a',
    },
    {
      id: 'stu-2',
      name: 'حسن كريم علي',
      seatNumber: 2,
      academicYearId: 'y2026',
      classId: 'c-4sci',
      sectionId: 'sec-a',
    },
  ];
  const decisionSettings: AcademicYearDecisionSettings = {
    academicYearId: 'y2026',
    maxFailedSubjectsAllowed: 4,
    primaryAssistanceMarks: 10,
    secondRoundAdditionalAssistanceMarks: 0,
  };

  const k1 = buildGradeKey('y2026', 'c-4sci', 'sec-a', 'sub-math', 'stu-1');
  const k2 = buildGradeKey('y2026', 'c-4sci', 'sec-a', 'sub-math', 'stu-2');
  const grades: Record<string, GradeRecord> = {
    [k1]: {
      id: k1,
      academicYearId: 'y2026',
      classId: 'c-4sci',
      sectionId: 'sec-a',
      subjectId: 'sub-math',
      studentId: 'stu-1',
      term1Score: 80,
      midtermScore: 85,
      term2Score: 90,
      termYearlyScore: 85,
      finalExamScore: 95,
      finalScore: 90,
      secondRoundScore: null,
      secondRoundFinalScore: null,
      lastUpdated: new Date().toISOString(),
    },
    [k2]: {
      id: k2,
      academicYearId: 'y2026',
      classId: 'c-4sci',
      sectionId: 'sec-a',
      subjectId: 'sub-math',
      studentId: 'stu-2',
      term1Score: 60,
      midtermScore: 70,
      term2Score: 80,
      termYearlyScore: null,
      finalExamScore: 80,
      finalScore: null,
      secondRoundScore: null,
      secondRoundFinalScore: null,
      lastUpdated: new Date().toISOString(),
    },
  };

  const evalMap = buildTeacherGradeRecordEvaluationMap({
    students: mockStudents,
    academicYearId: 'y2026',
    classId: 'c-4sci',
    sectionId: 'sec-a',
    classSubjects: mockSubjects,
    grades,
    decisionSettings,
    roundingRule: 'standard',
    decisionGrants: {},
    isFinalClass: false,
    buildGradeKeyFn: buildGradeKey,
  });

  const rows = mockStudents.map((stu, idx) =>
    buildTeacherGradeRecordRow({
      student: stu,
      index: idx + 1,
      subjectId: 'sub-math',
      gradeRecord: grades[buildGradeKey('y2026', 'c-4sci', 'sec-a', 'sub-math', stu.id)],
      evaluation: evalMap[stu.id],
      roundingRule: 'standard',
      isFinalClass: false,
      schoolClass: mockClass,
    })
  );

  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[0].index, 1);
  assert.strictEqual(rows[0].student.name, 'علي حسين محمد');
  assert.strictEqual(rows[0].termYearlyScore, 85);
  assert.strictEqual(rows[0].finalScore, 90);

  assert.strictEqual(rows[1].index, 2);
  assert.strictEqual(rows[1].termYearlyScore, 70);
  assert.strictEqual(rows[1].finalScore, 75);
  console.log('✓ Test 4 passed.');
}

// Test 5: Locked columns cannot be hidden even with malformed config
console.log('Test 5: Locked columns (index, studentName) always remain visible...');
{
  assert.strictEqual(isLockedTeacherGradeRecordColumn('index'), true);
  assert.strictEqual(isLockedTeacherGradeRecordColumn('studentName'), true);
  assert.strictEqual(isLockedTeacherGradeRecordColumn('term1'), false);

  const malformed = normalizeTeacherGradeRecordTemplate({
    ...DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
    tableConfig: {
      ...DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.tableConfig!,
      visibleGradeColumns: {
        term1: false,
        midterm: false,
        term2: false,
        yearly: false,
        finalExam: false,
        final: false,
      },
      columns: DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.tableConfig!.columns.map((c) => ({
        ...c,
        visible: false,
      })),
    },
  });

  const visibleCols = resolveTeacherGradeRecordVisibleColumns(malformed);
  assert.deepStrictEqual(
    visibleCols.map((c) => c.key),
    ['index', 'studentName'],
    'Locked columns must remain visible even when all columns set visible=false'
  );

  // Also ensure setTeacherGradeRecordColumnVisibility refuses to hide locked columns
  let lockedAttempt = normalizeTeacherGradeRecordTemplate(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE);
  lockedAttempt = setTeacherGradeRecordColumnVisibility(lockedAttempt, 'index', false);
  lockedAttempt = setTeacherGradeRecordColumnVisibility(lockedAttempt, 'studentName', false);
  assert.strictEqual(resolveTeacherGradeRecordVisibleColumns(lockedAttempt).length, 11);
  console.log('✓ Test 5 passed.');
}

// Test 6: Independent column toggling & proportional width redistribution
console.log('Test 6: Independent toggling of 6 grade columns & proportional width redistribution...');
{
  let cfg = normalizeTeacherGradeRecordTemplate(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE);
  cfg = setTeacherGradeRecordColumnVisibility(cfg, 'term1', false);
  cfg = setTeacherGradeRecordColumnVisibility(cfg, 'midterm', false);
  cfg = setTeacherGradeRecordColumnVisibility(cfg, 'term2', false);

  const metricsA4 = resolveTeacherGradeRecordTableMetrics(cfg, 'A4', 'landscape');
  assert.deepStrictEqual(
    metricsA4.visibleColumns.map((c) => c.key),
    ['index', 'studentName', 'yearly', 'finalExam', 'final', 'makeup', 'finalAfterMakeup', 'notes']
  );

  // Hidden columns must have 0% and 0mm effective width
  assert.strictEqual(metricsA4.columnWidthsPercent.term1, 0);
  assert.strictEqual(metricsA4.columnWidthsPercent.midterm, 0);
  assert.strictEqual(metricsA4.columnWidthsPercent.term2, 0);
  assert.strictEqual(metricsA4.effectiveColumnWidthsMm.term1, 0);

  // Visible columns percentages must sum to ~100% across paper sizes
  const sumPctA4 = metricsA4.visibleColumns.reduce(
    (acc, col) => acc + metricsA4.columnWidthsPercent[col.key],
    0
  );
  assert.ok(Math.abs(sumPctA4 - 100) < 0.05, `A4 visible width pct sum expected ~100, got ${sumPctA4}`);

  const metricsA5 = resolveTeacherGradeRecordTableMetrics(cfg, 'A5', 'portrait');
  const sumPctA5 = metricsA5.visibleColumns.reduce(
    (acc, col) => acc + metricsA5.columnWidthsPercent[col.key],
    0
  );
  assert.ok(Math.abs(sumPctA5 - 100) < 0.05, `A5 visible width pct sum expected ~100, got ${sumPctA5}`);

  // Restore all columns
  const restored = showAllTeacherGradeRecordColumns(cfg);
  assert.strictEqual(resolveTeacherGradeRecordVisibleColumns(restored).length, 11);
  console.log('✓ Test 6 passed.');
}

// Test 7: Clean multi-page pagination without losing students
console.log('Test 7: Multi-page pagination splits large rosters cleanly...');
{
  const manyRows = Array.from({ length: 48 }, (_, i) => ({
    student: {
      id: `stu-${i + 1}`,
      name: `طالب رقم ${i + 1}`,
      seatNumber: i + 1,
      academicYearId: 'y2026',
      classId: 'c-4sci',
      sectionId: 'sec-a',
    } as Student,
    index: i + 1,
    term1Score: 80,
    midtermScore: 80,
    term2Score: 80,
    termYearlyScore: 80,
    finalExamScore: 80,
    finalScore: 80,
    rawFinalScore: 80,
    isGeneralExempt: false,
    isIndividualExempt: false,
    isDecisionGranted: false,
  }));

  const cfg = normalizeTeacherGradeRecordTemplate({
    ...DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
    tableConfig: {
      ...DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.tableConfig!,
      bodyRowHeightMode: 'uniform',
      uniformRowHeightMm: 8,
    },
  });

  const metrics = resolveTeacherGradeRecordTableMetrics(cfg, 'A4', 'portrait');
  const slices = paginateTeacherGradeRecordRows(manyRows, cfg, metrics);
  assert.ok(slices.length > 1, 'Expected 48 uniform 8mm rows on A4 portrait to span multiple pages');

  const flattenedIds = slices.flatMap((s) => s.rows.map((r) => r.student.id));
  assert.strictEqual(flattenedIds.length, 48);
  assert.strictEqual(flattenedIds[0], 'stu-1');
  assert.strictEqual(flattenedIds[47], 'stu-48');
  slices.forEach((slice, idx) => {
    assert.strictEqual(slice.pageIndex, idx);
    assert.strictEqual(slice.totalPages, slices.length);
  });
  console.log('✓ Test 7 passed.');
}

// Test 8: Storage isolation between Teacher Grade Record template and Admin Card template
console.log('Test 8: Template persistence and strict isolation from Admin Card template...');
{
  const adminBefore = db.getAdminCardTemplate();
  let tgrCfg = db.getTeacherGradeRecordTemplate();
  tgrCfg = setTeacherGradeRecordColumnVisibility(tgrCfg, 'term1', false);
  tgrCfg = {
    ...tgrCfg,
    tableHeaderBgColor: '#123456',
  };

  const saveRes = await db.saveTeacherGradeRecordTemplate(tgrCfg);
  assert.strictEqual(saveRes.success, true);
  assert.strictEqual(db.getTeacherGradeRecordTemplate().tableHeaderBgColor, '#123456');

  // Verify stored grades untouched & Admin Card template untouched
  const adminAfter = db.getAdminCardTemplate();
  assert.deepStrictEqual(adminAfter.elements, adminBefore.elements);
  assert.strictEqual(adminAfter.tableHeaderBgColor, adminBefore.tableHeaderBgColor);

  // Reload from LocalStorageEngine
  const reloadedEngine = new LocalStorageEngine();
  const reloadedTgr = reloadedEngine.getTeacherGradeRecordTemplate();
  assert.strictEqual(reloadedTgr.tableHeaderBgColor, '#123456');
  const term1Col = reloadedTgr.tableConfig?.columns.find((c) => c.key === 'term1');
  assert.strictEqual(term1Col?.visible, false);

  // SQLite key isolation verification
  process.env.NODE_ENV = 'test';
  await sqliteDb._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data-tgr-template');
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testDataDir, { recursive: true });
  const prevCwd = process.cwd();
  process.chdir(testDataDir);
  try {
    sqliteDb._reopenDb();
    await sqliteDb.initDb();
    await sqliteDb.saveSettings('teacher_grade_record_template', reloadedTgr);
    await sqliteDb.saveSettings('admin_card_template', adminBefore);
    await sqliteDb._closeDb();
    sqliteDb._reopenDb();
    const allData = await sqliteDb.loadAll();
    const tgrRow = (allData.settings || []).find(
      (r: any) => r.key === 'teacher_grade_record_template'
    );
    const admRow = (allData.settings || []).find(
      (r: any) => r.key === 'admin_card_template'
    );
    assert.ok(tgrRow, 'SQLite must store teacher_grade_record_template independently');
    assert.ok(admRow, 'SQLite must store admin_card_template independently');
    assert.strictEqual(JSON.parse(tgrRow.value).tableHeaderBgColor, '#123456');
    assert.notStrictEqual(JSON.parse(admRow.value).tableHeaderBgColor, '#123456');
    await sqliteDb._closeDb();
  } finally {
    process.chdir(prevCwd);
    if (fs.existsSync(testDataDir)) {
      fs.rmSync(testDataDir, { recursive: true, force: true });
    }
  }

  await db.resetTeacherGradeRecordTemplate();
  console.log('✓ Test 8 passed.');
}

// Test 9: Overflow detection catches out-of-bounds elements
console.log('Test 9: Overflow detection detects out-of-bounds elements and oversized column widths...');
{
  const okReport = detectTeacherGradeRecordOverflow(
    DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
    'A4',
    'landscape'
  );
  assert.strictEqual(okReport.overflowingElementIds.length, 0);

  const badReport = detectTeacherGradeRecordOverflow(
    {
      ...DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
      elements: [
        ...DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements,
        {
          id: 'bad-el',
          type: 'text',
          zone: 'header',
          x: 92,
          y: 5,
          width: 20,
          height: 5,
          zIndex: 5,
          visible: true,
          text: 'overflow',
        },
      ],
    },
    'A5',
    'portrait'
  );
  assert.strictEqual(badReport.hasOverflow, true);
  assert.ok(badReport.overflowingElementIds.includes('bad-el'));
  console.log('✓ Test 9 passed.');
}

console.log('All Numeral Display & Teacher Grade Record tests passed! 🎉');
process.exit(0);
