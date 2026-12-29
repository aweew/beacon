import { hasDebuted } from './general-origins';
import { veteranBonus } from './battle-record';
import type { City, GameState, General, TerrainId, TroopMix, TroopTypeId } from './types';
import { effStats } from './engine';
import { tierOfCity } from './data';
import { ARC_SIEGE_BONUS, TERRAIN_MATRIX, TROOP_ORDER, apportionMix } from './units';
import { clampSkill, SKILLS, skillValue } from './skills';

export interface Formation { leader?: string; deputy?: string; strategist?: string }
export interface ArmyContext { city: City; troops: number; terrain: TerrainId; defending: boolean; siege: boolean; formation: Formation }
export interface Tactic { id: string; chance: number; gain: number; morale: number; reduction: number; actor: string }

/** 战斗席位成员，固定顺序且不含已离场者 */
export const formationMembers = (s: GameState, f: Formation): General[] =>
  [f.leader, f.deputy, f.strategist].flatMap((id) => id && s.generals[id] && !s.generals[id].dead ? [s.generals[id]] : []);

/** 技能必须在对应席位才能生效 */
export const armySkill = (s: GameState, f: Formation, id: string): number => {
  const seat = SKILLS[id].seat;
  const ids = seat === 'strategist' ? [f.strategist] : seat === 'any' ? [f.leader, f.deputy, f.strategist] : [f.leader, f.deputy];
  return ids.some((gid) => gid && !s.generals[gid].dead && skillValue(s.generals[gid], id)) ? SKILLS[id].value : 0;
};

/** 获取合法驻将，守方允许本月已行动 */
export const availableOfficers = (s: GameState, city: City, defending = false): General[] =>
  Object.values(s.generals).filter((g) => g.cityId === city.id && g.faction === city.owner && !g.dead && !g.captive && hasDebuted(s, g) && (defending || !g.acted)).sort((a, b) => a.id.localeCompare(b.id));

/** 校验手动编组，禁止重复、空主将与跨城用将 */
export const formationError = (s: GameState, city: City, f: Formation, defending = false): string | null => {
  const ids = [f.leader, f.deputy, f.strategist].filter((id): id is string => !!id);
  const available = new Set(availableOfficers(s, city, defending).map((g) => g.id));
  if (city.kind === 'city' && !f.leader) return '请选择可用主将';
  if (ids.length !== new Set(ids).size) return '同一武将不能兼任多个席位';
  if (ids.some((id) => !available.has(id))) return '编组含已行动、未登场或非本城可用武将';
  return null;
};

/** 构成只按该路实际兵力折算；守城藏兵另计 */
const armyMix = (c: ArmyContext): TroopMix => apportionMix(c.troops, c.city.mix);

interface ClashMorale { floor?: number; suppress?: boolean; shaken?: boolean }

/** 不消费随机数的基础战力；技能开关用于总增益封顶 */
export const armyPower = (s: GameState, c: ArmyContext, skills = true, moraleLoss = 0, wallReduction = 0, clash: ClashMorale = {}): number => {
  const warriors = [c.formation.leader, c.formation.deputy].flatMap((id) => id && !s.generals[id].dead ? [s.generals[id]] : []);
  const base = warriors.length ? warriors.reduce((sum, g) => { const e = effStats(s, g); return sum + e.lead * .6 + e.war * .4; }, 0) / warriors.length : c.defending ? 40 : 35;
  const mix = armyMix(c);
  const has = (id: string): boolean => skills && !!armySkill(s, c.formation, id);
  const t = c.terrain;
  const mountainPath = mix.inf && ['mountain', 'hill'].includes(t) && has('shanxing');
  /** 地形专长只替换不利系数，不能叠乘；藏兵与普通步兵共用阵法 */
  const strength = (type: TroopTypeId, count: number): number => {
    if (!count) return 0;
    let factor = TERRAIN_MATRIX[type][t];
    if (type === 'cav' && t === 'plain' && has('tieqi')) factor = TERRAIN_MATRIX.cav.grass;
    if ((type === 'arc' && has('chuanyang')) || (type === 'nav' && t === 'river' && has('zhouzhan'))
      || (type === 'cav' && ['mountain', 'forest', 'hill'].includes(t) && has('feichi'))
      || (mountainPath && (type === 'arc' || type === 'cav'))) factor = Math.max(1, factor);
    if (type === 'arc' || type === 'inf') {
      if (['forest', 'hill'].includes(t) && has('congzhan')) factor = Math.max(factor, TERRAIN_MATRIX[type].hill);
      if (c.defending && ['mountain', 'forest'].includes(t) && has('fubing')) factor *= 1 + SKILLS.fubing.value;
    }
    if (type === 'arc' && ((c.siege && !c.defending) || has('liannu'))) factor *= ARC_SIEGE_BONUS;
    return count * factor;
  };
  const infantry = strength('inf', mix.inf) + (c.defending ? strength('inf', c.city.reserve) * (1 + (skills ? armySkill(s, c.formation, 'xiangyong') : 0)) : 0);
  const others = TROOP_ORDER.reduce((sum, type) => sum + (type === 'inf' ? 0 : strength(type, mix[type])), 0);
  const spirit = Math.max(c.city.morale, clash.floor ?? 0);
  const morale = clash.suppress ? Math.min(60, spirit) : spirit + (skills && !clash.shaken ? armySkill(s, c.formation, 'guli') : 0);
  /** 喝阵直接动摇军心，步阵仅抵挡计策造成的士气损失 */
  const resolveMorale = (loss: number): number => .6 + clampSkill(morale - (clash.shaken ? 10 : 0) - loss, 5, 100) / 250;
  const loss = skills ? moraleLoss : 0;
  let power = base / 100 * (infantry * resolveMorale(has('buzhen') ? 0 : loss) + others * resolveMorale(loss));
  if (c.defending) {
    power *= 1 + c.city.defense / 1000 * (1 + (skills ? armySkill(s, c.formation, 'gushou') : 0)) * (1 - (skills ? wallReduction : 0));
    power *= tierOfCity(c.city).wallBonus * (c.city.kind === 'pass' ? 1.55 : 1) * (c.city.owner === null ? .55 : 1);
  } else {
    if (c.siege) power *= tierOfCity(c.city).siegeBonus;
    if (skills && ['plain', 'grass'].includes(c.terrain)) power *= 1 + armySkill(s, c.formation, 'jixing');
    if (skills && ['river', 'sea'].includes(c.terrain) && mix.nav >= c.troops * .5) power *= 1 + armySkill(s, c.formation, 'shuixi');
  }
  return skills ? power * (1 + veteranBonus(formationMembers(s, c.formation))) : power;
};

/** 对手军师优先提供谋略防御，否则用战将最高智力 */
const defenseInt = (s: GameState, f: Formation): number => f.strategist && !s.generals[f.strategist].dead ? effStats(s, s.generals[f.strategist]).int : (formationMembers(s, f).length ? Math.max(...formationMembers(s, f).map((g) => effStats(s, g).int)) : 40);

/** 选择收益最高的一个主动计策，条件不足时不施计 */
export const chooseTactic = (s: GameState, c: ArmyContext, enemy: ArmyContext, enemyTroops: number, support = 0, selectedId?: string): Tactic | null => {
  const general = c.formation.strategist ? s.generals[c.formation.strategist] : undefined;
  if (!general || general.dead || c.troops + (c.defending ? c.city.reserve : 0) <= 0) return null;
  const delta = effStats(s, general).int - defenseInt(s, enemy.formation);
  const normalChance = clampSkill(.55 + delta * .01, .2, .8);
  const detected = delta <= 0 && armySkill(s, enemy.formation, 'liaodi');
  const choices: Tactic[] = [];
  const canImprovise = general.skills.includes('shenji') && !general.skills.includes('qimou');
  const available = canImprovise ? [...general.skills, 'qimou'] : general.skills;
  for (const id of available) {
    if (selectedId && id !== selectedId) continue;
    if (detected && (id === 'huoji' || id === 'lijian')) continue;
    if (id === 'qimou' && (armySkill(s, enemy.formation, 'mingxin') || (delta < 0 && armySkill(s, enemy.formation, 'guanxing')))) continue;
    if (id === 'lijian' && armySkill(s, enemy.formation, 'zhenxin')) continue;
    const chance = id === 'qimou' && delta > 0 && armySkill(s, c.formation, 'guanxing') ? 1 : normalChance;
    let gain = 0; let morale = 0; let reduction = 0;
    if (id === 'huoji' && !c.defending) {
      gain = ['forest', 'river'].includes(c.terrain) || general.skills.includes('chiyan') ? .16 : .10;
      if (general.skills.includes('liaoyuan')) morale = 10;
    }
    else if (id === 'qimou' && (delta > 0 || (!canImprovise && general.skills.includes('shenji')))) gain = .12;
    else if (id === 'lijian') morale = 10;
    else if (id === 'shenshi' && c.troops + (c.defending ? c.city.reserve : 0) < enemyTroops) reduction = .1;
    else continue;
    if (gain) gain = Math.min(.2, gain + support);
    if (id === 'huoji') gain *= 1 - armySkill(s, enemy.formation, 'huobei');
    choices.push({ id, chance, gain, morale, reduction, actor: general.name });
  }
  return choices.sort((a, b) => (b.gain + b.morale / 200 + b.reduction) * b.chance - (a.gain + a.morale / 200 + a.reduction) * a.chance)[0] ?? null;
};

/** 自动编组：保留高战力及各技能专家候选，联合评估战将与军师 */
export const selectFormation = (s: GameState, city: City, troops: number, terrain: TerrainId, defending = false): Formation => {
  const all = availableOfficers(s, city, defending);
  if (!all.length) return {};
  const score = (g: General): number => { const e = effStats(s, g); return e.lead * .6 + e.war * .4; };
  const ranked = [...all].sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
  const warriors = ranked.slice(0, 5);
  const specialists = new Set<string>();
  for (const g of ranked) for (const id of g.skills) {
    if (SKILLS[id].seat === 'warrior' && !specialists.has(id)) { specialists.add(id); if (!warriors.includes(g)) warriors.push(g); }
  }
  const strategists = all.filter((g) => g.skills.some((id) => SKILLS[id].seat === 'strategist')).sort((a, b) => effStats(s, b).int - effStats(s, a).int).slice(0, 5);
  let best: Formation = { leader: ranked[0].id }; let bestScore = -1;
  for (const leader of warriors) for (const deputy of [undefined, ...warriors]) {
    if (leader === deputy) continue;
    for (const strategist of [undefined, ...strategists]) {
      if (strategist && (strategist === leader || strategist === deputy)) continue;
      const formation = { leader: leader.id, deputy: deputy?.id, strategist: strategist?.id };
      const context: ArmyContext = { city, troops, terrain, defending, siege: !defending, formation };
      const basic = armyPower(s, context);
      const intelligence = strategist ? effStats(s, strategist).int : 40;
      const tacticWeight = strategist ? strategist.skills.reduce((v, id) => Math.max(v, ['qimou', 'shenji', 'huoji', 'lijian'].includes(id) ? .08 * intelligence / 100 : ['liaodi', 'shenshi', 'xiemou', 'huobei', 'zhenxin'].includes(id) ? .025 : 0), 0) : 0;
      const value = basic * (1 + tacticWeight + (armySkill(s, formation, 'pozhen') ? .015 : 0) + armySkill(s, formation, 'duanhou') * .15);
      if (value > bestScore) { best = formation; bestScore = value; }
    }
  }
  return best;
};

export interface ClashResult { ratio: number; attackerReduction: number[]; defenderReduction: number; lines: string[] }

/** 按本路对手判定压阵与破围，双方只读取交锋前的兵力和士气 */
const clashMorale = (s: GameState, side: ArmyContext, enemy: ArmyContext): ClashMorale => {
  /** 军师不参加横刀的武力比较 */
  const warriors = (f: Formation): General[] => formationMembers(s, { leader: f.leader, deputy: f.deputy });
  const defenders = warriors(side.formation);
  const strongest = Math.max(...defenders.map(g => effStats(s, g).war));
  const suppress = !!defenders.length && warriors(enemy.formation).some(g => g.skills.includes('hengdao') && effStats(s, g).war > strongest);
  const shaken = !enemy.defending && !!armySkill(s, enemy.formation, 'hezhen') && armyMix(enemy).inf > 0;
  const own = side.troops + (side.defending ? side.city.reserve : 0);
  const opposing = enemy.troops + (enemy.defending ? enemy.city.reserve : 0);
  const floor = own < opposing && armySkill(s, side.formation, 'powei') ? enemy.city.morale : undefined;
  return { suppress, shaken, floor };
};

/** 预览使用计策期望值；实战传入随机源，守方多路计策共用一次随机分位 */
export const evaluateClash = (s: GameState, attackers: ArmyContext[], defender: ArmyContext, random?: () => number, attackBonus = 1, defenseBonus = 1): ClashResult => {
  const total = attackers.reduce((sum, a) => sum + a.troops, 0);
  const support = attackers.reduce((sum, a) => sum + armySkill(s, a.formation, 'xiemou') * a.troops / Math.max(1, total), 0);
  const lines: string[] = [];
  const attackerReduction: number[] = [];
  let defenderReduction = 0; let ratio = 0;
  let defenseRoll: number | undefined;
  const mainEnemy = [...attackers].sort((a, b) => b.troops - a.troops)[0];
  const defenseTactic = mainEnemy ? chooseTactic(s, defender, mainEnemy, total, armySkill(s, defender.formation, 'xiemou')) : null;
  const defenseVariance = random ? .92 + random() * .16 : 1;
  for (const a of attackers) {
    const at = chooseTactic(s, a, defender, defender.troops + defender.city.reserve, support);
    const dt = defenseTactic ? chooseTactic(s, defender, a, total, armySkill(s, defender.formation, 'xiemou'), defenseTactic.id) : null;
    if (dt && random && defenseRoll === undefined) defenseRoll = random();
    const ap = at ? random ? Number(random() < at.chance) : at.chance : 0;
    const dp = dt ? random ? Number((defenseRoll ?? 1) < dt.chance) : dt.chance : 0;
    const mix = armyMix(a);
    const cavalry = ['plain', 'grass'].includes(a.terrain) && armySkill(s, a.formation, 'chitu') ? mix.cav : 0;
    const fleet = ['river', 'sea'].includes(a.terrain) && armySkill(s, a.formation, 'jinfan') ? mix.nav : 0;
    const bypass = cavalry + fleet;
    const wall = a.troops ? Math.max(bypass / a.troops, mix.inf >= a.troops * .5 ? armySkill(s, a.formation, 'pozhen') : 0) : 0;
    const am = clashMorale(s, a, defender), dm = clashMorale(s, defender, a);
    if (am.suppress || dm.suppress) lines.push(`${a.city.name}一路：横刀压阵，${am.suppress ? a.city.name : defender.city.name}士气受限`);
    if (am.floor !== undefined && am.floor > a.city.morale) lines.push(`${a.city.name}破围，稳住军心`);
    if (dm.floor !== undefined && dm.floor > defender.city.morale) lines.push(`${defender.city.name}破围，稳住军心`);
    if (dm.shaken) lines.push(`${a.city.name}喝阵，守军士气动摇`);
    if (bypass && defender.city.defense) lines.push(`${a.city.name}${cavalry ? '驰突' : '锦帆'}绕过城防`);
    const baseA = armyPower(s, a, false); const baseD = armyPower(s, defender, false);
    const actualA = armyPower(s, a, true, (dt?.morale ?? 0) * dp, 0, am) * (1 + (at?.gain ?? 0) * ap);
    const actualD = armyPower(s, defender, true, (at?.morale ?? 0) * ap, wall, dm) * (1 + (dt?.gain ?? 0) * dp);
    const powerA = baseA * clampSkill((baseA ? actualA / baseA : 1) * (attackBonus > 1.12 ? attackBonus / 1.12 : 1), .8, 1.35);
    const powerD = baseD * clampSkill((baseD ? actualD / baseD : 1) * (defenseBonus > 1.12 ? defenseBonus / 1.12 : 1), .8, 1.35);
    ratio += powerA * Math.min(1.12, attackBonus) * (random ? .92 + random() * .16 : 1) / Math.max(1, powerD * Math.min(1.12, defenseBonus) * defenseVariance);
    attackerReduction.push((at?.reduction ?? 0) * ap);
    defenderReduction += (dt?.reduction ?? 0) * dp * a.troops / Math.max(1, total);
    for (const [tactic, success, side] of [[at, ap, a.city.name], [dt, dp, defender.city.name]] as const) if (tactic) {
      lines.push(`${side} ${tactic.actor}·${SKILLS[tactic.id].name}：${random ? success ? '成功' : '失败/被抵抗' : `成功率${Math.round(tactic.chance * 100)}%`}，${tactic.gain ? `成功时战力+${Math.round(tactic.gain * 100)}%${tactic.morale ? '、动摇军心' : ''}` : tactic.morale ? `成功时敌军临时士气-${tactic.morale}` : '成功时伤亡-10%'}（对${side === a.city.name ? defender.city.name : a.city.name}）`);
    }
  }
  return { ratio, attackerReduction, defenderReduction, lines };
};

/** 将总损失按最大余数法分至各路，保证整数与人数守恒 */
export const distributeLosses = (total: number, troops: number[]): number[] => {
  const sum = troops.reduce((a, b) => a + b, 0);
  if (!sum) return troops.map(() => 0);
  const exact = troops.map((n) => total * n / sum);
  const result = exact.map(Math.floor);
  const order = exact.map((n, i) => ({ i, rem: n - result[i] })).sort((a, b) => b.rem - a.rem || a.i - b.i);
  const remainder = total - result.reduce((a, b) => a + b, 0);
  for (let n = 0; n < remainder; n++) result[order[n].i]++;
  return result;
};

/** 编组技能反馈，条件不满足时明确显示，不把持有等同于触发 */
export const armySkillNotes = (s: GameState, c: ArmyContext): string[] => {
  const mix = armyMix(c);
  const members = formationMembers(s, c.formation);
  const bonus = veteranBonus(members);
  const notes = members.flatMap((g) => g.skills.map((id) => {
    const skill = SKILLS[id];
    const inSeat = skill.seat === 'any' || (skill.seat === 'strategist' ? c.formation.strategist === g.id : skill.seat === 'warrior' ? [c.formation.leader, c.formation.deputy].includes(g.id) : false);
    let reason = inSeat ? '' : `需${skill.seat === 'strategist' ? '军师席' : skill.seat === 'warrior' ? '战将席' : '经营/月结'}`;
    if (!reason && id === 'tieqi' && (!mix.cav || c.terrain !== 'plain')) reason = '需骑兵及平原';
    if (!reason && id === 'chitu' && (c.defending || !mix.cav || !['plain', 'grass'].includes(c.terrain))) reason = '需骑兵在平原或草地进攻';
    if (!reason && id === 'jinfan' && c.defending) reason = '仅进攻';
    if (!reason && id === 'zhouzhan' && c.terrain !== 'river') reason = '仅江河';
    if (!reason && ['zhouzhan', 'jinfan'].includes(id) && (!mix.nav || !['river', 'sea'].includes(c.terrain))) reason = '需水兵及江河/水路';
    if (!reason && id === 'shanxing' && (!mix.inf || !['mountain', 'hill'].includes(c.terrain))) reason = '需步兵及山地/丘陵';
    if (!reason && ['liannu', 'chuanyang'].includes(id) && !mix.arc) reason = '无弓兵';
    if (!reason && id === 'hezhen' && (c.defending || !mix.inf)) reason = '需步兵进攻';
    if (!reason && id === 'feichi' && !mix.cav) reason = '无骑兵';
    if (!reason && id === 'buzhen' && !mix.inf && !(c.defending && c.city.reserve)) reason = '无步兵';
    if (!reason && id === 'fubing' && (!c.defending || !['forest', 'mountain'].includes(c.terrain))) reason = '需森林/山地防守';
    if (!reason && id === 'pozhen' && (c.defending || mix.inf < c.troops * .5)) reason = '需进攻且步兵至少五成';
    if (!reason && id === 'shuixi' && (c.defending || mix.nav < c.troops * .5 || !['river', 'sea'].includes(c.terrain))) reason = '需江河/水路进攻且水兵至少五成';
    if (!reason && id === 'jixing' && (c.defending || !['plain', 'grass'].includes(c.terrain))) reason = '仅平原/草地进攻（六角战为移动力）';
    if (!reason && id === 'congzhan' && (!['forest', 'hill'].includes(c.terrain) || !(mix.inf || mix.arc))) reason = '需森林/丘陵及步、弓兵';
    if (!reason && ['gushou', 'xiangyong', 'jianbi'].includes(id) && !c.defending) reason = '仅防守';
    if (!reason && id === 'xiangyong' && !c.city.reserve) reason = '无藏兵';
    if (!reason && ['liaoyuan', 'chiyan'].includes(id) && !g.skills.includes('huoji')) reason = '需与火计同席';
    const conditional = ['buzhen', 'feichi', 'chuanyang', 'liannu', 'shanxing', 'hengdao', 'powei', 'mingxin', 'guanxing', 'chiyan', 'wushuang', 'xiaoyong', 'huwei', 'fenwei', 'menglie', 'duanhou', 'jianbi', 'huoji', 'shenji', 'qimou', 'lijian', 'shenshi', 'liaoyuan', 'liaodi', 'huobei', 'zhenxin', 'xiemou'].includes(id);
    return `${g.name}·${skill.name}：${reason ? `未生效（${reason}）` : conditional ? '条件触发' : '已生效'}`;
  }));
  if (bonus) notes.push(`百战：战力 +${bonus * 100}%`);
  return notes;
};
