import React, { useEffect, useRef, useState } from 'react';
import { SchoolClass, SchoolClassType, Section } from '../../types';
import {
  autoDetectStage,
  CLASS_TYPE_OPTIONS,
  createClassWithSections,
  PRESET_SECTIONS,
  STAGE_OPTIONS,
} from '../../utils/classCreation';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  Layers,
  Plus,
  Square,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { MotionButton, MotionModal } from '../../motion/primitives';

interface AddClassModalProps {
  isOpen: boolean;
  onClose: () => void;
  academicYearId: string;
  academicYearName?: string;
  existingClassesCountForYear: number;
  onCreated?: (result: {
    schoolClass: SchoolClass;
    sections: Section[];
    message: string;
  }) => void;
}

export const AddClassModal: React.FC<AddClassModalProps> = ({
  isOpen,
  onClose,
  academicYearId,
  academicYearName,
  existingClassesCountForYear,
  onCreated,
}) => {
  const newClassNameInputRef = useRef<HTMLInputElement>(null);
  const [newClassName, setNewClassName] = useState('');
  const [newClassStage, setNewClassStage] = useState('إعدادي');
  const [newClassType, setNewClassType] = useState<SchoolClassType | ''>('');
  const [manualStageSelected, setManualStageSelected] = useState(false);
  const [selectedPresetSections, setSelectedPresetSections] = useState<Record<string, boolean>>({});
  const [manualSectionsInput, setManualSectionsInput] = useState('');
  const [addClassError, setAddClassError] = useState<string | null>(null);

  const resetForm = () => {
    setNewClassName('');
    setNewClassStage('إعدادي');
    setNewClassType('');
    setManualStageSelected(false);
    setSelectedPresetSections({});
    setManualSectionsInput('');
    setAddClassError(null);
  };

  useEffect(() => {
    if (isOpen) {
      resetForm();
      const timer = setTimeout(() => {
        newClassNameInputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const handleNewClassNameChange = (val: string) => {
    setNewClassName(val);
    if (addClassError) setAddClassError(null);

    if (!manualStageSelected) {
      const detected = autoDetectStage(val);
      if (detected) {
        setNewClassStage(detected);
      }
    }
  };

  const handleNewClassStageChange = (val: string) => {
    setNewClassStage(val);
    setManualStageSelected(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAddClassError(null);

    const result = createClassWithSections({
      name: newClassName,
      stage: newClassStage,
      classType: newClassType,
      presetSections: selectedPresetSections,
      manualSectionsInput,
      academicYearId,
      existingClassesCountForYear,
    });

    if (result.success === false) {
      setAddClassError(result.error);
      return;
    }

    resetForm();
    onClose();
    onCreated?.({
      schoolClass: result.schoolClass,
      sections: result.sections,
      message: result.message,
    });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <MotionModal
          key="shared-add-class-modal"
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm"
          panelClassName="bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-[22px] w-full max-w-2xl p-5 sm:p-6 shadow-2xl flex flex-col gap-5 text-[#1E293B] dark:text-[#FFFFFF] max-h-[92dvh] overflow-y-auto"
          onBackdropClick={onClose}
        >
          <div className="flex items-center justify-between pb-4 border-b border-[#DCE3ED] dark:border-[#242424]">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#E8EFFF] dark:bg-[#00D878]/12 border border-[#D3DFFF] dark:border-[#00D878]/30 text-[#3156C9] dark:text-[#00D878] flex items-center justify-center">
                <Layers className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-black text-[#1E293B] dark:text-[#FFFFFF]">
                  إضافة صف دراسي جديد
                </h3>
                {academicYearName && (
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
                    سيتم ربط الصف بالعام الدراسي المحدد:{' '}
                    <strong className="text-[#3156C9] dark:text-[#00D878]">
                      {academicYearName}
                    </strong>
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="p-2 rounded-xl text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {addClassError && (
            <div className="p-3 rounded-xl bg-[#E35D6A]/10 dark:bg-[#E35D6A]/12 border border-[#E35D6A]/30 text-[#C83D4B] dark:text-[#E35D6A] text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{addClassError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-5" dir="rtl">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-2">
                  اسم الصف الدراسي <span className="text-[#C83D4B] dark:text-[#E35D6A]">*</span>
                </label>
                <input
                  ref={newClassNameInputRef}
                  type="text"
                  value={newClassName}
                  onChange={(e) => handleNewClassNameChange(e.target.value)}
                  placeholder="مثال: الرابع العلمي"
                  className="w-full h-12 px-3 text-sm bg-[#F6F8FC] dark:bg-[#080808] border border-[#D5E0F0] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] placeholder:text-[#8493A8] dark:placeholder:text-[#666666] focus:border-[#3976DB] dark:focus:border-[#00D878] focus:ring-2 focus:ring-[#3976DB]/15 dark:focus:ring-[#00D878]/20 focus:outline-none transition"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-2">
                  المرحلة الدراسية <span className="text-[#C83D4B] dark:text-[#E35D6A]">*</span>
                </label>
                <select
                  value={newClassStage}
                  onChange={(e) => handleNewClassStageChange(e.target.value)}
                  className="w-full h-12 px-3 text-sm bg-[#F6F8FC] dark:bg-[#080808] border border-[#D5E0F0] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] focus:border-[#3976DB] dark:focus:border-[#00D878] focus:ring-2 focus:ring-[#3976DB]/15 dark:focus:ring-[#00D878]/20 focus:outline-none cursor-pointer font-bold transition"
                >
                  {STAGE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-2">
                نوع الصف الدراسي <span className="text-[#C83D4B] dark:text-[#E35D6A]">*</span>
              </label>
              <div
                className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                role="radiogroup"
                aria-label="نوع الصف الدراسي"
              >
                {CLASS_TYPE_OPTIONS.map((option) => {
                  const isSelected = newClassType === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => {
                        setNewClassType(option.value);
                        if (addClassError) setAddClassError(null);
                      }}
                      className={`p-3.5 rounded-xl border text-right flex items-center justify-between gap-3 transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#E8EFFF] dark:bg-[#00D878]/12 border-[#3156C9] dark:border-[#00D878] text-[#1E3A8A] dark:text-[#FFFFFF] shadow-xs'
                          : 'bg-[#F6F8FC] dark:bg-[#080808] border-[#D5E0F0] dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3] hover:border-[#9CB5E8] dark:hover:border-[#383838]'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-black">{option.label}</div>
                        <div className="text-[11px] opacity-75 mt-0.5">{option.description}</div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'border-[#3156C9] dark:border-[#00D878] bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                            : 'border-[#94A3B8] dark:border-[#444444] bg-white dark:bg-[#0D0D0D]'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
              {!newClassType && (
                <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-1.5">
                  حقل إلزامي: يرجى اختيار نوع الصف (صف غير منتهي أو صف منتهي) قبل الحفظ.
                </p>
              )}
            </div>

            <section className="rounded-2xl border border-[#E0E8F5] dark:border-[#242424] bg-[#F8FAFE] dark:bg-[#080808] p-4">
              <div className="flex items-center gap-2 mb-3">
                <Users className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
                <h4 className="text-sm font-black text-[#334B6D] dark:text-[#FFFFFF]">
                  الشُعب الدراسية
                </h4>
                <span className="text-[10px] font-semibold text-[#8493A8] dark:text-[#A3A3A3]">(اختياري)</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {PRESET_SECTIONS.map((sec) => {
                  const isChecked = Boolean(selectedPresetSections[sec]);
                  return (
                    <button
                      key={sec}
                      type="button"
                      aria-pressed={isChecked}
                      onClick={() => {
                        setSelectedPresetSections((prev) => ({
                          ...prev,
                          [sec]: !prev[sec],
                        }));
                      }}
                      className={`min-h-11 px-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:cursor-not-allowed ${
                        isChecked
                          ? 'bg-[#E8EFFF] dark:bg-[#00D878]/12 border-[#8EAAEF] dark:border-[#00D878] text-[#244DB5] dark:text-[#00D878] shadow-sm'
                          : 'bg-white dark:bg-[#0D0D0D] border-[#DCE5F1] dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3] hover:border-[#9CB5E8] dark:hover:border-[#383838]'
                      }`}
                    >
                      <span>شعبة {sec}</span>
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 shrink-0 text-[#94A3B8] dark:text-[#666666]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="rounded-2xl border border-[#E0E8F5] dark:border-[#242424] bg-white dark:bg-[#080808] p-4 app-card-surface">
              <label className="block text-xs font-bold text-[#475569] dark:text-[#A3A3A3] mb-2">
                إضافة شُعب أخرى <span className="font-medium text-[#8493A8] dark:text-[#A3A3A3]">(اختياري)</span>
              </label>
              <input
                type="text"
                value={manualSectionsInput}
                onChange={(e) => setManualSectionsInput(e.target.value)}
                placeholder="أدخل أسماء الشُعب (مثال: 1، 2 أو متميزين، مسائي)"
                className="w-full h-12 px-3 text-sm bg-[#F6F8FC] dark:bg-[#0D0D0D] border border-[#D5E0F0] dark:border-[#242424] rounded-xl text-[#1E293B] dark:text-[#FFFFFF] placeholder:text-[#8493A8] dark:placeholder:text-[#666666] focus:border-[#3976DB] dark:focus:border-[#00D878] focus:ring-2 focus:ring-[#3976DB]/15 dark:focus:ring-[#00D878]/20 focus:outline-none transition"
              />
            </section>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-start gap-2.5 pt-4 border-t border-[#DCE3ED] dark:border-[#242424]">
              <MotionButton
                type="submit"
                className="px-5 h-11 text-xs font-bold rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-[0_5px_14px_rgba(49,86,201,0.2)] dark:shadow-none disabled:cursor-not-allowed"
              >
                <Plus className="w-4 h-4" />
                <span>حفظ الصف وإضافة الشُعب</span>
              </MotionButton>
              <MotionButton
                type="button"
                onClick={onClose}
                className="px-5 h-11 text-xs font-bold rounded-xl bg-[#EDF1F7] hover:bg-[#E2E8F0] dark:bg-[#080808] dark:hover:bg-[#151515] border border-transparent dark:border-[#242424] text-[#334155] dark:text-[#FFFFFF] transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                إلغاء
              </MotionButton>
            </div>
          </form>
        </MotionModal>
      )}
    </AnimatePresence>
  );
};
