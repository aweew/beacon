import assert from 'node:assert/strict';
import { aptitudesOf } from '../src/core/general-profile';
import { applyCommand, commandError } from '../src/core/tactical/commands';
import { deserialize, serialize } from '../src/core/tactical/state';
import { createTacticalGame, deploymentCap, deployTiles, suggestDeployment } from '../src/core/tactical/world';
import { aptitudeHTML } from '../src/ui/general-profile';

const state = createTacticalGame(42);
const { generals, cities } = state.game;
assert.deepEqual(aptitudesOf(generals.xiahoudun), {
  horse: 'S', halberd: 'A', bow: 'B', spear: 'A', siege: 'B', ship: 'C',
});
const dualSpecialists: string[] = [];
for (const g of Object.values(generals)) {
  const grades = aptitudesOf(g);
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
  ['xiahoudun', 'horse'], ['caochun', 'horse'], ['dianwei', 'halberd'], ['caoren', 'halberd'],
  ['weiyan', 'spear'], ['zhangren', 'bow'], ['wangjun', 'ship'], ['huangyueying', 'ram'],
  ['zhouyu', 'ship'], ['zhugeliang', 'ram'], ['zhugeliang', 'catapult'],
] as const) {
  const leader = { ...generals[id], rank: 'xiaowei' as const };
  assert.equal(deploymentCap(leader, weapon), 9600, id);
  assert.equal(deploymentCap(leader, 'supply'), 8000);
  assert.equal(deploymentCap({ ...leader, rank: 'common' }, weapon), 0);
}
const leader = generals.machao;
Object.assign(leader, { rank: 'duwei', faction: 'cao', cityId: 'xuchang', debutYear: state.game.year });
assert.equal(deploymentCap(leader, 'horse'), 6000);
assert.equal(deploymentCap(leader, 'spear'), 5000);
assert.doesNotMatch(aptitudeHTML(leader), /\+20%/);
leader.rank = 'grand';
const city = cities.xuchang;
city.mix = { inf: 10000, cav: 11000, arc: 0, nav: 0 };
city.garrison = 21000;
const command = { type: 'deploy' as const, cityId: city.id, officers: [leader.id], weapon: 'horse' as const,
  troops: 9600, food: 600, at: deployTiles(state, city.id, 'horse')[0] };
assert.equal(suggestDeployment(state, city.id)?.troops, 3600);
assert.match(commandError(state, { ...command, troops: 9601 })!, /9600/);
assert.match(commandError(state, { ...command, weapon: 'spear' })!, /8000/);
assert.ok(commandError(state, { ...command, officers: ['caoren', leader.id] }));
assert.ok(commandError(state, { ...command, food: 287 }));
const result = applyCommand(state, command);
assert.ok(result.ok, result.message);
assert.equal(result.state.game.cities.xuchang.mix.cav, 1400);
const loaded = deserialize(serialize(result.state));
const army = Object.values(loaded.armies)[0];
assert.equal(army.troops, 9600);
army.weapon = 'spear';
assert.throws(() => deserialize(serialize(loaded)), /部队数值无效/);
city.mix.cav = 9599;
city.garrison = 19599;
assert.ok(commandError(state, command));
console.log('六类 S 级适性、出征边界、兵源扣减与满编存档验证通过');
