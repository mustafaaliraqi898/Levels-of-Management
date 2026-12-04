import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, GraduationCap, KeyRound, LogOut, RefreshCw, ShieldCheck, Sun, Moon, UserRound } from 'lucide-react';

type Assignment = {
  id: string;
  academicYearId: string;
  academicYearName: string;
  classId: string;
  className: string;
  sectionId: string;
  sectionName: string;
  subjectId: string;
  subjectName: string;
  maxScore: number;
  passScore: number;
};

type Workspace = {
  teacher: { id: string; username: string; fullName: string; mustChangePassword: boolean };
  assignments: Assignment[];
};

async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...options,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'تعذر الاتصال بالخادم.');
  return payload as T;
}

const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10';
const cardClass = 'rounded-2xl border border-slate-200 bg-white shadow-sm';

export default function TeacherPortalApp() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dark, setDark] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');

  const loadWorkspace = async () => {
    setLoading(true);
    try {
      const result = await api<{ success: boolean; workspace: Workspace }>('/api/teacher/me');
      setWorkspace(result.workspace);
      setError('');
    } catch (e) {
      setWorkspace(null);
      if (e instanceof Error && !e.message.includes('انتهت جلسة')) setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadWorkspace(); }, []);

  const assignments = workspace?.assignments || [];
  const classes = useMemo(() => {
    const map = new Map<string, string>();
    assignments.forEach((item) => map.set(item.classId, item.className));
    return Array.from(map, ([id, name]) => ({ id, name }));
  }, [assignments]);

  useEffect(() => {
    if (!selectedClassId && classes.length) setSelectedClassId(classes[0].id);
  }, [classes, selectedClassId]);

  const subjects = useMemo(() => {
    const map = new Map<string, string>();
    assignments.filter((item) => item.classId === selectedClassId)
      .forEach((item) => map.set(item.subjectId, item.subjectName));
    return Array.from(map, ([id, name]) => ({ id, name }));
  }, [assignments, selectedClassId]);

  useEffect(() => {
    if (!subjects.some((item) => item.id === selectedSubjectId)) {
      setSelectedSubjectId(subjects[0]?.id || '');
    }
  }, [subjects, selectedSubjectId]);

  const selectedAssignments = assignments.filter((item) =>
    item.classId === selectedClassId && item.subjectId === selectedSubjectId
  );
  const sections = useMemo(() => {
    const map = new Map<string, Assignment>();
    selectedAssignments.forEach((item) => map.set(item.sectionId || 'no-section', item));
    return Array.from(map.values());
  }, [selectedAssignments]);

  const login = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/teacher/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setPassword('');
      await loadWorkspace();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تسجيل الدخول.');
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    try { await api('/api/teacher/logout', { method: 'POST', body: '{}' }); }
    catch { /* local screen is cleared even if the network drops */ }
    setWorkspace(null);
    setUsername('');
    setPassword('');
    setBusy(false);
  };

  const rootClass = dark ? 'dark bg-[#111c2a] text-slate-100' : 'bg-[#f4f6fa] text-slate-800';
  if (loading) {
    return <div className={`min-h-screen grid place-items-center ${rootClass}`}><RefreshCw className="h-8 w-8 animate-spin text-blue-500" /></div>;
  }

  if (!workspace) {
    return (
      <div dir="rtl" className={`min-h-screen px-4 py-10 ${rootClass}`}>
        <div className="mx-auto flex min-h-[75vh] max-w-md flex-col justify-center">
          <div className="mb-6 flex justify-end">
            <button onClick={() => setDark(!dark)} className="rounded-xl border border-slate-300 p-2" aria-label="تبديل المظهر">
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
          <div className="mb-6 text-center">
            <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/20">
              <GraduationCap size={34} />
            </div>
            <h1 className="text-2xl font-black">بوابة المدرّس</h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">نظام إدارة الدرجات المدرسية — الشبكة الداخلية</p>
          </div>
          <form onSubmit={login} className={`${cardClass} space-y-4 p-6 dark:border-slate-700 dark:bg-slate-800`}>
            <div className="flex items-center gap-2 text-sm font-bold"><ShieldCheck className="text-blue-600" size={18} /> تسجيل الدخول بحساب المدرّس</div>
            <label className="block space-y-2 text-sm font-bold">
              اسم المستخدم
              <input autoComplete="username" className={inputClass} value={username} onChange={(e) => setUsername(e.target.value)} required />
            </label>
            <label className="block space-y-2 text-sm font-bold">
              كلمة المرور
              <input type="password" autoComplete="current-password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
            {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
            <button disabled={busy} className="w-full rounded-xl bg-blue-600 px-4 py-3 font-bold text-white transition hover:bg-blue-700 disabled:opacity-60">
              {busy ? 'جارٍ تسجيل الدخول...' : 'دخول'}
            </button>
          </form>
          <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">هذه البوابة تعمل داخل شبكة المدرسة فقط.</p>
        </div>
      </div>
    );
  }

  return (
    <div dir="rtl" className={`min-h-screen ${rootClass}`}>
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-blue-600 text-white"><GraduationCap size={25} /></div>
            <div><h1 className="font-black">بوابة المدرّس</h1><p className="text-xs text-slate-500 dark:text-slate-400">نظام إدارة الدرجات المدرسية</p></div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setDark(!dark)} className="rounded-xl border border-slate-200 p-2 dark:border-slate-700" aria-label="تبديل المظهر">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
            <button onClick={logout} disabled={busy} className="flex items-center gap-2 rounded-xl border border-rose-200 px-3 py-2 text-sm font-bold text-rose-600 dark:border-rose-900"><LogOut size={16} /> خروج</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-7">
        <section className="rounded-3xl bg-gradient-to-l from-blue-900 via-blue-700 to-blue-500 p-6 text-white shadow-lg shadow-blue-900/10 sm:p-8">
          <div className="flex items-center gap-2 text-xs font-bold text-blue-100"><UserRound size={15} /> حساب مدرس مستقل</div>
          <h2 className="mt-3 text-2xl font-black sm:text-3xl">أهلاً وسهلاً، {workspace.teacher.fullName || workspace.teacher.username}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-blue-100">اختر الصف والمادة من تكليفاتك لعرض الشعب التابعة لها. لن تظهر لك إلا المواد والصفوف المسندة إلى حسابك.</p>
        </section>

        <section className={`${cardClass} grid gap-4 p-5 sm:grid-cols-2 dark:border-slate-700 dark:bg-slate-800`}>
          <label className="space-y-2 text-sm font-bold">
            <span className="flex items-center gap-2"><GraduationCap size={17} className="text-blue-600" /> الصف الدراسي</span>
            <select className={inputClass} value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)}>
              {classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className="space-y-2 text-sm font-bold">
            <span className="flex items-center gap-2"><BookOpen size={17} className="text-blue-600" /> المادة الدراسية</span>
            <select className={inputClass} value={selectedSubjectId} onChange={(e) => setSelectedSubjectId(e.target.value)}>
              {subjects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        </section>

        {sections.length === 0 ? (
          <div className={`${cardClass} p-8 text-center dark:border-slate-700 dark:bg-slate-800`}>
            <BookOpen className="mx-auto mb-3 text-slate-400" size={32} />
            <p className="font-bold">لا توجد تكليفات متاحة لهذا الاختيار.</p>
          </div>
        ) : (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-black">الشعب المكلف بها</h3>
              <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">{sections.length} شعبة</span>
            </div>
            {sections.map((item) => (
              <article key={item.id} className={`${cardClass} overflow-hidden dark:border-slate-700 dark:bg-slate-800`}>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-700">
                  <div><h4 className="font-black">{item.sectionName}</h4><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{item.className} · {item.subjectName} · {item.academicYearName}</p></div>
                  <span className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">بانتظار تفعيل فترة الإدخال</span>
                </div>
                <div className="px-5 py-5 text-sm leading-7 text-slate-500 dark:text-slate-400">
                  تم تحميل تكليف الشعبة بنجاح. في الخطوة التالية ستظهر قائمة الطلاب ودرجات الفصل الأول ونصف السنة والفصل الثاني والسعي السنوي، وفق الفترة التي يحددها المدير.
                </div>
              </article>
            ))}
          </section>
        )}

        <footer className="flex items-center justify-center gap-2 py-4 text-xs text-slate-500 dark:text-slate-400"><KeyRound size={14} /> اتصال داخلي محمي — لا يتطلب إنترنت</footer>
      </main>
    </div>
  );
}