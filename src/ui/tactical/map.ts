import { armyAt, distance, facilityAt, hexKey, hexPixel, reachable } from '../../core/tactical/grid';
import { armyName, canAttack } from '../../core/tactical/combat';
import { FACILITIES, WEAPONS, type ArmyAction, type Command, type Hex, type TacticalState } from '../../core/tactical/types';
import { escapeHtml } from '../labels';
import { portraitSVG } from '../portrait';

export interface Viewport { x: number; y: number; w: number; h: number }
export interface MapSelection { army: string | null; city: string | null; action: ArmyAction; pending: Command | null; threat: boolean }
export const GROUND_NAMES = { plain: '平原', forest: '森林', hill: '丘陵', mountain: '山地', water: '水域' };
/** 六角顶点，采用尖顶布局 */
const polygon = (h: Hex): string => {
  const p = hexPixel(h);
  return Array.from({ length: 6 }, (_, i) => {
    const angle = Math.PI / 180 * (60 * i - 30);
    return `${(p.x + 32 * Math.cos(angle)).toFixed(1)},${(p.y + 32 * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
};
/** 渲染可视区地格与实体；图形只读取状态 */
export const renderTacticalMap = (s: TacticalState, selection: MapSelection, view: Viewport): string => {
  const army = selection.army ? s.armies[selection.army] : undefined;
  const mine = army?.faction === s.game.playerFaction && s.phase === 'player';
  const range = mine && selection.action === 'move' && army.ap ? reachable(s, army) : new Map();
  const enemies = Object.values(s.armies).filter(a => a.faction !== s.game.playerFaction);
  const visible = Object.values(s.tiles).filter(t => {
    const p = hexPixel(t);
    return p.x >= view.x - 70 && p.x <= view.x + view.w + 70 && p.y >= view.y - 70 && p.y <= view.y + view.h + 70;
  });
  const colors = { plain: '#dedfc8', forest: '#b2c5a6', hill: '#c7c3a0', mountain: '#a9ae9c', water: '#99bec7' };
  let result = `<defs><pattern id="tactical-paper" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 6h12M6 0v12" stroke="#657057" stroke-opacity=".025"/></pattern></defs><rect x="${view.x - 200}" y="${view.y - 200}" width="${view.w + 400}" height="${view.h + 400}" fill="#e9e7d8"/>`;
  let objects = '';
  for (const tile of visible) {
    const key = hexKey(tile), p = hexPixel(tile), occupant = armyAt(s, tile), f = facilityAt(s, tile);
    const moving = range.has(key) && range.get(key)?.path.length && !occupant;
    const attacking = mine && ['attack', 'tactic'].includes(selection.action) && canAttack(s, army, tile, selection.action === 'tactic');
    const threat = selection.threat && enemies.some(e => distance(e, tile) <= WEAPONS[e.weapon].max);
    result += `<g data-hex="${key}" class="tac-hex" tabindex="0" role="button" aria-label="${GROUND_NAMES[tile.ground]} ${tile.q},${tile.r}${tile.cityId ? ` ${escapeHtml(s.game.cities[tile.cityId].name)}` : ''}${occupant ? ` ${escapeHtml(armyName(s, occupant))} ${occupant.troops}人` : ''}"><polygon points="${polygon(tile)}" fill="${colors[tile.ground]}" class="tac-ground" stroke="${army ? '#78846a' : colors[tile.ground]}" stroke-opacity="${army ? .24 : 1}" stroke-width="1"/>`;
    if (tile.road && !tile.cityId) result += `<path d="M${p.x - 15} ${p.y + 3} Q${p.x} ${p.y - 4} ${p.x + 15} ${p.y - 3}" stroke="${tile.bridge ? '#806b4d' : '#f2ebd4'}" stroke-width="${tile.bridge ? 9 : 5}" fill="none"/>`;
    if (!tile.cityId && !occupant && !tile.road) {
      if (tile.ground === 'forest') result += `<path d="M${p.x - 15} ${p.y + 7}l8 -19 8 19z M${p.x} ${p.y + 11}l7 -18 7 18z" fill="#647e5e" opacity=".65"/>`;
      if (tile.ground === 'hill' || tile.ground === 'mountain') result += `<path d="M${p.x - 20} ${p.y + 9}l14 -${tile.ground === 'mountain' ? 28 : 17} 11 15 8 -9 12 22" fill="#777f65" opacity=".45" stroke="#64705c"/>`;
      if (tile.ground === 'water') result += `<path d="M${p.x - 15} ${p.y}q8 -5 16 0t16 0" stroke="#e6f0e8" opacity=".5" fill="none"/>`;
    }
    if (moving) result += `<polygon points="${polygon(tile)}" fill="#477a66" fill-opacity=".2" stroke="#386a58" stroke-opacity=".7" stroke-dasharray="3 3"/><text x="${p.x}" y="${p.y + 4}" class="tac-cost">${range.get(key)!.cost}</text>`;
    if (attacking || threat) result += `<polygon points="${polygon(tile)}" fill="#b24634" fill-opacity=".17" stroke="#a13f30" stroke-dasharray="${attacking ? '0' : '5 4'}"/>`;
    let entity = '';
    if (s.fires[key]) entity += `<text x="${p.x}" y="${p.y + 6}" font-size="25" text-anchor="middle" fill="#ad4324">火</text>`;
    if (f) entity += `<rect x="${p.x - 15}" y="${p.y - 14}" width="30" height="26" rx="3" fill="#efe6cb" stroke="${s.game.factions[f.faction].color}" stroke-width="3"/><text x="${p.x}" y="${p.y + 5}" text-anchor="middle" font-size="13">${FACILITIES[f.kind].name[0]}</text><text x="${p.x}" y="${p.y + 24}" class="tac-small">${f.progress}/${FACILITIES[f.kind].steps} · ${f.hp}</text>`;
    if (tile.cityId) {
      const c = s.game.cities[tile.cityId], selected = selection.city === c.id;
      entity += `<path d="M${p.x - 22} ${p.y + 8}v-24h8v6h10v-6h8v6h10v-6h8v24z" fill="${c.owner ? s.game.factions[c.owner].color : '#777'}" stroke="${selected ? '#fffbe8' : '#4b4e3e'}" stroke-width="${selected ? 3 : 1}"/><path d="M${p.x - 5} ${p.y + 8}v-11h10v11" fill="#ded9c3"/><rect x="${p.x - 32}" y="${p.y + 10}" width="64" height="32" rx="3" fill="#f2eddd" stroke="${selected ? '#385f50' : '#aaa78e'}"/><text x="${p.x}" y="${p.y + 23}" class="tac-city-label">${escapeHtml(c.name)}</text><text x="${p.x}" y="${p.y + 35}" class="tac-small">${c.garrison} · 防${c.defense}</text>`;
    }
    if (occupant) {
      const color = s.game.factions[occupant.faction].color, selected = occupant.id === selection.army, ours = occupant.faction === s.game.playerFaction;
      const general = s.game.generals[occupant.officers[0]];
      entity += `<g class="tac-army" data-army="${occupant.id}" data-general="${general.id}"><ellipse cx="${p.x}" cy="${p.y + 15}" rx="24" ry="9" fill="#253b2d" opacity=".18"/><rect x="${p.x - 23}" y="${p.y - 31}" width="46" height="46" rx="5" fill="${ours ? '#f3eedb' : '#ecd8c7'}" stroke="${selected ? '#263f35' : color}" stroke-width="${selected ? 4 : 2}"/><g transform="translate(${p.x - 21} ${p.y - 29})">${portraitSVG(general, { color }).replace('<svg ', '<svg width="42" height="42" ')}</g><path d="M${p.x + 24} ${p.y + 12}v-46l19 4-19 12" fill="${color}" stroke="${color}" stroke-width="2"/><text x="${p.x + 32}" y="${p.y - 23}" text-anchor="middle" font-size="10" fill="#fff9e9">${WEAPONS[occupant.weapon].icon}</text><circle cx="${p.x + 19}" cy="${p.y + 11}" r="5" fill="${occupant.ap ? '#4c7f59' : '#8b8b79'}" stroke="#fff9e9"/><rect x="${p.x - 34}" y="${p.y + 19}" width="68" height="27" rx="3" fill="${selected ? '#344f42' : '#f5f0dd'}"/><text x="${p.x}" y="${p.y + 30}" class="tac-small" fill="${selected ? '#fff' : '#27382e'}">${escapeHtml(general.name)} · ${occupant.troops}</text><rect x="${p.x - 28}" y="${p.y + 36}" width="56" height="4" fill="#c9c6b2"/><rect x="${p.x - 28}" y="${p.y + 36}" width="${56 * occupant.morale / 100}" height="4" fill="${occupant.morale < 20 ? '#b44937' : '#638265'}"/></g>`;
    }
    result += '</g>';
    if (entity) objects += `<g data-hex="${key}" class="tac-entity" pointer-events="none">${entity}</g>`;
  }
  result += objects;
  if (selection.pending?.type === 'army' && selection.pending.at) {
    const target = selection.pending.at, p = hexPixel(target);
    result += `<polygon points="${polygon(target)}" fill="none" stroke="#173e30" stroke-width="4" stroke-dasharray="5 3" pointer-events="none"/>`;
    if (army && selection.pending.action === 'move') {
      const route = reachable(s, army).get(hexKey(target));
      if (route) result += `<polyline points="${[army, ...route.path].map(h => { const p = hexPixel(h); return `${p.x},${p.y}`; }).join(' ')}" stroke="#204b3a" stroke-width="4" stroke-dasharray="8 5" fill="none" pointer-events="none"/><circle cx="${p.x}" cy="${p.y}" r="6" fill="#204b3a" pointer-events="none"/>`;
    }
  }
  return result;
};
