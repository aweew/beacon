import { equippedTreasure } from '../engine';
import { MinHeap } from './heap';
import { marchGrades, type MarchGrades } from './aptitude';
import { WEAPONS, isFacilityComplete, type Facility, type Army, type Hex, type TacticalState, type Tile } from './types';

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
/** 地格范围，避免为小半径威胁扫描全国 */
export const hexesWithin = (at: Hex, radius: number): Hex[] => {
  const out: Hex[] = [];
  for (let q = -radius; q <= radius; q++) for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) out.push({ q: at.q + q, r: at.r + r });
  return out;
};
/** 活跃近战部队产生控制，扰乱和溃退立即失效 */
const controlsEnemyZone = (enemy: Army, army: Army): boolean => enemy.faction !== army.faction && enemy.troops > 0 && enemy.morale > 0 && !enemy.disrupted && ['spear', 'halberd', 'horse', 'ship'].includes(enemy.weapon);
/** 控制不能跨非法水陆边界 */
const controlsTile = (s: TacticalState, enemy: Army, h: Hex): boolean => {
  const tile = s.tiles[hexKey(h)];
  return !!tile && Number.isFinite(terrainCost(tile, enemy, marchGrades(s, enemy), s.tiles[hexKey(enemy)]));
};
export interface Zone { count: number; strong: boolean }
/** 查询单格敌控制区，供补给和单步规则使用 */
export const enemyZone = (s: TacticalState, a: Army, h: Hex): Zone => {
  const sources = Object.values(s.armies).filter(e => controlsEnemyZone(e, a) && distance(e, h) === 1 && controlsTile(s, e, h));
  const cityControl = Object.values(s.game.cities).some(c => c.owner !== null && c.owner !== a.faction && c.garrison + c.reserve > 0 && s.cityHex[c.id] && distance(s.cityHex[c.id], h) === 1 &&
    (s.tiles[hexKey(h)]?.ground !== 'water' || s.tiles[hexKey(h)]?.bridge || c.kind === 'port'));
  return { count: sources.length + Number(cityControl), strong: sources.length >= 2 || sources.some(e => e.weapon === 'spear' && e.fortified) };
};
/** 补给始终禁止敌控制区，即使部队有遁走 */
export const inEnemyZone = (s: TacticalState, a: Army, h: Hex): boolean => enemyZone(s, a, h).count > 0;
/** 主副将遁走只豁免软牵制，不改变硬占位 */
export const hasFreeMarch = (s: TacticalState, a: Army): boolean => a.officers.slice(0, 2).some(id => s.game.generals[id]?.skills.includes('dunzou'));
/** 完工硬设施占格，未完工只能穿过，友营/粮站可驻军 */
export const facilityBlocks = (f: Facility | undefined, a: Army, stopping = false): boolean => !!f && f.hp > 0 &&
  (isFacilityComplete(f) ? f.kind === 'barrier' || f.kind === 'tower' || f.faction !== a.faction : stopping);
/** 公共落点规则：部署、位移、移动均不得占用非法设施 */
export const canStopAt = (s: TacticalState, a: Army, h: Hex): boolean => !!s.tiles[hexKey(h)] && !s.tiles[hexKey(h)].cityId && !armyAt(s, h) && !facilityBlocks(facilityAt(s, h), a, true);

export interface MovementStep { cost: number; terrain: number; pressure: number; stop: boolean; threat: boolean }
export interface Reach { cost: number; path: Hex[]; spent: number; terrain: number; pressure: number; stopped: boolean; steps: MovementStep[] }
/** 每次查询建立局部动态索引，命令提交后不复用过期威胁 */
export const movementContext = (s: TacticalState, a: Army) => {
  const occupied = new Map(Object.values(s.armies).map(unit => [hexKey(unit), unit]));
  const facilities = new Map(Object.values(s.facilities).filter(f => f.hp > 0).map(f => [hexKey(f), f]));
  const zones = new Map<string, Zone>();
  const towers = new Set<string>(), forbidden = new Set<string>();
  /** 叠加控制来源，只有两支军队或枪阵才成为强控制 */
  const addZone = (h: Hex, strong: boolean, army: boolean): void => {
    const key = hexKey(h), previous = zones.get(key) ?? { count: 0, strong: false };
    zones.set(key, { count: previous.count + 1, strong: previous.strong || strong || army && previous.count >= 1 });
  };
  /** 安全行军不进入敌军和据点警戒范围 */
  const forbid = (h: Hex, radius: number): void => { for (const tile of hexesWithin(h, radius)) forbidden.add(hexKey(tile)); };
  for (const e of occupied.values()) {
    if (e.faction === a.faction) continue;
    if (controlsEnemyZone(e, a)) for (const h of neighbors(e)) if (controlsTile(s, e, h)) addZone(h, e.weapon === 'spear' && !!e.fortified, true);
    const rangeBonus = e.weapon === 'bow' ? Math.max(0, ...e.officers.map(id => s.game.generals[id] ? equippedTreasure(s.game, s.game.generals[id])?.range ?? 0 : 0)) : 0;
    if (a.marchMode === 'march') forbid(e, Math.max(5, WEAPONS[e.weapon].max + rangeBonus + 1));
  }
  for (const c of Object.values(s.game.cities)) {
    const h = s.cityHex[c.id];
    if (!h || c.owner === a.faction) continue;
    if (c.owner !== null && c.garrison + c.reserve > 0) for (const tile of neighbors(h)) {
      if (s.tiles[hexKey(tile)] && (s.tiles[hexKey(tile)].ground !== 'water' || s.tiles[hexKey(tile)].bridge || c.kind === 'port')) addZone(tile, false, false);
    }
    if (a.marchMode === 'march') forbid(h, c.garrison + c.reserve > 0 ? 5 : 1);
  }
  for (const f of facilities.values()) if (f.faction !== a.faction && f.kind === 'tower' && isFacilityComplete(f)) {
    for (const h of hexesWithin(f, 2)) if (lineOfSight(s, f, h)) towers.add(hexKey(h));
    if (a.marchMode === 'march') forbid(f, 5);
  }
  const grades = marchGrades(s, a), free = hasFreeMarch(s, a);
  const skills = s.game.generals[a.officers[0]]?.skills ?? [];
  const woodland = ['spear', 'halberd', 'horse', 'bow'].includes(a.weapon) && a.officers.slice(0, 2).some(id => s.game.generals[id]?.skills.includes('congzhan'));
  /** 逐边评估：实际执行、寻路和路径提示共用 */
  const step = (from: Hex, to: Hex): MovementStep | null => {
    const key = hexKey(to), tile = s.tiles[key], f = facilities.get(key), occupant = occupied.get(key);
    if (!tile || tile.cityId || facilityBlocks(f, a) || forbidden.has(key) || occupant && occupant.faction !== a.faction) return null;
    if (occupant && occupant.id !== a.id && s.fires[key]) return null;
    const raw = terrainCost(tile, a, grades, s.tiles[hexKey(from)]);
    if (!Number.isFinite(raw)) return null;
    const terrain = free || woodland && ['forest', 'hill'].includes(tile.ground) ? 1 : raw;
    const zone = zones.get(key), leaving = zones.has(hexKey(from));
    const control = free ? 0 : zone ? 2 : leaving && !skills.includes('feichi') && !skills.includes('duanhou') ? 1 : 0;
    const pressure = Math.max(control, Number(towers.has(key)), f && !isFacilityComplete(f) && f.faction !== a.faction ? 1 : 0);
    const stop = !!zone && (a.marchMode === 'rush' || zone.strong && !free);
    // 迫停不能落在友军或施工格，禁止借穿越友军绕过封锁。
    if (stop && (occupant && occupant.id !== a.id || facilityBlocks(f, a, true))) return null;
    return { cost: terrain + pressure, terrain, pressure, stop, threat: towers.has(key) };
  };
  return { step, zones, forbidden, occupied, facilities };
};
/** Dijkstra 范围：路径实际花费与迫停清空的预算分别记录 */
export const reachable = (s: TacticalState, a: Army, budget = a.mp): Map<string, Reach> => {
  const ctx = movementContext(s, a);
  const start = hexKey(a);
  const initial: Reach = { cost: 0, spent: 0, terrain: 0, pressure: 0, stopped: false, path: [], steps: [] };
  const result = new Map<string, Reach>([[start, initial]]);
  if (ctx.forbidden.has(start)) return result;
  const queue = new MinHeap<{ h: Hex; entry: Reach }>((x, y) => x.entry.spent - y.entry.spent || x.entry.path.length - y.entry.path.length || hexKey(x.h).localeCompare(hexKey(y.h)));
  queue.push({ h: a, entry: initial });
  let current;
  while ((current = queue.pop())) {
    if (result.get(hexKey(current.h)) !== current.entry || current.entry.stopped) continue;
    for (const h of neighbors(current.h)) {
      const step = ctx.step(current.h, h);
      if (!step) continue;
      const spent = current.entry.spent + step.cost;
      if (spent > budget) continue;
      const key = hexKey(h), previous = result.get(key);
      if (previous && (previous.spent < spent || previous.spent === spent && previous.path.length <= current.entry.path.length + 1)) continue;
      const entry: Reach = { cost: step.stop ? budget : spent, spent, terrain: current.entry.terrain + step.terrain, pressure: current.entry.pressure + step.pressure,
        stopped: step.stop, path: [...current.entry.path, h], steps: [...current.entry.steps, step] };
      result.set(key, entry); queue.push({ h, entry });
    }
  }
  // 保留穿越路径，但只返回可停终点。
  for (const key of result.keys()) if (key !== start && (ctx.occupied.has(key) || facilityBlocks(ctx.facilities.get(key), a, true))) result.delete(key);
  return result;
};
/** A* 跨轮路线，只保存目的地；强控制仍可作为终点但不穿过 */
export const routeTo = (s: TacticalState, a: Army, goal: Hex, limit = 120000): Hex[] | null => {
  if (!s.tiles[hexKey(goal)] || !canStopAt(s, a, goal)) return null;
  const ctx = movementContext(s, a), start = hexKey(a), target = hexKey(goal);
  if (ctx.forbidden.has(start)) return null;
  const costs = new Map<string, number>([[start, 0]]), parents = new Map<string, Hex>();
  const queue = new MinHeap<{ h: Hex; cost: number; score: number }>((x, y) => x.score - y.score || y.cost - x.cost || hexKey(x.h).localeCompare(hexKey(y.h)));
  queue.push({ h: a, cost: 0, score: distance(a, goal) });
  let current, visited = 0;
  while ((current = queue.pop()) && visited++ < limit) {
    const key = hexKey(current.h);
    if (costs.get(key) !== current.cost) continue;
    if (key === target) {
      const path: Hex[] = []; let h = current.h;
      while (hexKey(h) !== start) { path.push(h); h = parents.get(hexKey(h))!; }
      return path.reverse();
    }
    for (const h of neighbors(current.h)) {
      const step = ctx.step(current.h, h);
      if (!step || step.stop && hexKey(h) !== target) continue;
      const cost = current.cost + step.cost, next = hexKey(h);
      if (cost >= (costs.get(next) ?? Infinity)) continue;
      costs.set(next, cost); parents.set(next, current.h);
      queue.push({ h, cost, score: cost + distance(h, goal) });
    }
  }
  return null;
};

/** 城池一格以内有存活敌军时，内政开发与征兵收益减半 */
export const isCityBesieged = (s: TacticalState, cityId: string): boolean => {
  const city = s.game.cities[cityId], at = s.cityHex[cityId];
  return !!city && city.owner !== null && !!at && Object.values(s.armies).some(a =>
    a.troops > 0 && a.faction !== city.owner && distance(a, at) <= 1);
};
