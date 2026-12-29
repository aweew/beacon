import { factionCities, factionLord, homeCity } from '../../core/engine';
import type { GameState } from '../../core/types';
import { avatarHTML } from '../portrait';

export { factionLord, homeCity };

/** 仅用剧本初始数据列出可选势力，避免现有战局的灭国、俘虏影响新局。 */
export const rulerChoices = (game: GameState, selected: string): string =>
  Object.values(game.factions).map(({ id, color }) => {
    const city = homeCity(game, id);
    const lord = factionLord(game, id);
    if (!city || !lord) return '';
    return `<label class="ruler-option">
      <input type="radio" name="ruler" value="${id}" ${id === (game.factions[selected] ? selected : game.playerFaction) ? 'checked' : ''}>
      ${avatarHTML(lord, color, 44)}<span><b>${lord.name}</b><small>${city.name}·${factionCities(game, id).length}城</small></span>
    </label>`;
  }).join('');
