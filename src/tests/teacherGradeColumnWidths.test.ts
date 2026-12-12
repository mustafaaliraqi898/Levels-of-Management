import assert from 'node:assert';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { JSDOM } from 'jsdom';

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
const { buildIsolatedReportHtml } = await import('../services/printService');

const {
  DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
  DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
  TEACHER_GRADE_RECORD_UNIFIABLE_GRADE_COLUMN_KEYS,
  applyUnifiedTeacherGradeRecordColumnWidth,
  isTeacherGradeRecordGradeWidthControlledColumn,
  normalizeTeacherGradeRecordTemplate,
  paginateTeacherGradeRecordRows,
  resetUnifiedTeacherGradeRecordColumnWidths,
  resolveTeacherGradeRecordTableMetrics,
  setIndependentTeacherGradeRecordColumnWidth,
} = await import('../utils/teacherGradeRecordUtils');

const { TeacherGradeRecordCanvas } = await import(
  '../components/TeacherGradeRecord/TeacherGradeRecordCanvas'
);
const { TeacherGradeRecordDesigner } = await import(
  '../components/TeacherGradeRecord/TeacherGradeRecordDesigner'
);
const { TeacherGradeRecordView } = await import(
  '../components/TeacherGradeRecord/TeacherGradeRecordView'
);

import {
  AcademicYear,
  AppSettings,
  SchoolClass,
  Section,
  Student,
  Subject,
  TeacherGradeRecordColumnConfig,
  TeacherGradeRecordTemplateConfig,
} from '../types';

function makeTemplateWithAll11Columns(): TeacherGradeRecordTemplateConfig {
  const base = normalizeTeacherGradeRecordTemplate(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE);
  const optional: TeacherGradeRecordColumnConfig[] = [
    {
      id: 'tgr-col-makeup',
      key: 'makeup',
      label: 'درجة الإكمال',
      widthMm: 14,
      visible: true,
      align: 'center',
      isVerticalHeader: true,
      verticalHeaderDirection: 'opposite',
      locked: false,
    },
    {
      id: 'tgr-col-finalAfterMakeup',
      key: 'finalAfterMakeup',
      label: 'الدرجة النهائية بعد الإكمال',
      widthMm: 14,
      visible: true,
      align: 'center',
      isVerticalHeader: true,
      verticalHeaderDirection: 'opposite',
      locked: false,
    },
    {
      id: 'tgr-col-notes',
      key: 'notes',
      label: 'الملاحظات',
      widthMm: 28.5,
      visible: true,
      align: 'center',
      isVerticalHeader: false,
      locked: false,
    },
  ];
  const existingKeys = new Set(base.tableConfig!.columns.map((c) => c.key));
  return normalizeTeacherGradeRecordTemplate({
    ...base,
    tableConfig: {
      ...base.tableConfig!,
      columns: [
        ...base.tableConfig!.columns,
        ...optional.filter((c) => !existingKeys.has(c.key)),
      ],
      visibleGradeColumns: {
        ...base.tableConfig!.visibleGradeColumns,
        makeup: true,
        finalAfterMakeup: true,
        notes: true,
      },
    },
  });
}

function getColWidth(cfg: TeacherGradeRecordTemplateConfig, key: string): number {
  const found = cfg.tableConfig?.columns.find((c) => c.key === key);
  assert.ok(found, `Column ${key} should exist`);
  return found!.widthMm;
}

console.log('--- Running Teacher Grade Record Dual Column Width Tests ---');

// Case 1: Unified control updates all 8 grade columns simultaneously
console.log('Test 1: Unified width updates all 8 grade columns and leaves excluded columns intact...');
{
  let cfg = makeTemplateWithAll11Columns();
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'index', 12);
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'studentName', 58);
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'notes', 28);

  cfg = applyUnifiedTeacherGradeRecordColumnWidth(cfg, 26);

  assert.strictEqual(cfg.tableConfig?.uniformGradeColumnWidthMm, 26);
  for (const key of TEACHER_GRADE_RECORD_UNIFIABLE_GRADE_COLUMN_KEYS) {
    assert.strictEqual(getColWidth(cfg, key), 26, `Expected ${key} to equal 26mm`);
  }
  assert.strictEqual(getColWidth(cfg, 'index'), 12);
  assert.strictEqual(getColWidth(cfg, 'studentName'), 58);
  assert.strictEqual(getColWidth(cfg, 'notes'), 28);
  console.log('✓ Test 1 passed.');
}

// Case 2 & 3: Independent edit on 1 and multiple grade columns preserves remaining columns AND unified value
console.log('Test 2 & 3: Independent edits leave siblings & unified value unchanged...');
{
  let cfg = makeTemplateWithAll11Columns();
  cfg = applyUnifiedTeacherGradeRecordColumnWidth(cfg, 26);

  // Edit single column ('yearly') -> 35
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'yearly', 35);
  assert.strictEqual(getColWidth(cfg, 'yearly'), 35);
  assert.strictEqual(cfg.tableConfig?.uniformGradeColumnWidthMm, 26);
  for (const key of TEACHER_GRADE_RECORD_UNIFIABLE_GRADE_COLUMN_KEYS) {
    if (key !== 'yearly') {
      assert.strictEqual(getColWidth(cfg, key), 26, `Sibling ${key} should stay at 26mm`);
    }
  }

  // Edit second column ('midterm') -> 16
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'midterm', 16);
  assert.strictEqual(getColWidth(cfg, 'midterm'), 16);
  assert.strictEqual(getColWidth(cfg, 'yearly'), 35);
  assert.strictEqual(cfg.tableConfig?.uniformGradeColumnWidthMm, 26);
  for (const key of TEACHER_GRADE_RECORD_UNIFIABLE_GRADE_COLUMN_KEYS) {
    if (key !== 'yearly' && key !== 'midterm') {
      assert.strictEqual(getColWidth(cfg, key), 26, `Remaining ${key} should stay at 26mm`);
    }
  }
  console.log('✓ Test 2 & 3 passed.');
}

// Case 4: Changing unified control AFTER independent edits re-applies to all 8 grade columns
console.log('Test 4: Re-applying unified control overrides prior independent column edits...');
{
  let cfg = makeTemplateWithAll11Columns();
  cfg = applyUnifiedTeacherGradeRecordColumnWidth(cfg, 26);
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'yearly', 35);
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'midterm', 16);

  // Also ensure excluded columns still had custom values
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'index', 14);
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'studentName', 62);
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'notes', 31);

  // Re-apply unified width -> 30
  cfg = applyUnifiedTeacherGradeRecordColumnWidth(cfg, 30);
  assert.strictEqual(cfg.tableConfig?.uniformGradeColumnWidthMm, 30);
  for (const key of TEACHER_GRADE_RECORD_UNIFIABLE_GRADE_COLUMN_KEYS) {
    assert.strictEqual(getColWidth(cfg, key), 30, `${key} should now be overridden to 30mm`);
  }
  // Excluded columns remain untouched
  assert.strictEqual(getColWidth(cfg, 'index'), 14);
  assert.strictEqual(getColWidth(cfg, 'studentName'), 62);
  assert.strictEqual(getColWidth(cfg, 'notes'), 31);
  console.log('✓ Test 4 passed.');
}

// Case 5: Persistence across LocalStorage, SQLite, JSON Export/Import, and Legacy Compatibility
console.log('Test 5: Persistence across LocalStorage, SQLite, Export/Import JSON & legacy preservation...');
{
  // Legacy template with custom column widths & NO uniformGradeColumnWidthMm must stay untouched
  const legacyCfg = normalizeTeacherGradeRecordTemplate({
    ...DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
    tableConfig: {
      ...DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.tableConfig!,
      uniformGradeColumnWidthMm: undefined,
      columns: DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.tableConfig!.columns.map((col) =>
        col.key === 'yearly'
          ? { ...col, widthMm: 33 }
          : col.key === 'finalExam'
          ? { ...col, widthMm: 24 }
          : col
      ),
    },
  });
  assert.strictEqual(legacyCfg.tableConfig?.uniformGradeColumnWidthMm, null);
  assert.strictEqual(getColWidth(legacyCfg, 'yearly'), 33);
  assert.strictEqual(getColWidth(legacyCfg, 'finalExam'), 24);

  // Save dual state (unified = 28, yearly = 40, midterm = 15, notes = 27)
  let dualCfg = makeTemplateWithAll11Columns();
  dualCfg = setIndependentTeacherGradeRecordColumnWidth(dualCfg, 'index', 11.5);
  dualCfg = setIndependentTeacherGradeRecordColumnWidth(dualCfg, 'studentName', 56);
  dualCfg = setIndependentTeacherGradeRecordColumnWidth(dualCfg, 'notes', 27);
  dualCfg = applyUnifiedTeacherGradeRecordColumnWidth(dualCfg, 28);
  dualCfg = setIndependentTeacherGradeRecordColumnWidth(dualCfg, 'yearly', 40);
  dualCfg = setIndependentTeacherGradeRecordColumnWidth(dualCfg, 'midterm', 15);

  const saveRes = await db.saveTeacherGradeRecordTemplate(dualCfg);
  assert.strictEqual(saveRes.success, true);

  // Fresh LocalStorageEngine reload (simulating app close & reopen)
  const freshEngine = new LocalStorageEngine();
  const reloadedLs = freshEngine.getTeacherGradeRecordTemplate();
  assert.strictEqual(reloadedLs.tableConfig?.uniformGradeColumnWidthMm, 28);
  assert.strictEqual(getColWidth(reloadedLs, 'term1'), 28);
  assert.strictEqual(getColWidth(reloadedLs, 'yearly'), 40);
  assert.strictEqual(getColWidth(reloadedLs, 'midterm'), 15);
  assert.strictEqual(getColWidth(reloadedLs, 'makeup'), 28);
  assert.strictEqual(getColWidth(reloadedLs, 'finalAfterMakeup'), 28);
  assert.strictEqual(getColWidth(reloadedLs, 'index'), 11.5);
  assert.strictEqual(getColWidth(reloadedLs, 'studentName'), 56);
  assert.strictEqual(getColWidth(reloadedLs, 'notes'), 27);

  // JSON Export/Import roundtrip
  const exportedJson = JSON.stringify({
    appType: 'school-grades-manager-teacher-grade-record-template',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    requiredFonts: ['Cairo'],
    templateConfig: normalizeTeacherGradeRecordTemplate(reloadedLs),
  });
  const importedParsed = JSON.parse(exportedJson);
  const importedNormalized = normalizeTeacherGradeRecordTemplate(importedParsed.templateConfig);
  assert.strictEqual(importedNormalized.tableConfig?.uniformGradeColumnWidthMm, 28);
  assert.strictEqual(getColWidth(importedNormalized, 'yearly'), 40);
  assert.strictEqual(getColWidth(importedNormalized, 'midterm'), 15);
  assert.strictEqual(getColWidth(importedNormalized, 'notes'), 27);

  // SQLite save / close / reopen / loadAll
  process.env.NODE_ENV = 'test';
  await sqliteDb._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data-tgr-col-widths');
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testDataDir, { recursive: true });
  const prevCwd = process.cwd();
  process.chdir(testDataDir);

  try {
    sqliteDb._reopenDb();
    await sqliteDb.initDb();
    await sqliteDb.saveSettings('teacher_grade_record_template', reloadedLs);
    await sqliteDb._closeDb();
    sqliteDb._reopenDb();
    const allData = await sqliteDb.loadAll();
    const row = (allData.settings || []).find((r: any) => r.key === 'teacher_grade_record_template');
    assert.ok(row, 'teacher_grade_record_template must persist in SQLite');
    const sqliteLoaded = normalizeTeacherGradeRecordTemplate(JSON.parse(row.value));
    assert.strictEqual(sqliteLoaded.tableConfig?.uniformGradeColumnWidthMm, 28);
    assert.strictEqual(getColWidth(sqliteLoaded, 'yearly'), 40);
    assert.strictEqual(getColWidth(sqliteLoaded, 'midterm'), 15);
    assert.strictEqual(getColWidth(sqliteLoaded, 'term1'), 28);
    assert.strictEqual(getColWidth(sqliteLoaded, 'notes'), 27);
    await sqliteDb._closeDb();
  } finally {
    process.chdir(prevCwd);
    if (fs.existsSync(testDataDir)) {
      fs.rmSync(testDataDir, { recursive: true, force: true });
    }
  }
  console.log('✓ Test 5 passed.');
}

// Case 6: Excluded columns & reset behavior verification
console.log('Test 6: Excluded columns verification & unified reset behavior...');
{
  assert.strictEqual(isTeacherGradeRecordGradeWidthControlledColumn('index'), false);
  assert.strictEqual(isTeacherGradeRecordGradeWidthControlledColumn('studentName'), false);
  assert.strictEqual(isTeacherGradeRecordGradeWidthControlledColumn('notes'), false);
  for (const key of TEACHER_GRADE_RECORD_UNIFIABLE_GRADE_COLUMN_KEYS) {
    assert.strictEqual(isTeacherGradeRecordGradeWidthControlledColumn(key), true);
  }

  let cfg = makeTemplateWithAll11Columns();
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'index', 15);
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'studentName', 64);
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'notes', 32);
  cfg = applyUnifiedTeacherGradeRecordColumnWidth(cfg, 35);
  cfg = resetUnifiedTeacherGradeRecordColumnWidths(cfg);

  assert.strictEqual(cfg.tableConfig?.uniformGradeColumnWidthMm, null);
  assert.strictEqual(getColWidth(cfg, 'index'), 15);
  assert.strictEqual(getColWidth(cfg, 'studentName'), 64);
  assert.strictEqual(getColWidth(cfg, 'notes'), 32);
  assert.strictEqual(getColWidth(cfg, 'term1'), DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM);
  assert.strictEqual(getColWidth(cfg, 'finalExam'), DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM);
  console.log('✓ Test 6 passed.');
}

// Case 7: Parity across Designer, Canvas (Preview/Print/PDF), Ledger Table & Print HTML wrapper
console.log('Test 7: Rendering parity across Designer, Canvas, Ledger View, and Print/PDF HTML...');
{
  let cfg = makeTemplateWithAll11Columns();
  cfg = applyUnifiedTeacherGradeRecordColumnWidth(cfg, 25);
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'yearly', 38);
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'midterm', 15);
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'notes', 29);

  await db.saveTeacherGradeRecordTemplate(cfg);

  const metrics = resolveTeacherGradeRecordTableMetrics(cfg, 'A4', 'landscape');
  assert.ok(metrics.columnWidthsPercent.yearly > metrics.columnWidthsPercent.term1);
  assert.ok(metrics.columnWidthsPercent.term1 > metrics.columnWidthsPercent.midterm);
  assert.strictEqual(metrics.uniformGradeColumnWidthMm, 25);

  const sampleStudent: Student = {
    id: 'stu-1',
    name: 'علي محمد حسن',
    seatNumber: 1,
    classId: 'cls-1',
    sectionId: 'sec-1',
    academicYearId: 'yr-1',
    status: 'regular',
  };
  const sampleSettings: AppSettings = {
    schoolName: 'ثانوية النموذج',
    city: 'بغداد',
    directorName: 'المدير',
    examCommitteeHead: 'رئيس اللجنة',
    passScoreDefault: 50,
    maxScoreDefault: 100,
    confirmPreviousTermEdits: false,
    roundingRule: 'standard',
    numeralStyle: 'arabic',
    theme: 'light',
  };
  const sampleYear: AcademicYear = { id: 'yr-1', name: '2025-2026', isCurrent: true };
  const sampleClass: SchoolClass = {
    id: 'cls-1',
    name: 'الأول المتوسط',
    stage: 'متوسط',
    order: 1,
    academicYearId: 'yr-1',
    classType: 'non_final',
  };
  const sampleSection: Section = { id: 'sec-1', name: 'أ', classId: 'cls-1' };
  const sampleSubject: Subject = {
    id: 'sub-1',
    name: 'الرياضيات',
    classId: 'cls-1',
    maxScore: 100,
    passScore: 50,
    order: 1,
  };

  const sampleRow = {
    student: sampleStudent,
    index: 1,
    term1Score: 85,
    midtermScore: 90,
    term2Score: 88,
    termYearlyScore: 88,
    finalExamScore: 92,
    finalScore: 90,
    secondRoundScore: null,
    secondRoundFinalScore: null,
    rawFinalScore: 90,
    isGeneralExempt: false,
    isIndividualExempt: false,
    isDecisionGranted: false,
  };

  const slices = paginateTeacherGradeRecordRows([sampleRow], cfg, metrics);
  assert.strictEqual(slices.length, 1);

  // 7a: Designer HTML contains top unified control + independent column controls + tags
  const designerHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(TeacherGradeRecordDesigner, {
      initialConfig: cfg,
      rows: [sampleRow],
      academicYearName: sampleYear.name,
      className: sampleClass.name,
      sectionName: sampleSection.name,
      subjectName: sampleSubject.name,
      maxScore: 100,
      settings: sampleSettings,
      paperSize: 'A4',
      orientation: 'landscape',
      gradesLoaded: true,
      onToggleGradesLoaded: () => {},
    })
  );
  assert.ok(designerHtml.includes('data-testid="unified-grade-column-width-panel"'));
  assert.ok(designerHtml.includes('التحكم الموحد بعرض أعمدة الدرجات'));
  assert.ok(designerHtml.includes('مفعّل: 25 مم'));
  assert.ok(designerHtml.includes('عرض العمود المستقل (مم): 38 مم'));
  assert.ok(designerHtml.includes('معدل مستقل'));
  assert.ok(designerHtml.includes('مستقل دائم'));

  // 7b: Canvas HTML renders <colgroup> with identical columnWidthsPercent
  const canvasHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(TeacherGradeRecordCanvas, {
      config: cfg,
      pageSlice: slices[0],
      tableMetrics: metrics,
      academicYearName: sampleYear.name,
      className: sampleClass.name,
      sectionName: sampleSection.name,
      subjectName: sampleSubject.name,
      totalStudentCount: 1,
      maxScore: 100,
      settings: sampleSettings,
      paperSize: 'A4',
      orientation: 'landscape',
      gradesLoaded: true,
    })
  );
  assert.ok(canvasHtml.includes('<colgroup>'));
  assert.ok(
    canvasHtml.includes(`data-column-key="yearly" style="width:${metrics.columnWidthsPercent.yearly}%"`),
    'Canvas <col> for yearly must match exact computed percentage'
  );
  assert.ok(
    canvasHtml.includes(`data-column-key="midterm" style="width:${metrics.columnWidthsPercent.midterm}%`),
    'Canvas <col> for midterm must match exact computed percentage'
  );

  // 7c: Print/PDF HTML wrapper preserves colgroup & exact column percentages
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  (globalThis as any).document = dom.window.document;
  (globalThis as any).window = dom.window;
  const wrapper = dom.window.document.createElement('div');
  wrapper.innerHTML = canvasHtml;
  const sheetEl = wrapper.firstElementChild as HTMLElement;
  const isolatedDoc = buildIsolatedReportHtml(sheetEl, true, 'A4');
  assert.ok(isolatedDoc.includes('<colgroup>'));
  assert.ok(isolatedDoc.includes(`width: ${metrics.columnWidthsPercent.yearly}%`) || isolatedDoc.includes(`width:${metrics.columnWidthsPercent.yearly}%`));
  assert.ok(isolatedDoc.includes(`width: ${metrics.columnWidthsPercent.midterm}%`) || isolatedDoc.includes(`width:${metrics.columnWidthsPercent.midterm}%`));

  // 7d: TeacherGradeRecordView ledger mode renders <colgroup> with identical percentages
  const ledgerHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(TeacherGradeRecordView, {
      academicYears: [sampleYear],
      classes: [sampleClass],
      sections: [sampleSection],
      subjects: [sampleSubject],
      students: [sampleStudent],
      grades: {},
      settings: sampleSettings,
    })
  );
  assert.ok(ledgerHtml.includes('<colgroup>'));
  assert.ok(
    ledgerHtml.includes(`data-column-key="yearly" style="width:${metrics.columnWidthsPercent.yearly}%`),
    'In-app Ledger <col> for yearly must match exact computed percentage'
  );
  assert.ok(
    ledgerHtml.includes(`data-column-key="midterm" style="width:${metrics.columnWidthsPercent.midterm}%`),
    'In-app Ledger <col> for midterm must match exact computed percentage'
  );
  assert.ok(
    ledgerHtml.includes(`data-column-key="notes" style="width:${metrics.columnWidthsPercent.notes}%`),
    'In-app Ledger <col> for notes must match exact computed percentage'
  );

  // Clean up test storage back to defaults
  await db.resetTeacherGradeRecordTemplate();
  console.log('✓ Test 7 passed.');
}

console.log('All Teacher Grade Record Dual Column Width tests passed successfully! 🎉');
process.exit(0);
