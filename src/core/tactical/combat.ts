import { earnExperience } from '../experience';
import { creditBattle, veteranBonus } from '../battle-record';
import { effStats, equippedTreasure } from '../engine';
import { SKILLS } from '../skills';
import { armyAt, distance, facilityAt, hexKey, lineOfSight, neighbors, terrainCost } from './grid';
import { FACILITIES, WEAPONS, type Army, type Hex, type TacticalState, type Weapon } from './types';
import { hasTech } from './tech';

/** 当前部队名称 */
export const armyName = (s: TacticalState, a: Army): string => `${s.game.generals[a.officers[0]]?.name ?? '守军'}队`;
/** 按席位判断特技，不复用旧战力乘数 */
export const hasSkill = (s: TacticalState, a: Army, id: string, seat: 'war' | 'advisor' | 'all' = 'war'): boolean => (seat === 'advisor' ? a.officers.slice(2, 3) : seat === 'all' ? a.officers : a.officers.slice(0, 2)).some(g => s.game.generals[g]?.skills.includes(id));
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
export const isFlanked = (s: TacticalState, a: Army, b: Army): boolean => Object.values(s.armies).some(ally => ally.id !== a.id && ally.faction === a.faction && ally.morale > 0 && distance(ally, b) === 1 && distance(ally, a) >= 2);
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
/** 射程与地形遮挡，弩兵贴身仍可弱近战 */
export const canAttack = (s: TacticalState, a: Army, at: Hex, tactic = false): boolean => {
  const def = WEAPONS[a.weapon], d = distance(a, at);
  if (!def.attack || !a.ap || a.morale <= 0) return false;
  if (d < def.min && !(a.weapon === 'bow' && d === 1 && !tactic)) return false;
  if (d > armyRange(s, a) || d < 1 || !lineOfSight(s, a, at)) return false;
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
/** 确定性平均伤害，随机浮动仅由提交命令追加 */
export const damage = (s: TacticalState, a: Army, b: Army, tactic = false): number => {
  const atk = combatStats(s, a), def = combatStats(s, b);
  let scale = tactic ? a.weapon === 'spear' ? 1.1 : a.weapon === 'halberd' ? .9 : 1.25 : 1;
  if (a.weapon === 'bow' && distance(a, b) === 1) scale *= .2;
  if (b.weapon === 'spear' && a.weapon === 'horse' && tactic) scale *= .75;
  if (distance(a, b) > 1 && s.tiles[hexKey(b)]?.ground === 'forest') scale *= .8;
  if (distance(a, b) > 1 && s.tiles[hexKey(a)]?.ground === 'hill') scale *= 1.1;
  if (distance(a, b) === 1 && isFlanked(s, a, b)) scale *= 1.15;
  if (tactic && hasSkill(s, a, 'menglie')) scale *= 1 + SKILLS.menglie.value;
  if (hasSkill(s, b, 'jianbi')) scale *= 1 - SKILLS.jianbi.value;
  let bonus = veteranBonus(a.officers.map(id => s.game.generals[id]));
  if (a.officers.slice(0, 2).some(id => {
    const g = s.game.generals[id];
    return g?.skills.includes('hengdao') && effStats(s.game, g).war > def.war;
  })) bonus += SKILLS.hengdao.value;
  if (a.troops < b.troops && hasSkill(s, a, 'powei')) bonus += SKILLS.powei.value;
  if (tactic && ['spear', 'halberd'].includes(a.weapon) && hasSkill(s, a, 'hezhen')) bonus += SKILLS.hezhen.value;
  if (tactic && a.weapon === 'horse' && hasSkill(s, a, 'chitu')) bonus += SKILLS.chitu.value;
  if (a.weapon === 'bow' && distance(a, b) >= 2 && hasSkill(s, a, 'chuanyang')) bonus += SKILLS.chuanyang.value;
  if (a.weapon === 'ship' && hasSkill(s, a, 'jinfan')) bonus += SKILLS.jinfan.value;
  if (['spear', 'halberd'].includes(a.weapon) && hasSkill(s, a, 'buzhen')) bonus += .1;
  if (a.weapon === 'horse' && s.tiles[hexKey(a)]?.ground === 'plain' && hasSkill(s, a, 'tieqi')) bonus += .15;
  if (a.weapon === 'bow' && hasSkill(s, a, 'liannu')) bonus += .12;
  if (a.weapon === 'ship' && hasSkill(s, a, 'zhouzhan')) bonus += .1;
  const ground = s.tiles[hexKey(a)]?.ground;
  if (ground && ['forest', 'hill'].includes(ground) && hasSkill(s, a, 'congzhan')) bonus += SKILLS.congzhan.value;
  if (a.weapon === 'bow' && hasTech(s, a.faction, 'qiangnu')) scale *= 1.1;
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
  return tile && !tile.cityId && !armyAt(s, h) && facilityAt(s, h)?.kind !== 'barrier' && Number.isFinite(terrainCost(tile, b)) ? h : null;
};
/** 计略概率，预览不读取随机流；神机提高施计方成功率 */
export const strategyChance = (s: TacticalState, a: Army, b: Army): number => {
  const delta = combatStats(s, a).int - combatStats(s, b).int;
  const insight = delta > 0 && hasSkill(s, a, 'guanxing', 'advisor') ? SKILLS.guanxing.value : 0;
  const resist = (hasSkill(s, b, 'liaodi', 'advisor') ? SKILLS.liaodi.value : 0)
    + (hasSkill(s, b, 'mingxin') ? SKILLS.mingxin.value : 0)
    + (delta < 0 && hasSkill(s, b, 'guanxing', 'advisor') ? SKILLS.guanxing.value : 0);
  const boost = (hasTech(s, a.faction, 'bingfa') ? .1 : 0) + (hasSkill(s, a, 'shenji', 'advisor') ? SKILLS.shenji.value : 0);
  return Math.max(.05, Math.min(.8, Math.max(.2, .55 + delta * .01) - resist + boost + insight));
};

/** 火计命中当下的伤兵比例，持续燃烧仍按普通火格处理 */
export const ignitionRate = (s: TacticalState, a: Army, b: Army): number => {
  const rate = hasSkill(s, a, 'chiyan', 'advisor') ? SKILLS.chiyan.value : hasSkill(s, a, 'liaoyuan', 'advisor') ? SKILLS.liaoyuan.value : .03;
  return hasSkill(s, b, 'huobei', 'advisor') ? rate / 2 : rate;
};
/** 每月移动力：斥候与疾行各 +1，封顶 6；随军名马宝物再 +N，不受封顶限制 */
export const armyMp = (s: TacticalState, faction: string, weapon: Weapon, officers: string[] = []): number => Math.min(6, WEAPONS[weapon].mp + (hasTech(s, faction, 'chihou') ? 1 : 0) + (hasOfficerSkill(s, officers, 'jixing') ? 1 : 0)) + treasureFieldMax(s, officers, 'move');
/** 攻击预览描述使用实际规则与伤害上下限 */
export const attackPreview = (s: TacticalState, a: Army, at: Hex, tactic = false): string => {
  if (!canAttack(s, a, at, tactic)) {
    const reason = tactic ? tacticTargetError(a.weapon, !!armyAt(s, at)) : null;
    return reason ?? '目标不在合法射程内，或射线被山地遮挡';
  }
  const b = armyAt(s, at);
  if (!b) {
    const wallDamage = Math.max(1, Math.round(WEAPONS[a.weapon].wall * Math.sqrt(a.troops / 3000) * (tactic ? 1.5 : 1)));
    const facility = facilityAt(s, at);
    if (facility) return `破坏耐久约 ${Math.min(facility.hp, Math.max(100, wallDamage * 3))}，消耗本月行动${tactic ? '与 20 气力' : ''}`;
    const cityId = s.tiles[hexKey(at)]?.cityId;
    const city = cityId ? s.game.cities[cityId] : undefined;
    if (city && city.defense <= 0) return `城防已破，压制守军约 ${Math.min(city.garrison + city.reserve, Math.round(500 * Math.sqrt(a.troops / 3000)))} 人，消耗本月行动${tactic ? '与 20 气力' : ''}；清空后需邻接部队入驻`;
    return `破坏耐久约 ${Math.min(city?.defense ?? wallDamage, wallDamage)}，消耗本月行动${tactic ? '与 20 气力' : ''}`;
  }
  const n = damage(s, a, b, tactic);
  const push = tactic && ['spear', 'horse', 'ship'].includes(a.weapon) && pushDestination(s, a, b);
  const isPushTactic = tactic && ['spear', 'horse', 'ship'].includes(a.weapon);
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
  const collision = tactic && ['spear', 'horse', 'ship'].includes(a.weapon) && !push ? Math.min(remaining, Math.ceil(minLoss * .1)) : 0;
  const counter = distance(a, b) === 1 && b.counter && !push && remaining > collision && morale - Math.round(collision / Math.max(1, remaining) * 40) > 0;
  return `预计伤亡 ${totalLoss(.95)}～${totalLoss(1.05)}${distance(a, b) === 1 && isFlanked(s, a, b) ? ' · 夹击 +15%' : ''}${hitsFire ? ' · 含推入火格伤亡' : isPushTactic && !push ? ' · 含受阻冲撞伤亡' : ''}${push ? ' · 推离一格，无近战反击' : counter ? ' · 对方可能反击' : ' · 无反击'}${tactic ? ' · 气力 −20' : ''}`;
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

/** 执行攻击、位移与反击；无需 UI 参与结算 */
export const resolveAttack = (s: TacticalState, a: Army, at: Hex, tactic: boolean): void => {
  if (tactic && !canAttack(s, a, at, true)) return;
  const isPlayerAttack = a.faction === s.game.playerFaction;
  a.ap = false; a.mp = 0;
  if (tactic) a.energy -= 20;
  const b = armyAt(s, at);
  if (b) {
    const extraTargets = tactic && a.weapon === 'halberd' ? neighbors(b).map(h => armyAt(s, h)).filter((x): x is Army => !!x && x.faction !== a.faction && x.id !== b.id && distance(a, x) === 1).slice(0, 2) : [];
    recordUnderAttack(s, b.faction, armyName(s, b));
    const targets = [b, ...extraTargets];
    const before = targets.reduce((sum, target) => sum + target.troops, 0);
    const loss = hurt(s, b, damage(s, a, b, tactic) * s.game.rng.range(.95, 1.05), a.faction);
    if (isPlayerAttack) record(s, `${armyName(s, a)}${tactic ? WEAPONS[a.weapon].tactic : '攻击'}${armyName(s, b)}，伤亡 ${loss}`);
    if (s.armies[b.id] && tactic && ['spear', 'horse', 'ship'].includes(a.weapon)) {
      const h = pushDestination(s, a, b);
      if (h) {
        b.q = h.q; b.r = h.r;
        if (isPlayerAttack) record(s, `${armyName(s, b)}被推离阵位`);
        if (s.fires[hexKey(h)]) hurt(s, b, Math.ceil(b.troops * .03 * (hasSkill(s, b, 'huobei', 'advisor') ? .5 : 1)), a.faction);
      } else hurt(s, b, Math.ceil(loss * .1), a.faction);
    }
    for (const other of extraTargets) {
      recordUnderAttack(s, other.faction, armyName(s, other));
      hurt(s, other, damage(s, a, other) * .5, a.faction);
    }
    if (s.armies[b.id] && b.morale > 0 && b.counter && distance(a, b) === 1) {
      b.counter = false;
      const weak = ['bow', 'ram', 'catapult', 'supply'].includes(b.weapon);
      const back = hurt(s, a, damage(s, b, a) * (weak ? .2 : .5), b.faction);
      earnArmyExperience(s, b, back);
      if (back) creditBattle(b.officers.map(id => s.game.generals[id]), { battles: 1, victories: Number(!a.troops) });
      if (isPlayerAttack) record(s, `${armyName(s, b)}反击，${armyName(s, a)}损失 ${back}`);
    }
    earnArmyExperience(s, a, before - targets.reduce((sum, target) => sum + target.troops, 0));
    const victories = targets.filter(target => !target.troops).length;
    creditBattle(a.officers.map(id => s.game.generals[id]), { battles: 1, victories });
  } else {
    const wallDamage = Math.max(1, Math.round(WEAPONS[a.weapon].wall * Math.sqrt(a.troops / 3000) * (tactic ? 1.5 : 1)));
    const f = facilityAt(s, at);
    if (f) {
      recordUnderAttack(s, f.faction, FACILITIES[f.kind].name);
      f.hp = Math.max(0, f.hp - Math.max(100, wallDamage * 3));
      if (!f.hp) delete s.facilities[f.id];
      if (isPlayerAttack) record(s, `${armyName(s, a)}攻击设施，耐久余 ${f.hp}`);
    } else {
      const c = s.game.cities[s.tiles[hexKey(at)].cityId!];
      recordUnderAttack(s, c.owner, c.name);
      if (c.defense || c.garrison || c.reserve) creditBattle(a.officers.map(id => s.game.generals[id]), { battles: 1 });
      if (c.defense > 0) {
        const actual = Math.min(c.defense, wallDamage);
        c.defense -= actual;
        earnArmyExperience(s, a, actual * 3);
        if (isPlayerAttack) record(s, `${armyName(s, a)}攻击${c.name}，城防 −${actual}，余 ${c.defense}`);
      } else {
        // 城防破后才攻击驻军，藏兵一次性转入步兵
        c.garrison += c.reserve; c.mix.inf += c.reserve; c.reserve = 0;
        const loss = Math.min(c.garrison, Math.round(500 * Math.sqrt(a.troops / 3000)));
        let left = loss;
        for (const type of ['inf', 'cav', 'arc', 'nav'] as const) { const n = Math.min(left, c.mix[type]); c.mix[type] -= n; left -= n; }
        c.garrison -= loss;
        earnArmyExperience(s, a, loss);
        if (isPlayerAttack) record(s, `${c.name}守军损失 ${loss}，剩余 ${c.garrison}；空城需相邻陆军入驻`);
      }
    }
  }
};
