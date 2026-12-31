import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createTacticalGame } from '../src/core/tactical/world';
import { HEX_SIZE, hexKey, hexPixel } from '../src/core/tactical/grid';
import { PAN_MARGIN, mapViewMetrics, renderTacticalMap, visibleMapTiles, type MapSelection, type Viewport } from '../src/ui/tactical/map';

const state = createTacticalGame();
const center = hexPixel(state.cityHex.xuchang);
const selection: MapSelection = { army: null, city: 'xuchang', pending: null, approach: null, more: null, threat: false };
const tiles = Object.values(state.tiles);
const views: Viewport[] = [
  { x: center.x - 625, y: center.y - 375, w: 1250, h: 750 },
  { x: -300, y: -300, w: 500, h: 800 },
  { x: 10400, y: 6700, w: 700, h: 450 },
  { x: -2000, y: -2000, w: 260, h: 260 },
];
for (const level of [10, 11, 12, 13]) {
  const html = renderTacticalMap(state, selection, { ...views[0], level });
  assert.equal(html.includes('class="tac-grid"'), level >= 12, `${level} 级棋盘显示`);
  assert.ok(html.includes('data-city-art'), `${level} 级保留城图`);
}
const fade = [11.49, 11.6, 11.75, 12].map(level => mapViewMetrics({ ...views[0], level }).opacity);
assert.ok(fade[0] === 0 && fade[1] > 0 && fade[1] < fade[2] && fade[2] < fade[3], '格线进入近景时渐显');
// 山区、横屏和跨档边界：简绘只去掉装饰，命中区、水域与实体保持完整。
for (const city of ['chengdu', 'hanzhong', 'jinyang']) {
  const p = hexPixel(state.cityHex[city]);
  for (const [screenWidth, screenHeight] of [[956, 440], [568, 320]]) {
    const view = { x: p.x - 625, y: p.y - 300, w: 1250, h: 1250 * screenHeight / screenWidth, screenWidth };
    const detailed = renderTacticalMap(state, selection, { ...view, level: 12 });
    for (const level of [8, 9, 10, 11, 11.49, 11.5, 12]) {
      const html = renderTacticalMap(state, selection, { ...view, level });
      const scenery = html.match(/<g class="art-scenery"[^>]*>(.*?)<\/g>/s)![1];
      assert.equal(scenery.includes('<use'), Math.round(level) >= 12, `${city} ${screenWidth}px 第 ${level} 级地物显隐`);
      assert.equal(html.includes('art/landscape/mountain-'), Math.round(level) >= 12, '简绘档不声明山地位图');
      assert.equal(html.match(/class="tac-hex"/g)?.length, detailed.match(/class="tac-hex"/g)?.length, '所有交互地格保留');
      assert.equal(html.match(/fill="#a0cbd0"/g)?.length, detailed.match(/fill="#a0cbd0"/g)?.length, '水域底色保留');
      assert.ok(html.includes('class="tac-road"'), '道路保留');
      assert.equal(renderTacticalMap(state, selection, { ...view, level }), html, '热缓存绘制与首次结果一致');
    }
  }
}
// 半格偏移、奇偶行和视口恰好切过地格中心时，与全图裁剪保持一致
for (const tile of tiles.filter((_, i) => i % 997 === 0)) {
  const p = hexPixel(tile);
  views.push({ x: p.x + 110, y: p.y + 110, w: 260, h: 400 });
}
for (const view of views) {
  const expected = tiles.filter(tile => {
    const p = hexPixel(tile);
    return p.x >= view.x - 110 && p.x <= view.x + view.w + 110 && p.y >= view.y - 110 && p.y <= view.y + view.h + 110;
  });
  assert.deepEqual(visibleMapTiles(state, view).map(hexKey), expected.map(hexKey), '视口裁剪不能漏格或改变绘制顺序');
}
// 不同山区在近景和中景均限制山丘装饰，保留全部交互格。
for (const city of ['chengdu', 'hanzhong', 'jinyang']) {
  const center = hexPixel(state.cityHex[city]);
  for (const w of [1250, 2000]) {
    const view = { x: center.x - w / 2, y: center.y - w * .3, w, h: w * .6 };
    const visible = visibleMapTiles(state, view, PAN_MARGIN + 60);
    const hills = visible.filter(t => !t.cityId && (t.ground === 'mountain' || t.ground === 'hill'));
    const svg = renderTacticalMap(state, selection, view);
    const count = svg.match(/href="#art-(?:mountain|hill)-|fill="url\(#wash-(?:mountain|hill)/g)?.length ?? 0;
    const limit = w === 1250 ? .32 : .2;
    assert.ok(count > 0 && count < hills.length * limit, `${city} 视野宽 ${w} 山丘装饰 ${count}/${hills.length}`);
    assert.equal(svg.match(/class="tac-hex"/g)?.length, visible.length, '抽稀山丘不能移除地格');
  }
}
const far = { ...views[0], w: 6000 };
const initial = renderTacticalMap(state, selection, far);
state.game.cities.xuchang.name = '缓存更新检查';
state.revision++;
assert.notEqual(renderTacticalMap(state, selection, far), initial, '同一状态原地更新 revision 后远景必须刷新');

const dom = new JSDOM('<main id="app"></main>', { pretendToBeVisual: true, url: 'http://localhost/' });
const globals = globalThis as Record<string, unknown>;
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) {
  globals[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
let nextFrame = 0;
const frames = new Map<number, FrameRequestCallback>();
dom.window.requestAnimationFrame = callback => { frames.set(++nextFrame, callback); return nextFrame; };
dom.window.cancelAnimationFrame = id => { frames.delete(id); };
/** 推进一个可控动画帧，验证事件合并而不依赖机器耗时 */
const flushFrame = (): void => {
  const pending = [...frames.values()];
  frames.clear();
  for (const callback of pending) callback(nextFrame * 16);
};
const { TacticalController } = await import('../src/ui/tactical/game');
const app = dom.window.document.getElementById('app')!;
const controller = new TacticalController(app);
const svg = app.querySelector<SVGSVGElement>('.tac-map')!;
// JSDOM 合成指针不注册系统触点，跳过原生捕获。
svg.setPointerCapture = () => {};
svg.getBoundingClientRect = () => ({ width: 1250, height: 760, x: 0, y: 0, top: 0, left: 0, right: 1250, bottom: 760, toJSON: () => ({}) });
/** 通过真实事件入口发送拖图手势 */
const pointer = (type: string, x: number, id = 1, primary = id === 1, device = 'touch'): void => {
  const event = new dom.window.MouseEvent(type, { bubbles: true, clientX: x, clientY: 200, button: 0 });
  Object.defineProperties(event, {
    pointerId: { value: id }, pointerType: { value: device }, isPrimary: { value: primary },
  });
  svg.dispatchEvent(event);
};
const debug = app.querySelector<HTMLElement>('#tac-map-debug')!;
const toggle = app.querySelector<HTMLButtonElement>('[data-ui="map-debug"]')!;
assert.ok(debug.hidden);
toggle.click();
assert.equal(toggle.getAttribute('aria-pressed'), 'true');
assert.ok(!debug.hidden);
assert.match(debug.textContent!, /层级 \d+ \/ 15 · 近景\n缩放 100\.0%/);
const ground = svg.querySelector('.tac-ground');
const before = svg.getAttribute('viewBox');
pointer('pointerdown', 200);
pointer('pointermove', 210);
pointer('pointermove', 220);
assert.equal(frames.size, 1, '同一帧多次拖动只安排一次绘图');
assert.equal(svg.getAttribute('viewBox'), before, '绘图延至动画帧');
flushFrame();
assert.notEqual(svg.getAttribute('viewBox'), before);
assert.equal(svg.querySelector('.tac-ground'), ground, '余量内平移保留原地格节点');
pointer('pointermove', 500);
pointer('pointerup', 500);
assert.equal(frames.size, 0, '抬手刷新最后位置并取消旧帧');
assert.notEqual(svg.querySelector('.tac-ground'), ground, '移出预绘范围后补齐新地格');
/** 读取真实视野宽度，避免调试面板四舍五入掩盖小幅变化 */
const viewWidth = (): number => Number(svg.getAttribute('viewBox')!.split(' ')[2]);
/** 推进到缩放停止，限制帧数以捕获动画无法收尾的问题 */
const settle = (): void => {
  for (let i = 0; frames.size && i < 15; i++) flushFrame();
  assert.equal(frames.size, 0);
};
// 前一次触摸漏掉抬指事件，新主触点必须开启独立的单指平移。
pointer('pointerdown', 120, 8, true);
const panWidth = viewWidth();
const panStart = svg.getAttribute('viewBox');
pointer('pointerdown', 300);
pointer('pointermove', 360);
pointer('pointerup', 360);
assert.equal(viewWidth(), panWidth, '新主触点不得与残留触点组成双指缩放');
assert.notEqual(svg.getAttribute('viewBox'), panStart);
pointer('pointerdown', 200);
pointer('pointerdown', 340, 2);
pointer('lostpointercapture', 340, 2);
pointer('pointermove', 270);
pointer('pointerup', 270);
assert.equal(viewWidth(), panWidth, '丢失捕获后剩余单指只能平移');
pointer('pointerdown', 200);
pointer('pointermove', 280, 7, true, 'mouse');
pointer('pointerup', 280, 7, true, 'mouse');
svg.dispatchEvent(new dom.window.WheelEvent('wheel', { deltaY: 100 }));
flushFrame();
assert.equal(viewWidth(), panWidth, '拖动中忽略其他指针及滚轮缩放');
const beforePan = svg.getAttribute('viewBox');
pointer('pointermove', 280);
pointer('pointerup', 280);
assert.notEqual(svg.getAttribute('viewBox'), beforePan, '未跟踪指针抬起不应中止平移');
pointer('pointerdown', 200);
dom.window.dispatchEvent(new dom.window.Event('blur'));
const interrupted = svg.getAttribute('viewBox');
pointer('pointermove', 300);
pointer('pointerup', 300);
assert.equal(svg.getAttribute('viewBox'), interrupted, '失焦后忽略旧触点');
const startWidth = viewWidth();
const startGround = svg.querySelector('.tac-ground');
const startGrid = svg.querySelector('.tac-grid')!;
assert.ok(startGrid && !startGrid.hasAttribute('vector-effect'), '格线与地表共用缩放倍率');
const startInk = Number(startGrid.getAttribute('stroke-opacity'));
for (let i = 0; i < 20; i++) svg.dispatchEvent(new dom.window.WheelEvent('wheel', { deltaY: 100, cancelable: true }));
assert.equal(frames.size, 1, '连续滚轮合并绘制');
flushFrame();
const firstWidth = viewWidth();
assert.equal(svg.querySelector('.tac-grid'), startGrid);
assert.ok(Number(startGrid.getAttribute('stroke-opacity')) < startInk, '缩小首帧同步减淡格线');
assert.equal(svg.querySelector('.tac-ground'), startGround, '过渡帧复用地格');
settle();
assert.ok(startWidth < firstWidth && firstWidth < viewWidth() && viewWidth() < startWidth * 1.1, '滚轮突发平滑缩小且不跳档');
pointer('pointerdown', 200);
pointer('pointerdown', 400, 2);
const pinchWidth = viewWidth();
pointer('pointermove', 403, 2);
flushFrame();
assert.equal(viewWidth(), pinchWidth, '轻微双指抖动不改变比例');
pointer('pointermove', 600, 2);
flushFrame();
assert.ok(viewWidth() < pinchWidth && viewWidth() >= pinchWidth * .94, '双指突变受限');
pointer('pointerup', 600, 2);
pointer('pointerup', 200);
assert.equal(frames.size, 0);
app.querySelector('[data-ui="overview"]')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
assert.match(debug.textContent!, /层级 0 \/ 15 · 远景\n.*\n.*格线 隐藏/);
assert.ok(app.classList.contains('is-atlas'), '全国视野以绢面填充两侧留白');
const farNode = svg.firstElementChild;
pointer('pointerdown', 200);
pointer('pointermove', 500);
flushFrame();
assert.equal(svg.firstElementChild, farNode, '全国平移复用整图节点');
pointer('pointerup', 500);
const overviewWidth = viewWidth();
pointer('pointerdown', 560);
pointer('pointerup', 620);
assert.equal(viewWidth(), overviewWidth, '远景快速划动即使漏掉中间帧也不应点选放大');
svg.dispatchEvent(new dom.window.WheelEvent('wheel', { deltaY: -100 }));
flushFrame();
const intermediate = viewWidth();
assert.ok(intermediate < overviewWidth);
svg.dispatchEvent(new dom.window.WheelEvent('wheel', { deltaY: 100 }));
flushFrame();
assert.ok(viewWidth() > intermediate, '换向时立即响应');
settle();
assert.equal(viewWidth(), overviewWidth);
app.querySelector<HTMLButtonElement>('[data-ui="zoom-in"]')!.click();
assert.ok(debug.textContent!.startsWith('层级 1 / 15'));
app.querySelector<HTMLButtonElement>('[data-ui="zoom-out"]')!.click();
assert.ok(debug.textContent!.startsWith('层级 0 / 15'));
app.querySelector('[data-ui="focus"]')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
assert.ok(svg.querySelector('.tac-ground'), '从全国定位后恢复近景地格');
assert.ok(!app.classList.contains('is-atlas'), '定位后恢复战区山水');
assert.ok(svg.querySelector('symbol#art-city-capital'), '恢复近景时重新接入美术母版');
// 新上限比 64px 更大，缩小一档回到原来的最近视野
for (let i = 0; i < 18 && !debug.textContent!.startsWith('层级 15 '); i++) {
  svg.dispatchEvent(new dom.window.WheelEvent('wheel', { deltaY: -100 }));
  settle();
}
app.querySelector<HTMLButtonElement>('[data-ui="zoom-in"]')!.click();
assert.match(debug.textContent!, /^层级 15 \/ 15 ·/);
const closestWidth = Number(svg.getAttribute('viewBox')!.split(' ')[2]);
assert.ok(1250 * Math.sqrt(3) * HEX_SIZE / closestWidth > 64);
app.querySelector<HTMLButtonElement>('[data-ui="zoom-out"]')!.click();
assert.ok(debug.textContent!.startsWith('层级 14 / 15'));
assert.match(debug.textContent!, /格宽 64\.0px · 格线 42\.0%/);
const referenceWidth = Number(svg.getAttribute('viewBox')!.split(' ')[2]);
assert.ok(Math.abs(1250 * Math.sqrt(3) * HEX_SIZE / referenceWidth - 64) < .001);
toggle.click();
assert.ok(debug.hidden);
assert.equal(toggle.getAttribute('aria-pressed'), 'false');
svg.dispatchEvent(new dom.window.WheelEvent('wheel', { deltaY: -100 }));
app.querySelector('[data-ui="threat"]')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
assert.equal(frames.size, 0, '同步选择态刷新取消旧手势帧');
svg.dispatchEvent(new dom.window.WheelEvent('wheel', { deltaY: -100 }));
controller.destroy();
assert.equal(frames.size, 0, '销毁控制器释放待执行地图帧');
dom.window.close();
console.log('map performance checks passed: 边界裁剪、缓存失效、手势合帧、节点复用、末帧刷新与销毁清理');
