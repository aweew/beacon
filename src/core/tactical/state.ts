import { restoreArsenals } from './armaments';
import { skillsForGeneral } from '../skill-roster';
import { validateEncounters } from '../encounters';
import { migrateRank, RANKS } from '../ranks';
import { monthlyExperienceCap } from '../experience';
import { Rng } from '../rng';
import { AWARDS } from '../awards';
import { TREASURES, treasureBuriedCity } from '../data';
import { birthCityOf } from '../general-origins';
import type { RunStats } from '../types';
import { FACILITIES, WEAPONS, type Ground, type TacticalState, type Tile } from './types';
import { hexKey } from './grid';
import { BASE_ARMY_CAP, deploymentCap, migrateLegacyLayout, migrateLegacyRoutes, WORLD_WIDTH, WORLD_HEIGHT } from './world';
import { TECHS, apMax } from './tech';

const SAVE_KEY = 'fhzl_tactical_v1';
const GROUNDS: Ground[] = ['plain', 'forest', 'hill', 'mountain', 'water'];
const RUN_STAT_KEYS = ['battles', 'captures', 'duels', 'duelWins', 'duelKills', 'recruits', 'surrenders', 'treasures', 'legendTreasures', 'events', 'maxCities'] as const satisfies readonly (keyof RunStats)[];
const LEGACY_SKILL_PAIRS: Record<string, string[]> = { liubei: ['fumin', 'nashi'], jiangwei: ['zhengxun', 'xunliang'] };
type PackedTile = [number, number, number, string?];

/** 仅存储时压缩重复地格字段；内存事务与导出仍使用完整状态
 * @param s 当前战局
 * @returns 保留每格实际地形、底色、道路与桥标记的紧凑存档
 */
const storageSnapshot = (s: TacticalState): string => {
  // 按偏移行、列固定排序，省去每格重复的轴坐标，给四个存档槽留出空间。
  const tiles = Array.from({ length: s.width * s.height }, (_, index): PackedTile => {
    const r = Math.floor(index / s.width);
    const t = s.tiles[hexKey({ q: index % s.width - Math.floor(r / 2), r })];
    const flags = (t.road === undefined ? 0 : t.road ? 1 : 2) | (t.bridge === undefined ? 0 : t.bridge ? 4 : 8);
    const row: PackedTile = [GROUNDS.indexOf(t.ground), t.base === undefined ? -1 : GROUNDS.indexOf(t.base), flags];
    if (t.cityId !== undefined) row.push(t.cityId);
    return row;
  });
  return JSON.stringify({ ...s, tiles, tileEncoding: 'row-major-v1', game: { ...s.game, rng: s.game.rng.snapshot() } });
};

/** 读取紧凑地格并检查编码边界，之后仍执行完整战局校验
 * @param rows 外部存档中的地格序列
 */
const restoreTiles = (rows: unknown, width?: number): TacticalState['tiles'] => {
  if (!Array.isArray(rows) || rows.length > WORLD_WIDTH * WORLD_HEIGHT) throw new Error('地图地格编码无效');
  const tiles: TacticalState['tiles'] = {};
  for (const [index, row] of rows.entries()) {
    if (!Array.isArray(row) || (width ? row.length !== 3 && row.length !== 4 : row.length !== 5 && row.length !== 6)) throw new Error('地图地格编码无效');
    const r = width ? Math.floor(index / width) : row[1];
    const q = width ? index % width - Math.floor(r / 2) : row[0];
    const [ground, base, flags, cityId] = width ? row : row.slice(2);
    if (![q, r, ground, base, flags].every(Number.isSafeInteger) || ground < 0 || ground >= GROUNDS.length || base < -1 || base >= GROUNDS.length || flags < 0 || flags > 15 || (flags & 3) === 3 || (flags & 12) === 12 || cityId !== undefined && typeof cityId !== 'string') throw new Error('地图地格编码无效');
    const tile: Tile = { q, r, ground: GROUNDS[ground] };
    if (base >= 0) tile.base = GROUNDS[base];
    if (flags & 3) tile.road = !!(flags & 1);
    if (flags & 12) tile.bridge = !!(flags & 4);
    if (cityId !== undefined) tile.cityId = cityId;
    const key = hexKey(tile);
    if (tiles[key]) throw new Error('地图地格重复');
    tiles[key] = tile;
  }
  return tiles;
};
/** 序列化当前随机位置，不能仅保存初始种子 */
export const serialize = (s: TacticalState): string => JSON.stringify({ ...s, game: { ...s.game, rng: s.game.rng.snapshot() } });
/** 校验存档的结构与核心守恒条件，损坏档不会进入规则核心 */
export const deserialize = (raw: string): TacticalState => {
  if (raw.length > 12_000_000) throw new Error('存档过大');
  const parsed = JSON.parse(raw) as TacticalState & { tileEncoding?: string };
  if (parsed?.tileEncoding !== undefined) {
    if (parsed.tileEncoding === 'row-major-v1') {
      const validLayout = parsed.version === 6 && parsed.width === 320 && parsed.height === 240 ||
        parsed.version === 7 && parsed.width === WORLD_WIDTH && parsed.height === WORLD_HEIGHT;
      if (!validLayout ||
          !Array.isArray(parsed.tiles) || parsed.tiles.length !== parsed.width * parsed.height) throw new Error('地图地格编码无效');
      parsed.tiles = restoreTiles(parsed.tiles, parsed.width);
    } else if (parsed.tileEncoding === 'tuples-v1') parsed.tiles = restoreTiles(parsed.tiles);
    else throw new Error('地图地格编码无效');
    delete parsed.tileEncoding;
  }
  if (!parsed || (parsed.version !== 1 && parsed.version !== 2 && parsed.version !== 3 && parsed.version !== 4 && parsed.version !== 5 && parsed.version !== 6 && parsed.version !== 7) || !parsed.game || !parsed.tiles || !parsed.cityHex || !parsed.armies || !parsed.facilities || !parsed.fires || !Array.isArray(parsed.messages) || !Array.isArray(parsed.aiArmyIds)) throw new Error('存档版本或结构无效');
  // v1–v6 旧档先迁移为地理区域地形与二十格城距，再走统一校验
  const s = parsed.version < 7 ? migrateLegacyLayout(parsed) : parsed;
  if (s.game.scenario !== 'heroes') s.game.scenario = 'classic';
  const integer = (n: unknown, max = Number.MAX_SAFE_INTEGER): boolean => Number.isSafeInteger(n) && Number(n) >= 0 && Number(n) <= max;
  if (!integer(s.turn) || !integer(s.revision) || !integer(s.nextId) || !integer(s.aiIndex) || !['player', 'ai'].includes(s.phase) || s.width !== WORLD_WIDTH || s.height !== WORLD_HEIGHT || typeof s.aiPrepared !== 'boolean' || !integer(s.landless)) throw new Error('存档回合无效');
  if (!s.game.cities || !s.game.generals || !s.game.factions || !s.game.factions[s.game.playerFaction] || !s.game.treasures || !s.game.stats || !Array.isArray(s.game.log) || !integer(s.game.year) || !integer(s.game.month, 12) || s.game.month < 1) throw new Error('剧本状态无效');
  if (!integer(s.game.prestige) || !integer(s.game.turnCount) || RUN_STAT_KEYS.some(key => !integer(s.game.stats[key]))) throw new Error('威望、回合或战绩统计无效');
  if (s.game.winner !== null && s.game.winner !== 'none' && (typeof s.game.winner !== 'string' || !Object.hasOwn(s.game.factions, s.game.winner))) throw new Error('胜负状态无效');
  // 旧档缺少后增宝物的配表条目：按配表埋藏城市补为未出土，图鉴与寻宝照常可用；
  // 只补整体缺失的键，条目存在但损坏（如 null）仍交给下方校验拒绝
  const missingTreasures = Object.values(TREASURES).filter(def => !Object.hasOwn(s.game.treasures, def.id));
  let backfilled = 0;
  for (const def of missingTreasures) {
    const cityId = treasureBuriedCity(def.id);
    if (cityId && s.game.cities[cityId]) {
      s.game.treasures[def.id] = { defId: def.id, holder: { type: 'hidden', cityId } };
      backfilled += 1;
    }
  }
  if (backfilled) s.messages.push(`旧档迁移：按配表补入 ${backfilled} 件后增宝物，仍埋藏于城中待寻。`);
  for (const [id, g] of Object.entries(s.game.generals)) {
    if (!g || g.id !== id || typeof g.name !== 'string' || !Array.isArray(g.skills) || g.skills.some(x => typeof x !== 'string') || ![g.lead, g.war, g.int, g.pol, g.charm, g.loyalty, g.merit, g.debutYear].every(n => Number.isFinite(n) && n >= 0) || g.faction !== null && !s.game.factions[g.faction] || g.cityId !== null && !s.game.cities[g.cityId]) throw new Error('武将数据无效');
    if (typeof g.rank !== 'string' || !Object.hasOwn(RANKS, g.rank)) throw new Error('武将官职无效');
    // 仅升级这两人的旧默认组合，已调整过的配技保持原样；重复读档不再替换。
    const legacySkills = LEGACY_SKILL_PAIRS[id];
    if (legacySkills && g.skills.length === legacySkills.length && legacySkills.every(skill => g.skills.includes(skill))) {
      g.skills = skillsForGeneral(g.name, g.id);
    }
    if (!s.game.rankVersion) g.rank = migrateRank(g);
    const xp = g.experience;
    if (xp !== undefined) {
      if (!xp || !integer(xp.month, s.game.turnCount) || !integer(xp.earned, monthlyExperienceCap)
        || !xp.training || typeof xp.training !== 'object' || Array.isArray(xp.training)
        || Object.entries(xp.training).some(([type, points]) => !['horse', 'halberd', 'bow', 'spear', 'siege', 'ship'].includes(type) || !integer(points))
      ) throw new Error('武将经验无效');
      const total = Object.values(xp.training).reduce((sum, n) => sum + n, 0);
      if (!integer(total) || total < xp.earned || total > xp.month * monthlyExperienceCap + xp.earned) throw new Error('武将经验累计无效');
    }
    const r = g.battleRecord;
    if (r !== undefined && (!r || ![r.battles, r.victories, r.captures].every(n => integer(n, 1_000_000_000)))) throw new Error('武将战绩无效');
  }
  s.game.rankVersion = 2;
  for (const g of Object.values(s.game.generals)) {
    // 旧档补齐出生城市后再校验引用，避免新规则让进行中的战局无法搜索
    // 旧档原本按年开放，沿用正月，避免已登用武将退回未登场。
    if (g.debutMonth === undefined) g.debutMonth = 1;
    if (!Number.isInteger(g.debutMonth) || g.debutMonth < 1 || g.debutMonth > 12) throw new Error('武将数据无效');
    if (g.birthCityId === undefined) g.birthCityId = birthCityOf(g.id, s.game.scenario);
    if (typeof g.birthCityId !== 'string' || !s.game.cities[g.birthCityId]) throw new Error('武将数据无效');
    const d = g.discovery;
    if (d !== undefined && (!d || !s.game.factions[d.factionId] || !s.game.cities[d.cityId] || !integer(d.loyalty, 100) || d.enlistAttemptMonth !== undefined && (!integer(d.enlistAttemptMonth) || d.enlistAttemptMonth > s.game.year * 12 + s.game.month))) throw new Error('搜索记录无效');
  }
  // 属性、府库与寻宝共用此归属；在进入规则核心前保证引用有效且单将只佩一宝
  const equippedGenerals = new Set<string>();
  for (const [id, treasure] of Object.entries(s.game.treasures)) {
    if (!treasure || treasure.defId !== id || !Object.hasOwn(TREASURES, id) || !treasure.holder) throw new Error('宝物数据无效');
    const holder = treasure.holder;
    if (holder.type === 'hidden') {
      if (typeof holder.cityId !== 'string' || !Object.hasOwn(s.game.cities, holder.cityId)) throw new Error('宝物藏地无效');
    } else if (holder.type === 'stash') {
      if (typeof holder.factionId !== 'string' || !Object.hasOwn(s.game.factions, holder.factionId)) throw new Error('宝物府库无效');
    } else if (holder.type === 'held') {
      if (typeof holder.generalId !== 'string' || !Object.hasOwn(s.game.generals, holder.generalId) || equippedGenerals.has(holder.generalId)) throw new Error('宝物佩戴无效');
      equippedGenerals.add(holder.generalId);
    } else throw new Error('宝物归属无效');
  }
  for (const f of Object.values(s.game.factions)) {
    if (f.advisorId && !s.game.generals[f.advisorId]) throw new Error('军师数据无效');
  }
  if (s.messages.some(m => typeof m !== 'string') || s.aiArmyIds.some(id => typeof id !== 'string')) throw new Error('军情或AI队列无效');
  if (s.aiIndex > s.aiArmyIds.length || s.aiArmyIds.some(id => !id) || new Set(s.aiArmyIds).size !== s.aiArmyIds.length) throw new Error('AI队列进度或部队编号无效');
  if (s.claimedAwards === undefined) s.claimedAwards = [];
  if (!Array.isArray(s.claimedAwards) || s.claimedAwards.some(id => !AWARDS.some(award => award.id === id)) || new Set(s.claimedAwards).size !== s.claimedAwards.length) throw new Error('功业记录无效');
  // 地图键会把字符串坐标转成相同文本，必须先验证原始坐标才能安全参与位移运算
  for (const collection of [s.cityHex, s.armies, s.facilities, s.fires]) {
    for (const position of Object.values(collection)) {
      if (!position || !Number.isSafeInteger(position.q) || !Number.isSafeInteger(position.r)) throw new Error('对象坐标无效');
    }
  }
  for (const [key, t] of Object.entries(s.tiles)) {
    if (!t || !Number.isSafeInteger(t.q) || !integer(t.r, s.height - 1) || !integer(t.q + Math.floor(t.r / 2), s.width - 1) || hexKey(t) !== key || !GROUNDS.includes(t.ground)) throw new Error('地图地格无效');
    if (t.base !== undefined && !GROUNDS.includes(t.base) || t.road !== undefined && typeof t.road !== 'boolean' || t.bridge !== undefined && typeof t.bridge !== 'boolean') throw new Error('地图地格无效');
    if (t.cityId !== undefined && (typeof t.cityId !== 'string' || !Object.hasOwn(s.game.cities, t.cityId) || !s.cityHex[t.cityId] || hexKey(s.cityHex[t.cityId]) !== key)) throw new Error('地图城市引用无效');
  }
  for (const [id, c] of Object.entries(s.game.cities)) {
    if (c.reserveUntil !== undefined && !integer(c.reserveUntil)) throw new Error('民兵服役期限无效');
    if (!integer(c.commerce) || !integer(c.agriculture) || !integer(c.population) || !integer(c.morale, 100)) throw new Error('城池经济或士气无效');
    if (!s.cityHex[id] || s.tiles[hexKey(s.cityHex[id])]?.cityId !== id || c.id !== id || !c.mix || !['inf', 'cav', 'arc', 'nav'].every(t => integer(c.mix[t as keyof typeof c.mix])) || Object.values(c.mix).reduce((a, b) => a + b, 0) !== c.garrison || !integer(c.garrison) || !integer(c.reserve) || !integer(c.food) || !integer(c.gold) || !integer(c.defense) || c.owner !== null && !s.game.factions[c.owner]) throw new Error('城池兵源或资源无效');
  }
  if (s.mobilityVersion !== undefined && s.mobilityVersion !== 1) throw new Error('移动规则版本无效');
  const legacyMobility = s.mobilityVersion === undefined;
  const positions = new Set<string>(), officers = new Set<string>();
  for (const [id, a] of Object.entries(s.armies)) {
    if (a.id !== id || !Object.hasOwn(WEAPONS, a.weapon) || !s.game.factions[a.faction] || !s.game.cities[a.home] || !Array.isArray(a.officers) || a.officers.length < 1 || a.officers.length > 3 || !s.tiles[hexKey(a)] || s.tiles[hexKey(a)].cityId || positions.has(hexKey(a))) throw new Error('部队位置或配置无效');
    positions.add(hexKey(a));
    if (legacyMobility) {
      a.marchMode = 'normal'; a.moved = true; a.rushPaid = false; a.fortified = false;
      delete a.charge; delete a.destination;
    }
    if (a.marchMode !== undefined && !['normal', 'march', 'rush'].includes(a.marchMode)
      || [a.moved, a.rushPaid, a.fortified].some(value => value !== undefined && typeof value !== 'boolean')) throw new Error('行军状态无效');
    if (a.marchMode === 'rush' && (!a.rushPaid || !a.moved || ['ram', 'catapult', 'supply'].includes(a.weapon))
      || a.marchMode === 'march' && !a.moved || a.rushPaid && a.marchMode !== 'rush'
      || a.fortified && (!['spear', 'halberd'].includes(a.weapon) || (a.ap || a.mp !== 0) && !(a.faction !== s.game.playerFaction && s.phase === 'player') || a.marchMode && a.marchMode !== 'normal')) throw new Error('行动模式冲突');
    if (a.charge && (a.weapon !== 'horse' || a.marchMode && a.marchMode !== 'normal' || !integer(a.charge.direction, 5) || !integer(a.charge.steps, 2) || a.charge.steps < 1)) throw new Error('助跑状态无效');
    if (a.destination && (!Number.isSafeInteger(a.destination.q) || !Number.isSafeInteger(a.destination.r) || !s.tiles[hexKey(a.destination)] || s.tiles[hexKey(a.destination)].cityId)) throw new Error('路线目的地无效');
    if (a.burned && (!Array.isArray(a.burned) || a.burned.some(k => typeof k !== 'string')) || a.rallied !== undefined && !integer(a.rallied)) throw new Error('部队持续状态无效');
    for (const gid of a.officers) {
      const g = s.game.generals[gid];
      if (!g || g.dead || g.captive || g.cityId !== null || g.faction !== a.faction || officers.has(gid)) throw new Error('随军武将重复或位置无效');
      officers.add(gid);
    }
    // 保留旧档的基础校验范围，超出部分必须匹配主将官职与全队适性。
    const cap = a.troops > BASE_ARMY_CAP ? deploymentCap(a.officers.map(gid => s.game.generals[gid]), a.weapon) : BASE_ARMY_CAP;
    if (!integer(a.troops, cap) || a.troops === 0 || !integer(a.mp, Math.floor(Math.floor(WEAPONS[a.weapon].mp * 1.5) * (a.marchMode === 'rush' ? 2 : a.marchMode === 'march' ? 1.5 : 1))) || !integer(a.energy, 100) || !integer(a.morale, 100) || !integer(a.food) || !integer(a.hungry) || !integer(a.disrupted) || !integer(a.immunity) || !integer(a.routed) || typeof a.ap !== 'boolean' || typeof a.counter !== 'boolean') throw new Error('部队数值无效');
  }
  s.mobilityVersion = 1;
  if (s.facilityVersion !== undefined && s.facilityVersion !== 1) throw new Error('设施版本无效');
  const legacyFacilities = s.facilityVersion === undefined;
  const facilityPositions = new Set<string>();
  for (const [id, f] of Object.entries(s.facilities)) {
    if (f.id !== id || !Object.hasOwn(FACILITIES, f.kind) || !s.game.factions[f.faction] || !s.tiles[hexKey(f)] || !integer(f.hp, FACILITIES[f.kind].hp) || !integer(f.progress, legacyFacilities && f.kind === 'tower' ? 2 : FACILITIES[f.kind].steps) || !integer(f.food)) throw new Error('设施无效');
    if (facilityPositions.has(hexKey(f))) throw new Error('设施位置重复');
    facilityPositions.add(hexKey(f));
    // 旧档已完工箭楼保持可用；未完工设施沿用已投入进度，余下月份自动施工
    if (legacyFacilities && f.kind === 'tower' && f.progress === 2) f.progress = FACILITIES.tower.steps;
  }
  s.facilityVersion = 1;
  // 部队与设施共用递增序号；回退的计数器会在后续命令中覆盖已有对象
  if (s.nextId >= Number.MAX_SAFE_INTEGER) throw new Error('存档对象编号无效');
  for (const [prefix, objects] of [['army', s.armies], ['facility', s.facilities]] as const) {
    const generatedId = new RegExp(`^${prefix}-(0|[1-9]\\d*)$`);
    for (const id of Object.keys(objects)) {
      const match = id.match(generatedId);
      if (match && (!Number.isSafeInteger(Number(match[1])) || Number(match[1]) >= s.nextId)) throw new Error('存档对象编号冲突');
    }
  }
  // 早于政令系统的存档补齐行动力与技巧值，按当前疆域回满
  const needsRealm = s.realm === undefined;
  if (needsRealm) s.realm = { ap: 0, skill: 0, techs: [] };
  if (!s.realm || !integer(s.realm.ap, 12) || !integer(s.realm.skill) || !Array.isArray(s.realm.techs) || s.realm.techs.some(id => !Object.hasOwn(TECHS, id)) || new Set(s.realm.techs).size !== s.realm.techs.length) throw new Error('政令数据无效');
  for (const [key, f] of Object.entries(s.fires)) if (hexKey(f) !== key || !s.tiles[key] || !integer(f.expires)) throw new Error('火势无效');
  s.game.rng = Rng.restore(s.game.rng as unknown as number);
  if (needsRealm) s.realm.ap = apMax(s);
  restoreArsenals(s);
  validateEncounters(s.game);
  migrateLegacyRoutes(s);
  return s;
};
/** 克隆命令事务，校验失败时原局面保持不变 */
export const cloneState = (s: TacticalState, shareTerrain = false): TacticalState => {
  // 地格只含标量，逐格复制可避免每次军令编解码整张地图；其余可变数据仍深拷贝
  const { tiles, ...rest } = s;
  const next = JSON.parse(JSON.stringify({ ...rest, game: { ...s.game, rng: s.game.rng.snapshot() } })) as TacticalState;
  // 敌军批处理期间只读地形，火势、设施与部队都在独立的动态状态中
  if (shareTerrain) next.tiles = tiles;
  else {
    next.tiles = {};
    for (const key of Object.keys(tiles)) next.tiles[key] = { ...tiles[key] };
  }
  next.game.rng = Rng.restore(next.game.rng as unknown as number);
  return next;
};
/** 保存失败由界面明确提示，可手动导出 */
export const saveGame = (s: TacticalState, storage: Storage, slot = 'auto'): void => storage.setItem(`${SAVE_KEY}_${slot}`, storageSnapshot(s));
/** 读档失败向调用方报告，不覆盖原始档案 */
export const loadGame = (storage: Storage, slot = 'auto'): TacticalState | null => {
  const raw = storage.getItem(`${SAVE_KEY}_${slot}`);
  return raw ? deserialize(raw) : null;
};
