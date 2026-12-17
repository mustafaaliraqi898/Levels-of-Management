import React, { useState, useMemo, useEffect } from 'react';
import {
  AcademicYear,
  SchoolClass,
  Section,
  Subject,
  Student,
  GradeRecord,
  AppSettings,
  ExemptionSettings,
  GeneralExemptionResult,
} from '../../types';
import { db, buildGradeKey } from '../../services/storage';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import {
  evaluateStudentExemption,
} from '../../services/calculations';
import { formatDisplayNumber, formatNumeralString } from '../../utils/numberFormat';
import {
  Award,
  Sliders,
  CheckCircle2,
  XCircle,
  Save,
  Search,
  Filter,
  AlertCircle,
  HelpCircle,
  Printer,
  Sparkles,
  Info,
  Calendar,
  Layers,
  Users,
  Check,
  RotateCcw,
  Database,
  ChevronDown,
  ChevronUp,
  FileText,
} from 'lucide-react';
import { ReportHeader } from '../Common/ReportHeader';
import { ExportCertificatesPdfModal } from './ExportCertificatesPdfModal';
import { PrintPreviewModal } from '../Common/PrintPreviewModal';
import { StudentStatusBadge } from '../Common/StudentStatusBadge';
import { AnimatePresence } from 'motion/react';
import { MotionButton, MotionModal } from '../../motion/primitives';

interface ExemptionViewProps {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  settings: AppSettings;
}

export const ExemptionView: React.FC<ExemptionViewProps> = ({
  academicYears,
  classes,
  sections,
  subjects,
  students,
  grades,
  settings,
}) => {
  // 1. Academic selection filters
  const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];
  const [selectedYearId, setSelectedYearId] = useState<string>(currentYear?.id || '');

  // Ensure year selection valid
  useEffect(() => {
    if (!selectedYearId && currentYear?.id) {
      setSelectedYearId(currentYear.id);
    }
  }, [selectedYearId, currentYear]);

  // Classes & sections available strictly for selected year
  const availableClasses = useMemo(() => {
    return filterClassesByAcademicYear(classes, selectedYearId, currentYear?.id);
  }, [classes, selectedYearId, currentYear?.id]);

  const [selectedClassId, setSelectedClassId] = useState<string>(availableClasses[0]?.id || '');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');

  useEffect(() => {
    if (availableClasses.length > 0) {
      if (!availableClasses.some((c) => c.id === selectedClassId)) {
        setSelectedClassId(availableClasses[0].id);
      }
    } else if (selectedClassId !== '') {
      setSelectedClassId('');
    }
  }, [availableClasses, selectedClassId]);

  const availableSections = useMemo(() => {
    return sections.filter((s) => s.classId === selectedClassId);
  }, [sections, selectedClassId]);

  useEffect(() => {
    if (availableSections.length === 0) {
      if (selectedSectionId !== '') setSelectedSectionId('');
    } else if (availableSections.length === 1) {
      setSelectedSectionId(availableSections[0].id);
    } else {
      if (!availableSections.some((s) => s.id === selectedSectionId)) {
        setSelectedSectionId(availableSections[0].id);
      }
    }
  }, [availableSections, selectedSectionId]);

  // Subjects for the selected class
  const classSubjects = useMemo(() => {
    return subjects
      .filter((s) => s.classId === selectedClassId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [subjects, selectedClassId]);

  // Students in selected year, class, and section
  const sectionStudents = useMemo(() => {
    return students
      .filter(
        (stu) =>
          stu.academicYearId === selectedYearId &&
          stu.classId === selectedClassId &&
          stu.sectionId === selectedSectionId
      )
      .sort((a, b) => a.seatNumber - b.seatNumber);
  }, [students, selectedYearId, selectedClassId, selectedSectionId]);

  const activeYear = academicYears.find((y) => y.id === selectedYearId);
  const activeClass = classes.find((c) => c.id === selectedClassId);
  const activeSection = sections.find((s) => s.id === selectedSectionId);

  // 2. Exemption Settings State (Tied strictly to selectedYearId)
  // 2. Exemption Settings State (Tied strictly to selectedYearId)
  const [savedSettings, setSavedSettings] = useState<ExemptionSettings>(() =>
    db.getExemptionSettings(selectedYearId)
  );

  // Sync savedSettings on selectedYearId or reactive db updates
  useEffect(() => {
    setSavedSettings(db.getExemptionSettings(selectedYearId));
    const unsubscribe = db.subscribe(() => {
      setSavedSettings(db.getExemptionSettings(selectedYearId));
    });
    return () => {
      unsubscribe();
    };
  }, [selectedYearId]);

  // Draft settings state for editing before clicking "حفظ الشروط"
  const [draftSettings, setDraftSettings] = useState<ExemptionSettings>(() =>
    db.getExemptionSettings(selectedYearId)
  );

  // Sync draft settings whenever selectedYearId changes
  useEffect(() => {
    const fresh = db.getExemptionSettings(selectedYearId);
    setDraftSettings(fresh);
    setSaveFeedback(null);
  }, [selectedYearId]);

  // Immediate toggle handlers ensuring 100% sync and instant calculation update
  const handleToggleGeneralExemption = (enabled: boolean) => {
    const updated: ExemptionSettings = {
      ...draftSettings,
      academicYearId: selectedYearId,
      isGeneralExemptionEnabled: enabled,
      isConfigured: true,
      updatedAt: new Date().toISOString(),
    };
    setDraftSettings(updated);
    db.saveExemptionSettings(updated);
  };

  const handleToggleIndividualExemption = (enabled: boolean) => {
    const updated: ExemptionSettings = {
      ...draftSettings,
      academicYearId: selectedYearId,
      isIndividualExemptionEnabled: enabled,
      isConfigured: true,
      updatedAt: new Date().toISOString(),
    };
    setDraftSettings(updated);
    db.saveExemptionSettings(updated);
  };

  // Track if there are unsaved draft changes
  const isDirty = useMemo(() => {
    return (
      draftSettings.generalMinAverage !== savedSettings.generalMinAverage ||
      draftSettings.generalMinSubjectScore !== savedSettings.generalMinSubjectScore ||
      draftSettings.enableGeneralJabr !== savedSettings.enableGeneralJabr ||
      draftSettings.individualMinScore !== savedSettings.individualMinScore ||
      draftSettings.isGeneralExemptionEnabled !== savedSettings.isGeneralExemptionEnabled ||
      draftSettings.isIndividualExemptionEnabled !== savedSettings.isIndividualExemptionEnabled ||
      draftSettings.isConfigured !== savedSettings.isConfigured
    );
  }, [draftSettings, savedSettings]);

  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const handleSaveSettings = () => {
    const toSave: ExemptionSettings = {
      ...draftSettings,
      academicYearId: selectedYearId,
      isConfigured: true,
      updatedAt: new Date().toISOString(),
    };
    db.saveExemptionSettings(toSave);
    setSaveFeedback('تم حفظ واعتماد شروط الإعفاء للعام الدراسي بنجاح!');
    setTimeout(() => {
      setSaveFeedback(null);
    }, 4000);
  };

  const handleResetToDefaults = () => {
    const defaults = db.getDefaultExemptionSettings(selectedYearId);
    setDraftSettings(defaults);
    db.saveExemptionSettings(defaults);
  };

  // 3. View filters and tabs
  const [activeTab, setActiveTab] = useState<'general' | 'individual'>('general');
  const [searchQuery, setSearchQuery] = useState('');
  const [individualSubjectFilter, setIndividualSubjectFilter] = useState<string>('all');
  const [showNearEligible, setShowNearEligible] = useState<boolean>(false);

  // 4. Evaluation of all students for the selected class/section using the SAVED settings
  const evaluatedResults: GeneralExemptionResult[] = useMemo(() => {
    return sectionStudents.map((student) => {
      // Map grades for each subject of this student
      const studentGrades: Record<string, GradeRecord | undefined> = {};
      classSubjects.forEach((sub) => {
        const key = buildGradeKey(
          selectedYearId,
          selectedClassId,
          selectedSectionId,
          sub.id,
          student.id
        );
        studentGrades[sub.id] = grades[key];
      });

      return evaluateStudentExemption(
        student,
        classSubjects,
        studentGrades,
        savedSettings,
        settings.roundingRule
      );
    });
  }, [
    sectionStudents,
    classSubjects,
    selectedYearId,
    selectedClassId,
    selectedSectionId,
    grades,
    savedSettings,
    settings.roundingRule,
  ]);

  // Filtered General Exemption Results:
  // Default: ONLY students who are actually eligible ('معفى عام')
  // If showNearEligible is active: ALSO show students with meetsAverage and strictly 1 or 2 subjects < minSubjectScore ('قريب من الاستحقاق')
  const filteredGeneralResults = useMemo(() => {
    const base = evaluatedResults.filter((r) => {
      if (savedSettings.isGeneralExemptionEnabled && r.status === 'معفى عام') return true;
      if (showNearEligible && r.isNearEligible) return true;
      return false;
    });

    if (!searchQuery.trim()) return base;
    const q = searchQuery.trim().toLowerCase();
    return base.filter(
      (r) =>
        r.student.name.toLowerCase().includes(q) ||
        (r.student.registrationNumber && r.student.registrationNumber.includes(q))
    );
  }, [evaluatedResults, showNearEligible, searchQuery]);

  // Students strictly eligible for General Exemption ('معفى عام') in current active selection
  const strictlyGeneralExemptStudents = useMemo(() => {
    return evaluatedResults
      .filter((r) => savedSettings.isGeneralExemptionEnabled && r.status === 'معفى عام')
      .map((r) => r.student);
  }, [evaluatedResults]);

  // Certificate selection & modal states
  const [selectedForCertificateIds, setSelectedForCertificateIds] = useState<string[]>([]);
  const [isExportPdfModalOpen, setIsExportPdfModalOpen] = useState(false);
  const [noStudentSelectedNotice, setNoStudentSelectedNotice] = useState<string | null>(null);

  // Auto-select all eligible students whenever active class/section/evaluation changes
  useEffect(() => {
    setSelectedForCertificateIds(strictlyGeneralExemptStudents.map((s) => s.id));
  }, [strictlyGeneralExemptStudents]);

  const toggleStudentForCertificate = (studentId: string) => {
    setSelectedForCertificateIds((prev) =>
      prev.includes(studentId)
        ? prev.filter((id) => id !== studentId)
        : [...prev, studentId]
    );
  };

  const toggleSelectAllForCertificates = () => {
    if (selectedForCertificateIds.length === strictlyGeneralExemptStudents.length) {
      setSelectedForCertificateIds([]);
    } else {
      setSelectedForCertificateIds(strictlyGeneralExemptStudents.map((s) => s.id));
    }
  };

  const handleOpenExportCertificates = () => {
    if (selectedForCertificateIds.length === 0) {
      setNoStudentSelectedNotice(
        strictlyGeneralExemptStudents.length === 0
          ? 'لا يوجد طلبة معفون عاماً في هذا الصف والشعبة حالياً لإصدار شهادات لهم.'
          : 'يرجى تحديد طالب واحد على الأقل من قائمة الطلبة المعفين عاماً لتصدير شهاداتهم.'
      );
      setTimeout(() => setNoStudentSelectedNotice(null), 5000);
      return;
    }
    setNoStudentSelectedNotice(null);
    setIsExportPdfModalOpen(true);
  };

  // Diagnostics UI state
  const [expandedStudentDiagnosticIds, setExpandedStudentDiagnosticIds] = useState<string[]>([]);
  const [showAllSectionDiagnostic, setShowAllSectionDiagnostic] = useState<boolean>(false);

  const toggleStudentDiagnostic = (studentId: string) => {
    setExpandedStudentDiagnosticIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
    );
  };

  const toggleExpandAllDiagnostics = () => {
    if (expandedStudentDiagnosticIds.length > 0) {
      setExpandedStudentDiagnosticIds([]);
    } else {
      setExpandedStudentDiagnosticIds(filteredIndividualStudents.map((s) => s.student.id));
    }
  };

  // Individual Exemption Eligible Students Grouping:
  // Rules:
  // 1. Evaluate each subject independently (Requirement 5: Individual exemption is independent of General Exemption)
  // 2. Exclude students with 0 qualifying individual subjects
  // 3. For each qualifying student, display their qualifying subjects and diagnostics
  // 4. Group by student so each student appears with all their qualifying subjects
  const eligibleIndividualStudents = useMemo(() => {
    // If individual exemption is disabled for this year, return empty list
    if (!savedSettings.isIndividualExemptionEnabled) return [];

    return evaluatedResults
      .filter((res) => {
        // Keep students who have at least one qualifying individual subject
        const qualifying = res.individualResults.filter(
          (sub) => sub.status === 'مستحق للإعفاء الفردي' && sub.yearlyScore !== null && sub.yearlyScore >= savedSettings.individualMinScore
        );
        return qualifying.length > 0;
      })
      .map((res) => {
        const eligibleSubjects = res.individualResults
          .filter(
            (sub) => sub.status === 'مستحق للإعفاء الفردي' && sub.yearlyScore !== null && sub.yearlyScore >= savedSettings.individualMinScore
          )
          .map((sub) => ({
            subjectId: sub.subjectId,
            subjectName: sub.subjectName,
            yearlyScore: sub.yearlyScore as number,
            requiredScore: sub.requiredScore,
            diagnosticReason: sub.diagnosticReason,
          }));

        return {
          student: res.student,
          isGeneralExempt: res.status === 'معفى عام',
          eligibleSubjects,
          eligibleCount: eligibleSubjects.length,
          requiredScore: savedSettings.individualMinScore,
          allSubjectsResults: res.individualResults,
        };
      });
  }, [evaluatedResults, savedSettings.individualMinScore, savedSettings.isIndividualExemptionEnabled]);

  // Filtered Individual Exemption Students by Search Query & Subject Filter
  const filteredIndividualStudents = useMemo(() => {
    return eligibleIndividualStudents.filter((row) => {
      // Search Filter
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchesName = row.student.name.toLowerCase().includes(q);
        const matchesReg = row.student.registrationNumber && row.student.registrationNumber.includes(q);
        const matchesSub = row.eligibleSubjects.some((s) => s.subjectName.toLowerCase().includes(q));
        if (!matchesName && !matchesReg && !matchesSub) return false;
      }

      // Subject Filter (Filter students eligible in selected subject)
      if (individualSubjectFilter !== 'all') {
        const hasSubject = row.eligibleSubjects.some((s) => s.subjectId === individualSubjectFilter);
        if (!hasSubject) return false;
      }

      return true;
    });
  }, [eligibleIndividualStudents, searchQuery, individualSubjectFilter]);

  // Statistics Summary
  const stats = useMemo(() => {
    const totalStudents = evaluatedResults.length;
    const generalExempt = evaluatedResults.filter((r) => r.status === 'معفى عام').length;
    const nearEligibleCount = evaluatedResults.filter((r) => r.isNearEligible).length;
    const generalIncomplete = evaluatedResults.filter((r) => !r.isComplete).length;
    const generalNotEligible = evaluatedResults.filter((r) => r.status === 'غير مشمول' && !r.isNearEligible).length;

    // Distinct count of students benefiting from Individual Exemption (excluding general exempt)
    const individualExemptCount = eligibleIndividualStudents.length;

    return {
      totalStudents,
      generalExempt,
      nearEligibleCount,
      generalIncomplete,
      generalNotEligible,
      individualExemptCount,
    };
  }, [evaluatedResults, eligibleIndividualStudents]);

  const activeYearObj = academicYears.find((y) => y.id === selectedYearId);

  // Print Action
  const [seedSyncFeedback, setSeedSyncFeedback] = useState<string | null>(null);
  const [showTestCasesGuide, setShowTestCasesGuide] = useState<boolean>(false);

  const handleCompleteSeedData = () => {
    const res = db.completeSeedData();
    if (res.newGradesCount > 0 || res.newStudentsCount > 0 || res.newSubjectsCount > 0) {
      setSeedSyncFeedback(
        `تم استكمال البيانات التجريبية بنجاح: (${res.newGradesCount} سجل درجات جديد، ${res.newStudentsCount} طالب، ${res.newSubjectsCount} مواد).`
      );
    } else {
      setSeedSyncFeedback('جميع البيانات التجريبية مكتملة مسبقاً بنسبة 100% لجميع الصفوف والمواد والطلاب دون أي نواقص.');
    }
    setTimeout(() => {
      setSeedSyncFeedback(null);
    }, 6000);
  };

  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

  const handlePrint = () => {
    setShowPrintPreview(true);
  };

  return (
    <div className="space-y-4 pb-8" dir="rtl">
      {/* 1. Header Bar */}
      <div className="no-print bg-white dark:bg-[#0D0D0D] border border-[#DCE5F2] dark:border-[#242424] rounded-2xl px-4 py-3.5 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-3 app-card-surface">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[#3156C9]/10 dark:bg-[#080808] border border-[#3156C9]/25 dark:border-[#242424] flex items-center justify-center text-[#3156C9] dark:text-[#00D878] shadow-xs">
              <Award className="w-6 h-6 font-bold" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2 flex-wrap">
                الإعفاء العام والفردي
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#3156C9]/10 dark:bg-[#080808] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/25 dark:border-[#242424] font-bold">
                  ضوابط واستحقاق الطلبة
                </span>
              </h1>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          <button
            type="button"
            onClick={() => setIsSettingsModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-[#EDF3FF] hover:bg-[#DFE9FF] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#3156C9] dark:text-[#FFFFFF] border border-[#C9D8FF] dark:border-[#242424] font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
            title="فتح إعدادات شروط الإعفاء للعام الدراسي المحدد"
          >
            <Sliders className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
            <span>إعدادات شروط الإعفاء</span>
          </button>
          {!savedSettings.isConfigured && (
            <span className="px-2.5 py-2 rounded-lg bg-[#FFF5E5] dark:bg-[#080808] border border-[#F0D7A5] dark:border-[#D69B42]/40 text-[#A66A12] dark:text-[#D69B42] text-[10px] font-bold">
              الشروط غير معتمدة
            </span>
          )}
          <button
            type="button"
            onClick={handlePrint}
            className="px-4 py-2.5 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
            title="معاينة وطباعة كشف نتائج الإعفاء الحالي"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة ومعاينة الكشف</span>
          </button>

          <button
            onClick={handleCompleteSeedData}
            className="flex-1 md:flex-initial px-3.5 py-2.5 rounded-xl bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] font-semibold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
            title="التحقق من اكتمال درجات جميع الطلاب والمواد وتحديثها بأمان"
          >
            <Database className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
            استكمال بيانات الاختبار
          </button>
        </div>
      </div>

      <AnimatePresence>
      {isSettingsModalOpen && (
        <MotionModal
          backdropClassName="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 dark:bg-black/80 backdrop-blur-xs p-3 sm:p-6"
          panelClassName="w-full max-w-5xl max-h-[92dvh] overflow-y-auto rounded-2xl shadow-2xl"
          onBackdropClick={() => setIsSettingsModalOpen(false)}
          ariaLabelledBy="exemption-settings-title"
        >

      <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE5F2] dark:border-[#242424] rounded-2xl overflow-hidden shadow-sm app-card-surface">
        <div className="px-4 py-3 bg-[#F5F8FD] dark:bg-[#151515] border-b border-[#DCE5F2] dark:border-[#242424] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-[#3156C9] dark:text-[#00D878]" />
            <h2 className="font-bold text-base sm:text-lg text-[#1E293B] dark:text-[#FFFFFF]">
              <span id="exemption-settings-title">إعدادات شروط الإعفاء للعام الدراسي:</span>
              <span className="text-[#3156C9] dark:text-[#00D878] font-extrabold mr-2">
                {activeYearObj?.name || selectedYearId}
              </span>
            </h2>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
            {isDirty && (
              <span className="text-xs px-2.5 py-1 rounded-full bg-[#D69B42]/10 text-[#B45309] dark:text-[#D69B42] border border-[#D69B42]/30 font-medium flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5" />
                توجد تعديلات بانتظار الحفظ
              </span>
            )}

            <MotionButton
              onClick={handleResetToDefaults}
              className="px-3 py-1.5 rounded-lg bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-medium border border-[#DCE3ED] dark:border-[#242424] transition-colors flex items-center gap-1.5 cursor-pointer"
              title="استعادة القيم الافتراضية المقترحة"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              افتراضي
            </MotionButton>

            <MotionButton
              onClick={handleSaveSettings}
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer shadow-sm bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black"
            >
              <Save className="w-4 h-4" />
              حفظ الشروط
            </MotionButton>
            <MotionButton
              type="button"
              onClick={() => setIsSettingsModalOpen(false)}
              className="px-3 py-2 rounded-xl bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3] text-xs font-bold hover:bg-[#F1F5F9] dark:hover:bg-[#151515] dark:hover:text-[#FFFFFF] transition-colors cursor-pointer"
            >
              إغلاق
            </MotionButton>
          </div>
        </div>

        {/* Success Toast */}
        {saveFeedback && (
          <div className="bg-[#10B981]/10 border-b border-[#10B981]/30 px-5 py-2.5 flex items-center gap-2 text-[#059669] dark:text-[#10B981] text-xs sm:text-sm font-semibold animate-fadeIn">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {saveFeedback}
          </div>
        )}

        <div className="p-3 sm:p-4 space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* أ. شروط الإعفاء العام */}
            <div className="bg-gradient-to-br from-[#F0FAF6] to-[#F8FCFA] dark:from-[#080808] dark:to-[#080808] border border-[#BFE8D7] dark:border-[#242424] rounded-xl p-4 space-y-3 shadow-md">
              <div className="-mx-4 -mt-4 mb-1 px-4 py-3 rounded-t-xl bg-[#DDF5EA] dark:bg-[#151515] border-b border-[#B7E4D0] dark:border-[#242424] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-[#15966B] dark:bg-[#00D878]" />
                  <h3 className="font-bold text-sm sm:text-base text-[#1E293B] dark:text-[#FFFFFF]">
                    أ. شروط الإعفاء العام
                  </h3>
                </div>
                <span className="text-xs text-[#475569] dark:text-[#A3A3A3] bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] px-2 py-0.5 rounded">
                  معدل جميع المواد
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#475569] dark:text-[#A3A3A3] flex items-center justify-between">
                    <span>المعدل العام المطلوب للإعفاء العام</span>
                    <span className="text-[11px] text-[#B45309] dark:text-[#D69B42] font-bold">(افتراضي: 85)</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={50}
                      max={100}
                      step={0.5}
                      value={draftSettings.generalMinAverage}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          generalMinAverage: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-xl px-3 py-2 text-[#1E293B] dark:text-[#FFFFFF] font-bold font-mono tabular-nums text-sm focus:outline-none focus:border-[#2785F5] dark:focus:border-[#00D878] text-center"
                    />
                    <span className="absolute left-3 top-2.5 text-xs text-[#64748B] dark:text-[#A3A3A3]">%</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#475569] dark:text-[#A3A3A3] flex items-center justify-between">
                    <span>أقل درجة مسموحة في أي مادة</span>
                    <span className="text-[11px] text-[#B45309] dark:text-[#D69B42] font-bold">(افتراضي: 75)</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={50}
                      max={100}
                      step={1}
                      value={draftSettings.generalMinSubjectScore}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          generalMinSubjectScore: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-xl px-3 py-2 text-[#1E293B] dark:text-[#FFFFFF] font-bold font-mono tabular-nums text-sm focus:outline-none focus:border-[#2785F5] dark:focus:border-[#00D878] text-center"
                    />
                    <span className="absolute left-3 top-2.5 text-xs text-[#64748B] dark:text-[#A3A3A3]">درجة</span>
                  </div>
                </div>
              </div>

              <div className="mt-2 rounded-xl border border-[#D5C7F3] dark:border-[#242424] bg-[#F6F2FF] dark:bg-[#0D0D0D] p-3 space-y-3 shadow-[inset_3px_0_0_0_#8056C7] dark:shadow-[inset_3px_0_0_0_#00D878]">
                <label className="flex items-start gap-3 cursor-pointer group select-none">
                  <div className="pt-0.5">
                    <input
                      type="checkbox"
                      checked={draftSettings.isGeneralExemptionEnabled}
                      onChange={(e) => handleToggleGeneralExemption(e.target.checked)}
                      className="w-5 h-5 rounded-md text-[#3156C9] bg-white dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] focus:ring-[#2785F5] dark:focus:ring-[#00D878] cursor-pointer accent-[#3156C9] dark:accent-[#00D878]"
                    />
                  </div>
                  <div className="flex-1">
                     <span className="text-xs sm:text-sm font-bold text-[#1E293B] dark:text-[#FFFFFF] group-hover:text-[#3156C9] dark:group-hover:text-[#00D878] transition-colors">
                        تفعيل نظام الإعفاء العام لهذا العام
                     </span>
                     <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-0.5">عند تعطيله، لن يُعتبر أي طالب معفى عاماً، حتى لو استوفى الشروط.</p>
                  </div>
                </label>

                <label className="flex items-start gap-3 cursor-pointer group select-none">
                  <div className="pt-0.5">
                    <input
                      type="checkbox"
                      checked={draftSettings.enableGeneralJabr}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          enableGeneralJabr: e.target.checked,
                        })
                      }
                      className="w-5 h-5 rounded-md text-[#3156C9] bg-white dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] focus:ring-[#2785F5] dark:focus:ring-[#00D878] cursor-pointer accent-[#3156C9] dark:accent-[#00D878]"
                    />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs sm:text-sm font-bold text-[#1E293B] dark:text-[#FFFFFF] group-hover:text-[#3156C9] dark:group-hover:text-[#00D878] transition-colors">
                        تفعيل جبر كسر المعدل العام
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                          draftSettings.enableGeneralJabr
                            ? 'bg-[#10B981]/10 text-[#059669] dark:text-[#00D878] border-[#10B981]/30 dark:border-[#00D878]/30'
                            : 'bg-[#EDF1F7] dark:bg-[#080808] text-[#64748B] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                        }`}
                      >
                        {draftSettings.enableGeneralJabr ? 'مفعّل' : 'معطّل (استخدام المعدل الدقيق)'}
                      </span>
                    </div>

                  </div>
                </label>
              </div>
            </div>

            <div className="bg-gradient-to-br from-[#F1F6FF] to-[#FAFBFF] dark:from-[#080808] dark:to-[#080808] border border-[#C9D9FA] dark:border-[#242424] rounded-xl p-4 space-y-3 flex flex-col justify-between shadow-sm">
              <div>
                <div className="-mx-4 -mt-4 mb-1 px-4 py-3 rounded-t-xl bg-[#E2ECFF] dark:bg-[#151515] border-b border-[#C4D6FA] dark:border-[#242424] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-[#2785F5] dark:bg-[#00D878]" />
                    <h3 className="font-bold text-sm sm:text-base text-[#1E293B] dark:text-[#FFFFFF]">
                      ب. شروط الإعفاء الفردي
                    </h3>
                  </div>
                  <span className="text-xs text-[#475569] dark:text-[#A3A3A3] bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] px-2 py-0.5 rounded">
                    لكل مادة مستقلة
                  </span>
                </div>

                <div className="mt-4 space-y-1.5">
                  <label className="text-xs font-medium text-[#475569] dark:text-[#A3A3A3] flex items-center justify-between">
                    <span>درجة السعي السنوي المطلوبة للإعفاء الفردي</span>
                    <span className="text-[11px] text-[#3156C9] dark:text-[#00D878] font-bold">(افتراضي: 90)</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={50}
                      max={100}
                      step={1}
                      value={draftSettings.individualMinScore}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          individualMinScore: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-xl px-3 py-2 text-[#1E293B] dark:text-[#FFFFFF] font-bold font-mono tabular-nums text-sm focus:outline-none focus:border-[#2785F5] dark:focus:border-[#00D878] text-center"
                    />
                    <span className="absolute left-3 top-2.5 text-xs text-[#64748B] dark:text-[#A3A3A3]">درجة</span>
                  </div>

                  <label className="flex items-start gap-3 cursor-pointer group select-none pt-4 border-t border-[#DCE3ED] dark:border-[#242424]">
                    <div className="pt-0.5">
                      <input
                        type="checkbox"
                        checked={draftSettings.isIndividualExemptionEnabled}
                        onChange={(e) => handleToggleIndividualExemption(e.target.checked)}
                        className="w-5 h-5 rounded-md text-[#3156C9] bg-white dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] focus:ring-[#2785F5] dark:focus:ring-[#00D878] cursor-pointer accent-[#3156C9] dark:accent-[#00D878]"
                      />
                    </div>
                    <div className="flex-1">
                       <span className="text-xs sm:text-sm font-bold text-[#1E293B] dark:text-[#FFFFFF] group-hover:text-[#3156C9] dark:group-hover:text-[#00D878] transition-colors">
                          تفعيل نظام الإعفاء الفردي لهذا العام
                       </span>
                       <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-0.5">عند تعطيله، لن يُعتبر أي طالب معفى فردياً، حتى لو استوفى الشروط.</p>
                    </div>
                  </label>
                </div>
              </div>

            </div>
          </div>
        </div>
      </div>

        </MotionModal>
      )}
      </AnimatePresence>
      {/* 4. Filter Toolbar: Year, Class, Section, and Quick Search */}
      <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE5F2] dark:border-[#242424] rounded-2xl p-3 sm:p-4 shadow-sm space-y-3 app-card-surface">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Year Filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#475569] dark:text-[#A3A3A3] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
              العام الدراسي
            </label>
            <select
              value={selectedYearId}
              onChange={(e) => setSelectedYearId(e.target.value)}
              className="w-full bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl px-3 py-2 text-xs sm:text-sm text-[#1E293B] dark:text-[#FFFFFF] font-medium focus:outline-none focus:border-[#2785F5] dark:focus:border-[#00D878] cursor-pointer"
            >
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {formatNumeralString(y.name, settings.numeralStyle)} {y.isCurrent ? '(الحالي)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Class Filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#475569] dark:text-[#A3A3A3] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
              الصف الدراسي
            </label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl px-3 py-2 text-xs sm:text-sm text-[#1E293B] dark:text-[#FFFFFF] font-medium focus:outline-none focus:border-[#2785F5] dark:focus:border-[#00D878] cursor-pointer"
            >
              {availableClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.stage})
                </option>
              ))}
            </select>
          </div>

          {/* Section Filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#475569] dark:text-[#A3A3A3] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
              الشعبة
            </label>
            <select
              value={selectedSectionId}
              disabled={availableSections.length === 0}
              onChange={(e) => setSelectedSectionId(e.target.value)}
              className={`w-full bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl px-3 py-2 text-xs sm:text-sm text-[#1E293B] dark:text-[#FFFFFF] font-medium focus:outline-none focus:border-[#2785F5] dark:focus:border-[#00D878] cursor-pointer ${
                availableSections.length === 0 ? 'opacity-60 cursor-not-allowed' : ''
              }`}
            >
              {availableSections.length === 0 ? (
                <option value="">(الصف لا يحتوي على شُعب)</option>
              ) : (
                availableSections.map((s) => (
                  <option key={s.id} value={s.id}>
                    شعبة {s.name}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Search Query */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#475569] dark:text-[#A3A3A3] flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
              بحث سريع عن طالب
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="ابحث بالاسم أو رقم القيد..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl pl-8 pr-3 py-2 text-xs sm:text-sm text-[#1E293B] dark:text-[#FFFFFF] placeholder:text-[#64748B] dark:placeholder:text-[#666666] focus:outline-none focus:border-[#2785F5] dark:focus:border-[#00D878]"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute left-2.5 top-2.5 text-[#64748B] hover:text-[#1E293B] dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] cursor-pointer text-xs"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 5. Quick Stats Cards */}
        <div className="flex items-center gap-2 pt-2 border-t border-[#DCE5F2] dark:border-[#242424]">
          <Award className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
          <h3 className="text-xs font-black text-[#29466F] dark:text-[#FFFFFF]">ملخص نتائج الشعبة</h3>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div data-sa-kpi="blue" className="rounded-2xl border border-[#C9DDFB] dark:border-[#242424] bg-[#E8F1FE] dark:bg-[#080808] p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold leading-snug text-[#2648B3] dark:text-[#A3A3A3]">
                إجمالي طلاب الشعبة
              </span>
              <div data-sa-kpi-icon="true" className="w-8 h-8 rounded-xl bg-[#3156C9]/12 dark:bg-[#00D878]/12 text-[#2648B3] dark:text-[#00D878] flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-[#1E293B] dark:text-[#FFFFFF]">
              {formatDisplayNumber(stats.totalStudents, settings.numeralStyle)}
            </div>
          </div>

          <div data-sa-kpi="emerald" className="rounded-2xl border border-[#C3E7D6] dark:border-[#242424] bg-[#E6F6EE] dark:bg-[#080808] p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold leading-snug text-[#0D6A4B] dark:text-[#A3A3A3]">
                المعفون عاماً
              </span>
              <div data-sa-kpi-icon="true" className="w-8 h-8 rounded-xl bg-[#12805C]/12 dark:bg-[#00D878]/12 text-[#0D6A4B] dark:text-[#00D878] flex items-center justify-center shrink-0">
                <Award className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-[#0D6A4B] dark:text-[#00D878]">
              {formatDisplayNumber(stats.generalExempt, settings.numeralStyle)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[#0D6A4B]/80 dark:text-[#A3A3A3] mt-1">
              ({formatDisplayNumber(stats.totalStudents > 0 ? Math.round((stats.generalExempt / stats.totalStudents) * 100) : 0, settings.numeralStyle)}%)
            </div>
          </div>

          <div data-sa-kpi="sky" className="rounded-2xl border border-[#DAD0FA] dark:border-[#242424] bg-[#F0EBFF] dark:bg-[#080808] p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold leading-snug text-[#572BB5] dark:text-[#A3A3A3]">
                مستحقون لإعفاء فردي
              </span>
              <div data-sa-kpi-icon="true" className="w-8 h-8 rounded-xl bg-[#6D3FD6]/12 dark:bg-[#00D878]/12 text-[#572BB5] dark:text-[#00D878] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-[#572BB5] dark:text-[#00D878]">
              {formatDisplayNumber(stats.individualExemptCount, settings.numeralStyle)}
            </div>
            <div className="text-[11px] text-[#572BB5]/80 dark:text-[#A3A3A3] mt-1">
              {savedSettings.isIndividualExemptionEnabled ? 'طالب مستحق' : '(معطّل)'}
            </div>
          </div>

          <div data-sa-kpi="amber" className="rounded-2xl border border-[#E8DCB8] dark:border-[#242424] bg-[#FAF4E4] dark:bg-[#080808] p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold leading-snug text-[#875B0B] dark:text-[#A3A3A3]">
                غير المشمولين
              </span>
              <div data-sa-kpi-icon="true" className="w-8 h-8 rounded-xl bg-[#A87515]/12 dark:bg-amber-500/12 text-[#875B0B] dark:text-amber-400 flex items-center justify-center shrink-0">
                <XCircle className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-[#875B0B] dark:text-amber-400">
              {formatDisplayNumber(stats.generalNotEligible, settings.numeralStyle)}
            </div>
          </div>
        </div>
      </div>

      {/* 6. Tabs to Switch Between General Exemption & Individual Exemption */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#DCE5F2] dark:border-[#242424] pb-2">
        <button
          onClick={() => setActiveTab('general')}
          className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
            activeTab === 'general'
              ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-sm'
              : 'text-[#475569] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] hover:bg-[#EDF1F7] dark:hover:bg-[#151515]'
          }`}
        >
          <Award className="w-4 h-4" />
          نتائج الإعفاء العام
          <span
            className={`px-2 py-0.5 rounded-full text-xs font-bold font-mono tabular-nums ${
              activeTab === 'general'
                ? 'bg-white/20 dark:bg-black/15 text-white dark:text-black'
                : 'bg-[#EDF1F7] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3]'
            }`}
          >
            {showNearEligible && stats.nearEligibleCount > 0
              ? `${formatDisplayNumber(stats.generalExempt, settings.numeralStyle)} (+${formatDisplayNumber(stats.nearEligibleCount, settings.numeralStyle)})`
              : formatDisplayNumber(stats.generalExempt, settings.numeralStyle)}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('individual')}
          className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
            activeTab === 'individual'
              ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-sm'
              : 'text-[#475569] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] hover:bg-[#EDF1F7] dark:hover:bg-[#151515]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          نتائج الإعفاء الفردي في المواد
          <span
            className={`px-2 py-0.5 rounded-full text-xs font-bold font-mono tabular-nums ${
              activeTab === 'individual'
                ? 'bg-white/20 dark:bg-black/15 text-white dark:text-black'
                : 'bg-[#EDF1F7] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3]'
            }`}
          >
            {formatDisplayNumber(stats.individualExemptCount, settings.numeralStyle)}
          </span>
        </button>
      </div>

      {/* 7. SECTION A: RESULTS OF GENERAL EXEMPTION (نتائج الإعفاء العام) */}
      {activeTab === 'general' && (
        <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl overflow-hidden shadow-sm app-card-surface">
          <div className="px-4 py-3.5 bg-[#F5F8FD] dark:bg-[#151515] border-b border-[#DCE5F2] dark:border-[#242424] flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-[#1E293B] dark:text-[#FFFFFF] text-base sm:text-lg flex items-center gap-2">
                <Award className="w-5 h-5 text-[#15966B] dark:text-[#00D878]" />
                قائمة المستحقين للإعفاء العام
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#E8F7F0] dark:bg-[#080808] text-[#087E59] dark:text-[#00D878] border border-[#BFE8D7] dark:border-[#242424]">{formatDisplayNumber(stats.generalExempt, settings.numeralStyle)} طالب</span>
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto justify-end">
              <button
                type="button"
                onClick={handleOpenExportCertificates}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black shadow-sm active:scale-95"
                title="تصدير شهادات شكر وتقدير للإعفاء العام بصيغة PDF للطلبة المحددين"
              >
                <FileText className="w-4 h-4 stroke-[2.5]" />
                <span>تصدير الشهادات PDF</span>
                {strictlyGeneralExemptStudents.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-black font-mono tabular-nums bg-white/20 dark:bg-black/15 text-white dark:text-black">
                    {formatDisplayNumber(selectedForCertificateIds.length, settings.numeralStyle)} / {formatDisplayNumber(strictlyGeneralExemptStudents.length, settings.numeralStyle)}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowNearEligible(!showNearEligible)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer border ${
                  showNearEligible
                    ? 'bg-[#3156C9]/10 dark:bg-[#080808] text-[#3156C9] dark:text-[#00D878] border-[#3156C9]/30 dark:border-[#00D878]/40'
                    : 'bg-[#EDF1F7] dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] border-[#DCE3ED] dark:border-[#242424] hover:bg-[#DCE3ED] dark:hover:bg-[#151515]'
                }`}
                title="إظهار الطلبة الذين يحققون شرط المعدل ولديهم مادة أو مادتان دون الحد الأدنى"
              >
                <div
                  className={`w-4 h-4 rounded flex items-center justify-center border transition-colors ${
                    showNearEligible
                      ? 'bg-[#3156C9] dark:bg-[#00D878] border-[#3156C9] dark:border-[#00D878] text-white dark:text-black font-bold'
                      : 'border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D]'
                  }`}
                >
                  {showNearEligible && <Check className="w-3 h-3 stroke-[3]" />}
                </div>
                <span>إظهار الطلبة الذين لديهم مادة أو مادتان دون الحد الأدنى</span>
                {stats.nearEligibleCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold font-mono tabular-nums bg-[#D69B42]/15 text-[#B45309] dark:text-[#D69B42]">
                    {formatDisplayNumber(stats.nearEligibleCount, settings.numeralStyle)}
                  </span>
                )}
              </button>
            </div>
          </div>

          {showNearEligible && (
            <div className="bg-[#D69B42]/10 dark:bg-[#080808] border-b border-[#D69B42]/25 dark:border-[#242424] px-5 py-2.5 text-xs text-[#B45309] dark:text-[#D69B42] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 shrink-0" />
                <span>
                  يتم حالياً عرض الطلبة المستحقين فعلياً للإعفاء العام بالإضافة إلى الطلبة{' '}
                  <strong className="font-bold">«القريبين من الاستحقاق»</strong> (الذين استوفوا شرط المعدل ولديهم مادة واحدة أو مادتان فقط دون {formatDisplayNumber(savedSettings.generalMinSubjectScore, settings.numeralStyle)}).
                </span>
              </div>
              <span className="text-[11px] font-bold whitespace-nowrap font-mono tabular-nums">
                {formatDisplayNumber(stats.nearEligibleCount, settings.numeralStyle)} طالب قريب
              </span>
            </div>
          )}

          {noStudentSelectedNotice && (
            <div className="bg-[#E35D6A]/10 dark:bg-[#080808] border-b border-[#E35D6A]/30 dark:border-[#E35D6A]/40 px-5 py-3 text-xs sm:text-sm text-[#C83D4B] dark:text-[#E35D6A] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="font-semibold">{noStudentSelectedNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setNoStudentSelectedNotice(null)}
                className="hover:opacity-80 p-1 cursor-pointer"
                aria-label="إغلاق"
              >
                <XCircle className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs sm:text-sm border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-[#EDF1F7] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] font-semibold">
                  <th className="py-3 px-3 text-center w-12">
                    {strictlyGeneralExemptStudents.length > 0 && (
                      <div className="flex items-center justify-center">
                        <input
                          type="checkbox"
                          checked={
                            strictlyGeneralExemptStudents.length > 0 &&
                            selectedForCertificateIds.length === strictlyGeneralExemptStudents.length
                          }
                          onChange={toggleSelectAllForCertificates}
                          title="تحديد أو إلغاء تحديد جميع الطلبة المعفين عاماً لتصدير شهاداتهم"
                          className="w-4 h-4 rounded text-[#3156C9] focus:ring-[#2785F5]/30 bg-white dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] cursor-pointer accent-[#3156C9] dark:accent-[#00D878]"
                        />
                      </div>
                    )}
                  </th>
                  <th className="py-3 px-3 text-center w-14">التسلسل</th>
                  <th className="py-3 px-4">اسم الطالب</th>
                  <th className="py-3 px-3 text-center">المعدل العام</th>
                  <th className="py-3 px-3 text-center">أقل درجة في المواد</th>
                  <th className="py-3 px-4 text-center">حالة الاستحقاق</th>
                  <th className="py-3 px-4">الملاحظات وتفاصيل الاستحقاق</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424]">
                {filteredGeneralResults.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-[#64748B] dark:text-[#A3A3A3]">
                      {searchQuery
                        ? 'لا توجد نتائج مطابقة لبحثك'
                        : 'لا يوجد طلبة مستحقون للإعفاء العام في هذا الصف والشعبة حالياً'}
                    </td>
                  </tr>
                ) : (
                  filteredGeneralResults.map((row, idx) => {
                    const isExempt = row.status === 'معفى عام';
                    const isNear = row.isNearEligible && !isExempt;
                    const isSelected = selectedForCertificateIds.includes(row.student.id);

                    return (
                      <tr
                        key={row.student.id}
                        className={`transition-colors ${
                          isExempt
                            ? isSelected
                              ? 'bg-[#10B981]/10 dark:bg-[#00D878]/10 hover:bg-[#10B981]/15 dark:hover:bg-[#00D878]/15'
                              : 'bg-[#10B981]/[0.05] dark:bg-[#00D878]/[0.04] hover:bg-[#10B981]/10 dark:hover:bg-[#00D878]/10'
                            : isNear
                            ? 'bg-[#D69B42]/10 hover:bg-[#D69B42]/15'
                            : 'hover:bg-[#F8FAFC] dark:hover:bg-[#151515]'
                        }`}
                      >
                        <td className="py-3 px-3 text-center">
                          {isExempt ? (
                            <div className="flex items-center justify-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleStudentForCertificate(row.student.id)}
                                title={`تحديد ${row.student.name} لإصدار شهادة الإعفاء`}
                                className="w-4 h-4 rounded text-[#3156C9] focus:ring-[#2785F5]/30 bg-white dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] cursor-pointer accent-[#3156C9] dark:accent-[#00D878]"
                              />
                            </div>
                          ) : (
                            <span className="text-[#64748B] dark:text-[#A3A3A3] text-xs">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3]">
                          {formatDisplayNumber(idx + 1, settings.numeralStyle)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
                            <span>{row.student.name}</span>
                            <StudentStatusBadge status={row.student.status} />
                            {isExempt && (
                              <span title="معفى عام">
                                <Award className="w-4 h-4 text-[#059669] dark:text-[#00D878] shrink-0" />
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] flex items-center gap-2 mt-0.5">
                            {row.student.registrationNumber && (
                              <span>رقم القيد: {formatNumeralString(row.student.registrationNumber, settings.numeralStyle)}</span>
                            )}
                            {row.student.fatherPhone && (
                              <span>• هاتف الأب: {formatNumeralString(row.student.fatherPhone, settings.numeralStyle)}</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          {row.rawAverage !== null ? (
                            <div className="inline-flex flex-col items-center">
                              <span
                                className={`font-mono tabular-nums font-black text-sm ${
                                  isExempt
                                    ? 'text-[#059669] dark:text-[#00D878]'
                                    : isNear
                                    ? 'text-[#B45309] dark:text-[#D69B42]'
                                    : 'text-[#1E293B] dark:text-[#FFFFFF]'
                                }`}
                              >
                                {formatNumeralString(row.rawAverage.toFixed(2), settings.numeralStyle)}%
                              </span>
                              {row.appliedJabr && row.evaluatedAverage !== null && row.evaluatedAverage !== row.rawAverage && (
                                <span className="text-[10px] text-[#059669] dark:text-[#00D878] font-bold bg-[#10B981]/10 dark:bg-[#00D878]/10 px-1.5 py-0.5 rounded border border-[#10B981]/30 dark:border-[#00D878]/30 mt-0.5">
                                  المعتمد بالجبر: {formatDisplayNumber(row.evaluatedAverage, settings.numeralStyle)}%
                                </span>
                              )}
                              {row.appliedJabr && row.evaluatedAverage !== null && row.evaluatedAverage === row.rawAverage && (
                                <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
                                  (معتمد بالجبر)
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[#64748B] dark:text-[#A3A3A3] font-mono">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          {row.minSubjectScore !== null ? (
                            <div className="inline-flex flex-col items-center">
                              <span
                                className={`font-mono tabular-nums font-bold ${
                                  row.minSubjectScore < savedSettings.generalMinSubjectScore
                                    ? 'text-[#C83D4B] dark:text-[#E35D6A]'
                                    : 'text-[#1E293B] dark:text-[#FFFFFF]'
                                }`}
                              >
                                {formatDisplayNumber(row.minSubjectScore, settings.numeralStyle)}
                              </span>
                              {row.lowestSubjectName && (
                                <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] truncate max-w-[100px]">
                                  ({row.lowestSubjectName})
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[#64748B] dark:text-[#A3A3A3] font-mono">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {isExempt && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-[#10B981]/10 dark:bg-[#00D878]/10 text-[#059669] dark:text-[#00D878] border border-[#10B981]/30 dark:border-[#00D878]/30">
                              <Award className="w-3.5 h-3.5" />
                              معفى عام
                            </span>
                          )}
                          {isNear && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#D69B42]/10 text-[#B45309] dark:text-[#D69B42] border border-[#D69B42]/30">
                              <AlertCircle className="w-3.5 h-3.5" />
                              قريب من الاستحقاق
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {isExempt ? (
                            <span className="text-[#059669] dark:text-[#00D878] flex items-center gap-1 font-medium">
                              <Check className="w-3.5 h-3.5" />
                              مستوفٍ لكافة الشروط المقررة
                            </span>
                          ) : isNear ? (
                            <div className="text-[#475569] dark:text-[#A3A3A3] leading-relaxed">
                              <span className="font-semibold text-[#B45309] dark:text-[#D69B42]">المعدل مستوفٍ ({formatDisplayNumber(row.evaluatedAverage, settings.numeralStyle)}%)</span>
                              <span className="mr-1.5">
                                • لديه {row.subjectsBelowMin?.length === 1 ? 'مادة واحدة' : 'مادتان'} دون الحد الأدنى ({formatDisplayNumber(savedSettings.generalMinSubjectScore, settings.numeralStyle)}):{' '}
                                <strong className="text-[#C83D4B] dark:text-[#E35D6A]">
                                  {row.subjectsBelowMin?.map((s) => `${s.subjectName} (${formatDisplayNumber(s.score, settings.numeralStyle)})`).join('، ')}
                                </strong>
                              </span>
                            </div>
                          ) : (
                            <span className="text-[#64748B] dark:text-[#A3A3A3]">{formatNumeralString(row.reason || '', settings.numeralStyle)}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 8. SECTION B: RESULTS OF INDIVIDUAL EXEMPTION (نتائج الإعفاء الفردي) */}
      {activeTab === 'individual' && (
        <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl overflow-hidden shadow-sm space-y-0 app-card-surface">
          <div className="px-4 py-3.5 bg-[#F5F8FD] dark:bg-[#151515] border-b border-[#DCE5F2] dark:border-[#242424] flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-[#1E293B] dark:text-[#FFFFFF] text-base sm:text-lg flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-[#3156C9] dark:text-[#00D878]" />
                قائمة المستحقين للإعفاء الفردي في المواد
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#EAF0FF] dark:bg-[#080808] text-[#3156B8] dark:text-[#00D878] border border-[#C9D9FA] dark:border-[#242424]">{formatDisplayNumber(stats.individualExemptCount, settings.numeralStyle)} طالب</span>
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto justify-end">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-[#64748B] dark:text-[#A3A3A3] whitespace-nowrap">تصفية بمادة:</span>
                <select
                  value={individualSubjectFilter}
                  onChange={(e) => setIndividualSubjectFilter(e.target.value)}
                  className="bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg px-2.5 py-1.5 text-xs text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#2785F5] dark:focus:border-[#00D878] cursor-pointer"
                >
                  <option value="all">جميع المواد المعتمدة</option>
                  {classSubjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name}
                    </option>
                  ))}
                </select>
              </div>

              {filteredIndividualStudents.length > 0 && (
                <button
                  type="button"
                  onClick={toggleExpandAllDiagnostics}
                  className="px-3 py-1.5 rounded-lg bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-semibold flex items-center gap-1.5 border border-[#DCE3ED] dark:border-[#242424] transition-colors cursor-pointer"
                  title="عرض أو طي جدول تشخيص الدرجات لجميع الطلبة المعروضين"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
                  <span>{expandedStudentDiagnosticIds.length > 0 ? 'طي التشخيص' : 'عرض تشخيص المواد'}</span>
                  {expandedStudentDiagnosticIds.length > 0 ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowAllSectionDiagnostic(!showAllSectionDiagnostic)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                  showAllSectionDiagnostic
                    ? 'bg-[#D69B42]/15 text-[#B45309] dark:text-[#D69B42] border-[#D69B42]/40'
                    : 'bg-[#EDF1F7] dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] border-[#DCE3ED] dark:border-[#242424] hover:bg-[#DCE3ED] dark:hover:bg-[#151515]'
                }`}
                title="فحص درجات جميع طلاب الشعبة ومعرفة أسباب عدم استحقاق المواد"
              >
                <HelpCircle className="w-3.5 h-3.5 text-[#B45309] dark:text-[#D69B42]" />
                <span>{showAllSectionDiagnostic ? 'عرض المستحقين فقط' : 'فحص جميع طلاب الشعبة'}</span>
              </button>
            </div>
          </div>

          {showAllSectionDiagnostic && (
            <div className="bg-[#D69B42]/10 dark:bg-[#080808] border-b border-[#D69B42]/25 dark:border-[#242424] px-5 py-3 text-xs text-[#475569] dark:text-[#A3A3A3] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-[#B45309] dark:text-[#D69B42] shrink-0" />
                <span>
                  يتم حالياً عرض <strong className="text-[#B45309] dark:text-[#D69B42]">تشخيص درجات جميع طلاب الشعبة ({formatDisplayNumber(evaluatedResults.length, settings.numeralStyle)} طالب)</strong> للتحقق من أسباب استحقاق أو عدم استحقاق كل مادة.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAllSectionDiagnostic(false)}
                className="text-xs text-[#B45309] dark:text-[#D69B42] underline font-bold hover:opacity-80 cursor-pointer shrink-0"
              >
                إغلاق وضع الفحص الشامل
              </button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs sm:text-sm border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-[#EDF1F7] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] font-semibold">
                  <th className="py-3 px-3 text-center w-14">التسلسل</th>
                  <th className="py-3 px-4">اسم الطالب</th>
                  <th className="py-3 px-4 text-center">عدد المواد المستحقة</th>
                  <th className="py-3 px-4">المواد المستحقة ودرجة السعي السنوي</th>
                  <th className="py-3 px-4 text-center">درجة الإعفاء المطلوبة</th>
                  <th className="py-3 px-4 text-center">حالة الاستحقاق والإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424]">
                {/* 1. All Students Diagnostics View Mode */}
                {showAllSectionDiagnostic ? (
                  evaluatedResults.map((row, idx) => {
                    const isExpanded = expandedStudentDiagnosticIds.includes(row.student.id);
                    const eligibleSubs = row.individualResults.filter((s) => s.status === 'مستحق للإعفاء الفردي');

                    return (
                      <React.Fragment key={row.student.id}>
                        <tr className="hover:bg-[#F8FAFC] dark:hover:bg-[#333333]/60 transition-colors">
                          <td className="py-3 px-3 text-center font-mono tabular-nums text-[#64748B] dark:text-[#888888]">{formatDisplayNumber(idx + 1, settings.numeralStyle)}</td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
                              <span>{row.student.name}</span>
                              <StudentStatusBadge status={row.student.status} />
                              {row.status === 'معفى عام' && (
                                <span className="text-[10px] bg-[#D69B42]/15 text-[#B45309] dark:text-[#D69B42] border border-[#D69B42]/30 px-2 py-0.5 rounded-full font-bold flex items-center gap-1" title="مشمول بالإعفاء العام أيضاً">
                                  <Award className="w-3 h-3" />
                                  معفى عام أيضاً
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
                              رقم القيد: {row.student.registrationNumber ? formatNumeralString(row.student.registrationNumber, settings.numeralStyle) : '—'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold font-mono tabular-nums border ${
                              eligibleSubs.length > 0
                                ? 'bg-[#2785F5]/10 dark:bg-[#00D878]/10 text-[#3156C9] dark:text-[#00D878] border-[#2785F5]/30 dark:border-[#00D878]/30 font-black'
                                : 'bg-[#EDF1F7] dark:bg-[#080808] text-[#64748B] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                            }`}>
                              {formatDisplayNumber(eligibleSubs.length, settings.numeralStyle)} مواد
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            {eligibleSubs.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {eligibleSubs.map((sub) => (
                                  <span key={sub.subjectId} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#2785F5]/10 dark:bg-[#080808] border border-[#2785F5]/30 dark:border-[#242424] text-xs text-[#3156C9] dark:text-[#00D878]">
                                    <span>{sub.subjectName}</span>
                                    <strong className="font-mono tabular-nums">({formatDisplayNumber(sub.yearlyScore, settings.numeralStyle)})</strong>
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-[#64748B] dark:text-[#A3A3A3] text-xs">لا توجد مواد مستوفية للحد ({formatDisplayNumber(savedSettings.individualMinScore, settings.numeralStyle)})</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3]">{formatDisplayNumber(savedSettings.individualMinScore, settings.numeralStyle)}</td>
                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => toggleStudentDiagnostic(row.student.id)}
                              className="px-2.5 py-1 rounded-lg bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-medium border border-[#DCE3ED] dark:border-[#242424] inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Sparkles className="w-3 h-3 text-[#3156C9] dark:text-[#00D878]" />
                              <span>{isExpanded ? 'إخفاء الفحص' : 'فحص المواد'}</span>
                              {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </button>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-[#F8FAFC] dark:bg-[#080808] border-b border-[#DCE3ED] dark:border-[#242424]">
                            <td colSpan={6} className="p-4">
                              <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-xl p-3.5 space-y-2.5 shadow-xs">
                                <div className="flex items-center justify-between border-b border-[#DCE3ED] dark:border-[#242424] pb-2">
                                  <span className="text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
                                    <Info className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
                                    تقرير تشخيص وفحص درجات المواد للطالب: <strong className="text-[#3156C9] dark:text-[#00D878]">{row.student.name}</strong>
                                  </span>
                                  <span className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                                    الحد المطلوب: {formatDisplayNumber(savedSettings.individualMinScore, settings.numeralStyle)} درجة في السعي السنوي
                                  </span>
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-right text-xs">
                                    <thead>
                                      <tr className="text-[#475569] dark:text-[#A3A3A3] border-b border-[#DCE3ED] dark:border-[#242424] bg-[#EDF1F7] dark:bg-[#151515]">
                                        <th className="py-2 px-3">المادة الدراسية</th>
                                        <th className="py-2 px-3 text-center">درجة السعي المقروءة</th>
                                        <th className="py-2 px-3 text-center">الشرط المطلوب</th>
                                        <th className="py-2 px-3 text-center">استيفاء الدرجة</th>
                                        <th className="py-2 px-3 text-center">حالة تفعيل الإعفاء</th>
                                        <th className="py-2 px-3">النتيجة والتشخيص النهائي</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424]">
                                      {row.individualResults.map((subRes) => (
                                        <tr key={subRes.subjectId} className="hover:bg-[#F8FAFC] dark:hover:bg-[#151515]">
                                          <td className="py-2 px-3 font-semibold text-[#1E293B] dark:text-[#FFFFFF]">{subRes.subjectName}</td>
                                          <td className="py-2 px-3 text-center font-mono tabular-nums font-bold">
                                            {subRes.yearlyScore !== null ? (
                                              <span className={subRes.meetsScoreCondition ? 'text-[#3156C9] dark:text-[#00D878] font-black' : 'text-[#475569] dark:text-[#A3A3A3]'}>
                                                {formatDisplayNumber(subRes.yearlyScore, settings.numeralStyle)}
                                              </span>
                                            ) : (
                                              <span className="text-[#C83D4B] dark:text-[#E35D6A] font-medium">سعي غير مكتمل</span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-center text-[#64748B] dark:text-[#A3A3A3] font-mono tabular-nums">
                                            &gt;= {formatDisplayNumber(subRes.requiredScore, settings.numeralStyle)}
                                          </td>
                                          <td className="py-2 px-3 text-center">
                                            {subRes.meetsScoreCondition ? (
                                              <span className="text-[10px] bg-[#10B981]/10 dark:bg-[#00D878]/10 text-[#059669] dark:text-[#00D878] border border-[#10B981]/30 dark:border-[#00D878]/30 px-2 py-0.5 rounded-full font-bold">
                                                مستوفٍ للدرجة
                                              </span>
                                            ) : subRes.yearlyScore === null ? (
                                              <span className="text-[10px] bg-[#D69B42]/10 text-[#B45309] dark:text-[#D69B42] border border-[#D69B42]/30 px-2 py-0.5 rounded-full font-bold">
                                                نقص رصد
                                              </span>
                                            ) : (
                                              <span className="text-[10px] bg-[#EDF1F7] dark:bg-[#080808] text-[#64748B] dark:text-[#A3A3A3] px-2 py-0.5 rounded-full">
                                                دون الحد
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-center">
                                            {subRes.isExemptionEnabled ? (
                                              <span className="text-[10px] bg-[#2785F5]/10 dark:bg-[#00D878]/10 text-[#3156C9] dark:text-[#00D878] px-2 py-0.5 rounded-full font-bold">
                                                مفعّل
                                              </span>
                                            ) : (
                                              <span className="text-[10px] bg-[#E35D6A]/10 text-[#C83D4B] dark:text-[#E35D6A] px-2 py-0.5 rounded-full font-bold">
                                                معطّل
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-xs">
                                            {subRes.status === 'مستحق للإعفاء الفردي' ? (
                                              <span className="text-[#3156C9] dark:text-[#00D878] font-bold flex items-center gap-1">
                                                <Check className="w-3.5 h-3.5" />
                                                {formatNumeralString(subRes.diagnosticReason || '', settings.numeralStyle)}
                                              </span>
                                            ) : (
                                              <span className="text-[#64748B] dark:text-[#A3A3A3]">
                                                {formatNumeralString(subRes.diagnosticReason || '', settings.numeralStyle)}
                                              </span>
                                            )}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                ) : filteredIndividualStudents.length === 0 ? (
                  /* 2. Normal View: Empty State */
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-[#64748B] dark:text-[#A3A3A3]">
                      {!savedSettings.isIndividualExemptionEnabled ? (
                        <div className="space-y-3 max-w-md mx-auto">
                          <p className="text-[#C83D4B] dark:text-[#E35D6A] font-semibold text-sm">
                            نظام الإعفاء الفردي معطّل حالياً لهذا العام الدراسي بقرار الإدارة.
                          </p>
                          <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] leading-relaxed">
                            لتطبيق الإعفاء الفردي وعرض الطلبة المستحقين، اضغط على زر التفعيل أعلاه أو قم بتفعيله من إعدادات شروط الإعفاء.
                          </p>
                          <button
                            type="button"
                            onClick={() => handleToggleIndividualExemption(true)}
                            className="px-4 py-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black font-bold text-xs inline-flex items-center gap-2 cursor-pointer shadow-sm transition-all"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            تفعيل نظام الإعفاء الفردي فوراً
                          </button>
                        </div>
                      ) : searchQuery || individualSubjectFilter !== 'all' ? (
                        'لا توجد نتائج مطابقة لبحثك أو للمادة المختارة'
                      ) : (
                        <div className="space-y-2 max-w-md mx-auto">
                          <p className="text-[#64748B] dark:text-[#A3A3A3] text-sm">
                            لا يوجد طلبة استوفوا شرط الإعفاء الفردي (سعي سنوي {formatDisplayNumber(savedSettings.individualMinScore, settings.numeralStyle)} فأعلى) في هذا الصف والشعبة حالياً.
                          </p>
                          <button
                            type="button"
                            onClick={() => setShowAllSectionDiagnostic(true)}
                            className="text-xs text-[#3156C9] dark:text-[#00D878] underline hover:opacity-80 font-semibold cursor-pointer"
                          >
                            اضغط هنا لفحص درجات جميع طلاب الشعبة ومعرفة أسباب عدم الاستحقاق
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredIndividualStudents.map((row, idx) => {
                    const isExpanded = expandedStudentDiagnosticIds.includes(row.student.id);

                    return (
                      <React.Fragment key={row.student.id}>
                        <tr className="bg-[#2785F5]/[0.04] dark:bg-[#0D0D0D] hover:bg-[#2785F5]/[0.09] dark:hover:bg-[#151515] transition-colors">
                          <td className="py-3.5 px-3 text-center font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3] font-bold">
                            {formatDisplayNumber(idx + 1, settings.numeralStyle)}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2 flex-wrap">
                              <span>{row.student.name}</span>
                              <StudentStatusBadge status={row.student.status} />
                              {row.isGeneralExempt && (
                                <span className="text-[10px] bg-[#D69B42]/15 text-[#B45309] dark:text-[#D69B42] border border-[#D69B42]/30 px-2 py-0.5 rounded-full font-bold flex items-center gap-1" title="مستوفٍ أيضاً لشروط الإعفاء العام">
                                  <Award className="w-3 h-3" />
                                  معفى عام أيضاً
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] flex items-center gap-2 mt-0.5">
                              {row.student.registrationNumber && (
                                <span>رقم القيد: {formatNumeralString(row.student.registrationNumber, settings.numeralStyle)}</span>
                              )}
                              {row.student.fatherPhone && (
                                <span>• هاتف الأب: {formatNumeralString(row.student.fatherPhone, settings.numeralStyle)}</span>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-[#2785F5]/10 dark:bg-[#00D878]/10 text-[#3156C9] dark:text-[#00D878] border border-[#2785F5]/30 dark:border-[#00D878]/30">
                              {row.eligibleCount === 1
                                ? 'مادة واحدة'
                                : row.eligibleCount === 2
                                ? 'مادتان'
                                : `${formatDisplayNumber(row.eligibleCount, settings.numeralStyle)} مواد`}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex flex-wrap gap-2">
                              {row.eligibleSubjects.map((sub) => (
                                <div
                                  key={sub.subjectId}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#080808] border border-[#2785F5]/30 dark:border-[#242424] shadow-xs"
                                  title={sub.diagnosticReason || 'مستحق للإعفاء الفردي'}
                                >
                                  <span className="text-xs font-medium text-[#1E293B] dark:text-[#FFFFFF]">
                                    {sub.subjectName}
                                  </span>
                                  <span className="font-mono tabular-nums font-black text-xs text-[#3156C9] dark:text-[#00D878] bg-[#2785F5]/10 dark:bg-[#00D878]/10 px-1.5 py-0.5 rounded border border-[#2785F5]/30 dark:border-[#00D878]/30">
                                    {formatDisplayNumber(sub.yearlyScore, settings.numeralStyle)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-center font-mono tabular-nums font-bold text-[#64748B] dark:text-[#A3A3A3]">
                            {formatDisplayNumber(row.requiredScore, settings.numeralStyle)}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <div className="flex flex-col items-center gap-1.5">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-black bg-[#2785F5]/10 dark:bg-[#00D878]/10 text-[#3156C9] dark:text-[#00D878] border border-[#2785F5]/30 dark:border-[#00D878]/30">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                مستحق للإعفاء الفردي
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleStudentDiagnostic(row.student.id)}
                                className="text-[11px] px-2 py-0.5 rounded text-[#64748B] dark:text-[#A3A3A3] hover:text-[#3156C9] dark:hover:text-[#00D878] inline-flex items-center gap-1 transition-colors cursor-pointer"
                                title="عرض فحص وتشخيص درجات جميع المواد لهذا الطالب"
                              >
                                <Sparkles className="w-3 h-3 text-[#3156C9] dark:text-[#00D878]" />
                                <span>{isExpanded ? 'إخفاء التشخيص' : 'تشخيص جميع المواد'}</span>
                                {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              </button>
                            </div>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-[#F8FAFC] dark:bg-[#080808] border-b border-[#DCE3ED] dark:border-[#242424]">
                            <td colSpan={6} className="p-4">
                              <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-xl p-3.5 space-y-2.5 shadow-xs">
                                <div className="flex items-center justify-between border-b border-[#DCE3ED] dark:border-[#242424] pb-2">
                                  <span className="text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
                                    <Info className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
                                    تقرير تشخيص وفحص المواد للطالب: <strong className="text-[#3156C9] dark:text-[#00D878]">{row.student.name}</strong>
                                  </span>
                                  <span className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                                    الحد المطلوب: {formatDisplayNumber(row.requiredScore, settings.numeralStyle)} درجة في السعي السنوي
                                  </span>
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-right text-xs">
                                    <thead>
                                      <tr className="text-[#475569] dark:text-[#A3A3A3] border-b border-[#DCE3ED] dark:border-[#242424] bg-[#EDF1F7] dark:bg-[#151515]">
                                        <th className="py-2 px-3">المادة الدراسية</th>
                                        <th className="py-2 px-3 text-center">درجة السعي المقروءة</th>
                                        <th className="py-2 px-3 text-center">الشرط المطلوب</th>
                                        <th className="py-2 px-3 text-center">استيفاء الدرجة</th>
                                        <th className="py-2 px-3 text-center">حالة تفعيل الإعفاء</th>
                                        <th className="py-2 px-3">النتيجة والتشخيص النهائي</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424]">
                                      {row.allSubjectsResults.map((subRes) => (
                                        <tr key={subRes.subjectId} className="hover:bg-[#F8FAFC] dark:hover:bg-[#151515]">
                                          <td className="py-2 px-3 font-semibold text-[#1E293B] dark:text-[#FFFFFF]">{subRes.subjectName}</td>
                                          <td className="py-2 px-3 text-center font-mono tabular-nums font-bold">
                                            {subRes.yearlyScore !== null ? (
                                              <span className={subRes.meetsScoreCondition ? 'text-[#3156C9] dark:text-[#00D878] font-black' : 'text-[#475569] dark:text-[#A3A3A3]'}>
                                                {formatDisplayNumber(subRes.yearlyScore, settings.numeralStyle)}
                                              </span>
                                            ) : (
                                              <span className="text-[#C83D4B] dark:text-[#E35D6A] font-medium">سعي غير مكتمل</span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-center text-[#64748B] dark:text-[#A3A3A3] font-mono tabular-nums">
                                            &gt;= {formatDisplayNumber(subRes.requiredScore, settings.numeralStyle)}
                                          </td>
                                          <td className="py-2 px-3 text-center">
                                            {subRes.meetsScoreCondition ? (
                                              <span className="text-[10px] bg-[#10B981]/10 dark:bg-[#00D878]/10 text-[#059669] dark:text-[#00D878] border border-[#10B981]/30 dark:border-[#00D878]/30 px-2 py-0.5 rounded-full font-bold">
                                                مستوفٍ للدرجة
                                              </span>
                                            ) : subRes.yearlyScore === null ? (
                                              <span className="text-[10px] bg-[#D69B42]/10 text-[#B45309] dark:text-[#D69B42] border border-[#D69B42]/30 px-2 py-0.5 rounded-full font-bold">
                                                نقص رصد
                                              </span>
                                            ) : (
                                              <span className="text-[10px] bg-[#EDF1F7] dark:bg-[#080808] text-[#64748B] dark:text-[#A3A3A3] px-2 py-0.5 rounded-full">
                                                دون الحد
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-center">
                                            {subRes.isExemptionEnabled ? (
                                              <span className="text-[10px] bg-[#2785F5]/10 dark:bg-[#00D878]/10 text-[#3156C9] dark:text-[#00D878] px-2 py-0.5 rounded-full font-bold">
                                                مفعّل
                                              </span>
                                            ) : (
                                              <span className="text-[10px] bg-[#E35D6A]/10 text-[#C83D4B] dark:text-[#E35D6A] px-2 py-0.5 rounded-full font-bold">
                                                معطّل
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-xs">
                                            {subRes.status === 'مستحق للإعفاء الفردي' ? (
                                              <span className="text-[#3156C9] dark:text-[#00D878] font-bold flex items-center gap-1">
                                                <Check className="w-3.5 h-3.5" />
                                                {formatNumeralString(subRes.diagnosticReason || '', settings.numeralStyle)}
                                              </span>
                                            ) : (
                                              <span className="text-[#64748B] dark:text-[#A3A3A3]">
                                                {formatNumeralString(subRes.diagnosticReason || '', settings.numeralStyle)}
                                              </span>
                                            )}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 8. Export Certificates Multi-page PDF Modal */}
      <AnimatePresence>
      {isExportPdfModalOpen && (
        <ExportCertificatesPdfModal
          isOpen={isExportPdfModalOpen}
          onClose={() => setIsExportPdfModalOpen(false)}
          eligibleStudents={strictlyGeneralExemptStudents}
          initialSelectedStudentIds={selectedForCertificateIds}
          settings={settings}
          templateConfig={db.getCertificateTemplate()}
          academicYearName={activeYear?.name || ''}
          classNameStr={activeClass?.name || ''}
          sectionNameStr={activeSection?.name || ''}
        />
      )}
      </AnimatePresence>

      {/* Unified Interactive Print Preview Modal */}
      <PrintPreviewModal
        isOpen={showPrintPreview}
        onClose={() => setShowPrintPreview(false)}
        title={
          activeTab === 'general'
            ? `كشف الطلبة المشمولين بالإعفاء العام — ${activeClass?.name || ''} (${activeSection?.name || ''})`
            : `كشف الطلبة المشمولين بالإعفاء الفردي — ${activeClass?.name || ''} (${activeSection?.name || ''})`
        }
        subtitle={`استناداً إلى درجات السعي السنوي • العام الدراسي: ${formatNumeralString(activeYear?.name || '', settings.numeralStyle)}`}
        defaultOrientation="landscape"
        suggestedFileName={activeTab === 'general' ? 'كشف_الإعفاء_العام' : 'كشف_الإعفاء_الفردي'}
      >
        <div className="bg-white text-black font-sans p-6 rounded-lg" dir="rtl">
          <ReportHeader
            settings={settings}
            title={
              activeTab === 'general'
                ? `كشف الطلبة المشمولين بالإعفاء العام — ${activeClass?.name || ''} (${activeSection?.name || ''})`
                : `كشف الطلبة المشمولين بالإعفاء الفردي — ${activeClass?.name || ''} (${activeSection?.name || ''})`
            }
            subTitle={`استناداً إلى درجات السعي السنوي • العام الدراسي: ${formatNumeralString(activeYear?.name || '', settings.numeralStyle)}`}
            academicYearName={activeYear?.name}
            classNameStr={activeClass?.name}
            sectionNameStr={activeSection?.name}
          />

          <div className="mt-4">
            <p className="text-xs font-bold text-slate-700 mb-2">
              الصف: {activeClass?.name || '—'} | الشعبة: {activeSection?.name || '—'} | العام الدراسي: {formatNumeralString(activeYear?.name || '', settings.numeralStyle) || '—'}
            </p>
            <table className="w-full border-collapse border border-black text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-black">
                  <th className="border border-black p-2 text-center w-10 font-bold">ت</th>
                  <th className="border border-black p-2 text-right font-bold">اسم الطالب</th>
                  {activeTab === 'general' ? (
                    <>
                      <th className="border border-black p-2 text-center font-bold">المعدل العام</th>
                      <th className="border border-black p-2 text-center font-bold">أدنى درجة درس</th>
                      <th className="border border-black p-2 text-center font-bold">حالة الإعفاء العام</th>
                    </>
                  ) : (
                    <>
                      <th className="border border-black p-2 text-center font-bold">المواد المشمولة بالإعفاء الفردي</th>
                      <th className="border border-black p-2 text-center font-bold">عدد المواد</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {activeTab === 'general' ? (
                  evaluatedResults.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-4 text-center text-slate-500 font-bold">
                        لا توجد نتائج مسجلة لهذه الشعبة.
                      </td>
                    </tr>
                  ) : (
                    evaluatedResults.map((res, idx) => (
                      <tr key={res.student.id} className="border-b border-slate-400">
                        <td className="border border-black p-1.5 text-center font-mono">{formatDisplayNumber(idx + 1, settings.numeralStyle)}</td>
                        <td className="border border-black p-1.5 font-bold">{res.student.name}</td>
                        <td className="border border-black p-1.5 text-center font-mono font-bold">
                          {res.evaluatedAverage !== null ? `${formatDisplayNumber(res.evaluatedAverage, settings.numeralStyle)}%` : '—'}
                        </td>
                        <td className="border border-black p-1.5 text-center font-mono">
                          {res.minSubjectScore !== null ? formatDisplayNumber(res.minSubjectScore, settings.numeralStyle) : '—'}
                        </td>
                        <td className="border border-black p-1.5 text-center font-bold">
                          {res.status === 'معفى عام' ? (
                            <span className="text-emerald-800 font-black">مشمول بالإعفاء العام</span>
                          ) : (
                            <span className="text-slate-600">{formatNumeralString(res.status, settings.numeralStyle)}</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )
                ) : (
                  evaluatedResults.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-4 text-center text-slate-500 font-bold">
                        لا توجد نتائج مسجلة لهذه الشعبة.
                      </td>
                    </tr>
                  ) : (
                    evaluatedResults.map((res, idx) => {
                      const indivExemptSubs = res.individualResults.filter((s) => s.status === 'مستحق للإعفاء الفردي');
                      return (
                        <tr key={res.student.id} className="border-b border-slate-400">
                          <td className="border border-black p-1.5 text-center font-mono">{formatDisplayNumber(idx + 1, settings.numeralStyle)}</td>
                          <td className="border border-black p-1.5 font-bold">{res.student.name}</td>
                          <td className="border border-black p-1.5 text-right font-bold text-blue-900">
                            {indivExemptSubs.length > 0
                              ? indivExemptSubs.map((s) => `${s.subjectName} (${formatDisplayNumber(s.yearlyScore, settings.numeralStyle)})`).join(' ، ')
                              : '—'}
                          </td>
                          <td className="border border-black p-1.5 text-center font-mono font-bold">
                            {formatDisplayNumber(indivExemptSubs.length, settings.numeralStyle)}
                          </td>
                        </tr>
                      );
                    })
                  )
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-8 pt-4 border-t border-black flex justify-end text-right text-xs font-bold text-slate-900">
            <div className="flex flex-col items-center text-center">
              <p className="font-black">مدير المدرسة والختم الرسمي</p>
              <p className="font-black text-sm mt-2">{settings.directorName || ''}</p>
              <div className="mt-8 border-b border-dotted border-black w-36" />
            </div>
          </div>
        </div>
      </PrintPreviewModal>
    </div>
  );
};

