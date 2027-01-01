import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createTacticalGame } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { serialize, deserialize } from '../src/core/tactical/state';
import { encounterMonth } from '../src/core/encounters';
import { openEncounterDialog } from '../src/ui/encounter-dialog';
const dom = new JSDOM('<div id="app"></div>', { url: 'http://localhost', pretendToBeVisual: true });
for (const key of ['window', 'document', 'HTMLElement', 'Element', 'SVGElement', 'Node', 'HTMLInputElement']) (globalThis as Record<string, unknown>)[key] = (dom.window as unknown as Record<string, unknown>)[key];
let state = createTacticalGame(42);
const game = state.game, cityId = 'xuchang', arrival = encounterMonth(game);
game.cities[cityId].population = 100; game.cities[cityId].food = 1000;
game.encounters!.active = { id: 'huatuo', cityId, arrival, offers: [{ service: 'clinic' }] }; game.encounters!.seen = ['huatuo'];
state.realm.ap = 0;
const root = document.querySelector<HTMLElement>('#app')!;
let located = '';
/** 使用真实战术事务与读档驱动共用面板 */
const open = (): void => openEncounterDialog({ root, game: () => state.game,
  begin: (v, actorId) => { const r = applyCommand(state, { type: 'encounter', cityId: v.cityId, actorId }); state = r.state; return { ok: r.ok, msg: r.message }; },
  choose: (v, service) => { const r = applyCommand(state, { type: 'encounter', cityId: v.cityId, personId: v.id, arrival: v.arrival, service }); state = r.state; return { ok: r.ok, msg: r.message }; },
  locate: id => { located = id; },
});
const click = (selector: string): void => { const b = root.querySelector<HTMLButtonElement>(selector); assert.ok(b, selector); b.click(); };
open(); assert.equal(root.querySelector('.encounter-clues'), null); assert.equal(root.querySelector('h1')?.textContent, '奇遇'); const actor = root.querySelector<HTMLSelectElement>('select')!.value; assert.ok(actor);
const before = state; click('[data-begin]');
assert.ok(state.game.generals[actor].acted); assert.equal(before.game.generals[actor].acted, false, '事务不污染原局'); assert.equal(state.realm.ap, 0, '无AP仍可拜访且不额外扣AP');
assert.ok(root.querySelector('[data-service]')); click('[data-close]'); assert.equal(root.querySelector('dialog'), null);
state = deserialize(serialize(state)); assert.equal(state.game.encounters!.active!.actorId, actor, '保存继续会面');
const pending = serialize(state); open(); assert.equal(serialize(state), pending, '重开不抽签');
click('[data-service]'); assert.equal(state.game.cities[cityId].food, 900); assert.equal(state.game.cities[cityId].population, 400);
const duplicate = applyCommand(state, { type: 'encounter', cityId, personId: 'huatuo', arrival, service: 'clinic' });
assert.equal(duplicate.ok, false); assert.equal(duplicate.state, state);
click('[data-close]'); open(); assert.match(root.textContent!, /此次奇遇已结束/);
state.game.encounters!.active = { id: 'huatuo', cityId, arrival, offers: [{ service: 'clinic' }] };
for (const g of Object.values(state.game.generals)) if (g.cityId === cityId) g.acted = true;
open(); assert.equal(root.querySelector<HTMLButtonElement>('[data-begin]')!.disabled, true); click('[data-locate]'); assert.equal(located, cityId);
console.log('encounters UI: 拜访选择、行动成本、关闭重开、存档继续、重复事务、无可用武将、定位通过');

// 常驻入口移除后，读档和结束回合仍可接续已经触发的奇遇。
const { TacticalController } = await import('../src/ui/tactical/game');
const { saveGame } = await import('../src/core/tactical/state');
const actorId = Object.values(state.game.generals).find(g => g.cityId === cityId && g.faction === state.game.playerFaction)!.id;
state.game.encounters!.active!.actorId = actorId;
saveGame(state, window.localStorage);
const controller = new TacticalController(root);
assert.ok(root.querySelector('.encounter-dialog [data-service]'), '读档恢复待处理奇遇');
click('.encounter-dialog [data-close]');
click('#tac-cat-search');
assert.equal(root.querySelector('[data-encounter]'), null, '搜索菜单没有独立访客入口');
click('[data-ui="intel-toggle"]');
assert.equal(root.querySelector('[data-encounter]'), null, '情报页没有独立访客入口');
const revision = controller['state'].revision;
click('[data-ui="end"]');
assert.ok(root.querySelector('.encounter-dialog [data-service]'), '结束回合前继续处理已触发奇遇');
assert.equal(controller['state'].revision, revision, '打开奇遇不推进回合或重新结算');
controller.destroy();
dom.window.close();
console.log('奇遇独立入口移除、读档恢复与回合前接续通过');
