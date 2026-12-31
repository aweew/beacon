import { cityGenerals, effStats } from '../engine';
import { hasDebuted } from '../general-origins';
import type { City } from '../types';
import { isCityBesieged } from './grid';
import { weaponCost } from './tech';
import type { Arsenal, Equipment, ProductionOrder, TacticalState, Weapon } from './types';

/** 普通兵装按人配给，器械按队配给；辎重使用民用车辆，不占兵装 */
export const EQUIPMENT: Record<Equipment, { name: string; unit: string; batch: number; cost: number }> = {
  spear: { name: '枪', unit: '杆', batch: 1000, cost: 50 },
  halberd: { name: '戟', unit: '杆', batch: 1000, cost: 50 },
  bow: { name: '弩', unit: '张', batch: 1000, cost: 60 },
  horse: { name: '军马', unit: '匹', batch: 1000, cost: 100 },
  ram: { name: '冲车', unit: '台', batch: 1, cost: 180 },
  catapult: { name: '投石车', unit: '台', batch: 1, cost: 250 },
  ship: { name: '舟具', unit: '套', batch: 1000, cost: 80 },
};
export const EQUIPMENT_IDS = Object.keys(EQUIPMENT) as Equipment[];

/** 江河、沿海城市与港口可以制造舟具 */
export const canProduceShips = (c: City): boolean => c.kind === 'port' || c.terrain === 'river' || c.terrain === 'sea';

/** 城市选址对应军工优势，统一用于产量和界面说明 */
export const productionSpecialty = (c: City): Equipment[] => c.terrain === 'grass' ? ['horse']
  : ['hill', 'mountain'].includes(c.terrain) ? ['spear', 'halberd']
  : c.terrain === 'forest' ? ['bow'] : canProduceShips(c) ? ['ship'] : [];

/** 新局与旧档按原兵源发放一次库存；不包含已出征部队携带的兵装 */
export const initialArsenal = (c: City): Arsenal => ({ stock: {
  spear: Math.max(c.mix.inf, Math.min(c.garrison, 3000)),
  halberd: c.mix.inf,
  bow: Math.max(c.mix.arc, Math.min(c.garrison, 3000)),
  horse: Math.max(c.mix.cav, Math.min(c.garrison, 3000)),
  ram: c.kind === 'city' && c.garrison > 0 ? 1 : 0,
  catapult: c.kind === 'city' && c.garrison > 0 ? 1 : 0,
  ship: Math.max(c.mix.nav, canProduceShips(c) ? Math.min(c.garrison, 3000) : 0),
} });

/** 可督造将领须在城、已登场且本月未行动 */
export const productionOfficers = (s: TacticalState, cityId: string) => cityGenerals(s.game, cityId)
  .filter(g => g.faction === s.game.cities[cityId].owner && !g.acted && hasDebuted(s.game, g)
    && !Object.values(s.armies).some(a => a.officers.includes(g.id)))
  .sort((a, b) => effStats(s.game, b).pol - effStats(s.game, a).pol);

/** 当月产能由政治、城市专长及围城状态决定；整批下单 */
export const productionCapacity = (s: TacticalState, cityId: string, generalId: string, weapon: Equipment): number => {
  const c = s.game.cities[cityId], g = s.game.generals[generalId];
  if (!c || !g || !Object.hasOwn(EQUIPMENT, weapon)) return 0;
  const batches = EQUIPMENT[weapon].batch === 1 ? 1 : 2 + Math.floor(effStats(s.game, g).pol / 25);
  const bonus = productionSpecialty(c).includes(weapon) ? 1 : 0;
  return Math.min(10000, Math.max(1, Math.floor((batches + bonus) * (isCityBesieged(s, cityId) ? .5 : 1))) * EQUIPMENT[weapon].batch);
};

/** 霹雳车科技只折扣攻城器械，普通兵装按批次收费 */
export const productionCost = (s: TacticalState, faction: string, weapon: Equipment, amount: number): number => {
  const def = EQUIPMENT[weapon];
  return amount / def.batch * (def.batch === 1 ? weaponCost(s, faction, def.cost) : def.cost);
};

/** 生产权限、整批数量、武将、单城队列与资金校验；不修改状态 */
export const productionError = (s: TacticalState, cityId: string, generalId: string, weapon: Equipment, amount: number, actor: string): string | null => {
  const c = s.game.cities[cityId];
  if (!c || c.owner !== actor) return '只能在己方据点生产';
  if (!Object.hasOwn(EQUIPMENT, weapon)) return '兵装种类无效';
  if (c.kind !== 'city' && !(c.kind === 'port' && weapon === 'ship')) return '城市可生产兵装，港口只能生产舟具';
  if (weapon === 'ship' && !canProduceShips(c)) return '舟具须在江河城市或港口生产';
  if (s.arsenals[cityId].order) return '本城已有生产订单，月末入库后可继续';
  if (!productionOfficers(s, cityId).some(g => g.id === generalId)) return '请选择本城未行动的武将督造';
  const def = EQUIPMENT[weapon];
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount % def.batch || amount > productionCapacity(s, cityId, generalId, weapon)) return `生产数量须为 ${def.batch} 的整数倍，且不超过本月产能`;
  if (!Number.isSafeInteger(s.arsenals[cityId].stock[weapon] + amount)) return '兵装库存已达上限';
  const cost = productionCost(s, actor, weapon, amount);
  return c.gold < cost ? `生产需要 ${cost} 金` : null;
};

/** 兵装所能配备的兵员数；统一兵员不再检查旧兵种构成 */
export const equippedTroopLimit = (s: TacticalState, cityId: string, weapon: Weapon): number => {
  const c = s.game.cities[cityId];
  if (weapon === 'supply') return c.garrison;
  const stock = s.arsenals[cityId].stock[weapon];
  return Math.min(c.garrison, EQUIPMENT[weapon].batch === 1 ? stock > 0 ? c.garrison : 0 : stock);
};

/** 出征扣库及回城返库共用配给口径：存活器械一台，其他兵装等于剩余人数 */
export const equipmentNeeded = (weapon: Weapon, troops: number): number => weapon === 'supply' ? 0
  : EQUIPMENT[weapon].batch === 1 ? Number(troops > 0) : troops;

/** 月末完成订单；失去据点的订单作废，不向新城主发货 */
export const finishProduction = (s: TacticalState): void => {
  for (const [cityId, arsenal] of Object.entries(s.arsenals)) {
    const order = arsenal.order;
    if (!order) continue;
    if (s.game.cities[cityId].owner !== order.faction) { delete arsenal.order; continue; }
    if (order.due > s.turn) continue;
    arsenal.stock[order.weapon] += order.amount;
    if (order.faction === s.game.playerFaction) s.messages.push(`${s.game.cities[cityId].name}兵装入库：${EQUIPMENT[order.weapon].name} ${order.amount}${EQUIPMENT[order.weapon].unit}`);
    delete arsenal.order;
  }
};

/** 旧档仅在整个兵装系统缺失时迁移；新格式缺城、负库存或坏订单拒绝加载 */
export const restoreArsenals = (s: TacticalState): void => {
  if (s.equipmentVersion === undefined && s.arsenals === undefined) {
    s.arsenals = Object.fromEntries(Object.values(s.game.cities).map(c => [c.id, initialArsenal(c)]));
    s.equipmentVersion = 1;
    s.messages.push('兵装迁移：驻军已合并使用，按原兵源补发基础库存；野外部队保留随军兵装。');
  }
  if (s.equipmentVersion !== 1 || !s.arsenals || typeof s.arsenals !== 'object' || Array.isArray(s.arsenals)
    || Object.keys(s.arsenals).length !== Object.keys(s.game.cities).length) throw new Error('兵装仓库无效');
  for (const c of Object.values(s.game.cities)) {
    const arsenal = s.arsenals[c.id];
    if (!arsenal || !arsenal.stock || Object.keys(arsenal.stock).length !== EQUIPMENT_IDS.length
      || EQUIPMENT_IDS.some(id => !Number.isSafeInteger(arsenal.stock[id]) || arsenal.stock[id] < 0)) throw new Error('兵装库存无效');
    const o: ProductionOrder | undefined = arsenal.order;
    if (o !== undefined && (!o || !Object.hasOwn(EQUIPMENT, o.weapon) || !Number.isSafeInteger(o.amount) || o.amount <= 0
      || o.amount % EQUIPMENT[o.weapon].batch || o.amount > (EQUIPMENT[o.weapon].batch === 1 ? 1 : 10000)
      || !Number.isSafeInteger(arsenal.stock[o.weapon] + o.amount)
      || !Number.isSafeInteger(o.due) || o.due !== s.turn + 1 || o.faction !== c.owner
      || !s.game.factions[o.faction] || !s.game.generals[o.generalId]
      || c.kind !== 'city' && !(c.kind === 'port' && o.weapon === 'ship')
      || o.weapon === 'ship' && !canProduceShips(c))) throw new Error('兵装生产订单无效');
  }
};
