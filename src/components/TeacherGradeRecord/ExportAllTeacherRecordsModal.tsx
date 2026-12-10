import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ClipboardCheck,
  FileDown,
  Layers,
  X,
} from 'lucide-react';
import { PaperSize, Section, Subject } from '../../types';
import { PAPER_SIZE_SPECS } from '../../services/printService';
import { AnimatePresence } from 'motion/react';
import { MotionButton, MotionModal } from '../../motion/primitives';
import { formatDisplayNumber, formatNumeralString, getActiveNumeralStyle } from '../../utils/numberFormat';

export type TeacherRecordBatchScope =
  | 'current_section_subject'
  | 'all_subject_sections'
  | 'all_section_subjects'
  | 'all_class_sections_subjects';

export interface TeacherRecordBatchCandidate {
  id: string;
  sectionId: string;
  sectionName: string;
  subject: Subject;
  studentCount: number;
  enteredCount: number;
}

interface ExportAllTeacherRecordsModalProps {
  isOpen: boolean;
  onClose: () => void;
  academicYearName?: string;
  classNameStr?: string;
  currentSectionId: string;
  currentSubjectId: string;
  sections: Section[];
  subjects: Subject[];
  candidates: TeacherRecordBatchCandidate[];
  paperSize: PaperSize;
  onPaperSizeChange: (size: PaperSize) => void;
  orientation: 'portrait' | 'landscape';
  onOrientationChange: (orientation: 'portrait' | 'landscape') => void;
  initialIncludeGrades: boolean;
  onGenerateExport: (options: {
    selectedItems: TeacherRecordBatchCandidate[];
    includeGrades: boolean;
  }) => void;
}

export const ExportAllTeacherRecordsModal: React.FC<ExportAllTeacherRecordsModalProps> = ({
  isOpen,
  onClose,
  academicYearName,
  classNameStr,
  currentSectionId,
  currentSubjectId,
  candidates,
  paperSize,
  onPaperSizeChange,
  orientation,
  onOrientationChange,
  initialIncludeGrades,
  onGenerateExport,
}) => {
  const [scope, setScope] = useState<TeacherRecordBatchScope>('all_section_subjects');
  const [includeGrades, setIncludeGrades] = useState<boolean>(initialIncludeGrades);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const numeralStyle = getActiveNumeralStyle();

  const scopedCandidates = useMemo(() => {
    switch (scope) {
      case 'current_section_subject':
        return candidates.filter(
          (c) => c.sectionId === currentSectionId && c.subject.id === currentSubjectId
        );
      case 'all_subject_sections':
        return candidates.filter((c) => c.subject.id === currentSubjectId);
      case 'all_section_subjects':
        return candidates.filter((c) => c.sectionId === currentSectionId);
      case 'all_class_sections_subjects':
      default:
        return candidates;
    }
  }, [candidates, scope, currentSectionId, currentSubjectId]);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedIds(scopedCandidates.map((c) => c.id));
  }, [isOpen, scopedCandidates]);

  useEffect(() => {
    if (isOpen) {
      setIncludeGrades(initialIncludeGrades);
    }
  }, [isOpen, initialIncludeGrades]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const selectedItems = useMemo(
    () => scopedCandidates.filter((c) => selectedIds.includes(c.id)),
    [scopedCandidates, selectedIds]
  );

  const allSelected =
    scopedCandidates.length > 0 && selectedIds.length === scopedCandidates.length;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(scopedCandidates.map((c) => c.id));
    }
  };

  const toggleCandidate = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirm = () => {
    if (selectedItems.length === 0) return;
    onGenerateExport({
      selectedItems,
      includeGrades,
    });
  };

  const currentSectionObj = candidates.find((c) => c.sectionId === currentSectionId);
  const currentSubjectObj = candidates.find((c) => c.subject.id === currentSubjectId);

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
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">
                  تصدير وطباعة سجلات المدرسين المتعددة
                </h2>
                <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
                  الصف: {classNameStr || '—'} • الشعبة: {currentSectionObj?.sectionName || '—'} •
                  المادة الحالية: {currentSubjectObj?.subject.name || '—'} • العام:{' '}
                  {formatNumeralString(academicYearName || '—', numeralStyle)}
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
            {/* Scope Selection */}
            <div className="bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl p-3">
              <label className="block text-[11px] font-black text-[#475569] dark:text-[#A3A3A3] mb-2">
                نطاق السجلات المطلوب تصديرها
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  {
                    id: 'all_section_subjects' as TeacherRecordBatchScope,
                    label: 'جميع مواد الشعبة الحالية',
                  },
                  {
                    id: 'all_subject_sections' as TeacherRecordBatchScope,
                    label: 'جميع شُعب المادة الحالية',
                  },
                  {
                    id: 'all_class_sections_subjects' as TeacherRecordBatchScope,
                    label: 'جميع الشُعب والمواد للصف',
                  },
                  {
                    id: 'current_section_subject' as TeacherRecordBatchScope,
                    label: 'الشعبة والمادة الحالية فقط',
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setScope(opt.id)}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer text-right ${
                      scope === opt.id
                        ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black shadow-xs'
                        : 'bg-white dark:bg-[#0D0D0D] text-[#475569] dark:text-[#A3A3A3] border border-[#DCE3ED] dark:border-[#242424] hover:border-[#2785F5] dark:hover:border-[#00D878]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Paper Size & Orientation */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl p-3 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3]">
                  حجم الورق:
                </span>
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
                <span className="text-xs font-bold text-[#475569] dark:text-[#A3A3A3]">
                  اتجاه الورقة:
                </span>
                <div className="flex items-center gap-1.5">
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
                </div>
              </div>
            </div>

            {/* Grades Load Toggle */}
            <div
              className={`rounded-xl border-2 p-3.5 transition-colors ${
                includeGrades
                  ? 'bg-[#0F766E]/8 dark:bg-[#00D878]/10 border-[#0F766E]/45 dark:border-[#00D878]/40'
                  : 'bg-[#F8FAFC] dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424]'
              }`}
            >
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeGrades}
                  onChange={(e) => setIncludeGrades(e.target.checked)}
                  className="mt-1 w-4 h-4 rounded accent-[#0F766E] dark:accent-[#00D878] cursor-pointer shrink-0"
                />
                <div className="flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">
                      تضمين الدرجات المرصودة في السجلات المصدّرة
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                        includeGrades
                          ? 'bg-[#0F766E]/12 dark:bg-[#00D878]/10 border-[#0F766E]/35 dark:border-[#00D878]/35 text-[#0F766E] dark:text-[#00D878]'
                          : 'bg-white dark:bg-[#0D0D0D] border-[#DCE3ED] dark:border-[#242424] text-[#64748B] dark:text-[#A3A3A3]'
                      }`}
                    >
                      {includeGrades ? 'طباعة بالدرجات' : 'نموذج ورقي فارغ'}
                    </span>
                  </div>
                  <p className="text-xs text-[#475569] dark:text-[#A3A3A3] mt-1 leading-relaxed">
                    {includeGrades
                      ? 'سيتم عرض الدرجات المرصودة حالياً داخل الأعمدة الظاهرة دون المساس بالبيانات المحفوظة.'
                      : 'سيتم تفريغ خانات الدرجات مؤقتاً للطباعة كسجل يدوي للمدرس مع الإبقاء على أسماء الطلبة والأعمدة المختارة.'}
                  </p>
                </div>
              </label>
            </div>

            {/* Candidates Checklist */}
            <div className="border border-[#DCE3ED] dark:border-[#242424] rounded-xl overflow-hidden flex flex-col">
              <div className="px-3.5 py-2.5 bg-[#F8FAFC] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
                  <span className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF]">
                    السجلات المحددة ({formatDisplayNumber(selectedItems.length, numeralStyle)} /{' '}
                    {formatDisplayNumber(scopedCandidates.length, numeralStyle)})
                  </span>
                </div>

                <button
                  type="button"
                  onClick={toggleSelectAll}
                  disabled={scopedCandidates.length === 0}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-[11px] font-bold text-[#3156C9] dark:text-[#00D878] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] cursor-pointer disabled:opacity-45"
                >
                  {allSelected ? 'إلغاء تحديد الكل' : 'تحديد الكل'}
                </button>
              </div>

              {scopedCandidates.length === 0 ? (
                <div className="p-8 text-center text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
                  لا توجد مواد أو شُعب مطابقة للنطاق المحدد.
                </div>
              ) : (
                <div className="max-h-60 overflow-y-auto divide-y divide-[#DCE3ED]/70 dark:divide-[#242424]">
                  {scopedCandidates.map((item) => {
                    const checked = selectedIds.includes(item.id);
                    return (
                      <label
                        key={item.id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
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
                            onChange={() => toggleCandidate(item.id)}
                            className="sr-only"
                          />
                          <span className="text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] truncate">
                            {item.subject.name}
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EDF1F7] dark:bg-[#080808] border border-transparent dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3] shrink-0">
                            الشعبة {item.sectionName || '—'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] tabular-nums">
                            {formatDisplayNumber(item.studentCount, numeralStyle)} طالب
                          </span>
                          {item.enteredCount > 0 ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#10B981]/10 dark:bg-[#00D878]/10 text-[#047857] dark:text-[#00D878] border border-[#10B981]/30 dark:border-[#00D878]/30 inline-flex items-center gap-1 tabular-nums">
                              <ClipboardCheck className="w-3 h-3" />
                              <span>
                                مرصود: {formatDisplayNumber(item.enteredCount, numeralStyle)}
                              </span>
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-[#080808] text-[#64748B] dark:text-[#A3A3A3] border border-[#DCE3ED] dark:border-[#242424]">
                              بدون رصد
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
              التنسيق: قالب سجل درجات المدرسين المخصص ({PAPER_SIZE_SPECS[paperSize].shortLabel} —{' '}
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
                disabled={selectedItems.length === 0}
                onClick={handleConfirm}
                className="px-4 py-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] disabled:opacity-45 text-white dark:text-black text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs transition-colors"
              >
                <FileDown className="w-4 h-4" />
                <span>
                  معاينة وتصدير السجلات ({formatDisplayNumber(selectedItems.length, numeralStyle)})
                </span>
              </MotionButton>
            </div>
          </div>
        </MotionModal>
      )}
    </AnimatePresence>
  );
};
