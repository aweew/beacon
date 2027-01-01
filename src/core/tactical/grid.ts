import { marchGrades, type MarchGrades } from './aptitude';
import { isFacilityComplete, type Army, type Hex, type TacticalState, type Tile } from './types';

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
const MOUNTAIN_COST = { S: 2, A: 3, B: 4, C: 5 };
const SHIP_COST = { S: 1, A: 2, B: 3, C: 4 };

/** 主动行军按适性耗力。部署、迁档和推击不提供行军适性，不能借涉水进入无桥水域。 */
export const terrainCost = (tile: Tile | undefined, a: Army, grades?: MarchGrades, from?: Tile): number => {
  if (!tile) return Infinity;
  if (a.weapon === 'ship') return tile.ground === 'water' ? SHIP_COST[grades?.water ?? 'S'] : Infinity;
  if (tile.bridge) return 1;
  const isHeavy = ['ram', 'catapult', 'supply'].includes(a.weapon);
  if (tile.ground === 'water') {
    // 陆军只能涉过一格水，分次下令或跨月也须先上岸。
    if (isHeavy || (from?.ground === 'water' && !from.bridge)) return Infinity;
    return grades?.water === 'S' ? 2 : grades?.water === 'A' ? 3 : Infinity;
  }
  if (tile.ground === 'mountain') {
    if (isHeavy) return tile.road ? 2 : Infinity;
    const cost = MOUNTAIN_COST[grades?.land ?? 'A'] + (a.weapon === 'horse' ? 1 : 0);
    return tile.road ? Math.max(2, cost - 1) : cost;
  }
  if (tile.road) return 1;
  if (tile.ground === 'forest' || tile.ground === 'hill') return a.weapon === 'horse' || isHeavy ? 3 : 2;
  return 1;
};
/** 判断敌军是否具有近战控制能力，舟师的水域限制在目标格判断 */
const controlsEnemyZone = (enemy: Army, army: Army): boolean => enemy.faction !== army.faction && enemy.morale > 0 && ['spear', 'halberd', 'horse', 'ship'].includes(enemy.weapon);
/** 活跃近战部队施加控制区 */
export const inEnemyZone = (s: TacticalState, a: Army, h: Hex): boolean => Object.values(s.armies).some(e => controlsEnemyZone(e, a) && distance(e, h) === 1 && (e.weapon !== 'ship' || s.tiles[hexKey(h)]?.ground === 'water'));
/** 主将或副将的遁走免除地形耗力与控制区行军限制，不改变粮道封锁
 * @param s 当前战局
 * @param a 行军部队
 * @returns 战将席是否提供遁走
 */
export const hasFreeMarch = (s: TacticalState, a: Army): boolean =>
  a.officers.slice(0, 2).some(id => s.game.generals[id]?.skills.includes('dunzou'));
export interface Reach { cost: number; path: Hex[] }
/** Dijkstra：路径和预览共用，进入控制区耗尽移动力，友军可穿但不可停 */
export const reachable = (s: TacticalState, a: Army, budget = a.mp): Map<string, Reach> => {
  const freeMarch = hasFreeMarch(s, a);
  // 索引只在本次查询内使用，移动、溃退和设施变化无需跨命令维护缓存
  const occupied = new Map(Object.values(s.armies).map(army => [hexKey(army), army]));
  const barriers = new Set(Object.values(s.facilities).filter(f => f.kind === 'barrier' && isFacilityComplete(f)).map(hexKey));
  const enemyZones = new Set<string>();
  for (const enemy of occupied.values()) {
    if (freeMarch || !controlsEnemyZone(enemy, a)) continue;
    for (const h of neighbors(enemy)) {
      const key = hexKey(h);
      if (enemy.weapon !== 'ship' || s.tiles[key]?.ground === 'water') enemyZones.add(key);
    }
  }
  const grades = marchGrades(s, a);
  const skills = s.game.generals[a.officers[0]]?.skills;
  const woodland = ['spear', 'halberd', 'horse', 'bow'].includes(a.weapon)
    && a.officers.slice(0, 2).some(id => s.game.generals[id]?.skills.includes('congzhan'));
  const leaveCost = !enemyZones.has(hexKey(a)) || skills?.includes('feichi') ? 0 : skills?.includes('duanhou') ? 1 : 2;
  const result = new Map<string, Reach>([[hexKey(a), { cost: 0, path: [] }]]);
  const queue: { h: Hex; cost: number }[] = [{ h: a, cost: 0 }];
  while (queue.length) {
    queue.sort((x, y) => x.cost - y.cost || hexKey(x.h).localeCompare(hexKey(y.h)));
    const current = queue.shift()!;
    const entry = result.get(hexKey(current.h))!;
    if (current.cost !== entry.cost) continue;
    if (entry.path.length && enemyZones.has(hexKey(current.h))) continue;
    const from = s.tiles[hexKey(current.h)];
    for (const h of neighbors(current.h)) {
      const key = hexKey(h);
      const tile = s.tiles[key];
      if (!tile || tile.cityId || barriers.has(key)) continue;
      const occupant = occupied.get(key);
      if (occupant && occupant.faction !== a.faction) continue;
      const leave = entry.path.length ? 0 : leaveCost;
      const terrainStep = terrainCost(tile, a, grades, from);
      const baseStep = Number.isFinite(terrainStep) && (freeMarch || woodland && ['forest', 'hill'].includes(tile.ground)) ? 1 : terrainStep;
      const step = [11, 12, 1, 2].includes(s.game.month) && Number.isFinite(baseStep)
        ? Math.max(1, Math.ceil(baseStep * 1.2)) : baseStep;
      let cost = current.cost + step + leave;
      if (cost > budget) continue;
      if (enemyZones.has(key)) cost = budget;
      if ((result.get(hexKey(h))?.cost ?? Infinity) <= cost) continue;
      result.set(hexKey(h), { cost, path: [...entry.path, h] });
      queue.push({ h, cost });
    }
  }
  return result;
};

/** 城池一格以内有存活敌军时，内政开发与征兵收益减半 */
export const isCityBesieged = (s: TacticalState, cityId: string): boolean => {
  const city = s.game.cities[cityId], at = s.cityHex[cityId];
  return !!city && city.owner !== null && !!at && Object.values(s.armies).some(a =>
    a.troops > 0 && a.faction !== city.owner && distance(a, at) <= 1);
};
