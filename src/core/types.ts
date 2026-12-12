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

export interface General {
  id: string;
  name: string;
  lead: number; // 统率
  war: number; // 武力
  int: number; // 智力
  pol: number; // 政治
  skills: string[];
  faction: FactionId | null; // null = 在野
  cityId: string | null;
  captive: boolean;
  loyalty: number;
  acted: boolean; // 当月已行动
  dead: boolean;
}

export interface City {
  id: string;
  name: string;
  x: number;
  y: number;
  size: number; // 1-5，决定人口与驻军上限
  owner: FactionId | null; // null = 无主
  neighbors: string[];
  commerce: number;
  agriculture: number;
  defense: number;
  gold: number;
  food: number;
  garrison: number;
  morale: number;
}

export type LogKind = 'info' | 'battle' | 'duel' | 'event' | 'internal';

export interface LogEntry {
  year: number;
  month: number;
  kind: LogKind;
  text: string;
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
  log: LogEntry[];
  winner: FactionId | 'none' | null; // null = 未分胜负
}
