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
  AppSettings,
  GradeRecord,
  PaperSize,
  SchoolClass,
  Section,
  Student,
  Subject,
} from '../../types';
import { buildGradeKey, db } from '../../services/storage';
import { authService } from '../../services/auth';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import { formatScore, validateScoreInput } from '../../services/calculations';
import { getPaperDimensionsMm, PAPER_SIZE_SPECS } from '../../services/printService';
import {
  formatDisplayNumber,
  formatDisplayScore,
  formatNumeralString,
} from '../../utils/numberFormat';
import {
  buildTeacherGradeRecordEvaluationMap,
  buildTeacherGradeRecordRow,
  TEACHER_GRADE_RECORD_COLUMNS,
  TeacherGradeRecordRowData,
  TeacherRecordEditableField,
} from '../../utils/teacherGradeRecordUtils';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ClipboardList,
  Edit3,
  Eye,
  Lock,
  Printer,
  School,
  Search,
  Table2,
  X,
} from 'lucide-react';
import { InlineScaledPaperPreview } from '../Common/InlineScaledPaperPreview';
import { PrintPreviewModal } from '../Common/PrintPreviewModal';
import { SchoolLogo } from '../Common/SchoolLogo';
import { StudentStatusBadge } from '../Common/StudentStatusBadge';
import { EditConfirmationModal } from '../GradeEntry/EditConfirmationModal';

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
const TEACHER_RECORD_MARGINS_MM = { top: 10, right: 10, bottom: 10, left: 10 };

const EDITABLE_FIELDS: TeacherRecordEditableField[] = [
  'term1Score',
  'midtermScore',
  'term2Score',
  'finalExamScore',
];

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
        orientation: parsed.orientation === 'portrait' ? 'portrait' : 'landscape',
      };
    }
  } catch {
    // ignore storage read error
  }
  return { paperSize: 'A4', orientation: 'landscape' };
}

interface PendingConfirmation {
  student: Student;
  field: TeacherRecordEditableField;
  fieldArabic: string;
  currentValue: number | null;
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

  const sectionStudents = useMemo(() => {
    return students
      .filter(
        (s) =>
          s.classId === selectedClassId &&
          (s.sectionId || '') === selectedSectionId &&
          s.academicYearId === selectedYearId
      )
      .sort((a, b) => a.seatNumber - b.seatNumber);
  }, [students, selectedClassId, selectedSectionId, selectedYearId]);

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
  const [viewMode, setViewMode] = useState<'ledger' | 'preview'>('ledger');
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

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
  }, [viewMode, filteredRows.length]);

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
        const fieldIdx = EDITABLE_FIELDS.indexOf(field);
        const direction = moveTo === 'tab' ? 1 : -1;
        const total = filteredRows.length * EDITABLE_FIELDS.length;
        const currentFlat = activeCell.rowIndex * EDITABLE_FIELDS.length + fieldIdx;

        let target: { rowIndex: number; field: TeacherRecordEditableField } | null = null;
        for (let idx = currentFlat + direction; idx >= 0 && idx < total; idx += direction) {
          const rIdx = Math.floor(idx / EDITABLE_FIELDS.length);
          const fld = EDITABLE_FIELDS[idx % EDITABLE_FIELDS.length];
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
          className={`p-2 text-center text-xs border-b border-l border-[#DCE3ED] dark:border-[#2D3B4D] select-none cursor-not-allowed ${
            row.isGeneralExempt
              ? 'bg-[#10B981]/10 text-[#059669] dark:text-[#10B981]'
              : 'bg-[#2785F5]/10 text-[#3156C9] dark:text-[#60A5FA]'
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
          className="p-1 bg-[#2785F5]/10 ring-2 ring-[#2785F5] relative z-[15] border-b border-l border-[#DCE3ED] dark:border-[#2D3B4D]"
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
              className="w-full h-9 px-2 text-center font-mono tabular-nums text-sm font-bold bg-white dark:bg-[#111C2A] border border-[#2785F5] rounded-lg text-[#1E293B] dark:text-[#E2E8F0] focus:outline-hidden"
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
        className={`p-2 text-center font-mono tabular-nums text-sm border-b border-l border-[#DCE3ED] dark:border-[#2D3B4D] transition-colors select-none group ${
          isReadOnly ? 'cursor-default' : 'cursor-pointer'
        } ${
          isEmpty
            ? 'bg-[#F8FAFC] dark:bg-[#202E40]/60 text-[#64748B] dark:text-[#8493A8] hover:bg-[#EDF1F7] dark:hover:bg-[#26364B]'
            : 'bg-white dark:bg-[#1C2939] text-[#1E293B] dark:text-[#E2E8F0] font-bold hover:bg-[#3156C9]/[0.06] dark:hover:bg-[#2785F5]/12'
        }`}
        title={isReadOnly ? undefined : `انقر لإدخال أو تعديل (${getFieldArabic(field)})`}
      >
        <div className="flex items-center justify-center gap-1.5">
          {isSaved ? (
            <span className="flex items-center gap-1 text-[#059669] dark:text-[#10B981] text-xs font-bold">
              <Check className="w-3.5 h-3.5" />
              <span>{formatScore(score, settings.numeralStyle)}</span>
            </span>
          ) : isEmpty ? (
            <span className="text-xs font-sans text-[#94A3B8] dark:text-[#64748B]">—</span>
          ) : (
            <span className="text-sm font-extrabold">{formatScore(score, settings.numeralStyle)}</span>
          )}
          {!isReadOnly && (
            <Edit3 className="w-3 h-3 text-[#3156C9] dark:text-[#60A5FA] opacity-0 group-hover:opacity-100 transition-opacity" />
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
          className="p-2 text-center font-sans text-xs font-bold border-b border-l border-[#DCE3ED] dark:border-[#2D3B4D] bg-[#10B981]/10 text-[#059669] dark:text-[#10B981]"
        >
          إعفاء عام
        </td>
      );
    }

    if (options?.isIndividualExempt) {
      return (
        <td
          key={keySuffix}
          className="p-2 text-center font-sans text-xs font-bold border-b border-l border-[#DCE3ED] dark:border-[#2D3B4D] bg-[#2785F5]/10 text-[#3156C9] dark:text-[#60A5FA]"
        >
          معفى
        </td>
      );
    }

    const isMissing = score === null || score === undefined;
    const toneClass = isMissing
      ? 'bg-[#F8FAFC] dark:bg-[#202E40]/50 text-[#64748B] dark:text-[#8493A8]'
      : score >= settings.passScoreDefault
      ? 'bg-[#10B981]/10 text-[#059669] dark:text-[#10B981]'
      : 'bg-[#E35D6A]/10 text-[#C83D4B] dark:text-[#E35D6A]';

    return (
      <td
        key={keySuffix}
        className={`p-2 text-center font-mono tabular-nums text-sm font-extrabold border-b border-l border-[#DCE3ED] dark:border-[#2D3B4D] ${toneClass}`}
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
              className="absolute text-[9px] text-[#C83D4B] dark:text-[#E35D6A] font-bold leading-none bg-white dark:bg-[#1C2939] border border-[#E35D6A]/35 px-1 rounded"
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

  const renderPrintableSheet = () => {
    if (!activeSubject) {
      return (
        <div className="py-12 text-center text-sm font-bold text-slate-500">
          يرجى اختيار الصف والمادة الدراسية لعرض سجل درجات المدرسين.
        </div>
      );
    }

    const isCompactA5 = paperSize === 'A5';

    return (
      <div className="w-full flex flex-col text-slate-950 bg-white font-sans" dir="rtl">
        {/* Official School Header */}
        <div className="border-b-2 border-slate-900 pb-2.5 mb-3">
          <div className="flex items-center justify-between text-center gap-3">
            <div className="text-right text-xs leading-relaxed">
              <p className="font-bold text-slate-900">إدارة</p>
              <p className="font-black text-slate-900">{settings.schoolName}</p>
            </div>

            <div className="flex flex-col items-center">
              {settings.schoolLogo ? (
                <SchoolLogo
                  logoUrl={settings.schoolLogo}
                  schoolName={settings.schoolName}
                  size={isCompactA5 ? 'sm' : 'md'}
                  className="max-h-12 max-w-[96px] mb-1"
                />
              ) : (
                <div className="w-10 h-10 rounded-full border-2 border-slate-900 flex items-center justify-center mb-1">
                  <School className="w-5 h-5 text-slate-900" />
                </div>
              )}
              <h2 className="font-black text-sm text-slate-900">سجل درجات المدرسين</h2>
            </div>

            <div className="text-right text-[11px] font-bold text-slate-800 space-y-0.5">
              <p>
                العام الدراسي: {formatNumeralString(activeYear?.name || '—', settings.numeralStyle)}
              </p>
              <p>
                الصف: {activeClass?.name || '—'}
                {activeSection?.name ? ` • الشعبة: ${activeSection.name}` : ''}
              </p>
              <p>المادة: {activeSubject.name}</p>
            </div>
          </div>

          <div className="mt-2 pt-1.5 border-t border-slate-300 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-700">
            <span>
              المادة الدراسية: <strong className="text-slate-950">{activeSubject.name}</strong>
            </span>
            <span>
              الدرجة العظمى:{' '}
              <strong className="text-slate-950 tabular-nums">
                {formatDisplayNumber(maxScore, settings.numeralStyle)}
              </strong>
            </span>
            <span>
              عدد الطلبة:{' '}
              <strong className="text-slate-950 tabular-nums">
                {formatDisplayNumber(allRows.length, settings.numeralStyle)}
              </strong>
            </span>
          </div>
        </div>

        {/* Exact 8-Column Middle Table */}
        <table className="w-full border-collapse border border-slate-800 text-right">
          <thead className="print:[display:table-header-group]">
            <tr className="bg-slate-100 text-slate-950 font-black">
              {TEACHER_GRADE_RECORD_COLUMNS.map((col, idx) => (
                <th
                  key={col.key}
                  className={`border border-slate-800 ${
                    isCompactA5 ? 'px-1 py-1 text-[10px]' : 'px-2 py-1.5 text-[11px]'
                  } ${
                    idx === 0
                      ? 'text-center w-9'
                      : idx === 1
                      ? 'text-right min-w-[140px]'
                      : 'text-center'
                  }`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {allRows.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="border border-slate-800 py-8 text-center text-xs font-bold text-slate-500"
                >
                  لا يوجد طلاب مسجلون في هذا الصف والشعبة للعام الدراسي المحدد.
                </td>
              </tr>
            ) : (
              allRows.map((row) => (
                <tr key={row.student.id} className="break-inside-avoid">
                  <td
                    className={`border border-slate-800 text-center font-mono tabular-nums font-bold ${
                      isCompactA5 ? 'px-1 py-1 text-[10px]' : 'px-2 py-1.5 text-xs'
                    }`}
                  >
                    {formatDisplayNumber(row.index, settings.numeralStyle)}
                  </td>
                  <td
                    className={`border border-slate-800 font-bold text-slate-950 ${
                      isCompactA5 ? 'px-1.5 py-1 text-[10px]' : 'px-2 py-1.5 text-xs'
                    }`}
                  >
                    {row.student.name}
                  </td>
                  <td
                    className={`border border-slate-800 text-center font-mono tabular-nums font-semibold ${
                      isCompactA5 ? 'px-1 py-1 text-[10px]' : 'px-2 py-1.5 text-xs'
                    }`}
                  >
                    {formatDisplayScore(row.term1Score, settings.numeralStyle, '')}
                  </td>
                  <td
                    className={`border border-slate-800 text-center font-mono tabular-nums font-semibold ${
                      isCompactA5 ? 'px-1 py-1 text-[10px]' : 'px-2 py-1.5 text-xs'
                    }`}
                  >
                    {formatDisplayScore(row.midtermScore, settings.numeralStyle, '')}
                  </td>
                  <td
                    className={`border border-slate-800 text-center font-mono tabular-nums font-semibold ${
                      isCompactA5 ? 'px-1 py-1 text-[10px]' : 'px-2 py-1.5 text-xs'
                    }`}
                  >
                    {formatDisplayScore(row.term2Score, settings.numeralStyle, '')}
                  </td>
                  <td
                    className={`border border-slate-800 text-center font-mono tabular-nums font-bold bg-slate-50 ${
                      isCompactA5 ? 'px-1 py-1 text-[10px]' : 'px-2 py-1.5 text-xs'
                    }`}
                  >
                    {formatDisplayScore(row.termYearlyScore, settings.numeralStyle, '')}
                  </td>
                  <td
                    className={`border border-slate-800 text-center font-mono tabular-nums font-semibold ${
                      isCompactA5 ? 'px-1 py-1 text-[10px]' : 'px-2 py-1.5 text-xs'
                    }`}
                  >
                    {row.isGeneralExempt
                      ? 'إعفاء عام'
                      : row.isIndividualExempt
                      ? 'معفى'
                      : formatDisplayScore(row.finalExamScore, settings.numeralStyle, '')}
                  </td>
                  <td
                    className={`border border-slate-800 text-center font-mono tabular-nums font-black bg-slate-50 ${
                      isCompactA5 ? 'px-1 py-1 text-[10px]' : 'px-2 py-1.5 text-xs'
                    }`}
                  >
                    {row.isGeneralExempt
                      ? 'إعفاء عام'
                      : row.isIndividualExempt
                      ? 'معفى'
                      : formatDisplayScore(row.finalScore, settings.numeralStyle, '')}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Official Signature Footer */}
        <div className="mt-5 pt-3 border-t border-slate-300 grid grid-cols-3 gap-4 text-center text-xs font-bold text-slate-900 break-inside-avoid">
          <div className="space-y-4">
            <p>مدرس المادة</p>
            <p className="text-[11px] font-normal text-slate-600">التوقيع: ........................</p>
          </div>
          <div className="space-y-4">
            <p>رئيس اللجنة الامتحانية</p>
            <p className="text-[11px] font-semibold text-slate-700">
              {settings.examCommitteeHead || '........................'}
            </p>
          </div>
          <div className="space-y-4">
            <p>مدير المدرسة</p>
            <p className="text-[11px] font-semibold text-slate-700">
              {settings.directorName || '........................'}
            </p>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-6 pb-16">
      {/* Header & Filter Card (mirrors AdminGradeCardView pattern) */}
      <div className="no-print bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] p-5 rounded-[14px] shadow-xs flex flex-col gap-4 app-card-surface">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-[#1E293B] dark:text-[#E2E8F0] flex items-center gap-2">
              <ClipboardList className="w-6 h-6 text-[#3156C9] dark:text-[#60A5FA]" />
              سجل درجات المدرسين
            </h1>
            <p className="text-xs text-[#64748B] dark:text-[#A8B5C7] mt-1">
              سجل رصد ومعاينة وطباعة درجات الطلبة حسب المادة الدراسية بتصميم منسق جاهز للطباعة
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={!activeSubject}
              onClick={() => setShowPrintPreview(true)}
              className="px-4 py-2.5 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#26364B] dark:hover:bg-[#2D3B4D] disabled:opacity-45 text-[#1E293B] dark:text-[#E2E8F0] border border-[#DCE3ED] dark:border-[#2D3B4D] hover:border-[#2785F5]/60 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Eye className="w-4 h-4 text-[#3156C9] dark:text-[#60A5FA]" />
              <span>معاينة للطباعة</span>
            </button>

            <button
              type="button"
              disabled={!activeSubject}
              onClick={() => setShowPrintPreview(true)}
              className="px-5 py-2.5 rounded-[10px] bg-[#3156C9] hover:bg-[#2749B0] disabled:opacity-45 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة السجل</span>
            </button>
          </div>
        </div>

        {/* Mode Switcher Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DCE3ED] dark:border-[#2D3B4D]">
          <div className="flex items-center gap-2 text-xs font-bold text-[#64748B] dark:text-[#A8B5C7]">
            <span>وضع العرض في سجل درجات المدرسين:</span>
            {isReadOnly && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#A78BFA]/15 text-[#7C3AED] dark:text-[#C4B5FD] border border-[#A78BFA]/30 text-[11px]">
                <Lock className="w-3 h-3" />
                وضع القراءة فقط
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap bg-[#F8FAFC] dark:bg-[#202E40] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] p-1">
            <button
              type="button"
              onClick={() => setViewMode('ledger')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                viewMode === 'ledger'
                  ? 'bg-[#3156C9] text-white shadow-xs'
                  : 'text-[#475569] dark:text-[#A8B5C7] hover:text-[#1E293B] dark:hover:text-[#E2E8F0]'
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
                  ? 'bg-[#3156C9] text-white shadow-xs'
                  : 'text-[#475569] dark:text-[#A8B5C7] hover:text-[#1E293B] dark:hover:text-[#E2E8F0]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>معاينة الورقة للطباعة</span>
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 pt-2">
          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
              العام الدراسي
            </label>
            <div className="relative">
              <select
                value={selectedYearId}
                onChange={(e) => setSelectedYearId(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] text-[#1E293B] dark:text-[#E2E8F0] font-bold focus:outline-hidden focus:border-[#2785F5] appearance-none cursor-pointer"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {formatNumeralString(y.name, settings.numeralStyle)}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#8493A8] absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
              الصف
            </label>
            <div className="relative">
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] text-[#1E293B] dark:text-[#E2E8F0] font-bold focus:outline-hidden focus:border-[#2785F5] appearance-none cursor-pointer"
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
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#8493A8] absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
              الشعبة
            </label>
            <div className="relative">
              <select
                value={selectedSectionId}
                disabled={availableSections.length === 0}
                onChange={(e) => setSelectedSectionId(e.target.value)}
                className={`w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] text-[#1E293B] dark:text-[#E2E8F0] font-bold focus:outline-hidden focus:border-[#2785F5] appearance-none cursor-pointer ${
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
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#8493A8] absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
              المادة الدراسية
            </label>
            <div className="relative">
              <select
                value={selectedSubjectId}
                disabled={classSubjects.length === 0}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] text-[#1E293B] dark:text-[#E2E8F0] font-bold focus:outline-hidden focus:border-[#2785F5] appearance-none cursor-pointer disabled:opacity-60"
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
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#8493A8] absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#3156C9] dark:text-[#60A5FA] mb-1">
              حجم ورق السجل
            </label>
            <div className="flex items-center gap-1.5 h-9 bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] p-1">
              {(['A5', 'A4'] as PaperSize[]).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setPaperSize(size)}
                  className={`flex-1 h-full rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    paperSize === size
                      ? 'bg-[#3156C9] text-white shadow-xs'
                      : 'text-[#64748B] dark:text-[#A8B5C7] hover:text-[#1E293B] dark:hover:text-[#E2E8F0]'
                  }`}
                  title={PAPER_SIZE_SPECS[size].label}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7] mb-1">
              اتجاه الورقة
            </label>
            <div className="flex items-center gap-1.5 h-9 bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] p-1">
              <button
                type="button"
                onClick={() => setOrientation('landscape')}
                className={`flex-1 h-full rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  orientation === 'landscape'
                    ? 'bg-[#3156C9] text-white shadow-xs'
                    : 'text-[#64748B] dark:text-[#A8B5C7] hover:text-[#1E293B] dark:hover:text-[#E2E8F0]'
                }`}
              >
                أفقي
              </button>
              <button
                type="button"
                onClick={() => setOrientation('portrait')}
                className={`flex-1 h-full rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  orientation === 'portrait'
                    ? 'bg-[#3156C9] text-white shadow-xs'
                    : 'text-[#64748B] dark:text-[#A8B5C7] hover:text-[#1E293B] dark:hover:text-[#E2E8F0]'
                }`}
              >
                عمودي
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      {viewMode === 'preview' ? (
        <div className="flex flex-col items-center gap-3 w-full">
          <div className="no-print w-full max-w-6xl bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[12px] px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5 text-[11px] font-bold text-[#64748B] dark:text-[#A8B5C7]">
            <span>
              حجم المعاينة الحالي: {activeDims.spec.label} —{' '}
              {orientation === 'landscape' ? 'أفقي' : 'عمودي'}
            </span>
            <span>
              المادة: <strong className="text-[#1E293B] dark:text-[#E2E8F0]">{activeSubject?.name || '—'}</strong> •{' '}
              الطلبة:{' '}
              <strong className="text-[#1E293B] dark:text-[#E2E8F0] tabular-nums">
                {formatDisplayNumber(allRows.length, settings.numeralStyle)}
              </strong>
            </span>
          </div>

          <InlineScaledPaperPreview
            paperSize={paperSize}
            orientation={orientation}
            designMargins={TEACHER_RECORD_MARGINS_MM}
          >
            {renderPrintableSheet()}
          </InlineScaledPaperPreview>
        </div>
      ) : (
        <div className="no-print bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[14px] shadow-xs p-4 sm:p-5 flex flex-col gap-4">
          {/* Quick Search & Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#64748B] dark:text-[#A8B5C7]">
              <span>
                المادة:{' '}
                <strong className="text-[#1E293B] dark:text-[#E2E8F0]">
                  {activeSubject?.name || '—'}
                </strong>
              </span>
              <span>•</span>
              <span>
                الدرجة العظمى:{' '}
                <strong className="text-[#3156C9] dark:text-[#60A5FA] tabular-nums">
                  {formatDisplayNumber(maxScore, settings.numeralStyle)}
                </strong>
              </span>
              <span>•</span>
              <span>
                عدد الطلبة:{' '}
                <strong className="text-[#1E293B] dark:text-[#E2E8F0] tabular-nums">
                  {formatDisplayNumber(filteredRows.length, settings.numeralStyle)}
                </strong>
              </span>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#64748B] dark:text-[#8493A8] absolute right-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث باسم الطالب..."
                className="w-full h-9 pr-9 pl-8 text-xs bg-[#F8FAFC] dark:bg-[#26364B] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[10px] text-[#1E293B] dark:text-[#E2E8F0] font-semibold focus:outline-hidden focus:border-[#2785F5]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute left-2.5 top-2.5 text-[#64748B] hover:text-[#1E293B] dark:hover:text-[#E2E8F0] cursor-pointer"
                  aria-label="مسح البحث"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Exact 8-Column Interactive Table */}
          {!activeSubject ? (
            <div className="py-12 text-center text-sm font-bold text-[#64748B] dark:text-[#A8B5C7]">
              يرجى إضافة أو اختيار مادة دراسية لهذا الصف لعرض سجل درجات المدرسين.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#DCE3ED] dark:border-[#2D3B4D] bg-white dark:bg-[#1C2939]">
              <table className="w-full border-separate border-spacing-0 text-right select-none">
                <thead>
                  <tr className="bg-[#EDF1F7] dark:bg-[#26364B] text-xs font-bold text-[#1E293B] dark:text-[#E2E8F0]">
                    <th
                      ref={indexHeaderRef}
                      style={{ position: 'sticky', right: 0 }}
                      className="px-3 py-3 text-center border-b border-l border-[#DCE3ED] dark:border-[#2D3B4D] bg-[#EDF1F7] dark:bg-[#26364B] z-[30] w-12 min-w-[48px] whitespace-nowrap"
                    >
                      {TEACHER_GRADE_RECORD_COLUMNS[0].label}
                    </th>
                    <th
                      style={{ position: 'sticky', right: `${stickyIndexWidth}px` }}
                      className="px-3 py-3 text-right border-b border-l-2 border-l-[#DCE3ED] dark:border-l-[#2D3B4D] border-[#DCE3ED] dark:border-[#2D3B4D] bg-[#EDF1F7] dark:bg-[#26364B] z-[30] min-w-[220px] shadow-[-4px_0_10px_-4px_rgba(15,23,42,0.12)] dark:shadow-[-4px_0_10px_-2px_rgba(0,0,0,0.5)] whitespace-nowrap"
                    >
                      {TEACHER_GRADE_RECORD_COLUMNS[1].label}
                    </th>
                    {TEACHER_GRADE_RECORD_COLUMNS.slice(2).map((col) => (
                      <th
                        key={col.key}
                        className="px-3 py-3 text-center border-b border-l border-[#DCE3ED] dark:border-[#2D3B4D] min-w-[125px] whitespace-nowrap"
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
                        colSpan={8}
                        className="py-10 text-center text-sm font-bold text-[#64748B] dark:text-[#A8B5C7]"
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
                        className={`group transition-colors hover:bg-[#3156C9]/[0.04] dark:hover:bg-[#2785F5]/[0.08] ${
                          row.isGeneralExempt ? 'bg-[#10B981]/[0.04]' : ''
                        }`}
                      >
                        <td
                          style={{ position: 'sticky', right: 0 }}
                          className="px-3 py-2.5 text-center text-xs font-mono tabular-nums text-[#64748B] dark:text-[#8493A8] border-b border-l border-[#DCE3ED] dark:border-[#2D3B4D] bg-white dark:bg-[#1C2939] group-hover:bg-[#F4F6FA] dark:group-hover:bg-[#26364B] z-[20] whitespace-nowrap"
                        >
                          {formatDisplayNumber(row.index, settings.numeralStyle)}
                        </td>

                        <td
                          style={{ position: 'sticky', right: `${stickyIndexWidth}px` }}
                          className="px-3 py-2.5 border-b border-l-2 border-l-[#DCE3ED] dark:border-l-[#2D3B4D] border-[#DCE3ED] dark:border-[#2D3B4D] bg-white dark:bg-[#1C2939] group-hover:bg-[#F4F6FA] dark:group-hover:bg-[#26364B] z-[20] shadow-[-4px_0_10px_-4px_rgba(15,23,42,0.12)] dark:shadow-[-4px_0_10px_-2px_rgba(0,0,0,0.5)] whitespace-nowrap"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-bold text-sm text-[#1E293B] dark:text-[#E2E8F0] truncate">
                                {row.student.name}
                              </span>
                              <StudentStatusBadge status={row.student.status} />
                            </div>
                          </div>
                        </td>

                        {renderInteractiveEditableCell(row, rowIdx, 'term1Score')}
                        {renderInteractiveEditableCell(row, rowIdx, 'midtermScore')}
                        {renderInteractiveEditableCell(row, rowIdx, 'term2Score')}
                        {renderInteractiveComputedCell(
                          row.termYearlyScore,
                          `yearly_${row.student.id}`
                        )}
                        {renderInteractiveEditableCell(row, rowIdx, 'finalExamScore')}
                        {renderInteractiveComputedCell(
                          row.finalScore,
                          `final_${row.student.id}`,
                          {
                            isGeneralExempt: row.isGeneralExempt,
                            isIndividualExempt: row.isIndividualExempt,
                            isDecisionGranted: row.isDecisionGranted,
                            rawScore: row.rawFinalScore,
                          }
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

      {/* Print Preview Modal */}
      <PrintPreviewModal
        isOpen={showPrintPreview}
        onClose={() => setShowPrintPreview(false)}
        title={`سجل درجات المدرسين - ${activeSubject?.name || ''}`}
        subtitle={`الصف: ${activeClass?.name || '—'} • الشعبة: ${activeSection?.name || '—'} • العام الدراسي: ${formatNumeralString(activeYear?.name || '—', settings.numeralStyle)}`}
        defaultOrientation="landscape"
        orientation={orientation}
        onOrientationChange={setOrientation}
        defaultPageSize="A4"
        pageSize={paperSize}
        onPageSizeChange={setPaperSize}
        availablePageSizes={['A5', 'A4']}
        showPageSizeSelector={true}
        customPaddingMm={TEACHER_RECORD_MARGINS_MM}
        suggestedFileName={`سجل_درجات_المدرسين_${activeSubject?.name || ''}_${activeClass?.name || ''}`}
      >
        {renderPrintableSheet()}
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
