import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<main></main>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) {
  (globalThis as Record<string, unknown>)[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
const { TacticalController } = await import('../src/ui/tactical/game');
const root = document.querySelector('main')!;
/** 从实际按钮进入操作，不访问控制器内部状态 */
const click = (selector: string): void => {
  const button = root.querySelector<HTMLButtonElement>(selector);
  assert.ok(button, selector);
  button.click();
};
for (const mode of ['load', 'import', 'new']) {
  dom.window.localStorage.clear();
  const controller = new TacticalController(root);
  click('[data-ui="quick-deploy"]');
  click('[data-ui="save"]');
  click('[data-slot="1"]');
  click('[data-ui="more-toggle"]');
  click('[data-more="build"]');
  assert.ok(root.querySelector('[data-ui="more-cancel"]'));
  if (mode === 'import') {
    const input = root.querySelector<HTMLInputElement>('#tac-import')!;
    const raw = dom.window.localStorage.getItem('fhzl_tactical_v1_1')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [{ size: raw.length, text: async () => raw }] });
    input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    await Promise.resolve(); await Promise.resolve();
    click('#tac-import-confirm');
  } else {
    click(`[data-ui="${mode}"]`);
    click(mode === 'load' ? '[data-slot="1"]' : '#tac-new-confirm');
  }
  assert.equal(root.querySelector('[data-ui="more-cancel"]'), null, '读档不能继承旧战局的修筑瞄准模式');
  assert.equal(root.querySelector('[data-ui="wait"]'), null, '读档不因编号相同而自动指挥旧选中的部队');
  controller.destroy();
}
dom.window.close();
console.log('session-switch-check: 读档、导入、新局清理旧指挥选择与修筑瞄准通过');
