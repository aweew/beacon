/**
 * 五维雷达图：纯 SVG 字符串生成，零 DOM 依赖（可无头测试）。
 * 轴自正上方起顺时针排布；网格线每 25% 一环；
 * 基础值与实际值不同（宝物加成）时，另绘虚线基础多边形作对照。
 */

export interface RadarAxis {
  /** 维度名，如「统率」 */
  label: string;
  /** 实际值 0–max */
  value: number;
  /** 基础值；与 value 不同时绘制虚线基础多边形 */
  base?: number;
}

export interface RadarOpts {
  axes: RadarAxis[];
  /** 满分值，默认 100 */
  max?: number;
  /** 画布宽（viewBox），高 = 宽 × 0.92，默认 260 */
  width?: number;
  /** svg 附加类名 */
  cls?: string;
  /** 读屏说明，默认「五维雷达图」 */
  ariaLabel?: string;
}

/** 绢本配色（与 styles.css 主题变量同值；通过 var 允许局部主题覆盖，独立查看也不失真） */
const C = {
  grid: 'var(--radar-grid, #b6a683)',
  gridOuter: 'var(--radar-grid-outer, #8a7a5c)',
  seal: 'var(--radar-seal, #a83a26)',
  sealFill: 'var(--radar-seal-fill, rgba(168, 58, 38, 0.20))',
  base: 'var(--radar-base, #7c6f56)',
  label: 'var(--radar-label, #524734)',
  dotEdge: 'var(--radar-dot-edge, #e9dfc0)',
};

/** 第 i 根轴（共 n 根，自正上方顺时针）上半径 r 处的点 */
function polar(cx: number, cy: number, r: number, i: number, n: number): { x: number; y: number } {
  const a = ((i * 360) / n - 90) * (Math.PI / 180);
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

function ringPoints(cx: number, cy: number, r: number, n: number): string {
  return Array.from({ length: n }, (_, i) => {
    const p = polar(cx, cy, r, i, n);
    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }).join(' ');
}

function pts(points: { x: number; y: number }[]): string {
  return points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

export function radarSVG(opts: RadarOpts): string {
  const { axes, max = 100, width = 260, cls = '', ariaLabel = '五维雷达图' } = opts;
  const n = axes.length;
  if (n < 3) throw new Error('雷达图至少需要 3 根轴');
  const height = Math.round(width * 0.92);
  const cx = width / 2;
  const cy = height / 2;
  const R = Math.min(width * 0.34, height / 2 - 26); // 预留轴标签位，窄画布下仍不裁切

  let grid = '';
  for (const f of [0.25, 0.5, 0.75, 1]) {
    const outer = f === 1;
    grid += `<polygon points="${ringPoints(cx, cy, R * f, n)}" fill="none" stroke="${outer ? C.gridOuter : C.grid}" stroke-width="${outer ? 1.4 : 0.9}" opacity="${outer ? 0.9 : 0.6}"/>`;
  }
  let spokes = '';
  for (let i = 0; i < n; i++) {
    const p = polar(cx, cy, R, i, n);
    spokes += `<line x1="${cx}" y1="${cy}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}" stroke="${C.grid}" stroke-width="0.8" opacity="0.55"/>`;
  }

  const valuePt = (v: number, i: number): { x: number; y: number } =>
    polar(cx, cy, (Math.max(0, Math.min(max, v)) / max) * R, i, n);

  const hasBase = axes.some((ax) => ax.base !== undefined && ax.base !== ax.value);
  const basePoly = hasBase
    ? `<polygon class="radar-poly radar-base" points="${pts(axes.map((ax, i) => valuePt(ax.base ?? 0, i)))}" fill="none" stroke="${C.base}" stroke-width="1.3" stroke-dasharray="5 4" opacity="0.85"/>`
    : '';
  const effPoly = `<polygon class="radar-poly radar-eff" points="${pts(axes.map((ax, i) => valuePt(ax.value, i)))}" fill="${C.sealFill}" stroke="${C.seal}" stroke-width="2" stroke-linejoin="round"/>`;

  const dots = axes
    .map((ax, i) => {
      const p = valuePt(ax.value, i);
      return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.6" fill="${C.seal}" stroke="${C.dotEdge}" stroke-width="1"/>`;
    })
    .join('');

  // 轴标签两行：维度名 + 数值；依方位定对齐与纵偏，避免压线出界
  const labels = axes
    .map((ax, i) => {
      const p = polar(cx, cy, R + 14, i, n);
      const a = ((i * 360) / n - 90) * (Math.PI / 180);
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const anchor = Math.abs(cos) < 0.35 ? 'middle' : cos > 0 ? 'start' : 'end';
      const dy = sin < -0.5 ? -4 : sin > 0.5 ? 10 : 3;
      const x = p.x.toFixed(1);
      const y1 = (p.y + dy).toFixed(1);
      const y2 = (p.y + dy + 13).toFixed(1);
      return `<text class="radar-label" text-anchor="${anchor}" fill="${C.label}" font-size="11.5"><tspan x="${x}" y="${y1}">${ax.label}</tspan><tspan class="radar-val" x="${x}" y="${y2}" fill="${C.seal}" font-weight="bold">${ax.value}</tspan></text>`;
    })
    .join('');

  return `<svg class="radar-svg ${cls}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${ariaLabel}">${grid}${spokes}${basePoly}${effPoly}${dots}${labels}</svg>`;
}