import React, { useMemo, useState } from 'react';
import { AcademicYear, SchoolClass, Section, Subject, UserAccount, TeacherAssignment } from '../../types';
import { db } from '../../services/storage';
import { generateSalt, hashPassword } from '../../services/auth';

interface Props {
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  academicYears: AcademicYear[];
  users: UserAccount[];
}

type Draft = { classId: string; sectionId: string; subjectId: string; academicYearId: string };

const emptyDraft = (yearId = ''): Draft => ({ classId: '', sectionId: '', subjectId: '', academicYearId: yearId });

export const TeachersManagement: React.FC<Props> = ({ classes, sections, subjects, academicYears, users }) => {
  const teachers = users.filter(u => u.role === 'teacher');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([emptyDraft(academicYears.find(y => y.isCurrent)?.id || academicYears[0]?.id || '')]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [selectedTeacher, setSelectedTeacher] = useState('');
  const [copyFrom, setCopyFrom] = useState('');
  const activeYear = academicYears.find(y => y.isCurrent)?.id || academicYears[0]?.id || '';

  const updateDraft = (index: number, patch: Partial<Draft>) => setDrafts(old => old.map((d, i) => i === index ? { ...d, ...patch, ...(patch.classId ? { sectionId: '', subjectId: '' } : {}) } : d));
  const addDraft = () => setDrafts(old => [...old, emptyDraft(activeYear)]);
  const removeDraft = (index: number) => setDrafts(old => old.filter((_, i) => i !== index));
  const duplicateDraft = (index: number) => setDrafts(old => [...old, { ...old[index] }]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    if (!fullName.trim() || !username.trim() || password.length < 6) { setNotice('أدخل الاسم الكامل واسم المستخدم وكلمة مرور من 6 خانات على الأقل.'); return; }
    if (!drafts.length || drafts.some(d => !d.classId || !d.subjectId || !d.academicYearId)) { setNotice('أكمل الصف والمادة والعام الدراسي لكل تكليف.'); return; }
    const keys = drafts.map(d => [d.classId, d.sectionId, d.subjectId, d.academicYearId].join('|'));
    if (new Set(keys).size !== keys.length) { setNotice('توجد تكليفات مكررة؛ احذف التكرار قبل الحفظ.'); return; }
    if (users.some(u => u.username.toLowerCase() === username.trim().toLowerCase())) { setNotice('اسم المستخدم مستخدم مسبقاً.'); return; }
    setBusy(true);
    try {
      const salt = generateSalt();
      const id = `teacher-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const account: UserAccount = { id, username: username.trim(), fullName: fullName.trim(), passwordHash: await hashPassword(password, salt), salt, role: 'teacher', isActive: true, mustChangePassword: true, createdAt: new Date().toISOString() };
      const result = db.addUser(account);
      if (!result.success) throw new Error(result.error || 'تعذر إنشاء الحساب');
      const assignments: TeacherAssignment[] = drafts.map(d => ({ id: `ta-${id}-${Math.random().toString(36).slice(2, 10)}`, teacherId: id, ...d, createdAt: new Date().toISOString() }));
      if (window.electronAPI?.db) await window.electronAPI.db.saveTeacherAssignments(id, assignments);
      setFullName(''); setUsername(''); setPassword(''); setDrafts([emptyDraft(activeYear)]);
      setNotice('تم إنشاء حساب المدرس وحفظ تكليفاته بنجاح.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'حدث خطأ أثناء الحفظ');
    } finally { setBusy(false); }
  };

  const copyAssignments = async () => {
    if (!selectedTeacher || !copyFrom || !window.electronAPI?.db) return;
    setBusy(true);
    try {
      const source = await window.electronAPI.db.getTeacherAssignments(copyFrom);
      const copied = source.map(a => ({ ...a, id: `ta-${selectedTeacher}-${Math.random().toString(36).slice(2, 10)}`, teacherId: selectedTeacher, createdAt: new Date().toISOString() }));
      const existing = await window.electronAPI.db.getTeacherAssignments(selectedTeacher);
      const merged = [...existing, ...copied];
      const keys = merged.map(a => [a.classId, a.sectionId, a.subjectId, a.academicYearId].join('|'));
      if (new Set(keys).size !== keys.length) throw new Error('النسخ سيؤدي إلى تكليفات مكررة. لم يتم الحفظ.');
      await window.electronAPI.db.saveTeacherAssignments(selectedTeacher, merged);
      setNotice(`تم نسخ ${copied.length} تكليف بنجاح.`);
    } catch (e) { setNotice(e instanceof Error ? e.message : 'تعذر نسخ التكليفات'); }
    finally { setBusy(false); }
  };

  return <div className="space-y-5" dir="rtl">
    <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#2D3B4D] bg-white dark:bg-[#1C2939] p-5">
      <div className="mb-4"><h2 className="text-lg font-black text-[#1E293B] dark:text-[#E2E8F0]">إدارة حسابات المدرسين</h2><p className="text-xs text-[#64748B] dark:text-[#A8B5C7] mt-1">إنشاء حساب مستقل لكل مدرس وتحديد المادة والصف والشعبة والعام الدراسي المكلف بها.</p></div>
      {notice && <div role="status" className="mb-4 rounded-xl border border-[#3156C9]/20 bg-[#3156C9]/5 p-3 text-sm font-bold text-[#3156C9] dark:text-[#93B4FF]">{notice}</div>}
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="text-xs font-bold">الاسم الكامل<input className="mt-1 w-full rounded-lg border p-2 bg-transparent" value={fullName} onChange={e=>setFullName(e.target.value)} required /></label>
          <label className="text-xs font-bold">اسم المستخدم<input className="mt-1 w-full rounded-lg border p-2 bg-transparent" value={username} onChange={e=>setUsername(e.target.value)} required /></label>
          <label className="text-xs font-bold">كلمة المرور الأولية<input className="mt-1 w-full rounded-lg border p-2 bg-transparent" type="password" minLength={6} value={password} onChange={e=>setPassword(e.target.value)} required /></label>
        </div>
        <div className="flex items-center justify-between"><h3 className="font-black text-sm">تكليفات المدرس</h3><button type="button" onClick={addDraft} className="rounded-lg px-3 py-2 text-xs font-bold bg-[#3156C9] text-white">إضافة تكليف</button></div>
        {drafts.map((d,i) => <div key={i} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 rounded-xl border border-[#DCE3ED] dark:border-[#2D3B4D] p-3">
          <label className="text-xs font-bold">العام الدراسي<select className="mt-1 w-full rounded-lg border p-2 bg-transparent" value={d.academicYearId} onChange={e=>updateDraft(i,{academicYearId:e.target.value})}><option value="">اختر العام</option>{academicYears.map(y=><option key={y.id} value={y.id}>{y.name}</option>)}</select></label>
          <label className="text-xs font-bold">الصف<select className="mt-1 w-full rounded-lg border p-2 bg-transparent" value={d.classId} onChange={e=>updateDraft(i,{classId:e.target.value})}><option value="">اختر الصف</option>{classes.filter(c=>!c.isArchived).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="text-xs font-bold">المادة<select className="mt-1 w-full rounded-lg border p-2 bg-transparent" value={d.subjectId} onChange={e=>setDrafts(old=>old.map((x,j)=>j===i?{...x,subjectId:e.target.value}:x))}><option value="">اختر المادة</option>{subjects.filter(s=>s.classId===d.classId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="text-xs font-bold">الشعبة<select className="mt-1 w-full rounded-lg border p-2 bg-transparent" value={d.sectionId} onChange={e=>setDrafts(old=>old.map((x,j)=>j===i?{...x,sectionId:e.target.value}:x))}><option value="">جميع شعب الصف</option>{sections.filter(s=>s.classId===d.classId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <div className="flex items-end gap-1"><button type="button" onClick={()=>duplicateDraft(i)} className="rounded-lg border px-2 py-2 text-xs">نسخ</button><button type="button" onClick={()=>removeDraft(i)} disabled={drafts.length===1} className="rounded-lg border px-2 py-2 text-xs disabled:opacity-40">حذف</button></div>
        </div>)}
        <button disabled={busy} className="rounded-xl bg-[#3156C9] px-5 py-3 text-sm font-black text-white disabled:opacity-50">{busy?'جارٍ الحفظ...':'إنشاء حساب المدرس وحفظ التكليفات'}</button>
      </form>
    </section>
    <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#2D3B4D] bg-white dark:bg-[#1C2939] p-5">
      <h3 className="font-black mb-3">نسخ تكليفات مدرس إلى مدرس آخر</h3>
      <div className="flex flex-col md:flex-row gap-2">
        <select className="rounded-lg border p-2 bg-transparent flex-1" value={copyFrom} onChange={e=>setCopyFrom(e.target.value)}><option value="">المدرس المصدر</option>{teachers.map(t=><option key={t.id} value={t.id}>{t.fullName || t.username}</option>)}</select>
        <select className="rounded-lg border p-2 bg-transparent flex-1" value={selectedTeacher} onChange={e=>setSelectedTeacher(e.target.value)}><option value="">المدرس المستهدف</option>{teachers.filter(t=>t.id!==copyFrom).map(t=><option key={t.id} value={t.id}>{t.fullName || t.username}</option>)}</select>
        <button type="button" disabled={busy || !copyFrom || !selectedTeacher} onClick={copyAssignments} className="rounded-lg bg-[#3156C9] px-4 py-2 text-white text-xs font-bold disabled:opacity-40">نسخ التكليفات</button>
      </div>
      <div className="mt-4 divide-y divide-[#DCE3ED] dark:divide-[#2D3B4D]">{teachers.map(t=><div key={t.id} className="flex justify-between py-2 text-sm"><span className="font-bold">{t.fullName || t.username} <small className="text-[#64748B]">(@{t.username})</small></span><span className={t.isActive?'text-emerald-600':'text-rose-500'}>{t.isActive?'مفعّل':'معطّل'}</span></div>)}</div>
    </section>
  </div>;
};
