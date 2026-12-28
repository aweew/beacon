import { DIRECTIONS, HEX_SIZE, hexKey, hexPixel } from '../../core/tactical/grid';
import type { TacticalState, Tile } from '../../core/tactical/types';
import { artVariant } from './manifest';

/** 田畴镜像平铺，随真实地图平移缩放，边缘保留远山底画 */
export const fieldWash = `<defs>
  <image id="valley-farm" href="art/landscape/fields.webp" width="820" height="420"/>
  <pattern id="valley-fields" width="1640" height="840" patternUnits="userSpaceOnUse">
    <use href="#valley-farm"/><use href="#valley-farm" transform="translate(1640 0) scale(-1 1)"/>
    <use href="#valley-farm" transform="translate(0 840) scale(1 -1)"/>
    <use href="#valley-farm" transform="translate(1640 840) scale(-1 -1)"/>
  </pattern>
</defs>`;

/** 每种地貌只声明三张图，失败时通过同编号矢量母版补位 */
export const paintedTerrain = `<defs>${['mountain', 'hill', 'forest'].flatMap(ground =>
  [0, 1, 2].map(v => `<symbol id="art-${ground}-${v}-wash" viewBox="0 0 64 56">
    <image data-terrain-art href="art/landscape/${ground}-${v}.webp" width="64" height="56"/>
    <use display="none" href="#art-${ground}-${v}" width="64" height="56"/>
  </symbol>`)
).join('')}</defs>`;

/** 山林依地格稳定取样，高峰伸向后排，根部仍落在本格 */
export const terrainArt = (tile: Tile): string => {
  if (tile.cityId || tile.ground === 'plain') return '';
  const p = hexPixel(tile), v = artVariant(tile.q, tile.r, 3);
  if (tile.ground === 'water') return `<use href="#art-water-${v}" x="${p.x - 24}" y="${p.y - 24}" width="48" height="48"/>`;
  const width = (tile.ground === 'mountain' ? 81 : tile.ground === 'hill' ? 70 : 50) - artVariant(tile.r, tile.q, 15);
  const dx = artVariant(tile.q, tile.r, 11) - 5;
  const dy = artVariant(tile.r, tile.q, 9) - 4;
  const height = width * .875;
  return `<use href="#art-${tile.ground}-${v}-wash" x="${p.x + dx - width / 2}" y="${p.y + dy + 18 - height}" width="${width}" height="${height}"/>`;
};

/** 仅沿真实水陆邻接描绘河岸，保留原来的桥格和可通行边界 */
export const shorelineArt = (s: TacticalState, tile: Tile): string => {
  if (tile.ground !== 'water') return '';
  const p = hexPixel(tile);
  let edges = '';
  for (let i = 0; i < DIRECTIONS.length; i++) {
    const dir = DIRECTIONS[i], neighbor = s.tiles[hexKey({ q: tile.q + dir.q, r: tile.r + dir.r })];
    if (!neighbor || neighbor.ground === 'water') continue;
    const angle = -i * Math.PI / 3;
    const a = angle - Math.PI / 6, b = angle + Math.PI / 6;
    edges += `M${(p.x + HEX_SIZE * Math.cos(a)).toFixed(2)} ${(p.y + HEX_SIZE * Math.sin(a)).toFixed(2)}L${(p.x + HEX_SIZE * Math.cos(b)).toFixed(2)} ${(p.y + HEX_SIZE * Math.sin(b)).toFixed(2)}`;
  }
  return edges ? `<path d="${edges}" fill="none" stroke="#dae4d8" stroke-width="3" stroke-linejoin="round"/><path d="${edges}" fill="none" stroke="#809c91" stroke-width=".7" stroke-linejoin="round"/>` : '';
};
