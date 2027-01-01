import type { CombatExperience } from './experience';

export type FactionId = string;

/** 剧本：三国按历史时期登场 / 英雄集结跨时代分批登场 */
export type ScenarioId = 'classic' | 'heroes';

/** 兵种 id：步/骑/弓/水（配表见 core/units.ts TROOP_TYPES） */
export type TroopTypeId = 'inf' | 'cav' | 'arc' | 'nav';

/** 地形 id：平原/草地/山地/森林/丘陵/江河/水路（配表见 core/units.ts TERRAINS） */
export type TerrainId = 'plain' | 'grass' | 'mountain' | 'forest' | 'hill' | 'river' | 'sea';

/** 兵种构成：各兵种人数。不变量：四项之和恒等于驻军数（增减员须经 engine 的构成守恒助手） */
export type TroopMix = Record<TroopTypeId, number>;

export interface Faction {
  id: FactionId;
  name: string;
  color: string;
  isPlayer?: boolean;
  /** 军师任免（唯主公可任，主公本人不可为军师）：未设或所任失效时自动推举在册「统率+智力」最高者（主公除外），见 engine.factionAdvisor */
  advisorId?: string;
}

export interface SkillDef {
  category: string;
  seat: import('./skills').SkillSeat;
  value: number;
  id: string;
  name: string;
  desc: string;
}

// ---------- 宝物 ----------

export type StatKey = 'lead' | 'war' | 'int' | 'pol';

export type TreasureRarity = 'rare' | 'epic' | 'legend';

export type TreasureKind = 'blade' | 'sword' | 'spear' | 'horse' | 'armor' | 'book' | 'tally' | 'jade' | 'vessel' | 'bow';

export interface TreasureDef {
  id: string;
  name: string;
  kind: TreasureKind;
  rarity: TreasureRarity;
  effects: Partial<Record<StatKey, number>>;
  desc: string; // 效果文案（配表直书）
  lore: string; // 典故一句
  /** 详细来历：过往事件与人物关联，道具详情「来历」栏展示 */
  story?: string;
  /** 随军加成：所部每月移动力 +N，与其他加成合计受兵种基础 1.5 倍上限约束 */
  move?: number;
  /** 随军时所部获得涉水之能：视同水军适性 A，无桥可涉江河（的卢跃檀溪） */
  wade?: boolean;
  /** 随弩兵部队时攻击射程 +N 格 */
  range?: number;
}

/** 宝物所在：hidden=尚未出土（藏于某城），stash=已出土入府库，held=武将在佩 */
export type TreasureHolder =
  | { type: 'hidden'; cityId: string }
  | { type: 'stash'; factionId: FactionId }
  | { type: 'held'; generalId: string };

export interface TreasureState {
  defId: string;
  holder: TreasureHolder;
}

export interface General {
  id: string;
  name: string;
  debutYear: number;
  debutMonth: number; // 剧本登场月，含当月可搜访
  lead: number; // 统率
  war: number; // 武力
  int: number; // 智力
  pol: number; // 政治
  charm: number; // 魅力：搜索/劝降/征兵与忠诚增长
  discovery?: { factionId: FactionId; cityId: string; loyalty: number; enlistAttemptMonth?: number }; // 已访得、尚未登用
  female?: boolean; // 女将：头像用女式造型（发髻步摇、无胡须），见 ui/portrait.ts
  skills: string[];
  faction: FactionId | null; // null = 在野
  cityId: string | null;
  birthCityId: string; // 搜索城池：三国按籍贯近似，英雄集结按势力和活动地
  captive: boolean;
  loyalty: number;
  acted: boolean; // 当月已行动
  dead: boolean;
  rank: RankId; // 官职：决定指挥上限与月俸
  experience?: CombatExperience;
  battleRecord?: { battles: number; victories: number; captures: number };
  merit: number; // 功勋：战功/单挑/搜索劝降积功，月度结算迁转
}

/** 官职 id（文武阶梯见 ranks.ts） */
export type RankId = string;

export interface RankDef {
  career?: 'military' | 'civil';
  level: number;
  politics: number;
  limit?: number;
  id: RankId;
  name: string;
  cap: number; // 指挥上限：该官职可领兵数
  salary: number; // 月俸（钱/月），由驻城府库支给
  merit: number; // 晋升到此职所需功勋（白身为 0）
}

/** 城池等级 id（阶梯见 data.ts CITY_TIERS）：小→中→大→特大 */
export type CityTierId = 'small' | 'medium' | 'large' | 'mega';

/** 城池等级配表：决定征兵/民兵上限、城防修筑上限、攻城器械与城防加成 */
export interface CityTierDef {
  id: CityTierId;
  name: string; // 小城池 / 中城池 / 大城池 / 特大城池
  garrisonBase: number; // 驻军上限基数（另加城防×10，并受人口制约）
  reserveCap: number; // 民兵上限（0 = 此级不可动员民兵）
  defenseCap: number; // 城防修筑上限
  recruitBase: number; // 每次征兵的基础数额
  siegeName: string; // 攻城器械名（空串 = 无器械）
  siegeBonus: number; // 自本城出兵的攻城战力加成
  wallBonus: number; // 守城方城防战力加成
  desc: string; // 特征一句（UI 用）
}

export interface City {
  id: string;
  name: string;
  x: number;
  y: number;
  kind: NodeKind;
  size: number; // 城池规模 1-5，定城池等级（小/中/大/特大）；副城/关隘/港口固定 1
  owner: FactionId | null; // null = 无主
  terrain: TerrainId; // 选址地形：守城以此地形计兵种系数，江河之城可练水兵
  neighbors: string[];
  water: string[]; // 水路与之相通的据点（港口之间）
  commerce: number;
  agriculture: number;
  defense: number;
  gold: number;
  food: number;
  garrison: number;
  mix: TroopMix; // 驻军兵种构成（步/骑/弓/水），与 garrison 守恒
  reserve: number; // 已动员民兵：独立守城，不可出征或改练
  reserveUntil?: number; // 到期月份（year * 12 + month），存活民兵遣散回人口
  morale: number;
  population: number; // 人口（口）：征兵之源，安民可聚
  // --- 副城 ---
  mainId?: string; // 所属主城
  yieldGold?: number; // 月均产量，同主时四月输金、十月输粮入主城
  yieldFood?: number;
  // --- 港口 ---
  linkId?: string; // 靠附之城（贸易饷银所入）
  trade?: number; // 月均贸易额，同主时四月入库
}

/** 据点类型：城池 / 副城 / 关隘 / 港口（参考三国志11的城塞体系） */
export type NodeKind = 'city' | 'fort' | 'pass' | 'port';

export type LogKind = 'info' | 'battle' | 'duel' | 'event' | 'internal';

export interface LogEntry {
  year: number;
  month: number;
  kind: LogKind;
  text: string;
}

/** 玩家本局运行时统计（成就与声望判定依据） */
export interface RunStats {
  battles: number; // 发起进攻
  captures: number; // 克城（含平定无主）
  duels: number; // 阵前单挑
  duelWins: number; // 单挑取胜
  duelKills: number; // 单挑阵斩
  recruits: number; // 搜索登用
  surrenders: number; // 劝降得逞
  treasures: number; // 寻宝出土
  legendTreasures: number; // 出土绝世宝物
  events: number; // 经历事件
  maxCities: number; // 同时拥有城池峰值
}

import type { Rng } from './rng';

export interface GameState {
  encounters?: import('./encounters').EncounterState; // 特殊人物访问进度，旧档可缺省
  rankVersion?: 2; // 旧档缺省，读档时一次性换算文武官职
  rng: Rng;
  seed: number;
  scenario: ScenarioId;
  year: number;
  month: number;
  turnCount: number;
  cities: Record<string, City>;
  generals: Record<string, General>;
  factions: Record<FactionId, Faction>;
  playerFaction: FactionId;
  treasures: Record<string, TreasureState>;
  log: LogEntry[];
  winner: FactionId | 'none' | null; // null = 未分胜负
  stats: RunStats;
  prestige: number; // 主公威望：战功/人才/宝物累计，解锁称号
}
