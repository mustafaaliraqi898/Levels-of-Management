import React from 'react';
import { Mail, AlertTriangle } from 'lucide-react';
import { MotionButton, MotionModal } from '../../motion/primitives';

interface MissingAdminEmailModalProps {
  onAddEmail: () => void;
  onLater: () => void;
}

export const MissingAdminEmailModal: React.FC<MissingAdminEmailModalProps> = ({
  onAddEmail,
  onLater,
}) => {
  return (
    <MotionModal
      backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111C2A]/75 dark:bg-black/85 backdrop-blur-sm"
      panelClassName="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] p-6 shadow-2xl"
      onBackdropClick={onLater}
    >
      <div className="flex items-start gap-3 mb-4" dir="rtl">
        <div className="p-3 rounded-2xl bg-[#D69B42]/15 border border-[#D69B42]/35 text-[#B47A20] dark:text-amber-400 shrink-0">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="min-w-0">
          <h2 className="text-lg font-black text-[#1E293B] dark:text-[#FFFFFF] leading-snug">
            يرجى إضافة البريد الإلكتروني لحساب المدير
          </h2>
        </div>
      </div>

      <p
        className="text-sm text-[#475569] dark:text-[#A3A3A3] leading-relaxed mb-6"
        dir="rtl"
      >
        حساب المدير لا يحتوي على بريد إلكتروني مسجل. نوصي بإضافة بريدك الإلكتروني لضمان إمكانية استعادة كلمة المرور واستقبال رسائل التحقق مستقبلاً.
      </p>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5" dir="rtl">
        <MotionButton
          type="button"
          onClick={onLater}
          className="w-full sm:w-auto px-4 py-2.5 rounded-[10px] bg-[#EDF1F7] dark:bg-[#080808] hover:bg-[#E2E8F0] dark:hover:bg-[#151515] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] text-sm font-bold transition-colors cursor-pointer"
        >
          لاحقاً
        </MotionButton>
        <MotionButton
          type="button"
          onClick={onAddEmail}
          className="w-full sm:w-auto px-5 py-2.5 rounded-[10px] bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <Mail className="w-4 h-4 shrink-0" />
          <span>إضافة البريد الإلكتروني</span>
        </MotionButton>
      </div>
    </MotionModal>
  );
};
