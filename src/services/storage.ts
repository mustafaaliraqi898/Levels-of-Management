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



const STORAGE_KEY = 'school_grades_offline_db_v3';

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

export const DEFAULT_STUDENT_CARD_COLUMNS = [
  { id: 'col-subj', dataSource: 'subject' as const, label: 'المادة', widthMm: 28, isVerticalHeader: false, align: 'center' as const },
  { id: 'col-t1', dataSource: 'term1' as const, label: 'معدل الفصل الأول', widthMm: 13.5, isVerticalHeader: true, align: 'center' as const },
  { id: 'col-mid', dataSource: 'midterm' as const, label: 'درجة نصف السنة', widthMm: 13.5, isVerticalHeader: true, align: 'center' as const },
  { id: 'col-t2', dataSource: 'term2' as const, label: 'معدل الفصل الثاني', widthMm: 14, isVerticalHeader: true, align: 'center' as const },
  { id: 'col-yr', dataSource: 'yearly' as const, label: 'معدل السعي السنوي', widthMm: 14, isVerticalHeader: true, align: 'center' as const },
  { id: 'col-finEx', dataSource: 'finalExam' as const, label: 'درجة الامتحان النهائي', widthMm: 14, isVerticalHeader: true, align: 'center' as const },
  { id: 'col-fin', dataSource: 'final' as const, label: 'الدرجة النهائية', widthMm: 13, isVerticalHeader: true, align: 'center' as const },
  { id: 'col-notes', dataSource: 'notes' as const, label: 'الملاحظات', widthMm: 28, isVerticalHeader: false, align: 'center' as const },
];

export const DEFAULT_STUDENT_CARD_TEMPLATE: StudentCardTemplateConfig = {
  elements: [],
  designMarginsMm: { top: 0, right: 0, bottom: 0, left: 0 },
  headerHeightPercent: 25,
  footerHeightPercent: 20,
  tableHeaderBgColor: '#E1F2F7',
  tableHeaderTextColor: '#0F172A',
  tableConfig: {
    bodyRowHeightMode: 'auto',
    headerTextWrap: true,
    tableWidthPercent: 100,
    tableHorizontalAlign: 'center',
    columns: DEFAULT_STUDENT_CARD_COLUMNS,
  },
  version: 1,
};

export const DEFAULT_ADMIN_SCHOOL_NAME_ELEMENT_ID = 'admin-header-school-name';
export const DEFAULT_ADMIN_SCHOOL_NAME_TEXT = 'ادارة\nاعدادية داقوق للبنين';

export const createDefaultAdminSchoolNameElement = (): StudentCardElement => ({
  id: DEFAULT_ADMIN_SCHOOL_NAME_ELEMENT_ID,
  type: 'text',
  zone: 'header',
  text: DEFAULT_ADMIN_SCHOOL_NAME_TEXT,
  x: 25,
  y: 2,
  width: 50,
  height: 9,
  fontFamily: 'Cairo',
  fontSize: 12,
  fontWeight: 'bold',
  fontColor: '#0F172A',
  textAlign: 'center',
  verticalAlign: 'middle',
  zIndex: 10,
  visible: true,
});

export const DEFAULT_ADMIN_CARD_TEMPLATE: StudentCardTemplateConfig = {
  elements: [createDefaultAdminSchoolNameElement()],
  designMarginsMm: { top: 0, right: 0, bottom: 0, left: 0 },
  headerHeightPercent: 25,
  footerHeightPercent: 20,
  tableHeaderBgColor: '#E1F2F7',
  tableHeaderTextColor: '#0F172A',
  tableConfig: {
    bodyRowHeightMode: 'auto',
    headerTextWrap: true,
    tableWidthPercent: 100,
    tableHorizontalAlign: 'center',
    columns: DEFAULT_STUDENT_CARD_COLUMNS,
  },
  version: 1,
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

export class LocalStorageEngine {
  private state: DatabaseState;
  private listeners: Set<() => void> = new Set();
  private isElectron = typeof window !== 'undefined' && !!(window.electronAPI && window.electronAPI.isElectron);
  private isReady = false;
  private isPromotionExecuting = false;
  private syncedActivityLogIds = new Set<string>();
  private activityLogsRevision = 0;
  private initPromise: Promise<void>;
  private dbError: string | null = null;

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
          await this.loadFromSqlite();
          await this.syncBackupInfo();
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
      this.state = this.loadFromStorage();
      // Browser demo seeding if empty
      if (!this.state.users || this.state.users.length === 0) {
        completeDemoSeedData(this.state);
      }
      try {
        const img = await loadTemplateImageFromDB();
        if (img && this.state.certificateTemplate) {
          this.state.certificateTemplate.templateImage = img;
          this.notify(false);
        }
      } catch (e) {
        console.warn('Template image load error', e);
      }
    }
    await this.migrateClassesToAcademicYears();
    setActiveNumeralStyle(this.state.settings.numeralStyle);
    this.isReady = true;
    this.syncSystemNotifications(true);
    this.notify(false);
  }

  public clearAdminDataForTeacher(): void {
    this.state = this.getInitialEmptyState();
    this.notify(false);
  }

  public async reloadDataFromSqlite(): Promise<void> {
    if (!this.isElectron) return;
    await this.loadFromSqlite();
    setActiveNumeralStyle(this.state.settings.numeralStyle);
    await this.syncBackupInfo();
    this.notify(false);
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
      await this.notify(true);
    }
  }

  private async syncBackupInfo() {
    if (!this.isElectron) return;
    try {
      const currentUser = await window.electronAPI!.auth.getCurrentUser();
      if (currentUser?.role !== 'admin') return;
      const info = await window.electronAPI!.db.getBackupsInfo();
      this.state.lastAutoBackupDate = info.lastBackup || undefined;
      this.state.backupsCount = info.backupsCount;
    } catch (e) { console.error('Backup info sync error', e); }
  }

  private async loadFromSqlite() {
    const db = window.electronAPI!.db;
    try {
      const currentUser = await window.electronAPI!.auth.getCurrentUser();
      if (!currentUser || currentUser.role === 'teacher') {
        // No authenticated user or a teacher session: keep all administrator records out of renderer memory.
        this.state = this.getInitialEmptyState();
        return;
      }
      const data = await db.loadAll();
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
      this.state.students = (data.students || []).map((s: any) => ({
        ...s,
        status: (s.status === 'affiliated' ? 'affiliated' : 'regular') as StudentStatus,
        notes: s.notes || undefined,
        registrationNumber: (s.registrationNumber !== null && s.registrationNumber !== undefined) ? s.registrationNumber : undefined,
        isGeneralExempt: !!s.isGeneralExempt,
        individualExemptions: s.individualExemptions ? JSON.parse(s.individualExemptions) : []
      }));
      const gradeMap: Record<string, GradeRecord> = {};
      (data.grades || []).forEach((g: any) => {
        gradeMap[g.id] = { ...g, auditHistory: g.auditHistory ? JSON.parse(g.auditHistory) : [], isIndividualExempt: !!g.isIndividualExempt };
      });
      this.state.grades = gradeMap;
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
        }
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
    } catch (e) { console.error('Load from SQLite error', e); }
  }

  private async persistToSqlite(
    state: DatabaseState,
    updatedEntity?: { type: 'grade'; data: GradeRecord; activityLog?: SystemActivityLog }
  ) {
    if (!this.isElectron || !this.isReady) return;
    const db = window.electronAPI!.db;
    try {
      // OPTIMIZATION: If we have a specific entity to update, only update that one for performance
      if (updatedEntity && updatedEntity.type === 'grade') {
        await db.upsertGrade(updatedEntity.data);
        if (updatedEntity.activityLog && db.insertActivityLog) {
          await db.insertActivityLog(updatedEntity.activityLog);
          this.syncedActivityLogIds.add(updatedEntity.activityLog.id);
          if (this.state.activityLogs && this.state.activityLogs.length > 10) {
            this.state.activityLogs = this.state.activityLogs.slice(0, 10);
          }
        }
        return;
      }

      await db.saveSettings('app_settings', state.settings);
      await db.saveSettings('database_version', state.version);
      if (state.settings.isAccessCodeConfigured) {
        await db.saveSettings('security_access_code', {
          isConfigured: true,
          hash: state.settings.accessCodeHash,
          salt: state.settings.accessCodeSalt,
          createdAt: state.settings.accessCodeCreatedAt,
        });
      }
      for (const u of state.users || []) await db.upsertUser(u);
      for (const y of state.academicYears) await db.upsertYear(y);
      for (const c of state.classes) await db.upsertClass(c);
      for (const s of state.sections) await db.upsertSection(s);
      for (const sub of state.subjects) await db.upsertSubject(sub);
      for (const stu of state.students) await db.upsertStudent(stu);
      for (const g of Object.values(state.grades)) await db.upsertGrade(g);
      for (const s of Object.values(state.exemptionSettings || {})) await db.saveExemptionSettings(s);
      for (const s of Object.values(state.decisionSettings || {})) await db.saveDecisionSettings(s);
      for (const g of Object.values(state.decisionGrants || {})) await db.upsertDecisionGrant(g);
      if (state.certificateTemplate) {
        const { templateImage, ...configOnly } = state.certificateTemplate;
        await db.saveCertificateTemplate(configOnly, templateImage);
      }
      if (state.studentCardTemplate) {
        await db.saveSettings('student_card_template', state.studentCardTemplate);
      }
      if (state.adminCardTemplate) {
        await db.saveSettings('admin_card_template', state.adminCardTemplate);
      }
      if (state.teacherGradeRecordTemplate) {
        await db.saveSettings('teacher_grade_record_template', state.teacherGradeRecordTemplate);
      }
      if (state.adminCardSequenceOrder) {
        await db.saveSettings('admin_card_sequence_order', state.adminCardSequenceOrder);
      }
      if (state.ministerialEligibilitySettings) {
        await db.saveSettings('ministerial_eligibility_settings', state.ministerialEligibilitySettings);
      }
      if (state.ministerialAssistanceGrants) {
        await db.saveSettings('ministerial_assistance_grants', state.ministerialAssistanceGrants);
      }
      if (state.systemNotifications) {
        await db.saveSettings('system_notifications', state.systemNotifications);
      }
      for (const l of state.promotionLogs || []) await db.upsertPromotionLog(l);
      if (db.insertActivityLog) {
        for (const actLog of state.activityLogs || []) {
          if (!this.syncedActivityLogIds.has(actLog.id)) {
            await db.insertActivityLog(actLog);
            this.syncedActivityLogIds.add(actLog.id);
          }
        }
        if (this.state.activityLogs && this.state.activityLogs.length > 10) {
          this.state.activityLogs = this.state.activityLogs.slice(0, 10);
        }
      }
    } catch (e) {
      console.error('SQLite persist error', e);
      throw new Error(`فشل الحفظ في قاعدة البيانات: ${e instanceof Error ? e.message : 'خطأ غير معروف'}`);
    }
  }

  private loadFromStorage(): DatabaseState {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      if (data) {
        const parsed = JSON.parse(data);
        if (parsed.academicYears && parsed.grades) {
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
          return parsed;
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

  private async notify(
    persistOrEntity: { type: 'grade'; data: GradeRecord; activityLog?: SystemActivityLog } | boolean = true
  ) {
    const shouldPersist = persistOrEntity !== false;
    const entity = typeof persistOrEntity === 'object' ? persistOrEntity : undefined;
    
    if (shouldPersist) {
      await this.persistToDisk(this.state, entity);
    }
    requestAnimationFrame(() => this.listeners.forEach(cb => cb()));
  }

  private async persistToDisk(
    state: DatabaseState,
    updatedEntity?: { type: 'grade'; data: GradeRecord; activityLog?: SystemActivityLog }
  ) {
    if (this.isElectron) {
      await this.persistToSqlite(state, updatedEntity);
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, certificateTemplate: state.certificateTemplate ? { ...state.certificateTemplate, templateImage: undefined } : undefined }));
    }
  }

  private appendActivityLog(input: Parameters<typeof buildActivityLog>[0]): SystemActivityLog | null {
    const log = buildActivityLog(input);
    const currentLogs = this.state.activityLogs || [];
    if (isDuplicateRecentLog(currentLogs, log)) {
      return null;
    }
    this.state.activityLogs = [log, ...currentLogs];
    this.activityLogsRevision++;
    return log;
  }

  private async persistStandaloneActivityLogInElectron(log: SystemActivityLog | null): Promise<void> {
    if (!log || !this.isElectron || !this.isReady) return;
    if (window.electronAPI?.db?.insertActivityLog && !this.syncedActivityLogIds.has(log.id)) {
      await window.electronAPI.db.insertActivityLog(log);
      this.syncedActivityLogIds.add(log.id);
      if (this.state.activityLogs && this.state.activityLogs.length > 10) {
        this.state.activityLogs = this.state.activityLogs.slice(0, 10);
      }
    }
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

  private persistNotificationsOnly(): void {
    const list = this.state.systemNotifications || [];
    if (this.isElectron && this.isReady) {
      if (window.electronAPI?.db?.saveSettings) {
        window.electronAPI.db
          .saveSettings('system_notifications', list)
          .catch((e) => console.warn('Failed persisting system_notifications:', e));
      }
    } else if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            ...this.state,
            certificateTemplate: this.state.certificateTemplate
              ? { ...this.state.certificateTemplate, templateImage: undefined }
              : undefined,
          })
        );
      } catch (e) {
        console.warn('Failed saving systemNotifications to localStorage:', e);
      }
    }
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

    this.state.systemNotifications = notifications;
    if (persist) {
      this.persistNotificationsOnly();
    }
    this.notify(false);
    return true;
  }

  public markNotificationAsRead(notificationId: string): void {
    const list = this.state.systemNotifications || [];
    const target = list.find((n) => n.id === notificationId);
    if (!target || target.isRead) return;

    const nowIso = new Date().toISOString();
    this.state.systemNotifications = list.map((n) =>
      n.id === notificationId ? { ...n, isRead: true, readAt: n.readAt || nowIso } : n
    );
    this.persistNotificationsOnly();
    this.notify(false);
  }

  public markAllNotificationsAsRead(): void {
    const list = this.state.systemNotifications || [];
    const hasUnread = list.some((n) => !n.isRead);
    if (!hasUnread) return;

    const nowIso = new Date().toISOString();
    this.state.systemNotifications = list.map((n) =>
      n.isRead ? n : { ...n, isRead: true, readAt: n.readAt || nowIso }
    );
    this.persistNotificationsOnly();
    this.notify(false);
  }

  public subscribe(cb: () => void) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
  public getState(): DatabaseState {
    return {
      ...this.state,
      grades: { ...this.state.grades },
      decisionGrants: { ...(this.state.decisionGrants || {}) },
      ministerialEligibilitySettings: { ...(this.state.ministerialEligibilitySettings || {}) },
      ministerialAssistanceGrants: { ...(this.state.ministerialAssistanceGrants || {}) },
      activityLogs: [...(this.state.activityLogs || [])],
      systemNotifications: [...(this.state.systemNotifications || [])],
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
  public async saveGradeField(ay: string, cl: string, sec: string, sub: string, st: string, field: string, fieldAr: string, val: number | null, reason?: string) {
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

    const prevState = { ...this.state.grades };
    const prevActivityLogs = [...(this.state.activityLogs || [])];
    try {
      this.state.grades = { ...this.state.grades, [key]: updated };
      this.revalidateStudentDecisionGrants(st, ay);
      const activityLog = this.appendActivityLog({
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
      await this.notify({ type: 'grade', data: updated, activityLog: activityLog || undefined });
      return { success: true, record: updated };
    } catch (error) {
      // Rollback memory state if persistence fails
      this.state.grades = prevState;
      this.state.activityLogs = prevActivityLogs;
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
    if (changes.length > 0) {
      this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'settings',
        entityType: 'system_settings',
        entityId: 'app_settings',
        entityName: 'إعدادات النظام والمدرسة',
        description: `تعديل إعدادات النظام (${changes.map((c) => c.label).join('، ')})`,
        changes,
      });
    }
    this.notify();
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
    this.appendActivityLog({
      actionType: 'update',
      sectionKey: 'settings',
      entityType: 'smtp_config',
      entityId: 'smtp',
      entityName: 'إعدادات البريد الإلكتروني (SMTP)',
      description: 'تحديث إعدادات خادم البريد الإلكتروني لاستعادة كلمات المرور',
      changes,
    });
    this.notify();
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
        this.appendActivityLog({
          actionType: 'update',
          sectionKey: 'settings',
          entityType: 'access_code',
          entityId: 'security_access_code',
          entityName: 'رمز الدخول الأمني',
          description: wasConfigured ? 'تحديث رمز الدخول الأمني للنظام' : 'تهيئة وتفعيل رمز الدخول الأمني للنظام',
          changes,
        });
        this.notify(true);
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
      this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'settings',
        entityType: 'access_code',
        entityId: 'security_access_code',
        entityName: 'رمز الدخول الأمني',
        description: wasConfigured ? 'تحديث رمز الدخول الأمني للنظام' : 'تهيئة وتفعيل رمز الدخول الأمني للنظام',
        changes,
      });

      this.notify(true);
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
    if (!prev?.isConfigured || changes.length > 0) {
      this.appendActivityLog({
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
    this.notify();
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

    if (!prev || changes.length > 0) {
      this.appendActivityLog({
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

    this.notify(true);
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
    this.appendActivityLog({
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

    this.notify(true);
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
    this.appendActivityLog({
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

    this.notify(true);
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
    if (!prev || changes.length > 0) {
      this.appendActivityLog({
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
    this.notify();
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
    this.appendActivityLog({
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

    this.notify(); return { success: true, grant: newGrant };
  }

  public revokeDecision(ay: string, cl: string, sec: string, st: string, sub: string, rd: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error, error: perm.error };

    const key = buildDecisionKey(ay, cl, sec, st, sub, rd);
    const existing = this.state.decisionGrants?.[key];
    if (!existing) return { success: false, message: 'القرار غير موجود' };
    if (this.state.decisionGrants) delete this.state.decisionGrants[key];
    if (this.isElectron) window.electronAPI!.db.deleteEntity('decision_grants', key).catch(e => console.error(e));

    const studentName = this.state.students.find((s) => s.id === st)?.name || st;
    const subjectName = this.state.subjects.find((s) => s.id === sub)?.name || sub;
    const roundAr = rd === 'round2' ? 'الدور الثاني' : 'الدور الأول';
    this.appendActivityLog({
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

    this.notify(); return { success: true, message: 'تم الإلغاء' };
  }

  public revalidateStudentDecisionGrants(st: string, ay: string) {
    if (!this.state.decisionGrants) return; let changed = false;
    Object.values(this.state.decisionGrants).forEach(g => {
      if (g.studentId === st && g.academicYearId === ay) {
        const grade = this.state.grades[buildGradeKey(ay, g.classId, g.sectionId, g.subjectId, st)];
        const score = g.round === 'round1' ? calculateFinalScore(grade?.termYearlyScore || 0, grade?.finalExamScore || 0, this.state.settings.roundingRule) : calculateSecondRoundFinalScore(grade?.termYearlyScore || 0, grade?.secondRoundScore || 0, this.state.settings.roundingRule);
        const pass = this.state.subjects.find(s => s.id === g.subjectId)?.passScore || 50;
        if (score === null || score >= pass) {
          delete this.state.decisionGrants![g.id]; if (this.isElectron) window.electronAPI!.db.deleteEntity('decision_grants', g.id).catch(e => console.error(e));
          changed = true;
        }
      }
    });
    if (changed) this.notify();
  }

  public addStudent(s: any, options?: { skipActivityLog?: boolean }) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };

    const cleanName = typeof s.name === 'string' ? s.name.trim() : '';
    if (!cleanName) {
      return { success: false, error: 'اسم الطالب مطلوب' };
    }

    const id = s.id || `stu-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const reg = s.registrationNumber ? String(s.registrationNumber).trim() : undefined;
    const phone = s.fatherPhone ? String(s.fatherPhone).trim() : undefined;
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
      sectionId: sec,
    };
    this.state.students.push(res);

    if (!options?.skipActivityLog) {
      const className = this.state.classes.find((c) => c.id === res.classId)?.name || res.classId || '';
      const sectionName = sec ? (this.state.sections.find((x) => x.id === sec)?.name || sec) : '';
      const academicYearName = this.state.academicYears.find((y) => y.id === res.academicYearId)?.name || '';
      this.appendActivityLog({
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
      this.notify();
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
    const sec = s.sectionId ? String(s.sectionId).trim() : '';
    const status: StudentStatus = s.status === 'affiliated' ? 'affiliated' : 'regular';
    const cleanStudent: Student = {
      ...s,
      name: typeof s.name === 'string' ? s.name.trim() : existing.name,
      status,
      registrationNumber: reg || undefined,
      fatherPhone: phone || undefined,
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
      { field: 'isGeneralExempt', label: 'الإعفاء العام' },
      { field: 'individualExemptions', label: 'مواد الإعفاء الفردي', format: (v) => subjectLookup(v) },
      { field: 'notes', label: 'ملاحظات' },
    ]);

    this.state.students = this.state.students.map(x => x.id === s.id ? cleanStudent : x);
    if (changes.length > 0) {
      this.appendActivityLog({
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
    this.notify();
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
      // 1. Persistence: atomic cascade delete in SQLite if running in Electron
      if (this.isElectron) {
        const result = await window.electronAPI!.db.deleteStudentCascade(id);
        if (result && result.success === false) {
          throw new Error('فشل تنفيذ حذف الطالب وسجلاته من قاعدة البيانات SQLite');
        }
      }

      // 2. Memory update: remove student
      this.state.students = this.state.students.filter(s => s.id !== id);
      
      // 3. Memory update: remove linked grades
      const remainingGrades: Record<string, GradeRecord> = {};
      Object.entries(this.state.grades).forEach(([k, g]) => { 
        if (g.studentId !== id) remainingGrades[k] = g; 
      });
      this.state.grades = remainingGrades;

      // 4. Memory update: remove linked decision grants
      const remainingGrants: Record<string, DecisionGrantRecord> = {};
      if (this.state.decisionGrants) {
        Object.entries(this.state.decisionGrants).forEach(([k, g]) => {
          if (g.studentId !== id) remainingGrants[k] = g;
        });
        this.state.decisionGrants = remainingGrants;
      }

      // 5. Memory update: remove linked ministerial assistance grants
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

      if (!this.isElectron) {
        // LocalStorage fallback (notify will handle full persistence to localStorage)
        await this.notify();
      } else {
        // Electron mode: persist standalone activity log to SQLite, then notify listeners
        await this.persistStandaloneActivityLogInElectron(log);
        this.notify(false);
      }

      return { success: true };
    } catch (error) {
      // Rollback memory state on failure
      this.state.students = prevState.students;
      this.state.grades = prevState.grades;
      this.state.decisionGrants = prevState.decisionGrants;
      this.state.ministerialAssistanceGrants = prevState.ministerialAssistanceGrants;
      this.state.activityLogs = prevState.activityLogs;
      console.error('Failed to delete student:', error);
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'فشل حذف الطالب من قاعدة البيانات' 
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

    s.classId = cl;
    s.sectionId = newSectionId;

    if (options?.isCorrection && oldClassId !== cl) {
      const updatedGrades: Record<string, GradeRecord> = {};
      Object.entries(this.state.grades).forEach(([k, g]) => {
        if (g.studentId === id && g.classId === oldClassId && g.academicYearId === s.academicYearId) {
          const newKey = buildGradeKey(g.academicYearId, cl, newSectionId, g.subjectId, id);
          updatedGrades[newKey] = {
            ...g,
            id: newKey,
            classId: cl,
            sectionId: newSectionId
          };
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

    this.appendActivityLog({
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

    this.notify(true);
    return { success: true, message: 'تم النقل بنجاح' };
  }

  public addStudentsBatch(list: any[]) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { addedCount: 0, rejectedCount: list?.length || 0, errors: [perm.error || 'غير مصرح'] };
    if (!Array.isArray(list) || list.length === 0) return { addedCount: 0, rejectedCount: 0, errors: [] };

    const addedStudents: Student[] = [];
    const errors: string[] = [];
    for (const s of list) {
      const res: any = this.addStudent(s, { skipActivityLog: true });
      if (res && res.id) {
        addedStudents.push(res as Student);
      } else {
        errors.push(res?.error || 'تعذر إضافة طالب');
      }
    }

    if (addedStudents.length > 0) {
      const sampleNames = addedStudents.slice(0, 5).map((st) => st.name).join('، ');
      const extraSuffix = addedStudents.length > 5 ? ` و${addedStudents.length - 5} آخرين` : '';
      const firstClass = this.state.classes.find((c) => c.id === addedStudents[0].classId)?.name;
      this.appendActivityLog({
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
      this.notify(true);
    }

    return { addedCount: addedStudents.length, rejectedCount: errors.length, errors };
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
    this.appendActivityLog({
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
    this.notify(true);
    return res;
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
    if (changes.length > 0) {
      const yearName = this.state.academicYears.find(y => y.id === c.academicYearId)?.name || '';
      this.appendActivityLog({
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
    this.notify(true);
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
      this.appendActivityLog({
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
      this.notify(true);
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

    let createdClassesCount = 0;
    let createdSectionsCount = 0;
    let createdSubjectsCount = 0;

    sourceClasses.forEach((srcClass) => {
      let targetClass = targetClasses.find(
        (c) => c.name.trim().toLowerCase() === srcClass.name.trim().toLowerCase()
      );

      if (!targetClass) {
        const newClassId = `cls-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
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
        createdClassesCount++;
      }

      const srcSections = this.state.sections.filter((s) => s.classId === srcClass.id);
      const targetSections = this.state.sections.filter((s) => s.classId === targetClass!.id);

      srcSections.forEach((srcSec) => {
        const secExists = targetSections.some(
          (ts) => ts.name.trim().toLowerCase() === srcSec.name.trim().toLowerCase()
        );
        if (!secExists) {
          const newSecId = `sec-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
          const newSec: Section = {
            id: newSecId,
            classId: targetClass!.id,
            name: srcSec.name.trim(),
          };
          this.state.sections.push(newSec);
          targetSections.push(newSec);
          createdSectionsCount++;
        }
      });

      const srcSubjects = this.state.subjects.filter((s) => s.classId === srcClass.id);
      const targetSubjects = this.state.subjects.filter((s) => s.classId === targetClass!.id);

      srcSubjects.forEach((srcSub) => {
        const subExists = targetSubjects.some(
          (ts) => ts.name.trim().toLowerCase() === srcSub.name.trim().toLowerCase()
        );
        if (!subExists) {
          const newSubId = `sub-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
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
          createdSubjectsCount++;
        }
      });
    });

    if (createdClassesCount > 0 || createdSectionsCount > 0 || createdSubjectsCount > 0) {
      const srcYearName = this.state.academicYears.find(y => y.id === sourceYearId)?.name || sourceYearId;
      const tgtYearName = this.state.academicYears.find(y => y.id === targetYearId)?.name || targetYearId;
      this.appendActivityLog({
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
      this.notify(true);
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
      if (this.isElectron) {
        const res = await window.electronAPI!.db.deleteClassCascade(classId);
        if (res && res.success === false) {
          throw new Error('فشل تنفيذ حذف الصف وسجلاته من SQLite');
        }
      }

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

      if (!this.isElectron) {
        await this.notify(true);
      } else {
        await this.persistStandaloneActivityLogInElectron(actLog);
        this.notify(false);
      }

      return { success: true };
    } catch (err) {
      this.state.classes = prevState.classes;
      this.state.sections = prevState.sections;
      this.state.subjects = prevState.subjects;
      this.state.students = prevState.students;
      this.state.grades = prevState.grades;
      this.state.decisionGrants = prevState.decisionGrants;
      this.state.activityLogs = prevState.activityLogs;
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
    if (newYear.isCurrent) {
      this.state.academicYears.forEach(x => x.isCurrent = false);
    }
    this.state.academicYears.push(newYear);
    this.appendActivityLog({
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
    this.notify(true);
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
    this.state.academicYears.forEach(x => x.isCurrent = x.id === id);
    this.appendActivityLog({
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
    this.notify(true);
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

    if (changes.length > 0) {
      this.appendActivityLog({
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

    this.notify(true);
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
    if (this.isElectron) window.electronAPI!.db.deleteEntity('academic_years', id).catch(e => console.error(e));
    this.appendActivityLog({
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
    this.notify(true);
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
    if (this.isElectron) window.electronAPI!.db.deleteEntity('classes', classId).catch(e => console.error(e));
    this.appendActivityLog({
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
    this.notify(true);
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
    this.appendActivityLog({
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
    this.notify(true);
    return newSection;
  }

  public updateSection(s: Section) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, message: perm.error };
    const existing = this.state.sections.find(x => x.id === s.id);
    if (!existing) return { success: false, message: 'الشعبة غير موجودة' };
    const changes = diffObjectFields(existing, s, [{ field: 'name', label: 'اسم الشعبة' }]);
    this.state.sections = this.state.sections.map(x => x.id === s.id ? s : x);
    if (changes.length > 0) {
      const parentClass = this.state.classes.find(c => c.id === s.classId);
      const yearName = parentClass ? (this.state.academicYears.find(y => y.id === parentClass.academicYearId)?.name || '') : '';
      this.appendActivityLog({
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
    this.notify(true);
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
    if (this.isElectron) window.electronAPI!.db.deleteEntity('sections', sectionId).catch(e => console.error(e));
    this.appendActivityLog({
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
    this.notify(true);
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
    this.appendActivityLog({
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
    this.notify(true);
    return newSubject;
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
    if (changes.length > 0) {
      const parentClass = this.state.classes.find(c => c.id === s.classId);
      const yearName = parentClass ? (this.state.academicYears.find(y => y.id === parentClass.academicYearId)?.name || '') : '';
      this.appendActivityLog({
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
    this.notify(true);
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
    if (this.isElectron) window.electronAPI!.db.deleteEntity('subjects', subjectId).catch(e => console.error(e));
    this.appendActivityLog({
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
    this.notify(true);
    return { success: true };
  }

  public reorderSubjects(classId: string, orderedSubjectIds: string[]) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };
    const prevOrderNames = this.state.subjects
      .filter(s => s.classId === classId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map(s => s.name);
    let anyChanged = false;
    orderedSubjectIds.forEach((id, index) => {
      const sub = this.state.subjects.find(s => s.id === id);
      if (sub && sub.order !== index + 1) {
        sub.order = index + 1;
        anyChanged = true;
      }
    });
    if (anyChanged) {
      const parentClass = this.state.classes.find(c => c.id === classId);
      const yearName = parentClass ? (this.state.academicYears.find(y => y.id === parentClass.academicYearId)?.name || '') : '';
      const newOrderNames = orderedSubjectIds
        .map(id => this.state.subjects.find(s => s.id === id)?.name)
        .filter(Boolean);
      this.appendActivityLog({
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
      this.notify(true);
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

    let addedClassesCount = 0;
    let addedSectionsCount = 0;
    let addedSubjectsCount = 0;

    sourceClasses.forEach(sClass => {
      let targetClass = this.state.classes.find(c => c.academicYearId === targetYearId && c.name === sClass.name);
      if (!targetClass) {
        const newClassId = `cls-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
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
        addedClassesCount++;
      }

      // Copy sections
      const sourceSections = this.state.sections.filter(s => s.classId === sClass.id);
      const targetSections = this.state.sections.filter(s => s.classId === targetClass!.id);
      sourceSections.forEach(sSec => {
        if (!targetSections.some(ts => ts.name === sSec.name)) {
          this.state.sections.push({
            id: `sec-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            classId: targetClass!.id,
            name: sSec.name,
          });
          addedSectionsCount++;
        }
      });

      // Copy subjects
      const sourceSubjects = this.state.subjects.filter(s => s.classId === sClass.id);
      const targetSubjects = this.state.subjects.filter(s => s.classId === targetClass!.id);
      sourceSubjects.forEach(sSub => {
        if (!targetSubjects.some(ts => ts.name === sSub.name)) {
          this.state.subjects.push({
            id: `sub-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            classId: targetClass!.id,
            name: sSub.name,
            maxScore: sSub.maxScore,
            passScore: sSub.passScore,
            order: sSub.order,
          });
          addedSubjectsCount++;
        }
      });
    });

    if (addedClassesCount > 0 || addedSectionsCount > 0 || addedSubjectsCount > 0) {
      const srcYearName = this.state.academicYears.find(y => y.id === sourceYearId)?.name || sourceYearId;
      const tgtYearName = this.state.academicYears.find(y => y.id === targetYearId)?.name || targetYearId;
      this.appendActivityLog({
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
      this.notify(true);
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
        if (this.isElectron && window.electronAPI?.db?.executeStudentPromotionBatch) {
          const dbRes = await window.electronAPI.db.executeStudentPromotionBatch(newStudentsAdded, newLog);
          if (dbRes && (dbRes as any).success === false) {
            throw new Error((dbRes as any).error || 'فشل حفظ دفعة الترحيل في قاعدة بيانات SQLite');
          }
          await this.persistStandaloneActivityLogInElectron(actLog);
        } else {
          await this.persistToDisk(this.state);
        }
      } catch (err: any) {
        this.state.students = prevStudents;
        this.state.promotionLogs = prevLogs;
        this.state.activityLogs = prevActivityLogs;
        console.error('Promotion persistence error:', err);
        return {
          success: false,
          message: `تعذر حفظ دفعة الترحيل: ${err?.message || 'خطأ أثناء الكتابة في التخزين'}`,
          error: err?.message,
        };
      }

      this.notify(false);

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
    if (this.isElectron) window.electronAPI!.db.upsertUser(u).catch(e => console.error('User persistence failed', e));
    const roleLabel = u.role === 'admin' ? 'مدير نظام' : u.role === 'teacher' ? 'مدرس' : 'مستخدم معاينة';
    this.appendActivityLog({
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
    this.notify();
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
    if (this.isElectron) window.electronAPI!.db.upsertUser(nextUser).catch(e => console.error('User update failed', e));
    if (changes.length > 0) {
      this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'users',
        entityType: 'user',
        entityId: id,
        entityName: nextUser.username,
        description: `تعديل بيانات المستخدم "${nextUser.username}" (${changes.map(c => c.label).join('، ')})`,
        changes,
      });
    }
    this.notify();
    return { success: true, error: undefined };
  }
  public deleteUser(id: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };
    const existing = this.getUserById(id);
    if (!existing) return { success: false, error: 'المستخدم غير موجود' };
    const roleLabel = existing.role === 'admin' ? 'مدير نظام' : existing.role === 'teacher' ? 'مدرس' : 'مستخدم معاينة';
    this.state.users = this.state.users?.filter(u => u.id !== id);
    if (this.isElectron) window.electronAPI!.db.deleteEntity('users', id).catch(e => console.error(e));
    this.appendActivityLog({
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
    this.notify();
    return { success: true, error: undefined };
  }
  public toggleUserStatus(id: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };
    const u = this.getUserById(id);
    if (!u) return { success: false, error: 'المستخدم غير موجود' };
    const wasActive = u.isActive !== false;
    u.isActive = !wasActive;
    this.appendActivityLog({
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
    this.notify();
    return { success: true, newStatus: u?.isActive, error: undefined };
  }
  public getActiveAdminsCount() { return this.state.users?.filter(u => u.role === 'admin' && u.isActive).length || 0; }
  public canDeleteUser(id: string) { return { allowed: true, reason: undefined }; }
  public updateUserLastLogin(id: string) { const u = this.getUserById(id); if (u) { u.lastLogin = new Date().toISOString(); this.notify(); } }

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
    if (JSON.stringify(prevComparable) !== JSON.stringify(nextComparable)) {
      this.appendActivityLog({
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
    this.notify();
  }
  public resetCertificateTemplate() {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return this.getCertificateTemplate();
    this.state.certificateTemplate = { ...JSON.parse(JSON.stringify(DEFAULT_CERTIFICATE_CONFIG)), templateImage: this.state.certificateTemplate?.templateImage };
    this.appendActivityLog({
      actionType: 'update',
      sectionKey: 'templates',
      entityType: 'certificate_template',
      entityId: 'certificate_template',
      entityName: 'قالب الشهادة التكريمية',
      description: 'إعادة ضبط قالب الشهادة التكريمية إلى الإعدادات الافتراضية',
    });
    this.notify();
    return this.state.certificateTemplate!;
  }

  public getStudentCardTemplate(): StudentCardTemplateConfig {
    if (!this.state.studentCardTemplate || !Array.isArray(this.state.studentCardTemplate.elements)) {
      this.state.studentCardTemplate = JSON.parse(JSON.stringify(DEFAULT_STUDENT_CARD_TEMPLATE));
    }
    const copy: StudentCardTemplateConfig = JSON.parse(JSON.stringify(this.state.studentCardTemplate));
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
          : 25,
      footerHeightPercent:
        typeof config.footerHeightPercent === 'number' && Number.isFinite(config.footerHeightPercent)
          ? config.footerHeightPercent
          : 20,
      tableHeaderBgColor: config.tableHeaderBgColor?.trim() || '#E1F2F7',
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
      if (hasChanged) {
        this.appendActivityLog({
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
      await this.notify(true);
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
    const empty: StudentCardTemplateConfig = JSON.parse(JSON.stringify(DEFAULT_STUDENT_CARD_TEMPLATE));
    this.state.studentCardTemplate = empty;
    this.appendActivityLog({
      actionType: 'update',
      sectionKey: 'templates',
      entityType: 'student_card_template',
      entityId: 'student_card_template',
      entityName: 'قالب بطاقة درجات الطالب',
      description: 'إعادة ضبط تصميم بطاقة درجات الطالب الفردية إلى الوضع الافتراضي',
    });
    await this.notify(true);
    return JSON.parse(JSON.stringify(empty));
  }

  public getAdminCardTemplate(): StudentCardTemplateConfig {
    if (!this.state.adminCardTemplate || !Array.isArray(this.state.adminCardTemplate.elements)) {
      this.state.adminCardTemplate = JSON.parse(JSON.stringify(DEFAULT_ADMIN_CARD_TEMPLATE));
    }
    const adminTemplate = this.state.adminCardTemplate!;
    const hasAdminSchoolName = adminTemplate.elements.some(
      (el) =>
        el.id === DEFAULT_ADMIN_SCHOOL_NAME_ELEMENT_ID ||
        (el.type === 'text' && el.text?.includes('اعدادية داقوق للبنين'))
    );
    if (!hasAdminSchoolName) {
      adminTemplate.elements.unshift(createDefaultAdminSchoolNameElement());
    }
    const copy: StudentCardTemplateConfig = JSON.parse(JSON.stringify(adminTemplate));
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
      : { bodyRowHeightMode: 'auto' as const, tableWidthPercent: 100, tableHorizontalAlign: 'center' as const };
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
          : 25,
      footerHeightPercent:
        typeof config.footerHeightPercent === 'number' && Number.isFinite(config.footerHeightPercent)
          ? config.footerHeightPercent
          : 20,
      tableHeaderBgColor: config.tableHeaderBgColor?.trim() || '#E1F2F7',
      tableHeaderTextColor: config.tableHeaderTextColor?.trim() || '#0F172A',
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
      if (hasChanged) {
        this.appendActivityLog({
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
              oldValue: prev?.tableHeaderBgColor || '#E1F2F7',
              newValue: cleanConfig.tableHeaderBgColor || '#E1F2F7',
            },
          ],
        });
      }
      await this.notify(true);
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
    const empty: StudentCardTemplateConfig = JSON.parse(JSON.stringify(DEFAULT_ADMIN_CARD_TEMPLATE));
    this.state.adminCardTemplate = empty;
    this.appendActivityLog({
      actionType: 'update',
      sectionKey: 'templates',
      entityType: 'admin_card_template',
      entityId: 'admin_card_template',
      entityName: 'قالب بطاقة درجات الإدارة',
      description: 'إعادة ضبط تصميم بطاقة درجات الإدارة إلى الوضع الافتراضي',
    });
    await this.notify(true);
    return JSON.parse(JSON.stringify(empty));
  }

  public getTeacherGradeRecordTemplate(): TeacherGradeRecordTemplateConfig {
    if (
      !this.state.teacherGradeRecordTemplate ||
      !Array.isArray(this.state.teacherGradeRecordTemplate.elements)
    ) {
      this.state.teacherGradeRecordTemplate = normalizeTeacherGradeRecordTemplate(
        DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE
      );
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
      if (hasChanged) {
        const visibleColsCount = Object.values(
          cleanConfig.tableConfig?.visibleGradeColumns || {}
        ).filter(Boolean).length;
        this.appendActivityLog({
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
      await this.notify(true);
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
    const empty = normalizeTeacherGradeRecordTemplate(DEFAULT_TEACHER_GRADE_RECORD_TEMPLATE);
    this.state.teacherGradeRecordTemplate = empty;
    this.appendActivityLog({
      actionType: 'update',
      sectionKey: 'templates',
      entityType: 'teacher_grade_record_template',
      entityId: 'teacher_grade_record_template',
      entityName: 'قالب سجل درجات المدرسين',
      description: 'إعادة ضبط تصميم وإعدادات سجل درجات المدرسين إلى الوضع الافتراضي',
    });
    await this.notify(true);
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

    const cleanConfig: AdminCardSequenceOrderConfig = {
      academicYearId: config.academicYearId,
      nonFinalSectionIds: dedupeIds(config.nonFinalSectionIds),
      finalSectionIds: dedupeIds(config.finalSectionIds),
      updatedAt: new Date().toISOString(),
    };

    const prevMap = this.state.adminCardSequenceOrder
      ? JSON.parse(JSON.stringify(this.state.adminCardSequenceOrder))
      : undefined;
    const prevActivityLogs = [...(this.state.activityLogs || [])];
    const prevEntry = prevMap?.[cleanConfig.academicYearId];
    const hasChanged =
      JSON.stringify(prevEntry?.nonFinalSectionIds || []) !==
        JSON.stringify(cleanConfig.nonFinalSectionIds) ||
      JSON.stringify(prevEntry?.finalSectionIds || []) !==
        JSON.stringify(cleanConfig.finalSectionIds);

    this.state.adminCardSequenceOrder = {
      ...(this.state.adminCardSequenceOrder || {}),
      [cleanConfig.academicYearId]: cleanConfig,
    };

    try {
      if (hasChanged || !prevEntry) {
        this.appendActivityLog({
          actionType: 'update',
          sectionKey: 'templates',
          entityType: 'admin_card_sequence_order',
          entityId: cleanConfig.academicYearId,
          entityName: 'ترتيب تسلسل بطاقة درجات الإدارة',
          description: `تحديث وحفظ ترتيب تسلسل الصفوف والشعب لبطاقة درجات الإدارة (${cleanConfig.nonFinalSectionIds.length} شعبة غير منتهية، ${cleanConfig.finalSectionIds.length} شعبة منتهية)`,
        });
      }
      await this.notify(true);
      return { success: true, data: JSON.parse(JSON.stringify(cleanConfig)) };
    } catch (err: any) {
      this.state.adminCardSequenceOrder = prevMap;
      this.state.activityLogs = prevActivityLogs;
      return { success: false, error: err?.message || 'فشل حفظ ترتيب التسلسل الإداري' };
    }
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
      this.appendActivityLog({
        actionType: 'update',
        sectionKey: 'templates',
        entityType: 'admin_card_sequence_order',
        entityId: academicYearId,
        entityName: 'ترتيب تسلسل بطاقة درجات الإدارة',
        description: 'إعادة ضبط ترتيب تسلسل بطاقة درجات الإدارة إلى الترتيب الافتراضي للصفوف والشعب',
      });
      await this.notify(true);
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
    this.notify(false);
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

      this.appendActivityLog({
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
        await this.notify(true); // Persist cleanly to SQLite
        return { success: true, message: 'تم استيراد البيانات وتحديث النظام بنجاح دون المساس بحسابات وأسرار المستخدمين.' }; 
      } catch (persistErr: any) {
        this.state = prevState;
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
      await this.persistStandaloneActivityLogInElectron(actLog);
      this.notify(false);
    }
    return res;
  }

  public completeSeedData() { return { newSubjectsCount: 0, newStudentsCount: 0, newGradesCount: 0 }; }
}

export const db = new LocalStorageEngine();
