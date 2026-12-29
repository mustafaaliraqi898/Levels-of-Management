import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const fontsDir = '/app/applet/public/fonts';
const zahraBoldB64 = fs.readFileSync(path.join(fontsDir, 'ArbFONTS-18617-zahra.arabic.bold.otf')).toString('base64');
const zahraRegB64 = fs.readFileSync(path.join(fontsDir, 'ArbFONTS-18618-zahra.arabic.otf')).toString('base64');

const html = `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>
@font-face { font-family: 'Zahra Arabic'; src: url('data:font/opentype;base64,${zahraRegB64}') format('opentype'); font-weight: 400; font-style: normal; }
@font-face { font-family: 'Zahra Arabic'; src: url('data:font/opentype;base64,${zahraBoldB64}') format('opentype'); font-weight: 700; font-style: normal; }
</style></head><body><script>
window.__out = [];
const run = async () => {
  await document.fonts.ready;
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  for (const fam of ["'Zahra Arabic'", "'Times New Roman', serif", "Arial, sans-serif", "Tahoma, sans-serif"]) {
    ctx.font = '800 16px ' + fam;
    const w0 = ctx.measureText('الفيزياء').width;
    const w1 = ctx.measureText('الـفيزياء').width;
    const w5 = ctx.measureText('الـــــفيزياء').width;
    const wt = ctx.measureText('\u0640').width;
    const w10 = ctx.measureText('\u0640'.repeat(10)).width;
    window.__out.push({ fam, w0: +w0.toFixed(2), w1: +w1.toFixed(2), w5: +w5.toFixed(2), wt: +wt.toFixed(2), w10: +w10.toFixed(2), perTatweel: +((w5-w0)/5).toFixed(2) });
  }
  window.__done = true;
};
run();
</script></body></html>`;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-'));
const hp = path.join(tmpDir, 'c.html');
fs.writeFileSync(hp, html, 'utf8');
const chrome = spawn('/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=9274',
  `--user-data-dir=${path.join(tmpDir, 'p')}`, 'about:blank'
], { stdio: 'ignore' });
try {
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch('http://127.0.0.1:9274/json/version')).ok) break; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  const targets = await (await fetch('http://127.0.0.1:9274/json/list')).json();
  const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 1; const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(String(e.data)); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };
  const send = (method, params={}) => new Promise(res => { pending.set(id, res); ws.send(JSON.stringify({id: id++, method, params})); });
  await send('Page.enable');
  await send('Page.navigate', { url: `file://${hp}` });
  await new Promise(r => setTimeout(r, 500));
  const res = await send('Runtime.evaluate', { returnByValue: true, expression: 'window.__out' });
  console.log(JSON.stringify(res.result.value, null, 2));
  ws.close();
} finally {
  chrome.kill('SIGTERM');
  setTimeout(() => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {} }, 500);
}
