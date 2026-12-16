import { createNewGame, cityGenerals, commandCapOf } from '../engine';
import { MAP_HEIGHT, MAP_WIDTH } from '../geography';
import { routeTerrain } from '../data';
import { DIRECTIONS, HEX_SIZE, distance, hexKey, hexPixel, neighbors, pixelToHex, terrainCost } from './grid';
import { WEAPONS, type Army, type Ground, type Hex, type TacticalState, type Tile, type Weapon } from './types';
import type { GameState, ScenarioId, TerrainId } from '../types';
import { apMax } from './tech';

/** 城池最小间距（六角格）：城池字形连同题额、军旗约 90px 宽、110px 高，
 *  3 格间距下中原城群几乎贴边；6 格保证最近两城之间仍有三格空地容部队机动 */
export const CITY_MIN_SEP = 6;

/** 剧本地形 → 战术地形：草地按平原计（凉州本为黄土平原），江滨城址与道路仍陆地可通行，海程为水域 */
const SCENARIO_GROUND: Record<TerrainId, Ground> = { plain: 'plain', grass: 'plain', hill: 'hill', forest: 'forest', mountain: 'mountain', river: 'plain', sea: 'water' };

/** 区域纹理：非道路地格按哈希概率偏移到相邻地形（千分比），避免大片单一色块 */
const VARIANTS: Record<Ground, Array<[Ground, number]>> = {
  plain: [['hill', .14], ['forest', .08]],
  forest: [['plain', .16], ['hill', .1]],
  hill: [['plain', .18], ['forest', .12]],
  mountain: [['hill', .26], ['forest', .08]],
  water: [],
};

/** 按剧本城池地理生成全新地格、城址与道路水网；新局与旧档迁移共用同一套布局 */
const buildTacticalWorld = (game: GameState): Pick<TacticalState, 'width' | 'height' | 'tiles' | 'cityHex'> => {
  // 224×168：配合六格城距下限，稠密区城群彻底拉开，理想位地理漂移不超五格
  const width = 224, height = 168;
  const tiles: TacticalState['tiles'] = {};
  for (let r = 0; r < height; r++) {
    for (let col = 0; col < width; col++) {
      const q = col - Math.floor(r / 2);
      tiles[hexKey({ q, r })] = { q, r, ground: 'plain' }; // 占位；区域赋形与道路走廊在下方统一覆盖
    }
  }
  // 两条抽象河道，桥与港口由后续道路铺设保证可达
  for (let col = 2; col < width - 2; col++) {
    for (const base of [Math.round(height * 22 / 56), Math.round(height * 36 / 56)]) {
      const r = base + Math.round(Math.sin(col / 7) * 2);
      const h = { q: col - Math.floor(r / 2), r };
      tiles[hexKey(h)].ground = 'water';
    }
  }
  const cities = Object.values(game.cities);
  const cityHex: TacticalState['cityHex'] = {};
  // 单趟取最接近理想位的空格，落子后剔除最小间距邻域：候选池随落子收缩，全图反复扫描的开销降为线性
  let candidates = Object.values(tiles);
  for (const city of cities) {
    const r = Math.max(2, Math.min(height - 3, Math.round(city.y / MAP_HEIGHT * (height - 6)) + 2));
    const col = Math.max(2, Math.min(width - 3, Math.round(city.x / MAP_WIDTH * (width - 6)) + 2));
    const ideal = { q: col - Math.floor(r / 2), r };
    let tile = candidates[0], bestD = distance(tile, ideal), bestK = hexKey(tile);
    for (const t of candidates) {
      const d = distance(t, ideal);
      if (d < bestD || (d === bestD && hexKey(t) < bestK)) { tile = t; bestD = d; bestK = hexKey(t); }
    }
    cityHex[city.id] = { q: tile.q, r: tile.r };
    tile.cityId = city.id;
    tile.road = true;
    candidates = candidates.filter(t => t !== tile && distance(t, tile) >= CITY_MIN_SEP);
  }
  // 区域地形：从全部据点多源 BFS（精确六角距离）标记最近据点，非水路非城址地格以其剧本地形为底，
  // 按哈希概率偏移出相邻纹理——山城、林城、中原官道各成片区，而非全图随机噪声
  const tileIndex = (q: number, r: number): number => {
    const col = q + Math.floor(r / 2);
    return r >= 0 && r < height && col >= 0 && col < width ? r * width + col : -1;
  };
  const owner = new Int8Array(width * height).fill(-1);
  const queue: Hex[] = [];
  cities.forEach((c, i) => {
    const h = cityHex[c.id], k = tileIndex(h.q, h.r);
    if (k >= 0 && owner[k] < 0) { owner[k] = i; queue.push(h); }
  });
  for (let head = 0; head < queue.length; head++) {
    const h = queue[head], here = owner[tileIndex(h.q, h.r)];
    for (const d of DIRECTIONS) {
      const nq = h.q + d.q, nr = h.r + d.r, k = tileIndex(nq, nr);
      if (k < 0 || owner[k] >= 0) continue;
      owner[k] = here;
      queue.push({ q: nq, r: nr });
    }
  }
  for (const t of Object.values(tiles)) {
    if (t.ground === 'water' || t.cityId) continue;
    const k = tileIndex(t.q, t.r);
    const base: Ground = k >= 0 && owner[k] >= 0 ? SCENARIO_GROUND[cities[owner[k]].terrain] : 'plain';
    const hash = Math.abs(Math.imul(t.q + 71, 374761393) ^ Math.imul(t.r + 19, 668265263)) >>> 0;
    const variants = VARIANTS[base], roll = hash % 1000;
    t.base = base; // 区域底色留存：远观视野拉远时单格纹理淡出，露出州域底色
    t.ground = variants.length && roll < variants[0][1] * 1000 ? variants[0][0]
      : variants.length > 1 && roll < (variants[0][1] + variants[1][1]) * 1000 ? variants[1][0]
        : base;
  }
  // 城址按剧本选址地形：山城、林城、江滨城各依配表（江滨按平原计，保证陆路可入城）
  for (const city of cities) tiles[hexKey(cityHex[city.id])].ground = SCENARIO_GROUND[city.terrain];
  for (const city of cities) {
    const start = cityHex[city.id];
    /** 沿两城址连线按平面直线取地格：地格带与绘制的直路同一走向，不再产生六角折线 */
    const alongLink = (end: Hex, mark: (tile: Tile) => void): void => {
      const a = hexPixel(start), b = hexPixel(end);
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (HEX_SIZE * .5)));
      for (let i = 0; i <= steps; i++) {
        const tile = tiles[hexKey(pixelToHex(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps))];
        if (tile) mark(tile);
      }
    };
    for (const id of city.neighbors) {
      const end = cityHex[id];
      if (!end) continue;
      const edge = SCENARIO_GROUND[routeTerrain(city, game.cities[id])];
      alongLink(end, tile => {
        if (tile.cityId) return; // 城址地形以自身配表为准，道路不覆盖
        tile.road = true;
        if (tile.ground === 'water') tile.bridge = true;
        else if (edge !== 'water') tile.ground = edge;
      });
    }
    for (const id of city.water) {
      const end = cityHex[id];
      if (!end) continue;
      alongLink(end, tile => {
        if (!tile.cityId) { tile.ground = 'water'; tile.bridge = !!tile.road; }
      });
    }
    if (city.kind === 'port') {
      const h = neighbors(start).find(h => tiles[hexKey(h)] && !tiles[hexKey(h)].cityId)!;
      tiles[hexKey(h)].ground = 'water';
    }
  }
  return { width, height, tiles, cityHex };
};

/** 从现有剧本建立独立战术存档；舆图是抽象网格，城市人物仍采用原剧本 */
export const createTacticalGame = (seed = 1841213, scenario: ScenarioId = 'classic'): TacticalState => {
  const game = createNewGame(seed, scenario);
  const s: TacticalState = { version: 4, revision: 0, game, armies: {}, facilities: {}, fires: {}, turn: 0, phase: 'player', aiIndex: 0, aiArmyIds: [], aiPrepared: false, nextId: 1, messages: [], landless: 0, realm: { ap: 0, skill: 0, techs: [] }, ...buildTacticalWorld(game) };
  s.realm.ap = apMax(s);
  s.messages.push(scenario === 'heroes'
    ? '英雄集结：三国群英不拘年份，皆可在城池访贤登用。选城编队出征。'
    : '中平元年：选城编队出征，点选武将队移动。每旬各队可移动并行动一次，三旬结算一月。');
  return s;
};

/** 就近寻一个合法空格：可通行、无城池、未被占用；设施限非水地格 */
const nearestFreeTile = (from: Hex, tiles: TacticalState['tiles'], taken: Set<string>, passable: (tile: Tile) => boolean): Hex => {
  let best: Tile | null = null, bestD = Infinity, bestK = '';
  for (const t of Object.values(tiles)) {
    const k = hexKey(t);
    if (t.cityId || taken.has(k) || !passable(t)) continue;
    const d = distance(t, from);
    if (d < bestD || (d === bestD && k < bestK)) { best = t; bestD = d; bestK = k; }
  }
  if (!best) throw new Error('无可用空格');
  return { q: best.q, r: best.r };
};

/** 旧档（v1 密集布局、v2 折线路网、v3 随机地形）读取时保留剧本进度与部队设施，
 *  按现行规则重铺世界，实体迁至最近合法地格 */
export const migrateLegacyLayout = (legacy: TacticalState): TacticalState => {
  if (!legacy.game?.cities) throw new Error('旧档结构无效');
  const world = buildTacticalWorld(legacy.game);
  const s: TacticalState = { ...legacy, ...world, version: 4, armies: {}, facilities: {}, fires: {} };
  const taken = new Set<string>();
  for (const a of Object.values(legacy.armies)) {
    const at = nearestFreeTile(a, world.tiles, taken, t => Number.isFinite(terrainCost(t, a)));
    taken.add(hexKey(at));
    s.armies[a.id] = { ...a, q: at.q, r: at.r };
  }
  for (const f of Object.values(legacy.facilities)) {
    const at = nearestFreeTile(f, world.tiles, taken, t => t.ground !== 'water');
    taken.add(hexKey(at));
    s.facilities[f.id] = { ...f, q: at.q, r: at.r };
  }
  s.messages = [...legacy.messages, legacy.version < 3
    ? '旧档迁移：城池间道路改为直线走廊，部队与设施迁至最近合法地格。'
    : '旧档迁移：地形改按剧本配表重铺（据点选址、道路走廊与区域纹理），部队与设施迁至最近合法地格。'];
  return s;
};
/** 可用出征将领，排除随军、已行动和未登场人物 */
export const deployOfficers = (s: TacticalState, cityId: string) => cityGenerals(s.game, cityId).filter(g => !g.acted && g.debutYear <= s.game.year && g.faction === s.game.cities[cityId].owner && !Object.values(s.armies).some(a => a.officers.includes(g.id)));
/** 寻找相邻合法出征点 */
export const deployTiles = (s: TacticalState, cityId: string, weapon: Weapon): Hex[] => {
  const mock = { weapon } as Army;
  return neighbors(s.cityHex[cityId]).filter(h => {
    const t = s.tiles[hexKey(h)];
    return t && !t.cityId && Number.isFinite(terrainCost(t, mock)) && !Object.values(s.armies).some(a => hexKey(a) === hexKey(h)) && !Object.values(s.facilities).some(f => hexKey(f) === hexKey(h) && f.kind === 'barrier');
  });
};
/** 自动编队建议只使用真实兵源与将领指挥上限 */
export const suggestDeployment = (s: TacticalState, cityId: string) => {
  const city = s.game.cities[cityId];
  const officer = deployOfficers(s, cityId).sort((a, b) => b.lead - a.lead)[0];
  if (!officer) return null;
  const weapon = (['spear', 'horse', 'bow', 'ship'] as Weapon[]).filter(w => deployTiles(s, cityId, w).length).sort((a, b) => city.mix[WEAPONS[b].source] - city.mix[WEAPONS[a].source])[0];
  if (!weapon) return null;
  const troops = Math.min(3000, commandCapOf(officer), city.mix[WEAPONS[weapon].source], Math.max(0, city.garrison - 1000));
  return { officer, weapon, troops, at: deployTiles(s, cityId, weapon)[0] };
};
