import { reducedMotion } from '../fx';
import { escapeHtml } from '../labels';
import type { StructureFlagLayout } from './atlas';

const STRIPS = 16;
const FRAMES = 32;
const DURATION = 6;
const HEIGHT = 16;

interface ClothPoint { y: number; slope: number }

/** 旗根固定，主波与细褶沿布面向外传播；低风时略微下垂
 * @param u 从旗杆到旗尾的归一化位置
 * @param time 周期内的相位
 * @returns 布面高度和局部斜率（用于同向光照）
 */
const clothPoint = (u: number, time: number): ClothPoint => {
  const wind = .78 + .22 * Math.sin(time);
  const phase = u * Math.PI * 2.2 - time * 2;
  const ripple = u * Math.PI * 4.4 - time * 4 + .8;
  const amplitude = 1.65 * wind;
  const sag = 1.3 + .8 * (1 - wind);
  return {
    y: sag * u * u + amplitude * u * Math.sin(phase) + .28 * u * u * Math.sin(ripple),
    slope: 2 * sag * u + amplitude * (Math.sin(phase) + u * Math.PI * 2.2 * Math.cos(phase))
      + .28 * (2 * u * Math.sin(ripple) + u * u * Math.PI * 4.4 * Math.cos(ripple)),
  };
};

/** 数值压缩到 SVG 足够的精度，控制每座城的动画体积 */
const number = (value: number): string => String(Math.round(value * 1000) / 1000);

/** 城头布旗：颜色、姓氏与缝边共用分片形变，避免文字浮在旗面上
 * @param color 势力颜色
 * @param surname 主公姓氏，兼容复姓
 * @param seed 城池稳定标识，用于错开各城风相位，不消耗游戏随机数
 * @param layout 与建筑共用坐标空间的旗杆落点、高度与旗面比例
 * @returns 无独立计时器、无滤镜的 SVG 旗杆和布旗
 */
export const cityFlag = (color: string, surname: string, seed: string, layout: StructureFlagLayout): string => {
  const width = surname.length > 1 ? 28 : 20;
  const stripWidth = width / STRIPS;
  const still = typeof window === 'undefined' || reducedMotion();
  const hash = Array.from(seed).reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 0);
  const phase = (hash % 997) / 997 * Math.PI * 2;
  const frames = Array.from({ length: still ? 1 : FRAMES }, (_, i) =>
    Array.from({ length: STRIPS + 1 }, (_, j) => clothPoint(j / STRIPS, phase + i / FRAMES * Math.PI * 2)));

  /** 所有分片使用同一时间轴，循环终点回到首帧 */
  const animation = (attribute: string, values: string[], transform = ''): string => {
    if (still) return '';
    const tag = transform ? 'animateTransform' : 'animate';
    return `<${tag} attributeName="${attribute}" ${transform ? `type="${transform}"` : ''} values="${[...values, values[0]].join(';')}" dur="${DURATION}s" repeatCount="indefinite" calcMode="linear"/>`;
  };

  const strips = Array.from({ length: STRIPS }, (_, index) => {
    const x = index * stripWidth;
    const offsets = frames.map(frame => `${number(x)} ${number(frame[index].y)}`);
    const angles = frames.map(frame => number(Math.atan2(frame[index + 1].y - frame[index].y, stripWidth) * 180 / Math.PI));
    const shades = frames.map(frame => number(.10 + .075 * Math.tanh(frame[index].slope / width * 2.5)));
    // 轻微重叠消除缩放时的抗锯齿白缝；文字与布面一起裁切，旗根保持原位。
    const sliceWidth = stripWidth + (index < STRIPS - 1 ? .035 : 0);
    return `<g transform="translate(${offsets[0]})">${animation('transform', offsets, 'translate')}
      <g transform="skewY(${angles[0]})">${animation('transform', angles, 'skewY')}
        <svg width="${number(sliceWidth)}" height="${HEIGHT}" viewBox="${number(x)} 0 ${number(sliceWidth)} ${HEIGHT}" overflow="hidden">
          <rect width="${width}" height="${HEIGHT}" fill="${escapeHtml(color)}"/>
          <path d="M0 .4H${width}M0 ${HEIGHT - .4}H${width}M${width - .4} 0V${HEIGHT}" fill="none" stroke="#f2e9d2" stroke-opacity=".7" stroke-width=".55"/>
          <text class="flag-name" x="${width / 2}" y="11.7" style="font-size:11.5px;stroke-width:.35px">${escapeHtml(surname)}</text>
          <rect width="${width}" height="${HEIGHT}" fill="#18251e" opacity="${shades[0]}">${animation('opacity', shades)}</rect>
        </svg>
      </g>
    </g>`;
  }).join('');

  return `<g class="city-flag" transform="translate(${layout.x} ${layout.y})" pointer-events="none" aria-hidden="true">
    <path d="M0 0V${-layout.poleHeight - 1}" fill="none" stroke="#5c6e59" stroke-width="1.2"/>
    <path d="M-1.3 0h2.6" stroke="#5c6e59" stroke-width=".8"/>
    <g transform="translate(.6 ${-layout.poleHeight}) scale(${layout.clothScale})">${strips}<path d="M0 0V${HEIGHT}" stroke="#e2d8bb" stroke-width=".7"/></g>
  </g>`;
};
