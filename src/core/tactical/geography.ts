import { COAST, type GeoPoint } from '../geography';
import type { Ground, Hex } from './types';

interface Landform { ground: Ground; outline: GeoPoint[] }

/** 地貌轮廓为中国地形的游戏化概形；小范围平原和盆地优先于外围山地 */
const LANDFORMS: Landform[] = [
  // 成都平原与四川盆地：西部开阔，东部保留低丘，不把整个四川铺成高山
  { ground: 'plain', outline: [[103.3,30],[103.5,31.3],[104.2,31.7],[105.1,31.2],[105.3,30.3],[104.5,29.5],[103.7,29.6]] },
  { ground: 'hill', outline: [[103.5,29],[103.3,30.5],[104.5,32.2],[106,32.4],[107.8,31.5],[108.2,30.3],[107,28.7],[105,28.5]] },
  // 渭河、汉中、南襄盆地与江汉—洞庭湖平原
  { ground: 'plain', outline: [[106.7,34.1],[107.2,34.8],[110.5,35.1],[110.7,34.3],[109,33.9]] },
  { ground: 'plain', outline: [[106.3,32.8],[106.5,33.3],[107.7,33.3],[108.2,32.8]] },
  { ground: 'plain', outline: [[111.8,31.5],[111.8,33.4],[112.8,33.6],[113.3,32.4],[112.7,31.4]] },
  { ground: 'plain', outline: [[111.4,28.6],[112.1,28],[113.4,28],[114.4,29.5],[114.8,30.8],[113.3,31.5],[112,31.2]] },
  // 华北—黄淮平原和长江下游；山东中部与浙闽山地另行保留
  { ground: 'hill', outline: [[116.7,36],[117.3,36.9],[119.5,37.4],[122.5,37.5],[122,36.6],[119.2,35.4],[118,35.1]] },
  { ground: 'plain', outline: [[113.5,40.2],[117.8,40.2],[119.2,38],[116.5,36.5],[116.5,35.3],[119.7,35.3],[121.3,32.5],[120.4,31.2],[118.7,31.4],[117.6,32],[115.8,32.1],[113.2,33],[113.1,35.5]] },
  { ground: 'plain', outline: [[117,30.6],[118,30.5],[119.4,30],[120.8,29.8],[121.7,30.7],[121.8,32.2],[119,32.7],[117.5,31.8]] },
  { ground: 'plain', outline: [[115.4,28.2],[116.4,28.2],[117,29.8],[116,30.2],[115.4,29.3]] },
  // 辽河平原与珠江三角洲
  { ground: 'plain', outline: [[121,40.6],[122.3,42.8],[124,42.8],[124.5,41],[123,39.8]] },
  { ground: 'plain', outline: [[112.2,22],[112.5,23.6],[114,23.7],[114.6,22.6],[113.5,21.8]] },
  // 盆地外围的川西、秦岭、大巴、巫山、云贵山地
  { ground: 'mountain', outline: [[98,26],[103.5,26],[104,28.6],[103.1,30],[103.5,32],[105.5,33.2],[105.8,34],[102.5,35.5],[98,35]] },
  { ground: 'mountain', outline: [[104.8,33.2],[105.5,34],[108.5,33.9],[111.8,33.5],[112.3,33],[110.2,32.5],[109,31.1],[108.4,29.5],[107.5,29],[107.9,31.5],[106,32.5]] },
  { ground: 'mountain', outline: [[110.3,35.3],[111.8,36],[112.5,38.5],[114.5,40.6],[115.6,40.5],[114.5,38],[113.4,36],[112.5,35.1]] },
  { ground: 'mountain', outline: [[109.5,24.7],[110.8,25.6],[113.6,25.8],[115.4,24.9],[115.2,24.2],[112,24.4]] },
  { ground: 'hill', outline: [[103,23],[106,23],[110.8,25.3],[111.3,28.8],[108,29.1],[105,28.2],[102.5,26]] },
  { ground: 'hill', outline: [[114,25],[116.6,24],[120,26],[122,29.5],[120.1,30],[118.2,30.2],[117,31.7],[115.7,31.7],[114.5,30.9],[114.7,28.5]] },
  { ground: 'hill', outline: [[109.5,25.5],[111.5,26],[114,25.7],[115.7,28],[114.5,30],[111,29.4]] },
];

/** 射线法判断经纬度是否位于地貌轮廓内
 * @param point 地理位置
 * @param outline 闭合轮廓（首尾无需重复）
 */
const contains = ([lon, lat]: GeoPoint, outline: GeoPoint[]): boolean => {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[i], [bx, by] = outline[j];
    if ((ay > lat) !== (by > lat) && lon < (bx - ax) * (lat - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
};

const SEA_OUTLINE: GeoPoint[] = [...COAST, [110.2,20], [127,20], [127,40]];

/** 地格反投影到城址使用的同一经纬范围
 * @param h 六角格
 * @param width 地图列数
 * @param height 地图行数
 */
export const tileGeo = (h: Hex, width: number, height: number): GeoPoint => [
  94 + (h.q + Math.floor(h.r / 2) - 2) / (width - 6) * 32,
  43 - (h.r - 2) / (height - 6) * 22,
];

/** 查询区域底色，不依赖据点归属、选址类型或游戏随机流
 * @param point 地理位置
 * @returns 大尺度地貌；城址另保留剧本选址，道路沿区域地貌通行
 */
export const geographicGround = (point: GeoPoint): Ground => {
  if (contains(point, SEA_OUTLINE)) return 'water';
  const region = LANDFORMS.find(form => contains(point, form.outline));
  if (region) return region.ground;
  const [lon, lat] = point;
  if (lon < 103 && lat < 36) return 'mountain';
  if (lon < 113 && lat > 34 || lat < 28) return 'hill';
  if (lat > 40 || lon > 120 && lat > 38) return 'hill';
  return 'plain';
};
