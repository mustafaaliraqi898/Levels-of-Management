import React, { useState, useEffect } from 'react';
import { MinisterialEligibilitySettings, AssistanceMarkConfig } from '../../types';
import { X, Plus, Trash2, Check, Settings2, Edit3, Save } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { MotionButton, MotionModal } from '../../motion/primitives';

interface MinisterialEligibilitySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: MinisterialEligibilitySettings;
  className: string;
  onSave: (newSettings: MinisterialEligibilitySettings) => void;
}

export const MinisterialEligibilitySettingsModal: React.FC<MinisterialEligibilitySettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  className,
  onSave,
}) => {
  const [maxAllowed, setMaxAllowed] = useState<number>(settings.maxAllowedMakeupSubjects ?? 3);
  const [assistanceMarks, setAssistanceMarks] = useState<AssistanceMarkConfig[]>(
    settings.assistanceMarks ? JSON.parse(JSON.stringify(settings.assistanceMarks)) : []
  );

  const [newName, setNewName] = useState<string>('');
  const [newMarks, setNewMarks] = useState<string>('5');
  const [newApplyGradeEntry, setNewApplyGradeEntry] = useState<boolean>(false);

  // Edit state for existing assistance marks
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState<string>('');
  const [editMarks, setEditMarks] = useState<string>('');
  const [editApplyGradeEntry, setEditApplyGradeEntry] = useState<boolean>(false);
  const [editIsActive, setEditIsActive] = useState<boolean>(true);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMaxAllowed(settings.maxAllowedMakeupSubjects ?? 3);
      setAssistanceMarks(
        settings.assistanceMarks ? JSON.parse(JSON.stringify(settings.assistanceMarks)) : []
      );
      setEditingId(null);
      setErrorMsg(null);
    }
  }, [isOpen, settings]);

  const handleAddAssistance = () => {
    if (!newName.trim()) {
      setErrorMsg('يرجى إدخال اسم درجة المساعدة');
      return;
    }
    const marksNum = Number(newMarks);
    if (!Number.isFinite(marksNum) || marksNum <= 0 || marksNum > 50) {
      setErrorMsg('يرجى إدخال مقدار درجة مساعدة صالح (بين 1 و 50)');
      return;
    }

    const newItem: AssistanceMarkConfig = {
      id: `asst-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: newName.trim(),
      marks: marksNum,
      isActive: true,
      applyToGradeEntry: newApplyGradeEntry,
    };

    setAssistanceMarks([...assistanceMarks, newItem]);
    setNewName('');
    setNewMarks('5');
    setNewApplyGradeEntry(false);
    setErrorMsg(null);
  };

  const handleStartEdit = (item: AssistanceMarkConfig) => {
    setEditingId(item.id);
    setEditName(item.name);
    setEditMarks(String(item.marks));
    setEditApplyGradeEntry(item.applyToGradeEntry);
    setEditIsActive(item.isActive);
    setErrorMsg(null);
  };

  const handleSaveEdit = () => {
    if (!editingId) return;
    if (!editName.trim()) {
      setErrorMsg('يرجى إدخال اسم درجة المساعدة');
      return;
    }
    const marksNum = Number(editMarks);
    if (!Number.isFinite(marksNum) || marksNum <= 0 || marksNum > 50) {
      setErrorMsg('يرجى إدخال مقدار درجة مساعدة صالح (بين 1 و 50)');
      return;
    }

    setAssistanceMarks(
      assistanceMarks.map((m) =>
        m.id === editingId
          ? {
              ...m,
              name: editName.trim(),
              marks: marksNum,
              applyToGradeEntry: editApplyGradeEntry,
              isActive: editIsActive,
            }
          : m
      )
    );
    setEditingId(null);
    setErrorMsg(null);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setErrorMsg(null);
  };

  const handleToggleActive = (id: string) => {
    setAssistanceMarks(
      assistanceMarks.map((m) => (m.id === id ? { ...m, isActive: !m.isActive } : m))
    );
  };

  const handleToggleGradeEntry = (id: string) => {
    setAssistanceMarks(
      assistanceMarks.map((m) => (m.id === id ? { ...m, applyToGradeEntry: !m.applyToGradeEntry } : m))
    );
  };

  const handleDeleteAssistance = (id: string) => {
    if (editingId === id) setEditingId(null);
    setAssistanceMarks(assistanceMarks.filter((m) => m.id !== id));
  };

  const handleSaveAll = () => {
    if (editingId) {
      setErrorMsg('يرجى حفظ أو إلغاء تعديل درجة المساعدة المفتوحة أولاً');
      return;
    }

    const maxNum = Number(maxAllowed);
    if (!Number.isFinite(maxNum) || maxNum < 0) {
      setErrorMsg('يرجى إدخال عدد دروس مسموح به صالح (0 فأكثر)');
      return;
    }

    onSave({
      ...settings,
      maxAllowedMakeupSubjects: Math.floor(maxNum),
      assistanceMarks,
      updatedAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <MotionModal
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-[#111C2A]/70 dark:bg-black/80 backdrop-blur-xs p-4 select-none"
          panelClassName="relative w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-2xl bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] shadow-2xl overflow-hidden"
          onBackdropClick={onClose}
        >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#151515] px-5 py-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#3156C9]/10 text-[#3156C9] dark:bg-[#00D878]/12 dark:text-[#00D878]">
              <Settings2 className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">
                إعدادات شروط الدخول الوزاري
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
                {className} — درجة النجاح المعتمدة: 50 (ثابتة لجميع الصفوف)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-[#64748B] hover:bg-[#EDF1F7] dark:text-[#A3A3A3] dark:hover:bg-[#080808] dark:hover:text-[#FFFFFF] transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-6 flex-1 min-h-0 overflow-y-auto">
          {errorMsg && (
            <div className="rounded-xl bg-[#E35D6A]/10 border border-[#E35D6A]/30 p-3 text-xs font-bold text-[#C83D4B] dark:text-[#E35D6A]">
              {errorMsg}
            </div>
          )}

          {/* 1. Max allowed makeup subjects */}
          <div className="rounded-xl border border-[#DCE3ED] bg-[#F8FAFC] p-4 dark:border-[#242424] dark:bg-[#080808]">
            <label className="block text-sm font-black text-[#1E293B] dark:text-[#FFFFFF] mb-1.5">
              عدد الدروس المسموح بالإكمال بها
            </label>
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mb-3">
              الحد الأقصى لعدد المواد التي يُسمح للطالب أن يكون دون درجة النجاح (50) فيها ويبقى مؤهلاً للاشتراك في الامتحان الوزاري.
            </p>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min="0"
                max="15"
                value={maxAllowed}
                onChange={(e) => setMaxAllowed(Number(e.target.value))}
                className="w-28 h-11 px-3 text-center font-mono text-base font-bold rounded-xl border border-[#DCE3ED] bg-white text-[#1E293B] outline-none focus:border-[#3156C9] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] dark:focus:border-[#00D878]"
              />
              <span className="text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">مواد كحد أقصى</span>
            </div>
          </div>

          {/* 2. Assistance Marks Configuration */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">درجات المساعدة</h4>
                <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
                  إنشاء وتعديل درجات المساعدة وتفعيلها والتحكم في انعكاسها على السعي السنوي في إدخال الدرجات
                </p>
              </div>
            </div>

            {/* Add new assistance mark form */}
            <div className="rounded-xl border border-[#3156C9]/30 bg-[#3156C9]/[0.03] p-4 dark:border-[#242424] dark:bg-[#080808] space-y-3">
              <span className="text-xs font-black text-[#3156C9] dark:text-[#00D878]">إضافة درجة مساعدة جديدة</span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  placeholder="اسم درجة المساعدة (مثال: مساعدة وزارية)"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="h-10 px-3 text-xs font-bold rounded-xl border border-[#DCE3ED] bg-white text-[#1E293B] outline-none focus:border-[#3156C9] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] dark:focus:border-[#00D878]"
                />
                <input
                  type="number"
                  min="1"
                  max="50"
                  placeholder="المقدار (درجات)"
                  value={newMarks}
                  onChange={(e) => setNewMarks(e.target.value)}
                  className="h-10 px-3 text-xs font-bold text-center font-mono rounded-xl border border-[#DCE3ED] bg-white text-[#1E293B] outline-none focus:border-[#3156C9] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] dark:focus:border-[#00D878]"
                />
                <button
                  type="button"
                  onClick={handleAddAssistance}
                  className="h-10 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#3156C9] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#274DBB] dark:bg-[#00D878] dark:hover:bg-[#00C06B] dark:text-black transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة</span>
                </button>
              </div>
              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newApplyGradeEntry}
                  onChange={(e) => setNewApplyGradeEntry(e.target.checked)}
                  className="w-4 h-4 rounded border-[#DCE3ED] dark:border-[#242424] text-[#3156C9] dark:accent-[#00D878] focus:ring-[#3156C9] cursor-pointer"
                />
                <span className="text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                  تطبيق درجة المساعدة على السعي السنوي في قسم إدخال الدرجات
                </span>
              </label>
            </div>

            {/* Existing assistance marks list */}
            <div className="space-y-2.5">
              {assistanceMarks.length === 0 ? (
                <div className="text-center py-6 text-xs text-[#64748B] dark:text-[#A3A3A3] border border-dashed border-[#DCE3ED] dark:border-[#242424] rounded-xl">
                  لا توجد درجات مساعدة مضافة حالياً.
                </div>
              ) : (
                assistanceMarks.map((item) => {
                  const isEditing = editingId === item.id;

                  if (isEditing) {
                    return (
                      <div
                        key={item.id}
                        className="p-4 rounded-xl border-2 border-[#3156C9] bg-[#EEF3FC]/60 dark:border-[#00D878] dark:bg-[#080808] space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black text-[#3156C9] dark:text-[#00D878]">
                            تعديل درجة المساعدة
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            placeholder="اسم درجة المساعدة"
                            className="sm:col-span-2 h-9 px-3 text-xs font-bold rounded-lg border border-[#DCE3ED] bg-white text-[#1E293B] outline-none focus:border-[#3156C9] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] dark:focus:border-[#00D878]"
                          />
                          <input
                            type="number"
                            min="1"
                            max="50"
                            value={editMarks}
                            onChange={(e) => setEditMarks(e.target.value)}
                            placeholder="المقدار"
                            className="h-9 px-3 text-xs font-bold text-center font-mono rounded-lg border border-[#DCE3ED] bg-white text-[#1E293B] outline-none focus:border-[#3156C9] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] dark:focus:border-[#00D878]"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <div className="flex flex-wrap items-center gap-4">
                            <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                              <input
                                type="checkbox"
                                checked={editIsActive}
                                onChange={(e) => setEditIsActive(e.target.checked)}
                                className="w-4 h-4 rounded border-[#DCE3ED] dark:border-[#242424] text-[#3156C9] dark:accent-[#00D878] cursor-pointer"
                              />
                              <span>مفعلة</span>
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                              <input
                                type="checkbox"
                                checked={editApplyGradeEntry}
                                onChange={(e) => setEditApplyGradeEntry(e.target.checked)}
                                className="w-4 h-4 rounded border-[#DCE3ED] dark:border-[#242424] text-[#3156C9] dark:accent-[#00D878] cursor-pointer"
                              />
                              <span>تطبيق درجة المساعدة على السعي السنوي في قسم إدخال الدرجات</span>
                            </label>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={handleCancelEdit}
                              className="px-3 py-1.5 rounded-lg border border-[#DCE3ED] bg-white text-xs font-bold text-[#64748B] hover:bg-[#EDF1F7] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#A3A3A3] dark:hover:bg-[#151515] cursor-pointer"
                            >
                              إلغاء
                            </button>
                            <button
                              type="button"
                              onClick={handleSaveEdit}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#10B981] text-xs font-bold text-white hover:bg-[#059669] dark:bg-[#00D878] dark:hover:bg-[#00C06B] dark:text-black cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" />
                              <span>حفظ التعديل</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-3 p-3.5 rounded-xl border border-[#DCE3ED] bg-white dark:border-[#242424] dark:bg-[#080808] shadow-xs"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs font-mono ${
                              item.isActive
                                ? 'bg-[#10B981]/15 text-[#059669] dark:bg-[#00D878]/12 dark:text-[#00D878]'
                                : 'bg-[#64748B]/15 text-[#64748B] dark:bg-[#151515] dark:text-[#A3A3A3]'
                            }`}
                          >
                            +{item.marks}
                          </div>
                          <div>
                            <h5 className="text-sm font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                              {item.name}
                            </h5>
                            <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                              المقدار:{' '}
                              <span className="font-mono font-bold text-[#3156C9] dark:text-[#00D878]">
                                {item.marks} درجات
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(item.id)}
                            className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                              item.isActive
                                ? 'bg-[#10B981]/15 text-[#059669] dark:bg-[#00D878]/12 dark:text-[#00D878] border border-[#10B981]/30 dark:border-[#00D878]/30'
                                : 'bg-[#64748B]/15 text-[#64748B] dark:bg-[#151515] dark:text-[#A3A3A3] border border-[#64748B]/30 dark:border-[#242424]'
                            }`}
                          >
                            {item.isActive ? 'مفعلة' : 'معطلة'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleStartEdit(item)}
                            className="p-1.5 rounded-lg text-[#3156C9] hover:bg-[#3156C9]/10 dark:text-[#FFFFFF] dark:hover:bg-[#151515] transition-colors cursor-pointer"
                            title="تعديل"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteAssistance(item.id)}
                            className="p-1.5 rounded-lg text-[#C83D4B] hover:bg-[#E35D6A]/10 dark:text-[#E35D6A] transition-colors cursor-pointer"
                            title="حذف"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="border-t border-[#DCE3ED]/70 dark:border-[#242424] pt-2">
                        <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#475569] dark:text-[#A3A3A3]">
                          <input
                            type="checkbox"
                            checked={item.applyToGradeEntry}
                            onChange={() => handleToggleGradeEntry(item.id)}
                            className="w-4 h-4 rounded border-[#DCE3ED] dark:border-[#242424] text-[#3156C9] dark:accent-[#00D878] focus:ring-[#3156C9] cursor-pointer"
                          />
                          <span>تطبيق درجة المساعدة على السعي السنوي في قسم إدخال الدرجات</span>
                        </label>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#151515] px-5 py-3.5 shrink-0">
          <MotionButton
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-[#DCE3ED] bg-white text-xs font-bold text-[#64748B] hover:bg-[#EDF1F7] dark:border-[#242424] dark:bg-[#080808] dark:text-[#A3A3A3] dark:hover:bg-[#151515] dark:hover:text-[#FFFFFF] transition-colors cursor-pointer"
          >
            إلغاء
          </MotionButton>
          <MotionButton
            type="button"
            onClick={handleSaveAll}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3156C9] text-xs font-bold text-white shadow-sm hover:bg-[#274DBB] dark:bg-[#00D878] dark:hover:bg-[#00C06B] dark:text-black transition-colors cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>حفظ الإعدادات</span>
          </MotionButton>
        </div>
        </MotionModal>
      )}
    </AnimatePresence>
  );
};
