import assert from 'node:assert/strict';
import { createNewGame } from '../src/core/engine';
import { cityBounds, crossesBounds, landRoutePoints, pointAlongRoute, roadPath, selectionLinkPoints } from '../src/ui/map-routes';

import { layoutMapCities } from '../src/ui/map-layout';
const originals = Object.values(createNewGame().cities);
const snapshot = JSON.stringify(originals);
const cities = layoutMapCities(originals);
assert.equal(JSON.stringify(originals), snapshot, '显示避让不修改原始城址');
assert.deepEqual(cities, layoutMapCities([...originals].reverse()), '布局不受输入顺序影响');
for (let i = 0; i < cities.length; i++) for (let j = i + 1; j < cities.length; j++) {
  const a = cityBounds(cities[i], 11.9), b = cityBounds(cities[j], 11.9);
  assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
    `${cities[i].name}与${cities[j].name}建筑间距不足`);
}
console.log(`通过：${cities.length} 处据点两两留足间距，布局稳定且不改变城址数据`);
let count = 0;
for (const a of cities) for (const id of a.neighbors) {
  if (a.water.includes(id) || a.id > id) continue;
  const b = cities.find(c => c.id === id)!;
  const points = landRoutePoints(a, b, cities);
  assert.ok(points.length >= 2, `${a.name}→${b.name}道路不能缺失`);
  assert.deepEqual(points, landRoutePoints(b, a, cities).reverse(), '往返路线一致');
  assert.ok(!/NaN|Infinity/.test(roadPath(points)), '路径坐标有效');
  assert.deepEqual(points[0], { x: a.x, y: a.y }, '道路起点接到城门');
  assert.deepEqual(points.at(-1), { x: b.x, y: b.y }, '道路终点接到城门');
  for (let i = 1; i < points.length; i++) for (const city of cities) {
    if ((i === 1 && city.id === a.id) || (i === points.length - 1 && city.id === b.id)) continue;
    assert.ok(!crossesBounds(points[i - 1], points[i], cityBounds(city, 3)), `${a.name}→${b.name}穿过${city.name}`);
  }
  const shown = selectionLinkPoints(a, b, cities);
  assert.deepEqual(shown, points, '选中路线与底图道路一致');
  const straight = Math.hypot(b.x - a.x, b.y - a.y);
  const reach = Math.max(...shown.map((p) => Math.hypot(p.x - a.x, p.y - a.y)));
  assert.ok(reach > straight - 72, `${a.name}→${b.name}路线没有伸到邻城`);
  assert.ok(pointAlongRoute(shown, 0.62), `${a.name}→${b.name}缺少箭镞位置`);
  count++;
}
console.log(`通过：${count} 条陆路完整、双向一致、避让全部建筑，选中路线贴到城标`);

// 开阔路段应按目标方向直接连接，不能先从城南出口折返
for (const [dx, dy] of [[300, 0], [-300, 0], [0, 300], [0, -300], [300, -300]]) {
  const a = { ...cities[0], id: 'a', x: 500, y: 500 };
  const b = { ...cities[0], id: 'b', x: 500 + dx, y: 500 + dy };
  const points = landRoutePoints(a, b, [a, b]);
  const length = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0);
  assert.ok(Math.abs(length - Math.hypot(dx, dy)) < .01, '无遮挡道路不得折返或多绕路');
}
console.log('通过：东西南北及斜向开阔道路均无折返');

// 单个建筑挡在中间时应提前绕行，并对最终曲线采样逐段检查净距
const start = { ...cities[0], id: 'curve-a', x: 300, y: 300 };
const finish = { ...cities[0], id: 'curve-b', x: 300, y: 950 };
const obstacle = { ...cities[0], id: 'curve-c', x: 300, y: 650 };
const curved = landRoutePoints(start, finish, [start, finish, obstacle]);
assert.ok(curved.length > 12, '绕行应产生连续弧线采样');
for (let i = 1; i < curved.length; i++) {
  assert.ok(!crossesBounds(curved[i - 1], curved[i], cityBounds(obstacle, 3)), '最终弧线不得切入建筑');
}
assert.deepEqual(curved, landRoutePoints(start, finish, [obstacle, finish, start]), '绕行不受据点输入顺序影响');
console.log('通过：绕行曲线连续且不切入建筑');
