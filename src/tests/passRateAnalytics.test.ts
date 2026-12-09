import assert from 'assert';
import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';

// Polyfill browser globals for Node.js test execution
const localStore = new Map<string, string>();
const sessionStore = new Map<string, string>();

if (typeof globalThis.localStorage === 'undefined') {
  (globalThis as any).localStorage = {
    getItem: (key: string) => localStore.get(key) || null,
    setItem: (key: string, val: string) => {
      localStore.set(key, String(val));
    },
    removeItem: (key: string) => {
      localStore.delete(key);
    },
    clear: () => {
      localStore.clear();
    },
  };
}

if (typeof globalThis.sessionStorage === 'undefined') {
  (globalThis as any).sessionStorage = {
    getItem: (key: string) => sessionStore.get(key) || null,
    setItem: (key: string, val: string) => {
      sessionStore.set(key, String(val));
    },
    removeItem: (key: string) => {
      sessionStore.delete(key);
    },
    clear: () => {
      sessionStore.clear();
    },
  };
}

if (typeof globalThis.requestAnimationFrame === 'undefined') {
  (globalThis as any).requestAnimationFrame = (cb: () => void) => {
    cb();
    return 1;
  };
}

const { LocalStorageEngine } = await import('../services/storage.js');
const {
  buildAnalyticsGradeKey,
  buildPassRatesWorkbook,
  buildTermComparisonWorkbook,
  computeSubjectPassRates,
  computeTermComparison,
  formatPassRatePercent,
  sortSubjectPassRates,
} = await import('../services/passRateAnalytics.js');

async function runPassRateAnalyticsTests() {
  console.log('--------------------------------------------------');
  console.log('📊 Running Pass Rates & Term Comparison Tests...');
  console.log('--------------------------------------------------\n');

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      console.log(`  ✅ PASSED: ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  ❌ FAILED: ${name}`);
      console.error(`     Error: ${err?.message || err}`);
      failed++;
    }
  }

  function createContextFixture(classType: 'non_final' | 'final' = 'non_final') {
    localStore.clear();
    sessionStorage.clear();
    sessionStorage.setItem(
      'school_app_auth_session',
      JSON.stringify({
        user: { id: 'usr-1', username: 'أحمد_المدير', role: 'admin' },
        token: 'test-token',
        loginTime: new Date().toISOString(),
      })
    );

    const engine = new LocalStorageEngine();
    const state = (engine as any).state;
    state.academicYears = [{ id: 'ay-1', name: '2026–2027', isCurrent: true }];
    state.classes = [
      {
        id: 'cls-1',
        name: classType === 'final' ? 'السادس العلمي' : 'الرابع العلمي',
        stage: 'إعدادي',
        classType,
        order: 1,
        academicYearId: 'ay-1',
        isArchived: false,
      },
    ];
    state.sections = [{ id: 'sec-a', classId: 'cls-1', name: 'أ' }];
    state.subjects = [
      { id: 'sub-math', classId: 'cls-1', name: 'الرياضيات', maxScore: 100, passScore: 50, order: 1 },
      { id: 'sub-phys', classId: 'cls-1', name: 'الفيزياء', maxScore: 100, passScore: 50, order: 2 },
      { id: 'sub-chem', classId: 'cls-1', name: 'الكيمياء', maxScore: 100, passScore: 50, order: 3 },
    ];
    state.students = [];
    state.grades = {};
    state.decisionGrants = {};
    state.ministerialAssistanceGrants = {};
    state.settings.schoolName = 'إعدادية داقوق للبنين';

    return { engine, state };
  }

  function makeStudents(count: number, classId = 'cls-1', sectionId = 'sec-a') {
    return Array.from({ length: count }, (_, idx) => ({
      id: `stu-${idx + 1}`,
      name: `طالب رقم ${idx + 1}`,
      seatNumber: idx + 1,
      academicYearId: 'ay-1',
      classId,
      sectionId,
      gender: 'male' as const,
      status: 'regular' as const,
    }));
  }

  // Test 1: Boundary 50, >50, <50, and incomplete/null exclusion
  await test('1. قاعدة النجاح الموحدة (50 فأكثر ناجح، أقل من 50 راسب، الفارغة غير مكتملة ولا تُعد صفراً)', () => {
    const { state } = createContextFixture();
    const students = makeStudents(5);
    state.students = students;

    // Math: stu-1=50 (pass), stu-2=75 (pass), stu-3=49 (fail), stu-4=0 (fail), stu-5=null (incomplete!)
    const scores = [50, 75, 49, 0, null];
    scores.forEach((sc, i) => {
      const key = buildAnalyticsGradeKey('ay-1', 'cls-1', 'sec-a', 'sub-math', students[i].id);
      state.grades[key] = {
        id: key,
        academicYearId: 'ay-1',
        classId: 'cls-1',
        sectionId: 'sec-a',
        subjectId: 'sub-math',
        studentId: students[i].id,
        term1Score: sc,
        midtermScore: null,
        term2Score: null,
        termYearlyScore: null,
        finalExamScore: null,
        finalScore: null,
        secondRoundScore: null,
        secondRoundFinalScore: null,
        lastUpdated: new Date().toISOString(),
      };
    });

    const report = computeSubjectPassRates(
      {
        academicYearId: 'ay-1',
        schoolClass: state.classes[0],
        students,
        subjects: [state.subjects[0]],
        grades: state.grades,
        roundingRule: 'standard',
        decisionSettings: {
          academicYearId: 'ay-1',
          maxFailedSubjectsAllowed: 4,
          primaryAssistanceMarks: 10,
          secondRoundAdditionalAssistanceMarks: 0,
        },
      },
      'term1Score'
    );

    const mathRow = report.rows[0];
    assert.strictEqual(mathRow.totalStudents, 5);
    assert.strictEqual(mathRow.completedCount, 4, 'Only 4 students have completed term1 scores');
    assert.strictEqual(mathRow.passedCount, 2, 'Students with 50 and 75 passed');
    assert.strictEqual(mathRow.failedCount, 2, 'Students with 49 and 0 failed');
    assert.strictEqual(mathRow.incompleteCount, 1, 'Student with null score is incomplete');
    assert.strictEqual(mathRow.passRate, 50, '2 / 4 * 100 = 50%');
    assert.strictEqual(mathRow.failRate, 50, '2 / 4 * 100 = 50%');
    assert.strictEqual(mathRow.passRate! + mathRow.failRate!, 100, 'Pass + Fail = 100%');
  });

  // Test 2: Weighted aggregate overall pass rate vs arithmetic mean + fractional 100% sum + missing period data
  await test('2. احتساب نسبة النجاح العامة المرجحة من الدرجات المكتملة وتكامل المجموع 100% وحالة نقص البيانات', () => {
    const { state } = createContextFixture();
    const students = makeStudents(10);
    state.students = students;

    // Math: 9 completed -> 9 passed (100%), 1 incomplete
    for (let i = 0; i < 9; i++) {
      const k = buildAnalyticsGradeKey('ay-1', 'cls-1', 'sec-a', 'sub-math', students[i].id);
      state.grades[k] = {
        id: k, academicYearId: 'ay-1', classId: 'cls-1', sectionId: 'sec-a', subjectId: 'sub-math', studentId: students[i].id,
        term1Score: 80, midtermScore: null, term2Score: null, termYearlyScore: null, finalExamScore: null, finalScore: null,
        secondRoundScore: null, secondRoundFinalScore: null, lastUpdated: '',
      };
    }

    // Physics: 3 completed -> 1 passed (33.3%), 2 failed (66.7%), 7 incomplete
    [60, 40, 35].forEach((sc, i) => {
      const k = buildAnalyticsGradeKey('ay-1', 'cls-1', 'sec-a', 'sub-phys', students[i].id);
      state.grades[k] = {
        id: k, academicYearId: 'ay-1', classId: 'cls-1', sectionId: 'sec-a', subjectId: 'sub-phys', studentId: students[i].id,
        term1Score: sc, midtermScore: null, term2Score: null, termYearlyScore: null, finalExamScore: null, finalScore: null,
        secondRoundScore: null, secondRoundFinalScore: null, lastUpdated: '',
      };
    });

    // Chemistry: 0 completed (all 10 incomplete) -> must return null ('لا توجد بيانات مكتملة'), NEVER 0%
    const report = computeSubjectPassRates(
      {
        academicYearId: 'ay-1',
        schoolClass: state.classes[0],
        students,
        subjects: state.subjects,
        grades: state.grades,
        roundingRule: 'standard',
        decisionSettings: {
          academicYearId: 'ay-1',
          maxFailedSubjectsAllowed: 4,
          primaryAssistanceMarks: 10,
          secondRoundAdditionalAssistanceMarks: 0,
        },
      },
      'term1Score'
    );

    const physRow = report.rows.find((r) => r.subject.id === 'sub-phys')!;
    assert.strictEqual(physRow.passRate, 33.3);
    assert.strictEqual(physRow.failRate, 66.7);
    assert.strictEqual(Number((physRow.passRate! + physRow.failRate!).toFixed(1)), 100);
    assert.strictEqual(physRow.tier, 'low');

    const chemRow = report.rows.find((r) => r.subject.id === 'sub-chem')!;
    assert.strictEqual(chemRow.completedCount, 0);
    assert.strictEqual(chemRow.passRate, null);
    assert.strictEqual(formatPassRatePercent(chemRow.passRate), 'لا توجد بيانات مكتملة');
    assert.strictEqual(chemRow.tier, 'no_data');

    // Overall weighted rate = (9 + 1) / (9 + 3) = 10 / 12 = 83.3% (NOT arithmetic mean (100 + 33.3)/2 = 66.7%)
    assert.strictEqual(report.summary.totalPassedGrades, 10);
    assert.strictEqual(report.summary.totalFailedGrades, 2);
    assert.strictEqual(report.summary.totalCompletedGrades, 12);
    assert.strictEqual(report.summary.totalIncompleteGrades, 1 + 7 + 10);
    assert.strictEqual(report.summary.overallPassRate, 83.3);

    // Verify sorting: highest / lowest places no_data last
    const lowFirst = sortSubjectPassRates(report.rows, 'lowest_pass');
    assert.strictEqual(lowFirst[0].subject.id, 'sub-phys');
    assert.strictEqual(lowFirst[2].subject.id, 'sub-chem');
  });

  // Test 3: Live recalculation after editing a student's grade via LocalStorageEngine
  await test('3. إعادة احتساب نسبة النجاح تلقائياً بعد تعديل درجة طالب', async () => {
    const { engine, state } = createContextFixture();
    const stu1 = engine.addStudent({
      name: 'علي محمد',
      academicYearId: 'ay-1',
      classId: 'cls-1',
      sectionId: 'sec-a',
      gender: 'male',
    }) as any;
    const stu2 = engine.addStudent({
      name: 'حسن كريم',
      academicYearId: 'ay-1',
      classId: 'cls-1',
      sectionId: 'sec-a',
      gender: 'male',
    }) as any;

    await engine.saveGradeField('ay-1', 'cls-1', 'sec-a', 'sub-math', stu1.id, 'term1Score', 'الفصل الأول', 70);
    await engine.saveGradeField('ay-1', 'cls-1', 'sec-a', 'sub-math', stu2.id, 'term1Score', 'الفصل الأول', 42);

    const before = computeSubjectPassRates(
      {
        academicYearId: 'ay-1',
        schoolClass: state.classes[0],
        students: state.students,
        subjects: [state.subjects[0]],
        grades: state.grades,
        roundingRule: 'standard',
        decisionSettings: engine.getDecisionSettings('ay-1'),
      },
      'term1Score'
    );
    assert.strictEqual(before.rows[0].passRate, 50);

    // Update stu2 from 42 to 55
    await engine.saveGradeField('ay-1', 'cls-1', 'sec-a', 'sub-math', stu2.id, 'term1Score', 'الفصل الأول', 55);

    const after = computeSubjectPassRates(
      {
        academicYearId: 'ay-1',
        schoolClass: state.classes[0],
        students: state.students,
        subjects: [state.subjects[0]],
        grades: state.grades,
        roundingRule: 'standard',
        decisionSettings: engine.getDecisionSettings('ay-1'),
      },
      'term1Score'
    );
    assert.strictEqual(after.rows[0].passRate, 100);
    assert.strictEqual(after.rows[0].passedCount, 2);
    assert.strictEqual(after.rows[0].failedCount, 0);
  });

  // Test 4: Official Decision Grants & Final Class Assistance without double counting or period mix-up
  await test('4. مراعاة درجات المساعدة المعتمدة وعدم الخلط بين السعي والنهائي والصف المنتهي', () => {
    const { state } = createContextFixture('non_final');
    const students = makeStudents(2);
    state.students = students;

    // Student 1: yearly=46, finalExam=46 -> raw finalScore = 46 (fail), BUT has approved round1 Decision Grant (+4 -> 50)
    // Student 2: yearly=80, finalExam=null -> finalScore is INCOMPLETE (must NOT mix yearly=80 into finalScore!)
    const k1 = buildAnalyticsGradeKey('ay-1', 'cls-1', 'sec-a', 'sub-math', students[0].id);
    const k2 = buildAnalyticsGradeKey('ay-1', 'cls-1', 'sec-a', 'sub-math', students[1].id);
    state.grades[k1] = {
      id: k1, academicYearId: 'ay-1', classId: 'cls-1', sectionId: 'sec-a', subjectId: 'sub-math', studentId: students[0].id,
      term1Score: 46, midtermScore: 46, term2Score: 46, termYearlyScore: 46, finalExamScore: 46, finalScore: 46,
      secondRoundScore: null, secondRoundFinalScore: null, lastUpdated: '',
    };
    state.grades[k2] = {
      id: k2, academicYearId: 'ay-1', classId: 'cls-1', sectionId: 'sec-a', subjectId: 'sub-math', studentId: students[1].id,
      term1Score: 80, midtermScore: 80, term2Score: 80, termYearlyScore: 80, finalExamScore: null, finalScore: null,
      secondRoundScore: null, secondRoundFinalScore: null, lastUpdated: '',
    };

    const grantKey = 'ay-1_cls-1_sec-a_stu-1_sub-math_round1';
    state.decisionGrants[grantKey] = {
      id: grantKey,
      academicYearId: 'ay-1',
      classId: 'cls-1',
      sectionId: 'sec-a',
      studentId: students[0].id,
      subjectId: 'sub-math',
      round: 'round1',
      originalScore: 46,
      appliedMarks: 4,
      finalScoreAfterDecision: 50,
      requiredPassScore: 50,
      grantedAt: new Date().toISOString(),
    };

    const ctx = {
      academicYearId: 'ay-1',
      schoolClass: state.classes[0],
      students,
      subjects: [state.subjects[0]],
      grades: state.grades,
      roundingRule: 'standard' as const,
      decisionSettings: {
        academicYearId: 'ay-1',
        maxFailedSubjectsAllowed: 4,
        primaryAssistanceMarks: 10,
        secondRoundAdditionalAssistanceMarks: 0,
      },
      decisionGrants: state.decisionGrants,
    };

    // Yearly score: stu-1=46 (fail), stu-2=80 (pass) -> 50%
    const yearlyRep = computeSubjectPassRates(ctx, 'termYearlyScore');
    assert.strictEqual(yearlyRep.rows[0].completedCount, 2);
    assert.strictEqual(yearlyRep.rows[0].passRate, 50);

    // Final exam score (raw exam paper): stu-1=46 (fail), stu-2=null (incomplete) -> 0% on 1 completed
    const examRep = computeSubjectPassRates(ctx, 'finalExamScore');
    assert.strictEqual(examRep.rows[0].completedCount, 1);
    assert.strictEqual(examRep.rows[0].passRate, 0);

    // Final score (official round 1 with Decision Grant): stu-1=50 (pass via grant), stu-2=incomplete -> 100% on 1 completed
    const finalRep = computeSubjectPassRates(ctx, 'finalScore');
    assert.strictEqual(finalRep.rows[0].completedCount, 1);
    assert.strictEqual(finalRep.rows[0].passedCount, 1);
    assert.strictEqual(finalRep.rows[0].passRate, 100);
  });

  // Test 5: Term-to-Term comparison across 3 terms (improved, declined, stable) & missing term data
  await test('5. مقارنة مادة بين ثلاثة فصول بالنقاط المئوية وحالة نقص البيانات في أحد الفصول', () => {
    const { state } = createContextFixture();
    const students = makeStudents(20);
    state.students = students;

    // Math: term1 = 14/20 (70%), midterm = 15/20 (75%), term2 = 17/20 (85%) -> +15 points (تحسن)
    // Physics: term1 = 16/20 (80%), midterm = 14/20 (70%), term2 = 13/20 (65%) -> -15 points (تراجع)
    // Chemistry: term1 = 16/20 (80%), midterm = no data (null), term2 = 16/20 (80%) -> 0 points (استقرار) & midterm displays 'لا توجد بيانات مكتملة'
    const seedTerm = (subId: string, passCounts: { t1: number | null; mid: number | null; t2: number | null }) => {
      students.forEach((stu, idx) => {
        const k = buildAnalyticsGradeKey('ay-1', 'cls-1', 'sec-a', subId, stu.id);
        state.grades[k] = {
          id: k,
          academicYearId: 'ay-1',
          classId: 'cls-1',
          sectionId: 'sec-a',
          subjectId: subId,
          studentId: stu.id,
          term1Score: passCounts.t1 === null ? null : idx < passCounts.t1 ? 75 : 35,
          midtermScore: passCounts.mid === null ? null : idx < passCounts.mid ? 75 : 35,
          term2Score: passCounts.t2 === null ? null : idx < passCounts.t2 ? 75 : 35,
          termYearlyScore: null,
          finalExamScore: null,
          finalScore: null,
          secondRoundScore: null,
          secondRoundFinalScore: null,
          lastUpdated: '',
        };
      });
    };

    seedTerm('sub-math', { t1: 14, mid: 15, t2: 17 });
    seedTerm('sub-phys', { t1: 16, mid: 14, t2: 13 });
    seedTerm('sub-chem', { t1: 16, mid: null, t2: 16 });

    const comparison = computeTermComparison(
      {
        academicYearId: 'ay-1',
        schoolClass: state.classes[0],
        students,
        subjects: state.subjects,
        grades: state.grades,
        roundingRule: 'standard',
        decisionSettings: {
          academicYearId: 'ay-1',
          maxFailedSubjectsAllowed: 4,
          primaryAssistanceMarks: 10,
          secondRoundAdditionalAssistanceMarks: 0,
        },
      },
      ['term1Score', 'midtermScore', 'term2Score']
    );

    const math = comparison.rows.find((r) => r.subject.id === 'sub-math')!;
    assert.strictEqual(math.cells.term1Score.passRate, 70);
    assert.strictEqual(math.cells.midtermScore.passRate, 75);
    assert.strictEqual(math.cells.term2Score.passRate, 85);
    assert.strictEqual(math.changePoints, 15);
    assert.strictEqual(math.trendStatus, 'improved');
    assert.ok(math.trendDescription.includes('تحسن بمقدار 15 نقطة مئوية'));

    const phys = comparison.rows.find((r) => r.subject.id === 'sub-phys')!;
    assert.strictEqual(phys.cells.term1Score.passRate, 80);
    assert.strictEqual(phys.cells.term2Score.passRate, 65);
    assert.strictEqual(phys.changePoints, -15);
    assert.strictEqual(phys.trendStatus, 'declined');
    assert.ok(phys.trendDescription.includes('تراجع بمقدار 15 نقطة مئوية'));

    const chem = comparison.rows.find((r) => r.subject.id === 'sub-chem')!;
    assert.strictEqual(chem.cells.term1Score.passRate, 80);
    assert.strictEqual(chem.cells.midtermScore.passRate, null, 'Missing midterm data must stay null, not 0%');
    assert.strictEqual(chem.cells.term2Score.passRate, 80);
    assert.strictEqual(chem.changePoints, 0);
    assert.strictEqual(chem.trendStatus, 'stable');

    assert.strictEqual(comparison.summary.improvedCount, 1);
    assert.strictEqual(comparison.summary.declinedCount, 1);
    assert.strictEqual(comparison.summary.stableCount, 1);
  });

  // Test 6: Excel Export Workbooks & A4 Print Components Contracts
  await test('6. التحقق من صحة تقارير التصدير إلى Excel وتقارير الطباعة A4', () => {
    const { state } = createContextFixture();
    const students = makeStudents(4);
    state.students = students;
    [55, 65, 40, 80].forEach((sc, i) => {
      const k = buildAnalyticsGradeKey('ay-1', 'cls-1', 'sec-a', 'sub-math', students[i].id);
      state.grades[k] = {
        id: k, academicYearId: 'ay-1', classId: 'cls-1', sectionId: 'sec-a', subjectId: 'sub-math', studentId: students[i].id,
        term1Score: sc, midtermScore: Math.min(100, sc + 10), term2Score: sc,
        termYearlyScore: null, finalExamScore: null, finalScore: null, secondRoundScore: null, secondRoundFinalScore: null, lastUpdated: '',
      };
    });

    const ctx = {
      academicYearId: 'ay-1',
      schoolClass: state.classes[0],
      students,
      subjects: [state.subjects[0]],
      grades: state.grades,
      roundingRule: 'standard' as const,
      decisionSettings: {
        academicYearId: 'ay-1',
        maxFailedSubjectsAllowed: 4,
        primaryAssistanceMarks: 10,
        secondRoundAdditionalAssistanceMarks: 0,
      },
    };

    const meta = {
      schoolName: 'إعدادية داقوق للبنين',
      academicYearName: '2026–2027',
      className: 'الرابع العلمي',
      sectionName: 'أ',
      periodLabel: 'الفصل الأول',
      reportDate: '2026-12-01',
    };

    const passReport = computeSubjectPassRates(ctx, 'term1Score');
    const wb1 = buildPassRatesWorkbook(passReport, meta);
    const sheet1Rows = XLSX.utils.sheet_to_json<any[]>(wb1.Sheets['نسب النجاح'], { header: 1 });
    const serialized1 = JSON.stringify(sheet1Rows);
    assert.ok(serialized1.includes('إعدادية داقوق للبنين'));
    assert.ok(serialized1.includes('2026–2027'));
    assert.ok(serialized1.includes('75%'));

    const compReport = computeTermComparison(ctx, ['term1Score', 'midtermScore', 'term2Score']);
    const wb2 = buildTermComparisonWorkbook(compReport, meta);
    const sheet2Rows = XLSX.utils.sheet_to_json<any[]>(wb2.Sheets['مقارنة الفصول'], { header: 1 });
    const serialized2 = JSON.stringify(sheet2Rows);
    assert.ok(serialized2.includes('تقرير مقارنة نسب النجاح بين الفصول الدراسية'));
    assert.ok(serialized2.includes('الرياضيات'));

    // Verify PrintPreviewModal A4 integration in both views
    const view1Src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/Analytics/SubjectPassRatesView.tsx'),
      'utf8'
    );
    const view2Src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/Analytics/TermComparisonView.tsx'),
      'utf8'
    );
    assert.ok(view1Src.includes('defaultPageSize="A4"') && view1Src.includes('<SubjectPassRatesChart') && view1Src.includes('forPrint'));
    assert.ok(view2Src.includes('defaultPageSize="A4"') && view2Src.includes('forPrint'));
  });

  console.log('\n--------------------------------------------------');
  console.log(`📊 Pass Rate Analytics Tests: ${passed} Passed, ${failed} Failed`);
  console.log('--------------------------------------------------');

  if (failed > 0) {
    process.exit(1);
  }
}

runPassRateAnalyticsTests().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
