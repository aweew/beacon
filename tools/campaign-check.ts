import assert from 'node:assert/strict';
import { createTacticalGame, suggestDeployment } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { advanceAi } from '../src/core/tactical/turn';
import { deserialize, serialize } from '../src/core/tactical/state';

for (const scenario of ['classic', 'heroes'] as const) {
  let state = createTacticalGame(42, scenario);
  const suggestion = suggestDeployment(state, 'xuchang')!;
  const deployed = applyCommand(state, { type: 'deploy', cityId: 'xuchang', officers: [suggestion.officer.id], weapon: suggestion.weapon, troops: 1000, food: 100, at: suggestion.at });
  assert.ok(deployed.ok);
  state = deployed.state;
  let steps = 0;
  for (let turn = 1; turn <= 6; turn++) {
    const ended = applyCommand(state, { type: 'end' });
    assert.ok(ended.ok);
    state = ended.state;
    let turnSteps = 0;
    while (state.phase === 'ai' && !state.game.winner) {
      assert.ok(++turnSteps < 1000, 'AI 应在有限步骤内结束本旬');
      if (turnSteps === 2 || turnSteps % 17 === 0) {
        const restored = deserialize(serialize(state));
        assert.equal(serialize(advanceAi(restored)), serialize(advanceAi(state)), '中途恢复后下一步状态和随机流完全一致');
      }
      state = advanceAi(state);
      steps++;
    }
    assert.equal(state.turn, turn);
    assert.equal(state.phase, 'player');
    assert.equal(state.game.turnCount, Math.floor(turn / 3));
    assert.equal(state.game.scenario, scenario);
    const saved = serialize(state);
    assert.equal(serialize(deserialize(saved)), saved, '每旬存档满足完整结构、数值、占位和武将守恒校验');
  }
  console.log(`campaign-check: ${scenario} 6 旬、2 次月结、${steps} 个 AI 步骤及中途恢复一致性通过`);
}
