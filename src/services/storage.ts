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
  StudentCardTemplateConfig,
  AcademicYearDecisionSettings,
  DecisionGrantRecord,
  StudentPromotionBatchLog,
  MinisterialEligibilitySettings,
  MinisterialAssistanceGrant,
} from '../types';
import {
  buildMinisterialGrantKey,
  getOriginalYearlyScore,
  MINISTERIAL_PASS_SCORE,
} from './ministerialEligibility';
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
  users?: UserAccount[];
  promotionLogs?: StudentPromotionBatchLog[];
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
    this.isReady = true;
    this.notify(false);
  }

  public async reloadDataFromSqlite(): Promise<void> {
    if (!this.isElectron) return;
    await this.loadFromSqlite();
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
      const info = await window.electronAPI!.db.getBackupsInfo();
      this.state.lastAutoBackupDate = info.lastBackup || undefined;
      this.state.backupsCount = info.backupsCount;
    } catch (e) { console.error('Backup info sync error', e); }
  }

  private async loadFromSqlite() {
    const db = window.electronAPI!.db;
    try {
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
            this.state.settings = { ...this.state.settings, ...parsed };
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
    } catch (e) { console.error('Load from SQLite error', e); }
  }

  private async persistToSqlite(state: DatabaseState, updatedEntity?: { type: 'grade', data: GradeRecord }) {
    if (!this.isElectron || !this.isReady) return;
    const db = window.electronAPI!.db;
    try {
      // OPTIMIZATION: If we have a specific entity to update, only update that one for performance
      if (updatedEntity && updatedEntity.type === 'grade') {
        await db.upsertGrade(updatedEntity.data);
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
      if (state.ministerialEligibilitySettings) {
        await db.saveSettings('ministerial_eligibility_settings', state.ministerialEligibilitySettings);
      }
      if (state.ministerialAssistanceGrants) {
        await db.saveSettings('ministerial_assistance_grants', state.ministerialAssistanceGrants);
      }
      for (const l of state.promotionLogs || []) await db.upsertPromotionLog(l);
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
          if (Array.isArray(parsed.students)) {
            parsed.students = parsed.students.map((s: any) => ({
              ...s,
              status: (s.status === 'affiliated' ? 'affiliated' : 'regular') as StudentStatus,
            }));
          }
          if (localStorage.getItem('school_app_access_code_configured') === 'true') {
            if (parsed.settings) parsed.settings.isAccessCodeConfigured = true;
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

  private async notify(persistOrEntity: { type: 'grade', data: GradeRecord } | boolean = true) {
    const shouldPersist = persistOrEntity !== false;
    const entity = typeof persistOrEntity === 'object' ? persistOrEntity : undefined;
    
    if (shouldPersist) {
      await this.persistToDisk(this.state, entity);
    }
    requestAnimationFrame(() => this.listeners.forEach(cb => cb()));
  }

  private async persistToDisk(state: DatabaseState, updatedEntity?: { type: 'grade', data: GradeRecord }) {
    if (this.isElectron) {
      await this.persistToSqlite(state, updatedEntity);
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, certificateTemplate: state.certificateTemplate ? { ...state.certificateTemplate, templateImage: undefined } : undefined }));
    }
  }

  public subscribe(cb: () => void) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
  public getState(): DatabaseState {
    return {
      ...this.state,
      grades: { ...this.state.grades },
      decisionGrants: { ...(this.state.decisionGrants || {}) },
      ministerialEligibilitySettings: { ...(this.state.ministerialEligibilitySettings || {}) },
      ministerialAssistanceGrants: { ...(this.state.ministerialAssistanceGrants || {}) },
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

    const key = buildGradeKey(ay, cl, sec, sub, st);
    const existing = this.state.grades[key] || { id: key, academicYearId: ay, classId: cl, sectionId: sec, subjectId: sub, studentId: st, term1Score: null, midtermScore: null, term2Score: null, termYearlyScore: null, finalExamScore: null, finalScore: null, secondRoundScore: null, secondRoundFinalScore: null, lastUpdated: new Date().toISOString(), auditHistory: [] };
    const oldVal = (existing as any)[field];
    const updated: GradeRecord = { ...existing, [field]: val, lastUpdated: new Date().toISOString(), auditHistory: existing.auditHistory ? [...existing.auditHistory] : [] };
    if (oldVal !== val) updated.auditHistory?.push({ field: field as any, fieldArabic: fieldAr, oldValue: oldVal, newValue: val, timestamp: new Date().toISOString(), reason });
    const targetClass = this.state.classes.find(c => c.id === cl);
    const isFinalClass = targetClass?.classType === 'final';
    const { termYearlyScore, finalScore, secondRoundFinalScore } = recalculateGradeRecord(updated, this.state.settings.roundingRule, isFinalClass);
    updated.termYearlyScore = termYearlyScore; updated.finalScore = finalScore; updated.secondRoundFinalScore = secondRoundFinalScore;
    
    // Safety check: Don't overwrite with invalid keys (sectionId can be empty string for classes without sections)
    if (!ay || !cl || !sub || !st) {
      return { success: false, error: 'بيانات السجل غير مكتملة (العام، الصف، المادة، أو الطالب مفقود)' };
    }

    const prevState = { ...this.state.grades };
    try {
      this.state.grades = { ...this.state.grades, [key]: updated };
      this.revalidateStudentDecisionGrants(st, ay);
      await this.notify({ type: 'grade', data: updated });
      return { success: true, record: updated };
    } catch (error) {
      // Rollback memory state if persistence fails
      this.state.grades = prevState;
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
    this.state.settings = { ...this.state.settings, ...s };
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
    const cleanCode = code ? code.trim() : '';
    if (cleanCode.length < 4) {
      return { success: false, error: 'يجب ألا يقل رمز الدخول عن 4 خانات أو أرقام.' };
    }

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
    if (!this.state.exemptionSettings) this.state.exemptionSettings = {};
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
    this.state.exemptionSettings[s.academicYearId] = normalized;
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
    this.state.ministerialEligibilitySettings[key] = {
      ...s,
      assistanceMarks: (s.assistanceMarks || []).map((a) => ({ ...a })),
      updatedAt: new Date().toISOString(),
    };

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
    this.notify(true);
    return { success: true, grant: newGrant };
  }

  public revokeMinisterialAssistanceGrant(grantId: string): { success: boolean; error?: string } {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };

    if (!this.state.ministerialAssistanceGrants?.[grantId]) {
      return { success: false, error: 'سجل المساعدة غير موجود.' };
    }

    const updated = { ...this.state.ministerialAssistanceGrants };
    delete updated[grantId];
    this.state.ministerialAssistanceGrants = updated;
    this.notify(true);
    return { success: true };
  }

  public getDecisionSettings(ay: string) { return this.state.decisionSettings?.[ay] || { academicYearId: ay, maxFailedSubjectsAllowed: 4, primaryAssistanceMarks: 10, secondRoundAdditionalAssistanceMarks: 0, notes: 'إعدادات القرار الوزاري', updatedAt: new Date().toISOString() }; }
  public saveDecisionSettings(s: AcademicYearDecisionSettings) { if (!this.state.decisionSettings) this.state.decisionSettings = {}; this.state.decisionSettings[s.academicYearId] = { ...s, updatedAt: new Date().toISOString() }; this.notify(); }
  
  public getDecisionGrants(): Record<string, DecisionGrantRecord> { return this.state.decisionGrants || {}; }
  public getDecisionGrant(ay: string, cl: string, sec: string, st: string, sub: string, rd: string) { return this.getDecisionGrants()[buildDecisionKey(ay, cl, sec, st, sub, rd)]; }
  public getStudentDecisionGrants(st: string, ay: string, rd?: string) { return Object.values(this.getDecisionGrants()).filter(g => g.studentId === st && g.academicYearId === ay && (!rd || g.round === rd)); }
  public getStudentDecisionBalance(st: string, ay: string, rd: string) {
    const s = this.getDecisionSettings(ay); const r1g = this.getStudentDecisionGrants(st, ay, 'round1'); const pUsed = r1g.reduce((sum, g) => sum + g.appliedMarks, 0); const pPool = s.primaryAssistanceMarks; const pRem = Math.max(0, pPool - pUsed);
    const r2a = s.secondRoundAdditionalAssistanceMarks || 0; const r2p = pRem + r2a; const r2g = this.getStudentDecisionGrants(st, ay, 'round2'); const r2u = r2g.reduce((sum, g) => sum + g.appliedMarks, 0); const r2r = Math.max(0, r2p - r2u);
    return rd === 'round1' ? { totalPool: pPool, usedMarks: pUsed, remainingMarks: pRem, primaryPool: pPool, primaryUsed: pUsed, primaryRemaining: pRem, secondRoundAdditional: r2a } : { totalPool: r2p, usedMarks: r2u, remainingMarks: r2r, primaryPool: pPool, primaryUsed: pUsed, primaryRemaining: pRem, secondRoundAdditional: r2a };
  }

  public grantDecision(p: any): { success: boolean; grant?: DecisionGrantRecord; error?: string } {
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
    this.notify(); return { success: true, grant: newGrant };
  }

  public revokeDecision(ay: string, cl: string, sec: string, st: string, sub: string, rd: string) {
    const key = buildDecisionKey(ay, cl, sec, st, sub, rd);
    if (!this.state.decisionGrants?.[key]) return { success: false, message: 'القرار غير موجود' };
    delete this.state.decisionGrants[key];
    if (this.isElectron) window.electronAPI!.db.deleteEntity('decision_grants', key).catch(e => console.error(e));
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

  public addStudent(s: any) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };

    const id = s.id || `stu-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const reg = s.registrationNumber ? String(s.registrationNumber).trim() : undefined;
    const phone = s.fatherPhone ? String(s.fatherPhone).trim() : undefined;
    const sec = s.sectionId ? String(s.sectionId).trim() : '';
    const status: StudentStatus = s.status === 'affiliated' ? 'affiliated' : 'regular';
    const res: Student = {
      ...s,
      id,
      status,
      seatNumber: s.seatNumber || (this.state.students.length + 1),
      registrationNumber: reg || undefined,
      fatherPhone: phone || undefined,
      sectionId: sec,
    };
    this.state.students.push(res);
    this.notify();
    return res;
  }
  public updateStudent(s: Student) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };

    const reg = s.registrationNumber ? String(s.registrationNumber).trim() : undefined;
    const phone = s.fatherPhone ? String(s.fatherPhone).trim() : undefined;
    const sec = s.sectionId ? String(s.sectionId).trim() : '';
    const status: StudentStatus = s.status === 'affiliated' ? 'affiliated' : 'regular';
    const cleanStudent: Student = {
      ...s,
      status,
      registrationNumber: reg || undefined,
      fatherPhone: phone || undefined,
      sectionId: sec,
    };
    this.state.students = this.state.students.map(x => x.id === s.id ? cleanStudent : x);
    this.notify();
  }
  public async deleteStudent(id: string) {
    const perm = this.checkWritePermission();
    if (!perm.allowed) return { success: false, error: perm.error };

    const prevState = { 
      students: [...this.state.students], 
      grades: { ...this.state.grades },
      decisionGrants: { ...(this.state.decisionGrants || {}) }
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

      if (!this.isElectron) {
        // LocalStorage fallback (notify will handle full persistence to localStorage)
        await this.notify();
      } else {
        // Electron mode: notify UI listeners to update React components without re-saving
        this.notify(false);
      }

      return { success: true };
    } catch (error) {
      // Rollback memory state on failure
      this.state.students = prevState.students;
      this.state.grades = prevState.grades;
      this.state.decisionGrants = prevState.decisionGrants;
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
    const s = this.state.students.find(x => x.id === id);
    if (s) {
      const oldClassId = s.classId;
      s.classId = cl;
      s.sectionId = (sec || '').trim();

      if (options?.isCorrection && oldClassId !== cl) {
        const updatedGrades: Record<string, GradeRecord> = {};
        Object.entries(this.state.grades).forEach(([k, g]) => {
          if (g.studentId === id && g.classId === oldClassId && g.academicYearId === s.academicYearId) {
            const newKey = buildGradeKey(g.academicYearId, cl, (sec || '').trim(), g.subjectId, id);
            updatedGrades[newKey] = {
              ...g,
              id: newKey,
              classId: cl,
              sectionId: (sec || '').trim()
            };
          } else {
            updatedGrades[k] = g;
          }
        });
        this.state.grades = updatedGrades;
      }
      this.notify(true);
    }
    return { success: true, message: 'تم النقل بنجاح' };
  }

  public addStudentsBatch(list: any[]) {
    list.forEach(s => this.addStudent(s));
    return { addedCount: list.length, rejectedCount: 0, errors: [] };
  }

  public addClass(c: Partial<SchoolClass>) {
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
    this.state.classes.push(res);
    this.notify(true);
    return res;
  }

  public getClassesByAcademicYear(yearId?: string): SchoolClass[] {
    const currentYear = this.state.academicYears.find(y => y.isCurrent) || this.state.academicYears[0];
    const defaultYearId = currentYear?.id || '';
    return filterClassesByAcademicYear(this.state.classes, yearId || defaultYearId, defaultYearId);
  }

  public updateClass(c: SchoolClass) {
    this.state.classes = this.state.classes.map(x => x.id === c.id ? c : x);
    this.notify(true);
    return { success: true, message: 'تم التعديل' };
  }

  public archiveClass(classId: string, isArchived: boolean = true) {
    const cls = this.state.classes.find(c => c.id === classId);
    if (cls) {
      cls.isArchived = isArchived;
      this.notify(true);
      return { success: true, message: isArchived ? 'تم أرشفة الصف وإغلاقه بنجاح' : 'تم تفعيل الصف' };
    }
    return { success: false, error: 'الصف غير موجود' };
  }

  public copyClassStructureToYear(sourceYearId: string, targetYearId: string) {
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

    this.notify(true);

    return {
      success: true,
      message: `تم نسخ هيكل الصفوف والشُعب والمواد إلى العام الجديد بنجاح (تم إنشاء ${createdClassesCount} صف، و ${createdSectionsCount} شعبة، و ${createdSubjectsCount} مادة).`,
      createdClassesCount,
      createdSectionsCount,
      createdSubjectsCount,
    };
  }

  public async deleteClassCascade(classId: string) {
    const prevState = {
      classes: [...this.state.classes],
      sections: [...this.state.sections],
      subjects: [...this.state.subjects],
      students: [...this.state.students],
      grades: { ...this.state.grades },
      decisionGrants: { ...(this.state.decisionGrants || {}) },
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

      if (!this.isElectron) {
        await this.notify(true);
      } else {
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
    this.notify(true);
    return { success: true, year: newYear, message: 'تمت إضافة العام الدراسي بنجاح' };
  }

  public setCurrentYear(id: string) {
    this.state.academicYears.forEach(x => x.isCurrent = x.id === id);
    this.notify(true);
    return { success: true, message: 'تم تعيين العام الدراسي الحالي بنجاح' };
  }

  public updateAcademicYear(idOrYear: string | AcademicYear, newName?: string) {
    const yearId = typeof idOrYear === 'string' ? idOrYear : idOrYear.id;
    const name = typeof idOrYear === 'string' ? newName || '' : idOrYear.name;

    const existing = this.state.academicYears.find(x => x.id === yearId);
    if (!existing) {
      return { success: false, message: 'العام الدراسي غير موجود' };
    }

    if (typeof idOrYear === 'object') {
      this.state.academicYears = this.state.academicYears.map(x => x.id === yearId ? idOrYear : x);
    } else {
      existing.name = name.trim();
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
    const check = this.canDeleteAcademicYear(id);
    if (!check.allowed) return { success: false, message: check.reason };
    this.state.academicYears = this.state.academicYears.filter(x => x.id !== id);
    if (this.isElectron) window.electronAPI!.db.deleteEntity('academic_years', id).catch(e => console.error(e));
    this.notify(true);
    return { success: true, message: 'تم حذف العام الدراسي بنجاح' };
  }

  // --- Classes ---
  public deleteClass(classId: string) {
    const hasSections = this.state.sections.some(s => s.classId === classId);
    const hasStudents = this.state.students.some(s => s.classId === classId);
    const hasSubjects = this.state.subjects.some(s => s.classId === classId);
    const hasGrades = Object.values(this.state.grades).some(g => g.classId === classId);

    if (hasSections || hasStudents || hasSubjects || hasGrades) {
      return { success: false, message: 'تعذر حذف الصف لوجود بيانات وسجلات شعب أو طلاب أو مواد مرتبطة به.' };
    }

    this.state.classes = this.state.classes.filter(c => c.id !== classId);
    if (this.isElectron) window.electronAPI!.db.deleteEntity('classes', classId).catch(e => console.error(e));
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
    const id = `sec-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newSection: Section = {
      id,
      classId: s.classId,
      name: s.name.trim(),
    };
    this.state.sections.push(newSection);
    this.notify(true);
    return newSection;
  }

  public updateSection(s: Section) {
    this.state.sections = this.state.sections.map(x => x.id === s.id ? s : x);
    this.notify(true);
    return { success: true, message: 'تم تعديل اسم الشعبة' };
  }

  public deleteSection(sectionId: string) {
    const hasStudents = this.state.students.some(s => s.sectionId === sectionId);
    const hasGrades = Object.values(this.state.grades).some(g => g.sectionId === sectionId);
    if (hasStudents || hasGrades) {
      return { success: false, message: 'تعذر حذف الشعبة لاحتوائها على طلاب أو سجلات درجات' };
    }

    this.state.sections = this.state.sections.filter(s => s.id !== sectionId);
    if (this.isElectron) window.electronAPI!.db.deleteEntity('sections', sectionId).catch(e => console.error(e));
    this.notify(true);
    return { success: true };
  }

  // --- Subjects ---
  public addSubject(s: { classId: string; name: string; maxScore?: number; passScore?: number; order?: number }) {
    const id = `sub-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newSubject: Subject = {
      id,
      classId: s.classId,
      name: s.name.trim(),
      maxScore: s.maxScore || 100,
      passScore: s.passScore || 50,
      order: s.order || (this.state.subjects.filter(sub => sub.classId === s.classId).length + 1),
    };
    this.state.subjects.push(newSubject);
    this.notify(true);
    return newSubject;
  }

  public updateSubject(s: Subject) {
    this.state.subjects = this.state.subjects.map(x => x.id === s.id ? s : x);
    this.notify(true);
    return { success: true, message: 'تم تعديل المادة' };
  }

  public deleteSubject(subjectId: string) {
    this.state.subjects = this.state.subjects.filter(s => s.id !== subjectId);
    if (this.isElectron) window.electronAPI!.db.deleteEntity('subjects', subjectId).catch(e => console.error(e));
    this.notify(true);
    return { success: true };
  }

  public reorderSubjects(classId: string, orderedSubjectIds: string[]) {
    orderedSubjectIds.forEach((id, index) => {
      const sub = this.state.subjects.find(s => s.id === id);
      if (sub) {
        sub.order = index + 1;
      }
    });
    this.notify(true);
    return { success: true };
  }

  public copyClassesAndSubjectsFromYear(sourceYearId: string, targetYearId: string) {
    const sourceClasses = this.state.classes.filter(c => c.academicYearId === sourceYearId && !c.isArchived);
    if (sourceClasses.length === 0) {
      return { success: false, message: 'لا توجد صفوف مسجلة في العام المصدر لنقلها.' };
    }

    let addedClassesCount = 0;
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

    this.notify(true);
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
    // 0. Concurrency Guard to prevent multiple simultaneous promotion batches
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

      // 3. Atomic Persistence to Storage/Database
      try {
        if (this.isElectron && window.electronAPI?.db?.executeStudentPromotionBatch) {
          const dbRes = await window.electronAPI.db.executeStudentPromotionBatch(newStudentsAdded, newLog);
          if (dbRes && (dbRes as any).success === false) {
            throw new Error((dbRes as any).error || 'فشل حفظ دفعة الترحيل في قاعدة بيانات SQLite');
          }
        } else {
          await this.persistToDisk(this.state);
        }
      } catch (err: any) {
        this.state.students = prevStudents;
        this.state.promotionLogs = prevLogs;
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
    this.notify(); 
    return { success: true, user: u, error: undefined }; 
  }
  public updateUser(id: string, updates: any) { 
    const existing = this.getUserById(id);
    if (existing && (updates.role === 'admin' || existing.role === 'admin')) {
      const emailToUse = (updates.email !== undefined ? updates.email : existing.email || '').trim();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailToUse || !emailRegex.test(emailToUse)) {
        return { success: false, error: 'يرجى إدخال بريد إلكتروني صالح وتأكيده للمدير الرئيسي' };
      }
      updates.email = emailToUse;
    }
    this.state.users = this.state.users?.map(u => u.id === id ? { ...u, ...updates } : u); 
    this.notify(); 
    return { success: true, error: undefined }; 
  }
  public deleteUser(id: string) { this.state.users = this.state.users?.filter(u => u.id !== id); if (this.isElectron) window.electronAPI!.db.deleteEntity('users', id).catch(e => console.error(e)); this.notify(); return { success: true, error: undefined }; }
  public toggleUserStatus(id: string) { const u = this.getUserById(id); if (u) { u.isActive = !u.isActive; this.notify(); } return { success: true, newStatus: u?.isActive, error: undefined }; }
  public getActiveAdminsCount() { return this.state.users?.filter(u => u.role === 'admin' && u.isActive).length || 0; }
  public canDeleteUser(id: string) { return { allowed: true, reason: undefined }; }
  public updateUserLastLogin(id: string) { const u = this.getUserById(id); if (u) { u.lastLogin = new Date().toISOString(); this.notify(); } }

  public getPromotionLogs() { return this.state.promotionLogs || []; }
  public getCertificateTemplate() { if (!this.state.certificateTemplate) this.state.certificateTemplate = JSON.parse(JSON.stringify(DEFAULT_CERTIFICATE_CONFIG)); return this.state.certificateTemplate!; }
  public saveCertificateTemplate(c: any) { 
    this.state.certificateTemplate = { ...c, lastUpdated: new Date().toISOString() }; 
    this.notify(); 
  }
  public resetCertificateTemplate() { this.state.certificateTemplate = { ...JSON.parse(JSON.stringify(DEFAULT_CERTIFICATE_CONFIG)), templateImage: this.state.certificateTemplate?.templateImage }; this.notify(); return this.state.certificateTemplate!; }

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
    this.state.studentCardTemplate = cleanConfig;
    try {
      await this.notify(true);
      return { success: true };
    } catch (err: any) {
      this.state.studentCardTemplate = prev;
      return { success: false, error: err?.message || 'فشل حفظ تصميم بطاقة الدرجات' };
    }
  }

  public async resetStudentCardTemplate(): Promise<StudentCardTemplateConfig> {
    const empty: StudentCardTemplateConfig = JSON.parse(JSON.stringify(DEFAULT_STUDENT_CARD_TEMPLATE));
    this.state.studentCardTemplate = empty;
    await this.notify(true);
    return JSON.parse(JSON.stringify(empty));
  }

  public getAdminCardTemplate(): StudentCardTemplateConfig {
    if (!this.state.adminCardTemplate || !Array.isArray(this.state.adminCardTemplate.elements)) {
      this.state.adminCardTemplate = JSON.parse(JSON.stringify(DEFAULT_STUDENT_CARD_TEMPLATE));
    }
    const copy: StudentCardTemplateConfig = JSON.parse(JSON.stringify(this.state.adminCardTemplate));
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
    this.state.adminCardTemplate = cleanConfig;
    try {
      await this.notify(true);
      return { success: true };
    } catch (err: any) {
      this.state.adminCardTemplate = prev;
      return { success: false, error: err?.message || 'فشل حفظ تصميم بطاقة درجات الإدارة' };
    }
  }

  public async resetAdminCardTemplate(): Promise<StudentCardTemplateConfig> {
    const empty: StudentCardTemplateConfig = JSON.parse(JSON.stringify(DEFAULT_STUDENT_CARD_TEMPLATE));
    this.state.adminCardTemplate = empty;
    await this.notify(true);
    return JSON.parse(JSON.stringify(empty));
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

      const prevState = { ...this.state };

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

      this.state = {
        ...parsed,
        users: mergedUsers,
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
    if (!this.isElectron) return { success: false, message: 'متاح فقط في نسخة ويندوز' };
    
    const res = await window.electronAPI!.db.restoreDb();
    if (res.success) {
      await this.loadFromSqlite();
      this.notify(false);
    }
    return res;
  }

  public completeSeedData() { return { newSubjectsCount: 0, newStudentsCount: 0, newGradesCount: 0 }; }
}

export const db = new LocalStorageEngine();
