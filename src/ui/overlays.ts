import { entityText } from './entity-text';
import { TreasureDef } from '../core/types';
import { KIND_LABEL, RARITY } from './labels';
import { bindBackdropDismiss } from './dialog-focus';
import { bindTreasureArt, treasureArtHTML } from './art/treasure-art';

/** 出土宝物演出 */
export function showTreasureFound(overlayRoot: HTMLElement, def: TreasureDef): void {
  const r = RARITY[def.rarity];
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <div class="modal treasure-found ${r.cls}">
      <div class="tf-rays"></div>
      <div class="tf-art">${treasureArtHTML(def, 128)}</div>
      <div class="tf-rarity">${r.label}出土</div>
      <div class="tf-name">${entityText(def.name)}</div>
      <div class="tf-meta">${KIND_LABEL[def.kind] ?? def.kind} · ${def.desc}</div>
      <div class="tf-lore">${entityText(def.lore)}</div>
      <div class="btnrow"><button id="btn-treasure-ok" class="primary">存入府库</button></div>
    </div>`;
    overlayRoot.appendChild(overlay);
    bindTreasureArt(overlay);
    overlay.querySelector('#btn-treasure-ok')!.addEventListener('click', () => overlay.remove());
  bindBackdropDismiss(overlay, () => overlay.remove());
}

/** 终局钤印 */
export function showEndgame(
  overlayRoot: HTMLElement,
  win: boolean,
  title: string,
  body: string,
  onRestart: () => void,
): void {
  if (overlayRoot.childElementCount > 0) return;
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <div class="modal">
      <div class="endgame ${win ? 'win' : 'lose'}">
        <div class="end-seal">${win ? '鼎' : '旗'}</div>
        <h1>${title}</h1>
        <p>${entityText(body).replace(/\n/g, '<br/>')}</p>
        <button class="primary" id="btn-restart">再开一局</button>
      </div>
    </div>`;
  overlayRoot.appendChild(overlay);
  overlay.querySelector('#btn-restart')!.addEventListener('click', () => {
    overlay.remove();
    onRestart();
  });
}
