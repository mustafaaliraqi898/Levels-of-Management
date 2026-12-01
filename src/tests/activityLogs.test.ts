import assert from 'assert';
import fs from 'fs';
import path from 'path';

// Polyfill browser globals for Node.js environment before importing storage module
const localStore = new Map<string, string>();
const sessionStore = new Map<string, string>();

if (typeof globalThis.localStorage === 'undefined') {
  (globalThis as any).localStorage = {
    getItem: (key: string) => localStore.get(key) || null,
    setItem: (key: string, val: string) => {
      if ((globalThis as any).__mockStorageFail) {
        throw new Error('Simulated storage write failure');
      }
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

async function runActivityLogTests() {
  console.log('--------------------------------------------------');
  console.log('📜 Running System Activity Logs Comprehensive Tests...');
  console.log('--------------------------------------------------\n');

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      (globalThis as any).__mockStorageFail = false;
      await fn();
      console.log(`  ✅ PASSED: ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  ❌ FAILED: ${name}`);
      console.error(`     Error: ${err.message || err}`);
      failed++;
    }
  }

  function setSession(user: { id: string; username: string; role: 'admin' | 'user' }) {
    sessionStorage.setItem(
      'school_app_auth_session',
      JSON.stringify({
        user,
        token: 'test-token',
        loginTime: new Date().toISOString(),
      })
    );
  }

  function createEngineFixture() {
    localStore.clear();
    sessionStorage.clear();
    setSession({ id: 'usr-admin-1', username: 'أحمد_المدير', role: 'admin' });

    const engine = new LocalStorageEngine();
    const state = (engine as any).state;
    state.academicYears = [{ id: 'ay-1', name: '2026–2027', isCurrent: true }];
    state.classes = [
      {
        id: 'cls-1',
        name: 'السادس العلمي',
        stage: 'إعدادي',
        classType: 'final',
        order: 1,
        academicYearId: 'ay-1',
        isArchived: false,
      },
    ];
    state.sections = [
      { id: 'sec-a', classId: 'cls-1', name: 'أ' },
      { id: 'sec-b', classId: 'cls-1', name: 'ب' },
    ];
    state.subjects = [
      { id: 'sub-math', classId: 'cls-1', name: 'الرياضيات', maxScore: 100, passScore: 50, order: 1 },
      { id: 'sub-phys', classId: 'cls-1', name: 'الفيزياء', maxScore: 100, passScore: 50, order: 2 },
    ];
    state.students = [];
    state.grades = {};
    state.activityLogs = [];
    state.users = [
      {
        id: 'usr-admin-1',
        username: 'أحمد_المدير',
        role: 'admin',
        email: 'admin@school.test',
        isActive: true,
        mustChangePassword: false,
        createdAt: new Date().toISOString(),
      },
    ];
    return { engine, state };
  }

  // 1. Student create, update, skip no-op, delete & retention
  await test('1. تسجيل إضافة وتعديل وحذف الطالب مع بقاء السجل بعد الحذف', async () => {
    const { engine } = createEngineFixture();

    const added = engine.addStudent({
      name: 'زينب علي كريم',
      academicYearId: 'ay-1',
      classId: 'cls-1',
      sectionId: 'sec-a',
      gender: 'female',
      status: 'regular',
    }) as any;
    assert.ok(added && added.id, 'Student added successfully');

    let logs = engine.getActivityLogs();
    assert.strictEqual(logs.length, 1);
    assert.strictEqual(logs[0].actionType, 'create');
    assert.strictEqual(logs[0].sectionKey, 'students');
    assert.strictEqual(logs[0].actorUsername, 'أحمد_المدير');
    assert.strictEqual(logs[0].entityName, 'زينب علي كريم');
    assert.ok(logs[0].id && logs[0].timestamp, 'Log has unique id and timestamp');

    // No-op update must NOT create a log
    engine.updateStudent({ ...added });
    assert.strictEqual(engine.getActivityLogs().length, 1, 'No-op student update skipped');

    // Real update MUST create an update log with Before/After diffs
    engine.updateStudent({ ...added, name: 'زينب علي كاظم', status: 'affiliated' });
    logs = engine.getActivityLogs();
    assert.strictEqual(logs.length, 2);
    assert.strictEqual(logs[0].actionType, 'update');
    assert.ok(
      logs[0].changes?.some((c) => c.field === 'name' && c.oldValue === 'زينب علي كريم' && c.newValue === 'زينب علي كاظم'),
      'Name change recorded with old and new values'
    );

    // Delete student -> delete log created & prior logs retained!
    const delRes = await engine.deleteStudent(added.id);
    assert.strictEqual(delRes.success, true);
    logs = engine.getActivityLogs();
    assert.strictEqual(logs.length, 3, 'Delete log added and earlier create/update logs preserved');
    assert.strictEqual(logs[0].actionType, 'delete');
    assert.strictEqual(logs[0].metadata?.studentName, 'زينب علي كاظم');
  });

  // 2. Grade create, update, and unchanged grade no-op
  await test('2. تسجيل رصد وتعديل الدرجات مع اسم الطالب والمادة والقيمة القديمة والجديدة ومنع التكرار', async () => {
    const { engine } = createEngineFixture();
    const stu = engine.addStudent({
      name: 'مصطفى حسن',
      academicYearId: 'ay-1',
      classId: 'cls-1',
      sectionId: 'sec-a',
      gender: 'male',
    }) as any;

    const beforeCount = engine.getActivityLogs().length;

    // Initial grade entry
    const g1 = await engine.saveGradeField('ay-1', 'cls-1', 'sec-a', 'sub-math', stu.id, 'term1Score', 'الفصل الأول', 75);
    assert.strictEqual(g1.success, true);

    let logs = engine.getActivityLogs();
    assert.strictEqual(logs.length, beforeCount + 1);
    assert.strictEqual(logs[0].actionType, 'create');
    assert.strictEqual(logs[0].sectionKey, 'grades');
    assert.strictEqual(logs[0].metadata?.studentName, 'مصطفى حسن');
    assert.strictEqual(logs[0].metadata?.subjectName, 'الرياضيات');
    assert.strictEqual(logs[0].metadata?.gradeFieldLabel, 'الفصل الأول');
    assert.ok(
      logs[0].changes?.some((c) => c.field === 'term1Score' && c.newValue === 75),
      'New grade score captured'
    );

    // Save same value again -> must NOT log
    await engine.saveGradeField('ay-1', 'cls-1', 'sec-a', 'sub-math', stu.id, 'term1Score', 'الفصل الأول', 75);
    assert.strictEqual(engine.getActivityLogs().length, beforeCount + 1, 'Unchanged grade did not create duplicate/no-op log');

    // Update grade to 88 -> MUST log old=75, new=88
    const g2 = await engine.saveGradeField('ay-1', 'cls-1', 'sec-a', 'sub-math', stu.id, 'term1Score', 'الفصل الأول', 88);
    assert.strictEqual(g2.success, true);
    logs = engine.getActivityLogs();
    assert.strictEqual(logs.length, beforeCount + 2);
    assert.strictEqual(logs[0].actionType, 'update');
    assert.ok(
      logs[0].changes?.some((c) => c.field === 'term1Score' && c.oldValue === 75 && c.newValue === 88),
      'Old score 75 and new score 88 recorded accurately'
    );
  });

  // 3. Failed persistence / rollback must NOT leave an activity log
  await test('3. عدم تسجيل العملية عند فشل الحفظ في التخزين', async () => {
    const { engine } = createEngineFixture();
    const stu = engine.addStudent({
      name: 'عمر خالد',
      academicYearId: 'ay-1',
      classId: 'cls-1',
      sectionId: 'sec-a',
      gender: 'male',
    }) as any;
    const countBeforeFail = engine.getActivityLogs().length;

    (globalThis as any).__mockStorageFail = true;
    const res = await engine.saveGradeField('ay-1', 'cls-1', 'sec-a', 'sub-math', stu.id, 'term1Score', 'الفصل الأول', 92);
    assert.strictEqual(res.success, false, 'Grade save failed as expected');
    assert.strictEqual(
      engine.getActivityLogs().length,
      countBeforeFail,
      'Failed write rolled back and left zero logs'
    );
  });

  // 4. Unauthorized / read-only user attempts must NOT be logged
  await test('4. عدم تسجيل العمليات المرفوضة لعدم وجود صلاحية', async () => {
    const { engine } = createEngineFixture();
    const stu = engine.addStudent({
      name: 'سارة محمد',
      academicYearId: 'ay-1',
      classId: 'cls-1',
      sectionId: 'sec-a',
      gender: 'female',
    }) as any;
    const countBefore = engine.getActivityLogs().length;

    setSession({ id: 'usr-viewer', username: 'مراقب', role: 'user' });

    const gradeAttempt = await engine.saveGradeField('ay-1', 'cls-1', 'sec-a', 'sub-math', stu.id, 'term1Score', 'الفصل الأول', 55);
    assert.strictEqual(gradeAttempt.success, false);

    const settingsAttempt = engine.updateSettings({ schoolName: 'اسم مرفوض' });
    assert.strictEqual(settingsAttempt.success, false);

    const addSubAttempt = engine.addSubject({ classId: 'cls-1', name: 'كيمياء' });
    assert.strictEqual(addSubAttempt.success, false);

    assert.strictEqual(
      engine.getActivityLogs().length,
      countBefore,
      'Zero activity logs created for denied write operations'
    );
  });

  // 5. Login (`updateUserLastLogin`) must NOT create an activity log
  await test('5. عدم تسجيل عمليات تسجيل الدخول وتحديث آخر دخول', () => {
    const { engine } = createEngineFixture();
    engine.updateUserLastLogin('usr-admin-1');
    assert.strictEqual(engine.getActivityLogs().length, 0, 'Login timestamp update produced zero activity logs');
  });

  // 6. Secrets redaction (users, access code, SMTP)
  await test('6. إخفاء ومنع تسريب كلمات المرور ورموز الدخول والأسرار داخل السجلات', async () => {
    const { engine } = createEngineFixture();
    const secretPasswordHash = 'SECRET_HASH_9999';
    const secretSalt = 'SECRET_SALT_8888';
    const secretAccessCode = '987654';

    const addRes = engine.addUser({
      username: 'مشرف_جديد',
      role: 'user',
      passwordHash: secretPasswordHash,
      salt: secretSalt,
      isActive: true,
    });
    assert.strictEqual(addRes.success, true);

    engine.updateUser(addRes.user.id, {
      passwordHash: 'UPDATED_HASH_1111',
      salt: 'UPDATED_SALT_2222',
    });

    await engine.saveAccessCode(secretAccessCode);
    engine.recordSmtpConfigUpdate({
      host: 'smtp.gmail.com',
      port: '587',
      updatedUser: true,
      updatedPassword: true,
    });

    const serialized = JSON.stringify(engine.getActivityLogs());
    assert.ok(!serialized.includes(secretPasswordHash), 'passwordHash redacted from logs');
    assert.ok(!serialized.includes(secretSalt), 'salt redacted from logs');
    assert.ok(!serialized.includes('UPDATED_HASH_1111'), 'updated passwordHash redacted from logs');
    assert.ok(!serialized.includes('UPDATED_SALT_2222'), 'updated salt redacted from logs');
    assert.ok(!serialized.includes(secretAccessCode), 'plaintext access code redacted from logs');
    assert.strictEqual(engine.getActivityLogs().length, 4, 'User create, password update, access code, and SMTP recorded safely');
  });

  // 7. Blocked subject deletion with grades should not log; unblocked deletion logs
  await test('7. منع تسجيل حذف المادة عند فشلها لوجود درجات وتسجيل الحذف الناجح', async () => {
    const { engine } = createEngineFixture();
    const stu = engine.addStudent({
      name: 'حسين علي',
      academicYearId: 'ay-1',
      classId: 'cls-1',
      sectionId: 'sec-a',
      gender: 'male',
    }) as any;
    await engine.saveGradeField('ay-1', 'cls-1', 'sec-a', 'sub-math', stu.id, 'term1Score', 'الفصل الأول', 80);

    const beforeBlocked = engine.getActivityLogs().length;
    const blockedDel = engine.deleteSubject('sub-math');
    assert.strictEqual(blockedDel.success, false, 'Deleting subject with grades rejected');
    assert.strictEqual(engine.getActivityLogs().length, beforeBlocked, 'Rejected delete produced no log');

    const okDel = engine.deleteSubject('sub-phys');
    assert.strictEqual(okDel.success, true, 'Deleting subject without grades succeeded');
    const logs = engine.getActivityLogs();
    assert.strictEqual(logs.length, beforeBlocked + 1);
    assert.strictEqual(logs[0].actionType, 'delete');
    assert.strictEqual(logs[0].entityName, 'الفيزياء');
  });

  // 8. Verify SQLite schema, lazy startup, LIMIT/OFFSET pagination & append-only safeguards in electron/database.cjs
  await test('8. التحقق من بنية جدول activity_logs والـ LIMIT/OFFSET وعدم التحميل الكامل عند البدء', () => {
    const dbSource = fs.readFileSync(path.join(process.cwd(), 'electron/database.cjs'), 'utf8');
    const ipcSource = fs.readFileSync(path.join(process.cwd(), 'electron/ipc-handlers.cjs'), 'utf8');

    assert.ok(dbSource.includes('CREATE TABLE IF NOT EXISTS activity_logs'), 'activity_logs table exists');
    assert.ok(dbSource.includes('INSERT OR IGNORE INTO activity_logs'), 'append-only INSERT OR IGNORE used');
    assert.ok(dbSource.includes('data.activityLogs = [];'), 'loadAll skips loading all historical logs into RAM');
    assert.ok(dbSource.includes('LIMIT ? OFFSET ?'), 'SQLite queryActivityLogs uses parameterized LIMIT/OFFSET');
    assert.ok(dbSource.includes("ESCAPE '\\\\'"), 'LIKE query uses parameterized ESCAPE');
    assert.ok(dbSource.includes('SELECT COUNT(*) AS totalFiltered FROM activity_logs'), 'Total filtered count computed in SQL');
    assert.ok(ipcSource.includes("'db:queryActivityLogs'") && ipcSource.includes('requireAuth(event)'), 'IPC db:queryActivityLogs enforces requireAuth');

    // Extract deleteEntity allowedTables array and verify activity_logs is excluded
    const allowedMatch = dbSource.match(/const allowedTables\s*=\s*\[([\s\S]*?)\];/);
    assert.ok(allowedMatch, 'deleteEntity allowedTables whitelist found');
    assert.ok(!allowedMatch[1].includes('activity_logs'), 'activity_logs excluded from deleteEntity');
  });

  // 9. Database-level Pagination: default 20, page navigation, switching 20/50/100, boundary clamping
  await test('9. التحقق من تقسيم الصفحات الحقيقي (20، 50، 100) والتنقل بين الصفحات', async () => {
    const { engine, state } = createEngineFixture();

    const baseTime = new Date('2026-10-01T10:00:00.000Z').getTime();
    const totalRecords = 125;
    const seededLogs = [];
    for (let i = 0; i < totalRecords; i++) {
      const action = i % 3 === 0 ? 'create' : i % 3 === 1 ? 'update' : 'delete';
      const sectionKey = i % 4 === 0 ? 'students' : i % 4 === 1 ? 'grades' : i % 4 === 2 ? 'classes' : 'sections';
      const actor = i % 2 === 0 ? 'أحمد_المدير' : 'سارة_المشرفة';
      seededLogs.push({
        id: `log-${String(i).padStart(3, '0')}`,
        actorId: i % 2 === 0 ? 'usr-admin-1' : 'usr-2',
        actorUsername: actor,
        actorRole: i % 2 === 0 ? 'admin' : 'user',
        actionType: action,
        sectionKey,
        sectionLabel: sectionKey === 'students' ? 'إدارة الطلاب' : 'إدخال الدرجات',
        entityType: 'student',
        entityId: `ent-${i}`,
        entityName: `عنصر رقم ${i + 1}`,
        description: `وصف العملية التفصيلي رقم ${i + 1}`,
        timestamp: new Date(baseTime + i * 60000).toISOString(),
        changes: [{ field: 'score', label: 'الدرجة', oldValue: 70, newValue: 85 }],
        metadata: { studentName: i === 10 ? 'علي_البحث_الخاص' : `طالب ${i + 1}`, count: 1 },
      });
    }
    state.activityLogs = seededLogs;

    // Default page size = 20, page 1
    const p1 = await engine.queryActivityLogs({});
    assert.strictEqual(p1.pageSize, 20, 'Default pageSize is 20');
    assert.strictEqual(p1.page, 1);
    assert.strictEqual(p1.totalFiltered, 125);
    assert.strictEqual(p1.totalPages, 7);
    assert.strictEqual(p1.items.length, 20);
    assert.strictEqual(p1.items[0].id, 'log-124', 'Ordered newest first');
    assert.strictEqual(p1.items[19].id, 'log-105');

    // Page 2
    const p2 = await engine.queryActivityLogs({ page: 2, pageSize: 20 });
    assert.strictEqual(p2.page, 2);
    assert.strictEqual(p2.items.length, 20);
    assert.strictEqual(p2.items[0].id, 'log-104');

    // Last page (Page 7 -> 5 items)
    const p7 = await engine.queryActivityLogs({ page: 7, pageSize: 20 });
    assert.strictEqual(p7.page, 7);
    assert.strictEqual(p7.items.length, 5);
    assert.strictEqual(p7.items[4].id, 'log-000');

    // Switch pageSize to 50
    const p50 = await engine.queryActivityLogs({ page: 1, pageSize: 50 });
    assert.strictEqual(p50.pageSize, 50);
    assert.strictEqual(p50.totalPages, 3);
    assert.strictEqual(p50.items.length, 50);

    // Switch pageSize to 100
    const p100 = await engine.queryActivityLogs({ page: 2, pageSize: 100 });
    assert.strictEqual(p100.pageSize, 100);
    assert.strictEqual(p100.totalPages, 2);
    assert.strictEqual(p100.items.length, 25);

    // Invalid pageSize safely falls back to 20; out-of-range page clamps to totalPages
    const fallback = await engine.queryActivityLogs({ page: 999, pageSize: 999 as any });
    assert.strictEqual(fallback.pageSize, 20);
    assert.strictEqual(fallback.page, 7);
  });

  // 10. Search & Filters applied BEFORE pagination
  await test('10. التحقق من تطبيق البحث والفلاتر على قاعدة البيانات قبل تقسيم الصفحات', async () => {
    const { engine, state } = createEngineFixture();

    const baseTime = new Date('2026-10-05T08:00:00.000Z').getTime();
    const seededLogs = [];
    for (let i = 0; i < 65; i++) {
      seededLogs.push({
        id: `flt-${i}`,
        actorId: 'usr-admin-1',
        actorUsername: i < 25 ? 'أحمد_المدير' : 'نور_المشرفة',
        actorRole: 'admin' as const,
        actionType: (i < 25 ? 'update' : 'create') as 'update' | 'create',
        sectionKey: (i % 2 === 0 ? 'classes' : 'sections') as 'classes' | 'sections',
        sectionLabel: 'إدارة الصفوف والشعب',
        entityType: 'school_class',
        entityName: i === 50 ? 'الرابع العلمي المميز' : `صف ${i}`,
        description: i === 50 ? 'تحديث خاص بالطالب مصطفى' : `تعديل عام ${i}`,
        timestamp: new Date(baseTime + i * 3600 * 1000).toISOString(),
        changes: i === 50 ? [{ field: 'name', label: 'الاسم', oldValue: 'قديم', newValue: 'جديد' }] : undefined,
      });
    }
    state.activityLogs = seededLogs;

    // Filter by actor + action -> 25 total -> 2 pages at pageSize 20
    const f1 = await engine.queryActivityLogs({
      actorUsername: 'أحمد_المدير',
      actionType: 'update',
      sectionKey: 'classes_group',
      pageSize: 20,
      page: 1,
    });
    assert.strictEqual(f1.totalFiltered, 25);
    assert.strictEqual(f1.totalPages, 2);
    assert.strictEqual(f1.items.length, 20);
    assert.strictEqual(f1.stats.total, 65, 'Global stats remain full totals');

    // Search inside description/entityName even though hidden from main table
    const fSearch = await engine.queryActivityLogs({
      search: 'مصطفى',
      pageSize: 20,
      page: 1,
    });
    assert.strictEqual(fSearch.totalFiltered, 1);
    assert.strictEqual(fSearch.items[0].id, 'flt-50');
  });

  // 11. UI Helpers & Table Column / Modal Completeness Contracts
  await test('11. التحقق من تبسيط أعمدة الجدول وتغطية نافذة التفاصيل ومساعد أرقام الصفحات', async () => {
    const { buildPaginationPages } = await import('../components/ActivityLogs/SystemActivityLogsView.js');
    const { formatExactArabicDateTime } = await import('../components/ActivityLogs/ActivityLogDetailModal.js');

    assert.deepStrictEqual(buildPaginationPages(1, 5), [1, 2, 3, 4, 5]);
    assert.deepStrictEqual(buildPaginationPages(1, 12), [1, 2, 'ellipsis', 12]);
    assert.deepStrictEqual(buildPaginationPages(6, 12), [1, 'ellipsis', 5, 6, 7, 'ellipsis', 12]);

    const dt = formatExactArabicDateTime('2026-10-15T14:30:45.000Z');
    assert.ok(dt.compactDateText.length > 0 && dt.timeText.length > 0 && dt.fullText.includes('—'));

    const tableSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/ActivityLogs/SystemActivityLogsView.tsx'),
      'utf8'
    );
    // Verify main table contains the exact 6 headers and no long description/changes preview in rows
    const expectedHeaders = [
      'نوع العملية',
      'اسم العنصر المتأثر',
      'القسم',
      'المستخدم',
      'التاريخ والوقت',
      'عرض التفاصيل',
    ];
    for (const h of expectedHeaders) {
      assert.ok(tableSource.includes(`>${h}<`), `Table contains header: ${h}`);
    }
    const headerMatches = tableSource.match(/<th\b/g) || [];
    assert.strictEqual(headerMatches.length, 6, 'Main table renders exactly 6 columns');

    const modalSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/ActivityLogs/ActivityLogDetailModal.tsx'),
      'utf8'
    );
    assert.ok(modalSource.includes('الوصف الكامل للعملية'), 'Modal displays full description');
    assert.ok(modalSource.includes('مقارنة القيم (قبل وبعد التغيير)'), 'Modal displays before/after values');
    assert.ok(modalSource.includes('المعلومات الإضافية المحفوظة'), 'Modal displays extra stored metadata');
    assert.ok(modalSource.includes('Object.entries(log.metadata)'), 'Modal dynamically renders any extra metadata keys');
  });

  console.log('\n--------------------------------------------------');
  console.log(`📊 Activity Log Tests: ${passed} Passed, ${failed} Failed`);
  console.log('--------------------------------------------------');

  if (failed > 0) {
    process.exit(1);
  }
}

runActivityLogTests().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
