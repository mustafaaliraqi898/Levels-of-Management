import React from 'react';
import { AnimatePresence } from 'motion/react';
import { AlertTriangle, Check, X } from 'lucide-react';
import { MotionButton, MotionModal } from '../../motion/primitives';

interface EditConfirmationModalProps {
  isOpen: boolean;
  studentName: string;
  fieldArabic: string;
  currentValue: number | null;
  newValue: number | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export const EditConfirmationModal: React.FC<EditConfirmationModalProps> = ({
  isOpen,
  studentName,
  fieldArabic,
  currentValue,
  newValue,
  onConfirm,
  onCancel,
}) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <MotionModal
          key="edit-confirmation-modal"
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-[#111C2A]/75 dark:bg-black/80 backdrop-blur-xs p-4"
          panelClassName="w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-white dark:bg-[#0D0D0D] border border-[#D69B42]/40 dark:border-[#242424] rounded-2xl shadow-2xl p-6 text-[#1E293B] dark:text-[#FFFFFF] flex flex-col gap-5"
          onBackdropClick={onCancel}
        >
          <div className="flex items-start gap-4">
            <div className="p-3 bg-[#D69B42]/10 border border-[#D69B42]/30 rounded-xl text-[#B45309] dark:text-[#D69B42] shrink-0">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#B45309] dark:text-[#D69B42]">
                تنبيه حماية وتعديل الدرجات السابقة
              </h3>
              <p className="text-[#475569] dark:text-[#A3A3A3] mt-2 text-sm leading-relaxed">
                أنت على وشك تعديل <span className="font-bold text-[#1E293B] dark:text-[#FFFFFF]">«{fieldArabic}»</span> للطالب <span className="font-bold text-[#1E293B] dark:text-white underline decoration-[#D69B42] decoration-2">«{studentName}»</span>.
              </p>
              <p className="text-[#B45309] dark:text-[#D69B42] mt-1.5 text-xs font-semibold">
                قد يؤثر هذا التعديل على درجة السعي السنوي والدرجة النهائية المحسوبة للطالب. هل تريد المتابعة؟
              </p>
            </div>
          </div>

          <div className="bg-[#F8FAFC] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] rounded-xl p-3.5 flex items-center justify-between text-sm">
            <div className="flex flex-col">
              <span className="text-[#64748B] dark:text-[#A3A3A3] text-xs">الدرجة الحالية:</span>
              <span className="font-mono tabular-nums text-base font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                {currentValue !== null ? currentValue : 'غير مدخلة'}
              </span>
            </div>
            <div className="text-[#64748B] dark:text-[#A3A3A3] text-lg">←</div>
            <div className="flex flex-col text-left">
              <span className="text-[#64748B] dark:text-[#A3A3A3] text-xs">الدرجة الجديدة:</span>
              <span className="font-mono tabular-nums text-base font-bold text-[#059669] dark:text-[#00D878]">
                {newValue !== null ? newValue : 'حذف (فارغة)'}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
            <MotionButton
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-[#EDF1F7] hover:bg-[#DCE3ED] dark:bg-[#080808] dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] transition-colors flex items-center gap-2 cursor-pointer"
            >
              <X className="w-4 h-4" />
              إلغاء
            </MotionButton>
            <MotionButton
              type="button"
              onClick={onConfirm}
              className="px-5 py-2 text-sm font-bold rounded-xl bg-[#D69B42] hover:bg-[#B45309] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black transition-colors flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <Check className="w-4 h-4" />
              تأكيد التعديل
            </MotionButton>
          </div>
        </MotionModal>
      )}
    </AnimatePresence>
  );
};
