import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AcademicYear,
  ConnectedTeacherPresence,
  ConnectedTeachersResponse,
  ConnectedTeachersSummary,
  SchoolClass,
  Section,
  Subject,
  TeacherAssignment,
  UserAccount,
  UserDeletionCheckResult,
} from '../../types';
import { db } from '../../services/storage';
import { generateSalt, hashPassword } from '../../services/auth';
import {
  Activity,
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Edit2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Plus,
  Power,
  QrCode,
  Radio,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import * as QRCode from 'qrcode';
import TeacherPortalApp from '../../teacher-portal/TeacherPortalApp';
import { AnimatePresence } from 'motion/react';
import { MotionButton, MotionModal } from '../../motion/primitives';

interface Props {
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  academicYears: AcademicYear[];
  users: UserAccount[];
}

type AssignmentDraft = {
  academicYearId: string;
  classId: string;
  sectionIds: string[];
  subjectId: string;
};

type AccountStatusFilter = 'all' | 'active' | 'disabled';

const makeDraft = (yearId = ''): AssignmentDraft => ({
  academicYearId: yearId,
  classId: '',
  sectionIds: [],
  subjectId: '',
});

const EMPTY_SUMMARY: ConnectedTeachersSummary = {
  totalConnected: 0,
  allowedEntryCount: 0,
  stoppedEntryCount: 0,
};

function formatPresenceTime(isoString?: string | null): string {
  if (!isoString) return '—';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '—';
  try {
    return dt.toLocaleTimeString('ar-IQ', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return dt.toISOString().slice(11, 19);
  }
}

export const TeachersManagement: React.FC<Props> = ({
  classes,
  sections,
  subjects,
  academicYears,
  users,
}) => {
  const teachers = useMemo(() => users.filter((user) => user.role === 'teacher'), [users]);
  const activeYear = academicYears.find((year) => year.isCurrent)?.id || academicYears[0]?.id || '';

  // LAN & Preview state
  const [lanStatus, setLanStatus] = useState<{
    enabled: boolean;
    port: number | null;
    addresses: {
      interfaceName: string;
      kind: 'hotspot' | 'wifi' | 'ethernet' | 'network';
      label: string;
      address: string;
      url: string;
    }[];
  } | null>(null);
  const [selectedLanUrl, setSelectedLanUrl] = useState('');
  const [lanQrImage, setLanQrImage] = useState('');
  const [lanRefreshing, setLanRefreshing] = useState(false);
  const [hotspotOpening, setHotspotOpening] = useState(false);
  const [showTeacherPreview, setShowTeacherPreview] = useState(false);

  // Connected Teachers live presence state
  const [connectedTeachers, setConnectedTeachers] = useState<ConnectedTeacherPresence[]>([]);
  const [connectedSummary, setConnectedSummary] = useState<ConnectedTeachersSummary>(EMPTY_SUMMARY);
  const [presenceUpdatedAt, setPresenceUpdatedAt] = useState<string>('');
  const [presenceRefreshing, setPresenceRefreshing] = useState(false);
  const [togglingPermissionTeacherId, setTogglingPermissionTeacherId] = useState<string>('');

  // Grade Entry Period Control state
  const [controlYearId, setControlYearId] = useState(activeYear);
  const [gradeEntryField, setGradeEntryField] = useState<string | null>(null);
  const [savedGradeEntryField, setSavedGradeEntryField] = useState<string | null>(null);
  const [controlLoading, setControlLoading] = useState(false);
  const [controlSaving, setControlSaving] = useState(false);

  // Create Teacher Modal state (isolated from edit modal state)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [showCreateConfirmPassword, setShowCreateConfirmPassword] = useState(false);
  const [createDraft, setCreateDraft] = useState<AssignmentDraft>(() => makeDraft(activeYear));
  const [createModalError, setCreateModalError] = useState('');
  const [busy, setBusy] = useState(false);

  // Accounts list search, filter & assignment counts
  const [accountSearch, setAccountSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<AccountStatusFilter>('all');
  const [assignmentCountByTeacher, setAssignmentCountByTeacher] = useState<Record<string, number>>({});

  // Edit Teacher Modal state
  const [editingTeacher, setEditingTeacher] = useState<UserAccount | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editNewPassword, setEditNewPassword] = useState('');
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editIsActive, setEditIsActive] = useState(true);
  const [editGradeEntryEnabled, setEditGradeEntryEnabled] = useState(true);
  const [modalAssignments, setModalAssignments] = useState<TeacherAssignment[]>([]);
  const [initialModalAssignments, setInitialModalAssignments] = useState<TeacherAssignment[]>([]);
  const [modalAssignmentsLoading, setModalAssignmentsLoading] = useState(false);
  const [modalDraft, setModalDraft] = useState<AssignmentDraft>(() => makeDraft(activeYear));
  const [modalInlineEditId, setModalInlineEditId] = useState('');
  const [modalInlineDraft, setModalInlineDraft] = useState<TeacherAssignment | null>(null);
  const [modalCopySections, setModalCopySections] = useState<Record<string, string>>({});
  const [modalAssignmentSearch, setModalAssignmentSearch] = useState('');
  const [modalFilterClass, setModalFilterClass] = useState('');
  const [modalFilterSubject, setModalFilterSubject] = useState('');
  const [modalSaving, setModalSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  // Delete Teacher Modal state
  const [deletingTeacher, setDeletingTeacher] = useState<UserAccount | null>(null);
  const [deleteCheckLoading, setDeleteCheckLoading] = useState(false);
  const [deleteCheckResult, setDeleteCheckResult] = useState<UserDeletionCheckResult | null>(null);
  const [deleteActionBusy, setDeleteActionBusy] = useState(false);
  const [deleteModalError, setDeleteModalError] = useState('');

  // Page-level alerts
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const notifyError = (value: unknown) =>
    setError(value instanceof Error ? value.message : 'حدث خطأ غير متوقع. حاول مرة أخرى.');

  const applyConnectedPayload = useCallback((payload?: ConnectedTeachersResponse | null) => {
    if (!payload) return;
    setConnectedTeachers(Array.isArray(payload.items) ? payload.items : []);
    setConnectedSummary(payload.summary || EMPTY_SUMMARY);
    setPresenceUpdatedAt(payload.updatedAt || new Date().toISOString());
  }, []);

  const refreshConnectedTeachers = useCallback(
    async (silent = true) => {
      const apiFn = window.electronAPI?.teacher?.getConnectedTeachers;
      if (!apiFn) {
        setConnectedTeachers([]);
        setConnectedSummary(EMPTY_SUMMARY);
        return;
      }
      if (!silent) setPresenceRefreshing(true);
      try {
        const res = await apiFn();
        applyConnectedPayload(res);
      } catch {
        // Keep current visible list on transient polling errors
      } finally {
        if (!silent) setPresenceRefreshing(false);
      }
    },
    [applyConnectedPayload]
  );

  useEffect(() => {
    void refreshConnectedTeachers(true);

    const unsub = window.electronAPI?.teacher?.onPresenceUpdated?.((payload) => {
      applyConnectedPayload(payload);
    });

    const interval = setInterval(() => {
      void refreshConnectedTeachers(true);
    }, 5000);

    return () => {
      clearInterval(interval);
      if (typeof unsub === 'function') unsub();
    };
  }, [applyConnectedPayload, refreshConnectedTeachers]);

  const refreshLanStatus = async () => {
    setLanRefreshing(true);
    try {
      const teacherApi = window.electronAPI?.teacher;
      if (!teacherApi) throw new Error('خدمات الشبكة غير متاحة في هذه النسخة.');
      const status = await teacherApi.getLanStatus();
      setLanStatus(status);
      setSelectedLanUrl((current) =>
        status.addresses.some((item) => item.url === current) ? current : status.addresses[0]?.url || ''
      );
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

  const refreshTeacherAssignmentCounts = useCallback(async () => {
    if (!window.electronAPI?.db?.getTeacherAssignments) {
      setAssignmentCountByTeacher({});
      return;
    }
    try {
      const allRows = await window.electronAPI.db.getTeacherAssignments();
      const counts: Record<string, number> = {};
      for (const row of allRows || []) {
        counts[row.teacherId] = (counts[row.teacherId] || 0) + 1;
      }
      setAssignmentCountByTeacher(counts);
    } catch {
      // Non-blocking enrichment only; keep UI usable
    }
  }, []);

  const refreshConnectedTeachers = useCallback(async (showSpinner = false) => {
    const getConnected = window.electronAPI?.teacher?.getConnectedTeachers;
    if (!getConnected) {
      setConnectedTeachers([]);
      setConnectedSummary({ totalConnected: 0, allowedCount: 0, stoppedCount: 0 });
      return;
    }
    if (showSpinner) setConnectedLoading(true);
    try {
      const snapshot = await getConnected();
      const list = Array.isArray(snapshot?.teachers) ? snapshot.teachers : [];
      setConnectedTeachers(list);
      setConnectedSummary(
        snapshot?.summary || {
          totalConnected: list.length,
          allowedCount: list.filter((t) => t.gradeEntryEnabled).length,
          stoppedCount: list.filter((t) => !t.gradeEntryEnabled).length,
        }
      );
    } catch {
      // Keep last known snapshot on transient poll errors
    } finally {
      if (showSpinner) setConnectedLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshLanStatus();
  }, []);

  useEffect(() => {
    void refreshConnectedTeachers(true);
    const unsubscribe = window.electronAPI?.teacher?.onPresenceUpdated?.((snapshot) => {
      const list = Array.isArray(snapshot?.teachers) ? snapshot.teachers : [];
      setConnectedTeachers(list);
      setConnectedSummary(
        snapshot?.summary || {
          totalConnected: list.length,
          allowedCount: list.filter((t) => t.gradeEntryEnabled).length,
          stoppedCount: list.filter((t) => !t.gradeEntryEnabled).length,
        }
      );
    });
    const timer = window.setInterval(() => {
      void refreshConnectedTeachers(false);
    }, 5000);
    return () => {
      window.clearInterval(timer);
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [refreshConnectedTeachers]);

  useEffect(() => {
    void refreshTeacherAssignmentCounts();
  }, [refreshTeacherAssignmentCounts, users]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedLanUrl) {
      setLanQrImage('');
      return;
    }
    QRCode.toDataURL(selectedLanUrl, { errorCorrectionLevel: 'M', margin: 2, width: 260 })
      .then((dataUrl) => {
        if (!cancelled) setLanQrImage(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setLanQrImage('');
      });
    return () => {
      cancelled = true;
    };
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
    window.electronAPI.teacher
      .getGradeEntryControl(controlYearId)
      .then((value) => {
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
      .finally(() => {
        if (active) setControlLoading(false);
      });
    return () => {
      active = false;
    };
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
      setNotice(
        nextField
          ? 'تم فتح فترة إدخال الدرجات المحددة للمدرسين.'
          : 'تم إغلاق إدخال الدرجات للمدرسين في هذا العام.'
      );
    } catch (e) {
      notifyError(e);
    } finally {
      setControlSaving(false);
    }
  };

  const toggleTeacherGradeEntryPermission = async (
    teacherId: string,
    teacherLabel: string,
    nextEnabled: boolean
  ) => {
    setError('');
    setNotice('');
    setTogglingPermissionTeacherId(teacherId);
    try {
      if (window.electronAPI?.teacher?.setTeacherGradeEntryPermission) {
        await window.electronAPI.teacher.setTeacherGradeEntryPermission(teacherId, nextEnabled);
        await db.reloadDataFromSqlite();
      } else {
        const res = db.setTeacherGradeEntryPermissionLocal(teacherId, nextEnabled);
        if (!res.success) {
          throw new Error(res.error || 'تعذر تغيير صلاحية إدخال الدرجات.');
        }
      }

      setConnectedTeachers((prev) => {
        const nextList = prev.map((item) =>
          item.teacherId === teacherId ? { ...item, gradeEntryEnabled: nextEnabled } : item
        );
        const connectedList = nextList.filter((item) => item.isConnected);
        const allowedEntryCount = connectedList.filter((item) => item.gradeEntryEnabled).length;
        setConnectedSummary({
          totalConnected: connectedList.length,
          allowedEntryCount,
          stoppedEntryCount: connectedList.length - allowedEntryCount,
        });
        return nextList;
      });
      await refreshConnectedTeachers(true);

      setNotice(
        nextEnabled
          ? `تم تشغيل صلاحية إدخال الدرجات للمدرس "${teacherLabel}".`
          : `تم إيقاف صلاحية إدخال الدرجات للمدرس "${teacherLabel}" (وضع المعاينة فقط).`
      );
    } catch (e) {
      notifyError(e);
    } finally {
      setTogglingPermissionTeacherId('');
    }
  };

  // Filtered teacher accounts
  const activeTeachersCount = useMemo(
    () => teachers.filter((teacher) => Boolean(teacher.isActive)).length,
    [teachers]
  );
  const disabledTeachersCount = teachers.length - activeTeachersCount;

  const filteredTeachers = useMemo(() => {
    const query = accountSearch.trim().toLowerCase();
    return teachers.filter((teacher) => {
      if (statusFilter === 'active' && !teacher.isActive) return false;
      if (statusFilter === 'disabled' && teacher.isActive) return false;
      if (!query) return true;
      const fullName = (teacher.fullName || '').toLowerCase();
      const uname = (teacher.username || '').toLowerCase();
      return fullName.includes(query) || uname.includes(query);
    });
  }, [teachers, accountSearch, statusFilter]);

  // Create Modal open/close & submission
  const resetCreateForm = useCallback(() => {
    setName('');
    setUsername('');
    setPassword('');
    setConfirmPassword('');
    setShowCreatePassword(false);
    setShowCreateConfirmPassword(false);
    setCreateDraft(makeDraft(activeYear));
    setCreateModalError('');
  }, [activeYear]);

  const openCreateModal = () => {
    setError('');
    setNotice('');
    resetCreateForm();
    setIsCreateModalOpen(true);
  };

  const closeCreateModal = () => {
    if (busy) return;
    setIsCreateModalOpen(false);
    resetCreateForm();
  };

  const sectionsForCreate = sections.filter((section) => section.classId === createDraft.classId);
  const subjectsForCreate = subjects.filter((subject) => subject.classId === createDraft.classId);
  const allCreateSectionsSelected =
    sectionsForCreate.length > 0 && createDraft.sectionIds.length === sectionsForCreate.length;

  const createTeacher = async (event: React.FormEvent) => {
    event.preventDefault();
    setNotice('');
    setError('');
    setCreateModalError('');

    const trimmedName = name.trim();
    const trimmedUsername = username.trim();

    if (!trimmedName || !trimmedUsername || password.length < 6) {
      setCreateModalError('أدخل اسم المدرس واسم المستخدم وكلمة مرور لا تقل عن 6 أحرف.');
      return;
    }
    if (password !== confirmPassword) {
      setCreateModalError('كلمتا المرور غير متطابقتين.');
      return;
    }
    if (users.some((user) => user.username.trim().toLowerCase() === trimmedUsername.toLowerCase())) {
      setCreateModalError('اسم المستخدم مستخدم مسبقاً.');
      return;
    }
    if (
      createDraft.classId &&
      (!createDraft.subjectId ||
        !createDraft.academicYearId ||
        (sectionsForCreate.length > 0 && createDraft.sectionIds.length === 0))
    ) {
      setCreateModalError(
        'أكمل العام والصف والمادة وحدد شعبة واحدة على الأقل، أو اترك التكليفات فارغة لإضافتها لاحقاً.'
      );
      return;
    }

    setBusy(true);
    try {
      let id = '';
      if (window.electronAPI?.auth?.createTeacherAccount) {
        const created = await window.electronAPI.auth.createTeacherAccount({
          username: trimmedUsername,
          fullName: trimmedName,
          password,
        });
        if (!created.success || !created.id) {
          throw new Error(created.error || 'تعذر إنشاء حساب المدرس.');
        }
        id = created.id;
      } else {
        const salt = generateSalt();
        id = `teacher-${crypto.randomUUID()}`;
        const account: UserAccount = {
          id,
          username: trimmedUsername,
          fullName: trimmedName,
          passwordHash: await hashPassword(password, salt),
          salt,
          role: 'teacher',
          isActive: true,
          gradeEntryEnabled: true,
          mustChangePassword: false,
          createdAt: new Date().toISOString(),
        };
        const result = db.addUser(account);
        if (!result.success) throw new Error(result.error || 'تعذر إنشاء الحساب');
      }

      const sectionIdsToAssign =
        createDraft.classId && sectionsForCreate.length === 0 ? [''] : createDraft.sectionIds;
      const rows: TeacherAssignment[] = createDraft.classId
        ? sectionIdsToAssign.map((sectionId) => ({
            id: `ta-${crypto.randomUUID()}`,
            teacherId: id,
            classId: createDraft.classId,
            sectionId,
            subjectId: createDraft.subjectId,
            academicYearId: createDraft.academicYearId,
            createdAt: new Date().toISOString(),
          }))
        : [];

      if (window.electronAPI?.db) {
        try {
          if (rows.length) await window.electronAPI.db.saveTeacherAssignments(id, rows);
        } catch (e) {
          await window.electronAPI.db.deleteEntity('users', id);
          throw e;
        }
        await db.reloadDataFromSqlite();
        await refreshTeacherAssignmentCounts();
      }
      setIsCreateModalOpen(false);
      resetCreateForm();
      setNotice(`تم إنشاء حساب المدرس "${trimmedName}" بنجاح.`);
    } catch (e) {
      setCreateModalError(e instanceof Error ? e.message : 'تعذر إنشاء حساب المدرس.');
    } finally {
      setBusy(false);
    }
  };

  // Open / close Edit Modal
  const openEditModal = async (teacher: UserAccount) => {
    setError('');
    setNotice('');
    setModalError('');
    setEditingTeacher(teacher);
    setEditFullName(teacher.fullName || '');
    setEditUsername(teacher.username || '');
    setEditNewPassword('');
    setShowEditPassword(false);
    setEditIsActive(Boolean(teacher.isActive));
    setEditGradeEntryEnabled(teacher.gradeEntryEnabled !== false);
    setModalDraft(makeDraft(activeYear));
    setModalInlineEditId('');
    setModalInlineDraft(null);
    setModalCopySections({});
    setModalAssignmentSearch('');
    setModalFilterClass('');
    setModalFilterSubject('');
    setModalAssignments([]);
    setInitialModalAssignments([]);
    setModalAssignmentsLoading(true);

    try {
      const rows = window.electronAPI?.db?.getTeacherAssignments
        ? await window.electronAPI.db.getTeacherAssignments(teacher.id)
        : [];
      setModalAssignments(rows);
      setInitialModalAssignments(rows);
    } catch (e) {
      setModalError(e instanceof Error ? e.message : 'تعذر تحميل تكليفات المدرس.');
    } finally {
      setModalAssignmentsLoading(false);
    }
  };

  const closeEditModal = () => {
    if (modalSaving) return;
    setEditingTeacher(null);
    setEditNewPassword('');
    setShowEditPassword(false);
    setModalAssignments([]);
    setInitialModalAssignments([]);
    setModalInlineEditId('');
    setModalInlineDraft(null);
    setModalError('');
  };

  // Edit modal derived lists
  const sectionsForModalDraft = sections.filter((section) => section.classId === modalDraft.classId);
  const subjectsForModalDraft = subjects.filter((subject) => subject.classId === modalDraft.classId);
  const allModalSectionsSelected =
    sectionsForModalDraft.length > 0 &&
    modalDraft.sectionIds.length === sectionsForModalDraft.length;

  const visibleModalAssignments = useMemo(() => {
    const q = modalAssignmentSearch.trim().toLowerCase();
    return modalAssignments.filter((item) => {
      const cls = classes.find((value) => value.id === item.classId)?.name || '';
      const sub = subjects.find((value) => value.id === item.subjectId)?.name || '';
      const sec = sections.find((value) => value.id === item.sectionId)?.name || 'بدون شعبة';
      return (
        (!modalFilterClass || item.classId === modalFilterClass) &&
        (!modalFilterSubject || item.subjectId === modalFilterSubject) &&
        (!q || `${cls} ${sub} ${sec}`.toLowerCase().includes(q))
      );
    });
  }, [modalAssignments, classes, subjects, sections, modalFilterClass, modalFilterSubject, modalAssignmentSearch]);

  const addStagedAssignments = () => {
    if (!editingTeacher) return;
    setModalError('');
    if (!modalDraft.classId || !modalDraft.academicYearId || !modalDraft.subjectId) {
      setModalError('اختر العام والصف والمادة أولاً.');
      return;
    }
    if (sectionsForModalDraft.length > 0 && modalDraft.sectionIds.length === 0) {
      setModalError('اختر شعبة واحدة على الأقل لهذا الصف.');
      return;
    }

    const targetSections = sectionsForModalDraft.length === 0 ? [''] : modalDraft.sectionIds;
    const next = [...modalAssignments];
    let addedCount = 0;

    for (const sectionId of targetSections) {
      const exists = next.some(
        (item) =>
          item.classId === modalDraft.classId &&
          (item.sectionId || '') === sectionId &&
          item.subjectId === modalDraft.subjectId &&
          item.academicYearId === modalDraft.academicYearId
      );
      if (!exists) {
        next.push({
          id: `ta-${crypto.randomUUID()}`,
          teacherId: editingTeacher.id,
          classId: modalDraft.classId,
          sectionId,
          subjectId: modalDraft.subjectId,
          academicYearId: modalDraft.academicYearId,
          createdAt: new Date().toISOString(),
        });
        addedCount += 1;
      }
    }

    if (addedCount === 0) {
      setModalError('التكليفات المحددة مضافة مسبقاً لهذا المدرس.');
      return;
    }

    setModalAssignments(next);
    setModalDraft(makeDraft(activeYear));
  };

  const applyInlineAssignmentEdit = () => {
    if (!modalInlineDraft) return;
    setModalError('');
    if (!modalInlineDraft.classId || !modalInlineDraft.subjectId || !modalInlineDraft.academicYearId) {
      setModalError('يرجى تحديد الصف والمادة والعام الدراسي للتكليف.');
      return;
    }
    const inlineClassSections = sections.filter((s) => s.classId === modalInlineDraft.classId);
    if (inlineClassSections.length > 0 && !modalInlineDraft.sectionId) {
      setModalError('يرجى تحديد الشعبة الخاصة بهذا التكليف.');
      return;
    }
    const normalizedSection = inlineClassSections.length === 0 ? '' : modalInlineDraft.sectionId;
    const duplicate = modalAssignments.some(
      (item) =>
        item.id !== modalInlineDraft.id &&
        item.classId === modalInlineDraft.classId &&
        (item.sectionId || '') === normalizedSection &&
        item.subjectId === modalInlineDraft.subjectId &&
        item.academicYearId === modalInlineDraft.academicYearId
    );
    if (duplicate) {
      setModalError('يوجد تكليف مطابق مسبقاً في القائمة.');
      return;
    }
    setModalAssignments((prev) =>
      prev.map((item) =>
        item.id === modalInlineDraft.id ? { ...modalInlineDraft, sectionId: normalizedSection } : item
      )
    );
    setModalInlineEditId('');
    setModalInlineDraft(null);
  };

  const copyStagedAssignment = (source: TeacherAssignment) => {
    setModalError('');
    const sectionId = modalCopySections[source.id];
    if (!sectionId) {
      setModalError('اختر الشعبة المراد نسخ التكليف إليها.');
      return;
    }
    const duplicate = modalAssignments.some(
      (item) =>
        item.classId === source.classId &&
        (item.sectionId || '') === sectionId &&
        item.subjectId === source.subjectId &&
        item.academicYearId === source.academicYearId
    );
    if (duplicate) {
      setModalError('هذا التكليف موجود مسبقاً في الشعبة المختارة.');
      return;
    }
    const copy: TeacherAssignment = {
      ...source,
      id: `ta-${crypto.randomUUID()}`,
      sectionId,
      createdAt: new Date().toISOString(),
    };
    setModalAssignments((prev) => [...prev, copy]);
    setModalCopySections((old) => ({ ...old, [source.id]: '' }));
  };

  const removeStagedAssignment = (assignmentId: string) => {
    setModalError('');
    setModalAssignments((prev) => prev.filter((item) => item.id !== assignmentId));
    if (modalInlineEditId === assignmentId) {
      setModalInlineEditId('');
      setModalInlineDraft(null);
    }
  };

  const saveEditModalChanges = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingTeacher) return;
    setModalError('');
    setNotice('');
    setError('');

    const trimmedName = editFullName.trim();
    const trimmedUsername = editUsername.trim();
    if (!trimmedName || !trimmedUsername) {
      setModalError('يرجى إدخال اسم المدرس واسم المستخدم.');
      return;
    }
    if (
      users.some(
        (user) =>
          user.id !== editingTeacher.id &&
          user.username.trim().toLowerCase() === trimmedUsername.toLowerCase()
      )
    ) {
      setModalError('اسم المستخدم مستخدم لحساب آخر.');
      return;
    }
    if (editNewPassword && editNewPassword.length < 6) {
      setModalError('كلمة المرور الجديدة يجب ألا تقل عن 6 أحرف.');
      return;
    }

    let nextAssignments = modalAssignments;
    if (modalInlineEditId && modalInlineDraft) {
      if (!modalInlineDraft.classId || !modalInlineDraft.subjectId || !modalInlineDraft.academicYearId) {
        setModalError('يرجى استكمال حقول تعديل التكليف المفتوح أو إلغائه قبل الحفظ.');
        return;
      }
      const inlineClassSections = sections.filter((s) => s.classId === modalInlineDraft.classId);
      if (inlineClassSections.length > 0 && !modalInlineDraft.sectionId) {
        setModalError('يرجى تحديد الشعبة الخاصة بالتكليف المفتوح للتعديل.');
        return;
      }
      const normalizedSection = inlineClassSections.length === 0 ? '' : modalInlineDraft.sectionId;
      const duplicate = modalAssignments.some(
        (item) =>
          item.id !== modalInlineDraft.id &&
          item.classId === modalInlineDraft.classId &&
          (item.sectionId || '') === normalizedSection &&
          item.subjectId === modalInlineDraft.subjectId &&
          item.academicYearId === modalInlineDraft.academicYearId
      );
      if (duplicate) {
        setModalError('يوجد تكليف مطابق مسبقاً في القائمة.');
        return;
      }
      nextAssignments = modalAssignments.map((item) =>
        item.id === modalInlineDraft.id ? { ...modalInlineDraft, sectionId: normalizedSection } : item
      );
      setModalAssignments(nextAssignments);
      setModalInlineEditId('');
      setModalInlineDraft(null);
    }

    setModalSaving(true);
    try {
      const assignmentsChanged =
        JSON.stringify(nextAssignments) !== JSON.stringify(initialModalAssignments);
      const prevGradeEntryEnabled = editingTeacher.gradeEntryEnabled !== false;
      const gradeEntryChanged = editGradeEntryEnabled !== prevGradeEntryEnabled;

      if (window.electronAPI?.db) {
        if (assignmentsChanged) {
          await window.electronAPI.db.saveTeacherAssignments(editingTeacher.id, nextAssignments);
        }
        await window.electronAPI.db.upsertUser({
          ...editingTeacher,
          fullName: trimmedName,
          username: trimmedUsername,
          isActive: editIsActive,
        });
        if (gradeEntryChanged && window.electronAPI.teacher?.setTeacherGradeEntryPermission) {
          await window.electronAPI.teacher.setTeacherGradeEntryPermission(
            editingTeacher.id,
            editGradeEntryEnabled
          );
        }
        if (editNewPassword) {
          if (!window.electronAPI.auth?.adminResetUserPassword) {
            throw new Error('تحديث كلمة المرور متاح من تطبيق سطح المكتب فقط.');
          }
          const pwdRes = await window.electronAPI.auth.adminResetUserPassword(
            editingTeacher.id,
            editNewPassword
          );
          if (!pwdRes.success) {
            throw new Error(pwdRes.error || 'تعذر تحديث كلمة المرور.');
          }
        }
        await db.reloadDataFromSqlite();
        await refreshTeacherAssignmentCounts();
        await refreshConnectedTeachers(true);
      } else {
        const updates: Partial<UserAccount> = {
          fullName: trimmedName,
          username: trimmedUsername,
          isActive: editIsActive,
        };
        if (editNewPassword) {
          const salt = generateSalt();
          updates.salt = salt;
          updates.passwordHash = await hashPassword(editNewPassword, salt);
        }
        const res = db.updateUser(editingTeacher.id, updates);
        if (!res.success) {
          throw new Error(res.error || 'تعذر حفظ تعديلات الحساب.');
        }
        if (gradeEntryChanged) {
          db.setTeacherGradeEntryPermissionLocal(editingTeacher.id, editGradeEntryEnabled);
        }
      }

      setEditingTeacher(null);
      setEditNewPassword('');
      setModalAssignments([]);
      setInitialModalAssignments([]);
      setNotice(`تم حفظ تعديلات حساب "${trimmedName}" بنجاح.`);
    } catch (e) {
      setModalError(e instanceof Error ? e.message : 'تعذر حفظ التعديلات. حاول مرة أخرى.');
    } finally {
      setModalSaving(false);
    }
  };

  // Open / close Delete Modal
  const openDeleteModal = async (teacher: UserAccount) => {
    setError('');
    setNotice('');
    setDeleteModalError('');
    setDeletingTeacher(teacher);
    setDeleteCheckResult(null);
    setDeleteCheckLoading(true);

    try {
      if (window.electronAPI?.db?.checkUserDeletion) {
        const result = await window.electronAPI.db.checkUserDeletion(teacher.id);
        setDeleteCheckResult(result);
      } else {
        setDeleteCheckResult({
          allowed: true,
          reason: null,
          suggestDisable: false,
          alreadyDisabled: !teacher.isActive,
          counts: { assignments: 0, grades: 0, activityLogs: 0 },
        });
      }
    } catch (e) {
      setDeleteModalError(
        e instanceof Error ? e.message : 'تعذر التحقق من ارتباطات الحساب قبل الحذف.'
      );
    } finally {
      setDeleteCheckLoading(false);
    }
  };

  const closeDeleteModal = () => {
    if (deleteActionBusy) return;
    setDeletingTeacher(null);
    setDeleteCheckResult(null);
    setDeleteModalError('');
  };

  const confirmDeleteTeacher = async () => {
    if (!deletingTeacher || !deleteCheckResult?.allowed) return;
    setDeleteActionBusy(true);
    setDeleteModalError('');
    try {
      if (window.electronAPI?.db) {
        await window.electronAPI.db.deleteEntity('users', deletingTeacher.id);
        await db.reloadDataFromSqlite();
        await refreshTeacherAssignmentCounts();
        await refreshConnectedTeachers(true);
      } else {
        const res = db.deleteUser(deletingTeacher.id);
        if (!res.success) throw new Error(res.error || 'تعذر حذف الحساب.');
      }
      const deletedName = deletingTeacher.fullName || deletingTeacher.username;
      setDeletingTeacher(null);
      setDeleteCheckResult(null);
      setNotice(`تم حذف حساب المدرس "${deletedName}" نهائياً.`);
    } catch (e) {
      setDeleteModalError(e instanceof Error ? e.message : 'تعذر حذف الحساب.');
    } finally {
      setDeleteActionBusy(false);
    }
  };

  const disableTeacherInsteadOfDelete = async () => {
    if (!deletingTeacher) return;
    setDeleteActionBusy(true);
    setDeleteModalError('');
    try {
      if (window.electronAPI?.db) {
        await window.electronAPI.db.upsertUser({
          ...deletingTeacher,
          isActive: false,
        });
        await db.reloadDataFromSqlite();
        await refreshTeacherAssignmentCounts();
        await refreshConnectedTeachers(true);
      } else {
        const res = db.updateUser(deletingTeacher.id, { isActive: false });
        if (!res.success) throw new Error(res.error || 'تعذر تعطيل الحساب.');
      }
      const disabledName = deletingTeacher.fullName || deletingTeacher.username;
      setDeletingTeacher(null);
      setDeleteCheckResult(null);
      setNotice(
        `تم تعطيل حساب "${disabledName}" بدلاً من حذفه حفاظاً على التكليفات والدرجات وسجلات النشاط المرتبطة.`
      );
    } catch (e) {
      setDeleteModalError(e instanceof Error ? e.message : 'تعذر تعطيل الحساب.');
    } finally {
      setDeleteActionBusy(false);
    }
  };

  return (
    <div className="space-y-5" dir="rtl">
      {/* 1. Section Header & Primary Add Teacher Button */}
      <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#3156C9]/10 dark:bg-[#080808] dark:border dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-[#1E293B] dark:text-[#FFFFFF]">
                إدارة حسابات المدرسين
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-1">
                متابعة المدرسين المتصلين، التحكم بصلاحية إدخال الدرجات، وإدارة الحسابات والتكليفات.
              </p>
            </div>
          </div>

          <MotionButton
            type="button"
            subtleHover
            onClick={openCreateModal}
            data-open-create-teacher-modal="true"
            className="inline-flex items-center gap-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] px-5 py-2.5 text-sm font-black text-white dark:text-black shadow-sm cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>إضافة حساب مدرس جديد</span>
          </MotionButton>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-300 bg-rose-50 dark:bg-[#080808] dark:border-[#E35D6A]/40 p-3 text-sm font-bold text-rose-700 dark:text-[#E35D6A]"
          >
            {error}
          </div>
        )}
        {notice && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-[#080808] dark:border-[#00D878]/40 p-3 text-sm font-bold text-emerald-700 dark:text-[#00D878]"
          >
            {notice}
          </div>
        )}
      </section>

      {/* 2. Currently Connected Teachers Section */}
      <section
        data-connected-teachers-section="true"
        className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 dark:bg-[#080808] dark:border dark:border-[#242424] text-emerald-600 dark:text-[#00D878] flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-base text-[#1E293B] dark:text-[#FFFFFF]">
                المدرسون المتصلون حالياً
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
                متابعة مباشرة للمدرسين الذين سجلوا الدخول وفتحوا بوابة إدخال الدرجات مع تحكم فوري بالصلاحية.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {presenceUpdatedAt && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#64748B] dark:text-[#A3A3A3] tabular-nums">
                <Clock className="w-3.5 h-3.5" />
                آخر تحديث: {formatPresenceTime(presenceUpdatedAt)}
              </span>
            )}
            <button
              type="button"
              onClick={() => void refreshConnectedTeachers(false)}
              disabled={presenceRefreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] hover:bg-[#EDF1F7] dark:hover:bg-[#151515] px-3 py-1.5 text-xs font-bold text-[#334155] dark:text-[#FFFFFF] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${presenceRefreshing ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </div>
        </div>

        {/* 3 Live KPI Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div
            data-connected-kpi="total"
            className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-3.5 flex items-center justify-between gap-3"
          >
            <div>
              <p className="text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
                إجمالي المدرسين المتصلين حالياً
              </p>
              <p className="mt-1 text-2xl font-black text-[#1E293B] dark:text-[#FFFFFF] tabular-nums">
                {connectedSummary.totalConnected}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#3156C9]/10 dark:bg-[#00D878]/10 text-[#3156C9] dark:text-[#00D878] flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" />
            </div>
          </div>

          <div
            data-connected-kpi="allowed"
            className="rounded-xl border border-emerald-200 dark:border-[#00D878]/30 bg-emerald-50/70 dark:bg-[#080808] p-3.5 flex items-center justify-between gap-3"
          >
            <div>
              <p className="text-xs font-bold text-emerald-800 dark:text-[#A3A3A3]">
                عدد المدرسين المسموح لهم بإدخال الدرجات
              </p>
              <p className="mt-1 text-2xl font-black text-emerald-700 dark:text-[#00D878] tabular-nums">
                {connectedSummary.allowedEntryCount}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-600/10 dark:bg-[#00D878]/12 text-emerald-600 dark:text-[#00D878] flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
          </div>

          <div
            data-connected-kpi="stopped"
            className="rounded-xl border border-amber-200 dark:border-[#D69B42]/30 bg-amber-50/70 dark:bg-[#080808] p-3.5 flex items-center justify-between gap-3"
          >
            <div>
              <p className="text-xs font-bold text-amber-800 dark:text-[#A3A3A3]">
                عدد المدرسين الموقوفة عنهم صلاحية الإدخال
              </p>
              <p className="mt-1 text-2xl font-black text-amber-700 dark:text-[#D69B42] tabular-nums">
                {connectedSummary.stoppedEntryCount}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 dark:bg-[#D69B42]/15 text-amber-700 dark:text-[#D69B42] flex items-center justify-center shrink-0">
              <ShieldOff className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Live Connected Teachers Table */}
        <div className="overflow-x-auto rounded-xl border border-[#DCE3ED] dark:border-[#242424]">
          <table data-connected-teachers-table="true" className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-[#F4F6FA] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] text-xs font-black text-[#475569] dark:text-[#A3A3A3]">
                <th className="py-3 px-4">اسم المدرس</th>
                <th className="py-3 px-4">اسم المستخدم</th>
                <th className="py-3 px-4">حالة الاتصال</th>
                <th className="py-3 px-4">حالة صلاحية إدخال الدرجات</th>
                <th className="py-3 px-4 text-left">تغيير الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424] text-sm">
              {connectedTeachers.map((entry) => {
                const displayName = entry.fullName || entry.username;
                const isToggling = togglingPermissionTeacherId === entry.teacherId;
                return (
                  <tr
                    key={entry.teacherId}
                    data-connected-teacher-row={entry.teacherId}
                    className="hover:bg-[#F8FAFC] dark:hover:bg-[#121212] transition-colors"
                  >
                    <td className="py-3 px-4 font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                      {displayName}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        dir="ltr"
                        className="inline-block font-mono text-xs font-bold text-[#334155] dark:text-[#E2E8F0]"
                      >
                        @{entry.username}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          data-connection-status={entry.isConnected ? 'connected' : 'disconnected'}
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-black ${
                            entry.isConnected
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-[#00D878]/10 dark:border-[#00D878]/40 dark:text-[#00D878]'
                              : 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-[#151515] dark:border-[#242424] dark:text-[#A3A3A3]'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              entry.isConnected
                                ? 'bg-emerald-600 dark:bg-[#00D878]'
                                : 'bg-slate-400 dark:bg-[#737373]'
                            }`}
                          />
                          {entry.isConnected ? 'متصل' : 'غير متصل'}
                        </span>
                        <span className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] tabular-nums">
                          آخر نشاط: {formatPresenceTime(entry.lastSeenAt)}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        data-grade-entry-permission={entry.gradeEntryEnabled ? 'enabled' : 'stopped'}
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-black ${
                          entry.gradeEntryEnabled
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-[#00D878]/10 dark:border-[#00D878]/40 dark:text-[#00D878]'
                            : 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-[#D69B42]/10 dark:border-[#D69B42]/40 dark:text-[#D69B42]'
                        }`}
                      >
                        {entry.gradeEntryEnabled ? (
                          <Unlock className="w-3 h-3" />
                        ) : (
                          <Lock className="w-3 h-3" />
                        )}
                        {entry.gradeEntryEnabled ? 'تشغيل' : 'إيقاف'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          disabled={isToggling}
                          onClick={() =>
                            void toggleTeacherGradeEntryPermission(
                              entry.teacherId,
                              displayName,
                              !entry.gradeEntryEnabled
                            )
                          }
                          data-toggle-permission-btn={entry.teacherId}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-black cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors ${
                            entry.gradeEntryEnabled
                              ? 'bg-[#C83D4B] hover:bg-[#B0313E] text-white dark:bg-[#D69B42] dark:hover:bg-[#BE8634] dark:text-black'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white dark:bg-[#00D878] dark:hover:bg-[#00C06B] dark:text-black'
                          }`}
                        >
                          {entry.gradeEntryEnabled ? (
                            <>
                              <ShieldOff className="w-3.5 h-3.5" />
                              <span>{isToggling ? 'جارٍ الإيقاف...' : 'إيقاف'}</span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>{isToggling ? 'جارٍ التشغيل...' : 'تشغيل'}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {connectedTeachers.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 px-4 text-center">
                    <p className="text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
                      لا يوجد مدرسون متصلون حالياً في هذه الجلسة. يظهر المدرس هنا فور تسجيل الدخول وفتح صفحة إدخال الدرجات.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Teacher Accounts Table Section */}
      <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#3156C9]/10 dark:bg-[#080808] dark:border dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-base text-[#1E293B] dark:text-[#FFFFFF]">
                حسابات المدرسين
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-0.5 tabular-nums">
                الإجمالي {teachers.length} • المفعّلة {activeTeachersCount} • المعطّلة{' '}
                {disabledTeachersCount}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            <div className="relative flex-1 min-w-[220px] lg:w-64">
              <Search className="w-4 h-4 text-[#64748B] dark:text-[#A3A3A3] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={accountSearch}
                onChange={(e) => setAccountSearch(e.target.value)}
                placeholder="ابحث باسم المدرس أو اسم المستخدم..."
                aria-label="ابحث باسم المدرس أو اسم المستخدم"
                className="w-full h-10 pr-9 pl-8 rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF] focus:border-[#3156C9] dark:focus:border-[#00D878] focus:outline-hidden"
              />
              {accountSearch && (
                <button
                  type="button"
                  onClick={() => setAccountSearch('')}
                  aria-label="مسح البحث"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#1E293B] dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="تصفية حسب حالة الحساب"
              className="inline-flex rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-1 gap-1"
            >
              {(
                [
                  { id: 'all', label: 'جميع الحسابات' },
                  { id: 'active', label: 'الحسابات المفعّلة' },
                  { id: 'disabled', label: 'الحسابات المعطّلة' },
                ] as { id: AccountStatusFilter; label: string }[]
              ).map((option) => {
                const selected = statusFilter === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setStatusFilter(option.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      selected
                        ? 'bg-[#3156C9] text-white dark:bg-[#00D878] dark:text-black'
                        : 'text-[#475569] hover:text-[#1E293B] dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#DCE3ED] dark:border-[#242424]">
          <table data-teacher-accounts-table="true" className="w-full text-right border-collapse" dir="rtl">
            <thead>
              <tr className="bg-[#F4F6FA] dark:bg-[#151515] border-b border-[#DCE3ED] dark:border-[#242424] text-xs font-black text-[#475569] dark:text-[#A3A3A3]">
                <th className="py-3 px-4">اسم المدرس</th>
                <th className="py-3 px-4">اسم المستخدم</th>
                <th className="py-3 px-4">حالة الحساب</th>
                <th className="py-3 px-4 text-left">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3ED] dark:divide-[#242424] text-sm">
              {filteredTeachers.map((teacher) => {
                const assignmentCount = assignmentCountByTeacher[teacher.id] ?? 0;
                const displayName = teacher.fullName || teacher.username;
                const gradeEntryAllowed = teacher.gradeEntryEnabled !== false;
                return (
                  <tr
                    key={teacher.id}
                    data-teacher-row={teacher.id}
                    className="hover:bg-[#F8FAFC] dark:hover:bg-[#121212] transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                        {displayName}
                      </div>
                      <div className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-0.5 tabular-nums">
                        {assignmentCount > 0 ? `${assignmentCount} تكليف دراسي` : 'بدون تكليفات'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        dir="ltr"
                        className="inline-block font-mono text-xs font-bold text-[#334155] dark:text-[#E2E8F0]"
                      >
                        @{teacher.username}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-black ${
                            teacher.isActive
                              ? 'text-emerald-600 dark:text-[#00D878]'
                              : 'text-[#C83D4B] dark:text-[#E35D6A]'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              teacher.isActive
                                ? 'bg-emerald-600 dark:bg-[#00D878]'
                                : 'bg-[#C83D4B] dark:bg-[#E35D6A]'
                            }`}
                          />
                          {teacher.isActive ? 'مفعّل' : 'معطّل'}
                        </span>
                        {!gradeEntryAllowed && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 dark:bg-[#D69B42]/10 border border-amber-200 dark:border-[#D69B42]/30 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-[#D69B42]">
                            <Lock className="w-2.5 h-2.5" />
                            إدخال الدرجات موقوف
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => void openEditModal(teacher)}
                          aria-label={`تعديل حساب ${displayName}`}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] px-3 py-1.5 text-xs font-bold text-white dark:text-black cursor-pointer whitespace-nowrap"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>تعديل</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void openDeleteModal(teacher)}
                          aria-label={`حذف حساب ${displayName}`}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#C83D4B] hover:bg-[#B0313E] dark:bg-[#E35D6A] dark:hover:bg-[#CE4A57] px-3 py-1.5 text-xs font-bold text-white dark:text-black cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredTeachers.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 px-4 text-center">
                    {teachers.length === 0 ? (
                      <p className="text-sm font-bold text-[#64748B] dark:text-[#A3A3A3]">
                        لا توجد حسابات مدرسين بعد.
                      </p>
                    ) : (
                      <div className="flex flex-col items-center gap-2">
                        <p className="text-sm font-bold text-[#64748B] dark:text-[#A3A3A3]">
                          لا توجد حسابات مدرسين مطابقة لمعايير البحث أو التصفية.
                        </p>
                        {(accountSearch || statusFilter !== 'all') && (
                          <button
                            type="button"
                            onClick={() => {
                              setAccountSearch('');
                              setStatusFilter('all');
                            }}
                            className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] px-3 py-1.5 text-xs font-bold text-[#3156C9] dark:text-[#00D878] hover:bg-[#F8FAFC] dark:hover:bg-[#151515] cursor-pointer"
                          >
                            إعادة ضبط البحث والتصفية
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Grade Entry Period Control */}
      <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">
              التحكم بفترة إدخال الدرجات
            </h3>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#A3A3A3]">
              افتح نوعاً واحداً من الدرجات للمدرسين، وتبقى بقية الدرجات للمعاينة فقط.
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              savedGradeEntryField
                ? 'bg-emerald-50 text-emerald-700 dark:bg-[#080808] dark:border dark:border-[#00D878]/40 dark:text-[#00D878]'
                : 'bg-amber-50 text-amber-700 dark:bg-[#080808] dark:border dark:border-[#D69B42]/40 dark:text-[#D69B42]'
            }`}
          >
            {savedGradeEntryField ? 'الإدخال مفتوح' : 'الإدخال مغلق'}
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end">
          <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
            العام الدراسي
            <select
              className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]"
              value={controlYearId}
              onChange={(e) => setControlYearId(e.target.value)}
            >
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
            نوع الدرجة المسموح بإدخالها
            <select
              className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF]"
              value={gradeEntryField || ''}
              onChange={(e) => setGradeEntryField(e.target.value || null)}
            >
              <option value="">إغلاق إدخال الدرجات</option>
              <option value="term1Score">درجة الفصل الأول</option>
              <option value="midtermScore">درجة نصف السنة</option>
              <option value="term2Score">درجة الفصل الثاني</option>
              <option value="finalExamScore">درجة الامتحان النهائي</option>
              <option value="secondRoundScore">درجة الدور الثاني</option>
            </select>
          </label>
          <button
            type="button"
            disabled={!controlYearId || controlLoading || controlSaving}
            onClick={saveGradeEntryPeriod}
            className="rounded-lg bg-[#3156C9] dark:bg-[#00D878] dark:hover:bg-[#00C06B] px-4 py-2.5 text-xs font-bold text-white dark:text-black disabled:opacity-50 cursor-pointer"
          >
            {controlSaving ? 'جارٍ الحفظ...' : 'حفظ الفترة'}
          </button>
        </div>
        <p className="mt-3 text-[11px] leading-6 text-[#64748B] dark:text-[#A3A3A3]">
          السعي السنوي والدرجة النهائية تُحسب تلقائياً وفق قواعد البرنامج، ولا يفتح المدير إدخالهما
          يدوياً. يُغلق إدخال الدرجات تلقائياً عند إغلاق البرنامج ويبقى مغلقاً عند إعادة التشغيل
          حتى يختار المدير فترة جديدة ويضغط «حفظ الفترة».
        </p>
      </section>

      {/* 5. Teachers LAN Network & QR Section */}
      {lanStatus && (
        <section className="rounded-2xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 dark:bg-[#080808] dark:border dark:border-[#242424] text-emerald-600 dark:text-[#00D878]">
                <Globe className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-[#1E293B] dark:text-[#FFFFFF]">
                  شبكة المدرسين ورمز الدخول QR
                </h3>
                <p className="text-xs text-[#64748B] dark:text-[#A3A3A3]">
                  اتصال من الموبايل عبر Hotspot الحاسبة أو راوتر المدرسة
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                lanStatus.enabled
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-[#080808] dark:border dark:border-[#00D878]/40 dark:text-[#00D878]'
                  : 'bg-rose-50 text-rose-700 dark:bg-[#080808] dark:border dark:border-[#E35D6A]/40 dark:text-[#E35D6A]'
              }`}
            >
              {lanStatus.enabled ? 'خادم المدرسين يعمل' : 'الخادم غير متاح'}
            </span>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <MotionButton
              type="button"
              subtleHover
              onClick={() => setShowTeacherPreview(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#3156C9] bg-[#F8FAFC] hover:bg-[#EDF1F7] dark:border-[#242424] dark:bg-[#080808] dark:hover:bg-[#151515] px-4 py-2.5 text-xs font-bold text-[#3156C9] dark:text-[#00D878] cursor-pointer"
            >
              <Eye className="h-4 w-4" /> معاينة صفحة المدرس
            </MotionButton>
            <MotionButton
              type="button"
              subtleHover
              onClick={openWindowsHotspotSettings}
              disabled={hotspotOpening}
              className="inline-flex items-center gap-2 rounded-xl bg-[#3156C9] dark:bg-[#00D878] dark:hover:bg-[#00C06B] px-4 py-2.5 text-xs font-bold text-white dark:text-black disabled:opacity-50 cursor-pointer"
            >
              {hotspotOpening ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Wifi className="h-4 w-4" />
              )}
              {hotspotOpening ? 'جارٍ فتح الإعدادات...' : 'إعداد نقطة اتصال الحاسبة'}
            </MotionButton>
            <MotionButton
              type="button"
              subtleHover
              onClick={() => void refreshLanStatus()}
              disabled={lanRefreshing}
              className="inline-flex items-center gap-2 rounded-xl border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] dark:border-[#242424] dark:bg-[#080808] dark:hover:bg-[#151515] px-4 py-2.5 text-xs font-bold text-[#334155] dark:text-[#FFFFFF] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${lanRefreshing ? 'animate-spin' : ''}`} /> تحديث
              الشبكة
            </MotionButton>
          </div>

          {lanStatus.addresses.length > 0 ? (
            <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
              <div className="space-y-3">
                <label className="block text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                  اختر الشبكة التي سيتصل بها المدرسون
                  <select
                    value={selectedLanUrl}
                    onChange={(e) => setSelectedLanUrl(e.target.value)}
                    className="mt-2 w-full rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#080808] dark:text-[#FFFFFF] p-3 text-sm"
                  >
                    {lanStatus.addresses.map((item) => (
                      <option key={item.url} value={item.url}>
                        {item.label} — {item.address}
                      </option>
                    ))}
                  </select>
                </label>
                {lanStatus.addresses
                  .filter((item) => item.url === selectedLanUrl)
                  .map((item) => (
                    <div
                      key={item.url}
                      className="rounded-xl bg-[#F4F6FA] dark:bg-[#080808] dark:border dark:border-[#242424] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-[#1E293B] dark:text-[#FFFFFF]">
                            {item.label}
                          </p>
                          <p
                            dir="ltr"
                            className="mt-1 text-sm font-black text-[#3156C9] dark:text-[#00D878]"
                          >
                            {item.url}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigator.clipboard?.writeText(item.url)}
                          title="نسخ الرابط"
                          className="rounded-lg border border-[#DCE3ED] bg-white hover:bg-[#EDF1F7] text-[#334155] dark:border-[#242424] dark:bg-[#0D0D0D] dark:hover:bg-[#151515] dark:text-[#FFFFFF] p-2 cursor-pointer"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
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
                {lanQrImage ? (
                  <img
                    src={lanQrImage}
                    alt="رمز QR لبوابة المدرسين"
                    className="h-56 w-56 max-w-full object-contain"
                  />
                ) : (
                  <div className="grid h-56 w-56 place-items-center text-slate-400">
                    <QrCode className="h-16 w-16" />
                  </div>
                )}
                <p className="mt-2 text-sm font-black text-slate-800">
                  امسح الرمز لفتح بوابة المدرسين
                </p>
                <p className="mt-1 text-center text-[11px] text-slate-500">
                  يجب الاتصال بالشبكة المختارة أولاً
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-dashed border-[#CBD5E1] dark:border-[#242424] dark:bg-[#080808] p-4">
              <p className="text-sm font-bold text-[#334155] dark:text-[#FFFFFF]">
                لم نعثر على عنوان شبكة محلية حالياً.
              </p>
              <p className="mt-1 text-xs leading-6 text-[#64748B] dark:text-[#A3A3A3]">
                إذا تريد بث الشبكة من الحاسبة، اضغط «تشغيل نقطة اتصال الحاسبة»، فعّل نقطة الاتصال في
                Windows، ثم اضغط «تحديث الشبكة». أو اربط الحاسبة بالراوتر ثم حدّث العناوين.
              </p>
            </div>
          )}
          <p className="mt-3 text-[11px] leading-6 text-[#64748B] dark:text-[#A3A3A3]">
            ملاحظة: اسم شبكة Wi-Fi وكلمة مرورها تضبطهما من Windows أو الراوتر. إذا طلب جدار حماية
            Windows السماح للتطبيق، اختر الشبكات الخاصة. يجب إبقاء الحاسبة والبرنامج قيد التشغيل
            طوال فترة إدخال الدرجات.
          </p>
        </section>
      )}

      {/* Teacher Portal Preview Modal */}
      <AnimatePresence>
        {showTeacherPreview && (
          <MotionModal
            key="teacher-preview-modal"
            backdropClassName="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-2 sm:p-5"
            panelClassName="flex max-h-[96vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            onBackdropClick={() => setShowTeacherPreview(false)}
          >
            <div
              className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3"
              dir="rtl"
            >
              <div>
                <h3 className="text-sm font-black text-slate-800">معاينة صفحة المدرس</h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  معاينة حساب المدرس التجريبي — جميع الصفوف والمواد والشعب
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTeacherPreview(false)}
                className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label="إغلاق المعاينة"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <TeacherPortalApp previewMode />
            </div>
          </MotionModal>
        )}
      </AnimatePresence>

      {/* Create Teacher Modal (Unified style with Edit Modal) */}
      <AnimatePresence>
        {isCreateModalOpen && (
          <MotionModal
            key="create-teacher-modal"
            backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 dark:bg-black/80 backdrop-blur-xs"
            panelClassName="flex flex-col w-full max-w-4xl max-h-[92dvh] overflow-hidden bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl shadow-2xl text-[#1E293B] dark:text-[#FFFFFF]"
            onBackdropClick={closeCreateModal}
          >
            <div
              className="flex shrink-0 items-center justify-between gap-3 px-5 py-4 border-b border-[#DCE3ED] dark:border-[#242424]"
              dir="rtl"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#3156C9]/10 dark:bg-[#080808] dark:border dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">
                    إضافة حساب مدرس جديد
                  </h4>
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
                    أدخل بيانات الحساب وحدد التكليفات الأولية الاختيارية للمدرس
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeCreateModal}
                disabled={busy}
                aria-label="إغلاق نافذة إضافة المدرس"
                className="p-2 rounded-lg hover:bg-[#EDF1F7] dark:hover:bg-[#151515] text-[#64748B] dark:text-[#A3A3A3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={createTeacher}
              className="flex flex-col min-h-0 flex-1 overflow-hidden"
              dir="rtl"
            >
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {createModalError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-[#080808] dark:border-[#E35D6A]/40 p-3 text-xs font-bold text-rose-700 dark:text-[#E35D6A]"
                  >
                    {createModalError}
                  </div>
                )}

                <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-4 space-y-4">
                  <h5 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">
                    البيانات الأساسية وكلمة المرور
                  </h5>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                      اسم المدرس
                      <input
                        id="create-teacher-fullname"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="مثال: أ. محمد علي"
                        className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF]"
                      />
                    </label>
                    <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                      اسم المستخدم
                      <input
                        id="create-teacher-username"
                        dir="ltr"
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="مثال: m.ali"
                        className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] font-mono"
                      />
                    </label>

                    <div>
                      <label
                        htmlFor="create-teacher-password"
                        className="block text-xs font-bold text-[#334155] dark:text-[#A3A3A3]"
                      >
                        كلمة المرور
                      </label>
                      <div className="relative mt-1">
                        <input
                          id="create-teacher-password"
                          dir="ltr"
                          type={showCreatePassword ? 'text' : 'password'}
                          minLength={6}
                          autoComplete="new-password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="6 أحرف فأكثر"
                          className="w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 pl-10 bg-white dark:bg-[#0D0D0D] text-xs text-[#1E293B] dark:text-[#FFFFFF]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCreatePassword((prev) => !prev)}
                          aria-label={showCreatePassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                          className="absolute inset-y-0 left-0 pl-3 flex items-center text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] cursor-pointer"
                        >
                          {showCreatePassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="create-teacher-confirm-password"
                        className="block text-xs font-bold text-[#334155] dark:text-[#A3A3A3]"
                      >
                        تأكيد كلمة المرور
                      </label>
                      <div className="relative mt-1">
                        <input
                          id="create-teacher-confirm-password"
                          dir="ltr"
                          type={showCreateConfirmPassword ? 'text' : 'password'}
                          minLength={6}
                          autoComplete="new-password"
                          required
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="أعد إدخال كلمة المرور"
                          className="w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 pl-10 bg-white dark:bg-[#0D0D0D] text-xs text-[#1E293B] dark:text-[#FFFFFF]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCreateConfirmPassword((prev) => !prev)}
                          aria-label={
                            showCreateConfirmPassword ? 'إخفاء تأكيد كلمة المرور' : 'إظهار تأكيد كلمة المرور'
                          }
                          className="absolute inset-y-0 left-0 pl-3 flex items-center text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] cursor-pointer"
                        >
                          {showCreateConfirmPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Optional Initial Assignments */}
                <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-4 space-y-3">
                  <div>
                    <h5 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">
                      تكليفات أولية (اختياري)
                    </h5>
                    <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
                      يمكنك اختيار الصف والشعب والمادة الآن أو إضافتها لاحقاً من نافذة التعديل.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                    <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                      الصف
                      <select
                        className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF]"
                        value={createDraft.classId}
                        onChange={(e) =>
                          setCreateDraft({
                            ...createDraft,
                            classId: e.target.value,
                            sectionIds: [],
                            subjectId: '',
                          })
                        }
                      >
                        <option value="">اختر الصف</option>
                        {classes
                          .filter((c) => !c.isArchived)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <div className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                      الشعب
                      <div className="mt-1 max-h-28 overflow-y-auto rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF] p-2 space-y-1">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="dark:accent-[#00D878]"
                            checked={allCreateSectionsSelected}
                            disabled={!sectionsForCreate.length}
                            onChange={(e) =>
                              setCreateDraft({
                                ...createDraft,
                                sectionIds: e.target.checked
                                  ? sectionsForCreate.map((s) => s.id)
                                  : [],
                              })
                            }
                          />{' '}
                          تحديد جميع الشعب
                        </label>
                        {sectionsForCreate.map((s) => (
                          <label key={s.id} className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              className="dark:accent-[#00D878]"
                              checked={createDraft.sectionIds.includes(s.id)}
                              onChange={(e) =>
                                setCreateDraft({
                                  ...createDraft,
                                  sectionIds: e.target.checked
                                    ? [...createDraft.sectionIds, s.id]
                                    : createDraft.sectionIds.filter((id) => id !== s.id),
                                })
                              }
                            />
                            {s.name}
                          </label>
                        ))}
                        {!sectionsForCreate.length && (
                          <span className="text-[#94A3B8] dark:text-[#A3A3A3]">
                            {createDraft.classId ? 'الصف بدون شعب (تكليف عام للصف)' : 'اختر الصف لعرض شعبه'}
                          </span>
                        )}
                      </div>
                    </div>
                    <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                      المادة
                      <select
                        className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF]"
                        value={createDraft.subjectId}
                        onChange={(e) => setCreateDraft({ ...createDraft, subjectId: e.target.value })}
                      >
                        <option value="">اختر المادة</option>
                        {subjectsForCreate.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                      العام الدراسي
                      <select
                        className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF]"
                        value={createDraft.academicYearId}
                        onChange={(e) =>
                          setCreateDraft({ ...createDraft, academicYearId: e.target.value })
                        }
                      >
                        <option value="">اختر العام</option>
                        {academicYears.map((y) => (
                          <option key={y.id} value={y.id}>
                            {y.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808]">
                <MotionButton
                  type="button"
                  onClick={closeCreateModal}
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-bold hover:bg-[#EDF1F7] dark:hover:bg-[#151515] cursor-pointer disabled:opacity-50"
                >
                  إلغاء
                </MotionButton>
                <MotionButton
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{busy ? 'جارٍ الإنشاء...' : 'إنشاء الحساب'}</span>
                </MotionButton>
              </div>
            </form>
          </MotionModal>
        )}
      </AnimatePresence>

      {/* Edit Teacher Modal */}
      <AnimatePresence>
        {editingTeacher && (
          <MotionModal
            key={`edit-teacher-modal-${editingTeacher.id}`}
            backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 dark:bg-black/80 backdrop-blur-xs"
            panelClassName="flex flex-col w-full max-w-4xl max-h-[92dvh] overflow-hidden bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl shadow-2xl text-[#1E293B] dark:text-[#FFFFFF]"
            onBackdropClick={closeEditModal}
          >
            <div
              className="flex shrink-0 items-center justify-between gap-3 px-5 py-4 border-b border-[#DCE3ED] dark:border-[#242424]"
              dir="rtl"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#3156C9]/10 dark:bg-[#080808] dark:border dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center">
                  <Edit2 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">
                    تعديل حساب المدرس: {editingTeacher.fullName || editingTeacher.username}
                  </h4>
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
                    إدارة البيانات الأساسية، حالة الحساب، صلاحية إدخال الدرجات، كلمة المرور، والتكليفات
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                disabled={modalSaving}
                aria-label="إغلاق نافذة التعديل"
                className="p-2 rounded-lg hover:bg-[#EDF1F7] dark:hover:bg-[#151515] text-[#64748B] dark:text-[#A3A3A3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={saveEditModalChanges}
              className="flex flex-col min-h-0 flex-1 overflow-hidden"
              dir="rtl"
            >
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {modalError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-[#080808] dark:border-[#E35D6A]/40 p-3 text-xs font-bold text-rose-700 dark:text-[#E35D6A]"
                  >
                    {modalError}
                  </div>
                )}

                {/* Basic Info, Password, Status & Grade Entry Permission */}
                <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-4 space-y-4">
                  <h5 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">
                    البيانات الأساسية وحالة الحساب
                  </h5>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                      اسم المدرس
                      <input
                        type="text"
                        required
                        value={editFullName}
                        onChange={(e) => setEditFullName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF]"
                      />
                    </label>
                    <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                      اسم المستخدم
                      <input
                        dir="ltr"
                        type="text"
                        required
                        value={editUsername}
                        onChange={(e) => setEditUsername(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] font-mono"
                      />
                    </label>

                    <div>
                      <label
                        htmlFor="edit-teacher-new-password"
                        className="block text-xs font-bold text-[#334155] dark:text-[#A3A3A3]"
                      >
                        كلمة المرور الجديدة (اختيارية)
                      </label>
                      <div className="relative mt-1">
                        <input
                          id="edit-teacher-new-password"
                          dir="ltr"
                          type={showEditPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={editNewPassword}
                          onChange={(e) => setEditNewPassword(e.target.value)}
                          placeholder="اتركه فارغاً للإبقاء على كلمة المرور الحالية"
                          className="w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 pl-10 bg-white dark:bg-[#0D0D0D] text-xs text-[#1E293B] dark:text-[#FFFFFF]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowEditPassword((prev) => !prev)}
                          aria-label={
                            showEditPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'
                          }
                          className="absolute inset-y-0 left-0 pl-3 flex items-center text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] cursor-pointer"
                        >
                          {showEditPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#A3A3A3] flex items-center gap-1">
                        <KeyRound className="w-3 h-3" />
                        لا يتم عرض كلمة المرور القديمة؛ تُحدَّث فقط عند إدخال 6 أحرف فأكثر.
                      </p>
                    </div>

                    <div>
                      <span className="block text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                        حالة الحساب
                      </span>
                      <div className="mt-1 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          aria-pressed={editIsActive}
                          onClick={() => setEditIsActive(true)}
                          className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-black cursor-pointer transition-colors ${
                            editIsActive
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:border-[#00D878] dark:bg-[#00D878]/10 dark:text-[#00D878]'
                              : 'border-[#DCE3ED] bg-white text-[#475569] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#A3A3A3]'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          مفعّل
                        </button>
                        <button
                          type="button"
                          aria-pressed={!editIsActive}
                          onClick={() => setEditIsActive(false)}
                          className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-black cursor-pointer transition-colors ${
                            !editIsActive
                              ? 'border-[#C83D4B] bg-rose-50 text-[#C83D4B] dark:border-[#E35D6A] dark:bg-[#E35D6A]/10 dark:text-[#E35D6A]'
                              : 'border-[#DCE3ED] bg-white text-[#475569] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#A3A3A3]'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          معطّل
                        </button>
                      </div>
                      <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                        {editIsActive
                          ? 'الحساب مفعّل ويمكن للمدرس تسجيل الدخول لبوابة المدرسين.'
                          : 'تعطيل الحساب يمنع تسجيل الدخول دون حذف التكليفات أو الدرجات.'}
                      </p>
                    </div>

                    <div className="md:col-span-2">
                      <span className="block text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                        صلاحية إدخال الدرجات (مستقلة عن حالة الحساب)
                      </span>
                      <div className="mt-1 grid grid-cols-2 gap-2 sm:max-w-md">
                        <button
                          type="button"
                          aria-pressed={editGradeEntryEnabled}
                          onClick={() => setEditGradeEntryEnabled(true)}
                          className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-black cursor-pointer transition-colors ${
                            editGradeEntryEnabled
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:border-[#00D878] dark:bg-[#00D878]/10 dark:text-[#00D878]'
                              : 'border-[#DCE3ED] bg-white text-[#475569] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#A3A3A3]'
                          }`}
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          تشغيل
                        </button>
                        <button
                          type="button"
                          aria-pressed={!editGradeEntryEnabled}
                          onClick={() => setEditGradeEntryEnabled(false)}
                          className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-black cursor-pointer transition-colors ${
                            !editGradeEntryEnabled
                              ? 'border-amber-600 bg-amber-50 text-amber-800 dark:border-[#D69B42] dark:bg-[#D69B42]/10 dark:text-[#D69B42]'
                              : 'border-[#DCE3ED] bg-white text-[#475569] dark:border-[#242424] dark:bg-[#0D0D0D] dark:text-[#A3A3A3]'
                          }`}
                        >
                          <Lock className="w-3.5 h-3.5" />
                          إيقاف
                        </button>
                      </div>
                      <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                        {editGradeEntryEnabled
                          ? 'يُسمح للمدرس بإدخال وتعديل الدرجات عند فتح الفترة.'
                          : 'يظل المدرس قادراً على تسجيل الدخول ومعاينة البيانات دون تعديل أو إضافة درجات.'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Teacher Assignments & Permissions */}
                <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h5 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">
                        التكليفات والصلاحيات ({modalAssignments.length})
                      </h5>
                      <p className="text-[11px] text-[#64748B] dark:text-[#A3A3A3]">
                        أضف أو عدّل أو احذف التكليفات، ثم اضغط «حفظ التعديلات» لاعتمادها.
                      </p>
                    </div>
                  </div>

                  {/* Add assignment row */}
                  <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-3 space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                      <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                        الصف
                        <select
                          className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF]"
                          value={modalDraft.classId}
                          onChange={(e) =>
                            setModalDraft({
                              ...modalDraft,
                              classId: e.target.value,
                              sectionIds: [],
                              subjectId: '',
                            })
                          }
                        >
                          <option value="">اختر الصف</option>
                          {classes
                            .filter((c) => !c.isArchived)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                        </select>
                      </label>

                      <div className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                        الشعب
                        <div className="mt-1 max-h-24 overflow-y-auto rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF] p-2 space-y-1">
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              className="dark:accent-[#00D878]"
                              checked={allModalSectionsSelected}
                              disabled={!sectionsForModalDraft.length}
                              onChange={(e) =>
                                setModalDraft({
                                  ...modalDraft,
                                  sectionIds: e.target.checked
                                    ? sectionsForModalDraft.map((s) => s.id)
                                    : [],
                                })
                              }
                            />{' '}
                            تحديد جميع الشعب
                          </label>
                          {sectionsForModalDraft.map((s) => (
                            <label key={s.id} className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                className="dark:accent-[#00D878]"
                                checked={modalDraft.sectionIds.includes(s.id)}
                                onChange={(e) =>
                                  setModalDraft({
                                    ...modalDraft,
                                    sectionIds: e.target.checked
                                      ? [...modalDraft.sectionIds, s.id]
                                      : modalDraft.sectionIds.filter((id) => id !== s.id),
                                  })
                                }
                              />
                              {s.name}
                            </label>
                          ))}
                          {!sectionsForModalDraft.length && (
                            <span className="text-[#94A3B8] dark:text-[#A3A3A3]">
                              {modalDraft.classId ? 'بدون شعب' : 'اختر الصف'}
                            </span>
                          )}
                        </div>
                      </div>

                      <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                        المادة
                        <select
                          className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF]"
                          value={modalDraft.subjectId}
                          onChange={(e) =>
                            setModalDraft({ ...modalDraft, subjectId: e.target.value })
                          }
                        >
                          <option value="">اختر المادة</option>
                          {subjectsForModalDraft.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                        العام الدراسي
                        <select
                          className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF]"
                          value={modalDraft.academicYearId}
                          onChange={(e) =>
                            setModalDraft({ ...modalDraft, academicYearId: e.target.value })
                          }
                        >
                          <option value="">اختر العام</option>
                          {academicYears.map((y) => (
                            <option key={y.id} value={y.id}>
                              {y.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={addStagedAssignments}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#3156C9] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black px-3.5 py-2 text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      إضافة التكليف إلى القائمة
                    </button>
                  </div>

                  {/* Filter modal assignments */}
                  {modalAssignments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      <input
                        placeholder="بحث ضمن التكليفات..."
                        value={modalAssignmentSearch}
                        onChange={(e) => setModalAssignmentSearch(e.target.value)}
                        className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF] text-xs"
                      />
                      <select
                        value={modalFilterClass}
                        onChange={(e) => setModalFilterClass(e.target.value)}
                        className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF] text-xs"
                      >
                        <option value="">كل الصفوف</option>
                        {classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={modalFilterSubject}
                        onChange={(e) => setModalFilterSubject(e.target.value)}
                        className="rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-transparent dark:bg-[#080808] dark:text-[#FFFFFF] text-xs"
                      >
                        <option value="">كل المواد</option>
                        {subjects.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {modalAssignmentsLoading ? (
                    <div className="py-6 text-center text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
                      جارٍ تحميل تكليفات المدرس...
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-[#DCE3ED] dark:border-[#242424]">
                      <table className="w-full text-xs text-right">
                        <thead>
                          <tr className="bg-[#F4F6FA] dark:bg-[#151515] dark:text-[#FFFFFF] border-b border-[#DCE3ED] dark:border-[#242424]">
                            <th className="p-2.5">العام</th>
                            <th className="p-2.5">الصف</th>
                            <th className="p-2.5">الشعبة</th>
                            <th className="p-2.5">المادة</th>
                            <th className="p-2.5">الإجراءات</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visibleModalAssignments.map((item) => {
                            const otherSections = sections.filter(
                              (s) => s.classId === item.classId && s.id !== item.sectionId
                            );
                            return (
                              <React.Fragment key={item.id}>
                                <tr className="border-b border-[#DCE3ED] dark:border-[#242424]">
                                  <td className="p-2.5">
                                    {academicYears.find((y) => y.id === item.academicYearId)
                                      ?.name || 'عام غير معروف'}
                                  </td>
                                  <td className="p-2.5">
                                    {classes.find((c) => c.id === item.classId)?.name ||
                                      'صف غير معروف'}
                                  </td>
                                  <td className="p-2.5">
                                    {sections.find((s) => s.id === item.sectionId)?.name ||
                                      'بدون شعبة'}
                                  </td>
                                  <td className="p-2.5">
                                    {subjects.find((s) => s.id === item.subjectId)?.name ||
                                      'مادة غير معروفة'}
                                  </td>
                                  <td className="p-2.5">
                                    <div className="flex flex-wrap gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (modalInlineEditId === item.id) {
                                            setModalInlineEditId('');
                                            setModalInlineDraft(null);
                                          } else {
                                            setModalInlineEditId(item.id);
                                            setModalInlineDraft({ ...item });
                                          }
                                        }}
                                        className="rounded border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] text-[#334155] dark:border-[#242424] dark:bg-[#080808] dark:hover:bg-[#151515] dark:text-[#FFFFFF] px-2 py-1 cursor-pointer"
                                      >
                                        <Edit2 className="inline w-3 h-3 ml-1" />
                                        تعديل
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => removeStagedAssignment(item.id)}
                                        className="rounded border border-rose-300 bg-rose-50 hover:bg-rose-100 dark:border-[#E35D6A]/40 dark:bg-[#080808] dark:hover:bg-[#151515] text-rose-600 dark:text-[#E35D6A] px-2 py-1 cursor-pointer"
                                      >
                                        <Trash2 className="inline w-3 h-3 ml-1" />
                                        إزالة
                                      </button>
                                    </div>
                                  </td>
                                </tr>

                                {modalInlineEditId === item.id && modalInlineDraft && (
                                  <tr className="border-b border-[#DCE3ED] dark:border-[#242424]">
                                    <td
                                      colSpan={5}
                                      className="p-2.5 bg-[#F4F6FA] dark:bg-[#080808]"
                                    >
                                      <div className="flex flex-wrap items-center gap-2">
                                        <select
                                          className="rounded border border-[#DCE3ED] dark:border-[#242424] p-1.5 bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF]"
                                          value={modalInlineDraft.classId}
                                          onChange={(e) =>
                                            setModalInlineDraft({
                                              ...modalInlineDraft,
                                              classId: e.target.value,
                                              sectionId: '',
                                              subjectId: '',
                                            })
                                          }
                                        >
                                          <option value="">الصف</option>
                                          {classes.map((c) => (
                                            <option key={c.id} value={c.id}>
                                              {c.name}
                                            </option>
                                          ))}
                                        </select>
                                        <select
                                          className="rounded border border-[#DCE3ED] dark:border-[#242424] p-1.5 bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF]"
                                          value={modalInlineDraft.sectionId}
                                          onChange={(e) =>
                                            setModalInlineDraft({
                                              ...modalInlineDraft,
                                              sectionId: e.target.value,
                                            })
                                          }
                                        >
                                          <option value="">
                                            {sections.filter((s) => s.classId === modalInlineDraft.classId).length === 0
                                              ? 'بدون شعبة'
                                              : 'الشعبة'}
                                          </option>
                                          {sections
                                            .filter((s) => s.classId === modalInlineDraft.classId)
                                            .map((s) => (
                                              <option key={s.id} value={s.id}>
                                                {s.name}
                                              </option>
                                            ))}
                                        </select>
                                        <select
                                          className="rounded border border-[#DCE3ED] dark:border-[#242424] p-1.5 bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF]"
                                          value={modalInlineDraft.subjectId}
                                          onChange={(e) =>
                                            setModalInlineDraft({
                                              ...modalInlineDraft,
                                              subjectId: e.target.value,
                                            })
                                          }
                                        >
                                          <option value="">المادة</option>
                                          {subjects
                                            .filter((s) => s.classId === modalInlineDraft.classId)
                                            .map((s) => (
                                              <option key={s.id} value={s.id}>
                                                {s.name}
                                              </option>
                                            ))}
                                        </select>
                                        <select
                                          className="rounded border border-[#DCE3ED] dark:border-[#242424] p-1.5 bg-white dark:bg-[#0D0D0D] dark:text-[#FFFFFF]"
                                          value={modalInlineDraft.academicYearId}
                                          onChange={(e) =>
                                            setModalInlineDraft({
                                              ...modalInlineDraft,
                                              academicYearId: e.target.value,
                                            })
                                          }
                                        >
                                          {academicYears.map((y) => (
                                            <option key={y.id} value={y.id}>
                                              {y.name}
                                            </option>
                                          ))}
                                        </select>
                                        <button
                                          type="button"
                                          onClick={applyInlineAssignmentEdit}
                                          className="inline-flex items-center gap-1 rounded bg-[#3156C9] dark:bg-[#00D878] dark:text-black text-white px-3 py-1.5 font-bold cursor-pointer"
                                        >
                                          <Check className="w-3.5 h-3.5" /> اعتماد
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                )}

                                {otherSections.length > 0 && (
                                  <tr className="border-b border-[#DCE3ED] dark:border-[#242424] bg-[#FCFDFF] dark:bg-[#0A0A0A]">
                                    <td
                                      colSpan={5}
                                      className="px-2.5 py-1.5 text-[11px] text-[#64748B] dark:text-[#A3A3A3]"
                                    >
                                      <div className="flex flex-wrap items-center gap-2">
                                        <Copy className="w-3 h-3" />
                                        <span>نسخ إلى شعبة:</span>
                                        <select
                                          className="rounded border border-[#DCE3ED] dark:border-[#242424] p-1 bg-white dark:bg-[#080808] dark:text-[#FFFFFF]"
                                          value={modalCopySections[item.id] || ''}
                                          onChange={(e) =>
                                            setModalCopySections((old) => ({
                                              ...old,
                                              [item.id]: e.target.value,
                                            }))
                                          }
                                        >
                                          <option value="">اختر شعبة أخرى</option>
                                          {otherSections.map((s) => (
                                            <option key={s.id} value={s.id}>
                                              {s.name}
                                            </option>
                                          ))}
                                        </select>
                                        <button
                                          type="button"
                                          onClick={() => copyStagedAssignment(item)}
                                          className="rounded border border-[#DCE3ED] bg-[#F8FAFC] hover:bg-[#EDF1F7] text-[#334155] dark:border-[#242424] dark:bg-[#080808] dark:hover:bg-[#151515] dark:text-[#FFFFFF] px-2 py-1 cursor-pointer"
                                        >
                                          نسخ التكليف
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                          {visibleModalAssignments.length === 0 && (
                            <tr>
                              <td
                                colSpan={5}
                                className="p-5 text-center text-[#64748B] dark:text-[#A3A3A3]"
                              >
                                {modalAssignments.length === 0
                                  ? 'لا توجد تكليفات مسجلة لهذا المدرس حالياً.'
                                  : 'لا توجد تكليفات مطابقة للبحث.'}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808]">
                <MotionButton
                  type="button"
                  onClick={closeEditModal}
                  disabled={modalSaving}
                  className="px-4 py-2 rounded-xl bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-bold hover:bg-[#EDF1F7] dark:hover:bg-[#151515] cursor-pointer disabled:opacity-50"
                >
                  إلغاء
                </MotionButton>
                <MotionButton
                  type="submit"
                  disabled={modalSaving || modalAssignmentsLoading}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{modalSaving ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</span>
                </MotionButton>
              </div>
            </form>
          </MotionModal>
        )}
      </AnimatePresence>

      {/* Create Teacher Modal */}
      <AnimatePresence>
        {showCreateModal && (
          <MotionModal
            key="create-teacher-modal"
            backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 dark:bg-black/80 backdrop-blur-xs"
            panelClassName="flex flex-col w-full max-w-4xl max-h-[92dvh] overflow-hidden bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl shadow-2xl text-[#1E293B] dark:text-[#FFFFFF]"
            onBackdropClick={closeCreateModal}
          >
            <div
              className="flex shrink-0 items-center justify-between gap-3 px-5 py-4 border-b border-[#DCE3ED] dark:border-[#242424]"
              dir="rtl"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#3156C9]/10 dark:bg-[#080808] dark:border dark:border-[#242424] text-[#3156C9] dark:text-[#00D878] flex items-center justify-center">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-black text-[#1E293B] dark:text-[#FFFFFF]">
                    إضافة حساب مدرس جديد
                  </h4>
                  <p className="text-xs text-[#64748B] dark:text-[#A3A3A3] mt-0.5">
                    أدخل بيانات المدرس وحدد التكليفات الأولية الاختيارية ثم اضغط إنشاء الحساب
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeCreateModal}
                disabled={busy}
                aria-label="إغلاق نافذة إضافة مدرس"
                className="p-2 rounded-lg hover:bg-[#EDF1F7] dark:hover:bg-[#151515] text-[#64748B] dark:text-[#A3A3A3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={createTeacher}
              noValidate
              data-create-teacher-form="true"
              className="flex flex-col min-h-0 flex-1 overflow-hidden"
              dir="rtl"
            >
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {createModalError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-[#080808] dark:border-[#E35D6A]/40 p-3 text-xs font-bold text-rose-700 dark:text-[#E35D6A]"
                  >
                    {createModalError}
                  </div>
                )}

                <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-4 space-y-4">
                  <h5 className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">
                    بيانات الحساب الأساسية
                  </h5>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                      اسم المدرس
                      <input
                        id="create-teacher-fullname"
                        type="text"
                        className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF]"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                      />
                    </label>
                    <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                      اسم المستخدم
                      <input
                        id="create-teacher-username"
                        dir="ltr"
                        type="text"
                        className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] font-mono"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        required
                      />
                    </label>

                    <div>
                      <label
                        htmlFor="create-teacher-password"
                        className="block text-xs font-bold text-[#334155] dark:text-[#A3A3A3]"
                      >
                        كلمة المرور
                      </label>
                      <div className="relative mt-1">
                        <input
                          id="create-teacher-password"
                          dir="ltr"
                          type={showCreatePassword ? 'text' : 'password'}
                          minLength={6}
                          autoComplete="new-password"
                          className="w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 pl-10 bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF]"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowCreatePassword((prev) => !prev)}
                          aria-label={
                            showCreatePassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'
                          }
                          className="absolute inset-y-0 left-0 pl-3 flex items-center text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] cursor-pointer"
                        >
                          {showCreatePassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="create-teacher-confirm-password"
                        className="block text-xs font-bold text-[#334155] dark:text-[#A3A3A3]"
                      >
                        تأكيد كلمة المرور
                      </label>
                      <div className="relative mt-1">
                        <input
                          id="create-teacher-confirm-password"
                          dir="ltr"
                          type={showCreateConfirmPassword ? 'text' : 'password'}
                          minLength={6}
                          autoComplete="new-password"
                          className="w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2.5 pl-10 bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF]"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowCreateConfirmPassword((prev) => !prev)}
                          aria-label={
                            showCreateConfirmPassword
                              ? 'إخفاء تأكيد كلمة المرور'
                              : 'إظهار تأكيد كلمة المرور'
                          }
                          className="absolute inset-y-0 left-0 pl-3 flex items-center text-[#64748B] dark:text-[#A3A3A3] hover:text-[#1E293B] dark:hover:text-[#FFFFFF] cursor-pointer"
                        >
                          {showCreateConfirmPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] dark:bg-[#080808] p-4 space-y-3">
                  <h5 className="font-black text-sm text-[#1E293B] dark:text-[#FFFFFF]">
                    تكليفات أولية (اختياري)
                  </h5>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                    <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                      الصف
                      <select
                        className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF]"
                        value={createDraft.classId}
                        onChange={(e) =>
                          setCreateDraft({
                            ...createDraft,
                            classId: e.target.value,
                            sectionIds: [],
                            subjectId: '',
                          })
                        }
                      >
                        <option value="">اختر الصف</option>
                        {classes
                          .filter((c) => !c.isArchived)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <div className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                      الشعب
                      <div className="mt-1 max-h-28 overflow-y-auto rounded-lg border border-[#DCE3ED] dark:border-[#242424] bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF] p-2 space-y-1">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="dark:accent-[#00D878]"
                            checked={allCreateSectionsSelected}
                            disabled={!sectionsForCreate.length}
                            onChange={(e) =>
                              setCreateDraft({
                                ...createDraft,
                                sectionIds: e.target.checked
                                  ? sectionsForCreate.map((s) => s.id)
                                  : [],
                              })
                            }
                          />{' '}
                          تحديد جميع الشعب
                        </label>
                        {sectionsForCreate.map((s) => (
                          <label key={s.id} className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              className="dark:accent-[#00D878]"
                              checked={createDraft.sectionIds.includes(s.id)}
                              onChange={(e) =>
                                setCreateDraft({
                                  ...createDraft,
                                  sectionIds: e.target.checked
                                    ? [...createDraft.sectionIds, s.id]
                                    : createDraft.sectionIds.filter((id) => id !== s.id),
                                })
                              }
                            />
                            {s.name}
                          </label>
                        ))}
                        {!sectionsForCreate.length && (
                          <span className="text-[#94A3B8] dark:text-[#A3A3A3]">
                            {createDraft.classId ? 'الصف بدون شعب (تكليف عام للصف)' : 'اختر الصف لعرض شعبه'}
                          </span>
                        )}
                      </div>
                    </div>
                    <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                      المادة
                      <select
                        className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF]"
                        value={createDraft.subjectId}
                        onChange={(e) =>
                          setCreateDraft({ ...createDraft, subjectId: e.target.value })
                        }
                      >
                        <option value="">اختر المادة</option>
                        {subjectsForCreate.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs font-bold text-[#334155] dark:text-[#A3A3A3]">
                      العام الدراسي
                      <select
                        className="mt-1 w-full rounded-lg border border-[#DCE3ED] dark:border-[#242424] p-2 bg-white dark:bg-[#0D0D0D] text-[#1E293B] dark:text-[#FFFFFF]"
                        value={createDraft.academicYearId}
                        onChange={(e) =>
                          setCreateDraft({ ...createDraft, academicYearId: e.target.value })
                        }
                      >
                        <option value="">اختر العام</option>
                        {academicYears.map((y) => (
                          <option key={y.id} value={y.id}>
                            {y.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808]">
                <MotionButton
                  type="button"
                  onClick={closeCreateModal}
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-bold hover:bg-[#EDF1F7] dark:hover:bg-[#151515] cursor-pointer disabled:opacity-50"
                >
                  إلغاء
                </MotionButton>
                <MotionButton
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{busy ? 'جارٍ الحفظ...' : 'إنشاء حساب المدرس'}</span>
                </MotionButton>
              </div>
            </form>
          </MotionModal>
        )}
      </AnimatePresence>

      {/* Delete Teacher Confirmation Modal */}
      <AnimatePresence>
        {deletingTeacher && (
          <MotionModal
            key={`delete-teacher-modal-${deletingTeacher.id}`}
            backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/80 backdrop-blur-xs"
            panelClassName="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-white dark:bg-[#0D0D0D] border border-[#DCE3ED] dark:border-[#242424] rounded-2xl p-5 shadow-2xl text-[#1E293B] dark:text-[#FFFFFF]"
            onBackdropClick={closeDeleteModal}
          >
            <div dir="rtl" className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#DCE3ED] dark:border-[#242424]">
                <h4 className="text-base font-black flex items-center gap-2 text-[#C83D4B] dark:text-[#E35D6A]">
                  <AlertTriangle className="w-5 h-5" />
                  تأكيد حذف حساب المدرس
                </h4>
                <button
                  type="button"
                  onClick={closeDeleteModal}
                  disabled={deleteActionBusy}
                  aria-label="إغلاق نافذة الحذف"
                  className="p-1.5 rounded-lg hover:bg-[#EDF1F7] dark:hover:bg-[#151515] text-[#64748B] dark:text-[#A3A3A3] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl border border-[#DCE3ED] dark:border-[#242424] bg-[#F8FAFC] dark:bg-[#080808] p-3">
                <div className="text-sm font-black text-[#1E293B] dark:text-[#FFFFFF]">
                  {deletingTeacher.fullName || deletingTeacher.username}
                </div>
                <div dir="ltr" className="text-xs font-mono text-[#64748B] dark:text-[#A3A3A3] mt-0.5 text-right">
                  @{deletingTeacher.username}
                </div>
              </div>

              {deleteModalError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-[#080808] dark:border-[#E35D6A]/40 p-3 text-xs font-bold text-rose-700 dark:text-[#E35D6A]"
                >
                  {deleteModalError}
                </div>
              )}

              {deleteCheckLoading ? (
                <div className="py-4 text-center text-xs font-bold text-[#64748B] dark:text-[#A3A3A3]">
                  جارٍ فحص التكليفات والسجلات المرتبطة بالحساب...
                </div>
              ) : deleteCheckResult?.allowed ? (
                <div className="space-y-4">
                  <p className="text-xs leading-6 text-[#334155] dark:text-[#E2E8F0]">
                    هل أنت متأكد من حذف هذا الحساب نهائياً؟ لا يرتبط الحساب حالياً بأي تكليفات أو
                    سجلات درجات أو نشاط تاريخي، ولن يمكن التراجع عن الحذف بعد تنفيذه.
                  </p>
                  <div className="flex justify-end gap-2.5 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
                    <MotionButton
                      type="button"
                      onClick={closeDeleteModal}
                      disabled={deleteActionBusy}
                      className="px-4 py-2 rounded-xl bg-[#EDF1F7] dark:bg-[#080808] border border-transparent dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-bold cursor-pointer"
                    >
                      إلغاء
                    </MotionButton>
                    <MotionButton
                      type="button"
                      onClick={confirmDeleteTeacher}
                      disabled={deleteActionBusy}
                      className="px-4 py-2 rounded-xl bg-[#C83D4B] hover:bg-[#B0313E] dark:bg-[#E35D6A] dark:hover:bg-[#CE4A57] text-white dark:text-black text-xs font-black cursor-pointer disabled:opacity-50"
                    >
                      {deleteActionBusy ? 'جارٍ الحذف...' : 'تأكيد الحذف'}
                    </MotionButton>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl border border-amber-300 bg-amber-50 dark:border-[#D69B42]/40 dark:bg-[#080808] p-3 text-xs leading-6 font-bold text-amber-900 dark:text-[#D69B42]">
                    {deleteCheckResult?.reason ||
                      'لا يمكن حذف هذا الحساب لارتباطه بسجلات قائمة. يمكنك تعطيل الحساب بدلاً من حذفه.'}
                  </div>
                  <div className="flex flex-wrap justify-end gap-2.5 pt-2 border-t border-[#DCE3ED] dark:border-[#242424]">
                    <MotionButton
                      type="button"
                      onClick={closeDeleteModal}
                      disabled={deleteActionBusy}
                      className="px-4 py-2 rounded-xl bg-[#EDF1F7] dark:bg-[#080808] border border-transparent dark:border-[#242424] text-[#1E293B] dark:text-[#FFFFFF] text-xs font-bold cursor-pointer"
                    >
                      إلغاء
                    </MotionButton>
                    {deleteCheckResult?.suggestDisable && (
                      <MotionButton
                        type="button"
                        onClick={disableTeacherInsteadOfDelete}
                        disabled={deleteActionBusy}
                        className="px-4 py-2 rounded-xl bg-[#3156C9] hover:bg-[#2749B0] dark:bg-[#00D878] dark:hover:bg-[#00C06B] text-white dark:text-black text-xs font-black cursor-pointer disabled:opacity-50"
                      >
                        {deleteActionBusy ? 'جارٍ التعطيل...' : 'تعطيل الحساب بدلاً من الحذف'}
                      </MotionButton>
                    )}
                  </div>
                </div>
              )}
            </div>
          </MotionModal>
        )}
      </AnimatePresence>
    </div>
  );
};
