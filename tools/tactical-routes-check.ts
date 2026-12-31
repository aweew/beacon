import assert from 'node:assert/strict';
import { createTacticalGame } from '../src/core/tactical/world';
import { HEX_SIZE, hexKey, hexPixel, pixelToHex } from '../src/core/tactical/grid';
import { renderTacticalMap, type MapSelection } from '../src/ui/tactical/map';

const selection: MapSelection = { army: null, city: null, pending: null, approach: null, more: null, threat: false };

for (const scenario of ['classic', 'heroes'] as const) {
  const state = createTacticalGame(1841213, scenario);
  const cities = Object.values(state.game.cities);
  const edges = new Map<string, [string, string]>();
  for (const city of cities) {
    assert.equal(state.tiles[hexKey(state.cityHex[city.id])]?.cityId, city.id, `${city.name} 城体与路线城址一致`);
    assert.ok(city.neighbors.length + city.water.length > 0, `${city.name} 不得孤立`);
    for (const kind of ['neighbors', 'water'] as const) {
      assert.equal(new Set(city[kind]).size, city[kind].length, `${city.name} 无重复路线`);
      for (const id of city[kind]) {
        assert.notEqual(id, city.id, `${city.name} 无自连接`);
        assert.ok(state.game.cities[id]?.[kind].includes(city.id), `${city.name}—${id} 双向连接`);
        if (kind === 'neighbors') edges.set([city.id, id].sort().join('~'), [city.id, id]);
      }
    }
  }
  const visited = new Set<string>();
  const pending = [cities[0].id];
  for (const id of pending) {
    if (visited.has(id)) continue;
    visited.add(id);
    pending.push(...state.game.cities[id].neighbors.filter(next => !visited.has(next)),
      ...state.game.cities[id].water.filter(next => !visited.has(next)));
  }
  assert.equal(visited.size, cities.length, '全图据点网络连通');

  for (const [from, to] of edges.values()) {
    const a = hexPixel(state.cityHex[from]), b = hexPixel(state.cityHex[to]);
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
    for (let i = 0; i <= steps; i++) {
      const tile = state.tiles[hexKey(pixelToHex(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps))];
      assert.ok(tile?.road, `${from}—${to} 第 ${i}/${steps} 个采样点道路连续`);
      if (tile.ground === 'water' && !tile.cityId) assert.ok(tile.bridge, `${from}—${to} 跨水有桥`);
    }
  }

  for (const w of [1250, 6000]) {
    const html = renderTacticalMap(state, selection, { x: 0, y: 0, w, h: 600, level: 12 });
    const path = html.match(/<path class="tac-road"[^>]* d="([^"]*)"/)![1];
    const segments = path.match(/M[^M]+/g)!;
    assert.equal(segments.length, edges.size, '近远景均无漏线或重复线');
    for (const [from, to] of edges.values()) {
      const a = hexPixel(state.cityHex[from]), b = hexPixel(state.cityHex[to]);
      const forward = `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
      const reverse = `M${b.x.toFixed(1)} ${b.y.toFixed(1)}L${a.x.toFixed(1)} ${a.y.toFixed(1)}`;
      assert.ok(segments.includes(forward) || segments.includes(reverse), `${from}—${to} 绘制端点落在双方城址`);
    }
  }

  // 路线必须在中间城池分段，不能擦城而过直达远端。
  assert.deepEqual([...state.game.cities.wuling.neighbors].sort(), ['changsha', 'gongan', 'jiangling']);
  assert.deepEqual([...state.game.cities.gongan.neighbors].sort(), ['jiangzhou', 'wuling'], '公安连接江州、武陵，不直连江陵');
  const near: string[] = [];
  for (const city of cities) {
    const p = hexPixel(state.cityHex[city.id]);
    for (const [from, to] of edges.values()) {
      if (city.id === from || city.id === to) continue;
      const a = hexPixel(state.cityHex[from]), b = hexPixel(state.cityHex[to]);
      const dx = b.x - a.x, dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
      if (Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) < 2 * Math.sqrt(3) * HEX_SIZE) {
        near.push(`${city.name}附近：${state.game.cities[from].name}—${state.game.cities[to].name}`);
      }
    }
  }
  console.log(`${scenario}: ${cities.length} 个据点、${edges.size} 条陆路，端点、连通性与逐点道路检查通过`);
  assert.deepEqual(near, [], '直连道路不得从中间城池两格内掠过');
}
