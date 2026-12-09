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
            'bg-[#10B981]/12 text-[#059669] dark:text-[#34D399] border-[#10B981]/30',
          icon: Award,
        };
      case 'achievable':
        return {
          className:
            'bg-[#10B981]/12 text-[#059669] dark:text-[#34D399] border-[#10B981]/30',
          icon: CheckCircle2,
        };
      case 'needs_high_scores':
        return {
          className:
            'bg-[#D69B42]/12 text-[#B45309] dark:text-[#FBBF24] border-[#D69B42]/35',
          icon: AlertTriangle,
        };
      case 'impossible':
        return {
          className:
            'bg-[#E35D6A]/12 text-[#C83D4B] dark:text-[#FDA4AF] border-[#E35D6A]/35',
          icon: XCircle,
        };
      case 'system_disabled':
        return {
          className:
            'bg-[#D69B42]/12 text-[#B45309] dark:text-[#FBBF24] border-[#D69B42]/35',
          icon: AlertTriangle,
        };
      case 'incomplete_data':
        return {
          className:
            'bg-[#EDF1F7] dark:bg-[#26364B] text-[#475569] dark:text-[#A8B5C7] border-[#DCE3ED] dark:border-[#3A4B63]',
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
      <div className="bg-white dark:bg-[#172235] border border-[#DCE5F2] dark:border-[#2B3B52] rounded-2xl px-4 py-3.5 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-3 app-card-surface">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-[#3156C9]/10 dark:bg-[#2785F5]/15 border border-[#3156C9]/25 dark:border-[#2785F5]/30 flex items-center justify-center text-[#3156C9] dark:text-[#60A5FA] shadow-xs shrink-0">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-[#1E293B] dark:text-[#E2E8F0] flex items-center gap-2 flex-wrap">
              التنبؤ بالإعفاء العام
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#3156C9]/10 dark:bg-[#2785F5]/15 text-[#3156C9] dark:text-[#60A5FA] border border-[#3156C9]/25 dark:border-[#2785F5]/30 font-bold">
                محاكاة وتحليل استباقي
              </span>
            </h1>
            <p className="text-xs text-[#64748B] dark:text-[#8493A8] mt-0.5">
              حساب الدرجات المطلوبة في الفصل الثاني لتحقيق شرط الإعفاء العام استناداً إلى الفصل الأول ونصف السنة
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
          <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#10B981]/10 border border-[#10B981]/25 text-[#059669] dark:text-[#34D399] text-xs font-bold">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>وضع قراءة ومحاكاة فقط — لا يُعدّل الدرجات الفعلية</span>
          </span>
        </div>
      </div>

      {/* 2. Active Exemption Rules Info Strip (Read directly from ExemptionView settings) */}
      <div className="bg-[#F5F8FD] dark:bg-[#1B2A40] border border-[#DCE5F2] dark:border-[#2B3B52] rounded-2xl px-4 py-3 flex flex-col gap-2.5 text-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 text-[#334155] dark:text-[#CBD5E1]">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-[#3156C9] dark:text-[#60A5FA]">
              <Info className="w-4 h-4 shrink-0" />
              شروط الإعفاء المعتمدة من صفحة «الإعفاء العام والفردي» للعام ({formatNumeralString(activeYear?.name || '—', settings.numeralStyle)}):
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#172235] border border-[#DCE3ED] dark:border-[#2D3B4D] font-bold">
              المعدل العام المطلوب:{' '}
              <span className="font-mono tabular-nums text-[#059669] dark:text-[#34D399]">
                {formatDisplayNumber(exemptionSettings.generalMinAverage, settings.numeralStyle)}%
              </span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#172235] border border-[#DCE3ED] dark:border-[#2D3B4D] font-bold">
              الحد الأدنى لأي مادة:{' '}
              <span className="font-mono tabular-nums text-[#3156C9] dark:text-[#60A5FA]">
                {exemptionSettings.generalMinSubjectScore > 0
                  ? formatDisplayNumber(exemptionSettings.generalMinSubjectScore, settings.numeralStyle)
                  : 'غير مقيّد'}
              </span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#172235] border border-[#DCE3ED] dark:border-[#2D3B4D] font-bold">
              جبر كسر المعدل العام:{' '}
              <span
                className={
                  exemptionSettings.enableGeneralJabr
                    ? 'text-[#059669] dark:text-[#34D399]'
                    : 'text-[#64748B] dark:text-[#8493A8]'
                }
              >
                {exemptionSettings.enableGeneralJabr
                  ? 'مفعّل (وفق قاعدة التقريب)'
                  : 'معطّل (المعدل الدقيق)'}
              </span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#172235] border border-[#DCE3ED] dark:border-[#2D3B4D] font-medium text-[#475569] dark:text-[#A8B5C7]">
              تقريب السعي السنوي:{' '}
              <strong className="text-[#1E293B] dark:text-[#E2E8F0]">
                {ROUNDING_RULE_LABELS[settings.roundingRule]?.title || settings.roundingRule}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!exemptionSettings.isConfigured && (
              <span className="px-2.5 py-1 rounded-lg bg-[#FFF5E5] dark:bg-[#3A3021] border border-[#F0D7A5] dark:border-[#76572D] text-[#A66A12] dark:text-[#F2CA7A] text-[11px] font-bold">
                شروط افتراضية لنظام الإعفاء (لم تُعتمد يدوياً بعد)
              </span>
            )}
            <span
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                exemptionSettings.isGeneralExemptionEnabled
                  ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#059669] dark:text-[#34D399]'
                  : 'bg-[#E35D6A]/10 border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#FDA4AF]'
              }`}
            >
              {exemptionSettings.isGeneralExemptionEnabled
                ? 'نظام الإعفاء العام: مفعّل'
                : 'نظام الإعفاء العام: معطّل'}
            </span>
          </div>
        </div>

        {!exemptionSettings.isGeneralExemptionEnabled && (
          <div className="rounded-xl bg-[#FFF5F6] dark:bg-[#331B23] border border-[#F3C5CA] dark:border-[#6A2D3B] px-3 py-2 text-[#C83D4B] dark:text-[#FDA4AF] font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              نظام الإعفاء العام معطّل حالياً لهذا العام الدراسي من صفحة «الإعفاء العام والفردي»؛ لذا لن يُشمَل أي طالب بالإعفاء العام ما لم يُفعّل النظام من صفحة الإعدادات الأصلية.
            </span>
          </div>
        )}
      </div>

      {/* 3. Filter Toolbar + Statistical Summary Cards */}
      <div className="bg-white dark:bg-[#172235] border border-[#DCE5F2] dark:border-[#2B3B52] rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-4 app-card-surface">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Academic Year */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#475569] dark:text-[#A8B5C7] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#60A5FA]" />
              العام الدراسي
            </label>
            <select
              value={selectedYearId}
              onChange={(e) => setSelectedYearId(e.target.value)}
              className="w-full bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-xl px-3 py-2 text-xs sm:text-sm text-[#1E293B] dark:text-[#E2E8F0] font-medium focus:outline-none focus:border-[#2785F5] cursor-pointer"
            >
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {formatNumeralString(y.name, settings.numeralStyle)} {y.isCurrent ? '(الحالي)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Class */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#475569] dark:text-[#A8B5C7] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#60A5FA]" />
              الصف الدراسي
            </label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-xl px-3 py-2 text-xs sm:text-sm text-[#1E293B] dark:text-[#E2E8F0] font-medium focus:outline-none focus:border-[#2785F5] cursor-pointer"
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

          {/* Section */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#475569] dark:text-[#A8B5C7] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#60A5FA]" />
              الشعبة
            </label>
            <select
              value={selectedSectionId}
              disabled={availableSections.length === 0}
              onChange={(e) => setSelectedSectionId(e.target.value)}
              className={`w-full bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-xl px-3 py-2 text-xs sm:text-sm text-[#1E293B] dark:text-[#E2E8F0] font-medium focus:outline-none focus:border-[#2785F5] cursor-pointer ${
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

          {/* Search */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#475569] dark:text-[#A8B5C7] flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#60A5FA]" />
              بحث عن طالب
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="ابحث بالاسم أو رقم القيد..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-xl pl-8 pr-3 py-2 text-xs sm:text-sm text-[#1E293B] dark:text-[#E2E8F0] placeholder:text-[#64748B] dark:placeholder:text-[#8493A8] focus:outline-none focus:border-[#2785F5]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute left-2.5 top-2.5 text-[#64748B] hover:text-[#1E293B] dark:text-[#8493A8] dark:hover:text-[#E2E8F0] cursor-pointer text-xs"
                  aria-label="مسح البحث"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 4. Statistical Summary Cards */}
        <div className="flex items-center gap-2 pt-2 border-t border-[#DCE5F2] dark:border-[#2B3B52]">
          <TrendingUp className="w-4 h-4 text-[#3156C9] dark:text-[#83A5FF]" />
          <h3 className="text-xs font-black text-[#29466F] dark:text-[#D9E6FA]">
            ملخص توقعات الإعفاء العام للشعبة
          </h3>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Total Studied */}
          <div className="bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-xl p-3 flex items-center justify-between">
            <div>
              <p className="text-[11px] text-[#64748B] dark:text-[#8493A8]">
                الطلاب الذين تمت دراسة وضعهم
              </p>
              <p className="text-lg font-black font-mono tabular-nums text-[#1E293B] dark:text-[#E2E8F0]">
                {formatDisplayNumber(stats.studiedCount, settings.numeralStyle)}
              </p>
            </div>
            <Users className="w-6 h-6 text-[#64748B] dark:text-[#8493A8] shrink-0" />
          </div>

          {/* Achievable */}
          <div className="bg-[#EDFBF4] dark:bg-[#15352B] border border-[#B7E4D0] dark:border-[#2A624F] rounded-xl p-3 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[11px] text-[#059669] dark:text-[#34D399] font-semibold">
                يمكنهم تحقيق شرط الإعفاء
              </p>
              <div className="flex items-baseline gap-1.5">
                <p className="text-lg font-black font-mono tabular-nums text-[#059669] dark:text-[#34D399]">
                  {formatDisplayNumber(stats.canAchieveTotal, settings.numeralStyle)}
                </p>
                <span className="text-[10px] font-mono tabular-nums text-[#059669]/80 dark:text-[#34D399]/80">
                  (
                  {formatDisplayNumber(
                    stats.studiedCount > 0
                      ? Math.round((stats.canAchieveTotal / stats.studiedCount) * 100)
                      : 0,
                    settings.numeralStyle
                  )}
                  %)
                </span>
              </div>
              {stats.needsHigh > 0 && (
                <p className="text-[10px] text-[#B45309] dark:text-[#FBBF24] font-semibold mt-0.5">
                  منهم {formatDisplayNumber(stats.needsHigh, settings.numeralStyle)} يحتاجون درجات مرتفعة
                </p>
              )}
            </div>
            <CheckCircle2 className="w-6 h-6 text-[#059669] dark:text-[#34D399] shrink-0" />
          </div>

          {/* Mathematically Impossible */}
          <div className="bg-[#FFF5F6] dark:bg-[#331B23] border border-[#F3C5CA] dark:border-[#6A2D3B] rounded-xl p-3 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[11px] text-[#C83D4B] dark:text-[#FDA4AF] font-semibold">
                لا يمكنهم تحقيق الشرط حسابياً
              </p>
              <div className="flex items-baseline gap-1.5">
                <p className="text-lg font-black font-mono tabular-nums text-[#C83D4B] dark:text-[#FDA4AF]">
                  {formatDisplayNumber(stats.impossibleCount, settings.numeralStyle)}
                </p>
                <span className="text-[10px] font-mono tabular-nums text-[#C83D4B]/80 dark:text-[#FDA4AF]/80">
                  (
                  {formatDisplayNumber(
                    stats.studiedCount > 0
                      ? Math.round((stats.impossibleCount / stats.studiedCount) * 100)
                      : 0,
                    settings.numeralStyle
                  )}
                  %)
                </span>
              </div>
            </div>
            <XCircle className="w-6 h-6 text-[#C83D4B] dark:text-[#FDA4AF] shrink-0" />
          </div>

          {/* Incomplete Data */}
          <div className="bg-[#FFF8EB] dark:bg-[#332A1B] border border-[#F0D7A5] dark:border-[#6D542B] rounded-xl p-3 flex items-center justify-between">
            <div>
              <p className="text-[11px] text-[#B45309] dark:text-[#FBBF24] font-semibold">
                نقص بيانات (فصل 1 / نصف سنة)
              </p>
              <p className="text-lg font-black font-mono tabular-nums text-[#B45309] dark:text-[#FBBF24]">
                {formatDisplayNumber(stats.incompleteCount, settings.numeralStyle)}
              </p>
            </div>
            <HelpCircle className="w-6 h-6 text-[#B45309] dark:text-[#FBBF24] shrink-0" />
          </div>
        </div>
      </div>

      {/* 5. Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#DCE5F2] dark:border-[#2B3B52] pb-2">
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
                  ? 'bg-[#3156C9] text-white shadow-sm'
                  : 'text-[#475569] dark:text-[#A8B5C7] bg-white dark:bg-[#172235] border border-[#DCE5F2] dark:border-[#2B3B52] hover:bg-[#EDF1F7] dark:hover:bg-[#26364B]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-[#EDF1F7] dark:bg-[#26364B] text-[#475569] dark:text-[#A8B5C7]'
                }`}
              >
                {formatDisplayNumber(tab.count, settings.numeralStyle)}
              </span>
            </button>
          );
        })}
      </div>

      {/* 6. Main Student Predictions Table */}
      <div className="bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-2xl overflow-hidden shadow-sm app-card-surface">
        <div className="px-4 py-3.5 bg-[#F5F8FD] dark:bg-[#1B2A40] border-b border-[#DCE5F2] dark:border-[#2B3B52] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="font-bold text-[#1E293B] dark:text-[#E2E8F0] text-base flex items-center gap-2">
            <Award className="w-5 h-5 text-[#3156C9] dark:text-[#60A5FA]" />
            <span>نتائج تحليل وتنبؤ الإعفاء العام</span>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white dark:bg-[#26364B] text-[#3156C9] dark:text-[#60A5FA] border border-[#DCE3ED] dark:border-[#34465F] font-mono tabular-nums">
              {formatDisplayNumber(filteredPredictions.length, settings.numeralStyle)} طالب
            </span>
          </h3>
          <span className="text-xs text-[#64748B] dark:text-[#8493A8]">
            اضغط على «معاينة ومحاكاة» لأي طالب لتجربة درجات الفصل الثاني الافتراضية لكل مادة
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs sm:text-sm border-collapse min-w-[920px]">
            <thead>
              <tr className="bg-[#EDF1F7] dark:bg-[#26364B] border-b border-[#DCE3ED] dark:border-[#2D3B4D] text-[#1E293B] dark:text-[#E2E8F0] font-bold text-xs">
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
            <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#2D3B4D]">
              {classSubjects.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-12 text-center text-[#64748B] dark:text-[#8493A8]"
                  >
                    لا توجد مواد دراسية مسجلة لهذا الصف لإجراء التنبؤ.
                  </td>
                </tr>
              ) : filteredPredictions.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-12 text-center text-[#64748B] dark:text-[#8493A8]"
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
                      className="hover:bg-[#F5F8FD] dark:hover:bg-[#243449]/70 transition-colors cursor-pointer"
                    >
                      {/* ت */}
                      <td className="py-3 px-3 text-center font-mono tabular-nums text-xs text-[#64748B] dark:text-[#8493A8]">
                        {formatDisplayNumber(idx + 1, settings.numeralStyle)}
                      </td>

                      {/* اسم الطالب */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#1E293B] dark:text-[#E2E8F0] flex items-center gap-2">
                          <span>{pred.student.name}</span>
                          <StudentStatusBadge status={pred.student.status} />
                        </div>
                        <div className="text-[11px] text-[#64748B] dark:text-[#8493A8] flex items-center gap-2 mt-0.5 font-mono tabular-nums">
                          <span>#{formatDisplayNumber(pred.student.seatNumber, settings.numeralStyle)}</span>
                          {pred.student.registrationNumber && (
                            <span>• قيد: {formatNumeralString(pred.student.registrationNumber, settings.numeralStyle)}</span>
                          )}
                        </div>
                      </td>

                      {/* الصف والشعبة */}
                      <td className="py-3 px-3 text-center text-xs font-semibold text-[#475569] dark:text-[#A8B5C7]">
                        {classSectionLabel}
                      </td>

                      {/* معدل الإعفاء المطلوب */}
                      <td className="py-3 px-3 text-center">
                        <span className="font-mono tabular-nums font-black text-sm text-[#3156C9] dark:text-[#60A5FA]">
                          {formatDisplayNumber(pred.requiredMinAverage, settings.numeralStyle)}%
                        </span>
                        <span className="block text-[10px] text-[#64748B] dark:text-[#8493A8] font-mono tabular-nums">
                          {pred.requiredMinSubjectScore > 0
                            ? `أدنى مادة: ${formatDisplayNumber(pred.requiredMinSubjectScore, settings.numeralStyle)}`
                            : 'بدون قيد أدنى للمادة'}
                        </span>
                      </td>

                      {/* وضع الطالب الحالي */}
                      <td className="py-3 px-3 text-center">
                        {pred.currentActualYearlyAverage !== null ? (
                          <div>
                            <span className="font-mono tabular-nums font-black text-sm text-[#1E293B] dark:text-[#E2E8F0]">
                              {pred.enableGeneralJabr && pred.evaluatedActualAverage !== null
                                ? `${formatDisplayNumber(pred.evaluatedActualAverage, settings.numeralStyle)}%`
                                : `${formatNumeralString(pred.currentActualYearlyAverage.toFixed(2), settings.numeralStyle)}%`}
                            </span>
                            {pred.enableGeneralJabr &&
                              pred.evaluatedActualAverage !== null &&
                              pred.evaluatedActualAverage !== pred.currentActualYearlyAverage && (
                                <span className="block text-[10px] text-[#64748B] dark:text-[#8493A8] font-mono tabular-nums">
                                  الأصلي: {formatNumeralString(pred.currentActualYearlyAverage.toFixed(2), settings.numeralStyle)}%
                                </span>
                              )}
                            <span className="block text-[10px] text-[#059669] dark:text-[#34D399] font-semibold">
                              الفصل ٢ مكتمل ({formatDisplayNumber(pred.actualTerm2EnteredCount, settings.numeralStyle)}/{formatDisplayNumber(pred.totalSubjectsCount, settings.numeralStyle)})
                            </span>
                          </div>
                        ) : pred.currentTwoTermAverage !== null ? (
                          <div>
                            <span className="font-mono tabular-nums font-bold text-sm text-[#1E293B] dark:text-[#E2E8F0]">
                              {formatNumeralString(pred.currentTwoTermAverage.toFixed(2), settings.numeralStyle)}%
                            </span>
                            <span className="block text-[10px] text-[#64748B] dark:text-[#8493A8]">
                              معدل ف1 ونصف السنة ({formatDisplayNumber(pred.readyTerm1MidtermCount, settings.numeralStyle)}/{formatDisplayNumber(pred.totalSubjectsCount, settings.numeralStyle)})
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-[#64748B] dark:text-[#8493A8]">
                            بيانات ناقصة ({formatDisplayNumber(pred.readyTerm1MidtermCount, settings.numeralStyle)}/{formatDisplayNumber(pred.totalSubjectsCount, settings.numeralStyle)})
                          </span>
                        )}
                      </td>

                      {/* مقدار الدرجات المطلوبة في الفصل الثاني */}
                      <td className="py-3 px-3 text-center">
                        {pred.status === 'already_achieved' ? (
                          <span className="text-xs font-bold text-[#059669] dark:text-[#34D399]">
                            مستوفٍ بالكامل
                          </span>
                        ) : pred.requiredTerm2Total !== null &&
                          pred.requiredTerm2MaxTotal !== null ? (
                          <div>
                            <span className="font-mono tabular-nums font-black text-sm text-[#1E293B] dark:text-[#E2E8F0]">
                              {formatDisplayNumber(pred.requiredTerm2Total, settings.numeralStyle)}
                            </span>
                            <span className="text-[11px] text-[#64748B] dark:text-[#8493A8] font-mono tabular-nums mr-1">
                              / {formatDisplayNumber(pred.requiredTerm2MaxTotal, settings.numeralStyle)}
                            </span>
                            <span className="block text-[10px] text-[#64748B] dark:text-[#8493A8]">
                              عبر {formatDisplayNumber(pred.pendingSubjectsCount, settings.numeralStyle)} مواد متبقية
                            </span>
                          </div>
                        ) : (
                          <span className="text-[#64748B] dark:text-[#8493A8] font-mono">—</span>
                        )}
                      </td>

                      {/* متوسط الدرجة المطلوب تحقيقه في الفصل الثاني */}
                      <td className="py-3 px-3 text-center">
                        {pred.status === 'already_achieved' ? (
                          <span className="font-mono tabular-nums text-xs font-bold text-[#059669] dark:text-[#34D399]">
                            —
                          </span>
                        ) : pred.requiredTerm2Average !== null ? (
                          <span
                            className={`font-mono tabular-nums font-black text-sm ${
                              pred.status === 'needs_high_scores'
                                ? 'text-[#B45309] dark:text-[#FBBF24]'
                                : 'text-[#059669] dark:text-[#34D399]'
                            }`}
                          >
                            {formatNumeralString(pred.requiredTerm2Average.toFixed(1), settings.numeralStyle)}
                          </span>
                        ) : (
                          <span className="text-[#64748B] dark:text-[#8493A8] font-mono">—</span>
                        )}
                      </td>

                      {/* حالة التوقع */}
                      <td className="py-3 px-3 text-center">
                        <div className="inline-flex flex-col items-center gap-1">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${badgeProps.className}`}
                          >
                            <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>{pred.statusLabel}</span>
                          </span>
                          <span
                            className="text-[10px] text-[#64748B] dark:text-[#8493A8] max-w-[220px] truncate"
                            title={formatNumeralString(pred.reason, settings.numeralStyle)}
                          >
                            {formatNumeralString(pred.reason, settings.numeralStyle)}
                          </span>
                        </div>
                      </td>

                      {/* إجراء */}
                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openStudentSimulator(pred);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EDF3FF] hover:bg-[#DFE9FF] dark:bg-[#203657] dark:hover:bg-[#29466F] text-[#3156C9] dark:text-[#A9C3FF] border border-[#C9D8FF] dark:border-[#365681] text-xs font-bold transition-colors cursor-pointer"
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
          backdropClassName="fixed inset-0 z-[100] flex items-center justify-center bg-[#111C2A]/75 backdrop-blur-xs p-3 sm:p-6"
          panelClassName="w-full max-w-5xl max-h-[92dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#172235] border border-[#DCE5F2] dark:border-[#2B3B52] shadow-2xl app-card-surface"
          onBackdropClick={closeStudentSimulator}
          ariaLabelledBy="prediction-simulator-title"
        >
            {/* Modal Header */}
            <div className="px-4 sm:px-5 py-3.5 bg-[#F5F8FD] dark:bg-[#1B2A40] border-b border-[#DCE5F2] dark:border-[#2B3B52] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#3156C9] text-white flex items-center justify-center font-black text-base shadow-sm shrink-0">
                  {formatDisplayNumber(selectedPrediction.student.seatNumber, settings.numeralStyle)}
                </div>
                <div>
                  <h2
                    id="prediction-simulator-title"
                    className="font-black text-base sm:text-lg text-[#1E293B] dark:text-[#E2E8F0] flex items-center gap-2 flex-wrap"
                  >
                    <span>{selectedPrediction.student.name}</span>
                    <StudentStatusBadge status={selectedPrediction.student.status} />
                  </h2>
                  <p className="text-xs text-[#64748B] dark:text-[#8493A8] mt-0.5">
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
                    className="px-3 py-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>تعبئة القيم المقترحة للتنبؤ</span>
                  </MotionButton>
                )}

                <MotionButton
                  type="button"
                  onClick={resetSimulatorToActual}
                  className="px-3 py-2 rounded-xl bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#26364B] dark:hover:bg-[#2D3B4D] text-[#1E293B] dark:text-[#E2E8F0] border border-[#DCE3ED] dark:border-[#34465F] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>إعادة ضبط</span>
                </MotionButton>

                <MotionButton
                  type="button"
                  onClick={closeStudentSimulator}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#3B4D66] text-[#475569] dark:text-[#C5D1E2] text-xs font-bold hover:bg-[#F1F5F9] dark:hover:bg-[#31435C] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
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
                <div className="bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-xl p-3 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] text-[#64748B] dark:text-[#8493A8]">
                      {exemptionSettings.enableGeneralJabr
                        ? 'المعدل العام المتوقع (مع جبر الكسر)'
                        : 'المعدل العام المتوقع (المعدل الدقيق)'}
                    </p>
                    <p
                      className={`text-lg font-black font-mono tabular-nums ${
                        liveSimulationSummary.simulatedAverage === null
                          ? 'text-[#64748B] dark:text-[#8493A8]'
                          : liveSimulationSummary.meetsAverage
                          ? 'text-[#059669] dark:text-[#34D399]'
                          : 'text-[#C83D4B] dark:text-[#FDA4AF]'
                      }`}
                    >
                      {liveSimulationSummary.simulatedAverage !== null
                        ? exemptionSettings.enableGeneralJabr
                          ? `${formatDisplayNumber(liveSimulationSummary.simulatedAverage, settings.numeralStyle)}%`
                          : `${formatNumeralString(liveSimulationSummary.simulatedAverage.toFixed(2), settings.numeralStyle)}%`
                        : '—'}
                    </p>
                    <p className="text-[10px] text-[#64748B] dark:text-[#8493A8] font-mono tabular-nums">
                      {exemptionSettings.enableGeneralJabr &&
                      liveSimulationSummary.rawSimulatedAverage !== null &&
                      liveSimulationSummary.rawSimulatedAverage !==
                        liveSimulationSummary.simulatedAverage
                        ? `الأصلي: ${formatNumeralString(liveSimulationSummary.rawSimulatedAverage.toFixed(2), settings.numeralStyle)}% • المطلوب: ${formatDisplayNumber(selectedPrediction.requiredMinAverage, settings.numeralStyle)}%`
                        : `الشرط المطلوب: ${formatDisplayNumber(selectedPrediction.requiredMinAverage, settings.numeralStyle)}%`}
                    </p>
                  </div>
                  <SlidersHorizontal className="w-6 h-6 text-[#3156C9] dark:text-[#60A5FA] shrink-0" />
                </div>

                {/* Simulated Minimum Subject */}
                <div className="bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-xl p-3 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] text-[#64748B] dark:text-[#8493A8]">
                      أدنى درجة سعي سنوي في المحاكاة
                    </p>
                    <p
                      className={`text-lg font-black font-mono tabular-nums ${
                        liveSimulationSummary.minSubjectYearly === null
                          ? 'text-[#64748B] dark:text-[#8493A8]'
                          : liveSimulationSummary.meetsMinSubject
                          ? 'text-[#059669] dark:text-[#34D399]'
                          : 'text-[#C83D4B] dark:text-[#FDA4AF]'
                      }`}
                    >
                      {liveSimulationSummary.minSubjectYearly !== null
                        ? formatDisplayNumber(liveSimulationSummary.minSubjectYearly, settings.numeralStyle)
                        : '—'}
                    </p>
                    <p className="text-[10px] text-[#64748B] dark:text-[#8493A8]">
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
                  <Award className="w-6 h-6 text-[#B45309] dark:text-[#FBBF24] shrink-0" />
                </div>

                {/* Live Result Verdict */}
                <div
                  className={`rounded-xl p-3 border flex items-center justify-between ${
                    !selectedPrediction.isGeneralExemptionEnabled
                      ? 'bg-[#FFF8EB] dark:bg-[#332A1B] border-[#F0D7A5] dark:border-[#6D542B]'
                      : liveSimulationSummary.isSimulatedEligible
                      ? 'bg-[#EDFBF4] dark:bg-[#15352B] border-[#B7E4D0] dark:border-[#2A624F]'
                      : liveSimulationSummary.isComplete
                      ? 'bg-[#FFF5F6] dark:bg-[#331B23] border-[#F3C5CA] dark:border-[#6A2D3B]'
                      : 'bg-[#FFF8EB] dark:bg-[#332A1B] border-[#F0D7A5] dark:border-[#6D542B]'
                  }`}
                >
                  <div>
                    <p className="text-[11px] font-semibold text-[#475569] dark:text-[#A8B5C7]">
                      نتيجة المحاكاة الافتراضية
                    </p>
                    {!selectedPrediction.isGeneralExemptionEnabled ? (
                      <div className="mt-0.5">
                        <p className="text-xs font-black text-[#B45309] dark:text-[#FBBF24]">
                          نظام الإعفاء العام معطّل في الإعدادات
                        </p>
                        {liveSimulationSummary.isComplete && (
                          <p className="text-[10px] text-[#B45309]/90 dark:text-[#FBBF24]/90 mt-0.5">
                            {liveSimulationSummary.meetsAverage &&
                            liveSimulationSummary.meetsMinSubject
                              ? 'تستوفي الدرجات الحدود الرقمية لو كان النظام مفعّلاً'
                              : 'الدرجات لا تستوفي الحدود الرقمية أيضاً'}
                          </p>
                        )}
                      </div>
                    ) : liveSimulationSummary.isSimulatedEligible ? (
                      <p className="text-sm font-black text-[#059669] dark:text-[#34D399] mt-0.5">
                        يستحق الإعفاء العام وفق المحاكاة
                      </p>
                    ) : liveSimulationSummary.hasInvalidInput ? (
                      <p className="text-xs font-bold text-[#C83D4B] dark:text-[#FDA4AF] mt-0.5">
                        توجد درجة افتراضية خارج النطاق المسموح
                      </p>
                    ) : liveSimulationSummary.isComplete ? (
                      <div className="mt-0.5">
                        <p className="text-sm font-black text-[#C83D4B] dark:text-[#FDA4AF]">
                          لا يحقق شرط الإعفاء العام
                        </p>
                        <p className="text-[10px] text-[#C83D4B]/90 dark:text-[#FDA4AF]/90">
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
                      <p className="text-xs font-bold text-[#B45309] dark:text-[#FBBF24] mt-0.5">
                        مكتمل {formatDisplayNumber(liveSimulationSummary.completeCount, settings.numeralStyle)} من{' '}
                        {formatDisplayNumber(liveSimulationSummary.totalCount, settings.numeralStyle)} مواد لحساب المعدل
                      </p>
                    )}
                  </div>
                  {!selectedPrediction.isGeneralExemptionEnabled ? (
                    <AlertTriangle className="w-6 h-6 text-[#B45309] dark:text-[#FBBF24] shrink-0" />
                  ) : liveSimulationSummary.isSimulatedEligible ? (
                    <CheckCircle2 className="w-6 h-6 text-[#059669] dark:text-[#34D399] shrink-0" />
                  ) : liveSimulationSummary.isComplete ? (
                    <XCircle className="w-6 h-6 text-[#C83D4B] dark:text-[#FDA4AF] shrink-0" />
                  ) : (
                    <HelpCircle className="w-6 h-6 text-[#B45309] dark:text-[#FBBF24] shrink-0" />
                  )}
                </div>
              </div>

              {/* Per-Subject Simulation Table */}
              <div className="overflow-x-auto rounded-xl border border-[#DCE3ED] dark:border-[#2D3B4D]">
                <table className="w-full text-right text-xs sm:text-sm border-collapse min-w-[740px]">
                  <thead>
                    <tr className="bg-[#EDF1F7] dark:bg-[#26364B] border-b border-[#DCE3ED] dark:border-[#2D3B4D] text-[#1E293B] dark:text-[#E2E8F0] font-bold text-xs">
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
                  <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#2D3B4D]">
                    {liveSimulationSummary.rows.map(
                      ({ detail, rawInput, validationError, simYearly }, idx) => {
                        const isSubjectFloorOk =
                          simYearly !== null &&
                          simYearly >= selectedPrediction.requiredMinSubjectScore;

                        return (
                          <tr
                            key={detail.subject.id}
                            className="bg-white dark:bg-[#1C2939] hover:bg-[#F8FAFC] dark:hover:bg-[#223247]/70"
                          >
                            <td className="py-2.5 px-2.5 text-center font-mono tabular-nums text-xs text-[#64748B] dark:text-[#8493A8]">
                              {formatDisplayNumber(idx + 1, settings.numeralStyle)}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-[#1E293B] dark:text-[#E2E8F0]">
                              <span>{detail.subject.name}</span>
                              <span className="block text-[10px] font-normal text-[#64748B] dark:text-[#8493A8] font-mono tabular-nums">
                                النهاية العظمى: {formatDisplayNumber(detail.maxScore, settings.numeralStyle)}
                              </span>
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-mono tabular-nums font-bold">
                              {detail.term1Score !== null ? (
                                <span className="text-[#1E293B] dark:text-[#E2E8F0]">
                                  {formatDisplayNumber(detail.term1Score, settings.numeralStyle)}
                                </span>
                              ) : (
                                <span className="text-[11px] font-sans font-semibold text-[#C83D4B] dark:text-[#FDA4AF]">
                                  غير مدخلة
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-mono tabular-nums font-bold">
                              {detail.midtermScore !== null ? (
                                <span className="text-[#1E293B] dark:text-[#E2E8F0]">
                                  {formatDisplayNumber(detail.midtermScore, settings.numeralStyle)}
                                </span>
                              ) : (
                                <span className="text-[11px] font-sans font-semibold text-[#C83D4B] dark:text-[#FDA4AF]">
                                  غير مدخلة
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-mono tabular-nums">
                              {detail.actualTerm2Score !== null ? (
                                <span className="font-bold text-[#3156C9] dark:text-[#60A5FA]">
                                  {formatDisplayNumber(detail.actualTerm2Score, settings.numeralStyle)}
                                </span>
                              ) : (
                                <span className="text-[#64748B] dark:text-[#8493A8]">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-mono tabular-nums">
                              {!detail.hasTerm1AndMidterm ? (
                                <span className="text-[11px] font-sans text-[#64748B] dark:text-[#8493A8]">
                                  نقص بيانات
                                </span>
                              ) : !detail.canMeetSubjectFloor ? (
                                <span
                                  className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-sans font-bold bg-[#E35D6A]/12 text-[#C83D4B] dark:text-[#FDA4AF]"
                                  title={`أقصى سعي سنوي ممكن هو ${formatDisplayNumber(detail.maxPossibleYearly, settings.numeralStyle)} وهو أقل من ${formatDisplayNumber(selectedPrediction.requiredMinSubjectScore, settings.numeralStyle)}`}
                                >
                                  أقصى سعي {formatDisplayNumber(detail.maxPossibleYearly, settings.numeralStyle)}
                                </span>
                              ) : detail.recommendedTerm2Score !== null ? (
                                <span className="font-black text-[#059669] dark:text-[#34D399]">
                                  {formatDisplayNumber(detail.recommendedTerm2Score, settings.numeralStyle)}
                                </span>
                              ) : (
                                <span className="text-[#64748B] dark:text-[#8493A8]">—</span>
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
                                      ? 'bg-[#F1F5F9] dark:bg-[#162231] border-[#DCE3ED] dark:border-[#2D3B4D] text-[#94A3B8] cursor-not-allowed'
                                      : validationError
                                      ? 'bg-[#FFF1F2] dark:bg-[#2C1821] border-[#E35D6A] text-[#C83D4B] dark:text-[#FDA4AF]'
                                      : 'bg-white dark:bg-[#162231] border-[#5B8DEF] dark:border-[#60A5FA]/80 text-[#0F172A] dark:text-[#F1F5FC] focus:border-[#3156C9] focus:ring-2 focus:ring-[#3156C9]/20'
                                  }`}
                                />
                                {validationError && (
                                  <span className="block text-[10px] text-[#C83D4B] dark:text-[#FDA4AF] mt-0.5">
                                    {validationError}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-mono tabular-nums">
                              {simYearly !== null ? (
                                <span
                                  className={`inline-flex items-center justify-center min-w-[44px] px-2 py-0.5 rounded-md text-sm font-black ${
                                    isSubjectFloorOk
                                      ? 'bg-[#10B981]/12 text-[#059669] dark:text-[#34D399]'
                                      : 'bg-[#E35D6A]/12 text-[#C83D4B] dark:text-[#FDA4AF]'
                                  }`}
                                >
                                  {formatDisplayNumber(simYearly, settings.numeralStyle)}
                                </span>
                              ) : (
                                <span className="text-[#64748B] dark:text-[#8493A8]">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      }
                    )}
                  </tbody>
                </table>
              </div>

              <div className="rounded-xl bg-[#F5F8FD] dark:bg-[#1B2A40] border border-[#DCE5F2] dark:border-[#2B3B52] px-3.5 py-2.5 text-[11px] text-[#475569] dark:text-[#A8B5C7] flex items-center gap-2">
                <Info className="w-4 h-4 text-[#3156C9] dark:text-[#60A5FA] shrink-0" />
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
