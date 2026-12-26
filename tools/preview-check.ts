import assert from 'node:assert/strict';
import { createTacticalGame, suggestDeployment } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { cloneState, serialize } from '../src/core/tactical/state';
import { pendingView, waitGain } from '../src/core/tactical/hints';
import { attackPreview, damage } from '../src/core/tactical/combat';
import { Rng } from '../src/core/rng';
import { WEAPONS, type Command } from '../src/core/tactical/types';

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
  assert.ok(view.notes.join().includes(`燃烧${duration === 3 ? '三' : '两'}个月`), '火计预览应考虑军师燎原');
}

for (const weapon of ['spear', 'ram'] as const) for (const tactic of [false, true]) for (const hp of [40, 600]) {
  const state = cloneState(base), army = state.armies[armyId];
  army.weapon = weapon;
  const faction = Object.keys(state.game.factions).find(id => id !== army.faction)!;
  state.facilities.target = { id: 'target', faction, kind: 'depot', q: 1, r: 0, progress: 2, hp, food: 0 };
  const command: Command = { type: 'army', armyId, action: tactic ? 'tactic' : 'attack', at: { q: 1, r: 0 } };
  const before = serialize(state), preview = attackPreview(state, army, command.at!, tactic);
  const view = pendingView(state, command);
  if (tactic && weapon === 'spear') {
    assert.equal(pendingView(state, { ...command, action: 'attack' }).tactic, null);
    assert.match(view.error ?? '', /只能对敌方部队使用/);
    assert.equal(applyCommand(state, command).ok, false);
    assert.equal(serialize(state), before);
    continue;
  }
  assert.equal(view.title, tactic ? `${WEAPONS[weapon].tactic} · 粮站` : '普攻 粮站', '设施目标也必须显示实际战法与目标名');
  assert.equal(serialize(state), before);
  const result = applyCommand(state, command);
  assert.ok(result.ok, result.message);
  const loss = hp - (result.state.facilities.target?.hp ?? 0);
  assert.ok(preview.includes(`耐久约 ${loss}`), '设施预览应匹配实际耐久损失并受剩余耐久限制');
}

for (const defense of [0, 5, 500]) for (const tactic of [false, true]) {
  const state = cloneState(base), army = state.armies[armyId];
  if (tactic) army.weapon = 'ram';
  const city = state.game.cities.wancheng;
  state.tiles['1,0'].cityId = city.id;
  state.cityHex[city.id] = { q: 1, r: 0 };
  city.defense = defense; city.garrison = 50; city.reserve = 25;
  city.mix = { inf: 50, cav: 0, arc: 0, nav: 0 };
  const command: Command = { type: 'army', armyId, action: tactic ? 'tactic' : 'attack', at: { q: 1, r: 0 } };
  const preview = attackPreview(state, army, command.at!, tactic);
  const view = pendingView(state, command);
  assert.equal(view.title, tactic ? `${WEAPONS[army.weapon].tactic} · ${city.name}` : `普攻 ${city.name}`, '攻城确认卡不能把战法标为普攻');
  assert.ok(view.notes.join().includes(tactic ? '20 气力' : '消耗本月行动'), '破城后压制守军仍须预告行动和气力成本');
  const result = applyCommand(state, command);
  assert.equal(result.state.armies[armyId].energy, army.energy - (tactic ? 20 : 0));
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

// 推击受阻和推入火格都会立即追加伤亡，预览区间须涵盖同一军令的全部目标损失
for (const weapon of ['spear', 'horse', 'ship'] as const) for (const outcome of ['open', 'blocked', 'fire'] as const) for (const troops of [1, 500, 5000]) for (const fireProtection of [false, true]) {
  const scenario = cloneState(base), a = scenario.armies[armyId];
  a.weapon = weapon;
  a.troops = 3000;
  const opposing = Object.values(scenario.game.generals).find(g => g.faction && g.faction !== a.faction && !g.dead && !g.captive)!;
  opposing.cityId = null;
  opposing.skills = [];
  scenario.armies.enemy = { ...a, id: 'enemy', q: 1, r: 0, faction: opposing.faction!, officers: [opposing.id], morale: 100, troops };
  if (fireProtection) {
    const helpers = Object.values(scenario.game.generals).filter(g => g.faction === opposing.faction && g.id !== opposing.id && !g.dead && !g.captive).slice(0, 2);
    assert.equal(helpers.length, 2);
    for (const g of helpers) { g.cityId = null; g.skills = []; }
    helpers[1].skills = ['huobei'];
    scenario.armies.enemy.officers.push(...helpers.map(g => g.id));
  }
  for (let q = 0; q <= 2; q++) scenario.tiles[`${q},0`] = { q, r: 0, ground: weapon === 'ship' ? 'water' : 'plain' };
  if (outcome === 'blocked') scenario.facilities.barrier = { id: 'barrier', q: 2, r: 0, kind: 'barrier', faction: a.faction, hp: 500, progress: 1, food: 0 };
  if (outcome === 'fire') scenario.fires['2,0'] = { q: 2, r: 0, expires: scenario.turn + 2 };
  const before = serialize(scenario);
  const preview = attackPreview(scenario, a, scenario.armies.enemy, true);
  const interval = preview.match(/预计伤亡 (\d+)～(\d+)/)!;
  assert.ok(interval);
  assert.equal(serialize(scenario), before, '附加伤亡预览也不能抽随机或改状态');
  for (const seed of [1, 7, 19, 42]) {
    const state = cloneState(scenario);
    state.game.rng = new Rng(seed);
    const result = applyCommand(state, { type: 'army', armyId, action: 'tactic', at: { q: 1, r: 0 } });
    assert.ok(result.ok, result.message);
    const loss = troops - (result.state.armies.enemy?.troops ?? 0);
    assert.ok(loss >= Number(interval[1]) && loss <= Number(interval[2]), `${weapon}/${outcome} 实际伤亡 ${loss} 须落在 ${preview} 内`);
  }
}

const flankState = cloneState(counterState), ranged = flankState.armies[armyId], target = flankState.armies.enemy;
ranged.weapon = 'bow';
target.q = 2; target.r = 0; target.troops = 5000;
flankState.tiles['2,0'] = { q: 2, r: 0, ground: 'plain' };
const unassisted = damage(flankState, ranged, target);
flankState.armies.ally = { ...ranged, id: 'ally', q: 3, r: 0 };
assert.equal(damage(flankState, ranged, target), unassisted, '远程攻击不享受夹击加伤');
assert.doesNotMatch(attackPreview(flankState, ranged, target), /夹击/, '远程预览不能显示未生效的夹击加成');
ranged.q = 1; ranged.weapon = 'spear';
assert.match(attackPreview(flankState, ranged, target), /夹击 \+15%/, '近战夹击提示继续保留');
console.log('preview-check: 待命、火期、设施/城市伤害、随机伤害下反击风险、推击附加伤亡、远程夹击提示及预览只读通过');
