import type { City } from '../core/types';
import { cityBounds } from './map-routes';

/** 仅调整舆图显示坐标：保持原始城址数据，密集据点按原有方位让出建筑间距 */
export const layoutMapCities = (source: City[]): City[] => {
  const cities = source.map(city => ({ ...city })).sort((a, b) => a.id.localeCompare(b.id));
  const origins = new Map(source.map(city => [city.id, city]));
  for (let step = 0; step < 160; step++) {
    let moved = false;
    for (let i = 0; i < cities.length; i++) for (let j = i + 1; j < cities.length; j++) {
      const a = cities[i], b = cities[j];
      const ab = cityBounds(a, 12), bb = cityBounds(b, 12);
      const overlapX = Math.min(ab.right, bb.right) - Math.max(ab.left, bb.left);
      const overlapY = Math.min(ab.bottom, bb.bottom) - Math.max(ab.top, bb.top);
      if (overlapX <= .01 || overlapY <= .01) continue;
      const originalA = origins.get(a.id)!, originalB = origins.get(b.id)!;
      // 按原始东西/南北主方向分离，避免相邻城池交换方位
      const horizontal = Math.abs(originalB.x - originalA.x) / 100 >= Math.abs(originalB.y - originalA.y) / 120;
      const axis = horizontal ? 'x' : 'y';
      const direction = Math.sign(originalB[axis] - originalA[axis]) || 1;
      const shift = ((horizontal ? overlapX : overlapY) + .1) / 2;
      a[axis] -= direction * shift;
      b[axis] += direction * shift;
      moved = true;
    }
    if (!moved) break;
  }
  return cities;
};
