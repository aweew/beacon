import { fmtNum } from '../core/format';
import { City } from '../core/types';
import { tierOfCity } from '../core/data';

/** UI 共用文案与标签 */

export const NODE_KIND_LABEL: Record<string, string> = {
  city: '城池',
  fort: '副城',
  pass: '关隘',
  port: '港口',
};

/** 据点标签：城池显示等级名（小/中/大/特大城池），余按类型 */
export function nodeLabel(c: City): string {
  return c.kind === 'city' ? tierOfCity(c).name : NODE_KIND_LABEL[c.kind];
}

export const SEASON = ['冬', '冬', '春', '春', '春', '夏', '夏', '夏', '秋', '秋', '秋', '冬'];

export const RARITY: Record<string, { label: string; cls: string }> = {
  rare: { label: '上品', cls: 'rar-rare' },
  epic: { label: '珍品', cls: 'rar-epic' },
  legend: { label: '绝世', cls: 'rar-legend' },
};

export const KIND_LABEL: Record<string, string> = {
  blade: '刀',
  sword: '剑',
  spear: '矛',
  horse: '马',
  armor: '甲',
  book: '兵书',
  tally: '符',
  jade: '玉',
  vessel: '器皿',
  bow: '弓',
};

/** 人口展示完整数字，统一千分位分隔（实现见 core/format） */
export const fmtPop = fmtNum;

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
