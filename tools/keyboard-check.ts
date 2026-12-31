import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { loadGame } from '../src/core/tactical/state';
const dom = new JSDOM('<main></main>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) {
  (globalThis as Record<string, unknown>)[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
const { TacticalController } = await import('../src/ui/tactical/game');
const root = document.querySelector('main')!;
const controller = new TacticalController(root);
root.querySelector<HTMLButtonElement>('[data-ui="quick-deploy"]')!.click();
const revision = loadGame(dom.window.localStorage)!.revision;
/** 模拟地图之外的页面键盘事件，检查浏览器组合键不会变成军令 */
const press = (key: string, options: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options });
  document.body.dispatchEvent(event);
  return event;
};
for (const options of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) {
  assert.equal(press(' ', options).defaultPrevented, false, '组合键和输入法按键保留默认处理');
  assert.equal(root.querySelector('[data-ui="confirm"]'), null, '组合键不能建立待命军令');
}
// 使用合法待命预览隔离 Enter 提交；空格当前直接执行待命，另行检查。
const army = Object.values(loadGame(dom.window.localStorage)!.armies)[0];
(controller as unknown as { preview(command: import('../src/core/tactical/types').Command): void }).preview({ type: 'army', armyId: army.id, action: 'wait', at: army });
const handled = new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
handled.preventDefault();
document.body.dispatchEvent(handled);
assert.equal(loadGame(dom.window.localStorage)!.revision, revision, '已被其他控件处理的按键不能再次提交军令');
for (const options of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) {
  assert.equal(press('Enter', options).defaultPrevented, false);
  assert.equal(loadGame(dom.window.localStorage)!.revision, revision, '修饰键和输入法确认不能提交军令');
}
const input = document.createElement('input'); root.appendChild(input);
input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
assert.equal(loadGame(dom.window.localStorage)!.revision, revision, '输入框确认不能提交军令');
input.remove();
root.querySelector<HTMLButtonElement>('[data-ui="intel-toggle"]')!.click();
const panel = root.querySelector<HTMLElement>('[role="tabpanel"]')!;
panel.focus();
for (const key of ['Enter', ' ']) {
  const event = new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  panel.dispatchEvent(event);
  assert.equal(event.defaultPrevented, false, '情报面板保留原生键盘行为');
  assert.equal(loadGame(dom.window.localStorage)!.revision, revision, '面板内 Enter 不提交背景军令');
}
root.querySelector<HTMLButtonElement>('[data-ui="intel-toggle"]')!.click();
press('Enter');
assert.equal(loadGame(dom.window.localStorage)!.revision, revision + 1, '普通 Enter 仍提交军令');
root.querySelector<HTMLElement>('[data-realm-city="xuchang"]')!.click();
root.querySelector<HTMLButtonElement>('[data-ui="quick-deploy"]')!.click();
const beforeWait = loadGame(dom.window.localStorage)!.revision;
assert.equal(press(' ').defaultPrevented, true);
assert.equal(loadGame(dom.window.localStorage)!.revision, beforeWait + 1, '普通空格直接提交待命');
controller.destroy();
dom.window.close();
console.log('keyboard-check: 浏览器组合键、输入法与输入框隔离，普通空格/Enter 军令通过');
