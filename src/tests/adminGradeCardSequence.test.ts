import assert from 'node:assert';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';

// Polyfill browser globals for Node.js environment before importing storage module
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

// Dynamically import project modules after globals polyfill
const {
  db,
  LocalStorageEngine,
  DEFAULT_ADMIN_CARD_TEMPLATE,
  DEFAULT_ADMIN_SCHOOL_NAME_ELEMENT_ID,
  DEFAULT_ADMIN_SCHOOL_NAME_TEXT,
} = await import('../services/storage');
const {
  calculateAdminStudentSequences,
  buildAdminSequencePreviewSummaries,
  resolveAdminSequenceGroups,
} = await import('../utils/adminSequenceUtils');
const {
  resolveStudentCardDynamicValue,
  resolveTextWithDynamicTokens,
} = await import('../components/Reports/StudentCardCanvas');
import {
  AdminCardSequenceOrderConfig,
  AppSettings,
  SchoolClass,
  Section,
  Student,
} from '../types';

console.log('--- Running Admin Grade Card Sequence & Custom Order Tests ---');

// Helper to create N students in a section
function makeStudents(
  prefix: string,
  count: number,
  academicYearId: string,
  classId: string,
  sectionId: string,
  seatStart = 100
): Student[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `${prefix}-${idx + 1}`,
    name: `طالب ${prefix} ${String(idx + 1).padStart(3, '0')}`,
    seatNumber: seatStart + idx,
    registrationNumber: `REG-${prefix}-${idx + 1}`,
    academicYearId,
    classId,
    sectionId,
  }));
}

const mockClasses: SchoolClass[] = [
  { id: 'c1', name: 'الرابع العلمي', stage: 'إعدادي', classType: 'non_final', order: 1, academicYearId: 'y2026' },
  { id: 'c2', name: 'الرابع الأدبي', stage: 'إعدادي', classType: 'non_final', order: 2, academicYearId: 'y2026' },
  { id: 'c3', name: 'الخامس العلمي', stage: 'إعدادي', classType: 'non_final', order: 3, academicYearId: 'y2026' },
  { id: 'c4', name: 'السادس العلمي', stage: 'إعدادي', classType: 'final', order: 4, academicYearId: 'y2026' },
  { id: 'c5', name: 'السادس الأدبي', stage: 'إعدادي', classType: 'final', order: 5, academicYearId: 'y2026' },
];

const mockSections: Section[] = [
  { id: 'sec-c1-a', classId: 'c1', name: 'أ' },
  { id: 'sec-c1-b', classId: 'c1', name: 'ب' },
  { id: 'sec-c2-a', classId: 'c2', name: 'أ' },
  { id: 'sec-c3-a', classId: 'c3', name: 'أ' },
  { id: 'sec-c4-a', classId: 'c4', name: 'أ' },
  { id: 'sec-c5-a', classId: 'c5', name: 'أ' },
];

// Test 1: Prompt example verification (30, 25, 28 students across non-final sections + independent final group)
console.log('Test 1: Independent non-final (1..83) and final (1..22) sequence generation...');
{
  const students: Student[] = [
    ...makeStudents('c1a', 30, 'y2026', 'c1', 'sec-c1-a', 100), // 1..30
    ...makeStudents('c1b', 25, 'y2026', 'c1', 'sec-c1-b', 200), // 31..55
    ...makeStudents('c2a', 28, 'y2026', 'c2', 'sec-c2-a', 300), // 56..83
    ...makeStudents('c4a', 12, 'y2026', 'c4', 'sec-c4-a', 400), // final 1..12
    ...makeStudents('c5a', 10, 'y2026', 'c5', 'sec-c5-a', 500), // final 13..22
  ];

  const seqMap = calculateAdminStudentSequences(students, mockClasses, mockSections, 'y2026');

  assert.strictEqual(seqMap['c1a-1'], 1);
  assert.strictEqual(seqMap['c1a-30'], 30);
  assert.strictEqual(seqMap['c1b-1'], 31);
  assert.strictEqual(seqMap['c1b-25'], 55);
  assert.strictEqual(seqMap['c2a-1'], 56);
  assert.strictEqual(seqMap['c2a-28'], 83);

  // Final group starts independently at 1
  assert.strictEqual(seqMap['c4a-1'], 1);
  assert.strictEqual(seqMap['c4a-12'], 12);
  assert.strictEqual(seqMap['c5a-1'], 13);
  assert.strictEqual(seqMap['c5a-10'], 22);

  // Separate single-section export simulation: exporting ONLY sec-c1-b MUST still show 31..55!
  const singleSectionExportStudents = students.filter((s) => s.sectionId === 'sec-c1-b');
  const exportedSequences = singleSectionExportStudents.map((s) => seqMap[s.id]);
  assert.strictEqual(exportedSequences[0], 31, 'Single-section export must NOT restart at 1');
  assert.strictEqual(exportedSequences[exportedSequences.length - 1], 55);

  // Original seatNumber and registrationNumber remain untouched
  assert.strictEqual(students[30].seatNumber, 200);
  assert.strictEqual(students[30].registrationNumber, 'REG-c1b-1');
  console.log('✓ Test 1 passed.');
}

// Test 2: Custom Drag-and-Drop ordering & live preview summaries
console.log('Test 2: Custom section order updates sequences & live preview ranges...');
{
  const students: Student[] = [
    ...makeStudents('c1a', 30, 'y2026', 'c1', 'sec-c1-a', 100),
    ...makeStudents('c1b', 25, 'y2026', 'c1', 'sec-c1-b', 200),
    ...makeStudents('c2a', 28, 'y2026', 'c2', 'sec-c2-a', 300),
    ...makeStudents('c4a', 12, 'y2026', 'c4', 'sec-c4-a', 400),
    ...makeStudents('c5a', 10, 'y2026', 'c5', 'sec-c5-a', 500),
  ];

  // Reverse custom order:
  // Non-final: c2-a (28) -> c1-b (25) -> c1-a (30) -> c3-a (0)
  // Final: c5-a (10) -> c4-a (12)
  const customOrder: AdminCardSequenceOrderConfig = {
    academicYearId: 'y2026',
    nonFinalSectionIds: ['sec-c2-a', 'sec-c1-b', 'sec-c1-a', 'sec-c3-a'],
    finalSectionIds: ['sec-c5-a', 'sec-c4-a'],
  };

  const seqMap = calculateAdminStudentSequences(
    students,
    mockClasses,
    mockSections,
    'y2026',
    customOrder
  );

  assert.strictEqual(seqMap['c2a-1'], 1);
  assert.strictEqual(seqMap['c2a-28'], 28);
  assert.strictEqual(seqMap['c1b-1'], 29);
  assert.strictEqual(seqMap['c1b-25'], 53);
  assert.strictEqual(seqMap['c1a-1'], 54);
  assert.strictEqual(seqMap['c1a-30'], 83);

  assert.strictEqual(seqMap['c5a-1'], 1);
  assert.strictEqual(seqMap['c5a-10'], 10);
  assert.strictEqual(seqMap['c4a-1'], 11);
  assert.strictEqual(seqMap['c4a-12'], 22);

  const preview = buildAdminSequencePreviewSummaries(
    students,
    mockClasses,
    mockSections,
    'y2026',
    customOrder
  );
  assert.strictEqual(preview.nonFinalTotalStudents, 83);
  assert.strictEqual(preview.finalTotalStudents, 22);
  assert.deepStrictEqual(
    preview.nonFinalSummaries.map((s: any) => [s.sectionId, s.rangeStart, s.rangeEnd]),
    [
      ['sec-c2-a', 1, 28],
      ['sec-c1-b', 29, 53],
      ['sec-c1-a', 54, 83],
      ['sec-c3-a', null, null],
    ]
  );
  console.log('✓ Test 2 passed.');
}

// Test 3: Dynamic updates on add student, delete student, move student, add section, toggle classType
console.log('Test 3: Add, delete, move student, new section, and classType change...');
{
  const baseOrder: AdminCardSequenceOrderConfig = {
    academicYearId: 'y2026',
    nonFinalSectionIds: ['sec-c1-a', 'sec-c1-b', 'sec-c2-a', 'sec-c3-a'],
    finalSectionIds: ['sec-c4-a', 'sec-c5-a'],
  };

  let students: Student[] = [
    ...makeStudents('c1a', 3, 'y2026', 'c1', 'sec-c1-a', 1), // 1,2,3
    ...makeStudents('c1b', 2, 'y2026', 'c1', 'sec-c1-b', 1), // 4,5
    ...makeStudents('c4a', 2, 'y2026', 'c4', 'sec-c4-a', 1), // final 1,2
  ];

  // 3a. Add a student to sec-c1-a -> gets seq 4, shifting sec-c1-b to 5,6
  students = [
    ...students,
    { id: 'c1a-4', name: 'طالب c1a 004', seatNumber: 99, academicYearId: 'y2026', classId: 'c1', sectionId: 'sec-c1-a' },
  ];
  let seqMap = calculateAdminStudentSequences(students, mockClasses, mockSections, 'y2026', baseOrder);
  assert.strictEqual(seqMap['c1a-4'], 4);
  assert.strictEqual(seqMap['c1b-1'], 5);
  assert.strictEqual(seqMap['c1b-2'], 6);

  // 3b. Delete student c1a-2 -> sec-c1-a has 3 students (1,2,3), sec-c1-b closes gap to 4,5 (no gaps!)
  students = students.filter((s) => s.id !== 'c1a-2');
  seqMap = calculateAdminStudentSequences(students, mockClasses, mockSections, 'y2026', baseOrder);
  assert.strictEqual(seqMap['c1a-1'], 1);
  assert.strictEqual(seqMap['c1a-3'], 2);
  assert.strictEqual(seqMap['c1a-4'], 3);
  assert.strictEqual(seqMap['c1b-1'], 4);
  assert.strictEqual(seqMap['c1b-2'], 5);

  // 3c. Move student c1a-4 from sec-c1-a to sec-c1-b
  students = students.map((s) =>
    s.id === 'c1a-4' ? { ...s, sectionId: 'sec-c1-b' } : s
  );
  seqMap = calculateAdminStudentSequences(students, mockClasses, mockSections, 'y2026', baseOrder);
  assert.strictEqual(seqMap['c1a-1'], 1);
  assert.strictEqual(seqMap['c1a-3'], 2);
  assert.strictEqual(seqMap['c1b-1'], 3);
  assert.strictEqual(seqMap['c1b-2'], 4);
  assert.strictEqual(seqMap['c1a-4'], 5);

  // 3d. Add a new section sec-c1-c -> automatically appears in nonFinalSections
  const expandedSections: Section[] = [
    ...mockSections,
    { id: 'sec-c1-c', classId: 'c1', name: 'ج' },
  ];
  const resolved = resolveAdminSequenceGroups(mockClasses, expandedSections, 'y2026', baseOrder);
  assert.ok(
    resolved.nonFinalSections.some((e: any) => e.section.id === 'sec-c1-c'),
    'Newly added section must appear automatically in non-final group'
  );

  // 3e. Toggle class c1 from non_final to final -> c1 sections move to final group cleanly
  const toggledClasses = mockClasses.map((c) =>
    c.id === 'c1' ? { ...c, classType: 'final' as const } : c
  );
  const resolvedToggled = resolveAdminSequenceGroups(toggledClasses, mockSections, 'y2026', baseOrder);
  assert.ok(!resolvedToggled.nonFinalSections.some((e: any) => e.schoolClass.id === 'c1'));
  assert.ok(resolvedToggled.finalSections.some((e: any) => e.schoolClass.id === 'c1'));

  seqMap = calculateAdminStudentSequences(students, toggledClasses, mockSections, 'y2026', baseOrder);
  // c4a (order 4) was in baseOrder.finalSectionIds before newly moved c1 sections -> 1, 2; then c1 starts at 3!
  assert.strictEqual(seqMap['c4a-1'], 1);
  assert.strictEqual(seqMap['c4a-2'], 2);
  assert.strictEqual(seqMap['c1a-1'], 3);
  console.log('✓ Test 3 passed.');
}

// Test 4: LocalStorageEngine persistence & SQLite settings persistence across restart
console.log('Test 4: LocalStorageEngine & SQLite persistence across reload...');
{
  // Save via LocalStorageEngine (web/localStorage mode)
  const orderToSave: AdminCardSequenceOrderConfig = {
    academicYearId: 'y2026',
    nonFinalSectionIds: ['sec-c2-a', 'sec-c1-b', 'sec-c1-a'],
    finalSectionIds: ['sec-c5-a', 'sec-c4-a'],
  };

  const prevSettingsSnapshot = JSON.stringify(db.getState().settings);
  const saveResult = await db.saveAdminCardSequenceOrder(orderToSave);
  assert.strictEqual(saveResult.success, true);

  const loadedOrder = db.getAdminCardSequenceOrder('y2026');
  assert.ok(loadedOrder);
  assert.deepStrictEqual(loadedOrder.nonFinalSectionIds, ['sec-c2-a', 'sec-c1-b', 'sec-c1-a']);
  assert.deepStrictEqual(loadedOrder.finalSectionIds, ['sec-c5-a', 'sec-c4-a']);

  // Verify AppSettings were NOT modified
  assert.strictEqual(
    JSON.stringify(db.getState().settings),
    prevSettingsSnapshot,
    'General AppSettings must remain completely untouched'
  );

  // Simulate app reload in LocalStorageEngine
  const engine2 = new LocalStorageEngine();
  const reloadedOrder = engine2.getAdminCardSequenceOrder('y2026');
  assert.ok(reloadedOrder);
  assert.deepStrictEqual(reloadedOrder.nonFinalSectionIds, ['sec-c2-a', 'sec-c1-b', 'sec-c1-a']);

  // Test real SQLite persistence via electron/database.cjs
  process.env.NODE_ENV = 'test';
  await sqliteDb._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data-admin-seq');
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testDataDir, { recursive: true });
  const prevCwd = process.cwd();
  process.chdir(testDataDir);
  try {
    sqliteDb._reopenDb();
    await sqliteDb.initDb();
    await sqliteDb.saveSettings('admin_card_sequence_order', { y2026: loadedOrder });
    await sqliteDb._closeDb();
    sqliteDb._reopenDb();
    const allData = await sqliteDb.loadAll();
    const row = (allData.settings || []).find((r: any) => r.key === 'admin_card_sequence_order');
    assert.ok(row, 'SQLite settings table must persist admin_card_sequence_order across restart');
    const parsedFromSqlite = JSON.parse(row.value);
    assert.deepStrictEqual(parsedFromSqlite.y2026.nonFinalSectionIds, ['sec-c2-a', 'sec-c1-b', 'sec-c1-a']);
    assert.deepStrictEqual(parsedFromSqlite.y2026.finalSectionIds, ['sec-c5-a', 'sec-c4-a']);
    await sqliteDb._closeDb();
  } finally {
    process.chdir(prevCwd);
    if (fs.existsSync(testDataDir)) {
      fs.rmSync(testDataDir, { recursive: true, force: true });
    }
  }
  console.log('✓ Test 4 passed.');
}

// Test 5: Admin School Name template element & dynamic token resolution
console.log('Test 5: Two-line centered school name & dynamic token resolution...');
{
  const adminTemplate = db.getAdminCardTemplate();
  const schoolNameEl = adminTemplate.elements.find(
    (el: any) =>
      el.id === DEFAULT_ADMIN_SCHOOL_NAME_ELEMENT_ID ||
      (el.type === 'text' && el.text?.includes('اعدادية داقوق للبنين'))
  );
  assert(schoolNameEl);
  assert.strictEqual(schoolNameEl.text, DEFAULT_ADMIN_SCHOOL_NAME_TEXT);
  assert.strictEqual(schoolNameEl.textAlign, 'center');
  assert.strictEqual(schoolNameEl.verticalAlign, 'middle');
  assert.ok(DEFAULT_ADMIN_CARD_TEMPLATE.elements.length >= 1);

  const dummySettings: AppSettings = {
    schoolName: 'اعدادية داقوق للبنين',
    directorName: 'أ. أحمد',
    examCommitteeHead: 'أ. محمد',
    city: 'كركوك',
    roundingRule: 'standard',
    maxScoreDefault: 100,
    passScoreDefault: 50,
    confirmPreviousTermEdits: false,
    theme: 'light',
  };
  const student: Student = {
    id: 's1',
    name: 'زيد علي',
    seatNumber: 105,
    academicYearId: 'y2026',
    classId: 'c1',
    sectionId: 'sec-c1-b',
  };

  assert.strictEqual(
    resolveStudentCardDynamicValue('seatNumber', {
      student,
      academicYearName: '2026–2027',
      className: 'الرابع العلمي',
      sectionName: 'ب',
      settings: dummySettings,
      adminStudentSequence: 31,
    }),
    '31'
  );
  assert.strictEqual(
    resolveTextWithDynamicTokens('التسلسل: {{seatNumber}}', {
      student,
      academicYearName: '2026–2027',
      className: 'الرابع العلمي',
      sectionName: 'ب',
      settings: dummySettings,
      adminStudentSequence: 31,
    }),
    'التسلسل: 31'
  );
  assert.strictEqual(
    resolveStudentCardDynamicValue('seatNumber', {
      student,
      academicYearName: '2026–2027',
      className: 'الرابع العلمي',
      sectionName: 'ب',
      settings: dummySettings,
    }),
    '—',
    'Admin sequence must never fall back to the original seat number'
  );
  assert.strictEqual(
    resolveStudentCardDynamicValue('adminSequence', {
      student,
      academicYearName: '2026–2027',
      className: 'الرابع العلمي',
      sectionName: 'ب',
      settings: dummySettings,
    }),
    '—',
    'Admin sequence token must remain blank when no administrative sequence exists'
  );
  console.log('✓ Test 5 passed.');
}

console.log('All Admin Grade Card Sequence & Custom Order tests passed! 🎉');
process.exit(0);
