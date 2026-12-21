import {
  AcademicYearDecisionSettings,
  DecisionGrantRecord,
  ExemptionSettings,
  GradeRecord,
  MinisterialAssistanceGrant,
  MinisterialEligibilitySettings,
  RoundingRule,
  SchoolClass,
  Student,
  Subject,
  SystemActivityLog,
  TermComparisonResult,
} from '../types';
import { filterClassesByAcademicYear, filterStudentsByAcademicYear } from '../utils/academicYearUtils';
import { evaluateStudentMinisterialEligibility } from './ministerialEligibility';
import {
  DEFAULT_COMPARISON_PERIODS,
  computeTermComparison,
  roundOneDecimal,
} from './passRateAnalytics';

export interface DashboardMinisterialSummary {
  finalClassesCount: number;
  totalFinalStudents: number;
  eligibleCount: number;
  ineligibleCount: number;
  needsCompletionCount: number;
}

export function computeDashboardMinisterialSummary(params: {
  academicYearId: string;
  classes: SchoolClass[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  roundingRule: RoundingRule;
  ministerialEligibilitySettings?: Record<string, MinisterialEligibilitySettings>;
  ministerialAssistanceGrants?: Record<string, MinisterialAssistanceGrant>;
}): DashboardMinisterialSummary {
  const {
    academicYearId,
    classes,
    subjects,
    students,
    grades,
    roundingRule,
    ministerialEligibilitySettings = {},
    ministerialAssistanceGrants = {},
  } = params;

  if (!academicYearId) {
    return {
      finalClassesCount: 0,
      totalFinalStudents: 0,
      eligibleCount: 0,
      ineligibleCount: 0,
      needsCompletionCount: 0,
    };
  }

  const finalClasses = filterClassesByAcademicYear(classes, academicYearId, academicYearId).filter(
    (c) => c.classType === 'final'
  );
  // Build year-scoped lookup maps once instead of filtering the full collections per class.
  const subjectsByClass = new Map<string, Subject[]>();
  subjects.forEach((subject) => {
    const bucket = subjectsByClass.get(subject.classId);
    if (bucket) bucket.push(subject);
    else subjectsByClass.set(subject.classId, [subject]);
  });
  subjectsByClass.forEach((items) => items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));

  const studentsByClass = new Map<string, Student[]>();
  students.forEach((student) => {
    if (student.academicYearId !== academicYearId) return;
    const bucket = studentsByClass.get(student.classId);
    if (bucket) bucket.push(student);
    else studentsByClass.set(student.classId, [student]);
  });

  let totalFinalStudents = 0;
  let eligibleCount = 0;
  let ineligibleCount = 0;
  let needsCompletionCount = 0;

  finalClasses.forEach((finalClass) => {
    const classSubjects = subjectsByClass.get(finalClass.id) || [];
    const classStudents = studentsByClass.get(finalClass.id) || [];

    const key = `${academicYearId}_${finalClass.id}`;
    const classSettings: MinisterialEligibilitySettings = ministerialEligibilitySettings[key] || {
      academicYearId,
      classId: finalClass.id,
      maxAllowedMakeupSubjects: 3,
      assistanceMarks: [],
    };

    classStudents.forEach((student) => {
      totalFinalStudents++;
      const evaluation = evaluateStudentMinisterialEligibility({
        student,
        subjects: classSubjects,
        grades,
        settings: classSettings,
        grants: ministerialAssistanceGrants,
        academicYearId,
        classId: finalClass.id,
        roundingRule,
      });

      const hasIncompleteData =
        classSubjects.length === 0 ||
        evaluation.subjects.some((subEv) => subEv.originalScore === null);

      if (hasIncompleteData) {
        needsCompletionCount++;
      } else if (evaluation.isEligible) {
        eligibleCount++;
      } else {
        ineligibleCount++;
      }
    });
  });

  return {
    finalClassesCount: finalClasses.length,
    totalFinalStudents,
    eligibleCount,
    ineligibleCount,
    needsCompletionCount,
  };
}

export interface SubjectRateHighlight {
  subjectId: string;
  subjectName: string;
  passRate: number;
  completedCount: number;
}

export interface ClassRateHighlight {
  classId: string;
  className: string;
  passRate: number;
  completedCount: number;
}

export interface DashboardPerformanceSummary {
  highestSubject: SubjectRateHighlight | null;
  lowestSubject: SubjectRateHighlight | null;
  topClass: ClassRateHighlight | null;
  topImprovedSubject: { name: string; points: number } | null;
  topDeclinedSubject: { name: string; points: number } | null;
  termComparison: TermComparisonResult;
}

export function computeDashboardPerformanceSummary(params: {
  academicYearId: string;
  selectedClassId: string;
  selectedSectionId: string;
  classes: SchoolClass[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  roundingRule: RoundingRule;
  decisionSettings: AcademicYearDecisionSettings;
  decisionGrants?: Record<string, DecisionGrantRecord>;
  exemptionSettings?: ExemptionSettings;
  ministerialEligibilitySettings?: Record<string, MinisterialEligibilitySettings>;
  ministerialAssistanceGrants?: Record<string, MinisterialAssistanceGrant>;
}): DashboardPerformanceSummary {
  const {
    academicYearId,
    selectedClassId,
    selectedSectionId,
    classes,
    subjects,
    students,
    grades,
    roundingRule,
    decisionSettings,
    decisionGrants = {},
    exemptionSettings,
    ministerialEligibilitySettings = {},
    ministerialAssistanceGrants = {},
  } = params;

  const yearClasses = filterClassesByAcademicYear(classes, academicYearId, academicYearId);
  const yearStudents = filterStudentsByAcademicYear(students, academicYearId);
  // Index the already year-scoped data once; each class summary then reads its own bucket.
  const studentsByClass = new Map<string, Student[]>();
  yearStudents.forEach((student) => {
    const bucket = studentsByClass.get(student.classId);
    if (bucket) bucket.push(student);
    else studentsByClass.set(student.classId, [student]);
  });
  const subjectsByClass = new Map<string, Subject[]>();
  subjects.forEach((subject) => {
    const bucket = subjectsByClass.get(subject.classId);
    if (bucket) bucket.push(subject);
    else subjectsByClass.set(subject.classId, [subject]);
  });
  subjectsByClass.forEach((items) => items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));

  const selectedClass = yearClasses.find((c) => c.id === selectedClassId);
  const classSubjects = subjectsByClass.get(selectedClassId) || [];

  const scopedStudents = yearStudents.filter((stu) => {
    if (stu.classId !== selectedClassId) return false;
    if (selectedSectionId !== 'all' && (stu.sectionId || '') !== selectedSectionId) {
      return false;
    }
    return true;
  });

  const termComparison = computeTermComparison(
    {
      academicYearId,
      schoolClass: selectedClass,
      students: scopedStudents,
      subjects: classSubjects,
      grades,
      roundingRule,
      decisionSettings,
      decisionGrants,
      exemptionSettings,
      ministerialSettings: ministerialEligibilitySettings[`${academicYearId}_${selectedClassId}`],
      ministerialGrants: ministerialAssistanceGrants,
    },
    DEFAULT_COMPARISON_PERIODS
  );

  // Aggregate subject pass rate across the 3 compared terms (totalPassed / totalCompleted * 100)
  const subjectAggregates: SubjectRateHighlight[] = [];
  termComparison.rows.forEach((row) => {
    let passed = 0;
    let completed = 0;
    DEFAULT_COMPARISON_PERIODS.forEach((period) => {
      const cell = row.cells[period];
      if (cell) {
        passed += cell.passedCount;
        completed += cell.completedCount;
      }
    });
    if (completed > 0) {
      subjectAggregates.push({
        subjectId: row.subject.id,
        subjectName: row.subject.name,
        passRate: roundOneDecimal((passed / completed) * 100),
        completedCount: completed,
      });
    }
  });

  let highestSubject: SubjectRateHighlight | null = null;
  let lowestSubject: SubjectRateHighlight | null = null;

  if (subjectAggregates.length > 0) {
    highestSubject = subjectAggregates.reduce((best, curr) => {
      if (curr.passRate > best.passRate) return curr;
      if (curr.passRate === best.passRate && curr.completedCount > best.completedCount) return curr;
      return best;
    }, subjectAggregates[0]);

    lowestSubject = subjectAggregates.reduce((worst, curr) => {
      if (curr.passRate < worst.passRate) return curr;
      if (curr.passRate === worst.passRate && curr.completedCount > worst.completedCount) return curr;
      return worst;
    }, subjectAggregates[0]);
  }

  // Top performing class across all classes in the selected academic year
  let topClass: ClassRateHighlight | null = null;
  yearClasses.forEach((cls) => {
    const clsSubjects = subjectsByClass.get(cls.id) || [];
    const clsStudents = studentsByClass.get(cls.id) || [];
    if (clsSubjects.length === 0 || clsStudents.length === 0) return;

    const clsComparison = computeTermComparison(
      {
        academicYearId,
        schoolClass: cls,
        students: clsStudents,
        subjects: clsSubjects,
        grades,
        roundingRule,
        decisionSettings,
        decisionGrants,
        exemptionSettings,
        ministerialSettings: ministerialEligibilitySettings[`${academicYearId}_${cls.id}`],
        ministerialGrants: ministerialAssistanceGrants,
      },
      DEFAULT_COMPARISON_PERIODS
    );

    let clsPassed = 0;
    let clsCompleted = 0;
    clsComparison.rows.forEach((row) => {
      DEFAULT_COMPARISON_PERIODS.forEach((period) => {
        const cell = row.cells[period];
        if (cell) {
          clsPassed += cell.passedCount;
          clsCompleted += cell.completedCount;
        }
      });
    });

    if (clsCompleted > 0) {
      const rate = roundOneDecimal((clsPassed / clsCompleted) * 100);
      if (
        !topClass ||
        rate > topClass.passRate ||
        (rate === topClass.passRate && clsCompleted > topClass.completedCount)
      ) {
        topClass = {
          classId: cls.id,
          className: cls.name,
          passRate: rate,
          completedCount: clsCompleted,
        };
      }
    }
  });

  return {
    highestSubject,
    lowestSubject,
    topClass,
    topImprovedSubject: termComparison.summary.topImprovedSubject,
    topDeclinedSubject: termComparison.summary.topDeclinedSubject,
    termComparison,
  };
}

const IMPORTANT_MUTATION_ACTIONS = new Set(['create', 'update', 'delete']);

export function getLatestImportantActivityLogs(
  logs: SystemActivityLog[],
  limit = 3
): SystemActivityLog[] {
  return [...(logs || [])]
    .filter((log) => IMPORTANT_MUTATION_ACTIONS.has(log.actionType))
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, limit);
}
