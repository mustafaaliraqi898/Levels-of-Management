import * as XLSX from 'xlsx';
import {
  AcademicYearDecisionSettings,
  DecisionGrantRecord,
  ExemptionSettings,
  GradeRecord,
  MinisterialAssistanceGrant,
  MinisterialEligibilitySettings,
  PassRateSortOption,
  PassRatesReportResult,
  PeriodTrendStatus,
  ResultGradeType,
  RoundingRule,
  SchoolClass,
  Student,
  StudentComprehensiveEvaluation,
  Subject,
  SubjectPassRateRow,
  SubjectPassRateTier,
  TermComparisonPeriodCell,
  TermComparisonResult,
  TermComparisonRow,
  TermTransitionDelta,
} from '../types';
import {
  calculateTermYearlyScore,
  evaluateStudentAcademicYearDecisions,
} from './calculations';
import { buildGradeEntryAssistanceMap } from './ministerialEligibility';
import { formatNumeralString, getActiveNumeralStyle } from '../utils/numberFormat';

export const PASS_SCORE_THRESHOLD = 50;

export interface GradePeriodMeta {
  key: ResultGradeType;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  darkColor: string;
  order: number;
}

export const GRADE_PERIOD_META: Record<ResultGradeType, GradePeriodMeta> = {
  term1Score: {
    key: 'term1Score',
    label: 'الفصل الأول',
    shortLabel: 'الفصل الأول',
    description: 'نتائج درجات الفصل الدراسي الأول',
    color: '#3B82F6',
    darkColor: '#60A5FA',
    order: 1,
  },
  midtermScore: {
    key: 'midtermScore',
    label: 'نصف السنة',
    shortLabel: 'نصف السنة',
    description: 'نتائج امتحانات نصف السنة الدراسية',
    color: '#F59E0B',
    darkColor: '#FBBF24',
    order: 2,
  },
  term2Score: {
    key: 'term2Score',
    label: 'الفصل الثاني',
    shortLabel: 'الفصل الثاني',
    description: 'نتائج درجات الفصل الدراسي الثاني',
    color: '#10B981',
    darkColor: '#34D399',
    order: 3,
  },
  termYearlyScore: {
    key: 'termYearlyScore',
    label: 'السعي السنوي',
    shortLabel: 'السعي السنوي',
    description: 'درجة السعي السنوي المعتمدة مع مراعاة المساعدة للصف المنتهي',
    color: '#8B5CF6',
    darkColor: '#A78BFA',
    order: 4,
  },
  finalExamScore: {
    key: 'finalExamScore',
    label: 'الامتحان النهائي',
    shortLabel: 'النهائي',
    description: 'درجة الامتحان النهائي (أو الوزاري للصف المنتهي) دون خلطها بالسعي',
    color: '#EC4899',
    darkColor: '#F472B6',
    order: 5,
  },
  finalScore: {
    key: 'finalScore',
    label: 'الدرجة النهائية (الدور الأول)',
    shortLabel: 'النهائية (د1)',
    description: 'النتيجة النهائية المعتمدة في الدور الأول شاملة القرارات والإعفاءات',
    color: '#0D9488',
    darkColor: '#2DD4BF',
    order: 6,
  },
  secondRoundFinalScore: {
    key: 'secondRoundFinalScore',
    label: 'الدرجة النهائية (بعد الدور الثاني)',
    shortLabel: 'بعد الدور الثاني',
    description: 'النتيجة النهائية المعتمدة بعد امتحانات الدور الثاني والقرارات',
    color: '#6366F1',
    darkColor: '#818CF8',
    order: 7,
  },
};

export const ORDERED_GRADE_PERIODS: GradePeriodMeta[] = Object.values(GRADE_PERIOD_META).sort(
  (a, b) => a.order - b.order
);

export const DEFAULT_COMPARISON_PERIODS: ResultGradeType[] = [
  'term1Score',
  'midtermScore',
  'term2Score',
];

export interface AnalyticsCalculationContext {
  academicYearId: string;
  schoolClass?: SchoolClass;
  students: Student[];
  subjects: Subject[];
  grades: Record<string, GradeRecord>;
  roundingRule: RoundingRule;
  decisionSettings: AcademicYearDecisionSettings;
  decisionGrants?: Record<string, DecisionGrantRecord>;
  exemptionSettings?: ExemptionSettings;
  ministerialSettings?: MinisterialEligibilitySettings;
  ministerialGrants?: Record<string, MinisterialAssistanceGrant>;
}

export interface PeriodOutcome {
  completed: boolean;
  passed: boolean;
  score: number | null;
}

export function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

export function formatPassRatePercent(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) {
    return 'لا توجد بيانات مكتملة';
  }
  const rounded = roundOneDecimal(rate);
  const raw = Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
  return formatNumeralString(raw, getActiveNumeralStyle());
}

export function formatPointsValue(points: number): string {
  const abs = Math.abs(roundOneDecimal(points));
  const raw = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
  return formatNumeralString(raw, getActiveNumeralStyle());
}

export function buildAnalyticsGradeKey(
  academicYearId: string,
  classId: string,
  sectionId: string,
  subjectId: string,
  studentId: string
): string {
  return `${academicYearId}_${classId}_${sectionId || ''}_${subjectId}_${studentId}`;
}

export function classifyPassRateTier(passRate: number | null): SubjectPassRateTier {
  if (passRate === null || !Number.isFinite(passRate)) return 'no_data';
  if (passRate >= 75) return 'high';
  if (passRate >= 50) return 'medium';
  return 'low';
}

export const PASS_RATE_TIER_LABELS: Record<SubjectPassRateTier, string> = {
  high: 'مرتفعة',
  medium: 'متوسطة',
  low: 'منخفضة — تحتاج متابعة',
  no_data: 'لا توجد بيانات مكتملة',
};

interface PrecomputedStudentEvalBundle {
  evaluationsByStudentId: Record<string, StudentComprehensiveEvaluation>;
  gradeEntryAssistanceMap: Record<string, number>;
  isFinalClass: boolean;
}

function precomputeEvaluations(ctx: AnalyticsCalculationContext): PrecomputedStudentEvalBundle {
  const isFinalClass = ctx.schoolClass?.classType === 'final';
  const evaluationsByStudentId: Record<string, StudentComprehensiveEvaluation> = {};

  ctx.students.forEach((student) => {
    const studentGradesBySubject: Record<string, GradeRecord | undefined> = {};
    ctx.subjects.forEach((sub) => {
      const k = buildAnalyticsGradeKey(
        ctx.academicYearId,
        student.classId,
        student.sectionId || '',
        sub.id,
        student.id
      );
      studentGradesBySubject[sub.id] = ctx.grades[k];
    });

    evaluationsByStudentId[student.id] = evaluateStudentAcademicYearDecisions(
      student,
      ctx.subjects,
      studentGradesBySubject,
      ctx.decisionSettings,
      ctx.roundingRule,
      ctx.decisionGrants ?? {},
      ctx.exemptionSettings,
      isFinalClass
    );
  });

  let gradeEntryAssistanceMap: Record<string, number> = {};
  if (isFinalClass && ctx.schoolClass && ctx.ministerialSettings && ctx.ministerialGrants) {
    gradeEntryAssistanceMap = buildGradeEntryAssistanceMap({
      academicYearId: ctx.academicYearId,
      classId: ctx.schoolClass.id,
      isFinalClass: true,
      students: ctx.students,
      subjects: ctx.subjects,
      grades: ctx.grades,
      settings: ctx.ministerialSettings,
      grants: ctx.ministerialGrants,
      roundingRule: ctx.roundingRule,
    });
  }

  return {
    evaluationsByStudentId,
    gradeEntryAssistanceMap,
    isFinalClass,
  };
}

/**
 * Resolves whether a student has a completed score for the given subject & period,
 * what their official score is, and whether they passed (>= 50).
 * Empty / null / NaN scores are NEVER treated as 0 and mark completed = false.
 */
export function resolveStudentPeriodOutcome(
  student: Student,
  subject: Subject,
  period: ResultGradeType,
  ctx: AnalyticsCalculationContext,
  bundle: PrecomputedStudentEvalBundle
): PeriodOutcome {
  const key = buildAnalyticsGradeKey(
    ctx.academicYearId,
    student.classId,
    student.sectionId || '',
    subject.id,
    student.id
  );
  const record = ctx.grades[key];
  const evaluation = bundle.evaluationsByStudentId[student.id];
  const subEval = evaluation?.subjects?.[subject.id];

  const isValidNum = (val: number | null | undefined): val is number =>
    val !== null && val !== undefined && typeof val === 'number' && Number.isFinite(val);

  switch (period) {
    case 'term1Score': {
      const score = record?.term1Score ?? null;
      if (!isValidNum(score)) return { completed: false, passed: false, score: null };
      return { completed: true, passed: score >= PASS_SCORE_THRESHOLD, score };
    }

    case 'midtermScore': {
      const score = record?.midtermScore ?? null;
      if (!isValidNum(score)) return { completed: false, passed: false, score: null };
      return { completed: true, passed: score >= PASS_SCORE_THRESHOLD, score };
    }

    case 'term2Score': {
      const score = record?.term2Score ?? null;
      if (!isValidNum(score)) return { completed: false, passed: false, score: null };
      return { completed: true, passed: score >= PASS_SCORE_THRESHOLD, score };
    }

    case 'termYearlyScore': {
      let baseYearly = record?.termYearlyScore ?? null;
      if (!isValidNum(baseYearly) && record) {
        baseYearly = calculateTermYearlyScore(
          record.term1Score ?? null,
          record.midtermScore ?? null,
          record.term2Score ?? null,
          ctx.roundingRule
        );
      }
      if (!isValidNum(baseYearly)) return { completed: false, passed: false, score: null };

      const extraAssistance = bundle.isFinalClass
        ? bundle.gradeEntryAssistanceMap[`${student.id}_${subject.id}`] ?? 0
        : 0;
      const effectiveYearly =
        extraAssistance > 0
          ? Math.min(subject.maxScore || 100, baseYearly + extraAssistance)
          : baseYearly;

      return {
        completed: true,
        passed: effectiveYearly >= PASS_SCORE_THRESHOLD,
        score: effectiveYearly,
      };
    }

    case 'finalExamScore': {
      const score = record?.finalExamScore ?? null;
      if (!isValidNum(score)) return { completed: false, passed: false, score: null };
      return { completed: true, passed: score >= PASS_SCORE_THRESHOLD, score };
    }

    case 'finalScore': {
      if (subEval?.isExempt) {
        return { completed: true, passed: true, score: null };
      }
      const effective = subEval ? subEval.effectiveFinalScore : record?.finalScore ?? null;
      if (!isValidNum(effective)) return { completed: false, passed: false, score: null };
      return {
        completed: true,
        passed: effective >= PASS_SCORE_THRESHOLD,
        score: effective,
      };
    }

    case 'secondRoundFinalScore': {
      if (subEval?.isExempt) {
        return { completed: true, passed: true, score: null };
      }
      if (subEval?.isMakeUpEligible) {
        if (!isValidNum(subEval.secondRoundScore)) {
          return { completed: false, passed: false, score: null };
        }
        const effective2nd =
          subEval.finalScoreAfterSecondRoundAssistance ??
          subEval.secondRoundFinalScore ??
          record?.secondRoundFinalScore ??
          null;
        if (!isValidNum(effective2nd)) {
          return { completed: false, passed: false, score: null };
        }
        return {
          completed: true,
          passed: effective2nd >= PASS_SCORE_THRESHOLD,
          score: effective2nd,
        };
      }
      const effective1st = subEval
        ? subEval.effectiveFinalScore
        : record?.secondRoundFinalScore ?? record?.finalScore ?? null;
      if (!isValidNum(effective1st)) return { completed: false, passed: false, score: null };
      return {
        completed: true,
        passed: effective1st >= PASS_SCORE_THRESHOLD,
        score: effective1st,
      };
    }

    default:
      return { completed: false, passed: false, score: null };
  }
}

function computePassRatesWithBundle(
  ctx: AnalyticsCalculationContext,
  period: ResultGradeType,
  bundle: PrecomputedStudentEvalBundle
): PassRatesReportResult {
  const sortedSubjects = [...ctx.subjects].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const totalStudents = ctx.students.length;

  let totalPassedGrades = 0;
  let totalFailedGrades = 0;
  let totalIncompleteGrades = 0;
  let lowPassSubjectsCount = 0;

  const rows: SubjectPassRateRow[] = sortedSubjects.map((subject) => {
    let completedCount = 0;
    let passedCount = 0;
    let failedCount = 0;
    let scoreSum = 0;
    let numericScoreCount = 0;

    ctx.students.forEach((student) => {
      const outcome = resolveStudentPeriodOutcome(student, subject, period, ctx, bundle);
      if (outcome.completed) {
        completedCount++;
        if (outcome.passed) passedCount++;
        else failedCount++;

        if (outcome.score !== null) {
          scoreSum += outcome.score;
          numericScoreCount++;
        }
      }
    });

    const incompleteCount = totalStudents - completedCount;
    const passRate = completedCount > 0 ? roundOneDecimal((passedCount / completedCount) * 100) : null;
    const failRate = passRate !== null ? roundOneDecimal(100 - passRate) : null;
    const averageScore =
      numericScoreCount > 0 ? roundOneDecimal(scoreSum / numericScoreCount) : null;
    const tier = classifyPassRateTier(passRate);

    if (tier === 'low') {
      lowPassSubjectsCount++;
    }

    totalPassedGrades += passedCount;
    totalFailedGrades += failedCount;
    totalIncompleteGrades += incompleteCount;

    return {
      subject,
      totalStudents,
      completedCount,
      passedCount,
      failedCount,
      incompleteCount,
      passRate,
      failRate,
      averageScore,
      tier,
    };
  });

  const totalCompletedGrades = totalPassedGrades + totalFailedGrades;
  const totalExpectedGrades = totalStudents * sortedSubjects.length;
  const overallPassRate =
    totalCompletedGrades > 0
      ? roundOneDecimal((totalPassedGrades / totalCompletedGrades) * 100)
      : null;
  const overallFailRate =
    overallPassRate !== null ? roundOneDecimal(100 - overallPassRate) : null;

  return {
    rows,
    summary: {
      totalStudents,
      totalExpectedGrades,
      totalCompletedGrades,
      totalPassedGrades,
      totalFailedGrades,
      totalIncompleteGrades,
      overallPassRate,
      overallFailRate,
      lowPassSubjectsCount,
    },
  };
}

/**
 * Computes subject-by-subject pass rates and weighted class/section aggregate summary
 * for a given grade period.
 */
export function computeSubjectPassRates(
  ctx: AnalyticsCalculationContext,
  period: ResultGradeType
): PassRatesReportResult {
  const bundle = precomputeEvaluations(ctx);
  return computePassRatesWithBundle(ctx, period, bundle);
}

export function sortSubjectPassRates(
  rows: SubjectPassRateRow[],
  sortBy: PassRateSortOption
): SubjectPassRateRow[] {
  if (sortBy === 'order') {
    return [...rows].sort((a, b) => (a.subject.order ?? 0) - (b.subject.order ?? 0));
  }
  return [...rows].sort((a, b) => {
    if (a.passRate === null && b.passRate === null) {
      return (a.subject.order ?? 0) - (b.subject.order ?? 0);
    }
    if (a.passRate === null) return 1;
    if (b.passRate === null) return -1;

    const diff =
      sortBy === 'highest_pass' ? b.passRate - a.passRate : a.passRate - b.passRate;
    if (diff !== 0) return diff;
    return (a.subject.order ?? 0) - (b.subject.order ?? 0);
  });
}

/**
 * Computes multi-period pass rate comparison per subject along with exact
 * percentage-point changes (تحسن / تراجع / استقرار).
 */
export function computeTermComparison(
  ctx: AnalyticsCalculationContext,
  selectedPeriods: ResultGradeType[] = DEFAULT_COMPARISON_PERIODS
): TermComparisonResult {
  // Always sort selected periods chronologically so deltas flow cleanly forward
  const uniqueCanonicalPeriods = Array.from(new Set(selectedPeriods)).sort(
    (a, b) => (GRADE_PERIOD_META[a]?.order ?? 99) - (GRADE_PERIOD_META[b]?.order ?? 99)
  );
  const periods =
    uniqueCanonicalPeriods.length > 0 ? uniqueCanonicalPeriods : [...DEFAULT_COMPARISON_PERIODS];

  const bundle = precomputeEvaluations(ctx);
  const perPeriodReports: Record<string, PassRatesReportResult> = {};
  periods.forEach((p) => {
    perPeriodReports[p] = computePassRatesWithBundle(ctx, p, bundle);
  });

  const sortedSubjects = [...ctx.subjects].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  let improvedCount = 0;
  let declinedCount = 0;
  let stableCount = 0;
  let insufficientCount = 0;
  let topImprovedSubject: { name: string; points: number } | null = null;
  let topDeclinedSubject: { name: string; points: number } | null = null;

  const rows: TermComparisonRow[] = sortedSubjects.map((subject) => {
    const cells = {} as Record<ResultGradeType, TermComparisonPeriodCell>;
    const completedPeriods: ResultGradeType[] = [];

    periods.forEach((p) => {
      const row = perPeriodReports[p].rows.find((r) => r.subject.id === subject.id);
      const cell: TermComparisonPeriodCell = row
        ? {
            period: p,
            passRate: row.passRate,
            failRate: row.failRate,
            completedCount: row.completedCount,
            passedCount: row.passedCount,
            failedCount: row.failedCount,
            incompleteCount: row.incompleteCount,
          }
        : {
            period: p,
            passRate: null,
            failRate: null,
            completedCount: 0,
            passedCount: 0,
            failedCount: 0,
            incompleteCount: ctx.students.length,
          };
      cells[p] = cell;
      if (cell.passRate !== null) {
        completedPeriods.push(p);
      }
    });

    const transitions: TermTransitionDelta[] = [];
    for (let i = 1; i < completedPeriods.length; i++) {
      const fromP = completedPeriods[i - 1];
      const toP = completedPeriods[i];
      const deltaPoints = roundOneDecimal(cells[toP].passRate! - cells[fromP].passRate!);
      transitions.push({ fromPeriod: fromP, toPeriod: toP, deltaPoints });
    }

    let firstAvailablePeriod: ResultGradeType | null = null;
    let lastAvailablePeriod: ResultGradeType | null = null;
    let changePoints: number | null = null;
    let trendStatus: PeriodTrendStatus = 'insufficient';
    let trendDescription = 'لا توجد بيانات كافية للمقارنة';

    if (completedPeriods.length >= 2) {
      firstAvailablePeriod = completedPeriods[0];
      lastAvailablePeriod = completedPeriods[completedPeriods.length - 1];
      changePoints = roundOneDecimal(
        cells[lastAvailablePeriod].passRate! - cells[firstAvailablePeriod].passRate!
      );

      if (changePoints > 0) {
        trendStatus = 'improved';
        trendDescription = `تحسن بمقدار ${formatPointsValue(changePoints)} نقطة مئوية`;
        improvedCount++;
        if (!topImprovedSubject || changePoints > topImprovedSubject.points) {
          topImprovedSubject = { name: subject.name, points: changePoints };
        }
      } else if (changePoints < 0) {
        trendStatus = 'declined';
        trendDescription = `تراجع بمقدار ${formatPointsValue(changePoints)} نقطة مئوية`;
        declinedCount++;
        if (!topDeclinedSubject || changePoints < topDeclinedSubject.points) {
          topDeclinedSubject = { name: subject.name, points: changePoints };
        }
      } else {
        trendStatus = 'stable';
        trendDescription = 'استقرار (0 نقطة مئوية)';
        stableCount++;
      }
    } else {
      insufficientCount++;
    }

    return {
      subject,
      totalStudents: ctx.students.length,
      cells,
      firstAvailablePeriod,
      lastAvailablePeriod,
      changePoints,
      trendStatus,
      trendDescription,
      transitions,
    };
  });

  return {
    selectedPeriods: periods,
    rows,
    summary: {
      totalSubjects: sortedSubjects.length,
      improvedCount,
      declinedCount,
      stableCount,
      insufficientCount,
      topImprovedSubject,
      topDeclinedSubject,
    },
  };
}

function sanitizeExcelValue(val: string | number | null | undefined): string | number {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'number') return Number.isFinite(val) ? val : '—';
  const str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export interface ReportExportMeta {
  schoolName: string;
  academicYearName: string;
  className: string;
  sectionName: string;
  periodLabel: string;
  reportDate: string;
}

export function buildPassRatesWorkbook(
  report: PassRatesReportResult,
  meta: ReportExportMeta
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const { summary, rows } = report;

  const sheetData: (string | number)[][] = [
    ['تقرير نسب النجاح لكل مادة حسب الصف والشعبة'],
    ['اسم المدرسة:', sanitizeExcelValue(meta.schoolName), 'تاريخ إعداد التقرير:', sanitizeExcelValue(meta.reportDate)],
    ['السنة الدراسية:', sanitizeExcelValue(meta.academicYearName), 'الصف الدراسي:', sanitizeExcelValue(meta.className)],
    ['الشعبة:', sanitizeExcelValue(meta.sectionName), 'الفترة الدراسية:', sanitizeExcelValue(meta.periodLabel)],
    [],
    ['الملخص الإحصائي العام'],
    [
      'إجمالي الطلبة',
      'إجمالي الدرجات المكتملة',
      'إجمالي الناجحين',
      'إجمالي الراسبين',
      'إجمالي غير المكتمل',
      'نسبة النجاح العامة',
    ],
    [
      summary.totalStudents,
      summary.totalCompletedGrades,
      summary.totalPassedGrades,
      summary.totalFailedGrades,
      summary.totalIncompleteGrades,
      formatPassRatePercent(summary.overallPassRate),
    ],
    [],
    [
      'ت',
      'المادة الدراسية',
      'إجمالي الطلبة',
      'الدرجات المكتملة',
      'عدد الناجحين',
      'عدد الراسبين',
      'غير مكتمل',
      'نسبة النجاح',
      'نسبة الرسوب',
      'التقييم / المتابعة',
    ],
    ...rows.map((r, idx) => [
      idx + 1,
      sanitizeExcelValue(r.subject.name),
      r.totalStudents,
      r.completedCount,
      r.passedCount,
      r.failedCount,
      r.incompleteCount,
      formatPassRatePercent(r.passRate),
      formatPassRatePercent(r.failRate),
      PASS_RATE_TIER_LABELS[r.tier],
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  ws['!views'] = [{ rightToLeft: true }];
  ws['!cols'] = [
    { wch: 8 },
    { wch: 24 },
    { wch: 15 },
    { wch: 18 },
    { wch: 15 },
    { wch: 15 },
    { wch: 15 },
    { wch: 22 },
    { wch: 22 },
    { wch: 24 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'نسب النجاح');
  return wb;
}

export function exportPassRatesToExcel(
  report: PassRatesReportResult,
  meta: ReportExportMeta
): void {
  const wb = buildPassRatesWorkbook(report, meta);
  const safeClass = meta.className.replace(/[\\/:*?"<>|]/g, '_');
  const safePeriod = meta.periodLabel.replace(/[\\/:*?"<>|]/g, '_');
  XLSX.writeFile(wb, `تقرير_نسب_النجاح_${safeClass}_${safePeriod}.xlsx`, { bookType: 'xlsx' });
}

export function buildTermComparisonWorkbook(
  comparison: TermComparisonResult,
  meta: ReportExportMeta
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const { selectedPeriods, rows, summary } = comparison;

  const tableHeaders = [
    'ت',
    'المادة الدراسية',
    ...selectedPeriods.map((p) => GRADE_PERIOD_META[p]?.label || p),
    'التغير بالنقاط المئوية',
    'حالة التغير',
  ];

  const sheetData: (string | number)[][] = [
    ['تقرير مقارنة نسب النجاح بين الفصول الدراسية'],
    ['اسم المدرسة:', sanitizeExcelValue(meta.schoolName), 'تاريخ إعداد التقرير:', sanitizeExcelValue(meta.reportDate)],
    ['السنة الدراسية:', sanitizeExcelValue(meta.academicYearName), 'الصف الدراسي:', sanitizeExcelValue(meta.className)],
    ['الشعبة:', sanitizeExcelValue(meta.sectionName), 'الفصول المقارنة:', sanitizeExcelValue(meta.periodLabel)],
    [],
    ['ملخص المقارنة'],
    ['إجمالي المواد', 'مواد شهدت تحسناً', 'مواد شهدت تراجعاً', 'مواد مستقرة', 'مواد دون بيانات كافية'],
    [
      summary.totalSubjects,
      summary.improvedCount,
      summary.declinedCount,
      summary.stableCount,
      summary.insufficientCount,
    ],
    [],
    tableHeaders,
    ...rows.map((r, idx) => [
      idx + 1,
      sanitizeExcelValue(r.subject.name),
      ...selectedPeriods.map((p) => formatPassRatePercent(r.cells[p]?.passRate ?? null)),
      r.changePoints === null
        ? '—'
        : r.changePoints > 0
        ? `+${formatPointsValue(r.changePoints)} نقطة`
        : r.changePoints < 0
        ? `-${formatPointsValue(r.changePoints)} نقطة`
        : '0 نقطة',
      r.trendDescription,
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  ws['!views'] = [{ rightToLeft: true }];
  ws['!cols'] = [
    { wch: 8 },
    { wch: 24 },
    ...selectedPeriods.map(() => ({ wch: 22 })),
    { wch: 20 },
    { wch: 28 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'مقارنة الفصول');
  return wb;
}

export function exportTermComparisonToExcel(
  comparison: TermComparisonResult,
  meta: ReportExportMeta
): void {
  const wb = buildTermComparisonWorkbook(comparison, meta);
  const safeClass = meta.className.replace(/[\\/:*?"<>|]/g, '_');
  XLSX.writeFile(wb, `تقرير_مقارنة_نسب_النجاح_${safeClass}.xlsx`, { bookType: 'xlsx' });
}
