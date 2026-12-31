import assert from 'node:assert/strict';
import { createTacticalGame } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { advanceAi } from '../src/core/tactical/turn';
import { deserialize, serialize } from '../src/core/tactical/state';

for (const scenario of ['classic', 'heroes'] as const) {
  let state = createTacticalGame(42, scenario);
  const initialMonth = state.game.month;
  const initialCommerce = Object.values(state.game.cities).filter(c => c.owner && c.owner !== state.game.playerFaction).reduce((sum, c) => sum + c.commerce, 0);
  for (let turn = 0; turn < 6; turn++) {
    const ended = applyCommand(state, { type: 'end' });
    assert.ok(ended.ok);
    state = advanceAi(ended.state);
    assert.equal(Object.keys(state.armies).length, 0, `第 ${turn + 1} 个月 AI 不出兵`);
    state = advanceAi(state);
    assert.equal(state.phase, 'player');
    assert.equal(state.turn, turn + 1);
    if (turn === 4) {
      state = deserialize(serialize(state));
      // 旧档已过五个月，战术计数仍可能为 17
      const legacy = deserialize(serialize({ ...state, turn: 17 }));
      const prepared = advanceAi(applyCommand(legacy, { type: 'end' }).state);
      assert.equal(Object.keys(prepared.armies).length, 0, '旧档按已结算月份保留休整期');
      const next = advanceAi(prepared);
      assert.equal(next.game.turnCount, 6);
      assert.equal(next.turn, 18, '保留战术计数以延续火焰等效果');
    }
  }
  assert.equal(state.game.month, (initialMonth - 1 + 6) % 12 + 1, '完整度过六个月');
  const commerce = Object.values(state.game.cities).filter(c => c.owner && c.owner !== state.game.playerFaction).reduce((sum, c) => sum + c.commerce, 0);
  assert.ok(commerce > initialCommerce, '休整期 AI 继续发展内政');
  // 出兵还需要士气、兵装和三个月储备，显式准备这些条件以验证休整期。
  for (const c of Object.values(state.game.cities).filter(c => c.owner && c.owner !== state.game.playerFaction)) {
    c.gold = 50000; c.food = 50000; c.morale = 100;
    for (const weapon of ['spear', 'halberd', 'bow', 'horse'] as const) state.arsenals[c.id].stock[weapon] = 10000;
  }
  const ended = applyCommand(state, { type: 'end' });
  assert.ok(ended.ok);
  const prepared = advanceAi(ended.state);
  assert.ok(Object.values(prepared.armies).some(a => a.faction !== state.game.playerFaction), '第七个月满足条件的 AI 可以出兵');
  const restored = deserialize(serialize(ended.state));
  assert.equal(serialize(advanceAi(restored)), serialize(prepared), '读档保留休整期进度和出兵结果');
  console.log(`ai-deployment-check: ${scenario} 半年休整、内政发展、第七个月出兵及读档一致性通过`);
}
