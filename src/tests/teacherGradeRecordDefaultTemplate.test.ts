import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { JSDOM } from 'jsdom';

const memStore: Record<string, string> = {};
if (typeof globalThis.localStorage === 'undefined') {
  (globalThis as any).localStorage = {
    getItem: (key: string) => (key in memStore ? memStore[key] : null),
    setItem: (key: string, value: string) => {
      memStore[key] = String(value);
    },
    removeItem: (key: string) => {
      delete memStore[key];
    },
    clear: () => {
      for (const k of Object.keys(memStore)) delete memStore[k];
    },
  };
}
if (typeof globalThis.requestAnimationFrame === 'undefined') {
  (globalThis as any).requestAnimationFrame = (cb: Function) => setTimeout(cb, 0);
}
if (typeof globalThis.document === 'undefined') {
  (globalThis as any).document = {
    querySelectorAll: () => [],
    styleSheets: [],
  };
}

const require = createRequire(import.meta.url);
const electronDb = require('../../electron/database.cjs');
const { sanitizeAndWrapPrintHtml } = require('../../electron/print-sanitizer.cjs');

const {
  DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
  DEFAULT_TEACHER_GRADE_RECORD_COLUMNS,
  DEFAULT_TEACHER_GRADE_RECORD_VISIBLE_COLUMNS,
  DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM,
} = await import('../constants/defaultTeacherGradeRecordTemplate');
const { DEFAULT_STUDENT_CARD_TEMPLATE } = await import('../constants/defaultStudentCardTemplate');
const { DEFAULT_ADMIN_CARD_TEMPLATE } = await import('../constants/defaultAdminCardTemplate');
const {
  applyUnifiedTeacherGradeRecordColumnWidth,
  normalizeTeacherGradeRecordTemplate,
  paginateTeacherGradeRecordRows,
  resolveTeacherGradeRecordTableMetrics,
  setIndependentTeacherGradeRecordColumnWidth,
} = await import('../utils/teacherGradeRecordUtils');
const { db, LocalStorageEngine } = await import('../services/storage');
const { buildElementFontFamilyCss } = await import('../services/fontService');
const { buildIsolatedReportHtml } = await import('../services/printService');
const {
  TeacherGradeRecordCanvas,
  resolveTeacherRecordTextWithTokens,
} = await import('../components/TeacherGradeRecord/TeacherGradeRecordCanvas');
const { TeacherGradeRecordView } = await import(
  '../components/TeacherGradeRecord/TeacherGradeRecordView'
);

import type {
  AcademicYear,
  AppSettings,
  SchoolClass,
  Section,
  Student,
  Subject,
  TeacherGradeRecordTemplateConfig,
} from '../types';

console.log('--- Running Teacher Grade Record Default Template, Paper, Fonts & Compatibility Tests ---');

const rawExportedJson = JSON.parse(
  fs.readFileSync(
    path.join(
      process.cwd(),
      'public/assets/aistudio/________________________A4_portrait_1_.json_c4d848f5.json'
    ),
    'utf-8'
  )
);
const exportedConfig = rawExportedJson.templateConfig;

// 1. Fresh startup auto-loads new default template without mutating stored state
console.log('Test 1: Auto-loading new default TeacherGradeRecord template on fresh startup...');
{
  globalThis.localStorage.clear();
  const freshEngine = new LocalStorageEngine();
  const loaded = freshEngine.getTeacherGradeRecordTemplate();

  assert.strictEqual(loaded.elements.length, 5, 'Default template must have 5 elements');
  assert.strictEqual(loaded.headerHeightPercent, 8);
  assert.strictEqual(loaded.footerHeightPercent, 6);
  assert.deepStrictEqual(loaded.designMarginsMm, { top: 2, right: 6, bottom: 2, left: 6 });
  assert.strictEqual(loaded.tableHeaderBgColor, '#E1F2F7');
  assert.strictEqual(loaded.tableHeaderTextColor, '#0F172A');
  assert.strictEqual(loaded.tableConfig?.columns.length, 11);
  assert.strictEqual(loaded.tableConfig?.uniformGradeColumnWidthMm, 14);
  assert.strictEqual(loaded.tableConfig?.headerRowHeightMm, 20.5);
  assert.strictEqual(loaded.tableConfig?.verticalHeaderDirection, 'opposite');
  assert.strictEqual(loaded.tableConfig?.tableFontFamily, 'Times New Roman');
  assert.strictEqual(loaded.tableConfig?.tableBaseFontSizePt, 14);
  assert.strictEqual(loaded.tableConfig?.headerFontSizePt, 10.5);
  assert.strictEqual(loaded.tableConfig?.bodyRowHeightMode, 'auto');
  assert.strictEqual(loaded.tableConfig?.uniformRowHeightMm, 6.5);
  assert.strictEqual(loaded.tableConfig?.showStatusTones, false);

  // Reading default template must not falsely persist it as customized
  assert.strictEqual(freshEngine.getState().teacherGradeRecordTemplate, undefined);

  // Verify TeacherGradeRecordView defaults to A4 portrait when no paper prefs saved
  const viewSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/TeacherGradeRecord/TeacherGradeRecordView.tsx'),
    'utf-8'
  );
  assert.ok(
    viewSrc.includes("return { paperSize: 'A4', orientation: 'portrait' };"),
    'TeacherGradeRecordView must default to A4 portrait paper size'
  );
  assert.ok(
    !viewSrc.includes('defaultOrientation="landscape"'),
    'TeacherGradeRecordView PrintPreviewModal must default to portrait'
  );

  // Verify fresh SQLite database has null teacher_grade_record_template
  process.env.NODE_ENV = 'test';
  await electronDb._closeDb();
  const activeDbPath = electronDb._getDbPath();
  const activeDbDir = path.dirname(activeDbPath);
  for (const suffix of ['', '-wal', '-shm']) {
    if (fs.existsSync(activeDbPath + suffix)) {
      fs.rmSync(activeDbPath + suffix, { force: true });
    }
  }
  try {
    electronDb._reopenDb();
    await electronDb.initDb();
    const rawSqlRow = await electronDb.get(
      "SELECT value FROM settings WHERE key = 'teacher_grade_record_template'"
    );
    assert.strictEqual(
      rawSqlRow,
      null,
      'Fresh SQLite database has no saved teacher_grade_record_template row'
    );
    await electronDb._closeDb();
  } finally {
    if (fs.existsSync(activeDbDir) && path.basename(activeDbDir).startsWith('.test-data')) {
      fs.rmSync(activeDbDir, { recursive: true, force: true });
    }
  }
}

// 2. Verbatim comparison with exported JSON & strict isolation from StudentCard and AdminCard
console.log('Test 2: Verbatim comparison against exported JSON & checking AdminCard/StudentCard isolation...');
{
  assert.strictEqual(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements.length, exportedConfig.elements.length);
  for (let i = 0; i < exportedConfig.elements.length; i++) {
    assert.deepStrictEqual(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements[i], exportedConfig.elements[i]);
  }
  assert.deepStrictEqual(
    DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.designMarginsMm,
    exportedConfig.designMarginsMm
  );
  assert.strictEqual(
    DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.headerHeightPercent,
    exportedConfig.headerHeightPercent
  );
  assert.strictEqual(
    DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.footerHeightPercent,
    exportedConfig.footerHeightPercent
  );
  assert.strictEqual(
    DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.tableHeaderBgColor,
    exportedConfig.tableHeaderBgColor
  );
  assert.strictEqual(
    DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.tableHeaderTextColor,
    exportedConfig.tableHeaderTextColor
  );
  assert.deepStrictEqual(DEFAULT_TEACHER_GRADE_RECORD_COLUMNS, exportedConfig.tableConfig.columns);
  assert.deepStrictEqual(
    DEFAULT_TEACHER_GRADE_RECORD_VISIBLE_COLUMNS,
    exportedConfig.tableConfig.visibleGradeColumns
  );

  // tableConfig matches exported JSON verbatim aside from our default 14mm uniform width tracker
  const { uniformGradeColumnWidthMm, ...tableWithoutUniform } =
    DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.tableConfig!;
  assert.strictEqual(uniformGradeColumnWidthMm, 14);
  assert.deepStrictEqual(tableWithoutUniform, exportedConfig.tableConfig);
  assert.strictEqual(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.version, exportedConfig.version);

  // Verify Reports StudentCard & AdminCard defaults match their own adopted templates
  assert.strictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.elements.length, 12);
  assert.strictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.tableHeaderBgColor, '#e3f8f3');
  assert.strictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.elements.length, 7);
  assert.strictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.tableHeaderBgColor, '#ffffff');
  assert.strictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.tableConfig?.columns?.length, 10);
}

// 3. Dynamic tokens resolution inside new default template
console.log('Test 3: Dynamic token resolution (academicYear, className, schoolName, directorName)...');
{
  const mockSettings: AppSettings = {
    schoolName: 'متوسطة النور للبنين',
    directorName: 'أ. محمد جاسم',
    examCommitteeHead: 'أ. كريم علي',
    city: 'بغداد',
    roundingRule: 'standard',
    maxScoreDefault: 100,
    passScoreDefault: 50,
    confirmPreviousTermEdits: true,
    theme: 'light',
    numeralStyle: 'western',
  };
  const ctx = {
    academicYearName: '2026-2027',
    className: 'الثاني المتوسط',
    sectionName: 'أ',
    subjectName: 'الرياضيات',
    studentCount: 32,
    maxScore: 100,
    pageNumber: 1,
    totalPages: 1,
    settings: mockSettings,
  };

  const titleText = resolveTeacherRecordTextWithTokens(
    DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements[0].text!,
    ctx
  );
  const classText = resolveTeacherRecordTextWithTokens(
    DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements[1].text!,
    ctx
  );
  const schoolText = resolveTeacherRecordTextWithTokens(
    DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements[2].text!,
    ctx
  );
  const directorText = resolveTeacherRecordTextWithTokens(
    DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements[3].text!,
    ctx
  );

  assert.ok(titleText.includes('( 2026-2027 )'));
  assert.ok(classText.includes('الصف: الثاني المتوسط'));
  assert.ok(schoolText.includes('ادارة\nمتوسطة النور للبنين'));
  assert.ok(directorText.includes('أ. محمد جاسم\nمدير المدرسة'));
}

// 4. No hardcoded embeddedSchoolLogo & current settings.schoolLogo compatibility
console.log('Test 4: No hardcoded embeddedSchoolLogo & live settings.schoolLogo rendering on logo element...');
{
  const serializedDefault = JSON.stringify(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE);
  assert.ok(
    !serializedDefault.includes('data:image/'),
    'Default template must NEVER embed sample image data from exported JSON'
  );
  assert.ok(
    !('embeddedSchoolLogo' in DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE),
    'Default template must not attach embeddedSchoolLogo'
  );
  assert.strictEqual(
    DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements.some((e) => e.type === 'logo'),
    false,
    'Exported template has 0 logo elements by default'
  );

  // If user adds a logo element, it uses settings.schoolLogo cleanly without altering other elements
  const withLogo: TeacherGradeRecordTemplateConfig = {
    ...DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
    elements: [
      ...DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements,
      {
        id: 'tgr-user-logo',
        type: 'logo',
        zone: 'header',
        x: 45,
        y: 1,
        width: 8,
        height: 6,
        zIndex: 9,
        visible: true,
        preserveAspectRatio: true,
      },
    ],
  };
  const customLogoData = 'data:image/png;base64,CUSTOM_USER_SCHOOL_LOGO';
  const metrics = resolveTeacherGradeRecordTableMetrics(withLogo, 'A4', 'portrait');
  const slices = paginateTeacherGradeRecordRows([], withLogo, metrics);
  const htmlWithLogo = ReactDOMServer.renderToStaticMarkup(
    React.createElement(TeacherGradeRecordCanvas, {
      config: withLogo,
      pageSlice: slices[0],
      tableMetrics: metrics,
      academicYearName: '2026-2027',
      className: 'الأول المتوسط',
      sectionName: 'أ',
      subjectName: 'الفيزياء',
      totalStudentCount: 0,
      maxScore: 100,
      settings: {
        schoolName: 'مدرسة الاختبار',
        directorName: 'المدير',
        examCommitteeHead: 'اللجنة',
        city: 'بغداد',
        passScoreDefault: 50,
        maxScoreDefault: 100,
        confirmPreviousTermEdits: false,
        roundingRule: 'standard',
        numeralStyle: 'western',
        theme: 'light',
        schoolLogo: customLogoData,
      },
      paperSize: 'A4',
      orientation: 'portrait',
      gradesLoaded: true,
    })
  );
  assert.ok(htmlWithLogo.includes(customLogoData), 'User-added logo element must render settings.schoolLogo');
  assert.ok(!htmlWithLogo.includes('iVBORw0KGgoAAAANSUhEUgAAAWg'), 'Must never leak exported sample logo');
}

// 5. Fonts preservation ('Times New Roman' & 'Arial') across Canvas, Print HTML & Electron sanitizer
console.log('Test 5: Times New Roman & Arial font preservation across Canvas & Print HTML...');
{
  assert.strictEqual(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements[0].fontFamily, 'Times New Roman');
  assert.strictEqual(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements[1].fontFamily, 'Times New Roman');
  assert.strictEqual(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements[2].fontFamily, 'Arial');
  assert.strictEqual(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements[3].fontFamily, 'Arial');
  assert.strictEqual(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements[4].fontFamily, 'Times New Roman');
  assert.strictEqual(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.tableConfig?.tableFontFamily, 'Times New Roman');

  assert.ok(buildElementFontFamilyCss('Times New Roman').includes('"Times New Roman"'));
  assert.ok(buildElementFontFamilyCss('Arial').includes('"Arial"'));

  const metrics = resolveTeacherGradeRecordTableMetrics(
    DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
    'A4',
    'portrait'
  );
  const slices = paginateTeacherGradeRecordRows([], DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE, metrics);
  const canvasHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(TeacherGradeRecordCanvas, {
      config: DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
      pageSlice: slices[0],
      tableMetrics: metrics,
      academicYearName: '2026-2027',
      className: 'الأول المتوسط',
      settings: {
        schoolName: 'ثانوية بغداد',
        directorName: 'أ. علي',
        examCommitteeHead: 'اللجنة',
        city: 'بغداد',
        passScoreDefault: 50,
        maxScoreDefault: 100,
        confirmPreviousTermEdits: false,
        roundingRule: 'standard',
        numeralStyle: 'western',
        theme: 'light',
      },
      paperSize: 'A4',
      orientation: 'portrait',
    })
  );
  assert.ok(canvasHtml.includes('Times New Roman'), 'Canvas HTML must preserve Times New Roman');
  assert.ok(canvasHtml.includes('Arial'), 'Canvas HTML must preserve Arial');

  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  (globalThis as any).document = dom.window.document;
  (globalThis as any).window = dom.window;
  const wrapper = dom.window.document.createElement('div');
  wrapper.innerHTML = canvasHtml;
  const sheetEl = wrapper.firstElementChild as HTMLElement;
  const isolatedDoc = buildIsolatedReportHtml(sheetEl, true, 'A4');
  assert.ok(isolatedDoc.includes('Times New Roman'));
  assert.ok(isolatedDoc.includes('Arial'));
  const sanitized = sanitizeAndWrapPrintHtml(isolatedDoc, { isRtl: true });
  assert.ok(sanitized.includes('Times New Roman'));
  assert.ok(sanitized.includes('Arial'));
}

// 6. Edit, save, close & reopen persistence
console.log('Test 6: Edit, save & reopen persistence for TeacherGradeRecord template...');
{
  globalThis.localStorage.clear();
  const engine = new LocalStorageEngine();
  const base = engine.getTeacherGradeRecordTemplate();
  const edited: TeacherGradeRecordTemplateConfig = {
    ...base,
    tableHeaderBgColor: '#DDEEFF',
    elements: base.elements.map((el) =>
      el.id === 'tgr-el-1796996579615' ? { ...el, text: 'توقيع المدرس الأول' } : el
    ),
  };
  const saveRes = await engine.saveTeacherGradeRecordTemplate(edited);
  assert.strictEqual(saveRes.success, true);

  const reopened = new LocalStorageEngine().getTeacherGradeRecordTemplate();
  assert.strictEqual(reopened.tableHeaderBgColor, '#DDEEFF');
  assert.strictEqual(
    reopened.elements.find((el) => el.id === 'tgr-el-1796996579615')?.text,
    'توقيع المدرس الأول'
  );
}

// 7. Upgrade preservation of existing custom templates (both modified 11-col and legacy 8-col)
console.log('Test 7: Existing user-saved custom templates preserved without overwrite on upgrade...');
{
  // Reopened engine from Test 6 retains customized template
  const preserved = new LocalStorageEngine().getTeacherGradeRecordTemplate();
  assert.strictEqual(preserved.tableHeaderBgColor, '#DDEEFF');

  // Legacy 8-column user template saved prior to new default must retain its 8 columns & custom text
  const legacyUserTemplate: TeacherGradeRecordTemplateConfig = {
    elements: [
      {
        id: 'legacy-el-1',
        type: 'text',
        zone: 'header',
        x: 10,
        y: 2,
        width: 50,
        height: 8,
        zIndex: 1,
        visible: true,
        text: 'قالب مستخدم قديم مخصص',
        fontFamily: 'Cairo',
        fontSize: 12,
        fontWeight: 'bold',
        fontColor: '#000000',
        textAlign: 'center',
      },
    ],
    designMarginsMm: { top: 8, right: 8, bottom: 8, left: 8 },
    headerHeightPercent: 20,
    footerHeightPercent: 12,
    tableHeaderBgColor: '#ABCDEF',
    tableHeaderTextColor: '#111111',
    tableConfig: {
      columns: DEFAULT_TEACHER_GRADE_RECORD_COLUMNS.slice(0, 8).map((c) => ({
        ...c,
        isVerticalHeader: false,
        verticalHeaderDirection: undefined,
      })),
      visibleGradeColumns: {
        term1: true,
        midterm: true,
        term2: true,
        yearly: true,
        finalExam: true,
        final: true,
        makeup: false,
        finalAfterMakeup: false,
        notes: false,
      },
      tableWidthPercent: 95,
      tableHorizontalAlign: 'right',
      headerRowHeightMm: 14,
      headerTextWrap: true,
      verticalHeaderDirection: 'normal',
      tableFontFamily: 'Cairo',
      tableBaseFontSizePt: 10,
      headerFontSizePt: 9,
      bodyRowHeightMode: 'uniform',
      uniformRowHeightMm: 7,
      showStatusTones: true,
    },
    version: 1,
  };
  await db.saveTeacherGradeRecordTemplate(legacyUserTemplate);
  const reloadedLegacy = new LocalStorageEngine().getTeacherGradeRecordTemplate();
  assert.strictEqual(reloadedLegacy.elements.length, 1);
  assert.strictEqual(reloadedLegacy.elements[0].id, 'legacy-el-1');
  assert.strictEqual(reloadedLegacy.tableHeaderBgColor, '#ABCDEF');
  assert.strictEqual(reloadedLegacy.tableConfig?.columns.length, 8);
  assert.strictEqual(reloadedLegacy.tableConfig?.verticalHeaderDirection, 'normal');
  assert.strictEqual(reloadedLegacy.tableConfig?.tableFontFamily, 'Cairo');
}

// 8. Reset restores exact new default template without touching AdminCard or StudentCard
console.log('Test 8: Reset restores new default template & leaves AdminCard/StudentCard intact...');
{
  const adminBefore = db.getAdminCardTemplate();
  const studentBefore = db.getStudentCardTemplate();

  const resetCfg = await db.resetTeacherGradeRecordTemplate();
  assert.strictEqual(resetCfg.elements.length, 5);
  assert.strictEqual(resetCfg.headerHeightPercent, 8);
  assert.strictEqual(resetCfg.footerHeightPercent, 6);
  assert.deepStrictEqual(resetCfg.designMarginsMm, { top: 2, right: 6, bottom: 2, left: 6 });
  assert.strictEqual(resetCfg.tableConfig?.columns.length, 11);
  assert.strictEqual(resetCfg.tableConfig?.uniformGradeColumnWidthMm, 14);
  assert.strictEqual(resetCfg.tableConfig?.tableFontFamily, 'Times New Roman');
  assert.strictEqual(resetCfg.tableConfig?.verticalHeaderDirection, 'opposite');

  assert.deepStrictEqual(db.getAdminCardTemplate().elements, adminBefore.elements);
  assert.deepStrictEqual(db.getStudentCardTemplate().elements, studentBefore.elements);
}

// 9. Export / Import roundtrip parity & paperHint A4 portrait
console.log('Test 9: Export & re-import payload parity with A4 portrait paperHint...');
{
  const exported = {
    appType: 'school-grades-manager-teacher-grade-record-template',
    formatVersion: 1,
    paperHint: { paperSize: 'A4', orientation: 'portrait' },
    requiredFonts: ['Times New Roman', 'Arial'],
    templateConfig: normalizeTeacherGradeRecordTemplate(db.getTeacherGradeRecordTemplate()),
  };
  const roundtrip = JSON.parse(JSON.stringify(exported));
  const imported = normalizeTeacherGradeRecordTemplate(roundtrip.templateConfig);
  assert.strictEqual(roundtrip.appType, 'school-grades-manager-teacher-grade-record-template');
  assert.strictEqual(roundtrip.paperHint.paperSize, 'A4');
  assert.strictEqual(roundtrip.paperHint.orientation, 'portrait');
  assert.deepStrictEqual(roundtrip.requiredFonts, ['Times New Roman', 'Arial']);
  assert.strictEqual(imported.elements.length, 5);
  assert.strictEqual(imported.tableConfig?.columns.length, 11);
  assert.strictEqual(imported.tableConfig?.uniformGradeColumnWidthMm, 14);
}

// 10. Unified (14mm default) + independent column widths + View/Canvas parity
console.log('Test 10: Unified (14mm default) & independent column width controls with A4 portrait Canvas/View...');
{
  let cfg = normalizeTeacherGradeRecordTemplate(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE);
  assert.strictEqual(DEFAULT_TEACHER_RECORD_UNIFORM_GRADE_COLUMN_WIDTH_MM, 14);
  assert.strictEqual(cfg.tableConfig?.uniformGradeColumnWidthMm, 14);

  // Unified change applies to all 8 grade columns, leaving index (10), studentName (76), notes (28.5) intact
  cfg = applyUnifiedTeacherGradeRecordColumnWidth(cfg, 16);
  assert.strictEqual(cfg.tableConfig?.uniformGradeColumnWidthMm, 16);
  assert.strictEqual(cfg.tableConfig?.columns.find((c) => c.key === 'index')?.widthMm, 10);
  assert.strictEqual(cfg.tableConfig?.columns.find((c) => c.key === 'studentName')?.widthMm, 76);
  assert.strictEqual(cfg.tableConfig?.columns.find((c) => c.key === 'notes')?.widthMm, 28.5);
  assert.strictEqual(cfg.tableConfig?.columns.find((c) => c.key === 'term1')?.widthMm, 16);
  assert.strictEqual(cfg.tableConfig?.columns.find((c) => c.key === 'makeup')?.widthMm, 16);

  // Independent change overrides one column without altering others
  cfg = setIndependentTeacherGradeRecordColumnWidth(cfg, 'yearly', 22);
  assert.strictEqual(cfg.tableConfig?.columns.find((c) => c.key === 'yearly')?.widthMm, 22);
  assert.strictEqual(cfg.tableConfig?.columns.find((c) => c.key === 'term1')?.widthMm, 16);

  // Verify TeacherGradeRecordView renders cleanly with default A4 portrait & 11 columns
  globalThis.localStorage.clear();
  await db.resetTeacherGradeRecordTemplate();
  const sampleSettings: AppSettings = {
    schoolName: 'ثانوية النموذج',
    city: 'بغداد',
    directorName: 'المدير',
    examCommitteeHead: 'رئيس اللجنة',
    passScoreDefault: 50,
    maxScoreDefault: 100,
    confirmPreviousTermEdits: false,
    roundingRule: 'standard',
    numeralStyle: 'western',
    theme: 'light',
  };
  const sampleYear: AcademicYear = { id: 'yr-1', name: '2026-2027', isCurrent: true };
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
  const sampleStudent: Student = {
    id: 'stu-1',
    name: 'زينب علي حسن',
    seatNumber: 1,
    classId: 'cls-1',
    sectionId: 'sec-1',
    academicYearId: 'yr-1',
    status: 'regular',
  };

  const viewHtml = ReactDOMServer.renderToStaticMarkup(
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
  assert.ok(viewHtml.includes('11 / 11'), 'Ledger view must show 11 / 11 visible columns by default');
}

console.log('✅ All 10 Teacher Grade Record default template, A4 portrait, font & compatibility tests PASSED!');
process.exit(0);
