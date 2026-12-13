import assert from 'node:assert/strict';
import { resolveSiege, BATTLE_PLANS, type BattlePlan } from '../src/core/siege';
import { createNewGame } from '../src/core/engine';
import { tryAttack } from '../src/core/battle';
import { mixTotal } from '../src/core/units';

for (const plan of Object.keys(BATTLE_PLANS) as BattlePlan[]) {
  for (const attackers of [1, 1000, 20000]) for (const defenders of [0, 1, 5000]) for (const ratio of [.01, .8, 1.2, 5]) {
    const input = { attackers, defenders, ratio, defense: 300, attackerMorale: 70, defenderMorale: 70, plan };
    const result = resolveSiege(input);
    assert.deepEqual(result, resolveSiege(input), '确定性');
    assert.ok(result.rounds.length <= 6);
    assert.equal(result.rounds.reduce((sum, r) => sum + r.attackerLoss, 0), result.attackerLoss);
    assert.equal(result.rounds.reduce((sum, r) => sum + r.defenderLoss, 0), result.defenderLoss);
    assert.ok(result.attackerLoss <= attackers && result.defenderLoss <= defenders);
    assert.ok(result.wall >= 0 && result.wall <= 300);
    if (defenders === 0) assert.ok(result.captured && result.attackerLoss === 0);
    if (result.captured) assert.ok(result.attackerLoss < attackers);
  }
}
for (const plan of Object.keys(BATTLE_PLANS) as BattlePlan[]) {
  for (const seed of [1, 42, 801]) {
    const s = createNewGame(seed);
    const before = s.cities.chenliu.garrison;
    const report = tryAttack(s, [{ fromId: 'chenliu', troops: Math.min(before, 8000) }], 'xiaopei', false, plan).report!;
    assert.ok(report);
    const last = report.rounds.at(-1);
    if (last) {
      assert.equal(last.attackers, report.troops - report.attackerLoss);
      assert.equal(last.defenders, report.initialDefenders - report.defenderLoss);
      assert.equal(s.cities.xiaopei.defense, last.wall);
    }
    if (report.captured) assert.equal(s.cities.xiaopei.garrison, report.troops - report.attackerLoss);
    else assert.equal(s.cities.chenliu.garrison, before - report.attackerLoss);
    for (const city of Object.values(s.cities)) assert.equal(mixTotal(city.mix), city.garrison);
  }
}
const input = { attackers: 10000, defenders: 10000, ratio: 1, defense: 650, attackerMorale: 80, defenderMorale: 80 };
const assault = resolveSiege({ ...input, plan: 'assault' }).rounds[0];
const cautious = resolveSiege({ ...input, plan: 'cautious' }).rounds[0];
assert.ok(assault.attackerLoss > cautious.attackerLoss && assault.defenderLoss > cautious.defenderLoss && assault.wall < cautious.wall);
const state = createNewGame(42);
const before = JSON.stringify(state.cities);
assert.equal(tryAttack(state, [{ fromId: 'chenliu', troops: 1000 }], 'xiaopei', false, 'invalid' as BattlePlan).ok, false);
assert.equal(JSON.stringify(state.cities), before);
console.log('对战校验通过：108组边界、9场实战、战法取舍、回放/结算一致、兵种守恒与非法战法无副作用');
