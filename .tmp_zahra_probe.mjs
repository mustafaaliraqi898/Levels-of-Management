import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const fontsDir = '/app/applet/public/fonts';
const zahraBoldB64 = fs.readFileSync(path.join(fontsDir, 'ArbFONTS-18617-zahra.arabic.bold.otf')).toString('base64');
const zahraRegB64 = fs.readFileSync(path.join(fontsDir, 'ArbFONTS-18618-zahra.arabic.otf')).toString('base64');

const html = `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>
@font-face { font-family: 'ZahraTest'; src: url('data:font/opentype;base64,${zahraRegB64}') format('opentype'); font-weight: 400; font-style: normal; }
@font-face { font-family: 'ZahraTest'; src: url('data:font/opentype;base64,${zahraBoldB64}') format('opentype'); font-weight: 700; font-style: normal; }
body { background: #fff; color: #000; padding: 16px; }
table { border-collapse: collapse; width: 700px; }
td { border: 1px solid #111; padding: 10px 12px; }
td.lbl { font-family: monospace; font-size: 13px; direction: ltr; text-align: left; width: 250px; }
td.s { font-size: 26px; text-align: center; white-space: nowrap; }
span.t { user-select: none; -webkit-user-select: none; }
</style></head><body><table>
<tr><td class="lbl">Zahra 700 plain (1 per slot)</td><td class="s" style="font-family:'ZahraTest';font-weight:700">الـفـيـزيـاء</td></tr>
<tr><td class="lbl">Zahra 700 plain (multi)</td><td class="s" style="font-family:'ZahraTest';font-weight:700">الـفــيــزيــاء</td></tr>
<tr><td class="lbl">Zahra 700 span-wrapped</td><td class="s" style="font-family:'ZahraTest';font-weight:700">ال<span class="t">ـ</span>ف<span class="t">ــ</span>ي<span class="t">ــ</span>زي<span class="t">ــ</span>اء</td></tr>
<tr><td class="lbl">Zahra 800 plain (multi)</td><td class="s" style="font-family:'ZahraTest';font-weight:800">الـفــيــزيــاء</td></tr>
<tr><td class="lbl">Zahra 800 للأحياء</td><td class="s" style="font-family:'ZahraTest';font-weight:800">الأحـــيـــاء</td></tr>
<tr><td class="lbl">Zahra 800 للكيمياء</td><td class="s" style="font-family:'ZahraTest';font-weight:800">الـكــيــمــيــاء</td></tr>
<tr><td class="lbl">Zahra 800 الحاسوب</td><td class="s" style="font-family:'ZahraTest';font-weight:800">الــحــاســـوب</td></tr>
<tr><td class="lbl">Zahra 800 الرياضيات</td><td class="s" style="font-family:'ZahraTest';font-weight:800">الـريــاضــيــات</td></tr>
<tr><td class="lbl">Zahra 800 العربية (none)</td><td class="s" style="font-family:'ZahraTest';font-weight:800">اللغة العربية</td></tr>
<tr><td class="lbl">Times 800 plain</td><td class="s" style="font-family:'Times New Roman', serif;font-weight:800">الـفــيــزيــاء</td></tr>
<tr><td class="lbl">Times 800 no-tatweel</td><td class="s" style="font-family:'Times New Roman', serif;font-weight:800">الفيزياء</td></tr>
<tr><td class="lbl">Zahra 800 تشكيل</td><td class="s" style="font-family:'ZahraTest';font-weight:800">الْعَرَبِــيَّــةُ</td></tr>
<tr><td class="lbl">Zahra 800 لا ligature</td><td class="s" style="font-family:'ZahraTest';font-weight:800">الإســلامــيــة</td></tr>
</table></body></html>`;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zp-'));
const hp = path.join(tmpDir, 'z.html');
fs.writeFileSync(hp, html, 'utf8');

const chrome = spawn('/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=800,900', '--device-scale-factor=2',
  '--remote-debugging-port=9273', `--user-data-dir=${path.join(tmpDir, 'p')}`, 'about:blank'
], { stdio: 'ignore' });
try {
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch('http://127.0.0.1:9273/json/version')).ok) break; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  const targets = await (await fetch('http://127.0.0.1:9273/json/list')).json();
  const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 1; const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(String(e.data)); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };
  const send = (method, params={}) => new Promise(res => { pending.set(id, res); ws.send(JSON.stringify({id: id++, method, params})); });
  await send('Page.enable');
  await send('Page.navigate', { url: `file://${hp}` });
  await new Promise(r => setTimeout(r, 500));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('/app/applet/.tmp_zahra_probe.png', Buffer.from(shot.data, 'base64'));
  ws.close();
} finally {
  chrome.kill('SIGTERM');
  setTimeout(() => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {} }, 500);
}
