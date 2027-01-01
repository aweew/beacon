import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createTacticalGame, suggestDeployment } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { advanceAi, advanceAiBatch, type DefenseOrder } from '../src/core/tactical/turn';
import { deserialize, serialize, saveGame } from '../src/core/tactical/state';
import { hexKey, neighbors } from '../src/core/tactical/grid';
import type { TacticalState } from '../src/core/tactical/types';

/** 构造真实出征队攻城后的战局，保持正式地图与存档校验 */
const siege = () => {
  let state = createTacticalGame(42);
  const suggestion = suggestDeployment(state, 'xuchang')!;
  const deployed = applyCommand(state, { type: 'deploy', cityId: 'xuchang', ...suggestion, food: 180 });
  assert.ok(deployed.ok, deployed.message);
  state = deployed.state;
  const city = Object.values(state.game.cities).find(c => c.kind === 'city' && c.owner && c.owner !== state.game.playerFaction &&
    Object.values(state.game.generals).filter(g => g.cityId === c.id && g.faction === c.owner && !g.dead && !g.captive).length >= 2)!;
  const at = state.cityHex[city.id];
  for (let q = at.q - 5; q <= at.q + 5; q++) for (let r = at.r - 5; r <= at.r + 5; r++) {
    const tile = state.tiles[hexKey({ q, r })];
    if (tile) { tile.ground = 'plain'; delete tile.bridge; }
  }
  city.garrison = 8000; city.reserve = 0; city.mix = { inf: 8000, arc: 0, cav: 0, nav: 0 };
  city.food = 4000; city.gold = 1000;
  const army = Object.values(state.armies)[0];
  Object.assign(army, neighbors(at)[3], { weapon: 'ram', troops: 3000, food: 180, morale: 100 });
  const attack = applyCommand(state, { type: 'army', armyId: army.id, action: 'attack', at });
  assert.ok(attack.ok, attack.message);
  return { state: attack.state, cityId: city.id, armyId: army.id };
};

/** 逐步结算设置上限，防止敌军移动导致死循环 */
const finish = (start: TacticalState): TacticalState => {
  let state = start;
  for (let i = 0; state.phase === 'ai'; i++) {
    assert.ok(i < 1000);
    state = advanceAi(state);
  }
  return state;
};

const fixture = siege();
const start = applyCommand(fixture.state, { type: 'end' }).state;
const original = serialize(start);
const prepared = advanceAi(start);
assert.ok(prepared.aiArmyIds.includes(`defense:city:${fixture.cityId}`));
assert.ok(Object.values(prepared.armies).some(a => a.home === fixture.cityId && a.faction !== prepared.game.playerFaction), '休整期城下有敌军也应出兵防守');
assert.equal(serialize(start), original, '不修改输入战局');
let defense: DefenseOrder | undefined;
let beforeDefense: TacticalState | undefined;
const shot = advanceAiBatch(prepared, Infinity, undefined, (before, order) => {
  beforeDefense = deserialize(serialize(before)); defense = order; return true;
});
assert.ok(defense && beforeDefense);
assert.equal(shot.phase, 'ai', '射击后暂停，不能提前切回玩家');
assert.ok(shot.armies[fixture.armyId].troops < prepared.armies[fixture.armyId].troops);
assert.ok(shot.messages.some(message => message.includes('放箭反击')));
assert.equal(serialize(finish(deserialize(serialize(shot)))), serialize(finish(start)), '射击中途读档不重放伤害');
assert.equal(serialize(advanceAiBatch(start, Infinity)), serialize(finish(start)), '批次与逐步战果及随机流一致');

const distant = siege();
Object.assign(distant.state.armies[distant.armyId], { q: distant.state.cityHex[distant.cityId].q + 5, r: distant.state.cityHex[distant.cityId].r });
const away = advanceAi(applyCommand(distant.state, { type: 'end' }).state);
assert.ok(!away.aiArmyIds.includes(`defense:city:${distant.cityId}`), '超出射程不放箭');
assert.ok(!Object.values(away.armies).some(a => a.home === distant.cityId), '四格外不打破休整期');

const empty = siege();
Object.assign(empty.state.game.cities[empty.cityId], { garrison: 0, reserve: 0, mix: { inf: 0, arc: 0, cav: 0, nav: 0 } });
assert.ok(!advanceAi(applyCommand(empty.state, { type: 'end' }).state).aiArmyIds.includes(`defense:city:${empty.cityId}`), '空城不凭空反击');

// 箭楼独立结算且不重复射击；目标歼灭后仍能正常完成回合。
const tower = siege();
const target = tower.state.armies[tower.armyId];
target.troops = 100;
const towerAt = { q: target.q - 1, r: target.r };
tower.state.facilities.watch = { id: 'watch', faction: tower.state.game.cities[tower.cityId].owner!, kind: 'tower', ...towerAt, hp: 800, progress: 3, food: 0 };
Object.assign(tower.state, { phase: 'ai', aiPrepared: true, aiArmyIds: ['defense:tower:watch'], aiIndex: 0 });
const destroyed = advanceAiBatch(tower.state, Infinity, undefined, () => true);
assert.equal(destroyed.armies[tower.armyId], undefined);
assert.equal(destroyed.aiIndex, 1);
assert.equal(finish(destroyed).phase, 'player');

const dom = new JSDOM('<main></main>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) {
  (globalThis as Record<string, unknown>)[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
const { TacticalController } = await import('../src/ui/tactical/game');
const { playDefense } = await import('../src/ui/tactical/strike');
const root = document.querySelector('main')!;
const host = document.createElement('div');
const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
host.appendChild(svg); root.appendChild(host);
const clear = playDefense(host, svg, beforeDefense!, shot, defense!, new Map());
assert.ok(svg.querySelector('.strike-flight'), '城防有箭束动画');
assert.equal(svg.querySelector('.strike-loss')?.textContent, '−' + (beforeDefense!.armies[fixture.armyId].troops - shot.armies[fixture.armyId].troops));
assert.match(host.textContent!, /放箭反击/);
clear(); assert.equal(host.querySelector('.defense-strike, .tac-act'), null);
host.remove();
saveGame(fixture.state, window.localStorage);
const controller = new TacticalController(root);
const view = controller as unknown as { state: TacticalState; paused: boolean };
try {
  root.querySelector<HTMLButtonElement>('[data-ui="end"]')!.click();
  assert.equal(root.querySelector('.date-badge')?.textContent, '敌军行动中');
  assert.ok(root.querySelector<HTMLButtonElement>('[data-ui="end"]')!.disabled);
  let sawDefense = false, sawMarch = false, sawAttack = false;
  const deadline = performance.now() + 20000;
  while (view.state.phase === 'ai') {
    assert.ok(performance.now() < deadline && !view.paused, '敌军应完成回合且没有异常暂停');
    sawDefense ||= !!root.querySelector('.defense-strike');
    sawMarch ||= !!root.querySelector('.tac-fx-route');
    sawAttack ||= !!root.querySelector('.strike:not(.defense-strike)');
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  assert.ok(sawDefense, '控制器应播放城防射击');
  assert.ok(sawMarch, '出城敌军应向攻城部队行军');
  assert.ok(sawAttack, '敌军应移动后攻击');
  assert.equal(view.state.turn, fixture.state.turn + 1, '只结算一次月末');
  assert.ok(!root.querySelector<HTMLButtonElement>('[data-ui="end"]')!.disabled);
  assert.deepEqual(JSON.parse(serialize(view.state)), JSON.parse(serialize(finish(start))), '动画时序不改变战果');
  console.log('enemy-turn-check: 攻城后守军出击、射击/行军/交锋动画、范围与空城边界、读档与批处理一致性通过');
} finally { controller.destroy(); dom.window.close(); }
