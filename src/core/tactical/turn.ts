import { hasDebuted } from '../general-origins';
import { actConscript, actInternal, advanceCalendar, annualYield, populationYield, advisorProvision, cityGenerals, isFactionLord, popCap, promoteOfficer, removeGarrisonMix } from '../engine';
import { RANKS, nextRankOf } from '../data';
import { armyAt, isCityBesieged, distance, facilityAt, hexKey, inEnemyZone, lineOfSight, neighbors, reachable } from './grid';
import { armyMp, armyName, canAttack, damage, hasDefender, hasSkill, hurt, record, recordUnderAttack } from './combat';
import { apMax, hasTech, skillIncome } from './tech';
import { applyAiOrder, commandError } from './commands';
import { cloneState } from './state';
import { settleAwards } from './awards';
import { suggestDeployment } from './world';
import { FACILITIES, WEAPONS, type Army, type Command, type Hex, type TacticalState } from './types';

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
      if (!tile || seen.has(key) || inEnemyZone(s, a, p) || facilityAt(s, p)?.kind === 'barrier') continue;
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
/** 城防与箭楼每势力行动期一次射击，优先攻城器械 */
const defenses = (s: TacticalState, faction: string): void => {
  const sources = [
    ...Object.values(s.game.cities).filter(c => c.owner === faction && c.garrison + c.reserve > 0).map(c => ({
      at: s.cityHex[c.id], amount: Math.min(350, 80 + Math.round(c.garrison / 40)),
      targets: c.reserve > 0 && hasDefender(s, c.id, 'xiangyong') ? 2 : 1,
    })),
    ...Object.values(s.facilities).filter(f => f.faction === faction && f.kind === 'tower' && f.progress === FACILITIES.tower.steps).map(f => ({ at: f, amount: 180, targets: 1 })),
  ];
  for (const source of sources) {
    const targets = Object.values(s.armies).filter(a => a.faction !== faction && distance(a, source.at) <= 2 && lineOfSight(s, source.at, a)).sort((a, b) => Number(['ram', 'catapult'].includes(b.weapon)) - Number(['ram', 'catapult'].includes(a.weapon)) || a.troops - b.troops);
    for (const target of targets.slice(0, source.targets)) {
      recordUnderAttack(s, target.faction, armyName(s, target));
      hurt(s, target, source.amount, faction);
    }
  }
};
/** 月末支俸、人口增长与行动重置 */
const monthly = (s: TacticalState, event: string): void => {
  for (const c of Object.values(s.game.cities)) {
    if (!c.owner) continue;
    const gs = cityGenerals(s.game, c.id).filter(g => g.faction === c.owner);
    const field = Object.values(s.armies).filter(a => a.home === c.id && a.faction === c.owner).flatMap(a => a.officers.map(id => s.game.generals[id]));
    const paid = [...gs, ...field];
    const salary = paid.reduce((n, g) => n + (RANKS[g.rank]?.salary ?? 0), 0);
    const enough = c.gold >= salary;
    c.gold = Math.max(0, c.gold - salary);
    // 主公无忠诚一说：俸禄照支，忠诚不增不减
    const reassured = !enough && gs.some(g => hasDebuted(s.game, g) && g.skills.includes('fuzhong'));
    for (const g of paid) {
      if (isFactionLord(s.game, g) || (reassured && g.cityId === c.id)) continue;
      g.loyalty = Math.max(0, Math.min(100, g.loyalty + (enough ? 1 : -3)));
    }
    if (c.kind === 'city') c.population = Math.min(popCap(c), c.population + Math.round(c.population * .005));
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
  record(s, `${s.game.year}年${s.game.month}月 · 月结，技巧值 +${income}`);
  if (event) record(s, event);
};
/** 按当前兵力、兵装、科技和全队特技计算每月所需军粮，所有修正后统一向上取整 */
export const monthlyArmyFood = (s: TacticalState, a: Pick<Army, 'faction' | 'troops' | 'weapon' | 'officers'>): number => {
  const ration = hasTech(s, a.faction, 'zhuanyun') ? .85 : 1;
  return Math.ceil(ration * a.troops / 100 * (a.weapon === 'horse' ? 1.3 : 1) * (hasSkill(s, a, 'jieliang', 'all') ? .9 : 1));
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
  const event = advanceCalendar(s.game);
  for (const c of Object.values(s.game.cities)) {
    if (!c.owner) continue;
    const gs = cityGenerals(s.game, c.id).filter(g => g.faction === c.owner);
    if (c.kind === 'city') {
      if (hasTech(s, c.owner, 'shisi')) c.gold += 5;
      if (hasTech(s, c.owner, 'changping')) c.food += 25;
    }
    if (c.kind === 'city' && s.game.month === 4) {
      const base = c.commerce / 20 + gs.reduce((n, g) => n + g.pol, 0) / 40;
      c.gold += annualYield(base * (hasTech(s, c.owner, 'junshu') ? 1.2 : 1)) + populationYield(c);
      // 春耕提前收一小季军粮，与十月的屯田科技分别结算。
      if (gs.some(g => hasDebuted(s.game, g) && g.skills.includes('tuntian'))) c.food += Math.round(c.agriculture);
    }
    if (c.kind === 'city' && s.game.month === 10) {
      c.food += advisorProvision(s.game, c.owner);
      c.food += annualYield(c.agriculture / 2 * (hasTech(s, c.owner, 'tuntian') ? 1.2 : 1)) + populationYield(c) * 2;
    }
    const ration = hasTech(s, c.owner, 'canglin') ? .9 : 1;
    const need = Math.ceil(ration * (c.garrison + c.reserve) / 100 * (gs.some(g => g.skills.includes('jieliang')) ? .9 : 1));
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
      ...Object.values(s.facilities).filter(f => f.faction === a.faction && f.kind === 'depot' && f.progress === 2).map(f => ({ object: f, at: f, reserve: 0 })),
    ].filter(x => x.object.food > x.reserve && distance(a, x.at) <= 6).sort((x, y) => distance(a, x.at) - distance(a, y.at));
    for (const source of sources) {
      if (a.food >= need * 6) break;
      if (!supplyConnected(s, a, source.at)) continue;
      const n = Math.min(source.object.food - source.reserve, Math.max(0, need * 6 - a.food));
      source.object.food -= n; a.food += n;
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
  monthly(s, event);
  for (const a of Object.values(s.armies)) {
    a.ap = true; a.counter = true; a.burned = [];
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
  const enemies = Object.values(s.armies).filter(b => b.faction !== a.faction);
  const targets = enemies.filter(b => canAttack(s, a, b)).sort((x, y) => damage(s, a, y) / y.troops - damage(s, a, x) / x.troops);
  if (targets[0] && a.morale > 0) {
    const tactic: Command = { type: 'army', armyId: a.id, action: 'tactic', at: targets[0] };
    return commandError(s, tactic, a.faction) ? { ...tactic, action: 'attack' } : tactic;
  }
  const cities = Object.values(s.game.cities);
  for (const c of cities) {
    const enter: Command = { type: 'army', armyId: a.id, action: 'enter', at: s.cityHex[c.id] };
    if ((c.owner !== a.faction || a.troops < 800 || a.morale <= 0 || a.food === 0) && !commandError(s, enter, a.faction)) return enter;
  }
  const retreat = a.morale < 20 || a.troops < 800 || a.food === 0 || a.weapon === 'supply';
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
  // 224×168 舆图配六格城距，追击与应援阈值随地图尺度同步放宽
  const goal = !retreat && nearestEnemy && distance(a, nearestEnemy) <= 14 ? nearestEnemy : targetCity ? s.cityHex[targetCity.id] : null;
  if (goal && a.mp > 0) {
    const options = [...reachable(s, a)].filter(([key, value]) => value.path.length && !armyAt(s, s.tiles[key]));
    const score = (key: string): number => {
      const h = s.tiles[key], d = distance(h, goal);
      const danger = enemies.filter(e => distance(e, h) <= 2).length;
      const preferred = a.weapon === 'bow' || a.weapon === 'catapult' ? 2 : 1;
      return Math.abs(d - (retreat ? 1 : preferred)) * 10 + danger * (retreat || a.weapon === 'bow' ? 8 : 1) + (s.fires[key] ? 50 : 0);
    };
    options.sort((x, y) => score(x[0]) - score(y[0]) || x[1].cost - y[1].cost || x[0].localeCompare(y[0]));
    if (options[0] && score(options[0][0]) < score(hexKey(a))) return { type: 'army', armyId: a.id, action: 'move', at: s.tiles[options[0][0]] };
  }
  return { type: 'army', armyId: a.id, action: 'wait' };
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
export const advanceAiBatch = (state: TacticalState, budgetMs = 12, yieldOrder?: YieldOrder): TacticalState => {
  if (state.phase !== 'ai' || state.game.winner) return state;
  const deadline = performance.now() + budgetMs;
  const draft = cloneState(state, true);
  do {
    if (advanceAiStep(draft, yieldOrder)) break;
  } while (draft.phase === 'ai' && !draft.game.winner && performance.now() < deadline);
  return draft;
};

/** 在当前批次副本上执行原状态机的一步，保留军令顺序、版本号和随机流 */
const advanceAiStep = (s: TacticalState, yieldOrder?: YieldOrder): boolean | void => {
  if (!s.aiPrepared) {
    const factions = Object.keys(s.game.factions).filter(f => f !== s.game.playerFaction);
    for (const faction of factions) {
      defenses(s, faction);
      const cities = Object.values(s.game.cities).filter(c => c.owner === faction);
      for (const c of cities) {
        const nearbyEnemy = Object.values(s.game.cities).some(e => e.owner !== faction && distance(s.cityHex[c.id], s.cityHex[e.id]) <= 28);
        const count = Object.values(s.armies).filter(a => a.faction === faction).length;
        const suggestion = s.game.turnCount >= AI_DEPLOYMENT_START_MONTH && nearbyEnemy && count < Math.max(2, cities.length * 2) ? suggestDeployment(s, c.id, true) : null;
        if (suggestion && suggestion.troops >= 1000 && deployGuard(s, c.id)) {
          const food = Math.min(c.food, Math.ceil(suggestion.troops / 100) * 6);
          applyAiOrder(s, { type: 'deploy', cityId: c.id, officers: suggestion.officers, weapon: suggestion.weapon, troops: suggestion.troops, food, at: suggestion.at }, faction);
        }
        if (c.kind === 'city') {
          const id = c.id, player = s.game.playerFaction;
          s.game.playerFaction = faction;
          const besieged = isCityBesieged(s, id);
          if (s.game.cities[id].garrison < 3000) actConscript(s.game, id, undefined, besieged);
          else actInternal(s.game, id, s.game.cities[id].food < 500 ? 'agriculture' : 'commerce', undefined, besieged);
          s.game.playerFaction = player;
        }
      }
    }
    s.aiArmyIds = Object.values(s.armies).filter(a => a.faction !== s.game.playerFaction).map(a => a.id).sort();
    s.aiPrepared = true; s.revision++;
    return;
  }
  const id = s.aiArmyIds[s.aiIndex];
  if (!id) { finishTurn(s); s.revision++; return; }
  const a = s.armies[id];
  if (!a || !a.ap) { s.aiIndex++; s.revision++; return; }
  const command = chooseArmyCommand(s, a);
  const pause = yieldOrder?.(s, command);
  const ok = applyAiOrder(s, command, a.faction);
  if (!ok || command.action !== 'move') s.aiIndex++;
  s.revision++;
  return pause && ok;
};
/** AI 至少留下一位管理武将 */
const deployGuard = (s: TacticalState, cityId: string): boolean => cityGenerals(s.game, cityId).filter(g => g.faction === s.game.cities[cityId].owner).length > 1;
