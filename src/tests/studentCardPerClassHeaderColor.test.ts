import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { DEFAULT_STUDENT_CARD_TEMPLATE } from '../constants/defaultStudentCardTemplate';
import { DEFAULT_ADMIN_CARD_TEMPLATE } from '../constants/defaultAdminCardTemplate';
import { buildIsolatedReportHtml } from '../services/printService';
import type { AppSettings, Student, StudentCardTemplateConfig, Subject } from '../types';

const mem = new Map<string, string>();
if (typeof (globalThis as Record<string, unknown>).localStorage === 'undefined') {
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(),
    key: (i: number) => Array.from(mem.keys())[i] ?? null,
    get length() {
      return mem.size;
    },
  };
}
if (typeof (globalThis as Record<string, unknown>).requestAnimationFrame !== 'function') {
  (globalThis as Record<string, unknown>).requestAnimationFrame = (cb: FrameRequestCallback) =>
    setTimeout(() => cb(Date.now()), 0) as unknown as number;
}
if (typeof (globalThis as Record<string, unknown>).cancelAnimationFrame !== 'function') {
  (globalThis as Record<string, unknown>).cancelAnimationFrame = (id: number) =>
    clearTimeout(id as unknown as NodeJS.Timeout);
}

const require = createRequire(import.meta.url);
const electronDb = require('../../electron/database.cjs');
const { sanitizeAndWrapPrintHtml } = require('../../electron/print-sanitizer.cjs');

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed += 1;
      console.log(`  PASS: ${name}`);
    })
    .catch((err) => {
      failed += 1;
      console.error(`  FAIL: ${name}`);
      console.error('   ', err?.message || err);
    });
}

function hexToRgb(hex: string): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgb(${r}, ${g}, ${b})`;
}

async function runTests() {
  console.log('\n=== Student Grade Card Per-Class Header Color Test Suite ===\n');
  const { StudentGradeCard } = await import('../components/Reports/StudentGradeCard');
  const { LocalStorageEngine } = await import('../services/storage');

  const class4SciId = 'cls-4-sci';
  const class5SciId = 'cls-5-sci';
  const class6LitId = 'cls-6-lit';

  const color4Sci = '#dbeafe';
  const color5Sci = '#fef3c7';
  const globalColor = '#e3f8f3';

  const customTemplate: StudentCardTemplateConfig = {
    ...DEFAULT_STUDENT_CARD_TEMPLATE,
    tableHeaderBgColor: globalColor,
    tableHeaderBgColorsByClass: {
      [class4SciId]: color4Sci,
      [class5SciId]: color5Sci,
    },
  };

  const settings: AppSettings = {
    schoolName: 'مدرسة تجريبية',
    directorName: 'المدير',
    numeralStyle: 'western',
  } as AppSettings;

  const makeSubjects = (classId: string): Subject[] => [
    { id: `${classId}-s1`, name: 'الرياضيات', classId, maxScore: 100, passScore: 50, order: 1 } as Subject,
    { id: `${classId}-s2`, name: 'الفيزياء', classId, maxScore: 100, passScore: 50, order: 2 } as Subject,
  ];

  const makeStudent = (id: string, classId: string, sectionId: string): Student =>
    ({
      id,
      name: `طالب ${id}`,
      classId,
      sectionId,
      academicYearId: 'y1',
      seatNumber: 1,
    }) as Student;

  // 1. Per-class header color applies to ALL sections of that class, uncustomized falls back to global
  await test('1. Applies custom header color to all sections of a class and falls back to global color otherwise', () => {
    // 4th Scientific across 4 different sections (أ، ب، ج، د)
    for (const sec of ['sec-a', 'sec-b', 'sec-c', 'sec-d']) {
      const html = renderToStaticMarkup(
        React.createElement(StudentGradeCard, {
          student: makeStudent(`st-${sec}`, class4SciId, sec),
          academicYearId: 'y1',
          academicYearName: '2026-2027',
          classId: class4SciId,
          className: 'الرابع العلمي',
          sectionId: sec,
          sectionName: sec,
          subjects: makeSubjects(class4SciId),
          settings,
          paperSize: 'A5',
          orientation: 'portrait',
          templateConfig: customTemplate,
        })
      );
      const dom = new JSDOM(`<!DOCTYPE html><html dir="rtl"><body>${html}</body></html>`);
      const tr = dom.window.document.querySelector('thead tr') as HTMLElement;
      const ths = Array.from(dom.window.document.querySelectorAll('thead th')) as HTMLElement[];
      const tds = Array.from(dom.window.document.querySelectorAll('tbody td')) as HTMLElement[];
      assert.equal(tr.style.backgroundColor, hexToRgb(color4Sci), `Section ${sec} thead tr must use 4th Sci color`);
      assert.ok(ths.length > 0);
      for (const th of ths) {
        assert.equal(th.style.backgroundColor, hexToRgb(color4Sci), `Section ${sec} th must use 4th Sci color`);
        assert.equal(th.style.color, hexToRgb(DEFAULT_STUDENT_CARD_TEMPLATE.tableHeaderTextColor || '#0F172A'), 'Header text color unchanged');
      }
      for (const td of tds) {
        assert.equal(td.style.backgroundColor, 'rgb(255, 255, 255)', 'Body grade cells must remain white');
      }
    }

    // 5th Scientific gets its own color
    const html5 = renderToStaticMarkup(
      React.createElement(StudentGradeCard, {
        student: makeStudent('st-5', class5SciId, 'sec-a'),
        academicYearId: 'y1',
        classId: class5SciId,
        className: 'الخامس العلمي',
        sectionId: 'sec-a',
        subjects: makeSubjects(class5SciId),
        settings,
        templateConfig: customTemplate,
      })
    );
    const dom5 = new JSDOM(`<!DOCTYPE html><html dir="rtl"><body>${html5}</body></html>`);
    assert.equal((dom5.window.document.querySelector('thead tr') as HTMLElement).style.backgroundColor, hexToRgb(color5Sci));

    // Uncustomized 6th Literary falls back strictly to global color
    const html6 = renderToStaticMarkup(
      React.createElement(StudentGradeCard, {
        student: makeStudent('st-6', class6LitId, 'sec-a'),
        academicYearId: 'y1',
        classId: class6LitId,
        className: 'السادس الأدبي',
        sectionId: 'sec-a',
        subjects: makeSubjects(class6LitId),
        settings,
        templateConfig: customTemplate,
      })
    );
    const dom6 = new JSDOM(`<!DOCTYPE html><html dir="rtl"><body>${html6}</body></html>`);
    assert.equal((dom6.window.document.querySelector('thead tr') as HTMLElement).style.backgroundColor, hexToRgb(globalColor));
  });

  // 2. Persistence across LocalStorage reload & SQLite close/reopen + strict Admin Card isolation
  await test('2. Persists per-class colors in LocalStorage and SQLite without touching Admin Card template or defaults', async () => {
    assert.ok(!('tableHeaderBgColorsByClass' in DEFAULT_STUDENT_CARD_TEMPLATE));
    assert.ok(!('tableHeaderBgColorsByClass' in DEFAULT_ADMIN_CARD_TEMPLATE));

    globalThis.localStorage.clear();
    const engine = new LocalStorageEngine();
    const adminBefore = JSON.parse(JSON.stringify(engine.getAdminCardTemplate()));

    const saveRes = await engine.saveStudentCardTemplate({
      ...engine.getStudentCardTemplate(),
      tableHeaderBgColorsByClass: {
        [class4SciId]: `  ${color4Sci}  `,
        [class5SciId]: color5Sci,
        '   ': '#000000', // blank key must be stripped
        'empty-val': '   ', // blank value must be stripped
      },
    });
    assert.equal(saveRes.success, true);

    const reloaded = new LocalStorageEngine().getStudentCardTemplate();
    assert.deepEqual(reloaded.tableHeaderBgColorsByClass, {
      [class4SciId]: color4Sci,
      [class5SciId]: color5Sci,
    });

    // Admin card completely unaffected
    assert.deepEqual(new LocalStorageEngine().getAdminCardTemplate(), adminBefore);

    // Real SQLite close & reopen persistence check
    process.env.NODE_ENV = 'test';
    await electronDb._closeDb();
    const testDataDir = path.join(process.cwd(), '.test-data-class-header-color');
    if (fs.existsSync(testDataDir)) fs.rmSync(testDataDir, { recursive: true, force: true });
    fs.mkdirSync(testDataDir, { recursive: true });
    const prevCwd = process.cwd();
    process.chdir(testDataDir);
    try {
      electronDb._reopenDb();
      await electronDb.initDb();
      await electronDb.saveSettings('student_card_template', reloaded);
      await electronDb._closeDb();
      electronDb._reopenDb();
      await electronDb.initDb();
      const row = await electronDb.get("SELECT value FROM settings WHERE key = 'student_card_template'");
      const parsed = JSON.parse(row.value);
      assert.deepEqual(parsed.tableHeaderBgColorsByClass, {
        [class4SciId]: color4Sci,
        [class5SciId]: color5Sci,
      });
      await electronDb._closeDb();
    } finally {
      process.chdir(prevCwd);
      if (fs.existsSync(testDataDir)) fs.rmSync(testDataDir, { recursive: true, force: true });
    }

    // Saving with empty map omits property completely
    await new LocalStorageEngine().saveStudentCardTemplate({
      ...reloaded,
      tableHeaderBgColorsByClass: {},
    });
    assert.equal(new LocalStorageEngine().getStudentCardTemplate().tableHeaderBgColorsByClass, undefined);

    // Reset keeps default clean
    const resetRes = await new LocalStorageEngine().resetStudentCardTemplate();
    assert.equal(resetRes.tableHeaderBgColorsByClass, undefined);
  });

  // 3. Dynamic UI wiring checks (no hardcoded class names)
  await test('3. Designer UI renders dynamic real classes and ReportsView passes availableClasses', () => {
    const designerSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/Reports/StudentCardDesigner.tsx'),
      'utf-8'
    );
    assert.ok(designerSrc.includes('تخصيص لون صف العناوين حسب الصف الدراسي'));
    assert.ok(designerSrc.includes('designerClasses.map('));
    assert.ok(!designerSrc.includes("'الرابع العلمي'"), 'Must NOT hardcode class names in Designer');
    assert.ok(designerSrc.includes('tableHeaderBgColorsByClass'));

    const reportsSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/Reports/ReportsView.tsx'),
      'utf-8'
    );
    assert.ok(reportsSrc.includes('classes={availableClasses}'));

    const adminDesignerSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/AdminCard/AdminCardDesigner.tsx'),
      'utf-8'
    );
    assert.ok(!adminDesignerSrc.includes('tableHeaderBgColorsByClass'), 'AdminCardDesigner must stay untouched');
  });

  // 4. Real Headless Chromium print HTML & A5 PDF verification
  await test('4. Real Headless Chromium verifies per-class header color in print HTML and A5 PDF', async () => {
    const chromeExecutable = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
    if (!fs.existsSync(chromeExecutable)) {
      console.log('    (Skipped Headless Chromium check — binary not found)');
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'student-class-hdr-color-'));
    const chrome = spawn(
      chromeExecutable,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--remote-debugging-port=9268',
        `--user-data-dir=${path.join(tmpDir, 'profile')}`,
        'about:blank',
      ],
      { stdio: 'ignore' }
    );

    try {
      let ready = false;
      for (let i = 0; i < 40; i += 1) {
        try {
          if ((await fetch('http://127.0.0.1:9268/json/version')).ok) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok(ready, 'CDP ready on 9268');

      const targets = (await (await fetch('http://127.0.0.1:9268/json/list')).json()) as Array<{
        webSocketDebuggerUrl: string;
      }>;
      const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
      await new Promise((res, rej) => {
        ws.onopen = res;
        ws.onerror = rej;
      });
      let idSeq = 1;
      const pending = new Map<
        number,
        { res: (v: Record<string, unknown>) => void; rej: (e: Error) => void }
      >();
      ws.onmessage = (ev) => {
        const msg = JSON.parse(String(ev.data));
        if (msg.id && pending.has(msg.id)) {
          const entry = pending.get(msg.id)!;
          pending.delete(msg.id);
          if (msg.error) entry.rej(new Error(msg.error.message || 'CDP error'));
          else entry.res(msg.result);
        }
      };
      const sendCdp = (method: string, params: Record<string, unknown> = {}) =>
        new Promise<Record<string, unknown>>((res, rej) => {
          const id = idSeq++;
          pending.set(id, { res, rej });
          ws.send(JSON.stringify({ id, method, params }));
        });

      await sendCdp('Page.enable');
      await sendCdp('Runtime.enable');
      await sendCdp('Emulation.setDeviceMetricsOverride', { width: 559, height: 794, deviceScaleFactor: 1, mobile: false });
      await sendCdp('Emulation.setEmulatedMedia', { media: 'print' });

      const cases = [
        { classId: class4SciId, expectedHex: color4Sci, name: 'الرابع العلمي' },
        { classId: class5SciId, expectedHex: color5Sci, name: 'الخامس العلمي' },
        { classId: class6LitId, expectedHex: globalColor, name: 'السادس الأدبي (افتراضي عام)' },
      ];

      for (const c of cases) {
        const markup = renderToStaticMarkup(
          React.createElement(StudentGradeCard, {
            student: makeStudent(`st-${c.classId}`, c.classId, 'sec-a'),
            academicYearId: 'y1',
            academicYearName: '2026-2027',
            classId: c.classId,
            className: c.name,
            sectionId: 'sec-a',
            sectionName: 'أ',
            subjects: makeSubjects(c.classId),
            settings,
            paperSize: 'A5',
            orientation: 'portrait',
            templateConfig: customTemplate,
          })
        );
        const wrapped = `<div class="student-grade-card-print-root" dir="rtl" style="width:148mm;height:210mm;padding:0 3mm;box-sizing:border-box;display:flex;flex-direction:column;">${markup}</div>`;
        const dom = new JSDOM(`<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"></head><body>${wrapped}</body></html>`);
        (global as unknown as Record<string, unknown>).window = dom.window;
        (global as unknown as Record<string, unknown>).document = {
          querySelectorAll: (sel: string) => dom.window.document.querySelectorAll(sel),
          createElement: (tag: string) => dom.window.document.createElement(tag),
          styleSheets: [],
        };
        const rootEl = dom.window.document.querySelector('.student-grade-card-print-root') as HTMLElement;
        const rawHtml = buildIsolatedReportHtml(rootEl, false, 'A5');
        const finalHtml = sanitizeAndWrapPrintHtml(rawHtml, { landscape: false });
        const htmlFile = path.join(tmpDir, `${c.classId}.html`);
        fs.writeFileSync(htmlFile, finalHtml, 'utf8');

        await sendCdp('Page.navigate', { url: `file://${htmlFile}` });
        await new Promise((r) => setTimeout(r, 250));

        const evalRes = await sendCdp('Runtime.evaluate', {
          returnByValue: true,
          expression: `(() => {
            const tr = document.querySelector('thead tr');
            const ths = Array.from(document.querySelectorAll('thead th'));
            const tds = Array.from(document.querySelectorAll('tbody td'));
            return {
              trBg: getComputedStyle(tr).backgroundColor,
              thBgs: ths.map((th) => getComputedStyle(th).backgroundColor),
              tdBgs: tds.map((td) => getComputedStyle(td).backgroundColor),
            };
          })()`,
        });

        const res = (evalRes.result as { value: { trBg: string; thBgs: string[]; tdBgs: string[] } }).value;
        const expectedRgb = hexToRgb(c.expectedHex);
        assert.equal(res.trBg, expectedRgb, `${c.name}: thead tr must be ${expectedRgb}, got ${res.trBg}`);
        for (const bg of res.thBgs) {
          assert.equal(bg, expectedRgb, `${c.name}: every th must be ${expectedRgb}, got ${bg}`);
        }
        for (const bg of res.tdBgs) {
          assert.equal(bg, 'rgb(255, 255, 255)', `${c.name}: tbody td must remain white`);
        }

        const pdfRes = await sendCdp('Page.printToPDF', {
          paperWidth: 148 / 25.4,
          paperHeight: 210 / 25.4,
          marginTop: 0,
          marginBottom: 0,
          marginLeft: 0,
          marginRight: 0,
          printBackground: true,
          preferCSSPageSize: true,
        });
        const pdfBuf = Buffer.from(String(pdfRes.data || ''), 'base64');
        assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');
        assert.equal((pdfBuf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 1);
        console.log(`    [Chromium A5] ${c.name}: header=${res.trBg}, body=${res.tdBgs[0]}, PDF=${pdfBuf.length} bytes`);
      }

      ws.close();
    } finally {
      if (chrome.exitCode === null) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 2000);
          chrome.once('close', () => {
            clearTimeout(timer);
            resolve();
          });
          chrome.kill('SIGTERM');
        });
      }
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      } catch {}
    }
  });

  console.log(`\nResults: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exitCode = 1;
}

runTests();
