import {
  AcademicYearDecisionSettings,
  AppSettings,
  DecisionGrantRecord,
  ExemptionSettings,
  GradeRecord,
  SchoolClass,
  Student,
  StudentComprehensiveEvaluation,
  Subject,
} from '../types';
import {
  calculateFinalScore,
  calculateTermYearlyScore,
  evaluateStudentAcademicYearDecisions,
} from '../services/calculations';

export type TeacherRecordEditableField =
  | 'term1Score'
  | 'midtermScore'
  | 'term2Score'
  | 'finalExamScore';

export const TEACHER_GRADE_RECORD_COLUMNS = [
  { key: 'index', label: 'ت' },
  { key: 'studentName', label: 'اسم الطالب' },
  { key: 'term1Score', label: 'معدل الفصل الأول' },
  { key: 'midtermScore', label: 'درجة نصف السنة' },
  { key: 'term2Score', label: 'معدل الفصل الثاني' },
  { key: 'termYearlyScore', label: 'السعي السنوي' },
  { key: 'finalExamScore', label: 'درجة الامتحان النهائي' },
  { key: 'finalScore', label: 'الدرجة النهائية' },
] as const;

export interface TeacherGradeRecordRowData {
  student: Student;
  index: number;
  gradeRecord?: GradeRecord;
  term1Score: number | null;
  midtermScore: number | null;
  term2Score: number | null;
  termYearlyScore: number | null;
  finalExamScore: number | null;
  finalScore: number | null;
  rawFinalScore: number | null;
  isGeneralExempt: boolean;
  isIndividualExempt: boolean;
  isDecisionGranted: boolean;
}

export function buildTeacherGradeRecordEvaluationMap(params: {
  students: Student[];
  academicYearId: string;
  classId: string;
  sectionId: string;
  classSubjects: Subject[];
  grades: Record<string, GradeRecord>;
  decisionSettings: AcademicYearDecisionSettings | null;
  roundingRule: AppSettings['roundingRule'];
  decisionGrants: Record<string, DecisionGrantRecord>;
  exemptionSettings?: ExemptionSettings;
  isFinalClass: boolean;
  buildGradeKeyFn: (
    academicYearId: string,
    classId: string,
    sectionId: string,
    subjectId: string,
    studentId: string
  ) => string;
}): Record<string, StudentComprehensiveEvaluation> {
  const {
    students,
    academicYearId,
    classId,
    sectionId,
    classSubjects,
    grades,
    decisionSettings,
    roundingRule,
    decisionGrants,
    exemptionSettings,
    isFinalClass,
    buildGradeKeyFn,
  } = params;

  if (!academicYearId || !classId || !decisionSettings || classSubjects.length === 0) {
    return {};
  }

  const map: Record<string, StudentComprehensiveEvaluation> = {};
  students.forEach((student) => {
    const studentGradesBySubject: Record<string, GradeRecord | undefined> = {};
    classSubjects.forEach((sub) => {
      const key = buildGradeKeyFn(academicYearId, classId, sectionId, sub.id, student.id);
      studentGradesBySubject[sub.id] = grades[key];
    });
    map[student.id] = evaluateStudentAcademicYearDecisions(
      student,
      classSubjects,
      studentGradesBySubject,
      decisionSettings,
      roundingRule,
      decisionGrants,
      exemptionSettings,
      isFinalClass
    );
  });
  return map;
}

export function buildTeacherGradeRecordRow(params: {
  student: Student;
  index: number;
  subjectId: string;
  gradeRecord?: GradeRecord;
  evaluation?: StudentComprehensiveEvaluation;
  roundingRule: AppSettings['roundingRule'];
  isFinalClass: boolean;
  decisionGrant?: DecisionGrantRecord;
  schoolClass?: SchoolClass;
}): TeacherGradeRecordRowData {
  const {
    student,
    index,
    subjectId,
    gradeRecord,
    evaluation,
    roundingRule,
    isFinalClass,
    decisionGrant,
    schoolClass,
  } = params;

  const resolvedFinalClass = schoolClass ? schoolClass.classType === 'final' : isFinalClass;
  const subEval = evaluation?.subjects[subjectId];
  const isGeneralExempt = Boolean(evaluation?.isGeneralExempt || subEval?.isGeneralExempt);
  const isIndividualExempt = Boolean(subEval?.isIndividualExempt);

  const term1Score = gradeRecord?.term1Score ?? null;
  const midtermScore = gradeRecord?.midtermScore ?? null;
  const term2Score = gradeRecord?.term2Score ?? null;
  const termYearlyScore =
    gradeRecord?.termYearlyScore ??
    calculateTermYearlyScore(term1Score, midtermScore, term2Score, roundingRule);
  const finalExamScore = gradeRecord?.finalExamScore ?? null;

  const rawFinalScore =
    isGeneralExempt || isIndividualExempt
      ? null
      : (subEval?.rawFinalScore ??
        gradeRecord?.finalScore ??
        calculateFinalScore(termYearlyScore, finalExamScore, roundingRule, resolvedFinalClass));

  const computedEffectiveFinal =
    isGeneralExempt || isIndividualExempt
      ? null
      : decisionGrant
      ? decisionGrant.finalScoreAfterDecision
      : (subEval?.effectiveFinalScore ?? rawFinalScore);

  const isDecisionGranted = Boolean(
    !isGeneralExempt &&
      !isIndividualExempt &&
      rawFinalScore !== null &&
      computedEffectiveFinal !== null &&
      ((subEval?.primaryAssistanceApplied && subEval.primaryAssistanceApplied > 0) || decisionGrant) &&
      computedEffectiveFinal !== rawFinalScore
  );

  return {
    student,
    index,
    gradeRecord,
    term1Score,
    midtermScore,
    term2Score,
    termYearlyScore,
    finalExamScore,
    finalScore: computedEffectiveFinal,
    rawFinalScore,
    isGeneralExempt,
    isIndividualExempt,
    isDecisionGranted,
  };
}
