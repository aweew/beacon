import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { loadGame } from '../src/core/tactical/state';
import { HEX_SIZE, hexKey, hexPixel, reachable, armyAt } from '../src/core/tactical/grid';
import { suggestDeployment } from '../src/core/tactical/world';
const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
const globals = globalThis as Record<string, unknown>;
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) globals[name] = (dom.window as unknown as Record<string, unknown>)[name];
const { TacticalController } = await import('../src/ui/tactical/game');
const app = dom.window.document.getElementById('app')!;
const controller = new TacticalController(app);
const click = (selector: string): void => {
  const el = app.querySelector(selector); assert.ok(el, `missing ${selector}`);
  el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
};
assert.ok(app.textContent?.includes('许昌')); assert.ok(app.querySelectorAll('[data-hex]').length > 0);
assert.equal(app.querySelector('.tac-ground')?.getAttribute('stroke-opacity'), '1');
click('[data-ui="deploy"]');
const form = app.querySelector<HTMLFormElement>('form')!;
(form.elements.namedItem('troops') as HTMLInputElement).value = '1000';
(form.elements.namedItem('food') as HTMLInputElement).value = '60';
form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
let saved = loadGame(dom.window.localStorage)!;
assert.ok(saved); let army = Object.values(saved.armies)[0]; assert.ok(army);
assert.ok(app.querySelector('[data-action="move"]'));
assert.ok(app.querySelector(`[data-army="${army.id}"] .portrait-svg`), '出城后地图显示主将肖像');
assert.equal(app.querySelector('.tac-ground')?.getAttribute('stroke-opacity'), '0.24');
dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
assert.equal(app.querySelector('.tac-ground')?.getAttribute('stroke-opacity'), '1');
assert.ok(app.querySelector(`[data-army="${army.id}"] .portrait-svg`), '取消选择后武将仍在地图');
// 「取消选择」按钮已移除：桌面 Esc/右键、手机点空地，均退出指挥态
click(`[data-hex="${hexKey(saved.cityHex.xuchang)}"]`);
assert.ok(app.querySelector('.tac-deck .command-city'), '选中城池后军令台显示城池横档');
const emptyKey = [...app.querySelectorAll('[data-hex].tac-hex')].map(el => el.getAttribute('data-hex')!).find(k => {
  const [q, r] = k.split(',').map(Number);
  const t = saved.tiles[k];
  return t && !t.cityId && !armyAt(saved, { q, r });
})!;
click(`[data-hex="${emptyKey}"]`);
assert.ok(!app.querySelector('.tac-deck .command-city'), '点空地取消选择');
click('[data-tab="army"]');
assert.ok(app.querySelector(`[data-select-army="${army.id}"]`), '军情页签列出我军部队');
click(`[data-select-army="${army.id}"]`);
assert.ok(app.querySelector('.tac-deck .command-city'), '选中部队后军令台显示部队横档');

const destination = [...reachable(saved, army)].find(([key, reach]) => reach.path.length && !armyAt(saved, saved.tiles[key]))!;
assert.ok(destination);
// 悬停预览：未点击即显示路线
app.querySelector(`[data-hex="${destination[0]}"].tac-hex`)!.dispatchEvent(new dom.window.MouseEvent('pointerover', { bubbles: true }));
assert.ok(app.querySelector('.tac-hover-route'), '悬停可达格显示路线预览');
// 首次点击只生成军令预览
click(`[data-hex="${destination[0]}"]`);
assert.ok(app.querySelector('.tac-deck .command-preview'), '首次点击生成军令预览');
const old = loadGame(dom.window.localStorage)!;
assert.equal(hexKey(old.armies[army.id]), hexKey(army));
// 右键取消待确认军令
app.querySelector('.tac-map')!.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
assert.ok(!app.querySelector('.tac-deck .command-preview'), '右键取消待确认军令');
// 再点同格：第二次点击直接执行
click(`[data-hex="${destination[0]}"]`);
assert.ok(app.querySelector('.tac-deck .command-preview'), '再点同格重新生成预览');
click(`[data-hex="${destination[0]}"]`);
saved = loadGame(dom.window.localStorage)!;
assert.equal(hexKey(saved.armies[army.id]), destination[0]);
assert.equal(saved.armies[army.id].ap, true);
assert.ok(app.querySelector(`[data-hex="${destination[0]}"] [data-army="${army.id}"] .portrait-svg`), '肖像随部队移动');
click('[data-action="wait"]'); click('[data-ui="confirm"]');
assert.equal(loadGame(dom.window.localStorage)!.armies[army.id].ap, false);
click('[data-ui="save"]'); click('[data-slot="1"]');
assert.ok(loadGame(dom.window.localStorage, '1'));
controller.destroy();
const restored = new TacticalController(app);
click('[data-tab="army"]');
assert.ok(app.textContent?.includes('我军部队'), '军情页签保留我军部队一览');
assert.ok(app.querySelector('.tabbar [data-tab="city"]'), '右栏沿用旧版六签页签');
assert.equal(loadGame(dom.window.localStorage)!.armies[army.id].ap, false);
// 快速出征：默认选中许昌，一键按核心建议出征
const preQuick = loadGame(dom.window.localStorage)!;
const preCount = Object.keys(preQuick.armies).length;
const sug = suggestDeployment(preQuick, 'xuchang');
assert.ok(sug, '首队出征后许昌仍有可出征武将');
const quickBtn = app.querySelector<HTMLButtonElement>('[data-ui="quick-deploy"]')!;
assert.ok(!quickBtn.disabled, '存在建议时快速出征可点击');
click('[data-ui="quick-deploy"]');
const postQuick = loadGame(dom.window.localStorage)!;
assert.equal(Object.keys(postQuick.armies).length, preCount + 1, '快速出征一键出一队');
const quickArmy = postQuick.armies[`army-${postQuick.nextId - 1}`];
assert.ok(quickArmy?.officers[0] === sug!.officer.id && quickArmy?.troops === sug!.troops, '快速出征使用建议武将与兵力');
assert.equal(app.querySelector('.tac-deck .command-city b')?.textContent, `${sug!.officer.name}队`, '军令台横档显示新队主将');
// 不同屏幕比例下，天下视野必须包含整张地图
const svg = app.querySelector<SVGSVGElement>('.tac-map')!;
// jsdom 无原生触摸设备；捕获 API 另由真机验证。
svg.setPointerCapture = () => {};
svg.hasPointerCapture = () => false;
// 触摸序列在持久 SVG 上选格；拖动、取消、双指缩放不得生成军令。
svg.getBoundingClientRect = () => ({ width: 390, height: 400, x: 0, y: 0, top: 0, left: 0, right: 390, bottom: 400, toJSON: () => ({}) });
click('[data-ui="focus"]');
const touchDestination = [...reachable(postQuick, quickArmy)].find(([key, reach]) => reach.path.length && !armyAt(postQuick, postQuick.tiles[key]))!;
const point = hexPixel(postQuick.tiles[touchDestination[0]]);
const [vx, vy, vw, vh] = svg.getAttribute('viewBox')!.split(' ').map(Number);
const tx = (point.x - vx) / vw * 390, ty = (point.y - vy) / vh * 400;
/** 发送带身份信息的触摸指针事件 */
const pointer = (type: string, x: number, y: number, id = 1): void => {
  const event = new dom.window.MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: 'touch' } });
  svg.dispatchEvent(event);
};
pointer('pointerdown', tx, ty); pointer('pointerup', tx, ty);
assert.ok(app.querySelector('.command-preview'), '触摸点选生成预览');
click(`[data-hex="${touchDestination[0]}"]`);
assert.equal(hexKey(loadGame(dom.window.localStorage)!.armies[quickArmy.id]), hexKey(quickArmy), '合成 click 不重复执行触摸军令');
click('[data-ui="cancel"]');
pointer('pointerdown', tx, ty); pointer('pointermove', tx + 40, ty); pointer('pointerup', tx + 40, ty);
assert.ok(!app.querySelector('.command-preview'), '拖动不生成军令');
pointer('pointerdown', tx, ty); pointer('pointercancel', tx, ty);
assert.ok(!app.querySelector('.command-preview'), '取消手势不生成军令');
pointer('pointerdown', 100, 100); pointer('pointerdown', 200, 100, 2);
pointer('pointermove', 240, 100, 2); pointer('pointerup', 240, 100, 2);
pointer('pointermove', 120, 100); pointer('pointerup', 120, 100);
assert.ok(!app.querySelector('.command-preview'), '双指缩放及剩余单指平移不生成军令');
click('[data-ui="panel-toggle"]');
assert.ok(app.classList.contains('tac-panel-open'));
click('[data-ui="panel-close"]');
assert.ok(!app.classList.contains('tac-panel-open'));
for (const [width, height] of [[1156, 740], [390, 400], [592, 280]]) {
  svg.getBoundingClientRect = () => ({ width, height, x: 0, y: 0, top: 0, left: 0, right: width, bottom: height, toJSON: () => ({}) });
  click('[data-ui="overview"]');
  const [x, y, w, h] = svg.getAttribute('viewBox')!.split(' ').map(Number);
  assert.ok(x <= -32 && y <= -32, '天下视野包含西北边界');
  assert.ok(x + w >= (saved.width - .5) * Math.sqrt(3) * HEX_SIZE + 32, '天下视野包含东界');
  assert.ok(y + h >= (saved.height - 1) * 1.5 * HEX_SIZE + 32, '天下视野包含南界');
}
restored.destroy(); dom.window.close();
console.log('tactical UI passed: deploy → hover preview → right-click cancel → same-tile confirm → wait → manual save → reload → quick deploy');
