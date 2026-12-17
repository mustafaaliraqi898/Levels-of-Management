import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import {
  ActivityActionType,
  ActivityLogPageResult,
  ActivityLogPageSize,
  SystemActivityLog,
  UserAccount,
} from '../../types';
import {
  ACTIVITY_ACTION_LABELS,
  ACTIVITY_SECTION_LABELS,
} from '../../services/activityLogger';
import { db } from '../../services/storage';
import {
  ActivityLogDetailModal,
  formatExactArabicDateTime,
} from './ActivityLogDetailModal';
import {
  History,
  PlusCircle,
  Edit3,
  Trash2,
  Search,
  Filter,
  RotateCcw,
  Eye,
  Lock,
  User,
  Calendar,
  ChevronRight,
  ChevronLeft,
  ShieldCheck,
  Inbox,
  Loader2,
} from 'lucide-react';

interface SystemActivityLogsViewProps {
  users?: UserAccount[];
  refreshTrigger?: number;
}

const ACTION_VISUALS: Record<
  ActivityActionType,
  {
    badgeBg: string;
    badgeBorder: string;
    badgeText: string;
    saBadge: 'success' | 'warning' | 'danger';
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  create: {
    badgeBg: 'bg-emerald-50 dark:bg-[#00D878]/10',
    badgeBorder: 'border-emerald-200 dark:border-[#00D878]/30',
    badgeText: 'text-emerald-700 dark:text-[#00D878]',
    saBadge: 'success',
    Icon: PlusCircle,
  },
  update: {
    badgeBg: 'bg-amber-50 dark:bg-[#D69B42]/10',
    badgeBorder: 'border-amber-200 dark:border-[#D69B42]/30',
    badgeText: 'text-amber-700 dark:text-[#D69B42]',
    saBadge: 'warning',
    Icon: Edit3,
  },
  delete: {
    badgeBg: 'bg-rose-50 dark:bg-[#E35D6A]/10',
    badgeBorder: 'border-rose-200 dark:border-[#E35D6A]/30',
    badgeText: 'text-rose-700 dark:text-[#E35D6A]',
    saBadge: 'danger',
    Icon: Trash2,
  },
};

const PAGE_SIZE_OPTIONS: ActivityLogPageSize[] = [20, 50, 100];

const SECTION_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'students', label: ACTIVITY_SECTION_LABELS.students },
  { value: 'classes_group', label: 'إدارة الصفوف والشعب' },
  { value: 'subjects', label: ACTIVITY_SECTION_LABELS.subjects },
  { value: 'grades', label: ACTIVITY_SECTION_LABELS.grades },
  { value: 'decision_marks', label: ACTIVITY_SECTION_LABELS.decision_marks },
  { value: 'ministerial_eligibility', label: ACTIVITY_SECTION_LABELS.ministerial_eligibility },
  { value: 'exemption', label: ACTIVITY_SECTION_LABELS.exemption },
  { value: 'academic_years', label: ACTIVITY_SECTION_LABELS.academic_years },
  { value: 'student_promotion', label: ACTIVITY_SECTION_LABELS.student_promotion },
  { value: 'templates', label: ACTIVITY_SECTION_LABELS.templates },
  { value: 'users', label: ACTIVITY_SECTION_LABELS.users },
  { value: 'settings', label: ACTIVITY_SECTION_LABELS.settings },
  { value: 'backup', label: ACTIVITY_SECTION_LABELS.backup },
];

export function buildPaginationPages(
  currentPage: number,
  totalPages: number
): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) {
    pages.push('ellipsis');
  }
  for (let p = left; p <= right; p++) {
    pages.push(p);
  }
  if (right < totalPages - 1) {
    pages.push('ellipsis');
  }
  pages.push(totalPages);
  return pages;
}

const EMPTY_PAGE_RESULT: ActivityLogPageResult = {
  items: [],
  totalFiltered: 0,
  page: 1,
  pageSize: 20,
  totalPages: 1,
  stats: {
    total: 0,
    createCount: 0,
    updateCount: 0,
    deleteCount: 0,
  },
  actors: [],
};

export const SystemActivityLogsView: React.FC<SystemActivityLogsViewProps> = ({
  users = [],
  refreshTrigger = 0,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [actorFilter, setActorFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState<'all' | ActivityActionType>('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<ActivityLogPageSize>(20);
  const [pageResult, setPageResult] = useState<ActivityLogPageResult>(EMPTY_PAGE_RESULT);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [selectedLog, setSelectedLog] = useState<SystemActivityLog | null>(null);

  const requestSeqRef = useRef(0);

  // Debounce search input slightly while immediately resetting page to 1
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 180);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchPage = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setIsLoading(true);
    try {
      const result = await db.queryActivityLogs({
        page: currentPage,
        pageSize,
        search: debouncedSearch,
        actorUsername: actorFilter,
        actionType: actionFilter,
        sectionKey: sectionFilter,
        dateFrom,
        dateTo,
      });
      if (seq === requestSeqRef.current) {
        setPageResult(result);
        if (result.page !== currentPage) {
          setCurrentPage(result.page);
        }
      }
    } catch (err) {
      console.error('Failed to query activity logs:', err);
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [
    currentPage,
    pageSize,
    debouncedSearch,
    actorFilter,
    actionFilter,
    sectionFilter,
    dateFrom,
    dateTo,
    refreshTrigger,
  ]);

  useEffect(() => {
    fetchPage();
  }, [fetchPage]);

  // Handlers that guarantee automatic return to Page 1 whenever search, filters, or pageSize change
  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    setCurrentPage(1);
  };

  const handleActorChange = (value: string) => {
    setActorFilter(value);
    setCurrentPage(1);
  };

  const handleActionChange = (value: 'all' | ActivityActionType) => {
    setActionFilter(value);
    setCurrentPage(1);
  };

  const handleSectionChange = (value: string) => {
    setSectionFilter(value);
    setCurrentPage(1);
  };

  const handleDateFromChange = (value: string) => {
    setDateFrom(value);
    setCurrentPage(1);
  };

  const handleDateToChange = (value: string) => {
    setDateTo(value);
    setCurrentPage(1);
  };

  const handlePageSizeChange = (newSize: ActivityLogPageSize) => {
    setPageSize(newSize);
    setCurrentPage(1);
  };

  const actorOptions = useMemo(() => {
    const names = new Set<string>(pageResult.actors || []);
    users.forEach((u) => {
      if (u.username) names.add(u.username);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [users, pageResult.actors]);

  const hasActiveFilters =
    searchInput.trim() !== '' ||
    actorFilter !== 'all' ||
    actionFilter !== 'all' ||
    sectionFilter !== 'all' ||
    dateFrom !== '' ||
    dateTo !== '';

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setActorFilter('all');
    setActionFilter('all');
    setSectionFilter('all');
    setDateFrom('');
    setDateTo('');
    setCurrentPage(1);
  };

  const { items, totalFiltered, totalPages, stats } = pageResult;
  const safePage = Math.min(Math.max(1, currentPage), Math.max(1, totalPages));
  const startRow = totalFiltered === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endRow = Math.min(safePage * pageSize, totalFiltered);
  const paginationButtons = useMemo(
    () => buildPaginationPages(safePage, totalPages),
    [safePage, totalPages]
  );

  return (
    <div className="flex flex-col gap-5 pb-12" dir="rtl">
      {/* Header Banner */}
      <section data-sa-surface="banner" className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-5 sm:p-6 shadow-xs app-card-surface">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div data-sa-badge="blue" className="inline-flex items-center gap-2 rounded-lg border border-[#3156C9]/20 dark:border-[#00D878]/30 bg-[#3156C9]/8 dark:bg-[#00D878]/10 px-3 py-1 text-[11px] font-bold text-[#3156C9] dark:text-[#00D878] mb-2">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>سجل تدقيق موثوق للبيانات الفعلية</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-[#1E293B] dark:text-[#FFFFFF] flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-[#3156C9]/10 dark:bg-[#080808] text-[#3156C9] dark:text-[#00D878] border border-[#3156C9]/20 dark:border-[#242424]">
                <History className="w-5 h-5" />
              </span>
              <span>سجلات النظام ومتابعة التغييرات</span>
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#A3A3A3] mt-1.5">
              يعرض هذا القسم ملخص عمليات الإضافة والتعديل والحذف مع تحميل الصفحات مباشرة من قاعدة البيانات.
            </p>
          </div>

          <div data-sa-badge="success" className="flex items-center gap-2 self-start md:self-center rounded-xl border border-emerald-200 dark:border-[#00D878]/30 bg-emerald-50/80 dark:bg-[#00D878]/10 px-3.5 py-2 text-xs font-bold text-emerald-700 dark:text-[#00D878] shrink-0">
            <Lock className="w-4 h-4 shrink-0" />
            <span>سجل للقراءة فقط (محمي ضد التعديل أو الحذف)</span>
          </div>
        </div>
      </section>

      {/* Summary KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div data-sa-stat="blue" className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-gradient-to-br from-[#F4F7FF] to-white dark:bg-none dark:bg-[#0D0D0D] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
              إجمالي العمليات المسجلة
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#3156C9]/12 dark:bg-[#080808] dark:border dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center">
              <History className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-[#1E293B] dark:text-[#FFFFFF]">
            {stats.total}
          </div>
          <div className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-1">
            {hasActiveFilters
              ? `النتائج المطابقة: ${totalFiltered}`
              : 'كافة التغييرات المحفوظة'}
          </div>
        </div>

        <div data-sa-stat="emerald" className="rounded-2xl border border-emerald-200/80 dark:border-[#242424] bg-gradient-to-br from-emerald-50/80 to-white dark:bg-none dark:bg-[#0D0D0D] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-emerald-700 dark:text-[#00D878]">
              عمليات الإضافة
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 dark:bg-[#080808] dark:border dark:border-[#242424] text-emerald-600 dark:text-[#00D878] flex items-center justify-center">
              <PlusCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-emerald-800 dark:text-[#FFFFFF]">
            {stats.createCount}
          </div>
          <div className="text-[11px] text-emerald-700/75 dark:text-[#A3A3A3] mt-1">
            إضافة سجلات أو بيانات جديدة
          </div>
        </div>

        <div data-sa-stat="amber" className="rounded-2xl border border-amber-200/80 dark:border-[#242424] bg-gradient-to-br from-amber-50/80 to-white dark:bg-none dark:bg-[#0D0D0D] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-amber-700 dark:text-[#D69B42]">
              عمليات التعديل
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 dark:bg-[#080808] dark:border dark:border-[#242424] text-amber-600 dark:text-[#D69B42] flex items-center justify-center">
              <Edit3 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-amber-800 dark:text-[#FFFFFF]">
            {stats.updateCount}
          </div>
          <div className="text-[11px] text-amber-700/75 dark:text-[#A3A3A3] mt-1">
            تحديثات الدرجات والبيانات
          </div>
        </div>

        <div data-sa-stat="rose" className="rounded-2xl border border-rose-200/80 dark:border-[#242424] bg-gradient-to-br from-rose-50/80 to-white dark:bg-none dark:bg-[#0D0D0D] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-rose-700 dark:text-[#E35D6A]">
              عمليات الحذف
            </span>
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 dark:bg-[#080808] dark:border dark:border-[#242424] text-rose-600 dark:text-[#E35D6A] flex items-center justify-center">
              <Trash2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-rose-800 dark:text-[#FFFFFF]">
            {stats.deleteCount}
          </div>
          <div className="text-[11px] text-rose-700/75 dark:text-[#A3A3A3] mt-1">
            سجلات محفوظة حتى بعد الحذف
          </div>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section data-sa-surface="panel" className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-4 sm:p-5 shadow-xs space-y-3.5 app-card-surface">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF]">
            <Filter className="w-4 h-4 text-[#3156C9] dark:text-[#00D878]" />
            <span>البحث والتصفية المتقدمة</span>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F4F6FA] dark:bg-[#080808] hover:border-[#3156C9] dark:hover:border-[#00D878] hover:text-[#1E293B] px-3 py-1.5 text-xs font-bold text-[#475569] dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>مسح الفلاتر</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {/* Search */}
          <div className="sm:col-span-2 lg:col-span-2 xl:col-span-2">
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              بحث بالاسم أو الوصف أو المادة
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="ابحث باسم الطالب، المادة، الصف، أو الوصف..."
                className="w-full rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] pr-9 pl-3 py-2 text-xs font-medium text-[#1E293B] dark:text-[#FFFFFF] placeholder:text-[#94A3B8] dark:placeholder:text-[#A3A3A3]/70 focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
              />
            </div>
          </div>

          {/* Actor Filter */}
          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              المستخدم
            </label>
            <select
              value={actorFilter}
              onChange={(e) => handleActorChange(e.target.value)}
              className="w-full rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] px-3 py-2 text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
            >
              <option value="all">جميع المستخدمين</option>
              {actorOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          {/* Action Type Filter */}
          <div>
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              نوع العملية
            </label>
            <select
              value={actionFilter}
              onChange={(e) => handleActionChange(e.target.value as any)}
              className="w-full rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] px-3 py-2 text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
            >
              <option value="all">جميع العمليات</option>
              <option value="create">إضافة</option>
              <option value="update">تعديل</option>
              <option value="delete">حذف</option>
            </select>
          </div>

          {/* Section Filter */}
          <div className="lg:col-span-2 xl:col-span-1">
            <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
              القسم
            </label>
            <select
              value={sectionFilter}
              onChange={(e) => handleSectionChange(e.target.value)}
              className="w-full rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] px-3 py-2 text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
            >
              <option value="all">جميع الأقسام</option>
              {SECTION_FILTER_OPTIONS.map((sec) => (
                <option key={sec.value} value={sec.value}>
                  {sec.label}
                </option>
              ))}
            </select>
          </div>

          {/* Date Range */}
          <div className="sm:col-span-2 lg:col-span-2 xl:col-span-2 grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                من تاريخ
              </label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => handleDateFromChange(e.target.value)}
                className="w-full rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] px-2 py-2 text-[11px] font-mono text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] mb-1">
                إلى تاريخ
              </label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => handleDateToChange(e.target.value)}
                className="w-full rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] px-2 py-2 text-[11px] font-mono text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Compact Logs Table */}
      <section data-sa-surface="panel" className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] shadow-xs overflow-hidden app-card-surface">
        {isLoading && items.length === 0 ? (
          <div className="py-16 px-6 text-center flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-[#3156C9] dark:text-[#00D878]" />
            <p className="text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
              جارٍ تحميل سجلات النظام...
            </p>
          </div>
        ) : items.length === 0 ? (
          <div className="py-16 px-6 text-center flex flex-col items-center justify-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-[#F4F6FA] dark:bg-[#080808] border border-[#DCE3ED] dark:border-[#242424] flex items-center justify-center text-[#64748B] dark:text-[#A3A3A3]">
              <Inbox className="w-7 h-7" />
            </div>
            <h3 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">
              {hasActiveFilters
                ? 'لا توجد سجلات مطابقة لمعايير التصفية'
                : 'لا توجد عمليات تغيير مسجلة حتى الآن'}
            </h3>
            <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] max-w-md">
              {hasActiveFilters
                ? 'جرّب تعديل كلمات البحث أو نطاق التاريخ أو مسح الفلاتر لعرض السجلات.'
                : 'عند تنفيذ أي عملية إضافة أو تعديل أو حذف فعلية على البيانات، سيتم توثيقها هنا تلقائياً بشكل دائم.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black px-4 py-2 text-xs font-bold transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>إعادة تعيين الفلاتر</span>
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto relative">
              <table className={`w-full text-right border-collapse transition-opacity duration-150 ${isLoading ? 'opacity-65' : 'opacity-100'}`}>
                <thead>
                  <tr className="bg-[#F4F6FA] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] text-[11px] font-bold text-[#475569] dark:text-[#FFFFFF]">
                    <th className="py-3 px-4 w-28 whitespace-nowrap">نوع العملية</th>
                    <th className="py-3 px-4">اسم العنصر المتأثر</th>
                    <th className="py-3 px-4 w-44 whitespace-nowrap">القسم</th>
                    <th className="py-3 px-4 w-36 whitespace-nowrap">المستخدم</th>
                    <th className="py-3 px-4 w-48 whitespace-nowrap">التاريخ والوقت</th>
                    <th className="py-3 px-4 w-32 text-center whitespace-nowrap">عرض التفاصيل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424]">
                  {items.map((log) => {
                    const visual = ACTION_VISUALS[log.actionType] || ACTION_VISUALS.update;
                    const ActionIcon = visual.Icon;
                    const dt = formatExactArabicDateTime(log.timestamp);

                    return (
                      <tr
                        key={log.id}
                        onClick={() => setSelectedLog(log)}
                        data-sa-row-hover="true"
                        className="h-13 hover:bg-[#F8FAFF] dark:hover:bg-[#151515] transition-colors cursor-pointer group"
                      >
                        <td className="py-2.5 px-4 whitespace-nowrap align-middle">
                          <span
                            data-sa-badge={visual.saBadge}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${visual.badgeBg} ${visual.badgeBorder} ${visual.badgeText}`}
                          >
                            <ActionIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>{ACTIVITY_ACTION_LABELS[log.actionType]}</span>
                          </span>
                        </td>

                        <td className="py-2.5 px-4 align-middle max-w-[260px]">
                          <div
                            className="font-bold text-xs sm:text-sm text-[#1E293B] dark:text-[#FFFFFF] group-hover:text-[#3156C9] dark:group-hover:text-[#00D878] transition-colors truncate"
                            title={log.entityName}
                          >
                            {log.entityName}
                          </div>
                        </td>

                        <td className="py-2.5 px-4 whitespace-nowrap align-middle">
                          <span data-sa-badge="neutral" className="inline-flex items-center rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-[#F4F6FA] dark:bg-[#080808] px-2.5 py-1 text-[11px] font-bold text-[#334155] dark:text-[#A3A3A3]">
                            {log.sectionLabel}
                          </span>
                        </td>

                        <td className="py-2.5 px-4 whitespace-nowrap align-middle">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                            <User className="w-3.5 h-3.5 text-[#3156C9] dark:text-[#00D878] shrink-0" />
                            <span className="truncate max-w-[115px]" title={log.actorUsername}>
                              {log.actorUsername}
                            </span>
                          </div>
                        </td>

                        <td className="py-2.5 px-4 whitespace-nowrap align-middle">
                          <div className="flex items-center gap-1.5 text-[11px] text-[#475569] dark:text-[#A3A3A3]">
                            <Calendar className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A3A3A3] shrink-0" />
                            <span className="font-bold font-mono tabular-nums">
                              {dt.compactDateText}
                            </span>
                            {dt.timeText && (
                              <span className="font-mono tabular-nums text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                                • {dt.timeText}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-4 whitespace-nowrap align-middle text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedLog(log);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-[#F4F6FA] dark:bg-[#080808] hover:border-[#3156C9] dark:hover:border-[#00D878] hover:text-[#3156C9] dark:hover:text-[#00D878] px-3 py-1.5 text-[11px] font-bold text-[#475569] dark:text-[#A3A3A3] transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>عرض التفاصيل</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3.5 border-t border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#151515] flex flex-col lg:flex-row items-center justify-between gap-3 text-xs">
              {/* Count & Page Size Selector */}
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3">
                <div className="text-[#64748B] dark:text-[#A3A3A3] font-medium">
                  عرض{' '}
                  <span className="font-bold font-mono tabular-nums text-[#1E293B] dark:text-[#FFFFFF]">
                    {startRow}
                  </span>{' '}
                  –{' '}
                  <span className="font-bold font-mono tabular-nums text-[#1E293B] dark:text-[#FFFFFF]">
                    {endRow}
                  </span>{' '}
                  من أصل{' '}
                  <span className="font-bold font-mono tabular-nums text-[#1E293B] dark:text-[#FFFFFF]">
                    {totalFiltered}
                  </span>{' '}
                  سجل
                </div>

                <div className="flex items-center gap-2 border-r border-[#DCE3ED] dark:border-[#242424] pr-3">
                  <label
                    htmlFor="activity-page-size"
                    className="text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3]"
                  >
                    السجلات في الصفحة:
                  </label>
                  <select
                    id="activity-page-size"
                    value={pageSize}
                    onChange={(e) =>
                      handlePageSizeChange(Number(e.target.value) as ActivityLogPageSize)
                    }
                    className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] px-2.5 py-1 text-xs font-bold font-mono tabular-nums text-[#1E293B] dark:text-[#FFFFFF] focus:outline-none focus:border-[#3156C9] dark:focus:border-[#00D878] cursor-pointer"
                  >
                    {PAGE_SIZE_OPTIONS.map((sz) => (
                      <option key={sz} value={sz}>
                        {sz} سجلاً
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Page Navigation Controls */}
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1 || isLoading}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] hover:border-[#3156C9] dark:hover:border-[#00D878] hover:text-[#1E293B] px-2.5 py-1.5 font-bold text-[#475569] dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                  <span>السابق</span>
                </button>

                <div className="flex items-center gap-1">
                  {paginationButtons.map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span
                        key={`ellipsis-${idx}`}
                        className="px-2 py-1 text-[#64748B] dark:text-[#A3A3A3] font-bold select-none"
                      >
                        ...
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        disabled={isLoading}
                        onClick={() => setCurrentPage(item)}
                        aria-current={item === safePage ? 'page' : undefined}
                        className={`min-w-[32px] h-8 px-2 rounded-lg border text-xs font-bold font-mono tabular-nums transition-colors cursor-pointer disabled:cursor-not-allowed ${
                          item === safePage
                            ? 'bg-[#3156C9] border-[#3156C9] dark:bg-[#00D878] dark:border-[#00D878] text-white dark:text-black shadow-xs'
                            : 'bg-white dark:bg-[#080808] border-[#DCE3ED] dark:border-[#242424] text-[#475569] dark:text-[#A3A3A3] hover:border-[#3156C9] dark:hover:border-[#00D878] hover:text-[#3156C9] dark:hover:text-[#00D878]'
                        }`}
                      >
                        {item}
                      </button>
                    )
                  )}
                </div>

                <button
                  type="button"
                  disabled={safePage >= totalPages || isLoading}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] hover:border-[#3156C9] dark:hover:border-[#00D878] hover:text-[#1E293B] px-2.5 py-1.5 font-bold text-[#475569] dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <span>التالي</span>
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Full Details Modal */}
      <ActivityLogDetailModal
        log={selectedLog}
        onClose={() => setSelectedLog(null)}
      />
    </div>
  );
};
