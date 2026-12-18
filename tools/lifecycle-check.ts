import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<main></main>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) {
  (globalThis as Record<string, unknown>)[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
const { TacticalController } = await import('../src/ui/tactical/game');
const root = document.querySelector('main')!;
const added = mock.method(root, 'addEventListener');
const removed = mock.method(root, 'removeEventListener');
for (let round = 0; round < 3; round++) {
  const start = added.mock.calls.length;
  const controller = new TacticalController(root);
  const clicks = added.mock.calls.slice(start).filter(call => call.arguments[0] === 'click');
  assert.ok(clicks.length > 0);
  controller.destroy();
  for (const call of clicks) {
    assert.ok(removed.mock.calls.some(removal => removal.arguments[0] === 'click' && removal.arguments[1] === call.arguments[1]), '销毁时须移除同一根节点上本轮注册的全部点击监听');
  }
  const before = root.innerHTML;
  const click = new dom.window.MouseEvent('click', { bubbles: true, cancelable: true });
  click.preventDefault();
  root.querySelector('.tac-rail-menu > summary')!.dispatchEvent(click);
  assert.equal(root.innerHTML, before, '销毁后的旧菜单事件不得重绘界面');
}
mock.restoreAll();
dom.window.close();
console.log('lifecycle-check: 三次挂载/销毁根节点点击监听成对清理及销毁后不重绘通过');
