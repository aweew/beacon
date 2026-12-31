import assert from 'node:assert/strict';
import { createTacticalGame, deployOfficers, deployTiles, suggestDeployment } from '../src/core/tactical/world';
import { applyCommand, commandError } from '../src/core/tactical/commands';
import { advanceAi } from '../src/core/tactical/turn';
import { cloneState, deserialize, serialize } from '../src/core/tactical/state';
import { EQUIPMENT, EQUIPMENT_IDS, equippedTroopLimit, productionCapacity, productionCost, productionOfficers } from '../src/core/tactical/armaments';
import { hurt } from '../src/core/tactical/combat';
import type { Command, Equipment, TacticalState } from '../src/core/tactical/types';

const base = createTacticalGame(42);
const cityId = 'xuchang', player = base.game.playerFaction;
/** 每例使用独立战局，避免库存及武将行动互相污染 */
const copy = () => cloneState(base, true);
/** 跳过敌军军令，仅走真实月末结算 */
const settle = (s: TacticalState): TacticalState => {
  const next = cloneState(s, true);
  next.phase = 'ai'; next.aiPrepared = true; next.aiArmyIds = []; next.aiIndex = 0;
  return advanceAi(next);
};
/** 使用真实督造武将生成订单 */
const order = (s: TacticalState, weapon: Equipment = 'spear', amount = 3000): Extract<Command, { type: 'produce' }> => ({
  type: 'produce', cityId, generalId: productionOfficers(s, cityId)[0].id, weapon, amount,
});
/** 由实际地形和当前武将产生出征军令 */
const deploy = (s: TacticalState, weapon: Equipment): Extract<Command, { type: 'deploy' }> => ({
  type: 'deploy', cityId, officers: [deployOfficers(s, cityId)[0].id], weapon, troops: 1000, food: 100,
  at: deployTiles(s, cityId, weapon)[0],
});
let groups = 0;
/** 输出覆盖分组 */
const check = (name: string, run: () => void): void => { run(); groups++; console.log('ok - ' + name); };

check('生产原子扣费、消耗军令及武将行动，延迟到月末且只入库一次', () => {
  const s = copy(), cmd = order(s), before = serialize(s), stock = s.arsenals[cityId].stock.spear;
  const result = applyCommand(s, cmd);
  assert.ok(result.ok, result.message);
  assert.equal(serialize(s), before);
  assert.equal(result.state.game.cities[cityId].gold, s.game.cities[cityId].gold - 150);
  assert.equal(result.state.realm.ap, s.realm.ap - 1);
  assert.equal(result.state.game.generals[cmd.generalId].acted, true);
  assert.equal(result.state.arsenals[cityId].stock.spear, stock);
  assert.equal(result.state.arsenals[cityId].order?.due, s.turn + 1);
  assert.equal(applyCommand(result.state, cmd).ok, false);
  assert.equal(applyCommand(result.state, cmd, s.revision).ok, false);
  const loaded = deserialize(serialize(result.state));
  const next = settle(loaded);
  assert.equal(next.arsenals[cityId].stock.spear, stock + 3000);
  assert.equal(next.arsenals[cityId].order, undefined);
  assert.equal(settle(next).arsenals[cityId].stock.spear, stock + 3000);
});

check('非法数量、原型属性、无钱、无军令、敌城及错误督造拒绝且无副作用', () => {
  for (const amount of [0, -1, .5, NaN, Infinity, 999, 1001, Number.MAX_SAFE_INTEGER]) {
    const s = copy(), before = serialize(s);
    assert.equal(applyCommand(s, order(s, 'spear', amount)).ok, false);
    assert.equal(serialize(s), before);
  }
  for (const weapon of ['toString', '__proto__', 'supply', 'constructor']) {
    const s = copy(); assert.equal(applyCommand(s, { ...order(s), weapon } as Command).ok, false);
  }
  for (const mutate of [
    (s: TacticalState) => { s.game.cities[cityId].gold = 149; },
    (s: TacticalState) => { s.realm.ap = 0; },
    (s: TacticalState) => { s.phase = 'ai'; },
  ]) {
    const s = copy(), cmd = order(s); mutate(s); const before = serialize(s);
    assert.equal(applyCommand(s, cmd).ok, false); assert.equal(serialize(s), before);
  }
  const s = copy(), cmd = order(s);
  assert.equal(applyCommand(s, { ...cmd, cityId: 'wancheng' }).ok, false);
  assert.equal(applyCommand(s, { ...cmd, generalId: 'missing' }).ok, false);
  s.game.cities[cityId].gold = 150;
  assert.equal(applyCommand(s, cmd).state.game.cities[cityId].gold, 0);
});

check('统一兵员、库存边界、普通兵装伤亡回收、器械按台且出征不收制造费', () => {
  for (const weapon of ['spear', 'halberd', 'bow', 'horse', 'ram', 'catapult'] as const) {
    const s = copy(), c = s.game.cities[cityId];
    c.mix = { inf: c.garrison, cav: 0, arc: 0, nav: 0 };
    const cmd = deploy(s, weapon), stock = s.arsenals[cityId].stock[weapon];
    const result = applyCommand(s, cmd); assert.ok(result.ok, result.message);
    const next = result.state, a = Object.values(next.armies)[0], unit = EQUIPMENT[weapon].batch === 1;
    assert.equal(next.game.cities[cityId].gold, c.gold);
    assert.equal(next.game.cities[cityId].garrison, c.garrison - 1000);
    assert.equal(next.arsenals[cityId].stock[weapon], stock - (unit ? 1 : 1000));
    hurt(next, a, 300);
    const entered = applyCommand(next, { type: 'army', armyId: a.id, action: 'enter', at: next.cityHex[cityId] });
    assert.ok(entered.ok, entered.message);
    assert.equal(entered.state.arsenals[cityId].stock[weapon], stock - (unit ? 0 : 300));
    assert.equal(entered.state.game.cities[cityId].garrison, c.garrison - 300);
    s.arsenals[cityId].stock[weapon] = unit ? 0 : 999;
    assert.match(commandError(s, cmd)!, /库存不足/);
    s.arsenals[cityId].stock[weapon] = unit ? 1 : 1000;
    assert.equal(commandError(s, cmd), null);
  }
});

check('击溃不返库；占城继承库存、取消原订单并返还随军兵装', () => {
  const s = applyCommand(copy(), deploy(base, 'spear')).state;
  const a = Object.values(s.armies)[0], stock = s.arsenals[cityId].stock.spear;
  const killed = cloneState(s, true);
  hurt(killed, killed.armies[a.id], 1000);
  assert.equal(killed.armies[a.id], undefined);
  assert.equal(killed.arsenals[cityId].stock.spear, stock);
  const enemy = Object.values(s.game.cities).find(c => c.kind === 'city' && c.owner && c.owner !== player)!;
  const pos = deployTiles(s, enemy.id, 'spear')[0];
  Object.assign(a, pos);
  enemy.garrison = 0; enemy.mix = { inf: 0, cav: 0, arc: 0, nav: 0 }; enemy.reserve = 0; enemy.defense = 0;
  const targetStock = s.arsenals[enemy.id].stock.spear;
  s.arsenals[enemy.id].order = { weapon: 'ram', amount: 1, generalId: a.officers[0], faction: enemy.owner!, due: s.turn + 1 };
  const entered = applyCommand(s, { type: 'army', armyId: a.id, action: 'enter', at: s.cityHex[enemy.id] });
  assert.ok(entered.ok, entered.message);
  assert.equal(entered.state.arsenals[enemy.id].order, undefined);
  assert.equal(entered.state.arsenals[enemy.id].stock.spear, targetStock + 1000);
});

check('旧档补库幂等、野外部队不重复补发；损坏库存和订单拒绝导入', () => {
  const field = applyCommand(copy(), deploy(base, 'spear')).state;
  const legacy = JSON.parse(serialize(field)); delete legacy.arsenals; delete legacy.equipmentVersion;
  const migrated = deserialize(JSON.stringify(legacy));
  assert.deepEqual(migrated.armies, field.armies);
  assert.equal(serialize(deserialize(serialize(migrated))), serialize(migrated));
  const mutations = [
    (s: TacticalState) => { s.arsenals[cityId].stock.spear = -1; },
    (s: TacticalState) => { delete s.arsenals[cityId]; },
    (s: TacticalState) => { s.arsenals[cityId].stock.ram = .5; },
    (s: TacticalState) => { s.arsenals[cityId].order = { weapon: 'spear', amount: 1, generalId: 'caocao', faction: player, due: 1 }; },
    (s: TacticalState) => { (s as unknown as { equipmentVersion: number }).equipmentVersion = 2; },
  ];
  for (const mutate of mutations) { const s = copy(); mutate(s); assert.throws(() => deserialize(serialize(s)), /兵装/); }
  const pending = applyCommand(copy(), order(base)).state;
  pending.arsenals[cityId].order!.due++;
  assert.throws(() => deserialize(serialize(pending)), /订单/);
});

check('科技只折扣器械，专长与督造政治影响产能，舟具可在港口生产', () => {
  const s = copy(); s.realm.techs = ['qiangnu', 'jinglian', 'pili'];
  assert.equal(productionCost(s, player, 'ram', 1), 90);
  assert.equal(productionCost(s, player, 'catapult', 1), 125);
  assert.equal(productionCost(s, player, 'spear', 3000), 150);
  const g = productionOfficers(s, cityId)[0];
  const normal = productionCapacity(s, cityId, g.id, 'horse');
  s.game.cities[cityId].terrain = 'grass';
  assert.equal(productionCapacity(s, cityId, g.id, 'horse'), normal + 1000);
  const port = Object.values(s.game.cities).find(c => c.kind === 'port')!;
  port.owner = player; port.gold = 1000; g.cityId = port.id;
  const cmd: Command = { type: 'produce', cityId: port.id, generalId: g.id, weapon: 'ship', amount: 1000 };
  assert.ok(applyCommand(s, cmd).ok);
  assert.equal(applyCommand(s, { ...cmd, weapon: 'spear' }).ok, false);
});

check('AI 库存耗尽时真实付费补产、月末恢复可出征库存，读档结果一致', () => {
  const s = copy();
  const c = Object.values(s.game.cities).find(c => c.kind === 'city' && c.owner && c.owner !== player && productionOfficers(s, c.id).length > 1)!;
  c.gold = 3000; c.food = 10000;
  for (const id of EQUIPMENT_IDS) s.arsenals[c.id].stock[id] = 0;
  assert.equal(suggestDeployment(s, c.id), null);
  s.phase = 'ai';
  const prepared = advanceAi(s);
  assert.ok(prepared.arsenals[c.id].order);
  assert.ok(prepared.game.cities[c.id].gold < c.gold);
  assert.equal(serialize(advanceAi(deserialize(serialize(s)))), serialize(prepared));
  const next = settle(prepared);
  assert.ok(equippedTroopLimit(next, c.id, 'spear') >= 1000);
  assert.ok(suggestDeployment(next, c.id));
});
console.log(`${groups} armaments checks passed`);
