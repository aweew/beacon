import type { GameState } from '../core/types';
import { activeEncounter, clueValid, encounterActors, encounterMonth, encounterService, type EncounterVisit, type Service } from '../core/encounters';
import { SPECIAL_CHARACTERS } from '../core/special-characters';
import { TREASURES } from '../core/data';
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
/** 军令台始终可以打开记录，有访客时标明地点与剩余期限 */
export const encounterButtonText = (s: GameState): string => {
  const v = activeEncounter(s);
  return v ? `${v.actorId ? '继续会面' : '拜访'}·${SPECIAL_CHARACTERS[v.id].name}` : '访客与线索';
};
/** 两种游戏入口共用会面界面，关闭只收起，不结算也不重抽 */
export const openEncounterDialog = (ctx: EncounterDialogContext): void => {
  ctx.root.querySelector('.encounter-dialog')?.remove();
  const previous = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = 'encounter-dialog'; dialog.setAttribute('aria-label', '访客与线索');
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
    dialog.innerHTML = `<header><h2>访客与线索</h2><button type="button" data-close aria-label="关闭">×</button></header>
      <div class="encounter-scroll"><p role="status" class="encounter-result">${esc(result)}</p>
      ${visit && person ? `<section class="encounter-person">${asset ? `<img src="${esc(asset.src)}" alt="${esc(person.name)}" />` : ''}<div><h3>${esc(person.name)} · ${esc(person.role)}</h3><p>${esc(game.cities[visit.cityId].name)} · 尚停留${visit.arrival + 3 - encounterMonth(game)}个月</p><p>${visit.actorId ? `${esc(game.generals[visit.actorId]?.name ?? '武将')}已到访，本月行动已消耗。关闭后可继续。` : '派本城未行动武将拜访，消耗其本月行动；不另耗行动力。'}</p><button type="button" data-locate="${esc(visit.cityId)}">前往城池</button></div></section>
      ${!visit.actorId ? `<label class="encounter-actor">拜访武将<select aria-label="拜访武将">${actors.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select></label>${!actors.length ? '<p>本城没有可拜访的武将，请调将或下月再来。</p>' : ''}` : `<div class="encounter-services">${visit.offers.map((offer, i) => {
        const x = encounterService(game, visit, offer);
        return `<button type="button" data-service="${i}" ${canAct && x.valid && x.affordable ? '' : 'disabled'}><b>${esc(x.label)}</b><span>${x.valid ? esc(x.detail) : '目标或收益已失效'}${x.valid && !x.affordable ? ' · 本城钱粮不足' : ''}</span></button>`;
      }).join('')}</div>`}` : '<p>暂无来访人物。留意月初传闻，也可在搜访中偶遇。</p>'}
      <section class="encounter-clues"><h3>已获线索</h3>${(game.encounters?.clues ?? []).map(clue => {
        const valid = clueValid(game, clue), name = clue.kind === 'talent' ? game.generals[clue.target]?.name : TREASURES[game.treasures[clue.target]?.defId]?.name;
        return `<p>${Math.floor(clue.month / 12)}年${clue.month % 12 + 1}月 · ${esc(name ?? '')} · ${esc(game.cities[clue.cityId]?.name ?? '')} ${valid ? (game.cities[clue.cityId]?.owner === game.playerFaction ? '可继续搜寻' : '当前不在我方领地') : '线索已失效'} ${valid ? `<button type="button" data-locate="${esc(clue.cityId)}">定位</button>` : ''}</p>`;
      }).join('') || '<p>拜访隐士、奇人后可在这里查看线索。</p>'}</section></div>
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
