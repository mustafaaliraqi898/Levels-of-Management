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
} from '../../types';
import { db, buildGradeKey } from '../../services/storage';
import {
  calculateTermYearlyScore,
  ROUNDING_RULE_LABELS,
  validateScoreInput,
} from '../../services/calculations';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import {
  predictStudentGeneralExemption,
  evaluateGeneralAverageWithSettings,
  StudentExemptionPrediction,
  ExemptionPredictionStatus,
} from '../../utils/exemptionPrediction';
import { StudentStatusBadge } from '../Common/StudentStatusBadge';
import { formatDisplayNumber, formatNumeralString } from '../../utils/numberFormat';
import {
  TrendingUp,
  Calendar,
  Layers,
  Users,
  Search,
  Award,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
  SlidersHorizontal,
  RotateCcw,
  Sparkles,
  Info,
  X,
  Eye,
  ShieldCheck,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { MotionButton, MotionModal } from '../../motion/primitives';

interface GeneralExemptionPredictionViewProps {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  settings: AppSettings;
}

type StatusFilter =
  | 'all'
  | 'can_achieve'
  | 'needs_high_scores'
  | 'impossible'
  | 'incomplete_data';

export const GeneralExemptionPredictionView: React.FC<
  GeneralExemptionPredictionViewProps
> = ({
  academicYears,
  classes,
  sections,
  subjects,
  students,
  grades,
  settings,
}) => {
  // 1. Academic Year, Class & Section filters (read-only)
  const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];
  const [selectedYearId, setSelectedYearId] = useState<string>(currentYear?.id || '');

  useEffect(() => {
    if (!selectedYearId && currentYear?.id) {
      setSelectedYearId(currentYear.id);
    }
  }, [selectedYearId, currentYear]);

  const availableClasses = useMemo(() => {
    return filterClassesByAcademicYear(classes, selectedYearId, currentYear?.id);
  }, [classes, selectedYearId, currentYear?.id]);

  const [selectedClassId, setSelectedClassId] = useState<string>(
    availableClasses[0]?.id || ''
  );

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

  const [selectedSectionId, setSelectedSectionId] = useState<string>('');

  useEffect(() => {
    if (availableSections.length === 0) {
      if (selectedSectionId !== '') setSelectedSectionId('');
    } else if (!availableSections.some((s) => s.id === selectedSectionId)) {
      setSelectedSectionId(availableSections[0].id);
    }
  }, [availableSections, selectedSectionId]);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Read-only reactive Exemption Settings directly from original Exemption module for selected year
  const [exemptionSettings, setExemptionSettings] = useState<ExemptionSettings>(() =>
    db.getExemptionSettings(selectedYearId)
  );

  useEffect(() => {
    setExemptionSettings(db.getExemptionSettings(selectedYearId));
    const unsubscribe = db.subscribe(() => {
      setExemptionSettings(db.getExemptionSettings(selectedYearId));
    });
    return () => {
      unsubscribe();
    };
  }, [selectedYearId]);

  const activeClass = classes.find((c) => c.id === selectedClassId);
  const activeSection = sections.find((s) => s.id === selectedSectionId);
  const activeYear = academicYears.find((y) => y.id === selectedYearId);

  const classSubjects = useMemo(() => {
    return subjects
      .filter((s) => s.classId === selectedClassId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [subjects, selectedClassId]);

  const sectionStudents = useMemo(() => {
    return students
      .filter(
        (stu) =>
          stu.academicYearId === selectedYearId &&
          stu.classId === selectedClassId &&
          (stu.sectionId || '') === selectedSectionId
      )
      .sort((a, b) => a.seatNumber - b.seatNumber);
  }, [students, selectedYearId, selectedClassId, selectedSectionId]);

  // 2. Compute predictions for all students in section (read-only pure math)
  const predictions: StudentExemptionPrediction[] = useMemo(() => {
    return sectionStudents.map((student) => {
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

      return predictStudentGeneralExemption(
        student,
        classSubjects,
        studentGrades,
        exemptionSettings,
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
    exemptionSettings,
    settings.roundingRule,
  ]);

  // 3. Statistical summary cards
  const stats = useMemo(() => {
    const studiedCount = predictions.length;
    const achievableNormal = predictions.filter((p) => p.status === 'achievable').length;
    const needsHigh = predictions.filter((p) => p.status === 'needs_high_scores').length;
    const alreadyAchieved = predictions.filter(
      (p) => p.status === 'already_achieved'
    ).length;
    const canAchieveTotal = achievableNormal + needsHigh + alreadyAchieved;
    const impossibleCount = predictions.filter((p) => p.status === 'impossible').length;
    const incompleteCount = predictions.filter(
      (p) => p.status === 'incomplete_data'
    ).length;

    return {
      studiedCount,
      canAchieveTotal,
      achievableNormal,
      needsHigh,
      alreadyAchieved,
      impossibleCount,
      incompleteCount,
    };
  }, [predictions]);

  // 4. Filtered rows
  const filteredPredictions = useMemo(() => {
    return predictions.filter((p) => {
      if (statusFilter === 'can_achieve') {
        if (
          p.status !== 'achievable' &&
          p.status !== 'needs_high_scores' &&
          p.status !== 'already_achieved'
        ) {
          return false;
        }
      } else if (statusFilter === 'needs_high_scores') {
        if (p.status !== 'needs_high_scores') return false;
      } else if (statusFilter === 'impossible') {
        if (p.status !== 'impossible') return false;
      } else if (statusFilter === 'incomplete_data') {
        if (p.status !== 'incomplete_data') return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchName = p.student.name.toLowerCase().includes(q);
        const matchReg =
          p.student.registrationNumber &&
          p.student.registrationNumber.toLowerCase().includes(q);
        if (!matchName && !matchReg) return false;
      }

      return true;
    });
  }, [predictions, statusFilter, searchQuery]);

  // 5. Ephemeral Virtual Term 2 Simulation Modal State (strictly local, zero DB persistence)
  const [selectedStudentIdForSim, setSelectedStudentIdForSim] = useState<string | null>(null);
  const [simulatedTerm2Inputs, setSimulatedTerm2Inputs] = useState<Record<string, string>>({});

  const selectedPrediction = useMemo(() => {
    if (!selectedStudentIdForSim) return null;
    return predictions.find((p) => p.student.id === selectedStudentIdForSim) || null;
  }, [selectedStudentIdForSim, predictions]);

  // Close simulator if student leaves current class/section/year
  useEffect(() => {
    if (selectedStudentIdForSim && !selectedPrediction) {
      setSelectedStudentIdForSim(null);
      setSimulatedTerm2Inputs({});
    }
  }, [selectedStudentIdForSim, selectedPrediction]);

  const openStudentSimulator = (prediction: StudentExemptionPrediction) => {
    const initialInputs: Record<string, string> = {};
    prediction.subjectDetails.forEach((d) => {
      initialInputs[d.subject.id] =
        d.actualTerm2Score !== null ? d.actualTerm2Score.toString() : '';
    });
    setSimulatedTerm2Inputs(initialInputs);
    setSelectedStudentIdForSim(prediction.student.id);
  };

  const closeStudentSimulator = () => {
    setSelectedStudentIdForSim(null);
    setSimulatedTerm2Inputs({});
  };

  const resetSimulatorToActual = () => {
    if (!selectedPrediction) return;
    const resetInputs: Record<string, string> = {};
    selectedPrediction.subjectDetails.forEach((d) => {
      resetInputs[d.subject.id] =
        d.actualTerm2Score !== null ? d.actualTerm2Score.toString() : '';
    });
    setSimulatedTerm2Inputs(resetInputs);
  };

  const applyRecommendedToSimulator = () => {
    if (!selectedPrediction) return;
    const nextInputs: Record<string, string> = {};
    selectedPrediction.subjectDetails.forEach((d) => {
      if (d.actualTerm2Score !== null) {
        nextInputs[d.subject.id] = d.actualTerm2Score.toString();
      } else if (d.recommendedTerm2Score !== null) {
        nextInputs[d.subject.id] = d.recommendedTerm2Score.toString();
      } else {
        nextInputs[d.subject.id] = simulatedTerm2Inputs[d.subject.id] ?? '';
      }
    });
    setSimulatedTerm2Inputs(nextInputs);
  };

  // Live simulation evaluation
  const liveSimulationSummary = useMemo(() => {
    if (!selectedPrediction) return null;

    let totalYearly = 0;
    let completeCount = 0;
    let minSubjectYearly: number | null = null;
    let minSubjectName: string | null = null;
    let hasInvalidInput = false;

    const rows = selectedPrediction.subjectDetails.map((d) => {
      const rawStr = simulatedTerm2Inputs[d.subject.id] ?? '';
      const validation = validateScoreInput(rawStr, d.maxScore);
      const isValid = validation.isValid;
      if (!isValid) hasInvalidInput = true;

      const simTerm2 = isValid ? validation.value : null;
      const simYearly =
        d.hasTerm1AndMidterm && simTerm2 !== null
          ? calculateTermYearlyScore(
              d.term1Score as number,
              d.midtermScore as number,
              simTerm2,
              settings.roundingRule
            )
          : null;

      if (simYearly !== null) {
        totalYearly += simYearly;
        completeCount++;
        if (minSubjectYearly === null || simYearly < minSubjectYearly) {
          minSubjectYearly = simYearly;
          minSubjectName = d.subject.name;
        }
      }

      return {
        detail: d,
        rawInput: rawStr,
        validationError: isValid ? null : validation.error || 'قيمة غير صالحة',
        simTerm2,
        simYearly,
      };
    });

    const N = selectedPrediction.totalSubjectsCount;
    const isComplete = N > 0 && completeCount === N && !hasInvalidInput;
    const rawSimulatedAverage = isComplete ? totalYearly / N : null;
    const simulatedAverage =
      rawSimulatedAverage !== null
        ? evaluateGeneralAverageWithSettings(
            rawSimulatedAverage,
            exemptionSettings,
            settings.roundingRule
          )
        : null;
    const meetsAverage =
      simulatedAverage !== null &&
      simulatedAverage >= selectedPrediction.requiredMinAverage;
    const meetsMinSubject =
      minSubjectYearly !== null &&
      minSubjectYearly >= selectedPrediction.requiredMinSubjectScore;
    const isSimulatedEligible =
      selectedPrediction.isGeneralExemptionEnabled &&
      isComplete &&
      meetsAverage &&
      meetsMinSubject;

    return {
      rows,
      isComplete,
      hasInvalidInput,
      completeCount,
      totalCount: N,
      rawSimulatedAverage,
      simulatedAverage,
      minSubjectYearly,
      minSubjectName,
      meetsAverage,
      meetsMinSubject,
      isSimulatedEligible,
    };
  }, [
    selectedPrediction,
    simulatedTerm2Inputs,
    exemptionSettings,
    settings.roundingRule,
  ]);

  const getStatusBadgeProps = (status: ExemptionPredictionStatus) => {
    switch (status) {
      case 'already_achieved':
        return {
          className:
            'bg-[#10B981]/12 dark:bg-[#00D878]/10 text-[#059669] dark:text-[#00D878] border-[#10B981]/30 dark:border-[#00D878]/30',
          saBadge: 'success' as const,
          icon: Award,
        };
      case 'achievable':
        return {
          className:
            'bg-[#10B981]/12 dark:bg-[#00D878]/10 text-[#059669] dark:text-[#00D878] border-[#10B981]/30 dark:border-[#00D878]/30',
          saBadge: 'success' as const,
          icon: CheckCircle2,
        };
      case 'needs_high_scores':
        return {
          className:
            'bg-[#D69B42]/12 text-[#B45309] dark:text-[#D69B42] border-[#D69B42]/35',
          saBadge: 'warning' as const,
          icon: AlertTriangle,
        };
      case 'impossible':
        return {
          className:
            'bg-[#E35D6A]/12 text-[#C83D4B] dark:text-[#E35D6A] border-[#E35D6A]/35',
          saBadge: 'danger' as const,
          icon: XCircle,
        };
      case 'system_disabled':
        return {
          className:
            'bg-[#D69B42]/12 text-[#B45309] dark:text-[#D69B42] border-[#D69B42]/35',
          saBadge: 'warning' as const,
          icon: AlertTriangle,
        };
      case 'incomplete_data':
        return {
          className:
            'bg-[#EDF1F7] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]',
          saBadge: 'neutral' as const,
          icon: HelpCircle,
        };
    }
  };

  const classSectionLabel = `${activeClass?.name || '—'} · ${
    activeSection ? `شعبة ${activeSection.name}` : 'بدون شعبة'
  }`;

  return (
    <div className="space-y-4 pb-8" dir="rtl">
      {/* 1. Header Bar */}
      <div data-sa-surface="banner" className="bg-white dark:bg-[#0D0D0D] border border-[#DCE5F2] dark:border-[#242424] rounded-2xl px-4 py-3.5 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-3 app-card-surface">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-[#3156C9]/10 dark:bg-[#080808] border border-[#3156C9]/25 dark:border-[#242424] flex items-center justify-center text-[#3156C9] dark:text-[#00D878] shadow-xs shrink-0">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2 flex-wrap">
              التنبؤ بالإعفاء العام
              <span data-sa-badge="blue" className="text-xs px-2.5 py-0.5 rounded-full bg-[#3156C9]/10 dark:bg-[#080808] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/25 dark:border-[#242424] font-bold">
                محاكاة وتحليل استباقي
              </span>
            </h1>
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
              حساب الدرجات المطلوبة في الفصل الثاني لتحقيق شرط الإعفاء العام استناداً إلى الفصل الأول ونصف السنة
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
          <span data-sa-badge="success" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#10B981]/10 dark:bg-[#080808] border border-[#10B981]/25 dark:border-[#00D878]/30 text-[#059669] dark:text-[#00D878] text-xs font-bold">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>وضع قراءة ومحاكاة فقط — لا يُعدّل الدرجات الفعلية</span>
          </span>
        </div>
      </div>

      <div data-sa-surface="sub" className="bg-[#F5F8FD] dark:bg-[#0D0D0D] border border-[#DCE5F2] dark:border-[#242424] rounded-2xl px-4 py-3 flex flex-col gap-2.5 text-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 text-[#334155] dark:text-[#A3A3A3]">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-[#3156C9] dark:text-[#00D878]">
              <Info className="w-4 h-4 shrink-0" />
              شروط الإعفاء المعتمدة من صفحة «الإعفاء العام والفردي» للعام ({formatNumeralString(activeYear?.name || '—', settings.numeralStyle)}):
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] font-bold">
              المعدل العام المطلوب:{' '}
              <span className="font-mono tabular-nums text-[#059669] dark:text-[#00D878]">
                {formatDisplayNumber(exemptionSettings.generalMinAverage, settings.numeralStyle)}%
              </span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] font-bold">
              الحد الأدنى لأي مادة:{' '}
              <span className="font-mono tabular-nums text-[#3156C9] dark:text-[#00D878]">
                {exemptionSettings.generalMinSubjectScore > 0
                  ? formatDisplayNumber(exemptionSettings.generalMinSubjectScore, settings.numeralStyle)
                  : 'غير مقيّد'}
              </span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] font-bold">
              جبر كسر المعدل العام:{' '}
              <span
                className={
                  exemptionSettings.enableGeneralJabr
                    ? 'text-[#059669] dark:text-[#00D878]'
                    : 'text-[#64748B] dark:text-[#A3A3A3]'
                }
              >
                {exemptionSettings.enableGeneralJabr
                  ? 'مفعّل (وفق قاعدة التقريب)'
                  : 'معطّل (المعدل الدقيق)'}
              </span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] font-medium text-[#475569] dark:text-[#A3A3A3]">
              تقريب السعي السنوي:{' '}
              <strong className="text-[#1E293B] dark:text-[#FFFFFF]">
                {ROUNDING_RULE_LABELS[settings.roundingRule]?.title || settings.roundingRule}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!exemptionSettings.isConfigured && (
              <span data-sa-badge="warning" className="px-2.5 py-1 rounded-lg bg-[#FFF5E5] dark:bg-[#080808] border border-[#F0D7A5] dark:border-[#D69B42]/40 text-[#A66A12] dark:text-[#D69B42] text-[11px] font-bold">
                شروط افتراضية لنظام الإعفاء (لم تُعتمد يدوياً بعد)
              </span>
            )}
            <span
              data-sa-badge={exemptionSettings.isGeneralExemptionEnabled ? 'success' : 'danger'}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                exemptionSettings.isGeneralExemptionEnabled
                  ? 'bg-[#10B981]/10 dark:bg-[#080808] border-[#10B981]/30 dark:border-[#00D878]/30 text-[#059669] dark:text-[#00D878]'
                  : 'bg-[#E35D6A]/10 dark:bg-[#080808] border-[#E35D6A]/30 dark:border-[#E35D6A]/40 text-[#C83D4B] dark:text-[#E35D6A]'
              }`}
            >
              {exemptionSettings.isGeneralExemptionEnabled
                ? 'نظام الإعفاء العام: مفعّل'
                : 'نظام الإعفاء العام: معطّل'}
            </span>
          </div>
        </div>

        {!exemptionSettings.isGeneralExemptionEnabled && (
          <div data-sa-alert="danger" className="rounded-xl bg-[#FFF5F6] dark:bg-[#080808] border border-[#F3C5CA] dark:border-[#E35D6A]/40 px-3 py-2 text-[#C83D4B] dark:text-[#E35D6A] font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              نظام الإعفاء العام معطّل حالياً لهذا العام الدراسي من صفحة «الإعفاء العام والفردي»؛ لذا لن يُشمَل أي طالب بالإعفاء العام ما لم يُفعّل النظام من صفحة الإعدادات الأصلية.
            </span>
          </div>
        )}
      </div>

      {/* 3. Filter Toolbar + Statistical Summary Cards */}
      <div data-sa-surface="panel" className="bg-white dark:bg-[#0D0D0D] border border-[#DCE5F2] dark:border-[#242424] rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-4 app-card-surface">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
          </div>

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

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#475569] dark:text-[#A3A3A3] flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
              بحث عن طالب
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
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute left-2.5 top-2.5 text-[#64748B] hover:text-[#1E293B] dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] cursor-pointer text-xs"
                  aria-label="مسح البحث"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-2 border-t border-[#DCE5F2] dark:border-[#242424]">
          <TrendingUp className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
          <h3 className="text-xs font-black text-[#29466F] dark:text-[#FFFFFF]">
            ملخص توقعات الإعفاء العام للشعبة
          </h3>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div data-sa-kpi="blue" className="rounded-2xl border border-[#C9DDFB] dark:border-[#242424] bg-[#E8F1FE] dark:bg-[#080808] p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold leading-snug text-[#2648B3] dark:text-[#A3A3A3]">
                الطلاب الذين تمت دراسة وضعهم
              </span>
              <div data-sa-kpi-icon="true" className="w-8 h-8 rounded-xl bg-[#3156C9]/12 dark:bg-[#00D878]/12 text-[#2648B3] dark:text-[#00D878] flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-[#1E293B] dark:text-[#FFFFFF]">
              {formatDisplayNumber(stats.studiedCount, settings.numeralStyle)}
            </div>
          </div>

          <div data-sa-kpi="emerald" className="rounded-2xl border border-[#C3E7D6] dark:border-[#242424] bg-[#E6F6EE] dark:bg-[#080808] p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold leading-snug text-[#0D6A4B] dark:text-[#A3A3A3]">
                يمكنهم تحقيق شرط الإعفاء
              </span>
              <div data-sa-kpi-icon="true" className="w-8 h-8 rounded-xl bg-[#12805C]/12 dark:bg-[#00D878]/12 text-[#0D6A4B] dark:text-[#00D878] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-[#0D6A4B] dark:text-[#00D878]">
              {formatDisplayNumber(stats.canAchieveTotal, settings.numeralStyle)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[#0D6A4B]/80 dark:text-[#A3A3A3] mt-1">
              (
              {formatDisplayNumber(
                stats.studiedCount > 0
                  ? Math.round((stats.canAchieveTotal / stats.studiedCount) * 100)
                  : 0,
                settings.numeralStyle
              )}
              %)
            </div>
            {stats.needsHigh > 0 && (
              <p className="text-[11px] text-[#875B0B] dark:text-amber-400 font-semibold mt-0.5">
                منهم {formatDisplayNumber(stats.needsHigh, settings.numeralStyle)} يحتاجون درجات مرتفعة
              </p>
            )}
          </div>

          <div data-sa-kpi="rose" className="rounded-2xl border border-[#F1CCD9] dark:border-[#242424] bg-[#FCECF1] dark:bg-[#080808] p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold leading-snug text-[#992A4F] dark:text-[#A3A3A3]">
                لا يمكنهم تحقيق الشرط حسابياً
              </span>
              <div data-sa-kpi-icon="true" className="w-8 h-8 rounded-xl bg-[#C2406A]/12 dark:bg-rose-500/12 text-[#992A4F] dark:text-rose-400 flex items-center justify-center shrink-0">
                <XCircle className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-[#992A4F] dark:text-rose-400">
              {formatDisplayNumber(stats.impossibleCount, settings.numeralStyle)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[#992A4F]/80 dark:text-[#A3A3A3] mt-1">
              (
              {formatDisplayNumber(
                stats.studiedCount > 0
                  ? Math.round((stats.impossibleCount / stats.studiedCount) * 100)
                  : 0,
                settings.numeralStyle
              )}
              %)
            </div>
          </div>

          <div data-sa-kpi="amber" className="rounded-2xl border border-[#E8DCB8] dark:border-[#242424] bg-[#FAF4E4] dark:bg-[#080808] p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold leading-snug text-[#875B0B] dark:text-[#A3A3A3]">
                نقص بيانات (فصل 1 / نصف سنة)
              </span>
              <div data-sa-kpi-icon="true" className="w-8 h-8 rounded-xl bg-[#A87515]/12 dark:bg-amber-500/12 text-[#875B0B] dark:text-amber-400 flex items-center justify-center shrink-0">
                <HelpCircle className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-[#875B0B] dark:text-amber-400">
              {formatDisplayNumber(stats.incompleteCount, settings.numeralStyle)}
            </div>
          </div>
        </div>
      </div>

      {/* 5. Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#DCE5F2] dark:border-[#242424] pb-2">
        {(
          [
            { id: 'all', label: 'جميع الطلاب', count: stats.studiedCount },
            { id: 'can_achieve', label: 'يمكنهم التحقيق', count: stats.canAchieveTotal },
            {
              id: 'needs_high_scores',
              label: 'يحتاج درجات مرتفعة',
              count: stats.needsHigh,
            },
            { id: 'impossible', label: 'غير قابل للتحقيق', count: stats.impossibleCount },
            { id: 'incomplete_data', label: 'نقص بيانات', count: stats.incompleteCount },
          ] as { id: StatusFilter; label: string; count: number }[]
        ).map((tab) => {
          const isActive = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-sm'
                  : 'text-[#475569] dark:text-[#A3A3A3] bg-white dark:bg-[#0D0D0D] border border-[#DCE5F2] dark:border-[#242424] hover:bg-[#EDF1F7] hover:text-[#1E293B] dark:hover:bg-[#151515] dark:hover:text-[#FFFFFF]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums ${
                  isActive
                    ? 'bg-white/20 dark:bg-black/15 text-white dark:text-black'
                    : 'bg-[#EDF1F7] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3]'
                }`}
              >
                {formatDisplayNumber(tab.count, settings.numeralStyle)}
              </span>
            </button>
          );
        })}
      </div>

      <div data-sa-surface="panel" className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl overflow-hidden shadow-sm app-card-surface">
        <div data-sa-surface="sub" className="px-4 py-3.5 bg-[#F5F8FD] dark:bg-[#151515] border-b border-[#DCE5F2] dark:border-[#242424] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="font-bold text-[#1E293B] dark:text-[#FFFFFF] text-base flex items-center gap-2">
            <Award className="w-5 h-5 text-[#3156C9] dark:text-[#00D878]" />
            <span>نتائج تحليل وتنبؤ الإعفاء العام</span>
            <span data-sa-badge="blue" className="text-[11px] px-2.5 py-0.5 rounded-full bg-white dark:bg-[#080808] text-[#3156C9] dark:text-[#00D878] border border-[#DCE3ED] dark:border-[#242424] font-mono tabular-nums">
              {formatDisplayNumber(filteredPredictions.length, settings.numeralStyle)} طالب
            </span>
          </h3>
          <span className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
            اضغط على «معاينة ومحاكاة» لأي طالب لتجربة درجات الفصل الثاني الافتراضية لكل مادة
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs sm:text-sm border-collapse min-w-[920px]">
            <thead>
              <tr className="bg-[#EDF1F7] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] font-bold text-xs">
                <th className="py-3 px-3 text-center w-12">ت</th>
                <th className="py-3 px-4">اسم الطالب</th>
                <th className="py-3 px-3 text-center">الصف والشعبة</th>
                <th className="py-3 px-3 text-center">المعدل المطلوب</th>
                <th className="py-3 px-3 text-center">الوضع الحالي</th>
                <th className="py-3 px-3 text-center">مقدار الدرجات المطلوبة (ف2)</th>
                <th className="py-3 px-3 text-center">متوسط الدرجة المطلوب (ف2)</th>
                <th className="py-3 px-3 text-center">حالة التوقع</th>
                <th className="py-3 px-3 text-center">التفاصيل والمحاكاة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424]">
              {classSubjects.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-12 text-center text-[#64748B] dark:text-[#A3A3A3]"
                  >
                    لا توجد مواد دراسية مسجلة لهذا الصف لإجراء التنبؤ.
                  </td>
                </tr>
              ) : filteredPredictions.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-12 text-center text-[#64748B] dark:text-[#A3A3A3]"
                  >
                    {searchQuery || statusFilter !== 'all'
                      ? 'لا توجد نتائج مطابقة للبحث أو التصفية الحالية.'
                      : 'لا يوجد طلاب مسجلون في هذا الصف والشعبة.'}
                  </td>
                </tr>
              ) : (
                filteredPredictions.map((pred, idx) => {
                  const badgeProps = getStatusBadgeProps(pred.status);
                  const StatusIcon = badgeProps.icon;

                  return (
                    <tr
                      key={pred.student.id}
                      onClick={() => openStudentSimulator(pred)}
                      data-sa-row-hover="true"
                      className="hover:bg-[#F5F8FD] dark:hover:bg-[#151515] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-3 text-center font-mono tabular-nums text-xs text-[#64748B] dark:text-[#A3A3A3]">
                        {formatDisplayNumber(idx + 1, settings.numeralStyle)}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-bold text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
                          <span>{pred.student.name}</span>
                          <StudentStatusBadge status={pred.student.status} />
                        </div>
                        <div className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] flex items-center gap-2 mt-0.5 font-mono tabular-nums">
                          <span>#{formatDisplayNumber(pred.student.seatNumber, settings.numeralStyle)}</span>
                          {pred.student.registrationNumber && (
                            <span>• قيد: {formatNumeralString(pred.student.registrationNumber, settings.numeralStyle)}</span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-center text-xs font-semibold text-[#475569] dark:text-[#A3A3A3]">
                        {classSectionLabel}
                      </td>

                      <td className="py-3 px-3 text-center">
                        <span className="font-mono tabular-nums font-black text-sm text-[#3156C9] dark:text-[#00D878]">
                          {formatDisplayNumber(pred.requiredMinAverage, settings.numeralStyle)}%
                        </span>
                        <span className="block text-[10px] text-[#64748B] dark:text-[#A3A3A3] font-mono tabular-nums">
                          {pred.requiredMinSubjectScore > 0
                            ? `أدنى مادة: ${formatDisplayNumber(pred.requiredMinSubjectScore, settings.numeralStyle)}`
                            : 'بدون قيد أدنى للمادة'}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-center">
                        {pred.currentActualYearlyAverage !== null ? (
                          <div>
                            <span className="font-mono tabular-nums font-black text-sm text-[#1E293B] dark:text-[#FFFFFF]">
                              {pred.enableGeneralJabr && pred.evaluatedActualAverage !== null
                                ? `${formatDisplayNumber(pred.evaluatedActualAverage, settings.numeralStyle)}%`
                                : `${formatNumeralString(pred.currentActualYearlyAverage.toFixed(2), settings.numeralStyle)}%`}
                            </span>
                            {pred.enableGeneralJabr &&
                              pred.evaluatedActualAverage !== null &&
                              pred.evaluatedActualAverage !== pred.currentActualYearlyAverage && (
                                <span className="block text-[10px] text-[#64748B] dark:text-[#A3A3A3] font-mono tabular-nums">
                                  الأصلي: {formatNumeralString(pred.currentActualYearlyAverage.toFixed(2), settings.numeralStyle)}%
                                </span>
                              )}
                            <span className="block text-[10px] text-[#059669] dark:text-[#00D878] font-semibold">
                              الفصل ٢ مكتمل ({formatDisplayNumber(pred.actualTerm2EnteredCount, settings.numeralStyle)}/{formatDisplayNumber(pred.totalSubjectsCount, settings.numeralStyle)})
                            </span>
                          </div>
                        ) : pred.currentTwoTermAverage !== null ? (
                          <div>
                            <span className="font-mono tabular-nums font-bold text-sm text-[#1E293B] dark:text-[#FFFFFF]">
                              {formatNumeralString(pred.currentTwoTermAverage.toFixed(2), settings.numeralStyle)}%
                            </span>
                            <span className="block text-[10px] text-[#64748B] dark:text-[#A3A3A3]">
                              معدل ف1 ونصف السنة ({formatDisplayNumber(pred.readyTerm1MidtermCount, settings.numeralStyle)}/{formatDisplayNumber(pred.totalSubjectsCount, settings.numeralStyle)})
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
                            بيانات ناقصة ({formatDisplayNumber(pred.readyTerm1MidtermCount, settings.numeralStyle)}/{formatDisplayNumber(pred.totalSubjectsCount, settings.numeralStyle)})
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center">
                        {pred.status === 'already_achieved' ? (
                          <span className="text-xs font-bold text-[#059669] dark:text-[#00D878]">
                            مستوفٍ بالكامل
                          </span>
                        ) : pred.requiredTerm2Total !== null &&
                          pred.requiredTerm2MaxTotal !== null ? (
                          <div>
                            <span className="font-mono tabular-nums font-black text-sm text-[#1E293B] dark:text-[#FFFFFF]">
                              {formatDisplayNumber(pred.requiredTerm2Total, settings.numeralStyle)}
                            </span>
                            <span className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] font-mono tabular-nums mr-1">
                              / {formatDisplayNumber(pred.requiredTerm2MaxTotal, settings.numeralStyle)}
                            </span>
                            <span className="block text-[10px] text-[#64748B] dark:text-[#A3A3A3]">
                              عبر {formatDisplayNumber(pred.pendingSubjectsCount, settings.numeralStyle)} مواد متبقية
                            </span>
                          </div>
                        ) : (
                          <span className="text-[#64748B] dark:text-[#A3A3A3] font-mono">—</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center">
                        {pred.status === 'already_achieved' ? (
                          <span className="font-mono tabular-nums text-xs font-bold text-[#059669] dark:text-[#00D878]">
                            —
                          </span>
                        ) : pred.requiredTerm2Average !== null ? (
                          <span
                            className={`font-mono tabular-nums font-black text-sm ${
                              pred.status === 'needs_high_scores'
                                ? 'text-[#B45309] dark:text-[#D69B42]'
                                : 'text-[#059669] dark:text-[#00D878]'
                            }`}
                          >
                            {formatNumeralString(pred.requiredTerm2Average.toFixed(1), settings.numeralStyle)}
                          </span>
                        ) : (
                          <span className="text-[#64748B] dark:text-[#A3A3A3] font-mono">—</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center">
                        <div className="inline-flex flex-col items-center gap-1">
                          <span
                            data-sa-badge={badgeProps.saBadge}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${badgeProps.className}`}
                          >
                            <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>{pred.statusLabel}</span>
                          </span>
                          <span
                            className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] max-w-[220px] truncate"
                            title={formatNumeralString(pred.reason, settings.numeralStyle)}
                          >
                            {formatNumeralString(pred.reason, settings.numeralStyle)}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openStudentSimulator(pred);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EDF3FF] hover:bg-[#DFE9FF] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#3156C9] dark:text-[#00D878] border border-[#C9D8FF] dark:border-[#242424] text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>معاينة ومحاكاة</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 7. Student Per-Subject Details & Live Virtual Term 2 Simulator Modal */}
      <AnimatePresence>
      {selectedPrediction && liveSimulationSummary && (
        <MotionModal
          backdropClassName="fixed inset-0 z-[100] flex items-center justify-center bg-[#111C2A]/75 dark:bg-black/80 backdrop-blur-xs p-3 sm:p-6"
          panelClassName="w-full max-w-5xl max-h-[92dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#0D0D0D] border border-[#DCE5F2] dark:border-[#242424] shadow-2xl app-card-surface"
          onBackdropClick={closeStudentSimulator}
          ariaLabelledBy="prediction-simulator-title"
        >
            {/* Modal Header */}
            <div data-sa-surface="sub" className="px-4 sm:px-5 py-3.5 bg-[#F5F8FD] dark:bg-[#151515] border-b border-[#DCE5F2] dark:border-[#242424] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black flex items-center justify-center font-black text-base shadow-sm shrink-0">
                  {formatDisplayNumber(selectedPrediction.student.seatNumber, settings.numeralStyle)}
                </div>
                <div>
                  <h2
                    id="prediction-simulator-title"
                    className="font-black text-base sm:text-lg text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2 flex-wrap"
                  >
                    <span>{selectedPrediction.student.name}</span>
                    <StudentStatusBadge status={selectedPrediction.student.status} />
                  </h2>
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
                    {classSectionLabel} • تحليل المواد والمحاكاة الافتراضية للفصل الثاني (لا يُحفظ في قاعدة البيانات)
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 justify-end">
                {(selectedPrediction.status === 'achievable' ||
                  selectedPrediction.status === 'needs_high_scores') && (
                  <MotionButton
                    type="button"
                    onClick={applyRecommendedToSimulator}
                    className="px-3 py-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>تعبئة القيم المقترحة للتنبؤ</span>
                  </MotionButton>
                )}

                <MotionButton
                  type="button"
                  onClick={resetSimulatorToActual}
                  className="px-3 py-2 rounded-xl bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>إعادة ضبط</span>
                </MotionButton>

                <MotionButton
                  type="button"
                  onClick={closeStudentSimulator}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] text-xs font-bold hover:bg-[#F1F5F9] dark:hover:bg-[#151515] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>إغلاق</span>
                </MotionButton>
              </div>
            </div>

            {/* Live Simulation KPI Bar */}
            <div className="p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Simulated Average */}
                <div
                  data-sa-stat={
                    liveSimulationSummary.simulatedAverage === null
                      ? 'blue'
                      : liveSimulationSummary.meetsAverage
                      ? 'emerald'
                      : 'rose'
                  }
                  className="bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl p-3 flex items-center justify-between"
                >
                  <div>
                    <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                      {exemptionSettings.enableGeneralJabr
                        ? 'المعدل العام المتوقع (مع جبر الكسر)'
                        : 'المعدل العام المتوقع (المعدل الدقيق)'}
                    </p>
                    <p
                      className={`text-lg font-black font-mono tabular-nums ${
                        liveSimulationSummary.simulatedAverage === null
                          ? 'text-[#64748B] dark:text-[#A3A3A3]'
                          : liveSimulationSummary.meetsAverage
                          ? 'text-[#059669] dark:text-[#00D878]'
                          : 'text-[#C83D4B] dark:text-[#E35D6A]'
                      }`}
                    >
                      {liveSimulationSummary.simulatedAverage !== null
                        ? exemptionSettings.enableGeneralJabr
                          ? `${formatDisplayNumber(liveSimulationSummary.simulatedAverage, settings.numeralStyle)}%`
                          : `${formatNumeralString(liveSimulationSummary.simulatedAverage.toFixed(2), settings.numeralStyle)}%`
                        : '—'}
                    </p>
                    <p className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] font-mono tabular-nums">
                      {exemptionSettings.enableGeneralJabr &&
                      liveSimulationSummary.rawSimulatedAverage !== null &&
                      liveSimulationSummary.rawSimulatedAverage !==
                        liveSimulationSummary.simulatedAverage
                        ? `الأصلي: ${formatNumeralString(liveSimulationSummary.rawSimulatedAverage.toFixed(2), settings.numeralStyle)}% • المطلوب: ${formatDisplayNumber(selectedPrediction.requiredMinAverage, settings.numeralStyle)}%`
                        : `الشرط المطلوب: ${formatDisplayNumber(selectedPrediction.requiredMinAverage, settings.numeralStyle)}%`}
                    </p>
                  </div>
                  <SlidersHorizontal className="w-6 h-6 text-[#3156C9] dark:text-[#00D878] shrink-0" />
                </div>

                {/* Simulated Minimum Subject */}
                <div
                  data-sa-stat={
                    liveSimulationSummary.minSubjectYearly === null
                      ? 'amber'
                      : liveSimulationSummary.meetsMinSubject
                      ? 'emerald'
                      : 'rose'
                  }
                  className="bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl p-3 flex items-center justify-between"
                >
                  <div>
                    <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                      أدنى درجة سعي سنوي في المحاكاة
                    </p>
                    <p
                      className={`text-lg font-black font-mono tabular-nums ${
                        liveSimulationSummary.minSubjectYearly === null
                          ? 'text-[#64748B] dark:text-[#A3A3A3]'
                          : liveSimulationSummary.meetsMinSubject
                          ? 'text-[#059669] dark:text-[#00D878]'
                          : 'text-[#C83D4B] dark:text-[#E35D6A]'
                      }`}
                    >
                      {liveSimulationSummary.minSubjectYearly !== null
                        ? formatDisplayNumber(liveSimulationSummary.minSubjectYearly, settings.numeralStyle)
                        : '—'}
                    </p>
                    <p className="text-[10px] text-[#64748B] dark:text-[#A3A3A3]">
                      {liveSimulationSummary.minSubjectName
                        ? `${liveSimulationSummary.minSubjectName} (${
                            selectedPrediction.requiredMinSubjectScore > 0
                              ? `الحد الأدنى: ${formatDisplayNumber(selectedPrediction.requiredMinSubjectScore, settings.numeralStyle)}`
                              : 'بدون قيد أدنى'
                          })`
                        : selectedPrediction.requiredMinSubjectScore > 0
                        ? `الحد الأدنى: ${formatDisplayNumber(selectedPrediction.requiredMinSubjectScore, settings.numeralStyle)}`
                        : 'بدون قيد أدنى للمادة'}
                    </p>
                  </div>
                  <Award className="w-6 h-6 text-[#B45309] dark:text-[#D69B42] shrink-0" />
                </div>

                {/* Live Result Verdict */}
                <div
                  data-sa-stat={
                    !selectedPrediction.isGeneralExemptionEnabled
                      ? 'amber'
                      : liveSimulationSummary.isSimulatedEligible
                      ? 'emerald'
                      : liveSimulationSummary.isComplete
                      ? 'rose'
                      : 'amber'
                  }
                  className={`rounded-xl p-3 border flex items-center justify-between dark:bg-[#080808] ${
                    !selectedPrediction.isGeneralExemptionEnabled
                      ? 'bg-[#FFF8EB] border-[#F0D7A5] dark:border-[#D69B42]/40'
                      : liveSimulationSummary.isSimulatedEligible
                      ? 'bg-[#EDFBF4] border-[#B7E4D0] dark:border-[#00D878]/40'
                      : liveSimulationSummary.isComplete
                      ? 'bg-[#FFF5F6] border-[#F3C5CA] dark:border-[#E35D6A]/40'
                      : 'bg-[#FFF8EB] border-[#F0D7A5] dark:border-[#D69B42]/40'
                  }`}
                >
                  <div>
                    <p className="text-[11px] font-semibold text-[#475569] dark:text-[#A3A3A3]">
                      نتيجة المحاكاة الافتراضية
                    </p>
                    {!selectedPrediction.isGeneralExemptionEnabled ? (
                      <div className="mt-0.5">
                        <p className="text-xs font-black text-[#B45309] dark:text-[#D69B42]">
                          نظام الإعفاء العام معطّل في الإعدادات
                        </p>
                        {liveSimulationSummary.isComplete && (
                          <p className="text-[10px] text-[#B45309]/90 dark:text-[#D69B42]/90 mt-0.5">
                            {liveSimulationSummary.meetsAverage &&
                            liveSimulationSummary.meetsMinSubject
                              ? 'تستوفي الدرجات الحدود الرقمية لو كان النظام مفعّلاً'
                              : 'الدرجات لا تستوفي الحدود الرقمية أيضاً'}
                          </p>
                        )}
                      </div>
                    ) : liveSimulationSummary.isSimulatedEligible ? (
                      <p className="text-sm font-black text-[#059669] dark:text-[#00D878] mt-0.5">
                        يستحق الإعفاء العام وفق المحاكاة
                      </p>
                    ) : liveSimulationSummary.hasInvalidInput ? (
                      <p data-sa-tone="rose" className="text-xs font-bold text-[#C83D4B] dark:text-[#E35D6A] mt-0.5">
                        توجد درجة افتراضية خارج النطاق المسموح
                      </p>
                    ) : liveSimulationSummary.isComplete ? (
                      <div className="mt-0.5">
                        <p className="text-sm font-black text-[#C83D4B] dark:text-[#E35D6A]">
                          لا يحقق شرط الإعفاء العام
                        </p>
                        <p className="text-[10px] text-[#C83D4B]/90 dark:text-[#E35D6A]/90">
                          {!liveSimulationSummary.meetsAverage &&
                          liveSimulationSummary.simulatedAverage !== null
                            ? `ينقص المعدل ${formatNumeralString(
                                (
                                  selectedPrediction.requiredMinAverage -
                                  liveSimulationSummary.simulatedAverage
                                ).toFixed(2),
                                settings.numeralStyle
                              )}% `
                            : ''}
                          {!liveSimulationSummary.meetsMinSubject &&
                          liveSimulationSummary.minSubjectName
                            ? `• ${liveSimulationSummary.minSubjectName} دون ${formatDisplayNumber(selectedPrediction.requiredMinSubjectScore, settings.numeralStyle)}`
                            : ''}
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs font-bold text-[#B45309] dark:text-[#D69B42] mt-0.5">
                        مكتمل {formatDisplayNumber(liveSimulationSummary.completeCount, settings.numeralStyle)} من{' '}
                        {formatDisplayNumber(liveSimulationSummary.totalCount, settings.numeralStyle)} مواد لحساب المعدل
                      </p>
                    )}
                  </div>
                  {!selectedPrediction.isGeneralExemptionEnabled ? (
                    <AlertTriangle className="w-6 h-6 text-[#B45309] dark:text-[#D69B42] shrink-0" />
                  ) : liveSimulationSummary.isSimulatedEligible ? (
                    <CheckCircle2 className="w-6 h-6 text-[#059669] dark:text-[#00D878] shrink-0" />
                  ) : liveSimulationSummary.isComplete ? (
                    <XCircle className="w-6 h-6 text-[#C83D4B] dark:text-[#E35D6A] shrink-0" />
                  ) : (
                    <HelpCircle className="w-6 h-6 text-[#B45309] dark:text-[#D69B42] shrink-0" />
                  )}
                </div>
              </div>

              {/* Per-Subject Simulation Table */}
              <div className="overflow-x-auto rounded-xl border border-[#DCE3ED] dark:border-[#242424]">
                <table className="w-full text-right text-xs sm:text-sm border-collapse min-w-[740px]">
                  <thead>
                    <tr className="bg-[#EDF1F7] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] font-bold text-xs">
                      <th className="py-3 px-2.5 text-center w-10">ت</th>
                      <th className="py-3 px-3">المادة</th>
                      <th className="py-3 px-2.5 text-center">الفصل الأول</th>
                      <th className="py-3 px-2.5 text-center">نصف السنة</th>
                      <th className="py-3 px-2.5 text-center">الفصل الثاني الفعلي</th>
                      <th className="py-3 px-2.5 text-center">المطلوب في الفصل الثاني</th>
                      <th className="py-3 px-3 text-center">الفصل الثاني الافتراضي (محاكاة)</th>
                      <th className="py-3 px-2.5 text-center">السعي السنوي المتوقع</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424]">
                    {liveSimulationSummary.rows.map(
                      ({ detail, rawInput, validationError, simYearly }, idx) => {
                        const isSubjectFloorOk =
                          simYearly !== null &&
                          simYearly >= selectedPrediction.requiredMinSubjectScore;

                        return (
                          <tr
                            key={detail.subject.id}
                            className="bg-white dark:bg-[#0D0D0D] hover:bg-[#F8FAFC] dark:hover:bg-[#151515]"
                          >
                            <td className="py-2.5 px-2.5 text-center font-mono tabular-nums text-xs text-[#64748B] dark:text-[#A3A3A3]">
                              {formatDisplayNumber(idx + 1, settings.numeralStyle)}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                              <span>{detail.subject.name}</span>
                              <span className="block text-[10px] font-normal text-[#64748B] dark:text-[#A3A3A3] font-mono tabular-nums">
                                النهاية العظمى: {formatDisplayNumber(detail.maxScore, settings.numeralStyle)}
                              </span>
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-mono tabular-nums font-bold">
                              {detail.term1Score !== null ? (
                                <span className="text-[#1E293B] dark:text-[#FFFFFF]">
                                  {formatDisplayNumber(detail.term1Score, settings.numeralStyle)}
                                </span>
                              ) : (
                                <span className="text-[11px] font-sans font-semibold text-[#C83D4B] dark:text-[#E35D6A]">
                                  غير مدخلة
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-mono tabular-nums font-bold">
                              {detail.midtermScore !== null ? (
                                <span className="text-[#1E293B] dark:text-[#FFFFFF]">
                                  {formatDisplayNumber(detail.midtermScore, settings.numeralStyle)}
                                </span>
                              ) : (
                                <span className="text-[11px] font-sans font-semibold text-[#C83D4B] dark:text-[#E35D6A]">
                                  غير مدخلة
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-mono tabular-nums">
                              {detail.actualTerm2Score !== null ? (
                                <span className="font-bold text-[#3156C9] dark:text-[#00D878]">
                                  {formatDisplayNumber(detail.actualTerm2Score, settings.numeralStyle)}
                                </span>
                              ) : (
                                <span className="text-[#64748B] dark:text-[#A3A3A3]">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-mono tabular-nums">
                              {!detail.hasTerm1AndMidterm ? (
                                <span className="text-[11px] font-sans text-[#64748B] dark:text-[#A3A3A3]">
                                  نقص بيانات
                                </span>
                              ) : !detail.canMeetSubjectFloor ? (
                                <span
                                  data-sa-badge="danger"
                                  className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-sans font-bold bg-[#E35D6A]/12 text-[#C83D4B] dark:text-[#E35D6A]"
                                  title={`أقصى سعي سنوي ممكن هو ${formatDisplayNumber(detail.maxPossibleYearly, settings.numeralStyle)} وهو أقل من ${formatDisplayNumber(selectedPrediction.requiredMinSubjectScore, settings.numeralStyle)}`}
                                >
                                  أقصى سعي {formatDisplayNumber(detail.maxPossibleYearly, settings.numeralStyle)}
                                </span>
                              ) : detail.recommendedTerm2Score !== null ? (
                                <span className="font-black text-[#059669] dark:text-[#00D878]">
                                  {formatDisplayNumber(detail.recommendedTerm2Score, settings.numeralStyle)}
                                </span>
                              ) : (
                                <span className="text-[#64748B] dark:text-[#A3A3A3]">—</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-center">
                              <div className="mx-auto max-w-[110px]">
                                <input
                                  type="text"
                                  dir="ltr"
                                  disabled={!detail.hasTerm1AndMidterm}
                                  value={rawInput}
                                  placeholder={
                                    detail.hasTerm1AndMidterm
                                      ? `0 - ${detail.maxScore}`
                                      : 'غير متاح'
                                  }
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setSimulatedTerm2Inputs((prev) => ({
                                      ...prev,
                                      [detail.subject.id]: val,
                                    }));
                                  }}
                                  className={`w-full h-9 px-2 text-center font-mono tabular-nums text-sm font-bold rounded-lg border-[1.5px] focus:outline-hidden transition-colors ${
                                    !detail.hasTerm1AndMidterm
                                      ? 'bg-[#F1F5F9] dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] text-[#94A3B8] dark:text-[#666666] cursor-not-allowed'
                                      : validationError
                                      ? 'bg-[#FFF1F2] dark:bg-[#080808] border-[#E35D6A] dark:border-[#E35D6A] text-[#C83D4B] dark:text-[#E35D6A]'
                                      : 'bg-white dark:bg-[#080808] border-[#5B8DEF] dark:border-[#00D878]/70 text-[#0F172A] dark:text-[#FFFFFF] focus:border-[#3156C9] dark:focus:border-[#00D878] focus:ring-2 focus:ring-[#3156C9]/20 dark:focus:ring-[#00D878]/20'
                                  }`}
                                />
                                {validationError && (
                                  <span className="block text-[10px] text-[#C83D4B] dark:text-[#E35D6A] mt-0.5">
                                    {validationError}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-mono tabular-nums">
                              {simYearly !== null ? (
                                <span
                                  data-sa-badge={isSubjectFloorOk ? 'success' : 'danger'}
                                  className={`inline-flex items-center justify-center min-w-[44px] px-2 py-0.5 rounded-md text-sm font-black ${
                                    isSubjectFloorOk
                                      ? 'bg-[#10B981]/12 text-[#059669] dark:bg-[#00D878]/12 dark:text-[#00D878]'
                                      : 'bg-[#E35D6A]/12 text-[#C83D4B] dark:bg-[#E35D6A]/12 dark:text-[#E35D6A]'
                                  }`}
                                >
                                  {formatDisplayNumber(simYearly, settings.numeralStyle)}
                                </span>
                              ) : (
                                <span className="text-[#64748B] dark:text-[#A3A3A3]">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      }
                    )}
                  </tbody>
                </table>
              </div>

              <div data-sa-alert="info" className="rounded-xl bg-[#F5F8FD] dark:bg-[#080808] border border-[#DCE5F2] dark:border-[#242424] px-3.5 py-2.5 text-[11px] text-[#475569] dark:text-[#A3A3A3] flex items-center gap-2">
                <Info className="w-4 h-4 text-[#3156C9] dark:text-[#00D878] shrink-0" />
                <span>
                  جميع الدرجات المدخلة في عمود «الفصل الثاني الافتراضي» هي لأغراض المحاكاة الفورية فقط وتُلغى تلقائياً عند الإغلاق دون أي تعديل على قاعدة البيانات.
                </span>
              </div>
            </div>
        </MotionModal>
      )}
      </AnimatePresence>
    </div>
  );
};
