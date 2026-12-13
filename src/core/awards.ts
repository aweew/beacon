import { GameState } from './types';
import { logLine } from './engine';
import { fmtNum } from './format';

/** 主公威望称号阶梯：威望累计解锁，晋封时各城得恩赏钱 */
export const PRESTIGE_TITLES: { at: number; name: string }[] = [
  { at: 0, name: '乱世义兵' },
  { at: 120, name: '州牧' },
  { at: 320, name: '亭侯' },
  { at: 650, name: '衡骑将军' },
  { at: 1100, name: '车骑大将军' },
  { at: 1800, name: '公' },
  { at: 2800, name: '大王' },
];

export function prestigeTitleOf(s: GameState): string {
  let name = PRESTIGE_TITLES[0].name;
  for (const t of PRESTIGE_TITLES) if (s.prestige >= t.at) name = t.name;
  return name;
}

/** 下一称号（已至最高 → null） */
export function nextPrestigeTitle(s: GameState): { at: number; name: string } | null {
  for (const t of PRESTIGE_TITLES) if (s.prestige < t.at) return t;
  return null;
}

/**
 * 加威望；返回晋封信息（新称号与该阶恩赏钱/城）。
 * 晋封时各城池得恩赏钱，日志记一笔。
 */
export function addPrestige(s: GameState, n: number): { upTo: string | null; rewardGold: number } {
  const beforeIdx = PRESTIGE_TITLES.reduce((acc, t, i) => (s.prestige >= t.at ? i : acc), 0);
  s.prestige += n;
  const afterIdx = PRESTIGE_TITLES.reduce((acc, t, i) => (s.prestige >= t.at ? i : acc), 0);
  if (afterIdx <= beforeIdx) return { upTo: null, rewardGold: 0 };
  const rewardGold = 200 + afterIdx * 150;
  for (const c of Object.values(s.cities)) {
    if (c.owner === s.playerFaction && c.kind === 'city') c.gold += rewardGold;
  }
  const upTo = PRESTIGE_TITLES[afterIdx].name;
  logLine(s, 'event', `主公威望${afterIdx - beforeIdx > 1 ? '连' : ''}晋 ${upTo}，普天同庆，诸城得钱 ${fmtNum(rewardGold)}。`);
  return { upTo, rewardGold };
}

/** 功业（成就）定义：check 为真即达成；reward 为达成时即时恩赏 */
export interface AwardDef {
  id: string;
  name: string;
  desc: string;
  icon: string; // 钤印一字
  check: (s: GameState) => boolean;
  progress?: (s: GameState) => { cur: number; max: number };
  rewardPrestige: number;
}

const cityCount = (s: GameState): number =>
  Object.values(s.cities).filter((c) => c.kind === 'city' && c.owner === s.playerFaction).length;

const goldTotal = (s: GameState): number =>
  Object.values(s.cities).reduce((t, c) => (c.owner === s.playerFaction ? t + c.gold : t), 0);

export const AWARDS: AwardDef[] = [
  {
    id: 'strong_fields', name: '屯田积粟', icon: '粟', rewardPrestige: 35,
    desc: '将任一己方城池农业提升至500',
    check: (s) => Object.values(s.cities).some((c) => c.kind === 'city' && c.owner === s.playerFaction && c.agriculture >= 500),
    progress: (s) => ({ cur: Math.min(500, Math.max(0, ...Object.values(s.cities).filter((c) => c.kind === 'city' && c.owner === s.playerFaction).map((c) => c.agriculture))), max: 500 }),
  },
  {
    id: 'strong_walls', name: '固若金汤', icon: '垣', rewardPrestige: 35,
    desc: '将任一己方城池城防提升至200',
    check: (s) => Object.values(s.cities).some((c) => c.kind === 'city' && c.owner === s.playerFaction && c.defense >= 200),
    progress: (s) => ({ cur: Math.min(200, Math.max(0, ...Object.values(s.cities).filter((c) => c.kind === 'city' && c.owner === s.playerFaction).map((c) => c.defense))), max: 200 }),
  },
  {
    id: 'first_battle', name: '初阵', icon: '戰', rewardPrestige: 20,
    desc: '首次出城作战',
    check: (s) => s.stats.battles >= 1,
  },
  {
    id: 'first_city', name: '首克', icon: '克', rewardPrestige: 30,
    desc: '攻克第一座城池',
    check: (s) => s.stats.captures >= 1,
  },
  {
    id: 'five_cities', name: '坐拥五城', icon: '城', rewardPrestige: 60,
    desc: '同时拥有五座城池',
    check: (s) => cityCount(s) >= 5,
    progress: (s) => ({ cur: Math.min(5, cityCount(s)), max: 5 }),
  },
  {
    id: 'hundred_battles', name: '百战身经', icon: '百', rewardPrestige: 80,
    desc: '累计发起二十场进攻',
    check: (s) => s.stats.battles >= 20,
    progress: (s) => ({ cur: Math.min(20, s.stats.battles), max: 20 }),
  },
  {
    id: 'duel_three', name: '阵前斗将', icon: '陣', rewardPrestige: 40,
    desc: '单挑三度取胜',
    check: (s) => s.stats.duelWins >= 3,
    progress: (s) => ({ cur: Math.min(3, s.stats.duelWins), max: 3 }),
  },
  {
    id: 'duel_kill', name: '斩将搴旗', icon: '斬', rewardPrestige: 40,
    desc: '单挑阵斩敌将',
    check: (s) => s.stats.duelKills >= 1,
  },
  {
    id: 'recruit_one', name: '求贤', icon: '賢', rewardPrestige: 25,
    desc: '访贤登用第一位贤才',
    check: (s) => s.stats.recruits >= 1,
  },
  {
    id: 'recruit_five', name: '人才济济', icon: '士', rewardPrestige: 60,
    desc: '登用或说降五位人才',
    check: (s) => s.stats.recruits + s.stats.surrenders >= 5,
    progress: (s) => ({ cur: Math.min(5, s.stats.recruits + s.stats.surrenders), max: 5 }),
  },
  {
    id: 'surrender_one', name: '说降', icon: '舌', rewardPrestige: 30,
    desc: '劝降俘虏归顺',
    check: (s) => s.stats.surrenders >= 1,
  },
  {
    id: 'treasure_one', name: '掘藏', icon: '寶', rewardPrestige: 30,
    desc: '寻宝出土第一件宝物',
    check: (s) => s.stats.treasures >= 1,
  },
  {
    id: 'treasure_legend', name: '绝世之宝', icon: '絕', rewardPrestige: 80,
    desc: '出土一件绝世宝物',
    check: (s) => s.stats.legendTreasures >= 1,
  },
  {
    id: 'wealth_gold', name: '粟腐钱贯', icon: '金', rewardPrestige: 50,
    desc: '府库总金达一万',
    check: (s) => goldTotal(s) >= 10000,
    progress: (s) => ({ cur: Math.min(10000, goldTotal(s)), max: 10000 }),
  },
  {
    id: 'unity', name: '天下已定', icon: '鼎', rewardPrestige: 200,
    desc: '扫平群雄，一统山河',
    check: (s) => s.winner === s.playerFaction,
  },
];

/** 返回本局新达成的功业（调用方负责记录已达成集合） */
export function newAwards(s: GameState, unlocked: Set<string>): AwardDef[] {
  return AWARDS.filter((a) => !unlocked.has(a.id) && a.check(s));
}
