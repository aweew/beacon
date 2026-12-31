import assert from 'node:assert/strict';
import { SPECIAL_CHARACTERS } from '../src/core/special-characters';
import { HERO_GENERALS } from '../src/core/hero-catalog';
import { bioOf } from '../src/core/general-bios';
import { freeGenerals } from '../src/core/engine';
import { createGame } from '../src/core/data';
import { CITY_LOCATIONS, MAP_HEIGHT, MAP_WIDTH } from '../src/core/geography';

// 名单变化不能留下孤岛、悬空引用或失去全部城池的开局势力
for (const scenario of ['classic', 'heroes'] as const) {
  const game = createGame(184, scenario);
  const cities = Object.values(game.cities);
  assert.equal(new Set(cities.map(c => c.name)).size, cities.length, '不得重复设置同名据点');
  assert.deepEqual(Object.keys(CITY_LOCATIONS).sort(), Object.keys(game.cities).sort(), '城址与据点配表一致');
  const reached = new Set<string>();
  const pending = [cities[0].id];
  while (pending.length) {
    const id = pending.pop()!;
    if (reached.has(id)) continue;
    reached.add(id);
    pending.push(...game.cities[id].neighbors.filter(next => !reached.has(next)));
  }
  assert.equal(reached.size, cities.length, '所有据点均可通过路网抵达');
  for (const city of cities) {
    assert.ok(city.x >= 0 && city.x <= MAP_WIDTH && city.y >= 0 && city.y <= MAP_HEIGHT, `${city.name}城址在地图内`);
    assert.equal(new Set(city.neighbors).size, city.neighbors.length, `${city.name}无重复道路`);
    for (const id of city.neighbors) {
      assert.notEqual(id, city.id, '道路不自连');
      assert.ok(game.cities[id]?.neighbors.includes(city.id), '邻接双向且目标存在');
    }
    for (const id of city.water) {
      assert.ok(city.neighbors.includes(id) && game.cities[id]?.water.includes(city.id), '水路双向且属于路网');
    }
  }
  for (const id of Object.keys(SPECIAL_CHARACTERS)) {
    assert.equal(game.generals[id], undefined, `${id}不进入新局普通武将池`);
    assert.ok(HERO_GENERALS.some(g => g.id === id) && bioOf({ id }), `${id}人物资料仍保留`);
  }
  const generals = Object.values(game.generals);
  const unaffiliated = generals.filter(g => !g.faction);
  assert.equal(Object.keys(game.factions).length, scenario === 'heroes' ? 32 : 17);
  if (scenario === 'heroes') {
    for (const [owner, capital, second] of [['cao', 'xuchang', 'chenliu'], ['yuan', 'zhuo', 'pingyuan']]) {
      const city = game.cities[second];
      assert.equal(game.cities[capital].owner, owner);
      assert.equal(city.owner, owner);
      assert.ok(city.neighbors.includes(capital));
      assert.equal(city.garrison, 3000);
      assert.equal(Object.values(city.mix).reduce((sum, count) => sum + count, 0), city.garrison);
    }
    assert.deepEqual(cities.filter(c => c.kind === 'city' && c.owner === 'liubiao').map(c => c.id).sort(), ['xiangyang']);
    for (const [lord, city] of Object.entries({
      liuyan: 'chengdu', dengai: 'jiangzhou', zhonghui: 'zitong', menghuo: 'weixian',
      liuyou: 'jianye', yanbaihu: 'wu', liuxun: 'lujiang', huangzu: 'jiangxia',
      hejin: 'luoyang', zhangxiu: 'wancheng', liuyu: 'jixian', liubiao: 'xiangyang', liubei: 'jiangling', sunjian: 'chibi', hanxuan: 'changsha',
      zhaofan: 'guiyang', jinxuan: 'wuling', liudu: 'lingling',
    })) {
      assert.equal(game.generals[lord].cityId, city);
      assert.equal(game.cities[city].owner, game.generals[lord].faction);
    }
    assert.equal(game.generals.liuzhang.faction, 'liuyan');
    assert.equal(game.generals.liuzhang.cityId, 'chengdu');
    for (const c of cities) {
      const parent = c.mainId ?? c.linkId;
      if (parent) assert.equal(c.owner, game.cities[parent].owner);
    }
    assert.deepEqual(cities.filter(c => c.owner === 'liu').map(c => c.id), ['jiangling']);
    for (const id of ['liubei', 'zhangfei', 'sunqian', 'guanyu', 'jianyong']) assert.equal(game.generals[id].cityId, 'jiangling');
    for (const id of ['caimao', 'kuailiang']) assert.equal(game.generals[id].cityId, 'xiangyang');
    assert.equal(game.cities.xiapi.owner, 'lvbu');
    for (const id of ['lvbu', 'zhangliao', 'gaoshun', 'chengong']) {
      assert.equal(game.generals[id].cityId, 'xiapi');
    }
  } else {
    assert.equal(game.cities.jiangling.owner, 'liubiao');
    assert.equal(game.generals.liubei.cityId, 'xiaopei');
    assert.equal(game.cities.xiapi.owner, 'liu');
    assert.equal(game.generals.lvbu.faction, 'dongzhuo');
  }
  assert.ok(!game.factions.han);
  assert.deepEqual(cities.filter(c => !c.owner).map(c => c.id), scenario === 'heroes' ? [
    'nanpi', 'puyang', 'xiaopei', 'qiao', 'changan', 'chencang',
    'yiling', 'kuaiji', 'chaisang', 'langzhong', 'yongan',
  ] : []);
  for (const city of cities.filter(c => !c.owner)) {
    assert.equal(city.defense, 0);
    assert.equal(city.garrison, 0);
    assert.deepEqual(city.mix, { inf: 0, cav: 0, arc: 0, nav: 0 });
  }
  assert.ok(cities.every(c => c.owner === null || game.factions[c.owner]));
  assert.ok(generals.every(g => !g.faction || (g.cityId && game.cities[g.cityId].owner === g.faction)));
  const expectedOwners = scenario === 'heroes' ? {
    luoyang: 'hejin', hangu: 'hejin', wuguan: 'zhangxiu', jingxing: 'hejin',
  } : {
    qiao: 'yuanshu', luoyang: 'cao', changan: 'hansui', chencang: 'zhanglu',
    hongnong: 'hansui', hangu: 'cao', wuguan: 'huangjin', jingxing: 'cao',
  };
  for (const [id, owner] of Object.entries(expectedOwners)) assert.equal(game.cities[id].owner, owner, id);
  assert.equal(generals.length - unaffiliated.length, scenario === 'heroes' ? 163 : 124);
  assert.equal(freeGenerals(game).length, scenario === 'heroes' ? 150 : 70);
  for (const city of cities.filter(c => c.kind === 'city')) {
    // 不要求每城开局都有在野人才，避免为填满搜索池错配人物归属
    if (city.owner) assert.ok(generals.some(g => g.cityId === city.id && g.faction === city.owner && g.rank !== 'common'), `${city.name}有在任驻将`);
    assert.ok(unaffiliated.some(g => g.birthCityId === city.id), `${city.name}在剧本内有本地人才`);
  }
  for (const faction of Object.values(game.factions)) {
    assert.ok(generals.filter(g => g.faction === faction.id).length >= 3, `${faction.name}至少三人`);
    assert.ok(cities.some(c => c.kind === 'city' && c.owner === faction.id), `${faction.name}保有开局城池`);
  }
  for (const [city, names] of Object.entries({
    chenliu: scenario === 'heroes' ? ['夏侯渊', '曹洪', '程昱'] : ['曹操', '夏侯渊', '曹洪', '程昱'],
    xuchang: scenario === 'heroes' ? ['曹操', '夏侯惇', '曹仁', '曹纯', '乐进'] : ['夏侯惇', '曹仁', '乐进'],
    pingyuan: ['颜良', '许攸', '郭图'],
    wuwei: scenario === 'heroes' ? ['马腾', '马超', '马岱', '庞德', '马休'] : ['马腾', '庞德', '马玩'],
    tianshui: scenario === 'heroes' ? ['韩遂', '阎行', '成公英', '马玩'] : ['韩遂', '阎行', '成公英'],
  })) {
    assert.deepEqual(generals.filter(g => g.cityId === city).map(g => g.name).sort(), names.sort());
  }
  if (scenario === 'heroes') {
    assert.deepEqual(freeGenerals(game, 'jiangling').map(g => g.id).sort(), ['liaohua', 'mizhu', 'zhaoyun'], '刘备开局可搜访赵云、廖化、糜竺');
    for (const [id, city] of Object.entries({
      dengxi: 'xiangyang', gaogan: 'zhuo', zhangchao: 'xiapi', dongfu: 'chengdu', zhaowei: 'chengdu',
      maxiang: 'julu', xijian: 'langzhong', wanglang: 'kuaiji', liuba: 'chengdu', panjun: 'chibi',
      zhangmancheng: 'julu', zhaohong: 'julu', gongdu: 'julu',
    })) {
      const general = game.generals[id];
      assert.equal(general.faction, null, `${general.name}仍需搜访登用`);
      assert.ok(freeGenerals(game, city).includes(general), `${general.name}在对应势力或活动地搜访`);
    }
  }
  if (scenario === 'classic') {
    for (const [id, expected] of Object.entries({
      xunyu: [185, 'xuchang'], dianwei: [185, 'chenliu'], xuchu: [186, 'qiao'], guojia: [186, 'xuchang'],
      zhaoyun: [185, 'julu'], zhouyu: [186, 'lujiang'], zhugeliang: [187, 'xuzhou'], jiangwei: [189, 'tianshui'],
    })) {
      const g = game.generals[id];
      assert.deepEqual([g.debutYear, g.birthCityId], expected, g.name);
    }
  }
  for (const g of unaffiliated) {
    assert.equal(g.cityId, null);
    assert.equal(g.rank, 'common');
    game.year = g.debutYear - (g.debutMonth === 1 ? 1 : 0);
    game.month = g.debutMonth === 1 ? 12 : g.debutMonth - 1;
    assert.ok(!freeGenerals(game).includes(g), `${g.name}不得提前招募`);
    game.year = g.debutYear;
    game.month = g.debutMonth;
    assert.ok(freeGenerals(game, g.birthCityId).includes(g), `${g.name}登场当月可在本城搜索`);
  }
  game.month = 1;
  game.year = 184;
  for (const general of Object.values(game.generals)) {
    if (general.cityId !== null) {
      const city = game.cities[general.cityId];
      assert.ok(city, `${general.name}驻地存在`);
      if (general.faction !== null) assert.equal(city.owner, general.faction, `${general.name}驻扎本方城池`);
    }
  }
  for (const treasure of Object.values(game.treasures)) {
    if (treasure.holder.type === 'hidden') assert.ok(game.cities[treasure.holder.cityId], '宝物埋藏地存在');
  }
  console.log(`通过：${scenario}剧本 ${cities.length} 处据点连通、坐标有效、势力与驻将及宝物引用完整`);
}
