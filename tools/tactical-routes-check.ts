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
  assert.deepEqual([...state.game.cities.chaisang.neighbors].sort(), ['hefei', 'sanjiangkou']);
  assert.deepEqual([...state.game.cities.hefei.neighbors].sort(), ['chaisang', 'jingkou', 'lujiang']);
  assert.deepEqual([...state.game.cities.jingkou.neighbors].sort(), ['hefei', 'jianye', 'lujiang']);
  assert.deepEqual(state.game.cities.sanjiangkou.water, [], '取消越过柴桑与合肥的水路捷径');
  assert.ok(!state.game.cities.shouchun.neighbors.includes('hefei'), '寿春经庐江接合肥');
  assert.ok(!state.game.cities.lujiang.neighbors.includes('jianye'), '庐江经濡须口至建业');
  assert.ok(!state.game.cities.changsha.neighbors.includes('chaisang'), '长沙不得越过三江口直连柴桑');
  assert.deepEqual([...state.game.cities.sanjiangkou.neighbors].sort(), ['chaisang', 'changsha', 'jiangxia']);
  assert.deepEqual([...state.game.cities.longbian.neighbors].sort(), ['lingling', 'weixian'], '交趾西接建宁、东接零陵');
  assert.deepEqual([...state.game.cities.guiyang.neighbors].sort(), ['changsha', 'lingling'], '桂阳经零陵接交趾');
  assert.ok(state.game.cities.weixian.neighbors.includes('longbian'), '建宁接通南部走廊');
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
      const length = Math.hypot(dx, dy);
      const before = Math.hypot(p.x - a.x, p.y - a.y), after = Math.hypot(p.x - b.x, p.y - b.y);
      // 除穿城净距外，还拦截中间有据点、分段仅增加少量路程的长捷径
      const skipsCity = Math.max(before, after) < length * .85 && before + after < length * 1.12;
      if (skipsCity || Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) < 2 * Math.sqrt(3) * HEX_SIZE) {
        near.push(`${city.name}附近：${state.game.cities[from].name}—${state.game.cities[to].name}`);
      }
    }
  }
  console.log(`${scenario}: ${cities.length} 个据点、${edges.size} 条陆路，端点、连通性与逐点道路检查通过`);
  assert.deepEqual(near, [], '直连道路不得穿城或绕过沿途据点');
}
