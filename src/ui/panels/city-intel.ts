import { hasDebuted } from '../../core/general-origins';
import type { City, GameState } from '../../core/types';
import { cityGenerals } from '../../core/engine';
import { fmtTroops } from '../../core/battle';
import { TERRAINS } from '../../core/units';
import { escapeHtml, nodeLabel } from '../labels';
import { icon } from '../icons';

/** 城池情报的临时检索条件，仅属于当前面板，不写入战局存档 */
export interface CityIntelView { query: string; filter: 'all' | 'mine' | 'other' }

const CITY_FILTERS: [CityIntelView['filter'], string][] = [['all', '全部'], ['mine', '我方'], ['other', '其他']];

/** 渲染据点行，点击后定位到地图 */
const renderCityRows = (list: HTMLElement, state: GameState, cities: City[], onPickCity: (id: string) => void, emptyHtml: string): void => {
  list.innerHTML = cities.length ? cities.map(c => `<button class="intel-entry intel-city-entry" data-city="${escapeHtml(c.id)}">
    <span class="intel-city-heading"${c.owner ? ` style="--city-owner-color:${escapeHtml(state.factions[c.owner].color)}"` : ''}>
      <b>${escapeHtml(c.name)}</b>
      <span class="intel-city-meta" title="${nodeLabel(c)} · ${TERRAINS[c.terrain].name}${c.reserve > 0 ? ` · 藏兵 ${fmtTroops(c.reserve)}` : ''}">${nodeLabel(c)} · ${TERRAINS[c.terrain].name}${c.reserve > 0 ? ` · 藏兵 ${fmtTroops(c.reserve)}` : ''}</span>
      <span class="intel-city-owner ${c.owner === state.playerFaction ? 'is-mine' : ''}">${c.owner ? icon('flag') + escapeHtml(state.factions[c.owner].name) : '无主'}</span>
      <span class="intel-city-chevron" aria-hidden="true">›</span>
    </span>
    <span class="intel-city-numbers">
      <span title="武将"><span class="sr-only">武将</span>${icon('general')}<strong>${c.owner ? cityGenerals(state, c.id).filter(g => g.faction === c.owner && hasDebuted(state, g)).length : 0}</strong></span>
      <span title="驻军"><span class="sr-only">驻军</span>${icon('troops')}<strong>${fmtTroops(c.garrison)}</strong></span>
      <span title="金钱"><span class="sr-only">金钱</span>${icon('coin')}<strong>${fmtTroops(c.gold)}</strong></span>
      <span title="粮草"><span class="sr-only">粮草</span>${icon('grain')}<strong>${fmtTroops(c.food)}</strong></span>
    </span>
  </button>`).join('') : emptyHtml;
  list.querySelectorAll<HTMLButtonElement>('[data-city]').forEach(button => button.addEventListener('click', () => onPickCity(button.dataset.city!)));
};

/** 渲染城池情报；搜索与归属筛选仅更新列表，保留输入焦点与输入法状态 */
export const renderCityIntel = (body: HTMLElement, state: GameState, onPickCity: (id: string) => void, view: CityIntelView | 'list' = { query: '', filter: 'all' }): void => {
  const cities = Object.values(state.cities);
  if (view === 'list') {
    renderCityRows(body, state, cities, onPickCity, '<div class="intel-empty">暂无据点</div>');
    return;
  }
  body.innerHTML = `<div class="intel-city-tools">
    <label class="intel-search-label" for="intel-city-search">查找据点</label>
    <div class="intel-city-search">${icon('search')}<input id="intel-city-search" class="gen-search" type="search" placeholder="搜索据点" title="按城名、势力或守将搜索" autocomplete="off" value="${escapeHtml(view.query)}" /><button type="button" class="intel-city-clear" aria-label="清空搜索" ${view.query ? '' : 'hidden'}>${icon('close')}</button></div>
    <div class="intel-city-filters" role="group" aria-label="城池归属">${CITY_FILTERS.map(([id, label]) => `<button type="button" class="chip-btn ${id === view.filter ? 'on' : ''}" data-city-filter="${id}" aria-pressed="${id === view.filter}">${label}</button>`).join('')}</div>
    <p class="intel-result-count" role="status" aria-live="polite" aria-atomic="true"></p>
  </div><div class="intel-city-list"></div>`;
  const input = body.querySelector<HTMLInputElement>('input')!;
  const clear = body.querySelector<HTMLButtonElement>('.intel-city-clear')!;
  const list = body.querySelector<HTMLElement>('.intel-city-list')!;
  /** 按当前搜索词显示或隐藏清空按钮 */
  const syncClear = (): void => { clear.hidden = !input.value; };
  /** 同步归属筛选的选中样式与读屏状态 */
  const updateFilters = (): void => {
    body.querySelectorAll<HTMLButtonElement>('[data-city-filter]').forEach(button => {
      const selected = button.dataset.cityFilter === view.filter;
      button.classList.toggle('on', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  };
  /** 使用当前归属和搜索词生成真实据点列表，不改变地图或战局 */
  const renderList = (): void => {
    const query = input.value.trim();
    const entries = cities.filter(city => view.filter === 'all' || (view.filter === 'mine' ? city.owner === state.playerFaction : city.owner !== null && city.owner !== state.playerFaction))
      .filter(city => !query || city.name.includes(query) || (city.owner ? state.factions[city.owner].name : '无主').includes(query)
        || cityGenerals(state, city.id).some(g => g.name.includes(query)));
    const count = body.querySelector<HTMLElement>('.intel-result-count')!;
    count.textContent = `${entries.length}/${cities.length}`;
    count.setAttribute('aria-label', `显示 ${entries.length} / ${cities.length} 处据点`);
    renderCityRows(list, state, entries, onPickCity, '<div class="intel-empty"><b>没有符合条件的据点</b><p>尝试其他城名、势力或守将，或重置筛选。</p><button class="chip-btn" data-city-reset>重置筛选</button></div>');
    list.querySelector('[data-city-reset]')?.addEventListener('click', () => {
      input.value = '';
      view.query = '';
      view.filter = 'all';
      syncClear();
      updateFilters();
      renderList();
      input.focus();
    });
  };
  body.querySelectorAll<HTMLButtonElement>('[data-city-filter]').forEach(button => button.addEventListener('click', () => {
    view.filter = button.dataset.cityFilter as CityIntelView['filter'];
    updateFilters();
    renderList();
  }));
  input.addEventListener('input', () => {
    view.query = input.value;
    syncClear();
    renderList();
  });
  clear.addEventListener('click', () => {
    input.value = '';
    view.query = '';
    syncClear();
    renderList();
    input.focus();
  });
  renderList();
};
