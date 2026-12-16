import React, { useEffect, useMemo, useState } from 'react';
import {
  AcademicYear,
  AppSettings,
  DecisionGrantRecord,
  GradeRecord,
  MinisterialAssistanceGrant,
  MinisterialEligibilitySettings,
  PeriodTrendStatus,
  ResultGradeType,
  SchoolClass,
  Section,
  Student,
  Subject,
} from '../../types';
import { db } from '../../services/storage';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import {
  DEFAULT_COMPARISON_PERIODS,
  GRADE_PERIOD_META,
  ORDERED_GRADE_PERIODS,
  computeTermComparison,
  exportTermComparisonToExcel,
  formatPassRatePercent,
  formatPointsValue,
} from '../../services/passRateAnalytics';
import { TermComparisonChart } from './TermComparisonChart';
import { formatDisplayNumber, formatNumeralString } from '../../utils/numberFormat';
import { SchoolLogo } from '../Common/SchoolLogo';
import { PrintPreviewModal } from '../Common/PrintPreviewModal';
import {
  BarChart2,
  BookOpen,
  Check,
  FileSpreadsheet,
  Filter,
  GitCompare,
  Inbox,
  Minus,
  Printer,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

interface TermComparisonViewProps {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  settings: AppSettings;
  decisionGrants?: Record<string, DecisionGrantRecord>;
  ministerialEligibilitySettings?: Record<string, MinisterialEligibilitySettings>;
  ministerialAssistanceGrants?: Record<string, MinisterialAssistanceGrant>;
}

const TREND_STYLES: Record<
  PeriodTrendStatus,
  {
    bg: string;
    border: string;
    text: string;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  improved: {
    bg: 'bg-emerald-50 dark:bg-[#00D878]/12',
    border: 'border-emerald-200 dark:border-[#00D878]/30',
    text: 'text-emerald-700 dark:text-[#00D878]',
    label: 'تحسن',
    Icon: TrendingUp,
  },
  declined: {
    bg: 'bg-rose-50 dark:bg-rose-500/15',
    border: 'border-rose-200 dark:border-rose-500/35',
    text: 'text-rose-700 dark:text-rose-400',
    label: 'تراجع',
    Icon: TrendingDown,
  },
  stable: {
    bg: 'bg-sky-50 dark:bg-[#151515]',
    border: 'border-sky-200 dark:border-[#242424]',
    text: 'text-sky-700 dark:text-[#A3A3A3]',
    label: 'استقرار',
    Icon: Minus,
  },
  insufficient: {
    bg: 'bg-slate-100 dark:bg-[#080808]',
    border: 'border-slate-200 dark:border-[#242424]',
    text: 'text-slate-600 dark:text-[#A3A3A3]',
    label: 'غير مكتمل للمقارنة',
    Icon: Minus,
  },
};

const COMPARISON_PRESETS: Array<{ label: string; periods: ResultGradeType[] }> = [
  {
    label: 'الفصول الثلاثة (الأول · نصف السنة · الثاني)',
    periods: ['term1Score', 'midtermScore', 'term2Score'],
  },
  {
    label: 'الفصول + السعي + النهائية (د1)',
    periods: ['term1Score', 'midtermScore', 'term2Score', 'termYearlyScore', 'finalScore'],
  },
  {
    label: 'الدور الأول مقابل بعد الدور الثاني',
    periods: ['finalScore', 'secondRoundFinalScore'],
  },
];

export const TermComparisonView: React.FC<TermComparisonViewProps> = ({
  academicYears,
  classes,
  sections,
  subjects,
  students,
  grades,
  settings,
  decisionGrants,
  ministerialEligibilitySettings,
  ministerialAssistanceGrants,
}) => {
  const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];
  const [selectedYearId, setSelectedYearId] = useState<string>(currentYear?.id || '');

  useEffect(() => {
    if (!selectedYearId && currentYear?.id) {
      setSelectedYearId(currentYear.id);
    }
  }, [selectedYearId, currentYear?.id]);

  const availableClasses = useMemo(
    () => filterClassesByAcademicYear(classes, selectedYearId, currentYear?.id),
    [classes, selectedYearId, currentYear?.id]
  );

  const [selectedClassId, setSelectedClassId] = useState<string>(availableClasses[0]?.id || '');

  useEffect(() => {
    if (availableClasses.length > 0) {
      if (!availableClasses.some((c) => c.id === selectedClassId)) {
        setSelectedClassId(availableClasses[0].id);
      }
    } else if (selectedClassId !== '') {
      setSelectedClassId('');
    }
  }, [availableClasses, selectedClassId]);

  const availableSections = useMemo(
    () => sections.filter((s) => s.classId === selectedClassId),
    [sections, selectedClassId]
  );

  const [selectedSectionId, setSelectedSectionId] = useState<string>('all');

  useEffect(() => {
    if (availableSections.length === 1) {
      setSelectedSectionId(availableSections[0].id);
    } else if (
      selectedSectionId !== 'all' &&
      !availableSections.some((s) => s.id === selectedSectionId)
    ) {
      setSelectedSectionId('all');
    }
  }, [availableSections, selectedSectionId]);

  const [selectedPeriods, setSelectedPeriods] = useState<ResultGradeType[]>(
    DEFAULT_COMPARISON_PERIODS
  );
  const [showPrintPreview, setShowPrintPreview] = useState(false);

  const togglePeriod = (periodKey: ResultGradeType) => {
    setSelectedPeriods((prev) => {
      if (prev.includes(periodKey)) {
        // Keep at least 2 periods selected for meaningful comparison
        if (prev.length <= 2) return prev;
        return prev.filter((p) => p !== periodKey);
      }
      return [...prev, periodKey];
    });
  };

  const activeYear = academicYears.find((y) => y.id === selectedYearId);
  const activeClass = classes.find((c) => c.id === selectedClassId);
  const activeSection = sections.find((s) => s.id === selectedSectionId);

  const sectionDisplayName =
    availableSections.length === 0
      ? 'عام (بدون شعب)'
      : selectedSectionId === 'all'
      ? 'جميع الشعب'
      : activeSection?.name || 'غير محدد';

  const classSubjects = useMemo(
    () =>
      subjects
        .filter((sub) => sub.classId === selectedClassId)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [subjects, selectedClassId]
  );

  const filteredStudents = useMemo(
    () =>
      students
        .filter((stu) => {
          if (stu.academicYearId !== selectedYearId || stu.classId !== selectedClassId) {
            return false;
          }
          if (selectedSectionId !== 'all' && (stu.sectionId || '') !== selectedSectionId) {
            return false;
          }
          return true;
        })
        .sort((a, b) => a.seatNumber - b.seatNumber),
    [students, selectedYearId, selectedClassId, selectedSectionId]
  );

  const decisionSettings = useMemo(
    () => db.getDecisionSettings(selectedYearId),
    [selectedYearId]
  );
  const exemptionSettings = useMemo(
    () => db.getExemptionSettings(selectedYearId),
    [selectedYearId]
  );
  const ministerialSettings = useMemo(() => {
    if (!selectedYearId || !selectedClassId) return undefined;
    const key = `${selectedYearId}_${selectedClassId}`;
    return (
      ministerialEligibilitySettings?.[key] ??
      db.getMinisterialEligibilitySettings(selectedYearId, selectedClassId)
    );
  }, [selectedYearId, selectedClassId, ministerialEligibilitySettings]);

  const comparison = useMemo(() => {
    return computeTermComparison(
      {
        academicYearId: selectedYearId,
        schoolClass: activeClass,
        students: filteredStudents,
        subjects: classSubjects,
        grades,
        roundingRule: settings.roundingRule,
        decisionSettings,
        decisionGrants: decisionGrants ?? db.getDecisionGrants(),
        exemptionSettings,
        ministerialSettings,
        ministerialGrants: ministerialAssistanceGrants ?? db.getMinisterialAssistanceGrants(),
      },
      selectedPeriods
    );
  }, [
    selectedYearId,
    activeClass,
    filteredStudents,
    classSubjects,
    grades,
    settings.roundingRule,
    decisionSettings,
    decisionGrants,
    exemptionSettings,
    ministerialSettings,
    ministerialAssistanceGrants,
    selectedPeriods,
  ]);

  const canonicalSelectedPeriods = comparison.selectedPeriods;
  const selectedPeriodLabels = canonicalSelectedPeriods
    .map((p) => GRADE_PERIOD_META[p]?.label || p)
    .join(' · ');

  const reportDateText = useMemo(
    () =>
      new Date().toLocaleDateString('ar-IQ', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    []
  );

  const handleExportExcel = () => {
    exportTermComparisonToExcel(comparison, {
      schoolName: settings.schoolName,
      academicYearName: activeYear?.name || '—',
      className: activeClass?.name || '—',
      sectionName: sectionDisplayName,
      periodLabel: selectedPeriodLabels,
      reportDate: reportDateText,
    });
  };

  const { summary, rows } = comparison;
  const hasDataContext = Boolean(activeClass && classSubjects.length > 0 && filteredStudents.length > 0);

  const isPresetActive = (presetPeriods: ResultGradeType[]) =>
    presetPeriods.length === canonicalSelectedPeriods.length &&
    presetPeriods.every((p, idx) => p === canonicalSelectedPeriods[idx]);

  return (
    <div className="flex flex-col gap-5 pb-12" dir="rtl">
      {/* Header Banner */}
      <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-5 sm:p-6 shadow-xs app-card-surface">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-[#3156C9]/10 dark:bg-[#080808] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/20 dark:border-[#242424]">
                <GitCompare className="w-5 h-5" />
              </span>
              <span>مقارنة نسب النجاح بين الفصول الدراسية</span>
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#A3A3A3] mt-1.5">
              متابعة تطور نتائج كل مادة عبر الفصول والفترات الدراسية وحساب مقدار التحسن أو التراجع بالنقاط المئوية بدقة.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={!hasDataContext}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 rounded-xl border border-[#C3E7D6] dark:border-[#242424] bg-[#E6F6EE] dark:bg-[#080808] hover:bg-[#D7F0E4] dark:hover:bg-[#151515] px-4 py-2 text-xs font-bold text-[#0D6A4B] dark:text-[#00D878] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>تصدير المقارنة إلى Excel</span>
            </button>

            <button
              type="button"
              disabled={!hasDataContext}
              onClick={() => setShowPrintPreview(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black px-4 py-2 text-xs font-bold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة التقرير A4</span>
            </button>
          </div>
        </div>
      </section>

      {/* Filters & Period Comparison Selector */}
      <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF]">
            <Filter className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
            <span>خيارات التصفية والفصول المراد مقارنتها</span>
          </div>
          <span className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
            يُشترط اختيار فترتين على الأقل لإجراء المقارنة
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Academic Year */}
          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              السنة الدراسية
            </label>
            <select
              value={selectedYearId}
              onChange={(e) => setSelectedYearId(e.target.value)}
              className="w-full rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] px-3 py-2 text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
            >
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {formatNumeralString(y.name, settings.numeralStyle)} {y.isCurrent ? '(الحالية)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Class */}
          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              الصف الدراسي
            </label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] px-3 py-2 text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
            >
              {availableClasses.length === 0 ? (
                <option value="">لا توجد صفوف</option>
              ) : (
                availableClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Section */}
          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              الشعبة
            </label>
            <select
              value={selectedSectionId}
              onChange={(e) => setSelectedSectionId(e.target.value)}
              disabled={availableSections.length === 0}
              className="w-full rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] px-3 py-2 text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878] disabled:opacity-60"
            >
              {availableSections.length === 0 ? (
                <option value="all">بدون شعب (كل الصف)</option>
              ) : (
                <>
                  {availableSections.length > 1 && <option value="all">جميع الشعب</option>}
                  {availableSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      شعبة {s.name}
                    </option>
                  ))}
                </>
              )}
            </select>
          </div>
        </div>

        {/* Presets + Period Checkboxes */}
        <div className="pt-2 border-t border-[#DCE3ED] dark:border-[#242424] space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
              نماذج مقارنة سريعة:
            </span>
            {COMPARISON_PRESETS.map((preset) => {
              const active = isPresetActive(preset.periods);
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setSelectedPeriods(preset.periods)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#3156C9] border-[#3156C9] text-white dark:bg-[#00D878] dark:border-[#00D878] dark:text-black'
                      : 'bg-[#F4F6FA] dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3] hover:border-[#3156C9] dark:hover:border-[#00D878]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
              تخصيص الفترات:
            </span>
            {ORDERED_GRADE_PERIODS.map((p) => {
              const isSelected = canonicalSelectedPeriods.includes(p.key);
              const isDisabledUncheck = isSelected && canonicalSelectedPeriods.length <= 2;
              return (
                <button
                  key={p.key}
                  type="button"
                  disabled={isDisabledUncheck}
                  onClick={() => togglePeriod(p.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-white dark:bg-[#151515] border-[#3156C9] dark:border-[#00D878] text-[#1E293B] dark:text-[#FFFFFF] shadow-xs'
                      : 'bg-[#F8FAFC] dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] text-[#64748B] dark:text-[#A3A3A3] hover:border-[#3156C9] dark:hover:border-[#00D878]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: p.color, opacity: isSelected ? 1 : 0.35 }}
                  />
                  <span>{p.label}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Summary Cards (4 Cards) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div data-sa-kpi="blue" className="rounded-2xl border border-[#C9DDFB] dark:border-[#242424] bg-[#E8F1FE] dark:bg-[#0D0D0D] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#2648B3] dark:text-[#A3A3A3]">
              المواد المشمولة بالمقارنة
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#3156C9]/12 dark:bg-[#080808] dark:border dark:border-[#242424] text-[#2648B3] dark:text-[#00D878] flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-[#1E293B] dark:text-[#FFFFFF]">
            {formatDisplayNumber(summary.totalSubjects, settings.numeralStyle)}
          </div>
          <div className="text-[11px] text-[#475569] dark:text-[#A3A3A3] mt-1 font-mono tabular-nums">
            {formatDisplayNumber(filteredStudents.length, settings.numeralStyle)} طالباً · {formatDisplayNumber(canonicalSelectedPeriods.length, settings.numeralStyle)} فترات
          </div>
        </div>

        <div data-sa-kpi="emerald" className="rounded-2xl border border-[#C3E7D6] dark:border-[#242424] bg-[#E6F6EE] dark:bg-[#0D0D0D] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#0D6A4B] dark:text-[#A3A3A3]">
              مواد شهدت تحسناً
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#12805C]/12 dark:bg-[#080808] dark:border dark:border-[#242424] text-[#0D6A4B] dark:text-[#00D878] flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-[#0D6A4B] dark:text-[#00D878]">
            {formatDisplayNumber(summary.improvedCount, settings.numeralStyle)}
          </div>
          <div className="text-[11px] text-[#0D6A4B]/80 dark:text-[#A3A3A3] mt-1 truncate">
            {summary.topImprovedSubject
              ? `أبرز تحسن: ${summary.topImprovedSubject.name} (+${formatPointsValue(summary.topImprovedSubject.points)} نقطة)`
              : 'لا توجد مواد محسّنة بعد'}
          </div>
        </div>

        <div data-sa-kpi="rose" className="rounded-2xl border border-[#F1CCD9] dark:border-[#242424] bg-[#FCECF1] dark:bg-[#0D0D0D] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#992A4F] dark:text-[#A3A3A3]">
              مواد شهدت تراجعاً
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#C2406A]/12 dark:bg-[#080808] dark:border dark:border-rose-500/30 text-[#992A4F] dark:text-rose-400 flex items-center justify-center">
              <TrendingDown className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-[#992A4F] dark:text-rose-400">
            {formatDisplayNumber(summary.declinedCount, settings.numeralStyle)}
          </div>
          <div className="text-[11px] text-[#992A4F]/80 dark:text-[#A3A3A3] mt-1 truncate">
            {summary.topDeclinedSubject
              ? `أكبر تراجع: ${summary.topDeclinedSubject.name} (-${formatPointsValue(summary.topDeclinedSubject.points)} نقطة)`
              : 'لا يوجد تراجع مرصود'}
          </div>
        </div>

        <div data-sa-kpi="amber" className="rounded-2xl border border-[#E8DCB8] dark:border-[#242424] bg-[#FAF4E4] dark:bg-[#0D0D0D] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#875B0B] dark:text-[#A3A3A3]">
              استقرار / نقص بيانات
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#A87515]/12 dark:bg-[#080808] dark:border dark:border-[#242424] text-[#875B0B] dark:text-amber-400 flex items-center justify-center">
              <BarChart2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-[#875B0B] dark:text-[#FFFFFF]">
            {formatDisplayNumber(summary.stableCount, settings.numeralStyle)}
          </div>
          <div className="text-[11px] text-[#875B0B]/80 dark:text-[#A3A3A3] mt-1 font-mono tabular-nums">
            مستقرة: {formatDisplayNumber(summary.stableCount, settings.numeralStyle)} · دون بيانات كافية: {formatDisplayNumber(summary.insufficientCount, settings.numeralStyle)}
          </div>
        </div>
      </section>

      {!hasDataContext ? (
        <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] py-16 px-6 text-center flex flex-col items-center justify-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-[#F4F6FA] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex items-center justify-center text-[#64748B] dark:text-[#A3A3A3]">
            <Inbox className="w-7 h-7" />
          </div>
          <h3 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">
            لا توجد بيانات طلاب أو مواد كافية ضمن هذا التحديد
          </h3>
          <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] max-w-md">
            اختر سنة دراسية وصفاً وشعبة يحتويان على طلاب ومواد لعرض مخطط وجدول المقارنة بين الفصول.
          </p>
        </section>
      ) : (
        <>
          {/* Grouped Bar Chart */}
          <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
                <span>المخطط المقارن لنسب النجاح بين الفصول</span>
              </h2>
              <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                {activeClass?.name} · {sectionDisplayName}
              </span>
            </div>

            <TermComparisonChart
              rows={rows}
              selectedPeriods={canonicalSelectedPeriods}
              numeralStyle={settings.numeralStyle}
            />
          </section>

          {/* Comparison Table */}
          <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-[#F4F6FA] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] text-[11px] font-bold text-[#475569] dark:text-[#A3A3A3]">
                    <th className="py-3 px-4 w-12 text-center">ت</th>
                    <th className="py-3 px-4">المادة الدراسية</th>
                    {canonicalSelectedPeriods.map((period) => (
                      <th key={period} className="py-3 px-3 text-center whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-xs inline-block"
                            style={{ backgroundColor: GRADE_PERIOD_META[period].color }}
                          />
                          <span>{GRADE_PERIOD_META[period].label}</span>
                        </span>
                      </th>
                    ))}
                    <th className="py-3 px-4 text-center whitespace-nowrap">
                      التغير بالنقاط المئوية
                    </th>
                    <th className="py-3 px-4 whitespace-nowrap">حالة التحسن / التراجع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424] text-xs">
                  {rows.map((row, idx) => {
                    const trendStyle = TREND_STYLES[row.trendStatus];
                    const TrendIcon = trendStyle.Icon;

                    return (
                      <tr
                        key={row.subject.id}
                        className="hover:bg-[#F8FAFF] dark:hover:bg-[#151515] transition-colors"
                      >
                        <td className="py-3 px-4 text-center font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3]">
                          {formatDisplayNumber(idx + 1, settings.numeralStyle)}
                        </td>
                        <td className="py-3 px-4 font-black text-[#1E293B] dark:text-[#FFFFFF]">
                          {row.subject.name}
                        </td>

                        {canonicalSelectedPeriods.map((period) => {
                          const cell = row.cells[period];
                          if (!cell || cell.passRate === null) {
                            return (
                              <td key={period} className="py-3 px-3 text-center">
                                <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                                  لا توجد بيانات مكتملة
                                </span>
                              </td>
                            );
                          }
                          return (
                            <td key={period} className="py-3 px-3 text-center">
                              <div className="font-mono tabular-nums font-black text-[#1E293B] dark:text-[#FFFFFF]">
                                {formatPassRatePercent(cell.passRate)}
                              </div>
                              <div className="text-[10px] font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3]">
                                ({formatDisplayNumber(cell.passedCount, settings.numeralStyle)} / {formatDisplayNumber(cell.completedCount, settings.numeralStyle)})
                              </div>
                            </td>
                          );
                        })}

                        <td className="py-3 px-4 text-center">
                          {row.changePoints === null ? (
                            <span className="text-[#64748B] dark:text-[#A3A3A3]">—</span>
                          ) : (
                            <div className="flex flex-col items-center">
                              <span
                                className={`font-mono tabular-nums font-black ${trendStyle.text}`}
                              >
                                {row.changePoints > 0
                                  ? `+${formatPointsValue(row.changePoints)} نقطة`
                                  : row.changePoints < 0
                                  ? `-${formatPointsValue(row.changePoints)} نقطة`
                                  : `${formatDisplayNumber(0, settings.numeralStyle)} نقطة`}
                              </span>
                              {row.firstAvailablePeriod && row.lastAvailablePeriod && (
                                <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] whitespace-nowrap">
                                  {GRADE_PERIOD_META[row.firstAvailablePeriod].shortLabel} ←{' '}
                                  {GRADE_PERIOD_META[row.lastAvailablePeriod].shortLabel}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex flex-col gap-1">
                            <span
                              className={`inline-flex items-center gap-1.5 self-start rounded-lg border px-2.5 py-1 text-[11px] font-bold ${trendStyle.bg} ${trendStyle.border} ${trendStyle.text}`}
                            >
                              <TrendIcon className="w-3.5 h-3.5 shrink-0" />
                              <span>{formatNumeralString(row.trendDescription, settings.numeralStyle)}</span>
                            </span>
                            {row.transitions.length > 1 && (
                              <div className="text-[10px] font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3]">
                                {row.transitions
                                  .map((t) => {
                                    const sign =
                                      t.deltaPoints > 0
                                        ? `+${formatPointsValue(t.deltaPoints)}`
                                        : t.deltaPoints < 0
                                        ? `-${formatPointsValue(t.deltaPoints)}`
                                        : formatDisplayNumber(0, settings.numeralStyle);
                                    return `${GRADE_PERIOD_META[t.fromPeriod].shortLabel}→${GRADE_PERIOD_META[t.toPeriod].shortLabel}: ${sign}`;
                                  })
                                  .join(' · ')}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Official A4 Print & PDF Preview Modal */}
      <PrintPreviewModal
        isOpen={showPrintPreview}
        onClose={() => setShowPrintPreview(false)}
        title={`تقرير مقارنة نسب النجاح — ${activeClass?.name || ''}`}
        subtitle={`${settings.schoolName} · ${activeYear?.name || ''} · ${sectionDisplayName}`}
        defaultOrientation="landscape"
        defaultPageSize="A4"
        availablePageSizes={['A4']}
        suggestedFileName={`تقرير_مقارنة_نسب_النجاح_${activeClass?.name || ''}`}
      >
        <div className="space-y-4 text-slate-900" dir="rtl">
          {/* Official Header */}
          <div className="flex items-center justify-between border-b-2 border-slate-800 pb-3">
            <div className="flex items-center gap-3">
              <SchoolLogo logoUrl={settings.schoolLogo} schoolName={settings.schoolName} size="md" />
              <div>
                <div className="text-base font-black text-slate-950">{settings.schoolName}</div>
                <div className="text-xs font-bold text-slate-600">
                  تقرير مقارنة نسب النجاح بين الفصول الدراسية وتحليل التحسن والتراجع
                </div>
              </div>
            </div>
            <div className="text-left text-[11px] space-y-0.5 text-slate-700 font-bold">
              <div>السنة الدراسية: {formatNumeralString(activeYear?.name || '—', settings.numeralStyle)}</div>
              <div>
                الصف والشعبة: {activeClass?.name || '—'} ({sectionDisplayName})
              </div>
              <div>الفصول المقارنة: {selectedPeriodLabels}</div>
              <div>تاريخ الإعداد: {reportDateText}</div>
            </div>
          </div>

          {/* Summary Strip */}
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="border border-slate-300 rounded-lg p-2 bg-slate-50">
              <div className="text-[10px] font-bold text-slate-600">إجمالي المواد</div>
              <div className="text-base font-black font-mono tabular-nums">{formatDisplayNumber(summary.totalSubjects, settings.numeralStyle)}</div>
            </div>
            <div className="border border-emerald-300 rounded-lg p-2 bg-emerald-50/70">
              <div className="text-[10px] font-bold text-emerald-800">مواد شهدت تحسناً</div>
              <div className="text-base font-black font-mono tabular-nums text-emerald-900">
                {formatDisplayNumber(summary.improvedCount, settings.numeralStyle)}
              </div>
            </div>
            <div className="border border-rose-300 rounded-lg p-2 bg-rose-50/70">
              <div className="text-[10px] font-bold text-rose-800">مواد شهدت تراجعاً</div>
              <div className="text-base font-black font-mono tabular-nums text-rose-900">
                {formatDisplayNumber(summary.declinedCount, settings.numeralStyle)}
              </div>
            </div>
            <div className="border border-amber-300 rounded-lg p-2 bg-amber-50/70">
              <div className="text-[10px] font-bold text-amber-800">مستقرة / نقص بيانات</div>
              <div className="text-base font-black font-mono tabular-nums text-amber-900">
                {formatDisplayNumber(summary.stableCount, settings.numeralStyle)} / {formatDisplayNumber(summary.insufficientCount, settings.numeralStyle)}
              </div>
            </div>
          </div>

          {/* Printable Comparison Table */}
          <table className="results-print-table w-full text-right border-collapse border border-slate-800 text-xs">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-700 py-1.5 px-2 text-center">ت</th>
                <th className="border border-slate-700 py-1.5 px-2">المادة الدراسية</th>
                {canonicalSelectedPeriods.map((period) => (
                  <th key={period} className="border border-slate-700 py-1.5 px-2 text-center">
                    {GRADE_PERIOD_META[period].label}
                  </th>
                ))}
                <th className="border border-slate-700 py-1.5 px-2 text-center">التغير (نقطة مئوية)</th>
                <th className="border border-slate-700 py-1.5 px-2 text-center">التقييم</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr key={row.subject.id}>
                  <td className="border border-slate-400 py-1.5 px-2 text-center font-mono tabular-nums">
                    {formatDisplayNumber(idx + 1, settings.numeralStyle)}
                  </td>
                  <td className="border border-slate-400 py-1.5 px-2 font-bold">
                    {row.subject.name}
                  </td>
                  {canonicalSelectedPeriods.map((period) => {
                    const cell = row.cells[period];
                    return (
                      <td
                        key={period}
                        className="border border-slate-400 py-1.5 px-2 text-center font-mono tabular-nums font-bold"
                      >
                        {cell && cell.passRate !== null
                          ? formatPassRatePercent(cell.passRate)
                          : 'لا توجد بيانات مكتملة'}
                      </td>
                    );
                  })}
                  <td className="border border-slate-400 py-1.5 px-2 text-center font-mono tabular-nums font-black">
                    {row.changePoints === null
                      ? '—'
                      : row.changePoints > 0
                      ? `+${formatPointsValue(row.changePoints)}`
                      : row.changePoints < 0
                      ? `-${formatPointsValue(row.changePoints)}`
                      : formatDisplayNumber(0, settings.numeralStyle)}
                  </td>
                  <td className="border border-slate-400 py-1.5 px-2 text-center text-[11px] font-bold">
                    {formatNumeralString(row.trendDescription, settings.numeralStyle)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Printable Comparison Chart */}
          <div className="pt-2 border-t border-slate-300">
            <TermComparisonChart
              rows={rows}
              selectedPeriods={canonicalSelectedPeriods}
              forPrint
              numeralStyle={settings.numeralStyle}
            />
          </div>

          {/* Official Signatures */}
          <div className="print-signatures-block grid grid-cols-2 gap-8 pt-4 text-xs font-bold text-slate-800">
            <div className="text-center">
              <div>رئيس اللجنة الامتحانية</div>
              <div className="mt-1 text-slate-600">{settings.examCommitteeHead || '—'}</div>
            </div>
            <div className="text-center">
              <div>مدير المدرسة</div>
              <div className="mt-1 text-slate-600">{settings.directorName || '—'}</div>
            </div>
          </div>
        </div>
      </PrintPreviewModal>
    </div>
  );
};
