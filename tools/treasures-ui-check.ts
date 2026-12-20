import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createNewGame } from '../src/core/engine';
import { renderTreasuresPanel } from '../src/ui/panels/treasures';

const dom = new JSDOM('<main></main>');
const body = dom.window.document.querySelector('main')!;
const state = createNewGame(42);
const general = Object.values(state.generals).find(g => g.faction === state.playerFaction)!;
state.treasures.qinglong.holder = { type: 'held', generalId: general.id };
let message = '';
let selected = '';
/** 模拟战术宿主提示和刷新均重绘面板的路径 */
const render = (): void => renderTreasuresPanel(body, state, id => { selected = id; }, text => {
  message = text;
  render();
}, render);
render();
const unequip = body.querySelector<HTMLButtonElement>('.btn-unequip')!;
assert.match(unequip.getAttribute('aria-label')!, /卸下青龙偃月刀/);
unequip.focus();
unequip.click();
assert.deepEqual(state.treasures.qinglong.holder, { type: 'stash', factionId: state.playerFaction });
assert.match(message, /收于府库/);
assert.equal(dom.window.document.activeElement, body.querySelector('[data-def="qinglong"]'), '卸下后焦点跟随宝物回到府库');
body.querySelector<HTMLButtonElement>('[data-def="qinglong"]')!.click();
assert.equal(selected, 'qinglong');
assert.match(body.textContent!, /尚无武将佩宝/);
dom.window.close();
console.log('treasures-ui-check: 操作名称、卸下归库、双重重绘焦点恢复、佩戴回调和已佩空态通过');
