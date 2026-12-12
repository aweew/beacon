import { City, FactionId, General, GameState, LogKind } from './types';
import { createGame } from './data';
import { runAiTurn } from './ai';

export function createNewGame(seed?: number): GameState {
  return createGame(seed);
}

const LOG_CAP = 800;

export function logLine(s: GameState, kind: LogKind, text: string): void {
  s.log.push({ year: s.year, month: s.month, kind, text });
  if (s.log.length > LOG_CAP) s.log.splice(0, s.log.length - LOG_CAP);
}

// ---------- 查询 ----------

export function cityGenerals(s: GameState, cityId: string): General[] {
  return Object.values(s.generals).filter((g) => !g.dead && !g.captive && g.cityId === cityId);
}

export function captivesIn(s: GameState, cityId: string): General[] {
  return Object.values(s.generals).filter((g) => !g.dead && g.captive && g.cityId === cityId);
}

export function freeGenerals(s: GameState): General[] {
  return Object.values(s.generals).filter((g) => !g.dead && g.faction === null);
}

export function factionCities(s: GameState, fid: FactionId): City[] {
  return Object.values(s.cities).filter((c) => c.owner === fid);
}

export function factionGenerals(s: GameState, fid: FactionId): General[] {
  return Object.values(s.generals).filter((g) => !g.dead && g.faction === fid);
}

export function garrisonCap(c: City): number {
  return 3000 + c.size * 3000 + c.defense * 10;
}

export interface ActionResult {
  ok: boolean;
  msg: string;
}

const fail = (msg: string): ActionResult => ({ ok: false, msg });

// ---------- 内政与人才 ----------

function pickWorker(s: GameState, cityId: string, pref: 'pol' | 'int'): General | null {
  const gens = cityGenerals(s, cityId).filter((g) => !g.acted && g.faction === s.cities[cityId].owner);
  if (!gens.length) return null;
  gens.sort((a, b) => b[pref] - a[pref]);
  return gens[0];
}

export type InternalKind = 'commerce' | 'agriculture' | 'defense';

export function actInternal(s: GameState, cityId: string, kind: InternalKind, generalId?: string): ActionResult {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return fail('此城不可经营');
  const g = generalId ? s.generals[generalId] : pickWorker(s, cityId, 'pol');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);

  if (kind === 'commerce') {
    if (c.commerce >= 999) return fail('商业已至极限');
    const gain = Math.round(g.pol / 8 + s.rng.range(3, 10) + c.size * 2);
    c.commerce = Math.min(999, c.commerce + gain);
    g.acted = true;
    const msg = `${g.name} 于${c.name}劝课商贾，商业 +${gain}`;
    logLine(s, 'internal', msg);
    return { ok: true, msg };
  }
  if (kind === 'agriculture') {
    if (c.agriculture >= 999) return fail('农业已至极限');
    const gain = Math.round(g.pol / 8 + s.rng.range(3, 10) + c.size * 2);
    c.agriculture = Math.min(999, c.agriculture + gain);
    g.acted = true;
    const msg = `${g.name} 于${c.name}垦田积粟，农业 +${gain}`;
    logLine(s, 'internal', msg);
    return { ok: true, msg };
  }
  if (c.defense >= 500) return fail('城防已至极限');
  const gain = Math.round(g.pol / 16 + s.rng.range(2, 6));
  c.defense = Math.min(500, c.defense + gain);
  g.acted = true;
  const msg = `${g.name} 于${c.name}修缮城防，城防 +${gain}`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
}

export function actConscript(s: GameState, cityId: string, generalId?: string): ActionResult {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return fail('此城不可征兵');
  const g = generalId ? s.generals[generalId] : pickWorker(s, cityId, 'pol');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);
  if (c.food < 150 || c.gold < 200) return fail('钱粮不足（需粮150、钱200）');
  if (c.garrison >= garrisonCap(c)) return fail('驻军已满，先扩充城防或他调');

  c.food -= 150;
  c.gold -= 200;
  const gain = 400 + c.size * 250 + g.pol * 4;
  c.garrison += gain;
  g.acted = true;
  const msg = `${g.name} 于${c.name}募兵 ${gain} 人（费粮150、钱200）`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
}

export function actSearch(s: GameState, cityId: string, generalId?: string): ActionResult {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return fail('此城不可搜索');
  const pool = freeGenerals(s);
  if (!pool.length) return fail('附近已无可寻的贤才');
  const g = generalId ? s.generals[generalId] : pickWorker(s, cityId, 'int');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);
  if (c.gold < 100) return fail('钱不足（需钱100）');

  c.gold -= 100;
  g.acted = true;
  const p = 0.2 + g.int / 250;
  if (s.rng.chance(p)) {
    const found = s.rng.pick(pool);
    found.faction = c.owner as FactionId;
    found.cityId = cityId;
    found.loyalty = 75;
    found.acted = true;
    const msg = `${g.name} 访贤得 ${found.name}！（统${found.lead} 武${found.war} 智${found.int} 政${found.pol}）`;
    logLine(s, 'event', msg);
    return { ok: true, msg };
  }
  const msg = `${g.name} 访贤无果，再作打算。`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
}

export function actRecruit(s: GameState, cityId: string, generalId?: string): ActionResult {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return fail('此城不可经营');
  const caps = captivesIn(s, cityId);
  if (!caps.length) return fail('城中无俘虏');
  const g = generalId ? s.generals[generalId] : pickWorker(s, cityId, 'pol');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);

  const cap = caps.sort((a, b) => a.loyalty - b.loyalty)[0];
  g.acted = true;
  cap.loyalty -= Math.round(8 + g.pol / 8);
  if (s.rng.chance((100 - cap.loyalty) / 130)) {
    cap.captive = false;
    cap.faction = c.owner as FactionId;
    cap.loyalty = 70;
    const msg = `${g.name} 晓以大义，俘虏 ${cap.name} 归降！`;
    logLine(s, 'event', msg);
    return { ok: true, msg };
  }
  const msg = `${g.name} 劝 ${cap.name} 归降，其不屈（忠诚 ${Math.max(0, cap.loyalty)}）`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
}

export function actMove(s: GameState, generalId: string, toCityId: string): ActionResult {
  const g = s.generals[generalId];
  if (!g || g.dead || g.captive) return fail('武将不可用');
  const from = g.cityId ? s.cities[g.cityId] : null;
  const to = s.cities[toCityId];
  if (!from || !to) return fail('城池不存在');
  if (g.acted) return fail(`${g.name} 当月已行动`);
  if (from.owner === null || from.owner !== g.faction) return fail('非己方城池');
  if (to.owner !== from.owner) return fail('只能调往同势力城池');
  if (!from.neighbors.includes(toCityId)) return fail('两城不相邻');
  g.cityId = toCityId;
  g.acted = true;
  const msg = `${g.name} 自${from.name}移驻${to.name}`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
}

// ---------- 回合推进 ----------

export function endTurn(s: GameState, opts: { controlAllFactions?: boolean } = {}): void {
  if (s.winner) return;
  for (const fid of Object.keys(s.factions)) {
    if (!opts.controlAllFactions && fid === s.playerFaction) continue;
    if (factionCities(s, fid).length === 0) continue;
    runAiTurn(s, fid);
  }
  monthlyResolution(s);
  s.month += 1;
  if (s.month > 12) {
    s.month = 1;
    s.year += 1;
    logLine(s, 'event', `${s.year}年正月。烽火未息，逐鹿方长。`);
  }
  s.turnCount += 1;
  checkVictory(s);
}

function monthlyResolution(s: GameState): void {
  // 统计各势力城池数：只剩最后一城的势力人心涣散
  const cityCountByFaction: Record<string, number> = {};
  for (const c of Object.values(s.cities)) {
    if (c.owner) cityCountByFaction[c.owner] = (cityCountByFaction[c.owner] ?? 0) + 1;
  }
  for (const c of Object.values(s.cities)) {
    if (c.owner === null) continue;
    const gens = cityGenerals(s, c.id);
    // 无将驻守的城池：军心瓦解，守军自溃
    if (!gens.length) {
      c.garrison = Math.round(c.garrison * 0.95);
      c.morale = Math.max(5, c.morale - 5);
      if (c.owner === s.playerFaction) {
        logLine(s, 'event', `${c.name} 无将镇守，军心涣散，守军自溃`);
      }
      continue;
    }
    const polSum = gens.reduce((t, g) => t + g.pol, 0);
    c.gold += Math.round(c.commerce / 20 + polSum / 40);
    const gain = Math.round(c.agriculture / 8);
    const upkeep = Math.round(c.garrison / 150);
    c.food += gain - upkeep;
    if (c.food < 0) {
      c.food = 0;
      c.morale = Math.max(5, c.morale - 8);
      const desert = Math.round(c.garrison * 0.06);
      c.garrison -= desert;
      if (c.owner === s.playerFaction && desert > 0) {
        logLine(s, 'event', `${c.name} 粮尽，军心浮动，逃散 ${desert} 人`);
      }
    } else {
      c.morale = Math.min(100, c.morale + 2);
    }
  }
  for (const g of Object.values(s.generals)) {
    if (g.dead) continue;
    g.acted = false;
    if (g.captive) {
      g.loyalty -= 2;
      if (g.loyalty <= 0 && g.cityId) {
        const here = s.cities[g.cityId];
        const mates = g.faction
          ? here.neighbors.map((n) => s.cities[n]).filter((n) => n.owner === g.faction)
          : [];
        if (mates.length) {
          g.cityId = s.rng.pick(mates).id;
          g.captive = false;
          g.loyalty = 30;
          logLine(s, 'event', `${g.name} 自${here.name}越狱逃走`);
        } else {
          g.loyalty = 20;
        }
      }
    } else if (g.cityId && g.faction) {
      const c = s.cities[g.cityId];
      if (c.owner === g.faction) {
        if (cityCountByFaction[g.faction] === 1) {
          g.loyalty -= 3;
          if (g.loyalty <= 0) {
            g.faction = null;
            g.cityId = null;
            logLine(s, 'event', `${g.name} 见主公事已去，挂印而去，流落江湖（可被搜索登用）`);
          }
        } else {
          g.loyalty = Math.min(100, g.loyalty + 1);
        }
      }
    }
  }
}

export function checkVictory(s: GameState): void {
  const owners = new Set<FactionId>();
  for (const c of Object.values(s.cities)) {
    if (c.owner) owners.add(c.owner);
  }
  if (owners.size <= 1 && !s.winner) {
    if (owners.size === 1) {
      s.winner = [...owners][0] as FactionId;
      logLine(s, 'event', `${s.factions[s.winner].name} 扫平群雄，一统天下！`);
    } else {
      s.winner = 'none';
      logLine(s, 'event', '乱世烟尘，群雄俱灭……');
    }
  }
}

export function playerDefeated(s: GameState): boolean {
  return factionCities(s, s.playerFaction).length === 0;
}
