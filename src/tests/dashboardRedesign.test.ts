import assert from 'node:assert/strict';
import {
  AcademicYear,
  AcademicYearDecisionSettings,
  AppSettings,
  GradeRecord,
  MinisterialAssistanceGrant,
  MinisterialEligibilitySettings,
  SchoolClass,
  Section,
  Student,
  Subject,
  SystemActivityLog,
} from '../types';
import {
  computeDashboardMinisterialSummary,
  computeDashboardPerformanceSummary,
  getLatestImportantActivityLogs,
} from '../services/dashboardAnalytics';
import {
  generateLiveNotificationCandidates,
  reconcileNotifications,
} from '../services/notifications';

const localStore = new Map<string, string>();
const sessionStore = new Map<string, string>();

if (typeof globalThis.localStorage === 'undefined') {
  (globalThis as any).localStorage = {
    getItem: (key: string) => localStore.get(key) || null,
    setItem: (key: string, val: string) => localStore.set(key, String(val)),
    removeItem: (key: string) => localStore.delete(key),
    clear: () => localStore.clear(),
  };
}
if (typeof globalThis.sessionStorage === 'undefined') {
  (globalThis as any).sessionStorage = {
    getItem: (key: string) => sessionStore.get(key) || null,
    setItem: (key: string, val: string) => sessionStore.set(key, String(val)),
    removeItem: (key: string) => sessionStore.delete(key),
    clear: () => sessionStore.clear(),
  };
}
if (typeof globalThis.requestAnimationFrame === 'undefined') {
  (globalThis as any).requestAnimationFrame = (cb: () => void) => {
    cb();
    return 1;
  };
}

function buildGradeKey(ay: string, cl: string, sec: string, sub: string, st: string) {
  return `${ay}_${cl}_${sec}_${sub}_${st}`;
}

let passed = 0;
let failed = 0;

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`✅ PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`❌ FAIL: ${name}`);
    console.error(err);
    failed++;
  }
}

const baseSettings: AppSettings = {
  schoolName: 'ثانوية النجاح النموذجية',
  directorName: 'المدير',
  examCommitteeHead: 'رئيس اللجنة',
  city: 'بغداد',
  roundingRule: 'standard',
  maxScoreDefault: 100,
  passScoreDefault: 50,
  confirmPreviousTermEdits: true,
  theme: 'light',
};

const year2026: AcademicYear = { id: 'ay-2026', name: '2026-2027', isCurrent: true };

const finalClass: SchoolClass = {
  id: 'cls-6',
  name: 'السادس العلمي',
  stage: 'إعدادي',
  classType: 'final',
  order: 2,
  academicYearId: 'ay-2026',
};

const nonFinalClass: SchoolClass = {
  id: 'cls-5',
  name: 'الخامس العلمي',
  stage: 'إعدادي',
  classType: 'non_final',
  order: 1,
  academicYearId: 'ay-2026',
};

const sections: Section[] = [
  { id: 'sec-6a', classId: 'cls-6', name: 'أ' },
  { id: 'sec-5a', classId: 'cls-5', name: 'أ' },
];

const subjects: Subject[] = [
  { id: 'sub-6-arab', classId: 'cls-6', name: 'اللغة العربية', maxScore: 100, passScore: 50, order: 1 },
  { id: 'sub-6-math', classId: 'cls-6', name: 'الرياضيات', maxScore: 100, passScore: 50, order: 2 },
  { id: 'sub-5-phys', classId: 'cls-5', name: 'الفيزياء', maxScore: 100, passScore: 50, order: 1 },
];

const students: Student[] = [
  {
    id: 'stu-1',
    name: 'علي حسن',
    seatNumber: 1,
    academicYearId: 'ay-2026',
    classId: 'cls-6',
    sectionId: 'sec-6a',
    status: 'regular',
  },
  {
    id: 'stu-2',
    name: 'زهراء كريم',
    seatNumber: 2,
    academicYearId: 'ay-2026',
    classId: 'cls-6',
    sectionId: 'sec-6a',
    status: 'regular',
  },
  {
    id: 'stu-3',
    name: 'مصطفى عادل',
    seatNumber: 3,
    academicYearId: 'ay-2026',
    classId: 'cls-6',
    sectionId: 'sec-6a',
    status: 'regular',
  },
  {
    id: 'stu-4',
    name: 'سارة علي',
    seatNumber: 4,
    academicYearId: 'ay-2026',
    classId: 'cls-5',
    sectionId: 'sec-5a',
    status: 'regular',
  },
];

function makeGrade(
  classId: string,
  sectionId: string,
  subjectId: string,
  studentId: string,
  scores: Partial<GradeRecord>
): [string, GradeRecord] {
  const key = buildGradeKey('ay-2026', classId, sectionId, subjectId, studentId);
  return [
    key,
    {
      id: key,
      academicYearId: 'ay-2026',
      classId,
      sectionId,
      subjectId,
      studentId,
      term1Score: null,
      midtermScore: null,
      term2Score: null,
      termYearlyScore: null,
      finalExamScore: null,
      finalScore: null,
      secondRoundScore: null,
      secondRoundFinalScore: null,
      lastUpdated: new Date().toISOString(),
      ...scores,
    },
  ];
}

const sampleGrades: Record<string, GradeRecord> = Object.fromEntries([
  // stu-1: complete & passes both (yearly 70, 80) -> eligible
  makeGrade('cls-6', 'sec-6a', 'sub-6-arab', 'stu-1', {
    term1Score: 70,
    midtermScore: 70,
    term2Score: 70,
    termYearlyScore: 70,
  }),
  makeGrade('cls-6', 'sec-6a', 'sub-6-math', 'stu-1', {
    term1Score: 40,
    midtermScore: 60,
    term2Score: 90,
    termYearlyScore: 63,
  }),
  // stu-2: complete, fails BOTH (30 and 46), maxAllowed = 1 -> ineligible without assistance,
  // OR eligible if 4 marks assistance makes math 50 (leaving 1 failing < maxAllowed=1)
  makeGrade('cls-6', 'sec-6a', 'sub-6-arab', 'stu-2', {
    term1Score: 30,
    midtermScore: 30,
    term2Score: 30,
    termYearlyScore: 30,
  }),
  makeGrade('cls-6', 'sec-6a', 'sub-6-math', 'stu-2', {
    term1Score: 40,
    midtermScore: 48,
    term2Score: 50,
    termYearlyScore: 46,
  }),
  // stu-3: arab complete (80), math INCOMPLETE (termYearlyScore null & missing term2) -> needsCompletion
  makeGrade('cls-6', 'sec-6a', 'sub-6-arab', 'stu-3', {
    term1Score: 80,
    midtermScore: 80,
    term2Score: 80,
    termYearlyScore: 80,
  }),
  makeGrade('cls-6', 'sec-6a', 'sub-6-math', 'stu-3', {
    term1Score: 55,
    midtermScore: 60,
    term2Score: null,
    termYearlyScore: null,
  }),
  // stu-4 (non-final class): passes Physics cleanly -> cls-5 gets 100% pass rate
  makeGrade('cls-5', 'sec-5a', 'sub-5-phys', 'stu-4', {
    term1Score: 88,
    midtermScore: 90,
    term2Score: 92,
    termYearlyScore: 90,
  }),
]);

const ministerialSettingsMap: Record<string, MinisterialEligibilitySettings> = {
  'ay-2026_cls-6': {
    academicYearId: 'ay-2026',
    classId: 'cls-6',
    maxAllowedMakeupSubjects: 1,
    assistanceMarks: [
      { id: 'asst-1', name: 'مساعدة 5 درجات', marks: 5, isActive: true, applyToGradeEntry: true },
    ],
  },
};

runTest('1. Ministerial summary classifies eligible, ineligible, and needsCompletion accurately', () => {
  const withoutGrant = computeDashboardMinisterialSummary({
    academicYearId: 'ay-2026',
    classes: [finalClass, nonFinalClass],
    subjects,
    students,
    grades: sampleGrades,
    roundingRule: 'standard',
    ministerialEligibilitySettings: ministerialSettingsMap,
    ministerialAssistanceGrants: {},
  });

  assert.equal(withoutGrant.finalClassesCount, 1);
  assert.equal(withoutGrant.totalFinalStudents, 3);
  assert.equal(withoutGrant.eligibleCount, 1);
  assert.equal(withoutGrant.ineligibleCount, 1);
  assert.equal(withoutGrant.needsCompletionCount, 1);

  // Applying approved grant rescues stu-2 math (46 + 4 = 50 -> 1 makeup <= maxAllowed=1)
  const grant: MinisterialAssistanceGrant = {
    id: 'ay-2026_cls-6_sec-6a_stu-2_sub-6-math_asst-1',
    academicYearId: 'ay-2026',
    classId: 'cls-6',
    sectionId: 'sec-6a',
    studentId: 'stu-2',
    subjectId: 'sub-6-math',
    assistanceId: 'asst-1',
    marksApplied: 4,
    grantedAt: new Date().toISOString(),
  };

  const withGrant = computeDashboardMinisterialSummary({
    academicYearId: 'ay-2026',
    classes: [finalClass, nonFinalClass],
    subjects,
    students,
    grades: sampleGrades,
    roundingRule: 'standard',
    ministerialEligibilitySettings: ministerialSettingsMap,
    ministerialAssistanceGrants: { [grant.id]: grant },
  });

  assert.equal(withGrant.eligibleCount, 2);
  assert.equal(withGrant.ineligibleCount, 0);
  assert.equal(withGrant.needsCompletionCount, 1);
});

runTest('2. Performance summary & term comparison exclude incomplete grades and calculate exact deltas', () => {
  const decSettings: AcademicYearDecisionSettings = {
    academicYearId: 'ay-2026',
    maxFailedSubjectsAllowed: 4,
    primaryAssistanceMarks: 10,
    secondRoundAdditionalAssistanceMarks: 0,
  };

  const perf = computeDashboardPerformanceSummary({
    academicYearId: 'ay-2026',
    selectedClassId: 'cls-6',
    selectedSectionId: 'all',
    classes: [finalClass, nonFinalClass],
    subjects,
    students,
    grades: sampleGrades,
    roundingRule: 'standard',
    decisionSettings: decSettings,
    ministerialEligibilitySettings: ministerialSettingsMap,
  });

  // Arabic in cls-6: stu-1 pass, stu-2 fail, stu-3 pass across 3 terms -> 6/9 = 66.7%
  // Math in cls-6:
  //   term1: stu-1(40 fail), stu-2(40 fail), stu-3(55 pass) -> 1/3 = 33.3%
  //   midterm: stu-1(60 pass), stu-2(48 fail), stu-3(60 pass) -> 2/3 = 66.7%
  //   term2: stu-1(90 pass), stu-2(50 pass), stu-3(null excluded!) -> 2/2 = 100%
  //   Math aggregate: (1+2+2)/(3+3+2) = 5/8 = 62.5%
  //   Math improvement: 100 - 33.3 = +66.7 percentage points!
  assert.equal(perf.highestSubject?.subjectName, 'اللغة العربية');
  assert.equal(perf.highestSubject?.passRate, 66.7);
  assert.equal(perf.lowestSubject?.subjectName, 'الرياضيات');
  assert.equal(perf.lowestSubject?.passRate, 62.5);
  assert.equal(perf.topClass?.className, 'الخامس العلمي');
  assert.equal(perf.topClass?.passRate, 100);
  assert.equal(perf.topImprovedSubject?.name, 'الرياضيات');
  assert.equal(perf.topImprovedSubject?.points, 66.7);

  // Verify term2 incomplete grade for stu-3 is excluded from math term2 denominator (completedCount = 2)
  const mathRow = perf.termComparison.rows.find((r) => r.subject.id === 'sub-6-math');
  assert.equal(mathRow?.cells.term2Score.completedCount, 2);
  assert.equal(mathRow?.cells.term2Score.incompleteCount, 1);
  assert.equal(mathRow?.cells.term2Score.passRate, 100);
});

runTest('3. Notifications reconcile without duplicates across repeated runs and preserve history', () => {
  const candidates = generateLiveNotificationCandidates({
    academicYears: [year2026],
    classes: [finalClass, nonFinalClass],
    sections,
    subjects,
    students,
    grades: sampleGrades,
    settings: baseSettings,
    ministerialEligibilitySettings: ministerialSettingsMap,
  });

  // Should detect missing grades, incomplete class (cls-6), complete class (cls-5), and ministerial review
  const keys = new Set(candidates.map((c) => c.issueKey));
  assert.ok(keys.has('missing_grades:ay-2026'));
  assert.ok(keys.has('class_incomplete:ay-2026:cls-6'));
  assert.ok(keys.has('class_complete:ay-2026:cls-5'));
  assert.ok(keys.has('ministerial_review:ay-2026'));

  const firstRun = reconcileNotifications([], candidates, '2026-12-03T10:00:00.000Z');
  assert.equal(firstRun.changed, true);
  const initialCount = firstRun.notifications.length;
  assert.equal(initialCount, candidates.length);

  // Simulated app restart with identical data -> changed MUST be false & zero duplicates!
  const secondRun = reconcileNotifications(firstRun.notifications, candidates, '2026-12-03T11:00:00.000Z');
  assert.equal(secondRun.changed, false);
  assert.equal(secondRun.notifications.length, initialCount);

  // Mark one notification read, then problem changes count -> updates in-place with NO duplicate
  const markedRead = secondRun.notifications.map((n) =>
    n.issueKey === 'missing_grades:ay-2026' ? { ...n, isRead: true, readAt: '2026-12-03T11:05:00.000Z' } : n
  );
  const updatedCandidates = candidates.map((c) =>
    c.issueKey === 'missing_grades:ay-2026'
      ? { ...c, message: 'توجد 5 درجات غير مكتملة الآن', fingerprint: 'missing:term2:5:1' }
      : c
  );
  const thirdRun = reconcileNotifications(markedRead, updatedCandidates, '2026-12-03T12:00:00.000Z');
  assert.equal(thirdRun.changed, true);
  assert.equal(
    thirdRun.notifications.filter((n) => n.issueKey === 'missing_grades:ay-2026').length,
    1
  );
  assert.equal(
    thirdRun.notifications.find((n) => n.issueKey === 'missing_grades:ay-2026')?.message,
    'توجد 5 درجات غير مكتملة الآن'
  );

  // Resolve missing_grades issue -> retained in history as isResolved: true
  const withoutMissing = updatedCandidates.filter((c) => c.issueKey !== 'missing_grades:ay-2026');
  const fourthRun = reconcileNotifications(thirdRun.notifications, withoutMissing, '2026-12-03T13:00:00.000Z');
  const resolvedItem = fourthRun.notifications.find((n) => n.issueKey === 'missing_grades:ay-2026');
  assert.ok(resolvedItem);
  assert.equal(resolvedItem.isResolved, true);
  assert.equal(resolvedItem.isRead, true);
});

runTest('4. Latest important activity logs returns latest 3 mutations sorted newest-first', () => {
  const logs: SystemActivityLog[] = [
    {
      id: 'l1',
      actorUsername: 'admin',
      actionType: 'create',
      sectionKey: 'students',
      sectionLabel: 'إدارة الطلاب',
      entityType: 'student',
      entityName: 'أحمد',
      description: 'إضافة الطالب أحمد',
      timestamp: '2026-12-01T08:00:00.000Z',
    },
    {
      id: 'l2',
      actorUsername: 'admin',
      actionType: 'update',
      sectionKey: 'grades',
      sectionLabel: 'إدخال الدرجات',
      entityType: 'grade',
      entityName: 'الرياضيات',
      description: 'تعديل درجة الرياضيات',
      timestamp: '2026-12-03T10:00:00.000Z',
    },
    {
      id: 'l3',
      actorUsername: 'admin',
      actionType: 'delete',
      sectionKey: 'subjects',
      sectionLabel: 'إدارة المواد الدراسية',
      entityType: 'subject',
      entityName: 'الفنية',
      description: 'حذف المادة الفنية',
      timestamp: '2026-12-02T12:00:00.000Z',
    },
    {
      id: 'l4',
      actorUsername: 'admin',
      actionType: 'update',
      sectionKey: 'classes',
      sectionLabel: 'إدارة الصفوف والشعب',
      entityType: 'class',
      entityName: 'السادس العلمي',
      description: 'تعديل بيانات الصف',
      timestamp: '2026-12-03T11:00:00.000Z',
    },
  ];

  const latest3 = getLatestImportantActivityLogs(logs, 3);
  assert.equal(latest3.length, 3);
  assert.deepEqual(
    latest3.map((l) => l.id),
    ['l4', 'l2', 'l3']
  );
});

async function runStorageNotificationTest() {
  try {
    const { db } = await import('../services/storage');
    await db.whenReady();
    const beforeLogsCount = db.getActivityLogs().length;
    db.syncSystemNotifications(false);
    const notifs = db.getSystemNotifications();
    if (notifs.length > 0) {
      db.markNotificationAsRead(notifs[0].id);
      assert.equal(db.getSystemNotifications().find((n) => n.id === notifs[0].id)?.isRead, true);
      db.markAllNotificationsAsRead();
      assert.equal(
        db.getSystemNotifications().some((n) => !n.isRead),
        false
      );
    }
    const afterLogsCount = db.getActivityLogs().length;
    assert.equal(afterLogsCount, beforeLogsCount);
    console.log('✅ PASS: 5. Storage notification read helpers work cleanly without creating activity logs');
    passed++;
  } catch (err) {
    console.error('❌ FAIL: 5. Storage notification read helpers work cleanly without creating activity logs');
    console.error(err);
    failed++;
  }

  console.log(`\nDashboard Redesign Tests: ${passed} Passed, ${failed} Failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

runStorageNotificationTest();
