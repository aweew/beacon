import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createNewGame } from '../src/core/engine';
import { TREASURES } from '../src/core/data';
import { renderTreasuresPanel } from '../src/ui/panels/treasures';
import { mountTreasureNames, treasureDetailHTML, treasureStatus, visibleTreasures } from '../src/ui/treasure-detail';

const dom = new JSDOM('<main></main>');
const body = dom.window.document.querySelector('main')!;
const state = createNewGame(42);
const general = Object.values(state.generals).find(g => g.faction === state.playerFaction && !g.captive)!;
state.treasures.qinglong.holder = { type: 'stash', factionId: state.playerFaction };
state.treasures.redhare.holder = { type: 'held', generalId: general.id };

let opened = '';
const render = (): void => renderTreasuresPanel(body, state, (id) => { opened = id; });

// 目录：已出土且属本势力的宝物成行，未出土与他势力之物不列
render();
const rows = [...body.querySelectorAll<HTMLButtonElement>('button.treasure-row')];
assert.deepEqual(rows.map(r => r.dataset.def).sort(), ['qinglong', 'redhare'].sort(), '目录只列本势力已出土宝物');
assert.equal(visibleTreasures(state).length, 2);
assert.match(body.textContent!, /天下宝物 19 件/, '汇总行给出出土进度');
const qinglongRow = rows.find(r => r.dataset.def === 'qinglong')!;
assert.match(qinglongRow.textContent!, /府库/);
assert.match(rows.find(r => r.dataset.def === 'redhare')!.textContent!, new RegExp(general.name), '已佩行显示佩戴武将');
assert.ok(qinglongRow.querySelector('img[data-kind-seal]'), '目录行带图鉴画');
qinglongRow.click();
assert.equal(opened, 'qinglong', '点击目录行打开详情');

// 状态判定：府库 / 在佩 / 未出土
assert.deepEqual(treasureStatus(state, 'qinglong'), { kind: 'stash', factionId: state.playerFaction, factionName: state.factions[state.playerFaction].name });
assert.equal(treasureStatus(state, 'redhare').kind, 'held');
assert.equal(treasureStatus(state, 'yuxi').kind, 'hidden');

// 详情正文：效果、所属、来历、典故齐备；名马与良弓的额外效果单列
const detail = treasureDetailHTML(state, TREASURES.qinglong);
assert.match(detail, /青龙偃月刀/);
assert.match(detail, /统率 \+2/);
assert.match(detail, /当前所属/);
assert.match(detail, new RegExp(`存入本势力府库`));
assert.match(detail, /来历/);
assert.match(detail, /典故/);
const dilu = treasureDetailHTML(state, TREASURES.dilu);
assert.match(dilu, /行军移动 \+2/);
assert.match(dilu, /可涉水江河/);
assert.match(treasureDetailHTML(state, TREASURES.yangyouji), /射击射程 \+1/);

// 左栏名录：切换选中、aria-pressed 跟随
const host = dom.window.document.createElement('div');
const list = visibleTreasures(state);
let picked = '';
mountTreasureNames(host, list, 'qinglong', (id) => { picked = id; });
assert.equal(host.querySelectorAll('.roster-names button').length, 2);
const second = host.querySelectorAll<HTMLButtonElement>('.roster-names button')[1];
assert.equal(second.getAttribute('aria-pressed'), 'false');
second.click();
assert.equal(picked, second.dataset.treasureId);
assert.equal(second.getAttribute('aria-pressed'), 'true');
assert.equal(host.querySelector('.roster-names button[aria-pressed="true"]'), second);

dom.window.close();
console.log('treasures-ui-check: 目录成行与出土汇总、点击开详情、状态判定、详情效果/所属/来历典故、名录切换通过');