import React, { useEffect, useMemo, useState } from 'react';
import {
  AcademicYear,
  ActiveTab,
  ActivityActionType,
  AppSettings,
  DecisionGrantRecord,
  GradeRecord,
  GradeStage,
  MinisterialAssistanceGrant,
  MinisterialEligibilitySettings,
  SchoolClass,
  Section,
  Student,
  Subject,
  SystemActivityLog,
} from '../../types';
import { buildGradeKey, db } from '../../services/storage';
import {
  filterClassesByAcademicYear,
  filterSectionsByClassIds,
  filterStudentsByAcademicYear,
} from '../../utils/academicYearUtils';
import {
  computeDashboardMinisterialSummary,
  computeDashboardPerformanceSummary,
  getLatestImportantActivityLogs,
} from '../../services/dashboardAnalytics';
import {
  formatPassRatePercent,
  formatPointsValue,
} from '../../services/passRateAnalytics';
import { ACTIVITY_ACTION_LABELS } from '../../services/activityLogger';
import { formatExactArabicDateTime } from '../ActivityLogs/ActivityLogDetailModal';
import { TermComparisonChart } from '../Analytics/TermComparisonChart';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  Edit3,
  GitCompare,
  GraduationCap,
  History,
  Layers,
  LayoutGrid,
  PlusCircle,
  ShieldCheck,
  Trash2,
  TrendingDown,
  TrendingUp,
  Trophy,
  User,
  Users,
} from 'lucide-react';

interface DashboardViewProps {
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
  activityLogsRevision?: number;
  onNavigate: (tab: ActiveTab) => void;
}

const STAGE_LABELS: Record<GradeStage, string> = {
  term1: 'الفصل الأول',
  midterm: 'نصف السنة',
  term2: 'الفصل الثاني',
  final: 'الامتحان النهائي',
  second_round: 'الدور الثاني (الإكمال)',
};

type ClassCardTheme = {
  cardSurface: string;
  buttonHover: string;
  expandedSurface: string;
  stageBadge: string;
};

const CLASS_CARD_THEMES: ClassCardTheme[] = [
  // 0: أزرق فاتح (الرابع العلمي)
  {
    cardSurface: 'border-[#C9DDFB] bg-[#E8F1FE] dark:border-[#273C59] dark:bg-[#162336]',
    buttonHover: 'hover:bg-[#DCEAFE]/60 dark:hover:bg-[#1B2C44]/70',
    expandedSurface: 'border-[#C9DDFB]/80 bg-white/60 dark:border-[#273C59] dark:bg-[#121D2D]/60',
    stageBadge: 'bg-[#3156C9]/12 text-[#2648B3] dark:bg-[#60A5FA]/15 dark:text-[#7EB7FF]',
  },
  // 1: أخضر فاتح (الخامس العلمي)
  {
    cardSurface: 'border-[#C3E7D6] bg-[#E6F6EE] dark:border-[#214239] dark:bg-[#12251F]',
    buttonHover: 'hover:bg-[#D7F0E4]/65 dark:hover:bg-[#172E27]/75',
    expandedSurface: 'border-[#C3E7D6]/80 bg-white/60 dark:border-[#214239] dark:bg-[#0F1F1A]/60',
    stageBadge: 'bg-[#12805C]/12 text-[#0D6A4B] dark:bg-[#34D399]/15 dark:text-[#6EE7B7]',
  },
  // 2: بنفسجي فاتح (السادس العلمي)
  {
    cardSurface: 'border-[#DAD0FA] bg-[#F0EBFF] dark:border-[#362E52] dark:bg-[#1F1A31]',
    buttonHover: 'hover:bg-[#E6DEFE]/65 dark:hover:bg-[#26203C]/75',
    expandedSurface: 'border-[#DAD0FA]/80 bg-white/60 dark:border-[#362E52] dark:bg-[#191529]/60',
    stageBadge: 'bg-[#6D3FD6]/12 text-[#572BB5] dark:bg-[#A78BFA]/15 dark:text-[#C4B5FD]',
  },
  // 3: عاجي دافئ
  {
    cardSurface: 'border-[#E8DCB8] bg-[#FAF4E4] dark:border-[#403824] dark:bg-[#231E14]',
    buttonHover: 'hover:bg-[#F3EBD3]/65 dark:hover:bg-[#2C2518]/75',
    expandedSurface: 'border-[#E8DCB8]/80 bg-white/60 dark:border-[#403824] dark:bg-[#1C1810]/60',
    stageBadge: 'bg-[#A87515]/12 text-[#875B0B] dark:bg-[#FBBF24]/15 dark:text-[#FCD34D]',
  },
  // 4: خوخي فاتح
  {
    cardSurface: 'border-[#F1D2BC] bg-[#FDEFE5] dark:border-[#463125] dark:bg-[#281C16]',
    buttonHover: 'hover:bg-[#F9E3D3]/65 dark:hover:bg-[#32231B]/75',
    expandedSurface: 'border-[#F1D2BC]/80 bg-white/60 dark:border-[#463125] dark:bg-[#211712]/60',
    stageBadge: 'bg-[#C45F24]/12 text-[#9B4716] dark:bg-[#FB923C]/15 dark:text-[#FDBA74]',
  },
  // 5: وردي فاتح
  {
    cardSurface: 'border-[#F1CCD9] bg-[#FCECF1] dark:border-[#472B38] dark:bg-[#291A22]',
    buttonHover: 'hover:bg-[#F9DFEA]/65 dark:hover:bg-[#33202A]/75',
    expandedSurface: 'border-[#F1CCD9]/80 bg-white/60 dark:border-[#472B38] dark:bg-[#22151C]/60',
    stageBadge: 'bg-[#C2406A]/12 text-[#992A4F] dark:bg-[#F472B6]/15 dark:text-[#F9A8D4]',
  },
  // 6: سماوي فيروزي فاتح
  {
    cardSurface: 'border-[#C2E3EA] bg-[#E6F4F7] dark:border-[#223F47] dark:bg-[#132429]',
    buttonHover: 'hover:bg-[#D8EDF2]/65 dark:hover:bg-[#182D34]/75',
    expandedSurface: 'border-[#C2E3EA]/80 bg-white/60 dark:border-[#223F47] dark:bg-[#0F1D22]/60',
    stageBadge: 'bg-[#14798A]/12 text-[#0D5D6B] dark:bg-[#22D3EE]/15 dark:text-[#67E8F9]',
  },
  // 7: زيتوني ناعم فاتح
  {
    cardSurface: 'border-[#D3E3BD] bg-[#EFF6E6] dark:border-[#304026] dark:bg-[#1B2416]',
    buttonHover: 'hover:bg-[#E4EED6]/65 dark:hover:bg-[#222D1C]/75',
    expandedSurface: 'border-[#D3E3BD]/80 bg-white/60 dark:border-[#304026] dark:bg-[#161D12]/60',
    stageBadge: 'bg-[#587E29]/12 text-[#42621B] dark:bg-[#A3E635]/15 dark:text-[#BEF264]',
  },
];

const PINNED_CLASS_THEME_RULES: Array<{ patterns: string[]; themeIndex: number }> = [
  { patterns: ['الرابع العلمي', 'رابع علمي'], themeIndex: 0 },
  { patterns: ['الخامس العلمي', 'خامس علمي'], themeIndex: 1 },
  { patterns: ['السادس العلمي', 'سادس علمي'], themeIndex: 2 },
];

const LOG_ACTION_STYLES: Record<
  ActivityActionType,
  {
    badge: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  create: {
    badge: 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/12 dark:border-emerald-500/30 dark:text-emerald-300',
    Icon: PlusCircle,
  },
  update: {
    badge: 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-500/12 dark:border-amber-500/30 dark:text-amber-300',
    Icon: Edit3,
  },
  delete: {
    badge: 'bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-500/12 dark:border-rose-500/30 dark:text-rose-300',
    Icon: Trash2,
  },
};

export const DashboardView: React.FC<DashboardViewProps> = ({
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
  activityLogsRevision = 0,
  onNavigate,
}) => {
  const currentYear = academicYears.find((year) => year.isCurrent) || academicYears[0];
  const [selectedYearId, setSelectedYearId] = useState<string>(currentYear?.id || '');

  useEffect(() => {
    if ((!selectedYearId || !academicYears.some((y) => y.id === selectedYearId)) && currentYear?.id) {
      setSelectedYearId(currentYear.id);
    }
  }, [selectedYearId, academicYears, currentYear?.id]);

  const effectiveYearId = selectedYearId || currentYear?.id || '';

  const activeClasses = useMemo(
    () => filterClassesByAcademicYear(classes, effectiveYearId, currentYear?.id),
    [classes, effectiveYearId, currentYear?.id]
  );
  const activeClassIdSet = useMemo(() => new Set(activeClasses.map((item) => item.id)), [activeClasses]);
  const activeSections = useMemo(
    () => filterSectionsByClassIds(sections, activeClassIdSet),
    [sections, activeClassIdSet]
  );
  const activeStudents = useMemo(
    () => filterStudentsByAcademicYear(students, effectiveYearId),
    [students, effectiveYearId]
  );

  // Analytics Filters (Class & Section inside selected Academic Year)
  const sortedActiveClasses = useMemo(
    () => [...activeClasses].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [activeClasses]
  );

  const [selectedClassId, setSelectedClassId] = useState<string>(sortedActiveClasses[0]?.id || '');

  useEffect(() => {
    if (sortedActiveClasses.length > 0) {
      if (!sortedActiveClasses.some((c) => c.id === selectedClassId)) {
        setSelectedClassId(sortedActiveClasses[0].id);
      }
    } else if (selectedClassId !== '') {
      setSelectedClassId('');
    }
  }, [sortedActiveClasses, selectedClassId]);

  const classSectionsForFilter = useMemo(
    () => sections.filter((s) => s.classId === selectedClassId),
    [sections, selectedClassId]
  );

  const [selectedSectionId, setSelectedSectionId] = useState<string>('all');

  useEffect(() => {
    if (classSectionsForFilter.length === 1) {
      setSelectedSectionId(classSectionsForFilter[0].id);
    } else if (
      selectedSectionId !== 'all' &&
      !classSectionsForFilter.some((s) => s.id === selectedSectionId)
    ) {
      setSelectedSectionId('all');
    }
  }, [classSectionsForFilter, selectedSectionId]);

  // Grade completion tracking state (preserved behavior)
  const [selectedStage, setSelectedStage] = useState<GradeStage>('term1');
  const [expandedClassIds, setExpandedClassIds] = useState<Set<string>>(new Set());
  const [expandedSectionKeys, setExpandedSectionKeys] = useState<Set<string>>(new Set());

  const toggleClass = (classId: string) => {
    setExpandedClassIds((previous) => {
      const next = new Set(previous);
      if (next.has(classId)) next.delete(classId);
      else next.add(classId);
      return next;
    });
  };

  const toggleSection = (classId: string, sectionId: string) => {
    const key = `${classId}_${sectionId}`;
    setExpandedSectionKeys((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const expandAll = () => {
    setExpandedClassIds(new Set(activeClasses.map((item) => item.id)));
    const keys = new Set<string>();
    activeClasses.forEach((item) => {
      activeSections
        .filter((section) => section.classId === item.id)
        .forEach((section) => keys.add(`${item.id}_${section.id}`));
    });
    setExpandedSectionKeys(keys);
  };

  const collapseAll = () => {
    setExpandedClassIds(new Set());
    setExpandedSectionKeys(new Set());
  };

  // Grade completion hierarchy stats (preserved logic)
  const hierarchyStats = useMemo(() => {
    let totalSectionSubjectPairs = 0;
    let completedSectionSubjectPairs = 0;
    let totalGradeSlotsExpected = 0;
    let totalGradeSlotsEntered = 0;

    const classStats = sortedActiveClasses.map((schoolClass) => {
      const realSections = activeSections.filter((section) => section.classId === schoolClass.id);
      const classSections =
        realSections.length > 0
          ? realSections
          : [{ id: '', name: 'بدون شعبة', classId: schoolClass.id } as Section];
      const classSubjects = subjects
        .filter((subject) => subject.classId === schoolClass.id)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const classStudents = activeStudents.filter((student) => student.classId === schoolClass.id);

      let classExpectedSlots = 0;
      let classEnteredSlots = 0;
      let classCompletedSubjectsCount = 0;

      const sectionDetails = classSections.map((section) => {
        const sectionStudents = classStudents.filter((student) => student.sectionId === section.id);
        const studentsCount = sectionStudents.length;
        let sectionCompletedSubjects = 0;
        let sectionEnteredSlots = 0;
        const sectionExpectedSlots = studentsCount * classSubjects.length;

        const subjectDetails = classSubjects.map((subject) => {
          totalSectionSubjectPairs++;
          let enteredCount = 0;

          sectionStudents.forEach((student) => {
            const key = buildGradeKey(
              effectiveYearId,
              schoolClass.id,
              section.id,
              subject.id,
              student.id
            );
            const record = grades[key];
            if (record) {
              if (selectedStage === 'term1' && record.term1Score !== null) enteredCount++;
              else if (selectedStage === 'midterm' && record.midtermScore !== null) enteredCount++;
              else if (selectedStage === 'term2' && record.term2Score !== null) enteredCount++;
              else if (selectedStage === 'final' && record.finalExamScore !== null) enteredCount++;
            }
          });

          const isComplete = studentsCount > 0 && enteredCount === studentsCount;
          if (isComplete) {
            sectionCompletedSubjects++;
            completedSectionSubjectPairs++;
            classCompletedSubjectsCount++;
          }
          sectionEnteredSlots += enteredCount;
          const percent = studentsCount > 0 ? Math.round((enteredCount / studentsCount) * 100) : 0;
          const status =
            studentsCount === 0
              ? 'لا يوجد طلاب'
              : isComplete
                ? 'مكتمل'
                : enteredCount > 0
                  ? 'قيد الإنجاز'
                  : 'غير مكتمل';

          return { subject, studentsCount, enteredCount, isComplete, percent, status };
        });

        classExpectedSlots += sectionExpectedSlots;
        classEnteredSlots += sectionEnteredSlots;
        const sectionPercent =
          sectionExpectedSlots > 0
            ? Math.round((sectionEnteredSlots / sectionExpectedSlots) * 100)
            : 0;
        const sectionStatus =
          studentsCount === 0 || classSubjects.length === 0
            ? 'لا توجد بيانات'
            : sectionEnteredSlots === sectionExpectedSlots
              ? 'مكتمل'
              : sectionEnteredSlots > 0
                ? 'قيد الإنجاز'
                : 'غير مكتمل';

        return {
          section,
          studentsCount,
          totalSubjects: classSubjects.length,
          completedSubjectsCount: sectionCompletedSubjects,
          sectionExpectedSlots,
          sectionEnteredSlots,
          percent: sectionPercent,
          status: sectionStatus,
          subjects: subjectDetails,
        };
      });

      totalGradeSlotsExpected += classExpectedSlots;
      totalGradeSlotsEntered += classEnteredSlots;
      const classPercent =
        classExpectedSlots > 0
          ? Math.round((classEnteredSlots / classExpectedSlots) * 100)
          : 0;
      const classStatus =
        classExpectedSlots === 0
          ? 'لا توجد بيانات'
          : classEnteredSlots === classExpectedSlots
            ? 'مكتمل'
            : classEnteredSlots > 0
              ? 'قيد الإنجاز'
              : 'غير مكتمل';

      return {
        schoolClass,
        totalStudents: classStudents.length,
        totalSections: classSections.length,
        totalSubjects: classSubjects.length,
        completedSubjectsCount: classCompletedSubjectsCount,
        totalExpectedSlots: classExpectedSlots,
        enteredSlotsCount: classEnteredSlots,
        percent: classPercent,
        status: classStatus,
        sections: sectionDetails,
      };
    });

    return {
      classes: classStats,
      totalSectionSubjectPairs,
      completedCount: completedSectionSubjectPairs,
      pendingCount: Math.max(0, totalSectionSubjectPairs - completedSectionSubjectPairs),
      totalGradeSlotsExpected,
      totalGradeSlotsEntered,
      overallPercent:
        totalGradeSlotsExpected > 0
          ? Math.round((totalGradeSlotsEntered / totalGradeSlotsExpected) * 100)
          : 0,
    };
  }, [sortedActiveClasses, activeSections, subjects, activeStudents, grades, effectiveYearId, selectedStage]);

  const totalGradeSlotsMissing = Math.max(
    0,
    hierarchyStats.totalGradeSlotsExpected - hierarchyStats.totalGradeSlotsEntered
  );

  // Ministerial eligibility summary across final classes in selected academic year
  const ministerialSummary = useMemo(
    () =>
      computeDashboardMinisterialSummary({
        academicYearId: effectiveYearId,
        classes,
        subjects,
        students,
        grades,
        roundingRule: settings.roundingRule,
        ministerialEligibilitySettings,
        ministerialAssistanceGrants,
      }),
    [
      effectiveYearId,
      classes,
      subjects,
      students,
      grades,
      settings.roundingRule,
      ministerialEligibilitySettings,
      ministerialAssistanceGrants,
    ]
  );

  // Performance summary + term comparison chart data synchronized with Dashboard filters
  const decisionSettings = useMemo(
    () => db.getDecisionSettings(effectiveYearId),
    [effectiveYearId]
  );
  const exemptionSettings = useMemo(
    () => db.getExemptionSettings(effectiveYearId),
    [effectiveYearId]
  );

  const performanceSummary = useMemo(
    () =>
      computeDashboardPerformanceSummary({
        academicYearId: effectiveYearId,
        selectedClassId,
        selectedSectionId,
        classes,
        subjects,
        students,
        grades,
        roundingRule: settings.roundingRule,
        decisionSettings,
        decisionGrants,
        exemptionSettings,
        ministerialEligibilitySettings,
        ministerialAssistanceGrants,
      }),
    [
      effectiveYearId,
      selectedClassId,
      selectedSectionId,
      classes,
      subjects,
      students,
      grades,
      settings.roundingRule,
      decisionSettings,
      decisionGrants,
      exemptionSettings,
      ministerialEligibilitySettings,
      ministerialAssistanceGrants,
    ]
  );

  // Latest 3 important mutation logs from system activity logs
  const [recentLogs, setRecentLogs] = useState<SystemActivityLog[]>(() =>
    getLatestImportantActivityLogs(db.getActivityLogs(), 3)
  );

  useEffect(() => {
    let active = true;
    const loadLatestLogs = async () => {
      try {
        const res = await db.queryActivityLogs({ page: 1, pageSize: 20 });
        if (active) {
          setRecentLogs(getLatestImportantActivityLogs(res.items, 3));
        }
      } catch {
        if (active) {
          setRecentLogs(getLatestImportantActivityLogs(db.getActivityLogs(), 3));
        }
      }
    };
    loadLatestLogs();
    return () => {
      active = false;
    };
  }, [activityLogsRevision, grades, students, classes, sections, subjects]);

  const classThemesMap = useMemo(() => {
    const map = new Map<string, ClassCardTheme>();
    const usedIndices = new Set<number>();

    hierarchyStats.classes.forEach(({ schoolClass }) => {
      const normalizedName = schoolClass.name.trim().replace(/\s+/g, ' ');
      const matchedRule = PINNED_CLASS_THEME_RULES.find((rule) =>
        rule.patterns.some((pattern) => normalizedName.includes(pattern))
      );
      if (matchedRule && !usedIndices.has(matchedRule.themeIndex)) {
        map.set(schoolClass.id, CLASS_CARD_THEMES[matchedRule.themeIndex]);
        usedIndices.add(matchedRule.themeIndex);
      }
    });

    const fallbackOrder = [3, 4, 5, 6, 7, 0, 1, 2];
    let fallbackCursor = 0;

    hierarchyStats.classes.forEach(({ schoolClass }) => {
      if (map.has(schoolClass.id)) return;

      let chosenIndex: number | undefined;
      for (let attempt = 0; attempt < fallbackOrder.length; attempt++) {
        const candidate = fallbackOrder[(fallbackCursor + attempt) % fallbackOrder.length];
        if (!usedIndices.has(candidate)) {
          chosenIndex = candidate;
          fallbackCursor = (fallbackCursor + attempt + 1) % fallbackOrder.length;
          break;
        }
      }

      if (chosenIndex === undefined) {
        chosenIndex = fallbackOrder[fallbackCursor % fallbackOrder.length];
        fallbackCursor = (fallbackCursor + 1) % fallbackOrder.length;
      }

      usedIndices.add(chosenIndex);
      map.set(schoolClass.id, CLASS_CARD_THEMES[chosenIndex]);
    });

    return map;
  }, [hierarchyStats.classes]);

  const activeClassObj = sortedActiveClasses.find((c) => c.id === selectedClassId);
  const activeSectionObj = classSectionsForFilter.find((s) => s.id === selectedSectionId);
  const activeScopeLabel = activeClassObj
    ? `${activeClassObj.name}${
        classSectionsForFilter.length === 0
          ? ''
          : selectedSectionId === 'all'
            ? ' · جميع الشعب'
            : activeSectionObj
              ? ` · الشعبة ${activeSectionObj.name}`
              : ''
      }`
    : 'لم يُحدد صف';

  // Five standard KPI cards + 6th Ministerial Summary card (ordered: الصفوف، الشعب، الطلاب، المواد المكتملة، درجات ناقصة، الملخص الوزاري)
  const standardStatCards = [
    {
      label: 'الصفوف الدراسية',
      value: activeClasses.length,
      detail: 'صفوف مسجلة',
      icon: <Layers className="h-5 w-5" />,
      surfaceTone:
        'border-[#D5E6FC] bg-[#EDF5FF] hover:bg-[#E5F0FF] dark:border-[#263A57] dark:bg-[#172538] dark:hover:bg-[#1C2D44]',
      iconTone: 'text-[#3366DC] dark:text-[#7FB2FF]',
      labelTone: 'text-[#3E588C] dark:text-[#ADC6EC]',
      valueTone: 'text-[#193F91] dark:text-[#E2EEFF]',
      detailTone: 'text-[#6079A8] dark:text-[#849EC6]',
      action: 'classes' as ActiveTab,
    },
    {
      label: 'الشعب الدراسية',
      value: activeSections.length,
      detail: 'شعب مسجلة',
      icon: <GraduationCap className="h-5 w-5" />,
      surfaceTone:
        'border-[#E2D9FC] bg-[#F4F0FF] hover:bg-[#ECE5FF] dark:border-[#362E52] dark:bg-[#221D35] dark:hover:bg-[#292340]',
      iconTone: 'text-[#7344DC] dark:text-[#BCA5FF]',
      labelTone: 'text-[#624999] dark:text-[#C4B4EB]',
      valueTone: 'text-[#4D259E] dark:text-[#EDE6FF]',
      detailTone: 'text-[#7E68AD] dark:text-[#9C8AC7]',
      action: 'classes' as ActiveTab,
    },
    {
      label: 'إجمالي الطلاب',
      value: activeStudents.length,
      detail: 'طالب مسجل',
      icon: <Users className="h-5 w-5" />,
      surfaceTone:
        'border-[#CEEBE0] bg-[#ECF9F3] hover:bg-[#E3F5EC] dark:border-[#22453D] dark:bg-[#142A25] dark:hover:bg-[#18332D]',
      iconTone: 'text-[#158A63] dark:text-[#6EE0B4]',
      labelTone: 'text-[#286B55] dark:text-[#A3DEC6]',
      valueTone: 'text-[#0B6345] dark:text-[#DCFAEE]',
      detailTone: 'text-[#4E8975] dark:text-[#7BB8A0]',
      action: 'students' as ActiveTab,
    },
    {
      label: 'المواد المكتملة',
      value: hierarchyStats.completedCount,
      detail: 'مواد مكتملة حسب الشعب',
      icon: <BookOpen className="h-5 w-5" />,
      surfaceTone:
        'border-[#F4E1C6] bg-[#FFF6EB] hover:bg-[#FFEFDC] dark:border-[#463826] dark:bg-[#2B2318] dark:hover:bg-[#342A1D]',
      iconTone: 'text-[#C47B1B] dark:text-[#F2C179]',
      labelTone: 'text-[#8A5F28] dark:text-[#E4C28E]',
      valueTone: 'text-[#8F5209] dark:text-[#FDE8C8]',
      detailTone: 'text-[#A17B4A] dark:text-[#B9986A]',
      action: 'grade_entry' as ActiveTab,
    },
    {
      label: 'درجات ناقصة',
      value: totalGradeSlotsMissing,
      detail: 'خانات تحتاج استكمال',
      icon: <AlertCircle className="h-5 w-5" />,
      surfaceTone:
        'border-[#F5D6E0] bg-[#FDF0F4] hover:bg-[#FBE7EE] dark:border-[#4A2E3B] dark:bg-[#2D1C24] dark:hover:bg-[#36212B]',
      iconTone: 'text-[#CC4470] dark:text-[#F49EB9]',
      labelTone: 'text-[#8F415B] dark:text-[#EAB0C3]',
      valueTone:
        totalGradeSlotsMissing > 0
          ? 'text-[#9E214A] dark:text-[#FFE0EA]'
          : 'text-[#983458] dark:text-[#FBC4D6]',
      detailTone: 'text-[#A66279] dark:text-[#BE879A]',
      action: 'grade_entry' as ActiveTab,
    },
  ];

  const activeYearObj = academicYears.find((y) => y.id === effectiveYearId);

  return (
    <div className="flex min-w-0 flex-col gap-5 pb-10" dir="rtl">
      {/* Row 1: Unified Overview Container with 6 KPI Cards */}
      <section
        aria-label="نظرة عامة على المدرسة"
        className="min-w-0 rounded-2xl border border-[#DCE3ED] bg-white p-4 sm:p-5 shadow-xs dark:border-[#2D3B4D] dark:bg-[#1C2939]"
      >
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-[#DCE3ED] pb-3 dark:border-[#2D3B4D]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="rounded-xl bg-[#3156C9]/10 p-2 text-[#3156C9] dark:bg-[#26364B] dark:text-[#60A5FA] shrink-0">
              <LayoutGrid className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-[#1E293B] dark:text-[#E2E8F0]">
                نظرة عامة على المدرسة
              </h2>
              {activeYearObj && (
                <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#A8B5C7] truncate">
                  العام الدراسي {activeYearObj.name}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {standardStatCards.map((card) => (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.action)}
              className={`group flex h-full min-h-[120px] min-w-0 flex-col justify-between rounded-2xl border p-3.5 text-right shadow-[0_2px_8px_rgba(15,23,42,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(15,23,42,0.07)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2785F5]/50 dark:shadow-[0_2px_10px_rgba(0,0,0,0.16)] dark:hover:shadow-[0_4px_14px_rgba(0,0,0,0.24)] cursor-pointer ${card.surfaceTone}`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className={`text-xs font-bold ${card.labelTone}`}>{card.label}</span>
                <span className={`shrink-0 ${card.iconTone}`}>{card.icon}</span>
              </div>
              <div
                className={`text-2xl font-black font-mono tabular-nums tracking-tight sm:text-3xl ${card.valueTone}`}
                dir="auto"
              >
                {card.value.toLocaleString('en-US')}
              </div>
              <span className={`text-[11px] font-semibold ${card.detailTone}`}>{card.detail}</span>
            </button>
          ))}

          {/* 6th Card: Ministerial Summary */}
          <button
            type="button"
            onClick={() => onNavigate('ministerial_eligibility')}
            className="group flex h-full min-h-[120px] min-w-0 flex-col justify-between rounded-2xl border border-[#C2E3EA] bg-[#E8F6F9] hover:bg-[#DCF1F6] p-3.5 text-right shadow-[0_2px_8px_rgba(15,23,42,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(15,23,42,0.07)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2785F5]/50 dark:border-[#24434E] dark:bg-[#13262D] dark:hover:bg-[#172F38] dark:shadow-[0_2px_10px_rgba(0,0,0,0.16)] cursor-pointer"
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#116475] dark:text-[#8BE3F5]">
                الملخص الوزاري
              </span>
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#0E7490] dark:text-[#5EEAD4]" />
            </div>

            {ministerialSummary.finalClassesCount === 0 ? (
              <div className="my-auto py-1">
                <div className="text-sm font-black text-[#0F4F5C] dark:text-[#CFFAFE]">
                  لا توجد صفوف منتهية
                </div>
                <span className="text-[10px] font-semibold text-[#3C7987] dark:text-[#8AC5D2]">
                  اضغط لإدارة الأهلية الوزارية
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5 w-full pt-1">
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold text-[#059669] dark:text-[#34D399]">
                    مؤهلون
                  </span>
                  <span className="text-lg font-black font-mono tabular-nums text-[#065F46] dark:text-[#A7F3D0]">
                    {ministerialSummary.eligibleCount.toLocaleString('en-US')}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold text-[#C83D4B] dark:text-[#FDA4AF]">
                    غير مؤهلين
                  </span>
                  <span className="text-lg font-black font-mono tabular-nums text-[#9F1239] dark:text-[#FECDD3]">
                    {ministerialSummary.ineligibleCount.toLocaleString('en-US')}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold text-[#B45309] dark:text-[#FCD34D]">
                    استكمال
                  </span>
                  <span className="text-lg font-black font-mono tabular-nums text-[#92400E] dark:text-[#FDE68A]">
                    {ministerialSummary.needsCompletionCount.toLocaleString('en-US')}
                  </span>
                </div>
              </div>
            )}

            <span className="text-[11px] font-semibold text-[#3C7987] dark:text-[#8AC5D2]">
              {ministerialSummary.finalClassesCount > 0
                ? `${ministerialSummary.totalFinalStudents.toLocaleString('en-US')} طالب في الصفوف المنتهية`
                : 'تصنيف الصفوف المنتهية'}
            </span>
          </button>
        </div>
      </section>

      {/* Row 2: Two-column Analytics (Right: Academic Performance Summary · Left: Term Comparison Chart) */}
      <section
        aria-label="التحليلات ومقارنة نسب النجاح"
        className="grid grid-cols-1 gap-5 md:grid-cols-12 items-stretch"
      >
        {/* RIGHT CARD (First in RTL DOM): ملخص الأداء الدراسي */}
        <div className="min-w-0 md:col-span-5 xl:col-span-4 h-full flex flex-col rounded-2xl border border-[#DCE3ED] bg-white p-4 sm:p-5 shadow-xs dark:border-[#2D3B4D] dark:bg-[#1C2939]">
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-[#DCE3ED] pb-3 dark:border-[#2D3B4D]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="rounded-xl bg-[#3156C9]/10 p-2 text-[#3156C9] dark:bg-[#26364B] dark:text-[#60A5FA] shrink-0">
                <Award className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-black text-[#1E293B] dark:text-[#E2E8F0]">
                  ملخص الأداء الدراسي
                </h2>
                <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#A8B5C7] truncate" title={activeScopeLabel}>
                  {activeScopeLabel}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-1 flex-col justify-between gap-3">
            {/* 1. Highest subject (Green) */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200/90 bg-emerald-50/75 px-3.5 py-3 dark:border-emerald-500/30 dark:bg-emerald-950/30">
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  <TrendingUp className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-emerald-800/80 dark:text-emerald-300/90">
                    أعلى مادة في نسبة النجاح
                  </div>
                  <div className="text-xs sm:text-sm font-black text-emerald-950 dark:text-emerald-100 truncate">
                    {performanceSummary.highestSubject
                      ? performanceSummary.highestSubject.subjectName
                      : 'لا توجد بيانات مكتملة'}
                  </div>
                </div>
              </div>
              <div className="text-base sm:text-lg font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-300 shrink-0">
                {performanceSummary.highestSubject
                  ? formatPassRatePercent(performanceSummary.highestSubject.passRate)
                  : '—'}
              </div>
            </div>

            {/* 2. Lowest subject (Red / Rose) */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200/90 bg-rose-50/75 px-3.5 py-3 dark:border-rose-500/30 dark:bg-rose-950/30">
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-700 dark:text-rose-300">
                  <TrendingDown className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-rose-800/80 dark:text-rose-300/90">
                    أقل مادة في نسبة النجاح
                  </div>
                  <div className="text-xs sm:text-sm font-black text-rose-950 dark:text-rose-100 truncate">
                    {performanceSummary.lowestSubject
                      ? performanceSummary.lowestSubject.subjectName
                      : 'لا توجد بيانات مكتملة'}
                  </div>
                </div>
              </div>
              <div className="text-base sm:text-lg font-black font-mono tabular-nums text-rose-700 dark:text-rose-300 shrink-0">
                {performanceSummary.lowestSubject
                  ? formatPassRatePercent(performanceSummary.lowestSubject.passRate)
                  : '—'}
              </div>
            </div>

            {/* 3. Top performing class (Blue) */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-200/90 bg-blue-50/75 px-3.5 py-3 dark:border-blue-500/30 dark:bg-blue-950/30">
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-[#2563EB] dark:text-[#60A5FA]">
                  <Trophy className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-blue-800/80 dark:text-blue-300/90">
                    الصف الأعلى أداءً
                  </div>
                  <div className="text-xs sm:text-sm font-black text-blue-950 dark:text-blue-100 truncate">
                    {performanceSummary.topClass
                      ? performanceSummary.topClass.className
                      : 'لا توجد بيانات مكتملة'}
                  </div>
                </div>
              </div>
              <div className="text-base sm:text-lg font-black font-mono tabular-nums text-[#2563EB] dark:text-[#93C5FD] shrink-0">
                {performanceSummary.topClass
                  ? formatPassRatePercent(performanceSummary.topClass.passRate)
                  : '—'}
              </div>
            </div>

            {/* 4. Greatest improvement between terms (Purple) */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-purple-200/90 bg-purple-50/75 px-3.5 py-3 dark:border-purple-500/30 dark:bg-purple-950/30">
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-purple-500/15 text-purple-700 dark:text-purple-300">
                  <ArrowUpRight className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-purple-800/80 dark:text-purple-300/90">
                    أكبر تحسن بين الفصول
                  </div>
                  <div className="text-xs sm:text-sm font-black text-purple-950 dark:text-purple-100 truncate">
                    {performanceSummary.topImprovedSubject
                      ? performanceSummary.topImprovedSubject.name
                      : performanceSummary.topDeclinedSubject
                        ? 'لا يوجد تحسن مسجل'
                        : 'لا توجد بيانات كافية'}
                  </div>
                </div>
              </div>
              <div className="text-xs sm:text-sm font-black font-mono tabular-nums shrink-0 text-left">
                {performanceSummary.topImprovedSubject ? (
                  <span className="text-emerald-700 dark:text-emerald-300">
                    +{formatPointsValue(performanceSummary.topImprovedSubject.points)} نقطة
                  </span>
                ) : performanceSummary.topDeclinedSubject ? (
                  <span className="text-rose-700 dark:text-rose-300">
                    -{formatPointsValue(performanceSummary.topDeclinedSubject.points)} نقطة
                  </span>
                ) : (
                  <span className="text-purple-700 dark:text-purple-300">—</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* LEFT CARD (Second in RTL DOM): مقارنة نسب النجاح بين الفصول الدراسية */}
        <div className="min-w-0 md:col-span-7 xl:col-span-8 h-full flex flex-col rounded-2xl border border-[#DCE3ED] bg-white p-4 sm:p-5 shadow-xs dark:border-[#2D3B4D] dark:bg-[#1C2939]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-[#DCE3ED] pb-3 dark:border-[#2D3B4D]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="rounded-xl bg-[#3156C9]/10 p-2 text-[#3156C9] dark:bg-[#26364B] dark:text-[#60A5FA] shrink-0">
                <GitCompare className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-black text-[#1E293B] dark:text-[#E2E8F0]">
                  مقارنة نسب النجاح بين الفصول الدراسية
                </h2>
                <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#A8B5C7]">
                  مقارنة الفصل الأول ونصف السنة والفصل الثاني (النجاح من 50 فأكثر)
                </p>
              </div>
            </div>

            {/* Filters: Academic Year · Class · Section */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="dash-year-filter">السنة الدراسية</label>
              <select
                id="dash-year-filter"
                value={effectiveYearId}
                onChange={(e) => setSelectedYearId(e.target.value)}
                className="h-9 rounded-xl border border-[#DCE3ED] bg-[#F8FAFC] px-2.5 text-xs font-bold text-[#1E293B] focus:border-[#3156C9] focus:outline-none dark:border-[#2D3B4D] dark:bg-[#16202D] dark:text-[#E2E8F0] cursor-pointer"
                title="السنة الدراسية"
              >
                {academicYears.map((yr) => (
                  <option key={yr.id} value={yr.id}>
                    {yr.name} {yr.isCurrent ? '(الحالي)' : ''}
                  </option>
                ))}
              </select>

              <label className="sr-only" htmlFor="dash-class-filter">الصف الدراسي</label>
              <select
                id="dash-class-filter"
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                disabled={sortedActiveClasses.length === 0}
                className="h-9 rounded-xl border border-[#DCE3ED] bg-[#F8FAFC] px-2.5 text-xs font-bold text-[#1E293B] focus:border-[#3156C9] focus:outline-none disabled:opacity-50 dark:border-[#2D3B4D] dark:bg-[#16202D] dark:text-[#E2E8F0] cursor-pointer"
                title="الصف الدراسي"
              >
                {sortedActiveClasses.length === 0 ? (
                  <option value="">لا توجد صفوف</option>
                ) : (
                  sortedActiveClasses.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))
                )}
              </select>

              <label className="sr-only" htmlFor="dash-section-filter">الشعبة</label>
              <select
                id="dash-section-filter"
                value={selectedSectionId}
                onChange={(e) => setSelectedSectionId(e.target.value)}
                disabled={classSectionsForFilter.length === 0}
                className="h-9 rounded-xl border border-[#DCE3ED] bg-[#F8FAFC] px-2.5 text-xs font-bold text-[#1E293B] focus:border-[#3156C9] focus:outline-none disabled:opacity-50 dark:border-[#2D3B4D] dark:bg-[#16202D] dark:text-[#E2E8F0] cursor-pointer"
                title="الشعبة"
              >
                {classSectionsForFilter.length === 0 ? (
                  <option value="all">بدون شعب</option>
                ) : (
                  <>
                    <option value="all">جميع الشعب</option>
                    {classSectionsForFilter.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        الشعبة {sec.name}
                      </option>
                    ))}
                  </>
                )}
              </select>

              <button
                type="button"
                onClick={() => onNavigate('term_comparison')}
                className="h-9 inline-flex items-center gap-1 rounded-xl border border-[#DCE3ED] bg-[#EDF1F7] px-2.5 text-[11px] font-bold text-[#3156C9] hover:border-[#3156C9] dark:border-[#2D3B4D] dark:bg-[#26364B] dark:text-[#60A5FA] whitespace-nowrap cursor-pointer transition-colors"
                title="فتح التحليل التفصيلي لمقارنة الفصول"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                <span>التفاصيل</span>
              </button>
            </div>
          </div>

          <div className="flex-1 flex flex-col justify-center">
            {performanceSummary.termComparison.rows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DCE3ED] py-12 px-4 text-center space-y-2 dark:border-[#2D3B4D]">
                <AlertTriangle className="h-7 w-7 text-amber-500 mx-auto" />
                <p className="text-xs font-bold text-[#1E293B] dark:text-[#E2E8F0]">
                  لا توجد مواد دراسية مسجلة للصف المحدد لعرض المقارنة.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('subjects')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#3156C9] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#2749B0] cursor-pointer"
                >
                  <span>إدارة المواد الدراسية</span>
                </button>
              </div>
            ) : (
              <TermComparisonChart
                rows={performanceSummary.termComparison.rows}
                selectedPeriods={performanceSummary.termComparison.selectedPeriods}
                compact
              />
            )}
          </div>
        </div>
      </section>

      {/* Row 3: Latest 3 Important System Changes */}
      <section className="min-w-0 rounded-2xl border border-[#DCE3ED] bg-white p-4 sm:p-5 shadow-xs dark:border-[#2D3B4D] dark:bg-[#1C2939]">
        <div className="mb-3 flex flex-col gap-2.5 border-b border-[#DCE3ED] pb-3 dark:border-[#2D3B4D] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <span className="rounded-xl bg-[#3156C9]/10 p-2 text-[#3156C9] dark:bg-[#26364B] dark:text-[#60A5FA]">
              <History className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-black text-[#1E293B] dark:text-[#E2E8F0]">
                آخر التغييرات المهمة
              </h2>
              <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#A8B5C7]">
                توثيق آخر 3 عمليات فعلية على بيانات البرنامج
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('activity_logs')}
            className="inline-flex items-center gap-1.5 self-start sm:self-center rounded-xl border border-[#DCE3ED] bg-[#EDF1F7] px-3 py-1.5 text-xs font-bold text-[#3156C9] hover:border-[#3156C9] dark:border-[#2D3B4D] dark:bg-[#26364B] dark:text-[#60A5FA] whitespace-nowrap cursor-pointer transition-colors"
          >
            <span>عرض سجل النظام</span>
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
        </div>

        {recentLogs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DCE3ED] py-8 text-center text-xs text-[#64748B] dark:border-[#2D3B4D] dark:text-[#A8B5C7]">
            لا توجد عمليات إضافة أو تعديل أو حذف مسجلة حتى الآن.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-[#DCE3ED] bg-[#F8FAFC] text-[11px] font-bold text-[#475569] dark:border-[#2D3B4D] dark:bg-[#16202D] dark:text-[#94A3B8]">
                  <th className="py-2.5 px-3 whitespace-nowrap w-44">التاريخ والوقت</th>
                  <th className="py-2.5 px-3 whitespace-nowrap w-32">نوع العملية</th>
                  <th className="py-2.5 px-3 whitespace-nowrap w-36">المستخدم</th>
                  <th className="py-2.5 px-3">تفاصيل مختصرة عن العملية</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#2D3B4D]">
                {recentLogs.map((log) => {
                  const visual = LOG_ACTION_STYLES[log.actionType] || LOG_ACTION_STYLES.update;
                  const ActionIcon = visual.Icon;
                  const dt = formatExactArabicDateTime(log.timestamp);
                  const detailText = log.description || log.entityName;

                  return (
                    <tr
                      key={log.id}
                      onClick={() => onNavigate('activity_logs')}
                      className="hover:bg-[#F8FAFF] dark:hover:bg-[#223144]/70 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap text-[11px] text-[#475569] dark:text-[#CBD5E1]">
                        <div className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                          <Calendar className="h-3.5 w-3.5 text-[#64748B] dark:text-[#94A3B8] shrink-0" />
                          <span className="font-bold">{dt.compactDateText}</span>
                          {dt.timeText && (
                            <span className="text-[#64748B] dark:text-[#94A3B8]">
                              · {dt.timeText}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${visual.badge}`}
                        >
                          <ActionIcon className="h-3 w-3 shrink-0" />
                          <span>{ACTIVITY_ACTION_LABELS[log.actionType]}</span>
                        </span>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap text-xs font-bold text-[#1E293B] dark:text-[#E2E8F0]">
                        <div className="inline-flex items-center gap-1.5">
                          <User className="h-3.5 w-3.5 text-[#3156C9] dark:text-[#60A5FA] shrink-0" />
                          <span className="truncate max-w-[120px]" title={log.actorUsername}>
                            {log.actorUsername}
                          </span>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-xs text-[#334155] dark:text-[#CBD5E1] max-w-[460px]">
                        <div className="truncate font-semibold" title={detailText}>
                          {detailText}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Row 4: Preserved Class Grade-Entry Completion Tracking */}
      <section className="min-w-0 rounded-2xl border border-[#DCE3ED] bg-white p-4 shadow-sm dark:border-[#2D3B4D] dark:bg-[#1C2939] dark:shadow-[0_8px_24px_rgba(0,0,0,0.16)] app-card-surface">
        <div className="mb-4 flex flex-col gap-3 border-b border-[#DCE3ED] pb-3 dark:border-[#2D3B4D] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <span className="rounded-xl bg-[#3156C9]/10 p-2 text-[#3156C9] dark:bg-[#26364B] dark:text-[#60A5FA]">
              <Layers className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-black text-[#1E293B] dark:text-[#E2E8F0]">
                متابعة اكتمال رصد الدرجات حسب الصفوف
              </h2>
              <p className="mt-0.5 text-[10px] text-[#64748B] dark:text-[#A8B5C7]">
                اختر الفصل الدراسي لمتابعة الإنجاز
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={expandAll}
              className="rounded-lg border border-[#DCE3ED] bg-[#EDF1F7] px-2.5 py-1.5 text-[10px] font-bold text-[#1E293B] hover:border-[#2785F5] dark:border-[#2D3B4D] dark:bg-[#26364B] dark:text-[#E2E8F0] cursor-pointer"
            >
              توسيع الكل
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="rounded-lg border border-[#DCE3ED] bg-[#EDF1F7] px-2.5 py-1.5 text-[10px] font-bold text-[#1E293B] hover:border-[#2785F5] dark:border-[#2D3B4D] dark:bg-[#26364B] dark:text-[#E2E8F0] cursor-pointer"
            >
              طي الكل
            </button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          {(Object.keys(STAGE_LABELS) as GradeStage[]).map((stage) => (
            <button
              key={stage}
              type="button"
              onClick={() => setSelectedStage(stage)}
              className={`rounded-lg px-3 py-1.5 text-[10px] font-bold transition-colors cursor-pointer ${
                selectedStage === stage
                  ? 'bg-[#3156C9] text-white shadow-sm'
                  : 'bg-[#EDF1F7] text-[#64748B] hover:text-[#1E293B] border border-[#DCE3ED] dark:bg-[#26364B] dark:text-[#A8B5C7] dark:hover:text-[#E2E8F0] dark:border-[#2D3B4D]'
              }`}
            >
              {STAGE_LABELS[stage]}
            </button>
          ))}
        </div>

        {hierarchyStats.classes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DCE3ED] py-12 text-center text-xs text-[#64748B] dark:border-[#2D3B4D] dark:text-[#A8B5C7]">
            لا توجد صفوف دراسية مسجلة في العام الدراسي المحدد.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {hierarchyStats.classes.map((classItem) => {
              const isExpanded = expandedClassIds.has(classItem.schoolClass.id);
              const classTheme = classThemesMap.get(classItem.schoolClass.id) ?? CLASS_CARD_THEMES[0];
              const statusTone =
                classItem.status === 'مكتمل'
                  ? 'bg-[#10B981]/12 text-[#059669] dark:text-[#10B981]'
                  : classItem.status === 'قيد الإنجاز'
                    ? 'bg-[#D69B42]/12 text-[#B47A20] dark:text-[#D69B42]'
                    : classItem.status === 'غير مكتمل'
                      ? 'bg-[#E35D6A]/12 text-[#C83D4B] dark:text-[#E35D6A]'
                      : 'bg-[#EDF1F7] text-[#64748B] dark:bg-[#26364B] dark:text-[#A8B5C7]';

              return (
                <div
                  key={classItem.schoolClass.id}
                  className={`relative overflow-hidden rounded-2xl border shadow-sm transition-all app-card-surface ${classTheme.cardSurface} ${
                    isExpanded ? 'md:col-span-2 xl:col-span-3' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleClass(classItem.schoolClass.id)}
                    aria-expanded={isExpanded}
                    className={`relative z-10 flex w-full flex-col gap-3 p-4 text-right transition-colors cursor-pointer ${classTheme.buttonHover}`}
                  >
                    <div className="flex w-full items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#3156C9] text-white shadow-xs">
                          <GraduationCap className="h-5 w-5" />
                        </span>
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-black text-[#1E293B] dark:text-[#E2E8F0]">
                              {classItem.schoolClass.name}
                            </span>
                            <span className={`rounded-md px-2 py-0.5 text-[9px] font-bold ${classTheme.stageBadge}`}>
                              {classItem.schoolClass.stage}
                            </span>
                          </span>
                          <span className="mt-1 block text-[10px] text-[#526582] dark:text-[#A3B4CA]">
                            اضغط لعرض الشعب والمواد
                          </span>
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className={`rounded-lg px-2.5 py-1 text-[9px] font-bold ${statusTone}`}>
                          {classItem.status}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-[#3156C9] dark:text-[#60A5FA]" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-[#64748B] dark:text-[#8493A8]" />
                        )}
                      </div>
                    </div>

                    <div className="grid w-full grid-cols-3 gap-2">
                      <span className="rounded-xl border border-[#D6E5FC] bg-[#EEF5FF] p-2.5 text-center shadow-[0_1px_3px_rgba(15,23,42,0.03)] dark:border-[#273E5C] dark:bg-[#19283D] dark:shadow-none">
                        <span className="flex flex-col items-center gap-1">
                          <Layers className="h-4 w-4 text-[#3162D6] dark:text-[#86B3FF]" />
                          <span className="font-mono text-lg font-black tabular-nums text-[#1A4196] dark:text-[#DCEAFF]">
                            {classItem.totalSections}
                          </span>
                          <span className="text-[10px] font-semibold text-[#476496] dark:text-[#9CB7E0]">
                            الشعب
                          </span>
                        </span>
                      </span>
                      <span className="rounded-xl border border-[#CFECE0] bg-[#EDF9F3] p-2.5 text-center shadow-[0_1px_3px_rgba(15,23,42,0.03)] dark:border-[#23473F] dark:bg-[#152B26] dark:shadow-none">
                        <span className="flex flex-col items-center gap-1">
                          <Users className="h-4 w-4 text-[#14855F] dark:text-[#6EE0B4]" />
                          <span className="font-mono text-lg font-black tabular-nums text-[#0A6245] dark:text-[#DCFAEE]">
                            {classItem.totalStudents}
                          </span>
                          <span className="text-[10px] font-semibold text-[#2E6E58] dark:text-[#94CEB6]">
                            الطلاب
                          </span>
                        </span>
                      </span>
                      <span className="rounded-xl border border-[#F4E1C5] bg-[#FFF6EA] p-2.5 text-center shadow-[0_1px_3px_rgba(15,23,42,0.03)] dark:border-[#473926] dark:bg-[#2C2419] dark:shadow-none">
                        <span className="flex flex-col items-center gap-1">
                          <BookOpen className="h-4 w-4 text-[#BE781B] dark:text-[#F2C27A]" />
                          <span className="font-mono text-lg font-black tabular-nums text-[#8F530A] dark:text-[#FDE8C8]">
                            {classItem.totalSubjects}
                          </span>
                          <span className="text-[10px] font-semibold text-[#8A612B] dark:text-[#D5B585]">
                            المواد
                          </span>
                        </span>
                      </span>
                    </div>

                    <div className="w-full">
                      <div className="mb-1 flex items-center justify-between text-[10px]">
                        <span
                          className={`font-black font-mono tabular-nums ${
                            classItem.percent === 100
                              ? 'text-[#059669] dark:text-[#10B981]'
                              : classItem.percent > 0
                                ? 'text-[#B47A20] dark:text-[#D69B42]'
                                : 'text-[#64748B] dark:text-[#8493A8]'
                          }`}
                        >
                          {classItem.percent}%
                        </span>
                        <span className="text-[#526582] dark:text-[#A3B4CA]">اكتمال الرصد</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-black/[0.08] dark:bg-[#111C2A]">
                        <div
                          className={`h-full rounded-full transition-all ${
                            classItem.percent === 100
                              ? 'bg-[#10B981]'
                              : classItem.percent > 0
                                ? 'bg-[#D69B42]'
                                : 'bg-[#8493A8]'
                          }`}
                          style={{ width: `${classItem.percent}%` }}
                        />
                      </div>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className={`relative z-10 border-t p-3 ${classTheme.expandedSurface}`}>
                      {classItem.sections.length === 0 ? (
                        <p className="py-4 text-center text-xs text-[#64748B] dark:text-[#A8B5C7]">
                          لا توجد شعب مسجلة لهذا الصف.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                          {classItem.sections.map((sectionItem) => {
                            const sectionKey = `${classItem.schoolClass.id}_${sectionItem.section.id}`;
                            const sectionExpanded = expandedSectionKeys.has(sectionKey);
                            const sectionTone =
                              sectionItem.status === 'مكتمل'
                                ? 'text-[#059669] dark:text-[#10B981]'
                                : sectionItem.status === 'قيد الإنجاز'
                                  ? 'text-[#B47A20] dark:text-[#D69B42]'
                                  : sectionItem.status === 'غير مكتمل'
                                    ? 'text-[#C83D4B] dark:text-[#E35D6A]'
                                    : 'text-[#64748B] dark:text-[#A8B5C7]';

                            return (
                              <div
                                key={sectionItem.section.id || 'no-section'}
                                className="relative min-w-0 overflow-hidden rounded-2xl border border-[#DCE3ED] bg-white shadow-sm dark:border-[#2D3B4D] dark:bg-[#1C2939] app-card-surface"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleSection(classItem.schoolClass.id, sectionItem.section.id)
                                  }
                                  aria-expanded={sectionExpanded}
                                  className="relative z-10 flex w-full items-center gap-2.5 p-3 text-right transition-colors hover:bg-[#EDF1F7]/80 dark:hover:bg-[#26364B]/80 cursor-pointer"
                                >
                                  <span
                                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-black ${
                                      sectionExpanded
                                        ? 'bg-[#3156C9] text-white'
                                        : 'bg-[#EDF1F7] text-[#1E293B] dark:bg-[#26364B] dark:text-[#E2E8F0]'
                                    }`}
                                  >
                                    {sectionItem.section.name}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block text-xs font-black text-[#1E293B] dark:text-[#E2E8F0]">
                                      الشعبة {sectionItem.section.name}
                                    </span>
                                    <span className="mt-1 block text-[10px] text-[#64748B] dark:text-[#A8B5C7]">
                                      {sectionItem.studentsCount} طالب ·{' '}
                                      {sectionItem.completedSubjectsCount} من{' '}
                                      {sectionItem.totalSubjects} مواد مكتملة
                                    </span>
                                  </span>
                                  <span className={`text-xs font-black font-mono tabular-nums ${sectionTone}`}>
                                    {sectionItem.percent}%
                                  </span>
                                  {sectionExpanded ? (
                                    <ChevronUp className="h-4 w-4 text-[#3156C9] dark:text-[#60A5FA]" />
                                  ) : (
                                    <ChevronDown className="h-4 w-4 text-[#64748B] dark:text-[#8493A8]" />
                                  )}
                                </button>

                                {sectionExpanded && (
                                  <div className="relative z-10 border-t border-[#DCE3ED] bg-white/60 p-3 dark:border-[#2D3B4D] dark:bg-[#172333]/50">
                                    {sectionItem.subjects.length === 0 ? (
                                      <p className="p-4 text-center text-[10px] text-[#64748B] dark:text-[#A8B5C7]">
                                        لا توجد مواد مضافة لهذا الصف.
                                      </p>
                                    ) : (
                                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                        {sectionItem.subjects.map((subjectItem) => (
                                          <button
                                            key={subjectItem.subject.id}
                                            type="button"
                                            onClick={() => onNavigate('grade_entry')}
                                            title="الانتقال إلى شاشة رصد الدرجات"
                                            className="group rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] p-3 text-right shadow-[0_1px_4px_rgba(15,23,42,0.03)] transition-all hover:-translate-y-0.5 hover:border-[#B6CCF0] hover:shadow-[0_3px_10px_rgba(15,23,42,0.06)] dark:border-[#2B3B4E] dark:bg-[#1D2B3D] dark:shadow-none dark:hover:border-[#4D76B8] cursor-pointer"
                                          >
                                            <span className="relative z-10 flex items-center justify-between gap-2">
                                              <span className="min-w-0 text-xs font-black text-[#1E293B] dark:text-[#E2E8F0]">
                                                {subjectItem.subject.name}
                                              </span>
                                              <span
                                                className={`shrink-0 rounded-lg px-2 py-1 text-[9px] font-bold ${
                                                  subjectItem.isComplete
                                                    ? 'bg-[#10B981]/12 text-[#059669] dark:text-[#10B981]'
                                                    : subjectItem.enteredCount > 0
                                                      ? 'bg-[#D69B42]/12 text-[#B47A20] dark:text-[#D69B42]'
                                                      : 'bg-[#E35D6A]/12 text-[#C83D4B] dark:text-[#E35D6A]'
                                                }`}
                                              >
                                                {subjectItem.isComplete
                                                  ? 'مكتمل'
                                                  : subjectItem.enteredCount > 0
                                                    ? 'قيد الرصد'
                                                    : 'غير مكتمل'}
                                              </span>
                                            </span>
                                            <span className="relative z-10 mt-3 flex items-center justify-between gap-3">
                                              <span className="text-[10px] font-semibold text-[#64748B] dark:text-[#A8B5C7]">
                                                الإنجاز
                                              </span>
                                              <span
                                                className="font-mono text-xs font-black tabular-nums text-[#1E293B] dark:text-[#E2E8F0]"
                                                dir="ltr"
                                              >
                                                {subjectItem.percent}%
                                              </span>
                                            </span>
                                            <span className="relative z-10 mt-1.5 block h-2 overflow-hidden rounded-full bg-[#DCE3ED] dark:bg-[#111C2A]">
                                              <span
                                                className={`block h-full rounded-full transition-all ${
                                                  subjectItem.isComplete
                                                    ? 'bg-[#10B981]'
                                                    : subjectItem.enteredCount > 0
                                                      ? 'bg-[#D69B42]'
                                                      : 'bg-[#E35D6A]'
                                                }`}
                                                style={{ width: `${subjectItem.percent}%` }}
                                              />
                                            </span>
                                            <span className="relative z-10 mt-2 flex items-center justify-between text-[9px] text-[#64748B] dark:text-[#A8B5C7]">
                                              <span>الرصد</span>
                                              <span>
                                                {subjectItem.enteredCount} / {subjectItem.studentsCount}{' '}
                                                طالب
                                              </span>
                                            </span>
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => onNavigate('grade_entry')}
                                      className="flex w-full items-center justify-center gap-1.5 border-t border-[#DCE3ED] px-3 py-2 text-[10px] font-bold text-[#3156C9] transition-colors hover:bg-[#3156C9]/8 dark:border-[#2D3B4D] dark:text-[#60A5FA] dark:hover:bg-[#2785F5]/12 cursor-pointer"
                                    >
                                      رصد درجات الشعبة <ArrowLeft className="h-3 w-3" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
