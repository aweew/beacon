import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createTacticalGame } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { advanceAi, advanceAiBatch } from '../src/core/tactical/turn';
import { deserialize, loadGame, saveGame, serialize } from '../src/core/tactical/state';
import type { TacticalState } from '../src/core/tactical/types';

/** 用逐步结算对照批处理结果，覆盖中途恢复和不同批次边界 */
const finishBySteps = (start: TacticalState): TacticalState => {
  let state = start;
  for (let step = 0; state.phase === 'ai' && !state.game.winner; step++) {
    assert.ok(step < 1000);
    state = advanceAi(state);
  }
  return state;
};

let state = createTacticalGame(42, 'classic');
// 出征现在取决于士气与钱粮准备；等待真实敌军出场，再验证批次与恢复。
for (let i = 0; i < 18 && (i < 6 || !Object.values(state.armies).length); i++) state = finishBySteps(applyCommand(state, { type: 'end' }).state);
const start = applyCommand(state, { type: 'end' }).state;
const before = serialize(start);
const prepared = advanceAiBatch(start, 0);
assert.ok(prepared.aiArmyIds.length > 0);
assert.equal(prepared.aiIndex, 0);
assert.equal(prepared.tiles, start.tiles, '批次复用地形');
assert.equal(serialize(start), before, '批次不改动原局');
const expected = serialize(finishBySteps(start));
const resumed = deserialize(serialize(advanceAiBatch(prepared, 0)));
assert.equal(serialize(advanceAiBatch(resumed, Infinity)), expected, '中途恢复后战果和随机流一致');
assert.equal(advanceAiBatch(state), state, '玩家阶段不重复结算');

const dom = new JSDOM('<main></main>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) {
  (globalThis as Record<string, unknown>)[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
const { TacticalController } = await import('../src/ui/tactical/game');
saveGame(state, window.localStorage);
const root = document.querySelector('main')!;
const controller = new TacticalController(root);
try {
  const view = controller as unknown as { save: () => void; renderMap: () => void; state: TacticalState };
  const save = view.save.bind(controller), renderMap = view.renderMap.bind(controller);
  let saves = 0, redraws = 0;
  /** 统计实际自动存档与地图刷新次数 */
  view.save = () => { saves++; save(); };
  view.renderMap = () => { redraws++; renderMap(); };
  assert.ok(root.querySelector('#tac-hint:empty'));
  const began = performance.now();
  root.querySelector<HTMLButtonElement>('[data-ui="end"]')!.click();
  assert.match(root.querySelector('.date-badge')!.textContent!, /敌军行动中/);
  while (view.state.phase === 'ai') {
    assert.ok(performance.now() - began < 15000, '批量结算未正常结束');
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  const elapsed = Math.round(performance.now() - began);
  const summary = root.querySelector('.tac-feedback')!.textContent!;
  assert.ok(summary.length > 0, '末条反馈可为月结或本月访客消息');
  assert.equal(root.querySelector('.turn-report h1')?.textContent, '天下大事');
  assert.equal(document.querySelector('.turn-banner'), null);
  assert.match(root.querySelector('.turn-report')!.textContent!, /我方月结/);
  root.querySelector<HTMLElement>('.turn-report')!.click();
  assert.equal(root.querySelector('.season-scroll'), null, '同季不播换季横卷');
  assert.equal(saves, 1);
  assert.equal(redraws, 1);
  // 紧凑存档会重建地格属性顺序，逐字段核对所有数据
  const expectedState = JSON.parse(expected);
  assert.deepEqual(JSON.parse(serialize(view.state)), expectedState, '界面结算与逐步执行一致');
  assert.deepEqual(JSON.parse(serialize(loadGame(window.localStorage)!)), expectedState, '自动档完整恢复本回合');
  console.log(`第 ${state.game.turnCount + 1} 回合 ${prepared.aiArmyIds.length} 项敌军行动，点击至结束 ${elapsed} ms（jsdom），存档与地图刷新各一次`);
  // 换季与收成归入同一月报，日常重绘不得重播。
  for (const [month, , note] of [
    [2, '春', '四月可多收金'], [3, '金', '四月收金'], [5, '夏', '夏日'],
    [8, '秋', '十月可多收粮'], [9, '米', '十月收米'], [11, '冬', '冬日'], [12, '', '185 年'],
  ] as const) {
    view.state = createTacticalGame(42);
    view.state.game.month = month;
    controller['render']();
    root.querySelector<HTMLButtonElement>('[data-ui="end"]')!.click();
    const deadline = performance.now() + 5000;
    while (view.state.phase === 'ai') {
      assert.ok(performance.now() < deadline);
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    const banner = root.querySelector('.turn-report')!;
    assert.equal(root.querySelector('.season-scroll'), null);
    assert.equal(document.querySelector('.turn-banner'), null);
    assert.ok(banner.textContent!.includes(note));
    controller['render']();
    assert.equal(root.querySelector('.turn-report'), banner);
    assert.equal(root.querySelectorAll('.turn-report').length, 1);
    root.querySelector<HTMLElement>('.turn-report')!.click();
  }
} finally {
  controller.destroy();
  assert.equal(root.querySelector('.season-scroll'), null);
  dom.window.close();
}
