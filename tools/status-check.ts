import assert from 'node:assert/strict';
import { createTacticalGame, suggestDeployment } from '../src/core/tactical/world';
import { applyCommand, commandError } from '../src/core/tactical/commands';
import { advanceAi } from '../src/core/tactical/turn';
import { armyMp } from '../src/core/tactical/combat';
import { serialize, deserialize } from '../src/core/tactical/state';
import type { Army, TacticalState } from '../src/core/tactical/types';

/** 跳过 AI 决策，只推进真实月末状态结算 */
const finish = (state: TacticalState): TacticalState => {
  const next = deserialize(serialize(state));
  next.phase = 'ai'; next.aiPrepared = true; next.aiArmyIds = []; next.aiIndex = 0;
  return advanceAi(next);
};

for (const playerTarget of [true, false]) for (const alreadyActed of [false, true]) {
  const initial = createTacticalGame(42);
  const suggestion = suggestDeployment(initial, 'xuchang')!;
  const result = applyCommand(initial, { type: 'deploy', cityId: 'xuchang', officers: [suggestion.officer.id], weapon: 'spear', troops: 1000, food: 100, at: suggestion.at });
  assert.ok(result.ok);
  let state = result.state;
  const player = Object.values(state.armies)[0];
  // 在真实地格上隔一格对峙，远离城市防御；存读档继续使用完整校验
  Object.assign(player, { q: 0, r: 0, food: 200 });
  for (const q of [0, 1]) state.tiles[`${q},0`] = { q, r: 0, ground: 'plain' };
  const enemyOfficers = Object.values(state.game.generals).filter(g => g.faction === 'yuan' && !g.dead && !g.captive).slice(0, 3);
  assert.equal(enemyOfficers.length, 3);
  for (const g of enemyOfficers) g.cityId = null;
  const enemy: Army = { ...player, id: 'enemy', faction: 'yuan', officers: enemyOfficers.map(g => g.id), q: 1, r: 0 };
  state.armies.enemy = enemy;
  const caster = playerTarget ? enemy : player;
  const target = playerTarget ? player : enemy;
  if (caster.officers.length < 3) {
    const extras = Object.values(state.game.generals).filter(g => g.faction === caster.faction && g.cityId !== null && !g.dead && !g.captive).slice(0, 2);
    for (const g of extras) { g.cityId = null; caster.officers.push(g.id); }
  }
  state.game.generals[caster.officers[2]].skills = ['qimou'];
  caster.energy = 100; caster.morale = 100;
  target.ap = !alreadyActed;
  state.phase = playerTarget ? 'ai' : 'player';
  // 在真实概率公式下寻找成功分支，设置上限避免回归测试无限循环
  let succeeded = false;
  for (let attemptIndex = 0; attemptIndex < 100; attemptIndex++) {
    const probe = deserialize(serialize(state));
    const attempt = applyCommand(probe, { type: 'army', armyId: caster.id, action: 'disrupt', at: target }, probe.revision, caster.faction);
    assert.ok(attempt.ok, attempt.message);
    if (attempt.state.armies[target.id].disrupted) { state = attempt.state; succeeded = true; break; }
    state.game.rng.next();
  }
  assert.ok(succeeded, '固定种子的百次尝试内应存在成功分支');
  const crossesBoundary = playerTarget || alreadyActed;
  if (crossesBoundary) state = finish(state);
  const affected = state.armies[target.id];
  assert.ok(affected.disrupted > 0, '目标下一次行动前扰乱不能提前清除');
  assert.equal(affected.mp, Math.floor(armyMp(state, affected.faction, affected.weapon, affected.officers) / 2));
  state.phase = playerTarget ? 'player' : 'ai';
  assert.match(commandError(state, { type: 'army', armyId: affected.id, action: 'tactic', at: state.armies[caster.id] }, affected.faction) ?? '', /扰乱/);
  assert.equal(commandError(state, { type: 'army', armyId: affected.id, action: 'attack', at: state.armies[caster.id] }, affected.faction), null, '扰乱不禁止普通攻击');
  state = finish(state);
  assert.equal(state.armies[target.id].disrupted, 0);
  assert.equal(state.armies[target.id].immunity, 1, '扰乱结束后保留一个月免疫');
  state = finish(state);
  assert.equal(state.armies[target.id].immunity, 0);
}

console.log('status-check: 玩家/敌军、已行动/未行动目标的扰乱跨月、战法限制、普攻与免疫恢复通过');
