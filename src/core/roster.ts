// 武将录：综合战力与排行排序（纯逻辑，零 DOM 依赖，可无头测试）
import { General, GameState } from './types';
import { effStats } from './engine';

/** 武将录可排序维度：综合战力 + 五维属性 */
export type RosterSortKey = 'power' | 'lead' | 'war' | 'int' | 'pol' | 'charm';

/** 排序方向：desc 高→低（默认），asc 低→高 */
export type RosterSortDir = 'asc' | 'desc';

/** 排行可排序列的展示元数据（表头短名 / 全称，UI 与测试共用） */
export const ROSTER_COLUMNS: { key: RosterSortKey; short: string; full: string }[] = [
  { key: 'power', short: '综合', full: '综合战力' },
  { key: 'lead', short: '统', full: '统率' },
  { key: 'war', short: '武', full: '武力' },
  { key: 'int', short: '智', full: '智力' },
  { key: 'pol', short: '政', full: '政治' },
  { key: 'charm', short: '魅', full: '魅力' },
];

/** 综合战力权重：统武乃战阵根本，智乃谋主，政乃治本，魅乃收揽人心之本 */
const POWER_WEIGHT: Record<'lead' | 'war' | 'int' | 'pol' | 'charm', number> = {
  lead: 1.2,
  war: 1.2,
  int: 1.0,
  pol: 0.9,
  charm: 0.7,
};

/**
 * 综合战力（排行基准）：五维加权求和，含宝物加成，四舍五入取整。
 * 统率×1.2 + 武力×1.2 + 智力×1.0 + 政治×0.9 + 魅力×0.7。
 */
export function generalPower(s: GameState, g: General): number {
  const e = effStats(s, g);
  const sum =
    e.lead * POWER_WEIGHT.lead +
    e.war * POWER_WEIGHT.war +
    e.int * POWER_WEIGHT.int +
    e.pol * POWER_WEIGHT.pol +
    g.charm * POWER_WEIGHT.charm;
  return Math.round(sum);
}

/** 某维度数值：统武智政取含宝物加成的实际值，魅力取基础值（宝物不加魅力） */
export function rosterStatOf(s: GameState, g: General, key: RosterSortKey): number {
  if (key === 'power') return generalPower(s, g);
  if (key === 'charm') return g.charm;
  return effStats(s, g)[key];
}

/**
 * 按维度为武将排行。同分先比综合战力（降序），再按 id，保证顺序稳定。
 * 返回新数组，不改入参。
 */
export function sortRoster(s: GameState, gens: General[], key: RosterSortKey, dir: RosterSortDir): General[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...gens].sort((a, b) => {
    const d = (rosterStatOf(s, a, key) - rosterStatOf(s, b, key)) * sign;
    if (d !== 0) return d;
    const p = generalPower(s, b) - generalPower(s, a);
    if (p !== 0) return p;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}