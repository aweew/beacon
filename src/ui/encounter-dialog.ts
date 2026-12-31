import { entityText } from './entity-text';
import type { GameState } from '../core/types';
import { activeEncounter, encounterActors, encounterMonth, encounterService, type EncounterVisit, type Service } from '../core/encounters';
import { SPECIAL_CHARACTERS } from '../core/special-characters';
import { portraitAsset } from './art/manifest';
import { escapeHtml as esc } from './labels';
import { focusDialog, openDialog } from './dialog-focus';

interface EncounterDialogContext {
  root: HTMLElement;
  game: () => GameState;
  begin: (visit: EncounterVisit, actorId: string) => { ok: boolean; msg: string };
  choose: (visit: EncounterVisit, service: Service | 'leave') => { ok: boolean; msg: string };
  locate: (cityId: string) => void;
  canAct?: () => boolean;
}
/** 两种游戏入口共用会面界面，关闭只收起，不结算也不重抽 */
export const openEncounterDialog = (ctx: EncounterDialogContext): void => {
  ctx.root.querySelector('.encounter-dialog')?.remove();
  const previous = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = 'encounter-dialog'; dialog.setAttribute('aria-label', '奇遇');
  ctx.root.append(dialog);
  let result = '', closed = false;
  /** 恢复仍在页面内的原焦点 */
  const close = (): void => { if (closed) return; closed = true; dialog.remove(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  /** 重新读取战局显示真实收益和失效记录 */
  const render = (): void => {
    const game = ctx.game(), visit = activeEncounter(game);
    const person = visit && SPECIAL_CHARACTERS[visit.id];
    const asset = visit && portraitAsset(visit.id);
    const actors = visit ? encounterActors(game, visit.cityId) : [];
    const canAct = !game.winner && (ctx.canAct?.() ?? true);
    dialog.innerHTML = `<header><h2>奇遇</h2><button type="button" data-close aria-label="关闭">×</button></header>
      <div class="encounter-scroll"><p role="status" class="encounter-result">${entityText(result)}</p>
      ${visit && person ? `<section class="encounter-person">${asset ? `<img src="${esc(asset.src)}" alt="${esc(person.name)}" />` : ''}<div><h3>${entityText(person.name)} · ${esc(person.role)}</h3><p>${entityText(game.cities[visit.cityId].name)} · 尚停留${visit.arrival + 3 - encounterMonth(game)}个月</p><p>${visit.actorId ? `${entityText(game.generals[visit.actorId]?.name ?? '武将')}已到访，本月行动已消耗。可在结束回合前继续处理。` : '派本城未行动武将拜访，消耗其本月行动；不另耗行动力。'}</p><button type="button" data-locate="${esc(visit.cityId)}">前往城池</button></div></section>
      ${!visit.actorId ? `<label class="encounter-actor">拜访武将<select aria-label="拜访武将">${actors.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select></label>${!actors.length ? '<p>本城没有可拜访的武将，请调将或下月再来。</p>' : ''}` : `<div class="encounter-services">${visit.offers.map((offer, i) => {
        const x = encounterService(game, visit, offer);
        return `<button type="button" data-service="${i}" ${canAct && x.valid && x.affordable ? '' : 'disabled'}><b>${esc(x.label)}</b><span>${x.valid ? esc(x.detail) : '目标或收益已失效'}${x.valid && !x.affordable ? ' · 本城钱粮不足' : ''}</span></button>`;
      }).join('')}</div>`}` : '<p>此次奇遇已结束。</p>'}
      </div>
      <footer>${visit ? visit.actorId ? `<button type="button" data-leave ${canAct ? '' : 'disabled'}>辞别（不耗钱粮）</button>` : `<button type="button" data-begin ${actors.length && canAct ? '' : 'disabled'}>前往拜访 · 消耗武将行动</button>` : ''}<button type="button" data-close>暂时收起</button></footer>`;
    if (dialog.open) focusDialog(dialog);
    dialog.querySelector('img')?.addEventListener('error', event => (event.target as HTMLElement).remove(), { once: true });
    dialog.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
    dialog.querySelectorAll<HTMLButtonElement>('[data-locate]').forEach(b => b.addEventListener('click', () => { close(); ctx.locate(b.dataset.locate!); }));
    dialog.querySelector('[data-begin]')?.addEventListener('click', () => {
      if (!visit) return;
      result = ctx.begin(visit, dialog.querySelector('select')!.value).msg; render();
    });
    dialog.querySelectorAll<HTMLButtonElement>('[data-service]').forEach(b => b.addEventListener('click', () => {
      if (!visit) return;
      b.disabled = true; result = ctx.choose(visit, visit.offers[Number(b.dataset.service)].service).msg; render();
    }));
    dialog.querySelector('[data-leave]')?.addEventListener('click', () => { if (visit) { result = ctx.choose(visit, 'leave').msg; render(); } });
  };
  dialog.addEventListener('click', event => event.stopPropagation());
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  render(); openDialog(dialog);
};
