import { SPECIAL_CHARACTERS } from '../src/core/special-characters';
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
  `${Object.values(SPECIAL_CHARACTERS).map(person => person.name).join('、')}作为特殊人物保留资料，不再进入新战役普通武将池；已接入传闻、拜访与搜访偶遇。`,
  '登场时间优先保证玩法节奏，与历史生年独立：三国将原登场年份每五年压缩为一年，英雄集结将两年批次改为逐年；常用名将另外提前。仅影响新战役，旧存档沿用原日期。',
  '', '| 武将 | 出生年月 | 三国登场 | 三国城池 | 英雄集结登场 | 英雄集结城池 |',
  '| --- | --- | --- | --- | --- | --- |', ...rows, '',
].join('\n'));

const wildSections: string[] = ['# 在野武将登场清单', '', '新战役配置，包含开局在野及后续登场人物，不含开局已仕武将。城池为游戏搜访地，年月为游戏开放时间，不是历史出生日期。旧存档沿用原时间。', ''];
for (const game of [classic, heroes]) {
  const wild = Object.values(game.generals).filter(g => g.faction === null)
    .sort((a, b) => a.debutYear - b.debutYear || a.debutMonth - b.debutMonth || a.name.localeCompare(b.name, 'zh-CN'));
  wildSections.push(`## ${game.scenario === 'classic' ? '三国' : '英雄集结'}（${wild.length}名）`, '', '| 年份 | 新增在野人数 |', '| --- | --- |');
  for (let year = 184; year <= Math.max(...wild.map(g => g.debutYear)); year++) {
    wildSections.push(`| ${year} | ${wild.filter(g => g.debutYear === year).length} |`);
  }
  wildSections.push('', '| 武将 | 搜访城池 | 登场年月 |', '| --- | --- | --- |');
  wildSections.push(...wild.map(g => `| ${g.name} | ${game.cities[g.birthCityId].name} | ${g.debutYear}年${g.debutMonth}月 |`), '');
}
writeFileSync('docs/wild-general-calendar.md', wildSections.join('\n'));
