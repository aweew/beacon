import { DIRECTIONS, HEX_SIZE, hexKey, hexPixel } from '../../core/tactical/grid';
import type { TacticalState, Tile } from '../../core/tactical/types';
import { artVariant } from './manifest';

/** 地形图案只读地格，变体稳定；道路下也保留地物以说明实际地形 */
export const terrainArt = (tile: Tile): string => {
  if (tile.cityId) return '';
  const p = hexPixel(tile), v = artVariant(tile.q, tile.r, 3);
  const tall = tile.ground === 'mountain' || tile.ground === 'forest';
  if (tile.ground === 'plain' && artVariant(tile.r, tile.q, 4) !== 0) return '';
  return `<use href="#art-${tile.ground}-${v}" x="${p.x - 24}" y="${p.y - (tall ? 32 : 24)}" width="48" height="${tall ? 56 : 48}"/>`;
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
  return edges ? `<path d="${edges}" fill="none" stroke="#d9d5b5" stroke-width="3" stroke-linejoin="round"/><path d="${edges}" fill="none" stroke="#839c86" stroke-width=".7" stroke-linejoin="round"/>` : '';
};
