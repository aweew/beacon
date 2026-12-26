import { createNewGame, cityGenerals, commandCapOf } from '../engine';
import { HAN, HUAI, MAP_HEIGHT, MAP_WIDTH, WEI, YANGTZE, YELLOW_RIVER, projectGeo } from '../geography';
import { geographicGround, tileGeo } from './geography';
import { HEX_SIZE, distance, hexKey, hexPixel, neighbors, pixelToHex, terrainCost } from './grid';
import { WEAPONS, type Army, type Ground, type Hex, type TacticalState, type Tile, type Weapon } from './types';
import { aptitudesOf, type AptitudeGrade } from '../general-profile';
import type { FactionId, General, GameState, ScenarioId, TerrainId } from '../types';
import { apMax } from './tech';

/** 城池最小间距：十格为题额、军旗与集结部队留出空地 */
export const CITY_MIN_SEP = 10;

/** 剧本地形 → 战术地形：草地按平原计（凉州本为黄土平原），江滨城址与道路仍陆地可通行，海程为水域 */
const SCENARIO_GROUND: Record<TerrainId, Ground> = { plain: 'plain', grass: 'plain', hill: 'hill', forest: 'forest', mountain: 'mountain', river: 'plain', sea: 'water' };

/** 区域纹理：非道路地格按哈希概率偏移到相邻地形（千分比），避免大片单一色块 */
const VARIANTS: Record<Ground, Array<[Ground, number]>> = {
  plain: [['forest', .035]],
  forest: [['plain', .16], ['hill', .1]],
  hill: [['plain', .18], ['forest', .12]],
  mountain: [['hill', .26], ['forest', .08]],
  water: [],
};

/** 按剧本城池地理生成全新地格、城址与道路水网；新局与旧档迁移共用同一套布局 */
const buildTacticalWorld = (game: GameState): Pick<TacticalState, 'width' | 'height' | 'tiles' | 'cityHex'> => {
  // 扩大地理投影，配合十格间距为中原与江淮城群保留机动空间
  const width = 256, height = 192;
  const tiles: TacticalState['tiles'] = {};
  for (let r = 0; r < height; r++) {
    for (let col = 0; col < width; col++) {
      const q = col - Math.floor(r / 2);
      tiles[hexKey({ q, r })] = { q, r, ground: 'plain' }; // 占位；区域赋形与道路走廊在下方统一覆盖
    }
  }
  // 区域地貌优先：平原只点缀少量林地，盆地周边山脉连续成带
  for (const t of Object.values(tiles)) {
    const base = geographicGround(tileGeo(t, width, height));
    const hash = Math.abs(Math.imul(t.q + 71, 374761393) ^ Math.imul(t.r + 19, 668265263)) >>> 0;
    const variants = VARIANTS[base], roll = hash % 1000;
    t.base = base;
    t.ground = variants.length && roll < variants[0][1] * 1000 ? variants[0][0]
      : variants.length > 1 && roll < (variants[0][1] + variants[1][1]) * 1000 ? variants[1][0] : base;
  }
  // 河道沿现有地理采样铺格；道路跨水仍通过桥格通行
  for (const river of [YANGTZE, YELLOW_RIVER, HAN, WEI, HUAI]) {
    const points = river.map(point => {
      const p = projectGeo(point), r = p.y / MAP_HEIGHT * (height - 6) + 2;
      return hexPixel({ q: p.x / MAP_WIDTH * (width - 6) + 2 - r / 2, r });
    });
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (HEX_SIZE * .5));
      for (let j = 0; j <= steps; j++) {
        const t = tiles[hexKey(pixelToHex(a.x + (b.x - a.x) * j / steps, a.y + (b.y - a.y) * j / steps))];
        if (t) { t.ground = 'water'; t.base = 'water'; }
      }
    }
  }
  const cities = Object.values(game.cities);
  const cityHex: TacticalState['cityHex'] = {};
  // 单趟取最接近理想位的空格，落子后剔除最小间距邻域：候选池随落子收缩，全图反复扫描的开销降为线性
  let candidates = Object.values(tiles).filter(t => {
    const col = t.q + Math.floor(t.r / 2);
    return t.base !== 'water' && t.r >= 2 && t.r < height - 2 && col >= 2 && col < width - 2;
  });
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
  // 城址按剧本选址地形：山城、林城、江滨城各依配表（江滨按平原计，保证陆路可入城）
  for (const city of cities) {
    const tile = tiles[hexKey(cityHex[city.id])];
    tile.ground = SCENARIO_GROUND[city.terrain];
    tile.base = tile.ground;
  }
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
      alongLink(end, tile => {
        if (tile.cityId) return; // 城址地形以自身配表为准，道路不覆盖
        tile.road = true;
        if (tile.ground === 'water') tile.bridge = true;
        // 道路经过真实区域地貌；不把整条蜀道铺成穿过成都平原的山墙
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
export const createTacticalGame = (seed = 1841213, scenario: ScenarioId = 'classic', playerFaction?: FactionId): TacticalState => {
  const game = createNewGame(seed, scenario, playerFaction);
  const s: TacticalState = { version: 5, revision: 0, game, armies: {}, facilities: {}, fires: {}, turn: 0, phase: 'player', aiIndex: 0, aiArmyIds: [], aiPrepared: false, nextId: 1, messages: [], claimedAwards: [], landless: 0, realm: { ap: 0, skill: 0, techs: [] }, ...buildTacticalWorld(game) };
  s.realm.ap = apMax(s);
  s.messages.push(scenario === 'heroes'
    ? '英雄集结：在野群英分年登场，可在籍贯所在城池搜索登用。选城编队出征。'
    : '中平元年：选城编队出征，点选武将队移动。每回合一个月，各队可移动并行动一次。');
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

/** v1–v4 旧档保留剧本进度，按最近旧城的相对位置迁至新布局合法格 */
export const migrateLegacyLayout = (legacy: TacticalState): TacticalState => {
  if (!legacy.game?.cities) throw new Error('旧档结构无效');
  const world = buildTacticalWorld(legacy.game);
  const s: TacticalState = { ...legacy, ...world, version: 5, armies: {}, facilities: {}, fires: {} };
  const taken = new Set<string>();
  /** 以最近旧城为锚保留相对方位，避免扩图后远征部队仍滞留旧坐标 */
  const relocate = (from: Hex): Hex => {
    const id = Object.keys(world.cityHex).filter(id => legacy.cityHex[id])
      .sort((a, b) => distance(from, legacy.cityHex[a]) - distance(from, legacy.cityHex[b]))[0];
    if (!id) return from;
    const old = legacy.cityHex[id], next = world.cityHex[id];
    return { q: next.q + from.q - old.q, r: next.r + from.r - old.r };
  };
  for (const a of Object.values(legacy.armies)) {
    const at = nearestFreeTile(relocate(a), world.tiles, taken, t => Number.isFinite(terrainCost(t, a)));
    taken.add(hexKey(at));
    s.armies[a.id] = { ...a, q: at.q, r: at.r, burned: [] };
  }
  for (const f of Object.values(legacy.facilities)) {
    const at = nearestFreeTile(relocate(f), world.tiles, taken, t => t.ground !== 'water');
    taken.add(hexKey(at));
    s.facilities[f.id] = { ...f, q: at.q, r: at.r };
  }
  s.messages = [...legacy.messages, '旧档迁移：按中国地貌重铺平原、盆地与山脉，城池间距扩大至十格；部队与设施按原城相对位置迁移，旧火势清除。'];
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

/** 取随军三席中当前兵装的最高适性，冲车和投石车共用器械适性 */
export const weaponAptitude = (team: General | General[], weapon: Weapon): AptitudeGrade | null => {
  if (weapon === 'supply') return null;
  const type = weapon === 'ram' || weapon === 'catapult' ? 'siege' : weapon;
  if (!Array.isArray(team)) return aptitudesOf(team)[type];
  const grades = team.map(g => aptitudesOf(g)[type]);
  return (['S', 'A', 'B', 'C'] as const).find(grade => grades.includes(grade)) ?? null;
};

export const BASE_ARMY_CAP = 8000;

/** 主将官职决定基础上限，全队对应兵种达到 S 时只增加一次两成 */
export const deploymentCap = (team: General | General[], weapon: Weapon, limit = BASE_ARMY_CAP): number => {
  const leader = Array.isArray(team) ? team[0] : team;
  if (!leader) return 0;
  const base = Math.min(limit, commandCapOf(leader));
  return weaponAptitude(team, weapon) === 'S' ? Math.floor(base * 1.2) : base;
};

/** 自动编队建议只使用真实兵源与将领指挥上限 */
export const suggestDeployment = (s: TacticalState, cityId: string, allowDeputy = false) => {
  const city = s.game.cities[cityId];
  const ready = deployOfficers(s, cityId).sort((a, b) => b.lead - a.lead);
  const officer = ready[0];
  if (!officer) return null;
  const weapon = (['spear', 'horse', 'bow', 'ship'] as Weapon[]).filter(w => deployTiles(s, cityId, w).length).sort((a, b) => city.mix[WEAPONS[b].source] - city.mix[WEAPONS[a].source])[0];
  if (!weapon) return null;
  const available = Math.min(city.mix[WEAPONS[weapon].source], Math.max(0, city.garrison - 1000));
  const soloCap = deploymentCap(officer, weapon, 3000);
  // AI 仅在能多带兵且仍有留守将领时搭配副将，玩家快速出征保留单将。
  const deputy = allowDeputy && ready.length >= 3 && soloCap > 0 && available > soloCap && weaponAptitude(officer, weapon) !== 'S'
    ? ready.find(g => weaponAptitude(g, weapon) === 'S') : undefined;
  const team = deputy ? [officer, deputy] : [officer];
  const troops = Math.min(deputy ? deploymentCap(team, weapon, 3000) : soloCap, available);
  return { officer, officers: team.map(g => g.id), weapon, troops, at: deployTiles(s, cityId, weapon)[0] };
};
