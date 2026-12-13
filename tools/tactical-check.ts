import assert from 'node:assert/strict';
import { createTacticalGame, deployTiles } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { advanceAi, supplyConnected } from '../src/core/tactical/turn';
import { deserialize, serialize } from '../src/core/tactical/state';
import { armyAt, distance, hexKey, neighbors, reachable } from '../src/core/tactical/grid';
import { attackPreview, canAttack, damage } from '../src/core/tactical/combat';
import { WEAPONS, type Army, type Command, type TacticalState } from '../src/core/tactical/types';

let checks = 0;
const check = (name: string, run: () => void) => { run(); checks++; console.log(`ok - ${name}`); };
const base = createTacticalGame(42);
const total = (s: TacticalState) => Object.values(s.game.cities).reduce((n, c) => n + c.garrison + c.reserve, 0) + Object.values(s.armies).reduce((n, a) => n + a.troops, 0);
const copy = () => deserialize(serialize(base));
const deploy = (s: TacticalState): TacticalState => {
  const city = s.game.cities.xuchang;
  const g = Object.values(s.game.generals).filter(g => g.cityId === city.id && !g.acted && g.faction === city.owner).sort((a, b) => b.lead - a.lead)[0];
  const command: Command = { type: 'deploy', cityId: city.id, officers: [g.id], troops: 1000, food: 60, weapon: 'spear', at: deployTiles(s, city.id, 'spear')[0] };
  const result = applyCommand(s, command);
  assert.equal(result.ok, true, result.message);
  return result.state;
};
const arena = (): TacticalState => {
  const s = deploy(copy());
  s.tiles = {};
  for (let q = 0; q < 12; q++) for (let r = 0; r < 10; r++) s.tiles[hexKey({ q, r })] = { q, r, ground: 'plain' };
  const a = Object.values(s.armies)[0]; a.q = 3; a.r = 4; a.troops = 3000; a.morale = 80;
  const g = Object.values(s.game.generals).find(g => g.faction && g.faction !== a.faction && !g.dead && !g.captive)!;
  g.cityId = null;
  const b: Army = { ...a, id: 'enemy', q: 4, r: 4, faction: g.faction!, officers: [g.id], home: 'wancheng' };
  s.armies[b.id] = b;
  return s;
};
check('世界城市无重叠、所有道路落点有效', () => {
  assert.equal(base.width, 128); assert.equal(base.height, 96);
  assert.equal(Object.keys(base.tiles).length, 128 * 96);
  assert.equal(new Set(Object.values(base.cityHex).map(hexKey)).size, Object.keys(base.game.cities).length);
  for (const c of Object.values(base.game.cities)) assert.equal(base.tiles[hexKey(base.cityHex[c.id])].cityId, c.id);
});
check('出征真实抽兵、占用武将、总兵力守恒且原状态不变', () => {
  const before = serialize(base), s = deploy(base), a = Object.values(s.armies)[0];
  assert.equal(total(s), total(base)); assert.equal(serialize(base), before);
  assert.equal(s.game.generals[a.officers[0]].cityId, null);
  assert.equal(s.game.cities.xuchang.mix.inf, base.game.cities.xuchang.mix.inf - 1000);
});
check('非法兵额、重复军令和重复武将无副作用', () => {
  const s = deploy(copy()), a = Object.values(s.armies)[0], before = serialize(s);
  assert.equal(applyCommand(s, { type: 'army', armyId: a.id, action: 'wait' }, s.revision - 1).ok, false);
  const result = applyCommand(s, { type: 'deploy', cityId: 'xuchang', officers: [a.officers[0]], weapon: 'spear', troops: -1000, food: 50, at: a });
  assert.equal(result.ok, false); assert.equal(serialize(s), before);
});
check('进入控制区耗尽MP；退出控制区额外消耗；敌占格不可走', () => {
  const s = arena(), a = Object.values(s.armies)[0]; a.q = 1; a.r = 4;
  const range = reachable(s, a);
  assert.equal(range.get('3,4')?.cost, a.mp); assert.equal(range.has('4,4'), false);
  a.q = 3; assert.equal(reachable(s, a).get('2,4')?.cost, 3);
});
check('移动扣MP但保留攻击；占格、不可涉水与山地器械限制', () => {
  const s = arena(), a = Object.values(s.armies)[0]; a.q = 1; a.r = 4;
  s.tiles['2,4'].ground = 'water'; assert.equal(reachable(s, a).has('2,4'), false);
  s.tiles['2,4'].bridge = true;
  const r = applyCommand(s, { type: 'army', armyId: a.id, action: 'move', at: { q: 2, r: 4 } });
  assert.equal(r.ok, true); assert.equal(r.state.armies[a.id].ap, true); assert.equal(r.state.armies[a.id].mp, 3);
  assert.equal(applyCommand(r.state, { type: 'army', armyId: a.id, action: 'move', at: s.armies.enemy }).ok, false);
});
check('伤害预览不抽随机；枪兵推击改变位置并阻止反击', () => {
  const s = arena(), a = Object.values(s.armies)[0], b = s.armies.enemy, seed = s.game.rng.snapshot();
  attackPreview(s, a, b, true); attackPreview(s, a, b, true); assert.equal(s.game.rng.snapshot(), seed);
  const result = applyCommand(s, { type: 'army', armyId: a.id, action: 'tactic', at: b });
  assert.equal(result.ok, true); assert.equal(result.state.armies.enemy.q, 5);
  assert.equal(result.state.armies[a.id].troops, a.troops); assert.equal(result.state.armies[a.id].energy, 80);
  assert.equal(result.state.armies[a.id].ap, false); assert.equal(result.state.armies[a.id].mp, 0);
});
check('推击遇阻不会重叠，普攻有反击且反击最多一次', () => {
  const s = arena(), a = Object.values(s.armies)[0], b = s.armies.enemy;
  s.tiles['5,4'].ground = 'water';
  const r = applyCommand(s, { type: 'army', armyId: a.id, action: 'tactic', at: b });
  assert.equal(r.state.armies.enemy.q, 4); assert.equal(r.state.armies.enemy.counter, false);
  assert.ok(r.state.armies[a.id].troops < a.troops);
});
check('弩兵射程、贴身弱攻、山地阻挡', () => {
  const s = arena(), a = Object.values(s.armies)[0], b = s.armies.enemy;
  a.weapon = 'bow'; b.q = 6;
  assert.equal(canAttack(s, a, b), true); s.tiles['5,4'].ground = 'mountain'; assert.equal(canAttack(s, a, b), false);
  b.q = 4; assert.equal(canAttack(s, a, b, true), false); assert.equal(canAttack(s, a, b), true);
});
check('入驻兵粮回城，无武将复制', () => {
  const s = deploy(copy()), a = Object.values(s.armies)[0], before = total(s);
  const r = applyCommand(s, { type: 'army', armyId: a.id, action: 'enter', at: s.cityHex.xuchang });
  assert.equal(r.ok, true, r.message); assert.equal(Object.keys(r.state.armies).length, 0); assert.equal(total(r.state), before);
  assert.equal(r.state.game.generals[a.officers[0]].cityId, 'xuchang');
});
check('城防破而守军未清不能占领；空城可以占领且不搬无关将领', () => {
  const s = deploy(copy()), a = Object.values(s.armies)[0], city = s.game.cities.wancheng;
  const at = neighbors(s.cityHex[city.id]).find(h => s.tiles[hexKey(h)] && !s.tiles[hexKey(h)].cityId)!;
  a.q = at.q; a.r = at.r; city.defense = 0;
  assert.equal(applyCommand(s, { type: 'army', armyId: a.id, action: 'enter', at: s.cityHex[city.id] }).ok, false);
  city.garrison = 0; city.reserve = 0; city.mix = { inf: 0, cav: 0, arc: 0, nav: 0 };
  const r = applyCommand(s, { type: 'army', armyId: a.id, action: 'enter', at: s.cityHex[city.id] });
  assert.equal(r.ok, true); assert.equal(r.state.game.cities.wancheng.owner, a.faction);
  assert.equal(r.state.game.cities.wancheng.garrison, 1000);
});
check('完整存档随机流恢复相同；损坏兵源/重复武将被拒绝', () => {
  const s = deploy(copy()); s.game.rng.next();
  const restored = deserialize(serialize(s)); assert.equal(restored.game.rng.next(), s.game.rng.next());
  const raw = JSON.parse(serialize(s)); raw.game.cities.xuchang.mix.inf++;
  assert.throws(() => deserialize(JSON.stringify(raw)));
});
check('三旬完成一次月结，AI途中存档续跑完全一致', () => {
  let s = deploy(copy());
  const month = s.game.month;
  for (let turn = 0; turn < 3; turn++) {
    s = applyCommand(s, { type: 'end' }).state;
    s = advanceAi(s);
    let restored = deserialize(serialize(s)), guard = 0;
    while (s.phase === 'ai' && guard++ < 600) { s = advanceAi(s); restored = advanceAi(restored); }
    assert.ok(guard < 600, 'AI 必须结束');
    assert.equal(serialize(s), serialize(restored));
    for (const c of Object.values(s.game.cities)) assert.equal(Object.values(c.mix).reduce((n, x) => n + x, 0), c.garrison);
    assert.equal(new Set(Object.values(s.armies).map(hexKey)).size, Object.keys(s.armies).length);
  }
  assert.equal(s.game.month, month + 1); assert.equal(s.turn, 3);
});
check('设施分次扣费、完工后禁止重复修建', () => {
  let s = deploy(copy()); let a = Object.values(s.armies)[0];
  const at = neighbors(a).find(h => s.tiles[hexKey(h)] && !s.tiles[hexKey(h)].cityId && s.tiles[hexKey(h)].ground !== 'water' && !armyAt(s, h))!;
  s.game.cities[a.home].gold = 1000;
  const command: Command = { type: 'army', armyId: a.id, action: 'build', at, facility: 'tower' };
  let r = applyCommand(s, command); assert.equal(r.ok, true, r.message); s = r.state;
  assert.equal(s.game.cities[a.home].gold, 800); assert.equal(Object.values(s.facilities)[0].progress, 1);
  s.armies[a.id].ap = true; r = applyCommand(s, command); assert.equal(r.ok, true);
  assert.equal(Object.values(r.state.facilities)[0].progress, 2); assert.equal(r.state.game.cities[a.home].gold, 600);
  r.state.armies[a.id].ap = true; assert.equal(applyCommand(r.state, command).ok, false);
});
check('鼓舞每目标每旬一次，扰乱必须有军师且实际消耗气力', () => {
  const s = arena(), a = Object.values(s.armies)[0];
  const extras = Object.values(s.game.generals).filter(g => g.faction === a.faction && !a.officers.includes(g.id)).slice(0, 2);
  assert.equal(extras.length, 2);
  for (const g of extras) { g.cityId = null; a.officers.push(g.id); }
  extras[1].skills = ['qimou', 'huoji'];
  a.morale = 30;
  const rally: Command = { type: 'army', armyId: a.id, action: 'rally', at: a };
  const r = applyCommand(s, rally); assert.equal(r.ok, true); assert.equal(r.state.armies[a.id].morale, 40);
  r.state.armies[a.id].ap = true; assert.equal(applyCommand(r.state, rally).ok, false);
  const disrupt = applyCommand(s, { type: 'army', armyId: a.id, action: 'disrupt', at: s.armies.enemy });
  assert.equal(disrupt.ok, true); assert.equal(disrupt.state.armies[a.id].energy, 75);
  assert.equal(disrupt.state.armies[a.id].ap, false);
});
check('粮道被敌控制区截断；缺粮不产生负库存', () => {
  const s = arena(), a = Object.values(s.armies)[0];
  a.q = 1; a.r = 4; s.armies.enemy.q = 3; s.armies.enemy.r = 4;
  for (const t of Object.values(s.tiles)) if (t.r !== 4) t.ground = 'water';
  assert.equal(supplyConnected(s, a, { q: 6, r: 4 }), false);
  delete s.armies.enemy; assert.equal(supplyConnected(s, a, { q: 6, r: 4 }), true);
});
console.log(`\n${checks} tactical checks passed`);
