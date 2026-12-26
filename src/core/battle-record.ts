import type { General } from './types';

const pointsPerLevel = 5;
const tierByLevel = [0, 1, 2, 2, 3] as const;
export const veteranUnlockPoints = pointsPerLevel * (tierByLevel.length - 1);

/** 战绩只保存原始计数，旧档没有记录时从零开始 */
export const battleProgress = (g: General) => {
  const { battles = 0, victories = 0, captures = 0 } = g.battleRecord ?? {};
  const points = battles + victories * 2 + captures * 5;
  const level = Math.min(tierByLevel.length, 1 + Math.floor(points / pointsPerLevel));
  const tier = tierByLevel[level - 1];
  return { battles, victories, captures, points, level, tier, percent: tier * 2 };
};

/** 同一编组只取最高百战加成 */
export const veteranBonus = (members: General[]): number =>
  Math.max(0, ...members.map(g => battleProgress(g).percent)) / 100;

/** 在战斗结束后记功，避免同一次攻击的多个目标获得不同倍率 */
export const creditBattle = (members: General[], { battles, victories = 0, captures = 0 }: { battles: number; victories?: number; captures?: number }): void => {
  for (const g of members) {
    const record = g.battleRecord ??= { battles: 0, victories: 0, captures: 0 };
    record.battles += battles;
    record.victories += victories;
    record.captures += captures;
  }
};
