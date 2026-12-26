import { experienceProgress, monthlyExperienceCap, trainingProgress } from '../core/experience';
import { battleProgress, veteranUnlockPoints } from '../core/battle-record';
import type { General } from '../core/types';
import { aptitudesOf, baseAptitudesOf, courtesyNameOf, type AptitudeType } from '../core/general-profile';
import { bioOf } from '../core/general-bios';
import { escapeHtml } from './labels';
import type { Weapon } from '../core/tactical/types';

/** 骑兵、弩兵与枪兵沿用原先线描，其余兵种保持实心剪影；冲车与投石共用器械适性 */
const TROOPS: { id: AptitudeType; name: string; path: string }[] = [
  { id: 'horse', name: '骑兵', path: '<g transform="scale(.5)" fill="currentColor" stroke="none"><path d="M11 27c3-4 9-3 14-5 3-2 3-7 4-12l3-5 2-4 2 5 3 2 6 4-1 4-4 1-5-3c1 5 1 10-2 14-4 5-12 8-18 6-4-1-6-4-4-7Z"/><path d="M13 27C6 23 5 32 1 33c6 2 8-3 11-2ZM31 9l-5 3 1 3-3 4 3-1-3 6 5-2ZM31 25l8-2 4 2-1 9-3 2-1-2 2-1v-6l-8 3ZM29 29l7 3 2 8-2 3-3-1 2-3-2-5-8-2ZM14 32l3 4-3 7 2 2-1 2-5-2 3-9-3-4ZM20 33l1 4-3 6 2 2-2 1-4-3 4-7Z"/></g>' },
  { id: 'halberd', name: '戟兵', path: '<path d="M9.4 21.4V8.6h2v12.8h-2z"/><path d="M10.4 2.4 7.2 8.8h6.4L10.4 2.4z"/><path d="M11.4 10.4h4.8v2H11.4z"/><path d="M16.2 5.2c4 2.6 4 7.2 0 9.8V5.2z"/>' },
  { id: 'bow', name: '弩兵', path: '<path d="M9 2c9 4 9 16 0 20" stroke-width="2.2"/><path d="m9 2-6 10 6 10" stroke-width="1.2"/><path d="M2 12h20m-4-3 4 3-4 3M3 12l-2-2m2 2-2 2"/>' },
  { id: 'spear', name: '枪兵', path: '<path d="m3 21 12-12m-3 0 9-6-6 9-3-3Z"/>' },
  { id: 'siege', name: '器械', path: '<circle cx="6.8" cy="19.2" r="2.1"/><circle cx="16.8" cy="19.2" r="2.1"/><path d="M3.6 15.6h16.8v2.2H3.6z"/><path d="M8.4 15.6 14.6 4.2l2 1.2-6.2 11.4-2-1.2z"/><path d="M14.2 4.8h4.6v3.2h-4.6z"/>' },
  { id: 'ship', name: '水军', path: '<path d="M11.2 3.2h1.6v11.4h-1.6z"/><path d="M10.2 5.2 5 13.4h5.2V5.2zm3.6 1.4v6.8h5.4L13.8 6.6z"/><path d="M3.2 15.4h17.6l-3.2 3.8H6.4L3.2 15.4z"/><path d="M3.2 20.6c1.6-1.2 3.2-1.2 4.8 0s3.2 1.2 4.8 0 3.2-1.2 4.8 0 2.4 1 3.4.4v1.6H3.2v-2z"/>' },
];

/** 骑兵、弩兵与枪兵按线描绘制，其余兵种按实心剪影绘制
 * @param id 适性或兵装标识
 */
export const troopIconAttrs = (id: string): string =>
  id === 'horse' || id === 'bow' || id === 'spear'
    ? 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"'
    : 'fill="currentColor"';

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

/** 武将详情标题，缺少表字时仅显示姓名
 * @param g 当前武将
 */
export const generalTitleHTML = (g: General): string => {
  const courtesy = courtesyNameOf(g);
  return escapeHtml(g.name) + (courtesy ? `<span class="general-courtesy">（${escapeHtml(courtesy)}）</span>` : '');
};

/** 兵种图标、名称与适性等级共用展示，等级文字保证不只靠颜色辨认 */
export const aptitudeHTML = (g: General): string => {
  const grades = aptitudesOf(g);
  return `<section class="general-aptitudes" aria-label="兵种适性"><ul>${TROOPS.map(t => `<li class="aptitude-chip aptitude-${grades[t.id].toLowerCase()}" aria-label="${t.name}适性 ${grades[t.id]}"><svg viewBox="0 0 24 24" ${troopIconAttrs(t.id)} aria-hidden="true">${t.path}</svg><span>${t.name}</span><b>${grades[t.id]}</b></li>`).join('')}</ul></section>`;
};

/** 生平简介：叙述籍贯、仕途与知名事迹；资料缺失时不渲染空栏 */
export const bioHTML = (g: General): string => {
  const bio = bioOf(g);
  return bio ? `<section class="general-bio" aria-label="列传"><h2>列传</h2><p>${escapeHtml(bio)}</p></section>` : '';
};

/** 显示下一点属性成长，展开后可比较各兵种当前档位与晋级进度 */
const experienceHTML = (g: General, turn: number, isClassic: boolean): string => {
  const earned = g.experience?.month === turn ? g.experience.earned : 0;
  const { total, bonus, next, needed } = experienceProgress(g);
  const names = { lead: '统率', war: '武力', int: '智力' };
  const base = baseAptitudesOf(g);
  const rows = TROOPS.map(({ id, name }) => {
    const p = trainingProgress(base[id], g.experience?.training[id] ?? 0);
    return `<span>${name} ${p.grade}${p.next ? ` → ${p.next}　${p.points} / ${p.cost}` : '　已满级'} </span>`;
  });
  return `<details class="combat-experience">
    <summary><strong>经验 ${total}</strong>${next ? `再得 ${needed} 点，${names[next]} +1` : '属性成长已满'} · 兵种熟练度</summary>
    <div>成长累计　统率 +${bonus.lead} · 武力 +${bonus.war} · 智力 +${bonus.int}</div>
    <div class="training-progress">${rows.join('')}</div>
    <div>本月经验 ${earned} / ${monthlyExperienceCap}。敌军每损失 1 人得 1 点。${isClassic ? '各路按兵力分摊，步兵平分给枪戟。' : '每破坏 1 点城防得 3 点。'}换兵种保留进度。</div>
  </details>`;
};

/** 两种模式共用战绩进度，按各自的结算口径标注收益 */
export const battleRecordHTML = (g: General, mode: 'classic' | 'tactical', turn: number): string => {
  const r = battleProgress(g);
  const isClassic = mode === 'classic';
  const effect = isClassic ? '战力' : '对部队伤害';
  const progress = r.tier === 3 ? '三级特技已解锁' : `5 级解锁三级特技，还差 ${veteranUnlockPoints - r.points} 点`;
  return `<section class="battle-record" aria-label="武将战绩">
    <div><strong>战绩 ${r.level} 级 · ${r.points} 点</strong><span>${progress}</span></div>
    <div>${isClassic ? '参战' : '交战'} ${r.battles} 次（每次 +1） · ${isClassic ? '守胜' : '击溃'} ${r.victories} 次（+2） · 占领 ${r.captures} 次（+5）</div>
    <div><strong>百战${['', 'Ⅰ', 'Ⅱ', 'Ⅲ'][r.tier]}</strong>${r.tier ? `${effect} +${r.percent}%` : `${effect}加成未解锁`} · 2 / 3 / 5 级加成 2% / 4% / 6%，同队取最高</div>
    ${experienceHTML(g, turn, isClassic)}
  </section>`;
};
