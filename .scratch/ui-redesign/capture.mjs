// Drives a headless Chrome over the DevTools protocol to capture screens. No dependency: Node 22 has WebSocket.
//   node capture.mjs <out-dir> '<json list of shots>'
// A shot: { name, path, scheme: 'light'|'dark', width, height, steps: [{ key } | { click } | { wait }] }
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [outDir, shotsJson] = process.argv.slice(2);
const shots = JSON.parse(shotsJson);
const base = process.env.BASE_URL ?? 'http://localhost:8787';
const port = 9333;
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'cap-'))}`, '--hide-scrollbars', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d.result ?? d); pending.delete(d.id); } });
const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });

mkdirSync(outDir, { recursive: true });
await send('Page.enable');
let current = null;
for (const shot of shots) {
  await send('Emulation.setDeviceMetricsOverride', { width: shot.width ?? 1440, height: shot.height ?? 900, deviceScaleFactor: 2, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: shot.scheme ?? 'light' }] });
  // A shot can pretend the server answered /api/health differently, to show a mode the demo server is never in.
  if (current) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: current });
  current = shot.health
    ? (await send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const real = window.fetch; window.fetch = (input, init) => String(input?.url ?? input).endsWith('/api/health') ? Promise.resolve(new Response(${JSON.stringify(JSON.stringify(shot.health))}, { headers: { 'content-type': 'application/json' } })) : real(input, init); }` })).identifier
    : null;
  await send('Page.navigate', { url: base + shot.path });
  await sleep(shot.settle ?? 1200);
  for (const step of shot.steps ?? []) {
    if (step.key) {
      const key = { key: step.key, text: step.key.length === 1 ? step.key : undefined, code: step.code };
      await send('Input.dispatchKeyEvent', { type: 'keyDown', ...key });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    } else if (step.click) {
      await send('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(step.click)}).click()` });
    } else if (step.type) {
      await send('Input.insertText', { text: step.type });
    }
    await sleep(step.wait ?? 350);
  }
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(outDir, `${shot.name}.png`), Buffer.from(data, 'base64'));
  console.log(shot.name);
}
ws.close();
chrome.kill();
