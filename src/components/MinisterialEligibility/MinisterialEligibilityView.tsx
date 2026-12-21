import React, { useState, useMemo } from 'react';
import {
  AcademicYear,
  SchoolClass,
  Section,
  Subject,
  Student,
  GradeRecord,
  AppSettings,
  MinisterialEligibilitySettings,
  MinisterialAssistanceGrant,
} from '../../types';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import {
  buildMinisterialGrantKey,
  evaluateStudentMinisterialEligibility,
  MINISTERIAL_PASS_SCORE,
  StudentMinisterialEligibilityEvaluation,
} from '../../services/ministerialEligibility';
import { MinisterialEligibilitySettingsModal } from './MinisterialEligibilitySettingsModal';
import { StudentEligibilityDetailModal } from './StudentEligibilityDetailModal';
import { formatDisplayNumber, formatNumeralString } from '../../utils/numberFormat';
import {
  Settings,
  Users,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  Filter,
  Layers,
  Calendar,
  Info,
  ChevronDown,
  Eye,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';

interface MinisterialEligibilityViewProps {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  settings: AppSettings;
  ministerialAssistanceGrants: Record<string, MinisterialAssistanceGrant>;
  onNavigateToClasses?: () => void;
  getMinisterialEligibilitySettings: (ay: string, cl: string) => MinisterialEligibilitySettings;
  saveMinisterialEligibilitySettings: (s: MinisterialEligibilitySettings) => void;
  onApplyAssistance: (params: {
    academicYearId: string;
    classId: string;
    sectionId: string;
    studentId: string;
    subjectId: string;
    assistanceId: string;
  }) => { success: boolean; error?: string };
  onRevokeAssistance: (grantId: string) => { success: boolean; error?: string };
}

const ALL_SECTIONS_VALUE = '__all__';

export const MinisterialEligibilityView: React.FC<MinisterialEligibilityViewProps> = ({
  academicYears,
  classes,
  sections,
  subjects,
  students,
  grades,
  settings,
  ministerialAssistanceGrants,
  onNavigateToClasses,
  getMinisterialEligibilitySettings,
  saveMinisterialEligibilitySettings,
  onApplyAssistance,
  onRevokeAssistance,
}) => {
  const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];
  const [selectedYearId, setSelectedYearId] = useState<string>(currentYear?.id || '');

  // Filter classes by academic year AND classType === 'final' (صف منتهي فقط)
  const finalClasses = useMemo(() => {
    const yearClasses = filterClassesByAcademicYear(classes, selectedYearId, currentYear?.id);
    return yearClasses.filter((c) => c.classType === 'final');
  }, [classes, selectedYearId, currentYear?.id]);

  const [selectedClassId, setSelectedClassId] = useState<string>(finalClasses[0]?.id || '');

  React.useEffect(() => {
    if (finalClasses.length > 0) {
      if (!finalClasses.some((c) => c.id === selectedClassId)) {
        setSelectedClassId(finalClasses[0].id);
      }
    } else if (selectedClassId !== '') {
      setSelectedClassId('');
    }
  }, [finalClasses, selectedClassId]);

  const activeClass = classes.find((c) => c.id === selectedClassId);

  const availableSections = useMemo(
    () => sections.filter((s) => s.classId === selectedClassId),
    [sections, selectedClassId]
  );

  const displayedSections = useMemo(() => {
    if (availableSections.length > 0) {
      return [
        { id: ALL_SECTIONS_VALUE, name: 'جميع الشعب', classId: selectedClassId },
        ...availableSections,
      ];
    }
    return [{ id: '', name: 'بدون شعبة', classId: selectedClassId }];
  }, [availableSections, selectedClassId]);

  const [selectedSectionId, setSelectedSectionId] = useState<string>(displayedSections[0]?.id ?? '');

  React.useEffect(() => {
    if (displayedSections.length > 0) {
      if (!displayedSections.some((s) => s.id === selectedSectionId)) {
        setSelectedSectionId(displayedSections[0].id);
      }
    } else if (selectedSectionId !== '') {
      setSelectedSectionId('');
    }
  }, [displayedSections, selectedSectionId]);

  const classSubjects = useMemo(
    () =>
      subjects
        .filter((sub) => sub.classId === selectedClassId)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [subjects, selectedClassId]
  );

  const classStudents = useMemo(() => {
    return students
      .filter((s) => {
        if (s.classId !== selectedClassId || s.academicYearId !== selectedYearId) return false;
        if (selectedSectionId === ALL_SECTIONS_VALUE) return true;
        return (s.sectionId || '') === selectedSectionId;
      })
      .sort((a, b) => a.seatNumber - b.seatNumber);
  }, [students, selectedClassId, selectedSectionId, selectedYearId]);

  // Eligibility settings scoped by (academicYearId, classId)
  const eligibilitySettings = useMemo(() => {
    if (!selectedYearId || !selectedClassId) {
      return {
        academicYearId: selectedYearId,
        classId: selectedClassId,
        maxAllowedMakeupSubjects: 3,
        assistanceMarks: [],
      };
    }
    return getMinisterialEligibilitySettings(selectedYearId, selectedClassId);
  }, [selectedYearId, selectedClassId, getMinisterialEligibilitySettings]);

  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [selectedStudentForDetail, setSelectedStudentForDetail] = useState<Student | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'eligible' | 'ineligible' | 'potential'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const handleStatusFilterChange = (val: 'all' | 'eligible' | 'ineligible' | 'potential') => {
    setStatusFilter(val);
  };

  // Compute central eligibility evaluation for every student
  const studentEvaluations = useMemo(() => {
    const map: Record<string, StudentMinisterialEligibilityEvaluation> = {};
    classStudents.forEach((student) => {
      map[student.id] = evaluateStudentMinisterialEligibility({
        student,
        subjects: classSubjects,
        grades,
        settings: eligibilitySettings,
        grants: ministerialAssistanceGrants,
        academicYearId: selectedYearId,
        classId: selectedClassId,
        roundingRule: settings.roundingRule,
      });
    });
    return map;
  }, [
    classStudents,
    classSubjects,
    grades,
    eligibilitySettings,
    ministerialAssistanceGrants,
    selectedYearId,
    selectedClassId,
    settings.roundingRule,
  ]);

  // محاكاة غير ملزمة لاقتراح درجات المساعدة التي قد تجعل الطالب مؤهلاً.
  // لا تُحفظ المنح الافتراضية ولا تتغير درجات الطالب أو سجلاته.
  const potentialDecisionPlans = useMemo(() => {
    const plans: Record<string, Array<{ subjectName: string; assistanceName: string; marksApplied: number; adjustedScore: number }>> = {};
    const activeAssistances = (eligibilitySettings.assistanceMarks || []).filter((item) => item.isActive && item.marks > 0);

    classStudents.forEach((student) => {
      const currentEvaluation = studentEvaluations[student.id];
      if (!currentEvaluation || currentEvaluation.isEligible || activeAssistances.length === 0) return;

      const simulatedGrants: Record<string, MinisterialAssistanceGrant> = { ...ministerialAssistanceGrants };
      let simulatedEvaluation = currentEvaluation;
      const proposed: Array<{ subjectName: string; assistanceName: string; marksApplied: number; adjustedScore: number }> = [];
      const maxAttempts = classSubjects.length * activeAssistances.length;

      for (let attempt = 0; attempt < maxAttempts && !simulatedEvaluation.isEligible; attempt++) {
        const candidates = simulatedEvaluation.failingSubjectsAdjusted
          .map((failing) => ({ ...failing, deficit: MINISTERIAL_PASS_SCORE - failing.adjustedScore }))
          .filter((item) => item.deficit > 0)
          .sort((a, b) => a.deficit - b.deficit);

        let selected: { subjectId: string; subjectName: string; originalScore: number; assistanceId: string; assistanceName: string; marksApplied: number } | null = null;
        for (const candidate of candidates) {
          const subjectEvaluation = simulatedEvaluation.subjects.find((item) => item.subject.id === candidate.subjectId);
          const originalScore = subjectEvaluation?.originalScore;
          if (originalScore === null || originalScore === undefined) continue;
          const availablePools = simulatedEvaluation.assistanceBalances.filter((pool) => pool.remainingMarks > 0).sort((a, b) => b.remainingMarks - a.remainingMarks);
          for (const pool of availablePools) {
            const grantId = buildMinisterialGrantKey(selectedYearId, selectedClassId, student.sectionId || '', student.id, candidate.subjectId, pool.config.id);
            if (simulatedGrants[grantId]) continue;
            const marksApplied = Math.min(pool.remainingMarks, candidate.deficit);
            if (marksApplied <= 0) continue;
            selected = { subjectId: candidate.subjectId, subjectName: candidate.subjectName, originalScore, assistanceId: pool.config.id, assistanceName: pool.config.name, marksApplied };
            break;
          }
          if (selected) break;
        }
        if (!selected) break;

        const grantId = buildMinisterialGrantKey(selectedYearId, selectedClassId, student.sectionId || '', student.id, selected.subjectId, selected.assistanceId);
        simulatedGrants[grantId] = {
          id: grantId, academicYearId: selectedYearId, classId: selectedClassId, sectionId: student.sectionId || '',
          studentId: student.id, subjectId: selected.subjectId, assistanceId: selected.assistanceId,
          marksApplied: selected.marksApplied, grantedAt: '2000-01-01T00:00:00.000Z',
        };
        simulatedEvaluation = evaluateStudentMinisterialEligibility({
          student, subjects: classSubjects, grades, settings: eligibilitySettings, grants: simulatedGrants,
          academicYearId: selectedYearId, classId: selectedClassId, roundingRule: settings.roundingRule,
        });
        const updatedSubject = simulatedEvaluation.subjects.find((item) => item.subject.id === selected!.subjectId);
        proposed.push({ subjectName: selected.subjectName, assistanceName: selected.assistanceName, marksApplied: selected.marksApplied, adjustedScore: updatedSubject?.adjustedScore ?? selected.originalScore + selected.marksApplied });
      }
      if (simulatedEvaluation.isEligible && proposed.length > 0) plans[student.id] = proposed;
    });
    return plans;
  }, [classStudents, classSubjects, studentEvaluations, ministerialAssistanceGrants, eligibilitySettings, selectedYearId, selectedClassId, grades, settings.roundingRule]);

  // Stats
  const stats = useMemo(() => {
    const total = classStudents.length;
    let eligible = 0;
    let ineligible = 0;
    let withMakeup = 0;
    const potential = Object.keys(potentialDecisionPlans).length;

    classStudents.forEach((s) => {
      const ev = studentEvaluations[s.id];
      if (ev) {
        if (ev.isEligible) {
          eligible++;
          if (ev.makeupCountAdjusted > 0) withMakeup++;
        } else {
          ineligible++;
        }
      }
    });

    return { total, eligible, ineligible, withMakeup, potential };
  }, [classStudents, studentEvaluations, potentialDecisionPlans]);

  // Filtered students for display
  const filteredStudents = useMemo(() => {
    return classStudents.filter((s) => {
      const ev = studentEvaluations[s.id];
      if (!ev) return false;

      if (statusFilter === 'eligible' && !ev.isEligible) return false;
      if (statusFilter === 'ineligible' && ev.isEligible) return false;
      if (statusFilter === 'potential' && !potentialDecisionPlans[s.id]) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchName = s.name.toLowerCase().includes(q);
        const matchSeat = String(s.seatNumber).includes(q);
        const matchReg = s.registrationNumber ? s.registrationNumber.toLowerCase().includes(q) : false;
        if (!matchName && !matchSeat && !matchReg) return false;
      }

      return true;
    });
  }, [classStudents, studentEvaluations, statusFilter, searchQuery, potentialDecisionPlans]);

  const activeAssistancesCount = useMemo(
    () => (eligibilitySettings.assistanceMarks || []).filter((m) => m.isActive).length,
    [eligibilitySettings]
  );

  return (
    <div className="flex flex-col gap-5 pb-10">
      {/* Title bar */}
      <div className="relative isolate overflow-hidden flex flex-col gap-3 rounded-[22px] border border-[#B9D1E8] bg-gradient-to-br from-[#FFFFFF] via-[#F1F7FF] to-[#E5F0FF] px-5 py-4 shadow-sm dark:border-[#242424] dark:bg-none dark:bg-[#0D0D0D] sm:flex-row sm:items-center sm:justify-between">
        <div aria-hidden="true" className="pointer-events-none absolute -left-16 -top-24 h-64 w-64 rounded-full border border-[#2785F5]/15 dark:border-[#00D878]/10" />
        <div className="relative z-10">
          <h1 className="text-xl font-black tracking-tight text-[#172B4D] dark:text-[#FFFFFF] sm:text-2xl">
            أهلية الدخول للامتحان الوزاري
          </h1>
          <p className="mt-0.5 text-xs font-semibold text-[#64748B] dark:text-[#A3A3A3]">
            تحديد الطلبة المؤهلين وغير المؤهلين للصفوف المنتهية (درجة النجاح الثابتة: {formatDisplayNumber(50, settings.numeralStyle)} · الحد المسموح للإكمال: {formatDisplayNumber(eligibilitySettings.maxAllowedMakeupSubjects ?? 3, settings.numeralStyle)} مواد · المساعدات المفعلة: {formatDisplayNumber(activeAssistancesCount, settings.numeralStyle)})
          </p>
        </div>
        <div className="relative z-10 flex items-center gap-2">
          {activeClass && (
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#3156C9] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#274DBB] dark:bg-[#00D878] dark:hover:bg-[#00C06B] dark:text-black cursor-pointer"
            >
              <Settings className="w-4 h-4" />
              <span>إعدادات شروط الدخول</span>
            </button>
          )}
        </div>
      </div>

      {/* Check if any final classes exist */}
      {finalClasses.length === 0 ? (
        <div className="rounded-2xl border border-[#D69B42]/30 bg-[#D69B42]/10 dark:bg-[#0D0D0D] p-8 text-center space-y-4">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-[#D69B42]/20 text-[#B45309] dark:bg-[#D69B42]/15 dark:text-[#D69B42] flex items-center justify-center">
            <Info className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-[#B45309] dark:text-[#D69B42]">لا توجد صفوف منتهية مسجلة لهذا العام</h3>
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] max-w-md mx-auto">
              قسم أهلية الدخول الوزاري مخصص حصرياً للصفوف المصنفة على أنها &quot;صف منتهي&quot;. يرجى الانتقال إلى قسم إدارة الصفوف وتحديد صف واحد على الأقل كصف منتهي.
            </p>
          </div>
          {onNavigateToClasses && (
            <button
              type="button"
              onClick={onNavigateToClasses}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#3156C9] text-xs font-bold text-white cursor-pointer hover:bg-[#274DBB] dark:bg-[#00D878] dark:hover:bg-[#00C06B] dark:text-black"
            >
              الانتقال إلى إدارة الصفوف
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Selection Panel */}
          <section className="relative isolate overflow-hidden rounded-[24px] border border-[#72B9D2] bg-gradient-to-br from-[#F1FBFF] via-[#EAF6FC] to-[#E2F0FA] p-4 shadow-sm dark:border-[#242424] dark:bg-none dark:bg-[#0D0D0D] sm:p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {/* Academic Year */}
              <div className="rounded-xl border border-[#B7D2ED] bg-white/90 p-3 shadow-sm dark:border-[#242424] dark:bg-[#080808]">
                <label className="mb-2 flex items-center gap-2 text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
                  <Calendar className="h-4 w-4" />
                  السنة الدراسية
                </label>
                <div className="relative">
                  <select
                    value={selectedYearId}
                    onChange={(e) => setSelectedYearId(e.target.value)}
                    className="h-10 w-full appearance-none rounded-lg border border-[#E0E6EF] bg-white px-3 pl-9 text-xs font-bold text-[#334155] outline-none dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] cursor-pointer"
                  >
                    {academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        {formatNumeralString(y.name, settings.numeralStyle)} {y.isCurrent ? '(الحالي)' : ''}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#7B8DA8] dark:text-[#A3A3A3]" />
                </div>
              </div>

              {/* Final Class */}
              <div className="rounded-xl border border-[#AFC5F5] bg-white/90 p-3 shadow-sm dark:border-[#242424] dark:bg-[#080808]">
                <label className="mb-2 flex items-center gap-2 text-xs font-black text-[#3156A6] dark:text-[#00D878]">
                  <Layers className="h-4 w-4" />
                  الصف المنتهي
                </label>
                <div className="relative">
                  <select
                    value={selectedClassId}
                    onChange={(e) => setSelectedClassId(e.target.value)}
                    className="h-10 w-full appearance-none rounded-lg border border-[#D6E1F3] bg-[#F5F8FE] px-3 pl-9 text-xs font-black text-[#172B4D] outline-none dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] cursor-pointer"
                  >
                    {finalClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.stage})
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#5272A8] dark:text-[#A3A3A3]" />
                </div>
              </div>

              {/* Section */}
              <div className="rounded-xl border border-[#B8DAD7] bg-white/90 p-3 shadow-sm dark:border-[#242424] dark:bg-[#080808]">
                <label className="mb-2 flex items-center gap-2 text-xs font-black text-[#087E78] dark:text-[#00D878]">
                  <Users className="h-4 w-4" />
                  الشعبة
                </label>
                <div className="relative">
                  <select
                    value={selectedSectionId}
                    onChange={(e) => setSelectedSectionId(e.target.value)}
                    className="h-10 w-full appearance-none rounded-lg border border-[#D3E8E5] bg-[#F2FAF9] px-3 pl-9 text-xs font-black text-[#164B4A] outline-none dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] cursor-pointer"
                  >
                    {displayedSections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id === '' || s.id === ALL_SECTIONS_VALUE ? s.name : `الشعبة ${s.name}`}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#278E87] dark:text-[#A3A3A3]" />
                </div>
              </div>

              {/* Student Status Filter Dropdown */}
              <div className="rounded-xl border border-[#CBD5E1] bg-white/90 p-3 shadow-sm dark:border-[#242424] dark:bg-[#080808]">
                <label className="mb-2 flex items-center gap-2 text-xs font-bold text-[#475569] dark:text-[#A3A3A3]">
                  <Filter className="h-4 w-4" />
                  حالة الطالب
                </label>
                <div className="relative">
                  <select
                    value={statusFilter}
                    onChange={(e) => handleStatusFilterChange(e.target.value as 'all' | 'eligible' | 'ineligible' | 'potential')}
                    className="h-10 w-full appearance-none rounded-lg border border-[#E0E6EF] bg-white px-3 pl-9 text-xs font-bold text-[#334155] outline-none dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] cursor-pointer"
                  >
                    <option value="all">الكل ({formatDisplayNumber(classStudents.length, settings.numeralStyle)})</option>
                    <option value="eligible">مؤهل ({formatDisplayNumber(stats.eligible, settings.numeralStyle)})</option>
                    <option value="ineligible">غير مؤهل ({formatDisplayNumber(stats.ineligible, settings.numeralStyle)})</option>
                    <option value="potential">المؤهلون بعد القرار ({formatDisplayNumber(stats.potential, settings.numeralStyle)})</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#7B8DA8] dark:text-[#A3A3A3]" />
                </div>
              </div>
            </div>
          </section>

          {/* Statistics Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div data-sa-kpi="blue" className="rounded-2xl border border-[#DCE3ED] bg-white p-4 shadow-sm dark:border-[#242424] dark:bg-[#0D0D0D] flex items-center gap-4">
              <div data-sa-kpi-icon="true" className="w-12 h-12 rounded-xl bg-[#3156C9]/10 text-[#3156C9] dark:bg-[#00D878]/12 dark:text-[#00D878] flex items-center justify-center shrink-0">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">إجمالي عدد الطلبة</p>
                <h3 className="text-xl font-black text-[#1E293B] dark:text-[#FFFFFF] font-mono mt-0.5">{formatDisplayNumber(stats.total, settings.numeralStyle)}</h3>
              </div>
            </div>

            <div data-sa-kpi="emerald" className="rounded-2xl border border-[#10B981]/30 bg-[#10B981]/5 p-4 shadow-sm dark:border-[#242424] dark:bg-[#0D0D0D] flex items-center gap-4">
              <div data-sa-kpi-icon="true" className="w-12 h-12 rounded-xl bg-[#10B981]/15 text-[#059669] dark:bg-[#00D878]/12 dark:text-[#00D878] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#059669] dark:text-[#A3A3A3]">عدد الطلبة المؤهلين</p>
                <h3 className="text-xl font-black text-[#059669] dark:text-[#00D878] font-mono mt-0.5">{formatDisplayNumber(stats.eligible, settings.numeralStyle)}</h3>
              </div>
            </div>

            <div data-sa-kpi="rose" className="rounded-2xl border border-[#E35D6A]/30 bg-[#E35D6A]/5 p-4 shadow-sm dark:border-[#242424] dark:bg-[#0D0D0D] flex items-center gap-4">
              <div data-sa-kpi-icon="true" className="w-12 h-12 rounded-xl bg-[#E35D6A]/15 text-[#C83D4B] dark:bg-[#E35D6A]/12 dark:text-[#E35D6A] flex items-center justify-center shrink-0">
                <XCircle className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#C83D4B] dark:text-[#A3A3A3]">عدد الطلبة غير المؤهلين</p>
                <h3 className="text-xl font-black text-[#C83D4B] dark:text-[#E35D6A] font-mono mt-0.5">{formatDisplayNumber(stats.ineligible, settings.numeralStyle)}</h3>
              </div>
            </div>

            <div data-sa-kpi="amber" className="rounded-2xl border border-[#D69B42]/30 bg-[#D69B42]/5 p-4 shadow-sm dark:border-[#242424] dark:bg-[#0D0D0D] flex items-center gap-4">
              <div data-sa-kpi-icon="true" className="w-12 h-12 rounded-xl bg-[#D69B42]/15 text-[#B45309] dark:bg-[#D69B42]/12 dark:text-[#D69B42] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#B45309] dark:text-[#A3A3A3]">عدد الطلبة الذين لديهم مواد إكمال</p>
                <h3 className="text-xl font-black text-[#B45309] dark:text-[#D69B42] font-mono mt-0.5">{formatDisplayNumber(stats.withMakeup, settings.numeralStyle)}</h3>
              </div>
            </div>
          </div>

          {/* Filters and Tabs bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-3 shadow-sm">
            {/* Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
              <button
                type="button"
                onClick={() => handleStatusFilterChange('all')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'all'
                    ? 'bg-[#3156C9] text-white dark:bg-[#00D878] dark:text-black shadow-sm'
                    : 'text-[#64748B] hover:bg-[#EDF1F7] dark:text-[#A3A3A3] dark:hover:bg-[#151515] dark:hover:text-[#FFFFFF]'
                }`}
              >
                جميع الطلبة ({formatDisplayNumber(classStudents.length, settings.numeralStyle)})
              </button>
              <button
                type="button"
                onClick={() => handleStatusFilterChange('eligible')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'eligible'
                    ? 'bg-[#10B981] text-white dark:bg-[#00D878] dark:text-black shadow-sm'
                    : 'text-[#64748B] hover:bg-[#EDF1F7] dark:text-[#A3A3A3] dark:hover:bg-[#151515] dark:hover:text-[#FFFFFF]'
                }`}
              >
                الطلبة المؤهلون ({formatDisplayNumber(stats.eligible, settings.numeralStyle)})
              </button>
              <button
                type="button"
                onClick={() => handleStatusFilterChange('ineligible')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'ineligible'
                    ? 'bg-[#E35D6A] text-white shadow-sm'
                    : 'text-[#64748B] hover:bg-[#EDF1F7] dark:text-[#A3A3A3] dark:hover:bg-[#151515] dark:hover:text-[#FFFFFF]'
                }`}
              >
                الطلبة غير المؤهلين ({formatDisplayNumber(stats.ineligible, settings.numeralStyle)})
              </button>
              <button type="button" onClick={() => handleStatusFilterChange('potential')} className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${statusFilter === 'potential' ? 'bg-[#D69B42] text-white shadow-sm' : 'text-[#64748B] hover:bg-[#EDF1F7] dark:text-[#A3A3A3] dark:hover:bg-[#151515] dark:hover:text-[#FFFFFF]'}`}>
                المؤهلون بعد القرار ({formatDisplayNumber(stats.potential, settings.numeralStyle)})
              </button>
            </div>

            {/* Search */}
            <div className="flex items-center gap-2">
              <div className="relative w-full md:w-64">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث عن طالب بالاسم أو الرقم..."
                  className="w-full h-9 pr-9 pl-3 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
                />
                <Search className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute right-3 top-2.5 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Main Table */}
          <div className="overflow-x-auto rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] shadow-sm">
            <table className="w-full min-w-[1100px] text-right border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] dark:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] font-black border-b border-[#DCE3ED] dark:border-[#242424]">
                  <th className="p-3 text-center w-10">ت</th>
                  <th className="p-3">اسم الطالب</th>
                  <th className="p-3 text-center">عدد المواد &lt; {formatDisplayNumber(50, settings.numeralStyle)}</th>
                  <th className="p-3">أسماء المواد غير الناجح فيها</th>
                  <th className="p-3">السعي السنوي الأصلي</th>
                  <th className="p-3 text-center">المساعدة المطبقة</th>
                  <th className="p-3">السعي السنوي المعدل</th>
                  <th className="p-3 text-center">الإكمال بعد المساعدة</th>
                  <th className="p-3 text-center">الحالة النهائية</th>
                  <th className="p-3 text-center w-24">التفاصيل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424]">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="text-center py-12 text-[#64748B] dark:text-[#A3A3A3]">
                      لا توجد نتائج مطابقة لخيارات العرض أو البحث.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((student, idx) => {
                    const ev = studentEvaluations[student.id];
                    if (!ev) return null;

                    const sectionObj = sections.find((sec) => sec.id === student.sectionId);

                    return (
                      <tr key={student.id} className="hover:bg-[#F8FAFC] dark:hover:bg-[#151515] transition-colors">
                        <td className="p-3 text-center font-mono font-semibold text-[#64748B] dark:text-[#A3A3A3]">
                          {formatDisplayNumber(idx + 1, settings.numeralStyle)}
                        </td>
                        <td className="p-3 font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                          <button
                            type="button"
                            onClick={() => setSelectedStudentForDetail(student)}
                            className="flex items-center gap-2 text-right hover:text-[#3156C9] dark:hover:text-[#00D878] transition-colors cursor-pointer"
                            title="عرض تفاصيل درجات الطالب وإدارة درجات المساعدة"
                          >
                            <span className="w-6 h-6 rounded-lg bg-[#3156C9]/10 text-[#3156C9] dark:bg-[#00D878]/12 dark:text-[#00D878] flex items-center justify-center font-mono text-[10px] font-black shrink-0">
                              {formatDisplayNumber(student.seatNumber, settings.numeralStyle)}
                            </span>
                            <div>
                              <span className="underline-offset-4 hover:underline">{student.name}</span>
                              {selectedSectionId === ALL_SECTIONS_VALUE && sectionObj && (
                                <span className="block text-[10px] font-normal text-[#64748B] dark:text-[#A3A3A3]">
                                  الشعبة {sectionObj.name}
                                </span>
                              )}
                            </div>
                          </button>
                        </td>
                        <td className="p-3 text-center font-mono font-bold">
                          <span
                            className={`px-2 py-0.5 rounded ${
                              ev.makeupCountOriginal > 0
                                ? 'bg-[#E35D6A]/10 text-[#C83D4B] dark:bg-[#E35D6A]/12 dark:text-[#E35D6A]'
                                : 'text-[#10B981] dark:text-[#00D878]'
                            }`}
                          >
                            {formatDisplayNumber(ev.makeupCountOriginal, settings.numeralStyle)}
                          </span>
                        </td>
                        <td className="p-3 text-xs text-[#64748B] dark:text-[#A3A3A3] max-w-[190px]">
                          {ev.failingSubjectsOriginal.length > 0 ? (
                            <span className="line-clamp-2">
                              {ev.failingSubjectsOriginal.map((f) => f.subjectName).join('، ')}
                            </span>
                          ) : (
                            '—'
                          )}
                          {potentialDecisionPlans[student.id] && (
                            <div className="mt-2 rounded-lg border border-[#D69B42]/30 bg-[#D69B42]/10 p-2 text-[11px] text-[#9A6418] dark:text-[#D69B42]">
                              <strong>يمكن أن يصبح مؤهلاً بعد القرار:</strong>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {potentialDecisionPlans[student.id].map((plan, planIndex) => (
                                  <span key={planIndex} className="rounded bg-white/70 px-1.5 py-0.5 dark:bg-[#151515]">{plan.subjectName} (+{formatDisplayNumber(plan.marksApplied, settings.numeralStyle)} → {formatDisplayNumber(plan.adjustedScore, settings.numeralStyle)})</span>
                                ))}
                              </div>
                              <span className="mt-1 block">مقترح افتراضي فقط — يتطلب مراجعة المدير واعتماد القرار يدوياً.</span>
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-xs max-w-[200px]">
                          {ev.failingSubjectsOriginal.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {ev.failingSubjectsOriginal.map((f) => (
                                <span
                                  key={f.subjectId}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E35D6A]/10 text-[#C83D4B] dark:bg-[#E35D6A]/12 dark:text-[#E35D6A] font-mono text-[11px]"
                                >
                                  <span>{f.subjectName}:</span>
                                  <strong>{formatDisplayNumber(f.originalScore, settings.numeralStyle)}</strong>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[11px] font-semibold text-[#059669] dark:text-[#00D878]">
                              جميعها ≥ {formatDisplayNumber(50, settings.numeralStyle)}
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-center font-mono font-bold text-[#3156C9] dark:text-[#00D878]">
                          {ev.totalAssistanceApplied > 0 ? `+${formatDisplayNumber(ev.totalAssistanceApplied, settings.numeralStyle)}` : '—'}
                        </td>
                        <td className="p-3 text-xs max-w-[200px]">
                          {ev.assistedSubjects.length > 0 || ev.failingSubjectsAdjusted.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {ev.assistedSubjects.map((a) => (
                                <span
                                  key={`adj-${a.subjectId}`}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[11px] ${
                                    a.adjustedScore >= 50
                                      ? 'bg-[#10B981]/10 text-[#059669] dark:bg-[#00D878]/12 dark:text-[#00D878]'
                                      : 'bg-[#D69B42]/15 text-[#B45309] dark:bg-[#D69B42]/12 dark:text-[#D69B42]'
                                  }`}
                                >
                                  <span>{a.subjectName}:</span>
                                  <strong>{formatDisplayNumber(a.adjustedScore, settings.numeralStyle)}</strong>
                                </span>
                              ))}
                              {ev.failingSubjectsAdjusted
                                .filter((f) => !ev.assistedSubjects.some((a) => a.subjectId === f.subjectId))
                                .map((f) => (
                                  <span
                                    key={`fail-${f.subjectId}`}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E35D6A]/10 text-[#C83D4B] dark:bg-[#E35D6A]/12 dark:text-[#E35D6A] font-mono text-[11px]"
                                  >
                                    <span>{f.subjectName}:</span>
                                    <strong>{formatDisplayNumber(f.adjustedScore, settings.numeralStyle)}</strong>
                                  </span>
                                ))}
                            </div>
                          ) : (
                            <span className="text-[11px] font-semibold text-[#059669] dark:text-[#00D878]">
                              —
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-center font-mono font-bold">
                          <span
                            className={`px-2 py-0.5 rounded ${
                              ev.makeupCountAdjusted > 0
                                ? 'bg-[#D69B42]/10 text-[#B45309] dark:bg-[#D69B42]/12 dark:text-[#D69B42]'
                                : 'text-[#10B981] dark:text-[#00D878]'
                            }`}
                          >
                            {formatDisplayNumber(ev.makeupCountAdjusted, settings.numeralStyle)}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          <span
                            className={`inline-flex items-center justify-center px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap ${
                              ev.statusCategory === 'eligible_clean'
                                ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#00D878]/12 dark:text-[#00D878]'
                                : ev.statusCategory === 'eligible_with_makeup'
                                ? 'bg-[#FEF3C7] text-[#B45309] dark:bg-[#D69B42]/12 dark:text-[#D69B42]'
                                : 'bg-[#FCE7E9] text-[#BE123C] dark:bg-[#E35D6A]/12 dark:text-[#E35D6A]'
                            }`}
                          >
                            {ev.statusLabel}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          <button
                            type="button"
                            onClick={() => setSelectedStudentForDetail(student)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE3ED] bg-[#F8FAFC] text-xs font-bold text-[#3156C9] hover:bg-[#EEF3FC] dark:border-[#242424] dark:bg-[#080808] dark:text-[#FFFFFF] dark:hover:bg-[#151515] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>التفاصيل</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Settings Modal */}
          {activeClass && (
            <MinisterialEligibilitySettingsModal
              isOpen={isSettingsOpen}
              onClose={() => setIsSettingsOpen(false)}
              settings={eligibilitySettings}
              className={activeClass.name}
              onSave={(newSettings) => {
                saveMinisterialEligibilitySettings(newSettings);
              }}
            />
          )}

          {/* Student Detail Modal */}
          <AnimatePresence>
          {selectedStudentForDetail && activeClass && (
            <StudentEligibilityDetailModal
              key={selectedStudentForDetail.id}
              isOpen={true}
              onClose={() => setSelectedStudentForDetail(null)}
              student={selectedStudentForDetail}
              subjects={classSubjects}
              grades={grades}
              settings={eligibilitySettings}
              grants={ministerialAssistanceGrants}
              academicYearId={selectedYearId}
              classId={selectedClassId}
              roundingRule={settings.roundingRule}
              onApplyAssistance={onApplyAssistance}
              onRevokeAssistance={onRevokeAssistance}
            />
          )}
          </AnimatePresence>
        </>
      )}
    </div>
  );
};
