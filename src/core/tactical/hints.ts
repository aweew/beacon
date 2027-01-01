import { armyMp, marchMode, marchError, marchBudget, marchReachable, MARCH_NAMES, monthlyArmyFood } from './mobility';
import { hasWadeTreasure, marchGrades } from './aptitude';
import { garrisonCap } from '../engine';
import { movementContext, canStopAt, routeTo, armyAt, distance, facilityAt, hasFreeMarch, hexKey, inEnemyZone, lineOfSight, neighbors, reachable, terrainCost } from './grid';
import { armyName, armyRange, attackPreview, canAttack, hasSkill, knowsStrategy, fireSpread, ignitionRate, strategyChance, surroundAttackers, tacticTargetError } from './combat';
import { commandError, transferAmount } from './commands';
import { buildCost } from './tech';
import { FACILITIES, WEAPONS, isFacilityComplete, type Army, type ArmyAction, type Command, type FacilityKind, type Hex, type TacticalState } from './types';

/** 交互提示与预览文案的唯一出处：地图浮层、目标旁确认卡与底栏共用同一函数生成，
 *  避免地图写一套、底栏写另一套。规则判定仍以 commands.ts / combat.ts 为准。 */

/** 非法点击的说明：不调用预览、不留待确认军令，只解释为什么不行并给出下一步 */
export interface Hint { ok: boolean; text: string; note?: string }

const STRATEGY_COST: Partial<Record<ArmyAction, number>> = { fire: 20, discord: 20, disrupt: 25, rally: 20, extinguish: 0 };
export const STRATEGY_NAMES: Partial<Record<ArmyAction, string>> = { march: '长途行军', rush: '急行军', plan: '路线计划', fire: '火计', discord: '离间', disrupt: '扰乱', rally: '鼓舞', extinguish: '灭火', build: '修筑', transfer: '运粮补给', tactic: '战法' };

/** 移动预览/拒绝原因。绿格即 ok:true，text 与浮层、底栏同一句 */
export const moveHint = (s: TacticalState, a: Army, h: Hex): Hint => {
  const key = hexKey(h);
  const tile = s.tiles[key];
  const occupant = armyAt(s, h);
  if (occupant && occupant.id !== a.id) return { ok: false, text: occupant.faction === a.faction ? '这一格有部队，不能停，可以从旁边绕' : '这一格有敌军，点它能攻击或靠近它' };
  if (!a.ap) return { ok: false, text: '本月已行动' };
  if (tile?.cityId) return { ok: false, text: '城池不能直接走进去，要相邻时点城入驻或占领' };
  const reach = reachable(s, a);
  const entry = reach.get(key);
  if (entry && entry.path.length && !occupant) {
    const cost = entry.cost;
    const notes: string[] = [];
    const freeMarch = hasFreeMarch(s, a);
    if (freeMarch) notes.push('遁走：合法地形按平地耗力，免普通控制区加耗');
    if (entry.stopped) notes.push('接敌迫停，剩余移动力清零');
    if (entry.pressure) notes.push(`地形 ${entry.terrain} + 牵制/警戒 ${entry.pressure} = ${entry.spent}`);
    if (entry.steps.some(step => step.threat)) notes.push('路径经过敌箭楼射界');
    if (entry.path.some(p => s.fires[hexKey(p)])) notes.push('途中经过火格，会受到火焰伤害');
    const path = entry.path.map(p => s.tiles[hexKey(p)]);
    const grades = marchGrades(s, a);
    if (!freeMarch && path.some(t => t.ground === 'mountain') && !['ram', 'catapult', 'supply'].includes(a.weapon)) {
      notes.push(`山地行军 · ${WEAPONS[a.weapon].name}适性 ${grades.land}`);
    }
    if (a.weapon === 'ship') notes.push(`水军适性 ${grades.water}`);
    else if (path.some(t => t.ground === 'water' && !t.bridge)) notes.push(hasWadeTreasure(s, a) ? '宝物涉水，可越江河 · 涉水后须上岸或上桥' : `水军适性 ${grades.water}，涉水后须上岸或上桥`);
    return { ok: true, text: `走到这里 · ${entry.path.length} 格 · 耗 ${cost} 移动力 · 还剩 ${Math.max(0, a.mp - cost)}`, note: notes.join('；') || undefined };
  }
  if (!tile) return { ok: false, text: '那里没有立足之地' };
  const from = distance(a, h) === 1 ? s.tiles[hexKey(a)] : undefined;
  if (!Number.isFinite(terrainCost(tile, a, marchGrades(s, a), from))) {
    if (a.weapon === 'ship') return { ok: false, text: '舟师只能在水域行军' };
    if (tile.ground === 'water') return { ok: false, text: from?.ground === 'water' && !from.bridge
      ? '涉水后须先上岸或上桥' : '步骑需水军适性 A 以上才能涉水，其他部队请走桥' };
    return { ok: false, text: `山地太陡，${WEAPONS[a.weapon].name}须走山路` };
  }
  if (!canStopAt(s, a, h)) return { ok: false, text: '建筑或施工格不能停留，请绕行或先摧毁敌设施' };
  // 超出本月移动力：用更大的预算探一次真实距离，告诉玩家差多少
  const probe = reachable(s, a, a.mp + 14).get(key);
  if (probe && probe.path.length) return { ok: false, text: `这里要 ${probe.cost} 点移动力，这队还剩 ${a.mp}` };
  return { ok: false, text: '道路被阻挡，这队走不到这里' };
};

/** 入驻/占领预览与拒绝原因；金圈即 ok:true */
export const enterHint = (s: TacticalState, a: Army, h: Hex): Hint => {
  if (marchMode(a) !== 'normal') return { ok: false, text: `${MARCH_NAMES[marchMode(a)]}中，本轮不能入城` };
  const cityId = s.tiles[hexKey(h)]?.cityId;
  const c = cityId ? s.game.cities[cityId] : undefined;
  if (!c) return { ok: false, text: '这里没有城' };
  const d = distance(a, h);
  if (d > 1) return { ok: false, text: `还差 ${d - 1} 格才能到城边，先走到城边的绿格` };
  if (a.weapon === 'ship' && (c.kind !== 'port' || c.owner !== a.faction)) return { ok: false, text: '舟师只能进入友方港口' };
  if (c.owner !== a.faction) {
    if (a.morale <= 0) return { ok: false, text: '部队已溃退，占不了城，先撤进城或待命鼓舞' };
    if (c.defense > 0) return { ok: false, text: `城防还有 ${c.defense}，先攻破城墙` };
    if (c.garrison + c.reserve > 0) return { ok: false, text: `城中还有守军 ${c.garrison + c.reserve}，先击溃守军` };
    return { ok: true, text: `占领${c.name}`, note: '城防已破、守军已清空，部队进城驻防' };
  }
  const cap = garrisonCap(c);
  if (c.garrison + a.troops > cap) return { ok: false, text: `入驻将超过驻军上限 ${cap.toLocaleString()}` };
  return { ok: true, text: `入驻${c.name}`, note: `驻军 ${c.garrison.toLocaleString()} + 本队 ${a.troops.toLocaleString()} / 上限 ${cap.toLocaleString()}` };
};

/** 从哪些格子可以打到这个敌军：先走到亮格，再打他。射程环内、走得到、停得下且射线通 */
export const approachHexes = (s: TacticalState, a: Army, enemy: Hex): Hex[] => {
  const def = WEAPONS[a.weapon];
  if (!def.attack || a.morale <= 0 || !a.ap || marchMode(a) !== 'normal') return [];
  const maxR = armyRange(s, a);
  const reach = reachable(s, a);
  const out: Hex[] = [];
  for (let dq = -maxR; dq <= maxR; dq++) {
    for (let dr = Math.max(-maxR, -dq - maxR); dr <= Math.min(maxR, -dq + maxR); dr++) {
      const d = Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
      if (d < def.min || d > maxR) continue;
      const h = { q: enemy.q + dq, r: enemy.r + dr };
      const key = hexKey(h);
      if (key === hexKey(a) || !s.tiles[key] || armyAt(s, h)) continue;
      const entry = reach.get(key);
      if (!entry || !entry.path.length) continue;
      if (!canAttack(s, { ...a, q: h.q, r: h.r }, enemy, false)) continue;
      out.push(h);
    }
  }
  return out.sort((x, y) => (reach.get(hexKey(x))!.cost - reach.get(hexKey(y))!.cost) || hexKey(x).localeCompare(hexKey(y)));
};

/** 点当前打不到的敌军的解释；approachHexes 非空时附「先走到亮格」 */
export const attackHint = (s: TacticalState, a: Army, enemy: Hex): string => {
  if (!a.ap) return '本月已行动，下一轮才能攻击';
  if (marchMode(a) !== 'normal') return `${MARCH_NAMES[marchMode(a)]}中，本轮不能主动攻击`;
  const b = armyAt(s, enemy);
  if (!b) return '那里没有敌军';
  if (a.morale <= 0) return '部队已溃退，只能走、进城或待命';
  const def = WEAPONS[a.weapon];
  if (!def.attack) return '辎重队不能攻击';
  const d = distance(a, enemy);
  const approach = approachHexes(s, a, enemy);
  const suffix = approach.length ? '先走到亮格，再打他。' : '这队走不到他身边。';
  const maxR = armyRange(s, a);
  if (a.weapon === 'bow' && d === 1) return `弩兵要隔开才能射，邻格只能弱近战。${approach.length ? '先走到亮格，再射他。' : '这队也走不到射位。'}`;
  if (d >= def.min && d <= maxR && !lineOfSight(s, a, enemy) && !(a.weapon === 'bow' && hasSkill(s, a, 'chuanyang'))) return `中间被山地挡住，射不过去。${suffix}`;
  if (d > maxR) return `${def.name}射程 ${def.min}–${maxR} 格，现在隔 ${d} 格。${suffix}`;
  if (d < def.min) return `${def.name}要隔开才能打，现在太近。${suffix}`;
  return `现在打不到他。${suffix}`;
};

/** 「更多」里一项计略/工事为何不可用；null 即当前可用 */
export const moreBlock = (s: TacticalState, a: Army, action: ArmyAction): string | null => {
  if (action === 'march' || action === 'rush') return marchError(s, a, action);
  if (marchMode(a) !== 'normal') return `${MARCH_NAMES[marchMode(a)]}中，本轮不能执行其他军令`;
  if (!a.ap) return '本月已行动';
  if (action === 'plan') return null;
  if (a.morale <= 0) return '部队已溃退，只能移动、入驻或待命';
  const cost = STRATEGY_COST[action];
  if (cost !== undefined) {
    if (!a.officers[2]) return '这队没有军师';
    if (action === 'fire' && !knowsStrategy(s, a, 'huoji')) return '军师没有火计';
    if (action === 'discord' && !knowsStrategy(s, a, 'lijian')) return '军师没有离间';
    if (action === 'disrupt' && !knowsStrategy(s, a, 'qimou') && !hasSkill(s, a, 'shenji', 'advisor')) return '军师没有奇谋或神机';
    if (a.disrupted > 0) return '受扰乱，计略暂时禁用';
    if (a.morale < 20) return `士气 ${a.morale} 不足 20，先待命或鼓舞`;
    if (cost > 0 && a.energy < cost) return `${STRATEGY_NAMES[action]}要 ${cost} 气力，现在 ${a.energy}。待命可以回复`;
  }
  if (action === 'build' && a.weapon === 'ship') return '舟师不能修筑';
  if (action === 'transfer' && !a.food) return '本队没有携带粮草';
  return null;
};

/** 战法按钮为何不出现（气力/士气/扰乱/兵种）；null 即可放 */
export const tacticBlock = (s: TacticalState, a: Army): string | null => {
  if (a.weapon === 'supply') return '辎重没有战法';
  if (a.disrupted > 0) return `受扰乱，${WEAPONS[a.weapon].tactic}暂时禁用`;
  if (a.energy < 20) return `${WEAPONS[a.weapon].tactic}需要 20 气力，现在 ${a.energy}。待命可以回复`;
  if (a.morale < 20) return `${WEAPONS[a.weapon].tactic}需要 20 士气，现在 ${a.morale}`;
  return null;
};

/** 待命实际收益：两格内完工友军营加成与鼓励特技均受 100 上限约束 */
export const waitGain = (s: TacticalState, a: Army): { energy: number; morale: number; camp: boolean } => {
  const camp = Object.values(s.facilities).some(f => f.faction === a.faction && f.kind === 'camp' && isFacilityComplete(f) && distance(a, f) <= 2);
  return { energy: Math.min(100 - a.energy, 12 + (camp ? 5 : 0)), morale: hasSkill(s, a, 'guli', 'all') ? Math.min(100 - a.morale, 5) : 0, camp };
};

/** 「更多」选中一项后地图上只高亮这条命令的合法格；逐格以 commandError 为准 */
export const strategyTargets = (s: TacticalState, a: Army, more: { action: ArmyAction; facility?: FacilityKind }): Set<string> => {
  const out = new Set<string>();
  if (more.action === 'march' || more.action === 'rush') return new Set([...marchReachable(s, a, more.action)].filter(([, reach]) => reach.path.length).map(([key]) => key));
  if (more.action === 'plan') return out;
  if (!a.ap || moreBlock(s, a, more.action)) return out;
  const near: Hex[] = more.action === 'extinguish' || more.action === 'build' || more.action === 'transfer'
    ? neighbors(a)
    : neighbors(a).flatMap(h => [h, ...neighbors(h)]);
  for (const h of near) {
    if (!s.tiles[hexKey(h)]) continue;
    const error = commandError(s, { type: 'army', armyId: a.id, action: more.action, at: h, facility: more.facility ?? 'barrier' });
    if (!error) out.add(hexKey(h));
  }
  return out;
};

// ---------------------------------------------------------------------------
// 待确认军令的统一视图：确认卡与底栏用同一份 title/notes/按钮
// ---------------------------------------------------------------------------

export interface PendingTacticButton { label: string; disabled: boolean }
export interface PendingView { attackMode?: 'attack' | 'tactic'; attackers?: string[]; title: string; notes: string[]; confirmLabel: string; tactic: PendingTacticButton | null; error: string | null }

/** 把一条待确认军令翻成玩家语言；error 非空时确认键禁用（战局已变化等） */
export const pendingView = (s: TacticalState, cmd: Command): PendingView => {
  const empty: PendingView = { title: '确认执行此军令', notes: [], confirmLabel: '确认', tactic: null, error: null };
  if (cmd.type !== 'army') return { ...empty, error: commandError(s, cmd) };
  const a = s.armies[cmd.armyId];
  const error = commandError(s, cmd);
  if (!a) return { ...empty, error: error ?? '部队已不在' };
  const at = cmd.at;
  const tacticOf = (): PendingTacticButton | null => {
    if (cmd.action !== 'attack' && cmd.action !== 'tactic') return null;
    const block = tacticBlock(s, a);
    const name = WEAPONS[a.weapon].tactic;
    if (cmd.action === 'tactic') return { label: '普通攻击', disabled: false };
    if (block || !canAttack(s, a, at!, true)) return null;
    return { label: `${name} · 20 气力`, disabled: false };
  };
  if (error) return { title: error, notes: [], confirmLabel: '确认', tactic: null, error };
  const notes: string[] = [];
  if (cmd.action === 'attack' && at) {
    const reason = tacticTargetError(a.weapon, !!armyAt(s, at)) ?? tacticBlock(s, a);
    if (reason) notes.push(reason);
  }
  if (cmd.action === 'fortify' || cmd.action === 'stop' || cmd.action === 'cancel-plan') return { ...empty, title: cmd.action === 'fortify' ? '固守阵位' : cmd.action === 'stop' ? '结束本队行动' : '取消路线计划', notes: [cmd.action === 'fortify' ? (a.weapon === 'spear' ? '枪阵迫停邻接敌军，不恢复气力' : '野战承伤降低 15%，不恢复气力') : '不恢复气力'], confirmLabel: '确认' };
  if (!at) {
    if (cmd.action === 'wait') {
      const gain = waitGain(s, a);
      return { title: `待命整队 · 气力 +${gain.energy}`, notes: ['本队本月行动结束，不能再走', gain.camp ? '两格内有友军营，恢复量已计入加成与上限' : '', gain.morale ? `鼓励特技，士气 +${gain.morale}` : ''].filter(Boolean), confirmLabel: '待命', tactic: null, error: null };
    }
    return { ...empty, error: '这条军令没有目标' };
  }
  switch (cmd.action) {
    case 'plan': {
      const path = routeTo(s, { ...a, marchMode: 'normal' }, at);
      const ctx = movementContext(s, { ...a, marchMode: 'normal' });
      const budget = armyMp(s, a.faction, a.weapon, a.officers);
      let turns = 1, remaining = budget, exceedsBudget = false, from = { q: a.q, r: a.r };
      for (const h of path ?? []) {
        const step = ctx.step(from, h)!;
        if (step.cost > budget) exceedsBudget = true;
        if (step.cost > remaining) { turns++; remaining = budget; }
        remaining -= step.cost; from = h;
      }
      return { ...empty, title: `路线计划 · ${at.q},${at.r}`, notes: [`当前路线 ${path?.length ?? 0} 格，${exceedsBudget ? '有路段超过当前常规预算' : `按当前路况普通移动约 ${turns} 轮`}；每轮继续时重算`, `携粮约 ${Math.floor(a.food / Math.max(1, monthlyArmyFood(s, a)))} 轮；不自动发动急行军`], confirmLabel: '保存路线' };
    }
    case 'march':
    case 'rush': {
      const route = marchReachable(s, a, cmd.action).get(hexKey(at))!;
      return { ...empty, title: `${MARCH_NAMES[cmd.action]} · ${route.path.length} 格 · 耗 ${route.cost} · 余 ${marchBudget(s, a, cmd.action) - route.cost}`,
        notes: [`地形 ${route.terrain} + 牵制/警戒 ${route.pressure} = ${route.spent}`, '本轮不能主动攻击、入驻或执行其他军令', ...(cmd.action === 'rush' && marchMode(a) !== 'rush' ? ['气力 −20 · 士气 −10'] : []), ...(route.stopped ? ['接敌迫停，剩余移动力清零'] : [])], confirmLabel: '出发' };
    }
    case 'move': {
      const hint = moveHint(s, a, at);
      return { title: hint.text, notes: [hint.note ?? ''].filter(Boolean), confirmLabel: '出发', tactic: null, error: null };
    }
    case 'attack':
    case 'surround':
    case 'tactic': {
      const b = armyAt(s, at);
      const facility = facilityAt(s, at);
      const cityId = s.tiles[hexKey(at)]?.cityId;
      const targetName = b ? armyName(s, b) : facility ? FACILITIES[facility.kind].name : cityId ? s.game.cities[cityId].name : '目标';
      const title = cmd.action === 'tactic' ? `${WEAPONS[a.weapon].tactic} · ${targetName}` : `普攻 ${targetName}`;
      notes.unshift(attackPreview(s, a, at, cmd.action === 'tactic'));
      const attackers = surroundAttackers(s, a, at).map(unit => armyName(s, unit));
      if (cmd.action === 'surround') {
        return { title: `围攻 ${targetName}`, notes: [`${attackers.join('、')}依次普攻，各耗本月行动`], confirmLabel: '围攻', tactic: null, error: null };
      }
      const confirmLabel = cmd.action === 'attack' ? '普通攻击' : `${WEAPONS[a.weapon].tactic} · 20 气力`;
      return { title, notes, confirmLabel, attackMode: cmd.action, attackers, tactic: tacticOf(), error: null };
    }
    case 'enter': {
      const hint = enterHint(s, a, at);
      return { title: hint.text, notes: [hint.note ?? ''].filter(Boolean), confirmLabel: hint.text.startsWith('占领') ? '占领' : '进城', tactic: null, error: null };
    }
    case 'fire': {
      const b = armyAt(s, at);
      const duration = hasSkill(s, a, 'liaoyuan', 'advisor') ? '三' : '两';
      const rate = b ? ignitionRate(s, a, b) : 0;
      notes.push(b ? `成功率 ${Math.round(strategyChance(s, a, b, cmd.action) * 100)}% · 初始火伤 ${Math.round(rate * 1000) / 10}% · 燃烧${duration}个月` : `点燃此处，火焰燃烧${duration}个月`);
      const spread = fireSpread(s, a, at);
      if (spread.length) notes.push(`赤焰将引燃相邻 ${spread.length} 格空地`);
      return { title: `火计 · ${b ? armyName(s, b) : '点燃地格'}`, notes, confirmLabel: '纵火', tactic: null, error: null };
    }
    case 'discord': {
      const b = armyAt(s, at)!;
      notes.push(`成功率 ${Math.round(strategyChance(s, a, b, cmd.action) * 100)}% · 耗 20 气力与本月行动`);
      return { title: `离间 ${armyName(s, b)}`, notes, confirmLabel: '离间', tactic: null, error: null };
    }
    case 'disrupt': {
      const b = armyAt(s, at)!;
      notes.push(`成功率 ${Math.round(strategyChance(s, a, b, cmd.action) * 100)}% · 耗 25 气力 · 敌军下次行动移动减半、禁用战法`);
      return { title: `扰乱 ${armyName(s, b)}`, notes, confirmLabel: '扰乱', tactic: null, error: null };
    }
    case 'rally': {
      const b = armyAt(s, at)!;
      notes.push(`士气 ${b.morale} → ${Math.min(100, b.morale + 10)} · 溃退可复原 · 耗 20 气力`);
      return { title: `鼓舞 ${armyName(s, b)}`, notes, confirmLabel: '鼓舞', tactic: null, error: null };
    }
    case 'extinguish':
      return { title: '扑灭火焰', notes: ['消耗本月行动'], confirmLabel: '灭火', tactic: null, error: null };
    case 'build': {
      const kind = cmd.facility ?? 'barrier';
      const def = FACILITIES[kind];
      notes.push(`费金 ${buildCost(s, a.faction, def.cost).toLocaleString()} · 工期 ${def.steps} 个月 · 消耗本月行动`);
      notes.push('开工后月结自动施工，完工后生效');
      return { title: `修筑${def.name}`, notes, confirmLabel: '开工', tactic: null, error: null };
    }
    case 'transfer': {
      const b = armyAt(s, at);
      const target = b ?? facilityAt(s, at)!;
      const amount = transferAmount(a, target);
      notes.push(`本队余粮 ${(a.food - amount).toLocaleString()} · 交给${b ? armyName(s, b) : '粮站'}`);
      notes.push(b ? '双方本月行动结束，剩余移动力清零' : '本队本月行动结束，剩余移动力清零');
      return { title: `运粮补给 ${amount.toLocaleString()}`, notes, confirmLabel: '运粮补给', tactic: null, error: null };
    }
    default:
      return { ...empty, error: '未知军令' };
  }
};
