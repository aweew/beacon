import assert from 'node:assert/strict';
import { SPECIAL_CHARACTERS } from '../src/core/special-characters';
import { HERO_GENERALS } from '../src/core/hero-catalog';
import { createTacticalGame, suggestDeployment } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { cloneState, deserialize, serialize } from '../src/core/tactical/state';
import { birthCityOf } from '../src/core/general-origins';
import { apMax } from '../src/core/tactical/tech';

const base = createTacticalGame(42);

// 模拟旧档中已登用及仍在野的特殊人物，读档不得删除或改变状态
const legacySpecial = JSON.parse(serialize(base));
for (const [index, id] of Object.keys(SPECIAL_CHARACTERS).entries()) {
  const seed = HERO_GENERALS.find(g => g.id === id)!;
  legacySpecial.game.generals[id] = {
    ...legacySpecial.game.generals.caocao, ...seed, id,
    faction: index % 2 === 0 ? 'cao' : null,
    cityId: index % 2 === 0 ? 'chenliu' : null,
    rank: index % 2 === 0 ? legacySpecial.game.generals.caocao.rank : 'common',
    birthCityId: birthCityOf(id, base.game.scenario),
  };
}
const restoredSpecial = deserialize(JSON.stringify(legacySpecial));
for (const id of Object.keys(SPECIAL_CHARACTERS)) {
  assert.deepEqual(restoredSpecial.game.generals[id], legacySpecial.game.generals[id], `${id}旧档资料、官职及归属完整保留`);
}

const treasureBase = JSON.parse(serialize(base));
const treasureId = Object.keys(treasureBase.game.treasures)[0];
for (const treasure of [
  null,
  { defId: treasureId, holder: null },
  { defId: 'missing-treasure', holder: { type: 'hidden', cityId: 'xuchang' } },
  { defId: 'toString', holder: { type: 'hidden', cityId: 'xuchang' } },
  { defId: treasureId, holder: { type: 'unknown' } },
  { defId: treasureId, holder: { type: 'hidden', cityId: 'missing-city' } },
  { defId: treasureId, holder: { type: 'stash', factionId: 'missing-faction' } },
  { defId: treasureId, holder: { type: 'held', generalId: 'missing-general' } },
  ...['hidden', 'stash', 'held'].map(type => ({ defId: treasureId, holder: { type } })),
  ...['toString', '__proto__', ['xuchang']].map(cityId => ({ defId: treasureId, holder: { type: 'hidden', cityId } })),
]) {
  treasureBase.game.treasures[treasureId] = treasure;
  assert.throws(() => deserialize(JSON.stringify(treasureBase)), /宝物/, '非法宝物及归属必须在读档时拒绝，避免打开情报或计算属性时崩溃');
}
for (const holder of [
  { type: 'hidden', cityId: 'xuchang' },
  { type: 'stash', factionId: base.game.playerFaction },
  { type: 'held', generalId: 'caocao' },
]) {
  treasureBase.game.treasures[treasureId] = { defId: treasureId, holder };
  assert.deepEqual(deserialize(JSON.stringify(treasureBase)).game.treasures[treasureId].holder, holder, '三种合法宝物归属正常往返');
}
const renamedTreasure = JSON.parse(serialize(base));
renamedTreasure.game.treasures.alias = renamedTreasure.game.treasures[treasureId];
delete renamedTreasure.game.treasures[treasureId];
assert.throws(() => deserialize(JSON.stringify(renamedTreasure)), /宝物/, '宝物字典键必须与配表编号一致');
const duplicateEquipment = JSON.parse(serialize(base));
for (const id of Object.keys(duplicateEquipment.game.treasures).slice(0, 2)) duplicateEquipment.game.treasures[id].holder = { type: 'held', generalId: 'caocao' };
assert.throws(() => deserialize(JSON.stringify(duplicateEquipment)), /宝物/, '一名武将不能同时佩戴两件宝物');

for (const field of ['commerce', 'agriculture', 'population', 'morale']) {
  for (const value of [null, '50', -1, .5, undefined]) {
    const corrupt = JSON.parse(serialize(base));
    corrupt.game.cities.xuchang[field] = value;
    assert.throws(() => deserialize(JSON.stringify(corrupt)), /城池/, `拒绝城市 ${field} 的非法值`);
  }
}
const emptyEconomy = JSON.parse(serialize(base));
Object.assign(emptyEconomy.game.cities.xuchang, { commerce: 0, agriculture: 0, population: 0, morale: 0 });
assert.equal(deserialize(JSON.stringify(emptyEconomy)).game.cities.xuchang.population, 0, '合法零人口和零经济值不误拒绝');

for (const queue of [
  { aiArmyIds: ['gone'], aiIndex: 2 },
  { aiArmyIds: ['gone', 'gone'], aiIndex: 0 },
  { aiArmyIds: [''], aiIndex: 0 },
]) {
  const corrupt = JSON.parse(serialize(base));
  Object.assign(corrupt, queue, { phase: 'ai', aiPrepared: true });
  assert.throws(() => deserialize(JSON.stringify(corrupt)), /AI队列/, '拒绝越界进度、重复或空部队编号');
}
for (const aiIndex of [0, 1]) {
  const valid = JSON.parse(serialize(base));
  Object.assign(valid, { phase: 'ai', aiPrepared: true, aiArmyIds: ['gone'], aiIndex });
  assert.equal(deserialize(JSON.stringify(valid)).aiIndex, aiIndex, '已经撤离或被消灭的队列成员仍可恢复，队尾允许等待月末结算');
}

for (const winner of [true, false, 1, '', 'unknown-faction', 'toString', '__proto__', {}, [], undefined]) {
  const corrupt = JSON.parse(serialize(base));
  corrupt.game.winner = winner;
  assert.throws(() => deserialize(JSON.stringify(corrupt)), /胜负/, '非法胜负标记不能使战局误结束或伪装未结束');
}
for (const winner of [null, 'none', ...Object.keys(base.game.factions)]) {
  const valid = JSON.parse(serialize(base));
  valid.game.winner = winner;
  assert.equal(deserialize(JSON.stringify(valid)).game.winner, winner, '进行中、战败和合法势力胜利状态原样恢复');
}

for (const field of ['prestige', 'turnCount', ...Object.keys(base.game.stats)]) {
  for (const invalid of [null, '1', -1, .5, Number.MAX_SAFE_INTEGER + 1, undefined]) {
    const corrupt = JSON.parse(serialize(base));
    const target = field === 'prestige' || field === 'turnCount' ? corrupt.game : corrupt.game.stats;
    target[field] = invalid;
    assert.throws(() => deserialize(JSON.stringify(corrupt)), /威望|统计|回合/, `拒绝 ${field} 的非法数值 ${invalid}`);
  }
}
const progression = JSON.parse(serialize(base));
progression.game.prestige = 125;
progression.game.turnCount = 8;
for (const field of Object.keys(progression.game.stats)) progression.game.stats[field] = 3;
const restoredProgression = deserialize(JSON.stringify(progression));
assert.equal(restoredProgression.game.prestige, 125);
assert.equal(restoredProgression.game.turnCount, 8);
assert.deepEqual(restoredProgression.game.stats, progression.game.stats, '合法统计原样恢复');

for (const version of [4, 5]) {
  const legacy = JSON.parse(serialize(base));
  legacy.version = version;
  delete legacy.realm;
  const restored = deserialize(JSON.stringify(legacy));
  assert.equal(restored.realm.ap, apMax(restored), `v${version} 无政令旧档应按疆域补满行动力`);
  assert.deepEqual(restored.realm.techs, []);
  assert.equal(restored.realm.skill, 0);
  assert.equal(restored.game.rng.snapshot(), base.game.rng.snapshot());
}

for (const ap of [0, 2]) {
  const current = JSON.parse(serialize(base));
  current.realm = { ap, skill: 37, techs: ['tuntian'] };
  assert.deepEqual(deserialize(JSON.stringify(current)).realm, current.realm, '已有政令进度不得被读档回满');
}

const invalid = JSON.parse(serialize(base));
invalid.realm = null;
assert.throws(() => deserialize(JSON.stringify(invalid)), /政令数据无效/, '损坏政令不能当成旧档补齐');

const raw = serialize(base);
for (const [field, value] of [['road', 'false'], ['bridge', 1], ['base', 'unknown']] as const) {
  const invalidMap = JSON.parse(raw);
  invalidMap.tiles['0,0'][field] = value;
  assert.throws(() => deserialize(JSON.stringify(invalidMap)), /地图地格无效/, `${field} 非法值必须在导入时被拒绝`);
}

const duplicateCity = JSON.parse(raw);
duplicateCity.tiles['0,0'].cityId = 'xuchang';
assert.throws(() => deserialize(JSON.stringify(duplicateCity)), /地图城市引用无效/, '同一城池不能有两个地格入口');

for (const at of [{ q: base.width, r: 0 }, { q: 0, r: base.height }, { q: -1, r: 0 }]) {
  const outside = JSON.parse(raw);
  outside.tiles[`${at.q},${at.r}`] = { ...at, ground: 'plain' };
  assert.throws(() => deserialize(JSON.stringify(outside)), /地图地格无效/, '地图边界以偏移列坐标判定');
}
assert.ok(Object.values(deserialize(raw).tiles).some(tile => tile.q < 0), '合法的负轴坐标不能误判为越界');

const cloned = cloneState(base);
assert.deepEqual(JSON.parse(serialize(cloned)), JSON.parse(raw), '事务副本必须保留全部战局值');
cloned.tiles['0,0'].ground = 'mountain';
delete cloned.tiles['1,0'];
cloned.game.cities.xuchang.mix.inf++;
cloned.realm.techs.push('tuntian');
cloned.messages.push('副本事件');
cloned.cityHex.xuchang.q++;
cloned.game.rng.next();
assert.equal(serialize(base), raw, '地格、兵源、科技、日志、城址和随机流的副本修改不得污染原局');

const suggestion = suggestDeployment(base, 'xuchang')!;
const deployed = applyCommand(base, { type: 'deploy', cityId: 'xuchang', officers: [suggestion.officer.id], weapon: suggestion.weapon, troops: 1000, food: 100, at: suggestion.at });
assert.ok(deployed.ok, deployed.message);
assert.equal(serialize(deserialize(serialize(deployed.state))), serialize(deployed.state), '正常编号完整往返');
for (const kind of ['army', 'facility'] as const) {
  for (const number of [base.nextId, base.nextId + 5]) {
    const invalidIds = JSON.parse(serialize(deployed.state));
    invalidIds.nextId = base.nextId;
    if (kind === 'army') {
      const army = Object.values(invalidIds.armies)[0] as { id: string };
      invalidIds.armies = { [`army-${number}`]: { ...army, id: `army-${number}` } };
    } else {
      invalidIds.armies = {};
      const id = `facility-${number}`;
      invalidIds.facilities[id] = { id, faction: base.game.playerFaction, kind: 'depot', q: 0, r: 0, hp: 600, progress: 2, food: 0 };
    }
    assert.throws(() => deserialize(JSON.stringify(invalidIds)), /编号/, '拒绝当前或后续编号覆盖已有对象的存档');
    invalidIds.nextId = number + 1;
    assert.equal(deserialize(JSON.stringify(invalidIds)).nextId, number + 1, '计数器超过全部已有对象时正常读取');
  }
}
const exhausted = JSON.parse(raw);
exhausted.nextId = Number.MAX_SAFE_INTEGER;
assert.throws(() => deserialize(JSON.stringify(exhausted)), /编号/, '拒绝下次分配即溢出的计数器');

const facilityState = JSON.parse(serialize(deployed.state));
const standingArmy = Object.values(facilityState.armies)[0] as { q: number; r: number; faction: string };
facilityState.facilities.first = { id: 'first', faction: standingArmy.faction, kind: 'depot', q: standingArmy.q, r: standingArmy.r, hp: 600, progress: 2, food: 100 };
assert.equal(Object.keys(deserialize(JSON.stringify(facilityState)).facilities).length, 1, '部队与设施允许同格，不能混用部队占位校验');
facilityState.facilities.second = { ...facilityState.facilities.first, id: 'second' };
assert.throws(() => deserialize(JSON.stringify(facilityState)), /设施/, '同格重复设施会产生重复补给或防御，必须拒绝');
facilityState.facilities.second.q++;
assert.equal(Object.keys(deserialize(JSON.stringify(facilityState)).facilities).length, 2, '不同格设施正常恢复');

// 设施工期版本独立于地图版本，旧档已完工箭楼不重新施工
for (const progress of [0, 1, 2]) {
  const legacy = JSON.parse(serialize(deployed.state));
  delete legacy.facilityVersion;
  legacy.facilities.watch = { id: 'watch', faction: standingArmy.faction, kind: 'tower', q: standingArmy.q, r: standingArmy.r, hp: 500, progress, food: 0 };
  const restored = deserialize(JSON.stringify(legacy));
  assert.equal(restored.facilityVersion, 1);
  assert.equal(restored.facilities.watch.progress, progress === 2 ? 3 : progress);
  assert.equal(restored.facilities.watch.hp, 500, '迁移不修复受损耐久');
  assert.equal(deserialize(serialize(restored)).facilities.watch.progress, restored.facilities.watch.progress, '重复读档不增加工期');
}
const currentFacility = JSON.parse(serialize(deployed.state));
currentFacility.facilities.watch = { id: 'watch', faction: standingArmy.faction, kind: 'tower', q: standingArmy.q, r: standingArmy.r, hp: 500, progress: 2, food: 0 };
assert.equal(deserialize(JSON.stringify(currentFacility)).facilities.watch.progress, 2, '新档施工2月箭楼仍需1月');
currentFacility.facilities.watch.progress = 4;
assert.throws(() => deserialize(JSON.stringify(currentFacility)), /设施无效/);
currentFacility.facilities.watch.progress = 2;
currentFacility.facilityVersion = 2;
assert.throws(() => deserialize(JSON.stringify(currentFacility)), /设施版本无效/);

for (const objectType of ['army', 'facility', 'fire', 'city'] as const) for (const axis of ['q', 'r'] as const) {
  const invalid = JSON.parse(serialize(deployed.state));
  const army = Object.values(invalid.armies)[0] as { q: number; r: number; faction: string };
  invalid.facilities.first = { id: 'first', faction: army.faction, kind: 'depot', q: army.q, r: army.r, hp: 600, progress: 2, food: 100 };
  const key = `${army.q},${army.r}`;
  invalid.fires[key] = { q: army.q, r: army.r, expires: invalid.turn + 2 };
  const target = objectType === 'army' ? army : objectType === 'facility' ? invalid.facilities.first : objectType === 'fire' ? invalid.fires[key] : invalid.cityHex.xuchang;
  target[axis] = String(target[axis]) as never;
  assert.throws(() => deserialize(JSON.stringify(invalid)), /无效/, `${objectType} 的 ${axis} 字符串不能通过地图键匹配进入战局`);
}

const legacyDebut = JSON.parse(serialize(base));
legacyDebut.game.generals.zhugeliang.debutYear = 207;
legacyDebut.game.generals.zhugeliang.debutMonth = 1;
legacyDebut.game.generals.sunquan.debutYear = 200;
legacyDebut.game.generals.sunquan.debutMonth = 4;
const restoredDebut = deserialize(JSON.stringify(legacyDebut));
assert.equal(restoredDebut.game.generals.zhugeliang.debutYear, 207, '旧档保留原登场年，不套用新局节奏');
assert.deepEqual([restoredDebut.game.generals.sunquan.debutYear, restoredDebut.game.generals.sunquan.debutMonth], [200, 4], '旧档保留年内开放月份');

const legacyOrigin = JSON.parse(serialize(base));
const legacyGeneralId = Object.keys(legacyOrigin.game.generals)[0];
delete legacyOrigin.game.generals[legacyGeneralId].birthCityId;
delete legacyOrigin.game.generals[legacyGeneralId].debutMonth;
const restoredOrigin = deserialize(JSON.stringify(legacyOrigin));
assert.equal(restoredOrigin.game.generals[legacyGeneralId].birthCityId, birthCityOf(legacyGeneralId, restoredOrigin.game.scenario), '旧档缺少籍贯时按剧本补齐');
assert.equal(restoredOrigin.game.generals[legacyGeneralId].debutMonth, 1, '按年开放的旧档沿用正月');
for (const month of [0, 13, 1.5, '4', null]) {
  legacyOrigin.game.generals[legacyGeneralId].debutMonth = month;
  assert.throws(() => deserialize(JSON.stringify(legacyOrigin)), /武将数据无效/, '拒绝无效登场月');
}
const invalidOrigin = JSON.parse(serialize(base));
invalidOrigin.game.generals[legacyGeneralId].birthCityId = 'missing-city';
assert.throws(() => deserialize(JSON.stringify(invalidOrigin)), /武将数据无效/, '籍贯引用无效不能读档');

console.log('save-check: 旧档兼容、籍贯迁移、进度保留、地图校验、事务隔离及对象编号冲突校验通过');
