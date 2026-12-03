import {
  AcademicYear,
  AppSettings,
  GradeRecord,
  MinisterialAssistanceGrant,
  MinisterialEligibilitySettings,
  NotificationSeverity,
  SchoolClass,
  Section,
  Student,
  Subject,
  SystemNotification,
  ActiveTab,
} from '../types';
import { filterClassesByAcademicYear, filterSectionsByClassIds, filterStudentsByAcademicYear } from '../utils/academicYearUtils';
import { computeDashboardMinisterialSummary } from './dashboardAnalytics';
import { computeSubjectPassRates, formatPassRatePercent } from './passRateAnalytics';

export interface NotificationCandidate {
  issueKey: string;
  title: string;
  message: string;
  severity: NotificationSeverity;
  targetTab: ActiveTab;
  fingerprint: string;
}

export interface NotificationGenerationInput {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  students: Student[];
  grades: Record<string, GradeRecord>;
  settings: AppSettings;
  ministerialEligibilitySettings?: Record<string, MinisterialEligibilitySettings>;
  ministerialAssistanceGrants?: Record<string, MinisterialAssistanceGrant>;
}

function buildGradeKeyLocal(ay: string, cl: string, sec: string, sub: string, st: string): string {
  return `${ay}_${cl}_${sec}_${sub}_${st}`;
}

export function generateLiveNotificationCandidates(
  input: NotificationGenerationInput
): NotificationCandidate[] {
  const candidates: NotificationCandidate[] = [];
  const currentYear =
    input.academicYears.find((y) => y.isCurrent) || input.academicYears[0];
  if (!currentYear) return candidates;

  const yearId = currentYear.id;
  const activeClasses = filterClassesByAcademicYear(input.classes, yearId, yearId);
  const activeClassIdSet = new Set(activeClasses.map((c) => c.id));
  const activeSections = filterSectionsByClassIds(input.sections, activeClassIdSet);
  const activeStudents = filterStudentsByAcademicYear(input.students, yearId);

  // Determine which core stage has active entry progress (preferring latest started stage, defaulting to term1)
  const stageCheckOrder: Array<{
    key: 'term1' | 'midterm' | 'term2' | 'final';
    label: string;
    field: 'term1Score' | 'midtermScore' | 'term2Score' | 'finalExamScore';
  }> = [
    { key: 'final', label: 'الامتحان النهائي', field: 'finalExamScore' },
    { key: 'term2', label: 'الفصل الثاني', field: 'term2Score' },
    { key: 'midterm', label: 'نصف السنة', field: 'midtermScore' },
    { key: 'term1', label: 'الفصل الأول', field: 'term1Score' },
  ];

  let activeStage = stageCheckOrder[stageCheckOrder.length - 1];
  for (const stage of stageCheckOrder) {
    const hasAnyEntered = activeStudents.some((stu) => {
      const subs = input.subjects.filter((sub) => sub.classId === stu.classId);
      return subs.some((sub) => {
        const rec = input.grades[buildGradeKeyLocal(yearId, stu.classId, stu.sectionId || '', sub.id, stu.id)];
        const val = rec?.[stage.field];
        return val !== null && val !== undefined && Number.isFinite(val);
      });
    });
    if (hasAnyEntered) {
      activeStage = stage;
      break;
    }
  }

  let totalExpectedActive = 0;
  let totalEnteredActive = 0;
  let incompleteClassesCount = 0;
  const classesWithoutSubjects: SchoolClass[] = [];
  const classesWithoutStudents: SchoolClass[] = [];

  for (const schoolClass of activeClasses) {
    const classSubjects = input.subjects.filter((s) => s.classId === schoolClass.id);
    const classStudents = activeStudents.filter((s) => s.classId === schoolClass.id);

    if (classSubjects.length === 0) {
      classesWithoutSubjects.push(schoolClass);
    }
    if (classStudents.length === 0) {
      classesWithoutStudents.push(schoolClass);
    }

    if (classSubjects.length === 0 || classStudents.length === 0) {
      continue;
    }

    const expected = classStudents.length * classSubjects.length;
    let entered = 0;
    classStudents.forEach((stu) => {
      classSubjects.forEach((sub) => {
        const rec =
          input.grades[
            buildGradeKeyLocal(yearId, schoolClass.id, stu.sectionId || '', sub.id, stu.id)
          ];
        const val = rec?.[activeStage.field];
        if (val !== null && val !== undefined && Number.isFinite(val)) {
          entered++;
        }
      });
    });

    totalExpectedActive += expected;
    totalEnteredActive += entered;

    const percent = Math.round((entered / expected) * 100);
    const missing = Math.max(0, expected - entered);

    if (entered === expected) {
      candidates.push({
        issueKey: `class_complete:${yearId}:${schoolClass.id}`,
        title: `اكتمل رصد درجات ${schoolClass.name}`,
        message: `تم رصد جميع درجات ${schoolClass.name} لفترة ${activeStage.label} بنسبة 100% (${entered} درجة مكتملة).`,
        severity: 'success',
        targetTab: 'results',
        fingerprint: `complete:${activeStage.key}:${entered}`,
      });
    } else {
      incompleteClassesCount++;
      candidates.push({
        issueKey: `class_incomplete:${yearId}:${schoolClass.id}`,
        title: `رصد غير مكتمل: ${schoolClass.name}`,
        message: `نسبة الإنجاز في ${schoolClass.name} (${activeStage.label}) هي ${percent}% وتبقى ${missing} درجة غير مرصودة.`,
        severity: entered === 0 ? 'warning' : 'info',
        targetTab: 'grade_entry',
        fingerprint: `incomplete:${activeStage.key}:${entered}:${expected}`,
      });
    }
  }

  // 1. Overall missing grades notification
  const totalMissingActive = Math.max(0, totalExpectedActive - totalEnteredActive);
  if (totalMissingActive > 0) {
    candidates.push({
      issueKey: `missing_grades:${yearId}`,
      title: 'وجود درجات غير مكتملة',
      message: `توجد ${totalMissingActive} درجة غير مكتملة في ${activeStage.label} موزعة على ${incompleteClassesCount} صفوف دراسية تحتاج إلى استكمال الرصد.`,
      severity: 'warning',
      targetTab: 'grade_entry',
      fingerprint: `missing:${activeStage.key}:${totalMissingActive}:${incompleteClassesCount}`,
    });
  }

  // 2. Ministerial eligibility review notification
  const ministerial = computeDashboardMinisterialSummary({
    academicYearId: yearId,
    classes: input.classes,
    subjects: input.subjects,
    students: input.students,
    grades: input.grades,
    roundingRule: input.settings.roundingRule,
    ministerialEligibilitySettings: input.ministerialEligibilitySettings,
    ministerialAssistanceGrants: input.ministerialAssistanceGrants,
  });

  if (
    ministerial.finalClassesCount > 0 &&
    (ministerial.needsCompletionCount > 0 || ministerial.ineligibleCount > 0)
  ) {
    const parts: string[] = [];
    if (ministerial.needsCompletionCount > 0) {
      parts.push(`${ministerial.needsCompletionCount} طالب تحتاج أهليتهم إلى استكمال البيانات`);
    }
    if (ministerial.ineligibleCount > 0) {
      parts.push(`${ministerial.ineligibleCount} طالب غير مؤهل حالياً`);
    }
    candidates.push({
      issueKey: `ministerial_review:${yearId}`,
      title: 'طلبة يحتاجون مراجعة الأهلية الوزارية',
      message: `في الصفوف المنتهية: ${parts.join('، و')}.`,
      severity: ministerial.needsCompletionCount > 0 ? 'warning' : 'danger',
      targetTab: 'ministerial_eligibility',
      fingerprint: `ministerial:${ministerial.eligibleCount}:${ministerial.ineligibleCount}:${ministerial.needsCompletionCount}`,
    });
  }

  // 3. Low pass rate subject follow-up (using latest started term period among term1/midterm/term2)
  const analyticsPeriod =
    activeStage.key === 'final' ? 'term2Score' : (`${activeStage.key}Score` as 'term1Score' | 'midtermScore' | 'term2Score');
  const lowPassItems: string[] = [];
  for (const schoolClass of activeClasses) {
    const classSubjects = input.subjects.filter((s) => s.classId === schoolClass.id);
    const classStudents = activeStudents.filter((s) => s.classId === schoolClass.id);
    if (classSubjects.length === 0 || classStudents.length === 0) continue;

    const passReport = computeSubjectPassRates(
      {
        academicYearId: yearId,
        schoolClass,
        students: classStudents,
        subjects: classSubjects,
        grades: input.grades,
        roundingRule: input.settings.roundingRule,
        decisionSettings: {
          academicYearId: yearId,
          maxFailedSubjectsAllowed: 4,
          primaryAssistanceMarks: 10,
          secondRoundAdditionalAssistanceMarks: 0,
        },
        ministerialSettings:
          input.ministerialEligibilitySettings?.[`${yearId}_${schoolClass.id}`],
        ministerialGrants: input.ministerialAssistanceGrants,
      },
      analyticsPeriod
    );

    passReport.rows.forEach((row) => {
      if (row.passRate !== null && row.passRate < 50 && row.completedCount > 0) {
        lowPassItems.push(
          `${row.subject.name} (${schoolClass.name}: ${formatPassRatePercent(row.passRate)})`
        );
      }
    });
  }

  if (lowPassItems.length > 0) {
    const preview = lowPassItems.slice(0, 3).join('، ');
    const more = lowPassItems.length > 3 ? ` و${lowPassItems.length - 3} مواد أخرى` : '';
    candidates.push({
      issueKey: `admin_low_pass:${yearId}`,
      title: 'مواد تقل نسبة نجاحها عن 50%',
      message: `تتطلب متابعة أكاديمية في: ${preview}${more}.`,
      severity: 'danger',
      targetTab: 'subject_pass_rates',
      fingerprint: `lowpass:${analyticsPeriod}:${lowPassItems.join('|')}`,
    });
  }

  // 4. Administrative setup issues (missing subjects or missing students or missing class sections)
  if (classesWithoutSubjects.length > 0) {
    const names = classesWithoutSubjects.map((c) => c.name).join('، ');
    candidates.push({
      issueKey: `admin_missing_subjects:${yearId}`,
      title: 'صفوف بدون مواد دراسية',
      message: `الصفوف التالية لا تحتوي على مواد دراسية مسجلة: ${names}.`,
      severity: 'warning',
      targetTab: 'subjects',
      fingerprint: `no_subjects:${classesWithoutSubjects.map((c) => c.id).sort().join(',')}`,
    });
  }

  if (classesWithoutStudents.length > 0 && activeClasses.length > 0 && activeStudents.length > 0) {
    const names = classesWithoutStudents.map((c) => c.name).join('، ');
    candidates.push({
      issueKey: `admin_missing_students:${yearId}`,
      title: 'صفوف بدون طلاب مسجلين',
      message: `الصفوف التالية لم يُسجل فيها طلاب بعد: ${names}.`,
      severity: 'info',
      targetTab: 'students',
      fingerprint: `no_students:${classesWithoutStudents.map((c) => c.id).sort().join(',')}`,
    });
  }

  if (activeClasses.length > 0 && activeSections.length === 0) {
    candidates.push({
      issueKey: `admin_missing_sections:${yearId}`,
      title: 'لا توجد شعب دراسية مسجلة',
      message: 'يرجى إضافة الشعب الدراسية للصفوف الفعالة لتنظيم قوائم الطلبة والرصد.',
      severity: 'info',
      targetTab: 'classes',
      fingerprint: `no_sections:${yearId}`,
    });
  }

  return candidates;
}

/**
 * Reconciles active notification candidates against persisted notification history.
 * - Guarantees zero duplicate entries per issueKey across app launches.
 * - Updates existing notification in-place when data changes.
 * - Marks disappeared issues as resolved while retaining them in history.
 */
export function reconcileNotifications(
  existing: SystemNotification[],
  candidates: NotificationCandidate[],
  nowIso: string = new Date().toISOString()
): { notifications: SystemNotification[]; changed: boolean } {
  const existingByKey = new Map<string, SystemNotification>();
  for (const item of existing || []) {
    // Keep the most recently updated entry if legacy duplicates ever existed
    const prev = existingByKey.get(item.issueKey);
    if (!prev || item.updatedAt > prev.updatedAt) {
      existingByKey.set(item.issueKey, item);
    }
  }

  const activeKeySet = new Set(candidates.map((c) => c.issueKey));
  let changed = existingByKey.size !== (existing || []).length;
  const resultList: SystemNotification[] = [];

  for (const cand of candidates) {
    const prev = existingByKey.get(cand.issueKey);
    if (!prev) {
      changed = true;
      resultList.push({
        id: `notif-${cand.issueKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
        issueKey: cand.issueKey,
        title: cand.title,
        message: cand.message,
        severity: cand.severity,
        targetTab: cand.targetTab,
        isRead: false,
        isResolved: false,
        fingerprint: cand.fingerprint,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    } else {
      const wasResolved = !!prev.isResolved;
      const contentChanged =
        prev.fingerprint !== cand.fingerprint ||
        prev.title !== cand.title ||
        prev.message !== cand.message ||
        prev.severity !== cand.severity ||
        prev.targetTab !== cand.targetTab;

      if (wasResolved || contentChanged) {
        changed = true;
        resultList.push({
          ...prev,
          title: cand.title,
          message: cand.message,
          severity: cand.severity,
          targetTab: cand.targetTab,
          // Only reset unread if a previously resolved issue came back
          isRead: wasResolved ? false : prev.isRead,
          isResolved: false,
          fingerprint: cand.fingerprint,
          updatedAt: nowIso,
          readAt: wasResolved ? undefined : prev.readAt,
        });
      } else {
        resultList.push(prev);
      }
    }
  }

  // Retain resolved items in history (capped to last 40 resolved items)
  const resolvedItems: SystemNotification[] = [];
  existingByKey.forEach((prev, key) => {
    if (!activeKeySet.has(key)) {
      if (!prev.isResolved || !prev.isRead) {
        changed = true;
        resolvedItems.push({
          ...prev,
          isResolved: true,
          isRead: true,
          updatedAt: nowIso,
          readAt: prev.readAt || nowIso,
        });
      } else {
        resolvedItems.push(prev);
      }
    }
  });

  resolvedItems.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const cappedResolved = resolvedItems.slice(0, 40);
  if (cappedResolved.length < resolvedItems.length) {
    changed = true;
  }

  const combined = [...resultList, ...cappedResolved].sort((a, b) => {
    // Active unread first, then active read, then resolved; within same group newest updatedAt
    const aRank = a.isResolved ? 2 : a.isRead ? 1 : 0;
    const bRank = b.isResolved ? 2 : b.isRead ? 1 : 0;
    if (aRank !== bRank) return aRank - bRank;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  return { notifications: combined, changed };
}
