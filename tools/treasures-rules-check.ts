import assert from 'node:assert/strict';
import { createTacticalGame } from '../src/core/tactical/world';
import { armyMp, armyRange } from '../src/core/tactical/combat';
import { hasWadeTreasure, marchGrades } from '../src/core/tactical/aptitude';
import { aptitudesOf } from '../src/core/general-profile';
import { WEAPONS, type Army, type TacticalState } from '../src/core/tactical/types';

let checks = 0;
const check = (name: string, run: () => void) => { run(); checks++; console.log(`ok - ${name}`); };

const base = createTacticalGame(42);
/** 佩宝只影响读取路径，构造最小 TacticalState/Army 即可断言规则函数 */
const stateOf = (): TacticalState => ({ game: base.game, realm: base.realm } as TacticalState);
const armyOf = (gid: string, weapon: Army['weapon']): Army => ({ weapon, officers: [gid] } as Army);
const hold = (defId: string, gid: string): void => { base.game.treasures[defId].holder = { type: 'held', generalId: gid }; };
const stash = (defId: string): void => { base.game.treasures[defId].holder = { type: 'hidden', cityId: 'luoyang' }; };

const gid = Object.values(base.game.generals).find(g => g.faction === base.game.playerFaction && !g.captive)!.id;

check('配表校验：新增名马与弓全部埋藏有地', () => {
  for (const id of ['dilu', 'jueying', 'zhuanghuangfeidian', 'hanxue', 'yangyouji', 'zhugeliannu', 'baodiao']) {
    assert.ok(base.game.treasures[id], `${id} 应在配表中`);
  }
});

check('名马随军：先加移动再按兵种封顶，冬季折减总额', () => {
  stash('redhare');
  const s = stateOf();
  s.game.month = 3;
  const bowBase = armyMp(s, base.game.playerFaction, 'bow', [gid]);
  const horseBase = armyMp(s, base.game.playerFaction, 'horse', [gid]);
  hold('redhare', gid);
  assert.equal(armyMp(s, base.game.playerFaction, 'bow', [gid]), bowBase + 2, '赤兔移动+2');
  assert.equal(armyMp(s, base.game.playerFaction, 'horse', [gid]), horseBase + 2, '骑兵基础移动之上仍可获得名马加成');
  s.game.month = 1;
  assert.equal(armyMp(s, base.game.playerFaction, 'horse', [gid]), Math.floor((horseBase + 2) * .85), '冬季对含名马的总预算折减');
  s.game.month = 3;
  stash('redhare');
});

check('良弓随军：弩兵射程 +N，其余兵种射程不变', () => {
  const s = stateOf();
  assert.equal(armyRange(s, armyOf(gid, 'bow')), WEAPONS.bow.max);
  hold('zhugeliannu', gid);
  assert.equal(armyRange(s, armyOf(gid, 'bow')), WEAPONS.bow.max + 1, '诸葛连弩射程+1');
  assert.equal(armyRange(s, armyOf(gid, 'spear')), WEAPONS.spear.max, '枪兵不受弓射程影响');
  stash('zhugeliannu');
});

check('的卢涉水：随军佩之者水军适性至少为 A', () => {
  const s = stateOf();
  const landGid = Object.values(base.game.generals)
    .find(g => g.faction === base.game.playerFaction && !g.captive && !['S', 'A'].includes(aptitudesOf(g).ship))!.id;
  const a = armyOf(landGid, 'spear');
  const before = marchGrades(s, a);
  assert.notEqual(before.water, 'A', '未佩宝时陆军水军适性应低于 A');
  assert.equal(hasWadeTreasure(s, a), false);
  hold('dilu', landGid);
  assert.equal(marchGrades(s, a).water, 'A', '的卢使水军适性提升至 A');
  assert.equal(hasWadeTreasure(s, a), true);
  stash('dilu');
});

console.log(`treasures-rules-check: ${checks} 项通过`);
