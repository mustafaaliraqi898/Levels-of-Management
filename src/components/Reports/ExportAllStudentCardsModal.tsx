import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ClipboardCheck,
  FileDown,
  Info,
  Layers,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import { PaperSize, Section, Student } from '../../types';
import { PAPER_SIZE_SPECS } from '../../services/printService';
import { StudentStatusBadge } from '../Common/StudentStatusBadge';
import { AnimatePresence } from 'motion/react';
import { MotionButton, MotionModal } from '../../motion/primitives';
import { formatDisplayNumber, getActiveNumeralStyle } from '../../utils/numberFormat';

export type BatchExportScope = 'current_section' | 'all_class_sections';
export type BatchGradePeriodScope = 'all' | 'yearly' | 'midyear';

interface ExportAllStudentCardsModalProps {
  isOpen: boolean;
  onClose: () => void;
  academicYearName?: string;
  classNameStr?: string;
  sectionNameStr?: string;
  currentSectionId: string;
  sectionStudents: Student[];
  allClassStudents: Student[];
  sectionsById: Record<string, Section>;
  hasFetchedSnapshot: (student: Student) => boolean;
  paperSize: PaperSize;
  onPaperSizeChange: (size: PaperSize) => void;
  orientation: 'portrait' | 'landscape';
  onOrientationChange: (orientation: 'portrait' | 'landscape') => void;
  onGenerateExport: (options: {
    students: Student[];
    refreshGradesBeforeExport: boolean;
    gradePeriodScope: BatchGradePeriodScope;
  }) => void;
  adminStudentSequences?: Record<string, number>;
}

export const ExportAllStudentCardsModal: React.FC<ExportAllStudentCardsModalProps> = ({
  isOpen,
  onClose,
  academicYearName,
  classNameStr,
  sectionNameStr,
  currentSectionId,
  sectionStudents,
  allClassStudents,
  sectionsById,
  hasFetchedSnapshot,
  paperSize,
  onPaperSizeChange,
  orientation,
  onOrientationChange,
  onGenerateExport,
  adminStudentSequences,
}) => {
  const [scope, setScope] = useState<BatchExportScope>('current_section');
  const [gradePeriodScope, setGradePeriodScope] = useState<BatchGradePeriodScope>('all');
  // Must remain disabled (false) by default so grades are never auto-refreshed without user opt-in
  const [refreshGradesBeforeExport, setRefreshGradesBeforeExport] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const candidateStudents = useMemo(() => {
    if (scope === 'all_class_sections') {
      return allClassStudents;
    }
    return sectionStudents;
  }, [scope, allClassStudents, sectionStudents]);

  // Reset selected students whenever modal opens or scope changes
  useEffect(() => {
    if (!isOpen) return;
    setSelectedIds(candidateStudents.map((s) => s.id));
  }, [isOpen, candidateStudents]);

  // Reset opt-in refresh toggle to disabled each time modal freshly opens
  useEffect(() => {
    if (isOpen) {
      setRefreshGradesBeforeExport(false);
    }
  }, [isOpen]);

  // Handle ESC key
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const selectedStudents = candidateStudents.filter((s) => selectedIds.includes(s.id));
  const preFetchedCount = selectedStudents.filter((s) => hasFetchedSnapshot(s)).length;
  const unfetchedCount = selectedStudents.length - preFetchedCount;
  const allSelected =
    candidateStudents.length > 0 && selectedIds.length === candidateStudents.length;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(candidateStudents.map((s) => s.id));
    }
  };

  const toggleStudent = (studentId: string) => {
    setSelectedIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
    );
  };

  const handleConfirmGenerate = () => {
    if (selectedStudents.length === 0) return;
    onGenerateExport({
      students: selectedStudents,
      refreshGradesBeforeExport,
      gradePeriodScope,
    });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <MotionModal
          backdropClassName="fixed inset-0 z-[9998] flex items-center justify-center bg-[#0F172A]/70 dark:bg-black/80 backdrop-blur-xs p-3 sm:p-5"
          panelClassName="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden"
          onBackdropClick={onClose}
        >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#DCE3ED] dark:border-[#242424] flex items-center justify-between gap-3 bg-[#F8FAFC] dark:bg-[#151515]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#3156C9]/12 dark:bg-[#080808] border border-[#3156C9]/25 dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">
                تصدير بطاقات جميع الطلاب
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
                الصف: {classNameStr || '—'} • الشعبة: {sectionNameStr || '—'} • العام الدراسي:{' '}
                {academicYearName || '—'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] border border-transparent dark:border-[#242424] text-[#64748B] dark:text-[#A3A3A3] cursor-pointer transition-colors"
            title="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 flex flex-col gap-4">
          {/* Scope + Period + Paper settings */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Student Scope */}
            <div className="bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl p-3">
              <label className="block text-[11px] font-black text-[#475569] dark:text-[#A3A3A3] mb-2">
                نطاق الطلاب المشمولين بالتصدير
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setScope('current_section')}
                  className={`flex-1 py-2 px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    scope === 'current_section'
                      ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                      : 'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border border-[#DCE3ED] dark:border-[#242424]'
                  }`}
                >
                  الشعبة الحالية ({sectionStudents.length})
                </button>
                <button
                  type="button"
                  onClick={() => setScope('all_class_sections')}
                  className={`flex-1 py-2 px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    scope === 'all_class_sections'
                      ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                      : 'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border border-[#DCE3ED] dark:border-[#242424]'
                  }`}
                >
                  جميع شعب الصف ({allClassStudents.length})
                </button>
              </div>
            </div>

            {/* Period / Grades Scope */}
            <div className="bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl p-3">
              <label className="block text-[11px] font-black text-[#475569] dark:text-[#A3A3A3] mb-2">
                الفترة والدرجات المطلوبة في البطاقة
              </label>
              <select
                value={gradePeriodScope}
                onChange={(e) => setGradePeriodScope(e.target.value as BatchGradePeriodScope)}
                className="w-full h-9 px-3 text-xs bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-lg text-[#1E293B] dark:text-[#FFFFFF] font-bold focus:outline-hidden focus:border-[#2785F5] dark:focus:border-[#00D878] cursor-pointer"
              >
                <option value="all">جميع الفترات والدرجات الكاملة (الافتراضي)</option>
                <option value="yearly">حتى معدل السعي السنوي (ف1 + نصف السنة + ف2 + السعي)</option>
                <option value="midyear">حتى نصف السنة فقط (معدل ف1 + درجة نصف السنة)</option>
              </select>
            </div>
          </div>

          {/* Paper Size & Orientation */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl p-3 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3]">حجم الورق:</span>
              <div className="flex items-center gap-1.5">
                {(['A5', 'A4'] as PaperSize[]).map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => onPaperSizeChange(size)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      paperSize === size
                        ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                        : 'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border border-[#DCE3ED] dark:border-[#242424]'
                    }`}
                    title={PAPER_SIZE_SPECS[size].label}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl p-3 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3]">اتجاه الورقة:</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onOrientationChange('portrait')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    orientation === 'portrait'
                      ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                      : 'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border border-[#DCE3ED] dark:border-[#242424]'
                  }`}
                >
                  عمودي
                </button>
                <button
                  type="button"
                  onClick={() => onOrientationChange('landscape')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    orientation === 'landscape'
                      ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                      : 'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border border-[#DCE3ED] dark:border-[#242424]'
                  }`}
                >
                  أفقي
                </button>
              </div>
            </div>
          </div>

          {/* Core Optional Setting: Refresh Grades Before Export */}
          <div
            className={`rounded-xl border-2 p-4 transition-colors ${
              refreshGradesBeforeExport
                ? 'bg-[#0F766E]/8 dark:bg-[#00D878]/10 border-[#0F766E]/45 dark:border-[#00D878]/40'
                : 'bg-[#F8FAFC] dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424]'
            }`}
          >
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={refreshGradesBeforeExport}
                onChange={(e) => setRefreshGradesBeforeExport(e.target.checked)}
                className="mt-1 w-4 h-4 rounded accent-[#0F766E] dark:accent-[#00D878] cursor-pointer shrink-0"
              />
              <div className="flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-1.5">
                    <RefreshCw
                      className={`w-4 h-4 ${
                        refreshGradesBeforeExport
                          ? 'text-[#0F766E] dark:text-[#00D878]'
                          : 'text-[#64748B] dark:text-[#A3A3A3]'
                      }`}
                    />
                    <span>تحديث الدرجات قبل التصدير</span>
                  </span>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                      refreshGradesBeforeExport
                        ? 'bg-[#0F766E]/12 dark:bg-[#00D878]/10 border-[#0F766E]/35 dark:border-[#00D878]/35 text-[#0F766E] dark:text-[#00D878]'
                        : 'bg-white dark:bg-[#0D0D0D] border-[#DCE3ED] dark:border-[#242424] text-[#64748B] dark:text-[#A3A3A3]'
                    }`}
                  >
                    {refreshGradesBeforeExport ? 'مفعّل' : 'معطّل (الافتراضي)'}
                  </span>
                </div>

                <p className="text-xs text-[#475569] dark:text-[#A3A3A3] mt-1.5 leading-relaxed">
                  {refreshGradesBeforeExport
                    ? 'سيقوم البرنامج بجلب وعرض أحدث بيانات الدرجات من النظام لجميع الطلاب المحددين وفق الفترة والدرجات المطلوبة قبل إنشاء البطاقات (للقراءة والعرض فقط دون أي تعديل على البيانات المحفوظة).'
                    : 'سيعتمد البرنامج على بيانات الدرجات الحالية التي تم جلبها أو تحديدها مسبقاً لكل طالب دون إجراء تحديث إضافي (ستبقى خلايا الدرجات فارغة للطلاب الذين لم تُجلب درجاتهم).'}
                </p>

                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] font-bold">
                  <span className="px-2 py-1 rounded-md bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF]">
                    الطلاب المحددون: {selectedStudents.length}
                  </span>
                  <span className="px-2 py-1 rounded-md bg-[#10B981]/10 dark:bg-[#00D878]/10 border border-[#10B981]/30 dark:border-[#00D878]/30 text-[#047857] dark:text-[#00D878]">
                    مجلوبة مسبقاً: {preFetchedCount}
                  </span>
                  {!refreshGradesBeforeExport && unfetchedCount > 0 && (
                    <span className="px-2 py-1 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-[#D69B42] flex items-center gap-1">
                      <Info className="w-3.5 h-3.5 shrink-0" />
                      <span>بدون درجات مجلوبة (ستُطبع فارغة): {unfetchedCount}</span>
                    </span>
                  )}
                </div>
              </div>
            </label>
          </div>

          {/* Student List Selection */}
          <div className="border border-[#DCE3ED] dark:border-[#242424] rounded-xl overflow-hidden flex flex-col">
            <div className="px-3.5 py-2.5 bg-[#F8FAFC] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
                <span className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF]">
                  قائمة الطلاب المحددين ({selectedStudents.length} / {candidateStudents.length})
                </span>
              </div>

              <button
                type="button"
                onClick={toggleSelectAll}
                disabled={candidateStudents.length === 0}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-[11px] font-bold text-[#3156C9] dark:text-[#00D878] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] cursor-pointer disabled:opacity-45"
              >
                {allSelected ? 'إلغاء تحديد الكل' : 'تحديد الكل'}
              </button>
            </div>

            {candidateStudents.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
                لا يوجد طلاب مسجلون في النطاق المحدد حالياً.
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto divide-y divide-[#DCE3ED]/70 dark:divide-[#242424]">
                {candidateStudents.map((stu, idx) => {
                  const checked = selectedIds.includes(stu.id);
                  const fetched = hasFetchedSnapshot(stu);
                  const stuSecName = sectionsById[stu.sectionId]?.name;
                  const stuSequence = adminStudentSequences
                    ? (((adminStudentSequences as any).__studentRefs as WeakMap<Student, number> | undefined)?.get(stu) ??
                      adminStudentSequences[stu.id])
                    : undefined;
                  return (
                    <label
                      key={`${stu.classId || ''}-${stu.sectionId || ''}-${stu.id}-${idx}`}
                      className={`px-3.5 py-2 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#3156C9]/4 dark:bg-[#00D878]/8'
                          : 'hover:bg-[#F8FAFC] dark:hover:bg-[#151515]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                            checked
                              ? 'bg-[#3156C9] dark:bg-[#00D878] border-[#3156C9] dark:border-[#00D878] text-white dark:text-black'
                              : 'bg-white dark:bg-[#080808] border-[#CBD5E1] dark:border-[#242424]'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStudent(stu.id)}
                          className="sr-only"
                        />
                        <span className="text-[11px] font-mono font-bold text-[#64748B] dark:text-[#A3A3A3] shrink-0">
                          #{adminStudentSequences
                            ? stuSequence !== undefined
                              ? formatDisplayNumber(stuSequence, getActiveNumeralStyle())
                              : '—'
                            : formatDisplayNumber(stu.seatNumber, getActiveNumeralStyle())}
                        </span>
                        <span className="text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] truncate">
                          {stu.name}
                        </span>
                        <StudentStatusBadge status={stu.status} />
                        {scope === 'all_class_sections' && stuSecName && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EDF1F7] dark:bg-[#080808] border border-transparent dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3] shrink-0">
                            شعبة {stuSecName}
                            {stu.sectionId === currentSectionId ? ' (الحالية)' : ''}
                          </span>
                        )}
                      </div>

                      <div className="shrink-0">
                        {refreshGradesBeforeExport ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#0F766E]/10 dark:bg-[#00D878]/10 text-[#0F766E] dark:text-[#00D878] border border-[#0F766E]/30 dark:border-[#00D878]/30 inline-flex items-center gap-1">
                            <RefreshCw className="w-3 h-3" />
                            <span>سيتم التحديث</span>
                          </span>
                        ) : fetched ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#10B981]/10 dark:bg-[#00D878]/10 text-[#047857] dark:text-[#00D878] border border-[#10B981]/30 dark:border-[#00D878]/30 inline-flex items-center gap-1">
                            <ClipboardCheck className="w-3 h-3" />
                            <span>مجلوبة مسبقاً</span>
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-[#080808] text-[#64748B] dark:text-[#A3A3A3] border border-[#DCE3ED] dark:border-[#242424]">
                            فارغة (لم تُجلب)
                          </span>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#151515] flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]">
            تصدير كل بطاقة طالب في صفحة مستقلة ({PAPER_SIZE_SPECS[paperSize].shortLabel} —{' '}
            {orientation === 'landscape' ? 'أفقي' : 'عمودي'})
          </span>

          <div className="flex items-center gap-2">
            <MotionButton
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] border border-transparent dark:border-[#242424] text-[#475569] dark:text-[#FFFFFF] text-xs font-bold cursor-pointer transition-colors"
            >
              إلغاء
            </MotionButton>
            <MotionButton
              type="button"
              disabled={selectedStudents.length === 0}
              onClick={handleConfirmGenerate}
              className="px-4 py-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] disabled:opacity-45 text-white dark:text-black text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs transition-colors"
            >
              <FileDown className="w-4 h-4" />
              <span>إنشاء ومعاينة وتصدير البطاقات ({selectedStudents.length})</span>
            </MotionButton>
          </div>
        </div>
        </MotionModal>
      )}
    </AnimatePresence>
  );
};
