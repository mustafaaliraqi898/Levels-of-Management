import {
  AdminCardSequenceOrderConfig,
  SchoolClass,
  Section,
  Student,
} from '../types';
import { filterClassesByAcademicYear } from './academicYearUtils';

export interface AdminSequenceSectionEntry {
  section: Section;
  schoolClass: SchoolClass;
}

export interface AdminSequenceSectionSummary {
  sectionId: string;
  classId: string;
  className: string;
  sectionName: string;
  classType: 'non_final' | 'final';
  classOrder: number;
  studentCount: number;
  rangeStart: number | null;
  rangeEnd: number | null;
}

export interface ResolvedAdminSequenceGroups {
  nonFinalSections: AdminSequenceSectionEntry[];
  finalSections: AdminSequenceSectionEntry[];
}

export interface AdminSequencePreviewResult {
  nonFinalSummaries: AdminSequenceSectionSummary[];
  finalSummaries: AdminSequenceSectionSummary[];
  nonFinalTotalStudents: number;
  finalTotalStudents: number;
}

export function getSectionStudentKey(classId: string, sectionId: string): string {
  return `${classId}__${sectionId}`;
}

/**
 * Retrieves the temporary admin sequence for a student.
 * Supports direct lookup by student object (via internal WeakMap) or by student ID string.
 */
export function getAdminStudentSequence(
  sequences: Record<string, number> | undefined | null,
  student: Student | string | undefined | null
): number | undefined {
  if (!sequences || !student) return undefined;
  if (typeof student === 'object') {
    const refMap = (sequences as any).__studentRefs as WeakMap<Student, number> | undefined;
    const fromRef = refMap?.get(student);
    if (fromRef !== undefined) {
      return fromRef;
    }
    return sequences[student.id];
  }
  return sequences[student];
}

export function normalizeArabicForSort(name?: string | null): string {
  if (!name) return '';
  return name
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, '') // remove tashkeel (diacritics: Fatha, Damma, Kasra, Tanwin, Sukun, Dagger Alif)
    .replace(/\s+/g, ' ');
}

export function compareStudentsWithinSection(a: Student, b: Student): number {
  // Default fallback order is alphabetical within each section; seatNumber is strictly not used
  // for Admin Grade Card sequencing.
  const normA = normalizeArabicForSort(a.name);
  const normB = normalizeArabicForSort(b.name);
  const nameComp = normA.localeCompare(normB, 'ar');
  if (nameComp !== 0) return nameComp;

  return (a.id || '').localeCompare(b.id || '');
}

/**
 * Returns the saved custom ordered list of student IDs for a specific class/section, if any.
 */
export function getSavedStudentOrderForSection(
  savedOrder: AdminCardSequenceOrderConfig | null | undefined,
  classId: string,
  sectionId: string
): string[] | null {
  if (!savedOrder?.studentOrdersBySection) return null;
  const key = getSectionStudentKey(classId || '', sectionId || '');
  const list = savedOrder.studentOrdersBySection[key];
  if (!Array.isArray(list) || list.length === 0) return null;
  return list;
}

/**
 * Sorts students within a single class/section strictly following the Admin Grade Card saved order.
 * - Students present in savedOrder.studentOrdersBySection[key] appear in that exact order.
 * - Any newly added students not yet in the saved list are appended cleanly using compareStudentsWithinSection.
 * - Deleted student IDs remaining in saved list are safely ignored.
 * - Never mutates the input array or student objects (id, seatNumber, grades stay untouched).
 */
export function sortStudentsBySectionOrder(
  list: Student[],
  savedOrder?: AdminCardSequenceOrderConfig | null,
  classId?: string,
  sectionId?: string
): Student[] {
  if (list.length <= 1) return list.slice();
  const resolvedClassId = classId ?? list[0]?.classId ?? '';
  const resolvedSectionId = sectionId ?? list[0]?.sectionId ?? '';
  const savedIds = getSavedStudentOrderForSection(savedOrder, resolvedClassId, resolvedSectionId);
  if (!savedIds) {
    return list.slice().sort(compareStudentsWithinSection);
  }

  const rankMap = new Map<string, number>();
  savedIds.forEach((rawId, idx) => {
    if (typeof rawId === 'string' && rawId && !rankMap.has(rawId)) {
      rankMap.set(rawId, idx);
    }
  });

  return list.slice().sort((a, b) => {
    const rankA = rankMap.get(a.id);
    const rankB = rankMap.get(b.id);
    if (rankA !== undefined && rankB !== undefined) {
      if (rankA !== rankB) return rankA - rankB;
      return compareStudentsWithinSection(a, b);
    }
    if (rankA !== undefined) return -1;
    if (rankB !== undefined) return 1;
    return compareStudentsWithinSection(a, b);
  });
}

/**
 * Moves a student ID from one index to another inside an ordered ID array (1-based position safe).
 * Never duplicates or drops any ID.
 */
export function reorderStudentIdList(
  ids: string[],
  sourceId: string,
  targetIndex: number
): string[] {
  const fromIdx = ids.indexOf(sourceId);
  if (fromIdx === -1 || ids.length <= 1) return ids.slice();
  const clampedTarget = Math.max(0, Math.min(ids.length - 1, Math.round(targetIndex)));
  if (fromIdx === clampedTarget) return ids.slice();
  const next = ids.slice();
  const [moved] = next.splice(fromIdx, 1);
  next.splice(clampedTarget, 0, moved);
  return next;
}

function compareDefaultClassAndSection(
  a: AdminSequenceSectionEntry,
  b: AdminSequenceSectionEntry
): number {
  const orderA =
    typeof a.schoolClass.order === 'number' && Number.isFinite(a.schoolClass.order)
      ? a.schoolClass.order
      : 9999;
  const orderB =
    typeof b.schoolClass.order === 'number' && Number.isFinite(b.schoolClass.order)
      ? b.schoolClass.order
      : 9999;
  if (orderA !== orderB) return orderA - orderB;

  const classComp = (a.schoolClass.name || '').localeCompare(b.schoolClass.name || '', 'ar');
  if (classComp !== 0) return classComp;

  const secComp = (a.section.name || '').localeCompare(b.section.name || '', 'ar');
  if (secComp !== 0) return secComp;

  return (a.section.id || '').localeCompare(b.section.id || '');
}

function reconcileOrderedGroup(
  defaultEntries: AdminSequenceSectionEntry[],
  savedSectionIds?: string[] | null
): AdminSequenceSectionEntry[] {
  if (!Array.isArray(savedSectionIds) || savedSectionIds.length === 0) {
    return defaultEntries.slice();
  }

  const bySectionId = new Map<string, AdminSequenceSectionEntry>();
  const bySectionKey = new Map<string, AdminSequenceSectionEntry>();

  defaultEntries.forEach((entry) => {
    bySectionId.set(entry.section.id, entry);
    bySectionKey.set(getSectionStudentKey(entry.schoolClass.id, entry.section.id), entry);
  });

  const seenKeys = new Set<string>();
  const ordered: AdminSequenceSectionEntry[] = [];

  for (const rawId of savedSectionIds) {
    if (!rawId) continue;
    const match = bySectionKey.get(rawId) || bySectionId.get(rawId);
    if (match) {
      const matchKey = getSectionStudentKey(match.schoolClass.id, match.section.id);
      if (!seenKeys.has(matchKey)) {
        ordered.push(match);
        seenKeys.add(matchKey);
      }
    }
  }

  // Any newly added or unmentioned sections are appended in default sorted order
  for (const entry of defaultEntries) {
    const entryKey = getSectionStudentKey(entry.schoolClass.id, entry.section.id);
    if (!seenKeys.has(entryKey)) {
      ordered.push(entry);
      seenKeys.add(entryKey);
    }
  }

  return ordered;
}

/**
 * Resolves and reconciles the ordered section lists for both groups (non-final and final)
 * for a given academic year:
 * - Newly added sections appear automatically in their appropriate group.
 * - Deleted sections are cleanly excluded.
 * - Classes whose `classType` changed between 'non_final' and 'final' are moved automatically.
 * - Saved custom drag-and-drop ordering is preserved for all existing sections.
 */
export function resolveAdminSequenceGroups(
  classes: SchoolClass[],
  sections: Section[],
  academicYearId: string,
  savedOrder?: AdminCardSequenceOrderConfig | null,
  defaultYearId?: string
): ResolvedAdminSequenceGroups {
  if (!academicYearId) {
    return { nonFinalSections: [], finalSections: [] };
  }

  const yearClasses = filterClassesByAcademicYear(
    classes,
    academicYearId,
    defaultYearId || academicYearId
  );

  const nonFinalClassMap = new Map<string, SchoolClass>();
  const finalClassMap = new Map<string, SchoolClass>();

  yearClasses.forEach((cls) => {
    if (cls.classType === 'final') {
      finalClassMap.set(cls.id, cls);
    } else {
      nonFinalClassMap.set(cls.id, cls);
    }
  });

  const defaultNonFinal: AdminSequenceSectionEntry[] = [];
  const defaultFinal: AdminSequenceSectionEntry[] = [];

  sections.forEach((sec) => {
    const nonFinalCls = nonFinalClassMap.get(sec.classId);
    if (nonFinalCls) {
      defaultNonFinal.push({ section: sec, schoolClass: nonFinalCls });
      return;
    }
    const finalCls = finalClassMap.get(sec.classId);
    if (finalCls) {
      defaultFinal.push({ section: sec, schoolClass: finalCls });
    }
  });

  defaultNonFinal.sort(compareDefaultClassAndSection);
  defaultFinal.sort(compareDefaultClassAndSection);

  return {
    nonFinalSections: reconcileOrderedGroup(defaultNonFinal, savedOrder?.nonFinalSectionIds),
    finalSections: reconcileOrderedGroup(defaultFinal, savedOrder?.finalSectionIds),
  };
}

/**
 * Calculates independent student sequences exclusively for the Admin Grade Card section.
 *
 * Rules:
 * 1. Dedicated sequence exclusively for admin grade cards, independent of stored `seatNumber` in SQLite.
 * 2. Divided into two independent groups based on `classType` ('non_final' vs 'final'):
 *    - Non-final group starts at 1 and increments continuously across all ordered non-final sections.
 *    - Final group starts independently at 1 and increments continuously across all ordered final sections.
 * 3. Uses the admin-saved class/section ordering (`savedOrder`), reconciled with live classes & sections.
 * 4. Calculated globally per academic year (`academicYearId`) so exporting or previewing a single section
 *    always uses the student's true global sequence rather than restarting at 1.
 * 5. Never mutates `seatNumber` or any student/grade data.
 */
export function calculateAdminStudentSequences(
  students: Student[],
  classes: SchoolClass[],
  sections: Section[],
  academicYearId: string,
  savedOrder?: AdminCardSequenceOrderConfig | null,
  defaultYearId?: string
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

  const yearStudents = students.filter(
    (s) =>
      s.academicYearId === academicYearId ||
      (!s.academicYearId && Boolean(defaultYearId && academicYearId === defaultYearId))
  );
  if (yearStudents.length === 0) return sequenceMap;

  const classMap = new Map<string, SchoolClass>();
  classes.forEach((c) => classMap.set(c.id, c));

  // Map students by composite key `${classId}__${sectionId}` to prevent cross-class collisions
  const studentsBySectionKey = new Map<string, Student[]>();
  yearStudents.forEach((stu) => {
    const key = getSectionStudentKey(stu.classId || '', stu.sectionId || '');
    const list = studentsBySectionKey.get(key);
    if (list) {
      list.push(stu);
    } else {
      studentsBySectionKey.set(key, [stu]);
    }
  });

  // Sort each section's students using the saved Admin Grade Card custom order when present,
  // falling back to Arabic alphabetical order (normalized without tashkeel).
  studentsBySectionKey.forEach((list, key) => {
    const sample = list[0];
    const sorted = sortStudentsBySectionOrder(
      list,
      savedOrder,
      sample?.classId || key.split('__')[0] || '',
      sample?.sectionId || key.split('__')[1] || ''
    );
    studentsBySectionKey.set(key, sorted);
  });

  const { nonFinalSections, finalSections } = resolveAdminSequenceGroups(
    classes,
    sections,
    academicYearId,
    savedOrder,
    defaultYearId
  );

  const assignedStudents = new Set<Student>();

  // 1. Non-final group (starts strictly at 1, continuous across all non-final sections)
  let nonFinalCounter = 1;
  nonFinalSections.forEach(({ section, schoolClass }) => {
    const key = getSectionStudentKey(schoolClass.id, section.id);
    const list = studentsBySectionKey.get(key) || [];
    list.forEach((stu) => {
      if (!assignedStudents.has(stu)) {
        const seq = nonFinalCounter++;
        studentRefMap.set(stu, seq);
        if (stu.id && !Object.prototype.hasOwnProperty.call(sequenceMap, stu.id)) {
          sequenceMap[stu.id] = seq;
        }
        assignedStudents.add(stu);
      }
    });
  });

  // Fallback for any non-final students not matched to an active section
  const orphanNonFinal = yearStudents
    .filter(
      (stu) =>
        !assignedStudents.has(stu) && classMap.get(stu.classId)?.classType !== 'final'
    )
    .sort((a, b) => {
      const clsA = classMap.get(a.classId);
      const clsB = classMap.get(b.classId);
      const orderDiff = (clsA?.order ?? 9999) - (clsB?.order ?? 9999);
      if (orderDiff !== 0) return orderDiff;
      return compareStudentsWithinSection(a, b);
    });
  orphanNonFinal.forEach((stu) => {
    if (!assignedStudents.has(stu)) {
      const seq = nonFinalCounter++;
      studentRefMap.set(stu, seq);
      if (stu.id && !Object.prototype.hasOwnProperty.call(sequenceMap, stu.id)) {
        sequenceMap[stu.id] = seq;
      }
      assignedStudents.add(stu);
    }
  });

  // 2. Final group (starts strictly and independently at 1, continuous across all final sections)
  let finalCounter = 1;
  finalSections.forEach(({ section, schoolClass }) => {
    const key = getSectionStudentKey(schoolClass.id, section.id);
    const list = studentsBySectionKey.get(key) || [];
    list.forEach((stu) => {
      if (!assignedStudents.has(stu)) {
        const seq = finalCounter++;
        studentRefMap.set(stu, seq);
        if (stu.id && !Object.prototype.hasOwnProperty.call(sequenceMap, stu.id)) {
          sequenceMap[stu.id] = seq;
        }
        assignedStudents.add(stu);
      }
    });
  });

  // Fallback for any final students not matched to an active section
  const orphanFinal = yearStudents
    .filter(
      (stu) =>
        !assignedStudents.has(stu) && classMap.get(stu.classId)?.classType === 'final'
    )
    .sort((a, b) => {
      const clsA = classMap.get(a.classId);
      const clsB = classMap.get(b.classId);
      const orderDiff = (clsA?.order ?? 9999) - (clsB?.order ?? 9999);
      if (orderDiff !== 0) return orderDiff;
      return compareStudentsWithinSection(a, b);
    });
  orphanFinal.forEach((stu) => {
    if (!assignedStudents.has(stu)) {
      const seq = finalCounter++;
      studentRefMap.set(stu, seq);
      if (stu.id && !Object.prototype.hasOwnProperty.call(sequenceMap, stu.id)) {
        sequenceMap[stu.id] = seq;
      }
      assignedStudents.add(stu);
    }
  });

  return sequenceMap;
}

/**
 * Generates live section summaries with student counts and resulting sequence ranges
 * for previewing inside the Admin Sequence Order Settings UI prior to or after saving.
 */
export function buildAdminSequencePreviewSummaries(
  students: Student[],
  classes: SchoolClass[],
  sections: Section[],
  academicYearId: string,
  draftOrder?: Partial<AdminCardSequenceOrderConfig> | null,
  defaultYearId?: string
): AdminSequencePreviewResult {
  const normalizedDraft: AdminCardSequenceOrderConfig | null = academicYearId
    ? {
        academicYearId,
        nonFinalSectionIds: Array.isArray(draftOrder?.nonFinalSectionIds)
          ? draftOrder.nonFinalSectionIds
          : [],
        finalSectionIds: Array.isArray(draftOrder?.finalSectionIds)
          ? draftOrder.finalSectionIds
          : [],
      }
    : null;

  const { nonFinalSections, finalSections } = resolveAdminSequenceGroups(
    classes,
    sections,
    academicYearId,
    normalizedDraft,
    defaultYearId
  );

  const countBySectionKey = new Map<string, number>();
  students.forEach((stu) => {
    if (
      stu.academicYearId !== academicYearId &&
      !(defaultYearId && academicYearId === defaultYearId && !stu.academicYearId)
    ) {
      return;
    }
    const key = getSectionStudentKey(stu.classId || '', stu.sectionId || '');
    countBySectionKey.set(key, (countBySectionKey.get(key) || 0) + 1);
  });

  const buildGroupSummaries = (
    entries: AdminSequenceSectionEntry[],
    groupType: 'non_final' | 'final'
  ): { summaries: AdminSequenceSectionSummary[]; totalStudents: number } => {
    let counter = 1;
    let totalStudents = 0;

    const summaries: AdminSequenceSectionSummary[] = entries.map(({ section, schoolClass }) => {
      const key = getSectionStudentKey(schoolClass.id, section.id);
      const studentCount = countBySectionKey.get(key) || 0;
      let rangeStart: number | null = null;
      let rangeEnd: number | null = null;

      if (studentCount > 0) {
        rangeStart = counter;
        rangeEnd = counter + studentCount - 1;
        counter += studentCount;
        totalStudents += studentCount;
      }

      return {
        sectionId: section.id,
        classId: schoolClass.id,
        className: schoolClass.name,
        sectionName: section.name,
        classType: groupType,
        classOrder: typeof schoolClass.order === 'number' ? schoolClass.order : 9999,
        studentCount,
        rangeStart,
        rangeEnd,
      };
    });

    return { summaries, totalStudents };
  };

  const nonFinalRes = buildGroupSummaries(nonFinalSections, 'non_final');
  const finalRes = buildGroupSummaries(finalSections, 'final');

  return {
    nonFinalSummaries: nonFinalRes.summaries,
    finalSummaries: finalRes.summaries,
    nonFinalTotalStudents: nonFinalRes.totalStudents,
    finalTotalStudents: finalRes.totalStudents,
  };
}
