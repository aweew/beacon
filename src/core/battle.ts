import { earnExperience } from './experience';
import { creditBattle } from './battle-record';
import { BATTLE_PLANS, resolveSiege, type BattlePlan, type SiegeRound } from './siege';
import { armyPower, armySkill, armySkillNotes, distributeLosses, evaluateClash, formationError, formationMembers, selectFormation, type ArmyContext, type Formation } from './skill-battle';
import { skillValue } from './skills';
import { City, FactionId, General, GameState, TerrainId, TroopMix } from './types';
import { addGarrisonMix, addMerit, deployCap, effStats, isFactionLord, logLine, cityGenerals, removeGarrisonMix, sweepOrphanNodes } from './engine';
import { routeTerrain, tierOfCity } from './data';
import { TERRAINS, TROOP_ORDER, apportionMix, combineMixes, mixTotal, recruitBias, terrainNotes } from './units';
import { fmtNum } from './format';

// ---------- 单挑 ----------

/** 单挑回合的结构化事件：供 UI 演出（暴击切镜、终结斩印、音效分派），文本仍是唯一战报来源 */
export interface DuelEvent {
  kind: 'attack' | 'heavy' | 'crit' | 'guard' | 'taunt' | 'miss';
  side: 'A' | 'B';
  /** 实际造成的伤害（含护卫减伤后），0 表示未伤及 */
  dmg: number;
  /** 该击是否将对方打至力竭（终结一击） */
  fatal?: boolean;
}

export interface DuelRound {
  text: string;
  hpA: number;
  hpB: number;
  event?: DuelEvent;
}

export interface DuelReport {
  aId: string; // 挑战方（进攻方）武将
  bId: string; // 应战方（守城方）武将
  rounds: DuelRound[];
  winner: 'A' | 'B' | 'draw';
  outcomeText: string; // 败者下场
}

type Move = 'attack' | 'heavy' | 'guard' | 'taunt';

function pickMove(s: GameState): Move {
  const r = s.rng.next();
  if (r < 0.5) return 'attack';
  if (r < 0.68) return 'heavy';
  if (r < 0.85) return 'guard';
  return 'taunt';
}

function computeDamage(
  s: GameState,
  self: General,
  selfWar: number,
  oppWar: number,
  oppName: string,
  move: Move,
  oppGuarding: boolean,
  tauntOnSelf: boolean,
): { dmg: number; text: string; kind: DuelEvent['kind'] } {
  const name = self.name;
  if (move === 'taunt') {
    return { dmg: 0, text: `${name}阵前纵马搦战，厉声斥骂，${oppName}军心动摇！`, kind: 'taunt' };
  }
  if (move === 'guard') {
    return { dmg: 0, text: `${name}勒马横刀，守住架势。`, kind: 'guard' };
  }
  let base = (selfWar / 11) * s.rng.range(0.85, 1.15) * (1 + (selfWar - oppWar) / 400);
  const fearless = self.skills.includes('wushuang');
  const riposte = tauntOnSelf && self.skills.includes('xiaoyong');
  let verb = '奋力劈砍';
  if (move === 'heavy') {
    if (!riposte && !self.skills.includes('menglie') && s.rng.chance(.25)) {
      return { dmg: 0, text: `${name}蓄力重击，却扑了个空！`, kind: 'miss' };
    }
    base *= 1.9;
    verb = `抡兵器${skillValue(self, 'menglie') ? '猛烈' : '全力'}重击`;
  }
  const critP = Math.min(.25, Math.max(0, .05 + (selfWar - oppWar) * .002));
  const crit = riposte || s.rng.chance(critP);
  if (crit) base *= 1.7;
  if (oppGuarding && !fearless) base *= 0.35;
  if (tauntOnSelf && !fearless && !riposte) base *= 0.75;
  const dmg = Math.max(1, Math.round(base));
  let text = `${name}拍马挺${move === 'heavy' ? '锤' : '枪'}，向${oppName}${verb}${crit ? '，趁其不备一刀砍中——暴击！' : '。'}`;
  if (fearless && (oppGuarding || tauntOnSelf)) text += '（无双破招）';
  else if (riposte) text += '（骁勇反击）';
  else if (oppGuarding) text += `（被架开，伤害大减）`;
  return { dmg, text, kind: crit ? 'crit' : move === 'heavy' ? 'heavy' : 'attack' };
}

/** 模拟一场单挑，返回完整回合记录供 UI 演出 */
export function simulateDuel(s: GameState, a: General, b: General): DuelReport {
  const warA = effStats(s, a).war;
  const warB = effStats(s, b).war;
  const maxA = Math.round(100 + warA * 0.8);
  const maxB = Math.round(100 + warB * 0.8);
  let hpA = maxA;
  let hpB = maxB;
  const rounds: DuelRound[] = [];
  const protectedOnce = new Set<string>();
  /** 每场单挑每人只能靠护卫挡下一次致命攻击 */
  const takeHit = (target: General, hp: number, hit: ReturnType<typeof computeDamage>): number => {
    if (hit.dmg >= hp && target.skills.includes('huwei') && !protectedOnce.has(target.id)) {
      protectedOnce.add(target.id);
      hit.text += '（护卫救险，保住最后一点体力）';
      return hp - 1;
    }
    return Math.min(hp, hit.dmg);
  };

  for (let r = 1; r <= 24 && hpA > 0 && hpB > 0; r++) {
    const mvA = pickMove(s);
    const mvB = pickMove(s);
    // 架势先置位：guard 挡住本回合对方的那次攻击
    const aGuard = mvA === 'guard';
    const bGuard = mvB === 'guard';

    // A 对 B
    const resA = computeDamage(s, a, warA, warB, b.name, mvA, bGuard, mvB === 'taunt');
    const dealtA = takeHit(b, hpB, resA);
    hpB = Math.max(0, hpB - dealtA);
    rounds.push({ text: resA.text, hpA, hpB, event: { kind: resA.kind, side: 'A', dmg: dealtA, fatal: hpB <= 0 && dealtA > 0 } });
    if (hpA <= 0 || hpB <= 0) break;

    // B 对 A
    const resB = computeDamage(s, b, warB, warA, a.name, mvB, aGuard, mvA === 'taunt');
    const dealtB = takeHit(a, hpA, resB);
    hpA = Math.max(0, hpA - dealtB);
    rounds.push({ text: resB.text, hpA, hpB, event: { kind: resB.kind, side: 'B', dmg: dealtB, fatal: hpA <= 0 && dealtB > 0 } });
  }

  let winner: 'A' | 'B' | 'draw';
  if (hpA <= 0 && hpB <= 0) winner = 'draw';
  else if (hpB <= 0) winner = 'A';
  else if (hpA <= 0) winner = 'B';
  else winner = hpA / maxA >= hpB / maxB ? 'A' : 'B';

  let outcomeText: string;
  if (winner === 'draw') {
    outcomeText = '两将大战数十回合，不分胜败，各自勒马而回。';
  } else {
    const loser = winner === 'A' ? b : a;
    const winG = winner === 'A' ? a : b;
    if (s.rng.chance(0.5)) {
      loser.dead = true;
      loser.cityId = null;
      outcomeText = `${loser.name}竟于阵前被${winG.name}刺于马下！`;
    } else {
      outcomeText = `${loser.name}败阵而走，仓皇退出战场。`;
    }
  }
  return { aId: a.id, bId: b.id, rounds, winner, outcomeText };
}

// ---------- 战力计算 ----------

/** 与实际结算共用的确定性单路估值 */
export const roughPower = (s: GameState, c: City, troops = c.garrison, terrain = c.terrain): number =>
  armyPower(s, { city: c, troops, terrain, defending: false, siege: true, formation: selectFormation(s, c, troops, terrain) });

/** 守方估值包含兵种、城防与编组 */
export const roughDefensePower = (s: GameState, c: City): number =>
  armyPower(s, { city: c, troops: c.garrison, terrain: c.terrain, defending: true, siege: false, formation: selectFormation(s, c, c.garrison, c.terrain, true) });

/** 兼容单路战力调用 */
export const forcePower = (s: GameState, c: City, troops: number, terrain: TerrainId, siege = false): number =>
  armyPower(s, { city: c, troops, terrain, defending: false, siege, formation: selectFormation(s, c, troops, terrain) }) * s.rng.range(.92, 1.08);

/** 兼容守城战力调用 */
export const defensePower = (s: GameState, c: City, duelBonus: number): number => roughDefensePower(s, c) * duelBonus * s.rng.range(.92, 1.08);

/** 会攻估值不读取随机源，与战斗共用谋略对抗 */
export const previewAttack = (s: GameState, forces: AttackForce[], to: City) => {
  const armies = forces.map((f): ArmyContext => ({ city: s.cities[f.fromId], troops: f.troops, terrain: routeTerrain(s.cities[f.fromId], to), defending: false, siege: to.kind === 'city', formation: f.formation ?? selectFormation(s, s.cities[f.fromId], f.troops, routeTerrain(s.cities[f.fromId], to)) }));
  const defender: ArmyContext = { city: to, troops: to.garrison, terrain: to.terrain, defending: true, siege: false, formation: selectFormation(s, to, to.garrison, to.terrain, true) };
  return { ...evaluateClash(s, armies, defender), armies, defender };
};

/** 守方损失分配：驻军按构成比例先承伤，民兵补足其外（克城时民兵闻风而散，另行处置） */
export function applyDefenderLosses(to: City, dLoss: number): void {
  const fromGarrison = Math.min(to.garrison, dLoss);
  removeGarrisonMix(to, fromGarrison);
  to.reserve = Math.max(0, to.reserve - (dLoss - fromGarrison));
}

/** 武将佩宝被缴入某势力府库（被俘/归降时） */
function confiscateTreasures(s: GameState, g: General, factionId: FactionId): void {
  for (const t of Object.values(s.treasures)) {
    if (t.holder.type === 'held' && t.holder.generalId === g.id) {
      t.holder = { type: 'stash', factionId };
    }
  }
}

/** 武将阵亡：佩宝遗失于战场城下（成为该城隐藏宝物，日后可再搜索出土） */
function loseTreasuresOnField(s: GameState, g: General, cityId: string): void {
  for (const t of Object.values(s.treasures)) {
    if (t.holder.type === 'held' && t.holder.generalId === g.id) {
      t.holder = { type: 'hidden', cityId };
    }
  }
}

// ---------- 战斗结算 ----------

/** 一路出兵：某城出若干兵 */
export interface AttackForce {
  formation?: Formation;
  fromId: string;
  troops: number;
}

export interface BattleReport {
  rounds: SiegeRound[];
  plan: BattlePlan;
  initialDefense: number;
  initialDefenders: number;
  forces: AttackForce[];
  fromId: string; // 主城（出兵最多者），掠资与武将随行以此为准
  toId: string;
  attacker: FactionId;
  defender: FactionId | null;
  troops: number; // 总兵力
  duel: DuelReport | null;
  attackerLoss: number;
  defenderLoss: number;
  captured: boolean;
  lines: string[];
}

export interface AttackResult {
  ok: boolean;
  msg?: string;
  report?: BattleReport;
}

/** 运行时统计（模拟与调试用） */
export const battleStats = {
  attempts: 0,
  captures: 0,
  ratios: [] as number[],
  log: [] as { t: number; attacker: string; to: string; ratio: number; captured: boolean }[],
};

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

/**
 * 一次完整进攻（可多路会攻）：可选单挑 → 战力结算 → 伤亡/占城/俘虏处置。
 * 直接修改 GameState，并写入日志；返回战报供 UI 演出。
 */
export function tryAttack(s: GameState, forcesIn: AttackForce[], toId: string, wantDuel: boolean, plan: BattlePlan = 'balanced'): AttackResult {
  if (!Object.hasOwn(BATTLE_PLANS, plan)) return { ok: false, msg: '作战方略不存在' };
  const to = s.cities[toId];
  if (!to) return { ok: false, msg: '城池不存在' };
  if (forcesIn.length === 0) return { ok: false, msg: '未出兵' };
  const forces: AttackForce[] = [];
  const seen = new Set<string>();
  for (const f of forcesIn) {
    const from = s.cities[f.fromId];
    if (!from) return { ok: false, msg: '城池不存在' };
    if (from.owner !== s.cities[forcesIn[0].fromId]?.owner) return { ok: false, msg: '会攻必须来自同一势力' };
    if (from.owner === null) return { ok: false, msg: '无主之城不能出兵' };
    if (!from.neighbors.includes(toId)) return { ok: false, msg: `${from.name}与目标不相邻` };
    if (to.owner === from.owner) return { ok: false, msg: '不能攻打自己人' };
    if (!Number.isFinite(f.troops) || Math.round(f.troops) <= 0 || f.troops > from.garrison) {
      return { ok: false, msg: '兵力不合法' };
    }
    // 城池出兵不得超过驻地诸将指挥上限之和；副城关隘港口无将，按定额出兵
    const cap = deployCap(s, f.fromId);
    if (Math.round(f.troops) > cap) {
      return {
        ok: false,
        msg:
          from.kind === 'city'
            ? `${from.name}诸将指挥上限共 ${fmtTroops(cap)}，不可率兵 ${fmtTroops(f.troops)}`
            : `${from.name}乃${from.kind === 'fort' ? '副城' : from.kind === 'pass' ? '关隘' : '港口'}，出兵额 ${fmtTroops(cap)}，不可率兵 ${fmtTroops(f.troops)}`,
      };
    }
    if (seen.has(f.fromId)) return { ok: false, msg: '同城重复出兵' };
    seen.add(f.fromId);
    const formation = f.formation ?? selectFormation(s, from, f.troops, routeTerrain(from, to));
    const error = formationError(s, from, formation);
    if (error) return { ok: false, msg: error };
    forces.push({ fromId: f.fromId, troops: Math.round(f.troops), formation });
  }

  const main = forces.slice().sort((a, b) => b.troops - a.troops)[0];
  const from = s.cities[main.fromId];
  const attacker = from.owner as FactionId;
  const defender = to.owner;
  const totalTroops = forces.reduce((t, f) => t + f.troops, 0);
  const lines: string[] = [];
  let duel: DuelReport | null = null;
  let atkBonus = 1;
  let defBonus = 1;

  const defenseFormation = selectFormation(s, to, to.garrison, to.terrain, true);
  const defeated = new Set<string>();
  const defendingGenerals = cityGenerals(s, toId).filter((g) => g.faction === defender);

  // 1) 单挑：联军中武力最高者出阵挑战
  if (wantDuel && defender !== null) {
    const aGens = forces
      .flatMap((f) => formationMembers(s, { leader: f.formation?.leader, deputy: f.formation?.deputy }))
      .sort((x, y) => effStats(s, y).war - effStats(s, x).war);
    const bGens = formationMembers(s, { leader: defenseFormation.leader, deputy: defenseFormation.deputy }).sort((x, y) => effStats(s, y).war - effStats(s, x).war);
    const a = aGens[0];
    const b = bGens[0];
    if (a && b) {
      // 主公无忠诚一说：应战与否不涉忠诚考量
      const acceptP = clamp(0.25 + effStats(s, b).war / 250 + (isFactionLord(s, b) ? 0 : (b.loyalty - 50) / 300), 0.1, 0.95);
      if (s.rng.chance(acceptP)) {
        duel = simulateDuel(s, a, b);
        lines.push(`${a.name} 单挑 ${b.name}：${duel.outcomeText}`);
        logLine(s, 'duel', `[单挑] ${a.name} vs ${b.name} —— ${duel.outcomeText}`);
        if (duel.winner !== 'draw') {
          const loser = duel.winner === 'A' ? b : a;
          defeated.add(loser.id);
          addMerit(s, duel.winner === 'A' ? a : b, 2); // 阵前夺旗，功勋+2
          if (loser.dead) loseTreasuresOnField(s, loser, toId); // 阵亡者佩宝遗失城下，日后仍可搜得
          if (attacker === s.playerFaction) {
            s.stats.duels += 1;
            if (duel.winner === 'A') s.stats.duelWins += 1;
            if (duel.winner === 'A' && loser.dead) s.stats.duelKills += 1;
          }
          if (duel.winner === 'A') {
            atkBonus = 1.12 + skillValue(a, 'fenwei');
            from.morale = Math.min(100, from.morale + 6);
            to.morale = Math.max(5, to.morale - 10);
          } else {
            defBonus = 1.12 + skillValue(b, 'fenwei');
            to.morale = Math.min(100, to.morale + 6);
            from.morale = Math.max(5, from.morale - 10);
          }
        }
      } else {
        lines.push(`${b.name} 出了阵来，却拒不出战。`);
      }
    }
  }

  // 2) 战力对比：各路出兵战力之和 vs 城防
  //    各路按来路地形折算（水程为水路，陆路查道路配表）；攻城时弓兵另得压制加成
  const remaining = (formation: Formation): Formation => Object.fromEntries(Object.entries(formation).filter(([, id]) => !defeated.has(id)));
  const armies: ArmyContext[] = forces.map((f) => ({ city: s.cities[f.fromId], troops: f.troops, terrain: routeTerrain(s.cities[f.fromId], to), defending: false, siege: to.kind === 'city', formation: remaining(f.formation!) }));
  const defenderArmy: ArmyContext = { city: to, troops: to.garrison, terrain: to.terrain, defending: true, siege: false, formation: remaining(defenseFormation) };
  const clash = evaluateClash(s, armies, defenderArmy, () => s.rng.next(), atkBonus, defBonus);
  const ratio = clash.ratio;
  lines.push(...clash.lines);
  for (const army of [...armies, defenderArmy]) {
    lines.push(`${army.city.name}编组：${formationMembers(s, army.formation).map((g) => g.name).join('、') || '无将'}；特技：${armySkillNotes(s, army).join('；') || '无战斗特技'}`);
  }
  for (const f of forces) for (const g of formationMembers(s, f.formation!)) g.acted = true;
  const routeTerrains = armies.map((a) => a.terrain);
  const joinedWeights = combineMixes(armies.map((a) => apportionMix(a.troops, a.city.mix)));

  const defTotal = to.garrison + to.reserve; // 守军总数：驻军 + 民兵
  const initialDefense = to.defense;
  const initialDefenders = defTotal;
  const siege = resolveSiege({ attackers: totalTroops, defenders: defTotal, ratio, defense: to.defense,
    attackerMorale: Math.round(armies.reduce((sum, army) => sum + army.city.morale * army.troops, 0) / totalTroops),
    defenderMorale: to.morale, plan });
  let aLoss = siege.attackerLoss;
  let dLoss = siege.defenderLoss;
  const captured = siege.captured;
  for (const army of armies) creditBattle(formationMembers(s, army.formation), { battles: 1, captures: Number(captured) });
  creditBattle(formationMembers(s, defenderArmy.formation), { battles: 1, victories: Number(!captured) });
  to.defense = siege.wall;
  const losses = distributeLosses(aLoss, forces.map((f) => f.troops)).map((loss, i) => Math.round(loss * (1 - Math.min(.2, clash.attackerReduction[i] + (!captured ? armySkill(s, armies[i].formation, 'duanhou') : 0)))));
  aLoss = losses.reduce((sum, loss) => sum + loss, 0);
  dLoss = Math.round(dLoss * (1 - Math.min(.2, clash.defenderReduction + armySkill(s, defenderArmy.formation, 'jianbi'))));
  // 将技能减伤按回合基础伤亡分配，演出累计人数必须等于实际写回
  const roundALoss = distributeLosses(aLoss, siege.rounds.map((r) => r.attackerLoss));
  const roundDLoss = distributeLosses(dLoss, siege.rounds.map((r) => r.defenderLoss));
  let remainingAttackers = totalTroops;
  let remainingDefenders = defTotal;
  siege.rounds.forEach((round, i) => {
    round.attackerLoss = roundALoss[i];
    round.defenderLoss = roundDLoss[i];
    remainingAttackers -= round.attackerLoss;
    remainingDefenders -= round.defenderLoss;
    round.attackers = remainingAttackers;
    round.defenders = remainingDefenders;
    lines.push(`第${round.round}轮 · ${round.phase}：攻方伤亡${round.attackerLoss}，守方伤亡${round.defenderLoss}，城防余${round.wall}。`);
  });
  if (captured && defTotal > dLoss) lines.push(`守军 ${fmtTroops(defTotal - dLoss)} 人溃散（不计入伤亡）。`);
  battleStats.attempts++;
  battleStats.ratios.push(ratio);
  battleStats.log.push({ t: s.turnCount, attacker, to: toId, ratio, captured });

  // 3) 结算：出兵按构成抽减并记录构成（克城/退兵以此继承）
  const removedComps = forces.map((f) => removeGarrisonMix(s.cities[f.fromId], f.troops));
  // 只分摊减伤后的真实兵损，避免每路会攻都领取全额战果。
  const kills = distributeLosses(dLoss, forces.map(f => f.troops));
  armies.forEach((army, i) => {
    for (const g of formationMembers(s, army.formation)) earnExperience(g, s.turnCount, kills[i], removedComps[i]);
  });
  const defenders = { ...to.mix, inf: to.mix.inf + to.reserve };
  if (defTotal) {
    for (const g of formationMembers(s, defenderArmy.formation)) earnExperience(g, s.turnCount, aLoss, defenders);
  }
  const joined = combineMixes(removedComps); // 联军构成
  applyDefenderLosses(to, dLoss);
  // 战争伤亡折损人口：守城方损失更重，攻方主城承担己方伤亡
  if (to.kind === 'city') to.population = Math.max(5000, to.population - Math.round(dLoss * 0.35));
  if (from.kind === 'city') from.population = Math.max(5000, from.population - Math.round(aLoss * 0.3));
  const defName = defender ? s.factions[defender].name : '守军';
  const fromNames = forces.map((f) => s.cities[f.fromId].name).join('、');
  // 地形战况：来路地形对联军构成的影响 + 守地地形对守军的影响
  const seenTerrain = new Set<TerrainId>();
  for (const terrain of routeTerrains) {
    if (seenTerrain.has(terrain)) continue;
    seenTerrain.add(terrain);
    const notes = terrainNotes(joinedWeights, terrain);
    lines.push(
      notes.length
        ? `是役路出${TERRAINS[terrain].name}：${notes.join('、')}。`
        : `是役路出${TERRAINS[terrain].name}，诸军行军无阻。`,
    );
  }
  const defNotes = terrainNotes(to.mix, to.terrain, 2);
  lines.push(
    defNotes.length
      ? `${to.name}凭${TERRAINS[to.terrain].name}为守：${defNotes.join('、')}。`
      : `${to.name}守军凭${TERRAINS[to.terrain].name}城据守。`,
  );
  lines.push(`${s.factions[attacker].name} ${fromNames}联军共 ${fmtTroops(totalTroops)} 攻${to.name}，苦战一场。`);
  lines.push(`攻方伤亡 ${fmtTroops(aLoss)}，守方（${defName}）伤亡 ${fmtTroops(dLoss)}。`);

  if (captured) {
    battleStats.captures++;
    if (attacker === s.playerFaction) s.stats.captures += 1;
    // 克城之功：参战诸城守将各 +5 功勋
    for (const f of forces) {
      for (const g of cityGenerals(s, f.fromId)) {
        if (g.faction === attacker) addMerit(s, g, 5);
      }
    }
    // 占城
    to.owner = attacker;
    to.morale = 50;
    // 克城驻军即联军残兵，构成随联军（构成之和非空方可按比例分摊）
    const survivors = Math.max(0, totalTroops - aLoss);
    to.garrison = survivors;
    to.mix =
      mixTotal(joined) > 0
        ? apportionMix(survivors, joined)
        : apportionMix(survivors, recruitBias(to));
    // 民兵无主依附，城破则闻风而散
    if (to.reserve > 0) {
      lines.push(`${to.name} 城中民兵 ${fmtTroops(to.reserve)} 人闻风而散。`);
      to.reserve = 0;
    }
    // 主城武将入城镇守（否则占领军是无将乌合，转瞬得而复失）：仅城池受此礼
    if (to.kind === 'city') {
      // 主城 >=3 将抽 2，恰 2 将抽 1，仅 1 将不动（本城仍需镇守）
      const srcGens = cityGenerals(s, main.fromId).filter((g) => g.faction === attacker).sort((x, y) => Number(!formationMembers(s, main.formation!).includes(x)) - Number(!formationMembers(s, main.formation!).includes(y)) || effStats(s, y).lead - effStats(s, x).lead);
      const moveCount = srcGens.length >= 3 ? 2 : srcGens.length === 2 ? 1 : 0;
      for (const m of srcGens.slice(0, moveCount)) m.cityId = toId;
    }
    // 副城随主城俱陷：主城易主，其副城皆归胜方
    for (const n of Object.values(s.cities)) {
      if (n.kind === 'fort' && n.mainId === toId) n.owner = attacker;
    }
    if (defender !== null) {
      const KIND: Record<string, string> = { fort: '副城', pass: '关隘', port: '港口' };
      // 掠资三成，归主城（副城关隘港口本无府库）
      let lootGold = 0;
      let lootFood = 0;
      if (to.kind === 'city') {
        lootGold = Math.round(to.gold * 0.3);
        lootFood = Math.round(to.food * 0.3);
        to.gold -= lootGold;
        to.food -= lootFood;
        from.gold += lootGold;
        from.food += lootFood;
      }
      // 守将处置：逃散或成为俘虏
      for (const g of defendingGenerals.filter((g) => !g.dead)) {
        if (s.rng.chance(0.6)) {
          const mates = g.faction
            ? to.neighbors.map((n) => s.cities[n]).filter((n) => n.owner === g.faction && n.kind === 'city')
            : [];
          if (mates.length) {
            g.cityId = s.rng.pick(mates).id;
          } else {
            g.captive = true; // 无处可逃，被俘
            confiscateTreasures(s, g, attacker); // 被俘者佩宝缴入胜方府库
          }
        } else {
          g.captive = true;
          confiscateTreasures(s, g, attacker);
        }
      }
      if (to.kind === 'city') {
        lines.push(`${to.name} 已陷落！入城清点：得钱 ${fmtTroops(lootGold)}、粮 ${fmtTroops(lootFood)}。`);
      } else {
        lines.push(`${to.name}（${KIND[to.kind] ?? to.kind}）已易主！`);
      }
      logLine(s, 'battle', `[攻克] ${s.factions[attacker].name} 夺取 ${to.name}（守军溃散，或将被俘，或逃散）`);
    } else {
      lines.push(`${to.name} 无主，就此平定。`);
      logLine(s, 'battle', `[攻克] ${s.factions[attacker].name} 收复无主之城 ${to.name}`);
    }
    sweepOrphanNodes(s);
  } else {
    // 守御之功：击退来犯，守城诸将各 +1 功勋
    if (defender !== null) {
      for (const g of cityGenerals(s, toId)) {
        if (g.faction === defender) addMerit(s, g, 1);
      }
    }
    // 败退残军按各城出兵比例退回
    forces.forEach((f, i) => {
      addGarrisonMix(s.cities[f.fromId], f.troops - losses[i], removedComps[i]);
    });
    to.morale = Math.max(5, to.morale - 6);
    lines.push(`攻城未下，残军退回${fromNames}。`);
    logLine(s, 'battle', `[野战] ${s.factions[attacker].name} 攻${to.name}失利，退走`);
  }
  logLine(s, 'battle', `${s.year}年${s.month}月 ${lines.join(' ')}`);

  return {
    ok: true,
    report: { rounds: siege.rounds, plan, initialDefense, initialDefenders, forces, fromId: main.fromId, toId, attacker, defender, troops: totalTroops, duel, attackerLoss: aLoss, defenderLoss: dLoss, captured, lines },
  };
}

/** 兵力/钱粮展示完整数字，统一千分位分隔（实现见 core/format） */
export const fmtTroops = fmtNum;
