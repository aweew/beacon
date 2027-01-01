import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { combatStats } from '../src/core/tactical/combat';
import { weaponAptitude } from '../src/core/tactical/aptitude';
import { createTacticalGame } from '../src/core/tactical/world';
import type { Army } from '../src/core/tactical/types';
import { renderArmyDetail } from '../src/ui/tactical/army-detail';

const state = createTacticalGame(42);
const leader = Object.values(state.game.generals).find(g => g.faction === state.game.playerFaction)!;
leader.skills = [];
state.realm.techs = [];
const army: Army = { id: 'detail-test', faction: state.game.playerFaction, home: 'xuchang', officers: [leader.id], weapon: 'halberd', troops: 1000, food: 60, q: 0, r: 0, ap: false, mp: 0, counter: false, morale: 60, energy: 100, hungry: 0, disrupted: 0, immunity: 0, routed: 0 };
/** 验证当前兵力、兵种和补给修正的展示值，并确保只读 */
const checkDays = (expected: string): void => {
  const before = JSON.stringify({ state, army });
  const dom = new JSDOM(renderArmyDetail(state, army));
  const content = dom.window.document.querySelector('.tac-army-food')!.textContent!;
  assert.equal(content, expected === '当前无耗粮' ? '粮草无需耗粮' : `粮草${expected}`);
  assert.equal(dom.window.document.querySelector('.tac-army-attributes'), null);
  assert.equal(dom.window.document.querySelector('.tac-army-power'), null);
  assert.doesNotMatch(dom.window.document.body.textContent!, /未配置|月耗|剩余移动力/);
  assert.match(dom.window.document.querySelector('.tac-army-readiness')!.textContent!, /已行动/);
  assert.equal(dom.window.document.querySelector('.tac-army-roster'), null);
  assert.equal(JSON.stringify({ state, army }), before);
  dom.window.close();
};
checkDays('180 天');
army.troops = 2000; checkDays('90 天');
army.troops = 1001; checkDays('163 天');
army.troops = 1000; army.weapon = 'horse'; checkDays('138 天');
leader.skills = ['jieliang']; checkDays('150 天');
state.realm.techs = ['zhuanyun']; checkDays('180 天');
army.food = 0; checkDays('0 天');
army.food = 1; checkDays('3 天');
army.troops = 0; checkDays('当前无耗粮');
// 多席位只展示已配置副将和军师；主将只在队名出现，姓名安全转义
const members = Object.values(state.game.generals).filter(g => g.faction === state.game.playerFaction).slice(0, 3);
army.officers = members.map(g => g.id);
army.troops = 1000;
members[0].name = '<主将>';
const roster = new JSDOM(renderArmyDetail(state, army));
assert.equal(roster.window.document.querySelectorAll('.tac-army-roster > span').length, 2);
assert.equal(roster.window.document.querySelector('h1')!.textContent, '<主将>队');
assert.equal(roster.window.document.querySelectorAll('.tac-army-abilities > div').length, 3);
assert.equal(roster.window.document.querySelector('.tac-army-abilities > div:last-child dd')!.textContent, String(combatStats(state, army).int));
roster.window.close();
const weaponLabel = new JSDOM(renderArmyDetail(state, army));
assert.equal(weaponLabel.window.document.querySelector('.tac-army-weapon-line strong')!.textContent,
  `骑兵[${weaponAptitude(members, 'horse')}]`);
assert.doesNotMatch(weaponLabel.window.document.body.textContent!, /适性|战力/);
weaponLabel.window.close();
army.weapon = 'supply';
const supplyLabel = new JSDOM(renderArmyDetail(state, army));
assert.equal(supplyLabel.window.document.querySelector('.tac-army-weapon-line strong')!.textContent, '辎重');
supplyLabel.window.close();

army.officers = [leader.id]; leader.skills = ['dunzou'];
const skillDetail = new JSDOM(renderArmyDetail(state, army));
const detail = skillDetail.window.document.querySelector('details')!;
assert.ok(detail.hasAttribute('open'));
assert.equal(detail.querySelector('summary strong')!.textContent, '遁走');
assert.ok(detail.querySelector('p')!.textContent!.includes('控制区'));
skillDetail.window.close();

console.log('army detail passed: 粮草边界、兵种适性合并、战斗属性、特技说明、只读检查');
