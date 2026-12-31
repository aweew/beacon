import type { City, GameState } from './types';
import { SPECIAL_CHARACTERS } from './special-characters';
import { hasDebuted } from './general-origins';
import { popCap } from './engine';
import { tierOfCity, TREASURES } from './data';
import { aptitudesOf } from './general-profile';
import { Rng } from './rng';

export type Service = 'clinic' | 'relief' | 'rest' | 'school' | 'walls' | 'talent' | 'treasure' | 'review' | 'gift' | 'trade';
export interface EncounterOffer { service: Service; target?: string; }
export interface EncounterVisit { id: string; cityId: string; arrival: number; offers: EncounterOffer[]; actorId?: string; }
export interface EncounterClue { kind: 'talent' | 'treasure'; target: string; cityId: string; month: number; }
export interface EncounterState {
  start: number; checked: number; misses: number; rng: number; lastDeparture?: number;
  departed: Record<string, number>; seen: string[]; gifts: string[];
  active?: EncounterVisit; clues: EncounterClue[];
}
interface EncounterDefinition { cities: string[]; services: Service[]; }
/** 出场地域为玩法选址，服务不等于加入该城势力 */
export const ENCOUNTERS: Record<string, EncounterDefinition> = {
  huatuo: { cities: ['qiao', 'xuchang', 'chenliu', 'xuzhou'], services: ['clinic'] },
  zhangzhongjing: { cities: ['wancheng', 'changsha', 'xiangyang', 'jiangxia'], services: ['relief'] },
  wupu: { cities: ['lujiang', 'shouchun', 'xuzhou'], services: ['rest'] },
  fana: { cities: ['xiaopei', 'xiapi', 'xuzhou'], services: ['clinic'] },
  zuoci: { cities: ['lujiang', 'qiao', 'chenliu', 'luoyang'], services: ['treasure'] },
  yuji: { cities: ['kuaiji', 'wu', 'jianye', 'chaisang'], services: ['relief'] },
  guanlu: { cities: ['pingyuan', 'beihai', 'zhuo'], services: ['treasure', 'talent'] },
  simahui: { cities: ['xiangyang', 'jiangling', 'jiangxia'], services: ['talent'] },
  pangdegong: { cities: ['xiangyang', 'jiangling', 'yiling'], services: ['talent'] },
  huzhao: { cities: ['xuchang', 'luoyang', 'qiao'], services: ['talent'] },
  guanning: { cities: ['beihai', 'xiangping', 'jixian'], services: ['clinic'] },
  zhengxuan: { cities: ['beihai', 'xuzhou', 'xiapi'], services: ['school'] },
  huangchengyan: { cities: ['xiangyang', 'jiangling', 'yiling'], services: ['walls', 'talent'] },
  cuizhouping: { cities: ['xiangyang', 'wancheng', 'jiangling'], services: ['talent'] },
  xushao: { cities: ['xuchang', 'qiao', 'shouchun'], services: ['review'] },
  zhangshiping: { cities: ['zhuoxian', 'jixian', 'pingyuan', 'nanpi'], services: ['gift', 'trade'] },
  sushuang: { cities: ['zhuoxian', 'jixian', 'pingyuan', 'jinyang'], services: ['trade'] },
};
/** 年月索引用于跨年期限和冷却 */
export const encounterMonth = (s: Pick<GameState, 'year' | 'month'>): number => s.year * 12 + s.month - 1;
/** 新局与缺字段旧档均从当前月份建立计时，不追发过往机会 */
export const initEncounters = (s: GameState): EncounterState => s.encounters ??= {
  start: encounterMonth(s), checked: encounterMonth(s), misses: 0,
  rng: new Rng(s.seed ^ 0x51ec1a1).snapshot(), departed: {}, seen: [], gifts: [], clues: [],
};
/** 独立随机流，不改变普通招募和战斗的抽取序列 */
const random = (s: GameState): number => {
  const e = initEncounters(s), rng = Rng.restore(e.rng);
  const value = rng.next(); e.rng = rng.snapshot(); return value;
};
/** 特殊人物相关军情保留年月 */
const note = (s: GameState, text: string): void => { s.log.push({ year: s.year, month: s.month, kind: 'event', text }); };
/** 线索候选仅包括已登场且没有待登用发现记录的人才 */
const talentAvailable = (s: GameState, id: string): boolean => {
  const g = s.generals[id];
  return !!g && !g.dead && !g.captive && g.faction === null && !g.discovery && hasDebuted(s, g);
};
/** 线索失效检查供结果、情报与地图跳转共用 */
export const clueValid = (s: GameState, clue: EncounterClue): boolean => clue.kind === 'talent'
  ? talentAvailable(s, clue.target) && s.generals[clue.target].birthCityId === clue.cityId
  : s.treasures[clue.target]?.holder.type === 'hidden' && (s.treasures[clue.target].holder as { cityId: string }).cityId === clue.cityId;
/** 构造稳定的候选服务，显示和重开面板不会重抽目标 */
const offersFor = (s: GameState, id: string): EncounterOffer[] => ENCOUNTERS[id].services.map(service => {
  let target: string | undefined;
  if (service === 'talent') {
    target = Object.values(s.generals).filter(g => talentAvailable(s, g.id)).sort((a, b) => {
      /** 己方领地优先，其次地域或文臣倾向 */
      const score = (g: typeof a): number => Number(s.cities[g.birthCityId]?.owner === s.playerFaction) * 1000
        + Number(id === 'pangdegong' && ENCOUNTERS[id].cities.includes(g.birthCityId)) * 100
        + (id === 'huzhao' ? Math.max(g.int, g.pol) : Math.max(g.int, g.war, g.lead));
      return score(b) - score(a) || a.id.localeCompare(b.id);
    })[0]?.id;
  } else if (service === 'treasure') {
    target = Object.keys(s.treasures).filter(key => s.treasures[key].holder.type === 'hidden')
      .sort((a, b) => Number(s.cities[(s.treasures[b].holder as { cityId: string }).cityId]?.owner === s.playerFaction)
        - Number(s.cities[(s.treasures[a].holder as { cityId: string }).cityId]?.owner === s.playerFaction) || a.localeCompare(b))[0];
  } else if (service === 'review') {
    target = Object.values(s.generals).find(g => g.discovery?.factionId === s.playerFaction && !g.dead && !g.captive && g.faction === null && hasDebuted(s, g))?.id;
  }
  return { service, ...(target ? { target } : {}) };
});
/** 计算当前真实费用与收益，不修改状态 */
export const encounterService = (s: GameState, visit: EncounterVisit, offer: EncounterOffer) => {
  const c = s.cities[visit.cityId];
  let gold = 0, food = 0, population = 0, morale = 0, agriculture = 0, defense = 0;
  let label = '', detail = '', valid = !!c && c.owner === s.playerFaction;
  if (!c) return { label: '', detail: '', valid: false, affordable: false, gold, food, population, morale, agriculture, defense };
  switch (offer.service) {
    case 'clinic': label = visit.id === 'guanning' ? '讲学安民' : '开设医棚'; food = visit.id === 'fana' ? -60 : -100; population = Math.max(0, Math.min(visit.id === 'fana' ? 180 : 300, popCap(c) - c.population)); valid &&= population > 0; break;
    case 'relief': label = '施药赈济'; food = -150; population = Math.max(0, Math.min(250, popCap(c) - c.population)); morale = Math.max(0, Math.min(3, 100 - c.morale)); valid &&= population + morale > 0; break;
    case 'rest': label = '传授养生'; food = -100; morale = Math.max(0, Math.min(5, 100 - c.morale)); valid &&= morale > 0; break;
    case 'school': label = '兴学助农'; gold = -100; agriculture = Math.max(0, Math.min(5, 999 - c.agriculture)); valid &&= agriculture > 0; break;
    case 'walls': label = '指点工事'; gold = -100; defense = Math.max(0, Math.min(5, tierOfCity(c).defenseCap - c.defense)); valid &&= defense > 0; break;
    case 'trade': label = '商旅购粮'; gold = -100; food = 200; break;
    case 'gift': label = '接受资助'; gold = 150; food = 200; valid &&= !s.encounters?.gifts.includes(visit.id); break;
    case 'talent': {
      label = '请教人才去处'; valid &&= !!offer.target && talentAvailable(s, offer.target);
      const g = offer.target ? s.generals[offer.target] : undefined;
      if (g) detail = `${g.name}尚在${s.cities[g.birthCityId]?.name}，${s.cities[g.birthCityId]?.owner === s.playerFaction ? '可在当地继续搜访' : '当前不在我方领地，需取得城池后搜访'}`;
      break;
    }
    case 'treasure': {
      label = '询问宝物线索'; const t = offer.target ? s.treasures[offer.target] : undefined;
      valid &&= t?.holder.type === 'hidden';
      if (t?.holder.type === 'hidden') detail = `${TREASURES[t.defId]?.name}仍埋藏于${s.cities[t.holder.cityId]?.name}，需自行寻宝`;
      break;
    }
    case 'review': {
      label = '请先生品评'; const g = offer.target ? s.generals[offer.target] : undefined;
      valid &&= !!g && !g.dead && !g.captive && g.faction === null && g.discovery?.factionId === s.playerFaction && hasDebuted(s, g);
      if (g) {
        const strengths = [['统率', g.lead], ['武力', g.war], ['智力', g.int], ['政治', g.pol], ['魅力', g.charm]] as const;
        const best = [...strengths].sort((a, b) => b[1] - a[1])[0];
        detail = `${g.name}以${best[0]}${best[1]}见长，宜${best[0] === '政治' ? '经营内政' : best[0] === '智力' ? '献策搜访' : best[0] === '魅力' ? '招贤交涉' : '领军作战'}。适性：骑${aptitudesOf(g).horse}、枪${aptitudesOf(g).spear}、弩${aptitudesOf(g).bow}；不改变属性或登用概率`;
      }
      break;
    }
  }
  if (!detail) detail = ([['钱', gold], ['粮', food], ['人口', population], ['士气', morale], ['农业', agriculture], ['城防', defense]] as const)
    .filter(([, n]) => n !== 0).map(([name, n]) => `${name}${n > 0 ? '+' : ''}${n}`).join('，');
  return { label, detail, valid, affordable: c.gold + gold >= 0 && c.food + food >= 0, gold, food, population, morale, agriculture, defense };
};
/** 当前机会有效性；过期和城池易主时禁止拜访及领取 */
export const activeEncounter = (s: GameState): EncounterVisit | undefined => {
  const v = s.encounters?.active;
  return v && !s.generals[v.id] && encounterMonth(s) < v.arrival + 3 && s.cities[v.cityId]?.owner === s.playerFaction ? v : undefined;
};
/** 离去时记录冷却，领取和放弃均不可重抽 */
const depart = (s: GameState): void => {
  const e = initEncounters(s), v = e.active;
  if (!v) return;
  e.departed[v.id] = e.lastDeparture = encounterMonth(s);
  delete e.active;
};
/** 月初机会调度，每月最多执行一次 */
export const tickEncounters = (s: GameState): string => {
  const e = initEncounters(s), now = encounterMonth(s);
  if (e.checked >= now) return '';
  e.checked = now;
  let text = '';
  if (e.active && !activeEncounter(s)) { text = `${SPECIAL_CHARACTERS[e.active.id].name}已经离去，拜访机会结束。`; depart(s); }
  if (e.active || s.winner || now <= e.start || e.lastDeparture !== undefined && now - e.lastDeparture < 3) return text;
  const candidates: EncounterVisit[] = [];
  for (const [id, def] of Object.entries(ENCOUNTERS)) {
    if (s.generals[id] || e.departed[id] !== undefined && now - e.departed[id] < 12 || id === 'guanlu' && now - e.start < 36) continue;
    const offers = offersFor(s, id);
    for (const cityId of def.cities) {
      const v = { id, cityId, arrival: now, offers };
      const available = offers.filter(o => { const x = encounterService(s, v, o); return x.valid && x.affordable; });
      if (s.cities[cityId]?.kind === 'city' && available.length) candidates.push({ ...v, offers: available });
    }
  }
  if (!candidates.length) return text;
  e.misses++;
  if (e.seen.length && e.misses < 6 && random(s) >= .3) return text;
  // 按人物而非城市数量加权；未见者三倍，左慈半权重
  const ids = [...new Set(candidates.map(v => v.id))];
  const weights = ids.map(id => (e.seen.includes(id) ? 2 : 6) * (id === 'zuoci' ? .5 : 1));
  let point = random(s) * weights.reduce((a, b) => a + b, 0), selected = ids[ids.length - 1];
  for (let i = 0; i < ids.length; i++) { point -= weights[i]; if (point < 0) { selected = ids[i]; break; } }
  const places = candidates.filter(v => v.id === selected);
  e.active = places[Math.floor(random(s) * places.length)];
  if (!e.seen.includes(selected)) e.seen.push(selected);
  e.misses = 0;
  return `${text}${s.cities[e.active.cityId].name}传闻：${SPECIAL_CHARACTERS[selected].role}${SPECIAL_CHARACTERS[selected].name}来访，停留3个月，可派将拜访。`;
};
/** 可拜访将领必须在本城且当月未行动；出征将领无驻城 */
export const encounterActors = (s: GameState, cityId: string) => Object.values(s.generals).filter(g => g.cityId === cityId && g.faction === s.playerFaction && !g.acted && !g.dead && !g.captive && hasDebuted(s, g));
/** 主动拜访与已耗行动的搜索偶遇共用待决状态 */
export const beginEncounter = (s: GameState, cityId: string, actorId: string, search = false): { ok: boolean; msg: string } => {
  const v = activeEncounter(s), g = s.generals[actorId];
  if (s.winner || !v || v.cityId !== cityId) return { ok: false, msg: '此地已无可拜访的人物' };
  if (v.actorId) return { ok: false, msg: '此次拜访已开始，请继续选择' };
  if (!g || g.cityId !== cityId || g.faction !== s.playerFaction || g.dead || g.captive || !hasDebuted(s, g) || g.acted && !search) return { ok: false, msg: '武将不在本城或本月已行动' };
  if (!v.offers.some(o => { const x = encounterService(s, v, o); return x.valid && x.affordable; })) return { ok: false, msg: '当前没有可用服务，请稍后再来' };
  g.acted = true; v.actorId = actorId;
  const msg = `${g.name}拜访${SPECIAL_CHARACTERS[v.id].name}，请在访客面板选择帮助或辞别`;
  note(s, msg); return { ok: true, msg };
};
/** 搜访失败后的独立偶遇判定，不生成新人、不额外消耗行动 */
export const encounterOnSearch = (s: GameState, c: City, actorId: string): { ok: boolean; msg: string } | null => {
  const v = activeEncounter(s);
  if (!v || v.actorId || v.cityId !== c.id || c.owner !== s.playerFaction || random(s) >= .2) return null;
  const result = beginEncounter(s, c.id, actorId, true); return result.ok ? result : null;
};
/** 领取一次服务，结算时重新检查资源与目标；关闭弹窗不会调用本函数 */
export const chooseEncounter = (s: GameState, id: string, arrival: number, service: Service | 'leave'): { ok: boolean; msg: string } => {
  const v = activeEncounter(s);
  if (s.winner || !v || !v.actorId || v.id !== id || v.arrival !== arrival) return { ok: false, msg: '此次拜访已经结束或失效' };
  if (service === 'leave') { const msg = `辞别${SPECIAL_CHARACTERS[v.id].name}，不消耗钱粮`; note(s, msg); depart(s); return { ok: true, msg }; }
  const offer = v.offers.find(o => o.service === service);
  if (!offer) return { ok: false, msg: '没有这项服务' };
  const x = encounterService(s, v, offer);
  if (!x.valid || !x.affordable) return { ok: false, msg: !x.valid ? '目标或收益已失效，请选择其他服务或辞别' : '本城钱粮不足' };
  const c = s.cities[v.cityId];
  c.gold += x.gold; c.food += x.food; c.population += x.population; c.morale += x.morale; c.agriculture += x.agriculture; c.defense += x.defense;
  const e = initEncounters(s);
  if (service === 'gift') e.gifts.push(v.id);
  if ((service === 'talent' || service === 'treasure') && offer.target) {
    const cityId = service === 'talent' ? s.generals[offer.target].birthCityId : (s.treasures[offer.target].holder as { cityId: string }).cityId;
    e.clues = e.clues.filter(clue => clue.kind !== service || clue.target !== offer.target);
    e.clues.push({ kind: service, target: offer.target, cityId, month: encounterMonth(s) });
  }
  const msg = `${c.name} · ${SPECIAL_CHARACTERS[v.id].name}：${x.detail}`;
  note(s, msg); depart(s); return { ok: true, msg };
};

/** 校验外部存档，旧档仅补缺失字段，损坏数据不默默重置 */
export const validateEncounters = (s: GameState): void => {
  if (s.encounters === undefined) { initEncounters(s); return; }
  const e = s.encounters, now = encounterMonth(s);
  /** 月份与计数均须非负安全整数 */
  const integer = (n: unknown, max = now): n is number => Number.isSafeInteger(n) && Number(n) >= 0 && Number(n) <= max;
  /** 存档中的特殊人物编号只允许配置中的自有键 */
  const person = (id: unknown): id is string => typeof id === 'string' && Object.hasOwn(ENCOUNTERS, id);
  /** 数组不能含重复人物或原型属性 */
  const people = (ids: unknown): ids is string[] => Array.isArray(ids) && ids.every(person) && new Set(ids).size === ids.length;
  if (!e || !integer(e.start) || !integer(e.checked) || e.checked < e.start || !integer(e.misses, 6) || !integer(e.rng, 0xffffffff)
    || !e.departed || typeof e.departed !== 'object' || Array.isArray(e.departed)
    || Object.entries(e.departed).some(([id, month]) => !person(id) || !integer(month))
    || !people(e.seen) || !people(e.gifts) || e.gifts.some(id => id !== 'zhangshiping')
    || e.lastDeparture !== undefined && !integer(e.lastDeparture)
    || !Array.isArray(e.clues) || e.clues.length > Object.keys(s.generals).length + Object.keys(s.treasures).length) throw new Error('特殊人物存档无效');
  for (const clue of e.clues) {
    if (!clue || !['talent', 'treasure'].includes(clue.kind) || !integer(clue.month) || !Object.hasOwn(s.cities, clue.cityId)
      || !Object.hasOwn(clue.kind === 'talent' ? s.generals : s.treasures, clue.target)) throw new Error('特殊人物线索无效');
  }
  const v = e.active;
  if (v !== undefined) {
    if (!v || !person(v.id) || !Object.hasOwn(s.cities, v.cityId) || !ENCOUNTERS[v.id].cities.includes(v.cityId)
      || !integer(v.arrival) || v.arrival < e.start || !e.seen.includes(v.id)
      || v.actorId !== undefined && !Object.hasOwn(s.generals, v.actorId)
      || !Array.isArray(v.offers) || v.offers.length < 1 || v.offers.length > 2 || new Set(v.offers.map(o => o?.service)).size !== v.offers.length) throw new Error('特殊人物来访无效');
    for (const o of v.offers) {
      if (!o || !ENCOUNTERS[v.id].services.includes(o.service)
        || ['talent', 'review', 'treasure'].includes(o.service) && (typeof o.target !== 'string' || !Object.hasOwn(o.service === 'treasure' ? s.treasures : s.generals, o.target))
        || !['talent', 'review', 'treasure'].includes(o.service) && o.target !== undefined) throw new Error('特殊人物服务无效');
    }
  }
};
