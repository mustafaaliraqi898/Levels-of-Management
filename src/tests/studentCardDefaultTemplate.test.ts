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

const { DEFAULT_STUDENT_CARD_TEMPLATE, DEFAULT_STUDENT_CARD_COLUMNS } = await import(
  '../constants/defaultStudentCardTemplate'
);
const { db, LocalStorageEngine, DEFAULT_ADMIN_CARD_TEMPLATE } = await import('../services/storage');
const { BUNDLED_APP_FONTS, getAvailableDeviceFonts } = await import('../services/fontService');
const { buildIsolatedReportHtml } = await import('../services/printService');
const { resolveStudentCardDynamicValue, resolveTextWithDynamicTokens } = await import(
  '../components/Reports/StudentCardCanvas'
);

import type { Student, AppSettings, StudentCardTemplateConfig } from '../types';

const React = (await import('react')).default;
const { renderToStaticMarkup } = await import('react-dom/server');
const { StudentGradeCard } = await import('../components/Reports/StudentGradeCard');
const { DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE } = await import(
  '../constants/defaultTeacherGradeRecordTemplate'
);

console.log('--- Running Student Card Default Template, Font, Logo & Admin Sequence Tests ---');

const rawExportedJson = JSON.parse(
  fs.readFileSync(
    path.join(process.cwd(), 'public/assets/aistudio/student-card-template-2026-12-29_b16df1e8.json'),
    'utf-8'
  )
);
const exportedConfig = rawExportedJson.templateConfig;

// 1. Auto-loading default template when no saved template exists (LocalStorage + SQLite)
console.log('Test 1: Auto-loading default template when no user-saved template exists...');
{
  globalThis.localStorage.clear();
  const freshEngine = new LocalStorageEngine();
  const loaded = freshEngine.getStudentCardTemplate();

  assert.strictEqual(loaded.elements.length, 12, 'Default student card must have 12 elements');
  assert.strictEqual(loaded.headerHeightPercent, 13.5);
  assert.strictEqual(loaded.footerHeightPercent, 12.5);
  assert.deepStrictEqual(loaded.designMarginsMm, { top: 0, right: 3, bottom: 0, left: 3 });
  assert.strictEqual(loaded.tableHeaderBgColor, '#e3f8f3');
  assert.strictEqual(loaded.tableHeaderTextColor, '#0F172A');
  assert.strictEqual(loaded.tableConfig?.subjectTextAlign, 'left');
  assert.strictEqual(loaded.tableConfig?.verticalHeaderDirection, 'opposite');
  assert.strictEqual(loaded.tableConfig?.headerRowHeightMm, 24);
  assert.strictEqual(loaded.tableConfig?.headerTextWrap, true);
  assert.strictEqual(loaded.tableConfig?.columns?.length, 8);
  // Ensure reading default template did not falsely persist it as customized
  assert.strictEqual(freshEngine.getState().studentCardTemplate, undefined);

  // Verify SQLite cleanly stores null/undefined when uncustomized and loads default cleanly
  process.env.NODE_ENV = 'test';
  await electronDb._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data');
  if (fs.existsSync(testDataDir)) fs.rmSync(testDataDir, { recursive: true, force: true });
  fs.mkdirSync(testDataDir, { recursive: true });
  electronDb._reopenDb();
  await electronDb.initDb();
  const rawSqlRow = await electronDb.get(
    "SELECT value FROM settings WHERE key = 'student_card_template'"
  );
  assert.strictEqual(rawSqlRow, null, 'Fresh SQLite database has no saved student_card_template row');
}

// 2. Deep comparison with exported reference JSON & ensuring AdminCard untouched
console.log('Test 2: Comparing DEFAULT_STUDENT_CARD_TEMPLATE against exported JSON & checking AdminCard...');
{
  assert.strictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.elements.length, exportedConfig.elements.length);
  for (let i = 0; i < exportedConfig.elements.length; i++) {
    assert.deepStrictEqual(
      DEFAULT_STUDENT_CARD_TEMPLATE.elements[i],
      exportedConfig.elements[i],
      `Element [${i}] (${exportedConfig.elements[i].id}) must match exported JSON verbatim`
    );
  }
  assert.deepStrictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.designMarginsMm, exportedConfig.designMarginsMm);
  assert.strictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.headerHeightPercent, exportedConfig.headerHeightPercent);
  assert.strictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.footerHeightPercent, exportedConfig.footerHeightPercent);
  assert.strictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.tableHeaderBgColor, exportedConfig.tableHeaderBgColor);
  assert.strictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.tableHeaderTextColor, exportedConfig.tableHeaderTextColor);
  assert.deepStrictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.tableConfig, exportedConfig.tableConfig);
  assert.deepStrictEqual(DEFAULT_STUDENT_CARD_COLUMNS, exportedConfig.tableConfig.columns);
  assert.strictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.version, exportedConfig.version);
  assert.strictEqual(DEFAULT_STUDENT_CARD_TEMPLATE.lastUpdated, rawExportedJson.exportedAt);

  // Verify Admin Card & Teacher Grade Record defaults remain completely separate
  assert.strictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.elements.length, 6);
  assert.strictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.tableHeaderBgColor, '#ffffff');
  assert.strictEqual(DEFAULT_ADMIN_CARD_TEMPLATE.headerHeightPercent, 11.5);
  assert.ok(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE.elements.length > 0);
}

// 3. Modifying elements/settings and saving
console.log('Test 3: Editing default template elements/settings & saving...');
{
  globalThis.localStorage.clear();
  const engine = new LocalStorageEngine();
  const current = engine.getStudentCardTemplate();
  const modified: StudentCardTemplateConfig = {
    ...current,
    tableHeaderBgColor: '#112233',
    elements: current.elements.map((el) =>
      el.id === 'sc-txt-1796849538746-8906' ? { ...el, text: 'توقيع مخصص' } : el
    ),
  };
  const saveRes = await engine.saveStudentCardTemplate(modified);
  assert.strictEqual(saveRes.success, true);

  const reloadedSame = engine.getStudentCardTemplate();
  assert.strictEqual(reloadedSame.tableHeaderBgColor, '#112233');
  assert.strictEqual(
    reloadedSame.elements.find((e) => e.id === 'sc-txt-1796849538746-8906')?.text,
    'توقيع مخصص'
  );
}

// 4. Exporting and re-importing template structure & paperHint
console.log('Test 4: Export & re-import payload structure preservation...');
{
  const payload = {
    appType: 'school-grades-manager-student-card-template',
    formatVersion: 1,
    paperHint: { paperSize: 'A5', orientation: 'portrait' },
    requiredFonts: ['Zahra Arabic', 'Times New Roman', 'Zahra Arabic Bold'],
    templateConfig: JSON.parse(JSON.stringify(db.getStudentCardTemplate())),
  };
  const roundtripped = JSON.parse(JSON.stringify(payload));
  assert.strictEqual(roundtripped.paperHint.paperSize, 'A5');
  assert.strictEqual(roundtripped.paperHint.orientation, 'portrait');
  assert.strictEqual(roundtripped.templateConfig.elements.length, 12);
  assert.strictEqual(roundtripped.templateConfig.tableConfig.subjectTextAlign, 'left');
  assert.strictEqual(roundtripped.templateConfig.tableConfig.verticalHeaderDirection, 'opposite');
}

// 5. Preserving existing user-saved custom template across reloads / app updates
console.log('Test 5: Existing user-saved custom template preserved across reloads...');
{
  // memStore still contains the customized template saved in Test 3
  const restartedEngine = new LocalStorageEngine();
  const preserved = restartedEngine.getStudentCardTemplate();
  assert.strictEqual(preserved.tableHeaderBgColor, '#112233');
  assert.strictEqual(
    preserved.elements.find((e) => e.id === 'sc-txt-1796849538746-8906')?.text,
    'توقيع مخصص'
  );

  // Also test SQLite persistence of a custom template across DB close & reopen
  const customSqlTemplate: StudentCardTemplateConfig = {
    ...DEFAULT_STUDENT_CARD_TEMPLATE,
    tableHeaderBgColor: '#ABCDEF',
    elements: [
      {
        id: 'custom-el-1',
        type: 'text',
        zone: 'header',
        x: 10,
        y: 2,
        width: 40,
        height: 8,
        zIndex: 1,
        visible: true,
        text: 'قالب مخصص محفوظ',
        fontFamily: 'Cairo',
        fontSize: 12,
        fontWeight: 'bold',
        fontColor: '#000000',
        textAlign: 'center',
      },
    ],
  };
  await electronDb.saveSettings('student_card_template', customSqlTemplate);
  await electronDb._closeDb();
  electronDb._reopenDb();
  await electronDb.initDb();
  const sqlRow = await electronDb.get("SELECT value FROM settings WHERE key = 'student_card_template'");
  const parsedSql = JSON.parse(sqlRow.value);
  assert.strictEqual(parsedSql.tableHeaderBgColor, '#ABCDEF');
  assert.strictEqual(parsedSql.elements.length, 1);
  assert.strictEqual(parsedSql.elements[0].id, 'custom-el-1');
}

// 6. Reset template restores DEFAULT_STUDENT_CARD_TEMPLATE
console.log('Test 6: Reset template restores new DEFAULT_STUDENT_CARD_TEMPLATE...');
{
  const engine = new LocalStorageEngine();
  const resetResult = await engine.resetStudentCardTemplate();
  assert.strictEqual(resetResult.elements.length, 12);
  assert.strictEqual(resetResult.tableHeaderBgColor, '#e3f8f3');
  assert.strictEqual(resetResult.headerHeightPercent, 13.5);
  assert.strictEqual(resetResult.footerHeightPercent, 12.5);
  assert.strictEqual(resetResult.tableConfig?.subjectTextAlign, 'left');
  assert.strictEqual(resetResult.tableConfig?.verticalHeaderDirection, 'opposite');

  const afterReload = new LocalStorageEngine().getStudentCardTemplate();
  assert.strictEqual(afterReload.elements.length, 12);
  assert.strictEqual(afterReload.tableHeaderBgColor, '#e3f8f3');
  await electronDb._closeDb();
}

// 7. Zahra Arabic bundled font verification
console.log('Test 7: Zahra Arabic fonts bundled, declared in CSS, fontService, Print HTML & Electron...');
{
  const assetRegular = path.join(process.cwd(), 'src/assets/fonts/ArbFONTS-18618-zahra.arabic.otf');
  const assetBold = path.join(process.cwd(), 'src/assets/fonts/ArbFONTS-18617-zahra.arabic.bold.otf');
  const publicRegular = path.join(process.cwd(), 'public/fonts/ArbFONTS-18618-zahra.arabic.otf');
  const publicBold = path.join(process.cwd(), 'public/fonts/ArbFONTS-18617-zahra.arabic.bold.otf');

  for (const fp of [assetRegular, assetBold, publicRegular, publicBold]) {
    assert.ok(fs.existsSync(fp), `Font file must exist: ${fp}`);
    assert.ok(fs.statSync(fp).size > 20000, `Font file must be non-empty: ${fp}`);
  }

  const indexCss = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf-8');
  assert.ok(indexCss.includes("font-family: 'Zahra Arabic'"), 'index.css must declare @font-face for Zahra Arabic');
  assert.ok(indexCss.includes('ArbFONTS-18618-zahra.arabic.otf'), 'index.css must reference regular OTF');
  assert.ok(indexCss.includes('ArbFONTS-18617-zahra.arabic.bold.otf'), 'index.css must reference bold OTF');

  assert.ok(BUNDLED_APP_FONTS.includes('Zahra Arabic'), 'BUNDLED_APP_FONTS must include Zahra Arabic');
  const offlineFonts = await getAvailableDeviceFonts(true);
  assert.ok(
    offlineFonts.fonts.includes('Zahra Arabic'),
    'getAvailableDeviceFonts must include Zahra Arabic even offline without OS font API'
  );

  const fakeCard = {
    cloneNode: () => ({
      style: {},
      classList: { remove: () => {} },
      querySelectorAll: () => [],
      outerHTML: '<div id="card">اختبار خط زهرة</div>',
    }),
    querySelectorAll: () => [],
    outerHTML: '<div id="card">اختبار خط زهرة</div>',
  } as any;
  const printHtml = buildIsolatedReportHtml(fakeCard, false, 'A5');
  assert.ok(
    printHtml.includes("font-family: 'Zahra Arabic'"),
    'buildIsolatedReportHtml must embed Zahra Arabic @font-face for direct print & PDF'
  );

  // Verify Electron sanitizer preserves @font-face data URLs
  const mainCjs = fs.readFileSync(path.join(process.cwd(), 'electron/main.cjs'), 'utf-8');
  assert.ok(
    mainCjs.includes('getBundledZahraFontStyleTag'),
    'electron/main.cjs must inject bundled Zahra font style tag for packaged offline printing/PDF'
  );
  const sampleHtmlWithFont = `<!DOCTYPE html><html><head><style>@font-face { font-family: 'Zahra Arabic'; src: url('data:font/opentype;base64,AAAA') format('opentype'); }</style></head><body><div style="font-family: 'Zahra Arabic'">مرحبا</div></body></html>`;
  const wrapped = sanitizeAndWrapPrintHtml(sampleHtmlWithFont, { isRtl: true });
  assert.ok(
    wrapped.includes("font-family: 'Zahra Arabic'") && wrapped.includes('data:font/opentype;base64'),
    'Electron print sanitizer must preserve embedded Zahra Arabic @font-face rules'
  );
}

// 8. School logo embedded verbatim & settings.schoolLogo priority
console.log('Test 8: School logo element preserves verbatim embeddedLogoDataUrl & prioritizes settings.schoolLogo...');
{
  const logoEl = DEFAULT_STUDENT_CARD_TEMPLATE.elements.find((el) => el.id === 'sc-logo-1796849272000-6871');
  assert.ok(logoEl, 'Default logo element must exist');
  assert.strictEqual(logoEl!.type, 'logo');
  assert.strictEqual(logoEl!.x, 41);
  assert.strictEqual(logoEl!.y, 0);
  assert.strictEqual(logoEl!.width, 18);
  assert.strictEqual(logoEl!.height, 11.1);
  assert.strictEqual(logoEl!.zIndex, 4);
  assert.strictEqual(logoEl!.preserveAspectRatio, true);
  assert.strictEqual(
    logoEl!.embeddedLogoDataUrl,
    rawExportedJson.embeddedSchoolLogo,
    'Default logo element must preserve embeddedLogoDataUrl verbatim from attached JSON'
  );

  const canvasSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/Reports/StudentCardCanvas.tsx'),
    'utf-8'
  );
  assert.ok(
    canvasSrc.includes('const logoSrc = settings.schoolLogo || el.embeddedLogoDataUrl;'),
    'StudentCardCanvas must prioritize settings.schoolLogo dynamically and fall back to embeddedLogoDataUrl'
  );
}

// 9. Administrative sequence (`التسلسل الإداري`) in Student Card (Reports)
console.log('Test 9: Administrative sequence resolution (strictly adminStudentSequence, no seat/reg fallback)...');
{
  const mockStudent: Student = {
    id: 'stu-test-seq',
    academicYearId: 'y1',
    classId: 'c1',
    sectionId: 'sec1',
    name: 'علي حسن كاظم',
    seatNumber: 42,
    registrationNumber: '9876',
    status: 'regular',
  };
  const mockSettings: AppSettings = {
    schoolName: 'ثانوية النجاح',
    directorName: 'أ. محمد كريم',
    examCommitteeHead: 'لجنة الامتحانات',
    city: 'كركوك',
    roundingRule: 'standard',
    maxScoreDefault: 100,
    passScoreDefault: 50,
    confirmPreviousTermEdits: true,
    theme: 'light',
    numeralStyle: 'western',
  };
  const sequenceElement = DEFAULT_STUDENT_CARD_TEMPLATE.elements.find(
    (el) => el.id === 'sc-txt-1796849289498-7456'
  );
  assert.ok(sequenceElement?.text, 'Student info element sc-txt-1796849289498-7456 must exist');

  // With adminStudentSequence = 105 -> shows 105, NOT seatNumber 42
  const resolvedWithSeq = resolveTextWithDynamicTokens(sequenceElement!.text!, {
    student: mockStudent,
    academicYearName: '2026-2027',
    className: 'الثالث متوسط',
    sectionName: 'أ',
    settings: mockSettings,
    adminStudentSequence: 105,
  });
  assert.ok(resolvedWithSeq.includes('التسلسل: ( 105 )'), `Expected 105 in "${resolvedWithSeq}"`);
  assert.ok(!resolvedWithSeq.includes('42'), 'Must never display student.seatNumber 42');
  assert.ok(resolvedWithSeq.includes('رقم القيد: ( 9876 )'), 'Registration number renders in its own field');

  // When adminStudentSequence is missing -> shows '—', never falls back to seatNumber (42) or registrationNumber (9876)
  const resolvedWithoutSeq = resolveTextWithDynamicTokens(sequenceElement!.text!, {
    student: mockStudent,
    academicYearName: '2026-2027',
    className: 'الثالث متوسط',
    sectionName: 'أ',
    settings: mockSettings,
    adminStudentSequence: undefined,
  });
  assert.ok(resolvedWithoutSeq.includes('التسلسل: ( — )'), `Expected — when missing, got "${resolvedWithoutSeq}"`);
  assert.ok(!resolvedWithoutSeq.includes('42'), 'Must never fall back to seatNumber');
  assert.strictEqual(
    resolveStudentCardDynamicValue('seatNumber', { student: mockStudent, settings: mockSettings }),
    '—'
  );
  assert.strictEqual(
    resolveStudentCardDynamicValue('adminSequence', {
      student: mockStudent,
      settings: mockSettings,
      adminStudentSequence: 77,
    }),
    '77'
  );

  // Check ReportsView, StudentCardDesigner & ExportAllStudentCardsModal wiring
  const reportsSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/Reports/ReportsView.tsx'), 'utf-8');
  assert.ok(reportsSrc.includes('calculateStudentCardSectionSequences'), 'ReportsView must compute calculateStudentCardSectionSequences');
  assert.ok(reportsSrc.includes('studentCardSequenceMap'), 'ReportsView must compute studentCardSequenceMap');
  assert.ok(reportsSrc.includes('adminStudentSequences={studentCardSequenceMap}'));
}

// 10. Full SSR render check of new default template (richText tokens, footer badge/line, fonts, embedded logo vs custom logo)
console.log('Test 10: Full StudentGradeCard SSR render verifies richText tokens, footer elements, fonts & logos...');
{
  const mockStudent: Student = {
    id: 'stu-ssr-1',
    academicYearId: 'y1',
    classId: 'c1',
    sectionId: 'sec1',
    name: 'زهراء علي حسين',
    seatNumber: 9,
    registrationNumber: '4512',
    status: 'regular',
  };
  const baseSettings: AppSettings = {
    schoolName: 'ثانوية الأمل النموذجية',
    directorName: 'أ. خالد محمود',
    examCommitteeHead: 'لجنة الامتحانات',
    city: 'بغداد',
    roundingRule: 'standard',
    maxScoreDefault: 100,
    passScoreDefault: 50,
    confirmPreviousTermEdits: true,
    theme: 'light',
    numeralStyle: 'western',
  };
  const subjects = [
    { id: 's1', name: 'الرياضيات', classId: 'c1', maxScore: 100, passScore: 50, order: 1 },
    { id: 's2', name: 'اللغة العربية', classId: 'c1', maxScore: 100, passScore: 50, order: 2 },
  ];

  // Without settings.schoolLogo -> uses embeddedLogoDataUrl from template
  const htmlEmbedded = renderToStaticMarkup(
    React.createElement(StudentGradeCard, {
      student: mockStudent,
      academicYearId: 'y1',
      academicYearName: '2026-2027',
      classId: 'c1',
      className: 'الرابع العلمي',
      sectionId: 'sec1',
      sectionName: 'ب',
      subjects,
      settings: baseSettings,
      adminStudentSequence: 17,
      paperSize: 'A5',
      orientation: 'portrait',
    })
  );

  // Zero raw placeholders left anywhere
  assert.ok(!/\{\{[^}]+\}\}/.test(htmlEmbedded), 'No raw {{...}} tokens may appear in rendered StudentGradeCard');
  assert.ok(htmlEmbedded.includes('2026-2027'), 'academicYear token must resolve inside richText');
  assert.ok(htmlEmbedded.includes('ثانوية الأمل النموذجية'), 'schoolName token must resolve inside richText');
  assert.ok(htmlEmbedded.includes('زهراء علي حسين'), 'studentName token must resolve inside richText');
  assert.ok(htmlEmbedded.includes('الرابع العلمي'), 'className token must resolve inside richText');
  assert.ok(htmlEmbedded.includes('ب'), 'sectionName token must resolve inside richText');
  assert.ok(htmlEmbedded.includes('17'), 'adminStudentSequence must resolve in {{seatNumber}} richText run');
  assert.ok(htmlEmbedded.includes('4512'), 'registrationNumber token must resolve inside richText');
  assert.ok(htmlEmbedded.includes('أ. خالد محمود'), 'directorName token must resolve in footer');
  assert.ok(htmlEmbedded.includes('✽ لا تعتبر هذه البطاقة وثيقة رسمية'), 'Footer disclaimer pill text must render');
  assert.ok(htmlEmbedded.includes('Zahra Arabic Bold'), 'Footer disclaimer must use Zahra Arabic Bold');
  assert.ok(htmlEmbedded.includes('Times New Roman'), 'RichText runs must preserve Times New Roman');
  assert.ok(htmlEmbedded.includes('dashed'), 'Footer dashed line must render');
  assert.ok(htmlEmbedded.includes('border-radius:11px'), 'Footer pill border-radius must render');
  assert.ok(htmlEmbedded.includes('#ff0000') || htmlEmbedded.includes('rgb(255, 0, 0)'), 'Footer pill red color must render');
  assert.ok(htmlEmbedded.includes('data-paper-size="A5"'), 'Default paper size must be A5');
  assert.ok(htmlEmbedded.includes('data-orientation="portrait"'), 'Default orientation must be portrait');
  assert.ok(htmlEmbedded.includes(rawExportedJson.embeddedSchoolLogo), 'Embedded school logo must render when settings.schoolLogo is empty');

  // With custom settings.schoolLogo -> prioritizes settings.schoolLogo
  const customLogo = 'data:image/png;base64,CUSTOMLOGOTEST';
  const htmlCustomLogo = renderToStaticMarkup(
    React.createElement(StudentGradeCard, {
      student: mockStudent,
      academicYearId: 'y1',
      academicYearName: '2026-2027',
      classId: 'c1',
      className: 'الرابع العلمي',
      sectionId: 'sec1',
      sectionName: 'ب',
      subjects,
      settings: { ...baseSettings, schoolLogo: customLogo },
      adminStudentSequence: 17,
      paperSize: 'A5',
      orientation: 'portrait',
    })
  );
  assert.ok(htmlCustomLogo.includes(customLogo), 'Custom settings.schoolLogo must override embedded default logo');
}

const testDataDirCleanup = path.join(process.cwd(), '.test-data');
if (fs.existsSync(testDataDirCleanup)) {
  fs.rmSync(testDataDirCleanup, { recursive: true, force: true });
}

console.log('✅ All 10 Student Card default template, font, logo, richText & administrative sequence tests PASSED!');
