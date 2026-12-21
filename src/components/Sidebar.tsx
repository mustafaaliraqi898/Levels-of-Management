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
  PanelRightClose,
  PanelRightOpen,
  ShieldCheck,
  Award,
  Sparkles,
  TrendingUp,
  IdCard,
  History,
  BarChart3,
  GitCompare,
  ClipboardList,
  Scissors,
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
  theme?: 'dark' | 'light';
}

export const Sidebar: React.FC<SidebarProps> = React.memo(({
  activeTab,
  onSelectTab,
  settings,
  currentYearName,
  isMobileOpen,
  onCloseMobile,
  isCollapsed,
  onToggleCollapse,
  currentUser,
  theme: _theme,
}) => {
  interface MenuItemConfig {
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }

  interface MenuGroupConfig {
    id: string;
    title: string;
    items: MenuItemConfig[];
  }

  const [collapsedTooltip, setCollapsedTooltip] = React.useState<{
    label: string;
    top: number;
    right: number;
  } | null>(null);

  React.useEffect(() => {
    if (!isCollapsed) {
      setCollapsedTooltip(null);
    }
  }, [isCollapsed]);

  const showCollapsedTooltip = (event: React.MouseEvent<HTMLElement> | React.FocusEvent<HTMLElement>, label: string) => {
    if (!isCollapsed || typeof window === 'undefined') return;
    const rect = event.currentTarget.getBoundingClientRect();
    setCollapsedTooltip({
      label,
      top: rect.top + rect.height / 2,
      right: Math.max(12, window.innerWidth - rect.left + 12),
    });
  };

  const hideCollapsedTooltip = () => {
    setCollapsedTooltip(null);
  };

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
        { id: 'exam_slips', label: 'القصاصات الامتحانية', icon: Scissors },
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
            className="no-print fixed inset-0 z-40 bg-slate-900/50 dark:bg-black/75 backdrop-blur-xs md:hidden"
            onClick={onCloseMobile}
          />
        )}
      </AnimatePresence>

      <aside
        data-collapsed={isCollapsed ? 'true' : 'false'}
        className={`app-nav-sidebar no-print fixed top-3 bottom-3 right-3 z-50 rounded-2xl border shadow-sm flex flex-col justify-between transition-[width,transform,box-shadow,background-color,border-color] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] md:translate-x-0 select-none ${
          isMobileOpen
            ? 'translate-x-0 shadow-2xl w-[min(18rem,calc(100vw-1.5rem))]'
            : isCollapsed
            ? 'w-20 translate-x-[calc(100%+1.5rem)] md:translate-x-0'
            : 'w-72 translate-x-[calc(100%+1.5rem)] md:translate-x-0'
        }`}
      >
        {/* Top Header & Brand */}
        <div
          className={`app-nav-divider-b rounded-t-2xl flex flex-col gap-2.5 ${
            isCollapsed ? 'px-2.5 pt-4 pb-3' : 'px-4 pt-4 pb-3.5'
          }`}
        >
          {/* Header Row: School Brand & Collapse Toggle */}
          <div className={`flex items-center ${isCollapsed ? 'flex-col justify-center gap-3' : 'justify-between gap-2.5'}`}>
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
                  className={`app-nav-logo-box ${
                    isCollapsed ? 'w-10 h-10' : 'w-11 h-11'
                  } rounded-xl overflow-hidden border p-1`}
                  fallbackIcon={
                    <div
                      className={`app-nav-brand-fallback ${
                        isCollapsed ? 'w-10 h-10' : 'w-11 h-11'
                      } rounded-xl flex items-center justify-center font-black shrink-0`}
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
                    className="app-nav-heading font-black text-sm tracking-tight truncate"
                    title={settings.schoolName}
                  >
                    {settings.schoolName}
                  </h2>
                  <span className="app-nav-subtext text-[11px] truncate">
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
              className={`app-nav-control p-2 rounded-xl border transition-colors cursor-pointer hidden md:flex items-center justify-center shrink-0 ${
                isCollapsed ? 'w-10 h-10' : 'w-9 h-9'
              }`}
              title={isCollapsed ? 'توسيع القائمة الجانبية' : 'تصغير القائمة الجانبية (أيقونات فقط)'}
              aria-label={isCollapsed ? 'توسيع القائمة الجانبية' : 'تصغير القائمة الجانبية'}
            >
              {isCollapsed ? (
                <PanelRightOpen className="app-nav-accent-icon w-[18px] h-[18px]" strokeWidth={1.85} />
              ) : (
                <PanelRightClose className="w-4 h-4" strokeWidth={1.85} />
              )}
            </motion.button>
          </div>

          {/* Academic Year Card */}
          {!isCollapsed && (
            <div
              dir="rtl"
              data-testid="sidebar-academic-year-card"
              className="app-nav-year-card mt-0.5 flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border"
              aria-label="العام الدراسي الحالي"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="app-nav-year-icon w-7 h-7 rounded-lg flex items-center justify-center shrink-0">
                  <Calendar className="w-3.5 h-3.5" strokeWidth={1.9} />
                </div>
                <span className="app-nav-subtext text-[11px] font-semibold truncate">
                  العام الدراسي
                </span>
              </div>
              <span
                dir="ltr"
                data-testid="sidebar-academic-year-value"
                className="app-nav-year-value text-sm font-black font-mono tabular-nums tracking-tight px-2.5 py-0.5 rounded-lg shrink-0"
              >
                {formatNumeralString(currentYearName || '2026–2027', settings.numeralStyle ?? getActiveNumeralStyle())}
              </span>
            </div>
          )}
        </div>

        {/* Navigation Menu Preserving Exact Original Groups & Order */}
        <nav
          onScroll={hideCollapsedTooltip}
          className={`app-nav-scroll flex-1 overflow-y-auto overflow-x-hidden ${
            isCollapsed ? 'px-2 py-3 space-y-2' : 'px-3 py-3 space-y-2.5'
          }`}
        >
          {visibleMenuGroups.map((group) => (
            <div
              key={group.id}
              data-sidebar-group={group.id}
              className={`app-nav-group first:pt-0 first:border-t-0 ${
                isCollapsed ? 'pt-2 space-y-1' : 'pt-2.5 space-y-1'
              }`}
              aria-label={group.title}
            >
              {!isCollapsed && (
                <div className="app-nav-group-title px-3 pb-1 text-[11px] font-bold">
                  {group.title}
                </div>
              )}

              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = activeTab === item.id;
                  const Icon = item.icon;

                  return (
                    <div key={item.id} className="relative group">
                      <motion.button
                        type="button"
                        onClick={() => {
                          hideCollapsedTooltip();
                          onSelectTab(item.id);
                          if (onCloseMobile) onCloseMobile();
                        }}
                        onMouseEnter={(e) => showCollapsedTooltip(e, item.label)}
                        onMouseLeave={hideCollapsedTooltip}
                        onFocus={(e) => showCollapsedTooltip(e, item.label)}
                        onBlur={hideCollapsedTooltip}
                        whileTap={{ scale: 0.985 }}
                        transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                        data-sidebar-item={item.id}
                        data-active={isActive ? 'true' : 'false'}
                        aria-current={isActive ? 'page' : undefined}
                        title={isCollapsed ? item.label : undefined}
                        className={`app-nav-item relative flex items-center rounded-xl text-[12.5px] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40 ${
                          isCollapsed
                            ? 'justify-center p-0 h-11 w-11 mx-auto'
                            : 'w-full justify-between px-3.5 py-2.5'
                        } ${isActive ? 'app-nav-item-active font-bold' : 'font-semibold'}`}
                        aria-label={item.label}
                      >
                        {isActive && !isCollapsed && (
                          <motion.span
                            layoutId="sidebar-active-pill"
                            transition={SPRING_SNAPPY}
                            className="app-nav-active-pill absolute inset-0 rounded-xl pointer-events-none"
                          />
                        )}

                        {isActive && isCollapsed && (
                          <motion.span
                            layoutId="sidebar-collapsed-pill"
                            transition={SPRING_SNAPPY}
                            className="app-nav-collapsed-pill absolute inset-0 rounded-xl pointer-events-none"
                          />
                        )}

                        <div className={`relative z-10 flex items-center min-w-0 ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
                          <Icon
                            className={`app-nav-item-icon w-[19px] h-[19px] shrink-0 transition-transform duration-150 ${
                              isCollapsed ? 'group-hover:scale-105' : ''
                            }`}
                            strokeWidth={isActive ? 2.1 : 1.75}
                          />
                          {!isCollapsed && <span className="truncate">{item.label}</span>}
                        </div>
                      </motion.button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Sidebar Footer */}
        <div
          className={`app-nav-divider-t rounded-b-2xl ${
            isCollapsed ? 'px-2 py-3' : 'px-4 py-3'
          }`}
        >
          {!isCollapsed ? (
            <div className="flex flex-col gap-1 text-center select-none" dir="rtl">
              <div className="flex items-center justify-center gap-1.5 text-xs">
                <span className="app-nav-subtext">فكرة وإشراف</span>
                <span className="app-nav-accent-text text-[10px] leading-none select-none">◆</span>
                <span className="app-nav-accent-text font-bold">الأستاذ مصطفى</span>
              </div>

              <div className="flex items-center justify-center gap-1.5 text-[11px]">
                <span className="app-nav-heading font-medium">مدرس الرياضيات</span>
                <span className="app-nav-accent-text text-[10px] leading-none select-none">◆</span>
                <span className="app-nav-subtext">إعدادية داقوق للبنين</span>
              </div>

              <div className="app-nav-divider-t my-1.5" />

              <div className="flex items-center justify-between text-[10px] px-0.5">
                <span className="app-nav-subtext">
                  جميع الحقوق محفوظة © 2026
                </span>
                <span className="app-nav-subtext font-mono tabular-nums font-medium">
                  v{__APP_VERSION__}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-0.5 group relative">
              <span className="app-nav-subtext font-mono tabular-nums text-[10px] font-medium">v{__APP_VERSION__}</span>
              <div
                className="app-nav-tooltip hidden md:flex flex-col absolute right-full bottom-0 mr-3.5 p-2.5 border rounded-xl shadow-lg z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 gap-1 min-w-[210px] text-center"
                dir="rtl"
              >
                <div className="flex items-center justify-center gap-1.5 text-xs whitespace-nowrap">
                  <span className="app-nav-subtext">فكرة وإشراف</span>
                  <span className="app-nav-accent-text text-[9px] leading-none select-none">◆</span>
                  <span className="app-nav-accent-text font-bold">الأستاذ مصطفى</span>
                </div>
                <div className="flex items-center justify-center gap-1.5 text-[11px] whitespace-nowrap">
                  <span className="app-nav-heading font-medium">مدرس الرياضيات</span>
                  <span className="app-nav-accent-text text-[9px] leading-none select-none">◆</span>
                  <span className="app-nav-subtext">إعدادية داقوق للبنين</span>
                </div>
                <div className="app-nav-divider-t my-1" />
                <div className="app-nav-subtext flex items-center justify-between text-[9px] gap-2">
                  <span>جميع الحقوق محفوظة © 2026</span>
                  <span className="font-mono tabular-nums">v{__APP_VERSION__}</span>
                </div>
                <div className="app-nav-tooltip-arrow absolute bottom-3 -right-1.5 w-2.5 h-2.5 border-t border-r rotate-45" />
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Viewport-Fixed Tooltip for Collapsed Nav Items (avoids scroll-container clipping) */}
      {isCollapsed && collapsedTooltip && (
        <div
          role="tooltip"
          style={{ top: collapsedTooltip.top, right: collapsedTooltip.right }}
          className="app-nav-tooltip no-print hidden md:flex fixed -translate-y-1/2 px-3 py-1.5 border text-xs font-bold rounded-xl shadow-lg whitespace-nowrap z-[60] pointer-events-none items-center"
        >
          <span>{collapsedTooltip.label}</span>
          <div className="app-nav-tooltip-arrow absolute top-1/2 -translate-y-1/2 -right-1.5 w-2.5 h-2.5 border-t border-r rotate-45" />
        </div>
      )}
    </>
  );
});
