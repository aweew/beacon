import { createGame } from '../src/core/data';
import { BIRTH_YEARS } from '../src/core/general-births';
import type { GameState } from '../src/core/types';
import { writeFileSync } from 'node:fs';

const classic = createGame(1, 'classic');
const heroes = createGame(1, 'heroes');
const generals = Object.values({ ...classic.generals, ...heroes.generals });
/** 年份缺失者放在末尾，同年按姓名排列。 */
const year = (id: string) => BIRTH_YEARS[id] ?? Infinity;
/** 各剧本的登场日期和搜访城池。 */
const entry = (game: GameState, id: string) => {
  const g = game.generals[id];
  return g ? `${g.debutYear}年${g.debutMonth}月 | ${game.cities[g.birthCityId].name}` : '未收录 | —';
};
const rows = generals.sort((a, b) => year(a.id) - year(b.id) || a.name.localeCompare(b.name, 'zh-CN'))
  .map(g => `| ${g.name} | ${BIRTH_YEARS[g.id] ? BIRTH_YEARS[g.id] + '年，月不详' : '不详'} | ${entry(classic, g.id)} | ${entry(heroes, g.id)} |`);
writeFileSync('docs/general-calendar.md', [
  '# 武将生年与登场清单', '',
  `两剧本合计 ${rows.length} 名武将，按生年升序。现有资料未收录出生月份。三国城池为籍贯近似，英雄集结按活动地分配。已仕武将以实际驻地为准。`,
  '', '| 武将 | 出生年月 | 三国登场 | 三国城池 | 英雄集结登场 | 英雄集结城池 |',
  '| --- | --- | --- | --- | --- | --- |', ...rows, '',
].join('\n'));
