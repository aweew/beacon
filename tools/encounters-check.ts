import assert from 'node:assert/strict';
import { createGame } from '../src/core/data';
import { actSearch, advanceCalendar, popCap } from '../src/core/engine';
import { ENCOUNTERS, activeEncounter, beginEncounter, chooseEncounter, clueValid, encounterMonth, encounterOnSearch, encounterService, initEncounters, tickEncounters, validateEncounters, type EncounterVisit } from '../src/core/encounters';
import { SPECIAL_CHARACTERS } from '../src/core/special-characters';
import { HERO_GENERALS } from '../src/core/hero-catalog';
import { Rng } from '../src/core/rng';

/** 固定访问机会，便于针对每种服务验证实际结算 */
const fixture = (id = 'huatuo') => {
  const s = createGame(42, 'heroes');
  const cityId = ENCOUNTERS[id].cities[0], c = s.cities[cityId]; c.owner = s.playerFaction;
  c.gold = c.food = 1000; c.population = 100; c.morale = 50; c.defense = 0; c.agriculture = 100;
  s.generals.caocao.cityId = cityId; s.generals.caocao.acted = false;
  const g = s.generals.zhaoyun; g.faction = null; g.captive = g.dead = false; g.debutYear = 184; g.debutMonth = 1;
  if (id === 'xushao') g.discovery = { factionId: s.playerFaction, cityId, loyalty: 80 };
  const treasure = Object.keys(s.treasures).find(key => s.treasures[key].holder.type === 'hidden')!;
  const v: EncounterVisit = { id, cityId, arrival: encounterMonth(s), offers: ENCOUNTERS[id].services.map(service => ({ service,
    ...(['talent', 'review'].includes(service) ? { target: g.id } : service === 'treasure' ? { target: treasure } : {}),
  })) };
  s.encounters!.active = v; s.encounters!.seen.push(id);
  return { s, c, v };
};
assert.equal(Object.keys(ENCOUNTERS).length, 17);
for (const id of Object.keys(ENCOUNTERS)) {
  const { s, c, v } = fixture(id);
  assert.equal(s.generals[id], undefined);
  assert.ok(beginEncounter(s, c.id, 'caocao').ok, `${id}可拜访`);
  const gold = c.gold, food = c.food;
  const x = encounterService(s, v, v.offers[0]);
  assert.ok(x.valid && x.affordable, `${id}有实际服务`);
  assert.ok(chooseEncounter(s, id, v.arrival, v.offers[0].service).ok, `${id}可结算`);
  assert.equal(c.gold, gold + x.gold); assert.equal(c.food, food + x.food);
  assert.ok(!chooseEncounter(s, id, v.arrival, v.offers[0].service).ok, '禁止重复领取');
  assert.equal(c.gold, gold + x.gold); assert.equal(activeEncounter(s), undefined);
}
{
  const { s, c, v } = fixture(); c.population = popCap(c) - 2;
  assert.equal(encounterService(s, v, v.offers[0]).population, 2);
  assert.ok(beginEncounter(s, c.id, 'caocao').ok);
  const state = JSON.stringify(s.encounters); validateEncounters(s); assert.equal(JSON.stringify(s.encounters), state);
  c.food = 0; assert.ok(!chooseEncounter(s, v.id, v.arrival, 'clinic').ok); assert.equal(c.population, popCap(c) - 2);
  c.food = 100; assert.ok(chooseEncounter(s, v.id, v.arrival, 'clinic').ok); assert.equal(c.population, popCap(c));
}
{
  const { s, c, v } = fixture('simahui'); beginEncounter(s, c.id, 'caocao');
  s.generals.zhaoyun.faction = 'yuan'; assert.ok(!chooseEncounter(s, v.id, v.arrival, 'talent').ok);
  assert.ok(chooseEncounter(s, v.id, v.arrival, 'leave').ok);
}
{
  const { s, c, v } = fixture('simahui'); beginEncounter(s, c.id, 'caocao'); chooseEncounter(s, v.id, v.arrival, 'talent');
  const clue = s.encounters!.clues[0]; assert.ok(clueValid(s, clue)); s.generals.zhaoyun.dead = true; assert.ok(!clueValid(s, clue));
}
{
  const { s, c, v } = fixture(); c.owner = 'yuan'; assert.ok(!beginEncounter(s, c.id, 'caocao').ok); assert.ok(!chooseEncounter(s, v.id, v.arrival, 'clinic').ok);
}
{
  const s = createGame(13, 'heroes'); const rng = s.rng.snapshot();
  assert.equal(tickEncounters(s), ''); advanceCalendar(s); assert.ok(activeEncounter(s), '第二个月保底首遇');
  assert.equal(s.rng.snapshot(), rng, '出场独立随机流不改变普通游戏随机序列');
  const e = JSON.stringify(s.encounters); tickEncounters(s); assert.equal(JSON.stringify(s.encounters), e, '同月不重抽');
  const v = activeEncounter(s)!; s.year = 184; s.month = 12; v.arrival = encounterMonth(s);
  advanceCalendar(s); assert.ok(activeEncounter(s)); advanceCalendar(s); assert.ok(activeEncounter(s)); advanceCalendar(s); assert.equal(activeEncounter(s), undefined, '含当月停留三个月，跨年正确');
}
{
  const { s, c, v } = fixture('zhangshiping'); beginEncounter(s, c.id, 'caocao'); chooseEncounter(s, v.id, v.arrival, 'gift');
  s.encounters!.active = { ...v, actorId: undefined }; s.generals.caocao.acted = false;
  assert.equal(encounterService(s, v, { service: 'gift' }).valid, false, '赠礼每局一次');
  assert.ok(encounterService(s, v, { service: 'trade' }).valid);
}
{
  const { s, c } = fixture(); s.generals.caocao.acted = true;
  assert.ok(!beginEncounter(s, c.id, 'caocao').ok);
  // 找到偶遇命中的独立随机位置，不修改普通随机流
  for (let seed = 1; seed < 100; seed++) { const r = new Rng(seed); if (r.next() < .2) { s.encounters!.rng = new Rng(seed).snapshot(); break; } }
  assert.ok(encounterOnSearch(s, c, 'caocao')?.ok, '搜索已用行动仍可偶遇');
  assert.equal(s.encounters!.active?.actorId, 'caocao');
  assert.equal(encounterOnSearch(s, c, 'caocao'), null, '待决会面不重复偶遇');
}
{
  const { s, c } = fixture(); s.rng.chance = () => true;
  s.generals.zhaoyun.birthCityId = c.id;
  assert.ok(actSearch(s, c.id, 'caocao', true).ok);
  assert.equal(s.encounters!.active?.actorId, undefined, '普通人才成功不触发特殊偶遇');
}
{
  const s = createGame(1); delete s.encounters; s.year = 200; s.month = 8;
  validateEncounters(s); assert.equal(s.encounters!.start, encounterMonth(s)); assert.equal(s.encounters!.active, undefined, '旧档不补发过往机会');
  for (const id of Object.keys(SPECIAL_CHARACTERS)) s.generals[id] = { ...s.generals.caocao, ...HERO_GENERALS.find(g => g.id === id)!, id };
  for (let i = 0; i < 24; i++) advanceCalendar(s);
  assert.equal(s.encounters!.active, undefined, '旧档同名武将不生成事件副本');
}
{
  const { s } = fixture(); const raw = JSON.stringify(s.encounters);
  for (const mutation of [
    (e: NonNullable<typeof s.encounters>) => { e.rng = -1; },
    (e: NonNullable<typeof s.encounters>) => { e.active!.offers[0].service = 'gift'; },
    (e: NonNullable<typeof s.encounters>) => { e.active!.cityId = 'missing'; },
    (e: NonNullable<typeof s.encounters>) => { e.active!.actorId = 'missing'; },
    (e: NonNullable<typeof s.encounters>) => { e.gifts = ['huatuo']; },
  ]) { s.encounters = JSON.parse(raw); mutation(s.encounters!); assert.throws(() => validateEncounters(s), /特殊人物/); }
}
console.log('encounters: 17人服务、重复结算、满值、资源不足、失守、目标失效、独立随机流、停留跨年、旧档与存档校验通过');

// 限定候选为华佗，逐月检查冷却边界与有效月份保底
for (const scenario of ['classic', 'heroes'] as const) {
  const s = createGame(42, scenario), e = initEncounters(s), start = encounterMonth(s);
  for (const c of Object.values(s.cities)) c.owner = null;
  const c = s.cities.chenliu; c.owner = s.playerFaction; c.food = 1000; c.population = 100;
  for (const t of Object.values(s.treasures)) t.holder = { type: 'faction', factionId: s.playerFaction };
  e.seen = ['huatuo']; e.departed.huatuo = start; e.lastDeparture = start; e.misses = 5;
  const month = (offset: number): void => { s.year = Math.floor((start + offset) / 12); s.month = (start + offset) % 12 + 1; tickEncounters(s); };
  for (let i = 1; i < 12; i++) { month(i); assert.equal(e.active, undefined); assert.equal(e.misses, 5, '无合适候选不计有效月'); }
  month(12); assert.equal(e.active?.id, 'huatuo', `${scenario}满12月可再次出场，6个有效月保底`);
  delete e.active; e.departed = {}; e.lastDeparture = start + 12; e.misses = 5;
  month(13); month(14); assert.equal(e.active, undefined, '全局离去后至少间隔3月');
  month(15); assert.ok(e.active);
}
for (const id of ['huatuo', 'zhangzhongjing', 'wupu', 'zhengxuan', 'huangchengyan']) {
  const { s, c, v } = fixture(id); c.morale = 100; c.agriculture = 999; c.population = popCap(c);
  if (id !== 'huangchengyan') assert.equal(encounterService(s, v, v.offers[0]).valid, false, '没有实际收益时不可消费');
}
for (const id of ['zuoci', 'xushao']) {
  const { s, c, v } = fixture(id); beginEncounter(s, c.id, 'caocao');
  if (id === 'zuoci') s.treasures[v.offers[0].target!].holder = { type: 'faction', factionId: s.playerFaction };
  else delete s.generals.zhaoyun.discovery;
  assert.equal(chooseEncounter(s, id, v.arrival, v.offers[0].service).ok, false, '失效宝物与品评目标不得结算');
}
console.log('encounters: 双剧本12月冷却、3月间隔、6有效月保底、满值与目标失效通过');
