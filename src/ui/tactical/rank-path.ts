import { promotionError } from '../../core/engine';
import { careerFor, careers, holdersOf, initialRankFor, nextRankOf, RANKS, type Career } from '../../core/ranks';
import type { TacticalState } from '../../core/tactical/types';
import type { General } from '../../core/types';
import { openDialog } from '../dialog-focus';
import { escapeHtml } from '../labels';

/** 对比文武两条仕途，只有本人所在路线提供任命入口 */
export const openRankPath = (root: HTMLElement, state: TacticalState, g: General, isServing: boolean,
  appoint: (rankId: string) => void): void => {
  const game = state.game;
  const rank = RANKS[g.rank];
  const route = rank.career ?? careerFor(g);
  const next = nextRankOf(g.rank);
  const isMine = g.faction === game.playerFaction;
  const faction = g.faction ?? game.playerFaction;
  const reason = promotionError(game, g, true);
  const canAppoint = isMine && !reason && !game.winner && state.phase === 'player';
  const status = g.dead ? '已阵亡' : g.captive ? '被俘期间暂停晋升'
    : !isServing ? `入仕初授${RANKS[initialRankFor(g)].name}`
    : !next ? '已达最高官职'
    : reason ?? (isMine ? `功勋达标，可任${next.name}` : '功勋达标，待所属势力任命');
  const dialog = document.createElement('dialog');
  dialog.className = 'tac-dialog rank-path';
  dialog.setAttribute('aria-label', '官职晋升路径');
  dialog.innerHTML = `<header class="tac-dialog-header"><h1>${escapeHtml(g.name)} · ${rank.name}</h1>
    <nav aria-label="查看晋升路线"><button data-career="military">武官</button><button data-career="civil">文官</button></nav>
    <button type="button" class="tac-dialog-close" aria-label="返回武将详情">×</button></header>
    <div class="rank-summary"></div><div class="rank-list" tabindex="0" aria-label="官职阶梯"></div>
    <div class="rank-notes"></div>`;
  root.append(dialog);
  /** 关闭后回到原人物详情，保留名册位置 */
  const close = (): void => {
    if (typeof dialog.close === 'function') dialog.close();
    dialog.remove();
  };
  /** 切换仅供预览，不变更仕途，打开时将现职及下一阶置于可见区域 */
  const show = (career: Career): void => {
    const current = career === route;
    const civil = career === 'civil';
    dialog.querySelectorAll<HTMLButtonElement>('[data-career]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.career === career)));
    const summary = dialog.querySelector('.rank-summary')!;
    summary.innerHTML = current ? `<strong>功勋 ${g.merit}</strong><span>${status}</span>
      ${canAppoint && next ? `<button class="tac-primary">任命为${next.name}</button>` : ''}`
      : `<strong>路线预览</strong><span>此人走${route === 'civil' ? '文官' : '武官'}路线</span>`;
    summary.querySelector('button')?.addEventListener('click', () => {
      if (!dialog.isConnected || !next) return;
      close();
      appoint(next.id);
    });
    const list = dialog.querySelector<HTMLElement>('.rank-list')!;
    list.innerHTML = `<table><thead><tr><th>阶</th><th>官职</th><th>功勋</th><th>基础领兵</th>${civil ? '<th>政治</th>' : ''}<th>月俸</th><th>在任 / 名额</th></tr></thead>
      <tbody>${careers[career].map(row => {
        const holders = row.limit ? holdersOf(game, faction, row) : [];
        const mark = rank.id === row.id ? '当前' : isServing && row === next ? '下阶' : '';
        return `<tr${rank.id === row.id ? ' aria-current="step"' : ''}>
          <td>${row.level}</td><td>${row.name}${mark ? `<small>${mark}</small>` : ''}</td>
          <td>${row.merit}</td><td>${row.cap.toLocaleString('zh-CN')}</td>${civil ? `<td>+${row.politics}</td>` : ''}
          <td>${row.salary} 金</td><td>${row.limit ? `${holders.length} / ${row.limit}` : '不限'}</td></tr>`;
      }).join('')}</tbody></table>`;
    const incumbents = current && next?.limit ? holdersOf(game, faction, next) : [];
    dialog.querySelector('.rank-notes')!.innerHTML = `
      ${incumbents.length ? `<p>${next!.name}在任 · ${incumbents.map(h => escapeHtml(h.name)).join('、')}</p>` : ''}
      <p>初授时，智力或政治高于统率和武力，走文官路线。其余走武官路线。最高初授六阶。</p>
      <p>前 12 阶达标后每月末升一级，后三阶由主公任命。晋升保留功勋，部属忠诚 +3。</p>
      <p>功勋来源 · 兴商、屯田、修城、安民 +3，访得人才或劝降成功 +1，交战 +1，击溃另加 2，占领据点 +5。</p>`;
    const row = list.querySelector<HTMLElement>('[aria-current]');
    const height = list.querySelector('tr')!.offsetHeight;
    const offset = height ? Math.floor(list.clientHeight / height / 2) * height : 0;
    list.scrollTop = row ? Math.max(0, row.offsetTop - offset) : 0;
  };
  dialog.querySelector('.tac-dialog-close')!.addEventListener('click', close);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.querySelectorAll<HTMLButtonElement>('[data-career]').forEach(b =>
    b.addEventListener('click', () => show(b.dataset.career as Career)));
  openDialog(dialog);
  show(route);
};
