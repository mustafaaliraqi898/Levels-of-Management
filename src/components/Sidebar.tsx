import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ActiveTab, AppSettings } from '../types';
import { EASE_OUT_EXPO, SPRING_SNAPPY } from '../motion/tokens';
import {
  LayoutDashboard,
  Calendar,
  Layers,
  Users,
  BookOpen,
  UserCog,
  FileSpreadsheet,
  GraduationCap,
  Printer,
  Database,
  Settings,
  School,
  ChevronRight,
  ChevronLeft,
  PanelRightClose,
  PanelRightOpen,
  ShieldCheck,
  Award,
  Sparkles,
  TrendingUp,
  User,
  LogOut,
  IdCard,
  History,
  BarChart3,
  GitCompare,
  ClipboardList,
} from 'lucide-react';
import { formatNumeralString, getActiveNumeralStyle } from '../utils/numberFormat';
import { SchoolLogo } from './Common/SchoolLogo';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  settings: AppSettings;
  currentYearName?: string;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  currentUser?: { id: string; username: string; role: 'admin' | 'user' | 'teacher' };
  onOpenAccountSettings?: () => void;
  onLogout?: () => void;
  theme?: 'dark' | 'light';
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  settings,
  currentYearName,
  isMobileOpen,
  onCloseMobile,
  isCollapsed,
  onToggleCollapse,
  currentUser,
  onOpenAccountSettings,
  onLogout,
  theme: _theme,
}) => {
  interface MenuItemConfig {
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }

  interface MenuGroupConfig {
    id: string;
    title: string;
    items: MenuItemConfig[];
  }

  const menuGroups: MenuGroupConfig[] = [
    {
      id: 'main',
      title: 'الرئيسية',
      items: [
        { id: 'dashboard', label: 'لوحة التحكم', icon: LayoutDashboard },
      ],
    },
    {
      id: 'school_management',
      title: 'إدارة المدرسة',
      items: [
        { id: 'years', label: 'إدارة الأعوام الدراسية', icon: Calendar },
        { id: 'classes', label: 'إدارة الصفوف والشعب', icon: Layers },
        { id: 'students', label: 'إدارة الطلاب', icon: Users },
        { id: 'subjects', label: 'إدارة المواد الدراسية', icon: BookOpen },
        { id: 'teachers_management', label: 'إدارة حسابات المدرسين', icon: UserCog },
      ],
    },
    {
      id: 'grades_results',
      title: 'الدرجات والنتائج',
      items: [
        { id: 'grade_entry', label: 'إدخال الدرجات', icon: FileSpreadsheet },
        { id: 'decision_marks', label: 'إضافة درجات القرار', icon: ShieldCheck },
        { id: 'results', label: 'عرض النتائج', icon: GraduationCap },
        { id: 'subject_pass_rates', label: 'نسب النجاح حسب المادة والصف', icon: BarChart3 },
        { id: 'term_comparison', label: 'مقارنة نسب النجاح بين الفصول', icon: GitCompare },
      ],
    },
    {
      id: 'reports_cards',
      title: 'التقارير والبطاقات',
      items: [
        { id: 'exemption', label: 'الإعفاء العام والفردي', icon: Award },
        { id: 'exemption_prediction', label: 'التنبؤ بالإعفاء العام', icon: TrendingUp },
        { id: 'reports', label: 'التقارير والطباعة', icon: Printer },
        { id: 'admin_grade_card', label: 'بطاقة درجات الإدارة', icon: IdCard },
        { id: 'teacher_grade_record', label: 'سجل درجات المدرسين', icon: ClipboardList },
        { id: 'certificate_template', label: 'ضبط قالب الشهادات', icon: Sparkles },
      ],
    },
    {
      id: 'student_affairs',
      title: 'شؤون الطلبة',
      items: [
        { id: 'ministerial_eligibility', label: 'أهلية الدخول للامتحان الوزاري', icon: ShieldCheck },
        { id: 'student_promotion', label: 'ترحيل الطلاب', icon: GraduationCap },
      ],
    },
    {
      id: 'system_security',
      title: 'النظام والحماية',
      items: [
        { id: 'activity_logs', label: 'سجلات النظام', icon: History },
        { id: 'backup', label: 'النسخ الاحتياطي واستعادة البيانات', icon: Database },
        { id: 'settings', label: 'الإعدادات', icon: Settings },
      ],
    },
  ];

  const visibleMenuGroups = menuGroups
    .map((group) => ({
      ...group,
      items:
        currentUser?.role === 'admin'
          ? group.items
          : group.items.filter((item) => item.id !== 'teachers_management'),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <>
      {/* Mobile Backdrop */}
      <AnimatePresence>
        {isMobileOpen && (
          <motion.div
            key="sidebar-mobile-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="no-print fixed inset-0 z-40 bg-[#111C2A]/70 dark:bg-black/80 backdrop-blur-xs md:hidden"
            onClick={onCloseMobile}
          />
        )}
      </AnimatePresence>

      <aside
        className={`no-print fixed top-0 right-0 z-50 h-dvh bg-[#F4F6FA] dark:bg-[#000000] border-l border-[#DCE3ED] dark:border-[#242424] flex flex-col justify-between transition-[width,transform,box-shadow] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] md:translate-x-0 select-none ${
          isMobileOpen
            ? 'translate-x-0 shadow-2xl w-72'
            : isCollapsed
            ? 'w-20 translate-x-full md:translate-x-0'
            : 'w-72 translate-x-full md:translate-x-0'
        }`}
      >
        {/* Top Header & Brand */}
        <div className="p-3 border-b border-[#DCE3ED] dark:border-[#242424] flex flex-col gap-2">
          {/* Header Row: School Brand & Collapse Toggle */}
          <div className={`flex items-center ${isCollapsed ? 'flex-col justify-center gap-2.5' : 'justify-between gap-2'}`}>
            <div className={`flex items-center gap-2.5 overflow-hidden ${isCollapsed ? 'justify-center' : 'min-w-0 flex-1'}`}>
              <motion.div
                whileHover={{ scale: 1.04 }}
                transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                className="shrink-0"
                title={settings.schoolName}
              >
                <SchoolLogo
                  logoUrl={settings.schoolLogo}
                  schoolName={settings.schoolName}
                  size="custom"
                  className={`${
                    isCollapsed ? 'w-10 h-10' : 'w-11 h-11'
                  } rounded-xl overflow-hidden bg-white dark:bg-white/95 border border-[#DCE3ED] dark:border-[#242424] p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none`}
                  fallbackIcon={
                    <div
                      className={`${
                        isCollapsed ? 'w-10 h-10' : 'w-11 h-11'
                      } rounded-xl bg-[#3156C9] dark:bg-[#00D878]/15 dark:border dark:border-[#00D878]/35 flex items-center justify-center text-white dark:text-[#00D878] font-black shadow-sm shadow-[#3156C9]/25 dark:shadow-none shrink-0`}
                      aria-label={settings.schoolName || 'شعار المدرسة'}
                    >
                      <School className="w-5 h-5" />
                    </div>
                  }
                />
              </motion.div>

              {!isCollapsed && (
                <div className="flex flex-col overflow-hidden min-w-0">
                  <h2
                    className="font-black text-sm tracking-tight truncate text-[#1E293B] dark:text-[#FFFFFF]"
                    title={settings.schoolName}
                  >
                    {settings.schoolName}
                  </h2>
                  <span className="text-[11px] truncate text-[#475569] dark:text-[#A3A3A3]">
                    نظام الدرجات المكتبي
                  </span>
                </div>
              )}
            </div>

            {/* Desktop Collapse / Expand Toggle Button */}
            <motion.button
              type="button"
              onClick={onToggleCollapse}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.94 }}
              transition={{ duration: 0.12 }}
              className={`p-2 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] hover:border-[#2785F5] dark:hover:border-[#00D878]/60 text-[#475569] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] transition-colors cursor-pointer hidden md:flex items-center justify-center shrink-0 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none ${
                isCollapsed ? 'w-10 h-10' : ''
              }`}
              title={isCollapsed ? 'توسيع القائمة الجانبية' : 'تصغير القائمة الجانبية (أيقونات فقط)'}
              aria-label={isCollapsed ? 'توسيع القائمة الجانبية' : 'تصغير القائمة الجانبية'}
            >
              {isCollapsed ? (
                <PanelRightOpen className="w-5 h-5 text-[#2563EB] dark:text-[#00D878]" />
              ) : (
                <PanelRightClose className="w-4 h-4" />
              )}
            </motion.button>
          </div>

          {/* Academic Year Card */}
          {!isCollapsed && (
            <div
              dir="rtl"
              data-testid="sidebar-academic-year-card"
              className="mt-1 flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none"
              aria-label="العام الدراسي الحالي"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[#EBF2FE] dark:bg-[#00D878]/12 border border-[#3B82F6]/20 dark:border-[#00D878]/30 flex items-center justify-center shrink-0 text-[#3156C9] dark:text-[#00D878]">
                  <Calendar className="w-3.5 h-3.5" />
                </div>
                <span className="text-[11px] font-semibold text-[#475569] dark:text-[#A3A3A3] truncate">
                  العام الدراسي
                </span>
              </div>
              <span
                dir="ltr"
                data-testid="sidebar-academic-year-value"
                className="text-sm font-black font-mono tabular-nums tracking-tight text-[#1E40AF] dark:text-[#00D878] bg-[#EBF2FE]/70 dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] px-2.5 py-0.5 rounded-lg shrink-0"
              >
                {formatNumeralString(currentYearName || '2026–2027', settings.numeralStyle ?? getActiveNumeralStyle())}
              </span>
            </div>
          )}
        </div>

        {/* Navigation Menu Grouped in Independent Containers */}
        <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-2.5 overflow-x-hidden">
          {visibleMenuGroups.map((group) => (
            <div
              key={group.id}
              className={`rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:shadow-none ${
                isCollapsed ? 'p-1 space-y-1' : 'p-1.5 space-y-1'
              }`}
              aria-label={group.title}
            >
              {!isCollapsed && (
                <div className="px-2.5 pt-1 pb-1 text-[11px] font-bold text-[#475569] dark:text-[#A3A3A3]">
                  {group.title}
                </div>
              )}

              <div className="space-y-1">
                {group.items.map((item) => {
                  const isActive = activeTab === item.id;
                  const Icon = item.icon;

                  return (
                    <div key={item.id} className="relative group">
                      <motion.button
                        type="button"
                        onClick={() => {
                          onSelectTab(item.id);
                          if (onCloseMobile) onCloseMobile();
                        }}
                        whileHover={{
                          x: isCollapsed ? 0 : -3,
                          scale: isCollapsed ? 1.04 : 1,
                        }}
                        whileTap={{ scale: 0.975 }}
                        transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                        className={`relative w-full flex items-center rounded-xl text-xs font-bold transition-colors duration-150 cursor-pointer ${
                          isCollapsed
                            ? 'justify-center p-2.5 h-11'
                            : 'justify-between px-3 py-2.5'
                        } ${
                          isActive
                            ? 'text-[#1E3A8A] dark:text-[#FFFFFF]'
                            : 'text-[#334155] dark:text-[#A3A3A3] hover:bg-[#F1F5F9] dark:hover:bg-[#151515] hover:text-[#0F172A] dark:hover:text-[#FFFFFF]'
                        }`}
                        aria-label={item.label}
                      >
                        {isActive && !isCollapsed && (
                          <>
                            <motion.span
                              layoutId="sidebar-active-pill"
                              transition={SPRING_SNAPPY}
                              className="absolute inset-0 rounded-xl bg-[#EBF2FE] dark:bg-[#151515] border border-[#3B82F6]/30 dark:border-[#00D878]/35 shadow-xs pointer-events-none"
                            />
                            <motion.span
                              layoutId="sidebar-active-bar"
                              transition={SPRING_SNAPPY}
                              className="absolute right-1 top-2 bottom-2 w-1 rounded-full bg-[#2563EB] dark:bg-[#00D878] pointer-events-none"
                            />
                          </>
                        )}

                        {isActive && isCollapsed && (
                          <motion.span
                            layoutId="sidebar-collapsed-pill"
                            transition={SPRING_SNAPPY}
                            className="absolute inset-0 rounded-xl bg-[#EBF2FE] dark:bg-[#151515] border border-[#3B82F6]/30 dark:border-[#00D878]/35 shadow-xs pointer-events-none"
                          />
                        )}

                        <div className={`relative z-10 flex items-center ${isCollapsed ? 'justify-center' : 'gap-3 pr-1'}`}>
                          <Icon
                            className={`w-5 h-5 shrink-0 transition-[color,transform] duration-150 group-hover:scale-110 ${
                              isActive
                                ? 'text-[#1D4ED8] dark:text-[#00D878]'
                                : 'text-[#475569] dark:text-[#A3A3A3] group-hover:text-[#1E293B] dark:group-hover:text-[#FFFFFF]'
                            }`}
                          />
                          {!isCollapsed && <span className="tracking-wide truncate">{item.label}</span>}
                        </div>

                        {/* Indicator Dot for Collapsed Active Item */}
                        {isCollapsed && isActive && (
                          <motion.span
                            layoutId="sidebar-collapsed-dot"
                            transition={SPRING_SNAPPY}
                            className="absolute top-1.5 left-1.5 w-2 h-2 rounded-full ring-2 bg-[#2563EB] dark:bg-[#00D878] ring-white dark:ring-[#0D0D0D] z-10 pointer-events-none"
                          />
                        )}
                      </motion.button>

                      {/* Floating Tooltip in Collapsed Mode */}
                      {isCollapsed && (
                        <div className="hidden md:flex absolute right-full top-1/2 -translate-y-1/2 mr-3 px-3 py-1.5 border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-bold rounded-lg shadow-xl whitespace-nowrap z-50 pointer-events-none opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-[opacity,transform] duration-150 items-center gap-2">
                          <span>{item.label}</span>
                          <div className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-3 h-3 border-t border-r rotate-45 bg-white dark:bg-[#0D0D0D] border-[#DCE3ED] dark:border-[#242424]" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Current User Card */}
        {currentUser && (
          <div className="p-3 border-t border-[#DCE3ED] dark:border-[#242424] bg-[#EDF1F7]/65 dark:bg-[#080808]">
            {!isCollapsed ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 bg-[#3156C9]/12 dark:bg-[#00D878]/12 text-[#1E40AF] dark:text-[#00D878]">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-bold truncate text-[#1E293B] dark:text-[#FFFFFF]">{currentUser.username}</span>
                      <span className="text-[10px] text-[#475569] dark:text-[#A3A3A3]">
                        {currentUser.role === 'admin' ? 'مدير النظام' : 'مستخدم عادي'}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded font-bold border ${
                      currentUser.role === 'admin'
                        ? 'bg-[#EBF2FE] dark:bg-[#00D878]/12 text-[#1E40AF] dark:text-[#00D878] border-[#3B82F6]/30 dark:border-[#00D878]/30'
                        : 'bg-[#A78BFA]/15 dark:bg-[#151515] text-[#6D28D9] dark:text-[#A3A3A3] border-[#A78BFA]/30 dark:border-[#242424]'
                    }`}
                  >
                    {currentUser.role === 'admin' ? 'مدير كامل' : 'معاينة فقط'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 pt-1">
                  <motion.button
                    type="button"
                    onClick={onOpenAccountSettings}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.96 }}
                    transition={{ duration: 0.12 }}
                    className="flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold text-center cursor-pointer transition-colors bg-white hover:bg-[#E2E8F0]/70 text-[#1E293B] dark:bg-[#0D0D0D] dark:hover:bg-[#151515] dark:text-[#FFFFFF] border border-[#DCE3ED] dark:border-[#242424]"
                  >
                    حسابي
                  </motion.button>
                  <motion.button
                    type="button"
                    onClick={onLogout}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.96 }}
                    transition={{ duration: 0.12 }}
                    className="py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors bg-[#E35D6A]/10 hover:bg-[#E35D6A]/20 text-[#B91C1C] dark:text-[#FCA5A5] border border-[#E35D6A]/25"
                    title="تسجيل الخروج"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>خروج</span>
                  </motion.button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-1 group relative">
                <motion.button
                  type="button"
                  onClick={onOpenAccountSettings}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  transition={{ duration: 0.12 }}
                  className="w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer transition-colors bg-white hover:bg-[#E2E8F0]/70 text-[#1E40AF] dark:bg-[#0D0D0D] dark:hover:bg-[#151515] dark:text-[#00D878] border border-[#DCE3ED] dark:border-[#242424]"
                  title="حسابي"
                >
                  <User className="w-4 h-4" />
                </motion.button>

                {/* Collapsed Tooltip */}
                <div className="hidden md:flex flex-col absolute right-full bottom-0 mr-3 p-2.5 border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] rounded-xl shadow-xl z-50 pointer-events-none opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-[opacity,transform] duration-150 gap-1.5 min-w-[130px]">
                  <span className="font-bold text-xs">{currentUser.username}</span>
                  <span className="text-[10px] text-[#475569] dark:text-[#A3A3A3]">
                    {currentUser.role === 'admin' ? 'مدير النظام' : 'مستخدم عادي'}
                  </span>
                  <div className="text-[10px] text-[#1E40AF] dark:text-[#00D878]">انقر لفتح حسابي</div>
                  <div className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-3 h-3 border-t border-r rotate-45 bg-white dark:bg-[#0D0D0D] border-[#DCE3ED] dark:border-[#242424]" />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-[#DCE3ED] dark:border-[#242424] bg-[#EDF1F7]/85 dark:bg-[#0D0D0D]">
          {!isCollapsed ? (
            <div className="flex flex-col gap-1 text-center select-none" dir="rtl">
              <div className="flex items-center justify-center gap-1.5 text-xs">
                <span className="text-[#475569] dark:text-[#A3A3A3]">فكرة وإشراف</span>
                <span className="text-[10px] leading-none select-none text-[#2563EB] dark:text-[#00D878]">◆</span>
                <span className="font-bold text-[#1E40AF] dark:text-[#00D878]">الأستاذ مصطفى</span>
              </div>

              <div className="flex items-center justify-center gap-1.5 text-[11px]">
                <span className="font-medium text-[#1E293B] dark:text-[#FFFFFF]">مدرس الرياضيات</span>
                <span className="text-[10px] leading-none select-none text-[#2563EB] dark:text-[#00D878]">◆</span>
                <span className="text-[#475569] dark:text-[#A3A3A3]">إعدادية داقوق للبنين</span>
              </div>

              <div className="border-t border-[#DCE3ED] dark:border-[#242424] my-1.5" />

              <div className="flex items-center justify-between text-[10px] px-0.5">
                <span className="text-[#475569] dark:text-[#A3A3A3]">
                  جميع الحقوق محفوظة © 2026
                </span>
                <span className="font-mono font-medium text-[#475569] dark:text-[#A3A3A3]">
                  v{__APP_VERSION__}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-1 group relative">
              <span className="font-mono text-[10px] text-[#475569] dark:text-[#A3A3A3] font-medium">v{__APP_VERSION__}</span>
              <div className="hidden md:flex flex-col absolute right-full bottom-0 mr-3 p-2.5 border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] rounded-xl shadow-xl z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 gap-1 min-w-[210px] text-center" dir="rtl">
                <div className="flex items-center justify-center gap-1.5 text-xs whitespace-nowrap">
                  <span className="text-[#475569] dark:text-[#A3A3A3]">فكرة وإشراف</span>
                  <span className="text-[9px] leading-none select-none text-[#2563EB] dark:text-[#00D878]">◆</span>
                  <span className="font-bold text-[#1E40AF] dark:text-[#00D878]">الأستاذ مصطفى</span>
                </div>
                <div className="flex items-center justify-center gap-1.5 text-[11px] whitespace-nowrap">
                  <span className="font-medium text-[#1E293B] dark:text-[#FFFFFF]">مدرس الرياضيات</span>
                  <span className="text-[9px] leading-none select-none text-[#2563EB] dark:text-[#00D878]">◆</span>
                  <span className="text-[#475569] dark:text-[#A3A3A3]">إعدادية داقوق للبنين</span>
                </div>
                <div className="border-t border-[#DCE3ED] dark:border-[#242424] my-1" />
                <div className="flex items-center justify-between text-[9px] text-[#475569] dark:text-[#A3A3A3] gap-2">
                  <span>جميع الحقوق محفوظة © 2026</span>
                  <span className="font-mono">v{__APP_VERSION__}</span>
                </div>
                <div className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-3 h-3 border-t border-r rotate-45 bg-white dark:bg-[#0D0D0D] border-[#DCE3ED] dark:border-[#242424]" />
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
