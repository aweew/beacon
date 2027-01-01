import assert from 'node:assert/strict';
import { createTacticalGame, suggestDeployment } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { cloneState } from '../src/core/tactical/state';
import { advanceAi, supplyConnected } from '../src/core/tactical/turn';
import { hexKey, neighbors, reachable } from '../src/core/tactical/grid';
import { moveHint, waitGain } from '../src/core/tactical/hints';
import { FACILITIES, type FacilityKind, type TacticalState } from '../src/core/tactical/types';

const base = createTacticalGame(42);
const plan = suggestDeployment(base, 'xuchang')!;
const deployed = applyCommand(base, { type: 'deploy', cityId: 'xuchang', officers: plan.officers, weapon: 'spear', troops: 1000, food: 100, at: plan.at });
assert.ok(deployed.ok, deployed.message);
const state = deployed.state;
const army = Object.values(state.armies)[0];
const site = neighbors(army).find(at => state.tiles[hexKey(at)]?.ground === 'plain' && !state.tiles[hexKey(at)].cityId)!;
assert.ok(site);
/** 在已经完成敌军队列的战局中执行一次真实月结 */
const monthEnd = (prior: TacticalState): TacticalState => {
  const next = cloneState(prior);
  next.phase = 'ai'; next.aiPrepared = true; next.aiArmyIds = []; next.aiIndex = 0;
  return advanceAi(next);
};
for (const kind of Object.keys(FACILITIES) as FacilityKind[]) {
  const work = cloneState(state);
  const def = FACILITIES[kind];
  work.facilities.work = { ...site, id: 'work', faction: army.faction, kind, hp: def.hp - 100, progress: 0, food: 100 };
  const first = monthEnd(work);
  assert.equal(first.facilities.work.progress, 1);
  assert.equal(first.facilities.work.hp, def.hp - 100, '月结施工不会修复战损');
  const destroyed = cloneState(work);
  destroyed.facilities.work.hp = 1;
  destroyed.fires[hexKey(site)] = { ...site, expires: destroyed.turn + 1 };
  assert.equal(monthEnd(destroyed).facilities.work, undefined, '月结火烧摧毁后不再施工或复活');
}

const barrier = cloneState(state);
barrier.facilities.work = { ...site, id: 'work', faction: army.faction, kind: 'barrier', hp: 500, progress: 0, food: 0 };
assert.ok(reachable(barrier, army).has(hexKey(site)), '施工障碍不阻路');
assert.ok(moveHint(barrier, army, site).ok);
assert.ok(supplyConnected(barrier, { ...army, ...site }, army, 1));
barrier.facilities.work.progress = 1;
assert.ok(!reachable(barrier, army).has(hexKey(site)));
assert.equal(moveHint(barrier, army, site).ok, false);
assert.equal(supplyConnected(barrier, { ...army, ...site }, army, 1), false);

const camp = cloneState(state);
camp.armies[army.id].energy = 50;
camp.facilities.work = { ...site, id: 'work', faction: army.faction, kind: 'camp', hp: 700, progress: 1, food: 0 };
const wait = { type: 'army', action: 'wait', armyId: army.id } as const;
assert.equal(applyCommand(camp, wait).state.armies[army.id].energy, 62, '施工军营不提供额外恢复');
assert.equal(waitGain(camp, camp.armies[army.id]).energy, 12);
camp.facilities.work.progress = 2;
assert.equal(applyCommand(camp, wait).state.armies[army.id].energy, 67);

const depot = cloneState(state);
depot.facilities.work = { ...site, id: 'work', faction: army.faction, kind: 'depot', hp: 600, progress: 1, food: 0 };
const transfer = { type: 'army', action: 'transfer', armyId: army.id, at: site } as const;
assert.equal(applyCommand(depot, transfer).ok, false, '施工粮站不能交粮');
depot.facilities.work.progress = 2;
assert.equal(applyCommand(depot, transfer).ok, true);

const tower = cloneState(state);
tower.facilities.work = { ...site, id: 'work', faction: army.faction, kind: 'tower', hp: 800, progress: 2, food: 0 };
const enemy = Object.values(tower.game.generals).find(g => g.faction && g.faction !== army.faction)!;
tower.facilities.work.faction = enemy.faction!;
Object.assign(tower, { phase: 'ai', aiPrepared: true, aiArmyIds: ['defense:tower:work'], aiIndex: 0 });
assert.equal(advanceAi(tower).armies[army.id].troops, army.troops, '施工箭楼不放箭');
tower.facilities.work.progress = 3;
assert.equal(advanceAi(tower).armies[army.id].troops, army.troops - 180, '箭楼第三个月竣工后才参与防御');
console.log('facilities-check: 月结施工、战损/摧毁、完工前后阻路/粮路/休整/交粮/射击通过');
