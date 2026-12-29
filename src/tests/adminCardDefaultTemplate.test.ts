import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

// Ensure browser-like globals exist in Node test runner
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
  DEFAULT_ADMIN_CARD_TEMPLATE,
  DEFAULT_ADMIN_CARD_COLUMNS,
  DEFAULT_ADMIN_SCHOOL_NAME_ELEMENT_ID,
  DEFAULT_ADMIN_SCHOOL_NAME_TEXT,
} = await import('../constants/defaultAdminCardTemplate');
const { DEFAULT_STUDENT_CARD_TEMPLATE } = await import('../constants/defaultStudentCardTemplate');
const { db, LocalStorageEngine } = await import('../services/storage');
const { buildElementFontFamilyCss } = await import('../services/fontService');
const { buildIsolatedReportHtml } = await import('../services/printService');
const {
  resolveStudentCardDynamicValue,
  resolveTextWithDynamicTokens,
  resolveStudentCardTableRows,
  resolveColumnCellValue,
} = await import('../components/Reports/StudentCardCanvas');

import type { Student, Subject, GradeRecord, AppSettings, StudentCardTemplateConfig } from '../types';

console.log('--- Running Admin Grade Card Default Template, Paper Size, Fonts & Compatibility Tests ---');

const rawExportedJson = JSON.parse(
  fs.readFileSync(
    path.join(process.cwd(), 'public/assets/aistudio/admin-grade-card-template-2026-12-29_a89769d9.json'),
    'utf-8'
  )
);
const exportedConfig = rawExportedJson.templateConfig;

// 1. Auto-loading default AdminCard template when no saved template exists (LocalStorage + SQLite)
console.log('Test 1: Auto-loading default AdminCard template on fresh startup without mutating stored state...');
{
  globalThis.localStorage.clear();
  const freshEngine = new LocalStorageEngine();
  const loaded = freshEngine.getAdminCardTemplate();

  assert.strictEqual(loaded.elements.length, 7, 'Default admin card must have 7 elements');
  assert.strictEqual(loaded.headerHeightPercent, 11.5);
  assert.strictEqual(loaded.footerHeightPercent, 11.5);
  assert.deepStrictEqual(loaded.designMarginsMm, { top: 5, right: 20, bottom: 5, left: 20 });
  assert.strictEqual(loaded.tableHeaderBgColor, '#ffffff');
  assert.strictEqual(loaded.tableHeaderTextColor, '#0F172A');
  assert.strictEqual(loaded.tableConfig?.bodyRowHeightMode, 'uniform');
  assert.strictEqual(loaded.tableConfig?.uniformRowHeightMm, 10.5);
  assert.strictEqual(loaded.tableConfig?.headerRowHeightMm, 25.5);
  assert.strictEqual(loaded.tableConfig?.headerFontSizePt, 13);
  assert.strictEqual(loaded.tableConfig?.tableFontFamily, 'Times New Roman');
  assert.strictEqual(loaded.tableConfig?.tableBaseFontSizePt, 12);
  assert.strictEqual(loaded.tableConfig?.subjectFontSizePt, 15);
  assert.strictEqual(loaded.tableConfig?.verticalHeaderDirection, 'opposite');
  assert.strictEqual(loaded.tableConfig?.subjectTextAlign, 'left');
  assert.strictEqual(loaded.tableConfig?.subjectSpacingEnabled, true);
  assert.strictEqual(loaded.tableConfig?.subjectSpacingMode, 'after');
  assert.strictEqual(loaded.tableConfig?.subjectSpacingCm, 0.25);
  assert.strictEqual(loaded.tableConfig?.columns?.length, 10);
  assert.strictEqual(loaded.tableConfig?.columns?.[0]?.label, 'الــــــدروس');
  assert.strictEqual(loaded.tableConfig?.columns?.[0]?.widthMm, 38);
  assert.strictEqual(loaded.tableConfig?.columns?.[9]?.widthMm, 42);
  // Ensure reading default template did not falsely persist it as customized
  assert.strictEqual(freshEngine.getState().adminCardTemplate, undefined);

  // Verify SQLite stores null when uncustomized
  process.env.NODE_ENV = 'test';
  await electronDb._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data-admin-default');
  if (fs.existsSync(testDataDir)) fs.rmSync(testDataDir, { recursive: true, force: true });
  fs.mkdirSync(testDataDir, { recursive: true });
  const prevCwd = process.cwd();
  process.chdir(testDataDir);
  try {
    electronDb._reopenDb();
    await electronDb.initDb();
    const rawSqlRow = await electronDb.get(
      "SELECT value FROM settings WHERE key = 'admin_card_template'"
    );
    assert.strictEqual(rawSqlRow, null, 'Fresh SQLite database has no saved admin_card_template row');
    await electronDb._closeDb();
  } finally {
    process.chdir(prevCwd);
    if (fs.existsSync(testDataDir)) fs.rmSync(testDataDir, { recursive: true, force: true });
  }
}

// 2. Verbatim comparison with exported AdminCard reference JSON & strict isolation from StudentCard (Reports)
console.log('Test 2: Verbatim comparison against exported JSON & checking Reports StudentCard isolation...');
{
  assert.strictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.elements.length, exportedConfig.elements.length);
  for (let i = 0; i < exportedConfig.elements.length; i++) {
    assert.deepStrictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.elements[i], exportedConfig.elements[i]);
  }
  assert.deepStrictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.designMarginsMm, exportedConfig.designMarginsMm);
  assert.strictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.headerHeightPercent, exportedConfig.headerHeightPercent);
  assert.strictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.footerHeightPercent, exportedConfig.footerHeightPercent);
  assert.strictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.tableHeaderBgColor, exportedConfig.tableHeaderBgColor);
  assert.strictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.tableHeaderTextColor, exportedConfig.tableHeaderTextColor);
  assert.deepStrictEqual(DEFAULT_ADMIN_CARD_COLUMNS, exportedConfig.tableConfig.columns);

  const expectedTableConfigWithoutDummyRows = {
    ...exportedConfig.tableConfig,
    result1stRoundTypography: {
      fontFamily: null,
      fontSizePt: null,
      fontStyle: 'bold',
      textColor: '#0F172A',
    },
    result2ndRoundTypography: {
      fontFamily: null,
      fontSizePt: null,
      fontStyle: 'bold',
      textColor: '#0F172A',
    },
  };
  delete expectedTableConfigWithoutDummyRows.rows;
  delete expectedTableConfigWithoutDummyRows.rowsScopeClassId;
  assert.deepStrictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.tableConfig, expectedTableConfigWithoutDummyRows);
  assert.notStrictEqual(
    DEFAULT_ADMIN_CARD_TEMPLATE.tableConfig?.result1stRoundTypography,
    DEFAULT_ADMIN_CARD_TEMPLATE.tableConfig?.result2ndRoundTypography,
    'Result round typography configs must be independent objects'
  );

  assert.strictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.version, exportedConfig.version);
  assert.strictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.lastUpdated, exportedConfig.lastUpdated);
  assert.strictEqual(
    DEFAULT_ADMIN_CARD_TEMPLATE.elements.find((e) => e.id === DEFAULT_ADMIN_SCHOOL_NAME_ELEMENT_ID)?.text,
    DEFAULT_ADMIN_SCHOOL_NAME_TEXT
  );

  // Verify Reports StudentCard default matches its own adopted template
  assert.strictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.elements.length, 12);
  assert.strictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.elements[0].fontFamily, 'Zahra Arabic');
  assert.strictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.tableHeaderBgColor, '#e3f8f3');
  assert.strictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.headerHeightPercent, 13.5);
  assert.strictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.footerHeightPercent, 12.5);
}

// 3. Modifying elements/settings and saving
console.log('Test 3: Editing default AdminCard template elements/settings & saving...');
{
  globalThis.localStorage.clear();
  const engine = new LocalStorageEngine();
  const current = engine.getAdminCardTemplate();
  const modified: StudentCardTemplateConfig = {
    ...current,
    tableHeaderBgColor: '#F1F5F9',
    elements: current.elements.map((el) =>
      el.id === 'sc-txt-1796843174093-1671' ? { ...el, text: 'درجة السلوك المعدلة' } : el
    ),
  };
  const saveRes = await engine.saveAdminCardTemplate(modified);
  assert.strictEqual(saveRes.success, true);

  const reloadedSame = engine.getAdminCardTemplate();
  assert.strictEqual(reloadedSame.tableHeaderBgColor, '#F1F5F9');
  assert.strictEqual(
    reloadedSame.elements.find((e) => e.id === 'sc-txt-1796843174093-1671')?.text,
    'درجة السلوك المعدلة'
  );
}

// 4. Exporting and re-importing template structure & A4 portrait paperHint
console.log('Test 4: Export & re-import payload structure with A4 portrait paperHint...');
{
  const payload = {
    appType: 'school-grades-manager-admin-card-template',
    formatVersion: 1,
    paperHint: { paperSize: 'A4', orientation: 'portrait' },
    requiredFonts: ['Times New Roman'],
    templateConfig: JSON.parse(JSON.stringify(db.getAdminCardTemplate())),
  };
  const roundtripped = JSON.parse(JSON.stringify(payload));
  assert.strictEqual(roundtripped.appType, 'school-grades-manager-admin-card-template');
  assert.strictEqual(roundtripped.paperHint.paperSize, 'A4');
  assert.strictEqual(roundtripped.paperHint.orientation, 'portrait');
  assert.strictEqual(roundtripped.requiredFonts[0], 'Times New Roman');
  assert.strictEqual(roundtripped.templateConfig.elements.length, 7);
  assert.strictEqual(roundtripped.templateConfig.tableConfig.columns.length, 10);
  assert.strictEqual(roundtripped.templateConfig.tableConfig.subjectTextAlign, 'left');
  assert.strictEqual(roundtripped.templateConfig.tableConfig.verticalHeaderDirection, 'opposite');
}

// 5. Preserving existing user-saved custom template across reloads / app updates
console.log('Test 5: Existing user-saved custom AdminCard template preserved across reloads (no overwrite)...');
{
  // memStore still contains the customized template saved in Test 3
  const restartedEngine = new LocalStorageEngine();
  const preserved = restartedEngine.getAdminCardTemplate();
  assert.strictEqual(preserved.tableHeaderBgColor, '#F1F5F9');
  assert.strictEqual(
    preserved.elements.find((e) => e.id === 'sc-txt-1796843174093-1671')?.text,
    'درجة السلوك المعدلة'
  );

  // Even if a user deliberately removed admin-header-school-name in a custom template, getAdminCardTemplate must NOT forcibly re-insert it
  const customWithoutSchoolName: StudentCardTemplateConfig = {
    ...DEFAULT_ADMIN_CARD_TEMPLATE,
    tableHeaderBgColor: '#223344',
    elements: [
      {
        id: 'user-custom-admin-el',
        type: 'text',
        zone: 'header',
        x: 10,
        y: 2,
        width: 40,
        height: 8,
        zIndex: 1,
        visible: true,
        text: 'تصميم إداري مخصص بالكامل',
        fontFamily: 'Cairo',
        fontSize: 12,
        fontWeight: 'bold',
        fontColor: '#000000',
        textAlign: 'center',
      },
    ],
  };
  await restartedEngine.saveAdminCardTemplate(customWithoutSchoolName);
  const reloadedCustom = new LocalStorageEngine().getAdminCardTemplate();
  assert.strictEqual(reloadedCustom.elements.length, 1);
  assert.strictEqual(reloadedCustom.elements[0].id, 'user-custom-admin-el');
  assert.strictEqual(reloadedCustom.tableHeaderBgColor, '#223344');

  // Verify SQLite persistence across close & reopen
  process.env.NODE_ENV = 'test';
  await electronDb._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data-admin-sql');
  if (fs.existsSync(testDataDir)) fs.rmSync(testDataDir, { recursive: true, force: true });
  fs.mkdirSync(testDataDir, { recursive: true });
  const prevCwd = process.cwd();
  process.chdir(testDataDir);
  try {
    electronDb._reopenDb();
    await electronDb.initDb();
    await electronDb.saveSettings('admin_card_template', customWithoutSchoolName);
    await electronDb._closeDb();
    electronDb._reopenDb();
    await electronDb.initDb();
    const sqlRow = await electronDb.get("SELECT value FROM settings WHERE key = 'admin_card_template'");
    const parsedSql = JSON.parse(sqlRow.value);
    assert.strictEqual(parsedSql.tableHeaderBgColor, '#223344');
    assert.strictEqual(parsedSql.elements.length, 1);
    assert.strictEqual(parsedSql.elements[0].id, 'user-custom-admin-el');
    await electronDb._closeDb();
  } finally {
    process.chdir(prevCwd);
    if (fs.existsSync(testDataDir)) fs.rmSync(testDataDir, { recursive: true, force: true });
  }
}

// 6. Reset template restores new DEFAULT_ADMIN_CARD_TEMPLATE
console.log('Test 6: Reset template restores new DEFAULT_ADMIN_CARD_TEMPLATE...');
{
  const engine = new LocalStorageEngine();
  const resetResult = await engine.resetAdminCardTemplate();
  assert.strictEqual(resetResult.elements.length, 7);
  assert.strictEqual(resetResult.tableHeaderBgColor, '#ffffff');
  assert.strictEqual(resetResult.headerHeightPercent, 11.5);
  assert.strictEqual(resetResult.footerHeightPercent, 11.5);
  assert.deepStrictEqual(resetResult.designMarginsMm, { top: 5, right: 20, bottom: 5, left: 20 });
  assert.strictEqual(resetResult.tableConfig?.tableFontFamily, 'Times New Roman');
  assert.strictEqual(resetResult.tableConfig?.subjectTextAlign, 'left');
  assert.strictEqual(resetResult.tableConfig?.subjectSpacingEnabled, true);
  assert.strictEqual(resetResult.tableConfig?.subjectSpacingCm, 0.25);
  assert.strictEqual(resetResult.tableConfig?.verticalHeaderDirection, 'opposite');
  assert.strictEqual(resetResult.tableConfig?.columns?.length, 10);

  const afterReload = new LocalStorageEngine().getAdminCardTemplate();
  assert.strictEqual(afterReload.elements.length, 7);
  assert.strictEqual(afterReload.tableHeaderBgColor, '#ffffff');
}

// 7. Subjects & grades table compatibility across arbitrary classes + makeup columns
console.log('Test 7: Active class subjects & grades resolve cleanly across arbitrary classes...');
{
  const classXSubjects: Subject[] = [
    { id: 'sub-x-1', classId: 'cls-x', name: 'التربية الإسلامية', order: 1, maxScore: 100, passScore: 50 },
    { id: 'sub-x-2', classId: 'cls-x', name: 'اللغة العربية', order: 2, maxScore: 100, passScore: 50 },
    { id: 'sub-x-3', classId: 'cls-x', name: 'الجغرافية', order: 3, maxScore: 100, passScore: 50 },
  ];
  const sampleGrade: GradeRecord = {
    id: 'g-1',
    academicYearId: 'y1',
    classId: 'cls-x',
    sectionId: 'sec-1',
    studentId: 'stu-1',
    subjectId: 'sub-x-2',
    term1Score: 72,
    midtermScore: 68,
    term2Score: 76,
    termYearlyScore: 72,
    finalExamScore: 44,
    finalScore: 58,
    secondRoundScore: 80,
    secondRoundFinalScore: 76,
    lastUpdated: new Date().toISOString(),
  };

  const resolvedDefault = resolveStudentCardTableRows(
    DEFAULT_ADMIN_CARD_TEMPLATE,
    classXSubjects,
    'cls-x'
  );
  assert.strictEqual(resolvedDefault.length, 3);
  assert.deepStrictEqual(
    resolvedDefault.map((r) => r.subject?.name),
    ['التربية الإسلامية', 'اللغة العربية', 'الجغرافية']
  );

  // Verify 10-column mapping including makeup and finalAfterMakeup
  assert.strictEqual(
    resolveColumnCellValue('makeup', classXSubjects[1], sampleGrade, '', true, 'western'),
    '80'
  );
  assert.strictEqual(
    resolveColumnCellValue('finalAfterMakeup', classXSubjects[1], sampleGrade, '', true, 'western'),
    '76'
  );

  // Verify if a user manually imports the raw exported JSON with rowsScopeClassId="cls-1796761807919-408",
  // another school class ("cls-x") still gets all its own subjects + grades without being replaced by dummy rows
  const importedRawRows = resolveStudentCardTableRows(exportedConfig, classXSubjects, 'cls-x');
  assert.strictEqual(
    importedRawRows.filter((r) => r.rowType === 'subject').length,
    3,
    'Other school classes must render their actual subjects even when raw exported JSON is imported'
  );
  assert.deepStrictEqual(
    importedRawRows.filter((r) => r.rowType === 'subject').map((r) => r.subject?.id),
    ['sub-x-1', 'sub-x-2', 'sub-x-3']
  );

  // Verify empty school (no active class id, no subjects) with raw exported JSON does NOT inject phantom dummy subjects
  const emptySchoolRows = resolveStudentCardTableRows(exportedConfig, [], '');
  assert.strictEqual(
    emptySchoolRows.filter((r) => r.rowType === 'subject').length,
    0,
    'Empty school with no classId must not inject sample exported subjects'
  );
}

// 8. Dynamic tokens (`adminSequence`, `academicYear`, `studentName`, `className`, `sectionName`, `registrationNumber`, `directorName`) & no sample logo
console.log('Test 8: Dynamic token resolution, strict adminSequence behavior & no hardcoded sample logo...');
{
  const mockStudent: Student = {
    id: 'stu-admin-1',
    academicYearId: 'y1',
    classId: 'c1',
    sectionId: 'sec1',
    name: 'مصطفى قاسم حسن',
    seatNumber: 88,
    registrationNumber: '4512',
    status: 'regular',
  };
  const mockSettings: AppSettings = {
    schoolName: 'اعدادية داقوق للبنين',
    directorName: 'أ. علي حسين',
    examCommitteeHead: 'لجنة الامتحانات',
    city: 'كركوك',
    roundingRule: 'standard',
    maxScoreDefault: 100,
    passScoreDefault: 50,
    confirmPreviousTermEdits: true,
    theme: 'light',
    numeralStyle: 'western',
  };

  const titleEl = DEFAULT_ADMIN_CARD_TEMPLATE.elements.find(
    (e) => e.id === 'sc-txt-1796830669148-4035'
  );
  const infoEl = DEFAULT_ADMIN_CARD_TEMPLATE.elements.find(
    (e) => e.id === 'sc-txt-1796831355378-9086'
  );
  const directorNameEl = DEFAULT_ADMIN_CARD_TEMPLATE.elements.find(
    (e) => e.id === 'sc-tex-1798551314204-3884'
  );
  const directorTitleEl = DEFAULT_ADMIN_CARD_TEMPLATE.elements.find(
    (e) => e.id === 'sc-tex-1798551346745-7137'
  );
  assert.ok(titleEl?.text && infoEl?.text && directorNameEl?.text && directorTitleEl?.text);

  const ctxWithSeq = {
    student: mockStudent,
    academicYearName: '2026-2027',
    className: 'الرابع العلمي',
    sectionName: 'ب',
    settings: mockSettings,
    adminStudentSequence: 14,
  };
  const resolvedTitle = resolveTextWithDynamicTokens(titleEl!.text!, ctxWithSeq);
  const resolvedInfo = resolveTextWithDynamicTokens(infoEl!.text!, ctxWithSeq);
  const resolvedDirectorName = resolveTextWithDynamicTokens(directorNameEl!.text!, ctxWithSeq);
  const resolvedDirectorTitle = resolveTextWithDynamicTokens(directorTitleEl!.text!, ctxWithSeq);

  assert.ok(resolvedTitle.startsWith('14\n'), `Expected {{adminSequence}} -> 14, got "${resolvedTitle}"`);
  assert.ok(resolvedTitle.includes('2026-2027'));
  assert.ok(resolvedInfo.includes('مصطفى قاسم حسن'));
  assert.ok(resolvedInfo.includes('الرابع العلمي ( ب )'));
  assert.ok(resolvedInfo.includes('( 4512 )'));
  assert.ok(!resolvedInfo.includes('88'), 'Must never display student.seatNumber 88');
  assert.strictEqual(resolvedDirectorName, 'أ. علي حسين');
  assert.strictEqual(resolvedDirectorTitle, 'مدير المدرسة');

  // Without adminStudentSequence, {{adminSequence}} must resolve to '—' and NEVER fall back to seatNumber/registrationNumber
  const ctxNoSeq = { ...ctxWithSeq, adminStudentSequence: undefined };
  assert.strictEqual(resolveStudentCardDynamicValue('adminSequence', ctxNoSeq), '—');
  assert.strictEqual(resolveStudentCardDynamicValue('seatNumber', ctxNoSeq), '—');

  // Verify no logo element or embedded sample logo is stored in DEFAULT_ADMIN_CARD_TEMPLATE
  const serializedDefault = JSON.stringify(DEFAULT_ADMIN_CARD_TEMPLATE);
  assert.ok(!serializedDefault.includes('data:image/'), 'Default AdminCard template must not embed sample image data');
  assert.ok(!('embeddedSchoolLogo' in DEFAULT_ADMIN_CARD_TEMPLATE), 'Must not attach embeddedSchoolLogo property');
}

// 9. Font preservation ('Times New Roman') & Default Paper Size A4 portrait in AdminGradeCardView
console.log('Test 9: Times New Roman preservation, Arabic print fallback, and A4 portrait paper defaults...');
{
  for (const el of DEFAULT_ADMIN_CARD_TEMPLATE.elements) {
    assert.strictEqual(el.fontFamily, 'Times New Roman', `Element ${el.id} must use Times New Roman`);
  }
  assert.strictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.tableConfig?.tableFontFamily, 'Times New Roman');

  const cssStack = buildElementFontFamilyCss('Times New Roman');
  assert.ok(cssStack.includes('"Times New Roman"'), 'CSS stack must prioritize Times New Roman');
  assert.ok(cssStack.includes("'Cairo'"), 'CSS stack must include Arabic fallback Cairo');

  const fakeCard = {
    cloneNode: () => ({
      style: {},
      classList: { remove: () => {} },
      querySelectorAll: () => [],
      outerHTML: '<div style="font-family: &quot;Times New Roman&quot;, Cairo">التربية الإسلامية</div>',
    }),
    querySelectorAll: () => [],
    outerHTML: '<div style="font-family: &quot;Times New Roman&quot;, Cairo">التربية الإسلامية</div>',
  } as any;
  const printHtml = buildIsolatedReportHtml(fakeCard, false, 'A4');
  assert.ok(printHtml.includes('@page'), 'Print HTML must include @page declaration');
  assert.ok(printHtml.includes('Times New Roman'), 'Print HTML must preserve Times New Roman font declarations');
  const wrapped = sanitizeAndWrapPrintHtml(printHtml, { isRtl: true });
  assert.ok(wrapped.includes('Times New Roman'), 'Electron sanitizer must preserve Times New Roman styling');

  // Verify AdminGradeCardView uses A4 portrait default
  const adminViewSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/AdminCard/AdminGradeCardView.tsx'),
    'utf-8'
  );
  assert.ok(
    adminViewSrc.includes("return { paperSize: 'A4', orientation: 'portrait' };"),
    'AdminGradeCardView must default to A4 portrait paper size'
  );
  assert.ok(
    adminViewSrc.includes("size === 'A4' ? 'A4 (افتراضي)' : 'A5'"),
    'AdminGradeCardView must label A4 as default'
  );
  assert.ok(!adminViewSrc.includes('defaultPageSize="A5"'), 'AdminGradeCardView PrintPreviewModal must default to A4');
}

console.log('✅ All 9 Admin Grade Card default template, A4 paper, font & compatibility tests PASSED!');
