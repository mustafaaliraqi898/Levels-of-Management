import {
  AcademicYear,
  SchoolClass,
  SchoolClassType,
  Section,
  Subject,
  Student,
  StudentStatus,
  GradeRecord,
  AppSettings,
  GradeStage,
  ExemptionSettings,
  UserAccount,
  CertificateTemplateConfig,
  StudentCardElement,
  StudentCardTemplateConfig,
  TeacherGradeRecordTemplateConfig,
  AdminCardSequenceOrderConfig,
  AcademicYearDecisionSettings,
  DecisionGrantRecord,
  StudentPromotionBatchLog,
  MinisterialEligibilitySettings,
  MinisterialAssistanceGrant,
  SystemActivityLog,
  ActivityActionType,
  ActivityChangeField,
  ActivitySectionKey,
  ActivityLogPageSize,
  ActivityLogQueryParams,
  ActivityLogPageResult,
  SystemNotification,
} from '../types';
import {
  buildActivityLog,
  diffObjectFields,
  isDuplicateRecentLog,
} from './activityLogger';
import {
  buildMinisterialGrantKey,
  getOriginalYearlyScore,
  MINISTERIAL_PASS_SCORE,
} from './ministerialEligibility';
import {
  generateLiveNotificationCandidates,
  reconcileNotifications,
} from './notifications';
import { normalizeNumeralStyle, setActiveNumeralStyle } from '../utils/numberFormat';
import { sanitizeRichTextLines } from '../utils/studentCardRichText';
import {
  saveTemplateImageToDB,
  loadTemplateImageFromDB,
} from './imageStore';
import {
  recalculateGradeRecord,
  calculateFinalScore,
  calculateSecondRoundFinalScore,
} from './calculations';
import {
  completeDemoSeedData,
} from './seedData';
import { hashPassword, generateSalt } from '../utils/crypto';
import { filterClassesByAcademicYear } from '../utils/academicYearUtils';
import {
  DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE,
  normalizeTeacherGradeRecordTemplate,
} from '../utils/teacherGradeRecordUtils';
import {
  DEFAULT_STUDENT_CARD_COLUMNS,
  DEFAULT_STUDENT_CARD_TEMPLATE,
} from '../constants/defaultStudentCardTemplate';
import {
  DEFAULT_ADMIN_CARD_COLUMNS,
  DEFAULT_ADMIN_CARD_TEMPLATE,
  DEFAULT_ADMIN_SCHOOL_NAME_ELEMENT_ID,
  DEFAULT_ADMIN_SCHOOL_NAME_TEXT,
  createDefaultAdminSchoolNameElement,
} from '../constants/defaultAdminCardTemplate';

export {
  DEFAULT_STUDENT_CARD_COLUMNS,
  DEFAULT_STUDENT_CARD_TEMPLATE,
  DEFAULT_ADMIN_CARD_COLUMNS,
  DEFAULT_ADMIN_CARD_TEMPLATE,
  DEFAULT_ADMIN_SCHOOL_NAME_ELEMENT_ID,
  DEFAULT_ADMIN_SCHOOL_NAME_TEXT,
  createDefaultAdminSchoolNameElement,
};



const STORAGE_KEY = 'school_grades_offline_db_v3';
const BROWSER_IDB_NAME = 'school_grades_browser_db_v1';
const BROWSER_IDB_STORE = 'snapshots';
const IDB_REDIRECT_FLAG = '__idbRedirect';

function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number; message?: string };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    /quota/i.test(String(e.message || ''))
  );
}

function openBrowserSnapshotDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB غير متاح في هذه البيئة'));
      return;
    }
    const req = indexedDB.open(BROWSER_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(BROWSER_IDB_STORE)) {
        idb.createObjectStore(BROWSER_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('فشل فتح قاعدة IndexedDB'));
  });
}

async function saveStateToIndexedDb(snapshot: DatabaseState): Promise<void> {
  const idb = await openBrowserSnapshotDb();
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(BROWSER_IDB_STORE, 'readwrite');
    const store = tx.objectStore(BROWSER_IDB_STORE);
    store.put(snapshot, STORAGE_KEY);
    tx.oncomplete = () => {
      idb.close();
      resolve();
    };
    tx.onerror = () => {
      const err = tx.error || new Error('فشل الحفظ في IndexedDB');
      idb.close();
      reject(err);
    };
    tx.onabort = () => {
      const err = tx.error || new Error('تم إلغاء معاملة الحفظ في IndexedDB');
      idb.close();
      reject(err);
    };
  });
}

async function loadStateFromIndexedDb(): Promise<DatabaseState | null> {
  const idb = await openBrowserSnapshotDb();
  return new Promise<DatabaseState | null>((resolve, reject) => {
    const tx = idb.transaction(BROWSER_IDB_STORE, 'readonly');
    const store = tx.objectStore(BROWSER_IDB_STORE);
    const req = store.get(STORAGE_KEY);
    req.onsuccess = () => {
      const val = (req.result as DatabaseState | undefined) || null;
      idb.close();
      resolve(val);
    };
    req.onerror = () => {
      const err = req.error || new Error('فشل قراءة البيانات من IndexedDB');
      idb.close();
      reject(err);
    };
  });
}

async function clearStateFromIndexedDb(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const idb = await openBrowserSnapshotDb();
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(BROWSER_IDB_STORE, 'readwrite');
    tx.objectStore(BROWSER_IDB_STORE).delete(STORAGE_KEY);
    tx.oncomplete = () => {
      idb.close();
      resolve();
    };
    tx.onerror = () => {
      const err = tx.error || new Error('فشل مسح النسخة المؤقتة في IndexedDB');
      idb.close();
      reject(err);
    };
  });
}

export const DEFAULT_CERTIFICATE_CONFIG: CertificateTemplateConfig = {
  templateImage: undefined,
  elements: {
    officialLogo: { x: 87, y: 13, width: 10, visible: true },
    kuficLogo: { x: 13, y: 13, width: 10, visible: true },
    studentName: { x: 50, y: 53, fontSize: 34, fontWeight: 'bold', fontColor: '#0f172a', fontFamily: 'Cairo', textAlign: 'center', visible: true },
    academicYear: { x: 78, y: 84, fontSize: 16, fontWeight: 'bold', fontColor: '#334155', fontFamily: 'Tajawal', textAlign: 'center', visible: true },
    directorName: { x: 22, y: 84, fontSize: 18, fontWeight: 'bold', fontColor: '#1e293b', fontFamily: 'Tajawal', textAlign: 'center', visible: true },
  },
};

export interface DatabaseState {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  settings: AppSettings;
  exemptionSettings?: Record<string, ExemptionSettings>;
  decisionSettings?: Record<string, AcademicYearDecisionSettings>;
  ministerialEligibilitySettings?: Record<string, MinisterialEligibilitySettings>;
  ministerialAssistanceGrants?: Record<string, MinisterialAssistanceGrant>;
  decisionGrants?: Record<string, DecisionGrantRecord>;
  certificateTemplate?: CertificateTemplateConfig;
  studentCardTemplate?: StudentCardTemplateConfig;
  adminCardTemplate?: StudentCardTemplateConfig;
  teacherGradeRecordTemplate?: TeacherGradeRecordTemplateConfig;
  adminCardSequenceOrder?: Record<string, AdminCardSequenceOrderConfig>;
  users?: UserAccount[];
  promotionLogs?: StudentPromotionBatchLog[];
  activityLogs?: SystemActivityLog[];
  systemNotifications?: SystemNotification[];
  version: string;
  lastBackupDate?: string;
  backupsCount?: number;
  lastAutoBackupDate?: string;
}

const INITIAL_SETTINGS: AppSettings = {
  schoolName: '',
  directorName: '',
  examCommitteeHead: '',
  city: '',
  roundingRule: 'standard',
  maxScoreDefault: 100,
  passScoreDefault: 50,
  confirmPreviousTermEdits: true,
  theme: 'dark',
  numeralStyle: 'western',
  backupPath: undefined,
  isAccessCodeConfigured: false,
};

export function buildGradeKey(ay: string, cl: string, sec: string, sub: string, st: string) {
  return `${ay}_${cl}_${sec}_${sub}_${st}`;
}

// VIRTUAL_SECTION_PREFIX removed as we are moving to native empty string support for sections

export function buildDecisionKey(ay: string, cl: string, sec: string, st: string, sub: string, rd: string) {
  return `${ay}_${cl}_${sec}_${st}_${sub}_${rd}`;
}

let nextEntitySeq = 0;

export type DeltaSettingsKey =
  | 'app_settings'
  | 'database_version'
  | 'security_access_code'
  | 'student_card_template'
  | 'admin_card_template'
  | 'teacher_grade_record_template'
  | 'admin_card_sequence_order'
  | 'ministerial_eligibility_settings'
  | 'ministerial_assistance_grants'
  | 'system_notifications';

export type DeltaPersistenceOperation =
  | { type: 'none' }
  | { type: 'full_sync'; activityLogs?: SystemActivityLog[] }
  | {
      type: 'grade';
      data: GradeRecord;
      removedDecisionGrantIds?: string[];
      activityLog?: SystemActivityLog;
    }
  | {
      type: 'grades_batch';
      data: GradeRecord[];
      removedDecisionGrantIds?: string[];
      activityLog?: SystemActivityLog;
    }
  | { type: 'student_upsert'; data: Student; activityLog?: SystemActivityLog }
  | { type: 'students_batch'; data: Student[]; activityLog?: SystemActivityLog }
  | {
      type: 'student_import_batch';
      newStudents: Student[];
      updatedStudents: Array<{
        studentId: string;
        academicYearId?: string;
        fields: Partial<Pick<Student, 'name' | 'registrationNumber' | 'fatherPhone' | 'birthDate'>>;
      }>;
      activityLog?: SystemActivityLog;
    }
  | {
      type: 'student_transfer';
      student: Student;
      updatedGrades?: GradeRecord[];
      deletedGradeIds?: string[];
      activityLog?: SystemActivityLog;
    }
  | { type: 'student_delete_cascade'; studentId: string; activityLog?: SystemActivityLog }
  | { type: 'student_delete_batch'; studentIds: string[]; activityLog?: SystemActivityLog }
  | { type: 'class_upsert'; data: SchoolClass; activityLog?: SystemActivityLog }
  | {
      type: 'class_with_sections';
      schoolClass: SchoolClass;
      sections: Section[];
      activityLogs?: SystemActivityLog[];
    }
  | { type: 'class_delete'; classId: string; activityLog?: SystemActivityLog }
  | { type: 'class_delete_cascade'; classId: string; activityLog?: SystemActivityLog }
  | { type: 'section_upsert'; data: Section; activityLog?: SystemActivityLog }
  | { type: 'section_delete'; sectionId: string; activityLog?: SystemActivityLog }
  | { type: 'subject_upsert'; data: Subject; activityLog?: SystemActivityLog }
  | { type: 'subjects_batch'; data: Subject[]; activityLog?: SystemActivityLog }
  | { type: 'subject_delete'; subjectId: string; activityLog?: SystemActivityLog }
  | { type: 'academic_year_upsert'; data: AcademicYear[]; activityLog?: SystemActivityLog }
  | { type: 'academic_year_delete'; yearId: string; activityLog?: SystemActivityLog }
  | { type: 'user_upsert'; data: UserAccount; activityLog?: SystemActivityLog }
  | { type: 'user_delete'; userId: string; activityLog?: SystemActivityLog }
  | { type: 'settings'; keys: DeltaSettingsKey[]; activityLog?: SystemActivityLog }
  | { type: 'exemption_settings'; data: ExemptionSettings; activityLog?: SystemActivityLog }
  | { type: 'decision_settings'; data: AcademicYearDecisionSettings; activityLog?: SystemActivityLog }
  | { type: 'decision_grant_upsert'; data: DecisionGrantRecord; activityLog?: SystemActivityLog }
  | { type: 'decision_grants_delete'; ids: string[]; activityLog?: SystemActivityLog }
  | { type: 'certificate_template'; data: CertificateTemplateConfig; activityLog?: SystemActivityLog }
  | {
      type: 'structure_copy';
      classes: SchoolClass[];
      sections: Section[];
      subjects: Subject[];
      activityLog?: SystemActivityLog;
    }
  | {
      type: 'student_promotion_batch';
      students: Student[];
      promotionLog: StudentPromotionBatchLog;
      activityLog?: SystemActivityLog;
    }
  | { type: 'activity_log_only'; activityLog?: SystemActivityLog };

export type StateChangeChannel =
  | 'grades'
  | 'students'
  | 'classes'
  | 'sections'
  | 'subjects'
  | 'academicYears'
  | 'settings'
  | 'users'
  | 'decisionGrants'
  | 'activityLogs'
  | 'notifications'
  | 'full';

const ALL_STATE_CHANNELS: readonly Exclude<StateChangeChannel, 'full'>[] = [
  'grades',
  'students',
  'classes',
  'sections',
  'subjects',
  'academicYears',
  'settings',
  'users',
  'decisionGrants',
  'activityLogs',
  'notifications',
];

function getChannelsForOperation(operation: DeltaPersistenceOperation): StateChangeChannel[] {
  switch (operation.type) {
    case 'none':
      return [];
    case 'full_sync':
      return ['full'];
    case 'grade':
    case 'grades_batch': {
      const channels: StateChangeChannel[] = ['grades'];
      if (operation.removedDecisionGrantIds && operation.removedDecisionGrantIds.length > 0) {
        channels.push('decisionGrants');
      }
      if (operation.activityLog) channels.push('activityLogs');
      return channels;
    }
    case 'student_upsert':
    case 'students_batch':
    case 'student_import_batch':
      return operation.activityLog ? ['students', 'activityLogs'] : ['students'];
    case 'student_transfer': {
      const channels: StateChangeChannel[] = ['students'];
      if ((operation.updatedGrades && operation.updatedGrades.length > 0) || (operation.deletedGradeIds && operation.deletedGradeIds.length > 0)) {
        channels.push('grades');
      }
      if (operation.activityLog) channels.push('activityLogs');
      return channels;
    }
    case 'student_delete_cascade':
    case 'student_delete_batch':
      return operation.activityLog ? ['students', 'grades', 'decisionGrants', 'activityLogs'] : ['students', 'grades', 'decisionGrants'];
    case 'class_upsert':
    case 'class_delete':
      return operation.activityLog ? ['classes', 'activityLogs'] : ['classes'];
    case 'class_with_sections':
      return operation.activityLogs && operation.activityLogs.length > 0 ? ['classes', 'sections', 'activityLogs'] : ['classes', 'sections'];
    case 'class_delete_cascade':
      return operation.activityLog ? ['classes', 'sections', 'subjects', 'students', 'grades', 'decisionGrants', 'activityLogs'] : ['classes', 'sections', 'subjects', 'students', 'grades', 'decisionGrants'];
    case 'section_upsert':
    case 'section_delete':
      return operation.activityLog ? ['sections', 'activityLogs'] : ['sections'];
    case 'subject_upsert':
    case 'subjects_batch':
    case 'subject_delete':
      return operation.activityLog ? ['subjects', 'activityLogs'] : ['subjects'];
    case 'academic_year_upsert':
    case 'academic_year_delete':
      return operation.activityLog ? ['academicYears', 'activityLogs'] : ['academicYears'];
    case 'user_upsert':
    case 'user_delete':
      return operation.activityLog ? ['users', 'activityLogs'] : ['users'];
    case 'settings': {
      const channels: StateChangeChannel[] = ['settings'];
      if (operation.keys.includes('system_notifications')) channels.push('notifications');
      if (operation.keys.includes('ministerial_assistance_grants')) channels.push('decisionGrants');
      if (operation.activityLog) channels.push('activityLogs');
      return channels;
    }
    case 'exemption_settings':
    case 'decision_settings':
    case 'certificate_template':
      return operation.activityLog ? ['settings', 'activityLogs'] : ['settings'];
    case 'decision_grant_upsert':
    case 'decision_grants_delete':
      return operation.activityLog ? ['decisionGrants', 'activityLogs'] : ['decisionGrants'];
    case 'structure_copy':
      return operation.activityLog ? ['classes', 'sections', 'subjects', 'activityLogs'] : ['classes', 'sections', 'subjects'];
    case 'student_promotion_batch':
      return operation.activityLog ? ['students', 'settings', 'activityLogs'] : ['students', 'settings'];
    case 'activity_log_only':
      return ['activityLogs'];
    default:
      return ['full'];
  }
}

export class LocalStorageEngine {
  private state: DatabaseState;
  private listeners: Set<() => void> = new Set();
  private channelListeners: Map<() => void, Set<StateChangeChannel>> = new Map();
  private dirtyChannels: Set<StateChangeChannel> = new Set();
  private channelRevisions: Record<Exclude<StateChangeChannel, 'full'>, number> = {
    grades: 0,
    students: 0,
    classes: 0,
    sections: 0,
    subjects: 0,
    academicYears: 0,
    settings: 0,
    users: 0,
    decisionGrants: 0,
    activityLogs: 0,
    notifications: 0,
  };
  private gradesRevision = 0;
  private cachedGradesSourceRef: Record<string, GradeRecord> | null = null;
  private cachedGradesSnapshot: Record<string, GradeRecord> | null = null;
  private cachedGradesSnapshotRev = -1;
  private cachedDecisionGrantsSourceRef: Record<string, DecisionGrantRecord> | null = null;
  private cachedDecisionGrantsSnapshot: Record<string, DecisionGrantRecord> | null = null;
  private cachedDecisionGrantsRev = -1;
  private cachedNotificationsSourceRef: SystemNotification[] | null = null;
  private cachedNotificationsSnapshot: SystemNotification[] | null = null;
  private cachedActivityLogsSourceRef: SystemActivityLog[] | null = null;
  private cachedActivityLogsSnapshot: SystemActivityLog[] | null = null;
  private cachedActivityLogsRev = -1;
  private isElectron = typeof window !== 'undefined' && !!(window.electronAPI && window.electronAPI.isElectron);
  private isReady = false;
  private isPromotionExecuting = false;
  private isStudentImportExecuting = false;
  private syncedActivityLogIds = new Set<string>();
  private activityLogsRevision = 0;
  private initPromise: Promise<void>;
  private dbError: string | null = null;
  private persistQueue: Promise<void> = Promise.resolve();
  private persistPendingCount = 0;
  private lastPersistenceError: string | null = null;
  private notificationFrameScheduled = false;
  // Serialize grade writes per student so a failed earlier save cannot roll back a newer edit.
  private gradeSaveQueues = new Map<string, Promise<unknown>>();
  // Phase 4: deduplicate concurrent reloads, skip redundant startup reloads, and track lazy certificate image hydration.
  private reloadInFlightPromise: Promise<void> | null = null;
  private loadedForSessionKey: string | null = null;
  private lastKnownSessionRole: string | null = null;
  private certificateImageLoaded = false;
  private certificateImageHasData = false;
  private certificateImageFetchPromise: Promise<CertificateTemplateConfig> | null = null;
  private cachedStudentsScopeRev = -1;
  private cachedStudentsByScope = new Map<string, Student[]>();
  private cachedGradesScopeRev = -1;
  private cachedGradesByScope = new Map<string, GradeRecord[]>();

  constructor() {
    this.state = this.getInitialEmptyState();
    this.initPromise = this.init();
  }

  private getInitialEmptyState(): DatabaseState {
    return {
      academicYears: [],
      classes: [],
      sections: [],
      subjects: [],
      students: [],
      grades: {},
      settings: INITIAL_SETTINGS,
      exemptionSettings: {},
      decisionSettings: {},
      ministerialEligibilitySettings: {},
      ministerialAssistanceGrants: {},
      decisionGrants: {},
      users: [],
      activityLogs: [],
      systemNotifications: [],
      version: '1.0.0',
      lastBackupDate: new Date().toISOString(),
    };
  }

  private async init(): Promise<void> {
    if (this.isElectron) {
      try {
        const initRes = await window.electronAPI!.db.init();
        if (initRes.success) {
          const loadedRole = await this.loadFromSqlite();
          if (loadedRole === 'admin') {
            await this.syncBackupInfo(loadedRole);
          }
        } else {
          this.dbError = initRes.error || 'فشل الاتصال بقاعدة البيانات SQLite.';
          console.error('SQLite init failed:', this.dbError);
          return; // Stop further execution
        }
      } catch (e: any) { 
        this.dbError = e.message || 'خطأ غير متوقع في محرك قاعدة البيانات.';
        console.error('SQLite init error', e); 
        return; // Stop further execution
      }
    } else {
      const rawMarker = this.readLocalStorageMarker();
      if (rawMarker === 'idb_redirect') {
        try {
          const idbState = await loadStateFromIndexedDb();
          if (idbState && idbState.academicYears && idbState.grades) {
            this.state = this.normalizeLoadedBrowserState(idbState);
          } else {
            this.dbError = 'تعذر استرجاع قاعدة البيانات من مخزن المتصفح الممتد (IndexedDB).';
            this.state = this.getInitialEmptyState();
          }
        } catch (err: any) {
          this.dbError = err?.message || 'فشل قراءة البيانات من مخزن المتصفح الممتد (IndexedDB).';
          console.error('IndexedDB load error', err);
          this.state = this.getInitialEmptyState();
        }
      } else {
        this.state = this.loadFromStorage();
      }
      // Browser demo seeding if genuinely empty (never overwrite when IndexedDB load failed)
      if (!this.dbError && (!this.state.users || this.state.users.length === 0)) {
        completeDemoSeedData(this.state);
      }
      try {
        const img = await loadTemplateImageFromDB();
        if (img && this.state.certificateTemplate) {
          this.state.certificateTemplate.templateImage = img;
          this.notifyListenersOnly();
        }
      } catch (e) {
        console.warn('Template image load error', e);
      }
    }
    this.isReady = true;
    await this.migrateClassesToAcademicYears();
    setActiveNumeralStyle(this.state.settings.numeralStyle);
    // General data-change notifications are disabled; the header bell is reserved for app updates.
    this.notifyListenersOnly();
  }

  public clearAdminDataForTeacher(): void {
    this.state = this.getInitialEmptyState();
    this.loadedForSessionKey = null;
    this.lastKnownSessionRole = 'teacher';
    this.certificateImageLoaded = false;
    this.certificateImageHasData = false;
    this.cachedStudentsScopeRev = -1;
    this.cachedStudentsByScope.clear();
    this.cachedGradesScopeRev = -1;
    this.cachedGradesByScope.clear();
    this.notifyListenersOnly();
  }

  public async ensureLoadedForSession(userId: string, role: string): Promise<void> {
    if (!this.isElectron) return;
    if (role === 'teacher') {
      this.clearAdminDataForTeacher();
      return;
    }
    const sessionKey = `${userId}:${role}`;
    if (this.loadedForSessionKey === sessionKey && this.isReady) {
      return;
    }
    await this.reloadDataFromSqlite();
  }

  public async reloadDataFromSqlite(): Promise<void> {
    if (!this.isElectron) return;
    if (this.reloadInFlightPromise) {
      return this.reloadInFlightPromise;
    }
    const run = async () => {
      const loadedRole = await this.loadFromSqlite();
      setActiveNumeralStyle(this.state.settings.numeralStyle);
      if (loadedRole === 'admin') {
        await this.syncBackupInfo(loadedRole);
      }
      this.notifyListenersOnly();
    };
    this.reloadInFlightPromise = run().finally(() => {
      this.reloadInFlightPromise = null;
    });
    return this.reloadInFlightPromise;
  }

  public async reloadUsersFromSqlite(): Promise<void> {
    const dbApi = typeof window !== 'undefined' ? window.electronAPI?.db : undefined;
    if (!this.isElectron) {
      if (dbApi) await this.reloadDataFromSqlite();
      return;
    }
    if (!dbApi || typeof dbApi.getUsers !== 'function') {
      await this.reloadDataFromSqlite();
      return;
    }
    const users = await dbApi.getUsers();
    this.state.users = Array.isArray(users)
      ? users.map((u: any) => ({
          ...u,
          isActive: !!u.isActive,
          mustChangePassword: !!u.mustChangePassword,
        }))
      : [];
    this.notifyListenersOnly(['users']);
  }

  public async applyRemoteGradeUpdate(change?: {
    assignmentId?: string;
    studentId?: string;
    field?: string;
    gradeId?: string;
    grade?: any;
  }): Promise<void> {
    if (!this.isElectron) return;
    const rawGrade = change?.grade;
    if (rawGrade && typeof rawGrade.id === 'string' && rawGrade.id.trim()) {
      const normalized = this.normalizeSqliteGradeRow(rawGrade);
      this.state.grades[normalized.id] = normalized;
      this.gradesRevision++;
      this.notifyListenersOnly(['grades']);
      return;
    }
    const dbApi = window.electronAPI?.db;
    if (change?.gradeId && dbApi && typeof dbApi.getGradeById === 'function') {
      const fetched = await dbApi.getGradeById(change.gradeId);
      if (fetched && typeof fetched.id === 'string') {
        const normalized = this.normalizeSqliteGradeRow(fetched);
        this.state.grades[normalized.id] = normalized;
        this.gradesRevision++;
        this.notifyListenersOnly(['grades']);
        return;
      }
    }
    // Safe fallback if neither record payload nor scoped reader is available
    await this.reloadDataFromSqlite();
  }

  public async ensureCertificateTemplateImage(): Promise<CertificateTemplateConfig> {
    const template = this.getCertificateTemplate();
    if (!this.isElectron) return template;
    if (this.certificateImageLoaded || template.templateImage || !this.certificateImageHasData) {
      return template;
    }
    const dbApi = window.electronAPI?.db;
    if (!dbApi || typeof dbApi.getCertificateTemplateImage !== 'function') {
      return template;
    }
    if (this.certificateImageFetchPromise) {
      return this.certificateImageFetchPromise;
    }
    this.certificateImageFetchPromise = dbApi
      .getCertificateTemplateImage()
      .then((res) => {
        if (this.state.certificateTemplate) {
          if (res?.imageData) {
            this.state.certificateTemplate = {
              ...this.state.certificateTemplate,
              templateImage: res.imageData,
            };
          }
        }
        this.certificateImageLoaded = true;
        this.certificateImageHasData = Boolean(res?.hasImage);
        return this.getCertificateTemplate();
      })
      .finally(() => {
        this.certificateImageFetchPromise = null;
      });
    return this.certificateImageFetchPromise;
  }

  public getStudentsForScope(academicYearId?: string, classId?: string, sectionId?: string): Student[] {
    if (this.cachedStudentsScopeRev !== this.channelRevisions.students) {
      this.cachedStudentsByScope.clear();
      this.cachedStudentsScopeRev = this.channelRevisions.students;
    }
    const key = `${academicYearId || '*'}|${classId || '*'}|${sectionId || '*'}`;
    const existing = this.cachedStudentsByScope.get(key);
    if (existing) return existing;
    const filtered = this.state.students.filter((s) => {
      if (academicYearId && s.academicYearId !== academicYearId) return false;
      if (classId && s.classId !== classId) return false;
      if (sectionId && s.sectionId !== sectionId) return false;
      return true;
    });
    this.cachedStudentsByScope.set(key, filtered);
    return filtered;
  }

  public getGradesForScope(academicYearId?: string, classId?: string, sectionId?: string, subjectId?: string): GradeRecord[] {
    if (this.cachedGradesScopeRev !== this.channelRevisions.grades) {
      this.cachedGradesByScope.clear();
      this.cachedGradesScopeRev = this.channelRevisions.grades;
    }
    const key = `${academicYearId || '*'}|${classId || '*'}|${sectionId || '*'}|${subjectId || '*'}`;
    const existing = this.cachedGradesByScope.get(key);
    if (existing) return existing;
    const out: GradeRecord[] = [];
    for (const g of Object.values(this.state.grades)) {
      if (academicYearId && g.academicYearId !== academicYearId) continue;
      if (classId && g.classId !== classId) continue;
      if (sectionId && g.sectionId !== sectionId) continue;
      if (subjectId && g.subjectId !== subjectId) continue;
      out.push(g);
    }
    this.cachedGradesByScope.set(key, out);
    return out;
  }

  private normalizeSqliteGradeRow(g: any): GradeRecord {
    let auditHistory: any[] = [];
    if (Array.isArray(g.auditHistory)) {
      auditHistory = g.auditHistory;
    } else if (typeof g.auditHistory === 'string' && g.auditHistory.length > 0 && g.auditHistory !== '[]') {
      auditHistory = JSON.parse(g.auditHistory);
    }
    return {
      ...g,
      auditHistory,
      isIndividualExempt: !!g.isIndividualExempt,
    };
  }

  private unpackCompactRows(payload: any): any[] {
    if (Array.isArray(payload)) return payload;
    if (payload && Array.isArray(payload.columns) && Array.isArray(payload.rows)) {
      const cols: string[] = payload.columns;
      const rows: any[][] = payload.rows;
      const out = new Array(rows.length);
      for (let i = 0; i < rows.length; i++) {
        const tuple = rows[i];
        const obj: Record<string, any> = {};
        for (let c = 0; c < cols.length; c++) {
          obj[cols[c]] = tuple[c];
        }
        out[i] = obj;
      }
      return out;
    }
    return [];
  }

  private async migrateClassesToAcademicYears() {
    const unmappedClasses = this.state.classes.filter(c => !c.academicYearId);
    if (unmappedClasses.length === 0) return;

    const currentYear = this.state.academicYears.find(y => y.isCurrent) || this.state.academicYears[0];
    const defaultYearId = currentYear?.id || '';

    let needsFullNotify = false;

    for (const oldClass of unmappedClasses) {
      const studentYears = Array.from(new Set(
        this.state.students.filter(s => s.classId === oldClass.id).map(s => s.academicYearId).filter(Boolean)
      ));
      const gradeYears = Array.from(new Set(
        Object.values(this.state.grades).filter(g => g.classId === oldClass.id).map(g => g.academicYearId).filter(Boolean)
      ));

      const usedYears = Array.from(new Set([...studentYears, ...gradeYears]));

      if (usedYears.length === 0) {
        oldClass.academicYearId = defaultYearId;
        needsFullNotify = true;
      } else if (usedYears.length === 1) {
        oldClass.academicYearId = usedYears[0];
        needsFullNotify = true;
      } else {
        const primaryYearId = usedYears[0];
        oldClass.academicYearId = primaryYearId;
        needsFullNotify = true;

        for (let i = 1; i < usedYears.length; i++) {
          const yearId = usedYears[i];
          const newClassId = `cls-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
          const newClass: SchoolClass = {
            ...oldClass,
            id: newClassId,
            academicYearId: yearId,
          };
          this.state.classes.push(newClass);

          // Sections
          const oldSections = this.state.sections.filter(sec => sec.classId === oldClass.id);
          const sectionIdMap: Record<string, string> = {};
          for (const oldSec of oldSections) {
            const newSecId = `sec-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
            sectionIdMap[oldSec.id] = newSecId;
            this.state.sections.push({
              ...oldSec,
              id: newSecId,
              classId: newClassId,
            });
          }

          // Subjects
          const oldSubjects = this.state.subjects.filter(sub => sub.classId === oldClass.id);
          const subjectIdMap: Record<string, string> = {};
          for (const oldSub of oldSubjects) {
            const newSubId = `sub-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
            subjectIdMap[oldSub.id] = newSubId;
            this.state.subjects.push({
              ...oldSub,
              id: newSubId,
              classId: newClassId,
            });
          }

          // Remap students of yearId
          this.state.students.forEach(s => {
            if (s.classId === oldClass.id && s.academicYearId === yearId) {
              s.classId = newClassId;
              if (s.sectionId && sectionIdMap[s.sectionId]) {
                s.sectionId = sectionIdMap[s.sectionId];
              }
            }
          });

          // Remap grades of yearId
          const updatedGradesMap: Record<string, GradeRecord> = {};
          Object.entries(this.state.grades).forEach(([k, g]) => {
            if (g.classId === oldClass.id && g.academicYearId === yearId) {
              const updatedSecId = (g.sectionId && sectionIdMap[g.sectionId]) ? sectionIdMap[g.sectionId] : g.sectionId;
              const updatedSubId = (g.subjectId && subjectIdMap[g.subjectId]) ? subjectIdMap[g.subjectId] : g.subjectId;
              const newKey = buildGradeKey(g.academicYearId, newClassId, updatedSecId, updatedSubId, g.studentId);

              updatedGradesMap[newKey] = {
                ...g,
                id: newKey,
                classId: newClassId,
                sectionId: updatedSecId,
                subjectId: updatedSubId,
              };
            } else {
              updatedGradesMap[k] = g;
            }
          });
          this.state.grades = updatedGradesMap;

          // Remap decision grants of yearId
          if (this.state.decisionGrants) {
            const updatedGrantsMap: Record<string, DecisionGrantRecord> = {};
            Object.entries(this.state.decisionGrants).forEach(([k, g]) => {
              if (g.classId === oldClass.id && g.academicYearId === yearId) {
                const updatedSecId = (g.sectionId && sectionIdMap[g.sectionId]) ? sectionIdMap[g.sectionId] : g.sectionId;
                const updatedSubId = (g.subjectId && subjectIdMap[g.subjectId]) ? subjectIdMap[g.subjectId] : g.subjectId;
                const newKey = buildDecisionKey(g.academicYearId, newClassId, updatedSecId, g.studentId, updatedSubId, g.round);

                updatedGrantsMap[newKey] = {
                  ...g,
                  id: newKey,
                  classId: newClassId,
                  sectionId: updatedSecId,
                  subjectId: updatedSubId,
                };
              } else {
                updatedGrantsMap[k] = g;
              }
            });
            this.state.decisionGrants = updatedGrantsMap;
          }
        }
      }
    }

    if (needsFullNotify) {
      await this.notify({ type: 'full_sync' });
    }
  }

  private async syncBackupInfo(knownRole?: string | null) {
    if (!this.isElectron) return;
    try {
      const role = knownRole !== undefined ? knownRole : (await window.electronAPI!.auth.getCurrentUser())?.role;
      if (role !== 'admin') return;
      const info = await window.electronAPI!.db.getBackupsInfo();
      this.state.lastAutoBackupDate = info.lastBackup || undefined;
      this.state.backupsCount = info.backupsCount;
    } catch (e) { console.error('Backup info sync error', e); }
  }

  private async loadFromSqlite(): Promise<string | null> {
    const db = window.electronAPI!.db;
    try {
      const currentUser = await window.electronAPI!.auth.getCurrentUser();
      this.lastKnownSessionRole = currentUser?.role || null;
      if (!currentUser || currentUser.role === 'teacher') {
        // No authenticated user or a teacher session: keep all administrator records out of renderer memory.
        this.state = this.getInitialEmptyState();
        this.loadedForSessionKey = null;
        this.certificateImageLoaded = false;
        this.certificateImageHasData = false;
        return this.lastKnownSessionRole;
      }
      const data = await db.loadAll({ slimEmptyJson: true, compact: true, excludeCertificateImage: true });
      this.loadedForSessionKey = `${currentUser.id}:${currentUser.role}`;
      if (data.users?.length) {
        this.state.users = data.users.map((u: any) => ({ ...u, isActive: !!u.isActive, mustChangePassword: !!u.mustChangePassword }));
      } else {
        this.state.users = [];
      }
      this.state.academicYears = (data.academicYears || []).map((y: any) => ({ ...y, isCurrent: !!y.isCurrent }));
      this.state.classes = (data.classes || []).map((c: any) => ({
        ...c,
        isArchived: !!c.isArchived,
        classType: c.classType === 'final' || c.classType === 'non_final' ? (c.classType as SchoolClassType) : undefined,
      }));
      this.state.sections = data.sections || [];
      this.state.subjects = data.subjects || [];
      const rawStudents = this.unpackCompactRows(data.students);
      this.state.students = rawStudents.map((s: any) => ({
        ...s,
        status: (s.status === 'affiliated' ? 'affiliated' : 'regular') as StudentStatus,
        notes: s.notes || undefined,
        registrationNumber: (s.registrationNumber !== null && s.registrationNumber !== undefined) ? s.registrationNumber : undefined,
        isGeneralExempt: !!s.isGeneralExempt,
        individualExemptions:
          s.individualExemptions && s.individualExemptions !== '[]'
            ? (Array.isArray(s.individualExemptions) ? s.individualExemptions : JSON.parse(s.individualExemptions))
            : []
      }));
      const rawGrades = this.unpackCompactRows(data.grades);
      const gradeMap: Record<string, GradeRecord> = {};
      for (let i = 0; i < rawGrades.length; i++) {
        const g = this.normalizeSqliteGradeRow(rawGrades[i]);
        gradeMap[g.id] = g;
      }
      this.state.grades = gradeMap;
      this.gradesRevision++;
      this.cachedStudentsScopeRev = -1;
      this.cachedStudentsByScope.clear();
      this.cachedGradesScopeRev = -1;
      this.cachedGradesByScope.clear();
      (data.settings || []).forEach((row: any) => {
        if (row.key === 'app_settings') {
          try {
            const parsed = JSON.parse(row.value);
            this.state.settings = {
              ...this.state.settings,
              ...parsed,
              numeralStyle: normalizeNumeralStyle(parsed?.numeralStyle),
            };
          } catch (e) {
            console.warn('Failed parsing app_settings from SQLite', e);
          }
        } else if (row.key === 'database_version') {
          this.state.version = row.value;
        } else if (row.key === 'security_access_code') {
          try {
            const sec = JSON.parse(row.value);
            if (sec && sec.isConfigured) {
              this.state.settings.isAccessCodeConfigured = true;
              this.state.settings.accessCodeHash = sec.hash;
              this.state.settings.accessCodeSalt = sec.salt;
              this.state.settings.accessCodeCreatedAt = sec.createdAt;
            }
          } catch (e) {
            console.warn('Failed parsing security_access_code', e);
          }
        } else if (row.key === 'student_card_template') {
          try {
            const parsed = JSON.parse(row.value);
            if (parsed && Array.isArray(parsed.elements)) {
              this.state.studentCardTemplate = parsed;
            }
          } catch (e) {
            console.warn('Failed parsing student_card_template from SQLite', e);
          }
        } else if (row.key === 'admin_card_template') {
          try {
            const parsed = JSON.parse(row.value);
            if (parsed && Array.isArray(parsed.elements)) {
              this.state.adminCardTemplate = parsed;
            }
          } catch (e) {
            console.warn('Failed parsing admin_card_template from SQLite', e);
          }
        } else if (row.key === 'teacher_grade_record_template') {
          try {
            const parsed = JSON.parse(row.value);
            if (parsed && typeof parsed === 'object') {
              this.state.teacherGradeRecordTemplate = normalizeTeacherGradeRecordTemplate(parsed);
            }
          } catch (e) {
            console.warn('Failed parsing teacher_grade_record_template from SQLite', e);
          }
        } else if (row.key === 'admin_card_sequence_order') {
          try {
            const parsed = JSON.parse(row.value);
            if (parsed && typeof parsed === 'object') {
              this.state.adminCardSequenceOrder = parsed;
            }
          } catch (e) {
            console.warn('Failed parsing admin_card_sequence_order from SQLite', e);
          }
        } else if (row.key === 'ministerial_eligibility_settings') {
          try {
            const parsed = JSON.parse(row.value);
            if (parsed && typeof parsed === 'object') {
              this.state.ministerialEligibilitySettings = parsed;
            }
          } catch (e) {
            console.warn('Failed parsing ministerial_eligibility_settings from SQLite', e);
          }
        } else if (row.key === 'ministerial_assistance_grants') {
          try {
            const parsed = JSON.parse(row.value);
            if (parsed && typeof parsed === 'object') {
              this.state.ministerialAssistanceGrants = parsed;
            }
          } catch (e) {
            console.warn('Failed parsing ministerial_assistance_grants from SQLite', e);
          }
        } else if (row.key === 'system_notifications') {
          try {
            const parsed = JSON.parse(row.value);
            if (Array.isArray(parsed)) {
              this.state.systemNotifications = parsed;
            }
          } catch (e) {
            console.warn('Failed parsing system_notifications from SQLite', e);
          }
        }
      });

      // Secondary check from localStorage if present
      if (!this.state.settings.isAccessCodeConfigured) {
        try {
          if (localStorage.getItem('school_app_access_code_configured') === 'true') {
            this.state.settings.isAccessCodeConfigured = true;
          }
        } catch {
          // ignore
        }
      }

      const exMap: Record<string, ExemptionSettings> = {};
      (data.exemptionSettings || []).forEach((s: any) => {
        exMap[s.academicYearId] = { 
          academicYearId: s.academicYearId,
          generalMinAverage: Number(s.generalMinAverage) || 85,
          generalMinSubjectScore: Number(s.generalMinSubjectScore) || 75,
          enableGeneralJabr: !!s.enableGeneralJabr, 
          isGeneralExemptionEnabled: s.isGeneralExemptionEnabled !== false && s.isGeneralExemptionEnabled !== 0,
          individualMinScore: Number(s.individualMinScore) || 90,
          isIndividualExemptionEnabled: s.isIndividualExemptionEnabled !== false && s.isIndividualExemptionEnabled !== 0,
          isConfigured: !!s.isConfigured,
          updatedAt: s.updatedAt,
        };
      });
      this.state.exemptionSettings = exMap;
      const decSettingsMap: Record<string, AcademicYearDecisionSettings> = {};
      (data.decisionSettings || []).forEach((s: any) => { decSettingsMap[s.academicYearId] = s; });
      this.state.decisionSettings = decSettingsMap;
      const grantsMap: Record<string, DecisionGrantRecord> = {};
      (data.decisionGrants || []).forEach((g: any) => { grantsMap[g.id] = g; });
      this.state.decisionGrants = grantsMap;
      const templateRow = (data.certificateTemplates || []).find((r: any) => r.id === 'default');
      if (templateRow) {
        this.state.certificateTemplate = JSON.parse(templateRow.config);
        if (templateRow.imageData && this.state.certificateTemplate) {
          this.state.certificateTemplate.templateImage = templateRow.imageData;
          this.certificateImageLoaded = true;
          this.certificateImageHasData = true;
        } else if (templateRow.hasImageData) {
          this.certificateImageLoaded = false;
          this.certificateImageHasData = true;
        } else {
          this.certificateImageLoaded = true;
          this.certificateImageHasData = false;
        }
      } else {
        this.certificateImageLoaded = true;
        this.certificateImageHasData = false;
      }
      this.state.promotionLogs = data.promotionLogs || [];
      const loadedLogs: SystemActivityLog[] = (data.activityLogs || []).map((row: any) => {
        let parsedChanges: ActivityChangeField[] | undefined;
        let parsedMetadata: SystemActivityLog['metadata'] | undefined;
        try {
          if (row.changes) {
            parsedChanges = typeof row.changes === 'string' ? JSON.parse(row.changes) : row.changes;
          }
        } catch {
          parsedChanges = undefined;
        }
        try {
          if (row.metadata) {
            parsedMetadata = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata;
          }
        } catch {
          parsedMetadata = undefined;
        }
        return {
          id: row.id,
          actorId: row.actorId || undefined,
          actorUsername: row.actorUsername || 'النظام',
          actorRole: row.actorRole || 'system',
          actionType: row.actionType,
          sectionKey: row.sectionKey,
          sectionLabel: row.sectionLabel,
          entityType: row.entityType,
          entityId: row.entityId || undefined,
          entityName: row.entityName,
          description: row.description,
          timestamp: row.timestamp,
          changes: parsedChanges,
          metadata: parsedMetadata,
        } as SystemActivityLog;
      });
      this.state.activityLogs = loadedLogs;
      this.syncedActivityLogIds = new Set(loadedLogs.map((l) => l.id));
      setActiveNumeralStyle(this.state.settings.numeralStyle);
      return this.lastKnownSessionRole;
    } catch (e) {
      console.error('Load from SQLite error', e);
      return null;
    }
  }

  private async insertActivityLogIfNeeded(actLog?: SystemActivityLog | null): Promise<void> {
    if (!actLog || !this.isElectron || !this.isReady) return;
    const dbApi = window.electronAPI!.db;
    if (dbApi.insertActivityLog && !this.syncedActivityLogIds.has(actLog.id)) {
      await dbApi.insertActivityLog(actLog);
      this.syncedActivityLogIds.add(actLog.id);
      if (this.state.activityLogs && this.state.activityLogs.length > 10) {
        this.state.activityLogs = this.state.activityLogs.slice(0, 10);
      }
    }
  }

  private async persistSettingsKeysToSqlite(state: DatabaseState, keys: DeltaSettingsKey[]): Promise<void> {
    const dbApi = window.electronAPI!.db;
    for (const key of keys) {
      switch (key) {
        case 'app_settings':
          await dbApi.saveSettings('app_settings', state.settings);
          break;
        case 'database_version':
          await dbApi.saveSettings('database_version', state.version);
          break;
        case 'security_access_code':
          if (state.settings.isAccessCodeConfigured) {
            await dbApi.saveSettings('security_access_code', {
              isConfigured: true,
              hash: state.settings.accessCodeHash,
              salt: state.settings.accessCodeSalt,
              createdAt: state.settings.accessCodeCreatedAt,
            });
          }
          break;
        case 'student_card_template':
          if (state.studentCardTemplate) {
            await dbApi.saveSettings('student_card_template', state.studentCardTemplate);
          }
          break;
        case 'admin_card_template':
          if (state.adminCardTemplate) {
            await dbApi.saveSettings('admin_card_template', state.adminCardTemplate);
          }
          break;
        case 'teacher_grade_record_template':
          if (state.teacherGradeRecordTemplate) {
            await dbApi.saveSettings('teacher_grade_record_template', state.teacherGradeRecordTemplate);
          }
          break;
        case 'admin_card_sequence_order':
          await dbApi.saveSettings('admin_card_sequence_order', state.adminCardSequenceOrder || {});
          break;
        case 'ministerial_eligibility_settings':
          if (state.ministerialEligibilitySettings) {
            await dbApi.saveSettings('ministerial_eligibility_settings', state.ministerialEligibilitySettings);
          }
          break;
        case 'ministerial_assistance_grants':
          if (state.ministerialAssistanceGrants) {
            await dbApi.saveSettings('ministerial_assistance_grants', state.ministerialAssistanceGrants);
          }
          break;
        case 'system_notifications':
          await dbApi.saveSettings('system_notifications', state.systemNotifications || []);
          break;
      }
    }
  }

  private async persistFullDatabaseToSqlite(state: DatabaseState): Promise<void> {
    const dbApi = window.electronAPI!.db;
    await dbApi.saveSettings('app_settings', state.settings);
    await dbApi.saveSettings('database_version', state.version);
    if (state.settings.isAccessCodeConfigured) {
      await dbApi.saveSettings('security_access_code', {
        isConfigured: true,
        hash: state.settings.accessCodeHash,
        salt: state.settings.accessCodeSalt,
        createdAt: state.settings.accessCodeCreatedAt,
      });
    }
    for (const u of state.users || []) await dbApi.upsertUser(u);
    for (const y of state.academicYears) await dbApi.upsertYear(y);
    for (const c of state.classes) await dbApi.upsertClass(c);
    for (const s of state.sections) await dbApi.upsertSection(s);
    for (const sub of state.subjects) await dbApi.upsertSubject(sub);
    for (const stu of state.students) await dbApi.upsertStudent(stu);
    for (const g of Object.values(state.grades)) await dbApi.upsertGrade(g);
    for (const s of Object.values(state.exemptionSettings || {})) await dbApi.saveExemptionSettings(s);
    for (const s of Object.values(state.decisionSettings || {})) await dbApi.saveDecisionSettings(s);
    for (const g of Object.values(state.decisionGrants || {})) await dbApi.upsertDecisionGrant(g);
    if (state.certificateTemplate) {
      const { templateImage, ...configOnly } = state.certificateTemplate;
      await dbApi.saveCertificateTemplate(configOnly, templateImage);
    }
    if (state.studentCardTemplate) {
      await dbApi.saveSettings('student_card_template', state.studentCardTemplate);
    }
    if (state.adminCardTemplate) {
      await dbApi.saveSettings('admin_card_template', state.adminCardTemplate);
    }
    if (state.teacherGradeRecordTemplate) {
      await dbApi.saveSettings('teacher_grade_record_template', state.teacherGradeRecordTemplate);
    }
    if (state.adminCardSequenceOrder) {
      await dbApi.saveSettings('admin_card_sequence_order', state.adminCardSequenceOrder);
    }
    if (state.ministerialEligibilitySettings) {
      await dbApi.saveSettings('ministerial_eligibility_settings', state.ministerialEligibilitySettings);
    }
    if (state.ministerialAssistanceGrants) {
      await dbApi.saveSettings('ministerial_assistance_grants', state.ministerialAssistanceGrants);
    }
    if (state.systemNotifications) {
      await dbApi.saveSettings('system_notifications', state.systemNotifications);
    }
    for (const l of state.promotionLogs || []) await dbApi.upsertPromotionLog(l);
    if (typeof dbApi.insertActivityLog === 'function') {
      for (const actLog of state.activityLogs || []) {
        await this.insertActivityLogIfNeeded(actLog);
      }
    }
  }

  private async persistToSqlite(
    state: DatabaseState,
    operation: DeltaPersistenceOperation
  ): Promise<void> {
    if (!this.isElectron || !this.isReady) return;
    if (!operation || typeof operation !== 'object' || typeof (operation as any).type !== 'string') {
      throw new Error('عملية حفظ غير صالحة: يجب تحديد نوع العملية التفاضلية صراحةً.');
    }

    const dbApi = window.electronAPI!.db;
    console.log('PERSIST OPERATION:', operation.type);
    try {
      switch (operation.type) {
        case 'none':
          return;

        case 'full_sync':
          await this.persistFullDatabaseToSqlite(state);
          if (operation.activityLogs) {
            for (const actLog of operation.activityLogs) {
              await this.insertActivityLogIfNeeded(actLog);
            }
          }
          return;

        case 'grade': {
          if (typeof dbApi.executeGradeSaveBatch !== 'function') {
            throw new Error('واجهة حفظ الدرجة وسجلات القرار داخل معاملة واحدة غير متاحة؛ أُوقف الحفظ لمنع عدم الاتساق.');
          }
          const result = await dbApi.executeGradeSaveBatch(operation.data, operation.removedDecisionGrantIds || [], operation.activityLog);
          if (!result || result.success !== true) throw new Error(result?.error || 'فشل حفظ الدرجة وسجلات القرار داخل معاملة SQLite.');
          return;
        }

        case 'grades_batch': {
          if (typeof dbApi.executeGradesBatch !== 'function') {
            throw new Error('واجهة الحفظ الجماعي للدرجات داخل معاملة واحدة غير متاحة؛ أُوقف الحفظ لمنع عدم الاتساق.');
          }
          const result = await dbApi.executeGradesBatch(operation.data, operation.removedDecisionGrantIds || [], operation.activityLog);
          if (!result || result.success !== true) throw new Error(result?.error || 'فشل حفظ مجموعة الدرجات داخل معاملة SQLite.');
          return;
        }

        case 'student_upsert':
          await dbApi.upsertStudent(operation.data);
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        case 'students_batch': {
          if (typeof dbApi.executeStudentsBatch !== 'function') {
            throw new Error('واجهة الحفظ الجماعي للطلاب غير متاحة؛ أُوقف الحفظ لمنع الكتابة خارج المعاملة.');
          }
          const result = await dbApi.executeStudentsBatch(operation.data, operation.activityLog);
          if (!result || result.success !== true) throw new Error(result?.error || 'فشل حفظ مجموعة الطلاب داخل معاملة SQLite.');
          return;
        }

        case 'student_import_batch': {
          if (typeof dbApi.executeStudentImportBatch !== 'function') {
            throw new Error('واجهة استيراد وتحديث الطلبة داخل معاملة واحدة غير متاحة؛ أُوقف الحفظ لمنع عدم الاتساق.');
          }
          const result = await dbApi.executeStudentImportBatch(
            operation.newStudents,
            operation.updatedStudents,
            operation.activityLog
          );
          if (!result || result.success !== true) {
            throw new Error(result?.error || 'فشل تنفيذ معاملة استيراد الطلبة في SQLite.');
          }
          return;
        }

        case 'student_transfer': {
          if (typeof dbApi.executeStudentTransferBatch !== 'function') {
            throw new Error('واجهة نقل الطالب ودرجاته داخل معاملة واحدة غير متاحة؛ أُوقف النقل لمنع تحديث جزئي.');
          }
          const result = await dbApi.executeStudentTransferBatch(operation.student, operation.updatedGrades || [], operation.deletedGradeIds || [], operation.activityLog);
          if (!result || result.success !== true) throw new Error(result?.error || 'فشل نقل الطالب ودرجاته داخل معاملة SQLite.');
          return;
        }

        case 'student_delete_cascade': {
          const result = await dbApi.deleteStudentCascade(operation.studentId, operation.activityLog);
          if (!result || result.success !== true) throw new Error(result?.error || 'فشل تنفيذ حذف الطالب وسجلاته وسجل النشاط داخل معاملة SQLite');
          return;
        }

        case 'student_delete_batch': {
          if (typeof dbApi.executeStudentsDeleteBatch !== 'function') {
            throw new Error('واجهة الحذف الجماعي للطلبة داخل معاملة واحدة غير متاحة؛ أُوقف الحذف لمنع حذف جزئي.');
          }
          const result = await dbApi.executeStudentsDeleteBatch(operation.studentIds, operation.activityLog);
          if (!result || result.success !== true) {
            throw new Error(result?.error || 'فشل تنفيذ الحذف الجماعي للطلبة داخل معاملة SQLite.');
          }
          return;
        }

        case 'class_upsert':
          await dbApi.upsertClass(operation.data);
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        case 'class_with_sections': {
          if (typeof dbApi.executeClassWithSectionsBatch !== 'function') {
            throw new Error('واجهة حفظ الصف والشعب داخل معاملة واحدة غير متاحة.');
          }
          const result = await dbApi.executeClassWithSectionsBatch(operation.schoolClass, operation.sections, operation.activityLogs);
          if (!result || result.success !== true) throw new Error(result?.error || 'فشل حفظ الصف والشعب داخل معاملة SQLite.');
          return;
        }

        case 'class_delete':
          await dbApi.deleteEntity('classes', operation.classId);
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        case 'class_delete_cascade': {
          const res = await dbApi.deleteClassCascade(operation.classId, operation.activityLog);
          if (!res || res.success !== true) throw new Error(res?.error || 'فشل تنفيذ حذف الصف وسجلاته وسجل النشاط داخل معاملة SQLite');
          return;
        }

        case 'section_upsert':
          await dbApi.upsertSection(operation.data);
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        case 'section_delete':
          await dbApi.deleteEntity('sections', operation.sectionId);
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        case 'subject_upsert':
          await dbApi.upsertSubject(operation.data);
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        case 'subjects_batch': {
          if (typeof dbApi.executeSubjectsBatch !== 'function') {
            throw new Error('واجهة الحفظ الجماعي للمواد غير متاحة؛ أُوقف الحفظ لمنع الكتابة خارج المعاملة.');
          }
          const firstSub = operation.data[0];
          const result = await dbApi.executeSubjectsBatch(firstSub?.classId || '', operation.data, operation.activityLog);
          if (!result || result.success !== true) throw new Error(result?.error || 'فشل حفظ المواد داخل معاملة SQLite.');
          return;
        }

        case 'subject_delete':
          await dbApi.deleteEntity('subjects', operation.subjectId);
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        case 'academic_year_upsert':
          if (operation.data.length > 1 && typeof dbApi.executeYearsBatch === 'function') {
            const result = await dbApi.executeYearsBatch(operation.data, operation.activityLog);
            if (!result || result.success !== true) {
              throw new Error(result?.error || 'فشل حفظ السنوات الدراسية داخل معاملة SQLite.');
            }
          } else {
            for (const yr of operation.data) {
              await dbApi.upsertYear(yr);
            }
            await this.insertActivityLogIfNeeded(operation.activityLog);
          }
          return;

        case 'academic_year_delete':
          await dbApi.deleteEntity('academic_years', operation.yearId);
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        case 'user_upsert':
          await dbApi.upsertUser(operation.data);
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        case 'user_delete':
          await dbApi.deleteEntity('users', operation.userId);
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        case 'settings':
          await this.persistSettingsKeysToSqlite(state, operation.keys);
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        case 'exemption_settings':
          await dbApi.saveExemptionSettings(operation.data);
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        case 'decision_settings':
          await dbApi.saveDecisionSettings(operation.data);
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        case 'decision_grant_upsert':
          await dbApi.upsertDecisionGrant(operation.data);
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        case 'decision_grants_delete':
          if (operation.ids.length > 1 && typeof dbApi.executeDecisionGrantsDeleteBatch === 'function') {
            const result = await dbApi.executeDecisionGrantsDeleteBatch(operation.ids, operation.activityLog);
            if (!result || result.success !== true) {
              throw new Error(result?.error || 'فشل حذف قرارات المعالجة داخل معاملة SQLite.');
            }
          } else {
            for (const id of operation.ids) {
              await dbApi.deleteEntity('decision_grants', id);
            }
            await this.insertActivityLogIfNeeded(operation.activityLog);
          }
          return;

        case 'certificate_template': {
          const { templateImage, ...configOnly } = operation.data;
          let resolvedImage: string | null | undefined = templateImage;
          if (
            resolvedImage === undefined &&
            !this.certificateImageLoaded &&
            this.certificateImageHasData &&
            typeof dbApi.getCertificateTemplateImage === 'function'
          ) {
            const existing = await dbApi.getCertificateTemplateImage();
            resolvedImage = existing?.imageData ?? null;
            this.certificateImageLoaded = true;
            this.certificateImageHasData = Boolean(resolvedImage);
          }
          await dbApi.saveCertificateTemplate(configOnly, resolvedImage ?? undefined);
          if (resolvedImage !== undefined) {
            this.certificateImageLoaded = true;
            this.certificateImageHasData = Boolean(resolvedImage);
          }
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;
        }

        case 'structure_copy': {
          if (typeof dbApi.executeStructureCopyBatch !== 'function') {
            throw new Error('واجهة نسخ الهيكل داخل معاملة واحدة غير متاحة؛ أُوقف الحفظ لمنع إنشاء هيكل جزئي.');
          }
          const result = await dbApi.executeStructureCopyBatch(
            operation.classes,
            operation.sections,
            operation.subjects,
            operation.activityLog
          );
          if (!result || result.success !== true) {
            throw new Error(result?.error || 'فشل نسخ هيكل الصفوف والشعب والمواد داخل معاملة SQLite.');
          }
          return;
        }

        case 'student_promotion_batch': {
          if (typeof dbApi.executeStudentPromotionBatch !== 'function') {
            throw new Error('واجهة ترحيل الطلاب داخل معاملة واحدة غير متاحة؛ أُوقف الحفظ لمنع ترحيل جزئي.');
          }
          const dbRes = await dbApi.executeStudentPromotionBatch(
            operation.students,
            operation.promotionLog,
            operation.activityLog
          );
          if (!dbRes || dbRes.success !== true) {
            throw new Error(dbRes?.error || 'فشل حفظ دفعة الترحيل وسجل النشاط داخل معاملة SQLite.');
          }
          return;
        }

        case 'activity_log_only':
          await this.insertActivityLogIfNeeded(operation.activityLog);
          return;

        default: {
          const exhaustiveCheck: never = operation;
          throw new Error(`نوع عملية الحفظ التفاضلية غير مدعوم: ${JSON.stringify(exhaustiveCheck)}`);
        }
      }
    } catch (e) {
      console.error('SQLite persist error', e);
      throw new Error(`فشل الحفظ في قاعدة البيانات: ${e instanceof Error ? e.message : 'خطأ غير معروف'}`);
    }
  }

  private readLocalStorageMarker(): 'idb_redirect' | 'normal' | 'empty' {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return 'empty';
      const parsed = JSON.parse(raw);
      if (parsed && parsed[IDB_REDIRECT_FLAG] === true) {
        return 'idb_redirect';
      }
      return 'normal';
    } catch {
      return 'normal';
    }
  }

  private normalizeLoadedBrowserState(parsed: any): DatabaseState {
    if (!parsed.users) {
      parsed.users = [];
    }
    if (!Array.isArray(parsed.activityLogs)) {
      parsed.activityLogs = [];
    }
    if (!Array.isArray(parsed.systemNotifications)) {
      parsed.systemNotifications = [];
    }
    if (Array.isArray(parsed.students)) {
      parsed.students = parsed.students.map((s: any) => ({
        ...s,
        status: (s.status === 'affiliated' ? 'affiliated' : 'regular') as StudentStatus,
      }));
    }
    if (localStorage.getItem('school_app_access_code_configured') === 'true') {
      if (parsed.settings) parsed.settings.isAccessCodeConfigured = true;
    }
    if (parsed.settings) {
      parsed.settings.numeralStyle = normalizeNumeralStyle(parsed.settings.numeralStyle);
    }
    return parsed as DatabaseState;
  }

  private loadFromStorage(): DatabaseState {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      if (data) {
        const parsed = JSON.parse(data);
        if (parsed && parsed[IDB_REDIRECT_FLAG] !== true && parsed.academicYears && parsed.grades) {
          return this.normalizeLoadedBrowserState(parsed);
        }
      }
    } catch (e) { console.warn('localStorage load error', e); }
    const empty = this.getInitialEmptyState();
    try {
      if (localStorage.getItem('school_app_access_code_configured') === 'true') {
        empty.settings.isAccessCodeConfigured = true;
      }
    } catch {
      // ignore
    }
    return empty;
  }

  private markChannelsDirty(channels?: readonly StateChangeChannel[]): void {
    const list = !channels || channels.length === 0 ? (['full'] as const) : channels;
    let hasFull = false;
    for (const ch of list) {
      if (ch === 'full') {
        hasFull = true;
        this.dirtyChannels.add('full');
      } else {
        this.dirtyChannels.add(ch);
        this.channelRevisions[ch]++;
      }
    }
    if (hasFull) {
      for (const ch of ALL_STATE_CHANNELS) {
        this.channelRevisions[ch]++;
      }
    }
  }

  private notifyListenersOnly(channels?: readonly StateChangeChannel[]): void {
    this.markChannelsDirty(channels);
    // Coalesce multiple synchronous persistence/state changes into one React notification per frame.
    if (this.notificationFrameScheduled) return;
    this.notificationFrameScheduled = true;

    requestAnimationFrame(() => {
      this.notificationFrameScheduled = false;
      const dirty = new Set(this.dirtyChannels);
      this.dirtyChannels.clear();
      const notifyAll = dirty.size === 0 || dirty.has('full');

      // Snapshot listener sets before invoking so unsubscribe/subscribe inside callbacks stays safe.
      if (this.listeners.size > 0) {
        for (const cb of Array.from(this.listeners)) {
          cb();
        }
      }
      if (this.channelListeners.size > 0) {
        for (const [cb, subscribed] of Array.from(this.channelListeners.entries())) {
          if (notifyAll) {
            cb();
            continue;
          }
          for (const ch of subscribed) {
            if (dirty.has(ch)) {
              cb();
              break;
            }
          }
        }
      }
    });
  }

  public async flushPersistence(): Promise<void> {
    await this.persistQueue;
  }

  public getLastPersistenceError(): string | null {
    return this.lastPersistenceError;
  }

  public clearPersistenceError(): void {
    this.lastPersistenceError = null;
  }

  private enqueuePersistence(
    operation: DeltaPersistenceOperation,
    onRollback?: () => void
  ): Promise<void> {
    const task = async () => {
      try {
        await this.persistToDisk(this.state, operation);
        this.lastPersistenceError = null;
      } catch (err: any) {
        const message = err instanceof Error ? err.message : 'فشل الحفظ في قاعدة البيانات';
        this.lastPersistenceError = message;
        if (onRollback) {
          onRollback();
          this.notifyListenersOnly();
        }
        throw err;
      } finally {
        this.persistPendingCount = Math.max(0, this.persistPendingCount - 1);
      }
    };

    const isIdle = this.persistPendingCount === 0;
    this.persistPendingCount++;
    const resultPromise = isIdle ? task() : this.persistQueue.then(task, task);
    this.persistQueue = resultPromise.catch(() => undefined);
    return resultPromise;
  }

  private async notify(
    operation: DeltaPersistenceOperation,
    onRollback?: () => void
  ): Promise<void> {
    if (!operation || typeof operation !== 'object' || typeof (operation as any).type !== 'string') {
      throw new Error('عملية حفظ غير معروفة: يجب تحديد كائن DeltaPersistenceOperation صراحةً بدلاً من الحفظ الكامل التلقائي.');
    }

    if (operation.type === 'none') {
      this.notifyListenersOnly();
      return;
    }

    const channels = getChannelsForOperation(operation);
    await this.enqueuePersistence(operation, onRollback);
    this.notifyListenersOnly(channels);
  }

  private notifyQueued(
    operation: DeltaPersistenceOperation,
    onRollback?: () => void
  ): void {
    this.notify(operation, onRollback).catch((err) => {
      console.error('Background delta persistence error:', err);
    });
  }

  private async persistToDisk(
    state: DatabaseState,
    operation: DeltaPersistenceOperation
  ) {
    if (this.isElectron) {
      await this.persistToSqlite(state, operation);
    } else if (operation.type !== 'none') {
      const serializableState: DatabaseState = {
        ...state,
        certificateTemplate: state.certificateTemplate
          ? { ...state.certificateTemplate, templateImage: undefined }
          : undefined,
      };
      const serialized = JSON.stringify(serializableState);
      try {
        localStorage.setItem(STORAGE_KEY, serialized);
        void clearStateFromIndexedDb().catch(() => undefined);
      } catch (err) {
        if (isQuotaExceededError(err) && typeof indexedDB !== 'undefined') {
          await saveStateToIndexedDb(serializableState);
          const pointer = JSON.stringify({
            [IDB_REDIRECT_FLAG]: true,
            savedAt: new Date().toISOString(),
          });
          try {
            localStorage.setItem(STORAGE_KEY, pointer);
          } catch {
            localStorage.removeItem(STORAGE_KEY);
            localStorage.setItem(STORAGE_KEY, pointer);
          }
          return;
        }
        throw err;
      }
    }
  }

  private static readonly MAX_IN_MEMORY_ACTIVITY_LOGS = 100;

  private appendActivityLog(input: Parameters<typeof buildActivityLog>[0]): SystemActivityLog | null {
    const log = buildActivityLog(input);
    const currentLogs = this.state.activityLogs || [];
    if (isDuplicateRecentLog(currentLogs, log)) {
      return null;
    }
    const nextLogs = [log, ...currentLogs];
    // In Electron mode SQLite is the authoritative permanent store for ALL activity logs
    // (queried via LIMIT/OFFSET). Capping renderer memory prevents unbounded growth from batch operations.
    this.state.activityLogs =
      this.isElectron && nextLogs.length > LocalStorageEngine.MAX_IN_MEMORY_ACTIVITY_LOGS
        ? nextLogs.slice(0, LocalStorageEngine.MAX_IN_MEMORY_ACTIVITY_LOGS)
        : nextLogs;
    this.activityLogsRevision++;
    return log;
  }

  public getActivityLogsRevision(): number {
    return this.activityLogsRevision;
  }

  public getActivityLogs(): SystemActivityLog[] {
    return [...(this.state.activityLogs || [])]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .map((item) => ({
        ...item,
        changes: item.changes ? item.changes.map((c) => ({ ...c })) : undefined,
        metadata: item.metadata ? { ...item.metadata } : undefined,
      }));
  }

  public async queryActivityLogs(params: ActivityLogQueryParams = {}): Promise<ActivityLogPageResult> {
    const allowedSizes: ActivityLogPageSize[] = [20, 50, 100];
    const pageSize: ActivityLogPageSize = allowedSizes.includes(params.pageSize as ActivityLogPageSize)
      ? (params.pageSize as ActivityLogPageSize)
      : 20;
    const requestedPage =
      typeof params.page === 'number' && Number.isFinite(params.page) && params.page >= 1
        ? Math.floor(params.page)
        : 1;

    const normalized: ActivityLogQueryParams = {
      page: requestedPage,
      pageSize,
      search: typeof params.search === 'string' ? params.search.trim() : '',
      actorUsername:
        typeof params.actorUsername === 'string' && params.actorUsername ? params.actorUsername : 'all',
      actionType:
        params.actionType === 'create' || params.actionType === 'update' || params.actionType === 'delete'
          ? params.actionType
          : 'all',
      sectionKey:
        typeof params.sectionKey === 'string' && params.sectionKey ? params.sectionKey : 'all',
      dateFrom: typeof params.dateFrom === 'string' ? params.dateFrom : '',
      dateTo: typeof params.dateTo === 'string' ? params.dateTo : '',
    };

    if (this.isElectron && window.electronAPI?.db?.queryActivityLogs) {
      return await window.electronAPI.db.queryActivityLogs(normalized);
    }

    // Browser / localStorage / test fallback implementing identical filter & LIMIT/OFFSET semantics
    const allLogs = [...(this.state.activityLogs || [])].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    let createCount = 0;
    let updateCount = 0;
    let deleteCount = 0;
    const actorSet = new Set<string>();
    for (const log of allLogs) {
      if (log.actionType === 'create') createCount++;
      else if (log.actionType === 'update') updateCount++;
      else if (log.actionType === 'delete') deleteCount++;
      if (log.actorUsername) actorSet.add(log.actorUsername);
    }

    const q = (normalized.search || '').toLowerCase();
    const fromTime =
      normalized.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(normalized.dateFrom)
        ? new Date(`${normalized.dateFrom}T00:00:00`).getTime()
        : null;
    const toTime =
      normalized.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(normalized.dateTo)
        ? new Date(`${normalized.dateTo}T23:59:59.999`).getTime()
        : null;

    const filtered = allLogs.filter((log) => {
      if (normalized.actorUsername !== 'all' && log.actorUsername !== normalized.actorUsername) {
        return false;
      }
      if (normalized.actionType !== 'all' && log.actionType !== normalized.actionType) {
        return false;
      }
      if (normalized.sectionKey !== 'all') {
        if (normalized.sectionKey === 'classes_group') {
          if (log.sectionKey !== 'classes' && log.sectionKey !== 'sections') return false;
        } else if (log.sectionKey !== normalized.sectionKey) {
          return false;
        }
      }
      if (fromTime !== null || toTime !== null) {
        const logTime = new Date(log.timestamp).getTime();
        if (fromTime !== null && logTime < fromTime) return false;
        if (toTime !== null && logTime > toTime) return false;
      }
      if (q) {
        const haystack = [
          log.id,
          log.entityName,
          log.description,
          log.actorUsername,
          log.sectionLabel,
          log.metadata ? JSON.stringify(log.metadata) : '',
          log.changes ? JSON.stringify(log.changes) : '',
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const totalFiltered = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
    const safePage = Math.min(requestedPage, totalPages);
    const offset = (safePage - 1) * pageSize;

    const items = filtered.slice(offset, offset + pageSize).map((item) => ({
      ...item,
      changes: item.changes ? item.changes.map((c) => ({ ...c })) : undefined,
      metadata: item.metadata ? { ...item.metadata } : undefined,
    }));

    return {
      items,
      totalFiltered,
      page: safePage,
      pageSize,
      totalPages,
      stats: {
        total: allLogs.length,
        createCount,
        updateCount,
        deleteCount,
      },
      actors: Array.from(actorSet).sort((a, b) => a.localeCompare(b, 'ar')),
    };
  }

  public getSystemNotifications(): SystemNotification[] {
    return (this.state.systemNotifications || []).map((n) => ({ ...n }));
  }

  public syncSystemNotifications(persist = true): boolean {
    const candidates = generateLiveNotificationCandidates({
      academicYears: this.state.academicYears || [],
      classes: this.state.classes || [],
      sections: this.state.sections || [],
      subjects: this.state.subjects || [],
      students: this.state.students || [],
      grades: this.state.grades || {},
      settings: this.state.settings,
      ministerialEligibilitySettings: this.state.ministerialEligibilitySettings,
      ministerialAssistanceGrants: this.state.ministerialAssistanceGrants,
    });

    const { notifications, changed } = reconcileNotifications(
      this.state.systemNotifications || [],
      candidates
    );

    if (!changed) {
      return false;
    }

    const prevNotifications = [...(this.state.systemNotifications || [])];
    this.state.systemNotifications = notifications;
    if (persist) {
      this.notifyQueued(
        { type: 'settings', keys: ['system_notifications'] },
        () => {
          this.state.systemNotifications = prevNotifications;
        }
      );
    } else {
      this.notifyListenersOnly();
    }
    return true;
  }

  public markNotificationAsRead(notificationId: string): void {
    const list = this.state.systemNotifications || [];
    const target = list.find((n) => n.id === notificationId);
    if (!target || target.isRead) return;

    const prevNotifications = [...list];
    const nowIso = new Date().toISOString();
    this.state.systemNotifications = list.map((n) =>
      n.id === notificationId ? { ...n, isRead: true, readAt: n.readAt || nowIso } : n
    );
    this.notifyQueued(
      { type: 'settings', keys: ['system_notifications'] },
      () => {
        this.state.systemNotifications = prevNotifications;
      }
    );
  }

  public markAllNotificationsAsRead(): void {
    const list = this.state.systemNotifications || [];
    const hasUnread = list.some((n) => !n.isRead);
    if (!hasUnread) return;

    const prevNotifications = [...list];
    const nowIso = new Date().toISOString();
    this.state.systemNotifications = list.map((n) =>
      n.isRead ? n : { ...n, isRead: true, readAt: n.readAt || nowIso }
    );
    this.notifyQueued(
      { type: 'settings', keys: ['system_notifications'] },
      () => {
        this.state.systemNotifications = prevNotifications;
      }
    );
  }

  public subscribe(cb: () => void) {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  public subscribeToChannels(channels: readonly StateChangeChannel[], cb: () => void) {
    let channelSet = this.channelListeners.get(cb);
    if (!channelSet) {
      channelSet = new Set<StateChangeChannel>();
      this.channelListeners.set(cb, channelSet);
    }
    for (const ch of channels) {
      channelSet.add(ch);
    }
    return () => {
      this.channelListeners.delete(cb);
    };
  }

  public getChannelRevisions(): Readonly<Record<Exclude<StateChangeChannel, 'full'>, number>> {
    return { ...this.channelRevisions };
  }

  public getGradesSnapshot(): Record<string, GradeRecord> {
    if (
      !this.cachedGradesSnapshot ||
      this.cachedGradesSourceRef !== this.state.grades ||
      this.cachedGradesSnapshotRev !== this.gradesRevision
    ) {
      this.cachedGradesSourceRef = this.state.grades;
      this.cachedGradesSnapshot = { ...this.state.grades };
      this.cachedGradesSnapshotRev = this.gradesRevision;
    }
    return this.cachedGradesSnapshot;
  }

  public getState(): DatabaseState {
    const grades = this.getGradesSnapshot();

    const rawGrants = this.state.decisionGrants || {};
    if (
      !this.cachedDecisionGrantsSnapshot ||
      this.cachedDecisionGrantsSourceRef !== rawGrants ||
      this.cachedDecisionGrantsRev !== this.channelRevisions.decisionGrants
    ) {
      this.cachedDecisionGrantsSourceRef = rawGrants;
      this.cachedDecisionGrantsSnapshot = { ...rawGrants };
      this.cachedDecisionGrantsRev = this.channelRevisions.decisionGrants;
    }

    const rawLogs = this.state.activityLogs || [];
    if (
      !this.cachedActivityLogsSnapshot ||
      this.cachedActivityLogsSourceRef !== rawLogs ||
      this.cachedActivityLogsRev !== this.activityLogsRevision
    ) {
      this.cachedActivityLogsSourceRef = rawLogs;
      this.cachedActivityLogsSnapshot = [...rawLogs];
      this.cachedActivityLogsRev = this.activityLogsRevision;
    }

    const rawNotifications = this.state.systemNotifications || [];
    if (
      !this.cachedNotificationsSnapshot ||
      this.cachedNotificationsSourceRef !== rawNotifications
    ) {
      this.cachedNotificationsSourceRef = rawNotifications;
      this.cachedNotificationsSnapshot = [...rawNotifications];
    }

    return {
      ...this.state,
      grades,
      decisionGrants: this.cachedDecisionGrantsSnapshot,
      ministerialEligibilitySettings: { ...(this.state.ministerialEligibilitySettings || {}) },
      ministerialAssistanceGrants: { ...(this.state.ministerialAssistanceGrants || {}) },
      activityLogs: this.cachedActivityLogsSnapshot,
      systemNotifications: this.cachedNotificationsSnapshot,
    };
  }

  public checkWritePermission(): { allowed: boolean; error?: string } {
    try {
      const stored = sessionStorage.getItem('school_app_auth_session');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.user && parsed.user.role === 'user') {
          return {
            allowed: false,
            error: 'عفواً، هذه العملية غير مصرح بها: حساب المعاينة للقراءة فقط ولا يملك صلاحيات تعديل بيانات النظام.',
          };
        }
      }
    } catch {
      // allow during cold startup
    }
    return { allowed: true };
  }

  public getGradeRecord(key: string) { return this.state.grades[key]; }
  public saveGradeField(ay: string, cl: string, sec: string, sub: string, st: string, field: string, fieldAr: string, val: number | null, reason?: string) {
    const queueKey = `${ay}_${cl}_${sec}_${st}`;
    const previous = this.gradeSaveQueues.get(queueKey) || Promise.resolve();
    const current = previous
      .catch(() => undefined)
      .then(() => this.saveGradeFieldNow(ay, cl, sec, sub, st, field, fieldAr, val, reason));

    this.gradeSaveQueues.set(queueKey, current);
    void current.finally(() => {
      if (this.gradeSaveQueues.get(queueKey) === current) {
        this.gradeSaveQueues.delete(queueKey);
      }
    }).catch(() => undefined);

    return current;
  }

  private async saveGradeFieldNow(ay: string, cl: string, sec: string, sub: string, st: string, field: string, fieldAr: string, val: number | null, reason?: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };

    // Safety check: Don't overwrite with invalid keys (sectionId can be empty string for classes without sections)
    if (!ay || !cl || !sub || !st) {
      return { success: false, error: 'بيانات السجل غير مكتملة (العام، الصف، المادة، أو الطالب مفقود)' };
    }

    const key = buildGradeKey(ay, cl, sec, sub, st);
    const existedInState = !!this.state.grades[key];
    const existing = this.state.grades[key] || { id: key, academicYearId: ay, classId: cl, sectionId: sec, subjectId: sub, studentId: st, term1Score: null, midtermScore: null, term2Score: null, termYearlyScore: null, finalExamScore: null, finalScore: null, secondRoundScore: null, secondRoundFinalScore: null, lastUpdated: new Date().toISOString(), auditHistory: [] };
    const oldVal = (existing as any)[field];
    const oldNorm = oldVal === undefined ? null : oldVal;
    const newNorm = val === undefined ? null : val;

    // Do not log or persist if value did not actually change
    if (oldNorm === newNorm) {
      return { success: true, record: existing };
    }

    const updated: GradeRecord = { ...existing, [field]: newNorm, lastUpdated: new Date().toISOString(), auditHistory: existing.auditHistory ? [...existing.auditHistory] : [] };
    updated.auditHistory?.push({ field: field as any, fieldArabic: fieldAr, oldValue: oldNorm, newValue: newNorm, timestamp: new Date().toISOString(), reason });
    const targetClass = this.state.classes.find(c => c.id === cl);
    const isFinalClass = targetClass?.classType === 'final';
    const { termYearlyScore, finalScore, secondRoundFinalScore } = recalculateGradeRecord(updated, this.state.settings.roundingRule, isFinalClass);
    updated.termYearlyScore = termYearlyScore; updated.finalScore = finalScore; updated.secondRoundFinalScore = secondRoundFinalScore;

    const studentName = this.state.students.find((s) => s.id === st)?.name || st;
    const subjectName = this.state.subjects.find((s) => s.id === sub)?.name || sub;
    const className = targetClass?.name || '';
    const sectionName = sec ? (this.state.sections.find((s) => s.id === sec)?.name || sec) : '';
    const academicYearName = this.state.academicYears.find((y) => y.id === ay)?.name || '';

    const changes: ActivityChangeField[] = [
      {
        field,
        label: fieldAr,
        oldValue: oldNorm ?? 'غير مرصودة',
        newValue: newNorm ?? 'غير مرصودة',
      },
    ];
    if ((existing.termYearlyScore ?? null) !== (updated.termYearlyScore ?? null)) {
      changes.push({
        field: 'termYearlyScore',
        label: 'السعي السنوي',
        oldValue: existing.termYearlyScore ?? 'غير محسوب',
        newValue: updated.termYearlyScore ?? 'غير محسوب',
      });
    }
    if ((existing.finalScore ?? null) !== (updated.finalScore ?? null)) {
      changes.push({
        field: 'finalScore',
        label: 'الدرجة النهائية',
        oldValue: existing.finalScore ?? 'غير محسوبة',
        newValue: updated.finalScore ?? 'غير محسوبة',
      });
    }
    if ((existing.secondRoundFinalScore ?? null) !== (updated.secondRoundFinalScore ?? null)) {
      changes.push({
        field: 'secondRoundFinalScore',
        label: 'النهائية (الدور الثاني)',
        oldValue: existing.secondRoundFinalScore ?? 'غير محسوبة',
        newValue: updated.secondRoundFinalScore ?? 'غير محسوبة',
      });
    }

    const actionType: ActivityActionType = !existedInState && newNorm !== null ? 'create' : 'update';
    const description =
      actionType === 'create'
        ? `رصد درجة "${fieldAr}" للطالب "${studentName}" في مادة "${subjectName}" (${newNorm})`
        : newNorm === null
        ? `مسح درجة "${fieldAr}" للطالب "${studentName}" في مادة "${subjectName}" (كانت ${oldNorm})`
        : `تعديل درجة "${fieldAr}" للطالب "${studentName}" في مادة "${subjectName}" من ${oldNorm ?? 'فارغ'} إلى ${newNorm}`;

    const removedGrantsBackup: Record<string, DecisionGrantRecord> = {};
    const removedDecisionGrantIds: string[] = [];
    let activityLog: SystemActivityLog | null = null;
    try {
      // O(1) per-key update in the backing store with an immutable GradeRecord object;
      // getGradesSnapshot() materializes a single defensive shallow copy per frame when read.
      this.state.grades[key] = updated;
      this.gradesRevision++;

      const currentGrants = this.state.decisionGrants;
      if (currentGrants) {
        for (const g of Object.values(currentGrants)) {
          if (g.studentId === st && g.academicYearId === ay) {
            removedGrantsBackup[g.id] = g;
          }
        }
      }
      removedDecisionGrantIds.push(
        ...this.revalidateStudentDecisionGrants(st, ay, { skipPersist: true })
      );
      if (removedDecisionGrantIds.length > 0) {
        this.channelRevisions.decisionGrants++;
      }

      activityLog = this.appendActivityLog({
        actionType,
        sectionKey: 'grades',
        entityType: 'grade',
        entityId: key,
        entityName: `${studentName} — ${subjectName}`,
        description,
        changes,
        metadata: {
          studentName,
          subjectName,
          className: className || undefined,
          sectionName: sectionName || undefined,
          academicYearName: academicYearName || undefined,
          gradeFieldLabel: fieldAr,
        },
      });
      await this.notify({
        type: 'grade',
        data: updated,
        removedDecisionGrantIds: removedDecisionGrantIds.length > 0 ? removedDecisionGrantIds : undefined,
        activityLog: activityLog || undefined,
      });
      return { success: true, record: updated };
    } catch (error) {
      // Rollback ONLY the affected key in memory if persistence fails
      if (existedInState) {
        this.state.grades[key] = existing;
      } else {
        delete this.state.grades[key];
      }
      this.gradesRevision++;
      for (const removedId of removedDecisionGrantIds) {
        if (removedGrantsBackup[removedId]) {
          if (!this.state.decisionGrants) this.state.decisionGrants = {};
          this.state.decisionGrants[removedId] = removedGrantsBackup[removedId];
        }
      }
      if (removedDecisionGrantIds.length > 0) {
        this.channelRevisions.decisionGrants++;
      }
      if (activityLog) {
        this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== activityLog!.id);
        this.activityLogsRevision++;
      }
      console.error('Failed to save grade:', error);
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'فشل الحفظ في قاعدة البيانات' 
      };
    }
  }

  public updateSettings(s: Partial<AppSettings>) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };
    const prevSettings = { ...this.state.settings };
    const nextSettings: AppSettings = { ...prevSettings, ...s };
    const roundingMap: Record<string, string> = {
      standard: 'التقريب القياسي (0.5 فأعلى للأعلى)',
      ceil: 'جبر أي كسر عشري للأعلى',
      floor: 'حذف الكسور العشرية',
      one_decimal: 'منزلة عشرية واحدة',
      two_decimals: 'منزلتان عشريتان',
    };
    const numeralStyleMap: Record<string, string> = {
      western: 'الأرقام الإنكليزية (123)',
      arabic: 'الأرقام العربية (١٢٣)',
    };
    const changes = diffObjectFields(prevSettings, nextSettings, [
      { field: 'schoolName', label: 'اسم المدرسة' },
      { field: 'directorName', label: 'اسم المدير' },
      { field: 'examCommitteeHead', label: 'رئيس اللجنة الامتحانية' },
      { field: 'city', label: 'المدينة / المحافظة' },
      { field: 'roundingRule', label: 'قاعدة التقريب', format: (v) => roundingMap[v] || v || 'غير محدد' },
      { field: 'numeralStyle', label: 'طريقة عرض الأرقام', format: (v) => numeralStyleMap[v] || numeralStyleMap.western },
      { field: 'maxScoreDefault', label: 'الدرجة العظمى الافتراضية' },
      { field: 'passScoreDefault', label: 'درجة النجاح الافتراضية' },
      { field: 'confirmPreviousTermEdits', label: 'تأكيد تعديل الدرجات السابقة' },
      { field: 'backupPath', label: 'مسار النسخ الاحتياطي' },
      { field: 'schoolLogo', label: 'شعار المدرسة' },
      { field: 'kuficLogo', label: 'الشعار الكوفي' },
    ]);
    nextSettings.numeralStyle = normalizeNumeralStyle(nextSettings.numeralStyle);
    this.state.settings = nextSettings;
    setActiveNumeralStyle(nextSettings.numeralStyle);
    let actLog: SystemActivityLog | null = null;
    if (changes.length > 0) {
      actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'settings',
        entityType: 'system_settings',
        entityId: 'app_settings',
        entityName: 'إعدادات النظام والمدرسة',
        description: `تعديل إعدادات النظام (${changes.map((c) => c.label).join('، ')})`,
        changes,
      });
    }
    this.notifyQueued(
      { type: 'settings', keys: ['app_settings'], activityLog: actLog || undefined },
      () => {
        this.state.settings = prevSettings;
        setActiveNumeralStyle(prevSettings.numeralStyle);
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true };
  }

  public recordSmtpConfigUpdate(params: {
    host: string;
    port: string | number;
    updatedUser?: boolean;
    updatedPassword?: boolean;
  }) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };
    const changes: ActivityChangeField[] = [
      { field: 'smtpHost', label: 'خادم البريد (Host)', oldValue: 'السابق', newValue: params.host || 'smtp.gmail.com' },
      { field: 'smtpPort', label: 'المنفذ (Port)', oldValue: 'السابق', newValue: String(params.port || 587) },
    ];
    if (params.updatedUser) {
      changes.push({ field: 'smtpUser', label: 'البريد المرسل', oldValue: '••••••••', newValue: 'تم تحديث البريد' });
    }
    if (params.updatedPassword) {
      changes.push({ field: 'password_redacted', label: 'كلمة مرور التطبيق', oldValue: '••••••••', newValue: 'تم التحديث' });
    }
    const actLog = this.appendActivityLog({
      actionType: 'update',
      sectionKey: 'settings',
      entityType: 'smtp_config',
      entityId: 'smtp',
      entityName: 'إعدادات البريد الإلكتروني (SMTP)',
      description: 'تحديث إعدادات خادم البريد الإلكتروني لاستعادة كلمات المرور',
      changes,
    });
    this.notifyQueued(
      { type: 'activity_log_only', activityLog: actLog || undefined },
      () => {
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog.id);
        }
      }
    );
    return { success: true };
  }

  public whenReady(): Promise<void> {
    return this.initPromise;
  }

  public isAccessCodeConfigured(): boolean {
    return !!(
      this.state.settings?.isAccessCodeConfigured ||
      localStorage.getItem('school_app_access_code_configured') === 'true'
    );
  }

  public async saveAccessCode(code: string, newAdminPassword?: string): Promise<{ success: boolean; error?: string }> {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };

    const cleanCode = code ? code.trim() : '';
    if (cleanCode.length < 4) {
      return { success: false, error: 'يجب ألا يقل رمز الدخول عن 4 خانات أو أرقام.' };
    }

    const wasConfigured = this.isAccessCodeConfigured();

    try {
      if (this.isElectron && window.electronAPI?.auth?.setAccessCode) {
        const elRes = await window.electronAPI.auth.setAccessCode(cleanCode, newAdminPassword);
        if (!elRes.success) return elRes;

        this.state.settings.isAccessCodeConfigured = true;
        if (this.state.users) {
          this.state.users = this.state.users.map((u) => {
            if (u.username === 'admin') {
              return { ...u, mustChangePassword: false };
            }
            return u;
          });
        }
        const changes: ActivityChangeField[] = [
          {
            field: 'access_code_redacted',
            label: 'رمز الدخول الأمني',
            oldValue: wasConfigured ? 'مفعّل (••••••••)' : 'غير مهيأ',
            newValue: 'تم التحديث والتفعيل',
          },
        ];
        if (newAdminPassword && newAdminPassword.length >= 6) {
          changes.push({
            field: 'password_redacted',
            label: 'كلمة مرور المدير',
            oldValue: '••••••••',
            newValue: 'تم التحديث',
          });
        }
        const actLog = this.appendActivityLog({
          actionType: 'update',
          sectionKey: 'settings',
          entityType: 'access_code',
          entityId: 'security_access_code',
          entityName: 'رمز الدخول الأمني',
          description: wasConfigured ? 'تحديث رمز الدخول الأمني للنظام' : 'تهيئة وتفعيل رمز الدخول الأمني للنظام',
          changes,
        });
        await this.notify({
          type: 'settings',
          keys: ['app_settings'],
          activityLog: actLog || undefined,
        });
        return { success: true };
      }

      const salt = generateSalt();
      const hash = await hashPassword(cleanCode, salt);

      this.state.settings = {
        ...this.state.settings,
        isAccessCodeConfigured: true,
        accessCodeHash: hash,
        accessCodeSalt: salt,
        accessCodeCreatedAt: new Date().toISOString(),
      };

      // Ensure default admin does not get stuck in mustChangePassword loop
      if (this.state.users) {
        this.state.users = this.state.users.map((u) => {
          if (u.username === 'admin') {
            return { ...u, mustChangePassword: false };
          }
          return u;
        });
      }

      // If new admin password provided, update it
      if (newAdminPassword && newAdminPassword.length >= 6) {
        const adminUser = this.state.users?.find((u) => u.username === 'admin');
        if (adminUser) {
          const pSalt = generateSalt();
          const pHash = await hashPassword(newAdminPassword, pSalt);
          adminUser.passwordHash = pHash;
          adminUser.salt = pSalt;
          adminUser.mustChangePassword = false;
        }
      }

      try {
        localStorage.setItem('school_app_access_code_configured', 'true');
      } catch (e) {
        console.warn(e);
      }

      const changes: ActivityChangeField[] = [
        {
          field: 'access_code_redacted',
          label: 'رمز الدخول الأمني',
          oldValue: wasConfigured ? 'مفعّل (••••••••)' : 'غير مهيأ',
          newValue: 'تم التحديث والتفعيل',
        },
      ];
      if (newAdminPassword && newAdminPassword.length >= 6) {
        changes.push({
          field: 'password_redacted',
          label: 'كلمة مرور المدير',
          oldValue: '••••••••',
          newValue: 'تم التحديث',
        });
      }
      const actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'settings',
        entityType: 'access_code',
        entityId: 'security_access_code',
        entityName: 'رمز الدخول الأمني',
        description: wasConfigured ? 'تحديث رمز الدخول الأمني للنظام' : 'تهيئة وتفعيل رمز الدخول الأمني للنظام',
        changes,
      });

      await this.notify({
        type: 'settings',
        keys: ['app_settings', 'security_access_code'],
        activityLog: actLog || undefined,
      });
      return { success: true };
    } catch (err: any) {
      console.error('Failed to save access code:', err);
      return { success: false, error: err.message || 'حدث خطأ أثناء حفظ رمز الدخول' };
    }
  }

  public async verifyAccessCode(inputCode: string): Promise<boolean> {
    if (this.isElectron && window.electronAPI?.auth?.verifyAccessCode) {
      return await window.electronAPI.auth.verifyAccessCode(inputCode);
    }
    if (!this.state.settings.accessCodeHash || !this.state.settings.accessCodeSalt) {
      return false;
    }
    const clean = inputCode ? inputCode.trim() : '';
    const hash = await hashPassword(clean, this.state.settings.accessCodeSalt);
    return hash.toLowerCase() === this.state.settings.accessCodeHash.toLowerCase();
  }
  public getExemptionSettings(ay: string): ExemptionSettings {
    const s = this.state.exemptionSettings?.[ay];
    if (!s) return this.getDefaultExemptionSettings(ay);
    return {
      academicYearId: ay,
      generalMinAverage: typeof s.generalMinAverage === 'number' ? s.generalMinAverage : 85,
      generalMinSubjectScore: typeof s.generalMinSubjectScore === 'number' ? s.generalMinSubjectScore : 75,
      enableGeneralJabr: !!s.enableGeneralJabr,
      isGeneralExemptionEnabled: s.isGeneralExemptionEnabled !== false && (s.isGeneralExemptionEnabled as any) !== 0,
      individualMinScore: typeof s.individualMinScore === 'number' ? s.individualMinScore : 90,
      isIndividualExemptionEnabled: s.isIndividualExemptionEnabled !== false && (s.isIndividualExemptionEnabled as any) !== 0,
      isConfigured: !!s.isConfigured,
      updatedAt: s.updatedAt,
    };
  }
  public saveExemptionSettings(s: ExemptionSettings) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };
    if (!this.state.exemptionSettings) this.state.exemptionSettings = {};
    const prev = this.state.exemptionSettings[s.academicYearId];
    const normalized: ExemptionSettings = {
      academicYearId: s.academicYearId,
      generalMinAverage: typeof s.generalMinAverage === 'number' ? s.generalMinAverage : 85,
      generalMinSubjectScore: typeof s.generalMinSubjectScore === 'number' ? s.generalMinSubjectScore : 75,
      enableGeneralJabr: !!s.enableGeneralJabr,
      isGeneralExemptionEnabled: s.isGeneralExemptionEnabled !== false && (s.isGeneralExemptionEnabled as any) !== 0,
      individualMinScore: typeof s.individualMinScore === 'number' ? s.individualMinScore : 90,
      isIndividualExemptionEnabled: s.isIndividualExemptionEnabled !== false && (s.isIndividualExemptionEnabled as any) !== 0,
      isConfigured: true,
      updatedAt: new Date().toISOString(),
    };
    const yearName = this.state.academicYears.find((y) => y.id === s.academicYearId)?.name || s.academicYearId;
    const changes = diffObjectFields(prev, normalized, [
      { field: 'isGeneralExemptionEnabled', label: 'تفعيل الإعفاء العام' },
      { field: 'generalMinAverage', label: 'معدل الإعفاء العام المطلوب' },
      { field: 'generalMinSubjectScore', label: 'الحد الأدنى لدرجة المادة' },
      { field: 'enableGeneralJabr', label: 'تفعيل جبر الكسور' },
      { field: 'isIndividualExemptionEnabled', label: 'تفعيل الإعفاء الفردي' },
      { field: 'individualMinScore', label: 'درجة الإعفاء الفردي' },
    ]);
    this.state.exemptionSettings[s.academicYearId] = normalized;
    let actLog: SystemActivityLog | null = null;
    if (!prev?.isConfigured || changes.length > 0) {
      actLog = this.appendActivityLog({
        actionType: prev?.isConfigured ? 'update' : 'create',
        sectionKey: 'exemption',
        entityType: 'exemption_settings',
        entityId: s.academicYearId,
        entityName: `ضوابط الإعفاء — ${yearName}`,
        description: `${prev?.isConfigured ? 'تعديل' : 'تهيئة'} إعدادات الإعفاء العام والفردي للعام الدراسي ${yearName}`,
        changes,
        metadata: { academicYearName: yearName },
      });
    }
    this.notifyQueued(
      { type: 'exemption_settings', data: normalized, activityLog: actLog || undefined },
      () => {
        if (prev) {
          this.state.exemptionSettings![s.academicYearId] = prev;
        } else {
          delete this.state.exemptionSettings![s.academicYearId];
        }
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
  }
  public getDefaultExemptionSettings(ay: string): ExemptionSettings {
    return {
      academicYearId: ay,
      generalMinAverage: 85,
      generalMinSubjectScore: 75,
      enableGeneralJabr: false,
      isGeneralExemptionEnabled: true,
      individualMinScore: 90,
      isIndividualExemptionEnabled: true,
      isConfigured: false,
    };
  }
  public getMinisterialEligibilitySettings(ay: string, cl: string): MinisterialEligibilitySettings {
    const key = `${ay}_${cl}`;
    const s = this.state.ministerialEligibilitySettings?.[key];
    if (!s) {
      return {
        academicYearId: ay,
        classId: cl,
        maxAllowedMakeupSubjects: 3,
        assistanceMarks: [
          { id: 'asst-1', name: 'درجة المساعدة الوزارية', marks: 5, isActive: false, applyToGradeEntry: false }
        ],
        updatedAt: new Date().toISOString(),
      };
    }
    return {
      ...s,
      assistanceMarks: (s.assistanceMarks || []).map((a) => ({ ...a })),
    };
  }

  public saveMinisterialEligibilitySettings(s: MinisterialEligibilitySettings) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };

    if (!this.state.ministerialEligibilitySettings) this.state.ministerialEligibilitySettings = {};
    const key = `${s.academicYearId}_${s.classId}`;
    const prev = this.state.ministerialEligibilitySettings[key];
    const prevGrants = this.state.ministerialAssistanceGrants
      ? { ...this.state.ministerialAssistanceGrants }
      : undefined;
    const nextRecord: MinisterialEligibilitySettings = {
      ...s,
      assistanceMarks: (s.assistanceMarks || []).map((a) => ({ ...a })),
      updatedAt: new Date().toISOString(),
    };

    const className = this.state.classes.find((c) => c.id === s.classId)?.name || s.classId;
    const yearName = this.state.academicYears.find((y) => y.id === s.academicYearId)?.name || s.academicYearId;
    const formatAssistances = (list?: MinisterialEligibilitySettings['assistanceMarks']) =>
      (list || []).map((a) => `${a.name} (${a.marks}${a.isActive ? ' - مفعلة' : ' - متوقفة'})`).join(' | ') || 'لا يوجد';
    const changes = diffObjectFields(
      prev || { ...nextRecord, maxAllowedMakeupSubjects: -1, assistanceMarks: [] },
      nextRecord,
      [
        { field: 'maxAllowedMakeupSubjects', label: 'الحد الأقصى لمواد الإكمال' },
        { field: 'assistanceMarks', label: 'درجات المساعدة الوزارية', format: (val) => formatAssistances(val) },
      ]
    );

    this.state.ministerialEligibilitySettings[key] = nextRecord;

    // Clean up orphaned grants whose assistance config was deleted in this (ay, cl) scope
    if (this.state.ministerialAssistanceGrants) {
      const validIds = new Set((s.assistanceMarks || []).map((a) => a.id));
      const updatedGrants: Record<string, MinisterialAssistanceGrant> = {};
      Object.entries(this.state.ministerialAssistanceGrants).forEach(([gKey, grant]) => {
        if (grant.academicYearId === s.academicYearId && grant.classId === s.classId) {
          if (validIds.has(grant.assistanceId)) {
            updatedGrants[gKey] = grant;
          }
        } else {
          updatedGrants[gKey] = grant;
        }
      });
      this.state.ministerialAssistanceGrants = updatedGrants;
    }

    let actLog: SystemActivityLog | null = null;
    if (!prev || changes.length > 0) {
      actLog = this.appendActivityLog({
        actionType: prev ? 'update' : 'create',
        sectionKey: 'ministerial_eligibility',
        entityType: 'ministerial_settings',
        entityId: key,
        entityName: `ضوابط أهلية الوزاري — ${className}`,
        description: `${prev ? 'تحديث' : 'إعداد'} شروط أهلية الامتحان الوزاري لصف "${className}" (${yearName})`,
        changes: prev ? changes : [
          { field: 'maxAllowedMakeupSubjects', label: 'الحد الأقصى لمواد الإكمال', oldValue: 'غير محدد', newValue: nextRecord.maxAllowedMakeupSubjects },
          { field: 'assistanceMarks', label: 'درجات المساعدة الوزارية', oldValue: 'غير محدد', newValue: formatAssistances(nextRecord.assistanceMarks) },
        ],
        metadata: { className, academicYearName: yearName },
      });
    }

    const keysToPersist: DeltaSettingsKey[] = this.state.ministerialAssistanceGrants
      ? ['ministerial_eligibility_settings', 'ministerial_assistance_grants']
      : ['ministerial_eligibility_settings'];

    this.notifyQueued(
      { type: 'settings', keys: keysToPersist, activityLog: actLog || undefined },
      () => {
        if (prev) {
          this.state.ministerialEligibilitySettings![key] = prev;
        } else {
          delete this.state.ministerialEligibilitySettings![key];
        }
        if (prevGrants !== undefined) {
          this.state.ministerialAssistanceGrants = prevGrants;
        }
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true };
  }

  public getMinisterialAssistanceGrants(): Record<string, MinisterialAssistanceGrant> {
    return this.state.ministerialAssistanceGrants || {};
  }

  public applyMinisterialAssistanceGrant(params: {
    academicYearId: string;
    classId: string;
    sectionId: string;
    studentId: string;
    subjectId: string;
    assistanceId: string;
    marksToApply?: number;
  }): { success: boolean; grant?: MinisterialAssistanceGrant; error?: string } {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };

    const { academicYearId, classId, studentId, subjectId, assistanceId } = params;
    const sectionId = params.sectionId || '';

    const targetClass = this.state.classes.find((c) => c.id === classId);
    if (!targetClass || targetClass.classType !== 'final') {
      return { success: false, error: 'درجات المساعدة الوزارية مخصصة للصفوف المنتهية فقط.' };
    }

    const settings = this.getMinisterialEligibilitySettings(academicYearId, classId);
    const assistance = (settings.assistanceMarks || []).find((a) => a.id === assistanceId);
    if (!assistance) {
      return { success: false, error: 'درجة المساعدة المحددة غير موجودة.' };
    }
    if (!assistance.isActive) {
      return { success: false, error: 'درجة المساعدة المحددة غير مفعلة حالياً.' };
    }

    const grantKey = buildMinisterialGrantKey(academicYearId, classId, sectionId, studentId, subjectId, assistanceId);
    if (!this.state.ministerialAssistanceGrants) this.state.ministerialAssistanceGrants = {};

    if (this.state.ministerialAssistanceGrants[grantKey]) {
      return { success: false, error: 'تم تطبيق درجة المساعدة هذه مسبقاً على هذه المادة ولا يمكن تكرارها.' };
    }

    const gradeKey = buildGradeKey(academicYearId, classId, sectionId, subjectId, studentId);
    const gradeRec = this.state.grades[gradeKey];
    const origScore = getOriginalYearlyScore(gradeRec, this.state.settings.roundingRule);

    if (origScore === null) {
      return { success: false, error: 'درجة السعي السنوي الأصلي لهذه المادة غير مكتملة.' };
    }
    if (origScore >= MINISTERIAL_PASS_SCORE) {
      return { success: false, error: 'الطالب ناجح في هذه المادة أصلاً ولا يحتاج إلى درجة مساعدة.' };
    }

    // Calculate already applied assistance marks on this subject from other active assistances
    const alreadyAppliedToSubject = Object.values(this.state.ministerialAssistanceGrants)
      .filter(
        (g) =>
          g.academicYearId === academicYearId &&
          g.classId === classId &&
          (g.sectionId || '') === sectionId &&
          g.studentId === studentId &&
          g.subjectId === subjectId &&
          (settings.assistanceMarks || []).some((a) => a.id === g.assistanceId && a.isActive)
      )
      .reduce((sum, g) => sum + g.marksApplied, 0);

    const remainingDeficit = Math.max(0, MINISTERIAL_PASS_SCORE - (origScore + alreadyAppliedToSubject));
    if (remainingDeficit <= 0) {
      return { success: false, error: 'المادة وصلت بالفعل إلى درجة النجاح (50) بالمساعدات المطبقة.' };
    }

    // Calculate student's remaining pool balance for this assistanceId
    const usedFromPool = Object.values(this.state.ministerialAssistanceGrants)
      .filter(
        (g) =>
          g.academicYearId === academicYearId &&
          g.classId === classId &&
          (g.sectionId || '') === sectionId &&
          g.studentId === studentId &&
          g.assistanceId === assistanceId
      )
      .reduce((sum, g) => sum + g.marksApplied, 0);

    const remainingPool = Math.max(0, assistance.marks - usedFromPool);
    if (remainingPool <= 0) {
      return { success: false, error: `تم استنفاد كامل رصيد "${assistance.name}" (${assistance.marks} درجات) لهذا الطالب.` };
    }

    const requested = params.marksToApply !== undefined ? Number(params.marksToApply) : remainingDeficit;
    const marksApplied = Math.max(0, Math.min(requested, remainingPool, remainingDeficit));
    if (marksApplied <= 0) {
      return { success: false, error: 'لا يمكن تطبيق درجة مساعدة بمقدار صفر.' };
    }

    const newGrant: MinisterialAssistanceGrant = {
      id: grantKey,
      academicYearId,
      classId,
      sectionId,
      studentId,
      subjectId,
      assistanceId,
      marksApplied,
      grantedAt: new Date().toISOString(),
    };

    this.state.ministerialAssistanceGrants = {
      ...this.state.ministerialAssistanceGrants,
      [grantKey]: newGrant,
    };

    const studentName = this.state.students.find((s) => s.id === studentId)?.name || studentId;
    const subjectName = this.state.subjects.find((s) => s.id === subjectId)?.name || subjectId;
    const className = targetClass?.name || classId;
    const actLog = this.appendActivityLog({
      actionType: 'create',
      sectionKey: 'ministerial_eligibility',
      entityType: 'ministerial_grant',
      entityId: grantKey,
      entityName: `${studentName} — ${subjectName}`,
      description: `منح "${assistance.name}" (+${marksApplied} درجة) للطالب "${studentName}" في مادة "${subjectName}"`,
      changes: [
        { field: 'assistanceName', label: 'نوع المساعدة', oldValue: 'غير ممنوحة', newValue: assistance.name },
        { field: 'marksApplied', label: 'الدرجات الممنوحة', oldValue: 0, newValue: marksApplied },
        { field: 'yearlyScore', label: 'السعي قبل/بعد المساعدة', oldValue: origScore, newValue: origScore + alreadyAppliedToSubject + marksApplied },
      ],
      metadata: { studentName, subjectName, className },
    });

    this.notifyQueued(
      { type: 'settings', keys: ['ministerial_assistance_grants'], activityLog: actLog || undefined },
      () => {
        if (this.state.ministerialAssistanceGrants) {
          const reverted = { ...this.state.ministerialAssistanceGrants };
          delete reverted[grantKey];
          this.state.ministerialAssistanceGrants = reverted;
        }
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog.id);
        }
      }
    );
    return { success: true, grant: newGrant };
  }

  public revokeMinisterialAssistanceGrant(grantId: string): { success: boolean; error?: string } {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };

    const grant = this.state.ministerialAssistanceGrants?.[grantId];
    if (!grant) {
      return { success: false, error: 'سجل المساعدة غير موجود.' };
    }

    const updated = { ...this.state.ministerialAssistanceGrants };
    delete updated[grantId];
    this.state.ministerialAssistanceGrants = updated;

    const studentName = this.state.students.find((s) => s.id === grant.studentId)?.name || grant.studentId;
    const subjectName = this.state.subjects.find((s) => s.id === grant.subjectId)?.name || grant.subjectId;
    const className = this.state.classes.find((c) => c.id === grant.classId)?.name || grant.classId;
    const actLog = this.appendActivityLog({
      actionType: 'delete',
      sectionKey: 'ministerial_eligibility',
      entityType: 'ministerial_grant',
      entityId: grantId,
      entityName: `${studentName} — ${subjectName}`,
      description: `إلغاء درجة المساعدة الوزارية (-${grant.marksApplied}) للطالب "${studentName}" في مادة "${subjectName}"`,
      changes: [
        { field: 'marksApplied', label: 'الدرجات الممنوحة', oldValue: grant.marksApplied, newValue: 'تم الإلغاء' },
      ],
      metadata: { studentName, subjectName, className },
    });

    this.notifyQueued(
      { type: 'settings', keys: ['ministerial_assistance_grants'], activityLog: actLog || undefined },
      () => {
        this.state.ministerialAssistanceGrants = {
          ...(this.state.ministerialAssistanceGrants || {}),
          [grantId]: grant,
        };
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog.id);
        }
      }
    );
    return { success: true };
  }

  public getDecisionSettings(ay: string) { return this.state.decisionSettings?.[ay] || { academicYearId: ay, maxFailedSubjectsAllowed: 4, primaryAssistanceMarks: 10, secondRoundAdditionalAssistanceMarks: 0, notes: 'إعدادات القرار الوزاري', updatedAt: new Date().toISOString() }; }
  public saveDecisionSettings(s: AcademicYearDecisionSettings) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };
    if (!this.state.decisionSettings) this.state.decisionSettings = {};
    const prev = this.state.decisionSettings[s.academicYearId];
    const nextRecord = { ...s, updatedAt: new Date().toISOString() };
    const yearName = this.state.academicYears.find((y) => y.id === s.academicYearId)?.name || s.academicYearId;
    const changes = diffObjectFields(prev, nextRecord, [
      { field: 'maxFailedSubjectsAllowed', label: 'الحد الأقصى لمواد الرسوب' },
      { field: 'primaryAssistanceMarks', label: 'درجات القرار الأساسية' },
      { field: 'secondRoundAdditionalAssistanceMarks', label: 'الدرجات الإضافية للدور الثاني' },
      { field: 'notes', label: 'ملاحظات' },
    ]);
    this.state.decisionSettings[s.academicYearId] = nextRecord;
    let actLog: SystemActivityLog | null = null;
    if (!prev || changes.length > 0) {
      actLog = this.appendActivityLog({
        actionType: prev ? 'update' : 'create',
        sectionKey: 'decision_marks',
        entityType: 'decision_settings',
        entityId: s.academicYearId,
        entityName: `إعدادات درجات القرار — ${yearName}`,
        description: `${prev ? 'تعديل' : 'تهيئة'} إعدادات درجات القرار للعام الدراسي ${yearName}`,
        changes,
        metadata: { academicYearName: yearName },
      });
    }
    this.notifyQueued(
      { type: 'decision_settings', data: nextRecord, activityLog: actLog || undefined },
      () => {
        if (prev) {
          this.state.decisionSettings![s.academicYearId] = prev;
        } else {
          delete this.state.decisionSettings![s.academicYearId];
        }
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
  }
  
  public getDecisionGrants(): Record<string, DecisionGrantRecord> { return this.state.decisionGrants || {}; }
  public getDecisionGrant(ay: string, cl: string, sec: string, st: string, sub: string, rd: string) { return this.getDecisionGrants()[buildDecisionKey(ay, cl, sec, st, sub, rd)]; }
  public getStudentDecisionGrants(st: string, ay: string, rd?: string) { return Object.values(this.getDecisionGrants()).filter(g => g.studentId === st && g.academicYearId === ay && (!rd || g.round === rd)); }
  public getStudentDecisionBalance(st: string, ay: string, rd: string) {
    const s = this.getDecisionSettings(ay); const r1g = this.getStudentDecisionGrants(st, ay, 'round1'); const pUsed = r1g.reduce((sum, g) => sum + g.appliedMarks, 0); const pPool = s.primaryAssistanceMarks; const pRem = Math.max(0, pPool - pUsed);
    const r2a = s.secondRoundAdditionalAssistanceMarks || 0; const r2p = pRem + r2a; const r2g = this.getStudentDecisionGrants(st, ay, 'round2'); const r2u = r2g.reduce((sum, g) => sum + g.appliedMarks, 0); const r2r = Math.max(0, r2p - r2u);
    return rd === 'round1' ? { totalPool: pPool, usedMarks: pUsed, remainingMarks: pRem, primaryPool: pPool, primaryUsed: pUsed, primaryRemaining: pRem, secondRoundAdditional: r2a } : { totalPool: r2p, usedMarks: r2u, remainingMarks: r2r, primaryPool: pPool, primaryUsed: pUsed, primaryRemaining: pRem, secondRoundAdditional: r2a };
  }

  public grantDecision(p: any): { success: boolean; grant?: DecisionGrantRecord; error?: string } {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };

    const key = buildDecisionKey(p.academicYearId, p.classId, p.sectionId, p.studentId, p.subjectId, p.round);
    if (this.state.decisionGrants?.[key]) return { success: false, error: 'ممنوح مسبقاً' };
    const grade = this.state.grades[buildGradeKey(p.academicYearId, p.classId, p.sectionId, p.subjectId, p.studentId)];
    if (!grade) return { success: false, error: 'لا يوجد درجات' };
    const sub = this.state.subjects.find(s => s.id === p.subjectId); if (!sub) return { success: false, error: 'المادة غير موجودة' };
    const score = p.round === 'round1' ? calculateFinalScore(grade.termYearlyScore!, grade.finalExamScore!, this.state.settings.roundingRule) : calculateSecondRoundFinalScore(grade.termYearlyScore!, grade.secondRoundScore!, this.state.settings.roundingRule);
    if (score === null || score >= sub.passScore) return { success: false, error: 'لا حاجة للقرار' };
    const needed = sub.passScore - score; const bal = this.getStudentDecisionBalance(p.studentId, p.academicYearId, p.round);
    if (bal.remainingMarks < needed) return { success: false, error: 'رصيد غير كافٍ' };
    const newGrant: DecisionGrantRecord = { id: key, ...p, originalScore: score, appliedMarks: needed, finalScoreAfterDecision: sub.passScore, requiredPassScore: sub.passScore, grantedAt: new Date().toISOString() };
    this.state.decisionGrants = { ...this.state.decisionGrants, [key]: newGrant };

    const studentName = this.state.students.find((s) => s.id === p.studentId)?.name || p.studentId;
    const roundAr = p.round === 'round2' ? 'الدور الثاني' : 'الدور الأول';
    const actLog = this.appendActivityLog({
      actionType: 'create',
      sectionKey: 'decision_marks',
      entityType: 'decision_grant',
      entityId: key,
      entityName: `${studentName} — ${sub.name}`,
      description: `منح درجة قرار (+${needed}) للطالب "${studentName}" في مادة "${sub.name}" (${roundAr}) لتصبح الدرجة ${sub.passScore}`,
      changes: [
        { field: 'round', label: 'الدور', oldValue: 'غير ممنوح', newValue: roundAr },
        { field: 'appliedMarks', label: 'مقدار القرار الممنوح', oldValue: 0, newValue: needed },
        { field: 'score', label: 'الدرجة النهائية', oldValue: score, newValue: sub.passScore },
      ],
      metadata: { studentName, subjectName: sub.name },
    });

    this.notifyQueued(
      { type: 'decision_grant_upsert', data: newGrant, activityLog: actLog || undefined },
      () => {
        if (this.state.decisionGrants) {
          const reverted = { ...this.state.decisionGrants };
          delete reverted[key];
          this.state.decisionGrants = reverted;
        }
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog.id);
        }
      }
    );
    return { success: true, grant: newGrant };
  }

  public revokeDecision(ay: string, cl: string, sec: string, st: string, sub: string, rd: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error, error: perm.error };

    const key = buildDecisionKey(ay, cl, sec, st, sub, rd);
    const existing = this.state.decisionGrants?.[key];
    if (!existing) return { success: false, message: 'القرار غير موجود' };
    if (this.state.decisionGrants) delete this.state.decisionGrants[key];

    const studentName = this.state.students.find((s) => s.id === st)?.name || st;
    const subjectName = this.state.subjects.find((s) => s.id === sub)?.name || sub;
    const roundAr = rd === 'round2' ? 'الدور الثاني' : 'الدور الأول';
    const actLog = this.appendActivityLog({
      actionType: 'delete',
      sectionKey: 'decision_marks',
      entityType: 'decision_grant',
      entityId: key,
      entityName: `${studentName} — ${subjectName}`,
      description: `إلغاء درجة القرار (-${existing.appliedMarks}) للطالب "${studentName}" في مادة "${subjectName}" (${roundAr})`,
      changes: [
        { field: 'appliedMarks', label: 'الدرجة الممنوحة', oldValue: existing.appliedMarks, newValue: 'تم الإلغاء' },
        { field: 'score', label: 'الدرجة', oldValue: existing.finalScoreAfterDecision, newValue: existing.originalScore },
      ],
      metadata: { studentName, subjectName },
    });

    this.notifyQueued(
      { type: 'decision_grants_delete', ids: [key], activityLog: actLog || undefined },
      () => {
        this.state.decisionGrants = {
          ...(this.state.decisionGrants || {}),
          [key]: existing,
        };
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog.id);
        }
      }
    );
    return { success: true, message: 'تم الإلغاء' };
  }

  public revalidateStudentDecisionGrants(
    st: string,
    ay: string,
    options?: { skipPersist?: boolean }
  ): string[] {
    if (!this.state.decisionGrants) return [];
    const removedGrants: DecisionGrantRecord[] = [];
    Object.values(this.state.decisionGrants).forEach(g => {
      if (g.studentId === st && g.academicYearId === ay) {
        const grade = this.state.grades[buildGradeKey(ay, g.classId, g.sectionId, g.subjectId, st)];
        const score = g.round === 'round1' ? calculateFinalScore(grade?.termYearlyScore || 0, grade?.finalExamScore || 0, this.state.settings.roundingRule) : calculateSecondRoundFinalScore(grade?.termYearlyScore || 0, grade?.secondRoundScore || 0, this.state.settings.roundingRule);
        const pass = this.state.subjects.find(s => s.id === g.subjectId)?.passScore || 50;
        if (score === null || score >= pass) {
          removedGrants.push(g);
          delete this.state.decisionGrants![g.id];
        }
      }
    });
    const removedIds = removedGrants.map(g => g.id);
    if (removedIds.length > 0 && !options?.skipPersist) {
      this.notifyQueued(
        { type: 'decision_grants_delete', ids: removedIds },
        () => {
          if (!this.state.decisionGrants) this.state.decisionGrants = {};
          for (const g of removedGrants) {
            this.state.decisionGrants[g.id] = g;
          }
        }
      );
    }
    return removedIds;
  }

  public addStudent(s: any, options?: { skipActivityLog?: boolean }) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };

    const cleanName = typeof s.name === 'string' ? s.name.trim() : '';
    if (!cleanName) {
      return { success: false, error: 'اسم الطالب مطلوب' };
    }

    const id = s.id || `stu-${Date.now()}-${nextEntitySeq++}-${Math.floor(Math.random() * 1000)}`;
    // Student IDs are primary identities. Reject duplicate IDs before mutating
    // the in-memory state so React lists cannot receive duplicate student rows.
    if (this.state.students.some((student) => student.id === id)) {
      return { success: false, error: 'معرّف الطالب موجود مسبقاً، لم تتم إضافة سجل مكرر.' };
    }
    const reg = s.registrationNumber ? String(s.registrationNumber).trim() : undefined;
    const phone = s.fatherPhone ? String(s.fatherPhone).trim() : undefined;
    const bDate = s.birthDate ? String(s.birthDate).trim() : undefined;
    const sec = s.sectionId ? String(s.sectionId).trim() : '';
    const status: StudentStatus = s.status === 'affiliated' ? 'affiliated' : 'regular';
    const res: Student = {
      ...s,
      name: cleanName,
      id,
      status,
      seatNumber: s.seatNumber || (this.state.students.length + 1),
      registrationNumber: reg || undefined,
      fatherPhone: phone || undefined,
      birthDate: bDate || undefined,
      sectionId: sec,
    };
    this.state.students.push(res);

    let actLog: SystemActivityLog | null = null;
    if (!options?.skipActivityLog) {
      const className = this.state.classes.find((c) => c.id === res.classId)?.name || res.classId || '';
      const sectionName = sec ? (this.state.sections.find((x) => x.id === sec)?.name || sec) : '';
      const academicYearName = this.state.academicYears.find((y) => y.id === res.academicYearId)?.name || '';
      actLog = this.appendActivityLog({
        actionType: 'create',
        sectionKey: 'students',
        entityType: 'student',
        entityId: res.id,
        entityName: res.name,
        description: `إضافة الطالب "${res.name}" إلى صف "${className}"${sectionName ? ` (شعبة ${sectionName})` : ''}`,
        changes: [
          { field: 'name', label: 'اسم الطالب', oldValue: 'غير مسجل', newValue: res.name },
          { field: 'classId', label: 'الصف الدراسي', oldValue: 'غير محدد', newValue: className },
          { field: 'sectionId', label: 'الشعبة', oldValue: 'غير محدد', newValue: sectionName || 'بدون شعبة' },
          { field: 'status', label: 'حالة الدوام', oldValue: 'غير محدد', newValue: res.status === 'affiliated' ? 'انتساب' : 'منتظم' },
          ...(res.registrationNumber ? [{ field: 'registrationNumber', label: 'رقم القيد', oldValue: 'غير محدد', newValue: res.registrationNumber }] : []),
        ],
        metadata: {
          studentName: res.name,
          className: className || undefined,
          sectionName: sectionName || undefined,
          academicYearName: academicYearName || undefined,
        },
      });
    }

    if (!options?.skipActivityLog) {
      this.notifyQueued(
        { type: 'student_upsert', data: res, activityLog: actLog || undefined },
        () => {
          this.state.students = this.state.students.filter((st) => st.id !== res.id);
          if (actLog) {
            this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
          }
        }
      );
    }
    return res;
  }
  public updateStudent(s: Student) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };

    const existing = this.state.students.find((x) => x.id === s.id);
    if (!existing) {
      return { success: false, error: 'الطالب غير موجود' };
    }

    const reg = s.registrationNumber ? String(s.registrationNumber).trim() : undefined;
    const phone = s.fatherPhone ? String(s.fatherPhone).trim() : undefined;
    const bDate = s.birthDate ? String(s.birthDate).trim() : undefined;
    const sec = s.sectionId ? String(s.sectionId).trim() : '';
    const status: StudentStatus = s.status === 'affiliated' ? 'affiliated' : 'regular';
    const cleanStudent: Student = {
      ...s,
      name: typeof s.name === 'string' ? s.name.trim() : existing.name,
      status,
      registrationNumber: reg || undefined,
      fatherPhone: phone || undefined,
      birthDate: bDate || undefined,
      sectionId: sec,
    };

    const classLookup = (cid?: string) => this.state.classes.find((c) => c.id === cid)?.name || cid || 'غير محدد';
    const secLookup = (sid?: string) => (sid ? this.state.sections.find((x) => x.id === sid)?.name || sid : 'بدون شعبة');
    const yearLookup = (yid?: string) => this.state.academicYears.find((y) => y.id === yid)?.name || yid || 'غير محدد';
    const subjectLookup = (ids?: string[]) =>
      Array.isArray(ids) && ids.length > 0
        ? ids.map((id) => this.state.subjects.find((sub) => sub.id === id)?.name || id).join('، ')
        : 'لا يوجد';

    const changes = diffObjectFields(existing, cleanStudent, [
      { field: 'name', label: 'اسم الطالب' },
      { field: 'registrationNumber', label: 'رقم القيد' },
      { field: 'seatNumber', label: 'الرقم الامتحاني' },
      { field: 'academicYearId', label: 'العام الدراسي', format: (v) => yearLookup(v) },
      { field: 'classId', label: 'الصف الدراسي', format: (v) => classLookup(v) },
      { field: 'sectionId', label: 'الشعبة', format: (v) => secLookup(v) },
      { field: 'gender', label: 'الجنس', format: (v) => (v === 'female' ? 'أنثى' : 'ذكر') },
      { field: 'status', label: 'حالة الدوام', format: (v) => (v === 'affiliated' ? 'انتساب' : 'منتظم') },
      { field: 'fatherPhone', label: 'هاتف ولي الأمر' },
      { field: 'birthDate', label: 'تاريخ التولد' },
      { field: 'isGeneralExempt', label: 'الإعفاء العام' },
      { field: 'individualExemptions', label: 'مواد الإعفاء الفردي', format: (v) => subjectLookup(v) },
      { field: 'notes', label: 'ملاحظات' },
    ]);

    this.state.students = this.state.students.map(x => x.id === s.id ? cleanStudent : x);
    let actLog: SystemActivityLog | null = null;
    if (changes.length > 0) {
      actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'students',
        entityType: 'student',
        entityId: cleanStudent.id,
        entityName: cleanStudent.name,
        description: `تعديل بيانات الطالب "${cleanStudent.name}" (${changes.map((c) => c.label).join('، ')})`,
        changes,
        metadata: {
          studentName: cleanStudent.name,
          className: classLookup(cleanStudent.classId),
          sectionName: cleanStudent.sectionId ? secLookup(cleanStudent.sectionId) : undefined,
        },
      });
    }
    this.notifyQueued(
      { type: 'student_upsert', data: cleanStudent, activityLog: actLog || undefined },
      () => {
        this.state.students = this.state.students.map((x) => (x.id === s.id ? existing : x));
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true };
  }
  public async deleteStudent(id: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };

    const targetStudent = this.state.students.find((s) => s.id === id);
    if (!targetStudent) {
      return { success: false, error: 'الطالب غير موجود' };
    }

    const className = this.state.classes.find((c) => c.id === targetStudent.classId)?.name || targetStudent.classId || '';
    const sectionName = targetStudent.sectionId
      ? (this.state.sections.find((s) => s.id === targetStudent.sectionId)?.name || targetStudent.sectionId)
      : '';
    const academicYearName = this.state.academicYears.find((y) => y.id === targetStudent.academicYearId)?.name || '';
    const linkedGradesCount = Object.values(this.state.grades).filter((g) => g.studentId === id).length;

    const prevState = { 
      students: [...this.state.students], 
      grades: { ...this.state.grades },
      decisionGrants: { ...(this.state.decisionGrants || {}) },
      ministerialAssistanceGrants: { ...(this.state.ministerialAssistanceGrants || {}) },
      activityLogs: [...(this.state.activityLogs || [])],
    };

    try {
      // 1. Memory update: remove student
      this.state.students = this.state.students.filter(s => s.id !== id);
      
      // 2. Memory update: remove linked grades
      const remainingGrades: Record<string, GradeRecord> = {};
      Object.entries(this.state.grades).forEach(([k, g]) => { 
        if (g.studentId !== id) remainingGrades[k] = g; 
      });
      this.state.grades = remainingGrades;

      // 3. Memory update: remove linked decision grants
      const remainingGrants: Record<string, DecisionGrantRecord> = {};
      if (this.state.decisionGrants) {
        Object.entries(this.state.decisionGrants).forEach(([k, g]) => {
          if (g.studentId !== id) remainingGrants[k] = g;
        });
        this.state.decisionGrants = remainingGrants;
      }

      // 4. Memory update: remove linked ministerial assistance grants
      if (this.state.ministerialAssistanceGrants) {
        const remainingMinGrants: Record<string, MinisterialAssistanceGrant> = {};
        Object.entries(this.state.ministerialAssistanceGrants).forEach(([k, g]) => {
          if (g.studentId !== id) remainingMinGrants[k] = g;
        });
        this.state.ministerialAssistanceGrants = remainingMinGrants;
      }

      const log = this.appendActivityLog({
        actionType: 'delete',
        sectionKey: 'students',
        entityType: 'student',
        entityId: targetStudent.id,
        entityName: targetStudent.name,
        description: `حذف الطالب "${targetStudent.name}" من صف "${className}"${linkedGradesCount > 0 ? ` مع ${linkedGradesCount} سجل درجات مرتبط` : ''}`,
        changes: [
          { field: 'name', label: 'اسم الطالب', oldValue: targetStudent.name, newValue: 'محذوف' },
          { field: 'classId', label: 'الصف الدراسي', oldValue: className, newValue: 'محذوف' },
          ...(sectionName ? [{ field: 'sectionId', label: 'الشعبة', oldValue: sectionName, newValue: 'محذوف' }] : []),
          ...(targetStudent.registrationNumber ? [{ field: 'registrationNumber', label: 'رقم القيد', oldValue: targetStudent.registrationNumber, newValue: 'محذوف' }] : []),
          { field: 'linkedGrades', label: 'سجلات الدرجات المحذوفة', oldValue: linkedGradesCount, newValue: 0 },
        ],
        metadata: {
          studentName: targetStudent.name,
          className: className || undefined,
          sectionName: sectionName || undefined,
          academicYearName: academicYearName || undefined,
        },
      });

      await this.notify({
        type: 'student_delete_cascade',
        studentId: id,
        activityLog: log || undefined,
      });

      return { success: true };
    } catch (error) {
      // Rollback memory state on failure
      this.state.students = prevState.students;
      this.state.grades = prevState.grades;
      this.state.decisionGrants = prevState.decisionGrants;
      this.state.ministerialAssistanceGrants = prevState.ministerialAssistanceGrants;
      this.state.activityLogs = prevState.activityLogs;
      this.notifyListenersOnly();
      console.error('Failed to delete student:', error);
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'فشل حذف الطالب من قاعدة البيانات' 
      };
    }
  }

  public async deleteStudentsBatch(
    ids: string[]
  ): Promise<{ success: boolean; deletedCount: number; error?: string }> {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, deletedCount: 0, error: perm.error };

    if (!Array.isArray(ids) || ids.length === 0) {
      return { success: false, deletedCount: 0, error: 'لم يتم تحديد أي طالب للحذف.' };
    }

    const uniqueRequestedIds = Array.from(
      new Set(ids.map((id) => (typeof id === 'string' ? id.trim() : '')).filter(Boolean))
    );
    if (uniqueRequestedIds.length === 0) {
      return { success: false, deletedCount: 0, error: 'معرّفات الطلبة المحددين غير صالحة.' };
    }

    const targetIdSet = new Set(uniqueRequestedIds);
    const targetStudents = this.state.students.filter((s) => targetIdSet.has(s.id));
    if (targetStudents.length === 0) {
      return { success: false, deletedCount: 0, error: 'الطلبة المحددون غير موجودين في قاعدة البيانات.' };
    }

    const validTargetIdSet = new Set(targetStudents.map((s) => s.id));
    const validTargetIds = targetStudents.map((s) => s.id);

    const prevState = {
      students: [...this.state.students],
      grades: { ...this.state.grades },
      decisionGrants: this.state.decisionGrants ? { ...this.state.decisionGrants } : undefined,
      ministerialAssistanceGrants: this.state.ministerialAssistanceGrants
        ? { ...this.state.ministerialAssistanceGrants }
        : undefined,
      activityLogs: [...(this.state.activityLogs || [])],
    };

    try {
      // 1. Memory update in a single pass for ONLY the selected students
      this.state.students = this.state.students.filter((s) => !validTargetIdSet.has(s.id));

      let linkedGradesCount = 0;
      const remainingGrades: Record<string, GradeRecord> = {};
      for (const [k, g] of Object.entries(this.state.grades)) {
        if (validTargetIdSet.has(g.studentId)) {
          linkedGradesCount++;
        } else {
          remainingGrades[k] = g;
        }
      }
      this.state.grades = remainingGrades;

      if (this.state.decisionGrants) {
        const remainingGrants: Record<string, DecisionGrantRecord> = {};
        for (const [k, g] of Object.entries(this.state.decisionGrants)) {
          if (!validTargetIdSet.has(g.studentId)) {
            remainingGrants[k] = g;
          }
        }
        this.state.decisionGrants = remainingGrants;
      }

      if (this.state.ministerialAssistanceGrants) {
        const remainingMinGrants: Record<string, MinisterialAssistanceGrant> = {};
        for (const [k, g] of Object.entries(this.state.ministerialAssistanceGrants)) {
          if (!validTargetIdSet.has(g.studentId)) {
            remainingMinGrants[k] = g;
          }
        }
        this.state.ministerialAssistanceGrants = remainingMinGrants;
      }

      // 2. Build ONE compact batch activity log instead of N separate logs
      const sampleNames = targetStudents.slice(0, 5).map((st) => st.name).join('، ');
      const extraSuffix = targetStudents.length > 5 ? ` و${targetStudents.length - 5} آخرين` : '';
      const firstClass = this.state.classes.find((c) => c.id === targetStudents[0].classId)?.name;

      const log = this.appendActivityLog({
        actionType: 'delete',
        sectionKey: 'students',
        entityType: 'student_batch',
        entityId: `bulk-del-${Date.now()}`,
        entityName: `حذف جماعي لـ ${targetStudents.length} طالب`,
        description: `حذف جماعي لـ ${targetStudents.length} طالب (${sampleNames}${extraSuffix})${
          linkedGradesCount > 0 ? ` مع ${linkedGradesCount} سجل درجات مرتبط` : ''
        }`,
        changes: [
          { field: 'batchCount', label: 'عدد الطلبة المحذوفين', oldValue: targetStudents.length, newValue: 0 },
          { field: 'linkedGrades', label: 'سجلات الدرجات المحذوفة', oldValue: linkedGradesCount, newValue: 0 },
        ],
        metadata: {
          batchCount: targetStudents.length,
          className: firstClass || undefined,
        },
      });

      // 3. Persist atomically ONCE — await full completion before returning success
      await this.notify({
        type: 'student_delete_batch',
        studentIds: validTargetIds,
        activityLog: log || undefined,
      });

      return { success: true, deletedCount: targetStudents.length };
    } catch (error) {
      // Full atomic rollback of memory state on ANY persistence failure
      this.state.students = prevState.students;
      this.state.grades = prevState.grades;
      this.state.decisionGrants = prevState.decisionGrants;
      this.state.ministerialAssistanceGrants = prevState.ministerialAssistanceGrants;
      this.state.activityLogs = prevState.activityLogs;
      this.notifyListenersOnly();
      console.error('Failed to bulk delete students:', error);
      return {
        success: false,
        deletedCount: 0,
        error:
          error instanceof Error
            ? error.message
            : 'فشل تنفيذ الحذف الجماعي للطلبة؛ تم التراجع عن العملية دون حذف جزئي.',
      };
    }
  }
  public isRegistrationNumberTaken(n?: string, id?: string, ay?: string): { isTaken: boolean; existingStudent?: Student } {
    const clean = (n || '').trim();
    if (!clean) return { isTaken: false };
    const s = this.state.students.find(x => x.registrationNumber && x.registrationNumber.trim() === clean && x.id !== id && (!ay || x.academicYearId === ay));
    return { isTaken: !!s, existingStudent: s };
  }
  public transferStudent(id: string, cl: string, sec: string, options?: { isCorrection?: boolean }) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error, message: perm.error };

    const s = this.state.students.find(x => x.id === id);
    if (!s) return { success: false, error: 'الطالب غير موجود', message: 'الطالب غير موجود' };

    const oldClassId = s.classId;
    const oldSectionId = (s.sectionId || '').trim();
    const newSectionId = (sec || '').trim();

    if (oldClassId === cl && oldSectionId === newSectionId) {
      return { success: true, message: 'لم يتغير الصف أو الشعبة' };
    }

    const oldClassName = this.state.classes.find((c) => c.id === oldClassId)?.name || oldClassId;
    const newClassName = this.state.classes.find((c) => c.id === cl)?.name || cl;
    const oldSecName = oldSectionId ? (this.state.sections.find((x) => x.id === oldSectionId)?.name || oldSectionId) : 'بدون شعبة';
    const newSecName = newSectionId ? (this.state.sections.find((x) => x.id === newSectionId)?.name || newSectionId) : 'بدون شعبة';

    const prevGrades = options?.isCorrection && oldClassId !== cl ? { ...this.state.grades } : null;
    const updatedGradesList: GradeRecord[] = [];
    const deletedGradeIds: string[] = [];

    s.classId = cl;
    s.sectionId = newSectionId;

    if (options?.isCorrection && oldClassId !== cl) {
      const updatedGrades: Record<string, GradeRecord> = {};
      Object.entries(this.state.grades).forEach(([k, g]) => {
        if (g.studentId === id && g.classId === oldClassId && g.academicYearId === s.academicYearId) {
          const newKey = buildGradeKey(g.academicYearId, cl, newSectionId, g.subjectId, id);
          const migrated: GradeRecord = {
            ...g,
            id: newKey,
            classId: cl,
            sectionId: newSectionId
          };
          updatedGrades[newKey] = migrated;
          updatedGradesList.push(migrated);
          if (newKey !== k) {
            deletedGradeIds.push(k);
          }
        } else {
          updatedGrades[k] = g;
        }
      });
      this.state.grades = updatedGrades;
    }

    const changes: ActivityChangeField[] = [];
    if (oldClassId !== cl) {
      changes.push({ field: 'classId', label: 'الصف الدراسي', oldValue: oldClassName, newValue: newClassName });
    }
    if (oldSectionId !== newSectionId) {
      changes.push({ field: 'sectionId', label: 'الشعبة', oldValue: oldSecName, newValue: newSecName });
    }

    const actLog = this.appendActivityLog({
      actionType: 'update',
      sectionKey: 'students',
      entityType: 'student_transfer',
      entityId: s.id,
      entityName: s.name,
      description: options?.isCorrection
        ? `تصحيح صف/شعبة الطالب "${s.name}" إلى "${newClassName}" (${newSecName})`
        : `نقل الطالب "${s.name}" إلى "${newClassName}" (${newSecName})`,
      changes,
      metadata: { studentName: s.name, className: newClassName, sectionName: newSecName },
    });

    this.notifyQueued(
      {
        type: 'student_transfer',
        student: { ...s },
        updatedGrades: updatedGradesList.length > 0 ? updatedGradesList : undefined,
        deletedGradeIds: deletedGradeIds.length > 0 ? deletedGradeIds : undefined,
        activityLog: actLog || undefined,
      },
      () => {
        s.classId = oldClassId;
        s.sectionId = oldSectionId;
        if (prevGrades) {
          this.state.grades = prevGrades;
        }
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true, message: 'تم النقل بنجاح' };
  }

  public addStudentsBatch(list: any[]) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { addedCount: 0, rejectedCount: list?.length || 0, errors: [perm.error || 'غير مصرح'] };
    if (!Array.isArray(list) || list.length === 0) return { addedCount: 0, rejectedCount: 0, errors: [] };

    const addedStudents: Student[] = [];
    const errors: string[] = [];
    const now = Date.now();
    const seenStudentIds = new Set(this.state.students.map((student) => student.id));

    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const cleanName = (s.name || '').trim();
      if (!cleanName) {
        errors.push('اسم الطالب مفقود');
        continue;
      }
      const requestedId = typeof s.id === 'string' && s.id.trim()
        ? s.id.trim()
        : `stu-${now}-${i}-${Math.floor(Math.random() * 1000)}`;
      if (seenStudentIds.has(requestedId)) {
        errors.push(`معرّف الطالب مكرر أو موجود مسبقاً: ${requestedId}`);
        continue;
      }
      seenStudentIds.add(requestedId);
      const student: Student = {
        id: requestedId,
        name: cleanName,
        registrationNumber: s.registrationNumber !== undefined && s.registrationNumber !== null ? String(s.registrationNumber) : undefined,
        fatherPhone: s.fatherPhone ?? undefined,
        birthDate: s.birthDate ? String(s.birthDate).trim() : undefined,
        seatNumber: s.seatNumber !== undefined && s.seatNumber !== null ? Number(s.seatNumber) : 0,
        academicYearId: s.academicYearId || '',
        classId: s.classId || '',
        sectionId: s.sectionId || '',
        gender: s.gender === 'female' ? 'female' : 'male',
        notes: s.notes || undefined,
        status: s.status || 'regular',
        isGeneralExempt: Boolean(s.isGeneralExempt),
        individualExemptions: Array.isArray(s.individualExemptions) ? s.individualExemptions : [],
      };
      addedStudents.push(student);
    }

    if (addedStudents.length > 0) {
      this.state.students.push(...addedStudents);
      const sampleNames = addedStudents.slice(0, 5).map((st) => st.name).join('، ');
      const extraSuffix = addedStudents.length > 5 ? ` و${addedStudents.length - 5} آخرين` : '';
      const firstClass = this.state.classes.find((c) => c.id === addedStudents[0].classId)?.name;
      const actLog = this.appendActivityLog({
        actionType: 'create',
        sectionKey: 'students',
        entityType: 'student_batch',
        entityId: `batch-${Date.now()}`,
        entityName: `استيراد دفعة طلاب (${addedStudents.length} طالب)`,
        description: `إضافة ${addedStudents.length} طالب دفعة واحدة (${sampleNames}${extraSuffix})`,
        changes: [
          { field: 'batchCount', label: 'عدد الطلاب المضافين', oldValue: 0, newValue: addedStudents.length },
          { field: 'studentsList', label: 'أسماء الطلبة (عينة)', oldValue: 'غير مسجل', newValue: `${sampleNames}${extraSuffix}` },
        ],
        metadata: { batchCount: addedStudents.length, className: firstClass },
      });
      const addedIds = new Set(addedStudents.map((st) => st.id));
      this.notifyQueued(
        { type: 'students_batch', data: addedStudents, activityLog: actLog || undefined },
        () => {
          this.state.students = this.state.students.filter((st) => !addedIds.has(st.id));
          if (actLog) {
            this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
          }
        }
      );
    }

    return { addedCount: addedStudents.length, rejectedCount: errors.length, errors };
  }

  public async executeStudentImportTransactionBatch(params: {
    academicYearId: string;
    academicYearName: string;
    newStudents: Student[];
    updates: Array<{
      studentId: string;
      studentName: string;
      className: string;
      sectionName: string;
      academicYearId: string;
      fields: Partial<Pick<Student, 'name' | 'registrationNumber' | 'fatherPhone' | 'birthDate'>>;
      changes: Array<{
        field: 'name' | 'registrationNumber' | 'fatherPhone' | 'birthDate';
        label: string;
        oldValue: string;
        newValue: string;
      }>;
    }>;
    skippedCount: number;
    removedCount: number;
  }): Promise<{
    success: boolean;
    rolledBack: boolean;
    errorMessage?: string;
    academicYearId: string;
    academicYearName: string;
    addedCount: number;
    updatedCount: number;
    skippedCount: number;
    removedCount: number;
    distribution: Array<{
      classId: string;
      className: string;
      sectionId: string;
      sectionName: string;
      addedCount: number;
    }>;
    updatedDetails: Array<{
      studentId: string;
      studentName: string;
      className: string;
      sectionName: string;
      changes: Array<{
        field: 'name' | 'registrationNumber' | 'fatherPhone' | 'birthDate';
        label: string;
        oldValue: string;
        newValue: string;
      }>;
    }>;
  }> {
    const emptyFailure = (errorMessage: string, rolledBack = false) => ({
      success: false,
      rolledBack,
      errorMessage,
      academicYearId: params.academicYearId,
      academicYearName: params.academicYearName,
      addedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      removedCount: params.removedCount,
      distribution: [],
      updatedDetails: [],
    });

    const perm = this.checkWritePermission();
    if (!perm.allowed) {
      return emptyFailure(perm.error || 'ليس لديك صلاحية استيراد أو تعديل الطلبة.');
    }

    if (this.isStudentImportExecuting) {
      return emptyFailure('عملية استيراد أخرى قيد التنفيذ حالياً. يرجى الانتظار حتى اكتمالها.');
    }

    const newStudents = params.newStudents || [];
    const updates = params.updates || [];
    if (newStudents.length === 0 && updates.length === 0) {
      return emptyFailure('لا توجد سجلات للإضافة أو التحديث في هذه الدفعة.');
    }

    this.isStudentImportExecuting = true;

    const prevStudents = this.state.students.map((st) => ({ ...st }));
    const prevActivityLogs = [...(this.state.activityLogs || [])];

    try {
      // Pre-commit uniqueness & integrity checks against live in-memory state
      const liveIds = new Set(this.state.students.map((st) => st.id));
      const liveRegsByYear = new Map<string, Map<string, string>>();
      for (const st of this.state.students) {
        const reg = st.registrationNumber ? st.registrationNumber.trim() : '';
        if (!reg) continue;
        let map = liveRegsByYear.get(st.academicYearId);
        if (!map) {
          map = new Map<string, string>();
          liveRegsByYear.set(st.academicYearId, map);
        }
        map.set(reg, st.id);
      }

      const appliedUpdatedDetails: Array<{
        studentId: string;
        studentName: string;
        className: string;
        sectionName: string;
        changes: typeof updates[number]['changes'];
      }> = [];

      const ipcUpdates: Array<{
        studentId: string;
        academicYearId?: string;
        fields: Partial<Pick<Student, 'name' | 'registrationNumber' | 'fatherPhone' | 'birthDate'>>;
      }> = [];

      // 1. Apply selective updates in memory (without altering id, classId, sectionId, academicYearId, or grades)
      for (const upd of updates) {
        const idx = this.state.students.findIndex((st) => st.id === upd.studentId);
        if (idx === -1) {
          throw new Error(`الطالب المستهدف بالتحديث (${upd.studentName}) غير موجود في قاعدة البيانات.`);
        }
        const current = this.state.students[idx];
        const next: Student = { ...current };
        const cleanFields: Partial<Pick<Student, 'name' | 'registrationNumber' | 'fatherPhone' | 'birthDate'>> = {};

        for (const key of ['name', 'registrationNumber', 'fatherPhone', 'birthDate'] as const) {
          const val = upd.fields[key];
          if (typeof val !== 'string' || !val.trim()) continue;
          const cleanVal = val.trim();
          if (key === 'registrationNumber') {
            let yearRegs = liveRegsByYear.get(current.academicYearId);
            if (!yearRegs) {
              yearRegs = new Map<string, string>();
              liveRegsByYear.set(current.academicYearId, yearRegs);
            }
            const holder = yearRegs.get(cleanVal);
            if (holder && holder !== current.id) {
              throw new Error(`رقم القيد «${cleanVal}» مسجل مسبقاً لطالب آخر في نفس العام الدراسي.`);
            }
            if (current.registrationNumber) {
              yearRegs.delete(current.registrationNumber.trim());
            }
            yearRegs.set(cleanVal, current.id);
          }
          next[key] = cleanVal;
          cleanFields[key] = cleanVal;
        }

        if (Object.keys(cleanFields).length === 0) {
          throw new Error(`لم يتم تحديد أي قيمة غير فارغة لتحديث الطالب (${upd.studentName}).`);
        }

        this.state.students[idx] = next;
        ipcUpdates.push({
          studentId: current.id,
          academicYearId: current.academicYearId,
          fields: cleanFields,
        });
        appliedUpdatedDetails.push({
          studentId: current.id,
          studentName: next.name,
          className: upd.className,
          sectionName: upd.sectionName,
          changes: upd.changes,
        });
      }

      // 2. Apply new student enrollments in memory
      const preparedNewStudents: Student[] = [];
      for (const s of newStudents) {
        if (!s.id || liveIds.has(s.id)) {
          throw new Error(`معرّف الطالب مكرر أو موجود مسبقاً: ${s.id}`);
        }
        liveIds.add(s.id);

        const cleanReg = s.registrationNumber ? String(s.registrationNumber).trim() : '';
        if (cleanReg) {
          let yearRegs = liveRegsByYear.get(s.academicYearId);
          if (!yearRegs) {
            yearRegs = new Map<string, string>();
            liveRegsByYear.set(s.academicYearId, yearRegs);
          }
          if (yearRegs.has(cleanReg)) {
            throw new Error(`رقم القيد «${cleanReg}» مسجل مسبقاً في العام الدراسي المستهدف.`);
          }
          yearRegs.set(cleanReg, s.id);
        }

        const cleanStudent: Student = {
          ...s,
          name: s.name.trim(),
          registrationNumber: cleanReg || undefined,
          fatherPhone: s.fatherPhone ? String(s.fatherPhone).trim() : undefined,
          birthDate: s.birthDate ? String(s.birthDate).trim() : undefined,
          sectionId: s.sectionId || '',
          status: s.status === 'affiliated' ? 'affiliated' : 'regular',
          gender: s.gender === 'female' ? 'female' : 'male',
          isGeneralExempt: Boolean(s.isGeneralExempt),
          individualExemptions: Array.isArray(s.individualExemptions) ? s.individualExemptions : [],
        };
        preparedNewStudents.push(cleanStudent);
        this.state.students.push(cleanStudent);
      }

      // 3. Build single atomic activity log
      const sampleNames = [
        ...preparedNewStudents.slice(0, 4).map((st) => st.name),
        ...appliedUpdatedDetails.slice(0, 2).map((u) => `${u.studentName} (تحديث)`),
      ].join('، ');
      const actLog = this.appendActivityLog({
        actionType: preparedNewStudents.length > 0 ? 'create' : 'update',
        sectionKey: 'students',
        entityType: 'student_import_batch',
        entityId: `import-${Date.now()}`,
        entityName: `استيراد Excel (${preparedNewStudents.length} إضافة · ${appliedUpdatedDetails.length} تحديث)`,
        description: `استيراد طلبة من Excel في العام "${params.academicYearName}": إضافة ${preparedNewStudents.length} طالب، تحديث بيانات ${appliedUpdatedDetails.length} طالب (${sampleNames})`,
        changes: [
          { field: 'addedCount', label: 'الطلبة المضافون', oldValue: 0, newValue: preparedNewStudents.length },
          { field: 'updatedCount', label: 'الطلبة المحدثون', oldValue: 0, newValue: appliedUpdatedDetails.length },
        ],
        metadata: {
          academicYearName: params.academicYearName,
          addedCount: preparedNewStudents.length,
          updatedCount: appliedUpdatedDetails.length,
        },
      });

      // 4. Commit atomically to SQLite / Storage and AWAIT commit before returning!
      await this.notify({
        type: 'student_import_batch',
        newStudents: preparedNewStudents,
        updatedStudents: ipcUpdates,
        activityLog: actLog || undefined,
      });

      // 5. Compute distribution strictly from persisted records
      const classMap = new Map(this.state.classes.map((c) => [c.id, c.name]));
      const sectionMap = new Map(this.state.sections.map((sec) => [sec.id, sec.name]));
      const distMap = new Map<
        string,
        { classId: string; className: string; sectionId: string; sectionName: string; addedCount: number }
      >();

      for (const st of preparedNewStudents) {
        const key = `${st.classId}::${st.sectionId || ''}`;
        const existingDist = distMap.get(key);
        if (existingDist) {
          existingDist.addedCount++;
        } else {
          distMap.set(key, {
            classId: st.classId,
            className: classMap.get(st.classId) || st.classId,
            sectionId: st.sectionId || '',
            sectionName: st.sectionId ? sectionMap.get(st.sectionId) || st.sectionId : 'بدون شعبة',
            addedCount: 1,
          });
        }
      }

      const distribution = Array.from(distMap.values()).sort((a, b) => {
        const cmp = a.className.localeCompare(b.className, 'ar');
        return cmp !== 0 ? cmp : a.sectionName.localeCompare(b.sectionName, 'ar');
      });

      return {
        success: true,
        rolledBack: false,
        academicYearId: params.academicYearId,
        academicYearName: params.academicYearName,
        addedCount: preparedNewStudents.length,
        updatedCount: appliedUpdatedDetails.length,
        skippedCount: params.skippedCount,
        removedCount: params.removedCount,
        distribution,
        updatedDetails: appliedUpdatedDetails,
      };
    } catch (err: any) {
      // Full atomic rollback of in-memory state if validation or SQLite transaction failed
      this.state.students = prevStudents;
      this.state.activityLogs = prevActivityLogs;
      this.notifyListenersOnly();
      const message =
        err instanceof Error ? err.message : 'تعذر تنفيذ معاملة استيراد الطلبة؛ تم التراجع الكامل عن العملية.';
      return emptyFailure(message, true);
    } finally {
      this.isStudentImportExecuting = false;
    }
  }

  public addClass(c: Partial<SchoolClass>) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) {
      return { success: false, error: perm.error, id: '' } as any;
    }
    const id = `cls-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const currentYear = this.state.academicYears.find(y => y.isCurrent) || this.state.academicYears[0];
    const res: SchoolClass = {
      id,
      name: (c.name || '').trim(),
      stage: c.stage || 'إعدادي',
      classType: c.classType === 'final' || c.classType === 'non_final' ? c.classType : undefined,
      order: c.order || (this.state.classes.length + 1),
      academicYearId: c.academicYearId || currentYear?.id || '',
      isArchived: false,
    };
    const yearName = this.state.academicYears.find(y => y.id === res.academicYearId)?.name || '';
    const classTypeLabel = res.classType === 'final' ? 'صف منتهي' : res.classType === 'non_final' ? 'صف غير منتهي' : 'غير محدد';
    this.state.classes.push(res);
    const actLog = this.appendActivityLog({
      actionType: 'create',
      sectionKey: 'classes',
      entityType: 'school_class',
      entityId: res.id,
      entityName: res.name,
      description: `إضافة صف دراسي جديد "${res.name}" (${res.stage} - ${classTypeLabel})`,
      changes: [
        { field: 'name', label: 'اسم الصف', oldValue: null, newValue: res.name },
        { field: 'stage', label: 'المرحلة', oldValue: null, newValue: res.stage },
        { field: 'classType', label: 'نوع الصف', oldValue: null, newValue: classTypeLabel },
      ],
      metadata: {
        className: res.name,
        academicYearName: yearName || undefined,
      },
    });
    this.notifyQueued(
      { type: 'class_upsert', data: res, activityLog: actLog || undefined },
      () => {
        this.state.classes = this.state.classes.filter((cls) => cls.id !== res.id);
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return res;
  }

  public addClassWithSections(
    c: Partial<SchoolClass>,
    sectionNames: string[]
  ): { success: true; schoolClass: SchoolClass; sections: Section[] } | { success: false; error: string } {
    const perm = this.checkWritePermission();
    if (!perm.allowed) {
      return { success: false, error: perm.error || 'غير مصرح بالكتابة' };
    }
    const cleanClassName = (c.name || '').trim();
    if (!cleanClassName) {
      return { success: false, error: 'يرجى إدخال اسم الصف الدراسي.' };
    }

    const now = Date.now();
    const currentYear = this.state.academicYears.find(y => y.isCurrent) || this.state.academicYears[0];
    const newClass: SchoolClass = {
      id: `cls-${now}-${Math.floor(Math.random() * 1000)}`,
      name: cleanClassName,
      stage: c.stage || 'إعدادي',
      classType: c.classType === 'final' || c.classType === 'non_final' ? c.classType : undefined,
      order: c.order || (this.state.classes.length + 1),
      academicYearId: c.academicYearId || currentYear?.id || '',
      isArchived: false,
    };

    const yearName = this.state.academicYears.find(y => y.id === newClass.academicYearId)?.name || '';
    const classTypeLabel = newClass.classType === 'final' ? 'صف منتهي' : newClass.classType === 'non_final' ? 'صف غير منتهي' : 'غير محدد';

    const seenSectionNames = new Set<string>();
    const createdSections: Section[] = [];
    sectionNames.forEach((rawName, idx) => {
      const cleanSec = (rawName || '').trim();
      const key = cleanSec.toLowerCase();
      if (!cleanSec || seenSectionNames.has(key)) return;
      seenSectionNames.add(key);
      createdSections.push({
        id: `sec-${now}-${idx}-${Math.floor(Math.random() * 1000)}`,
        classId: newClass.id,
        name: cleanSec,
      });
    });

    this.state.classes.push(newClass);
    if (createdSections.length > 0) {
      this.state.sections.push(...createdSections);
    }

    const activityLogs: SystemActivityLog[] = [];
    const classLog = this.appendActivityLog({
      actionType: 'create',
      sectionKey: 'classes',
      entityType: 'school_class',
      entityId: newClass.id,
      entityName: newClass.name,
      description: `إضافة صف دراسي جديد "${newClass.name}" (${newClass.stage} - ${classTypeLabel})`,
      changes: [
        { field: 'name', label: 'اسم الصف', oldValue: null, newValue: newClass.name },
        { field: 'stage', label: 'المرحلة', oldValue: null, newValue: newClass.stage },
        { field: 'classType', label: 'نوع الصف', oldValue: null, newValue: classTypeLabel },
      ],
      metadata: {
        className: newClass.name,
        academicYearName: yearName || undefined,
      },
    });
    if (classLog) activityLogs.push(classLog);

    for (const sec of createdSections) {
      const secLog = this.appendActivityLog({
        actionType: 'create',
        sectionKey: 'sections',
        entityType: 'section',
        entityId: sec.id,
        entityName: `${newClass.name} — شعبة ${sec.name}`,
        description: `إضافة الشعبة "${sec.name}" إلى الصف "${newClass.name}"`,
        changes: [
          { field: 'name', label: 'اسم الشعبة', oldValue: null, newValue: sec.name },
          { field: 'classId', label: 'الصف الدراسي', oldValue: null, newValue: newClass.name },
        ],
        metadata: {
          sectionName: sec.name,
          className: newClass.name,
          academicYearName: yearName || undefined,
        },
      });
      if (secLog) activityLogs.push(secLog);
    }

    const addedSectionIds = new Set(createdSections.map((sec) => sec.id));
    const addedLogIds = new Set(activityLogs.map((l) => l.id));
    this.notifyQueued(
      {
        type: 'class_with_sections',
        schoolClass: newClass,
        sections: createdSections,
        activityLogs: activityLogs.length > 0 ? activityLogs : undefined,
      },
      () => {
        this.state.classes = this.state.classes.filter((cls) => cls.id !== newClass.id);
        this.state.sections = this.state.sections.filter((sec) => !addedSectionIds.has(sec.id));
        if (addedLogIds.size > 0) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => !addedLogIds.has(l.id));
        }
      }
    );

    return {
      success: true,
      schoolClass: newClass,
      sections: createdSections,
    };
  }

  public getClassesByAcademicYear(yearId?: string): SchoolClass[] {
    const currentYear = this.state.academicYears.find(y => y.isCurrent) || this.state.academicYears[0];
    const defaultYearId = currentYear?.id || '';
    return filterClassesByAcademicYear(this.state.classes, yearId || defaultYearId, defaultYearId);
  }

  public updateClass(c: SchoolClass) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error };
    const existing = this.state.classes.find(x => x.id === c.id);
    if (!existing) return { success: false, message: 'الصف غير موجود' };
    const classTypeFormat = (v: unknown) =>
      v === 'final' ? 'صف منتهي' : v === 'non_final' ? 'صف غير منتهي' : 'غير محدد';
    const changes = diffObjectFields(existing, c, [
      { field: 'name', label: 'اسم الصف' },
      { field: 'stage', label: 'المرحلة' },
      { field: 'classType', label: 'نوع الصف', format: classTypeFormat },
      { field: 'isArchived', label: 'الأرشفة' },
    ]);
    this.state.classes = this.state.classes.map(x => x.id === c.id ? c : x);
    let actLog: SystemActivityLog | null = null;
    if (changes.length > 0) {
      const yearName = this.state.academicYears.find(y => y.id === c.academicYearId)?.name || '';
      actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'classes',
        entityType: 'school_class',
        entityId: c.id,
        entityName: c.name,
        description: `تعديل بيانات الصف الدراسي "${c.name}" (${changes.map(ch => ch.label).join('، ')})`,
        changes,
        metadata: {
          className: c.name,
          academicYearName: yearName || undefined,
        },
      });
    }
    this.notifyQueued(
      { type: 'class_upsert', data: c, activityLog: actLog || undefined },
      () => {
        this.state.classes = this.state.classes.map((x) => (x.id === c.id ? existing : x));
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true, message: 'تم التعديل' };
  }

  public archiveClass(classId: string, isArchived: boolean = true) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error, message: perm.error };
    const cls = this.state.classes.find(c => c.id === classId);
    if (cls) {
      const wasArchived = !!cls.isArchived;
      if (wasArchived === !!isArchived) {
        return { success: true, message: isArchived ? 'الصف مؤرشف بالفعل' : 'الصف مفعل بالفعل' };
      }
      cls.isArchived = isArchived;
      const yearName = this.state.academicYears.find(y => y.id === cls.academicYearId)?.name || '';
      const actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'classes',
        entityType: 'school_class',
        entityId: cls.id,
        entityName: cls.name,
        description: isArchived ? `أرشفة وإغلاق الصف الدراسي "${cls.name}"` : `إعادة تفعيل الصف الدراسي "${cls.name}"`,
        changes: [
          {
            field: 'isArchived',
            label: 'حالة الصف',
            oldValue: wasArchived ? 'مؤرشف' : 'نشط',
            newValue: isArchived ? 'مؤرشف' : 'نشط',
          },
        ],
        metadata: {
          className: cls.name,
          academicYearName: yearName || undefined,
        },
      });
      this.notifyQueued(
        { type: 'class_upsert', data: { ...cls }, activityLog: actLog || undefined },
        () => {
          cls.isArchived = wasArchived;
          if (actLog) {
            this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
          }
        }
      );
      return { success: true, message: isArchived ? 'تم أرشفة الصف وإغلاقه بنجاح' : 'تم تفعيل الصف' };
    }
    return { success: false, error: 'الصف غير موجود' };
  }

  public copyClassStructureToYear(sourceYearId: string, targetYearId: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error || 'غير مصرح بالكتابة' };
    if (!sourceYearId || !targetYearId || sourceYearId === targetYearId) {
      return { success: false, message: 'يرجى تحديد عامين دراسيين مختلفين لنسخ الهيكل.' };
    }

    const sourceClasses = this.state.classes.filter(c => !c.academicYearId || c.academicYearId === sourceYearId);
    if (sourceClasses.length === 0) {
      return { success: false, message: 'العام الدراسي المصدر لا يحتوي على أي صفوف لنسخها.' };
    }

    const targetClasses = this.state.classes.filter(c => c.academicYearId === targetYearId);

    const createdClasses: SchoolClass[] = [];
    const createdSections: Section[] = [];
    const createdSubjects: Subject[] = [];
    const now = Date.now();
    let seqCounter = 0;

    sourceClasses.forEach((srcClass) => {
      let targetClass = targetClasses.find(
        (c) => c.name.trim().toLowerCase() === srcClass.name.trim().toLowerCase()
      );

      if (!targetClass) {
        const newClassId = `cls-${now}-${seqCounter++}-${Math.floor(Math.random() * 10000)}`;
        targetClass = {
          id: newClassId,
          name: srcClass.name.trim(),
          stage: srcClass.stage,
          classType: srcClass.classType,
          order: srcClass.order,
          academicYearId: targetYearId,
          isArchived: false,
        };
        this.state.classes.push(targetClass);
        targetClasses.push(targetClass);
        createdClasses.push(targetClass);
      }

      const srcSections = this.state.sections.filter((s) => s.classId === srcClass.id);
      const targetSections = this.state.sections.filter((s) => s.classId === targetClass!.id);

      srcSections.forEach((srcSec) => {
        const secExists = targetSections.some(
          (ts) => ts.name.trim().toLowerCase() === srcSec.name.trim().toLowerCase()
        );
        if (!secExists) {
          const newSecId = `sec-${now}-${seqCounter++}-${Math.floor(Math.random() * 10000)}`;
          const newSec: Section = {
            id: newSecId,
            classId: targetClass!.id,
            name: srcSec.name.trim(),
          };
          this.state.sections.push(newSec);
          targetSections.push(newSec);
          createdSections.push(newSec);
        }
      });

      const srcSubjects = this.state.subjects.filter((s) => s.classId === srcClass.id);
      const targetSubjects = this.state.subjects.filter((s) => s.classId === targetClass!.id);

      srcSubjects.forEach((srcSub) => {
        const subExists = targetSubjects.some(
          (ts) => ts.name.trim().toLowerCase() === srcSub.name.trim().toLowerCase()
        );
        if (!subExists) {
          const newSubId = `sub-${now}-${seqCounter++}-${Math.floor(Math.random() * 10000)}`;
          const newSub: Subject = {
            id: newSubId,
            classId: targetClass!.id,
            name: srcSub.name.trim(),
            maxScore: srcSub.maxScore,
            passScore: srcSub.passScore,
            order: srcSub.order,
          };
          this.state.subjects.push(newSub);
          targetSubjects.push(newSub);
          createdSubjects.push(newSub);
        }
      });
    });

    const createdClassesCount = createdClasses.length;
    const createdSectionsCount = createdSections.length;
    const createdSubjectsCount = createdSubjects.length;

    if (createdClassesCount > 0 || createdSectionsCount > 0 || createdSubjectsCount > 0) {
      const srcYearName = this.state.academicYears.find(y => y.id === sourceYearId)?.name || sourceYearId;
      const tgtYearName = this.state.academicYears.find(y => y.id === targetYearId)?.name || targetYearId;
      const actLog = this.appendActivityLog({
        actionType: 'create',
        sectionKey: 'classes',
        entityType: 'class_structure_copy',
        entityId: targetYearId,
        entityName: `نسخ الهيكل إلى ${tgtYearName}`,
        description: `نسخ هيكل الصفوف والشعب والمواد من العام "${srcYearName}" إلى "${tgtYearName}" (${createdClassesCount} صف، ${createdSectionsCount} شعبة، ${createdSubjectsCount} مادة)`,
        changes: [
          { field: 'createdClassesCount', label: 'الصفوف المنسوخة', oldValue: 0, newValue: createdClassesCount },
          { field: 'createdSectionsCount', label: 'الشعب المنسوخة', oldValue: 0, newValue: createdSectionsCount },
          { field: 'createdSubjectsCount', label: 'المواد المنسوخة', oldValue: 0, newValue: createdSubjectsCount },
        ],
        metadata: {
          academicYearName: tgtYearName,
          count: createdClassesCount + createdSectionsCount + createdSubjectsCount,
        },
      });
      const addedClassIds = new Set(createdClasses.map((c) => c.id));
      const addedSectionIds = new Set(createdSections.map((s) => s.id));
      const addedSubjectIds = new Set(createdSubjects.map((sub) => sub.id));
      this.notifyQueued(
        {
          type: 'structure_copy',
          classes: createdClasses,
          sections: createdSections,
          subjects: createdSubjects,
          activityLog: actLog || undefined,
        },
        () => {
          this.state.classes = this.state.classes.filter((c) => !addedClassIds.has(c.id));
          this.state.sections = this.state.sections.filter((s) => !addedSectionIds.has(s.id));
          this.state.subjects = this.state.subjects.filter((sub) => !addedSubjectIds.has(sub.id));
          if (actLog) {
            this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
          }
        }
      );
    }

    return {
      success: true,
      message: `تم نسخ هيكل الصفوف والشُعب والمواد إلى العام الجديد بنجاح (تم إنشاء ${createdClassesCount} صف، و ${createdSectionsCount} شعبة، و ${createdSubjectsCount} مادة).`,
      createdClassesCount,
      createdSectionsCount,
      createdSubjectsCount,
    };
  }

  public async deleteClassCascade(classId: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };
    const existingClass = this.state.classes.find(c => c.id === classId);
    if (!existingClass) return { success: false, error: 'الصف غير موجود' };

    const sectionsCount = this.state.sections.filter(s => s.classId === classId).length;
    const subjectsCount = this.state.subjects.filter(s => s.classId === classId).length;
    const studentsCount = this.state.students.filter(s => s.classId === classId).length;
    const gradesCount = Object.values(this.state.grades).filter(g => g.classId === classId).length;
    const yearName = this.state.academicYears.find(y => y.id === existingClass.academicYearId)?.name || '';

    const prevState = {
      classes: [...this.state.classes],
      sections: [...this.state.sections],
      subjects: [...this.state.subjects],
      students: [...this.state.students],
      grades: { ...this.state.grades },
      decisionGrants: { ...(this.state.decisionGrants || {}) },
      activityLogs: [...(this.state.activityLogs || [])],
    };

    try {
      this.state.classes = this.state.classes.filter(c => c.id !== classId);
      this.state.sections = this.state.sections.filter(s => s.classId !== classId);
      this.state.subjects = this.state.subjects.filter(s => s.classId !== classId);
      this.state.students = this.state.students.filter(s => s.classId !== classId);

      const remainingGrades: Record<string, GradeRecord> = {};
      Object.entries(this.state.grades).forEach(([k, g]) => {
        if (g.classId !== classId) remainingGrades[k] = g;
      });
      this.state.grades = remainingGrades;

      if (this.state.decisionGrants) {
        const remainingGrants: Record<string, DecisionGrantRecord> = {};
        Object.entries(this.state.decisionGrants).forEach(([k, g]) => {
          if (g.classId !== classId) remainingGrants[k] = g;
        });
        this.state.decisionGrants = remainingGrants;
      }

      const actLog = this.appendActivityLog({
        actionType: 'delete',
        sectionKey: 'classes',
        entityType: 'school_class',
        entityId: existingClass.id,
        entityName: existingClass.name,
        description: `حذف شامل للصف الدراسي "${existingClass.name}" مع ${studentsCount} طالب، ${sectionsCount} شعبة، ${subjectsCount} مادة، و${gradesCount} سجل درجات`,
        changes: [
          { field: 'name', label: 'الصف المحذوف', oldValue: existingClass.name, newValue: 'محذوف نهائياً' },
          { field: 'studentsCount', label: 'الطلاب المرتبطون', oldValue: studentsCount, newValue: 0 },
          { field: 'subjectsCount', label: 'المواد المرتبطة', oldValue: subjectsCount, newValue: 0 },
          { field: 'gradesCount', label: 'سجلات الدرجات', oldValue: gradesCount, newValue: 0 },
        ],
        metadata: {
          className: existingClass.name,
          academicYearName: yearName || undefined,
          count: studentsCount,
        },
      });

      await this.notify({
        type: 'class_delete_cascade',
        classId,
        activityLog: actLog || undefined,
      });

      return { success: true };
    } catch (err) {
      this.state.classes = prevState.classes;
      this.state.sections = prevState.sections;
      this.state.subjects = prevState.subjects;
      this.state.students = prevState.students;
      this.state.grades = prevState.grades;
      this.state.decisionGrants = prevState.decisionGrants;
      this.state.activityLogs = prevState.activityLogs;
      this.notifyListenersOnly();
      return { success: false, error: err instanceof Error ? err.message : 'فشل حذف الصف' };
    }
  }

  public isClassNameTaken(n: string, id?: string, academicYearId?: string) {
    return this.state.classes.some(c =>
      c.name.trim().toLowerCase() === n.trim().toLowerCase() &&
      c.id !== id &&
      (!academicYearId || c.academicYearId === academicYearId)
    );
  }

  // --- Academic Years ---
  public addAcademicYear(y: { name: string; isCurrent?: boolean }) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error };
    const id = `ay-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newYear: AcademicYear = {
      id,
      name: y.name.trim(),
      isCurrent: !!y.isCurrent,
    };
    const changedYears: AcademicYear[] = [];
    const prevCurrentIds = new Set<string>();
    if (newYear.isCurrent) {
      this.state.academicYears.forEach((x) => {
        if (x.isCurrent) {
          prevCurrentIds.add(x.id);
          x.isCurrent = false;
          changedYears.push({ ...x });
        }
      });
    }
    this.state.academicYears.push(newYear);
    changedYears.push(newYear);

    const actLog = this.appendActivityLog({
      actionType: 'create',
      sectionKey: 'academic_years',
      entityType: 'academic_year',
      entityId: newYear.id,
      entityName: newYear.name,
      description: `إضافة عام دراسي جديد "${newYear.name}"${newYear.isCurrent ? ' وتعيينه كعام حالي' : ''}`,
      changes: [
        { field: 'name', label: 'اسم العام الدراسي', oldValue: null, newValue: newYear.name },
        { field: 'isCurrent', label: 'العام الحالي', oldValue: 'لا', newValue: newYear.isCurrent ? 'نعم' : 'لا' },
      ],
      metadata: { academicYearName: newYear.name },
    });
    this.notifyQueued(
      { type: 'academic_year_upsert', data: changedYears, activityLog: actLog || undefined },
      () => {
        this.state.academicYears = this.state.academicYears.filter((yr) => yr.id !== newYear.id);
        this.state.academicYears.forEach((yr) => {
          if (prevCurrentIds.has(yr.id)) yr.isCurrent = true;
        });
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true, year: newYear, message: 'تمت إضافة العام الدراسي بنجاح' };
  }

  public setCurrentYear(id: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error };
    const target = this.state.academicYears.find(x => x.id === id);
    if (!target) return { success: false, message: 'العام الدراسي غير موجود' };
    const prevCurrent = this.state.academicYears.find(x => x.isCurrent);
    if (prevCurrent?.id === id) {
      return { success: true, message: 'العام الدراسي هو العام الحالي بالفعل' };
    }
    const changedYears: AcademicYear[] = [];
    const prevCurrentIds = new Set<string>();
    this.state.academicYears.forEach((x) => {
      const nextCurrent = x.id === id;
      if (x.isCurrent !== nextCurrent) {
        if (x.isCurrent) prevCurrentIds.add(x.id);
        x.isCurrent = nextCurrent;
        changedYears.push({ ...x });
      }
    });
    const actLog = this.appendActivityLog({
      actionType: 'update',
      sectionKey: 'academic_years',
      entityType: 'academic_year',
      entityId: target.id,
      entityName: target.name,
      description: `تعيين العام الدراسي "${target.name}" كعام دراسي حالي`,
      changes: [
        {
          field: 'isCurrent',
          label: 'العام الدراسي الحالي',
          oldValue: prevCurrent?.name || 'غير محدد',
          newValue: target.name,
        },
      ],
      metadata: { academicYearName: target.name },
    });
    this.notifyQueued(
      { type: 'academic_year_upsert', data: changedYears, activityLog: actLog || undefined },
      () => {
        this.state.academicYears.forEach((x) => {
          x.isCurrent = prevCurrentIds.has(x.id);
        });
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true, message: 'تم تعيين العام الدراسي الحالي بنجاح' };
  }

  public updateAcademicYear(idOrYear: string | AcademicYear, newName?: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error };
    const yearId = typeof idOrYear === 'string' ? idOrYear : idOrYear.id;
    const name = typeof idOrYear === 'string' ? newName || '' : idOrYear.name;

    const existing = this.state.academicYears.find(x => x.id === yearId);
    if (!existing) {
      return { success: false, message: 'العام الدراسي غير موجود' };
    }

    const prevSnapshot = { ...existing };
    const updatedYear: AcademicYear =
      typeof idOrYear === 'object' ? { ...idOrYear } : { ...existing, name: name.trim() };

    const changes = diffObjectFields(prevSnapshot, updatedYear, [
      { field: 'name', label: 'اسم العام الدراسي' },
      { field: 'isCurrent', label: 'العام الحالي' },
    ]);

    this.state.academicYears = this.state.academicYears.map(x => x.id === yearId ? updatedYear : x);

    let actLog: SystemActivityLog | null = null;
    if (changes.length > 0) {
      actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'academic_years',
        entityType: 'academic_year',
        entityId: updatedYear.id,
        entityName: updatedYear.name,
        description: `تعديل العام الدراسي من "${prevSnapshot.name}" إلى "${updatedYear.name}"`,
        changes,
        metadata: { academicYearName: updatedYear.name },
      });
    }

    this.notifyQueued(
      { type: 'academic_year_upsert', data: [updatedYear], activityLog: actLog || undefined },
      () => {
        this.state.academicYears = this.state.academicYears.map((x) => (x.id === yearId ? prevSnapshot : x));
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true, message: 'تم تعديل العام الدراسي بنجاح' };
  }

  public canDeleteAcademicYear(id: string) {
    const studentCount = this.state.students.filter(s => s.academicYearId === id).length;
    const gradeCount = Object.values(this.state.grades).filter(g => g.academicYearId === id).length;
    const isBlocked = studentCount > 0 || gradeCount > 0;

    return {
      allowed: !isBlocked,
      canDelete: !isBlocked,
      reason: isBlocked ? 'العام الدراسي يحتوي على طلاب أو سجلات درجات مسجلة.' : undefined,
      message: isBlocked ? 'العام الدراسي يحتوي على طلاب أو سجلات درجات مسجلة.' : undefined,
      counts: { students: studentCount, grades: gradeCount },
    };
  }

  public deleteAcademicYear(id: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error };
    const existing = this.state.academicYears.find(x => x.id === id);
    if (!existing) return { success: false, message: 'العام الدراسي غير موجود' };
    const check = this.canDeleteAcademicYear(id);
    if (!check.allowed) return { success: false, message: check.reason };
    this.state.academicYears = this.state.academicYears.filter(x => x.id !== id);
    const actLog = this.appendActivityLog({
      actionType: 'delete',
      sectionKey: 'academic_years',
      entityType: 'academic_year',
      entityId: existing.id,
      entityName: existing.name,
      description: `حذف العام الدراسي "${existing.name}"`,
      changes: [
        { field: 'name', label: 'العام الدراسي', oldValue: existing.name, newValue: 'محذوف' },
      ],
      metadata: { academicYearName: existing.name },
    });
    this.notifyQueued(
      { type: 'academic_year_delete', yearId: id, activityLog: actLog || undefined },
      () => {
        if (!this.state.academicYears.some((x) => x.id === existing.id)) {
          this.state.academicYears = [...this.state.academicYears, existing];
        }
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true, message: 'تم حذف العام الدراسي بنجاح' };
  }

  // --- Classes ---
  public deleteClass(classId: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error };
    const existing = this.state.classes.find(c => c.id === classId);
    if (!existing) return { success: false, message: 'الصف غير موجود' };
    const hasSections = this.state.sections.some(s => s.classId === classId);
    const hasStudents = this.state.students.some(s => s.classId === classId);
    const hasSubjects = this.state.subjects.some(s => s.classId === classId);
    const hasGrades = Object.values(this.state.grades).some(g => g.classId === classId);

    if (hasSections || hasStudents || hasSubjects || hasGrades) {
      return { success: false, message: 'تعذر حذف الصف لوجود بيانات وسجلات شعب أو طلاب أو مواد مرتبطة به.' };
    }

    const yearName = this.state.academicYears.find(y => y.id === existing.academicYearId)?.name || '';
    this.state.classes = this.state.classes.filter(c => c.id !== classId);
    const actLog = this.appendActivityLog({
      actionType: 'delete',
      sectionKey: 'classes',
      entityType: 'school_class',
      entityId: existing.id,
      entityName: existing.name,
      description: `حذف الصف الدراسي "${existing.name}" (${existing.stage})`,
      changes: [
        { field: 'name', label: 'الصف الدراسي', oldValue: existing.name, newValue: 'محذوف' },
        { field: 'stage', label: 'المرحلة', oldValue: existing.stage, newValue: 'محذوف' },
      ],
      metadata: {
        className: existing.name,
        academicYearName: yearName || undefined,
      },
    });
    this.notifyQueued(
      { type: 'class_delete', classId, activityLog: actLog || undefined },
      () => {
        if (!this.state.classes.some((c) => c.id === existing.id)) {
          this.state.classes = [...this.state.classes, existing];
        }
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true };
  }

  // --- Sections ---
  public isSectionNameTaken(classId: string, name: string, id?: string) {
    return this.state.sections.some(s =>
      s.classId === classId &&
      s.name.trim().toLowerCase() === name.trim().toLowerCase() &&
      s.id !== id
    );
  }

  public addSection(s: { classId: string; name: string }) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error, id: '' } as any;
    const id = `sec-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newSection: Section = {
      id,
      classId: s.classId,
      name: s.name.trim(),
    };
    const parentClass = this.state.classes.find(c => c.id === s.classId);
    const yearName = parentClass ? (this.state.academicYears.find(y => y.id === parentClass.academicYearId)?.name || '') : '';
    this.state.sections.push(newSection);
    const actLog = this.appendActivityLog({
      actionType: 'create',
      sectionKey: 'sections',
      entityType: 'section',
      entityId: newSection.id,
      entityName: `${parentClass?.name || ''} — شعبة ${newSection.name}`,
      description: `إضافة الشعبة "${newSection.name}" إلى الصف "${parentClass?.name || s.classId}"`,
      changes: [
        { field: 'name', label: 'اسم الشعبة', oldValue: null, newValue: newSection.name },
        { field: 'classId', label: 'الصف الدراسي', oldValue: null, newValue: parentClass?.name || s.classId },
      ],
      metadata: {
        sectionName: newSection.name,
        className: parentClass?.name || undefined,
        academicYearName: yearName || undefined,
      },
    });
    this.notifyQueued(
      { type: 'section_upsert', data: newSection, activityLog: actLog || undefined },
      () => {
        this.state.sections = this.state.sections.filter((sec) => sec.id !== newSection.id);
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return newSection;
  }

  public updateSection(s: Section) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error };
    const existing = this.state.sections.find(x => x.id === s.id);
    if (!existing) return { success: false, message: 'الشعبة غير موجودة' };
    const changes = diffObjectFields(existing, s, [{ field: 'name', label: 'اسم الشعبة' }]);
    this.state.sections = this.state.sections.map(x => x.id === s.id ? s : x);
    let actLog: SystemActivityLog | null = null;
    if (changes.length > 0) {
      const parentClass = this.state.classes.find(c => c.id === s.classId);
      const yearName = parentClass ? (this.state.academicYears.find(y => y.id === parentClass.academicYearId)?.name || '') : '';
      actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'sections',
        entityType: 'section',
        entityId: s.id,
        entityName: `${parentClass?.name || ''} — شعبة ${s.name}`,
        description: `تعديل اسم الشعبة في صف "${parentClass?.name || ''}" من "${existing.name}" إلى "${s.name}"`,
        changes,
        metadata: {
          sectionName: s.name,
          className: parentClass?.name || undefined,
          academicYearName: yearName || undefined,
        },
      });
    }
    this.notifyQueued(
      { type: 'section_upsert', data: s, activityLog: actLog || undefined },
      () => {
        this.state.sections = this.state.sections.map((x) => (x.id === s.id ? existing : x));
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true, message: 'تم تعديل اسم الشعبة' };
  }

  public deleteSection(sectionId: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error };
    const existing = this.state.sections.find(s => s.id === sectionId);
    if (!existing) return { success: false, message: 'الشعبة غير موجودة' };
    const hasStudents = this.state.students.some(s => s.sectionId === sectionId);
    const hasGrades = Object.values(this.state.grades).some(g => g.sectionId === sectionId);
    if (hasStudents || hasGrades) {
      return { success: false, message: 'تعذر حذف الشعبة لاحتوائها على طلاب أو سجلات درجات' };
    }

    const parentClass = this.state.classes.find(c => c.id === existing.classId);
    const yearName = parentClass ? (this.state.academicYears.find(y => y.id === parentClass.academicYearId)?.name || '') : '';
    this.state.sections = this.state.sections.filter(s => s.id !== sectionId);
    const actLog = this.appendActivityLog({
      actionType: 'delete',
      sectionKey: 'sections',
      entityType: 'section',
      entityId: existing.id,
      entityName: `${parentClass?.name || ''} — شعبة ${existing.name}`,
      description: `حذف الشعبة "${existing.name}" من الصف "${parentClass?.name || existing.classId}"`,
      changes: [
        { field: 'name', label: 'اسم الشعبة', oldValue: existing.name, newValue: 'محذوفة' },
      ],
      metadata: {
        sectionName: existing.name,
        className: parentClass?.name || undefined,
        academicYearName: yearName || undefined,
      },
    });
    this.notifyQueued(
      { type: 'section_delete', sectionId, activityLog: actLog || undefined },
      () => {
        if (!this.state.sections.some((sec) => sec.id === existing.id)) {
          this.state.sections = [...this.state.sections, existing];
        }
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true };
  }

  // --- Subjects ---
  public addSubject(s: { classId: string; name: string; maxScore?: number; passScore?: number; order?: number }) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error, id: '' } as any;
    const id = `sub-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newSubject: Subject = {
      id,
      classId: s.classId,
      name: s.name.trim(),
      maxScore: s.maxScore || 100,
      passScore: s.passScore || 50,
      order: s.order || (this.state.subjects.filter(sub => sub.classId === s.classId).length + 1),
    };
    const parentClass = this.state.classes.find(c => c.id === s.classId);
    const yearName = parentClass ? (this.state.academicYears.find(y => y.id === parentClass.academicYearId)?.name || '') : '';
    this.state.subjects.push(newSubject);
    const actLog = this.appendActivityLog({
      actionType: 'create',
      sectionKey: 'subjects',
      entityType: 'subject',
      entityId: newSubject.id,
      entityName: newSubject.name,
      description: `إضافة مادة دراسية "${newSubject.name}" إلى صف "${parentClass?.name || s.classId}" (العظمى ${newSubject.maxScore}، النجاح ${newSubject.passScore})`,
      changes: [
        { field: 'name', label: 'اسم المادة', oldValue: null, newValue: newSubject.name },
        { field: 'maxScore', label: 'الدرجة العظمى', oldValue: null, newValue: newSubject.maxScore },
        { field: 'passScore', label: 'درجة النجاح', oldValue: null, newValue: newSubject.passScore },
      ],
      metadata: {
        subjectName: newSubject.name,
        className: parentClass?.name || undefined,
        academicYearName: yearName || undefined,
      },
    });
    this.notifyQueued(
      { type: 'subject_upsert', data: newSubject, activityLog: actLog || undefined },
      () => {
        this.state.subjects = this.state.subjects.filter((sub) => sub.id !== newSubject.id);
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return newSubject;
  }

  public addSubjectsBatch(
    classId: string,
    items: Array<{ name: string; maxScore?: number; passScore?: number; order?: number }>
  ): { success: boolean; addedSubjects: Subject[]; skippedNames: string[]; error?: string } {
    const perm = this.checkWritePermission();
    if (!perm.allowed) {
      return { success: false, addedSubjects: [], skippedNames: [], error: perm.error };
    }
    if (!classId || !Array.isArray(items) || items.length === 0) {
      return { success: true, addedSubjects: [], skippedNames: [] };
    }

    const existingNames = new Set(
      this.state.subjects
        .filter((sub) => sub.classId === classId)
        .map((sub) => sub.name.trim().toLowerCase())
    );
    const baseOrder = this.state.subjects.filter((sub) => sub.classId === classId).length;
    const now = Date.now();
    const addedSubjects: Subject[] = [];
    const skippedNames: string[] = [];

    items.forEach((item, index) => {
      const cleanName = (item.name || '').trim();
      const key = cleanName.toLowerCase();
      if (!cleanName || existingNames.has(key)) {
        if (cleanName) skippedNames.push(cleanName);
        return;
      }
      existingNames.add(key);
      addedSubjects.push({
        id: `sub-${now}-${index}-${Math.floor(Math.random() * 1000)}`,
        classId,
        name: cleanName,
        maxScore: item.maxScore || 100,
        passScore: item.passScore || 50,
        order: item.order ?? (baseOrder + addedSubjects.length + 1),
      });
    });

    if (addedSubjects.length > 0) {
      const parentClass = this.state.classes.find((c) => c.id === classId);
      const yearName = parentClass ? (this.state.academicYears.find((y) => y.id === parentClass.academicYearId)?.name || '') : '';
      this.state.subjects.push(...addedSubjects);
      const sampleNames = addedSubjects.slice(0, 5).map((sub) => sub.name).join('، ');
      const extraSuffix = addedSubjects.length > 5 ? ` و${addedSubjects.length - 5} أخرى` : '';
      const actLog = this.appendActivityLog({
        actionType: 'create',
        sectionKey: 'subjects',
        entityType: 'subject_batch',
        entityId: classId,
        entityName: `إضافة ${addedSubjects.length} مادة إلى ${parentClass?.name || classId}`,
        description: `إضافة ${addedSubjects.length} مادة دراسية دفعة واحدة إلى صف "${parentClass?.name || classId}" (${sampleNames}${extraSuffix})`,
        changes: [
          { field: 'batchCount', label: 'عدد المواد المضافة', oldValue: 0, newValue: addedSubjects.length },
          { field: 'subjectsList', label: 'أسماء المواد', oldValue: 'غير مسجل', newValue: `${sampleNames}${extraSuffix}` },
        ],
        metadata: {
          className: parentClass?.name || undefined,
          academicYearName: yearName || undefined,
          count: addedSubjects.length,
        },
      });
      const addedIds = new Set(addedSubjects.map((sub) => sub.id));
      this.notifyQueued(
        { type: 'subjects_batch', data: addedSubjects, activityLog: actLog || undefined },
        () => {
          this.state.subjects = this.state.subjects.filter((sub) => !addedIds.has(sub.id));
          if (actLog) {
            this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
          }
        }
      );
    }

    return { success: true, addedSubjects, skippedNames };
  }

  public updateSubject(s: Subject) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error };
    const existing = this.state.subjects.find(x => x.id === s.id);
    if (!existing) return { success: false, message: 'المادة غير موجودة' };
    const changes = diffObjectFields(existing, s, [
      { field: 'name', label: 'اسم المادة' },
      { field: 'maxScore', label: 'الدرجة العظمى' },
      { field: 'passScore', label: 'درجة النجاح' },
      { field: 'order', label: 'الترتيب' },
    ]);
    this.state.subjects = this.state.subjects.map(x => x.id === s.id ? s : x);
    let actLog: SystemActivityLog | null = null;
    if (changes.length > 0) {
      const parentClass = this.state.classes.find(c => c.id === s.classId);
      const yearName = parentClass ? (this.state.academicYears.find(y => y.id === parentClass.academicYearId)?.name || '') : '';
      actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'subjects',
        entityType: 'subject',
        entityId: s.id,
        entityName: s.name,
        description: `تعديل المادة الدراسية "${s.name}" في صف "${parentClass?.name || ''}" (${changes.map(ch => ch.label).join('، ')})`,
        changes,
        metadata: {
          subjectName: s.name,
          className: parentClass?.name || undefined,
          academicYearName: yearName || undefined,
        },
      });
    }
    this.notifyQueued(
      { type: 'subject_upsert', data: s, activityLog: actLog || undefined },
      () => {
        this.state.subjects = this.state.subjects.map((x) => (x.id === s.id ? existing : x));
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true, message: 'تم تعديل المادة' };
  }

  public deleteSubject(subjectId: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error, message: perm.error };
    const existing = this.state.subjects.find(s => s.id === subjectId);
    if (!existing) return { success: false, error: 'المادة غير موجودة', message: 'المادة غير موجودة' };

    const hasGrades = Object.values(this.state.grades).some(g => g.subjectId === subjectId);
    if (hasGrades) {
      return {
        success: false,
        error: 'تعذر حذف المادة لوجود درجات مرصودة مرتبطة بها.',
        message: 'تعذر حذف المادة لوجود درجات مرصودة مرتبطة بها.',
      };
    }

    const parentClass = this.state.classes.find(c => c.id === existing.classId);
    const yearName = parentClass ? (this.state.academicYears.find(y => y.id === parentClass.academicYearId)?.name || '') : '';
    this.state.subjects = this.state.subjects.filter(s => s.id !== subjectId);
    const actLog = this.appendActivityLog({
      actionType: 'delete',
      sectionKey: 'subjects',
      entityType: 'subject',
      entityId: existing.id,
      entityName: existing.name,
      description: `حذف المادة الدراسية "${existing.name}" من صف "${parentClass?.name || existing.classId}"`,
      changes: [
        { field: 'name', label: 'اسم المادة', oldValue: existing.name, newValue: 'محذوفة' },
        { field: 'maxScore', label: 'الدرجة العظمى', oldValue: existing.maxScore, newValue: 'محذوفة' },
      ],
      metadata: {
        subjectName: existing.name,
        className: parentClass?.name || undefined,
        academicYearName: yearName || undefined,
      },
    });
    this.notifyQueued(
      { type: 'subject_delete', subjectId, activityLog: actLog || undefined },
      () => {
        if (!this.state.subjects.some((sub) => sub.id === existing.id)) {
          this.state.subjects = [...this.state.subjects, existing];
        }
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true };
  }

  public reorderSubjects(classId: string, orderedSubjectIds: string[]) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };
    const prevOrderNames = this.state.subjects
      .filter(s => s.classId === classId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map(s => s.name);
    const prevOrders = new Map<string, number>();
    const changedSubjects: Subject[] = [];
    orderedSubjectIds.forEach((id, index) => {
      const sub = this.state.subjects.find(s => s.id === id);
      if (sub && sub.order !== index + 1) {
        prevOrders.set(sub.id, sub.order ?? 0);
        sub.order = index + 1;
        changedSubjects.push({ ...sub });
      }
    });
    if (changedSubjects.length > 0) {
      const parentClass = this.state.classes.find(c => c.id === classId);
      const yearName = parentClass ? (this.state.academicYears.find(y => y.id === parentClass.academicYearId)?.name || '') : '';
      const newOrderNames = orderedSubjectIds
        .map(id => this.state.subjects.find(s => s.id === id)?.name)
        .filter(Boolean);
      const actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'subjects',
        entityType: 'subject_order',
        entityId: classId,
        entityName: `ترتيب مواد ${parentClass?.name || classId}`,
        description: `إعادة ترتيب المواد الدراسية في الصف "${parentClass?.name || classId}"`,
        changes: [
          {
            field: 'order',
            label: 'تسلسل المواد',
            oldValue: prevOrderNames.join('، ') || 'الترتيب السابق',
            newValue: newOrderNames.join('، ') || 'الترتيب الجديد',
          },
        ],
        metadata: {
          className: parentClass?.name || undefined,
          academicYearName: yearName || undefined,
          count: orderedSubjectIds.length,
        },
      });
      this.notifyQueued(
        { type: 'subjects_batch', data: changedSubjects, activityLog: actLog || undefined },
        () => {
          prevOrders.forEach((oldOrder, subId) => {
            const sub = this.state.subjects.find((item) => item.id === subId);
            if (sub) sub.order = oldOrder;
          });
          if (actLog) {
            this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
          }
        }
      );
    }
    return { success: true };
  }

  public copyClassesAndSubjectsFromYear(sourceYearId: string, targetYearId: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error || 'غير مصرح بالكتابة' };
    const sourceClasses = this.state.classes.filter(c => c.academicYearId === sourceYearId && !c.isArchived);
    if (sourceClasses.length === 0) {
      return { success: false, message: 'لا توجد صفوف مسجلة في العام المصدر لنقلها.' };
    }

    const addedClasses: SchoolClass[] = [];
    const addedSections: Section[] = [];
    const addedSubjects: Subject[] = [];
    const now = Date.now();
    let seqCounter = 0;

    sourceClasses.forEach(sClass => {
      let targetClass = this.state.classes.find(c => c.academicYearId === targetYearId && c.name === sClass.name);
      if (!targetClass) {
        const newClassId = `cls-${now}-${seqCounter++}-${Math.floor(Math.random() * 1000)}`;
        targetClass = {
          id: newClassId,
          name: sClass.name,
          stage: sClass.stage,
          classType: sClass.classType,
          order: sClass.order,
          academicYearId: targetYearId,
          isArchived: false,
        };
        this.state.classes.push(targetClass);
        addedClasses.push(targetClass);
      }

      // Copy sections
      const sourceSections = this.state.sections.filter(s => s.classId === sClass.id);
      const targetSections = this.state.sections.filter(s => s.classId === targetClass!.id);
      sourceSections.forEach(sSec => {
        if (!targetSections.some(ts => ts.name === sSec.name)) {
          const newSec: Section = {
            id: `sec-${now}-${seqCounter++}-${Math.floor(Math.random() * 1000)}`,
            classId: targetClass!.id,
            name: sSec.name,
          };
          this.state.sections.push(newSec);
          targetSections.push(newSec);
          addedSections.push(newSec);
        }
      });

      // Copy subjects
      const sourceSubjects = this.state.subjects.filter(s => s.classId === sClass.id);
      const targetSubjects = this.state.subjects.filter(s => s.classId === targetClass!.id);
      sourceSubjects.forEach(sSub => {
        if (!targetSubjects.some(ts => ts.name === sSub.name)) {
          const newSub: Subject = {
            id: `sub-${now}-${seqCounter++}-${Math.floor(Math.random() * 1000)}`,
            classId: targetClass!.id,
            name: sSub.name,
            maxScore: sSub.maxScore,
            passScore: sSub.passScore,
            order: sSub.order,
          };
          this.state.subjects.push(newSub);
          targetSubjects.push(newSub);
          addedSubjects.push(newSub);
        }
      });
    });

    const addedClassesCount = addedClasses.length;
    const addedSectionsCount = addedSections.length;
    const addedSubjectsCount = addedSubjects.length;

    if (addedClassesCount > 0 || addedSectionsCount > 0 || addedSubjectsCount > 0) {
      const srcYearName = this.state.academicYears.find(y => y.id === sourceYearId)?.name || sourceYearId;
      const tgtYearName = this.state.academicYears.find(y => y.id === targetYearId)?.name || targetYearId;
      const actLog = this.appendActivityLog({
        actionType: 'create',
        sectionKey: 'classes',
        entityType: 'class_structure_copy',
        entityId: targetYearId,
        entityName: `نسخ هيكلية الصفوف إلى ${tgtYearName}`,
        description: `نسخ هيكلية الصفوف والمواد من "${srcYearName}" إلى "${tgtYearName}" (${addedClassesCount} صف، ${addedSectionsCount} شعبة، ${addedSubjectsCount} مادة)`,
        changes: [
          { field: 'addedClassesCount', label: 'الصفوف المضافة', oldValue: 0, newValue: addedClassesCount },
          { field: 'addedSectionsCount', label: 'الشعب المضافة', oldValue: 0, newValue: addedSectionsCount },
          { field: 'addedSubjectsCount', label: 'المواد المضافة', oldValue: 0, newValue: addedSubjectsCount },
        ],
        metadata: {
          academicYearName: tgtYearName,
          count: addedClassesCount + addedSectionsCount + addedSubjectsCount,
        },
      });
      const addedClassIds = new Set(addedClasses.map((c) => c.id));
      const addedSectionIds = new Set(addedSections.map((s) => s.id));
      const addedSubjectIds = new Set(addedSubjects.map((sub) => sub.id));
      this.notifyQueued(
        {
          type: 'structure_copy',
          classes: addedClasses,
          sections: addedSections,
          subjects: addedSubjects,
          activityLog: actLog || undefined,
        },
        () => {
          this.state.classes = this.state.classes.filter((c) => !addedClassIds.has(c.id));
          this.state.sections = this.state.sections.filter((s) => !addedSectionIds.has(s.id));
          this.state.subjects = this.state.subjects.filter((sub) => !addedSubjectIds.has(sub.id));
          if (actLog) {
            this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
          }
        }
      );
    }

    return {
      success: true,
      message: `تم نسخ هيكلية الصفوف والمواد بنجاح: تم إنشاء ${addedClassesCount} صفوف و ${addedSubjectsCount} مواد دراسية للعام الجديد.`
    };
  }

  public async executeStudentPromotion(p: {
    sourceYearId: string;
    targetYearId: string;
    sourceClassId?: string;
    targetClassId?: string;
    promotions: Array<{
      sourceStudentId: string;
      studentName: string;
      registrationNumber?: string;
      fatherPhone?: string;
      nationalId?: string;
      gender?: 'male' | 'female';
      notes?: string;
      targetClassId: string | null;
      targetSectionId: string;
      action: 'promote' | 'repeat' | 'graduate' | 'exclude';
      reason: string;
    }>;
    executedBy?: string;
  }): Promise<{
    success: boolean;
    message: string;
    promotedCount?: number;
    repeatingCount?: number;
    graduatedCount?: number;
    excludedCount?: number;
    skippedDuplicatesCount?: number;
    error?: string;
  }> {
    // 0. Permission & Concurrency Guard
    const perm = this.checkWritePermission();
    if (!perm.allowed) {
      return { success: false, message: perm.error || 'ليس لديك صلاحية تنفيذ ترحيل الطلاب', error: perm.error };
    }
    if (this.isPromotionExecuting) {
      return { success: false, message: 'عملية ترحيل أخرى قيد المعالجة حالياً. يرجى الانتظار حتى اكتمالها.' };
    }
    this.isPromotionExecuting = true;

    try {
      // 1. Strict Batch Validation
      const sourceYear = this.state.academicYears.find(y => y.id === p.sourceYearId);
      const targetYear = this.state.academicYears.find(y => y.id === p.targetYearId);

      if (!sourceYear || !targetYear) {
        return { success: false, message: 'العام الدراسي المصدر أو العام الهدف غير موجود بالنظام.' };
      }

      if (p.sourceYearId === p.targetYearId) {
        return { success: false, message: 'يجب أن يكون العام الدراسي المصدر والعام الهدف مختلفين.' };
      }

      if (p.sourceClassId) {
        const srcClass = this.state.classes.find(c => c.id === p.sourceClassId);
        if (!srcClass || (srcClass.academicYearId && srcClass.academicYearId !== p.sourceYearId)) {
          return { success: false, message: 'الصف المصدر غير صالح أو لا ينتمي إلى العام الدراسي المصدر المحدد.' };
        }
      }

      for (const item of p.promotions) {
        const srcStudent = this.state.students.find(s => s.id === item.sourceStudentId);
        if (!srcStudent || srcStudent.academicYearId !== p.sourceYearId) {
          return { success: false, message: `الطالب المصدر (${item.studentName}) غير موجود أو لا ينتمي للسنة المصدر المحددة.` };
        }

        if (p.sourceClassId && srcStudent.classId !== p.sourceClassId) {
          return { success: false, message: `الطالب (${item.studentName}) لا ينتمي للصف المصدر المختار.` };
        }

        if (item.action === 'promote' && item.targetClassId) {
          const targetClass = this.state.classes.find(c => c.id === item.targetClassId);
          if (!targetClass || targetClass.academicYearId !== p.targetYearId) {
            return { success: false, message: `الصف المستهدف للترفيع (${item.studentName}) غير صالح أو لا يتبع العام الدراسي الهدف.` };
          }

          const classSections = this.state.sections.filter(s => s.classId === item.targetClassId);
          if (classSections.length > 0) {
            if (!item.targetSectionId) {
              return { success: false, message: `الشعبة المستهدفة للطالب (${item.studentName}) غير محددة.` };
            }
            const sec = classSections.find(s => s.id === item.targetSectionId);
            if (!sec) {
              return { success: false, message: `الشعبة المستهدفة للطالب (${item.studentName}) لا تتبع الصف المستهدف.` };
            }
          }
        }

        if (item.action === 'repeat' && item.targetClassId) {
          const repClass = this.state.classes.find(c => c.id === item.targetClassId);
          if (!repClass || repClass.academicYearId !== p.targetYearId) {
            return { success: false, message: `صف المعيدين المختار للطالب (${item.studentName}) غير صالح أو لا يتبع العام الدراسي الهدف.` };
          }

          const classSections = this.state.sections.filter(s => s.classId === item.targetClassId);
          if (classSections.length > 0) {
            if (!item.targetSectionId) {
              return { success: false, message: `شعبة المعيدين للطالب (${item.studentName}) غير محددة.` };
            }
            const sec = classSections.find(s => s.id === item.targetSectionId);
            if (!sec) {
              return { success: false, message: `شعبة المعيدين للطالب (${item.studentName}) لا تتبع صف المعيدين في السنة الجديدة.` };
            }
          }
        }
      }

      // 2. Perform Memory Processing with Rollback Capability
      const prevStudents = [...this.state.students];
      const prevLogs = [...(this.state.promotionLogs || [])];
      const prevActivityLogs = [...(this.state.activityLogs || [])];

      let promotedCount = 0;
      let repeatingCount = 0;
      let graduatedCount = 0;
      let excludedCount = 0;
      let skippedDuplicatesCount = 0;

      const targetYearStudents = this.state.students.filter(s => s.academicYearId === p.targetYearId);
      const newStudentsAdded: Student[] = [];

      p.promotions.forEach((item, idx) => {
        if (item.action === 'graduate') {
          graduatedCount++;
          return;
        }
        if (item.action === 'exclude') {
          excludedCount++;
          return;
        }

        if (!item.targetClassId) {
          excludedCount++;
          return;
        }

        // Comparison only - never used to mutate or alter original registration number
        const cleanRegForComparison = (typeof item.registrationNumber === 'string') ? item.registrationNumber.trim() : '';
        const srcMarker = `[src:${item.sourceStudentId}]`;

        const exists = targetYearStudents.some(s => {
          // 1. Reliable direct link to source student ID stored in notes
          if (s.notes && s.notes.includes(srcMarker)) {
            return true;
          }

          // 2. Match by non-empty registration number only (never treat empty registration numbers as matching)
          if (cleanRegForComparison.length > 0 && typeof s.registrationNumber === 'string' && s.registrationNumber.trim() === cleanRegForComparison) {
            return true;
          }

          return false;
        });

        if (exists) {
          skippedDuplicatesCount++;
          return;
        }

        const newStudentId = `stu-${Date.now()}-${idx}-${Math.floor(Math.random() * 10000)}`;
        const targetClassStudents = targetYearStudents.filter(s => s.classId === item.targetClassId);

        // Preserve original registration number verbatim without trim(), formatting, or altering
        const preservedReg = (item.registrationNumber !== undefined && item.registrationNumber !== null && String(item.registrationNumber).length > 0)
          ? item.registrationNumber
          : undefined;

        let studentNotes: string = srcMarker;
        if (item.notes) {
          studentNotes = item.notes.includes(srcMarker) ? item.notes : `${item.notes} ${srcMarker}`;
        }

        const srcStudent = this.state.students.find(s => s.id === item.sourceStudentId);
        const studentStatus: StudentStatus = ((item as any).status === 'affiliated' || srcStudent?.status === 'affiliated') ? 'affiliated' : 'regular';

        const newStudent: Student = {
          id: newStudentId,
          name: item.studentName,
          registrationNumber: preservedReg,
          fatherPhone: item.fatherPhone,
          nationalId: item.nationalId,
          seatNumber: targetClassStudents.length + 1,
          academicYearId: p.targetYearId,
          classId: item.targetClassId,
          sectionId: item.targetSectionId || '',
          gender: item.gender || 'male',
          status: studentStatus,
          notes: studentNotes,
        };

        this.state.students.push(newStudent);
        targetYearStudents.push(newStudent);
        newStudentsAdded.push(newStudent);

        if (item.action === 'promote') promotedCount++;
        if (item.action === 'repeat') repeatingCount++;
      });

      const logId = `log-${Date.now()}`;
      const newLog: StudentPromotionBatchLog = {
        id: logId,
        date: new Date().toISOString(),
        sourceYearId: p.sourceYearId,
        sourceYearName: sourceYear.name,
        targetYearId: p.targetYearId,
        targetYearName: targetYear.name,
        promotedCount,
        repeatingCount,
        graduatedCount,
        excludedCount,
        totalProcessedCount: p.promotions.length,
        executedBy: p.executedBy || 'النظام',
      };

      if (!this.state.promotionLogs) this.state.promotionLogs = [];
      this.state.promotionLogs.unshift(newLog);

      const actLog =
        promotedCount + repeatingCount + graduatedCount > 0
          ? this.appendActivityLog({
              actionType: 'create',
              sectionKey: 'student_promotion',
              entityType: 'promotion_batch',
              entityId: logId,
              entityName: `ترحيل ${sourceYear.name} ← ${targetYear.name}`,
              description: `تنفيذ دفعة ترحيل طلاب من "${sourceYear.name}" إلى "${targetYear.name}": ترفيع ${promotedCount}، إبقاء معيد ${repeatingCount}، تخرج ${graduatedCount}`,
              changes: [
                { field: 'promotedCount', label: 'الطلبة المرفعون', oldValue: 0, newValue: promotedCount },
                { field: 'repeatingCount', label: 'الطلبة المعيدون', oldValue: 0, newValue: repeatingCount },
                { field: 'graduatedCount', label: 'الطلبة المتخرجون', oldValue: 0, newValue: graduatedCount },
              ],
              metadata: {
                academicYearName: targetYear.name,
                count: promotedCount + repeatingCount + graduatedCount,
              },
            })
          : null;

      // 3. Atomic Persistence to Storage/Database
      try {
        await this.notify({
          type: 'student_promotion_batch',
          students: newStudentsAdded,
          promotionLog: newLog,
          activityLog: actLog || undefined,
        });
      } catch (err: any) {
        this.state.students = prevStudents;
        this.state.promotionLogs = prevLogs;
        this.state.activityLogs = prevActivityLogs;
        this.notifyListenersOnly();
        console.error('Promotion persistence error:', err);
        return {
          success: false,
          message: `تعذر حفظ دفعة الترحيل: ${err?.message || 'خطأ أثناء الكتابة في التخزين'}`,
          error: err?.message,
        };
      }

      return {
        success: true,
        message: `تمت عملية الترحيل بنجاح: تم ترفيع ${promotedCount} طالب، وتسجيل ${repeatingCount} معيد، وتخرج ${graduatedCount} طالب (تم تجنب ${skippedDuplicatesCount} مكرر).`,
        promotedCount,
        repeatingCount,
        graduatedCount,
        excludedCount,
        skippedDuplicatesCount,
      };
    } finally {
      this.isPromotionExecuting = false;
    }
  }

  public getDbError(): string | null {
    return this.dbError;
  }

  public getUsers() { return this.state.users || []; }
  public getUserById(id: string) { return this.state.users?.find(u => u.id === id); }
  public addUser(u: any) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, user: undefined, error: perm.error };
    if (u.role === 'admin') {
      const email = (u.email || '').trim();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!email || !emailRegex.test(email)) {
        return { success: false, user: undefined, error: 'يرجى إدخال بريد إلكتروني صالح للمدير الرئيسي (مطلوب لإدارة الحساب واستعادته).' };
      }
      u.email = email;
    }
    u.id = u.id || `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    u.createdAt = u.createdAt || new Date().toISOString();
    this.state.users = [...(this.state.users || []), u];
    const roleLabel = u.role === 'admin' ? 'مدير نظام' : u.role === 'teacher' ? 'مدرس' : 'مستخدم معاينة';
    const actLog = this.appendActivityLog({
      actionType: 'create',
      sectionKey: 'users',
      entityType: 'user',
      entityId: u.id,
      entityName: u.username,
      description: `إضافة مستخدم جديد "${u.username}" بصلاحية (${roleLabel})`,
      changes: [
        { field: 'username', label: 'اسم المستخدم', oldValue: null, newValue: u.username },
        { field: 'role', label: 'الصلاحية', oldValue: null, newValue: roleLabel },
        { field: 'email', label: 'البريد الإلكتروني', oldValue: null, newValue: u.email || 'غير محدد' },
        { field: 'isActive', label: 'الحالة', oldValue: null, newValue: u.isActive !== false ? 'مفعّل' : 'معطّل' },
      ],
    });
    this.notifyQueued(
      { type: 'user_upsert', data: u, activityLog: actLog || undefined },
      () => {
        this.state.users = (this.state.users || []).filter((usr) => usr.id !== u.id);
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true, user: u, error: undefined };
  }
  public updateUser(id: string, updates: any) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };
    const existing = this.getUserById(id);
    if (!existing) return { success: false, error: 'المستخدم غير موجود' };
    if (updates.role === 'admin' || existing.role === 'admin') {
      const emailToUse = (updates.email !== undefined ? updates.email : existing.email || '').trim();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailToUse || !emailRegex.test(emailToUse)) {
        return { success: false, error: 'يرجى إدخال بريد إلكتروني صالح وتأكيده للمدير الرئيسي' };
      }
      updates.email = emailToUse;
    }
    const nextUser = { ...existing, ...updates };
    const roleLabel = (v: unknown) => (v === 'admin' ? 'مدير نظام' : v === 'teacher' ? 'مدرس' : 'مستخدم معاينة');
    const changes = diffObjectFields(existing, nextUser, [
      { field: 'username', label: 'اسم المستخدم' },
      { field: 'fullName', label: 'الاسم الكامل' },
      { field: 'role', label: 'الصلاحية', format: roleLabel },
      { field: 'email', label: 'البريد الإلكتروني' },
      { field: 'isActive', label: 'حالة الحساب' },
      { field: 'mustChangePassword', label: 'فرض تغيير كلمة المرور' },
    ]);
    if (updates.passwordHash !== undefined && updates.passwordHash !== existing.passwordHash) {
      changes.push({
        field: 'password_redacted',
        label: 'كلمة المرور',
        oldValue: '••••••••',
        newValue: 'تم التحديث',
      });
    }
    this.state.users = this.state.users?.map(u => u.id === id ? nextUser : u);
    let actLog: SystemActivityLog | null = null;
    if (changes.length > 0) {
      actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'users',
        entityType: 'user',
        entityId: id,
        entityName: nextUser.username,
        description: `تعديل بيانات المستخدم "${nextUser.username}" (${changes.map(c => c.label).join('، ')})`,
        changes,
      });
    }
    this.notifyQueued(
      { type: 'user_upsert', data: nextUser, activityLog: actLog || undefined },
      () => {
        this.state.users = this.state.users?.map((u) => (u.id === id ? existing : u));
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true, error: undefined };
  }
  public deleteUser(id: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };
    const existing = this.getUserById(id);
    if (!existing) return { success: false, error: 'المستخدم غير موجود' };
    const roleLabel = existing.role === 'admin' ? 'مدير نظام' : existing.role === 'teacher' ? 'مدرس' : 'مستخدم معاينة';
    this.state.users = this.state.users?.filter(u => u.id !== id);
    const actLog = this.appendActivityLog({
      actionType: 'delete',
      sectionKey: 'users',
      entityType: 'user',
      entityId: id,
      entityName: existing.username,
      description: `حذف حساب المستخدم "${existing.username}" (${roleLabel})`,
      changes: [
        { field: 'username', label: 'اسم المستخدم', oldValue: existing.username, newValue: 'محذوف' },
        { field: 'role', label: 'الصلاحية', oldValue: roleLabel, newValue: 'محذوف' },
      ],
    });
    this.notifyQueued(
      { type: 'user_delete', userId: id, activityLog: actLog || undefined },
      () => {
        if (!this.state.users?.some((u) => u.id === existing.id)) {
          this.state.users = [...(this.state.users || []), existing];
        }
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true, error: undefined };
  }
  public toggleUserStatus(id: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };
    const u = this.getUserById(id);
    if (!u) return { success: false, error: 'المستخدم غير موجود' };
    const prevIsActive = u.isActive;
    const wasActive = u.isActive !== false;
    u.isActive = !wasActive;
    const actLog = this.appendActivityLog({
      actionType: 'update',
      sectionKey: 'users',
      entityType: 'user',
      entityId: id,
      entityName: u.username,
      description: `${u.isActive ? 'تفعيل' : 'تعطيل'} حساب المستخدم "${u.username}"`,
      changes: [
        {
          field: 'isActive',
          label: 'حالة الحساب',
          oldValue: wasActive ? 'مفعّل' : 'معطّل',
          newValue: u.isActive ? 'مفعّل' : 'معطّل',
        },
      ],
    });
    this.notifyQueued(
      { type: 'user_upsert', data: { ...u }, activityLog: actLog || undefined },
      () => {
        u.isActive = prevIsActive;
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return { success: true, newStatus: u?.isActive, error: undefined };
  }
  public getActiveAdminsCount() { return this.state.users?.filter(u => u.role === 'admin' && u.isActive).length || 0; }
  public canDeleteUser(id: string) { return { allowed: true, reason: undefined }; }
  public updateUserLastLogin(id: string) {
    const u = this.getUserById(id);
    if (u) {
      const prevLastLogin = u.lastLogin;
      u.lastLogin = new Date().toISOString();
      this.notifyQueued(
        { type: 'user_upsert', data: { ...u } },
        () => {
          u.lastLogin = prevLastLogin;
        }
      );
    }
  }

  public getPromotionLogs() { return this.state.promotionLogs || []; }
  public getCertificateTemplate() { if (!this.state.certificateTemplate) this.state.certificateTemplate = JSON.parse(JSON.stringify(DEFAULT_CERTIFICATE_CONFIG)); return this.state.certificateTemplate!; }
  public saveCertificateTemplate(c: any) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return;
    const prev = this.state.certificateTemplate;
    const next = { ...c, lastUpdated: new Date().toISOString() };
    const prevComparable = prev ? { ...prev, lastUpdated: undefined, templateImage: prev.templateImage ? 'attached' : 'none' } : null;
    const nextComparable = { ...next, lastUpdated: undefined, templateImage: next.templateImage ? 'attached' : 'none' };
    this.state.certificateTemplate = next;
    let actLog: SystemActivityLog | null = null;
    if (JSON.stringify(prevComparable) !== JSON.stringify(nextComparable)) {
      actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'templates',
        entityType: 'certificate_template',
        entityId: 'certificate_template',
        entityName: 'قالب الشهادة التكريمية',
        description: 'تحديث تصميم وإعدادات قالب الشهادة التكريمية',
        changes: [
          {
            field: 'templateImage',
            label: 'خلفية القالب',
            oldValue: prev?.templateImage ? 'مرفق (صورة)' : 'غير مرفق',
            newValue: next.templateImage ? 'مرفق (صورة)' : 'غير مرفق',
          },
          {
            field: 'elements',
            label: 'عناصر التصميم',
            oldValue: Array.isArray(prev?.elements) ? `${prev.elements.length} عنصر` : 'افتراضي',
            newValue: Array.isArray(next.elements) ? `${next.elements.length} عنصر` : 'محدث',
          },
        ],
      });
    }
    this.notifyQueued(
      { type: 'certificate_template', data: next, activityLog: actLog || undefined },
      () => {
        this.state.certificateTemplate = prev;
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
  }
  public resetCertificateTemplate() {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return this.getCertificateTemplate();
    const prev = this.state.certificateTemplate;
    const next = { ...JSON.parse(JSON.stringify(DEFAULT_CERTIFICATE_CONFIG)), templateImage: this.state.certificateTemplate?.templateImage };
    this.state.certificateTemplate = next;
    const actLog = this.appendActivityLog({
      actionType: 'update',
      sectionKey: 'templates',
      entityType: 'certificate_template',
      entityId: 'certificate_template',
      entityName: 'قالب الشهادة التكريمية',
      description: 'إعادة ضبط قالب الشهادة التكريمية إلى الإعدادات الافتراضية',
    });
    this.notifyQueued(
      { type: 'certificate_template', data: next, activityLog: actLog || undefined },
      () => {
        this.state.certificateTemplate = prev;
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return this.state.certificateTemplate!;
  }

  public getStudentCardTemplate(): StudentCardTemplateConfig {
    const rawSource =
      this.state.studentCardTemplate && Array.isArray(this.state.studentCardTemplate.elements)
        ? this.state.studentCardTemplate
        : DEFAULT_STUDENT_CARD_TEMPLATE;
    const copy: StudentCardTemplateConfig = JSON.parse(JSON.stringify(rawSource));
    const clampMargin = (val: unknown) =>
      typeof val === 'number' && Number.isFinite(val)
        ? Math.max(0, Math.min(25, Math.round(val * 10) / 10))
        : 0;
    copy.designMarginsMm = {
      top: clampMargin(copy.designMarginsMm?.top),
      right: clampMargin(copy.designMarginsMm?.right),
      bottom: clampMargin(copy.designMarginsMm?.bottom),
      left: clampMargin(copy.designMarginsMm?.left),
    };
    if (typeof copy.headerHeightPercent !== 'number' || !Number.isFinite(copy.headerHeightPercent)) {
      copy.headerHeightPercent = 25;
    }
    if (typeof copy.footerHeightPercent !== 'number' || !Number.isFinite(copy.footerHeightPercent)) {
      copy.footerHeightPercent = 20;
    }
    if (!copy.tableHeaderBgColor) {
      copy.tableHeaderBgColor = '#E1F2F7';
    }
    if (!copy.tableHeaderTextColor) {
      copy.tableHeaderTextColor = '#0F172A';
    }
    if (!copy.tableConfig || typeof copy.tableConfig !== 'object') {
      copy.tableConfig = {
        bodyRowHeightMode: 'auto',
        headerTextWrap: true,
        tableWidthPercent: 100,
        tableHorizontalAlign: 'center',
        columns: JSON.parse(JSON.stringify(DEFAULT_STUDENT_CARD_COLUMNS)),
      };
    } else {
      if (copy.tableConfig.headerTextWrap === undefined) {
        copy.tableConfig.headerTextWrap = true;
      }
      if (
        typeof copy.tableConfig.tableWidthPercent !== 'number' ||
        !Number.isFinite(copy.tableConfig.tableWidthPercent)
      ) {
        copy.tableConfig.tableWidthPercent = 100;
      }
      if (
        copy.tableConfig.tableHorizontalAlign !== 'center' &&
        copy.tableConfig.tableHorizontalAlign !== 'right' &&
        copy.tableConfig.tableHorizontalAlign !== 'left'
      ) {
        copy.tableConfig.tableHorizontalAlign = 'center';
      }
      if (!Array.isArray(copy.tableConfig.columns) || copy.tableConfig.columns.length === 0) {
        copy.tableConfig.columns = JSON.parse(JSON.stringify(DEFAULT_STUDENT_CARD_COLUMNS));
      }
    }
    if (Array.isArray(copy.elements)) {
      copy.elements = copy.elements.map((el) => {
        if (!el || el.type !== 'text' || el.richText === undefined) return el;
        const cleanRich = sanitizeRichTextLines(el.richText);
        if (cleanRich) return { ...el, richText: cleanRich };
        const rest = { ...el };
        delete rest.richText;
        return rest;
      });
    }
    return copy;
  }

  public async saveStudentCardTemplate(config: StudentCardTemplateConfig): Promise<{ success: boolean; error?: string }> {
    const perm = this.checkWritePermission();
    if (!perm.allowed) {
      return { success: false, error: perm.error || 'ليس لديك صلاحية لحفظ تصميم بطاقة الدرجات' };
    }
    const clampMargin = (val: unknown) =>
      typeof val === 'number' && Number.isFinite(val)
        ? Math.max(0, Math.min(25, Math.round(val * 10) / 10))
        : 0;
    const cleanTableConfig = config.tableConfig
      ? JSON.parse(JSON.stringify(config.tableConfig))
      : { bodyRowHeightMode: 'auto' as const, tableWidthPercent: 100, tableHorizontalAlign: 'center' as const };
    const sanitizedElements: StudentCardElement[] = JSON.parse(
      JSON.stringify(config.elements || [])
    ).map((el: StudentCardElement) => {
      if (!el || el.type !== 'text' || el.richText === undefined) return el;
      const cleanRich = sanitizeRichTextLines(el.richText);
      if (cleanRich) return { ...el, richText: cleanRich };
      const rest = { ...el };
      delete rest.richText;
      return rest;
    });
    const cleanHeaderBgByClass: Record<string, string> = {};
    if (config.tableHeaderBgColorsByClass && typeof config.tableHeaderBgColorsByClass === 'object') {
      for (const [clsKey, rawColor] of Object.entries(config.tableHeaderBgColorsByClass)) {
        if (typeof clsKey === 'string' && clsKey.trim() && typeof rawColor === 'string' && rawColor.trim()) {
          cleanHeaderBgByClass[clsKey.trim()] = rawColor.trim();
        }
      }
    }
    const cleanConfig: StudentCardTemplateConfig = {
      elements: sanitizedElements,
      designMarginsMm: {
        top: clampMargin(config.designMarginsMm?.top),
        right: clampMargin(config.designMarginsMm?.right),
        bottom: clampMargin(config.designMarginsMm?.bottom),
        left: clampMargin(config.designMarginsMm?.left),
      },
      headerHeightPercent:
        typeof config.headerHeightPercent === 'number' && Number.isFinite(config.headerHeightPercent)
          ? config.headerHeightPercent
          : 25,
      footerHeightPercent:
        typeof config.footerHeightPercent === 'number' && Number.isFinite(config.footerHeightPercent)
          ? config.footerHeightPercent
          : 20,
      tableHeaderBgColor: config.tableHeaderBgColor?.trim() || '#E1F2F7',
      ...(Object.keys(cleanHeaderBgByClass).length > 0
        ? { tableHeaderBgColorsByClass: cleanHeaderBgByClass }
        : {}),
      tableHeaderTextColor: config.tableHeaderTextColor?.trim() || '#0F172A',
      tableConfig: cleanTableConfig,
      lastUpdated: new Date().toISOString(),
      version: config.version || 1,
    };
    const prev = this.state.studentCardTemplate;
    const prevActivityLogs = [...(this.state.activityLogs || [])];
    const stripMeta = (cfg?: StudentCardTemplateConfig) =>
      cfg ? JSON.stringify({ ...cfg, lastUpdated: undefined }) : '';
    const hasChanged = stripMeta(prev) !== stripMeta(cleanConfig);
    this.state.studentCardTemplate = cleanConfig;
    try {
      let actLog: SystemActivityLog | null = null;
      if (hasChanged) {
        actLog = this.appendActivityLog({
          actionType: 'update',
          sectionKey: 'templates',
          entityType: 'student_card_template',
          entityId: 'student_card_template',
          entityName: 'قالب بطاقة درجات الطالب',
          description: `تحديث تصميم بطاقة درجات الطالب الفردية (${cleanConfig.elements.length} عنصر)`,
          changes: [
            {
              field: 'elements',
              label: 'عدد العناصر',
              oldValue: prev?.elements?.length ?? 0,
              newValue: cleanConfig.elements.length,
            },
            {
              field: 'tableHeaderBgColor',
              label: 'لون ترويسة الجدول',
              oldValue: prev?.tableHeaderBgColor || '#E1F2F7',
              newValue: cleanConfig.tableHeaderBgColor || '#E1F2F7',
            },
          ],
        });
      }
      await this.notify({
        type: 'settings',
        keys: ['student_card_template'],
        activityLog: actLog || undefined,
      });
      return { success: true };
    } catch (err: any) {
      this.state.studentCardTemplate = prev;
      this.state.activityLogs = prevActivityLogs;
      return { success: false, error: err?.message || 'فشل حفظ تصميم بطاقة الدرجات' };
    }
  }

  public async resetStudentCardTemplate(): Promise<StudentCardTemplateConfig> {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return this.getStudentCardTemplate();
    const prev = this.state.studentCardTemplate;
    const empty: StudentCardTemplateConfig = JSON.parse(JSON.stringify(DEFAULT_STUDENT_CARD_TEMPLATE));
    this.state.studentCardTemplate = empty;
    const actLog = this.appendActivityLog({
      actionType: 'update',
      sectionKey: 'templates',
      entityType: 'student_card_template',
      entityId: 'student_card_template',
      entityName: 'قالب بطاقة درجات الطالب',
      description: 'إعادة ضبط تصميم بطاقة درجات الطالب الفردية إلى الوضع الافتراضي',
    });
    await this.notify(
      {
        type: 'settings',
        keys: ['student_card_template'],
        activityLog: actLog || undefined,
      },
      () => {
        this.state.studentCardTemplate = prev;
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return JSON.parse(JSON.stringify(empty));
  }

  public getAdminCardTemplate(): StudentCardTemplateConfig {
    const rawSource =
      this.state.adminCardTemplate && Array.isArray(this.state.adminCardTemplate.elements)
        ? this.state.adminCardTemplate
        : DEFAULT_ADMIN_CARD_TEMPLATE;
    const copy: StudentCardTemplateConfig = JSON.parse(JSON.stringify(rawSource));
    const clampMargin = (val: unknown) =>
      typeof val === 'number' && Number.isFinite(val)
        ? Math.max(0, Math.min(25, Math.round(val * 10) / 10))
        : 0;
    copy.designMarginsMm = {
      top: clampMargin(copy.designMarginsMm?.top),
      right: clampMargin(copy.designMarginsMm?.right),
      bottom: clampMargin(copy.designMarginsMm?.bottom),
      left: clampMargin(copy.designMarginsMm?.left),
    };
    if (typeof copy.headerHeightPercent !== 'number' || !Number.isFinite(copy.headerHeightPercent)) {
      copy.headerHeightPercent = DEFAULT_ADMIN_CARD_TEMPLATE.headerHeightPercent ?? 11.5;
    }
    if (typeof copy.footerHeightPercent !== 'number' || !Number.isFinite(copy.footerHeightPercent)) {
      copy.footerHeightPercent = DEFAULT_ADMIN_CARD_TEMPLATE.footerHeightPercent ?? 10;
    }
    if (!copy.tableHeaderBgColor) {
      copy.tableHeaderBgColor = DEFAULT_ADMIN_CARD_TEMPLATE.tableHeaderBgColor || '#ffffff';
    }
    if (!copy.tableHeaderTextColor) {
      copy.tableHeaderTextColor = DEFAULT_ADMIN_CARD_TEMPLATE.tableHeaderTextColor || '#0F172A';
    }
    if (!copy.tableConfig || typeof copy.tableConfig !== 'object') {
      copy.tableConfig = JSON.parse(JSON.stringify(DEFAULT_ADMIN_CARD_TEMPLATE.tableConfig));
    } else {
      if (copy.tableConfig.headerTextWrap === undefined) {
        copy.tableConfig.headerTextWrap = true;
      }
      if (
        typeof copy.tableConfig.tableWidthPercent !== 'number' ||
        !Number.isFinite(copy.tableConfig.tableWidthPercent)
      ) {
        copy.tableConfig.tableWidthPercent = 100;
      }
      if (
        copy.tableConfig.tableHorizontalAlign !== 'center' &&
        copy.tableConfig.tableHorizontalAlign !== 'right' &&
        copy.tableConfig.tableHorizontalAlign !== 'left'
      ) {
        copy.tableConfig.tableHorizontalAlign = 'center';
      }
      if (!Array.isArray(copy.tableConfig.columns) || copy.tableConfig.columns.length === 0) {
        copy.tableConfig.columns = JSON.parse(JSON.stringify(DEFAULT_ADMIN_CARD_COLUMNS));
      }
    }
    return copy;
  }

  public async saveAdminCardTemplate(config: StudentCardTemplateConfig): Promise<{ success: boolean; error?: string }> {
    const perm = this.checkWritePermission();
    if (!perm.allowed) {
      return { success: false, error: perm.error || 'ليس لديك صلاحية لحفظ تصميم بطاقة درجات الإدارة' };
    }
    const clampMargin = (val: unknown) =>
      typeof val === 'number' && Number.isFinite(val)
        ? Math.max(0, Math.min(25, Math.round(val * 10) / 10))
        : 0;
    const cleanTableConfig = config.tableConfig
      ? JSON.parse(JSON.stringify(config.tableConfig))
      : JSON.parse(JSON.stringify(DEFAULT_ADMIN_CARD_TEMPLATE.tableConfig));
    const cleanConfig: StudentCardTemplateConfig = {
      elements: JSON.parse(JSON.stringify(config.elements || [])),
      designMarginsMm: {
        top: clampMargin(config.designMarginsMm?.top),
        right: clampMargin(config.designMarginsMm?.right),
        bottom: clampMargin(config.designMarginsMm?.bottom),
        left: clampMargin(config.designMarginsMm?.left),
      },
      headerHeightPercent:
        typeof config.headerHeightPercent === 'number' && Number.isFinite(config.headerHeightPercent)
          ? config.headerHeightPercent
          : (DEFAULT_ADMIN_CARD_TEMPLATE.headerHeightPercent ?? 11.5),
      footerHeightPercent:
        typeof config.footerHeightPercent === 'number' && Number.isFinite(config.footerHeightPercent)
          ? config.footerHeightPercent
          : (DEFAULT_ADMIN_CARD_TEMPLATE.footerHeightPercent ?? 10),
      tableHeaderBgColor:
        config.tableHeaderBgColor?.trim() || DEFAULT_ADMIN_CARD_TEMPLATE.tableHeaderBgColor || '#ffffff',
      tableHeaderTextColor:
        config.tableHeaderTextColor?.trim() || DEFAULT_ADMIN_CARD_TEMPLATE.tableHeaderTextColor || '#0F172A',
      tableConfig: cleanTableConfig,
      lastUpdated: new Date().toISOString(),
      version: config.version || 1,
    };
    const prev = this.state.adminCardTemplate;
    const prevActivityLogs = [...(this.state.activityLogs || [])];
    const stripMeta = (cfg?: StudentCardTemplateConfig) =>
      cfg ? JSON.stringify({ ...cfg, lastUpdated: undefined }) : '';
    const hasChanged = stripMeta(prev) !== stripMeta(cleanConfig);
    this.state.adminCardTemplate = cleanConfig;
    try {
      let actLog: SystemActivityLog | null = null;
      if (hasChanged) {
        actLog = this.appendActivityLog({
          actionType: 'update',
          sectionKey: 'templates',
          entityType: 'admin_card_template',
          entityId: 'admin_card_template',
          entityName: 'قالب بطاقة درجات الإدارة',
          description: `تحديث تصميم بطاقة درجات الإدارة (${cleanConfig.elements.length} عنصر)`,
          changes: [
            {
              field: 'elements',
              label: 'عدد العناصر',
              oldValue: prev?.elements?.length ?? 0,
              newValue: cleanConfig.elements.length,
            },
            {
              field: 'tableHeaderBgColor',
              label: 'لون ترويسة الجدول',
              oldValue: prev?.tableHeaderBgColor || DEFAULT_ADMIN_CARD_TEMPLATE.tableHeaderBgColor || '#ffffff',
              newValue: cleanConfig.tableHeaderBgColor || DEFAULT_ADMIN_CARD_TEMPLATE.tableHeaderBgColor || '#ffffff',
            },
          ],
        });
      }
      await this.notify({
        type: 'settings',
        keys: ['admin_card_template'],
        activityLog: actLog || undefined,
      });
      return { success: true };
    } catch (err: any) {
      this.state.adminCardTemplate = prev;
      this.state.activityLogs = prevActivityLogs;
      return { success: false, error: err?.message || 'فشل حفظ تصميم بطاقة درجات الإدارة' };
    }
  }

  public async resetAdminCardTemplate(): Promise<StudentCardTemplateConfig> {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return this.getAdminCardTemplate();
    const prev = this.state.adminCardTemplate;
    const empty: StudentCardTemplateConfig = JSON.parse(JSON.stringify(DEFAULT_ADMIN_CARD_TEMPLATE));
    this.state.adminCardTemplate = empty;
    const actLog = this.appendActivityLog({
      actionType: 'update',
      sectionKey: 'templates',
      entityType: 'admin_card_template',
      entityId: 'admin_card_template',
      entityName: 'قالب بطاقة درجات الإدارة',
      description: 'إعادة ضبط تصميم بطاقة درجات الإدارة إلى الوضع الافتراضي',
    });
    await this.notify(
      {
        type: 'settings',
        keys: ['admin_card_template'],
        activityLog: actLog || undefined,
      },
      () => {
        this.state.adminCardTemplate = prev;
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return JSON.parse(JSON.stringify(empty));
  }

  public getTeacherGradeRecordTemplate(): TeacherGradeRecordTemplateConfig {
    if (
      !this.state.teacherGradeRecordTemplate ||
      !Array.isArray(this.state.teacherGradeRecordTemplate.elements)
    ) {
      return normalizeTeacherGradeRecordTemplate(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE);
    }
    return normalizeTeacherGradeRecordTemplate(this.state.teacherGradeRecordTemplate);
  }

  public async saveTeacherGradeRecordTemplate(
    config: TeacherGradeRecordTemplateConfig
  ): Promise<{ success: boolean; error?: string }> {
    const perm = this.checkWritePermission();
    if (!perm.allowed) {
      return {
        success: false,
        error: perm.error || 'ليس لديك صلاحية لحفظ تصميم سجل درجات المدرسين',
      };
    }

    const normalized = normalizeTeacherGradeRecordTemplate(config);
    const cleanConfig: TeacherGradeRecordTemplateConfig = {
      ...normalized,
      lastUpdated: new Date().toISOString(),
      version: config.version || 1,
    };

    const prev = this.state.teacherGradeRecordTemplate;
    const prevActivityLogs = [...(this.state.activityLogs || [])];
    const stripMeta = (cfg?: TeacherGradeRecordTemplateConfig) =>
      cfg ? JSON.stringify({ ...cfg, lastUpdated: undefined }) : '';
    const hasChanged = stripMeta(prev) !== stripMeta(cleanConfig);
    this.state.teacherGradeRecordTemplate = cleanConfig;

    try {
      let actLog: SystemActivityLog | null = null;
      if (hasChanged) {
        const visibleColsCount = Object.values(
          cleanConfig.tableConfig?.visibleGradeColumns || {}
        ).filter(Boolean).length;
        actLog = this.appendActivityLog({
          actionType: 'update',
          sectionKey: 'templates',
          entityType: 'teacher_grade_record_template',
          entityId: 'teacher_grade_record_template',
          entityName: 'قالب سجل درجات المدرسين',
          description: `تحديث تصميم وإعدادات سجل درجات المدرسين (${cleanConfig.elements.length} عنصر، ${visibleColsCount + 2} أعمدة ظاهرة)`,
          changes: [
            {
              field: 'elements',
              label: 'عدد العناصر',
              oldValue: prev?.elements?.length ?? 0,
              newValue: cleanConfig.elements.length,
            },
            {
              field: 'tableHeaderBgColor',
              label: 'لون ترويسة الجدول',
              oldValue: prev?.tableHeaderBgColor || '#E1F2F7',
              newValue: cleanConfig.tableHeaderBgColor || '#E1F2F7',
            },
          ],
        });
      }
      await this.notify({
        type: 'settings',
        keys: ['teacher_grade_record_template'],
        activityLog: actLog || undefined,
      });
      return { success: true };
    } catch (err: any) {
      this.state.teacherGradeRecordTemplate = prev;
      this.state.activityLogs = prevActivityLogs;
      return {
        success: false,
        error: err?.message || 'فشل حفظ تصميم سجل درجات المدرسين',
      };
    }
  }

  public async resetTeacherGradeRecordTemplate(): Promise<TeacherGradeRecordTemplateConfig> {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return this.getTeacherGradeRecordTemplate();
    const prev = this.state.teacherGradeRecordTemplate;
    const empty = normalizeTeacherGradeRecordTemplate(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE);
    this.state.teacherGradeRecordTemplate = empty;
    const actLog = this.appendActivityLog({
      actionType: 'update',
      sectionKey: 'templates',
      entityType: 'teacher_grade_record_template',
      entityId: 'teacher_grade_record_template',
      entityName: 'قالب سجل درجات المدرسين',
      description: 'إعادة ضبط تصميم وإعدادات سجل درجات المدرسين إلى الوضع الافتراضي',
    });
    await this.notify(
      {
        type: 'settings',
        keys: ['teacher_grade_record_template'],
        activityLog: actLog || undefined,
      },
      () => {
        this.state.teacherGradeRecordTemplate = prev;
        if (actLog) {
          this.state.activityLogs = (this.state.activityLogs || []).filter((l) => l.id !== actLog!.id);
        }
      }
    );
    return normalizeTeacherGradeRecordTemplate(empty);
  }

  public getAdminCardSequenceOrder(academicYearId: string): AdminCardSequenceOrderConfig | null {
    if (!academicYearId) return null;
    const saved = this.state.adminCardSequenceOrder?.[academicYearId];
    if (!saved) return null;
    return JSON.parse(JSON.stringify(saved));
  }

  public getAllAdminCardSequenceOrders(): Record<string, AdminCardSequenceOrderConfig> {
    return JSON.parse(JSON.stringify(this.state.adminCardSequenceOrder || {}));
  }

  public async saveAdminCardSequenceOrder(
    config: AdminCardSequenceOrderConfig
  ): Promise<{ success: boolean; error?: string; data?: AdminCardSequenceOrderConfig }> {
    const perm = this.checkWritePermission();
    if (!perm.allowed) {
      return { success: false, error: perm.error || 'ليس لديك صلاحية تعديل ترتيب التسلسل الإداري' };
    }
    if (!config?.academicYearId) {
      return { success: false, error: 'معرف العام الدراسي مطلوب لحفظ ترتيب التسلسل' };
    }

    const dedupeIds = (ids: unknown): string[] => {
      if (!Array.isArray(ids)) return [];
      const seen = new Set<string>();
      const out: string[] = [];
      for (const raw of ids) {
        if (typeof raw !== 'string') continue;
        const clean = raw.trim();
        if (!clean || seen.has(clean)) continue;
        seen.add(clean);
        out.push(clean);
      }
      return out;
    };

    const sanitizeStudentOrders = (
      raw: unknown
    ): Record<string, string[]> => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
      const out: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        const cleanKey = k.trim();
        if (!cleanKey) continue;
        const ids = dedupeIds(v);
        if (ids.length > 0) {
          out[cleanKey] = ids;
        }
      }
      return out;
    };

    const prevMap = this.state.adminCardSequenceOrder
      ? JSON.parse(JSON.stringify(this.state.adminCardSequenceOrder))
      : undefined;
    const prevActivityLogs = [...(this.state.activityLogs || [])];
    const prevEntry = prevMap?.[config.academicYearId];

    const mergedStudentOrders =
      config.studentOrdersBySection !== undefined
        ? sanitizeStudentOrders(config.studentOrdersBySection)
        : sanitizeStudentOrders(prevEntry?.studentOrdersBySection);

    const cleanConfig: AdminCardSequenceOrderConfig = {
      academicYearId: config.academicYearId,
      nonFinalSectionIds: dedupeIds(config.nonFinalSectionIds),
      finalSectionIds: dedupeIds(config.finalSectionIds),
      ...(Object.keys(mergedStudentOrders).length > 0
        ? { studentOrdersBySection: mergedStudentOrders }
        : {}),
      updatedAt: new Date().toISOString(),
    };

    const hasChanged =
      JSON.stringify(prevEntry?.nonFinalSectionIds || []) !==
        JSON.stringify(cleanConfig.nonFinalSectionIds) ||
      JSON.stringify(prevEntry?.finalSectionIds || []) !==
        JSON.stringify(cleanConfig.finalSectionIds) ||
      JSON.stringify(prevEntry?.studentOrdersBySection || {}) !==
        JSON.stringify(cleanConfig.studentOrdersBySection || {});

    this.state.adminCardSequenceOrder = {
      ...(this.state.adminCardSequenceOrder || {}),
      [cleanConfig.academicYearId]: cleanConfig,
    };

    try {
      let actLog: SystemActivityLog | null = null;
      if (hasChanged || !prevEntry) {
        actLog = this.appendActivityLog({
          actionType: 'update',
          sectionKey: 'templates',
          entityType: 'admin_card_sequence_order',
          entityId: cleanConfig.academicYearId,
          entityName: 'ترتيب تسلسل بطاقة درجات الإدارة',
          description: `تحديث وحفظ ترتيب تسلسل الصفوف والشعب لبطاقة درجات الإدارة (${cleanConfig.nonFinalSectionIds.length} شعبة غير منتهية، ${cleanConfig.finalSectionIds.length} شعبة منتهية)`,
        });
      }
      await this.notify({
        type: 'settings',
        keys: ['admin_card_sequence_order'],
        activityLog: actLog || undefined,
      });
      return { success: true, data: JSON.parse(JSON.stringify(cleanConfig)) };
    } catch (err: any) {
      this.state.adminCardSequenceOrder = prevMap;
      this.state.activityLogs = prevActivityLogs;
      return { success: false, error: err?.message || 'فشل حفظ ترتيب التسلسل الإداري' };
    }
  }

  public async saveSectionStudentOrder(
    academicYearId: string,
    classId: string,
    sectionId: string,
    orderedStudentIds: string[]
  ): Promise<{ success: boolean; error?: string; data?: AdminCardSequenceOrderConfig }> {
    const perm = this.checkWritePermission();
    if (!perm.allowed) {
      return { success: false, error: perm.error || 'ليس لديك صلاحية تعديل ترتيب الطلاب' };
    }
    if (!academicYearId || !classId) {
      return { success: false, error: 'معرف العام الدراسي والصف مطلوبان لحفظ ترتيب الطلاب' };
    }
    const sectionKey = `${classId}__${sectionId || ''}`;
    const seen = new Set<string>();
    const cleanIds: string[] = [];
    for (const raw of orderedStudentIds || []) {
      if (typeof raw !== 'string') continue;
      const id = raw.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      cleanIds.push(id);
    }

    const prevMap = this.state.adminCardSequenceOrder
      ? JSON.parse(JSON.stringify(this.state.adminCardSequenceOrder))
      : undefined;
    const prevActivityLogs = [...(this.state.activityLogs || [])];
    const existing = prevMap?.[academicYearId];

    const nextOrders: Record<string, string[]> = {
      ...(existing?.studentOrdersBySection || {}),
    };
    if (cleanIds.length > 0) {
      nextOrders[sectionKey] = cleanIds;
    } else {
      delete nextOrders[sectionKey];
    }

    const nextConfig: AdminCardSequenceOrderConfig = {
      academicYearId,
      nonFinalSectionIds: Array.isArray(existing?.nonFinalSectionIds) ? existing.nonFinalSectionIds : [],
      finalSectionIds: Array.isArray(existing?.finalSectionIds) ? existing.finalSectionIds : [],
      ...(Object.keys(nextOrders).length > 0 ? { studentOrdersBySection: nextOrders } : {}),
      updatedAt: new Date().toISOString(),
    };

    const className = this.state.classes.find((c) => c.id === classId)?.name || classId;
    const sectionName = this.state.sections.find((s) => s.id === sectionId)?.name || 'بدون شعبة';

    this.state.adminCardSequenceOrder = {
      ...(this.state.adminCardSequenceOrder || {}),
      [academicYearId]: nextConfig,
    };

    try {
      const actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'templates',
        entityType: 'admin_card_sequence_order',
        entityId: `${academicYearId}__${sectionKey}`,
        entityName: `ترتيب طلاب ${className} – ${sectionName}`,
        description: `حفظ ترتيب وتسلسل طلاب ${className} – ${sectionName} (${cleanIds.length} طالب) واعتماده مرجعاً موحداً لجميع الأقسام`,
      });
      await this.notify({
        type: 'settings',
        keys: ['admin_card_sequence_order'],
        activityLog: actLog || undefined,
      });
      return { success: true, data: JSON.parse(JSON.stringify(nextConfig)) };
    } catch (err: any) {
      this.state.adminCardSequenceOrder = prevMap;
      this.state.activityLogs = prevActivityLogs;
      return { success: false, error: err?.message || 'فشل حفظ ترتيب الطلاب' };
    }
  }

  public async resetSectionStudentOrder(
    academicYearId: string,
    classId: string,
    sectionId: string
  ): Promise<{ success: boolean; error?: string; data?: AdminCardSequenceOrderConfig }> {
    return this.saveSectionStudentOrder(academicYearId, classId, sectionId, []);
  }

  public async resetAdminCardSequenceOrder(
    academicYearId: string
  ): Promise<{ success: boolean; error?: string }> {
    const perm = this.checkWritePermission();
    if (!perm.allowed) {
      return { success: false, error: perm.error || 'ليس لديك صلاحية إعادة ضبط ترتيب التسلسل' };
    }
    if (!academicYearId) {
      return { success: false, error: 'معرف العام الدراسي مطلوب' };
    }
    const prevMap = this.state.adminCardSequenceOrder
      ? JSON.parse(JSON.stringify(this.state.adminCardSequenceOrder))
      : undefined;
    const prevActivityLogs = [...(this.state.activityLogs || [])];
    const nextMap = { ...(this.state.adminCardSequenceOrder || {}) };
    delete nextMap[academicYearId];
    this.state.adminCardSequenceOrder = nextMap;

    try {
      const actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'templates',
        entityType: 'admin_card_sequence_order',
        entityId: academicYearId,
        entityName: 'ترتيب تسلسل بطاقة درجات الإدارة',
        description: 'إعادة ضبط ترتيب تسلسل بطاقة درجات الإدارة إلى الترتيب الافتراضي للصفوف والشعب',
      });
      await this.notify({
        type: 'settings',
        keys: ['admin_card_sequence_order'],
        activityLog: actLog || undefined,
      });
      return { success: true };
    } catch (err: any) {
      this.state.adminCardSequenceOrder = prevMap;
      this.state.activityLogs = prevActivityLogs;
      return { success: false, error: err?.message || 'فشل إعادة ضبط ترتيب التسلسل' };
    }
  }

  public async createManualBackup() {
    if (!this.isElectron) return { success: false, error: 'Not Electron' };
    const res = await window.electronAPI!.db.createBackup();
    await this.syncBackupInfo();
    this.notifyListenersOnly();
    return res;
  }

  public exportJSON() { 
    const { settings, users, ...restState } = this.state;
    
    const safeSettings = { ...settings };
    delete safeSettings.accessCodeHash;
    delete safeSettings.accessCodeSalt;

    const safeUsers = (users || []).map(u => {
      const { passwordHash, salt, ...safeUser } = u as any;
      return safeUser;
    });

    return JSON.stringify({ 
      ...restState, 
      settings: safeSettings,
      users: safeUsers,
      lastBackupDate: new Date().toISOString(),
      exportType: 'school_grades_backup_v3'
    }, null, 2); 
  }

  public async importJSON(json: string): Promise<{ success: boolean; message: string }> {
    const perm = this.checkWritePermission();
    if (!perm.allowed) {
      return { success: false, message: perm.error || 'ليس لديك صلاحية استيراد البيانات' };
    }
    try { 
      if (!json || typeof json !== 'string') {
        return { success: false, message: 'محتوى الملف غير صالح' };
      }

      const parsed = JSON.parse(json);
      
      // Structure Validation
      if (!parsed || typeof parsed !== 'object') {
        return { success: false, message: 'تنسيق الملف ليس كائن JSON صالح' };
      }

      if (!Array.isArray(parsed.academicYears) || !Array.isArray(parsed.classes) || !Array.isArray(parsed.students)) {
        return { success: false, message: 'ملف النسخة الاحتياطية غير صالح أو يفتقر إلى السجلات الأساسية (الأعوام، الصفوف، الطلاب)' };
      }

      // Validate Academic Years
      const ayMap = new Set(parsed.academicYears.map((y: any) => y.id));
      if (ayMap.size !== parsed.academicYears.length) {
        return { success: false, message: 'الملف يحتوي على معرّفات مكررة للأعوام الدراسية' };
      }

      // Validate Classes
      const classMap = new Set();
      for (const c of parsed.classes) {
        if (!c.id || !c.name) return { success: false, message: 'بيانات بعض الصفوف الدراسية غير مكتملة' };
        if (classMap.has(c.id)) return { success: false, message: `معرف الصف المكرر: ${c.id}` };
        classMap.add(c.id);
        if (c.academicYearId && !ayMap.has(c.academicYearId)) {
          return { success: false, message: `الصف "${c.name}" يرتبط بعام دراسي غير موجود بالملف` };
        }
      }

      // Validate Sections & Subjects
      const sectionMap = new Set();
      if (Array.isArray(parsed.sections)) {
        for (const s of parsed.sections) {
          if (!s.id) return { success: false, message: 'بيانات الشعب تحتوي على معرّف مفقود' };
          if (sectionMap.has(s.id)) return { success: false, message: `معرف الشعبة مكرر: ${s.id}` };
          sectionMap.add(s.id);
        }
      }

      const subjectMap = new Set();
      if (Array.isArray(parsed.subjects)) {
        for (const sub of parsed.subjects) {
          if (!sub.id) return { success: false, message: 'بيانات المواد تحتوي على معرّف مفقود' };
          if (subjectMap.has(sub.id)) return { success: false, message: `معرف المادة مكرر: ${sub.id}` };
          subjectMap.add(sub.id);
        }
      }

      // Validate Students
      const studentMap = new Set();
      for (const st of parsed.students) {
        if (!st.id || !st.name) return { success: false, message: 'بيانات بعض الطلاب غير مكتملة (الاسم أو المعرّف مفقود)' };
        if (studentMap.has(st.id)) return { success: false, message: `معرف الطالب مكرر: ${st.id}` };
        studentMap.add(st.id);
        if (st.academicYearId && !ayMap.has(st.academicYearId)) {
          return { success: false, message: `الطالب "${st.name}" يرتبط بعام دراسي غير موجود` };
        }
      }

      // Validate Grades Numerical Bounds
      const gradesArray = Array.isArray(parsed.grades) ? parsed.grades : Object.values(parsed.grades || {});
      for (const g of gradesArray as any[]) {
        if (!g.id) continue;
        const numFields = ['term1Score', 'midtermScore', 'term2Score', 'termYearlyScore', 'finalExamScore', 'finalScore', 'secondRoundScore', 'secondRoundFinalScore'];
        for (const f of numFields) {
          const val = g[f];
          if (val !== null && val !== undefined) {
            if (typeof val !== 'number' || !Number.isFinite(val) || val < 0 || val > 100) {
              return { success: false, message: `الدرجة المدخلة غير صالحة في السجل ${g.id} (الحقل: ${f}, القيمة: ${val})` };
            }
          }
        }
      }

      // Safety backup in Electron environment before applying changes
      if (this.isElectron) {
        await this.createManualBackup();
      }

      const prevState = {
        ...this.state,
        activityLogs: [...(this.state.activityLogs || [])],
      };

      // Preserve active user accounts and existing security secrets
      const currentUsers = this.state.users || [];
      const importedUsers = Array.isArray(parsed.users) ? parsed.users : [];
      
      const mergedUsers = [...currentUsers];
      for (const impUser of importedUsers) {
        if (!impUser.id) continue;
        const existingIdx = mergedUsers.findIndex(u => u.id === impUser.id);
        if (existingIdx >= 0) {
          mergedUsers[existingIdx] = {
            ...mergedUsers[existingIdx],
            username: impUser.username || mergedUsers[existingIdx].username,
            email: impUser.email !== undefined ? impUser.email : mergedUsers[existingIdx].email,
            mustChangePassword: !!impUser.mustChangePassword
          };
        } else {
          mergedUsers.push({
            id: impUser.id,
            username: impUser.username || 'imported_user',
            role: impUser.role === 'admin' ? 'admin' : 'user',
            isActive: impUser.isActive !== false,
            mustChangePassword: true,
            createdAt: impUser.createdAt || new Date().toISOString(),
            email: impUser.email || undefined
          });
        }
      }

      const preservedLogs = Array.isArray(parsed.activityLogs)
        ? parsed.activityLogs
        : prevState.activityLogs;

      this.state = {
        ...parsed,
        users: mergedUsers,
        activityLogs: preservedLogs,
        settings: {
          ...this.state.settings,
          ...(parsed.settings || {}),
          isAccessCodeConfigured: this.state.settings.isAccessCodeConfigured,
          accessCodeHash: this.state.settings.accessCodeHash,
          accessCodeSalt: this.state.settings.accessCodeSalt,
        },
        version: parsed.version || this.state.version || '1.0.0',
        lastBackupDate: new Date().toISOString()
      };

      const actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'backup',
        entityType: 'json_import',
        entityId: 'backup_import',
        entityName: 'استيراد نسخة احتياطية (JSON)',
        description: `استيراد وتحديث بيانات النظام من ملف JSON (${parsed.students.length} طالب، ${parsed.classes.length} صف، ${gradesArray.length} سجل درجات)`,
        changes: [
          { field: 'students', label: 'عدد الطلاب المستوردين', oldValue: prevState.students.length, newValue: parsed.students.length },
          { field: 'classes', label: 'عدد الصفوف المستوردة', oldValue: prevState.classes.length, newValue: parsed.classes.length },
          { field: 'grades', label: 'سجلات الدرجات المستوردة', oldValue: Object.keys(prevState.grades || {}).length, newValue: gradesArray.length },
        ],
        metadata: { count: parsed.students.length },
      });

      try {
        await this.notify({
          type: 'full_sync',
          activityLogs: actLog ? [actLog] : undefined,
        }); // Explicit full sync only on JSON import
        if (this.isElectron && this.state.activityLogs && this.state.activityLogs.length > LocalStorageEngine.MAX_IN_MEMORY_ACTIVITY_LOGS) {
          this.state.activityLogs = this.state.activityLogs.slice(0, LocalStorageEngine.MAX_IN_MEMORY_ACTIVITY_LOGS);
        }
        return { success: true, message: 'تم استيراد البيانات وتحديث النظام بنجاح دون المساس بحسابات وأسرار المستخدمين.' }; 
      } catch (persistErr: any) {
        this.state = prevState;
        this.notifyListenersOnly();
        return { success: false, message: `فشلت عملية حفظ البيانات المستوردة: ${persistErr.message || 'خطأ في قاعدة البيانات'}` };
      }
    } catch(e: any) { 
      return { success: false, message: `خطأ في تحليل ومعالجة ملف النسخة الاحتياطية: ${e.message || 'ملف غير صالح'}` }; 
    } 
  }

  public async exportSQLiteScript() { 
    if (this.isElectron) {
      return await window.electronAPI!.db.exportSql();
    }
    return "-- SQL export is only available in Desktop version\nSELECT 'N/A';"; 
  }

  public async restoreDbFromFile() {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error || 'ليس لديك صلاحية استعادة قاعدة البيانات' };
    if (!this.isElectron) return { success: false, message: 'متاح فقط في نسخة ويندوز' };
    
    const res = await window.electronAPI!.db.restoreDb();
    if (res.success) {
      await this.loadFromSqlite();
      const actLog = this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'backup',
        entityType: 'sqlite_restore',
        entityId: 'sqlite_restore',
        entityName: 'استعادة قاعدة بيانات SQLite',
        description: 'استعادة قاعدة البيانات الكاملة من ملف نسخة احتياطية',
      });
      await this.notify({
        type: 'activity_log_only',
        activityLog: actLog || undefined,
      });
    }
    return res;
  }

  public completeSeedData() { return { newSubjectsCount: 0, newStudentsCount: 0, newGradesCount: 0 }; }
}

export const db = new LocalStorageEngine();
