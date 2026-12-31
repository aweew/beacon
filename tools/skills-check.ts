import { battleProgress, veteranUnlockPoints } from '../src/core/battle-record';
import assert from 'node:assert/strict';
import { createNewGame, actInternal, actTrain, actConscript, actSettle, endTurn, actSearch, actRecruit, actSearchTreasure, commandCapOf } from '../src/core/engine';
import { TREASURES } from '../src/core/data';
import { SKILLS } from '../src/core/skills';
import { armyPower, armySkill, chooseTactic, distributeLosses, evaluateClash, formationError, selectFormation, type ArmyContext } from '../src/core/skill-battle';
import { previewAttack, tryAttack, simulateDuel } from '../src/core/battle';
import { mixTotal } from '../src/core/units';

const s = createNewGame(801);
assert.equal(s.generals.ganfuren.name, '甘氏');
assert.equal(s.generals.mifuren.name, '糜氏');
assert.deepEqual(s.generals.ganfuren.skills, ['fumin']);
assert.deepEqual(s.generals.mifuren.skills, ['fuzhong']);
assert.equal(s.generals.xufuren.name, s.generals.xushi.name);
assert.deepEqual(s.generals.xufuren.skills, ['fumin']);
assert.deepEqual(s.generals.xushi.skills, ['qimou']);
assert.equal(Object.keys(SKILLS).length, 59);
assert.deepEqual(s.generals.liubei.skills, ['fumin', 'dunzou']);
assert.deepEqual(s.generals.jiangwei.skills, ['zhengxun', 'qimou']);
for (const g of Object.values(s.generals)) {
  assert.ok(g.skills.length >= 1 && g.skills.length <= 2, g.name);
  for (const id of g.skills) assert.ok(SKILLS[id], id);
}
for (const id of Object.keys(SKILLS)) assert.ok(Object.values(s.generals).some((g) => g.skills.includes(id)), id);
for (const [id, skill] of Object.entries({
  guanyu: 'hengdao', zhangfei: 'hezhen', zhaoyun: 'mingxin', machao: 'chitu', huangzhong: 'chuanyang',
  lvbu: 'feichi', zhangliao: 'powei', ganning: 'jinfan', zhugeliang: 'guanxing', zhouyu: 'chiyan',
})) {
  assert.deepEqual(Object.values(s.generals).filter(g => g.skills.includes(skill)).map(g => g.id), [id]);
}
const c = s.cities.chenliu; const d = s.cities.xiaopei; const adjacent = s.cities.puyang;
const g = s.generals.caocao; const mage = s.generals.jiaxu; const enemy = s.generals.liubei;
for (const officer of Object.values(s.generals)) officer.cityId = null;
Object.assign(g, { cityId: c.id, faction: c.owner, skills: [], acted: false });
Object.assign(mage, { cityId: c.id, faction: c.owner, skills: ['huoji'], int: 90, acted: false });
Object.assign(enemy, { cityId: d.id, faction: d.owner, skills: [], int: 70 });
c.mix = { inf: 10000, cav: 0, arc: 0, nav: 0 }; c.garrison = 10000; c.morale = 60;
d.mix = { inf: 10000, cav: 0, arc: 0, nav: 0 }; d.garrison = 10000; d.reserve = 0;
const a: ArmyContext = { city: c, troops: 5000, terrain: 'plain', siege: true, defending: false, formation: { leader: g.id, strategist: mage.id } };
const b: ArmyContext = { city: d, troops: 10000, terrain: 'plain', siege: false, defending: true, formation: { leader: enemy.id } };
const basic = armyPower(s, a);
for (const [points, level, tier] of [[0, 1, 0], [4, 1, 0], [5, 2, 1], [10, 3, 2], [19, 4, 2], [20, 5, 3], [30, 5, 3]]) {
  g.battleRecord = { battles: points, victories: 0, captures: 0 };
  assert.equal(battleProgress(g).level, level);
  assert.equal(battleProgress(g).tier, tier);
  assert.ok(Math.abs(armyPower(s, a) / basic - (1 + tier * .02)) < 1e-10);
}
mage.battleRecord = { battles: 10, victories: 0, captures: 0 };
assert.ok(Math.abs(armyPower(s, a) / basic - 1.06) < 1e-10);
delete g.battleRecord;
delete mage.battleRecord;
assert.equal(veteranUnlockPoints - battleProgress(g).points, 20);
g.skills = ['buzhen'];
assert.equal(armyPower(s, a, true, 10), basic);
g.skills = ['tieqi']; assert.equal(armyPower(s, a), basic);
c.mix = { inf: 0, cav: 10000, arc: 0, nav: 0 };
assert.equal(armyPower(s, a), armyPower(s, { ...a, terrain: 'grass' }, false));
a.terrain = 'mountain'; assert.equal(armyPower(s, a), armyPower(s, a, false));
c.mix = { inf: 1000, cav: 9000, arc: 0, nav: 0 }; g.skills = ['buzhen', 'shanxing'];
assert.ok(armyPower(s, a) > armyPower(s, a, false));
assert.ok(armyPower(s, a, true, 10) < armyPower(s, a));
c.mix = { inf: 10000, cav: 0, arc: 0, nav: 0 };
assert.equal(armySkill(s, { leader: mage.id }, 'huoji'), 0);
a.terrain = 'forest';
let tactic = chooseTactic(s, a, b, 10000)!; assert.equal(tactic.gain, .16); assert.equal(tactic.chance, .75);
b.formation = { leader: enemy.id, strategist: enemy.id }; enemy.skills = ['liaodi', 'huobei'];
tactic = chooseTactic(s, a, b, 10000)!; assert.ok(Math.abs(tactic.chance - .75) < 1e-10); assert.equal(tactic.gain, .08);
mage.skills = ['lijian']; enemy.skills = ['zhenxin']; assert.equal(chooseTactic(s, a, b, 10000), null);
mage.skills = ['qimou']; mage.int = 60; assert.equal(chooseTactic(s, a, b, 10000), null);
mage.skills = ['shenshi']; assert.equal(chooseTactic(s, a, b, 10000)!.reduction, .1); assert.equal(chooseTactic(s, a, b, 4000), null);
assert.ok(formationError(s, c, { leader: g.id, deputy: g.id }));
g.acted = true; assert.ok(formationError(s, c, { leader: g.id })); assert.equal(formationError(s, c, { leader: g.id }, true), null); g.acted = false;
for (let count = 0; count <= 17; count++) assert.equal(distributeLosses(count, [3, 7, 7]).reduce((x, y) => x + y, 0), count);
assert.deepEqual(distributeLosses(2, [1, 1, 1]), [1, 1, 0]);
const savedRng = s.rng.next.bind(s.rng);
s.rng.next = () => { throw new Error('预览不应消耗随机数'); };
previewAttack(s, [{ fromId: c.id, troops: 5000 }], adjacent);
s.rng.next = savedRng;
assert.equal(tryAttack(s, [{ fromId: c.id, troops: .1 }], adjacent.id, false).ok, false);
assert.equal(tryAttack(s, [{ fromId: c.id, troops: 1000 }, { fromId: adjacent.id, troops: 1000 }], adjacent.id, false).ok, false);

assert.equal(g.battleRecord, undefined);
const battle = tryAttack(s, [{ fromId: c.id, troops: 1000, formation: a.formation }], adjacent.id, false);
assert.ok(battle.ok, battle.msg);
assert.equal(battleProgress(g).points, battle.report?.captured ? 6 : 1);
assert.deepEqual(mage.battleRecord, g.battleRecord);
assert.equal(Object.values(g.experience?.training ?? {}).reduce((sum, n) => sum + n, 0), Math.min(1000, battle.report!.defenderLoss));
assert.deepEqual(g.experience, mage.experience);

// 执行类技能、上限与人口守恒
const setup = () => {
  const state = createNewGame(42); const city = state.cities.chenliu; const actor = state.generals.caocao;
  Object.assign(actor, { cityId: city.id, faction: city.owner, acted: false, skills: [] });
  city.gold = 100000; city.food = 100000;
  return { state, city, actor };
};
for (const [action, skill] of [['commerce', 'tongshang'], ['agriculture', 'kenzhi'], ['defense', 'zhulei']] as const) {
  const x = setup(); const y = setup(); y.actor.skills = [skill];
  const start = x.city[action];
  assert.ok(actInternal(x.state, x.city.id, action, x.actor.id, true).ok);
  assert.ok(actInternal(y.state, y.city.id, action, y.actor.id, true).ok);
  if (action === 'defense') assert.ok(y.city[action] - start > x.city[action] - start);
  else {
    assert.equal(y.city[action], x.city[action]);
    const resource = action === 'commerce' ? 'gold' : 'food';
    assert.ok(y.city[resource] > x.city[resource]);
  }
}
{
  const x = setup(); x.actor.skills = ['tongshang']; x.city.commerce = 998;
  const result = actInternal(x.state, x.city.id, 'commerce', x.actor.id); assert.equal(x.city.commerce, 999); assert.ok(result.msg.includes('+1'));
}
{
  const x = setup(); x.actor.skills = ['muyong']; x.city.population = 200000; x.city.garrison = 1000; x.city.mix = { inf: 1000, cav: 0, arc: 0, nav: 0 };
  const pop = x.city.population; assert.ok(actConscript(x.state, x.city.id, x.actor.id).ok); assert.equal(pop - x.city.population, x.city.garrison - 1000); assert.equal(mixTotal(x.city.mix), x.city.garrison);
}
{
  const x = setup(); x.actor.skills = ['zhengxun']; x.city.garrison = 10000; x.city.mix = { inf: 10000, cav: 0, arc: 0, nav: 0 };
  assert.ok(actTrain(x.state, x.city.id, 'arc', x.actor.id).ok); assert.equal(x.city.mix.arc, Math.floor((350 + x.actor.lead + x.actor.war) / 10) * 100); assert.equal(mixTotal(x.city.mix), 10000);
}
{
  const x = setup(); const y = setup(); y.actor.skills = ['fumin'];
  actSettle(x.state, x.city.id, x.actor.id); actSettle(y.state, y.city.id, y.actor.id); assert.ok(y.city.population > x.city.population);
}
{
  const x = setup(); x.actor.skills = ['jianxian', 'nashi'];
  for (const g of Object.values(x.state.generals)) if (!g.faction) g.birthCityId = 'xiaopei';
  for (const [id, war] of [['jiaxu', 40], ['lvbu', 100]] as const) {
    Object.assign(x.state.generals[id], { faction: null, cityId: null, birthCityId: x.city.id, debutYear: 180, war });
  }
  x.state.rng.chance = () => true;
  assert.ok(actSearch(x.state, x.city.id, x.actor.id, true).ok);
  assert.equal(x.state.generals.lvbu.discovery?.loyalty, 85);
  assert.equal(x.state.generals.jiaxu.discovery, undefined);
}
{
  const x = setup(); x.actor.skills = ['chabao'];
  for (const t of Object.values(x.state.treasures)) t.holder = { type: 'hidden', cityId: x.city.id };
  assert.ok(Object.values(TREASURES).some(t => t.rarity === 'rare'));
  x.state.rng.chance = () => true;
  assert.equal(actSearchTreasure(x.state, x.city.id, x.actor.id).found?.rarity, 'legend');
}
{
  const x = setup(); x.actor.skills = ['shanbian', 'nashi']; const captive = x.state.generals.jiaxu;
  Object.assign(captive, { captive: true, cityId: x.city.id, loyalty: 10 }); x.state.rng.chance = () => true;
  assert.ok(actRecruit(x.state, x.city.id, x.actor.id).ok); assert.equal(captive.loyalty, 80);
}
// 月结技能同名不叠加，正常发俸时才增长忠诚
{
  const base = setup(); const boosted = setup();
  for (const x of [base, boosted]) {
    for (const general of Object.values(x.state.generals)) if (general.cityId === x.city.id) general.skills = [];
    x.actor.loyalty = 60;
    x.state.generals.xiahuiyuan.loyalty = 60;
  }
  boosted.actor.skills = ['jieliang', 'fuzhong'];
  // 其余势力没有行动人员，避免AI行动影响待测城市
  for (const x of [base, boosted]) for (const general of Object.values(x.state.generals)) if (general.faction !== x.state.playerFaction) general.acted = true;
  endTurn(base.state); endTurn(boosted.state);
  assert.ok(boosted.city.food > base.city.food);
  assert.equal(boosted.state.generals.xiahuiyuan.loyalty, base.state.generals.xiahuiyuan.loyalty + 1);
  assert.equal(base.actor.loyalty, 60);
  assert.equal(boosted.actor.loyalty, 60);
}
// 固定阵容千次计算验证上下界与可复现性
mage.skills = ['huoji']; mage.int = 99; g.skills = ['buzhen', 'guli']; enemy.skills = []; b.formation = { leader: enemy.id }; a.terrain = 'forest';
for (let i = 0; i < 1000; i++) {
  const result = evaluateClash(s, [a], b, () => s.rng.next());
  assert.ok(Number.isFinite(result.ratio) && result.ratio >= 0);
  assert.ok(result.ratio <= armyPower(s, a, false) * 1.35 * 1.08 / Math.max(1, armyPower(s, b, false) * .8 * .92) + 1e-9);
}
for (let i = 0; i < 3; i++) {
  const x = createNewGame(50 + i); const y = createNewGame(50 + i);
  for (let turn = 0; turn < 24; turn++) {
    endTurn(x, { controlAllFactions: true }); endTurn(y, { controlAllFactions: true });
    for (const city of Object.values(x.cities)) assert.equal(mixTotal(city.mix), city.garrison);
  }
  assert.deepEqual(x.cities, y.cities);
}
// v2 新增：移动/地形/谋略/指挥/内政与后勤
const lab = () => {
  const state = createNewGame(902);
  const city = state.cities.chenliu; const target = state.cities.xiaopei;
  const leader = state.generals.caocao; const advisor = state.generals.xunyu; const defender = state.generals.liubei;
  for (const g of Object.values(state.generals)) g.cityId = null;
  Object.assign(leader, { cityId: city.id, faction: city.owner, skills: [], acted: false });
  Object.assign(advisor, { cityId: city.id, faction: city.owner, skills: [], acted: false, int: 90 });
  Object.assign(defender, { cityId: target.id, faction: target.owner, skills: [], int: 70 });
  city.mix = { inf: 10000, cav: 0, arc: 0, nav: 0 }; city.garrison = 10000; city.morale = 60;
  target.mix = { inf: 10000, cav: 0, arc: 0, nav: 0 }; target.garrison = 10000; target.reserve = 0;
  const a: ArmyContext = { city, troops: 5000, terrain: 'plain', siege: true, defending: false, formation: { leader: leader.id, strategist: advisor.id } };
  const b: ArmyContext = { city: target, troops: 10000, terrain: 'plain', siege: false, defending: true, formation: { leader: defender.id } };
  return { state, city, leader, advisor, a, b };
};
{
  const x = lab();
  const opponent = x.state.generals.liubei;
  x.b.city.morale = 95;
  x.leader.war = opponent.war = 85;
  /** 预览当前双方的战力比 */
  const ratio = () => evaluateClash(x.state, [x.a], x.b).ratio;
  const base = ratio();
  x.leader.skills = ['hengdao'];
  assert.equal(ratio(), base);
  opponent.war--;
  const boosted = ratio();
  x.leader.skills = [];
  assert.ok(boosted > ratio());
  x.b.formation = {};
  const unguarded = ratio();
  x.leader.skills = ['hengdao'];
  assert.equal(ratio(), unguarded);
  x.b.formation = { leader: opponent.id };
  x.leader.skills = ['powei'];
  x.a.troops = x.b.troops;
  const equal = ratio();
  x.leader.skills = [];
  assert.equal(equal, ratio());
  x.b.city.reserve = 1;
  const normal = ratio();
  x.leader.skills = ['powei'];
  assert.ok(ratio() > normal);
  x.leader.skills = ['hezhen', 'buzhen'];
  assert.ok(ratio() > normal);
  x.advisor.skills = ['huoji', 'chiyan'];
  assert.equal(chooseTactic(x.state, x.a, x.b, 10001)!.gain, .16);
  x.advisor.skills = ['qimou', 'guanxing'];
  assert.equal(chooseTactic(x.state, x.a, x.b, 10001)!.chance, 1);
  opponent.skills = ['mingxin'];
  assert.equal(chooseTactic(x.state, x.a, x.b, 10001), null);
}

{
  const x = lab(); const base = armyPower(x.state, x.a);
  x.leader.skills = ['jixing']; assert.ok(armyPower(x.state, x.a) > base);
  x.a.terrain = 'mountain'; assert.equal(armyPower(x.state, x.a), armyPower(x.state, x.a, false));
}
{
  const x = lab(); x.a.terrain = 'forest'; const base = armyPower(x.state, x.a);
  x.leader.skills = ['congzhan']; assert.ok(armyPower(x.state, x.a) > base);
}
{
  const x = lab(); x.advisor.skills = ['huoji'];
  const base = chooseTactic(x.state, x.a, x.b, 10000)!;
  x.advisor.int = 50; x.advisor.skills = ['qimou', 'shenji']; assert.ok(chooseTactic(x.state, x.a, x.b, 10000));
  x.advisor.skills = ['huoji', 'liaoyuan']; assert.ok(chooseTactic(x.state, x.a, x.b, 10000)!.morale > base.morale);
}
{
  const x = lab(); assert.ok(commandCapOf({ ...x.leader, skills: ['jiezhi'] }) > commandCapOf({ ...x.leader, skills: [] }));
}
{
  const x = setup(); const y = setup();
  for (const z of [x, y]) { z.city.garrison = 10000; z.city.mix = { inf: 10000, cav: 0, arc: 0, nav: 0 }; }
  x.actor.skills = []; y.actor.skills = ['xunliang'];
  assert.ok(actTrain(x.state, x.city.id, 'arc', x.actor.id).ok);
  assert.ok(actTrain(y.state, y.city.id, 'arc', y.actor.id).ok);
  assert.ok(y.city.mix.arc > x.city.mix.arc); assert.equal(mixTotal(y.city.mix), 10000);
}
{
  const x = setup();
  const captive = x.state.generals.jiaxu;
  Object.assign(captive, { captive: true, cityId: x.city.id, loyalty: 1 });
  x.actor.skills = ['youlian'];
  x.state.rng.chance = () => false;
  assert.ok(actRecruit(x.state, x.city.id, x.actor.id).ok);
  assert.equal(captive.captive, false);
}
{
  const x = lab();
  x.leader.skills = ['menglie'];
  x.state.generals.liubei.skills = ['huwei'];
  x.state.rng.next = () => .55;
  const report = simulateDuel(x.state, x.leader, x.state.generals.liubei);
  assert.equal(report.rounds.filter(r => r.text.includes('护卫救险')).length, 1);
}
{
  const searchOf = (skills: string[]): { chance: number; loyalty: number } => {
    const x = setup(); x.actor.skills = skills;
    for (const g of Object.values(x.state.generals)) g.cityId = null;
    Object.assign(x.actor, { cityId: x.city.id, faction: x.city.owner, acted: false });
    // 先判定搜索，再判定登用，清誉只加成首次判定
    const chances: number[] = [];
    x.state.rng.chance = (v) => { chances.push(v); return true; };
    actSearch(x.state, x.city.id, x.actor.id);
    assert.equal(chances.length, 2);
    const [chance] = chances;
    const found = Object.values(x.state.generals).find((g) => g.id !== x.actor.id && g.cityId === x.city.id && g.faction === x.city.owner)!;
    return { chance, loyalty: found.loyalty };
  };
  const plain = searchOf([]); const honored = searchOf(['qingyu']);
  assert.ok(honored.chance > plain.chance && honored.loyalty > plain.loyalty);
}
{
  const harvestFood = (skill: string[]): number => {
    const x = setup(); x.city.food = 10000; x.city.agriculture = 500; x.state.month = 9;
    for (const g of Object.values(x.state.generals)) {
      if (g.cityId === x.city.id) g.skills = g.id === x.actor.id ? skill : [];
      if (g.faction !== x.state.playerFaction) g.acted = true;
    }
    endTurn(x.state);
    return x.city.food;
  };
  assert.ok(harvestFood(['tuntian']) > harvestFood([]));
}
{
  const starvedGarrison = (skill: string[]): number => {
    const x = setup(); x.city.food = -10000; x.city.agriculture = 0; x.city.garrison = 20000;
    x.city.mix = { inf: 20000, cav: 0, arc: 0, nav: 0 };
    for (const g of Object.values(x.state.generals)) {
      if (g.cityId === x.city.id) g.skills = g.id === x.actor.id ? skill : [];
      if (g.faction !== x.state.playerFaction) g.acted = true;
    }
    endTurn(x.state);
    return x.city.garrison;
  };
  assert.ok(starvedGarrison(['jizhen']) > starvedGarrison([]));
}
console.log(`技能校验通过：${Object.keys(SKILLS).length}项定义、${Object.keys(s.generals).length}人配置、席位/地形/计策反制、经营、上限、分兵守恒、1000次交锋及3组24回合同种子回归`);
