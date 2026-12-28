import type { Ground } from '../../core/tactical/types';
import { PORTRAIT_ART_GENERATED } from './portrait-art.generated';

/** 灰绿绢本舆图基础色；远近景共用，操作状态由独立覆盖层表达 */
export const MAP_PALETTE: Record<Ground, string> = {
  plain: '#e5e8d9', forest: '#b8cbb4', hill: '#d3cfb6', mountain: '#a5b5a1', water: '#a0cbd0',
};

/** 原画成品必须使用本地资源，裁切后保留完整头像安全区 */
export interface PortraitAsset {
  src: string;
  author: string;
  license: string;
}

/** 已验收原画登记表：由 tools/build-portrait-art.ts 依据 public/art/portraits 实际成品生成；
 *  尚未产出的原画不在表内，不使用虚构路径，界面自动回退程序肖像 */
export const PORTRAIT_ART: Readonly<Record<string, PortraitAsset>> = PORTRAIT_ART_GENERATED;

const unavailable = new Set<string>();

/** 选择可用原画；加载失败后本次会话使用程序肖像 */
export const portraitAsset = (id: string): PortraitAsset | undefined => {
  const asset = PORTRAIT_ART[id];
  return asset && !unavailable.has(asset.src) ? asset : undefined;
};

const preloads = new Map<string, Promise<void>>();
const preloaded = new Set<string>();

/** 支持图片预解码的环境（真实浏览器）：预解码后插入 DOM 时原画即可随首帧渲染，
 *  消除「程序肖像先亮一帧再跳成原画」的闪烁；jsdom 等不加载图片的测试环境走同步路径 */
const canPredecode = typeof HTMLImageElement !== 'undefined' && 'decode' in HTMLImageElement.prototype;

/** 详情大肖像是否需要等待原画预解码：已登记原画且尚未预解码完成时才为真 */
export const portraitArtPending = (id: string): boolean => {
  const asset = portraitAsset(id);
  return canPredecode && !!asset && !preloaded.has(asset.src);
};

/** 预取并预解码武将原画：就绪后调用方再渲染详情，原画与弹窗同帧可见；
 *  加载失败立即就绪，仍由 mountArtFallback 按真实加载结果回退程序肖像 */
export const preloadPortraitArt = (id: string): Promise<void> => {
  const asset = portraitAsset(id);
  if (!asset) return Promise.resolve();
  let promise = preloads.get(asset.src);
  if (!promise) {
    promise = new Promise<void>((resolve) => {
      const settle = (): void => { preloaded.add(asset.src); resolve(); };
      const image = new Image();
      image.decoding = 'async';
      image.onload = settle;
      image.onerror = settle;
      image.src = asset.src;
      image.decode?.().then(settle, settle);
    });
    preloads.set(asset.src, promise);
  }
  return promise;
};

/** 捕获动态 SVG 图片失败，移去覆盖图后露出矢量地形或回退肖像 */
export const mountArtFallback = (root: HTMLElement): void => {
  root.addEventListener('error', event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.matches('image[data-terrain-art], img[data-city-thumbnail], image[data-city-art]')) {
      if (target.matches('image')) target.nextElementSibling?.removeAttribute('display');
      target.remove();
      return;
    }
    if (!target.matches('image[data-portrait-art]')) return;
    const src = target.getAttribute('href');
    if (src) unavailable.add(src);
    target.remove();
  }, true);
};

/** 仅用于视觉变化的稳定散列，完全独立于游戏随机数 */
export const artVariant = (q: number, r: number, count: number): number =>
  ((Math.imul(q, 73856093) ^ Math.imul(r, 19349663)) >>> 0) % count;
