import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ActiveTab, AppSettings } from '../types';
import { EASE_OUT_EXPO } from '../motion/tokens';
import { NotificationBell } from './Common/NotificationBell';
import {
  Menu,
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
  updateAvailable: boolean;
  updateVersion?: string;
  updateMandatory?: boolean;
  onOpenUpdate: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  currentUser?: { id: string; username: string; role: 'admin' | 'user' | 'teacher' };
  onOpenAccountSettings?: () => void;
  onLogout?: () => void;
}

export const Header: React.FC<HeaderProps> = React.memo(({
  activeTab,
  settings: _settings,
  onToggleMobileMenu,
  updateAvailable,
  updateVersion,
  updateMandatory,
  onOpenUpdate,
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
    exam_slips: 'القصاصات الامتحانية',
    student_promotion: 'ترحيل الطلبة وترقيتهم للأعوام الدراسية',
    activity_logs: 'سجلات النظام ومتابعة التغييرات',
    backup: 'النسخ الاحتياطي واستعادة البيانات',
    settings: 'إعدادات النظام والتقريب الحسابي',
  };

  return (
    <header className="app-nav-topbar no-print h-16 rounded-2xl border shadow-sm backdrop-blur-md px-4 lg:px-6 flex items-center justify-between gap-3 transition-[background-color,border-color,box-shadow] duration-200">
      {/* Right side: Mobile Menu Button & Title */}
      <div className="flex items-center gap-2.5 lg:gap-3 min-w-0 flex-1">
        <motion.button
          type="button"
          onClick={onToggleMobileMenu}
          whileTap={{ scale: 0.94 }}
          transition={{ duration: 0.12 }}
          className="app-nav-control w-9 h-9 rounded-[10px] border md:hidden flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          aria-label="القائمة الجانبية"
        >
          <Menu className="w-4 h-4" strokeWidth={1.9} />
        </motion.button>

        <div className="flex items-center min-w-0">
          <AnimatePresence mode="wait" initial={false}>
            <motion.h2
              key={activeTab}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
              className="app-nav-heading text-sm md:text-base font-black truncate leading-tight"
            >
              {tabTitles[activeTab]}
            </motion.h2>
          </AnimatePresence>
        </div>
      </div>

      {/* Left side: System status & quick actions */}
      <div className="flex items-center gap-2 xl:gap-2.5 shrink-0">
        {/* Offline Badge */}
        <div
          data-testid="topbar-offline-badge"
          className="app-nav-badge-offline hidden xl:inline-flex items-center gap-1.5 h-9 px-3 rounded-[10px] border text-[11px] leading-none font-bold whitespace-nowrap shrink-0"
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
          <span>محفوظ محلياً ومؤمن</span>
        </div>

        {/* Live Clock */}
        <div
          data-testid="topbar-clock"
          className="app-nav-clock hidden xl:inline-flex items-center gap-1.5 h-9 px-3 rounded-[10px] border text-xs leading-none font-mono tabular-nums whitespace-nowrap shrink-0"
        >
          <Clock className="app-nav-accent-icon w-3.5 h-3.5 shrink-0" strokeWidth={1.9} />
          <span>{timeStr}</span>
        </div>

        {/* Notification Bell */}
        <NotificationBell
          updateAvailable={updateAvailable}
          updateVersion={updateVersion}
          updateMandatory={updateMandatory}
          onOpenUpdate={onOpenUpdate}
        />

        {/* Theme Toggle Button */}
        <div className="relative group/theme flex items-center h-9 shrink-0">
          <motion.button
            type="button"
            onClick={onToggleTheme}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.93 }}
            transition={{ duration: 0.12 }}
            data-testid="topbar-theme-toggle"
            className="app-nav-control w-9 h-9 rounded-[10px] border transition-colors duration-200 flex items-center justify-center cursor-pointer overflow-hidden shrink-0"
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
                  <Sun className="app-nav-accent-icon w-4 h-4" strokeWidth={1.9} />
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
                  <Moon className="app-nav-accent-icon w-4 h-4" strokeWidth={1.9} />
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>

          {/* Tooltip on hover */}
          <div className="app-nav-tooltip absolute top-full left-0 mt-2 px-2.5 py-1 border text-[11px] font-bold rounded-lg shadow-lg whitespace-nowrap z-50 pointer-events-none opacity-0 translate-y-1 group-hover/theme:opacity-100 group-hover/theme:translate-y-0 transition-[opacity,transform] duration-150">
            {theme === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
            <div className="app-nav-tooltip-arrow absolute -top-1 left-3.5 w-2 h-2 border-t border-l rotate-45" />
          </div>
        </div>

        {/* Current User & Account Settings */}
        {currentUser && (
          <div className="app-nav-divider-r flex items-center gap-2 pr-2.5 sm:pr-3 mr-0.5 shrink-0">
            <motion.button
              type="button"
              onClick={onOpenAccountSettings}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              transition={{ duration: 0.12 }}
              data-testid="topbar-user-button"
              className="app-nav-control h-9 inline-flex items-center gap-2 px-2.5 rounded-[10px] border transition-colors cursor-pointer text-xs leading-none font-bold shrink-0"
              title="إعدادات الحساب وتغيير كلمة المرور"
            >
              <div className="app-nav-user-avatar w-5 h-5 rounded-md flex items-center justify-center font-bold text-[10px] shrink-0">
                <User className="w-3.5 h-3.5" strokeWidth={2} />
              </div>
              <span className="app-nav-heading hidden sm:inline max-w-[90px] xl:max-w-[110px] truncate leading-none">{currentUser.username}</span>
              <span
                className={`text-[10px] leading-none px-1.5 py-1 rounded-md font-bold hidden xl:inline-flex items-center border whitespace-nowrap shrink-0 ${
                  currentUser.role === 'admin' ? 'app-nav-role-admin' : 'app-nav-role-viewer'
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
              data-testid="topbar-logout-button"
              className="app-nav-logout-btn w-9 h-9 rounded-[10px] border transition-colors flex items-center justify-center cursor-pointer shrink-0"
              title="تسجيل الخروج من النظام"
              aria-label="تسجيل الخروج"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.9} />
            </motion.button>
          </div>
        )}
      </div>
    </header>
  );
});
