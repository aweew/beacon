import { equippedTreasure } from '../engine';
import { hasTech } from './tech';
import { inEnemyZone, reachable, hexKey, type Reach } from './grid';
import { WEAPONS, type Army, type ArmyAction, type TacticalState, type Weapon } from './types';

export type MarchMode = 'normal' | 'march' | 'rush';
export const MARCH_NAMES = { normal: '普通移动', march: '长途行军', rush: '急行军' };
/** 当前有效模式，兼容旧档与测试场景 */
export const marchMode = (a: Army): MarchMode => a.marchMode ?? 'normal';
/** 按兵种基础的 1.5 倍封顶加成，冬季只折减恢复总额 */
export const armyMp = (s: TacticalState, faction: string, weapon: Weapon, officers: string[] = []): number => {
  const base = WEAPONS[weapon].mp;
  const horse = Math.max(0, ...officers.map(id => s.game.generals[id] ? equippedTreasure(s.game, s.game.generals[id])?.move ?? 0 : 0));
  const bonus = Number(hasTech(s, faction, 'chihou')) + Number(officers.some(id => s.game.generals[id]?.skills.includes('jixing'))) + horse;
  const total = Math.min(Math.floor(base * 1.5), base + bonus);
  return [11, 12, 1, 2].includes(s.game.month) ? Math.max(1, Math.floor(total * .85)) : total;
};
/** 与月结共用军粮公式，行军不另收粮食 */
export const monthlyArmyFood = (s: TacticalState, a: Pick<Army, 'faction' | 'troops' | 'weapon' | 'officers'>): number =>
  Math.ceil((hasTech(s, a.faction, 'zhuanyun') ? .85 : 1) * a.troops / 100 * (a.weapon === 'horse' ? 1.3 : 1)
    * (a.officers.some(id => s.game.generals[id]?.skills.includes('jieliang')) ? .9 : 1));
/** 新开模式使用本轮正常额度计算，续走只用剩余 MP */
export const marchBudget = (s: TacticalState, a: Army, mode: MarchMode): number =>
  mode === marchMode(a) ? a.mp : Math.floor(armyMp(s, a.faction, a.weapon, a.officers) * (mode === 'rush' ? 2 : mode === 'march' ? 1.5 : 1));
/** 行军起步条件；模式已锁定时不重复检查或收费 */
export const marchError = (s: TacticalState, a: Army, mode: MarchMode): string | null => {
  if (!a.ap) return '本月已行动';
  if (marchMode(a) === mode) return a.mp > 0 ? null : '移动力已用完';
  if (marchMode(a) !== 'normal') return `${MARCH_NAMES[marchMode(a)]}中，不能切换模式或主动攻击`;
  if (mode === 'normal') return null;
  if (a.moved) return '本轮已经移动，不能改用行军';
  if (a.morale <= 0 || a.disrupted) return '溃退或受扰乱时不能行军';
  if (a.food < monthlyArmyFood(s, a)) return '携粮不足下次月结，不能行军';
  if (inEnemyZone(s, a, a)) return '已在敌控制区，不能发动行军';
  if (mode === 'rush') {
    if (['ram', 'catapult', 'supply'].includes(a.weapon)) return '器械和辎重不能急行军';
    if (a.energy < 20 || a.morale < 50) return '急行军需要至少 20 气力、50 士气';
  }
  return null;
};
/** 起步或续走预览共享同一寻路器，不修改真实部队 */
export const marchReachable = (s: TacticalState, a: Army, mode: MarchMode): Map<string, Reach> => {
  if (marchError(s, a, mode)) return new Map();
  const mp = marchBudget(s, a, mode);
  return reachable(s, { ...a, marchMode: mode, mp }, mp);
};
/** 普通移动及两种行军使用同一动画和逐步扣点流程 */
export const isMovementAction = (action: ArmyAction): action is 'move' | 'march' | 'rush' => ['move', 'march', 'rush'].includes(action);
/** 命令名映射到显式移动模式 */
export const movementMode = (a: Army, action: ArmyAction): MarchMode => action === 'march' || action === 'rush' ? action : marchMode(a);
/** 当前路线目的地是否已到达 */
export const arrived = (a: Army): boolean => !!a.destination && hexKey(a.destination) === hexKey(a);
