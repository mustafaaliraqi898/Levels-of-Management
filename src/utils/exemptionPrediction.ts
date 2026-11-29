import {
  Student,
  Subject,
  GradeRecord,
  ExemptionSettings,
  RoundingRule,
} from '../types';
import {
  applyRounding,
  calculateTermYearlyScore,
  evaluateStudentExemption,
} from '../services/calculations';

export type ExemptionPredictionStatus =
  | 'achievable'
  | 'needs_high_scores'
  | 'impossible'
  | 'already_achieved'
  | 'incomplete_data'
  | 'system_disabled';

export interface SubjectPredictionDetail {
  subject: Subject;
  maxScore: number;
  term1Score: number | null;
  midtermScore: number | null;
  actualTerm2Score: number | null;
  actualYearlyScore: number | null;
  hasTerm1AndMidterm: boolean;
  minPossibleYearly: number | null;
  maxPossibleYearly: number | null;
  minTerm2ForFloor: number | null;
  canMeetSubjectFloor: boolean;
  recommendedTerm2Score: number | null;
  yearlyAtRecommended: number | null;
}

export interface StudentExemptionPrediction {
  student: Student;
  status: ExemptionPredictionStatus;
  statusLabel: string;
  reason: string;
  isGeneralExemptionEnabled: boolean;
  enableGeneralJabr: boolean;
  isConfigured: boolean;
  requiredMinAverage: number;
  requiredMinSubjectScore: number;
  totalSubjectsCount: number;
  readyTerm1MidtermCount: number;
  actualTerm2EnteredCount: number;
  currentTwoTermAverage: number | null;
  currentActualYearlyAverage: number | null;
  evaluatedActualAverage: number | null;
  maxAchievableAverage: number | null;
  evaluatedMaxAchievableAverage: number | null;
  expectedAverageAtRecommended: number | null;
  evaluatedExpectedAverage: number | null;
  requiredTerm2Total: number | null;
  requiredTerm2MaxTotal: number | null;
  requiredTerm2Average: number | null;
  pendingSubjectsCount: number;
  missingDataSubjects: string[];
  blockingSubjects: string[];
  subjectDetails: SubjectPredictionDetail[];
}

/**
 * تقييم المعدل العام وفق آلية نظام الإعفاء الأصلية:
 * عند تفعيل الجبر (enableGeneralJabr) يُطبّق نظام التقريب المعتمد للمدرسة،
 * وعند تعطيله يُعتمد المعدل الدقيق دون تقريب.
 */
export function evaluateGeneralAverageWithSettings(
  rawAverage: number,
  exemptionSettings: ExemptionSettings,
  roundingRule: RoundingRule
): number {
  if (exemptionSettings.enableGeneralJabr) {
    return applyRounding(rawAverage, roundingRule);
  }
  return rawAverage;
}

export function findMinTerm2ForYearlyTarget(
  term1: number,
  midterm: number,
  maxScore: number,
  targetYearly: number,
  roundingRule: RoundingRule
): number | null {
  if (targetYearly <= 0) {
    const atZero = calculateTermYearlyScore(term1, midterm, 0, roundingRule);
    return atZero !== null && atZero >= targetYearly ? 0 : null;
  }

  const maxInt = Math.max(0, Math.floor(maxScore));
  for (let t2 = 0; t2 <= maxInt; t2++) {
    const yearly = calculateTermYearlyScore(term1, midterm, t2, roundingRule);
    if (yearly !== null && yearly >= targetYearly) {
      return t2;
    }
  }
  const atMax = calculateTermYearlyScore(term1, midterm, maxScore, roundingRule);
  if (atMax !== null && atMax >= targetYearly) {
    return maxScore;
  }
  return null;
}

export function predictStudentGeneralExemption(
  student: Student,
  classSubjects: Subject[],
  studentGrades: Record<string, GradeRecord | undefined>,
  exemptionSettings: ExemptionSettings,
  roundingRule: RoundingRule
): StudentExemptionPrediction {
  const N = classSubjects.length;
  const requiredMinAverage = exemptionSettings.generalMinAverage;
  const requiredMinSubjectScore = exemptionSettings.generalMinSubjectScore;
  const enableGeneralJabr = !!exemptionSettings.enableGeneralJabr;
  const isConfigured = !!exemptionSettings.isConfigured;
  const isGeneralExemptionEnabled =
    exemptionSettings.isGeneralExemptionEnabled !== false &&
    (exemptionSettings.isGeneralExemptionEnabled as unknown) !== 0;

  let readyCount = 0;
  let term2EnteredCount = 0;
  let twoTermSum = 0;
  const missingDataSubjects: string[] = [];

  const details: SubjectPredictionDetail[] = classSubjects.map((sub) => {
    const rec = studentGrades[sub.id];
    const maxScore = sub.maxScore;
    const term1Score =
      rec?.term1Score !== undefined && rec?.term1Score !== null && !isNaN(rec.term1Score)
        ? rec.term1Score
        : null;
    const midtermScore =
      rec?.midtermScore !== undefined && rec?.midtermScore !== null && !isNaN(rec.midtermScore)
        ? rec.midtermScore
        : null;
    const actualTerm2Score =
      rec?.term2Score !== undefined && rec?.term2Score !== null && !isNaN(rec.term2Score)
        ? rec.term2Score
        : null;

    const hasTerm1AndMidterm = term1Score !== null && midtermScore !== null;
    if (hasTerm1AndMidterm) {
      readyCount++;
      twoTermSum += (term1Score + midtermScore) / 2;
    } else {
      missingDataSubjects.push(sub.name);
    }

    if (actualTerm2Score !== null) {
      term2EnteredCount++;
    }

    const actualYearlyScore =
      hasTerm1AndMidterm && actualTerm2Score !== null
        ? rec?.termYearlyScore ??
          calculateTermYearlyScore(term1Score, midtermScore, actualTerm2Score, roundingRule)
        : null;

    const minPossibleYearly = hasTerm1AndMidterm
      ? calculateTermYearlyScore(term1Score, midtermScore, 0, roundingRule)
      : null;

    const maxPossibleYearly = hasTerm1AndMidterm
      ? calculateTermYearlyScore(term1Score, midtermScore, maxScore, roundingRule)
      : null;

    const minTerm2ForFloor = hasTerm1AndMidterm
      ? findMinTerm2ForYearlyTarget(
          term1Score,
          midtermScore,
          maxScore,
          requiredMinSubjectScore,
          roundingRule
        )
      : null;

    const canMeetSubjectFloor =
      actualYearlyScore !== null
        ? actualYearlyScore >= requiredMinSubjectScore
        : minTerm2ForFloor !== null;

    return {
      subject: sub,
      maxScore,
      term1Score,
      midtermScore,
      actualTerm2Score,
      actualYearlyScore,
      hasTerm1AndMidterm,
      minPossibleYearly,
      maxPossibleYearly,
      minTerm2ForFloor,
      canMeetSubjectFloor,
      recommendedTerm2Score: actualTerm2Score,
      yearlyAtRecommended: actualYearlyScore,
    };
  });

  const currentTwoTermAverage =
    readyCount > 0 ? Math.round((twoTermSum / readyCount) * 100) / 100 : null;

  const allActualYearlyReady = N > 0 && details.every((d) => d.actualYearlyScore !== null);
  const currentActualYearlyAverage = allActualYearlyReady
    ? details.reduce((sum, d) => sum + (d.actualYearlyScore ?? 0), 0) / N
    : null;
  const evaluatedActualAverage =
    currentActualYearlyAverage !== null
      ? evaluateGeneralAverageWithSettings(
          currentActualYearlyAverage,
          exemptionSettings,
          roundingRule
        )
      : null;

  // Case 0: General Exemption is disabled in the official Exemption Settings for this year
  if (!isGeneralExemptionEnabled) {
    return {
      student,
      status: 'system_disabled',
      statusLabel: 'نظام الإعفاء العام معطّل',
      reason: 'نظام الإعفاء العام معطّل لهذا العام الدراسي في إعدادات الإعفاء العام والفردي.',
      isGeneralExemptionEnabled,
      enableGeneralJabr,
      isConfigured,
      requiredMinAverage,
      requiredMinSubjectScore,
      totalSubjectsCount: N,
      readyTerm1MidtermCount: readyCount,
      actualTerm2EnteredCount: term2EnteredCount,
      currentTwoTermAverage,
      currentActualYearlyAverage,
      evaluatedActualAverage,
      maxAchievableAverage: null,
      evaluatedMaxAchievableAverage: null,
      expectedAverageAtRecommended: null,
      evaluatedExpectedAverage: null,
      requiredTerm2Total: null,
      requiredTerm2MaxTotal: null,
      requiredTerm2Average: null,
      pendingSubjectsCount: N - term2EnteredCount,
      missingDataSubjects,
      blockingSubjects: [],
      subjectDetails: details,
    };
  }

  // Case 1: Missing class subjects or missing Term 1 / Midterm grades
  if (N === 0 || readyCount < N) {
    return {
      student,
      status: 'incomplete_data',
      statusLabel: 'لا يمكن إجراء التنبؤ بسبب نقص البيانات',
      reason:
        N === 0
          ? 'لا توجد مواد دراسية مسجلة لهذا الصف.'
          : `نقص في درجات الفصل الأول أو نصف السنة في: ${missingDataSubjects.join('، ')}`,
      isGeneralExemptionEnabled,
      enableGeneralJabr,
      isConfigured,
      requiredMinAverage,
      requiredMinSubjectScore,
      totalSubjectsCount: N,
      readyTerm1MidtermCount: readyCount,
      actualTerm2EnteredCount: term2EnteredCount,
      currentTwoTermAverage,
      currentActualYearlyAverage,
      evaluatedActualAverage,
      maxAchievableAverage: null,
      evaluatedMaxAchievableAverage: null,
      expectedAverageAtRecommended: null,
      evaluatedExpectedAverage: null,
      requiredTerm2Total: null,
      requiredTerm2MaxTotal: null,
      requiredTerm2Average: null,
      pendingSubjectsCount: N - term2EnteredCount,
      missingDataSubjects,
      blockingSubjects: [],
      subjectDetails: details,
    };
  }

  // All subjects have Term 1 & Midterm
  const fixedDetails = details.filter((d) => d.actualYearlyScore !== null);
  const pendingDetails = details.filter((d) => d.actualYearlyScore === null);

  const fixedYearlySum = fixedDetails.reduce((s, d) => s + (d.actualYearlyScore ?? 0), 0);
  const pendingMaxYearlySum = pendingDetails.reduce(
    (s, d) => s + (d.maxPossibleYearly ?? 0),
    0
  );
  const maxAchievableAverage = (fixedYearlySum + pendingMaxYearlySum) / N;
  const evaluatedMaxAchievableAverage = evaluateGeneralAverageWithSettings(
    maxAchievableAverage,
    exemptionSettings,
    roundingRule
  );

  const blockingSubjects = details
    .filter((d) => !d.canMeetSubjectFloor)
    .map((d) => d.subject.name);

  // Case 2: All Term 2 grades already exist — evaluate identically via the official exemption evaluator
  if (pendingDetails.length === 0) {
    const officialEval = evaluateStudentExemption(
      student,
      classSubjects,
      studentGrades,
      exemptionSettings,
      roundingRule
    );
    const actualAvg = fixedYearlySum / N;
    const evalAvg = evaluateGeneralAverageWithSettings(
      actualAvg,
      exemptionSettings,
      roundingRule
    );
    const minSub = Math.min(...fixedDetails.map((d) => d.actualYearlyScore ?? 0));

    if (officialEval.status === 'معفى عام') {
      const avgText = enableGeneralJabr
        ? `${evalAvg} (الأصلي ${actualAvg.toFixed(2)}%)`
        : `${actualAvg.toFixed(2)}%`;
      return {
        student,
        status: 'already_achieved',
        statusLabel: 'محقق فعلياً',
        reason: `حقق الطالب شرط الإعفاء العام فعلياً بمعدل ${avgText} وأقل درجة مادة ${minSub}.`,
        isGeneralExemptionEnabled,
        enableGeneralJabr,
        isConfigured,
        requiredMinAverage,
        requiredMinSubjectScore,
        totalSubjectsCount: N,
        readyTerm1MidtermCount: readyCount,
        actualTerm2EnteredCount: term2EnteredCount,
        currentTwoTermAverage,
        currentActualYearlyAverage: actualAvg,
        evaluatedActualAverage: evalAvg,
        maxAchievableAverage: actualAvg,
        evaluatedMaxAchievableAverage: evalAvg,
        expectedAverageAtRecommended: actualAvg,
        evaluatedExpectedAverage: evalAvg,
        requiredTerm2Total: 0,
        requiredTerm2MaxTotal: 0,
        requiredTerm2Average: 0,
        pendingSubjectsCount: 0,
        missingDataSubjects: [],
        blockingSubjects: [],
        subjectDetails: details,
      };
    }

    return {
      student,
      status: 'impossible',
      statusLabel: 'غير قابل للتحقيق حسابياً وفق الحد الأعلى للدرجات',
      reason: `تم رصد جميع درجات الفصل الثاني: ${officialEval.reason}.`,
      isGeneralExemptionEnabled,
      enableGeneralJabr,
      isConfigured,
      requiredMinAverage,
      requiredMinSubjectScore,
      totalSubjectsCount: N,
      readyTerm1MidtermCount: readyCount,
      actualTerm2EnteredCount: term2EnteredCount,
      currentTwoTermAverage,
      currentActualYearlyAverage: actualAvg,
      evaluatedActualAverage: evalAvg,
      maxAchievableAverage: actualAvg,
      evaluatedMaxAchievableAverage: evalAvg,
      expectedAverageAtRecommended: actualAvg,
      evaluatedExpectedAverage: evalAvg,
      requiredTerm2Total: null,
      requiredTerm2MaxTotal: 0,
      requiredTerm2Average: null,
      pendingSubjectsCount: 0,
      missingDataSubjects: [],
      blockingSubjects,
      subjectDetails: details,
    };
  }

  // Case 3: Pending Term 2 subjects exist, check mathematical feasibility under active exemption settings
  if (blockingSubjects.length > 0 || evaluatedMaxAchievableAverage < requiredMinAverage) {
    const reasons: string[] = [];
    if (evaluatedMaxAchievableAverage < requiredMinAverage) {
      const maxDisplay = enableGeneralJabr
        ? `${evaluatedMaxAchievableAverage} (الأصلي ${maxAchievableAverage.toFixed(2)}%)`
        : `${maxAchievableAverage.toFixed(2)}%`;
      reasons.push(
        `أقصى معدل عام يمكن بلوغه (${maxDisplay}) أقل من المطلوب (${requiredMinAverage}%)`
      );
    }
    if (blockingSubjects.length > 0) {
      reasons.push(
        `لا يمكن بلوغ الحد الأدنى للمادة (${requiredMinSubjectScore}) في: ${blockingSubjects.join('، ')}`
      );
    }

    return {
      student,
      status: 'impossible',
      statusLabel: 'غير قابل للتحقيق حسابياً وفق الحد الأعلى للدرجات',
      reason: reasons.join('، و'),
      isGeneralExemptionEnabled,
      enableGeneralJabr,
      isConfigured,
      requiredMinAverage,
      requiredMinSubjectScore,
      totalSubjectsCount: N,
      readyTerm1MidtermCount: readyCount,
      actualTerm2EnteredCount: term2EnteredCount,
      currentTwoTermAverage,
      currentActualYearlyAverage,
      evaluatedActualAverage,
      maxAchievableAverage,
      evaluatedMaxAchievableAverage,
      expectedAverageAtRecommended: null,
      evaluatedExpectedAverage: null,
      requiredTerm2Total: null,
      requiredTerm2MaxTotal: pendingDetails.reduce((s, d) => s + d.maxScore, 0),
      requiredTerm2Average: null,
      pendingSubjectsCount: pendingDetails.length,
      missingDataSubjects: [],
      blockingSubjects,
      subjectDetails: details,
    };
  }

  // Case 4: Feasible! Find minimum balanced Term 2 scores per pending subject respecting Jabr + rounding
  const maxPendingScore = Math.max(...pendingDetails.map((d) => Math.floor(d.maxScore)));
  let chosenLevel = maxPendingScore;

  const computeTotalAtScores = (scores: number[]): number => {
    let pendingSum = 0;
    for (let i = 0; i < pendingDetails.length; i++) {
      const d = pendingDetails[i];
      const y = calculateTermYearlyScore(
        d.term1Score as number,
        d.midtermScore as number,
        scores[i],
        roundingRule
      );
      pendingSum += y ?? 0;
    }
    return fixedYearlySum + pendingSum;
  };

  const meetsTargetAtScores = (scores: number[]): boolean => {
    const rawAvg = computeTotalAtScores(scores) / N;
    const evalAvg = evaluateGeneralAverageWithSettings(
      rawAvg,
      exemptionSettings,
      roundingRule
    );
    return evalAvg >= requiredMinAverage;
  };

  for (let level = 0; level <= maxPendingScore; level++) {
    const candidateScores = pendingDetails.map((d) =>
      Math.min(d.maxScore, Math.max(d.minTerm2ForFloor ?? 0, level))
    );
    if (meetsTargetAtScores(candidateScores)) {
      chosenLevel = level;
      break;
    }
  }

  const solvedScores = pendingDetails.map((d) =>
    Math.min(d.maxScore, Math.max(d.minTerm2ForFloor ?? 0, chosenLevel))
  );

  // Fine-tune by reducing excess marks 1 by 1 while keeping evaluated average >= requiredMinAverage
  let reduced = true;
  while (reduced) {
    reduced = false;
    const indicesByMargin = solvedScores
      .map((score, i) => ({
        i,
        margin: score - (pendingDetails[i].minTerm2ForFloor ?? 0),
      }))
      .filter((x) => x.margin > 0)
      .sort((a, b) => b.margin - a.margin);

    for (const item of indicesByMargin) {
      const prev = solvedScores[item.i];
      solvedScores[item.i] = prev - 1;
      if (meetsTargetAtScores(solvedScores)) {
        reduced = true;
        break;
      } else {
        solvedScores[item.i] = prev;
      }
    }
  }

  // Attach solved scores back to details
  let pendingIdx = 0;
  const enrichedDetails = details.map((d) => {
    if (d.actualYearlyScore !== null) return d;
    const reqT2 = solvedScores[pendingIdx++];
    const yearly = calculateTermYearlyScore(
      d.term1Score as number,
      d.midtermScore as number,
      reqT2,
      roundingRule
    );
    return {
      ...d,
      recommendedTerm2Score: reqT2,
      yearlyAtRecommended: yearly,
    };
  });

  const requiredTerm2Total = solvedScores.reduce((s, v) => s + v, 0);
  const requiredTerm2MaxTotal = pendingDetails.reduce((s, d) => s + d.maxScore, 0);
  const requiredTerm2Average = requiredTerm2Total / pendingDetails.length;
  const expectedAverageAtRecommended = computeTotalAtScores(solvedScores) / N;
  const evaluatedExpectedAverage = evaluateGeneralAverageWithSettings(
    expectedAverageAtRecommended,
    exemptionSettings,
    roundingRule
  );

  const requiredTerm2Ratio =
    requiredTerm2MaxTotal > 0 ? requiredTerm2Total / requiredTerm2MaxTotal : 0;
  const maxRequiredRatio = Math.max(
    ...pendingDetails.map((d, i) => (d.maxScore > 0 ? solvedScores[i] / d.maxScore : 0))
  );

  const needsHighScores = requiredTerm2Ratio >= 0.9 || maxRequiredRatio >= 0.92;
  const status: ExemptionPredictionStatus = needsHighScores
    ? 'needs_high_scores'
    : 'achievable';

  return {
    student,
    status,
    statusLabel: needsHighScores ? 'يحتاج إلى درجات مرتفعة' : 'قابل للتحقيق',
    reason: needsHighScores
      ? `يتطلب تحقيق معدل ${requiredTerm2Average.toFixed(1)} على الأقل في الفصل الثاني لبلوغ الإعفاء العام.`
      : `يمكن تحقيق الشرط بمتوسط ${requiredTerm2Average.toFixed(1)} في الفصل الثاني.`,
    isGeneralExemptionEnabled,
    enableGeneralJabr,
    isConfigured,
    requiredMinAverage,
    requiredMinSubjectScore,
    totalSubjectsCount: N,
    readyTerm1MidtermCount: readyCount,
    actualTerm2EnteredCount: term2EnteredCount,
    currentTwoTermAverage,
    currentActualYearlyAverage,
    evaluatedActualAverage,
    maxAchievableAverage,
    evaluatedMaxAchievableAverage,
    expectedAverageAtRecommended,
    evaluatedExpectedAverage,
    requiredTerm2Total,
    requiredTerm2MaxTotal,
    requiredTerm2Average,
    pendingSubjectsCount: pendingDetails.length,
    missingDataSubjects: [],
    blockingSubjects: [],
    subjectDetails: enrichedDetails,
  };
}
