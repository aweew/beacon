/** 宝物图鉴画登记：成品由 images/treasures/gen.sh 生成于 public/art/treasures/<id>.webp。
 *  图片缺失或加载失败时回退为种类字印章，界面不出现破图。 */
import { TreasureDef } from '../../core/types';
import { escapeHtml, KIND_LABEL, RARITY } from '../labels';

/** 图鉴画路径（Vite public 目录直接映射） */
export const treasureArtPath = (defId: string): string => `/art/treasures/${defId}.webp`;

/** 图鉴画 HTML：固定方框内嵌图，data-kind-seal 供加载失败时回退 */
export function treasureArtHTML(def: TreasureDef, size = 88): string {
  const seal = KIND_LABEL[def.kind] ?? '宝';
  return `<span class="treasure-art ${RARITY[def.rarity].cls}" style="width:${size}px;height:${size}px">`
    + `<img src="${treasureArtPath(def.id)}" alt="${escapeHtml(def.name)}图鉴" loading="lazy" draggable="false" data-kind-seal="${escapeHtml(seal)}"></span>`;
}

/** 为容器内所有图鉴画绑定失败回退：图裂时换成种类字印章 */
export function bindTreasureArt(root: ParentNode): void {
  root.querySelectorAll<HTMLImageElement>('img[data-kind-seal]').forEach((img) => {
    img.addEventListener('error', () => {
      const seal = img.ownerDocument.createElement('i');
      seal.className = 'tr-kind-seal';
      seal.textContent = img.dataset.kindSeal ?? '宝';
      img.replaceWith(seal);
    }, { once: true });
  });
}