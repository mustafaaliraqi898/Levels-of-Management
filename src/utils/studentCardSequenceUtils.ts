import { AdminCardSequenceOrderConfig, Student } from '../types';
import { sortStudentsBySectionOrder } from './adminSequenceUtils';

/**
 * Normalizes Arabic string for alphabetical sorting by stripping tashkeel (diacritics).
 */
export function normalizeArabicForSort(name?: string | null): string {
  if (!name) return '';
  return name
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Remove Arabic tashkeel & dagger alif
    .replace(/\s+/g, ' ');
}

/**
 * Compares two students alphabetically by their Arabic name without tashkeel.
 * Uses student ID as deterministic tie-breaker only when names are strictly identical.
 */
export function compareStudentsAlphabetical(a: Student, b: Student): number {
  const normA = normalizeArabicForSort(a.name);
  const normB = normalizeArabicForSort(b.name);
  const nameComp = normA.localeCompare(normB, 'ar');
  if (nameComp !== 0) return nameComp;
  return (a.id || '').localeCompare(b.id || '');
}

/**
 * Calculates independent student sequences exclusively for Individual Student Grade Cards (بطاقة درجات الطالب الفردية).
 *
 * Rules:
 * 1. Each section has its own completely independent sequence starting at 1 and ending at its student count (1..N).
 * 2. No shared continuous counter across sections, even within the same class.
 * 3. Follows the saved Admin Grade Card student order within each section when present; otherwise falls back to Arabic alphabetical order.
 * 4. Independent of Student ID, seatNumber, registrationNumber, or any saved seatNumber sequence.
 * 5. Temporary, calculated on-the-fly, never mutates the database or student records.
 */
export function calculateStudentCardSectionSequences(
  allStudents: Student[],
  academicYearId?: string | null,
  defaultYearId?: string | null,
  savedOrder?: AdminCardSequenceOrderConfig | null
): Record<string, number> {
  const sequenceMap: Record<string, number> = {};
  const studentRefMap = new WeakMap<Student, number>();

  Object.defineProperty(sequenceMap, '__studentRefs', {
    value: studentRefMap,
    enumerable: false,
    writable: false,
    configurable: true,
  });

  if (!academicYearId) return sequenceMap;

  const yearStudents = allStudents.filter(
    (s) =>
      s.academicYearId === academicYearId ||
      (!s.academicYearId && Boolean(defaultYearId && academicYearId === defaultYearId))
  );

  // Group students by section key `${classId}__${sectionId}`
  const studentsBySection = new Map<string, Student[]>();
  yearStudents.forEach((stu) => {
    const key = `${stu.classId || ''}__${stu.sectionId || ''}`;
    const list = studentsBySection.get(key) || [];
    list.push(stu);
    studentsBySection.set(key, list);
  });

  // For each section independently: order by Admin Grade Card saved order (or alphabetical fallback), counter starts at 1
  studentsBySection.forEach((list, key) => {
    const sample = list[0];
    const ordered = sortStudentsBySectionOrder(
      list,
      savedOrder,
      sample?.classId || key.split('__')[0] || '',
      sample?.sectionId || key.split('__')[1] || ''
    );

    let counter = 1;
    ordered.forEach((stu) => {
      const seq = counter++;
      studentRefMap.set(stu, seq);
      if (stu.id && !Object.prototype.hasOwnProperty.call(sequenceMap, stu.id)) {
        sequenceMap[stu.id] = seq;
      }
    });
  });

  return sequenceMap;
}

/**
 * Retrieves the temporary section sequence for a student.
 * Supports direct lookup by student object (via internal WeakMap) or by student ID string.
 */
export function getStudentCardSectionSequence(
  sequenceMap: Record<string, number> | undefined | null,
  student: Student | string | undefined | null
): number | undefined {
  if (!sequenceMap || !student) return undefined;
  if (typeof student === 'object') {
    const refMap = (sequenceMap as any).__studentRefs as WeakMap<Student, number> | undefined;
    const fromRef = refMap?.get(student);
    if (fromRef !== undefined) {
      return fromRef;
    }
    return sequenceMap[student.id];
  }
  return sequenceMap[student];
}
