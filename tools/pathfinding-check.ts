import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { marchGrades } from '../src/core/tactical/aptitude';
import { Rng } from '../src/core/rng';
import { createTacticalGame } from '../src/core/tactical/world';
import { armyAt, facilityAt, hexKey, inEnemyZone, neighbors, reachable, terrainCost, type Reach } from '../src/core/tactical/grid';
import { serialize } from '../src/core/tactical/state';
import { WEAPONS, type Army, type Ground, type Hex, type TacticalState, type Weapon } from '../src/core/tactical/types';

/** 保留优化前的扫描式寻路作为差分基线，检查等价路线而不以耗时作为通过条件 */
const referenceReachable = (s: TacticalState, a: Army, budget = a.mp): Map<string, Reach> => {
  const grades = marchGrades(s, a);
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
      const terrain = terrainCost(tile, a, grades, s.tiles[hexKey(current.h)]);
      const seasonal = [11, 12, 1, 2].includes(s.game.month) && Number.isFinite(terrain) ? Math.max(1, Math.ceil(terrain * 1.2)) : terrain;
      let cost = current.cost + seasonal + leave;
      if (cost > budget) continue;
      if (inEnemyZone(s, a, h)) cost = budget;
      if ((result.get(hexKey(h))?.cost ?? Infinity) <= cost) continue;
      result.set(hexKey(h), { cost, path: [...entry.path, h] });
      queue.push({ h, cost });
    }
  }
  return result;
};

const base = createTacticalGame(42);
const random = new Rng(20261218);
const weapons = Object.keys(WEAPONS) as Weapon[];
const grounds: Ground[] = ['plain', 'forest', 'hill', 'mountain', 'water'];
/** 生成混合地形与多阵营部队，覆盖负轴坐标、障碍、道路与桥 */
const arena = (seed: number): TacticalState => {
  const s = { ...base, tiles: {}, armies: {}, facilities: {} } as TacticalState;
  for (let r = 0; r < 25; r++) for (let col = 0; col < 25; col++) {
    const h = { q: col - Math.floor(r / 2), r };
    s.tiles[hexKey(h)] = { ...h, ground: random.pick(grounds), road: random.chance(.2), bridge: random.chance(.1) };
  }
  const locations = Object.values(s.tiles);
  for (let i = 0; i < 80; i++) {
    const h = locations.splice(random.int(0, locations.length - 1), 1)[0];
    const army: Army = { id: `army-${i}`, q: h.q, r: h.r, faction: i % 3 ? 'yuan' : 'cao',
      home: 'xuchang', officers: ['caocao'], weapon: weapons[(seed + i) % weapons.length],
      troops: 1000, mp: 6, ap: true, counter: true, morale: i % 7 ? 80 : 0,
      energy: 100, food: 100, hungry: 0, disrupted: 0, immunity: 0, routed: 0 };
    s.armies[army.id] = army;
  }
  for (let i = 0; i < 24; i++) {
    const h = locations.splice(random.int(0, locations.length - 1), 1)[0];
    const id = `facility-${i}`;
    s.facilities[id] = { id, q: h.q, r: h.r, faction: 'cao', kind: i % 2 ? 'barrier' : 'camp', hp: 500, progress: 1, food: 0 };
  }
  for (const tile of locations.slice(0, 5)) tile.cityId = 'xuchang';
  return s;
};
let comparisons = 0;
for (let seed = 0; seed < 24; seed++) {
  const s = arena(seed);
  base.game.generals.caocao.skills = seed % 2 ? ['duanhou'] : [];
  const before = serialize(s);
  for (const army of Object.values(s.armies).slice(0, 8)) for (const budget of [0, 3, 6, 20]) {
    assert.deepEqual([...reachable(s, army, budget)], [...referenceReachable(s, army, budget)], `样本 ${seed} / ${army.weapon} / 预算 ${budget} 路径与消耗一致`);
    comparisons++;
  }
  assert.equal(serialize(s), before, '寻路不得修改战局或随机流');
  // 同一个状态对象上的敌军变更必须立即生效，不依赖 revision 或重新建局
  const enemy = s.armies['army-1'];
  enemy.morale = 0;
  const destination = Object.values(s.tiles).find(tile => !armyAt(s, tile) && !tile.cityId)!;
  enemy.q = destination.q;
  enemy.r = destination.r;
  delete s.facilities['facility-1'];
  assert.deepEqual([...reachable(s, s.armies['army-0'], 20)], [...referenceReachable(s, s.armies['army-0'], 20)]);
}

// 长距离拒绝提示会探测额外 14 点移动力；比较多部队开阔战场的局部耗时
const sample = arena(0);
for (const tile of Object.values(sample.tiles)) { tile.ground = 'plain'; delete tile.cityId; }
for (const army of Object.values(sample.armies)) army.faction = 'cao';
const actor = sample.armies['army-0'];
const center = Object.values(sample.tiles).find(tile => tile.r === 12 && !armyAt(sample, tile))!;
actor.q = center.q; actor.r = center.r;
/** 预热后测量中位耗时，仅作为本机局部基准 */
const measure = (query: typeof reachable): number => {
  query(sample, actor, 20);
  const times: number[] = [];
  for (let i = 0; i < 9; i++) {
    const start = performance.now();
    query(sample, actor, 20);
    times.push(performance.now() - start);
  }
  return times.sort((a, b) => a - b)[4];
};
assert.deepEqual([...reachable(sample, actor, 20)], [...referenceReachable(sample, actor, 20)]);
console.log(`pathfinding-check: ${comparisons} 组路径/消耗差分、原状态保护与原地变更通过`);
console.log(`本机局部中位耗时：扫描 ${measure(referenceReachable).toFixed(2)}ms，索引 ${measure(reachable).toFixed(2)}ms（非浏览器帧率）`);
