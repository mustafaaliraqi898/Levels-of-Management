import React, { useState, useMemo } from 'react';
import {
  AcademicYear,
  AdminCardSequenceOrderConfig,
  SchoolClass,
  Section,
  Subject,
  Student,
  GradeRecord,
  AppSettings,
  PaperSize,
  StudentCardTemplateConfig,
  StudentComprehensiveEvaluation,
} from '../../types';
import { buildGradeKey, db } from '../../services/storage';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import { sortStudentsBySectionOrder } from '../../utils/adminSequenceUtils';
import {
  calculateStudentCardSectionSequences,
  getStudentCardSectionSequence,
  compareStudentsAlphabetical,
} from '../../utils/studentCardSequenceUtils';
import { evaluateStudentAcademicYearDecisions } from '../../services/calculations';
import { getStudentReportFinalStatus, getSubjectReportDisplay } from '../../utils/exemptionUtils';
import { getPaperDimensionsMm, PAPER_SIZE_SPECS } from '../../services/printService';
import { formatDisplayNumber, formatNumeralString } from '../../utils/numberFormat';
import {
  Printer,
  FileText,
  UserCheck,
  Award,
  ChevronDown,
  School,
  Eye,
  PenTool,
  ClipboardCheck,
  RotateCcw,
  Users,
  Plus,
  CheckCircle2,
  X,
} from 'lucide-react';
import { SchoolLogo } from '../Common/SchoolLogo';
import { PrintPreviewModal } from '../Common/PrintPreviewModal';
import { InlineScaledPaperPreview } from '../Common/InlineScaledPaperPreview';
import { StudentStatusBadge } from '../Common/StudentStatusBadge';
import { StudentGradeCard } from './StudentGradeCard';
import { StudentCardDesigner } from './StudentCardDesigner';
import {
  detectCardDesignOverflow,
  resolveStudentCardDesignMargins,
  resolveStudentCardTableRows,
} from './StudentCardCanvas';
import {
  BatchGradePeriodScope,
  ExportAllStudentCardsModal,
} from './ExportAllStudentCardsModal';
import { AddClassModal } from '../Management/AddClassModal';
import { calculateHonorRollStudents } from '../../utils/honorRollUtils';
import { HonorRollPrintDocument } from './HonorRollPrintDocument';

interface ReportsViewProps {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  settings: AppSettings;
}

type ReportType = 'master_sheet' | 'student_card' | 'honor_roll' | 'missing_audit';

interface StudentCardFetchedSnapshot {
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

const buildCardSnapshotKey = (
  academicYearId: string,
  classId: string,
  sectionId: string,
  studentId: string
): string => `${academicYearId}__${classId}__${sectionId}__${studentId}`;

function applyGradePeriodScopeToSnapshot(
  snapshot: StudentCardFetchedSnapshot,
  periodScope: BatchGradePeriodScope
): StudentCardFetchedSnapshot {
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
      termYearlyScore:
        periodScope === 'midyear' ? null : subEval.termYearlyScore,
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

export const ReportsView: React.FC<ReportsViewProps> = ({
  academicYears,
  classes,
  sections,
  subjects,
  students,
  grades,
  settings,
}) => {
  const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];
  const [selectedYearId, setSelectedYearId] = useState<string>(currentYear?.id || '');
  const effectiveYearId = selectedYearId || currentYear?.id || '';

  const [isAddClassModalOpen, setIsAddClassModalOpen] = useState(false);
  const [classCreatedToast, setClassCreatedToast] = useState<string | null>(null);
  const pendingCreatedClassIdRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!classCreatedToast) return;
    const timer = setTimeout(() => setClassCreatedToast(null), 4000);
    return () => clearTimeout(timer);
  }, [classCreatedToast]);

  const availableClasses = useMemo(() => {
    return filterClassesByAcademicYear(classes, effectiveYearId, currentYear?.id);
  }, [classes, effectiveYearId, currentYear?.id]);

  const [selectedClassId, setSelectedClassId] = useState<string>(availableClasses[0]?.id || '');

  React.useEffect(() => {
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

  const [masterGradeType, setMasterGradeType] = useState<'termYearlyScore' | 'finalScore'>('finalScore');

  const availableSections = useMemo(
    () => sections.filter((s) => s.classId === selectedClassId),
    [sections, selectedClassId]
  );
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    availableSections[0]?.id || ''
  );

  React.useEffect(() => {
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
      db.getAdminCardSequenceOrder(effectiveYearId)
    );

  React.useEffect(() => {
    const syncOrder = () => {
      setAdminSequenceOrderConfig(db.getAdminCardSequenceOrder(effectiveYearId));
    };
    syncOrder();
    const unsub = db.subscribe(syncOrder);
    return () => {
      unsub();
    };
  }, [effectiveYearId]);

  const sectionStudents = useMemo(() => {
    const filtered = students.filter(
      (s) =>
        s.classId === selectedClassId &&
        s.sectionId === selectedSectionId &&
        (s.academicYearId === effectiveYearId ||
          (!s.academicYearId && Boolean(currentYear?.id && effectiveYearId === currentYear.id)))
    );
    return sortStudentsBySectionOrder(
      filtered,
      adminSequenceOrderConfig,
      selectedClassId,
      selectedSectionId
    );
  }, [students, selectedClassId, selectedSectionId, effectiveYearId, currentYear?.id, adminSequenceOrderConfig]);

  const [activeReport, setActiveReport] = useState<ReportType>('master_sheet');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    sectionStudents[0]?.id || ''
  );

  React.useEffect(() => {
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

  const studentCardSequenceMap = useMemo(() => {
    return calculateStudentCardSectionSequences(
      students,
      effectiveYearId,
      currentYear?.id,
      adminSequenceOrderConfig
    );
  }, [students, effectiveYearId, currentYear?.id, adminSequenceOrderConfig]);

  const decisionSettings = useMemo(() => {
    return db.getDecisionSettings(selectedYearId);
  }, [selectedYearId]);

  const honorRollDecisionSettings = useMemo(() => {
    return db.getDecisionSettings(effectiveYearId);
  }, [effectiveYearId]);

  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [studentCardPaperSize, setStudentCardPaperSize] = useState<PaperSize>('A5');
  const [studentCardOrientation, setStudentCardOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [studentCardMode, setStudentCardMode] = useState<'preview' | 'designer'>('preview');
  const [studentCardTemplate, setStudentCardTemplate] = useState<StudentCardTemplateConfig>(() =>
    db.getStudentCardTemplate()
  );
  const [liveDesignerConfig, setLiveDesignerConfig] = useState<StudentCardTemplateConfig>(() =>
    db.getStudentCardTemplate()
  );

  React.useEffect(() => {
    const sync = () => {
      const latest = db.getStudentCardTemplate();
      setStudentCardTemplate(latest);
    };
    sync();
    const unsub = db.subscribe(sync);
    return () => {
      unsub();
    };
  }, []);

  const exemptionSettings = useMemo(() => {
    return db.getExemptionSettings(selectedYearId);
  }, [selectedYearId]);

  const honorRollExemptionSettings = useMemo(() => {
    return db.getExemptionSettings(effectiveYearId);
  }, [effectiveYearId]);

  const honorRollResult = useMemo(() => {
    return calculateHonorRollStudents({
      academicYearId: effectiveYearId,
      defaultAcademicYearId: currentYear?.id,
      schoolClass: activeClass,
      classId: selectedClassId,
      sections,
      subjects,
      students,
      grades,
      decisionSettings: honorRollDecisionSettings,
      roundingRule: settings.roundingRule,
      decisionGrants: db.getDecisionGrants(),
      exemptionSettings: honorRollExemptionSettings,
      buildGradeKeyFn: buildGradeKey,
    });
  }, [
    effectiveYearId,
    currentYear?.id,
    activeClass,
    selectedClassId,
    sections,
    subjects,
    students,
    grades,
    honorRollDecisionSettings,
    settings.roundingRule,
    honorRollExemptionSettings,
  ]);

  const sectionsById = useMemo(() => {
    const map: Record<string, Section> = {};
    sections.forEach((sec) => {
      map[sec.id] = sec;
    });
    return map;
  }, [sections]);

  const allClassStudents = useMemo(() => {
    return students
      .filter(
        (s) =>
          s.classId === selectedClassId &&
          (s.academicYearId === effectiveYearId ||
            (!s.academicYearId && Boolean(currentYear?.id && effectiveYearId === currentYear.id)))
      )
      .slice()
      .sort((a, b) => {
        if (a.sectionId !== b.sectionId) {
          const secA = sectionsById[a.sectionId]?.name || '';
          const secB = sectionsById[b.sectionId]?.name || '';
          if (secA !== secB) return secA.localeCompare(secB, 'ar');
        }
        const seqA = getStudentCardSectionSequence(studentCardSequenceMap, a);
        const seqB = getStudentCardSectionSequence(studentCardSequenceMap, b);
        if (seqA !== undefined && seqB !== undefined && seqA !== seqB) {
          return seqA - seqB;
        }
        return compareStudentsAlphabetical(a, b);
      });
  }, [students, selectedClassId, effectiveYearId, currentYear?.id, sectionsById, studentCardSequenceMap]);

  // Read-only explicit user-fetched snapshots per student (starts empty on open — zero auto-fetch)
  const [cardFetchedSnapshotsByKey, setCardFetchedSnapshotsByKey] = useState<
    Record<string, StudentCardFetchedSnapshot>
  >({});

  const activeSnapshotKey = targetStudent
    ? buildCardSnapshotKey(selectedYearId, selectedClassId, selectedSectionId, targetStudent.id)
    : '';

  const activeCardGradesSnapshot = useMemo(() => {
    if (!activeSnapshotKey) return null;
    return cardFetchedSnapshotsByKey[activeSnapshotKey] || null;
  }, [cardFetchedSnapshotsByKey, activeSnapshotKey]);

  // Pure read-only snapshot builder from current system state (never mutates stored grades)
  const fetchReadOnlyStudentCardSnapshot = React.useCallback(
    (
      stu: Student,
      latestStateOverride?: ReturnType<typeof db.getState>
    ): StudentCardFetchedSnapshot => {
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

  const handleFetchStudentCardGrades = React.useCallback(() => {
    if (!targetStudent) return;
    const snapshot = fetchReadOnlyStudentCardSnapshot(targetStudent);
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
    fetchReadOnlyStudentCardSnapshot,
  ]);

  const handleClearStudentCardGrades = React.useCallback(() => {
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
      snapshot: StudentCardFetchedSnapshot | null;
    }>;
  } | null>(null);

  const handleGenerateBatchCardsExport = React.useCallback(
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

      const sortedStudents = selectedStudents.slice().sort((a, b) => {
        if (a.sectionId !== b.sectionId) {
          const secA = sectionsById[a.sectionId]?.name || '';
          const secB = sectionsById[b.sectionId]?.name || '';
          if (secA !== secB) return secA.localeCompare(secB, 'ar');
        }
        const seqA = getStudentCardSectionSequence(studentCardSequenceMap, a);
        const seqB = getStudentCardSectionSequence(studentCardSequenceMap, b);
        if (seqA !== undefined && seqB !== undefined && seqA !== seqB) {
          return seqA - seqB;
        }
        return compareStudentsAlphabetical(a, b);
      });

      const entries = sortedStudents.map((stu) => {
        const stuSectionName = sectionsById[stu.sectionId]?.name;
        if (refreshGradesBeforeExport) {
          const freshSnapshot = fetchReadOnlyStudentCardSnapshot(stu, latestState);
          return {
            student: stu,
            sectionName: stuSectionName,
            snapshot: applyGradePeriodScopeToSnapshot(freshSnapshot, gradePeriodScope),
          };
        }

        // Disabled: strictly rely on previously fetched/selected grade data without refreshing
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
      studentCardSequenceMap,
      fetchReadOnlyStudentCardSnapshot,
      cardFetchedSnapshotsByKey,
      selectedYearId,
      selectedClassId,
    ]
  );

  const reportTitle = useMemo(() => {
    if (activeReport === 'master_sheet') return 'شيت الدرجات الرسمي العام';
    if (activeReport === 'student_card') return `بطاقة الدرجات - ${targetStudent?.name || ''}`;
    if (activeReport === 'honor_roll') return `لوحة الشرف والتفوق الدراسي - ${activeClass?.name || ''}`;
    return 'التقرير المدرسي الرسمي';
  }, [activeReport, targetStudent, activeClass]);

  const handlePrint = () => {
    setShowPrintPreview(true);
  };

  const renderPrintableReportDocument = () => {
    if (activeReport === 'student_card') {
      if (!targetStudent) {
        return (
          <div className="py-12 text-center text-sm font-bold text-slate-500">
            يرجى اختيار صف وشعبة تحتوي على طلاب لعرض بطاقة الدرجات.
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
          adminStudentSequence={targetStudent ? (getStudentCardSectionSequence(studentCardSequenceMap, targetStudent) ?? studentCardSequenceMap[targetStudent.id]) : undefined}
          paperSize={studentCardPaperSize}
          orientation={studentCardOrientation}
          templateConfig={studentCardMode === 'designer' ? liveDesignerConfig : studentCardTemplate}
          enableSubjectKashida={
            (studentCardMode === 'designer' ? liveDesignerConfig : studentCardTemplate)?.tableConfig?.subjectKashidaEnabled === true
          }
        />
      );
    }

    if (activeReport === 'honor_roll') {
      return (
        <HonorRollPrintDocument
          schoolName={settings.schoolName}
          schoolLogo={settings.schoolLogo}
          academicYearName={activeYear?.name || ''}
          className={activeClass?.name || ''}
          directorName={settings.directorName}
          numeralStyle={settings.numeralStyle}
          topThree={honorRollResult.topThree}
          remaining={honorRollResult.remaining}
        />
      );
    }

    return (
      <>
        {/* Official Header */}
        <div className="border-b-2 border-slate-900 pb-4 mb-6">
        <div className="flex items-center justify-between text-center">
          {/* Right: Management & School Name (Exact 2 lines) */}
          <div className="text-right text-xs">
            <p className="font-bold text-slate-900 text-sm">إدارة</p>
            <p className="font-bold text-slate-900 text-sm">{settings.schoolName}</p>
          </div>

          {/* Center: School Logo */}
          <div className="flex flex-col items-center">
            {settings.schoolLogo ? (
              <div className="mb-1.5 flex items-center justify-center">
                <SchoolLogo
                  logoUrl={settings.schoolLogo}
                  schoolName={settings.schoolName}
                  size="lg"
                  className="max-h-16 max-w-[120px]"
                />
              </div>
            ) : (
              <div className="w-12 h-12 rounded-full border-2 border-slate-900 flex items-center justify-center font-black text-lg mb-1">
                <School className="w-6 h-6 text-slate-900" />
              </div>
            )}
            <h2 className="font-black text-base text-slate-900">
              {settings.schoolName}
            </h2>
          </div>

          {/* Left: Class Data */}
          <div className="text-left font-mono text-xs text-slate-800">
            <div className="flex flex-col gap-0.5 text-right font-sans font-bold">
              <p>الصف: {activeClass?.name}</p>
              <p>الشعبة: {activeSection?.name ? `شعبة ${activeSection.name}` : '—'}</p>
            </div>
          </div>
        </div>

        <div className="text-center mt-3 pt-2 border-t border-slate-300">
          <h1 className="text-lg font-black text-slate-900">
            {activeReport === 'master_sheet' && 'شيت الدرجات الرسمي العام'}
          </h1>
          {activeReport === 'master_sheet' && (
            <p className="text-xs font-bold text-slate-700 mt-1">
              الصف: {activeClass?.name} | الشعبة: ({activeSection?.name}) | العام الدراسي: {formatNumeralString(activeYear?.name || '', settings.numeralStyle)}
            </p>
          )}
        </div>
      </div>

      {/* Master Sheet Report Content */}
      {activeReport === 'master_sheet' && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse border border-slate-800 text-xs">
            <thead>
              <tr className="bg-slate-200 border-b border-slate-800 font-bold">
                <th className="border border-slate-800 p-2 text-center w-8">ت</th>
                <th className="border border-slate-800 p-2 text-right">اسم الطالب الثلاثي واللقب</th>
                {classSubjects.map((sub) => (
                  <th key={sub.id} className="border border-slate-800 p-1.5 text-center">
                    <div className="font-black">{sub.name}</div>
                    <div className="text-[10px] font-normal text-slate-600">
                      {masterGradeType === 'termYearlyScore' ? 'السعي السنوي' : 'النهائية'} ({formatDisplayNumber(sub.maxScore, settings.numeralStyle)})
                    </div>
                  </th>
                ))}
                <th className="border border-slate-800 p-2 text-center w-14">المجموع</th>
                <th className="border border-slate-800 p-2 text-center w-14">المعدل</th>
                <th className="border border-slate-800 p-2 text-center w-20">النتيجة</th>
              </tr>
            </thead>
            <tbody>
              {sectionStudents.map((stu, sIdx) => {
                const studentGradesBySubject: Record<string, GradeRecord | undefined> = {};
                classSubjects.forEach((sub) => {
                  const key = buildGradeKey(
                    selectedYearId,
                    selectedClassId,
                    selectedSectionId,
                    sub.id,
                    stu.id
                  );
                  studentGradesBySubject[sub.id] = grades[key];
                });

                const evaluation = evaluateStudentAcademicYearDecisions(
                  stu,
                  classSubjects,
                  studentGradesBySubject,
                  decisionSettings,
                  settings.roundingRule,
                  db.getDecisionGrants(),
                  exemptionSettings
                );

                const finalStatusSummary = getStudentReportFinalStatus(stu, evaluation);
                const isGeneralExempt = finalStatusSummary.isGeneralExempt;

                let totalScore = 0;
                let counted = 0;

                return (
                  <tr
                    key={stu.id}
                    className={`border-b border-slate-400 ${isGeneralExempt ? 'bg-emerald-50' : ''}`}
                    style={isGeneralExempt ? { backgroundColor: '#ecfdf5' } : undefined}
                  >
                    <td className="border border-slate-700 p-1.5 text-center font-mono">
                      {formatDisplayNumber(sIdx + 1, settings.numeralStyle)}
                    </td>
                    <td className="border border-slate-700 p-1.5 font-bold">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span>{stu.name}</span>
                          <StudentStatusBadge status={stu.status} />
                        </div>
                        {isGeneralExempt && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                            إعفاء عام
                          </span>
                        )}
                      </div>
                    </td>

                    {classSubjects.map((sub) => {
                      const rec = studentGradesBySubject[sub.id];
                      const subEval = evaluation.subjects[sub.id];
                      const subDisplay = getSubjectReportDisplay(stu, sub, rec, subEval, masterGradeType);

                      let cellVal: number | null = null;
                      let rawVal: number | null = null;
                      let primaryAssistance = 0;

                      if (masterGradeType === 'termYearlyScore') {
                        cellVal = rec?.termYearlyScore ?? null;
                        rawVal = cellVal;
                        if (cellVal !== null && cellVal !== undefined && !isNaN(cellVal)) {
                          totalScore += Number(cellVal);
                          counted++;
                        }
                      } else {
                        // masterGradeType === 'finalScore'
                        if (subDisplay.isExempt) {
                          cellVal = null;
                          rawVal = null;
                        } else {
                          cellVal = subEval ? subEval.effectiveFinalScore : (rec?.finalScore ?? null);
                          primaryAssistance = subEval?.primaryAssistanceApplied || 0;
                          rawVal = primaryAssistance > 0 ? subEval?.rawFinalScore : null;
                          if (cellVal !== null && cellVal !== undefined && !isNaN(cellVal)) {
                            totalScore += Number(cellVal);
                            counted++;
                          }
                        }
                      }

                      return (
                        <td
                          key={sub.id}
                          style={{
                            position: 'relative',
                            ...(subDisplay.isIndividualExempt ? { backgroundColor: '#eff6ff' } : subDisplay.isGeneralExempt ? { backgroundColor: '#ecfdf5' } : {}),
                          }}
                          className={`relative border border-slate-700 p-1 text-center font-mono text-[11px] h-10 ${
                            subDisplay.isIndividualExempt ? 'bg-blue-50 text-blue-900 font-bold' : subDisplay.isGeneralExempt ? 'bg-emerald-50 text-emerald-900 font-bold' : ''
                          }`}
                        >
                          <div
                            className="relative w-full h-full flex items-center justify-center min-h-[32px]"
                            style={{ position: 'relative' }}
                          >
                            {masterGradeType === 'finalScore' && subDisplay.isExempt ? (
                              <span className="font-bold text-emerald-800 text-xs">
                                {subDisplay.gradeDisplayText}
                              </span>
                            ) : primaryAssistance > 0 && rawVal !== null && rawVal !== cellVal ? (
                              <>
                                <span className="font-extrabold text-slate-900">{formatDisplayNumber(cellVal, settings.numeralStyle)}</span>
                                <span
                                  className="absolute text-[9px] text-red-600 font-mono font-bold leading-none select-none bg-white px-0.5 rounded"
                                  style={{ position: 'absolute', right: '5px', bottom: '3px' }}
                                  title={`الدرجة الأصلية قبل القرار: ${formatDisplayNumber(rawVal, settings.numeralStyle)}`}
                                >
                                  {formatDisplayNumber(rawVal, settings.numeralStyle)}
                                </span>
                              </>
                            ) : (
                              <span className="font-bold">{subDisplay.gradeDisplayText}</span>
                            )}
                          </div>
                          {masterGradeType === 'termYearlyScore' && (
                            subEval.isGeneralExempt ? (
                              <span className="text-[8px] text-emerald-700 font-sans block leading-none text-center">إعفاء عام</span>
                            ) : subEval.isIndividualExempt ? (
                              <span className="text-[8px] text-blue-700 font-sans block leading-none text-center">معفى</span>
                            ) : null
                          )}
                        </td>
                      );
                    })}

                    <td className="border border-slate-700 p-1.5 text-center font-mono font-bold">
                      {isGeneralExempt && masterGradeType === 'finalScore'
                        ? 'إعفاء عام'
                        : counted > 0
                        ? formatDisplayNumber(totalScore, settings.numeralStyle)
                        : '—'}
                    </td>
                    <td className="border border-slate-700 p-1.5 text-center font-mono font-black">
                      {isGeneralExempt && masterGradeType === 'finalScore'
                        ? 'إعفاء عام'
                        : counted === classSubjects.length && classSubjects.length > 0
                        ? `${formatDisplayNumber(Math.round((totalScore / counted) * 10) / 10, settings.numeralStyle)}%`
                        : counted > 0
                        ? `${formatDisplayNumber(Math.round((totalScore / counted) * 10) / 10, settings.numeralStyle)}% *`
                        : '—'}
                    </td>
                    <td className="border border-slate-700 p-1.5 text-center font-bold text-[11px]">
                      <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-black ${finalStatusSummary.finalStatusBadgeClass}`}>
                        {isGeneralExempt ? 'معفى عام' : finalStatusSummary.finalStatusText}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Student Individual Grade Card & Honor Roll handled via dedicated components */}

      {/* Official Signature Section (Left Side Only) */}
      <div className="mt-12 pt-6 border-t border-slate-800 flex justify-end text-right text-xs font-bold text-slate-800">
        <div className="flex flex-col items-center text-center">
          <p className="text-slate-900 font-black">مدير المدرسة والختم الرسمي</p>
          <p className="font-black text-sm text-slate-950 mt-2">{settings.directorName || ''}</p>
          <div className="mt-8 border-b border-dotted border-black w-36" />
        </div>
      </div>
    </>
    );
  };

  const activeStudentCardDims = getPaperDimensionsMm(
    studentCardPaperSize,
    studentCardOrientation === 'landscape'
  );

  const activeCardDesignMargins = useMemo(
    () =>
      resolveStudentCardDesignMargins(
        studentCardMode === 'designer' ? liveDesignerConfig : studentCardTemplate
      ),
    [studentCardMode, liveDesignerConfig, studentCardTemplate]
  );

  const activeCardOverflowReport = useMemo(() => {
    const activeCfg =
      studentCardMode === 'designer' ? liveDesignerConfig : studentCardTemplate;
    const resolvedRows = resolveStudentCardTableRows(
      activeCfg,
      classSubjects,
      selectedClassId
    );
    return detectCardDesignOverflow(
      activeCfg,
      studentCardPaperSize,
      studentCardOrientation,
      resolvedRows
    );
  }, [
    studentCardMode,
    liveDesignerConfig,
    studentCardTemplate,
    studentCardPaperSize,
    studentCardOrientation,
    classSubjects,
    selectedClassId,
  ]);

  return (
    <div className="flex flex-col gap-6 pb-16">
      {/* Configuration & Actions Bar (Hidden during print) */}
      <div className="no-print bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] p-5 rounded-[14px] shadow-xs flex flex-col gap-4 app-card-surface">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
              <Printer className="w-6 h-6 text-[#3156C9] dark:text-[#00D878]" />
              التقارير المدرسية والطباعة الرسمية
            </h1>
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1">
              إعداد وطباعة سجلات الدرجات، بطاقات الدرجات الفردية (A5 / A4)، وقوائم الشرف بجودة طباعة رسمية
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {activeReport === 'student_card' && (
              <button
                type="button"
                disabled={allClassStudents.length === 0}
                onClick={() => setShowBatchExportModal(true)}
                className="px-4 py-2.5 rounded-[10px] bg-[#0F766E] hover:bg-[#0D655E] dark:bg-[#00D878]/10 dark:hover:bg-[#00D878]/20 dark:border dark:border-[#00D878]/35 disabled:opacity-45 text-white dark:text-[#00D878] font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                title="إعداد وتصدير بطاقات جميع الطلاب دفعة واحدة مع خيار تحديث الدرجات قبل التصدير"
              >
                <Users className="w-4 h-4" />
                <span>تصدير بطاقات جميع الطلاب</span>
              </button>
            )}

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
              onClick={handlePrint}
              className="px-5 py-2.5 rounded-[10px] bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة التقرير الحالي</span>
            </button>
          </div>
        </div>

        {/* Report Selector Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DCE3ED] dark:border-[#242424]">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveReport('master_sheet')}
              className={`px-4 py-2 rounded-[10px] text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                activeReport === 'master_sheet'
                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                  : 'bg-[#EDF1F7] dark:bg-[#080808] border border-transparent dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3] hover:bg-[#E2E8F0] dark:hover:bg-[#151515] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>شيت الدرجات الرسمي العام</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveReport('student_card')}
              className={`px-4 py-2 rounded-[10px] text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                activeReport === 'student_card'
                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                  : 'bg-[#EDF1F7] dark:bg-[#080808] border border-transparent dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3] hover:bg-[#E2E8F0] dark:hover:bg-[#151515] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>بطاقة درجات الطالب الفردية</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveReport('honor_roll')}
              className={`px-4 py-2 rounded-[10px] text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                activeReport === 'honor_roll'
                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                  : 'bg-[#EDF1F7] dark:bg-[#080808] border border-transparent dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3] hover:bg-[#E2E8F0] dark:hover:bg-[#151515] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
              }`}
            >
              <Award className="w-4 h-4" />
              <span>لوحة المتفوقين (الأوائل)</span>
            </button>
          </div>

          {activeReport === 'student_card' && (
            <div className="flex items-center gap-1.5 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] p-1">
              <button
                type="button"
                onClick={() => setStudentCardMode('preview')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  studentCardMode === 'preview'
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
                  setLiveDesignerConfig(studentCardTemplate);
                  setStudentCardMode('designer');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  studentCardMode === 'designer'
                    ? 'bg-[#C5A15A] dark:bg-[#D69B42] text-white dark:text-black shadow-xs'
                    : 'text-[#8C6B2D] dark:text-[#D69B42] hover:bg-[#C5A15A]/12 dark:hover:bg-[#D69B42]/12'
                }`}
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>محرر تصميم البطاقة</span>
              </button>
            </div>
          )}
        </div>

        {/* Filters */}
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            activeReport === 'student_card'
              ? 'lg:grid-cols-3 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.65fr)_minmax(0,0.9fr)_minmax(0,1.2fr)_minmax(0,0.95fr)]'
              : 'xl:grid-cols-4'
          } gap-3 pt-2`}
        >
          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">العام الدراسي</label>
            <div className="relative">
              <select
                value={effectiveYearId}
                onChange={(e) => setSelectedYearId(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] text-[#1E293B] dark:text-[#FFFFFF] font-bold focus:outline-hidden focus:border-[#2785F5] dark:focus:border-[#00D878] appearance-none cursor-pointer"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>{formatNumeralString(y.name, settings.numeralStyle)}</option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">الصف</label>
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
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))
                  )}
                </select>
                <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2.5 top-2.5 pointer-events-none" />
              </div>
              {activeReport === 'student_card' && (
                <button
                  type="button"
                  onClick={() => setIsAddClassModalOpen(true)}
                  className="h-9 px-2.5 shrink-0 rounded-[10px] bg-[#3156C9]/10 hover:bg-[#3156C9]/18 dark:bg-[#00D878]/10 dark:hover:bg-[#00D878]/20 text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/25 dark:border-[#00D878]/30 font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  title="إضافة صف دراسي جديد وربطه بالعام الدراسي المحدد"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>إضافة صف جديد</span>
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">الشعبة</label>
            <div className="relative">
              {activeReport === 'honor_roll' ? (
                <div className="w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] text-[#3156C9] dark:text-[#00D878] font-bold flex items-center opacity-85 select-none">
                  <span className="truncate">جميع الشُعب مجتمعة (على مستوى الصف)</span>
                </div>
              ) : (
                <>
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
                </>
              )}
            </div>
          </div>

          {activeReport === 'student_card' && (
            <>
              <div>
                <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">اختر الطالب</label>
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
                      sectionStudents.map((s, idx) => {
                        const seq = getStudentCardSectionSequence(studentCardSequenceMap, s) ?? (idx + 1);
                        return (
                          <option key={s.id} value={s.id}>
                            #{formatDisplayNumber(seq, settings.numeralStyle)} - {s.name}{s.status === 'affiliated' ? ' (انتساب)' : ''}
                          </option>
                        );
                      })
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
                      onClick={() => setStudentCardPaperSize(size)}
                      className={`flex-1 h-full rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        studentCardPaperSize === size
                          ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                          : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
                      }`}
                      title={PAPER_SIZE_SPECS[size].label}
                    >
                      {size === 'A5' ? 'A5 (افتراضي)' : 'A4'}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {activeReport === 'master_sheet' && (
            <div>
              <label className="block text-[11px] font-bold text-[#3156C9] dark:text-[#00D878] mb-1">نوع الدرجة للشيت العام</label>
              <div className="relative">
                <select
                  value={masterGradeType}
                  onChange={(e) => setMasterGradeType(e.target.value as 'termYearlyScore' | 'finalScore')}
                  className="w-full h-9 px-3 text-xs bg-[#3156C9]/8 dark:bg-[#00D878]/10 border border-[#3156C9]/35 dark:border-[#00D878]/35 rounded-[10px] text-[#3156C9] dark:text-[#00D878] font-bold focus:outline-hidden focus:border-[#2785F5] dark:focus:border-[#00D878] appearance-none cursor-pointer"
                >
                  <option value="finalScore">الدرجة النهائية</option>
                  <option value="termYearlyScore">السعي السنوي فقط</option>
                </select>
                <ChevronDown className="w-4 h-4 text-[#3156C9] dark:text-[#00D878] absolute left-2.5 top-2.5 pointer-events-none" />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Printable Paper Canvas Area OR Free-Form Student Card Designer */}
      {activeReport === 'student_card' ? (
        studentCardMode === 'designer' ? (
          <StudentCardDesigner
            initialConfig={studentCardTemplate}
            student={targetStudent}
            academicYearName={activeYear?.name}
            className={activeClass?.name}
            sectionName={activeSection?.name}
            adminStudentSequence={targetStudent ? (getStudentCardSectionSequence(studentCardSequenceMap, targetStudent) ?? studentCardSequenceMap[targetStudent.id]) : undefined}
            settings={settings}
            paperSize={studentCardPaperSize}
            orientation={studentCardOrientation}
            onPaperSizeChange={setStudentCardPaperSize}
            onOrientationChange={setStudentCardOrientation}
            classes={availableClasses}
            subjects={classSubjects}
            grades={activeCardGradesSnapshot?.grades}
            evaluation={activeCardGradesSnapshot?.evaluation}
            gradesLoaded={Boolean(activeCardGradesSnapshot)}
            onFetchGrades={handleFetchStudentCardGrades}
            onClearFetchedGrades={handleClearStudentCardGrades}
            finalStatusSummary={activeCardGradesSnapshot?.finalStatusSummary}
            onSaved={(saved) => {
              setStudentCardTemplate(saved);
              setLiveDesignerConfig(saved);
            }}
            onLiveConfigChange={setLiveDesignerConfig}
            onOpenPrintPreview={() => setShowPrintPreview(true)}
            onOpenBatchExport={() => setShowBatchExportModal(true)}
            onExitEditor={() => setStudentCardMode('preview')}
          />
        ) : (
          <div className="flex flex-col items-center gap-3 w-full">
            <div className="no-print w-full max-w-6xl bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[12px] px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
                <span>
                  حجم المعاينة الحالي: {activeStudentCardDims.spec.label} —{' '}
                  {studentCardOrientation === 'landscape' ? 'أفقي' : 'عمودي'}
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
                    onClick={() => setStudentCardOrientation('portrait')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                      studentCardOrientation === 'portrait'
                        ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                        : 'text-[#64748B] dark:text-[#A3A3A3]'
                    }`}
                  >
                    عمودي
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudentCardOrientation('landscape')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                      studentCardOrientation === 'landscape'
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
                  onClick={handleFetchStudentCardGrades}
                  className="px-3.5 py-1.5 rounded-[10px] bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] disabled:opacity-45 text-white dark:text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
                  title="جلب درجات الطالب الفعلية من النظام لعرضها في البطاقة"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  <span>{activeCardGradesSnapshot ? 'تحديد الدرجات (تحديث)' : 'تحديد الدرجات'}</span>
                </button>
                {activeCardGradesSnapshot && (
                  <button
                    type="button"
                    onClick={handleClearStudentCardGrades}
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
                  className="px-3 py-1.5 rounded-[10px] bg-[#0F766E]/12 dark:bg-[#00D878]/10 hover:bg-[#0F766E]/20 dark:hover:bg-[#00D878]/20 disabled:opacity-45 text-[#0F766E] dark:text-[#00D878] border border-[#0F766E]/35 dark:border-[#00D878]/35 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  title="تصدير وطباعة بطاقات جميع الطلاب دفعة واحدة"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>تصدير بطاقات جميع الطلاب</span>
                </button>
                {studentCardTemplate.elements.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setLiveDesignerConfig(studentCardTemplate);
                      setStudentCardMode('designer');
                    }}
                    className="px-3 py-1.5 rounded-[10px] bg-[#C5A15A]/15 dark:bg-[#D69B42]/12 hover:bg-[#C5A15A]/25 dark:hover:bg-[#D69B42]/20 text-[#8C6B2D] dark:text-[#D69B42] border border-[#C5A15A]/40 dark:border-[#D69B42]/35 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    <span>افتح محرر التصميم</span>
                  </button>
                )}
              </div>
            </div>
            <InlineScaledPaperPreview
              paperSize={studentCardPaperSize}
              orientation={studentCardOrientation}
              designMargins={activeCardDesignMargins}
              overflowReport={activeCardOverflowReport}
            >
              {renderPrintableReportDocument()}
            </InlineScaledPaperPreview>
          </div>
        )
      ) : activeReport === 'honor_roll' ? (
        <div className="w-full overflow-x-auto py-2" dir="rtl">
          <div className="mx-auto w-fit">
            {renderPrintableReportDocument()}
          </div>
        </div>
      ) : (
        <div className="bg-white text-slate-950 p-8 md:p-12 rounded-xl shadow-lg border border-slate-200 dark:border-slate-800 max-w-6xl mx-auto w-full printable-card font-sans" dir="rtl">
          {renderPrintableReportDocument()}
        </div>
      )}

      {/* Interactive Print Preview Modal */}
      <PrintPreviewModal
        isOpen={showPrintPreview}
        onClose={() => setShowPrintPreview(false)}
        title={reportTitle}
        subtitle={
          activeReport === 'honor_roll'
            ? `الصف: ${activeClass?.name || '—'} • العام الدراسي: ${activeYear?.name || '—'}`
            : `الصف: ${activeClass?.name || '—'} • الشعبة: ${activeSection?.name || '—'} • العام الدراسي: ${activeYear?.name || '—'}`
        }
        defaultOrientation={activeReport === 'master_sheet' ? 'landscape' : 'portrait'}
        orientation={
          activeReport === 'student_card'
            ? studentCardOrientation
            : activeReport === 'honor_roll'
            ? 'portrait'
            : undefined
        }
        onOrientationChange={activeReport === 'student_card' ? setStudentCardOrientation : undefined}
        defaultPageSize={activeReport === 'student_card' ? 'A5' : 'A4'}
        pageSize={
          activeReport === 'student_card'
            ? studentCardPaperSize
            : activeReport === 'honor_roll'
            ? 'A4'
            : undefined
        }
        onPageSizeChange={activeReport === 'student_card' ? setStudentCardPaperSize : undefined}
        availablePageSizes={activeReport === 'student_card' ? ['A5', 'A4'] : ['A4', 'A5']}
        showPageSizeSelector={activeReport === 'student_card'}
        showOrientationSelector={activeReport !== 'honor_roll'}
        isBatchMultiPage={activeReport === 'honor_roll'}
        customPaddingMm={activeReport === 'student_card' ? activeCardDesignMargins : undefined}
        suggestedFileName={
          activeReport === 'student_card'
            ? `بطاقة_درجات_${targetStudent?.name || 'طالب'}_${activeClass?.name || ''}`
            : activeReport === 'honor_roll'
            ? `لوحة_الشرف_${activeClass?.name || 'الصف'}_${activeYear?.name || ''}`
            : `تقرير_${activeClass?.name || 'الصف'}_شعبة_${activeSection?.name || 'الشعبة'}`
        }
      >
        {activeReport === 'student_card' ? (
          <div className="bg-white text-slate-950 font-sans w-full flex-1 min-h-0 flex flex-col" dir="rtl">
            {renderPrintableReportDocument()}
          </div>
        ) : activeReport === 'honor_roll' ? (
          renderPrintableReportDocument()
        ) : (
          <div className="bg-white text-slate-950 p-6 md:p-8 rounded-lg font-sans w-full" dir="rtl">
            {renderPrintableReportDocument()}
          </div>
        )}
      </PrintPreviewModal>

      {/* Batch Export Settings Modal (Export All Student Cards) */}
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
        paperSize={studentCardPaperSize}
        onPaperSizeChange={setStudentCardPaperSize}
        orientation={studentCardOrientation}
        onOrientationChange={setStudentCardOrientation}
        onGenerateExport={handleGenerateBatchCardsExport}
        adminStudentSequences={studentCardSequenceMap}
      />

      {/* Batch Multi-Page Print / PDF Preview Modal */}
      <PrintPreviewModal
        isOpen={showBatchPrintPreview && Boolean(batchExportSession)}
        onClose={() => setShowBatchPrintPreview(false)}
        title={`تصدير بطاقات الطلاب (${batchExportSession?.entries.length || 0} بطاقة)`}
        subtitle={`الصف: ${activeClass?.name || '—'} • العام الدراسي: ${activeYear?.name || '—'} • ${
          batchExportSession?.refreshGradesBeforeExport
            ? 'تم تحديث وجلب أحدث الدرجات من النظام (قراءة فقط)'
            : 'اعتماد الدرجات المجلوبة مسبقاً فقط دون تحديث إضافي'
        }`}
        defaultOrientation="portrait"
        orientation={studentCardOrientation}
        onOrientationChange={setStudentCardOrientation}
        defaultPageSize="A5"
        pageSize={studentCardPaperSize}
        onPageSizeChange={setStudentCardPaperSize}
        availablePageSizes={['A5', 'A4']}
        showPageSizeSelector={true}
        isBatchMultiPage={true}
        suggestedFileName={`بطاقات_درجات_${activeClass?.name || 'الصف'}_${activeYear?.name || ''}`}
      >
        <div
          className="student-grade-card-batch flex flex-col gap-6 print:gap-0 print:block w-full"
          dir="rtl"
        >
          {(batchExportSession?.entries || []).map((entry, idx) => (
            <div
              key={`${entry.student.classId || ''}-${entry.student.sectionId || ''}-${entry.student.id}-${idx}`}
              style={{
                width: '100%',
                height: `${activeStudentCardDims.heightMm}mm`,
                minHeight: `${activeStudentCardDims.heightMm}mm`,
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
                adminStudentSequence={getStudentCardSectionSequence(studentCardSequenceMap, entry.student) ?? studentCardSequenceMap[entry.student.id]}
                paperSize={studentCardPaperSize}
                orientation={studentCardOrientation}
                templateConfig={
                  studentCardMode === 'designer' ? liveDesignerConfig : studentCardTemplate
                }
                enableSubjectKashida={
                  (studentCardMode === 'designer' ? liveDesignerConfig : studentCardTemplate)?.tableConfig?.subjectKashidaEnabled === true
                }
              />
            </div>
          ))}
        </div>
      </PrintPreviewModal>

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
          className="no-print fixed bottom-6 left-6 z-50 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 border text-sm font-bold bg-[#059669] dark:bg-[#00D878] text-white dark:text-black border-[#10B981]/50 dark:border-[#00D878]"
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
