import { RANKS, SKILLS } from '../core/data';
import type { RankId } from '../core/types';
import { escapeHtml } from './labels';
import { icon } from './icons';

/** 每项本命特技的独立纹样：沿用 24px 线描，缩小时保留主要轮廓 */
const skillPaths: Record<string, string> = {
  buzhen: 'M4 5h6v8l-3 3-3-3V5Zm10 0h6v8l-3 3-3-3V5ZM7 16v5m10-5v5',
  tieqi: 'm7 21 2-7-5-3 4-7 4 2 4-3 2 6-3 4 3 8M8 4V2m6 7h.01M9 17h7',
  liannu: 'M4 5q16 7 0 14l5-7-5-7Zm5 7h12m-4-4 4 4-4 4M4 5v14',
  zhouzhan: 'm3 14 3 5h12l3-5H3Zm9 0V3l7 8h-7M2 22q3-2 5 0t5 0 5 0 5 0',
  shanxing: 'm2 20 7-14 5 9 3-6 5 11H2ZM6 12l3 2 3-2M17 3v3',
  fubing: 'm3 12 4-8 4 8H3Zm4 0v8m7-10 4-7 4 7h-8m4 0v4M11 18q5-6 10 0-5 6-10 0Zm5 0h.01',
  pozhen: 'M3 7h6v5H3V7Zm12 5h6v5h-6v-5M4 21 20 3m-7 0h7v7',
  shuixi: 'M2 17q3-3 6 0t6 0 8 0M2 22q3-3 6 0t6 0 8 0M12 14V2m-4 4 4-4 4 4',
  wushuang: 'm4 3 7 7-3 3-5-7V3h1Zm16 0-7 7 3 3 5-7V3h-1ZM6 12l6 6m6-6-6 6m-8 3 6-6m10 6-6-6',
  xiaoyong: 'm14 2-9 12h6l-1 8 9-13h-6l1-7Z',
  fenwei: 'M5 21V3h14l-3 4 3 4H5m4 5 3-3 3 3m-3-3v9',
  huwei: 'm12 3 8 3v6q-1 6-8 9-7-3-8-9V6l8-3Zm-4 9 3 3 5-6',
  guli: 'M7 5h10v14H7V5Zm0 3H3m4 8H3M17 8h4m-4 8h4M9 2l3 3 3-3M9 22l3-3 3 3M10 9v6m4-6v6',
  duanhou: 'M13 4h7v8q0 5-7 8M10 8l-6 5 6 5m-6-5h12',
  huoji: 'M13 2q2 6 6 9 5 9-7 11Q1 20 5 12l4-5v6q5-3 4-11Zm0 13q5 5-1 6-5-1 1-6Z',
  liaodi: 'M2 12q10-14 20 0-10 14-20 0Zm10-4a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0 2v2h2',
  qimou: 'm4 17 8-14 8 14-8 4-8-4Zm8-14v18M4 17l8-5 8 5',
  lijian: 'M3 4h8v6H7l-4 3V4Zm10 10h8v7l-3-2h-5v-5M15 3l-3 7 4 1-4 10',
  zhenxin: 'M12 21S2 14 3 8q2-7 9-2 7-5 9 2 1 6-9 13Zm-5-9h3l2-3 2 6 2-3h2',
  xiemou: 'M3 5h7v7H3V5Zm11 7h7v7h-7v-7M10 8h7v4M14 16H7v-4',
  huobei: 'm12 2 9 4v6q-1 6-9 10-8-4-9-10V6l9-4Zm0 5q1 4 4 6 1 5-4 5-5 0-4-4l2-3v3q3-2 2-7Z',
  shenshi: 'M12 3v18M5 21h14M4 7h16M6 7l-4 8h8L6 7Zm12 0-4 8h8l-4-8Z',
  gushou: 'M3 21V7h4V3h3v4h4V3h3v4h4v14H3Zm6 0v-7h6v7M6 11h1m10 0h1',
  xiangyong: 'm3 11 9-8 9 8M5 10v11h14V10m-7 3-4 2v3l4 3 4-3v-3l-4-2Z',
  zhengxun: 'M4 21V4h9l-2 4 2 4H4m11 9V8l3-5 3 5v13m-6-10h6',
  muyong: 'M9 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM3 21v-5a6 6 0 0 1 12 0v5m4-13v8m-4-4h8',
  kenzhi: 'M12 21V8M12 13Q3 13 4 4q8 0 8 9Zm0 4q0-9 8-9 1 9-8 9ZM3 22h18',
  tongshang: 'M3 9h18l-3-5H6L3 9Zm2 0v12h14V9M9 21v-7h6v7M3 9q3 4 6 0 3 4 6 0 3 4 6 0',
  zhulei: 'M3 13h18v8H3v-8Zm0 4h18m-12-4v4m6 0v4M5 3l5 5m-3 3 6-6m-2-2 4-1 7 7-5 1-6-7Z',
  fumin: 'm3 11 9-8 9 8M5 11v10h14V11m-7 6s-5-3-3-5q2-2 3 0 1-2 3 0 2 2-3 5Z',
  jieliang: 'M7 3h10l-2 5q8 10 3 13H6Q1 18 9 8L7 3Zm2 5h6m-3 3v7m-3-5 3 2 3-2',
  fuzhong: 'M8 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm8 1a3 3 0 0 1 0 6M2 20v-4a6 6 0 0 1 12 0v4m2-7a5 5 0 0 1 6 5v2M6 17l2 2 3-4',
  jianxian: 'M4 21V4h10v6h6v11H4Zm10-17 6 6M8 12h4m-4 4h8M3 3l2-2m13 0 2 2',
  shanbian: 'M3 4h18v12H10l-5 5v-5H3V4Zm4 5h10M7 12h6',
  chabao: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 13 6 6M6 9l4-3 4 3-4 5-4-5Z',
  nashi: 'M4 21V3h16v18M8 21h8M12 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm-4 12a4 4 0 0 1 8 0M1 14h5m-2-2 2 2-2 2',
  jixing: 'm3 17 5-8 4 4 3-6 6 3M3 21h18M8 9h6m-3-6 3 3-3 3',
  congzhan: 'M3 19q4-8 8-3 4-9 10-2M5 21h14M8 16h8M12 5l3 3-3 3-3-3 3-3Z',
  jiezhi: 'M4 3h16v6H4V3Zm0 6h16v12H4V9Zm4 0v12m8-12v12M8 14h8',
  menglie: 'M4 4 20 20M6 20 20 6M4 4l4 1-1 4M20 20l-4-1 1-4m-9 1 4 4m2-10 4 4',
  shenji: 'M12 2a7 7 0 0 1 7 7c0 3-2 4-2 7H7c0-3-2-4-2-7a7 7 0 0 1 7-7Zm-3 19h6M9 10h.01M15 10h.01M10 14q2 2 4 0',
  liaoyuan: 'M12 2c2 5 7 7 7 12a7 7 0 0 1-14 0c0-3 2-5 4-7 0 3 1 4 2 4 1-3 0-6 1-9Zm0 10q3 3 0 6-3-2 0-6Z',
  jianbi: 'M4 20V8h4V4h4v4h4V4h4v4h4v12H4Zm4 0v-6h8v6M3 12h18',
  tuntian: 'M3 20h18M6 20V9l6-5 6 5v11M9 20v-6h6v6M4 9q4 3 8 0 4 3 8 0',
  xunliang: 'M4 21V4h12l-3 4 3 4H4m10 9V8l3-5 3 5v13M3 21h18',
  jizhen: 'M12 21S3 14 4 8q2-6 8-2 6-4 8 2 1 6-8 13ZM8 13l3 3 5-6',
  youlian: 'M3 5h18v11H9l-5 4v-4H3V5Zm4 4h10M7 12h7',
  qingyu: 'M12 2l3 6 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1 3-6Z',
};

const categoryTones: Record<string, string> = {
  兵种地形: 'terrain', 勇战统御: 'valor', 谋略反制: 'strategy',
  守御军备: 'guard', 经营后勤: 'economy', 人才探索: 'talent',
};

/** 渲染带独立图标的特技标签，未知 ID 不显示 */
export const skillBadge = (id: string): string => {
  const skill = SKILLS[id];
  if (!skill) return '';
  const glyph = skillPaths[id]
    ? `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${skillPaths[id]}"/></svg>`
    : icon('book');
  return `<span class="skill skill-badge skill-${categoryTones[skill.category] ?? 'terrain'}" title="${escapeHtml(`${skill.category} · ${skill.desc}`)}"><span class="skill-emblem">${glyph}</span><span>${escapeHtml(skill.name)}</span></span>`;
};

/** 官职以印玺绶带显示，提示实际指挥上限与月俸 */
export const rankBadge = (id: RankId): string => {
  const rank = RANKS[id] ?? RANKS.common;
  return `<span class="rank-tag" title="${escapeHtml(`官职 · 本官指挥上限 ${rank.cap.toLocaleString('zh-CN')} · 月俸 ${rank.salary}`)}">${icon('stamp')}<span>${escapeHtml(rank.name)}</span></span>`;
};
