import { City, FactionId, GameState } from './types';
import {
  actConscript,
  actInternal,
  actMove,
  actRecruit,
  actSearch,
  captivesIn,
  cityGenerals,
  factionCities,
  freeGenerals,
  garrisonCap,
} from './engine';
import { AttackForce, roughPower, tryAttack } from './battle';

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
    if (c.garrison >= 2500 && s.rng.chance(aggr)) {
      const targets = c.neighbors
        .map((id) => s.cities[id])
        .filter((t) => t.owner !== null && t.owner !== fid);
      let best: City | null = null;
      let bestRatio = 0;
      let bestJoins: City[] = [];
      const myN = cities.length;
      for (const t of targets) {
        // 会攻评估：主城战力 + 至多两路援军（须与目标相邻，按六成折算）
        const joins = t.neighbors
          .filter((n) => n !== c.id && s.cities[n].owner === c.owner && s.cities[n].garrison >= 2500)
          .map((n) => s.cities[n])
          .sort((a, b) => roughPower(s, b) - roughPower(s, a))
          .slice(0, 2);
        const joinRough = joins.reduce((sum, j) => sum + roughPower(s, j) * 0.6, 0);
        const myP = roughPower(s, c) + joinRough;
        // 阈值随总体势差调整：
        // - 对方只剩两城及以下：收尾，1.1 就动手
        // - 我方城池数占优：物质优势允许磨血（守军不会自行恢复，ratio>=1 的进攻每回重创守军）
        // - 均势：1.4 才肯决战
        const theirN = factionCities(s, t.owner as FactionId).length;
        let threshold = 1.4;
        if (theirN <= 2) threshold = 1.1;
        else if (myN > theirN) threshold = Math.max(1.1, 1.4 - 0.06 * (myN - theirN));
        const ratio = myP / Math.max(1, roughPower(s, t));
        if (ratio > threshold && ratio > bestRatio) {
          best = t;
          bestRatio = ratio;
          bestJoins = joins;
        }
      }
      if (best) {
        const forces: AttackForce[] = [
          { fromId: c.id, troops: Math.round(c.garrison * s.rng.range(0.7, 0.95)) },
        ];
        for (const j of bestJoins) {
          forces.push({ fromId: j.id, troops: Math.round(j.garrison * s.rng.range(0.55, 0.8)) });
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
      if (t.owner !== c.owner) continue;
      const tGens = cityGenerals(s, t.id).filter((g) => g.faction === c.owner);
      if (t.garrison >= 2000 || tGens.length > 0) continue;
      const mover = gens.slice().sort((a, b) => b.pol - a.pol)[0];
      if (actMove(s, mover.id, t.id).ok) break;
    }
  }
}

function chooseAiAction(s: GameState, c: City): boolean {
  const workers = cityGenerals(s, c.id).filter((g) => !g.acted && g.faction === c.owner);
  if (!workers.length) return false;

  if (c.food < c.garrison / 30 && c.agriculture < 850) {
    return actInternal(s, c.id, 'agriculture').ok;
  }
  if (captivesIn(s, c.id).length && s.rng.chance(0.5)) {
    return actRecruit(s, c.id).ok;
  }
  if (c.garrison < garrisonCap(c) * 0.6 && c.food > 400 && c.gold > 300) {
    return actConscript(s, c.id).ok;
  }
  if (c.commerce < 550 && c.commerce < 999) {
    return actInternal(s, c.id, 'commerce').ok;
  }
  if (c.defense < 180 && c.defense < 500) {
    return actInternal(s, c.id, 'defense').ok;
  }
  if (freeGenerals(s).length && c.gold >= 100 && s.rng.chance(0.25)) {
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
