/**
 * 近景城池位图实拍：无头 Chrome + CDP，开新战役 → 滚轮推近到 15 级 → 截城池特写。
 * 用法：node tools/shot-city-art.mjs [输出目录] [前缀]
 * 产出：<前缀>-city-full.png（整页）、<前缀>-city-zoom.png（城池特写）。
 * 无头浏览器使用独立临时 profile，不影响真人浏览器的自动档。
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? '.shot';
const PREFIX = process.argv[3] ?? 'city-art';
mkdirSync(OUT, { recursive: true });
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9800 + Math.floor(Math.random() * 150);
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/cdp-city-' + PORT,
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

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

await send('Page.navigate', { url: 'http://127.0.0.1:5173/' });
await waitFor(`document.querySelector('#tac-new-confirm')`);
await sleep(1200);
await evaluate(`(() => { const r = document.querySelector('input[name=ruler]'); if (r) { r.click(); return true; } return false; })()`);
await sleep(300);
await evaluate(`document.querySelector('#tac-new-confirm').click()`);
await waitFor(`document.querySelector('.tac-rail')`);
await sleep(2500);

// 选一座有主的城作为拍摄目标：优先找特大/大城名牌（洛阳/长安/许昌等），否则取画面中央附近的城
const target = await evaluate(`(() => {
  const names = ['洛阳', '长安', '许昌', '邺城', '南阳', '襄阳'];
  const cities = [...document.querySelectorAll('svg .city')];
  for (const n of names) {
    const el = cities.find(c => c.querySelector('.city-name')?.textContent === n);
    if (el) { const r = el.getBoundingClientRect(); return { name: n, x: r.x + r.width / 2, y: r.y + r.height / 2 }; }
  }
  const cx = innerWidth / 2, cy = innerHeight / 2;
  let best = null, bd = 1e9;
  for (const el of cities) {
    const r = el.getBoundingClientRect();
    const d = Math.hypot(r.x + r.width / 2 - cx, r.y + r.height / 2 - cy);
    if (d < bd) { bd = d; best = { name: el.querySelector('.city-name')?.textContent ?? '?', x: r.x + r.width / 2, y: r.y + r.height / 2 }; }
  }
  return best;
})()`);
if (!target) throw new Error('地图上没有城池');
console.log('target city:', target.name, target.x, target.y);

// 滚轮缩放保持当前中心：先把目标城拖到屏幕中心，再原地推近到顶
const findCity = (name) => evaluate(`(() => {
  const el = [...document.querySelectorAll('svg .city')].find(c => c.querySelector('.city-name')?.textContent === ${JSON.stringify(name)});
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, visible: r.width > 0 && r.x > -400 && r.x < innerWidth + 400 && r.y > 0 && r.y < innerHeight };
})()`);

// 合成指针拖拽：setPointerCapture 对合成指针会抛错，先在实例上屏蔽
const drag = (from, to) => evaluate(`(() => {
  const svg = document.querySelector('svg .city')?.closest('svg') ?? document.querySelector('svg');
  svg.setPointerCapture = () => {}; svg.releasePointerCapture = () => {}; svg.hasPointerCapture = () => false;
  const opts = (x, y) => ({ bubbles: true, cancelable: true, pointerId: 7, isPrimary: true, clientX: x, clientY: y, button: 0, buttons: 1, pointerType: 'mouse' });
  svg.dispatchEvent(new PointerEvent('pointerdown', opts(${from.x}, ${from.y})));
  for (let i = 1; i <= 8; i++) svg.dispatchEvent(new PointerEvent('pointermove', opts(${from.x} + (${to.x} - ${from.x}) * i / 8, ${from.y} + (${to.y} - ${from.y}) * i / 8)));
  svg.dispatchEvent(new PointerEvent('pointerup', opts(${to.x}, ${to.y})));
  return true;
})()`);

const center = { x: 640, y: 470 };
for (let pass = 0; pass < 4; pass++) {
  const found = await findCity(target.name);
  if (!found) break;
  if (Math.hypot(found.x - center.x, found.y - center.y) < 30) break;
  await drag({ x: center.x, y: center.y }, { x: center.x - (found.x - center.x), y: center.y - (found.y - center.y) });
  await sleep(400);
}
for (let i = 0; i < 30; i++) {
  await evaluate(`(() => {
    const svg = document.querySelector('svg .city')?.closest('svg') ?? document.querySelector('svg');
    svg.dispatchEvent(new WheelEvent('wheel', { deltaY: -240, clientX: ${center.x}, clientY: ${center.y}, bubbles: true, cancelable: true }));
    return true;
  })()`);
  await sleep(250);
}
// 推近后目标城可能偏出画面，最后再拉回中心一次
const final = await findCity(target.name);
if (final) {
  if (Math.hypot(final.x - center.x, final.y - center.y) > 60) {
    await drag({ x: center.x, y: center.y }, { x: center.x - (final.x - center.x), y: center.y - (final.y - center.y) });
    await sleep(500);
  }
}
const pos = (await findCity(target.name)) ?? target;
target.x = pos.x; target.y = pos.y;
await sleep(1200);
const debug = await evaluate(`document.querySelector('#tac-map-debug')?.textContent ?? ''`);
console.log('map debug:', JSON.stringify(debug));

await shot(`${PREFIX}-full`);
// 城池特写：以目标城为中心取一块区域（城体推近后比名牌大得多，四周多留）
await shot(`${PREFIX}-zoom`, { x: Math.max(0, target.x - 320), y: Math.max(0, target.y - 320), width: 640, height: 560, scale: 1.5 });

ws.close();
chrome.kill();
console.log('done');
process.exit(0);
