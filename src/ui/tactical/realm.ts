import { hasDebuted } from '../../core/general-origins';
import { factionGenerals, ownedNodes } from '../../core/engine';
import { deployOfficers } from '../../core/tactical/world';
import type { TacticalState } from '../../core/tactical/types';

/** 汇总本势力的调度余量；城中武将按月行动，野战武将跟随部队按月行动
 * @param s 当前战局，只读取状态，不消耗政令或随机数
 */
export const realmOverview = (s: TacticalState) => {
  const game = s.game;
  const isPlayerTurn = s.phase === 'player' && !game.winner;
  const officers = factionGenerals(game, game.playerFaction).filter(g => !g.captive && hasDebuted(game, g));
  const armies = Object.values(s.armies).filter(a => a.faction === game.playerFaction);
  const fieldOfficers = new Map(armies.flatMap(a => a.officers.map(id => [id, a] as const)));
  const cities = ownedNodes(game, game.playerFaction).map(city => {
    const stationed = officers.filter(g => g.cityId === city.id && !fieldOfficers.has(g.id));
    const ready = deployOfficers(s, city.id).length;
    const orders = isPlayerTurn ? Math.min(ready, s.realm.ap) : 0;
    const status = !stationed.length ? '无驻将' : !ready ? '已行动'
      : game.winner ? '战役结束' : !isPlayerTurn ? '等待我军' : !s.realm.ap ? '政令用尽' : `最多 ${orders} 令`;
    return { city, ready, total: stationed.length, orders, status, isReady: orders > 0 };
  }).sort((a, b) => Number(b.isReady) - Number(a.isReady) || Number(b.ready > 0) - Number(a.ready > 0) || b.ready - a.ready || a.city.name.localeCompare(b.city.name, 'zh-CN'));
  const generals = officers.map(general => {
    const army = fieldOfficers.get(general.id);
    const city = general.cityId ? game.cities[general.cityId] : undefined;
    const hasActed = army ? !army.ap : general.acted;
    const hasAssignment = !!army || city?.owner === game.playerFaction;
    const isReady = !!isPlayerTurn && !hasActed && hasAssignment && (!!army || s.realm.ap > 0);
    const status = hasActed ? '已行动' : game.winner ? '战役结束' : !isPlayerTurn ? '等待我军'
      : !hasAssignment ? '在外' : !army && !s.realm.ap ? '政令用尽' : army ? '可行动' : '待命';
    const location = army ? `出征 · 移动 ${army.mp}` : city?.name ?? '无驻地';
    return { general, armyId: army?.id, cityId: city?.id, hasActed, isReady, status, location };
  }).sort((a, b) => Number(b.isReady) - Number(a.isReady) || Number(a.hasActed) - Number(b.hasActed) || a.general.name.localeCompare(b.general.name, 'zh-CN'));
  return { cities, generals };
};
