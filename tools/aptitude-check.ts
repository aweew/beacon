import assert from 'node:assert/strict';
import { aptitudesOf } from '../src/core/general-profile';
import { applyCommand, commandError } from '../src/core/tactical/commands';
import { deserialize, serialize } from '../src/core/tactical/state';
import { createTacticalGame, deploymentCap, deployTiles, suggestDeployment, weaponAptitude } from '../src/core/tactical/world';
import { aptitudeHTML } from '../src/ui/general-profile';

const state = createTacticalGame(42);
const { generals, cities } = state.game;
assert.deepEqual(aptitudesOf(generals.xiahoudun), {
  horse: 'S', halberd: 'A', bow: 'B', spear: 'A', siege: 'B', ship: 'C',
});
const scholar = { id: 'unknown', lead: 40, war: 30, int: 79, pol: 79 };
assert.deepEqual(aptitudesOf(scholar), {
  horse: 'C', halberd: 'C', bow: 'C', spear: 'C', siege: 'C', ship: 'C',
});
assert.deepEqual(aptitudesOf({ ...scholar, int: 80 }), { ...aptitudesOf(scholar), bow: 'B' });
assert.deepEqual(aptitudesOf({ ...scholar, pol: 80 }), { ...aptitudesOf(scholar), siege: 'B' });
assert.equal(aptitudesOf(generals.guojia).bow, 'S');
assert.equal(aptitudesOf(generals.xunyu).siege, 'A');
for (const id of ['chenggongying', 'huzhen', 'bianzhang']) {
  assert.equal(aptitudesOf(generals[id]).horse, 'A', id);
}
const dualSpecialists: string[] = [];
for (const g of Object.values(generals)) {
  const grades = aptitudesOf(g);
  if (g.int >= 80) assert.notEqual(grades.bow, 'C', g.name);
  if (g.pol >= 80) assert.notEqual(grades.siege, 'C', g.name);
  const elite = Object.values(grades).filter(grade => grade === 'S').length;
  if (elite > 1) dualSpecialists.push(g.id);
  assert.ok(elite <= 2, g.name);
  for (const [skill, type] of [['tieqi', 'horse'], ['liannu', 'bow'], ['zhouzhan', 'ship'], ['shuixi', 'ship']] as const) {
    if (g.skills.includes(skill)) assert.ok(['A', 'S'].includes(grades[type]), g.name);
  }
}
assert.deepEqual(dualSpecialists.sort(), ['lvbu', 'zhaoyun']);
for (const [id, weapon] of [
  ['guanyu', 'spear'], ['lvbu', 'halberd'], ['xiahuiyuan', 'bow'], ['machao', 'horse'],
  ['simayi', 'bow'], ['guojia', 'bow'], ['pangtong', 'ram'], ['lusu', 'ship'],
  ['hansui', 'horse'], ['madai', 'horse'], ['yanxing', 'horse'],
  ['xiahoudun', 'horse'], ['caochun', 'horse'], ['dianwei', 'halberd'], ['caoren', 'halberd'],
  ['weiyan', 'spear'], ['zhangren', 'bow'], ['wangjun', 'ship'], ['huangyueying', 'ram'],
  ['zhouyu', 'ship'], ['zhugeliang', 'ram'], ['zhugeliang', 'catapult'],
] as const) {
  const leader = { ...generals[id], rank: 'qianjiang' as const };
  assert.equal(deploymentCap(leader, weapon), 9600, id);
  assert.equal(deploymentCap(leader, 'supply'), 8000);
  assert.equal(deploymentCap({ ...leader, rank: 'common' }, weapon), 0);
}
const leader = generals.machao;
// 固定马超为本用例的首选主将，独立校验骑兵适性及副将加成。
Object.assign(leader, { lead: 95, rank: 'duwei', faction: 'cao', cityId: 'xuchang', debutYear: state.game.year });
assert.equal(deploymentCap(leader, 'horse'), 6000);
assert.equal(deploymentCap(leader, 'spear'), 5000);
assert.doesNotMatch(aptitudeHTML(leader), /\+20%/);
leader.rank = 'grand';
assert.equal(deploymentCap(leader, 'horse'), 30000);
assert.equal(deploymentCap(leader, 'spear'), 25000);
leader.rank = 'qianjiang';
generals.caoren.rank = 'qianjiang';
const city = cities.xuchang;
city.mix = { inf: 10000, cav: 11000, arc: 0, nav: 0 };
city.garrison = 21000;
state.arsenals[city.id].stock.horse = 11000;
const command = { type: 'deploy' as const, cityId: city.id, officers: [leader.id], weapon: 'horse' as const,
  troops: 9600, food: 600, at: deployTiles(state, city.id, 'horse')[0] };
assert.equal(suggestDeployment(state, city.id)?.troops, 3600);
assert.match(commandError(state, { ...command, troops: 9601 })!, /9600/);
assert.match(commandError(state, { ...command, weapon: 'spear' })!, /8000/);
const shared = { ...command, officers: ['caoren', leader.id] };
assert.equal(commandError(state, shared), null);
assert.match(commandError(state, { ...shared, troops: 9601 })!, /9600/);
assert.equal(deploymentCap([generals.caoren, leader, generals.caochun], 'horse'), 9600);
assert.equal(deploymentCap([{ ...generals.caoren, rank: 'duwei' }, leader], 'horse'), 6000);
assert.equal(deploymentCap([generals.caoren, leader], 'supply'), 8000);
assert.equal(weaponAptitude([generals.caoren, generals.xunyu], 'bow'), 'A');
assert.equal(weaponAptitude([generals.caoren, generals.zhugeliang], 'catapult'), 'S');
assert.equal(weaponAptitude([generals.caoren, generals.zhugeliang], 'ram'), 'S');
assert.equal(weaponAptitude([generals.caoren, generals.zhugeliang], 'supply'), null);
assert.ok(commandError(state, { ...command, food: 287 }));
const result = applyCommand(state, command);
assert.ok(result.ok, result.message);
assert.equal(result.state.arsenals.xuchang.stock.horse, 1400);
assert.equal(result.state.game.cities.xuchang.garrison, 11400);
const loaded = deserialize(serialize(result.state));
const army = Object.values(loaded.armies)[0];
assert.equal(army.troops, 9600);
army.weapon = 'spear';
assert.throws(() => deserialize(serialize(loaded)), /部队数值无效/);
state.arsenals[city.id].stock.horse = 9599;
city.mix.cav = 9599;
city.garrison = 19599;
assert.ok(commandError(state, command));
// 军师提供弩兵 S，满编读档仍需该军师在队。
Object.assign(generals.guojia, { faction: 'cao', cityId: city.id, debutYear: state.game.year });
city.mix = { inf: 10000, cav: 0, arc: 11000, nav: 0 };
city.garrison = 21000;
state.arsenals[city.id].stock.horse = 0;
state.arsenals[city.id].stock.bow = 11000;
const archers = { ...command, weapon: 'bow' as const, officers: ['caoren', 'yuejin', 'guojia'], at: deployTiles(state, city.id, 'bow')[0] };
assert.equal(suggestDeployment(state, city.id)?.troops, 3000);
const ai = suggestDeployment(state, city.id, true)!;
assert.deepEqual(ai.officers, [leader.id, 'guojia']);
assert.equal(ai.troops, 3600);
const deployed = applyCommand(state, archers);
assert.ok(deployed.ok, deployed.message);
const restored = deserialize(serialize(deployed.state));
const unit = Object.values(restored.armies)[0];
assert.equal(unit.troops, 9600);
unit.officers.pop();
assert.throws(() => deserialize(serialize(restored)), /部队数值无效/);
console.log('六类 S 级适性、出征边界、兵源扣减与满编存档验证通过');
