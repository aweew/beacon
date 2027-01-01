import { PROVINCES, provinceOfCity } from '../src/core/provinces';
import assert from 'node:assert/strict';
import { createTacticalGame } from '../src/core/tactical/world';
import { politicalMap, provinceLabels } from '../src/ui/tactical/political-map';
import { renderTacticalMap, type MapSelection } from '../src/ui/tactical/map';

const state = createTacticalGame();
const before = JSON.stringify(state);
const selection: MapSelection = { city: 'xuchang', army: null, pending: null, approach: null, more: null, threat: false };
const view = { x: 0, y: 0, w: 18000, h: 9000, screenWidth: 956, level: 0 };
const overview = renderTacticalMap(state, selection, view);
assert.ok(overview.includes('tac-political-map'));
assert.ok(overview.includes('tac-province-label'));
assert.ok(overview.includes('许昌 8,000'), '最远景保留选城名称与驻军');
assert.ok(!overview.includes('tac-road-casing'), '天下层级隐藏道路');
const district = renderTacticalMap(state, selection, { ...view, level: 5 });
assert.ok(!district.includes('class="tac-province-label"'));
assert.ok(!district.includes('tac-road-casing'), '5 级隐藏道路');
for (const w of [1250, 18000]) {
  for (const level of [6, 6.49, 6.5, 7, 6]) {
    const html = renderTacticalMap(state, selection, { ...view, w, level });
    assert.equal(html.includes('tac-road-casing'), Math.round(level) >= 7, `${w} 视野 ${level} 级道路显隐与缓存切换`);
    if (Math.round(level) <= 6) assert.ok(!/class="tac-(?:road|bridge|sea)/.test(html), '隐藏全部道路、桥梁与航线');
  }
}
assert.equal(JSON.stringify(state), before, '渲染不修改战局与随机数');
assert.equal(PROVINCES.length, 13);
assert.equal(new Set(PROVINCES.flatMap(p => p.cities)).size, PROVINCES.flatMap(p => p.cities).length, '据点只能属于一个州');
for (const id of Object.keys(state.game.cities)) assert.ok(provinceOfCity(id), `缺少州域归属：${id}`);
assert.equal(provinceOfCity('chenliu')?.name, '兖州');
assert.equal(provinceOfCity('hanzhong')?.name, '益州');
const labels = provinceLabels(state);
assert.equal(labels.length, 13, '天下显示全部州名');
const borders = politicalMap(state, true).match(/<path class="tac-province-border"[^>]*>/g);
const original = politicalMap(state, false);
state.game.cities.xuchang.owner = Object.keys(state.game.factions).find(id => id !== state.game.playerFaction)!;
assert.deepEqual(provinceLabels(state), labels, '易主不移动州名');
assert.deepEqual(politicalMap(state, true).match(/<path class="tac-province-border"[^>]*>/g), borders, '易主不改变州界');
assert.notEqual(politicalMap(state, false), original, '复用几何时仍读取最新据点归属');
state.revision++;
assert.notEqual(renderTacticalMap(state, selection, view), overview, '易主后远景缓存刷新');
state.tiles = { '0,0': { q: 0, r: 0, ground: 'water' } };
const waterState = { ...state };
assert.ok(!politicalMap(waterState, false).includes('data-district'), '水域不覆盖势力色');
const emptyState = { ...state, cityHex: {} };
assert.ok(!politicalMap(emptyState, true).includes('data-district'), '缺少据点时安全回退');
console.log('political map passed: 州域覆盖、分层、只读、水域、空据点、易主保持州界');
