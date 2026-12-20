import assert from 'node:assert/strict';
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
  for (const faction of Object.values(game.factions)) {
    assert.ok(cities.some(c => c.kind === 'city' && c.owner === faction.id), `${faction.name}保有开局城池`);
  }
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
