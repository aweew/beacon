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
  dialog.className = 'encounter-dialog tac-dialog'; dialog.setAttribute('aria-label', '奇遇');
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
    dialog.innerHTML = `<header class="tac-dialog-header"><h1>奇遇</h1><button type="button" class="tac-dialog-close" data-close aria-label="关闭">×</button></header>
      <div class="encounter-scroll"><p role="status" class="encounter-result">${entityText(result)}</p>
      ${visit && person ? `<section class="encounter-person">${asset ? `<img src="${esc(asset.src)}" alt="${esc(person.name)}" />` : ''}<div class="encounter-identity"><h3>${entityText(person.name)}<span class="encounter-role">${esc(person.role)}</span></h3><p class="encounter-meta"><button type="button" class="encounter-location" data-locate="${esc(visit.cityId)}" aria-label="前往${esc(game.cities[visit.cityId].name)}">${esc(game.cities[visit.cityId].name)} ↗</button><span>余${visit.arrival + 3 - encounterMonth(game)}个月</span></p><p class="encounter-note">${visit.actorId ? `${entityText(game.generals[visit.actorId]?.name ?? '武将')}已拜访 · 本月行动已用` : '拜访消耗武将本月行动，不耗军令'}</p></div></section>
      ${!visit.actorId ? `<label class="encounter-actor">拜访武将<select aria-label="拜访武将">${actors.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select></label>${!actors.length ? '<p>无可用武将，调将或下月再访。</p>' : ''}` : `<div class="encounter-services">${visit.offers.map((offer, i) => {
        const x = encounterService(game, visit, offer);
        return `<button type="button" data-service="${i}" ${canAct && x.valid && x.affordable ? '' : 'disabled'}><b>${esc(x.label)}<span aria-hidden="true">›</span></b><span>${x.valid ? esc(x.detail) : '已失效'}${x.valid && !x.affordable ? ' · 钱粮不足' : ''}</span></button>`;
      }).join('')}</div>`}` : '<p>此次奇遇已结束。</p>'}
      </div>
      <footer class="tac-dialog-actions">${visit?.actorId ? `<button type="button" data-leave ${canAct ? '' : 'disabled'} title="结束此次奇遇，不耗钱粮">辞别</button>` : ''}<button type="button" data-close>${visit ? '稍后' : '关闭'}</button>${visit && !visit.actorId ? `<button type="button" class="tac-primary" data-begin ${actors.length && canAct ? '' : 'disabled'}>拜访</button>` : ''}</footer>`;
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
