import {
  ActivityActionType,
  ActivityChangeField,
  ActivitySectionKey,
  SystemActivityLog,
  UserRole,
} from '../types';

export const ACTIVITY_SECTION_LABELS: Record<ActivitySectionKey, string> = {
  students: 'إدارة الطلاب',
  classes: 'إدارة الصفوف والشعب',
  sections: 'إدارة الصفوف والشعب',
  subjects: 'إدارة المواد الدراسية',
  grades: 'إدخال الدرجات',
  decision_marks: 'إضافة درجات القرار',
  ministerial_eligibility: 'أهلية الدخول للامتحان الوزاري',
  exemption: 'الإعفاء العام والفردي',
  academic_years: 'إدارة الأعوام الدراسية',
  student_promotion: 'ترحيل الطلاب',
  templates: 'القوالب والتصميم',
  users: 'إدارة المستخدمين والصلاحيات',
  settings: 'إعدادات النظام',
  backup: 'النسخ الاحتياطي والاستعادة',
};

export const ACTIVITY_ACTION_LABELS: Record<ActivityActionType, string> = {
  create: 'إضافة',
  update: 'تعديل',
  delete: 'حذف',
};

const SENSITIVE_FIELD_PATTERNS = [
  'password',
  'passwordhash',
  'salt',
  'accesscode',
  'accesscodehash',
  'accesscodesalt',
  'token',
  'secret',
  'smtppass',
];

const LARGE_BINARY_FIELDS = new Set(['schoolLogo', 'kuficLogo', 'templateImage']);

let monotonicCounter = 0;

export function getCurrentActivityActor(): {
  actorId?: string;
  actorUsername: string;
  actorRole: UserRole | 'system';
} {
  try {
    if (typeof sessionStorage !== 'undefined') {
      const stored = sessionStorage.getItem('school_app_auth_session');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.user) {
          const role: UserRole | 'system' =
            parsed.user.role === 'admin' || parsed.user.role === 'user'
              ? parsed.user.role
              : 'system';
          const username =
            typeof parsed.user.username === 'string' && parsed.user.username.trim()
              ? parsed.user.username.trim()
              : role === 'admin'
              ? 'مدير النظام'
              : 'مستخدم';
          return {
            actorId: typeof parsed.user.id === 'string' ? parsed.user.id : undefined,
            actorUsername: username,
            actorRole: role,
          };
        }
      }
    }
  } catch {
    // Fallback cleanly in non-browser/test environments
  }

  return {
    actorUsername: 'النظام',
    actorRole: 'system',
  };
}

export function isSensitiveFieldName(fieldName: string): boolean {
  const lower = String(fieldName || '').toLowerCase();
  return SENSITIVE_FIELD_PATTERNS.some((pattern) => lower.includes(pattern));
}

export function sanitizeAuditFieldValue(
  field: string,
  val: unknown
): string | number | boolean | null {
  if (isSensitiveFieldName(field)) {
    return val ? '••••••••' : 'غير محدد';
  }

  if (LARGE_BINARY_FIELDS.has(field)) {
    return typeof val === 'string' && val.trim().length > 0 ? 'مرفق (صورة)' : 'غير مرفق';
  }

  if (val === undefined || val === null || val === '') {
    return 'غير محدد';
  }

  if (typeof val === 'boolean') {
    return val ? 'نعم' : 'لا';
  }

  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 'غير محدد';
  }

  if (Array.isArray(val)) {
    if (val.length === 0) return 'لا يوجد';
    if (val.every((item) => typeof item === 'string' || typeof item === 'number')) {
      const joined = val.join('، ');
      return joined.length > 220 ? `${joined.slice(0, 217)}... (${val.length})` : joined;
    }
    return `${val.length} عنصر`;
  }

  if (typeof val === 'object') {
    try {
      const serialized = JSON.stringify(val);
      return serialized.length > 240 ? `${serialized.slice(0, 237)}...` : serialized;
    } catch {
      return 'بيانات مركبة';
    }
  }

  const str = String(val).trim();
  if (str.startsWith('data:image/')) {
    return 'مرفق (صورة)';
  }
  return str.length > 260 ? `${str.slice(0, 257)}...` : str;
}

export interface DiffFieldSpec<T> {
  field: keyof T & string;
  label: string;
  format?: (value: any, record: T) => string | number | boolean | null;
}

export function diffObjectFields<T extends Record<string, any>>(
  oldObj: T | undefined,
  newObj: T,
  specs: DiffFieldSpec<T>[]
): ActivityChangeField[] {
  const changes: ActivityChangeField[] = [];
  for (const spec of specs) {
    if (isSensitiveFieldName(spec.field)) continue;
    const rawOld = oldObj ? oldObj[spec.field] : undefined;
    const rawNew = newObj[spec.field];

    const formattedOld = spec.format
      ? spec.format(rawOld, oldObj || newObj)
      : sanitizeAuditFieldValue(spec.field, rawOld);
    const formattedNew = spec.format
      ? spec.format(rawNew, newObj)
      : sanitizeAuditFieldValue(spec.field, rawNew);

    if (String(formattedOld) !== String(formattedNew)) {
      changes.push({
        field: spec.field,
        label: spec.label,
        oldValue: formattedOld,
        newValue: formattedNew,
      });
    }
  }
  return changes;
}

export function buildActivityLog(input: {
  actionType: ActivityActionType;
  sectionKey: ActivitySectionKey;
  entityType: string;
  entityId?: string;
  entityName: string;
  description: string;
  changes?: ActivityChangeField[];
  metadata?: SystemActivityLog['metadata'];
  actorOverride?: {
    actorId?: string;
    actorUsername: string;
    actorRole?: UserRole | 'system';
  };
}): SystemActivityLog {
  const actor = input.actorOverride || getCurrentActivityActor();
  monotonicCounter = (monotonicCounter + 1) % 100000;
  const rand = Math.floor(Math.random() * 10000)
    .toString()
    .padStart(4, '0');
  const id = `act-${Date.now()}-${monotonicCounter}-${rand}`;

  const safeChanges = (input.changes || [])
    .filter((c) => !isSensitiveFieldName(c.field) || c.field === 'password_redacted' || c.field === 'access_code_redacted')
    .map((c) => ({
      field: c.field,
      label: c.label,
      oldValue:
        c.field === 'password_redacted' || c.field === 'access_code_redacted'
          ? (c.oldValue ?? '••••••••')
          : sanitizeAuditFieldValue(c.field, c.oldValue),
      newValue:
        c.field === 'password_redacted' || c.field === 'access_code_redacted'
          ? (c.newValue ?? 'تم التحديث')
          : sanitizeAuditFieldValue(c.field, c.newValue),
    }));

  return {
    id,
    actorId: actor.actorId,
    actorUsername: actor.actorUsername || 'النظام',
    actorRole: actor.actorRole || 'system',
    actionType: input.actionType,
    sectionKey: input.sectionKey,
    sectionLabel: ACTIVITY_SECTION_LABELS[input.sectionKey],
    entityType: input.entityType,
    entityId: input.entityId,
    entityName: input.entityName || 'غير محدد',
    description: input.description,
    timestamp: new Date().toISOString(),
    changes: safeChanges.length > 0 ? safeChanges : undefined,
    metadata: input.metadata ? { ...input.metadata } : undefined,
  };
}

export function isDuplicateRecentLog(
  existingLogs: SystemActivityLog[],
  candidate: SystemActivityLog
): boolean {
  if (!existingLogs || existingLogs.length === 0) return false;
  const candidateTime = new Date(candidate.timestamp).getTime();
  const candidateChangesJson = JSON.stringify(candidate.changes || []);

  // Inspect only recent top entries (newest-first)
  const windowSize = Math.min(existingLogs.length, 5);
  for (let i = 0; i < windowSize; i++) {
    const existing = existingLogs[i];
    if (existing.id === candidate.id) return true;
    const existingTime = new Date(existing.timestamp).getTime();
    if (Math.abs(candidateTime - existingTime) > 500) continue;
    if (
      existing.actorUsername === candidate.actorUsername &&
      existing.actionType === candidate.actionType &&
      existing.sectionKey === candidate.sectionKey &&
      existing.entityType === candidate.entityType &&
      (existing.entityId || '') === (candidate.entityId || '') &&
      existing.description === candidate.description &&
      JSON.stringify(existing.changes || []) === candidateChangesJson
    ) {
      return true;
    }
  }
  return false;
}
