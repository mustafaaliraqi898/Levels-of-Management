import {
  AssistanceMarkConfig,
  GradeRecord,
  MinisterialAssistanceGrant,
  MinisterialEligibilitySettings,
  RoundingRule,
  Student,
  Subject,
} from '../types';
import { calculateTermYearlyScore } from './calculations';

export const MINISTERIAL_PASS_SCORE = 50;

export function buildMinisterialGrantKey(
  academicYearId: string,
  classId: string,
  sectionId: string,
  studentId: string,
  subjectId: string,
  assistanceId: string
): string {
  return `${academicYearId}_${classId}_${sectionId || ''}_${studentId}_${subjectId}_${assistanceId}`;
}

export function getOriginalYearlyScore(
  record: GradeRecord | undefined,
  roundingRule: RoundingRule = 'standard'
): number | null {
  if (!record) return null;
  if (
    record.termYearlyScore !== null &&
    record.termYearlyScore !== undefined &&
    Number.isFinite(record.termYearlyScore)
  ) {
    return record.termYearlyScore;
  }
  return calculateTermYearlyScore(
    record.term1Score ?? null,
    record.midtermScore ?? null,
    record.term2Score ?? null,
    roundingRule
  );
}

export interface MinisterialSubjectGrantDetail {
  grantId: string;
  assistanceId: string;
  assistanceName: string;
  marksApplied: number;
  applyToGradeEntry: boolean;
}

export interface MinisterialSubjectEligibility {
  subject: Subject;
  originalScore: number | null;
  appliedAssistanceMarks: number;
  adjustedScore: number | null;
  isFailingOriginal: boolean;
  isFailingAdjusted: boolean;
  appliedGrants: MinisterialSubjectGrantDetail[];
}

export interface AssistancePoolBalance {
  config: AssistanceMarkConfig;
  totalMarks: number;
  usedMarks: number;
  remainingMarks: number;
}

export type MinisterialEligibilityCategory =
  | 'eligible_clean'
  | 'eligible_with_makeup'
  | 'ineligible';

export interface StudentMinisterialEligibilityEvaluation {
  student: Student;
  subjects: MinisterialSubjectEligibility[];
  makeupCountOriginal: number;
  makeupCountAdjusted: number;
  failingSubjectsOriginal: { subjectId: string; subjectName: string; originalScore: number }[];
  failingSubjectsAdjusted: { subjectId: string; subjectName: string; adjustedScore: number }[];
  assistedSubjects: {
    subjectId: string;
    subjectName: string;
    originalScore: number;
    appliedAssistanceMarks: number;
    adjustedScore: number;
  }[];
  totalAssistanceApplied: number;
  assistanceBalances: AssistancePoolBalance[];
  isEligible: boolean;
  statusCategory: MinisterialEligibilityCategory;
  statusLabel: 'مؤهل' | 'مؤهل (إكمال ضمن السماح)' | 'غير مؤهل';
  eligibilityReason: string;
}

export function evaluateStudentMinisterialEligibility(params: {
  student: Student;
  subjects: Subject[];
  grades: Record<string, GradeRecord>;
  settings: MinisterialEligibilitySettings;
  grants: Record<string, MinisterialAssistanceGrant>;
  academicYearId: string;
  classId: string;
  roundingRule?: RoundingRule;
}): StudentMinisterialEligibilityEvaluation {
  const {
    student,
    subjects,
    grades,
    settings,
    grants,
    academicYearId,
    classId,
    roundingRule = 'standard',
  } = params;

  const studentSectionId = student.sectionId || '';
  const activeAssistances = (settings.assistanceMarks || []).filter((a) => a.isActive);
  const activeAssistanceMap = new Map<string, AssistanceMarkConfig>();
  activeAssistances.forEach((a) => activeAssistanceMap.set(a.id, a));

  const validSubjectIds = new Set(subjects.map((s) => s.id));

  // Index grants belonging to this student in this academicYear + class + section
  // Deduplicated by (subjectId, assistanceId) and capped by assistance.marks pool
  const usedByAssistanceId: Record<string, number> = {};
  const grantsBySubjectId: Record<string, MinisterialSubjectGrantDetail[]> = {};
  const seenSubjectAssistance = new Set<string>();

  const studentGrants = Object.values(grants || {})
    .filter(
      (g) =>
        g.academicYearId === academicYearId &&
        g.classId === classId &&
        (g.sectionId || '') === studentSectionId &&
        g.studentId === student.id &&
        validSubjectIds.has(g.subjectId) &&
        activeAssistanceMap.has(g.assistanceId)
    )
    .sort((a, b) => (a.grantedAt || '').localeCompare(b.grantedAt || ''));

  studentGrants.forEach((grant) => {
    const dedupKey = `${grant.subjectId}__${grant.assistanceId}`;
    if (seenSubjectAssistance.has(dedupKey)) return;
    seenSubjectAssistance.add(dedupKey);

    const config = activeAssistanceMap.get(grant.assistanceId)!;
    const alreadyUsed = usedByAssistanceId[config.id] || 0;
    const poolRemaining = Math.max(0, config.marks - alreadyUsed);

    const gradeKey = `${academicYearId}_${classId}_${studentSectionId}_${grant.subjectId}_${student.id}`;
    const origScore = getOriginalYearlyScore(grades[gradeKey], roundingRule);

    if (origScore === null || origScore >= MINISTERIAL_PASS_SCORE) {
      // Original score is already passing or missing; do not count assistance
      return;
    }

    const deficit = MINISTERIAL_PASS_SCORE - origScore;
    const effectiveMarks = Math.max(0, Math.min(grant.marksApplied, poolRemaining, deficit));
    if (effectiveMarks <= 0) return;

    usedByAssistanceId[config.id] = alreadyUsed + effectiveMarks;

    if (!grantsBySubjectId[grant.subjectId]) {
      grantsBySubjectId[grant.subjectId] = [];
    }
    grantsBySubjectId[grant.subjectId].push({
      grantId: grant.id,
      assistanceId: config.id,
      assistanceName: config.name,
      marksApplied: effectiveMarks,
      applyToGradeEntry: !!config.applyToGradeEntry,
    });
  });

  let makeupCountOriginal = 0;
  let makeupCountAdjusted = 0;
  let totalAssistanceApplied = 0;

  const failingSubjectsOriginal: { subjectId: string; subjectName: string; originalScore: number }[] = [];
  const failingSubjectsAdjusted: { subjectId: string; subjectName: string; adjustedScore: number }[] = [];
  const assistedSubjects: {
    subjectId: string;
    subjectName: string;
    originalScore: number;
    appliedAssistanceMarks: number;
    adjustedScore: number;
  }[] = [];

  const subjectResults: MinisterialSubjectEligibility[] = subjects.map((sub) => {
    const gradeKey = `${academicYearId}_${classId}_${studentSectionId}_${sub.id}_${student.id}`;
    const originalScore = getOriginalYearlyScore(grades[gradeKey], roundingRule);
    const subjectGrants = grantsBySubjectId[sub.id] || [];

    let appliedAssistanceMarks = 0;
    let adjustedScore: number | null = originalScore;
    let isFailingOriginal = false;
    let isFailingAdjusted = false;

    if (originalScore !== null) {
      if (originalScore < MINISTERIAL_PASS_SCORE) {
        isFailingOriginal = true;
        makeupCountOriginal++;
        failingSubjectsOriginal.push({
          subjectId: sub.id,
          subjectName: sub.name,
          originalScore,
        });

        const rawApplied = subjectGrants.reduce((sum, g) => sum + g.marksApplied, 0);
        const deficit = MINISTERIAL_PASS_SCORE - originalScore;
        appliedAssistanceMarks = Math.min(rawApplied, deficit);
        adjustedScore = originalScore + appliedAssistanceMarks;

        if (appliedAssistanceMarks > 0) {
          totalAssistanceApplied += appliedAssistanceMarks;
          assistedSubjects.push({
            subjectId: sub.id,
            subjectName: sub.name,
            originalScore,
            appliedAssistanceMarks,
            adjustedScore,
          });
        }
      }

      if (adjustedScore !== null && adjustedScore < MINISTERIAL_PASS_SCORE) {
        isFailingAdjusted = true;
        makeupCountAdjusted++;
        failingSubjectsAdjusted.push({
          subjectId: sub.id,
          subjectName: sub.name,
          adjustedScore,
        });
      }
    }

    return {
      subject: sub,
      originalScore,
      appliedAssistanceMarks,
      adjustedScore,
      isFailingOriginal,
      isFailingAdjusted,
      appliedGrants: subjectGrants,
    };
  });

  const assistanceBalances: AssistancePoolBalance[] = activeAssistances.map((config) => {
    const usedMarks = usedByAssistanceId[config.id] || 0;
    return {
      config,
      totalMarks: config.marks,
      usedMarks,
      remainingMarks: Math.max(0, config.marks - usedMarks),
    };
  });

  const maxAllowed = settings.maxAllowedMakeupSubjects ?? 3;
  const isEligible = makeupCountAdjusted <= maxAllowed;

  let statusCategory: MinisterialEligibilityCategory = 'eligible_clean';
  let statusLabel: 'مؤهل' | 'مؤهل (إكمال ضمن السماح)' | 'غير مؤهل' = 'مؤهل';
  let eligibilityReason = '';

  if (!isEligible) {
    statusCategory = 'ineligible';
    statusLabel = 'غير مؤهل';
    eligibilityReason = `لديه ${makeupCountAdjusted} مواد إكمال بعد المساعدة، وهو يتجاوز الحد الأقصى المسموح به (${maxAllowed} مواد).`;
  } else if (makeupCountAdjusted > 0) {
    statusCategory = 'eligible_with_makeup';
    statusLabel = 'مؤهل (إكمال ضمن السماح)';
    eligibilityReason = `مؤهل للاشتراك بالامتحان الوزاري مع ${makeupCountAdjusted} مواد إكمال ضمن الحد المسموح (${maxAllowed} مواد).`;
  } else {
    statusCategory = 'eligible_clean';
    statusLabel = 'مؤهل';
    eligibilityReason =
      totalAssistanceApplied > 0
        ? `الطالب ناجح في جميع المواد بعد تطبيق ${totalAssistanceApplied} درجات مساعدة.`
        : 'الطالب ناجح في جميع المواد بدرجة السعي السنوي الأصلي (50 فأكثر).';
  }

  return {
    student,
    subjects: subjectResults,
    makeupCountOriginal,
    makeupCountAdjusted,
    failingSubjectsOriginal,
    failingSubjectsAdjusted,
    assistedSubjects,
    totalAssistanceApplied,
    assistanceBalances,
    isEligible,
    statusCategory,
    statusLabel,
    eligibilityReason,
  };
}

/**
 * Builds a lookup map `${studentId}_${subjectId} -> marks` for GradeEntry reflection.
 * Strictly includes ONLY final classes and active assistance configs with applyToGradeEntry === true,
 * and strictly uses explicit MinisterialAssistanceGrant records without exceeding remaining pools.
 */
export function buildGradeEntryAssistanceMap(params: {
  academicYearId: string;
  classId: string;
  sectionId?: string;
  isFinalClass: boolean;
  students: Student[];
  subjects: Subject[];
  grades: Record<string, GradeRecord>;
  settings: MinisterialEligibilitySettings;
  grants: Record<string, MinisterialAssistanceGrant>;
  roundingRule?: RoundingRule;
}): Record<string, number> {
  const {
    academicYearId,
    classId,
    sectionId,
    isFinalClass,
    students,
    subjects,
    grades,
    settings,
    grants,
    roundingRule = 'standard',
  } = params;

  if (!isFinalClass || !academicYearId || !classId) {
    return {};
  }

  const hasAnyGradeEntryAssistance = (settings.assistanceMarks || []).some(
    (m) => m.isActive && m.applyToGradeEntry
  );
  if (!hasAnyGradeEntryAssistance) {
    return {};
  }

  const resultMap: Record<string, number> = {};

  students.forEach((student) => {
    if (sectionId !== undefined && (student.sectionId || '') !== sectionId) {
      return;
    }

    const ev = evaluateStudentMinisterialEligibility({
      student,
      subjects,
      grades,
      settings,
      grants,
      academicYearId,
      classId,
      roundingRule,
    });

    ev.subjects.forEach((subEv) => {
      const gradeEntryMarks = subEv.appliedGrants
        .filter((g) => g.applyToGradeEntry)
        .reduce((sum, g) => sum + g.marksApplied, 0);

      if (gradeEntryMarks > 0 && subEv.originalScore !== null) {
        const deficit = Math.max(0, MINISTERIAL_PASS_SCORE - subEv.originalScore);
        const clamped = Math.min(gradeEntryMarks, deficit);
        if (clamped > 0) {
          resultMap[`${student.id}_${subEv.subject.id}`] = clamped;
        }
      }
    });
  });

  return resultMap;
}
