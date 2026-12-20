import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createNewGame } from '../src/core/engine';
import { renderRosterPanel, rosterList, renderGensPanel, type RosterView } from '../src/ui/panels/roster';
import { renderIntelPanel } from '../src/ui/panels/intel';

const dom = new JSDOM('<main></main>');
(globalThis as Record<string, unknown>).window = dom.window;
const body = dom.window.document.querySelector('main')!;
const state = createNewGame(42);
const view: RosterView = { filter: 'all', query: '', sortKey: 'power', sortDir: 'desc' };
let opened = '';
/** 按宿主的实际回调路径更新筛选和排序 */
const render = (): void => renderRosterPanel(body, state, view, patch => {
  Object.assign(view, patch);
  render();
}, id => { opened = id; });
/** 模拟连续输入，保留当前搜索框的焦点 */
const search = (query: string): void => {
  const input = body.querySelector<HTMLInputElement>('input')!;
  input.focus();
  input.value = query;
  input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.equal(dom.window.document.activeElement, input);
};
render();
search('曹');
body.querySelector<HTMLButtonElement>('[data-rk="war"]')!.focus();
body.querySelector<HTMLButtonElement>('[data-rk="war"]')!.click();
assert.equal(view.sortKey, 'war', '搜索后仍能切换排序字段');
assert.equal(dom.window.document.activeElement, body.querySelector('[data-rk="war"]'), '排序重绘后恢复原控件焦点');
assert.equal(view.query, '曹');
body.querySelector<HTMLButtonElement>('[data-rk="war"]')!.click();
assert.equal(view.sortDir, 'asc', '搜索后支持反向排序');
assert.deepEqual(Array.from(body.querySelectorAll<HTMLElement>('.roster-row'), row => row.dataset.gid), rosterList(state, view).map(g => g.id));
search('不存在的武将');
assert.equal(body.querySelectorAll('.roster-row').length, 0);
assert.match(body.textContent!, /尝试其他姓名或切换筛选/);
search('');
const row = body.querySelector<HTMLButtonElement>('button.roster-row')!;
assert.ok(row, '排行使用原生按钮提供键盘激活');
row.click();
assert.equal(opened, row.dataset.gid);
assert.equal(body.querySelector('[data-rf="all"]')!.getAttribute('aria-pressed'), 'true');
body.querySelector<HTMLButtonElement>('[data-rf="mine"]')!.focus();
body.querySelector<HTMLButtonElement>('[data-rf="mine"]')!.click();
assert.equal(dom.window.document.activeElement, body.querySelector('[data-rf="mine"]'), '筛选重绘后恢复焦点');
renderGensPanel(body, state, { filter: 'mine', query: '' }, () => {}, id => { opened = id; });
assert.equal(body.querySelector('input')!.getAttribute('aria-label'), '搜索武将');
const general = body.querySelector<HTMLButtonElement>('button.gen-row')!;
assert.ok(general, '名录使用原生按钮提供键盘激活');
general.click();
assert.equal(opened, general.dataset.gid);
assert.equal(body.querySelector('[data-gf="mine"]')!.getAttribute('aria-pressed'), 'true');
/** 复现情报宿主连同名录容器一起重建的实际调用方式 */
const renderIntel = (): void => renderIntelPanel(body, state, 'roster', view, patch => {
  Object.assign(view, patch.roster);
  renderIntel();
}, () => {}, () => {});
renderIntel();
for (const selector of ['[data-rk="war"]', '[data-rf="all"]']) {
  const button = body.querySelector<HTMLButtonElement>(selector)!;
  button.focus();
  button.click();
  assert.equal(dom.window.document.activeElement, body.querySelector(selector), '情报外层重建后保留焦点');
}
dom.window.close();
console.log('roster-ui-check: 搜索后排序、反向排序、清空恢复、焦点保留及名录按钮语义通过');
