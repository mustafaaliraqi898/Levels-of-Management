import React, { useEffect, useMemo, useState } from 'react';
import {
  AcademicYear,
  AdminCardSequenceOrderConfig,
  SchoolClass,
  Section,
  Student,
} from '../../types';
import {
  compareStudentsWithinSection,
  getSavedStudentOrderForSection,
  getSectionStudentKey,
  reorderStudentIdList,
  sortStudentsBySectionOrder,
} from '../../utils/adminSequenceUtils';
import { filterClassesByAcademicYear } from '../../utils/academicYearUtils';
import { db } from '../../services/storage';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpToLine,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Info,
  RotateCcw,
  Save,
  Undo2,
  Users,
} from 'lucide-react';

interface AdminStudentOrderManagerProps {
  academicYearId: string;
  academicYear?: AcademicYear | null;
  defaultYearId?: string;
  classes: SchoolClass[];
  sections: Section[];
  students: Student[];
  savedOrder: AdminCardSequenceOrderConfig | null;
  initialClassId?: string;
  initialSectionId?: string;
  onOrderSaved: (saved: AdminCardSequenceOrderConfig | null) => void;
}

interface PendingSwitchTarget {
  type: 'class' | 'section';
  value: string;
}

export const AdminStudentOrderManager: React.FC<AdminStudentOrderManagerProps> = ({
  academicYearId,
  academicYear,
  defaultYearId,
  classes,
  sections,
  students,
  savedOrder,
  initialClassId,
  initialSectionId,
  onOrderSaved,
}) => {
  const yearClasses = useMemo(
    () =>
      filterClassesByAcademicYear(classes, academicYearId, defaultYearId || academicYearId)
        .slice()
        .sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999) || a.name.localeCompare(b.name, 'ar')),
    [classes, academicYearId, defaultYearId]
  );

  const [selectedClassId, setSelectedClassId] = useState<string>(() => {
    if (initialClassId && yearClasses.some((c) => c.id === initialClassId)) {
      return initialClassId;
    }
    return yearClasses[0]?.id || '';
  });

  useEffect(() => {
    if (yearClasses.length === 0) {
      if (selectedClassId !== '') setSelectedClassId('');
      return;
    }
    if (!yearClasses.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(
        initialClassId && yearClasses.some((c) => c.id === initialClassId)
          ? initialClassId
          : yearClasses[0].id
      );
    }
  }, [yearClasses, selectedClassId, initialClassId]);

  const classSections = useMemo(
    () =>
      sections
        .filter((s) => s.classId === selectedClassId)
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, 'ar')),
    [sections, selectedClassId]
  );

  const [selectedSectionId, setSelectedSectionId] = useState<string>(() => {
    if (initialSectionId && classSections.some((s) => s.id === initialSectionId)) {
      return initialSectionId;
    }
    return classSections[0]?.id || '';
  });

  useEffect(() => {
    if (classSections.length === 0) {
      if (selectedSectionId !== '') setSelectedSectionId('');
      return;
    }
    if (!classSections.some((s) => s.id === selectedSectionId)) {
      setSelectedSectionId(
        initialSectionId && classSections.some((s) => s.id === initialSectionId)
          ? initialSectionId
          : classSections[0].id
      );
    }
  }, [classSections, selectedSectionId, initialSectionId]);

  // All students belonging to the currently selected academic year + class + section
  const sectionStudentsRaw = useMemo(() => {
    if (!academicYearId || !selectedClassId) return [];
    return students.filter(
      (s) =>
        s.classId === selectedClassId &&
        (s.sectionId || '') === selectedSectionId &&
        (s.academicYearId === academicYearId ||
          (!s.academicYearId && Boolean(defaultYearId && academicYearId === defaultYearId)))
    );
  }, [students, academicYearId, defaultYearId, selectedClassId, selectedSectionId]);

  const sectionStudentsById = useMemo(() => {
    const map = new Map<string, Student>();
    sectionStudentsRaw.forEach((stu) => map.set(stu.id, stu));
    return map;
  }, [sectionStudentsRaw]);

  // Current authoritative saved order for this section
  const savedOrderedStudents = useMemo(
    () =>
      sortStudentsBySectionOrder(
        sectionStudentsRaw,
        savedOrder,
        selectedClassId,
        selectedSectionId
      ),
    [sectionStudentsRaw, savedOrder, selectedClassId, selectedSectionId]
  );

  const savedPositionById = useMemo(() => {
    const map = new Map<string, number>();
    savedOrderedStudents.forEach((stu, idx) => map.set(stu.id, idx + 1));
    return map;
  }, [savedOrderedStudents]);

  const hasCustomSavedOrder = useMemo(
    () => Boolean(getSavedStudentOrderForSection(savedOrder, selectedClassId, selectedSectionId)),
    [savedOrder, selectedClassId, selectedSectionId]
  );

  const [draftIds, setDraftIds] = useState<string[]>(() => savedOrderedStudents.map((s) => s.id));
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingSwitch, setPendingSwitch] = useState<PendingSwitchTarget | null>(null);
  const [positionInputs, setPositionInputs] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [dragState, setDragState] = useState<{
    draggedId: string;
    overId: string | null;
    position: 'before' | 'after' | null;
  } | null>(null);

  const sectionKey = getSectionStudentKey(selectedClassId, selectedSectionId);

  // Sync draft list when switching year/class/section or after a save completes
  useEffect(() => {
    setDraftIds(savedOrderedStudents.map((s) => s.id));
    setHasUnsavedChanges(false);
    setPendingSwitch(null);
    setPositionInputs({});
  }, [academicYearId, sectionKey, savedOrder]);

  // Reconcile draft list cleanly if students are added/removed while viewing this section
  useEffect(() => {
    setDraftIds((prev) => {
      if (prev.length === 0) return savedOrderedStudents.map((s) => s.id);
      const validSet = new Set(sectionStudentsRaw.map((s) => s.id));
      const kept = prev.filter((id) => validSet.has(id));
      const keptSet = new Set(kept);
      const added = sectionStudentsRaw
        .filter((s) => !keptSet.has(s.id))
        .sort(compareStudentsWithinSection)
        .map((s) => s.id);
      const next = [...kept, ...added];
      if (
        next.length === prev.length &&
        next.every((id, i) => id === prev[i])
      ) {
        return prev;
      }
      return next;
    });
  }, [sectionStudentsRaw, savedOrderedStudents]);

  const orderedDraftStudents = useMemo(
    () =>
      draftIds
        .map((id) => sectionStudentsById.get(id))
        .filter((s): s is Student => Boolean(s)),
    [draftIds, sectionStudentsById]
  );

  const markDraftOrder = (nextIds: string[]) => {
    setDraftIds(nextIds);
    const savedIds = savedOrderedStudents.map((s) => s.id);
    const changed =
      nextIds.length !== savedIds.length ||
      nextIds.some((id, i) => id !== savedIds[i]);
    setHasUnsavedChanges(changed);
    setFeedback(null);
    setPositionInputs({});
  };

  const applyPendingSwitch = (target: PendingSwitchTarget) => {
    if (target.type === 'class') {
      setSelectedClassId(target.value);
      const nextSecs = sections
        .filter((s) => s.classId === target.value)
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
      setSelectedSectionId(nextSecs[0]?.id || '');
    } else {
      setSelectedSectionId(target.value);
    }
    setPendingSwitch(null);
    setHasUnsavedChanges(false);
    setFeedback(null);
  };

  const requestClassChange = (nextClassId: string) => {
    if (nextClassId === selectedClassId) return;
    if (hasUnsavedChanges) {
      setPendingSwitch({ type: 'class', value: nextClassId });
      return;
    }
    applyPendingSwitch({ type: 'class', value: nextClassId });
  };

  const requestSectionChange = (nextSectionId: string) => {
    if (nextSectionId === selectedSectionId) return;
    if (hasUnsavedChanges) {
      setPendingSwitch({ type: 'section', value: nextSectionId });
      return;
    }
    applyPendingSwitch({ type: 'section', value: nextSectionId });
  };

  // Drag & Drop handlers
  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, studentId: string) => {
    setDragState({ draggedId: studentId, overId: null, position: null });
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', studentId);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>, targetStudentId: string) => {
    if (!dragState) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragState.draggedId === targetStudentId) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const midpoint = rect.top + rect.height / 2;
    const pos: 'before' | 'after' = e.clientY < midpoint ? 'before' : 'after';

    if (dragState.overId !== targetStudentId || dragState.position !== pos) {
      setDragState({ ...dragState, overId: targetStudentId, position: pos });
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setDragState((prev) => (prev ? { ...prev, overId: null, position: null } : null));
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>, targetStudentId: string) => {
    e.preventDefault();
    if (!dragState || dragState.draggedId === targetStudentId) {
      setDragState(null);
      return;
    }

    const fromIdx = draftIds.indexOf(dragState.draggedId);
    const targetIdx = draftIds.indexOf(targetStudentId);
    if (fromIdx === -1 || targetIdx === -1) {
      setDragState(null);
      return;
    }

    const pos = dragState.position || 'before';
    const withoutMoved = draftIds.filter((id) => id !== dragState.draggedId);
    const adjustedTargetIdx = withoutMoved.indexOf(targetStudentId);
    const insertIdx = pos === 'after' ? adjustedTargetIdx + 1 : adjustedTargetIdx;
    const nextIds = reorderStudentIdList(draftIds, dragState.draggedId, insertIdx);

    markDraftOrder(nextIds);
    setDragState(null);
  };

  const handleDragEnd = () => {
    setDragState(null);
  };

  const handleMoveToPosition = (studentId: string, positionOneBased: number) => {
    if (!Number.isFinite(positionOneBased)) return;
    const targetIdx = Math.max(0, Math.min(draftIds.length - 1, Math.round(positionOneBased) - 1));
    markDraftOrder(reorderStudentIdList(draftIds, studentId, targetIdx));
  };

  const handlePositionInputSubmit = (studentId: string) => {
    const raw = (positionInputs[studentId] || '').trim();
    if (!raw) return;
    // Accept both Western and Eastern Arabic numerals
    const normalized = raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    const parsed = parseInt(normalized, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setFeedback({
        type: 'error',
        text: `أدخل رقم تسلسل صحيح بين 1 و ${orderedDraftStudents.length}.`,
      });
      return;
    }
    handleMoveToPosition(studentId, parsed);
  };

  const handleResetDraftAlphabetical = () => {
    const alphaIds = sectionStudentsRaw
      .slice()
      .sort(compareStudentsWithinSection)
      .map((s) => s.id);
    setDraftIds(alphaIds);
    setHasUnsavedChanges(true);
    setPositionInputs({});
    setFeedback({
      type: 'info',
      text: 'تم ترتيب القائمة أبجدياً مؤقتاً — اضغط «حفظ الترتيب» لاعتماده أو «إلغاء التعديلات» للتراجع.',
    });
  };

  const handleCancelChanges = () => {
    setDraftIds(savedOrderedStudents.map((s) => s.id));
    setHasUnsavedChanges(false);
    setPendingSwitch(null);
    setPositionInputs({});
    setFeedback({
      type: 'info',
      text: 'تم إلغاء التعديلات غير المحفوظة والعودة إلى الترتيب المحفوظ حالياً.',
    });
  };

  const handleSaveOrder = async () => {
    if (!academicYearId || !selectedClassId) {
      setFeedback({ type: 'error', text: 'يرجى اختيار العام الدراسي والصف والشعبة أولاً.' });
      return;
    }
    setIsSaving(true);
    setFeedback(null);
    try {
      const res = await db.saveSectionStudentOrder(
        academicYearId,
        selectedClassId,
        selectedSectionId,
        draftIds
      );
      if (!res.success || !res.data) {
        setFeedback({
          type: 'error',
          text: res.error || 'تعذر حفظ ترتيب الطلاب. بقيت التعديلات الحالية دون فقدان.',
        });
      } else {
        onOrderSaved(res.data);
        setHasUnsavedChanges(false);
        setPositionInputs({});
        const clsName = yearClasses.find((c) => c.id === selectedClassId)?.name || '';
        const secName = classSections.find((s) => s.id === selectedSectionId)?.name || '';
        setFeedback({
          type: 'success',
          text: `تم حفظ ترتيب طلاب ${clsName}${secName ? ` – الشعبة ${secName}` : ''} (${draftIds.length} طالب) وتعميمه على جميع أقسام النظام.`,
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'حدث خطأ أثناء حفظ ترتيب الطلاب. لم تُفقد أي بيانات.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const activeClass = yearClasses.find((c) => c.id === selectedClassId);
  const activeSection = classSections.find((s) => s.id === selectedSectionId);

  return (
    <div className="flex flex-col gap-4 w-full" dir="rtl">
      {/* Controls Card */}
      <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-4 shadow-xs flex flex-col gap-3.5">
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-3 items-end">
          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              الصف الدراسي
            </label>
            <div className="relative">
              <select
                value={selectedClassId}
                onChange={(e) => requestClassChange(e.target.value)}
                disabled={yearClasses.length === 0 || isSaving}
                className="w-full h-10 px-3 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] text-[#1E293B] dark:text-[#FFFFFF] font-bold focus:outline-hidden focus:border-[#3156C9] dark:focus:border-[#00D878] appearance-none cursor-pointer disabled:opacity-50"
              >
                {yearClasses.length === 0 ? (
                  <option value="">(لا توجد صفوف في هذا العام الدراسي)</option>
                ) : (
                  yearClasses.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))
                )}
              </select>
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2.5 top-3 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              الشعبة
            </label>
            <div className="relative">
              <select
                value={selectedSectionId}
                onChange={(e) => requestSectionChange(e.target.value)}
                disabled={classSections.length === 0 || isSaving}
                className="w-full h-10 px-3 text-xs bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] text-[#1E293B] dark:text-[#FFFFFF] font-bold focus:outline-hidden focus:border-[#3156C9] dark:focus:border-[#00D878] appearance-none cursor-pointer disabled:opacity-50"
              >
                {classSections.length === 0 ? (
                  <option value="">(بدون شعبة)</option>
                ) : (
                  classSections.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      الشعبة {sec.name}
                    </option>
                  ))
                )}
              </select>
              <ChevronDown className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute left-2.5 top-3 pointer-events-none" />
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleResetDraftAlphabetical}
              disabled={isSaving || orderedDraftStudents.length <= 1}
              className="h-10 px-3 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#475569] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-45"
              title="ترتيب الطلاب أبجدياً بشكل مؤقت ثم اضغط حفظ الترتيب"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>الترتيب الأبجدي</span>
            </button>

            <button
              type="button"
              onClick={handleCancelChanges}
              disabled={isSaving || !hasUnsavedChanges}
              className="h-10 px-3 rounded-[10px] bg-white hover:bg-[#F8FAFC] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#475569] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-45"
              title="إلغاء جميع التعديلات غير المحفوظة والرجوع للترتيب المحفوظ"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>إلغاء التعديلات</span>
            </button>

            <button
              type="button"
              onClick={handleSaveOrder}
              disabled={isSaving || !academicYearId || !selectedClassId || orderedDraftStudents.length === 0}
              className={`h-10 px-4 rounded-[10px] text-white dark:text-black text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-45 ${
                hasUnsavedChanges
                  ? 'bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] ring-2 ring-[#3156C9]/25 dark:ring-[#00D878]/30'
                  : 'bg-[#0F766E] hover:bg-[#0D655E] dark:bg-[#00D878] dark:hover:bg-[#00C06B]'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'جاري الحفظ...' : 'حفظ الترتيب'}</span>
            </button>
          </div>
        </div>

        {/* Section info summary */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#DCE3ED] dark:border-[#242424] text-[11px] font-bold">
          <div className="flex flex-wrap items-center gap-2 text-[#475569] dark:text-[#A3A3A3]">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF]">
              <Users className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
              <span>
                {activeClass?.name || '—'}
                {activeSection ? ` – الشعبة ${activeSection.name}` : ''}
                {academicYear?.name ? ` (${academicYear.name})` : ''}
              </span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#3156C9]/10 dark:bg-[#00D878]/10 border border-[#3156C9]/25 dark:border-[#00D878]/30 text-[#3156C9] dark:text-[#00D878]">
              {orderedDraftStudents.length > 0
                ? `التسلسل: من 1 إلى ${orderedDraftStudents.length}`
                : 'لا يوجد طلاب'}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3]">
              {hasCustomSavedOrder ? 'ترتيب مخصص محفوظ' : 'ترتيب أبجدي افتراضي'}
            </span>
          </div>

          <span className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
            اسحب أي طالب وأفلته في الموقع المطلوب، أو استخدم أزرار النقل أو أدخل رقم الموقع مباشرة.
          </span>
        </div>

        {/* Pending switch confirmation */}
        {pendingSwitch && (
          <div className="px-3.5 py-3 rounded-xl bg-amber-500/12 border border-amber-500/35 text-amber-900 dark:text-[#FBBF24] text-xs font-bold flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>لديك تعديلات غير محفوظة على ترتيب هذه الشعبة. هل تريد تجاهلها والانتقال؟</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => applyPendingSwitch(pendingSwitch)}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer transition-colors"
              >
                تجاهل والانتقال
              </button>
              <button
                type="button"
                onClick={() => setPendingSwitch(null)}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] text-[11px] font-bold cursor-pointer transition-colors"
              >
                البقاء للحفظ
              </button>
            </div>
          </div>
        )}

        {/* Unsaved banner */}
        {hasUnsavedChanges && !pendingSwitch && feedback?.type !== 'success' && (
          <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-[#D69B42] text-xs font-bold flex items-center gap-2">
            <Info className="w-4 h-4 shrink-0" />
            <span>
              لديك تعديلات غير محفوظة على ترتيب الطلاب — اضغط «حفظ الترتيب» لاعتماد التسلسل الجديد في سجل درجات الإدارة وجميع الأقسام الأخرى، أو «إلغاء التعديلات» للتراجع.
            </span>
          </div>
        )}

        {/* Feedback */}
        {feedback && (
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-[#10B981]/10 dark:bg-[#00D878]/10 border-[#10B981]/35 dark:border-[#00D878]/35 text-[#047857] dark:text-[#00D878]'
                : feedback.type === 'error'
                ? 'bg-red-500/10 border-red-500/35 text-red-700 dark:text-[#E35D6A]'
                : 'bg-[#3156C9]/10 dark:bg-[#00D878]/10 border-[#3156C9]/30 dark:border-[#00D878]/30 text-[#3156C9] dark:text-[#00D878]'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : feedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <Info className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}
      </div>

      {/* Draggable Student List */}
      <section className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] shadow-xs overflow-hidden">
        <div className="px-4 py-3 bg-[#F8FAFC] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] flex items-center justify-between gap-2">
          <h3 className="text-xs sm:text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">
            قائمة طلاب {activeClass?.name || 'الصف'} {activeSection ? `– الشعبة ${activeSection.name}` : ''}
          </h3>
          <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
            الهوية الداخلية والدرجات ثابتة — يتغير الترتيب والتسلسل الظاهر فقط
          </span>
        </div>

        <div className="p-3 sm:p-3.5 flex flex-col gap-1.5">
          {orderedDraftStudents.length === 0 ? (
            <div className="py-12 px-4 text-center rounded-xl border border-dashed border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC]/60 dark:bg-[#080808]">
              <p className="text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
                لا يوجد طلاب مسجلون في هذا الصف والشعبة ضمن العام الدراسي المحدد.
              </p>
            </div>
          ) : (
            orderedDraftStudents.map((student, idx) => {
              const currentPos = idx + 1;
              const prevSavedPos = savedPositionById.get(student.id);
              const movedFromSaved = prevSavedPos !== undefined && prevSavedPos !== currentPos;
              const isDragged = dragState?.draggedId === student.id;
              const isOverBefore =
                dragState?.overId === student.id && dragState.position === 'before';
              const isOverAfter =
                dragState?.overId === student.id && dragState.position === 'after';

              return (
                <div
                  key={student.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, student.id)}
                  onDragOver={(e) => handleDragOver(e, student.id)}
                  onDragLeave={handleDragLeave}
                  onDrop={(e) => handleDrop(e, student.id)}
                  onDragEnd={handleDragEnd}
                  data-student-order-row={student.id}
                  data-student-seq={currentPos}
                  className={`group relative rounded-xl border px-3 py-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 transition-all select-none cursor-grab active:cursor-grabbing ${
                    isDragged
                      ? 'opacity-45 bg-[#EDF1F7] dark:bg-[#151515] border-[#3156C9]/45 dark:border-[#00D878]/45'
                      : movedFromSaved
                      ? 'bg-[#3156C9]/[0.04] dark:bg-[#00D878]/[0.05] border-[#3156C9]/35 dark:border-[#00D878]/35'
                      : 'bg-[#F8FAFC] hover:bg-white dark:bg-[#080808] dark:hover:bg-[#151515] border-[#DCE3ED] dark:border-[#242424] hover:border-[#3156C9]/45 dark:hover:border-[#00D878]/45'
                  } ${
                    isOverBefore ? 'border-t-2 border-t-[#3156C9] dark:border-t-[#00D878]' : ''
                  } ${
                    isOverAfter ? 'border-b-2 border-b-[#3156C9] dark:border-b-[#00D878]' : ''
                  }`}
                >
                  {/* Right side: drag handle + live sequence number + student info */}
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className="text-[#94A3B8] dark:text-[#A3A3A3] group-hover:text-[#3156C9] dark:group-hover:text-[#00D878] transition-colors shrink-0"
                      title="اسحب لإعادة ترتيب الطالب"
                    >
                      <GripVertical className="w-4 h-4" />
                    </span>

                    <span
                      className={`min-w-8 h-7 px-2 rounded-lg text-xs font-black font-mono flex items-center justify-center shrink-0 ${
                        movedFromSaved
                          ? 'bg-[#0F766E] dark:bg-[#00D878] text-white dark:text-black'
                          : 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                      }`}
                      title={`التسلسل الحالي: ${currentPos}`}
                    >
                      {currentPos}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="text-xs sm:text-sm font-black text-[#1E293B] dark:text-[#FFFFFF] truncate">
                          {student.name}
                        </span>
                        {student.status === 'affiliated' && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-700 dark:text-[#FBBF24] border border-amber-500/25 shrink-0">
                            انتساب
                          </span>
                        )}
                        {movedFromSaved && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#0F766E]/12 dark:bg-[#00D878]/15 text-[#0F766E] dark:text-[#00D878] shrink-0">
                            كان {prevSavedPos} ← {currentPos}
                          </span>
                        )}
                      </div>
                      {student.registrationNumber && (
                        <div className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mt-0.5 font-mono">
                          رقم القيد: {student.registrationNumber}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Left side: move-to-position input + quick step controls */}
                  <div
                    className="flex items-center gap-1.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="hidden sm:flex items-center gap-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={positionInputs[student.id] ?? ''}
                        onChange={(e) =>
                          setPositionInputs((prev) => ({
                            ...prev,
                            [student.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handlePositionInputSubmit(student.id);
                          }
                        }}
                        placeholder="موقع..."
                        aria-label={`نقل ${student.name} إلى رقم تسلسل`}
                        className="w-14 h-7 px-1.5 text-center text-[11px] font-bold font-mono rounded-lg bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] focus:outline-hidden focus:border-[#3156C9] dark:focus:border-[#00D878]"
                      />
                      <button
                        type="button"
                        disabled={!(positionInputs[student.id] || '').trim()}
                        onClick={() => handlePositionInputSubmit(student.id)}
                        className="h-7 px-2 rounded-lg bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#151515] dark:hover:bg-[#222222] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-[10px] font-bold cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                      >
                        نقل
                      </button>
                    </div>

                    <div className="flex items-center gap-0.5 bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-lg p-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveToPosition(student.id, 1)}
                        title="نقل إلى البداية"
                        className="p-1 rounded-md text-[#64748B] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] hover:text-[#3156C9] dark:hover:text-[#00D878] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition-colors"
                      >
                        <ArrowUpToLine className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveToPosition(student.id, currentPos - 1)}
                        title="نقل للأعلى"
                        className="p-1 rounded-md text-[#64748B] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] hover:text-[#3156C9] dark:hover:text-[#00D878] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === orderedDraftStudents.length - 1}
                        onClick={() => handleMoveToPosition(student.id, currentPos + 1)}
                        title="نقل للأسفل"
                        className="p-1 rounded-md text-[#64748B] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] hover:text-[#3156C9] dark:hover:text-[#00D878] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === orderedDraftStudents.length - 1}
                        onClick={() =>
                          handleMoveToPosition(student.id, orderedDraftStudents.length)
                        }
                        title="نقل إلى النهاية"
                        className="p-1 rounded-md text-[#64748B] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] hover:text-[#3156C9] dark:hover:text-[#00D878] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition-colors"
                      >
                        <ArrowDownToLine className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};
