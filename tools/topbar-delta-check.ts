/**
 * 顶栏资源增减徽记冒烟测试（jsdom）：
 * 徽记淡入淡出期间顶栏重绘不把它一下抹掉；同一资源连续变化合并为一枚累计徽记；
 * 累计值变号时红涨绿跌翻转；淡出时限一到自动移除。战术与旧舆图两个控制器都覆盖。
 * 运行：npx tsx tools/topbar-delta-check.ts
 */
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
const globals = globalThis as Record<string, unknown>;
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) globals[name] = (dom.window as unknown as Record<string, unknown>)[name];
const { TacticalController } = await import('../src/ui/tactical/game');
const { fmtTroops } = await import('../src/core/battle');
const app = dom.window.document.getElementById('app')!;
const controller = new TacticalController(app);
const click = (selector: string): void => {
  const el = app.querySelector(selector); assert.ok(el, `missing ${selector}`);
  el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
};
type TacState = import('../src/core/tactical/types').TacticalState;
const state = (): TacState => (controller as unknown as { state: TacState }).state;
const resOf = (root: ParentNode, key: string): HTMLElement => {
  const b = root.querySelector<HTMLElement>(`b[data-res="${key}"]`);
  assert.ok(b, `missing resource ${key}`);
  return b.closest<HTMLElement>('.res')!;
};

// ---- 战术模式：资源随选城切换，同城徽记跨重绘存续 ----
const city = state().game.cities.xuchang;
const other = Object.values(state().game.cities).find(c => c.owner === city.owner && c.kind === 'city' && c.id !== city.id)!;
for (const selected of [city, other, city]) {
  click(`[data-realm-city="${selected.id}"]`);
  assert.deepEqual(Array.from(app.querySelectorAll('.realm-resources b[data-res]'), el => el.textContent),
    [selected.name, ...[selected.garrison, selected.gold, selected.food, selected.population].map(n => fmtTroops(n))]);
  assert.equal(app.querySelector('.realm-resources .delta'), null, '切换城池不触发资源增减');
}
const goldB = app.querySelector('b[data-res="gold"]')!;
other.food += 100;
click('[data-ui="threat"]');
assert.equal(resOf(app, 'food').querySelector('.delta'), null, '他城粮草变化不影响当前城池');
// 模拟每月粮秣结算：先减粮，再触发一次顶栏重绘
const drop1 = Math.min(500, city.food);
city.food -= drop1;
click('[data-ui="threat"]');
assert.equal(app.querySelector('b[data-res="gold"]'), goldB, '顶栏重绘不重建 DOM 节点');
const foodBadge = resOf(app, 'food').querySelector<HTMLElement>('.delta');
assert.ok(foodBadge, '资源减少后出现减量徽记');
assert.equal(foodBadge!.textContent, `-${fmtTroops(drop1)}`);
assert.ok(foodBadge!.classList.contains('down'), '减少为绿跌徽记');
assert.equal(app.querySelector('b[data-res="food"]')!.textContent, fmtTroops(city.food), '数字同步写到结算后的值');
// 核心回归：敌军行动每 180ms 一绘，徽记不能被一下抹掉
click('[data-ui="threat"]');
assert.equal(resOf(app, 'food').querySelector('.delta'), foodBadge, '再次重绘后徽记仍在，不被一下抹掉');
// 同一个月第二次变化合并进同一枚徽记，文字累计、淡出顺延
const drop2 = Math.min(300, city.food);
city.food -= drop2;
click('[data-ui="threat"]');
assert.equal(resOf(app, 'food').querySelector('.delta'), foodBadge, '连续变化合并到同一枚徽记');
assert.equal(foodBadge!.textContent, `-${fmtTroops(drop1 + drop2)}`, '合并后按徽记诞生时的起点累计');
// 累计值转正：同一枚徽记翻成红涨
city.food += drop1 + drop2 + 200;
click('[data-ui="threat"]');
assert.equal(resOf(app, 'food').querySelector('.delta'), foodBadge, '变号不另开新徽记');
assert.equal(foodBadge!.textContent, '+200');
assert.ok(foodBadge!.classList.contains('up'), '增加为红涨徽记');
// 原先 1.6 秒的清除点过后仍清晰可读，淡出期间发生变化可恢复
await new Promise((resolve) => dom.window.setTimeout(resolve, 1800));
assert.ok(foodBadge.isConnected && !foodBadge.classList.contains('fading'));
await new Promise((resolve) => dom.window.setTimeout(resolve, 800));
assert.ok(foodBadge.classList.contains('fading'));
city.food -= 350;
click('[data-ui="threat"]');
assert.equal(resOf(app, 'food').querySelector('.delta'), foodBadge);
assert.equal(foodBadge.textContent, '-150');
assert.ok(foodBadge.classList.contains('down') && !foodBadge.classList.contains('fading'));
// 淡出时限一到自动移除，不长期挂在资源牌上
await new Promise((resolve) => dom.window.setTimeout(resolve, 3500));
assert.equal(resOf(app, 'food').querySelector('.delta'), null, '徽记淡出后自动移除');
city.gold += 100;
click('[data-ui="threat"]');
assert.ok(resOf(app, 'gold').querySelector('.delta'));
click(`[data-realm-city="${other.id}"]`);
assert.equal(app.querySelector('.realm-resources .delta'), null, '换城清除原城徽记');
controller.destroy();

// ---- 旧舆图模式：同一套原地更新与合并逻辑 ----
const { GameController } = await import('../src/ui/game');
const oldRoot = dom.window.document.createElement('div');
dom.window.document.body.appendChild(oldRoot);
const oldGame = new GameController(oldRoot) as unknown as {
  s: { cities: Record<string, { owner: string | null; food: number }>; playerFaction: string };
  renderTop: () => void;
};
const oldCity = Object.values(oldGame.s.cities).find((c) => c.owner === oldGame.s.playerFaction)!;
const oldGoldB = oldRoot.querySelector('b[data-res="gold"]')!;
const oldDrop = Math.min(400, oldCity.food);
oldCity.food -= oldDrop;
oldGame.renderTop();
assert.equal(oldRoot.querySelector('b[data-res="gold"]'), oldGoldB, '旧舆图顶栏重绘不重建 DOM 节点');
const oldBadge = resOf(oldRoot, 'food').querySelector<HTMLElement>('.delta');
assert.ok(oldBadge, '旧舆图资源减少后出现减量徽记');
assert.equal(oldBadge!.textContent, `-${fmtTroops(oldDrop)}`);
oldGame.renderTop();
assert.equal(resOf(oldRoot, 'food').querySelector('.delta'), oldBadge, '旧舆图重绘后徽记仍在');
oldCity.food += oldDrop + 50;
oldGame.renderTop();
assert.equal(oldBadge!.textContent, '+50', '旧舆图连续变化合并累计并变号');
await new Promise((resolve) => dom.window.setTimeout(resolve, 3500));
assert.equal(resOf(oldRoot, 'food').querySelector('.delta'), null, '旧舆图徽记淡出后自动移除');

dom.window.close();
console.log('topbar delta passed: 徽记跨重绘存续 → 连续变化合并累计 → 变号翻转 → 淡出后自动移除（战术与旧舆图）');
