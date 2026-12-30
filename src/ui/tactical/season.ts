import { advisorProvision } from '../../core/engine';
import type { GameState } from '../../core/types';

/** 换季与收成分月播报，仅在月结时读取军师增粮。 */
export const monthScroll = (game: GameState) => {
  switch (game.month) {
    case 3: return { title: '春', note: '趁春兴商，四月可多收金。' };
    case 4: return { title: '金', note: '四月收金，各城税金已入库。' };
    case 6: return { title: '夏', note: '夏日宜屯田，十月可多收粮。' };
    case 9: return { title: '秋', note: '此时屯田，十月可多收粮。' };
    case 10: {
      const provision = advisorProvision(game, game.playerFaction);
      return { title: '米', note: provision ? `十月收米，军师每城增粮 ${provision}。` : '十月收米，各城军粮已入库。' };
    }
    case 12: return { title: '冬', note: '冬日休兵，宜整军备粮。' };
    default: return null;
  }
};

/** 在地图上展开月结横卷，返回提前收起的清理函数。 */
export const playMonthScroll = (root: HTMLElement, game: GameState, scroll: NonNullable<ReturnType<typeof monthScroll>>): (() => void) => {
  const banner = document.createElement('div');
  banner.className = 'season-scroll';
  banner.setAttribute('role', 'status');
  banner.innerHTML = `<div class="season-valley" aria-hidden="true"></div>
    <div class="season-motes" aria-hidden="true">${'<i></i>'.repeat(7)}</div>
    <b>${scroll.title}</b><div class="season-caption"><span>${game.year} 年 · ${game.month} 月</span>
    <p>${scroll.note}</p></div>`;
  root.querySelector('.tac-map-stage')!.append(banner);
  const timer = setTimeout(() => banner.remove(), 3000);
  return () => { clearTimeout(timer); banner.remove(); };
};
