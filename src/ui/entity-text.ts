import { CITY_NAMES, GENERAL_NAMES, TREASURES } from '../core/data';
import { SPECIAL_CHARACTERS } from '../core/special-characters';
import { escapeHtml } from './labels';

type EntityKind = 'general' | 'city' | 'treasure';

const names = new Map<string, EntityKind>([
  ...GENERAL_NAMES.map(name => [name, 'general'] as const),
  ...Object.values(SPECIAL_CHARACTERS).map(person => [person.name, 'general'] as const),
  ...CITY_NAMES.map(name => [name, 'city'] as const),
  ...Object.values(TREASURES).map(treasure => [treasure.name, 'treasure'] as const),
]);
// 长名称优先，避免「庞德公」中的「庞德」等短名先被替换。
const pattern = new RegExp([...names.keys()].filter(name => name.length > 1)
  .sort((a, b) => b.length - a.length)
  .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');

/** 将纯文本正文中的人物、地名和宝物渲染成语义色，禁止用于属性或菜单
 * @param text 未转义的正文；所有片段分别转义，不接受 HTML
 * @returns 仅含安全行内名称标记的 HTML
 */
export const entityText = (text: string): string => {
  const parts: string[] = [];
  let end = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index!;
    parts.push(escapeHtml(text.slice(end, index)),
      `<span class="entity-name entity-${names.get(match[0])}">${escapeHtml(match[0])}</span>`);
    end = index + match[0].length;
  }
  parts.push(escapeHtml(text.slice(end)));
  return parts.join('');
};
