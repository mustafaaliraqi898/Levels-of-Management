import React, { useEffect, useMemo, useState } from 'react';
import {
  AcademicYear,
  AppSettings,
  DecisionGrantRecord,
  GradeRecord,
  MinisterialAssistanceGrant,
  MinisterialEligibilitySettings,
  PassRateSortOption,
  ResultGradeType,
  SchoolClass,
  Section,
  Student,
  Subject,
} from '../../types';
import { db } from '../../services/storage';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import {
  GRADE_PERIOD_META,
  ORDERED_GRADE_PERIODS,
  PASS_RATE_TIER_LABELS,
  computeSubjectPassRates,
  exportPassRatesToExcel,
  formatPassRatePercent,
  sortSubjectPassRates,
} from '../../services/passRateAnalytics';
import { SubjectPassRatesChart } from './SubjectPassRatesChart';
import { formatDisplayNumber, formatNumeralString } from '../../utils/numberFormat';
import { SchoolLogo } from '../Common/SchoolLogo';
import { PrintPreviewModal } from '../Common/PrintPreviewModal';
import {
  AlertTriangle,
  ArrowUpDown,
  BarChart3,
  BookOpen,
  CheckCircle2,
  FileSpreadsheet,
  Filter,
  HelpCircle,
  Inbox,
  Percent,
  Printer,
  Users,
  XCircle,
} from 'lucide-react';

interface SubjectPassRatesViewProps {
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

const TIER_STYLES = {
  high: {
    badgeBg: 'bg-emerald-50 dark:bg-[#00D878]/12',
    badgeBorder: 'border-emerald-200 dark:border-[#00D878]/30',
    badgeText: 'text-emerald-700 dark:text-[#00D878]',
    rowBg: '',
  },
  medium: {
    badgeBg: 'bg-amber-50 dark:bg-amber-500/12',
    badgeBorder: 'border-amber-200 dark:border-amber-500/30',
    badgeText: 'text-amber-700 dark:text-amber-400',
    rowBg: '',
  },
  low: {
    badgeBg: 'bg-rose-50 dark:bg-rose-500/12',
    badgeBorder: 'border-rose-300 dark:border-rose-500/35',
    badgeText: 'text-rose-700 dark:text-rose-400',
    rowBg: 'bg-rose-50/60 dark:bg-[#151515]',
  },
  no_data: {
    badgeBg: 'bg-slate-100 dark:bg-[#080808]',
    badgeBorder: 'border-slate-200 dark:border-[#242424]',
    badgeText: 'text-slate-600 dark:text-[#A3A3A3]',
    rowBg: '',
  },
};

export const SubjectPassRatesView: React.FC<SubjectPassRatesViewProps> = ({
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

  const [selectedPeriod, setSelectedPeriod] = useState<ResultGradeType>('finalScore');
  const [sortBy, setSortBy] = useState<PassRateSortOption>('order');
  const [showPrintPreview, setShowPrintPreview] = useState(false);

  const activeYear = academicYears.find((y) => y.id === selectedYearId);
  const activeClass = classes.find((c) => c.id === selectedClassId);
  const activeSection = sections.find((s) => s.id === selectedSectionId);
  const activePeriodMeta = GRADE_PERIOD_META[selectedPeriod];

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

  const report = useMemo(() => {
    return computeSubjectPassRates(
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
      selectedPeriod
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
    selectedPeriod,
  ]);

  const sortedRows = useMemo(
    () => sortSubjectPassRates(report.rows, sortBy),
    [report.rows, sortBy]
  );

  const lowPassSubjects = useMemo(
    () => sortedRows.filter((r) => r.tier === 'low'),
    [sortedRows]
  );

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
    exportPassRatesToExcel(
      { rows: sortedRows, summary: report.summary },
      {
        schoolName: settings.schoolName,
        academicYearName: activeYear?.name || '—',
        className: activeClass?.name || '—',
        sectionName: sectionDisplayName,
        periodLabel: activePeriodMeta.label,
        reportDate: reportDateText,
      }
    );
  };

  const { summary } = report;
  const hasDataContext = Boolean(activeClass && classSubjects.length > 0 && filteredStudents.length > 0);

  return (
    <div className="flex flex-col gap-5 pb-12" dir="rtl">
      {/* Header Banner */}
      <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-5 sm:p-6 shadow-xs app-card-surface">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-[#3156C9]/10 dark:bg-[#00D878]/12 text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/20 dark:border-[#00D878]/30">
                <BarChart3 className="w-5 h-5" />
              </span>
              <span>نسب النجاح لكل مادة حسب الصف والشعبة</span>
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#A3A3A3] mt-1.5">
              {formatNumeralString('تحليل نسب النجاح والرسوب الفعلية لكل مادة على أساس درجة النجاح الموحدة (50 من 100 فأكثر) مع استبعاد الدرجات غير المكتملة من المقام.', settings.numeralStyle)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={!hasDataContext}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 rounded-xl border border-[#C3E7D6] dark:border-[#242424] bg-[#E6F6EE] dark:bg-[#080808] hover:bg-[#D7F0E4] dark:hover:bg-[#151515] dark:hover:border-[#00D878]/60 px-4 py-2 text-xs font-bold text-[#0D6A4B] dark:text-[#00D878] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>تصدير إلى Excel</span>
            </button>

            <button
              type="button"
              disabled={!hasDataContext}
              onClick={() => setShowPrintPreview(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00BF6A] text-white dark:text-black px-4 py-2 text-xs font-bold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة التقرير A4</span>
            </button>
          </div>
        </div>
      </section>

      {/* Filters Bar */}
      <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF]">
            <Filter className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
            <span>نطاق التحليل والتصفية</span>
          </div>
          <div className="text-[11px] font-medium text-[#64748B] dark:text-[#A3A3A3]">
            {activePeriodMeta.description}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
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
                  {availableSections.length > 1 && (
                    <option value="all">جميع الشعب</option>
                  )}
                  {availableSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      شعبة {s.name}
                    </option>
                  ))}
                </>
              )}
            </select>
          </div>

          {/* Grade Period / Stage */}
          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              الفصل / المرحلة الدراسية
            </label>
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value as ResultGradeType)}
              className="w-full rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] px-3 py-2 text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
            >
              {ORDERED_GRADE_PERIODS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {/* Sort By */}
          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              ترتيب النتائج
            </label>
            <div className="relative">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as PassRateSortOption)}
                className="w-full rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] pr-8 pl-3 py-2 text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
              >
                <option value="order">الترتيب الافتراضي للمواد</option>
                <option value="highest_pass">أعلى نسبة نجاح أولاً</option>
                <option value="lowest_pass">أقل نسبة نجاح أولاً</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Summary KPI Cards (5 Cards) */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div data-sa-kpi="blue" className="rounded-2xl border border-[#C9DDFB] dark:border-[#242424] bg-[#E8F1FE] dark:bg-[#0D0D0D] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#2648B3] dark:text-[#A3A3A3]">
              إجمالي الطلبة
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#3156C9]/12 dark:bg-[#00D878]/12 text-[#2648B3] dark:text-[#00D878] flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-[#1E293B] dark:text-[#FFFFFF]">
            {formatDisplayNumber(summary.totalStudents, settings.numeralStyle)}
          </div>
          <div className="text-[11px] text-[#475569] dark:text-[#A3A3A3] mt-1 font-mono tabular-nums">
            {formatDisplayNumber(classSubjects.length, settings.numeralStyle)} مواد · {formatDisplayNumber(summary.totalExpectedGrades, settings.numeralStyle)} درجة متوقعة
          </div>
        </div>

        <div data-sa-kpi="emerald" className="rounded-2xl border border-[#C3E7D6] dark:border-[#242424] bg-[#E6F6EE] dark:bg-[#0D0D0D] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#0D6A4B] dark:text-[#A3A3A3]">
              إجمالي الناجحين
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#12805C]/12 dark:bg-[#00D878]/12 text-[#0D6A4B] dark:text-[#00D878] flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-[#0D6A4B] dark:text-[#00D878]">
            {formatDisplayNumber(summary.totalPassedGrades, settings.numeralStyle)}
          </div>
          <div className="text-[11px] text-[#0D6A4B]/80 dark:text-[#A3A3A3] mt-1 font-mono tabular-nums">
            من أصل {formatDisplayNumber(summary.totalCompletedGrades, settings.numeralStyle)} درجة مكتملة
          </div>
        </div>

        <div data-sa-kpi="rose" className="rounded-2xl border border-[#F1CCD9] dark:border-[#242424] bg-[#FCECF1] dark:bg-[#0D0D0D] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#992A4F] dark:text-[#A3A3A3]">
              إجمالي الراسبين
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#C2406A]/12 dark:bg-rose-500/12 text-[#992A4F] dark:text-rose-400 flex items-center justify-center">
              <XCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-[#992A4F] dark:text-rose-400">
            {formatDisplayNumber(summary.totalFailedGrades, settings.numeralStyle)}
          </div>
          <div className="text-[11px] text-[#992A4F]/80 dark:text-[#A3A3A3] mt-1">
            {formatNumeralString('درجة دون حد النجاح (50)', settings.numeralStyle)}
          </div>
        </div>

        <div data-sa-kpi="amber" className="rounded-2xl border border-[#E8DCB8] dark:border-[#242424] bg-[#FAF4E4] dark:bg-[#0D0D0D] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#875B0B] dark:text-[#A3A3A3]">
              غير المكتملة
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#A87515]/12 dark:bg-amber-500/12 text-[#875B0B] dark:text-amber-400 flex items-center justify-center">
              <HelpCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-[#875B0B] dark:text-amber-400">
            {formatDisplayNumber(summary.totalIncompleteGrades, settings.numeralStyle)}
          </div>
          <div className="text-[11px] text-[#875B0B]/80 dark:text-[#A3A3A3] mt-1">
            لا تدخل في حساب النسبة
          </div>
        </div>

        <div data-sa-kpi="sky" className="col-span-2 md:col-span-1 rounded-2xl border border-[#DAD0FA] dark:border-[#242424] bg-[#F0EBFF] dark:bg-[#0D0D0D] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#572BB5] dark:text-[#A3A3A3]">
              نسبة النجاح العامة
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#6D3FD6]/12 dark:bg-[#00D878]/12 text-[#572BB5] dark:text-[#00D878] flex items-center justify-center">
              <Percent className="w-4 h-4" />
            </div>
          </div>
          <div
            className={`${
              summary.overallPassRate !== null ? 'text-2xl font-mono tabular-nums' : 'text-sm py-1'
            } font-black text-[#572BB5] dark:text-[#00D878]`}
          >
            {formatPassRatePercent(summary.overallPassRate)}
          </div>
          <div className="text-[11px] text-[#572BB5]/80 dark:text-[#A3A3A3] mt-1">
            محتسبة من مجموع الدرجات المكتملة
          </div>
        </div>
      </section>

      {/* Alert for Low Pass Rate Subjects */}
      {lowPassSubjects.length > 0 && (
        <section className="rounded-2xl border border-rose-200 dark:border-rose-500/35 bg-rose-50/90 dark:bg-[#0D0D0D] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start sm:items-center gap-2.5 text-xs font-bold text-rose-800 dark:text-[#FFFFFF]">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              {formatNumeralString('مواد تحتاج إلى متابعة عاجلة (نسبة النجاح أقل من 50%):', settings.numeralStyle)}{' '}
              {lowPassSubjects
                .map((r) => `${r.subject.name} (${formatPassRatePercent(r.passRate)})`)
                .join(' · ')}
            </span>
          </div>
          <span className="text-[11px] font-bold text-rose-700 dark:text-rose-400 shrink-0">
            {formatDisplayNumber(lowPassSubjects.length, settings.numeralStyle)} مادة منخفضة النجاح
          </span>
        </section>
      )}

      {/* Empty State or Data Visualization + Table */}
      {!hasDataContext ? (
        <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] py-16 px-6 text-center flex flex-col items-center justify-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-[#F4F6FA] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex items-center justify-center text-[#64748B] dark:text-[#A3A3A3]">
            <Inbox className="w-7 h-7" />
          </div>
          <h3 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">
            لا توجد بيانات طلاب أو مواد كافية ضمن هذا التحديد
          </h3>
          <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] max-w-md">
            اختر سنة دراسية وصفاً وشعبة يحتويان على طلاب ومواد مسجلة لعرض نسب النجاح والرسوب.
          </p>
        </section>
      ) : (
        <>
          {/* Visual Distribution Chart */}
          <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
                <span>المؤشر البصري لنسب النجاح — {activePeriodMeta.label}</span>
              </h2>
              <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                {activeClass?.name} · {sectionDisplayName}
              </span>
            </div>
            <SubjectPassRatesChart rows={sortedRows} numeralStyle={settings.numeralStyle} />
          </section>

          {/* Organized Table */}
          <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-[#F4F6FA] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] text-[11px] font-bold text-[#475569] dark:text-[#A3A3A3]">
                    <th className="py-3 px-4 w-12 text-center">ت</th>
                    <th className="py-3 px-4">المادة الدراسية</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap">إجمالي الطلبة</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap">الدرجات المكتملة</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap">الناجحون</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap">الراسبون</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap">غير مكتمل</th>
                    <th className="py-3 px-4 min-w-[165px]">نسبة النجاح</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap">نسبة الرسوب</th>
                    <th className="py-3 px-4 whitespace-nowrap">التقييم</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424] text-xs">
                  {sortedRows.map((row, idx) => {
                    const tierStyle = TIER_STYLES[row.tier];
                    return (
                      <tr
                        key={row.subject.id}
                        className={`hover:bg-[#F8FAFF] dark:hover:bg-[#151515] transition-colors ${tierStyle.rowBg}`}
                      >
                        <td className="py-3 px-4 text-center font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3]">
                          {formatDisplayNumber(idx + 1, settings.numeralStyle)}
                        </td>
                        <td className="py-3 px-4 font-black text-[#1E293B] dark:text-[#FFFFFF]">
                          {row.subject.name}
                        </td>
                        <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-[#334155] dark:text-[#A3A3A3]">
                          {formatDisplayNumber(row.totalStudents, settings.numeralStyle)}
                        </td>
                        <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-[#334155] dark:text-[#A3A3A3]">
                          {formatDisplayNumber(row.completedCount, settings.numeralStyle)}
                        </td>
                        <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-emerald-700 dark:text-[#00D878]">
                          {formatDisplayNumber(row.passedCount, settings.numeralStyle)}
                        </td>
                        <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400">
                          {formatDisplayNumber(row.failedCount, settings.numeralStyle)}
                        </td>
                        <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400">
                          {formatDisplayNumber(row.incompleteCount, settings.numeralStyle)}
                        </td>
                        <td className="py-3 px-4">
                          {row.passRate !== null ? (
                            <div className="flex items-center gap-2.5">
                              <div className="flex-1 h-2 rounded-full bg-[#EDF1F7] dark:bg-[#151515] overflow-hidden min-w-[70px]">
                                <div
                                  className={`h-full rounded-full ${
                                    row.tier === 'high'
                                      ? 'bg-[#10B981] dark:bg-[#00D878]'
                                      : row.tier === 'medium'
                                      ? 'bg-[#D69B42]'
                                      : 'bg-[#E35D6A]'
                                  }`}
                                  style={{ width: `${row.passRate}%` }}
                                />
                              </div>
                              <span
                                className={`font-mono tabular-nums font-black min-w-[46px] text-left ${tierStyle.badgeText}`}
                              >
                                {formatPassRatePercent(row.passRate)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                              لا توجد بيانات مكتملة
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-[#475569] dark:text-[#A3A3A3]">
                          {row.failRate !== null ? formatPassRatePercent(row.failRate) : '—'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-bold ${tierStyle.badgeBg} ${tierStyle.badgeBorder} ${tierStyle.badgeText}`}
                          >
                            {PASS_RATE_TIER_LABELS[row.tier]}
                          </span>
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
        title={`تقرير نسب النجاح — ${activeClass?.name || ''}`}
        subtitle={`${settings.schoolName} · ${activeYear?.name || ''} · ${sectionDisplayName} · ${activePeriodMeta.label}`}
        defaultOrientation="portrait"
        defaultPageSize="A4"
        availablePageSizes={['A4']}
        suggestedFileName={`تقرير_نسب_النجاح_${activeClass?.name || ''}_${activePeriodMeta.shortLabel}`}
      >
        <div className="space-y-4 text-slate-900" dir="rtl">
          {/* Official School Report Header */}
          <div className="flex items-center justify-between border-b-2 border-slate-800 pb-3">
            <div className="flex items-center gap-3">
              <SchoolLogo logoUrl={settings.schoolLogo} schoolName={settings.schoolName} size="md" />
              <div>
                <div className="text-base font-black text-slate-950">{settings.schoolName}</div>
                <div className="text-xs font-bold text-slate-600">
                  تقرير تحليل نسب النجاح حسب المادة الدراسية
                </div>
              </div>
            </div>
            <div className="text-left text-[11px] space-y-0.5 text-slate-700 font-bold">
              <div>السنة الدراسية: {formatNumeralString(activeYear?.name || '—', settings.numeralStyle)}</div>
              <div>
                الصف والشعبة: {activeClass?.name || '—'} ({sectionDisplayName})
              </div>
              <div>الفترة: {activePeriodMeta.label}</div>
              <div>تاريخ الإعداد: {reportDateText}</div>
            </div>
          </div>

          {/* Summary Row */}
          <div className="grid grid-cols-5 gap-2 text-center">
            <div className="border border-slate-300 rounded-lg p-2 bg-slate-50">
              <div className="text-[10px] font-bold text-slate-600">إجمالي الطلبة</div>
              <div className="text-base font-black font-mono tabular-nums">{formatDisplayNumber(summary.totalStudents, settings.numeralStyle)}</div>
            </div>
            <div className="border border-emerald-300 rounded-lg p-2 bg-emerald-50/70">
              <div className="text-[10px] font-bold text-emerald-800">الناجحون</div>
              <div className="text-base font-black font-mono tabular-nums text-emerald-900">
                {formatDisplayNumber(summary.totalPassedGrades, settings.numeralStyle)}
              </div>
            </div>
            <div className="border border-rose-300 rounded-lg p-2 bg-rose-50/70">
              <div className="text-[10px] font-bold text-rose-800">الراسبون</div>
              <div className="text-base font-black font-mono tabular-nums text-rose-900">
                {formatDisplayNumber(summary.totalFailedGrades, settings.numeralStyle)}
              </div>
            </div>
            <div className="border border-amber-300 rounded-lg p-2 bg-amber-50/70">
              <div className="text-[10px] font-bold text-amber-800">غير مكتمل</div>
              <div className="text-base font-black font-mono tabular-nums text-amber-900">
                {formatDisplayNumber(summary.totalIncompleteGrades, settings.numeralStyle)}
              </div>
            </div>
            <div className="border border-indigo-300 rounded-lg p-2 bg-indigo-50/70">
              <div className="text-[10px] font-bold text-indigo-900">نسبة النجاح العامة</div>
              <div className="text-base font-black font-mono tabular-nums text-indigo-950">
                {formatPassRatePercent(summary.overallPassRate)}
              </div>
            </div>
          </div>

          {/* Printable Table */}
          <table className="results-print-table w-full text-right border-collapse border border-slate-800 text-xs">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-700 py-1.5 px-2 text-center">ت</th>
                <th className="border border-slate-700 py-1.5 px-2">المادة الدراسية</th>
                <th className="border border-slate-700 py-1.5 px-2 text-center">الطلبة</th>
                <th className="border border-slate-700 py-1.5 px-2 text-center">مكتمل</th>
                <th className="border border-slate-700 py-1.5 px-2 text-center">ناجح</th>
                <th className="border border-slate-700 py-1.5 px-2 text-center">راسب</th>
                <th className="border border-slate-700 py-1.5 px-2 text-center">غير مكتمل</th>
                <th className="border border-slate-700 py-1.5 px-2 text-center">نسبة النجاح</th>
                <th className="border border-slate-700 py-1.5 px-2 text-center">نسبة الرسوب</th>
                <th className="border border-slate-700 py-1.5 px-2 text-center">التقييم</th>
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((row, idx) => (
                <tr key={row.subject.id}>
                  <td className="border border-slate-400 py-1.5 px-2 text-center font-mono tabular-nums">
                    {formatDisplayNumber(idx + 1, settings.numeralStyle)}
                  </td>
                  <td className="border border-slate-400 py-1.5 px-2 font-bold">
                    {row.subject.name}
                  </td>
                  <td className="border border-slate-400 py-1.5 px-2 text-center font-mono tabular-nums">
                    {formatDisplayNumber(row.totalStudents, settings.numeralStyle)}
                  </td>
                  <td className="border border-slate-400 py-1.5 px-2 text-center font-mono tabular-nums">
                    {formatDisplayNumber(row.completedCount, settings.numeralStyle)}
                  </td>
                  <td className="border border-slate-400 py-1.5 px-2 text-center font-mono tabular-nums font-bold">
                    {formatDisplayNumber(row.passedCount, settings.numeralStyle)}
                  </td>
                  <td className="border border-slate-400 py-1.5 px-2 text-center font-mono tabular-nums font-bold">
                    {formatDisplayNumber(row.failedCount, settings.numeralStyle)}
                  </td>
                  <td className="border border-slate-400 py-1.5 px-2 text-center font-mono tabular-nums">
                    {formatDisplayNumber(row.incompleteCount, settings.numeralStyle)}
                  </td>
                  <td className="border border-slate-400 py-1.5 px-2 text-center font-mono tabular-nums font-black">
                    {formatPassRatePercent(row.passRate)}
                  </td>
                  <td className="border border-slate-400 py-1.5 px-2 text-center font-mono tabular-nums">
                    {row.failRate !== null ? formatPassRatePercent(row.failRate) : '—'}
                  </td>
                  <td className="border border-slate-400 py-1.5 px-2 text-center text-[11px] font-bold">
                    {PASS_RATE_TIER_LABELS[row.tier]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Printable Chart */}
          <div className="pt-2 border-t border-slate-300">
            <SubjectPassRatesChart rows={sortedRows} forPrint numeralStyle={settings.numeralStyle} />
          </div>

          {/* Official Signatures */}
          <div className="print-signatures-block grid grid-cols-2 gap-8 pt-6 text-xs font-bold text-slate-800">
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
