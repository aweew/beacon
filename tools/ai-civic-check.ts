import assert from 'node:assert/strict';
import { cityGenerals } from '../src/core/engine';
import { aiCityNeeds, runAiCityAffairs } from '../src/core/tactical/ai-civic';
import { createTacticalGame, suggestDeployment } from '../src/core/tactical/world';
import { advanceAiBatch } from '../src/core/tactical/turn';
import { applyCommand } from '../src/core/tactical/commands';
import { cloneState, serialize } from '../src/core/tactical/state';

const base = createTacticalGame(42);
/** 使用真实城池与武将，只隔离经济和出征条件 */
const fixture = (workers = 1) => {
  const s = cloneState(base, true), c = s.game.cities.xuchang;
  s.game.playerFaction = Object.keys(s.game.factions).find(f => f !== c.owner)!;
  s.phase = 'ai';
  Object.assign(c, { gold: 50000, food: 50000, population: 100000, garrison: 8000, morale: 100, agriculture: 500, commerce: 500 });
  c.mix = { inf: c.garrison, arc: 0, cav: 0, nav: 0 };
  const officers = cityGenerals(s.game, c.id).filter(g => g.faction === c.owner);
  assert.ok(officers.length >= workers);
  officers.forEach((g, i) => { g.acted = i >= workers; });
  for (const key of ['spear', 'halberd', 'bow', 'horse'] as const) s.arsenals[c.id].stock[key] = 10000;
  return { s, c, officers };
};

{
  const { s, c } = fixture(); c.morale = 30;
  runAiCityAffairs(s, c.id, false);
  assert.ok(c.morale > 30, '低士气主动训练');
  assert.equal(c.gold, 49900); assert.equal(c.food, 49900);
}
{
  const { s, c } = fixture(); c.morale = 75;
  runAiCityAffairs(s, c.id, true);
  assert.ok(c.morale > 75, '准备出征时训练到更高士气');
}
{
  const { s, c, officers } = fixture(3); c.garrison = 500; c.mix.inf = 500; c.morale = 30;
  runAiCityAffairs(s, c.id, true);
  assert.ok(c.garrison > 500, '补充驻军');
  assert.equal(officers.slice(0, 3).filter(g => g.acted).length, 3, '多名武将依次行动');
  const before = serialize(s); runAiCityAffairs(s, c.id, true);
  assert.equal(serialize(s), before, '已行动武将不会重复消耗资源');
}
{
  const { s, c } = fixture(); c.garrison = 500; c.mix.inf = 500; c.population = 20000;
  runAiCityAffairs(s, c.id, false);
  assert.equal(c.garrison, 500, '人口不足不得征兵');
  assert.ok(c.population > 20000, '征兵失败后回退安民');
}
{
  const { s, c } = fixture(); c.food = 0; c.garrison = 500; c.mix.inf = 500;
  runAiCityAffairs(s, c.id, false);
  assert.ok(c.agriculture > 500, '缺粮优先农业');
  assert.equal(c.garrison, 500); assert.equal(c.food, 0);
}
{
  const { s, c } = fixture(); c.agriculture = 999; c.commerce = 999;
  const needs = aiCityNeeds(s, c.id); c.gold = needs.gold; c.food = needs.food;
  const before = serialize(s); runAiCityAffairs(s, c.id, false);
  assert.equal(serialize(s), before, '储备边界不透支钱粮');
}
{
  const { s, c } = fixture(); c.agriculture = 999; c.commerce = 400; c.food = 0;
  runAiCityAffairs(s, c.id, false);
  assert.ok(c.commerce > 400 || c.defense > base.game.cities[c.id].defense, '农业满级时回退其他政务');
}
{
  const { s, c } = fixture();
  const target = aiCityNeeds(s, c.id).target;
  c.population = 30000; c.defense = 0;
  assert.ok(aiCityNeeds(s, c.id).target <= target, '征兵目标受容量约束');
  s.game.playerFaction = c.owner!;
  const before = serialize(s); runAiCityAffairs(s, c.id, true);
  assert.equal(serialize(s), before, '电脑不代办玩家城市');
}
{
  const { s, c } = fixture(); c.morale = 70;
  runAiCityAffairs(s, c.id, false);
  assert.equal(c.morale, 70, '达到日常阈值不再训练');
}
{
  const { s, c } = fixture(0);
  const before = serialize(s); runAiCityAffairs(s, c.id, true);
  assert.equal(serialize(s), before, '没有可用武将时不行动');
}
{
  const { s, c } = fixture();
  const suggestion = suggestDeployment(base, 'xuchang')!;
  const deployed = applyCommand(base, { type: 'deploy', cityId: 'xuchang', ...suggestion, food: 180 });
  assert.ok(deployed.ok, deployed.message);
  const army = Object.values(deployed.state.armies)[0];
  const target = aiCityNeeds(s, c.id).target;
  s.armies[army.id] = { ...army, ...s.cityHex[c.id], faction: s.game.playerFaction, troops: 10000 };
  assert.ok(aiCityNeeds(s, c.id).target > target, '敌军逼近提高驻军目标');
  const beforeGold = c.gold;
  for (const key of ['spear', 'halberd', 'bow', 'horse'] as const) s.arsenals[c.id].stock[key] = 0;
  c.food = 0;
  runAiCityAffairs(s, c.id, false);
  assert.equal(s.arsenals[c.id].order, undefined, '缺粮时不安排生产');
  assert.ok(c.gold >= beforeGold - 100);
}
console.log('ai-civic-check: 训练、多人调度、失败回退、预算、上限与玩家隔离通过');

for (const seed of [7, 42, 2026]) {
  let s = createTacticalGame(seed);
  const population = Object.values(s.game.cities).reduce((sum, c) => sum + c.population, 0);
  let starvation = 0, cityStarvation = 0;
  for (let month = 0; month < 24 && !s.game.winner; month++) {
    const start = applyCommand(s, { type: 'end' }); assert.ok(start.ok, start.message);
    s = advanceAiBatch(start.state, Infinity);
    assert.equal(s.phase, 'player');
    for (const c of Object.values(s.game.cities)) {
      assert.ok([c.gold, c.food, c.population, c.garrison, c.morale].every(v => Number.isFinite(v) && v >= 0));
      assert.ok(c.morale <= 100);
      if (c.owner && c.owner !== s.game.playerFaction && !c.food && c.garrison) { starvation++; if (c.kind === 'city') cityStarvation++; }
    }
  }
  console.log(JSON.stringify({ seed, months: s.game.turnCount, starvationSettlementMonths: starvation, starvationCityMonths: cityStarvation,
    populationChange: Object.values(s.game.cities).reduce((sum, c) => sum + c.population, 0) - population,
    armies: Object.values(s.armies).length }));
}
