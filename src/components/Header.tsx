import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ActiveTab, AppSettings, SystemNotification } from '../types';
import { db } from '../services/storage';
import { EASE_OUT_EXPO } from '../motion/tokens';
import { NotificationBell } from './Common/NotificationBell';
import {
  Menu,
  Download,
  Clock,
  ShieldCheck,
  Sun,
  Moon,
  User,
  LogOut,
} from 'lucide-react';

interface HeaderProps {
  activeTab: ActiveTab;
  settings: AppSettings;
  currentYearName?: string;
  onToggleMobileMenu: () => void;
  onNavigateToBackup: () => void;
  onNavigate: (tab: ActiveTab) => void;
  notifications: SystemNotification[];
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  currentUser?: { id: string; username: string; role: 'admin' | 'user' | 'teacher' };
  onOpenAccountSettings?: () => void;
  onLogout?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  settings,
  onToggleMobileMenu,
  onNavigate,
  notifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  theme,
  onToggleTheme,
  currentUser,
  onOpenAccountSettings,
  onLogout,
}) => {
  const [timeStr, setTimeStr] = useState<string>('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTimeStr(
        now.toLocaleTimeString('ar-EG', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 30000);
    return () => clearInterval(interval);
  }, []);

  const tabTitles: Record<ActiveTab, string> = {
    dashboard: 'لوحة التحكم والإحصائيات العامة',
    years: 'إدارة الأعوام الدراسية',
    classes: 'إدارة الصفوف والشعب',
    students: 'سجل وإدارة الطلاب',
    subjects: 'إدارة المواد الدراسية',
    teachers_management: 'إدارة حسابات المدرسين وتكليفاتهم',
    grade_entry: 'إدخال وتدقيق الدرجات (الرصد السريع)',
    decision_marks: 'إضافة درجات القرار ومساعدة المدير',
    results: 'عرض النتائج الشاملة ولوحة الأوائل',
    subject_pass_rates: 'نسب النجاح لكل مادة حسب الصف والشعبة',
    term_comparison: 'مقارنة نسب النجاح بين الفصول الدراسية',
    exemption: 'الإعفاء العام والفردي (ضوابط واستحقاق الطلبة)',
    exemption_prediction: 'التنبؤ بالإعفاء العام (محاكاة وتحليل استباقي)',
    reports: 'التقارير المدرسية والطباعة الرسمية',
    admin_grade_card: 'بطاقة درجات الإدارة',
    teacher_grade_record: 'سجل درجات المدرسين',
    ministerial_eligibility: 'أهلية الدخول للامتحان الوزاري',
    certificate_template: 'ضبط وتصميم قالب الشهادات التكريمية',
    student_promotion: 'ترحيل الطلبة وترقيتهم للأعوام الدراسية',
    activity_logs: 'سجلات النظام ومتابعة التغييرات',
    backup: 'النسخ الاحتياطي واستعادة البيانات',
    settings: 'إعدادات النظام والتقريب الحسابي',
  };

  const handleQuickBackup = () => {
    const jsonStr = db.exportJSON();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const now = new Date().toISOString().slice(0, 10);
    link.download = `نسخة_احتياطية_سريعة_${now}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <header className="no-print h-16 bg-white/95 dark:bg-[#0D0D0D]/95 backdrop-blur-md border-b border-[#DCE3ED] dark:border-[#242424] px-4 lg:px-6 xl:px-8 flex items-center justify-between gap-2 sticky top-0 z-30 transition-colors duration-200">
      {/* Right side: Mobile Menu Button & Title */}
      <div className="flex items-center gap-2.5 lg:gap-3 min-w-0 flex-1">
        <motion.button
          type="button"
          onClick={onToggleMobileMenu}
          whileTap={{ scale: 0.94 }}
          transition={{ duration: 0.12 }}
          className="p-2 rounded-lg bg-[#EDF1F7] dark:bg-[#080808] text-[#64748B] dark:text-[#A3A3A3] md:hidden hover:text-[#1E293B] dark:hover:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] cursor-pointer shrink-0 transition-colors"
          aria-label="القائمة الجانبية"
        >
          <Menu className="w-5 h-5" />
        </motion.button>

        <div className="flex flex-col min-w-0">
          <span className="text-xs text-[#64748B] dark:text-[#A3A3A3] hidden sm:block truncate">
            {settings.schoolName}
          </span>
          <AnimatePresence mode="wait" initial={false}>
            <motion.h2
              key={activeTab}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
              className="text-sm md:text-base font-black text-[#1E293B] dark:text-[#FFFFFF] truncate"
            >
              {tabTitles[activeTab]}
            </motion.h2>
          </AnimatePresence>
        </div>
      </div>

      {/* Left side: System status & quick actions */}
      <div className="flex items-center gap-2 xl:gap-3 shrink-0">
        {/* Offline Badge */}
        <div className="hidden xl:flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#10B981]/10 dark:bg-[#00D878]/10 border border-[#10B981]/25 dark:border-[#00D878]/30 text-[11px] text-[#059669] dark:text-[#00D878] font-bold whitespace-nowrap">
          <ShieldCheck className="w-3.5 h-3.5 text-[#10B981] dark:text-[#00D878]" />
          <span>محفوظ محلياً ومؤمن</span>
        </div>

        {/* Quick Backup Button */}
        <motion.button
          type="button"
          onClick={handleQuickBackup}
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.96 }}
          transition={{ duration: 0.12 }}
          className="px-2.5 xl:px-3 py-1.5 rounded-[10px] bg-[#EDF1F7] dark:bg-[#080808] hover:border-[#2785F5] dark:hover:border-[#00D878]/60 dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
          title="تنزيل نسخة احتياطية سريعة لملف JSON"
        >
          <Download className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
          <span className="hidden xl:inline whitespace-nowrap">حفظ نسخة احتياطية</span>
        </motion.button>

        {/* Live Clock */}
        <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] bg-[#F4F6FA] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] text-xs font-mono tabular-nums text-[#64748B] dark:text-[#A3A3A3]">
          <Clock className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878]" />
          <span>{timeStr}</span>
        </div>

        {/* Notification Bell */}
        <NotificationBell
          notifications={notifications}
          onMarkAsRead={onMarkNotificationRead}
          onMarkAllAsRead={onMarkAllNotificationsRead}
          onNavigate={onNavigate}
        />

        {/* Theme Toggle Button */}
        <div className="relative group/theme flex items-center">
          <motion.button
            type="button"
            onClick={onToggleTheme}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.93 }}
            transition={{ duration: 0.12 }}
            className="w-9 h-9 rounded-[10px] border border-[#DCE3ED] dark:border-[#242424] bg-[#EDF1F7] dark:bg-[#080808] hover:border-[#2785F5] dark:hover:border-[#00D878]/60 dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#00D878] transition-colors duration-200 flex items-center justify-center cursor-pointer shadow-xs overflow-hidden"
            title={theme === 'dark' ? 'التبديل إلى الوضع الفاتح (Light Mode)' : 'التبديل إلى الوضع الداكن (Dark Mode)'}
            aria-label={theme === 'dark' ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن'}
          >
            <AnimatePresence mode="wait" initial={false}>
              {theme === 'dark' ? (
                <motion.span
                  key="sun"
                  initial={{ opacity: 0, rotate: -35, scale: 0.7 }}
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={{ opacity: 0, rotate: 35, scale: 0.7 }}
                  transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                  className="flex items-center justify-center"
                >
                  <Sun className="w-4 h-4 text-[#00D878]" />
                </motion.span>
              ) : (
                <motion.span
                  key="moon"
                  initial={{ opacity: 0, rotate: 35, scale: 0.7 }}
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={{ opacity: 0, rotate: -35, scale: 0.7 }}
                  transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                  className="flex items-center justify-center"
                >
                  <Moon className="w-4 h-4 text-[#3156C9]" />
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>

          {/* Tooltip on hover */}
          <div className="absolute top-full left-0 mt-2 px-2.5 py-1 bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] text-[11px] font-bold rounded-lg shadow-xl whitespace-nowrap z-50 pointer-events-none opacity-0 translate-y-1 group-hover/theme:opacity-100 group-hover/theme:translate-y-0 transition-[opacity,transform] duration-150">
            {theme === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
            <div className="absolute -top-1 left-3.5 w-2 h-2 bg-white dark:bg-[#0D0D0D] border-t border-l border-[#DCE3ED] dark:border-[#242424] rotate-45" />
          </div>
        </div>

        {/* Current User & Account Settings */}
        {currentUser && (
          <div className="flex items-center gap-1.5 border-r border-[#DCE3ED] dark:border-[#242424] pr-2 sm:pr-3 mr-0.5 sm:mr-1">
            <motion.button
              type="button"
              onClick={onOpenAccountSettings}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              transition={{ duration: 0.12 }}
              className="flex items-center gap-2 px-2 xl:px-2.5 py-1.5 rounded-[10px] border border-[#DCE3ED] dark:border-[#242424] bg-[#EDF1F7] dark:bg-[#080808] hover:border-[#2785F5] dark:hover:border-[#00D878]/60 dark:hover:bg-[#151515] text-[#1E293B] dark:text-[#FFFFFF] transition-colors cursor-pointer text-xs font-bold"
              title="إعدادات الحساب وتغيير كلمة المرور"
            >
              <div className="w-5 h-5 rounded-md flex items-center justify-center font-bold text-[10px] bg-[#3156C9]/12 dark:bg-[#00D878]/15 text-[#3156C9] dark:text-[#00D878]">
                <User className="w-3.5 h-3.5" />
              </div>
              <span className="hidden sm:inline max-w-[90px] xl:max-w-[110px] truncate">{currentUser.username}</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded font-bold hidden xl:inline border whitespace-nowrap ${
                  currentUser.role === 'admin'
                    ? 'bg-[#3156C9]/10 dark:bg-[#00D878]/12 text-[#3156C9] dark:text-[#00D878] border-[#3156C9]/25 dark:border-[#00D878]/30'
                    : 'bg-[#A78BFA]/15 dark:bg-[#151515] text-[#7C3AED] dark:text-[#A3A3A3] border-[#A78BFA]/30 dark:border-[#242424]'
                }`}
              >
                {currentUser.role === 'admin' ? 'مدير كامل' : 'معاينة فقط'}
              </span>
            </motion.button>

            {/* Logout Button */}
            <motion.button
              type="button"
              onClick={onLogout}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.94 }}
              transition={{ duration: 0.12 }}
              className="p-2 rounded-[10px] bg-[#EDF1F7] dark:bg-[#080808] hover:bg-[#E35D6A]/15 text-[#64748B] dark:text-[#A3A3A3] hover:text-[#E35D6A] border border-[#DCE3ED] dark:border-[#242424] hover:border-[#E35D6A]/40 transition-colors cursor-pointer"
              title="تسجيل الخروج من النظام"
              aria-label="تسجيل الخروج"
            >
              <LogOut className="w-4 h-4" />
            </motion.button>
          </div>
        )}
      </div>
    </header>
  );
};
