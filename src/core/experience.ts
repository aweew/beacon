import type { AptitudeGrade, AptitudeType } from './general-profile';
import type { General, TroopMix } from './types';
import { apportionMix } from './units';

export const monthlyExperienceCap = 1000;
const statCost = 6000;
const trainingCosts = { C: 8000, B: 14000, A: 22000, S: 0 };
const nextGrade = { C: 'B', B: 'A', A: 'S' } as const;
const stats = ['lead', 'war', 'int'] as const;

export interface CombatExperience {
  month: number;
  earned: number;
  training: Partial<Record<AptitudeType, number>>;
}

/** 以初始适性为起点，逐档扣除所需熟练度，保留跨档余量 */
export const trainingProgress = (base: AptitudeGrade, points: number) => {
  let grade = base;
  while (grade !== 'S' && points >= trainingCosts[grade]) {
    points -= trainingCosts[grade];
    grade = nextGrade[grade];
  }
  return { grade, points, cost: trainingCosts[grade], next: grade === 'S' ? null : nextGrade[grade] };
};

/** 从六项熟练度合计推导成长，轮流提高统武智，跳过已满属性 */
export const experienceProgress = (g: General) => {
  const total = Object.values(g.experience?.training ?? {}).reduce((sum, n) => sum + n, 0);
  const bonus = { lead: 0, war: 0, int: 0 };
  let remaining = total;
  for (let round = 0; round < 5; round++) {
    for (const key of stats) {
      if (g[key] + bonus[key] >= 100) continue;
      if (remaining < statCost) return { total, bonus, next: key, needed: statCost - remaining };
      bonus[key]++;
      remaining -= statCost;
    }
  }
  return { total, bonus, next: null, needed: 0 };
};

/** 同月所有战斗和兵种共享限额，经典混编按兵力分摊，步兵均分枪戟 */
export const earnExperience = (g: General, month: number, amount: number, troops: AptitudeType | TroopMix): void => {
  if (amount <= 0 || g.dead) return;
  const xp = g.experience ??= { month, earned: 0, training: {} };
  if (xp.month !== month) {
    xp.month = month;
    xp.earned = 0;
  }
  const gain = Math.min(amount, monthlyExperienceCap - xp.earned);
  if (!gain) return;
  /** 只保存实际使用的兵种 */
  const add = (type: AptitudeType, value: number): void => {
    if (value) xp.training[type] = (xp.training[type] ?? 0) + value;
  };
  if (typeof troops === 'string') add(troops, gain);
  else {
    const mix = apportionMix(gain, troops);
    add('horse', mix.cav);
    add('bow', mix.arc);
    add('ship', mix.nav);
    add('spear', Math.ceil(mix.inf / 2));
    add('halberd', Math.floor(mix.inf / 2));
  }
  xp.earned += gain;
};
