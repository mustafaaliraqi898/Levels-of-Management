import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import {
  Student,
  GradeRecord,
  GradeStage,
  AppSettings,
  Subject,
  DecisionGrantRecord,
  StudentComprehensiveEvaluation,
} from '../../types';
import {
  validateScoreInput,
  formatScore,
  evaluateStudentAcademicYearDecisions,
  calculateTermYearlyScore,
  calculateFinalScore,
  calculateSecondRoundFinalScore,
} from '../../services/calculations';
import { db, buildGradeKey } from '../../services/storage';
import { formatDisplayNumber } from '../../utils/numberFormat';
import { authService } from '../../services/auth';
import { EditConfirmationModal } from './EditConfirmationModal';
import {
  Check,
  AlertCircle,
  Lock,
  Edit3,
  BookOpen,
  Award,
  MessageSquare,
} from 'lucide-react';

interface StudentGradeTableProps {
  student: Student;
  subjects: Subject[];
  grades: Record<string, GradeRecord>;
  currentStage: GradeStage;
  settings: AppSettings;
  academicYearId: string;
  classId: string;
  sectionId: string;
  isFinalClass?: boolean;
  gradeEntryAssistanceMap?: Record<string, number>;
  onSaveGrade: (
    subjectId: string,
    studentId: string,
    field: 'term1Score' | 'midtermScore' | 'term2Score' | 'finalExamScore' | 'secondRoundScore',
    fieldArabic: string,
    value: number | null
  ) => Promise<{ success: boolean; error?: string }>;
}

type EditableField =
  | 'term1Score'
  | 'midtermScore'
  | 'term2Score'
  | 'finalExamScore'
  | 'secondRoundScore';

const getEditableFieldsForStage = (stage: GradeStage): EditableField[] => {
  switch (stage) {
    case 'term1':
      return ['term1Score'];
    case 'midterm':
      return ['term1Score', 'midtermScore'];
    case 'term2':
      return ['term1Score', 'midtermScore', 'term2Score'];
    case 'final':
      return ['term1Score', 'midtermScore', 'term2Score', 'finalExamScore'];
    case 'second_round':
      return ['term1Score', 'midtermScore', 'term2Score', 'finalExamScore', 'secondRoundScore'];
  }
};

const STAGE_ORDER_FOR_FIELD: Record<EditableField, number> = {
  term1Score: 1,
  midtermScore: 2,
  term2Score: 3,
  finalExamScore: 4,
  secondRoundScore: 5,
};

const CURRENT_STAGE_ORDER: Record<GradeStage, number> = {
  term1: 1,
  midterm: 2,
  term2: 3,
  final: 4,
  second_round: 5,
};

const PRIMARY_FIELD_FOR_STAGE: Record<GradeStage, EditableField> = {
  term1: 'term1Score',
  midterm: 'midtermScore',
  term2: 'term2Score',
  final: 'finalExamScore',
  second_round: 'secondRoundScore',
};

interface PendingConfirmation {
  subject: Subject;
  subjectIndex: number;
  field: EditableField;
  fieldArabic: string;
  currentValue: number | null;
  proposedNewValue: number | null;
}

interface StudentGradeTableRowProps {
  subject: Subject;
  sIdx: number;
  gradeRecord: GradeRecord | undefined;
  subEval: StudentComprehensiveEvaluation['subjects'][string] | undefined;
  isGeneralExempt: boolean;
  isComplete1stRound: boolean;
  status1st: string | undefined;
  failedCountAfterPrimaryAssistance: number;
  hasStudentEval: boolean;
  maxFailedSubjectsAllowed: number;
  studentNotes: string | undefined;
  r1Grant: DecisionGrantRecord | undefined;
  r2Grant: DecisionGrantRecord | undefined;
  appliedGradeEntryAssistance: number;
  activeField: EditableField | null;
  savedField: EditableField | null;
  inputValue: string;
  inputError: string | null;
  inputRef: React.RefObject<HTMLInputElement | null>;
  indexColWidth: number;
  currentStage: GradeStage;
  numeralStyle: AppSettings['numeralStyle'];
  roundingRule: AppSettings['roundingRule'];
  isFinalClass: boolean;
  isReadOnly: boolean;
  showMidterm: boolean;
  showTerm2AndYearly: boolean;
  showFinalExamAndFinalScore: boolean;
  showSecondRound: boolean;
  onStartEdit: (subjectIndex: number, field: EditableField) => void;
  onInputChange: (value: string) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onBlur: () => void;
}

const StudentGradeTableRow: React.FC<StudentGradeTableRowProps> = React.memo(({
  subject,
  sIdx,
  gradeRecord,
  subEval,
  isGeneralExempt,
  isComplete1stRound,
  status1st,
  failedCountAfterPrimaryAssistance,
  hasStudentEval,
  maxFailedSubjectsAllowed,
  studentNotes,
  r1Grant,
  r2Grant,
  appliedGradeEntryAssistance,
  activeField,
  savedField,
  inputValue,
  inputError,
  inputRef,
  indexColWidth,
  currentStage,
  numeralStyle,
  roundingRule,
  isFinalClass,
  isReadOnly,
  showMidterm,
  showTerm2AndYearly,
  showFinalExamAndFinalScore,
  showSecondRound,
  onStartEdit,
  onInputChange,
  onKeyDown,
  onBlur,
}) => {
  const isIndividualExempt = !!subEval?.isIndividualExempt;
  const isExempt = isGeneralExempt || isIndividualExempt;
  const primaryField = PRIMARY_FIELD_FOR_STAGE[currentStage];
  const currentOrder = CURRENT_STAGE_ORDER[currentStage];
  const maxScore = subject.maxScore || 100;

  const notesInfo = isGeneralExempt
    ? { text: 'معفى عام', isExempt: true }
    : isIndividualExempt
    ? { text: 'معفى', isExempt: true }
    : { text: studentNotes || '', isExempt: false };

  const getMakeUpEligibility = (): { eligible: boolean; reason: string } => {
    if (!hasStudentEval) {
      return { eligible: false, reason: 'مغلق: بيانات التقييم غير متوفرة بعد' };
    }
    if (isGeneralExempt) {
      return { eligible: false, reason: 'مغلق: الطالب مشمول بالإعفاء العام' };
    }
    if (isIndividualExempt) {
      return { eligible: false, reason: 'مغلق: الطالب معفى فردياً في هذه المادة' };
    }
    if (!isComplete1stRound || status1st === 'غير مكتمل') {
      return {
        eligible: false,
        reason: 'مغلق: لا يمكن رصد الدور الثاني قبل اكتمال درجات الدور الأول لجميع المواد',
      };
    }
    if (
      subEval?.termYearlyScore === null ||
      subEval?.finalExamScore === null ||
      subEval?.rawFinalScore === null
    ) {
      return {
        eligible: false,
        reason: 'مغلق: درجات السعي والامتحان النهائي لهذه المادة غير مكتملة',
      };
    }
    if (status1st === 'ناجح' || status1st === 'ناجح — إعفاء عام') {
      return { eligible: false, reason: 'مغلق: الطالب ناجح في الدور الأول' };
    }
    if (subEval && subEval.passed1stRound) {
      return {
        eligible: false,
        reason: `مغلق: الطالب ناجح في هذه المادة في الدور الأول (${subEval.finalScoreAfterPrimaryAssistance ?? subEval.rawFinalScore})`,
      };
    }
    if (status1st === 'راسب' || failedCountAfterPrimaryAssistance >= maxFailedSubjectsAllowed) {
      return {
        eligible: false,
        reason: `مغلق: الطالب راسب بحد الرسوب (${failedCountAfterPrimaryAssistance} مواد راسبة، والحد الأقصى للإكمال أقل من ${maxFailedSubjectsAllowed} مواد)`,
      };
    }
    if (status1st !== 'مكمّل') {
      return { eligible: false, reason: 'مغلق: الطالب غير مكمّل ولا يحق له أداء الدور الثاني' };
    }
    if (!subEval?.isMakeUpEligible) {
      return { eligible: false, reason: 'مغلق: هذه المادة غير مشمولة بالدور الثاني' };
    }
    return { eligible: true, reason: 'مؤهل لامتحان الدور الثاني (مكمّل في هذه المادة)' };
  };

  const baseYearly =
    gradeRecord?.termYearlyScore ??
    calculateTermYearlyScore(
      gradeRecord?.term1Score ?? null,
      gradeRecord?.midtermScore ?? null,
      gradeRecord?.term2Score ?? null,
      roundingRule
    );
  const computedYearly =
    baseYearly !== null && appliedGradeEntryAssistance > 0
      ? Math.min(maxScore, baseYearly + appliedGradeEntryAssistance)
      : baseYearly;

  const computedFinal =
    isIndividualExempt || isGeneralExempt
      ? null
      : subEval
      ? subEval.effectiveFinalScore
      : gradeRecord?.finalScore ??
        calculateFinalScore(
          baseYearly,
          gradeRecord?.finalExamScore ?? null,
          roundingRule,
          isFinalClass
        );

  const computedSecondRoundFinal =
    gradeRecord?.secondRoundFinalScore ??
    calculateSecondRoundFinalScore(
      baseYearly,
      gradeRecord?.secondRoundScore ?? null,
      roundingRule
    );

  const isR1Granted =
    !!(subEval?.primaryAssistanceApplied && subEval.primaryAssistanceApplied > 0) ||
    !!r1Grant;
  const r1OriginalScore = subEval?.rawFinalScore ?? gradeRecord?.finalScore ?? null;
  const r1ScoreAfter = r1Grant
    ? r1Grant.finalScoreAfterDecision
    : subEval?.finalScoreAfterPrimaryAssistance ?? computedFinal;
  const r1GrantInfo =
    isR1Granted && r1OriginalScore !== null
      ? {
          isGranted: true,
          originalScore: r1OriginalScore,
          scoreAfterDecision: r1ScoreAfter ?? computedFinal ?? 0,
        }
      : undefined;

  const isR2Granted =
    !!(subEval?.secondRoundAssistanceApplied && subEval.secondRoundAssistanceApplied > 0) ||
    !!r2Grant;
  const r2OriginalScore =
    subEval?.secondRoundFinalScore ?? gradeRecord?.secondRoundFinalScore ?? null;
  const r2ScoreAfter = r2Grant
    ? r2Grant.finalScoreAfterDecision
    : subEval?.finalScoreAfterSecondRoundAssistance ?? computedSecondRoundFinal;
  const r2GrantInfo =
    isR2Granted && r2OriginalScore !== null
      ? {
          isGranted: true,
          originalScore: r2OriginalScore,
          scoreAfterDecision: r2ScoreAfter ?? computedSecondRoundFinal ?? 0,
        }
      : undefined;

  const renderScoreCell = (field: EditableField, fieldArabic: string) => {
    const score = gradeRecord ? gradeRecord[field] : null;
    const isEditing = activeField === field;
    const isSaved = savedField === field;
    const isPrevious = STAGE_ORDER_FOR_FIELD[field] < currentOrder;
    const isPrimary = field === primaryField;

    if (field === 'finalExamScore' && isExempt) {
      const labelText = isGeneralExempt ? 'إعفاء عام' : 'معفى';
      return (
        <td
          key={field}
          className={`px-2 py-2 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] select-none cursor-not-allowed ${
            isGeneralExempt
              ? 'bg-[#10B981]/10 dark:bg-[#080808] text-[#059669] dark:text-[#00D878]'
              : 'bg-[#2785F5]/10 dark:bg-[#080808] text-[#3156C9] dark:text-[#A3A3A3]'
          }`}
          title={
            score !== null && score !== undefined
              ? `${notesInfo.text} (توجد درجة سابقة محفوظة: ${score} - معطّلة أثناء الإعفاء)`
              : `${notesInfo.text} (معفى من الامتحان النهائي)`
          }
        >
          <div className="inline-flex items-center justify-center gap-1.5 font-bold text-xs">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>{labelText}</span>
          </div>
        </td>
      );
    }

    if (field === 'secondRoundScore' && !isEditing) {
      const eligibility = getMakeUpEligibility();
      if (!eligibility.eligible) {
        return (
          <td
            key={field}
            className="px-2 py-2 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] text-[#64748B] dark:text-[#A3A3A3] select-none cursor-not-allowed"
            title={eligibility.reason}
          >
            <div className="flex items-center justify-center gap-1 opacity-80">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span className="text-[11px] truncate max-w-[100px]">
                {eligibility.reason.replace('مغلق: ', '')}
              </span>
            </div>
          </td>
        );
      }
    }

    if (isEditing) {
      return (
        <td
          key={field}
          className="px-2.5 py-2 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#EFF5FF] dark:bg-[#00D878]/10 relative z-[15]"
        >
          <div className="relative mx-auto max-w-[116px]">
            <input
              ref={inputRef}
              type="text"
              readOnly={isReadOnly}
              disabled={isReadOnly}
              value={inputValue}
              onChange={(e) => onInputChange(e.target.value)}
              onKeyDown={onKeyDown}
              onBlur={onBlur}
              className="w-full h-9 px-2 text-center font-mono tabular-nums text-[15px] font-bold bg-white dark:bg-[#080808] border-[1.5px] border-[#3156C9] dark:border-[#00D878] ring-2 ring-[#3156C9]/20 dark:ring-[#00D878]/25 rounded-lg text-[#0F172A] dark:text-[#FFFFFF] focus:outline-hidden"
              placeholder={`0 - ${maxScore}`}
              dir="ltr"
            />
            {inputError && (
              <div className="absolute top-full right-0 mt-1 z-30 bg-[#FFF1F2] dark:bg-[#0D0D0D] text-[#BE123C] dark:text-[#E35D6A] text-xs px-2.5 py-1.5 rounded-lg border border-[#E35D6A]/45 shadow-xl whitespace-nowrap flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{inputError}</span>
              </div>
            )}
          </div>
        </td>
      );
    }

    const isEmpty = score === null || score === undefined;

    if (isPrimary) {
      return (
        <td
          key={field}
          onClick={() => onStartEdit(sIdx, field)}
          className={`px-2.5 py-2 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] transition-colors ${
            isReadOnly ? 'cursor-default' : 'cursor-pointer hover:bg-[#F5F8FF] dark:hover:bg-[#151515]'
          }`}
          title={
            isEmpty
              ? `الدرجة غير مدخلة بعد (انقر للإدخال - النهاية العظمى ${maxScore})`
              : `انقر للتعديل (${fieldArabic})`
          }
        >
          <div
            className={`mx-auto h-9 w-full max-w-[116px] rounded-lg border-[1.5px] flex items-center justify-center gap-1 font-mono tabular-nums transition-all ${
              isSaved
                ? 'border-[#10B981] dark:border-[#00D878] bg-[#ECFDF5] dark:bg-[#080808] text-[#059669] dark:text-[#00D878]'
                : isEmpty
                ? 'border-[#93B4F5] dark:border-[#242424] bg-[#F8FAFF] dark:bg-[#080808] text-[#94A3B8] dark:text-[#A3A3A3]'
                : 'border-[#5B8DEF] dark:border-[#00D878]/60 bg-white dark:bg-[#080808] text-[#0F172A] dark:text-[#FFFFFF] shadow-[0_1px_2px_rgba(49,86,201,0.06)] dark:shadow-none'
            }`}
          >
            {isSaved ? (
              <span className="flex items-center gap-1 text-xs font-bold">
                <Check className="w-3.5 h-3.5" />
                <span className="text-[15px]">{formatScore(score, numeralStyle)}</span>
              </span>
            ) : isEmpty ? (
              <span className="text-xs font-sans font-semibold text-[#C83D4B]/85 dark:text-[#E35D6A]">
                غير مدخلة
              </span>
            ) : (
              <span className="text-[15px] font-bold tracking-wide">{formatScore(score, numeralStyle)}</span>
            )}
          </div>
        </td>
      );
    }

    return (
      <td
        key={field}
        onClick={() => onStartEdit(sIdx, field)}
        className={`px-3 py-2.5 text-center font-mono tabular-nums border-b border-l border-[#DCE3ED] dark:border-[#242424] transition-colors select-none ${
          isReadOnly
            ? 'cursor-default bg-white dark:bg-[#0D0D0D]'
            : 'cursor-pointer hover:bg-[#F4F7FC] dark:hover:bg-[#151515] bg-white dark:bg-[#0D0D0D]'
        }`}
        title={
          isEmpty
            ? `الدرجة غير مدخلة بعد (انقر للإدخال)`
            : isPrevious
            ? `درجة سابقة (${fieldArabic}): ${score} (انقر للتعديل مع حماية السجلات)`
            : `انقر للتعديل (${fieldArabic})`
        }
      >
        {isSaved ? (
          <span className="inline-flex items-center gap-1 text-[#059669] dark:text-[#00D878] text-sm font-bold">
            <Check className="w-3.5 h-3.5" />
            <span>{formatScore(score, numeralStyle)}</span>
          </span>
        ) : isEmpty ? (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-sans font-semibold bg-[#E35D6A]/12 text-[#C83D4B] dark:text-[#E35D6A] border border-[#E35D6A]/25">
            غير مدخلة
          </span>
        ) : (
          <span className="text-[15px] font-bold text-[#1E293B] dark:text-[#FFFFFF]">
            {formatScore(score, numeralStyle)}
          </span>
        )}
      </td>
    );
  };

  const renderComputedScoreCell = (
    score: number | null | undefined,
    label: string,
    keySuffix: string,
    tint: 'amber' | 'mint',
    cellIndividualExempt?: boolean,
    decisionGrantInfo?: { originalScore: number; scoreAfterDecision: number; isGranted: boolean },
    cellGeneralExempt?: boolean
  ) => {
    const bgClass =
      tint === 'amber'
        ? 'bg-[#FEF6E0] dark:bg-[#080808]'
        : 'bg-[#ECFDF5] dark:bg-[#080808]';

    if (cellGeneralExempt) {
      return (
        <td
          key={keySuffix}
          className={`px-3 py-2.5 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] ${bgClass}`}
          title="معفى عام (لا يتطلب امتحاناً نهائياً)"
        >
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#10B981]/15 text-[#059669] dark:text-[#00D878] border border-[#10B981]/30 dark:border-[#00D878]/30">
            إعفاء عام
          </span>
        </td>
      );
    }

    if (cellIndividualExempt) {
      return (
        <td
          key={keySuffix}
          className={`px-3 py-2.5 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] ${bgClass}`}
          title="معفى فردي في هذه المادة"
        >
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#2785F5]/15 dark:bg-[#151515] text-[#3156C9] dark:text-[#FFFFFF] border border-[#2785F5]/30 dark:border-[#242424]">
            معفى
          </span>
        </td>
      );
    }

    const effectiveScore = decisionGrantInfo?.isGranted ? decisionGrantInfo.scoreAfterDecision : score;
    const isMissingEffective = effectiveScore === null || effectiveScore === undefined;

    return (
      <td
        key={keySuffix}
        className={`px-3 py-2.5 text-center font-mono tabular-nums border-b border-l border-[#DCE3ED] dark:border-[#242424] ${bgClass}`}
        title={
          isMissingEffective
            ? `في انتظار اكتمال الدرجات لحساب ${label}`
            : decisionGrantInfo?.isGranted
            ? `${label}: ${effectiveScore} (بعد القرار الوزاري، الأصلية: ${decisionGrantInfo.originalScore})`
            : `${label}: ${effectiveScore}`
        }
      >
        {isMissingEffective ? (
          <span className="text-base font-bold text-[#64748B] dark:text-[#A3A3A3]">—</span>
        ) : decisionGrantInfo?.isGranted && decisionGrantInfo.originalScore !== effectiveScore ? (
          <div className="inline-flex items-center justify-center gap-1.5">
            <span className="text-[15px] font-black text-[#059669] dark:text-[#00D878]">
              {formatDisplayNumber(effectiveScore, numeralStyle)}
            </span>
            <span
              className="text-[10px] text-[#C83D4B] dark:text-[#E35D6A] font-mono font-bold px-1 rounded bg-white/80 dark:bg-[#0D0D0D] border border-[#E35D6A]/35"
              title={`الدرجة الأصلية قبل القرار: ${formatDisplayNumber(decisionGrantInfo.originalScore, numeralStyle)}`}
            >
              {formatDisplayNumber(decisionGrantInfo.originalScore, numeralStyle)}
            </span>
          </div>
        ) : (
          <span className="text-[15px] font-bold text-[#0F172A] dark:text-[#FFFFFF]">
            {formatDisplayNumber(effectiveScore, numeralStyle)}
          </span>
        )}
      </td>
    );
  };

  let badgeLabel: string | null = null;
  let badgeClass = '';

  if (isGeneralExempt) {
    badgeLabel = 'إعفاء عام';
    badgeClass =
      'bg-[#DCFCE7] text-[#15803D] dark:bg-[#00D878]/15 dark:text-[#00D878] dark:border dark:border-[#00D878]/30';
  } else if (isIndividualExempt) {
    badgeLabel = 'معفى';
    badgeClass =
      'bg-[#DBEAFE] text-[#1D4ED8] dark:bg-[#151515] dark:text-[#FFFFFF] dark:border dark:border-[#242424]';
  } else if (
    currentStage === 'second_round' &&
    subEval?.secondRoundScore !== null &&
    subEval?.secondRoundScore !== undefined &&
    subEval?.secondRoundFinalScore !== null
  ) {
    if (subEval.passedFinal) {
      badgeLabel = subEval.secondRoundAssistanceApplied > 0 ? 'ناجح (قرار)' : 'ناجح';
      badgeClass =
        'bg-[#DCFCE7] text-[#15803D] dark:bg-[#00D878]/15 dark:text-[#00D878] dark:border dark:border-[#00D878]/30';
    } else {
      badgeLabel = 'راسب';
      badgeClass =
        'bg-[#FCE7E9] text-[#BE123C] dark:bg-[#E35D6A]/15 dark:text-[#E35D6A] dark:border dark:border-[#E35D6A]/30';
    }
  } else if (subEval && subEval.rawFinalScore !== null) {
    if (subEval.passed1stRound) {
      badgeLabel = subEval.primaryAssistanceApplied > 0 ? 'ناجح (قرار)' : 'ناجح';
      badgeClass =
        'bg-[#DCFCE7] text-[#15803D] dark:bg-[#00D878]/15 dark:text-[#00D878] dark:border dark:border-[#00D878]/30';
    } else if (subEval.isMakeUpEligible) {
      badgeLabel = 'مكمّل';
      badgeClass =
        'bg-[#FEF3C7] text-[#B45309] dark:bg-[#D69B42]/15 dark:text-[#D69B42] dark:border dark:border-[#D69B42]/30';
    } else {
      badgeLabel = 'راسب';
      badgeClass =
        'bg-[#FCE7E9] text-[#BE123C] dark:bg-[#E35D6A]/15 dark:text-[#E35D6A] dark:border dark:border-[#E35D6A]/30';
    }
  }

  return (
    <tr className="group transition-colors hover:bg-[#F8FAFC] dark:hover:bg-[#151515]">
      {/* ت (مثبت في أقصى اليمين) */}
      <td className="sticky right-0 z-20 w-[1%] whitespace-nowrap px-2.5 py-2.5 text-center font-mono tabular-nums text-xs font-semibold text-[#475569] dark:text-[#A3A3A3] border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] group-hover:bg-[#F8FAFC] dark:group-hover:bg-[#151515] transition-colors">
        {formatDisplayNumber(sIdx + 1, numeralStyle)}
      </td>

      {/* المادة (مثبت بجانب التسلسل) */}
      <td
        style={{ right: `${indexColWidth}px` }}
        className="sticky z-20 w-[1%] whitespace-nowrap px-3.5 py-2.5 text-center font-bold text-sm text-[#1E293B] dark:text-[#FFFFFF] border-b border-l-2 border-[#DCE3ED] border-l-[#CBD5E1] dark:border-[#242424] dark:border-l-[#242424] bg-white dark:bg-[#0D0D0D] group-hover:bg-[#F8FAFC] dark:group-hover:bg-[#151515] shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)] dark:shadow-[-4px_0_8px_-3px_rgba(0,0,0,0.65)] transition-colors"
        title={`${subject.name} (النهاية العظمى: ${maxScore})`}
      >
        {subject.name}
      </td>

      {/* الفصل الأول */}
      {renderScoreCell('term1Score', 'درجة الفصل الأول')}

      {/* نصف السنة */}
      {showMidterm && renderScoreCell('midtermScore', 'درجة نصف السنة')}

      {/* الفصل الثاني */}
      {showTerm2AndYearly && renderScoreCell('term2Score', 'درجة الفصل الثاني')}

      {/* معدل السعي السنوي */}
      {showTerm2AndYearly &&
        renderComputedScoreCell(
          computedYearly,
          'معدل السعي السنوي',
          `yearly_${subject.id}`,
          'amber'
        )}

      {/* الامتحان النهائي */}
      {showFinalExamAndFinalScore &&
        renderScoreCell('finalExamScore', 'درجة الامتحان النهائي')}

      {/* الدرجة النهائية */}
      {showFinalExamAndFinalScore &&
        renderComputedScoreCell(
          computedFinal,
          'الدرجة النهائية',
          `final_${subject.id}`,
          'mint',
          isIndividualExempt,
          r1GrantInfo,
          isGeneralExempt
        )}

      {/* درجة الإكمال */}
      {showSecondRound && renderScoreCell('secondRoundScore', 'درجة الإكمال')}

      {/* النهائية بعد الإكمال */}
      {showSecondRound &&
        renderComputedScoreCell(
          computedSecondRoundFinal,
          'النهائية بعد الإكمال',
          `second_final_${subject.id}`,
          'mint',
          false,
          r2GrantInfo
        )}

      {/* القرار / الإعفاء */}
      <td className="px-3 py-2 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D]">
        {badgeLabel ? (
          <span
            className={`inline-flex items-center justify-center min-w-[78px] px-3 py-1 rounded-lg text-xs font-bold ${badgeClass}`}
          >
            {badgeLabel}
          </span>
        ) : (
          <span className="text-sm font-bold text-[#94A3B8] dark:text-[#A3A3A3]">—</span>
        )}
      </td>

      {/* الملاحظات */}
      <td className="px-2.5 py-2 text-center border-b border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D]">
        <div
          className={`mx-auto h-9 w-full min-w-[120px] rounded-lg border px-2.5 flex items-center justify-center text-xs ${
            notesInfo.isExempt
              ? 'border-[#10B981]/35 dark:border-[#00D878]/30 bg-[#ECFDF5] dark:bg-[#080808] font-bold text-[#059669] dark:text-[#00D878]'
              : 'border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3]'
          }`}
          title={notesInfo.text || 'لا توجد ملاحظات'}
        >
          <span className="truncate">{notesInfo.text || ''}</span>
        </div>
      </td>
    </tr>
  );
});

StudentGradeTableRow.displayName = 'StudentGradeTableRow';

export const StudentGradeTable: React.FC<StudentGradeTableProps> = ({
  student,
  subjects,
  grades,
  currentStage,
  settings,
  academicYearId,
  classId,
  sectionId,
  isFinalClass = false,
  gradeEntryAssistanceMap,
  onSaveGrade,
}) => {
  // Decision and exemption settings for the selected academic year
  const decisionSettings = useMemo(() => {
    if (!academicYearId) return null;
    return db.getDecisionSettings(academicYearId);
  }, [academicYearId]);

  const exemptionSettings = useMemo(() => {
    return academicYearId ? db.getExemptionSettings(academicYearId) : undefined;
  }, [academicYearId]);

  // Build grade map by subjectId for the selected student
  const studentGradesBySubject = useMemo(() => {
    const map: Record<string, GradeRecord | undefined> = {};
    subjects.forEach((sub) => {
      const k = buildGradeKey(academicYearId, classId, sectionId, sub.id, student.id);
      map[sub.id] = grades[k];
    });
    return map;
  }, [subjects, grades, academicYearId, classId, sectionId, student.id]);

  // Hoist decisionGrants snapshot once per render instead of reading inside row loop
  const decisionGrants = db.getDecisionGrants();

  // Comprehensive evaluation for exemption, decision & make-up eligibility
  const studentEval: StudentComprehensiveEvaluation | null = useMemo(() => {
    if (!academicYearId || !classId || sectionId === undefined || subjects.length === 0 || !decisionSettings) {
      return null;
    }
    return evaluateStudentAcademicYearDecisions(
      student,
      subjects,
      studentGradesBySubject,
      decisionSettings,
      settings.roundingRule,
      decisionGrants,
      exemptionSettings,
      isFinalClass
    );
  }, [student, subjects, studentGradesBySubject, academicYearId, classId, sectionId, decisionSettings, settings.roundingRule, decisionGrants, exemptionSettings, isFinalClass]);

  const getSubjectMakeUpEligibility = useCallback(
    (subjectId: string): { eligible: boolean; reason: string } => {
      if (!studentEval) {
        return { eligible: false, reason: 'مغلق: بيانات التقييم غير متوفرة بعد' };
      }
      if (studentEval.isGeneralExempt) {
        return { eligible: false, reason: 'مغلق: الطالب مشمول بالإعفاء العام' };
      }
      const subEval = studentEval.subjects[subjectId];
      if (subEval?.isIndividualExempt) {
        return { eligible: false, reason: 'مغلق: الطالب معفى فردياً في هذه المادة' };
      }

      const status1st = studentEval.status1stRound || studentEval.statusBeforeSecondRound;

      if (!studentEval.isComplete1stRound || status1st === 'غير مكتمل') {
        return {
          eligible: false,
          reason: 'مغلق: لا يمكن رصد الدور الثاني قبل اكتمال درجات الدور الأول لجميع المواد',
        };
      }
      if (
        subEval?.termYearlyScore === null ||
        subEval?.finalExamScore === null ||
        subEval?.rawFinalScore === null
      ) {
        return {
          eligible: false,
          reason: 'مغلق: درجات السعي والامتحان النهائي لهذه المادة غير مكتملة',
        };
      }

      if (status1st === 'ناجح' || status1st === 'ناجح — إعفاء عام') {
        return { eligible: false, reason: 'مغلق: الطالب ناجح في الدور الأول' };
      }
      if (subEval && subEval.passed1stRound) {
        return {
          eligible: false,
          reason: `مغلق: الطالب ناجح في هذه المادة في الدور الأول (${subEval.finalScoreAfterPrimaryAssistance ?? subEval.rawFinalScore})`,
        };
      }

      const maxFailedAllowed = decisionSettings?.maxFailedSubjectsAllowed ?? 4;
      if (status1st === 'راسب' || studentEval.failedCountAfterPrimaryAssistance >= maxFailedAllowed) {
        return {
          eligible: false,
          reason: `مغلق: الطالب راسب بحد الرسوب (${studentEval.failedCountAfterPrimaryAssistance} مواد راسبة، والحد الأقصى للإكمال أقل من ${maxFailedAllowed} مواد)`,
        };
      }

      if (status1st !== 'مكمّل') {
        return { eligible: false, reason: 'مغلق: الطالب غير مكمّل ولا يحق له أداء الدور الثاني' };
      }

      if (!subEval?.isMakeUpEligible) {
        return { eligible: false, reason: 'مغلق: هذه المادة غير مشمولة بالدور الثاني' };
      }

      return { eligible: true, reason: 'مؤهل لامتحان الدور الثاني (مكمّل في هذه المادة)' };
    },
    [studentEval, decisionSettings]
  );

  const isFinalExamScoreLocked = useCallback(
    (subjectId: string): boolean => {
      if (studentEval?.isGeneralExempt) return true;
      return !!studentEval?.subjects[subjectId]?.isIndividualExempt;
    },
    [studentEval]
  );

  // Editing state
  const [activeCell, setActiveCell] = useState<{ subjectIndex: number; field: EditableField } | null>(null);
  const [inputValue, setInputValue] = useState<string>('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [savedCellFlash, setSavedCellFlash] = useState<{ subjectId: string; field: EditableField } | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const indexHeaderRef = useRef<HTMLTableCellElement | null>(null);
  const [indexColWidth, setIndexColWidth] = useState<number>(40);
  const isSavingRef = useRef(false);

  useLayoutEffect(() => {
    const el = indexHeaderRef.current;
    if (!el) return;

    const updateWidth = () => {
      const width = el.getBoundingClientRect().width;
      if (width > 0) {
        setIndexColWidth(width);
      }
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, [subjects, currentStage]);

  useEffect(() => {
    if (activeCell && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [activeCell]);

  // Clear edit state if student or stage changes
  useEffect(() => {
    setActiveCell(null);
    setInputError(null);
    setPendingConfirmation(null);
  }, [student.id, currentStage]);

  const currentRole = authService.getCurrentSession()?.user.role || 'user';
  const isReadOnly = currentRole === 'user';

  const getFieldArabic = (field: EditableField): string => {
    switch (field) {
      case 'term1Score':
        return 'درجة الفصل الأول';
      case 'midtermScore':
        return 'درجة نصف السنة';
      case 'term2Score':
        return 'درجة الفصل الثاني';
      case 'finalExamScore':
        return isFinalClass ? 'درجة الامتحان الوزاري' : 'درجة الامتحان النهائي';
      case 'secondRoundScore':
        return 'درجة الإكمال (الدور الثاني)';
    }
  };

  const isPreviousStageField = (field: EditableField): boolean => {
    return STAGE_ORDER_FOR_FIELD[field] < CURRENT_STAGE_ORDER[currentStage];
  };

  const primaryField = PRIMARY_FIELD_FOR_STAGE[currentStage];

  const startEditing = (
    subjectIndex: number,
    field: EditableField,
    forceBypassConfirmation = false
  ) => {
    if (isReadOnly) return;
    const subject = subjects[subjectIndex];
    if (!subject) return;

    if (field === 'finalExamScore' && isFinalExamScoreLocked(subject.id)) {
      return;
    }

    if (field === 'secondRoundScore') {
      const eligibility = getSubjectMakeUpEligibility(subject.id);
      if (!eligibility.eligible) {
        return;
      }
    }

    const gradeRecord = studentGradesBySubject[subject.id];
    const currentValue = gradeRecord ? gradeRecord[field] : null;

    if (
      !forceBypassConfirmation &&
      settings.confirmPreviousTermEdits &&
      isPreviousStageField(field) &&
      currentValue !== null
    ) {
      setPendingConfirmation({
        subject,
        subjectIndex,
        field,
        fieldArabic: `${getFieldArabic(field)} — ${subject.name}`,
        currentValue,
        proposedNewValue: null,
      });
      return;
    }

    setActiveCell({ subjectIndex, field });
    setInputValue(currentValue !== null && currentValue !== undefined ? currentValue.toString() : '');
    setInputError(null);
  };

  const handleSave = async (
    moveTo: 'next' | 'prev' | 'tab' | 'none' = 'none',
    overrideValue?: string
  ): Promise<boolean> => {
    if (isReadOnly || !activeCell || isSavingRef.current) return false;
    isSavingRef.current = true;

    try {
      const subject = subjects[activeCell.subjectIndex];
      if (!subject) return false;

      const field = activeCell.field;
      const valueToSave = overrideValue !== undefined ? overrideValue : inputValue;

      if (field === 'secondRoundScore') {
        const eligibility = getSubjectMakeUpEligibility(subject.id);
        if (!eligibility.eligible) {
          setInputError(eligibility.reason);
          return false;
        }
      }

      const validation = validateScoreInput(valueToSave, subject.maxScore || 100);
      if (!validation.isValid) {
        setInputError(validation.error || 'درجة غير صالحة');
        return false;
      }

      const result = await onSaveGrade(
        subject.id,
        student.id,
        field,
        getFieldArabic(field),
        validation.value
      );

      if (!result.success) {
        setInputError(result.error || 'فشل حفظ الدرجة');
        return false;
      }

      setSavedCellFlash({ subjectId: subject.id, field });
      setTimeout(() => {
        setSavedCellFlash(null);
      }, 1200);

      setInputError(null);

      if (moveTo === 'next') {
        const nextIndex = activeCell.subjectIndex + 1;
        if (nextIndex < subjects.length) {
          startEditing(nextIndex, field, true);
        } else {
          setActiveCell(null);
        }
      } else if (moveTo === 'tab' || moveTo === 'prev') {
        const fields = getEditableFieldsForStage(currentStage);
        const fieldIndex = fields.indexOf(field);
        if (fieldIndex >= 0) {
          const direction = moveTo === 'tab' ? 1 : -1;
          const currentFlatIndex = activeCell.subjectIndex * fields.length + fieldIndex;
          const totalCells = subjects.length * fields.length;
          let target: { subjectIndex: number; field: EditableField } | null = null;

          for (
            let flatIndex = currentFlatIndex + direction;
            flatIndex >= 0 && flatIndex < totalCells;
            flatIndex += direction
          ) {
            const sIdx = Math.floor(flatIndex / fields.length);
            const fld = fields[flatIndex % fields.length];
            const candidate = subjects[sIdx];
            if (!candidate) continue;
            if (fld === 'finalExamScore' && isFinalExamScoreLocked(candidate.id)) continue;
            if (fld === 'secondRoundScore' && !getSubjectMakeUpEligibility(candidate.id).eligible) continue;
            target = { subjectIndex: sIdx, field: fld };
            break;
          }

          if (target) {
            startEditing(target.subjectIndex, target.field, true);
          } else {
            setActiveCell(null);
          }
        } else {
          setActiveCell(null);
        }
      } else {
        setActiveCell(null);
      }

      return true;
    } finally {
      isSavingRef.current = false;
    }
  };

  const handleCancel = () => {
    setActiveCell(null);
    setInputError(null);
    setInputValue('');
  };

  const handleKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      await handleSave('next');
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      handleCancel();
      return;
    }

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!activeCell) return;
      const direction = e.key === 'ArrowDown' ? 1 : -1;
      const nextIndex = activeCell.subjectIndex + direction;
      const currentVal = inputValue;
      const saved = await handleSave('none', currentVal);
      if (saved && nextIndex >= 0 && nextIndex < subjects.length) {
        startEditing(nextIndex, activeCell.field, true);
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      await handleSave(e.shiftKey ? 'prev' : 'tab');
    }
  };

  // Ref-stabilized callbacks so React.memo(StudentGradeTableRow) skips unaffected rows
  const handlersRef = useRef({
    startEditing,
    handleKeyDown,
    handleSave,
    isReadOnly,
    hasInputError: !!inputError,
  });
  handlersRef.current = {
    startEditing,
    handleKeyDown,
    handleSave,
    isReadOnly,
    hasInputError: !!inputError,
  };

  const stableStartEdit = useCallback((subjectIndex: number, field: EditableField) => {
    handlersRef.current.startEditing(subjectIndex, field);
  }, []);

  const stableInputChange = useCallback((value: string) => {
    if (handlersRef.current.isReadOnly) return;
    setInputValue(value);
    if (handlersRef.current.hasInputError) setInputError(null);
  }, []);

  const stableKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    void handlersRef.current.handleKeyDown(e);
  }, []);

  const stableBlur = useCallback(() => {
    if (!isSavingRef.current) {
      void handlersRef.current.handleSave('none');
    }
  }, []);

  // Stage visibility booleans (matching stage structure)
  const showMidterm =
    currentStage === 'midterm' ||
    currentStage === 'term2' ||
    currentStage === 'final' ||
    currentStage === 'second_round';
  const showTerm2AndYearly =
    currentStage === 'term2' || currentStage === 'final' || currentStage === 'second_round';
  const showFinalExamAndFinalScore = currentStage === 'final' || currentStage === 'second_round';
  const showSecondRound = currentStage === 'second_round';

  const renderStageHeader = (
    field: EditableField,
    title: string
  ) => {
    const isPrimary = field === primaryField;
    const isPrevious = isPreviousStageField(field);

    return (
      <th
        className={`px-3 py-3.5 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] text-xs font-extrabold whitespace-nowrap ${
          isPrimary
            ? 'bg-[#EAF1FD] dark:bg-[#151515] text-[#1E3A8A] dark:text-[#00D878] border-b-2 border-b-[#3156C9] dark:border-b-[#00D878]'
            : 'bg-[#F1F5FA] dark:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF]'
        }`}
      >
        <div className="inline-flex items-center justify-center gap-1.5">
          {isPrimary ? (
            <Edit3 className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878] shrink-0" />
          ) : isPrevious ? (
            <Lock className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3] shrink-0" />
          ) : null}
          <span>{title}</span>
        </div>
      </th>
    );
  };

  const totalColCount =
    4 + // ت، المادة، القرار/الإعفاء، الملاحظات
    1 + // الفصل الأول
    (showMidterm ? 1 : 0) +
    (showTerm2AndYearly ? 2 : 0) +
    (showFinalExamAndFinalScore ? 2 : 0) +
    (showSecondRound ? 2 : 0);

  const isGeneralExempt = !!studentEval?.isGeneralExempt;
  const isComplete1stRound = !!studentEval?.isComplete1stRound;
  const status1st = studentEval ? (studentEval.status1stRound || studentEval.statusBeforeSecondRound) : undefined;
  const failedCountAfterPrimaryAssistance = studentEval?.failedCountAfterPrimaryAssistance ?? 0;
  const maxFailedSubjectsAllowed = decisionSettings?.maxFailedSubjectsAllowed ?? 4;

  return (
    <div className="w-full">
      <div className="overflow-x-auto rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] shadow-sm dark:shadow-none">
        <table className="w-full min-w-[780px] border-separate border-spacing-0 text-right select-none [&>tbody>tr:last-child>td]:border-b-0">
          <thead>
            <tr className="text-xs font-extrabold text-[#1E293B] dark:text-[#FFFFFF]">
              {/* ت (مثبت في أقصى اليمين بعرض تلقائي مناسب للمحتوى) */}
              <th
                ref={indexHeaderRef}
                className="sticky right-0 z-30 w-[1%] whitespace-nowrap px-2.5 py-3.5 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#F1F5FA] dark:bg-[#151515]"
              >
                ت
              </th>

              {/* المادة (مثبت بجانب التسلسل بعرض تلقائي مناسب لأطول مادة) */}
              <th
                style={{ right: `${indexColWidth}px` }}
                className="sticky z-30 w-[1%] whitespace-nowrap px-3.5 py-3.5 text-center border-b border-l-2 border-[#DCE3ED] border-l-[#CBD5E1] dark:border-[#242424] dark:border-l-[#242424] bg-[#F1F5FA] dark:bg-[#151515] shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)] dark:shadow-[-4px_0_8px_-3px_rgba(0,0,0,0.65)]"
              >
                <div className="inline-flex items-center justify-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[#475569] dark:text-[#A3A3A3] shrink-0" />
                  <span>المادة</span>
                </div>
              </th>

              {/* درجة الفصل الأول */}
              {renderStageHeader('term1Score', 'درجة الفصل الأول')}

              {/* درجة نصف السنة */}
              {showMidterm && renderStageHeader('midtermScore', 'درجة نصف السنة')}

              {/* درجة الفصل الثاني */}
              {showTerm2AndYearly && renderStageHeader('term2Score', 'درجة الفصل الثاني')}

              {/* معدل السعي السنوي */}
              {showTerm2AndYearly && (
                <th className="min-w-[130px] px-3 py-3.5 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#FEF6E0] dark:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] font-extrabold whitespace-nowrap">
                  معدل السعي السنوي
                </th>
              )}

              {/* درجة الامتحان النهائي / الوزاري */}
              {showFinalExamAndFinalScore &&
                renderStageHeader('finalExamScore', isFinalClass ? 'درجة الامتحان الوزاري' : 'درجة الامتحان النهائي')}

              {/* الدرجة النهائية */}
              {showFinalExamAndFinalScore && (
                <th className="min-w-[120px] px-3 py-3.5 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#ECFDF5] dark:bg-[#151515] text-[#1E293B] dark:text-[#00D878] font-extrabold whitespace-nowrap">
                  <div className="flex flex-col items-center">
                    <span>الدرجة النهائية</span>
                    <span className="text-[10px] text-[#475569] dark:text-[#A3A3A3] font-normal">
                      {isFinalClass ? '(تساوي الامتحان الوزاري)' : '(محسوبة تلقائياً ÷2)'}
                    </span>
                  </div>
                </th>
              )}

              {/* درجة الإكمال (الدور الثاني) */}
              {showSecondRound && renderStageHeader('secondRoundScore', 'درجة الإكمال')}

              {/* الدرجة النهائية بعد الإكمال */}
              {showSecondRound && (
                <th className="min-w-[130px] px-3 py-3.5 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#ECFDF5] dark:bg-[#151515] text-[#1E293B] dark:text-[#00D878] font-extrabold whitespace-nowrap">
                  النهائية بعد الإكمال
                </th>
              )}

              {/* القرار / الإعفاء */}
              <th className="min-w-[125px] px-3 py-3.5 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#F1F5FA] dark:bg-[#151515] whitespace-nowrap">
                <div className="inline-flex items-center justify-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-[#475569] dark:text-[#A3A3A3] shrink-0" />
                  <span>القرار / الإعفاء</span>
                </div>
              </th>

              {/* الملاحظات */}
              <th className="min-w-[155px] px-3 py-3.5 text-center border-b border-[#DCE3ED] dark:border-[#242424] bg-[#F1F5FA] dark:bg-[#151515] whitespace-nowrap">
                <div className="inline-flex items-center justify-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-[#475569] dark:text-[#A3A3A3] shrink-0" />
                  <span>الملاحظات</span>
                </div>
              </th>
            </tr>
          </thead>

          <tbody>
            {subjects.length === 0 ? (
              <tr>
                <td
                  colSpan={totalColCount}
                  className="py-10 text-center text-sm font-medium text-[#64748B] dark:text-[#A3A3A3] bg-white dark:bg-[#0D0D0D]"
                >
                  لا توجد مواد دراسية مسجلة لهذا الصف.
                </td>
              </tr>
            ) : (
              subjects.map((subject, sIdx) => {
                const isRowActive = activeCell?.subjectIndex === sIdx;
                const isRowSaved = savedCellFlash?.subjectId === subject.id;
                const r1GrantKey = `${academicYearId}_${classId}_${sectionId}_${student.id}_${subject.id}_round1`;
                const r2GrantKey = `${academicYearId}_${classId}_${sectionId}_${student.id}_${subject.id}_round2`;
                const appliedGradeEntryAssistance = gradeEntryAssistanceMap
                  ? (gradeEntryAssistanceMap[`${student.id}_${subject.id}`] ?? 0)
                  : 0;

                return (
                  <StudentGradeTableRow
                    key={subject.id}
                    subject={subject}
                    sIdx={sIdx}
                    gradeRecord={studentGradesBySubject[subject.id]}
                    subEval={studentEval?.subjects[subject.id]}
                    isGeneralExempt={isGeneralExempt}
                    isComplete1stRound={isComplete1stRound}
                    status1st={status1st}
                    failedCountAfterPrimaryAssistance={failedCountAfterPrimaryAssistance}
                    hasStudentEval={!!studentEval}
                    maxFailedSubjectsAllowed={maxFailedSubjectsAllowed}
                    studentNotes={student.notes}
                    r1Grant={decisionGrants[r1GrantKey]}
                    r2Grant={decisionGrants[r2GrantKey]}
                    appliedGradeEntryAssistance={appliedGradeEntryAssistance}
                    activeField={isRowActive ? activeCell.field : null}
                    savedField={isRowSaved ? savedCellFlash.field : null}
                    inputValue={isRowActive ? inputValue : ''}
                    inputError={isRowActive ? inputError : null}
                    inputRef={inputRef}
                    indexColWidth={indexColWidth}
                    currentStage={currentStage}
                    numeralStyle={settings.numeralStyle}
                    roundingRule={settings.roundingRule}
                    isFinalClass={isFinalClass}
                    isReadOnly={isReadOnly}
                    showMidterm={showMidterm}
                    showTerm2AndYearly={showTerm2AndYearly}
                    showFinalExamAndFinalScore={showFinalExamAndFinalScore}
                    showSecondRound={showSecondRound}
                    onStartEdit={stableStartEdit}
                    onInputChange={stableInputChange}
                    onKeyDown={stableKeyDown}
                    onBlur={stableBlur}
                  />
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Safeguarding confirmation modal for previous term edits */}
      {pendingConfirmation && (
        <EditConfirmationModal
          isOpen={true}
          studentName={student.name}
          fieldArabic={pendingConfirmation.fieldArabic}
          currentValue={pendingConfirmation.currentValue}
          newValue={pendingConfirmation.proposedNewValue}
          onConfirm={() => {
            const targetIdx = pendingConfirmation.subjectIndex;
            const targetField = pendingConfirmation.field;
            setPendingConfirmation(null);
            startEditing(targetIdx, targetField, true);
          }}
          onCancel={() => setPendingConfirmation(null)}
        />
      )}
    </div>
  );
};
