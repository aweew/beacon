import { tierOfCity } from '../../core/data';
import type { City, CityTierId } from '../../core/types';
import { MAP_PALETTE } from '../art/manifest';

type Settlement = Pick<City, 'kind' | 'size'>;
interface Marker { width: number; height: number; label: string; shape: string }
const CITY_MARKER_SIZE: Record<CityTierId, [number, number]> = {
  small: [7, 6], medium: [10, 8], large: [13, 10], mega: [16, 12],
};

/** 远景据点轮廓及半宽、半高，供地图绘制、题名避让与图例共用 */
export const settlementMarker = (city: Settlement): Marker => {
  if (city.kind === 'pass') return {
    width: 10, height: 9, label: '关隘',
    shape: '<path d="M-10 8V-8h6v6h8v-6h6V8H4V2a4 4 0 0 0-8 0v6Z"/><path d="M-10-4h6M4-4h6" fill="none"/>',
  };
  if (city.kind === 'port') return {
    width: 11, height: 14, label: '港口',
    shape: '<path d="M-11 6h22l-4 5H-7Z"/><path d="M0 5V-12L9 2H0M-3-8-9 2h6Z"/><path d="M-10 14q3-2 6 0t6 0 6 0" fill="none"/>',
  };
  if (city.kind === 'fort') return {
    width: 7, height: 7, label: '副城',
    shape: '<path d="M0-7 7 0 0 7-7 0Z"/>',
  };
  const tier = tierOfCity(city);
  const [width, height] = CITY_MARKER_SIZE[tier.id];
  const top = -height, shoulder = top + 4;
  return {
    width, height, label: tier.name,
    shape: `<path d="M${-width} ${height}V${top}h4v4h${width - 6}v-4h4v4h${width - 6}v-4h4V${height}Z"/>
      <path d="M-2 ${height}V${height - 5}h4v5" fill="none"/>
      ${tier.id === 'mega' ? `<path d="M${3 - width} ${shoulder + 3}v${height - shoulder - 6}h${2 * width - 6}v${shoulder - height + 6}" fill="none"/>` : ''}`,
  };
};

/** 绘制据点简记号；选中轮廓独立叠加，保留据点类型与势力颜色 */
export const settlementMarkerArt = (marker: Marker, color: string, fill: string, selected = false): string =>
  `${selected ? `<rect x="${-marker.width - 4}" y="${-marker.height - 4}" width="${marker.width * 2 + 8}" height="${marker.height * 2 + 8}" rx="3" fill="none" stroke="#173e30" stroke-width="1.6"/>` : ''}
  <g fill="${fill}" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${marker.shape}</g>`;

/** 图例使用与远景地图相同的图形和比例 */
export const settlementLegend = (): string => {
  const samples: Settlement[] = [
    { kind: 'city', size: 2 }, { kind: 'city', size: 3 }, { kind: 'city', size: 4 }, { kind: 'city', size: 5 },
    { kind: 'fort', size: 1 }, { kind: 'pass', size: 1 }, { kind: 'port', size: 1 },
  ];
  return `<div class="tac-key-settlements">${samples.map(city => {
    const marker = settlementMarker(city);
    return `<span><svg viewBox="-21 -18 42 36" aria-hidden="true">${settlementMarkerArt(marker, '#526e60', MAP_PALETTE.plain)}</svg>${marker.label}</span>`;
  }).join('')}</div><div class="tac-key-note">缩小时城墙大小表示城池等级，颜色表示所属势力。</div>`;
};
