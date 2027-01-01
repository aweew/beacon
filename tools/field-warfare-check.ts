import assert from 'node:assert/strict';
import { createTacticalGame } from '../src/core/tactical/world';
import { cloneState, serialize, deserialize } from '../src/core/tactical/state';
import { applyCommand, commandError } from '../src/core/tactical/commands';
import { armyMp, marchReachable, monthlyArmyFood } from '../src/core/tactical/mobility';
import { reachable, hexKey, routeTo, inEnemyZone, enemyZone } from '../src/core/tactical/grid';
import { damage, canAttack, attackPreview, hasCharge } from '../src/core/tactical/combat';
import { advanceAi, chooseArmyCommand, supplyConnected } from '../src/core/tactical/turn';
import { WEAPONS, type Army, type ArmyAction, type TacticalState, type Weapon, type Hex } from '../src/core/tactical/types';

const base = createTacticalGame(42);
let checks = 0;
/** 执行独立规则场景 */
const check = (name: string, run: () => void): void => { run(); console.log(`ok - ${name}`); checks++; };
/** 小型全平地战场，保留真实武将和核心命令 */
const arena = (weapon: Weapon = 'horse'): TacticalState => {
  const s = cloneState(base, true);
  s.game.month = 3; s.tiles = {}; s.cityHex = {};
  for (let q = 0; q < 45; q++) for (let r = 0; r < 24; r++) s.tiles[`${q},${r}`] = { q, r, ground: 'plain' };
  const general = Object.values(s.game.generals).find(g => g.faction === s.game.playerFaction && !g.dead && !g.captive)!;
  general.skills = []; general.cityId = null;
  s.armies.a = { id: 'a', faction: s.game.playerFaction, home: 'xuchang', officers: [general.id], weapon, q: 3, r: 8, troops: 3000,
    mp: WEAPONS[weapon].mp, ap: true, counter: true, morale: 80, energy: 100, food: 600, hungry: 0, disrupted: 0, immunity: 0, routed: 0,
    marchMode: 'normal', moved: false, rushPaid: false, fortified: false };
  return s;
};
/** 新增合法敌方单位，避免用相同武将占多个部队 */
const enemy = (s: TacticalState, at: Hex, id = 'enemy', weapon: Weapon = 'spear'): Army => {
  const used = new Set(Object.values(s.armies).flatMap(a => a.officers));
  const general = Object.values(s.game.generals).find(g => g.faction && g.faction !== s.game.playerFaction && !g.dead && !g.captive && !used.has(g.id))!;
  general.cityId = null; general.skills = [];
  const a: Army = { ...s.armies.a, ...at, id, faction: general.faction!, officers: [general.id], weapon };
  s.armies[id] = a; return a;
};
/** 提交合法军令，失败直接给出核心原因 */
const act = (s: TacticalState, action: ArmyAction, at?: Hex): TacticalState => {
  const result = applyCommand(s, { type: 'army', armyId: 'a', action, at });
  assert.ok(result.ok, `${action}: ${result.message}`); return result.state;
};

check('八兵种预算、骑兵成长与冬季总额折减', () => {
  const s = arena();
  for (const [weapon, mp] of Object.entries({ spear: 8, halberd: 6, bow: 8, horse: 12, ram: 5, catapult: 4, ship: 10, supply: 6 })) {
    assert.equal(armyMp(s, s.game.playerFaction, weapon as Weapon), mp);
  }
  s.realm.techs.push('chihou');
  assert.equal(armyMp(s, s.game.playerFaction, 'horse'), 13);
  s.game.month = 1;
  assert.equal(armyMp(s, s.game.playerFaction, 'horse'), 11);
  assert.equal(reachable(s, s.armies.a).get('4,8')!.spent, 1);
});
check('急行军一次付费、分段不刷预算、当轮禁止其他主动行动', () => {
  const initial = arena(), snap = serialize(initial);
  const range = marchReachable(initial, initial.armies.a, 'rush');
  assert.equal(range.get('27,8')!.spent, 24);
  assert.equal(serialize(initial), snap);
  let s = act(initial, 'rush', { q: 10, r: 8 });
  assert.deepEqual([s.armies.a.mp, s.armies.a.energy, s.armies.a.morale], [17, 80, 70]);
  s = act(s, 'move', { q: 14, r: 8 });
  assert.deepEqual([s.armies.a.mp, s.armies.a.energy, s.armies.a.morale], [13, 80, 70]);
  for (const action of ['wait', 'fortify', 'tactic', 'attack', 'surround', 'enter', 'build', 'transfer', 'rally'] as ArmyAction[]) {
    assert.ok(commandError(s, { type: 'army', armyId: 'a', action, at: { q: 15, r: 8 } }));
  }
  enemy(s, { q: 15, r: 8 });
  assert.equal(canAttack(s, s.armies.a, s.armies.enemy), false);
  const before = s.armies.a.energy;
  s = act(s, 'stop');
  assert.equal(s.armies.a.ap, false); assert.equal(s.armies.a.energy, before);
});
check('急行军边界条件、非法命令和过期提交无副作用', () => {
  for (const [energy, morale, ok] of [[20, 50, true], [19, 50, false], [20, 49, false]] as const) {
    const s = arena(); Object.assign(s.armies.a, { energy, morale });
    const before = serialize(s), result = applyCommand(s, { type: 'army', armyId: 'a', action: 'rush', at: { q: 4, r: 8 } });
    assert.equal(result.ok, ok); assert.equal(serialize(s), before);
    if (ok) assert.deepEqual([result.state.armies.a.energy, result.state.armies.a.morale], [0, 40]);
  }
  for (const weapon of ['ram', 'catapult', 'supply'] as const) assert.equal(marchReachable(arena(weapon), arena(weapon).armies.a, 'rush').size, 0);
  const s = arena();
  s.armies.a.food = monthlyArmyFood(s, s.armies.a) - 1;
  assert.equal(marchReachable(s, s.armies.a, 'rush').size, 0);
  s.armies.a.food = 600; s.armies.a.moved = true;
  assert.equal(marchReachable(s, s.armies.a, 'rush').size, 0);
  const snap = serialize(s);
  assert.equal(applyCommand(s, { type: 'army', armyId: 'a', action: 'rush', at: s.armies.a }, -1).ok, false);
  assert.equal(serialize(s), snap);
});
check('急行军进入单控制区迫停，遁走也不能穿越或直接脱战', () => {
  for (const free of [false, true]) {
    const s = arena();
    if (free) s.game.generals[s.armies.a.officers[0]].skills = ['dunzou'];
    enemy(s, { q: 9, r: 8 });
    const moved = act(s, 'rush', { q: 8, r: 8 });
    assert.equal(moved.armies.a.mp, 0); assert.equal(moved.armies.a.ap, false);
    assert.equal(marchReachable(s, s.armies.a, 'rush').has('9,8'), false);
    s.armies.a.q = 8;
    assert.equal(marchReachable(s, s.armies.a, 'rush').size, 0);
  }
});
check('普通控制区按边收费，整走与分段一致，零 MP 仍可攻击', () => {
  const s = arena(); enemy(s, { q: 7, r: 8 });
  const whole = act(s, 'move', { q: 6, r: 8 });
  let split = act(s, 'move', { q: 5, r: 8 }); split = act(split, 'move', { q: 6, r: 8 });
  assert.equal(whole.armies.a.mp, 7); assert.equal(split.armies.a.mp, whole.armies.a.mp);
  whole.armies.a.mp = 0;
  const hit = act(whole, 'attack', { q: 7, r: 8 });
  assert.ok(hit.armies.enemy.troops < 3000);
  assert.equal(hit.armies.a.ap, false);
  const retreat = act(split, 'move', { q: 5, r: 8 });
  assert.equal(retreat.armies.a.mp, 5);
});
check('双敌交叉封锁与固守枪阵迫停，扰乱立即打开通路', () => {
  const s = arena(); const b = enemy(s, { q: 8, r: 8 });
  enemy(s, { q: 8, r: 7 }, 'second');
  assert.equal(enemyZone(s, s.armies.a, { q: 7, r: 8 }).strong, true);
  assert.equal(act(s, 'move', { q: 7, r: 8 }).armies.a.mp, 0);
  delete s.armies.second; b.fortified = true;
  assert.equal(act(s, 'move', { q: 7, r: 8 }).armies.a.mp, 0);
  b.disrupted = 1;
  assert.equal(inEnemyZone(s, s.armies.a, { q: 7, r: 8 }), false);
  assert.equal(act(s, 'move', { q: 7, r: 8 }).armies.a.mp, 8);
});
check('敌我设施占位矩阵、施工可穿不可停、摧毁立即通行', () => {
  for (const kind of ['barrier', 'tower', 'camp', 'depot'] as const) {
    for (const friendly of [true, false]) {
      const s = arena(); const b = enemy(s, { q: 35, r: 20 });
      s.facilities.f = { id: 'f', q: 4, r: 8, kind, faction: friendly ? s.armies.a.faction : b.faction, hp: 500, progress: 3, food: 0 };
      assert.equal(reachable(s, s.armies.a).has('4,8'), friendly && ['camp', 'depot'].includes(kind));
      s.facilities.f.progress = 0;
      const range = reachable(s, s.armies.a);
      assert.equal(range.has('4,8'), false);
      assert.ok(range.has('5,8'));
      delete s.facilities.f;
      assert.equal(reachable(s, s.armies.a).get('4,8')!.spent, 1);
    }
  }
});
check('箭楼周边增加警戒费，城格阻挡，有守军才产生控制', () => {
  const s = arena(); const b = enemy(s, { q: 35, r: 20 });
  s.facilities.f = { id: 'f', q: 5, r: 8, kind: 'tower', faction: b.faction, hp: 500, progress: 3, food: 0 };
  assert.equal(reachable(s, s.armies.a).get('4,8')!.spent, 2);
  const c = s.game.cities.wancheng; c.owner = b.faction; c.garrison = 1000;
  s.cityHex[c.id] = { q: 7, r: 8 }; s.tiles['7,8'].cityId = c.id;
  assert.equal(reachable(s, s.armies.a).has('7,8'), false);
  assert.equal(inEnemyZone(s, s.armies.a, { q: 6, r: 8 }), true);
  c.garrison = 0; c.reserve = 0;
  assert.equal(inEnemyZone(s, s.armies.a, { q: 6, r: 8 }), false);
});
check('友军可穿不可停，不能穿越迫停格上的友军', () => {
  const s = arena();
  s.armies.ally = { ...s.armies.a, q: 4, id: 'ally' };
  assert.equal(reachable(s, s.armies.a).has('4,8'), false);
  assert.equal(reachable(s, s.armies.a).get('5,8')!.spent, 2);
  const b = enemy(s, { q: 5, r: 8 }); b.fortified = true;
  assert.ok(![...reachable(s, s.armies.a).values()].some(entry => entry.path.some(h => hexKey(h) === '4,8')));
});
check('长途行军不收费但禁入战区，两种行军不可叠加', () => {
  const s = arena('halberd');
  assert.equal(marchReachable(s, s.armies.a, 'march').get('12,8')!.spent, 9);
  const next = act(s, 'march', { q: 5, r: 8 });
  assert.deepEqual([next.armies.a.mp, next.armies.a.energy, next.armies.a.morale], [7, 100, 80]);
  assert.equal(marchReachable(next, next.armies.a, 'rush').size, 0);
  enemy(s, { q: 12, r: 8 });
  assert.equal(marchReachable(s, s.armies.a, 'march').has('7,8'), false);
  assert.equal(marchReachable(s, s.armies.a, 'march').has('6,8'), true);
});
check('固守消耗行动不回气，戟阵减伤，推击解除阵位', () => {
  let s = arena('halberd'); const b = enemy(s, { q: 4, r: 8 });
  const normal = damage(s, b, s.armies.a);
  s = act(s, 'fortify');
  assert.deepEqual([s.armies.a.mp, s.armies.a.ap, s.armies.a.energy], [0, false, 100]);
  assert.ok(Math.abs(damage(s, s.armies.enemy, s.armies.a) - normal * .85) <= 1);
  s.phase = 'ai';
  const pushed = applyCommand(s, { type: 'army', armyId: 'enemy', action: 'tactic', at: s.armies.a }, s.revision, b.faction);
  assert.ok(pushed.ok, pushed.message);
  assert.equal(pushed.state.armies.a.fortified, false);
});
check('骑兵直线助跑分段累计，转向重置，预览不抽随机', () => {
  let s = arena(); enemy(s, { q: 6, r: 8 }, 'enemy', 'bow');
  s = act(s, 'move', { q: 4, r: 8 }); s = act(s, 'move', { q: 5, r: 8 });
  assert.equal(hasCharge(s.armies.a, s.armies.enemy), true);
  const boosted = damage(s, s.armies.a, s.armies.enemy, true);
  const snap = s.game.rng.snapshot(); assert.match(attackPreview(s, s.armies.a, s.armies.enemy, true), /助跑冲锋/);
  assert.equal(s.game.rng.snapshot(), snap);
  const normal = damage(s, { ...s.armies.a, charge: undefined }, s.armies.enemy, true);
  assert.ok(Math.abs(boosted - normal * 1.2) <= 1);
  s = act(s, 'move', { q: 5, r: 7 });
  assert.equal(hasCharge(s.armies.a, s.armies.enemy), false);
});
check('补给不穿控制区，遁走不提供安全粮道', () => {
  const s = arena(); s.armies.a.q = 8;
  s.game.generals[s.armies.a.officers[0]].skills = ['dunzou']; enemy(s, { q: 8, r: 9 });
  assert.equal(supplyConnected(s, s.armies.a, { q: 3, r: 8 }), false);
});
check('A* 绕过凹形障碍，路线可保存并取消', () => {
  let s = arena();
  for (const h of [{ q: 4, r: 8 }, { q: 4, r: 7 }, { q: 3, r: 7 }, { q: 4, r: 9 }]) {
    const id = hexKey(h); s.facilities[id] = { ...h, id, faction: s.game.playerFaction, kind: 'barrier', hp: 500, progress: 1, food: 0 };
  }
  const destination = { q: 15, r: 8 }, path = routeTo(s, s.armies.a, destination);
  assert.ok(path?.length && path.length > 12);
  assert.ok(path.every(h => !s.facilities[hexKey(h)]));
  s = act(s, 'plan', destination); assert.deepEqual(s.armies.a.destination, destination);
  assert.equal(s.armies.a.mp, 12);
  s = act(s, 'cancel-plan'); assert.equal(s.armies.a.destination, undefined);
});
check('急行军存档还原、旧档不补发行动、损坏模式拒绝', () => {
  const s = cloneState(base); s.game.month = 3;
  const a = arena().armies.a;
  const spot = Object.values(s.tiles).find(t => t.ground === 'plain' && !t.cityId)!;
  s.armies.a = { ...a, q: spot.q, r: spot.r, marchMode: 'rush', moved: true, rushPaid: true, mp: 20, energy: 80, morale: 70 };
  s.game.generals[a.officers[0]].cityId = null;
  const restored = deserialize(serialize(s));
  assert.deepEqual(restored.armies.a, s.armies.a);
  const old = JSON.parse(serialize(s)); delete old.mobilityVersion;
  old.armies.a.mp = 3;
  const migrated = deserialize(JSON.stringify(old));
  assert.deepEqual([migrated.armies.a.mp, migrated.armies.a.moved, migrated.armies.a.marchMode], [3, true, 'normal']);
  const bad = JSON.parse(serialize(s)); bad.armies.a.rushPaid = false;
  assert.throws(() => deserialize(JSON.stringify(bad)), /行动模式/);
  bad.armies.a.rushPaid = true; bad.armies.a.mp = 1000;
  assert.throws(() => deserialize(JSON.stringify(bad)), /部队数值/);
});
check('AI 与玩家相同规则，射程内优先交战，行军不攻击', () => {
  const s = arena(); const b = enemy(s, { q: 4, r: 8 });
  const order = chooseArmyCommand(s, b);
  assert.ok(['attack', 'tactic'].includes(order.action));
  b.marchMode = 'rush'; b.rushPaid = true; b.moved = true;
  assert.equal(chooseArmyCommand(s, b).action, 'stop');
});
check('月结恢复普通模式与新额度，不返还急行军代价', () => {
  let s = cloneState(base); s.game.month = 3;
  const a = arena('halberd').armies.a;
  const spot = Object.values(s.tiles).find(t => t.ground === 'plain' && !t.cityId)!;
  s.armies.a = { ...a, q: spot.q, r: spot.r, marchMode: 'rush', moved: true, rushPaid: true, mp: 0, ap: false, energy: 80, morale: 70 };
  s.game.generals[a.officers[0]].cityId = null;
  s.phase = 'ai'; s.aiPrepared = true; s.aiArmyIds = []; s.aiIndex = 0;
  s = advanceAi(s);
  assert.deepEqual([s.armies.a.marchMode, s.armies.a.mp, s.armies.a.ap, s.armies.a.energy, s.armies.a.rushPaid], ['normal', 6, true, 80, false]);
});
console.log(`${checks} field warfare checks passed`);
