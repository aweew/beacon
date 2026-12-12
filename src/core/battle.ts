import { City, FactionId, General, GameState } from './types';
import { addMerit, deployCap, effStats, logLine, cityGenerals, sweepOrphanNodes } from './engine';

// ---------- 单挑 ----------

export interface DuelRound {
  text: string;
  hpA: number;
  hpB: number;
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
): { dmg: number; text: string } {
  const name = self.name;
  if (move === 'taunt') {
    return { dmg: 0, text: `${name}阵前纵马搦战，厉声斥骂，${oppName}军心动摇！` };
  }
  if (move === 'guard') {
    return { dmg: 0, text: `${name}勒马横刀，守住架势。` };
  }
  let base = (selfWar / 11) * s.rng.range(0.85, 1.15) * (1 + (selfWar - oppWar) / 400);
  if (self.skills.includes('wushuang')) base *= 1.25;
  let verb = '奋力劈砍';
  if (move === 'heavy') {
    if (s.rng.chance(0.25)) {
      return { dmg: 0, text: `${name}蓄力重击，却扑了个空！` };
    }
    base *= 1.9;
    verb = '抡兵器全力重击';
  }
  const critP = Math.min(0.25, Math.max(0, 0.05 + (selfWar - oppWar) * 0.002));
  const crit = s.rng.chance(critP);
  if (crit) base *= 1.7;
  if (oppGuarding) base *= 0.35;
  if (tauntOnSelf) base *= 0.75;
  const dmg = Math.max(1, Math.round(base));
  let text = `${name}拍马挺${move === 'heavy' ? '锤' : '枪'}，向${oppName}${verb}${crit ? '，趁其不备一刀砍中——暴击！' : '。'}`;
  if (oppGuarding) text += `（被架开，伤害大减）`;
  return { dmg, text };
}

/** 模拟一场单挑，返回完整回合记录供 UI 演出 */
export function simulateDuel(s: GameState, a: General, b: General): DuelReport {
  const warA = effStats(s, a).war;
  const warB = effStats(s, b).war;
  const maxA = Math.round(100 + warA * 0.8);
  const maxB = Math.round(100 + warB * 0.8);
  let hpA = maxA;
  let hpB = maxB;
  let tauntA = 0; // A 对 B 的士气压制剩余回合
  let tauntB = 0;
  const rounds: DuelRound[] = [];

  for (let r = 1; r <= 24 && hpA > 0 && hpB > 0; r++) {
    const mvA = pickMove(s);
    const mvB = pickMove(s);
    // 架势先置位：guard 挡住本回合对方的那次攻击
    const aGuard = mvA === 'guard';
    const bGuard = mvB === 'guard';

    if (mvA === 'taunt') tauntB = 1;
    if (mvB === 'taunt') tauntA = 1;

    // A 对 B
    const resA = computeDamage(s, a, warA, warB, b.name, mvA, bGuard, tauntB > 0);
    if (tauntB > 0) tauntB--;
    hpB = Math.max(0, hpB - resA.dmg);
    rounds.push({ text: resA.text, hpA, hpB });
    if (hpA <= 0 || hpB <= 0) break;

    // B 对 A
    const resB = computeDamage(s, b, warB, warA, a.name, mvB, aGuard, tauntA > 0);
    if (tauntA > 0) tauntA--;
    hpA = Math.max(0, hpA - resB.dmg);
    rounds.push({ text: resB.text, hpA, hpB });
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

function topLeaders(s: GameState, cityId: string, n: number): General[] {
  return cityGenerals(s, cityId)
    .slice()
    .sort((x, y) => effStats(s, y).lead - effStats(s, x).lead)
    .slice(0, n);
}

export function roughPower(s: GameState, c: City, troops: number = c.garrison): number {
  const gens = topLeaders(s, c.id, 3);
  const lead = gens.length ? gens.reduce((t, g) => t + effStats(s, g).lead, 0) / gens.length : 40;
  return troops * (lead / 100) * (1 + c.defense / 1000);
}

/** 一路出兵战力（含技能修正与攻城器械士气） */
export function forcePower(s: GameState, from: City, troops: number): number {
  const gens = topLeaders(s, from.id, 3);
  const base = gens.length
    ? gens.reduce((t, g) => {
        const e = effStats(s, g);
        return t + e.lead * 0.6 + e.war * 0.4;
      }, 0) / gens.length
    : 35;
  let moraleF = 0.6 + from.morale / 250;
  if (gens.some((g) => g.skills.includes('guli'))) moraleF *= 1.1;
  let power = (base / 100) * troops * moraleF * s.rng.range(0.92, 1.08);
  if (gens.some((g) => g.skills.includes('liannu'))) power *= 1.12;
  if (gens.some((g) => g.skills.includes('huoji'))) {
    const maxInt = gens.reduce((t, g) => Math.max(t, effStats(s, g).int), 0);
    power *= maxInt >= 70 ? 1.18 : 0.95;
  }
  return power * 1.1; // 1.1 = 攻城器械士气
}

/** 守方战力（含城防、伏兵；无主城守军是乌合之众） */
export function defensePower(s: GameState, to: City, duelBonus: number): number {
  const gens = topLeaders(s, to.id, 3);
  const base = gens.length
    ? gens.reduce((t, g) => {
        const e = effStats(s, g);
        return t + e.lead * 0.6 + e.war * 0.4;
      }, 0) / gens.length
    : 40;
  let moraleF = 0.6 + to.morale / 250;
  if (gens.some((g) => g.skills.includes('guli'))) moraleF *= 1.1;
  let power = (base / 100) * to.garrison * moraleF * s.rng.range(0.92, 1.08);
  if (gens.some((g) => g.skills.includes('fubing'))) power *= 1.15;
  power *= 1 + to.defense / 1000;
  if (to.kind === 'pass') power *= 1.55; // 关隘扼险：守者得地利
  if (to.owner === null) power *= 0.55;
  return power * duelBonus;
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
  fromId: string;
  troops: number;
}

export interface BattleReport {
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
export function tryAttack(s: GameState, forcesIn: AttackForce[], toId: string, wantDuel: boolean): AttackResult {
  const to = s.cities[toId];
  if (!to) return { ok: false, msg: '城池不存在' };
  if (forcesIn.length === 0) return { ok: false, msg: '未出兵' };
  const forces: AttackForce[] = [];
  const seen = new Set<string>();
  for (const f of forcesIn) {
    const from = s.cities[f.fromId];
    if (!from) return { ok: false, msg: '城池不存在' };
    if (from.owner === null) return { ok: false, msg: '无主之城不能出兵' };
    if (!from.neighbors.includes(toId)) return { ok: false, msg: `${from.name}与目标不相邻` };
    if (to.owner === from.owner) return { ok: false, msg: '不能攻打自己人' };
    if (!Number.isFinite(f.troops) || f.troops <= 0 || f.troops > from.garrison) {
      return { ok: false, msg: '兵力不合法' };
    }
    // 城池出兵不得超过驻地诸将指挥上限之和；副城关隘港口无将，按定额出兵
    const cap = deployCap(s, f.fromId);
    if (Math.round(f.troops) > cap) {
      return {
        ok: false,
        msg:
          from.kind === 'city'
            ? `${from.name}诸将指挥上限共 ${cap}，不可率兵 ${Math.round(f.troops)}`
            : `${from.name}乃${from.kind === 'fort' ? '副城' : from.kind === 'pass' ? '关隘' : '港口'}，出兵额 ${cap}，不可率兵 ${Math.round(f.troops)}`,
      };
    }
    if (seen.has(f.fromId)) return { ok: false, msg: '同城重复出兵' };
    seen.add(f.fromId);
    forces.push({ fromId: f.fromId, troops: Math.round(f.troops) });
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

  // 1) 单挑：联军中武力最高者出阵挑战
  if (wantDuel && defender !== null) {
    const aGens = forces
      .flatMap((f) => cityGenerals(s, f.fromId))
      .sort((x, y) => effStats(s, y).war - effStats(s, x).war);
    const bGens = cityGenerals(s, toId).sort((x, y) => effStats(s, y).war - effStats(s, x).war);
    const a = aGens[0];
    const b = bGens[0];
    if (a && b) {
      const acceptP = clamp(0.25 + effStats(s, b).war / 250 + (b.loyalty - 50) / 300, 0.1, 0.95);
      if (s.rng.chance(acceptP)) {
        duel = simulateDuel(s, a, b);
        lines.push(`${a.name} 单挑 ${b.name}：${duel.outcomeText}`);
        logLine(s, 'duel', `[单挑] ${a.name} vs ${b.name} —— ${duel.outcomeText}`);
        if (duel.winner !== 'draw') {
          const loser = duel.winner === 'A' ? b : a;
          addMerit(s, duel.winner === 'A' ? a : b, 2); // 阵前夺旗，功勋+2
          if (loser.dead) loseTreasuresOnField(s, loser, toId); // 阵亡者佩宝遗失城下，日后仍可搜得
          if (attacker === s.playerFaction) {
            s.stats.duels += 1;
            if (duel.winner === 'A') s.stats.duelWins += 1;
            if (duel.winner === 'A' && loser.dead) s.stats.duelKills += 1;
          }
          if (duel.winner === 'A') {
            atkBonus = 1.12;
            from.morale = Math.min(100, from.morale + 6);
            to.morale = Math.max(5, to.morale - 10);
          } else {
            defBonus = 1.12;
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
  let atkP = 0;
  let anyWater = false;
  for (const f of forces) {
    const byWater = s.cities[f.fromId].water.includes(toId);
    if (byWater) anyWater = true;
    atkP += forcePower(s, s.cities[f.fromId], f.troops) * (byWater ? 0.88 : 1); // 登陆之苦
  }
  atkP *= atkBonus;
  const defP = defensePower(s, to, defBonus);
  const ratio = atkP / Math.max(1, defP);

  let aLoss: number;
  let dLoss: number;
  let captured = false;
  if (ratio >= 1) {
    aLoss = Math.round(totalTroops * clamp(0.1 + 0.45 / ratio, 0.08, 0.55));
    dLoss = Math.round(to.garrison * Math.min(0.97, 0.4 + 0.35 * ratio));
    captured = dLoss >= to.garrison * 0.8 || ratio >= 1.3;
  } else {
    aLoss = Math.round(totalTroops * Math.min(0.75, 0.3 + 0.35 * ratio));
    dLoss = Math.round(to.garrison * (0.05 + 0.1 * ratio));
  }
  battleStats.attempts++;
  battleStats.ratios.push(ratio);
  battleStats.log.push({ t: s.turnCount, attacker, to: toId, ratio, captured });

  // 3) 结算
  for (const f of forces) s.cities[f.fromId].garrison -= f.troops;
  to.garrison = Math.max(0, to.garrison - dLoss);
  // 战争伤亡折损人口：守城方损失更重，攻方主城承担己方伤亡
  if (to.kind === 'city') to.population = Math.max(5000, to.population - Math.round(dLoss * 0.35));
  if (from.kind === 'city') from.population = Math.max(5000, from.population - Math.round(aLoss * 0.3));
  const defName = defender ? s.factions[defender].name : '守军';
  const fromNames = forces.map((f) => s.cities[f.fromId].name).join('、');
  if (anyWater) lines.push('舟师自水路压境，登陆仰攻，战力小减。');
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
    to.garrison = Math.max(0, totalTroops - aLoss);
    // 主城武将入城镇守（否则占领军是无将乌合，转瞬得而复失）：仅城池受此礼
    if (to.kind === 'city') {
      // 主城 >=3 将抽 2，恰 2 将抽 1，仅 1 将不动（本城仍需镇守）
      const srcGens = cityGenerals(s, main.fromId).sort((x, y) => effStats(s, y).lead - effStats(s, x).lead);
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
      for (const g of cityGenerals(s, toId)) {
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
        lines.push(`${to.name} 已陷落！入城清点：得钱 ${lootGold}、粮 ${lootFood}。`);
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
    const survivors = Math.max(0, totalTroops - aLoss);
    let returned = 0;
    forces.forEach((f, i) => {
      const share = i === forces.length - 1 ? survivors - returned : Math.round(survivors * (f.troops / totalTroops));
      s.cities[f.fromId].garrison += Math.max(0, share);
      returned += Math.max(0, share);
    });
    to.morale = Math.max(5, to.morale - 6);
    lines.push(`攻城未下，残军退回${fromNames}。`);
    logLine(s, 'battle', `[野战] ${s.factions[attacker].name} 攻${to.name}失利，退走`);
  }
  logLine(s, 'battle', `${s.year}年${s.month}月 ${lines.join(' ')}`);

  return {
    ok: true,
    report: { forces, fromId: main.fromId, toId, attacker, defender, troops: totalTroops, duel, attackerLoss: aLoss, defenderLoss: dLoss, captured, lines },
  };
}

export function fmtTroops(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return `${n}`;
}
