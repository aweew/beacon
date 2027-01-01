import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createTacticalGame } from '../src/core/tactical/world';
import { armyMp } from '../src/core/tactical/mobility';
import { hexKey, hexesWithin } from '../src/core/tactical/grid';
import { planAct } from '../src/ui/tactical/act';
import type { Army, Hex, TacticalState, Weapon } from '../src/core/tactical/types';
const dom = new JSDOM('<!doctype html><div id="app"></div>', { pretendToBeVisual: true, url: 'http://localhost/' });
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) {
  (globalThis as Record<string, unknown>)[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
const { TacticalController } = await import('../src/ui/tactical/game');
const app = dom.window.document.getElementById('app')!;
let controller: InstanceType<typeof TacticalController>;
type Internals = { state: TacticalState; selection: { army: string; city: string; pending: unknown; approach: unknown; more: unknown; threat: boolean }; view: { w: number }; focus(h: Hex): void; render(): void; selectHex(h: Hex): void };
/** 使用真实全国地图，只将测试部队附近改为平地以固定军令成本 */
const setup = (weapon: Weapon): { c: Internals; a: Army } => {
  controller?.destroy(); dom.window.localStorage.clear();
  controller = new TacticalController(app);
  const c = controller as unknown as Internals, s = createTacticalGame(42);
  s.game.month = 3;
  const home = s.cityHex.xuchang, at = { q: home.q + 7, r: home.r + 1 };
  for (const h of hexesWithin(at, 28)) {
    const t = s.tiles[hexKey(h)];
    if (t && !t.cityId) { t.ground = 'plain'; t.road = false; t.bridge = false; }
  }
  const g = Object.values(s.game.generals).find(g => g.faction === s.game.playerFaction && !g.dead && !g.captive)!;
  g.cityId = null; g.skills = [];
  const a: Army = { id: 'field-test', ...at, home: 'xuchang', faction: g.faction!, officers: [g.id], weapon,
    troops: 3000, mp: armyMp(s, g.faction!, weapon), ap: true, counter: true, morale: 80, energy: 100, food: 600,
    hungry: 0, disrupted: 0, immunity: 0, routed: 0, marchMode: 'normal', moved: false, rushPaid: false, fortified: false };
  s.armies[a.id] = a; c.state = s;
  c.selection = { army: a.id, city: 'xuchang', pending: null, approach: null, more: null, threat: false };
  c.view.w = 800; c.focus(a); c.render(); return { c, a };
};
/** DOM 点击保留真实控制器事件路径 */
const click = (selector: string): void => {
  const el = app.querySelector(selector); assert.ok(el, `missing ${selector}`);
  el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
};
let { c, a } = setup('horse');
click('[data-army="field-test"] .tac-army-token');
click('.tac-army-menu [data-more="rush"]');
c.selectHex({ q: a.q + 3, r: a.r });
assert.match(app.querySelector('.tac-cmd-card')!.textContent!, /气力 −20/);
click('.tac-cmd-card [data-ui="confirm"]');
assert.deepEqual([c.state.armies[a.id].mp, c.state.armies[a.id].energy, c.state.armies[a.id].morale], [21, 80, 70]);
// 行军续走到零预算仍有独立确认入口，不能落入普通移动预选的无操作状态。
c.selectHex({ q: a.q + 24, r: a.r });
assert.ok(app.querySelector('.tac-cmd-card [data-ui="confirm"]'));
click('.tac-cmd-card [data-ui="confirm"]');
assert.deepEqual([c.state.armies[a.id].mp, c.state.armies[a.id].ap, c.state.armies[a.id].energy], [0, false, 80]);
assert.equal(app.querySelector('.tac-army-menu [data-ui="attack"]'), null);
({ c, a } = setup('halberd'));
click('[data-army="field-test"] .tac-army-token');
click('.tac-army-menu [data-ui="fortify"]');
assert.match(app.querySelector('.tac-cmd-card')!.textContent!, /承伤降低 15%/);
click('.tac-cmd-card [data-ui="confirm"]');
assert.deepEqual([c.state.armies[a.id].fortified, c.state.armies[a.id].ap, c.state.armies[a.id].mp], [true, false, 0]);
// 天下远景选目的地后保留路线指令，并收近显示真实确认。
({ c, a } = setup('horse'));
click('[data-army="field-test"] .tac-army-token');
click('.tac-army-menu [data-more="plan"]');
c.view.w = 10000;
c.selectHex({ q: a.q + 20, r: a.r });
assert.match(app.querySelector('.tac-cmd-card')!.textContent!, /路线计划/);
assert.match(app.querySelector('.tac-cmd-card')!.textContent!, /约 2 轮/);
click('.tac-cmd-card [data-ui="confirm"]');
assert.deepEqual(c.state.armies[a.id].destination, { q: a.q + 20, r: a.r });
// 途中停止时视觉终点以实际落点为准；死亡不播放穿过目标的完整路线。
({ c, a } = setup('horse'));
const command = { type: 'army', armyId: a.id, action: 'move', at: { q: a.q + 3, r: a.r } } as const;
const after = { ...c.state, armies: { ...c.state.armies, [a.id]: { ...a, q: a.q + 1 } } };
assert.equal(planAct(c.state, command, '中断', after).route!.length, 2);
assert.deepEqual(planAct(c.state, command, '中断', after).at, { q: a.q + 1, r: a.r });
assert.equal(planAct(c.state, command, '阵亡', { ...after, armies: {} }).route, null);
controller!.destroy(); dom.window.close();
console.log('field warfare UI passed: 急行军预览/续走至零/禁止攻击、固守确认、途中停止动画');
