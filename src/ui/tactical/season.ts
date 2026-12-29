import { advisorProvision } from '../../core/engine';
import type { GameState } from '../../core/types';
import { SEASON } from '../labels';

/** 战术月结后展示新季与对应的收成提示，不参与资源结算。 */
export const playSeasonChange = (root: HTMLElement, game: GameState): (() => void) => {
  const season = SEASON[game.month - 1];
  const provision = advisorProvision(game, game.playerFaction);
  const notes: Record<string, string> = {
    春: '趁春兴商，四月可多收金。',
    夏: '四月收金，各城税金已入库。',
    秋: '此时屯田，十月可多收粮。',
    冬: provision ? `十月收粮，军师每城增粮 ${provision}。` : '十月收粮，各城军粮已入库。',
  };
  const banner = document.createElement('div');
  banner.className = 'season-scroll';
  banner.setAttribute('role', 'status');
  banner.innerHTML = `<div class="season-valley" aria-hidden="true"></div>
    <div class="season-motes" aria-hidden="true">${'<i></i>'.repeat(7)}</div>
    <b>${season}</b><div class="season-caption"><span>${game.year} 年 · ${game.month} 月</span>
    <p>${notes[season]}</p></div>`;
  root.querySelector('.tac-map-stage')!.append(banner);
  const timer = setTimeout(() => banner.remove(), 3000);
  return () => { clearTimeout(timer); banner.remove(); };
};
