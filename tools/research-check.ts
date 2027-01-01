import assert from 'node:assert/strict';
import { createTacticalGame, suggestDeployment } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { cloneState, deserialize, serialize } from '../src/core/tactical/state';
import { cityGenerals } from '../src/core/engine';
import { TECHS, apMax, researchError, weaponCost, buildCost, type TechId } from '../src/core/tactical/tech';
import { armyMp, canAttack, damage, resolveAttack, strategyChance } from '../src/core/tactical/combat';
import { advanceAi } from '../src/core/tactical/turn';
import { neighbors, hexKey } from '../src/core/tactical/grid';
import { pendingView } from '../src/core/tactical/hints';
import { FACILITIES, type FacilityKind, type Command } from '../src/core/tactical/types';

const base = createTacticalGame(42);
base.realm.skill = 1000;
const original = serialize(base);
for (const id of ['unknown', 'toString', 'constructor', '__proto__']) {
  assert.equal(researchError(base, id as TechId), '未知科技');
  const result = applyCommand(base, { type: 'research', tech: id as TechId });
  assert.equal(result.ok, false);
  assert.equal(result.state, base);
  assert.equal(serialize(base), original);
}
for (const tech of Object.values(TECHS)) {
  const state = createTacticalGame(42);
  if (tech.requires) {
    state.realm.skill = tech.cost;
    assert.match(researchError(state, tech.id)!, /须先研发/);
    state.realm.techs.push(tech.requires);
  }
  state.realm.skill = tech.cost - 1;
  const before = serialize(state);
  assert.equal(applyCommand(state, { type: 'research', tech: tech.id }).ok, false);
  assert.equal(serialize(state), before, '技巧不足不能改变状态');
  state.realm.skill = tech.cost;
  const result = applyCommand(state, { type: 'research', tech: tech.id });
  assert.ok(result.ok);
  assert.equal(result.state.realm.skill, 0, '恰好够费用时精确扣减');
  assert.equal(result.state.realm.ap, state.realm.ap, '研发不消耗政令');
  assert.equal(result.state.realm.techs.filter(id => id === tech.id).length, 1);
  assert.equal(applyCommand(result.state, { type: 'research', tech: tech.id }).ok, false, '重复研发不能再扣费');
}
console.log('research-check: 未知/原型属性科技、十八项前置与费用边界、重复研发和政令保持通过');

let upgraded = createTacticalGame(42);
assert.equal(apMax(upgraded), 6, '三城初始政令上限为 6');
upgraded.realm.skill = 1000;
for (const tech of Object.values(TECHS)) {
  const result = applyCommand(upgraded, { type: 'research', tech: tech.id });
  assert.ok(result.ok, result.message);
  upgraded = result.state;
}
assert.equal(upgraded.realm.skill, 130, '完整科技树共消耗 870 技巧');
assert.equal(Object.values(TECHS).filter(t => !t.requires).length, 6, '六条路线可独立起步');
assert.deepEqual(deserialize(serialize(upgraded)).realm, upgraded.realm, '完整科技树可存读');
assert.equal(apMax(upgraded), 8, '三城尚书台将政令上限从 6 提升至 8');
const player = upgraded.game.playerFaction;
const enemy = Object.keys(upgraded.game.factions).find(id => id !== player)!;
assert.equal(weaponCost(upgraded, player, 600), 300);
assert.equal(weaponCost(upgraded, enemy, 600), 600, '敌军不享受器械折扣');
assert.equal(buildCost(upgraded, player, 200), 120);
assert.equal(buildCost(upgraded, enemy, 200), 200, '敌军不享受修筑折扣');
assert.equal(armyMp(upgraded, player, 'spear'), armyMp(upgraded, enemy, 'spear') + 1, '斥候仅增加玩家移动力');
const suggestion = suggestDeployment(upgraded, 'xuchang')!;
const gold = upgraded.game.cities.xuchang.gold;
const deployed = applyCommand(upgraded, { type: 'deploy', cityId: 'xuchang', officers: [suggestion.officer.id], weapon: 'ram', troops: 1000, food: 100, at: suggestion.at });
assert.ok(deployed.ok, deployed.message);
const army = Object.values(deployed.state.armies)[0];
assert.equal(deployed.state.game.cities.xuchang.gold, gold, '出征使用库存器械，不重复收取制造费');
deployed.state.realm.ap = 0;
deployed.state.phase = 'ai'; deployed.state.aiPrepared = true; deployed.state.aiArmyIds = [];
const renewed = advanceAi(deployed.state);
assert.equal(renewed.realm.ap, 8, '月末按科技后的上限恢复政令');
assert.equal(renewed.armies[army.id].mp, armyMp(renewed, player, 'ram', army.officers), '月末按科技恢复部队移动力');
for (const city of Object.values(renewed.game.cities)) city.owner = player;
assert.equal(apMax(renewed), 12, '全图占领仍不突破政令上限');
console.log('research-check: 完整研发、阵营隔离、器械库存出征、月末政令/移动力恢复及上限通过');

const monthlyBase = createTacticalGame(42);
monthlyBase.phase = 'ai'; monthlyBase.aiPrepared = true; monthlyBase.aiArmyIds = [];
for (const city of Object.values(monthlyBase.game.cities)) { city.gold = 2000; city.food = 2000; }
for (const month of [4, 8, 10]) {
  monthlyBase.game.month = month - 1;
  const monthlyTech = cloneState(monthlyBase);
  monthlyTech.realm.techs = ['tuntian', 'junshu'];
  const normalMonth = advanceAi(monthlyBase), boostedMonth = advanceAi(monthlyTech);
  for (const city of Object.values(monthlyBase.game.cities)) {
    let goldGain = 0, foodGain = 0;
    if (city.kind === 'city' && city.owner === monthlyBase.game.playerFaction) {
      const officers = cityGenerals(monthlyBase.game, city.id).filter(g => g.faction === city.owner);
      const income = city.commerce / 20 + officers.reduce((sum, general) => sum + general.pol, 0) / 40;
      if (month === 4) goldGain = (Math.round(income * 1.2) - Math.round(income)) * 12;
      if (month === 10) foodGain = (Math.round(city.agriculture / 2 * 1.2) - Math.round(city.agriculture / 2)) * 12;
    }
    assert.equal(boostedMonth.game.cities[city.id].gold - normalMonth.game.cities[city.id].gold, goldGain, `${city.id} 均输仅加成玩家城市四月收入`);
    assert.equal(boostedMonth.game.cities[city.id].food - normalMonth.game.cities[city.id].food, foodGain, `${city.id} 屯田仅加成玩家城市农业粮收入`);
  }
  assert.equal(boostedMonth.game.turnCount, 1);
  assert.equal(boostedMonth.game.month, monthlyBase.game.month + 1);
  assert.deepEqual(boostedMonth.game.generals, normalMonth.game.generals, '收入科技不改变俸禄引起的忠诚、行动重置和官职结算');
  assert.equal(monthlyBase.turn, 0, '月结不修改原始输入');
}
console.log('research-check: 月结金粮加成、全部据点阵营隔离及武将结算一致通过');

// 月收入、驻兵粮耗和随军补给分别检查，避免相互抵消。
const economy = cloneState(monthlyBase);
economy.game.month = 6;
economy.realm.techs = ['shisi', 'changping', 'taixue', 'canglin'];
for (const city of Object.values(economy.game.cities)) {
  city.garrison = 10000;
  city.reserve = 0;
}
const regular = advanceAi(monthlyBase);
const settled = advanceAi(economy);
assert.equal(settled.realm.skill, regular.realm.skill + 3);
for (const city of Object.values(economy.game.cities)) {
  const owned = city.owner === player;
  const income = owned && city.kind === 'city';
  const ration = cityGenerals(economy.game, city.id).some(g => g.faction === city.owner && g.skills.includes('jieliang')) ? .9 : 1;
  const after = settled.game.cities[city.id];
  const normal = regular.game.cities[city.id];
  assert.equal(after.gold - normal.gold, income ? 5 : 0);
  assert.equal(after.food, city.food + (income ? 25 : 0) - (city.owner ? Math.ceil((owned ? 90 : 100) * ration) : 0));
}
for (const [food, morale, remaining, expected] of [[100, 60, 91, 63], [100, 99, 91, 100], [0, 60, 0, 50]]) {
  const supply = cloneState(deployed.state);
  supply.realm.techs = ['zhuanyun', 'laojun'];
  for (const city of Object.values(supply.game.cities)) city.food = 0;
  supply.game.month = 6;
  supply.armies[army.id].food = food;
  supply.armies[army.id].morale = morale;
  for (const id of army.officers) supply.game.generals[id].skills = [];
  const next = advanceAi(supply).armies[army.id];
  assert.equal(next.food, remaining);
  assert.equal(next.morale, expected);
}
console.log('research-check: 财赋与后勤月结、足粮、断粮和士气上限通过');

// 同一战场和随机流比较研发前后伤亡，排除武将特技、宝物、地形与反击干扰
const battle = cloneState(deployed.state);
battle.realm.techs = [];
battle.game.treasures = {};
const archer = battle.armies[army.id];
Object.assign(archer, { q: 0, r: 0, weapon: 'bow', troops: 10000, morale: 100, ap: true, energy: 100 });
const foe = Object.values(battle.game.generals).find(g => g.faction && g.faction !== player && !g.dead && !g.captive)!;
foe.cityId = null;
battle.armies.target = { ...archer, id: 'target', q: 2, faction: foe.faction!, officers: [foe.id], counter: false };
for (const officer of [battle.game.generals[archer.officers[0]], foe]) {
  officer.skills = []; officer.int = 70;
}
for (let q = 0; q <= 2; q++) battle.tiles[`${q},0`] = { q, r: 0, ground: 'plain' };
for (const tech of ['qiangnu', 'jinglian'] as const) for (const playerAttacks of [true, false]) {
  const plain = cloneState(battle), trained = cloneState(battle);
  trained.realm.techs = [tech];
  const attackerId = playerAttacks ? archer.id : 'target', defenderId = playerAttacks ? 'target' : archer.id;
  const expectedRatio = tech === 'qiangnu' && playerAttacks ? 1.1 : tech === 'jinglian' && !playerAttacks ? .92 : 1;
  const before = serialize(trained);
  assert.ok(canAttack(trained, trained.armies[attackerId], trained.armies[defenderId]), '双方均在合法弩兵射程内');
  const baseline = damage(plain, plain.armies[attackerId], plain.armies[defenderId]);
  const boosted = damage(trained, trained.armies[attackerId], trained.armies[defenderId]);
  assert.ok(Math.abs(boosted - baseline * expectedRatio) <= 1, `${tech} 的阵营与攻防方向正确`);
  assert.equal(serialize(trained), before, '伤害预览不改变战局或随机流');
  const troops = plain.armies[defenderId].troops;
  resolveAttack(plain, plain.armies[attackerId], plain.armies[defenderId], false);
  resolveAttack(trained, trained.armies[attackerId], trained.armies[defenderId], false);
  const normalLoss = troops - plain.armies[defenderId].troops;
  const trainedLoss = troops - trained.armies[defenderId].troops;
  assert.ok(Math.abs(trainedLoss - normalLoss * expectedRatio) <= 2, `${tech} 实际攻击伤亡符合加成与取整范围`);
}
for (const [weapon, tech] of [['spear', 'changqiang'], ['halberd', 'daji'], ['horse', 'tuqi']] as const) {
  const melee = cloneState(battle);
  const ally = melee.armies[archer.id], target = melee.armies.target;
  target.q = 1;
  ally.weapon = target.weapon = weapon;
  const normal = damage(melee, ally, target), incoming = damage(melee, target, ally);
  melee.realm.techs = [tech];
  assert.ok(Math.abs(damage(melee, ally, target) - normal * 1.1) <= 1, tech);
  assert.equal(damage(melee, target, ally), incoming);
  melee.realm.techs = ['qiangnu'];
  assert.equal(damage(melee, ally, target), normal);
}
const strategist = cloneState(battle);
strategist.realm.techs = ['bingfa'];
assert.ok(Math.abs(strategyChance(strategist, strategist.armies[archer.id], strategist.armies.target) - strategyChance(battle, archer, battle.armies.target) - .1) < 1e-12, '兵法使玩家计略成功率提高十个百分点');
assert.equal(strategyChance(strategist, strategist.armies.target, strategist.armies[archer.id]), strategyChance(battle, battle.armies.target, archer), '敌方施计不能使用玩家兵法');
strategist.game.generals[archer.officers[0]].int = 100;
strategist.game.generals[foe.id].int = 0;
assert.equal(strategyChance(strategist, strategist.armies[archer.id], strategist.armies.target), .8, '高智力叠加兵法仍遵守八成上限');
console.log('research-check: 强弩/精练实际伤亡、攻防阵营隔离、预览只读与兵法概率上限通过');

for (const discounted of [false, true]) for (const kind of Object.keys(FACILITIES) as FacilityKind[]) {
  let state = cloneState(deployed.state);
  state.phase = 'player';
  state.realm.techs = discounted ? ['chihou', 'bingfa', 'yingzhai'] : [];
  const builder = state.armies[army.id];
  const at = neighbors(builder).find(h => state.tiles[hexKey(h)] && !state.tiles[hexKey(h)].cityId && state.tiles[hexKey(h)].ground !== 'water')!;
  assert.ok(at);
  const def = FACILITIES[kind], cost = buildCost(state, builder.faction, def.cost);
  const command: Command = { type: 'army', armyId: builder.id, action: 'build', facility: kind, at };
  state.game.cities[builder.home].gold = cost;
  const poor = cloneState(state);
  poor.game.cities[builder.home].gold = cost - 1;
  const beforePoor = serialize(poor);
  assert.match(applyCommand(poor, command).message, /城市金不足/);
  assert.equal(serialize(poor), beforePoor);
  const before = serialize(state), view = pendingView(state, command);
  assert.equal(view.error, null);
  assert.ok(view.notes.join().includes(`费金 ${cost}`));
  assert.ok(view.notes.join().includes(`工期 ${def.steps} 个月`));
  assert.equal(serialize(state), before, '修筑预览不改变状态');
  const result = applyCommand(state, command);
  assert.ok(result.ok, result.message);
  state = result.state;
  const id = Object.values(state.facilities).find(f => hexKey(f) === hexKey(at))!.id;
  assert.equal(state.facilities[id].progress, 0, '开工当月不立即完工');
  assert.equal(state.game.cities[builder.home].gold, 0, '开工一次扣清总费用');
  assert.equal(state.armies[builder.id].ap, false);
  state.armies[builder.id].ap = true;
  assert.match(applyCommand(state, command).message, /正在施工/);
  for (let month = 1; month <= def.steps; month++) {
    // 模拟敌方行动队列已经耗尽，经过真实月结入口推进施工
    state.phase = 'ai'; state.aiPrepared = true; state.aiArmyIds = []; state.aiIndex = 0;
    state = advanceAi(state);
    assert.equal(state.facilities[id].progress, month, '每次月结只增加一个月');
    state = deserialize(serialize(state));
    assert.equal(state.facilities[id].progress, month, '存读档不增加施工进度');
  }
  assert.ok(state.messages.some(message => message.includes(`${def.name}（`) && message.includes('竣工')));
  state.armies[builder.id].ap = true;
  const completed = serialize(state);
  assert.match(applyCommand(state, command).message, /不能继续修筑/);
  assert.equal(serialize(state), completed);
}
console.log('research-check: 四类设施原价/折扣、一次扣费、1–3月施工、读档续建和重复开工拒绝通过');
