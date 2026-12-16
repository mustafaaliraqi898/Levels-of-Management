import React, { useMemo, useRef, useState } from 'react';
import { AcademicYear, SchoolClass, Section, Student } from '../../types';
import { db } from '../../services/storage';
import { downloadStudentTemplate, extractRawRowsFromExcelFile } from '../../services/excelService';
import {
  buildStudentDbIndex,
  computeStudentFieldDiffs,
  defaultUpdateSelection,
  ImportCommitReport,
  ImportPreviewRow,
  normalizeRegistrationNumber,
  prepareImportTransaction,
  SelectiveUpdateFieldKey,
  SelectiveUpdateSelection,
  summarizeImportRows,
  validateAndClassifyImportRows,
} from '../../services/studentImportEngine';
import { formatDisplayNumber, getActiveNumeralStyle } from '../../utils/numberFormat';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import { MotionButton, MotionModal } from '../../motion/primitives';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileSpreadsheet,
  Filter,
  History,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

interface StudentExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  students: Student[];
  classes: SchoolClass[];
  sections: Section[];
  academicYears: AcademicYear[];
  defaultAcademicYearId: string;
  onImportSuccessToast?: (message: string) => void;
}

type ModalStage = 'upload' | 'preview' | 'done';
type RowFilterMode = 'all' | 'errors' | 'review';
type EditableRowField =
  | 'name'
  | 'className'
  | 'sectionName'
  | 'birthDate'
  | 'registrationNumber'
  | 'fatherPhone';

const PAGE_SIZE_OPTIONS = [25, 50, 100];

export const StudentExcelImportModal: React.FC<StudentExcelImportModalProps> = ({
  isOpen,
  onClose,
  students,
  classes,
  sections,
  academicYears,
  defaultAcademicYearId,
  onImportSuccessToast,
}) => {
  const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];

  const [stage, setStage] = useState<ModalStage>('upload');
  const [importYearId, setImportYearId] = useState<string>(defaultAcademicYearId || currentYear?.id || '');
  const [importedFileName, setImportedFileName] = useState<string>('');
  const [isParsingExcel, setIsParsingExcel] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[]>([]);
  const [removedRowsCount, setRemovedRowsCount] = useState(0);
  const [isBatchValidationStale, setIsBatchValidationStale] = useState(false);

  const [filterMode, setFilterMode] = useState<RowFilterMode>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [isCommitting, setIsCommitting] = useState(false);
  const [commitError, setCommitError] = useState<{ message: string; rolledBack: boolean } | null>(null);
  const [commitReport, setCommitReport] = useState<ImportCommitReport | null>(null);

  // Sub-modal state for Selective Update review of a single matched student
  const [editingUpdateRowId, setEditingUpdateRowId] = useState<string | null>(null);
  const [draftUpdateSelection, setDraftUpdateSelection] = useState<SelectiveUpdateSelection>(
    defaultUpdateSelection()
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const numeralStyle = getActiveNumeralStyle();

  React.useEffect(() => {
    if (isOpen && !importYearId && (defaultAcademicYearId || currentYear?.id)) {
      setImportYearId(defaultAcademicYearId || currentYear?.id || '');
    }
  }, [isOpen, importYearId, defaultAcademicYearId, currentYear?.id]);

  // Indexed lookup table cached per DB snapshot & target academic year (O(M) once, not per keystroke)
  const dbIndex = useMemo(
    () => buildStudentDbIndex(students, classes, sections, academicYears, importYearId),
    [students, classes, sections, academicYears, importYearId]
  );

  const targetYearClasses = useMemo(
    () => filterClassesByAcademicYear(classes, importYearId, currentYear?.id),
    [classes, importYearId, currentYear?.id]
  );

  const sectionsByClassName = useMemo(() => {
    const map = new Map<string, Section[]>();
    for (const c of targetYearClasses) {
      map.set(
        c.name.trim(),
        sections.filter((s) => s.classId === c.id)
      );
    }
    return map;
  }, [targetYearClasses, sections]);

  const activeExcelRegCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of previewRows) {
      const reg = normalizeRegistrationNumber(r.registrationNumber);
      if (reg) counts.set(reg, (counts.get(reg) || 0) + 1);
    }
    return counts;
  }, [previewRows]);

  const summary = useMemo(
    () => summarizeImportRows(previewRows, removedRowsCount),
    [previewRows, removedRowsCount]
  );

  const reviewRowsCount = useMemo(
    () =>
      previewRows.filter(
        (r) =>
          r.matchStatus !== 'new' ||
          Boolean(r.intraDuplicate) ||
          r.isEditedSinceValidation
      ).length,
    [previewRows]
  );

  const filteredRows = useMemo(() => {
    if (filterMode === 'errors') {
      return previewRows.filter((r) => !r.isValid || r.isEditedSinceValidation);
    }
    if (filterMode === 'review') {
      return previewRows.filter(
        (r) =>
          r.matchStatus !== 'new' ||
          Boolean(r.intraDuplicate) ||
          r.isEditedSinceValidation
      );
    }
    return previewRows;
  }, [previewRows, filterMode]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, safePage, pageSize]);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [filterMode, pageSize]);

  React.useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const resetAllState = () => {
    setStage('upload');
    setImportedFileName('');
    setIsParsingExcel(false);
    setFileError(null);
    setPreviewRows([]);
    setRemovedRowsCount(0);
    setIsBatchValidationStale(false);
    setFilterMode('all');
    setCurrentPage(1);
    setCommitError(null);
    setCommitReport(null);
    setEditingUpdateRowId(null);
  };

  const handleRequestClose = () => {
    if (isCommitting) return;
    resetAllState();
    onClose();
  };

  const handleTargetYearChange = (newYearId: string) => {
    setImportYearId(newYearId);
    if (stage === 'preview' && previewRows.length > 0) {
      setIsBatchValidationStale(true);
      setCommitError(null);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportedFileName(file.name);
    setIsParsingExcel(true);
    setFileError(null);
    setCommitError(null);

    const extracted = await extractRawRowsFromExcelFile(file);
    if (!extracted.success) {
      setIsParsingExcel(false);
      setFileError(extracted.errorMessage || 'تعذر قراءة ملف Excel.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const validated = validateAndClassifyImportRows(extracted.rows, dbIndex);
    setPreviewRows(validated);
    setRemovedRowsCount(0);
    setIsBatchValidationStale(false);
    setFilterMode('all');
    setCurrentPage(1);
    setStage('preview');
    setIsParsingExcel(false);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Explicit single-row local edit ONLY — never queries SQLite or re-runs full-batch similarity on keystroke
  const handleEditRowField = (rowId: string, field: EditableRowField, value: string) => {
    setPreviewRows((prev) =>
      prev.map((row) =>
        row.rowId === rowId
          ? {
              ...row,
              [field]: value,
              isEditedSinceValidation: true,
              updateConfirmed: field === 'name' || field === 'registrationNumber' || field === 'fatherPhone' || field === 'birthDate'
                ? false
                : row.updateConfirmed,
            }
          : row
      )
    );
    setIsBatchValidationStale(true);
    setCommitError(null);
  };

  // Explicit batch re-check triggered only when user clicks «إعادة الفحص»
  const handleRevalidateBatch = () => {
    const rechecked = validateAndClassifyImportRows(previewRows, dbIndex);
    setPreviewRows(rechecked);
    setIsBatchValidationStale(false);
    setCommitError(null);
  };

  // Remove row ONLY from the current import batch (never from DB)
  const handleRemoveRowFromBatch = (rowId: string) => {
    const targetRow = previewRows.find((r) => r.rowId === rowId);
    const nextRows = previewRows.filter((r) => r.rowId !== rowId);
    setPreviewRows(nextRows);
    setRemovedRowsCount((c) => c + 1);
    setCommitError(null);

    if (editingUpdateRowId === rowId) {
      setEditingUpdateRowId(null);
    }

    // If the deleted row had duplicate peer links or errors, mark stale so surviving peers re-check cleanly
    if (targetRow && (targetRow.intraDuplicate || targetRow.errors.length > 0)) {
      setIsBatchValidationStale(true);
    }
  };

  // Resolve potential match ("نفس الشخص" vs "شخصان مختلفان")
  const handleResolveIdentity = (
    rowId: string,
    resolution: 'same_person' | 'different_people',
    candidateId?: string
  ) => {
    const updated = previewRows.map((r) => {
      if (r.rowId !== rowId) return r;
      if (resolution === 'different_people') {
        return {
          ...r,
          identityResolution: 'different_people' as const,
          resolvedCandidateId: undefined,
          matchedStudent: undefined,
          matchStatus: 'new' as const,
          matchConfidence: 'none' as const,
          importAction: 'create_new' as const,
          newYearEnrollmentConfirmed: false,
          updateConfirmed: false,
          selectedUpdateFields: defaultUpdateSelection(),
        };
      }
      return {
        ...r,
        identityResolution: 'same_person' as const,
        resolvedCandidateId: candidateId || r.candidateMatches[0]?.student.id,
      };
    });
    // Re-classify using cached dbIndex so matched status reflects same-year vs previous-year immediately
    const revalidated = validateAndClassifyImportRows(updated, dbIndex);
    setPreviewRows(revalidated);
    setIsBatchValidationStale(false);
    setCommitError(null);
  };

  // Resolve intra-Excel name/diff-reg warning as two distinct students
  const handleResolveIntraDuplicateDifferent = (rowId: string) => {
    setPreviewRows((prev) =>
      prev.map((r) => {
        if (r.rowId !== rowId || !r.intraDuplicate) return r;
        if (r.intraDuplicate.kind === 'duplicate_reg') return r;
        const resolvedMsg = r.intraDuplicate.message;
        return {
          ...r,
          intraDuplicate: { ...r.intraDuplicate, resolvedAsDifferent: true },
          errors: r.errors.filter((e) => e !== resolvedMsg),
          warnings: r.warnings.filter((w) => w !== resolvedMsg),
          isValid: r.errors.filter((e) => e !== resolvedMsg).length === 0,
        };
      })
    );
    setCommitError(null);
  };

  // Toggle action for previous academic year student
  const handlePreviousYearActionChange = (
    rowId: string,
    action: 'enroll_new_year' | 'skip',
    confirmed: boolean
  ) => {
    setPreviewRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? {
              ...r,
              importAction: action,
              newYearEnrollmentConfirmed: action === 'enroll_new_year' ? confirmed : false,
            }
          : r
      )
    );
    setCommitError(null);
  };

  // Convenient explicit confirmation for all returning students currently set to enroll
  const handleConfirmAllReturningStudents = () => {
    setPreviewRows((prev) =>
      prev.map((r) =>
        r.matchStatus === 'previous_academic_year' && r.importAction === 'enroll_new_year'
          ? { ...r, newYearEnrollmentConfirmed: true }
          : r
      )
    );
    setCommitError(null);
  };

  // Change action for existing student in target year
  const handleExistingStudentActionChange = (rowId: string, action: 'skip' | 'update_existing') => {
    if (action === 'skip') {
      setPreviewRows((prev) =>
        prev.map((r) =>
          r.rowId === rowId
            ? {
                ...r,
                importAction: 'skip',
                updateConfirmed: false,
                selectedUpdateFields: defaultUpdateSelection(),
              }
            : r
        )
      );
      setCommitError(null);
      return;
    }

    const row = previewRows.find((r) => r.rowId === rowId);
    if (!row || !row.matchedStudent) return;
    setEditingUpdateRowId(rowId);
    setDraftUpdateSelection({ ...row.selectedUpdateFields });
  };

  const editingUpdateRow = useMemo(
    () => previewRows.find((r) => r.rowId === editingUpdateRowId) || null,
    [previewRows, editingUpdateRowId]
  );

  const editingUpdateDiffs = useMemo(() => {
    if (!editingUpdateRow || !editingUpdateRow.matchedStudent) return [];
    return computeStudentFieldDiffs(
      editingUpdateRow,
      editingUpdateRow.matchedStudent.student,
      dbIndex,
      activeExcelRegCounts
    );
  }, [editingUpdateRow, dbIndex, activeExcelRegCounts]);

  const handleSaveSelectiveUpdateChoice = () => {
    if (!editingUpdateRow) return;
    const anyValidSelected = editingUpdateDiffs.some(
      (d) => d.canSelect && draftUpdateSelection[d.field]
    );
    if (!anyValidSelected) return;

    setPreviewRows((prev) =>
      prev.map((r) =>
        r.rowId === editingUpdateRow.rowId
          ? {
              ...r,
              importAction: 'update_existing',
              selectedUpdateFields: { ...draftUpdateSelection },
              updateConfirmed: true,
              warnings: r.warnings.filter(
                (w) => w !== 'تم اختيار التحديث دون تحديد حقول صالحة للتعديل.'
              ),
            }
          : r
      )
    );
    setEditingUpdateRowId(null);
    setCommitError(null);
  };

  // Commit final batch atomically
  const handleCommitImport = async () => {
    if (isCommitting || isBatchValidationStale) return;
    if (!importYearId) {
      setCommitError({ message: 'يرجى تحديد العام الدراسي المستهدف.', rolledBack: false });
      return;
    }

    setIsCommitting(true);
    setCommitError(null);

    try {
      // Build fresh live index right before commit so concurrent DB writes are verified
      const liveState = db.getState();
      const liveIndex = buildStudentDbIndex(
        liveState.students,
        liveState.classes,
        liveState.sections,
        liveState.academicYears,
        importYearId
      );
      const existingYearCount = liveState.students.filter(
        (st) => st.academicYearId === importYearId
      ).length;

      const prepared = prepareImportTransaction(previewRows, liveIndex, existingYearCount);
      if (!prepared.ok) {
        setCommitError({
          message: prepared.blockingErrors[0] || 'تعذر تنفيذ الاستيراد لوجود أخطاء غير محلولة.',
          rolledBack: false,
        });
        setIsCommitting(false);
        return;
      }

      const targetYearName =
        academicYears.find((y) => y.id === importYearId)?.name || importYearId;

      const report = await db.executeStudentImportTransactionBatch({
        academicYearId: importYearId,
        academicYearName: targetYearName,
        newStudents: prepared.newStudents,
        updates: prepared.updates,
        skippedCount: prepared.skippedCount,
        removedCount: removedRowsCount,
      });

      if (!report.success) {
        setCommitError({
          message: report.errorMessage || 'فشلت عملية حفظ دفعة الاستيراد وتم التراجع عنها.',
          rolledBack: report.rolledBack,
        });
        setIsCommitting(false);
        return;
      }

      setCommitReport(report);
      setStage('done');
      onImportSuccessToast?.(
        `اكتمل الاستيراد: إضافة ${report.addedCount} وتحديث ${report.updatedCount} بنجاح.`
      );
    } catch (err: any) {
      setCommitError({
        message: err?.message || 'حدث خطأ غير متوقع وتم إيقاف الاستيراد دون حفظ تغييرات جزئية.',
        rolledBack: true,
      });
    } finally {
      setIsCommitting(false);
    }
  };

  if (!isOpen) return null;

  const canCommit =
    !isCommitting &&
    !isBatchValidationStale &&
    previewRows.length > 0 &&
    summary.errorRowsCount === 0 &&
    summary.pendingReviewCount === 0 &&
    summary.readyToAddCount + summary.readyToEnrollCount + summary.readyToUpdateCount > 0;

  const unconfirmedReturningCount = previewRows.filter(
    (r) =>
      r.matchStatus === 'previous_academic_year' &&
      r.importAction === 'enroll_new_year' &&
      !r.newYearEnrollmentConfirmed
  ).length;

  const renderMatchStatusBadge = (row: ImportPreviewRow) => {
    switch (row.matchStatus) {
      case 'new':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#059669] dark:text-[#00D878]">
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            <span>طالب جديد</span>
          </span>
        );
      case 'existing_same_class_section':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#3156C9] dark:text-[#60A5FA]">
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
            <span>موجود بنفس الصف والشعبة</span>
          </span>
        );
      case 'existing_other_class_section':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#B45309] dark:text-[#FBBF24]">
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>موجود بصف/شعبة أخرى</span>
          </span>
        );
      case 'previous_academic_year':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#4F46E5] dark:text-[#A5B4FC]">
            <History className="w-3.5 h-3.5 shrink-0" />
            <span>مسجل في سنة سابقة</span>
          </span>
        );
      case 'potential_match':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#C2410C] dark:text-[#FB923C]">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>تطابق محتمل</span>
          </span>
        );
    }
  };

  return (
    <MotionModal
      key="import-students-modal"
      backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 dark:bg-black/80 backdrop-blur-sm p-3 sm:p-5"
      panelClassName={`w-full ${
        stage === 'preview' ? 'max-w-[96vw] xl:max-w-7xl' : 'max-w-3xl'
      } bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[16px] shadow-2xl p-5 sm:p-6 text-[#1E293B] dark:text-[#FFFFFF] flex flex-col gap-4 max-h-[94dvh] overflow-hidden`}
      onBackdropClick={handleRequestClose}
    >
      {/* Modal Header */}
      <div className="flex items-center justify-between border-b border-[#DCE3ED] dark:border-[#242424] pb-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-2.5 w-11 h-11 rounded-xl bg-[#E8EFFF] dark:bg-[#080808] border border-[#D3DFFF] dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">
              استيراد الطلبة من ملف Excel
            </h3>
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
              {stage === 'upload' &&
                'معاينة تفاعلية، كشف التشابه والتكرار، فصل هوية السنوات، والتحديث الانتقائي الآمن'}
              {stage === 'preview' &&
                `الملف: ${importedFileName || 'ملف Excel'} — مراجعة البيانات وتعديلها قبل الحفظ الذري`}
              {stage === 'done' && 'تقرير نتائج الاستيراد والتوزيع النهائي'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleRequestClose}
          disabled={isCommitting}
          className="p-2 text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] rounded-lg cursor-pointer disabled:opacity-50"
          aria-label="إغلاق"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* =========================================================
          STAGE 1: UPLOAD & TARGET YEAR SELECTION
         ========================================================= */}
      {stage === 'upload' && (
        <div className="flex flex-col gap-4 overflow-y-auto pr-1">
          <div className="bg-[#F8FAFC] dark:bg-[#080808] p-4 rounded-xl border border-[#DCE3ED] dark:border-[#242424] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="flex-1 max-w-sm">
              <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5">
                العام الدراسي المستهدف للاستيراد
              </label>
              <div className="relative">
                <select
                  value={importYearId}
                  onChange={(e) => handleTargetYearChange(e.target.value)}
                  className="w-full h-10 px-3 pl-8 text-xs bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-bold appearance-none cursor-pointer focus:border-[#3976DB] dark:focus:border-[#00D878] focus:outline-none"
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2.5 top-3 pointer-events-none" />
              </div>
            </div>

            <button
              type="button"
              onClick={downloadStudentTemplate}
              className="h-10 px-4 rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#151515] hover:bg-[#EDF1F7] dark:hover:bg-[#1E1E1E] text-xs font-bold text-[#3156C9] dark:text-[#00D878] flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>تنزيل القالب الرسمي الموحد</span>
            </button>
          </div>

          <div
            onClick={() => !isParsingExcel && fileInputRef.current?.click()}
            className="border-2 border-dashed border-[#DCE3ED] dark:border-[#242424] hover:border-[#3156C9] dark:hover:border-[#00D878] bg-[#F8FAFC] dark:bg-[#080808] hover:bg-[#3156C9]/5 dark:hover:bg-[#151515] p-8 rounded-xl flex flex-col items-center justify-center text-center cursor-pointer transition-colors group"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx, .xls"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-xl bg-[#EDF1F7] dark:bg-[#0D0D0D] border border-transparent dark:border-[#242424] group-hover:bg-[#3156C9]/12 dark:group-hover:bg-[#00D878]/15 flex items-center justify-center text-[#64748B] dark:text-[#A3A3A3] group-hover:text-[#3156C9] dark:group-hover:text-[#00D878] mb-3 transition-colors">
              <Upload className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-[#1E293B] dark:text-[#FFFFFF]">
              {isParsingExcel ? 'جاري قراءة الملف وتحليل السجلات...' : 'انقر لاختيار ملف Excel (.xlsx أو .xls)'}
            </p>
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1">
              يدعم: اسم الطالب، الصف، الشعبة، تاريخ التولد، رقم القيد، رقم هاتف الأب
            </p>
          </div>

          {fileError && (
            <div className="bg-[#E35D6A]/10 dark:bg-[#E35D6A]/15 border border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A] p-3.5 rounded-xl text-xs flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{fileError}</span>
            </div>
          )}

          <div className="flex justify-end pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
            <MotionButton
              type="button"
              onClick={handleRequestClose}
              className="px-4 py-2 text-xs font-bold rounded-xl bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer"
            >
              إغلاق
            </MotionButton>
          </div>
        </div>
      )}

      {/* =========================================================
          STAGE 2: INTERACTIVE PREVIEW, EDITING, MATCHING & DIFFS
         ========================================================= */}
      {stage === 'preview' && (
        <div className="flex flex-col gap-3 flex-1 min-h-0">
          {/* Top Controls: Target Year + Upload Another + Re-validate */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#F8FAFC] dark:bg-[#080808] px-3.5 py-2.5 rounded-xl border border-[#DCE3ED] dark:border-[#242424] shrink-0">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">العام الدراسي:</span>
                <select
                  value={importYearId}
                  onChange={(e) => handleTargetYearChange(e.target.value)}
                  disabled={isCommitting}
                  className="h-8 px-2.5 text-xs bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF] font-bold cursor-pointer focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isCommitting}
                className="h-8 px-3 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#151515] hover:bg-[#EDF1F7] dark:hover:bg-[#1F1F1F] text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>تغيير الملف</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx, .xls"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {unconfirmedReturningCount > 0 && (
                <button
                  type="button"
                  onClick={handleConfirmAllReturningStudents}
                  disabled={isCommitting}
                  className="h-8 px-3 rounded-lg border border-[#4F46E5]/30 dark:border-[#818CF8]/40 bg-[#EEF2FF] dark:bg-[#1E1B4B]/40 text-xs font-bold text-[#4338CA] dark:text-[#C7D2FE] hover:opacity-90 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    اعتماد تسجيل العائدين ({formatDisplayNumber(unconfirmedReturningCount, numeralStyle)})
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleRevalidateBatch}
                disabled={isCommitting || previewRows.length === 0}
                className={`h-8 px-3.5 rounded-lg text-xs font-black flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isBatchValidationStale
                    ? 'bg-[#D97706] hover:bg-[#B45309] text-white shadow-sm'
                    : 'bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#151515] dark:hover:bg-[#1F1F1F] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF]'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>إعادة الفحص</span>
              </button>
            </div>
          </div>

          {/* Live Stats Strip (Clean unboxed tabular-nums metrics) */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#475569] dark:text-[#A3A3A3] shrink-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-medium">
              <span>
                النشطة: <strong className="font-mono tabular-nums text-[#1E293B] dark:text-[#FFFFFF]">{formatDisplayNumber(summary.totalActiveRows, numeralStyle)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                صالحة: <strong className="font-mono tabular-nums text-[#059669] dark:text-[#00D878]">{formatDisplayNumber(summary.validRowsCount, numeralStyle)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                أخطاء: <strong className="font-mono tabular-nums text-[#C83D4B] dark:text-[#E35D6A]">{formatDisplayNumber(summary.errorRowsCount, numeralStyle)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                محذوفة من الدفعة: <strong className="font-mono tabular-nums text-[#1E293B] dark:text-[#FFFFFF]">{formatDisplayNumber(summary.removedRowsCount, numeralStyle)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                إضافة جديدة: <strong className="font-mono tabular-nums text-[#059669] dark:text-[#00D878]">{formatDisplayNumber(summary.readyToAddCount, numeralStyle)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                تسجيل عائدين: <strong className="font-mono tabular-nums text-[#4F46E5] dark:text-[#A5B4FC]">{formatDisplayNumber(summary.readyToEnrollCount, numeralStyle)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                تحديث بيانات: <strong className="font-mono tabular-nums text-[#B45309] dark:text-[#FBBF24]">{formatDisplayNumber(summary.readyToUpdateCount, numeralStyle)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                تخطي: <strong className="font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3]">{formatDisplayNumber(summary.skippedCount, numeralStyle)}</strong>
              </span>
              {summary.pendingReviewCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    تتطلب قراراً: <strong className="font-mono tabular-nums text-[#C2410C] dark:text-[#FB923C]">{formatDisplayNumber(summary.pendingReviewCount, numeralStyle)}</strong>
                  </span>
                </>
              )}
            </div>

            {/* Filter Toggle */}
            <div className="flex items-center gap-1 bg-[#EDF1F7] dark:bg-[#080808] p-1 rounded-lg border border-[#DCE3ED] dark:border-[#242424]">
              <Filter className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3] mx-1 shrink-0" />
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                  filterMode === 'all'
                    ? 'bg-white dark:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] shadow-xs'
                    : 'text-[#64748B] dark:text-[#A3A3A3]'
                }`}
              >
                الكل ({formatDisplayNumber(previewRows.length, numeralStyle)})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('errors')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                  filterMode === 'errors'
                    ? 'bg-white dark:bg-[#151515] text-[#C83D4B] dark:text-[#E35D6A] shadow-xs'
                    : 'text-[#64748B] dark:text-[#A3A3A3]'
                }`}
              >
                الأخطاء ({formatDisplayNumber(summary.errorRowsCount, numeralStyle)})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('review')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                  filterMode === 'review'
                    ? 'bg-white dark:bg-[#151515] text-[#B45309] dark:text-[#FBBF24] shadow-xs'
                    : 'text-[#64748B] dark:text-[#A3A3A3]'
                }`}
              >
                المطابقات والمراجعة ({formatDisplayNumber(reviewRowsCount, numeralStyle)})
              </button>
            </div>
          </div>

          {/* Stale validation warning */}
          {isBatchValidationStale && (
            <div className="bg-[#FEF3C7] dark:bg-[#451A03]/45 border border-[#F59E0B]/40 text-[#92400E] dark:text-[#FDE68A] px-3.5 py-2.5 rounded-xl text-xs flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  تم تعديل بيانات في المعاينة بعد آخر فحص. اضغط <strong>«إعادة الفحص»</strong> لتحديث التحقق والمطابقات قبل الاعتماد النهائي.
                </span>
              </div>
              <button
                type="button"
                onClick={handleRevalidateBatch}
                className="px-3 py-1 rounded-lg bg-[#D97706] hover:bg-[#B45309] text-white text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                إعادة الفحص الآن
              </button>
            </div>
          )}

          {/* Commit Failure / Rollback Error Alert */}
          {commitError && (
            <div className="bg-[#E35D6A]/10 dark:bg-[#E35D6A]/15 border border-[#E35D6A]/40 text-[#C83D4B] dark:text-[#FCA5A5] px-3.5 py-2.5 rounded-xl text-xs flex items-start gap-2.5 shrink-0">
              <RotateCcw className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-0.5">
                <strong className="font-bold">
                  {commitError.rolledBack
                    ? 'فشلت عملية الحفظ وتم التراجع عن المعاملة بالكامل (0 سجلات محفوظة)'
                    : 'تعذر إتمام الاستيراد'}
                </strong>
                <span>{commitError.message}</span>
              </div>
            </div>
          )}

          {/* Shared datalists for lightweight inline class suggestions without inflating per-row DOM */}
          <datalist id="import-target-classes-list">
            {targetYearClasses.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>

          {/* Paginated Editable Preview Table */}
          <div className="flex-1 min-h-0 border border-[#DCE3ED] dark:border-[#242424] rounded-xl overflow-auto bg-white dark:bg-[#0D0D0D]">
            {paginatedRows.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#64748B] dark:text-[#A3A3A3]">
                لا توجد صفوف مطابقة للتصفية المحددة.
              </div>
            ) : (
              <table className="w-full text-xs text-right border-collapse min-w-[1040px]">
                <thead className="bg-[#EDF1F7] dark:bg-[#151515] sticky top-0 z-10 border-b border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#FFFFFF]">
                  <tr>
                    <th className="p-2.5 w-14 text-center">الصف</th>
                    <th className="p-2.5 min-w-[180px]">اسم الطالب</th>
                    <th className="p-2.5 w-36">الصف الدراسي</th>
                    <th className="p-2.5 w-28">الشعبة</th>
                    <th className="p-2.5 w-28">تاريخ التولد</th>
                    <th className="p-2.5 w-28">رقم القيد</th>
                    <th className="p-2.5 w-32">هاتف الأب</th>
                    <th className="p-2.5 min-w-[290px]">الحالة والمطابقة والإجراء</th>
                    <th className="p-2.5 w-12 text-center">إزالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424]">
                  {paginatedRows.map((row) => {
                    const classSections = sectionsByClassName.get(row.className.trim()) || [];
                    const rowHasError = !row.isValid || row.isEditedSinceValidation;
                    const rowBgClass = !row.isValid
                      ? 'bg-[#FFF1F2]/70 dark:bg-[#4C0519]/20'
                      : row.isEditedSinceValidation
                      ? 'bg-[#FFFBEB]/60 dark:bg-[#451A03]/20'
                      : 'hover:bg-[#F8FAFC] dark:hover:bg-[#151515]';

                    return (
                      <tr key={row.rowId} className={`align-top ${rowBgClass}`}>
                        <td className="p-2 text-center font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3]">
                          <div>{formatDisplayNumber(row.rowNumber, numeralStyle)}</div>
                          {row.isEditedSinceValidation && (
                            <span
                              title="معدّل بانتظار إعادة الفحص"
                              className="inline-flex items-center gap-0.5 text-[10px] text-[#B45309] dark:text-[#FBBF24] font-bold mt-0.5"
                            >
                              <Edit3 className="w-3 h-3" />
                              معدّل
                            </span>
                          )}
                        </td>

                        {/* Name */}
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) => handleEditRowField(row.rowId, 'name', e.target.value)}
                            disabled={isCommitting}
                            aria-label={`اسم الطالب للصف ${row.rowNumber}`}
                            className={`w-full h-8 px-2 text-xs rounded-lg border bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] font-semibold focus:outline-none ${
                              rowHasError && !row.name.trim()
                                ? 'border-[#E35D6A]'
                                : 'border-[#DCE3ED] dark:border-[#242424] focus:border-[#3156C9] dark:focus:border-[#00D878]'
                            }`}
                          />
                        </td>

                        {/* Class */}
                        <td className="p-1.5">
                          <input
                            type="text"
                            list="import-target-classes-list"
                            value={row.className}
                            onChange={(e) => handleEditRowField(row.rowId, 'className', e.target.value)}
                            disabled={isCommitting}
                            aria-label={`الصف الدراسي للصف ${row.rowNumber}`}
                            className="w-full h-8 px-2 text-xs rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
                          />
                        </td>

                        {/* Section */}
                        <td className="p-1.5">
                          {classSections.length > 0 ? (
                            <>
                              <input
                                type="text"
                                list={`sec-list-${row.rowId}`}
                                value={row.sectionName}
                                onChange={(e) =>
                                  handleEditRowField(row.rowId, 'sectionName', e.target.value)
                                }
                                disabled={isCommitting}
                                aria-label={`الشعبة للصف ${row.rowNumber}`}
                                className="w-full h-8 px-2 text-xs rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
                              />
                              <datalist id={`sec-list-${row.rowId}`}>
                                {classSections.map((s) => (
                                  <option key={s.id} value={s.name} />
                                ))}
                              </datalist>
                            </>
                          ) : (
                            <input
                              type="text"
                              value={row.sectionName}
                              onChange={(e) =>
                                handleEditRowField(row.rowId, 'sectionName', e.target.value)
                              }
                              disabled={isCommitting}
                              placeholder="—"
                              aria-label={`الشعبة للصف ${row.rowNumber}`}
                              className="w-full h-8 px-2 text-xs rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
                            />
                          )}
                        </td>

                        {/* Birth Date */}
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={row.birthDate}
                            onChange={(e) =>
                              handleEditRowField(row.rowId, 'birthDate', e.target.value)
                            }
                            placeholder="YYYY-MM-DD"
                            disabled={isCommitting}
                            aria-label={`تاريخ التولد للصف ${row.rowNumber}`}
                            className="w-full h-8 px-2 text-xs font-mono tabular-nums rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
                          />
                        </td>

                        {/* Registration Number */}
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={row.registrationNumber}
                            onChange={(e) =>
                              handleEditRowField(row.rowId, 'registrationNumber', e.target.value)
                            }
                            disabled={isCommitting}
                            aria-label={`رقم القيد للصف ${row.rowNumber}`}
                            className="w-full h-8 px-2 text-xs font-mono tabular-nums rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
                          />
                        </td>

                        {/* Father Phone */}
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={row.fatherPhone}
                            onChange={(e) =>
                              handleEditRowField(row.rowId, 'fatherPhone', e.target.value)
                            }
                            disabled={isCommitting}
                            aria-label={`هاتف الأب للصف ${row.rowNumber}`}
                            className="w-full h-8 px-2 text-xs font-mono tabular-nums rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
                          />
                        </td>

                        {/* Match Status, Warnings, Errors & Actions */}
                        <td className="p-2 flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2">
                            {renderMatchStatusBadge(row)}
                            {row.matchedStudent && (
                              <span className="text-[10px] font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3]">
                                تطابق {Math.round(row.matchedStudent.similarityScore * 100)}%
                              </span>
                            )}
                          </div>

                          {/* Validation errors */}
                          {row.errors.length > 0 && (
                            <div className="text-[11px] text-[#C83D4B] dark:text-[#FCA5A5] font-medium space-y-0.5">
                              {row.errors.map((err, idx) => (
                                <div key={idx}>• {err}</div>
                              ))}
                            </div>
                          )}

                          {/* Intra-Excel duplicate alert */}
                          {row.intraDuplicate && !row.intraDuplicate.resolvedAsDifferent && (
                            <div className="p-2 rounded-lg bg-[#FEF3C7]/70 dark:bg-[#451A03]/40 border border-[#F59E0B]/30 text-[11px] text-[#92400E] dark:text-[#FDE68A] flex flex-col gap-1">
                              <span>{row.intraDuplicate.message}</span>
                              {row.intraDuplicate.kind !== 'duplicate_reg' && (
                                <button
                                  type="button"
                                  onClick={() => handleResolveIntraDuplicateDifferent(row.rowId)}
                                  className="self-start px-2 py-0.5 rounded bg-white dark:bg-[#0D0D0D] border border-[#F59E0B]/40 text-[10px] font-bold text-[#92400E] dark:text-[#FDE68A] cursor-pointer"
                                >
                                  تأكيد أنهما شخصان مختلفان
                                </button>
                              )}
                            </div>
                          )}

                          {/* Matched DB record details */}
                          {row.matchedStudent && (
                            <div className="p-2 rounded-lg bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-[11px] text-[#475569] dark:text-[#A3A3A3] flex flex-col gap-1">
                              <div className="font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                                المطابق بالقاعدة: {row.matchedStudent.student.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span>{row.matchedStudent.academicYearName}</span>
                                <span>·</span>
                                <span>
                                  {row.matchedStudent.className} - {row.matchedStudent.sectionName}
                                </span>
                                {row.matchedStudent.student.registrationNumber && (
                                  <>
                                    <span>·</span>
                                    <span className="font-mono tabular-nums">
                                      قيد: {row.matchedStudent.student.registrationNumber}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Action controls for potential_match */}
                          {row.matchStatus === 'potential_match' &&
                            row.identityResolution === 'pending' && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {row.candidateMatches.length > 1 && (
                                  <select
                                    value={row.resolvedCandidateId || row.candidateMatches[0]?.student.id}
                                    onChange={(e) =>
                                      handleResolveIdentity(row.rowId, 'same_person', e.target.value)
                                    }
                                    className="h-7 px-2 text-[11px] rounded-md border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF]"
                                  >
                                    {row.candidateMatches.map((cand) => (
                                      <option key={cand.student.id} value={cand.student.id}>
                                        {cand.student.name} ({cand.academicYearName})
                                      </option>
                                    ))}
                                  </select>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleResolveIdentity(
                                      row.rowId,
                                      'same_person',
                                      row.matchedStudent?.student.id
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-md bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-[11px] font-bold whitespace-nowrap cursor-pointer"
                                >
                                  نفس الشخص
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleResolveIdentity(row.rowId, 'different_people')}
                                  className="px-2.5 py-1 rounded-md bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#151515] dark:hover:bg-[#222222] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] text-[11px] font-bold whitespace-nowrap cursor-pointer"
                                >
                                  شخصان مختلفان
                                </button>
                              </div>
                            )}

                          {/* Action controls for previous_academic_year */}
                          {row.matchStatus === 'previous_academic_year' && (
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              <select
                                value={row.importAction}
                                onChange={(e) =>
                                  handlePreviousYearActionChange(
                                    row.rowId,
                                    e.target.value as 'enroll_new_year' | 'skip',
                                    e.target.value === 'enroll_new_year'
                                      ? row.newYearEnrollmentConfirmed
                                      : false
                                  )
                                }
                                className="h-7 px-2 text-[11px] rounded-md border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF]"
                              >
                                <option value="enroll_new_year">تسجيل للسنة الجديدة</option>
                                <option value="skip">تخطي</option>
                              </select>
                              {row.importAction === 'enroll_new_year' && (
                                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#4338CA] dark:text-[#C7D2FE] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={row.newYearEnrollmentConfirmed}
                                    onChange={(e) =>
                                      handlePreviousYearActionChange(
                                        row.rowId,
                                        'enroll_new_year',
                                        e.target.checked
                                      )
                                    }
                                    className="rounded border-[#4F46E5]"
                                  />
                                  <span>تأكيد تسجيل العائد</span>
                                </label>
                              )}
                            </div>
                          )}

                          {/* Action controls for existing student in target year */}
                          {(row.matchStatus === 'existing_same_class_section' ||
                            row.matchStatus === 'existing_other_class_section') && (
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              <select
                                value={row.importAction}
                                onChange={(e) =>
                                  handleExistingStudentActionChange(
                                    row.rowId,
                                    e.target.value as 'skip' | 'update_existing'
                                  )
                                }
                                className="h-7 px-2 text-[11px] rounded-md border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF]"
                              >
                                <option value="skip">تخطي (عدم التعديل)</option>
                                <option value="update_existing">تحديث بيانات الطالب</option>
                              </select>

                              {row.importAction === 'update_existing' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingUpdateRowId(row.rowId);
                                    setDraftUpdateSelection({ ...row.selectedUpdateFields });
                                  }}
                                  className="px-2.5 py-1 rounded-md border border-[#F59E0B]/40 bg-[#FEF3C7] dark:bg-[#451A03]/50 text-[#92400E] dark:text-[#FDE68A] text-[11px] font-bold whitespace-nowrap cursor-pointer"
                                >
                                  {row.updateConfirmed
                                    ? 'تعديل الحقول المختارة ✓'
                                    : 'اختيار الحقول للتحديث'}
                                </button>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Remove from batch ONLY */}
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveRowFromBatch(row.rowId)}
                            disabled={isCommitting}
                            title="حذف هذا السجل من دفعة الاستيراد فقط (لن يُحذف من قاعدة البيانات)"
                            aria-label={`حذف الصف ${row.rowNumber} من الدفعة`}
                            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#C83D4B] dark:text-[#A3A3A3] dark:hover:text-[#E35D6A] hover:bg-[#FEE2E2]/60 dark:hover:bg-[#4C0519]/40 cursor-pointer disabled:opacity-40"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Pagination & Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#DCE3ED] dark:border-[#242424] shrink-0">
            {/* Pagination Controls */}
            <div className="flex items-center gap-2 text-xs text-[#64748B] dark:text-[#A3A3A3]">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="p-1.5 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] disabled:opacity-40 cursor-pointer"
                aria-label="الصفحة السابقة"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="font-mono tabular-nums">
                صفحة {formatDisplayNumber(safePage, numeralStyle)} من{' '}
                {formatDisplayNumber(totalPages, numeralStyle)}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="p-1.5 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] disabled:opacity-40 cursor-pointer"
                aria-label="الصفحة التالية"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="h-8 px-2 text-xs rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF]"
                aria-label="عدد الصفوف في الصفحة"
              >
                {PAGE_SIZE_OPTIONS.map((sz) => (
                  <option key={sz} value={sz}>
                    {formatDisplayNumber(sz, numeralStyle)} / صفحة
                  </option>
                ))}
              </select>
            </div>

            {/* Commit & Cancel */}
            <div className="flex items-center gap-2.5">
              <MotionButton
                type="button"
                onClick={handleRequestClose}
                disabled={isCommitting}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                إلغاء
              </MotionButton>

              <MotionButton
                type="button"
                onClick={handleCommitImport}
                disabled={!canCommit}
                className="px-5 py-2 text-xs font-black rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black disabled:opacity-50 disabled:cursor-not-allowed shadow-sm flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Check className="w-4 h-4" />
                <span>
                  {isCommitting
                    ? 'جاري الحفظ الذري...'
                    : `اعتماد الاستيراد (${formatDisplayNumber(
                        summary.readyToAddCount +
                          summary.readyToEnrollCount +
                          summary.readyToUpdateCount,
                        numeralStyle
                      )})`}
                </span>
              </MotionButton>
            </div>
          </div>

          {/* Selective Field Update Review Overlay */}
          {editingUpdateRow && editingUpdateRow.matchedStudent && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 dark:bg-black/80 p-4">
              <div className="w-full max-w-xl bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl shadow-2xl p-5 flex flex-col gap-4 max-h-[88dvh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-[#DCE3ED] dark:border-[#242424] pb-3">
                  <div>
                    <h4 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">
                      تحديث انتقائي لبيانات الطالب
                    </h4>
                    <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
                      {editingUpdateRow.matchedStudent.student.name} (
                      {editingUpdateRow.matchedStudent.className} -{' '}
                      {editingUpdateRow.matchedStudent.sectionName})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingUpdateRowId(null)}
                    className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-xs text-[#475569] dark:text-[#A3A3A3]">
                  اختر الحقول التي ترغب بتحديثها فقط. لن يتم تغيير الصف أو الشعبة أو العام الدراسي أو الدرجات التاريخية، ولن يُسمح بمسح قيمة حالية بقيمة فارغة.
                </p>

                <div className="flex flex-col gap-2">
                  {editingUpdateDiffs.map((diff) => {
                    const checked = diff.canSelect && draftUpdateSelection[diff.field];
                    return (
                      <label
                        key={diff.field}
                        className={`p-3 rounded-xl border flex items-start gap-3 ${
                          diff.canSelect
                            ? 'border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] cursor-pointer'
                            : 'border-[#DCE3ED]/60 dark:border-[#242424]/60 bg-[#F8FAFC]/50 dark:bg-[#080808]/50 opacity-70 cursor-not-allowed'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={!diff.canSelect}
                          checked={checked}
                          onChange={(e) =>
                            setDraftUpdateSelection((prev) => ({
                              ...prev,
                              [diff.field]: e.target.checked,
                            }))
                          }
                          className="mt-1 rounded border-[#3156C9]"
                        />
                        <div className="flex-1 text-xs">
                          <div className="font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                            {diff.label}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1.5">
                            <div className="p-1.5 rounded bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424]">
                              <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] block">
                                القيمة الحالية
                              </span>
                              <span className="font-medium text-[#1E293B] dark:text-[#FFFFFF]">
                                {diff.oldValue || '—'}
                              </span>
                            </div>
                            <div className="p-1.5 rounded bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424]">
                              <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] block">
                                القيمة الجديدة من Excel
                              </span>
                              <span className="font-bold text-[#3156C9] dark:text-[#00D878]">
                                {diff.newValue || '—'}
                              </span>
                            </div>
                          </div>
                          {diff.disabledReason && (
                            <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-1">
                              {diff.disabledReason}
                            </p>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
                  <button
                    type="button"
                    onClick={() => setEditingUpdateRowId(null)}
                    className="px-4 py-2 text-xs font-bold rounded-xl bg-[#EDF1F7] dark:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveSelectiveUpdateChoice}
                    disabled={
                      !editingUpdateDiffs.some(
                        (d) => d.canSelect && draftUpdateSelection[d.field]
                      )
                    }
                    className="px-4 py-2 text-xs font-bold rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    تأكيد التحديث المختار
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================
          STAGE 3: PROFESSIONAL COMPLETION REPORT ('done')
         ========================================================= */}
      {stage === 'done' && commitReport && (
        <div className="flex flex-col gap-5 overflow-y-auto py-2">
          <div className="text-center flex flex-col items-center gap-2 pt-2">
            <div className="w-16 h-16 rounded-full bg-[#10B981]/15 dark:bg-[#00D878]/15 border border-[#10B981]/30 flex items-center justify-center text-[#059669] dark:text-[#00D878]">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <h4 className="text-lg font-black text-[#1E293B] dark:text-[#FFFFFF]">
              اكتمل استيراد وتوزيع الطلاب بنجاح
            </h4>
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
              العام الدراسي المستهدف: <strong className="text-[#1E293B] dark:text-[#FFFFFF]">{commitReport.academicYearName}</strong>
            </p>
          </div>

          {/* Summary Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div data-sa-stat="emerald" className="p-3 rounded-xl bg-[#10B981]/10 dark:bg-[#080808] border border-[#10B981]/30 text-center">
              <span className="text-[11px] text-[#059669] dark:text-[#00D878] font-bold">
                المضافون والمنضمون
              </span>
              <div className="text-xl font-black font-mono tabular-nums text-[#059669] dark:text-[#00D878] mt-1">
                {formatDisplayNumber(commitReport.addedCount, numeralStyle)}
              </div>
            </div>

            <div data-sa-stat="amber" className="p-3 rounded-xl bg-[#F59E0B]/10 dark:bg-[#080808] border border-[#F59E0B]/30 text-center">
              <span className="text-[11px] text-[#B45309] dark:text-[#FBBF24] font-bold">
                السجلات المحدّثة
              </span>
              <div className="text-xl font-black font-mono tabular-nums text-[#B45309] dark:text-[#FBBF24] mt-1">
                {formatDisplayNumber(commitReport.updatedCount, numeralStyle)}
              </div>
            </div>

            <div data-sa-stat="blue" className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-center">
              <span className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] font-bold">
                المتخطاة
              </span>
              <div className="text-xl font-black font-mono tabular-nums text-[#1E293B] dark:text-[#FFFFFF] mt-1">
                {formatDisplayNumber(commitReport.skippedCount, numeralStyle)}
              </div>
            </div>

            <div data-sa-stat="rose" className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-center">
              <span className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] font-bold">
                المحذوفة من الدفعة
              </span>
              <div className="text-xl font-black font-mono tabular-nums text-[#1E293B] dark:text-[#FFFFFF] mt-1">
                {formatDisplayNumber(commitReport.removedCount, numeralStyle)}
              </div>
            </div>
          </div>

          {/* Class/Section Distribution Table */}
          {commitReport.distribution.length > 0 && (
            <div className="flex flex-col gap-2">
              <h5 className="text-xs font-black text-[#475569] dark:text-[#A3A3A3]">
                توزيع الطلاب المضافين على الصفوف والشعب
              </h5>
              <div className="border border-[#DCE3ED] dark:border-[#242424] rounded-xl overflow-hidden">
                <table className="w-full text-xs text-right border-collapse">
                  <thead className="bg-[#EDF1F7] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#FFFFFF]">
                    <tr>
                      <th className="p-2.5">الصف</th>
                      <th className="p-2.5">الشعبة</th>
                      <th className="p-2.5 text-center w-36">عدد الطلاب المضافين</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424] bg-white dark:bg-[#0D0D0D]">
                    {commitReport.distribution.map((d) => (
                      <tr key={`${d.classId}-${d.sectionId}`}>
                        <td className="p-2.5 font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                          {d.className}
                        </td>
                        <td className="p-2.5 text-[#475569] dark:text-[#A3A3A3]">
                          {d.sectionName}
                        </td>
                        <td className="p-2.5 text-center font-mono tabular-nums font-black text-[#059669] dark:text-[#00D878]">
                          {formatDisplayNumber(d.addedCount, numeralStyle)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Field-level Update Details */}
          {commitReport.updatedDetails.length > 0 && (
            <div className="flex flex-col gap-2">
              <h5 className="text-xs font-black text-[#475569] dark:text-[#A3A3A3]">
                تفاصيل التحديثات الانتقائية المنفذة
              </h5>
              <div className="max-h-48 overflow-y-auto border border-[#DCE3ED] dark:border-[#242424] rounded-xl divide-y divide-[#DCE3ED] dark:divide-[#242424]">
                {commitReport.updatedDetails.map((upd) => (
                  <div key={upd.studentId} className="p-3 text-xs bg-white dark:bg-[#0D0D0D]">
                    <div className="font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                      {upd.studentName}{' '}
                      <span className="font-normal text-[#64748B] dark:text-[#A3A3A3]">
                        ({upd.className} - {upd.sectionName})
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-col gap-1 text-[11px] text-[#475569] dark:text-[#A3A3A3]">
                      {upd.changes.map((c) => (
                        <div key={c.field}>
                          <strong>{c.label}:</strong>{' '}
                          <span className="line-through opacity-75">{c.oldValue}</span>
                          {' ← '}
                          <span className="font-bold text-[#059669] dark:text-[#00D878]">
                            {c.newValue}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-center pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
            <MotionButton
              type="button"
              onClick={handleRequestClose}
              className="px-6 py-2.5 text-xs font-black rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black cursor-pointer"
            >
              إغلاق والعودة إلى قائمة الطلبة
            </MotionButton>
          </div>
        </div>
      )}
    </MotionModal>
  );
};
