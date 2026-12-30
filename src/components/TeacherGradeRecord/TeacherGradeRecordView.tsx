import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AcademicYear,
  AdminCardSequenceOrderConfig,
  AppSettings,
  GradeRecord,
  PaperSize,
  SchoolClass,
  Section,
  Student,
  Subject,
  TeacherGradeRecordColumnKey,
  TeacherGradeRecordGradeColumnKey,
  TeacherGradeRecordTemplateConfig,
} from '../../types';
import { buildGradeKey, db } from '../../services/storage';
import { authService } from '../../services/auth';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import { sortStudentsBySectionOrder } from '../../utils/adminSequenceUtils';
import { formatScore, validateScoreInput } from '../../services/calculations';
import { getPaperDimensionsMm, PAPER_SIZE_SPECS } from '../../services/printService';
import {
  formatDisplayNumber,
  formatNumeralString,
} from '../../utils/numberFormat';
import {
  buildTeacherGradeRecordEvaluationMap,
  buildTeacherGradeRecordRow,
  detectTeacherGradeRecordOverflow,
  isLockedTeacherGradeRecordColumn,
  normalizeTeacherGradeRecordDesignMargins,
  normalizeTeacherGradeRecordTemplate,
  paginateTeacherGradeRecordRows,
  resolveTeacherGradeRecordEffectiveRows,
  resolveTeacherGradeRecordTableMetrics,
  setTeacherGradeRecordColumnVisibility,
  showAllTeacherGradeRecordColumns,
  TEACHER_GRADE_RECORD_COLUMNS,
  TeacherGradeRecordPageSlice,
  TeacherGradeRecordRowData,
  TeacherRecordEditableField,
} from '../../utils/teacherGradeRecordUtils';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Columns3,
  Edit3,
  Eye,
  EyeOff,
  Layers,
  Lock,
  PenTool,
  Printer,
  RotateCcw,
  Search,
  Table2,
  X,
} from 'lucide-react';
import { InlineScaledPaperPreview } from '../Common/InlineScaledPaperPreview';
import { PrintPreviewModal } from '../Common/PrintPreviewModal';
import { StudentStatusBadge } from '../Common/StudentStatusBadge';
import { EditConfirmationModal } from '../GradeEntry/EditConfirmationModal';
import { TeacherGradeRecordCanvas } from './TeacherGradeRecordCanvas';
import { TeacherGradeRecordDesigner } from './TeacherGradeRecordDesigner';
import {
  ExportAllTeacherRecordsModal,
  TeacherRecordBatchCandidate,
} from './ExportAllTeacherRecordsModal';

interface TeacherGradeRecordViewProps {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  settings: AppSettings;
}

const TEACHER_RECORD_PAPER_PREFS_KEY = 'school_app_teacher_grade_record_paper_prefs_v1';

const COLUMN_KEY_TO_EDITABLE_FIELD: Partial<
  Record<TeacherGradeRecordColumnKey, TeacherRecordEditableField>
> = {
  term1: 'term1Score',
  midterm: 'midtermScore',
  term2: 'term2Score',
  finalExam: 'finalExamScore',
};

function loadSavedPaperPrefs(): {
  paperSize: PaperSize;
  orientation: 'portrait' | 'landscape';
} {
  try {
    const raw = localStorage.getItem(TEACHER_RECORD_PAPER_PREFS_KEY);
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

interface PendingConfirmation {
  student: Student;
  field: TeacherRecordEditableField;
  fieldArabic: string;
  currentValue: number | null;
}

interface BatchExportPageEntry {
  id: string;
  sectionName: string;
  subjectName: string;
  maxScore: number;
  totalStudentCount: number;
  pageSlice: TeacherGradeRecordPageSlice<TeacherGradeRecordRowData>;
}

interface BatchExportSession {
  pages: BatchExportPageEntry[];
  recordCount: number;
  includeGrades: boolean;
}

export const TeacherGradeRecordView: React.FC<TeacherGradeRecordViewProps> = ({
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

  const availableClasses = useMemo(() => {
    return filterClassesByAcademicYear(classes, selectedYearId, currentYear?.id);
  }, [classes, selectedYearId, currentYear?.id]);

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

  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    availableSections[0]?.id || ''
  );

  useEffect(() => {
    if (availableSections.length === 0) {
      if (selectedSectionId !== '') setSelectedSectionId('');
    } else if (availableSections.length === 1) {
      setSelectedSectionId(availableSections[0].id);
    } else if (!availableSections.some((s) => s.id === selectedSectionId)) {
      setSelectedSectionId(availableSections[0].id);
    }
  }, [availableSections, selectedSectionId]);

  const classSubjects = useMemo(
    () =>
      subjects
        .filter((sub) => sub.classId === selectedClassId)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [subjects, selectedClassId]
  );

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(classSubjects[0]?.id || '');

  useEffect(() => {
    if (classSubjects.length > 0) {
      if (!classSubjects.some((sub) => sub.id === selectedSubjectId)) {
        setSelectedSubjectId(classSubjects[0].id);
      }
    } else if (selectedSubjectId !== '') {
      setSelectedSubjectId('');
    }
  }, [classSubjects, selectedSubjectId]);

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

  const activeYear = academicYears.find((y) => y.id === selectedYearId);
  const activeClass = classes.find((c) => c.id === selectedClassId);
  const activeSection = sections.find((s) => s.id === selectedSectionId);
  const activeSubject = classSubjects.find((sub) => sub.id === selectedSubjectId);
  const isFinalClass = activeClass?.classType === 'final';
  const maxScore = activeSubject?.maxScore || settings.maxScoreDefault || 100;

  const initialPaperPrefs = useMemo(() => loadSavedPaperPrefs(), []);
  const [paperSize, setPaperSize] = useState<PaperSize>(initialPaperPrefs.paperSize);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(
    initialPaperPrefs.orientation
  );
  const [viewMode, setViewMode] = useState<'ledger' | 'preview' | 'designer'>('ledger');
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;

  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [showBatchExportModal, setShowBatchExportModal] = useState(false);
  const [showBatchPrintPreview, setShowBatchPrintPreview] = useState(false);
  const [batchExportSession, setBatchExportSession] = useState<BatchExportSession | null>(null);
  const [gradesLoaded, setGradesLoaded] = useState<boolean>(true);
  const [previewPageIndex, setPreviewPageIndex] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState('');

  // Teacher Grade Record Custom Template Config (isolated from AdminGradeCardView)
  const [templateConfig, setTemplateConfig] = useState<TeacherGradeRecordTemplateConfig>(() =>
    db.getTeacherGradeRecordTemplate()
  );
  const [liveDesignerConfig, setLiveDesignerConfig] = useState<TeacherGradeRecordTemplateConfig>(
    () => db.getTeacherGradeRecordTemplate()
  );

  useEffect(() => {
    const unsub = db.subscribe(() => {
      const latest = db.getTeacherGradeRecordTemplate();
      setTemplateConfig(latest);
      if (viewModeRef.current !== 'designer') {
        setLiveDesignerConfig(latest);
      }
    });
    return () => {
      unsub();
    };
  }, []);

  const activeTemplateConfig = useMemo(
    () => normalizeTeacherGradeRecordTemplate(viewMode === 'designer' ? liveDesignerConfig : templateConfig),
    [viewMode, liveDesignerConfig, templateConfig]
  );

  const activeDesignMargins = useMemo(
    () => normalizeTeacherGradeRecordDesignMargins(activeTemplateConfig.designMarginsMm),
    [activeTemplateConfig.designMarginsMm]
  );

  const activeTableMetrics = useMemo(
    () => resolveTeacherGradeRecordTableMetrics(activeTemplateConfig, paperSize, orientation),
    [activeTemplateConfig, paperSize, orientation]
  );

  const visibleColumns = activeTableMetrics.visibleColumns;
  const visibleColumnKeys = useMemo(
    () => new Set<TeacherGradeRecordColumnKey>(visibleColumns.map((c) => c.key)),
    [visibleColumns]
  );

  const visibleEditableFields = useMemo(() => {
    const list: TeacherRecordEditableField[] = [];
    for (const col of visibleColumns) {
      const mapped = COLUMN_KEY_TO_EDITABLE_FIELD[col.key];
      if (mapped) list.push(mapped);
    }
    return list;
  }, [visibleColumns]);

  const hiddenGradeColumnsCount = useMemo(
    () =>
      activeTableMetrics.allColumns.filter(
        (c) => !isLockedTeacherGradeRecordColumn(c.key) && !c.visible
      ).length,
    [activeTableMetrics.allColumns]
  );

  const handleToggleGradeColumn = useCallback(
    (colKey: TeacherGradeRecordGradeColumnKey) => {
      const targetCol = activeTableMetrics.allColumns.find((c) => c.key === colKey);
      const currentlyVisible = targetCol ? targetCol.visible !== false : true;
      const next = setTeacherGradeRecordColumnVisibility(
        activeTemplateConfig,
        colKey,
        !currentlyVisible
      );
      setTemplateConfig(next);
      setLiveDesignerConfig(next);
      db.saveTeacherGradeRecordTemplate(next);
    },
    [activeTableMetrics.allColumns, activeTemplateConfig]
  );

  const handleShowAllColumns = useCallback(() => {
    const next = showAllTeacherGradeRecordColumns(activeTemplateConfig);
    setTemplateConfig(next);
    setLiveDesignerConfig(next);
    db.saveTeacherGradeRecordTemplate(next);
  }, [activeTemplateConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(
        TEACHER_RECORD_PAPER_PREFS_KEY,
        JSON.stringify({ paperSize, orientation })
      );
    } catch {
      // ignore storage write error
    }
  }, [paperSize, orientation]);

  const currentRole = authService.getCurrentSession()?.user.role || 'user';
  const isReadOnly = currentRole === 'user';

  const decisionSettings = useMemo(() => {
    return selectedYearId ? db.getDecisionSettings(selectedYearId) : null;
  }, [selectedYearId]);

  const exemptionSettings = useMemo(() => {
    return selectedYearId ? db.getExemptionSettings(selectedYearId) : undefined;
  }, [selectedYearId]);

  const decisionGrants = db.getDecisionGrants();

  const evaluationsByStudentId = useMemo(() => {
    return buildTeacherGradeRecordEvaluationMap({
      students: sectionStudents,
      academicYearId: selectedYearId,
      classId: selectedClassId,
      sectionId: selectedSectionId,
      classSubjects,
      grades,
      decisionSettings,
      roundingRule: settings.roundingRule,
      decisionGrants,
      exemptionSettings,
      isFinalClass,
      buildGradeKeyFn: buildGradeKey,
    });
  }, [
    sectionStudents,
    selectedYearId,
    selectedClassId,
    selectedSectionId,
    classSubjects,
    grades,
    decisionSettings,
    settings.roundingRule,
    decisionGrants,
    exemptionSettings,
    isFinalClass,
  ]);

  const allRows: TeacherGradeRecordRowData[] = useMemo(() => {
    if (!selectedSubjectId) return [];
    return sectionStudents.map((student, idx) => {
      const gradeKey = buildGradeKey(
        selectedYearId,
        selectedClassId,
        selectedSectionId,
        selectedSubjectId,
        student.id
      );
      const r1GrantKey = `${selectedYearId}_${selectedClassId}_${selectedSectionId}_${student.id}_${selectedSubjectId}_round1`;
      return buildTeacherGradeRecordRow({
        student,
        index: idx + 1,
        subjectId: selectedSubjectId,
        gradeRecord: grades[gradeKey],
        evaluation: evaluationsByStudentId[student.id],
        roundingRule: settings.roundingRule,
        isFinalClass,
        decisionGrant: decisionGrants[r1GrantKey],
        schoolClass: activeClass,
      });
    });
  }, [
    sectionStudents,
    selectedYearId,
    selectedClassId,
    selectedSectionId,
    selectedSubjectId,
    grades,
    evaluationsByStudentId,
    settings.roundingRule,
    isFinalClass,
    decisionGrants,
    activeClass,
  ]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allRows;
    return allRows.filter((row) => row.student.name.toLowerCase().includes(q));
  }, [allRows, searchQuery]);

  const rowsScopeKey = `${selectedYearId}__${selectedClassId}__${selectedSectionId}`;

  const effectivePrintRows = useMemo(
    () =>
      resolveTeacherGradeRecordEffectiveRows(
        allRows,
        activeTemplateConfig,
        rowsScopeKey
      ),
    [allRows, activeTemplateConfig, rowsScopeKey]
  );

  // Pagination & overflow for Preview & Print
  const paginatedSlices = useMemo(
    () =>
      paginateTeacherGradeRecordRows(
        effectivePrintRows,
        activeTemplateConfig,
        activeTableMetrics
      ),
    [effectivePrintRows, activeTemplateConfig, activeTableMetrics]
  );

  useEffect(() => {
    if (previewPageIndex >= paginatedSlices.length) {
      setPreviewPageIndex(Math.max(0, paginatedSlices.length - 1));
    }
  }, [previewPageIndex, paginatedSlices.length]);

  const activePageSlice = paginatedSlices[previewPageIndex] || paginatedSlices[0];

  const activeOverflowReport = useMemo(
    () =>
      detectTeacherGradeRecordOverflow(
        activeTemplateConfig,
        paperSize,
        orientation
      ),
    [activeTemplateConfig, paperSize, orientation]
  );

  // Batch export candidates across sections × subjects of the selected class
  const batchCandidates: TeacherRecordBatchCandidate[] = useMemo(() => {
    const sectionPool: Array<{ id: string; name: string }> =
      availableSections.length > 0
        ? availableSections.map((s) => ({ id: s.id, name: s.name }))
        : [{ id: '', name: 'عام' }];

    const list: TeacherRecordBatchCandidate[] = [];
    for (const sec of sectionPool) {
      const secStudents = students.filter(
        (s) =>
          s.classId === selectedClassId &&
          (s.sectionId || '') === sec.id &&
          s.academicYearId === selectedYearId
      );
      for (const subj of classSubjects) {
        let enteredCount = 0;
        for (const stu of secStudents) {
          const gKey = buildGradeKey(
            selectedYearId,
            selectedClassId,
            sec.id,
            subj.id,
            stu.id
          );
          const rec = grades[gKey];
          if (
            rec &&
            (rec.term1Score !== null ||
              rec.midtermScore !== null ||
              rec.term2Score !== null ||
              rec.finalExamScore !== null)
          ) {
            enteredCount += 1;
          }
        }
        list.push({
          id: `${sec.id || 'none'}__${subj.id}`,
          sectionId: sec.id,
          sectionName: sec.name,
          subject: subj,
          studentCount: secStudents.length,
          enteredCount,
        });
      }
    }
    return list;
  }, [availableSections, students, selectedClassId, selectedYearId, classSubjects, grades]);

  const handleGenerateBatchExport = useCallback(
    ({
      selectedItems,
      includeGrades,
    }: {
      selectedItems: TeacherRecordBatchCandidate[];
      includeGrades: boolean;
    }) => {
      const pages: BatchExportPageEntry[] = [];

      // Group evaluation maps per section to avoid duplicate evaluation work
      const evalCacheBySection: Record<
        string,
        ReturnType<typeof buildTeacherGradeRecordEvaluationMap>
      > = {};

      for (const item of selectedItems) {
        const secStudents = sortStudentsBySectionOrder(
          students.filter(
            (s) =>
              s.classId === selectedClassId &&
              (s.sectionId || '') === item.sectionId &&
              s.academicYearId === selectedYearId
          ),
          adminSequenceOrderConfig,
          selectedClassId,
          item.sectionId
        );

        const cacheKey = item.sectionId || '__none__';
        if (!evalCacheBySection[cacheKey]) {
          evalCacheBySection[cacheKey] = buildTeacherGradeRecordEvaluationMap({
            students: secStudents,
            academicYearId: selectedYearId,
            classId: selectedClassId,
            sectionId: item.sectionId,
            classSubjects,
            grades,
            decisionSettings,
            roundingRule: settings.roundingRule,
            decisionGrants,
            exemptionSettings,
            isFinalClass,
            buildGradeKeyFn: buildGradeKey,
          });
        }
        const secEvalMap = evalCacheBySection[cacheKey];

        const itemRows: TeacherGradeRecordRowData[] = secStudents.map((stu, idx) => {
          const gKey = buildGradeKey(
            selectedYearId,
            selectedClassId,
            item.sectionId,
            item.subject.id,
            stu.id
          );
          const r1GrantKey = `${selectedYearId}_${selectedClassId}_${item.sectionId}_${stu.id}_${item.subject.id}_round1`;
          return buildTeacherGradeRecordRow({
            student: stu,
            index: idx + 1,
            subjectId: item.subject.id,
            gradeRecord: grades[gKey],
            evaluation: secEvalMap[stu.id],
            roundingRule: settings.roundingRule,
            isFinalClass,
            decisionGrant: decisionGrants[r1GrantKey],
            schoolClass: activeClass,
          });
        });

        const itemScopeKey = `${selectedYearId}__${selectedClassId}__${item.sectionId}`;
        const effectiveItemRows = resolveTeacherGradeRecordEffectiveRows(
          itemRows,
          activeTemplateConfig,
          itemScopeKey
        );

        const itemSlices = paginateTeacherGradeRecordRows(
          effectiveItemRows,
          activeTemplateConfig,
          activeTableMetrics
        );

        itemSlices.forEach((slice, sIdx) => {
          pages.push({
            id: `${item.id}__p${sIdx}`,
            sectionName: availableSections.length > 0 ? item.sectionName : '',
            subjectName: item.subject.name,
            maxScore: item.subject.maxScore || settings.maxScoreDefault || 100,
            totalStudentCount: effectiveItemRows.length,
            pageSlice: slice,
          });
        });
      }

      setBatchExportSession({
        pages,
        recordCount: selectedItems.length,
        includeGrades,
      });
      setShowBatchExportModal(false);
      setShowBatchPrintPreview(true);
    },
    [
      students,
      adminSequenceOrderConfig,
      selectedClassId,
      selectedYearId,
      classSubjects,
      grades,
      decisionSettings,
      settings.roundingRule,
      settings.maxScoreDefault,
      decisionGrants,
      exemptionSettings,
      isFinalClass,
      activeClass,
      activeTemplateConfig,
      activeTableMetrics,
      availableSections.length,
    ]
  );

  // Inline Editing State
  const [activeCell, setActiveCell] = useState<{
    rowIndex: number;
    field: TeacherRecordEditableField;
  } | null>(null);
  const [inputValue, setInputValue] = useState<string>('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [savedCellFlash, setSavedCellFlash] = useState<{
    studentId: string;
    field: TeacherRecordEditableField;
  } | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const isSavingRef = useRef<boolean>(false);
  const indexHeaderRef = useRef<HTMLTableCellElement>(null);
  const [stickyIndexWidth, setStickyIndexWidth] = useState<number>(48);

  useLayoutEffect(() => {
    const el = indexHeaderRef.current;
    if (!el) return;
    const updateWidth = () => {
      const width = el.getBoundingClientRect().width;
      if (width > 0) setStickyIndexWidth(width);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, [
    viewMode,
    filteredRows.length,
    visibleColumns.length,
    activeTableMetrics.columnWidthsPercent.index,
    activeTableMetrics.totalRequestedWidthMm,
  ]);

  useEffect(() => {
    setActiveCell(null);
    setInputError(null);
    setInputValue('');
  }, [selectedYearId, selectedClassId, selectedSectionId, selectedSubjectId]);

  useEffect(() => {
    if (activeCell && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [activeCell]);

  const getFieldArabic = useCallback(
    (field: TeacherRecordEditableField): string => {
      switch (field) {
        case 'term1Score':
          return 'معدل الفصل الأول';
        case 'midtermScore':
          return 'درجة نصف السنة';
        case 'term2Score':
          return 'معدل الفصل الثاني';
        case 'finalExamScore':
          return isFinalClass ? 'درجة الامتحان الوزاري' : 'درجة الامتحان النهائي';
      }
    },
    [isFinalClass]
  );

  const isCellLocked = (row: TeacherGradeRecordRowData, field: TeacherRecordEditableField) => {
    if (field === 'finalExamScore') {
      return row.isGeneralExempt || row.isIndividualExempt;
    }
    return false;
  };

  const startEditing = useCallback(
    (
      rowIndex: number,
      field: TeacherRecordEditableField,
      forceBypassConfirmation = false
    ) => {
      if (isReadOnly) return;
      const row = filteredRows[rowIndex];
      if (!row || isCellLocked(row, field)) return;

      const currentValue = row[field];
      if (
        !forceBypassConfirmation &&
        settings.confirmPreviousTermEdits &&
        currentValue !== null
      ) {
        setPendingConfirmation({
          student: row.student,
          field,
          fieldArabic: getFieldArabic(field),
          currentValue,
        });
        return;
      }

      setActiveCell({ rowIndex, field });
      setInputValue(currentValue !== null && currentValue !== undefined ? String(currentValue) : '');
      setInputError(null);
    },
    [filteredRows, getFieldArabic, isReadOnly, settings.confirmPreviousTermEdits]
  );

  const handleSaveCell = async (
    moveTo: 'next' | 'prev' | 'tab' | 'none' = 'none',
    overrideValue?: string
  ): Promise<boolean> => {
    if (isReadOnly || !activeCell || isSavingRef.current || !selectedSubjectId) return false;
    isSavingRef.current = true;

    try {
      const row = filteredRows[activeCell.rowIndex];
      if (!row) return false;

      const field = activeCell.field;
      const valueToSave = overrideValue !== undefined ? overrideValue : inputValue;
      const validation = validateScoreInput(valueToSave, maxScore);
      if (!validation.isValid) {
        setInputError(validation.error || 'درجة غير صالحة');
        return false;
      }

      const result = await db.saveGradeField(
        selectedYearId,
        selectedClassId,
        selectedSectionId,
        selectedSubjectId,
        row.student.id,
        field,
        getFieldArabic(field),
        validation.value
      );

      if (!result.success) {
        setInputError(result.error || 'فشل حفظ الدرجة');
        return false;
      }

      setSavedCellFlash({ studentId: row.student.id, field });
      setTimeout(() => setSavedCellFlash(null), 1100);
      setInputError(null);

      if (moveTo === 'next') {
        const nextRow = activeCell.rowIndex + 1;
        if (nextRow < filteredRows.length && !isCellLocked(filteredRows[nextRow], field)) {
          startEditing(nextRow, field, true);
        } else {
          setActiveCell(null);
        }
      } else if (moveTo === 'tab' || moveTo === 'prev') {
        const fieldsToTraverse = visibleEditableFields;
        if (fieldsToTraverse.length === 0) {
          setActiveCell(null);
          return true;
        }
        const fieldIdx = fieldsToTraverse.indexOf(field);
        const effectiveFieldIdx = fieldIdx === -1 ? 0 : fieldIdx;
        const direction = moveTo === 'tab' ? 1 : -1;
        const total = filteredRows.length * fieldsToTraverse.length;
        const currentFlat = activeCell.rowIndex * fieldsToTraverse.length + effectiveFieldIdx;

        let target: { rowIndex: number; field: TeacherRecordEditableField } | null = null;
        for (let idx = currentFlat + direction; idx >= 0 && idx < total; idx += direction) {
          const rIdx = Math.floor(idx / fieldsToTraverse.length);
          const fld = fieldsToTraverse[idx % fieldsToTraverse.length];
          const candidate = filteredRows[rIdx];
          if (!candidate || isCellLocked(candidate, fld)) continue;
          target = { rowIndex: rIdx, field: fld };
          break;
        }

        if (target) {
          startEditing(target.rowIndex, target.field, true);
        } else {
          setActiveCell(null);
        }
      } else {
        setActiveCell(null);
      }

      return true;
    } finally {
      isSavingRef.current = false;
    }
  };

  const handleKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      await handleSaveCell('next');
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setActiveCell(null);
      setInputError(null);
      setInputValue('');
      return;
    }

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!activeCell) return;
      const direction = e.key === 'ArrowDown' ? 1 : -1;
      const nextRow = activeCell.rowIndex + direction;
      const currentVal = inputValue;
      const saved = await handleSaveCell('none', currentVal);
      if (saved && nextRow >= 0 && nextRow < filteredRows.length) {
        if (!isCellLocked(filteredRows[nextRow], activeCell.field)) {
          startEditing(nextRow, activeCell.field, true);
        } else {
          setActiveCell(null);
        }
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      await handleSaveCell(e.shiftKey ? 'prev' : 'tab');
    }
  };

  const activeDims = getPaperDimensionsMm(paperSize, orientation === 'landscape');

  const renderInteractiveEditableCell = (
    row: TeacherGradeRecordRowData,
    rowIndex: number,
    field: TeacherRecordEditableField
  ) => {
    const score = row[field];
    const isEditing = activeCell?.rowIndex === rowIndex && activeCell?.field === field;
    const isSaved = savedCellFlash?.studentId === row.student.id && savedCellFlash?.field === field;

    if (field === 'finalExamScore' && (row.isGeneralExempt || row.isIndividualExempt)) {
      return (
        <td
          key={field}
          className={`p-2 text-center text-xs border-b border-l border-[#DCE3ED] dark:border-[#242424] select-none cursor-not-allowed ${
            row.isGeneralExempt
              ? 'bg-[#10B981]/10 dark:bg-[#00D878]/10 text-[#059669] dark:text-[#00D878]'
              : 'bg-[#2785F5]/10 dark:bg-[#D69B42]/10 text-[#3156C9] dark:text-[#D69B42]'
          }`}
          title={row.isGeneralExempt ? 'معفى عام من الامتحان النهائي' : 'معفى فردياً في هذه المادة'}
        >
          <div className="flex items-center justify-center gap-1 font-bold">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>{row.isGeneralExempt ? 'إعفاء عام' : 'معفى'}</span>
          </div>
        </td>
      );
    }

    if (isEditing) {
      return (
        <td
          key={field}
          className="p-1 bg-[#2785F5]/10 dark:bg-[#00D878]/10 ring-2 ring-[#2785F5] dark:ring-[#00D878] relative z-[15] border-b border-l border-[#DCE3ED] dark:border-[#242424]"
        >
          <div className="relative">
            <input
              ref={inputRef}
              type="text"
              readOnly={isReadOnly}
              disabled={isReadOnly}
              value={inputValue}
              onChange={(e) => {
                if (isReadOnly) return;
                setInputValue(e.target.value);
                if (inputError) setInputError(null);
              }}
              onKeyDown={handleKeyDown}
              onBlur={async () => {
                if (!isSavingRef.current) {
                  await handleSaveCell('none');
                }
              }}
              className="w-full h-9 px-1 text-center font-mono tabular-nums text-sm font-bold bg-white dark:bg-[#080808] border border-[#2785F5] dark:border-[#00D878] rounded-lg text-[#1E293B] dark:text-[#FFFFFF] focus:outline-hidden"
              placeholder={`0 - ${maxScore}`}
              dir="ltr"
            />
            {inputError && (
              <div className="absolute top-full right-0 mt-1 z-30 bg-[#E35D6A]/15 backdrop-blur-xs text-[#C83D4B] dark:text-[#E35D6A] text-xs px-2.5 py-1.5 rounded-lg border border-[#E35D6A]/40 shadow-xl whitespace-nowrap flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{inputError}</span>
              </div>
            )}
          </div>
        </td>
      );
    }

    const isEmpty = score === null || score === undefined;

    return (
      <td
        key={field}
        onClick={() => startEditing(rowIndex, field)}
        className={`relative p-1.5 text-center font-mono tabular-nums text-sm border-b border-l border-[#DCE3ED] dark:border-[#242424] transition-colors select-none group overflow-hidden ${
          isReadOnly ? 'cursor-default' : 'cursor-pointer'
        } ${
          isEmpty
            ? 'bg-[#F8FAFC] dark:bg-[#080808] text-[#64748B] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515]'
            : 'bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] font-bold hover:bg-[#3156C9]/[0.06] dark:hover:bg-[#151515]'
        }`}
        title={isReadOnly ? undefined : `انقر لإدخال أو تعديل (${getFieldArabic(field)})`}
      >
        <div className="flex items-center justify-center gap-1 min-w-0">
          {isSaved ? (
            <span className="flex items-center gap-1 text-[#059669] dark:text-[#00D878] text-xs font-bold truncate">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{formatScore(score, settings.numeralStyle)}</span>
            </span>
          ) : isEmpty ? (
            <span className="text-xs font-sans text-[#94A3B8] dark:text-[#A3A3A3]">—</span>
          ) : (
            <span className="text-sm font-extrabold truncate">{formatScore(score, settings.numeralStyle)}</span>
          )}
          {!isReadOnly && (
            <Edit3 className="w-3 h-3 text-[#3156C9] dark:text-[#00D878] opacity-0 group-hover:opacity-100 transition-opacity absolute left-1 top-1/2 -translate-y-1/2 pointer-events-none" />
          )}
        </div>
      </td>
    );
  };

  const renderInteractiveComputedCell = (
    score: number | null,
    keySuffix: string,
    options?: {
      isGeneralExempt?: boolean;
      isIndividualExempt?: boolean;
      isDecisionGranted?: boolean;
      rawScore?: number | null;
    }
  ) => {
    if (options?.isGeneralExempt) {
      return (
        <td
          key={keySuffix}
          className="p-2 text-center font-sans text-xs font-bold border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#10B981]/10 dark:bg-[#00D878]/10 text-[#059669] dark:text-[#00D878]"
        >
          إعفاء عام
        </td>
      );
    }

    if (options?.isIndividualExempt) {
      return (
        <td
          key={keySuffix}
          className="p-2 text-center font-sans text-xs font-bold border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#2785F5]/10 dark:bg-[#D69B42]/10 text-[#3156C9] dark:text-[#D69B42]"
        >
          معفى
        </td>
      );
    }

    const isMissing = score === null || score === undefined;
    const toneClass = isMissing
      ? 'bg-[#F8FAFC] dark:bg-[#080808] text-[#64748B] dark:text-[#A3A3A3]'
      : score >= settings.passScoreDefault
      ? 'bg-[#10B981]/10 dark:bg-[#00D878]/10 text-[#059669] dark:text-[#00D878]'
      : 'bg-[#E35D6A]/10 text-[#C83D4B] dark:text-[#E35D6A]';

    return (
      <td
        key={keySuffix}
        className={`p-1.5 text-center font-mono tabular-nums text-sm font-extrabold border-b border-l border-[#DCE3ED] dark:border-[#242424] overflow-hidden ${toneClass}`}
        title={
          options?.isDecisionGranted && options.rawScore !== null && options.rawScore !== undefined
            ? `بعد القرار (الأصلية: ${formatDisplayNumber(options.rawScore, settings.numeralStyle)})`
            : undefined
        }
      >
        {isMissing ? (
          <span className="text-xs font-sans">—</span>
        ) : options?.isDecisionGranted &&
          options.rawScore !== null &&
          options.rawScore !== undefined ? (
          <div className="relative w-full h-full flex items-center justify-center min-h-[24px]">
            <span>{formatDisplayNumber(score, settings.numeralStyle)}</span>
            <span
              className="absolute text-[9px] text-[#C83D4B] dark:text-[#E35D6A] font-bold leading-none bg-white dark:bg-[#0D0D0D] border border-[#E35D6A]/35 px-1 rounded"
              style={{ right: '4px', bottom: '1px' }}
            >
              {formatDisplayNumber(options.rawScore, settings.numeralStyle)}
            </span>
          </div>
        ) : (
          <span>{formatDisplayNumber(score, settings.numeralStyle)}</span>
        )}
      </td>
    );
  };

  // Column visibility quick toggle bar (used in both ledger & preview modes)
  const renderColumnVisibilityBar = () => {
    const gradeColumns = activeTableMetrics.allColumns.filter(
      (col) => !isLockedTeacherGradeRecordColumn(col.key)
    );
    const lockedColumns = activeTableMetrics.allColumns.filter((col) =>
      isLockedTeacherGradeRecordColumn(col.key)
    );

    return (
      <div className="no-print bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[12px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-[#1E293B] dark:text-[#FFFFFF]">
            <Columns3 className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
            <span>أعمدة الدرجات الظاهرة:</span>
          </span>

          {/* Locked reference badges */}
          {lockedColumns.map((col) => (
            <span
              key={col.key}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#EDF1F7] dark:bg-[#151515] border border-[#DCE3ED] dark:border-[#242424] text-[10px] font-bold text-[#475569] dark:text-[#A3A3A3]"
              title="عمود أساسي ثابت لا يمكن إخفاؤه"
            >
              <Lock className="w-2.5 h-2.5 text-[#64748B] dark:text-[#A3A3A3]" />
              <span>{col.label}</span>
            </span>
          ))}

          {/* Toggleable grade column buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            {gradeColumns.map((col) => {
              const isVisible = col.visible !== false;
              const colKey = col.key as TeacherGradeRecordGradeColumnKey;
              return (
                <button
                  key={col.key}
                  type="button"
                  onClick={() => handleToggleGradeColumn(colKey)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                    isVisible
                      ? 'bg-[#3156C9]/10 dark:bg-[#00D878]/10 border-[#3156C9]/35 dark:border-[#00D878]/40 text-[#3156C9] dark:text-[#00D878]'
                      : 'bg-white dark:bg-[#0D0D0D] border-[#DCE3ED] dark:border-[#242424] text-[#64748B] dark:text-[#A3A3A3] line-through opacity-75 hover:opacity-100'
                  }`}
                  title={
                    isVisible
                      ? `انقر لإخفاء عمود (${col.label}) — تبقى الدرجات محفوظة`
                      : `انقر لإظهار عمود (${col.label})`
                  }
                >
                  {isVisible ? (
                    <Eye className="w-3 h-3 shrink-0" />
                  ) : (
                    <EyeOff className="w-3 h-3 shrink-0" />
                  )}
                  <span>{col.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {hiddenGradeColumnsCount > 0 && (
          <button
            type="button"
            onClick={handleShowAllColumns}
            className="px-2.5 py-1 rounded-lg bg-[#0F766E]/10 dark:bg-[#00D878]/10 hover:bg-[#0F766E]/20 dark:hover:bg-[#00D878]/20 text-[#0F766E] dark:text-[#00D878] border border-[#0F766E]/30 dark:border-[#00D878]/35 text-[11px] font-bold cursor-pointer transition-colors shrink-0"
          >
            إظهار كافة الأعمدة ({formatDisplayNumber(activeTableMetrics.allColumns.length, settings.numeralStyle)})
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-6 pb-16">
      {/* Header & Filter Card (mirrors AdminGradeCardView pattern) */}
      <div className="no-print bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] p-5 rounded-[14px] shadow-xs flex flex-col gap-4 app-card-surface">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
              <ClipboardList className="w-6 h-6 text-[#3156C9] dark:text-[#00D878]" />
              سجل درجات المدرسين
            </h1>
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1">
              سجل رصد وتخصيص ومعاينة وطباعة درجات الطلبة مع التحكم الكامل بالتصميم والأعمدة الظاهرة
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={batchCandidates.length === 0}
              onClick={() => setShowBatchExportModal(true)}
              className="px-4 py-2.5 rounded-[10px] bg-[#0F766E]/12 dark:bg-[#00D878]/10 hover:bg-[#0F766E]/20 dark:hover:bg-[#00D878]/20 disabled:opacity-45 text-[#0F766E] dark:text-[#00D878] border border-[#0F766E]/35 dark:border-[#00D878]/35 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              <span>تصدير شُعب ومواد متعددة</span>
            </button>

            <button
              type="button"
              disabled={!activeSubject}
              onClick={() => setShowPrintPreview(true)}
              className="px-4 py-2.5 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] disabled:opacity-45 text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] hover:border-[#2785F5]/60 dark:hover:border-[#00D878]/50 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Eye className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
              <span>معاينة للطباعة</span>
            </button>

            <button
              type="button"
              disabled={!activeSubject}
              onClick={() => setShowPrintPreview(true)}
              className="px-5 py-2.5 rounded-[10px] bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] disabled:opacity-45 text-white dark:text-black font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة السجل</span>
            </button>
          </div>
        </div>

        {/* Mode Switcher Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DCE3ED] dark:border-[#242424]">
          <div className="flex items-center gap-2 text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
            <span>وضع العمل في سجل درجات المدرسين:</span>
            {isReadOnly && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#A78BFA]/15 text-[#7C3AED] dark:text-[#C4B5FD] border border-[#A78BFA]/30 text-[11px]">
                <Lock className="w-3 h-3" />
                وضع القراءة فقط
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] p-1">
            <button
              type="button"
              onClick={() => setViewMode('ledger')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                viewMode === 'ledger'
                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                  : 'text-[#475569] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>جدول الرصد والتحرير</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                viewMode === 'preview'
                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                  : 'text-[#475569] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>معاينة الورقة للطباعة</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLiveDesignerConfig(templateConfig);
                setViewMode('designer');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                viewMode === 'designer'
                  ? 'bg-[#C5A15A] dark:bg-[#D69B42] text-white dark:text-black shadow-xs'
                  : 'text-[#8C6B2D] dark:text-[#D69B42] hover:bg-[#C5A15A]/12 dark:hover:bg-[#D69B42]/12'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>محرر وتخصيص السجل</span>
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 pt-2">
          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              العام الدراسي
            </label>
            <div className="relative">
              <select
                value={selectedYearId}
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
            <div className="relative">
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
              المادة الدراسية
            </label>
            <div className="relative">
              <select
                value={selectedSubjectId}
                disabled={classSubjects.length === 0}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] text-[#1E293B] dark:text-[#FFFFFF] font-bold focus:outline-hidden focus:border-[#2785F5] dark:focus:border-[#00D878] appearance-none cursor-pointer disabled:opacity-60"
              >
                {classSubjects.length === 0 ? (
                  <option value="">(لا توجد مواد لهذا الصف)</option>
                ) : (
                  classSubjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name}
                    </option>
                  ))
                )}
              </select>
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#3156C9] dark:text-[#00D878] mb-1">
              حجم ورق السجل
            </label>
            <div className="flex items-center gap-1.5 h-9 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] p-1">
              {(['A5', 'A4'] as PaperSize[]).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setPaperSize(size)}
                  className={`flex-1 h-full rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    paperSize === size
                      ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                      : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
                  }`}
                  title={PAPER_SIZE_SPECS[size].label}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              اتجاه الورقة
            </label>
            <div className="flex items-center gap-1.5 h-9 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] p-1">
              <button
                type="button"
                onClick={() => setOrientation('landscape')}
                className={`flex-1 h-full rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  orientation === 'landscape'
                    ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                    : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
                }`}
              >
                أفقي
              </button>
              <button
                type="button"
                onClick={() => setOrientation('portrait')}
                className={`flex-1 h-full rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  orientation === 'portrait'
                    ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                    : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
                }`}
              >
                عمودي
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      {viewMode === 'designer' ? (
        <TeacherGradeRecordDesigner
          initialConfig={templateConfig}
          rows={allRows}
          rowsScopeKey={rowsScopeKey}
          academicYearName={activeYear?.name}
          className={activeClass?.name}
          sectionName={activeSection?.name}
          subjectName={activeSubject?.name}
          maxScore={maxScore}
          settings={settings}
          paperSize={paperSize}
          orientation={orientation}
          onPaperSizeChange={setPaperSize}
          onOrientationChange={setOrientation}
          gradesLoaded={gradesLoaded}
          onToggleGradesLoaded={setGradesLoaded}
          onSaved={(saved) => {
            setTemplateConfig(saved);
            setLiveDesignerConfig(saved);
          }}
          onLiveConfigChange={setLiveDesignerConfig}
          onOpenPrintPreview={() => setShowPrintPreview(true)}
          onOpenBatchExport={() => setShowBatchExportModal(true)}
          onExitEditor={() => setViewMode('preview')}
        />
      ) : viewMode === 'preview' ? (
        <div className="flex flex-col items-center gap-3 w-full">
          <div className="no-print w-full max-w-6xl flex flex-col gap-2.5">
            {renderColumnVisibilityBar()}

            <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[12px] px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5 text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  حجم المعاينة الحالي: {activeDims.spec.label} —{' '}
                  {orientation === 'landscape' ? 'أفقي' : 'عمودي'}
                </span>
                <span>•</span>
                <span>
                  المادة:{' '}
                  <strong className="text-[#1E293B] dark:text-[#FFFFFF]">
                    {activeSubject?.name || '—'}
                  </strong>
                </span>
                <span>•</span>
                <span>
                  الطلبة:{' '}
                  <strong className="text-[#1E293B] dark:text-[#FFFFFF] tabular-nums">
                    {formatDisplayNumber(effectivePrintRows.length, settings.numeralStyle)}
                  </strong>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md border ${
                    gradesLoaded
                      ? 'bg-[#10B981]/10 dark:bg-[#00D878]/10 border-[#10B981]/30 dark:border-[#00D878]/30 text-[#047857] dark:text-[#00D878]'
                      : 'bg-slate-100 dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3]'
                  }`}
                >
                  {gradesLoaded
                    ? 'عرض بالدرجات المرصودة'
                    : 'الدرجات مفرّغة مؤقتاً (سجل فارغ للرصد اليدوي)'}
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {paginatedSlices.length > 1 && (
                  <div className="flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] px-1.5 py-0.5">
                    <button
                      type="button"
                      disabled={previewPageIndex <= 0}
                      onClick={() => setPreviewPageIndex((p) => Math.max(0, p - 1))}
                      className="p-1 rounded hover:bg-[#EDF1F7] dark:hover:bg-[#151515] disabled:opacity-40 cursor-pointer"
                      title="الصفحة السابقة"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-1.5 tabular-nums text-[#1E293B] dark:text-[#FFFFFF]">
                      صفحة {formatDisplayNumber(previewPageIndex + 1, settings.numeralStyle)} من{' '}
                      {formatDisplayNumber(paginatedSlices.length, settings.numeralStyle)}
                    </span>
                    <button
                      type="button"
                      disabled={previewPageIndex >= paginatedSlices.length - 1}
                      onClick={() =>
                        setPreviewPageIndex((p) => Math.min(paginatedSlices.length - 1, p + 1))
                      }
                      className="p-1 rounded hover:bg-[#EDF1F7] dark:hover:bg-[#151515] disabled:opacity-40 cursor-pointer"
                      title="الصفحة التالية"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setGradesLoaded((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-[10px] text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                    gradesLoaded
                      ? 'bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#475569] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                      : 'bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black border-[#3156C9] dark:border-[#00D878]'
                  }`}
                  title={
                    gradesLoaded
                      ? 'إفراغ الدرجات مؤقتاً للطباعة كسجل يدوي دون المساس بالبيانات المحفوظة'
                      : 'إعادة إظهار الدرجات المرصودة في المعاينة والطباعة'
                  }
                >
                  {gradesLoaded ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>إفراغ الدرجات مؤقتاً</span>
                    </>
                  ) : (
                    <>
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>إظهار الدرجات</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLiveDesignerConfig(templateConfig);
                    setViewMode('designer');
                  }}
                  className="px-3 py-1.5 rounded-[10px] bg-[#C5A15A]/15 dark:bg-[#D69B42]/12 hover:bg-[#C5A15A]/25 dark:hover:bg-[#D69B42]/20 text-[#8C6B2D] dark:text-[#D69B42] border border-[#C5A15A]/40 dark:border-[#D69B42]/35 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  <span>فتح محرر التخصيص</span>
                </button>
              </div>
            </div>
          </div>

          {!activeSubject ? (
            <div className="w-full max-w-4xl bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] py-12 text-center text-sm font-bold text-[#64748B] dark:text-[#A3A3A3]">
              يرجى اختيار الصف والمادة الدراسية لعرض سجل درجات المدرسين.
            </div>
          ) : (
            <InlineScaledPaperPreview
              paperSize={paperSize}
              orientation={orientation}
              designMargins={activeDesignMargins}
              overflowReport={activeOverflowReport}
            >
              <TeacherGradeRecordCanvas
                config={activeTemplateConfig}
                pageSlice={activePageSlice}
                tableMetrics={activeTableMetrics}
                academicYearName={activeYear?.name}
                className={activeClass?.name}
                sectionName={activeSection?.name}
                subjectName={activeSubject.name}
                totalStudentCount={effectivePrintRows.length}
                maxScore={maxScore}
                settings={settings}
                paperSize={paperSize}
                orientation={orientation}
                gradesLoaded={gradesLoaded}
              />
            </InlineScaledPaperPreview>
          )}
        </div>
      ) : (
        <div className="no-print bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] shadow-xs p-4 sm:p-5 flex flex-col gap-4">
          {/* Quick Column Visibility Toggle Strip */}
          {renderColumnVisibilityBar()}

          {/* Quick Search & Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
              <span>
                المادة:{' '}
                <strong className="text-[#1E293B] dark:text-[#FFFFFF]">
                  {activeSubject?.name || '—'}
                </strong>
              </span>
              <span>•</span>
              <span>
                الدرجة العظمى:{' '}
                <strong className="text-[#3156C9] dark:text-[#00D878] tabular-nums">
                  {formatDisplayNumber(maxScore, settings.numeralStyle)}
                </strong>
              </span>
              <span>•</span>
              <span>
                عدد الطلبة:{' '}
                <strong className="text-[#1E293B] dark:text-[#FFFFFF] tabular-nums">
                  {formatDisplayNumber(filteredRows.length, settings.numeralStyle)}
                </strong>
              </span>
              <span>•</span>
              <span>
                الأعمدة الظاهرة:{' '}
                <strong className="text-[#0F766E] dark:text-[#00D878] tabular-nums">
                  {formatDisplayNumber(visibleColumns.length, settings.numeralStyle)} /{' '}
                  {formatDisplayNumber(activeTableMetrics.allColumns.length, settings.numeralStyle)}
                </strong>
              </span>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute right-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث باسم الطالب..."
                className="w-full h-9 pr-9 pl-8 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] text-[#1E293B] dark:text-[#FFFFFF] font-semibold focus:outline-hidden focus:border-[#2785F5] dark:focus:border-[#00D878]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute left-2.5 top-2.5 text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] cursor-pointer"
                  aria-label="مسح البحث"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Interactive Table (Respects Optional Visible Grade Columns) */}
          {!activeSubject ? (
            <div className="py-12 text-center text-sm font-bold text-[#64748B] dark:text-[#A3A3A3]">
              يرجى إضافة أو اختيار مادة دراسية لهذا الصف لعرض سجل درجات المدرسين.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D]">
              <table
                style={{
                  width: '100%',
                  minWidth: `${Math.max(
                    760,
                    Math.round(activeTableMetrics.totalRequestedWidthMm * 5)
                  )}px`,
                  tableLayout: 'fixed',
                }}
                className="border-separate border-spacing-0 text-right select-none"
              >
                <colgroup>
                  {visibleColumns.map((col) => {
                    const colWidthPct =
                      activeTableMetrics.columnWidthsPercent[col.key] ||
                      100 / Math.max(1, visibleColumns.length);
                    return (
                      <col
                        key={`ledger_col_${col.key}`}
                        data-column-key={col.key}
                        style={{ width: `${colWidthPct}%` }}
                      />
                    );
                  })}
                </colgroup>
                <thead>
                  <tr className="bg-[#EDF1F7] dark:bg-[#151515] text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                    <th
                      ref={indexHeaderRef}
                      data-column-key="index"
                      style={{ position: 'sticky', right: 0 }}
                      className="px-1.5 py-3 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-[#EDF1F7] dark:bg-[#151515] z-[30] whitespace-normal break-words leading-tight"
                    >
                      {visibleColumns[0]?.label || TEACHER_GRADE_RECORD_COLUMNS[0].label}
                    </th>
                    <th
                      data-column-key="studentName"
                      style={{ position: 'sticky', right: `${stickyIndexWidth}px` }}
                      className="px-2.5 py-3 text-right border-b border-l-2 border-l-[#DCE3ED] dark:border-l-[#242424] border-[#DCE3ED] dark:border-[#242424] bg-[#EDF1F7] dark:bg-[#151515] z-[30] shadow-[-4px_0_10px_-4px_rgba(15,23,42,0.12)] dark:shadow-[-4px_0_10px_-2px_rgba(0,0,0,0.85)] whitespace-normal break-words leading-tight"
                    >
                      {visibleColumns[1]?.label || TEACHER_GRADE_RECORD_COLUMNS[1].label}
                    </th>
                    {visibleColumns
                      .filter((col) => col.key !== 'index' && col.key !== 'studentName')
                      .map((col) => (
                        <th
                          key={col.key}
                          data-column-key={col.key}
                          className="px-1.5 py-3 text-center border-b border-l border-[#DCE3ED] dark:border-[#242424] whitespace-normal break-words leading-tight"
                        >
                          {col.label}
                        </th>
                      ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={Math.max(2, visibleColumns.length)}
                        className="py-10 text-center text-sm font-bold text-[#64748B] dark:text-[#A3A3A3]"
                      >
                        {allRows.length === 0
                          ? 'لا يوجد طلاب مسجلون في هذا الصف والشعبة.'
                          : 'لا توجد نتائج مطابقة للبحث.'}
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row, rowIdx) => (
                      <tr
                        key={row.student.id}
                        className={`group transition-colors hover:bg-[#3156C9]/[0.04] dark:hover:bg-[#151515] ${
                          row.isGeneralExempt ? 'bg-[#10B981]/[0.04] dark:bg-[#00D878]/[0.04]' : ''
                        }`}
                      >
                        <td
                          style={{ position: 'sticky', right: 0 }}
                          className="px-3 py-2.5 text-center text-xs font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3] border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] group-hover:bg-[#F4F6FA] dark:group-hover:bg-[#151515] z-[20] whitespace-nowrap"
                        >
                          {formatDisplayNumber(row.index, settings.numeralStyle)}
                        </td>

                        <td
                          style={{ position: 'sticky', right: `${stickyIndexWidth}px` }}
                          className="px-3 py-2.5 border-b border-l-2 border-l-[#DCE3ED] dark:border-l-[#242424] border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] group-hover:bg-[#F4F6FA] dark:group-hover:bg-[#151515] z-[20] shadow-[-4px_0_10px_-4px_rgba(15,23,42,0.12)] dark:shadow-[-4px_0_10px_-2px_rgba(0,0,0,0.85)] whitespace-nowrap"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-bold text-sm text-[#1E293B] dark:text-[#FFFFFF] truncate">
                                {row.student.name}
                              </span>
                              <StudentStatusBadge status={row.student.status} />
                            </div>
                          </div>
                        </td>

                        {visibleColumnKeys.has('term1') &&
                          renderInteractiveEditableCell(row, rowIdx, 'term1Score')}
                        {visibleColumnKeys.has('midterm') &&
                          renderInteractiveEditableCell(row, rowIdx, 'midtermScore')}
                        {visibleColumnKeys.has('term2') &&
                          renderInteractiveEditableCell(row, rowIdx, 'term2Score')}
                        {visibleColumnKeys.has('yearly') &&
                          renderInteractiveComputedCell(
                            row.termYearlyScore,
                            `yearly_${row.student.id}`
                          )}
                        {visibleColumnKeys.has('finalExam') &&
                          renderInteractiveEditableCell(row, rowIdx, 'finalExamScore')}
                        {visibleColumnKeys.has('final') &&
                          renderInteractiveComputedCell(
                            row.finalScore,
                            `final_${row.student.id}`,
                            {
                              isGeneralExempt: row.isGeneralExempt,
                              isIndividualExempt: row.isIndividualExempt,
                              isDecisionGranted: row.isDecisionGranted,
                              rawScore: row.rawFinalScore,
                            }
                          )}
                        {visibleColumnKeys.has('makeup') &&
                          renderInteractiveComputedCell(
                            row.secondRoundScore ?? null,
                            `makeup_${row.student.id}`
                          )}
                        {visibleColumnKeys.has('finalAfterMakeup') &&
                          renderInteractiveComputedCell(
                            row.secondRoundFinalScore ?? null,
                            `finalAfterMakeup_${row.student.id}`
                          )}
                        {visibleColumnKeys.has('notes') && (
                          <td
                            key={`notes_${row.student.id}`}
                            className="p-2 text-center text-xs border-b border-l border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D]"
                          />
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Single-Subject Print Preview Modal (handles single or auto-paginated multi-page cleanly) */}
      <PrintPreviewModal
        isOpen={showPrintPreview}
        onClose={() => setShowPrintPreview(false)}
        title={`سجل درجات المدرسين - ${activeSubject?.name || ''}`}
        subtitle={`الصف: ${activeClass?.name || '—'} • الشعبة: ${activeSection?.name || '—'} • العام الدراسي: ${formatNumeralString(activeYear?.name || '—', settings.numeralStyle)} • الصفحات: ${formatDisplayNumber(paginatedSlices.length, settings.numeralStyle)}`}
        defaultOrientation="portrait"
        orientation={orientation}
        onOrientationChange={setOrientation}
        defaultPageSize="A4"
        pageSize={paperSize}
        onPageSizeChange={setPaperSize}
        availablePageSizes={['A5', 'A4']}
        showPageSizeSelector={true}
        customPaddingMm={paginatedSlices.length <= 1 ? activeDesignMargins : undefined}
        isBatchMultiPage={paginatedSlices.length > 1}
        suggestedFileName={`سجل_درجات_المدرسين_${activeSubject?.name || ''}_${activeClass?.name || ''}`}
      >
        {!activeSubject ? (
          <div className="py-12 text-center text-sm font-bold text-slate-500">
            يرجى اختيار الصف والمادة الدراسية لعرض سجل درجات المدرسين.
          </div>
        ) : paginatedSlices.length <= 1 ? (
          <TeacherGradeRecordCanvas
            config={activeTemplateConfig}
            pageSlice={paginatedSlices[0] || activePageSlice}
            tableMetrics={activeTableMetrics}
            academicYearName={activeYear?.name}
            className={activeClass?.name}
            sectionName={activeSection?.name}
            subjectName={activeSubject.name}
            totalStudentCount={effectivePrintRows.length}
            maxScore={maxScore}
            settings={settings}
            paperSize={paperSize}
            orientation={orientation}
            gradesLoaded={gradesLoaded}
          />
        ) : (
          <div
            className="student-grade-card-batch flex flex-col gap-6 print:gap-0 print:block w-full"
            dir="rtl"
          >
            {paginatedSlices.map((slice) => (
              <div
                key={`page_${slice.pageIndex}`}
                style={{
                  width: '100%',
                  height: `${activeDims.heightMm}mm`,
                  minHeight: `${activeDims.heightMm}mm`,
                  padding: `${activeDesignMargins.top}mm ${activeDesignMargins.right}mm ${activeDesignMargins.bottom}mm ${activeDesignMargins.left}mm`,
                }}
                className="student-grade-card-batch-page bg-white text-slate-950 rounded-xs shadow-[0_12px_32px_rgba(15,23,42,0.16)] border border-slate-300 flex flex-col box-border print:shadow-none print:border-none print:p-0 print:rounded-none"
                dir="rtl"
              >
                <TeacherGradeRecordCanvas
                  config={activeTemplateConfig}
                  pageSlice={slice}
                  tableMetrics={activeTableMetrics}
                  academicYearName={activeYear?.name}
                  className={activeClass?.name}
                  sectionName={activeSection?.name}
                  subjectName={activeSubject.name}
                  totalStudentCount={effectivePrintRows.length}
                  maxScore={maxScore}
                  settings={settings}
                  paperSize={paperSize}
                  orientation={orientation}
                  gradesLoaded={gradesLoaded}
                />
              </div>
            ))}
          </div>
        )}
      </PrintPreviewModal>

      {/* Batch Export Modal (Multiple Sections / Subjects) */}
      <ExportAllTeacherRecordsModal
        isOpen={showBatchExportModal}
        onClose={() => setShowBatchExportModal(false)}
        academicYearName={activeYear?.name}
        classNameStr={activeClass?.name}
        currentSectionId={selectedSectionId}
        currentSubjectId={selectedSubjectId}
        sections={availableSections}
        subjects={classSubjects}
        candidates={batchCandidates}
        paperSize={paperSize}
        onPaperSizeChange={setPaperSize}
        orientation={orientation}
        onOrientationChange={setOrientation}
        initialIncludeGrades={gradesLoaded}
        onGenerateExport={handleGenerateBatchExport}
      />

      {/* Batch Multi-Page Print Preview Modal */}
      <PrintPreviewModal
        isOpen={showBatchPrintPreview && Boolean(batchExportSession)}
        onClose={() => setShowBatchPrintPreview(false)}
        title={`تصدير سجلات المدرسين (${batchExportSession?.recordCount || 0} سجل — ${batchExportSession?.pages.length || 0} صفحة)`}
        subtitle={`الصف: ${activeClass?.name || '—'} • العام الدراسي: ${formatNumeralString(activeYear?.name || '—', settings.numeralStyle)} • ${
          batchExportSession?.includeGrades ? 'شامل للدرجات المرصودة' : 'نموذج ورقي فارغ'
        }`}
        defaultOrientation="portrait"
        orientation={orientation}
        onOrientationChange={setOrientation}
        defaultPageSize="A4"
        pageSize={paperSize}
        onPageSizeChange={setPaperSize}
        availablePageSizes={['A5', 'A4']}
        showPageSizeSelector={true}
        isBatchMultiPage={true}
        suggestedFileName={`سجلات_المدرسين_${activeClass?.name || 'الصف'}_${activeYear?.name || ''}`}
      >
        <div
          className="student-grade-card-batch flex flex-col gap-6 print:gap-0 print:block w-full"
          dir="rtl"
        >
          {(batchExportSession?.pages || []).map((entry) => (
            <div
              key={entry.id}
              style={{
                width: '100%',
                height: `${activeDims.heightMm}mm`,
                minHeight: `${activeDims.heightMm}mm`,
                padding: `${activeDesignMargins.top}mm ${activeDesignMargins.right}mm ${activeDesignMargins.bottom}mm ${activeDesignMargins.left}mm`,
              }}
              className="student-grade-card-batch-page bg-white text-slate-950 rounded-xs shadow-[0_12px_32px_rgba(15,23,42,0.16)] border border-slate-300 flex flex-col box-border print:shadow-none print:border-none print:p-0 print:rounded-none"
              dir="rtl"
            >
              <TeacherGradeRecordCanvas
                config={activeTemplateConfig}
                pageSlice={entry.pageSlice}
                tableMetrics={activeTableMetrics}
                academicYearName={activeYear?.name}
                className={activeClass?.name}
                sectionName={entry.sectionName}
                subjectName={entry.subjectName}
                totalStudentCount={entry.totalStudentCount}
                maxScore={entry.maxScore}
                settings={settings}
                paperSize={paperSize}
                orientation={orientation}
                gradesLoaded={batchExportSession?.includeGrades ?? true}
              />
            </div>
          ))}
        </div>
      </PrintPreviewModal>

      {/* Edit Confirmation Modal */}
      {pendingConfirmation && (
        <EditConfirmationModal
          isOpen={true}
          studentName={pendingConfirmation.student.name}
          fieldArabic={pendingConfirmation.fieldArabic}
          currentValue={pendingConfirmation.currentValue}
          newValue={null}
          onConfirm={() => {
            const idx = filteredRows.findIndex(
              (r) => r.student.id === pendingConfirmation.student.id
            );
            const targetField = pendingConfirmation.field;
            setPendingConfirmation(null);
            if (idx !== -1) {
              startEditing(idx, targetField, true);
            }
          }}
          onCancel={() => setPendingConfirmation(null)}
        />
      )}
    </div>
  );
};
