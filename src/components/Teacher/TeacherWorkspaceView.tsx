import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  GraduationCap,
  KeyRound,
  LogOut,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  UserRound,
  X,
  Save,
  Layers3,
} from 'lucide-react';
import { AuthSession, TeacherWorkspaceAssignment, TeacherWorkspaceData } from '../../types';
import { AnimatePresence, motion } from 'motion/react';
import { MotionButton, MotionModal } from '../../motion/primitives';
import { EASE_OUT_EXPO, staggerContainerVariants, staggerItemVariants } from '../../motion/tokens';
import { formatDisplayNumber, formatNumeralString, getActiveNumeralStyle } from '../../utils/numberFormat';

interface Props {
  session: AuthSession;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onLogout: () => void;
  onSessionUpdated: (user: { username: string; fullName?: string }) => void;
}

const panelClass = 'rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] shadow-sm';
const fieldClass = 'w-full h-11 rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F4F6FA] dark:bg-[#080808] px-3 text-sm text-[#1E293B] dark:text-[#FFFFFF] outline-none focus:border-[#3156C9] dark:focus:border-[#00D878] focus:ring-2 focus:ring-[#3156C9]/10 dark:focus:ring-[#00D878]/20';

export const TeacherWorkspaceView: React.FC<Props> = ({
  session,
  theme,
  onToggleTheme,
  onLogout,
  onSessionUpdated,
}) => {
  const [workspace, setWorkspace] = useState<TeacherWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [yearFilter, setYearFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [fullName, setFullName] = useState(session.user.fullName || '');
  const [username, setUsername] = useState(session.user.username);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setLoadError('');
      try {
        if (!window.electronAPI?.teacher?.getWorkspace) {
          throw new Error('خدمة مساحة المدرس غير متاحة. يرجى تحديث التطبيق.');
        }
        const result = await window.electronAPI.teacher.getWorkspace();
        if (!active) return;
        setWorkspace(result);
        setFullName(result.teacher.fullName || '');
        setUsername(result.teacher.username);
        if (result.assignments.length > 0) {
          const current = result.assignments.find((item) => item.academicYearName) || result.assignments[0];
          setSelectedAssignmentId(current.id);
        }
      } catch (error) {
        if (!active) return;
        setLoadError(error instanceof Error ? error.message : 'تعذر تحميل التكليفات.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [session.user.id]);

  const assignments = workspace?.assignments || [];
  const years = useMemo(() => {
    const map = new Map<string, string>();
    assignments.forEach((item) => map.set(item.academicYearId, item.academicYearName));
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [assignments]);

  const visibleAssignments = useMemo(() => assignments.filter((item) => {
    const matchesYear = yearFilter === 'all' || item.academicYearId === yearFilter;
    const query = search.trim().toLocaleLowerCase();
    const matchesSearch = !query || [
      item.academicYearName,
      item.className,
      item.sectionName,
      item.subjectName,
    ].join(' ').toLocaleLowerCase().includes(query);
    return matchesYear && matchesSearch;
  }), [assignments, yearFilter, search]);

  const selectedAssignment = assignments.find((item) => item.id === selectedAssignmentId);
  const classCount = new Set(assignments.map((item) => item.classId)).size;
  const subjectCount = new Set(assignments.map((item) => item.subjectId)).size;
  const sectionCount = new Set(assignments.map((item) => item.classId + ':' + item.sectionId)).size;
  const displayName = workspace?.teacher.fullName || session.user.fullName || session.user.username;
  const initials = displayName.trim().slice(0, 1) || 'م';
  const numeralStyle = getActiveNumeralStyle();

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileError('');
    setProfileSuccess('');
    if (!fullName.trim() || username.trim().length < 3) {
      setProfileError('يرجى إدخال الاسم الكامل واسم مستخدم لا يقل عن 3 أحرف.');
      return;
    }
    if (newPassword || currentPassword || confirmPassword) {
      if (!currentPassword) {
        setProfileError('أدخل كلمة المرور الحالية لتأكيد تغيير كلمة المرور.');
        return;
      }
      if (newPassword.length < 6) {
        setProfileError('كلمة المرور الجديدة يجب ألا تقل عن 6 أحرف.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setProfileError('كلمة المرور الجديدة وتأكيدها غير متطابقين.');
        return;
      }
    }
    setProfileBusy(true);
    try {
      const result = await window.electronAPI?.auth.updateOwnTeacherProfile({
        username: username.trim(),
        fullName: fullName.trim(),
        currentPassword: newPassword ? currentPassword : undefined,
        newPassword: newPassword || undefined,
      });
      if (!result?.success || !result.user) {
        throw new Error(result?.error || 'تعذر حفظ بيانات الحساب.');
      }
      setWorkspace((current) => current ? {
        ...current,
        teacher: { ...current.teacher, username: result.user!.username, fullName: result.user!.fullName },
      } : current);
      onSessionUpdated({ username: result.user.username, fullName: result.user.fullName });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setProfileSuccess('تم تحديث بيانات الحساب بنجاح.');
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'حدث خطأ أثناء تحديث الحساب.');
    } finally {
      setProfileBusy(false);
    }
  };

  return (
    <div dir="rtl" className="min-h-dvh bg-[#F4F6FA] dark:bg-[#000000] text-[#1E293B] dark:text-[#FFFFFF] transition-colors duration-200">
      <header className="sticky top-0 z-30 border-b border-[#DCE3ED] dark:border-[#242424] bg-white/90 dark:bg-[#0D0D0D]/95 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#3156C9] to-[#5689EE] dark:from-[#00D878] dark:to-[#00D878] text-white dark:text-black shadow-lg shadow-[#3156C9]/20 dark:shadow-none">
              <GraduationCap className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-black sm:text-base">مساحة عمل المدرس</h1>
              <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">نظام إدارة الدرجات المدرسية</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <MotionButton type="button" onClick={onToggleTheme} title={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'} className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F4F6FA] dark:bg-[#080808] text-[#475569] dark:text-[#A3A3A3] transition-colors hover:border-[#3156C9] dark:hover:border-[#00D878] dark:hover:text-[#00D878] cursor-pointer">
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </MotionButton>
            <MotionButton type="button" onClick={() => { setProfileOpen(true); setProfileError(''); setProfileSuccess(''); }} className="flex items-center gap-2 rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F4F6FA] dark:bg-[#080808] px-2.5 py-2 text-xs font-bold transition-colors hover:border-[#3156C9] dark:hover:border-[#00D878] cursor-pointer">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#3156C9]/10 text-[#3156C9] dark:bg-[#151515] dark:text-[#00D878]">{initials}</span>
              <span className="hidden max-w-32 truncate sm:inline">{displayName}</span>
              <UserRound className="h-4 w-4 text-[#64748B] dark:text-[#A3A3A3]" />
            </MotionButton>
            <MotionButton type="button" onClick={onLogout} className="flex h-10 items-center gap-2 rounded-xl border border-[#F1C7CB] bg-[#FFF5F5] px-3 text-xs font-bold text-[#C2414B] transition-colors hover:bg-[#FDE8E9] dark:border-rose-500/35 dark:bg-[#080808] dark:text-rose-400 dark:hover:bg-[#151515] cursor-pointer">
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">خروج</span>
            </MotionButton>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1500px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <section className="relative overflow-hidden rounded-[26px] bg-gradient-to-l from-[#203F9D] via-[#3156C9] to-[#4778DF] dark:from-[#0D0D0D] dark:via-[#0D0D0D] dark:to-[#151515] dark:border dark:border-[#242424] p-6 text-white shadow-xl shadow-[#3156C9]/15 dark:shadow-none sm:p-8">
          <div className="pointer-events-none absolute -left-10 -top-20 h-64 w-64 rounded-full border-[35px] border-white/5" />
          <div className="pointer-events-none absolute -bottom-24 right-[42%] h-56 w-56 rounded-full bg-white/5 blur-2xl" />
          <div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 dark:border-[#00D878]/30 dark:bg-[#080808] px-3 py-1 text-[11px] font-bold text-blue-50 dark:text-[#00D878]">
                <ShieldCheck className="h-3.5 w-3.5" />
                حساب مدرس مستقل
              </div>
              <h2 className="text-2xl font-black sm:text-3xl">أهلاً وسهلاً، {displayName}</h2>
              <p className="mt-2 max-w-2xl text-sm leading-7 text-blue-50/90 dark:text-[#A3A3A3]">
                هنا تظهر التكليفات الدراسية المسندة إلى حسابك فقط. اختر التكليف للاطلاع على تفاصيل الصف والشعبة والمادة والعام الدراسي.
              </p>
            </div>
            <div className="hidden h-24 w-24 shrink-0 items-center justify-center rounded-[28px] border border-white/20 bg-white/10 dark:border-[#242424] dark:bg-[#080808] sm:flex">
              <GraduationCap className="h-12 w-12 text-white/90 dark:text-[#00D878]" />
            </div>
          </div>
        </section>

        <motion.section
          variants={staggerContainerVariants}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          {[
            { label: 'إجمالي التكليفات', value: assignments.length, icon: BookOpen, saTone: 'blue', tone: 'bg-[#3156C9]/10 text-[#3156C9] dark:bg-[#080808] dark:border dark:border-[#242424] dark:text-[#00D878]' },
            { label: 'الصفوف المكلف بها', value: classCount, icon: GraduationCap, saTone: 'teal', tone: 'bg-[#0D9488]/10 text-[#0D9488] dark:bg-[#080808] dark:border dark:border-[#242424] dark:text-[#00D878]' },
            { label: 'الشعب المكلف بها', value: sectionCount, icon: Layers3, saTone: 'violet', tone: 'bg-[#8B5CF6]/10 text-[#7C3AED] dark:bg-[#080808] dark:border dark:border-[#242424] dark:text-[#00D878]' },
            { label: 'المواد المكلف بها', value: subjectCount, icon: CalendarDays, saTone: 'amber', tone: 'bg-[#D69B42]/15 text-[#A66C17] dark:bg-[#080808] dark:border dark:border-[#242424] dark:text-[#00D878]' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.label}
                data-sa-stat={item.saTone}
                variants={staggerItemVariants}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                className={panelClass + ' flex items-center gap-4 p-4'}
              >
                <div className={'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ' + item.tone}>
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#64748B] dark:text-[#A3A3A3]">{item.label}</p>
                  <p className="mt-1 text-2xl font-black tabular-nums">{formatDisplayNumber(item.value, numeralStyle)}</p>
                </div>
              </motion.div>
            );
          })}
        </motion.section>

        <section className={panelClass + ' overflow-hidden'}>
          <div className="flex flex-col gap-4 border-b border-[#E6EBF2] p-5 dark:border-[#242424] sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-black">التكليفات الدراسية</h3>
              <p className="mt-1 text-xs text-[#64748B] dark:text-[#A3A3A3]">جميع التكليفات المرتبطة بحسابك</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative">
                <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8] dark:text-[#A3A3A3]" />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="بحث في التكليفات..." className={fieldClass + ' pr-9 sm:w-56'} />
              </div>
              <div className="relative">
                <select value={yearFilter} onChange={(event) => setYearFilter(event.target.value)} className={fieldClass + ' appearance-none pl-9 sm:w-48'}>
                  <option value="all">جميع الأعوام الدراسية</option>
                  {years.map((year) => <option key={year.id} value={year.id}>{formatNumeralString(year.name, numeralStyle)}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8] dark:text-[#A3A3A3]" />
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex min-h-56 flex-col items-center justify-center gap-3 text-sm text-[#64748B] dark:text-[#A3A3A3]">
              <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#3156C9] border-t-transparent dark:border-[#00D878] dark:border-t-transparent" />
              جارٍ تحميل تكليفاتك...
            </div>
          ) : loadError ? (
            <div className="m-5 rounded-xl border border-[#E35D6A]/30 bg-[#E35D6A]/10 p-4 text-sm font-bold text-[#C83D4B] dark:text-rose-400">{loadError}</div>
          ) : visibleAssignments.length === 0 ? (
            <div className="flex min-h-56 flex-col items-center justify-center px-5 text-center">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#3156C9]/10 text-[#3156C9] dark:bg-[#080808] dark:border dark:border-[#242424] dark:text-[#00D878]"><BookOpen className="h-7 w-7" /></div>
              <h4 className="font-black">{assignments.length ? 'لا توجد نتائج مطابقة' : 'لا توجد تكليفات مسندة حالياً'}</h4>
              <p className="mt-2 max-w-md text-xs leading-6 text-[#64748B] dark:text-[#A3A3A3]">{assignments.length ? 'جرّب تغيير عبارة البحث أو اختيار عام دراسي آخر.' : 'لم تضف الإدارة تكليفات إلى حسابك بعد. ستظهر هنا تلقائياً عند إسناد الصفوف والشعب والمواد إليك.'}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {visibleAssignments.map((item: TeacherWorkspaceAssignment) => {
                const selected = selectedAssignmentId === item.id;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.985 }}
                    transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                    onClick={() => setSelectedAssignmentId(item.id)}
                    className={'group rounded-2xl border p-4 text-right transition-colors hover:shadow-md cursor-pointer ' + (selected ? 'border-[#3156C9] bg-[#3156C9]/5 shadow-md shadow-[#3156C9]/10 dark:border-[#00D878] dark:bg-[#151515] dark:shadow-none' : 'border-[#DCE3ED] bg-white hover:border-[#9CB4EA] dark:border-[#242424] dark:bg-[#080808] dark:hover:border-[#00D878]/50')}
                  >
                    <div className="mb-4 flex items-center justify-between gap-2">
                      <span className="rounded-lg bg-[#3156C9]/10 px-2.5 py-1 text-[11px] font-bold text-[#3156C9] dark:bg-[#151515] dark:text-[#00D878]">{formatNumeralString(item.academicYearName, numeralStyle)}</span>
                      {selected ? <CheckCircle2 className="h-5 w-5 text-[#3156C9] dark:text-[#00D878]" /> : <span className="h-5 w-5 rounded-full border border-[#CBD5E1] dark:border-[#242424]" />}
                    </div>
                    <h4 className="text-base font-black">{item.subjectName}</h4>
                    <p className="mt-1 text-xs font-semibold text-[#64748B] dark:text-[#A3A3A3]">{item.className}</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <span className="rounded-lg bg-[#F4F6FA] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] dark:bg-[#0D0D0D] dark:border dark:border-[#242424] dark:text-[#A3A3A3]">الشعبة: {item.sectionName}</span>
                      <span className="rounded-lg bg-[#F4F6FA] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] dark:bg-[#0D0D0D] dark:border dark:border-[#242424] dark:text-[#A3A3A3]">الدرجة: {formatDisplayNumber(item.maxScore, numeralStyle)}</span>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          )}
        </section>

        {selectedAssignment && (
          <section className={panelClass + ' p-5 sm:p-6'}>
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0D9488]/10 text-[#0D9488] dark:bg-[#080808] dark:border dark:border-[#242424] dark:text-[#00D878]"><CheckCircle2 className="h-5 w-5" /></div>
              <div>
                <h3 className="font-black">التكليف المحدد</h3>
                <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">تم اختيار هذا التكليف بنجاح</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                ['العام الدراسي', formatNumeralString(selectedAssignment.academicYearName, numeralStyle)],
                ['الصف', selectedAssignment.className],
                ['الشعبة', selectedAssignment.sectionName],
                ['المادة', selectedAssignment.subjectName],
              ].map(([label, value]) => <div key={label} className="rounded-xl bg-[#F4F6FA] p-3 dark:bg-[#080808] dark:border dark:border-[#242424]"><p className="text-[11px] font-semibold text-[#64748B] dark:text-[#A3A3A3]">{label}</p><p className="mt-1 text-sm font-black">{value}</p></div>)}
            </div>
            <p className="mt-4 rounded-xl border border-[#D69B42]/30 bg-[#D69B42]/10 dark:bg-[#080808] dark:border-amber-500/35 px-4 py-3 text-xs leading-6 text-[#946315] dark:text-amber-300">
              هذه المرحلة مخصصة لعرض التكليفات واختيارها وإدارة الحساب الشخصي فقط. سيتم ربط إدخال الدرجات في مرحلة مستقلة لاحقاً.
            </p>
          </section>
        )}
      </main>

      <AnimatePresence>
      {profileOpen && (
        <MotionModal
          key="teacher-profile-modal"
          backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1524]/65 dark:bg-black/85 p-4 backdrop-blur-sm"
          panelClassName="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#DCE3ED] bg-white p-5 text-[#1E293B] shadow-2xl dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] sm:p-7"
          onBackdropClick={() => setProfileOpen(false)}
        >
            <div className="mb-5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#3156C9]/10 text-[#3156C9] dark:bg-[#080808] dark:border dark:border-[#242424] dark:text-[#00D878]"><UserRound className="h-5 w-5" /></div>
                <div><h3 className="font-black">الملف الشخصي</h3><p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">تحديث بيانات حساب المدرس</p></div>
              </div>
              <button type="button" onClick={() => setProfileOpen(false)} className="rounded-lg p-2 text-[#64748B] hover:bg-[#F4F6FA] dark:text-[#A3A3A3] dark:hover:bg-[#151515] cursor-pointer"><X className="h-5 w-5" /></button>
            </div>
            {profileError && <div className="mb-4 rounded-xl border border-[#E35D6A]/30 bg-[#E35D6A]/10 p-3 text-xs font-bold text-[#C83D4B] dark:text-rose-400">{profileError}</div>}
            {profileSuccess && <div className="mb-4 rounded-xl border border-[#10B981]/30 dark:border-[#00D878]/30 bg-[#10B981]/10 dark:bg-[#00D878]/10 p-3 text-xs font-bold text-[#059669] dark:text-[#00D878]">{profileSuccess}</div>}
            <form onSubmit={saveProfile} className="space-y-4">
              <label className="block text-xs font-bold">الاسم الكامل<input value={fullName} onChange={(event) => setFullName(event.target.value)} className={fieldClass + ' mt-1.5'} /></label>
              <label className="block text-xs font-bold">اسم المستخدم<input dir="ltr" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} className={fieldClass + ' mt-1.5 text-left'} /></label>
              <div className="border-t border-[#E6EBF2] pt-4 dark:border-[#242424]">
                <h4 className="mb-3 flex items-center gap-2 text-xs font-black text-[#3156C9] dark:text-[#00D878]"><KeyRound className="h-4 w-4" /> تغيير كلمة المرور (اختياري)</h4>
                <div className="space-y-3">
                  <label className="block text-xs font-bold">كلمة المرور الحالية<input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className={fieldClass + ' mt-1.5'} /></label>
                  <label className="block text-xs font-bold">كلمة المرور الجديدة<input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className={fieldClass + ' mt-1.5'} /></label>
                  <label className="block text-xs font-bold">تأكيد كلمة المرور الجديدة<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className={fieldClass + ' mt-1.5'} /></label>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <MotionButton type="button" onClick={() => setProfileOpen(false)} className="rounded-xl border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] text-[#334155] px-4 py-2.5 text-xs font-bold dark:border-[#242424] dark:bg-[#080808] dark:hover:bg-[#151515] dark:text-[#FFFFFF] cursor-pointer">إغلاق</MotionButton>
                <MotionButton type="submit" disabled={profileBusy} className="flex items-center gap-2 rounded-xl bg-[#3156C9] px-5 py-2.5 text-xs font-black text-white shadow-md shadow-[#3156C9]/20 transition-colors hover:bg-[#2749B0] disabled:opacity-50 dark:bg-[#00D878] dark:hover:bg-[#00C06B] dark:text-black dark:shadow-none cursor-pointer">
                  {profileBusy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white dark:border-black border-t-transparent" /> : <Save className="h-4 w-4" />}
                  حفظ التغييرات
                </MotionButton>
              </div>
            </form>
        </MotionModal>
      )}
      </AnimatePresence>
    </div>
  );
};
