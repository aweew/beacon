export type FactionId = string;

export interface Faction {
  id: FactionId;
  name: string;
  color: string;
  isPlayer?: boolean;
}

export interface SkillDef {
  id: string;
  name: string;
  desc: string;
}

// ---------- 宝物 ----------

export type StatKey = 'lead' | 'war' | 'int' | 'pol';

export type TreasureRarity = 'rare' | 'epic' | 'legend';

export type TreasureKind = 'blade' | 'sword' | 'spear' | 'horse' | 'armor' | 'book' | 'tally' | 'jade' | 'vessel';

export interface TreasureDef {
  id: string;
  name: string;
  kind: TreasureKind;
  rarity: TreasureRarity;
  effects: Partial<Record<StatKey, number>>;
  desc: string; // 效果文案（配表直书）
  lore: string; // 典故一句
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
  lead: number; // 统率
  war: number; // 武力
  int: number; // 智力
  pol: number; // 政治
  charm: number; // 魅力：访贤/劝降/征兵与忠诚增长
  skills: string[];
  faction: FactionId | null; // null = 在野
  cityId: string | null;
  captive: boolean;
  loyalty: number;
  acted: boolean; // 当月已行动
  dead: boolean;
  rank: RankId; // 官职：决定指挥上限与月俸
  merit: number; // 功勋：战功/单挑/访贤劝降积功，月度结算迁转
}

/** 官职 id（阶梯见 data.ts RANK_LADDER） */
export type RankId = string;

export interface RankDef {
  id: RankId;
  name: string;
  cap: number; // 指挥上限：该官职可领兵数
  salary: number; // 月俸（钱/月），由驻城府库支给
  merit: number; // 晋升到此职所需功勋（白身为 0）
}

export interface City {
  id: string;
  name: string;
  x: number;
  y: number;
  kind: NodeKind;
  size: number; // 城池 1-5；副城/关隘/港口固定 1，仅影响字形
  owner: FactionId | null; // null = 无主
  neighbors: string[];
  water: string[]; // 水路与之相通的据点（港口之间）
  commerce: number;
  agriculture: number;
  defense: number;
  gold: number;
  food: number;
  garrison: number;
  morale: number;
  population: number; // 人口（口）：征兵之源，安民可聚
  // --- 副城 ---
  mainId?: string; // 所属主城
  yieldGold?: number; // 每月输粮饷入主城（与主城同主时）
  yieldFood?: number;
  // --- 港口 ---
  linkId?: string; // 靠附之城（贸易饷银所入）
  trade?: number; // 每月贸易饷银（与靠附之城同主时）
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
  recruits: number; // 访贤登用
  surrenders: number; // 劝降得逞
  treasures: number; // 寻宝出土
  legendTreasures: number; // 出土绝世宝物
  events: number; // 经历事件
  maxCities: number; // 同时拥有城池峰值
}

import type { Rng } from './rng';

export interface GameState {
  rng: Rng;
  seed: number;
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
