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

function getSectionStudentKey(classId: string, sectionId: string): string {
  return `${classId}::${sectionId}`;
}

function compareStudentsWithinSection(a: Student, b: Student): number {
  // Student order is alphabetical within each section; seatNumber is not used
  // for Admin Grade Card sequencing.
  const nameComp = (a.name || '').trim().localeCompare((b.name || '').trim(), 'ar');
  if (nameComp !== 0) return nameComp;

  return (a.id || '').localeCompare(b.id || '');
}

function reconcileOrderedGroup(
  defaultEntries: AdminSequenceSectionEntry[],
  savedSectionIds?: string[] | null
): AdminSequenceSectionEntry[] {
  if (!Array.isArray(savedSectionIds) || savedSectionIds.length === 0) {
    return defaultEntries.slice();
  }

  const byId = new Map<string, AdminSequenceSectionEntry>();
  defaultEntries.forEach((entry) => byId.set(entry.section.id, entry));

  const seen = new Set<string>();
  const ordered: AdminSequenceSectionEntry[] = [];

  for (const secId of savedSectionIds) {
    if (!secId || seen.has(secId)) continue;
    const match = byId.get(secId);
    if (match) {
      ordered.push(match);
      seen.add(secId);
    }
  }

  for (const entry of defaultEntries) {
    if (!seen.has(entry.section.id)) {
      ordered.push(entry);
      seen.add(entry.section.id);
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
  if (!academicYearId) return sequenceMap;

  const yearStudents = students.filter((s) => s.academicYearId === academicYearId);
  if (yearStudents.length === 0) return sequenceMap;

  const classMap = new Map<string, SchoolClass>();
  classes.forEach((c) => classMap.set(c.id, c));

  const studentsBySection = new Map<string, Student[]>();
  yearStudents.forEach((stu) => {
    const secKey = getSectionStudentKey(stu.classId, stu.sectionId || '');
    const list = studentsBySection.get(secKey);
    if (list) {
      list.push(stu);
    } else {
      studentsBySection.set(secKey, [stu]);
    }
  });

  studentsBySection.forEach((list) => {
    list.sort(compareStudentsWithinSection);
  });

  const { nonFinalSections, finalSections } = resolveAdminSequenceGroups(
    classes,
    sections,
    academicYearId,
    savedOrder,
    defaultYearId
  );

  const assignedStudentIds = new Set<string>();

  // 1. Non-final group (starts at 1)
  let nonFinalCounter = 1;
  nonFinalSections.forEach(({ section }) => {
    const list = studentsBySection.get(getSectionStudentKey(section.classId, section.id)) || [];
    list.forEach((stu) => {
      sequenceMap[stu.id] = nonFinalCounter++;
      assignedStudentIds.add(stu.id);
    });
  });

  // Fallback for any non-final students not matched to an active section
  const orphanNonFinal = yearStudents
    .filter(
      (stu) =>
        !assignedStudentIds.has(stu.id) && classMap.get(stu.classId)?.classType !== 'final'
    )
    .sort((a, b) => {
      const clsA = classMap.get(a.classId);
      const clsB = classMap.get(b.classId);
      const orderDiff = (clsA?.order ?? 9999) - (clsB?.order ?? 9999);
      if (orderDiff !== 0) return orderDiff;
      return compareStudentsWithinSection(a, b);
    });
  orphanNonFinal.forEach((stu) => {
    sequenceMap[stu.id] = nonFinalCounter++;
    assignedStudentIds.add(stu.id);
  });

  // 2. Final group (independent sequence starting at 1)
  let finalCounter = 1;
  finalSections.forEach(({ section }) => {
    const list = studentsBySection.get(getSectionStudentKey(section.classId, section.id)) || [];
    list.forEach((stu) => {
      sequenceMap[stu.id] = finalCounter++;
      assignedStudentIds.add(stu.id);
    });
  });

  // Fallback for any final students not matched to an active section
  const orphanFinal = yearStudents
    .filter(
      (stu) =>
        !assignedStudentIds.has(stu.id) && classMap.get(stu.classId)?.classType === 'final'
    )
    .sort((a, b) => {
      const clsA = classMap.get(a.classId);
      const clsB = classMap.get(b.classId);
      const orderDiff = (clsA?.order ?? 9999) - (clsB?.order ?? 9999);
      if (orderDiff !== 0) return orderDiff;
      return compareStudentsWithinSection(a, b);
    });
  orphanFinal.forEach((stu) => {
    sequenceMap[stu.id] = finalCounter++;
    assignedStudentIds.add(stu.id);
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

  const countBySection = new Map<string, number>();
  students.forEach((stu) => {
    if (stu.academicYearId !== academicYearId) return;
    const secKey = getSectionStudentKey(stu.classId, stu.sectionId || '');
    countBySection.set(secKey, (countBySection.get(secKey) || 0) + 1);
  });

  const buildGroupSummaries = (
    entries: AdminSequenceSectionEntry[],
    groupType: 'non_final' | 'final'
  ): { summaries: AdminSequenceSectionSummary[]; totalStudents: number } => {
    let counter = 1;
    let totalStudents = 0;

    const summaries: AdminSequenceSectionSummary[] = entries.map(({ section, schoolClass }) => {
      const studentCount = countBySection.get(getSectionStudentKey(schoolClass.id, section.id)) || 0;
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
