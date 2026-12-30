import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  calculateAdminStudentSequences,
  compareStudentsWithinSection,
  getAdminStudentSequence,
  normalizeArabicForSort,
} from '../utils/adminSequenceUtils';
import {
  calculateStudentCardSectionSequences,
  compareStudentsAlphabetical,
} from '../utils/studentCardSequenceUtils';
import type { AcademicYear, SchoolClass, Section, Student } from '../types';

const require = createRequire(import.meta.url);
const electronDb = require('../../electron/database.cjs');

async function run() {
  const year: AcademicYear = { id: 'y-order-1', name: '2026-2027', isCurrent: true };
  const classes: SchoolClass[] = [
    {
      id: 'cls-4-sci',
      name: 'الرابع العلمي',
      stage: 'الرابع',
      order: 1,
      academicYearId: year.id,
      classType: 'non_final',
    },
    {
      id: 'cls-6-sci',
      name: 'السادس العلمي',
      stage: 'السادس',
      order: 2,
      academicYearId: year.id,
      classType: 'final',
    },
  ];
  const sections: Section[] = [
    { id: 'sec-4-a', classId: 'cls-4-sci', name: 'أ' },
    { id: 'sec-4-b', classId: 'cls-4-sci', name: 'ب' },
    { id: 'sec-6-a', classId: 'cls-6-sci', name: 'أ' },
  ];

  // Deliberately scramble seatNumber values, include tashkeel/diacritics, extra spaces, and duplicate names.
  const students: Student[] = [
    { id: 's-4a-1', name: 'يُوسُف  سالم', seatNumber: 1, academicYearId: year.id, classId: 'cls-4-sci', sectionId: 'sec-4-a' },
    { id: 's-4a-2', name: 'باسم كريم', seatNumber: 6, academicYearId: year.id, classId: 'cls-4-sci', sectionId: 'sec-4-a' },
    { id: 's-4a-3', name: 'أحمد حسن', seatNumber: 5, academicYearId: year.id, classId: 'cls-4-sci', sectionId: 'sec-4-a' },
    { id: 's-4a-4', name: 'محمد علي', seatNumber: 2, academicYearId: year.id, classId: 'cls-4-sci', sectionId: 'sec-4-a' },
    { id: 's-4a-5', name: 'مُحَمَّد علي', seatNumber: 4, academicYearId: year.id, classId: 'cls-4-sci', sectionId: 'sec-4-a' },
    { id: 's-4a-6', name: 'علي رضا', seatNumber: 3, academicYearId: year.id, classId: 'cls-4-sci', sectionId: 'sec-4-a' },

    // Different class & section with different student count (3 students, reversed seat numbers)
    { id: 's-4b-1', name: 'هادي جاسم', seatNumber: 10, academicYearId: year.id, classId: 'cls-4-sci', sectionId: 'sec-4-b' },
    { id: 's-4b-2', name: 'إبراهيم طه', seatNumber: 30, academicYearId: year.id, classId: 'cls-4-sci', sectionId: 'sec-4-b' },
    { id: 's-4b-3', name: 'سجاد عباس', seatNumber: 20, academicYearId: year.id, classId: 'cls-4-sci', sectionId: 'sec-4-b' },

    // Final stage class (4 students)
    { id: 's-6a-1', name: 'وليد خالد', seatNumber: 1, academicYearId: year.id, classId: 'cls-6-sci', sectionId: 'sec-6-a' },
    { id: 's-6a-2', name: 'تيمور نجم', seatNumber: 4, academicYearId: year.id, classId: 'cls-6-sci', sectionId: 'sec-6-a' },
    { id: 's-6a-3', name: 'أمين فاضل', seatNumber: 3, academicYearId: year.id, classId: 'cls-6-sci', sectionId: 'sec-6-a' },
    { id: 's-6a-4', name: 'جعفر مهدي', seatNumber: 2, academicYearId: year.id, classId: 'cls-6-sci', sectionId: 'sec-6-a' },
  ];

  // 1. Canonical Admin Grade Card sequence map & sorting
  const adminSeqMap = calculateAdminStudentSequences(
    students,
    classes,
    sections,
    year.id,
    undefined,
    year.id
  );
  const sortAsAdminCard = (list: Student[]) =>
    list.slice().sort((a, b) => {
      const seqA = getAdminStudentSequence(adminSeqMap, a);
      const seqB = getAdminStudentSequence(adminSeqMap, b);
      if (seqA !== undefined && seqB !== undefined && seqA !== seqB) {
        return seqA - seqB;
      }
      return compareStudentsWithinSection(a, b);
    });

  // 2. Teacher Portal client-side comparator (identical to TeacherPortalApp.tsx)
  const sortAsTeacherPortalClient = (list: Student[]) =>
    list.slice().sort((a, b) => {
      const nameComp = normalizeArabicForSort(a.name).localeCompare(
        normalizeArabicForSort(b.name),
        'ar'
      );
      if (nameComp !== 0) return nameComp;
      return (a.id || '').localeCompare(b.id || '');
    });

  // Verify special numbering rules remain intact (non-final continuous across sec-4-a -> sec-4-b; final independent starting at 1)
  const sec4aAdmin = sortAsAdminCard(students.filter((s) => s.sectionId === 'sec-4-a'));
  const sec4bAdmin = sortAsAdminCard(students.filter((s) => s.sectionId === 'sec-4-b'));
  const sec6aAdmin = sortAsAdminCard(students.filter((s) => s.sectionId === 'sec-6-a'));

  assert.deepEqual(
    sec4aAdmin.map((s) => getAdminStudentSequence(adminSeqMap, s)),
    [1, 2, 3, 4, 5, 6],
    'Admin card sequence numbering for 4th-A must stay untouched'
  );
  assert.deepEqual(
    sec4bAdmin.map((s) => getAdminStudentSequence(adminSeqMap, s)),
    [7, 8, 9],
    'Admin card continuous sequence numbering for 4th-B must stay untouched'
  );
  assert.deepEqual(
    sec6aAdmin.map((s) => getAdminStudentSequence(adminSeqMap, s)),
    [1, 2, 3, 4],
    'Admin card independent sequence numbering for final class 6th-A must stay untouched'
  );

  // Verify individual card section sequence numbering starts at 1 per section independently
  const cardSeqMap = calculateStudentCardSectionSequences(students, year.id, year.id);
  assert.deepEqual(
    sec4aAdmin.map((s) => cardSeqMap[s.id]),
    [1, 2, 3, 4, 5, 6],
    'Student card sequence numbering for 4th-A must match Admin order and start at 1'
  );
  assert.deepEqual(
    sec4bAdmin.map((s) => cardSeqMap[s.id]),
    [1, 2, 3],
    'Student card sequence numbering for 4th-B must remain section-scoped starting at 1'
  );

  // 3. Exercise real SQLite getTeacherClassRoster for every section
  await electronDb._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data');
  if (fs.existsSync(testDataDir)) fs.rmSync(testDataDir, { recursive: true, force: true });
  fs.mkdirSync(testDataDir, { recursive: true });
  electronDb._reopenDb();

  try {
    await electronDb.initDb();
    await electronDb.upsertYear(year);
    for (const c of classes) await electronDb.upsertClass(c);
    for (const sec of sections) await electronDb.upsertSection(sec);
    await electronDb.upsertSubject({
      id: 'sub-4-math',
      classId: 'cls-4-sci',
      name: 'الرياضيات',
      maxScore: 100,
      passScore: 50,
      order: 1,
    });
    await electronDb.upsertSubject({
      id: 'sub-6-math',
      classId: 'cls-6-sci',
      name: 'الرياضيات',
      maxScore: 100,
      passScore: 50,
      order: 1,
    });
    for (const stu of students) {
      await electronDb.upsertStudent(stu);
    }

    const teacher = await electronDb.createTeacherAccount({
      username: 'order.teacher',
      fullName: 'مدرس الترتيب',
      password: 'password123',
    });

    await electronDb.saveTeacherAssignments(teacher.id, [
      { id: 'asg-4a', teacherId: teacher.id, academicYearId: year.id, classId: 'cls-4-sci', sectionId: 'sec-4-a', subjectId: 'sub-4-math', createdAt: new Date().toISOString() },
      { id: 'asg-4b', teacherId: teacher.id, academicYearId: year.id, classId: 'cls-4-sci', sectionId: 'sec-4-b', subjectId: 'sub-4-math', createdAt: new Date().toISOString() },
      { id: 'asg-6a', teacherId: teacher.id, academicYearId: year.id, classId: 'cls-6-sci', sectionId: 'sec-6-a', subjectId: 'sub-6-math', createdAt: new Date().toISOString() },
    ]);

    // Save distinct grades for first, middle, and last students to verify bindings stay intact
    await electronDb.saveTeacherGradeEntryControl(year.id, 'term1Score', teacher.id);
    await electronDb.saveTeacherGrade(teacher.id, 'asg-4a', 's-4a-1', 'term1Score', 91);
    await electronDb.saveTeacherGrade(teacher.id, 'asg-4a', 's-4a-4', 'term1Score', 77);
    await electronDb.saveTeacherGrade(teacher.id, 'asg-4a', 's-4a-3', 'term1Score', 88);

    const assignments = [
      { sectionId: 'sec-4-a', assignmentId: 'asg-4a' },
      { sectionId: 'sec-4-b', assignmentId: 'asg-4b' },
      { sectionId: 'sec-6-a', assignmentId: 'asg-6a' },
    ];

    for (const { sectionId, assignmentId } of assignments) {
      const sectionRaw = students.filter((s) => s.sectionId === sectionId);
      const adminOrder = sortAsAdminCard(sectionRaw);
      const expectedIds = adminOrder.map((s) => s.id);
      const expectedNames = adminOrder.map((s) => s.name);

      // GradeEntryView & TeacherGradeRecordView order
      const sharedCompareOrder = sectionRaw.slice().sort(compareStudentsWithinSection);
      assert.deepEqual(
        sharedCompareOrder.map((s) => s.id),
        expectedIds,
        `GradeEntryView / TeacherGradeRecordView order must match Admin card verbatim for ${sectionId}`
      );

      // ReportsView individual card order
      const reportsOrder = sectionRaw.slice().sort(compareStudentsAlphabetical);
      assert.deepEqual(
        reportsOrder.map((s) => s.id),
        expectedIds,
        `ReportsView order must match Admin card verbatim for ${sectionId}`
      );

      // TeacherPortalApp client-side order
      const portalClientOrder = sortAsTeacherPortalClient(sectionRaw);
      assert.deepEqual(
        portalClientOrder.map((s) => s.id),
        expectedIds,
        `TeacherPortalApp client order must match Admin card verbatim for ${sectionId}`
      );

      // Real SQLite Teacher Portal backend roster order
      const dbRoster = await electronDb.getTeacherClassRoster(teacher.id, assignmentId);
      assert.deepEqual(
        dbRoster.students.map((s: { id: string }) => s.id),
        expectedIds,
        `SQLite getTeacherClassRoster IDs must match Admin card verbatim for ${sectionId}`
      );
      assert.deepEqual(
        dbRoster.students.map((s: { name: string }) => s.name),
        expectedNames,
        `SQLite getTeacherClassRoster names must match Admin card verbatim for ${sectionId}`
      );

      // Verify first, middle, and last students match and seatNumber values were NOT mutated
      assert.equal(dbRoster.students[0].id, expectedIds[0]);
      assert.equal(dbRoster.students[dbRoster.students.length - 1].id, expectedIds[expectedIds.length - 1]);
      for (const stu of dbRoster.students) {
        const original = sectionRaw.find((s) => s.id === stu.id)!;
        assert.equal(stu.seatNumber, original.seatNumber, `seatNumber must remain untouched for ${stu.id}`);
      }
    }

    // Verify grade bindings after ordering
    const sec4aRoster = await electronDb.getTeacherClassRoster(teacher.id, 'asg-4a');
    assert.equal(sec4aRoster.students.find((s: { id: string }) => s.id === 's-4a-1')?.term1Score, 91);
    assert.equal(sec4aRoster.students.find((s: { id: string }) => s.id === 's-4a-4')?.term1Score, 77);
    assert.equal(sec4aRoster.students.find((s: { id: string }) => s.id === 's-4a-3')?.term1Score, 88);
  } finally {
    await electronDb._closeDb();
    if (fs.existsSync(testDataDir)) fs.rmSync(testDataDir, { recursive: true, force: true });
  }

  // 4. Static wiring checks on the 4 aligned components/backend endpoint
  const gradeEntrySrc = fs.readFileSync(path.join(process.cwd(), 'src/components/GradeEntry/GradeEntryView.tsx'), 'utf8');
  assert.match(gradeEntrySrc, /sortStudentsBySectionOrder\(/, 'GradeEntryView must sort using sortStudentsBySectionOrder');
  assert.doesNotMatch(gradeEntrySrc, /Number\(a\.seatNumber\)\s*\|\|\s*0\)\s*-\s*\(Number\(b\.seatNumber\)/, 'GradeEntryView must no longer sort by seatNumber');

  const teacherRecordSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/TeacherGradeRecord/TeacherGradeRecordView.tsx'), 'utf8');
  const teacherRecordSortMatches = teacherRecordSrc.match(/sortStudentsBySectionOrder\(/g) || [];
  assert.ok(teacherRecordSortMatches.length >= 2, 'TeacherGradeRecordView must use sortStudentsBySectionOrder for both single view and batch export');
  assert.doesNotMatch(teacherRecordSrc, /\.sort\(\(a,\s*b\)\s*=>\s*a\.seatNumber\s*-\s*b\.seatNumber\)/, 'TeacherGradeRecordView must no longer sort by seatNumber');

  const portalSrc = fs.readFileSync(path.join(process.cwd(), 'src/teacher-portal/TeacherPortalApp.tsx'), 'utf8');
  assert.match(portalSrc, /const orderedStudents = roster\?\.students \|\| \[\];/, 'TeacherPortalApp must preserve authoritative server order from getTeacherClassRoster');
  assert.doesNotMatch(portalSrc, /Number\(a\.seatNumber\)\s*\|\|\s*0\)\s*-\s*\(Number\(b\.seatNumber\)/, 'TeacherPortalApp must no longer sort by seatNumber');

  console.log('unifiedStudentOrder.test.ts PASSED');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
