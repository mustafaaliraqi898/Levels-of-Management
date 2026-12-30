import React, { useState, useMemo, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { EASE_OUT_EXPO, SPRING_SNAPPY } from '../../motion/tokens';
import {
  AcademicYear,
  AdminCardSequenceOrderConfig,
  SchoolClass,
  Section,
  Subject,
  Student,
  GradeRecord,
  GradeStage,
  AppSettings,
  MinisterialEligibilitySettings,
  MinisterialAssistanceGrant,
} from '../../types';
import { db, buildGradeKey } from '../../services/storage';
import { buildGradeEntryAssistanceMap } from '../../services/ministerialEligibility';
import { authService } from '../../services/auth';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import { sortStudentsBySectionOrder } from '../../utils/adminSequenceUtils';
import { formatDisplayNumber, formatNumeralString } from '../../utils/numberFormat';
import { StageSelector } from './StageSelector';
import { GradeTable } from './GradeTable';
import { StudentGradeTable } from './StudentGradeTable';
import {
  Search,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  Printer,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Info,
  Layers,
  Calendar,
  BookOpen,
  Users,
} from 'lucide-react';

interface GradeEntryViewProps {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  settings: AppSettings;
  ministerialEligibilitySettings?: Record<string, MinisterialEligibilitySettings>;
  ministerialAssistanceGrants?: Record<string, MinisterialAssistanceGrant>;
  onNavigateToReports?: () => void;
}

export const GradeEntryView: React.FC<GradeEntryViewProps> = ({
  academicYears,
  classes,
  sections,
  subjects,
  students,
  grades,
  settings,
  ministerialEligibilitySettings,
  ministerialAssistanceGrants,
  onNavigateToReports,
}) => {
  // 1. Sequential selection states
  const currentYear = useMemo(
    () => academicYears.find((y) => y.isCurrent) || academicYears[0],
    [academicYears]
  );
  const [selectedYearId, setSelectedYearId] = useState<string>(currentYear?.id || '');

  const availableClasses = useMemo(() => {
    return filterClassesByAcademicYear(classes, selectedYearId, currentYear?.id);
  }, [classes, selectedYearId, currentYear?.id]);

  const [selectedClassId, setSelectedClassId] = useState<string>(availableClasses[0]?.id || '');

  // Synchronize selectedClassId when availableClasses changes
  React.useEffect(() => {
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

  const displayedSections = useMemo(() => {
    if (availableSections.length > 0) return availableSections;
    // If class has no sections, return a "No Section" entry with ID ''
    return [{ id: '', name: 'بدون شعبة', classId: selectedClassId }];
  }, [availableSections, selectedClassId]);

  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    displayedSections[0]?.id ?? ''
  );

  // Sync selection when class/displayedSections change
  React.useEffect(() => {
    if (displayedSections.length > 0) {
      if (!displayedSections.some((s) => s.id === selectedSectionId)) {
        setSelectedSectionId(displayedSections[0].id);
      }
    } else if (selectedSectionId !== '') {
      setSelectedSectionId('');
    }
  }, [displayedSections, selectedSectionId]);

  const [selectedStage, setSelectedStage] = useState<GradeStage>('term1');

  const availableSubjects = useMemo(
    () =>
      subjects
        .filter((sub) => sub.classId === selectedClassId)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [subjects, selectedClassId]
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    availableSubjects[0]?.id || ''
  );

  // Sync subject if class changes
  React.useEffect(() => {
    if (availableSubjects.length > 0 && !availableSubjects.some((sub) => sub.id === selectedSubjectId)) {
      setSelectedSubjectId(availableSubjects[0].id);
    }
  }, [availableSubjects, selectedSubjectId]);

  // Search filter
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Alternate student-centric grade entry mode (keeps the existing subject mode intact)
  const [entryMode, setEntryMode] = useState<'subject' | 'student'>('subject');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');

  // Current active subject & section details
  const activeClass = useMemo(() => classes.find((c) => c.id === selectedClassId), [classes, selectedClassId]);
  const activeSection = useMemo(() => sections.find((s) => s.id === selectedSectionId), [sections, selectedSectionId]);
  const activeSubject = useMemo(() => subjects.find((sub) => sub.id === selectedSubjectId), [subjects, selectedSubjectId]);
  const isFinalClass = activeClass?.classType === 'final';

  const [adminSequenceOrderConfig, setAdminSequenceOrderConfig] =
    useState<AdminCardSequenceOrderConfig | null>(() =>
      db.getAdminCardSequenceOrder(selectedYearId)
    );

  React.useEffect(() => {
    const syncOrder = () => {
      setAdminSequenceOrderConfig(db.getAdminCardSequenceOrder(selectedYearId));
    };
    syncOrder();
    const unsub = db.subscribe(syncOrder);
    return () => {
      unsub();
    };
  }, [selectedYearId]);

  // Students in this section strictly following the Admin Grade Card saved order
  const sectionStudents = useMemo(() => {
    const filtered = students.filter(
      (s) =>
        s.classId === selectedClassId &&
        (s.sectionId || '') === selectedSectionId &&
        s.academicYearId === selectedYearId
    );
    return sortStudentsBySectionOrder(
      filtered,
      adminSequenceOrderConfig,
      selectedClassId,
      selectedSectionId
    );
  }, [students, selectedClassId, selectedSectionId, selectedYearId, adminSequenceOrderConfig]);

  const gradeEntryAssistanceMap = useMemo(() => {
    if (!selectedYearId || !selectedClassId || !isFinalClass) return {};
    const key = `${selectedYearId}_${selectedClassId}`;
    const elSettings =
      ministerialEligibilitySettings?.[key] ??
      db.getMinisterialEligibilitySettings(selectedYearId, selectedClassId);
    const grants = ministerialAssistanceGrants ?? db.getMinisterialAssistanceGrants();
    return buildGradeEntryAssistanceMap({
      academicYearId: selectedYearId,
      classId: selectedClassId,
      sectionId: selectedSectionId,
      isFinalClass,
      students: sectionStudents,
      subjects: availableSubjects,
      grades,
      settings: elSettings,
      grants,
      roundingRule: settings.roundingRule,
    });
  }, [
    selectedYearId,
    selectedClassId,
    selectedSectionId,
    isFinalClass,
    ministerialEligibilitySettings,
    ministerialAssistanceGrants,
    sectionStudents,
    availableSubjects,
    grades,
    settings.roundingRule,
  ]);

  React.useEffect(() => {
    if (selectedStudentId && !sectionStudents.some((student) => student.id === selectedStudentId)) {
      setSelectedStudentId('');
    }
  }, [sectionStudents, selectedStudentId]);

  const selectedStudentIndex = useMemo(
    () => sectionStudents.findIndex((student) => student.id === selectedStudentId),
    [sectionStudents, selectedStudentId]
  );
  const canGoPrevStudent = sectionStudents.length > 0 && selectedStudentIndex > 0;
  const canGoNextStudent =
    sectionStudents.length > 0 &&
    (selectedStudentIndex === -1 || selectedStudentIndex < sectionStudents.length - 1);

  const handlePrevStudent = () => {
    if (!canGoPrevStudent) return;
    setSelectedStudentId(sectionStudents[selectedStudentIndex - 1].id);
  };

  const handleNextStudent = () => {
    if (!canGoNextStudent) return;
    const nextIdx = selectedStudentIndex === -1 ? 0 : selectedStudentIndex + 1;
    setSelectedStudentId(sectionStudents[nextIdx].id);
  };

  // (Removed unused currentGradesMap derivation to avoid redundant per-edit iteration)

  // Calculate completeness for current stage
  const completionStats = useMemo(() => {
    const total = sectionStudents.length;
    if (total === 0) return { entered: 0, missing: 0, total: 0, percentage: 0, isComplete: false };

    let entered = 0;
    sectionStudents.forEach((student) => {
      const key = buildGradeKey(
        selectedYearId,
        selectedClassId,
        selectedSectionId,
        selectedSubjectId,
        student.id
      );
      const rec = grades[key];
      if (rec) {
        if (selectedStage === 'term1' && rec.term1Score !== null) entered++;
        else if (selectedStage === 'midterm' && rec.midtermScore !== null) entered++;
        else if (selectedStage === 'term2' && rec.term2Score !== null) entered++;
        else if (selectedStage === 'final' && rec.finalExamScore !== null) entered++;
        else if (selectedStage === 'second_round' && rec.secondRoundScore !== null) entered++;
      }
    });

    const missing = total - entered;
    const percentage = Math.round((entered / total) * 100);
    return {
      entered,
      missing,
      total,
      percentage,
      isComplete: missing === 0,
    };
  }, [sectionStudents, grades, selectedStage, selectedYearId, selectedClassId, selectedSectionId, selectedSubjectId]);

  // Handle grade saving with stable callback references for memoized tables
  const handleSaveGrade = useCallback(async (
    studentId: string,
    field: 'term1Score' | 'midtermScore' | 'term2Score' | 'finalExamScore' | 'secondRoundScore',
    fieldArabic: string,
    value: number | null
  ) => {
    return await db.saveGradeField(
      selectedYearId,
      selectedClassId,
      selectedSectionId,
      selectedSubjectId,
      studentId,
      field,
      fieldArabic,
      value
    );
  }, [selectedYearId, selectedClassId, selectedSectionId, selectedSubjectId]);

  const handleSaveStudentGrade = useCallback((
    subjectId: string,
    studentId: string,
    field: 'term1Score' | 'midtermScore' | 'term2Score' | 'finalExamScore' | 'secondRoundScore',
    fieldArabic: string,
    value: number | null
  ) => {
    return db.saveGradeField(
      selectedYearId,
      selectedClassId,
      selectedSectionId,
      subjectId,
      studentId,
      field,
      fieldArabic,
      value
    );
  }, [selectedYearId, selectedClassId, selectedSectionId]);

  const handleChangeStage = useCallback((stage: GradeStage) => {
    setSelectedStage(stage);
  }, []);

  // Export current table view to CSV
  const handleExportCSV = () => {
    if (sectionStudents.length === 0) return;

    let headers = ['الرقم', 'اسم الطالب', 'درجة الفصل الأول'];
    if (selectedStage === 'midterm' || selectedStage === 'term2' || selectedStage === 'final' || selectedStage === 'second_round') {
      headers.push('درجة نصف السنة');
    }
    if (selectedStage === 'term2' || selectedStage === 'final' || selectedStage === 'second_round') {
      headers.push('درجة الفصل الثاني', 'درجة السعي السنوي');
    }
    if (selectedStage === 'final' || selectedStage === 'second_round') {
      headers.push(isFinalClass ? 'درجة الامتحان الوزاري' : 'درجة الامتحان النهائي', 'الدرجة النهائية');
    }
    if (selectedStage === 'second_round') {
      headers.push('درجة الإكمال (الدور الثاني)', 'الدرجة النهائية بعد الإكمال');
    }

    const rows = sectionStudents.map((s, idx) => {
      const key = buildGradeKey(
        selectedYearId,
        selectedClassId,
        selectedSectionId,
        selectedSubjectId,
        s.id
      );
      const rec = grades[key];
      const row = [
        (idx + 1).toString(),
        `"${s.name}"`,
        rec?.term1Score !== null && rec?.term1Score !== undefined ? rec.term1Score.toString() : '',
      ];

      if (selectedStage === 'midterm' || selectedStage === 'term2' || selectedStage === 'final' || selectedStage === 'second_round') {
        row.push(rec?.midtermScore !== null && rec?.midtermScore !== undefined ? rec.midtermScore.toString() : '');
      }
      if (selectedStage === 'term2' || selectedStage === 'final' || selectedStage === 'second_round') {
        row.push(
          rec?.term2Score !== null && rec?.term2Score !== undefined ? rec.term2Score.toString() : '',
          rec?.termYearlyScore !== null && rec?.termYearlyScore !== undefined ? rec.termYearlyScore.toString() : ''
        );
      }
      if (selectedStage === 'final' || selectedStage === 'second_round') {
        row.push(
          rec?.finalExamScore !== null && rec?.finalExamScore !== undefined ? rec.finalExamScore.toString() : '',
          rec?.finalScore !== null && rec?.finalScore !== undefined ? rec.finalScore.toString() : ''
        );
      }
      if (selectedStage === 'second_round') {
        row.push(
          rec?.secondRoundScore !== null && rec?.secondRoundScore !== undefined ? rec.secondRoundScore.toString() : '',
          rec?.secondRoundFinalScore !== null && rec?.secondRoundFinalScore !== undefined ? rec.secondRoundFinalScore.toString() : ''
        );
      }
      return row.join(',');
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `درجات_${activeClass?.name}_شعبة_${activeSection?.name}_مادة_${activeSubject?.name}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const currentRole = authService.getCurrentSession()?.user.role || 'user';
  const isReadOnly = currentRole === 'user';

  return (
    <div className="flex flex-col gap-3.5 pb-8">
      {isReadOnly && (
        <div className="p-3.5 rounded-2xl bg-[#D69B42]/10 border border-[#D69B42]/30 text-[#B45309] dark:text-[#D69B42] text-xs sm:text-sm font-bold flex items-center gap-2.5 no-print shadow-sm">
          <Info className="w-5 h-5 text-[#B45309] dark:text-[#D69B42] shrink-0" />
          <span>وضع المعاينة للقراءة فقط (Read-Only) — يمكنك تصفح الدرجات والإحصائيات وتصدير التقارير بدون إمكانية إدخال أو تعديل الدرجات.</span>
        </div>
      )}

      {/* Compact title bar */}
      <div className="relative isolate overflow-hidden flex flex-col gap-3 rounded-[22px] border border-[#B9D1E8] bg-gradient-to-br from-[#FFFFFF] via-[#F1F7FF] to-[#E5F0FF] px-4 py-4 shadow-sm dark:border-[#242424] dark:bg-[#0D0D0D] dark:from-[#0D0D0D] dark:via-[#0D0D0D] dark:to-[#0D0D0D] dark:shadow-none sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div aria-hidden="true" className="pointer-events-none absolute -left-16 -top-24 h-64 w-64 rounded-full border border-[#2785F5]/15 dark:hidden" />
        <div aria-hidden="true" className="pointer-events-none absolute -left-5 -top-12 h-44 w-44 rounded-full border border-[#2785F5]/15 dark:hidden" />
        <div aria-hidden="true" className="pointer-events-none absolute -left-8 -top-8 h-56 w-56 rounded-full bg-[#2785F5]/10 dark:hidden blur-3xl" />
        <h1 className="relative z-10 text-xl font-black tracking-tight text-[#172B4D] dark:text-[#FFFFFF] sm:text-2xl">
          إدخال وتدقيق درجات الطلاب
        </h1>
        <div className="relative z-10 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#A7E6CF] bg-[#E9F8F1] px-3 py-2 text-[11px] font-bold text-[#087A59] dark:border-[#00D878]/30 dark:bg-[#080808] dark:text-[#00D878]">
            <CheckCircle2 className="h-4 w-4" />
            حفظ لحظي مباشر
          </span>
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-2 rounded-lg border border-[#D8E2F0] bg-[#F1F5FB] px-3 py-2 text-xs font-bold text-[#29466F] transition-colors hover:border-[#3156C9] hover:bg-[#E8EFFB] dark:border-[#242424] dark:bg-[#080808] dark:text-[#FFFFFF] dark:hover:border-[#00D878]/60 dark:hover:bg-[#151515] cursor-pointer"
            title="تصدير جدول الدرجات الحالي إلى ملف CSV / Excel"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#0D9B75] dark:text-[#00D878]" />
            <span>تصدير Excel/CSV</span>
          </button>
          {onNavigateToReports && (
            <button
              type="button"
              onClick={onNavigateToReports}
              className="inline-flex items-center gap-2 rounded-lg bg-[#315BD2] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#274DBB] dark:bg-[#00D878] dark:text-black dark:hover:bg-[#00C06B] dark:shadow-none cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span>طباعة الشيت الرسمي</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary selection panel: class, section and subject are the main focus */}
      <section data-sa-surface="panel" className="relative isolate overflow-hidden rounded-[24px] border border-[#72B9D2] bg-gradient-to-br from-[#F1FBFF] via-[#EAF6FC] to-[#E2F0FA] p-4 shadow-[0_10px_30px_rgba(20,110,150,0.10)] ring-1 ring-[#2785F5]/10 dark:border-[#242424] dark:bg-[#0D0D0D] dark:from-[#0D0D0D] dark:via-[#0D0D0D] dark:to-[#0D0D0D] dark:shadow-none dark:ring-0 sm:p-5">
        <div aria-hidden="true" className="pointer-events-none absolute -left-20 -top-28 h-80 w-80 rounded-full border border-[#2785F5]/15 dark:hidden" />
        <div aria-hidden="true" className="pointer-events-none absolute -left-4 -top-10 h-56 w-56 rounded-full border border-[#2785F5]/15 dark:hidden" />
        <div aria-hidden="true" className="pointer-events-none absolute -left-10 -top-6 h-64 w-64 rounded-full bg-[#2785F5]/10 dark:hidden blur-3xl" />
        <div className="relative z-10 mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#315BD2] text-white shadow-sm dark:bg-[#00D878] dark:text-black">
              <Layers className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-black text-[#19345F] dark:text-[#FFFFFF]">تحديد بيانات الرصد</h2>
              <p className="mt-0.5 text-[10px] font-medium text-[#647A9A] dark:text-[#A3A3A3]">اختر الصف والشعبة والمادة قبل إدخال الدرجات</p>
            </div>
          </div>
          <span className="hidden rounded-full border border-[#C9D8F5] bg-white/80 px-3 py-1 text-[10px] font-bold text-[#3156C9] dark:border-[#242424] dark:bg-[#080808] dark:text-[#A3A3A3] sm:inline-flex">
            بيانات الرصد الحالية
          </span>
        </div>

        <div className="relative z-10 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-2">
          {/* Academic Year - secondary emphasis */}
          <div className="rounded-xl border border-[#B7D2ED] bg-gradient-to-br from-[#EAF3FF] to-[#F7FAFF] p-3 shadow-sm dark:border-[#242424] dark:bg-[#080808] dark:from-[#080808] dark:to-[#080808]">
            <label className="mb-2 flex items-center gap-2 text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
              <Calendar className="h-4 w-4 text-[#3156C9] dark:text-[#00D878]" />
              العام الدراسي
            </label>
            <div className="relative">
              <select
                value={selectedYearId}
                onChange={(e) => setSelectedYearId(e.target.value)}
                className="h-11 w-full appearance-none rounded-lg border border-[#E0E6EF] bg-white px-3 pl-9 text-sm font-bold text-[#334155] outline-none transition-colors focus:border-[#8AA5D8] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] dark:focus:border-[#00D878] cursor-pointer"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {formatNumeralString(y.name, settings.numeralStyle)} {y.isCurrent ? '(الحالي)' : ''}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[#7B8DA8] dark:text-[#A3A3A3]" />
            </div>
          </div>
          {/* School Class */}
          <div className="rounded-xl border border-[#AFC5F5] bg-white/90 p-3 shadow-sm transition-all focus-within:border-[#315BD2] focus-within:ring-2 focus-within:ring-[#315BD2]/15 dark:border-[#242424] dark:bg-[#080808] dark:focus-within:border-[#00D878] dark:focus-within:ring-[#00D878]/15">
            <label className="mb-2 flex items-center gap-2 text-xs font-black text-[#3156A6] dark:text-[#A3A3A3]">
              <Layers className="h-4 w-4 text-[#3156A6] dark:text-[#00D878]" />
              الصف الدراسي
            </label>
            <div className="relative">
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="h-11 w-full appearance-none rounded-lg border border-[#D6E1F3] bg-[#F5F8FE] px-3 pl-9 text-sm font-black text-[#172B4D] outline-none transition-colors focus:border-[#315BD2] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] dark:focus:border-[#00D878] cursor-pointer"
              >
                {availableClasses.length === 0 ? (
                  <option value="">لا توجد صفوف مسجلة لهذا العام</option>
                ) : (
                  availableClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.stage})
                    </option>
                  ))
                )}
              </select>
              <ChevronDown className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[#5272A8] dark:text-[#A3A3A3]" />
            </div>
          </div>

          {/* Section */}
          <div className="rounded-xl border border-[#B8DAD7] bg-white/90 p-3 shadow-sm transition-all focus-within:border-[#0D9488] focus-within:ring-2 focus-within:ring-[#0D9488]/15 dark:border-[#242424] dark:bg-[#080808] dark:focus-within:border-[#00D878] dark:focus-within:ring-[#00D878]/15">
            <label className="mb-2 flex items-center gap-2 text-xs font-black text-[#087E78] dark:text-[#A3A3A3]">
              <Users className="h-4 w-4 text-[#087E78] dark:text-[#00D878]" />
              الشعبة
            </label>
            <div className="relative">
              <select
                value={selectedSectionId}
                onChange={(e) => setSelectedSectionId(e.target.value)}
                className="h-11 w-full appearance-none rounded-lg border border-[#D3E8E5] bg-[#F2FAF9] px-3 pl-9 text-sm font-black text-[#164B4A] outline-none transition-colors focus:border-[#0D9488] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] dark:focus:border-[#00D878] cursor-pointer"
              >
                {displayedSections.length === 0 ? (
                  <option value="">لا توجد شعب لهذا الصف</option>
                ) : (
                  displayedSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id === '' ? s.name : `الشعبة ${s.name}`}
                    </option>
                  ))
                )}
              </select>
              <ChevronDown className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[#278E87] dark:text-[#A3A3A3]" />
            </div>
          </div>

          {/* Subject selector only applies to the existing subject-centric mode */}
          {entryMode === 'subject' && (
          <>
          {/* Subject */}
          <div className="rounded-xl border border-[#8B5CF6] bg-[#6D28D9] bg-gradient-to-br from-[#7C3AED] via-[#8B35D9] to-[#6D28D9] p-3 shadow-[0_8px_20px_rgba(124,58,237,0.24)] ring-1 ring-[#A78BFA]/35 transition-all focus-within:ring-2 focus-within:ring-[#C4B5FD]/60 dark:border-[#00D878]/50 dark:bg-[#080808] dark:from-[#080808] dark:via-[#080808] dark:to-[#080808] dark:shadow-none dark:ring-0 dark:focus-within:border-[#00D878]">
            <label className="mb-2 flex items-center gap-2 text-xs font-black text-white dark:text-[#00D878]">
              <BookOpen className="h-4 w-4" />
              المادة الدراسية
            </label>
            <div className="relative">
              <select
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="h-11 w-full appearance-none rounded-lg border border-white/70 bg-white px-3 pl-9 text-sm font-black text-[#5521A8] outline-none transition-colors focus:border-white focus:ring-2 focus:ring-white/40 dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] dark:focus:border-[#00D878] dark:focus:ring-[#00D878]/20 cursor-pointer"
              >
                {availableSubjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} (النهاية العظمى: {formatDisplayNumber(sub.maxScore, settings.numeralStyle)})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[#7C3AED] dark:text-[#00D878]" />
            </div>
          </div>
          </>
          )}

        </div>
      </section>

      {/* Entry mode switch: the original subject mode remains unchanged */}
      <div className="flex justify-end gap-2 rounded-2xl border border-[#DCE3ED] bg-white/80 p-2 dark:border-[#242424] dark:bg-[#0D0D0D]">
        <motion.button
          type="button"
          onClick={() => setEntryMode('subject')}
          whileTap={{ scale: 0.97 }}
          className={`relative rounded-xl px-4 py-2 text-sm font-bold transition-colors cursor-pointer ${
            entryMode === 'subject'
              ? 'text-white dark:text-black'
              : 'border border-[#DCE3ED] bg-white text-[#475569] hover:border-[#3156C9] dark:border-[#242424] dark:bg-[#080808] dark:text-[#A3A3A3] dark:hover:border-[#00D878]/50 dark:hover:text-white'
          }`}
        >
          {entryMode === 'subject' && (
            <motion.span
              layoutId="grade-entry-mode-pill"
              transition={SPRING_SNAPPY}
              className="absolute inset-0 rounded-xl bg-[#3156C9] shadow-sm dark:bg-[#00D878] pointer-events-none"
            />
          )}
          <span className="relative z-10">الإدخال حسب المادة</span>
        </motion.button>
        <motion.button
          type="button"
          onClick={() => setEntryMode('student')}
          whileTap={{ scale: 0.97 }}
          className={`relative rounded-xl px-4 py-2 text-sm font-bold transition-colors cursor-pointer ${
            entryMode === 'student'
              ? 'text-white dark:text-black'
              : 'border border-[#DCE3ED] bg-white text-[#475569] hover:border-[#3156C9] dark:border-[#242424] dark:bg-[#080808] dark:text-[#A3A3A3] dark:hover:border-[#00D878]/50 dark:hover:text-white'
          }`}
        >
          {entryMode === 'student' && (
            <motion.span
              layoutId="grade-entry-mode-pill"
              transition={SPRING_SNAPPY}
              className="absolute inset-0 rounded-xl bg-[#3156C9] shadow-sm dark:bg-[#00D878] pointer-events-none"
            />
          )}
          <span className="relative z-10">الإدخال حسب الطالب</span>
        </motion.button>
      </div>

      <AnimatePresence initial={false}>
      {entryMode === 'student' && (
        <motion.section
          key="student-entry-selector"
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
          className="rounded-2xl border border-[#B9D1E8] bg-white p-4 shadow-sm dark:border-[#242424] dark:bg-[#0D0D0D]"
        >
          <label className="mb-2 block text-sm font-bold text-[#3156C9] dark:text-[#00D878]">اختيار الطالب لعرض جميع مواده</label>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <select value={selectedStudentId} onChange={(e) => setSelectedStudentId(e.target.value)} className="h-12 w-full sm:flex-1 min-w-0 rounded-xl border border-[#DCE3ED] bg-[#F8FAFC] px-3 text-sm font-bold text-[#1E293B] outline-none focus:border-[#3156C9] dark:border-[#242424] dark:bg-[#080808] dark:text-[#FFFFFF] dark:focus:border-[#00D878]">
              <option value="">-- اختر الطالب --</option>
              {sectionStudents.map((student, idx) => <option key={student.id} value={student.id}>{formatDisplayNumber(idx + 1, settings.numeralStyle)} - {student.name}</option>)}
            </select>
            <div className="flex items-center gap-2 shrink-0">
              <motion.button
                type="button"
                onClick={handlePrevStudent}
                disabled={!canGoPrevStudent}
                whileTap={!canGoPrevStudent ? undefined : { scale: 0.96 }}
                title="الانتقال إلى الطالب السابق"
                className="h-12 flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#DCE3ED] bg-[#F8FAFC] px-3.5 text-xs sm:text-sm font-bold text-[#1E293B] transition-colors hover:border-[#3156C9] hover:bg-[#EEF3FC] hover:text-[#3156C9] disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:border-[#DCE3ED] disabled:hover:bg-[#F8FAFC] disabled:hover:text-[#1E293B] dark:border-[#242424] dark:bg-[#080808] dark:text-[#FFFFFF] dark:hover:border-[#00D878] dark:hover:bg-[#151515] dark:hover:text-[#00D878] dark:disabled:hover:border-[#242424] dark:disabled:hover:bg-[#080808] dark:disabled:hover:text-[#FFFFFF] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4 shrink-0" />
                <span>السابق</span>
              </motion.button>
              <motion.button
                type="button"
                onClick={handleNextStudent}
                disabled={!canGoNextStudent}
                whileTap={!canGoNextStudent ? undefined : { scale: 0.96 }}
                title="الانتقال إلى الطالب التالي"
                className="h-12 flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#DCE3ED] bg-[#F8FAFC] px-3.5 text-xs sm:text-sm font-bold text-[#1E293B] transition-colors hover:border-[#3156C9] hover:bg-[#EEF3FC] hover:text-[#3156C9] disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:border-[#DCE3ED] disabled:hover:bg-[#F8FAFC] disabled:hover:text-[#1E293B] dark:border-[#242424] dark:bg-[#080808] dark:text-[#FFFFFF] dark:hover:border-[#00D878] dark:hover:bg-[#151515] dark:hover:text-[#00D878] dark:disabled:hover:border-[#242424] dark:disabled:hover:bg-[#080808] dark:disabled:hover:text-[#FFFFFF] cursor-pointer"
              >
                <span>التالي</span>
                <ChevronLeft className="w-4 h-4 shrink-0" />
              </motion.button>
            </div>
          </div>
          {selectedStudentId && <p className="mt-2 text-xs text-[#64748B] dark:text-[#A3A3A3]">ستظهر مواد الطالب أدناه، مع الالتزام بتنبيهات تعديل الدرجات وشروط الإعفاء والإكمال.</p>}
        </motion.section>
      )}
      </AnimatePresence>

      {/* 4. Stage Selector (المرحلة الدراسية المطلوبة لإدخال الدرجات) */}
      <StageSelector
        currentStage={selectedStage}
        onChangeStage={handleChangeStage}
      />

      {entryMode === 'subject' && (
      <>
      {/* Status & Completeness Indicator Bar */}
      <div className="relative isolate overflow-hidden bg-gradient-to-br from-[#F0FBF8] via-white to-[#E7F6F2] dark:bg-[#0D0D0D] dark:from-[#0D0D0D] dark:via-[#0D0D0D] dark:to-[#0D0D0D] border border-[#B8DDD4] dark:border-[#242424] rounded-[22px] p-4 shadow-sm dark:shadow-none flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div aria-hidden="true" className="pointer-events-none absolute -left-12 -top-20 h-52 w-52 rounded-full border border-[#0D9488]/15 dark:hidden" />
        {/* Status Indicator */}
        <div className="relative z-10 flex items-center gap-3">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              completionStats.isComplete
                ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#059669] dark:text-[#00D878]'
                : 'bg-[#E35D6A]/10 border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A]'
            }`}
          >
            {completionStats.isComplete ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <AlertCircle className="w-5 h-5" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                حالة الرصد: {completionStats.isComplete ? 'مكتمل بالكامل' : 'توجد درجات ناقصة'}
              </span>
              <span
                className={`text-xs px-2 py-0.5 rounded-md font-bold font-mono tabular-nums border ${
                  completionStats.isComplete
                    ? 'bg-[#10B981]/10 text-[#059669] dark:text-[#00D878] border-[#10B981]/30 dark:border-[#00D878]/30'
                    : 'bg-[#E35D6A]/10 text-[#C83D4B] dark:text-[#E35D6A] border-[#E35D6A]/30'
                }`}
              >
                {formatDisplayNumber(completionStats.percentage, settings.numeralStyle)}%
              </span>
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-0.5 font-medium">
              الدرجات المدخلة: <span className="text-[#059669] dark:text-[#00D878] font-bold font-mono tabular-nums">{formatDisplayNumber(completionStats.entered, settings.numeralStyle)}</span> من أصل <span className="text-[#1E293B] dark:text-[#FFFFFF] font-bold font-mono tabular-nums">{formatDisplayNumber(completionStats.total, settings.numeralStyle)}</span> طالباً ({formatDisplayNumber(completionStats.missing, settings.numeralStyle)} غير مدخلة).
            </p>
          </div>
        </div>

        {/* Student Search Box */}
        <div className="relative z-10 flex items-center gap-3 w-full md:w-auto">
          <div className="relative w-full md:w-72">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث سريع عن طالب بالاسم..."
              className="w-full h-10 pr-9 pl-4 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] placeholder:text-[#64748B] dark:placeholder:text-[#A3A3A3] focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
            />
            <Search className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute right-3 top-3 pointer-events-none" />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs text-[#64748B] hover:text-[#1E293B] dark:text-[#A3A3A3] dark:hover:text-white absolute left-3 top-3 cursor-pointer"
              >
                إلغاء
              </button>
            )}
          </div>
        </div>
      </div>
      </>
      )}

      {/* Main Grade Table */}
      {entryMode === 'subject' ? (

      <GradeTable
        students={sectionStudents}
        grades={grades}
        currentStage={selectedStage}
        maxScore={activeSubject?.maxScore || 100}
        settings={settings}
        searchQuery={searchQuery}
        academicYearId={selectedYearId}
        classId={selectedClassId}
        sectionId={selectedSectionId}
        subjectId={selectedSubjectId}
        classSubjects={availableSubjects}
        isFinalClass={isFinalClass}
        gradeEntryAssistanceMap={gradeEntryAssistanceMap}
        onSaveGrade={handleSaveGrade}
      />
      ) : (
        <div className="flex flex-col gap-4">
          {!selectedStudentId ? (
            <div className="rounded-2xl border border-[#DCE3ED] bg-white p-6 text-center text-sm font-semibold text-[#64748B] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#A3A3A3]">
              اختر طالباً لعرض درجات جميع المواد.
            </div>
          ) : (
            (() => {
              const selectedStudentIdx = sectionStudents.findIndex((student) => student.id === selectedStudentId);
              const selectedStudent = selectedStudentIdx >= 0 ? sectionStudents[selectedStudentIdx] : undefined;
              if (!selectedStudent) return null;
              return (
                <>
                  <div className="relative isolate overflow-hidden rounded-[22px] border border-[#B9D1E8] bg-gradient-to-br from-white via-[#F1F7FF] to-[#E5F0FF] p-4 shadow-sm dark:border-[#242424] dark:bg-[#0D0D0D] dark:from-[#0D0D0D] dark:via-[#0D0D0D] dark:to-[#0D0D0D]">
                    <div aria-hidden="true" className="pointer-events-none absolute -left-10 -top-12 h-40 w-40 rounded-full border border-[#2785F5]/15 dark:hidden" />
                    <div className="relative flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#3156C9] text-lg font-black text-white shadow-sm dark:bg-[#00D878] dark:text-black">{formatDisplayNumber(selectedStudentIdx + 1, settings.numeralStyle)}</span>
                        <div>
                          <h2 className="text-lg font-black text-[#172B4D] dark:text-[#FFFFFF]">{selectedStudent.name}</h2>
                          <p className="mt-1 text-xs font-semibold text-[#64748B] dark:text-[#A3A3A3]">{activeClass?.name || 'الصف'} · {activeSection?.name || 'بدون شعبة'} · {formatNumeralString(academicYears.find((year) => year.id === selectedYearId)?.name || '', settings.numeralStyle)}</p>
                        </div>
                      </div>
                      <span className="rounded-full border border-[#B8DDD4] bg-[#E9F8F1] px-3 py-1.5 text-xs font-bold text-[#087A59] dark:border-[#00D878]/30 dark:bg-[#080808] dark:text-[#00D878]">عرض جميع المواد</span>
                    </div>
                  </div>

                  <StudentGradeTable
                    student={selectedStudent}
                    subjects={availableSubjects}
                    grades={grades}
                    currentStage={selectedStage}
                    settings={settings}
                    academicYearId={selectedYearId}
                    classId={selectedClassId}
                    sectionId={selectedSectionId}
                    isFinalClass={isFinalClass}
                    gradeEntryAssistanceMap={gradeEntryAssistanceMap}
                    onSaveGrade={handleSaveStudentGrade}
                  />
                </>
              );
            })()
          )}
        </div>
      )}

    </div>
  );
};
