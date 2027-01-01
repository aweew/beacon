import type { GameState, TroopTypeId } from '../types';
import type { TechId } from './tech';

export interface Hex { q: number; r: number }
export type Ground = 'plain' | 'forest' | 'hill' | 'mountain' | 'water';
/** ground 为实际可通行地形；base 为区域底色（地理区域地貌，不含单格纹理），供远观底图简化；旧档可缺省，视同 ground */
export interface Tile extends Hex { ground: Ground; base?: Ground; road?: boolean; bridge?: boolean; cityId?: string }
export type Weapon = 'spear' | 'halberd' | 'bow' | 'horse' | 'ram' | 'catapult' | 'ship' | 'supply';
export type Equipment = Exclude<Weapon, 'supply'>;
/** 订单保存确定产量和到货回合，武将调任不会改变已投入的生产 */
export interface ProductionOrder { weapon: Equipment; amount: number; generalId: string; faction: string; due: number }
export interface Arsenal { stock: Record<Equipment, number>; order?: ProductionOrder }
export interface Army extends Hex {
  id: string;
  faction: string;
  home: string;
  officers: string[];
  weapon: Weapon;
  troops: number;
  mp: number;
  ap: boolean;
  counter: boolean;
  morale: number;
  energy: number;
  food: number;
  hungry: number;
  disrupted: number;
  immunity: number;
  routed: number;
  rallied?: number;
  burned?: string[];
  /** 移动模式锁定至下次本队行动开始，AP 只代表尚未结束本队操作 */
  marchMode?: 'normal' | 'march' | 'rush';
  moved?: boolean;
  rushPaid?: boolean;
  fortified?: boolean;
  charge?: { direction: number; steps: number };
  /** 跨轮路线仅保存目的地，每轮显式继续并重新校验 */
  destination?: Hex;
}
export type FacilityKind = 'barrier' | 'tower' | 'camp' | 'depot';
/** progress 为已施工月数；steps 为所需工期（月） */
export interface Facility extends Hex { id: string; faction: string; kind: FacilityKind; hp: number; progress: number; food: number }
export interface Fire extends Hex { expires: number }
export interface TacticalState {
  /** 7 = 400×300 舆图与二十格城距；1–6 读取时迁移至现行布局 */
  version: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  equipmentVersion: 1;
  mobilityVersion?: 1;
  /** 1 = 开工预付费用，progress 按月结累计工期 */
  facilityVersion: 1;
  arsenals: Record<string, Arsenal>;
  revision: number;
  game: GameState;
  width: number;
  height: number;
  tiles: Record<string, Tile>;
  armies: Record<string, Army>;
  facilities: Record<string, Facility>;
  fires: Record<string, Fire>;
  cityHex: Record<string, Hex>;
  turn: number;
  phase: 'player' | 'ai';
  aiIndex: number;
  /** AI 行动队列：部队编号及 defense:city / defense:tower 守备编号 */
  aiArmyIds: string[];
  aiPrepared: boolean;
  nextId: number;
  messages: string[];
  /** 本局已领取奖励的功业，随读档恢复且新局清空 */
  claimedAwards: string[];
  landless: number;
  /** 玩家政令：行动力每月回满，内政与出征各耗 1；技巧值月入，用于研发科技 */
  realm: { ap: number; skill: number; techs: TechId[] };
}
export type ArmyAction = 'move' | 'march' | 'rush' | 'fortify' | 'stop' | 'plan' | 'cancel-plan' | 'attack' | 'surround' | 'tactic' | 'fire' | 'discord' | 'disrupt' | 'rally' | 'extinguish' | 'wait' | 'enter' | 'build' | 'transfer';
export type Command =
  | { type: 'produce'; cityId: string; generalId: string; weapon: Equipment; amount: number }
  | { type: 'deploy'; cityId: string; officers: string[]; weapon: Weapon; troops: number; food: number; at: Hex }
  | { type: 'army'; armyId: string; action: ArmyAction; at?: Hex; facility?: FacilityKind }
  | { type: 'encounter'; cityId: string; actorId?: string; personId?: string; arrival?: number; service?: import('../encounters').Service | 'leave' }
  | { type: 'internal'; cityId: string; action: 'commerce' | 'agriculture' | 'defense' | 'conscript' | 'search' | 'settle' | 'drill' | 'train' | 'recruit' | 'treasure' | 'reserve' | 'enlist'; generalId?: string; troop?: TroopTypeId }
  | { type: 'promote'; generalId: string; rankId: string }
  /** 任免军师：generalId 为 null 即免职，还归自动推举 */
  | { type: 'advisor'; generalId: string | null }
  /** 研发科技：消耗技巧值，须满足前置 */
  | { type: 'research'; tech: TechId }
  | { type: 'end' };
export interface CommandResult { ok: boolean; state: TacticalState; message: string }
export interface WeaponDef { name: string; icon: string; source: TroopTypeId; mp: number; min: number; max: number; attack: number; defense: number; wall: number; cost: number; tactic: string }
export const WEAPONS: Record<Weapon, WeaponDef> = {
  spear: { name: '枪兵', icon: '枪', source: 'inf', mp: 8, min: 1, max: 1, attack: 1, defense: 1.05, wall: 25, cost: 0, tactic: '直刺推击' },
  halberd: { name: '戟兵', icon: '戟', source: 'inf', mp: 6, min: 1, max: 1, attack: .95, defense: 1.2, wall: 25, cost: 0, tactic: '横扫' },
  bow: { name: '弩兵', icon: '弩', source: 'arc', mp: 8, min: 2, max: 3, attack: 1.1, defense: .8, wall: 15, cost: 0, tactic: '齐射' },
  horse: { name: '骑兵', icon: '骑', source: 'cav', mp: 12, min: 1, max: 1, attack: 1.2, defense: .95, wall: 15, cost: 0, tactic: '突击推阵' },
  ram: { name: '冲车', icon: '车', source: 'inf', mp: 5, min: 1, max: 1, attack: .25, defense: .85, wall: 100, cost: 180, tactic: '破门' },
  catapult: { name: '投石车', icon: '石', source: 'inf', mp: 4, min: 2, max: 4, attack: .5, defense: .7, wall: 75, cost: 250, tactic: '抛石' },
  ship: { name: '舟师', icon: '舟', source: 'nav', mp: 10, min: 1, max: 2, attack: 1, defense: 1, wall: 30, cost: 0, tactic: '水上突击' },
  supply: { name: '辎重', icon: '粮', source: 'inf', mp: 6, min: 0, max: 0, attack: 0, defense: .6, wall: 0, cost: 0, tactic: '无战法' },
};
export const FACILITIES: Record<FacilityKind, { name: string; cost: number; steps: number; hp: number }> = {
  barrier: { name: '障碍', cost: 100, steps: 1, hp: 500 },
  tower: { name: '箭楼', cost: 400, steps: 3, hp: 800 },
  camp: { name: '军营', cost: 300, steps: 2, hp: 700 },
  depot: { name: '粮站', cost: 300, steps: 2, hp: 600 },
};

/** 设施完工后才提供阻路、防御、休整和补给效果 */
export const isFacilityComplete = (facility: Facility | undefined): boolean => !!facility && facility.progress >= FACILITIES[facility.kind].steps;
