import { encounterOnSearch, tickEncounters } from './encounters';
import { holdersOf } from './ranks';
import { Rng } from './rng';
import { hasDebuted } from './general-origins';
import { generalArchetype } from './general-profile';
import { experienceProgress } from './experience';
import { skillValue, SKILLS } from './skills';
import { City, FactionId, General, GameState, LogKind, ScenarioId, StatKey, TreasureDef, TreasureState, TroopMix, TroopTypeId } from './types';
import { createGame, initialRankFor, nextRankOf, RANKS, tierOfCity, TREASURES } from './data';
import { TROOP_ORDER, TROOP_TYPES, apportionMix, canTrainNaval, emptyMix, mixTotal, recruitBias } from './units';
import { runAiTurn } from './ai';

export function createNewGame(seed?: number, scenario: ScenarioId = 'classic', playerFaction?: FactionId): GameState {
  return createGame(seed, scenario, playerFaction);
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

/** 在野人才按剧本搜索城池过滤 */
export function freeGenerals(s: GameState, cityId?: string): General[] {
  return Object.values(s.generals).filter((g) => !g.dead && !g.captive && hasDebuted(s, g) && g.faction === null && (!cityId || g.birthCityId === cityId));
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

/** 是否为当前所属势力的主公：忠诚展示与忠诚结算皆豁免（主公无忠诚一说）；
 *  一旦被俘便失去主公身份，按普通武将结算（忠诚照减、可劝降、可越狱）；黄巾张角单独认定 */
export function isFactionLord(s: GameState, g: General): boolean {
  if (!g.faction || g.captive) return false;
  const faction = s.factions[g.faction];
  return g.name === faction?.name.replace(/军$/, '') || (g.faction === 'huangjin' && g.id === 'zhangjiao');
}

/** 从本势力在册武将识别主公。 */
export const factionLord = (game: GameState, id: string) =>
  factionGenerals(game, id).find(g => isFactionLord(game, g));

/** 保留曹操原有的许昌起点，失城后回到仍受控制的城市。 */
export const homeCity = (game: GameState, id = game.playerFaction) => {
  const preferred = id === 'cao' ? 'xuchang' : id === 'han' ? 'luoyang' : factionLord(game, id)?.cityId;
  const cities = factionCities(game, id);
  return cities.find(c => c.id === preferred) ?? cities[0];
};

/** 势力军师：优先主公所任（须在世、未俘、未去、已登场，且非主公本人），否则自动推举在册武将中
 *  「统率+智力」最高者（主公不参与推举）；所任失效（阵亡/被俘/挂印而去）期间自动推举顶上，复职后所任仍有效 */
export function factionAdvisor(s: GameState, fid: FactionId): General | null {
  const appointedId = s.factions[fid]?.advisorId;
  const appointed = appointedId ? s.generals[appointedId] : undefined;
  if (appointed && !appointed.dead && !appointed.captive && appointed.faction === fid && hasDebuted(s, appointed) && !isFactionLord(s, appointed)) return appointed;
  const cands = factionGenerals(s, fid).filter((g) => !g.captive && hasDebuted(s, g) && !isFactionLord(s, g));
  if (!cands.length) return null;
  const score = (g: General): number => {
    const e = effStats(s, g);
    return e.lead + e.int;
  };
  cands.sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
  return cands[0];
}

/** 军师建议（参考三国志11军师智力之设）：搜索、寻宝成功率按军师智力提升 */
export function advisorFavor(s: GameState, fid: FactionId): number {
  const a = factionAdvisor(s, fid);
  return a ? effStats(s, a).int / 2000 : 0;
}

/** 军师督办粮秣：十月按军师智力折算全年粮秣 */
export function advisorProvision(s: GameState, fid: FactionId): number {
  const a = factionAdvisor(s, fid);
  return a ? annualYield(effStats(s, a).int / 10) : 0;
}

export function garrisonCap(c: City): number {
  // 城池驻军上限依城池等级基数，另受城防与人口（丁口）制约；副城关隘港口另有定额
  if (c.kind === 'fort') return 4000;
  if (c.kind === 'pass') return 7000;
  if (c.kind === 'port') return 3000;
  return Math.min(tierOfCity(c).garrisonBase + c.defense * 10, Math.max(4000, Math.round(c.population * 0.6)));
}

/** 民兵上限：依城池等级（小城池不可动员民兵） */
export function reserveCapOf(c: City): number {
  return tierOfCity(c).reserveCap;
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

// ---------- 兵种构成守恒：兵员增减一律经此，恒有 sum(mix) = garrison ----------

/** 增兵入驻军：按权重入役；缺省随当前构成比例，构成为空则随征募偏向 */
export function addGarrisonMix(c: City, n: number, weights?: TroopMix | null): void {
  if (n <= 0) return;
  const w = weights && mixTotal(weights) > 0 ? weights : mixTotal(c.mix) > 0 ? c.mix : recruitBias(c);
  const added = apportionMix(n, w);
  for (const t of TROOP_ORDER) c.mix[t] += added[t];
  c.garrison += n;
}

/** 抽减驻军：按当前构成比例折减，返回被抽减的构成（出征构成继承以此为准） */
export function removeGarrisonMix(c: City, n: number): TroopMix {
  const removed = emptyMix();
  const take = Math.max(0, Math.min(n, c.garrison));
  if (take <= 0) return removed;
  const total = mixTotal(c.mix);
  if (total <= 0) {
    c.garrison -= take; // 极端兜底：构成缺失只减数额
    return removed;
  }
  const parts = apportionMix(take, c.mix);
  for (const t of TROOP_ORDER) {
    const v = Math.min(parts[t], c.mix[t]);
    removed[t] = v;
    c.mix[t] -= v;
  }
  c.garrison -= take;
  return removed;
}

/** 改练：自其余兵种按比例抽出至多 amount 人转为目标兵种，返回实转人数 */
export function retrainGarrison(c: City, target: TroopTypeId, amount: number): number {
  const others = TROOP_ORDER.filter((t) => t !== target);
  const weight = emptyMix();
  let otherTotal = 0;
  for (const t of others) {
    weight[t] = c.mix[t];
    otherTotal += c.mix[t];
  }
  const move = Math.max(0, Math.min(amount, otherTotal));
  if (move <= 0) return 0;
  const parts = apportionMix(move, weight);
  for (const t of others) c.mix[t] -= parts[t];
  c.mix[target] += move;
  return move;
}

/** 武将指挥上限：由官职决定（白身无兵权）；节制可扩编一成半 */
export function commandCapOf(g: General): number {
  const cap = RANKS[g.rank]?.cap ?? 0;
  return Math.floor(cap * (1 + skillValue(g, 'jiezhi')));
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

/** 记功：战功/单挑/搜索劝降皆积功勋，月度结算按阶梯迁转 */
export function addMerit(s: GameState, g: General, n: number): void {
  if (g.dead || !g.faction) return;
  g.merit += n;
}

/** 自动迁转与主公任命共用条件，单次只能晋升一阶 */
export const promotionError = (s: GameState, g: General, manual: boolean): string | null => {
  if (!g.faction || g.dead || g.captive || !hasDebuted(s, g)) return '当前未在任';
  const next = nextRankOf(g.rank);
  if (!next) return '已达最高官职';
  if (g.merit < next.merit) return `距${next.name}还差 ${next.merit - g.merit} 功勋`;
  if (manual && !next.limit) return '月末自动晋升';
  if (next.limit && holdersOf(s, g.faction, next).length >= next.limit) return `${next.name}名额已满`;
  return null;
};

/** 晋升保留累计功勋，主公免忠诚变化 */
export const promoteOfficer = (s: GameState, g: General, manual = false) => {
  if (promotionError(s, g, manual)) return null;
  const next = nextRankOf(g.rank)!;
  g.rank = next.id;
  if (!isFactionLord(s, g)) g.loyalty = Math.min(100, g.loyalty + 3);
  return next;
};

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

/** 基础属性先叠加战斗成长，再计算宝物 */
export function effStats(s: GameState, g: General): Record<StatKey, number> {
  const out: Record<StatKey, number> = { lead: g.lead, war: g.war, int: g.int, pol: g.pol };
  if (g.faction && !g.captive) out.pol += RANKS[g.rank]?.politics ?? 0;
  if (g.experience) {
    const { bonus } = experienceProgress(g);
    out.lead += bonus.lead;
    out.war += bonus.war;
    out.int += bonus.int;
  }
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

/** 主将统率与武力共同决定整训比例，专长最高六成。 */
export const trainingRatio = (s: GameState, g: General): number => {
  const e = effStats(s, g);
  return Math.min(.6, .25 + (e.lead + e.war) / 1000 + Math.max(0, skillValue(g, 'zhengxun') - .4) + skillValue(g, 'xunliang'));
};

/** 政务优先有效政治，军事按对应的练兵能力排序。 */
const actionScore = (s: GameState, g: General, action: string, pref: 'pol' | 'int'): number => {
  const e = effStats(s, g);
  switch (action) {
    case 'conscript': return (tierOfCity(s.cities[g.cityId!]).recruitBase + e.lead * 4 + e.war * 3) * (1 + skillValue(g, 'muyong'));
    case 'reserve': return e.lead * 3 + e.war * 2;
    case 'train': return trainingRatio(s, g);
    case 'treasure': return Math.min(.9, .25 + e.int / 250) + skillValue(g, 'chabao') * .1;
    case 'search': return Math.min(.95, .2 + e.int / 250 + g.charm / 500 + skillValue(g, 'qingyu')) + skillValue(g, 'nashi') / 1000 + skillValue(g, 'jianxian') * .1;
    case 'recruit': return (8 + e.pol / 8 + g.charm / 10) * (1 + skillValue(g, 'shanbian')) + skillValue(g, 'nashi') / 10 + skillValue(g, 'youlian') * 2;
    default: return e[pref];
  }
};

/** 文案注明本次执行的本命特技 */
const actionSkillNote = (g: General, id: string): string => skillValue(g, id) ? `（${SKILLS[id].name}生效）` : '';

/** 选出本城尚未行动、且该项最擅长的守将 */
export function pickActor(s: GameState, cityId: string, pref: 'pol' | 'int', action = ''): General | null {
  const gens = cityGenerals(s, cityId).filter((g) => !g.acted && g.faction === s.cities[cityId].owner);
  if (!gens.length) return null;
  gens.sort((a, b) => actionScore(s, b, action, pref) - actionScore(s, a, action, pref) || a.id.localeCompare(b.id));
  return gens[0];
}

export type InternalKind = 'commerce' | 'agriculture' | 'defense';

export const DEVELOPMENT_COST = 100;

/** 开发前校验城池上限与钱库，供军令入口及实际结算共用 */
export const developmentError = (c: City, kind: InternalKind): string | null => {
  if (kind === 'commerce' && c.commerce >= 999) return '商业已至极限';
  if (kind === 'agriculture' && c.agriculture >= 999) return '农业已至极限';
  if (kind === 'defense' && c.defense >= tierOfCity(c).defenseCap) {
    return `此乃${tierOfCity(c).name}，城防已至极限（${tierOfCity(c).defenseCap}）`;
  }
  return c.gold < DEVELOPMENT_COST ? `金钱不足，需要 ${DEVELOPMENT_COST} 金，还差 ${DEVELOPMENT_COST - c.gold} 金` : null;
};

/** 成功办理政务后有两成机会触发本城额外收获。 */
const civicEvent = (s: GameState, c: City): string => {
  const event = s.rng.int(0, 19);
  if (event > 3) return '';
  const [story, key, label, amount] = ([
    ['商旅赶集', 'gold', '金', 60],
    ['乡里献粟', 'food', '粮', 160],
    ['流民归乡', 'population', '人口', Math.min(500, popCap(c) - c.population)],
    ['乡勇劳军', 'morale', '士气', Math.min(4, 100 - c.morale)],
  ] as const)[event];
  if (amount <= 0) return '';
  c[key] += amount;
  if (c.owner === s.playerFaction) s.stats.events++;
  return `。遇${story}，${label} +${amount}`;
};

export function actInternal(s: GameState, cityId: string, kind: InternalKind, generalId?: string, besieged = false): ActionResult {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return fail('此城不可经营');
  if (c.kind !== 'city') return fail('副城关隘港口非经营之地，唯城池可也');
  const g = generalId ? s.generals[generalId] : pickActor(s, cityId, 'pol', kind);
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);

  const error = developmentError(c, kind);
  if (error) return fail(error);
  const isPenalized = besieged && (kind !== 'defense' || !g.skills.includes('zhulei'));
  const cap = kind === 'defense' ? tierOfCity(c).defenseCap : 999;
  if (isPenalized && cap - c[kind] < 2) return fail('兵临城下，收益减半后无法继续开发');

  c.gold -= DEVELOPMENT_COST;
  addMerit(s, g, 3);
  const base = kind === 'defense' ? s.rng.int(5, 9) : s.rng.int(10, 17) + c.size * 2;
  const bonus = Math.floor(effStats(s, g).pol / 25);
  const gain = Math.floor(Math.min(cap - c[kind], base + bonus) / (isPenalized ? 2 : 1));
  c[kind] += gain;
  const [action, label] = { commerce: ['兴商', '商业'], agriculture: ['屯田', '农业'], defense: ['修城', '城防'] }[kind];
  let extra = isPenalized ? '。因城池被围，收益减半' : besieged ? actionSkillNote(g, 'zhulei') : '';
  if (kind === 'commerce' && g.skills.includes('tongshang')) {
    c.gold += gain * 2;
    extra += `。「通商」额外带来 ${gain * 2} 金`;
  }
  if (kind === 'agriculture' && g.skills.includes('kenzhi')) {
    c.food += gain * 5;
    extra += `。「垦殖」额外获得 ${gain * 5} 粮草`;
  }
  g.acted = true;
  const detail = gain === base + bonus && bonus > 0 ? `+${base}（政+${bonus}）` : `+${gain}`;
  const limit = gain < base + bonus && !isPenalized ? '（已达上限）' : '';
  const msg = `${c.name} · ${g.name}${action}，${label} ${detail}${limit}${extra}${civicEvent(s, c)}。`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
}

/** 安民：耗粮招抚流民、鼓励生育，人口上升（受人口上限约束） */
export function actSettle(s: GameState, cityId: string, generalId?: string): ActionResult {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return fail('此城不可经营');
  if (c.kind !== 'city') return fail('副城关隘港口非经营之地，唯城池可也');
  const g = generalId ? s.generals[generalId] : pickActor(s, cityId, 'pol', 'settle');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);
  if (c.food < 200) return fail(`军粮不足，需要 200 粮，还差 ${200 - c.food} 粮`);
  if (c.population >= popCap(c)) return fail('人口已近上限，先垦殖工商以广邑居');

  c.food -= 200;
  const base = 2000 + s.rng.int(0, 800);
  const bonus = effStats(s, g).pol * 25;
  const gain = Math.min(popCap(c) - c.population, Math.round((base + bonus) * (1 + skillValue(g, 'fumin'))));
  c.population += gain;
  addMerit(s, g, 3);
  g.acted = true;
  const msg = `${g.name} 于${c.name}抚流民、宽赋役，人口 +${gain}（基础 ${base} + 政治 ${bonus}）${actionSkillNote(g, 'fumin')}${civicEvent(s, c)}`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
}

export function actConscript(s: GameState, cityId: string, generalId?: string, besieged = false): ActionResult {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return fail('此城不可征兵');
  if (c.kind !== 'city') return fail('副城关隘港口无可征之丁');
  const g = generalId ? s.generals[generalId] : pickActor(s, cityId, 'pol', 'conscript');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);
  if (c.food < 150 || c.gold < 200) return fail('钱粮不足（需粮150、钱200）');
  if (c.population < 30000) return fail('户口空虚，无可征之丁');
  if (c.garrison >= garrisonCap(c)) return fail('驻军已满，先扩充城防或他调');

  c.food -= 150;
  c.gold -= 200;
  let gain = Math.round(actionScore(s, g, 'conscript', 'pol'));
  gain = Math.min(gain, Math.round(c.population * 0.06), garrisonCap(c) - c.garrison);
  if (besieged) gain = Math.floor(gain / 2);
  c.population -= gain; // 士兵离开民籍
  addGarrisonMix(c, gain, recruitBias(c)); // 新兵依本城征募偏向入役（terrain/kind 定兵种）
  g.acted = true;
  // 征兵数为精确值，日志保留原数（规则测试按精确数字校验）
  const msg = `${g.name} 于${c.name}征兵 ${gain} 人（费粮150、钱200）${actionSkillNote(g, 'muyong')}${besieged ? '（兵临城下，收益减半）' : ''}`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
}

/** 遣散存活民兵返乡；不恢复战死者，也不改变正规驻军 */
export const demobilizeMilitia = (c: City): number => {
  const returned = c.reserve;
  c.population += returned;
  c.reserve = 0;
  delete c.reserveUntil;
  return returned;
};

/** 动员期间城池本地税粮产出降低两成 */
export const militiaYield = (c: City, amount: number): number => Math.floor(amount * (c.reserve > 0 ? .8 : 1));

/** 临时动员民兵守城，再次执行则提前遣散；每次占用武将行动 */
export const actReserve = (s: GameState, cityId: string, generalId?: string): ActionResult => {
  const c = s.cities[cityId];
  if (!c || c.owner === null || c.kind !== 'city') return fail('只能在城池动员民兵');
  const g = generalId ? s.generals[generalId] : pickActor(s, cityId, 'pol', 'reserve');
  if (!g || g.dead || g.captive || g.cityId !== cityId || g.faction !== c.owner) return fail('城中无可用武将');
  if (g.acted) return fail(`${g.name} 当月已行动`);
  if (c.reserve > 0) {
    const returned = demobilizeMilitia(c);
    g.acted = true;
    const msg = `${g.name} 于${c.name}遣散民兵 ${returned} 人，返乡恢复生产`;
    logLine(s, 'internal', msg);
    return { ok: true, msg };
  }
  const cap = reserveCapOf(c);
  if (cap <= 0) return fail('此城规模不足，不可动员民兵（需中城池以上）');
  if (c.food < 150 || c.gold < 150) return fail('钱粮不足（需粮150、钱150）');
  if (c.population < 30000) return fail('户口空虚，无可动员之丁');
  const gain = Math.min(cap, Math.floor(c.population * .05));
  c.gold -= 150;
  c.food -= 150;
  c.population -= gain;
  c.reserve = gain;
  c.reserveUntil = s.year * 12 + s.month + 3;
  g.acted = true;
  const msg = `${g.name} 于${c.name}动员民兵 ${gain} 人（费钱150、粮150；仅守城，每月耗粮，本地税粮产出减20%；三个月后遣散）`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
};

/** 操练正规驻军提升士气，不增加人数或改变兵种 */
export const actDrill = (s: GameState, cityId: string, generalId?: string): ActionResult => {
  const c = s.cities[cityId];
  if (!c || c.owner === null || c.kind !== 'city') return fail('只能在城池训练');
  const g = generalId ? s.generals[generalId] : pickActor(s, cityId, 'pol', 'train');
  if (!g || g.dead || g.captive || g.cityId !== cityId || g.faction !== c.owner) return fail('城中无可用武将');
  if (g.acted) return fail(`${g.name} 当月已行动`);
  if (c.garrison < 1000) return fail('训练至少需要1000驻军');
  if (c.morale >= 100) return fail('士气已满，无需操练');
  if (c.gold < 100 || c.food < 100) return fail('钱粮不足（需钱100、粮100）');
  const gain = Math.min(100 - c.morale, 5 + Math.floor(effStats(s, g).lead / 10));
  c.gold -= 100;
  c.food -= 100;
  c.morale += gain;
  g.acted = true;
  const msg = `${g.name} 于${c.name}操练驻军，士气 +${gain}（费钱100、粮100）`;
  logLine(s, 'internal', msg);
  return { ok: true, msg };
};

/** 训练：耗钱粮将驻军改练为目标兵种（整训/训良可提至六成），水兵唯江河之城可练 */
export function actTrain(s: GameState, cityId: string, troop: TroopTypeId, generalId?: string): ActionResult {
  const c = s.cities[cityId];
  if (!Object.hasOwn(TROOP_TYPES, troop)) return fail('未知兵种');
  if (!c || c.owner === null) return fail('此城不可训练');
  if (c.kind !== 'city') return fail('副城关隘港口非训练之地，唯城池可也');
  if (troop === 'nav' && !canTrainNaval(c)) return fail('此城非江河之滨，不可练水兵');
  const g = generalId ? s.generals[generalId] : pickActor(s, cityId, 'pol', 'train');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);
  if (c.gold < 100 || c.food < 100) return fail('钱粮不足（需钱100、粮100）');
  if (c.garrison < 1000) return fail('驻军太少，无可改练');
  const ratio = trainingRatio(s, g);
  const amount = Math.floor((c.garrison * ratio) / 100) * 100;
  const moved = retrainGarrison(c, troop, amount);
  if (moved <= 0) return fail('驻军皆为此兵种，无可改练');
  c.gold -= 100;
  c.food -= 100;
  g.acted = true;
  const msg = `${g.name} 于${c.name}将 ${moved} 人改练为${TROOP_TYPES[troop].name}（费钱100、粮100）${actionSkillNote(g, 'zhengxun')}${actionSkillNote(g, 'xunliang')}`;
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
  const g = generalId ? s.generals[generalId] : pickActor(s, cityId, 'int', 'treasure');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);
  if (c.gold < 150) return fail(`金钱不足，需要 150 金，还差 ${150 - c.gold} 金`);

  c.gold -= 150;
  g.acted = true;
  // 军师在侧，按图索骥更准：成功率受军师智力加成
  const p = Math.min(.9, .25 + effStats(s, g).int / 250 + advisorFavor(s, c.owner as FactionId));
  if (s.rng.chance(p)) {
    const rarity = { rare: 1, epic: 2, legend: 3 };
    const hit = g.skills.includes('chabao')
      ? hidden.reduce((best, t) => rarity[TREASURES[t.defId].rarity] > rarity[TREASURES[best.defId].rarity] ? t : best)
      : s.rng.pick(hidden);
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

/** 登用概率以出面武将的魅力为主、智力为辅，范围 10%～95% */
export const enlistChance = (s: GameState, g: General): number => Math.max(.1, Math.min(.95, .15 + g.charm * .006 + effStats(s, g).int * .0025));

/** 从本城守将中选出登用成功率最高者，搜索后的交涉不另耗行动 */
export const enlistActor = (s: GameState, cityId: string): General | null => cityGenerals(s, cityId)
  .filter(g => g.faction === s.cities[cityId]?.owner && hasDebuted(s, g))
  .sort((a, b) => enlistChance(s, b) - enlistChance(s, a) || a.id.localeCompare(b.id))[0] ?? null;

/** 搜索未发现人才时结算乡野事件，资源变化受库存与人口上限约束 */
const resolveSearchEvent = (s: GameState, c: City, g: General): ActionResult => {
  // 未发现人才后的事件权重：收益 96%（含遇匪 18%）、无发现 4%
  const event = s.rng.int(0, 99);
  let detail = '遍访乡野，未有发现';
  if (event < 14) {
    const gain = s.rng.int(120, 280); c.gold += gain;
    detail = `发现遗落钱箱，钱 +${gain}`;
  } else if (event < 28) {
    const gain = s.rng.int(200, 500); c.food += gain;
    detail = `寻得荒废粮仓，粮 +${gain}`;
  } else if (event < 42) {
    const gain = Math.max(0, Math.min(popCap(c) - c.population, s.rng.int(300, 800)));
    c.population += gain;
    detail = gain ? `接济流民，引其归城，人口 +${gain}` : '遇到流民，但城中户口已满，暂无人迁入';
  } else if (event < 52) {
    const gain = s.rng.int(100, 220); c.gold += gain;
    detail = `乡民感念德政，献金助军，钱 +${gain}`;
  } else if (event < 66 || (event >= 92 && event < 96)) {
    const role = generalArchetype(g);
    if (role === 'champion' || role === 'warrior') {
      const gain = s.rng.int(120, 180);
      c.gold += gain;
      detail = `击败盗匪，缴获钱财，钱 +${gain}`;
    } else {
      const gain = Math.max(0, Math.min(garrisonCap(c) - c.garrison, s.rng.int(100, 200)));
      addGarrisonMix(c, gain, recruitBias(c));
      detail = gain ? `说服盗匪加入我军，驻军 +${gain}` : '说服盗匪归降，驻军已满，遣其归乡';
    }
  } else if (event < 76 && c.commerce < 999) {
    const gain = Math.max(0, Math.min(999 - c.commerce, s.rng.int(4, 10)));
    c.commerce += gain;
    detail = gain ? `护送商队入城，市集兴旺，商业 +${gain}` : '护送商旅入城，市集兴盛，商业已至上限';
  } else if (event < 86 && c.agriculture < 999) {
    const gain = Math.max(0, Math.min(999 - c.agriculture, s.rng.int(4, 10)));
    c.agriculture += gain;
    detail = gain ? `访得老农，疏渠复垦荒田，农业 +${gain}` : '访得老农，巡看田渠，农业已至上限';
  } else if (event < 92) {
    const gain = Math.max(0, Math.min(tierOfCity(c).defenseCap - c.defense, s.rng.int(3, 8)));
    c.defense += gain;
    detail = gain ? `寻得一批旧兵器，修整守城器具，城防 +${gain}` : '寻得旧兵器，守城器具已齐备，城防已至上限';
  }
  const msg = `${g.name} 搜索：${detail}`;
  logLine(s, 'event', msg);
  return { ok: true, msg };
};

/** 访贤与军师判断共用人选，已在己方城池待登用的人才不再重复发现。 */
const searchCandidates = (s: GameState, city: City, deferEnlist: boolean): General[] =>
  freeGenerals(s, city.id).filter(g => !deferEnlist || !g.discovery ||
    g.discovery.factionId !== city.owner || s.cities[g.discovery.cityId]?.owner !== city.owner);

/** 有效智力每点增加半个百分点，满百时判断必准。 */
export const adviceAccuracy = (s: GameState, advisor: General): number =>
  .5 + Math.min(100, Math.max(0, effStats(s, advisor).int)) / 200;

/** 军师判断本城是否值得访贤、寻宝。独立随机流按城、月份和军师固定，不消耗战局随机数。 */
export const searchAdvice = (s: GameState, city: City) => {
  if (city.kind !== 'city' || city.owner !== s.playerFaction) return null;
  const advisor = factionAdvisor(s, city.owner);
  if (!advisor) return null;
  const accuracy = adviceAccuracy(s, advisor);
  let seed = s.seed;
  for (const ch of `${s.year}-${s.month}:${city.id}:${advisor.id}`) {
    seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  }
  const rng = new Rng(seed);
  return {
    advisor, accuracy,
    search: (searchCandidates(s, city, true).length > 0) === rng.chance(accuracy),
    treasure: (hiddenTreasuresIn(s, city.id).length > 0) === rng.chance(accuracy),
  };
};

export function actSearch(s: GameState, cityId: string, generalId?: string, deferEnlist = false): ActionResult {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return fail('此城不可搜索');
  if (c.kind !== 'city') return fail('副城关隘港口不可搜索');
  const pool = searchCandidates(s, c, deferEnlist);
  const g = generalId ? s.generals[generalId] : pickActor(s, cityId, 'int', 'search');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);
  g.acted = true;
  // 智力识才、魅力招贤；本城有可发现人才时额外提高 8 个百分点
  // 军师建议（参考三国志11）：荐才准确，搜索成功率受军师智力加成
  const p = Math.min(.95, .2 + (pool.length ? .08 : 0) + effStats(s, g).int / 250 + g.charm / 500 + skillValue(g, 'qingyu') + advisorFavor(s, c.owner as FactionId));
  if (pool.length && s.rng.chance(p)) {
    /** 按天赋挑选，避免佩宝改变引荐顺序 */
    const talent = (person: General): number => Math.max(person.lead, person.war, person.int, person.pol, person.charm);
    const found = g.skills.includes('jianxian')
      ? pool.reduce((best, person) => talent(person) > talent(best) ? person : best)
      : s.rng.pick(pool);
    if (deferEnlist) {
      found.discovery = { factionId: c.owner as FactionId, cityId, loyalty: Math.min(100, 75 + skillValue(g, 'nashi') + Math.round(skillValue(g, 'qingyu') * 100)) };
      addMerit(s, g, 1);
      const msg = `${g.name} 访得 ${found.name}`;
      logLine(s, 'event', msg);
      return { ok: true, msg };
    }
    if (!s.rng.chance(enlistChance(s, g))) {
      const msg = `${g.name} 搜索发现 ${found.name}，登用交涉未果`;
      logLine(s, 'event', msg);
      return { ok: true, msg };
    }
    delete found.discovery;
    found.faction = c.owner as FactionId;
    found.cityId = cityId;
    found.loyalty = Math.min(100, 75 + skillValue(g, 'nashi') + Math.round(skillValue(g, 'qingyu') * 100));
    found.acted = true;
    found.rank = initialRankFor(found); // 登用即授官
    addMerit(s, g, 1);
    if (c.owner === s.playerFaction) s.stats.recruits += 1;
    const msg = `${g.name} 搜索得 ${found.name}，授 ${RANKS[found.rank].name}！（统${found.lead} 武${found.war} 智${found.int} 政${found.pol} 魅${found.charm}）${actionSkillNote(g, 'qingyu')}`;
    logLine(s, 'event', msg);
    return { ok: true, msg };
  }
  return encounterOnSearch(s, c, g.id) ?? resolveSearchEvent(s, c, g);
}

/** 登用已访得的在野武将；交涉不另耗资源
 * @param s 当前战局
 * @param cityId 搜索所在城池
 * @param generalId 已发现的武将
 */
export const actEnlist = (s: GameState, cityId: string, generalId: string): ActionResult => {
  const c = s.cities[cityId], g = s.generals[generalId];
  if (s.winner || !c || c.kind !== 'city' || c.owner !== s.playerFaction) return fail('只能在己方城市登用');
  if (!g || g.dead || g.captive || g.faction !== null || !hasDebuted(s, g) || g.discovery?.factionId !== s.playerFaction || g.discovery.cityId !== cityId) return fail('此武将当前不可登用');
  const actor = enlistActor(s, cityId);
  if (!actor) return fail('城中无可出面登用的武将');
  const month = s.year * 12 + s.month;
  if (g.discovery.enlistAttemptMonth === month) return fail('本月已尝试登用此人，请下月再访');
  g.discovery.enlistAttemptMonth = month;
  if (!s.rng.chance(enlistChance(s, actor))) {
    const msg = `${actor.name} 劝说 ${g.name} 未果，对方尚有顾虑，下月可再尝试登用。`;
    logLine(s, 'event', msg);
    return { ok: true, msg };
  }
  g.faction = s.playerFaction;
  g.cityId = cityId;
  g.loyalty = g.discovery.loyalty;
  g.acted = true;
  g.rank = initialRankFor(g);
  delete g.discovery;
  s.stats.recruits += 1;
  const msg = `${g.name} 已登用，授 ${RANKS[g.rank].name}，驻于${c.name}。`;
  logLine(s, 'event', msg);
  return { ok: true, msg };
};

export function actRecruit(s: GameState, cityId: string, generalId?: string): ActionResult {
  const c = s.cities[cityId];
  if (!c || c.owner === null) return fail('此城不可经营');
  if (c.kind !== 'city') return fail('副城关隘港口无可劝之俘');
  const caps = captivesIn(s, cityId);
  if (!caps.length) return fail('城中无俘虏');
  const g = generalId ? s.generals[generalId] : pickActor(s, cityId, 'pol', 'recruit');
  if (!g || g.dead || g.captive || g.cityId !== cityId) return fail('城中无可用武将');
  if (g.faction !== c.owner) return fail('武将非本城守军');
  if (g.acted) return fail(`${g.name} 当月已行动`);

  const cap = caps.sort((a, b) => a.loyalty - b.loyalty)[0];
  g.acted = true;
  // 政治晓以利害、魅力动以恩义
  cap.loyalty = Math.max(0, cap.loyalty - Math.round((8 + effStats(s, g).pol / 8 + g.charm / 10) * (1 + skillValue(g, 'shanbian'))));
  const persuaded = !cap.loyalty && g.skills.includes('youlian');
  if (persuaded || s.rng.chance(Math.min(.9, (100 - cap.loyalty) / 130))) {
    cap.captive = false;
    // 归降不直接占用新势力的任命名额，保留功勋以便重新任命。
    if (RANKS[cap.rank]?.limit) cap.rank = RANKS[cap.rank].career === 'civil' ? 'civil-12' : 'wei';
    cap.faction = c.owner as FactionId;
    cap.loyalty = Math.min(100, 70 + skillValue(g, 'nashi'));
    addMerit(s, g, 1);
    if (c.owner === s.playerFaction) s.stats.surrenders += 1;
    // 归降者身上宝物缴入府库
    for (const t of Object.values(s.treasures)) {
      if (t.holder.type === 'held' && t.holder.generalId === cap.id) {
        t.holder = { type: 'stash', factionId: c.owner as FactionId };
      }
    }
    const msg = `${g.name} 晓以大义，俘虏 ${cap.name} 归降！${persuaded ? '（游说生效）' : ''}`;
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

/** 任军师：主公亲任本势力武将为军师（AI 势力自动推举，不设任免） */
export function actAppointAdvisor(s: GameState, generalId: string): ActionResult {
  const g = s.generals[generalId];
  if (!g || g.dead || g.captive || !g.faction) return fail('武将不可用');
  if (g.faction !== s.playerFaction) return fail('唯有主公可任免军师');
  if (isFactionLord(s, g)) return fail('主公不可任为军师');
  if (!hasDebuted(s, g)) return fail(`${g.name} 尚未登场，无可任免`);
  if (factionAdvisor(s, g.faction)?.id === g.id) return fail(`${g.name} 已任军师`);
  s.factions[g.faction].advisorId = g.id;
  const e = effStats(s, g);
  const msg = `主公任 ${g.name} 为军师（统${e.lead} 智${e.int}），搜索寻宝得其助，十月诸城入粮`;
  logLine(s, 'event', msg);
  return { ok: true, msg };
}

/** 免军师：取消所任，军师复由「统率+智力」最高者自动推举 */
export function actDismissAdvisor(s: GameState): ActionResult {
  const f = s.factions[s.playerFaction];
  if (!f.advisorId) return fail('未曾另任军师，现行军师即自动推举');
  const prev = s.generals[f.advisorId];
  f.advisorId = undefined;
  const auto = factionAdvisor(s, s.playerFaction);
  const msg = `免 ${prev?.name ?? '前军师'} 军师之职，还归自动推举${auto ? `，${auto.name} 为首` : ''}`;
  logLine(s, 'event', msg);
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
  const event = advanceCalendar(s);
  if (event) logLine(s, 'event', event);
  monthlyResolution(s);
  s.turnCount += 1;
  checkVictory(s);
}

/** 按进入的月份同时播报收获与新登场人物。 */
export const advanceCalendar = (s: GameState): string => {
  s.month = s.month % 12 + 1;
  if (s.month === 1) s.year++;
  const militiaEvents: string[] = [];
  for (const c of Object.values(s.cities)) {
    if (!c.reserve) { delete c.reserveUntil; continue; }
    // 旧档民兵首次推进时补上服役期限，人数与人口不重复迁移
    c.reserveUntil ??= s.year * 12 + s.month + 2;
    if (s.year * 12 + s.month >= c.reserveUntil) {
      const returned = demobilizeMilitia(c);
      const msg = `${c.name}民兵期满，${returned} 人返乡务农`;
      militiaEvents.push(msg);
    }
  }
  const visitor = [...militiaEvents, tickEncounters(s)].filter(Boolean).join(' ');
  const harvest = s.month === 4 ? '四月收金' : s.month === 10 ? '十月收粮' : '';
  const arrivals = freeGenerals(s).filter(g => g.debutYear === s.year && g.debutMonth === s.month);
  if (arrivals.length) {
    return `${visitor ? visitor + ' ' : ''}${harvest ? harvest + '。' : ''}贤才出世：${arrivals.map(g => g.name).join('、')}，可在对应城池搜索登用。`;
  }
  return [visitor, s.month === 1 ? `${s.year}年正月。烽火未息，逐鹿方长。` : harvest].filter(Boolean).join(' ');
};

/** 保留原月产量的取整规则，按收获时的城况一次入库全年产出 */
export const annualYield = (monthly: number): number => Math.round(monthly) * 12;

/** 按收获时人口，每万人每年增收 120 金、240 粮。 */
export const populationYield = (c: City): number => Math.round(c.population * .012);

function monthlyResolution(s: GameState): void {
  // 统计各势力城池数：只剩最后一城的势力人心涣散
  const cityCountByFaction: Record<string, number> = {};
  for (const c of Object.values(s.cities)) {
    if (c.kind === 'city' && c.owner) cityCountByFaction[c.owner] = (cityCountByFaction[c.owner] ?? 0) + 1;
  }
  // 同主副城和港口的输送也在收获月入库，供当月支用
  for (const c of Object.values(s.cities)) {
    if (!c.owner) continue;
    if (c.kind === 'fort' && c.mainId) {
      const main = s.cities[c.mainId];
      if (main.owner !== c.owner) continue;
      if (s.month === 4) main.gold += annualYield(c.yieldGold ?? 0);
      if (s.month === 10) main.food += annualYield(c.yieldFood ?? 0);
    } else if (s.month === 4 && c.kind === 'port' && c.linkId && c.trade) {
      const portCity = s.cities[c.linkId];
      if (portCity.owner === c.owner) portCity.gold += annualYield(c.trade);
    }
  }
  const unpaidCities = new Set<string>();
  for (const c of Object.values(s.cities)) {
    if (c.kind !== 'city' || c.owner === null) continue;
    const gens = cityGenerals(s, c.id);
    const upkeep = Math.ceil((c.garrison + c.reserve) / 150 * (gens.some(g => g.faction === c.owner && skillValue(g, 'jieliang')) ? .9 : 1));
    if (!gens.length) {
      c.food = Math.max(0, c.food - upkeep);
      removeGarrisonMix(c, Math.round(c.garrison * 0.05));
      c.morale = Math.max(5, c.morale - 5);
      if (c.owner === s.playerFaction) {
        logLine(s, 'event', `${c.name} 无将镇守，军心涣散，守军自溃`);
      }
      continue;
    }
    if (s.month === 4) {
      const polSum = gens.reduce((t, g) => t + g.pol, 0);
      c.gold += militiaYield(c, annualYield(c.commerce / 20 + polSum / 40) + populationYield(c));
    }
    if (s.month === 10) {
      const farm = gens.some(g => g.faction === c.owner && skillValue(g, 'tuntian'));
      c.food += militiaYield(c, annualYield(c.agriculture / 8 * (farm ? 1.2 : 1)) + populationYield(c) * 2) + advisorProvision(s, c.owner);
    }
    // 俸禄：每月自驻城府库支给；钱不足则欠俸，诸将忠诚受损
    const salary = gens.reduce((t, g) => t + (g.faction === c.owner ? (RANKS[g.rank]?.salary ?? 0) : 0), 0);
    if (salary > 0) {
      if (c.gold >= salary) {
        c.gold -= salary;
      } else {
        unpaidCities.add(c.id);
        for (const g of gens) {
          if (g.faction === c.owner && !isFactionLord(s, g)) g.loyalty = Math.max(0, g.loyalty - 3);
        }
        if (c.owner === s.playerFaction) {
          logLine(s, 'event', `${c.name} 府库空虚，是月不能支俸（欠 ${salary - c.gold} 钱），诸将离心（忠诚 -3）`);
        }
        c.gold = 0;
      }
    }
    c.food -= upkeep;
    if (c.food < 0) {
      c.food = 0;
      c.morale = Math.max(5, c.morale - 8);
      const desert = Math.round(c.garrison * 0.06 * (gens.some((g) => g.faction === c.owner && hasDebuted(s, g) && skillValue(g, 'jizhen')) ? .5 : 1));
      removeGarrisonMix(c, desert);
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
  for (const g of Object.values(s.generals)) {
    if (g.dead) continue;
    g.acted = false;
    if (g.captive) {
      // 被俘者不具主公身份（见 isFactionLord），一律按普通俘虏结算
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
        // 主公无忠诚一说：末城不衰减、不挂印而去，常月亦无增长
        if (cityCountByFaction[g.faction] === 1 && !isFactionLord(s, g)) {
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
          if (!unpaidCities.has(c.id) && !isFactionLord(s, g)) {
            g.loyalty = Math.min(100, g.loyalty + 1 + (g.charm >= 85 ? 1 : 0) + (cityGenerals(s, c.id).some((ally) => ally.faction === c.owner && hasDebuted(s, ally) && skillValue(ally, 'fuzhong')) ? 1 : 0));
          }
        }
        // 功勋迁转：积功至此职之阈值即自动进位
        if (g.faction) {
          const nxt = promoteOfficer(s, g);
          if (nxt) {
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
