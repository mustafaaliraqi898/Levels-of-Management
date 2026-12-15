/**
 * Honor Roll (لوحة المتفوقين / الأوائل) Comprehensive Test Suite
 *
 * Covers:
 * 1. Single-section class ranking
 * 2. Multi-section class ranking (all sections combined, NOT single section or alphabetical)
 * 3. Top student from each section
 * 4. All top students from a single section
 * 5. Tie handling at 10th place (11, 12, and multi-page 28+ tied students)
 * 6. Exclusion of incomplete/missing grades, failed, supplementary, general-exempt, and accurate individual-exemption handling
 * 7. Empty / no-qualified-students state
 * 8. Dynamic director name on final page left side ONLY, zero stamp/signature lines
 * 9. School logo in center + watermark when present, omitted cleanly when absent, and zero forbidden texts
 * 10. Print/PDF/PNG single-source-of-truth isolation + DOMPurify security sanitization
 * 11. Real Headless Chromium PDF & PNG verification (1-page and multi-page A4 portrait, bounding-box layout assertions)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';

import {
  AcademicYearDecisionSettings,
  ExemptionSettings,
  GradeRecord,
  SchoolClass,
  Section,
  Student,
  Subject,
} from '../types';
import { calculateHonorRollStudents } from '../utils/honorRollUtils';
import { HonorRollPrintDocument, paginateHonorRollRows } from '../components/Reports/HonorRollPrintDocument';
import { buildIsolatedReportHtml } from '../services/printService';

const require = createRequire(import.meta.url);
const { sanitizeAndWrapPrintHtml } = require('../../electron/print-sanitizer.cjs');

const YEAR_ID = 'year-2026';
const CLASS_ID = 'class-4-sci';

const DEFAULT_DECISION: AcademicYearDecisionSettings = {
  academicYearId: YEAR_ID,
  maxFailedSubjectsAllowed: 4,
  primaryAssistanceMarks: 10,
  secondRoundAdditionalAssistanceMarks: 0,
};

const DEFAULT_EXEMPTION: ExemptionSettings = {
  academicYearId: YEAR_ID,
  generalMinAverage: 85,
  generalMinSubjectScore: 75,
  enableGeneralJabr: false,
  isGeneralExemptionEnabled: false,
  individualMinScore: 90,
  isIndividualExemptionEnabled: false,
  isConfigured: false,
};

const buildKey = (
  academicYearId: string,
  classId: string,
  sectionId: string,
  subjectId: string,
  studentId: string
) => `${academicYearId}_${classId}_${sectionId}_${subjectId}_${studentId}`;

function makeSubjects(classId = CLASS_ID, count = 4): Subject[] {
  const names = ['الرياضيات', 'الفيزياء', 'الكيمياء', 'الأحياء', 'اللغة العربية', 'الإنكليزية'];
  return Array.from({ length: count }, (_, idx) => ({
    id: `sub-${idx + 1}`,
    classId,
    name: names[idx] || `مادة ${idx + 1}`,
    maxScore: 100,
    passScore: 50,
    order: idx + 1,
  }));
}

function makeStudent(
  id: string,
  name: string,
  sectionId: string,
  seatNumber: number,
  overrides: Partial<Student> = {}
): Student {
  return {
    id,
    name,
    seatNumber,
    academicYearId: YEAR_ID,
    classId: CLASS_ID,
    sectionId,
    status: 'regular',
    ...overrides,
  };
}

function assignUniformGrades(
  grades: Record<string, GradeRecord>,
  student: Student,
  subjects: Subject[],
  scoresBySubject: number[] | ((subIndex: number) => number | null),
  overridesBySubject?: Record<string, Partial<GradeRecord>>
) {
  subjects.forEach((sub, idx) => {
    const val = typeof scoresBySubject === 'function' ? scoresBySubject(idx) : scoresBySubject[idx];
    const key = buildKey(YEAR_ID, student.classId, student.sectionId, sub.id, student.id);
    grades[key] = {
      id: key,
      academicYearId: YEAR_ID,
      classId: student.classId,
      sectionId: student.sectionId,
      subjectId: sub.id,
      studentId: student.id,
      term1Score: val,
      midtermScore: val,
      term2Score: val,
      termYearlyScore: val,
      finalExamScore: val,
      finalScore: val,
      secondRoundScore: null,
      secondRoundFinalScore: null,
      lastUpdated: '2026-06-01T00:00:00.000Z',
      ...(overridesBySubject?.[sub.id] || {}),
    };
  });
}

// Minimal 16x16 valid PNG data URL for real Chromium image/watermark verification
const SAMPLE_LOGO_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAACXBIWXMAAAsTAAALEwEAmpwYAAAAJElEQVR4nGP4z8BAEmIY1UAnQ5j+MyAFVAMN+j+qYVQDIAAA2i8BA+kY70kAAAAASUVORK5CYII=';

function loadBuiltTailwindCss(): string {
  const assetsDir = path.join(process.cwd(), 'dist', 'assets');
  if (fs.existsSync(assetsDir)) {
    const cssFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.css'));
    if (cssFiles.length > 0) {
      return cssFiles.map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8')).join('\n');
    }
  }
  return `
    .grid { display: grid; }
    .flex { display: flex; }
    .flex-col { flex-direction: column; }
    .items-center { align-items: center; }
    .justify-center { justify-content: center; }
    .justify-end { justify-content: flex-end; }
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .text-left { text-align: left; }
    .bg-white { background-color: #ffffff; }
  `;
}

async function runHonorRollTests() {
  console.log('--------------------------------------------------');
  console.log('🏆 Running Honor Roll (لوحة المتفوقين) Test Suite...');
  console.log('--------------------------------------------------');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, name: string) {
    if (condition) {
      console.log(`  ✅ PASSED: ${name}`);
      passed++;
    } else {
      console.error(`  ❌ FAILED: ${name}`);
      failed++;
    }
  }

  const schoolClass: SchoolClass = {
    id: CLASS_ID,
    name: 'الرابع العلمي',
    stage: 'إعدادي',
    classType: 'non_final',
    order: 1,
    academicYearId: YEAR_ID,
  };
  const subjects = makeSubjects(CLASS_ID, 4);

  // ------------------------------------------------------------------
  // 1. Single-Section Class
  // ------------------------------------------------------------------
  {
    const sections: Section[] = [{ id: 'sec-a', classId: CLASS_ID, name: 'أ' }];
    const students: Student[] = [];
    const grades: Record<string, GradeRecord> = {};
    // 14 students created in reverse alphabetical / seat order to verify sorting is strictly by average
    for (let i = 1; i <= 14; i++) {
      const stu = makeStudent(`s1-${i}`, `طالب ${String.fromCharCode(0x0623 + i)}`, 'sec-a', i);
      students.push(stu);
      assignUniformGrades(grades, stu, subjects, () => 80 + i); // 81..94
    }

    const res = calculateHonorRollStudents({
      academicYearId: YEAR_ID,
      schoolClass,
      classId: CLASS_ID,
      sections,
      subjects,
      students,
      grades,
      decisionSettings: DEFAULT_DECISION,
      roundingRule: 'standard',
      exemptionSettings: DEFAULT_EXEMPTION,
      buildGradeKeyFn: buildKey,
    });

    assert(
      res.entries.length === 10 &&
        res.topThree.length === 3 &&
        res.remaining.length === 7 &&
        res.entries[0].average === 94 &&
        res.entries[0].rank === 1 &&
        res.entries[9].average === 85 &&
        res.entries[9].rank === 10 &&
        res.entries.every((e) => e.sectionName === 'أ'),
      '1. ترتيب صف من شعبة واحدة تنازلياً حسب المعدل النهائي واختيار أعلى 10 طلبة فقط'
    );
  }

  // ------------------------------------------------------------------
  // 2 & 3. Multi-Section Class + Top Student From Each Section
  // ------------------------------------------------------------------
  {
    const sections: Section[] = [
      { id: 'sec-a', classId: CLASS_ID, name: 'أ' },
      { id: 'sec-b', classId: CLASS_ID, name: 'ب' },
      { id: 'sec-c', classId: CLASS_ID, name: 'ج' },
    ];
    const students: Student[] = [
      // Section A has alphabetically earliest names ('أحمد...') with lower scores than C/B top students
      makeStudent('a-1', 'أحمد باقر علي', 'sec-a', 1),
      makeStudent('a-2', 'أحمد ثامر كريم', 'sec-a', 2),
      makeStudent('a-3', 'إبراهيم سالم حسن', 'sec-a', 3),
      makeStudent('a-4', 'باسم كاظم ناصر', 'sec-a', 4),
      makeStudent('b-1', 'زيد محمد حسين', 'sec-b', 1),
      makeStudent('b-2', 'سجاد عادل جاسم', 'sec-b', 2),
      makeStudent('b-3', 'طارق نصير وليد', 'sec-b', 3),
      makeStudent('b-4', 'علي حيدر طالب', 'sec-b', 4),
      makeStudent('c-1', 'يوسف سامر جواد', 'sec-c', 1),
      makeStudent('c-2', 'مصطفى قاسم رحيم', 'sec-c', 2),
      makeStudent('c-3', 'مرتضى فاضل عباس', 'sec-c', 3),
      makeStudent('c-4', 'كرار نبيل صادق', 'sec-c', 4),
    ];
    const scoreMap: Record<string, number> = {
      'c-1': 99, // Rank 1 in section ج
      'b-1': 98, // Rank 2 in section ب
      'a-1': 97, // Rank 3 in section أ
      'b-2': 95,
      'c-2': 94,
      'a-2': 93,
      'c-3': 92,
      'b-3': 91,
      'a-3': 90,
      'c-4': 89,
      'b-4': 84,
      'a-4': 82,
    };
    const grades: Record<string, GradeRecord> = {};
    students.forEach((stu) => {
      assignUniformGrades(grades, stu, subjects, () => scoreMap[stu.id]);
    });

    const res = calculateHonorRollStudents({
      academicYearId: YEAR_ID,
      schoolClass,
      classId: CLASS_ID,
      sections,
      subjects,
      students,
      grades,
      decisionSettings: DEFAULT_DECISION,
      roundingRule: 'standard',
      exemptionSettings: DEFAULT_EXEMPTION,
      buildGradeKeyFn: buildKey,
    });

    assert(
      res.entries.length === 10 &&
        res.topThree[0].student.id === 'c-1' &&
        res.topThree[0].sectionName === 'ج' &&
        res.topThree[1].student.id === 'b-1' &&
        res.topThree[1].sectionName === 'ب' &&
        res.topThree[2].student.id === 'a-1' &&
        res.topThree[2].sectionName === 'أ' &&
        !res.entries.some((e) => e.student.id === 'b-4' || e.student.id === 'a-4'),
      '2 و 3. دمج جميع شُعب الصف وترتيب الطلبة من الأعلى معدلاً عبر الشعب مع عرض اسم الشعبة الصحيح'
    );
  }

  // ------------------------------------------------------------------
  // 4. All Top 10 From Single Section Even When Other Sections Exist
  // ------------------------------------------------------------------
  {
    const sections: Section[] = [
      { id: 'sec-a', classId: CLASS_ID, name: 'أ' },
      { id: 'sec-b', classId: CLASS_ID, name: 'ب' },
    ];
    const students: Student[] = [];
    const grades: Record<string, GradeRecord> = {};
    for (let i = 1; i <= 10; i++) {
      const sb = makeStudent(`sb-${i}`, `متفوق ب ${i}`, 'sec-b', i);
      students.push(sb);
      assignUniformGrades(grades, sb, subjects, () => 90 + (10 - i) * 0.5);
    }
    for (let i = 1; i <= 5; i++) {
      const sa = makeStudent(`sa-${i}`, `أقل أ ${i}`, 'sec-a', i);
      students.push(sa);
      assignUniformGrades(grades, sa, subjects, () => 75 + i);
    }

    const res = calculateHonorRollStudents({
      academicYearId: YEAR_ID,
      schoolClass,
      classId: CLASS_ID,
      sections,
      subjects,
      students,
      grades,
      decisionSettings: DEFAULT_DECISION,
      roundingRule: 'standard',
      exemptionSettings: DEFAULT_EXEMPTION,
      buildGradeKeyFn: buildKey,
    });

    assert(
      res.entries.length === 10 && res.entries.every((e) => e.sectionName === 'ب'),
      '4. حصر الأوائل العشرة في شعبة واحدة عندما تكون جميع معدلاتهم أعلى من بقية الشعب'
    );
  }

  // ------------------------------------------------------------------
  // 5. Ties at Rank 10 (Both 12-student tie and 28-student multi-page tie)
  // ------------------------------------------------------------------
  let multiPageTieResult!: ReturnType<typeof calculateHonorRollStudents>;
  {
    const sections: Section[] = [
      { id: 'sec-a', classId: CLASS_ID, name: 'أ' },
      { id: 'sec-b', classId: CLASS_ID, name: 'ب' },
    ];
    const students: Student[] = [];
    const grades: Record<string, GradeRecord> = {};
    // Ranks 1..9: 99..91
    for (let i = 1; i <= 9; i++) {
      const stu = makeStudent(`t-${i}`, `الأول-${i}`, i % 2 === 0 ? 'sec-b' : 'sec-a', i);
      students.push(stu);
      assignUniformGrades(grades, stu, subjects, () => 100 - i);
    }
    // 3 students tied at 10th place with average 90
    for (let j = 1; j <= 3; j++) {
      const stu = makeStudent(`tie10-${j}`, `متعادل-عاشر-${j}`, j % 2 === 0 ? 'sec-b' : 'sec-a', 20 + j);
      students.push(stu);
      assignUniformGrades(grades, stu, subjects, () => 90);
    }
    // Lower student with 89 (must NOT appear)
    const lowerStu = makeStudent('low-1', 'أقل من العاشر', 'sec-a', 99);
    students.push(lowerStu);
    assignUniformGrades(grades, lowerStu, subjects, () => 89);

    const resTie = calculateHonorRollStudents({
      academicYearId: YEAR_ID,
      schoolClass,
      classId: CLASS_ID,
      sections,
      subjects,
      students,
      grades,
      decisionSettings: DEFAULT_DECISION,
      roundingRule: 'standard',
      exemptionSettings: DEFAULT_EXEMPTION,
      buildGradeKeyFn: buildKey,
    });

    assert(
      resTie.entries.length === 12 &&
        resTie.entries.slice(9).every((e) => e.rank === 10 && e.average === 90 && e.isTied) &&
        !resTie.entries.some((e) => e.student.id === 'low-1'),
      '5أ. شمول جميع الطلبة المتعادلين في المركز العاشر (12 طالباً بدلاً من بتر القائمة عند 10)'
    );

    // Now test 28-student tie (9 top + 19 tied at rank 10) for multi-page A4 export
    for (let j = 4; j <= 19; j++) {
      const stu = makeStudent(`tie10-${j}`, `طالب متفوق متعادل ${j}`, j % 2 === 0 ? 'sec-b' : 'sec-a', 30 + j);
      students.push(stu);
      assignUniformGrades(grades, stu, subjects, () => 90);
    }
    multiPageTieResult = calculateHonorRollStudents({
      academicYearId: YEAR_ID,
      schoolClass,
      classId: CLASS_ID,
      sections,
      subjects,
      students,
      grades,
      decisionSettings: DEFAULT_DECISION,
      roundingRule: 'standard',
      exemptionSettings: DEFAULT_EXEMPTION,
      buildGradeKeyFn: buildKey,
    });

    assert(
      multiPageTieResult.entries.length === 28 &&
        multiPageTieResult.topThree.length === 3 &&
        multiPageTieResult.remaining.length === 25,
      '5ب. استيعاب تعادل كبير في المركز العاشر (28 طالباً = 3 في المنصة + 25 في الجدول)'
    );
  }

  // ------------------------------------------------------------------
  // 6. Exclusions: Empty/Incomplete, Failed, Supplementary, General Exempt, Individual Exempt
  // ------------------------------------------------------------------
  {
    const sections: Section[] = [{ id: 'sec-a', classId: CLASS_ID, name: 'أ' }];
    const stuValid = makeStudent('v-1', 'ناجح كامل', 'sec-a', 1);
    const stuIndivExempt = makeStudent('v-2', 'ناجح بإعفاء فردي', 'sec-a', 2, {
      individualExemptions: ['sub-4'],
    });
    const stuIncomplete = makeStudent('ex-inc', 'ناقص درجة مادة', 'sec-a', 3);
    const stuFailed = makeStudent('ex-fail', 'راسب بمادة رغم المعدل العالي', 'sec-a', 4);
    const stuGeneralExempt = makeStudent('ex-gen', 'معفى عام بدون امتحان نهائي', 'sec-a', 5, {
      isGeneralExempt: true,
    });
    const stuMakeup = makeStudent('ex-make', 'مكمّل بمادة', 'sec-a', 6);

    const enabledExemptions: ExemptionSettings = {
      ...DEFAULT_EXEMPTION,
      isGeneralExemptionEnabled: true,
      isIndividualExemptionEnabled: true,
      isConfigured: true,
    };

    const students = [stuValid, stuIndivExempt, stuIncomplete, stuFailed, stuGeneralExempt, stuMakeup];
    const grades: Record<string, GradeRecord> = {};

    // Non-exempt passing student: sub-1 yearly=70 (<75 prevents general exemption) + final=98 -> final=84; others yearly=88 (<90 so not individual exempt) + final=91 -> final=90 -> avg (84+90+90+90)/4 = 88.5
    assignUniformGrades(grades, stuValid, subjects, [88, 88, 88, 88], {
      'sub-1': { term1Score: 70, midtermScore: 70, term2Score: 70, termYearlyScore: 70, finalExamScore: 98, finalScore: 84 },
      'sub-2': { term1Score: 88, midtermScore: 88, term2Score: 88, termYearlyScore: 88, finalExamScore: 91, finalScore: 90 },
      'sub-3': { term1Score: 88, midtermScore: 88, term2Score: 88, termYearlyScore: 88, finalExamScore: 91, finalScore: 90 },
      'sub-4': { term1Score: 88, midtermScore: 88, term2Score: 88, termYearlyScore: 88, finalExamScore: 91, finalScore: 90 },
    });
    // Individually exempt in sub-4 (yearly=92 >= 90, final=null); sub-1 yearly=70 (<75) prevents general exemption -> 3 counted subjects: (84+92+92)/3 = 89.3
    assignUniformGrades(grades, stuIndivExempt, subjects, [88, 88, 88, 92], {
      'sub-1': { term1Score: 70, midtermScore: 70, term2Score: 70, termYearlyScore: 70, finalExamScore: 98, finalScore: 84 },
      'sub-2': { term1Score: 88, midtermScore: 88, term2Score: 88, termYearlyScore: 88, finalExamScore: 95, finalScore: 92 },
      'sub-3': { term1Score: 88, midtermScore: 88, term2Score: 88, termYearlyScore: 88, finalExamScore: 95, finalScore: 92 },
      'sub-4': {
        isIndividualExempt: true,
        term1Score: 92,
        midtermScore: 92,
        term2Score: 92,
        termYearlyScore: 92,
        finalExamScore: null,
        finalScore: null,
      },
    });
    // Missing final score on sub-4
    assignUniformGrades(grades, stuIncomplete, subjects, [70, 88, 88, 88], {
      'sub-4': { finalExamScore: null, finalScore: null },
    });
    // Failed in sub-4 (score 30, even with high average on others)
    assignUniformGrades(grades, stuFailed, subjects, [70, 88, 88, 30]);
    // General exempt (yearly >= 85 and all subjects >= 75, no final exam scores)
    assignUniformGrades(grades, stuGeneralExempt, subjects, [98, 98, 98, 98], {
      'sub-1': { finalExamScore: null, finalScore: null },
      'sub-2': { finalExamScore: null, finalScore: null },
      'sub-3': { finalExamScore: null, finalScore: null },
      'sub-4': { finalExamScore: null, finalScore: null },
    });
    // Supplementary student (failed 1 subject with 42 without passing)
    assignUniformGrades(grades, stuMakeup, subjects, [70, 88, 88, 42]);

    const res = calculateHonorRollStudents({
      academicYearId: YEAR_ID,
      schoolClass,
      classId: CLASS_ID,
      sections,
      subjects,
      students,
      grades,
      decisionSettings: { ...DEFAULT_DECISION, primaryAssistanceMarks: 0 },
      roundingRule: 'standard',
      exemptionSettings: enabledExemptions,
      buildGradeKeyFn: buildKey,
    });

    assert(
      res.entries.length === 2 &&
        res.entries[0].student.id === 'v-2' &&
        res.entries[0].countedSubjects === 3 &&
        res.entries[0].average === 89.3 &&
        res.entries[1].student.id === 'v-1' &&
        res.entries[1].countedSubjects === 4 &&
        res.entries[1].average === 88.5,
      '6. استبعاد غير المكتمل والراسب والمكمّل والمعفى عام بالكامل مع احتساب الإعفاء الفردي بدقة'
    );
  }

  // ------------------------------------------------------------------
  // 7, 8, 9. Component Markup, Empty State, Dynamic Director, Logo & Forbidden Text Rules
  // ------------------------------------------------------------------
  const paginate2Pages = paginateHonorRollRows({
    remainingCount: 25,
    rowHeights: Array.from({ length: 25 }, () => 34),
    page1AvailableWithFooter: 330,
    page1AvailableNoFooter: 390,
    contAvailableWithFooter: 730,
    contAvailableNoFooter: 790,
  });
  assert(
    paginate2Pages.length === 2 &&
      paginate2Pages[0].isPage1 &&
      !paginate2Pages[1].isPage1 &&
      paginate2Pages[0].endIdx + (paginate2Pages[1].endIdx - paginate2Pages[1].startIdx) === 25,
    'تقسيم 25 طالباً متبقياً إلى صفحتين نظيفتين دون تقطيع أو فقدان أي طالب'
  );

  // Render empty state
  const emptyMarkup = renderToStaticMarkup(
    React.createElement(HonorRollPrintDocument, {
      schoolName: 'إعدادية النجاح للبنين',
      academicYearName: '2026-2027',
      className: 'الرابع العلمي',
      directorName: 'أ. طارق عبد الله',
      numeralStyle: 'western',
      topThree: [],
      remaining: [],
    })
  );
  const emptyDoc = new JSDOM(emptyMarkup).window.document;
  assert(
    emptyMarkup.includes('لا توجد نتائج نهائية مكتملة ومؤهلة للعرض في لوحة الشرف') &&
      emptyMarkup.includes('أ. طارق عبد الله') &&
      emptyMarkup.includes('مدير المدرسة') &&
      emptyDoc.querySelectorAll('img').length === 0 &&
      emptyDoc.querySelectorAll('svg').length === 0,
    '7 و 9. حالة الفراغ النظيفة + غياب أي شعار افتراضي أو أيقونة بديلة عند عدم رفع شعار المدرسة'
  );

  // Render 1-page full Honor Roll (10 students)
  const onePageEntries = multiPageTieResult.entries.slice(0, 10);
  const onePageMarkup = renderToStaticMarkup(
    React.createElement(HonorRollPrintDocument, {
      schoolName: 'إعدادية النجاح للبنين',
      schoolLogo: SAMPLE_LOGO_DATA_URL,
      academicYearName: '2026-2027',
      className: 'الرابع العلمي',
      directorName: 'أ. محمود رشيد العلي',
      numeralStyle: 'western',
      topThree: onePageEntries.slice(0, 3),
      remaining: onePageEntries.slice(3),
    })
  );

  const FORBIDDEN_PHRASES = [
    'جمهورية العراق',
    'وزارة التربية',
    'المديرية العامة',
    'THE TOP ACHIEVERS',
    'جميع الشعب',
    'بقية المراكز',
    'مدير المدرسة والختم الرسمي',
  ];
  assert(
    FORBIDDEN_PHRASES.every((phrase) => !onePageMarkup.includes(phrase)),
    '9. خلو لوحة الشرف تماماً من العبارات المستبعدة (الوزارة، الجمهورية، THE TOP ACHIEVERS، جميع الشعب، بقية المراكز، الختم)'
  );
  assert(
    onePageMarkup.includes('لوحة الشرف') &&
      onePageMarkup.includes('نخبة التميّز العلمي') &&
      onePageMarkup.includes('تكريماً للجد والاجتهاد والتفوق.') &&
      onePageMarkup.includes('أ. محمود رشيد العلي') &&
      onePageMarkup.includes('العام الدراسي 2026-2027'),
    '8 و 9. وجود النصوص التكريمية المحددة واسم المدير الديناميكي والعام الدراسي'
  );

  // Render 2-page multi-page tie Honor Roll (28 students)
  const twoPageMarkup = renderToStaticMarkup(
    React.createElement(HonorRollPrintDocument, {
      schoolName: 'إعدادية النجاح للبنين',
      schoolLogo: SAMPLE_LOGO_DATA_URL,
      academicYearName: '2026-2027',
      className: 'الرابع العلمي',
      directorName: 'أ. محمود رشيد العلي',
      numeralStyle: 'western',
      topThree: multiPageTieResult.topThree,
      remaining: multiPageTieResult.remaining,
    })
  );
  const twoPageDoc = new JSDOM(twoPageMarkup).window.document;
  const twoPageArticles = Array.from(twoPageDoc.querySelectorAll('.honor-print-page')).filter(
    (el) => !el.closest('.no-print') && !el.hasAttribute('data-measure-page')
  );
  assert(
    twoPageArticles.length === 2 &&
      twoPageArticles[0].querySelectorAll('.honor-podium-first').length === 1 &&
      twoPageArticles[1].querySelectorAll('.honor-podium-first').length === 0 &&
      twoPageArticles[0].querySelectorAll('footer').length === 0 &&
      twoPageArticles[1].querySelectorAll('footer').length === 1 &&
      twoPageArticles[1].querySelectorAll('thead').length === 1,
    'تكرار رأس الجدول في الصفحة الثانية وعدم تكرار المنصة وظهور بلوك المدير في الصفحة الأخيرة فقط'
  );

  // ------------------------------------------------------------------
  // 10. PrintService + DOMPurify Sanitizer + Electron Main Integration
  // ------------------------------------------------------------------
  const builtCss = loadBuiltTailwindCss();
  const prevGlobalDoc = (global as any).document;
  const prevGlobalWin = (global as any).window;

  const prepareSanitizedHtml = (markup: string) => {
    const dom = new JSDOM(`<!DOCTYPE html><html dir="rtl"><body>${markup}</body></html>`);
    const rootEl = dom.window.document.querySelector('.honor-roll-print-root') as HTMLElement;
    (global as any).window = dom.window;
    (global as any).document = {
      querySelectorAll: (sel: string) => dom.window.document.querySelectorAll(sel),
      createElement: (tag: string) => dom.window.document.createElement(tag),
      styleSheets: [
        {
          ownerNode: { id: 'app-main-css' },
          cssRules: [{ cssText: builtCss }],
        },
      ],
    };
    const rawHtml = buildIsolatedReportHtml(rootEl, false, 'A4');
    return sanitizeAndWrapPrintHtml(rawHtml, { landscape: false });
  };

  try {
    const sanitizedOnePage = prepareSanitizedHtml(onePageMarkup);
    const sanitizedTwoPage = prepareSanitizedHtml(twoPageMarkup);
    const doc1 = new JSDOM(sanitizedOnePage).window.document;
    const doc2 = new JSDOM(sanitizedTwoPage).window.document;

    assert(
      sanitizedOnePage.includes('size: A4 portrait !important;') &&
        sanitizedOnePage.includes('margin: 0 !important;') &&
        !sanitizedOnePage.includes('margin: 8mm !important;'),
      '10أ. عزل لوحة الشرف بمقاس A4 عمودي وهوامش صفرية داخل printService بعد DOMPurify'
    );
    assert(
      doc1.querySelectorAll('.honor-print-page').length === 1 &&
        doc1.querySelectorAll('[data-measure-page]').length === 0 &&
        doc1.querySelectorAll('.honor-print-page img').length === 5 && // logo + watermark + crown + 2 medals
        doc2.querySelectorAll('.honor-print-page').length === 2 &&
        doc2.querySelectorAll('.honor-print-page tbody tr').length === 25,
      '10ب. بقاء جميع الصور والشعار والعلامة المائية والأوسمة والصفوف سليمة بعد DOMPurify واستبعاد صفحات القياس'
    );

    const electronMainSrc = fs.readFileSync(path.join(process.cwd(), 'electron/main.cjs'), 'utf8');
    const reportsViewSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/Reports/ReportsView.tsx'),
      'utf8'
    );
    assert(
      electronMainSrc.includes("html.includes('honor-print-page')") &&
        electronMainSrc.includes("hasHonorPages ? '.honor-print-page' : '.index-print-page'") &&
        reportsViewSrc.includes('<HonorRollPrintDocument') &&
        reportsViewSrc.includes('showOrientationSelector={activeReport !== \'honor_roll\'}'),
      '10ج. ربط مسار exportToImages في Electron main.cjs وقفل الاتجاه على A4 عمودي في ReportsView'
    );

    // ------------------------------------------------------------------
    // 11. Real Headless Chromium PDF & PNG Export + Bounding-Box Verification
    // ------------------------------------------------------------------
    const chromeExecutable = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
    if (fs.existsSync(chromeExecutable)) {
      const verifyDir = process.env.HONOR_VERIFY_DIR;
      const tmpDir = verifyDir
        ? fs.mkdirSync(verifyDir, { recursive: true }) || verifyDir
        : fs.mkdtempSync(path.join(os.tmpdir(), 'honor-roll-verify-'));
      const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'honor-chrome-profile-'));

      const chrome = spawn(
        chromeExecutable,
        [
          '--headless=new',
          '--no-sandbox',
          '--disable-gpu',
          '--remote-debugging-port=9245',
          `--user-data-dir=${profileDir}`,
          'about:blank',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );

      try {
        let cdpReady = false;
        for (let i = 0; i < 40; i++) {
          try {
            const r = await fetch('http://127.0.0.1:9245/json/version');
            if (r.ok) {
              cdpReady = true;
              break;
            }
          } catch {}
          await new Promise((r) => setTimeout(r, 100));
        }
        assert(cdpReady, '11أ. تشغيل Headless Chromium لفحص التصدير الفعلي لملف PDF وصور PNG');

        if (cdpReady) {
          const targets = (await (await fetch('http://127.0.0.1:9245/json/list')).json()) as Array<{
            webSocketDebuggerUrl: string;
          }>;
          const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
          await new Promise((res, rej) => {
            ws.onopen = res;
            ws.onerror = rej;
          });

          let idSeq = 1;
          const pending = new Map<number, { res: (v: any) => void; rej: (e: any) => void }>();
          ws.onmessage = (ev) => {
            const msg = JSON.parse(String(ev.data));
            if (msg.id && pending.has(msg.id)) {
              const entry = pending.get(msg.id)!;
              pending.delete(msg.id);
              if (msg.error) entry.rej(new Error(msg.error.message || 'CDP error'));
              else entry.res(msg.result);
            }
          };
          const sendCdp = (method: string, params: Record<string, any> = {}) =>
            new Promise<any>((res, rej) => {
              const id = idSeq++;
              pending.set(id, { res, rej });
              ws.send(JSON.stringify({ id, method, params }));
            });

          await sendCdp('Runtime.enable');
          await sendCdp('Page.enable');

          const cases = [
            { id: 'one_page', html: sanitizedOnePage, expectedPages: 1, label: 'لوحة الشرف - صفحة واحدة (10 طلبة)' },
            { id: 'two_page_tie', html: sanitizedTwoPage, expectedPages: 2, label: 'لوحة الشرف - صفحتان مع تعادل المركز العاشر (28 طالباً)' },
          ];

          for (const testCase of cases) {
            const htmlPath = path.join(tmpDir, `${testCase.id}.html`);
            fs.writeFileSync(htmlPath, testCase.html, 'utf8');

            await sendCdp('Emulation.setDeviceMetricsOverride', {
              width: 900,
              height: 1250,
              deviceScaleFactor: 1,
              mobile: false,
            });
            await sendCdp('Page.navigate', { url: `file://${htmlPath}` });
            await new Promise((r) => setTimeout(r, 350));

            const layoutEval = await sendCdp('Runtime.evaluate', {
              expression: `(async () => {
                if (document.fonts && document.fonts.ready) {
                  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1000))]);
                }
                const imgs = Array.from(document.images);
                const allImgsLoaded = imgs.every((img) => img.complete && img.naturalWidth > 0);
                const pages = Array.from(document.querySelectorAll('.honor-print-page')).filter(
                  (el) => !el.closest('.no-print') && !el.hasAttribute('data-measure-page')
                );
                const p1 = pages[0];
                const lastP = pages[pages.length - 1];
                const headerCols = p1 ? Array.from(p1.querySelectorAll('.honor-page-header > div')) : [];
                const headerRtlOrderOk =
                  headerCols.length === 3 &&
                  headerCols[0].getBoundingClientRect().left > headerCols[1].getBoundingClientRect().left &&
                  headerCols[1].getBoundingClientRect().left > headerCols[2].getBoundingClientRect().left;

                const firstCard = p1 ? p1.querySelector('.honor-podium-first') : null;
                const pairCards = p1 ? Array.from(p1.querySelectorAll('.honor-podium-pair > div')) : [];
                const podiumHierarchyOk =
                  Boolean(firstCard) &&
                  pairCards.length === 2 &&
                  firstCard.getBoundingClientRect().bottom <= pairCards[0].getBoundingClientRect().top + 1 &&
                  Math.abs(pairCards[0].getBoundingClientRect().top - pairCards[1].getBoundingClientRect().top) < 2 &&
                  pairCards[0].getBoundingClientRect().left !== pairCards[1].getBoundingClientRect().left;

                const lastFooter = lastP ? lastP.querySelector('footer > div') : null;
                const pageRect = lastP ? lastP.getBoundingClientRect() : null;
                const footerLeftAlignedOk =
                  Boolean(lastFooter && pageRect) &&
                  lastFooter.getBoundingClientRect().left < pageRect.left + pageRect.width * 0.45 &&
                  lastFooter.getBoundingClientRect().right <= pageRect.left + pageRect.width * 0.55;

                const allPagesExactA4 = pages.every((p) => {
                  const r = p.getBoundingClientRect();
                  return Math.abs(r.width - 794) <= 2 && Math.abs(r.height - 1123) <= 2 && p.scrollHeight <= r.height + 2;
                });

                return JSON.stringify({
                  allImgsLoaded,
                  domPages: pages.length,
                  headerRtlOrderOk,
                  podiumHierarchyOk,
                  footerLeftAlignedOk,
                  allPagesExactA4,
                });
              })()`,
              awaitPromise: true,
              returnByValue: true,
            });
            const layout = JSON.parse(layoutEval.result.value);
            assert(
              layout.allImgsLoaded &&
                layout.domPages === testCase.expectedPages &&
                layout.headerRtlOrderOk &&
                layout.podiumHierarchyOk &&
                layout.footerLeftAlignedOk &&
                layout.allPagesExactA4,
              `11ب. مطابقة التموضع الفعلي في Chromium (الترويسة يمين/وسط/يسار، منصة التتويج، توقيع المدير يسار، أبعاد A4 دون قص) (${testCase.label})`
            );

            // Real PDF export check
            const pdfResult = await sendCdp('Page.printToPDF', {
              landscape: false,
              printBackground: true,
              preferCSSPageSize: true,
              paperWidth: 8.27,
              paperHeight: 11.69,
              marginTop: 0,
              marginBottom: 0,
              marginLeft: 0,
              marginRight: 0,
            });
            const pdfBuf = Buffer.from(pdfResult.data, 'base64');
            if (verifyDir) {
              fs.writeFileSync(path.join(tmpDir, `${testCase.id}.pdf`), pdfBuf);
            }
            const pdfLatin1 = pdfBuf.toString('latin1');
            const pdfPages = pdfLatin1.match(/\/Type\s*\/Page\b/g) || [];
            const mediaBoxes = [...pdfLatin1.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)];
            const allA4Portrait =
              mediaBoxes.length > 0 &&
              mediaBoxes.every((m) => {
                const w = parseFloat(m[1]);
                const h = parseFloat(m[2]);
                return Math.abs(w - 595.28) < 2 && Math.abs(h - 841.89) < 2 && h > w;
              });
            assert(
              pdfPages.length === testCase.expectedPages && allA4Portrait,
              `11ج. تصدير ملف PDF فعلي مطابق للمعاينة (${testCase.expectedPages} صفحة A4 عمودي) (${testCase.label})`
            );

            // Real per-page PNG export check
            await sendCdp('Runtime.evaluate', {
              expression: `(() => {
                const styleEl = document.createElement('style');
                styleEl.textContent = 'html, body { scrollbar-width: none !important; } html::-webkit-scrollbar, body::-webkit-scrollbar { display: none !important; }';
                document.head.appendChild(styleEl);
                document.body.style.paddingBottom = '1300px';
              })()`,
              returnByValue: true,
            });

            const pngBuffers: Buffer[] = [];
            let pngDimsValid = true;
            for (let idx = 0; idx < testCase.expectedPages; idx++) {
              const rectEval = await sendCdp('Runtime.evaluate', {
                expression: `(async () => {
                  const pages = Array.from(document.querySelectorAll('.honor-print-page')).filter(
                    (el) => !el.closest('.no-print') && !el.hasAttribute('data-measure-page')
                  );
                  const target = pages[${idx}];
                  if (!target) return null;
                  const before = target.getBoundingClientRect();
                  window.scrollTo({ left: 0, top: Math.max(0, Math.floor(before.top + window.scrollY)), behavior: 'instant' });
                  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
                  const after = target.getBoundingClientRect();
                  return JSON.stringify({
                    x: Math.max(0, Math.round(after.left)),
                    y: Math.max(0, Math.round(after.top + window.scrollY)),
                    width: Math.round(after.width),
                    height: Math.round(after.height),
                  });
                })()`,
                awaitPromise: true,
                returnByValue: true,
              });
              const rect = JSON.parse(rectEval.result.value);
              if (!rect || Math.abs(rect.width - 794) > 2 || Math.abs(rect.height - 1123) > 2) {
                pngDimsValid = false;
              }
              const shot = await sendCdp('Page.captureScreenshot', {
                format: 'png',
                clip: {
                  x: rect.x,
                  y: rect.y,
                  width: rect.width,
                  height: rect.height,
                  scale: 1,
                },
              });
              const pngBuf = Buffer.from(shot.data, 'base64');
              pngBuffers.push(pngBuf);
              if (verifyDir) {
                fs.writeFileSync(path.join(tmpDir, `${testCase.id}_page_${idx + 1}.png`), pngBuf);
              }
            }

            assert(
              pngDimsValid &&
                pngBuffers.length === testCase.expectedPages &&
                pngBuffers.every((b) => b.length > 10000),
              `11د. تصدير ${testCase.expectedPages} صور PNG مستقلة بأبعاد A4 كاملة (794×1123px) (${testCase.label})`
            );
          }

          await sendCdp('Browser.close').catch(() => {});
          ws.close();
        }
      } finally {
        if (chrome.exitCode === null && chrome.signalCode === null) {
          chrome.kill('SIGTERM');
          await Promise.race([
            new Promise<void>((resolve) => chrome.once('close', () => resolve())),
            new Promise<void>((resolve) => setTimeout(resolve, 1500)),
          ]);
          if (chrome.exitCode === null && chrome.signalCode === null) {
            chrome.kill('SIGKILL');
          }
        }
        await new Promise((r) => setTimeout(r, 150));
        await fs.promises.rm(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }).catch(() => {});
        if (!verifyDir) {
          await fs.promises.rm(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }).catch(() => {});
        }
      }
    }
  } finally {
    (global as any).document = prevGlobalDoc;
    (global as any).window = prevGlobalWin;
  }

  console.log('--------------------------------------------------');
  console.log(`🏆 Honor Roll Test Results: ${passed} Passed, ${failed} Failed`);
  console.log('--------------------------------------------------');
  if (failed > 0) process.exit(1);
}

runHonorRollTests().catch((err) => {
  console.error('Fatal Honor Roll test error:', err);
  process.exit(1);
});
