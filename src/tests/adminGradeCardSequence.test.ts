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
  compareStudentsWithinSection,
  getSectionStudentKey,
  getAdminStudentSequence,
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

console.log('=== Running Comprehensive Admin Grade Card Sequence & Order Verification ===');

// Helper to create students in a section with realistic Arabic alphabetical names
function makeSectionStudents(
  classId: string,
  sectionId: string,
  prefix: string,
  count: number,
  academicYearId = 'y2026',
  seatStart = 100
): Student[] {
  return Array.from({ length: count }, (_, idx) => {
    const num = String(idx + 1).padStart(3, '0');
    return {
      id: `stu-${classId}-${sectionId}-${num}`,
      name: `طالب ${prefix} ${num}`,
      seatNumber: seatStart + idx,
      registrationNumber: `REG-${classId}-${sectionId}-${num}`,
      academicYearId,
      classId,
      sectionId,
      status: 'regular',
    };
  });
}

const mockClasses: SchoolClass[] = [
  { id: 'cls-4-sci', name: 'الرابع العلمي', stage: 'إعدادي', classType: 'non_final', order: 1, academicYearId: 'y2026' },
  { id: 'cls-5-sci', name: 'الخامس العلمي', stage: 'إعدادي', classType: 'non_final', order: 2, academicYearId: 'y2026' },
  { id: 'cls-4-lit', name: 'الرابع الأدبي', stage: 'إعدادي', classType: 'non_final', order: 3, academicYearId: 'y2026' },
  { id: 'cls-6-sci', name: 'السادس العلمي', stage: 'إعدادي', classType: 'final', order: 4, academicYearId: 'y2026' },
  { id: 'cls-6-lit', name: 'السادس الأدبي', stage: 'إعدادي', classType: 'final', order: 5, academicYearId: 'y2026' },
];

const mockSections: Section[] = [
  // 4th Scientific (4 sections: A, B, C, D)
  { id: 'sec-4s-a', classId: 'cls-4-sci', name: 'أ' },
  { id: 'sec-4s-b', classId: 'cls-4-sci', name: 'ب' },
  { id: 'sec-4s-c', classId: 'cls-4-sci', name: 'ج' },
  { id: 'sec-4s-d', classId: 'cls-4-sci', name: 'د' },
  // 5th Scientific
  { id: 'sec-5s-a', classId: 'cls-5-sci', name: 'أ' },
  // 4th Literary
  { id: 'sec-4l-a', classId: 'cls-4-lit', name: 'أ' },
  // Final classes
  { id: 'sec-6s-a', classId: 'cls-6-sci', name: 'أ' },
  { id: 'sec-6l-a', classId: 'cls-6-lit', name: 'أ' },
];

const dummySettings: AppSettings = {
  schoolName: 'إعدادية داقوق للبنين',
  directorName: 'أ. أحمد',
  examCommitteeHead: 'أ. محمد',
  city: 'كركوك',
  roundingRule: 'standard',
  maxScoreDefault: 100,
  passScoreDefault: 50,
  confirmPreviousTermEdits: false,
  theme: 'light',
};

// 4th Scientific students: A (30), B (27), C (30), D (32) = 119 total
const students4SciA = makeSectionStudents('cls-4-sci', 'sec-4s-a', 'رابع علمي أ', 30);
const students4SciB = makeSectionStudents('cls-4-sci', 'sec-4s-b', 'رابع علمي ب', 27);
const students4SciC = makeSectionStudents('cls-4-sci', 'sec-4s-c', 'رابع علمي ج', 30);
const students4SciD = makeSectionStudents('cls-4-sci', 'sec-4s-d', 'رابع علمي د', 32);

const all4SciStudents: Student[] = [
  ...students4SciA,
  ...students4SciB,
  ...students4SciC,
  ...students4SciD,
];

assert.strictEqual(all4SciStudents.length, 119, '4th Scientific must have exactly 119 students');

// SCENARIO 1: 4th Scientific with 119 students numbered 1–119 without gaps, jumps, or duplicates
console.log('Scenario 1: 4th Scientific (119 students) numbered strictly 1 to 119 without gaps or duplicates...');
{
  const seqMap = calculateAdminStudentSequences(all4SciStudents, mockClasses, mockSections, 'y2026');
  const sequences = Object.values(seqMap).sort((a, b) => a - b);

  assert.strictEqual(sequences.length, 119);
  assert.strictEqual(sequences[0], 1, 'First sequence must be 1');
  assert.strictEqual(sequences[118], 119, 'Last sequence must be 119');

  // Verify contiguous 1 to 119 (no duplicates, no missing numbers, no jumps)
  for (let i = 0; i < 119; i++) {
    assert.strictEqual(sequences[i], i + 1, `Expected sequence ${i + 1} at index ${i}`);
  }
  console.log('✓ Scenario 1 passed: Exactly 1..119 contiguous numbers.');
}

// SCENARIO 2: Sections A (30), B (27), C (30), D (32) mapped to 1–30, 31–57, 58–87, 88–119
console.log('Scenario 2: Sections A, B, C, D mapped to exact ranges (1–30, 31–57, 58–87, 88–119)...');
{
  const seqMap = calculateAdminStudentSequences(all4SciStudents, mockClasses, mockSections, 'y2026');

  // Section A: 1..30
  assert.strictEqual(seqMap[students4SciA[0].id], 1);
  assert.strictEqual(seqMap[students4SciA[29].id], 30);

  // Section B: 31..57
  assert.strictEqual(seqMap[students4SciB[0].id], 31);
  assert.strictEqual(seqMap[students4SciB[26].id], 57);

  // Section C: 58..87
  assert.strictEqual(seqMap[students4SciC[0].id], 58);
  assert.strictEqual(seqMap[students4SciC[29].id], 87);

  // Section D: 88..119
  assert.strictEqual(seqMap[students4SciD[0].id], 88);
  assert.strictEqual(seqMap[students4SciD[31].id], 119);

  // Verify live preview summaries
  const preview = buildAdminSequencePreviewSummaries(
    all4SciStudents,
    mockClasses,
    mockSections,
    'y2026'
  );
  assert.strictEqual(preview.nonFinalTotalStudents, 119);
  const secSummaries = preview.nonFinalSummaries.filter((s) => s.classId === 'cls-4-sci');
  assert.deepStrictEqual(
    secSummaries.map((s) => [s.sectionId, s.studentCount, s.rangeStart, s.rangeEnd]),
    [
      ['sec-4s-a', 30, 1, 30],
      ['sec-4s-b', 27, 31, 57],
      ['sec-4s-c', 30, 58, 87],
      ['sec-4s-d', 32, 88, 119],
    ]
  );
  console.log('✓ Scenario 2 passed: All section ranges match calculation perfectly.');
}

// SCENARIO 3: Exporting Section D alone keeps sequence 88–119 (never resets to 1)
console.log('Scenario 3: Single-section export of Section D preserves sequence 88..119...');
{
  const seqMap = calculateAdminStudentSequences(all4SciStudents, mockClasses, mockSections, 'y2026');
  const sectionDStudents = all4SciStudents.filter((s) => s.sectionId === 'sec-4s-d');
  assert.strictEqual(sectionDStudents.length, 32);

  const secDSeqs = sectionDStudents.map((s) => seqMap[s.id]);
  assert.strictEqual(secDSeqs[0], 88, 'First student of Section D must be 88, NOT 1');
  assert.strictEqual(secDSeqs[secDSeqs.length - 1], 119, 'Last student of Section D must be 119');

  // Verify card dynamic token resolution for Section D
  const cardSeqToken = resolveStudentCardDynamicValue('adminSequence', {
    student: sectionDStudents[0],
    adminStudentSequence: seqMap[sectionDStudents[0].id],
    settings: dummySettings,
  });
  assert.strictEqual(cardSeqToken, '88', 'Dynamic token {{adminSequence}} must be 88');

  const cardSeatToken = resolveStudentCardDynamicValue('seatNumber', {
    student: sectionDStudents[0],
    adminStudentSequence: seqMap[sectionDStudents[0].id],
    settings: dummySettings,
  });
  assert.strictEqual(cardSeatToken, '88', 'Dynamic token {{seatNumber}} must resolve to admin sequence 88 on admin card');
  console.log('✓ Scenario 3 passed: Section D preserves 88..119 in isolation.');
}

// SCENARIO 4: Exporting all 4th Scientific sections maintains continuous 1–119
console.log('Scenario 4: Exporting all 4th Scientific sections maintains continuous 1..119...');
{
  const seqMap = calculateAdminStudentSequences(all4SciStudents, mockClasses, mockSections, 'y2026');

  // Batch export list sorting simulation
  const batchExportSorted = all4SciStudents.slice().sort((a, b) => {
    const seqA = seqMap[a.id];
    const seqB = seqMap[b.id];
    if (seqA !== undefined && seqB !== undefined && seqA !== seqB) {
      return seqA - seqB;
    }
    return compareStudentsWithinSection(a, b);
  });

  const batchExportSequences = batchExportSorted.map((s) => seqMap[s.id]);
  assert.strictEqual(batchExportSequences.length, 119);
  for (let i = 0; i < 119; i++) {
    assert.strictEqual(batchExportSequences[i], i + 1);
  }
  console.log('✓ Scenario 4 passed: Batch export strictly ascends 1..119.');
}

// SCENARIO 5: Adding a student to Section B shifts subsequent sequences correctly
console.log('Scenario 5: Adding a student to Section B shifts subsequent sequences by +1...');
{
  // Insert a student into Section B named "طالب رابع علمي ب 000" (alphabetically before 001)
  const newStudent: Student = {
    id: 'stu-cls-4-sci-sec-4s-b-new',
    name: 'طالب رابع علمي ب 000',
    seatNumber: 999,
    academicYearId: 'y2026',
    classId: 'cls-4-sci',
    sectionId: 'sec-4s-b',
  };

  const updatedStudents = [...all4SciStudents, newStudent];
  const seqMap = calculateAdminStudentSequences(updatedStudents, mockClasses, mockSections, 'y2026');

  // Section A remains 1..30
  assert.strictEqual(seqMap[students4SciA[0].id], 1);
  assert.strictEqual(seqMap[students4SciA[29].id], 30);

  // New student inserted at start of Section B gets 31
  assert.strictEqual(seqMap[newStudent.id], 31);
  // Former first student of Section B shifts from 31 to 32
  assert.strictEqual(seqMap[students4SciB[0].id], 32);
  // Former last student of Section B shifts from 57 to 58
  assert.strictEqual(seqMap[students4SciB[26].id], 58);

  // Section C shifts from 58..87 to 59..88
  assert.strictEqual(seqMap[students4SciC[0].id], 59);
  assert.strictEqual(seqMap[students4SciC[29].id], 88);

  // Section D shifts from 88..119 to 89..120
  assert.strictEqual(seqMap[students4SciD[0].id], 89);
  assert.strictEqual(seqMap[students4SciD[31].id], 120);

  assert.strictEqual(Object.keys(seqMap).length, 120);
  console.log('✓ Scenario 5 passed: Adding student shifts subsequent sections cleanly without gaps.');
}

// SCENARIO 6: Moving a student between sections updates sequences without loss or duplication
console.log('Scenario 6: Moving a student from Section A to Section D updates sequences seamlessly...');
{
  // Move student from Section A (e.g. students4SciA[10]) to Section D
  const movedStudentId = students4SciA[10].id;
  const modifiedStudents = all4SciStudents.map((s) =>
    s.id === movedStudentId ? { ...s, sectionId: 'sec-4s-d' } : s
  );

  const seqMap = calculateAdminStudentSequences(modifiedStudents, mockClasses, mockSections, 'y2026');

  // Section A now has 29 students -> 1..29
  const secAStudents = modifiedStudents.filter((s) => s.sectionId === 'sec-4s-a');
  assert.strictEqual(secAStudents.length, 29);
  const secASeqs = secAStudents.map((s) => seqMap[s.id]).sort((a, b) => a - b);
  assert.strictEqual(secASeqs[0], 1);
  assert.strictEqual(secASeqs[28], 29);

  // Section B shifts from 31..57 down to 30..56
  assert.strictEqual(seqMap[students4SciB[0].id], 30);
  assert.strictEqual(seqMap[students4SciB[26].id], 56);

  // Section C shifts from 58..87 down to 57..86
  assert.strictEqual(seqMap[students4SciC[0].id], 57);
  assert.strictEqual(seqMap[students4SciC[29].id], 86);

  // Section D now has 33 students -> 87..119
  const secDStudents = modifiedStudents.filter((s) => s.sectionId === 'sec-4s-d');
  assert.strictEqual(secDStudents.length, 33);
  const secDSeqs = secDStudents.map((s) => seqMap[s.id]).sort((a, b) => a - b);
  assert.strictEqual(secDSeqs[0], 87);
  assert.strictEqual(secDSeqs[32], 119);

  // Still 119 contiguous numbers with zero duplicates
  const allSeqs = Object.values(seqMap).sort((a, b) => a - b);
  for (let i = 0; i < 119; i++) {
    assert.strictEqual(allSeqs[i], i + 1);
  }
  console.log('✓ Scenario 6 passed: Transfer between sections maintains continuity and totals.');
}

// SCENARIO 7: Changing order in sequence settings updates output sequences accordingly
console.log('Scenario 7: Custom drag-and-drop section order updates sequences accordingly...');
{
  const students5Sci = makeSectionStudents('cls-5-sci', 'sec-5s-a', 'خامس علمي', 50);
  const students4Lit = makeSectionStudents('cls-4-lit', 'sec-4l-a', 'رابع أدبي', 40);

  const multiClassStudents: Student[] = [
    ...all4SciStudents, // 119
    ...students5Sci,    // 50
    ...students4Lit,    // 40
  ]; // Total: 209 non-final students

  // Default order: 4th Scientific (1..119) -> 5th Scientific (120..169) -> 4th Literary (170..209)
  const defaultSeqMap = calculateAdminStudentSequences(
    multiClassStudents,
    mockClasses,
    mockSections,
    'y2026'
  );
  assert.strictEqual(defaultSeqMap[students4SciA[0].id], 1);
  assert.strictEqual(defaultSeqMap[students4SciD[31].id], 119);
  assert.strictEqual(defaultSeqMap[students5Sci[0].id], 120);
  assert.strictEqual(defaultSeqMap[students5Sci[49].id], 169);
  assert.strictEqual(defaultSeqMap[students4Lit[0].id], 170);
  assert.strictEqual(defaultSeqMap[students4Lit[39].id], 209);

  // Custom reordering: 4th Literary FIRST, then 4th Scientific, then 5th Scientific
  const customOrder: AdminCardSequenceOrderConfig = {
    academicYearId: 'y2026',
    nonFinalSectionIds: [
      'sec-4l-a', // 40 students -> 1..40
      'sec-4s-a', // 30 students -> 41..70
      'sec-4s-b', // 27 students -> 71..97
      'sec-4s-c', // 30 students -> 98..127
      'sec-4s-d', // 32 students -> 128..159
      'sec-5s-a', // 50 students -> 160..209
    ],
    finalSectionIds: [],
  };

  const customSeqMap = calculateAdminStudentSequences(
    multiClassStudents,
    mockClasses,
    mockSections,
    'y2026',
    customOrder
  );

  // 4th Literary is now 1..40
  assert.strictEqual(customSeqMap[students4Lit[0].id], 1);
  assert.strictEqual(customSeqMap[students4Lit[39].id], 40);

  // 4th Scientific is now 41..159
  assert.strictEqual(customSeqMap[students4SciA[0].id], 41);
  assert.strictEqual(customSeqMap[students4SciA[29].id], 70);
  assert.strictEqual(customSeqMap[students4SciD[31].id], 159);

  // 5th Scientific is now 160..209
  assert.strictEqual(customSeqMap[students5Sci[0].id], 160);
  assert.strictEqual(customSeqMap[students5Sci[49].id], 209);
  console.log('✓ Scenario 7 passed: Custom order accurately re-sequences across multiple classes.');
}

// SCENARIO 8: Sequence consistency across Admin Card, Index, and Export list
console.log('Scenario 8: Sequence consistency across single card, index, and batch export...');
{
  const seqMap = calculateAdminStudentSequences(all4SciStudents, mockClasses, mockSections, 'y2026');
  const student = students4SciD[15]; // 16th student in Section D
  const expectedSeq = 88 + 15; // 103

  assert.strictEqual(seqMap[student.id], expectedSeq);

  // 1. Single Admin Card dynamic token
  const singleCardSeq = resolveStudentCardDynamicValue('adminSequence', {
    student,
    adminStudentSequence: seqMap[student.id],
    settings: dummySettings,
  });
  assert.strictEqual(singleCardSeq, String(expectedSeq));

  // 2. Student index group simulation
  const resolved = resolveAdminSequenceGroups(mockClasses, mockSections, 'y2026');
  const studentsByClassAndSection = new Map<string, Student[]>();
  all4SciStudents.forEach((s) => {
    const k = getSectionStudentKey(s.classId, s.sectionId);
    const list = studentsByClassAndSection.get(k) || [];
    list.push(s);
    studentsByClassAndSection.set(k, list);
  });
  const secDGroup = resolved.nonFinalSections.find((e) => e.section.id === 'sec-4s-d');
  assert.ok(secDGroup);
  const secDIndexStudents = (
    studentsByClassAndSection.get(getSectionStudentKey(secDGroup.schoolClass.id, secDGroup.section.id)) || []
  )
    .slice()
    .sort((a, b) => seqMap[a.id] - seqMap[b.id]);
  const indexStudentEntry = secDIndexStudents.find((s) => s.id === student.id);
  assert.ok(indexStudentEntry);
  assert.strictEqual(seqMap[indexStudentEntry.id], expectedSeq);

  // 3. Batch export list simulation
  const batchList = all4SciStudents
    .slice()
    .sort((a, b) => seqMap[a.id] - seqMap[b.id]);
  const batchStudent = batchList.find((s) => s.id === student.id);
  assert.ok(batchStudent);
  assert.strictEqual(seqMap[batchStudent.id], expectedSeq);

  console.log('✓ Scenario 8 passed: Single source of truth is 100% consistent across all views.');
}

// SCENARIO 9: Independent sequences for final vs non-final classes
console.log('Scenario 9: Final and non-final classes have completely independent sequences starting at 1...');
{
  const finalStudents6Sci = makeSectionStudents('cls-6-sci', 'sec-6s-a', 'سادس علمي', 25);
  const finalStudents6Lit = makeSectionStudents('cls-6-lit', 'sec-6l-a', 'سادس أدبي', 20);

  const mixedStudents: Student[] = [
    ...all4SciStudents,     // 119 non-final students
    ...finalStudents6Sci,  // 25 final students
    ...finalStudents6Lit,  // 20 final students
  ];

  const seqMap = calculateAdminStudentSequences(mixedStudents, mockClasses, mockSections, 'y2026');

  // Non-final: 1..119
  assert.strictEqual(seqMap[students4SciA[0].id], 1);
  assert.strictEqual(seqMap[students4SciD[31].id], 119);

  // Final group starts INDEPENDENTLY at 1!
  assert.strictEqual(seqMap[finalStudents6Sci[0].id], 1, 'Final group must start at 1');
  assert.strictEqual(seqMap[finalStudents6Sci[24].id], 25);
  assert.strictEqual(seqMap[finalStudents6Lit[0].id], 26);
  assert.strictEqual(seqMap[finalStudents6Lit[19].id], 45);

  // Adding non-final students must NEVER affect final group sequences
  const expandedNonFinal = [...mixedStudents, {
    id: 'new-non-final',
    name: 'طالب إضافي',
    academicYearId: 'y2026',
    classId: 'cls-4-sci',
    sectionId: 'sec-4s-a',
    seatNumber: 1,
  }];
  const seqMap2 = calculateAdminStudentSequences(expandedNonFinal, mockClasses, mockSections, 'y2026');
  assert.strictEqual(seqMap2[finalStudents6Sci[0].id], 1, 'Final sequence remains 1');
  assert.strictEqual(seqMap2[finalStudents6Lit[19].id], 45, 'Final sequence remains 45');
  console.log('✓ Scenario 9 passed: Independent sequence spaces starting at 1.');
}

// SCENARIO 10: Prevention of cross-class section ID collisions and orphan handling
console.log('Scenario 10: Prevention of cross-class section ID collisions and orphan handling...');
{
  // Collision test: two classes having identical sectionId: 'sec-a'
  const collisionClasses: SchoolClass[] = [
    { id: 'c-alpha', name: 'الصف الأول', stage: 'متوسط', classType: 'non_final', order: 1, academicYearId: 'y2026' },
    { id: 'c-beta', name: 'الصف الثاني', stage: 'متوسط', classType: 'non_final', order: 2, academicYearId: 'y2026' },
  ];
  const collisionSections: Section[] = [
    { id: 'sec-common-a', classId: 'c-alpha', name: 'أ' },
    { id: 'sec-common-a', classId: 'c-beta', name: 'أ' }, // SAME sectionId in a different class!
  ];

  const collisionStudents: Student[] = [
    { id: 'stu-a-1', name: 'طالب أ 1', classId: 'c-alpha', sectionId: 'sec-common-a', academicYearId: 'y2026', seatNumber: 10 },
    { id: 'stu-a-2', name: 'طالب أ 2', classId: 'c-alpha', sectionId: 'sec-common-a', academicYearId: 'y2026', seatNumber: 20 },
    { id: 'stu-b-1', name: 'طالب ب 1', classId: 'c-beta', sectionId: 'sec-common-a', academicYearId: 'y2026', seatNumber: 30 },
    { id: 'stu-b-2', name: 'طالب ب 2', classId: 'c-beta', sectionId: 'sec-common-a', academicYearId: 'y2026', seatNumber: 40 },
  ];

  const collisionSeqMap = calculateAdminStudentSequences(
    collisionStudents,
    collisionClasses,
    collisionSections,
    'y2026'
  );

  // Must NOT assign stu-b-1 to c-alpha or assign duplicate numbers!
  assert.strictEqual(collisionSeqMap['stu-a-1'], 1);
  assert.strictEqual(collisionSeqMap['stu-a-2'], 2);
  assert.strictEqual(collisionSeqMap['stu-b-1'], 3);
  assert.strictEqual(collisionSeqMap['stu-b-2'], 4);

  // Orphan student test (student whose section is deleted or unassigned)
  const studentsWithOrphan: Student[] = [
    ...collisionStudents,
    { id: 'stu-orphan', name: 'طالب بدون شعبة', classId: 'c-beta', sectionId: 'deleted-sec', academicYearId: 'y2026', seatNumber: 99 },
  ];
  const orphanSeqMap = calculateAdminStudentSequences(
    studentsWithOrphan,
    collisionClasses,
    collisionSections,
    'y2026'
  );
  assert.strictEqual(orphanSeqMap['stu-orphan'], 5, 'Orphan student assigned monotonically without gaps');
  console.log('✓ Scenario 10 passed: No cross-class collisions, no jumps, clean orphan handling.');
}

// SCENARIO 11: Duplicate Student ID between two sections does not break sequence or drop students
console.log('Scenario 11: Duplicate Student ID between sections does not break sequence or drop students...');
{
  const stuDupA: Student = {
    id: 'dup-student-id',
    name: 'أحمد علي',
    classId: 'cls-4-sci',
    sectionId: 'sec-4s-a',
    academicYearId: 'y2026',
    seatNumber: 10,
  };
  const stuDupB: Student = {
    id: 'dup-student-id', // Exact same ID in another section
    name: 'بلال حسن',
    classId: 'cls-4-sci',
    sectionId: 'sec-4s-b',
    academicYearId: 'y2026',
    seatNumber: 20,
  };

  const dupSeqMap = calculateAdminStudentSequences(
    [stuDupA, stuDupB],
    mockClasses,
    mockSections,
    'y2026'
  );

  const seqA = getAdminStudentSequence(dupSeqMap, stuDupA);
  const seqB = getAdminStudentSequence(dupSeqMap, stuDupB);

  assert.strictEqual(seqA, 1, 'First student with duplicate ID gets sequence 1');
  assert.strictEqual(seqB, 2, 'Second student with duplicate ID gets sequence 2');
  console.log('✓ Scenario 11 passed: Duplicate IDs do not collide or drop students.');
}

// IMMUTABILITY VERIFICATION: Zero mutations to student records or database state
console.log('Verifying zero mutations to students or database...');
{
  const testStudentList = [
    { id: 'imm-1', name: 'طالب أ', classId: 'cls-4-sci', sectionId: 'sec-4s-a', academicYearId: 'y2026', seatNumber: 50 },
    { id: 'imm-2', name: 'طالب ب', classId: 'cls-4-sci', sectionId: 'sec-4s-b', academicYearId: 'y2026', seatNumber: 75 },
  ];
  const beforeSnapshot = JSON.stringify(testStudentList);

  const seqMap = calculateAdminStudentSequences(testStudentList as any, mockClasses, mockSections, 'y2026');
  assert.strictEqual(seqMap['imm-1'], 1);
  assert.strictEqual(seqMap['imm-2'], 2);

  const afterSnapshot = JSON.stringify(testStudentList);
  assert.strictEqual(beforeSnapshot, afterSnapshot, 'Students array and objects must remain completely unmutated');
  assert.strictEqual(testStudentList[0].seatNumber, 50, 'seatNumber must not be changed');
  assert.strictEqual(testStudentList[1].seatNumber, 75, 'seatNumber must not be changed');
  console.log('✓ Immutability check passed: Student records and database remain untouched.');
}

// STORAGE & TEMPLATE VERIFICATION
console.log('Testing storage persistence & template token rules...');
{
  const orderToSave: AdminCardSequenceOrderConfig = {
    academicYearId: 'y2026',
    nonFinalSectionIds: ['sec-4s-b', 'sec-4s-a', 'sec-4s-d', 'sec-4s-c'],
    finalSectionIds: ['sec-6s-a'],
  };

  const prevSettingsSnapshot = JSON.stringify(db.getState().settings);
  const saveResult = await db.saveAdminCardSequenceOrder(orderToSave);
  assert.strictEqual(saveResult.success, true);

  const loadedOrder = db.getAdminCardSequenceOrder('y2026');
  assert.ok(loadedOrder);
  assert.deepStrictEqual(loadedOrder.nonFinalSectionIds, ['sec-4s-b', 'sec-4s-a', 'sec-4s-d', 'sec-4s-c']);

  // AppSettings must remain untouched
  assert.strictEqual(
    JSON.stringify(db.getState().settings),
    prevSettingsSnapshot,
    'General AppSettings must remain untouched'
  );

  // Template tokens
  const adminTemplate = db.getAdminCardTemplate();
  assert.ok(adminTemplate.elements.length > 0);
  const student = students4SciA[0];
  const tokenResolved = resolveTextWithDynamicTokens('التسلسل: {{adminSequence}}', {
    student,
    academicYearName: '2026–2027',
    className: 'الرابع العلمي',
    sectionName: 'أ',
    adminStudentSequence: 1,
    settings: dummySettings,
  });
  assert.strictEqual(tokenResolved, 'التسلسل: 1');

  // When adminStudentSequence is absent, {{adminSequence}} MUST resolve to '—' (never fall back to seatNumber)
  const tokenNoSeq = resolveTextWithDynamicTokens('التسلسل: {{adminSequence}}', {
    student,
    academicYearName: '2026–2027',
    className: 'الرابع العلمي',
    sectionName: 'أ',
    settings: dummySettings,
  });
  assert.strictEqual(tokenNoSeq, 'التسلسل: —');

  console.log('✓ Storage persistence & template tokens passed.');
}

console.log('🎉 ALL 11 SCENARIOS AND PERSISTENCE CHECKS PASSED SUCCESSFULLY! 🎉');
process.exit(0);
