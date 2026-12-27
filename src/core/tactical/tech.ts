import { factionAdvisor, factionCities } from '../engine';
import type { TacticalState } from './types';

/** 科技分支：民政管钱粮与政令，军事管兵装，谋略管机动与计略 */
export type TechBranch = 'civil' | 'military' | 'strategy';
export type TechId = 'tuntian' | 'junshu' | 'shangshu' | 'qiangnu' | 'jinglian' | 'pili' | 'chihou' | 'bingfa' | 'yingzhai';
export interface TechDef { id: TechId; branch: TechBranch; tier: 1 | 2 | 3; name: string; cost: number; requires: TechId | null; desc: string }

export const TECH_BRANCHES: [TechBranch, string][] = [['civil', '民政'], ['military', '军事'], ['strategy', '谋略']];

/** 每支三阶，须按阶研发；效果只作用于玩家势力 */
export const TECHS: Record<TechId, TechDef> = {
  tuntian: { id: 'tuntian', branch: 'civil', tier: 1, name: '屯田制', cost: 20, requires: null, desc: '十月城池农业收入 +20%' },
  junshu: { id: 'junshu', branch: 'civil', tier: 2, name: '均输法', cost: 45, requires: 'tuntian', desc: '四月城池金钱收入 +20%' },
  shangshu: { id: 'shangshu', branch: 'civil', tier: 3, name: '尚书台', cost: 80, requires: 'junshu', desc: '行动力上限 +2' },
  qiangnu: { id: 'qiangnu', branch: 'military', tier: 1, name: '强弩', cost: 20, requires: null, desc: '弩兵伤害 +10%' },
  jinglian: { id: 'jinglian', branch: 'military', tier: 2, name: '精练', cost: 45, requires: 'qiangnu', desc: '我军部队所受伤害 -8%' },
  pili: { id: 'pili', branch: 'military', tier: 3, name: '霹雳车', cost: 80, requires: 'jinglian', desc: '冲车、投石车器械费用减半' },
  chihou: { id: 'chihou', branch: 'strategy', tier: 1, name: '斥候', cost: 20, requires: null, desc: '全军每月移动力 +1（上限 6）' },
  bingfa: { id: 'bingfa', branch: 'strategy', tier: 2, name: '兵法', cost: 45, requires: 'chihou', desc: '火计、离间、扰乱成功率 +10%' },
  yingzhai: { id: 'yingzhai', branch: 'strategy', tier: 3, name: '营寨', cost: 80, requires: 'bingfa', desc: '修筑设施费用 -40%' },
};

/** 势力是否已研发某科技；AI 势力不参与科技树 */
export const hasTech = (s: TacticalState, faction: string, id: TechId): boolean => faction === s.game.playerFaction && s.realm.techs.includes(id);

/** 行动力上限：基础 3，每座己城 +1，尚书台 +2，封顶 12 */
export const apMax = (s: TacticalState): number => {
  const cities = factionCities(s.game, s.game.playerFaction).filter(c => c.kind === 'city').length;
  return Math.min(12, 3 + cities + (hasTech(s, s.game.playerFaction, 'shangshu') ? 2 : 0));
};

/** 每月技巧值收入：每座己城 3 点，军师智力每 20 点再加 1 */
export const skillIncome = (s: TacticalState): number => {
  const cities = factionCities(s.game, s.game.playerFaction).filter(c => c.kind === 'city').length;
  const advisor = factionAdvisor(s.game, s.game.playerFaction);
  return cities * 3 + Math.floor((advisor?.int ?? 0) / 20);
};

/** 研发校验；返回失败原因 */
export const researchError = (s: TacticalState, id: TechId): string | null => {
  if (!Object.hasOwn(TECHS, id)) return '未知科技';
  const t = TECHS[id];
  if (s.realm.techs.includes(id)) return '已研发';
  if (t.requires && !s.realm.techs.includes(t.requires)) return `须先研发「${TECHS[t.requires].name}」`;
  if (s.realm.skill < t.cost) return `技巧值不足（需 ${t.cost}）`;
  return null;
};

/** 器械费用，霹雳车减半 */
export const weaponCost = (s: TacticalState, faction: string, base: number): number => hasTech(s, faction, 'pili') ? Math.round(base / 2) : base;

/** 修筑单次费用，营寨 -40% */
export const buildCost = (s: TacticalState, faction: string, base: number): number => Math.round(base * (hasTech(s, faction, 'yingzhai') ? .6 : 1));
