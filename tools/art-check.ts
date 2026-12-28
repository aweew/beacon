import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createTacticalGame } from '../src/core/tactical/world';
import { hexPixel, neighbors, hexKey } from '../src/core/tactical/grid';
import { artDefinitions, cityScene, unitArt } from '../src/ui/art/atlas';
import { mountArtFallback } from '../src/ui/art/manifest';
import { shorelineArt } from '../src/ui/art/terrain';
import { renderTacticalMap, SCENERY_VIEW_WIDTH, CITY_ART_MIN_LEVEL, type MapSelection } from '../src/ui/tactical/map';
import type { TacticalState, Tile } from '../src/core/tactical/types';

const state = createTacticalGame();
const before = JSON.stringify(state);
const p = hexPixel(state.cityHex.xuchang);
const selection: MapSelection = { army: null, city: 'xuchang', pending: null, approach: null, more: null, threat: false };
const viewport = { x: p.x - 350, y: p.y - 225, w: 700, h: 450 };
const html = renderTacticalMap(state, selection, viewport);
assert.equal(renderTacticalMap(state, selection, viewport), html, '同一状态的地形变体稳定');
assert.equal(JSON.stringify(state), before, '美术渲染不得改变随机数、兵力、位置或其他状态');

// 山林延后一档出现，但中景仍保留地形命中和城池
const middle = new JSDOM(`<svg>${renderTacticalMap(state, selection, { ...viewport, w: SCENERY_VIEW_WIDTH + 1 })}</svg>`).window.document;
assert.equal(middle.querySelectorAll('.art-scenery use').length, 0);
assert.ok(middle.querySelector('.tac-hex'));
assert.ok(middle.querySelector('.art-city'));
assert.equal(middle.querySelector('.tac-grid'), null);
/** 以相同地图中心核对棋盘在不同设备上的显隐和浓度 */
const gridInk = (w: number, screenWidth: number): number => {
  const svg = renderTacticalMap(state, selection, { ...viewport, w, screenWidth });
  const grid = svg.match(/<path class="tac-grid"[^>]*>/)?.[0] ?? '';
  const stroke = Number(grid.match(/stroke-opacity="([\d.]+)"/)?.[1] ?? 0);
  return stroke * Number(grid.match(/ opacity="([\d.]+)"/)?.[1] ?? 1);
};
assert.equal(gridInk(3000, 1280), 0);
assert.equal(gridInk(1000, 390), 0);
assert.ok(gridInk(1000, 568) >= .25, '小横屏开局应看清棋盘');
assert.ok(gridInk(1064, 956) >= .3, '常规横屏开局应看清棋盘');
assert.ok(gridInk(1000, 1280) > 0);
assert.ok(gridInk(700, 1280) > gridInk(1000, 1280));
assert.ok(gridInk(300, 390) > 0);
const closeView = new JSDOM(`<svg>${renderTacticalMap(state, selection, { ...viewport, w: SCENERY_VIEW_WIDTH })}</svg>`).window.document;
assert.ok(closeView.querySelectorAll('.art-scenery use').length > 0);
// 详细位图按缩放阈值切换；未写层级按最高细节档处理
const coarse = new JSDOM(`<svg>${renderTacticalMap(state, selection, { ...viewport, level: CITY_ART_MIN_LEVEL - 1 })}</svg>`).window.document;
assert.ok(coarse.querySelector('.art-city use'), '低于阈值时仍渲染矢量城池');
assert.ok(!coarse.querySelector('.art-city image'), '低于阈值时不出现位图城池');
const detail = new JSDOM(`<svg>${renderTacticalMap(state, selection, { ...viewport, level: CITY_ART_MIN_LEVEL })}</svg>`).window.document;
assert.ok(detail.querySelector('.art-city .city-ground + image[data-city-art]'), '达到阈值时切换为位图城池');
assert.ok(new JSDOM(`<svg>${renderTacticalMap(state, selection, viewport)}</svg>`).window.document.querySelector('.art-city image[data-city-art]'), '渲染工具未写层级时默认走位图分支');

const dom = new JSDOM(`<main><svg>${html}</svg>${cityScene(state.game.cities.xuchang, '#3e6d96', 'art-inspect')}${cityScene(state.game.cities.xuchang, '#3e6d96', 'art-victory')}</main>`);
const document = dom.window.document;
const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
assert.equal(new Set(ids).size, ids.length, '地图、详情与演出 SVG 资源 ID 不能冲突');
for (const use of document.querySelectorAll('use')) {
  const id = use.getAttribute('href')?.slice(1);
  assert.ok(id && document.getElementById(id), `缺少被引用的资源 ${id}`);
}
// 残军、常规出征和满编兵力跨档时，步骑及车船随兵数增减
for (const weapon of ['spear', 'halberd', 'bow', 'horse', 'ram', 'catapult', 'ship', 'supply'] as const) {
  const formation = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  for (const [troops, count] of [[1, 2], [999, 2], [1000, 4], [1999, 4], [2000, 6], [2362, 6], [3999, 6], [4000, 8], [5999, 8], [6000, 10], [9600, 10]]) {
    formation.innerHTML = unitArt(weapon, troops, '#376a58');
    assert.equal(formation.querySelectorAll('.art-figure').length, count, `${weapon} · ${troops} 人`);
    assert.equal(formation.querySelectorAll(`.art-figure[href="#art-figure-${weapon}"]`).length, count, '所有随行人员应匹配本队兵装');
    for (const use of formation.querySelectorAll('use')) assert.ok(document.getElementById(use.getAttribute('href')!.slice(1)));
  }
}
assert.ok(document.querySelector('symbol#art-unit-supply'));
assert.ok(document.querySelector('symbol#art-city-capital'));
assert.ok(!/<image\b/.test(artDefinitions()), '矢量母版不依赖未登记的外部图片');
assert.equal(document.querySelector('.art-scenery')?.getAttribute('pointer-events'), 'none', '高出格子的地物不能拦截点击');
assert.equal(document.querySelector('.tac-entity')?.getAttribute('pointer-events'), 'none', '城池外观不能抢占邻格点击');
for (const hex of document.querySelectorAll('.tac-hex')) {
  assert.ok(hex.querySelector('.tac-ground'), '真实地格命中区必须保留');
  assert.equal(hex.getAttribute('role'), 'button');
}

// 六个方向分别建立一条水陆边界，确认只在真实相邻边画岸，不跨水域添桥
const water: Tile = { q: 0, r: 0, ground: 'water' };
for (const [i, next] of neighbors(water).entries()) {
  const tiles: TacticalState['tiles'] = { '0,0': water };
  for (const h of neighbors(water)) tiles[hexKey(h)] = { ...h, ground: 'water' };
  tiles[hexKey(next)].ground = 'plain';
  const shoreline = shorelineArt({ ...state, tiles }, water);
  const parsed = new JSDOM(`<svg>${shoreline}</svg>`).window.document;
  const d = parsed.querySelector('path')!.getAttribute('d')!;
  const numbers = d.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
  assert.equal(numbers.length, 4, `方向 ${i} 只画一个邻接边`);
  const midpoint = { x: (numbers[0] + numbers[2]) / 2, y: (numbers[1] + numbers[3]) / 2 };
  const target = hexPixel(next);
  assert.ok(Math.abs(midpoint.x - target.x / 2) < .02 && Math.abs(midpoint.y - target.y / 2) < .02, `方向 ${i} 的河岸与真实六角边重合`);
}
const allWater = Object.fromEntries([water, ...neighbors(water).map(h => ({ ...h, ground: 'water' as const }))].map(t => [hexKey(t), t]));
assert.equal(shorelineArt({ ...state, tiles: allWater }, water), '', '连续水域内部不得画河岸');

// 动态插入后的图片错误也应被捕获，回退图与状态印记不能被一同删掉
(globalThis as Record<string, unknown>).Element = dom.window.Element;
const root = document.querySelector('main')!;
mountArtFallback(root);
assert.equal(root.querySelectorAll('image[data-terrain-art]').length, 9, '山林三类地形各有三个变体');
assert.equal(middle.querySelector('image[data-terrain-art]'), null, '中景不加载近景山林');
for (const selector of ['image[data-terrain-art]', 'image[data-city-art]']) {
  const painting = root.querySelector(selector)!;
  const fallback = painting.nextElementSibling!;
  assert.equal(fallback.getAttribute('display'), 'none', '位图正常时不重复显示矢量图');
  painting.dispatchEvent(new dom.window.Event('error'));
  assert.ok(!painting.isConnected && fallback.isConnected && !fallback.hasAttribute('display'), '位图失败后保留矢量图');
}
root.insertAdjacentHTML('beforeend', '<svg id="fallback-check"><g class="fallback-face"></g><image data-portrait-art="test" href="/missing.webp"/><text>囚</text></svg>');
root.querySelector('#fallback-check image')!.dispatchEvent(new dom.window.Event('error'));
assert.equal(root.querySelector('#fallback-check image'), null);
assert.ok(root.querySelector('#fallback-check .fallback-face'));
assert.equal(root.querySelector('#fallback-check text')?.textContent, '囚');
console.log('art-check: 资源引用、SVG ID、稳定只读渲染、格子命中、六向河岸与原画失败回退通过');
