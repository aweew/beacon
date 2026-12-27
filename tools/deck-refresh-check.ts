import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { advanceAi } from '../src/core/tactical/turn';
import type { TacticalState } from '../src/core/tactical/types';

const dom = new JSDOM('<main></main>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) {
  (globalThis as Record<string, unknown>)[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
const { TacticalController } = await import('../src/ui/tactical/game');
const root = document.querySelector('main')!;
const controller = new TacticalController(root);
const view = controller as unknown as { state: TacticalState; paused: boolean; renderDeck: () => void };
/** 通过真实按钮触发菜单及回合交互 */
const click = (selector: string): void => {
  const button = root.querySelector<HTMLButtonElement>(selector);
  assert.ok(button, selector);
  button.click();
};
try {
  click('#tac-cat-city');
  assert.ok(root.querySelector('#tac-group-city.is-entering'), '首次展开播放入场动画');
  view.paused = true; // 手动推进敌军，避免测试依赖真实定时器
  click('[data-ui="end"]');
  assert.equal(view.state.phase, 'ai');
  assert.ok(root.querySelector<HTMLButtonElement>('[data-ui="end"]')!.disabled);
  assert.ok(!root.querySelector('#tac-group-city.is-entering'), '结束本月刷新禁用态时不重播动画');
  const sheet = root.querySelector<HTMLElement>('#tac-group-city')!;
  const tab = root.querySelector<HTMLButtonElement>('#tac-cat-city')!;
  tab.focus();
  sheet.scrollTop = 30;
  const month = view.state.game.month;
  for (let step = 0; step < 3 && view.state.phase === 'ai'; step++) {
    view.state = advanceAi(view.state);
    if (view.state.phase !== 'ai') break;
    view.renderDeck();
    assert.equal(root.querySelector('#tac-group-city'), sheet, '敌军推进时未变化的菜单节点保持稳定');
    assert.equal(document.activeElement, tab, '保留菜单焦点');
    assert.equal(sheet.scrollTop, 30, '保留菜单滚动位置');
  }
  assert.equal(view.state.phase, 'player');
  assert.equal(view.state.game.month, month % 12 + 1);
  view.renderDeck();
  assert.ok(!root.querySelector<HTMLButtonElement>('[data-ui="end"]')!.disabled, '返回玩家阶段及时恢复按钮');
  assert.ok(!root.querySelector('#tac-group-city.is-entering'), '阶段切换不重播已打开菜单的动画');
  click('#tac-cat-military');
  assert.ok(root.querySelector('#tac-group-military.is-entering'), '切换分类仍播放入场动画');
  click('#tac-cat-military');
  assert.ok(root.querySelector<HTMLElement>('#tac-group-military')!.hidden);
  click('#tac-cat-military');
  assert.ok(root.querySelector('#tac-group-military.is-entering'), '重新展开仍播放入场动画');
} finally {
  controller.destroy();
  dom.window.close();
}
console.log('deck-refresh-check: 月末菜单节点、焦点、滚动位置、禁用态与入场动画回归通过');
