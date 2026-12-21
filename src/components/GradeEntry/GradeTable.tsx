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
import { formatDisplayNumber, formatNumeralString } from '../../utils/numberFormat';
import { authService } from '../../services/auth';
import { EditConfirmationModal } from './EditConfirmationModal';
import { StudentStatusBadge } from '../Common/StudentStatusBadge';
import { Check, AlertCircle, Lock, Edit3, MoveHorizontal, RotateCcw } from 'lucide-react';

interface GradeTableProps {
  students: Student[];
  grades: Record<string, GradeRecord>;
  currentStage: GradeStage;
  maxScore: number;
  settings: AppSettings;
  searchQuery: string;
  academicYearId?: string;
  classId?: string;
  sectionId?: string;
  subjectId?: string;
  classSubjects?: Subject[];
  studentModeSubjectLabel?: string;
  studentModeShowHeader?: boolean;
  isFinalClass?: boolean;
  gradeEntryAssistanceMap?: Record<string, number>;
  onSaveGrade: (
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

export type ColumnKey =
  | 'index'
  | 'studentName'
  | 'term1'
  | 'midterm'
  | 'term2'
  | 'termYearly'
  | 'finalExam'
  | 'finalScore'
  | 'secondRound'
  | 'secondRoundFinal'
  | 'notes';

export interface ColumnWidths {
  index: number;
  studentName: number;
  term1: number;
  midterm: number;
  term2: number;
  termYearly: number;
  finalExam: number;
  finalScore: number;
  secondRound: number;
  secondRoundFinal: number;
  notes: number;
}

export const DEFAULT_COLUMN_WIDTHS: ColumnWidths = {
  index: 40,
  studentName: 220,
  term1: 140,
  midterm: 140,
  term2: 140,
  termYearly: 150,
  finalExam: 150,
  finalScore: 150,
  secondRound: 140,
  secondRoundFinal: 150,
  notes: 180,
};

const COLUMN_LIMITS: Record<ColumnKey, { min: number; max: number }> = {
  index: { min: 36, max: 88 },
  studentName: { min: 175, max: 390 },
  term1: { min: 110, max: 280 },
  midterm: { min: 110, max: 280 },
  term2: { min: 110, max: 280 },
  termYearly: { min: 120, max: 290 },
  finalExam: { min: 120, max: 290 },
  finalScore: { min: 120, max: 290 },
  secondRound: { min: 110, max: 280 },
  secondRoundFinal: { min: 120, max: 290 },
  notes: { min: 120, max: 400 },
};

const measureTextPx = (
  ctx: CanvasRenderingContext2D | null,
  text: string,
  font: string,
  fallbackAvgCharPx: number
): number => {
  if (!text) return 0;
  if (ctx) {
    ctx.font = font;
    return ctx.measureText(text).width;
  }
  return text.length * fallbackAvgCharPx;
};

interface PendingConfirmation {
  student: Student;
  field: EditableField;
  fieldArabic: string;
  currentValue: number | null;
  proposedNewValue: number | null;
}

const getStageOrderForField = (field: EditableField): number => {
  switch (field) {
    case 'term1Score':
      return 1;
    case 'midtermScore':
      return 2;
    case 'term2Score':
      return 3;
    case 'finalExamScore':
      return 4;
    case 'secondRoundScore':
      return 5;
  }
};

const getCurrentStageOrder = (stage: GradeStage): number => {
  switch (stage) {
    case 'term1':
      return 1;
    case 'midterm':
      return 2;
    case 'term2':
      return 3;
    case 'final':
      return 4;
    case 'second_round':
      return 5;
  }
};

const FIELD_TO_WIDTH_KEY: Record<EditableField, ColumnKey> = {
  term1Score: 'term1',
  midtermScore: 'midterm',
  term2Score: 'term2',
  finalExamScore: 'finalExam',
  secondRoundScore: 'secondRound',
};

interface GradeTableRowProps {
  student: Student;
  sIdx: number;
  gradeRecord: GradeRecord | undefined;
  evalData: StudentComprehensiveEvaluation | undefined;
  r1Grant: DecisionGrantRecord | undefined;
  r2Grant: DecisionGrantRecord | undefined;
  appliedGradeEntryAssistance: number;
  activeField: EditableField | null;
  savedField: EditableField | null;
  inputValue: string;
  inputError: string | null;
  inputRef: React.RefObject<HTMLInputElement | null>;
  colWidths: ColumnWidths;
  stickyIndexWidth: number;
  currentStage: GradeStage;
  maxScore: number;
  numeralStyle: AppSettings['numeralStyle'];
  passScoreDefault: number;
  roundingRule: AppSettings['roundingRule'];
  isFinalClass: boolean;
  isReadOnly: boolean;
  subjectId: string | undefined;
  studentModeSubjectLabel: string | undefined;
  maxFailedSubjectsAllowed: number;
  onStartEdit: (studentIndex: number, field: EditableField) => void;
  onInputChange: (value: string) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onBlur: () => void;
}

const GradeTableRow: React.FC<GradeTableRowProps> = React.memo(({
  student,
  sIdx,
  gradeRecord,
  evalData,
  r1Grant,
  r2Grant,
  appliedGradeEntryAssistance,
  activeField,
  savedField,
  inputValue,
  inputError,
  inputRef,
  colWidths,
  stickyIndexWidth,
  currentStage,
  maxScore,
  numeralStyle,
  passScoreDefault,
  roundingRule,
  isFinalClass,
  isReadOnly,
  subjectId,
  studentModeSubjectLabel,
  maxFailedSubjectsAllowed,
  onStartEdit,
  onInputChange,
  onKeyDown,
  onBlur,
}) => {
  const isGeneralExempt = !!evalData?.isGeneralExempt;
  const subEval = subjectId ? evalData?.subjects[subjectId] : undefined;
  const isIndividualExempt = !!subEval?.isIndividualExempt;
  const isExempt = isGeneralExempt || isIndividualExempt;
  const notesInfo = isGeneralExempt
    ? { text: 'معفى عام', isExempt: true }
    : isIndividualExempt
    ? { text: 'معفى', isExempt: true }
    : { text: student.notes || '', isExempt: false };

  const currentOrder = getCurrentStageOrder(currentStage);

  const getMakeUpEligibility = (): { eligible: boolean; reason: string } => {
    if (!evalData) {
      return { eligible: false, reason: 'مغلق: بيانات التقييم غير متوفرة بعد' };
    }
    if (evalData.isGeneralExempt) {
      return { eligible: false, reason: 'مغلق: الطالب مشمول بالإعفاء العام' };
    }
    if (subEval?.isIndividualExempt) {
      return { eligible: false, reason: 'مغلق: الطالب معفى فردياً في هذه المادة' };
    }
    const status1st = evalData.status1stRound || evalData.statusBeforeSecondRound;
    if (!evalData.isComplete1stRound || status1st === 'غير مكتمل') {
      return { eligible: false, reason: 'مغلق: لا يمكن رصد الدور الثاني قبل اكتمال درجات الدور الأول لجميع المواد' };
    }
    if (subEval?.termYearlyScore === null || subEval?.finalExamScore === null || subEval?.rawFinalScore === null) {
      return { eligible: false, reason: 'مغلق: درجات السعي والامتحان النهائي لهذه المادة غير مكتملة' };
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
    if (status1st === 'راسب' || evalData.failedCountAfterPrimaryAssistance >= maxFailedSubjectsAllowed) {
      return {
        eligible: false,
        reason: `مغلق: الطالب راسب بحد الرسوب (${evalData.failedCountAfterPrimaryAssistance} مواد راسبة، والحد الأقصى للإكمال أقل من ${maxFailedSubjectsAllowed} مواد)`,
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

  const renderScoreCell = (field: EditableField, fieldArabic: string, isPrimaryForStage: boolean) => {
    const score = gradeRecord ? gradeRecord[field] : null;
    const isEditing = activeField === field;
    const isSaved = savedField === field;
    const isPrevious = getStageOrderForField(field) < currentOrder;
    const widthKey = FIELD_TO_WIDTH_KEY[field];
    const cellWidthStyle = {
      width: `${colWidths[widthKey]}px`,
      minWidth: `${colWidths[widthKey]}px`,
      maxWidth: `${colWidths[widthKey]}px`,
    };

    if (field === 'finalExamScore' && isExempt) {
      const labelText = isGeneralExempt ? 'إعفاء عام' : 'معفى';
      return (
        <td
          key={field}
          data-col={widthKey}
          style={cellWidthStyle}
          className={`p-2 text-center font-sans text-xs border-b border-l border-[#DCE3ED] dark:border-[#242424] select-none cursor-not-allowed ${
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
          <div className="flex items-center justify-center gap-1.5 font-bold">
            <Lock className={`w-3.5 h-3.5 shrink-0 ${isGeneralExempt ? 'text-[#059669] dark:text-[#00D878]' : 'text-[#3156C9] dark:text-[#A3A3A3]'}`} />
            <span className="font-black text-xs">{labelText}</span>
          </div>
        </td>
      );
    }

    if (isEditing) {
      return (
        <td
          key={field}
          style={cellWidthStyle}
          className="p-1 bg-[#2785F5]/10 dark:bg-[#00D878]/10 ring-2 ring-[#2785F5] dark:ring-[#00D878] relative z-[15] border-b border-l border-[#DCE3ED] dark:border-[#242424]"
        >
          <div className="relative">
            <input
              ref={inputRef}
              type="text"
              readOnly={isReadOnly}
              disabled={isReadOnly}
              value={inputValue}
              onChange={(e) => {
                if (isReadOnly) return;
                onInputChange(e.target.value);
              }}
              onKeyDown={onKeyDown}
              onBlur={onBlur}
              className="w-full h-10 px-3 text-center font-mono tabular-nums text-base font-bold bg-white dark:bg-[#080808] border border-[#2785F5] dark:border-[#00D878] rounded-lg text-[#1E293B] dark:text-[#FFFFFF] focus:outline-hidden"
              placeholder={`0 - ${maxScore}`}
              dir="ltr"
            />
            {inputError && (
              <div className="absolute top-full right-0 mt-1 z-30 bg-[#E35D6A]/15 dark:bg-[#0D0D0D] backdrop-blur-xs text-[#C83D4B] dark:text-[#E35D6A] text-xs px-2.5 py-1.5 rounded-lg border border-[#E35D6A]/40 shadow-xl whitespace-nowrap flex items-center gap-1.5 animate-in fade-in">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{inputError}</span>
              </div>
            )}
          </div>
        </td>
      );
    }

    if (field === 'secondRoundScore') {
      const eligibility = getMakeUpEligibility();
      if (!eligibility.eligible) {
        return (
          <td
            key={field}
            data-col={widthKey}
            style={cellWidthStyle}
            className="p-2 text-center font-mono text-xs border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] text-[#64748B] dark:text-[#A3A3A3] select-none cursor-not-allowed"
            title={eligibility.reason}
          >
            <div className="flex items-center justify-center gap-1.5 opacity-80">
              <Lock className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3] shrink-0" />
              <span className="text-[11px] font-sans truncate max-w-[110px]">
                {eligibility.reason.replace('مغلق: ', '')}
              </span>
            </div>
          </td>
        );
      }
    }

    const isEmpty = score === null || score === undefined;
    return (
      <td
        key={field}
        data-col={widthKey}
        data-empty={isEmpty ? 'true' : undefined}
        style={cellWidthStyle}
        onClick={() => onStartEdit(sIdx, field)}
        className={`p-2.5 text-center font-mono tabular-nums text-sm transition-all duration-150 cursor-pointer select-none relative group border-b border-l border-[#DCE3ED] dark:border-[#242424] ${
          isEmpty
            ? 'bg-[#E35D6A]/10 dark:bg-[#0D0D0D] text-[#C83D4B] dark:text-[#E35D6A] hover:bg-[#E35D6A]/18 dark:hover:bg-[#151515] font-semibold'
            : isPrimaryForStage
            ? 'bg-white dark:bg-[#0D0D0D] hover:bg-[#3156C9]/[0.06] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] font-bold'
            : isPrevious
            ? 'bg-[#F8FAFC] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] font-bold'
            : 'bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] font-bold'
        }`}
        title={
          isEmpty
            ? `الدرجة غير مدخلة بعد (انقر للإدخال)`
            : isPrevious
            ? `درجة سابقة (${fieldArabic}): ${score} (انقر للتعديل مع حماية السجلات)`
            : `انقر للتعديل (${fieldArabic})`
        }
      >
        <div className="flex items-center justify-center gap-1.5">
          {isSaved ? (
            <span className="flex items-center gap-1 text-[#059669] dark:text-[#00D878] text-xs font-bold">
              <Check className="w-4 h-4" />
              <span>{formatScore(score, numeralStyle)}</span>
            </span>
          ) : isEmpty ? (
            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-[#E35D6A]/15 text-[#C83D4B] dark:text-[#E35D6A] border border-[#E35D6A]/30">
              غير مدخلة
            </span>
          ) : (
            <span className="text-base tracking-wide">{formatScore(score, numeralStyle)}</span>
          )}
          {isPrevious && !isEmpty && (
            <Lock className="w-3 h-3 text-[#64748B] dark:text-[#A3A3A3] opacity-60 group-hover:opacity-100" />
          )}
          {isPrimaryForStage && (
            <Edit3 className="w-3 h-3 text-[#3156C9] dark:text-[#00D878] opacity-0 group-hover:opacity-100 transition-opacity" />
          )}
        </div>
      </td>
    );
  };

  const renderComputedCell = (
    score: number | null | undefined,
    label: string,
    keySuffix: string,
    widthKey: ColumnKey,
    rowIndividualExempt?: boolean,
    decisionGrantInfo?: { originalScore: number; scoreAfterDecision: number; isGranted: boolean },
    rowGeneralExempt?: boolean
  ) => {
    const isMissing = score === null || score === undefined;
    const cellWidthStyle = {
      width: `${colWidths[widthKey]}px`,
      minWidth: `${colWidths[widthKey]}px`,
      maxWidth: `${colWidths[widthKey]}px`,
    };

    if (rowGeneralExempt) {
      return (
        <td
          key={keySuffix}
          data-col={widthKey}
          style={cellWidthStyle}
          className="p-2.5 text-center font-sans text-xs font-black border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#10B981]/10 dark:bg-[#080808] text-[#059669] dark:text-[#00D878]"
          title="معفى عام (لا يتطلب امتحاناً نهائياً)"
        >
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-[#10B981]/15 text-[#059669] dark:text-[#00D878] border border-[#10B981]/30 dark:border-[#00D878]/30">
            إعفاء عام
          </span>
        </td>
      );
    }
    if (rowIndividualExempt) {
      return (
        <td
          key={keySuffix}
          data-col={widthKey}
          style={cellWidthStyle}
          className="p-2.5 text-center font-sans text-xs font-black border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#2785F5]/10 dark:bg-[#080808] text-[#3156C9] dark:text-[#A3A3A3]"
          title="معفى فردي في هذه المادة (لا يتطلب امتحاناً نهائياً)"
        >
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-[#2785F5]/15 dark:bg-[#151515] text-[#3156C9] dark:text-[#FFFFFF] border border-[#2785F5]/30 dark:border-[#242424]">
            معفى
          </span>
        </td>
      );
    }

    const colorClasses = isMissing
      ? 'bg-[#D69B42]/10 dark:bg-[#080808] text-[#B45309] dark:text-[#D69B42]'
      : (decisionGrantInfo?.isGranted ? decisionGrantInfo.scoreAfterDecision : (score ?? 0)) >= passScoreDefault
      ? 'bg-[#10B981]/10 dark:bg-[#080808] text-[#059669] dark:text-[#00D878]'
      : 'bg-[#E35D6A]/10 dark:bg-[#080808] text-[#C83D4B] dark:text-[#E35D6A]';
    const effectiveScore = decisionGrantInfo?.isGranted ? decisionGrantInfo.scoreAfterDecision : score;
    const isMissingEffective = effectiveScore === null || effectiveScore === undefined;

    return (
      <td
        key={keySuffix}
        data-col={widthKey}
        data-empty={isMissingEffective ? 'true' : undefined}
        style={cellWidthStyle}
        className={`p-2.5 text-center font-mono tabular-nums text-sm font-bold border-b border-l border-[#DCE3ED] dark:border-[#242424] ${colorClasses}`}
        title={
          isMissingEffective
            ? `في انتظار اكتمال الدرجات لحساب ${label}`
            : decisionGrantInfo?.isGranted
            ? `${label}: ${effectiveScore} (بعد القرار الوزاري، الأصلية: ${decisionGrantInfo.originalScore})`
            : `${label}: ${score}`
        }
      >
        {isMissingEffective ? (
          <span className="text-xs text-[#B45309] dark:text-[#D69B42] font-sans">— ناقصة —</span>
        ) : decisionGrantInfo?.isGranted && decisionGrantInfo.originalScore !== effectiveScore ? (
          <div className="relative w-full h-full flex items-center justify-center min-h-[28px]">
            <span className="text-base font-black text-[#059669] dark:text-[#00D878] tracking-wide">
              {formatDisplayNumber(effectiveScore, numeralStyle)}
            </span>
            <span
              className="absolute text-[9px] text-[#C83D4B] dark:text-[#E35D6A] font-mono font-bold leading-none select-none bg-white dark:bg-[#0D0D0D] border border-[#E35D6A]/35 px-1 rounded"
              style={{ right: '5px', bottom: '3px' }}
              title={`الدرجة الأصلية قبل القرار: ${formatDisplayNumber(decisionGrantInfo.originalScore, numeralStyle)}`}
            >
              {formatDisplayNumber(decisionGrantInfo.originalScore, numeralStyle)}
            </span>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-1.5">
            <span className="text-base font-extrabold">{formatDisplayNumber(score, numeralStyle)}</span>
          </div>
        )}
      </td>
    );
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
        calculateFinalScore(baseYearly, gradeRecord?.finalExamScore ?? null, roundingRule, isFinalClass);

  const computedSecondRoundFinal =
    gradeRecord?.secondRoundFinalScore ??
    calculateSecondRoundFinalScore(baseYearly, gradeRecord?.secondRoundScore ?? null, roundingRule);

  const isR1Granted = !!(subEval?.primaryAssistanceApplied && subEval.primaryAssistanceApplied > 0) || !!r1Grant;
  const r1OriginalScore = subEval?.rawFinalScore ?? gradeRecord?.finalScore ?? null;
  const r1ScoreAfter = r1Grant ? r1Grant.finalScoreAfterDecision : (subEval?.finalScoreAfterPrimaryAssistance ?? computedFinal);
  const r1GrantInfo =
    isR1Granted && r1OriginalScore !== null
      ? { isGranted: true, originalScore: r1OriginalScore, scoreAfterDecision: r1ScoreAfter ?? computedFinal ?? 0 }
      : undefined;

  const isR2Granted = !!(subEval?.secondRoundAssistanceApplied && subEval.secondRoundAssistanceApplied > 0) || !!r2Grant;
  const r2OriginalScore = subEval?.secondRoundFinalScore ?? gradeRecord?.secondRoundFinalScore ?? null;
  const r2ScoreAfter = r2Grant ? r2Grant.finalScoreAfterDecision : (subEval?.finalScoreAfterSecondRoundAssistance ?? computedSecondRoundFinal);
  const r2GrantInfo =
    isR2Granted && r2OriginalScore !== null
      ? { isGranted: true, originalScore: r2OriginalScore, scoreAfterDecision: r2ScoreAfter ?? computedSecondRoundFinal ?? 0 }
      : undefined;

  return (
    <tr
      className={`hover:bg-[#3156C9]/[0.04] dark:hover:bg-[#151515] transition-colors group ${
        isGeneralExempt ? 'bg-[#10B981]/[0.04] hover:bg-[#10B981]/[0.08] dark:bg-[#0D0D0D] dark:hover:bg-[#151515]' : ''
      }`}
    >
      <td
        style={{
          position: 'sticky',
          right: 0,
          width: `${colWidths.index}px`,
          minWidth: `${colWidths.index}px`,
          maxWidth: `${colWidths.index}px`,
        }}
        className="px-2.5 py-2.5 text-center text-xs text-[#64748B] dark:text-[#A3A3A3] font-mono tabular-nums border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] group-hover:bg-[#F4F6FA] dark:group-hover:bg-[#151515] z-[25] transition-colors whitespace-nowrap"
      >
        {formatDisplayNumber(sIdx + 1, numeralStyle)}
      </td>

      <td
        style={{
          position: 'sticky',
          right: `${stickyIndexWidth}px`,
          width: `${colWidths.studentName}px`,
          minWidth: `${colWidths.studentName}px`,
          maxWidth: `${colWidths.studentName}px`,
        }}
        className="px-2.5 py-2.5 border-b border-l-2 border-l-[#DCE3ED] dark:border-l-[#242424] border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] group-hover:bg-[#F4F6FA] dark:group-hover:bg-[#151515] z-[25] shadow-[-4px_0_10px_-4px_rgba(15,23,42,0.12)] dark:shadow-[-4px_0_10px_-2px_rgba(0,0,0,0.65)] transition-colors overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 min-w-0 overflow-hidden">
          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
            <span
              className="font-bold text-[#1E293B] dark:text-[#FFFFFF] text-sm group-hover:text-[#3156C9] dark:group-hover:text-[#00D878] transition-colors truncate min-w-0"
              title={studentModeSubjectLabel || student.name}
            >
              {studentModeSubjectLabel || student.name}
            </span>
            <StudentStatusBadge status={student.status} />
            {isGeneralExempt && (
              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#10B981]/10 text-[#059669] dark:text-[#00D878] border border-[#10B981]/30 dark:border-[#00D878]/30 shrink-0">
                إعفاء عام
              </span>
            )}
          </div>
          <span
            className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] font-mono shrink-0"
            title={`رقم القيد: ${formatNumeralString(String(student.registrationNumber || student.seatNumber), numeralStyle)}`}
          >
            {student.registrationNumber
              ? `قيد: ${formatNumeralString(student.registrationNumber, numeralStyle)}`
              : `#${formatDisplayNumber(student.seatNumber, numeralStyle)}`}
          </span>
        </div>
      </td>

      {renderScoreCell('term1Score', 'درجة الفصل الأول', currentStage === 'term1')}

      {(currentStage === 'midterm' || currentStage === 'term2' || currentStage === 'final' || currentStage === 'second_round') &&
        renderScoreCell('midtermScore', 'درجة نصف السنة', currentStage === 'midterm')}

      {(currentStage === 'term2' || currentStage === 'final' || currentStage === 'second_round') &&
        renderScoreCell('term2Score', 'درجة الفصل الثاني', currentStage === 'term2')}

      {(currentStage === 'term2' || currentStage === 'final' || currentStage === 'second_round') &&
        renderComputedCell(computedYearly, 'درجة السعي السنوي', `yearly_${student.id}`, 'termYearly')}

      {(currentStage === 'final' || currentStage === 'second_round') &&
        renderScoreCell('finalExamScore', 'درجة الامتحان النهائي', currentStage === 'final')}

      {(currentStage === 'final' || currentStage === 'second_round') &&
        renderComputedCell(
          computedFinal,
          'الدرجة النهائية',
          `final_${student.id}`,
          'finalScore',
          isIndividualExempt,
          r1GrantInfo,
          isGeneralExempt
        )}

      {currentStage === 'second_round' &&
        renderScoreCell('secondRoundScore', 'درجة الإكمال', true)}

      {currentStage === 'second_round' &&
        renderComputedCell(
          computedSecondRoundFinal,
          'الدرجة النهائية بعد الإكمال',
          `second_final_${student.id}`,
          'secondRoundFinal',
          false,
          r2GrantInfo
        )}

      <td
        style={{ minWidth: `${colWidths.notes}px` }}
        className="p-2.5 text-center text-xs border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] overflow-hidden"
      >
        {notesInfo.isExempt ? (
          <span
            className="font-bold text-[#059669] dark:text-[#00D878] text-xs px-2 py-1 rounded bg-[#10B981]/10 border border-[#10B981]/30 dark:border-[#00D878]/30 inline-block truncate max-w-full"
            title={notesInfo.text}
          >
            {notesInfo.text}
          </span>
        ) : notesInfo.text ? (
          <span className="text-[#475569] dark:text-[#A3A3A3] text-xs font-sans truncate block" title={notesInfo.text}>
            {notesInfo.text}
          </span>
        ) : (
          <span className="text-[#64748B] dark:text-[#A3A3A3] font-mono">—</span>
        )}
      </td>
    </tr>
  );
});

export const GradeTable: React.FC<GradeTableProps> = ({
  students,
  grades,
  currentStage,
  maxScore,
  settings,
  searchQuery,
  academicYearId,
  classId,
  sectionId,
  subjectId,
  classSubjects,
  studentModeSubjectLabel,
  studentModeShowHeader = true,
  isFinalClass = false,
  gradeEntryAssistanceMap,
  onSaveGrade,
}) => {
  // Filter students based on search query without breaking seat numbers or sorting
  const filteredStudents = useMemo(() => {
    if (!searchQuery.trim()) return students;
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => s.name.toLowerCase().includes(q));
  }, [students, searchQuery]);

  // Memoized map of grades for current subject by studentId for O(1) instant access
  const currentSubjectGradesByStudentId = useMemo(() => {
    const map: Record<string, GradeRecord> = {};
    if (!academicYearId || !classId || sectionId === undefined || !subjectId) return map;

    students.forEach((student) => {
      const key = buildGradeKey(academicYearId, classId, sectionId, subjectId, student.id);
      if (grades[key]) {
        map[student.id] = grades[key];
      }
    });
    return map;
  }, [students, grades, academicYearId, classId, sectionId, subjectId]);

  // Decision settings for this academic year
  const decisionSettings = useMemo(() => {
    if (!academicYearId) return null;
    return db.getDecisionSettings(academicYearId);
  }, [academicYearId]);

  // Exemption settings for the selected academic year
  const exemptionSettings = useMemo(() => {
    return academicYearId ? db.getExemptionSettings(academicYearId) : undefined;
  }, [academicYearId]);

  const decisionGrants = db.getDecisionGrants();

  // Per-student evaluation cache: only re-evaluate the student(s) whose grade records actually changed.
  const evalCacheRef = useRef<{
    decisionSettings: typeof decisionSettings;
    exemptionSettings: typeof exemptionSettings;
    classSubjects: typeof classSubjects;
    roundingRule: AppSettings['roundingRule'];
    isFinalClass: boolean;
    academicYearId: string | undefined;
    classId: string | undefined;
    sectionId: string | undefined;
    decisionGrantsRef: typeof decisionGrants;
    entries: Map<
      string,
      {
        studentRef: Student;
        gradeRefs: (GradeRecord | undefined)[];
        evalData: StudentComprehensiveEvaluation;
      }
    >;
  }>({
    decisionSettings: null,
    exemptionSettings: undefined,
    classSubjects: undefined,
    roundingRule: settings.roundingRule,
    isFinalClass,
    academicYearId,
    classId,
    sectionId,
    decisionGrantsRef: decisionGrants,
    entries: new Map(),
  });

  // Compute evaluations for make-up eligibility & status with per-student reference caching
  const studentsEvaluations = useMemo(() => {
    if (!academicYearId || !classId || sectionId === undefined || !classSubjects || classSubjects.length === 0 || !decisionSettings) {
      return {};
    }
    const cache = evalCacheRef.current;
    if (
      cache.decisionSettings !== decisionSettings ||
      cache.exemptionSettings !== exemptionSettings ||
      cache.classSubjects !== classSubjects ||
      cache.roundingRule !== settings.roundingRule ||
      cache.isFinalClass !== isFinalClass ||
      cache.academicYearId !== academicYearId ||
      cache.classId !== classId ||
      cache.sectionId !== sectionId ||
      cache.decisionGrantsRef !== decisionGrants
    ) {
      cache.entries.clear();
      cache.decisionSettings = decisionSettings;
      cache.exemptionSettings = exemptionSettings;
      cache.classSubjects = classSubjects;
      cache.roundingRule = settings.roundingRule;
      cache.isFinalClass = isFinalClass;
      cache.academicYearId = academicYearId;
      cache.classId = classId;
      cache.sectionId = sectionId;
      cache.decisionGrantsRef = decisionGrants;
    }

    const map: Record<string, StudentComprehensiveEvaluation> = {};
    students.forEach((student) => {
      const gradeRefs: (GradeRecord | undefined)[] = new Array(classSubjects.length);
      for (let i = 0; i < classSubjects.length; i++) {
        const k = buildGradeKey(academicYearId, classId, sectionId, classSubjects[i].id, student.id);
        gradeRefs[i] = grades[k];
      }

      const cached = cache.entries.get(student.id);
      if (
        cached &&
        cached.studentRef === student &&
        cached.gradeRefs.length === gradeRefs.length &&
        gradeRefs.every((ref, idx) => ref === cached.gradeRefs[idx])
      ) {
        map[student.id] = cached.evalData;
        return;
      }

      const studentGradesBySubject: Record<string, GradeRecord | undefined> = {};
      for (let i = 0; i < classSubjects.length; i++) {
        studentGradesBySubject[classSubjects[i].id] = gradeRefs[i];
      }

      const evalData = evaluateStudentAcademicYearDecisions(
        student,
        classSubjects,
        studentGradesBySubject,
        decisionSettings,
        settings.roundingRule,
        decisionGrants,
        exemptionSettings,
        isFinalClass
      );
      cache.entries.set(student.id, { studentRef: student, gradeRefs, evalData });
      map[student.id] = evalData;
    });
    return map;
  }, [students, academicYearId, classId, sectionId, classSubjects, grades, decisionSettings, settings.roundingRule, exemptionSettings, isFinalClass, decisionGrants]);

  // Primitive signature so auto-fit canvas measurements skip normal grade edits that don't alter exemptions
  const generalExemptSignature = useMemo(() => {
    let sig = '';
    for (let i = 0; i < students.length; i++) {
      const id = students[i].id;
      if (studentsEvaluations[id]?.isGeneralExempt) {
        sig += id + ',';
      }
    }
    return sig;
  }, [students, studentsEvaluations]);

  // Determine make-up eligibility for this subject
  const getSubjectMakeUpEligibility = useCallback((studentId: string): { eligible: boolean; reason: string } => {
    const evalData = studentsEvaluations[studentId];
    if (!evalData) {
      return { eligible: false, reason: 'مغلق: بيانات التقييم غير متوفرة بعد' };
    }
    if (evalData.isGeneralExempt) {
      return { eligible: false, reason: 'مغلق: الطالب مشمول بالإعفاء العام' };
    }
    const subEval = subjectId ? evalData.subjects[subjectId] : undefined;
    if (subEval?.isIndividualExempt) {
      return { eligible: false, reason: 'مغلق: الطالب معفى فردياً في هذه المادة' };
    }

    const status1st = evalData.status1stRound || evalData.statusBeforeSecondRound;

    // 1. فحص اكتمال درجات الدور الأول للطالب والمادة
    if (!evalData.isComplete1stRound || status1st === 'غير مكتمل') {
      return { eligible: false, reason: 'مغلق: لا يمكن رصد الدور الثاني قبل اكتمال درجات الدور الأول لجميع المواد' };
    }
    if (subEval?.termYearlyScore === null || subEval?.finalExamScore === null || subEval?.rawFinalScore === null) {
      return { eligible: false, reason: 'مغلق: درجات السعي والامتحان النهائي لهذه المادة غير مكتملة' };
    }

    // 2. فحص النجاح في الدور الأول
    if (status1st === 'ناجح' || status1st === 'ناجح — إعفاء عام') {
      return { eligible: false, reason: 'مغلق: الطالب ناجح في الدور الأول' };
    }
    if (subEval && subEval.passed1stRound) {
      return {
        eligible: false,
        reason: `مغلق: الطالب ناجح في هذه المادة في الدور الأول (${subEval.finalScoreAfterPrimaryAssistance ?? subEval.rawFinalScore})`,
      };
    }

    // 3. فحص ضوابط حد الرسوب المعتمدة في إعدادات الإدارة
    const maxFailedAllowed = decisionSettings?.maxFailedSubjectsAllowed ?? 4;
    if (status1st === 'راسب' || evalData.failedCountAfterPrimaryAssistance >= maxFailedAllowed) {
      return {
        eligible: false,
        reason: `مغلق: الطالب راسب بحد الرسوب (${evalData.failedCountAfterPrimaryAssistance} مواد راسبة، والحد الأقصى للإكمال أقل من ${maxFailedAllowed} مواد)`,
      };
    }

    // 4. التأكد من أهلية الإكمال
    if (status1st !== 'مكمّل') {
      return { eligible: false, reason: 'مغلق: الطالب غير مكمّل ولا يحق له أداء الدور الثاني' };
    }

    if (!subEval?.isMakeUpEligible) {
      return { eligible: false, reason: 'مغلق: هذه المادة غير مشمولة بالدور الثاني' };
    }

    return { eligible: true, reason: 'مؤهل لامتحان الدور الثاني (مكمّل في هذه المادة)' };
  }, [studentsEvaluations, subjectId, decisionSettings]);

  /**
   * Helper to check exemption status for student in the current subject context
   * using the centralized evaluations engine and academic year exemption settings
   */
  const getSubjectExemptionStatus = useCallback((student: Student): { isExempt: boolean; isGeneral: boolean; isIndividual: boolean } => {
    const evalData = studentsEvaluations[student.id];
    if (evalData?.isGeneralExempt) {
      return { isExempt: true, isGeneral: true, isIndividual: false };
    }
    const subEval = subjectId ? evalData?.subjects[subjectId] : undefined;
    if (subEval?.isIndividualExempt) {
      return { isExempt: true, isGeneral: false, isIndividual: true };
    }
    return { isExempt: false, isGeneral: false, isIndividual: false };
  }, [studentsEvaluations, subjectId]);

  /**
   * Helper to check if a student is exempt for finalExamScore in the current subject context
   */
  const isFinalExamScoreLocked = useCallback((student: Student): boolean => {
    return getSubjectExemptionStatus(student).isExempt;
  }, [getSubjectExemptionStatus]);

  const resizeStateRef = useRef<{
    colKey: ColumnKey;
    startX: number;
    startWidth: number;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const tableRef = useRef<HTMLTableElement | null>(null);
  const indexHeaderRef = useRef<HTMLTableCellElement | null>(null);
  const isSavingRef = useRef(false);

  // Column widths with localStorage persistence for score/notes columns;
  // index and studentName automatically fit active section content.
  const computeAutoFitWidths = useCallback((): { index: number; studentName: number } => {
    const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    const ctx = canvas ? canvas.getContext('2d') : null;
    const targetEl =
      tableRef.current ?? (typeof document !== 'undefined' ? document.body : null);
    const computedStyle =
      typeof window !== 'undefined' && targetEl
        ? window.getComputedStyle(targetEl)
        : null;
    const sansFontFamily =
      computedStyle?.fontFamily ||
      "'Almarai', 'Cairo', 'Tajawal', system-ui, -apple-system, sans-serif";
    const monoFontFamily =
      'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';

    // 1. Auto-fit index column ("ت" + actual serial numbers + comfortable padding)
    const maxIndexText = String(Math.max(1, students.length));
    const indexHeaderW = measureTextPx(ctx, 'ت', `700 12px ${sansFontFamily}`, 9);
    const indexDigitsW = measureTextPx(ctx, maxIndexText, `600 12px ${monoFontFamily}`, 8);
    // px-2.5 (20px) + small extra breathing room so numbers never touch borders
    const rawIndexWidth = Math.ceil(Math.max(indexHeaderW, indexDigitsW) + 28);
    const autoIndex = Math.max(
      COLUMN_LIMITS.index.min,
      Math.min(COLUMN_LIMITS.index.max, rawIndexWidth)
    );

    // 2. Auto-fit studentName column across students in current section (with min/max clamps)
    const headerLabel = studentModeSubjectLabel ? 'المادة' : 'اسم الطالب';
    const headerLabelW = measureTextPx(ctx, headerLabel, `700 12px ${sansFontFamily}`, 8);
    let maxRowWidth = headerLabelW + 76; // header text + px indicator + cell padding

    const generalExemptSet = new Set(generalExemptSignature ? generalExemptSignature.split(',').filter(Boolean) : []);
    students.forEach((stu) => {
      const displayLabel = studentModeSubjectLabel || stu.name;
      const nameW = measureTextPx(ctx, displayLabel, `700 14px ${sansFontFamily}`, 8.5);
      const regLabel = stu.registrationNumber
        ? `قيد: ${stu.registrationNumber}`
        : `#${stu.seatNumber}`;
      const regW = measureTextPx(ctx, regLabel, `400 11px ${monoFontFamily}`, 7);
      const hasStatusBadge = stu.status === 'affiliated';
      const hasExemptBadge = generalExemptSet.has(stu.id);
      const badgesW = (hasStatusBadge ? 54 : 0) + (hasExemptBadge ? 64 : 0);
      // Cell horizontal padding (20px) + flex gap between name & reg (12px) + subpixel margin (8px)
      const rowNeeded = nameW + badgesW + regW + 40;
      if (rowNeeded > maxRowWidth) {
        maxRowWidth = rowNeeded;
      }
    });

    const autoStudentName = Math.max(
      COLUMN_LIMITS.studentName.min,
      Math.min(COLUMN_LIMITS.studentName.max, Math.ceil(maxRowWidth))
    );

    return {
      index: autoIndex,
      studentName: autoStudentName,
    };
  }, [students, generalExemptSignature, studentModeSubjectLabel]);

  const [colWidths, setColWidths] = useState<ColumnWidths>(() => {
    const initialAuto = computeAutoFitWidths();
    try {
      const saved = localStorage.getItem('school_app_table_col_widths');
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_COLUMN_WIDTHS,
          ...parsed,
          index: initialAuto.index,
          studentName: initialAuto.studentName,
        };
      }
    } catch (e) {
      console.warn('Failed to load table column widths from localStorage', e);
    }
    return {
      ...DEFAULT_COLUMN_WIDTHS,
      index: initialAuto.index,
      studentName: initialAuto.studentName,
    };
  });

  const [stickyIndexWidth, setStickyIndexWidth] = useState<number>(colWidths.index);
  const [resizingCol, setResizingCol] = useState<ColumnKey | null>(null);

  // Active cell being edited: { studentIndex: number, field: EditableField }
  const [activeCell, setActiveCell] = useState<{ studentIndex: number; field: EditableField } | null>(null);
  const [inputValue, setInputValue] = useState<string>('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [savedCellFlash, setSavedCellFlash] = useState<{ studentId: string; field: EditableField } | null>(null);

  // Protection modal state for earlier term editing
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);

  // Recalculate auto-fit widths for index & studentName whenever class/section/students/fonts change
  useLayoutEffect(() => {
    const applyAutoFit = () => {
      const auto = computeAutoFitWidths();
      setColWidths((prev) => {
        if (prev.index === auto.index && prev.studentName === auto.studentName) {
          return prev;
        }
        return {
          ...prev,
          index: auto.index,
          studentName: auto.studentName,
        };
      });
    };

    applyAutoFit();

    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) applyAutoFit();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [academicYearId, classId, sectionId, computeAutoFitWidths]);

  // Keep sticky offset of studentName column synced with rendered width of index column (like StudentGradeTable)
  useLayoutEffect(() => {
    const el = indexHeaderRef.current;
    if (!el) return;

    const updateWidth = () => {
      const width = el.getBoundingClientRect().width;
      if (width > 0) {
        setStickyIndexWidth(width);
      }
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, [colWidths.index, currentStage, studentModeShowHeader]);

  // Resizing mouse events handler for RTL table (dragging left increases width)
  const handleMouseDownResize = (colKey: ColumnKey, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    resizeStateRef.current = {
      colKey,
      startX: e.clientX,
      startWidth: colWidths[colKey],
    };
    setResizingCol(colKey);

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!resizeStateRef.current) return;
      const { colKey: activeCol, startX, startWidth } = resizeStateRef.current;
      // In RTL, dragging mouse towards the left (decreasing clientX) enlarges the column!
      const delta = startX - moveEvent.clientX;
      const limits = COLUMN_LIMITS[activeCol];
      const newWidth = Math.max(limits.min, Math.min(limits.max, Math.round(startWidth + delta)));

      setColWidths((prev) => ({
        ...prev,
        [activeCol]: newWidth,
      }));
    };

    const handleMouseUp = () => {
      if (resizeStateRef.current) {
        setColWidths((latest) => {
          try {
            localStorage.setItem('school_app_table_col_widths', JSON.stringify(latest));
          } catch (err) {
            console.warn(err);
          }
          return latest;
        });
      }
      resizeStateRef.current = null;
      setResizingCol(null);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const handleDoubleClickResize = (colKey: ColumnKey) => {
    const auto = computeAutoFitWidths();
    const targetWidth =
      colKey === 'index'
        ? auto.index
        : colKey === 'studentName'
        ? auto.studentName
        : DEFAULT_COLUMN_WIDTHS[colKey];

    setColWidths((prev) => {
      const updated = {
        ...prev,
        [colKey]: targetWidth,
      };
      try {
        localStorage.setItem('school_app_table_col_widths', JSON.stringify(updated));
      } catch (err) {
        console.warn(err);
      }
      return updated;
    });
  };

  const handleResetAllWidths = () => {
    const auto = computeAutoFitWidths();
    const resetWidths: ColumnWidths = {
      ...DEFAULT_COLUMN_WIDTHS,
      index: auto.index,
      studentName: auto.studentName,
    };
    setColWidths(resetWidths);
    try {
      localStorage.setItem('school_app_table_col_widths', JSON.stringify(resetWidths));
    } catch (err) {
      console.warn(err);
    }
  };

  // Helper to render resize divider handle on column boundary
  const renderResizeHandle = (colKey: ColumnKey) => (
    <div
      onMouseDown={(e) => handleMouseDownResize(colKey, e)}
      onDoubleClick={() => handleDoubleClickResize(colKey)}
      className={`absolute left-0 top-0 bottom-0 w-3.5 -translate-x-1/2 cursor-col-resize z-40 group/handle flex items-center justify-center select-none ${
        resizingCol === colKey ? 'opacity-100' : 'hover:opacity-100'
      }`}
      title="اسحب لتعديل عرض العمود (نقر مزدوج للضبط الافتراضي)"
    >
      <div
        className={`h-full transition-all duration-150 ${
          resizingCol === colKey
            ? 'w-1 bg-[#3156C9] dark:bg-[#00D878] shadow-sm shadow-[#2785F5]/40 dark:shadow-[#00D878]/40'
            : 'w-0.5 bg-[#DCE3ED] dark:bg-[#242424] group-hover/handle:w-1 group-hover/handle:bg-[#3156C9] dark:group-hover/handle:bg-[#00D878]'
        }`}
      />
    </div>
  );

  // Helper to get field title in Arabic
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

  // Helper to check if a field is considered "previous stage" relative to current active stage
  const isPreviousStageField = (field: EditableField): boolean => {
    const stageOrder: Record<EditableField, number> = {
      term1Score: 1,
      midtermScore: 2,
      term2Score: 3,
      finalExamScore: 4,
      secondRoundScore: 5,
    };
    const currentOrder: Record<GradeStage, number> = {
      term1: 1,
      midterm: 2,
      term2: 3,
      final: 4,
      second_round: 5,
    };
    return stageOrder[field] < currentOrder[currentStage];
  };

  // Focus input automatically when activeCell changes
  useEffect(() => {
    if (activeCell && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [activeCell]);

  const currentRole = authService.getCurrentSession()?.user.role || 'user';
  const isReadOnly = currentRole === 'user';

  // Start editing a cell
  const startEditing = (studentIndex: number, field: EditableField, forceBypassConfirmation = false) => {
    if (isReadOnly) return;
    const student = filteredStudents[studentIndex];
    if (!student) return;

    // Check if finalExamScore is locked due to exemption
    if (field === 'finalExamScore' && isFinalExamScoreLocked(student)) {
      return;
    }

    // Check make-up eligibility if editing secondRoundScore
    if (field === 'secondRoundScore') {
      const eligibility = getSubjectMakeUpEligibility(student.id);
      if (!eligibility.eligible) {
        return;
      }
    }

    const studentRecordKey = (academicYearId && classId && sectionId !== undefined && subjectId)
      ? buildGradeKey(academicYearId, classId, sectionId, subjectId, student.id)
      : undefined;
    const gradeRecord = (studentRecordKey && grades[studentRecordKey])
      ? grades[studentRecordKey]
      : currentSubjectGradesByStudentId[student.id];
    const currentValue = gradeRecord ? gradeRecord[field] : null;

    // Check if this is an edit of a previous term that already has a value, and requires confirmation
    if (
      !forceBypassConfirmation &&
      settings.confirmPreviousTermEdits &&
      isPreviousStageField(field) &&
      currentValue !== null
    ) {
      setPendingConfirmation({
        student,
        field,
        fieldArabic: getFieldArabic(field),
        currentValue,
        proposedNewValue: null,
      });
      return;
    }

    setActiveCell({ studentIndex, field });
    setInputValue(currentValue !== null && currentValue !== undefined ? currentValue.toString() : '');
    setInputError(null);
  };

  // Save current active cell
  const handleSave = async (moveTo: 'next' | 'prev' | 'tab' | 'none' = 'none', overrideValue?: string): Promise<boolean> => {
    if (isReadOnly || !activeCell || isSavingRef.current) return false;
    
    // Set saving flag to prevent onBlur from triggering a second save
    isSavingRef.current = true;

    try {
      const student = filteredStudents[activeCell.studentIndex];
      if (!student) return false;

      const field = activeCell.field;
      const valueToSave = overrideValue !== undefined ? overrideValue : inputValue;

      if (field === 'secondRoundScore') {
        const eligibility = getSubjectMakeUpEligibility(student.id);
        if (!eligibility.eligible) {
          setInputError(eligibility.reason);
          return false;
        }
      }

      const validation = validateScoreInput(valueToSave, maxScore);
      if (!validation.isValid) {
        setInputError(validation.error || 'درجة غير صالحة');
        return false;
      }

      const result = await onSaveGrade(
        student.id,
        field,
        getFieldArabic(field),
        validation.value
      );

      if (!result.success) {
        setInputError(result.error || 'فشل حفظ الدرجة');
        return false;
      }

      setSavedCellFlash({ studentId: student.id, field: field });
      setTimeout(() => {
        setSavedCellFlash(null);
      }, 1200);

      setInputError(null);

      if (moveTo === 'next') {
        const nextIndex = activeCell.studentIndex + 1;
        if (nextIndex < filteredStudents.length) {
          startEditing(nextIndex, field, true);
        } else {
          setActiveCell(null);
        }
      } else if (moveTo === 'tab' || moveTo === 'prev') {
        const fields = getEditableFieldsForStage(currentStage);
        const fieldIndex = fields.indexOf(field);
        if (fieldIndex >= 0) {
          const direction = moveTo === 'tab' ? 1 : -1;
          const currentFlatIndex = activeCell.studentIndex * fields.length + fieldIndex;
          const totalCells = filteredStudents.length * fields.length;
          let target: { studentIndex: number; field: EditableField } | null = null;

          for (
            let flatIndex = currentFlatIndex + direction;
            flatIndex >= 0 && flatIndex < totalCells;
            flatIndex += direction
          ) {
            const sIdx = Math.floor(flatIndex / fields.length);
            const fld = fields[flatIndex % fields.length];
            const candidate = filteredStudents[sIdx];
            if (!candidate) continue;
            if (fld === 'finalExamScore' && isFinalExamScoreLocked(candidate)) continue;
            if (fld === 'secondRoundScore' && !getSubjectMakeUpEligibility(candidate.id).eligible) continue;
            target = { studentIndex: sIdx, field: fld };
            break;
          }

          if (target) {
            startEditing(target.studentIndex, target.field, true);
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

  // Cancel edit
  const handleCancel = () => {
    setActiveCell(null);
    setInputError(null);
    setInputValue('');
  };

  // Keyboard navigation: Enter moves down; Tab moves horizontally and wraps to the next/previous row.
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
      const nextIndex = activeCell.studentIndex + direction;
      // Pass the current input value specifically to ensure it's captured correctly
      const currentVal = inputValue;
      const saved = await handleSave('none', currentVal);
      if (saved && nextIndex >= 0 && nextIndex < filteredStudents.length) {
        startEditing(nextIndex, activeCell.field, true);
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      await handleSave(e.shiftKey ? 'prev' : 'tab');
    }
  };
  // Keep latest handlers in refs so memoized GradeTableRow receives stable callback references
  const startEditingRef = useRef(startEditing);
  startEditingRef.current = startEditing;
  const handleKeyDownRef = useRef(handleKeyDown);
  handleKeyDownRef.current = handleKeyDown;
  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;
  const inputErrorRef = useRef(inputError);
  inputErrorRef.current = inputError;

  const stableStartEdit = useCallback((studentIndex: number, field: EditableField) => {
    startEditingRef.current(studentIndex, field);
  }, []);

  const stableInputChange = useCallback((val: string) => {
    setInputValue(val);
    if (inputErrorRef.current) setInputError(null);
  }, []);

  const stableKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    void handleKeyDownRef.current(e);
  }, []);

  const stableBlur = useCallback(() => {
    if (!isSavingRef.current) {
      void handleSaveRef.current('none');
    }
  }, []);
  return (
    <div className="w-full flex flex-col gap-2">
      {/* Table Helper & Reset Column Widths Bar */}
      <div className="flex flex-wrap items-center justify-between text-xs text-[#64748B] dark:text-[#A3A3A3] px-1 py-1">
        <div className="flex items-center gap-1.5 text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
          <MoveHorizontal className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878] shrink-0" />
          <span>
            اسحب حواف أي عمود لتغيير عرضه يدوياً كما في Excel (نقر مزدوج على الحافة للضبط التلقائي).
          </span>
        </div>

        <button
          type="button"
          onClick={handleResetAllWidths}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-[11px] font-bold transition-colors cursor-pointer"
          title="استعادة عرض جميع الأعمدة إلى المقاسات القياسية"
        >
          <RotateCcw className="w-3 h-3 text-[#B45309] dark:text-[#00D878]" />
          <span>إعادة ضبط أبعاد الأعمدة</span>
        </button>
      </div>

      {/* Excel Table */}
      <div className="overflow-x-auto rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] shadow-sm dark:shadow-none">
        <table ref={tableRef} className="w-full border-separate border-spacing-0 text-right select-none">
          {/* Explicit colgroup to enforce dynamic widths */}
          <colgroup>
            <col style={{ width: `${colWidths.index}px` }} />
            <col style={{ width: `${colWidths.studentName}px` }} />
            <col style={{ width: `${colWidths.term1}px` }} />
            {(currentStage === 'midterm' || currentStage === 'term2' || currentStage === 'final' || currentStage === 'second_round') && (
              <col style={{ width: `${colWidths.midterm}px` }} />
            )}
            {(currentStage === 'term2' || currentStage === 'final' || currentStage === 'second_round') && (
              <>
                <col style={{ width: `${colWidths.term2}px` }} />
                <col style={{ width: `${colWidths.termYearly}px` }} />
              </>
            )}
            {(currentStage === 'final' || currentStage === 'second_round') && (
              <>
                <col style={{ width: `${colWidths.finalExam}px` }} />
                <col style={{ width: `${colWidths.finalScore}px` }} />
              </>
            )}
            {currentStage === 'second_round' && (
              <>
                <col style={{ width: `${colWidths.secondRound}px` }} />
                <col style={{ width: `${colWidths.secondRoundFinal}px` }} />
              </>
            )}
            <col style={{ minWidth: `${colWidths.notes}px` }} />
          </colgroup>

          <thead style={studentModeShowHeader ? undefined : { display: 'none' }}>
            <tr className="bg-[#EDF1F7] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] tracking-wide">
              {/* Sticky Column 1: ت (التسلسل) */}
              <th
                ref={indexHeaderRef}
                style={{
                  position: 'sticky',
                  right: 0,
                  width: `${colWidths.index}px`,
                  minWidth: `${colWidths.index}px`,
                  maxWidth: `${colWidths.index}px`,
                }}
                className="relative px-2.5 py-3 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#EDF1F7] dark:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] font-bold z-[35] whitespace-nowrap"
              >
                <span>ت</span>
                {renderResizeHandle('index')}
              </th>

              {/* Sticky Column 2: اسم الطالب */}
              <th
                style={{
                  position: 'sticky',
                  right: `${stickyIndexWidth}px`,
                  width: `${colWidths.studentName}px`,
                  minWidth: `${colWidths.studentName}px`,
                  maxWidth: `${colWidths.studentName}px`,
                }}
                className="relative px-2.5 py-3 text-right border-b border-l-2 border-l-[#DCE3ED] dark:border-l-[#242424] border-[#DCE3ED] dark:border-[#242424] bg-[#EDF1F7] dark:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] font-bold z-[35] shadow-[-4px_0_10px_-4px_rgba(15,23,42,0.12)] dark:shadow-[-4px_0_10px_-2px_rgba(0,0,0,0.65)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{studentModeSubjectLabel ? 'المادة' : 'اسم الطالب'}</span>
                  <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] font-mono font-normal shrink-0">
                    {colWidths.studentName}px
                  </span>
                </div>
                {renderResizeHandle('studentName')}
              </th>

              {/* Stage 1 Column: درجة الفصل الأول */}
              <th
                style={{
                  width: `${colWidths.term1}px`,
                  minWidth: `${colWidths.term1}px`,
                  maxWidth: `${colWidths.term1}px`,
                }}
                className={`relative p-3 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] ${
                  currentStage === 'term1'
                    ? 'bg-[#3156C9]/10 dark:bg-[#151515] text-[#3156C9] dark:text-[#00D878] border-b-2 border-b-[#3156C9] dark:border-b-[#00D878]'
                    : 'bg-[#EDF1F7] dark:bg-[#151515] text-[#475569] dark:text-[#A3A3A3]'
                }`}
              >
                <span>درجة الفصل الأول</span>
                {currentStage === 'term1' && <span className="block text-[10px] text-[#3156C9] dark:text-[#00D878] font-normal">قيد الإدخال</span>}
                {renderResizeHandle('term1')}
              </th>

              {/* Stage 2 Column: درجة نصف السنة */}
              {(currentStage === 'midterm' || currentStage === 'term2' || currentStage === 'final' || currentStage === 'second_round') && (
                <th
                  style={{
                    width: `${colWidths.midterm}px`,
                    minWidth: `${colWidths.midterm}px`,
                    maxWidth: `${colWidths.midterm}px`,
                  }}
                  className={`relative p-3 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] ${
                    currentStage === 'midterm'
                      ? 'bg-[#3156C9]/10 dark:bg-[#151515] text-[#3156C9] dark:text-[#00D878] border-b-2 border-b-[#3156C9] dark:border-b-[#00D878]'
                      : 'bg-[#EDF1F7] dark:bg-[#151515] text-[#475569] dark:text-[#A3A3A3]'
                  }`}
                >
                  <span>درجة نصف السنة</span>
                  {currentStage === 'midterm' && <span className="block text-[10px] text-[#3156C9] dark:text-[#00D878] font-normal">قيد الإدخال</span>}
                  {renderResizeHandle('midterm')}
                </th>
              )}

              {/* Stage 3 Column: درجة الفصل الثاني */}
              {(currentStage === 'term2' || currentStage === 'final' || currentStage === 'second_round') && (
                <th
                  style={{
                    width: `${colWidths.term2}px`,
                    minWidth: `${colWidths.term2}px`,
                    maxWidth: `${colWidths.term2}px`,
                  }}
                  className={`relative p-3 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] ${
                    currentStage === 'term2'
                      ? 'bg-[#3156C9]/10 dark:bg-[#151515] text-[#3156C9] dark:text-[#00D878] border-b-2 border-b-[#3156C9] dark:border-b-[#00D878]'
                      : 'bg-[#EDF1F7] dark:bg-[#151515] text-[#475569] dark:text-[#A3A3A3]'
                  }`}
                >
                  <span>درجة الفصل الثاني</span>
                  {currentStage === 'term2' && <span className="block text-[10px] text-[#3156C9] dark:text-[#00D878] font-normal">قيد الإدخال</span>}
                  {renderResizeHandle('term2')}
                </th>
              )}

              {/* Auto Calculated: درجة السعي السنوي */}
              {(currentStage === 'term2' || currentStage === 'final' || currentStage === 'second_round') && (
                <th
                  style={{
                    width: `${colWidths.termYearly}px`,
                    minWidth: `${colWidths.termYearly}px`,
                    maxWidth: `${colWidths.termYearly}px`,
                  }}
                  className="relative p-3 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#3156C9]/[0.06] dark:bg-[#151515] text-[#3156C9] dark:text-[#FFFFFF]"
                >
                  <div className="flex flex-col items-center">
                    <span>درجة السعي السنوي</span>
                    <span className="text-[10px] text-[#475569] dark:text-[#A3A3A3] font-normal">(محسوبة تلقائياً ÷3)</span>
                  </div>
                  {renderResizeHandle('termYearly')}
                </th>
              )}

              {/* Stage 4 Column: درجة الامتحان النهائي */}
              {(currentStage === 'final' || currentStage === 'second_round') && (
                <th
                  style={{
                    width: `${colWidths.finalExam}px`,
                    minWidth: `${colWidths.finalExam}px`,
                    maxWidth: `${colWidths.finalExam}px`,
                  }}
                  className={`relative p-3 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] ${
                    currentStage === 'final'
                      ? 'bg-[#3156C9]/10 dark:bg-[#151515] text-[#3156C9] dark:text-[#00D878] border-b-2 border-b-[#3156C9] dark:border-b-[#00D878]'
                      : 'bg-[#EDF1F7] dark:bg-[#151515] text-[#475569] dark:text-[#A3A3A3]'
                  }`}
                >
                  <span>{isFinalClass ? 'درجة الامتحان الوزاري' : 'درجة الامتحان النهائي'}</span>
                  {currentStage === 'final' && <span className="block text-[10px] text-[#3156C9] dark:text-[#00D878] font-normal">{isFinalClass ? 'وزاري' : 'قيد الإدخال'}</span>}
                  {renderResizeHandle('finalExam')}
                </th>
              )}

              {/* Auto Calculated: الدرجة النهائية */}
              {(currentStage === 'final' || currentStage === 'second_round') && (
                <th
                  style={{
                    width: `${colWidths.finalScore}px`,
                    minWidth: `${colWidths.finalScore}px`,
                    maxWidth: `${colWidths.finalScore}px`,
                  }}
                  className="relative p-3 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#3156C9]/[0.06] dark:bg-[#151515] text-[#3156C9] dark:text-[#00D878] font-black"
                >
                  <div className="flex flex-col items-center">
                    <span>الدرجة النهائية</span>
                    <span className="text-[10px] text-[#475569] dark:text-[#A3A3A3] font-normal">
                      {isFinalClass ? '(تساوي الامتحان الوزاري)' : '(محسوبة تلقائياً ÷2)'}
                    </span>
                  </div>
                  {renderResizeHandle('finalScore')}
                </th>
              )}

              {/* Stage 5 Column: درجة الإكمال (الدور الثاني) */}
              {currentStage === 'second_round' && (
                <th
                  style={{
                    width: `${colWidths.secondRound}px`,
                    minWidth: `${colWidths.secondRound}px`,
                    maxWidth: `${colWidths.secondRound}px`,
                  }}
                  className="relative p-3 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#3156C9]/10 dark:bg-[#151515] text-[#3156C9] dark:text-[#00D878] border-b-2 border-b-[#3156C9] dark:border-b-[#00D878]"
                >
                  <span>درجة الإكمال</span>
                  <span className="block text-[10px] text-[#3156C9] dark:text-[#00D878] font-normal">الدور الثاني</span>
                  {renderResizeHandle('secondRound')}
                </th>
              )}

              {/* Auto Calculated: الدرجة النهائية بعد الإكمال */}
              {currentStage === 'second_round' && (
                <th
                  style={{
                    width: `${colWidths.secondRoundFinal}px`,
                    minWidth: `${colWidths.secondRoundFinal}px`,
                    maxWidth: `${colWidths.secondRoundFinal}px`,
                  }}
                  className="relative p-3 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#3156C9]/[0.06] dark:bg-[#151515] text-[#3156C9] dark:text-[#00D878] font-black"
                >
                  <div className="flex flex-col items-center">
                    <span>النهائية بعد الإكمال</span>
                    <span className="text-[10px] text-[#475569] dark:text-[#A3A3A3] font-normal">(السعي + الإكمال ÷2)</span>
                  </div>
                  {renderResizeHandle('secondRoundFinal')}
                </th>
              )}

              {/* Always Visible Last Column: الملاحظات */}
              <th
                style={{
                  minWidth: `${colWidths.notes}px`,
                }}
                className="relative p-3 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#EDF1F7] dark:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] font-bold"
              >
                <span>الملاحظات</span>
                {renderResizeHandle('notes')}
              </th>
            </tr>
          </thead>

          <tbody>
            {filteredStudents.length === 0 ? (
              <tr>
                <td colSpan={12} className="text-center py-12 text-[#64748B] dark:text-[#A3A3A3] text-sm border-b border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D]">
                  {searchQuery ? 'لا توجد نتائج مطابقة لاسم الطالب المبحوث عنه.' : 'لا يوجد طلاب مسجلون في هذه الشعبة.'}
                </td>
              </tr>
            ) : (
              filteredStudents.map((student, sIdx) => {
                const studentRecordKey = (academicYearId && classId && sectionId !== undefined && subjectId)
                  ? buildGradeKey(academicYearId, classId, sectionId, subjectId, student.id)
                  : undefined;
                const gradeRecord = (studentRecordKey && grades[studentRecordKey])
                  ? grades[studentRecordKey]
                  : currentSubjectGradesByStudentId[student.id];

                const evalData = studentsEvaluations[student.id];
                const appliedGradeEntryAssistance =
                  subjectId && gradeEntryAssistanceMap
                    ? (gradeEntryAssistanceMap[`${student.id}_${subjectId}`] ?? 0)
                    : 0;

                const r1GrantKey = (academicYearId && classId && sectionId !== undefined && subjectId)
                  ? `${academicYearId}_${classId}_${sectionId}_${student.id}_${subjectId}_round1`
                  : undefined;
                const r1Grant = r1GrantKey ? decisionGrants[r1GrantKey] : undefined;

                const r2GrantKey = (academicYearId && classId && sectionId !== undefined && subjectId)
                  ? `${academicYearId}_${classId}_${sectionId}_${student.id}_${subjectId}_round2`
                  : undefined;
                const r2Grant = r2GrantKey ? decisionGrants[r2GrantKey] : undefined;

                const isRowActive = activeCell?.studentIndex === sIdx;
                const activeField = isRowActive ? activeCell.field : null;
                const savedField = savedCellFlash?.studentId === student.id ? savedCellFlash.field : null;

                return (
                  <GradeTableRow
                    key={student.id}
                    student={student}
                    sIdx={sIdx}
                    gradeRecord={gradeRecord}
                    evalData={evalData}
                    r1Grant={r1Grant}
                    r2Grant={r2Grant}
                    appliedGradeEntryAssistance={appliedGradeEntryAssistance}
                    activeField={activeField}
                    savedField={savedField}
                    inputValue={isRowActive ? inputValue : ''}
                    inputError={isRowActive ? inputError : null}
                    inputRef={inputRef}
                    colWidths={colWidths}
                    stickyIndexWidth={stickyIndexWidth}
                    currentStage={currentStage}
                    maxScore={maxScore}
                    numeralStyle={settings.numeralStyle}
                    passScoreDefault={settings.passScoreDefault}
                    roundingRule={settings.roundingRule}
                    isFinalClass={isFinalClass}
                    isReadOnly={isReadOnly}
                    subjectId={subjectId}
                    studentModeSubjectLabel={studentModeSubjectLabel}
                    maxFailedSubjectsAllowed={decisionSettings?.maxFailedSubjectsAllowed ?? 4}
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

      {/* Confirmation Modal for Safeguarding Previous Grades */}
      {pendingConfirmation && (
        <EditConfirmationModal
          isOpen={true}
          studentName={pendingConfirmation.student.name}
          fieldArabic={pendingConfirmation.fieldArabic}
          currentValue={pendingConfirmation.currentValue}
          newValue={pendingConfirmation.proposedNewValue}
          onConfirm={() => {
            const studentIdx = filteredStudents.findIndex((s) => s.id === pendingConfirmation.student.id);
            const targetField = pendingConfirmation.field;
            setPendingConfirmation(null);
            if (studentIdx !== -1) {
              startEditing(studentIdx, targetField, true);
            }
          }}
          onCancel={() => setPendingConfirmation(null)}
        />
      )}
    </div>
  );
};
