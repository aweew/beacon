import { City, FactionId, General, GameState, LogKind, StatKey, TreasureDef, TreasureState } from './types';
import { createGame, initialRankFor, nextRankOf, RANKS, TREASURES } from './data';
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
  return Object.values(s.cities).filter((c) => c.owner === fid && c.kind === 'city');
}

/** 势力名下全部据点（含副城、关隘、港口） */
export function ownedNodes(s: GameState, fid: FactionId): City[] {
  return Object.values(s.cities).filter((c) => c.owner === fid);
}

export function factionGenerals(s: GameState, fid: FactionId): General[] {
  return Object.values(s.generals).filter((g) => !g.dead && g.faction === fid);
}

export function garrisonCap(c: City): number {
  // 城池驻军上限受城防与人口（丁口）制约；副城关隘港口另有定额
  if (c.kind === 'fort') return 4000;
  if (c.kind === 'pass') return 7000;
  if (c.kind === 'port') return 3000;
  return Math.min(3000 + c.size * 3000 + c.defense * 10, Math.max(4000, Math.round(c.population * 0.6)));
}

/** 副城关隘港口无将，出兵按定额（城池则依诸将指挥上限） */
const NODE_DEPLOY_CAP: Record<string, number> = { fort: 3000, pass: 4000, port: 2500 };

export function deployCap(s: GameState, cityId: string): number {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return 0;
  if (c.kind === 'city') return cityCommandCap(s, cityId);
  return NODE_DEPLOY_CAP[c.kind] ?? 0;
}

/** 势力丧失全部城池后，其关隘港口副城无所依托，皆成无主 */
export function sweepOrphanNodes(s: GameState): void {
  const alive = new Set<FactionId>();
  for (const c of Object.values(s.cities)) {
    if (c.kind === 'city' && c.owner) alive.add(c.owner);
  }
  for (const c of Object.values(s.cities)) {
    if (c.kind !== 'city' && c.owner && !alive.has(c.owner)) c.owner = null;
  }
}

/** 武将指挥上限：由官职决定（白身无兵权） */
export function commandCapOf(g: General): number {
  return RANKS[g.rank]?.cap ?? 0;
}

/** 一城可出战兵力上限 = 城中守将指挥上限之和（无将则不能出兵） */
export function cityCommandCap(s: GameState, cityId: string): number {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return 0;
  return cityGenerals(s, cityId)
    .filter((g) => g.faction === c.owner)
    .reduce((t, g) => t + commandCapOf(g), 0);
}

/** 一城每月俸禄支出 = 守将月俸之和（被俘者不支） */
export function citySalary(s: GameState, cityId: string): number {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return 0;
  return cityGenerals(s, cityId)
    .filter((g) => g.faction === c.owner)
    .reduce((t, g) => t + (RANKS[g.rank]?.salary ?? 0), 0);
}

/** 记功：战功/单挑/访贤劝降皆积功勋，月度结算按阶梯迁转 */
export function addMerit(s: GameState, g: General, n: number): void {
  if (g.dead || !g.faction) return;
  g.merit += n;
}

/** 人口上限：城池规模与工商业共同决定 */
export function popCap(c: City): number {
  return 30000 + c.size * 40000 + (c.commerce + c.agriculture) * 40;
}

export interface ActionResult {
  ok: boolean;
  msg: string;
}

const fail = (msg: string): ActionResult => ({ ok: false, msg });

// ---------- 宝物 ----------

/** 武将身上佩带的宝物（未出土/在库/无 → null） */
export function equippedTreasure(s: GameState, g: General): TreasureDef | null {
  for (const t of Object.values(s.treasures)) {
    if (t.holder.type === 'held' && t.holder.generalId === g.id) return TREASURES[t.defId];
  }
  return null;
}

/** 含宝物加成的实际属性 */
export function effStats(s: GameState, g: General): Record<StatKey, number> {
  const out: Record<StatKey, number> = { lead: g.lead, war: g.war, int: g.int, pol: g.pol };
  const tr = equippedTreasure(s, g);
  if (tr) {
    for (const [k, v] of Object.entries(tr.effects)) out[k as StatKey] += v!;
  }
  return out;
}

/** 城中尚未出土的宝物 */
export function hiddenTreasuresIn(s: GameState, cityId: string): TreasureState[] {
  return Object.values(s.treasures).filter((t) => t.holder.type === 'hidden' && t.holder.cityId === cityId);
}

/** 某势力府库中的宝物 */
export function stashTreasuresOf(s: GameState, fid: FactionId): TreasureDef[] {
  return Object.values(s.treasures)
    .filter((t) => t.holder.type === 'stash' && t.holder.factionId === fid)
    .map((t) => TREASURES[t.defId]);
}

/** 武将佩宝归库 */
function returnTreasureToStash(s: GameState, g: General): void {
  if (!g.faction) return;
  for (const t of Object.values(s.treasures)) {
    if (t.holder.type === 'held' && t.holder.generalId === g.id) {
      t.holder = { type: 'stash', factionId: g.faction };
    }
  }
}

export function actEquip(s: GameState, generalId: string, defId: string): ActionResult {
  const g = s.generals[generalId];
  const t = s.treasures[defId];
  if (!g || g.dead || !g.faction) return fail('武将不可用');
  if (!t) return fail('宝物不存在');
  if (t.holder.type !== 'stash' || t.holder.factionId !== g.faction) return fail('此宝非本势力府库之物');
  returnTreasureToStash(s, g); // 旧宝回库（若有）
  t.holder = { type: 'held', generalId };
  const def = TREASURES[defId];
  const msg = `${g.name} 佩 ${def.name}（${def.desc}）`;
  logLine(s, 'event', msg);
  return { ok: true, msg };
}

export function actUnequip(s: GameState, generalId: string): ActionResult {
  const g = s.generals[generalId];
  if (!g || g.dead || !g.faction) return fail('武将不可用');
  const tr = equippedTreasure(s, g);
  if (!tr) return fail(`${g.name} 身上并无宝物`);
  returnTreasureToStash(s, g);
  const msg = `${g.name} 卸下 ${tr.name}，收于府库`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
}

// ---------- 内政与人才 ----------

function pickWorker(s: GameState, cityId: string, pref: 'pol' | 'int'): General | null {
  const gens = cityGenerals(s, cityId).filter((g) => !g.acted && g.faction === s.cities[cityId].owner);
  if (!gens.length) return null;
  gens.sort((a, b) => effStats(s, b)[pref] - effStats(s, a)[pref]);
  return gens[0];
}

export type InternalKind = 'commerce' | 'agriculture' | 'defense';

export function actInternal(s: GameState, cityId: string, kind: InternalKind, generalId?: string): ActionResult {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return fail('此城不可经营');
  if (c.kind !== 'city') return fail('副城关隘港口非经营之地，唯城池可也');
  const g = generalId ? s.generals[generalId] : pickWorker(s, cityId, 'pol');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);

  if (kind === 'commerce') {
    if (c.commerce >= 999) return fail('商业已至极限');
    const gain = Math.round(effStats(s, g).pol / 8 + s.rng.range(3, 10) + c.size * 2);
    c.commerce = Math.min(999, c.commerce + gain);
    g.acted = true;
    const msg = `${g.name} 于${c.name}劝课商贾，商业 +${gain}`;
    logLine(s, 'internal', msg);
    return { ok: true, msg };
  }
  if (kind === 'agriculture') {
    if (c.agriculture >= 999) return fail('农业已至极限');
    const gain = Math.round(effStats(s, g).pol / 8 + s.rng.range(3, 10) + c.size * 2);
    c.agriculture = Math.min(999, c.agriculture + gain);
    g.acted = true;
    const msg = `${g.name} 于${c.name}垦田积粟，农业 +${gain}`;
    logLine(s, 'internal', msg);
    return { ok: true, msg };
  }
  if (c.defense >= 500) return fail('城防已至极限');
  const gain = Math.round(effStats(s, g).pol / 16 + s.rng.range(2, 6));
  c.defense = Math.min(500, c.defense + gain);
  g.acted = true;
  const msg = `${g.name} 于${c.name}修缮城防，城防 +${gain}`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
}

/** 安民：耗粮招抚流民、鼓励生育，人口上升（受人口上限约束） */
export function actSettle(s: GameState, cityId: string, generalId?: string): ActionResult {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return fail('此城不可经营');
  if (c.kind !== 'city') return fail('副城关隘港口非经营之地，唯城池可也');
  const g = generalId ? s.generals[generalId] : pickWorker(s, cityId, 'pol');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);
  if (c.food < 200) return fail('粮不足（需粮200）');
  if (c.population >= popCap(c)) return fail('人口已近上限，先垦殖工商以广邑居');

  c.food -= 200;
  const gain = Math.min(
    popCap(c) - c.population,
    Math.round(2000 + effStats(s, g).pol * 25 + s.rng.range(0, 800)),
  );
  c.population += gain;
  g.acted = true;
  const msg = `${g.name} 于${c.name}抚流民、宽赋役，人口 +${gain}`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
}

export function actConscript(s: GameState, cityId: string, generalId?: string): ActionResult {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return fail('此城不可征兵');
  if (c.kind !== 'city') return fail('副城关隘港口无可征之丁');
  const g = generalId ? s.generals[generalId] : pickWorker(s, cityId, 'pol');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);
  if (c.food < 150 || c.gold < 200) return fail('钱粮不足（需粮150、钱200）');
  if (c.population < 30000) return fail('户口空虚，无可征之丁');
  if (c.garrison >= garrisonCap(c)) return fail('驻军已满，先扩充城防或他调');

  c.food -= 150;
  c.gold -= 200;
  // 政治课民、魅力募兵：民心所向，应征者众
  let gain = 400 + c.size * 250 + effStats(s, g).pol * 4 + g.charm * 3;
  gain = Math.min(gain, Math.round(c.population * 0.06), garrisonCap(c) - c.garrison);
  c.population -= gain; // 士兵离开民籍
  c.garrison += gain;
  g.acted = true;
  const msg = `${g.name} 于${c.name}募兵 ${gain} 人（费粮150、钱200）`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
}

export interface TreasureSearchResult extends ActionResult {
  found?: TreasureDef;
}

/** 寻宝：耗钱150，于本城掘藏；智谋越高越易得手 */
export function actSearchTreasure(s: GameState, cityId: string, generalId?: string): TreasureSearchResult {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return fail('此城不可经营');
  if (c.kind !== 'city') return fail('副城关隘港口无可掘之藏');
  const hidden = hiddenTreasuresIn(s, cityId);
  if (!hidden.length) return fail('本城不见宝物气，无须劳神');
  const g = generalId ? s.generals[generalId] : pickWorker(s, cityId, 'int');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);
  if (c.gold < 150) return fail('钱不足（需钱150）');

  c.gold -= 150;
  g.acted = true;
  const p = 0.25 + effStats(s, g).int / 250;
  if (s.rng.chance(p)) {
    const hit = s.rng.pick(hidden);
    hit.holder = { type: 'stash', factionId: c.owner as FactionId };
    const def = TREASURES[hit.defId];
    if (c.owner === s.playerFaction) {
      s.stats.treasures += 1;
      if (def.rarity === 'legend') s.stats.legendTreasures += 1;
    }
    const msg = `${g.name} 于${c.name}掘得 ${def.name}！${def.desc}`;
    logLine(s, 'event', msg);
    return { ok: true, msg, found: def };
  }
  const msg = `${g.name} 掘地三尺，一无所获（宝物气似已微）`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
}

export function actSearch(s: GameState, cityId: string, generalId?: string): ActionResult {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return fail('此城不可搜索');
  if (c.kind !== 'city') return fail('副城关隘港口无可访之贤');
  const pool = freeGenerals(s);
  if (!pool.length) return fail('附近已无可寻的贤才');
  const g = generalId ? s.generals[generalId] : pickWorker(s, cityId, 'int');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);
  if (c.gold < 100) return fail('钱不足（需钱100）');

  c.gold -= 100;
  g.acted = true;
  // 智力识才、魅力招贤：二者皆助访贤
  const p = 0.2 + effStats(s, g).int / 250 + g.charm / 500;
  if (s.rng.chance(p)) {
    const found = s.rng.pick(pool);
    found.faction = c.owner as FactionId;
    found.cityId = cityId;
    found.loyalty = 75;
    found.acted = true;
    found.rank = initialRankFor(found.lead); // 登用即授官
    addMerit(s, g, 1);
    if (c.owner === s.playerFaction) s.stats.recruits += 1;
    const msg = `${g.name} 访贤得 ${found.name}，授 ${RANKS[found.rank].name}！（统${found.lead} 武${found.war} 智${found.int} 政${found.pol} 魅${found.charm}）`;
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
  if (c.kind !== 'city') return fail('副城关隘港口无可劝之俘');
  const caps = captivesIn(s, cityId);
  if (!caps.length) return fail('城中无俘虏');
  const g = generalId ? s.generals[generalId] : pickWorker(s, cityId, 'pol');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);

  const cap = caps.sort((a, b) => a.loyalty - b.loyalty)[0];
  g.acted = true;
  // 政治晓以利害、魅力动以恩义
  cap.loyalty -= Math.round(8 + effStats(s, g).pol / 8 + g.charm / 10);
  if (s.rng.chance((100 - cap.loyalty) / 130)) {
    cap.captive = false;
    cap.faction = c.owner as FactionId;
    cap.loyalty = 70;
    addMerit(s, g, 1);
    if (c.owner === s.playerFaction) s.stats.surrenders += 1;
    // 归降者身上宝物缴入府库
    for (const t of Object.values(s.treasures)) {
      if (t.holder.type === 'held' && t.holder.generalId === cap.id) {
        t.holder = { type: 'stash', factionId: c.owner as FactionId };
      }
    }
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
  if (to.kind !== 'city') return fail('副城关隘港口不可驻将，唯城池可也');
  if (from.water.includes(toCityId)) return fail('水路惟舟师可行，武将调任须由陆路');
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
    if (c.kind === 'city' && c.owner) cityCountByFaction[c.owner] = (cityCountByFaction[c.owner] ?? 0) + 1;
  }
  const unpaidCities = new Set<string>();
  for (const c of Object.values(s.cities)) {
    if (c.kind !== 'city' || c.owner === null) continue;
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
    // 俸禄：每月自驻城府库支给；钱不足则欠俸，诸将忠诚受损
    const salary = gens.reduce((t, g) => t + (g.faction === c.owner ? (RANKS[g.rank]?.salary ?? 0) : 0), 0);
    if (salary > 0) {
      if (c.gold >= salary) {
        c.gold -= salary;
      } else {
        unpaidCities.add(c.id);
        for (const g of gens) {
          if (g.faction === c.owner) g.loyalty = Math.max(0, g.loyalty - 3);
        }
        if (c.owner === s.playerFaction) {
          logLine(s, 'event', `${c.name} 府库空虚，是月不能支俸（欠 ${salary - c.gold} 钱），诸将离心（忠诚 -3）`);
        }
      }
    }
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
    // 人口：衣食足则滋生，粮尽则流散
    const cap = popCap(c);
    if (c.food > 0) {
      const grow = Math.round(c.population * (0.008 + c.agriculture / 30000) * (c.morale >= 40 ? 1 : 0.5));
      c.population = Math.min(cap, c.population + grow);
    } else {
      c.population = Math.max(5000, Math.round(c.population * 0.97));
    }
  }
  // 副城输粮饷入主城、港口输贸易饷银入靠附之城：须同主方得其利
  for (const c of Object.values(s.cities)) {
    if (!c.owner) continue;
    if (c.kind === 'fort' && c.mainId) {
      const m = s.cities[c.mainId];
      if (m.owner === c.owner) {
        m.gold += c.yieldGold ?? 0;
        m.food += c.yieldFood ?? 0;
      }
    } else if (c.kind === 'port' && c.linkId && c.trade) {
      const l = s.cities[c.linkId];
      if (l.owner === c.owner) l.gold += c.trade;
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
          ? here.neighbors.map((n) => s.cities[n]).filter((n) => n.owner === g.faction && n.kind === 'city')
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
            g.rank = 'common'; // 挂印而去：削职为民，功勋清除
            g.merit = 0;
            logLine(s, 'event', `${g.name} 见主公事已去，挂印而去，流落江湖（可被搜索登用）`);
          }
        } else {
          // 魅力高的武将深得民心，忠诚增长更快；是月欠俸则无增长
          if (!unpaidCities.has(c.id)) {
            g.loyalty = Math.min(100, g.loyalty + 1 + (g.charm >= 85 ? 1 : 0));
          }
        }
        // 功勋迁转：积功至此职之阈值即自动进位
        if (g.faction) {
          const nxt = nextRankOf(g.rank);
          if (nxt && g.merit >= nxt.merit) {
            g.rank = nxt.id;
            logLine(s, 'event', `${g.name} 积功迁 ${nxt.name}（指挥上限 ${nxt.cap}，月俸 ${nxt.salary} 钱）`);
          }
        }
      }
    }
  }
  sweepOrphanNodes(s);
  const pCities = factionCities(s, s.playerFaction).length;
  if (pCities > s.stats.maxCities) s.stats.maxCities = pCities;
}

export function checkVictory(s: GameState): void {
  const owners = new Set<FactionId>();
  for (const c of Object.values(s.cities)) {
    if (c.kind === 'city' && c.owner) owners.add(c.owner);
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
