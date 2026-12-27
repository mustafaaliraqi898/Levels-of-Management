import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { buildIsolatedReportHtml } from '../services/printService';
import {
  applyParagraphStyleToRange,
  applyStyleToRange,
  collectElementFonts,
  compactRichLines,
  composeTextDecoration,
  diffAndSyncPlainText,
  ensureRichLines,
  extractRichSlice,
  getStyleAtSelection,
  hasRichFormatting,
  mergeAvailableRichTextFonts,
  normalizeHexColor,
  plainTextToRichLines,
  replaceRangeWithRichSlice,
  replaceTextRange,
  resolveRichLinesForDisplay,
  richLinesToPlainText,
  sanitizeFontFamily,
  sanitizeRichTextLines,
} from '../utils/studentCardRichText';
import { StudentCardRichTextDisplay } from '../components/Reports/StudentCardRichTextEditor';
import type { StudentCardElement, StudentCardRichLine } from '../types';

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

function makeBaseElement(overrides: Partial<StudentCardElement> = {}): StudentCardElement {
  return {
    id: 'txt-test-1',
    type: 'text',
    zone: 'header',
    x: 10,
    y: 5,
    width: 80,
    height: 15,
    zIndex: 2,
    visible: true,
    opacity: 1,
    text: 'اسم الطالب: أحمد محمد علي\nالصف: الرابع العلمي\nالدرجة النهائية: 85',
    fontFamily: 'Cairo',
    fontSize: 10,
    fontWeight: '400',
    fontColor: '#000000',
    textAlign: 'right',
    verticalAlign: 'middle',
    direction: 'rtl',
    lineHeight: 1.4,
    letterSpacing: 0,
    ...overrides,
  };
}

async function runAllTests() {
  console.log('\n=== Student Card Rich Text Editor Regression Suite ===\n');

  // 1. Different font on a single word
  await test('1. Apply different font on a single word without affecting the rest', () => {
    const el = makeBaseElement({ text: 'اسم الطالب: أحمد محمد علي' });
    let lines = ensureRichLines(el);
    const word = 'أحمد';
    const start = el.text!.indexOf(word);
    const end = start + word.length;
    lines = applyStyleToRange(lines, start, end, { fontFamily: 'Almarai' });

    assert.equal(richLinesToPlainText(lines), el.text);
    assert.equal(lines[0].runs.length, 3);
    assert.equal(lines[0].runs[0].text, 'اسم الطالب: ');
    assert.equal(lines[0].runs[0].style?.fontFamily, undefined);
    assert.equal(lines[0].runs[1].text, 'أحمد');
    assert.equal(lines[0].runs[1].style?.fontFamily, 'Almarai');
    assert.equal(lines[0].runs[2].text, ' محمد علي');
    assert.equal(lines[0].runs[2].style?.fontFamily, undefined);
  });

  // 2. Different font on a sentence
  await test('2. Apply different font on a full sentence (multi-word selection)', () => {
    const el = makeBaseElement();
    let lines = ensureRichLines(el);
    const phrase = 'الرابع العلمي';
    const plain = richLinesToPlainText(lines);
    const start = plain.indexOf(phrase);
    lines = applyStyleToRange(lines, start, start + phrase.length, {
      fontFamily: 'Zahra Arabic',
    });

    assert.equal(lines[0].runs.every((r) => !r.style?.fontFamily), true);
    const targetRun = lines[1].runs.find((r) => r.text === 'الرابع العلمي');
    assert.ok(targetRun);
    assert.equal(targetRun.style?.fontFamily, 'Zahra Arabic');
    assert.equal(lines[2].runs.every((r) => !r.style?.fontFamily), true);
  });

  // 3. Different size on a number
  await test('3. Apply different font size on a number (e.g. 85 -> 18pt)', () => {
    const el = makeBaseElement();
    let lines = ensureRichLines(el);
    const plain = richLinesToPlainText(lines);
    const start = plain.indexOf('85');
    lines = applyStyleToRange(lines, start, start + 2, { fontSize: 18 });

    const numRun = lines[2].runs.find((r) => r.text === '85');
    assert.ok(numRun);
    assert.equal(numRun.style?.fontSize, 18);
    assert.equal(lines[2].runs[0].text, 'الدرجة النهائية: ');
    assert.equal(lines[2].runs[0].style?.fontSize, undefined);

    // Also test formatting part of a number (e.g. only '5' in '85')
    lines = applyStyleToRange(lines, start + 1, start + 2, { fontSize: 22 });
    const part8 = lines[2].runs.find((r) => r.text === '8');
    const part5 = lines[2].runs.find((r) => r.text === '5');
    assert.equal(part8?.style?.fontSize, 18);
    assert.equal(part5?.style?.fontSize, 22);
  });

  // 4. Different color on a selected part (including HEX normalization)
  await test('4. Apply different HEX color on a selected part', () => {
    assert.equal(normalizeHexColor('#c5a15a'), '#C5A15A');
    assert.equal(normalizeHexColor('f00'), '#FF0000');
    assert.equal(normalizeHexColor('javascript:alert(1)'), undefined);
    assert.equal(normalizeHexColor('red;background:url(x)'), undefined);

    const el = makeBaseElement();
    let lines = ensureRichLines(el);
    const plain = richLinesToPlainText(lines);
    const start = plain.indexOf('85');
    lines = applyStyleToRange(lines, start, start + 2, { fontColor: '#991b1b' });

    const numRun = lines[2].runs.find((r) => r.text === '85');
    assert.equal(numRun?.style?.fontColor, '#991B1B');
  });

  // 5. Bold / Italic / Underline / Strikethrough on one part without affecting the rest
  await test('5. Apply Bold, Italic, Underline, and Strikethrough independently', () => {
    const el = makeBaseElement({ text: 'الاسم: علي حسن' });
    let lines = ensureRichLines(el);
    lines = applyStyleToRange(lines, 0, 6, { fontWeight: '700' }); // 'الاسم:'
    lines = applyStyleToRange(lines, 7, 10, {
      fontStyle: 'italic',
      textDecoration: composeTextDecoration(true, false),
    }); // 'علي'
    lines = applyStyleToRange(lines, 11, 14, {
      textDecoration: composeTextDecoration(false, true),
    }); // 'حسن'

    assert.equal(lines[0].runs[0].text, 'الاسم:');
    assert.equal(lines[0].runs[0].style?.fontWeight, '700');
    assert.equal(lines[0].runs[0].style?.fontStyle, undefined);

    const aliRun = lines[0].runs.find((r) => r.text === 'علي');
    assert.equal(aliRun?.style?.fontStyle, 'italic');
    assert.equal(aliRun?.style?.textDecoration, 'underline');
    assert.equal(aliRun?.style?.fontWeight, undefined);

    const hassanRun = lines[0].runs.find((r) => r.text === 'حسن');
    assert.equal(hassanRun?.style?.textDecoration, 'line-through');
  });

  // 6. Preserve other runs when editing one part (inline & sidebar diff sync)
  await test('6. Preserve formatting of untouched runs when editing one part', () => {
    const el = makeBaseElement({ text: 'اسم الطالب: أحمد\nالدرجة: 85' });
    let lines = ensureRichLines(el);
    const plain = richLinesToPlainText(lines);
    const ahmedStart = plain.indexOf('أحمد');
    const scoreStart = plain.indexOf('85');
    lines = applyStyleToRange(lines, ahmedStart, ahmedStart + 4, {
      fontFamily: 'Almarai',
      fontWeight: '700',
      fontColor: '#1E3A8A',
    });
    lines = applyStyleToRange(lines, scoreStart, scoreStart + 2, {
      fontSize: 18,
      fontColor: '#991B1B',
    });

    // Replace '85' with '98' via sidebar plain-text diff sync
    const nextPlain = 'اسم الطالب: أحمد\nالدرجة: 98';
    const synced = diffAndSyncPlainText(lines, nextPlain);
    assert.equal(richLinesToPlainText(synced), nextPlain);

    const ahmedRun = synced[0].runs.find((r) => r.text === 'أحمد');
    assert.equal(ahmedRun?.style?.fontFamily, 'Almarai');
    assert.equal(ahmedRun?.style?.fontWeight, '700');
    assert.equal(ahmedRun?.style?.fontColor, '#1E3A8A');

    const newScoreRun = synced[1].runs.find((r) => r.text === '98');
    assert.equal(newScoreRun?.style?.fontSize, 18);
    assert.equal(newScoreRun?.style?.fontColor, '#991B1B');
  });

  // 7. Typing after a formatted run continues formatting properly
  await test('7. Typing right after a formatted run continues its formatting', () => {
    let lines = plainTextToRichLines('الدرجة: 85');
    lines = applyStyleToRange(lines, 8, 10, {
      fontSize: 16,
      fontColor: '#065F46',
      fontWeight: '700',
    });

    // Type ' من 100' right after '85'
    const typed = replaceTextRange(lines, 10, 10, ' من 100');
    assert.equal(richLinesToPlainText(typed.lines), 'الدرجة: 85 من 100');
    const tailRun = typed.lines[0].runs.find((r) => r.text === '85 من 100');
    assert.ok(tailRun);
    assert.equal(tailRun.style?.fontSize, 16);
    assert.equal(tailRun.style?.fontColor, '#065F46');
    assert.equal(tailRun.style?.fontWeight, '700');

    // Selection style readout at caret confirms active style
    const readout = getStyleAtSelection(typed.lines, typed.nextCaret, typed.nextCaret, makeBaseElement());
    assert.equal(readout.fontSize, 16);
    assert.equal(readout.fontColor, '#065F46');
    assert.equal(readout.isBold, true);
  });

  // 8. Deleting text without corrupting remaining formats
  await test('8. Deleting text (including across lines) preserves remaining formats', () => {
    let lines = plainTextToRichLines('عنوان\nأحمد علي');
    lines = applyStyleToRange(lines, 0, 5, { fontColor: '#1E3A8A', fontWeight: '700' });
    const aliStart = richLinesToPlainText(lines).indexOf('علي');
    lines = applyStyleToRange(lines, aliStart, aliStart + 3, {
      fontFamily: 'Zahra Arabic Bold',
      fontSize: 15,
    });

    // Delete 'أحمد '
    const ahmedStart = richLinesToPlainText(lines).indexOf('أحمد ');
    const afterDelete = replaceTextRange(lines, ahmedStart, ahmedStart + 5, '');
    assert.equal(richLinesToPlainText(afterDelete.lines), 'عنوان\nعلي');
    assert.equal(afterDelete.lines[0].runs[0].style?.fontColor, '#1E3A8A');
    assert.equal(afterDelete.lines[1].runs[0].text, 'علي');
    assert.equal(afterDelete.lines[1].runs[0].style?.fontFamily, 'Zahra Arabic Bold');
    assert.equal(afterDelete.lines[1].runs[0].style?.fontSize, 15);
  });

  // 9. Copy and paste inside the editor (structured slice + plain fallback)
  await test('9. Copy and paste preserves run styles inside editor without HTML', () => {
    let lines = plainTextToRichLines('الأول: أحمد\nالثاني: ');
    const ahmedStart = richLinesToPlainText(lines).indexOf('أحمد');
    lines = applyStyleToRange(lines, ahmedStart, ahmedStart + 4, {
      fontFamily: 'Almarai',
      fontColor: '#991B1B',
      fontWeight: '700',
    });

    const copied = extractRichSlice(lines, ahmedStart, ahmedStart + 4);
    assert.equal(richLinesToPlainText(copied), 'أحمد');
    assert.equal(copied[0].runs[0].style?.fontColor, '#991B1B');

    const pastePos = richLinesToPlainText(lines).length;
    const pasted = replaceRangeWithRichSlice(lines, pastePos, pastePos, copied);
    assert.equal(richLinesToPlainText(pasted.lines), 'الأول: أحمد\nالثاني: أحمد');
    const pastedRun = pasted.lines[1].runs.find((r) => r.text === 'أحمد');
    assert.equal(pastedRun?.style?.fontFamily, 'Almarai');
    assert.equal(pastedRun?.style?.fontColor, '#991B1B');
    assert.equal(pastedRun?.style?.fontWeight, '700');
  });

  // 10. Save & reload roundtrip (JSON serialization + sanitization) + legacy compatibility
  await test('10. Save and reload formatting JSON roundtrip and legacy compatibility', () => {
    const el = makeBaseElement();
    let lines = ensureRichLines(el);
    lines = applyStyleToRange(lines, 0, 11, { fontWeight: '700', fontColor: '#1E3A8A' });
    lines = applyParagraphStyleToRange(lines, 26, 30, { align: 'center', direction: 'rtl' });

    const saved = JSON.stringify({
      ...el,
      text: richLinesToPlainText(lines),
      richText: compactRichLines(lines),
    });
    const reloaded: StudentCardElement = JSON.parse(saved);

    assert.equal(hasRichFormatting(reloaded), true);
    const clean = sanitizeRichTextLines(reloaded.richText);
    assert.ok(clean);
    assert.equal(clean[0].runs[0].style?.fontColor, '#1E3A8A');
    assert.equal(clean[1].align, 'center');
    assert.equal(collectElementFonts(reloaded).includes('Cairo'), true);

    // Legacy element with NO richText field stays completely compatible
    const legacy = makeBaseElement({ richText: undefined, text: 'نص قديم\nسطر ثاني' });
    assert.equal(hasRichFormatting(legacy), false);
    const legacyLines = ensureRichLines(legacy);
    assert.equal(richLinesToPlainText(legacyLines), 'نص قديم\nسطر ثاني');
    assert.equal(compactRichLines(legacyLines), undefined);
  });

  // 11. Identical formatting in preview (SSR markup + inline styles + dynamic tokens)
  await test('11. Identical formatting in preview markup & dynamic tokens preserved', () => {
    let lines = plainTextToRichLines('الطالب: {{studentName}}\nالدرجة: 85');
    lines = applyStyleToRange(lines, 8, 23, {
      fontFamily: 'Almarai',
      fontColor: '#1E3A8A',
      fontWeight: '700',
    });
    const scoreStart = richLinesToPlainText(lines).indexOf('85');
    lines = applyStyleToRange(lines, scoreStart, scoreStart + 2, {
      fontSize: 18,
      fontColor: '#991B1B',
    });

    const el = makeBaseElement({ text: richLinesToPlainText(lines), richText: lines });
    const resolved = resolveRichLinesForDisplay(
      lines,
      (t) => t.replace('{{studentName}}', 'أحمد محمد علي'),
      (t) => t
    );
    const html = renderToStaticMarkup(
      React.createElement(StudentCardRichTextDisplay, { lines: resolved, element: el })
    );

    assert.ok(html.includes('أحمد محمد علي'));
    assert.ok(html.includes('Almarai'));
    assert.ok(html.includes('#1E3A8A'));
    assert.ok(html.includes('18pt'));
    assert.ok(html.includes('#991B1B'));
    assert.ok(!html.includes('<script'));
  });

  // 12. Identical formatting after DOMPurify (electron/print-sanitizer.cjs) for PDF export
  await test('12. DOMPurify preserves all rich-text inline styles and blocks XSS payloads', () => {
    // Also verify sanitization rejects malicious strings in fontFamily / color / unknown tags
    assert.equal(sanitizeFontFamily('Cairo; background:url(javascript:1)'), 'Cairo backgroundurljavascript1');
    const maliciousLines: unknown = [
      {
        align: 'center',
        direction: 'rtl',
        runs: [
          {
            text: '<img src=x onerror=alert(1)>',
            style: {
              fontFamily: 'Almarai',
              fontSize: 14,
              fontWeight: '700',
              fontStyle: 'italic',
              textDecoration: 'underline line-through',
              fontColor: '#991B1B',
            },
          },
          {
            text: 'ok',
            style: {
              fontColor: 'red;position:fixed',
              fontSize: 9999,
            },
          },
        ],
      },
    ];
    const cleanLines = sanitizeRichTextLines(maliciousLines) as StudentCardRichLine[];
    assert.equal(cleanLines[0].runs[1].style?.fontColor, undefined);
    assert.equal(cleanLines[0].runs[1].style?.fontSize, 72); // clamped

    const el = makeBaseElement({ richText: cleanLines });
    const rawHtml = renderToStaticMarkup(
      React.createElement(StudentCardRichTextDisplay, { lines: cleanLines, element: el })
    );
    const wrapped = sanitizeAndWrapPrintHtml(rawHtml, { landscape: false });

    assert.ok(wrapped.includes('font-family:'));
    assert.ok(wrapped.includes('Almarai'));
    assert.ok(wrapped.includes('font-size:14pt'));
    assert.ok(wrapped.includes('font-weight:700'));
    assert.ok(wrapped.includes('font-style:italic'));
    assert.ok(wrapped.includes('underline line-through'));
    assert.ok(wrapped.includes('text-align:center'));
    assert.ok(wrapped.includes('dir="rtl"'));
    // Escaped literal text inside <span>, ZERO live <img> element
    assert.ok(!wrapped.includes('<img'));
    assert.ok(wrapped.includes('&lt;img src=x onerror=alert(1)&gt;'));

    // Even if raw untrusted HTML were ever passed directly to DOMPurify, onerror is stripped
    const rawSanitized = sanitizeAndWrapPrintHtml(
      '<div><img src=x onerror=alert(1)><span>safe</span></div>',
      { landscape: false }
    );
    assert.ok(!rawSanitized.includes('onerror'));
  });

  // 13. Mixed Arabic, numbers, and English text with RTL/LTR per line
  await test('13. Mixed Arabic, numbers, and English text preserves runs & direction', () => {
    const mixed = 'النتيجة: Math 98.5 / 100 — ممتاز\nGrade: A+ (2026)';
    let lines = plainTextToRichLines(mixed);
    const mathStart = mixed.indexOf('Math');
    lines = applyStyleToRange(lines, mathStart, mathStart + 4, {
      fontFamily: 'Cairo',
      fontWeight: '700',
      fontColor: '#1E3A8A',
    });
    const scoreStart = mixed.indexOf('98.5');
    lines = applyStyleToRange(lines, scoreStart, scoreStart + 4, {
      fontSize: 16,
      fontColor: '#065F46',
    });
    const line2Start = mixed.indexOf('Grade:');
    lines = applyParagraphStyleToRange(lines, line2Start, line2Start + 5, {
      align: 'left',
      direction: 'ltr',
    });

    assert.equal(lines[0].direction, undefined); // inherits RTL
    assert.equal(lines[1].direction, 'ltr');
    assert.equal(lines[1].align, 'left');
    assert.equal(lines[0].runs.find((r) => r.text === 'Math')?.style?.fontColor, '#1E3A8A');
    assert.equal(lines[0].runs.find((r) => r.text === '98.5')?.style?.fontSize, 16);

    const fonts = mergeAvailableRichTextFonts(['Cairo', 'Arial', 'Tahoma']);
    assert.ok(fonts.includes('Zahra Arabic'));
    assert.ok(fonts.includes('Almarai'));
    assert.ok(fonts.includes('Cairo'));
    assert.ok(fonts.includes('Arial'));
    // Deduplicated case-insensitively
    assert.equal(
      fonts.filter((f) => f.toLowerCase() === 'cairo').length,
      1
    );
  });

  // 14. Real Headless Chromium PDF & Almarai font link integration test
  await test('14. Real Headless Chromium renders per-run styles & Almarai link into valid A5 PDF', async () => {
    const chromeExecutable = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
    const text = 'اسم الطالب: أحمد محمد علي\nالدرجة النهائية: 85\nGrade: B A+ (2026)';
    let lines = plainTextToRichLines(text);
    lines = applyStyleToRange(lines, text.indexOf('اسم الطالب:'), text.indexOf('اسم الطالب:') + 11, {
      fontWeight: '700',
      fontColor: '#1E3A8A',
    });
    lines = applyStyleToRange(lines, text.indexOf('أحمد'), text.indexOf('أحمد') + 4, {
      fontFamily: 'Almarai',
      fontSize: 14,
      fontWeight: '700',
      fontColor: '#991B1B',
    });
    lines = applyStyleToRange(lines, text.indexOf('85'), text.indexOf('85') + 2, {
      fontSize: 18,
      fontWeight: '700',
      fontColor: '#065F46',
      textDecoration: 'underline',
    });
    lines = applyStyleToRange(lines, text.indexOf('B'), text.indexOf('B') + 1, {
      fontStyle: 'italic',
      textDecoration: 'line-through',
    });
    lines = applyParagraphStyleToRange(lines, text.indexOf('Grade:'), text.indexOf('Grade:') + 5, {
      align: 'left',
      direction: 'ltr',
    });

    const el = makeBaseElement({ text: richLinesToPlainText(lines), richText: lines });
    const innerMarkup = renderToStaticMarkup(
      React.createElement(StudentCardRichTextDisplay, { lines, element: el })
    );
    const cardMarkup =
      '<div class="student-grade-card-sheet" dir="rtl" data-paper-size="A5" data-orientation="portrait" data-margin-top-mm="0" data-margin-right-mm="0" data-margin-bottom-mm="0" data-margin-left-mm="0" style="width:148mm;height:210mm;position:relative;background:#fff;">' +
      '<div style="position:absolute;left:10%;top:10%;width:80%;height:30%;font-family:Cairo,sans-serif;font-size:10pt;color:#000;">' +
      innerMarkup +
      '</div></div>';

    const dom = new JSDOM(`<!DOCTYPE html><html><head></head><body>${cardMarkup}</body></html>`);
    (global as unknown as Record<string, unknown>).window = dom.window;
    (global as unknown as Record<string, unknown>).document = {
      querySelectorAll: (sel: string) => dom.window.document.querySelectorAll(sel),
      createElement: (tag: string) => dom.window.document.createElement(tag),
      styleSheets: [],
    };

    const sheetEl = dom.window.document.querySelector('.student-grade-card-sheet') as HTMLElement;
    const rawHtml = buildIsolatedReportHtml(sheetEl, false, 'A5');
    assert.ok(rawHtml.includes('family=Almarai'), 'Expected Almarai font link in isolated head');
    const finalHtml = sanitizeAndWrapPrintHtml(rawHtml, { landscape: false });
    assert.ok(finalHtml.includes('family=Almarai'), 'Expected Almarai font link after DOMPurify');

    if (!fs.existsSync(chromeExecutable)) {
      console.log('    (Skipped Headless Chromium binary check — executable not present)');
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-pdf-test-'));
    const htmlFile = path.join(tmpDir, 'card.html');
    fs.writeFileSync(htmlFile, finalHtml, 'utf8');

    const chrome = spawn(
      chromeExecutable,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--remote-debugging-port=9251',
        `--user-data-dir=${path.join(tmpDir, 'profile')}`,
        'about:blank',
      ],
      { stdio: 'ignore' }
    );

    try {
      let ready = false;
      for (let i = 0; i < 40; i += 1) {
        try {
          const r = await fetch('http://127.0.0.1:9251/json/version');
          if (r.ok) {
            ready = true;
            break;
          }
        } catch {
          // retry
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok(ready, 'Headless Chromium CDP endpoint must start');

      const targets = (await (
        await fetch('http://127.0.0.1:9251/json/list')
      ).json()) as Array<{ webSocketDebuggerUrl: string }>;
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
      await sendCdp('Page.navigate', { url: `file://${htmlFile}` });
      await new Promise((r) => setTimeout(r, 350));

      const evalRes = await sendCdp('Runtime.evaluate', {
        expression: `Array.from(document.querySelectorAll('span')).map((s) => {
          const cs = getComputedStyle(s);
          return {
            text: s.textContent,
            ff: cs.fontFamily,
            fs: cs.fontSize,
            fw: cs.fontWeight,
            fst: cs.fontStyle,
            td: cs.textDecorationLine,
            color: cs.color,
            dir: s.parentElement && s.parentElement.getAttribute('dir'),
            ta: cs.textAlign,
          };
        })`,
        returnByValue: true,
      });

      const spans = ((evalRes.result as { value: Array<Record<string, string>> }).value) || [];
      const ahmed = spans.find((s) => s.text === 'أحمد');
      const score = spans.find((s) => s.text === '85');
      const bRun = spans.find((s) => s.text === 'B');
      assert.ok(ahmed && ahmed.ff.includes('Almarai') && ahmed.fw === '700' && ahmed.color === 'rgb(153, 27, 27)');
      assert.ok(score && parseFloat(score.fs) >= 23 && score.td.includes('underline') && score.color === 'rgb(6, 95, 70)');
      assert.ok(bRun && bRun.fst === 'italic' && bRun.td.includes('line-through') && bRun.dir === 'ltr' && bRun.ta === 'left');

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
      const pageCount = (pdfBuf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
      assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');
      assert.equal(pageCount, 1);
      console.log(`    (Real A5 PDF verified: ${pdfBuf.length} bytes, ${pageCount} page, computed per-run styles match)`);
      ws.close();
    } finally {
      chrome.kill('SIGTERM');
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  console.log(`\nResults: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

runAllTests();
