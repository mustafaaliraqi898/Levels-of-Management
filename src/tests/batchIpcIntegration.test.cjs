const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

async function run() {
  process.env.NODE_ENV = 'test';
  const dataDir = path.join(process.cwd(), '.test-data-ipc-batch');
  if (fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });

  const sqliteDb = require('../../electron/database.cjs');
  await sqliteDb._closeDb();
  sqliteDb._reopenDb();
  await sqliteDb.initDb();

  const handlers = new Map();
  const ipcMain = {
    handle(channel, callback) {
      assert.equal(handlers.has(channel), false, `Duplicate IPC handler: ${channel}`);
      handlers.set(channel, callback);
    },
  };
  const adminEvent = { sender: { id: 1 }, testUser: { role: 'admin' } };
  const dependencies = {
    db: sqliteDb,
    requireAdminRole(event) {
      if (event?.testUser?.role !== 'admin') throw new Error('Admin role required');
    },
    requireAuth(event) {
      if (!event?.testUser) throw new Error('Authentication required');
      return { user: event.testUser };
    },
    validateSender: () => true,
    licenseManager: { assertActivated() {} },
  };

  const exposed = {};
  const electronMock = {
    dialog: {},
    shell: {},
    contextBridge: {
      exposeInMainWorld(name, api) {
        assert.equal(name, 'electronAPI');
        Object.assign(exposed, api);
      },
    },
    ipcRenderer: {
      invoke(channel, ...args) {
        const handler = handlers.get(channel);
        if (!handler) throw new Error(`No IPC handler registered for ${channel}`);
        return Promise.resolve(handler(adminEvent, ...args));
      },
      on() {},
      removeListener() {},
    },
  };

  const originalLoad = Module._load;
  Module._load = function(request, parent, isMain) {
    if (request === 'electron') return electronMock;
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const { registerIpcHandlers } = require('../../electron/ipc-handlers.cjs');
    registerIpcHandlers(ipcMain, dependencies);
    require('../../electron/preload.cjs');
  } finally {
    Module._load = originalLoad;
  }

  const requiredChannels = [
    'db:executeStudentsBatch',
    'db:executeClassWithSectionsBatch',
    'db:executeSubjectsBatch',
  ];
  for (const channel of requiredChannels) {
    assert.equal(handlers.has(channel), true, `Missing handler: ${channel}`);
  }

  const cls = {
    id: 'ipc-batch-class',
    name: 'صف اختبار IPC',
    stage: 'إعدادي',
    order: 1,
    academicYearId: 'ipc-batch-year',
    isArchived: false,
    classType: 'non_final',
  };
  await sqliteDb.upsertYear({ id: 'ipc-batch-year', name: '2026-2027', isCurrent: 1 });

  const section = { id: 'ipc-batch-section', classId: cls.id, name: 'أ' };
  const classResult = await exposed.db.executeClassWithSectionsBatch(cls, [section], []);
  assert.equal(classResult.success, true);
  assert.equal(classResult.sectionCount, 1);

  const subject = {
    id: 'ipc-batch-subject',
    classId: cls.id,
    name: 'الرياضيات',
    maxScore: 100,
    passScore: 50,
    order: 1,
  };
  const subjectsResult = await exposed.db.executeSubjectsBatch(cls.id, [subject], null);
  assert.equal(subjectsResult.success, true);
  assert.equal(subjectsResult.count, 1);

  const student = {
    id: 'ipc-batch-student',
    name: 'طالب اختبار IPC',
    academicYearId: 'ipc-batch-year',
    classId: cls.id,
    sectionId: section.id,
    gender: 'male',
  };
  const activityLog = {
    id: 'ipc-batch-log',
    actorUsername: 'admin',
    actionType: 'create',
    sectionKey: section.id,
    timestamp: new Date().toISOString(),
  };
  const studentsResult = await exposed.db.executeStudentsBatch([student], activityLog);
  assert.equal(studentsResult.success, true);
  assert.equal(studentsResult.count, 1);

  const savedStudent = await sqliteDb.get('SELECT id, name FROM students WHERE id = ?', [student.id]);
  assert.equal(savedStudent?.id, student.id);
  assert.equal(savedStudent?.name, student.name);

  await assert.rejects(
    handlers.get('db:executeStudentsBatch')({ testUser: { role: 'teacher' } }, [student], null),
    /Admin role required/
  );
  await assert.rejects(
    handlers.get('db:executeStudentsBatch')(adminEvent, [], null),
    /قائمة الطلاب غير صالحة/
  );

  console.log('IPC batch integration: 3 preload → IPC → SQLite operations passed; authorization and input guards passed.');
  await sqliteDb._closeDb();
  if (fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
}

run().catch(async (error) => {
  console.error(error);
  try {
    const sqliteDb = require('../../electron/database.cjs');
    await sqliteDb._closeDb();
  } catch {}
  process.exitCode = 1;
});
