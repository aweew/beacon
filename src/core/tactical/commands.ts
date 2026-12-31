import { EQUIPMENT, equipmentNeeded, equippedTroopLimit, productionCost, productionError } from './armaments';
import { activeEncounter, beginEncounter, chooseEncounter } from '../encounters';
import { nextRankOf } from '../ranks';
import { hasDebuted } from '../general-origins';
import { creditBattle } from '../battle-record';
import { removeGarrisonMix, actDrill, actEnlist, actAppointAdvisor, actConscript, actDismissAdvisor, actInternal, developmentError, actRecruit, actReserve, actSearch, actSearchTreasure, actSettle, addGarrisonMix, addMerit, promoteOfficer, promotionError, cityGenerals, garrisonCap } from '../engine';
import { armyAt, isCityBesieged, distance, facilityAt, hexKey, lineOfSight, reachable } from './grid';
import { armyMp, armyName, canAttack, canIgnite, fireSpread, earnArmyExperience, hasSkill, knowsStrategy, hurt, ignitionRate, record, resolveAttack, strategyChance, surroundAttackers, tacticTargetError } from './combat';
import { cloneState } from './state';
import { settleAwards } from './awards';
import { addPrestige } from '../awards';
import { deploymentCap, deployOfficers, deployTiles } from './world';
import { TECHS, buildCost, researchError } from './tech';
import { FACILITIES, WEAPONS, type Army, type Command, type CommandResult, type Facility, type TacticalState } from './types';

/**
 * 按实际接粮对象的剩余容量计算交接量，供校验、预览与结算共用
 * @param sender 送粮部队
 * @param target 接粮部队或粮站
 * @returns 可交接的非负粮数
 */
export const transferAmount = (sender: Army, target: Army | Facility): number => {
  const capacity = 'troops' in target ? Math.floor(target.troops * (target.weapon === 'supply' ? 2 : .2)) : 10000;
  return Math.min(sender.food, Math.max(0, capacity - target.food));
};

/** 出征人数、武将、资源和格子校验；返回失败原因 */
export const commandError = (s: TacticalState, command: Command, actor = s.game.playerFaction): string | null => {
  if (s.game.winner) return '对局已结束';
  if (s.phase === 'player' && actor !== s.game.playerFaction || s.phase === 'ai' && actor === s.game.playerFaction) return '当前不是你的行动阶段';
  if (command.type === 'end') return s.phase === 'player' ? null : '敌军正在行动';
  // 玩家内政与出征消耗行动力；AI 势力不受政令约束
  const needsAp = actor === s.game.playerFaction && (command.type === 'internal' && command.action !== 'enlist' || command.type === 'deploy' || command.type === 'produce');
  if (needsAp && s.realm.ap < 1) return '行动力已用尽，结束回合后回满';
  if (command.type === 'produce') return productionError(s, command.cityId, command.generalId, command.weapon, command.amount, actor);
  if (command.type === 'encounter') {
    if (actor !== s.game.playerFaction || s.phase !== 'player') return '只能在己方行动阶段拜访';
    const visit = activeEncounter(s.game);
    if (!visit || visit.cityId !== command.cityId) return '拜访机会已失效';
    if (command.actorId && Object.values(s.armies).some(a => a.officers.includes(command.actorId!))) return '出征武将不能拜访';
    return null;
  }
  if (command.type === 'research') return actor !== s.game.playerFaction ? '唯有主公可研发' : researchError(s, command.tech);
  if (command.type === 'internal') {
    if (command.action === 'train') return '兵种由出征兵装决定，请生产兵装或操练驻军';
    if (!['commerce', 'agriculture', 'defense', 'conscript', 'search', 'settle', 'drill', 'train', 'recruit', 'treasure', 'reserve', 'enlist'].includes(command.action)) return '未知内政命令';
    const c = s.game.cities[command.cityId];
    if (!c || c.owner !== actor) return '只能经营己方城市';
    if (c.kind !== 'city') return '此据点不能执行内政';
    if (command.action === 'commerce' || command.action === 'agriculture' || command.action === 'defense') {
      return developmentError(c, command.action);
    }
    return null;
  }
  if (command.type === 'promote') {
    const g = s.game.generals[command.generalId];
    if (actor !== s.game.playerFaction || !g || g.faction !== actor) return '只能任命己方在任将领';
    if (nextRankOf(g.rank)?.id !== command.rankId) return '官职已变化，请重新确认';
    return promotionError(s.game, g, true);
  }
  if (command.type === 'advisor') {
    if (actor !== s.game.playerFaction) return '唯有主公可任免军师';
    if (command.generalId === null) return null;
    const g = s.game.generals[command.generalId];
    return !g || g.dead || g.captive || g.faction !== actor || !hasDebuted(s.game, g) ? '武将不可用' : null;
  }
  if (command.type === 'deploy') {
    const c = s.game.cities[command.cityId];
    if (!c || c.owner !== actor || !Object.hasOwn(WEAPONS, command.weapon)) return '出征城池或兵装无效';
    if (!Array.isArray(command.officers) || command.officers.length < 1 || command.officers.length > 3 || new Set(command.officers).size !== command.officers.length) return '主将必选，最多三席，不能重复';
    const ready = deployOfficers(s, c.id);
    if (command.officers.some(id => !ready.some(g => g.id === id))) return '武将已行动、未登场或不在此城';
    const cap = deploymentCap(command.officers.map(id => s.game.generals[id]), command.weapon);
    if (!Number.isSafeInteger(command.troops) || command.troops < 1000 || command.troops > cap || command.troops > c.garrison) return `至少 1,000 人，不得超过兵源和编队上限 ${cap}`;
    if (!Number.isSafeInteger(command.food) || command.food < 0 || command.food > c.food || command.food > command.troops * (command.weapon === 'supply' ? 2 : .2)) return '携粮超过库存或容量';
    if (command.food < Math.ceil(command.troops / 100) * 3) return '至少携带三个月基础口粮';
    if (command.troops > equippedTroopLimit(s, c.id, command.weapon)) return '兵装库存不足，请先生产并等待月末入库';
    if (!command.at || !Number.isInteger(command.at.q) || !Number.isInteger(command.at.r) || !deployTiles(s, c.id, command.weapon).some(h => hexKey(h) === hexKey(command.at))) return '出城格被占用或无法通行';
    return null;
  }
  const a = s.armies[command.armyId];
  if (!a || a.faction !== actor) return '无法指挥此部队';
  if (!a.ap) return '本月已行动';
  const at = command.at;
  if (command.action === 'wait') return null;
  if (!at || !Number.isInteger(at.q) || !Number.isInteger(at.r) || !s.tiles[hexKey(at)]) return '目标地格无效';
  if (command.action === 'move') {
    if (armyAt(s, at)) return '目标格已有部队';
    const reach = reachable(s, a).get(hexKey(at));
    return !reach || !reach.path.length ? '移动力不足或道路被阻挡' : null;
  }
  if (command.action === 'enter') {
    const c = s.game.cities[s.tiles[hexKey(at)].cityId ?? ''];
    if (!c || distance(a, at) !== 1 || a.weapon === 'ship' && (c.kind !== 'port' || c.owner !== a.faction)) return '需相邻陆军入驻；舟师只能归入友港';
    if (c.owner !== a.faction && (a.morale <= 0 || c.defense > 0 || c.garrison + c.reserve > 0)) return '占领需要城防和守军清零，且部队未溃退';
    if (c.garrison + a.troops > garrisonCap(c)) return '入驻将超过城市驻军上限';
    if (a.weapon !== 'supply' && !Number.isSafeInteger(s.arsenals[c.id].stock[a.weapon] + equipmentNeeded(a.weapon, a.troops) + (s.arsenals[c.id].order?.weapon === a.weapon ? s.arsenals[c.id].order!.amount : 0))) return '入驻将超过兵装库存上限';
    return null;
  }
  if (a.morale <= 0) return '部队已溃退，只能移动、入驻或待命';
  if (command.action === 'surround') {
    return surroundAttackers(s, a, at).length >= 2 ? null : '围攻需要至少两支能攻击同一目标的己方部队';
  }
  if (command.action === 'attack' || command.action === 'tactic') {
    if (command.action === 'tactic') {
      const reason = tacticTargetError(a.weapon, !!armyAt(s, at));
      if (reason) return reason;
      if (a.energy < 20 || a.morale < 20 || a.disrupted > 0) return '战法需要 20 气力、20 士气且未受扰乱';
    }
    return canAttack(s, a, at, command.action === 'tactic') ? null : '目标不在射程内、被遮挡或不是敌军';
  }
  if (command.action === 'build') {
    if (!command.facility || !Object.hasOwn(FACILITIES, command.facility)) return '请选择设施';
    if (distance(a, at) > 1 || a.weapon === 'ship') return '需陆军在相邻格修筑';
    const t = s.tiles[hexKey(at)], f = facilityAt(s, at);
    if (t.cityId || t.ground === 'water' || armyAt(s, at) || s.fires[hexKey(at)]) return '此格不能修筑';
    if (f && (f.faction !== actor || f.kind !== command.facility || f.progress >= FACILITIES[f.kind].steps)) return '此处设施不能继续修筑';
    const c = s.game.cities[a.home];
    if (c.owner !== actor || distance(s.cityHex[c.id], a) > 6) return '修筑须在原属友城六格内';
    if (c.gold < buildCost(s, actor, FACILITIES[command.facility].cost / FACILITIES[command.facility].steps)) return '城市金不足';
    if (!f && Object.values(s.facilities).filter(f => f.faction === actor).length >= 6 * Object.values(s.game.cities).filter(c => c.owner === actor).length) return '设施数量已达城池限额';
    return null;
  }
  if (command.action === 'transfer') {
    // 与结算一致：格上有部队时交给部队，不透过敌军向其脚下的粮站交粮
    const target = armyAt(s, at) ?? facilityAt(s, at);
    if (distance(a, at) !== 1 || !a.food || !target || target.faction !== actor || ('troops' in target ? target.id === a.id : target.kind !== 'depot')) return '需要相邻友军或粮站，并携有粮草';
    if (transferAmount(a, target) === 0) return '目标粮草容量已满，无需交粮';
    return null;
  }
  if (!a.officers[2] || a.energy < (command.action === 'extinguish' ? 0 : command.action === 'disrupt' ? 25 : 20) || a.morale < 20 || a.disrupted > 0) return '计略需要军师、气力与士气，且未受扰乱';
  if (distance(a, at) > (command.action === 'extinguish' ? 1 : 2) || !lineOfSight(s, a, at)) return '计略目标超出范围或被遮挡';
  const b = armyAt(s, at);
  if (b && b.faction !== actor && (command.action === 'disrupt' || command.action === 'discord' || command.action === 'fire')
    && !strategyChance(s, a, b, command.action)) return '敌军特技可识破此计';
  if (command.action === 'fire') return !knowsStrategy(s, a, 'huoji') ? '军师没有火计特技' : !canIgnite(s, at) ? '目标不可点燃' : null;
  if (command.action === 'extinguish') return s.fires[hexKey(at)] ? null : '此处没有火';
  if (command.action === 'rally') return b && b.faction === actor && b.morale < 100 && b.rallied !== s.turn ? null : '请选择士气未满的友军';
  if (command.action === 'discord') return !knowsStrategy(s, a, 'lijian') ? '军师没有离间特技' : !b || b.faction === actor ? '请选择敌军' : null;
  if (command.action === 'disrupt') {
    if (!b || b.faction === actor || b.immunity > 0 || b.disrupted > 0) return '目标无效或正免疫扰乱';
    if (knowsStrategy(s, a, 'qimou')) return null;
    if (!hasSkill(s, a, 'shenji', 'advisor')) return '军师没有奇谋或神机特技';
    return null;
  }
  return '未知军令';
};
/** 原子提交单条命令；expectedRevision 防止双击与过期预览 */
export const applyCommand = (s: TacticalState, command: Command, expectedRevision = s.revision, actor = s.game.playerFaction): CommandResult => {
  if (expectedRevision !== s.revision) return { ok: false, state: s, message: '战局已变化，请重新确认' };
  const error = commandError(s, command, actor);
  if (error) return { ok: false, state: s, message: error };
  return executeCommand(s, cloneState(s, command.type === 'end'), command, actor);
};

/** 仅用于隔离后的敌军批次，出征和部队军令通过校验后直接写入批次副本 */
export const applyAiOrder = (draft: TacticalState, command: Extract<Command, { type: 'army' | 'deploy' | 'produce' }>, actor: string): boolean => {
  if (commandError(draft, command, actor)) return false;
  return executeCommand(draft, draft, command, actor).ok;
};

/** 执行已校验的军令，内政和人事失败时返回原战局 */
const executeCommand = (s: TacticalState, next: TacticalState, command: Command, actor: string): CommandResult => {
  const needsAp = actor === s.game.playerFaction && (command.type === 'internal' && command.action !== 'enlist' || command.type === 'deploy' || command.type === 'produce');
  if (command.type === 'end') {
    next.phase = 'ai'; next.aiIndex = 0; next.aiPrepared = false; next.aiArmyIds = [];
    record(next, '我军结束行动，敌军开始调动');
  } else if (command.type === 'produce') {
    const c = next.game.cities[command.cityId], g = next.game.generals[command.generalId];
    const def = EQUIPMENT[command.weapon];
    const cost = productionCost(next, actor, command.weapon, command.amount);
    c.gold -= cost;
    g.acted = true;
    next.arsenals[c.id].order = { weapon: command.weapon, amount: command.amount, generalId: g.id, faction: actor, due: next.turn + 1 };
    if (actor === next.game.playerFaction) record(next, `${g.name}于${c.name}督造${def.name} ${command.amount}${def.unit}，耗金 ${cost}，月末入库`);
  } else if (command.type === 'internal') {
    if (command.action === 'train') return { ok: false, state: s, message: '兵种由出征兵装决定，请生产兵装或操练驻军' };
    const game = next.game;
    const besieged = isCityBesieged(next, command.cityId);
    // 旧内政 API 以 playerFaction 判断权限，AI 事务内临时设置后恢复
    const player = game.playerFaction; game.playerFaction = actor;
    const result = command.action === 'drill' ? actDrill(game, command.cityId) : command.action === 'enlist' ? actEnlist(game, command.cityId, command.generalId ?? '') : command.action === 'recruit' ? actRecruit(game, command.cityId) : command.action === 'reserve' ? actReserve(game, command.cityId) : command.action === 'treasure' ? actSearchTreasure(game, command.cityId) : command.action === 'conscript' ? actConscript(game, command.cityId, undefined, besieged) : command.action === 'search' ? actSearch(game, command.cityId, undefined, actor === player) : command.action === 'settle' ? actSettle(game, command.cityId) : actInternal(game, command.cityId, command.action, undefined, besieged);
    game.playerFaction = player;
    if (!result.ok) return { ok: false, state: s, message: result.msg };
    record(next, result.msg);
  } else if (command.type === 'encounter') {
    const result = command.service
      ? chooseEncounter(next.game, command.personId ?? '', command.arrival ?? -1, command.service)
      : beginEncounter(next.game, command.cityId, command.actorId ?? '');
    if (!result.ok) return { ok: false, state: s, message: result.msg };
    record(next, result.msg);
  } else if (command.type === 'research') {
    const t = TECHS[command.tech];
    next.realm.skill -= t.cost; next.realm.techs.push(t.id);
    record(next, `研发「${t.name}」：${t.desc}`);
  } else if (command.type === 'promote') {
    const g = next.game.generals[command.generalId];
    const rank = promoteOfficer(next.game, g, true)!;
    record(next, `任命${g.name}为${rank.name}，月俸 ${rank.salary} 金`);
  } else if (command.type === 'advisor') {
    const result = command.generalId === null ? actDismissAdvisor(next.game) : actAppointAdvisor(next.game, command.generalId);
    if (!result.ok) return { ok: false, state: s, message: result.msg };
    record(next, result.msg);
  } else if (command.type === 'deploy') {
    const c = next.game.cities[command.cityId], w = WEAPONS[command.weapon];
    removeGarrisonMix(c, command.troops);
    if (command.weapon !== 'supply') next.arsenals[c.id].stock[command.weapon] -= equipmentNeeded(command.weapon, command.troops);
    c.food -= command.food;
    const id = `army-${next.nextId++}`;
    const a: Army = { id, faction: actor, home: c.id, officers: [...command.officers], weapon: command.weapon, troops: command.troops, q: command.at.q, r: command.at.r, mp: armyMp(next, actor, command.weapon, command.officers), ap: true, counter: true, morale: c.morale, energy: 100, food: command.food, hungry: 0, disrupted: 0, immunity: 0, routed: 0 };
    next.armies[id] = a;
    for (const gid of a.officers) { next.game.generals[gid].cityId = null; next.game.generals[gid].acted = true; }
    if (actor === next.game.playerFaction) record(next, `${armyName(next, a)}自${c.name}出征，${w.name} ${a.troops} 人，携粮 ${a.food}`);
  } else {
    const a = next.armies[command.armyId], at = command.at!;
    if (command.action === 'move') {
      const route = reachable(next, a).get(hexKey(at))!;
      a.mp -= route.cost;
      for (const h of route.path) {
        a.q = h.q; a.r = h.r;
        if (next.fires[hexKey(h)] && !a.burned?.includes(hexKey(h))) { a.burned = [...(a.burned ?? []), hexKey(h)]; hurt(next, a, Math.ceil(a.troops * .03 * (hasSkill(next, a, 'huobei', 'advisor') ? .5 : 1))); if (!next.armies[a.id]) break; }
      }
      if (actor === next.game.playerFaction) record(next, `${armyName(next, a)}移动 ${route.path.length} 格，余 ${a.mp} 移动力`);
    } else if (command.action === 'attack' || command.action === 'tactic' || command.action === 'surround') {
      const attackers = command.action === 'surround' ? surroundAttackers(next, a, at) : [a];
      const target = armyAt(next, at) ?? facilityAt(next, at);
      const city = next.game.cities[next.tiles[hexKey(at)].cityId ?? ''];
      for (const attacker of attackers) {
        resolveAttack(next, attacker, at, command.action === 'tactic');
        if (actor === next.game.playerFaction) next.game.stats.battles++;
        // 不追打同格下层目标，未出手的部队保留行动
        if (target ? (armyAt(next, at) ?? facilityAt(next, at)) !== target
          : !city.defense && !city.garrison && !city.reserve) break;
      }
    } else if (command.action === 'enter') {
      const c = next.game.cities[next.tiles[hexKey(at)].cityId!];
      const captured = c.owner !== actor;
      if (captured) {
        for (const g of cityGenerals(next.game, c.id)) {
          if (g.faction === actor) continue;
          g.captive = true; g.acted = true;
          for (const treasure of Object.values(next.game.treasures)) if (treasure.holder.type === 'held' && treasure.holder.generalId === g.id) treasure.holder = { type: 'stash', factionId: actor };
        }
        delete next.arsenals[c.id].order;
        c.owner = actor; c.morale = 50;
        if (actor === next.game.playerFaction) {
          next.game.stats.captures++;
          next.game.stats.maxCities = Math.max(next.game.stats.maxCities, Object.values(next.game.cities).filter(city => city.kind === 'city' && city.owner === actor).length);
          addPrestige(next.game, 30);
        }
        creditBattle(a.officers.map(id => next.game.generals[id]), { battles: 0, captures: 1 });
        for (const gid of a.officers) addMerit(next.game, next.game.generals[gid], 5);
      }
      addGarrisonMix(c, a.troops, { inf: 0, cav: 0, arc: 0, nav: 0, [WEAPONS[a.weapon].source]: a.troops });
      if (a.weapon !== 'supply') next.arsenals[c.id].stock[a.weapon] += equipmentNeeded(a.weapon, a.troops);
      c.food += a.food;
      for (const gid of a.officers) { next.game.generals[gid].cityId = c.id; next.game.generals[gid].acted = true; }
      delete next.armies[a.id];
      if (captured || actor === next.game.playerFaction) record(next, `${armyName(next, a)}${captured ? '占领' : '入驻'}${c.name}，兵员、兵装和粮草归入城中`);
    } else {
      a.ap = false; a.mp = 0;
      if (command.action === 'wait') {
        const camp = Object.values(next.facilities).some(f => f.faction === actor && f.kind === 'camp' && f.progress === 2 && distance(a, f) <= 2);
        a.energy = Math.min(100, a.energy + 12 + (camp ? 5 : 0));
        if (hasSkill(next, a, 'guli', 'all')) a.morale = Math.min(100, a.morale + 5);
        if (actor === next.game.playerFaction) record(next, `${armyName(next, a)}待命整队，气力 ${a.energy}`);
      } else if (command.action === 'build') {
        const def = FACILITIES[command.facility!];
        next.game.cities[a.home].gold -= buildCost(next, actor, def.cost / def.steps);
        let f = facilityAt(next, at);
        if (!f) { f = { id: `facility-${next.nextId++}`, faction: actor, kind: command.facility!, q: at.q, r: at.r, hp: def.hp, progress: 0, food: 0 }; next.facilities[f.id] = f; }
        f.progress++;
        record(next, `${armyName(next, a)}修筑${def.name} ${f.progress}/${def.steps}`);
      } else if (command.action === 'transfer') {
        const target = armyAt(next, at) ?? facilityAt(next, at)!;
        const amount = transferAmount(a, target);
        a.food -= amount; target.food += amount;
        if ('ap' in target) { target.ap = false; target.mp = 0; }
        record(next, `交接粮草 ${amount}`);
      } else if (command.action === 'extinguish') {
        delete next.fires[hexKey(at)]; record(next, `${armyName(next, a)}扑灭火焰`);
      } else if (command.action === 'fire') {
        a.energy -= 20;
        const target = armyAt(next, at);
        const success = !target || next.game.rng.chance(strategyChance(next, a, target, 'fire'));
        const wildfire = hasSkill(next, a, 'liaoyuan', 'advisor');
        if (success) {
          const spread = fireSpread(next, a, at);
          for (const h of [at, ...spread]) next.fires[hexKey(h)] = { q: h.q, r: h.r, expires: next.turn + (wildfire ? 3 : 2) };
          if (spread.length) record(next, `赤焰蔓延至相邻 ${spread.length} 格`);
          if (target) {
            const loss = hurt(next, target, Math.ceil(target.troops * ignitionRate(next, a, target)), actor);
            if (target.faction !== actor) earnArmyExperience(next, a, loss);
            if (target.faction !== actor) creditBattle(a.officers.map(id => next.game.generals[id]), { battles: 1, victories: Number(!target.troops) });
          }
        }
        record(next, `${armyName(next, a)}火计${success ? `成功，地格燃烧${wildfire ? '三' : '两'}个月` : '被识破'}`);
      } else if (command.action === 'discord') {
        a.energy -= 20;
        const target = armyAt(next, at)!;
        const success = next.game.rng.chance(strategyChance(next, a, target, 'discord'));
        if (success) target.morale = Math.max(0, target.morale - 12);
        record(next, `${armyName(next, a)}离间${success ? '成功' : '失败'}`);
      } else if (command.action === 'disrupt') {
        a.energy -= 25;
        const target = armyAt(next, at)!;
        const success = next.game.rng.chance(strategyChance(next, a, target, 'disrupt'));
        if (success) {
          // 玩家下次行动位于月末之后；已经行动的敌军也须跨月保留效果
          target.disrupted = target.faction === next.game.playerFaction || !target.ap ? 2 : 1;
          target.immunity = target.disrupted + 1;
          target.mp = Math.floor(target.mp / 2);
        }
        record(next, `${armyName(next, a)}扰乱${success ? '成功，敌军下次行动移动减半、禁用战法' : '失败'}`);
      } else if (command.action === 'rally') {
        a.energy -= 20;
        const b = armyAt(next, at)!; b.morale = Math.min(100, b.morale + 10); b.routed = 0; b.rallied = next.turn;
        record(next, `${armyName(next, a)}鼓舞${armyName(next, b)}，士气 ${b.morale}`);
      }
    }
  }
  if (needsAp) next.realm.ap--;
  const message = actor === next.game.playerFaction ? next.messages.at(-1) ?? '军令已执行' : '军令已执行';
  const awards = settleAwards(next);
  next.revision++;
  return { ok: true, state: next, message: message + (awards.length ? ` · 功业达成：${awards.map(award => award.name).join('、')}` : '') };
};
