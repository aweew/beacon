import { factionCities, factionGenerals, isFactionLord } from '../../core/engine';
import type { GameState } from '../../core/types';
import { avatarHTML } from '../portrait';

/** 从本势力在册武将识别主公。 */
export const factionLord = (game: GameState, id: string) =>
  factionGenerals(game, id).find(g => isFactionLord(game, g));

/** 保留曹操原有的许昌起点，失城后回到仍受控制的城市。 */
export const homeCity = (game: GameState, id = game.playerFaction) => {
  const preferred = id === 'cao' ? 'xuchang' : id === 'han' ? 'luoyang' : factionLord(game, id)?.cityId;
  const cities = factionCities(game, id);
  return cities.find(c => c.id === preferred) ?? cities[0];
};

/** 仅用剧本初始数据列出可选势力，避免现有战局的灭国、俘虏影响新局。 */
export const rulerChoices = (game: GameState, selected: string): string =>
  Object.values(game.factions).map(({ id, color }) => {
    const city = homeCity(game, id);
    const lord = factionLord(game, id);
    if (!city || !lord) return '';
    return `<label class="ruler-option">
      <input type="radio" name="ruler" value="${id}" ${id === (game.factions[selected] ? selected : game.playerFaction) ? 'checked' : ''}>
      ${avatarHTML(lord, color, 44)}<span><b>${lord.name}</b><small>${city.name} · ${factionCities(game, id).length}城</small></span>
    </label>`;
  }).join('');
