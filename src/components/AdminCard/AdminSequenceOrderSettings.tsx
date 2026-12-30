import React, { useEffect, useMemo, useState } from 'react';
import {
  AcademicYear,
  AdminCardSequenceOrderConfig,
  SchoolClass,
  Section,
  Student,
} from '../../types';
import {
  AdminSequenceSectionSummary,
  buildAdminSequencePreviewSummaries,
  resolveAdminSequenceGroups,
} from '../../utils/adminSequenceUtils';
import { db } from '../../services/storage';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Info,
  Layers,
  ListOrdered,
  RotateCcw,
  Save,
  UserCheck,
  Users,
} from 'lucide-react';
import { AdminStudentOrderManager } from './AdminStudentOrderManager';

interface AdminSequenceOrderSettingsProps {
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
  onExitSettings: () => void;
}

type GroupKey = 'non_final' | 'final';

export const AdminSequenceOrderSettings: React.FC<AdminSequenceOrderSettingsProps> = ({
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
  onExitSettings,
}) => {
  const [orderTab, setOrderTab] = useState<'students' | 'sections'>('students');
  const [draftNonFinalIds, setDraftNonFinalIds] = useState<string[]>([]);
  const [draftFinalIds, setDraftFinalIds] = useState<string[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Drag & Drop state isolated per group
  const [dragState, setDragState] = useState<{
    group: GroupKey;
    draggedId: string;
    overId: string | null;
    position: 'before' | 'after' | null;
  } | null>(null);

  // Initialize / reconcile draft lists when academicYearId or savedOrder changes
  useEffect(() => {
    const resolved = resolveAdminSequenceGroups(
      classes,
      sections,
      academicYearId,
      savedOrder,
      defaultYearId
    );
    setDraftNonFinalIds(resolved.nonFinalSections.map((e) => e.section.id));
    setDraftFinalIds(resolved.finalSections.map((e) => e.section.id));
    setHasUnsavedChanges(false);
  }, [academicYearId, savedOrder, defaultYearId]);

  // Reconcile draft lists if classes or sections are added/removed/reclassified while open
  useEffect(() => {
    const resolved = resolveAdminSequenceGroups(
      classes,
      sections,
      academicYearId,
      {
        academicYearId,
        nonFinalSectionIds: draftNonFinalIds,
        finalSectionIds: draftFinalIds,
      },
      defaultYearId
    );
    const nextNonFinal = resolved.nonFinalSections.map((e) => e.section.id);
    const nextFinal = resolved.finalSections.map((e) => e.section.id);

    if (JSON.stringify(nextNonFinal) !== JSON.stringify(draftNonFinalIds)) {
      setDraftNonFinalIds(nextNonFinal);
    }
    if (JSON.stringify(nextFinal) !== JSON.stringify(draftFinalIds)) {
      setDraftFinalIds(nextFinal);
    }
  }, [classes, sections, academicYearId, defaultYearId]);

  // Live preview of counts and resulting student sequence ranges
  const preview = useMemo(() => {
    return buildAdminSequencePreviewSummaries(
      students,
      classes,
      sections,
      academicYearId,
      {
        academicYearId,
        nonFinalSectionIds: draftNonFinalIds,
        finalSectionIds: draftFinalIds,
      },
      defaultYearId
    );
  }, [students, classes, sections, academicYearId, draftNonFinalIds, draftFinalIds, defaultYearId]);

  const reorderIds = (
    list: string[],
    sourceId: string,
    targetId: string,
    pos: 'before' | 'after'
  ): string[] => {
    const fromIdx = list.indexOf(sourceId);
    const toIdx = list.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return list;

    const updated = list.slice();
    const [moved] = updated.splice(fromIdx, 1);
    const adjustedTargetIdx = updated.indexOf(targetId);
    const insertIdx = pos === 'after' ? adjustedTargetIdx + 1 : adjustedTargetIdx;
    updated.splice(insertIdx, 0, moved);
    return updated;
  };

  const handleMoveByStep = (group: GroupKey, index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (group === 'non_final') {
      if (targetIdx < 0 || targetIdx >= draftNonFinalIds.length) return;
      const next = draftNonFinalIds.slice();
      [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
      setDraftNonFinalIds(next);
    } else {
      if (targetIdx < 0 || targetIdx >= draftFinalIds.length) return;
      const next = draftFinalIds.slice();
      [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
      setDraftFinalIds(next);
    }
    setHasUnsavedChanges(true);
    setFeedback(null);
  };

  const handleDragStart = (
    e: React.DragEvent<HTMLDivElement>,
    group: GroupKey,
    sectionId: string
  ) => {
    setDragState({ group, draggedId: sectionId, overId: null, position: null });
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', sectionId);
  };

  const handleDragOver = (
    e: React.DragEvent<HTMLDivElement>,
    group: GroupKey,
    targetSectionId: string
  ) => {
    if (!dragState || dragState.group !== group) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    if (dragState.draggedId === targetSectionId) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const midpoint = rect.top + rect.height / 2;
    const pos: 'before' | 'after' = e.clientY < midpoint ? 'before' : 'after';

    if (dragState.overId !== targetSectionId || dragState.position !== pos) {
      setDragState({
        ...dragState,
        overId: targetSectionId,
        position: pos,
      });
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setDragState((prev) => (prev ? { ...prev, overId: null, position: null } : null));
    }
  };

  const handleDrop = (
    e: React.DragEvent<HTMLDivElement>,
    group: GroupKey,
    targetSectionId: string
  ) => {
    e.preventDefault();
    if (!dragState || dragState.group !== group || dragState.draggedId === targetSectionId) {
      setDragState(null);
      return;
    }

    const pos = dragState.position || 'before';
    if (group === 'non_final') {
      const next = reorderIds(draftNonFinalIds, dragState.draggedId, targetSectionId, pos);
      setDraftNonFinalIds(next);
    } else {
      const next = reorderIds(draftFinalIds, dragState.draggedId, targetSectionId, pos);
      setDraftFinalIds(next);
    }
    setHasUnsavedChanges(true);
    setFeedback(null);
    setDragState(null);
  };

  const handleDragEnd = () => {
    setDragState(null);
  };

  const handleResetToDefaultOrder = () => {
    const defaultResolved = resolveAdminSequenceGroups(
      classes,
      sections,
      academicYearId,
      null,
      defaultYearId
    );
    setDraftNonFinalIds(defaultResolved.nonFinalSections.map((e) => e.section.id));
    setDraftFinalIds(defaultResolved.finalSections.map((e) => e.section.id));
    setHasUnsavedChanges(true);
    setFeedback({
      type: 'info',
      text: 'تمت استعادة الترتيب الافتراضي مؤقتاً — اضغط «حفظ الترتيب» لاعتماده.',
    });
  };

  const handleSaveOrder = async () => {
    if (!academicYearId) {
      setFeedback({ type: 'error', text: 'يرجى اختيار العام الدراسي أولاً.' });
      return;
    }
    setIsSaving(true);
    setFeedback(null);
    try {
      const res = await db.saveAdminCardSequenceOrder({
        academicYearId,
        nonFinalSectionIds: draftNonFinalIds,
        finalSectionIds: draftFinalIds,
      });
      if (!res.success || !res.data) {
        setFeedback({
          type: 'error',
          text: res.error || 'تعذر حفظ ترتيب التسلسل الإداري.',
        });
      } else {
        onOrderSaved(res.data);
        setHasUnsavedChanges(false);
        setFeedback({
          type: 'success',
          text: 'تم حفظ ترتيب التسلسل الإداري بنجاح واعتماده في المعاينة والتصدير والطباعة.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'حدث خطأ أثناء حفظ ترتيب التسلسل.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const renderGroupColumn = (
    group: GroupKey,
    title: string,
    subtitle: string,
    summaries: AdminSequenceSectionSummary[],
    totalStudents: number,
    accent: 'blue' | 'emerald'
  ) => {
    const isBlue = accent === 'blue';
    const badgeClasses = isBlue
      ? 'bg-[#3156C9]/10 text-[#3156C9] dark:bg-[#00D878]/10 dark:text-[#00D878] border-[#3156C9]/25 dark:border-[#00D878]/30'
      : 'bg-[#0F766E]/10 text-[#0F766E] dark:bg-[#00D878]/10 dark:text-[#00D878] border-[#0F766E]/25 dark:border-[#00D878]/30';
    const indexClasses = isBlue
      ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
      : 'bg-[#0F766E] dark:bg-[#00D878] text-white dark:text-black';

    return (
      <section
        className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] shadow-xs flex flex-col overflow-hidden"
        aria-label={title}
      >
        {/* Group Header */}
        <div className="px-4 py-3.5 bg-[#F8FAFC] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${badgeClasses}`}
            >
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF] truncate">
                {title}
              </h3>
              <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
                {subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${badgeClasses}`}
            >
              يبدأ الترقيم من 1
            </span>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3]" />
              <span>
                {totalStudents > 0 ? `1 إلى ${totalStudents}` : '0 طالب'}
              </span>
            </span>
          </div>
        </div>

        {/* Section List */}
        <div className="p-3.5 flex flex-col gap-2 flex-1">
          {summaries.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-xl border border-dashed border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC]/60 dark:bg-[#080808]">
              <p className="text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
                لا توجد صفوف أو شُعب مصنفة ضمن هذه المجموعة في العام الدراسي المحدد.
              </p>
            </div>
          ) : (
            summaries.map((item, idx) => {
              const isDragged =
                dragState?.group === group && dragState.draggedId === item.sectionId;
              const isOverBefore =
                dragState?.group === group &&
                dragState.overId === item.sectionId &&
                dragState.position === 'before';
              const isOverAfter =
                dragState?.group === group &&
                dragState.overId === item.sectionId &&
                dragState.position === 'after';

              return (
                <div
                  key={item.sectionId}
                  draggable
                  onDragStart={(e) => handleDragStart(e, group, item.sectionId)}
                  onDragOver={(e) => handleDragOver(e, group, item.sectionId)}
                  onDragLeave={handleDragLeave}
                  onDrop={(e) => handleDrop(e, group, item.sectionId)}
                  onDragEnd={handleDragEnd}
                  className={`group relative rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5 transition-all select-none cursor-grab active:cursor-grabbing ${
                    isDragged
                      ? 'opacity-45 bg-[#EDF1F7] dark:bg-[#151515] border-[#3156C9]/40 dark:border-[#00D878]/40'
                      : 'bg-[#F8FAFC] hover:bg-white dark:bg-[#080808] dark:hover:bg-[#151515] border-[#DCE3ED] dark:border-[#242424] hover:border-[#3156C9]/45 dark:hover:border-[#00D878]/45'
                  } ${
                    isOverBefore
                      ? 'border-t-2 border-t-[#3156C9] dark:border-t-[#00D878]'
                      : ''
                  } ${
                    isOverAfter
                      ? 'border-b-2 border-b-[#3156C9] dark:border-b-[#00D878]'
                      : ''
                  }`}
                >
                  {/* Right side: Drag handle + order + class/section name */}
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="text-[#94A3B8] dark:text-[#A3A3A3] group-hover:text-[#3156C9] dark:group-hover:text-[#00D878] transition-colors shrink-0"
                      title="اسحب لإعادة الترتيب"
                    >
                      <GripVertical className="w-4 h-4" />
                    </span>

                    <span
                      className={`w-6 h-6 rounded-lg text-[11px] font-black font-mono flex items-center justify-center shrink-0 ${indexClasses}`}
                    >
                      {idx + 1}
                    </span>

                    <div className="min-w-0">
                      <div className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] truncate">
                        {item.className} – {item.sectionName}
                      </div>
                      <div className="text-[10px] font-bold text-[#64748B] dark:text-[#A3A3A3] mt-0.5 flex items-center gap-2">
                        <span>عدد الطلاب: {item.studentCount}</span>
                      </div>
                    </div>
                  </div>

                  {/* Left side: Live range badge + move up/down buttons */}
                  <div className="flex items-center gap-2 shrink-0">
                    {item.rangeStart !== null && item.rangeEnd !== null ? (
                      <span
                        className={`text-[11px] font-bold font-mono px-2.5 py-1 rounded-lg border ${badgeClasses}`}
                        title="نطاق التسلسل الناتج لهذه الشعبة"
                      >
                        من {item.rangeStart} إلى {item.rangeEnd}
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#0D0D0D] text-[#64748B] dark:text-[#A3A3A3] border border-[#DCE3ED] dark:border-[#242424]">
                        لا يوجد طلاب
                      </span>
                    )}

                    <div className="flex items-center gap-0.5 bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-lg p-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveByStep(group, idx, 'up');
                        }}
                        title="نقل للأعلى"
                        className="p-1 rounded-md text-[#64748B] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] hover:text-[#3156C9] dark:hover:text-[#00D878] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === summaries.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveByStep(group, idx, 'down');
                        }}
                        title="نقل للأسفل"
                        className="p-1 rounded-md text-[#64748B] dark:text-[#A3A3A3] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] hover:text-[#3156C9] dark:hover:text-[#00D878] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    );
  };

  return (
    <div className="flex flex-col gap-4 w-full" dir="rtl">
      {/* Top Action & Info Header */}
      <div className="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[14px] p-4 sm:p-5 shadow-xs flex flex-col gap-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#3156C9]/12 dark:bg-[#080808] border border-[#3156C9]/25 dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center shrink-0">
              <ListOrdered className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-[#1E293B] dark:text-[#FFFFFF] flex flex-wrap items-center gap-2">
                <span>إعداد ترتيب التسلسل لبطاقة درجات الإدارة</span>
                {academicYear?.name && (
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-lg bg-[#EDF1F7] dark:bg-[#080808] text-[#3156C9] dark:text-[#00D878] border border-[#DCE3ED] dark:border-[#242424]">
                    العام الدراسي: {academicYear.name}
                  </span>
                )}
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1 leading-relaxed">
                حدّد ترتيب الصفوف والشعب داخل كل مجموعة بالسحب والإفلات أو باستخدام الأسهم. يبدأ الترقيم من 1 لكل مجموعة بشكل مستقل، ويُعتمد هذا الترتيب في المعاينة والطباعة والتصدير المنفصل أو الجماعي دون تعديل أرقام القيود أو الدرجات.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {orderTab === 'sections' && (
              <>
                <button
                  type="button"
                  onClick={handleResetToDefaultOrder}
                  disabled={isSaving}
                  className="px-3.5 py-2 rounded-[10px] bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#475569] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                  title="إعادة ترتيب الصفوف والشعب إلى الترتيب الافتراضي"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>الترتيب الافتراضي</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveOrder}
                  disabled={isSaving || !academicYearId}
                  className={`px-4 py-2 rounded-[10px] text-white dark:text-black text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-50 ${
                    hasUnsavedChanges
                      ? 'bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] ring-2 ring-[#3156C9]/25 dark:ring-[#00D878]/30'
                      : 'bg-[#0F766E] hover:bg-[#0D655E] dark:bg-[#00D878] dark:hover:bg-[#00C06B]'
                  }`}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'جاري الحفظ...' : 'حفظ الترتيب'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onExitSettings}
              className="px-3.5 py-2 rounded-[10px] bg-white hover:bg-[#F8FAFC] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>العودة للمعاينة</span>
            </button>
          </div>
        </div>

        {/* Sub-tab Switcher: Student Drag & Drop vs Sections Ordering */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-[#DCE3ED] dark:border-[#242424]">
          <div className="flex items-center gap-1.5 flex-wrap bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-[10px] p-1">
            <button
              type="button"
              onClick={() => setOrderTab('students')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                orderTab === 'students'
                  ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                  : 'text-[#475569] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>ترتيب الطلاب داخل الشعبة (سحب وإفلات)</span>
            </button>
            <button
              type="button"
              onClick={() => setOrderTab('sections')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                orderTab === 'sections'
                  ? 'bg-[#0F766E] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                  : 'text-[#475569] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>ترتيب الصفوف والشعب</span>
            </button>
          </div>
        </div>

        {/* Unsaved / Feedback Alert (section tab) */}
        {orderTab === 'sections' && hasUnsavedChanges && feedback?.type !== 'success' && (
          <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-[#D69B42] text-xs font-bold flex items-center gap-2">
            <Info className="w-4 h-4 shrink-0" />
            <span>
              لديك تغييرات غير محفوظة على الترتيب — راجع نطاق الأرقام المعاين ثم اضغط «حفظ الترتيب» لتطبيقه على البطاقات والتصدير.
            </span>
          </div>
        )}

        {orderTab === 'sections' && feedback && (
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

      {orderTab === 'students' ? (
        <AdminStudentOrderManager
          academicYearId={academicYearId}
          academicYear={academicYear}
          defaultYearId={defaultYearId}
          classes={classes}
          sections={sections}
          students={students}
          savedOrder={savedOrder}
          initialClassId={initialClassId}
          initialSectionId={initialSectionId}
          onOrderSaved={onOrderSaved}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
          {renderGroupColumn(
            'non_final',
            'المجموعة الأولى: الصفوف غير المنتهية',
            'تسلسل موحد يبدأ من 1 ويستمر عبر جميع شعب الصفوف غير المنتهية حسب الترتيب المحدد',
            preview.nonFinalSummaries,
            preview.nonFinalTotalStudents,
            'blue'
          )}

          {renderGroupColumn(
            'final',
            'المجموعة الثانية: الصفوف المنتهية',
            'تسلسل مستقل تماماً يبدأ من 1 ويستمر عبر جميع شعب الصفوف المنتهية حسب الترتيب المحدد',
            preview.finalSummaries,
            preview.finalTotalStudents,
            'emerald'
          )}
        </div>
      )}
    </div>
  );
};
