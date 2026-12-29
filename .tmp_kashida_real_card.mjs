import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

if (!globalThis.requestAnimationFrame) globalThis.requestAnimationFrame = cb => setTimeout(() => cb(Date.now()), 0);
if (!globalThis.cancelAnimationFrame) globalThis.cancelAnimationFrame = id => clearTimeout(id);
if (!globalThis.localStorage) {
  const m = new Map();
  globalThis.localStorage = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), clear: () => m.clear(), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } };
}

const require = createRequire(import.meta.url);
const { sanitizeAndWrapPrintHtml } = require('/app/applet/electron/print-sanitizer.cjs');

const { StudentCardCanvas } = await import('/app/applet/src/components/Reports/StudentCardCanvas.tsx');
const { DEFAULT_ADMIN_CARD_TEMPLATE } = await import('/app/applet/src/constants/defaultAdminCardTemplate.ts');
const { buildIsolatedReportHtml } = await import('/app/applet/src/services/printService.ts');

const subjects = [
  { id: 's1', name: 'الأحياء', classId: 'c1', maxScore: 100, passScore: 50, order: 1 },
  { id: 's2', name: 'الفيزياء', classId: 'c1', maxScore: 100, passScore: 50, order: 2 },
  { id: 's3', name: 'الكيمياء', classId: 'c1', maxScore: 100, passScore: 50, order: 3 },
  { id: 's4', name: 'الحاسوب', classId: 'c1', maxScore: 100, passScore: 50, order: 4 },
  { id: 's5', name: 'الرياضيات', classId: 'c1', maxScore: 100, passScore: 50, order: 5 },
  { id: 's6', name: 'اللغة العربية', classId: 'c1', maxScore: 100, passScore: 50, order: 6 },
  { id: 's7', name: 'اللغة الإنكليزية', classId: 'c1', maxScore: 100, passScore: 50, order: 7 },
  { id: 's8', name: 'التربية الإسلامية', classId: 'c1', maxScore: 100, passScore: 50, order: 8 },
];
const student = { id: 'st1', name: 'أحمد محمد علي', classId: 'c1', sectionId: 'sec1', academicYearId: 'y1', seatNumber: 12 };
const settings = { schoolName: 'مدرسة تجريبية', directorName: 'المدير', numeralStyle: 'western' };

const markup = renderToStaticMarkup(React.createElement(StudentCardCanvas, {
  config: DEFAULT_ADMIN_CARD_TEMPLATE,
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
}));

// Also print the exact HTML of the first 8 subject cells!
const domTmp = new JSDOM(markup);
domTmp.window.document.querySelectorAll('tbody tr').forEach((tr, i) => {
  if (i < 8) {
    console.log(`ROW ${i}:`, tr.querySelector('td').outerHTML);
  }
});

const wrapped = `<div class="admin-grade-card-print-root" dir="rtl" style="width:210mm;height:297mm;padding:0 20mm;box-sizing:border-box;display:flex;flex-direction:column;">${markup}</div>`;
const dom = new JSDOM(`<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"></head><body>${wrapped}</body></html>`);
global.window = dom.window;
global.document = { querySelectorAll: s => dom.window.document.querySelectorAll(s), createElement: t => dom.window.document.createElement(t), styleSheets: [] };

const rootEl = dom.window.document.querySelector('.admin-grade-card-print-root');
const rawHtml = buildIsolatedReportHtml(rootEl, false, 'A4');
const finalHtml = sanitizeAndWrapPrintHtml(rawHtml, { landscape: false });

// Check what happened to kashida spans inside finalHtml!
const domFinal = new JSDOM(finalHtml);
domFinal.window.document.querySelectorAll('tbody tr').forEach((tr, i) => {
  if (i < 8) {
    console.log(`FINAL ${i}:`, tr.querySelector('td').innerHTML);
  }
});

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'krc-'));
const htmlPath = path.join(tmpDir, 'card.html');
fs.writeFileSync(htmlPath, finalHtml, 'utf8');

const chrome = spawn('/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=900,1200',
  '--device-scale-factor=2',
  '--remote-debugging-port=9272', `--user-data-dir=${path.join(tmpDir, 'p')}`, 'about:blank'
], { stdio: 'ignore' });

try {
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch('http://127.0.0.1:9272/json/version')).ok) break; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  const targets = await (await fetch('http://127.0.0.1:9272/json/list')).json();
  const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 1; const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(String(e.data)); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };
  const send = (method, params={}) => new Promise(res => { pending.set(id, res); ws.send(JSON.stringify({id: id++, method, params})); });
  await send('Page.enable');
  await send('Page.navigate', { url: `file://${htmlPath}` });
  await new Promise(r => setTimeout(r, 500));

  const tblRect = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const tds = Array.from(document.querySelectorAll('tbody tr td:first-child'));
      const first = tds[0].getBoundingClientRect();
      const last = tds[7].getBoundingClientRect();
      const cs = getComputedStyle(tds[0]);
      const span = tds[0].querySelector('span');
      const tat = tds[0].querySelector('.kashida-tatweel');
      return {
        clip: { x: Math.max(0, first.left - 20), y: Math.max(0, first.top - 10), width: first.width + 40, height: (last.bottom - first.top) + 20, scale: 3 },
        tdStyle: { fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, letterSpacing: cs.letterSpacing, wordSpacing: cs.wordSpacing, textAlign: cs.textAlign, direction: cs.direction },
        tatStyle: tat ? { display: getComputedStyle(tat).display, fontFamily: getComputedStyle(tat).fontFamily, letterSpacing: getComputedStyle(tat).letterSpacing } : null,
        spanDisplay: span ? getComputedStyle(span).display : null,
      };
    })()`
  });
  console.log('COMPUTED:', JSON.stringify(tblRect.result.value, null, 2));
  const shot = await send('Page.captureScreenshot', { format: 'png', clip: tblRect.result.value.clip });
  fs.writeFileSync('/app/applet/.tmp_kashida_real.png', Buffer.from(shot.data, 'base64'));
  ws.close();
} finally {
  chrome.kill('SIGTERM');
  setTimeout(() => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {} }, 500);
}
