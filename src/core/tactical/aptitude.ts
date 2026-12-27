import { equippedTreasure } from '../engine';
import { aptitudesOf, type AptitudeGrade } from '../general-profile';
import type { General } from '../types';
import type { Army, TacticalState, Weapon } from './types';

/** 取随军三席中当前兵装的最高适性，冲车和投石车共用器械适性 */
export const weaponAptitude = (team: General | General[], weapon: Weapon): AptitudeGrade | null => {
  if (weapon === 'supply') return null;
  const type = weapon === 'ram' || weapon === 'catapult' ? 'siege' : weapon;
  if (!Array.isArray(team)) return aptitudesOf(team)[type];
  const grades = team.map(g => aptitudesOf(g)[type]);
  return (['S', 'A', 'B', 'C'] as const).find(grade => grades.includes(grade)) ?? null;
};

export interface MarchGrades { land: AptitudeGrade; water: AptitudeGrade }

/** 随军武将中是否有人佩着涉水宝物（的卢之类） */
export const hasWadeTreasure = (s: TacticalState, a: Army): boolean =>
  a.officers.some(id => equippedTreasure(s.game, s.game.generals[id])?.wade);

/** 每次寻路只取一次全队兵装与水军适性 */
export const marchGrades = (s: TacticalState, a: Army): MarchGrades => {
  const team = a.officers.map(id => s.game.generals[id]).filter(Boolean);
  let water = weaponAptitude(team, 'ship') ?? 'C';
  // 涉水宝物：随军佩之者水军适性至少为 A，陆军亦可涉江河
  if (team.some(g => equippedTreasure(s.game, g)?.wade) && water !== 'S' && water !== 'A') water = 'A';
  const warriors = team.slice(0, 2);
  if (a.weapon === 'ship' && warriors.some(g => g.skills.includes('zhouzhan'))) water = 'S';
  const mountain = warriors.some(g => g.skills.includes('shanxing'));
  return { land: mountain ? 'S' : weaponAptitude(team, a.weapon) ?? 'C', water };
};
