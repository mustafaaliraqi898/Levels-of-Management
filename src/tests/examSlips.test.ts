import assert from 'node:assert';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { JSDOM } from 'jsdom';

const memStore: Record<string, string> = {};
if (typeof (globalThis as any).__APP_VERSION__ === 'undefined') {
  (globalThis as any).__APP_VERSION__ = '1.3.10';
}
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

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'http://localhost:3000/',
});
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).HTMLElement = dom.window.HTMLElement;
(globalThis as any).HTMLCanvasElement = dom.window.HTMLCanvasElement;
(globalThis as any).HTMLImageElement = dom.window.HTMLImageElement;

const {
  DEFAULT_EXAM_SLIP_CLASS_SECTION_STYLE,
  DEFAULT_EXAM_SLIP_LAYOUT,
  DEFAULT_EXAM_SLIP_STUDENT_NAME_STYLE,
  DEFAULT_EXAM_SLIPS_TEXT_STYLES,
  EXAM_SLIPS_CUSTOM_ORDER_STORAGE_KEY,
  EXAM_SLIPS_TEXT_STYLES_STORAGE_KEY,
  applyCustomOrderToExamSlipSections,
  buildReorderedClassConfig,
  calculateExamSlipLayout,
  checkExamSlipTextFit,
  computeExamSlipTypography,
  generateExamSlips,
  getOrderedSectionsForExamSlips,
  loadExamSlipsCustomOrder,
  loadExamSlipsTextStyles,
  reorderExamSlipSectionsInClass,
  sanitizeExamSlipsTextStyles,
  saveExamSlipsCustomOrder,
  saveExamSlipsTextStyles,
} = await import('../utils/examSlipsUtils');
const { getSectionStudentKey } = await import('../utils/adminSequenceUtils');
const { buildGradeKey } = await import('../services/storage');
const { buildIsolatedReportHtml, executePrint, exportToPdf } = await import(
  '../services/printService'
);
const { ExamSlipsDocument } = await import('../components/ExamSlips/ExamSlipsDocument');
const { ExamSlipsView } = await import('../components/ExamSlips/ExamSlipsView');
const { Sidebar } = await import('../components/Sidebar');
const { Header } = await import('../components/Header');
const { setActiveNumeralStyle } = await import('../utils/numberFormat');

import type {
  AcademicYear,
  AdminCardSequenceOrderConfig,
  AppSettings,
  ExemptionSettings,
  GradeRecord,
  SchoolClass,
  Section,
  Student,
  Subject,
} from '../types';

setActiveNumeralStyle('western');

console.log('--- Running Exam Slips (القصاصات الامتحانية) Comprehensive Tests ---');

const yearId = 'y-2026';
const academicYears: AcademicYear[] = [
  { id: yearId, name: '2026-2027', isCurrent: true },
];

const baseSettings: AppSettings = {
  schoolName: 'ثانوية المستقبل المتميزة',
  directorName: 'أ. خالد محمود',
  examCommitteeHead: 'أ. علي حسين',
  city: 'كركوك',
  roundingRule: 'standard',
  maxScoreDefault: 100,
  passScoreDefault: 50,
  confirmPreviousTermEdits: true,
  theme: 'light',
  numeralStyle: 'western',
};

const exemptionSettings: ExemptionSettings = {
  academicYearId: yearId,
  generalMinAverage: 85,
  generalMinSubjectScore: 75,
  individualMinScore: 90,
  enableGeneralJabr: false,
  isGeneralExemptionEnabled: true,
  isIndividualExemptionEnabled: true,
  isConfigured: true,
};

const classes: SchoolClass[] = [
  { id: 'c1', name: 'الرابع العلمي', stage: 'إعدادي', academicYearId: yearId, order: 1, classType: 'non_final' },
  { id: 'c2', name: 'الخامس العلمي', stage: 'إعدادي', academicYearId: yearId, order: 2, classType: 'non_final' },
  { id: 'c3', name: 'السادس العلمي', stage: 'إعدادي', academicYearId: yearId, order: 3, classType: 'final' },
];

const sections: Section[] = [
  { id: 's1a', classId: 'c1', name: 'أ' },
  { id: 's1b', classId: 'c1', name: 'ب' },
  { id: 's2a', classId: 'c2', name: 'أ' },
  { id: 's2b', classId: 'c2', name: 'ب' },
  { id: 's3a', classId: 'c3', name: 'أ' },
];

const subjects: Subject[] = [
  { id: 'sub1-math', classId: 'c1', name: 'الرياضيات', maxScore: 100, passScore: 50, order: 1 },
  { id: 'sub1-ar', classId: 'c1', name: 'اللغة العربية', maxScore: 100, passScore: 50, order: 2 },
  { id: 'sub2-math', classId: 'c2', name: 'الرياضيات', maxScore: 100, passScore: 50, order: 1 },
  { id: 'sub2-ar', classId: 'c2', name: 'اللغة العربية', maxScore: 100, passScore: 50, order: 2 },
];

const students: Student[] = [
  // c1/s1a (intentional scrambled seatNumbers & non-alphabetical array order)
  {
    id: 'st-1',
    academicYearId: yearId,
    classId: 'c1',
    sectionId: 's1a',
    name: 'يوسف أحمد علي',
    seatNumber: 901,
  },
  {
    id: 'st-2',
    academicYearId: yearId,
    classId: 'c1',
    sectionId: 's1a',
    name: 'أحمد حسن كريم', // calculated general exempt (avg 90, min 88)
    seatNumber: 902,
  },
  {
    id: 'st-3',
    academicYearId: yearId,
    classId: 'c1',
    sectionId: 's1a',
    name: 'باسم محمد سالم', // individual exempt ONLY (math 95, arabic 70 -> avg 82.5)
    seatNumber: 903,
    individualExemptions: ['sub1-math'],
  },
  // c1/s1b
  {
    id: 'st-4',
    academicYearId: yearId,
    classId: 'c1',
    sectionId: 's1b',
    name: 'زيد طارق عمر',
    seatNumber: 904,
  },
  {
    id: 'st-5',
    academicYearId: yearId,
    classId: 'c1',
    sectionId: 's1b',
    name: 'سالم فؤاد ناصر',
    seatNumber: 905,
  },
  // c2/s2a
  {
    id: 'st-6',
    academicYearId: yearId,
    classId: 'c2',
    sectionId: 's2a',
    name: 'حيدر قاسم جواد',
    seatNumber: 906,
    isGeneralExempt: true, // incomplete grades -> fallback to stored flag
  },
  {
    id: 'st-7',
    academicYearId: yearId,
    classId: 'c2',
    sectionId: 's2a',
    name: 'مرتضى عباس هادي',
    seatNumber: 907,
  },
  // c2/s2b
  {
    id: 'st-8',
    academicYearId: yearId,
    classId: 'c2',
    sectionId: 's2b',
    name: 'نور الدين رائد',
    seatNumber: 908,
  },
  // c3/s3a
  {
    id: 'st-9',
    academicYearId: yearId,
    classId: 'c3',
    sectionId: 's3a',
    name: 'وليد خالد سليم',
    seatNumber: 909,
  },
];

const grades: Record<string, GradeRecord> = {};
function putYearlyGrade(stu: Student, subjectId: string, yearly: number) {
  const key = buildGradeKey(yearId, stu.classId, stu.sectionId || '', subjectId, stu.id);
  grades[key] = {
    id: key,
    academicYearId: yearId,
    classId: stu.classId,
    sectionId: stu.sectionId || '',
    subjectId,
    studentId: stu.id,
    term1Score: yearly,
    midtermScore: yearly,
    term2Score: yearly,
    termYearlyScore: yearly,
    finalExamScore: null,
    finalScore: null,
    secondRoundScore: null,
    secondRoundFinalScore: null,
    lastUpdated: '2026-12-18T00:00:00.000Z',
  };
}
// st-2: calculated General Exempt (92 & 88 => avg 90 >= 85, min 88 >= 75)
putYearlyGrade(students[1], 'sub1-math', 92);
putYearlyGrade(students[1], 'sub1-ar', 88);
// st-3: Individual Exempt only (95 & 70 => avg 82.5 < 85, min 70 < 75)
putYearlyGrade(students[2], 'sub1-math', 95);
putYearlyGrade(students[2], 'sub1-ar', 70);
// st-1: regular student (70 & 72)
putYearlyGrade(students[0], 'sub1-math', 70);
putYearlyGrade(students[0], 'sub1-ar', 72);

const snapshotSeatNumbers = students.map((s) => s.seatNumber);

const allKeys = [
  getSectionStudentKey('c1', 's1a'),
  getSectionStudentKey('c1', 's1b'),
  getSectionStudentKey('c2', 's2a'),
  getSectionStudentKey('c2', 's2b'),
  getSectionStudentKey('c3', 's3a'),
];

// Test 1: Selection modes (single class, scattered sections, select all, empty)
console.log('Test 1: Class & section selection modes...');
{
  const singleClassRes = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    selectedSectionKeys: [getSectionStudentKey('c1', 's1a'), getSectionStudentKey('c1', 's1b')],
    excludeGeneralExempt: false,
    numberingMode: 'global',
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });
  assert.strictEqual(singleClassRes.includedStudentCount, 5);
  assert.strictEqual(singleClassRes.totalSelectedStudents, 5);

  const scatteredRes = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    selectedSectionKeys: [getSectionStudentKey('c1', 's1b'), getSectionStudentKey('c3', 's3a')],
    excludeGeneralExempt: false,
    numberingMode: 'global',
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });
  assert.strictEqual(scatteredRes.includedStudentCount, 3);
  assert.deepStrictEqual(
    scatteredRes.entries.map((e) => e.studentId),
    ['st-4', 'st-5', 'st-9']
  );

  const emptyRes = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    selectedSectionKeys: [],
    excludeGeneralExempt: false,
    numberingMode: 'global',
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });
  assert.strictEqual(emptyRes.includedStudentCount, 0);
  assert.strictEqual(emptyRes.totalPages, 0);
  assert.deepStrictEqual(emptyRes.pages, []);
}

// Test 2: General exemption exclusion vs individual exemption preservation + gapless sequencing
console.log('Test 2: Exemption exclusion preserves individual exempt and leaves zero sequence gaps...');
{
  const includedAll = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    selectedSectionKeys: allKeys,
    excludeGeneralExempt: false,
    numberingMode: 'global',
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });
  assert.strictEqual(includedAll.includedStudentCount, 9);
  assert.strictEqual(includedAll.excludedGeneralExemptCount, 0);

  const excludedGen = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    selectedSectionKeys: allKeys,
    excludeGeneralExempt: true,
    numberingMode: 'global',
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });
  // st-2 (calculated general exempt) and st-6 (stored flag fallback) excluded
  assert.strictEqual(excludedGen.excludedGeneralExemptCount, 2);
  assert.strictEqual(excludedGen.includedStudentCount, 7);
  assert.ok(!excludedGen.entries.some((e) => e.studentId === 'st-2'));
  assert.ok(!excludedGen.entries.some((e) => e.studentId === 'st-6'));
  // st-3 (individual exempt ONLY) MUST stay included
  assert.ok(excludedGen.entries.some((e) => e.studentId === 'st-3'));
  // Sequences strictly 1..7 with zero gaps
  assert.deepStrictEqual(
    excludedGen.entries.map((e) => e.sequence),
    [1, 2, 3, 4, 5, 6, 7]
  );
  // Original student seatNumbers must NEVER be mutated
  assert.deepStrictEqual(
    students.map((s) => s.seatNumber),
    snapshotSeatNumbers
  );
}

// Test 3: Three numbering modes + Global Start Point + Saved Admin Order
console.log('Test 3: Global, Per-Class, Per-Section numbering + Global Start Point + Admin Order...');
{
  // Global mode with start point at c2/s2a: c1/s1a & c1/s1b MUST be excluded with ZERO slips
  const startPointRes = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    selectedSectionKeys: allKeys,
    excludeGeneralExempt: false,
    numberingMode: 'global',
    globalStartKey: getSectionStudentKey('c2', 's2a'),
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });
  assert.strictEqual(startPointRes.excludedBeforeStartPointCount, 5);
  assert.strictEqual(startPointRes.includedStudentCount, 4);
  assert.deepStrictEqual(
    startPointRes.entries.map((e) => [e.studentId, e.sequence]),
    [
      ['st-6', 1],
      ['st-7', 2],
      ['st-8', 3],
      ['st-9', 4],
    ]
  );

  // Per-class mode: resets to 1 at each class boundary, continues across sections within class
  const perClassRes = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    selectedSectionKeys: allKeys,
    excludeGeneralExempt: false,
    numberingMode: 'per_class',
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });
  assert.deepStrictEqual(
    perClassRes.entries.map((e) => [e.classId, e.sectionId, e.studentId, e.sequence]),
    [
      ['c1', 's1a', 'st-2', 1], // أحمد
      ['c1', 's1a', 'st-3', 2], // باسم
      ['c1', 's1a', 'st-1', 3], // يوسف
      ['c1', 's1b', 'st-4', 4], // زيد
      ['c1', 's1b', 'st-5', 5], // سالم
      ['c2', 's2a', 'st-6', 1], // reset for c2
      ['c2', 's2a', 'st-7', 2],
      ['c2', 's2b', 'st-8', 3],
      ['c3', 's3a', 'st-9', 1], // reset for c3
    ]
  );

  // Per-section mode: resets to 1 independently for every section
  const perSectionRes = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    selectedSectionKeys: allKeys,
    excludeGeneralExempt: false,
    numberingMode: 'per_section',
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });
  assert.deepStrictEqual(
    perSectionRes.entries.map((e) => [e.sectionId, e.sequence]),
    [
      ['s1a', 1],
      ['s1a', 2],
      ['s1a', 3],
      ['s1b', 1],
      ['s1b', 2],
      ['s2a', 1],
      ['s2a', 2],
      ['s2b', 1],
      ['s3a', 1],
    ]
  );

  // Custom saved administrative ordering respected
  const savedOrder: AdminCardSequenceOrderConfig = {
    academicYearId: yearId,
    nonFinalSectionIds: [
      getSectionStudentKey('c2', 's2b'),
      getSectionStudentKey('c2', 's2a'),
      getSectionStudentKey('c1', 's1b'),
      getSectionStudentKey('c1', 's1a'),
    ],
    finalSectionIds: [getSectionStudentKey('c3', 's3a')],
  };
  const orderedRes = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    savedOrder,
    selectedSectionKeys: allKeys,
    excludeGeneralExempt: false,
    numberingMode: 'global',
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });
  assert.strictEqual(orderedRes.entries[0].studentId, 'st-8');
  assert.strictEqual(orderedRes.entries[0].sequence, 1);
  assert.strictEqual(orderedRes.entries[orderedRes.entries.length - 1].studentId, 'st-9');
}

// Test 4: Paper sizes, grid math, overflow protection, and partial last page
console.log('Test 4: Paper sizes, auto-sizing formulas, overflow blocking, and pagination...');
{
  const a4Portrait = calculateExamSlipLayout(DEFAULT_EXAM_SLIP_LAYOUT);
  assert.strictEqual(a4Portrait.valid, true);
  assert.strictEqual(a4Portrait.paperWidthMm, 210);
  assert.strictEqual(a4Portrait.paperHeightMm, 297);
  assert.strictEqual(a4Portrait.slipsPerPage, 16);
  assert.strictEqual(a4Portrait.slipWidthMm, 97.5);
  assert.strictEqual(a4Portrait.slipHeightMm, 33);
  assert.ok(a4Portrait.totalUsedWidthMm <= a4Portrait.paperWidthMm);
  assert.ok(a4Portrait.totalUsedHeightMm <= a4Portrait.paperHeightMm);

  const a4Landscape = calculateExamSlipLayout({
    ...DEFAULT_EXAM_SLIP_LAYOUT,
    orientation: 'landscape',
  });
  assert.strictEqual(a4Landscape.valid, true);
  assert.strictEqual(a4Landscape.paperWidthMm, 297);
  assert.strictEqual(a4Landscape.paperHeightMm, 210);
  assert.ok(a4Landscape.totalUsedWidthMm <= 297);
  assert.ok(a4Landscape.totalUsedHeightMm <= 210);

  const a3 = calculateExamSlipLayout({
    ...DEFAULT_EXAM_SLIP_LAYOUT,
    paperSize: 'A3',
    cols: 3,
    rows: 10,
  });
  assert.strictEqual(a3.valid, true);
  assert.strictEqual(a3.paperWidthMm, 297);
  assert.strictEqual(a3.paperHeightMm, 420);
  assert.strictEqual(a3.slipsPerPage, 30);
  assert.ok(a3.totalUsedWidthMm <= 297 && a3.totalUsedHeightMm <= 420);

  const letter = calculateExamSlipLayout({
    ...DEFAULT_EXAM_SLIP_LAYOUT,
    paperSize: 'Letter',
    cols: 2,
    rows: 6,
  });
  assert.strictEqual(letter.valid, true);
  assert.strictEqual(letter.paperWidthMm, 215.9);
  assert.strictEqual(letter.paperHeightMm, 279.4);
  assert.ok(letter.totalUsedWidthMm <= 215.9 && letter.totalUsedHeightMm <= 279.4);

  // Overflow blocked strictly
  const overflowMargins = calculateExamSlipLayout({
    ...DEFAULT_EXAM_SLIP_LAYOUT,
    marginLeftMm: 120,
    marginRightMm: 120,
  });
  assert.strictEqual(overflowMargins.valid, false);
  assert.ok(overflowMargins.errors.length > 0);

  const tooManyCols = calculateExamSlipLayout({
    ...DEFAULT_EXAM_SLIP_LAYOUT,
    cols: 20,
  });
  assert.strictEqual(tooManyCols.valid, false);

  const negativeGap = calculateExamSlipLayout({
    ...DEFAULT_EXAM_SLIP_LAYOUT,
    gapXMm: -2,
  });
  assert.strictEqual(negativeGap.valid, false);

  // Invalid layout produces zero pages (blocks invalid preview/output)
  const invalidGen = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    selectedSectionKeys: allKeys,
    excludeGeneralExempt: false,
    numberingMode: 'global',
    layout: { ...DEFAULT_EXAM_SLIP_LAYOUT, cols: 30 },
  });
  assert.strictEqual(invalidGen.layout.valid, false);
  assert.strictEqual(invalidGen.pages.length, 0);

  // Changing grid size MUST NOT change sequence numbers or order; last page has NO dummy slips
  const manyStudents: Student[] = Array.from({ length: 21 }, (_, idx) => ({
    id: `m-${idx + 1}`,
    academicYearId: yearId,
    classId: 'c1',
    sectionId: 's1a',
    name: `طالب اختبار ${String(idx + 1).padStart(2, '0')}`,
    seatNumber: 500 + idx,
  }));
  const gridA = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students: manyStudents,
    grades: {},
    roundingRule: 'standard',
    selectedSectionKeys: [getSectionStudentKey('c1', 's1a')],
    excludeGeneralExempt: false,
    numberingMode: 'global',
    layout: { ...DEFAULT_EXAM_SLIP_LAYOUT, cols: 2, rows: 8 }, // 16/page -> 2 pages (16 + 5)
  });
  const gridB = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students: manyStudents,
    grades: {},
    roundingRule: 'standard',
    selectedSectionKeys: [getSectionStudentKey('c1', 's1a')],
    excludeGeneralExempt: false,
    numberingMode: 'global',
    layout: { ...DEFAULT_EXAM_SLIP_LAYOUT, cols: 3, rows: 3 }, // 9/page -> 3 pages (9 + 9 + 3)
  });
  assert.strictEqual(gridA.totalPages, 2);
  assert.strictEqual(gridA.pages[0].slips.length, 16);
  assert.strictEqual(gridA.pages[1].slips.length, 5);
  assert.strictEqual(gridB.totalPages, 3);
  assert.strictEqual(gridB.pages[2].slips.length, 3);
  assert.deepStrictEqual(
    gridA.entries.map((e) => [e.studentId, e.sequence]),
    gridB.entries.map((e) => [e.studentId, e.sequence])
  );

  // Typography scales down gracefully for compact slips
  const normalTypo = computeExamSlipTypography(97.5, 33);
  const compactTypo = computeExamSlipTypography(45, 16);
  assert.ok(compactTypo.nameFontMm < normalTypo.nameFontMm);
  assert.strictEqual(compactTypo.isVeryCompact, true);
}

// Test 5: Slip content exclusivity (ONLY name, class, section, sequence) + exact CSS mm
console.log('Test 5: Slip DOM exclusivity (no school/subject/date/seatNumber) & CSS mm geometry...');
{
  const res = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    selectedSectionKeys: allKeys,
    excludeGeneralExempt: false,
    numberingMode: 'global',
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });

  const docMarkup = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ExamSlipsDocument, {
      pages: res.pages,
      layout: res.layout,
      isPreview: false,
    })
  );
  const parsed = new JSDOM(docMarkup).window.document;
  const cards = Array.from(parsed.querySelectorAll('.exam-slip-card'));
  assert.strictEqual(cards.length, 9, 'Every included student must have exactly one slip');

  // Verify zero forbidden fields anywhere in the printed document
  const text = parsed.body.textContent || '';
  assert.ok(!text.includes(baseSettings.schoolName), 'School name must NOT appear on exam slips');
  assert.ok(!text.includes('الرياضيات'), 'Subject name must NOT appear on exam slips');
  assert.ok(!text.includes('اللغة العربية'), 'Subject name must NOT appear on exam slips');
  assert.ok(!text.includes('901'), 'seatNumber must NOT appear on exam slips');
  assert.ok(!text.includes('رقم الجلوس'), 'seatNumber label must NOT appear on exam slips');
  assert.ok(!text.includes('التاريخ'), 'Date label must NOT appear on exam slips');

  // Verify exact 4 fields exist on every slip
  cards.forEach((card, idx) => {
    const entry = res.entries[idx];
    assert.strictEqual(card.querySelector('[data-slip-field="name"]')?.textContent?.trim(), entry.studentName);
    assert.strictEqual(card.querySelector('[data-slip-field="class"]')?.textContent?.trim(), entry.className);
    assert.strictEqual(card.querySelector('[data-slip-field="section"]')?.textContent?.trim(), entry.sectionName);
    assert.strictEqual(
      card.querySelector('[data-slip-field="sequence"]')?.textContent?.trim(),
      String(entry.sequence)
    );
  });

  // Verify exact grid CSS mm on page container
  const pageEl = parsed.querySelector('.exam-slips-page') as HTMLElement;
  assert.ok(pageEl);
  assert.ok(pageEl.getAttribute('style')?.includes('width:210mm'));
  assert.ok(pageEl.getAttribute('style')?.includes('height:297mm'));
  assert.ok(pageEl.getAttribute('style')?.includes('grid-template-columns:repeat(2, 97.5mm)'));
  assert.ok(pageEl.getAttribute('style')?.includes('grid-template-rows:repeat(8, 33mm)'));
  assert.ok(pageEl.getAttribute('style')?.includes('direction:rtl'));
}

// Test 6: Isolated Print HTML & Electron PDF/Print IPC parity across A4/A3/Letter & orientations
console.log('Test 6: Print & PDF isolated HTML parity across paper sizes & orientations...');
{
  const scenarios: Array<{ paperSize: 'A4' | 'A3' | 'Letter'; landscape: boolean; cssSize: string }> = [
    { paperSize: 'A4', landscape: false, cssSize: 'A4 portrait' },
    { paperSize: 'A4', landscape: true, cssSize: 'A4 landscape' },
    { paperSize: 'A3', landscape: true, cssSize: 'A3 landscape' },
    { paperSize: 'Letter', landscape: false, cssSize: 'letter portrait' },
  ];

  for (const sc of scenarios) {
    const res = generateExamSlips({
      academicYearId: yearId,
      classes,
      sections,
      subjects,
      students,
      grades,
      exemptionSettings,
      roundingRule: 'standard',
      selectedSectionKeys: allKeys,
      excludeGeneralExempt: true,
      numberingMode: 'global',
      layout: {
        ...DEFAULT_EXAM_SLIP_LAYOUT,
        paperSize: sc.paperSize,
        orientation: sc.landscape ? 'landscape' : 'portrait',
      },
    });
    const htmlFrag = ReactDOMServer.renderToStaticMarkup(
      React.createElement(ExamSlipsDocument, {
        pages: res.pages,
        layout: res.layout,
        isPreview: false,
      })
    );
    const holder = document.createElement('div');
    holder.innerHTML = htmlFrag;
    const rootEl = holder.firstElementChild as HTMLElement;

    const isolatedHtml = buildIsolatedReportHtml(rootEl, sc.landscape, sc.paperSize);
    assert.ok(
      isolatedHtml.includes(`size: ${sc.cssSize} !important;`),
      `Isolated HTML must declare ${sc.cssSize}`
    );
    assert.ok(isolatedHtml.includes('margin: 0 !important;'), 'Exam slips @page margin must be 0');
    assert.ok(isolatedHtml.includes('data-bundled-fonts="zahra-arabic"'));
    assert.ok(isolatedHtml.includes('dir="rtl"'));

    const isoDoc = new JSDOM(isolatedHtml).window.document;
    assert.strictEqual(isoDoc.querySelectorAll('.exam-slip-card').length, 7);
    assert.strictEqual(isoDoc.querySelectorAll('.exam-slips-page').length, res.totalPages);

    // Mock Electron print IPC and verify exact arguments for both executePrint & exportToPdf
    let capturedPrintOpts: any = null;
    let capturedPdfOpts: any = null;
    (window as any).electronAPI = {
      print: {
        printDocument: async (opts: any) => {
          capturedPrintOpts = opts;
          return { success: true };
        },
        savePdf: async (opts: any) => {
          capturedPdfOpts = opts;
          return { success: true, filePath: '/tmp/exam-slips.pdf' };
        },
      },
    };

    const printRes = await executePrint({
      element: rootEl,
      pageSize: sc.paperSize,
      landscape: sc.landscape,
    });
    assert.strictEqual(printRes.success, true);
    assert.strictEqual(capturedPrintOpts.pageSize, sc.paperSize);
    assert.strictEqual(capturedPrintOpts.landscape, sc.landscape);
    assert.strictEqual(capturedPrintOpts.margins.marginType, 'none');

    const pdfRes = await exportToPdf({
      title: 'القصاصات_الامتحانية',
      element: rootEl,
      pageSize: sc.paperSize,
      landscape: sc.landscape,
    });
    assert.strictEqual(pdfRes.success, true);
    assert.strictEqual(capturedPdfOpts.pageSize, sc.paperSize);
    assert.strictEqual(capturedPdfOpts.landscape, sc.landscape);
    assert.deepStrictEqual(capturedPdfOpts.margins, { top: 0, bottom: 0, left: 0, right: 0 });
  }
  delete (window as any).electronAPI;
}

// Test 7: Full ExamSlipsView, Sidebar, and Header integration render cleanly in Light & Dark modes
console.log('Test 7: ExamSlipsView, Sidebar, and Header SSR rendering...');
{
  for (const mode of ['light', 'dark'] as const) {
    const viewHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(ExamSlipsView, {
        academicYears,
        classes,
        sections,
        subjects,
        students,
        grades,
        settings: { ...baseSettings, theme: mode },
      })
    );
    assert.ok(viewHtml.includes('القصاصات الامتحانية'));
    assert.ok(viewHtml.includes('طباعة القصاصات'));
    assert.ok(viewHtml.includes('تصدير القصاصات إلى PDF'));
    assert.ok(viewHtml.includes('استثناء طلبة الإعفاء العام'));
    assert.ok(viewHtml.includes('التسلسل العام'));
    assert.ok(viewHtml.includes('التسلسل حسب الصف'));
    assert.ok(viewHtml.includes('التسلسل حسب الشعبة'));

    // Verify vibrant School Absence gradient KPI cards in both Light & Dark modes
    for (const variant of ['emerald', 'blue', 'amber', 'sky', 'rose']) {
      assert.ok(
        viewHtml.includes(`data-exam-slip-kpi="${variant}"`),
        `Missing vibrant KPI card variant: ${variant}`
      );
    }
    assert.ok(viewHtml.includes('bg-[linear-gradient(135deg,#059669_0%,#0D9488_50%,#0E7490_100%)]'));
    assert.ok(viewHtml.includes('bg-[linear-gradient(135deg,#2563EB_0%,#4F46E5_50%,#6D28D9_100%)]'));
    assert.ok(viewHtml.includes('bg-[linear-gradient(135deg,#F59E0B_0%,#EA580C_50%,#E11D48_100%)]'));
    assert.ok(viewHtml.includes('bg-[linear-gradient(135deg,#0284C7_0%,#0891B2_50%,#0F766E_100%)]'));
    assert.ok(viewHtml.includes('bg-[linear-gradient(135deg,#E11D48_0%,#DB2777_50%,#A21CAF_100%)]'));

    // Verify verbose AI helper copy was removed
    assert.ok(!viewHtml.includes('إنشاء قصاصات ورقية صغيرة للطلبة تحتوي حصراً'));
    assert.ok(!viewHtml.includes('يعتمد الاستثناء على حالة الإعفاء العام الفعلية'));
    assert.ok(!viewHtml.includes('يُرتب الطلبة والصفوف والشعب وفق الترتيب الإداري'));
    assert.ok(!viewHtml.includes('مطابقة تماماً للمخرجات النهائية عند الطباعة'));
    assert.ok(!viewHtml.includes('الوضع الحالي يشمل جميع الطلبة المحددين بما فيهم'));
    assert.ok(!viewHtml.includes('يبدأ من ١ ويستمر متتالياً عبر جميع الصفوف'));

    const sidebarHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(Sidebar, {
        activeTab: 'exam_slips',
        onSelectTab: () => {},
        settings: { ...baseSettings, theme: mode },
        currentYearName: '2026-2027',
        isCollapsed: false,
        onToggleCollapse: () => {},
        currentUser: { id: 'admin-1', username: 'admin', role: 'admin' },
        theme: mode,
      })
    );
    assert.ok(sidebarHtml.includes('data-sidebar-item="exam_slips"'));
    assert.ok(sidebarHtml.includes('القصاصات الامتحانية'));

    const headerHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(Header, {
        activeTab: 'exam_slips',
        settings: { ...baseSettings, theme: mode },
        currentYearName: '2026-2027',
        onToggleMobileMenu: () => {},
        updateAvailable: false,
        onOpenUpdate: () => {},
        theme: mode,
        onToggleTheme: () => {},
        currentUser: { id: 'admin-1', username: 'admin', role: 'admin' },
        onOpenAccountSettings: () => {},
        onLogout: () => {},
      })
    );
    assert.ok(headerHtml.includes('القصاصات الامتحانية'));
  }
}

// Test 8: Drag & Drop custom ordering (classes, intra-class sections, cross-class rejection, persistence, zero arrows, full pipeline impact)
console.log('Test 8: Drag & Drop custom ordering, persistence, cross-class rejection, and numbering/print impact...');
{
  localStorage.removeItem(EXAM_SLIPS_CUSTOM_ORDER_STORAGE_KEY);
  assert.strictEqual(loadExamSlipsCustomOrder(yearId), null, 'No custom order should exist initially');

  const { orderedSections: baseSecs } = getOrderedSectionsForExamSlips(
    classes,
    sections,
    subjects,
    students,
    grades,
    yearId,
    null,
    exemptionSettings,
    'standard'
  );
  assert.deepStrictEqual(
    baseSecs.map((s) => s.key),
    ['c1__s1a', 'c1__s1b', 'c2__s2a', 'c2__s2b', 'c3__s3a']
  );

  // 8a. Reorder classes: move c2 before c1
  const classMovedConfig = buildReorderedClassConfig(baseSecs, null, 'c2', 'c1', 'before');
  assert.deepStrictEqual(classMovedConfig.classOrder, ['c2', 'c1', 'c3']);
  const afterClassMove = applyCustomOrderToExamSlipSections(baseSecs, classMovedConfig);
  assert.deepStrictEqual(
    afterClassMove.map((s) => s.key),
    ['c2__s2a', 'c2__s2b', 'c1__s1a', 'c1__s1b', 'c3__s3a']
  );

  // 8b. Reorder sections strictly within c1: move c1__s1b before c1__s1a
  const secMovedConfig = reorderExamSlipSectionsInClass(
    baseSecs,
    classMovedConfig,
    'c1',
    'c1__s1b',
    'c1__s1a',
    'before'
  );
  const afterSecMove = applyCustomOrderToExamSlipSections(baseSecs, secMovedConfig);
  assert.deepStrictEqual(
    afterSecMove.map((s) => s.key),
    ['c2__s2a', 'c2__s2b', 'c1__s1b', 'c1__s1a', 'c3__s3a']
  );

  // 8c. Cross-class section move MUST be strictly rejected
  const crossClassAttempt = reorderExamSlipSectionsInClass(
    baseSecs,
    secMovedConfig,
    'c1',
    'c2__s2a',
    'c1__s1a',
    'before'
  );
  assert.deepStrictEqual(
    applyCustomOrderToExamSlipSections(baseSecs, crossClassAttempt).map((s) => s.key),
    ['c2__s2a', 'c2__s2b', 'c1__s1b', 'c1__s1a', 'c3__s3a'],
    'Cross-class section drop must be strictly ignored'
  );

  // Corrupted storage entry containing cross-class key must also be ignored
  const corruptedOrder = {
    classOrder: ['c1', 'c2', 'c3'],
    sectionOrderByClass: {
      c1: ['c2__s2a', 'c1__s1b', 'c1__s1a'],
    },
  };
  assert.deepStrictEqual(
    applyCustomOrderToExamSlipSections(baseSecs, corruptedOrder).map((s) => s.key),
    ['c1__s1b', 'c1__s1a', 'c2__s2a', 'c2__s2b', 'c3__s3a']
  );

  // 8d. Independent persistence (save/load) never modifies original class order or seatNumbers
  saveExamSlipsCustomOrder(yearId, secMovedConfig);
  const reloaded = loadExamSlipsCustomOrder(yearId);
  assert.deepStrictEqual(reloaded, secMovedConfig);
  assert.deepStrictEqual(
    classes.map((c) => c.id),
    ['c1', 'c2', 'c3'],
    'Original classes array order must never be mutated'
  );
  assert.deepStrictEqual(
    students.map((s) => s.seatNumber),
    snapshotSeatNumbers,
    'Original student seatNumbers must never be mutated'
  );

  // 8e. Custom order drives global, per-class, per-section, global start point, preview, and print/PDF HTML
  const customGlobal = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    customOrder: reloaded,
    selectedSectionKeys: allKeys,
    excludeGeneralExempt: false,
    numberingMode: 'global',
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });
  assert.deepStrictEqual(
    customGlobal.entries.map((e) => [e.classId, e.sectionId, e.studentId, e.sequence]),
    [
      ['c2', 's2a', 'st-6', 1],
      ['c2', 's2a', 'st-7', 2],
      ['c2', 's2b', 'st-8', 3],
      ['c1', 's1b', 'st-4', 4],
      ['c1', 's1b', 'st-5', 5],
      ['c1', 's1a', 'st-2', 6],
      ['c1', 's1a', 'st-3', 7],
      ['c1', 's1a', 'st-1', 8],
      ['c3', 's3a', 'st-9', 9],
    ]
  );

  // Global start point respects custom order (start at c1__s1b -> skips c2 entirely!)
  const customStart = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    customOrder: reloaded,
    selectedSectionKeys: allKeys,
    excludeGeneralExempt: false,
    numberingMode: 'global',
    globalStartKey: 'c1__s1b',
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });
  assert.strictEqual(customStart.excludedBeforeStartPointCount, 3);
  assert.strictEqual(customStart.entries[0].studentId, 'st-4');
  assert.strictEqual(customStart.entries[0].sequence, 1);

  // Per-class respects custom section order inside c1 (s1b gets 1..2, s1a gets 3..5)
  const customPerClass = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    customOrder: reloaded,
    selectedSectionKeys: allKeys,
    excludeGeneralExempt: false,
    numberingMode: 'per_class',
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });
  const c1Entries = customPerClass.entries.filter((e) => e.classId === 'c1');
  assert.deepStrictEqual(
    c1Entries.map((e) => [e.sectionId, e.sequence]),
    [
      ['s1b', 1],
      ['s1b', 2],
      ['s1a', 3],
      ['s1a', 4],
      ['s1a', 5],
    ]
  );

  // Per-section resets to 1 per section in custom order
  const customPerSection = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    customOrder: reloaded,
    selectedSectionKeys: allKeys,
    excludeGeneralExempt: false,
    numberingMode: 'per_section',
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });
  assert.deepStrictEqual(
    customPerSection.entries.map((e) => [e.sectionId, e.sequence]),
    [
      ['s2a', 1],
      ['s2a', 2],
      ['s2b', 1],
      ['s1b', 1],
      ['s1b', 2],
      ['s1a', 1],
      ['s1a', 2],
      ['s1a', 3],
      ['s3a', 1],
    ]
  );

  // Print/PDF HTML reflects exact custom order
  const customFrag = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ExamSlipsDocument, {
      pages: customGlobal.pages,
      layout: customGlobal.layout,
      isPreview: false,
    })
  );
  const customHolder = document.createElement('div');
  customHolder.innerHTML = customFrag;
  const isoCustom = buildIsolatedReportHtml(customHolder.firstElementChild as HTMLElement, false, 'A4');
  const isoDoc = new JSDOM(isoCustom).window.document;
  const printedIds = Array.from(isoDoc.querySelectorAll('.exam-slip-card')).map((el) =>
    el.getAttribute('data-student-id')
  );
  assert.deepStrictEqual(printedIds, customGlobal.entries.map((e) => e.studentId));

  // 8f. Verify ExamSlipsView renders grip handles with touch-none, independent checkboxes, persisted order, and ZERO arrow/move buttons
  const viewWithOrder = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ExamSlipsView, {
      academicYears,
      classes,
      sections,
      subjects,
      students,
      grades,
      settings: baseSettings,
    })
  );
  const viewDom = new JSDOM(viewWithOrder).window.document;
  const renderedClassIds = Array.from(viewDom.querySelectorAll('[data-dnd-class-id]')).map((el) =>
    el.getAttribute('data-dnd-class-id')
  );
  assert.deepStrictEqual(renderedClassIds, ['c2', 'c1', 'c3'], 'UI must render persisted custom class order');
  const c1SecKeys = Array.from(
    viewDom.querySelectorAll('[data-dnd-class-id="c1"] [data-dnd-section-key]')
  ).map((el) => el.getAttribute('data-dnd-section-key'));
  assert.deepStrictEqual(c1SecKeys, ['c1__s1b', 'c1__s1a'], 'UI must render persisted custom section order');

  // Verify touch-none drag handles & independent checkboxes exist
  for (const cid of ['c1', 'c2', 'c3']) {
    const handle = viewDom.querySelector(`[data-testid="class-drag-handle-${cid}"]`);
    assert.ok(handle && handle.className.includes('touch-none'), `Class grip handle ${cid} must use touch-none`);
    assert.ok(viewDom.querySelector(`[data-testid="class-toggle-${cid}"]`), `Independent class checkbox ${cid} must exist`);
  }
  for (const sk of allKeys) {
    const sHandle = viewDom.querySelector(`[data-testid="section-drag-handle-${sk}"]`);
    assert.ok(sHandle && sHandle.className.includes('touch-none'), `Section grip handle ${sk} must use touch-none`);
    assert.ok(viewDom.querySelector(`[data-testid="section-toggle-${sk}"]`), `Independent section checkbox ${sk} must exist`);
  }

  // Strictly NO move up / move down buttons inside the Classes & Sections panel
  const panel = viewDom.querySelector('section[aria-label="اختيار الصفوف والشعب"]');
  assert.ok(panel);
  assert.ok(!panel.textContent?.includes('تحريك لأعلى') && !panel.textContent?.includes('تحريك لأسفل'));
  assert.strictEqual(panel.querySelectorAll('[aria-label*="لأعلى"], [aria-label*="لأسفل"]').length, 0);

  // Clean up test localStorage
  localStorage.removeItem(EXAM_SLIPS_CUSTOM_ORDER_STORAGE_KEY);
}

// Test 9: Independent Student Name vs Class & Section formatting, persistence, overflow alerts, and preview/print/PDF parity
console.log('Test 9: Independent text formatting (Student Name vs Class & Section), persistence, and print/PDF parity...');
{
  localStorage.removeItem(EXAM_SLIPS_TEXT_STYLES_STORAGE_KEY);

  const res = generateExamSlips({
    academicYearId: yearId,
    classes,
    sections,
    subjects,
    students,
    grades,
    exemptionSettings,
    roundingRule: 'standard',
    selectedSectionKeys: allKeys,
    excludeGeneralExempt: false,
    numberingMode: 'global',
    layout: DEFAULT_EXAM_SLIP_LAYOUT,
  });

  // 9a. Default style rendering baseline
  const defaultHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ExamSlipsDocument, {
      pages: res.pages,
      layout: res.layout,
      textStyles: DEFAULT_EXAM_SLIPS_TEXT_STYLES,
      isPreview: false,
    })
  );
  const defaultDoc = new JSDOM(defaultHtml).window.document;
  const defaultNameEl = defaultDoc.querySelector('[data-slip-field="name"]') as HTMLElement;
  const defaultClassEl = defaultDoc.querySelector('[data-slip-field="class"]') as HTMLElement;
  const defaultSecEl = defaultDoc.querySelector('[data-slip-field="section"]') as HTMLElement;
  const defaultClassStyle = defaultClassEl.getAttribute('style') || '';
  const defaultSecStyle = defaultSecEl.getAttribute('style') || '';
  const defaultNameStyle = defaultNameEl.getAttribute('style') || '';

  // 9b. Modify ONLY Student Name -> Class & Section MUST stay 100% identical
  const nameOnlyConfig = {
    studentName: {
      ...DEFAULT_EXAM_SLIP_STUDENT_NAME_STYLE,
      fontFamily: 'Amiri' as const,
      fontSizeMm: 5.5,
      fontWeight: 'normal' as const,
      color: '#b91c1c',
      textAlign: 'center' as const,
      verticalAlign: 'center' as const,
      offsetXMm: 2,
      offsetYMm: -1,
      marginTopMm: 1.5,
      marginBottomMm: 1,
      paddingXMm: 2,
    },
    classSection: { ...DEFAULT_EXAM_SLIP_CLASS_SECTION_STYLE },
  };
  const nameOnlyHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ExamSlipsDocument, {
      pages: res.pages,
      layout: res.layout,
      textStyles: nameOnlyConfig,
      isPreview: false,
    })
  );
  const nameOnlyDoc = new JSDOM(nameOnlyHtml).window.document;
  const changedNameEl = nameOnlyDoc.querySelector('[data-slip-field="name"]') as HTMLElement;
  const changedNameStyle = changedNameEl.getAttribute('style') || '';
  assert.ok(changedNameStyle.includes('Amiri'));
  assert.ok(changedNameStyle.includes('font-size:5.5mm'));
  assert.ok(changedNameStyle.includes('font-weight:400'));
  assert.ok(changedNameStyle.includes('color:#b91c1c'));
  assert.ok(changedNameStyle.includes('text-align:center'));
  const changedNameZone = nameOnlyDoc.querySelector('[data-slip-zone="name"]') as HTMLElement;
  assert.ok(changedNameZone.getAttribute('style')?.includes('justify-content:center'));
  assert.ok(changedNameZone.getAttribute('style')?.includes('padding-top:1.5mm'));
  assert.ok(changedNameZone.getAttribute('style')?.includes('padding-left:2mm'));
  assert.ok(nameOnlyHtml.includes('translate(2mm, -1mm)'));

  // Verify Class & Section styles are BYTE-FOR-BYTE untouched!
  assert.strictEqual(
    (nameOnlyDoc.querySelector('[data-slip-field="class"]') as HTMLElement).getAttribute('style'),
    defaultClassStyle,
    'Class style must NOT change when Student Name style changes'
  );
  assert.strictEqual(
    (nameOnlyDoc.querySelector('[data-slip-field="section"]') as HTMLElement).getAttribute('style'),
    defaultSecStyle,
    'Section style must NOT change when Student Name style changes'
  );

  // 9c. Modify ONLY Class & Section -> Student Name MUST stay 100% identical
  const metaOnlyConfig = {
    studentName: { ...DEFAULT_EXAM_SLIP_STUDENT_NAME_STYLE },
    classSection: {
      ...DEFAULT_EXAM_SLIP_CLASS_SECTION_STYLE,
      fontFamily: 'Cairo' as const,
      fontSizeMm: 4.2,
      fontWeight: 'normal' as const,
      color: '#0369a1',
      textAlign: 'left' as const,
      verticalAlign: 'flex-start' as const,
      offsetXMm: -1.5,
      offsetYMm: 1,
      itemGapXMm: 6,
      itemGapYMm: 1.8,
      paddingTopMm: 2,
    },
  };
  const metaOnlyHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ExamSlipsDocument, {
      pages: res.pages,
      layout: res.layout,
      textStyles: metaOnlyConfig,
      isPreview: false,
    })
  );
  const metaOnlyDoc = new JSDOM(metaOnlyHtml).window.document;
  const changedClassStyle = (metaOnlyDoc.querySelector('[data-slip-field="class"]') as HTMLElement).getAttribute('style') || '';
  const changedSecStyle = (metaOnlyDoc.querySelector('[data-slip-field="section"]') as HTMLElement).getAttribute('style') || '';
  assert.ok(changedClassStyle.includes('Cairo'));
  assert.ok(changedClassStyle.includes('font-size:4.2mm'));
  assert.ok(changedClassStyle.includes('font-weight:400'));
  assert.ok(changedClassStyle.includes('color:#0369a1'));
  assert.ok(changedSecStyle.includes('Cairo'));
  assert.ok(changedSecStyle.includes('font-size:4.2mm'));
  assert.ok(changedSecStyle.includes('color:#0369a1'));
  assert.ok(metaOnlyHtml.includes('column-gap:6mm'));
  assert.ok(metaOnlyHtml.includes('row-gap:1.8mm'));
  assert.ok(metaOnlyHtml.includes('translate(-1.5mm, 1mm)'));
  const changedMetaZone = metaOnlyDoc.querySelector('[data-slip-zone="class-section"]') as HTMLElement;
  assert.ok(changedMetaZone.getAttribute('style')?.includes('justify-content:flex-start'));
  assert.ok(changedMetaZone.getAttribute('style')?.includes('padding-top:2mm'));

  // Verify Student Name style is BYTE-FOR-BYTE untouched!
  assert.strictEqual(
    (metaOnlyDoc.querySelector('[data-slip-field="name"]') as HTMLElement).getAttribute('style'),
    defaultNameStyle,
    'Student Name style must NOT change when Class & Section style changes'
  );

  // 9d. Combined distinct styles applied across ALL slips + preview/print/PDF parity
  const combinedConfig = {
    studentName: nameOnlyConfig.studentName,
    classSection: metaOnlyConfig.classSection,
  };
  const previewFrag = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ExamSlipsDocument, {
      pages: res.pages,
      layout: res.layout,
      textStyles: combinedConfig,
      isPreview: true,
    })
  );
  const printFrag = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ExamSlipsDocument, {
      pages: res.pages,
      layout: res.layout,
      textStyles: combinedConfig,
      isPreview: false,
    })
  );
  const previewCards = Array.from(new JSDOM(previewFrag).window.document.querySelectorAll('.exam-slip-card'));
  const printCards = Array.from(new JSDOM(printFrag).window.document.querySelectorAll('.exam-slip-card'));
  assert.strictEqual(previewCards.length, 9);
  assert.strictEqual(printCards.length, 9);
  for (let i = 0; i < 9; i++) {
    assert.strictEqual(
      previewCards[i].querySelector('[data-slip-field="name"]')?.getAttribute('style'),
      printCards[i].querySelector('[data-slip-field="name"]')?.getAttribute('style')
    );
    assert.strictEqual(
      previewCards[i].querySelector('[data-slip-field="class"]')?.getAttribute('style'),
      printCards[i].querySelector('[data-slip-field="class"]')?.getAttribute('style')
    );
    assert.strictEqual(
      previewCards[i].querySelector('[data-slip-field="section"]')?.getAttribute('style'),
      printCards[i].querySelector('[data-slip-field="section"]')?.getAttribute('style')
    );
  }

  // Isolated PDF HTML preserves both independent styles verbatim
  const holder = document.createElement('div');
  holder.innerHTML = printFrag;
  const isolatedHtml = buildIsolatedReportHtml(holder.firstElementChild as HTMLElement, false, 'A4');
  assert.ok(isolatedHtml.includes('color:#b91c1c'));
  assert.ok(isolatedHtml.includes('color:#0369a1'));
  assert.ok(isolatedHtml.includes('font-size:5.5mm'));
  assert.ok(isolatedHtml.includes('font-size:4.2mm'));
  assert.ok(isolatedHtml.includes('Amiri'));
  assert.ok(isolatedHtml.includes('Cairo'));

  // 9e. Overflow warning triggers for oversized text without breaking validity
  const normalFit = checkExamSlipTextFit(res.layout, res.entries, DEFAULT_EXAM_SLIPS_TEXT_STYLES);
  assert.strictEqual(normalFit.hasWarning, false);
  const oversizedFit = checkExamSlipTextFit(res.layout, res.entries, {
    studentName: { ...DEFAULT_EXAM_SLIP_STUDENT_NAME_STYLE, fontSizeMm: 11 },
    classSection: { ...DEFAULT_EXAM_SLIP_CLASS_SECTION_STYLE, fontSizeMm: 9.5 },
  });
  assert.strictEqual(oversizedFit.hasWarning, true);
  assert.strictEqual(oversizedFit.nameOverflow, true);
  assert.strictEqual(oversizedFit.classSectionOverflow, true);
  assert.ok(oversizedFit.warnings.length >= 2);

  // 9f. Persistence, sanitization, and ExamSlipsView panels rendering
  saveExamSlipsTextStyles(combinedConfig);
  assert.ok(localStorage.getItem(EXAM_SLIPS_TEXT_STYLES_STORAGE_KEY));
  const reloadedStyles = loadExamSlipsTextStyles();
  assert.deepStrictEqual(reloadedStyles, combinedConfig);

  const sanitizedBad = sanitizeExamSlipsTextStyles({
    studentName: { fontFamily: 'UNKNOWN', fontSizeMm: 999, color: 'bad', offsetXMm: -99 },
    classSection: { fontWeight: 'super', textAlign: 'justify', itemGapXMm: 99 },
  });
  assert.strictEqual(sanitizedBad.studentName.fontFamily, 'Zahra Arabic');
  assert.strictEqual(sanitizedBad.studentName.fontSizeMm, 12);
  assert.strictEqual(sanitizedBad.studentName.color, '#0f172a');
  assert.strictEqual(sanitizedBad.studentName.offsetXMm, -15);
  assert.strictEqual(sanitizedBad.classSection.fontWeight, 'bold');
  assert.strictEqual(sanitizedBad.classSection.textAlign, 'right');
  assert.strictEqual(sanitizedBad.classSection.itemGapXMm, 15);

  const viewHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ExamSlipsView, {
      academicYears,
      classes,
      sections,
      subjects,
      students,
      grades,
      settings: baseSettings,
    })
  );
  assert.ok(viewHtml.includes('data-testid="panel-student-name-style"'));
  assert.ok(viewHtml.includes('data-testid="panel-class-section-style"'));
  assert.ok(viewHtml.includes('data-testid="exam-slip-style-live-preview"'));
  assert.ok(viewHtml.includes('تنسيق اسم الطالب'));
  assert.ok(viewHtml.includes('تنسيق الصف والشعبة'));

  localStorage.removeItem(EXAM_SLIPS_TEXT_STYLES_STORAGE_KEY);
}

console.log('✓ All Exam Slips tests passed successfully!');
