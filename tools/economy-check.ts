import assert from 'node:assert/strict';
import { advisorProvision, cityGenerals, citySalary, createNewGame, endTurn, freeGenerals } from '../src/core/engine';
import { createTacticalGame } from '../src/core/tactical/world';
import { advanceAi } from '../src/core/tactical/turn';
import type { TacticalState } from '../src/core/tactical/types';

/** 跳过敌军决策，只结算当月收支 */
const settle = (state: TacticalState): TacticalState => {
  state.phase = 'ai';
  state.aiPrepared = true;
  state.aiArmyIds = [];
  return advanceAi(state);
};

let state = createTacticalGame(42);
assert.ok(!freeGenerals(state.game).some(g => g.id === 'niufu'));
for (let i = 0; i < 12; i++) {
  const game = state.game;
  const city = game.cities.chenliu;
  const officers = cityGenerals(game, city.id);
  const month = game.month % 12 + 1;
  city.reserve = i * 101;
  city.reserveUntil = game.year * 12 + game.month + 3;
  const factor = officers.some(g => g.skills.includes('jieliang')) ? .9 : 1;
  const foodCost = Math.ceil((city.garrison + city.reserve) / 100 * factor);
  const harvest = Math.floor((Math.round(city.agriculture / 2) * 12 + Math.round(city.population * .012) * 2) * (city.reserve ? .8 : 1)) + advisorProvision(game, 'cao');
  const tax = Math.floor((Math.round(city.commerce / 20 + officers.reduce((sum, g) => sum + g.pol, 0) / 40) * 12 + Math.round(city.population * .012)) * (city.reserve ? .8 : 1));
  if (month === 10) city.food = 0;
  if (month === 4) city.gold = 0;
  state = settle(state);
  const after = state.game.cities.chenliu;
  assert.equal(state.game.month, month);
  assert.equal(after.food, city.food + (month === 10 ? harvest : 0) - foodCost, `${month}月军粮`);
  assert.equal(after.gold, city.gold + (month === 4 ? tax : 0) - citySalary(game, city.id), `${month}月府库`);
  assert.equal(freeGenerals(state.game).some(g => g.id === 'niufu'), state.game.year >= 185);
}
assert.equal(state.messages.filter(m => m.includes('贤才出世') && m.includes('牛辅')).length, 1);

const classic = createNewGame(7);
const city = classic.cities.chenliu;
for (const g of cityGenerals(classic, city.id)) g.cityId = 'xuchang';
const food = city.food;
const cost = Math.ceil((city.garrison + city.reserve) / 150);
endTurn(classic);
assert.equal(city.food, food - cost, '无将驻城仍需支粮');
console.log('economy-check: 全年收支、民兵耗粮与减产、正月登场、无将驻城通过');
