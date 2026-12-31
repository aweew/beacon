import { discoveryHighlight } from '../src/ui/highlights';
import { courtesyNameOf } from '../src/core/general-profile';
import assert from 'node:assert/strict';
import { actEnlist, actSearch, searchAdvice, hiddenTreasuresIn, enlistChance, freeGenerals, garrisonCap, popCap, advisorFavor, effStats } from '../src/core/engine';
import { tierOfCity } from '../src/core/data';
import { createTacticalGame } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { deserialize, serialize } from '../src/core/tactical/state';

// 献策只读，重开菜单和读档都不能重抽，也不能推进搜索的随机流。
const trial = createTacticalGame(42, 'heroes');
const capital = trial.game.cities.xuchang;
const beforeAdvice = serialize(trial);
const advice = searchAdvice(trial.game, capital)!;
assert.deepEqual(searchAdvice(trial.game, capital), advice);
assert.equal(serialize(trial), beforeAdvice);
const loaded = deserialize(beforeAdvice);
const restoredAdvice = searchAdvice(loaded.game, loaded.game.cities.xuchang)!;
assert.equal(restoredAdvice.advisor.id, advice.advisor.id);
assert.equal(restoredAdvice.accuracy, advice.accuracy);
assert.equal(restoredAdvice.search, advice.search);
assert.equal(restoredAdvice.treasure, advice.treasure);
assert.equal(searchAdvice(trial.game, trial.game.cities.jiangling), null);
trial.game.factions.cao.advisorId = advice.advisor.id;
advice.advisor.int = 100;
assert.equal(searchAdvice(trial.game, capital)?.accuracy, 1);
assert.equal(searchAdvice(trial.game, capital)?.search, true);
assert.equal(searchAdvice(trial.game, capital)?.treasure, true);
for (const g of freeGenerals(trial.game, capital.id)) {
  g.discovery = { factionId: 'cao', cityId: capital.id, loyalty: 80 };
}
for (const t of hiddenTreasuresIn(trial.game, capital.id)) t.holder = { type: 'stash', factionId: 'cao' };
assert.equal(searchAdvice(trial.game, capital)?.search, false, '已经发现的武将不重复推荐');
assert.equal(searchAdvice(trial.game, capital)?.treasure, false);
advice.advisor.int = 40;
assert.equal(searchAdvice(trial.game, capital)?.accuracy, .7);
assert.ok(Array.from({ length: 12 }, (_, i) => {
  trial.game.month = i + 1;
  return searchAdvice(trial.game, capital)?.treasure;
}).includes(true), '低智力军师可能误判空城藏宝');
for (const g of Object.values(trial.game.generals)) if (g.faction === 'cao') g.captive = true;
assert.equal(searchAdvice(trial.game, capital), null);

const s = createTacticalGame(42, 'heroes');
const city = s.game.cities.xuchang;
const actor = Object.values(s.game.generals).find(g => g.cityId === city.id && g.faction === city.owner && !g.dead && !g.captive)!;
actor.acted = false;
const target = freeGenerals(s.game, city.id)[0];
assert.ok(target, '许昌开局有本籍在野人才');
assert.equal(target.birthCityId, city.id, '搜索目标出生在搜索城市');
s.game.rng.chance = () => true;
s.game.rng.pick = <T>(items: T[]): T => items[0];
const recruits = s.game.stats.recruits, gold = city.gold;
assert.equal(actSearch(s.game, city.id, actor.id, true).ok, true);
assert.equal(target.faction, null, '发现不改变归属');
assert.equal(target.discovery?.cityId, city.id);
assert.equal(s.game.stats.recruits, recruits, '发现不计入招募功业');
assert.equal(city.gold, gold, '搜索免费');
const saved = deserialize(serialize(s));
assert.deepEqual(saved.game.generals[target.id].discovery, target.discovery, '暂缓登用跨读档保留');
saved.realm.ap = 0;
const enlisted = applyCommand(saved, { type: 'internal', action: 'enlist', cityId: city.id, generalId: target.id });
assert.equal(enlisted.ok, true, enlisted.message);
assert.equal(enlisted.state.game.generals[target.id].faction, s.game.playerFaction);
assert.equal(enlisted.state.game.generals[target.id].discovery, undefined);
assert.equal(enlisted.state.game.stats.recruits, recruits + 1);
assert.equal(enlisted.state.game.cities[city.id].gold, gold, '登用不重复收费');
assert.equal(enlisted.state.realm.ap, 0, '登用不再次消耗政令');
const duplicate = applyCommand(enlisted.state, { type: 'internal', action: 'enlist', cityId: city.id, generalId: target.id });
assert.equal(duplicate.ok, false, '重复登用被拒绝');
assert.equal(duplicate.state, enlisted.state, '失败不改变状态');
const lost = deserialize(serialize(s));
lost.game.cities[city.id].owner = null;
assert.equal(actEnlist(lost.game, city.id, target.id).ok, false, '城池失守后不可登用');
const absent = freeGenerals(saved.game).find(g => !g.discovery)!;
assert.equal(actEnlist(saved.game, city.id, absent.id).ok, false, '未发现者不可直接登用');
const dead = deserialize(serialize(s));
dead.game.generals[target.id].dead = true;
assert.equal(actEnlist(dead.game, city.id, target.id).ok, false, '阵亡者不可登用');
const corrupt = JSON.parse(serialize(s));
corrupt.game.generals[target.id].discovery.loyalty = 101;
assert.throws(() => deserialize(JSON.stringify(corrupt)), /搜索记录无效/);
console.log('discovery-check: 发现与登用分离、存档保留、资源与功业、重复登用、城池失守、未发现、阵亡及存档校验通过');

// 交涉失败也提交状态，人才保留；跨读档禁止当月无限重试
const refused = deserialize(serialize(s));
refused.game.rng.chance = () => false;
assert.equal(actEnlist(refused.game, city.id, target.id).ok, true);
assert.equal(refused.game.generals[target.id].faction, null);
assert.equal(refused.game.stats.recruits, recruits);
const retry = deserialize(serialize(refused));
assert.equal(actEnlist(retry.game, city.id, target.id).ok, false);
retry.game.month += 1;
retry.game.rng.chance = () => true;
assert.equal(actEnlist(retry.game, city.id, target.id).ok, true);
assert.equal(retry.game.generals[target.id].faction, retry.game.playerFaction);
const low = { ...actor, charm: 30, int: 30 };
assert.ok(enlistChance(s.game, { ...low, charm: 90 }) > enlistChance(s.game, low));
assert.ok(enlistChance(s.game, { ...low, int: 90 }) > enlistChance(s.game, low));
assert.ok(enlistChance(s.game, { ...low, charm: 1000, int: 1000 }) <= .95);
const profile = discoveryHighlight(target, s.game);
assert.match(profile.profile!, /兵种适性/);
const courtesy = courtesyNameOf(target);
if (courtesy) assert.ok(profile.profile!.includes(courtesy));
assert.match(profile.detail, /登用成功率/);
// 穷举全部事件权重，同时检查正常奖励和各项容量边界
for (const full of [false, true]) {
  for (let event = 0; event < 100; event++) {
    const state = deserialize(serialize(s));
    const c = state.game.cities[city.id];
    const g = state.game.generals[actor.id]; g.acted = false;
    for (const free of freeGenerals(state.game, city.id)) { free.faction = c.owner; delete free.discovery; }
    g.war = 30; g.int = 95;
    c.gold = full ? 100 : 1000;
    c.commerce = c.agriculture = full ? 999 : 100;
    c.population = full ? popCap(c) + 1 : 1000;
    c.defense = full ? tierOfCity(c).defenseCap : 0;
    c.garrison = full ? garrisonCap(c) : 1000;
    c.mix = { inf: c.garrison, cav: 0, arc: 0, nav: 0 };
    const before = { ...c };
    state.game.rng.int = (min, max) => min === 0 && max === 99 ? event : min;
    const result = actSearch(state.game, c.id, g.id, true);
    assert.equal(result.ok, true, result.msg);
    assert.ok(g.acted);
    assert.equal(state.game.stats.recruits, recruits);
    const goldGain = event < 14 ? 120 : event >= 42 && event < 52 ? 100 : 0;
    assert.doesNotMatch(result.msg, /费钱|钱 -0/);
    const bandits = (event >= 52 && event < 66) || (event >= 92 && event < 96);
    // 商业、农业满级时沿用现有分支，继续尝试城防收益
    if (event >= 66 && event < 86 && full) assert.match(result.msg, /城防已至上限/);
    if (event >= 66 && event < 76 && !full) assert.match(result.msg, /护送商队入城，市集兴旺，商业 \+4/);
    if (bandits) assert.match(result.msg, full ? /驻军已满/ : /说服盗匪加入我军/);
    assert.equal(c.gold, before.gold + goldGain);
    assert.equal(c.food, before.food + (event >= 14 && event < 28 ? 200 : 0));
    assert.equal(c.population, before.population + (!full && event >= 28 && event < 42 ? 300 : 0));
    assert.equal(c.garrison, before.garrison + (!full && bandits ? 100 : 0));
    assert.equal(Object.values(c.mix).reduce((sum, count) => sum + count, 0), c.garrison);
    assert.equal(c.commerce, before.commerce + (!full && event >= 66 && event < 76 ? 4 : 0));
    assert.equal(c.agriculture, before.agriculture + (!full && event >= 76 && event < 86 ? 4 : 0));
    assert.equal(c.defense, before.defense + (!full && event >= 86 && event < 92 ? 3 : 0));
  }
}
// 两段遇匪权重都区分文武，满编前仅补足空位
for (const event of [52, 65, 92, 95]) {
  for (const war of [30, 80, 95]) {
    const state = deserialize(serialize(s)).game;
    const c = state.cities[city.id], g = state.generals[actor.id];
    Object.assign(g, { acted: false, war, lead: 90, int: 90 });
    c.gold = 100;
    const initial = c.garrison = garrisonCap(c) - 7;
    c.mix = { inf: initial, cav: 0, arc: 0, nav: 0 };
    state.rng.chance = () => false;
    state.rng.int = (min, max) => min === 0 && max === 99 ? event : max;
    const result = actSearch(state, c.id, g.id, true);
    assert.match(result.msg, war === 30 ? /说服盗匪.*驻军 \+7/ : /击败盗匪.*钱 \+180/);
    assert.equal(c.gold, war === 30 ? 100 : 280);
    assert.equal(c.garrison, initial + (war === 30 ? 7 : 0));
    assert.equal(Object.values(c.mix).reduce((sum, n) => sum + n, 0), c.garrison);
  }
}
// 本城人才的发现加成保留 95% 上限，交涉概率不变
for (const high of [false, true]) {
  const state = createTacticalGame(42, 'heroes').game;
  const g = state.generals[actor.id];
  g.acted = false; g.int = g.charm = high ? 1000 : 0; g.skills = [];
  const expected = Math.min(.95, .28 + effStats(state, g).int / 250 + g.charm / 500 + advisorFavor(state, city.owner!));
  let chance = 0;
  state.rng.chance = p => { chance = p; return true; };
  assert.equal(actSearch(state, city.id, g.id, true).ok, true);
  assert.ok(Math.abs(chance - expected) < 1e-9, `发现概率 ${chance}`);
}
const invalidAttempt = JSON.parse(serialize(s));
invalidAttempt.game.generals[target.id].discovery.enlistAttemptMonth = -1;
assert.throws(() => deserialize(JSON.stringify(invalidAttempt)), /搜索记录无效/);
console.log('搜索事件、概率属性、失败重试限制、资料展示与存档边界检查通过');
