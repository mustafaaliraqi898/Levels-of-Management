import React, { useState, useMemo, useEffect, useRef } from 'react';
import { SchoolClass, SchoolClassType, Section, Student, Subject, GradeRecord, AcademicYear } from '../../types';
import { db } from '../../services/storage';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import {
  Layers,
  Plus,
  Edit3,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  X,
  FolderPlus,
  Users,
  BookOpen,
  ShieldAlert,
  Info,
  Check,
  Archive,
  Copy,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Settings2,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { MotionButton, MotionModal } from '../../motion/primitives';
import {
  autoDetectStage,
  CLASS_TYPE_OPTIONS,
  getClassTypeLabel,
  STAGE_OPTIONS,
} from '../../utils/classCreation';
import { AddClassModal } from './AddClassModal';

interface ClassesManagementProps {
  classes: SchoolClass[];
  sections: Section[];
  students?: Student[];
  subjects?: Subject[];
  grades?: Record<string, GradeRecord>;
  academicYears?: AcademicYear[];
}

export const ClassesManagement: React.FC<ClassesManagementProps> = ({
  classes,
  sections,
  students = [],
  subjects = [],
  grades = {},
  academicYears = [],
}) => {
  const currentYear = academicYears.find((y) => y.isCurrent) || academicYears[0];
  const [selectedYearId, setSelectedYearId] = useState<string>(currentYear?.id || '');

  // Add Class Modal State
  const [isAddClassModalOpen, setIsAddClassModalOpen] = useState(false);

  // Copy Structure Modal State
  const [isCopyModalOpen, setIsCopyModalOpen] = useState(false);
  const [copySourceYearId, setCopySourceYearId] = useState<string>('');

  // Edit Class Modal State
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [editClassName, setEditClassName] = useState('');
  const [editClassStage, setEditClassStage] = useState('إعدادي');
  const [editClassType, setEditClassType] = useState<SchoolClassType | ''>('');
  const [editManualStageSelected, setEditManualStageSelected] = useState(false);
  const [editClassError, setEditClassError] = useState<string | null>(null);

  // Delete Class Modal State
  const [deletingClass, setDeletingClass] = useState<SchoolClass | null>(null);
  const [confirmCascadeDelete, setConfirmCascadeDelete] = useState(false);

  // Manage Sections Modal State (for a specific class)
  const [managingClass, setManagingClass] = useState<SchoolClass | null>(null);
  const [newSectionNameInput, setNewSectionNameInput] = useState('');
  const [manageSectionError, setManageSectionError] = useState<string | null>(null);

  // Edit Section Modal State
  const [editingSection, setEditingSection] = useState<Section | null>(null);
  const [editSectionName, setEditSectionName] = useState('');
  const [editSectionError, setEditSectionError] = useState<string | null>(null);

  // Delete Section Modal State
  const [deletingSection, setDeletingSection] = useState<Section | null>(null);

  // Toast Notification State
  const [toastMessage, setToastMessage] = useState<{
    text: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);

  useEffect(() => {
    if (currentYear && !selectedYearId) {
      setSelectedYearId(currentYear.id);
    }
  }, [currentYear, selectedYearId]);

  // Filter classes strictly by selected academic year
  const filteredClasses = useMemo(() => {
    return filterClassesByAcademicYear(classes, selectedYearId, currentYear?.id);
  }, [classes, selectedYearId, currentYear?.id]);

  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const classTabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (filteredClasses.length === 0) {
      setSelectedClassId('');
      return;
    }
    if (!filteredClasses.some((cls) => cls.id === selectedClassId)) {
      setSelectedClassId(filteredClasses[0].id);
    }
  }, [filteredClasses, selectedClassId]);

  const selectedClass = useMemo(
    () => filteredClasses.find((cls) => cls.id === selectedClassId) || null,
    [filteredClasses, selectedClassId]
  );
  const selectedClassSections = useMemo(
    () => selectedClass ? sections.filter((section) => section.classId === selectedClass.id) : [],
    [sections, selectedClass]
  );
  const selectedClassStudents = useMemo(
    () => selectedClass ? students.filter((student) => student.classId === selectedClass.id) : [],
    [students, selectedClass]
  );
  const selectedClassSubjects = useMemo(
    () => selectedClass ? subjects.filter((subject) => subject.classId === selectedClass.id) : [],
    [subjects, selectedClass]
  );

  const scrollClassTabs = (direction: 'left' | 'right') => {
    classTabsRef.current?.scrollBy({ left: direction === 'left' ? -320 : 320, behavior: 'smooth' });
  };

  const visibleClassIds = useMemo(() => new Set(filteredClasses.map((cls) => cls.id)), [filteredClasses]);
  const visibleSectionCount = useMemo(
    () => sections.filter((section) => visibleClassIds.has(section.classId)).length,
    [sections, visibleClassIds]
  );
  const visibleStudentCount = useMemo(
    () => students.filter((student) => visibleClassIds.has(student.classId)).length,
    [students, visibleClassIds]
  );

  // Auto-dismiss toast after 4 seconds
  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => {
        setToastMessage(null);
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  const showToast = (text: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToastMessage({ text, type });
  };

  // Handle auto-detection of stage when editing class name
  const handleEditClassNameChange = (val: string) => {
    setEditClassName(val);
    if (editClassError) setEditClassError(null);

    if (!editManualStageSelected) {
      const detected = autoDetectStage(val);
      if (detected) {
        setEditClassStage(detected);
      }
    }
  };

  const handleEditClassStageChange = (val: string) => {
    setEditClassStage(val);
    setEditManualStageSelected(true);
  };

  // --- Handlers: Copy Structure from Previous Year ---
  const handleCopyStructure = () => {
    if (!copySourceYearId) {
      showToast('يرجى اختيار العام الدراسي المصدر للنسخ.', 'error');
      return;
    }
    if (copySourceYearId === selectedYearId) {
      showToast('لا يمكن النسخ من نفس العام الدراسي المحدد.', 'error');
      return;
    }

    const res = db.copyClassesAndSubjectsFromYear(copySourceYearId, selectedYearId);
    if (res.success) {
      showToast(res.message, 'success');
      setIsCopyModalOpen(false);
      setCopySourceYearId('');
    } else {
      showToast(res.message, 'error');
    }
  };

  // --- Handlers: Add Section to a Class (from Manage Sections Modal) ---
  const handleAddSectionToClass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingClass) return;
    setManageSectionError(null);

    const cleanName = newSectionNameInput.trim();
    if (!cleanName) {
      setManageSectionError('يرجى إدخال اسم أو رمز الشعبة.');
      return;
    }

    if (db.isSectionNameTaken(managingClass.id, cleanName)) {
      setManageSectionError(`الشعبة «${cleanName}» مسجلة مسبقاً في صف «${managingClass.name}».`);
      return;
    }

    db.addSection({
      classId: managingClass.id,
      name: cleanName,
    });

    setNewSectionNameInput('');
    showToast(`تمت إضافة شعبة «${cleanName}» إلى صف «${managingClass.name}» بنجاح.`);
  };

  // --- Handlers: Edit Class ---
  const openEditClassModal = (cls: SchoolClass) => {
    setEditingClass(cls);
    setEditClassName(cls.name);
    setEditClassStage(cls.stage);
    setEditClassType(
      cls.classType === 'non_final' || cls.classType === 'final' ? cls.classType : ''
    );
    setEditManualStageSelected(false);
    setEditClassError(null);
  };

  const handleSaveEditClass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass) return;
    setEditClassError(null);

    const cleanName = editClassName.trim();
    if (!cleanName) {
      setEditClassError('اسم الصف الدراسي لا يمكن أن يكون فارغاً.');
      return;
    }

    if (!editClassStage) {
      setEditClassError('يرجى تحديد المرحلة الدراسية.');
      return;
    }

    if (editClassType !== 'non_final' && editClassType !== 'final') {
      setEditClassError('يرجى تحديد نوع الصف الدراسي (صف غير منتهي أو صف منتهي) قبل حفظ التعديلات.');
      return;
    }

    const result = db.updateClass({
      ...editingClass,
      name: cleanName,
      stage: editClassStage,
      classType: editClassType,
    });

    if (!result.success) {
      setEditClassError(result.message || 'فشل تحديث بيانات الصف.');
      return;
    }

    showToast(`تم تحديث بيانات الصف الدراسي «${cleanName}» بنجاح.`);
    setEditingClass(null);
  };

  // --- Handlers: Delete / Archive Class ---
  const openDeleteClassModal = (cls: SchoolClass) => {
    setDeletingClass(cls);
    setConfirmCascadeDelete(false);
  };

  const handleArchiveClassConfirm = () => {
    if (!deletingClass) return;
    const res = db.archiveClass(deletingClass.id);
    if (res.success) {
      showToast(`تمت أرشفة الصف الدراسي «${deletingClass.name}» وإغلاقه للمحافظة على التاريخ.`, 'info');
      setDeletingClass(null);
    } else {
      showToast(res.message || 'فشلت أرشفة الصف.', 'error');
    }
  };

  const handleCascadeDeleteConfirm = async () => {
    if (!deletingClass) return;
    const res = await db.deleteClassCascade(deletingClass.id);
    if (res.success) {
      showToast(`تم حذف الصف الدراسي «${deletingClass.name}» وكافة البيانات وسجلات الدرجات المرتبطة به نهائياً.`, 'success');
      setDeletingClass(null);
      setConfirmCascadeDelete(false);
    } else {
      showToast((res as any).error || (res as any).message || 'فشل الحذف الشامل للصف.', 'error');
    }
  };

  const handleDeleteClassConfirm = () => {
    if (!deletingClass) return;

    const result = db.deleteClass(deletingClass.id);
    if (!result.success) {
      showToast(result.message || 'تعذر حذف الصف لوجود بيانات مرتبطة.', 'error');
      return;
    }

    showToast(`تم حذف الصف الدراسي «${deletingClass.name}» نهائياً.`, 'success');
    setDeletingClass(null);
  };

  // --- Handlers: Edit Section ---
  const openEditSectionModal = (sec: Section) => {
    setEditingSection(sec);
    setEditSectionName(sec.name);
    setEditSectionError(null);
  };

  const handleSaveEditSection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSection) return;
    setEditSectionError(null);

    const cleanName = editSectionName.trim();
    if (!cleanName) {
      setEditSectionError('اسم أو رمز الشعبة لا يمكن أن يكون فارغاً.');
      return;
    }

    if (db.isSectionNameTaken(editingSection.classId, cleanName, editingSection.id)) {
      setEditSectionError('الشعبة مسجلة مسبقاً في هذا الصف.');
      return;
    }

    const result = db.updateSection({
      ...editingSection,
      name: cleanName,
    });

    if (!result.success) {
      setEditSectionError(result.message || 'فشل تحديث اسم الشعبة.');
      return;
    }

    showToast(`تم تحديث اسم الشعبة إلى «${cleanName}» بنجاح.`);
    setEditingSection(null);
  };

  // --- Handlers: Delete Section ---
  const openDeleteSectionModal = (sec: Section) => {
    setDeletingSection(sec);
  };

  const handleDeleteSectionConfirm = () => {
    if (!deletingSection) return;

    const result = db.deleteSection(deletingSection.id);
    if (!result.success) {
      showToast(result.message || 'تعذر حذف الشعبة لاحتوائها على بيانات مسجلة.', 'error');
      return;
    }

    showToast(`تم حذف الشعبة «${deletingSection.name}» بنجاح.`, 'success');
    setDeletingSection(null);
  };

  // Calculate detailed link counts for the class being deleted
  const deletingClassDetails = useMemo(() => {
    if (!deletingClass) return null;
    const classSections = sections.filter((s) => s.classId === deletingClass.id);
    const classStudents = students.filter((s) => s.classId === deletingClass.id);
    const classSubjects = subjects.filter((s) => s.classId === deletingClass.id);
    const classGradesCount = Object.values(grades).filter((g) => g.classId === deletingClass.id).length;

    const isBlocked =
      classSections.length > 0 ||
      classStudents.length > 0 ||
      classSubjects.length > 0 ||
      classGradesCount > 0;

    return {
      sectionsCount: classSections.length,
      studentsCount: classStudents.length,
      subjectsCount: classSubjects.length,
      gradesCount: classGradesCount,
      isBlocked,
    };
  }, [deletingClass, sections, students, subjects, grades]);

  // Calculate detailed link counts for the section being deleted
  const deletingSectionDetails = useMemo(() => {
    if (!deletingSection) return null;
    const parentClass = classes.find((c) => c.id === deletingSection.classId);
    const sectionStudents = students.filter((s) => s.sectionId === deletingSection.id);
    const sectionGradesCount = Object.values(grades).filter((g) => g.sectionId === deletingSection.id).length;

    const isBlocked = sectionStudents.length > 0 || sectionGradesCount > 0;

    return {
      parentClass,
      studentsCount: sectionStudents.length,
      gradesCount: sectionGradesCount,
      isBlocked,
    };
  }, [deletingSection, classes, students, grades]);

  return (
    <div className="flex flex-col gap-5 pb-10" dir="rtl">
      {toastMessage && (
        <div className={`fixed bottom-6 left-6 z-50 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 border text-sm font-bold animate-in fade-in slide-in-from-bottom duration-200 ${toastMessage.type === 'success' ? 'bg-[#059669] dark:bg-[#00D878] text-white dark:text-black border-[#10B981]/50 dark:border-[#00D878]' : toastMessage.type === 'error' ? 'bg-[#C83D4B] dark:bg-[#E35D6A] text-white dark:text-black border-[#E35D6A]/50' : 'bg-[#1E293B] dark:bg-[#151515] text-white border-[#334155] dark:border-[#242424]'}`}>
          {toastMessage.type === 'success' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertTriangle className="w-5 h-5 shrink-0" />}
          <span>{toastMessage.text}</span>
          <button type="button" onClick={() => setToastMessage(null)} className="p-1 hover:bg-black/20 rounded cursor-pointer mr-2 disabled:cursor-not-allowed"><X className="w-4 h-4" /></button>
        </div>
      )}

      <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-5 sm:p-6 shadow-sm app-card-surface">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#3156C9]/20 dark:border-[#242424] bg-[#3156C9]/8 dark:bg-[#080808] px-3 py-1 text-[11px] font-bold text-[#3156C9] dark:text-[#00D878] mb-2">
              <Layers className="w-3.5 h-3.5" /> إدارة الهيكل الدراسي
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2">
              <Layers className="w-6 h-6 text-[#3156C9] dark:text-[#00D878]" /> إدارة الصفوف والشُعب
            </h1>
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1">اختر الصف الدراسي لعرض الشُعب التابعة له وإحصائياته وإدارته.</p>
          </div>
          <button
            type="button"
            onClick={() => setIsAddClassModalOpen(true)}
            className="h-11 px-5 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" /> إضافة صف دراسي جديد
          </button>
        </div>
      </section>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          { label: 'إجمالي الصفوف', value: filteredClasses.length, icon: Layers, tone: 'blue' },
          { label: 'إجمالي الشُعب', value: visibleSectionCount, icon: FolderPlus, tone: 'violet' },
          { label: 'إجمالي الطلاب', value: visibleStudentCount, icon: Users, tone: 'green' },
          { label: 'إجمالي المواد', value: subjects.filter((subject) => visibleClassIds.has(subject.classId)).length, icon: BookOpen, tone: 'amber' },
        ].map((item) => {
          const tones: Record<string, string> = {
            blue: 'bg-blue-50 dark:bg-[#0D0D0D] text-blue-700 dark:text-[#FFFFFF] border-blue-100 dark:border-[#242424]',
            violet: 'bg-violet-50 dark:bg-[#0D0D0D] text-violet-700 dark:text-[#FFFFFF] border-violet-100 dark:border-[#242424]',
            green: 'bg-emerald-50 dark:bg-[#0D0D0D] text-emerald-700 dark:text-[#00D878] border-emerald-100 dark:border-[#242424]',
            amber: 'bg-amber-50 dark:bg-[#0D0D0D] text-amber-700 dark:text-[#D69B42] border-amber-100 dark:border-[#242424]',
          };
          const saTones: Record<string, string> = {
            blue: 'blue',
            violet: 'sky',
            green: 'emerald',
            amber: 'amber',
          };
          const Icon = item.icon;
          return <div key={item.label} data-sa-kpi={saTones[item.tone]} className={`rounded-2xl border p-4 ${tones[item.tone]}`}>
            <div className="flex items-center justify-between gap-2"><span className="text-xs font-bold opacity-85 dark:text-[#A3A3A3] dark:opacity-100">{item.label}</span><Icon className="w-5 h-5 opacity-80" /></div>
            <div className="text-2xl font-black font-mono tabular-nums mt-2">{item.value}</div>
          </div>;
        })}
      </div>

      <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-3.5 sm:p-4 shadow-sm app-card-surface">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <h2 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2"><GraduationCap className="w-5 h-5 text-[#3156C9] dark:text-[#00D878]" /> الصفوف الدراسية</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <select value={selectedYearId} onChange={(e) => setSelectedYearId(e.target.value)} aria-label="العام الدراسي"
                className="h-10 min-w-[210px] px-3 pl-9 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] font-bold focus:border-[#3976DB] dark:focus:border-[#00D878] focus:outline-none appearance-none cursor-pointer">
                {academicYears.map((year) => <option key={year.id} value={year.id}>العام الدراسي {year.name} {year.isCurrent ? '(الحالي)' : ''}</option>)}
              </select>
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-3 top-3 pointer-events-none" />
            </div>
            <button type="button" onClick={() => setIsCopyModalOpen(true)}
              className="h-10 px-4 rounded-xl bg-[#F1F5FB] hover:bg-[#E5EDF8] dark:bg-[#080808] dark:hover:bg-[#151515] border border-[#D8E2F0] dark:border-[#242424] text-[#263B5A] dark:text-[#FFFFFF] font-bold text-xs flex items-center gap-2 cursor-pointer transition-colors disabled:cursor-not-allowed">
              <Copy className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" /> نسخ صفوف من عام سابق
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => scrollClassTabs('right')} disabled={filteredClasses.length < 2} aria-label="تمرير الصفوف إلى اليمين"
            className="w-9 h-9 shrink-0 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3] hover:text-[#3156C9] dark:hover:text-[#00D878] disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
          <div ref={classTabsRef} className="flex-1 min-w-0 overflow-x-auto flex items-center gap-2.5 py-1 scroll-smooth [scrollbar-width:thin] [scrollbar-color:#B8C7E2_transparent]">
            {filteredClasses.map((cls) => {
              const isActive = selectedClassId === cls.id;
              const count = sections.filter((section) => section.classId === cls.id).length;
              return <button key={cls.id} type="button" onClick={() => setSelectedClassId(cls.id)}
                aria-pressed={isActive}
                className={`shrink-0 min-w-[170px] h-12 px-4 rounded-xl border flex items-center justify-between gap-3 transition-all cursor-pointer disabled:cursor-not-allowed ${isActive ? 'bg-[#3156C9] dark:bg-[#00D878] border-[#3156C9] dark:border-[#00D878] text-white dark:text-black shadow-[0_4px_12px_rgba(49,86,201,0.2)] dark:shadow-none' : 'bg-[#F8FAFC] dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] text-[#334155] dark:text-[#A3A3A3] hover:border-[#9DB7F5] dark:hover:border-[#00D878]/50 dark:hover:text-[#FFFFFF]'}`}> 
                <span className="text-xs font-black whitespace-nowrap">{cls.name}</span>
                <span className={`text-[10px] font-bold rounded-full px-2 py-1 ${isActive ? 'bg-white/20 text-white dark:bg-black/20 dark:text-black' : 'bg-[#E8EEF8] dark:bg-[#151515] text-[#64748B] dark:text-[#A3A3A3]'}`}>{count} شُعب</span>
              </button>;
            })}
            {filteredClasses.length === 0 && <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] py-3 px-2">لا توجد صفوف مسجلة في هذا العام الدراسي.</p>}
          </div>
          <button type="button" onClick={() => scrollClassTabs('left')} disabled={filteredClasses.length < 2} aria-label="تمرير الصفوف إلى اليسار"
            className="w-9 h-9 shrink-0 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3] hover:text-[#3156C9] dark:hover:text-[#00D878] disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
        </div>
      </section>

      {selectedClass ? (
        <div className="grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)] xl:grid-cols-[310px_minmax(0,1fr)] gap-4 items-start">
          {/* الجهة اليمنى: معلومات الصف */}
          <aside className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-4 shadow-sm app-card-surface">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">معلومات الصف</h3>
              <Layers className="w-5 h-5 text-[#3156C9] dark:text-[#00D878]" />
            </div>
            <div className="rounded-xl bg-[#EEF3FF] dark:bg-[#080808] border border-[#D5E0FF] dark:border-[#242424] p-4 text-center">
              <GraduationCap className="w-8 h-8 mx-auto mb-2 text-[#3156C9] dark:text-[#00D878]" />
              <h4 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">{selectedClass.name}</h4>
              <div className="flex flex-wrap items-center justify-center gap-1.5 mt-2">
                <span className="inline-flex px-3 py-1 rounded-full bg-white dark:bg-[#151515] dark:border dark:border-[#242424] text-[#3156C9] dark:text-[#FFFFFF] text-[11px] font-bold">
                  {selectedClass.stage}
                </span>
                <span
                  className={`inline-flex px-3 py-1 rounded-full text-[11px] font-bold border ${
                    selectedClass.classType === 'final'
                      ? 'bg-amber-50 dark:bg-[#0D0D0D] text-amber-700 dark:text-[#D69B42] border-amber-200 dark:border-[#D69B42]/40'
                      : selectedClass.classType === 'non_final'
                      ? 'bg-emerald-50 dark:bg-[#0D0D0D] text-emerald-700 dark:text-[#00D878] border-emerald-200 dark:border-[#00D878]/40'
                      : 'bg-slate-100 dark:bg-[#0D0D0D] text-[#64748B] dark:text-[#A3A3A3] border-[#DCE3ED] dark:border-[#242424]'
                  }`}
                >
                  {getClassTypeLabel(selectedClass.classType)}
                </span>
              </div>
              <div className="mt-2.5 pt-2.5 border-t border-[#D5E0FF]/70 dark:border-[#242424] flex items-center justify-center gap-2 text-[11px]">
                <span className="text-[#475569] dark:text-[#A3A3A3] font-bold">حالة الصف:</span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold border ${
                    selectedClass.isArchived
                      ? 'bg-amber-50 dark:bg-[#0D0D0D] text-amber-700 dark:text-[#D69B42] border-amber-200 dark:border-[#D69B42]/40'
                      : 'bg-emerald-50 dark:bg-[#0D0D0D] text-emerald-700 dark:text-[#00D878] border-emerald-200 dark:border-[#00D878]/40'
                  }`}
                >
                  {selectedClass.isArchived ? 'مؤرشف' : 'نشط'}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-3">
              <div className="rounded-xl bg-violet-50 dark:bg-[#080808] border border-violet-100 dark:border-[#242424] p-3 text-center">
                <FolderPlus className="w-4 h-4 mx-auto text-violet-600 dark:text-[#FFFFFF]" />
                <div className="text-xl font-black text-violet-700 dark:text-[#FFFFFF] tabular-nums mt-1">{selectedClassSections.length}</div>
                <div className="text-[10px] text-violet-700 dark:text-[#A3A3A3] font-bold">عدد الشُعب</div>
              </div>
              <div className="rounded-xl bg-emerald-50 dark:bg-[#080808] border border-emerald-100 dark:border-[#242424] p-3 text-center">
                <Users className="w-4 h-4 mx-auto text-emerald-600 dark:text-[#00D878]" />
                <div className="text-xl font-black text-emerald-700 dark:text-[#00D878] tabular-nums mt-1">{selectedClassStudents.length}</div>
                <div className="text-[10px] text-emerald-700 dark:text-[#A3A3A3] font-bold">عدد الطلاب</div>
              </div>
              <div className="col-span-2 rounded-xl bg-amber-50 dark:bg-[#080808] border border-amber-100 dark:border-[#242424] p-3 flex items-center justify-between">
                <span className="text-[11px] font-bold text-amber-700 dark:text-[#A3A3A3] flex items-center gap-1.5"><BookOpen className="w-4 h-4 text-amber-600 dark:text-[#D69B42]" /> عدد المواد الدراسية</span>
                <strong className="text-lg font-black text-amber-700 dark:text-[#FFFFFF] tabular-nums">{selectedClassSubjects.length}</strong>
              </div>
            </div>
            <div className="flex flex-col gap-2 mt-4 pt-3 border-t border-[#DCE3ED] dark:border-[#242424]">
              <button type="button" onClick={() => openEditClassModal(selectedClass)} className="h-9 rounded-lg bg-[#3156C9]/10 hover:bg-[#3156C9]/15 dark:bg-[#080808] dark:hover:bg-[#151515] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/20 dark:border-[#242424] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:cursor-not-allowed"><Edit3 className="w-4 h-4" /> تعديل بيانات الصف</button>
              <button type="button" onClick={() => openDeleteClassModal(selectedClass)} className="h-9 rounded-lg bg-[#EDF1F7] hover:bg-red-50 dark:bg-[#080808] dark:hover:bg-[#151515] text-[#475569] dark:text-[#A3A3A3] hover:text-red-600 dark:hover:text-[#E35D6A] border border-[#DCE3ED] dark:border-[#242424] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:cursor-not-allowed"><Settings2 className="w-4 h-4" /> أرشفة أو حذف الصف</button>
            </div>
          </aside>

          {/* الجهة اليسرى: الصفوف والشُعب المسجلة */}
          <section className="min-w-0 rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-4 sm:p-5 shadow-sm app-card-surface">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#DCE3ED] dark:border-[#242424]">
              <div>
                <h3 className="text-sm font-black text-[#263B5A] dark:text-[#FFFFFF]">الصفوف والشُعب المسجلة: {selectedClass.name}</h3>
                <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-1">{selectedClassSections.length} شعبة تابعة لهذا الصف</p>
              </div>
              <button type="button" onClick={() => { setManagingClass(selectedClass); setNewSectionNameInput(''); setManageSectionError(null); }}
                className="h-9 px-3 rounded-lg bg-[#3156C9]/10 hover:bg-[#3156C9]/15 dark:bg-[#080808] dark:hover:bg-[#151515] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/25 dark:border-[#242424] font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0">
                <Plus className="w-4 h-4" /> إضافة شعبة جديدة
              </button>
            </div>

            {selectedClassSections.length === 0 ? (
              <div className="text-center py-12 text-[#64748B] dark:text-[#A3A3A3] text-xs">
                <FolderPlus className="w-9 h-9 mx-auto mb-3 opacity-60" />
                <p>لا توجد شعب لهذا الصف حالياً. يمكنك إضافة أول شعبة من الزر أعلاه.</p>
              </div>
            ) : (
              <div className="overflow-x-auto mt-4">
                <table className="w-full min-w-[520px] text-right border-collapse">
                  <thead><tr className="bg-[#EAF0FC] dark:bg-[#151515] text-xs font-black text-[#334B6D] dark:text-[#FFFFFF] border-b border-[#D5E0F0] dark:border-[#242424]">
                    <th className="py-3 px-4 w-14 text-center rounded-tr-xl">ت</th>
                    <th className="py-3 px-4">اسم الشعبة</th>
                    <th className="py-3 px-4 text-center">عدد الطلاب</th>
                    <th className="py-3 px-4 text-center rounded-tl-xl">الإجراءات</th>
                  </tr></thead>
                  <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424] text-xs">
                    {selectedClassSections.map((section, index) => {
                      const count = students.filter((student) => student.sectionId === section.id).length;
                      return <tr key={section.id} className="hover:bg-[#F8FAFC] dark:hover:bg-[#151515] transition-colors">
                        <td className="py-3.5 px-4 text-center font-mono text-[#64748B] dark:text-[#A3A3A3]">{index + 1}</td>
                        <td className="py-3.5 px-4 font-black text-sm text-[#1E293B] dark:text-[#FFFFFF]">شعبة {section.name}</td>
                        <td className="py-3.5 px-4 text-center"><span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-[#080808] border border-emerald-100 dark:border-[#242424] px-3 py-1 text-emerald-700 dark:text-[#00D878] font-bold tabular-nums"><Users className="w-3.5 h-3.5" />{count}</span></td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-center gap-1.5">
                            <button type="button" onClick={() => { setManagingClass(selectedClass); setNewSectionNameInput(''); setManageSectionError(null); }} className="h-8 px-2.5 rounded-lg bg-[#3156C9]/10 dark:bg-[#080808] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/20 dark:border-[#242424] font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer hover:bg-[#3156C9]/15 dark:hover:bg-[#151515] transition-colors disabled:cursor-not-allowed"><FolderPlus className="w-3.5 h-3.5" /> إدارة الشعبة</button>
                            <button type="button" onClick={() => openEditSectionModal(section)} title="تعديل الشعبة" className="p-2 rounded-lg bg-[#EDF1F7] dark:bg-[#080808] dark:border dark:border-[#242424] text-[#3156C9] dark:text-[#FFFFFF] hover:bg-[#DCE8FF] dark:hover:bg-[#151515] transition-colors cursor-pointer disabled:cursor-not-allowed"><Edit3 className="w-4 h-4" /></button>
                            <button type="button" onClick={() => openDeleteSectionModal(section)} title="حذف الشعبة" className="p-2 rounded-lg bg-[#FDEBEC] dark:bg-[#080808] dark:border dark:border-[#242424] text-[#C83D4B] dark:text-[#E35D6A] hover:bg-[#FBD5D8] dark:hover:bg-[#151515] transition-colors cursor-pointer disabled:cursor-not-allowed"><Trash2 className="w-4 h-4" /></button>
                          </div>
                        </td>
                      </tr>;
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        <section className="rounded-2xl border border-dashed border-[#CBD5E1] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-12 text-center text-sm text-[#64748B] dark:text-[#A3A3A3] app-card-surface">
          <Layers className="w-10 h-10 mx-auto mb-3 opacity-50" />لا توجد صفوف دراسية لعرضها في العام المحدد.
        </section>
      )}
      <AddClassModal
        isOpen={isAddClassModalOpen}
        onClose={() => setIsAddClassModalOpen(false)}
        academicYearId={selectedYearId || currentYear?.id || ''}
        academicYearName={academicYears.find((y) => y.id === selectedYearId)?.name}
        existingClassesCountForYear={filteredClasses.length}
        onCreated={({ schoolClass, message }) => {
          setSelectedClassId(schoolClass.id);
          showToast(message);
        }}
      />

      <AnimatePresence>

      {/* =========================================================================
          MODAL 2: Manage Sections (إدارة الشعب التابعة للصف)
          ========================================================================= */}
      {managingClass && (
        <MotionModal
          key="manage-sections-modal"
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs"
          panelClassName="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[16px] w-full max-w-lg p-6 shadow-2xl flex flex-col gap-4 text-[#1E293B] dark:text-[#FFFFFF] max-h-[92dvh] overflow-y-auto"
          onBackdropClick={() => setManagingClass(null)}
        >
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3ED] dark:border-[#242424]">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-[#3156C9]/10 dark:bg-[#080808] border border-[#3156C9]/25 dark:border-[#242424] text-[#3156C9] dark:text-[#00D878]">
                  <FolderPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF]">إدارة الشعب الدراسية</h3>
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
                    الصف: <strong className="text-[#1E293B] dark:text-[#FFFFFF]">{managingClass.name}</strong> ({managingClass.stage})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setManagingClass(null)}
                className="p-1.5 rounded-lg text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Add Section Form inside Modal */}
            <form onSubmit={handleAddSectionToClass} className="flex flex-col gap-3 p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424]">
              <h4 className="text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
                <span>إضافة شعبة جديدة لهذا الصف</span>
              </h4>

              {manageSectionError && (
                <div className="p-2.5 rounded-lg bg-[#E35D6A]/10 dark:bg-[#0D0D0D] border border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A] text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{manageSectionError}</span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newSectionNameInput}
                  onChange={(e) => {
                    setNewSectionNameInput(e.target.value);
                    if (manageSectionError) setManageSectionError(null);
                  }}
                  placeholder="اسم أو رمز الشعبة (مثال: أ، ب، ج)"
                  className="flex-1 h-10 px-3 text-xs bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF] placeholder:text-[#64748B] dark:placeholder:text-[#737373] focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                  required
                />
                <button
                  type="submit"
                  className="h-10 px-4 rounded-lg bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm shrink-0 disabled:cursor-not-allowed"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة</span>
                </button>
              </div>
            </form>

            {/* Sections List */}
            <div className="flex flex-col gap-2">
              <h4 className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3]">الشعب المسجلة حالياً:</h4>
              {sections.filter((s) => s.classId === managingClass.id).length === 0 ? (
                <div className="p-6 text-center rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-dashed border-[#CBD5E1] dark:border-[#242424] text-xs text-[#64748B] dark:text-[#A3A3A3]">
                  لا توجد شعب مسجلة لهذا الصف حتى الآن.
                </div>
              ) : (
                <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
                  {sections
                    .filter((s) => s.classId === managingClass.id)
                    .map((sec) => {
                      const secStudents = students.filter((st) => st.sectionId === sec.id);
                      return (
                        <div
                          key={sec.id}
                          className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="font-black text-[#1E293B] dark:text-[#FFFFFF] text-sm">شعبة {sec.name}</span>
                            <span className="text-[11px] px-2 py-0.5 rounded bg-white dark:bg-[#151515] border border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3] font-mono tabular-nums">
                              {secStudents.length} طالب
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditSectionModal(sec)}
                              className="p-1.5 rounded hover:bg-[#D69B42]/15 text-[#64748B] dark:text-[#A3A3A3] hover:text-[#B45309] dark:hover:text-[#D69B42] transition-colors cursor-pointer disabled:cursor-not-allowed"
                              title="تعديل اسم الشعبة"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openDeleteSectionModal(sec)}
                              className="p-1.5 rounded hover:bg-[#E35D6A]/15 text-[#64748B] dark:text-[#A3A3A3] hover:text-[#C83D4B] dark:hover:text-[#E35D6A] transition-colors cursor-pointer disabled:cursor-not-allowed"
                              title="حذف الشعبة"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end pt-3 border-t border-[#DCE3ED] dark:border-[#242424]">
              <MotionButton
                type="button"
                onClick={() => setManagingClass(null)}
                className="px-5 py-2 text-xs font-bold rounded-lg bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] dark:border dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                إغلاق
              </MotionButton>
            </div>
        </MotionModal>
      )}

      {/* =========================================================================
          MODAL 3: Edit Class (تعديل بيانات الصف)
          ========================================================================= */}
      {editingClass && (
        <MotionModal
          key="edit-class-modal"
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs"
          panelClassName="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[16px] w-full max-w-md max-h-[92dvh] overflow-y-auto p-6 shadow-2xl flex flex-col gap-4 text-[#1E293B] dark:text-[#FFFFFF]"
          onBackdropClick={() => setEditingClass(null)}
        >
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3ED] dark:border-[#242424]">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-[#D69B42]/10 dark:bg-[#080808] border border-[#D69B42]/30 text-[#B45309] dark:text-[#D69B42]">
                  <Edit3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF]">تعديل بيانات الصف الدراسي</h3>
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">تحديث اسم الصف والمرحلة الدراسية</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="p-1.5 rounded-lg text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editClassError && (
              <div className="p-3 rounded-lg bg-[#E35D6A]/10 dark:bg-[#0D0D0D] border border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A] text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{editClassError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEditClass} className="flex flex-col gap-4">
              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1">اسم الصف الدراسي</label>
                <input
                  type="text"
                  value={editClassName}
                  onChange={(e) => handleEditClassNameChange(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF] focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1">المرحلة الدراسية</label>
                <select
                  value={editClassStage}
                  onChange={(e) => handleEditClassStageChange(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF] focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden cursor-pointer font-bold"
                >
                  {STAGE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1.5">
                  نوع الصف الدراسي <span className="text-[#C83D4B] dark:text-[#E35D6A]">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="نوع الصف الدراسي">
                  {CLASS_TYPE_OPTIONS.map((option) => {
                    const isSelected = editClassType === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => {
                          setEditClassType(option.value);
                          if (editClassError) setEditClassError(null);
                        }}
                        className={`p-3 rounded-xl border text-right flex items-center justify-between gap-2 transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-[#E8EFFF] dark:bg-[#080808] border-[#3156C9] dark:border-[#00D878] text-[#1E3A8A] dark:text-[#FFFFFF] shadow-xs'
                            : 'bg-[#F8FAFC] dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3] hover:border-[#9CB5E8] dark:hover:border-[#3A3A3A]'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-black">{option.label}</div>
                          <div className="text-[10px] opacity-75 mt-0.5">{option.description}</div>
                        </div>
                        <span
                          className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            isSelected
                              ? 'border-[#3156C9] dark:border-[#00D878] bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                              : 'border-[#94A3B8] dark:border-[#737373] bg-white dark:bg-[#0D0D0D]'
                          }`}
                        >
                          {isSelected && <Check className="w-2.5 h-2.5" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {!editClassType && (
                  <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-1">
                    يرجى اختيار نوع الصف الدراسي قبل حفظ التعديلات.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#DCE3ED] dark:border-[#242424]">
                <MotionButton
                  type="button"
                  onClick={() => setEditingClass(null)}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] dark:border dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  إلغاء
                </MotionButton>
                <MotionButton
                  type="submit"
                  className="px-5 py-2 text-xs font-bold rounded-lg bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm disabled:cursor-not-allowed"
                >
                  <Check className="w-4 h-4" />
                  <span>حفظ التعديلات</span>
                </MotionButton>
              </div>
            </form>
        </MotionModal>
      )}

      {/* =========================================================================
          MODAL 4: Delete / Archive School Class
          ========================================================================= */}
      {deletingClass && deletingClassDetails && (
        <MotionModal
          key="delete-class-modal"
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs"
          panelClassName="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[16px] w-full max-w-lg max-h-[92dvh] overflow-y-auto p-6 shadow-2xl flex flex-col gap-4 text-[#1E293B] dark:text-[#FFFFFF]"
          onBackdropClick={() => setDeletingClass(null)}
        >
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3ED] dark:border-[#242424]">
              <div className="flex items-center gap-2">
                <div
                  className={`p-2 rounded-lg border ${
                    deletingClassDetails.isBlocked
                      ? 'bg-[#D69B42]/10 dark:bg-[#080808] border-[#D69B42]/30 text-[#B45309] dark:text-[#D69B42]'
                      : 'bg-[#E35D6A]/10 dark:bg-[#080808] border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A]'
                  }`}
                >
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF]">إدارة حذف وأرشفة الصف الدراسي</h3>
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
                    الصف: <strong className="text-[#1E293B] dark:text-[#FFFFFF]">{deletingClass.name}</strong> ({deletingClass.stage})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeletingClass(null)}
                className="p-1.5 rounded-lg text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {deletingClassDetails.isBlocked ? (
              <div className="flex flex-col gap-3">
                <div className="p-4 rounded-xl bg-[#D69B42]/10 dark:bg-[#080808] border border-[#D69B42]/30 text-[#1E293B] dark:text-[#FFFFFF] text-xs flex flex-col gap-2">
                  <div className="flex items-center gap-2 font-bold text-[#B45309] dark:text-[#D69B42]">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>يحتوي هذا الصف على سجلات وبيانات مرتبطة بالنظام:</span>
                  </div>
                  <ul className="list-disc list-inside space-y-1 pr-2 text-[#475569] dark:text-[#A3A3A3]">
                    {deletingClassDetails.sectionsCount > 0 && (
                      <li>الشعب المسجلة: <strong className="text-[#B45309] dark:text-[#D69B42] font-mono tabular-nums">{deletingClassDetails.sectionsCount}</strong> شعبة</li>
                    )}
                    {deletingClassDetails.studentsCount > 0 && (
                      <li>الطلاب المقيدون: <strong className="text-[#B45309] dark:text-[#D69B42] font-mono tabular-nums">{deletingClassDetails.studentsCount}</strong> طالب</li>
                    )}
                    {deletingClassDetails.subjectsCount > 0 && (
                      <li>المواد الدراسية: <strong className="text-[#B45309] dark:text-[#D69B42] font-mono tabular-nums">{deletingClassDetails.subjectsCount}</strong> مادة</li>
                    )}
                    {deletingClassDetails.gradesCount > 0 && (
                      <li>سجلات الدرجات: <strong className="text-[#B45309] dark:text-[#D69B42] font-mono tabular-nums">{deletingClassDetails.gradesCount}</strong> سجل درجات</li>
                    )}
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#059669] dark:text-[#00D878] flex items-center gap-1.5">
                      <Archive className="w-4 h-4" />
                      الخيار الأنسب: أرشفة الصف وإغلاقه
                    </span>
                    <button
                      type="button"
                      onClick={handleArchiveClassConfirm}
                      className="px-3 py-1.5 rounded-lg bg-[#D69B42] hover:bg-[#B45309] text-white dark:text-black font-bold text-xs cursor-pointer transition-colors shadow-xs disabled:cursor-not-allowed"
                    >
                      أرشفة الصف
                    </button>
                  </div>
                  <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] leading-relaxed">
                    يتم إغلاق الصف وتغيير حالته إلى مؤرشف للمحافظة على التاريخ الأكاديمي وسجلات السنين الماضية دون أي فقدان للبيانات.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-[#E35D6A]/10 dark:bg-[#080808] border border-[#E35D6A]/30 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#C83D4B] dark:text-[#E35D6A] flex items-center gap-1.5">
                      <Trash2 className="w-4 h-4" />
                      حذف نهائي شامل لكافة البيانات
                    </span>
                    <label className="flex items-center gap-2 cursor-pointer text-xs text-[#C83D4B] dark:text-[#E35D6A] font-bold">
                      <input
                        type="checkbox"
                        checked={confirmCascadeDelete}
                        onChange={(e) => setConfirmCascadeDelete(e.target.checked)}
                        className="w-4 h-4 rounded accent-[#C83D4B] bg-white dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424]"
                      />
                      <span>أنا أتحمل المسؤولية</span>
                    </label>
                  </div>
                  <p className="text-[11px] text-[#475569] dark:text-[#A3A3A3] leading-relaxed">
                    سيتم حذف الصف وكافة الشعب والطلاب والدرجات والمواد التابعة له نهائياً من قاعدة البيانات داخل معاملة آمنة (Transaction).
                  </p>
                  {confirmCascadeDelete && (
                    <button
                      type="button"
                      onClick={handleCascadeDeleteConfirm}
                      className="mt-1 w-full py-2 rounded-lg bg-[#C83D4B] hover:bg-[#B02E3C] text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-sm disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>حذف شامل ونهائي لجميع بيانات الصف</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-[#475569] dark:text-[#A3A3A3] leading-relaxed">
                  هل أنت متأكد من رغبتك في حذف الصف الدراسي «<strong className="text-[#1E293B] dark:text-[#FFFFFF]">{deletingClass.name}</strong>» نهائياً من النظام؟
                </p>
                <div className="p-3 rounded-lg bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-xs text-[#64748B] dark:text-[#A3A3A3]">
                  هذا الصف فارغ ولا يحتوي على أي شعب أو طلاب أو مواد مرتبطة به. هذا الإجراء لا يمكن التراجع عنه بعد تنفيذه.
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#DCE3ED] dark:border-[#242424]">
              <MotionButton
                type="button"
                onClick={() => setDeletingClass(null)}
                className="px-4 py-2 text-xs font-bold rounded-lg bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] dark:border dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                إلغاء
              </MotionButton>

              {!deletingClassDetails.isBlocked && (
                <MotionButton
                  type="button"
                  onClick={handleDeleteClassConfirm}
                  className="px-5 py-2 text-xs font-bold rounded-lg bg-[#C83D4B] hover:bg-[#B02E3C] text-white flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>تأكيد حذف الصف</span>
                </MotionButton>
              )}
            </div>
        </MotionModal>
      )}

      {/* =========================================================================
          MODAL 5: Edit Section (تعديل اسم أو رمز الشعبة)
          ========================================================================= */}
      {editingSection && (
        <MotionModal
          key="edit-section-modal"
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs"
          panelClassName="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[16px] w-full max-w-md max-h-[92dvh] overflow-y-auto p-6 shadow-2xl flex flex-col gap-4 text-[#1E293B] dark:text-[#FFFFFF]"
          onBackdropClick={() => setEditingSection(null)}
        >
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3ED] dark:border-[#242424]">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-[#D69B42]/10 dark:bg-[#080808] border border-[#D69B42]/30 text-[#B45309] dark:text-[#D69B42]">
                  <Edit3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF]">تعديل الشعبة</h3>
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">تعديل اسم أو رمز الشعبة الدراسية</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingSection(null)}
                className="p-1.5 rounded-lg text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editSectionError && (
              <div className="p-3 rounded-lg bg-[#E35D6A]/10 dark:bg-[#0D0D0D] border border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A] text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{editSectionError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEditSection} className="flex flex-col gap-4">
              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-1">اسم أو رمز الشعبة</label>
                <input
                  type="text"
                  value={editSectionName}
                  onChange={(e) => {
                    setEditSectionName(e.target.value);
                    if (editSectionError) setEditSectionError(null);
                  }}
                  className="w-full h-10 px-3 text-sm bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF] focus:border-[#2785F5] dark:focus:border-[#00D878] focus:outline-hidden"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
                <MotionButton
                  type="button"
                  onClick={() => setEditingSection(null)}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] dark:border dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  إلغاء
                </MotionButton>
                <MotionButton
                  type="submit"
                  className="px-5 py-2 text-xs font-bold rounded-lg bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm disabled:cursor-not-allowed"
                >
                  <Check className="w-4 h-4" />
                  <span>حفظ التعديل</span>
                </MotionButton>
              </div>
            </form>
        </MotionModal>
      )}

      {/* =========================================================================
          MODAL 6: Delete Section (حذف الشعبة مع التحقق الآمن)
          ========================================================================= */}
      {deletingSection && deletingSectionDetails && (
        <MotionModal
          key="delete-section-modal"
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs"
          panelClassName="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[16px] w-full max-w-lg max-h-[92dvh] overflow-y-auto p-6 shadow-2xl flex flex-col gap-4 text-[#1E293B] dark:text-[#FFFFFF]"
          onBackdropClick={() => setDeletingSection(null)}
        >
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3ED] dark:border-[#242424]">
              <div className="flex items-center gap-2">
                <div
                  className={`p-2 rounded-lg border ${
                    deletingSectionDetails.isBlocked
                      ? 'bg-[#D69B42]/10 dark:bg-[#080808] border-[#D69B42]/30 text-[#B45309] dark:text-[#D69B42]'
                      : 'bg-[#E35D6A]/10 dark:bg-[#080808] border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A]'
                  }`}
                >
                  {deletingSectionDetails.isBlocked ? (
                    <ShieldAlert className="w-5 h-5" />
                  ) : (
                    <Trash2 className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                    {deletingSectionDetails.isBlocked ? 'تعذر حذف الشعبة الدراسية' : 'تأكيد حذف الشعبة'}
                  </h3>
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
                    شعبة: <strong className="text-[#1E293B] dark:text-[#FFFFFF]">{deletingSection.name}</strong> - صف:{' '}
                    <strong className="text-[#1E293B] dark:text-[#FFFFFF]">{deletingSectionDetails.parentClass?.name || ''}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeletingSection(null)}
                className="p-1.5 rounded-lg text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {deletingSectionDetails.isBlocked ? (
              <div className="flex flex-col gap-3">
                <div className="p-4 rounded-xl bg-[#D69B42]/10 dark:bg-[#080808] border border-[#D69B42]/30 text-[#1E293B] dark:text-[#FFFFFF] text-xs flex flex-col gap-2">
                  <div className="flex items-center gap-2 font-bold text-[#B45309] dark:text-[#D69B42]">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>لا يمكن حذف هذه الشعبة لوجود طلاب وسجلات مسجلة بها:</span>
                  </div>
                  <ul className="list-disc list-inside space-y-1 pr-2 text-[#475569] dark:text-[#A3A3A3]">
                    <li>
                      عدد الطلاب المسجلين حالياً: <strong className="text-[#B45309] dark:text-[#D69B42] font-mono tabular-nums">{deletingSectionDetails.studentsCount}</strong> طالب
                    </li>
                    {deletingSectionDetails.gradesCount > 0 && (
                      <li>
                        سجلات الدرجات المسجلة في الشعبة: <strong className="text-[#B45309] dark:text-[#D69B42] font-mono tabular-nums">{deletingSectionDetails.gradesCount}</strong> سجل
                      </li>
                    )}
                  </ul>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-[#475569] dark:text-[#A3A3A3] leading-relaxed">
                  هل أنت متأكد من رغبتك في حذف الشعبة «<strong className="text-[#1E293B] dark:text-[#FFFFFF]">{deletingSection.name}</strong>» نهائياً؟
                </p>
                <div className="p-3 rounded-lg bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-xs text-[#64748B] dark:text-[#A3A3A3]">
                  هذه الشعبة لا تحتوي على أي طلاب أو درجات مسجلة، ويمكن حذفها بأمان تام.
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#DCE3ED] dark:border-[#242424]">
              <MotionButton
                type="button"
                onClick={() => setDeletingSection(null)}
                className="px-4 py-2 text-xs font-bold rounded-lg bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] dark:border dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                {deletingSectionDetails.isBlocked ? 'إغلاق' : 'إلغاء'}
              </MotionButton>

              {!deletingSectionDetails.isBlocked && (
                <MotionButton
                  type="button"
                  onClick={handleDeleteSectionConfirm}
                  className="px-5 py-2 text-xs font-bold rounded-lg bg-[#C83D4B] hover:bg-[#B02E3C] text-white flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>تأكيد حذف الشعبة</span>
                </MotionButton>
              )}
            </div>
        </MotionModal>
      )}
      </AnimatePresence>
    </div>
  );
};
