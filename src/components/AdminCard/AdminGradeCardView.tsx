import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import {
  AcademicYear,
  AdminCardSequenceOrderConfig,
  AppSettings,
  GradeRecord,
  PaperSize,
  SchoolClass,
  Section,
  Student,
  StudentCardTemplateConfig,
  StudentComprehensiveEvaluation,
  Subject,
} from '../../types';
import { buildGradeKey, db } from '../../services/storage';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import {
  calculateAdminStudentSequences,
  compareStudentsWithinSection,
  getSectionStudentKey,
  getAdminStudentSequence,
  resolveAdminSequenceGroups,
} from '../../utils/adminSequenceUtils';
import { evaluateStudentAcademicYearDecisions } from '../../services/calculations';
import { getStudentReportFinalStatus } from '../../utils/exemptionUtils';
import { getPaperDimensionsMm, PAPER_SIZE_SPECS } from '../../services/printService';
import { formatDisplayNumber, formatNumeralString } from '../../utils/numberFormat';
import {
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Eye,
  IdCard,
  ListOrdered,
  PenTool,
  Plus,
  Printer,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import { PrintPreviewModal } from '../Common/PrintPreviewModal';
import { InlineScaledPaperPreview } from '../Common/InlineScaledPaperPreview';
import { StudentGradeCard } from '../Reports/StudentGradeCard';
import {
  detectCardDesignOverflow,
  resolveStudentCardDesignMargins,
  resolveStudentCardTableRows,
} from '../Reports/StudentCardCanvas';
import {
  BatchGradePeriodScope,
  ExportAllStudentCardsModal,
} from '../Reports/ExportAllStudentCardsModal';
import { AddClassModal } from '../Management/AddClassModal';
import { AdminCardDesigner } from './AdminCardDesigner';
import { AdminSequenceOrderSettings } from './AdminSequenceOrderSettings';
import { AdminStudentIndexPrintPreview, IndexSectionGroup } from './AdminStudentIndexPrintPreview';

interface AdminGradeCardViewProps {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  settings: AppSettings;
}

interface AdminCardFetchedSnapshot {
  studentId: string;
  academicYearId: string;
  classId: string;
  sectionId: string;
  grades: Record<string, GradeRecord>;
  evaluation: StudentComprehensiveEvaluation;
  finalStatusSummary: {
    isGeneralExempt: boolean;
    finalStatusText: string;
    finalStatusBadgeClass: string;
  };
  fetchedAt: string;
}

const ADMIN_CARD_PAPER_PREFS_KEY = 'school_app_admin_card_paper_prefs_v1';

const buildCardSnapshotKey = (
  academicYearId: string,
  classId: string,
  sectionId: string,
  studentId: string
): string => `${academicYearId}__${classId}__${sectionId}__${studentId}`;

function applyGradePeriodScopeToSnapshot(
  snapshot: AdminCardFetchedSnapshot,
  periodScope: BatchGradePeriodScope
): AdminCardFetchedSnapshot {
  if (periodScope === 'all') return snapshot;

  const maskedGrades: Record<string, GradeRecord> = {};
  Object.entries(snapshot.grades).forEach(([key, rec]) => {
    maskedGrades[key] =
      periodScope === 'midyear'
        ? {
            ...rec,
            term2Score: null,
            termYearlyScore: null,
            finalExamScore: null,
            finalScore: null,
          }
        : {
            ...rec,
            finalExamScore: null,
            finalScore: null,
          };
  });

  const maskedSubjects: StudentComprehensiveEvaluation['subjects'] = {};
  Object.entries(snapshot.evaluation.subjects).forEach(([subId, subEval]) => {
    maskedSubjects[subId] = {
      ...subEval,
      termYearlyScore: periodScope === 'midyear' ? null : subEval.termYearlyScore,
      effectiveFinalScore: null,
      rawFinalScore: null,
      isExempt: false,
      isGeneralExempt: false,
      isIndividualExempt: false,
    };
  });

  return {
    ...snapshot,
    grades: maskedGrades,
    evaluation: {
      ...snapshot.evaluation,
      subjects: maskedSubjects,
    },
    finalStatusSummary: {
      isGeneralExempt: false,
      finalStatusText: '',
      finalStatusBadgeClass: '',
    },
  };
}

function loadSavedAdminCardPaperPrefs(): {
  paperSize: PaperSize;
  orientation: 'portrait' | 'landscape';
} {
  try {
    const raw = localStorage.getItem(ADMIN_CARD_PAPER_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        paperSize: parsed.paperSize === 'A5' ? 'A5' : 'A4',
        orientation: parsed.orientation === 'landscape' ? 'landscape' : 'portrait',
      };
    }
  } catch {
    // ignore storage read error
  }
  return { paperSize: 'A4', orientation: 'portrait' };
}

export const AdminGradeCardView: React.FC<AdminGradeCardViewProps> = ({
  academicYears,
  classes,
  sections,
  subjects,
  students,
  settings,
}) => {
  const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];
  const [selectedYearId, setSelectedYearId] = useState<string>(currentYear?.id || '');
  const effectiveYearId = selectedYearId || currentYear?.id || '';

  const [isAddClassModalOpen, setIsAddClassModalOpen] = useState(false);
  const [classCreatedToast, setClassCreatedToast] = useState<string | null>(null);
  const pendingCreatedClassIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!classCreatedToast) return;
    const timer = setTimeout(() => setClassCreatedToast(null), 4000);
    return () => clearTimeout(timer);
  }, [classCreatedToast]);

  const availableClasses = useMemo(() => {
    return filterClassesByAcademicYear(classes, effectiveYearId, currentYear?.id);
  }, [classes, effectiveYearId, currentYear?.id]);

  const [selectedClassId, setSelectedClassId] = useState<string>(availableClasses[0]?.id || '');

  useEffect(() => {
    const pendingId = pendingCreatedClassIdRef.current;
    if (pendingId) {
      if (availableClasses.some((c) => c.id === pendingId)) {
        pendingCreatedClassIdRef.current = null;
        if (selectedClassId !== pendingId) {
          setSelectedClassId(pendingId);
        }
      }
      return;
    }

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
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    availableSections[0]?.id || ''
  );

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

  const classSubjects = useMemo(
    () =>
      subjects
        .filter((sub) => sub.classId === selectedClassId)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [subjects, selectedClassId]
  );

  const [adminSequenceOrderConfig, setAdminSequenceOrderConfig] =
    useState<AdminCardSequenceOrderConfig | null>(() =>
      db.getAdminCardSequenceOrder(selectedYearId)
    );

  useEffect(() => {
    const syncOrder = () => {
      setAdminSequenceOrderConfig(db.getAdminCardSequenceOrder(selectedYearId));
    };
    syncOrder();
    const unsub = db.subscribe(syncOrder);
    return () => {
      unsub();
    };
  }, [selectedYearId]);

  const adminStudentSequenceMap = useMemo(() => {
    return calculateAdminStudentSequences(
      students,
      classes,
      sections,
      selectedYearId,
      adminSequenceOrderConfig,
      currentYear?.id
    );
  }, [students, classes, sections, selectedYearId, adminSequenceOrderConfig, currentYear?.id]);

  const sectionStudents = useMemo(() => {
    return students
      .filter(
        (s) =>
          s.classId === selectedClassId &&
          s.sectionId === selectedSectionId &&
          s.academicYearId === effectiveYearId
      )
      .slice()
      .sort((a, b) => {
        const seqA = getAdminStudentSequence(adminStudentSequenceMap, a);
        const seqB = getAdminStudentSequence(adminStudentSequenceMap, b);
        if (seqA !== undefined && seqB !== undefined && seqA !== seqB) {
          return seqA - seqB;
        }
        return compareStudentsWithinSection(a, b);
      });
  }, [students, selectedClassId, selectedSectionId, effectiveYearId, adminStudentSequenceMap]);

  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    sectionStudents[0]?.id || ''
  );

  useEffect(() => {
    if (sectionStudents.length > 0) {
      if (!sectionStudents.some((s) => s.id === selectedStudentId)) {
        setSelectedStudentId(sectionStudents[0].id);
      }
    } else if (selectedStudentId !== '') {
      setSelectedStudentId('');
    }
  }, [sectionStudents, selectedStudentId]);

  const activeClass = classes.find((c) => c.id === selectedClassId);
  const activeSection = sections.find((s) => s.id === selectedSectionId);
  const activeYear = academicYears.find((y) => y.id === effectiveYearId);
  const targetStudent = sectionStudents.find((s) => s.id === selectedStudentId);

  const studentIndexGroups = useMemo(() => {
    const resolved = resolveAdminSequenceGroups(
      classes,
      sections,
      selectedYearId,
      adminSequenceOrderConfig,
      currentYear?.id
    );
    const studentsByClassAndSection = new Map<string, Student[]>();
    students
      .filter((student) => student.academicYearId === selectedYearId)
      .forEach((student) => {
        const key = getSectionStudentKey(student.classId || '', student.sectionId || '');
        const list = studentsByClassAndSection.get(key) || [];
        list.push(student);
        studentsByClassAndSection.set(key, list);
      });

    const buildGroups = (entries: typeof resolved.nonFinalSections): IndexSectionGroup[] =>
      entries
        .map(({ schoolClass, section }) => {
          const key = getSectionStudentKey(schoolClass.id, section.id);
          const list = (studentsByClassAndSection.get(key) || [])
            .slice()
            .sort((a, b) => {
              const seqA = getAdminStudentSequence(adminStudentSequenceMap, a);
              const seqB = getAdminStudentSequence(adminStudentSequenceMap, b);
              if (seqA !== undefined && seqB !== undefined && seqA !== seqB) {
                return seqA - seqB;
              }
              return compareStudentsWithinSection(a, b);
            });
          return {
            schoolClass,
            section,
            students: list,
          };
        })
        .filter((group) => group.students.length > 0);

    return {
      non_final: buildGroups(resolved.nonFinalSections),
      final: buildGroups(resolved.finalSections),
    };
  }, [classes, sections, students, selectedYearId, adminSequenceOrderConfig, currentYear?.id, adminStudentSequenceMap]);


  const initialPaperPrefs = useMemo(() => loadSavedAdminCardPaperPrefs(), []);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [studentIndexType, setStudentIndexType] = useState<'non_final' | 'final' | null>(null);
  const [adminCardPaperSize, setAdminCardPaperSize] = useState<PaperSize>(
    initialPaperPrefs.paperSize
  );
  const [adminCardOrientation, setAdminCardOrientation] = useState<'portrait' | 'landscape'>(
    initialPaperPrefs.orientation
  );

  useEffect(() => {
    try {
      localStorage.setItem(
        ADMIN_CARD_PAPER_PREFS_KEY,
        JSON.stringify({
          paperSize: adminCardPaperSize,
          orientation: adminCardOrientation,
        })
      );
    } catch {
      // ignore storage write error
    }
  }, [adminCardPaperSize, adminCardOrientation]);

  const [adminCardMode, setAdminCardMode] = useState<'preview' | 'designer' | 'sequence_order'>('preview');
  const [adminCardTemplate, setAdminCardTemplate] = useState<StudentCardTemplateConfig>(() =>
    db.getAdminCardTemplate()
  );
  const [liveDesignerConfig, setLiveDesignerConfig] = useState<StudentCardTemplateConfig>(() =>
    db.getAdminCardTemplate()
  );

  useEffect(() => {
    const sync = () => {
      const latest = db.getAdminCardTemplate();
      setAdminCardTemplate(latest);
    };
    sync();
    const unsub = db.subscribe(sync);
    return () => {
      unsub();
    };
  }, []);

  const sectionsById = useMemo(() => {
    const map: Record<string, Section> = {};
    sections.forEach((sec) => {
      map[sec.id] = sec;
    });
    return map;
  }, [sections]);

  const allClassStudents = useMemo(() => {
    return students
      .filter((s) => s.classId === selectedClassId && s.academicYearId === selectedYearId)
      .slice()
      .sort((a, b) => {
        const seqA = getAdminStudentSequence(adminStudentSequenceMap, a);
        const seqB = getAdminStudentSequence(adminStudentSequenceMap, b);
        if (seqA !== undefined && seqB !== undefined && seqA !== seqB) {
          return seqA - seqB;
        }
        if (a.sectionId !== b.sectionId) {
          const secA = sectionsById[a.sectionId]?.name || '';
          const secB = sectionsById[b.sectionId]?.name || '';
          if (secA !== secB) return secA.localeCompare(secB, 'ar');
        }
        return compareStudentsWithinSection(a, b);
      });
  }, [students, selectedClassId, selectedYearId, sectionsById, adminStudentSequenceMap]);

  // Read-only explicit user-fetched snapshots per student (starts empty on open — zero auto-fetch)
  const [cardFetchedSnapshotsByKey, setCardFetchedSnapshotsByKey] = useState<
    Record<string, AdminCardFetchedSnapshot>
  >({});

  const activeSnapshotKey = targetStudent
    ? buildCardSnapshotKey(selectedYearId, selectedClassId, selectedSectionId, targetStudent.id)
    : '';

  const activeCardGradesSnapshot = useMemo(() => {
    if (!activeSnapshotKey) return null;
    return cardFetchedSnapshotsByKey[activeSnapshotKey] || null;
  }, [cardFetchedSnapshotsByKey, activeSnapshotKey]);

  // Pure read-only snapshot builder from current system state (never mutates stored grades)
  const fetchReadOnlyAdminCardSnapshot = useCallback(
    (
      stu: Student,
      latestStateOverride?: ReturnType<typeof db.getState>
    ): AdminCardFetchedSnapshot => {
      const latestState = latestStateOverride || db.getState();
      const latestGrades = latestState?.grades || {};
      const stuYearId = stu.academicYearId || selectedYearId;
      const stuClassId = stu.classId || selectedClassId;
      const stuSectionId = stu.sectionId || '';
      const latestDecisionSettings = db.getDecisionSettings(stuYearId);
      const latestExemptionSettings = db.getExemptionSettings(stuYearId);
      const latestGrants = db.getDecisionGrants();
      const latestRoundingRule = latestState?.settings?.roundingRule || settings.roundingRule;

      const snapshotGrades: Record<string, GradeRecord> = {};
      const targetStudentGradesBySubject: Record<string, GradeRecord | undefined> = {};
      classSubjects.forEach((s) => {
        const k = buildGradeKey(stuYearId, stuClassId, stuSectionId, s.id, stu.id);
        const rec = latestGrades[k];
        if (rec) {
          snapshotGrades[k] = { ...rec };
        }
        targetStudentGradesBySubject[s.id] = rec;
      });

      const evaluation = evaluateStudentAcademicYearDecisions(
        stu,
        classSubjects,
        targetStudentGradesBySubject,
        latestDecisionSettings,
        latestRoundingRule,
        latestGrants,
        latestExemptionSettings
      );
      const finalStatusSummary = getStudentReportFinalStatus(stu, evaluation);

      return {
        studentId: stu.id,
        academicYearId: stuYearId,
        classId: stuClassId,
        sectionId: stuSectionId,
        grades: snapshotGrades,
        evaluation,
        finalStatusSummary,
        fetchedAt: new Date().toISOString(),
      };
    },
    [selectedYearId, selectedClassId, classSubjects, settings.roundingRule]
  );

  const handleFetchAdminCardGrades = useCallback(() => {
    if (!targetStudent) return;
    const snapshot = fetchReadOnlyAdminCardSnapshot(targetStudent);
    const key = buildCardSnapshotKey(
      selectedYearId,
      selectedClassId,
      selectedSectionId,
      targetStudent.id
    );
    setCardFetchedSnapshotsByKey((prev) => ({
      ...prev,
      [key]: snapshot,
    }));
  }, [
    targetStudent,
    selectedYearId,
    selectedClassId,
    selectedSectionId,
    fetchReadOnlyAdminCardSnapshot,
  ]);

  const handleClearAdminCardGrades = useCallback(() => {
    if (!activeSnapshotKey) return;
    setCardFetchedSnapshotsByKey((prev) => {
      const next = { ...prev };
      delete next[activeSnapshotKey];
      return next;
    });
  }, [activeSnapshotKey]);

  const [showBatchExportModal, setShowBatchExportModal] = useState(false);
  const [showBatchPrintPreview, setShowBatchPrintPreview] = useState(false);
  const [batchExportSession, setBatchExportSession] = useState<{
    refreshGradesBeforeExport: boolean;
    gradePeriodScope: BatchGradePeriodScope;
    entries: Array<{
      student: Student;
      sectionName?: string;
      snapshot: AdminCardFetchedSnapshot | null;
    }>;
  } | null>(null);

  const handleGenerateBatchCardsExport = useCallback(
    ({
      students: selectedStudents,
      refreshGradesBeforeExport,
      gradePeriodScope,
    }: {
      students: Student[];
      refreshGradesBeforeExport: boolean;
      gradePeriodScope: BatchGradePeriodScope;
    }) => {
      // Strictly read-only: only query db.getState() if user explicitly opted into refreshGradesBeforeExport
      const latestState = refreshGradesBeforeExport ? db.getState() : undefined;

      const sortedSelectedStudents = selectedStudents.slice().sort((a, b) => {
        const seqA = getAdminStudentSequence(adminStudentSequenceMap, a);
        const seqB = getAdminStudentSequence(adminStudentSequenceMap, b);
        if (seqA !== undefined && seqB !== undefined && seqA !== seqB) {
          return seqA - seqB;
        }
        return compareStudentsWithinSection(a, b);
      });

      const entries = sortedSelectedStudents.map((stu) => {
        const stuSectionName = sectionsById[stu.sectionId]?.name;
        if (refreshGradesBeforeExport) {
          const freshSnapshot = fetchReadOnlyAdminCardSnapshot(stu, latestState);
          return {
            student: stu,
            sectionName: stuSectionName,
            snapshot: applyGradePeriodScopeToSnapshot(freshSnapshot, gradePeriodScope),
          };
        }

        const key = buildCardSnapshotKey(
          stu.academicYearId || selectedYearId,
          stu.classId || selectedClassId,
          stu.sectionId || '',
          stu.id
        );
        const existingSnapshot = cardFetchedSnapshotsByKey[key] || null;
        return {
          student: stu,
          sectionName: stuSectionName,
          snapshot: existingSnapshot
            ? applyGradePeriodScopeToSnapshot(existingSnapshot, gradePeriodScope)
            : null,
        };
      });

      setBatchExportSession({
        refreshGradesBeforeExport,
        gradePeriodScope,
        entries,
      });
      setShowBatchExportModal(false);
      setShowBatchPrintPreview(true);
    },
    [
      sectionsById,
      fetchReadOnlyAdminCardSnapshot,
      cardFetchedSnapshotsByKey,
      selectedYearId,
      selectedClassId,
      adminStudentSequenceMap,
    ]
  );

  const activeAdminCardDims = getPaperDimensionsMm(
    adminCardPaperSize,
    adminCardOrientation === 'landscape'
  );

  const activeCardDesignMargins = useMemo(
    () =>
      resolveStudentCardDesignMargins(
        adminCardMode === 'designer' ? liveDesignerConfig : adminCardTemplate
      ),
    [adminCardMode, liveDesignerConfig, adminCardTemplate]
  );

  const activeCardOverflowReport = useMemo(() => {
    const activeCfg =
      adminCardMode === 'designer' ? liveDesignerConfig : adminCardTemplate;
    const resolvedRows = resolveStudentCardTableRows(
      activeCfg,
      classSubjects,
      selectedClassId
    );
    return detectCardDesignOverflow(
      activeCfg,
      adminCardPaperSize,
      adminCardOrientation,
      resolvedRows
    );
  }, [
    adminCardMode,
    liveDesignerConfig,
    adminCardTemplate,
    adminCardPaperSize,
    adminCardOrientation,
    classSubjects,
    selectedClassId,
  ]);

  const renderAdminCardDocument = () => {
    if (!targetStudent) {
      return (
        <div className="py-12 text-center text-sm font-bold text-slate-500">
          يرجى اختيار صف وشعبة تحتوي على طلاب لعرض بطاقة درجات الإدارة.
        </div>
      );
    }

    return (
      <StudentGradeCard
        student={targetStudent}
        academicYearId={selectedYearId}
        academicYearName={activeYear?.name}
        classId={selectedClassId}
        className={activeClass?.name}
        sectionId={selectedSectionId}
        sectionName={activeSection?.name}
        subjects={classSubjects}
        grades={activeCardGradesSnapshot?.grades}
        evaluation={activeCardGradesSnapshot?.evaluation}
        gradesLoaded={Boolean(activeCardGradesSnapshot)}
        finalStatusSummary={activeCardGradesSnapshot?.finalStatusSummary}
        settings={settings}
        paperSize={adminCardPaperSize}
        orientation={adminCardOrientation}
        templateConfig={adminCardMode === 'designer' ? liveDesignerConfig : adminCardTemplate}
        adminStudentSequence={targetStudent ? getAdminStudentSequence(adminStudentSequenceMap, targetStudent) : undefined}
        showResultRows={true}
        enableSubjectKashida={true}
      />
    );
  };

  return (
    <div className="flex flex-col gap-6 pb-16">
      {/* Configuration & Actions Bar (Hidden during print) */}
      <div className="no-print bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] p-5 rounded-[14px] shadow-xs flex flex-col gap-4 app-card-surface">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
              <IdCard className="w-6 h-6 text-[#3156C9] dark:text-[#00D878]" />
              بطاقة درجات الإدارة
            </h1>
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1">
              تصميم وإعداد ومعاينة وطباعة بطاقة درجات الإدارة الخاصة بشكل مستقل عن بطاقة درجات الطالب الفردية
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={studentIndexGroups.non_final.length === 0}
              onClick={() => setStudentIndexType('non_final')}
              className="px-3 py-2.5 rounded-[10px] bg-white hover:bg-[#F5F8FE] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#3156C9] dark:text-[#00D878] border border-[#DCE3ED] dark:border-[#242424] font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-45"
              title="معاينة وطباعة فهرست الصفوف غير المنتهية"
            >
              <ListOrdered className="w-4 h-4" />
              <span>فهرست غير المنتهية</span>
            </button>
            <button
              type="button"
              disabled={studentIndexGroups.final.length === 0}
              onClick={() => setStudentIndexType('final')}
              className="px-3 py-2.5 rounded-[10px] bg-white hover:bg-[#F5F8FE] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#3156C9] dark:text-[#00D878] border border-[#DCE3ED] dark:border-[#242424] font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-45"
              title="معاينة وطباعة فهرست الصفوف المنتهية"
            >
              <ListOrdered className="w-4 h-4" />
              <span>فهرست المنتهية</span>
            </button>
            <button
              type="button"
              disabled={allClassStudents.length === 0}
              onClick={() => setShowBatchExportModal(true)}
              className="px-4 py-2.5 rounded-[10px] bg-[#0F766E] hover:bg-[#0D655E] dark:bg-[#080808] dark:hover:bg-[#151515] disabled:opacity-45 text-white dark:text-[#00D878] dark:border dark:border-[#00D878]/35 font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
              title="إعداد وتصدير بطاقات درجات الإدارة لجميع الطلاب دفعة واحدة مع خيار تحديث الدرجات قبل التصدير"
            >
              <Users className="w-4 h-4" />
              <span>تصدير بطاقات جميع الطلاب</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPrintPreview(true)}
              className="px-4 py-2.5 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] hover:border-[#2785F5]/60 dark:hover:border-[#00D878]/50 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
              title="فتح نافذة المعاينة التفاعلية والطباعة"
            >
              <Eye className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
              <span>معاينة للطباعة</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPrintPreview(true)}
              className="px-5 py-2.5 rounded-[10px] bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة البطاقة الحالية</span>
            </button>
          </div>
        </div>

        {/* Mode Switcher Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DCE3ED] dark:border-[#242424]">
          <div className="flex items-center gap-2 text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
            <span>وضع العمل في بطاقة درجات الإدارة:</span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] p-1">
            <button
              type="button"
              onClick={() => setAdminCardMode('preview')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                adminCardMode === 'preview'
                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                  : 'text-[#475569] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>معاينة البطاقة</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLiveDesignerConfig(adminCardTemplate);
                setAdminCardMode('designer');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                adminCardMode === 'designer'
                  ? 'bg-[#C5A15A] dark:bg-[#D69B42] text-white dark:text-black shadow-xs'
                  : 'text-[#8C6B2D] dark:text-[#D69B42] hover:bg-[#C5A15A]/12'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>محرر تصميم البطاقة</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminCardMode('sequence_order')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                adminCardMode === 'sequence_order'
                  ? 'bg-[#0F766E] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                  : 'text-[#0F766E] dark:text-[#00D878] hover:bg-[#0F766E]/12 dark:hover:bg-[#00D878]/10'
              }`}
            >
              <ListOrdered className="w-3.5 h-3.5" />
              <span>إعداد ترتيب التسلسل</span>
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.65fr)_minmax(0,0.9fr)_minmax(0,1.2fr)_minmax(0,0.95fr)] gap-3 pt-2">
          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              العام الدراسي
            </label>
            <div className="relative">
              <select
                value={effectiveYearId}
                onChange={(e) => setSelectedYearId(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] text-[#1E293B] dark:text-[#FFFFFF] font-bold focus:outline-hidden focus:border-[#2785F5] dark:focus:border-[#00D878] appearance-none cursor-pointer"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {formatNumeralString(y.name, settings.numeralStyle)}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              الصف
            </label>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] text-[#1E293B] dark:text-[#FFFFFF] font-bold focus:outline-hidden focus:border-[#2785F5] dark:focus:border-[#00D878] appearance-none cursor-pointer"
                >
                  {availableClasses.length === 0 ? (
                    <option value="">(لا توجد صفوف مسجلة لهذا العام)</option>
                  ) : (
                    availableClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
                <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2.5 top-2.5 pointer-events-none" />
              </div>
              <button
                type="button"
                onClick={() => setIsAddClassModalOpen(true)}
                className="h-9 px-2.5 shrink-0 rounded-[10px] bg-[#3156C9]/10 hover:bg-[#3156C9]/18 dark:bg-[#080808] dark:hover:bg-[#151515] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/25 dark:border-[#00D878]/30 font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                title="إضافة صف دراسي جديد وربطه بالعام الدراسي المحدد"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>إضافة صف جديد</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              الشعبة
            </label>
            <div className="relative">
              <select
                value={selectedSectionId}
                disabled={availableSections.length === 0}
                onChange={(e) => setSelectedSectionId(e.target.value)}
                className={`w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] text-[#1E293B] dark:text-[#FFFFFF] font-bold focus:outline-hidden focus:border-[#2785F5] dark:focus:border-[#00D878] appearance-none cursor-pointer ${
                  availableSections.length === 0 ? 'opacity-60 cursor-not-allowed' : ''
                }`}
              >
                {availableSections.length === 0 ? (
                  <option value="">(الصف لا يحتوي على شُعب)</option>
                ) : (
                  availableSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      الشعبة {s.name}
                    </option>
                  ))
                )}
              </select>
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              اختر الطالب
            </label>
            <div className="relative">
              <select
                value={selectedStudentId}
                disabled={sectionStudents.length === 0}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className={`w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] text-[#1E293B] dark:text-[#FFFFFF] font-bold focus:outline-hidden focus:border-[#2785F5] dark:focus:border-[#00D878] appearance-none cursor-pointer ${
                  sectionStudents.length === 0 ? 'opacity-60 cursor-not-allowed' : ''
                }`}
              >
                {sectionStudents.length === 0 ? (
                  <option value="">(لا يوجد طلاب في هذه الشعبة)</option>
                ) : (
                  sectionStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      #{getAdminStudentSequence(adminStudentSequenceMap, s) !== undefined
                        ? formatDisplayNumber(getAdminStudentSequence(adminStudentSequenceMap, s), settings.numeralStyle)
                        : '—'} - {s.name}
                      {s.status === 'affiliated' ? ' (انتساب)' : ''}
                    </option>
                  ))
                )}
              </select>
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#3156C9] dark:text-[#00D878] mb-1">
              حجم ورق البطاقة
            </label>
            <div className="flex items-center gap-1.5 h-9 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] p-1">
              {(['A5', 'A4'] as PaperSize[]).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setAdminCardPaperSize(size)}
                  className={`flex-1 h-full rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    adminCardPaperSize === size
                      ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                      : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
                  }`}
                  title={PAPER_SIZE_SPECS[size].label}
                >
                  {size === 'A4' ? 'A4 (افتراضي)' : 'A5'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Preview OR Free-Form Designer OR Sequence Order Area */}
      {adminCardMode === 'designer' ? (
        <AdminCardDesigner
          initialConfig={adminCardTemplate}
          student={targetStudent}
          academicYearName={activeYear?.name}
          className={activeClass?.name}
          sectionName={activeSection?.name}
          settings={settings}
          paperSize={adminCardPaperSize}
          orientation={adminCardOrientation}
          onPaperSizeChange={setAdminCardPaperSize}
          onOrientationChange={setAdminCardOrientation}
          subjects={classSubjects}
          grades={activeCardGradesSnapshot?.grades}
          evaluation={activeCardGradesSnapshot?.evaluation}
          gradesLoaded={Boolean(activeCardGradesSnapshot)}
          onFetchGrades={handleFetchAdminCardGrades}
          onClearFetchedGrades={handleClearAdminCardGrades}
          finalStatusSummary={activeCardGradesSnapshot?.finalStatusSummary}
          adminStudentSequence={targetStudent ? getAdminStudentSequence(adminStudentSequenceMap, targetStudent) : undefined}
          onSaved={(saved) => {
            setAdminCardTemplate(saved);
            setLiveDesignerConfig(saved);
          }}
          onLiveConfigChange={setLiveDesignerConfig}
          onOpenPrintPreview={() => setShowPrintPreview(true)}
          onOpenBatchExport={() => setShowBatchExportModal(true)}
          onExitEditor={() => setAdminCardMode('preview')}
        />
      ) : adminCardMode === 'sequence_order' ? (
        <AdminSequenceOrderSettings
          academicYearId={selectedYearId}
          academicYear={activeYear}
          defaultYearId={currentYear?.id}
          classes={classes}
          sections={sections}
          students={students}
          savedOrder={adminSequenceOrderConfig}
          initialClassId={selectedClassId}
          initialSectionId={selectedSectionId}
          onOrderSaved={(saved) => setAdminSequenceOrderConfig(saved)}
          onExitSettings={() => setAdminCardMode('preview')}
        />
      ) : (
        <div className="flex flex-col items-center gap-3 w-full">
          <div className="no-print w-full max-w-6xl bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[12px] px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
              <span>
                حجم المعاينة الحالي: {activeAdminCardDims.spec.label} —{' '}
                {adminCardOrientation === 'landscape' ? 'أفقي' : 'عمودي'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md border ${
                  activeCardGradesSnapshot
                    ? 'bg-[#10B981]/10 dark:bg-[#00D878]/10 border-[#10B981]/30 dark:border-[#00D878]/30 text-[#047857] dark:text-[#00D878]'
                    : 'bg-slate-100 dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3]'
                }`}
              >
                {activeCardGradesSnapshot
                  ? 'الدرجات مجلوبة للعرض (قراءة فقط)'
                  : 'الدرجات غير مجلوبة — خلايا الدرجات فارغة'}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] p-1">
                <button
                  type="button"
                  onClick={() => setAdminCardOrientation('portrait')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                    adminCardOrientation === 'portrait'
                      ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                      : 'text-[#64748B] dark:text-[#A3A3A3]'
                  }`}
                >
                  عمودي
                </button>
                <button
                  type="button"
                  onClick={() => setAdminCardOrientation('landscape')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                    adminCardOrientation === 'landscape'
                      ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                      : 'text-[#64748B] dark:text-[#A3A3A3]'
                  }`}
                >
                  أفقي
                </button>
              </div>

              <button
                type="button"
                disabled={!targetStudent}
                onClick={handleFetchAdminCardGrades}
                className="px-3.5 py-1.5 rounded-[10px] bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] disabled:opacity-45 text-white dark:text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
                title="جلب درجات الطالب الفعلية من النظام لعرضها في البطاقة"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>{activeCardGradesSnapshot ? 'تحديد الدرجات (تحديث)' : 'تحديد الدرجات'}</span>
              </button>

              {activeCardGradesSnapshot && (
                <button
                  type="button"
                  onClick={handleClearAdminCardGrades}
                  className="px-2.5 py-1.5 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#475569] dark:text-[#A3A3A3] text-xs font-bold flex items-center gap-1 cursor-pointer border border-[#DCE3ED] dark:border-[#242424]"
                  title="إفراغ الدرجات المعروضة في البطاقة مؤقتاً دون المساس بالدرجات المحفوظة"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>إفراغ</span>
                </button>
              )}

              <button
                type="button"
                disabled={allClassStudents.length === 0}
                onClick={() => setShowBatchExportModal(true)}
                className="px-3 py-1.5 rounded-[10px] bg-[#0F766E]/12 hover:bg-[#0F766E]/20 dark:bg-[#080808] dark:hover:bg-[#151515] disabled:opacity-45 text-[#0F766E] dark:text-[#00D878] border border-[#0F766E]/35 dark:border-[#00D878]/35 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                title="تصدير وطباعة بطاقات جميع الطلاب دفعة واحدة"
              >
                <Users className="w-3.5 h-3.5" />
                <span>تصدير بطاقات جميع الطلاب</span>
              </button>

              {adminCardTemplate.elements.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setLiveDesignerConfig(adminCardTemplate);
                    setAdminCardMode('designer');
                  }}
                  className="px-3 py-1.5 rounded-[10px] bg-[#C5A15A]/15 hover:bg-[#C5A15A]/25 dark:bg-[#080808] dark:hover:bg-[#151515] text-[#8C6B2D] dark:text-[#D69B42] border border-[#C5A15A]/40 dark:border-[#D69B42]/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  <span>افتح محرر التصميم</span>
                </button>
              )}
            </div>
          </div>

          <InlineScaledPaperPreview
            paperSize={adminCardPaperSize}
            orientation={adminCardOrientation}
            designMargins={activeCardDesignMargins}
            overflowReport={activeCardOverflowReport}
          >
            {renderAdminCardDocument()}
          </InlineScaledPaperPreview>
        </div>
      )}

      {/* Interactive Print Preview Modal (Single Card) */}
      <PrintPreviewModal
        isOpen={showPrintPreview}
        onClose={() => setShowPrintPreview(false)}
        title={`بطاقة درجات الإدارة - ${targetStudent?.name || ''}`}
        subtitle={`الصف: ${activeClass?.name || '—'} • الشعبة: ${activeSection?.name || '—'} • العام الدراسي: ${activeYear?.name || '—'}`}
        defaultOrientation="portrait"
        orientation={adminCardOrientation}
        onOrientationChange={setAdminCardOrientation}
        defaultPageSize="A4"
        pageSize={adminCardPaperSize}
        onPageSizeChange={setAdminCardPaperSize}
        availablePageSizes={['A5', 'A4']}
        showPageSizeSelector={true}
        customPaddingMm={activeCardDesignMargins}
        suggestedFileName={`بطاقة_درجات_الإدارة_${targetStudent?.name || 'طالب'}_${activeClass?.name || ''}`}
      >
        <div className="admin-grade-card-print-root bg-white text-slate-950 font-sans w-full flex-1 min-h-0 flex flex-col" dir="rtl">
          {renderAdminCardDocument()}
        </div>
      </PrintPreviewModal>

      {/* Batch Export Settings Modal (Export All Admin Student Cards) */}
      <ExportAllStudentCardsModal
        isOpen={showBatchExportModal}
        onClose={() => setShowBatchExportModal(false)}
        academicYearName={activeYear?.name}
        classNameStr={activeClass?.name}
        sectionNameStr={activeSection?.name}
        currentSectionId={selectedSectionId}
        sectionStudents={sectionStudents}
        allClassStudents={allClassStudents}
        sectionsById={sectionsById}
        hasFetchedSnapshot={(stu) => {
          const key = buildCardSnapshotKey(
            stu.academicYearId || selectedYearId,
            stu.classId || selectedClassId,
            stu.sectionId || '',
            stu.id
          );
          return Boolean(cardFetchedSnapshotsByKey[key]);
        }}
        paperSize={adminCardPaperSize}
        onPaperSizeChange={setAdminCardPaperSize}
        orientation={adminCardOrientation}
        onOrientationChange={setAdminCardOrientation}
        onGenerateExport={handleGenerateBatchCardsExport}
        adminStudentSequences={adminStudentSequenceMap}
      />

      {/* Batch Multi-Page Print / PDF Preview Modal */}
      <PrintPreviewModal
        isOpen={showBatchPrintPreview && Boolean(batchExportSession)}
        onClose={() => setShowBatchPrintPreview(false)}
        title={`تصدير بطاقات درجات الإدارة (${batchExportSession?.entries.length || 0} بطاقة)`}
        subtitle={`الصف: ${activeClass?.name || '—'} • العام الدراسي: ${activeYear?.name || '—'} • ${
          batchExportSession?.refreshGradesBeforeExport
            ? 'تم تحديث وجلب أحدث الدرجات من النظام (قراءة فقط)'
            : 'اعتماد الدرجات المجلوبة مسبقاً فقط دون تحديث إضافي'
        }`}
        defaultOrientation="portrait"
        orientation={adminCardOrientation}
        onOrientationChange={setAdminCardOrientation}
        defaultPageSize="A4"
        pageSize={adminCardPaperSize}
        onPageSizeChange={setAdminCardPaperSize}
        availablePageSizes={['A5', 'A4']}
        showPageSizeSelector={true}
        isBatchMultiPage={true}
        suggestedFileName={`بطاقات_درجات_الإدارة_${activeClass?.name || 'الصف'}_${activeYear?.name || ''}`}
      >
        <div
          className="admin-grade-card-print-root student-grade-card-batch flex flex-col gap-6 print:gap-0 print:block w-full"
          dir="rtl"
        >
          {(batchExportSession?.entries || []).map((entry) => (
            <div
              key={entry.student.id}
              style={{
                width: '100%',
                height: `${activeAdminCardDims.heightMm}mm`,
                minHeight: `${activeAdminCardDims.heightMm}mm`,
                padding: `${activeCardDesignMargins.top}mm ${activeCardDesignMargins.right}mm ${activeCardDesignMargins.bottom}mm ${activeCardDesignMargins.left}mm`,
              }}
              className="student-grade-card-batch-page bg-white text-slate-950 rounded-xs shadow-[0_12px_32px_rgba(15,23,42,0.16)] border border-slate-300 flex flex-col box-border print:shadow-none print:border-none print:p-0 print:rounded-none"
              dir="rtl"
            >
              <StudentGradeCard
                student={entry.student}
                academicYearId={entry.student.academicYearId || selectedYearId}
                academicYearName={activeYear?.name}
                classId={entry.student.classId || selectedClassId}
                className={activeClass?.name}
                sectionId={entry.student.sectionId || selectedSectionId}
                sectionName={entry.sectionName || activeSection?.name}
                subjects={classSubjects}
                grades={entry.snapshot?.grades}
                evaluation={entry.snapshot?.evaluation}
                gradesLoaded={Boolean(entry.snapshot)}
                finalStatusSummary={entry.snapshot?.finalStatusSummary}
                settings={settings}
                paperSize={adminCardPaperSize}
                orientation={adminCardOrientation}
                templateConfig={
                  adminCardMode === 'designer' ? liveDesignerConfig : adminCardTemplate
                }
                adminStudentSequence={getAdminStudentSequence(adminStudentSequenceMap, entry.student)}
                showResultRows={true}
                enableSubjectKashida={true}
              />
            </div>
          ))}
        </div>
      </PrintPreviewModal>

      <AdminStudentIndexPrintPreview
        isOpen={studentIndexType !== null}
        onClose={() => setStudentIndexType(null)}
        academicYearName={activeYear?.name || ''}
        schoolName={settings.schoolName}
        schoolLogo={settings.schoolLogo}
        groupTitle={studentIndexType === 'final' ? 'للصفوف المنتهية' : 'للصفوف غير المنتهية'}
        groups={studentIndexType ? studentIndexGroups[studentIndexType] : []}
        studentSequences={adminStudentSequenceMap}
      />

      <AddClassModal
        isOpen={isAddClassModalOpen}
        onClose={() => setIsAddClassModalOpen(false)}
        academicYearId={effectiveYearId}
        academicYearName={activeYear?.name}
        existingClassesCountForYear={availableClasses.length}
        onCreated={({ schoolClass, sections: createdSections, message }) => {
          pendingCreatedClassIdRef.current = schoolClass.id;
          setSelectedClassId(schoolClass.id);
          setSelectedSectionId(createdSections[0]?.id || '');
          setSelectedStudentId('');
          setClassCreatedToast(message);
        }}
      />

      {classCreatedToast && (
        <div
          className="no-print fixed bottom-6 left-6 z-50 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 border text-sm font-bold bg-[#059669] dark:bg-[#00D878] text-white dark:text-black border-[#10B981]/50 dark:border-[#00D878]/50"
          dir="rtl"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{classCreatedToast}</span>
          <button
            type="button"
            onClick={() => setClassCreatedToast(null)}
            className="p-1 hover:bg-black/20 rounded cursor-pointer mr-2"
            aria-label="إغلاق التنبيه"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
