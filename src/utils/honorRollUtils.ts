import {
  AcademicYearDecisionSettings,
  DecisionGrantRecord,
  ExemptionSettings,
  GradeRecord,
  RoundingRule,
  SchoolClass,
  Section,
  Student,
  Subject,
  StudentComprehensiveEvaluation,
} from '../types';
import { evaluateStudentAcademicYearDecisions } from '../services/calculations';
import { compareStudentsAlphabetical } from './studentCardSequenceUtils';

export interface HonorRollStudentEntry {
  student: Student;
  sectionId: string;
  sectionName: string;
  totalScore: number;
  countedSubjects: number;
  average: number;
  rank: number;
  isTied: boolean;
  evaluation: StudentComprehensiveEvaluation;
}

export interface HonorRollComputationResult {
  entries: HonorRollStudentEntry[];
  topThree: HonorRollStudentEntry[];
  remaining: HonorRollStudentEntry[];
  totalClassStudents: number;
  qualifiedStudentsCount: number;
  cutoffAverage: number | null;
}

export interface ComputeHonorRollParams {
  academicYearId: string;
  defaultAcademicYearId?: string;
  schoolClass?: SchoolClass;
  classId: string;
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  decisionSettings: AcademicYearDecisionSettings;
  roundingRule: RoundingRule;
  decisionGrants?: Record<string, DecisionGrantRecord>;
  exemptionSettings?: ExemptionSettings;
  buildGradeKeyFn: (
    academicYearId: string,
    classId: string,
    sectionId: string,
    subjectId: string,
    studentId: string
  ) => string;
}

/**
 * Centralized, single-source-of-truth Honor Roll ranking across all sections of a class.
 * - Aggregates every student in the class across all sections.
 * - Uses official `evaluateStudentAcademicYearDecisions` and `effectiveFinalScore` rules.
 * - Excludes students with missing/incomplete grades, failed/make-up students, and general-exempt students without final exams.
 * - Ranks descending by final average, and includes all students tied at the 10th-place average.
 */
export function calculateHonorRollStudents(params: ComputeHonorRollParams): HonorRollComputationResult {
  const {
    academicYearId,
    defaultAcademicYearId,
    schoolClass,
    classId,
    sections,
    subjects,
    students,
    grades,
    decisionSettings,
    roundingRule,
    decisionGrants,
    exemptionSettings,
    buildGradeKeyFn,
  } = params;

  if (!classId || !academicYearId) {
    return {
      entries: [],
      topThree: [],
      remaining: [],
      totalClassStudents: 0,
      qualifiedStudentsCount: 0,
      cutoffAverage: null,
    };
  }

  const classSubjects = subjects
    .filter((sub) => sub.classId === classId)
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const sectionsById: Record<string, Section> = {};
  sections.forEach((sec) => {
    if (sec.classId === classId) {
      sectionsById[sec.id] = sec;
    }
  });

  const classStudents = students.filter(
    (s) =>
      s.classId === classId &&
      (s.academicYearId === academicYearId ||
        (!s.academicYearId && Boolean(defaultAcademicYearId && academicYearId === defaultAcademicYearId)))
  );

  if (classSubjects.length === 0 || classStudents.length === 0) {
    return {
      entries: [],
      topThree: [],
      remaining: [],
      totalClassStudents: classStudents.length,
      qualifiedStudentsCount: 0,
      cutoffAverage: null,
    };
  }

  const isFinalClass = schoolClass?.classType === 'final';
  const qualified: Array<Omit<HonorRollStudentEntry, 'rank' | 'isTied'>> = [];

  classStudents.forEach((student) => {
    const stuYearId = student.academicYearId || academicYearId;
    const stuSectionId = student.sectionId || '';
    const studentGradesBySubject: Record<string, GradeRecord | undefined> = {};

    classSubjects.forEach((sub) => {
      const key = buildGradeKeyFn(stuYearId, classId, stuSectionId, sub.id, student.id);
      studentGradesBySubject[sub.id] = grades[key];
    });

    const evaluation = evaluateStudentAcademicYearDecisions(
      student,
      classSubjects,
      studentGradesBySubject,
      decisionSettings,
      roundingRule,
      decisionGrants,
      exemptionSettings,
      isFinalClass
    );

    // General-exempt students did not sit for final exams; incomplete/failed/supplementary students do not qualify.
    if (evaluation.isGeneralExempt || evaluation.statusFinal !== 'ناجح') {
      return;
    }

    let totalScore = 0;
    let countedSubjects = 0;
    let hasIncomplete = false;

    for (const sub of classSubjects) {
      const subEval = evaluation.subjects[sub.id];
      const rec = studentGradesBySubject[sub.id];
      const isIndivExempt = Boolean(subEval?.isIndividualExempt || student.individualExemptions?.includes(sub.id));

      if (isIndivExempt) {
        continue;
      }

      const finalScore = subEval ? subEval.effectiveFinalScore : (rec?.finalScore ?? null);
      if (finalScore === null || finalScore === undefined || Number.isNaN(Number(finalScore))) {
        hasIncomplete = true;
        break;
      }

      totalScore += Number(finalScore);
      countedSubjects += 1;
    }

    if (hasIncomplete || countedSubjects === 0) {
      return;
    }

    const average = Math.round((totalScore / countedSubjects) * 10) / 10;
    const sectionName = sectionsById[stuSectionId]?.name || '—';

    qualified.push({
      student,
      sectionId: stuSectionId,
      sectionName,
      totalScore,
      countedSubjects,
      average,
      evaluation,
    });
  });

  qualified.sort((a, b) => {
    if (b.average !== a.average) return b.average - a.average;
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (a.sectionName !== b.sectionName) {
      return a.sectionName.localeCompare(b.sectionName, 'ar');
    }
    return compareStudentsAlphabetical(a.student, b.student);
  });

  if (qualified.length === 0) {
    return {
      entries: [],
      topThree: [],
      remaining: [],
      totalClassStudents: classStudents.length,
      qualifiedStudentsCount: 0,
      cutoffAverage: null,
    };
  }

  const averageCounts = new Map<number, number>();
  qualified.forEach((item) => {
    averageCounts.set(item.average, (averageCounts.get(item.average) || 0) + 1);
  });

  const rankedAll: HonorRollStudentEntry[] = [];
  qualified.forEach((item, index) => {
    const rank =
      index === 0
        ? 1
        : item.average === qualified[index - 1].average
        ? rankedAll[index - 1].rank
        : index + 1;
    rankedAll.push({
      ...item,
      rank,
      isTied: (averageCounts.get(item.average) || 0) > 1,
    });
  });

  const cutoffAverage =
    rankedAll.length <= 10 ? rankedAll[rankedAll.length - 1].average : rankedAll[9].average;

  const selected =
    rankedAll.length <= 10
      ? rankedAll
      : rankedAll.filter((entry) => entry.average >= cutoffAverage);

  return {
    entries: selected,
    topThree: selected.slice(0, 3),
    remaining: selected.slice(3),
    totalClassStudents: classStudents.length,
    qualifiedStudentsCount: rankedAll.length,
    cutoffAverage,
  };
}
