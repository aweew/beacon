/**
 * 头像替换后的浏览器实拍：无头 Chrome + CDP（Node 内置 WebSocket）。
 * 用法：node tools/shot-portraits.mjs [输出目录]
 * 产出：map（舆图默认视图）、roster（武将页签）、gen-detail（武将详情大头像）、
 *       sheet（美术联系表前半）、sheet2（联系表滚动后）。
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? '.shot';
mkdirSync(OUT, { recursive: true });
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9500 + Math.floor(Math.random() * 300);
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/cdp-portraits-' + PORT,
  '--window-size=1280,800', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  '--no-sandbox', '--disable-gpu', 'about:blank',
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
const events = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  else if (msg.method) events.push(msg);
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
    await sleep(400);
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

// 1. 选择君主弹窗（主公头像首次集中亮相处）
await send('Page.navigate', { url: 'http://localhost:5173/' });
await waitFor(`document.querySelector('#tac-new-confirm')`);
await sleep(3500); // 等头像 webp 解码
await shot('avatar-lords');

// 2. 开启新战役后的战局主视图（顶栏主公头像）
await evaluate(`document.querySelector('#tac-new-confirm').click()`);
await waitFor(`document.querySelector('.tactical-app .tabbar [data-tab="gens"]')`);
await sleep(3000);
await shot('avatar-map');

// 3. 右栏武将名录（36px 头像）
await evaluate(`document.querySelector('.tabbar [data-tab="gens"]').click()`);
await sleep(3000);
await shot('avatar-roster');

// 4. 武将详情大头像（96px）
await evaluate(`document.querySelector('.gen-row')?.click()`);
await sleep(2500);
await shot('avatar-gen-detail');
await evaluate(`document.querySelector('.tac-dialog-close')?.click()`);
await sleep(600);

// 5. 左栏调度列表 18px 小头像
await evaluate(`document.querySelector('[data-realm-view="generals"]')?.click()`);
await sleep(2000);
await shot('avatar-realm-small');

// 4. 美术联系表
await send('Page.navigate', { url: 'http://localhost:5173/tools/art-preview.html' });
await waitFor(`document.querySelector('#portrait-sheet')`);
await sleep(2500);
await shot('avatar-sheet-top');
await evaluate(`document.querySelector('#portrait-sheet').click()`);
await sleep(4000);
await evaluate(`document.querySelector('#all-portraits figure:nth-child(9)')?.scrollIntoView({ block: 'start' })`);
await sleep(2500);
await shot('avatar-sheet-grid');

ws.close();
chrome.kill();
console.log('done');
process.exit(0);
