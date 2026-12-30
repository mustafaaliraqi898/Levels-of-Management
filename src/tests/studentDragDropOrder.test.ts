import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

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

const testRootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'school-dnd-order-'));
const prevCwd = process.cwd();
process.chdir(testRootDir);
const require = createRequire(import.meta.url);
const electronDb = require('../../electron/database.cjs');
process.chdir(prevCwd);

const {
  calculateAdminStudentSequences,
  getAdminStudentSequence,
  getSectionStudentKey,
  reorderStudentIdList,
  sortStudentsBySectionOrder,
} = await import('../utils/adminSequenceUtils');
const {
  calculateStudentCardSectionSequences,
  getStudentCardSectionSequence,
} = await import('../utils/studentCardSequenceUtils');
const { LocalStorageEngine } = await import('../services/storage');
const { AdminStudentOrderManager } = await import('../components/AdminCard/AdminStudentOrderManager');

import type {
  AcademicYear,
  AdminCardSequenceOrderConfig,
  SchoolClass,
  Section,
  Student,
} from '../types';

async function run() {
  console.log('--- Running Student Drag & Drop Reordering & 5-Section Parity Test Suite ---');

  const year: AcademicYear = { id: 'y-dnd-2026', name: '2026-2027', isCurrent: true };
  const classes: SchoolClass[] = [
    { id: 'cls-4-sci', name: 'الرابع العلمي', stage: 'الرابع', order: 1, academicYearId: year.id, classType: 'non_final' },
    { id: 'cls-6-sci', name: 'السادس العلمي', stage: 'السادس', order: 2, academicYearId: year.id, classType: 'final' },
  ];
  const sections: Section[] = [
    { id: 'sec-4-a', classId: 'cls-4-sci', name: 'أ' },
    { id: 'sec-4-b', classId: 'cls-4-sci', name: 'ب' },
    { id: 'sec-6-a', classId: 'cls-6-sci', name: 'أ' },
  ];

  // 35 students in 4th Scientific - Section A (so we can literally test #1 -> #30!)
  const sec4aStudents: Student[] = Array.from({ length: 35 }, (_, i) => ({
    id: `stu-4a-${String(i + 1).padStart(2, '0')}`,
    name: i === 0 ? 'أحمد علي محمد' : `طالب ${String(i + 1).padStart(2, '0')}`,
    seatNumber: 100 + i,
    registrationNumber: String(5000 + i),
    academicYearId: year.id,
    classId: 'cls-4-sci',
    sectionId: 'sec-4-a',
  }));

  // 5 students in 4th Scientific - Section B (must remain strictly unaffected!)
  const sec4bStudents: Student[] = Array.from({ length: 5 }, (_, i) => ({
    id: `stu-4b-${i + 1}`,
    name: ['أمين', 'باسم', 'جعفر', 'حسين', 'سجاد'][i],
    seatNumber: 200 + i,
    registrationNumber: String(6000 + i),
    academicYearId: year.id,
    classId: 'cls-4-sci',
    sectionId: 'sec-4-b',
  }));

  // 4 students in 6th Scientific - Section A (final class, independent global numbering)
  const sec6aStudents: Student[] = Array.from({ length: 4 }, (_, i) => ({
    id: `stu-6a-${i + 1}`,
    name: ['إبراهيم', 'خالد', 'طارق', 'وليد'][i],
    seatNumber: 300 + i,
    registrationNumber: String(7000 + i),
    academicYearId: year.id,
    classId: 'cls-6-sci',
    sectionId: 'sec-6-a',
  }));

  const allStudents = [...sec4aStudents, ...sec4bStudents, ...sec6aStudents];
  const initial4aIds = sortStudentsBySectionOrder(sec4aStudents, null, 'cls-4-sci', 'sec-4-a').map((s) => s.id);
  const initial4bIds = sortStudentsBySectionOrder(sec4bStudents, null, 'cls-4-sci', 'sec-4-b').map((s) => s.id);
  const initial6aIds = sortStudentsBySectionOrder(sec6aStudents, null, 'cls-6-sci', 'sec-6-a').map((s) => s.id);

  // Sanity: first student in 4th-A is أحمد (stu-4a-01)
  assert.equal(initial4aIds[0], 'stu-4a-01');

  // 1. Move student #1 (أحمد) -> position #30 (index 29)
  console.log('Test 1: Moving student #1 (أحمد) to position #30...');
  const moved1to30 = reorderStudentIdList(initial4aIds, 'stu-4a-01', 29);
  assert.equal(moved1to30.length, 35);
  assert.equal(new Set(moved1to30).size, 35, 'No duplicate student IDs after move');
  assert.equal(moved1to30.indexOf('stu-4a-01'), 29, 'أحمد must be at position #30 (index 29)');
  assert.equal(moved1to30[0], initial4aIds[1], 'Former #2 must shift up to #1');

  // 2. Move student from middle (index 15, above أحمد at 29) -> beginning (index 0)
  console.log('Test 2: Moving middle student to beginning...');
  const midStudentId = moved1to30[15];
  const prevFirstId = moved1to30[0];
  const movedMidToStart = reorderStudentIdList(moved1to30, midStudentId, 0);
  assert.equal(movedMidToStart.length, 35);
  assert.equal(new Set(movedMidToStart).size, 35);
  assert.equal(movedMidToStart[0], midStudentId);
  assert.equal(movedMidToStart.indexOf(prevFirstId), 1, 'Former #1 shifts cleanly by +1 to #2');
  assert.equal(movedMidToStart.indexOf('stu-4a-01'), 29, 'أحمد stays at position #30 when a student above him moves to #1');

  // 3. Move student from beginning (index 0) -> end (index 34)
  console.log('Test 3: Moving beginning student to end...');
  const firstId = movedMidToStart[0];
  const movedStartToEnd = reorderStudentIdList(movedMidToStart, firstId, 34);
  assert.equal(movedStartToEnd.length, 35);
  assert.equal(new Set(movedStartToEnd).size, 35);
  assert.equal(movedStartToEnd[34], firstId);
  assert.equal(movedStartToEnd.indexOf('stu-4a-01'), 28, 'أحمد shifts cleanly by -1 to position #29 (index 28)');

  // 4. Sequential multiple moves
  console.log('Test 4: Sequential multi-student moves...');
  let chain = initial4aIds.slice();
  chain = reorderStudentIdList(chain, 'stu-4a-01', 29); // أحمد #1 -> #30
  chain = reorderStudentIdList(chain, 'stu-4a-10', 0);  // move #10 -> #1
  chain = reorderStudentIdList(chain, 'stu-4a-05', 34); // move #5 -> #35
  assert.equal(chain.length, 35);
  assert.equal(new Set(chain).size, 35);
  assert.equal(chain[0], 'stu-4a-10');
  assert.equal(chain[34], 'stu-4a-05');

  // Verify exact saved config via LocalStorageEngine (also preserves existing section ordering!)
  console.log('Test 5: LocalStorageEngine saveSectionStudentOrder preserves section order and other sections...');
  globalThis.localStorage.clear();
  const engine = new LocalStorageEngine();
  // Save section-level order first
  await engine.saveAdminCardSequenceOrder({
    academicYearId: year.id,
    nonFinalSectionIds: ['sec-4-a', 'sec-4-b'],
    finalSectionIds: ['sec-6-a'],
  });
  // Now save student-level order ONLY for sec-4-a
  const secRes = await engine.saveSectionStudentOrder(year.id, 'cls-4-sci', 'sec-4-a', moved1to30);
  assert.equal(secRes.success, true);
  assert.deepEqual(secRes.data?.nonFinalSectionIds, ['sec-4-a', 'sec-4-b']);
  assert.deepEqual(secRes.data?.finalSectionIds, ['sec-6-a']);
  assert.deepEqual(
    secRes.data?.studentOrdersBySection?.[getSectionStudentKey('cls-4-sci', 'sec-4-a')],
    moved1to30
  );

  // Saving section-level order omitting studentOrdersBySection MUST preserve student orders!
  const reSaveSection = await engine.saveAdminCardSequenceOrder({
    academicYearId: year.id,
    nonFinalSectionIds: ['sec-4-b', 'sec-4-a'],
    finalSectionIds: ['sec-6-a'],
  });
  assert.equal(reSaveSection.success, true);
  assert.deepEqual(
    reSaveSection.data?.studentOrdersBySection?.[getSectionStudentKey('cls-4-sci', 'sec-4-a')],
    moved1to30,
    'Section reordering must never erase saved student ordering'
  );

  // Restore section order sec-4-a then sec-4-b for continuous numbering check
  await engine.saveAdminCardSequenceOrder({
    academicYearId: year.id,
    nonFinalSectionIds: ['sec-4-a', 'sec-4-b'],
    finalSectionIds: ['sec-6-a'],
  });

  // Simulate reload
  const reloadedEngine = new LocalStorageEngine();
  const reloadedConfig: AdminCardSequenceOrderConfig | null = reloadedEngine.getAdminCardSequenceOrder(year.id);
  assert.ok(reloadedConfig);
  assert.deepEqual(
    reloadedConfig.studentOrdersBySection?.[getSectionStudentKey('cls-4-sci', 'sec-4-a')],
    moved1to30,
    'Saved student order must persist across engine reload'
  );

  // 6. Verify strict parity across all 5 sections + real SQLite Teacher Portal persistence
  console.log('Test 6: Verifying identical order across all 5 sections + SQLite close/reopen persistence...');
  // 6a. Admin Grade Card global sequences
  const adminSeqMap = calculateAdminStudentSequences(
    allStudents,
    classes,
    sections,
    year.id,
    reloadedConfig,
    year.id
  );
  const admin4aOrdered = sec4aStudents
    .slice()
    .sort((a, b) => (getAdminStudentSequence(adminSeqMap, a) ?? 0) - (getAdminStudentSequence(adminSeqMap, b) ?? 0));
  assert.deepEqual(admin4aOrdered.map((s) => s.id), moved1to30);
  assert.deepEqual(
    admin4aOrdered.map((s) => getAdminStudentSequence(adminSeqMap, s)),
    Array.from({ length: 35 }, (_, i) => i + 1),
    'Admin sequences for 4th-A must be contiguous 1..35 without gaps or duplicates'
  );
  assert.equal(getAdminStudentSequence(adminSeqMap, 'stu-4a-01'), 30, 'أحمد global Admin sequence must be 30');

  // Verify 4th-B continues seamlessly 36..40 in its ORIGINAL order (strict independence!)
  const admin4bOrdered = sec4bStudents
    .slice()
    .sort((a, b) => (getAdminStudentSequence(adminSeqMap, a) ?? 0) - (getAdminStudentSequence(adminSeqMap, b) ?? 0));
  assert.deepEqual(admin4bOrdered.map((s) => s.id), initial4bIds, 'Section B order must stay strictly untouched');
  assert.deepEqual(
    admin4bOrdered.map((s) => getAdminStudentSequence(adminSeqMap, s)),
    [36, 37, 38, 39, 40]
  );

  // 6b. GradeEntryView order
  const gradeEntry4a = sortStudentsBySectionOrder(sec4aStudents, reloadedConfig, 'cls-4-sci', 'sec-4-a');
  assert.deepEqual(gradeEntry4a.map((s) => s.id), moved1to30);

  // 6c. Individual Student Grade Card (ReportsView) order & section-scoped 1..35 numbering
  const cardSeqMap = calculateStudentCardSectionSequences(allStudents, year.id, year.id, reloadedConfig);
  const reports4a = sortStudentsBySectionOrder(sec4aStudents, reloadedConfig, 'cls-4-sci', 'sec-4-a');
  assert.deepEqual(reports4a.map((s) => s.id), moved1to30);
  assert.equal(getStudentCardSectionSequence(cardSeqMap, 'stu-4a-01'), 30, 'أحمد Student Card sequence must be 30');
  assert.equal(getStudentCardSectionSequence(cardSeqMap, moved1to30[0]), 1);
  // Section B Student Card starts independently at 1 in untouched order
  const card4bSeqs = initial4bIds.map((id) => cardSeqMap[id]);
  assert.deepEqual(card4bSeqs, [1, 2, 3, 4, 5]);

  // 6d. TeacherGradeRecordView order
  const teacherRecord4a = sortStudentsBySectionOrder(sec4aStudents, reloadedConfig, 'cls-4-sci', 'sec-4-a');
  assert.deepEqual(teacherRecord4a.map((s) => s.id), moved1to30);

  // 6e. Real SQLite Teacher Portal persistence + close & reopen + grade binding immutability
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
    for (const stu of allStudents) await electronDb.upsertStudent(stu);

    const teacher = await electronDb.createTeacherAccount({
      username: 'dnd.teacher',
      fullName: 'مدرس السحب والإفلات',
      password: 'password123',
    });
    await electronDb.saveTeacherAssignments(teacher.id, [
      { id: 'asg-4a', teacherId: teacher.id, academicYearId: year.id, classId: 'cls-4-sci', sectionId: 'sec-4-a', subjectId: 'sub-4-math', createdAt: new Date().toISOString() },
      { id: 'asg-4b', teacherId: teacher.id, academicYearId: year.id, classId: 'cls-4-sci', sectionId: 'sec-4-b', subjectId: 'sub-4-math', createdAt: new Date().toISOString() },
    ]);

    // Save distinct grades for أحمد (stu-4a-01) and another student BEFORE reordering
    await electronDb.saveTeacherGradeEntryControl(year.id, 'term1Score', teacher.id);
    await electronDb.saveTeacherGrade(teacher.id, 'asg-4a', 'stu-4a-01', 'term1Score', 96);
    await electronDb.saveTeacherGrade(teacher.id, 'asg-4a', 'stu-4a-02', 'term1Score', 71);

    // Save admin_card_sequence_order into SQLite
    await electronDb.saveSettings('admin_card_sequence_order', { [year.id]: reloadedConfig });

    // Close & reopen DB to simulate full app restart
    await electronDb._closeDb();
    electronDb._reopenDb();
    await electronDb.initDb();

    const roster4a = await electronDb.getTeacherClassRoster(teacher.id, 'asg-4a');
    assert.deepEqual(
      roster4a.students.map((s: { id: string }) => s.id),
      moved1to30,
      'Teacher Portal SQLite roster must match exact Admin dragged order after restart'
    );
    assert.equal(roster4a.students[29].id, 'stu-4a-01', 'أحمد must appear at index 29 (#30) in Teacher Portal');
    assert.equal(roster4a.students[29].term1Score, 96, 'أحمد grade binding must remain untouched');
    assert.equal(roster4a.students[29].seatNumber, 100, 'أحمد seatNumber must remain untouched');
    assert.equal(
      roster4a.students.find((s: { id: string }) => s.id === 'stu-4a-02')?.term1Score,
      71,
      'Other student grade binding must remain untouched'
    );

    const roster4b = await electronDb.getTeacherClassRoster(teacher.id, 'asg-4b');
    assert.deepEqual(
      roster4b.students.map((s: { id: string }) => s.id),
      initial4bIds,
      'Section B Teacher Portal roster must remain strictly untouched'
    );

    // Verify immutability of students table IDs & registrationNumbers
    const dbStudents4a = await electronDb.query(
      "SELECT id, seatNumber, registrationNumber FROM students WHERE classId = 'cls-4-sci' AND sectionId = 'sec-4-a'"
    );
    assert.equal(dbStudents4a.length, 35);
    const dbAhmed = dbStudents4a.find((r: any) => r.id === 'stu-4a-01');
    assert.equal(dbAhmed.seatNumber, 100);
    assert.equal(dbAhmed.registrationNumber, '5000');

    await electronDb._closeDb();
  } finally {
    if (fs.existsSync(testRootDir)) fs.rmSync(testRootDir, { recursive: true, force: true });
  }

  // 7. Newly added students append cleanly & deleted IDs are safely ignored
  console.log('Test 7: Newly added students append cleanly & deleted IDs ignored...');
  const withNewAndDeleted = sortStudentsBySectionOrder(
    [
      ...sec4aStudents.filter((s) => s.id !== 'stu-4a-05'),
      {
        id: 'stu-4a-new',
        name: 'طالب جديد مضاف',
        seatNumber: 999,
        academicYearId: year.id,
        classId: 'cls-4-sci',
        sectionId: 'sec-4-a',
      },
    ],
    reloadedConfig,
    'cls-4-sci',
    'sec-4-a'
  );
  assert.equal(withNewAndDeleted.length, 35);
  assert.equal(withNewAndDeleted[withNewAndDeleted.length - 1].id, 'stu-4a-new', 'New student appends cleanly at the end');
  assert.ok(!withNewAndDeleted.some((s) => s.id === 'stu-4a-05'), 'Deleted student does not reappear');

  // 8. Verify AdminStudentOrderManager renders draggable rows with exact live sequence positions 1..35
  console.log('Test 8: AdminStudentOrderManager SSR renders draggable rows with exact saved order...');
  const html = renderToStaticMarkup(
    React.createElement(AdminStudentOrderManager, {
      academicYearId: year.id,
      academicYear: year,
      defaultYearId: year.id,
      classes,
      sections,
      students: allStudents,
      savedOrder: reloadedConfig,
      initialClassId: 'cls-4-sci',
      initialSectionId: 'sec-4-a',
      onOrderSaved: () => {},
    })
  );
  assert.ok(html.includes('draggable="true"'), 'Student rows must be draggable');
  assert.ok(html.includes('حفظ الترتيب'), 'Save button must be present');
  assert.ok(html.includes('إلغاء التعديلات'), 'Cancel button must be present');
  assert.ok(html.includes('ترتيب مخصص محفوظ'), 'Saved custom order indicator must appear');
  assert.ok(html.includes('أحمد علي محمد'), 'Student name must render');

  // Verify initial class/section selection did NOT mutate student objects
  assert.deepEqual(
    sec4aStudents.map((s) => s.seatNumber),
    Array.from({ length: 35 }, (_, i) => 100 + i)
  );
  assert.deepEqual(
    initial6aIds.length,
    4
  );

  console.log('✅ All 8 Student Drag & Drop Reordering & 5-Section Parity tests PASSED!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
