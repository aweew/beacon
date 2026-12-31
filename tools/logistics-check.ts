import assert from 'node:assert/strict';
import { createTacticalGame, suggestDeployment } from '../src/core/tactical/world';
import { applyCommand, commandError } from '../src/core/tactical/commands';
import { cloneState, serialize } from '../src/core/tactical/state';
import { pendingView, strategyTargets } from '../src/core/tactical/hints';
import { advanceAi, supplyConnected } from '../src/core/tactical/turn';
import type { Command, TacticalState } from '../src/core/tactical/types';

let base = createTacticalGame(42);
for (const cityId of ['xuchang', 'chenliu']) {
  const suggestion = suggestDeployment(base, cityId)!;
  const result = applyCommand(base, { type: 'deploy', cityId, officers: [suggestion.officer.id], weapon: suggestion.weapon, troops: 1000, food: 100, at: suggestion.at });
  assert.ok(result.ok, result.message);
  base = result.state;
}
const [senderId, receiverId] = Object.keys(base.armies);
Object.assign(base.armies[senderId], { q: 0, r: 0 });
Object.assign(base.armies[receiverId], { q: 1, r: 0 });
const command: Command = { type: 'army', armyId: senderId, action: 'transfer', at: { q: 1, r: 0 } };

/** 无效交粮不得修改兵粮、行动状态、随机流或版本，预览与目标提示同步拒绝 */
const checkRejected = (state: TacticalState, reason: RegExp): void => {
  const before = serialize(state);
  assert.match(commandError(state, command) ?? '', reason);
  const result = applyCommand(state, command);
  assert.equal(result.ok, false);
  assert.equal(result.state, state);
  assert.equal(serialize(state), before);
  assert.match(pendingView(state, command).error ?? '', reason);
  assert.equal(strategyTargets(state, state.armies[senderId], { action: 'transfer' }).has('1,0'), false);
};

for (const food of [200, 201]) {
  const full = cloneState(base);
  full.armies[receiverId].food = food;
  checkRejected(full, /已满/);
}

const depot = cloneState(base);
delete depot.armies[receiverId];
depot.facilities.depot = { id: 'depot', faction: depot.game.playerFaction, kind: 'depot', q: 1, r: 0, hp: 600, progress: 2, food: 10000 };
checkRejected(depot, /已满/);

const occupied = cloneState(base);
occupied.facilities.depot = { ...depot.facilities.depot, food: 0 };
occupied.armies[receiverId].faction = Object.keys(base.game.factions).find(id => id !== base.game.playerFaction)!;
checkRejected(occupied, /友军或粮站/);

const covered = cloneState(base);
covered.facilities.depot = { ...depot.facilities.depot, food: 0 };
covered.armies[receiverId].food = 200;
checkRejected(covered, /已满/);

const empty = cloneState(base);
empty.armies[senderId].food = 0;
checkRejected(empty, /携有粮草/);

for (const receiver of ['army', 'supply', 'depot'] as const) for (const senderFood of [5, 100]) {
  const state = cloneState(base);
  state.armies[senderId].food = senderFood;
  const amount = Math.min(10, senderFood);
  if (receiver === 'depot') {
    delete state.armies[receiverId];
    state.facilities.depot = { ...depot.facilities.depot, food: 9990 };
  } else {
    state.armies[receiverId].weapon = receiver === 'supply' ? 'supply' : 'spear';
    state.armies[receiverId].food = receiver === 'supply' ? 1990 : 190;
  }
  const before = serialize(state);
  const preview = pendingView(state, command);
  assert.equal(preview.title, `运粮补给 ${amount}`, '确认卡显示实际可交接数量，而非仅显示携粮');
  assert.ok(preview.notes.some(note => note.includes(receiver === 'depot' ? '本队本月行动结束' : '双方本月行动结束')), '提前告知接收部队也会结束行动');
  assert.ok(preview.notes.some(note => note.includes(`本队余粮 ${senderFood - amount}`)));
  assert.equal(serialize(state), before, '交粮预览不得修改原局');
  const result = applyCommand(state, command);
  assert.ok(result.ok, result.message);
  assert.equal(serialize(state), before, '成功事务也不得修改原局');
  assert.equal(result.state.armies[senderId].food, senderFood - amount, '只交接实际剩余容量');
  assert.equal(result.state.armies[senderId].ap, false);
  assert.equal(result.state.armies[senderId].mp, 0);
  if (receiver === 'depot') assert.equal(result.state.facilities.depot.food, 9990 + amount);
  else {
    assert.equal(result.state.armies[receiverId].food, (receiver === 'supply' ? 1990 : 190) + amount);
    assert.equal(result.state.armies[receiverId].ap, false);
    assert.equal(result.state.armies[receiverId].mp, 0);
  }
}

for (const blocked of [false, true]) {
  const state = cloneState(base);
  const receiver = state.armies[receiverId];
  Object.assign(receiver, { q: 2, r: 0, food: 0, troops: 1000, weapon: 'spear' });
  for (const id of receiver.officers) state.game.generals[id].skills = [];
  for (const q of [0, 1, 2]) state.tiles[`${q},0`] = { q, r: 0, ground: 'plain' };
  state.facilities.supply = { id: 'supply', faction: receiver.faction, kind: 'depot', q: 0, r: 0, progress: 2, hp: 600, food: 100 };
  const occupant = state.armies[senderId];
  // 弩兵没有近战控制区，单独检查粮站自身被敌占的情况
  occupant.weapon = 'bow';
  occupant.food = 200;
  if (blocked) {
    occupant.faction = Object.keys(state.game.factions).find(id => id !== receiver.faction)!;
    for (const id of occupant.officers) state.game.generals[id].faction = occupant.faction;
  }
  assert.equal(supplyConnected(state, receiver, state.facilities.supply), !blocked, '敌占粮站不能作为补给起点');
  state.phase = 'ai'; state.aiPrepared = true; state.aiArmyIds = []; state.aiIndex = 0;
  const turnBefore = serialize(state);
  const next = advanceAi(state);
  assert.equal(serialize(state), turnBefore, '月末结算不修改原状态');
  assert.equal(next.armies[receiverId].food, blocked ? 0 : 50, '畅通粮站补足六个月后扣一个月，封锁时保持断粮');
  assert.equal(next.armies[receiverId].hungry, blocked ? 1 : 0);
  assert.equal(next.facilities.supply.food, blocked ? 100 : 40, '被封锁粮站库存不得被远程提走');
}

for (const morale of [0, 80]) {
  const state = cloneState(base), receiver = state.armies[receiverId], enemy = state.armies[senderId];
  Object.assign(receiver, { q: 3, r: 0, food: 0, weapon: 'spear' });
  for (const id of receiver.officers) state.game.generals[id].skills = [];
  Object.assign(enemy, { q: 0, r: 0, weapon: 'spear', morale, food: 200, faction: Object.keys(state.game.factions).find(id => id !== receiver.faction)! });
  for (const id of enemy.officers) state.game.generals[id].faction = enemy.faction;
  state.tiles = {};
  for (const [q, r] of [[0, 0], [1, 0], [2, 0], [3, 0]]) state.tiles[`${q},${r}`] = { q, r, ground: 'plain' };
  // 敌军只控制起点；第一条边的终点需要避开其控制区
  state.facilities.supply = { id: 'supply', faction: receiver.faction, kind: 'depot', q: 1, r: 0, progress: 2, hp: 600, food: 100 };
  assert.equal(supplyConnected(state, receiver, state.facilities.supply), morale === 0, '粮道起点受敌控制区封锁时不能向安全地格绕出');
  state.phase = 'ai'; state.aiPrepared = true; state.aiArmyIds = [];
  const next = advanceAi(state);
  assert.equal(next.facilities.supply.food, morale ? 100 : 40);
  assert.equal(next.armies[receiverId].hungry, morale ? 1 : 0, '溃退敌军不施加控制区');
}
console.log('logistics-check: 交粮容量与守恒、目标一致性、粮站起点封锁及月末补给通过');
