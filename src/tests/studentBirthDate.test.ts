import assert from 'assert';
import { calculateAge, isValidBirthDate } from '../utils/dateUtils.js';
import { Student } from '../types/index.js';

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

const { LocalStorageEngine } = await import('../services/storage.js');

async function runTests() {
  console.log('--------------------------------------------------');
  console.log('🚀 Running Student Birth Date & Age Test Suite...');
  console.log('--------------------------------------------------\n');

  let passedCount = 0;
  let failedCount = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      console.log(`  ✅ PASSED: ${name}`);
      passedCount++;
    } catch (err: any) {
      console.error(`  ❌ FAILED: ${name}`);
      console.error(err);
      failedCount++;
    }
  }

  function createTestFixture() {
    const engine = new LocalStorageEngine();
    const state = (engine as any).state;
    state.academicYears = [{ id: 'ay-2026', name: '2025–2026', isCurrent: true }];
    state.classes = [{ id: 'c-1', name: 'الأول المتوسط', stage: 'متوسط', order: 1, academicYearId: 'ay-2026' }];
    state.sections = [{ id: 'sec-a', classId: 'c-1', name: 'أ' }];
    state.students = [];
    return { engine, state };
  }

  await test('Validates birth dates correctly', () => {
    assert.strictEqual(isValidBirthDate('2010-05-12'), true);
    assert.strictEqual(isValidBirthDate('1995-12-01'), true);
    assert.strictEqual(isValidBirthDate(''), true);
    assert.strictEqual(isValidBirthDate(null), true);
    assert.strictEqual(isValidBirthDate('invalid-date'), false);
    assert.strictEqual(isValidBirthDate('2050-01-01'), false);
  });

  await test('Calculates age accurately in years and months', () => {
    const now = new Date(2026, 5, 15); // June 15, 2026
    const age = calculateAge('2010-05-12', now);
    assert.notStrictEqual(age, null);
    if (age) {
      assert.strictEqual(age.years, 16);
      assert.strictEqual(age.months, 1);
      assert.ok(age.text.includes('سنة'));
    }
  });

  await test('Persists birthDate in LocalStorageEngine and updates correctly', () => {
    const { engine, state } = createTestFixture();
    const student = engine.addStudent({
      name: 'محمد أحمد علي',
      birthDate: '2012-04-10',
      academicYearId: 'ay-2026',
      classId: 'c-1',
      sectionId: 'sec-a',
      seatNumber: 1,
    }) as Student;

    assert.strictEqual(student.birthDate, '2012-04-10');

    const fetched = state.students.find((s: Student) => s.id === student.id);
    assert.strictEqual(fetched?.birthDate, '2012-04-10');

    engine.updateStudent({
      ...student,
      birthDate: '2012-04-15',
    });

    const updated = state.students.find((s: Student) => s.id === student.id);
    assert.strictEqual(updated?.birthDate, '2012-04-15');
  });

  console.log('\n--------------------------------------------------');
  console.log(`📊 Test Results: Passed: ${passedCount}, Failed: ${failedCount}`);
  console.log('--------------------------------------------------');

  if (failedCount > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test suite failed to run:', err);
  process.exit(1);
});
