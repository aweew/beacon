import { marchMode } from './mobility';
export { armyMp } from './mobility';
import { hasDebuted } from '../general-origins';
import { earnExperience } from '../experience';
import { creditBattle, veteranBonus } from '../battle-record';
import { addMerit, cityGenerals, effStats, equippedTreasure } from '../engine';
import { canStopAt, DIRECTIONS, armyAt, distance, facilityAt, hexKey, lineOfSight, neighbors, terrainCost } from './grid';
import { FACILITIES, WEAPONS, isFacilityComplete, type Army, type Hex, type TacticalState, type Weapon } from './types';
import { hasTech, type TechId } from './tech';

const weaponTraining: Partial<Record<Weapon, TechId>> = {
  bow: 'qiangnu', spear: 'changqiang', halberd: 'daji', horse: 'tuqi',
};

/** 当前部队名称 */
export const armyName = (s: TacticalState, a: Army): string => `${s.game.generals[a.officers[0]]?.name ?? '守军'}队`;
/** 按席位判断特技，不复用旧战力乘数 */
export const hasSkill = (s: TacticalState, a: Pick<Army, 'officers'>, id: string, seat: 'war' | 'advisor' | 'all' = 'war'): boolean => (seat === 'advisor' ? a.officers.slice(2, 3) : seat === 'all' ? a.officers : a.officers.slice(0, 2)).some(g => s.game.generals[g]?.skills.includes(id));
/** 协谋只借相邻友军军师本人掌握的主动计略，不转借其他特技或连锁传递 */
export const knowsStrategy = (s: TacticalState, a: Army, id: 'huoji' | 'lijian' | 'qimou'): boolean =>
  hasSkill(s, a, id, 'advisor') || (hasSkill(s, a, 'xiemou', 'advisor') && Object.values(s.armies).some(ally =>
    ally.faction === a.faction && ally.morale > 0 && !ally.disrupted && distance(a, ally) === 1 && hasSkill(s, ally, id, 'advisor')));

/** 只有已登场的本方驻将提供守城效果，出征、被俘和阵亡者不计 */
export const hasDefender = (s: TacticalState, cityId: string, skill: 'gushou' | 'xiangyong'): boolean =>
  cityGenerals(s.game, cityId).some(g => g.faction === s.game.cities[cityId].owner && hasDebuted(s.game, g) && g.skills.includes(skill));

/** 固守只消除战法对城墙的额外破坏，设施不受影响 */
const siegeHit = (s: TacticalState, a: Army, at: Hex, tactic: boolean) => {
  const cityId = s.tiles[hexKey(at)]?.cityId;
  const guarded = !!(tactic && cityId && !facilityAt(s, at) && s.game.cities[cityId].defense > 0 && hasDefender(s, cityId, 'gushou'));
  const amount = Math.max(1, Math.round(WEAPONS[a.weapon].wall * Math.sqrt(a.troops / 3000) * (tactic && !guarded ? 1.5 : 1)));
  return { amount, guarded };
};

/** 出征前只有军官名单、尚无 Army 时的席位无关判断 */
export const hasOfficerSkill = (s: TacticalState, officers: string[], id: string): boolean => officers.some(g => s.game.generals[g]?.skills.includes(id));
/** 有效统武，军师不拖低战将属性 */
export const combatStats = (s: TacticalState, a: Army) => {
  const members = a.officers.map(id => s.game.generals[id]);
  const leader = effStats(s.game, members[0]);
  const deputy = members[1] ? effStats(s.game, members[1]) : leader;
  return { lead: leader.lead * .8 + deputy.lead * .2, war: Math.max(leader.war, deputy.war), int: members[2] ? effStats(s.game, members[2]).int : Math.max(...members.map(g => effStats(s.game, g).int)) };
};
/** 夹击只取一次 */
export const isFlanked = (s: TacticalState, a: Army, b: Army): boolean =>
  !hasSkill(s, b, 'jianbi') && !Object.values(s.armies).some(ally =>
    ally.faction === b.faction && ally.morale > 0 && distance(ally, b) === 1 && hasSkill(s, ally, 'huwei'))
  && Object.values(s.armies).some(ally => ally.id !== a.id && ally.faction === a.faction && ally.morale > 0 && distance(ally, b) === 1 && distance(ally, a) >= 2);
/** 战法按实际命中对象限用，设施上有部队时优先命中部队。 */
export const tacticTargetError = (weapon: Weapon, hasArmy: boolean): string | null => {
  if (weapon === 'ram') return hasArmy ? '破门只能对城防或设施使用' : null;
  if (weapon === 'catapult' || hasArmy) return null;
  return `${WEAPONS[weapon].tactic}只能对敌方部队使用`;
};
/** 随军武将佩宝中某加成的最大值（名马移动、良弓射程等） */
const treasureFieldMax = (s: TacticalState, officers: string[], field: 'move' | 'range'): number => {
  let best = 0;
  for (const id of officers) {
    const g = s.game.generals[id];
    const v = g ? equippedTreasure(s.game, g)?.[field] ?? 0 : 0;
    if (v > best) best = v;
  }
  return best;
};
/** 部队实际射程：弩兵随军佩良弓类宝物时射程 +N，其余兵种不变 */
export const armyRange = (s: TacticalState, a: Army): number => WEAPONS[a.weapon].max + (a.weapon === 'bow' ? treasureFieldMax(s, a.officers, 'range') : 0);
/** 可攻击的地格范围，包含空格；复用实际射程、行动状态与地形遮挡规则 */
export const inAttackRange = (s: TacticalState, a: Army, at: Hex, tactic = false): boolean => {
  const def = WEAPONS[a.weapon], d = distance(a, at);
  if (!def.attack || !a.ap || a.morale <= 0 || marchMode(a) !== 'normal') return false;
  if (d < def.min && !(a.weapon === 'bow' && d === 1 && !tactic)) return false;
  if (d > armyRange(s, a) || d < 1 || (!lineOfSight(s, a, at) && !(a.weapon === 'bow' && hasSkill(s, a, 'chuanyang')))) return false;
  return true;
};
/** 射程内存在可攻击的敌方目标，弩兵贴身仍可弱近战 */
export const canAttack = (s: TacticalState, a: Army, at: Hex, tactic = false): boolean => {
  if (!inAttackRange(s, a, at, tactic)) return false;
  const enemy = armyAt(s, at), facility = facilityAt(s, at), cityId = s.tiles[hexKey(at)]?.cityId;
  if (tactic && tacticTargetError(a.weapon, !!enemy)) return false;
  // 结算优先命中部队，再命中设施；不能借下层敌对目标绕过上层友军保护
  if (enemy) return enemy.faction !== a.faction;
  if (facility) return facility.faction !== a.faction;
  return !!cityId && s.game.cities[cityId].owner !== a.faction;
};
/** 围攻由选中部队先手，其他能普攻同一目标的己军按部队顺序跟进 */
export const surroundAttackers = (s: TacticalState, leader: Army, at: Hex): Army[] => {
  if (!canAttack(s, leader, at)) return [];
  if (!armyAt(s, at) && !facilityAt(s, at)) {
    const city = s.game.cities[s.tiles[hexKey(at)].cityId!];
    if (!city.defense && !city.garrison && !city.reserve) return [];
  }
  return [leader, ...Object.values(s.armies).filter(a =>
    a.id !== leader.id && a.faction === leader.faction && canAttack(s, a, at))];
};
const CRITICAL_MULTIPLIER = 1.5;

/** 按特技武将的武力判断战法暴击，同次命中最多触发一次
 * @param s 当前战局
 * @param a 进攻部队
 * @param b 实际受击部队
 * @param tactic 是否发动战法
 * @returns 触发暴击的特技名称，未触发时为空
 */
export const tacticCritical = (s: TacticalState, a: Army, b: Army, tactic: boolean): string => {
  if (!tactic) return '';
  const enemyWar = combatStats(s, b).war;
  for (const id of a.officers.slice(0, 2)) {
    const g = s.game.generals[id];
    if (!g || effStats(s.game, g).war <= enemyWar) continue;
    if (g.skills.includes('hengdao')) return '横刀';
    if (['spear', 'halberd'].includes(a.weapon) && g.skills.includes('hezhen')) return '喝阵';
  }
  return '';
};

/** 骑兵助跑至少两格，目标须位于最后移动方向正前方 */
export const hasCharge = (a: Army, b: Hex): boolean => {
  const d = a.charge && DIRECTIONS[a.charge.direction];
  return a.weapon === 'horse' && marchMode(a) === 'normal' && !!a.charge && a.charge.steps >= 2 && !!d && b.q - a.q === d.q && b.r - a.r === d.r;
};
/** 固守只在未溃退且未被扰乱时生效 */
export const isFortified = (a: Army): boolean => !!a.fortified && a.morale > 0 && !a.disrupted;
/** 确定性平均伤害，随机浮动仅由提交命令追加
 * @param s 当前战局
 * @param a 进攻部队
 * @param b 受击部队
 * @param tactic 是否发动战法
 * @param secondary 是否为波及目标，沿用普通伤害基数
 */
export const damage = (s: TacticalState, a: Army, b: Army, tactic = false, secondary = false): number => {
  const atk = combatStats(s, a), def = combatStats(s, b);
  let scale = tactic && !secondary ? a.weapon === 'spear' ? 1.1 : a.weapon === 'halberd' ? .9 : 1.25 : 1;
  if (tacticCritical(s, a, b, tactic)) scale *= CRITICAL_MULTIPLIER;
  if (a.weapon === 'bow' && distance(a, b) === 1) scale *= .2;
  if (b.weapon === 'spear' && a.weapon === 'horse' && tactic && !secondary) scale *= .75;
  if (isFortified(b) && b.weapon === 'halberd') scale *= .85;
  if (tactic && !secondary && hasCharge(a, b)) scale *= 1.2;
  if (distance(a, b) > 1 && s.tiles[hexKey(b)]?.ground === 'forest' && !(a.weapon === 'bow' && hasSkill(s, a, 'chuanyang'))) scale *= .8;
  if (distance(a, b) > 1 && s.tiles[hexKey(a)]?.ground === 'hill') scale *= 1.1;
  if (distance(a, b) === 1 && isFlanked(s, a, b)) scale *= 1.15;
  const bonus = veteranBonus(a.officers.map(id => s.game.generals[id]));
  const training = weaponTraining[a.weapon];
  if (training && hasTech(s, a.faction, training)) scale *= 1.1;
  if (hasTech(s, b.faction, 'jinglian')) scale *= .92;
  const attack = WEAPONS[a.weapon].attack * (.6 + atk.lead / 200 + atk.war / 500);
  const defense = WEAPONS[b.weapon].defense * (.6 + def.lead / 150);
  return Math.max(1, Math.round(600 * Math.sqrt(a.troops / 3000) * attack / defense * (.7 + a.morale / 200) * scale * (1 + Math.min(.25, bonus))));
};
/** 合法位移终点；不推入水、城市、障碍或其他单位 */
export const pushDestination = (s: TacticalState, a: Army, b: Army): Hex | null => {
  if (distance(a, b) !== 1) return null;
  const h = { q: b.q + b.q - a.q, r: b.r + b.r - a.r };
  const tile = s.tiles[hexKey(h)];
  return tile && canStopAt(s, b, h) && Number.isFinite(terrainCost(tile, b)) ? h : null;
};
/** 免疫与识破优先，再判必成；特技不叠加成功率 */
export const strategyChance = (s: TacticalState, a: Army, b: Army, action?: 'disrupt' | 'fire' | 'discord'): number => {
  const delta = combatStats(s, a).int - combatStats(s, b).int;
  if (action) {
    if (hasSkill(s, b, 'mingxin') || (delta <= 0 && hasSkill(s, b, 'liaodi', 'advisor'))) return 0;
    if (action === 'discord' && hasSkill(s, b, 'zhenxin', 'advisor')) return 0;
    if (action === 'disrupt' && (b.immunity > 0 || b.disrupted > 0)) return 0;
    if (action === 'disrupt' && hasSkill(s, a, 'shenji', 'advisor')) return 1;
    if (delta > 0 && hasSkill(s, a, 'guanxing', 'advisor')) return 1;
  }
  const boost = hasTech(s, a.faction, 'bingfa') ? .1 : 0;
  return Math.max(.05, Math.min(.8, Math.max(.2, .55 + delta * .01) + boost));
};

/** 点火与持续燃烧共用火备减伤 */
export const ignitionRate = (s: TacticalState, _a: Army, b: Army): number => hasSkill(s, b, 'huobei', 'advisor') ? .015 : .03;

/** 禁止点燃水面、道路、城池和已有火势的格子 */
export const canIgnite = (s: TacticalState, at: Hex): boolean => {
  const tile = s.tiles[hexKey(at)];
  return !!tile && tile.ground !== 'water' && !tile.cityId && !tile.road && !s.fires[hexKey(at)];
};

/** 赤焰只由命中敌军引燃一圈空地，不递归也不点燃设施 */
export const fireSpread = (s: TacticalState, a: Army, at: Hex): Hex[] => {
  const b = armyAt(s, at);
  if (!b || b.faction === a.faction || !hasSkill(s, a, 'chiyan', 'advisor')) return [];
  return neighbors(at).filter(h => canIgnite(s, h) && !armyAt(s, h) && !facilityAt(s, h));
};

/** 按出手前阵位和兵力一次性判定，预览与结算共享，副目标不再触发连击 */
const attackEffects = (s: TacticalState, a: Army, b: Army, tactic: boolean) => {
  const isMelee = distance(a, b) === 1;
  const isPushTactic = tactic && ['spear', 'horse', 'ship'].includes(a.weapon);
  const canShove = (a.weapon === 'ship' && hasSkill(s, a, 'jinfan'))
    || (a.weapon === 'horse' && s.tiles[hexKey(a)].ground === 'plain' && hasSkill(s, a, 'tieqi'));
  const formed = ['spear', 'halberd'].includes(b.weapon) && hasSkill(s, b, 'buzhen');
  const breaksFormation = formed && isPushTactic && hasSkill(s, a, 'pozhen');
  const holdsGround = b.troops < a.troops && hasSkill(s, b, 'shenshi', 'advisor');
  const anchored = holdsGround || (formed && !breaksFormation);
  const push = (isPushTactic || canShove) && !anchored ? pushDestination(s, a, b) : null;
  const follow = push && tactic && a.weapon === 'horse' && hasSkill(s, a, 'chitu') && !s.fires[hexKey(b)]
    && !s.tiles[hexKey(b)].cityId && !facilityAt(s, b) && Number.isFinite(terrainCost(s.tiles[hexKey(b)], a)) ? { q: b.q, r: b.r } : null;
  const shoreRaid = a.weapon === 'ship' && s.tiles[hexKey(a)].ground === 'water'
    && s.tiles[hexKey(b)].ground !== 'water' && hasSkill(s, a, 'shuixi');
  const seal = shoreRaid ? '水袭' : isPushTactic && !push && hasSkill(s, a, 'menglie') ? '猛烈' : '';
  const ambush = isMelee && ['forest', 'mountain'].includes(s.tiles[hexKey(a)].ground) && hasSkill(s, a, 'fubing');
  const evade = ambush ? '伏兵' : isMelee && a.troops < b.troops && hasSkill(s, a, 'powei') ? '破围' : '';
  const critical = tacticCritical(s, a, b, tactic);
  const volley = !isMelee && a.weapon === 'bow' && hasSkill(s, a, 'liannu');
  const sweep = isMelee && !tactic && hasSkill(s, a, 'wushuang');
  const extraTargets = sweep || volley || (tactic && a.weapon === 'halberd')
    ? neighbors(b).map(h => armyAt(s, h)).filter((x): x is Army => !!x && x.faction !== a.faction
      && (volley ? distance(a, x) >= 2 && canAttack(s, a, x) : distance(a, x) === 1)).slice(0, volley || sweep ? 1 : 2) : [];
  const note = [isFlanked(s, a, b) && isMelee && '夹击', isFortified(b) && '固守', tactic && a.weapon === 'horse' && (hasCharge(a, b) ? '助跑冲锋' : '未形成冲锋'), b.weapon === 'spear' && tactic && a.weapon === 'horse' && '枪阵拦骑', critical && critical + '暴击', seal && seal + '封反击', evade && evade + '避反击', follow && '驰突追位',
    anchored && (isPushTactic || canShove) && (holdsGround ? '审势稳守' : '步阵稳守'),
    breaksFormation && !holdsGround && '破阵', (sweep || volley) && extraTargets.length && (sweep ? '无双横扫' : '连弩波及') + armyName(s, extraTargets[0])].filter(Boolean).join(' · ');
  return { push, follow, seal, evade, critical, isPushTactic, extraTargets, note };
};
/** 攻击预览描述使用实际规则与伤害上下限 */
export const attackPreview = (s: TacticalState, a: Army, at: Hex, tactic = false): string => {
  if (!canAttack(s, a, at, tactic)) {
    const reason = tactic ? tacticTargetError(a.weapon, !!armyAt(s, at)) : null;
    return reason ?? '目标不在合法射程内，或射线被山地遮挡';
  }
  const b = armyAt(s, at);
  if (!b) {
    const { amount: wallDamage, guarded } = siegeHit(s, a, at, tactic);
    const facility = facilityAt(s, at);
    if (facility) return `破坏耐久约 ${Math.min(facility.hp, Math.max(100, wallDamage * 3))}，消耗本月行动${tactic ? '与 20 气力' : ''}`;
    const cityId = s.tiles[hexKey(at)]?.cityId;
    const city = cityId ? s.game.cities[cityId] : undefined;
    if (city && city.defense <= 0) return `城防已破，压制守军约 ${Math.min(city.garrison + city.reserve, Math.round(500 * Math.sqrt(a.troops / 3000)))} 人，消耗本月行动${tactic ? '与 20 气力' : ''}；清空后需邻接部队入驻`;
    return `${guarded ? '固守 · ' : ''}破坏耐久约 ${Math.min(city?.defense ?? wallDamage, wallDamage)}，消耗本月行动${tactic ? '与 20 气力' : ''}`;
  }
  const n = damage(s, a, b, tactic);
  const { push, isPushTactic, seal, evade, note } = attackEffects(s, a, b, tactic);
  const hitsFire = !!push && !!s.fires[hexKey(push)];
  /** 同一军令的目标总伤亡包含主攻击后即时结算的冲撞或火伤 */
  const totalLoss = (factor: number): number => {
    const primary = Math.min(b.troops, Math.round(n * factor));
    const remaining = b.troops - primary;
    const extra = hitsFire ? Math.ceil(remaining * .03 * (hasSkill(s, b, 'huobei', 'advisor') ? .5 : 1))
      : isPushTactic && !push ? Math.ceil(primary * .1) : 0;
    return primary + Math.min(remaining, extra);
  };
  // “可能反击”按最低伤害后的存活与士气判断，不能拿最高伤害的击溃结果作保证
  const minLoss = Math.min(b.troops, Math.round(n * .95));
  const remaining = b.troops - minLoss;
  const morale = b.morale - Math.round(minLoss / b.troops * 40);
  const collision = isPushTactic && !push ? Math.min(remaining, Math.ceil(minLoss * .1)) : 0;
  const counter = !seal && !evade && distance(a, b) === 1 && b.counter && !push && remaining > collision && morale - Math.round(collision / Math.max(1, remaining) * 40) > 0;
  return `预计伤亡 ${totalLoss(.95)}～${totalLoss(1.05)}${distance(a, b) === 1 && isFlanked(s, a, b) ? ' · 夹击 +15%' : ''}${hitsFire ? ' · 含推入火格伤亡' : isPushTactic && !push ? ' · 含受阻冲撞伤亡' : ''}${push ? ' · 推离一格，无近战反击' : counter ? ' · 对方可能反击' : ' · 无反击'}${note ? ' · ' + note : ''}${tactic ? hasSkill(s, a, 'xiaoyong') ? ' · 气力 −20，击溃返还' : ' · 气力 −20' : ''}${hasSkill(s, a, 'fenwei') ? ' · 击溃后封邻敌反击' : ''}`;
};
/** 追加有界军情 */
export const record = (s: TacticalState, text: string, oncePerTurn = false): void => {
  const message = `第 ${s.game.turnCount + 1} 回合 · ${text}`;
  if (oncePerTurn && s.messages.includes(message)) return;
  s.messages.push(message);
  if (s.messages.length > 120) s.messages.splice(0, s.messages.length - 120);
};
/** 只提醒我方目标受袭，同一回合内合并重复射击与攻击 */
export const recordUnderAttack = (s: TacticalState, faction: string | null, target: string): void => {
  if (faction !== s.game.playerFaction) return;
  record(s, `${target}受袭`, true);
};
/** 部队损失立即守恒，撤离将领落到友城；无城则被俘于来源城 */
export const hurt = (s: TacticalState, a: Army, amount: number, captor?: string): number => {
  const loss = Math.min(a.troops, Math.max(0, Math.round(amount)));
  a.morale = Math.max(0, a.morale - Math.round(loss / Math.max(1, a.troops) * 40));
  a.troops -= loss;
  if (a.morale <= 0) { a.fortified = false; delete a.charge; }
  if (a.troops === 0) {
    const city = Object.values(s.game.cities).filter(c => c.owner === a.faction).sort((x, y) => distance(s.cityHex[x.id], a) - distance(s.cityHex[y.id], a))[0];
    const prison = Object.values(s.game.cities).find(c => c.owner === captor);
    for (const id of a.officers) {
      const g = s.game.generals[id];
      g.cityId = city?.id ?? prison?.id ?? null;
      g.captive = !city && !!prison;
      g.acted = true;
      if (g.captive && captor) for (const treasure of Object.values(s.game.treasures)) {
        if (treasure.holder.type === 'held' && treasure.holder.generalId === id) treasure.holder = { type: 'stash', factionId: captor };
      }
    }
    delete s.armies[a.id];
    if (a.faction === s.game.playerFaction || captor === s.game.playerFaction) record(s, `${armyName(s, a)}溃散，武将${city ? `撤往${city.name}` : prison ? '被俘' : '失去驻地'}`);
  }
  return loss;
};
/**
 * 战果归属实际造成伤害的部队，辎重不参与兵种成长
 */
export const earnArmyExperience = (s: TacticalState, a: Army, amount: number): void => {
  if (a.weapon === 'supply') return;
  const type = a.weapon === 'ram' || a.weapon === 'catapult' ? 'siege' : a.weapon;
  for (const id of a.officers) earnExperience(s.game.generals[id], s.game.turnCount, amount, type);
};

/** 每次有效交战全队记功一次，每击溃一队再加两点，沿用战绩的计分口径 */
const creditEngagement = (s: TacticalState, army: Army, victories = 0): void => {
  const members = army.officers.map(id => s.game.generals[id]);
  creditBattle(members, { battles: 1, victories });
  for (const g of members) addMerit(s.game, g, 1 + victories * 2);
};

/** 执行攻击、位移与反击；无需 UI 参与结算 */
export const resolveAttack = (s: TacticalState, a: Army, at: Hex, tactic: boolean): void => {
  if (!canAttack(s, a, at, tactic)) return;
  const isPlayerAttack = a.faction === s.game.playerFaction;
  const b = armyAt(s, at);
  // 连弩要按出手前的行动资格检查副目标射程。
  const effects = b && attackEffects(s, a, b, tactic);
  a.ap = false; a.mp = 0;
  if (tactic) a.energy -= 20;
  if (b && effects) {
    const { push, follow, seal, evade, critical, isPushTactic, extraTargets, note } = effects;
    recordUnderAttack(s, b.faction, armyName(s, b));
    const targets = [b, ...extraTargets];
    const before = targets.reduce((sum, target) => sum + target.troops, 0);
    const loss = hurt(s, b, damage(s, a, b, tactic) * s.game.rng.range(.95, 1.05), a.faction);
    if (isPlayerAttack) record(s, `${armyName(s, a)}${tactic ? WEAPONS[a.weapon].tactic : '攻击'}${armyName(s, b)}${critical ? `（${critical}暴击）` : ''}，伤亡 ${loss}`);
    if (note && (s.armies[b.id] || extraTargets.length) && (isPlayerAttack || b.faction === s.game.playerFaction)) record(s, `${armyName(s, a)}交锋：${note}`);
    if (s.armies[b.id]) {
      if (seal) b.counter = false;
      if (push) {
        b.q = push.q; b.r = push.r; b.fortified = false; delete b.charge;
        if (follow) { Object.assign(a, follow); delete a.charge; }
        if (isPlayerAttack) record(s, `${armyName(s, b)}被推离阵位`);
        if (s.fires[hexKey(push)]) hurt(s, b, Math.ceil(b.troops * ignitionRate(s, a, b)), a.faction);
      } else if (isPushTactic) hurt(s, b, Math.ceil(loss * .1), a.faction);
    }
    for (const other of extraTargets) {
      recordUnderAttack(s, other.faction, armyName(s, other));
      const splashCritical = tacticCritical(s, a, other, tactic);
      hurt(s, other, damage(s, a, other, tactic, true) * .5, a.faction);
      if (splashCritical && (isPlayerAttack || other.faction === s.game.playerFaction)) record(s, `${armyName(s, a)}${splashCritical}暴击${armyName(s, other)}`);
    }
    if (!s.armies[b.id]) {
      if (tactic && hasSkill(s, a, 'xiaoyong')) {
        a.energy += 20;
        record(s, `${armyName(s, a)}骁勇，击溃敌军返还战法气力`);
      }
      if (hasSkill(s, a, 'fenwei')) {
        const foes = Object.values(s.armies).filter(enemy => enemy.faction !== a.faction && enemy.counter && distance(a, enemy) === 1);
        for (const enemy of foes) enemy.counter = false;
        if (foes.length) record(s, `${armyName(s, a)}奋威，邻敌本月无法反击`);
      }
    }
    if (!push && !evade && s.armies[b.id] && b.morale > 0 && b.counter && distance(a, b) === 1) {
      b.counter = false;
      const weak = ['bow', 'ram', 'catapult', 'supply'].includes(b.weapon);
      const back = hurt(s, a, damage(s, b, a) * (weak ? .2 : .5), b.faction);
      earnArmyExperience(s, b, back);
      if (back) creditEngagement(s, b, Number(!a.troops));
      if (isPlayerAttack) record(s, `${armyName(s, b)}反击，${armyName(s, a)}损失 ${back}`);
    }
    earnArmyExperience(s, a, before - targets.reduce((sum, target) => sum + target.troops, 0));
    const victories = targets.filter(target => !target.troops).length;
    creditEngagement(s, a, victories);
  } else {
    const { amount: wallDamage, guarded } = siegeHit(s, a, at, tactic);
    const f = facilityAt(s, at);
    if (f) {
      recordUnderAttack(s, f.faction, FACILITIES[f.kind].name);
      f.hp = Math.max(0, f.hp - Math.max(100, wallDamage * 3));
      if (!f.hp) delete s.facilities[f.id];
      if (isPlayerAttack) record(s, `${armyName(s, a)}攻击设施，耐久余 ${f.hp}`);
    } else {
      const c = s.game.cities[s.tiles[hexKey(at)].cityId!];
      recordUnderAttack(s, c.owner, c.name);
      if (c.defense || c.garrison || c.reserve) creditEngagement(s, a);
      if (c.defense > 0) {
        const actual = Math.min(c.defense, wallDamage);
        c.defense -= actual;
        if (guarded) record(s, `${c.name}固守，挡下战法的额外破坏`);
        earnArmyExperience(s, a, actual * 3);
        if (isPlayerAttack) record(s, `${armyName(s, a)}攻击${c.name}，城防 −${actual}，余 ${c.defense}`);
      } else {
        // 正规驻军先承伤，民兵独立记账，防止其转为可出征的永久兵力
        const loss = Math.min(c.garrison + c.reserve, Math.round(500 * Math.sqrt(a.troops / 3000)));
        const regularLoss = Math.min(c.garrison, loss);
        let left = regularLoss;
        for (const type of ['inf', 'cav', 'arc', 'nav'] as const) { const n = Math.min(left, c.mix[type]); c.mix[type] -= n; left -= n; }
        c.garrison -= regularLoss;
        c.reserve -= loss - regularLoss;
        earnArmyExperience(s, a, loss);
        if (isPlayerAttack) record(s, `${c.name}守军损失 ${loss}，剩余 ${c.garrison + c.reserve}；空城需相邻陆军入驻`);
      }
    }
  }
};
