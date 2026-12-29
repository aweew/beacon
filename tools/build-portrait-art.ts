/**
 * 武将原画批量转换与登记：
 *   images/portraits/all/<id>.png（1024² 母版，gen-all.ts 产出）
 *   → public/art/portraits/<id>.webp（384×384，单张目标 ≤100KB）
 *   → src/ui/art/portrait-art.generated.ts（PORTRAIT_ART 登记表，manifest 引用）。
 *
 * 登记表只依据 public/art/portraits 下实际存在的成品生成；
 * 母版缺失的武将不登记，界面自动回退程序肖像（src/ui/portrait.ts）。
 *
 * 用法：
 *   node --import tsx tools/build-portrait-art.ts           # 增量：跳过已存在的成品
 *   node --import tsx tools/build-portrait-art.ts --force   # 全量重转
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGame } from '../src/core/data';

const ROOT = join(import.meta.dirname, '..');
const SRC_DIR = join(ROOT, 'images/portraits/all');
const OUT_DIR = join(ROOT, 'public/art/portraits');
const REGISTRY = join(ROOT, 'src/ui/art/portrait-art.generated.ts');
const SIZE = 384;
const BUDGET = 100 * 1024;
/** 质量阶梯：先高质量，超预算逐档下调 */
const QUALITIES = [88, 80, 70];
const AUTHOR = 'h3y-image · xiaodun-qwen-image-2.1 文生图';
const LICENSE = '自建生图服务产出，供《烽火逐鹿》项目使用';

const force = process.argv.includes('--force');
// 英雄集结包含共用武将及荆南三名专属人物。
const generals = Object.values(createGame(undefined, 'heroes').generals).sort((a, b) => a.id.localeCompare(b.id));

// 1. 母版齐全性检查：缺一张就整体失败，避免登记半套资源
const missing = generals.filter(g => !existsSync(join(SRC_DIR, `${g.id}.png`)));
if (missing.length > 0) {
  console.error(`缺少母版 ${missing.length} 名：${missing.map(g => `${g.id}(${g.name})`).join('、')}`);
  console.error('先运行 npx tsx images/portraits/gen-all.ts --only <ids> 补产出图。');
  process.exit(1);
}

mkdirSync(OUT_DIR, { recursive: true });

// 2. 逐张转换：cwebp 384×384，母版 alpha 全不透明故去 alpha 通道
let converted = 0, skipped = 0;
const oversize: string[] = [];
for (const [i, g] of generals.entries()) {
  const out = join(OUT_DIR, `${g.id}.webp`);
  if (existsSync(out) && !force) { skipped++; continue; }
  let lastSize = 0;
  for (const q of QUALITIES) {
    execFileSync('cwebp', ['-quiet', '-q', String(q), '-resize', String(SIZE), String(SIZE), '-m', '6', '-noalpha', join(SRC_DIR, `${g.id}.png`), '-o', out]);
    lastSize = statSync(out).size;
    if (lastSize <= BUDGET) break;
  }
  if (lastSize > BUDGET) oversize.push(`${g.id}(${Math.round(lastSize / 1024)}KB)`);
  converted++;
  if (converted % 50 === 0) console.log(`已转换 ${converted}/${generals.length}`);
}

// 3. 复核成品：全部存在且非空，登记表按实际文件生成
const files = readdirSync(OUT_DIR).filter(f => f.endsWith('.webp'));
const broken = generals.filter(g => {
  const p = join(OUT_DIR, `${g.id}.webp`);
  return !existsSync(p) || statSync(p).size === 0;
});
if (broken.length > 0) {
  console.error(`成品缺失或为空 ${broken.length} 名：${broken.map(g => g.id).join('、')}`);
  process.exit(1);
}
const orphans = files.map(f => f.replace(/\.webp$/, '')).filter(id => !generals.some(g => g.id === id));

const entries = generals.map(g =>
  `  ${JSON.stringify(g.id)}: { src: '/art/portraits/${g.id}.webp', author: ${JSON.stringify(AUTHOR)}, license: ${JSON.stringify(LICENSE)} },`
).join('\n');
writeFileSync(REGISTRY, `/** 由 tools/build-portrait-art.ts 依据 public/art/portraits 实际成品自动生成，勿手工编辑。
 *  重新生成：node --import tsx tools/build-portrait-art.ts [--force] */
export const PORTRAIT_ART_GENERATED = {
${entries}
} as const;
`);

const total = generals.reduce((sum, g) => sum + statSync(join(OUT_DIR, `${g.id}.webp`)).size, 0);
console.log(`完成：登记 ${generals.length} 名，本次转换 ${converted}，跳过 ${skipped}；合计 ${(total / 1024 / 1024).toFixed(1)}MB，最大 ${Math.max(...generals.map(g => statSync(join(OUT_DIR, `${g.id}.webp`)).size)) / 1024 | 0}KB`);
if (oversize.length) console.error(`超 100KB 预算：${oversize.join('、')}`);
if (orphans.length) console.log(`提示：成品目录存在未登记武将的旧文件 ${orphans.join('、')}（不影响运行）`);
console.log(`登记表：${REGISTRY}`);