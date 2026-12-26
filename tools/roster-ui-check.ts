import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createNewGame } from '../src/core/engine';
import { mountRosterNames, renderRosterPanel, rosterList, renderGensPanel, type RosterView } from '../src/ui/panels/roster';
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
const mine = Object.values(state.generals).filter(g => g.faction === state.playerFaction && !g.dead && !g.captive && g.debutYear <= state.year);
renderGensPanel(body, state, id => { opened = id; });
assert.equal(body.querySelector('.gens-toolbar, [data-gf]'), null, '势力武将直接展示名册');
assert.deepEqual(Array.from(body.querySelectorAll('.gen-row'), row => row.getAttribute('data-gid')).sort(), mine.map(g => g.id).sort());
assert.equal(body.querySelector('input[type="search"]'), null, '势力武将不显示搜索框');
assert.ok(body.querySelector('.gen-row .gr-head'), '名录行将身份与驻地收在同一行');
assert.equal(body.querySelector('.gen-row .gr-content')!.children.length, 2, '名录行只保留身份与属性两行');
const lordRow = body.querySelector('.gr-lord')?.closest('.gen-row');
assert.ok(lordRow, '名录标明主公身份');
assert.equal(lordRow.querySelector('.rank-tag'), null, '主公不显示官职');
assert.equal(body.querySelectorAll('.gen-row .rank-tag').length, mine.length - 1, '其他武将保留官职');
const general = body.querySelector<HTMLButtonElement>('button.gen-row')!;
assert.ok(general, '名录使用原生按钮提供键盘激活');
general.click();
assert.equal(opened, general.dataset.gid);
const unavailable = structuredClone(state);
mine.forEach(({ id }, index) => {
  const g = unavailable.generals[id];
  if (index === 0) g.captive = true;
  else if (index === 1) g.debutYear = state.year + 1;
  else g.dead = true;
});
renderGensPanel(body, unavailable, () => {});
assert.ok(body.querySelector('.gens-empty'), '被俘、未登场和阵亡武将不计入己方名册');
assert.equal(body.querySelector('button'), null, '空名册不提供切换归属入口');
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
// 弹窗二次搜索只在原名单内生效，清空后选中项仍可通过 Tab 访问。
body.replaceChildren();
const shortlist = ['caocao', 'liubei', 'caoren'].map(id => state.generals[id]);
opened = 'liubei';
mountRosterNames(body, shortlist, opened, id => { opened = id; });
search(' 关 ');
assert.equal(body.querySelector('.roster-no-match')!.hasAttribute('hidden'), false);
assert.equal(opened, 'liubei');
search(' 曹 ');
const matches = body.querySelectorAll<HTMLButtonElement>('.roster-names button:not([hidden])');
assert.deepEqual(Array.from(matches, b => b.dataset.position), ['1', '3']);
/** 对当前焦点发送名单导航按键 */
const pressKey = (key: string): void => {
  dom.window.document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true }));
};
pressKey('Enter');
assert.equal(opened, 'caocao');
pressKey('ArrowDown');
assert.equal(opened, 'caoren');
assert.equal(dom.window.document.activeElement, matches[1]);
body.querySelector('input')!.focus();
pressKey('Escape');
assert.equal(body.querySelectorAll('.roster-names button:not([hidden])').length, 3);
assert.equal(body.querySelector('.roster-names [tabindex="0"]'), matches[1]);
assert.equal(body.querySelectorAll('.roster-names [tabindex="0"]').length, 1);
dom.window.close();
console.log('roster-ui-check: 搜索后排序、反向排序、清空恢复、焦点保留及名录按钮语义通过');
