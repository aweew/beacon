import assert from 'node:assert/strict';
import { createTacticalGame, deployTiles, migrateLegacyRoutes } from '../src/core/tactical/world';
import { deserialize, serialize } from '../src/core/tactical/state';
import { routeTileKeys } from '../src/core/tactical/routes';
import { hexKey, terrainCost } from '../src/core/tactical/grid';
import { applyCommand } from '../src/core/tactical/commands';

for (const scenario of ['classic', 'heroes'] as const) for (const layout of ['original', 'jiangling', 'jianghuai', 'jianghuai-direct', 'changsha', 'regional'] as const) {
  const expected = createTacticalGame(42, scenario);
  const city = expected.game.cities.xuchang;
  const officer = Object.values(expected.game.generals).find(g => g.cityId === city.id && g.faction === city.owner && !g.acted)!;
  const deployed = applyCommand(expected, {
    type: 'deploy', cityId: city.id, officers: [officer.id], troops: 1000, food: 60,
    weapon: 'spear', at: deployTiles(expected, city.id, 'spear')[0],
  });
  assert.ok(deployed.ok, deployed.message);
  const legacy = deployed.state;
  const before = { turn: legacy.turn, rng: legacy.game.rng.snapshot(), cities: legacy.cityHex, resources: Object.values(legacy.game.cities).map(c => [c.id, c.owner, c.gold, c.food, c.garrison]) };
  const oldEdges = layout === 'regional' ? [['guiyang', 'longbian'], ['zhuoxian', 'xiangping'], ['changan', 'hangu'], ['luoyang', 'wuguan'], ['wuguan', 'wancheng'], ['jingxing', 'luoyang']] : layout === 'changsha' ? [['changsha', 'chaisang']] : layout === 'original'
    ? [['jiangxia', 'gongan'], ['changan', 'tianshui'], ['gongan', 'changsha']]
    : layout === 'jiangling' ? [['jiangling', 'gongan']] : layout === 'jianghuai' ? [['hefei', 'jianye'], ['lujiang', 'jianye'], ['shouchun', 'hefei'], ['sanjiangkou', 'jingkou']]
      : [['chaisang', 'jingkou'], ['shouchun', 'hefei'], ['sanjiangkou', 'jingkou']];
  const addedEdges = layout === 'regional' ? [['lingling', 'guiyang'], ['weixian', 'longbian'], ['jixian', 'xiangping'], ['hongnong', 'hangu'], ['hongnong', 'wuguan'], ['wuguan', 'xinye'], ['hangu', 'jingxing']] : layout === 'changsha' ? [['changsha', 'sanjiangkou']] : layout === 'original'
    ? [['jiangzhou', 'gongan'], ['chencang', 'tianshui'], ['gongan', 'wuling']]
    : layout === 'jiangling' ? [['jiangzhou', 'gongan']] : layout === 'jianghuai' ? [['hefei', 'jingkou'], ['jingkou', 'jianye'], ['chaisang', 'hefei'], ['lujiang', 'hefei']]
      : [['chaisang', 'hefei'], ['lujiang', 'hefei']];
  for (const [from, to] of addedEdges) {
    legacy.game.cities[from].neighbors = legacy.game.cities[from].neighbors.filter(id => id !== to);
    legacy.game.cities[to].neighbors = legacy.game.cities[to].neighbors.filter(id => id !== from);
  }
  for (const [from, to] of oldEdges) {
    legacy.game.cities[from].neighbors.push(to);
    legacy.game.cities[to].neighbors.push(from);
  }
  if (layout.startsWith('jianghuai')) {
    legacy.game.cities.sanjiangkou.water = ['jingkou'];
    legacy.game.cities.jingkou.water = ['sanjiangkou'];
    for (const key of routeTileKeys(legacy.cityHex.sanjiangkou, legacy.cityHex.jingkou)) {
      const tile = legacy.tiles[key];
      if (!tile.cityId) tile.ground = 'water';
    }
  }
  for (const tile of Object.values(legacy.tiles)) {
    delete tile.road;
    delete tile.bridge;
    if (tile.cityId) tile.road = true;
  }
  for (const city of Object.values(legacy.game.cities)) {
    for (const id of city.neighbors) {
      for (const key of routeTileKeys(legacy.cityHex[city.id], legacy.cityHex[id])) {
        const tile = legacy.tiles[key];
        tile.road = true;
        if (tile.ground === 'water' && !tile.cityId) tile.bridge = true;
      }
    }
  }
  const obsolete = Object.values(legacy.tiles).filter(t => t.road && !expected.tiles[hexKey(t)].road && !t.cityId);
  assert.ok(obsolete.length > 0, '测试包含需要清除的旧道路');
  const bridge = obsolete.find(t => t.bridge);
  if (layout === 'original') assert.ok(bridge, '原始道路测试包含撤除的桥格');
  const armyTile = bridge ?? obsolete[0];
  const facilityTile = bridge ?? obsolete.find(t => hexKey(t) !== hexKey(armyTile) && t.ground !== 'water')!;
  assert.ok(facilityTile, '测试包含设施落点');
  const army = Object.values(legacy.armies)[0];
  Object.assign(army, { q: armyTile.q, r: armyTile.r });
  const stats = { troops: army.troops, food: army.food, officers: army.officers };
  legacy.facilities['facility-2'] = { id: 'facility-2', q: facilityTile.q, r: facilityTile.r, kind: 'tower', faction: army.faction, hp: 800, progress: 2, food: 0 };
  legacy.nextId = 3;
  const restored = deserialize(serialize(legacy));
  for (const city of Object.values(expected.game.cities)) {
    assert.deepEqual([...restored.game.cities[city.id].neighbors].sort(), [...city.neighbors].sort(), `${city.name} 旧档分段路线与新局一致`);
  }
  for (const city of Object.values(expected.game.cities)) {
    assert.deepEqual(restored.game.cities[city.id].water, city.water, '旧水路邻接同步');
  }
  if (layout.startsWith('jianghuai')) {
    for (const key of routeTileKeys(legacy.cityHex.sanjiangkou, legacy.cityHex.jingkou)) {
      assert.equal(restored.tiles[key].ground, expected.tiles[key].ground, '撤销人工水格并保留天然河道');
    }
  }
  for (const tile of obsolete) {
    assert.ok(!restored.tiles[hexKey(tile)].road, '移除旧路地格加速');
    assert.ok(!restored.tiles[hexKey(tile)].bridge, '移除旧路桥格');
  }
  for (const tile of Object.values(expected.tiles).filter(t => t.road)) assert.ok(restored.tiles[hexKey(tile)].road, '保留及新增道路完整');
  const moved = restored.armies[army.id], facility = restored.facilities['facility-2'];
  assert.ok(Number.isFinite(terrainCost(restored.tiles[hexKey(moved)], moved)), '撤桥后部队仍可通行');
  assert.notEqual(restored.tiles[hexKey(facility)].ground, 'water', '设施安置在陆地');
  assert.notEqual(hexKey(moved), hexKey(facility), '安置不重叠');
  if (!bridge) {
    assert.equal(hexKey(moved), hexKey(armyTile), '撤除普通道路时保留部队位置');
    assert.equal(hexKey(facility), hexKey(facilityTile), '撤除普通道路时保留设施位置');
  }
  assert.deepEqual({ troops: moved.troops, food: moved.food, officers: moved.officers }, stats);
  assert.deepEqual({ turn: restored.turn, rng: restored.game.rng.snapshot(), cities: restored.cityHex, resources: Object.values(restored.game.cities).map(c => [c.id, c.owner, c.gold, c.food, c.garrison]) }, before);
  assert.equal(serialize(deserialize(serialize(restored))), serialize(restored), '重复读档不再次迁移');
  console.log(`${scenario}/${layout}: 旧路线迁移、道路同步、撤桥安置、战局守恒和重复读档通过`);
}

// 舟师原本停在旧捷径的人工水格上，撤销水格后必须安置回可通行水域
{
  const state = createTacticalGame(42);
  const keys = [...routeTileKeys(state.cityHex.sanjiangkou, state.cityHex.jingkou)];
  const start = keys.map(key => state.tiles[key]).find(tile => !tile.cityId && tile.ground !== 'water')!;
  state.armies.ship = { id: 'ship', q: start.q, r: start.r, faction: 'cao', officers: [], troops: 1000,
    food: 60, weapon: 'ship', home: 'xuchang', mp: 4, energy: 100, morale: 80, hungry: 0,
    disrupted: 0, immunity: 0, routed: 0, ap: true, counter: false };
  for (const [a, b] of [['sanjiangkou', 'jingkou'], ['jingkou', 'sanjiangkou']]) {
    state.game.cities[a].neighbors.push(b);
    state.game.cities[a].water.push(b);
  }
  for (const key of keys) {
    const tile = state.tiles[key];
    if (!tile.cityId) { tile.ground = 'water'; tile.road = true; tile.bridge = true; }
  }
  migrateLegacyRoutes(state);
  const ship = state.armies.ship;
  assert.notEqual(hexKey(ship), hexKey(start), '舟师离开已撤销人工水格');
  assert.ok(Number.isFinite(terrainCost(state.tiles[hexKey(ship)], ship)), '舟师安置在可通行地格');
  assert.equal(ship.troops, 1000);
  assert.equal(ship.food, 60);
  console.log('撤销水路后舟师安置与兵粮保留通过');
}
