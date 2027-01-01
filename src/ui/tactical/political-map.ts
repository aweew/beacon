import { PROVINCES, provinceOfCity } from '../../core/provinces';
import { HEX_SIZE, hexPixel } from '../../core/tactical/grid';
import type { TacticalState } from '../../core/tactical/types';
import { escapeHtml } from '../labels';

interface District { id: string; path: string }
interface Border { a: string; b: string; path: string }
interface Atlas { districts: District[]; borders: Border[] }
const atlasCache = new WeakMap<TacticalState, Atlas>();

/** 按最近据点划分陆地示意区；只用于舆图，不作为领土或通行规则
 * @param s 当前战局，几何与已有地形缓存保持同一生命周期
 */
const atlasGeometry = (s: TacticalState): Atlas => {
  const cached = atlasCache.get(s);
  if (cached) return cached;
  const centers = Object.entries(s.cityHex).filter(([id]) => s.game.cities[id]).map(([id, hex]) => ({ id, ...hexPixel(hex) }));
  const assigned = new Map<string, string>();
  const runs = new Map<string, string[]>();
  const tiles = Object.values(s.tiles);
  const halfWidth = Math.sqrt(3) * HEX_SIZE / 2;
  for (const tile of tiles) {
    if (tile.ground === 'water') continue;
    const p = hexPixel(tile);
    let nearest = '', best = Infinity;
    for (const center of centers) {
      const d = (p.x - center.x) ** 2 + (p.y - center.y) ** 2;
      if (d < best) { best = d; nearest = center.id; }
    }
    if (nearest) assigned.set(`${tile.q},${tile.r}`, nearest);
  }
  for (let i = 0; i < tiles.length;) {
    const first = tiles[i], id = assigned.get(`${first.q},${first.r}`);
    if (!id) { i++; continue; }
    let end = i + 1;
    while (end < tiles.length && tiles[end].r === first.r && tiles[end].q === first.q + end - i && assigned.get(`${tiles[end].q},${tiles[end].r}`) === id) end++;
    const p = hexPixel(first), count = end - i, w = halfWidth.toFixed(3), h = HEX_SIZE / 2;
    const path = `M${(p.x - halfWidth).toFixed(3)} ${p.y - h}${`l${w} -${h} ${w} ${h}`.repeat(count)}v${HEX_SIZE}${`l-${w} ${h} -${w} -${h}`.repeat(count)}Z`;
    const group = runs.get(id) ?? []; group.push(path); runs.set(id, group);
    i = end;
  }
  const edges = new Map<string, Border>();
  // 仅遍历右、右下、左下三条共边，同一边只绘制一次。
  const directions = [{ q: 1, r: 0 }, { q: 0, r: 1 }, { q: -1, r: 1 }];
  for (const tile of tiles) {
    const a = assigned.get(`${tile.q},${tile.r}`);
    if (!a) continue;
    const p = hexPixel(tile);
    directions.forEach((direction, index) => {
      const b = assigned.get(`${tile.q + direction.q},${tile.r + direction.r}`);
      if (!b || a === b) return;
      const key = [a, b].sort().join('|');
      const edge = edges.get(key) ?? { a, b, path: '' };
      const angle = (index * 60 - 30) * Math.PI / 180;
      const next = angle + Math.PI / 3;
      edge.path += `M${(p.x + HEX_SIZE * Math.cos(angle)).toFixed(2)} ${(p.y + HEX_SIZE * Math.sin(angle)).toFixed(2)}L${(p.x + HEX_SIZE * Math.cos(next)).toFixed(2)} ${(p.y + HEX_SIZE * Math.sin(next)).toFixed(2)}`;
      edges.set(key, edge);
    });
  }
  const atlas = { districts: [...runs].map(([id, paths]) => ({ id, path: paths.join('') })), borders: [...edges.values()] };
  atlasCache.set(s, atlas);
  return atlas;
};

/** 远景叠加低饱和势力色与分区线，归属每次读取当前城池状态
 * @param s 当前战局
 * @param overview 最远景收起同势力内部细线
 */
export const politicalMap = (s: TacticalState, overview: boolean): string => {
  const atlas = atlasGeometry(s);
  let html = '<g class="tac-political-map" pointer-events="none"><title>势力分布示意 · 按最近据点划分</title>';
  for (const district of atlas.districts) {
    const owner = s.game.cities[district.id]?.owner;
    const color = owner ? s.game.factions[owner]?.color : '#a89b88';
    html += `<path data-district="${escapeHtml(district.id)}" d="${district.path}" fill="${color ?? '#a89b88'}" fill-opacity=".25"/>`;
  }
  for (const border of atlas.borders) {
    const a = s.game.cities[border.a]?.owner, b = s.game.cities[border.b]?.owner;
    if (overview && a === b) continue;
    html += `<path d="${border.path}" fill="none" stroke="${a === b ? '#faf1db' : '#685c4a'}" stroke-opacity="${a === b ? '.6' : '.65'}" stroke-width="${a === b ? '.65' : '1.2'}" vector-effect="non-scaling-stroke"/>`;
  }
  const provinceEdges = atlas.borders.filter(border => {
    const a = provinceOfCity(border.a), b = provinceOfCity(border.b);
    return a && b && a.id !== b.id;
  }).map(border => border.path).join('');
  html += `<path class="tac-province-border" d="${provinceEdges}" fill="none" stroke="#fff5df" stroke-width="3" vector-effect="non-scaling-stroke"/><path class="tac-province-border" d="${provinceEdges}" fill="none" stroke="#75634d" stroke-width="1.2" stroke-dasharray="5 3" vector-effect="non-scaling-stroke"/>`;
  return html + '</g>';
};

export interface ProvinceLabel { x: number; y: number; text: string; width: number; id: string; subtitle: string }
/** 州名使用固定地理锚点，与势力归属和城池选中态无关
 * @param s 当前战局，按地图尺寸投影到世界坐标
 */
export const provinceLabels = (s: TacticalState): ProvinceLabel[] => PROVINCES.filter(province => province.cities.some(id => s.cityHex[id])).map(province => {
  const [lon, lat] = province.label;
  const r = (43 - lat) / 22 * (s.height - 6) + 2;
  const q = (lon - 94) / 32 * (s.width - 6) + 2 - r / 2;
  return { ...hexPixel({ q, r }), id: province.id, text: province.name, subtitle: province.subtitle, width: 40 };
});

/** 州域题签采用绢面、州名与地域小注；点击进入该州城池视野
 * @param labels 固定州名锚点
 * @param u 每屏幕像素对应的世界单位
 */
export const renderProvinceLabels = (labels: ProvinceLabel[], u: number, compact = false): string => labels.map(label => {
  const height = compact ? 22 : 30;
  return `<g class="tac-province-label" data-province="${label.id}" role="button" tabindex="0" aria-label="查看${label.text}" transform="translate(${label.x} ${label.y}) scale(${u})"><title>${label.text} · ${label.subtitle} · 点击查看城池</title><rect x="-20" y="${-height / 2}" width="40" height="${height}" rx="1" fill="#f5edda" fill-opacity=".92" stroke="#9b8664" stroke-width=".6"/><text text-anchor="middle" y="${compact ? 5 : -1}" fill="#453c30" font-size="14">${label.text}</text>${compact ? '' : `<text text-anchor="middle" y="10" fill="#76654f" font-size="8" letter-spacing="2">${label.subtitle}</text>`}</g>`;
}).join('');
