/**
 * 军令牌（右栏 tac-rail）浏览器实拍：无头 Chrome + CDP（Node 内置 WebSocket）。
 * 用法：node tools/shot-rail.mjs [输出目录] [前缀]
 * 产出：<前缀>-rail.png（牌面特写，2x）、<前缀>-rail-open.png（情报展开态特写）、
 *       <前缀>-rail-page.png（整页上下文）。
 * 无头浏览器使用独立临时 profile，点「开启新战役」不影响真人浏览器的自动档。
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? '.shot';
const PREFIX = process.argv[3] ?? 'rail';
mkdirSync(OUT, { recursive: true });
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9800 + Math.floor(Math.random() * 150);
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/cdp-rail-' + PORT,
  '--window-size=1280,900', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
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
const waitFor = async (expression, timeout = 25000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await evaluate(expression)) return true;
    await sleep(400);
  }
  throw new Error(`等待超时：${expression}`);
};
const shot = async (name, clip) => {
  const r = await send('Page.captureScreenshot', clip ? { format: 'png', clip } : { format: 'png' });
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(r.result.data, 'base64'));
  console.log('shot', name);
};
/** 截取军令牌区域（含顶部吊环与底部流苏），scale=2 保证细节 */
const railShot = async (name) => {
  const box = await evaluate(`(() => {
    const el = document.querySelector('.tac-rail');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.max(0, r.x - 26), y: Math.max(0, r.y - 26), width: r.width + 52, height: r.height + 52 };
  })()`);
  if (!box) throw new Error('未找到 .tac-rail');
  await shot(name, { ...box, scale: 2 });
};

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

await send('Page.navigate', { url: 'http://127.0.0.1:5173/' });
await waitFor(`document.querySelector('#tac-new-confirm')`);
await sleep(1200);
// 选第一个君主并开启新战役，进入战术地图
await evaluate(`(() => { const r = document.querySelector('input[name=ruler]'); if (r) { r.click(); return true; } return false; })()`);
await sleep(300);
await evaluate(`document.querySelector('#tac-new-confirm').click()`);
await waitFor(`document.querySelector('.tac-rail')`);
await sleep(2500); // 等地图与字体渲染稳定

await shot(`${PREFIX}-rail-page`);
await railShot(`${PREFIX}-rail`);

// 展开「情报」看选中态
await evaluate(`document.querySelector('.tac-rail [data-ui="intel-toggle"]').click()`);
await sleep(800);
await railShot(`${PREFIX}-rail-open`);

ws.close();
chrome.kill();
console.log('done');
process.exit(0);