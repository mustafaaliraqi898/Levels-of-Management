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
  DEFAULT_SEATING_NUMBERING,
  DEFAULT_SEATING_TEXT_STYLE,
  SEATING_MAP_STORAGE_KEY,
  assignStudentToSeat,
  autoFillAllColumnsFromSources,
  autoFillColumnFromSource,
  calculateSeatingMapMetrics,
  clearAllStudents,
  clearStudentFromSeat,
  computeSeatingSequences,
  createDefaultSeatingMapState,
  createSeatingTextBox,
  deriveSeatingColumns,
  findStudentSeatKey,
  getAssignedStudentIds,
  getSeatKey,
  getStudentsForColumnSource,
  getTotalSeatingColumns,
  groupColumnsByDesk,
  loadSeatingMapState,
  moveOrSwapSeat,
  sanitizeSeatingMapState,
  saveSeatingMapState,
  setDeskCount,
  setDeskSeatsCount,
  toggleSeatBlocked,
} = await import('../utils/seatingMapUtils');
const { EXAM_SLIPS_CUSTOM_ORDER_STORAGE_KEY, saveExamSlipsCustomOrder, loadExamSlipsCustomOrder } =
  await import('../utils/examSlipsUtils');
const { buildIsolatedReportHtml } = await import('../services/printService');
const { SeatingMapDocument } = await import('../components/ExamSlips/SeatingMapDocument');
const { SeatingMapSection } = await import('../components/ExamSlips/SeatingMapSection');
const { ExamSlipsView } = await import('../components/ExamSlips/ExamSlipsView');
const { setActiveNumeralStyle } = await import('../utils/numberFormat');

import type {
  AcademicYear,
  AppSettings,
  SchoolClass,
  Section,
  Student,
} from '../types';
import type { SeatingCellValue } from '../utils/seatingMapUtils';

setActiveNumeralStyle('western');

console.log('--- Running Seating Map (ترتيب خرائط الشعب) Comprehensive Tests ---');

const yearId = 'y-2026';
const academicYears: AcademicYear[] = [{ id: yearId, name: '2026-2027', isCurrent: true }];
const classes: SchoolClass[] = [
  { id: 'c-4s', name: 'الرابع العلمي', stage: 'إعدادي', order: 1, academicYearId: yearId },
  { id: 'c-5s', name: 'الخامس العلمي', stage: 'إعدادي', order: 2, academicYearId: yearId },
  { id: 'c-6a', name: 'السادس الأدبي', stage: 'إعدادي', order: 3, academicYearId: yearId },
];
const sections: Section[] = [
  { id: 's-4sa', classId: 'c-4s', name: 'أ' },
  { id: 's-5sb', classId: 'c-5s', name: 'ب' },
  { id: 's-6ac', classId: 'c-6a', name: 'ج' },
];
const students: Student[] = [
  { id: 'st-1', name: 'أحمد علي', classId: 'c-4s', sectionId: 's-4sa', academicYearId: yearId, seatNumber: 1 },
  { id: 'st-2', name: 'باقر حسن', classId: 'c-4s', sectionId: 's-4sa', academicYearId: yearId, seatNumber: 2 },
  { id: 'st-3', name: 'جعفر كريم', classId: 'c-4s', sectionId: 's-4sa', academicYearId: yearId, seatNumber: 3 },
  { id: 'st-4', name: 'حسين محمود', classId: 'c-5s', sectionId: 's-5sb', academicYearId: yearId, seatNumber: 1 },
  { id: 'st-5', name: 'خالد سامي', classId: 'c-5s', sectionId: 's-5sb', academicYearId: yearId, seatNumber: 2 },
  { id: 'st-6', name: 'زينب طارق', classId: 'c-6a', sectionId: 's-6ac', academicYearId: yearId, seatNumber: 1 },
  { id: 'st-7', name: 'سارة نادر', classId: 'c-6a', sectionId: 's-6ac', academicYearId: yearId, seatNumber: 2 },
];
const baseSettings: AppSettings = {
  schoolName: 'ثانوية النجاح',
  directorName: 'المدير',
  examCommitteeHead: 'رئيس اللجنة',
  city: 'بغداد',
  roundingRule: 'standard',
  maxScoreDefault: 100,
  passScoreDefault: 50,
  confirmPreviousTermEdits: true,
  theme: 'light',
};

// Test 1: 3 desks x 2 students = 6 columns
console.log('Test 1: Default 3 desks x 2 students = 6 columns...');
{
  const def = createDefaultSeatingMapState();
  assert.strictEqual(def.layout.paperSize, 'A4');
  assert.strictEqual(def.rowCount, 5);
  assert.strictEqual(def.desks.length, 3);
  assert.strictEqual(getTotalSeatingColumns(def.desks), 6);

  const cols = deriveSeatingColumns(def.desks, def.columnSources, classes, sections);
  assert.strictEqual(cols.length, 6);
  assert.deepStrictEqual(
    cols.map((c) => `${c.deskNumber}:${c.columnNumber}:${c.seatInDesk}`),
    ['1:1:1', '1:2:2', '2:3:1', '2:4:2', '3:5:1', '3:6:2']
  );

  // 1 student per desk => 3 columns
  const singleSeatDesks = def.desks.map((d) => ({ ...d, seatsCount: 1 as const }));
  assert.strictEqual(getTotalSeatingColumns(singleSeatDesks), 3);
}

// Test 2: Variable desk capacities (2, 1, 2 => 5 columns)
console.log('Test 2: Variable students per desk (2, 1, 2 => 5 columns)...');
{
  let desks = createDefaultSeatingMapState().desks;
  desks = setDeskSeatsCount(desks, 1, 1);
  assert.strictEqual(getTotalSeatingColumns(desks), 5);
  const cols = deriveSeatingColumns(desks, {}, classes, sections);
  assert.deepStrictEqual(
    cols.map((c) => `${c.deskNumber}:${c.columnNumber}:${c.seatInDesk}`),
    ['1:1:1', '1:2:2', '2:3:1', '3:4:1', '3:5:2']
  );

  // Increasing desk count preserves existing desk capacities
  desks = setDeskCount(desks, 4);
  assert.strictEqual(desks.length, 4);
  assert.strictEqual(desks[1].seatsCount, 1);
  assert.strictEqual(getTotalSeatingColumns(desks), 7);
}

// Test 3: Independent column sources & auto-fill mixing classes/sections
console.log('Test 3: Mixing students from different classes and sections...');
{
  const state = createDefaultSeatingMapState();
  state.columnSources = {
    '0': { classId: 'c-4s', sectionId: 's-4sa' },
    '1': { classId: 'c-5s', sectionId: 's-5sb' },
    '2': { classId: 'c-6a', sectionId: 's-6ac' },
  };
  const col0Students = getStudentsForColumnSource(state.columnSources['0'], students);
  assert.deepStrictEqual(
    col0Students.map((s) => s.id),
    ['st-1', 'st-2', 'st-3']
  );

  const filled = autoFillAllColumnsFromSources(state, students);
  assert.strictEqual(filled[getSeatKey(0, 0)]?.kind, 'student');
  assert.strictEqual((filled[getSeatKey(0, 0)] as any).studentId, 'st-1');
  assert.strictEqual((filled[getSeatKey(0, 1)] as any).studentId, 'st-4');
  assert.strictEqual((filled[getSeatKey(0, 2)] as any).studentId, 'st-6');
  assert.strictEqual((filled[getSeatKey(1, 0)] as any).studentId, 'st-2');
  assert.strictEqual((filled[getSeatKey(1, 1)] as any).studentId, 'st-5');
  assert.strictEqual((filled[getSeatKey(1, 2)] as any).studentId, 'st-7');

  // Verify no duplicates across entire map
  const assigned = getAssignedStudentIds(filled);
  assert.strictEqual(assigned.size, 7);
}

// Test 4: Manual assignment, replacement, uniqueness, and Drag & Drop move/swap
console.log('Test 4: Manual assignment, uniqueness, replacement, and move/swap...');
{
  let cells: Record<string, SeatingCellValue> = {};
  cells = assignStudentToSeat(cells, 0, 0, 'st-1');
  cells = assignStudentToSeat(cells, 0, 1, 'st-4');
  cells = assignStudentToSeat(cells, 2, 3, 'st-6');

  // Assigning st-1 to a new seat moves it (zero duplicates) and preserves st-4 & st-6
  cells = assignStudentToSeat(cells, 1, 2, 'st-1');
  assert.strictEqual(cells[getSeatKey(0, 0)], undefined);
  assert.strictEqual(findStudentSeatKey(cells, 'st-1'), getSeatKey(1, 2));
  assert.strictEqual(findStudentSeatKey(cells, 'st-4'), getSeatKey(0, 1));
  assert.strictEqual(findStudentSeatKey(cells, 'st-6'), getSeatKey(2, 3));

  // Replacing st-4 with st-2 returns st-4 to available pool
  cells = assignStudentToSeat(cells, 0, 1, 'st-2');
  assert.strictEqual(findStudentSeatKey(cells, 'st-2'), getSeatKey(0, 1));
  assert.strictEqual(findStudentSeatKey(cells, 'st-4'), null);

  // Swap across columns (st-2 <-> st-6)
  cells = moveOrSwapSeat(cells, getSeatKey(0, 1), getSeatKey(2, 3));
  assert.strictEqual(findStudentSeatKey(cells, 'st-6'), getSeatKey(0, 1));
  assert.strictEqual(findStudentSeatKey(cells, 'st-2'), getSeatKey(2, 3));
  // Untouched student stays put
  assert.strictEqual(findStudentSeatKey(cells, 'st-1'), getSeatKey(1, 2));

  // Move within same column to empty seat
  cells = moveOrSwapSeat(cells, getSeatKey(1, 2), getSeatKey(4, 2));
  assert.strictEqual(cells[getSeatKey(1, 2)], undefined);
  assert.strictEqual(findStudentSeatKey(cells, 'st-1'), getSeatKey(4, 2));

  // Clear single seat returns student to pool
  cells = clearStudentFromSeat(cells, 4, 2);
  assert.strictEqual(findStudentSeatKey(cells, 'st-1'), null);
}

// Test 5: X (blocked) cells reject assign, swap, and auto-fill
console.log('Test 5: X (blocked) mark lifecycle...');
{
  let cells: Record<string, SeatingCellValue> = {};
  cells = assignStudentToSeat(cells, 0, 0, 'st-1');
  cells = assignStudentToSeat(cells, 0, 1, 'st-2');

  // Toggle X on occupied seat => blocks it and returns st-1 to pool
  cells = toggleSeatBlocked(cells, 0, 0);
  assert.strictEqual(cells[getSeatKey(0, 0)]?.kind, 'blocked');
  assert.strictEqual(findStudentSeatKey(cells, 'st-1'), null);

  // Assigning to X cell is strictly rejected
  const afterAssign = assignStudentToSeat(cells, 0, 0, 'st-3');
  assert.strictEqual(afterAssign[getSeatKey(0, 0)]?.kind, 'blocked');
  assert.strictEqual(findStudentSeatKey(afterAssign, 'st-3'), null);

  // Moving/swapping into X cell is strictly rejected
  const afterMove = moveOrSwapSeat(cells, getSeatKey(0, 1), getSeatKey(0, 0));
  assert.strictEqual(afterMove[getSeatKey(0, 0)]?.kind, 'blocked');
  assert.strictEqual(findStudentSeatKey(afterMove, 'st-2'), getSeatKey(0, 1));

  // Auto-fill skips X cell
  const filled = autoFillColumnFromSource(cells, 0, 3, [students[0], students[2]], false);
  assert.strictEqual(filled[getSeatKey(0, 0)]?.kind, 'blocked');
  assert.strictEqual((filled[getSeatKey(1, 0)] as any).studentId, 'st-1');
  assert.strictEqual((filled[getSeatKey(2, 0)] as any).studentId, 'st-3');

  // Clear all students preserves X mark
  const clearedKeepX = clearAllStudents(filled, true);
  assert.strictEqual(clearedKeepX[getSeatKey(0, 0)]?.kind, 'blocked');
  assert.strictEqual(getAssignedStudentIds(clearedKeepX).size, 0);

  // Unblocking X makes seat reusable
  const unblocked = toggleSeatBlocked(clearedKeepX, 0, 0);
  assert.strictEqual(unblocked[getSeatKey(0, 0)], undefined);
  const reused = assignStudentToSeat(unblocked, 0, 0, 'st-5');
  assert.strictEqual(findStudentSeatKey(reused, 'st-5'), getSeatKey(0, 0));
}

// Test 6: Paper dimensions, margins, readability warnings, and automatic pagination
console.log('Test 6: Paper sizes, orientations, margins, and auto pagination...');
{
  const state = createDefaultSeatingMapState();
  const a4Land = calculateSeatingMapMetrics(state.layout, state.desks, 5);
  assert.strictEqual(a4Land.valid, true);
  assert.strictEqual(a4Land.paperWidthMm, 297);
  assert.strictEqual(a4Land.paperHeightMm, 210);
  assert.strictEqual(a4Land.totalPages, 1);
  assert.ok(a4Land.totalUsedWidthMm <= a4Land.paperWidthMm + 0.01);
  assert.ok(a4Land.totalUsedHeightMm <= a4Land.paperHeightMm + 0.01);

  // A3 Portrait
  const a3Port = calculateSeatingMapMetrics(
    { ...state.layout, paperSize: 'A3', orientation: 'portrait', marginTopMm: 40 },
    state.desks,
    5
  );
  assert.strictEqual(a3Port.valid, true);
  assert.strictEqual(a3Port.paperWidthMm, 297);
  assert.strictEqual(a3Port.paperHeightMm, 420);
  assert.strictEqual(a3Port.usableHeightMm, 420 - 40 - 8);

  // Letter Portrait with 6 cols => tight width warning
  const letterTight = calculateSeatingMapMetrics(
    { ...state.layout, paperSize: 'Letter', orientation: 'portrait', marginLeftMm: 20, marginRightMm: 20 },
    state.desks,
    5
  );
  assert.strictEqual(letterTight.paperWidthMm, 215.9);
  assert.strictEqual(letterTight.isTightWidth, true);

  // Large rowCount triggers automatic clean multi-page pagination
  const multiPage = calculateSeatingMapMetrics(state.layout, state.desks, 14);
  assert.strictEqual(multiPage.valid, true);
  assert.strictEqual(multiPage.isMultiPage, true);
  assert.ok(multiPage.totalPages >= 2);
  const allRowIndices = multiPage.pages.flatMap((p) => p.rowIndices);
  assert.strictEqual(allRowIndices.length, 14);
  assert.deepStrictEqual(allRowIndices, Array.from({ length: 14 }, (_, i) => i));

  // Invalid excessive margins blocked cleanly
  const overflow = calculateSeatingMapMetrics(
    { ...state.layout, marginTopMm: 180, marginBottomMm: 60 },
    state.desks,
    5
  );
  assert.strictEqual(overflow.valid, false);
  assert.ok(overflow.errors.length > 0);
}

// Test 7: Isolated Print/PDF HTML & Document rendering
console.log('Test 7: Isolated print/PDF HTML and Document rendering...');
{
  const state = createDefaultSeatingMapState();
  state.desks = setDeskSeatsCount(state.desks, 1, 1); // 5 columns
  state.layout.title = 'قاعة الامتحان 1';
  state.layout.marginTopMm = 30;
  state.columnSources = {
    '0': { classId: 'c-4s', sectionId: 's-4sa' },
    '2': { classId: 'c-6a', sectionId: 's-6ac' },
  };
  state.cells = assignStudentToSeat({}, 0, 0, 'st-1');
  state.cells = assignStudentToSeat(state.cells, 0, 2, 'st-6');
  state.cells = toggleSeatBlocked(state.cells, 1, 1);

  const columns = deriveSeatingColumns(state.desks, state.columnSources, classes, sections);
  const deskGroups = groupColumnsByDesk(state.desks, columns);
  const metrics = calculateSeatingMapMetrics(state.layout, state.desks, state.rowCount);
  const studentsById = new Map(students.map((s) => [s.id, s]));
  const classNameById = new Map(classes.map((c) => [c.id, c.name]));
  const sectionNameById = new Map(sections.map((s) => [s.id, s.name]));

  const markup = ReactDOMServer.renderToStaticMarkup(
    React.createElement(SeatingMapDocument, {
      deskGroups,
      cells: state.cells,
      studentsById,
      classNameById,
      sectionNameById,
      metrics,
      title: state.layout.title,
      isPreview: false,
    })
  );

  assert.ok(markup.includes('seating-map-print-root'));
  assert.ok(markup.includes('seating-map-page'));
  assert.ok(markup.includes('data-seating-grid="direct"'));
  assert.ok(markup.includes('data-numbering-enabled="false"'));
  // Unnecessary chrome strictly removed from printed/previewed map
  assert.ok(!markup.includes('الرحلة 1'));
  assert.ok(!markup.includes('الرحلة 2'));
  assert.ok(!markup.includes('الرحلة 3'));
  assert.ok(!markup.includes('data-desk-header'));
  assert.ok(!markup.includes('data-column-header'));
  assert.ok(!markup.includes('data-row-index'));
  // Zero sequence numbers when numbering is OFF by default
  assert.ok(!markup.includes('data-seating-field="sequence"'));
  assert.ok(markup.includes('أحمد علي'));
  assert.ok(markup.includes('زينب طارق'));
  assert.ok(markup.includes('✕'));
  assert.ok(markup.includes('padding-top:30mm'));

  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = markup;
  const rootEl = tempDiv.firstElementChild as HTMLElement;
  const isolatedHtml = buildIsolatedReportHtml(rootEl, true, 'A4');
  assert.ok(isolatedHtml.includes('size: A4 landscape !important'));
  assert.ok(isolatedHtml.includes('margin: 0 !important'));
  assert.ok(isolatedHtml.includes('.seating-map-page'));
  assert.ok(isolatedHtml.includes('Zahra Arabic'));
  assert.ok(isolatedHtml.includes('dir="rtl"'));
  assert.ok(!isolatedHtml.includes('data-seating-field="sequence"'));
}

// Test 8: Storage isolation & SSR verification (Exam Slips untouched!)
console.log('Test 8: Storage isolation and ExamSlipsView SSR preservation...');
{
  localStorage.clear();
  // Save an Exam Slips custom order first
  saveExamSlipsCustomOrder(yearId, {
    classOrder: ['c-6a', 'c-4s', 'c-5s'],
    sectionOrderByClass: {},
  });

  // Save a Seating Map state
  const mapState = createDefaultSeatingMapState();
  mapState.rowCount = 7;
  mapState.cells = assignStudentToSeat({}, 0, 0, 'st-1');
  // Inject corrupted duplicate student to verify sanitization strips duplicates
  const sanitized = sanitizeSeatingMapState({
    ...mapState,
    cells: {
      '0:0': { kind: 'student', studentId: 'st-1' },
      '2:3': { kind: 'student', studentId: 'st-1' },
      '1:1': { kind: 'blocked' },
    },
  });
  assert.ok(sanitized);
  assert.strictEqual(Object.values(sanitized!.cells).filter((v) => v.kind === 'student').length, 1);
  assert.strictEqual(sanitized!.cells['1:1']?.kind, 'blocked');

  saveSeatingMapState(yearId, mapState);
  assert.ok(localStorage.getItem(SEATING_MAP_STORAGE_KEY));
  const reloadedMap = loadSeatingMapState(yearId);
  assert.strictEqual(reloadedMap.rowCount, 7);
  assert.strictEqual(findStudentSeatKey(reloadedMap.cells, 'st-1'), '0:0');

  // Exam Slips storage remains 100% intact
  const slipsOrder = loadExamSlipsCustomOrder(yearId);
  assert.ok(localStorage.getItem(EXAM_SLIPS_CUSTOM_ORDER_STORAGE_KEY));
  assert.deepStrictEqual(slipsOrder?.classOrder, ['c-6a', 'c-4s', 'c-5s']);

  // ExamSlipsView renders both tabs with Exam Slips active by default
  const viewHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ExamSlipsView, {
      academicYears,
      classes,
      sections,
      subjects: [],
      students,
      grades: {},
      settings: baseSettings,
    })
  );
  assert.ok(viewHtml.includes('data-testid="tab-exam-slips"'));
  assert.ok(viewHtml.includes('data-testid="tab-seating-map"'));
  assert.ok(viewHtml.includes('ترتيب خرائط الشعب'));
  assert.ok(viewHtml.includes('metric-included-students'));

  // SeatingMapSection renders independently cleanly
  const seatingHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(SeatingMapSection, {
      academicYears,
      classes,
      sections,
      students,
    })
  );
  assert.ok(seatingHtml.includes('data-testid="seating-map-section"'));
  assert.ok(seatingHtml.includes('seating-map-preview-btn'));
  assert.ok(seatingHtml.includes('seating-map-print'));
  assert.ok(seatingHtml.includes('seating-map-export-pdf'));
  assert.ok(seatingHtml.includes('seating-student-search'));
}

// Test 9: Optional numbering (OFF by default), text formatting, and free text boxes
console.log('Test 9: Optional numbering, student box text styling, and free text boxes...');
{
  const def = createDefaultSeatingMapState();
  assert.strictEqual(def.numbering.enabled, false);
  assert.strictEqual(DEFAULT_SEATING_NUMBERING.enabled, false);

  // Legacy saved state without numbering property stays strictly OFF
  const legacySanitized = sanitizeSeatingMapState({
    rowCount: 5,
    desks: def.desks,
    columnSources: {},
    cells: { '0:0': { kind: 'student', studentId: 'st-1' } },
    layout: def.layout,
  });
  assert.ok(legacySanitized);
  assert.strictEqual(legacySanitized!.numbering.enabled, false);

  const studentsById = new Map(students.map((s) => [s.id, s]));
  const classNameById = new Map(classes.map((c) => [c.id, c.name]));
  const sectionNameById = new Map(sections.map((s) => [s.id, s.name]));

  // Prepare mixed map with an empty seat and a blocked (X) seat
  let cells: Record<string, SeatingCellValue> = {};
  cells = assignStudentToSeat(cells, 0, 0, 'st-1'); // 4s/a
  cells = toggleSeatBlocked(cells, 1, 0);          // X skipped
  cells = assignStudentToSeat(cells, 2, 0, 'st-2'); // 4s/a
  cells = assignStudentToSeat(cells, 0, 1, 'st-4'); // 5s/b
  cells = assignStudentToSeat(cells, 1, 1, 'st-6'); // 6a/c
  cells = assignStudentToSeat(cells, 2, 1, 'st-3'); // 4s/a

  // OFF => empty map
  const offSeq = computeSeatingSequences(def.desks, 5, cells, studentsById, {
    ...DEFAULT_SEATING_NUMBERING,
    enabled: false,
  });
  assert.strictEqual(offSeq.size, 0);

  // global mode starting at 10
  const globalSeq = computeSeatingSequences(def.desks, 5, cells, studentsById, {
    ...DEFAULT_SEATING_NUMBERING,
    enabled: true,
    mode: 'global',
    startNumber: 10,
  });
  assert.strictEqual(globalSeq.get('0:0'), 10);
  assert.strictEqual(globalSeq.get('1:0'), undefined); // blocked
  assert.strictEqual(globalSeq.get('2:0'), 11);
  assert.strictEqual(globalSeq.get('0:1'), 12);
  assert.strictEqual(globalSeq.get('1:1'), 13);
  assert.strictEqual(globalSeq.get('2:1'), 14);

  // Auto-update after swap (0:0 <-> 2:1)
  const swappedCells = moveOrSwapSeat(cells, '0:0', '2:1');
  const swappedGlobalSeq = computeSeatingSequences(def.desks, 5, swappedCells, studentsById, {
    ...DEFAULT_SEATING_NUMBERING,
    enabled: true,
    mode: 'global',
    startNumber: 1,
  });
  assert.strictEqual(swappedGlobalSeq.get('0:0'), 1);
  assert.strictEqual(swappedGlobalSeq.get('2:1'), 5);

  // per_class mode
  const perClassSeq = computeSeatingSequences(def.desks, 5, cells, studentsById, {
    ...DEFAULT_SEATING_NUMBERING,
    enabled: true,
    mode: 'per_class',
    startNumber: 1,
  });
  assert.strictEqual(perClassSeq.get('0:0'), 1); // c-4s #1
  assert.strictEqual(perClassSeq.get('2:0'), 2); // c-4s #2
  assert.strictEqual(perClassSeq.get('0:1'), 1); // c-5s #1
  assert.strictEqual(perClassSeq.get('1:1'), 1); // c-6a #1
  assert.strictEqual(perClassSeq.get('2:1'), 3); // c-4s #3

  // per_section mode
  const perSectionSeq = computeSeatingSequences(def.desks, 5, cells, studentsById, {
    ...DEFAULT_SEATING_NUMBERING,
    enabled: true,
    mode: 'per_section',
    startNumber: 5,
  });
  assert.strictEqual(perSectionSeq.get('0:0'), 5); // c-4s/s-4sa #1
  assert.strictEqual(perSectionSeq.get('2:0'), 6); // c-4s/s-4sa #2
  assert.strictEqual(perSectionSeq.get('0:1'), 5); // c-5s/s-5sb #1
  assert.strictEqual(perSectionSeq.get('2:1'), 7); // c-4s/s-4sa #3

  // Custom textStyle, independent numbering styling, and multiple free text boxes
  const customNumbering = {
    ...DEFAULT_SEATING_NUMBERING,
    enabled: true,
    mode: 'global' as const,
    startNumber: 1,
    fontFamily: 'Cairo' as const,
    fontSizeMm: 2.8,
    fontWeight: 'bold' as const,
    color: '#059669',
    position: 'top-left' as const,
  };
  const customTextStyle = {
    ...DEFAULT_SEATING_TEXT_STYLE,
    fontFamily: 'Amiri' as const,
    nameFontSizeMm: 4.1,
    metaScaleRatio: 0.7,
    fontWeight: 'normal' as const,
    textAlign: 'right' as const,
    verticalAlign: 'flex-start' as const,
    nameColor: '#1e293b',
    metaColor: '#64748b',
  };
  const box1 = {
    ...createSeatingTextBox('مدرسة النجاح', 297, 0),
    xMm: 12,
    yMm: 5,
    widthMm: 70,
    heightMm: 10,
  };
  const box2 = {
    ...createSeatingTextBox('امتحان الرياضيات', 297, 1),
    xMm: 180,
    yMm: 5,
    widthMm: 65,
    heightMm: 10,
    showBorder: true,
  };
  const sanitizedWithBoxes = sanitizeSeatingMapState({
    ...def,
    numbering: customNumbering,
    textStyle: customTextStyle,
    textBoxes: [box1, box2],
  });
  assert.ok(sanitizedWithBoxes);
  assert.strictEqual(sanitizedWithBoxes!.numbering.enabled, true);
  assert.strictEqual(sanitizedWithBoxes!.textBoxes.length, 2);
  assert.strictEqual(sanitizedWithBoxes!.textStyle.fontFamily, 'Amiri');

  const columns = deriveSeatingColumns(def.desks, {}, classes, sections);
  const deskGroups = groupColumnsByDesk(def.desks, columns);
  const metrics = calculateSeatingMapMetrics(def.layout, def.desks, 5);

  // Print/PDF mode (isPreview: false): no resize handle, exact mm positions, styled sequence & text
  const printMarkup = ReactDOMServer.renderToStaticMarkup(
    React.createElement(SeatingMapDocument, {
      deskGroups,
      cells,
      studentsById,
      classNameById,
      sectionNameById,
      metrics,
      numbering: customNumbering,
      textStyle: customTextStyle,
      textBoxes: [box1, box2],
      selectedTextBoxId: box1.id,
      isPreview: false,
    })
  );
  assert.ok(printMarkup.includes('data-numbering-enabled="true"'));
  assert.ok(printMarkup.includes('data-seating-field="sequence"'));
  assert.ok(printMarkup.includes('color:#059669'));
  assert.ok(printMarkup.includes('font-size:2.8mm'));
  assert.ok(printMarkup.includes('left:1.1mm'));
  assert.ok(printMarkup.includes('font-size:4.1mm'));
  assert.ok(printMarkup.includes('color:#1e293b'));
  assert.ok(printMarkup.includes('color:#64748b'));
  assert.ok(printMarkup.includes('مدرسة النجاح'));
  assert.ok(printMarkup.includes('امتحان الرياضيات'));
  assert.ok(printMarkup.includes('left:12mm;top:5mm;width:70mm;height:10mm'));
  assert.ok(printMarkup.includes('left:180mm;top:5mm;width:65mm;height:10mm'));
  // Resize handle strictly omitted in print/PDF output
  assert.ok(!printMarkup.includes('data-textbox-resize-handle'));

  // Preview mode (isPreview: true): shows resize handle for selected text box when callback provided
  const previewMarkup = ReactDOMServer.renderToStaticMarkup(
    React.createElement(SeatingMapDocument, {
      deskGroups,
      cells,
      studentsById,
      classNameById,
      sectionNameById,
      metrics,
      numbering: customNumbering,
      textStyle: customTextStyle,
      textBoxes: [box1, box2],
      selectedTextBoxId: box1.id,
      onTextBoxPointerDown: () => {},
      onTextBoxResizePointerDown: () => {},
      isPreview: true,
    })
  );
  assert.ok(previewMarkup.includes(`data-textbox-resize-handle="${box1.id}"`));
}

console.log('✓ All Seating Map tests passed successfully!');
