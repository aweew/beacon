import { EventDef, applyEventChoice } from '../core/events';
import { GameState, TreasureDef } from '../core/types';
import { KIND_LABEL, RARITY } from './labels';
import { sfx } from './audio';
import { bindBackdropDismiss } from './dialog-focus';

/** 出土宝物演出 */
export function showTreasureFound(overlayRoot: HTMLElement, def: TreasureDef): void {
  const r = RARITY[def.rarity];
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <div class="modal treasure-found ${r.cls}">
      <div class="tf-rays"></div>
      <div class="tf-seal">宝</div>
      <div class="tf-rarity">${r.label}出土</div>
      <div class="tf-name">${def.name}</div>
      <div class="tf-meta">${KIND_LABEL[def.kind] ?? def.kind} · ${def.desc}</div>
      <div class="tf-lore">${def.lore}</div>
      <div class="btnrow"><button id="btn-treasure-ok" class="primary">存入府库</button></div>
    </div>`;
  overlayRoot.appendChild(overlay);
  overlay.querySelector('#btn-treasure-ok')!.addEventListener('click', () => overlay.remove());
  bindBackdropDismiss(overlay, () => overlay.remove());
}

/** 月度事件弹窗 */
export function showEventModal(
  overlayRoot: HTMLElement,
  s: GameState,
  ev: EventDef,
  onDone: (msg: string) => void,
): Promise<void> {
  return new Promise<void>((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="modal event-modal">
        <div class="ev-seal">事</div>
        <h2>${ev.title}</h2>
        <p class="ev-desc">${ev.desc}</p>
        <div class="ev-choices">
          ${ev.choices
            .map(
              (c, i) =>
                `<button class="event-choice" data-i="${i}"><b>${c.label}</b><i>${c.desc}</i></button>`,
            )
            .join('')}
        </div>
      </div>`;
    overlayRoot.appendChild(overlay);
    overlay.querySelectorAll<HTMLButtonElement>('.event-choice').forEach((b) => {
      b.addEventListener('click', () => {
        const msg = applyEventChoice(s, ev, Number(b.dataset.i));
        overlay.remove();
        sfx.confirm();
        onDone(msg);
        resolve();
      });
    });
  });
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
        <p>${body}</p>
        <button class="primary" id="btn-restart">再开一局</button>
      </div>
    </div>`;
  overlayRoot.appendChild(overlay);
  overlay.querySelector('#btn-restart')!.addEventListener('click', () => {
    overlay.remove();
    onRestart();
  });
}
