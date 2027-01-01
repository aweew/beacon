import { monthlyArmyFood, marchMode, marchReachable, isMovementAction } from './mobility';
export { monthlyArmyFood } from './mobility';
import { finishProduction } from './armaments';
import { aiCityNeeds, runAiCityAffairs } from './ai-civic';
import { hasDebuted } from '../general-origins';
import { militiaYield, advanceCalendar, annualYield, populationYield, advisorProvision, cityGenerals, isFactionLord, popCap, promoteOfficer, removeGarrisonMix } from '../engine';
import { RANKS, nextRankOf } from '../data';
import { facilityBlocks, routeTo, armyAt, distance, facilityAt, hexKey, inEnemyZone, lineOfSight, neighbors, reachable } from './grid';
import { armyMp, armyName, canAttack, damage, hasDefender, hasSkill, hurt, record, recordUnderAttack } from './combat';
import { apMax, hasTech, skillIncome } from './tech';
import { applyAiOrder, commandError } from './commands';
import { cloneState } from './state';
import { settleAwards } from './awards';
import { suggestDeployment } from './world';
import { FACILITIES, WEAPONS, isFacilityComplete, type Army, type Command, type Hex, type TacticalState } from './types';

/** 按已结算月数计算开局休整期，兼容旧存档的战术回合计数 */
const AI_DEPLOYMENT_START_MONTH = 6;

/** 补给路径限定六步，不穿越敌控制区、水面和敌城 */
export const supplyConnected = (s: TacticalState, a: Army, start: Hex, max = 6): boolean => {
  // 起点也属于粮道，敌占或敌控制区封锁不能通过向安全地格扩展来绕过
  const occupant = armyAt(s, start);
  if (!s.tiles[hexKey(start)] || occupant && occupant.faction !== a.faction || inEnemyZone(s, a, start)) return false;
  const seen = new Set([hexKey(start)]), queue = [{ h: start, n: 0 }];
  while (queue.length) {
    const { h, n } = queue.shift()!;
    if (hexKey(h) === hexKey(a)) return true;
    if (n >= max) continue;
    for (const p of neighbors(h)) {
      const key = hexKey(p), tile = s.tiles[key];
      if (!tile || seen.has(key) || inEnemyZone(s, a, p) || facilityBlocks(facilityAt(s, p), a)) continue;
      if (tile.ground === 'water' && !tile.bridge && a.weapon !== 'ship') continue;
      if (a.weapon === 'ship' && tile.ground !== 'water' && key !== hexKey(a)) continue;
      if (tile.cityId && s.game.cities[tile.cityId].owner !== a.faction) continue;
      const occupant = armyAt(s, p);
      if (occupant && occupant.faction !== a.faction) continue;
      seen.add(key); queue.push({ h: p, n: n + 1 });
    }
  }
  return false;
};
/** 城防射击作为独立 AI 行动，队列编号随现有存档一起恢复 */
export interface DefenseOrder {
  id: string;
  faction: string;
  name: string;
  at: Hex;
  amount: number;
  targets: string[];
}

/** 按射程与视线选取守备目标，优先攻城器械 */
const defenseOrders = (s: TacticalState, faction: string): DefenseOrder[] => {
  const sources = [
    ...Object.values(s.game.cities).filter(c => c.owner === faction && c.garrison + c.reserve > 0).map(c => ({
      id: `defense:city:${c.id}`, name: `${c.name}守军`, at: s.cityHex[c.id], amount: Math.min(350, 80 + Math.round(c.garrison / 40)),
      count: c.reserve > 0 && hasDefender(s, c.id, 'xiangyong') ? 2 : 1,
    })),
    ...Object.values(s.facilities).filter(f => f.faction === faction && f.kind === 'tower' && isFacilityComplete(f)).map(f => ({
      id: `defense:tower:${f.id}`, name: '箭楼', at: { q: f.q, r: f.r }, amount: 180, count: 1,
    })),
  ];
  return sources.map(source => ({ ...source, faction, targets: Object.values(s.armies)
    .filter(a => a.faction !== faction && distance(a, source.at) <= 2 && lineOfSight(s, source.at, a))
    .sort((a, b) => Number(['ram', 'catapult'].includes(b.weapon)) - Number(['ram', 'catapult'].includes(a.weapon)) || a.troops - b.troops)
    .slice(0, source.count).map(a => a.id) })).filter(order => order.targets.length);
};

/** 一处守备每月射击一次，军报记录实际兵力损失 */
const resolveDefense = (s: TacticalState, order: DefenseOrder): void => {
  for (const id of order.targets) {
    const target = s.armies[id];
    if (!target) continue;
    const name = armyName(s, target), troops = target.troops;
    recordUnderAttack(s, target.faction, name);
    hurt(s, target, order.amount, order.faction);
    if (target.faction === s.game.playerFaction || order.faction === s.game.playerFaction) {
      record(s, `${order.name}放箭反击${name}，损失 ${troops - (s.armies[id]?.troops ?? 0)} 人`);
    }
  }
};

/** 玩家守备仍在每月我军行动开始时射击 */
const defenses = (s: TacticalState, faction: string): void => {
  for (const { id } of defenseOrders(s, faction)) {
    const order = defenseOrders(s, faction).find(order => order.id === id);
    if (order) resolveDefense(s, order);
  }
};
/** 月末支俸、人口增长与行动重置 */
const monthly = (s: TacticalState, event: string): void => {
  let salaryPaid = 0, salaryOwed = 0, populationGrowth = 0;
  for (const c of Object.values(s.game.cities)) {
    if (!c.owner) continue;
    const gs = cityGenerals(s.game, c.id).filter(g => g.faction === c.owner);
    const field = Object.values(s.armies).filter(a => a.home === c.id && a.faction === c.owner).flatMap(a => a.officers.map(id => s.game.generals[id]));
    const paid = [...gs, ...field];
    const salary = paid.reduce((n, g) => n + (RANKS[g.rank]?.salary ?? 0), 0);
    const enough = c.gold >= salary;
    if (c.owner === s.game.playerFaction) {
      salaryPaid += Math.min(c.gold, salary);
      salaryOwed += Math.max(0, salary - c.gold);
    }
    c.gold = Math.max(0, c.gold - salary);
    // 主公无忠诚一说：俸禄照支，忠诚不增不减
    const reassured = !enough && gs.some(g => hasDebuted(s.game, g) && g.skills.includes('fuzhong'));
    for (const g of paid) {
      if (isFactionLord(s.game, g) || (reassured && g.cityId === c.id)) continue;
      g.loyalty = Math.max(0, Math.min(100, g.loyalty + (enough ? 1 : -3)));
    }
    const populationBefore = c.population;
    if (c.kind === 'city') c.population = Math.min(popCap(c), c.population + Math.round(c.population * .005));
    if (c.owner === s.game.playerFaction) populationGrowth += c.population - populationBefore;
  }
  const candidates: string[] = [];
  for (const g of Object.values(s.game.generals)) {
    g.acted = false;
    if (!g.faction || g.dead || g.captive || !hasDebuted(s.game, g)) continue;
    const rank = nextRankOf(g.rank);
    if (!rank || g.merit < rank.merit) continue;
    if (rank.limit && g.faction === s.game.playerFaction) {
      candidates.push(g.name);
      continue;
    }
    if (!promoteOfficer(s.game, g)) continue;
    if (g.faction === s.game.playerFaction) record(s, `${g.name}积功晋升${rank.name}，基础领兵上限 ${rank.cap}，月俸 ${rank.salary} 金`);
  }
  if (candidates.length) {
    const names = candidates.slice(0, 3).join('、') + (candidates.length > 3 ? `等${candidates.length}人` : '');
    record(s, `${names}功勋达标，可在人物详情的晋升路径查看名额`);
  }
  const income = skillIncome(s);
  s.realm.skill += income;
  s.game.turnCount++;
  record(s, `我方月结 · 俸禄实付 ${salaryPaid} 金，欠俸 ${salaryOwed} 金；人口 ${populationGrowth >= 0 ? '+' : ''}${populationGrowth} 人`);
  record(s, `${s.game.year}年${s.game.month}月 · 月结，技巧值 +${income}`);
  if (event) record(s, event);
};
/** 月末持续伤害、兵粮与士气；所有兵员只属于一个耗粮位置 */
const finishTurn = (s: TacticalState): void => {
  for (const [key, fire] of Object.entries(s.fires)) {
    const a = armyAt(s, fire);
    if (a) { hurt(s, a, Math.ceil(a.troops * .03 * (hasSkill(s, a, 'huobei', 'advisor') ? .5 : 1))); a.morale = Math.max(0, a.morale - 5); }
    const f = Object.values(s.facilities).find(f => hexKey(f) === key);
    if (f) { f.hp -= 80; if (f.hp <= 0) delete s.facilities[f.id]; }
    if (fire.expires <= s.turn + 1) delete s.fires[key];
  }
  const event = advanceCalendar(s.game).replace(/四月收金[。]?|十月收粮[。]?/g, '').trim();
  const harvests: string[] = [];
  let goldIncome = 0, foodIncome = 0, harvestFood = 0, harvestGold = 0;
  let cityFoodUsed = 0, armyFoodUsed = 0, foodShortfall = 0, supplyFood = 0;
  for (const c of Object.values(s.game.cities)) {
    if (!c.owner) continue;
    const gs = cityGenerals(s.game, c.id).filter(g => g.faction === c.owner);
    const goldBefore = c.gold, foodBefore = c.food;
    if (c.kind === 'city') {
      if (hasTech(s, c.owner, 'shisi')) c.gold += 5;
      if (hasTech(s, c.owner, 'changping')) c.food += 25;
    }
    const harvestGoldBefore = c.gold, harvestFoodBefore = c.food;
    if (c.kind === 'city' && s.game.month === 4) {
      const base = c.commerce / 20 + gs.reduce((n, g) => n + g.pol, 0) / 40;
      c.gold += militiaYield(c, annualYield(base * (hasTech(s, c.owner, 'junshu') ? 1.2 : 1)) + populationYield(c));
      // 春耕提前收一小季军粮，与十月的屯田科技分别结算。
      if (gs.some(g => hasDebuted(s.game, g) && g.skills.includes('tuntian'))) c.food += militiaYield(c, Math.round(c.agriculture));
    }
    if (c.kind === 'city' && s.game.month === 10) {
      c.food += advisorProvision(s.game, c.owner);
      c.food += militiaYield(c, annualYield(c.agriculture / 2 * (hasTech(s, c.owner, 'tuntian') ? 1.2 : 1)) + populationYield(c) * 2);
    }
    if (c.owner === s.game.playerFaction) {
      goldIncome += c.gold - goldBefore;
      foodIncome += c.food - foodBefore;
      harvestGold += c.gold - harvestGoldBefore;
      harvestFood += c.food - harvestFoodBefore;
      if (c.kind === 'city' && (s.game.month === 4 || s.game.month === 10)) {
        harvests.push(`${c.name} +${s.game.month === 4 ? c.gold - harvestGoldBefore : c.food - harvestFoodBefore}`);
      }
    }
    const ration = hasTech(s, c.owner, 'canglin') ? .9 : 1;
    const need = Math.ceil(ration * (c.garrison + c.reserve) / 100 * (gs.some(g => g.skills.includes('jieliang')) ? .9 : 1));
    if (c.owner === s.game.playerFaction) {
      cityFoodUsed += Math.min(c.food, need);
      foodShortfall += Math.max(0, need - c.food);
    }
    if (c.food < need) {
      c.morale = Math.max(0, c.morale - 5);
      if (!gs.some(g => hasDebuted(s.game, g) && g.skills.includes('jizhen'))) removeGarrisonMix(c, Math.ceil(c.garrison * .01));
    }
    c.food = Math.max(0, c.food - need);
  }
  const armies = Object.values(s.armies).sort((a, b) => a.food / a.troops - b.food / b.troops || a.id.localeCompare(b.id));
  for (const a of armies) {
    const need = monthlyArmyFood(s, a);
    const sources = [
      ...Object.values(s.game.cities).filter(c => c.owner === a.faction).map(c => ({ object: c, at: s.cityHex[c.id], reserve: Math.ceil((c.garrison + c.reserve) / 100) * 2 })),
      ...Object.values(s.facilities).filter(f => f.faction === a.faction && f.kind === 'depot' && isFacilityComplete(f)).map(f => ({ object: f, at: f, reserve: 0 })),
    ].filter(x => x.object.food > x.reserve && distance(a, x.at) <= 6).sort((x, y) => distance(a, x.at) - distance(a, y.at));
    for (const source of sources) {
      if (a.food >= need * 6) break;
      if (!supplyConnected(s, a, source.at)) continue;
      const n = Math.min(source.object.food - source.reserve, Math.max(0, need * 6 - a.food));
      source.object.food -= n; a.food += n;
      if (a.faction === s.game.playerFaction) supplyFood += n;
    }
    if (a.faction === s.game.playerFaction) {
      armyFoodUsed += Math.min(a.food, need);
      foodShortfall += Math.max(0, need - a.food);
    }
    if (a.food < need) {
      a.hungry++; a.morale = Math.max(0, a.morale - 10);
      if (a.hungry >= 2) hurt(s, a, Math.ceil(a.troops * .02));
      if (a.faction === s.game.playerFaction) record(s, `${armyName(s, a)}断粮 ${a.hungry} 个月，士气 ${a.morale}`);
    } else {
      a.hungry = 0;
      if (hasTech(s, a.faction, 'laojun')) a.morale = Math.min(100, a.morale + 3);
    }
    a.food = Math.max(0, a.food - need);
    if (a.morale <= 0) { a.routed++; if (a.routed >= 3) hurt(s, a, a.troops); }
    else a.routed = 0;
  }
  s.turn++;
  for (const facility of Object.values(s.facilities)) {
    if (isFacilityComplete(facility)) continue;
    facility.progress++;
    if (facility.faction === s.game.playerFaction) {
      const def = FACILITIES[facility.kind];
      record(s, isFacilityComplete(facility)
        ? `${def.name}（${facility.q},${facility.r}）竣工，设施效果已生效`
        : `${def.name}（${facility.q},${facility.r}）施工 ${facility.progress}/${def.steps} 个月，还需 ${def.steps - facility.progress} 个月`);
    }
  }
  finishProduction(s);
  if (s.game.month === 4 || s.game.month === 10) {
    const isFood = s.game.month === 10;
    record(s, `我方${isFood ? '十月收粮' : '四月收金'} · 入库 +${isFood ? harvestFood : harvestGold} ${isFood ? '粮' : '金'}${harvests.length ? `（${harvests.join('、')}）` : ''}`);
  }
  record(s, `我方月结 · 金钱收入 +${goldIncome}，粮草收入 +${foodIncome}；驻军实耗 ${cityFoodUsed} 粮，部队实耗 ${armyFoodUsed} 粮，缺粮 ${foodShortfall}；补给转运 ${supplyFood} 粮（城池／粮站转入部队，非消耗）`);
  monthly(s, event);
  for (const a of Object.values(s.armies)) {
    a.ap = true; a.counter = true; a.burned = [];
    a.marchMode = 'normal'; a.moved = false; a.rushPaid = false;
    if (a.faction === s.game.playerFaction) a.fortified = false;
    delete a.charge;
    a.disrupted = Math.max(0, a.disrupted - 1); a.immunity = Math.max(0, a.immunity - 1);
    const mp = armyMp(s, a.faction, a.weapon, a.officers);
    a.mp = a.disrupted > 0 ? Math.floor(mp / 2) : mp;
  }
  s.realm.ap = apMax(s);
  s.phase = 'player'; s.aiPrepared = false; s.aiArmyIds = []; s.aiIndex = 0;
  defenses(s, s.game.playerFaction);
  const cities = Object.values(s.game.cities).filter(c => c.kind === 'city');
  const own = cities.filter(c => c.owner === s.game.playerFaction);
  s.landless = own.length ? 0 : s.landless + 1;
  if (s.landless >= 6 || !own.length && !Object.values(s.armies).some(a => a.faction === s.game.playerFaction)) s.game.winner = 'none';
  if (cities.every(c => c.owner === s.game.playerFaction) && Object.values(s.armies).every(a => a.faction === s.game.playerFaction)) s.game.winner = s.game.playerFaction;
  s.game.stats.maxCities = Math.max(s.game.stats.maxCities, own.length);
  record(s, s.game.winner ? s.game.winner === s.game.playerFaction ? '天下归一，战役胜利' : '已失去立足之地，战役结束' : '我军行动开始');
  settleAwards(s);
};
/** 每支 AI 部队从可达终点与合法攻击中选行动，不使用旧自动战斗 */
export const chooseArmyCommand = (s: TacticalState, a: Army): Extract<Command, { type: 'army' }> => {
  if (marchMode(a) !== 'normal') return { type: 'army', armyId: a.id, action: 'stop' };
  const enemies = Object.values(s.armies).filter(b => b.faction !== a.faction);
  const retreat = a.morale < 20 || a.troops < 800 || a.food === 0 || a.weapon === 'supply';
  const targets = enemies.filter(b => canAttack(s, a, b)).sort((x, y) => damage(s, a, y) / y.troops - damage(s, a, x) / x.troops);
  if (targets[0] && a.morale > 0 && (!retreat || damage(s, a, targets[0]) >= targets[0].troops)) {
    const tactic: Command = { type: 'army', armyId: a.id, action: 'tactic', at: targets[0] };
    return commandError(s, tactic, a.faction) ? { ...tactic, action: 'attack' } : tactic;
  }
  const cities = Object.values(s.game.cities);
  for (const c of cities) {
    const enter: Command = { type: 'army', armyId: a.id, action: 'enter', at: s.cityHex[c.id] };
    if ((c.owner !== a.faction || a.troops < 800 || a.morale <= 0 || a.food === 0) && !commandError(s, enter, a.faction)) return enter;
  }
  // 行军时在队伍附近集结，攻城时只计算城外三格内可作战的友军。
  const allies = Object.values(s.armies).filter(b => b.faction === a.faction && b.weapon !== 'supply' && b.morale >= 20 && b.troops >= 800 && b.food > 0);
  const cityTargets = cities.filter(c => {
    if (retreat) return c.owner === a.faction;
    if (c.owner === a.faction) return false;
    if (c.kind !== 'city' || !c.owner && !c.garrison && !c.reserve) return true;
    const at = s.cityHex[c.id];
    const nearby = allies.filter(b => distance(a, at) <= 3 ? distance(b, at) <= 3 : distance(a, b) <= 6);
    return nearby.length >= 2 && nearby.reduce((sum, b) => sum + b.troops, 0) >= (c.garrison + c.reserve) * 1.2 + c.defense * 3;
  });
  const targetCity = cityTargets.sort((x, y) => distance(a, s.cityHex[x.id]) - distance(a, s.cityHex[y.id]))[0];
  if (!retreat && targetCity && canAttack(s, a, s.cityHex[targetCity.id])) return { type: 'army', armyId: a.id, action: 'attack', at: s.cityHex[targetCity.id] };
  const nearestEnemy = enemies.sort((x, y) => distance(a, x) - distance(a, y))[0];
  // 按双方本轮常规机动选择战区目标，避免固定格数与地图尺度脱节
  const rescueEnemy = !retreat ? enemies.filter(e => cities.some(c => c.owner === a.faction && distance(e, s.cityHex[c.id]) <= 3) && distance(a, e) <= armyMp(s, a.faction, a.weapon, a.officers) * 3).sort((x, y) => distance(a, x) - distance(a, y))[0] : undefined;
  const goal = rescueEnemy ?? (!retreat && nearestEnemy && distance(a, nearestEnemy) <= Math.max(armyMp(s, a.faction, a.weapon, a.officers), armyMp(s, nearestEnemy.faction, nearestEnemy.weapon, nearestEnemy.officers)) + 3 ? nearestEnemy : targetCity ? s.cityHex[targetCity.id] : null);
  if (goal && a.mp > 0) {
    let action: 'move' | 'march' | 'rush' = 'move';
    let range = reachable(s, a);
    if (!a.moved && !retreat && distance(a, goal) > a.mp + 5) {
      const safe = marchReachable(s, a, 'march');
      if (safe.size > 1) { action = 'march'; range = safe; }
      const rescue = cities.some(c => c.owner === a.faction && enemies.some(e => distance(e, s.cityHex[c.id]) <= 3) && distance(goal, s.cityHex[c.id]) <= 5);
      const rush = rescue && a.energy >= 40 && a.morale >= 70 ? marchReachable(s, a, 'rush') : new Map();
      if (rush.size > range.size) { action = 'rush'; range = rush; }
    }
    const options = [...range].filter(([, value]) => value.path.length);
    const goals = !armyAt(s, goal) && !s.tiles[hexKey(goal)]?.cityId ? [goal] : neighbors(goal);
    let strategic: ReturnType<typeof routeTo> = null;
    for (const h of goals.sort((x, y) => distance(a, x) - distance(a, y))) {
      strategic = routeTo(s, { ...a, marchMode: 'normal' }, h, 18000);
      if (strategic?.length) break;
    }
    const waypoint = strategic ? [...strategic].reverse().find(h => range.has(hexKey(h))) : undefined;
    const ranged = ['bow', 'catapult'].includes(a.weapon);
    /** 候选只评分一次，位置收益与未来受击风险分开计 */
    const score = (key: string): number => {
      const h = s.tiles[key], d = distance(h, goal);
      const danger = enemies.filter(e => distance(e, h) <= Math.max(2, WEAPONS[e.weapon].max) && lineOfSight(s, e, h)).length;
      const preferred = ranged ? 2 : 1;
      const projected = { ...a, ...h };
      const attacks = action === 'move' ? enemies.filter(e => canAttack(s, projected, e)) : [];
      const output = attacks.length && !retreat ? Math.max(...attacks.map(e => damage(s, projected, e) / Math.max(1, e.troops))) : 0;
      const protectedPosition = ranged && allies.some(ally => ally.id !== a.id && ['spear', 'halberd'].includes(ally.weapon) && distance(h, ally) <= 2);
      const adjacentDanger = ranged && enemies.some(e => distance(e, h) === 1) ? 40 : 0;
      return (waypoint ? distance(h, waypoint) : Math.abs(d - (retreat ? 1 : preferred))) * 10
        - Math.min(40, output * 80) - Number(protectedPosition) * 8 + adjacentDanger
        + danger * (retreat || ranged || ['ram', 'supply'].includes(a.weapon) ? 10 : 2) + (s.fires[key] ? 50 : 0);
    };
    const scored = options.map(([key, entry]) => ({ key, entry, score: score(key) }));
    scored.sort((x, y) => x.score - y.score || x.entry.cost - y.entry.cost || x.key.localeCompare(y.key));
    if (scored[0] && scored[0].score < score(hexKey(a))) return { type: 'army', armyId: a.id, action, at: s.tiles[scored[0].key] };
  }
  return { type: 'army', armyId: a.id, action: ['spear', 'halberd'].includes(a.weapon) && !a.disrupted && a.morale > 0 && enemies.some(e => distance(a, e) <= 3) ? 'fortify' : 'wait' };
};
/** 分步 AI 状态机可在每步保存、刷新恢复，不一次黑箱结算战局 */
export const advanceAi = (state: TacticalState): TacticalState => {
  if (state.phase !== 'ai' || state.game.winner) return state;
  const s = cloneState(state);
  advanceAiStep(s);
  return s;
};

/** 让界面在指定军令执行后取回批次，回调仅读取执行前的临时状态。 */
type YieldOrder = (draft: TacticalState, order: Extract<Command, { type: 'army' }>) => boolean;

/** 在时间预算内连续结算，至少走一步；批次之间可让出主线程或从存档恢复 */
export const advanceAiBatch = (state: TacticalState, budgetMs = 12, yieldOrder?: YieldOrder, yieldDefense?: (draft: TacticalState, order: DefenseOrder) => boolean): TacticalState => {
  if (state.phase !== 'ai' || state.game.winner) return state;
  const deadline = performance.now() + budgetMs;
  const draft = cloneState(state, true);
  do {
    if (advanceAiStep(draft, yieldOrder, yieldDefense)) break;
  } while (draft.phase === 'ai' && !draft.game.winner && performance.now() < deadline);
  return draft;
};

/** 在当前批次副本上执行原状态机的一步，保留军令顺序、版本号和随机流 */
const advanceAiStep = (s: TacticalState, yieldOrder?: YieldOrder, yieldDefense?: (draft: TacticalState, order: DefenseOrder) => boolean): boolean | void => {
  if (!s.aiPrepared) {
    for (const army of Object.values(s.armies)) if (army.faction !== s.game.playerFaction) army.fortified = false;
    const factions = Object.keys(s.game.factions).filter(f => f !== s.game.playerFaction);
    const defenseIds = factions.flatMap(faction => defenseOrders(s, faction).map(order => order.id));
    for (const faction of factions) {
      const cities = Object.values(s.game.cities).filter(c => c.owner === faction);
      for (const c of cities) {
        const nearbyEnemy = Object.values(s.game.cities).some(e => e.owner !== faction && distance(s.cityHex[c.id], s.cityHex[e.id]) <= 28);
        const count = Object.values(s.armies).filter(a => a.faction === faction).length;
        const threatened = Object.values(s.armies).some(a => a.faction !== faction && distance(a, s.cityHex[c.id]) <= 4);
        const canDeploy = threatened || s.game.turnCount >= AI_DEPLOYMENT_START_MONTH && nearbyEnemy;
        const suggestion = canDeploy && count < Math.max(2, cities.length * 2) ? suggestDeployment(s, c.id, true) : null;
        const needs = aiCityNeeds(s, c.id);
        if (suggestion && c.morale >= (threatened ? 70 : 85) && deployGuard(s, c.id)) {
          const troops = Math.min(suggestion.troops, Math.max(0, c.garrison - Math.max(1000, Math.ceil(needs.target / 2))));
          const food = Math.ceil(troops / 100 * (suggestion.weapon === 'horse' ? 1.3 : 1)) * 6;
          if (troops >= 1000 && c.food - food >= needs.food && c.gold >= needs.gold)
            applyAiOrder(s, { type: 'deploy', cityId: c.id, officers: suggestion.officers, weapon: suggestion.weapon, troops, food, at: suggestion.at }, faction);
        }
        runAiCityAffairs(s, c.id, canDeploy);
      }
    }
    s.aiArmyIds = [...defenseIds, ...Object.values(s.armies).filter(a => a.faction !== s.game.playerFaction).map(a => a.id).sort()];
    s.aiPrepared = true; s.revision++;
    return;
  }
  const id = s.aiArmyIds[s.aiIndex];
  if (!id) { finishTurn(s); s.revision++; return; }
  if (id.startsWith('defense:')) {
    const faction = id.startsWith('defense:city:') ? s.game.cities[id.slice('defense:city:'.length)]?.owner : s.facilities[id.slice('defense:tower:'.length)]?.faction;
    const order = faction ? defenseOrders(s, faction).find(order => order.id === id) : undefined;
    const pause = order && yieldDefense?.(s, order);
    if (order) resolveDefense(s, order);
    s.aiIndex++; s.revision++;
    return pause;
  }
  const a = s.armies[id];
  if (!a || !a.ap) { s.aiIndex++; s.revision++; return; }
  const command = chooseArmyCommand(s, a);
  const pause = yieldOrder?.(s, command);
  const ok = applyAiOrder(s, command, a.faction);
  if (!ok || !isMovementAction(command.action)) s.aiIndex++;
  s.revision++;
  return pause && ok;
};
/** AI 至少留下一位管理武将 */
const deployGuard = (s: TacticalState, cityId: string): boolean => cityGenerals(s.game, cityId).filter(g => g.faction === s.game.cities[cityId].owner).length > 1;
