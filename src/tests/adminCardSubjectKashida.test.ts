import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import {
  findValidKashidaSlots,
  formatSubjectWithKashida,
  mmToPx,
  splitArabicGraphemes,
  TATWEEL_CHAR,
} from '../utils/arabicKashida';
import { DEFAULT_ADMIN_CARD_TEMPLATE } from '../constants/defaultAdminCardTemplate';
import { buildIsolatedReportHtml } from '../services/printService';
import type { AppSettings, Student, Subject } from '../types';

if (typeof (globalThis as Record<string, unknown>).requestAnimationFrame !== 'function') {
  (globalThis as Record<string, unknown>).requestAnimationFrame = (cb: FrameRequestCallback) =>
    setTimeout(() => cb(Date.now()), 0) as unknown as number;
}
if (typeof (globalThis as Record<string, unknown>).cancelAnimationFrame !== 'function') {
  (globalThis as Record<string, unknown>).cancelAnimationFrame = (id: number) =>
    clearTimeout(id as unknown as NodeJS.Timeout);
}
if (typeof (globalThis as Record<string, unknown>).localStorage === 'undefined') {
  const mem = new Map<string, string>();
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

const require = createRequire(import.meta.url);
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

const NON_CONNECTING_FORWARD = new Set([
  '\u0621', '\u0622', '\u0623', '\u0624', '\u0625', '\u0627',
  '\u0629', '\u062F', '\u0630', '\u0631', '\u0632', '\u0648', '\u0649', '\u0671',
]);

const ALEF_VARIANTS = new Set(['\u0622', '\u0623', '\u0625', '\u0627', '\u0671']);

function verifyValidTatweelPlacements(textWithTatweel: string) {
  const clusters = splitArabicGraphemes(textWithTatweel);
  for (let i = 0; i < clusters.length; i += 1) {
    if (clusters[i].base !== TATWEEL_CHAR) continue;
    // Find nearest non-tatweel base before and after
    let prev = i - 1;
    while (prev >= 0 && clusters[prev].base === TATWEEL_CHAR) prev -= 1;
    let next = i + 1;
    while (next < clusters.length && clusters[next].base === TATWEEL_CHAR) next += 1;

    assert.ok(prev >= 0 && next < clusters.length, `Tatweel must sit between two Arabic letters in "${textWithTatweel}"`);
    assert.ok(
      !NON_CONNECTING_FORWARD.has(clusters[prev].base),
      `Tatweel must NEVER follow non-connecting letter "${clusters[prev].base}" in "${textWithTatweel}"`
    );
    assert.ok(
      !(clusters[prev].base === '\u0644' && ALEF_VARIANTS.has(clusters[next].base)),
      `Tatweel must NEVER break Lam-Alef ligature in "${textWithTatweel}"`
    );
    assert.equal(clusters[prev].base !== ' ', true, 'Tatweel must not follow space');
    assert.equal(clusters[next].base !== ' ', true, 'Tatweel must not precede space');
  }
}

async function runTests() {
  console.log('\n=== Admin Grade Card Arabic Kashida Regression Suite ===\n');
  const { StudentCardCanvas } = await import('../components/Reports/StudentCardCanvas');

  const cellWidthMm = 26.7;
  const maxWidthPx = mmToPx(cellWidthMm) - 6; // ~95px inner width matching A4 Admin Card

  // 1. Short subjects stretch dynamically with Arabic Kashida close to inner cell width
  await test('1. Short Arabic subject names stretch with Tatweel close to inner cell width without overflowing', () => {
    const shortSubjects = ['الأحياء', 'الفيزياء', 'الكيمياء', 'الحاسوب', 'الرياضيات'];
    for (const subj of shortSubjects) {
      const res = formatSubjectWithKashida(subj, {
        maxWidthPx,
        fontFamilyCss: "'Times New Roman', serif",
        fontSizePt: 12,
        fontWeight: 800,
      });
      assert.equal(res.originalText, subj);
      assert.equal(res.appliedKashida, true, `Expected Kashida for short subject "${subj}"`);
      assert.equal(res.shouldWrap, false, `Short subject "${subj}" must NOT wrap`);
      assert.ok(res.tatweelCount > 0);
      assert.ok(res.displayWidthPx > res.naturalWidthPx);
      assert.ok(
        res.displayWidthPx >= maxWidthPx * 0.85,
        `Expected "${subj}" to approach inner cell width (${res.displayWidthPx.toFixed(1)} / ${maxWidthPx.toFixed(1)})`
      );
      assert.ok(res.displayWidthPx <= maxWidthPx, `"${subj}" must NEVER exceed inner cell width`);
      assert.equal(res.effectiveFontSizePt, 12);
      assert.equal(res.scaledDownToFit, false);
      const clean = res.segments.filter((s) => !s.isTatweel).map((s) => s.text).join('');
      assert.equal(clean, subj);
      verifyValidTatweelPlacements(res.displayText);
    }
  });

  // 2. Dynamic boundary: text strictly shorter than inner width stretches; text wider wraps with ZERO Kashida
  await test('2. Long subject names wider than cell width wrap naturally with ZERO Kashida and exact font size', () => {
    const wrappingSubjects = ['اللغة الإنكليزية', 'التربية الإسلامية'];
    for (const subj of wrappingSubjects) {
      const res = formatSubjectWithKashida(subj, {
        maxWidthPx,
        fontFamilyCss: "'Times New Roman', serif",
        fontSizePt: 12,
        fontWeight: 800,
      });
      assert.ok(
        res.naturalWidthPx > maxWidthPx,
        `Expected "${subj}" natural width (${res.naturalWidthPx.toFixed(1)}) > cell width (${maxWidthPx.toFixed(1)})`
      );
      assert.equal(res.appliedKashida, false, `Did NOT expect Kashida for "${subj}"`);
      assert.equal(res.shouldWrap, true, `Expected wrapping for "${subj}"`);
      assert.equal(res.tatweelCount, 0);
      assert.equal(res.displayText, subj);
      assert.equal(res.effectiveFontSizePt, 12);
      assert.equal(res.scaledDownToFit, false);
    }

    // Dynamic rule check on اللغة العربية (strictly follows measured original width vs cell width)
    const arabicRes = formatSubjectWithKashida('اللغة العربية', {
      maxWidthPx,
      fontFamilyCss: "'Times New Roman', serif",
      fontSizePt: 12,
      fontWeight: 800,
    });
    if (arabicRes.naturalWidthPx < maxWidthPx) {
      assert.equal(arabicRes.shouldWrap, false);
      assert.ok(arabicRes.displayWidthPx <= maxWidthPx);
      verifyValidTatweelPlacements(arabicRes.displayText);
    } else {
      assert.equal(arabicRes.shouldWrap, true);
      assert.equal(arabicRes.appliedKashida, false);
      assert.equal(arabicRes.tatweelCount, 0);
    }
    assert.equal(arabicRes.effectiveFontSizePt, 12);
  });

  // 3. Ultra-long subject name wraps cleanly with ZERO Kashida, exact font size, and zero ellipsis
  await test('3. Ultra-long subject name wraps cleanly with zero Kashida, unchanged font size, and zero ellipsis', () => {
    const ultraLong = 'التربية الإسلامية والقرآن الكريم';
    const res = formatSubjectWithKashida(ultraLong, {
      maxWidthPx,
      fontFamilyCss: "'Times New Roman', serif",
      fontSizePt: 12,
      fontWeight: 800,
    });
    assert.equal(res.appliedKashida, false);
    assert.equal(res.shouldWrap, true);
    assert.equal(res.tatweelCount, 0);
    assert.equal(res.scaledDownToFit, false);
    assert.equal(res.effectiveFontSizePt, 12);
    assert.ok(!res.displayText.includes('...'));
    assert.ok(!res.displayText.includes('…'));
    assert.equal(res.displayText, ultraLong);
  });

  // 4. Arabic diacritics (tashkeel) and Lam-Alef ligatures stay completely intact
  await test('4. Diacritics remain attached to base letters and Lam-Alef ligatures are never broken', () => {
    const lamAlefWord = 'الإسلام';
    const slots = findValidKashidaSlots(splitArabicGraphemes(lamAlefWord));
    for (const slot of slots) {
      const clusters = splitArabicGraphemes(lamAlefWord);
      assert.ok(
        !(clusters[slot.afterClusterIndex].base === '\u0644' && ALEF_VARIANTS.has(clusters[slot.afterClusterIndex + 1].base)),
        'Lam-Alef must never be split'
      );
    }

    const withDiacritics = 'الْعَرَبِيَّةُ';
    const res = formatSubjectWithKashida(withDiacritics, {
      maxWidthPx: 140,
      fontFamilyCss: "'Times New Roman', serif",
      fontSizePt: 12,
      fontWeight: 800,
    });
    // Removing tatweels must yield the exact original string with every diacritic intact
    assert.equal(res.displayText.replace(/\u0640/g, ''), withDiacritics);
    verifyValidTatweelPlacements(res.displayText);
    // Ensure no tatweel appears between a base letter and its mark
    assert.ok(!/[\u0640][\u064B-\u065F\u0670]/.test(res.displayText));
  });

  // 5. Isolation: regular Student Card (enableSubjectKashida=false) does NOT apply Kashida
  await test('5. Regular Reports Student Card remains completely unchanged when enableSubjectKashida is false', () => {
    const subjects: Subject[] = [
      { id: 's1', name: 'الفيزياء', classId: 'c1', maxScore: 100, passScore: 50, order: 1 } as Subject,
    ];
    const student: Student = {
      id: 'st1',
      name: 'أحمد علي',
      classId: 'c1',
      sectionId: 'sec1',
      academicYearId: 'y1',
      seatNumber: 1,
    } as Student;
    const settings: AppSettings = {
      schoolName: 'مدرسة تجريبية',
      directorName: 'المدير',
      numeralStyle: 'western',
    } as AppSettings;

    const regularMarkup = renderToStaticMarkup(
      React.createElement(StudentCardCanvas, {
        config: DEFAULT_ADMIN_CARD_TEMPLATE,
        student,
        subjects,
        settings,
        paperSize: 'A4',
        orientation: 'portrait',
        showResultRows: false,
        enableSubjectKashida: false,
      })
    );
    assert.ok(!regularMarkup.includes('admin-card-subject-kashida'));
    assert.ok(!regularMarkup.includes('data-kashida-applied'));
  });

  // 6. Real Headless Chromium test: dynamic Kashida vs automatic wrapping, print-width parity, DOMPurify & PDF
  await test('6. Real Headless Chromium verifies dynamic Kashida stretching, automatic wrapping, print-width parity, and A4 PDF', async () => {
    const chromeExecutable = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
    const subjects: Subject[] = [
      { id: 's1', name: 'الأحياء', classId: 'c1', maxScore: 100, passScore: 50, order: 1 } as Subject,
      { id: 's2', name: 'الفيزياء', classId: 'c1', maxScore: 100, passScore: 50, order: 2 } as Subject,
      { id: 's3', name: 'الكيمياء', classId: 'c1', maxScore: 100, passScore: 50, order: 3 } as Subject,
      { id: 's4', name: 'الرياضيات', classId: 'c1', maxScore: 100, passScore: 50, order: 4 } as Subject,
      { id: 's5', name: 'اللغة العربية', classId: 'c1', maxScore: 100, passScore: 50, order: 5 } as Subject,
      { id: 's6', name: 'اللغة الإنكليزية', classId: 'c1', maxScore: 100, passScore: 50, order: 6 } as Subject,
      { id: 's7', name: 'التربية الإسلامية', classId: 'c1', maxScore: 100, passScore: 50, order: 7 } as Subject,
      { id: 's8', name: 'التربية الإسلامية والقرآن الكريم', classId: 'c1', maxScore: 100, passScore: 50, order: 8 } as Subject,
    ];
    const student: Student = {
      id: 'st1',
      name: 'أحمد محمد علي',
      classId: 'c1',
      sectionId: 'sec1',
      academicYearId: 'y1',
      seatNumber: 1234,
    } as Student;
    const settings: AppSettings = {
      schoolName: 'مدرسة تجريبية',
      directorName: 'المدير',
      numeralStyle: 'western',
    } as AppSettings;

    const centeredTemplate = {
      ...DEFAULT_ADMIN_CARD_TEMPLATE,
      tableConfig: {
        ...DEFAULT_ADMIN_CARD_TEMPLATE.tableConfig,
        subjectTextAlign: 'center' as const,
        subjectSpacingEnabled: false,
      },
    };
    const previewMarkup = renderToStaticMarkup(
      React.createElement(StudentCardCanvas, {
        config: centeredTemplate,
        student,
        academicYearName: '2026-2027',
        classId: 'c1',
        className: 'الرابع العلمي',
        sectionName: 'أ',
        subjects,
        settings,
        paperSize: 'A4',
        orientation: 'portrait',
        showResultRows: true,
        enableSubjectKashida: true,
      })
    );

    assert.ok(previewMarkup.includes('admin-card-subject-kashida'), 'Preview markup must contain admin-card-subject-kashida');
    assert.ok(!previewMarkup.includes('kashida-tatweel'), 'Must NOT split Arabic words with inline tatweel spans');

    const wrappedCardHtml = `<div class="admin-grade-card-print-root" dir="rtl" style="width:210mm;height:297mm;padding:0 20mm;box-sizing:border-box;display:flex;flex-direction:column;">${previewMarkup}</div>`;
    const dom = new JSDOM(`<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"></head><body>${wrappedCardHtml}</body></html>`);
    (global as unknown as Record<string, unknown>).window = dom.window;
    (global as unknown as Record<string, unknown>).document = {
      querySelectorAll: (sel: string) => dom.window.document.querySelectorAll(sel),
      createElement: (tag: string) => dom.window.document.createElement(tag),
      styleSheets: [],
    };

    const rootEl = dom.window.document.querySelector('.admin-grade-card-print-root') as HTMLElement;
    const rawHtml = buildIsolatedReportHtml(rootEl, false, 'A4');
    const finalHtml = sanitizeAndWrapPrintHtml(rawHtml, { landscape: false });
    assert.ok(finalHtml.includes('admin-card-subject-kashida'), 'DOMPurify must preserve admin-card-subject-kashida');
    assert.ok(finalHtml.includes('white-space:nowrap'), 'DOMPurify must preserve white-space:nowrap for short subjects');
    assert.ok(finalHtml.includes('white-space:normal'), 'DOMPurify must preserve white-space:normal for wrapped subjects');
    assert.ok(finalHtml.includes('letter-spacing:0px'), 'DOMPurify must preserve letter-spacing:0px');

    if (!fs.existsSync(chromeExecutable)) {
      console.log('    (Skipped Headless Chromium binary check — executable not present)');
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-kashida-pdf-'));
    // Note: inject clean subject metadata in a separate probe copy? No — keep EXACT finalHtml for PDF parity!
    const htmlFile = path.join(tmpDir, 'admin_card.html');
    fs.writeFileSync(htmlFile, finalHtml, 'utf8');

    const chrome = spawn(
      chromeExecutable,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--remote-debugging-port=9265',
        `--user-data-dir=${path.join(tmpDir, 'profile')}`,
        'about:blank',
      ],
      { stdio: 'ignore' }
    );

    try {
      let ready = false;
      for (let i = 0; i < 40; i += 1) {
        try {
          if ((await fetch('http://127.0.0.1:9265/json/version')).ok) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok(ready, 'CDP must be ready');

      const targets = (await (await fetch('http://127.0.0.1:9265/json/list')).json()) as Array<{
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
        width: 643, // 170mm printable A4 width (210 - 20 - 20)
        height: 1123,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sendCdp('Emulation.setEmulatedMedia', { media: 'print' });
      await sendCdp('Page.navigate', { url: `file://${htmlFile}` });
      await new Promise((r) => setTimeout(r, 400));

      const evalRes = await sendCdp('Runtime.evaluate', {
        returnByValue: true,
        expression: `(() => {
          const rows = Array.from(document.querySelectorAll('tbody tr'));
          const cv = document.createElement('canvas');
          const ctx = cv.getContext('2d');
          return rows.slice(0, 8).map((tr) => {
            const td = tr.querySelector('td');
            const box = td.querySelector('.admin-card-subject-kashida');
            const range = document.createRange();
            range.selectNodeContents(box);
            const rects = Array.from(range.getClientRects());
            const textRect = range.getBoundingClientRect();
            const tdRect = td.getBoundingClientRect();
            const cs = getComputedStyle(box);
            const tdCs = getComputedStyle(td);
            const display = box.textContent;
            const original = td.getAttribute('data-original-subject');
            const wrapped = td.getAttribute('data-subject-wrapped') === 'true';
            const tatweelCount = (display.match(/\\u0640/g) || []).length;
            const childElementCount = box.children.length;
            ctx.font = tdCs.fontWeight + ' ' + tdCs.fontSize + ' ' + tdCs.fontFamily;
            const rawWidth = ctx.measureText(original).width;
            return {
              display,
              original,
              wrapped,
              tatweelCount,
              childElementCount,
              lineCount: Math.max(1, new Set(rects.map((r) => Math.round(r.top / 4))).size),
              rawWidth: Math.round(rawWidth * 10) / 10,
              spanWidth: Math.round(textRect.width * 10) / 10,
              spanHeight: Math.round(textRect.height * 10) / 10,
              tdWidth: Math.round(tdRect.width * 10) / 10,
              fontSizePx: parseFloat(tdCs.fontSize),
              fontWeight: tdCs.fontWeight,
              color: tdCs.color,
              whiteSpace: cs.whiteSpace,
              letterSpacing: cs.letterSpacing,
              wordSpacing: cs.wordSpacing,
              overflowLeft: tdRect.left - textRect.left,
              overflowRight: textRect.right - tdRect.right,
              centerDiffX: Math.abs((tdRect.left + tdRect.width / 2) - (textRect.left + textRect.width / 2)),
              centerDiffY: Math.abs((tdRect.top + tdRect.height / 2) - (textRect.top + textRect.height / 2)),
            };
          });
        })()`,
      });

      const metrics = (evalRes.result as { value: Array<Record<string, any>> }).value;
      assert.equal(metrics.length, 8);

      for (const m of metrics) {
        assert.equal(m.childElementCount, 0, `${m.original} must be ONE unbroken text node with zero inner spans`);
        assert.ok(m.letterSpacing === '0px' || m.letterSpacing === 'normal', `${m.original} must NEVER use letter-spacing (${m.letterSpacing})`);
        assert.ok(m.wordSpacing === '0px' || m.wordSpacing === 'normal', `${m.original} must NEVER stretch word-spacing (${m.wordSpacing})`);
        assert.equal(m.fontSizePx, 20, `${m.original} must preserve exact 15pt (20px) font size`);
        assert.equal(m.fontWeight, '800', `${m.original} must preserve exact font weight 800`);
        assert.equal(m.display.replace(/\u0640/g, ''), m.original, `Removing tatweel must reproduce exact original subject name "${m.original}"`);
        assert.ok(!m.display.includes('...') && !m.display.includes('…'), `${m.original} must never contain ellipsis`);
        assert.ok(m.centerDiffY <= 3.0, `${m.original} must stay vertically centered (diff=${m.centerDiffY})`);
        verifyValidTatweelPlacements(m.display);
      }

      // Short subjects (الأحياء, الفيزياء, الكيمياء, الرياضيات) stretch with Kashida on 1 line near cell width
      for (const shortName of ['الأحياء', 'الفيزياء', 'الكيمياء', 'الرياضيات']) {
        const m = metrics.find((x) => x.original === shortName);
        assert.ok(m, `Missing row for ${shortName}`);
        assert.equal(m.wrapped, false, `${shortName} must NOT wrap`);
        assert.equal(m.whiteSpace, 'nowrap', `${shortName} must use white-space: nowrap`);
        assert.ok(m.tatweelCount > 0, `Expected Kashida for ${shortName}`);
        assert.ok(m.spanWidth > m.rawWidth + 4, `Expected real rendered width growth for ${shortName} (${m.spanWidth} vs ${m.rawWidth})`);
        assert.ok(m.spanWidth <= m.tdWidth, `${shortName} must fit inside cell (${m.spanWidth} vs ${m.tdWidth})`);
        assert.ok(m.overflowLeft <= 0.5 && m.overflowRight <= 0.5, `${shortName} must NOT overflow cell (L=${m.overflowLeft}, R=${m.overflowRight})`);
        assert.ok(m.centerDiffX <= 2.5, `${shortName} must stay horizontally centered (diff=${m.centerDiffX})`);
      }

      // Long subjects wider than cell wrap naturally to 2+ lines with ZERO Kashida
      for (const longName of ['اللغة الإنكليزية', 'التربية الإسلامية', 'التربية الإسلامية والقرآن الكريم']) {
        const m = metrics.find((x) => x.original === longName);
        assert.ok(m, `Missing row for ${longName}`);
        assert.equal(m.tatweelCount, 0, `Expected ZERO Kashida for ${longName}`);
        assert.equal(m.wrapped, true, `Expected data-subject-wrapped="true" for ${longName}`);
        assert.equal(m.whiteSpace, 'normal', `Expected white-space: normal for ${longName}`);
        assert.ok(m.lineCount >= 2 || m.spanHeight > m.fontSizePx * 1.6, `Expected "${longName}" to wrap onto 2+ lines (lines=${m.lineCount}, height=${m.spanHeight})`);
      }

      // Generate real A4 PDF
      const pdfRes = await sendCdp('Page.printToPDF', {
        paperWidth: 210 / 25.4,
        paperHeight: 297 / 25.4,
        marginTop: 0,
        marginBottom: 0,
        marginLeft: 0,
        marginRight: 0,
        printBackground: true,
        preferCSSPageSize: true,
      });
      const pdfBuf = Buffer.from(String(pdfRes.data || ''), 'base64');
      const pageCount = (pdfBuf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
      assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');
      assert.equal(pageCount, 1);

      console.log('    Real Chromium print-layout measurements:');
      for (const m of metrics) {
        console.log(
          `      - "${m.original}" => "${m.display}" | wrap=${m.wrapped} | lines=${m.lineCount} | tatweels=${m.tatweelCount} | raw=${m.rawWidth}px -> rendered=${m.spanWidth}px / cell=${m.tdWidth}px | h=${m.spanHeight}px | fs=${m.fontSizePx}px`
        );
      }
      console.log(`    Real A4 PDF verified: ${pdfBuf.length} bytes, ${pageCount} page`);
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
      } catch {
        // Ignore residual Chromium lock file cleanup on slow filesystems
      }
    }
  });

  // 7. Real Headless Chromium verification of subjectTextAlign (right / center / left) x spacing (off / before / after) x short & long wrapped subjects
  await test('7. Real Headless Chromium verifies right/center/left alignment for short, wrapped, and spaced subject cells (preview, print HTML, and A4 PDF)', async () => {
    const chromeExecutable = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
    if (!fs.existsSync(chromeExecutable)) {
      console.log('    (Skipped Headless Chromium alignment check — executable not present)');
      return;
    }

    const subjects: Subject[] = [
      { id: 's1', name: 'الأحياء', classId: 'c1', maxScore: 100, passScore: 50, order: 1 } as Subject,
      { id: 's2', name: 'الرياضيات', classId: 'c1', maxScore: 100, passScore: 50, order: 2 } as Subject,
      { id: 's3', name: 'اللغة الإنكليزية', classId: 'c1', maxScore: 100, passScore: 50, order: 3 } as Subject,
      { id: 's4', name: 'التربية الإسلامية والقرآن الكريم', classId: 'c1', maxScore: 100, passScore: 50, order: 4 } as Subject,
    ];
    const student: Student = {
      id: 'st1',
      name: 'أحمد محمد علي',
      classId: 'c1',
      sectionId: 'sec1',
      academicYearId: 'y1',
      seatNumber: 1234,
    } as Student;
    const settings: AppSettings = {
      schoolName: 'مدرسة تجريبية',
      directorName: 'المدير',
      numeralStyle: 'western',
    } as AppSettings;

    const scenarios: Array<{
      label: string;
      align: 'right' | 'center' | 'left';
      spacingEnabled: boolean;
      spacingMode: 'before' | 'after';
      spacingCm: number;
    }> = [
      { label: 'right-no-spacing', align: 'right', spacingEnabled: false, spacingMode: 'after', spacingCm: 0.2 },
      { label: 'center-no-spacing', align: 'center', spacingEnabled: false, spacingMode: 'after', spacingCm: 0.2 },
      { label: 'left-no-spacing', align: 'left', spacingEnabled: false, spacingMode: 'after', spacingCm: 0.2 },
      { label: 'right-spacing-before-0.3', align: 'right', spacingEnabled: true, spacingMode: 'before', spacingCm: 0.3 },
      { label: 'left-spacing-after-0.3', align: 'left', spacingEnabled: true, spacingMode: 'after', spacingCm: 0.3 },
      { label: 'center-spacing-before-0.3', align: 'center', spacingEnabled: true, spacingMode: 'before', spacingCm: 0.3 },
      { label: 'center-spacing-after-0.3', align: 'center', spacingEnabled: true, spacingMode: 'after', spacingCm: 0.3 },
    ];

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-align-pdf-'));
    const chrome = spawn(
      chromeExecutable,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--remote-debugging-port=9266',
        `--user-data-dir=${path.join(tmpDir, 'profile')}`,
        'about:blank',
      ],
      { stdio: 'ignore' }
    );

    try {
      let ready = false;
      for (let i = 0; i < 40; i += 1) {
        try {
          if ((await fetch('http://127.0.0.1:9266/json/version')).ok) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok(ready, 'CDP must be ready on port 9266');

      const targets = (await (await fetch('http://127.0.0.1:9266/json/list')).json()) as Array<{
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
        width: 643,
        height: 1123,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sendCdp('Emulation.setEmulatedMedia', { media: 'print' });

      // Measure scenarios for BOTH Kashida enabled (Admin Card) and disabled (non-Kashida fallback)
      for (const enableKashida of [true, false]) {
        for (const sc of scenarios) {
          if (!enableKashida && sc.spacingEnabled) continue; // spacing applies to Admin Kashida cells
          const cfg = {
            ...DEFAULT_ADMIN_CARD_TEMPLATE,
            tableConfig: {
              ...DEFAULT_ADMIN_CARD_TEMPLATE.tableConfig,
              subjectTextAlign: sc.align,
              subjectSpacingEnabled: sc.spacingEnabled,
              subjectSpacingMode: sc.spacingMode,
              subjectSpacingCm: sc.spacingCm,
            },
          };

          const previewMarkup = renderToStaticMarkup(
            React.createElement(StudentCardCanvas, {
              config: cfg,
              student,
              academicYearName: '2026-2027',
              classId: 'c1',
              className: 'الرابع العلمي',
              sectionName: 'أ',
              subjects,
              settings,
              paperSize: 'A4',
              orientation: 'portrait',
              showResultRows: true,
              enableSubjectKashida: enableKashida,
            })
          );

          const wrappedCardHtml = `<div class="admin-grade-card-print-root" dir="rtl" style="width:210mm;height:297mm;padding:0 20mm;box-sizing:border-box;display:flex;flex-direction:column;">${previewMarkup}</div>`;
          const dom = new JSDOM(`<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"></head><body>${wrappedCardHtml}</body></html>`);
          (global as unknown as Record<string, unknown>).window = dom.window;
          (global as unknown as Record<string, unknown>).document = {
            querySelectorAll: (sel: string) => dom.window.document.querySelectorAll(sel),
            createElement: (tag: string) => dom.window.document.createElement(tag),
            styleSheets: [],
          };

          const rootEl = dom.window.document.querySelector('.admin-grade-card-print-root') as HTMLElement;
          const rawHtml = buildIsolatedReportHtml(rootEl, false, 'A4');
          const finalHtml = sanitizeAndWrapPrintHtml(rawHtml, { landscape: false });
          const htmlFile = path.join(tmpDir, `${enableKashida ? 'k' : 'n'}_${sc.label}.html`);
          fs.writeFileSync(htmlFile, finalHtml, 'utf8');

          await sendCdp('Page.navigate', { url: `file://${htmlFile}` });
          await new Promise((r) => setTimeout(r, 250));

          const evalRes = await sendCdp('Runtime.evaluate', {
            returnByValue: true,
            expression: `(() => {
              const rows = Array.from(document.querySelectorAll('tbody tr')).slice(0, 4);
              return rows.map((tr) => {
                const td = tr.querySelector('td');
                const box = td.querySelector('div');
                const range = document.createRange();
                range.selectNodeContents(box);
                const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0.5 && r.height > 0.5);
                const textRect = range.getBoundingClientRect();
                const tdRect = td.getBoundingClientRect();
                const tdCs = getComputedStyle(td);
                const boxCs = getComputedStyle(box);
                const padL = parseFloat(tdCs.paddingLeft) + parseFloat(tdCs.borderLeftWidth) + parseFloat(boxCs.paddingLeft);
                const padR = parseFloat(tdCs.paddingRight) + parseFloat(tdCs.borderRightWidth) + parseFloat(boxCs.paddingRight);
                const contentLeft = tdRect.left + padL;
                const contentRight = tdRect.right - padR;
                // Group rects into visual lines
                const lineGroups = [];
                for (const r of rects) {
                  const found = lineGroups.find((g) => Math.abs(g.top - r.top) < 4);
                  if (found) {
                    found.left = Math.min(found.left, r.left);
                    found.right = Math.max(found.right, r.right);
                  } else {
                    lineGroups.push({ top: r.top, left: r.left, right: r.right });
                  }
                }
                const lines = lineGroups.map((g) => ({
                  gapLeft: Math.round((g.left - contentLeft) * 100) / 100,
                  gapRight: Math.round((contentRight - g.right) * 100) / 100,
                  centerDiff: Math.round(Math.abs(((contentLeft + contentRight) / 2) - ((g.left + g.right) / 2)) * 100) / 100,
                  width: Math.round((g.right - g.left) * 100) / 100,
                }));
                return {
                  text: box.textContent,
                  tdTextAlign: tdCs.textAlign,
                  boxTextAlign: boxCs.textAlign,
                  boxDisplay: boxCs.display,
                  boxPadLeft: Math.round(parseFloat(boxCs.paddingLeft) * 10) / 10,
                  boxPadRight: Math.round(parseFloat(boxCs.paddingRight) * 10) / 10,
                  boxWidth: Math.round(box.getBoundingClientRect().width * 10) / 10,
                  tdWidth: Math.round(tdRect.width * 10) / 10,
                  contentWidth: Math.round((contentRight - contentLeft) * 10) / 10,
                  overflowLeft: Math.round((tdRect.left - textRect.left) * 100) / 100,
                  overflowRight: Math.round((textRect.right - tdRect.right) * 100) / 100,
                  gapFromTdLeft: Math.round((textRect.left - tdRect.left) * 100) / 100,
                  gapFromTdRight: Math.round((tdRect.right - textRect.right) * 100) / 100,
                  lines,
                };
              });
            })()`,
          });

          const rows = (evalRes.result as { value: Array<Record<string, any>> }).value;
          assert.equal(rows.length, 4, `${sc.label} (kashida=${enableKashida}) must inspect 4 subject rows`);

          const expectedPadPx = sc.spacingEnabled ? (sc.spacingCm * 10 * 96) / 25.4 : 0;

          for (const row of rows) {
            assert.equal(row.tdTextAlign, sc.align, `${sc.label} (kashida=${enableKashida}): td textAlign must be "${sc.align}"`);
            assert.equal(row.boxTextAlign, sc.align, `${sc.label} (kashida=${enableKashida}): box textAlign must be "${sc.align}"`);
            assert.equal(row.boxDisplay, 'block', `${sc.label} (kashida=${enableKashida}): box must be display:block to avoid RTL flex inversion`);
            assert.ok(row.overflowLeft <= 0.5 && row.overflowRight <= 0.5, `${sc.label} "${row.text}" must NOT overflow cell (L=${row.overflowLeft}, R=${row.overflowRight})`);

            if (enableKashida && sc.spacingEnabled) {
              if (sc.spacingMode === 'before') {
                assert.ok(Math.abs(row.boxPadRight - expectedPadPx) <= 1.2, `${sc.label}: expected paddingRight ~${expectedPadPx.toFixed(1)}px, got ${row.boxPadRight}px`);
                assert.equal(row.boxPadLeft, 0, `${sc.label}: paddingLeft must be 0 in before mode`);
              } else {
                assert.ok(Math.abs(row.boxPadLeft - expectedPadPx) <= 1.2, `${sc.label}: expected paddingLeft ~${expectedPadPx.toFixed(1)}px, got ${row.boxPadLeft}px`);
                assert.equal(row.boxPadRight, 0, `${sc.label}: paddingRight must be 0 in after mode`);
              }
            }

            // Verify every single visual line aligns physically to right / center / left of the content box
            for (const ln of row.lines) {
              if (sc.align === 'right') {
                assert.ok(
                  ln.gapRight <= 3.0,
                  `${sc.label} (kashida=${enableKashida}) "${row.text}" line must flush RIGHT (gapRight=${ln.gapRight}, gapLeft=${ln.gapLeft})`
                );
              } else if (sc.align === 'left') {
                assert.ok(
                  ln.gapLeft <= 3.0,
                  `${sc.label} (kashida=${enableKashida}) "${row.text}" line must flush LEFT (gapLeft=${ln.gapLeft}, gapRight=${ln.gapRight})`
                );
              } else {
                assert.ok(
                  ln.centerDiff <= 2.5,
                  `${sc.label} (kashida=${enableKashida}) "${row.text}" line must be CENTERED (centerDiff=${ln.centerDiff}, gapLeft=${ln.gapLeft}, gapRight=${ln.gapRight})`
                );
              }
            }
          }

          // Check A4 PDF generation on right-spacing-before-0.3 to guarantee PDF parity
          if (enableKashida && sc.label === 'right-spacing-before-0.3') {
            const pdfRes = await sendCdp('Page.printToPDF', {
              paperWidth: 210 / 25.4,
              paperHeight: 297 / 25.4,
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

          if (enableKashida) {
            const summary = rows.map((r) => `${r.text.replace(/\u0640/g, '')}:[gapTdR=${r.gapFromTdRight},gapTdL=${r.gapFromTdLeft},lines=${r.lines.length}]`).join(' | ');
            console.log(`    [Kashida ${sc.label}] ${summary}`);
          } else {
            const summary = rows.map((r) => `${r.text}:[gapTdR=${r.gapFromTdRight},gapTdL=${r.gapFromTdLeft}]`).join(' | ');
            console.log(`    [Plain   ${sc.label}] ${summary}`);
          }
        }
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
