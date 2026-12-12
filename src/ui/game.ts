import { GameState, General, LogEntry, TreasureDef } from '../core/types';
import {
  actConscript,
  actEquip,
  actInternal,
  actMove,
  actRecruit,
  actSearch,
  actSearchTreasure,
  actSettle,
  actUnequip,
  captivesIn,
  checkVictory,
  cityGenerals,
  createNewGame,
  deployCap,
  effStats,
  endTurn,
  equippedTreasure,
  factionCities,
  factionGenerals,
  garrisonCap,
  playerDefeated,
  popCap,
  stashTreasuresOf,
  cityCommandCap,
  citySalary,
} from '../core/engine';
import { AttackForce, BattleReport, DuelReport, DuelRound, fmtTroops, roughPower, tryAttack } from '../core/battle';
import { RANKS, SKILLS, TREASURES } from '../core/data';
import { AWARDS, PRESTIGE_TITLES, addPrestige, newAwards, nextPrestigeTitle, prestigeTitleOf } from '../core/awards';
import { EventDef, applyEventChoice, rollEvent } from '../core/events';
import { countUp, deltaBadge, floatAt, floatFx, quake, retriggerAnim, sealToast, turnBanner } from './fx';
import { sfx } from './audio';
import { animateMarch, renderMap } from './map';
import { avatarHTML, moodOf, portraitSVG } from './portrait';

type Mode = 'normal' | 'attack' | 'move';
type Tab = 'city' | 'gens' | 'treasures' | 'army' | 'deeds';
type GenFilter = 'mine' | 'free' | 'captive' | 'all';

/** 跨局留名堂（localStorage） */
interface MetaRecord {
  runs: number;
  bestCities: number;
  bestPrestige: number;
}

const META_KEY = 'fhzl_meta_v1';
const AWARDS_KEY = 'fhzl_awards_v1';

function loadMeta(): MetaRecord {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (raw) return { runs: 0, bestCities: 0, bestPrestige: 0, ...JSON.parse(raw) };
  } catch {
    /* 忽略存储失败 */
  }
  return { runs: 0, bestCities: 0, bestPrestige: 0 };
}

function saveMeta(m: MetaRecord): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(m));
  } catch {
    /* 忽略存储失败 */
  }
}

const NODE_KIND_LABEL: Record<string, string> = { city: '城池', fort: '副城', pass: '关隘', port: '港口' };

const SEASON = ['春', '春', '春', '夏', '夏', '夏', '秋', '秋', '秋', '冬', '冬', '冬'];

const RARITY: Record<string, { label: string; cls: string }> = {
  rare: { label: '上品', cls: 'rar-rare' },
  epic: { label: '珍品', cls: 'rar-epic' },
  legend: { label: '绝世', cls: 'rar-legend' },
};

const KIND_LABEL: Record<string, string> = {
  blade: '刀', sword: '剑', spear: '矛', horse: '马', armor: '甲',
  book: '兵书', tally: '符', jade: '玉', vessel: '器皿',
};

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function fmtPop(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  return `${n}`;
}

export class GameController {
  private s: GameState;
  private root: HTMLElement;
  private mode: Mode = 'normal';
  private tab: Tab = 'city';
  private selected: string | null = null;
  private attackFrom: string | null = null;
  private moveGid: string | null = null;
  private genFilter: GenFilter = 'mine';
  private genQuery = '';
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private logDom: LogEntry[] = [];
  private meta: MetaRecord = loadMeta();
  private unlockedAwards = new Set<string>();
  private prevTotals: Record<string, number> | null = null;
  // 舆图视口：缩放/平移（参考大屏舆图观感）
  private view = { x: 0, y: 0, w: 1440, h: 900 };
  private dragState: { sx: number; sy: number; vx: number; vy: number; moved: boolean } | null = null;
  private dragMoved = false;

  private els: Record<string, HTMLElement> = {};
  private svg!: SVGSVGElement;

  constructor(root: HTMLElement) {
    this.root = root;
    this.s = createNewGame();
    this.meta.runs += 1;
    saveMeta(this.meta);
    this.buildDom();
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.cancelMode();
    });
    this.render();
  }

  // ---------- DOM 骨架 ----------

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="topbar">
        <div class="title">烽火逐鹿</div>
        <div class="topinfo" id="topinfo"></div>
        <div class="topbtns">
          <button id="btn-sound" class="icon-btn" title="音效开关">音</button>
          <button id="btn-endturn" class="primary">结束回合</button>
          <button id="btn-new">新对局</button>
        </div>
      </div>
      <div class="hint" id="hint"></div>
      <div class="main">
        <div class="mapwrap">
          <svg id="map" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid meet"></svg>
          <div class="mapzoom">
            <button id="zoom-in" title="放大">＋</button>
            <button id="zoom-out" title="缩小">－</button>
            <button id="zoom-reset" title="全览">全</button>
          </div>
          <div class="legend" id="legend"></div>
          <div class="city-tip" id="city-tip" hidden></div>
        </div>
        <aside class="sidebar">
          <div class="tabbar" id="tabbar">
            <button data-tab="city" class="active">城池</button>
            <button data-tab="gens">武将</button>
            <button data-tab="treasures">宝物</button>
            <button data-tab="army">军情</button>
            <button data-tab="deeds">功业</button>
          </div>
          <div class="tabbody" id="tabbody"></div>
        </aside>
      </div>
      <div class="logwrap"><div class="log" id="log"></div></div>
      <div class="toast" id="toast"></div>
      <div id="overlay-root"></div>
    `;
    const get = (id: string) => this.root.querySelector<HTMLElement>('#' + id)!;
    this.els.topinfo = get('topinfo');
    this.els.hint = get('hint');
    this.els.legend = get('legend');
    this.els.tabbar = get('tabbar');
    this.els.tabbody = get('tabbody');
    this.els.log = get('log');
    this.els.toast = get('toast');
    this.els.overlayRoot = get('overlay-root');
    this.els.tip = get('city-tip');
    this.els.mapwrap = this.root.querySelector<HTMLElement>('.mapwrap')!;
    this.svg = this.root.querySelector<SVGSVGElement>('#map')!;
    const soundBtn = get('btn-sound');
    const syncSound = (): void => {
      soundBtn.textContent = sfx.isMuted ? '默' : '音';
      soundBtn.classList.toggle('muted', sfx.isMuted);
    };
    syncSound();
    soundBtn.addEventListener('click', () => {
      sfx.toggleMute();
      syncSound();
      if (!sfx.isMuted) sfx.click();
    });
    get('btn-endturn').addEventListener('click', () => this.onEndTurn());
    get('btn-new').addEventListener('click', () => this.onNewGame());
    this.els.tabbar.querySelectorAll<HTMLButtonElement>('button[data-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        this.tab = b.dataset.tab as Tab;
        sfx.click();
        this.renderSidebar();
      });
    });
    get('zoom-in').addEventListener('click', () => this.zoomAt(this.view.x + this.view.w / 2, this.view.y + this.view.h / 2, 1 / 1.25));
    get('zoom-out').addEventListener('click', () => this.zoomAt(this.view.x + this.view.w / 2, this.view.y + this.view.h / 2, 1.25));
    get('zoom-reset').addEventListener('click', () => {
      this.view = { x: 0, y: 0, w: 1440, h: 900 };
      this.applyView();
    });
    this.svg.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const p = this.svgPoint(e.clientX, e.clientY);
        this.zoomAt(p.x, p.y, e.deltaY > 0 ? 1.15 : 1 / 1.15);
      },
      { passive: false },
    );
    this.svg.addEventListener('pointerdown', (e) => {
      this.dragState = { sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y, moved: false };
      this.dragMoved = false;
      this.svg.setPointerCapture?.(e.pointerId);
    });
    this.svg.addEventListener('pointermove', (e) => {
      if (!this.dragState) return;
      const ddx = e.clientX - this.dragState.sx;
      const ddy = e.clientY - this.dragState.sy;
      if (Math.abs(ddx) + Math.abs(ddy) > 6) this.dragState.moved = true;
      if (!this.dragState.moved) return;
      const rect = this.svg.getBoundingClientRect();
      const scale = Math.min(rect.width / this.view.w, rect.height / this.view.h);
      this.view.x = this.dragState.vx - ddx / scale;
      this.view.y = this.dragState.vy - ddy / scale;
      this.clampView();
      this.applyView();
      this.svg.classList.add('panning');
    });
    const endDrag = (): void => {
      this.dragMoved = this.dragState?.moved ?? false;
      this.dragState = null;
      this.svg.classList.remove('panning');
      setTimeout(() => {
        this.dragMoved = false;
      }, 0);
    };
    this.svg.addEventListener('pointerup', endDrag);
    this.svg.addEventListener('pointercancel', endDrag);
    this.svg.addEventListener('dblclick', () => {
      this.view = { x: 0, y: 0, w: 1440, h: 900 };
      this.applyView();
    });
  }

  // ---------- 舆图视口 ----------

  private applyView(): void {
    this.svg.setAttribute('viewBox', `${this.view.x} ${this.view.y} ${this.view.w} ${this.view.h}`);
  }

  private svgPoint(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.svg.getBoundingClientRect();
    const scale = Math.min(rect.width / this.view.w, rect.height / this.view.h);
    const ox = (rect.width - this.view.w * scale) / 2;
    const oy = (rect.height - this.view.h * scale) / 2;
    return { x: this.view.x + (clientX - rect.left - ox) / scale, y: this.view.y + (clientY - rect.top - oy) / scale };
  }

  private zoomAt(cx: number, cy: number, factor: number): void {
    const nw = Math.max(360, Math.min(1440, this.view.w * factor));
    const nh = nw * (900 / 1440);
    this.view.x = cx - (cx - this.view.x) * (nw / this.view.w);
    this.view.y = cy - (cy - this.view.y) * (nh / this.view.h);
    this.view.w = nw;
    this.view.h = nh;
    this.clampView();
    this.applyView();
  }

  private clampView(): void {
    this.view.x = Math.max(-160, Math.min(1440 - this.view.w + 160, this.view.x));
    this.view.y = Math.max(-120, Math.min(900 - this.view.h + 120, this.view.y));
  }

  // ---------- 渲染 ----------

  private render(): void {
    this.renderTop();
    this.renderHint();
    this.renderMapNow();
    this.renderSidebar();
    this.renderLegend();
    this.renderLog();
  }

  private renderTop(): void {
    const s = this.s;
    const f = s.factions[s.playerFaction];
    const mine = factionCities(s, s.playerFaction);
    const sum = (fn: (c: (typeof mine)[number]) => number): number => mine.reduce((t, c) => t + fn(c), 0);
    const now: Record<string, number> = {
      city: mine.length,
      troops: sum((c) => c.garrison),
      gold: sum((c) => c.gold),
      food: sum((c) => c.food),
      pop: sum((c) => c.population),
    };
    this.els.topinfo.innerHTML = `
      <span class="date-badge">${s.year}年 · ${SEASON[s.month - 1]}${s.month}月</span>
      <span class="fac"><span class="faction-dot" style="background:${f.color}"></span><b>${f.name}</b></span>
      <span class="res" title="城池"><i class="ri">城</i><b data-res="city">${mine.length}/${Object.values(s.cities).filter((x) => x.kind === 'city').length}</b></span>
      <span class="res" title="总兵力"><i class="ri">兵</i><b data-res="troops">${fmtTroops(now.troops)}</b></span>
      <span class="res" title="金钱"><i class="ri gold">金</i><b data-res="gold">${fmtTroops(now.gold)}</b></span>
      <span class="res" title="粮草"><i class="ri food">粮</i><b data-res="food">${fmtTroops(now.food)}</b></span>
      <span class="res" title="人口"><i class="ri pop">民</i><b data-res="pop">${fmtPop(now.pop)}</b></span>
    `;
    // 数字滚动 + 增量徽记：与上一次渲染相比的变化一目了然
    const fmts: Record<string, (n: number) => string> = {
      city: (n) => `${n}`,
      troops: fmtTroops,
      gold: fmtTroops,
      food: fmtTroops,
      pop: fmtPop,
    };
    if (this.prevTotals) {
      for (const k of Object.keys(now)) {
        const prev = this.prevTotals[k];
        if (prev === undefined || prev === now[k]) continue;
        const b = this.els.topinfo.querySelector<HTMLElement>(`b[data-res="${k}"]`);
        const res = b?.closest<HTMLElement>('.res');
        if (b && k !== 'city') countUp(b, prev, now[k], fmts[k]);
        if (res) deltaBadge(res, `${now[k] - prev > 0 ? '+' : '-'}${fmts[k](Math.abs(now[k] - prev))}`, now[k] > prev);
      }
    }
    this.prevTotals = now;
  }

  private renderHint(): void {
    let text = '点击据点查看详情；滚轮缩放、拖拽平移舆图；右栏「城池/武将/宝物/军情」四页签管理全局。';
    if (this.mode === 'attack') {
      text = '进攻模式：点击红色目标城市发起进攻（绿色虚线城可会攻），Esc 取消。';
    } else if (this.mode === 'move') {
      text = '调任模式：点击绿色虚线友城完成迁驻，Esc 取消。';
    }
    this.els.hint.textContent = text;
  }

  private renderMapNow(): void {
    const opts = {
      selectedId: this.selected,
      targetIds: new Set<string>(),
      sourceIds: new Set<string>(),
      moveTargets: new Set<string>(),
    };
    if (this.mode === 'attack' && this.attackFrom) {
      const from = this.s.cities[this.attackFrom];
      opts.sourceIds.add(from.id);
      for (const n of from.neighbors) {
        const o = this.s.cities[n];
        if (o.owner !== from.owner) opts.targetIds.add(n);
        else opts.sourceIds.add(n);
      }
    }
    if (this.mode === 'move' && this.moveGid) {
      const g = this.s.generals[this.moveGid];
      if (g && g.cityId) {
        for (const n of this.s.cities[g.cityId].neighbors) {
          const o = this.s.cities[n];
          if (o.owner === this.s.playerFaction && o.kind === 'city' && !this.s.cities[g.cityId].water.includes(n)) {
            opts.moveTargets.add(n);
          }
        }
      }
    }
    renderMap(this.svg, this.s, opts, (id) => this.onCityClick(id), (id, e) => this.onCityHover(id, e));
  }

  /** 城池悬停：浮出小签，一眼看清守军/守将/归属 */
  private onCityHover(id: string | null, e: PointerEvent | null): void {
    const tip = this.els.tip;
    if (!id || !e || this.dragState) {
      tip.hidden = true;
      return;
    }
    const s = this.s;
    const c = s.cities[id];
    if (!c) return;
    const owner = c.owner ? s.factions[c.owner] : null;
    const gens = cityGenerals(s, id);
    const cap = garrisonCap(c);
    const pct = Math.min(100, Math.round((c.garrison / Math.max(1, cap)) * 100));
    tip.innerHTML = `
      <div class="tip-head"><b>${c.name}</b><i>${NODE_KIND_LABEL[c.kind]}</i>
        <span style="color:${owner ? owner.color : 'var(--ink-3)'}">${owner ? owner.name : '无主'}</span></div>
      <div class="tip-row">驻军 ${fmtTroops(c.garrison)}<span class="tip-bar"><span style="width:${pct}%"></span></span></div>
      <div class="tip-row">城防 ${c.defense} · 士气 ${c.morale}${c.kind === 'city' ? ` · 商${c.commerce} 农${c.agriculture}` : ''}</div>
      <div class="tip-row">${gens.length ? `守将 ${gens.map((g) => g.name).join('、')}` : c.kind === 'city' ? '无将镇守' : ''}</div>
      ${this.mode === 'attack' ? '<div class="tip-hint">点击发起进攻</div>' : this.mode === 'move' ? '' : '<div class="tip-hint">点击查看 · 经营</div>'}
    `;
    tip.hidden = false;
    const wrapRect = this.els.mapwrap.getBoundingClientRect();
    let x = e.clientX - wrapRect.left + 16;
    let y = e.clientY - wrapRect.top + 12;
    const tw = tip.offsetWidth || 200;
    const th = tip.offsetHeight || 90;
    if (x + tw > wrapRect.width - 8) x = e.clientX - wrapRect.left - tw - 12;
    if (y + th > wrapRect.height - 8) y = wrapRect.height - th - 8;
    tip.style.left = `${Math.max(4, x)}px`;
    tip.style.top = `${Math.max(4, y)}px`;
  }

  /** viewBox 坐标 → 地图容器内像素坐标（供城头浮字定位） */
  private svgToScreen(x: number, y: number): { x: number; y: number } {
    const rect = this.svg.getBoundingClientRect();
    const scale = Math.min(rect.width / this.view.w, rect.height / this.view.h);
    const ox = (rect.width - this.view.w * scale) / 2;
    const oy = (rect.height - this.view.h * scale) / 2;
    return { x: ox + (x - this.view.x) * scale, y: oy + (y - this.view.y) * scale };
  }

  /** 城头浮字：行动结果在城池位置上飘出 */
  private floatOnMap(cityId: string, text: string, cls = ''): void {
    const c = this.s.cities[cityId];
    if (!c) return;
    const p = this.svgToScreen(c.x, c.y - 58);
    floatAt(this.els.mapwrap, p.x, p.y, text, cls);
  }

  private renderLegend(): void {
    const counts: Record<string, number> = {};
    for (const c of Object.values(this.s.cities)) {
      if (c.owner) counts[c.owner] = (counts[c.owner] ?? 0) + 1;
    }
    const rows = Object.values(this.s.factions)
      .map((f) => ({ f, n: counts[f.id] ?? 0 }))
      .filter((r) => r.n > 0)
      .sort((a, b) => (a.f.isPlayer ? -1 : b.f.isPlayer ? 1 : b.n - a.n));
    const kindChips = `
      <span class="chip kind"><i class="kg g-city"></i>城池·可经营</span>
      <span class="chip kind"><i class="kg g-fort"></i>副城·输饷</span>
      <span class="chip kind"><i class="kg g-pass"></i>关隘·扼路</span>
      <span class="chip kind"><i class="kg g-port"></i>港口·通海</span>
      <span class="chip kind"><i class="kg g-water"></i>水程·奇袭</span>`;
    this.els.legend.innerHTML = rows
      .map(
        (r) =>
          `<span class="chip ${r.f.isPlayer ? 'me' : ''}"><span class="dot" style="background:${r.f.color}"></span>${r.f.name} ${r.n}城</span>`,
      )
      .join('') + kindChips;
  }

  private renderLog(): void {
    const log = this.s.log;
    const el = this.els.log;
    const shown = this.logDom;
    // 无新条目
    if (shown.length && shown.length === log.length && shown[shown.length - 1] === log[log.length - 1]) return;
    // 旧条目仍在（未被日志上限截断）：只追加新条目并施加入场动画
    const start = log.length - shown.length;
    const continuous = start >= 0 && shown.every((e, i) => log[start + i] === e);
    if (shown.length && continuous) {
      for (const l of log.slice(start + shown.length)) el.appendChild(this.logEntryEl(l, true));
      this.logDom = log.slice(start);
      el.scrollTop = el.scrollHeight;
      return;
    }
    // 全量重建（开局 / 换局 / 日志被截断）
    const animate = log.length <= 60;
    el.innerHTML = log.map((l) => this.logEntryHtml(l, animate)).join('');
    this.logDom = log.slice();
    el.scrollTop = el.scrollHeight;
  }

  private logEntryHtml(l: LogEntry, animate: boolean): string {
    return `<div class="entry ${l.kind}${animate ? ' log-in' : ''}"><span class="date">${l.year}年${l.month}月</span>${escapeHtml(l.text)}</div>`;
  }

  private logEntryEl(l: LogEntry, animate: boolean): HTMLElement {
    const tpl = document.createElement('template');
    tpl.innerHTML = this.logEntryHtml(l, animate).trim();
    return tpl.content.firstElementChild as HTMLElement;
  }

  // ---------- 侧栏 ----------

  private renderSidebar(): void {
    this.els.tabbar.querySelectorAll<HTMLButtonElement>('button[data-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === this.tab);
    });
    const body = this.els.tabbody;
    if (this.tab === 'city') this.renderCityTab(body);
    else if (this.tab === 'gens') this.renderGensTab(body);
    else if (this.tab === 'treasures') this.renderTreasuresTab(body);
    else if (this.tab === 'army') this.renderArmyTab(body);
    else this.renderDeedsTab(body);
  }

  private renderCityTab(body: HTMLElement): void {
    const cid = this.selected;
    if (!cid || !this.s.cities[cid]) {
      body.innerHTML =
        '<div class="placeholder">点击地图上的城市查看详情。<br><br>己方城市可：发展内政、安民聚粮、访贤寻宝、征兵、调任武将、会攻邻城。<br><br>提示：兵力不足时，可联合相邻友军城多路会攻；「武将」「宝物」页签可通览全局、给武将佩宝。</div>';
      return;
    }
    const s = this.s;
    const c = s.cities[cid];
    const owner = c.owner ? s.factions[c.owner] : null;
    const isMine = c.owner === s.playerFaction;
    const gens = cityGenerals(s, cid);
    const caps = captivesIn(s, cid);
    const cap = garrisonCap(c);
    const pc = popCap(c);

    const stat = (k: string, v: string | number, warn = false) =>
      `<span class="k">${k}</span><span class="v ${warn ? 'warn-v' : ''}">${v}</span>`;

    let html = `
      <div class="city-head">
        <h2>${c.name}</h2>
        <span class="kind-tag k-${c.kind}">${NODE_KIND_LABEL[c.kind]}</span>
        <span class="owner" style="color:${owner ? owner.color : 'var(--ink-3)'}">${owner ? owner.name : '无主之地'}</span>
        <span class="size">${c.kind === 'city' ? '★'.repeat(c.size) : ''}</span>
      </div>
    `;

    if (c.kind === 'city') {
      html += `
      <div class="stats">
        ${stat('商业', c.commerce)}${stat('农业', c.agriculture)}
        ${stat('城防', c.defense)}${stat('士气', c.morale, c.morale < 40)}
        ${stat('人口', `${fmtPop(c.population)} / ${fmtPop(pc)}`, c.population < 30000)}
        ${stat('驻军', `${fmtTroops(c.garrison)} / ${fmtTroops(cap)}`, c.garrison < 1000)}
        ${stat('粮食', fmtTroops(c.food), c.food < 300)}
        ${stat('金钱', fmtTroops(c.gold))}${stat('邻城', c.neighbors.map((n) => s.cities[n].name).join('、'))}
        ${owner ? stat('月俸', `${citySalary(s, cid)} 钱`, citySalary(s, cid) > c.gold) : ''}
      </div>
      <div class="popbar" title="人口 / 上限"><div class="popfill" style="width:${Math.min(100, Math.round((c.population / pc) * 100))}%"></div></div>
      `;
    } else {
      const rows: [string, string | number, boolean?][] = [
        ['城防', c.defense],
        ['士气', c.morale, c.morale < 40],
        ['驻军', `${fmtTroops(c.garrison)} / ${fmtTroops(cap)}`, c.garrison < 1000],
      ];
      if (c.kind === 'fort') {
        rows.push(['主城', s.cities[c.mainId ?? '']?.name ?? '?']);
        rows.push(['月输', `粮 ${c.yieldFood ?? 0}、钱 ${c.yieldGold ?? 0}`]);
      }
      if (c.kind === 'pass') {
        rows.push(['扼路', c.neighbors.map((n) => s.cities[n].name).join('、')]);
      }
      if (c.kind === 'port') {
        rows.push(['靠附', s.cities[c.linkId ?? '']?.name ?? '?']);
        rows.push(['贸易', `钱 ${c.trade ?? 0} / 月`]);
        rows.push(['水程', c.water.map((n) => s.cities[n].name).join('、') || '无']);
      }
      html += `<div class="stats">${rows.map(([k, v, w]) => stat(k, v, !!w)).join('')}</div>`;
    }

    if (c.kind !== 'city') {
      const note =
        c.kind === 'fort'
          ? '副城附于主城：与主城同主，则每月输粮饷入主城；主城陷落，副城俱陷。亦可为相邻据点所攻取。'
          : c.kind === 'pass'
            ? '关隘扼守道路：道路惟握关者可行。守关得地利（守军战力 +55%）；关隘无将，出兵按定额。'
            : '港口通海水：与靠附之城同主，则每月得贸易饷银。港口间水程可行舟师奇袭（登陆战力 -12%）。';
      html += `<div class="note">${note}</div>`;
    } else if (gens.length) {
      html += `<div class="section-title">守将（${gens.length}）</div>`;
      for (const g of gens) {
        html += this.genRow(g, isMine);
      }
    } else {
      html += `<div class="note">此城无将镇守，钱粮自损，守军日溃，户口日耗。</div>`;
    }

    if (caps.length) {
      html += `<div class="section-title">俘虏（${caps.length}）</div>`;
      for (const g of caps) {
        html += `<div class="gen">${avatarHTML(g, null, 30)}<span class="gen-name">${g.name}</span><span class="gen-stats">统${g.lead} 武${g.war} 智${g.int} 政${g.pol}</span><span class="captive-tag">被俘 · 忠${Math.max(0, g.loyalty)}</span></div>`;
      }
    }

    if (c.kind === 'city' && isMine && this.mode === 'normal') {
      html += `
        <div class="actions">
          <button data-act="commerce" title="政治最高的武将执行，商业+">发展商业</button>
          <button data-act="agriculture" title="政治最高的武将执行，农业+（产粮）">发展农业</button>
          <button data-act="defense" title="政治最高的武将执行，城防+">修缮城防</button>
          <button data-act="settle" title="耗粮200，招抚流民人口+，上限受商业农业制约">安民聚户</button>
          <button data-act="conscript" title="耗粮150钱200，从人口中征兵；政治课民、魅力募兵，皆增募兵数">征兵</button>
          <button data-act="search" title="耗钱100，可能发现在野贤才；智力识才、魅力招贤，皆增成功率">访贤寻才</button>
          <button data-act="seektreasure" title="耗钱150，掘取本城埋藏宝物；智谋越高越易得手">寻宝掘藏</button>
          ${caps.length ? '<button data-act="recruit" title="尝试劝降城中俘虏；政治晓以利害、魅力动以恩义">劝降俘虏</button>' : ''}
          <button data-act="attack" class="warn" style="flex-basis:100%">出城作战（会攻）</button>
        </div>
        <div class="note">每将每月一事；行动后变灰。相邻友军城可多路会攻。出战兵力受诸将指挥上限制约；诸将月俸由本城府库支给，钱不足则欠俸伤忠诚。</div>
      `;
    } else if (!isMine) {
      html += `<div class="note">${owner ? '敌方城池。从相邻己方城进入「出城作战」方可进攻。' : '无主之城，就近出兵即可收复。'}</div>`;
    }

    body.innerHTML = html;
    body.querySelectorAll<HTMLButtonElement>('button[data-act]').forEach((b) => {
      b.addEventListener('click', () => this.onAction(b.dataset.act!));
    });
    body.querySelectorAll<HTMLButtonElement>('button[data-movegen]').forEach((b) => {
      b.addEventListener('click', () => this.startMove(b.dataset.movegen!));
    });
    body.querySelectorAll<HTMLElement>('.gen[data-gid]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        this.openGenModal(row.dataset.gid!);
      });
    });
  }

  private genRow(g: General, isMine: boolean): string {
    const s = this.s;
    const e = effStats(s, g);
    const bonus = (base: number, v: number): string =>
      v > base ? `${v}<em class="bonus">+${v - base}</em>` : `${v}`;
    const skills = g.skills
      .map((id) => SKILLS[id])
      .filter(Boolean)
      .map((sk) => `<i class="skill" title="${sk.desc}">${sk.name}</i>`)
      .join(' ');
    const tr = equippedTreasure(s, g);
    const trTag = tr ? `<i class="skill treasure-tag" title="${tr.name}：${tr.desc}">${tr.name}</i>` : '';
    const moveBtn =
      isMine && !g.acted && this.mode === 'normal'
        ? `<button class="mini" data-movegen="${g.id}">调任</button>`
        : '';
    const fac = g.faction ? s.factions[g.faction] : null;
    const rankTag = g.faction
      ? `<i class="rank-tag" title="官职决定指挥上限与月俸">${RANKS[g.rank]?.name ?? ''}</i>`
      : '';
    return `<div class="gen ${g.acted ? 'acted' : ''}" data-gid="${g.id}">
      ${avatarHTML(g, fac ? fac.color : null, 36, 'gen-av')}
      <span class="gen-name">${g.name}</span>
      ${rankTag}
      <span class="gen-stats">统${bonus(g.lead, e.lead)} 武${bonus(g.war, e.war)} 智${bonus(g.int, e.int)} 政${bonus(g.pol, e.pol)}</span>
      ${skills}${trTag}
      <span class="loyalty">忠${g.loyalty}${g.acted ? ' · 已行动' : ''}</span>
      ${moveBtn}
    </div>`;
  }

  // ----- 武将页签 -----

  private renderGensTab(body: HTMLElement): void {
    const chips: [GenFilter, string][] = [
      ['mine', '我方'],
      ['free', '在野'],
      ['captive', '俘虏'],
      ['all', '全部'],
    ];
    body.innerHTML = `
      <div class="filterbar">
        ${chips.map(([f, label]) => `<button class="chip-btn ${this.genFilter === f ? 'on' : ''}" data-gf="${f}">${label}</button>`).join('')}
        <input class="gen-search" type="text" placeholder="搜索武将…" value="${escapeHtml(this.genQuery)}" />
      </div>
      <div class="gen-count" id="gen-count"></div>
      <div id="genlist"></div>
    `;
    body.querySelectorAll<HTMLButtonElement>('button[data-gf]').forEach((b) => {
      b.addEventListener('click', () => {
        this.genFilter = b.dataset.gf as GenFilter;
        this.renderSidebar();
      });
    });
    const input = body.querySelector<HTMLInputElement>('.gen-search')!;
    input.addEventListener('input', () => {
      this.genQuery = input.value;
      this.renderGenList();
    });
    this.renderGenList();
  }

  private rosterGenerals(): General[] {
    const s = this.s;
    const q = this.genQuery.trim();
    let list = Object.values(s.generals).filter((g) => {
      if (g.dead) return false;
      if (q && !g.name.includes(q)) return false;
      if (this.genFilter === 'mine') return g.faction === s.playerFaction && !g.captive;
      if (this.genFilter === 'free') return g.faction === null && !g.captive;
      if (this.genFilter === 'captive') return g.captive;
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

  private renderGenList(): void {
    const s = this.s;
    const list = this.rosterGenerals();
    const countEl = this.els.tabbody.querySelector<HTMLElement>('#gen-count');
    if (countEl) countEl.textContent = `共 ${list.length} 员`;
    const wrap = this.els.tabbody.querySelector<HTMLElement>('#genlist');
    if (!wrap) return;
    if (!list.length) {
      wrap.innerHTML = '<div class="note">无名将符合此筛选。</div>';
      return;
    }
    wrap.innerHTML = list
      .map((g) => {
        const e = effStats(s, g);
        const fac = g.faction ? s.factions[g.faction] : null;
        const loc = g.captive
          ? `囚于${g.cityId ? s.cities[g.cityId].name : '?'}`
          : g.faction === null
            ? '江湖在野'
            : g.cityId
              ? s.cities[g.cityId].name
              : '无驻地';
        const tr = equippedTreasure(s, g);
        const rankTag = g.faction
          ? `<i class="rank-tag" title="官职决定指挥上限与月俸">${RANKS[g.rank]?.name ?? ''}</i>`
          : '';
        return `<div class="gen-row" data-gid="${g.id}">
          ${avatarHTML(g, fac ? fac.color : null, 32)}
          <span class="gr-name">${g.name}</span>
          ${rankTag}
          <span class="gr-loc">${loc}</span>
          <span class="gr-stats">统${e.lead} 武${e.war} 智${e.int} 政${e.pol}</span>
          ${tr ? `<i class="skill treasure-tag" title="${tr.name}：${tr.desc}">${tr.name}</i>` : ''}
          <span class="gr-loy">忠${Math.max(0, g.loyalty)}</span>
        </div>`;
      })
      .join('');
    wrap.querySelectorAll<HTMLElement>('.gen-row').forEach((row) => {
      row.addEventListener('click', () => this.openGenModal(row.dataset.gid!));
    });
  }

  // ----- 宝物页签 -----

  private renderTreasuresTab(body: HTMLElement): void {
    const s = this.s;
    const stash = stashTreasuresOf(s, s.playerFaction);
    const held = factionGenerals(s, s.playerFaction)
      .map((g) => ({ g, tr: equippedTreasure(s, g) }))
      .filter((x) => x.tr);
    const total = Object.keys(TREASURES).length;
    const found = Object.values(s.treasures).filter((t) => t.holder.type !== 'hidden').length;

    let html = `<div class="section-title">府库（${stash.length}）</div>`;
    if (!stash.length) {
      html += '<div class="note">府库尚空。于己城「寻宝掘藏」，或攻占他城俘其守将，皆可得宝。</div>';
    }
    for (const tr of stash) {
      const r = RARITY[tr.rarity];
      html += `
        <div class="treasure-card ${r.cls}">
          <div class="tc-head">
            <span class="tc-name">${tr.name}</span>
            <span class="tc-rar">${r.label}</span>
            <span class="tc-kind">${KIND_LABEL[tr.kind] ?? tr.kind}</span>
          </div>
          <div class="tc-desc">${tr.desc}</div>
          <div class="tc-lore">${tr.lore}</div>
          <button class="mini btn-equip" data-def="${tr.id}">佩给武将</button>
        </div>`;
    }

    html += `<div class="section-title">已佩（${held.length}）</div>`;
    if (!held.length) {
      html += '<div class="note">尚无武将佩宝。</div>';
    }
    for (const { g, tr } of held) {
      const r = RARITY[tr!.rarity];
      html += `
        <div class="held-row ${r.cls}">
          <span class="held-gen">${g.name}</span>
          <span class="held-tr">${tr!.name}</span>
          <span class="held-desc">${tr!.desc}</span>
          <button class="mini btn-unequip" data-gid="${g.id}">卸下</button>
        </div>`;
    }

    html += `<div class="note">天下宝物共 ${total} 件，已出土 ${found} 件。其余埋藏诸城地下，遣智谋之将「寻宝掘藏」；宝物可佩、可卸、可随俘虏易主、随阵亡遗失。</div>`;

    body.innerHTML = html;
    body.querySelectorAll<HTMLButtonElement>('button.btn-equip').forEach((b) => {
      b.addEventListener('click', () => this.openEquipPicker(b.dataset.def!));
    });
    body.querySelectorAll<HTMLButtonElement>('button.btn-unequip').forEach((b) => {
      b.addEventListener('click', () => {
        const r = actUnequip(s, b.dataset.gid!);
        this.toast(r.msg);
        this.renderSidebar();
      });
    });
  }

  // ----- 军情页签 -----

  private renderArmyTab(body: HTMLElement): void {
    const s = this.s;
    const rows = Object.values(s.factions)
      .map((f) => {
        const cities = factionCities(s, f.id);
        if (!cities.length) return null;
        const gens = factionGenerals(s, f.id).filter((g) => !g.captive);
        const troops = cities.reduce((t, c) => t + c.garrison, 0);
        const pop = cities.reduce((t, c) => t + c.population, 0);
        return { f, nCity: cities.length, nGen: gens.length, troops, pop };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => (a.f.isPlayer ? -1 : b.f.isPlayer ? 1 : b.nCity - a.nCity));

    let html = `<div class="section-title">天下势力</div>
      <table class="army-table">
        <tr><th></th><th>势力</th><th>城池</th><th>武将</th><th>兵力</th><th>人口</th></tr>`;
    for (const r of rows) {
      html += `<tr class="${r.f.isPlayer ? 'me' : ''}">
        <td><span class="dot" style="background:${r.f.color}"></span></td>
        <td>${r.f.name}</td><td>${r.nCity}</td><td>${r.nGen}</td>
        <td>${fmtTroops(r.troops)}</td><td>${fmtPop(r.pop)}</td>
      </tr>`;
    }
    html += '</table>';

    const mine = factionCities(s, s.playerFaction);
    html += `<div class="section-title">我方城池（${mine.length}）</div>`;
    for (const c of mine) {
      const cap = Math.max(1, garrisonCap(c));
      const pct = Math.min(100, Math.round((c.garrison / cap) * 100));
      html += `
        <div class="mycity-row" data-cid="${c.id}">
          <span class="mc-name">${c.name}</span>
          <span class="mc-bar"><span class="mc-fill" style="width:${pct}%"></span></span>
          <span class="mc-num">${fmtTroops(c.garrison)}</span>
          <span class="mc-morale ${c.morale < 40 ? 'warn-v' : ''}">气${c.morale}</span>
          <span class="mc-food ${c.food < 300 ? 'warn-v' : ''}">粮${fmtTroops(c.food)}</span>
        </div>`;
    }
    html += '<div class="note">点击我方城池可跳转「城池」页签经营。兵力上限受城防与人口共同制约。</div>';

    body.innerHTML = html;
    body.querySelectorAll<HTMLElement>('.mycity-row').forEach((row) => {
      row.addEventListener('click', () => {
        this.selected = row.dataset.cid!;
        this.tab = 'city';
        this.renderSidebar();
        this.renderMapNow();
      });
    });
  }

  // ----- 功业页签 -----

  private renderDeedsTab(body: HTMLElement): void {
    const s = this.s;
    const title = prestigeTitleOf(s);
    const next = nextPrestigeTitle(s);
    // 当前阶与下一阶的威望区间，用于进度条
    const ladder = PRESTIGE_TITLES.map((t) => t.at);
    let lo = 0;
    let hi = ladder[ladder.length - 1];
    for (let i = 0; i < ladder.length; i++) {
      if (s.prestige >= ladder[i]) lo = ladder[i];
      if (s.prestige < ladder[i]) {
        hi = ladder[i];
        break;
      }
    }
    const pct = hi > lo ? Math.round(((s.prestige - lo) / (hi - lo)) * 100) : 100;

    const html = `
      <div class="deeds-head">
        <div class="deeds-title">主公 · <b>${title}</b></div>
        <div class="deeds-prestige">威望 ${s.prestige}${next ? ` · 晋「${next.name}」需 ${next.at}` : ' · 位极人臣'}</div>
        <div class="deeds-bar"><span style="width:${Math.min(100, pct)}%"></span></div>
      </div>
      <div class="section-title">功业谱（${this.unlockedAwards.size}/${AWARDS.length}）</div>
      <div class="award-grid">
        ${AWARDS.map((a) => {
          const on = this.unlockedAwards.has(a.id);
          const pr = on ? null : a.progress?.(s);
          return `<div class="award ${on ? 'on' : ''}" title="${a.desc}">
            <span class="aw-seal">${a.icon}</span>
            <span class="aw-name">${a.name}</span>
            ${pr ? `<span class="aw-prog">${pr.cur}/${pr.max}</span>` : ''}
          </div>`;
        }).join('')}
      </div>
      <div class="note">达成功业即时恩赏威望；威望晋封，诸城得钱。功业本局结算，留名堂跨局累积。</div>
      <div class="deeds-meta">留名堂：历经 ${this.meta.runs} 局 · 最多 ${this.meta.bestCities} 城 · 最高威望 ${this.meta.bestPrestige}</div>
    `;
    body.innerHTML = html;
  }

  // ---------- 武将详情 ----------

  private openGenModal(gid: string): void {
    const s = this.s;
    const g = s.generals[gid];
    if (!g) return;
    const e = effStats(s, g);
    const isMine = g.faction === s.playerFaction && !g.captive;
    const fac = g.faction ? s.factions[g.faction] : null;
    const tr = equippedTreasure(s, g);
    const loc = g.dead
      ? '已阵亡'
      : g.captive
        ? `被俘，囚于${g.cityId ? s.cities[g.cityId].name : '?'}`
        : g.faction === null
          ? '江湖在野（可于附近城池访贤登用）'
          : g.cityId
            ? `驻于${s.cities[g.cityId].name}`
            : '无驻地';

    const statRow = (label: string, base: number, v: number): string =>
      `<div class="gm-stat">
        <span class="gm-stat-k">${label}</span>
        <span class="gm-stat-bar"><span style="width:${Math.min(100, v)}%"></span></span>
        <span class="gm-stat-v">${v}${v > base ? `<em class="bonus">+${v - base}</em>` : ''}<i class="gm-base">（本${base}）</i></span>
      </div>`;

    const skills = g.skills.length
      ? g.skills
          .map((id) => SKILLS[id])
          .filter(Boolean)
          .map((sk) => `<div class="gm-skill"><b>${sk.name}</b>　${sk.desc}</div>`)
          .join('')
      : '<div class="note">未习特技。</div>';

    const rankDef = RANKS[g.rank] ?? RANKS.common;
    const inService = !!g.faction && !g.captive; // 在任且非囚虏：指挥与俸禄有效
    const infoRow = (k: string, v: string): string => `<span class="k">${k}</span><span class="v">${v}</span>`;

    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="modal gen-modal">
        <div class="gm-head">
          <div class="gm-face" style="border-color:${fac ? fac.color : 'var(--ink-3)'}">${portraitSVG(g, { color: fac ? fac.color : null, mood: moodOf(g) })}</div>
          <div class="gm-id">
            <div class="gm-name">${g.name}<span class="gm-tag" style="color:${fac ? fac.color : 'var(--ink-2)'}">${fac ? fac.name : '在野'}</span>${g.captive ? '<span class="gm-tag captive">被俘</span>' : ''}</div>
            <div class="gm-loc">${loc}${!g.dead && !g.captive && g.faction ? ` · 忠诚 ${Math.max(0, g.loyalty)}` : ''}${!g.dead && g.acted ? ' · 本月已行动' : ''}</div>
          </div>
          <button class="mini gm-close" id="btn-close-gen">×</button>
        </div>
        <div class="stats gm-info">
          ${infoRow('官职', g.faction ? rankDef.name : '白身（未仕）')}
          ${infoRow('指挥', inService ? `上限 ${fmtTroops(rankDef.cap)}` : '—')}
          ${infoRow('俸禄', inService ? `${rankDef.salary} 钱/月` : '—')}
          ${infoRow('功勋', `${g.merit}`)}
        </div>
        <div class="gm-stats">
          ${statRow('统率', g.lead, e.lead)}
          ${statRow('武力', g.war, e.war)}
          ${statRow('智力', g.int, e.int)}
          ${statRow('政治', g.pol, e.pol)}
          ${statRow('魅力', g.charm, g.charm)}
        </div>
        <div class="gm-skills">${skills}</div>
        <div class="gm-treasure">
          ${
            tr
              ? `<span class="gm-tr-label">佩宝</span><span class="gm-tr-name ${RARITY[tr.rarity].cls}">${tr.name}</span><span class="gm-tr-desc">${tr.desc}</span>${
                  isMine ? '<button class="mini" id="btn-unequip-gm">卸下</button>' : ''
                }`
              : `<span class="gm-tr-label">佩宝</span><span class="note" style="margin:0">无${isMine ? '（可佩府库宝物）' : ''}</span>`
          }
        </div>
        ${
          isMine
            ? `<div class="btnrow">
                <button id="btn-equip-gm">佩宝物</button>
                ${!g.acted && g.cityId && s.cities[g.cityId].owner === s.playerFaction ? '<button id="btn-move-gm">调任</button>' : ''}
                <button id="btn-close-gen2" class="primary">关闭</button>
              </div>`
            : '<div class="btnrow"><button id="btn-close-gen2" class="primary">关闭</button></div>'
        }
      </div>`;
    this.els.overlayRoot.appendChild(overlay);

    const close = (): void => overlay.remove();
    overlay.querySelector('#btn-close-gen')!.addEventListener('click', close);
    overlay.querySelector('#btn-close-gen2')!.addEventListener('click', close);
    const un = overlay.querySelector('#btn-unequip-gm');
    if (un) {
      un.addEventListener('click', () => {
        const r = actUnequip(s, g.id);
        this.toast(r.msg);
        close();
        this.render();
      });
    }
    const eq = overlay.querySelector('#btn-equip-gm');
    if (eq) {
      eq.addEventListener('click', () => {
        close();
        this.openTreasurePicker(g.id);
      });
    }
    const mv = overlay.querySelector('#btn-move-gm');
    if (mv) {
      mv.addEventListener('click', () => {
        close();
        this.startMove(g.id);
      });
    }
  }

  /** 从宝物卡片出发：选武将佩戴 */
  private openEquipPicker(defId: string): void {
    const s = this.s;
    const def = TREASURES[defId];
    if (!def) return;
    const cands = factionGenerals(s, s.playerFaction).filter((g) => !g.captive);
    if (!cands.length) {
      this.toast('麾下无可佩戴的武将');
      return;
    }
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="modal">
        <h2>将「${def.name}」佩给谁</h2>
        <div class="note" style="margin:0 0 8px">${def.desc} · ${def.lore}</div>
        ${cands
          .map((g) => {
            const e = effStats(s, g);
            const cur = equippedTreasure(s, g);
            return `<div class="pick-row" data-gid="${g.id}">
              ${avatarHTML(g, s.factions[s.playerFaction].color, 30)}
              <span class="gr-name">${g.name}</span>
              <span class="gr-loc">${g.cityId ? s.cities[g.cityId].name : '?'}</span>
              <span class="gr-stats">统${e.lead} 武${e.war} 智${e.int} 政${e.pol}</span>
              <span class="pick-cur">${cur ? `现佩 ${cur.name}` : '未佩宝'}</span>
            </div>`;
          })
          .join('')}
        <div class="btnrow"><button id="btn-pick-cancel">取消</button></div>
      </div>`;
    this.els.overlayRoot.appendChild(overlay);
    overlay.querySelector('#btn-pick-cancel')!.addEventListener('click', () => overlay.remove());
    overlay.querySelectorAll<HTMLElement>('.pick-row').forEach((row) => {
      row.addEventListener('click', () => {
        const r = actEquip(s, row.dataset.gid!, defId);
        this.toast(r.msg);
        overlay.remove();
        this.render();
      });
    });
  }

  /** 从武将详情出发：选府库宝物佩戴 */
  private openTreasurePicker(gid: string): void {
    const s = this.s;
    const g = s.generals[gid];
    const stash = stashTreasuresOf(s, s.playerFaction);
    if (!stash.length) {
      this.toast('府库无宝可佩');
      return;
    }
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="modal">
        <h2>府库宝物 · 佩给 ${g.name}</h2>
        ${stash
          .map((tr) => {
            const r = RARITY[tr.rarity];
            return `<div class="pick-row ${r.cls}" data-def="${tr.id}">
              <span class="tr-kind-seal">${KIND_LABEL[tr.kind] ?? '宝'}</span>
              <span class="gr-name">${tr.name}</span>
              <span class="tc-rar">${r.label}</span>
              <span class="gr-stats">${tr.desc}</span>
            </div>`;
          })
          .join('')}
        <div class="btnrow"><button id="btn-pick-cancel">取消</button></div>
      </div>`;
    this.els.overlayRoot.appendChild(overlay);
    overlay.querySelector('#btn-pick-cancel')!.addEventListener('click', () => overlay.remove());
    overlay.querySelectorAll<HTMLElement>('.pick-row').forEach((row) => {
      row.addEventListener('click', () => {
        const r = actEquip(s, gid, row.dataset.def!);
        this.toast(r.msg);
        overlay.remove();
        this.render();
      });
    });
  }

  /** 出土宝物演出 */
  private showTreasureFound(def: TreasureDef): void {
    const r = RARITY[def.rarity];
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="modal treasure-found ${r.cls}">
        <div class="tf-rays"></div>
        <div class="tf-seal">宝</div>
        <div class="tf-rarity">${r.label}出土</div>
        <div class="tf-name">${def.name}</div>
        <div class="tf-meta">${KIND_LABEL[def.kind] ?? def.kind} · ${def.desc}</div>
        <div class="tf-lore">${def.lore}</div>
        <div class="btnrow"><button id="btn-treasure-ok" class="primary">存入府库</button></div>
      </div>`;
    this.els.overlayRoot.appendChild(overlay);
    overlay.querySelector('#btn-treasure-ok')!.addEventListener('click', () => overlay.remove());
  }

  // ---------- 交互 ----------

  private onCityClick(id: string): void {
    const s = this.s;
    if (this.dragMoved) return; // 拖拽平移舆图后不触发点击
    if (this.mode === 'attack' && this.attackFrom) {
      const from = s.cities[this.attackFrom];
      if (id === this.attackFrom) {
        this.cancelMode();
        return;
      }
      if (from.neighbors.includes(id) && s.cities[id].owner !== from.owner) {
        this.openAttackDialog(id);
        return;
      }
      this.toast('请点击红色目标城市（须与出兵城相邻）');
      return;
    }
    if (this.mode === 'move' && this.moveGid) {
      const g = s.generals[this.moveGid];
      if (g.cityId && s.cities[g.cityId].neighbors.includes(id) && s.cities[id].owner === s.playerFaction) {
        const r = actMove(s, g.id, id);
        this.toast(r.msg);
        this.cancelMode();
        this.selected = id;
        this.render();
        return;
      }
      this.toast('请点击绿色虚线的友军城池');
      return;
    }
    sfx.click();
    this.selected = id;
    this.tab = 'city';
    this.render();
  }

  private onAction(act: string): void {
    const cid = this.selected;
    if (!cid) return;
    const s = this.s;
    let r;
    switch (act) {
      case 'commerce':
        r = actInternal(s, cid, 'commerce');
        break;
      case 'agriculture':
        r = actInternal(s, cid, 'agriculture');
        break;
      case 'defense':
        r = actInternal(s, cid, 'defense');
        break;
      case 'settle':
        r = actSettle(s, cid);
        break;
      case 'conscript':
        r = actConscript(s, cid);
        break;
      case 'search':
        r = actSearch(s, cid);
        break;
      case 'seektreasure': {
        const tr = actSearchTreasure(s, cid);
        this.toast(tr.msg);
        if (tr.found) {
          sfx.sparkle();
          this.showTreasureFound(tr.found);
        } else {
          sfx.confirm();
        }
        this.render();
        this.refreshAwards();
        return;
      }
      case 'recruit':
        r = actRecruit(s, cid);
        break;
      case 'attack':
        this.startAttack(cid);
        return;
      default:
        return;
    }
    if (r.ok) {
      if (r.msg.includes('访贤得') || r.msg.includes('归降')) sfx.success();
      else sfx.confirm();
      const fx = this.fxText(act, r);
      if (fx.text) {
        this.floatOnMap(cid, fx.text, fx.cls);
        floatFx(this.els.tabbody, fx.text, fx.cls);
      }
    } else {
      sfx.fail();
    }
    this.toast(r.msg);
    this.render();
    this.refreshAwards();
  }

  /** 行动结果短榜书文案（城头浮字与侧栏浮字共用） */
  private fxText(act: string, r: { ok: boolean; msg: string }): { text: string; cls: string } {
    if (!r.ok) return { text: '', cls: '' };
    let text = '';
    let cls = '';
    switch (act) {
      case 'commerce': {
        const m = r.msg.match(/商业 \+(\d+)/);
        if (m) text = `商业 +${m[1]}`;
        break;
      }
      case 'agriculture': {
        const m = r.msg.match(/农业 \+(\d+)/);
        if (m) text = `农业 +${m[1]}`;
        break;
      }
      case 'defense': {
        const m = r.msg.match(/城防 \+(\d+)/);
        if (m) text = `城防 +${m[1]}`;
        break;
      }
      case 'settle': {
        const m = r.msg.match(/人口 \+(\d+)/);
        if (m) text = `户口 +${fmtPop(Number(m[1]))}`;
        break;
      }
      case 'conscript': {
        const m = r.msg.match(/募兵 (\d+) 人/);
        if (m) text = `征兵 +${fmtTroops(Number(m[1]))}`;
        break;
      }
      case 'search': {
        const m = r.msg.match(/访贤得 (\S+?)！/);
        if (m) {
          text = `得 ${m[1]}！`;
          cls = 'good';
        }
        break;
      }
      case 'recruit':
        if (r.msg.includes('归降')) {
          text = '说降！';
          cls = 'good';
        }
        break;
    }
    return { text, cls };
  }

  private startAttack(cid: string): void {
    const from = this.s.cities[cid];
    if (cityCommandCap(this.s, cid) <= 0) {
      this.toast('此城无将，无人领兵出战');
      return;
    }
    const hasTarget = from.neighbors.some((n) => this.s.cities[n].owner !== from.owner);
    if (!hasTarget) {
      this.toast('没有可攻击的邻城');
      return;
    }
    this.mode = 'attack';
    this.attackFrom = cid;
    this.selected = cid;
    this.render();
  }

  private startMove(gid: string): void {
    const g = this.s.generals[gid];
    if (!g || !g.cityId) return;
    this.mode = 'move';
    this.moveGid = gid;
    this.selected = g.cityId;
    this.render();
  }

  private cancelMode(): void {
    if (this.mode === 'normal') return;
    this.mode = 'normal';
    this.attackFrom = null;
    this.moveGid = null;
    this.render();
  }

  // ---------- 会攻面板 ----------

  private openAttackDialog(targetId: string): void {
    const s = this.s;
    const from = s.cities[this.attackFrom!];
    const target = s.cities[targetId];
    // 无将之城的兵无人可领，不参与会攻
    const sourceIds = [from.id, ...from.neighbors.filter((n) => s.cities[n].owner === from.owner && deployCap(s, n) > 0)];
    const defGens = cityGenerals(s, targetId).sort((a, b) => effStats(s, b).war - effStats(s, a).war);
    const defChamp = defGens[0];
    const waterSources = sourceIds.filter((id) => s.cities[id].water.includes(targetId));

    const rows = sourceIds
      .map((id) => {
        const c = s.cities[id];
        const cap = deployCap(s, id);
        const max = Math.min(c.garrison, cap);
        const def = id === from.id ? Math.min(Math.round((c.garrison * 0.8) / 100) * 100, max) : 0;
        return `
          <div class="force-row" data-city="${id}">
            <span>${c.name}${id === from.id ? '（主）' : ''}${c.water.includes(targetId) ? '（水路）' : ''}</span>
            <span class="fg ${cap < c.garrison ? 'warn-v' : ''}" title="出兵上限：城池依诸将官职，副城关隘港口依定额">驻军 ${fmtTroops(c.garrison)}｜可将 ${fmtTroops(cap)}</span>
            <input type="range" min="0" max="${max}" step="100" value="${def}" class="fs" />
            <span class="ft">${fmtTroops(def)}</span>
          </div>`;
      })
      .join('');

    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="modal">
        <h2>进攻 · ${target.name}（${NODE_KIND_LABEL[target.kind]}）</h2>
        <div class="target-brief">
          守军：<b style="color:${target.owner ? s.factions[target.owner].color : 'var(--ink-2)'}">${target.owner ? s.factions[target.owner].name : '无主'}</b>
          ｜驻军 ${fmtTroops(target.garrison)}｜城防 ${target.defense}｜士气 ${target.morale}｜人口 ${fmtPop(target.population)}<br/>
          ${target.kind === 'pass' ? '关隘扼险：守军战力 +55%。<br/>' : ''}
          ${waterSources.length ? `水程奇袭：自 ${waterSources.map((id) => s.cities[id].name).join('、')} 登陆，战力 -12%。<br/>` : ''}
          守将：${defGens.length ? defGens.slice(0, 3).map((g) => `${g.name}(武${effStats(s, g).war})`).join('、') : '无（乌合之众）'}
        </div>
        <h3>出兵（可多路会攻）</h3>
        ${rows}
        <div class="btnrow" style="margin:8px 0 0">
          <button id="btn-auto" class="mini">自动会攻</button>
        </div>
        <div class="est" id="est"></div>
        ${
          defChamp
            ? `<div class="duel-check"><label><input type="checkbox" id="ck-duel" /> 阵前挑战单挑（对方主将 <b>${defChamp.name}</b>，武力 ${effStats(s, defChamp).war}；胜者战力+12%）</label></div>`
            : ''
        }
        <div class="btnrow">
          <button id="btn-go" class="primary">发动进攻</button>
          <button id="btn-cancel">取消</button>
        </div>
      </div>`;
    this.els.overlayRoot.appendChild(overlay);

    const sliders = Array.from(overlay.querySelectorAll<HTMLInputElement>('input.fs'));
    const estEl = overlay.querySelector<HTMLElement>('#est')!;
    const goBtn = overlay.querySelector<HTMLButtonElement>('#btn-go')!;

    const currentForces = (): AttackForce[] =>
      sliders
        .map((sl) => ({ fromId: sl.closest('.force-row')!.getAttribute('data-city')!, troops: Number(sl.value) }))
        .filter((f) => f.troops > 0);

    const updateEst = (): void => {
      const forces = currentForces();
      const total = forces.reduce((t, f) => t + f.troops, 0);
      goBtn.disabled = total === 0;
      if (total === 0) {
        estEl.innerHTML = '请至少为一城出兵';
        return;
      }
      let my = 0;
      for (const f of forces) {
        const c = s.cities[f.fromId];
        const wf = c.water.includes(targetId) ? 0.88 : 1;
        my += roughPower(s, c) * (f.troops / Math.max(1, c.garrison)) * wf;
      }
      const ratio = my / Math.max(1, roughPower(s, target));
      let label: string;
      let cls: string;
      if (ratio >= 1.4) { label = '势如破竹（大优）'; cls = 'good'; }
      else if (ratio >= 1.05) { label = '占有优势'; cls = 'good'; }
      else if (ratio >= 0.85) { label = '势均力敌，胜负难料'; cls = 'mid'; }
      else { label = '以卵击石（明显劣势）'; cls = 'bad'; }
      estEl.innerHTML = `战力评估：<span class="${cls}">${label}</span>（约 ${ratio.toFixed(2)} 倍，仅供参考）`;
    };

    sliders.forEach((sl) => {
      sl.addEventListener('input', () => {
        sl.closest('.force-row')!.querySelector<HTMLElement>('.ft')!.textContent = fmtTroops(Number(sl.value));
        updateEst();
      });
    });

    overlay.querySelector('#btn-auto')!.addEventListener('click', () => {
      // 主城八成，至多两路援军各六成
      const aux = sourceIds
        .filter((id) => id !== from.id && s.cities[id].garrison >= 2500)
        .sort((a, b) => roughPower(s, s.cities[b]) - roughPower(s, s.cities[a]))
        .slice(0, 2);
      sliders.forEach((sl) => {
        const id = sl.closest('.force-row')!.getAttribute('data-city')!;
        const c = s.cities[id];
        const max = Math.min(c.garrison, cityCommandCap(s, id));
        const v = id === from.id ? 0.8 : aux.includes(id) ? 0.6 : 0;
        sl.value = String(Math.min(Math.round((c.garrison * v) / 100) * 100, max));
        sl.closest('.force-row')!.querySelector<HTMLElement>('.ft')!.textContent = fmtTroops(Number(sl.value));
      });
      updateEst();
    });

    overlay.querySelector('#btn-cancel')!.addEventListener('click', () => overlay.remove());

    goBtn.addEventListener('click', () => {
      const forces = currentForces();
      const ck = overlay.querySelector<HTMLInputElement>('#ck-duel');
      const wantDuel = !!ck && ck.checked;
      overlay.remove();
      void this.executeAttack(forces, targetId, wantDuel);
    });

    updateEst();
  }

  private async executeAttack(forces: AttackForce[], targetId: string, wantDuel: boolean): Promise<void> {
    // 先舆图行军、后结算：兵马沿道路涌向城下，冲击之后才出战报
    const color = this.s.factions[this.s.playerFaction].color;
    sfx.whoosh();
    await animateMarch(this.svg, forces.map((f) => this.s.cities[f.fromId]), this.s.cities[targetId], color);
    const res = tryAttack(this.s, forces, targetId, wantDuel);
    if (!res.ok || !res.report) {
      this.toast(res.msg ?? '进攻失败');
      this.render();
      return;
    }
    this.cancelModeSilently();
    this.selected = targetId;
    this.render();
    const rep = res.report;
    if (rep.captured) {
      this.svg.querySelector(`[data-cid="${targetId}"]`)?.classList.add('flash-capture');
      sfx.gong();
      quake(this.els.mapwrap);
      if (rep.attacker === this.s.playerFaction) {
        this.floatOnMap(targetId, '克城 威望+30', 'good');
        const up = addPrestige(this.s, 30);
        if (up.upTo) {
          sealToast('威名远扬', `晋封 ${up.upTo} · 诸城得钱 ${up.rewardGold}`);
          sfx.chime();
        }
      }
    } else {
      sfx.fail();
    }
    checkVictory(this.s);
    await this.presentBattle(rep);
    this.render();
    this.refreshAwards();
    this.checkEndgame();
  }

  private cancelModeSilently(): void {
    this.mode = 'normal';
    this.attackFrom = null;
    this.moveGid = null;
  }

  // ---------- 战斗 / 单挑演出 ----------

  private async presentBattle(report: BattleReport): Promise<void> {
    if (report.duel) {
      await this.showDuel(report.duel);
    }
    await this.showBattleReport(report);
  }

  private showDuel(d: DuelReport): Promise<void> {
    return new Promise<void>((resolve) => {
      const s = this.s;
      const a = s.generals[d.aId];
      const b = s.generals[d.bId];
      const warA = effStats(s, a).war;
      const warB = effStats(s, b).war;
      const facA = a.faction ? s.factions[a.faction] : null;
      const facB = b.faction ? s.factions[b.faction] : null;
      const maxA = Math.round(100 + warA * 0.8);
      const maxB = Math.round(100 + warB * 0.8);
      const overlay = document.createElement('div');
      overlay.className = 'overlay';
      overlay.innerHTML = `
        <div class="modal">
          <h2>阵 前 单 挑</h2>
          <div class="duel-cards">
            <div class="duel-card" id="dc-a">
              <div class="duel-face">${portraitSVG(a, { color: facA ? facA.color : null, mood: moodOf(a) })}</div>
              <div class="gname">${a.name}</div>
              <div class="gwar">武力 ${warA}${a.skills.includes('wushuang') ? ' ·无双' : ''}</div>
              <div class="hpbar"><div class="hpfill" id="hp-a"></div></div>
            </div>
            <div class="duel-vs">VS</div>
            <div class="duel-card" id="dc-b">
              <div class="duel-face">${portraitSVG(b, { color: facB ? facB.color : null, mood: moodOf(b) })}</div>
              <div class="gname">${b.name}</div>
              <div class="gwar">武力 ${warB}${b.skills.includes('wushuang') ? ' ·无双' : ''}</div>
              <div class="hpbar"><div class="hpfill" id="hp-b"></div></div>
            </div>
            <div class="duel-spark" id="duel-spark"></div>
          </div>
          <div class="duel-log" id="duel-log"></div>
          <div class="duel-btns">
            <button id="duel-skip">跳过 ▎▎</button>
            <button id="duel-ok" class="primary" style="display:none">继续</button>
          </div>
        </div>`;
      this.els.overlayRoot.appendChild(overlay);

      const logEl = overlay.querySelector<HTMLElement>('#duel-log')!;
      const hpA = overlay.querySelector<HTMLElement>('#hp-a')!;
      const hpB = overlay.querySelector<HTMLElement>('#hp-b')!;
      let skipped = false;
      let i = 0;

      const setHp = (idx: number, hp: number, max: number): void => {
        const el = idx === 0 ? hpA : hpB;
        const pct = Math.max(0, (hp / max) * 100);
        el.style.width = pct + '%';
        el.classList.toggle('low', pct < 35);
      };
      setHp(0, maxA, maxA);
      setHp(1, maxB, maxB);

      const appendRound = (text: string): void => {
        const div = document.createElement('div');
        div.textContent = text;
        logEl.appendChild(div);
        logEl.scrollTop = logEl.scrollHeight;
      };

      const cardA = overlay.querySelector<HTMLElement>('#dc-a')!;
      const cardB = overlay.querySelector<HTMLElement>('#dc-b')!;
      const spark = overlay.querySelector<HTMLElement>('#duel-spark')!;
      let prevA = maxA;
      let prevB = maxB;

      /** 一回合适放：攻方纵马突刺，守方受击撼动，兵刃处闪光 */
      const playRound = (r: DuelRound): void => {
        const atkIsA = r.text.startsWith(a.name);
        retriggerAnim(atkIsA ? cardA : cardB, atkIsA ? 'lunge-r' : 'lunge-l');
        const dmg = atkIsA ? prevB - r.hpB : prevA - r.hpA;
        if (dmg > 0) {
          retriggerAnim(atkIsA ? cardB : cardA, 'hit');
          retriggerAnim(spark, 'spark');
        }
        prevA = r.hpA;
        prevB = r.hpB;
        appendRound(r.text);
        setHp(0, r.hpA, maxA);
        setHp(1, r.hpB, maxB);
      };

      const finish = (): void => {
        const outcome = document.createElement('div');
        outcome.className = 'outcome';
        outcome.textContent = d.outcomeText;
        logEl.appendChild(outcome);
        logEl.scrollTop = logEl.scrollHeight;
        if (d.winner !== 'draw') {
          const wCard = overlay.querySelector(d.winner === 'A' ? '#dc-a' : '#dc-b')!;
          const lCard = overlay.querySelector(d.winner === 'A' ? '#dc-b' : '#dc-a')!;
          wCard.classList.add('winner');
          lCard.classList.add('loser');
          const ws = document.createElement('div');
          ws.className = 'duel-stamp';
          ws.textContent = '胜';
          wCard.appendChild(ws);
          const ls = document.createElement('div');
          ls.className = 'duel-stamp lose';
          ls.textContent = '败';
          lCard.appendChild(ls);
        }
        overlay.querySelector<HTMLButtonElement>('#duel-skip')!.style.display = 'none';
        const ok = overlay.querySelector<HTMLButtonElement>('#duel-ok')!;
        ok.style.display = '';
        ok.addEventListener('click', () => {
          overlay.remove();
          resolve();
        });
      };

      const step = async (): Promise<void> => {
        while (i < d.rounds.length) {
          if (skipped) {
            for (; i < d.rounds.length; i++) {
              const r = d.rounds[i];
              appendRound(r.text);
              setHp(0, r.hpA, maxA);
              setHp(1, r.hpB, maxB);
            }
            break;
          }
          const r = d.rounds[i];
          playRound(r);
          i++;
          await delay(520);
        }
        finish();
      };

      overlay.querySelector('#duel-skip')!.addEventListener('click', () => {
        skipped = true;
      });
      void step();
    });
  }

  private showBattleReport(report: BattleReport): Promise<void> {
    return new Promise<void>((resolve) => {
      const s = this.s;
      const fromNames = report.forces.map((f) => s.cities[f.fromId].name).join('、');
      const toName = s.cities[report.toId].name;
      const overlay = document.createElement('div');
      overlay.className = 'overlay';
      overlay.innerHTML = `
        <div class="modal">
          <h2 class="stamp-title">${report.captured ? '克 复 其 城' : '攻 城 不 利'}</h2>
          ${this.marchDiagram(report)}
          <div class="lines">
            ${report.lines
              .map(
                (l, i) =>
                  `<div class="line-in ${l.includes('陷落') || l.includes('平定') ? 'cap' : ''}" style="animation-delay:${i * 160}ms">${escapeHtml(l)}</div>`,
              )
              .join('')}
            <div style="margin-top:8px;color:var(--dim);font-size:13px">出兵：${fromNames} 共 ${fmtTroops(report.troops)} · 攻克${toName}</div>
          </div>
          <div class="btnrow"><button id="btn-ok" class="primary">确定</button></div>
        </div>`;
      this.els.overlayRoot.appendChild(overlay);
      overlay.querySelector('#btn-ok')!.addEventListener('click', () => {
        overlay.remove();
        resolve();
      });
    });
  }

  /** 战报行军图：各路兵马涌向坚城，克城则城头生变 */
  private marchDiagram(report: BattleReport): string {
    const s = this.s;
    const color = s.factions[report.attacker].color;
    const H = 150;
    const ty = H / 2;
    const n = report.forces.length;
    let inner = '';
    report.forces.forEach((f, i) => {
      const c = s.cities[f.fromId];
      const sy = n === 1 ? ty : 26 + (i * (H - 52)) / (n - 1);
      const d = `M 78 ${sy} Q 260 ${(sy + ty) / 2 - 20} 448 ${ty}`;
      inner += `<path class="march-path" d="${d}" stroke="${color}"/>`;
      inner += `<text class="march-label" x="10" y="${sy - 2}">${c.name}</text>`;
      inner += `<text class="march-troops" x="10" y="${sy + 13}">${fmtTroops(f.troops)} 骑</text>`;
      inner += `<circle class="march-dot" r="4.5"><animateMotion dur="1.5s" repeatCount="indefinite" path="${d}"/></circle>`;
    });
    inner += `<rect class="march-target-box" x="452" y="${ty - 20}" width="76" height="40" rx="4"/>`;
    inner += `<text class="march-target-name" x="490" y="${ty + 6}">${s.cities[report.toId].name}</text>`;
    if (report.captured) inner += `<circle class="march-impact" cx="490" cy="${ty}" r="26"/>`;
    return `<div class="march-wrap"><svg class="march-svg" viewBox="0 0 540 ${H}" aria-hidden="true">${inner}</svg></div>`;
  }

  // ---------- 回合与终局 ----------

  private async onEndTurn(): Promise<void> {
    if (this.els.overlayRoot.childElementCount > 0) return;
    sfx.drum();
    endTurn(this.s);
    this.cancelModeSilently();
    this.render();
    const s = this.s;
    const feel = ['风', '雨', '霜', '雪'][Math.min(3, Math.floor((s.month - 1) / 3))];
    turnBanner(`${s.year}年 · ${SEASON[s.month - 1]}${feel}`, '诸将点卯 · 月度结算');
    this.syncMeta();
    const ev = rollEvent(this.s);
    if (ev) await this.showEventModal(ev);
    this.checkEndgame();
  }

  /** 月度事件弹窗：一事一抉择 */
  private showEventModal(ev: EventDef): Promise<void> {
    return new Promise<void>((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'overlay';
      overlay.innerHTML = `
        <div class="modal event-modal">
          <div class="ev-seal">事</div>
          <h2>${ev.title}</h2>
          <p class="ev-desc">${ev.desc}</p>
          <div class="ev-choices">
            ${ev.choices
              .map(
                (c, i) =>
                  `<button class="event-choice" data-i="${i}"><b>${c.label}</b><i>${c.desc}</i></button>`,
              )
              .join('')}
          </div>
        </div>`;
      this.els.overlayRoot.appendChild(overlay);
      overlay.querySelectorAll<HTMLButtonElement>('.event-choice').forEach((b) => {
        b.addEventListener('click', () => {
          const msg = applyEventChoice(this.s, ev, Number(b.dataset.i));
          overlay.remove();
          sfx.confirm();
          if (msg) this.toast(msg);
          this.render();
          this.refreshAwards();
          resolve();
        });
      });
    });
  }

  /** 成就检查：新达成者钤印相报、即时恩赏威望，并刷新留名堂 */
  private refreshAwards(): void {
    const got = newAwards(this.s, this.unlockedAwards);
    if (!got.length) return;
    for (const a of got) {
      this.unlockedAwards.add(a.id);
      sealToast(`功业 · ${a.name}`, `${a.desc} · 威望+${a.rewardPrestige}`);
      sfx.chime();
      const up = addPrestige(this.s, a.rewardPrestige);
      if (up.upTo) {
        const to = up.upTo;
        const gold = up.rewardGold;
        window.setTimeout(() => {
          sealToast('晋封', `${to} · 诸城得钱 ${gold}`);
          sfx.chime();
        }, 1100);
      }
    }
    this.syncMeta();
    if (this.tab === 'deeds') this.renderSidebar();
  }

  /** 留名堂：跨局最佳纪录 */
  private syncMeta(): void {
    const mine = factionCities(this.s, this.s.playerFaction).length;
    this.meta.bestCities = Math.max(this.meta.bestCities, this.s.stats.maxCities, mine);
    this.meta.bestPrestige = Math.max(this.meta.bestPrestige, this.s.prestige);
    saveMeta(this.meta);
  }

  private checkEndgame(): void {
    const s = this.s;
    if (s.winner === s.playerFaction) {
      this.showEndgame(true, '天下已定', `${s.factions[s.playerFaction].name}扫平群雄，一统山河！<br/>${s.year}年${s.month}月，历时 ${s.turnCount} 回合。`);
    } else if (s.winner === 'none') {
      this.showEndgame(false, '乱世烟尘', '群雄俱灭，江山无人收…');
    } else if (playerDefeated(s)) {
      this.showEndgame(false, '大势已去', '根基尽失，暂且退场。再来一局，卷土重来！');
    }
  }

  private showEndgame(win: boolean, title: string, body: string): void {
    if (this.els.overlayRoot.childElementCount > 0) return;
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
      overlay.innerHTML = `
        <div class="modal">
          <div class="endgame ${win ? 'win' : 'lose'}">
            <div class="end-seal">${win ? '鼎' : '旗'}</div>
            <h1>${title}</h1>
            <p>${body}</p>
            <button class="primary" id="btn-restart">再开一局</button>
          </div>
        </div>`;
    this.els.overlayRoot.appendChild(overlay);
    overlay.querySelector('#btn-restart')!.addEventListener('click', () => {
      overlay.remove();
      this.resetGame();
    });
  }

  private onNewGame(): void {
    if (this.els.overlayRoot.childElementCount > 0) return;
    if (!window.confirm('放弃当前战局，重新开始？')) return;
    this.resetGame();
  }

  private resetGame(): void {
    this.s = createNewGame(Date.now() % 2147483647);
    this.meta.runs += 1;
    saveMeta(this.meta);
    this.unlockedAwards = new Set();
    this.prevTotals = null;
    this.mode = 'normal';
    this.tab = 'city';
    this.selected = null;
    this.attackFrom = null;
    this.moveGid = null;
    this.genFilter = 'mine';
    this.genQuery = '';
    this.logDom = [];
    this.render();
  }

  // ---------- 杂项 ----------

  private toast(msg: string): void {
    const t = this.els.toast;
    t.textContent = msg;
    t.classList.add('show');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (m) => {
    switch (m) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}
