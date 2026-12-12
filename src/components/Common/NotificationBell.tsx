import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ActiveTab, NotificationSeverity, SystemNotification } from '../../types';
import { EASE_OUT_EXPO, listRowStaggerDelay, SPRING_SNAPPY } from '../../motion/tokens';
import { MotionDropdown } from '../../motion/primitives';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  History,
  Info,
} from 'lucide-react';

interface NotificationBellProps {
  notifications: SystemNotification[];
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  onNavigate: (tab: ActiveTab) => void;
}

const SEVERITY_META: Record<
  NotificationSeverity,
  {
    iconBg: string;
    iconText: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  warning: {
    iconBg: 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30',
    iconText: 'text-amber-600 dark:text-amber-400',
    Icon: AlertTriangle,
  },
  danger: {
    iconBg: 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30',
    iconText: 'text-rose-600 dark:text-rose-400',
    Icon: AlertCircle,
  },
  success: {
    iconBg: 'bg-emerald-50 dark:bg-[#00D878]/12 border-emerald-200 dark:border-[#00D878]/30',
    iconText: 'text-emerald-600 dark:text-[#00D878]',
    Icon: CheckCircle2,
  },
  info: {
    iconBg: 'bg-sky-50 dark:bg-[#151515] border-sky-200 dark:border-[#242424]',
    iconText: 'text-[#3156C9] dark:text-[#00D878]',
    Icon: Info,
  },
};

function formatCompactTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('ar-EG', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  notifications,
  onMarkAsRead,
  onMarkAllAsRead,
  onNavigate,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'active' | 'history'>('active');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const activeNotifications = useMemo(
    () => notifications.filter((n) => !n.isResolved),
    [notifications]
  );

  const unreadCount = useMemo(
    () => activeNotifications.filter((n) => !n.isRead).length,
    [activeNotifications]
  );

  const displayedList = useMemo(
    () => (viewMode === 'active' ? activeNotifications : notifications),
    [viewMode, activeNotifications, notifications]
  );

  const handleNotificationClick = (item: SystemNotification) => {
    if (!item.isRead) {
      onMarkAsRead(item.id);
    }
    setIsOpen(false);
    onNavigate(item.targetTab);
  };

  return (
    <div ref={containerRef} className="relative flex items-center h-9 shrink-0" dir="rtl">
      <motion.button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        whileHover={{ y: -1 }}
        whileTap={{ scale: 0.94 }}
        transition={{ duration: 0.12 }}
        data-testid="topbar-notifications-button"
        className={`relative w-9 h-9 rounded-[10px] border transition-colors duration-200 flex items-center justify-center cursor-pointer shadow-xs shrink-0 ${
          isOpen
            ? 'border-[#2785F5] dark:border-[#00D878] bg-[#E8F1FE] dark:bg-[#151515] text-[#3156C9] dark:text-[#00D878]'
            : 'border-[#DCE3ED] dark:border-[#242424] bg-[#EDF1F7] dark:bg-[#080808] hover:border-[#2785F5] dark:hover:border-[#00D878]/60 text-[#1E293B] dark:text-[#FFFFFF]'
        }`}
        aria-label={
          unreadCount > 0
            ? `الإشعارات (${unreadCount} غير مقروء)`
            : 'الإشعارات'
        }
        aria-expanded={isOpen}
        title="إشعارات النظام ومتابعة التنبيهات"
      >
        <Bell className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
        <AnimatePresence>
          {unreadCount > 0 && (
            <motion.span
              key="unread-badge"
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.4, opacity: 0 }}
              transition={SPRING_SNAPPY}
              className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E11D48] text-white text-[10px] font-black font-mono tabular-nums flex items-center justify-center shadow-xs border border-white dark:border-[#0D0D0D]"
              aria-hidden="true"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>

      <AnimatePresence>
        {isOpen && (
          <MotionDropdown
            key="notification-dropdown-panel"
            className="absolute top-full left-0 mt-2 w-[min(92vw,390px)] max-h-[calc(100dvh-76px)] flex flex-col rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] shadow-[0_14px_38px_rgba(15,23,42,0.16)] dark:shadow-[0_18px_44px_rgba(0,0,0,0.85)] z-50 overflow-hidden"
            role="dialog"
            aria-label="قائمة إشعارات النظام"
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#151515] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-[#3156C9] dark:text-[#00D878] shrink-0" />
                <h3 className="text-xs font-black text-[#1E293B] dark:text-[#FFFFFF] truncate">
                  إشعارات النظام
                </h3>
                {unreadCount > 0 && (
                  <span className="text-[11px] font-bold font-mono tabular-nums text-[#E11D48] dark:text-[#FDA4AF] whitespace-nowrap">
                    ({unreadCount} جديد)
                  </span>
                )}
              </div>

              {unreadCount > 0 && (
                <motion.button
                  type="button"
                  onClick={onMarkAllAsRead}
                  whileTap={{ scale: 0.96 }}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[#3156C9] dark:text-[#00D878] hover:bg-[#3156C9]/10 dark:hover:bg-[#00D878]/12 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>تحديد الكل كمقروء</span>
                </motion.button>
              )}
            </div>

            {/* Segmented View Toggle (Active vs History) */}
            <div className="px-3 py-2 border-b border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D]">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#EDF1F7] dark:bg-[#080808] border border-transparent dark:border-[#242424]">
                <button
                  type="button"
                  onClick={() => setViewMode('active')}
                  className={`relative py-1.5 px-2 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === 'active'
                      ? 'text-[#1E293B] dark:text-[#000000]'
                      : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  {viewMode === 'active' && (
                    <motion.span
                      layoutId="notification-view-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-md bg-white dark:bg-[#00D878] shadow-xs pointer-events-none"
                    />
                  )}
                  <span className="relative z-10">الإشعارات الحالية ({activeNotifications.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('history')}
                  className={`relative py-1.5 px-2 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1 cursor-pointer ${
                    viewMode === 'history'
                      ? 'text-[#1E293B] dark:text-[#000000]'
                      : 'text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  {viewMode === 'history' && (
                    <motion.span
                      layoutId="notification-view-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-md bg-white dark:bg-[#00D878] shadow-xs pointer-events-none"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1">
                    <History className="w-3 h-3" />
                    <span>السجل الكامل ({notifications.length})</span>
                  </span>
                </button>
              </div>
            </div>

            {/* Notifications List */}
            <div className="flex-1 min-h-0 max-h-[min(360px,calc(100dvh-200px))] overflow-y-auto divide-y divide-[#DCE3ED] dark:divide-[#242424]">
              {displayedList.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-1.5">
                  <CheckCircle2 className="w-8 h-8 text-[#10B981] dark:text-[#00D878] mx-auto" />
                  <p className="text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                    {viewMode === 'active'
                      ? 'لا توجد تنبيهات نشطة حالياً'
                      : 'سجل الإشعارات فارغ حالياً'}
                  </p>
                  <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                    يتم تحديث الإشعارات تلقائياً عند وجود درجات ناقصة أو حالات تحتاج للمتابعة.
                  </p>
                </div>
              ) : (
                displayedList.map((item, idx) => {
                  const meta = SEVERITY_META[item.severity] || SEVERITY_META.info;
                  const SevIcon = meta.Icon;
                  const isUnread = !item.isRead && !item.isResolved;

                  return (
                    <motion.div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.16,
                        delay: listRowStaggerDelay(idx),
                        ease: EASE_OUT_EXPO,
                      }}
                      onClick={() => handleNotificationClick(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleNotificationClick(item);
                        }
                      }}
                      className={`w-full p-3.5 text-right transition-colors cursor-pointer flex items-start gap-3 ${
                        isUnread
                          ? 'bg-[#EFF6FF]/90 hover:bg-[#E4EEFE] dark:bg-[#151515] dark:hover:bg-[#1A1A1A]'
                          : 'bg-white dark:bg-[#0D0D0D] hover:bg-[#F8FAFC] dark:hover:bg-[#151515] opacity-85'
                      }`}
                    >
                    <div
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${meta.iconBg} ${meta.iconText}`}
                    >
                      <SevIcon className="w-4 h-4" />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`text-xs leading-snug ${
                            isUnread
                              ? 'font-black text-[#0F172A] dark:text-white'
                              : 'font-bold text-[#334155] dark:text-[#A3A3A3]'
                          }`}
                        >
                          {item.title}
                        </span>

                        <span className="text-[10px] font-bold whitespace-nowrap shrink-0 text-[#64748B] dark:text-[#A3A3A3]">
                          {item.isResolved
                            ? 'تمت المعالجة'
                            : isUnread
                            ? 'جديد'
                            : 'مقروء'}
                        </span>
                      </div>

                      <p className="text-[11px] leading-relaxed text-[#475569] dark:text-[#A3A3A3]">
                        {item.message}
                      </p>

                      <div className="flex items-center justify-between gap-2 pt-1 text-[10px]">
                        <span className="font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3]">
                          {formatCompactTimestamp(item.updatedAt)}
                        </span>

                        <div className="flex items-center gap-2">
                          {isUnread && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onMarkAsRead(item.id);
                              }}
                              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-bold text-[#3156C9] dark:text-[#00D878] hover:bg-[#3156C9]/10 dark:hover:bg-[#00D878]/12 transition-colors cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>تحديد كمقروء</span>
                            </button>
                          )}
                          <span className="inline-flex items-center gap-0.5 font-bold text-[#3156C9] dark:text-[#00D878]">
                            <span>انتقال</span>
                            <ChevronLeft className="w-3 h-3" />
                          </span>
                        </div>
                      </div>
                    </div>
                    </motion.div>
                  );
                })
              )}
            </div>
          </MotionDropdown>
        )}
      </AnimatePresence>
    </div>
  );
};
