import { SchoolClass, Section, Student } from '../types';

/**
 * Calculates independent student sequences exclusively for the Admin Grade Card section.
 *
 * Requirements:
 * 1. Dedicated sequence exclusively for admin grade cards, independent of stored `seatNumber` in SQLite.
 * 2. Divided into two distinct groups based on class type (`classType: 'non_final' | 'final'` in `classes`):
 *    - Non-final classes (الصفوف غير المنتهية): Starts at 1 and increments sequentially across all non-final classes.
 *    - Final classes (الصفوف المنتهية): Independent sequence starting at 1 and incrementing sequentially across all final classes.
 * 3. Based on class type registered in class settings ('final' vs 'non_final' or default).
 * 4. Calculated per the selected academic year (`academicYearId`).
 * 5. Stable and deterministic sorting:
 *    - Class order (ascending), then Class name (Arabic localeCompare).
 *    - Section name (Arabic localeCompare).
 *    - Student seatNumber (ascending), then Student name (Arabic localeCompare), then student ID.
 * 6. Returns a mapping of studentId -> independentSequenceNumber.
 * 7. Never mutates SQLite `seatNumber` or stored student records.
 */
export function calculateAdminStudentSequences(
  students: Student[],
  classes: SchoolClass[],
  sections: Section[],
  academicYearId: string
): Record<string, number> {
  const sequenceMap: Record<string, number> = {};
  if (!academicYearId) return sequenceMap;

  // Filter students for the specified academic year
  const yearStudents = students.filter((s) => s.academicYearId === academicYearId);
  if (yearStudents.length === 0) return sequenceMap;

  // Map classes by id for quick lookup
  const classMap = new Map<string, SchoolClass>();
  classes.forEach((c) => classMap.set(c.id, c));

  // Map sections by id for quick lookup
  const sectionMap = new Map<string, Section>();
  sections.forEach((sec) => sectionMap.set(sec.id, sec));

  // Deterministic comparator for stable ordering
  const compareStudents = (a: Student, b: Student): number => {
    const classA = classMap.get(a.classId);
    const classB = classMap.get(b.classId);

    // 1. Class order
    const orderA = typeof classA?.order === 'number' && Number.isFinite(classA.order) ? classA.order : 9999;
    const orderB = typeof classB?.order === 'number' && Number.isFinite(classB.order) ? classB.order : 9999;
    if (orderA !== orderB) return orderA - orderB;

    // 2. Class name
    const classNameA = classA?.name || '';
    const classNameB = classB?.name || '';
    const classComp = classNameA.localeCompare(classNameB, 'ar');
    if (classComp !== 0) return classComp;

    // 3. Section name
    const secA = sectionMap.get(a.sectionId)?.name || '';
    const secB = sectionMap.get(b.sectionId)?.name || '';
    const secComp = secA.localeCompare(secB, 'ar');
    if (secComp !== 0) return secComp;

    // 4. Student seatNumber
    const seatA = typeof a.seatNumber === 'number' && Number.isFinite(a.seatNumber) ? a.seatNumber : 99999;
    const seatB = typeof b.seatNumber === 'number' && Number.isFinite(b.seatNumber) ? b.seatNumber : 99999;
    if (seatA !== seatB) return seatA - seatB;

    // 5. Student name
    const nameComp = (a.name || '').localeCompare(b.name || '', 'ar');
    if (nameComp !== 0) return nameComp;

    // 6. Student ID fallback
    return (a.id || '').localeCompare(b.id || '');
  };

  // Partition students into non-final and final groups
  const nonFinalStudents: Student[] = [];
  const finalStudents: Student[] = [];

  yearStudents.forEach((student) => {
    const classObj = classMap.get(student.classId);
    const isFinal = classObj?.classType === 'final';
    if (isFinal) {
      finalStudents.push(student);
    } else {
      nonFinalStudents.push(student);
    }
  });

  // Sort each group deterministically
  nonFinalStudents.sort(compareStudents);
  finalStudents.sort(compareStudents);

  // Assign sequential sequence starting from 1 for non-final classes
  nonFinalStudents.forEach((student, index) => {
    sequenceMap[student.id] = index + 1;
  });

  // Assign independent sequential sequence starting from 1 for final classes
  finalStudents.forEach((student, index) => {
    sequenceMap[student.id] = index + 1;
  });

  return sequenceMap;
}
