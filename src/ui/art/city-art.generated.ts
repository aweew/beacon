/** 已验收的近景城池位图登记表：键与 CITY_TIERS 的 tier id 一致（small/medium/large/mega）。
 *  成品位于 public/art/cities/，由 images/city-art/gen.sh 生成、人工验收抠图后登记；
 *  位图只在近景层（视野宽 ≤ SCENERY_VIEW_WIDTH）替代矢量城体，势力识别仍由叠放的
 *  cityFlag 旗帜、城名牌与选中光环负责，图本身是中性别名母版。
 *  未登记或加载失败的城池自动回退原矢量城；变体多于 1 张时按城池 id 哈希挑选。 */
export interface CityArtVariant {
  /** webp 成品路径（相对 public/） */
  src: string;
  /** 成品原始像素尺寸：挂载点按显示宽等比换算高度用 */
  width: number;
  height: number;
}

/** 城池等级 → 已验收变体列表；每等暂定 1 张母版，补变体后在此追加 */
export const CITY_ART: Readonly<Record<string, readonly CityArtVariant[]>> = {
  small: [{ src: 'art/cities/small-3.webp', width: 900, height: 619 }],
  medium: [{ src: 'art/cities/medium-3.webp', width: 900, height: 680 }],
  large: [{ src: 'art/cities/large-3.webp', width: 900, height: 622 }],
  mega: [{ src: 'art/cities/mega-3.webp', width: 900, height: 687 }],
};

/** 各等级的挂载元数据：显示宽相对格宽的倍数，与势力旗杆在成品图上的落点（宽/高比例）。
 *  旗杆落点按母版里最高建筑的屋脊估标，浏览器实拍后如有出入在此微调。 */
export interface CityArtMeta {
  /** 显示宽 = 格宽 × 该倍数，再由地图侧夹取上下限 */
  cellFactor: number;
  /** 旗杆脚落在成品图上的位置：横向、纵向占比（0-1，纵从图顶起算） */
  flagX: number;
  flagY: number;
}

export const CITY_ART_META: Readonly<Record<string, CityArtMeta>> = {
  small: { cellFactor: 1.9, flagX: .46, flagY: .21 },
  medium: { cellFactor: 2.2, flagX: .5, flagY: .27 },
  large: { cellFactor: 2.6, flagX: .6, flagY: .21 },
  mega: { cellFactor: 3, flagX: .52, flagY: .18 },
};

const unavailable = new Set<string>();

const preloading = new Set<string>();

/** 按城池 id 稳定挑选变体：同一座城每局用同一张，避免回合间跳图 */
export const cityArt = (tier: string, seed: string): CityArtVariant | undefined => {
  const variants = CITY_ART[tier];
  if (!variants || variants.length === 0) return undefined;
  const pick = variants.length === 1 ? variants[0]
    : variants[Array.from(seed).reduce((v, ch) => (v * 31 + ch.charCodeAt(0)) >>> 0, 0) % variants.length];
  return pick && !unavailable.has(pick.src) ? pick : undefined;
};

/** 空闲预取并预解码全部城池位图：把下载与解码成本移出近景渲染；失败不登记，挂载点按真实加载结果回退矢量 */
export const preloadCityArt = (): void => {
  for (const variants of Object.values(CITY_ART)) {
    for (const variant of variants) {
      if (preloading.has(variant.src) || unavailable.has(variant.src)) continue;
      preloading.add(variant.src);
      const image = new Image();
      image.decoding = 'async';
      image.onerror = () => unavailable.add(variant.src);
      image.src = variant.src;
      image.decode?.().catch(() => {});
    }
  }
};
