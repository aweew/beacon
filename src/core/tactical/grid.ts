import type { Army, Hex, TacticalState, Tile } from './types';

export const DIRECTIONS: Hex[] = [{ q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 }, { q: -1, r: 0 }, { q: -1, r: 1 }, { q: 0, r: 1 }];
/** 六角地格边长（世界坐标）：区域块显示尺寸的唯一定数，渲染与天下视野共用 */
export const HEX_SIZE = 24;
/** 稳定地格键 */
export const hexKey = (h: Hex): string => `${h.q},${h.r}`;
/** 六角距离 */
export const distance = (a: Hex, b: Hex): number => (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
/** 六邻接，顺序确定 */
export const neighbors = (h: Hex): Hex[] => DIRECTIONS.map(d => ({ q: h.q + d.q, r: h.r + d.r }));
/** 地格占用者 */
export const armyAt = (s: TacticalState, h: Hex): Army | undefined => Object.values(s.armies).find(a => a.q === h.q && a.r === h.r);
/** 地格设施 */
export const facilityAt = (s: TacticalState, h: Hex) => Object.values(s.facilities).find(f => f.q === h.q && f.r === h.r);
/** 轴坐标映射到平面 */
export const hexPixel = (h: Hex, size = HEX_SIZE): { x: number; y: number } => ({ x: Math.sqrt(3) * size * (h.q + h.r / 2), y: size * 1.5 * h.r });
/** 平面坐标反算地格：hexPixel 的逆变换，供沿直线取地格带共用 */
export const pixelToHex = (x: number, y: number, size = HEX_SIZE): Hex => {
  const r = y / (size * 1.5);
  return roundHex(x / (Math.sqrt(3) * size) - r / 2, r);
};
/** 将浮点立方坐标取整到唯一六角格 */
export const roundHex = (q: number, r: number): Hex => {
  let x = Math.round(q), z = Math.round(r);
  const y = Math.round(-q - r);
  if (Math.abs(x - q) > Math.abs(y + q + r) && Math.abs(x - q) > Math.abs(z - r)) x = -y - z;
  else if (Math.abs(z - r) > Math.abs(y + q + r)) z = -x - y;
  return { q: x, r: z };
};
/** 射线同时检查贴边两侧，山地阻挡远射 */
export const lineOfSight = (s: TacticalState, a: Hex, b: Hex): boolean => {
  const n = distance(a, b);
  for (let i = 1; i < n; i++) {
    for (const bias of [-.00001, .00001]) {
      const h = roundHex(a.q + (b.q - a.q) * i / n + bias, a.r + (b.r - a.r) * i / n + bias);
      if (s.tiles[hexKey(h)]?.ground === 'mountain') return false;
    }
  }
  return true;
};
/** 舟师走水格，其余部队走陆地或桥 */
export const terrainCost = (tile: Tile | undefined, a: Army): number => {
  if (!tile) return Infinity;
  if (a.weapon === 'ship') return tile.ground === 'water' ? 1 : Infinity;
  if (tile.ground === 'water' && !tile.bridge) return Infinity;
  if (tile.road || tile.bridge) return 1;
  if (tile.ground === 'mountain') return ['ram', 'catapult', 'supply'].includes(a.weapon) ? Infinity : a.weapon === 'horse' ? 4 : 3;
  if (tile.ground === 'forest' || tile.ground === 'hill') return a.weapon === 'horse' || ['ram', 'catapult', 'supply'].includes(a.weapon) ? 3 : 2;
  return 1;
};
/** 活跃近战部队施加控制区 */
export const inEnemyZone = (s: TacticalState, a: Army, h: Hex): boolean => Object.values(s.armies).some(e => e.faction !== a.faction && e.morale > 0 && ['spear', 'halberd', 'horse', 'ship'].includes(e.weapon) && distance(e, h) === 1 && (e.weapon !== 'ship' || s.tiles[hexKey(h)]?.ground === 'water'));
export interface Reach { cost: number; path: Hex[] }
/** Dijkstra：路径和预览共用，进入控制区耗尽移动力，友军可穿但不可停 */
export const reachable = (s: TacticalState, a: Army, budget = a.mp): Map<string, Reach> => {
  const result = new Map<string, Reach>([[hexKey(a), { cost: 0, path: [] }]]);
  const queue: { h: Hex; cost: number }[] = [{ h: a, cost: 0 }];
  while (queue.length) {
    queue.sort((x, y) => x.cost - y.cost || hexKey(x.h).localeCompare(hexKey(y.h)));
    const current = queue.shift()!;
    const entry = result.get(hexKey(current.h))!;
    if (current.cost !== entry.cost) continue;
    if (entry.path.length && inEnemyZone(s, a, current.h)) continue;
    for (const h of neighbors(current.h)) {
      const tile = s.tiles[hexKey(h)];
      if (!tile || tile.cityId || facilityAt(s, h)?.kind === 'barrier') continue;
      const occupant = armyAt(s, h);
      if (occupant && occupant.faction !== a.faction) continue;
      const leave = !entry.path.length && inEnemyZone(s, a, a) ? (s.game.generals[a.officers[0]]?.skills.includes('duanhou') ? 1 : 2) : 0;
      let cost = current.cost + terrainCost(tile, a) + leave;
      if (cost > budget) continue;
      if (inEnemyZone(s, a, h)) cost = budget;
      if ((result.get(hexKey(h))?.cost ?? Infinity) <= cost) continue;
      result.set(hexKey(h), { cost, path: [...entry.path, h] });
      queue.push({ h, cost });
    }
  }
  return result;
};
