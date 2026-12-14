import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateStudentCardSectionSequences,
  getStudentCardSectionSequence,
  compareStudentsAlphabetical,
  normalizeArabicForSort,
} from '../utils/studentCardSequenceUtils';
import { Student } from '../types';

console.log('=== Running Comprehensive Individual Student Card Section Sequence Tests ===');

// Helper to create test students with Arabic alphabetical names
function makeStudents(
  classId: string,
  sectionId: string,
  prefix: string,
  count: number,
  academicYearId = 'ay-2026'
): Student[] {
  return Array.from({ length: count }, (_, idx) => {
    const num = String(idx + 1).padStart(3, '0');
    return {
      id: `stu-${classId}-${sectionId}-${num}`,
      name: `طالب ${prefix} ${num}`,
      seatNumber: 1000 + idx, // Stored seat numbers are arbitrary
      registrationNumber: `REG-${classId}-${sectionId}-${num}`,
      academicYearId,
      classId,
      sectionId,
      status: 'regular',
    };
  });
}

// 1. Fourth Scientific with 4 sections: A (35), B (40), C (30), D (32)
const studentsSecA = makeStudents('cls-4-sci', 'sec-a', 'أ', 35);
const studentsSecB = makeStudents('cls-4-sci', 'sec-b', 'ب', 40);
const studentsSecC = makeStudents('cls-4-sci', 'sec-c', 'ج', 30);
const studentsSecD = makeStudents('cls-4-sci', 'sec-d', 'د', 32);

const allStudents = [
  ...studentsSecA,
  ...studentsSecB,
  ...studentsSecC,
  ...studentsSecD,
];

// TEST 1: Section independence - each section starts at 1 and ends at its student count
console.log('Test 1: Section independence (A: 1..35, B: 1..40, C: 1..30, D: 1..32)...');
{
  const seqMap = calculateStudentCardSectionSequences(allStudents, 'ay-2026');

  // Section A: 1..35
  const seqsA = studentsSecA.map((s) => getStudentCardSectionSequence(seqMap, s)!);
  assert.strictEqual(seqsA[0], 1, 'First student of Section A must be 1');
  assert.strictEqual(seqsA[34], 35, 'Last student of Section A must be 35');
  for (let i = 0; i < 35; i++) {
    assert.strictEqual(seqsA[i], i + 1, `Section A sequence at index ${i} must be ${i + 1}`);
  }

  // Section B: 1..40 (Must NOT continue from 36!)
  const seqsB = studentsSecB.map((s) => getStudentCardSectionSequence(seqMap, s)!);
  assert.strictEqual(seqsB[0], 1, 'First student of Section B must be 1 (NOT 36)');
  assert.strictEqual(seqsB[39], 40, 'Last student of Section B must be 40 (NOT 75)');
  for (let i = 0; i < 40; i++) {
    assert.strictEqual(seqsB[i], i + 1, `Section B sequence at index ${i} must be ${i + 1}`);
  }

  // Section C: 1..30 (Must NOT continue from 76!)
  const seqsC = studentsSecC.map((s) => getStudentCardSectionSequence(seqMap, s)!);
  assert.strictEqual(seqsC[0], 1, 'First student of Section C must be 1');
  assert.strictEqual(seqsC[29], 30, 'Last student of Section C must be 30');

  // Section D: 1..32
  const seqsD = studentsSecD.map((s) => getStudentCardSectionSequence(seqMap, s)!);
  assert.strictEqual(seqsD[0], 1, 'First student of Section D must be 1');
  assert.strictEqual(seqsD[31], 32, 'Last student of Section D must be 32');

  console.log('✓ Test 1 passed: All sections have completely independent 1..N sequences.');
}

// TEST 2: No gaps, jumps, or duplicate numbers within each section
console.log('Test 2: No gaps, jumps, or duplicates within any section...');
{
  const seqMap = calculateStudentCardSectionSequences(allStudents, 'ay-2026');

  [
    { name: 'A', students: studentsSecA, expectedCount: 35 },
    { name: 'B', students: studentsSecB, expectedCount: 40 },
    { name: 'C', students: studentsSecC, expectedCount: 30 },
    { name: 'D', students: studentsSecD, expectedCount: 32 },
  ].forEach(({ name, students, expectedCount }) => {
    const numbers = students.map((s) => getStudentCardSectionSequence(seqMap, s)!);
    assert.strictEqual(numbers.length, expectedCount);
    const unique = new Set(numbers);
    assert.strictEqual(unique.size, expectedCount, `Section ${name} has duplicate sequences!`);
    for (let i = 1; i <= expectedCount; i++) {
      assert.ok(unique.has(i), `Section ${name} missing sequence number ${i}!`);
    }
  });

  console.log('✓ Test 2 passed: All sections are strictly contiguous without gaps or duplicates.');
}

// TEST 3: Consistency between single card print/preview and batch export
console.log('Test 3: Consistency between single student card and batch export...');
{
  const seqMap = calculateStudentCardSectionSequences(allStudents, 'ay-2026');

  // Pick a random student in Section B: e.g. student at index 18 (19th student)
  const singleStudent = studentsSecB[18];
  const singleCardSeq = getStudentCardSectionSequence(seqMap, singleStudent);

  // When exporting Section B in batch, the 19th student gets:
  const batchSeqs = studentsSecB.map((s) => getStudentCardSectionSequence(seqMap, s));
  const batchSeqForStudent = batchSeqs[18];

  assert.strictEqual(singleCardSeq, 19, 'Single card sequence must be 19');
  assert.strictEqual(singleCardSeq, batchSeqForStudent, 'Single card sequence must match batch export sequence');

  console.log('✓ Test 3 passed: Single card and batch export produce identical sequences.');
}

// TEST 4: Independence from Student ID, seatNumber, and registrationNumber
console.log('Test 4: Independence from stored IDs, seat numbers, and registration numbers...');
{
  const customStudents: Student[] = [
    {
      id: 'z-last-id',
      name: 'أحمد علي', // Alphabetically 1st
      seatNumber: 9999, // High seat number
      registrationNumber: 'REG-999',
      academicYearId: 'ay-2026',
      classId: 'c1',
      sectionId: 's1',
    },
    {
      id: 'a-first-id',
      name: 'بلال حسن', // Alphabetically 2nd
      seatNumber: 1, // Low seat number
      registrationNumber: 'REG-001',
      academicYearId: 'ay-2026',
      classId: 'c1',
      sectionId: 's1',
    },
  ];

  const seqMap = calculateStudentCardSectionSequences(customStudents, 'ay-2026');

  // أحمد must be 1 (alphabetically first), despite having z-last-id and seatNumber 9999
  assert.strictEqual(getStudentCardSectionSequence(seqMap, customStudents[0]), 1);
  // بلال must be 2, despite having a-first-id and seatNumber 1
  assert.strictEqual(getStudentCardSectionSequence(seqMap, customStudents[1]), 2);

  console.log('✓ Test 4 passed: Sequences depend exclusively on alphabetical name order.');
}

// TEST 5: Duplicate Student ID between two different sections
console.log('Test 5: Robustness when Student ID is duplicated across sections...');
{
  const stuDupA: Student = {
    id: 'shared-id',
    name: 'أحمد علي',
    classId: 'cls-4-sci',
    sectionId: 'sec-a',
    academicYearId: 'ay-2026',
    seatNumber: 10,
  };
  const stuDupB: Student = {
    id: 'shared-id', // Exact duplicate ID in another section
    name: 'بلال حسن',
    classId: 'cls-4-sci',
    sectionId: 'sec-b',
    academicYearId: 'ay-2026',
    seatNumber: 20,
  };

  const dupSeqMap = calculateStudentCardSectionSequences([stuDupA, stuDupB], 'ay-2026');

  const seqA = getStudentCardSectionSequence(dupSeqMap, stuDupA);
  const seqB = getStudentCardSectionSequence(dupSeqMap, stuDupB);

  // Both students are the only student in their respective section, so each gets 1!
  assert.strictEqual(seqA, 1, 'Student in section A gets 1 in their section');
  assert.strictEqual(seqB, 1, 'Student in section B gets 1 in their section');

  console.log('✓ Test 5 passed: Duplicate IDs across sections do not collide or overwrite.');
}

// TEST 6: Adding a student to Section B does not affect Section A, C, or D
console.log('Test 6: Adding student to Section B isolates effect to Section B only...');
{
  const newStudentB: Student = {
    id: 'stu-b-new',
    name: 'طالب ب 000', // Alphabetically before 001
    classId: 'cls-4-sci',
    sectionId: 'sec-b',
    academicYearId: 'ay-2026',
    seatNumber: 555,
  };

  const updatedStudents = [...allStudents, newStudentB];
  const seqMap = calculateStudentCardSectionSequences(updatedStudents, 'ay-2026');

  // Section A remains 1..35
  const seqsA = studentsSecA.map((s) => getStudentCardSectionSequence(seqMap, s)!);
  assert.strictEqual(seqsA[0], 1);
  assert.strictEqual(seqsA[34], 35);

  // Section B now has 41 students: 1..41
  assert.strictEqual(getStudentCardSectionSequence(seqMap, newStudentB), 1, 'New student gets 1 in section B');
  assert.strictEqual(getStudentCardSectionSequence(seqMap, studentsSecB[0]), 2, 'Former 1 shifts to 2');
  assert.strictEqual(getStudentCardSectionSequence(seqMap, studentsSecB[39]), 41, 'Last student shifts to 41');

  // Section C remains strictly 1..30 (unaffected!)
  const seqsC = studentsSecC.map((s) => getStudentCardSectionSequence(seqMap, s)!);
  assert.strictEqual(seqsC[0], 1);
  assert.strictEqual(seqsC[29], 30);

  // Section D remains strictly 1..32 (unaffected!)
  const seqsD = studentsSecD.map((s) => getStudentCardSectionSequence(seqMap, s)!);
  assert.strictEqual(seqsD[0], 1);
  assert.strictEqual(seqsD[31], 32);

  console.log('✓ Test 6 passed: Adding student only affects their section, others remain unchanged.');
}

// TEST 7: Moving a student between sections updates only affected sections
console.log('Test 7: Moving a student from Section A to Section B...');
{
  // Move student from Section A to Section B
  const movedStudent = { ...studentsSecA[10], sectionId: 'sec-b' };
  const transferredStudents = allStudents.map((s) =>
    s.id === movedStudent.id ? movedStudent : s
  );

  const seqMap = calculateStudentCardSectionSequences(transferredStudents, 'ay-2026');

  // Section A now has 34 students: 1..34
  const currentSecA = transferredStudents.filter((s) => s.sectionId === 'sec-a');
  assert.strictEqual(currentSecA.length, 34);
  const seqsA = currentSecA.map((s) => getStudentCardSectionSequence(seqMap, s)!).sort((a, b) => a - b);
  assert.strictEqual(seqsA[0], 1);
  assert.strictEqual(seqsA[33], 34);

  // Section B now has 41 students: 1..41
  const currentSecB = transferredStudents.filter((s) => s.sectionId === 'sec-b');
  assert.strictEqual(currentSecB.length, 41);
  const seqsB = currentSecB.map((s) => getStudentCardSectionSequence(seqMap, s)!).sort((a, b) => a - b);
  assert.strictEqual(seqsB[0], 1);
  assert.strictEqual(seqsB[40], 41);

  // Section C and D remain strictly 1..30 and 1..32
  const seqsC = studentsSecC.map((s) => getStudentCardSectionSequence(seqMap, s)!);
  assert.strictEqual(seqsC[0], 1);
  assert.strictEqual(seqsC[29], 30);

  const seqsD = studentsSecD.map((s) => getStudentCardSectionSequence(seqMap, s)!);
  assert.strictEqual(seqsD[0], 1);
  assert.strictEqual(seqsD[31], 32);

  console.log('✓ Test 7 passed: Moving student updates affected sections without gaps.');
}

// TEST 8: Zero mutations to student records or database
console.log('Test 8: Immutability verification...');
{
  const sample = [
    { id: 'im-1', name: 'أحمد', classId: 'c1', sectionId: 's1', academicYearId: 'ay-2026', seatNumber: 88 },
    { id: 'im-2', name: 'بلال', classId: 'c1', sectionId: 's1', academicYearId: 'ay-2026', seatNumber: 99 },
  ];
  const beforeJson = JSON.stringify(sample);

  const seqMap = calculateStudentCardSectionSequences(sample, 'ay-2026');
  assert.strictEqual(getStudentCardSectionSequence(seqMap, sample[0]), 1);
  assert.strictEqual(getStudentCardSectionSequence(seqMap, sample[1]), 2);

  const afterJson = JSON.stringify(sample);
  assert.strictEqual(beforeJson, afterJson, 'Student array and objects must remain completely unmutated');
  assert.strictEqual(sample[0].seatNumber, 88);
  assert.strictEqual(sample[1].seatNumber, 99);

  console.log('✓ Test 8 passed: Immutability verified, zero database or record mutations.');
}

// TEST 9: Deleting or renaming a student recalculates only their section without affecting others
console.log('Test 9: Deleting and renaming a student recalculates only affected section...');
{
  // Delete student index 4 from Section A (35 -> 34) and rename student index 1 in Section B to start with 'أ' (moves to start of B)
  const deletedId = studentsSecA[4].id;
  const renamedId = studentsSecB[10].id;
  const updatedStudents = allStudents
    .filter((s) => s.id !== deletedId)
    .map((s) => (s.id === renamedId ? { ...s, name: 'أحمد طالب ب' } : s));

  const seqMap = calculateStudentCardSectionSequences(updatedStudents, 'ay-2026');

  // Section A now 1..34 contiguous
  const curA = updatedStudents.filter((s) => s.sectionId === 'sec-a');
  assert.strictEqual(curA.length, 34);
  const seqsA = curA.map((s) => getStudentCardSectionSequence(seqMap, s)!).sort((a, b) => a - b);
  for (let i = 0; i < 34; i++) assert.strictEqual(seqsA[i], i + 1);

  // Renamed student in Section B is now #1 alphabetically in Section B
  const renamedStudent = updatedStudents.find((s) => s.id === renamedId)!;
  assert.strictEqual(getStudentCardSectionSequence(seqMap, renamedStudent), 1);
  // Section B still 1..40 contiguous
  const curB = updatedStudents.filter((s) => s.sectionId === 'sec-b');
  const seqsB = curB.map((s) => getStudentCardSectionSequence(seqMap, s)!).sort((a, b) => a - b);
  for (let i = 0; i < 40; i++) assert.strictEqual(seqsB[i], i + 1);

  // Sections C & D strictly unaffected
  assert.strictEqual(getStudentCardSectionSequence(seqMap, studentsSecC[0]), 1);
  assert.strictEqual(getStudentCardSectionSequence(seqMap, studentsSecC[29]), 30);
  assert.strictEqual(getStudentCardSectionSequence(seqMap, studentsSecD[0]), 1);
  assert.strictEqual(getStudentCardSectionSequence(seqMap, studentsSecD[31]), 32);

  console.log('✓ Test 9 passed: Deletion and rename recalculate affected sections accurately.');
}

// TEST 10: Verify ReportsView and ExportAllStudentCardsModal wiring
console.log('Test 10: Verifying ReportsView and ExportAllStudentCardsModal wiring...');
{
  const reportsSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/Reports/ReportsView.tsx'),
    'utf-8'
  );
  assert.ok(
    reportsSrc.includes('calculateStudentCardSectionSequences'),
    'ReportsView must use calculateStudentCardSectionSequences'
  );
  assert.ok(
    reportsSrc.includes('getStudentCardSectionSequence(studentCardSequenceMap, targetStudent)'),
    'Single card preview and designer must use getStudentCardSectionSequence'
  );
  assert.ok(
    reportsSrc.includes('getStudentCardSectionSequence(studentCardSequenceMap, entry.student)'),
    'Batch card print preview must use getStudentCardSectionSequence'
  );
  assert.ok(
    reportsSrc.includes('adminStudentSequences={studentCardSequenceMap}'),
    'ExportAllStudentCardsModal must receive studentCardSequenceMap'
  );
  assert.ok(
    !reportsSrc.includes('calculateAdminStudentSequences'),
    'ReportsView individual cards must NOT depend on calculateAdminStudentSequences'
  );
  assert.ok(
    !reportsSrc.includes('s.seatNumber'),
    'ReportsView individual card dropdown/sorting must NOT use s.seatNumber'
  );

  const modalSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/Reports/ExportAllStudentCardsModal.tsx'),
    'utf-8'
  );
  assert.ok(
    modalSrc.includes('__studentRefs'),
    'ExportAllStudentCardsModal must resolve __studentRefs WeakMap for duplicate ID safety'
  );

  console.log('✓ Test 10 passed: UI components are properly wired to centralized section sequence.');
}

console.log('🎉 ALL 10 INDIVIDUAL STUDENT CARD SEQUENCE TESTS PASSED SUCCESSFULLY! 🎉');
process.exit(0);
