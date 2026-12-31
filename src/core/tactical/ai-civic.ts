import { RANKS, tierOfCity } from '../data';
import { actConscript, actDrill, actInternal, actReserve, actSettle, cityGenerals, effStats, garrisonCap, popCap } from '../engine';
import { EQUIPMENT, productionCapacity, productionCost, productionOfficers } from './armaments';
import { applyAiOrder } from './commands';
import { distance, isCityBesieged } from './grid';
import type { TacticalState, Equipment } from './types';

/** 按敌军距离与城池容量确定留守目标；资源预算保守估算，不预支未来收成 */
export const aiCityNeeds = (s: TacticalState, cityId: string) => {
  const c = s.game.cities[cityId], at = s.cityHex[cityId];
  const enemies = Object.values(s.armies).filter(a => a.faction !== c.owner && a.weapon !== 'supply' && distance(a, at) <= 6);
  const threat = enemies.reduce((sum, a) => sum + a.troops, 0);
  const frontier = threat > 0 || Object.values(s.game.cities).some(e => e.owner && e.owner !== c.owner && distance(at, s.cityHex[e.id]) <= 14);
  const cap = garrisonCap(c);
  const target = Math.min(cap, Math.max(frontier ? 3000 : 1500, Math.ceil(cap * (frontier ? .4 : .2)), Math.ceil(threat * 1.2 - c.defense * 3)));
  const field = Object.values(s.armies).filter(a => a.faction === c.owner && a.home === cityId);
  const officers = new Set([...cityGenerals(s.game, cityId).filter(g => g.faction === c.owner).map(g => g.id), ...field.flatMap(a => a.officers)]);
  const salary = [...officers].reduce((sum, id) => sum + (RANKS[s.game.generals[id].rank]?.salary ?? 0), 0);
  const monthlyFood = Math.ceil((c.garrison + c.reserve) / 100) + field.reduce((sum, a) => sum + Math.ceil(a.troops / 100 * (a.weapon === 'horse' ? 1.3 : 1)), 0);
  return { target, frontier, threat, food: Math.max(300, monthlyFood * 3), gold: salary * 3 + 100 };
};

/** 每次成功行动后重新评估；失败继续尝试其他事务，每名可用武将至多行动一次 */
export const runAiCityAffairs = (s: TacticalState, cityId: string, preparingDeployment: boolean): void => {
  const c = s.game.cities[cityId];
  if (c.kind !== 'city' || !c.owner || c.owner === s.game.playerFaction) return;
  const besieged = isCityBesieged(s, cityId);
  const limit = productionOfficers(s, cityId).length;
  for (let step = 0; step < limit; step++) {
    const available = productionOfficers(s, cityId);
    if (!available.length) break;
    const needs = aiCityNeeds(s, cityId);
    const military = available.slice().sort((a, b) => {
      const x = effStats(s.game, a), y = effStats(s.game, b);
      return y.lead * 4 + y.war * 3 - x.lead * 4 - x.war * 3 || a.id.localeCompare(b.id);
    })[0];
    const civil = available[0];
    const trainer = available.slice().sort((a, b) => effStats(s.game, b).lead - effStats(s.game, a).lead || a.id.localeCompare(b.id))[0];
    /** 行动支出保留三个月俸禄与军粮，征兵另计新增兵员口粮 */
    const afford = (gold: number, food = 0): boolean => c.gold - gold >= needs.gold && c.food - food >= needs.food;
    /** 政务沿用正式费用、上限与围城校验 */
    const develop = (kind: 'agriculture' | 'commerce' | 'defense'): boolean => c.gold - 100 >= needs.gold && actInternal(s.game, cityId, kind, civil.id, besieged).ok;
    const actions: (() => boolean)[] = [];
    if (c.food < needs.food) actions.push(() => develop('agriculture'));
    if (besieged && needs.threat > c.garrison + c.reserve && !c.reserve) {
      actions.push(() => afford(150, 150 + Math.ceil(Math.min(tierOfCity(c).reserveCap, c.population * .05) / 100) * 3)
        && actReserve(s.game, cityId, military.id).ok);
    }
    if (c.garrison < needs.target) {
      const stats = effStats(s.game, military);
      const recruit = Math.min(garrisonCap(c) - c.garrison, Math.round(c.population * .06), Math.ceil((tierOfCity(c).recruitBase + stats.lead * 4 + stats.war * 3) * 1.15));
      actions.push(() => afford(200, 150 + Math.ceil(recruit / 100) * 3) && actConscript(s.game, cityId, military.id, besieged).ok);
    }
    if (c.morale < (preparingDeployment ? 85 : 70)) actions.push(() => afford(100, 100) && actDrill(s.game, cityId, trainer.id).ok);
    // 优先补足一种可出征兵装，避免把每一种库存都填满而耗尽钱库。
    if (c.garrison >= 1000 && !s.arsenals[cityId].order && c.food >= needs.food) actions.push(() => {
      const weapon = (['spear', 'halberd', 'bow', 'horse'] as Equipment[])
        .sort((a, b) => s.arsenals[cityId].stock[b] - s.arsenals[cityId].stock[a])[0];
      const target = Math.min(6000, Math.max(1000, c.garrison - (needs.frontier ? 1500 : 1000)));
      const missing = target - s.arsenals[cityId].stock[weapon];
      if (missing <= 0) return false;
      const amount = Math.min(productionCapacity(s, cityId, civil.id, weapon), Math.ceil(missing / 1000) * 1000,
        Math.max(0, Math.floor((c.gold - needs.gold - 100) / EQUIPMENT[weapon].cost)) * 1000);
      return amount > 0 && afford(productionCost(s, c.owner!, weapon, amount))
        && applyAiOrder(s, { type: 'produce', cityId, generalId: civil.id, weapon, amount }, c.owner!);
    });
    if (c.population < popCap(c) * .75) actions.push(() => afford(0, 200) && actSettle(s.game, cityId, civil.id).ok);
    if (needs.frontier && c.defense < Math.min(180, tierOfCity(c).defenseCap)) actions.push(() => develop('defense'));
    const development = c.agriculture < c.commerce ? ['agriculture', 'commerce'] as const : ['commerce', 'agriculture'] as const;
    for (const kind of development) actions.push(() => develop(kind));
    if (!actions.some(action => action())) break;
  }
};
