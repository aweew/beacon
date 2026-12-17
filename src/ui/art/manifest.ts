import type { Ground } from '../../core/tactical/types';

/** 中性灰绿绢本舆图基础色；远近景共用，操作状态由独立覆盖层表达 */
export const MAP_PALETTE: Record<Ground, string> = {
  plain: '#e1e8e1', forest: '#cddcd0', hill: '#d5dfd2', mountain: '#c5d2cb', water: '#a6c5c8',
};

/** 原画成品必须使用本地资源，裁切后保留完整头像安全区 */
export interface PortraitAsset {
  src: string;
  author: string;
  license: string;
}

/** 已验收原画登记表；尚未产出的原画不使用虚构路径 */
export const PORTRAIT_ART: Readonly<Record<string, PortraitAsset>> = {};

const unavailable = new Set<string>();

/** 选择可用原画；加载失败后本次会话使用程序肖像 */
export const portraitAsset = (id: string): PortraitAsset | undefined => {
  const asset = PORTRAIT_ART[id];
  return asset && !unavailable.has(asset.src) ? asset : undefined;
};

/** 捕获动态 SVG 图片失败，移去覆盖图后露出已渲染的回退肖像 */
export const mountArtFallback = (root: HTMLElement): void => {
  root.addEventListener('error', event => {
    const target = event.target;
    if (!(target instanceof Element) || !target.matches('image[data-portrait-art]')) return;
    const src = target.getAttribute('href');
    if (src) unavailable.add(src);
    target.remove();
  }, true);
};

/** 仅用于视觉变化的稳定散列，完全独立于游戏随机数 */
export const artVariant = (q: number, r: number, count: number): number =>
  ((Math.imul(q, 73856093) ^ Math.imul(r, 19349663)) >>> 0) % count;
