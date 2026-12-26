import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createNewGame } from '../src/core/engine';
import { renderRosterPanel, rosterList, renderGensPanel, gensList, type GensView, type RosterView } from '../src/ui/panels/roster';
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
assert.equal(body.querySelectorAll('.roster-row').length,
  Object.values(state.generals).filter(g => !g.dead && g.debutYear <= state.year && (g.faction !== null || g.captive)).length,
  '默认排行排除在野、未登场和阵亡武将');
search('贾诩');
assert.equal(body.querySelectorAll('.roster-row').length, 0, '全部中搜索不到在野武将');
body.querySelector<HTMLButtonElement>('[data-rf="free"]')!.click();
assert.ok(body.querySelector('.roster-row[data-gid="jiaxu"]'), '切换在野后能搜到贾诩');
body.querySelector<HTMLButtonElement>('[data-rf="all"]')!.click();
assert.equal(body.querySelectorAll('.roster-row').length, 0, '切回全部隐藏在野武将');
search('姜维');
assert.equal(body.querySelectorAll('.roster-row').length, 0, '默认搜索隐藏未登场武将');
body.querySelector<HTMLButtonElement>('[data-rf="pending"]')!.click();
assert.ok(body.querySelector('.roster-row[data-gid="jiangwei"]'), '切到未登场后可搜到姜维');
body.querySelector<HTMLButtonElement>('[data-rf="all"]')!.click();
assert.equal(body.querySelectorAll('.roster-row').length, 0, '切回全部后再次隐藏未登场武将');
search('');
assert.equal(body.querySelector('.roster-toolbar')!.firstElementChild!.className.includes('roster-search'), true, '武将录搜索在筛选左侧');
search('曹');
assert.equal(body.querySelector<HTMLButtonElement>('.roster-clear')!.hidden, false);
body.querySelector<HTMLButtonElement>('.roster-clear')!.click();
assert.equal(body.querySelector<HTMLInputElement>('.gen-search')!.value, '');
assert.equal(dom.window.document.activeElement, body.querySelector('.gen-search'), '清空后可继续输入');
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
const gensView: GensView = { filter: 'mine', query: '' };
/** 复用实际宿主重绘方式，验证名录搜索与归属筛选的组合 */
const renderGens = (): void => renderGensPanel(body, state, gensView, patch => {
  Object.assign(gensView, patch);
  renderGens();
}, id => { opened = id; });
renderGens();
assert.equal(body.querySelector('.gens-toolbar')!.firstElementChild!.className.includes('gens-searchbar'), true, '武将搜索在筛选左侧');
assert.equal(body.querySelector('input')!.getAttribute('aria-label'), '搜索武将');
assert.ok(body.querySelector('.gen-row .gr-head'), '名录行将身份与驻地收在同一行');
assert.equal(body.querySelector('.gen-row .gr-content')!.children.length, 2, '名录行只保留身份与属性两行');
const general = body.querySelector<HTMLButtonElement>('button.gen-row')!;
assert.ok(general, '名录使用原生按钮提供键盘激活');
general.click();
assert.equal(opened, general.dataset.gid);
assert.equal(body.querySelector('[data-gf="mine"]')!.getAttribute('aria-pressed'), 'true');
search('曹');
assert.equal(body.querySelector<HTMLButtonElement>('.gens-clear')!.hidden, false);
body.querySelector<HTMLButtonElement>('.gens-clear')!.click();
assert.equal(body.querySelector<HTMLInputElement>('.gen-search')!.value, '');
assert.equal(dom.window.document.activeElement, body.querySelector('.gen-search'), '名录清空后可继续输入');
search('曹');
body.querySelector<HTMLButtonElement>('[data-gf="all"]')!.focus();
body.querySelector<HTMLButtonElement>('[data-gf="all"]')!.click();
assert.equal(dom.window.document.activeElement, body.querySelector('[data-gf="all"]'));
assert.equal(gensView.query, '曹', '切换归属保留搜索条件');
search('不存在的武将');
assert.equal(body.querySelectorAll('.gen-row').length, 0);
assert.equal(body.querySelector('#gen-count')!.textContent, '0 名');
body.querySelector<HTMLButtonElement>('.gens-reset')!.click();
assert.equal(gensView.query, '');
assert.equal(dom.window.document.activeElement, body.querySelector('.gen-search'), '清空后可继续输入');
assert.deepEqual(Array.from(body.querySelectorAll<HTMLElement>('.gen-row'), row => row.dataset.gid), gensList(state, gensView).map(g => g.id));
assert.ok(body.querySelector<HTMLButtonElement>('.gens-clear')!.hidden);
body.querySelector<HTMLButtonElement>('[data-gf="captive"]')!.click();
assert.ok(body.querySelector('.gens-empty'), '初始无俘虏时提供恢复入口');
body.querySelector<HTMLButtonElement>('.gens-reset')!.click();
assert.equal(gensView.filter, 'all');
assert.ok(!body.querySelector('.gen-row[data-gid="jiaxu"]'), '名录重置到全部后隐藏在野武将');
search('贾诩');
assert.equal(body.querySelector('#gen-count')!.textContent, '0 名');
body.querySelector<HTMLButtonElement>('[data-gf="free"]')!.click();
assert.ok(body.querySelector('.gen-row[data-gid="jiaxu"]'), '名录在野筛选保留搜索结果');
assert.equal(body.querySelectorAll('.gens-filters [aria-pressed="true"]').length, 1, '仅当前筛选显示选中');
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
