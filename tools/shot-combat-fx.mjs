/**
 * 战斗演出实拍：无头 Chrome + CDP（Node 内置 WebSocket），复用 shot-portraits.mjs 的骨架。
 * 用法：先确保 vite dev 在 5173 运行，再 node tools/shot-combat-fx.mjs
 * 产出：.shot/combat-fx-crit-*.png（暴击切镜三帧）、combat-fx-kill.png（终结斩印）。
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = '.shot';
mkdirSync(OUT, { recursive: true });
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9500 + Math.floor(Math.random() * 300);
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/cdp-combat-fx-' + PORT,
  '--window-size=1280,800', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  '--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function targetWs() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find(t => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* chrome 未就绪 */ }
    await sleep(300);
  }
  throw new Error('chrome 调试端口未就绪');
}

const ws = new WebSocket(await targetWs());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
};
const send = (method, params = {}) => new Promise((res) => {
  const id = ++seq;
  pending.set(id, res);
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  return r.result?.result?.value;
};
const waitFor = async (expression, timeout = 20000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await evaluate(expression)) return true;
    await sleep(300);
  }
  throw new Error(`等待超时：${expression}`);
};
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(r.result.data, 'base64'));
  console.log('shot', name);
};

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://localhost:5173/tools/combat-fx-preview.html' });
await waitFor(`typeof window.pvCrit === 'function'`);
await sleep(600);

// 定格取帧：暂停全部动画并拨到设计时刻，避开 CDP 截图延迟造成的相位漂移；
// 同时桩掉切镜层自毁的长延时定时器，定格期间层不被拆走
await evaluate(`window.__origST = window.setTimeout; window.setTimeout = (fn, ms, ...a) => (ms >= 700 ? 0 : window.__origST(fn, ms, ...a));`);
const freezeAt = (ms) => evaluate(
  `document.getAnimations().forEach(a => { a.pause(); a.currentTime = ${ms}; })`,
);

// 暴击切镜：180ms（白闪+刀光刷出）/ 430ms（题签定格）/ 680ms（扫出）
await evaluate(`window.pvCrit(38)`);
await sleep(60);
await freezeAt(180);
await shot('combat-fx-crit-flash');
await freezeAt(430);
await shot('combat-fx-crit-banner');
await freezeAt(680);
await shot('combat-fx-crit-out');
await evaluate(`document.getAnimations().forEach(a => a.play())`);
// 自毁定时器被桩掉，手动清场再拍终结，避免暴击残像入镜
await evaluate(`window.pvClear(); document.querySelectorAll('.cf-dmg-float').forEach(el => el.remove());`);
await sleep(300);

// 终结斩印：430ms 取「斬」印落定帧
await evaluate(`window.pvKill()`);
await sleep(60);
await freezeAt(430);
await shot('combat-fx-kill');
await sleep(900);

// 控制台错误自检
const errors = await evaluate(`window.__pvErrors ?? []`);
if (errors.length) console.error('页面错误：', errors);

ws.close();
chrome.kill();
console.log('done');
process.exit(0);