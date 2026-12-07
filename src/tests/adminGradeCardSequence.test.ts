import assert from 'node:assert';

// Polyfill browser globals for Node.js environment before importing storage module
if (typeof globalThis.localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value;
    },
    removeItem: (key: string) => delete store[key],
    clear: () => {
      for (const k of Object.keys(store)) delete store[k];
    },
  };
}

if (typeof globalThis.requestAnimationFrame === 'undefined') {
  (globalThis as any).requestAnimationFrame = (cb: Function) => setTimeout(cb, 0);
}

// Dynamically import project modules after globals polyfill
const {
  db,
  DEFAULT_ADMIN_CARD_TEMPLATE,
  DEFAULT_ADMIN_SCHOOL_NAME_ELEMENT_ID,
  DEFAULT_ADMIN_SCHOOL_NAME_TEXT,
} = await import('../services/storage');
const { calculateAdminStudentSequences } = await import('../utils/adminSequenceUtils');
const {
  resolveStudentCardDynamicValue,
  resolveTextWithDynamicTokens,
} = await import('../components/Reports/StudentCardCanvas');
import { SchoolClass, Section, Student, AppSettings } from '../types';

console.log('--- Running Admin Grade Card Sequence & School Name Tests ---');

// Mock data setup
const mockClasses: SchoolClass[] = [
  { id: 'c1', name: 'الرابع علمي', stage: 'إعدادي', classType: 'non_final', order: 1 },
  { id: 'c2', name: 'الخامس علمي', stage: 'إعدادي', classType: 'non_final', order: 2 },
  { id: 'c3', name: 'السادس العلمي', stage: 'إعدادي', classType: 'final', order: 3 },
  { id: 'c4', name: 'السادس الأدبي', stage: 'إعدادي', classType: 'final', order: 4 },
];

const mockSections: Section[] = [
  { id: 'sec-c1-a', classId: 'c1', name: 'أ' },
  { id: 'sec-c1-b', classId: 'c1', name: 'ب' },
  { id: 'sec-c2-a', classId: 'c2', name: 'أ' },
  { id: 'sec-c3-a', classId: 'c3', name: 'أ' },
  { id: 'sec-c4-a', classId: 'c4', name: 'أ' },
];

const mockStudentsYear1: Student[] = [
  // Non-final Class c1, Section A (seat numbers 105, 101)
  { id: 's1', name: 'زيد علي', seatNumber: 105, academicYearId: 'y2026', classId: 'c1', sectionId: 'sec-c1-a' },
  { id: 's2', name: 'أحمد حسن', seatNumber: 101, academicYearId: 'y2026', classId: 'c1', sectionId: 'sec-c1-a' },
  // Non-final Class c1, Section B (seat number 102)
  { id: 's3', name: 'بلال عثمان', seatNumber: 102, academicYearId: 'y2026', classId: 'c1', sectionId: 'sec-c1-b' },
  // Non-final Class c2, Section A (seat number 50)
  { id: 's4', name: 'خالد وليد', seatNumber: 50, academicYearId: 'y2026', classId: 'c2', sectionId: 'sec-c2-a' },

  // Final Class c3, Section A (seat numbers 201, 202)
  { id: 's5', name: 'طارق زياد', seatNumber: 202, academicYearId: 'y2026', classId: 'c3', sectionId: 'sec-c3-a' },
  { id: 's6', name: 'سعد معاذ', seatNumber: 201, academicYearId: 'y2026', classId: 'c3', sectionId: 'sec-c3-a' },
  // Final Class c4, Section A (seat number 301)
  { id: 's7', name: 'عمر فاروق', seatNumber: 301, academicYearId: 'y2026', classId: 'c4', sectionId: 'sec-c4-a' },

  // Student from different academic year
  { id: 's8', name: 'طالب عام سابق', seatNumber: 10, academicYearId: 'y2025', classId: 'c1', sectionId: 'sec-c1-a' },
];

// Test 1: Independent sequence calculation for non-final vs final
console.log('Test 1: Non-final and final independent student sequence grouping...');
{
  const seqMap = calculateAdminStudentSequences(
    mockStudentsYear1,
    mockClasses,
    mockSections,
    'y2026'
  );

  // Non-final students (c1 and c2):
  // Ordering:
  // c1 order=1, sec-c1-a (s2 seat 101, then s1 seat 105) -> seq 1, seq 2
  // c1 order=1, sec-c1-b (s3 seat 102) -> seq 3
  // c2 order=2, sec-c2-a (s4 seat 50) -> seq 4
  assert.strictEqual(seqMap['s2'], 1, 'Student s2 (c1, sec-A, seat 101) should be #1 in non-final');
  assert.strictEqual(seqMap['s1'], 2, 'Student s1 (c1, sec-A, seat 105) should be #2 in non-final');
  assert.strictEqual(seqMap['s3'], 3, 'Student s3 (c1, sec-B, seat 102) should be #3 in non-final');
  assert.strictEqual(seqMap['s4'], 4, 'Student s4 (c2, sec-A, seat 50) should be #4 in non-final');

  // Final students (c3 and c4):
  // Independent sequence starts at 1!
  // c3 order=3, sec-c3-a (s6 seat 201, s5 seat 202) -> seq 1, seq 2
  // c4 order=4, sec-c4-a (s7 seat 301) -> seq 3
  assert.strictEqual(seqMap['s6'], 1, 'Final student s6 (c3, seat 201) should start independent sequence at #1');
  assert.strictEqual(seqMap['s5'], 2, 'Final student s5 (c3, seat 202) should be #2 in final');
  assert.strictEqual(seqMap['s7'], 3, 'Final student s7 (c4, seat 301) should be #3 in final');

  // Student from different year should not be included
  assert.strictEqual(seqMap['s8'], undefined, 'Student from year y2025 should not be in y2026 sequence map');

  // Verify SQLite/stored seatNumber was untouched
  assert.strictEqual(mockStudentsYear1[0].seatNumber, 105, 'Student seatNumber in memory/store must remain 105');
  assert.strictEqual(mockStudentsYear1[1].seatNumber, 101, 'Student seatNumber in memory/store must remain 101');
  console.log('✓ Test 1 passed: Independent sequences for non-final and final are calculated accurately.');
}

// Test 2: Dynamic recalculation upon adding, moving or toggling class type
console.log('Test 2: Dynamic reactivity on student movement and classType toggle...');
{
  // Toggle class c2 from non_final to final
  const updatedClasses: SchoolClass[] = mockClasses.map((c) =>
    c.id === 'c2' ? { ...c, classType: 'final' as const } : c
  );

  const seqMapUpdated = calculateAdminStudentSequences(
    mockStudentsYear1,
    updatedClasses,
    mockSections,
    'y2026'
  );

  // Now non-final students only include c1 (s1, s2, s3) -> 1, 2, 3
  assert.strictEqual(seqMapUpdated['s2'], 1);
  assert.strictEqual(seqMapUpdated['s1'], 2);
  assert.strictEqual(seqMapUpdated['s3'], 3);

  // And s4 is now in final students!
  // Final classes: c2 (order 2), c3 (order 3), c4 (order 4)
  // s4 is in c2 -> seq 1 in final!
  assert.strictEqual(seqMapUpdated['s4'], 1, 's4 moved to final class c2, so now starts at #1 in final');
  assert.strictEqual(seqMapUpdated['s6'], 2, 's6 in c3 is now #2 in final');
  assert.strictEqual(seqMapUpdated['s5'], 3, 's5 in c3 is now #3 in final');
  assert.strictEqual(seqMapUpdated['s7'], 4, 's7 in c4 is now #4 in final');
  console.log('✓ Test 2 passed: Dynamic recalculation reacts correctly to classType change.');
}

// Test 3: Admin School Name template element requirements
console.log('Test 3: Two-line centered school name element in admin card template...');
{
  const adminTemplate = db.getAdminCardTemplate();
  assert(adminTemplate, 'Admin card template must exist');
  assert(Array.isArray(adminTemplate.elements), 'Elements must be an array');

  const schoolNameEl = adminTemplate.elements.find(
    (el: any) =>
      el.id === DEFAULT_ADMIN_SCHOOL_NAME_ELEMENT_ID ||
      (el.type === 'text' && el.text?.includes('اعدادية داقوق للبنين'))
  );

  assert(schoolNameEl, 'Must contain school name text element for اعدادية داقوق للبنين');
  assert.strictEqual(schoolNameEl.type, 'text', 'Element type must be text');
  assert.strictEqual(schoolNameEl.text, DEFAULT_ADMIN_SCHOOL_NAME_TEXT, 'Text must match "ادارة\\nاعدادية داقوق للبنين"');
  assert.strictEqual(schoolNameEl.textAlign, 'center', 'Text must be centered horizontally');
  assert.strictEqual(schoolNameEl.verticalAlign, 'middle', 'Text must be centered vertically');

  // Verify DEFAULT_ADMIN_CARD_TEMPLATE contains it
  const defaultEl = DEFAULT_ADMIN_CARD_TEMPLATE.elements.find((el: any) => el.id === DEFAULT_ADMIN_SCHOOL_NAME_ELEMENT_ID);
  assert(defaultEl, 'DEFAULT_ADMIN_CARD_TEMPLATE must contain default admin school name element');
  assert.strictEqual(defaultEl.text, 'ادارة\nاعدادية داقوق للبنين');
  console.log('✓ Test 3 passed: School name element meets two-line centered requirements.');
}

// Test 4: Dynamic resolution of seatNumber and adminSequence in admin context
console.log('Test 4: Dynamic token and field resolution with admin sequence...');
{
  const dummySettings: AppSettings = {
    schoolName: 'اعدادية داقوق للبنين',
    directorName: 'أ. أحمد',
    examCommitteeHead: 'أ. محمد',
    city: 'كركوك',
    roundingRule: 'standard',
    maxScoreDefault: 100,
    passScoreDefault: 50,
    confirmPreviousTermEdits: false,
    theme: 'light',
  };

  const student = mockStudentsYear1[0]; // seatNumber: 105

  // Context WITH adminStudentSequence (Admin Grade Card context)
  const adminContext = {
    student,
    academicYearName: '2026–2027',
    className: 'الرابع علمي',
    sectionName: 'أ',
    settings: dummySettings,
    adminStudentSequence: 2, // Calculated sequence
  };

  // 'seatNumber' should resolve to 2 in admin context
  const resolvedSeatInAdmin = resolveStudentCardDynamicValue('seatNumber', adminContext);
  assert.strictEqual(resolvedSeatInAdmin, '2', 'seatNumber must resolve to adminStudentSequence in admin context');

  // 'adminSequence' should also resolve to 2
  const resolvedAdminSeq = resolveStudentCardDynamicValue('adminSequence', adminContext);
  assert.strictEqual(resolvedAdminSeq, '2', 'adminSequence must resolve to adminStudentSequence');

  // Token resolution in compound text
  const templateText = 'تسلسل الطالب: {{seatNumber}} / تسلسل الإدارة: {{adminSequence}}';
  const resolvedText = resolveTextWithDynamicTokens(templateText, adminContext);
  assert.strictEqual(
    resolvedText,
    'تسلسل الطالب: 2 / تسلسل الإدارة: 2',
    'Tokens {{seatNumber}} and {{adminSequence}} must resolve to admin sequence'
  );

  // Context WITHOUT adminStudentSequence (Standard student card context)
  const standardContext = {
    student,
    academicYearName: '2026–2027',
    className: 'الرابع علمي',
    sectionName: 'أ',
    settings: dummySettings,
  };

  const resolvedSeatInStandard = resolveStudentCardDynamicValue('seatNumber', standardContext);
  assert.strictEqual(
    resolvedSeatInStandard,
    '105',
    'seatNumber must resolve to original student.seatNumber (105) when outside admin context'
  );
  console.log('✓ Test 4 passed: Dynamic tokens and fields resolve correctly in admin and standard contexts.');
}

console.log('All Admin Grade Card tests passed successfully! 🎉');
process.exit(0);
