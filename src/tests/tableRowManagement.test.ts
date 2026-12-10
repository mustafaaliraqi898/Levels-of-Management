import assert from 'node:assert';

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

const { db, LocalStorageEngine } = await import('../services/storage');
const {
  extractDefaultStudentCardRows,
  resolveStudentCardTableRows,
  resolveStudentCardTableMetrics,
  detectCardDesignOverflow,
  sanitizeStudentCardRows,
} = await import('../components/Reports/StudentCardCanvas');
const {
  DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
  normalizeTeacherGradeRecordTemplate,
  extractDefaultTeacherGradeRecordRows,
  resolveTeacherGradeRecordEffectiveRows,
  resolveTeacherGradeRecordTableMetrics,
  paginateTeacherGradeRecordRows,
  sanitizeTeacherGradeRecordRows,
} = await import('../utils/teacherGradeRecordUtils');

import type {
  StudentCardDynamicRow,
  StudentCardTemplateConfig,
  Subject,
  Student,
  TeacherGradeRecordRowConfig,
  TeacherGradeRecordTemplateConfig,
} from '../types';
import type { TeacherGradeRecordRowData } from '../utils/teacherGradeRecordUtils';

console.log('--- Running Horizontal Table Row Management Tests ---');

const classASubjects: Subject[] = [
  { id: 'sub-2', classId: 'class-a', name: 'الرياضيات', maxScore: 100, passScore: 50, order: 2 },
  { id: 'sub-1', classId: 'class-a', name: 'اللغة العربية', maxScore: 100, passScore: 50, order: 1 },
  { id: 'sub-3', classId: 'class-a', name: 'الفيزياء', maxScore: 100, passScore: 50, order: 3 },
];

const classBSubjects: Subject[] = [
  { id: 'sub-b1', classId: 'class-b', name: 'التاريخ', maxScore: 100, passScore: 50, order: 1 },
  { id: 'sub-b2', classId: 'class-b', name: 'الجغرافية', maxScore: 100, passScore: 50, order: 2 },
];

const makeTgrRow = (id: string, name: string, index: number, term1 = 80): TeacherGradeRecordRowData => ({
  student: {
    id,
    name,
    seatNumber: 100 + index,
    academicYearId: 'y1',
    classId: 'class-a',
    sectionId: 'sec-a',
    status: 'regular',
  },
  index,
  term1Score: term1,
  midtermScore: term1 - 5,
  term2Score: term1 + 2,
  termYearlyScore: term1,
  finalExamScore: term1 + 4,
  finalScore: term1 + 2,
  rawFinalScore: term1 + 2,
  isGeneralExempt: false,
  isIndividualExempt: false,
  isDecisionGranted: false,
});

// Test 1: Default rows auto-population & sorting
console.log('Test 1: Default rows auto-population for Admin Card, Student Card, and Teacher Grade Record...');
{
  const defaultCardRows = extractDefaultStudentCardRows(classASubjects);
  assert.strictEqual(defaultCardRows.length, 3);
  assert.deepStrictEqual(
    defaultCardRows.map((r) => r.label),
    ['اللغة العربية', 'الرياضيات', 'الفيزياء']
  );

  const resolvedDefault = resolveStudentCardTableRows(
    db.getAdminCardTemplate(),
    classASubjects,
    'class-a'
  );
  assert.strictEqual(resolvedDefault.length, 3);
  assert.deepStrictEqual(
    resolvedDefault.map((r) => r.subject?.id),
    ['sub-1', 'sub-2', 'sub-3']
  );

  const tgrBaseRows = [
    makeTgrRow('stu-1', 'أحمد علي', 1, 88),
    makeTgrRow('stu-2', 'كريم حسن', 2, 74),
  ];
  const defaultTgrRows = extractDefaultTeacherGradeRecordRows(tgrBaseRows);
  assert.strictEqual(defaultTgrRows.length, 2);
  assert.strictEqual(defaultTgrRows[0].label, 'أحمد علي');
  assert.strictEqual(defaultTgrRows[1].studentId, 'stu-2');

  const resolvedTgr = resolveTeacherGradeRecordEffectiveRows(
    tgrBaseRows,
    DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
    'y1__class-a__sec-a'
  );
  assert.strictEqual(resolvedTgr.length, 2);
  assert.strictEqual(resolvedTgr[0]._displayName, 'أحمد علي');
  assert.strictEqual(resolvedTgr[1].index, 2);
  console.log('✓ Test 1 passed.');
}

// Test 2: Full row operations (add linked/custom, rename, reorder, resize, delete) & DB immutability
console.log('Test 2: Add, edit, reorder, resize, delete rows without mutating DB entities...');
{
  const subjectsSnapshot = JSON.stringify(classASubjects);
  const customRows: StudentCardDynamicRow[] = [
    {
      id: 'sub-3',
      rowType: 'subject',
      subjectId: 'sub-3',
      subjectName: 'الفيزياء',
      label: 'الفيزياء التطبيقية',
      heightMm: 14,
      bgColor: '#FEF3C7',
      textColor: '#92400E',
    },
    {
      id: 'sub-1',
      rowType: 'subject',
      subjectId: 'sub-1',
      subjectName: 'اللغة العربية',
      label: 'العربية',
    },
    {
      id: 'row-custom-summary',
      rowType: 'custom',
      label: 'المجموع الإضافي',
      heightMm: 12,
      customCells: { final: '١٩٥', result: 'ناجح' },
    },
  ];

  const cfg: StudentCardTemplateConfig = {
    ...db.getStudentCardTemplate(),
    tableConfig: {
      ...(db.getStudentCardTemplate().tableConfig || { bodyRowHeightMode: 'auto' }),
      bodyRowHeightMode: 'uniform',
      uniformRowHeightMm: 7,
      rows: customRows,
      rowsScopeClassId: 'class-a',
    },
  };

  const resolved = resolveStudentCardTableRows(cfg, classASubjects, 'class-a');
  assert.strictEqual(resolved.length, 3);
  assert.strictEqual(resolved[0].label, 'الفيزياء التطبيقية');
  assert.strictEqual(resolved[0].subject?.name, 'الفيزياء');
  assert.strictEqual(resolved[1].id, 'sub-1');
  assert.strictEqual(resolved[2].rowType, 'custom');
  assert.strictEqual(resolved[2].customCells?.final, '١٩٥');

  const metrics = resolveStudentCardTableMetrics(cfg, 'A5', 'portrait', resolved);
  assert.strictEqual(metrics.rowHeightsMm.length, 3);
  assert.strictEqual(metrics.rowHeightsMm[0], 14);
  assert.strictEqual(metrics.rowHeightsMm[1], 7);
  assert.strictEqual(metrics.rowHeightsMm[2], 12);

  const overflowReport = detectCardDesignOverflow(cfg, 'A5', 'portrait', resolved);
  assert.strictEqual(overflowReport.tableHeightOverflow, false);

  // Verify DB subjects array was untouched
  assert.strictEqual(JSON.stringify(classASubjects), subjectsSnapshot);

  // Verify deleting all rows produces 0 resolved rows cleanly
  const emptyCfg: StudentCardTemplateConfig = {
    ...cfg,
    tableConfig: {
      ...cfg.tableConfig!,
      rows: [],
    },
  };
  const resolvedEmpty = resolveStudentCardTableRows(emptyCfg, classASubjects, 'class-a');
  assert.strictEqual(resolvedEmpty.length, 0);
  console.log('✓ Test 2 passed.');
}

// Test 3: Class / section switching scope safety & Teacher Record pagination with custom rows
console.log('Test 3: Scope fallback across classes/sections and Teacher Record pagination...');
{
  const cardCfgWithClassA: StudentCardTemplateConfig = {
    ...db.getAdminCardTemplate(),
    tableConfig: {
      bodyRowHeightMode: 'auto',
      rowsScopeClassId: 'class-a',
      rows: [
        { id: 'sub-1', rowType: 'subject', subjectId: 'sub-1', label: 'عربي مخصص' },
        { id: 'row-note', rowType: 'custom', label: 'ملاحظة عامة', customCells: { final: '—' } },
      ],
    },
  };

  // When rendering Class B (different scope and no matching subject IDs), must still show Class B subjects + custom rows!
  const classBResolved = resolveStudentCardTableRows(cardCfgWithClassA, classBSubjects, 'class-b');
  assert.strictEqual(classBResolved.length, 3);
  assert.strictEqual(classBResolved[0].subject?.name, 'التاريخ');
  assert.strictEqual(classBResolved[1].subject?.name, 'الجغرافية');
  assert.strictEqual(classBResolved[2].rowType, 'custom');
  assert.strictEqual(classBResolved[2].label, 'ملاحظة عامة');

  // Teacher Grade Record row edits + pagination + section scope safety
  const secARows = [
    makeTgrRow('stu-1', 'سارة محمد', 1, 90),
    makeTgrRow('stu-2', 'نور خالد', 2, 85),
  ];
  const secASnapshot = JSON.stringify(secARows.map((r) => r.student));

  const tgrRowsCfg: TeacherGradeRecordRowConfig[] = [
    {
      id: 'stu-2',
      rowType: 'student',
      studentId: 'stu-2',
      studentName: 'نور خالد',
      label: 'نور خالد (معدّل)',
      customIndex: '٢-أ',
      heightMm: 15,
    },
    {
      id: 'tgr-custom-1',
      rowType: 'custom',
      label: 'المعدل التقديري',
      customIndex: '*',
      heightMm: 10,
      customCells: { term1: '٩٠', final: 'جيد جداً' },
    },
  ];

  const tgrCfg: TeacherGradeRecordTemplateConfig = normalizeTeacherGradeRecordTemplate({
    ...DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
    tableConfig: {
      ...DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.tableConfig!,
      bodyRowHeightMode: 'uniform',
      uniformRowHeightMm: 7,
      rowsScopeKey: 'y1__class-a__sec-a',
      rows: tgrRowsCfg,
    },
  });

  const effectiveSecA = resolveTeacherGradeRecordEffectiveRows(
    secARows,
    tgrCfg,
    'y1__class-a__sec-a'
  );
  assert.strictEqual(effectiveSecA.length, 2);
  assert.strictEqual(effectiveSecA[0]._displayName, 'نور خالد (معدّل)');
  assert.strictEqual(effectiveSecA[0]._customIndex, '٢-أ');
  assert.strictEqual(effectiveSecA[0].term1Score, 85);
  assert.strictEqual(effectiveSecA[1]._isCustomRow, true);
  assert.strictEqual(effectiveSecA[1]._customCells?.final, 'جيد جداً');

  const tgrMetrics = resolveTeacherGradeRecordTableMetrics(tgrCfg, 'A4', 'landscape');
  const slices = paginateTeacherGradeRecordRows(effectiveSecA, tgrCfg, tgrMetrics);
  assert.strictEqual(slices.length, 1);
  assert.strictEqual(slices[0].rowHeightsMm[0], 15);
  assert.strictEqual(slices[0].rowHeightsMm[1], 10);

  // Switching to Section B with different students falls back to Section B's real students + custom row
  const secBRows = [makeTgrRow('stu-b1', 'علي جاسم', 1, 70)];
  const effectiveSecB = resolveTeacherGradeRecordEffectiveRows(
    secBRows,
    tgrCfg,
    'y1__class-a__sec-b'
  );
  assert.strictEqual(effectiveSecB.length, 2);
  assert.strictEqual(effectiveSecB[0]._displayName, 'علي جاسم');
  assert.strictEqual(effectiveSecB[1]._isCustomRow, true);

  // Original students remain untouched
  assert.strictEqual(JSON.stringify(secARows.map((r) => r.student)), secASnapshot);
  console.log('✓ Test 3 passed.');
}

// Test 4: Sanitization & Independent persistence across all 3 templates
console.log('Test 4: Independent storage & sanitization roundtrip across all 3 sections...');
{
  const sanitizedCardRows = sanitizeStudentCardRows([
    { id: 'r1', rowType: 'subject', subjectId: 'sub-1', label: 'عربي', heightMm: 10 },
    { id: 'r2', rowType: 'custom', label: 'صف مخصص', customCells: { term1: '٥٠' } },
  ]);
  assert.strictEqual(sanitizedCardRows?.length, 2);
  assert.strictEqual(sanitizedCardRows?.[1].customCells?.term1, '٥٠');

  const sanitizedTgrRows = sanitizeTeacherGradeRecordRows([
    { id: 'tr1', rowType: 'student', studentId: 's1', label: 'طالب', customIndex: '١', heightMm: 11 },
    { id: 'tr2', rowType: 'custom', label: 'سطر فارغ', customCells: { final: 'ممتاز' } },
  ]);
  assert.strictEqual(sanitizedTgrRows?.length, 2);
  assert.strictEqual(sanitizedTgrRows?.[0].customIndex, '١');
  assert.strictEqual(sanitizedTgrRows?.[1].customCells?.final, 'ممتاز');

  // Save different row configurations to each of the 3 templates independently
  const adminBase = db.getAdminCardTemplate();
  const studentBase = db.getStudentCardTemplate();
  const tgrBase = db.getTeacherGradeRecordTemplate();

  await db.saveAdminCardTemplate({
    ...adminBase,
    tableConfig: {
      ...adminBase.tableConfig,
      rowsScopeClassId: 'class-admin',
      rows: [{ id: 'admin-row-1', rowType: 'custom', label: 'صف إدارة خاص' }],
    },
  });

  await db.saveStudentCardTemplate({
    ...studentBase,
    tableConfig: {
      ...studentBase.tableConfig,
      rowsScopeClassId: 'class-student',
      rows: [{ id: 'stu-row-1', rowType: 'custom', label: 'صف طالب خاص' }],
    },
  });

  await db.saveTeacherGradeRecordTemplate({
    ...tgrBase,
    tableConfig: {
      ...tgrBase.tableConfig!,
      rowsScopeKey: 'y1__c1__s1',
      rows: [{ id: 'tgr-row-1', rowType: 'custom', label: 'صف مدرس خاص' }],
    },
  });

  const reloadedEngine = new LocalStorageEngine();
  assert.strictEqual(
    reloadedEngine.getAdminCardTemplate().tableConfig?.rows?.[0]?.label,
    'صف إدارة خاص'
  );
  assert.strictEqual(
    reloadedEngine.getStudentCardTemplate().tableConfig?.rows?.[0]?.label,
    'صف طالب خاص'
  );
  assert.strictEqual(
    reloadedEngine.getTeacherGradeRecordTemplate().tableConfig?.rows?.[0]?.label,
    'صف مدرس خاص'
  );

  // Restore defaults cleanly
  await db.saveAdminCardTemplate(adminBase);
  await db.saveStudentCardTemplate(studentBase);
  await db.resetTeacherGradeRecordTemplate();
  console.log('✓ Test 4 passed.');
}

console.log('All Horizontal Table Row Management tests passed! 🎉');
process.exit(0);
