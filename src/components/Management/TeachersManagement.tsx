import React, { useEffect, useMemo, useState } from 'react';
import { AcademicYear, SchoolClass, Section, Subject, UserAccount, TeacherAssignment } from '../../types';
import { db } from '../../services/storage';
import { generateSalt, hashPassword } from '../../services/auth';
import { Copy, Edit2, Plus, Save, Trash2, UserPlus, KeyRound, Power, X, Globe, Wifi, RefreshCw, QrCode, Eye } from 'lucide-react';
import * as QRCode from 'qrcode';
import TeacherPortalApp from '../../teacher-portal/TeacherPortalApp';
import { AnimatePresence, motion } from 'motion/react';
import { MotionButton, MotionModal } from '../../motion/primitives';
import { EASE_OUT_EXPO } from '../../motion/tokens';

interface Props {
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  academicYears: AcademicYear[];
  users: UserAccount[];
}

type AssignmentDraft = { academicYearId: string; classId: string; sectionIds: string[]; subjectId: string };
const makeDraft = (yearId = ''): AssignmentDraft => ({ academicYearId: yearId, classId: '', sectionIds: [], subjectId: '' });

export const TeachersManagement: React.FC<Props> = ({ classes, sections, subjects, academicYears, users }) => {
  const teachers = useMemo(() => users.filter(user => user.role === 'teacher'), [users]);
  const activeYear = academicYears.find(year => year.isCurrent)?.id || academicYears[0]?.id || '';
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const selectedTeacher = teachers.find(teacher => teacher.id === selectedTeacherId);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [draft, setDraft] = useState<AssignmentDraft>(() => makeDraft(activeYear));
  const [editingId, setEditingId] = useState('');
  const [editDraft, setEditDraft] = useState<TeacherAssignment | null>(null);
  const [copySections, setCopySections] = useState<Record<string, string>>({});
  const [filterClass, setFilterClass] = useState('');
  const [filterSubject, setFilterSubject] = useState('');
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [lanStatus, setLanStatus] = useState<{ enabled: boolean; port: number | null; addresses: { interfaceName: string; kind: 'hotspot' | 'wifi' | 'ethernet' | 'network'; label: string; address: string; url: string }[] } | null>(null);
  const [selectedLanUrl, setSelectedLanUrl] = useState('');
  const [lanQrImage, setLanQrImage] = useState('');
  const [lanRefreshing, setLanRefreshing] = useState(false);
  const [hotspotOpening, setHotspotOpening] = useState(false);
  const [showTeacherPreview, setShowTeacherPreview] = useState(false);
  const [controlYearId, setControlYearId] = useState(activeYear);
  const [gradeEntryField, setGradeEntryField] = useState<string | null>(null);
  const [savedGradeEntryField, setSavedGradeEntryField] = useState<string | null>(null);
  const [controlLoading, setControlLoading] = useState(false);
  const [controlSaving, setControlSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const refreshLanStatus = async () => {
    setLanRefreshing(true);
    try {
      const teacherApi = window.electronAPI?.teacher;
      if (!teacherApi) throw new Error('خدمات الشبكة غير متاحة في هذه النسخة.');
      const status = await teacherApi.getLanStatus();
      setLanStatus(status);
      setSelectedLanUrl(current => status.addresses.some(item => item.url === current)
        ? current
        : (status.addresses[0]?.url || ''));
    } catch {
      setLanStatus({ enabled: false, port: null, addresses: [] });
      setSelectedLanUrl('');
    } finally {
      setLanRefreshing(false);
    }
  };

  const openWindowsHotspotSettings = async () => {
    setHotspotOpening(true);
    try {
      const teacherApi = window.electronAPI?.teacher;
      if (!teacherApi) throw new Error('خدمات الشبكة غير متاحة في هذه النسخة.');
      const result = await teacherApi.openHotspotSettings();
      if (!result.success) notifyError(new Error(result.error || 'تعذر فتح إعدادات نقطة الاتصال.'));
      else setNotice('فعّل نقطة الاتصال في Windows، ثم ارجع واضغط تحديث الشبكة لعرض رمز QR.');
    } catch (e) {
      notifyError(e);
    } finally {
      setHotspotOpening(false);
    }
  };

  useEffect(() => {
    void refreshLanStatus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!selectedLanUrl) {
      setLanQrImage('');
      return;
    }
    QRCode.toDataURL(selectedLanUrl, { errorCorrectionLevel: 'M', margin: 2, width: 260 })
      .then(dataUrl => { if (!cancelled) setLanQrImage(dataUrl); })
      .catch(() => { if (!cancelled) setLanQrImage(''); });
    return () => { cancelled = true; };
  }, [selectedLanUrl]);

  useEffect(() => {
    if (!controlYearId && activeYear) {
      setControlYearId(activeYear);
    }
  }, [activeYear, controlYearId]);

  useEffect(() => {
    if (!controlYearId || !window.electronAPI?.teacher?.getGradeEntryControl) return;
    let active = true;
    setControlLoading(true);
    window.electronAPI.teacher.getGradeEntryControl(controlYearId)
      .then(value => {
        if (!active) return;
        const nextField = value?.activeField || null;
        setGradeEntryField(nextField);
        setSavedGradeEntryField(nextField);
      })
      .catch(() => {
        if (!active) return;
        setGradeEntryField(null);
        setSavedGradeEntryField(null);
      })
      .finally(() => { if (active) setControlLoading(false); });
    return () => { active = false; };
  }, [controlYearId]);

  const saveGradeEntryPeriod = async () => {
    if (!controlYearId || !window.electronAPI?.teacher?.saveGradeEntryControl) return;
    setControlSaving(true);
    setError('');
    try {
      const saved = await window.electronAPI.teacher.saveGradeEntryControl(controlYearId, gradeEntryField);
      const nextField = saved?.activeField || null;
      setGradeEntryField(nextField);
      setSavedGradeEntryField(nextField);
      setNotice(nextField ? 'تم فتح فترة إدخال الدرجات المحددة للمدرسين.' : 'تم إغلاق إدخال الدرجات للمدرسين في هذا العام.');
    } catch (e) { notifyError(e); }
    finally { setControlSaving(false); }
  };

  const sectionsForDraft = sections.filter(section => section.classId === draft.classId);
  const subjectsForDraft = subjects.filter(subject => subject.classId === draft.classId);
  const visibleAssignments = assignments.filter(item => {
    const cls = classes.find(value => value.id === item.classId)?.name || '';
    const sub = subjects.find(value => value.id === item.subjectId)?.name || '';
    const sec = sections.find(value => value.id === item.sectionId)?.name || 'بدون شعبة';
    return (!filterClass || item.classId === filterClass) &&
      (!filterSubject || item.subjectId === filterSubject) &&
      (!search || `${cls} ${sub} ${sec}`.toLowerCase().includes(search.toLowerCase()));
  });

  const notifyError = (value: unknown) => setError(value instanceof Error ? value.message : 'حدث خطأ غير متوقع. حاول مرة أخرى.');
  const loadAssignments = async (teacherId: string) => {
    setBusy(true);
    setError('');
    try {
      const rows = window.electronAPI?.db
        ? await window.electronAPI.db.getTeacherAssignments(teacherId)
        : [];
      setAssignments(rows);
      setSelectedTeacherId(teacherId);
      const teacher = teachers.find(item => item.id === teacherId);
      setEditName(teacher?.fullName || '');
      setEditUsername(teacher?.username || '');
    } catch (e) { notifyError(e); }
    finally { setBusy(false); }
  };

  const persistAssignments = async (next: TeacherAssignment[]) => {
    if (!selectedTeacherId || !window.electronAPI?.db) throw new Error('خدمة قاعدة البيانات غير متاحة.');
    await window.electronAPI.db.saveTeacherAssignments(selectedTeacherId, next);
    setAssignments(next);
  };

  const createTeacher = async (event: React.FormEvent) => {
    event.preventDefault();
    setNotice(''); setError('');
    if (!name.trim() || !username.trim() || password.length < 6) {
      setError('أدخل اسم المدرس واسم المستخدم وكلمة مرور لا تقل عن 6 أحرف.');
      return;
    }
    if (password !== confirmPassword) { setError('كلمتا المرور غير متطابقتين.'); return; }
    if (users.some(user => user.username.trim().toLowerCase() === username.trim().toLowerCase())) {
      setError('اسم المستخدم مستخدم مسبقاً.');
      return;
    }
    if (draft.classId && (!draft.subjectId || !draft.academicYearId || draft.sectionIds.length === 0)) {
      setError('أكمل العام والصف والمادة وحدد شعبة واحدة على الأقل، أو اترك التكليفات فارغة لإضافتها لاحقاً.');
      return;
    }
    setBusy(true);
    try {
      let id = '';
      if (window.electronAPI?.auth?.createTeacherAccount) {
        const created = await window.electronAPI.auth.createTeacherAccount({
          username: username.trim(), fullName: name.trim(), password,
        });
        if (!created.success || !created.id) throw new Error(created.error || 'تعذر إنشاء حساب المدرس.');
        id = created.id;
      } else {
        const salt = generateSalt();
        id = `teacher-${crypto.randomUUID()}`;
        const account: UserAccount = {
          id, username: username.trim(), fullName: name.trim(),
          passwordHash: await hashPassword(password, salt), salt,
          role: 'teacher', isActive: true, mustChangePassword: false,
          createdAt: new Date().toISOString(),
        };
        const result = db.addUser(account);
        if (!result.success) throw new Error(result.error || 'تعذر إنشاء الحساب');
      }
      const rows: TeacherAssignment[] = draft.classId ? draft.sectionIds.map(sectionId => ({
        id: `ta-${crypto.randomUUID()}`, teacherId: id, classId: draft.classId,
        sectionId, subjectId: draft.subjectId, academicYearId: draft.academicYearId,
        createdAt: new Date().toISOString(),
      })) : [];
      if (window.electronAPI?.db) {
        try {
          if (rows.length) await window.electronAPI.db.saveTeacherAssignments(id, rows);
        } catch (e) {
          await window.electronAPI.db.deleteEntity('users', id);
          throw e;
        }
        await db.reloadDataFromSqlite();
      }
      setName(''); setUsername(''); setPassword(''); setConfirmPassword(''); setDraft(makeDraft(activeYear));
      setNotice('تم إنشاء حساب المدرس بنجاح.');
    } catch (e) { notifyError(e); }
    finally { setBusy(false); }
  };

  const saveProfile = async () => {
    if (!selectedTeacher || !editName.trim() || !editUsername.trim()) { setError('أدخل الاسم واسم المستخدم.'); return; }
    if (users.some(user => user.id !== selectedTeacher.id && user.username.trim().toLowerCase() === editUsername.trim().toLowerCase())) {
      setError('اسم المستخدم مستخدم لحساب آخر.'); return;
    }
    setBusy(true); setError('');
    try {
      const updated = { ...selectedTeacher, fullName: editName.trim(), username: editUsername.trim() };
      if (window.electronAPI?.db) {
        await window.electronAPI.db.upsertUser(updated);
        await db.reloadDataFromSqlite();
      } else db.updateUser(selectedTeacher.id, { fullName: updated.fullName, username: updated.username });
      setNotice('تم تحديث بيانات المدرس.');
    } catch (e) { notifyError(e); }
    finally { setBusy(false); }
  };

  const toggleTeacher = async () => {
    if (!selectedTeacher) return;
    const action = selectedTeacher.isActive ? 'تعطيل' : 'تفعيل';
    if (!window.confirm(`هل تريد ${action} حساب المدرس؟`)) return;
    setBusy(true); setError('');
    try {
      if (window.electronAPI?.db) {
        await window.electronAPI.db.upsertUser({ ...selectedTeacher, isActive: !selectedTeacher.isActive });
        await db.reloadDataFromSqlite();
      } else db.updateUser(selectedTeacher.id, { isActive: !selectedTeacher.isActive });
      setNotice(`تم ${action} الحساب.`);
    } catch (e) { notifyError(e); }
    finally { setBusy(false); }
  };

  const changePassword = async () => {
    if (!selectedTeacher || resetPassword.length < 6) { setError('كلمة المرور الجديدة يجب ألا تقل عن 6 أحرف.'); return; }
    setBusy(true); setError('');
    try {
      if (window.electronAPI?.auth?.adminResetUserPassword) {
        const result = await window.electronAPI.auth.adminResetUserPassword(selectedTeacher.id, resetPassword);
        if (!result.success) throw new Error(result.error || 'تعذر تغيير كلمة المرور.');
      } else throw new Error('إعادة تعيين كلمة المرور متاحة من تطبيق سطح المكتب فقط.');
      setResetPassword('');
      setNotice('تم تغيير كلمة المرور بنجاح.');
    } catch (e) { notifyError(e); }
    finally { setBusy(false); }
  };

  const addAssignments = async () => {
    if (!selectedTeacher || !draft.classId || !draft.academicYearId || !draft.subjectId || !draft.sectionIds.length) {
      setError('اختر العام والصف والشعبة أو الشعب والمادة أولاً.'); return;
    }
    const next = [...assignments];
    for (const sectionId of draft.sectionIds) {
      next.push({
        id: `ta-${crypto.randomUUID()}`, teacherId: selectedTeacher.id,
        classId: draft.classId, sectionId, subjectId: draft.subjectId,
        academicYearId: draft.academicYearId, createdAt: new Date().toISOString(),
      });
    }
    setBusy(true); setError('');
    try {
      await persistAssignments(next);
      setDraft(makeDraft(activeYear));
      setNotice(`تمت إضافة ${draft.sectionIds.length} تكليف مستقل.`);
    } catch (e) { notifyError(e); }
    finally { setBusy(false); }
  };

  const removeAssignment = async (assignment: TeacherAssignment) => {
    if (!window.confirm('هل تريد حذف هذا التكليف؟')) return;
    setBusy(true); setError('');
    try {
      await persistAssignments(assignments.filter(item => item.id !== assignment.id));
      setNotice('تم حذف التكليف.');
    } catch (e) { notifyError(e); }
    finally { setBusy(false); }
  };

  const saveEditedAssignment = async () => {
    if (!editDraft) return;
    setBusy(true); setError('');
    try {
      await persistAssignments(assignments.map(item => item.id === editDraft.id ? editDraft : item));
      setEditingId(''); setEditDraft(null); setNotice('تم تعديل التكليف.');
    } catch (e) { notifyError(e); }
    finally { setBusy(false); }
  };

  const copyAssignment = async (source: TeacherAssignment) => {
    const sectionId = copySections[source.id];
    if (!sectionId) { setError('اختر الشعبة المراد نسخ التكليف إليها.'); return; }
    const copy: TeacherAssignment = { ...source, id: `ta-${crypto.randomUUID()}`, sectionId, createdAt: new Date().toISOString() };
    setBusy(true); setError('');
    try {
      await persistAssignments([...assignments, copy]);
      setCopySections(old => ({ ...old, [source.id]: '' }));
      setNotice('تم نسخ التكليف إلى الشعبة المحددة دون تغيير التكليف الأصلي.');
    } catch (e) { notifyError(e); }
    finally { setBusy(false); }
  };

  const allSelected = sectionsForDraft.length > 0 && draft.sectionIds.length === sectionsForDraft.length;
  return <div className="space-y-5" dir="rtl">
    {lanStatus && <section className="mb-5 rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 dark:bg-[#080808] dark:border dark:border-[#242424] text-emerald-600 dark:text-[#00D878]"><Globe className="h-5 w-5" /></div>
          <div><h3 className="font-bold text-sm dark:text-[#FFFFFF]">شبكة المدرسين ورمز الدخول QR</h3><p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">اتصال من الموبايل عبر Hotspot الحاسبة أو راوتر المدرسة</p></div>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${lanStatus.enabled ? 'bg-emerald-50 text-emerald-700 dark:bg-[#080808] dark:border dark:border-[#00D878]/40 dark:text-[#00D878]' : 'bg-rose-50 text-rose-700 dark:bg-[#080808] dark:border dark:border-[#E35D6A]/40 dark:text-[#E35D6A]'}`}>{lanStatus.enabled ? 'خادم المدرسين يعمل' : 'الخادم غير متاح'}</span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <MotionButton type="button" subtleHover onClick={() => setShowTeacherPreview(true)} className="inline-flex items-center gap-2 rounded-xl border border-[#3156C9] bg-[#F8FAFC] hover:bg-[#EDF1F7] dark:border-[#242424] dark:bg-[#080808] dark:hover:bg-[#151515] px-4 py-2.5 text-xs font-bold text-[#3156C9] dark:text-[#00D878] cursor-pointer">
          <Eye className="h-4 w-4" /> معاينة صفحة المدرس
        </MotionButton>
        <MotionButton type="button" subtleHover onClick={openWindowsHotspotSettings} disabled={hotspotOpening} className="inline-flex items-center gap-2 rounded-xl bg-[#3156C9] dark:bg-[#00D878] dark:hover:bg-[#00C06B] px-4 py-2.5 text-xs font-bold text-white dark:text-black disabled:opacity-50 cursor-pointer">
          {hotspotOpening ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Wifi className="h-4 w-4" />}
          {hotspotOpening ? 'جارٍ فتح الإعدادات...' : 'إعداد نقطة اتصال الحاسبة'}
        </MotionButton>
        <MotionButton type="button" subtleHover onClick={() => void refreshLanStatus()} disabled={lanRefreshing} className="inline-flex items-center gap-2 rounded-xl border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] dark:border-[#242424] dark:bg-[#080808] dark:hover:bg-[#151515] px-4 py-2.5 text-xs font-bold text-[#334155] dark:text-[#FFFFFF] disabled:opacity-50 cursor-pointer">
          <RefreshCw className={`h-4 w-4 ${lanRefreshing ? 'animate-spin' : ''}`} /> تحديث الشبكة
        </MotionButton>
      </div>

      {lanStatus.addresses.length > 0 ? <>
        <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="space-y-3">
            <label className="block text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">اختر الشبكة التي سيتصل بها المدرسون
              <select value={selectedLanUrl} onChange={e => setSelectedLanUrl(e.target.value)} className="mt-2 w-full rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] dark:text-[#FFFFFF] p-3 text-sm">
                {lanStatus.addresses.map(item => <option key={item.url} value={item.url}>{item.label} — {item.address}</option>)}
              </select>
            </label>
            {lanStatus.addresses.filter(item => item.url === selectedLanUrl).map(item => <div key={item.url} className="rounded-xl bg-[#F4F6FA] dark:bg-[#080808] dark:border dark:border-[#242424] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><p className="text-xs font-bold dark:text-[#FFFFFF]">{item.label}</p><p dir="ltr" className="mt-1 text-sm font-black text-[#3156C9] dark:text-[#00D878]">{item.url}</p></div>
                <button type="button" onClick={() => navigator.clipboard?.writeText(item.url)} title="نسخ الرابط" className="rounded-lg border border-[#DCE3ED] bg-white hover:bg-[#EDF1F7] text-[#334155] dark:border-[#242424] dark:bg-[#0D0D0D] dark:hover:bg-[#151515] dark:text-[#FFFFFF] p-2 cursor-pointer"><Copy className="h-4 w-4" /></button>
              </div>
            </div>)}
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-6 text-amber-900 dark:border-[#D69B42]/40 dark:bg-[#080808] dark:text-[#D69B42]">
              <p className="font-black">طريقة اتصال المدرس</p>
              <ol className="mr-4 mt-1 list-decimal">
                <li>يشغّل Wi-Fi في الموبايل ويتصل بنفس نقطة الاتصال أو الراوتر.</li>
                <li>يفتح الكاميرا ويمسح رمز QR الظاهر بجانب الرابط.</li>
                <li>تفتح بوابة المدرس في المتصفح، ثم يسجل الدخول بحسابه.</li>
              </ol>
            </div>
          </div>
          <div className="flex flex-col items-center justify-center rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white p-4 dark:bg-white">
            {lanQrImage ? <img src={lanQrImage} alt="رمز QR لبوابة المدرسين" className="h-56 w-56 max-w-full object-contain" /> : <div className="grid h-56 w-56 place-items-center text-slate-400"><QrCode className="h-16 w-16" /></div>}
            <p className="mt-2 text-sm font-black text-slate-800">امسح الرمز لفتح بوابة المدرسين</p>
            <p className="mt-1 text-center text-[11px] text-slate-500">يجب الاتصال بالشبكة المختارة أولاً</p>
          </div>
        </div>
      </> : <div className="mt-4 rounded-xl border border-dashed border-[#CBD5E1] dark:border-[#242424] dark:bg-[#080808] p-4">
        <p className="text-sm font-bold text-[#334155] dark:text-[#FFFFFF]">لم نعثر على عنوان شبكة محلية حالياً.</p>
        <p className="mt-1 text-xs leading-6 text-[#64748B] dark:text-[#A3A3A3]">إذا تريد بث الشبكة من الحاسبة، اضغط «تشغيل نقطة اتصال الحاسبة»، فعّل نقطة الاتصال في Windows، ثم اضغط «تحديث الشبكة». أو اربط الحاسبة بالراوتر ثم حدّث العناوين.</p>
      </div>}
      <p className="mt-3 text-[11px] leading-6 text-[#64748B] dark:text-[#A3A3A3]">ملاحظة: اسم شبكة Wi-Fi وكلمة مرورها تضبطهما من Windows أو الراوتر. إذا طلب جدار حماية Windows السماح للتطبيق، اختر الشبكات الخاصة. يجب إبقاء الحاسبة والبرنامج قيد التشغيل طوال فترة إدخال الدرجات.</p>
    </section>}
    <AnimatePresence>
    {showTeacherPreview && (
      <MotionModal
        key="teacher-preview-modal"
        backdropClassName="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-2 sm:p-5"
        panelClassName="flex max-h-[96vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onBackdropClick={() => setShowTeacherPreview(false)}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3" dir="rtl">
          <div><h3 className="text-sm font-black text-slate-800">معاينة صفحة المدرس</h3><p className="mt-1 text-[11px] text-slate-500">معاينة حساب المدرس التجريبي — جميع الصفوف والمواد والشعب</p></div>
          <button type="button" onClick={() => setShowTeacherPreview(false)} className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 cursor-pointer" aria-label="إغلاق المعاينة"><X className="h-5 w-5" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <TeacherPortalApp previewMode />
        </div>
      </MotionModal>
    )}
    </AnimatePresence>
    <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div><h3 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">التحكم بفترة إدخال الدرجات</h3><p className="mt-1 text-xs text-[#64748B] dark:text-[#A3A3A3]">افتح نوعاً واحداً من الدرجات للمدرسين، وتبقى بقية الدرجات للمعاينة فقط.</p></div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${savedGradeEntryField ? 'bg-emerald-50 text-emerald-700 dark:bg-[#080808] dark:border dark:border-[#00D878]/40 dark:text-[#00D878]' : 'bg-amber-50 text-amber-700 dark:bg-[#080808] dark:border dark:border-[#D69B42]/40 dark:text-[#D69B42]'}`}>{savedGradeEntryField ? 'الإدخال مفتوح' : 'الإدخال مغلق'}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end">
        <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">العام الدراسي
          <select className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]" value={controlYearId} onChange={e=>setControlYearId(e.target.value)}>
            {academicYears.map(y=><option key={y.id} value={y.id}>{y.name}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">نوع الدرجة المسموح بإدخالها
          <select className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]" value={gradeEntryField || ''} onChange={e=>setGradeEntryField(e.target.value || null)}>
            <option value="">إغلاق إدخال الدرجات</option>
            <option value="term1Score">درجة الفصل الأول</option>
            <option value="midtermScore">درجة نصف السنة</option>
            <option value="term2Score">درجة الفصل الثاني</option>
            <option value="finalExamScore">درجة الامتحان النهائي</option>
            <option value="secondRoundScore">درجة الدور الثاني</option>
          </select>
        </label>
        <button type="button" disabled={!controlYearId || controlLoading || controlSaving} onClick={saveGradeEntryPeriod} className="rounded-lg bg-[#3156C9] dark:bg-[#00D878] dark:hover:bg-[#00C06B] px-4 py-2.5 text-xs font-bold text-white dark:text-black disabled:opacity-50 cursor-pointer">{controlSaving ? 'جارٍ الحفظ...' : 'حفظ الفترة'}</button>
      </div>
      <p className="mt-3 text-[11px] leading-6 text-[#64748B] dark:text-[#A3A3A3]">السعي السنوي والدرجة النهائية تُحسب تلقائياً وفق قواعد البرنامج، ولا يفتح المدير إدخالهما يدوياً. يُغلق إدخال الدرجات تلقائياً عند إغلاق البرنامج ويبقى مغلقاً عند إعادة التشغيل حتى يختار المدير فترة جديدة ويضغط «حفظ الفترة».</p>
    </section>
    <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-5">
      <div className="flex items-center gap-3 mb-4"><div className="w-11 h-11 rounded-xl bg-[#3156C9]/10 dark:bg-[#080808] dark:border dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center"><UserPlus className="w-5 h-5" /></div><div><h2 className="text-lg font-black text-[#1E293B] dark:text-[#FFFFFF]">إدارة حسابات المدرسين</h2><p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1">إنشاء الحسابات وتحديد تكليف مستقل لكل مادة وصف وشعبة.</p></div></div>
      {error && <div role="alert" className="mb-3 rounded-xl border border-rose-300 bg-rose-50 dark:bg-[#080808] dark:border-[#E35D6A]/40 p-3 text-sm font-bold text-rose-700 dark:text-[#E35D6A]">{error}</div>}
      {notice && <div role="status" className="mb-3 rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-[#080808] dark:border-[#00D878]/40 p-3 text-sm font-bold text-emerald-700 dark:text-[#00D878]">{notice}</div>}
      <form onSubmit={createTeacher} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">اسم المدرس<input className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]" value={name} onChange={e=>setName(e.target.value)} required /></label>
          <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">اسم المستخدم<input dir="ltr" className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]" value={username} onChange={e=>setUsername(e.target.value)} required /></label>
          <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">كلمة المرور<input dir="ltr" type="password" minLength={6} className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]" value={password} onChange={e=>setPassword(e.target.value)} required /></label>
          <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">تأكيد كلمة المرور<input dir="ltr" type="password" minLength={6} className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} required /></label>
        </div>
        <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] dark:bg-[#080808] p-4 space-y-3">
          <h3 className="font-black text-sm dark:text-[#FFFFFF]">تكليفات أولية (اختياري)</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <label className="text-xs font-bold dark:text-[#A3A3A3]">الصف<select className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#0D0D0D] dark:text-[#FFFFFF]" value={draft.classId} onChange={e=>setDraft({...draft,classId:e.target.value,sectionIds:[],subjectId:''})}><option value="">اختر الصف</option>{classes.filter(c=>!c.isArchived).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <div className="text-xs font-bold dark:text-[#A3A3A3]">الشعب
              <div className="mt-1 max-h-28 overflow-y-auto rounded-lg border border-[#DCE3ED] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#FFFFFF] p-2 space-y-1">
                <label className="flex items-center gap-2"><input type="checkbox" className="dark:accent-[#00D878]" checked={allSelected} disabled={!sectionsForDraft.length} onChange={e=>setDraft({...draft,sectionIds:e.target.checked?sectionsForDraft.map(s=>s.id):[]})}/> تحديد جميع الشعب</label>
                {sectionsForDraft.map(s=><label key={s.id} className="flex items-center gap-2"><input type="checkbox" className="dark:accent-[#00D878]" checked={draft.sectionIds.includes(s.id)} onChange={e=>setDraft({...draft,sectionIds:e.target.checked?[...draft.sectionIds,s.id]:draft.sectionIds.filter(id=>id!==s.id)})}/>{s.name}</label>)}
                {!sectionsForDraft.length && <span className="text-[#94A3B8] dark:text-[#A3A3A3]">اختر الصف لعرض شعبه</span>}
              </div>
            </div>
            <label className="text-xs font-bold dark:text-[#A3A3A3]">المادة<select className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#0D0D0D] dark:text-[#FFFFFF]" value={draft.subjectId} onChange={e=>setDraft({...draft,subjectId:e.target.value})}><option value="">اختر المادة</option>{subjectsForDraft.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="text-xs font-bold dark:text-[#A3A3A3]">العام الدراسي<select className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#0D0D0D] dark:text-[#FFFFFF]" value={draft.academicYearId} onChange={e=>setDraft({...draft,academicYearId:e.target.value})}><option value="">اختر العام</option>{academicYears.map(y=><option key={y.id} value={y.id}>{y.name}</option>)}</select></label>
          </div>
        </div>
        <button disabled={busy} className="rounded-xl bg-[#3156C9] dark:bg-[#00D878] dark:hover:bg-[#00C06B] px-5 py-3 text-sm font-black text-white dark:text-black disabled:opacity-50 cursor-pointer">{busy?'جارٍ الحفظ...':'إنشاء حساب المدرس'}</button>
      </form>
    </section>

    <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-5">
      <h3 className="font-black mb-3 dark:text-[#FFFFFF]">حسابات المدرسين</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {teachers.map(teacher=><motion.button
          type="button"
          key={teacher.id}
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.985 }}
          transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
          onClick={()=>loadAssignments(teacher.id)}
          className={`text-right rounded-xl border p-3 transition-colors cursor-pointer ${selectedTeacherId===teacher.id?'border-[#3156C9] dark:border-[#00D878] bg-[#3156C9]/5 dark:bg-[#080808]':'border-[#DCE3ED] dark:border-[#242424] dark:bg-[#080808] hover:border-[#3156C9]/50 dark:hover:border-[#00D878]/50'}`}
        >
          <div className="font-bold text-sm dark:text-[#FFFFFF]">{teacher.fullName || teacher.username}</div><div className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1" dir="ltr">@{teacher.username}</div><div className={`text-xs font-bold mt-2 ${teacher.isActive?'text-emerald-600 dark:text-[#00D878]':'text-rose-500 dark:text-[#E35D6A]'}`}>{teacher.isActive?'مفعّل':'معطّل'}</div>
        </motion.button>)}
        {!teachers.length && <p className="text-sm text-[#64748B] dark:text-[#A3A3A3]">لا توجد حسابات مدرسين بعد.</p>}
      </div>
    </section>

    {selectedTeacher && <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-5 space-y-4">
      <div className="flex items-center justify-between gap-2"><h3 className="font-black dark:text-[#FFFFFF]">إدارة حساب: {selectedTeacher.fullName || selectedTeacher.username}</h3><button type="button" onClick={()=>{setSelectedTeacherId('');setAssignments([]);}} className="text-xs text-[#64748B] dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] cursor-pointer"><X className="inline w-4 h-4"/> إغلاق</button></div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        <label className="text-xs font-bold dark:text-[#A3A3A3]">اسم المدرس<input className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]" value={editName} onChange={e=>setEditName(e.target.value)}/></label>
        <label className="text-xs font-bold dark:text-[#A3A3A3]">اسم المستخدم<input dir="ltr" className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]" value={editUsername} onChange={e=>setEditUsername(e.target.value)}/></label>
        <div className="flex items-end gap-2"><button type="button" disabled={busy} onClick={saveProfile} className="rounded-lg bg-[#3156C9] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black px-3 py-2 text-xs font-bold cursor-pointer"><Save className="inline w-4 h-4"/> حفظ البيانات</button><button type="button" disabled={busy} onClick={toggleTeacher} className="rounded-lg border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] text-[#334155] dark:border-[#242424] dark:bg-[#080808] dark:hover:bg-[#151515] dark:text-[#FFFFFF] px-3 py-2 text-xs font-bold cursor-pointer"><Power className="inline w-4 h-4"/> {selectedTeacher.isActive?'تعطيل':'تفعيل'}</button></div>
      </div>
      <div className="flex flex-col sm:flex-row gap-2"><input type="password" minLength={6} placeholder="كلمة المرور الجديدة (6 أحرف على الأقل)" className="flex-1 rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]" value={resetPassword} onChange={e=>setResetPassword(e.target.value)}/><button type="button" disabled={busy} onClick={changePassword} className="rounded-lg border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] text-[#334155] dark:border-[#242424] dark:bg-[#080808] dark:hover:bg-[#151515] dark:text-[#FFFFFF] px-3 py-2 text-xs font-bold cursor-pointer"><KeyRound className="inline w-4 h-4"/> إعادة تعيين كلمة المرور</button></div>
      <div className="border-t border-[#DCE3ED] dark:border-[#242424] pt-4 space-y-3">
        <h4 className="font-black text-sm dark:text-[#FFFFFF]">إضافة تكليف جديد</h4>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <label className="text-xs font-bold dark:text-[#A3A3A3]">الصف<select className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]" value={draft.classId} onChange={e=>setDraft({...draft,classId:e.target.value,sectionIds:[],subjectId:''})}><option value="">اختر الصف</option>{classes.filter(c=>!c.isArchived).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <div className="text-xs font-bold dark:text-[#A3A3A3]">الشعب
            <div className="mt-1 max-h-24 overflow-y-auto rounded-lg border border-[#DCE3ED] dark:border-[#242424] dark:bg-[#080808] dark:text-[#FFFFFF] p-2 space-y-1">
              <label className="flex items-center gap-2"><input type="checkbox" className="dark:accent-[#00D878]" checked={allSelected} disabled={!sectionsForDraft.length} onChange={e=>setDraft({...draft,sectionIds:e.target.checked?sectionsForDraft.map(s=>s.id):[]})}/> تحديد جميع الشعب</label>
              {sectionsForDraft.map(s=><label key={s.id} className="flex items-center gap-2"><input type="checkbox" className="dark:accent-[#00D878]" checked={draft.sectionIds.includes(s.id)} onChange={e=>setDraft({...draft,sectionIds:e.target.checked?[...draft.sectionIds,s.id]:draft.sectionIds.filter(id=>id!==s.id)})}/>{s.name}</label>)}
            </div>
          </div>
          <label className="text-xs font-bold dark:text-[#A3A3A3]">المادة<select className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]" value={draft.subjectId} onChange={e=>setDraft({...draft,subjectId:e.target.value})}><option value="">اختر المادة</option>{subjectsForDraft.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="text-xs font-bold dark:text-[#A3A3A3]">العام الدراسي<select className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]" value={draft.academicYearId} onChange={e=>setDraft({...draft,academicYearId:e.target.value})}><option value="">اختر العام</option>{academicYears.map(y=><option key={y.id} value={y.id}>{y.name}</option>)}</select></label>
        </div>
        <button type="button" disabled={busy} onClick={addAssignments} className="rounded-lg bg-[#3156C9] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black px-4 py-2 text-xs font-bold cursor-pointer"><Plus className="inline w-4 h-4"/> إضافة التكليفات المحددة</button>
      </div>
      <div className="border-t border-[#DCE3ED] dark:border-[#242424] pt-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-black text-sm dark:text-[#FFFFFF]">تكليفات المدرس ({assignments.length})</h4><div className="flex flex-wrap gap-2"><input placeholder="بحث..." value={search} onChange={e=>setSearch(e.target.value)} className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF] text-xs"/><select value={filterClass} onChange={e=>setFilterClass(e.target.value)} className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF] text-xs"><option value="">كل الصفوف</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><select value={filterSubject} onChange={e=>setFilterSubject(e.target.value)} className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF] text-xs"><option value="">كل المواد</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></div></div>
        <div className="overflow-x-auto"><table className="w-full text-xs text-right"><thead><tr className="bg-[#F4F6FA] dark:bg-[#151515] dark:text-[#FFFFFF]"><th className="p-3">العام</th><th className="p-3">الصف</th><th className="p-3">الشعبة</th><th className="p-3">المادة</th><th className="p-3">الإجراءات</th></tr></thead><tbody>
          {visibleAssignments.map(item=><React.Fragment key={item.id}><tr className="border-b border-[#DCE3ED] dark:border-[#242424]"><td className="p-3">{academicYears.find(y=>y.id===item.academicYearId)?.name || 'عام غير معروف'}</td><td className="p-3">{classes.find(c=>c.id===item.classId)?.name || 'صف غير معروف'}</td><td className="p-3">{sections.find(s=>s.id===item.sectionId)?.name || 'بدون شعبة'}</td><td className="p-3">{subjects.find(s=>s.id===item.subjectId)?.name || 'مادة غير معروفة'}</td><td className="p-3"><div className="flex flex-wrap gap-1"><button type="button" onClick={()=>{setEditingId(editingId===item.id?'':item.id);setEditDraft({...item});}} className="rounded border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] text-[#334155] dark:border-[#242424] dark:bg-[#080808] dark:hover:bg-[#151515] dark:text-[#FFFFFF] px-2 py-1 cursor-pointer"><Edit2 className="inline w-3 h-3"/> تعديل</button><button type="button" onClick={()=>removeAssignment(item)} className="rounded border border-rose-300 bg-rose-50 hover:bg-rose-100 dark:border-[#E35D6A]/40 dark:bg-[#080808] dark:hover:bg-[#151515] text-rose-600 dark:text-[#E35D6A] px-2 py-1 cursor-pointer"><Trash2 className="inline w-3 h-3"/> حذف</button></div></td></tr>
          {editingId===item.id && editDraft && <tr><td colSpan={5} className="p-3 bg-[#F4F6FA] dark:bg-[#080808]"><div className="flex flex-wrap gap-2"><select className="rounded border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#0D0D0D] dark:text-[#FFFFFF]" value={editDraft.classId} onChange={e=>setEditDraft({...editDraft,classId:e.target.value,sectionId:'',subjectId:''})}><option value="">الصف</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><select className="rounded border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#0D0D0D] dark:text-[#FFFFFF]" value={editDraft.sectionId} onChange={e=>setEditDraft({...editDraft,sectionId:e.target.value})}><option value="">الشعبة</option>{sections.filter(s=>s.classId===editDraft.classId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><select className="rounded border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#0D0D0D] dark:text-[#FFFFFF]" value={editDraft.subjectId} onChange={e=>setEditDraft({...editDraft,subjectId:e.target.value})}><option value="">المادة</option>{subjects.filter(s=>s.classId===editDraft.classId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><select className="rounded border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#0D0D0D] dark:text-[#FFFFFF]" value={editDraft.academicYearId} onChange={e=>setEditDraft({...editDraft,academicYearId:e.target.value})}>{academicYears.map(y=><option key={y.id} value={y.id}>{y.name}</option>)}</select><button type="button" onClick={saveEditedAssignment} className="rounded bg-[#3156C9] dark:bg-[#00D878] dark:text-black text-white px-3 py-2 font-bold cursor-pointer">حفظ</button></div></td></tr>}
          <tr className="border-b border-[#DCE3ED] dark:border-[#242424]"><td colSpan={5} className="px-3 pb-2 text-[11px] text-[#64748B] dark:text-[#A3A3A3]"><div className="flex items-center gap-2"><Copy className="w-3 h-3"/><span>نسخ إلى شعبة:</span><select className="rounded border border-[#DCE3ED] dark:border-[#242424] p-1 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]" value={copySections[item.id]||''} onChange={e=>setCopySections(old=>({...old,[item.id]:e.target.value}))}><option value="">اختر شعبة أخرى</option>{sections.filter(s=>s.classId===item.classId && s.id!==item.sectionId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><button type="button" onClick={()=>copyAssignment(item)} className="rounded border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] text-[#334155] dark:border-[#242424] dark:bg-[#080808] dark:hover:bg-[#151515] dark:text-[#FFFFFF] px-2 py-1 cursor-pointer">نسخ التكليف</button></div></td></tr>
          </React.Fragment>)}
          {!visibleAssignments.length && <tr><td colSpan={5} className="p-5 text-center text-[#64748B] dark:text-[#A3A3A3]">لا توجد تكليفات مطابقة.</td></tr>}
        </tbody></table></div>
      </div>
    </section>}
  </div>;
};
