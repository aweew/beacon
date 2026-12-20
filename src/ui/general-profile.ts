import type { General } from '../core/types';
import { aptitudesOf, courtesyNameOf, type AptitudeType } from '../core/general-profile';
import { escapeHtml } from './labels';
import type { Weapon } from '../core/tactical/types';

/** 六类兵种自绘线描，与现有战术兵装对应，冲车与投石共用器械适性 */
const TROOPS: { id: AptitudeType; name: string; path: string }[] = [
  { id: 'horse', name: '骑兵', path: '<g transform="scale(.5)" fill="currentColor" stroke="none"><path d="M11 27c3-4 9-3 14-5 3-2 3-7 4-12l3-5 2-4 2 5 3 2 6 4-1 4-4 1-5-3c1 5 1 10-2 14-4 5-12 8-18 6-4-1-6-4-4-7Z"/><path d="M13 27C6 23 5 32 1 33c6 2 8-3 11-2ZM31 9l-5 3 1 3-3 4 3-1-3 6 5-2ZM31 25l8-2 4 2-1 9-3 2-1-2 2-1v-6l-8 3ZM29 29l7 3 2 8-2 3-3-1 2-3-2-5-8-2ZM14 32l3 4-3 7 2 2-1 2-5-2 3-9-3-4ZM20 33l1 4-3 6 2 2-2 1-4-3 4-7Z"/></g>' },
  { id: 'halberd', name: '戟兵', path: '<path d="M10 22V8m0-7-3 7h6l-3-7Zm0 10h6M16 4c5 3 5 8 0 11V4Z"/>' },
  { id: 'bow', name: '弩兵', path: '<path d="M9 2c9 4 9 16 0 20" stroke-width="2.2"/><path d="m9 2-6 10 6 10" stroke-width="1.2"/><path d="M2 12h20m-4-3 4 3-4 3M3 12l-2-2m2 2-2 2"/>' },
  { id: 'spear', name: '枪兵', path: '<path d="m3 21 12-12m-3 0 9-6-6 9-3-3Z"/>' },
  { id: 'siege', name: '器械', path: '<circle cx="7" cy="19" r="2"/><circle cx="18" cy="19" r="2"/><path d="M4 17h17M8 17l5-11 5 11M6 3l14 9M4 2l2 5 3-4"/>' },
  { id: 'ship', name: '水军', path: '<path d="M12 2v14M10 4 4 13h6V4Zm4 1v8h6l-6-8ZM2 16h20l-4 4H6l-4-4Zm0 7q2-2 4 0t4 0 4 0 4 0 4 0"/>' },
];

/** 地图兵种标识复用适性图标，器械和辎重补充各自轮廓
 * @param weapon 部队兵装
 * @returns 24 单位坐标内的 SVG 图形
 */
export const weaponIconPaths = (weapon: Weapon): string => {
  if (weapon === 'supply') return '<path d="M3 8h18v10H3zM8 8V4h8v4M8 8v10m8-10v10"/><circle cx="6" cy="21" r="1.5"/><circle cx="18" cy="21" r="1.5"/>';
  if (weapon === 'ram') return '<path d="M3 11l9-8 9 8H3Zm2 0v7m14-7v7M2 15h20M5 18h14"/><circle cx="6" cy="21" r="1.5"/><circle cx="18" cy="21" r="1.5"/>';
  return TROOPS.find(t => t.id === (weapon === 'catapult' ? 'siege' : weapon))!.path;
};

/** 武将姓名旁的表字；未收录时隐藏，避免将资料缺失误标为史料未详 */
export const courtesyNameHTML = (g: General): string => {
  const courtesyName = courtesyNameOf(g);
  return courtesyName ? `<span class="general-courtesy">字 ${escapeHtml(courtesyName)}</span>` : '';
};

/** 兵种图标、名称与适性等级共用展示，等级文字保证不只靠颜色辨认 */
export const aptitudeHTML = (g: General): string => {
  const grades = aptitudesOf(g);
  return `<section class="general-aptitudes" aria-label="兵种适性"><ul>${TROOPS.map(t => `<li class="aptitude-chip aptitude-${grades[t.id].toLowerCase()}" aria-label="${t.name}适性 ${grades[t.id]}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${t.path}</svg><span>${t.name}</span><b>${grades[t.id]}</b></li>`).join('')}</ul></section>`;
};
