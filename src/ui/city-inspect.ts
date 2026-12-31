import { entityText } from './entity-text';
import { rankBadge, skillBadge } from './general-badges';
import { City, GameState, General } from '../core/types';
import {
  annualYield,
  captivesIn,
  cityGenerals,
  citySalary,
  equippedTreasure,
  effStats,
  garrisonCap,
  isFactionLord,
  popCap,
} from '../core/engine';
import { fmtTroops } from '../core/battle';
import { tierOfCity } from '../core/data';
import { TERRAINS, TROOP_ORDER, TROOP_TYPES, canTrainNaval, recruitBias } from '../core/units';
import { icon } from './icons';
import { avatarHTML } from './portrait';
import { fmtPop, nodeLabel } from './labels';

export type CommandMode = 'normal' | 'attack' | 'move';

function bar(label: string, value: number, max: number, warn = false): string {
  const pct = Math.max(0, Math.min(100, Math.round((value / Math.max(1, max)) * 100)));
  return `<div class="ibar ${warn ? 'warn' : ''}"><span>${label}</span><i><b style="width:${pct}%"></b></i><em>${fmtTroops(value)}</em></div>`;
}

/** 驻军构成与选址地形：兵种 chips + 地形说明 + 征募偏向 */
function mixSection(c: City): string {
  const chips = TROOP_ORDER.map((t) => {
    const n = c.mix[t];
    return `<span class="mix-chip mix-${t}${n <= 0 ? ' zero' : ''}" title="${TROOP_TYPES[t].desc}">${TROOP_TYPES[t].name} ${fmtTroops(n)}</span>`;
  }).join('');
  const bias = recruitBias(c);
  const biasNames = TROOP_ORDER.filter((t) => bias[t] >= 20)
    .sort((a, b) => bias[b] - bias[a])
    .map((t) => TROOP_TYPES[t].name);
  const naval = canTrainNaval(c) ? '江河之滨，可练水兵。' : '';
  return `<div class="section-title">驻军构成 · ${TERRAINS[c.terrain].name}</div>
    <div class="mix-row">${chips}</div>
    <div class="mix-hint" title="${TERRAINS[c.terrain].desc}">${TERRAINS[c.terrain].desc}${biasNames.length ? ` 本邑之军以${biasNames.join('、')}为多。` : ''}${naval}</div>`;
}

function genRowHtml(
  s: GameState,
  g: General,
  isMine: boolean,
  mode: CommandMode,
  allowMove = true,
): string {
  const e = effStats(s, g);
  const bonus = (base: number, v: number): string =>
    v > base ? `${v}<em class="bonus">+${v - base}</em>` : `${v}`;
  const skills = g.skills.map(skillBadge)
    .join(' ');
  const tr = equippedTreasure(s, g);
  const trTag = tr ? `<i class="skill treasure-tag" title="${tr.name}：${tr.desc}">${tr.name}</i>` : '';
  const moveBtn =
    isMine && !g.acted && mode === 'normal' && allowMove
      ? `<button class="mini" data-movegen="${g.id}">调任</button>`
      : '';
  const fac = g.faction ? s.factions[g.faction] : null;
  const isLord = isFactionLord(s, g);
  const rankTag = g.faction && !isLord ? rankBadge(g.rank) : '';
  const loyaltyTag = isLord ? '主公' : `忠${Math.max(0, g.loyalty)}`;
  return `<div class="gen gen-officer ${g.acted ? 'acted' : ''}" data-gid="${g.id}">
      ${avatarHTML(g, fac ? fac.color : null, 36, 'gen-av')}
      <span class="gen-identity"><span class="gen-name">${g.name}</span>
      ${rankTag}
      <span class="loyalty">${loyaltyTag}</span>${g.acted ? '<span class="gen-status">已行动</span>' : ''}</span>
      <span class="gen-abilities"><span class="gen-stats"><span>统<b>${bonus(g.lead, e.lead)}</b></span><span>武<b>${bonus(g.war, e.war)}</b></span><span>智<b>${bonus(g.int, e.int)}</b></span><span>政<b>${bonus(g.pol, e.pol)}</b></span></span>
      ${skills}${trTag}</span>
      ${moveBtn}
    </div>`;
}

/** 舆图上的选中城简卡 */
export function renderCityBrief(
  el: HTMLElement,
  s: GameState,
  cityId: string | null,
  onOpenDetail: () => void,
): void {
  if (!cityId || !s.cities[cityId]) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  const c = s.cities[cityId];
  const owner = c.owner ? s.factions[c.owner] : null;
  const gens = cityGenerals(s, cityId).slice(0, 3);
  const cap = garrisonCap(c);
  const pct = Math.min(100, Math.round((c.garrison / Math.max(1, cap)) * 100));
  const faces = gens
    .map((g) => avatarHTML(g, owner?.color ?? null, 28, 'brief-av'))
    .join('');

  el.hidden = false;
  el.innerHTML = `
    <div class="brief-head">
      <span class="brief-dot" style="background:${owner?.color ?? '#888'}"></span>
      <b>${c.name}</b>
      <i title="${c.kind === 'city' ? tierOfCity(c).desc : ''}">${nodeLabel(c)}</i>
      <button type="button" class="brief-more" id="brief-more" title="打开详情">详情</button>
    </div>
    <div class="brief-bar" title="驻军 ${fmtTroops(c.garrison)} / ${fmtTroops(cap)}${c.reserve > 0 ? `｜民兵 ${fmtTroops(c.reserve)}` : ''}"><span style="width:${pct}%"></span></div>
    <div class="brief-meta">${TERRAINS[c.terrain].name} · 驻军 ${fmtTroops(c.garrison)}${c.reserve > 0 ? ` + 民兵 ${fmtTroops(c.reserve)}` : ''} · 城防 ${c.defense} · 士气 ${c.morale}</div>
    <div class="brief-gens">${faces || '<span class="brief-empty">无将镇守</span>'}</div>
  `;
  el.querySelector('#brief-more')!.addEventListener('click', onOpenDetail);
}

/** 侧栏城池查阅（无行动按钮） */
export function renderCityDetail(
  body: HTMLElement,
  s: GameState,
  cityId: string | null,
  mode: CommandMode,
  onOpenGen: (gid: string) => void,
  onStartMove: (gid: string) => void,
  opts?: { allowMove?: boolean; showNeighbors?: boolean; militaryHTML?: string },
): void {
  if (!cityId || !s.cities[cityId]) {
    body.innerHTML = '<div class="placeholder">点选舆图上的城池查阅详情。</div>';
    return;
  }
  const c = s.cities[cityId];
  const owner = c.owner ? s.factions[c.owner] : null;
  const isMine = c.owner === s.playerFaction;
  const gens = cityGenerals(s, cityId);
  const caps = captivesIn(s, cityId);
  const cap = garrisonCap(c);
  const pc = popCap(c);
  const tier = tierOfCity(c);

  let html = `
    <div class="city-head">
      <h2>${entityText(c.name)}</h2>
      <span class="kind-tag k-${c.kind}" title="${c.kind === 'city' ? tier.desc : ''}">${nodeLabel(c)}</span>
      <span class="owner" style="--faction-color:${owner ? owner.color : 'var(--ink-3)'}">${icon('flag')}${owner ? owner.name : '无主之地'}</span>
    </div>
  `;

  if (c.kind === 'city') {
    const salary = owner ? citySalary(s, cityId) : 0;
    html += `
      <div class="inspect-bars">
        ${bar('商业', c.commerce, 999)}
        ${bar('农业', c.agriculture, 999)}
        ${bar('人口', c.population, pc, c.population < 30000)}
      </div>
      <div class="inspect-bars inspect-military">
        ${bar('城防', c.defense, tier.defenseCap)}
        ${bar('士气', c.morale, 100, c.morale < 40)}
        ${bar('驻军', c.garrison, cap, c.garrison < 1000)}
      </div>
      <div class="inspect-stock">
        <span>${icon('grain')}粮 <b>${fmtTroops(c.food)}</b></span>
        <span>${icon('coin')}钱 <b>${fmtTroops(c.gold)}</b></span>
        ${owner ? `<span class="${salary > c.gold ? 'warn-v' : ''}">${icon('stamp')}月俸 <b>${fmtTroops(salary)}</b></span>` : ''}
        ${tier.reserveCap > 0 ? `<span title="民兵上限 ${fmtTroops(tier.reserveCap)}">${icon('helmet')}民兵 <b>${fmtTroops(c.reserve)}</b>${c.reserve > 0 ? `<em>服役余${Math.max(0, (c.reserveUntil ?? s.year * 12 + s.month + 3) - (s.year * 12 + s.month))}月 · 税粮−20%</em>` : ''}</span>` : ''}
      </div>
      <div class="inspect-res">
        ${opts?.militaryHTML !== undefined ? '' : `<span title="${tier.desc}">器械 <b>${tier.siegeName || '无'}</b>${tier.siegeBonus > 1 ? `<em>攻城 +${Math.round((tier.siegeBonus - 1) * 100)}%</em>` : ''}</span>`}
        ${opts?.showNeighbors === false ? '' : `<span>邻城 <b>${c.neighbors.map((n) => s.cities[n].name).join('、')}</b></span>`}
      </div>
    `;
  } else {
    const rows: string[] = [
      bar('城防', c.defense, 500),
      bar('士气', c.morale, 100, c.morale < 40),
      bar('驻军', c.garrison, cap, c.garrison < 1000),
    ];
    html += `<div class="inspect-bars inspect-military">${rows.join('')}</div><div class="inspect-res">`;
    if (c.kind === 'fort') {
      html += `<span>主城 ${s.cities[c.mainId ?? '']?.name ?? '?'}</span>`;
      html += `<span>四月输金 ${fmtTroops(annualYield(c.yieldGold ?? 0))}、十月输粮 ${fmtTroops(annualYield(c.yieldFood ?? 0))}</span>`;
    }
    if (c.kind === 'pass') {
      html += `<span>扼路 ${c.neighbors.map((n) => s.cities[n].name).join('、')}</span>`;
    }
    if (c.kind === 'port') {
      html += `<span>靠附 ${s.cities[c.linkId ?? '']?.name ?? '?'}</span>`;
      html += `<span>四月贸易 钱 ${fmtTroops(annualYield(c.trade ?? 0))}</span>`;
      html += `<span>水程 ${c.water.map((n) => s.cities[n].name).join('、') || '无'}</span>`;
    }
    html += '</div>';
  }

  if (gens.length) {
    html += `<div class="section-title">守将（${gens.length}）</div>`;
    for (const g of gens) html += genRowHtml(s, g, isMine, mode, opts?.allowMove !== false);
  } else if (c.kind === 'city') {
    html += `<div class="note">无将镇守</div>`;
  }

  if (caps.length) {
    html += `<div class="section-title">俘虏（${caps.length}）</div>`;
    for (const g of caps) {
      html += `<div class="gen" data-gid="${g.id}">${avatarHTML(g, null, 30)}<span class="gen-name">${g.name}</span><span class="gen-stats">统${g.lead} 武${g.war} 智${g.int} 政${g.pol}</span><span class="captive-tag">被俘 · 忠${Math.max(0, g.loyalty)}</span></div>`;
    }
  }

  html += opts?.militaryHTML ?? mixSection(c);

  body.innerHTML = html;
  body.querySelectorAll<HTMLButtonElement>('button[data-movegen]').forEach((b) => {
    b.addEventListener('click', () => onStartMove(b.dataset.movegen!));
  });
  body.querySelectorAll<HTMLElement>('.gen[data-gid]').forEach((row) => {
    row.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      onOpenGen(row.dataset.gid!);
    });
  });
}
