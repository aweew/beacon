/** 武将名录与武将录：旧版城市模式与战术模式共用的右栏面板 */
import { GameState, General } from '../../core/types';
import { effStats, equippedTreasure, isFactionLord } from '../../core/engine';
import { rankBadge } from '../general-badges';
import { ROSTER_COLUMNS, RosterSortDir, RosterSortKey, generalPower, sortRoster } from '../../core/roster';
import { avatarHTML } from '../portrait';
import { escapeHtml } from '../labels';
import { sfx } from '../audio';

export type GenFilter = 'mine' | 'free' | 'captive' | 'all';
export type RosterFilter = GenFilter | 'pending';

/** 武将页签视图态（筛选 + 搜索），由宿主控制器持有 */
export interface GensView { filter: GenFilter; query: string }
/** 武将录视图态（筛选 + 搜索 + 排序） */
export interface RosterView { filter: RosterFilter; query: string; sortKey: RosterSortKey; sortDir: RosterSortDir }

/** 我方/在野/俘虏/全部四筛 + 搜索的名录（与旧版同一排序：我方优先、统率降序） */
export function gensList(s: GameState, view: GensView): General[] {
  const q = view.query.trim();
  const list = Object.values(s.generals).filter((g) => {
    if (g.dead || g.debutYear > s.year) return false;
    if (q && !g.name.includes(q)) return false;
    if (view.filter === 'mine') return g.faction === s.playerFaction && !g.captive;
    if (view.filter === 'free') return g.faction === null && !g.captive;
    if (view.filter === 'captive') return g.captive;
    return true;
  });
  list.sort((a, b) => {
    const am = a.faction === s.playerFaction ? 0 : 1;
    const bm = b.faction === s.playerFaction ? 0 : 1;
    if (am !== bm) return am - bm;
    return effStats(s, b).lead - effStats(s, a).lead;
  });
  return list;
}

/** 武将页签：筛选 chips + 搜索 + 名录行 */
export function renderGensPanel(
  body: HTMLElement,
  s: GameState,
  view: GensView,
  onPatch: (patch: Partial<GensView>) => void,
  onOpenGen: (gid: string) => void,
): void {
  const chips: [GenFilter, string][] = [
    ['mine', '我方'],
    ['free', '在野'],
    ['captive', '俘虏'],
    ['all', '全部'],
  ];
  body.innerHTML = `
    <div class="filterbar">
      ${chips.map(([f, label]) => `<button class="chip-btn ${view.filter === f ? 'on' : ''}" data-gf="${f}" aria-pressed="${view.filter === f}">${label}</button>`).join('')}
      <input class="gen-search" type="search" aria-label="搜索武将" placeholder="搜索武将…" value="${escapeHtml(view.query)}" />
    </div>
    <div class="gen-count" id="gen-count"></div>
    <div id="genlist"></div>
  `;
  body.querySelectorAll<HTMLButtonElement>('button[data-gf]').forEach((b) => {
    b.addEventListener('click', () => {
      sfx.click();
      const hadFocus = body.ownerDocument.activeElement === b;
      onPatch({ filter: b.dataset.gf as GenFilter });
      if (hadFocus) body.querySelector<HTMLButtonElement>(`[data-gf="${b.dataset.gf}"]`)?.focus({ preventScroll: true });
    });
  });
  const input = body.querySelector<HTMLInputElement>('.gen-search')!;
  input.addEventListener('input', () => {
    view.query = input.value;
    renderGensList(body, s, view);
  });
  genOpeners.set(body, onOpenGen);
  renderGensList(body, s, view);
}

/** 名录/排行行点击回调：宿主注册在 body 上，避免闭包层层传递 */
const genOpeners = new WeakMap<HTMLElement, (gid: string) => void>();
function openGenFrom(body: HTMLElement, gid: string): void {
  genOpeners.get(body)?.(gid);
}

/** 仅重绘名录列表，搜索输入不重建筛选条以免丢焦点 */
function renderGensList(body: HTMLElement, s: GameState, view: GensView): void {
  const list = gensList(s, view);
  const countEl = body.querySelector<HTMLElement>('[id="gen-count"]');
  if (countEl) countEl.textContent = `共 ${list.length} 员`;
  const wrap = body.querySelector<HTMLElement>('[id="genlist"]');
  if (!wrap) return;
  if (!list.length) {
    wrap.innerHTML = '<div class="note">暂无符合条件的武将，尝试其他姓名或切换筛选。</div>';
    return;
  }
  wrap.innerHTML = list
    .map((g) => {
      const e = effStats(s, g);
      const fac = g.faction ? s.factions[g.faction] : null;
      const loc = g.debutYear > s.year ? `${g.debutYear}年登场` : g.captive
        ? `囚于${g.cityId ? s.cities[g.cityId].name : '?'}`
        : g.faction === null
          ? '江湖在野'
          : g.cityId
            ? s.cities[g.cityId].name
            : '无驻地';
      const tr = equippedTreasure(s, g);
      const rankTag = g.faction
        ? rankBadge(g.rank)
        : '';
      return `<button type="button" class="gen-row" data-gid="${g.id}">
        ${avatarHTML(g, fac ? fac.color : null, 32)}
        <span class="gr-content">
          <span class="gr-identity"><span class="gr-name">${g.name}</span>${rankTag}<span class="gr-loc">${loc}</span></span>
          <span class="gr-details"><span class="gr-stats">统${e.lead} 武${e.war} 智${e.int} 政${e.pol}</span>${isFactionLord(s, g) ? '' : `<span class="gr-loy">忠${Math.max(0, g.loyalty)}</span>`}</span>
          ${tr ? `<i class="skill treasure-tag" title="${tr.name}：${tr.desc}">${tr.name}</i>` : ''}
        </span>
      </button>`;
    })
    .join('');
  wrap.querySelectorAll<HTMLElement>('.gen-row').forEach((row) => {
    row.addEventListener('click', () => openGenFrom(body, row.dataset.gid!));
  });
}

/** 当前筛选与排序下的全员名录（阵亡不录） */
export function rosterList(s: GameState, view: RosterView): General[] {
  const q = view.query.trim();
  const list = Object.values(s.generals).filter((g) => {
    if (g.dead) return false;
    if (q && !g.name.includes(q)) return false;
    if (view.filter === 'mine') return g.faction === s.playerFaction && !g.captive;
    if (view.filter === 'pending') return g.debutYear > s.year;
    if (view.filter === 'free') return g.debutYear <= s.year && g.faction === null && !g.captive;
    if (view.filter === 'captive') return g.captive;
    return true;
  });
  return sortRoster(s, list, view.sortKey, view.sortDir);
}

/** 武将录：排序表头 + 全员排行行 */
export function renderRosterPanel(
  body: HTMLElement,
  s: GameState,
  view: RosterView,
  onPatch: (patch: Partial<RosterView>) => void,
  onOpenGen: (gid: string) => void,
): void {
  const chips: [RosterFilter, string][] = [
    ['all', '全部'],
    ['pending', '未登场'],
    ['mine', '我方'],
    ['free', '在野'],
    ['captive', '俘虏'],
  ];
  body.innerHTML = `
    <div class="filterbar">
      ${chips.map(([f, label]) => `<button class="chip-btn ${view.filter === f ? 'on' : ''}" data-rf="${f}" aria-pressed="${view.filter === f}">${label}</button>`).join('')}
      <input class="gen-search" type="search" aria-label="搜索武将" placeholder="搜索武将…" value="${escapeHtml(view.query)}" />
    </div>
    <div class="roster-table" tabindex="0" role="region" aria-label="武将排行，可滚动查看">
      <div class="roster-thead" id="roster-thead"></div>
      <div id="roster-list"></div>
    </div>
  `;
  body.querySelectorAll<HTMLButtonElement>('button[data-rf]').forEach((b) => {
    b.addEventListener('click', () => {
      sfx.click();
      const hadFocus = body.ownerDocument.activeElement === b;
      onPatch({ filter: b.dataset.rf as RosterFilter });
      if (hadFocus) body.querySelector<HTMLButtonElement>(`[data-rf="${b.dataset.rf}"]`)?.focus({ preventScroll: true });
    });
  });
  const input = body.querySelector<HTMLInputElement>('.gen-search')!;
  input.addEventListener('input', () => {
    view.query = input.value;
    renderRosterList(body, s, view, onPatch);
  });
  renderRosterList(body, s, view, onPatch);
  genOpeners.set(body, onOpenGen);
}

function renderRosterList(body: HTMLElement, s: GameState, view: RosterView, onPatch: (patch: Partial<RosterView>) => void): void {
  const list = rosterList(s, view);
  const head = body.querySelector<HTMLElement>('[id="roster-thead"]');
  if (head) {
    head.innerHTML = rosterHeadHtml(view, list.length);
    head.querySelectorAll<HTMLButtonElement>('button[data-rk]').forEach((b) => {
      b.addEventListener('click', () => {
        const key = b.dataset.rk as RosterSortKey;
        const patch = view.sortKey === key
          ? { sortKey: key, sortDir: (view.sortDir === 'desc' ? 'asc' : 'desc') as RosterSortDir }
          : { sortKey: key, sortDir: 'desc' as RosterSortDir };
        sfx.click();
        const hadFocus = body.ownerDocument.activeElement === b;
        onPatch(patch);
        if (hadFocus) body.querySelector<HTMLButtonElement>(`[data-rk="${key}"]`)?.focus({ preventScroll: true });
      });
    });
  }
  const wrap = body.querySelector<HTMLElement>('[id="roster-list"]');
  if (!wrap) return;
  if (!list.length) {
    wrap.innerHTML = '<div class="note">暂无符合条件的武将，尝试其他姓名或切换筛选。</div>';
    return;
  }
  wrap.innerHTML = list.map((g, i) => rosterRowHtml(s, g, i)).join('');
  wrap.querySelectorAll<HTMLElement>('.roster-row').forEach((row) => {
    row.addEventListener('click', () => openGenFrom(body, row.dataset.gid!));
  });
}

function rosterHeadHtml(view: RosterView, count: number): string {
  const cell = (c: (typeof ROSTER_COLUMNS)[number]): string => {
    const on = view.sortKey === c.key;
    const arrow = on ? (view.sortDir === 'desc' ? '▼' : '▲') : '⇵';
    const title = on ? `${c.full}：${view.sortDir === 'desc' ? '高→低' : '低→高'}（点按反向）` : `按${c.full}排行`;
    return `<button class="rr-sort ${on ? 'on' : ''}" data-rk="${c.key}" title="${title}">${c.short}<i>${arrow}</i></button>`;
  };
  return `<span class="rr-rank-h">#</span><span class="rr-name-h">武将 <span class="roster-count" id="roster-count">共 ${count} 员</span></span>${ROSTER_COLUMNS.map(cell).join('')}`;
}

function rosterRowHtml(s: GameState, g: General, i: number): string {
  const e = effStats(s, g);
  const fac = g.faction ? s.factions[g.faction] : null;
  const mine = g.faction === s.playerFaction && !g.captive;
  const loc = g.debutYear > s.year ? `${g.debutYear}年登场` : g.captive
    ? `囚于${g.cityId ? s.cities[g.cityId].name : '?'}`
    : g.faction === null
      ? '在野'
      : g.cityId
        ? `驻${s.cities[g.cityId].name}`
        : '无驻地';
  const stat = (key: 'lead' | 'war' | 'int' | 'pol' | 'charm', v: number): string =>
    `<span class="rr-stat ${v >= 90 ? 'hi' : ''}" data-stat="${key}">${v}</span>`;
  const dot = fac && !g.captive ? `<span class="rr-dot" style="background:${fac.color}" title="${fac.name}"></span>` : '';
  const tag = g.debutYear > s.year ? `<i class="rr-tag">${g.debutYear}年</i>` : g.captive ? '<i class="rr-tag cap">被俘</i>' : g.faction === null ? '<i class="rr-tag free">在野</i>' : '';
  return `<button type="button" class="roster-row ${mine ? 'me' : ''} ${g.captive ? 'is-captive' : ''}" data-gid="${g.id}" title="${g.name} · ${fac ? fac.name : '在野'} · ${loc}">
    <span class="rr-rank ${i < 3 ? `top${i + 1}` : ''}">${i + 1}</span>
    <span class="rr-name">${avatarHTML(g, fac ? fac.color : null, 24)}${dot}<span class="rr-identity"><b>${g.name}</b>${tag}</span></span>
    <span class="rr-power" data-stat="power">${generalPower(s, g)}</span>
    ${stat('lead', e.lead)}${stat('war', e.war)}${stat('int', e.int)}${stat('pol', e.pol)}${stat('charm', g.charm)}
  </button>`;
}
