import { resolveSiege } from './siege';
import { City, FactionId, GameState, StatKey } from './types';
import {
  actEquip,
  actConscript,
  actInternal,
  actMove,
  actRecruit,
  actReserve,
  actSearch,
  actSearchTreasure,
  actSettle,
  captivesIn,
  cityGenerals,
  factionCities,
  factionGenerals,
  freeGenerals,
  garrisonCap,
  effStats,
  equippedTreasure,
  hiddenTreasuresIn,
  popCap,
  cityCommandCap,
} from './engine';
import { routeTerrain, TREASURES, tierOfCity } from './data';
import { AttackForce, previewAttack, roughPower, tryAttack } from './battle';

/**
 * 简单但不出蠢的 AI：
 * 1) 每城先判断是否值得进攻（战力优势 1.3 倍以上且兵多粮足）；
 * 2) 否则按需求安排内政：缺粮开发农业 → 劝降俘虏 → 征兵 → 商业 → 城防 → 搜索在野。
 */
export function runAiTurn(s: GameState, fid: FactionId): void {
  const cities = factionCities(s, fid);
  const aggr = 0.3 + Math.min(0.4, s.turnCount / 80);

  for (const c of cities) {
    // --- 进攻判断 ---
    const myCap = cityCommandCap(s, c.id);
    if (c.garrison >= 2500 && myCap > 0 && s.rng.chance(aggr)) {
      const targets = c.neighbors
        .map((id) => s.cities[id])
        .filter((t) => t.owner !== null && t.owner !== fid);
      let best: City | null = null;
      let bestRatio = 0;
      let bestJoins: City[] = [];
      const myN = cities.length;
      for (const t of targets) {
        // 会攻评估：主城战力 + 至多两路援军（须与目标相邻，按六成折算）
        // 援军同样受指挥上限制约：评估按实际可出之兵折算
        // 战力评估计入来路地形与兵种构成：山道损骑、水路损陆师，AI 自会掂量
        const capOf = (id: string): number => cityCommandCap(s, id);
        const troopsOf = (city: City): number => Math.min(city.garrison, capOf(city.id));
        const joins = t.neighbors
          .filter((n) => n !== c.id && s.cities[n].owner === c.owner && s.cities[n].garrison >= 2500 && capOf(n) > 0)
          .map((n) => s.cities[n])
          .sort((a, b) => roughPower(s, b, troopsOf(b), routeTerrain(b, t)) - roughPower(s, a, troopsOf(a), routeTerrain(a, t)))
          .slice(0, 2);
        // 阈值随总体势差调整：
        // - 对方只剩两城及以下：收尾，1.1 就动手
        // - 我方城池数占优：物质优势允许磨血（守军不会自行恢复，ratio>=1 的进攻每回重创守军）
        // - 均势：1.4 才肯决战
        const theirN = factionCities(s, t.owner as FactionId).length;
        let threshold = 1.4;
        if (theirN <= 2) threshold = 1.1;
        else if (myN > theirN) threshold = Math.max(1.1, 1.4 - 0.06 * (myN - theirN));
        // 守城评估计入民兵与城防等级加成：等级高的城更难啃，AI 须掂量
        const ratio = previewAttack(s, [{ fromId: c.id, troops: Math.min(c.garrison, myCap) }, ...joins.map((j) => ({ fromId: j.id, troops: Math.round(troopsOf(j) * .6) }))], t).ratio;
        const forecast = resolveSiege({ attackers: Math.min(c.garrison, myCap) + joins.reduce((sum, j) => sum + Math.round(troopsOf(j) * .6), 0),
          defenders: t.garrison + t.reserve, ratio, defense: t.defense, attackerMorale: c.morale, defenderMorale: t.morale, plan: 'balanced' });
        if ((t.kind !== 'city' || joins.length > 0) && forecast.captured && ratio > threshold && ratio > bestRatio) {
          best = t;
          bestRatio = ratio;
          bestJoins = joins;
        }
      }
      if (best) {
        const forces: AttackForce[] = [
          { fromId: c.id, troops: Math.min(Math.round(c.garrison * s.rng.range(0.7, 0.95)), myCap) },
        ];
        for (const j of bestJoins) {
          const jCap = cityCommandCap(s, j.id);
          if (jCap <= 0) continue;
          forces.push({ fromId: j.id, troops: Math.min(Math.round(j.garrison * s.rng.range(0.55, 0.8)), jCap) });
        }
        const res = tryAttack(s, forces, best.id, s.rng.chance(0.35));
        if (res.ok) continue; // 此城本月已用去打仗
      }
    }

    // --- 内政安排：每名可用武将一个行动 ---
    let guard = 0;
    while (guard++ < 8 && chooseAiAction(s, c)) {
      // 继续直到无人可动或无事可做
    }
  }

  // --- 援补：从兵力过剩且安全的大后方，抽一员守将去填兵力空虚的同势力城 ---
  for (const c of cities) {
    const gens = cityGenerals(s, c.id).filter((g) => !g.acted && g.faction === c.owner);
    if (gens.length < 3) continue;
    const safe = !c.neighbors.some((n) => {
      const o = s.cities[n].owner;
      return o !== null && o !== c.owner;
    });
    if (!safe || c.owner === null) continue;
    for (const n of c.neighbors) {
      const t = s.cities[n];
      if (t.owner !== c.owner || t.kind !== 'city') continue;
      const tGens = cityGenerals(s, t.id).filter((g) => g.faction === c.owner);
      if (t.garrison >= 2000 || tGens.length > 0) continue;
      const mover = gens.slice().sort((a, b) => b.pol - a.pol)[0];
      if (actMove(s, mover.id, t.id).ok) break;
    }
  }

  // --- 宝物佩挂：府库之物给最用得上的武将（主属性 >=60 才配） ---
  for (const t of Object.values(s.treasures)) {
    if (t.holder.type !== 'stash' || t.holder.factionId !== fid) continue;
    const def = TREASURES[t.defId];
    const prim = (Object.entries(def.effects).sort((a, b) => b[1] - a[1])[0][0]) as StatKey;
    const cands = factionGenerals(s, fid).filter((g) => !g.captive && !equippedTreasure(s, g));
    cands.sort((a, b) => effStats(s, b)[prim] - effStats(s, a)[prim]);
    const best = cands[0];
    if (best && effStats(s, best)[prim] >= 60) actEquip(s, best.id, t.defId);
  }
}

function chooseAiAction(s: GameState, c: City): boolean {
  const workers = cityGenerals(s, c.id).filter((g) => !g.acted && g.faction === c.owner);
  if (!workers.length) return false;
  const tier = tierOfCity(c);

  if (c.food < c.garrison / 30 && c.agriculture < 850) {
    return actInternal(s, c.id, 'agriculture').ok;
  }
  if (captivesIn(s, c.id).length && s.rng.chance(0.5)) {
    return actRecruit(s, c.id).ok;
  }
  if (c.garrison < garrisonCap(c) * 0.6 && c.food > 400 && c.gold > 300) {
    return actConscript(s, c.id).ok;
  }
  // 邻境兵力形成威胁时临时动员，避免常年占用生产人口
  if (
    tier.reserveCap > 0 &&
    c.reserve === 0 &&
    c.neighbors.some(id => s.cities[id].owner && s.cities[id].owner !== c.owner && s.cities[id].garrison > c.garrison) &&
    c.food > 500 &&
    c.gold > 400 &&
    c.population >= 30000 &&
    s.rng.chance(0.5)
  ) {
    return actReserve(s, c.id).ok;
  }
  if (c.population < popCap(c) * 0.75 && c.food > 800) {
    return actSettle(s, c.id).ok;
  }
  if (c.commerce < 550 && c.commerce < 999) {
    return actInternal(s, c.id, 'commerce').ok;
  }
  if (c.defense < 180 && c.defense < tier.defenseCap) {
    return actInternal(s, c.id, 'defense').ok;
  }
  if (c.gold >= 150 && hiddenTreasuresIn(s, c.id).length && s.rng.chance(0.2)) {
    return actSearchTreasure(s, c.id).ok;
  }
  if (freeGenerals(s).length && s.rng.chance(0.25)) {
    return actSearch(s, c.id).ok;
  }
  if (c.agriculture < 999) {
    return actInternal(s, c.id, 'agriculture').ok;
  }
  if (c.commerce < 999) {
    return actInternal(s, c.id, 'commerce').ok;
  }
  return false;
}
