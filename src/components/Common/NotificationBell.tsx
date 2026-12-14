import React from 'react';
import { Bell, Download, ShieldAlert } from 'lucide-react';

interface NotificationBellProps {
  updateAvailable: boolean;
  updateVersion?: string;
  updateMandatory?: boolean;
  onOpenUpdate: () => void;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  updateAvailable,
  updateVersion,
  updateMandatory = false,
  onOpenUpdate,
}) => (
  <div className="relative flex items-center h-9 shrink-0" dir="rtl">
    <button
      type="button"
      onClick={onOpenUpdate}
      disabled={!updateAvailable}
      data-testid="topbar-notifications-button"
      className={`relative w-9 h-9 rounded-[10px] border transition-colors duration-200 flex items-center justify-center shadow-xs shrink-0 ${
        updateAvailable
          ? 'border-[#2785F5] dark:border-[#00D878]/60 bg-[#E8F1FE] dark:bg-[#151515] text-[#3156C9] dark:text-[#00D878] cursor-pointer hover:border-[#2785F5] dark:hover:border-[#00D878]'
          : 'border-[#DCE3ED] dark:border-[#242424] bg-[#EDF1F7] dark:bg-[#080808] text-[#94A3B8] dark:text-[#525252] cursor-default'
      }`}
      aria-label={updateAvailable ? `يتوفر تحديث جديد${updateVersion ? `، الإصدار ${updateVersion}` : ''}` : 'لا توجد تحديثات جديدة'}
      title={updateAvailable ? `يتوفر تحديث جديد${updateVersion ? ` v${updateVersion}` : ''} — اضغط لعرض التفاصيل` : 'لا توجد تحديثات جديدة'}
      aria-haspopup="dialog"
      aria-disabled={!updateAvailable}
    >
      <Bell className="w-4 h-4" />
      {updateAvailable && (
        <span
          className={`absolute -top-1 -left-1 w-[18px] h-[18px] rounded-full text-white flex items-center justify-center shadow-xs border border-white dark:border-[#0D0D0D] ${
            updateMandatory ? 'bg-[#E11D48]' : 'bg-[#2785F5] dark:bg-[#00D878] dark:text-black'
          }`}
          aria-hidden="true"
        >
          {updateMandatory ? <ShieldAlert className="w-3 h-3" /> : <Download className="w-3 h-3" />}
        </span>
      )}
    </button>
  </div>
);
