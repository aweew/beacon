/**
 * 头像唯一性检查：武将总表内任意两人的基础肖像不得完全相同。
 * 头像 = 属性原型 + id 哈希脸谱 + 名将史载特征（SIGNATURES），
 * 本检查防止"关羽张飞同脸"一类的撞脸回归。
 * 运行：npx tsx tools/portrait-check.ts
 */
import assert from 'node:assert/strict';
import { createGame } from '../src/core/data';
import { portraitSVG } from '../src/ui/portrait';
import { portraitAsset } from '../src/ui/art/manifest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

// 英雄集结包含共用武将及荆南三名专属人物。
const state = createGame(undefined, 'heroes');
const { zhangliao } = state.generals;
assert.notEqual(portraitSVG(zhangliao, { year: 187 }), portraitSVG(zhangliao, { year: 215 }), '少年张辽不留长髯');
assert.match(portraitSVG(zhangliao, { year: 220 }), /#6f6553/, '年长后须色转灰');
const bySvg = new Map<string, string[]>();
for (const g of Object.values(state.generals)) {
  // 姓名和无障碍元数据不能充当造型差异
  const svg = portraitSVG(g, { color: null, mood: 'normal' }).replace(/ aria-label="[^"]*"/g, '').replace(/ data-portrait-art="[^"]*"/g, '');
  if (g.female) {
    assert.equal(portraitSVG({ ...g, female: undefined }), portraitSVG(g), `${g.name}在旧档仍用女式造型`);
  }
  const asset = portraitAsset(g.id);
  // 原画覆盖回退后，只按实际图片内容查重；不同文件名不算不同肖像
  if (asset && !asset.src.startsWith('/art/portraits/')) throw new Error(`原画必须位于 public/art/portraits：${g.name}`);
  const visual = asset ? createHash('sha256').update(readFileSync(resolve('public', asset.src.slice(1)))).digest('hex') : svg;
  const list = bySvg.get(visual) ?? [];
  list.push(g.name);
  bySvg.set(visual, list);
}

const dups = [...bySvg.values()].filter((v) => v.length > 1);
if (dups.length === 0) {
  console.log(`ok  - ${bySvg.size} 名武将去除元数据后图形互不相同（辨识度仍需目检）`);
} else {
  for (const d of dups) console.error('FAIL: 肖像完全相同 ->', d.join('、'));
  process.exit(1);
}
