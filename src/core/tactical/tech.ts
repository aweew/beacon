import { factionAdvisor, factionCities } from '../engine';
import type { TacticalState } from './types';

/** 六条路线可以独立起步、交叉研发 */
export type TechBranch = 'civil' | 'military' | 'strategy' | 'finance' | 'arms' | 'logistics';
export type TechId = 'tuntian' | 'junshu' | 'shangshu' | 'qiangnu' | 'jinglian' | 'pili' | 'chihou' | 'bingfa' | 'yingzhai'
  | 'shisi' | 'changping' | 'taixue' | 'changqiang' | 'daji' | 'tuqi' | 'canglin' | 'zhuanyun' | 'laojun';
export interface TechDef { id: TechId; branch: TechBranch; tier: 1 | 2 | 3; name: string; cost: number; requires: TechId | null; desc: string }

export const TECH_BRANCHES: [TechBranch, string][] = [
  ['civil', '民政'], ['finance', '财赋'], ['military', '军事'], ['arms', '兵种'], ['strategy', '谋略'], ['logistics', '后勤'],
];

/** 每支三阶，须按阶研发；效果只作用于玩家势力 */
export const TECHS: Record<TechId, TechDef> = {
  tuntian: { id: 'tuntian', branch: 'civil', tier: 1, name: '屯田制', cost: 20, requires: null, desc: '十月城池农业收入 +20%' },
  junshu: { id: 'junshu', branch: 'civil', tier: 2, name: '均输法', cost: 45, requires: 'tuntian', desc: '四月城池金钱收入 +20%' },
  shangshu: { id: 'shangshu', branch: 'civil', tier: 3, name: '尚书台', cost: 80, requires: 'junshu', desc: '行动力上限 +2' },
  qiangnu: { id: 'qiangnu', branch: 'military', tier: 1, name: '强弩', cost: 20, requires: null, desc: '弩兵伤害 +10%' },
  jinglian: { id: 'jinglian', branch: 'military', tier: 2, name: '精练', cost: 45, requires: 'qiangnu', desc: '我军部队所受伤害 -8%' },
  pili: { id: 'pili', branch: 'military', tier: 3, name: '霹雳车', cost: 80, requires: 'jinglian', desc: '冲车和投石车费用减半' },
  chihou: { id: 'chihou', branch: 'strategy', tier: 1, name: '斥候', cost: 20, requires: null, desc: '月移动力 +1（总额上限为兵种基础的 1.5 倍）' },
  bingfa: { id: 'bingfa', branch: 'strategy', tier: 2, name: '兵法', cost: 45, requires: 'chihou', desc: '火计/离间/扰乱成功率+10%' },
  yingzhai: { id: 'yingzhai', branch: 'strategy', tier: 3, name: '营寨', cost: 80, requires: 'bingfa', desc: '修筑设施费用 -40%' },
  shisi: { id: 'shisi', branch: 'finance', tier: 1, name: '市肆', cost: 20, requires: null, desc: '每城每月金钱 +5' },
  changping: { id: 'changping', branch: 'finance', tier: 2, name: '常平仓', cost: 45, requires: 'shisi', desc: '每城每月粮草 +25' },
  taixue: { id: 'taixue', branch: 'finance', tier: 3, name: '太学', cost: 80, requires: 'changping', desc: '每月技巧 +3' },
  changqiang: { id: 'changqiang', branch: 'arms', tier: 1, name: '长枪', cost: 20, requires: null, desc: '枪兵对部队伤害 +10%' },
  daji: { id: 'daji', branch: 'arms', tier: 2, name: '大戟', cost: 45, requires: 'changqiang', desc: '戟兵对部队伤害 +10%' },
  tuqi: { id: 'tuqi', branch: 'arms', tier: 3, name: '突骑', cost: 80, requires: 'daji', desc: '骑兵对部队伤害 +10%' },
  canglin: { id: 'canglin', branch: 'logistics', tier: 1, name: '仓廪', cost: 20, requires: null, desc: '据点驻兵耗粮 -10%' },
  zhuanyun: { id: 'zhuanyun', branch: 'logistics', tier: 2, name: '转运', cost: 45, requires: 'canglin', desc: '出征部队耗粮 -15%' },
  laojun: { id: 'laojun', branch: 'logistics', tier: 3, name: '劳军', cost: 80, requires: 'zhuanyun', desc: '足粮部队每月士气 +3' },
};

/** 势力是否已研发某科技；AI 势力不参与科技树 */
export const hasTech = (s: TacticalState, faction: string, id: TechId): boolean => faction === s.game.playerFaction && s.realm.techs.includes(id);

/** 行动力上限：基础 3，每座己城 +1，尚书台 +2，封顶 12 */
export const apMax = (s: TacticalState): number => {
  const cities = factionCities(s.game, s.game.playerFaction).filter(c => c.kind === 'city').length;
  return Math.min(12, 3 + cities + (hasTech(s, s.game.playerFaction, 'shangshu') ? 2 : 0));
};

/** 每月技巧值收入：每座己城 3 点，军师智力每 20 点加 1，太学加 3 */
export const skillIncome = (s: TacticalState): number => {
  const cities = factionCities(s.game, s.game.playerFaction).filter(c => c.kind === 'city').length;
  const advisor = factionAdvisor(s.game, s.game.playerFaction);
  return cities * 3 + Math.floor((advisor?.int ?? 0) / 20) + (s.realm.techs.includes('taixue') ? 3 : 0);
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

/** 修筑开工总费用，营寨 -40% */
export const buildCost = (s: TacticalState, faction: string, base: number): number => Math.round(base * (hasTech(s, faction, 'yingzhai') ? .6 : 1));
