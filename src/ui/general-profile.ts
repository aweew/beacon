import type { General } from '../core/types';
import { aptitudesOf, courtesyNameOf, type AptitudeType } from '../core/general-profile';
import { escapeHtml } from './labels';
import type { Weapon } from '../core/tactical/types';

/** 六类兵种实心剪影，与现有战术兵装对应，冲车与投石共用器械适性 */
const TROOPS: { id: AptitudeType; name: string; path: string }[] = [
  { id: 'horse', name: '骑兵', path: '<ellipse cx="11.2" cy="13.2" rx="6.4" ry="3.5"/><path d="M15.4 11.4 18.6 6.2l2 1.2-2.8 5.2z"/><path d="M18.4 5.4h3.4l.8 2.2-1.6 1.6h-2.4l-.2-3.8z"/><path d="M18.8 5.4 19.4 3l1.6 2.2z"/><path d="M5 12.4c-1.8.2-2.8 1.6-2.4 3.4h2c0-1.1.4-1.9 1.2-2.4z"/><rect x="6.2" y="15.6" width="1.8" height="5.2"/><rect x="9.2" y="15.8" width="1.8" height="5"/><rect x="12.4" y="15.6" width="1.8" height="5.2"/><rect x="15.2" y="15.2" width="1.8" height="5.6"/>' },
  { id: 'halberd', name: '戟兵', path: '<path d="M9.4 21.4V8.6h2v12.8h-2z"/><path d="M10.4 2.4 7.2 8.8h6.4L10.4 2.4z"/><path d="M11.4 10.4h4.8v2H11.4z"/><path d="M16.2 5.2c4 2.6 4 7.2 0 9.8V5.2z"/>' },
  { id: 'bow', name: '弩兵', path: '<path d="M4.6 4.2c7.6 3.2 7.6 12.4 0 15.6l3.4-7.8L4.6 4.2z"/><path d="M8.2 11.2h11.2v1.8H8.2z"/><path d="M7.4 12.1h8.4v3.4H7.4z"/><path d="m16.8 8.6 3.8 3.5-3.8 3.5-1.3-1.3 2.3-2.2-2.3-2.2 1.3-1.3z"/>' },
  { id: 'spear', name: '枪兵', path: '<path d="M4.8 20.8 14.2 8.6l2.4 1.8L7.2 22.6 4.8 20.8z"/><path d="M14.4 8.8 21.2 2.4 16.2 9.8l-1.8-1z"/>' },
  { id: 'siege', name: '器械', path: '<circle cx="6.8" cy="19.2" r="2.1"/><circle cx="16.8" cy="19.2" r="2.1"/><path d="M3.6 15.6h16.8v2.2H3.6z"/><path d="M8.4 15.6 14.6 4.2l2 1.2-6.2 11.4-2-1.2z"/><path d="M14.2 4.8h4.6v3.2h-4.6z"/>' },
  { id: 'ship', name: '水军', path: '<path d="M11.2 3.2h1.6v11.4h-1.6z"/><path d="M10.2 5.2 5 13.4h5.2V5.2zm3.6 1.4v6.8h5.4L13.8 6.6z"/><path d="M3.2 15.4h17.6l-3.2 3.8H6.4L3.2 15.4z"/><path d="M3.2 20.6c1.6-1.2 3.2-1.2 4.8 0s3.2 1.2 4.8 0 3.2-1.2 4.8 0 2.4 1 3.4.4v1.6H3.2v-2z"/>' },
];

/** 地图兵种标识复用适性图标，器械和辎重补充各自轮廓
 * @param weapon 部队兵装
 * @returns 24 单位坐标内的 SVG 图形
 */
export const weaponIconPaths = (weapon: Weapon): string => {
  if (weapon === 'supply') return '<path d="M4 8.2h16v9.4H4V8.2z"/><path d="M8 8.2V5h8v3.2H8z"/><circle cx="7" cy="20.2" r="1.5"/><circle cx="17" cy="20.2" r="1.5"/>';
  if (weapon === 'ram') return '<path d="M3.2 8.2 10.4 4.2 17.6 8.2H3.2z"/><path d="M4.4 8.2h12v7.2h-12z"/><path d="M16.4 10.4h5.2v2.4h-5.2z"/><circle cx="7" cy="18.8" r="1.8"/><circle cx="14.2" cy="18.8" r="1.8"/>';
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
  return `<section class="general-aptitudes" aria-label="兵种适性"><ul>${TROOPS.map(t => `<li class="aptitude-chip aptitude-${grades[t.id].toLowerCase()}" aria-label="${t.name}适性 ${grades[t.id]}"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${t.path}</svg><span>${t.name}</span><b>${grades[t.id]}</b></li>`).join('')}</ul></section>`;
};
