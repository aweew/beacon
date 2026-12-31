/** 已验收的军令场景画登记表：键与 createActionDialog 的 action 一致（寻宝两键共用一张）。
 *  成品位于 public/art/actions/，由 images/action-art/gen.sh 生成后人工验收登记；
 *  尚未产出的动作不登记，弹窗自动回退原有矢量过程场景。 */
export const ACTION_ART: Readonly<Record<string, string>> = {
  commerce: 'art/actions/commerce.jpg',
  agriculture: 'art/actions/agriculture.jpg',
  defense: 'art/actions/defense.jpg',
  settle: 'art/actions/settle.jpg',
  conscript: 'art/actions/conscript.jpg',
  reserve: 'art/actions/reserve.jpg',
  train: 'art/actions/train.jpg',
  drill: 'art/actions/train.jpg',
  search: 'art/actions/search.jpg',
  treasure: 'art/actions/treasure.jpg',
  seektreasure: 'art/actions/treasure.jpg',
  enlist: 'art/actions/enlist.jpg',
  recruit: 'art/actions/recruit.jpg',
  research: 'art/actions/research.jpg',
  advisor: 'art/actions/advisor.jpg',
};

const unavailable = new Set<string>();

const preloading = new Set<string>();

/** 选择可用场景画；加载失败后本次会话回退矢量场景 */
export const actionArt = (action: string): string | undefined => {
  const src = ACTION_ART[action];
  return src && !unavailable.has(src) ? src : undefined;
};

/** 空闲预取并预解码全部场景画：把下载与解码成本从弹窗打开那一刻移走，
 *  军令弹窗打开时图已就绪，不再现拉现解码；失败不登记，留给挂载点按真实加载结果回退 */
export const preloadActionArt = (): void => {
  for (const src of new Set(Object.values(ACTION_ART))) {
    if (preloading.has(src) || unavailable.has(src)) continue;
    preloading.add(src);
    const image = new Image();
    image.decoding = 'async';
    image.src = src;
    image.decode?.().catch(() => {});
  }
};

/** 捕获场景画加载失败：登记不可用并移除图片与画景标记，露出下层矢量过程场景 */
export const mountActionArtFallback = (root: HTMLElement): void => {
  root.addEventListener('error', event => {
    const target = event.target;
    if (!(target instanceof Element) || !target.matches('img[data-action-art]')) return;
    const src = target.getAttribute('src');
    if (src) unavailable.add(src);
    target.closest('.action-scene')?.classList.remove('action-scene-art');
    target.remove();
  }, true);
};
