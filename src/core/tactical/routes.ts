import type { GameState } from '../types';
import { hexKey, hexPixel, pixelToHex } from './grid';
import type { Hex } from './types';

/** 旧边及其替代路段，兼容历次道路调整前的存档 */
const ROUTE_CORRECTIONS = [
  { old: ['guiyang', 'longbian'], next: [['guiyang', 'lingling'], ['lingling', 'longbian'], ['weixian', 'longbian']] },
  { old: ['zhuoxian', 'xiangping'], next: [['zhuoxian', 'jixian'], ['jixian', 'xiangping']] },
  { old: ['changan', 'hangu'], next: [['changan', 'hongnong'], ['hongnong', 'hangu']] },
  { old: ['luoyang', 'wuguan'], next: [['luoyang', 'hongnong'], ['hongnong', 'wuguan']] },
  { old: ['wuguan', 'wancheng'], next: [['wuguan', 'xinye'], ['xinye', 'wancheng']] },
  { old: ['jingxing', 'luoyang'], next: [['luoyang', 'hangu'], ['hangu', 'jingxing']] },
  { old: ['changsha', 'chaisang'], next: [['changsha', 'sanjiangkou'], ['sanjiangkou', 'chaisang']] },
  { old: ['hefei', 'jianye'], next: [['hefei', 'jingkou'], ['jingkou', 'jianye'], ['chaisang', 'hefei']] },
  { old: ['lujiang', 'jianye'], next: [['lujiang', 'jingkou'], ['jingkou', 'jianye'], ['chaisang', 'hefei']] },
  { old: ['chaisang', 'jingkou'], next: [['chaisang', 'hefei'], ['hefei', 'jingkou']] },
  { old: ['sanjiangkou', 'jingkou'], next: [['sanjiangkou', 'chaisang'], ['chaisang', 'hefei'], ['hefei', 'jingkou']] },
  { old: ['shouchun', 'hefei'], next: [['shouchun', 'lujiang'], ['lujiang', 'hefei']] },
  { old: ['jiangxia', 'gongan'], next: [['jiangxia', 'jiangling'], ['jiangzhou', 'gongan']] },
  { old: ['jiangling', 'gongan'], next: [['jiangzhou', 'gongan']] },
  { old: ['changan', 'tianshui'], next: [['changan', 'chencang'], ['chencang', 'tianshui']] },
  { old: ['gongan', 'changsha'], next: [['gongan', 'wuling'], ['wuling', 'changsha']] },
] as const;

/** 按像素采样直路经过的地格，避免遗漏擦过格尖的道路
 * @param start 起点城址
 * @param end 终点城址
 * @returns 去重后的地格键
 */
export const routeTileKeys = (start: Hex, end: Hex): Set<string> => {
  const a = hexPixel(start), b = hexPixel(end);
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
  const keys = new Set<string>();
  for (let i = 0; i <= steps; i++) {
    keys.add(hexKey(pixelToHex(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps)));
  }
  return keys;
};

/** 校正旧档中仍存在的错误连接，替代路线双向补齐，保留其他剧本连接
 * @param game 已校验的剧本
 * @returns 被移除的旧边，供道路地格同步
 */
export const splitLegacyRoutes = (game: GameState): Array<[string, string]> => {
  const removed: Array<[string, string]> = [];
  for (const { old: [from, to], next } of ROUTE_CORRECTIONS) {
    const a = game.cities[from], b = game.cities[to];
    if (!a || !b || next.some(([start, end]) => !game.cities[start] || !game.cities[end]) ||
        (!a.neighbors.includes(to) && !b.neighbors.includes(from) && !a.water.includes(to) && !b.water.includes(from))) continue;
    a.neighbors = a.neighbors.filter(id => id !== to);
    b.neighbors = b.neighbors.filter(id => id !== from);
    a.water = a.water.filter(id => id !== to);
    b.water = b.water.filter(id => id !== from);
    for (const [start, end] of next) {
      const first = game.cities[start], second = game.cities[end];
      if (!first.neighbors.includes(end)) first.neighbors.push(end);
      if (!second.neighbors.includes(start)) second.neighbors.push(start);
    }
    removed.push([from, to]);
  }
  return removed;
};
