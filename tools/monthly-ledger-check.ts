import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createTacticalGame } from '../src/core/tactical/world';
import { advanceAi } from '../src/core/tactical/turn';
import { captureTurnReport, collectTurnEvents, renderTurnReport } from '../src/ui/tactical/turn-report';
import { visibleEvents } from '../src/ui/tactical/event-log';
import { popCap } from '../src/core/engine';

// 跳过已完成的敌军阶段，只验证真实月结与账目守恒；覆盖平月、收金、收粮、跨年及资源不足。
for (const month of [1, 3, 9, 12]) {
  for (const empty of [false, true]) {
    const state = createTacticalGame(42);
    state.game.month = month;
    state.phase = 'ai';
    state.aiPrepared = true;
    state.aiArmyIds = [];
    const cities = Object.values(state.game.cities).filter(city => city.owner === state.game.playerFaction);
    for (const city of cities) {
      city.gold = empty ? 0 : 10000;
      city.food = empty ? 0 : 10000;
      if (empty) city.population = popCap(city);
    }
    const report = captureTurnReport(state);
    const population = cities.reduce((sum, city) => sum + city.population, 0);
    const after = advanceAi(state);
    collectTurnEvents(report, state.messages, after.messages);
    const logs = visibleEvents(after.messages).join('\n');
    const income = logs.match(/金钱收入 \+(\d+)，粮草收入 \+(\d+)；驻军实耗 (\d+) 粮，部队实耗 (\d+) 粮，缺粮 (\d+)；补给转运 (\d+)/)!;
    const expenses = logs.match(/俸禄实付 (\d+) 金，欠俸 (\d+) 金；人口 ([+-]\d+) 人/)!;
    assert.ok(income && expenses);
    const result = captureTurnReport(after);
    assert.equal(result.gold - report.gold, +income[1] - +expenses[1], '入账收入减实付等于金钱净变');
    assert.equal(result.food - report.food, +income[2] - +income[3], '未出征时粮草收入减驻军耗粮等于库存净变');
    assert.equal(+income[4], 0);
    assert.equal(+income[6], 0);
    assert.equal(Object.values(after.game.cities).filter(city => city.owner === state.game.playerFaction).reduce((sum, city) => sum + city.population, 0) - population, +expenses[3]);
    if (empty) assert.equal(+expenses[3], 0, '人口上限时增长显示 0');
    if (empty && month === 1) {
      assert.equal(+expenses[1], 0, '欠俸不冒充实际支付');
      assert.equal(+income[3], 0, '缺粮不冒充实际消耗');
      assert.ok(+income[5] > 0);
    }
    if (month === 9 || month === 3) {
      const harvest = logs.match(/我方(?:十月收粮|四月收金) · 入库 \+(\d+) [粮金]（([^）]+)）/)!;
      assert.ok(harvest, '事件含收成总量与各城明细');
      const sum = [...harvest[2].matchAll(/\+(\d+)/g)].reduce((total, match) => total + +match[1], 0);
      assert.equal(sum, +harvest[1]);
      assert.ok(new JSDOM(renderTurnReport(after, report)).window.document.body.textContent!.includes(harvest[0].replace(/^我方/, '')), '月报保留具体收成');
    }
    assert.match(renderTurnReport(after, report), /俸禄实付/);
    assert.equal(advanceAi(after), after, '玩家阶段不会重复月结');
  }
}
// 部队补给只是库位转移，城储与携粮合计只减少实际吃掉的粮。
const supplied = createTacticalGame(42);
supplied.phase = 'ai';
supplied.aiPrepared = true;
supplied.aiArmyIds = [];
const home = supplied.game.cities.xuchang;
supplied.game.generals.caocao.cityId = null;
supplied.armies.ledger = {
  id: 'ledger', faction: supplied.game.playerFaction, home: home.id, officers: ['caocao'],
  weapon: 'spear', troops: 1000, food: 5, ...supplied.cityHex[home.id],
  mp: 4, ap: false, counter: true, morale: 80, energy: 100, hungry: 0,
  disrupted: 0, immunity: 0, routed: 0,
};
const foodBefore = captureTurnReport(supplied).food + 5;
const finished = advanceAi(supplied);
const ledger = finished.messages.join(' ').match(/粮草收入 \+(\d+)；驻军实耗 (\d+) 粮，部队实耗 (\d+) 粮，缺粮 (\d+)；补给转运 (\d+)/)!;
assert.ok(+ledger[5] > 0, '实际发生补给转运');
assert.ok(+ledger[3] > 0, '部队消耗记入月结');
assert.equal(captureTurnReport(finished).food + finished.armies.ledger.food - foodBefore, +ledger[1] - +ledger[2] - +ledger[3]);
console.log('月结账目守恒、收成总量及逐城数据、欠俸缺粮、人口上限、跨年与重复结算检查通过');
