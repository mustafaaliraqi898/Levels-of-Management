import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  EASE_OUT_EXPO,
  SPRING_SNAPPY,
  staggerContainerVariants,
  staggerItemVariants,
} from '../../motion/tokens';
import { MotionAccordion } from '../../motion/primitives';
import {
  AcademicYear,
  ActiveTab,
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
  TeacherAssignment,
  UserAccount,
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
} from '../../services/dashboardAnalytics';
import {
  formatPassRatePercent,
  formatPointsValue,
} from '../../services/passRateAnalytics';
import { formatDisplayNumber, formatLocalizedCount, formatNumeralString } from '../../utils/numberFormat';
import { TermComparisonChart } from '../Analytics/TermComparisonChart';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Award,
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronUp,
  GitCompare,
  GraduationCap,
  Layers,
  LayoutGrid,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';

interface DashboardViewProps {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  users?: UserAccount[];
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

export const DashboardView: React.FC<DashboardViewProps> = ({
  academicYears,
  classes,
  sections,
  subjects,
  students,
  grades,
  users = [],
  settings,
  decisionGrants,
  ministerialEligibilitySettings,
  ministerialAssistanceGrants,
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
  const [completionView, setCompletionView] = useState<'classes' | 'teachers'>('classes');
  const [teacherAssignments, setTeacherAssignments] = useState<TeacherAssignment[]>([]);
  const [expandedTeacherIds, setExpandedTeacherIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    const loadAssignments = async () => {
      if (!window.electronAPI?.db?.getTeacherAssignments) {
        setTeacherAssignments([]);
        return;
      }
      try {
        const assignments = await window.electronAPI.db.getTeacherAssignments();
        if (!cancelled) setTeacherAssignments(Array.isArray(assignments) ? assignments : []);
      } catch (error) {
        console.error('Failed to load teacher assignments for dashboard:', error);
        if (!cancelled) setTeacherAssignments([]);
      }
    };
    void loadAssignments();
    return () => { cancelled = true; };
  }, [users]);

  const toggleTeacher = (teacherId: string) => {
    setExpandedTeacherIds((previous) => {
      const next = new Set(previous);
      if (next.has(teacherId)) next.delete(teacherId);
      else next.add(teacherId);
      return next;
    });
  };

  const activeGradeField: Record<GradeStage, keyof GradeRecord> = {
    term1: 'term1Score',
    midterm: 'midtermScore',
    term2: 'term2Score',
    final: 'finalExamScore',
    second_round: 'secondRoundScore',
  };

  const teacherCompletionStats = useMemo(() => {
    const activeAssignments = teacherAssignments.filter((assignment) => assignment.academicYearId === effectiveYearId);
    const teachers = users.filter((user) => user.role === 'teacher' && user.isActive);
    return teachers.map((teacher) => {
      const assignments = activeAssignments.filter((assignment) => assignment.teacherId === teacher.id);
      const details = assignments.map((assignment) => {
        const schoolClass = activeClasses.find((item) => item.id === assignment.classId);
        const subject = subjects.find((item) => item.id === assignment.subjectId && item.classId === assignment.classId);
        const section = activeSections.find((item) => item.id === assignment.sectionId);
        const roster = activeStudents.filter((student) =>
          student.classId === assignment.classId && student.sectionId === assignment.sectionId
        );
        const missingStudents = roster.filter((student) => {
          const record = grades[buildGradeKey(effectiveYearId, assignment.classId, assignment.sectionId, assignment.subjectId, student.id)];
          const value = record?.[activeGradeField[selectedStage]];
          return value === null || value === undefined || value === '';
        });
        const enteredCount = Math.max(0, roster.length - missingStudents.length);
        return {
          assignment,
          className: schoolClass?.name || 'صف غير معروف',
          subjectName: subject?.name || 'مادة غير معروفة',
          sectionName: section?.name || (assignment.sectionId ? 'شعبة غير معروفة' : 'بدون شعبة'),
          studentsCount: roster.length,
          enteredCount,
          missingStudents,
          percent: roster.length ? Math.round((enteredCount / roster.length) * 100) : 0,
        };
      });
      const expected = details.reduce((sum, item) => sum + item.studentsCount, 0);
      const entered = details.reduce((sum, item) => sum + item.enteredCount, 0);
      return {
        teacher,
        details,
        expected,
        entered,
        missing: Math.max(0, expected - entered),
        percent: expected ? Math.round((entered / expected) * 100) : 0,
      };
    }).filter((item) => item.details.length > 0);
  }, [teacherAssignments, users, effectiveYearId, activeClasses, activeSections, activeStudents, subjects, grades, selectedStage]);

  const teacherCompletionSummary = useMemo(() => ({
    total: teacherCompletionStats.length,
    completed: teacherCompletionStats.filter((item) => item.expected > 0 && item.missing === 0).length,
    pending: teacherCompletionStats.filter((item) => item.missing > 0).length,
    expected: teacherCompletionStats.reduce((sum, item) => sum + item.expected, 0),
    entered: teacherCompletionStats.reduce((sum, item) => sum + item.entered, 0),
  }), [teacherCompletionStats]);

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
              else if (selectedStage === 'second_round' && record.secondRoundScore !== null) enteredCount++;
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

  // Five standard KPI cards + 6th Ministerial Summary card (matching the exact palette of 'ملخص الأداء الدراسي')
  const standardStatCards = [
    {
      label: 'الصفوف الدراسية',
      value: activeClasses.length,
      detail: 'صفوف مسجلة',
      icon: <Layers className="h-4 w-4" />,
      surfaceTone:
        'border-blue-200/90 bg-blue-50/75 hover:bg-blue-50 dark:border-blue-500/30 dark:bg-blue-950/30 dark:hover:bg-blue-950/45',
      iconTone: 'bg-blue-500/15 text-[#2563EB] dark:text-[#60A5FA]',
      labelTone: 'text-blue-800/80 dark:text-blue-300/90',
      valueTone: 'text-[#2563EB] dark:text-[#93C5FD]',
      detailTone: 'text-blue-950/70 dark:text-blue-100/75',
      action: 'classes' as ActiveTab,
    },
    {
      label: 'الشعب الدراسية',
      value: activeSections.length,
      detail: 'شعب مسجلة',
      icon: <GraduationCap className="h-4 w-4" />,
      surfaceTone:
        'border-purple-200/90 bg-purple-50/75 hover:bg-purple-50 dark:border-purple-500/30 dark:bg-purple-950/30 dark:hover:bg-purple-950/45',
      iconTone: 'bg-purple-500/15 text-purple-700 dark:text-purple-300',
      labelTone: 'text-purple-800/80 dark:text-purple-300/90',
      valueTone: 'text-purple-700 dark:text-purple-300',
      detailTone: 'text-purple-950/70 dark:text-purple-100/75',
      action: 'classes' as ActiveTab,
    },
    {
      label: 'إجمالي الطلاب',
      value: activeStudents.length,
      detail: 'طالب مسجل',
      icon: <Users className="h-4 w-4" />,
      surfaceTone:
        'border-emerald-200/90 bg-emerald-50/75 hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:hover:bg-emerald-950/45',
      iconTone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
      labelTone: 'text-emerald-800/80 dark:text-emerald-300/90',
      valueTone: 'text-emerald-700 dark:text-emerald-300',
      detailTone: 'text-emerald-950/70 dark:text-emerald-100/75',
      action: 'students' as ActiveTab,
    },
    {
      label: 'المواد المكتملة',
      value: hierarchyStats.completedCount,
      detail: 'مواد مكتملة حسب الشعب',
      icon: <BookOpen className="h-4 w-4" />,
      surfaceTone:
        'border-emerald-200/90 bg-emerald-50/75 hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:hover:bg-emerald-950/45',
      iconTone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
      labelTone: 'text-emerald-800/80 dark:text-emerald-300/90',
      valueTone: 'text-emerald-700 dark:text-emerald-300',
      detailTone: 'text-emerald-950/70 dark:text-emerald-100/75',
      action: 'grade_entry' as ActiveTab,
    },
    {
      label: 'درجات ناقصة',
      value: totalGradeSlotsMissing,
      detail: 'خانات تحتاج استكمال',
      icon: <AlertCircle className="h-4 w-4" />,
      surfaceTone:
        'border-rose-200/90 bg-rose-50/75 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-rose-950/30 dark:hover:bg-rose-950/45',
      iconTone: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
      labelTone: 'text-rose-800/80 dark:text-rose-300/90',
      valueTone: 'text-rose-700 dark:text-rose-300',
      detailTone: 'text-rose-950/70 dark:text-rose-100/75',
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

        <motion.div
          variants={staggerContainerVariants}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          {standardStatCards.map((card) => (
            <motion.button
              key={card.label}
              type="button"
              variants={staggerItemVariants}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.985 }}
              transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
              onClick={() => onNavigate(card.action)}
              className={`group flex h-full min-h-[120px] min-w-0 flex-col justify-between rounded-xl border p-3.5 text-right transition-[background-color,border-color,box-shadow] duration-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2785F5]/50 cursor-pointer ${card.surfaceTone}`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className={`text-xs font-bold ${card.labelTone}`}>{card.label}</span>
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-110 ${card.iconTone}`}>
                  {card.icon}
                </span>
              </div>
              <div
                className={`text-2xl font-black font-mono tabular-nums tracking-tight sm:text-3xl ${card.valueTone}`}
                dir="auto"
              >
                {formatLocalizedCount(card.value, settings.numeralStyle)}
              </div>
              <span className={`text-[11px] font-semibold ${card.detailTone}`}>{card.detail}</span>
            </motion.button>
          ))}

          {/* 6th Card: Ministerial Summary (Blue palette matching reference card 3) */}
          <motion.button
            type="button"
            variants={staggerItemVariants}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.985 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => onNavigate('ministerial_eligibility')}
            className="group flex h-full min-h-[120px] min-w-0 flex-col justify-between rounded-xl border border-blue-200/90 bg-blue-50/75 hover:bg-blue-50 p-3.5 text-right transition-[background-color,border-color,box-shadow] duration-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2785F5]/50 dark:border-blue-500/30 dark:bg-blue-950/30 dark:hover:bg-blue-950/45 cursor-pointer"
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className="text-xs font-bold text-blue-800/80 dark:text-blue-300/90">
                الملخص الوزاري
              </span>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-[#2563EB] dark:text-[#60A5FA]">
                <ShieldCheck className="h-4 w-4" />
              </span>
            </div>

            {ministerialSummary.finalClassesCount === 0 ? (
              <div className="my-auto py-1">
                <div className="text-sm font-black text-blue-950 dark:text-blue-100">
                  لا توجد صفوف منتهية
                </div>
                <span className="text-[10px] font-semibold text-blue-950/70 dark:text-blue-100/75">
                  اضغط لإدارة الأهلية الوزارية
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5 w-full pt-1">
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold text-emerald-800/80 dark:text-emerald-300/90">
                    مؤهلون
                  </span>
                  <span className="text-lg font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                    {formatLocalizedCount(ministerialSummary.eligibleCount, settings.numeralStyle)}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold text-rose-800/80 dark:text-rose-300/90">
                    غير مؤهلين
                  </span>
                  <span className="text-lg font-black font-mono tabular-nums text-rose-700 dark:text-rose-300">
                    {formatLocalizedCount(ministerialSummary.ineligibleCount, settings.numeralStyle)}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold text-purple-800/80 dark:text-purple-300/90">
                    استكمال
                  </span>
                  <span className="text-lg font-black font-mono tabular-nums text-purple-700 dark:text-purple-300">
                    {formatLocalizedCount(ministerialSummary.needsCompletionCount, settings.numeralStyle)}
                  </span>
                </div>
              </div>
            )}

            <span className="text-[11px] font-semibold text-blue-950/70 dark:text-blue-100/75">
              {ministerialSummary.finalClassesCount > 0
                ? `${formatLocalizedCount(ministerialSummary.totalFinalStudents, settings.numeralStyle)} طالب في الصفوف المنتهية`
                : 'تصنيف الصفوف المنتهية'}
            </span>
          </motion.button>
        </motion.div>
      </section>

      {/* Row 2: Two-column Analytics (Right: Academic Performance Summary · Left: Term Comparison Chart) */}
      <section
        aria-label="التحليلات ومقارنة نسب النجاح"
        className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch"
      >
        {/* RIGHT CARD (First in RTL DOM): ملخص الأداء الدراسي */}
        <div className="min-w-0 lg:col-span-5 xl:col-span-4 h-full flex flex-col rounded-2xl border border-[#DCE3ED] bg-white p-4 sm:p-5 shadow-xs dark:border-[#2D3B4D] dark:bg-[#1C2939]">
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
        <div className="min-w-0 lg:col-span-7 xl:col-span-8 h-full flex flex-col rounded-2xl border border-[#DCE3ED] bg-white p-4 sm:p-5 shadow-xs dark:border-[#2D3B4D] dark:bg-[#1C2939]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-[#DCE3ED] pb-3 dark:border-[#2D3B4D] shrink-0">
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
                    {formatNumeralString(yr.name, settings.numeralStyle)} {yr.isCurrent ? '(الحالي)' : ''}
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

          {performanceSummary.termComparison.rows.length === 0 ? (
            <div className="flex-1 flex flex-col justify-center">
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
            </div>
          ) : (
            <div className="flex-1 min-h-0 lg:min-h-[180px] lg:relative">
              <div className="lg:absolute lg:inset-0 flex flex-col justify-center">
                <TermComparisonChart
                  rows={performanceSummary.termComparison.rows}
                  selectedPeriods={performanceSummary.termComparison.selectedPeriods}
                  compact
                  scrollable
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Row 3: Preserved Class Grade-Entry Completion Tracking */}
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
            <motion.button
              type="button"
              onClick={expandAll}
              whileTap={{ scale: 0.96 }}
              className="rounded-lg border border-[#DCE3ED] bg-[#EDF1F7] px-2.5 py-1.5 text-[10px] font-bold text-[#1E293B] hover:border-[#2785F5] dark:border-[#2D3B4D] dark:bg-[#26364B] dark:text-[#E2E8F0] transition-colors cursor-pointer"
            >
              توسيع الكل
            </motion.button>
            <motion.button
              type="button"
              onClick={collapseAll}
              whileTap={{ scale: 0.96 }}
              className="rounded-lg border border-[#DCE3ED] bg-[#EDF1F7] px-2.5 py-1.5 text-[10px] font-bold text-[#1E293B] hover:border-[#2785F5] dark:border-[#2D3B4D] dark:bg-[#26364B] dark:text-[#E2E8F0] transition-colors cursor-pointer"
            >
              طي الكل
            </motion.button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(STAGE_LABELS) as GradeStage[]).map((stage) => {
            const isSelected = selectedStage === stage;
            return (
              <motion.button
                key={stage}
                type="button"
                onClick={() => setSelectedStage(stage)}
                whileTap={{ scale: 0.96 }}
                className={`relative rounded-lg px-3 py-1.5 text-[10px] font-bold transition-colors cursor-pointer ${
                  isSelected
                    ? 'text-white'
                    : 'bg-[#EDF1F7] text-[#64748B] hover:text-[#1E293B] border border-[#DCE3ED] dark:bg-[#26364B] dark:text-[#A8B5C7] dark:hover:text-[#E2E8F0] dark:border-[#2D3B4D]'
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="dashboard-stage-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg bg-[#3156C9] shadow-sm pointer-events-none"
                  />
                )}
                <span className="relative z-10">{STAGE_LABELS[stage]}</span>
              </motion.button>
            );
          })}
          </div>
          <div className="inline-flex rounded-xl border border-[#DCE3ED] bg-[#F4F6FA] p-1 dark:border-[#2D3B4D] dark:bg-[#16202D]">
            <button
              type="button"
              onClick={() => setCompletionView('classes')}
              className={`relative rounded-lg px-3 py-1.5 text-[10px] font-bold transition-colors cursor-pointer ${
                completionView === 'classes' ? 'text-white' : 'text-[#64748B] dark:text-[#A8B5C7]'
              }`}
            >
              {completionView === 'classes' && (
                <motion.span
                  layoutId="dashboard-completion-view-pill"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 rounded-lg bg-[#3156C9] shadow-sm pointer-events-none"
                />
              )}
              <span className="relative z-10">حسب الصفوف</span>
            </button>
            <button
              type="button"
              onClick={() => setCompletionView('teachers')}
              className={`relative rounded-lg px-3 py-1.5 text-[10px] font-bold transition-colors cursor-pointer ${
                completionView === 'teachers' ? 'text-white' : 'text-[#64748B] dark:text-[#A8B5C7]'
              }`}
            >
              {completionView === 'teachers' && (
                <motion.span
                  layoutId="dashboard-completion-view-pill"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 rounded-lg bg-[#3156C9] shadow-sm pointer-events-none"
                />
              )}
              <span className="relative z-10">حسب المدرسين</span>
            </button>
          </div>
        </div>

        <AnimatePresence mode="wait" initial={false}>
        {completionView === 'teachers' ? (
          <motion.div
            key="completion-teachers"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            className="space-y-3"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="rounded-xl border border-[#CFECE0] bg-[#EDF9F3] p-3 dark:border-[#23473F] dark:bg-[#152B26]"><div className="text-[10px] font-bold text-[#2E6E58] dark:text-[#94CEB6]">نسبة الإنجاز</div><div className="mt-1 text-2xl font-black text-[#0A6245] dark:text-[#DCFAEE]">{formatDisplayNumber(teacherCompletionSummary.expected ? Math.round(teacherCompletionSummary.entered / teacherCompletionSummary.expected * 100) : 0, settings.numeralStyle)}%</div></div>
              <div className="rounded-xl border border-[#D6E5FC] bg-[#EEF5FF] p-3 dark:border-[#273E5C] dark:bg-[#19283D]"><div className="text-[10px] font-bold text-[#476496] dark:text-[#9CB7E0]">مدرسون مكتملون</div><div className="mt-1 text-2xl font-black text-[#1A4196] dark:text-[#DCEAFF]">{formatDisplayNumber(teacherCompletionSummary.completed, settings.numeralStyle)}</div></div>
              <div className="rounded-xl border border-[#F1CCD9] bg-[#FCECF1] p-3 dark:border-[#472B38] dark:bg-[#291A22]"><div className="text-[10px] font-bold text-[#992A4F] dark:text-[#F9A8D4]">مدرسون لديهم نواقص</div><div className="mt-1 text-2xl font-black text-[#992A4F] dark:text-[#F9A8D4]">{formatDisplayNumber(teacherCompletionSummary.pending, settings.numeralStyle)}</div></div>
            </div>
            {teacherCompletionStats.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DCE3ED] p-8 text-center text-xs text-[#64748B] dark:border-[#2D3B4D] dark:text-[#A8B5C7]">لا توجد تكليفات مدرسين مسجلة لهذا العام الدراسي.</div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {teacherCompletionStats.map((item) => {
                  const expanded = expandedTeacherIds.has(item.teacher.id);
                  const complete = item.expected > 0 && item.missing === 0;
                  return (
                    <div key={item.teacher.id} className="overflow-hidden rounded-2xl border border-[#DCE3ED] bg-white dark:border-[#2D3B4D] dark:bg-[#1D2B3D] transition-shadow hover:shadow-sm">
                      <button type="button" onClick={() => toggleTeacher(item.teacher.id)} aria-expanded={expanded} className="w-full p-3 text-right transition-colors hover:bg-[#F4F6FA] dark:hover:bg-[#26364B] cursor-pointer">
                        <div className="flex items-center justify-between gap-2"><div className="min-w-0"><div className="truncate text-xs font-black text-[#1E293B] dark:text-[#E2E8F0]">{item.teacher.fullName || item.teacher.username}</div><div className="mt-1 text-[10px] text-[#64748B] dark:text-[#A8B5C7]">{formatDisplayNumber(item.details.length, settings.numeralStyle)} تكليف · {formatDisplayNumber(item.expected, settings.numeralStyle)} طالب ضمن التكليفات</div></div><span className={`rounded-lg px-2 py-1 text-[9px] font-bold ${complete ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'}`}>{complete ? 'مكتمل' : `${formatDisplayNumber(item.missing, settings.numeralStyle)} درجة ناقصة`}</span></div>
                        <div className="mt-3 flex items-center justify-between text-[10px]"><span className="font-black tabular-nums text-[#3156C9] dark:text-[#93C5FD]">{formatDisplayNumber(item.percent, settings.numeralStyle)}%</span><span className="text-[#64748B] dark:text-[#A8B5C7]">{formatDisplayNumber(item.entered, settings.numeralStyle)} / {formatDisplayNumber(item.expected, settings.numeralStyle)} درجة مدخلة</span></div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#E2E8F0] dark:bg-[#111C2A]"><div className={`h-full rounded-full transition-[width] duration-300 ${complete ? 'bg-[#10B981]' : 'bg-[#D69B42]'}`} style={{width: `${item.percent}%`}} /></div>
                      </button>
                      <AnimatePresence initial={false}>
                        {expanded && (
                          <MotionAccordion key="teacher-expanded-details">
                            <div className="space-y-2 border-t border-[#DCE3ED] p-3 dark:border-[#2D3B4D]">{item.details.map((detail) => <div key={detail.assignment.id} className="rounded-xl border border-[#E2E8F0] p-3 dark:border-[#2B3B4E]"><div className="flex items-center justify-between gap-2"><div className="text-xs font-bold text-[#1E293B] dark:text-[#E2E8F0]">{detail.className} · {detail.subjectName} · شعبة {detail.sectionName}</div><div className="text-[10px] font-black tabular-nums text-[#3156C9] dark:text-[#93C5FD]">{formatDisplayNumber(detail.percent, settings.numeralStyle)}%</div></div><div className="mt-1 text-[10px] text-[#64748B] dark:text-[#A8B5C7]">{formatDisplayNumber(detail.enteredCount, settings.numeralStyle)} من {formatDisplayNumber(detail.studentsCount, settings.numeralStyle)} طالب</div>{detail.missingStudents.length > 0 && <div className="mt-2 rounded-lg bg-rose-50 p-2 dark:bg-rose-950/20"><div className="mb-1 text-[10px] font-bold text-rose-700 dark:text-rose-300">الطلاب الذين لم تُدخل درجاتهم:</div><div className="flex flex-wrap gap-1">{detail.missingStudents.map((student) => <span key={student.id} className="rounded-md bg-white px-2 py-1 text-[10px] text-rose-700 dark:bg-[#291A22] dark:text-rose-200">{student.name}</span>)}</div></div>}</div>)}</div>
                          </MotionAccordion>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="text-[10px] text-[#64748B] dark:text-[#A8B5C7]">يُحتسب الإنجاز من خانة الدرجة المحددة أعلاه فقط، والدرجة صفر تُعد مدخلة.</p>
          </motion.div>
        ) : hierarchyStats.classes.length === 0 ? (
          <motion.div
            key="completion-classes-empty"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="rounded-xl border border-dashed border-[#DCE3ED] py-12 text-center text-xs text-[#64748B] dark:border-[#2D3B4D] dark:text-[#A8B5C7]"
          >
            لا توجد صفوف دراسية مسجلة في العام الدراسي المحدد.
          </motion.div>
        ) : (
          <motion.div
            key="completion-classes-grid"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3"
          >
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
                  className={`relative overflow-hidden rounded-2xl border shadow-sm transition-[border-color,box-shadow] duration-200 hover:shadow-md app-card-surface ${classTheme.cardSurface} ${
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
                        <motion.span
                          animate={{ rotate: isExpanded ? 180 : 0 }}
                          transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                          className="inline-flex items-center justify-center"
                        >
                          <ChevronDown
                            className={`h-4 w-4 ${
                              isExpanded
                                ? 'text-[#3156C9] dark:text-[#60A5FA]'
                                : 'text-[#64748B] dark:text-[#8493A8]'
                            }`}
                          />
                        </motion.span>
                      </div>
                    </div>

                    <div className="grid w-full grid-cols-3 gap-2">
                      <span className="rounded-xl border border-[#D6E5FC] bg-[#EEF5FF] p-2.5 text-center shadow-[0_1px_3px_rgba(15,23,42,0.03)] dark:border-[#273E5C] dark:bg-[#19283D] dark:shadow-none">
                        <span className="flex flex-col items-center gap-1">
                          <Layers className="h-4 w-4 text-[#3162D6] dark:text-[#86B3FF]" />
                          <span className="font-mono text-lg font-black tabular-nums text-[#1A4196] dark:text-[#DCEAFF]">
                            {formatDisplayNumber(classItem.totalSections, settings.numeralStyle)}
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
                            {formatDisplayNumber(classItem.totalStudents, settings.numeralStyle)}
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
                            {formatDisplayNumber(classItem.totalSubjects, settings.numeralStyle)}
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
                          {formatDisplayNumber(classItem.percent, settings.numeralStyle)}%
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

                  <AnimatePresence initial={false}>
                  {isExpanded && (
                    <MotionAccordion key={`class-acc-${classItem.schoolClass.id}`} className={`relative z-10 border-t ${classTheme.expandedSurface}`}>
                    <div className="p-3">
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
                                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-black transition-colors ${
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
                                      {formatDisplayNumber(sectionItem.studentsCount, settings.numeralStyle)} طالب ·{' '}
                                      {formatDisplayNumber(sectionItem.completedSubjectsCount, settings.numeralStyle)} من{' '}
                                      {formatDisplayNumber(sectionItem.totalSubjects, settings.numeralStyle)} مواد مكتملة
                                    </span>
                                  </span>
                                  <span className={`text-xs font-black font-mono tabular-nums ${sectionTone}`}>
                                    {formatDisplayNumber(sectionItem.percent, settings.numeralStyle)}%
                                  </span>
                                  <motion.span
                                    animate={{ rotate: sectionExpanded ? 180 : 0 }}
                                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                                    className="inline-flex items-center justify-center"
                                  >
                                    <ChevronDown
                                      className={`h-4 w-4 ${
                                        sectionExpanded
                                          ? 'text-[#3156C9] dark:text-[#60A5FA]'
                                          : 'text-[#64748B] dark:text-[#8493A8]'
                                      }`}
                                    />
                                  </motion.span>
                                </button>

                                <AnimatePresence initial={false}>
                                {sectionExpanded && (
                                  <MotionAccordion key={`sec-acc-${sectionKey}`} className="relative z-10 border-t border-[#DCE3ED] bg-white/60 dark:border-[#2D3B4D] dark:bg-[#172333]/50">
                                  <div className="p-3">
                                    {sectionItem.subjects.length === 0 ? (
                                      <p className="p-4 text-center text-[10px] text-[#64748B] dark:text-[#A8B5C7]">
                                        لا توجد مواد مضافة لهذا الصف.
                                      </p>
                                    ) : (
                                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                        {sectionItem.subjects.map((subjectItem) => (
                                          <motion.button
                                            key={subjectItem.subject.id}
                                            type="button"
                                            whileHover={{ y: -2 }}
                                            whileTap={{ scale: 0.98 }}
                                            transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                                            onClick={() => onNavigate('grade_entry')}
                                            title="الانتقال إلى شاشة رصد الدرجات"
                                            className="group rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] p-3 text-right shadow-[0_1px_4px_rgba(15,23,42,0.03)] transition-[border-color,box-shadow] hover:border-[#B6CCF0] hover:shadow-[0_3px_10px_rgba(15,23,42,0.06)] dark:border-[#2B3B4E] dark:bg-[#1D2B3D] dark:shadow-none dark:hover:border-[#4D76B8] cursor-pointer"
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
                                                {formatDisplayNumber(subjectItem.percent, settings.numeralStyle)}%
                                              </span>
                                            </span>
                                            <span className="relative z-10 mt-1.5 block h-2 overflow-hidden rounded-full bg-[#DCE3ED] dark:bg-[#111C2A]">
                                              <span
                                                className={`block h-full rounded-full transition-[width] duration-300 ${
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
                                                {formatDisplayNumber(subjectItem.enteredCount, settings.numeralStyle)} / {formatDisplayNumber(subjectItem.studentsCount, settings.numeralStyle)}{' '}
                                                طالب
                                              </span>
                                            </span>
                                          </motion.button>
                                        ))}
                                      </div>
                                    )}
                                    <motion.button
                                      type="button"
                                      whileTap={{ scale: 0.985 }}
                                      onClick={() => onNavigate('grade_entry')}
                                      className="flex w-full items-center justify-center gap-1.5 border-t border-[#DCE3ED] px-3 py-2 mt-2 text-[10px] font-bold text-[#3156C9] transition-colors hover:bg-[#3156C9]/8 dark:border-[#2D3B4D] dark:text-[#60A5FA] dark:hover:bg-[#2785F5]/12 cursor-pointer"
                                    >
                                      رصد درجات الشعبة <ArrowLeft className="h-3 w-3" />
                                    </motion.button>
                                  </div>
                                  </MotionAccordion>
                                )}
                                </AnimatePresence>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    </MotionAccordion>
                  )}
                  </AnimatePresence>
                </div>
              );
            })}
          </motion.div>
        )}
        </AnimatePresence>
      </section>
    </div>
  );
};
