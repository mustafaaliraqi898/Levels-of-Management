import React, { useState, useMemo, useRef } from 'react';
import { Student, StudentStatus, SchoolClass, Section, AcademicYear } from '../../types';
import { StudentStatusBadge } from '../Common/StudentStatusBadge';
import { db } from '../../services/storage';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import { DEFAULT_STUDENT_PAGE_SIZE, areAllStudentIdsSelected, clampStudentPage, getStudentPageCount, getStudentPaginationRange, paginateStudents, toggleFilteredStudentSelection } from '../../utils/studentPagination';
import { downloadStudentTemplate, parseStudentExcelFile, ParsedStudentRow, ExcelParseResult } from '../../services/excelService';
import { formatDisplayNumber, formatNumeralString, getActiveNumeralStyle } from '../../utils/numberFormat';
import { calculateAge, isValidBirthDate } from '../../utils/dateUtils';
import {
  Users,
  Plus,
  Search,
  Trash2,
  Edit,
  ArrowRightLeft,
  FileSpreadsheet,
  Download,
  Upload,
  ChevronDown,
  Check,
  X,
  AlertTriangle,
  CheckCircle2,
  Info,
  Phone,
  FileText,
  Layers,
  ArrowRight,
  Sparkles,
  GraduationCap,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { MotionButton, MotionModal } from '../../motion/primitives';

interface StudentsManagementProps {
  students: Student[];
  classes: SchoolClass[];
  sections: Section[];
  academicYears: AcademicYear[];
  onNavigateToPromotion?: () => void;
}

export const StudentsManagement: React.FC<StudentsManagementProps> = ({
  students,
  classes,
  sections,
  academicYears,
  onNavigateToPromotion,
}) => {
  const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];

  // Filters state
  const [selectedYearId, setSelectedYearId] = useState<string>(currentYear?.id || '');

  // Classes filtered strictly by selected academic year
  const availableClasses = useMemo(() => {
    return filterClassesByAcademicYear(classes, selectedYearId, currentYear?.id);
  }, [classes, selectedYearId, currentYear?.id]);

  const [filterClassId, setFilterClassId] = useState<string>('all');
  const [filterSectionId, setFilterSectionId] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'regular' | 'affiliated'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_STUDENT_PAGE_SIZE);

  // Reset or align filterClassId if selection is not in availableClasses
  React.useEffect(() => {
    if (filterClassId !== 'all' && !availableClasses.some((c) => c.id === filterClassId)) {
      setFilterClassId('all');
      setFilterSectionId('all');
    }
  }, [availableClasses, filterClassId]);

  // Toast notifications
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToastMessage({ type, text });
    setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  };

  // 1. Add Student Modal state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addName, setAddName] = useState('');
  const [addRegNumber, setAddRegNumber] = useState('');
  const [addFatherPhone, setAddFatherPhone] = useState('');
  const [addBirthDate, setAddBirthDate] = useState('');
  const [addClassId, setAddClassId] = useState<string>(availableClasses[0]?.id || '');
  const [addSectionId, setAddSectionId] = useState<string>('');
  const [addStatus, setAddStatus] = useState<StudentStatus>('regular');
  const [addError, setAddError] = useState<string | null>(null);

  // Sync addClassId with availableClasses
  React.useEffect(() => {
    if (availableClasses.length > 0) {
      if (!availableClasses.some((c) => c.id === addClassId)) {
        setAddClassId(availableClasses[0].id);
      }
    } else if (addClassId !== '') {
      setAddClassId('');
    }
  }, [availableClasses, addClassId]);

  // Sync add modal section with selected class
  const addAvailableSections = useMemo(
    () => sections.filter((s) => s.classId === addClassId),
    [sections, addClassId]
  );

  React.useEffect(() => {
    if (addAvailableSections.length === 0) {
      setAddSectionId('');
    } else if (addAvailableSections.length === 1) {
      setAddSectionId(addAvailableSections[0].id);
    } else {
      if (!addAvailableSections.some((s) => s.id === addSectionId)) {
        setAddSectionId('');
      }
    }
  }, [addAvailableSections, addSectionId]);

  // 2. Edit Student Modal state
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [editName, setEditName] = useState('');
  const [editRegNumber, setEditRegNumber] = useState('');
  const [editFatherPhone, setEditFatherPhone] = useState('');
  const [editBirthDate, setEditBirthDate] = useState('');
  const [editClassId, setEditClassId] = useState('');
  const [editSectionId, setEditSectionId] = useState('');
  const [editStatus, setEditStatus] = useState<StudentStatus>('regular');
  const [editError, setEditError] = useState<string | null>(null);

  const editAvailableSections = useMemo(
    () => sections.filter((s) => s.classId === editClassId),
    [sections, editClassId]
  );

  React.useEffect(() => {
    if (!editingStudent) return;
    if (editAvailableSections.length === 0) {
      setEditSectionId('');
    } else if (editAvailableSections.length === 1) {
      setEditSectionId(editAvailableSections[0].id);
    } else {
      if (!editAvailableSections.some((s) => s.id === editSectionId)) {
        setEditSectionId('');
      }
    }
  }, [editAvailableSections, editSectionId, editingStudent]);

  const openEditModal = (student: Student) => {
    setEditingStudent(student);
    setEditName(student.name);
    setEditRegNumber(student.registrationNumber || '');
    setEditFatherPhone(student.fatherPhone || '');
    setEditBirthDate(student.birthDate || '');
    setEditClassId(student.classId);
    setEditSectionId(student.sectionId || '');
    setEditStatus(student.status === 'affiliated' ? 'affiliated' : 'regular');
    setEditError(null);
  };

  // 3. Transfer Student Modal state
  const [transferringStudent, setTransferringStudent] = useState<Student | null>(null);
  const [transferTargetClassId, setTransferTargetClassId] = useState('');
  const [transferTargetSectionId, setTransferTargetSectionId] = useState('');
  const [isTransferConfirming, setIsTransferConfirming] = useState(false);
  const [isTransferCorrection, setIsTransferCorrection] = useState(false);

  const transferAvailableSections = useMemo(
    () => sections.filter((s) => s.classId === transferTargetClassId),
    [sections, transferTargetClassId]
  );

  React.useEffect(() => {
    if (transferAvailableSections.length > 0) {
      if (!transferAvailableSections.some((s) => s.id === transferTargetSectionId)) {
        setTransferTargetSectionId(transferAvailableSections[0].id);
      }
    } else {
      setTransferTargetSectionId('');
    }
  }, [transferAvailableSections, transferTargetSectionId]);

  const openTransferModal = (student: Student) => {
    setTransferringStudent(student);
    setTransferTargetClassId(student.classId);
    // Find next section if available, otherwise current
    const classSecs = sections.filter((s) => s.classId === student.classId);
    const otherSec = classSecs.find((s) => s.id !== student.sectionId);
    setTransferTargetSectionId(otherSec ? otherSec.id : student.sectionId);
    setIsTransferConfirming(false);
    setIsTransferCorrection(false);
  };

  // 4. Delete Student Modal state
  const [deletingStudent, setDeletingStudent] = useState<{ id: string; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const openDeleteModal = (student: Student) => {
    setDeletingStudent({ id: student.id, name: student.name });
  };

  // 5. Excel Import Modal state
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importYearId, setImportYearId] = useState<string>(currentYear?.id || '');
  const [isParsingExcel, setIsParsingExcel] = useState(false);
  const [parseResult, setParseResult] = useState<ExcelParseResult | null>(null);
  const [importedFileName, setImportedFileName] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Multi-select state
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);

  // Filtered students for table
  const filteredStudents = useMemo(() => {
    return students
      .filter((s) => {
        const matchesYear = !selectedYearId || s.academicYearId === selectedYearId;
        const matchesClass = filterClassId === 'all' || s.classId === filterClassId;
        const matchesSection =
          filterSectionId === 'all' ||
          s.sectionId === filterSectionId ||
          (filterSectionId === 'none' && !s.sectionId);
        const matchesStatus =
          filterStatus === 'all' ||
          (filterStatus === 'affiliated' ? s.status === 'affiliated' : s.status !== 'affiliated');

        const q = searchQuery.trim().toLowerCase();
        const matchesSearch =
          !q ||
          s.name.toLowerCase().includes(q) ||
          (s.registrationNumber && s.registrationNumber.toLowerCase().includes(q)) ||
          (s.fatherPhone && s.fatherPhone.includes(q));

        return matchesYear && matchesClass && matchesSection && matchesStatus && matchesSearch;
      })
      .sort((a, b) => {
        // Sort by class, then section, then registration number or seat number
        if (a.classId !== b.classId) return a.classId.localeCompare(b.classId);
        if (a.sectionId !== b.sectionId) return a.sectionId.localeCompare(b.sectionId);
        return (a.seatNumber || 0) - (b.seatNumber || 0);
      });
  }, [students, selectedYearId, filterClassId, filterSectionId, filterStatus, searchQuery]);

  const totalPages = getStudentPageCount(filteredStudents.length, pageSize);
  const paginatedStudents = useMemo(
    () => paginateStudents(filteredStudents, currentPage, pageSize),
    [filteredStudents, currentPage, pageSize]
  );
  const paginationRange = getStudentPaginationRange(filteredStudents.length, currentPage, pageSize);
  const allFilteredStudentsSelected = areAllStudentIdsSelected(
    filteredStudents.map((student) => student.id), selectedStudentIds
  );

  React.useEffect(() => {
    setCurrentPage(1);
  }, [selectedYearId, filterClassId, filterSectionId, filterStatus, searchQuery, pageSize]);

  React.useEffect(() => {
    setCurrentPage((page) => clampStudentPage(page, totalPages));
  }, [totalPages]);

  // Bulk select handlers
  const handleSelectAll = () => {
    const filteredIds = filteredStudents.map((student) => student.id);
    setSelectedStudentIds((previous) => toggleFilteredStudentSelection(previous, filteredIds));
  };

  const handleSelectStudent = (id: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleBulkDelete = async () => {
    if (selectedStudentIds.length === 0 || isBulkDeleting) return;

    setIsBulkDeleting(true);
    let successCount = 0;
    let failCount = 0;

    try {
      for (const id of selectedStudentIds) {
        const res = await db.deleteStudent(id);
        if (res.success) {
          successCount++;
        } else {
          failCount++;
        }
      }

      if (failCount === 0) {
        showToast(`تم حذف ${successCount} طالب بنجاح مع كافة سجلاتهم.`, 'success');
      } else {
        showToast(`تم حذف ${successCount} طالب، وفشل حذف ${failCount} طالب.`, 'error');
      }
      setSelectedStudentIds([]);
      setIsBulkDeleteModalOpen(false);
    } catch (err) {
      console.error('Bulk delete error:', err);
      showToast('حدث خطأ أثناء عملية الحذف الجماعي.', 'error');
    } finally {
      setIsBulkDeleting(false);
    }
  };

  // Set of all existing registration numbers in school (for fast duplicate detection)
  const existingRegNumbers = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.registrationNumber && s.registrationNumber.trim()) {
        set.add(s.registrationNumber.trim());
      }
    });
    return set;
  }, [students]);

  // Handler: Add Student
  const handleAddStudentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);

    const cleanName = addName.trim();
    if (!cleanName) {
      setAddError('يرجى كتابة اسم الطالب، هذا الحقل إجباري.');
      return;
    }

    const cleanReg = addRegNumber.trim();
    if (cleanReg) {
      const check = db.isRegistrationNumberTaken(cleanReg, undefined, selectedYearId);
      if (check.isTaken) {
        setAddError(
          `رقم القيد «${cleanReg}» مسجل مسبقاً للطالب «${check.existingStudent?.name}». يرجى اختيار رقم قيد غير مكرر.`
        );
        return;
      }
    }

    if (!addClassId) {
      setAddError('يرجى تحديد الصف الدراسي للطالب.');
      return;
    }

    let finalSectionId = '';
    if (addAvailableSections.length > 0) {
      if (!addSectionId) {
        setAddError('يرجى اختيار الشعبة الدراسية للطالب، لأن هذا الصف يحتوي على عدة شعب.');
        return;
      }
      if (!addAvailableSections.some((s) => s.id === addSectionId)) {
        setAddError('الشعبة المحددة لا تنتمي إلى الصف الدراسي المختار.');
        return;
      }
      finalSectionId = addSectionId;
    }

    const cleanBirth = addBirthDate.trim();
    if (cleanBirth && !isValidBirthDate(cleanBirth)) {
      setAddError('تاريخ التولد غير صالح أو في المستقبل.');
      return;
    }

    db.addStudent({
      name: cleanName,
      registrationNumber: cleanReg || undefined,
      fatherPhone: addFatherPhone.trim() || undefined,
      birthDate: cleanBirth || undefined,
      academicYearId: selectedYearId,
      classId: addClassId,
      sectionId: finalSectionId,
      gender: 'male',
      status: addStatus,
    });

    showToast(`تمت إضافة الطالب «${cleanName}» بنجاح.`);
    setIsAddModalOpen(false);
    setAddName('');
    setAddRegNumber('');
    setAddFatherPhone('');
    setAddBirthDate('');
    setAddStatus('regular');
    setAddError(null);
  };

  // Handler: Save Edited Student
  const handleSaveEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    setEditError(null);

    const cleanName = editName.trim();
    if (!cleanName) {
      setEditError('يرجى كتابة اسم الطالب، هذا الحقل إجباري.');
      return;
    }

    const cleanReg = editRegNumber.trim();
    if (cleanReg) {
      const check = db.isRegistrationNumberTaken(cleanReg, editingStudent.id, editingStudent.academicYearId);
      if (check.isTaken) {
        setEditError(
          `رقم القيد «${cleanReg}» مسجل مسبقاً لطالب آخر («${check.existingStudent?.name}»). لا يمكن تكرار رقم القيد.`
        );
        return;
      }
    }

    if (!editClassId) {
      setEditError('يرجى تحديد الصف الدراسي للطالب.');
      return;
    }

    let finalSectionId = '';
    if (editAvailableSections.length > 0) {
      if (!editSectionId) {
        setEditError('يرجى اختيار الشعبة الدراسية للطالب، لأن هذا الصف يحتوي على عدة شعب.');
        return;
      }
      if (!editAvailableSections.some((s) => s.id === editSectionId)) {
        setEditError('الشعبة المحددة لا تنتمي إلى هذا الصف.');
        return;
      }
      finalSectionId = editSectionId;
    }

    const cleanBirth = editBirthDate.trim();
    if (cleanBirth && !isValidBirthDate(cleanBirth)) {
      setEditError('تاريخ التولد غير صالح أو في المستقبل.');
      return;
    }

    const updatedStudent: Student = {
      ...editingStudent,
      name: cleanName,
      registrationNumber: cleanReg || undefined,
      fatherPhone: editFatherPhone.trim() || undefined,
      birthDate: cleanBirth || undefined,
      classId: editClassId,
      sectionId: finalSectionId,
      status: editStatus,
    };

    db.updateStudent(updatedStudent);
    showToast(`تم تعديل بيانات الطالب «${cleanName}» وحفظها بنجاح.`);
    setEditingStudent(null);
  };

  // Handler: Confirm Transfer
  const handleExecuteTransfer = () => {
    if (!transferringStudent || !transferTargetClassId) return;

    const targetSections = sections.filter((s) => s.classId === transferTargetClassId);
    let finalTransferSecId = '';
    if (targetSections.length > 0) {
      if (!transferTargetSectionId || !targetSections.some((s) => s.id === transferTargetSectionId)) {
        showToast('يرجى اختيار شعبة صالحة تابعة للصف المستهدف.', 'error');
        return;
      }
      finalTransferSecId = transferTargetSectionId;
    }

    const fromClass = classes.find((c) => c.id === transferringStudent.classId)?.name || 'غير محدد';
    const fromSec = sections.find((s) => s.id === transferringStudent.sectionId)?.name || 'بدون شعبة';
    const toClass = classes.find((c) => c.id === transferTargetClassId)?.name || 'غير محدد';
    const toSec = sections.find((s) => s.id === finalTransferSecId)?.name || 'بدون شعبة';

    const res = db.transferStudent(
      transferringStudent.id,
      transferTargetClassId,
      finalTransferSecId,
      { isCorrection: isTransferCorrection }
    );

    if (res.success) {
      showToast(
        `تم نقل الطالب «${transferringStudent.name}» بنجاح من (${fromClass} - ${fromSec === 'بدون شعبة' ? 'بدون شعبة' : `شعبة ${fromSec}`}) إلى (${toClass} - ${toSec === 'بدون شعبة' ? 'بدون شعبة' : `شعبة ${toSec}`}). ${
          isTransferCorrection ? 'تم تصحيح صف سجلات الدرجات الحالية.' : 'تم الحفاظ على درجات الطالب السابقة بأمان.'
        }`
      );
      setTransferringStudent(null);
      setIsTransferConfirming(false);
    } else {
      showToast(res.message || 'فشلت عملية النقل.', 'error');
    }
  };

  // Handler: Confirm Delete Student
  const handleConfirmDelete = async () => {
    if (!deletingStudent || isDeleting) return;

    setIsDeleting(true);
    try {
      const res = await db.deleteStudent(deletingStudent.id);
      if (res.success) {
        showToast(`تم حذف الطالب «${deletingStudent.name}» وجميع سجلاته بنجاح.`, 'success');
        setDeletingStudent(null);
      } else {
        showToast(res.error || 'فشل حذف الطالب من قاعدة البيانات.', 'error');
      }
    } catch (err) {
      console.error('Delete student error:', err);
      showToast('حدث خطأ غير متوقع أثناء محاولة حذف الطالب.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  // Handler: File Upload for Excel
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportedFileName(file.name);
    setIsParsingExcel(true);
    setParseResult(null);

    const parsed = await parseStudentExcelFile(file, existingRegNumbers);

    // Resolve each row's class/section directly from its Excel values.
    const normalizeSchoolLabel = (value: string) =>
      value
        .normalize('NFKC')
        .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLocaleLowerCase();

    const allRows = [...parsed.validRows, ...parsed.invalidRows].sort(
      (a, b) => a.rowNumber - b.rowNumber
    );
    const resolvedRows = parsed.success
      ? allRows.map((row) => {
          const errors = [...row.errors];
          let classId = '';
          let sectionId = '';
          let resolvedClass: SchoolClass | undefined;

          if (row.className.trim()) {
            // Resolve the class only inside the academic year selected for this import.
            // Class names can legitimately repeat across different academic years.
            const importYearClasses = filterClassesByAcademicYear(
              classes,
              importYearId,
              currentYear?.id
            );
            const matchingClasses = importYearClasses.filter(
              (schoolClass) => normalizeSchoolLabel(schoolClass.name) === normalizeSchoolLabel(row.className)
            );
            if (matchingClasses.length === 0) {
              errors.push(`الصف «${row.className}» غير موجود في النظام؛ تأكد من كتابة اسمه كما هو مسجل.`);
            } else if (matchingClasses.length > 1) {
              errors.push(`اسم الصف «${row.className}» مكرر ضمن العام الدراسي المحدد، ولا يمكن تحديده تلقائياً.`);
            } else {
              resolvedClass = matchingClasses[0];
              classId = resolvedClass.id;
            }
          }

          if (resolvedClass) {
            const classSections = sections.filter((section) => section.classId === resolvedClass!.id);
            if (row.sectionName.trim()) {
              if (classSections.length === 0) {
                errors.push(`الصف «${resolvedClass.name}» لا يحتوي على شعب؛ اترك حقل الشعبة فارغاً.`);
              } else {
                const matchingSections = classSections.filter(
                  (section) => normalizeSchoolLabel(section.name) === normalizeSchoolLabel(row.sectionName)
                );
                if (matchingSections.length === 0) {
                  errors.push(`الشعبة «${row.sectionName}» غير موجودة ضمن الصف «${resolvedClass.name}».`);
                } else if (matchingSections.length > 1) {
                  errors.push(`اسم الشعبة «${row.sectionName}» غير فريد ضمن الصف «${resolvedClass.name}».`);
                } else {
                  sectionId = matchingSections[0].id;
                }
              }
            } else if (classSections.length === 1) {
              // A single section is selected automatically; no-section classes keep an empty sectionId.
              sectionId = classSections[0].id;
            } else if (classSections.length > 1) {
              errors.push(`حقل الشعبة فارغ، والصف «${resolvedClass.name}» يحتوي على عدة شعب؛ حدد الشعبة في ملف Excel.`);
            }
          }

          const uniqueErrors = [...new Set(errors)];
          return { ...row, classId, sectionId, errors: uniqueErrors, isValid: uniqueErrors.length === 0 };
        })
      : allRows;

    setParseResult({
      ...parsed,
      validRows: resolvedRows.filter((row) => row.isValid),
      invalidRows: resolvedRows.filter((row) => !row.isValid),
      totalRows: resolvedRows.length,
    });
    setIsParsingExcel(false);

    // Reset input so same file can be re-selected if needed
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Handler: Execute Batch Excel Import
  const handleConfirmBatchImport = () => {
    if (!parseResult || parseResult.validRows.length === 0) return;
    if (!importYearId) {
      showToast('يرجى تحديد العام الدراسي.', 'error');
      return;
    }

    const studentsToImport = parseResult.validRows.map((row) => ({
      name: row.name,
      registrationNumber: row.registrationNumber || undefined,
      fatherPhone: row.fatherPhone || undefined,
      birthDate: row.birthDate || undefined,
      academicYearId: importYearId,
      classId: row.classId || '',
      // Empty sectionId is valid for classes without sections.
      sectionId: row.sectionId || '',
    }));

    const result = db.addStudentsBatch(studentsToImport);
    const importedClassCount = new Set(parseResult.validRows.map((row) => row.classId)).size;
    showToast(`تم استيراد ${result.addedCount} طالب بنجاح وتوزيعهم تلقائياً على ${importedClassCount} صف حسب ملف Excel.`);

    setIsImportModalOpen(false);
    setParseResult(null);
    setImportedFileName('');
  };

  return (
    <div className="flex flex-col gap-6 pb-16">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed bottom-6 left-6 z-50 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 border text-sm font-bold animate-in fade-in slide-in-from-bottom duration-200 ${
            toastMessage.type === 'success'
              ? 'bg-[#059669] dark:bg-[#00D878] text-white dark:text-black border-[#10B981]/50 dark:border-[#00D878]'
              : toastMessage.type === 'error'
              ? 'bg-[#C83D4B] dark:bg-[#E35D6A] text-white dark:text-black border-[#E35D6A]/50'
              : 'bg-[#1E293B] dark:bg-[#151515] text-white dark:text-[#FFFFFF] border-[#334155] dark:border-[#242424]'
          }`}
        >
          {toastMessage.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0" />
          )}
          <span>{toastMessage.text}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="p-1 hover:bg-black/20 rounded cursor-pointer mr-2"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header Banner & Main Actions */}
      <div className="relative isolate overflow-hidden bg-gradient-to-br from-[#FFFFFF] via-[#F4F7FF] to-[#EAF0FF] dark:from-[#0D0D0D] dark:via-[#0D0D0D] dark:to-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] p-5 sm:p-6 rounded-[22px] shadow-sm dark:shadow-none flex flex-col xl:flex-row xl:items-center justify-between gap-5 before:absolute before:inset-y-0 before:right-0 before:w-1 before:bg-[#3156C9] dark:before:bg-[#00D878]">
        {/* Soft circular background motif — decorative only */}
        <div aria-hidden="true" className="pointer-events-none absolute -left-20 -top-28 h-80 w-80 rounded-full border border-[#3156C9]/15 dark:border-[#242424]" />
        <div aria-hidden="true" className="pointer-events-none absolute -left-5 -top-12 h-52 w-52 rounded-full border border-[#3156C9]/15 dark:border-[#242424]" />
        <div aria-hidden="true" className="pointer-events-none absolute -left-12 -top-8 h-64 w-64 rounded-full bg-[#60A5FA]/10 dark:bg-transparent blur-3xl" />
        <div className="relative z-10 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#3156C9]/8 dark:bg-[#080808] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/25 dark:border-[#242424]">
              <Sparkles className="w-3.5 h-3.5" />
              سجل قيد وشؤون الطلاب
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#ECFDF5] dark:bg-[#080808] border border-[#A7F3D0] dark:border-[#242424] text-[#047857] dark:text-[#00D878]">
              إجمالي الطلاب: <strong className="font-mono tabular-nums">{students.length}</strong>
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
            <Users className="w-6 h-6 text-[#3156C9] dark:text-[#00D878]" />
            إدارة وسجل الطلاب
          </h1>

        </div>

        {/* Action Buttons */}
        <div className="relative z-10 flex flex-wrap items-center gap-2">
          {/* Student Promotion Button */}
          {onNavigateToPromotion && (
            <button
              type="button"
              onClick={onNavigateToPromotion}
              className="px-3.5 py-2.5 rounded-xl bg-[#3156C9]/8 hover:bg-[#3156C9]/15 dark:bg-[#080808] dark:hover:bg-[#151515] text-[#3156C9] dark:text-[#FFFFFF] border border-[#3156C9]/25 dark:border-[#242424] font-bold text-xs flex items-center gap-2 cursor-pointer transition-colors shadow-xs"
              title="ترحيل الطلاب من صف إلى الصف الأعلى للسنة الدراسية الجديدة"
            >
              <GraduationCap className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
              <span>ترحيل الطلاب للعام الجديد</span>
            </button>
          )}

          {/* Download Excel Template */}
          <button
            type="button"
            onClick={downloadStudentTemplate}
            className="px-3.5 py-2.5 rounded-xl bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] font-bold text-xs flex items-center gap-2 cursor-pointer transition-colors shadow-xs"
            title="تنزيل قالب Excel جاهز ومفرغ لإدخال بيانات الطلاب"
          >
            <Download className="w-4 h-4 text-[#059669] dark:text-[#00D878]" />
            <span>تنزيل قالب Excel</span>
          </button>

          {/* Import from Excel */}
          <button
            type="button"
            onClick={() => {
              setIsImportModalOpen(true);
              setParseResult(null);
              setImportedFileName('');
            }}
            className="px-3.5 py-2.5 rounded-xl bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] font-bold text-xs flex items-center gap-2 cursor-pointer transition-colors shadow-xs"
            title="استيراد قائمة الطلاب من ملف Excel خارجي"
          >
            <Upload className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
            <span>استيراد الطلاب من Excel</span>
          </button>

          {/* Add Student Button */}
          <button
            type="button"
            onClick={() => {
              setIsAddModalOpen(true);
              setAddError(null);
            }}
            className="px-4 py-2.5 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black font-bold text-xs flex items-center gap-2 shadow-sm cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة طالب جديد</span>
          </button>

          {/* Bulk Delete Button (Visible only if students are selected) */}
          {selectedStudentIds.length > 0 && (
            <button
              type="button"
              onClick={() => setIsBulkDeleteModalOpen(true)}
              className="px-4 py-2.5 rounded-xl bg-[#C83D4B] hover:bg-[#B02E3C] text-white font-bold text-xs flex items-center gap-2 shadow-sm cursor-pointer transition-colors animate-in fade-in zoom-in duration-200"
            >
              <Trash2 className="w-4 h-4" />
              <span>حذف المحدّد (<span className="font-mono tabular-nums">{selectedStudentIds.length}</span>)</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] p-3.5 sm:p-4 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs app-card-surface">
        {/* Dropdowns */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Academic Year */}
          <div className="relative">
            <select
              value={selectedYearId}
              onChange={(e) => setSelectedYearId(e.target.value)}
              className="h-10 px-3 pr-3 pl-8 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-bold focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden focus:ring-2 focus:ring-[#2785F5]/10 dark:focus:ring-[#00D878]/15 appearance-none cursor-pointer transition-colors"
            >
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.isCurrent ? '(الحالي)' : ''}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2.5 top-3 pointer-events-none" />
          </div>

          {/* Class Filter */}
          <div className="relative">
            <select
              value={filterClassId}
              onChange={(e) => {
                setFilterClassId(e.target.value);
                setFilterSectionId('all');
              }}
              className="h-10 px-3 pr-3 pl-8 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF] font-bold focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden appearance-none cursor-pointer"
            >
              <option value="all">كل الصفوف الدراسية</option>
              {availableClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2.5 top-3 pointer-events-none" />
          </div>

          {/* Section Filter */}
          <div className="relative">
            <select
              value={filterSectionId}
              onChange={(e) => setFilterSectionId(e.target.value)}
              className="h-10 px-3 pr-3 pl-8 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF] font-bold focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden appearance-none cursor-pointer"
            >
              <option value="all">كل الشعب</option>
              {filterClassId !== 'all' && sections.filter((s) => s.classId === filterClassId).length === 0 && (
                <option value="none">(الصف لا يتضمن شُعب)</option>
              )}
              {(filterClassId === 'all'
                ? sections
                : sections.filter((s) => s.classId === filterClassId)
              ).map((s) => {
                const parentClass = classes.find((c) => c.id === s.classId)?.name || '';
                return (
                  <option key={s.id} value={s.id}>
                    شعبة {s.name} {filterClassId === 'all' ? `(${parentClass})` : ''}
                  </option>
                );
              })}
            </select>
            <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2.5 top-3 pointer-events-none" />
          </div>

          {/* Status Filter */}
          <div className="relative">
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'all' | 'regular' | 'affiliated')}
              className="h-10 px-3 pr-3 pl-8 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF] font-bold focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden appearance-none cursor-pointer"
            >
              <option value="all">كل الحالات (الكل)</option>
              <option value="regular">منتظم فقط</option>
              <option value="affiliated">انتساب فقط</option>
            </select>
            <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2.5 top-3 pointer-events-none" />
          </div>
        </div>

        {/* Search input */}
        <div className="relative w-full md:w-72 lg:w-80 shrink-0">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث بالاسم أو رقم القيد أو هاتف الأب..."
            className="w-full h-10 pr-9 pl-4 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] placeholder:text-[#64748B] dark:placeholder:text-[#A3A3A3] focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden focus:ring-2 focus:ring-[#2785F5]/10 dark:focus:ring-[#00D878]/15 transition-colors"
          />
          <Search className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute right-3 top-3 pointer-events-none" />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs text-[#475569] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] absolute left-3 top-3 cursor-pointer"
            >
              إلغاء
            </button>
          )}
        </div>
      </div>

      {/* Students Data Table */}
      <div className="overflow-x-auto rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] shadow-sm dark:shadow-none">
        <table className="w-full border-collapse text-right text-xs">
          <thead>
            <tr className="bg-[#EDF1F7] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#FFFFFF] font-bold">
              <th className="p-3 text-center w-12 border-l border-[#DCE3ED] dark:border-[#242424]">
                <input
                  type="checkbox"
                  checked={allFilteredStudentsSelected}
                  onChange={handleSelectAll}
                  className="w-4 h-4 rounded-sm border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] accent-[#3156C9] dark:accent-[#00D878] focus:ring-0 cursor-pointer"
                />
              </th>
              <th className="p-3 text-center w-14 border-l border-[#DCE3ED] dark:border-[#242424]">ت</th>
              <th className="p-3 min-w-[200px] border-l border-[#DCE3ED] dark:border-[#242424]">اسم الطالب</th>
              <th className="p-3 w-36 border-l border-[#DCE3ED] dark:border-[#242424] font-mono">رقم القيد</th>
              <th className="p-3 w-40 border-l border-[#DCE3ED] dark:border-[#242424] font-mono">رقم هاتف الأب</th>
              <th className="p-3 w-36 border-l border-[#DCE3ED] dark:border-[#242424] font-mono">تاريخ التولد / العمر</th>
              <th className="p-3 w-32 border-l border-[#DCE3ED] dark:border-[#242424]">الصف</th>
              <th className="p-3 w-28 border-l border-[#DCE3ED] dark:border-[#242424]">الشعبة</th>
              <th className="p-3 text-center w-36">الإجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424]">
            {filteredStudents.length === 0 ? (
              <tr>
                <td colSpan={9} className="text-center py-12 text-[#64748B] dark:text-[#A3A3A3] text-sm">
                  {searchQuery
                    ? 'لا توجد نتائج مطابقة لمعايير البحث الحالية.'
                    : 'لا يوجد طلاب مسجلون في هذا الصف أو الشعبة. يمكنك إضافة طلاب أو استيرادهم من Excel.'}
                </td>
              </tr>
            ) : (
              paginatedStudents.map((stu, idx) => {
                const studentClass = classes.find((c) => c.id === stu.classId);
                const studentSection = sections.find((s) => s.id === stu.sectionId);

                const isSelected = selectedStudentIds.includes(stu.id);

                return (
                  <tr key={stu.id} className={`h-14 hover:bg-[#F4F7FC] dark:hover:bg-[#151515] transition-colors duration-150 group ${isSelected ? 'bg-[#3156C9]/8 dark:bg-[#00D878]/10' : ''}`}>
                    {/* Checkbox */}
                    <td className="p-3 text-center border-l border-[#DCE3ED] dark:border-[#242424]">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleSelectStudent(stu.id)}
                        className="w-4 h-4 rounded-sm border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] accent-[#3156C9] dark:accent-[#00D878] focus:ring-0 cursor-pointer"
                      />
                    </td>

                    {/* Index */}
                    <td className="p-3 text-center font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3] border-l border-[#DCE3ED] dark:border-[#242424]">
                      {formatDisplayNumber((currentPage - 1) * pageSize + idx + 1, getActiveNumeralStyle())}
                    </td>

                    {/* Student Name */}
                    <td className="p-3 font-bold text-[#1E293B] dark:text-[#FFFFFF] text-sm border-l border-[#DCE3ED] dark:border-[#242424]">
                      <div className="flex items-center gap-2">
                        <span className="group-hover:text-[#3156C9] dark:group-hover:text-[#00D878] transition-colors">{stu.name}</span>
                        <StudentStatusBadge status={stu.status} />
                      </div>
                    </td>

                    {/* Registration Number (رقم القيد) */}
                    <td className="p-3 font-mono tabular-nums font-bold text-[#B45309] dark:text-[#D69B42] border-l border-[#DCE3ED] dark:border-[#242424]">
                      {stu.registrationNumber ? formatNumeralString(stu.registrationNumber, getActiveNumeralStyle()) : '—'}
                    </td>

                    {/* Father Phone (رقم هاتف الأب) */}
                    <td className="p-3 font-mono tabular-nums text-[#475569] dark:text-[#A3A3A3] border-l border-[#DCE3ED] dark:border-[#242424]">
                      {stu.fatherPhone ? (
                        <div className="flex items-center gap-1.5" dir="ltr">
                          <Phone className="w-3 h-3 text-[#64748B] dark:text-[#A3A3A3] shrink-0" />
                          <span>{stu.fatherPhone}</span>
                        </div>
                      ) : (
                        <span className="text-[#64748B] dark:text-[#A3A3A3]">—</span>
                      )}
                    </td>

                    {/* Birth Date / Age */}
                    <td className="p-3 font-mono tabular-nums text-[#475569] dark:text-[#A3A3A3] border-l border-[#DCE3ED] dark:border-[#242424]">
                      {stu.birthDate ? (
                        <div className="flex flex-col gap-0.5">
                          <span>{formatNumeralString(stu.birthDate, getActiveNumeralStyle())}</span>
                          {calculateAge(stu.birthDate) && (
                            <span className="text-[10px] font-bold text-[#3156C9] dark:text-[#00D878]">
                              ({calculateAge(stu.birthDate)?.text})
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[#64748B] dark:text-[#A3A3A3]">—</span>
                      )}
                    </td>

                    {/* Class */}
                    <td className="p-3 text-[#475569] dark:text-[#A3A3A3] border-l border-[#DCE3ED] dark:border-[#242424] font-medium">
                      {studentClass?.name || '—'}
                    </td>

                    {/* Section */}
                    <td className="p-3 text-[#475569] dark:text-[#A3A3A3] border-l border-[#DCE3ED] dark:border-[#242424]">
                      {studentSection?.name ? (
                        <span className="inline-flex px-2 py-0.5 rounded bg-[#3156C9]/8 dark:bg-[#080808] border border-[#3156C9]/25 dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] font-bold">
                          شعبة {studentSection.name}
                        </span>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded bg-[#EDF1F7] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-[#64748B] dark:text-[#A3A3A3] font-medium text-[11px]">
                          بدون شعبة
                        </span>
                      )}
                    </td>

                    {/* Actions: Edit, Transfer, Delete */}
                    <td className="p-2.5 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {/* Edit Button */}
                        <button
                          type="button"
                          onClick={() => openEditModal(stu)}
                          className="px-3 py-1.5 rounded-lg bg-[#EEF3FF] hover:bg-[#E2EAFF] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#3156C9] dark:text-[#FFFFFF] border border-[#D3DFFF] dark:border-[#242424] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                          title="تعديل معلومات الطالب"
                        >
                          <Edit className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
                          <span>تعديل</span>
                        </button>

                        {/* Transfer Button */}
                        <button
                          type="button"
                          onClick={() => openTransferModal(stu)}
                          className="px-3 py-1.5 rounded-lg bg-[#FFF7ED] hover:bg-[#FFEDD5] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#B45309] dark:text-[#D69B42] border border-[#FED7AA] dark:border-[#242424] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                          title="نقل الطالب إلى شعبة أو صف آخر"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5 text-[#B45309] dark:text-[#D69B42]" />
                          <span>نقل</span>
                        </button>

                        {/* Delete Button */}
                        <button
                          type="button"
                          onClick={() => openDeleteModal(stu)}
                          className="p-2 rounded-lg hover:bg-[#FEE2E2] dark:hover:bg-[#151515] text-[#C83D4B] dark:text-[#E35D6A] transition-colors cursor-pointer"
                          title="حذف الطالب وسجلاته"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Student table pagination */}
      {filteredStudents.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-1 text-xs text-[#64748B] dark:text-[#A3A3A3]">
          <div className="flex items-center gap-2">
            <span>عرض</span>
            <select
              value={pageSize}
              onChange={(event) => setPageSize(Number(event.target.value))}
              className="h-8 px-2 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] font-bold"
              aria-label="عدد الطلاب في الصفحة"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span>طالباً في الصفحة</span>
            <span className="mx-1">·</span>
            <span>
              {formatDisplayNumber(paginationRange.from, getActiveNumeralStyle())}
              {' - '}
              {formatDisplayNumber(paginationRange.to, getActiveNumeralStyle())}
              {' من '}
              {formatDisplayNumber(paginationRange.total, getActiveNumeralStyle())}
            </span>
          </div>
          <div className="flex items-center gap-1.5" dir="rtl">
            <button
              type="button"
              onClick={() => setCurrentPage(1)}
              disabled={currentPage === 1}
              className="h-8 px-2.5 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] font-bold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#EDF1F7] dark:hover:bg-[#151515]"
            >
              الأولى
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
              disabled={currentPage === 1}
              aria-label="الصفحة السابقة"
              className="h-8 px-3 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] font-bold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#EDF1F7] dark:hover:bg-[#151515]"
            >
              السابق
            </button>
            <span className="min-w-[90px] text-center font-bold text-[#1E293B] dark:text-[#FFFFFF]">
              صفحة {formatDisplayNumber(currentPage, getActiveNumeralStyle())} من {formatDisplayNumber(totalPages, getActiveNumeralStyle())}
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
              disabled={currentPage === totalPages}
              aria-label="الصفحة التالية"
              className="h-8 px-3 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] font-bold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#EDF1F7] dark:hover:bg-[#151515]"
            >
              التالي
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage(totalPages)}
              disabled={currentPage === totalPages}
              className="h-8 px-2.5 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] text-[#1E293B] dark:text-[#FFFFFF] font-bold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#EDF1F7] dark:hover:bg-[#151515]"
            >
              الأخيرة
            </button>
          </div>
        </div>
      )}

      <AnimatePresence>
      {/* =========================================================================
          MODAL 1: ADD NEW STUDENT
          ========================================================================= */}
      {isAddModalOpen && (
        <MotionModal
          key="add-student-modal"
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm p-4"
          panelClassName="w-full max-w-xl max-h-[92dvh] overflow-y-auto bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[22px] shadow-2xl p-5 sm:p-7 text-[#1E293B] dark:text-[#FFFFFF] flex flex-col gap-5"
          onBackdropClick={() => setIsAddModalOpen(false)}
        >
            <div className="flex items-center justify-between border-b border-[#DCE3ED] dark:border-[#242424] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 w-11 h-11 rounded-xl bg-[#E8EFFF] dark:bg-[#080808] border border-[#D3DFFF] dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-[#1E293B] dark:text-[#FFFFFF]">إضافة طالب جديد</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-2 text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {addError && (
              <div className="bg-[#E35D6A]/10 dark:bg-[#E35D6A]/15 border border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A] p-3 rounded-xl text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{addError}</span>
              </div>
            )}

            <form onSubmit={handleAddStudentSubmit} className="flex flex-col gap-4">
              {/* 1. Student Name */}
              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5">
                  1. اسم الطالب الرباعي واللقب <span className="text-[#C83D4B] dark:text-[#E35D6A]">*</span>
                </label>
                <input
                  type="text"
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder="مثال: حسين علي عبد الزهرة الخفاجي"
                  className="w-full h-11 px-3 text-sm bg-[#F6F8FC] dark:bg-[#080808] border border-[#D5E0F0] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] placeholder:text-[#64748B] dark:placeholder:text-[#A3A3A3] focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                  required
                  autoFocus
                />
              </div>

              {/* 2. Registration Number & Father Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#B45309] dark:text-[#D69B42]" />
                    <span>2. رقم القيد</span>
                  </label>
                  <input
                    type="text"
                    value={addRegNumber}
                    onChange={(e) => setAddRegNumber(e.target.value)}
                    placeholder="مثال: 1045"
                    className="w-full h-11 px-3 text-sm bg-[#F6F8FC] dark:bg-[#080808] border border-[#D5E0F0] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] placeholder:text-[#64748B] dark:placeholder:text-[#A3A3A3] font-mono focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                  />
                  <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] mt-1 block">
                    يجب أن يكون رقم القيد فريداً وغير مكرر
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
                    <span>3. رقم هاتف الأب</span>
                  </label>
                  <input
                    type="text"
                    value={addFatherPhone}
                    onChange={(e) => setAddFatherPhone(e.target.value)}
                    placeholder="07701234567"
                    className="w-full h-11 px-3 text-sm bg-[#F6F8FC] dark:bg-[#080808] border border-[#D5E0F0] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] placeholder:text-[#64748B] dark:placeholder:text-[#A3A3A3] font-mono focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                    dir="ltr"
                  />
                </div>
              </div>

              {/* Birth Date */}
              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5 flex items-center justify-between">
                  <span>4. تاريخ التولد (اختياري)</span>
                  {addBirthDate && calculateAge(addBirthDate) && (
                    <span className="text-[11px] font-bold text-[#3156C9] dark:text-[#00D878]">
                      العمر: {calculateAge(addBirthDate)?.text}
                    </span>
                  )}
                </label>
                <input
                  type="date"
                  value={addBirthDate}
                  onChange={(e) => setAddBirthDate(e.target.value)}
                  className="w-full h-11 px-3 text-sm bg-[#F6F8FC] dark:bg-[#080808] border border-[#D5E0F0] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-mono focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                />
              </div>

              {/* Academic Organization: Class & Section */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F6F8FC] dark:bg-[#080808] p-4 rounded-2xl border border-[#DCE3ED] dark:border-[#242424]">
                <div>
                  <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5">الصف الدراسي</label>
                  <div className="relative">
                    <select
                      value={addClassId}
                      onChange={(e) => setAddClassId(e.target.value)}
                      className="w-full h-9 px-3 pr-3 pl-8 text-xs bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-bold appearance-none cursor-pointer focus:border-[#3976DB] dark:focus:border-[#00D878] focus:ring-2 focus:ring-[#3976DB]/15 dark:focus:ring-[#00D878]/15 focus:outline-none transition"
                    >
                      {availableClasses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2 top-2.5 pointer-events-none" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5">
                    الشعبة {addAvailableSections.length > 0 && <span className="text-[#C83D4B] dark:text-[#E35D6A]">*</span>}
                  </label>
                  <div className="relative">
                    <select
                      value={addSectionId}
                      disabled={addAvailableSections.length === 0}
                      onChange={(e) => setAddSectionId(e.target.value)}
                      className={`w-full h-9 px-3 pr-3 pl-8 text-xs bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-bold appearance-none cursor-pointer focus:border-[#3976DB] dark:focus:border-[#00D878] focus:ring-2 focus:ring-[#3976DB]/15 dark:focus:ring-[#00D878]/15 focus:outline-none transition ${
                        addAvailableSections.length === 0 ? 'opacity-60 cursor-not-allowed bg-[#EDF1F7] dark:bg-[#080808]' : ''
                      }`}
                    >
                      {addAvailableSections.length === 0 ? (
                        <option value="">(هذا الصف لا يحتوي على شُعب)</option>
                      ) : (
                        <>
                          {addAvailableSections.length > 1 && (
                            <option value="">-- اختر الشعبة الدراسية --</option>
                          )}
                          {addAvailableSections.map((s) => (
                            <option key={s.id} value={s.id}>
                              الشعبة {s.name}
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                    <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2 top-2.5 pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* حالة الطالب (منتظم / انتساب) */}
              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5 flex items-center justify-between">
                  <span>حالة الطالب</span>
                  <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] font-normal">الافتراضي: منتظم</span>
                </label>
                <div className="relative">
                  <select
                    value={addStatus}
                    onChange={(e) => setAddStatus(e.target.value as StudentStatus)}
                    className="w-full h-10 px-3 pr-3 pl-8 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-bold appearance-none cursor-pointer focus:border-[#3976DB] dark:focus:border-[#00D878] focus:ring-2 focus:ring-[#3976DB]/15 dark:focus:ring-[#00D878]/15 focus:outline-none transition"
                  >
                    <option value="regular">منتظم</option>
                    <option value="affiliated">انتساب</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2 top-3 pointer-events-none" />
                </div>
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#DCE3ED] dark:border-[#242424] mt-1">
                <MotionButton
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] transition-colors cursor-pointer"
                >
                  إلغاء
                </MotionButton>
                <MotionButton
                  type="submit"
                  className="px-5 py-2 text-xs font-bold rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black shadow-sm flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>حفظ وإضافة الطالب</span>
                </MotionButton>
              </div>
            </form>
        </MotionModal>
      )}

      {/* =========================================================================
          MODAL 2: EDIT STUDENT INFORMATION
          ========================================================================= */}
      {editingStudent && (
        <MotionModal
          key="edit-student-modal"
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm p-4"
          panelClassName="w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[16px] shadow-2xl p-6 text-[#1E293B] dark:text-[#FFFFFF] flex flex-col gap-5"
          onBackdropClick={() => setEditingStudent(null)}
        >
            <div className="flex items-center justify-between border-b border-[#DCE3ED] dark:border-[#242424] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 w-11 h-11 rounded-xl bg-[#E8EFFF] dark:bg-[#080808] border border-[#D3DFFF] dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center">
                  <Edit className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-[#1E293B] dark:text-[#FFFFFF]">تعديل معلومات الطالب</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="p-2 text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editError && (
              <div className="bg-[#E35D6A]/10 dark:bg-[#E35D6A]/15 border border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A] p-3 rounded-xl text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEditSubmit} className="flex flex-col gap-4">
              {/* 1. Student Name */}
              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5">
                  1. اسم الطالب الرباعي واللقب <span className="text-[#C83D4B] dark:text-[#E35D6A]">*</span>
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full h-11 px-3 text-sm bg-[#F6F8FC] dark:bg-[#080808] border border-[#D5E0F0] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                  required
                />
              </div>

              {/* 2. Registration Number & Father Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#B45309] dark:text-[#D69B42]" />
                    <span>2. رقم القيد</span>
                  </label>
                  <input
                    type="text"
                    value={editRegNumber}
                    onChange={(e) => setEditRegNumber(e.target.value)}
                    className="w-full h-11 px-3 text-sm bg-[#F6F8FC] dark:bg-[#080808] border border-[#D5E0F0] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-mono focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
                    <span>3. رقم هاتف الأب</span>
                  </label>
                  <input
                    type="text"
                    value={editFatherPhone}
                    onChange={(e) => setEditFatherPhone(e.target.value)}
                    className="w-full h-11 px-3 text-sm bg-[#F6F8FC] dark:bg-[#080808] border border-[#D5E0F0] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-mono focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                    dir="ltr"
                  />
                </div>
              </div>

              {/* Birth Date */}
              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5 flex items-center justify-between">
                  <span>4. تاريخ التولد (اختياري)</span>
                  {editBirthDate && calculateAge(editBirthDate) && (
                    <span className="text-[11px] font-bold text-[#3156C9] dark:text-[#00D878]">
                      العمر: {calculateAge(editBirthDate)?.text}
                    </span>
                  )}
                </label>
                <input
                  type="date"
                  value={editBirthDate}
                  onChange={(e) => setEditBirthDate(e.target.value)}
                  className="w-full h-11 px-3 text-sm bg-[#F6F8FC] dark:bg-[#080808] border border-[#D5E0F0] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-mono focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                />
              </div>

              {/* Class & Section */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F6F8FC] dark:bg-[#080808] p-4 rounded-2xl border border-[#DCE3ED] dark:border-[#242424]">
                <div>
                  <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5">الصف الدراسي</label>
                  <div className="relative">
                    <select
                      value={editClassId}
                      onChange={(e) => setEditClassId(e.target.value)}
                      className="w-full h-9 px-3 pr-3 pl-8 text-xs bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-bold appearance-none cursor-pointer focus:border-[#3976DB] dark:focus:border-[#00D878] focus:ring-2 focus:ring-[#3976DB]/15 dark:focus:ring-[#00D878]/15 focus:outline-none transition"
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2 top-2.5 pointer-events-none" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5">
                    الشعبة {editAvailableSections.length > 0 && <span className="text-[#C83D4B] dark:text-[#E35D6A]">*</span>}
                  </label>
                  <div className="relative">
                    <select
                      value={editSectionId}
                      disabled={editAvailableSections.length === 0}
                      onChange={(e) => setEditSectionId(e.target.value)}
                      className={`w-full h-9 px-3 pr-3 pl-8 text-xs bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-bold appearance-none cursor-pointer focus:border-[#3976DB] dark:focus:border-[#00D878] focus:ring-2 focus:ring-[#3976DB]/15 dark:focus:ring-[#00D878]/15 focus:outline-none transition ${
                        editAvailableSections.length === 0 ? 'opacity-60 cursor-not-allowed bg-[#EDF1F7] dark:bg-[#080808]' : ''
                      }`}
                    >
                      {editAvailableSections.length === 0 ? (
                        <option value="">(هذا الصف لا يحتوي على شُعب)</option>
                      ) : (
                        <>
                          {editAvailableSections.length > 1 && (
                            <option value="">-- اختر الشعبة الدراسية --</option>
                          )}
                          {editAvailableSections.map((s) => (
                            <option key={s.id} value={s.id}>
                              الشعبة {s.name}
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                    <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2 top-2.5 pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* حالة الطالب (منتظم / انتساب) */}
              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5 flex items-center justify-between">
                  <span>حالة الطالب</span>
                  <span className="text-[10px] text-[#64748B] dark:text-[#A3A3A3] font-normal">الحالة الحالية قابلة للتعديل</span>
                </label>
                <div className="relative">
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as StudentStatus)}
                    className="w-full h-10 px-3 pr-3 pl-8 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-bold appearance-none cursor-pointer focus:border-[#3976DB] dark:focus:border-[#00D878] focus:ring-2 focus:ring-[#3976DB]/15 dark:focus:ring-[#00D878]/15 focus:outline-none transition"
                  >
                    <option value="regular">منتظم</option>
                    <option value="affiliated">انتساب</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2 top-3 pointer-events-none" />
                </div>
              </div>

              <div className="text-[11px] text-[#475569] dark:text-[#A3A3A3] bg-[#F8FAFC] dark:bg-[#080808] p-2.5 rounded-lg border border-[#DCE3ED] dark:border-[#242424] flex items-center gap-2">
                <Info className="w-4 h-4 text-[#3156C9] dark:text-[#00D878] shrink-0" />
                <span>سيتم تحديث اسم الطالب ورقم قيده وحالته في جميع الجداول وكشوفات الدرجات تلقائياً.</span>
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#DCE3ED] dark:border-[#242424] mt-1">
                <MotionButton
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] transition-colors cursor-pointer"
                >
                  إلغاء
                </MotionButton>
                <MotionButton
                  type="submit"
                  className="px-5 py-2 text-xs font-bold rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black shadow-sm flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>حفظ التعديلات</span>
                </MotionButton>
              </div>
            </form>
        </MotionModal>
      )}

      {/* =========================================================================
          MODAL 3: TRANSFER STUDENT ("نقل الطالب بين الشعب")
          ========================================================================= */}
      {transferringStudent && (
        <MotionModal
          key="transfer-student-modal"
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm p-4"
          panelClassName="w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[16px] shadow-2xl p-6 text-[#1E293B] dark:text-[#FFFFFF] flex flex-col gap-5"
          onBackdropClick={() => setTransferringStudent(null)}
        >
            <div className="flex items-center justify-between border-b border-[#DCE3ED] dark:border-[#242424] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 w-11 h-11 rounded-xl bg-[#FFF3DF] dark:bg-[#080808] border border-[#F2D6A7] dark:border-[#242424] text-[#B7791F] dark:text-[#D69B42] flex items-center justify-center">
                  <ArrowRightLeft className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-[#1E293B] dark:text-[#FFFFFF]">نقل الطالب بين الصفوف والشُعب</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTransferringStudent(null)}
                className="p-2 text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Current Student Info Card */}
            <div className="bg-[#F8FAFC] dark:bg-[#080808] p-4 rounded-xl border border-[#DCE3ED] dark:border-[#242424] flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#64748B] dark:text-[#A3A3A3]">اسم الطالب:</span>
                <span className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">{transferringStudent.name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#64748B] dark:text-[#A3A3A3]">رقم القيد:</span>
                <span className="text-xs font-mono tabular-nums font-bold text-[#B45309] dark:text-[#D69B42]">
                  {transferringStudent.registrationNumber ? formatNumeralString(transferringStudent.registrationNumber, getActiveNumeralStyle()) : 'غير محدد'}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-[#DCE3ED] dark:border-[#242424] pt-2 mt-1">
                <span className="text-xs text-[#64748B] dark:text-[#A3A3A3]">الموقع الحالي:</span>
                <span className="text-xs font-bold text-[#059669] dark:text-[#00D878]">
                  {classes.find((c) => c.id === transferringStudent.classId)?.name} — شعبة{' '}
                  {sections.find((s) => s.id === transferringStudent.sectionId)?.name}
                </span>
              </div>
            </div>

            {/* Target Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F8FAFC] dark:bg-[#080808] p-4 rounded-xl border border-[#DCE3ED] dark:border-[#242424]">
              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5">الصف الجديد</label>
                <div className="relative">
                  <select
                    value={transferTargetClassId}
                    onChange={(e) => setTransferTargetClassId(e.target.value)}
                    className="w-full h-9 px-3 pr-3 pl-8 text-xs bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-bold appearance-none cursor-pointer focus:border-[#3976DB] dark:focus:border-[#00D878] focus:ring-2 focus:ring-[#3976DB]/15 dark:focus:ring-[#00D878]/15 focus:outline-none transition"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2 top-2.5 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5">
                  الشعبة الجديدة {transferAvailableSections.length > 0 && <span className="text-[#C83D4B] dark:text-[#E35D6A]">*</span>}
                </label>
                <div className="relative">
                  <select
                    value={transferTargetSectionId}
                    disabled={transferAvailableSections.length === 0}
                    onChange={(e) => setTransferTargetSectionId(e.target.value)}
                    className={`w-full h-9 px-3 pr-3 pl-8 text-xs bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-bold appearance-none cursor-pointer focus:border-[#3976DB] dark:focus:border-[#00D878] focus:ring-2 focus:ring-[#3976DB]/15 dark:focus:ring-[#00D878]/15 focus:outline-none transition ${
                      transferAvailableSections.length === 0 ? 'opacity-60 cursor-not-allowed bg-[#EDF1F7] dark:bg-[#080808]' : ''
                    }`}
                  >
                    {transferAvailableSections.length === 0 ? (
                      <option value="">(الصف المختار لا يحتوي على شُعب)</option>
                    ) : (
                      <>
                        {transferAvailableSections.length > 1 && (
                          <option value="">-- اختر الشعبة المستهدفة --</option>
                        )}
                        {transferAvailableSections.map((s) => (
                          <option key={s.id} value={s.id}>
                            الشعبة {s.name}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                  <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2 top-2.5 pointer-events-none" />
                </div>
                {transferAvailableSections.length === 0 && (
                  <span className="text-[10px] text-[#059669] dark:text-[#00D878] mt-1 block">
                    ✓ سيتم نقل الطالب إلى الصف مباشرة دون ربطه بشعبة
                  </span>
                )}
              </div>
            </div>

            {/* Confirmation Alert Box */}
            <div className="bg-[#D69B42]/10 dark:bg-[#080808] border border-[#D69B42]/30 p-3.5 rounded-xl text-xs flex items-start gap-2.5 text-[#B45309] dark:text-[#D69B42]">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong>تأكيد نقل الطالب:</strong> سيتم نقل الطالب «{transferringStudent.name}» إلى (
                {classes.find((c) => c.id === transferTargetClassId)?.name} - شعبة{' '}
                {sections.find((s) => s.id === transferTargetSectionId)?.name}).
                <span className="block mt-1 text-[#475569] dark:text-[#A3A3A3]">
                  سيتم الحفاظ على درجات الطالب السابقة تلقائياً تحت صفه الأصلي لتفادي خلط الدرجات بين الصفوف.
                </span>
              </div>
            </div>

            {/* Correction Checkbox Option */}
            <div className="bg-[#F8FAFC] dark:bg-[#080808] p-3 rounded-xl border border-[#DCE3ED] dark:border-[#242424]">
              <label className="flex items-center gap-2.5 cursor-pointer text-xs text-[#1E293B] dark:text-[#FFFFFF] font-bold">
                <input
                  type="checkbox"
                  checked={isTransferCorrection}
                  onChange={(e) => setIsTransferCorrection(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#D69B42] bg-white dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424]"
                />
                <span>تصحيح خطأ إدخال (تحويل سجلات الدرجات الحالية للصف الجديد)</span>
              </label>
              <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-1 pr-6">
                فعّل هذا الخيار فقط إذا كان الطالب قد سُجِّل بالخطأ في صف غير صفه الحقيقي، وتريد تصحيح درجة السجل الحالية وتغيير صفها للصف المستهدف.
              </p>
            </div>

            {/* Modal Buttons */}
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
              <MotionButton
                type="button"
                onClick={() => setTransferringStudent(null)}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] transition-colors cursor-pointer"
              >
                إلغاء
              </MotionButton>
              <MotionButton
                type="button"
                onClick={handleExecuteTransfer}
                disabled={
                  transferTargetClassId === transferringStudent.classId &&
                  transferTargetSectionId === transferringStudent.sectionId
                }
                className="px-5 py-2 text-xs font-bold rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black disabled:opacity-50 disabled:cursor-not-allowed shadow-sm flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>تأكيد وتنفيذ النقل</span>
              </MotionButton>
            </div>
        </MotionModal>
      )}

      {/* =========================================================================
          MODAL 4: IMPORT STUDENTS FROM EXCEL ("استيراد الطلاب من Excel")
          ========================================================================= */}
      {isImportModalOpen && (
        <MotionModal
          key="import-students-modal"
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm p-4"
          panelClassName="w-full max-w-2xl bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[16px] shadow-2xl p-6 text-[#1E293B] dark:text-[#FFFFFF] flex flex-col gap-5 max-h-[92dvh] overflow-y-auto"
          onBackdropClick={() => setIsImportModalOpen(false)}
        >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#DCE3ED] dark:border-[#242424] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 w-11 h-11 rounded-xl bg-[#E8EFFF] dark:bg-[#080808] border border-[#D3DFFF] dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">استيراد الطلاب من ملف Excel</h3>
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
                    قالب موحّد لكل الصفوف والشعب؛ يحدد البرنامج موقع كل طالب تلقائياً من ملف Excel
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="p-2 text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Step 1: Choose year; classes and sections are assigned from each Excel row. */}
            <div className="bg-[#F8FAFC] dark:bg-[#080808] p-4 rounded-xl border border-[#DCE3ED] dark:border-[#242424] flex flex-col gap-2.5">
              <span className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3] flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black font-black flex items-center justify-center text-[10px]">١</span>
                <span>حدد العام الدراسي فقط؛ الصف والشعبة سيُحددان تلقائياً من بيانات كل طالب.</span>
              </span>
              <div className="mt-1 max-w-sm">
                <label className="block text-[11px] text-[#64748B] dark:text-[#A3A3A3] mb-1">العام الدراسي</label>
                <div className="relative">
                  <select
                    value={importYearId}
                    onChange={(e) => setImportYearId(e.target.value)}
                    className="w-full h-9 px-2.5 pr-2.5 pl-7 text-xs bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-bold appearance-none cursor-pointer focus:border-[#3976DB] dark:focus:border-[#00D878] focus:ring-2 focus:ring-[#3976DB]/15 dark:focus:ring-[#00D878]/15 focus:outline-none transition"
                  >
                    {academicYears.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3] absolute left-2 top-3 pointer-events-none" />
                </div>
              </div>
            </div>

            {/* Step 2: File Picker */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3] flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black font-black flex items-center justify-center text-[10px]">
                    ٢
                  </span>
                  <span>اختيار ملف Excel (.xlsx أو .xls):</span>
                </span>
                <button
                  type="button"
                  onClick={downloadStudentTemplate}
                  className="text-xs text-[#3156C9] dark:text-[#00D878] hover:underline font-medium cursor-pointer flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تنزيل القالب الرسمي الفارغ</span>
                </button>
              </span>

              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-[#DCE3ED] dark:border-[#242424] hover:border-[#2785F5] dark:hover:border-[#00D878] bg-[#F8FAFC] dark:bg-[#080808] hover:bg-[#3156C9]/5 dark:hover:bg-[#151515] p-6 rounded-xl flex flex-col items-center justify-center text-center cursor-pointer transition-colors group"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx, .xls"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <div className="w-12 h-12 rounded-xl bg-[#EDF1F7] dark:bg-[#0D0D0D] border border-transparent dark:border-[#242424] group-hover:bg-[#3156C9]/12 dark:group-hover:bg-[#00D878]/15 flex items-center justify-center text-[#64748B] dark:text-[#A3A3A3] group-hover:text-[#3156C9] dark:group-hover:text-[#00D878] mb-2 transition-colors">
                  <Upload className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                  {importedFileName ? importedFileName : 'انقر لاختيار ملف Excel من جهازك'}
                </p>
                <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1">
                  يدعم أعمدة: اسم الطالب، الصف، الشعبة (إن وجدت)، رقم القيد، رقم هاتف الأب
                </p>
              </div>
            </div>

            {/* Loading state */}
            {isParsingExcel && (
              <div className="text-center py-6 text-sm text-[#475569] dark:text-[#A3A3A3] flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-[#3156C9] dark:border-[#00D878] border-t-transparent rounded-full animate-spin" />
                <span>جاري قراءة الملف والتحقق من الأسماء وأرقام القيد...</span>
              </div>
            )}

            {/* Step 3: Analysis & Preview Results */}
            {parseResult && (
              <div className="flex flex-col gap-3">
                {/* Parse Error on File level */}
                {!parseResult.success ? (
                  <div className="bg-[#E35D6A]/10 dark:bg-[#E35D6A]/15 border border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A] p-4 rounded-xl text-xs flex items-center gap-2.5">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <span>{parseResult.errorMessage}</span>
                  </div>
                ) : (
                  <>
                    {/* Summary Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="bg-[#F8FAFC] dark:bg-[#080808] p-3 rounded-lg border border-[#DCE3ED] dark:border-[#242424] text-center">
                        <span className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">إجمالي السجلات</span>
                        <div className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF] font-mono tabular-nums mt-0.5">
                          {parseResult.totalRows}
                        </div>
                      </div>

                      <div className="bg-[#10B981]/12 dark:bg-[#080808] p-3 rounded-lg border border-[#10B981]/30 dark:border-[#00D878]/30 text-center">
                        <span className="text-[11px] text-[#059669] dark:text-[#00D878]">صالحة للاستيراد</span>
                        <div className="text-base font-black text-[#059669] dark:text-[#00D878] font-mono tabular-nums mt-0.5">
                          {parseResult.validRows.length}
                        </div>
                      </div>

                      <div className="bg-[#E35D6A]/10 dark:bg-[#080808] p-3 rounded-lg border border-[#E35D6A]/30 text-center">
                        <span className="text-[11px] text-[#C83D4B] dark:text-[#E35D6A]">مرفوضة لوجود أخطاء</span>
                        <div className="text-base font-black text-[#C83D4B] dark:text-[#E35D6A] font-mono tabular-nums mt-0.5">
                          {parseResult.invalidRows.length}
                        </div>
                      </div>
                    </div>

                    {/* Rejected Rows Alerts */}
                    {parseResult.invalidRows.length > 0 && (
                      <div className="bg-[#E35D6A]/10 dark:bg-[#080808] border border-[#E35D6A]/30 p-3.5 rounded-xl text-xs flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5 text-[#C83D4B] dark:text-[#E35D6A] font-bold mb-1">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>
                            تم رصد أخطاء في {parseResult.invalidRows.length} سجل (لن يتم استيرادها لمنع التكرار
                            أو الأخطاء):
                          </span>
                        </div>
                        <ul className="list-disc list-inside space-y-1 text-[#C83D4B] dark:text-[#E35D6A] font-medium">
                          {parseResult.invalidRows.slice(0, 5).map((row, i) => (
                            <li key={i}>
                              صف Excel {row.rowNumber}: {row.name || '«بدون اسم»'} —{' '}
                              {row.errors.join('، ')}
                            </li>
                          ))}
                          {parseResult.invalidRows.length > 5 && (
                            <li className="text-[#64748B] dark:text-[#A3A3A3]">
                              ... بالإضافة إلى {parseResult.invalidRows.length - 5} سجل آخر يحتوي على أخطاء.
                            </li>
                          )}
                        </ul>
                      </div>
                    )}

                    {/* Preview Table of Valid Rows */}
                    {parseResult.validRows.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3]">
                          معاينة الطلاب الجاهزين للاستيراد (<span className="font-mono tabular-nums">{formatDisplayNumber(parseResult.validRows.length, getActiveNumeralStyle())}</span> طالب):
                        </span>
                        <div className="max-h-44 overflow-y-auto border border-[#DCE3ED] dark:border-[#242424] rounded-lg">
                          <table className="w-full text-xs text-right border-collapse">
                            <thead className="bg-[#EDF1F7] dark:bg-[#151515] sticky top-0 border-b border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#FFFFFF]">
                              <tr>
                                <th className="p-2 w-10 text-center">#</th>
                                <th className="p-2">اسم الطالب</th>
                                <th className="p-2 w-28">الصف</th>
                                <th className="p-2 w-20">الشعبة</th>
                                <th className="p-2 w-28">رقم القيد</th>
                                <th className="p-2 w-32">هاتف الأب</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424] bg-white dark:bg-[#0D0D0D]">
                              {parseResult.validRows.map((r, i) => (
                                <tr key={i} className="hover:bg-[#F8FAFC] dark:hover:bg-[#151515]">
                                  <td className="p-2 text-center text-[#64748B] dark:text-[#A3A3A3] font-mono tabular-nums">{formatDisplayNumber(i + 1, getActiveNumeralStyle())}</td>
                                  <td className="p-2 font-bold text-[#1E293B] dark:text-[#FFFFFF]">{r.name}</td>
                                  <td className="p-2 text-[#475569] dark:text-[#A3A3A3]">{r.className}</td>
                                  <td className="p-2 text-[#475569] dark:text-[#A3A3A3]">{r.sectionName || '—'}</td>
                                  <td className="p-2 font-mono tabular-nums text-[#B45309] dark:text-[#D69B42]">
                                    {r.registrationNumber ? formatNumeralString(r.registrationNumber, getActiveNumeralStyle()) : '—'}
                                  </td>
                                  <td className="p-2 font-mono tabular-nums text-[#475569] dark:text-[#A3A3A3]">
                                    {r.fatherPhone || '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Modal Buttons */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#DCE3ED] dark:border-[#242424]">
              <MotionButton
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] transition-colors cursor-pointer"
              >
                إلغاء
              </MotionButton>
              <MotionButton
                type="button"
                onClick={handleConfirmBatchImport}
                disabled={!parseResult || parseResult.validRows.length === 0}
                className="px-5 py-2 text-xs font-bold rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black disabled:opacity-50 disabled:cursor-not-allowed shadow-sm flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>
                  تأكيد واستيراد {parseResult?.validRows.length ? `(${parseResult.validRows.length}) طالب` : ''}
                </span>
              </MotionButton>
            </div>
        </MotionModal>
      )}

      {/* =========================================================================
          MODAL 5: DELETE STUDENT CONFIRMATION
          ========================================================================= */}
      {deletingStudent && (
        <MotionModal
          key="delete-student-modal"
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm p-4"
          panelClassName="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[16px] shadow-2xl p-6 text-[#1E293B] dark:text-[#FFFFFF] flex flex-col gap-5"
          onBackdropClick={() => { if (!isDeleting) setDeletingStudent(null); }}
        >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#DCE3ED] dark:border-[#242424] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-[#E35D6A]/10 dark:bg-[#080808] border border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A]">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">تأكيد حذف الطالب</h3>
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">إجراء نهائي لا يمكن التراجع عنه</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isDeleting && setDeletingStudent(null)}
                disabled={isDeleting}
                className="p-2 text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] rounded-lg cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Warning Message */}
            <div className="bg-[#E35D6A]/10 dark:bg-[#080808] border border-[#E35D6A]/30 p-4 rounded-xl text-xs flex flex-col gap-2.5 text-[#C83D4B] dark:text-[#E35D6A]">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                <div className="leading-relaxed font-medium text-[#1E293B] dark:text-[#FFFFFF]">
                  هل أنت متأكد من رغبتك في حذف الطالب <strong className="underline font-bold px-1">{deletingStudent.name}</strong>؟
                </div>
              </div>
              <div className="text-[11px] text-[#C83D4B] dark:text-[#E35D6A] bg-white/80 dark:bg-[#0D0D0D] p-2.5 rounded-lg border border-[#E35D6A]/30 leading-normal">
                ⚠️ <strong>تنبيه هام:</strong> سيؤدي تأكيد الحذف إلى مسح سجل الطالب وجميع درجاته المحفوظة في كافة المواد والمراحل، والقرارات الوزارية المرتبطة به نهائياً من قاعدة البيانات.
              </div>
            </div>

            {/* Modal Buttons */}
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
              <MotionButton
                type="button"
                onClick={() => setDeletingStudent(null)}
                disabled={isDeleting}
                className="px-4 py-2.5 text-xs font-bold rounded-xl bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] transition-colors cursor-pointer disabled:opacity-50"
              >
                إلغاء
              </MotionButton>
              <MotionButton
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="px-5 py-2.5 text-xs font-bold rounded-xl bg-[#C83D4B] hover:bg-[#B02E3C] text-white shadow-sm flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>جارٍ الحذف...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>تأكيد الحذف النهائي</span>
                  </>
                )}
              </MotionButton>
            </div>
        </MotionModal>
      )}
      {/* =========================================================================
          MODAL 6: BULK DELETE CONFIRMATION
          ========================================================================= */}
      {isBulkDeleteModalOpen && (
        <MotionModal
          key="bulk-delete-students-modal"
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/80 backdrop-blur-xs p-4"
          panelClassName="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-white dark:bg-[#0D0D0D] border border-[#E35D6A]/40 rounded-[16px] shadow-2xl p-6 text-[#1E293B] dark:text-[#FFFFFF] flex flex-col gap-4"
          onBackdropClick={() => { if (!isBulkDeleting) setIsBulkDeleteModalOpen(false); }}
        >
            <div className="flex items-center gap-3 text-[#C83D4B] dark:text-[#E35D6A] border-b border-[#DCE3ED] dark:border-[#242424] pb-3">
              <div className="p-2 rounded-lg bg-[#E35D6A]/10 dark:bg-[#080808] border border-[#E35D6A]/30">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-black text-[#1E293B] dark:text-[#FFFFFF]">تأكيد الحذف الجماعي</h3>
            </div>

            <div className="space-y-3">
              <p className="text-sm font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                هل أنت متأكد من رغبتك في حذف <span className="text-[#C83D4B] dark:text-[#E35D6A] underline font-mono tabular-nums">{selectedStudentIds.length}</span> طلاب دفعة واحدة؟
              </p>
              <div className="p-3 bg-[#E35D6A]/10 dark:bg-[#080808] border border-[#E35D6A]/30 rounded-xl space-y-2">
                <p className="text-xs text-[#C83D4B] dark:text-[#E35D6A] leading-relaxed font-bold">
                  تحذير نهائي: هذا الإجراء سيؤدي إلى مسح الطلاب المحددّين وكافة سجلات درجاتهم وتقاريرهم من قاعدة البيانات بصورة نهائية ولا يمكن التراجع عن ذلك.
                </p>
              </div>
              
              {isBulkDeleting && (
                <div className="flex items-center gap-2 text-xs text-[#B45309] dark:text-[#D69B42] font-bold">
                  <div className="w-4 h-4 border-2 border-[#B45309] dark:border-[#D69B42] border-t-transparent rounded-full animate-spin" />
                  جاري معالجة الحذف الجماعي... يرجى الانتظار
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
              <MotionButton
                type="button"
                disabled={isBulkDeleting}
                onClick={() => setIsBulkDeleteModalOpen(false)}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] transition-colors cursor-pointer disabled:opacity-50"
              >
                إلغاء
              </MotionButton>
              <MotionButton
                type="button"
                disabled={isBulkDeleting}
                onClick={handleBulkDelete}
                className="px-6 py-2 text-xs font-black rounded-xl bg-[#C83D4B] hover:bg-[#B02E3C] text-white shadow-sm transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
              >
                {isBulkDeleting ? 'جاري الحذف...' : 'نعم، احذف الكل نهائياً'}
              </MotionButton>
            </div>
        </MotionModal>
      )}
      </AnimatePresence>
    </div>
  );
};
