import type { City } from '../core/types';

interface Point { x: number; y: number }
export interface MapBounds { left: number; right: number; top: number; bottom: number }

/** 建筑、旗帜及驻军文字共同占用的地图范围；城越大楼旗越高，保护范围相应加高 */
export const cityBounds = (city: City, padding = 0): MapBounds => {
  const rise = city.kind === 'city' ? Math.max(0, city.size - 4) * 10 : 0;
  return {
    left: city.x - 38 - padding, right: city.x + 38 + padding,
    top: city.y - (city.kind === 'city' ? 72 : 40) - rise - padding,
    bottom: city.y + 30 + padding,
  };
};

/** 检查线段是否进入建筑保护区；边界切线可通行 */
export const crossesBounds = (a: Point, b: Point, box: MapBounds): boolean => {
  let lo = 0, hi = 1;
  for (const [start, delta, min, max] of [
    [a.x, b.x - a.x, box.left + .01, box.right - .01],
    [a.y, b.y - a.y, box.top + .01, box.bottom - .01],
  ]) {
    if (Math.abs(delta) < .0001) { if (start <= min || start >= max) return false; }
    else {
      const t1 = (min - start) / delta, t2 = (max - start) / delta;
      lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
      if (lo > hi) return false;
    }
  }
  return hi > 0 && lo < 1;
};

/**
 * 按目标方位接入两端城池，沿其他建筑外缘寻找少折点通路
 * @param from 起点据点
 * @param to 终点据点
 * @param cities 显示布局中的全部据点
 * @returns 双向一致、接至城池的路线折点
 */
export const landRoutePoints = (from: City, to: City, cities: City[]): Point[] => {
  if (from.id > to.id) return landRoutePoints(to, from, cities).reverse();
  const dx = to.x - from.x, dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (!length) return [];
  const obstacles = cities.filter(city => city.id !== from.id && city.id !== to.id);
  if (!obstacles.some(city => crossesBounds(from, to, cityBounds(city, 12)))) {
    return findLandRoute(from, to, cities, 12);
  }
  const fromBounds = cityBounds(from, 12), toBounds = cityBounds(to, 12);
  /** 判断采样点是否处于城池出入口之外 */
  const outside = (point: Point, box: MapBounds): boolean =>
    point.x < box.left || point.x > box.right || point.y < box.top || point.y > box.bottom;
  // 先找整段平缓的弧线，避免沿矩形边界拼出横竖台阶
  for (const offset of [0, 40, -40, 80, -80, 140, -140, 220, -220, 320, -320]) {
    if (Math.abs(offset) > length * .55) continue;
    const control = { x: (from.x + to.x) / 2 - dy / length * offset,
      y: (from.y + to.y) / 2 + dx / length * offset };
    const steps = Math.max(32, Math.ceil((length + Math.abs(offset)) / 8));
    const samples = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps, u = 1 - t;
      return { x: u * u * from.x + 2 * u * t * control.x + t * t * to.x,
        y: u * u * from.y + 2 * u * t * control.y + t * t * to.y };
    });
    const first = samples.findIndex(point => outside(point, fromBounds));
    let last = samples.length - 1;
    while (last > first && !outside(samples[last], toBounds)) last--;
    if (first < 1 || last <= first) continue;
    const route = [{ x: from.x, y: from.y }, ...samples.slice(first, last + 1), { x: to.x, y: to.y }];
    const clear = route.slice(1).every((point, i) =>
      obstacles.every(city => !crossesBounds(route[i], point, cityBounds(city, 12))) &&
      (i === 0 || !crossesBounds(route[i], point, cityBounds(from, 3))) &&
      (i === route.length - 2 || !crossesBounds(route[i], point, cityBounds(to, 3))));
    if (clear) return route;
  }
  return findLandRoute(from, to, cities, 28);
};

/** 优先留出舒缓绕行空间，密集城群回退至原有净距以保证连通 */
const findLandRoute = (from: City, to: City, cities: City[], padding: number): Point[] => {
  if (from.id > to.id) return findLandRoute(to, from, cities, padding).reverse();
  const boxes = cities.map(c => cityBounds(c, c.id === from.id || c.id === to.id ? 12 : padding));
  /** 沿目标方位接出保护区，避免向北的道路先从城南折返 */
  const entrance = (city: City, target: Point): Point => {
    const box = cityBounds(city, 12);
    const dx = target.x - city.x, dy = target.y - city.y;
    const tx = dx === 0 ? Infinity : (dx > 0 ? box.right - city.x : box.left - city.x) / dx;
    const ty = dy === 0 ? Infinity : (dy > 0 ? box.bottom - city.y : box.top - city.y) / dy;
    const scale = Math.min(tx, ty);
    return { x: city.x + dx * scale, y: city.y + dy * scale };
  };
  const nodes: Point[] = [entrance(from, to), entrance(to, from)];
  for (const b of boxes) nodes.push(
    { x: b.left, y: b.top }, { x: b.right, y: b.top },
    { x: b.left, y: b.bottom }, { x: b.right, y: b.bottom },
  );
  const clear = (a: Point, b: Point): boolean => !boxes.some(box => crossesBounds(a, b, box));
  const distances = nodes.map(() => Infinity), previous = nodes.map(() => -1), visited = new Set<number>();
  distances[0] = 0;
  for (;;) {
    let current = -1;
    for (let i = 0; i < nodes.length; i++) if (!visited.has(i) && (current < 0 || distances[i] < distances[current])) current = i;
    if (current < 0 || !Number.isFinite(distances[current]) || current === 1) break;
    visited.add(current);
    for (let i = 0; i < nodes.length; i++) {
      if (visited.has(i)) continue;
      // 每增加一个转角付出少量代价，优先选择折点更少的通路
      const distance = distances[current] + Math.hypot(nodes[i].x - nodes[current].x, nodes[i].y - nodes[current].y) + 18;
      if (distance < distances[i] && clear(nodes[current], nodes[i])) { distances[i] = distance; previous[i] = current; }
    }
  }
  // 极端重叠布局不绘制穿城的虚假捷径
  if (previous[1] < 0) return padding > 12 ? findLandRoute(from, to, cities, 12) : [];
  const route: Point[] = [];
  for (let i = 1; i >= 0; i = previous[i]) route.unshift(nodes[i]);
  // 出入口朝向实际绕行点，消除先直出、再突然侧拐的小台阶
  if (route.length > 2) {
    const start = entrance(from, route[1]);
    const end = entrance(to, route[route.length - 2]);
    if (clear(start, route[1])) route[0] = start;
    if (clear(route[route.length - 2], end)) route[route.length - 1] = end;
  }
  const rounded: Point[] = [route[0]];
  for (let i = 1; i < route.length - 1; i++) {
    const a = route[i - 1], b = route[i], c = route[i + 1];
    const before = Math.hypot(b.x - a.x, b.y - a.y), after = Math.hypot(c.x - b.x, c.y - b.y);
    let radius = Math.min(100, before * .48, after * .48);
    let bend: Point[] = [b];
    // 按整段曲线检查建筑净距，狭窄处逐步收紧，开阔处提前舒缓转向
    while (radius > 1) {
      const start = { x: b.x + (a.x - b.x) * radius / before, y: b.y + (a.y - b.y) * radius / before };
      const end = { x: b.x + (c.x - b.x) * radius / after, y: b.y + (c.y - b.y) * radius / after };
      const samples = Array.from({ length: 17 }, (_, step) => {
        const t = step / 16, u = 1 - t;
        return { x: u * u * start.x + 2 * u * t * b.x + t * t * end.x,
          y: u * u * start.y + 2 * u * t * b.y + t * t * end.y };
      });
      if (samples.slice(1).every((point, j) => cities.every(city =>
        !crossesBounds(samples[j], point, cityBounds(city, 4))))) {
        bend = samples;
        break;
      }
      radius *= .65;
    }
    rounded.push(...bend);
  }
  rounded.push(route[route.length - 1]);
  return [{ x: from.x, y: from.y }, ...rounded, { x: to.x, y: to.y }];
};

/** 选中路线复用实际陆路，避免高亮与底图出现两套走向 */
export const selectionLinkPoints = (from: City, to: City, cities: City[]): Point[] =>
  landRoutePoints(from, to, cities);

/**
 * 沿路线取一点和朝向，供箭镞落在两城之间的路段上。
 * @param points 路线折点
 * @param t 0 到 1，从起点走向终点
 */
export const pointAlongRoute = (
  points: Point[],
  t: number,
): { x: number; y: number; angle: number } | null => {
  if (points.length < 2) return null;
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    lengths.push(len);
    total += len;
  }
  if (total < 8) return null;
  let remain = total * Math.min(1, Math.max(0, t));
  for (let i = 1; i < points.length; i++) {
    const len = lengths[i - 1];
    if (remain > len && i < points.length - 1) {
      remain -= len;
      continue;
    }
    const span = len || 1;
    const u = Math.min(1, remain / span);
    const a = points[i - 1];
    const b = points[i];
    return {
      x: a.x + (b.x - a.x) * u,
      y: a.y + (b.y - a.y) * u,
      angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
    };
  }
  return null;
};

/** 绘制已通过建筑净距检查的平滑采样线，底图、高亮和行军共用 */
export const roadPath = (points: Point[]): string =>
  points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
