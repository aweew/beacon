import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createTacticalGame } from '../src/core/tactical/world';
import { monthlyArmyFood } from '../src/core/tactical/turn';
import { hexPixel } from '../src/core/tactical/grid';
import type { Army } from '../src/core/tactical/types';
import { renderTacticalMap, type MapSelection } from '../src/ui/tactical/map';

const state = createTacticalGame();
const tile = Object.values(state.tiles).find(t => !t.cityId && t.ground === 'plain')!;
const officer = Object.values(state.game.generals).find(g => g.faction === state.game.playerFaction)!;
const army: Army = { ...tile, id: 'food-warning-check', faction: state.game.playerFaction, home: 'xuchang', officers: [officer.id], weapon: 'spear', troops: 3000, mp: 4, ap: true, counter: false, morale: 80, energy: 80, food: 0, hungry: 0, disrupted: 0, immunity: 0, routed: 0 };
state.armies = { [army.id]: army };
const center = hexPixel(army);
const selection: MapSelection = { army: null, city: null, pending: null, approach: null, more: null, threat: false };
// 在横屏近景与天下远景覆盖阈值、敌我筛选和补粮后的缓存刷新。
for (const [screenWidth, height] of [[956, 440], [568, 320]]) {
  for (const w of [500, 6000]) {
    for (const weapon of ['spear', 'horse'] as const) {
      army.weapon = weapon;
      for (const food of [0, monthlyArmyFood(state, army) - 1, monthlyArmyFood(state, army), monthlyArmyFood(state, army) + 1]) {
        army.food = food;
        state.revision++;
        const markup = renderTacticalMap(state, selection, { x: center.x - w / 2, y: center.y - w * height / screenWidth / 2, w, h: w * height / screenWidth, screenWidth });
        const doc = new JSDOM(`<svg>${markup}</svg>`).window.document;
        const warning = doc.querySelector('.tac-army-food-warning');
        assert.equal(Boolean(warning), food <= monthlyArmyFood(state, army), `${screenWidth}px / ${w}视野 / ${weapon} / ${food}粮`);
        if (warning) {
          assert.equal(warning.querySelector('text')?.textContent, '缺粮');
          assert.ok(warning.querySelector('svg.ui-icon path'));
          assert.equal(warning.getAttribute('pointer-events'), 'none');
        }
      }
    }
    army.food = 0;
    army.faction = Object.keys(state.game.factions).find(id => id !== state.game.playerFaction)!;
    state.revision++;
    const view = { x: center.x - w / 2, y: center.y - 150, w, h: 300, screenWidth };
    assert.ok(!renderTacticalMap(state, selection, view).includes('tac-army-food-warning'), '敌军不显示预警');
    army.faction = state.game.playerFaction;
    army.troops = 0;
    state.revision++;
    assert.ok(!renderTacticalMap(state, selection, view).includes('tac-army-food-warning'), '零兵力不显示预警');
    army.troops = 3000;
  }
}
console.log('部队缺粮预警检查通过：远近视野、横屏尺寸、粮耗阈值、补粮刷新与敌我筛选');
