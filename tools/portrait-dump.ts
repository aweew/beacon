/**
 * 目检工具：导出指定武将肖像 SVG 到 .shot/portraits/（已 gitignore），
 * 供改头像后人工比对史载特征。运行：npx tsx tools/portrait-dump.ts id1 id2 ...
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createGame } from '../src/core/data';
import { portraitSVG } from '../src/ui/portrait';

const ids = process.argv.slice(2);
const state = createGame();
mkdirSync('.shot/portraits', { recursive: true });
for (const id of ids) {
  const g = state.generals[id];
  if (!g) {
    console.error('未知武将 id:', id);
    continue;
  }
  const file = `.shot/portraits/${id}.svg`;
  writeFileSync(file, portraitSVG(g, { color: null, mood: 'normal' }));
  console.log('wrote', file);
}