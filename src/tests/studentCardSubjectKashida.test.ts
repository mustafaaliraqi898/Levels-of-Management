import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { splitArabicGraphemes, TATWEEL_CHAR } from '../utils/arabicKashida';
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
const { sanitizeAndWrapPrintHtml } = require('../../electron/print-sanitizer.cjs');

const NON_CONNECTING_FORWARD = new Set([
  '\u0621', '\u0622', '\u0623', '\u0624', '\u0625', '\u0627',
  '\u0629', '\u062F', '\u0630', '\u0631', '\u0632', '\u0648', '\u0649', '\u0671',
]);
const ALEF_VARIANTS = new Set(['\u0622', '\u0623', '\u0625', '\u0627', '\u0671']);

function verifyValidTatweelPlacements(textWithTatweel: string) {
  const clusters = splitArabicGraphemes(textWithTatweel);
  for (let i = 0; i < clusters.length; i += 1) {
    if (clusters[i].base !== TATWEEL_CHAR) continue;
    let prev = i - 1;
    while (prev >= 0 && clusters[prev].base === TATWEEL_CHAR) prev -= 1;
    let next = i + 1;
    while (next < clusters.length && clusters[next].base === TATWEEL_CHAR) next += 1;
    assert.ok(prev >= 0 && next < clusters.length, `Tatweel must sit between two Arabic letters in "${textWithTatweel}"`);
    assert.ok(!NON_CONNECTING_FORWARD.has(clusters[prev].base), `Invalid tatweel after "${clusters[prev].base}"`);
    assert.ok(
      !(clusters[prev].base === '\u0644' && ALEF_VARIANTS.has(clusters[next].base)),
      'Tatweel must never break Lam-Alef'
    );
  }
}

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

async function runTests() {
  console.log('\n=== Individual Student Grade Card Arabic Kashida Test Suite ===\n');
  const { StudentGradeCard } = await import('../components/Reports/StudentGradeCard');
  const { LocalStorageEngine } = await import('../services/storage');

  const subjects: Subject[] = [
    { id: 's1', name: 'الأحياء', classId: 'c1', maxScore: 100, passScore: 50, order: 1 } as Subject,
    { id: 's2', name: 'الفيزياء', classId: 'c1', maxScore: 100, passScore: 50, order: 2 } as Subject,
    { id: 's3', name: 'الكيمياء', classId: 'c1', maxScore: 100, passScore: 50, order: 3 } as Subject,
    { id: 's4', name: 'الرياضيات', classId: 'c1', maxScore: 100, passScore: 50, order: 4 } as Subject,
    { id: 's5', name: 'اللغة الإنكليزية', classId: 'c1', maxScore: 100, passScore: 50, order: 5 } as Subject,
  ];
  const student: Student = {
    id: 'st1',
    name: 'أحمد محمد علي',
    classId: 'c1',
    sectionId: 'sec1',
    academicYearId: 'y1',
    seatNumber: 12,
  } as Student;
  const settings: AppSettings = {
    schoolName: 'مدرسة تجريبية',
    directorName: 'المدير',
    numeralStyle: 'western',
  } as AppSettings;

  const baseProps = {
    student,
    academicYearId: 'y1',
    academicYearName: '2026-2027',
    classId: 'c1',
    className: 'الرابع العلمي',
    sectionId: 'sec1',
    sectionName: 'أ',
    subjects,
    settings,
    paperSize: 'A5' as const,
    orientation: 'portrait' as const,
  };

  // 1. Default template has Kashida disabled
  await test('1. Default Student Grade Card keeps Kashida disabled and renders exact original subject names', () => {
    assert.ok(!DEFAULT_STUDENT_CARD_TEMPLATE.tableConfig?.subjectKashidaEnabled);

    const html = renderToStaticMarkup(
      React.createElement(StudentGradeCard, {
        ...baseProps,
        templateConfig: DEFAULT_STUDENT_CARD_TEMPLATE,
      })
    );
    assert.ok(!html.includes('admin-card-subject-kashida'), 'Default Student Card must NOT enable Kashida');
    assert.ok(!html.includes('data-kashida-applied'), 'Default Student Card must NOT apply Kashida');
    assert.ok(!html.includes(TATWEEL_CHAR) || !html.includes('data-original-subject'), 'No Kashida tatweel applied on subject cells');
    for (const s of subjects) {
      assert.ok(html.includes(s.name), `Expected exact original subject name "${s.name}"`);
    }
  });

  // 2. Explicitly disabled behaves identically to default
  await test('2. Explicit subjectKashidaEnabled=false matches default rendering verbatim', () => {
    const disabledCfg: StudentCardTemplateConfig = {
      ...DEFAULT_STUDENT_CARD_TEMPLATE,
      tableConfig: {
        ...DEFAULT_STUDENT_CARD_TEMPLATE.tableConfig,
        subjectKashidaEnabled: false,
      },
    };
    const defaultHtml = renderToStaticMarkup(
      React.createElement(StudentGradeCard, {
        ...baseProps,
        templateConfig: DEFAULT_STUDENT_CARD_TEMPLATE,
      })
    );
    const disabledHtml = renderToStaticMarkup(
      React.createElement(StudentGradeCard, {
        ...baseProps,
        templateConfig: disabledCfg,
      })
    );
    assert.equal(disabledHtml, defaultHtml, 'Disabled Kashida output must be 100% identical to default');
  });

  // 3. Enabled applies Arabic Kashida validly without mutating source subjects or adding spacing
  await test('3. subjectKashidaEnabled=true applies valid Arabic Kashida without mutating subjects, fonts, alignment, or adding spacing', () => {
    const enabledCfg: StudentCardTemplateConfig = {
      ...DEFAULT_STUDENT_CARD_TEMPLATE,
      tableConfig: {
        ...DEFAULT_STUDENT_CARD_TEMPLATE.tableConfig,
        subjectKashidaEnabled: true,
      },
    };
    const origNames = subjects.map((s) => s.name);
    const html = renderToStaticMarkup(
      React.createElement(StudentGradeCard, {
        ...baseProps,
        templateConfig: enabledCfg,
      })
    );
    // Original subject objects untouched
    assert.deepEqual(subjects.map((s) => s.name), origNames);

    assert.ok(html.includes('admin-card-subject-kashida'), 'Enabled Student Card must render Kashida cells');
    assert.ok(html.includes('data-kashida-applied="true"'), 'Short subject names must apply Kashida');
    assert.ok(html.includes('letter-spacing:0px'), 'Must NOT use letter-spacing');

    const dom = new JSDOM(`<!DOCTYPE html><html dir="rtl"><body>${html}</body></html>`);
    const tds = Array.from(dom.window.document.querySelectorAll('td[data-original-subject]'));
    assert.equal(tds.length, subjects.length, 'Every subject cell must carry data-original-subject');

    const defaultAlign = DEFAULT_STUDENT_CARD_TEMPLATE.tableConfig?.subjectTextAlign || 'right';
    for (const td of tds) {
      const orig = td.getAttribute('data-original-subject') || '';
      const box = td.querySelector('.admin-card-subject-kashida') as HTMLElement;
      assert.ok(box, `Missing Kashida box for ${orig}`);
      assert.equal(box.textContent?.replace(/\u0640/g, ''), orig, 'Stripping tatweels must yield exact original name');
      verifyValidTatweelPlacements(box.textContent || '');
      assert.equal((td as HTMLElement).style.textAlign, defaultAlign, 'Must preserve existing subjectTextAlign');
      assert.equal(box.style.textAlign, defaultAlign, 'Inner box must preserve existing subjectTextAlign');
      assert.equal(box.style.paddingRight, '', 'No before spacing padding');
      assert.equal(box.style.paddingLeft, '', 'No after spacing padding');
      assert.equal(box.style.marginRight, '', 'No before spacing margin');
      assert.equal(box.style.marginLeft, '', 'No after spacing margin');
    }
  });

  // 4. Persistence & strict isolation from Admin Card template
  await test('4. Persistence saves/reloads subjectKashidaEnabled independently without touching Admin Card template', async () => {
    globalThis.localStorage.clear();
    const engine = new LocalStorageEngine();

    const adminBefore = JSON.parse(JSON.stringify(engine.getAdminCardTemplate()));
    const studentInitial = engine.getStudentCardTemplate();
    assert.ok(!studentInitial.tableConfig?.subjectKashidaEnabled);

    const enabledCfg: StudentCardTemplateConfig = {
      ...studentInitial,
      tableConfig: {
        ...studentInitial.tableConfig,
        subjectKashidaEnabled: true,
      },
    };
    const saveRes = await engine.saveStudentCardTemplate(enabledCfg);
    assert.equal(saveRes.success, true);

    const reloaded = new LocalStorageEngine().getStudentCardTemplate();
    assert.equal(reloaded.tableConfig?.subjectKashidaEnabled, true, 'Enabled flag must persist across reload');

    const adminAfter = new LocalStorageEngine().getAdminCardTemplate();
    assert.deepEqual(adminAfter, adminBefore, 'Admin Card template must remain 100% untouched');
    assert.ok(!('subjectKashidaEnabled' in (DEFAULT_ADMIN_CARD_TEMPLATE.tableConfig || {})), 'DEFAULT_ADMIN_CARD_TEMPLATE must stay clean');

    // Disable again
    await new LocalStorageEngine().saveStudentCardTemplate({
      ...reloaded,
      tableConfig: {
        ...reloaded.tableConfig,
        subjectKashidaEnabled: false,
      },
    });
    assert.equal(new LocalStorageEngine().getStudentCardTemplate().tableConfig?.subjectKashidaEnabled, false);

    // Reset restores disabled default
    const resetRes = await new LocalStorageEngine().resetStudentCardTemplate();
    assert.ok(!resetRes.tableConfig?.subjectKashidaEnabled);
  });

  // 5. UI & wiring assertions (only Kashida checkbox added — no spacing controls added)
  await test('5. Designer checkbox wiring & ReportsView single/batch print forwarding verified', () => {
    const designerSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/Reports/StudentCardDesigner.tsx'),
      'utf-8'
    );
    assert.ok(designerSrc.includes('تفعيل الكشيدة لأسماء المواد'), 'Checkbox label must exist in StudentCardDesigner');
    assert.ok(designerSrc.includes('subjectKashidaEnabled'), 'Designer must bind to subjectKashidaEnabled');
    assert.ok(
      designerSrc.includes('enableSubjectKashida={config.tableConfig?.subjectKashidaEnabled === true}'),
      'Designer preview canvas must receive enableSubjectKashida'
    );
    assert.ok(!designerSrc.includes('subjectSpacingEnabled'), 'Must NOT add spacing controls to StudentCardDesigner');
    assert.ok(!designerSrc.includes('subjectSpacingMode'), 'Must NOT add spacing mode controls to StudentCardDesigner');
    assert.ok(!designerSrc.includes('subjectSpacingCm'), 'Must NOT add spacing cm controls to StudentCardDesigner');

    const reportsSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/Reports/ReportsView.tsx'),
      'utf-8'
    );
    const kashidaPassMatches = reportsSrc.match(/enableSubjectKashida=/g) || [];
    assert.equal(kashidaPassMatches.length, 2, 'Both single and batch StudentGradeCard render sites in ReportsView must forward enableSubjectKashida');
  });

  // 6. Real Headless Chromium print HTML & A5 PDF verification (OFF vs ON)
  await test('6. Real Headless Chromium verifies OFF/ON parity across preview, DOMPurify print HTML, and A5 PDF', async () => {
    const chromeExecutable = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
    if (!fs.existsSync(chromeExecutable)) {
      console.log('    (Skipped Headless Chromium check — binary not found)');
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'student-kashida-a5-'));
    const chrome = spawn(
      chromeExecutable,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--remote-debugging-port=9267',
        `--user-data-dir=${path.join(tmpDir, 'profile')}`,
        'about:blank',
      ],
      { stdio: 'ignore' }
    );

    try {
      let ready = false;
      for (let i = 0; i < 40; i += 1) {
        try {
          if ((await fetch('http://127.0.0.1:9267/json/version')).ok) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok(ready, 'CDP must be ready on port 9267');

      const targets = (await (await fetch('http://127.0.0.1:9267/json/list')).json()) as Array<{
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
      await sendCdp('Emulation.setDeviceMetricsOverride', {
        width: 559, // A5 portrait 148mm
        height: 794, // A5 portrait 210mm
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sendCdp('Emulation.setEmulatedMedia', { media: 'print' });

      const widths: Record<string, { off: number; on: number }> = {};

      for (const enabled of [false, true]) {
        const cfg: StudentCardTemplateConfig = {
          ...DEFAULT_STUDENT_CARD_TEMPLATE,
          tableConfig: {
            ...DEFAULT_STUDENT_CARD_TEMPLATE.tableConfig,
            subjectKashidaEnabled: enabled,
          },
        };
        const cardMarkup = renderToStaticMarkup(
          React.createElement(StudentGradeCard, { ...baseProps, templateConfig: cfg })
        );
        const wrapped = `<div class="student-grade-card-print-root" dir="rtl" style="width:148mm;height:210mm;padding:0 3mm;box-sizing:border-box;display:flex;flex-direction:column;">${cardMarkup}</div>`;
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
        const htmlFile = path.join(tmpDir, `student_card_${enabled ? 'on' : 'off'}.html`);
        fs.writeFileSync(htmlFile, finalHtml, 'utf8');

        await sendCdp('Page.navigate', { url: `file://${htmlFile}` });
        await new Promise((r) => setTimeout(r, 300));

        const evalRes = await sendCdp('Runtime.evaluate', {
          returnByValue: true,
          expression: `(() => {
            return Array.from(document.querySelectorAll('tbody tr')).map((tr) => {
              const td = tr.querySelector('td');
              const box = td.querySelector('div');
              const range = document.createRange();
              range.selectNodeContents(box);
              const textRect = range.getBoundingClientRect();
              const tdRect = td.getBoundingClientRect();
              const cs = getComputedStyle(box);
              const tdCs = getComputedStyle(td);
              return {
                text: box.textContent,
                orig: td.getAttribute('data-original-subject'),
                tatweels: (box.textContent.match(/\\u0640/g) || []).length,
                spanWidth: Math.round(textRect.width * 10) / 10,
                tdWidth: Math.round(tdRect.width * 10) / 10,
                fontSize: tdCs.fontSize,
                fontWeight: tdCs.fontWeight,
                textAlign: cs.textAlign,
                letterSpacing: cs.letterSpacing,
                padLeft: parseFloat(cs.paddingLeft),
                padRight: parseFloat(cs.paddingRight),
                overflowL: tdRect.left - textRect.left,
                overflowR: textRect.right - tdRect.right,
              };
            });
          })()`,
        });

        const rows = (evalRes.result as { value: Array<Record<string, any>> }).value;
        assert.equal(rows.length, subjects.length);

        for (let i = 0; i < rows.length; i += 1) {
          const r = rows[i];
          const expectedOrig = subjects[i].name;
          widths[expectedOrig] = widths[expectedOrig] || { off: 0, on: 0 };
          assert.equal(r.padLeft, 0);
          assert.equal(r.padRight, 0);
          assert.ok(r.letterSpacing === '0px' || r.letterSpacing === 'normal');
          assert.ok(r.overflowL <= 0.5 && r.overflowR <= 0.5, `${expectedOrig} overflowed (L=${r.overflowL}, R=${r.overflowR})`);
          if (!enabled) {
            assert.equal(r.tatweels, 0, `${expectedOrig} must have ZERO tatweel when disabled`);
            assert.equal(r.text, expectedOrig);
            widths[expectedOrig].off = r.spanWidth;
          } else {
            assert.equal(r.text.replace(/\u0640/g, ''), expectedOrig);
            verifyValidTatweelPlacements(r.text);
            widths[expectedOrig].on = r.spanWidth;
          }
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
      }

      // Confirm short subjects physically widened with Kashida
      for (const shortName of ['الأحياء', 'الفيزياء', 'الكيمياء']) {
        assert.ok(
          widths[shortName].on > widths[shortName].off + 4,
          `Expected "${shortName}" to visibly widen with Kashida (${widths[shortName].off} -> ${widths[shortName].on})`
        );
      }

      console.log('    A5 Student Card OFF -> ON widths:', JSON.stringify(widths));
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
