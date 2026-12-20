import type { GameState } from '../../core/types';
import { cityGenerals } from '../../core/engine';
import { fmtTroops } from '../../core/battle';
import { TROOP_ORDER, TROOP_TYPES, TERRAINS } from '../../core/units';
import { escapeHtml, nodeLabel } from '../labels';

/** 城池情报的临时检索条件，仅属于当前面板，不写入战局存档 */
export interface CityIntelView { query: string; filter: 'all' | 'mine' | 'other' }

/** 渲染城池情报；搜索与归属筛选仅更新列表，保留输入焦点与输入法状态 */
export const renderCityIntel = (body: HTMLElement, state: GameState, onPickCity: (id: string) => void, view: CityIntelView = { query: '', filter: 'all' }): void => {
  const cities = Object.values(state.cities);
  body.innerHTML = `<div class="intel-city-tools">
    <label class="intel-search-label" for="intel-city-search">查找据点</label>
    <input id="intel-city-search" class="gen-search" type="search" placeholder="城名、势力或守将" autocomplete="off" value="${escapeHtml(view.query)}" />
    <div class="filterbar" aria-label="城池归属">${[['all', '全部'], ['mine', '我方'], ['other', '其他势力']].map(([id, label]) => `<button class="chip-btn ${id === view.filter ? 'on' : ''}" data-city-filter="${id}" aria-pressed="${id === view.filter}">${label}</button>`).join('')}</div>
    <p class="intel-result-count" role="status" aria-live="polite" aria-atomic="true"></p>
  </div><div class="intel-city-list"></div>`;
  const input = body.querySelector<HTMLInputElement>('input')!;
  const list = body.querySelector<HTMLElement>('.intel-city-list')!;
  /** 使用当前归属和搜索词生成真实据点列表，不改变地图或战局 */
  const renderList = (): void => {
    const query = input.value.trim();
    const entries = cities.filter(city => view.filter === 'all' || (view.filter === 'mine' ? city.owner === state.playerFaction : city.owner !== null && city.owner !== state.playerFaction))
      .map(city => ({ city, generals: cityGenerals(state, city.id).map(g => g.name).join('、'), faction: city.owner ? state.factions[city.owner].name : '无主' }))
      .filter(({ city, generals, faction }) => !query || [city.name, generals, faction].some(text => text.includes(query)));
    body.querySelector('.intel-result-count')!.textContent = `显示 ${entries.length} / ${cities.length} 处据点`;
    list.innerHTML = entries.length ? entries.map(({ city: c, generals, faction }) => `<button class="intel-entry intel-city-entry" data-city="${escapeHtml(c.id)}">
      <span class="intel-city-heading"><b>${escapeHtml(c.name)}</b><span class="intel-city-owner ${c.owner === state.playerFaction ? 'is-mine' : ''}">${escapeHtml(faction)}</span></span>
      <span class="intel-city-meta">${nodeLabel(c)} · ${TERRAINS[c.terrain].name} · 士气 ${c.morale}</span>
      <span class="intel-city-numbers"><span>驻军 <strong>${fmtTroops(c.garrison)}</strong></span><span>钱 <strong>${fmtTroops(c.gold)}</strong></span><span>粮 <strong>${fmtTroops(c.food)}</strong></span></span>
      ${c.reserve > 0 ? `<span>藏兵 ${fmtTroops(c.reserve)}</span>` : ''}
      <span>守将 ${escapeHtml(generals || '无')}</span>
      <span class="intel-city-meta">${TROOP_ORDER.map(t => `${TROOP_TYPES[t].name} ${fmtTroops(c.mix[t])}`).join(' · ')}</span>
    </button>`).join('') : '<div class="intel-empty"><b>没有符合条件的据点</b><p>尝试其他城名、势力或守将，或重置筛选。</p><button class="chip-btn" data-city-reset>重置筛选</button></div>';
    list.querySelectorAll<HTMLButtonElement>('[data-city]').forEach(button => button.addEventListener('click', () => onPickCity(button.dataset.city!)));
    list.querySelector('[data-city-reset]')?.addEventListener('click', () => {
      input.value = '';
      view.query = '';
      view.filter = 'all';
      updateFilters();
      renderList();
      input.focus();
    });
  };
  /** 同步可见选中样式与读屏状态 */
  const updateFilters = (): void => {
    body.querySelectorAll<HTMLButtonElement>('[data-city-filter]').forEach(button => {
      const selected = button.dataset.cityFilter === view.filter;
      button.classList.toggle('on', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  };
  body.querySelectorAll<HTMLButtonElement>('[data-city-filter]').forEach(button => button.addEventListener('click', () => {
    view.filter = button.dataset.cityFilter as CityIntelView['filter'];
    updateFilters();
    renderList();
  }));
  input.addEventListener('input', () => {
    view.query = input.value;
    renderList();
  });
  renderList();
};
