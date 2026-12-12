/**
 * 头像唯一性检查：武将总表内任意两人的基础肖像不得完全相同。
 * 头像 = 属性原型 + id 哈希脸谱 + 名将史载特征（SIGNATURES），
 * 本检查防止"关羽张飞同脸"一类的撞脸回归。
 * 运行：npx tsx tools/portrait-check.ts
 */
import { createGame } from '../src/core/data';
import { portraitSVG } from '../src/ui/portrait';

const state = createGame();
const bySvg = new Map<string, string[]>();
for (const g of Object.values(state.generals)) {
  const svg = portraitSVG(g, { color: null, mood: 'normal' });
  const list = bySvg.get(svg) ?? [];
  list.push(g.name);
  bySvg.set(svg, list);
}

const dups = [...bySvg.values()].filter((v) => v.length > 1);
if (dups.length === 0) {
  console.log(`ok  - ${bySvg.size} 名武将肖像互不相同`);
} else {
  for (const d of dups) console.error('FAIL: 肖像完全相同 ->', d.join('、'));
  process.exit(1);
}