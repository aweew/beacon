import assert from 'node:assert/strict';
import { createTacticalGame, suggestDeployment } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { cloneState, serialize } from '../src/core/tactical/state';
import { pendingView, waitGain } from '../src/core/tactical/hints';
import { attackPreview, damage } from '../src/core/tactical/combat';
import { Rng } from '../src/core/rng';
import type { Command } from '../src/core/tactical/types';

const initial = createTacticalGame(42);
const suggestion = suggestDeployment(initial, 'xuchang')!;
const deployment = applyCommand(initial, { type: 'deploy', cityId: 'xuchang', officers: [suggestion.officer.id], weapon: 'spear', troops: 1000, food: 100, at: suggestion.at });
assert.ok(deployment.ok, deployment.message);
const base = deployment.state, armyId = Object.keys(base.armies)[0];
Object.assign(base.armies[armyId], { q: 0, r: 0 });
base.tiles['0,0'] = { q: 0, r: 0, ground: 'plain' };
base.tiles['1,0'] = { q: 1, r: 0, ground: 'plain' };

for (const camp of [false, true]) for (const energy of [0, 90, 99, 100]) for (const morale of [80, 98, 100]) {
  const state = cloneState(base), army = state.armies[armyId];
  army.energy = energy; army.morale = morale;
  state.game.generals[army.officers[0]].skills = ['guli'];
  if (camp) state.facilities.camp = { id: 'camp', faction: army.faction, kind: 'camp', q: 1, r: 0, progress: 2, hp: 700, food: 0 };
  const before = serialize(state);
  const gain = waitGain(state, army);
  const command: Command = { type: 'army', armyId, action: 'wait' };
  const view = pendingView(state, command);
  assert.equal(serialize(state), before, '预览不得修改状态或随机流');
  const result = applyCommand(state, command);
  assert.ok(result.ok, result.message);
  assert.equal(gain.energy, result.state.armies[armyId].energy - energy, '待命气力预览应等于实际增量');
  assert.equal(gain.morale, result.state.armies[armyId].morale - morale, '待命士气预览应等于实际增量');
  assert.ok(view.title.includes(`气力 +${gain.energy}`));
  if (gain.morale) assert.ok(view.notes.join().includes(`士气 +${gain.morale}`));
}

for (const wildfire of [false, true]) {
  const state = cloneState(base), army = state.armies[armyId];
  const extras = Object.values(state.game.generals).filter(g => g.faction === army.faction && !army.officers.includes(g.id)).slice(0, 2);
  army.officers.push(...extras.map(g => g.id));
  for (const g of extras) g.cityId = null;
  extras[1].skills = wildfire ? ['huoji', 'liaoyuan'] : ['huoji'];
  const command: Command = { type: 'army', armyId, action: 'fire', at: { q: 1, r: 0 } };
  const before = serialize(state), view = pendingView(state, command);
  assert.equal(serialize(state), before);
  const result = applyCommand(state, command);
  assert.ok(result.ok, result.message);
  const duration = result.state.fires['1,0'].expires - state.turn;
  assert.ok(view.notes.join().includes(`燃烧${duration === 3 ? '三' : '两'}旬`), '火计预览应考虑军师燎原');
}

for (const weapon of ['spear', 'ram'] as const) for (const tactic of [false, true]) for (const hp of [40, 600]) {
  const state = cloneState(base), army = state.armies[armyId];
  army.weapon = weapon;
  const faction = Object.keys(state.game.factions).find(id => id !== army.faction)!;
  state.facilities.target = { id: 'target', faction, kind: 'depot', q: 1, r: 0, progress: 2, hp, food: 0 };
  const command: Command = { type: 'army', armyId, action: tactic ? 'tactic' : 'attack', at: { q: 1, r: 0 } };
  const before = serialize(state), preview = attackPreview(state, army, command.at!, tactic);
  assert.equal(serialize(state), before);
  const result = applyCommand(state, command);
  assert.ok(result.ok, result.message);
  const loss = hp - (result.state.facilities.target?.hp ?? 0);
  assert.ok(preview.includes(`耐久约 ${loss}`), '设施预览应匹配实际耐久损失并受剩余耐久限制');
}

for (const defense of [0, 5, 500]) for (const tactic of [false, true]) {
  const state = cloneState(base), army = state.armies[armyId];
  const city = state.game.cities.wancheng;
  state.tiles['1,0'].cityId = city.id;
  state.cityHex[city.id] = { q: 1, r: 0 };
  city.defense = defense; city.garrison = 50; city.reserve = 25;
  city.mix = { inf: 50, cav: 0, arc: 0, nav: 0 };
  const command: Command = { type: 'army', armyId, action: tactic ? 'tactic' : 'attack', at: { q: 1, r: 0 } };
  const preview = attackPreview(state, army, command.at!, tactic);
  const result = applyCommand(state, command);
  assert.ok(result.ok, result.message);
  const after = result.state.game.cities[city.id];
  if (defense) assert.ok(preview.includes(`耐久约 ${defense - after.defense}`));
  else assert.ok(preview.includes(`守军约 ${75 - after.garrison - after.reserve} 人`), '守军预览包含藏兵且不超额');
}

const counterState = cloneState(base), attacker = counterState.armies[armyId];
const enemy = Object.values(counterState.game.generals).find(g => g.faction && g.faction !== attacker.faction && !g.dead && !g.captive)!;
enemy.cityId = null;
counterState.armies.enemy = { ...attacker, id: 'enemy', q: 1, r: 0, faction: enemy.faction!, officers: [enemy.id], morale: 100 };
const defender = counterState.armies.enemy;
defender.troops = damage(counterState, attacker, defender);
const beforeCounterPreview = serialize(counterState);
assert.match(attackPreview(counterState, attacker, defender), /可能反击/, '随机伤害较低时敌军可能存活，不能承诺无反击');
assert.equal(serialize(counterState), beforeCounterPreview, '反击预览不读取随机数');
let counters = 0, kills = 0;
for (let seed = 1; seed <= 40; seed++) {
  const state = cloneState(counterState);
  state.game.rng = new Rng(seed);
  const result = applyCommand(state, { type: 'army', armyId, action: 'attack', at: defender });
  assert.ok(result.ok);
  if (result.state.armies[armyId].troops < attacker.troops) counters++;
  if (!result.state.armies.enemy) kills++;
}
assert.ok(counters > 0 && kills > 0, '同一预览范围内既有存活反击，也有击溃');
defender.morale = 0;
assert.match(attackPreview(counterState, attacker, defender), /无反击/, '溃退部队不能反击');
defender.morale = 1;
assert.match(attackPreview(counterState, attacker, defender), /无反击/, '即使最低伤害也会打空士气时不反击');
defender.morale = 100;
defender.counter = false;
assert.match(attackPreview(counterState, attacker, defender), /无反击/, '已经消耗反击机会时不反击');
defender.counter = true;
defender.troops = Math.round(damage(counterState, attacker, defender) * .95);
assert.match(attackPreview(counterState, attacker, defender), /无反击/, '最低伤害也能击溃时不反击');
console.log('preview-check: 待命、火期、设施/城市伤害、随机伤害下反击风险及预览只读通过');
