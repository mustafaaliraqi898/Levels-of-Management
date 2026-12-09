/**
 * Regression Tests: School Info & Report Header Preservation on Logo Insert/Change/Remove
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { AppSettings } from '../types';
import { mergeSettingsPreservingUnsavedEdits } from '../utils/settingsMerge';

const require = createRequire(import.meta.url);
const sqliteDb = require('../../electron/database.cjs');

// Initialize mocked browser storage before importing storage.ts
const localStore = new Map<string, string>();
const sessionStore = new Map<string, string>();

const createStorage = (store: Map<string, string>) => ({
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, val: string) => {
    store.set(key, String(val));
  },
  removeItem: (key: string) => {
    store.delete(key);
  },
  clear: () => {
    store.clear();
  },
  key: (i: number) => Array.from(store.keys())[i] ?? null,
  get length() {
    return store.size;
  },
});

if (typeof (global as any).window === 'undefined') {
  (global as any).window = global;
}
(global as any).localStorage = createStorage(localStore);
(global as any).sessionStorage = createStorage(sessionStore);
if (typeof (global as any).requestAnimationFrame === 'undefined') {
  (global as any).requestAnimationFrame = (cb: () => void) => {
    cb();
    return 1;
  };
}

async function runSettingsLogoPreservationTests() {
  console.log('--------------------------------------------------');
  console.log('🏫 Running Settings School Data & Logo Preservation Tests...');
  console.log('--------------------------------------------------');

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      console.log(`  ✅ PASSED: ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  ❌ FAILED: ${name}`);
      console.error(`     Error: ${err?.stack || err?.message || err}`);
      failed++;
    }
  }

  const { db } = await import('../services/storage');
  const { authService } = await import('../services/auth');

  // Authenticate mock admin session for write permission checks
  authService.saveSession({
    user: {
      id: 'usr-admin-settings-test',
      username: 'admin',
      role: 'admin',
    },
    token: 'test-token',
    loginTime: new Date().toISOString(),
  });
  assert.strictEqual(authService.getCurrentSession()?.user.role, 'admin', 'Admin session active for settings tests');

  await test('1. Unsaved schoolName, city, and directorName are preserved when schoolLogo is inserted', () => {
    const initialSettings: AppSettings = {
      schoolName: '',
      city: '',
      directorName: '',
      examCommitteeHead: '',
      roundingRule: 'standard',
      numeralStyle: 'western',
      maxScoreDefault: 100,
      passScoreDefault: 50,
      confirmPreviousTermEdits: true,
      theme: 'light',
    };

    // User types school identity & report header values before clicking Save
    const unsavedFormData: AppSettings = {
      ...initialSettings,
      schoolName: 'ثانوية النجاح النموذجية',
      city: 'بغداد - الرصافة الأولى',
      directorName: 'الأستاذ أحمد كريم',
    };

    const newSchoolLogo = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const formAfterImmediateLogoState: AppSettings = {
      ...unsavedFormData,
      schoolLogo: newSchoolLogo,
    };

    // Immediate db.updateSettings({ schoolLogo }) pushes updated settings prop (still having old empty text fields)
    const incomingSettingsProp: AppSettings = {
      ...initialSettings,
      schoolLogo: newSchoolLogo,
    };

    const merged = mergeSettingsPreservingUnsavedEdits(
      formAfterImmediateLogoState,
      initialSettings,
      incomingSettingsProp
    );

    assert.strictEqual(merged.schoolName, 'ثانوية النجاح النموذجية');
    assert.strictEqual(merged.city, 'بغداد - الرصافة الأولى');
    assert.strictEqual(merged.directorName, 'الأستاذ أحمد كريم');
    assert.strictEqual(merged.schoolLogo, newSchoolLogo);
  });

  await test('2. Unsaved school fields are preserved when kuficLogo is inserted, replaced, or removed', () => {
    const baseSettings: AppSettings = {
      schoolName: 'مدرسة قديمة',
      city: 'مدينة قديمة',
      directorName: 'مدير قديم',
      examCommitteeHead: '',
      roundingRule: 'standard',
      numeralStyle: 'western',
      maxScoreDefault: 100,
      passScoreDefault: 50,
      confirmPreviousTermEdits: true,
      theme: 'dark',
      schoolLogo: 'data:image/png;base64,SCHOOL_PNG',
    };

    const typedForm: AppSettings = {
      ...baseSettings,
      schoolName: 'إعدادية الفارابي للبنين',
      city: 'البصرة - تربية البصرة',
      directorName: 'الدكتور علي حسين',
    };

    const kufic1 = 'data:image/png;base64,KUFIC_1';
    const afterKufic1Prop: AppSettings = { ...baseSettings, kuficLogo: kufic1 };
    const merged1 = mergeSettingsPreservingUnsavedEdits(
      { ...typedForm, kuficLogo: kufic1 },
      baseSettings,
      afterKufic1Prop
    );
    assert.strictEqual(merged1.schoolName, 'إعدادية الفارابي للبنين');
    assert.strictEqual(merged1.city, 'البصرة - تربية البصرة');
    assert.strictEqual(merged1.directorName, 'الدكتور علي حسين');
    assert.strictEqual(merged1.schoolLogo, 'data:image/png;base64,SCHOOL_PNG');
    assert.strictEqual(merged1.kuficLogo, kufic1);

    // Replace kuficLogo
    const kufic2 = 'data:image/webp;base64,KUFIC_2';
    const afterKufic2Prop: AppSettings = { ...afterKufic1Prop, kuficLogo: kufic2 };
    const merged2 = mergeSettingsPreservingUnsavedEdits(
      { ...merged1, kuficLogo: kufic2 },
      afterKufic1Prop,
      afterKufic2Prop
    );
    assert.strictEqual(merged2.schoolName, 'إعدادية الفارابي للبنين');
    assert.strictEqual(merged2.kuficLogo, kufic2);

    // Remove kuficLogo
    const afterRemoveProp: AppSettings = { ...afterKufic2Prop, kuficLogo: undefined };
    const merged3 = mergeSettingsPreservingUnsavedEdits(
      { ...merged2, kuficLogo: undefined },
      afterKufic2Prop,
      afterRemoveProp
    );
    assert.strictEqual(merged3.schoolName, 'إعدادية الفارابي للبنين');
    assert.strictEqual(merged3.city, 'البصرة - تربية البصرة');
    assert.strictEqual(merged3.directorName, 'الدكتور علي حسين');
    assert.strictEqual(merged3.schoolLogo, 'data:image/png;base64,SCHOOL_PNG');
    assert.strictEqual(merged3.kuficLogo, undefined);
  });

  await test('3. db.updateSettings partial updates preserve logos when saving school text and preserve text when updating logos', () => {
    // 1) Save school identity text
    const res1 = db.updateSettings({
      schoolName: 'ثانوية المعرفة',
      city: 'النجف الأشرف',
      directorName: 'الأستاذة سارة مهدي',
    });
    assert.strictEqual(res1.success, true);

    // 2) Insert schoolLogo without passing text fields
    const logoUrl = 'data:image/png;base64,TEST_SCHOOL_LOGO';
    const res2 = db.updateSettings({ schoolLogo: logoUrl });
    assert.strictEqual(res2.success, true);

    // 3) Insert kuficLogo without passing text fields or schoolLogo
    const kuficUrl = 'data:image/webp;base64,TEST_KUFIC_LOGO';
    const res3 = db.updateSettings({ kuficLogo: kuficUrl });
    assert.strictEqual(res3.success, true);

    const stateAfterLogos = db.getState().settings;
    assert.strictEqual(stateAfterLogos.schoolName, 'ثانوية المعرفة');
    assert.strictEqual(stateAfterLogos.city, 'النجف الأشرف');
    assert.strictEqual(stateAfterLogos.directorName, 'الأستاذة سارة مهدي');
    assert.strictEqual(stateAfterLogos.schoolLogo, logoUrl);
    assert.strictEqual(stateAfterLogos.kuficLogo, kuficUrl);

    // 4) Update school text again without passing logos -> logos must remain intact
    const res4 = db.updateSettings({
      schoolName: 'ثانوية المعرفة للبنات',
      city: 'النجف الأشرف - المركز',
      directorName: 'الأستاذة سارة مهدي',
    });
    assert.strictEqual(res4.success, true);

    const stateAfterTextUpdate = db.getState().settings;
    assert.strictEqual(stateAfterTextUpdate.schoolName, 'ثانوية المعرفة للبنات');
    assert.strictEqual(stateAfterTextUpdate.schoolLogo, logoUrl);
    assert.strictEqual(stateAfterTextUpdate.kuficLogo, kuficUrl);

    // 5) Remove schoolLogo -> kuficLogo and school text remain intact
    const res5 = db.updateSettings({ schoolLogo: undefined });
    assert.strictEqual(res5.success, true);

    const stateAfterRemoveLogo = db.getState().settings;
    assert.strictEqual(stateAfterRemoveLogo.schoolLogo, undefined);
    assert.strictEqual(stateAfterRemoveLogo.kuficLogo, kuficUrl);
    assert.strictEqual(stateAfterRemoveLogo.schoolName, 'ثانوية المعرفة للبنات');
    assert.strictEqual(stateAfterRemoveLogo.city, 'النجف الأشرف - المركز');
  });

  await test('4. SQLite persistence keeps both school identity fields and logos across DB reopen', async () => {
    process.env.NODE_ENV = 'test';
    await sqliteDb._closeDb();
    const testDataDir = path.join(process.cwd(), '.test-data');
    if (fs.existsSync(testDataDir)) {
      fs.rmSync(testDataDir, { recursive: true, force: true });
    }
    fs.mkdirSync(testDataDir, { recursive: true });
    sqliteDb._reopenDb();
    await sqliteDb.initDb();

    const savedPayload: AppSettings = {
      schoolName: 'متوسطة الفجر الجديد',
      city: 'كربلاء المقدسة',
      directorName: 'حيدر جاسم',
      examCommitteeHead: 'سمير سالم',
      roundingRule: 'standard',
      numeralStyle: 'arabic',
      maxScoreDefault: 100,
      passScoreDefault: 50,
      confirmPreviousTermEdits: true,
      theme: 'light',
      schoolLogo: 'data:image/png;base64,PERSIST_SCHOOL_LOGO',
      kuficLogo: 'data:image/webp;base64,PERSIST_KUFIC_LOGO',
    };

    await sqliteDb.saveSettings('app_settings', savedPayload);

    // Simulate app restart (close + reopen SQLite)
    await sqliteDb._closeDb();
    sqliteDb._reopenDb();
    await sqliteDb.initDb();

    const reloadedAll = await sqliteDb.loadAll();
    const appSettingsRow = Array.isArray(reloadedAll.settings)
      ? reloadedAll.settings.find((r: any) => r.key === 'app_settings')
      : null;
    assert.ok(appSettingsRow, 'app_settings row must reload from SQLite');
    const reloadedSettings = JSON.parse(appSettingsRow.value);
    assert.strictEqual(reloadedSettings.schoolName, 'متوسطة الفجر الجديد');
    assert.strictEqual(reloadedSettings.city, 'كربلاء المقدسة');
    assert.strictEqual(reloadedSettings.directorName, 'حيدر جاسم');
    assert.strictEqual(reloadedSettings.schoolLogo, 'data:image/png;base64,PERSIST_SCHOOL_LOGO');
    assert.strictEqual(reloadedSettings.kuficLogo, 'data:image/webp;base64,PERSIST_KUFIC_LOGO');

    await sqliteDb._closeDb();
  });

  console.log('--------------------------------------------------');
  console.log(`📊 Settings Logo Preservation Results: ${passed} Passed, ${failed} Failed`);
  console.log('--------------------------------------------------');

  if (failed > 0) {
    process.exit(1);
  }
}

runSettingsLogoPreservationTests().catch((err) => {
  console.error('Fatal settings preservation test error:', err);
  process.exit(1);
});
