import { createNewGame, cityGenerals, commandCapOf } from '../engine';
import { MAP_HEIGHT, MAP_WIDTH } from '../geography';
import { distance, hexKey, neighbors, roundHex, terrainCost } from './grid';
import { WEAPONS, type Army, type Hex, type TacticalState, type Weapon } from './types';

/** 从现有剧本建立独立战术存档；舆图是抽象网格，城市人物仍采用原剧本 */
export const createTacticalGame = (seed = 1841213): TacticalState => {
  const game = createNewGame(seed);
  const width = 128, height = 96;
  const s: TacticalState = { version: 1, revision: 0, game, width, height, tiles: {}, cityHex: {}, armies: {}, facilities: {}, fires: {}, turn: 0, phase: 'player', aiIndex: 0, aiArmyIds: [], aiPrepared: false, nextId: 1, messages: [], landless: 0 };
  for (let r = 0; r < height; r++) {
    for (let col = 0; col < width; col++) {
      const q = col - Math.floor(r / 2);
      const hash = Math.abs(Math.imul(q + 71, 374761393) ^ Math.imul(r + 19, 668265263)) >>> 0;
      const ground = hash % 19 === 0 ? 'mountain' : hash % 7 === 0 ? 'forest' : hash % 5 === 0 ? 'hill' : 'plain';
      s.tiles[hexKey({ q, r })] = { q, r, ground };
    }
  }
  // 两条抽象河道，桥与港口由后续道路铺设保证可达
  for (let col = 2; col < width - 2; col++) {
    for (const base of [Math.round(height * 22 / 56), Math.round(height * 36 / 56)]) {
      const r = base + Math.round(Math.sin(col / 7) * 2);
      const h = { q: col - Math.floor(r / 2), r };
      s.tiles[hexKey(h)].ground = 'water';
    }
  }
  const cities = Object.values(game.cities);
  for (const city of cities) {
    const r = Math.max(2, Math.min(height - 3, Math.round(city.y / MAP_HEIGHT * (height - 6)) + 2));
    const col = Math.max(2, Math.min(width - 3, Math.round(city.x / MAP_WIDTH * (width - 6)) + 2));
    const ideal = { q: col - Math.floor(r / 2), r };
    const tile = Object.values(s.tiles).filter(t => !t.cityId && Object.values(s.cityHex).every(h => distance(h, t) >= 3))
      .sort((a, b) => distance(a, ideal) - distance(b, ideal) || hexKey(a).localeCompare(hexKey(b)))[0];
    s.cityHex[city.id] = { q: tile.q, r: tile.r };
    tile.cityId = city.id;
    tile.ground = 'plain';
    tile.road = true;
  }
  for (const city of cities) {
    const start = s.cityHex[city.id];
    for (const id of city.neighbors) {
      const end = s.cityHex[id];
      if (!end) continue;
      const n = distance(start, end);
      for (let i = 0; i <= n; i++) {
        const h = roundHex(start.q + (end.q - start.q) * i / n, start.r + (end.r - start.r) * i / n);
        const tile = s.tiles[hexKey(h)];
        if (!tile) continue;
        tile.road = true;
        if (tile.ground === 'water') tile.bridge = true;
        else tile.ground = 'plain';
      }
    }
    for (const id of city.water) {
      const end = s.cityHex[id];
      if (!end) continue;
      const n = distance(start, end);
      for (let i = 1; i < n; i++) {
        const h = roundHex(start.q + (end.q - start.q) * i / n, start.r + (end.r - start.r) * i / n);
        const tile = s.tiles[hexKey(h)];
        if (tile && !tile.cityId) { tile.ground = 'water'; tile.bridge = !!tile.road; }
      }
    }
    if (city.kind === 'port') {
      const h = neighbors(start).find(h => s.tiles[hexKey(h)] && !s.tiles[hexKey(h)].cityId)!;
      s.tiles[hexKey(h)].ground = 'water';
    }
  }
  s.messages.push('中平元年：选城编队出征，点选武将队移动。每旬各队可移动并行动一次，三旬结算一月。');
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
