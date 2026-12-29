import { debutDateText, hasDebuted } from '../../core/general-origins';
/** 武将名录与武将录：旧版城市模式与战术模式共用的右栏面板 */
import { GameState, General } from '../../core/types';
import { effStats, equippedTreasure, isFactionLord } from '../../core/engine';
import { rankBadge } from '../general-badges';
import { ROSTER_COLUMNS, RosterSortDir, RosterSortKey, generalPower, sortRoster } from '../../core/roster';
import { avatarHTML } from '../portrait';
import { escapeHtml } from '../labels';
import { sfx } from '../audio';
import { portraitArtPending, preloadPortraitArt } from '../art/manifest';
import { icon } from '../icons';

export type GenFilter = 'mine' | 'free' | 'captive' | 'all';
export type RosterFilter = GenFilter | 'pending' | 'everyone';

/** 武将出生城市名，用于在野与原籍展示 */
const birthplaceNameOf = (s: GameState, g: General): string => s.cities[g.birthCityId]?.name ?? '未知';

/** 武将录视图态（筛选 + 搜索 + 排序） */
export interface RosterView { isCompact?: boolean; filter: RosterFilter; query: string; sortKey: RosterSortKey; sortDir: RosterSortDir }

/**
 * 两份名录共用归属筛选，在野武将仅在“在野”中显示。
 * @param s 当前战局
 * @param g 已登场的存活武将
 * @param filter 当前归属筛选
 */
const matchesAffiliation = (s: GameState, g: General, filter: GenFilter): boolean => {
  if (filter === 'mine') return g.faction === s.playerFaction && !g.captive;
  if (filter === 'captive') return g.captive;
  const isFree = g.faction === null && !g.captive;
  return filter === 'free' ? isFree : !isFree;
};

/** 按统率降序展示已登场且未被俘的己方武将 */
export const renderGensPanel = (
  body: HTMLElement,
  s: GameState,
  onOpenGen: (gid: string) => void,
): void => {
  const list = Object.values(s.generals)
    .filter(g => !g.dead && hasDebuted(s, g) && matchesAffiliation(s, g, 'mine'))
    .sort((a, b) => effStats(s, b).lead - effStats(s, a).lead);
  body.innerHTML = `<div id="genlist" role="group" aria-label="己方武将，共${list.length}名"></div>`;
  const wrap = body.querySelector<HTMLElement>('#genlist')!;
  if (!list.length) {
    wrap.innerHTML = '<div class="gens-empty">暂无己方武将</div>';
    return;
  }
  const fac = s.factions[s.playerFaction];
  wrap.innerHTML = list
    .map((g) => {
      const e = effStats(s, g);
      const loc = g.cityId ? s.cities[g.cityId]?.name ?? '无驻地' : '无驻地';
      const tr = equippedTreasure(s, g);
      const stats = [['统', '统率', e.lead], ['武', '武力', e.war], ['智', '智力', e.int], ['政', '政治', e.pol], ['魅', '魅力', g.charm]] as const;
      return `<button type="button" class="gen-row" data-gid="${escapeHtml(g.id)}" aria-label="查看${escapeHtml(g.name)}详情">
        ${avatarHTML(g, fac ? fac.color : null, 36, '', undefined, { year: s.year })}
        <span class="gr-content">
          <span class="gr-head">
            <span class="gr-identity">
              <span class="gr-name">${escapeHtml(g.name)}</span>
              ${isFactionLord(s, g)
                ? '<span class="gr-loy gr-lord">主公</span>'
                : `${rankBadge(g.rank)}<span class="gr-loy">忠诚 ${Math.max(0, g.loyalty)}</span>`}
              ${tr ? `<i class="skill treasure-tag" title="${escapeHtml(`${tr.name}：${tr.desc}`)}">${escapeHtml(tr.name)}</i>` : ''}
            </span>
            <span class="gr-details"><span class="gr-loc">${escapeHtml(loc)}</span></span>
          </span>
          <span class="gr-stats">${stats.map(([label, name, value]) => `<span aria-label="${name} ${value}"><span>${label}</span><b>${value}</b></span>`).join('')}</span>
        </span>
        <span class="gr-chevron" aria-hidden="true"></span>
      </button>`;
    })
    .join('');
  wrap.querySelectorAll<HTMLElement>('.gen-row').forEach((row) => {
    row.addEventListener('click', () => onOpenGen(row.dataset.gid!));
  });
};

/** 排行行点击回调：宿主注册在 body 上，避免闭包层层传递 */
const genOpeners = new WeakMap<HTMLElement, (gid: string) => void>();
function openGenFrom(body: HTMLElement, gid: string): void {
  genOpeners.get(body)?.(gid);
}

/** 当前筛选与排序下的全员名录（阵亡不录） */
export function rosterList(s: GameState, view: RosterView): General[] {
  const q = view.query.trim();
  const list = Object.values(s.generals).filter((g) => {
    if (g.dead) return false;
    if (view.filter === 'everyone') return true;
    if (q && !g.name.includes(q)) return false;
    if (view.filter === 'pending') return !hasDebuted(s, g);
    if (!hasDebuted(s, g)) return false;
    return matchesAffiliation(s, g, view.filter);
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
    ${view.isCompact ? '' : `<div class="filterbar roster-toolbar">
      <div class="roster-search">${icon('search')}<input class="gen-search" type="search" aria-label="搜索武将" placeholder="搜索武将" value="${escapeHtml(view.query)}" /><button type="button" class="roster-clear" aria-label="清空搜索" ${view.query ? '' : 'hidden'}>${icon('close')}</button></div>
      <div class="roster-filters" role="group" aria-label="武将归属">${chips.map(([f, label]) => `<button class="chip-btn ${view.filter === f ? 'on' : ''}" data-rf="${f}" aria-pressed="${view.filter === f}">${label}</button>`).join('')}</div>
    </div>`}
    <div class="roster-table" tabindex="0" role="region" aria-label="武将排行，可滚动查看">
      <div class="roster-thead" id="roster-thead"></div>
      <div id="roster-list"></div>
    </div>
  `;
  renderRosterList(body, s, view, onPatch);
  genOpeners.set(body, onOpenGen);
  if (view.isCompact) return;
  body.querySelectorAll<HTMLButtonElement>('button[data-rf]').forEach((b) => {
    b.addEventListener('click', () => {
      sfx.click();
      const hadFocus = body.ownerDocument.activeElement === b;
      onPatch({ filter: b.dataset.rf as RosterFilter });
      if (hadFocus) body.querySelector<HTMLButtonElement>(`[data-rf="${b.dataset.rf}"]`)?.focus({ preventScroll: true });
    });
  });
  const input = body.querySelector<HTMLInputElement>('.gen-search')!;
  const clear = body.querySelector<HTMLButtonElement>('.roster-clear')!;
  /** 按当前搜索词显示或隐藏清空按钮 */
  const syncClear = (): void => { clear.hidden = !input.value; };
  input.addEventListener('input', () => {
    view.query = input.value;
    syncClear();
    renderRosterList(body, s, view, onPatch);
  });
  clear.addEventListener('click', () => {
    input.value = '';
    view.query = '';
    syncClear();
    renderRosterList(body, s, view, onPatch);
    input.focus();
  });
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
    const arrow = on ? `<i>${view.sortDir === 'desc' ? '▼' : '▲'}</i>` : '';
    const title = on ? `${c.full}：${view.sortDir === 'desc' ? '高→低' : '低→高'}（点按反向）` : `按${c.full}排行`;
    return `<button class="rr-sort ${on ? 'on' : ''}" data-rk="${c.key}" title="${title}">${c.short}${arrow}</button>`;
  };
  const labels = view.isCompact
    ? ''
    : `<span class="rr-rank-h">#</span><span class="rr-name-h">武将 <span class="roster-count" id="roster-count">共 ${count} 员</span></span>`;
  return labels + ROSTER_COLUMNS.map(cell).join('');
}

function rosterRowHtml(s: GameState, g: General, i: number): string {
  const e = effStats(s, g);
  const fac = g.faction ? s.factions[g.faction] : null;
  const mine = g.faction === s.playerFaction && !g.captive;
  const pending = !hasDebuted(s, g);
  const origin = `${s.scenario === 'heroes' ? '搜访地' : '籍贯'}${birthplaceNameOf(s, g)}`;
  const loc = pending ? `${debutDateText(g)}登场 · ${origin}` : g.captive
    ? `囚于${g.cityId ? s.cities[g.cityId].name : '?'}`
    : g.faction === null
      ? `在野 · ${origin}`
      : g.cityId
        ? `驻${s.cities[g.cityId].name}`
        : '无驻地';
  const stat = (key: 'lead' | 'war' | 'int' | 'pol' | 'charm', v: number): string =>
    `<span class="rr-stat ${v >= 90 ? 'hi' : ''}" data-stat="${key}">${v}</span>`;
  const dot = fac && !g.captive ? `<span class="rr-dot" style="background:${fac.color}" title="${fac.name}"></span>` : '';
  const tag = pending ? `<i class="rr-tag">${debutDateText(g)}</i>` : g.captive ? '<i class="rr-tag cap">被俘</i>' : g.faction === null ? '<i class="rr-tag free">在野</i>' : '';
  return `<button type="button" class="roster-row ${mine ? 'me' : ''} ${g.captive ? 'is-captive' : ''}" data-gid="${g.id}" title="${g.name} · ${fac ? fac.name + ' · ' : ''}${loc}">
    <span class="rr-rank ${i < 3 ? `top${i + 1}` : ''}">${i + 1}</span>
    <span class="rr-name">${avatarHTML(g, fac ? fac.color : null, 24, '', undefined, { year: s.year })}${dot}<span class="rr-identity"><b>${g.name}</b>${tag}</span></span>
    <span class="rr-power" data-stat="power">${generalPower(s, g)}</span>
    ${stat('lead', e.lead)}${stat('war', e.war)}${stat('int', e.int)}${stat('pol', e.pol)}${stat('charm', g.charm)}
  </button>`;
}

/** 在详情左侧按武将录当前顺序切换人物，保留名单的滚动位置和焦点。 */
export const mountRosterNames = (
  host: HTMLElement, list: readonly General[], selectedId: string, onSelect: (gid: string) => void,
): void => {
  const rail = host.ownerDocument.createElement('div');
  rail.className = 'roster-rail';
  rail.innerHTML = `
    <label class="roster-find">${icon('search')}<input type="search" placeholder="姓名" aria-label="在当前名单中搜索姓名" autocomplete="off"></label>
    <div class="roster-names" role="group" aria-label="切换武将">
      ${list.map((g, i) => `<button type="button" data-roster-id="${escapeHtml(g.id)}" data-position="${i + 1}"
        aria-pressed="${g.id === selectedId}" tabindex="${g.id === selectedId ? 0 : -1}">${escapeHtml(g.name)}</button>`).join('')}
    </div>
    <span class="roster-no-match" role="status" hidden>无匹配</span>`;
  host.classList.add('roster-detail');
  host.prepend(rail);
  const input = rail.querySelector('input')!;
  const names = rail.querySelector<HTMLElement>('.roster-names')!;
  const empty = rail.querySelector<HTMLElement>('.roster-no-match')!;
  const buttons = Array.from(names.querySelectorAll('button'));
  let visible = buttons;
  let current = buttons.find(b => b.dataset.rosterId === selectedId)!;
  current.scrollIntoView?.({ block: 'center' });
  let requested = current;

  /** 仅过滤弹窗中的名单，保持右侧详情和外层武将录不变。 */
  const filterNames = (): void => {
    const query = input.value.trim();
    requested = current;
    visible = buttons.filter((button, index) => {
      button.hidden = !list[index].name.includes(query);
      button.tabIndex = -1;
      return !button.hidden;
    });
    empty.hidden = visible.length > 0;
    const target = current.hidden ? visible[0] : current;
    if (target) target.tabIndex = 0;
    if (query) names.scrollTop = 0;
    else current.scrollIntoView?.({ block: 'center' });
  };
  input.addEventListener('input', filterNames);
  rail.addEventListener('keydown', event => {
    if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
    const inSearch = event.target === input;
    if (inSearch && event.key === 'Escape' && input.value) {
      event.preventDefault();
      event.stopPropagation();
      input.value = '';
      filterNames();
      return;
    }
    const index = visible.indexOf(event.target as HTMLButtonElement);
    const next = event.key === 'ArrowDown' || (inSearch && event.key === 'Enter') ? index + 1
      : event.key === 'ArrowUp' ? (inSearch ? visible.length - 1 : index - 1)
      : !inSearch && event.key === 'Home' ? 0
      : !inSearch && event.key === 'End' ? visible.length - 1 : -1;
    const target = visible[next];
    if (!target) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'nearest' });
    target.click();
  });
  names.addEventListener('click', async event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button) return;
    requested = button;
    if (button === current) return;
    const gid = button.dataset.rosterId!;
    if (portraitArtPending(gid)) await preloadPortraitArt(gid);
    // 快速连点或关闭弹窗后，忽略较晚完成的旧肖像请求。
    if (requested !== button || !names.isConnected || host.matches('dialog:not([open])')) return;
    names.querySelector<HTMLButtonElement>('[tabindex="0"]')?.setAttribute('tabindex', '-1');
    button.tabIndex = 0;
    current.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    current = button;
    onSelect(gid);
    button.scrollIntoView?.({ block: 'nearest' });
  });
};
