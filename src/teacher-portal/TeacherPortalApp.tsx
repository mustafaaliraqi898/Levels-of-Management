import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, GraduationCap, KeyRound, LogOut, RefreshCw, ShieldCheck, Sun, Moon, UserRound, Save, LockKeyhole, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { MotionButton } from '../motion/primitives';
import { EASE_OUT_EXPO } from '../motion/tokens';

type GradeField = 'term1Score' | 'midtermScore' | 'term2Score' | 'finalExamScore' | 'secondRoundScore';
type GradeValueField = GradeField | 'termYearlyScore' | 'finalScore' | 'secondRoundFinalScore';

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
  teacher: {
    id: string;
    username: string;
    fullName: string;
    gradeEntryEnabled?: boolean;
    mustChangePassword: boolean;
  };
  assignments: Assignment[];
};

type RosterStudent = {
  id: string;
  name: string;
  seatNumber: number;
  term1Score: number | null;
  midtermScore: number | null;
  term2Score: number | null;
  termYearlyScore: number | null;
  finalExamScore: number | null;
  finalScore: number | null;
  secondRoundScore: number | null;
  secondRoundFinalScore: number | null;
};

type RosterData = {
  assignment: Assignment & { classType?: string };
  students: RosterStudent[];
  gradeEntryControl: { activeField: GradeField | null; updatedAt?: string | null };
  gradeEntryEnabled?: boolean;
};

const gradeLabels: Record<GradeValueField, string> = {
  term1Score: 'الفصل الأول',
  midtermScore: 'نصف السنة',
  term2Score: 'الفصل الثاني',
  termYearlyScore: 'السعي السنوي',
  finalExamScore: 'الامتحان النهائي',
  finalScore: 'الدرجة النهائية',
  secondRoundScore: 'الدور الثاني',
  secondRoundFinalScore: 'نهائي الدور الثاني',
};

const gradeColumns: GradeValueField[] = [
  'term1Score', 'midtermScore', 'term2Score', 'termYearlyScore',
  'finalExamScore', 'finalScore', 'secondRoundScore', 'secondRoundFinalScore',
];

const demoClassCatalog = [
  { id: 'demo-class-1', name: 'الأول المتوسط', subjects: ['اللغة العربية', 'التربية الإسلامية', 'اللغة الإنجليزية', 'الرياضيات', 'العلوم'] },
  { id: 'demo-class-2', name: 'الثاني المتوسط', subjects: ['اللغة العربية', 'التربية الإسلامية', 'اللغة الإنجليزية', 'الرياضيات', 'العلوم'] },
  { id: 'demo-class-3', name: 'الثالث المتوسط', subjects: ['اللغة العربية', 'التربية الإسلامية', 'اللغة الإنجليزية', 'الرياضيات', 'الفيزياء', 'الكيمياء', 'الأحياء'] },
  { id: 'demo-class-4', name: 'الرابع العلمي', subjects: ['اللغة العربية', 'التربية الإسلامية', 'اللغة الإنجليزية', 'الرياضيات', 'الفيزياء', 'الكيمياء', 'الأحياء'] },
  { id: 'demo-class-5', name: 'الخامس العلمي', subjects: ['اللغة العربية', 'التربية الإسلامية', 'اللغة الإنجليزية', 'الرياضيات', 'الفيزياء', 'الكيمياء', 'الأحياء'] },
  { id: 'demo-class-6', name: 'السادس العلمي', subjects: ['اللغة العربية', 'التربية الإسلامية', 'اللغة الإنجليزية', 'الرياضيات', 'الفيزياء', 'الكيمياء', 'الأحياء'] },
  { id: 'demo-class-7', name: 'الرابع الأدبي', subjects: ['اللغة العربية', 'التربية الإسلامية', 'اللغة الإنجليزية', 'التاريخ', 'الجغرافية', 'الرياضيات'] },
  { id: 'demo-class-8', name: 'الخامس الأدبي', subjects: ['اللغة العربية', 'التربية الإسلامية', 'اللغة الإنجليزية', 'التاريخ', 'الجغرافية', 'الاقتصاد'] },
  { id: 'demo-class-9', name: 'السادس الأدبي', subjects: ['اللغة العربية', 'التربية الإسلامية', 'اللغة الإنجليزية', 'التاريخ', 'الجغرافية', 'الفلسفة'] },
];

const demoSections = [
  { id: 'demo-section-a', name: 'أ' },
  { id: 'demo-section-b', name: 'ب' },
  { id: 'demo-section-c', name: 'ج' },
];

const demoAssignments: Assignment[] = demoClassCatalog.flatMap((classItem) =>
  classItem.subjects.flatMap((subjectName, subjectIndex) =>
    demoSections.map((section) => ({
      id: `demo-${classItem.id}-subject-${subjectIndex}-${section.id}`,
      academicYearId: 'demo-year-2026',
      academicYearName: '2026-2027 (تجريبي)',
      classId: classItem.id,
      className: classItem.name,
      sectionId: section.id,
      sectionName: section.name,
      subjectId: `${classItem.id}-subject-${subjectIndex}`,
      subjectName,
      maxScore: 100,
      passScore: 50,
    })),
  ),
);

const demoStudentNames = [
  'أحمد محمد علي', 'حسين كريم عباس', 'مصطفى سعد جاسم', 'علي قاسم محمود',
  'محمد فاضل حسن', 'يوسف ناصر عبد', 'عباس حيدر مهدي', 'سجاد أحمد خليل',
  'كرار صباح جبار', 'مرتضى سالم كاظم', 'حيدر وليد حسين', 'منتظر عادل رزاق',
];

function createDemoRoster(assignment: Assignment): RosterData {
  const students: RosterStudent[] = demoStudentNames.map((name, index) => {
    const term1Score = index % 4 === 0 ? null : 62 + ((index * 7) % 35);
    const midtermScore = index % 5 === 0 ? null : 60 + ((index * 9) % 38);
    const term2Score = index % 3 === 0 ? null : 58 + ((index * 11) % 40);
    const completedTerms = [term1Score, midtermScore, term2Score].filter((value): value is number => value !== null);
    const termYearlyScore = completedTerms.length === 3
      ? Math.round(completedTerms.reduce((sum, value) => sum + value, 0) / 3)
      : null;
    const finalExamScore = index % 4 === 1 ? null : 55 + ((index * 5) % 44);
    const finalScore = termYearlyScore !== null && finalExamScore !== null
      ? Math.round((termYearlyScore + finalExamScore) / 2)
      : null;
    const secondRoundScore = index % 6 === 0 ? 65 + (index % 20) : null;
    return {
      id: `demo-student-${index + 1}`,
      name,
      seatNumber: index + 1,
      term1Score,
      midtermScore,
      term2Score,
      termYearlyScore,
      finalExamScore,
      finalScore,
      secondRoundScore,
      secondRoundFinalScore: null,
    };
  });
  return {
    assignment,
    students,
    gradeEntryControl: { activeField: 'term1Score', updatedAt: null },
  };
}

async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
  } catch {
    throw new Error('تعذر الاتصال ببرنامج الإدارة؛ إدخال الدرجات مغلق عند إغلاق البرنامج أو انقطاع الشبكة.');
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'تعذر الاتصال بالخادم.');
  return payload as T;
}

const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10';
const cardClass = 'rounded-2xl border border-slate-200 bg-white shadow-sm';

export default function TeacherPortalApp({ previewMode = false }: { previewMode?: boolean } = {}) {
  const [workspace, setWorkspace] = useState<Workspace | null>(() => previewMode ? {
    teacher: { id: 'demo-teacher', username: 'demo.teacher', fullName: 'المدرس التجريبي', mustChangePassword: false },
    assignments: demoAssignments,
  } : null);
  const [loading, setLoading] = useState(!previewMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dark, setDark] = useState(false);
  const [selectedYearId, setSelectedYearId] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [roster, setRoster] = useState<RosterData | null>(null);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState('');
  const [saveNotice, setSaveNotice] = useState('');
  const [savingStudentId, setSavingStudentId] = useState('');
  const loggedOutRef = useRef(false);

  const loadWorkspace = async () => {
    setLoading(true);
    try {
      const result = await api<{ success: boolean; workspace: Workspace }>('/api/teacher/me');
      loggedOutRef.current = false;
      setWorkspace(result.workspace);
      setError('');
    } catch (e) {
      setWorkspace(null);
      if (e instanceof Error && !e.message.includes('انتهت جلسة')) setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (previewMode) {
      setSelectedYearId('demo-year-2026');
      setSelectedClassId('demo-class-5');
      setSelectedSubjectId('demo-class-5-subject-3');
      setLoading(false);
      setSaveNotice('أنت الآن تستخدم الحساب التجريبي demo.teacher. كل البيانات المعروضة افتراضية ولا تُحفظ في قاعدة بيانات المدرسة.');
    } else {
      void loadWorkspace();
    }
  }, [previewMode]);

  const sendPresenceHeartbeat = useCallback(async () => {
    if (previewMode) return;
    try {
      const response = await fetch('/api/teacher/heartbeat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page: 'grade_entry' }),
      });
      if (response.status === 401 || response.status === 403) {
        const errPayload = await response.json().catch(() => ({}));
        setWorkspace(null);
        setRoster(null);
        if (errPayload?.error) setError(errPayload.error);
        return;
      }
      if (!response.ok) return;
      const payload = await response.json().catch(() => null);
      if (payload && typeof payload.gradeEntryEnabled === 'boolean') {
        const nextEnabled = payload.gradeEntryEnabled;
        setWorkspace((current) =>
          current
            ? {
                ...current,
                teacher: { ...current.teacher, gradeEntryEnabled: nextEnabled },
              }
            : current
        );
        setRoster((current) =>
          current
            ? {
                ...current,
                teacherPermission: { gradeEntryEnabled: nextEnabled },
              }
            : current
        );
      }
    } catch {
      // Non-fatal network hiccup; next heartbeat retries automatically
    }
  }, [previewMode]);

  const teacherSessionId = workspace?.teacher?.id || '';

  useEffect(() => {
    if (previewMode || !teacherSessionId) return;
    let active = true;
    loggedOutRef.current = false;

    const triggerHeartbeat = () => {
      if (!active || loggedOutRef.current) return;
      void sendPresenceHeartbeat();
    };

    const sendDisconnect = () => {
      if (loggedOutRef.current || typeof fetch !== 'function') return;
      try {
        void fetch('/api/teacher/disconnect', {
          method: 'POST',
          keepalive: true,
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        }).catch(() => {});
      } catch {
        // Ignore teardown fetch errors
      }
    };

    triggerHeartbeat();
    const interval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
        triggerHeartbeat();
      }
    }, 25000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerHeartbeat();
      }
    };
    const handleUnload = () => {
      sendDisconnect();
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', handleUnload);
      window.addEventListener('beforeunload', handleUnload);
    }

    return () => {
      active = false;
      clearInterval(interval);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handleUnload);
        window.removeEventListener('beforeunload', handleUnload);
      }
      sendDisconnect();
    };
  }, [previewMode, teacherSessionId, sendPresenceHeartbeat]);

  const isTeacherLoggedIn = Boolean(workspace && !previewMode);

  useEffect(() => {
    if (!isTeacherLoggedIn) return;
    let active = true;

    const sendHeartbeat = async () => {
      try {
        const res = await fetch('/api/teacher/heartbeat', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ page: 'grade_entry' }),
        });
        if (!active) return;
        const payload = await res.json().catch(() => ({}));
        if (res.status === 401 || res.status === 403) {
          setWorkspace(null);
          setRoster(null);
          if (payload?.error) setError(payload.error);
          return;
        }
        if (res.ok && typeof payload.gradeEntryEnabled === 'boolean') {
          const nextAllowed = payload.gradeEntryEnabled;
          setWorkspace((current) =>
            current
              ? {
                  ...current,
                  teacher: { ...current.teacher, gradeEntryEnabled: nextAllowed },
                }
              : current
          );
          setRoster((current) =>
            current ? { ...current, gradeEntryEnabled: nextAllowed } : current
          );
        }
      } catch {
        // Keep current view on transient network drop; server timeout sweeps stale presence.
      }
    };

    const notifyDisconnect = () => {
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          const blob = new Blob(['{}'], { type: 'application/json' });
          navigator.sendBeacon('/api/teacher/disconnect', blob);
          return;
        }
        void fetch('/api/teacher/disconnect', {
          method: 'POST',
          credentials: 'same-origin',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
      } catch {
        // Ignore unload errors
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void sendHeartbeat();
      }
    };

    void sendHeartbeat();
    const timer = window.setInterval(() => {
      void sendHeartbeat();
    }, 25_000);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', notifyDisconnect);
    window.addEventListener('beforeunload', notifyDisconnect);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', notifyDisconnect);
      window.removeEventListener('beforeunload', notifyDisconnect);
    };
  }, [isTeacherLoggedIn]);

  const workspaceTeacherId = workspace?.teacher?.id || '';

  // Heartbeat & clean disconnect tracking: active ONLY after login and opening grade_entry view
  useEffect(() => {
    if (previewMode || !workspaceTeacherId) return;

    let cancelled = false;
    const sendHeartbeat = async () => {
      try {
        const res = await api<{ success: boolean; gradeEntryEnabled?: boolean }>(
          '/api/teacher/heartbeat',
          {
            method: 'POST',
            body: JSON.stringify({ page: 'grade_entry' }),
          },
        );
        if (cancelled) return;
        if (typeof res.gradeEntryEnabled === 'boolean') {
          const nextEnabled = res.gradeEntryEnabled;
          setWorkspace((current) =>
            current && current.teacher.gradeEntryEnabled !== nextEnabled
              ? { ...current, teacher: { ...current.teacher, gradeEntryEnabled: nextEnabled } }
              : current
          );
          setRoster((current) =>
            current && current.gradeEntryEnabled !== nextEnabled
              ? { ...current, gradeEntryEnabled: nextEnabled }
              : current
          );
        }
      } catch (e) {
        if (cancelled) return;
        if (e instanceof Error && (e.message.includes('تعطيل حساب') || e.message.includes('انتهت جلسة'))) {
          setWorkspace(null);
          setRoster(null);
          setError(e.message);
        }
      }
    };

    void sendHeartbeat();
    const timer = setInterval(() => {
      void sendHeartbeat();
    }, 25000);

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void sendHeartbeat();
      }
    };

    const sendDisconnect = () => {
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          const blob = new Blob([JSON.stringify({ page: 'grade_entry' })], { type: 'application/json' });
          navigator.sendBeacon('/api/teacher/disconnect', blob);
          return;
        }
      } catch {
        // Fallback to keepalive fetch
      }
      try {
        void fetch('/api/teacher/disconnect', {
          method: 'POST',
          credentials: 'same-origin',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
      } catch {
        // Ignore best-effort disconnect errors
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', sendDisconnect);
      window.addEventListener('beforeunload', sendDisconnect);
    }

    return () => {
      cancelled = true;
      clearInterval(timer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', sendDisconnect);
        window.removeEventListener('beforeunload', sendDisconnect);
      }
    };
  }, [previewMode, workspaceTeacherId]);

  const assignments = workspace?.assignments || [];
  const years = useMemo(() => {
    const map = new Map<string, string>();
    assignments.forEach((item) => map.set(item.academicYearId, item.academicYearName));
    return Array.from(map, ([id, name]) => ({ id, name }));
  }, [assignments]);

  useEffect(() => {
    if (!selectedYearId && years.length) setSelectedYearId(years[0].id);
  }, [years, selectedYearId]);

  const yearAssignments = useMemo(
    () => assignments.filter((item) => item.academicYearId === selectedYearId),
    [assignments, selectedYearId],
  );

  const classes = useMemo(() => {
    const map = new Map<string, string>();
    yearAssignments.forEach((item) => map.set(item.classId, item.className));
    return Array.from(map, ([id, name]) => ({ id, name }));
  }, [yearAssignments]);

  useEffect(() => {
    if (!classes.some((item) => item.id === selectedClassId)) {
      setSelectedClassId(classes[0]?.id || '');
    }
  }, [classes, selectedClassId]);

  const subjects = useMemo(() => {
    const map = new Map<string, string>();
    yearAssignments.filter((item) => item.classId === selectedClassId)
      .forEach((item) => map.set(item.subjectId, item.subjectName));
    return Array.from(map, ([id, name]) => ({ id, name }));
  }, [yearAssignments, selectedClassId]);

  useEffect(() => {
    if (!subjects.some((item) => item.id === selectedSubjectId)) {
      setSelectedSubjectId(subjects[0]?.id || '');
    }
  }, [subjects, selectedSubjectId]);

  useEffect(() => {
    setRoster(null);
    setSelectedAssignmentId('');
    setRosterError('');
  }, [selectedYearId, selectedClassId, selectedSubjectId]);

  const selectedAssignments = yearAssignments.filter((item) =>
    item.classId === selectedClassId && item.subjectId === selectedSubjectId
  );
  const sections = useMemo(() => {
    const map = new Map<string, Assignment>();
    selectedAssignments.forEach((item) => map.set(item.sectionId || 'no-section', item));
    return Array.from(map.values());
  }, [selectedAssignments]);

  const openRoster = async (assignmentId: string) => {
    setRosterLoading(true);
    setRosterError('');
    setSaveNotice('');
    setSelectedAssignmentId(assignmentId);
    try {
      if (previewMode) {
        const assignment = demoAssignments.find((item) => item.id === assignmentId);
        if (!assignment) throw new Error('التكليف التجريبي غير موجود.');
        setRoster(createDemoRoster(assignment));
        setSaveNotice('سجل تجريبي للعرض فقط — أي تعديل يبقى داخل المعاينة ولا يُرسل إلى قاعدة البيانات.');
      } else {
        const result = await api<RosterData & { success: boolean }>(`/api/teacher/assignments/${encodeURIComponent(assignmentId)}/roster`);
        setRoster(result);
        if (typeof result.gradeEntryEnabled === 'boolean') {
          setWorkspace((current) =>
            current ? { ...current, teacher: { ...current.teacher, gradeEntryEnabled: result.gradeEntryEnabled } } : current
          );
        }
      }
    } catch (e) {
      setRoster(null);
      setRosterError(e instanceof Error ? e.message : 'تعذر تحميل سجل الطلاب.');
    } finally {
      setRosterLoading(false);
    }
  };

  const saveGrade = async (studentId: string, field: GradeField, rawValue: string) => {
    if (!roster) return;
    const normalized = rawValue.trim()
      .replace(/[٠-٩]/g, (digit) => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit).toString())
      .replace(/[٫،]/g, '.');
    const value = normalized === '' ? null : Number(normalized);
    if (value !== null && (!Number.isFinite(value) || value < 0 || value > Number(roster.assignment.maxScore || 100))) {
      setRosterError(`الدرجة يجب أن تكون رقماً بين 0 و ${roster.assignment.maxScore || 100}.`);
      return;
    }

    setSavingStudentId(studentId);
    setRosterError('');
    setSaveNotice('');
    try {
      if (previewMode) {
        setRoster((current) => current ? {
          ...current,
          students: current.students.map((student) => {
            if (student.id !== studentId) return student;
            const updated = { ...student, [field]: value } as RosterStudent;
            const terms = [updated.term1Score, updated.midtermScore, updated.term2Score];
            if (terms.every((score) => score !== null && score !== undefined)) {
              const average = terms.reduce<number>((sum, score) => sum + Number(score), 0) / 3;
              updated.termYearlyScore = Math.floor(average + 0.5);
            } else {
              updated.termYearlyScore = null;
            }
            if (updated.termYearlyScore !== null && updated.finalExamScore !== null) {
              updated.finalScore = Math.floor((updated.termYearlyScore + updated.finalExamScore) / 2 + 0.5);
            } else {
              updated.finalScore = null;
            }
            return updated;
          }),
        } : current);
        setSaveNotice('تم تحديث الدرجة والحسابات المشتقة داخل المعاينة فقط — لم يتم حفظ أي بيانات فعلية.');
        return;
      }
      const result = await api<{ success: boolean; record: Record<string, any> }>(
        `/api/teacher/assignments/${encodeURIComponent(roster.assignment.id)}/grades/${encodeURIComponent(studentId)}`,
        { method: 'PUT', body: JSON.stringify({ field, value }) },
      );
      setRoster((current) => current ? {
        ...current,
        students: current.students.map((student) => student.id === studentId
          ? { ...student, ...result.record }
          : student),
      } : current);
      setSaveNotice('تم حفظ الدرجة وتحديث السعي تلقائياً.');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'تعذر حفظ الدرجة.';
      if (message.includes('إيقاف صلاحية إدخال الدرجات')) {
        setWorkspace((current) =>
          current ? { ...current, teacher: { ...current.teacher, gradeEntryEnabled: false } } : current
        );
      }
      await openRoster(roster.assignment.id);
      setRosterError(message);
    } finally {
      setSavingStudentId('');
    }
  };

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
    if (previewMode) {
      setRoster(null);
      setSelectedAssignmentId('');
      setSaveNotice('تم إغلاق سجل المعاينة. يمكنك اختيار شعبة أخرى.');
      return;
    }
    setBusy(true);
    try { await api('/api/teacher/logout', { method: 'POST', body: '{}' }); }
    catch { /* local screen is cleared even if the network drops */ }
    setWorkspace(null);
    setRoster(null);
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
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
          className="mx-auto flex min-h-[75vh] max-w-md flex-col justify-center"
        >
          <div className="mb-6 flex justify-end">
            <MotionButton onClick={() => setDark(!dark)} className="rounded-xl border border-slate-300 p-2 cursor-pointer" aria-label="تبديل المظهر">
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </MotionButton>
          </div>
          <div className="mb-6 text-center">
            <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/20">
              <GraduationCap size={34} />
            </div>
            <h1 className="text-2xl font-black">بوابة المدرّس</h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">نظام إدارة الدرجات المدرسية — الشبكة الداخلية</p>
          </div>
          <form onSubmit={previewMode ? (event) => event.preventDefault() : login} className={`${cardClass} space-y-4 p-6 dark:border-slate-700 dark:bg-slate-800`}>
            <div className="flex items-center gap-2 text-sm font-bold"><ShieldCheck className="text-blue-600" size={18} /> تسجيل الدخول بحساب المدرّس</div>
            <label className="block space-y-2 text-sm font-bold">
              اسم المستخدم
              <input autoComplete="username" className={inputClass} value={username} onChange={(e) => setUsername(e.target.value)} required disabled={previewMode} />
            </label>
            <label className="block space-y-2 text-sm font-bold">
              كلمة المرور
              <input type="password" autoComplete="current-password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} required disabled={previewMode} />
            </label>
            {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
            <MotionButton disabled={busy || previewMode} className="w-full rounded-xl bg-blue-600 px-4 py-3 font-bold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 cursor-pointer">
              {previewMode ? 'زر الدخول — معاينة فقط' : busy ? 'جارٍ تسجيل الدخول...' : 'دخول'}
            </MotionButton>
          </form>
          <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">{previewMode ? 'هذه معاينة لشاشة تسجيل الدخول التي تظهر للمدرس بعد مسح رمز QR. تسجيل الدخول غير مفعّل في المعاينة.' : 'هذه البوابة تعمل داخل شبكة المدرسة فقط.'}</p>
        </motion.div>
      </div>
    );
  }

  const activeField = roster?.gradeEntryControl?.activeField || null;
  const teacherGradeEntryEnabled =
    workspace.teacher.gradeEntryEnabled !== false &&
    (roster ? roster.gradeEntryEnabled !== false : true);
  const effectiveEditableField = teacherGradeEntryEnabled ? activeField : null;
  const gradeEntryEnabled =
    previewMode ||
    (workspace.teacher.gradeEntryEnabled !== false &&
      (roster ? roster.gradeEntryEnabled !== false : true));

  return (
    <div dir="rtl" className={`min-h-screen ${rootClass}`}>
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-blue-600 text-white"><GraduationCap size={25} /></div>
            <div><h1 className="font-black">بوابة المدرّس</h1><p className="text-xs text-slate-500 dark:text-slate-400">{previewMode ? 'حساب تجريبي — عرض جميع المواد والشعب' : 'نظام إدارة الدرجات المدرسية'}</p></div>
          </div>
          <div className="flex items-center gap-2">
            <MotionButton onClick={() => setDark(!dark)} className="rounded-xl border border-slate-200 p-2 dark:border-slate-700 cursor-pointer" aria-label="تبديل المظهر">{dark ? <Sun size={18} /> : <Moon size={18} />}</MotionButton>
            <MotionButton onClick={logout} disabled={busy} className="flex items-center gap-2 rounded-xl border border-rose-200 px-3 py-2 text-sm font-bold text-rose-600 dark:border-rose-900 cursor-pointer"><LogOut size={16} /> خروج</MotionButton>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-7">
        {!gradeEntryEnabled && (
          <div
            role="status"
            data-grade-entry-stopped-banner="true"
            className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-black text-amber-900 shadow-sm dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />
            <div>
              <p>تم إيقاف صلاحية إدخال الدرجات من قبل مدير النظام. يمكنك معاينة البيانات فقط.</p>
            </div>
          </div>
        )}

        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          className="rounded-3xl bg-gradient-to-l from-blue-900 via-blue-700 to-blue-500 p-6 text-white shadow-lg shadow-blue-900/10 sm:p-8"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-blue-100"><UserRound size={15} /> {previewMode ? 'حساب تجريبي شامل' : 'حساب مدرس مستقل'}</div>
          <h2 className="mt-3 text-2xl font-black sm:text-3xl">أهلاً وسهلاً، {workspace.teacher.fullName || workspace.teacher.username}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-blue-100">{previewMode ? 'هذا حساب تجريبي يتيح استعراض جميع الصفوف والمواد والشعب. بيانات الطلاب والدرجات افتراضية.' : 'اختر العام والصف والمادة من تكليفاتك لعرض الشعب التابعة لها. لا تظهر لك إلا المواد والصفوف المسندة إلى حسابك.'}</p>
        </motion.section>

        {!isGradeEntryPermitted && (
          <div
            role="alert"
            data-grade-entry-stopped-banner="true"
            className="flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-bold text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <LockKeyhole className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>تم إيقاف صلاحية إدخال الدرجات من قبل مدير النظام. يمكنك معاينة البيانات فقط.</span>
          </div>
        )}

        <section className={`${cardClass} grid gap-4 p-5 sm:grid-cols-3 dark:border-slate-700 dark:bg-slate-800`}>
          <label className="space-y-2 text-sm font-bold">
            <span className="flex items-center gap-2"><GraduationCap size={17} className="text-blue-600" /> العام الدراسي</span>
            <select className={inputClass} value={selectedYearId} onChange={(e) => setSelectedYearId(e.target.value)}>
              {years.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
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
              <motion.article
                key={item.id}
                whileHover={{ y: -1 }}
                transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                className={`${cardClass} overflow-hidden dark:border-slate-700 dark:bg-slate-800`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-700">
                  <div><h4 className="font-black">{item.sectionName}</h4><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{item.className} · {item.subjectName} · {item.academicYearName}</p></div>
                  <MotionButton onClick={() => void openRoster(item.id)} disabled={rosterLoading} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer">{selectedAssignmentId === item.id && rosterLoading ? 'جارٍ التحميل...' : 'فتح سجل الدرجات'}</MotionButton>
                </div>
              </motion.article>
            ))}
          </section>
        )}

        {previewMode && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold leading-6 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">وضع المعاينة التجريبية: يمكنك فتح الشعب وتغيير الدرجات لمشاهدة التفاعل، لكن جميع التغييرات مؤقتة وتختفي عند إغلاق المعاينة.</div>}

        {rosterError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{rosterError}</div>}
        {saveNotice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-bold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{saveNotice}</div>}

        {rosterLoading && <div className={`${cardClass} flex items-center justify-center gap-3 p-8 dark:border-slate-700 dark:bg-slate-800`}><RefreshCw className="animate-spin text-blue-600" /> جارٍ تحميل أسماء الطلاب والدرجات...</div>}

        {roster && !rosterLoading && (
          <section className={`${cardClass} overflow-hidden dark:border-slate-700 dark:bg-slate-800`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5 dark:border-slate-700">
              <div><h3 className="text-lg font-black">{roster.assignment.className} — {roster.assignment.subjectName}</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{roster.assignment.sectionName} · {roster.assignment.academicYearName} · {roster.students.length} طالب</p></div>
              <div className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold ${!gradeEntryEnabled || !activeField ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>
                {activeField && gradeEntryEnabled ? <Save size={15} /> : <LockKeyhole size={15} />}
                {!gradeEntryEnabled
                  ? 'صلاحية الإدخال موقوفة — معاينة فقط'
                  : activeField
                    ? `مفتوح: ${gradeLabels[activeField]}`
                    : 'الإدخال مغلق — معاينة فقط'}
              </div>
            </div>
            <div className="border-b border-slate-100 bg-slate-50 px-5 py-3 text-xs leading-6 text-slate-600 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-300">
              {!gradeEntryEnabled
                ? 'تم إيقاف صلاحية إدخال الدرجات من قبل مدير النظام. يمكنك معاينة البيانات فقط.'
                : activeField
                  ? `يمكنك تعديل ${gradeLabels[activeField]} فقط. بقية الدرجات للمعاينة، والحفظ يتم مباشرة عند الخروج من خانة الدرجة.`
                  : 'المدير لم يفتح فترة إدخال حالياً. يمكنك مراجعة الدرجات المسجلة دون تعديلها.'}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-right text-sm">
                <thead className="bg-slate-100 text-xs dark:bg-slate-900/70">
                  <tr>
                    <th className="p-3">ت</th><th className="sticky right-0 z-10 min-w-52 bg-slate-100 p-3 dark:bg-slate-900">اسم الطالب</th>
                    {gradeColumns.map((field) => <th key={field} className="min-w-32 p-3">{gradeLabels[field]}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {roster.students.map((student, index) => (
                    <tr key={student.id} className="border-t border-slate-100 dark:border-slate-700">
                      <td className="p-3 text-center text-slate-500">{index + 1}</td>
                      <td className="sticky right-0 z-10 bg-white p-3 font-bold dark:bg-slate-800">{student.name}</td>
                      {gradeColumns.map((field) => (
                        <td key={field} className="p-2 text-center">
                          {activeField === field && gradeEntryEnabled ? (
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label={`${gradeLabels[field]} — ${student.name}`}
                              value={student[field] ?? ''}
                              disabled={savingStudentId === student.id}
                              onChange={(event) => setRoster((current) => current ? {
                                ...current,
                                students: current.students.map((item) => item.id === student.id
                                  ? { ...item, [field]: event.target.value as any }
                                  : item),
                              } : current)}
                              onBlur={(event) => void saveGrade(student.id, field, event.target.value)}
                              onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                              className="w-24 rounded-lg border border-blue-300 bg-blue-50 px-2 py-2 text-center font-bold text-blue-800 outline-none focus:ring-2 focus:ring-blue-500/30 disabled:opacity-50 dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-200"
                            />
                          ) : (
                            <span className={student[field] === null || student[field] === undefined ? 'text-slate-400' : 'font-semibold'}>{student[field] ?? '—'}</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {roster.students.length === 0 && <tr><td colSpan={10} className="p-8 text-center text-slate-500">لا يوجد طلاب مسجلون في هذه الشعبة.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <span><Users size={14} className="ml-1 inline" /> {!gradeEntryEnabled ? 'وضع المعاينة فقط — تم إيقاف صلاحية الإدخال لهذا الحساب.' : previewMode ? 'الحقول الزرقاء تجريبية — لا تحفظ في قاعدة البيانات.' : 'الحقول الزرقاء فقط قابلة للتعديل عند فتح الفترة.'}</span>
              <span>السعي السنوي والدرجات النهائية تُحسب تلقائياً.</span>
            </div>
          </section>
        )}

        <footer className="flex items-center justify-center gap-2 py-4 text-xs text-slate-500 dark:text-slate-400"><KeyRound size={14} /> اتصال عبر الشبكة الداخلية — لا يتطلب إنترنت</footer>
      </main>
    </div>
  );
}
