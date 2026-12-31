import { entityText } from './entity-text';
import { militiaDialogContent } from './militia-dialog';
import { activeEncounter, beginEncounter, chooseEncounter } from '../core/encounters';
import { openEncounterDialog } from './encounter-dialog';
import { debutDateText, hasDebuted } from '../core/general-origins';
import { aptitudeHTML, bioHTML, generalTitleHTML } from './general-profile';
import { rankBadge, skillBadge } from './general-badges';
import { captureHighlights, collectHighlights, showHighlights, cityHighlight, treasureHighlight } from './highlights';
import { BATTLE_PLANS, resolveSiege, type BattlePlan } from '../core/siege';
import { showBattlefield } from './battlefield';
import { bindBackdropDismiss } from './dialog-focus';
import { armySkillNotes, availableOfficers, formationError, formationMembers, selectFormation, type Formation } from '../core/skill-battle';
import { icon } from './icons';
import { MAP_WIDTH, MAP_HEIGHT } from '../core/geography';
import { layoutMapCities } from './map-layout';
import { GameState, General, LogEntry, ScenarioId, TreasureDef, TroopTypeId } from '../core/types';
import {
  actConscript,
  actEquip,
  actInternal,
  actMove,
  actRecruit,
  actReserve,
  actSearch,
  actSearchTreasure,
  actSettle,
  actUnequip,
  actTrain,
  actDrill,
  actAppointAdvisor,
  actDismissAdvisor,
  checkVictory,
  cityGenerals,
  createNewGame,
  deployCap,
  effStats,
  endTurn,
  equippedTreasure,
  factionCities,
  factionGenerals,
  factionAdvisor,
  garrisonCap,
  playerDefeated,
  stashTreasuresOf,
  cityCommandCap,
  isFactionLord,
  hiddenTreasuresIn,
  pickActor,
  commandCapOf,
} from '../core/engine';
import { TERRAIN_MATRIX, TERRAINS, TROOP_ORDER, TROOP_TYPES, canTrainNaval, terrainNotes } from '../core/units';
import { AttackForce, BattleReport, DuelReport, DuelRound, fmtTroops, previewAttack, roughPower, tryAttack } from '../core/battle';
import { RANKS, routeTerrain, SKILLS, tierOfCity, TREASURES } from '../core/data';
import { ROSTER_COLUMNS, RosterSortDir, RosterSortKey, generalPower, sortRoster } from '../core/roster';
import { AWARDS, PRESTIGE_TITLES, addPrestige, newAwards, nextPrestigeTitle } from '../core/awards';
import { EventDef, rollEvent } from '../core/events';
import { countUp, DeltaBadgeLayer, floatAt, quake, retriggerAnim, sealToast, turnBanner } from './fx';
import { critCutIn, floatDamage, killCutIn } from './combat-fx';
import { sfx } from './audio';
import { ACTION_BEAT_MS, createActionDialog, type ActionOutcome } from './action-dialog';
import { cityScene } from './art/atlas';
import { portraitArtPending, preloadPortraitArt } from './art/manifest';
import { animateMarch, displayedCity, renderMap } from './map';
import { avatarHTML, moodOf, portraitSVG } from './portrait';
import { radarSVG } from './radar';
import { delay, escapeHtml, fmtPop, KIND_LABEL, nodeLabel, RARITY, SEASON } from './labels';
import { mountShell, setWideMap, ShellEls } from './shell';
import { CommandProgress, DeckCat, renderCommandDeck } from './command-deck';
import { renderCityBrief, renderCityDetail } from './city-inspect';
import { renderTreasuresPanel } from './panels/treasures';
import { loadMeta, renderDeedsPanel, saveMeta, type MetaRecord } from './panels/deeds';
import { mountRosterNames, renderGensPanel, rosterList, type RosterView } from './panels/roster';
import { renderIntelPanel, type IntelTab } from './panels/intel';
import { bindTreasureArt, mountTreasureNames, treasureDetailHTML, treasureStatus, visibleTreasures } from './treasure-detail';
import { showEndgame as mountEndgame } from './overlays';
import { mountEventBanner } from './event-banner';

type Mode = 'normal' | 'attack' | 'move';
type Tab = 'city' | 'gens' | 'intel' | 'treasures' | 'deeds';

/** 跨局留名堂（localStorage） */
const AWARDS_KEY = 'fhzl_awards_v1';
const CAMPAIGN_OPEN_KEY = 'fhzl_campaign_open_v1';

/** 军令演出：先走完步骤，再结算 */
const ACTION_PLAY: Record<string, { title: string; pref: 'pol' | 'int'; beats: readonly string[] }> = {
  commerce: { title: '兴商', pref: 'pol', beats: ['清点市肆', '劝课商贾', '簿册入账'] },
  agriculture: { title: '屯田', pref: 'pol', beats: ['丈量田亩', '督民垦殖', '秋成入簿'] },
  defense: { title: '筑城', pref: 'pol', beats: ['察看城垣', '征发修缮', '城防入簿'] },
  settle: { title: '安民', pref: 'pol', beats: ['开仓放粮', '招抚流民', '户口入籍'] },
  conscript: { title: '征兵', pref: 'pol', beats: ['张榜征兵', '点验壮丁', '编入部曲'] },
  reserve: { title: '征调民兵 / 遣散', pref: 'pol', beats: ['清点乡勇', '登记兵籍', '落实军令'] },
  train: { title: '训练', pref: 'pol', beats: ['挑选勇壮', '更易器械旗识', '部阵成军'] },
  search: { title: '搜索', pref: 'int', beats: ['巡访乡野', '探访人才与民情', '回城呈报见闻'] },
  seektreasure: { title: '寻宝', pref: 'int', beats: ['按图寻迹', '掘地寻藏', '回报府中'] },
  recruit: { title: '劝降', pref: 'pol', beats: ['开谕俘虏', '晓以利害', '听其去就'] },
};

interface ActionPlay {
  cityId: string;
  act: string;
  generalId: string;
  title: string;
  beats: readonly string[];
  step: number;
}

/** 功业卡默认收起为小徽记，展开状态跨局持久化 */
function loadCampaignOpen(): boolean {
  try {
    return localStorage.getItem(CAMPAIGN_OPEN_KEY) === '1';
  } catch {
    /* 忽略存储失败 */
  }
  return false;
}

function saveCampaignOpen(open: boolean): void {
  try {
    localStorage.setItem(CAMPAIGN_OPEN_KEY, open ? '1' : '0');
  } catch {
    /* 忽略存储失败 */
  }
}

export class GameController {
  private s: GameState;
  private root: HTMLElement;
  private scenario: ScenarioId;
  private mode: Mode = 'normal';
  private tab: Tab = 'city';
  private selected: string | null = null;
  private attackFrom: string | null = null;
  private moveGid: string | null = null;
  // 军令台当前分类页签：默认全部收起，点选分类后才展开
  private deckCat: DeckCat | null = null;
  // 武将录：全员排行（筛选/搜索/排序独立于「武将」页签的管理视图）
  private intelTab: IntelTab = 'roster';
  private rosterView: RosterView = { filter: 'all', query: '', sortKey: 'power', sortDir: 'desc' };
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private acting: ActionPlay | null = null;
  private battling = false;
  private actTimer: number | null = null;
  private actionDialog: ReturnType<typeof createActionDialog> | null = null;
  private logDom: LogEntry[] = [];
  private meta: MetaRecord = loadMeta();
  private unlockedAwards = new Set<string>();
  // 舆图功业卡：默认收起为小徽记，点击展开
  private campaignOpen = loadCampaignOpen();
  private prevTotals: Record<string, number> | null = null;
  /** 顶栏结构所属：换剧本或新开战局才重建 DOM，其余渲染原地改文本 */
  private topinfoKey: string | null = null;
  /** 在飞增量徽记：顶栏不再整体重绘，徽记跨渲染存续并合并淡入淡出 */
  private deltas = new DeltaBadgeLayer();
  // 舆图视口：缩放/平移（参考大屏舆图观感）
  private view = { x: 0, y: 0, w: MAP_WIDTH, h: MAP_HEIGHT };
  private dragState: { sx: number; sy: number; vx: number; vy: number; moved: boolean } | null = null;
  private dragMoved = false;
  private showAllRoutes = false;

  private els!: ShellEls;
  private svg!: SVGSVGElement;

  constructor(root: HTMLElement, scenario: ScenarioId = 'classic') {
    this.root = root;
    this.scenario = scenario;
    this.s = createNewGame(undefined, scenario);
    this.meta.runs += 1;
    saveMeta(this.meta);
    this.buildDom();
    // 舆图参考右列默认收起，势力分布等按需手动展开；收起时工具条贴舆图画面右缘
    window.addEventListener('resize', () => this.positionMapzoom());
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.cancelMode();
    });
    this.render();
    this.focusCity('xuchang'); // 须在地图布局渲染后再定位，才能对准显示坐标
  }

  // ---------- DOM 骨架 ----------

  private buildDom(): void {
    this.els = mountShell(this.root, this.scenario);
    this.svg = this.els.svg;
    const get = (id: string) => this.root.querySelector<HTMLElement>('#' + id)!;
    get('btn-sound').addEventListener('click', () => this.toggleSound());
    this.syncSound();
    const more = get('top-more') as HTMLDetailsElement;
    get('btn-new').addEventListener('click', () => {
      more.open = false;
      this.onNewGame();
    });
    this.root.addEventListener('click', (event) => {
      if (!more.contains(event.target as Node)) more.open = false;
    });
    this.root.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && more.open) {
        more.open = false;
        more.querySelector('summary')?.focus();
      }
    });
    get('btn-books').addEventListener('click', () => this.openBooks('gens'));
    get('map-ref-close').addEventListener('click', () => this.setRefDrawer(false));
    this.els.tabbar.querySelectorAll<HTMLButtonElement>('button[data-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        this.tab = b.dataset.tab as Tab;
        sfx.click();
        this.openSidebar();
        this.renderSidebar();
      });
    });
    get('zoom-home').addEventListener('click', () => this.focusCity(this.selected ?? 'xuchang'));
    get('map-routes').addEventListener('click', () => {
      this.showAllRoutes = !this.showAllRoutes;
      get('map-routes').setAttribute('aria-pressed', String(this.showAllRoutes));
      this.renderMapNow();
    });
    this.els.mapWide.addEventListener('click', () => {
      const wide = !this.root.classList.contains('wide-map');
      setWideMap(this.root, this.els.mapWide, wide);
      if (!wide) this.renderSidebar();
      this.positionMapzoom();
    });
    get('zoom-in').addEventListener('click', () => this.zoomAt(this.view.x + this.view.w / 2, this.view.y + this.view.h / 2, 1 / 1.25));
    get('zoom-out').addEventListener('click', () => this.zoomAt(this.view.x + this.view.w / 2, this.view.y + this.view.h / 2, 1.25));
    get('zoom-reset').addEventListener('click', () => {
      this.view = { x: 0, y: 0, w: MAP_WIDTH, h: MAP_HEIGHT };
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
      if (!(e.target as Element).closest('.city')) this.svg.setPointerCapture?.(e.pointerId);
    });
    this.svg.addEventListener('pointermove', (e) => {
      if (!this.dragState) return;
      const ddx = e.clientX - this.dragState.sx;
      const ddy = e.clientY - this.dragState.sy;
      if (Math.abs(ddx) + Math.abs(ddy) > 6) this.dragState.moved = true;
      if (!this.dragState.moved) return;
      const rect = this.svg.getBoundingClientRect();
      const scale = Math.min(rect.width / this.view.w, rect.height / this.view.h);
      if (!scale) return;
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
      this.view = { x: 0, y: 0, w: MAP_WIDTH, h: MAP_HEIGHT };
      this.applyView();
    });
  }

  // ---------- 舆图视口 ----------

  /** 定位城池，保持足以辨认邻城与兵力的战区尺度 */
  private focusCity(id: string): void {
    const original = this.s.cities[id];
    if (!original) return;
    const c = layoutMapCities(Object.values(this.s.cities)).find(city => city.id === id) ?? original;
    const isNarrow = window.innerWidth <= 760;
    const w = isNarrow ? 420 : 880;
    const h = isNarrow ? 500 : 550;
    this.view = { x: c.x - w / 2, y: c.y - h / 2, w, h };
    this.clampView();
    this.applyView();
  }

  private applyView(): void {
    this.svg.setAttribute('viewBox', `${this.view.x} ${this.view.y} ${this.view.w} ${this.view.h}`);
    this.positionMapzoom();
  }

  private svgPoint(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.svg.getBoundingClientRect();
    const scale = Math.min(rect.width / this.view.w, rect.height / this.view.h);
    const ox = (rect.width - this.view.w * scale) / 2;
    const oy = (rect.height - this.view.h * scale) / 2;
    return { x: this.view.x + (clientX - rect.left - ox) / scale, y: this.view.y + (clientY - rect.top - oy) / scale };
  }

  private zoomAt(cx: number, cy: number, factor: number): void {
    const nw = Math.max(360, Math.min(MAP_WIDTH, this.view.w * factor));
    const nh = nw * (this.view.h / this.view.w);
    this.view.x = cx - (cx - this.view.x) * (nw / this.view.w);
    this.view.y = cy - (cy - this.view.y) * (nh / this.view.h);
    this.view.w = nw;
    this.view.h = nh;
    this.clampView();
    this.applyView();
  }

  private clampView(): void {
    this.view.x = Math.max(-160, Math.min(MAP_WIDTH - this.view.w + 160, this.view.x));
    this.view.y = Math.max(-120, Math.min(MAP_HEIGHT - this.view.h + 120, this.view.y));
  }

  // ---------- 渲染 ----------

  private render(): void {
    this.renderTop();
    this.renderHint();
    this.renderMapNow();
    this.renderBrief();
    this.renderSidebar();
    this.renderLegend();
    this.renderLog();
    this.renderCampaign();
    this.renderCommands();
    if (this.acting) this.syncActionChrome();
  }

  private openSidebar(): void {
    setWideMap(this.root, this.els.mapWide, false);
    this.positionMapzoom();
  }

  private openBooks(tab: Tab = 'gens'): void {
    this.tab = tab;
    this.openSidebar();
    this.renderSidebar();
  }

  /** 顶栏与军令台音效开关保持一致 */
  private syncSound(): void {
    const btn = this.root.querySelector<HTMLElement>('#btn-sound');
    if (!btn) return;
    btn.innerHTML = `${icon(sfx.isMuted ? 'muted' : 'sound')}<span>${sfx.isMuted ? '开启音效' : '关闭音效'}</span>`;
    btn.setAttribute('aria-label', sfx.isMuted ? '开启音效' : '关闭音效');
    btn.setAttribute('aria-pressed', String(!sfx.isMuted));
    btn.classList.toggle('muted', sfx.isMuted);
  }

  private toggleSound(): void {
    sfx.toggleMute();
    this.syncSound();
    if (!sfx.isMuted) sfx.click();
    this.renderCommands();
  }

  /** 舆图参考：宽屏 wide-map 下 dock 为右侧竖列，其余形态为按需展开的底栏抽屉 */
  private setRefDrawer(open: boolean): void {
    this.els.refDrawer.hidden = !open;
    this.positionMapzoom();
  }

  /** 右侧参考列占位宽度；隐藏或非竖列形态计 0 */
  private refColumnWidth(): number {
    if (this.els.refDrawer.hidden || !this.root.classList.contains('wide-map')) return 0;
    return window.matchMedia('(min-width: 1024px)').matches ? this.els.refDrawer.getBoundingClientRect().width : 0;
  }

  /** 缩放工具条贴边：右列在时贴列左缘，右列收起时贴舆图区域右缘 */
  private positionMapzoom(): void {
    const rect = this.svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const column = this.refColumnWidth();
    // 右列收起时清掉内联偏移，回到样式表贴边值（宽屏 14px / 窄屏 8px）；
    // 不再累加 letterbox 留白，避免超宽窗口下工具条缩进画面中部
    this.els.mapzoom.style.right = column ? `${Math.round(column + 18)}px` : '';
  }

  private renderBrief(): void {
    renderCityBrief(this.els.brief, this.s, this.selected, () => {
      this.tab = 'city';
      this.openBooks('city');
    });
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
    const lordName = f.name.replace(/军$/, '');
    const lord = Object.values(s.generals).find((general) => general.name === lordName);
    const topKey = `${s.playerFaction}:${lordName}`;
    if (this.topinfoKey !== topKey || !this.els.topinfo.querySelector('b[data-res="gold"]')) {
      this.topinfoKey = topKey;
      this.els.topinfo.innerHTML = `
      <div class="realm-identity">
        <span class="lord-portrait" role="img" aria-label="主公${escapeHtml(lordName)}" style="--lord-color:${f.color}">${lord ? avatarHTML(lord, f.color, 44) : escapeHtml(lordName.slice(0, 1))}</span>
        <div class="realm-heading">
          <span class="fac"><b>${escapeHtml(lordName)}</b><small>主公</small></span>
          <span class="date-badge">${s.year}年 · ${SEASON[s.month - 1]}${s.month}月</span>
        </div>
      </div>
      <div class="realm-resources" aria-label="我方资源总览">
        <div class="resource-group" role="group" aria-label="疆域与军力">
          <span class="res resource-compact" title="占有城池 / 天下城池"><span class="sr-only">城池</span><i class="ri">${icon('city')}</i><b data-res="city">${mine.length}/${Object.values(s.cities).filter((x) => x.kind === 'city').length}</b></span>
          <span class="res resource-compact" title="总兵力"><span class="sr-only">兵力</span><i class="ri">${icon('troops')}</i><b data-res="troops">${fmtTroops(now.troops)}</b></span>
        </div>
        <div class="resource-group" role="group" aria-label="钱粮与人口">
          <span class="res resource-compact" title="金钱"><span class="sr-only">金钱</span><i class="ri gold">${icon('coin')}</i><b data-res="gold">${fmtTroops(now.gold)}</b></span>
          <span class="res resource-compact" title="粮草"><span class="sr-only">粮草</span><i class="ri food">${icon('grain')}</i><b data-res="food">${fmtTroops(now.food)}</b></span>
          <span class="res resource-compact" title="人口"><span class="sr-only">人口</span><i class="ri pop">${icon('pop')}</i><b data-res="pop">${fmtPop(now.pop)}</b></span>
        </div>
      </div>
    `;
      this.deltas.clear();
    }
    const setText = (selector: string, text: string): void => {
      const el = this.els.topinfo.querySelector(selector);
      if (el && el.textContent !== text) el.textContent = text;
    };
    setText('.date-badge', `${s.year}年 · ${SEASON[s.month - 1]}${s.month}月`);
    setText('b[data-res="city"]', `${mine.length}/${Object.values(s.cities).filter((x) => x.kind === 'city').length}`);
    // 数字滚动 + 增量徽记：与上一次渲染相比的变化淡入淡出在原有徽记上，不被顶栏重绘抹掉
    const fmts: Record<string, (n: number) => string> = {
      city: (n) => `${n}`,
      troops: fmtTroops,
      gold: fmtTroops,
      food: fmtTroops,
      pop: fmtPop,
    };
    for (const k of Object.keys(now)) {
      const b = this.els.topinfo.querySelector<HTMLElement>(`b[data-res="${k}"]`);
      if (!b) continue;
      const prev = this.prevTotals?.[k], cur = now[k];
      if (k !== 'city') {
        // 城池计数是「占有/天下」格式，只挂徽记不滚动数字
        const text = fmts[k](cur);
        if (b.textContent !== text) b.textContent = text;
        if (prev !== undefined && prev !== cur) countUp(b, prev, cur, fmts[k]);
      }
      if (prev === undefined || prev === cur) continue;
      const res = b.closest<HTMLElement>('.res');
      if (res) this.deltas.show(k, res, prev, cur, fmts[k]);
    }
    this.prevTotals = now;
  }

  private renderHint(): void {
    let text = '';
    if (this.mode === 'attack') {
      text = '进攻模式：点朱色目标出兵，Esc 取消';
    } else if (this.mode === 'move') {
      text = '调任模式：点友城迁驻，Esc 取消';
    }
    this.els.hint.textContent = text;
  }

  private renderMapNow(): void {
    const opts = {
      selectedId: this.selected,
      showAllRoutes: this.showAllRoutes,
      targetIds: new Set<string>(),
      sourceIds: new Set<string>(),
      moveTargets: new Set<string>(),
      workingId: this.acting?.cityId ?? null,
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

  /** 舆图浮层：晋封进度与近期功业；收起时仅余小徽记，点开展开完整卡片 */
  private renderCampaign(): void {
    const current = [...PRESTIGE_TITLES].reverse().find((t) => this.s.prestige >= t.at)!;
    const deeds = `功业 ${this.unlockedAwards.size}/${AWARDS.length}`;
    if (!this.campaignOpen) {
      this.els.campaign.innerHTML = `
        <button id="campaign-toggle" class="campaign-badge" aria-expanded="false" title="展开功业卡">
          <b>主公 · ${current.name}</b><span>${deeds}</span>
        </button>`;
      this.els.campaign.querySelector('#campaign-toggle')!.addEventListener('click', () => this.setCampaignOpen(true));
      return;
    }
    const next = nextPrestigeTitle(this.s);
    const pct = next ? Math.min(100, (this.s.prestige - current.at) / (next.at - current.at) * 100) : 100;
    const goals = AWARDS.filter((a) => !this.unlockedAwards.has(a.id)).slice(0, 3);
    this.els.campaign.innerHTML = `
      <div class="campaign-card">
        <div class="campaign-rank"><span>主公 · ${current.name}</span><span class="campaign-rank-btns">
          <button id="campaign-fold" title="收起功业卡" aria-label="收起功业卡">▾</button>
          <button id="show-deeds">${deeds} ›</button>
        </span></div>
        <div class="campaign-progress"><span style="width:${pct}%"></span></div>
        <div class="campaign-next">${next ? `晋${next.name} 尚需 ${next.at - this.s.prestige} 威望` : '位极人臣'}</div>
        <div class="campaign-goals">${goals.map((a) => {
          const p = a.progress?.(this.s);
          return `<div class="campaign-goal"><span class="goal-seal">${a.icon}</span><div><b>${a.name}</b><small>${a.desc}${p ? ` · ${fmtTroops(p.cur)}/${fmtTroops(p.max)}` : ''}</small></div><em>+${a.rewardPrestige}</em></div>`;
        }).join('') || '<div class="campaign-next">诸业已成</div>'}</div>
      </div>`;
    this.els.campaign.querySelector('#campaign-fold')!.addEventListener('click', () => this.setCampaignOpen(false));
    this.els.campaign.querySelector('#show-deeds')!.addEventListener('click', () => this.openBooks('deeds'));
  }

  private setCampaignOpen(open: boolean): void {
    if (this.campaignOpen === open) return;
    this.campaignOpen = open;
    saveCampaignOpen(open);
    this.renderCampaign();
  }

  private renderCommands(): void {
    renderCommandDeck(this.els.commands, {
      s: this.s,
      selected: this.selected,
      mode: this.mode,
      winner: !!this.s.winner,
      progress: this.commandProgress(),
      cat: this.deckCat,
      muted: sfx.isMuted,
      onCommand: (act) => this.onAction(act),
      onCat: (next) => {
        if (next === this.deckCat) return;
        this.deckCat = next;
        sfx.click();
        this.renderCommands();
      },
      onEndTurn: () => this.onEndTurn(),
      onCancel: () => this.cancelMode(),
      onHome: () => {
        this.onCityClick('xuchang');
        this.focusCity('xuchang');
      },
    });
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
      <div class="tip-head"><b>${c.name}</b><i title="${c.kind === 'city' ? tierOfCity(c).desc : ''}">${nodeLabel(c)}</i>
        <i class="tip-terrain" title="${TERRAINS[c.terrain].desc}">${TERRAINS[c.terrain].name}</i>
        <span style="color:${owner ? owner.color : 'var(--ink-3)'}">${owner ? owner.name : '无主'}</span></div>
      <div class="tip-row">驻军 ${fmtTroops(c.garrison)}${c.reserve > 0 ? ` + 民兵 ${fmtTroops(c.reserve)}` : ''}<span class="tip-bar"><span style="width:${pct}%"></span></span></div>
      <div class="tip-row tip-mix">${TROOP_ORDER.map((t) => `${TROOP_TYPES[t].name} ${fmtTroops(c.mix[t])}`).join(' · ')}</div>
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
    const position = displayedCity(this.svg, c);
    const p = this.svgToScreen(position.x, position.y - 58);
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
    this.els.legend.innerHTML = rows
      .map(
        (r) =>
          `<span class="chip ${r.f.isPlayer ? 'me' : ''}"><span class="dot" style="background:${r.f.color}"></span><b>${r.f.name}</b><span class="legend-count">${r.n} 据点</span></span>`,
      )
      .join('');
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
    return `<div class="entry ${l.kind}${animate ? ' log-in' : ''}"><span class="date">${l.year}年${l.month}月</span>${entityText(l.text)}</div>`;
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
    else if (this.tab === 'intel') this.renderIntelTab(body);
    else if (this.tab === 'treasures') this.renderTreasuresTab(body);
    else this.renderDeedsTab(body);
  }

  private renderCityTab(body: HTMLElement): void {
    renderCityDetail(
      body,
      this.s,
      this.selected,
      this.mode,
      (gid) => this.openGenModal(gid),
      (gid) => this.startMove(gid),
    );
  }

  // ----- 武将页签：共享名录组件 -----

  private renderGensTab(body: HTMLElement): void {
    renderGensPanel(body, this.s, (gid) => this.openGenModal(gid));
  }

  /** 情报中心：分类子页与武将录共用共享模块 */
  private renderIntelTab(body: HTMLElement): void {
    renderIntelPanel(
      body,
      this.s,
      this.intelTab,
      this.rosterView,
      (patch) => {
        if (patch.tab) this.intelTab = patch.tab;
        if (patch.roster) Object.assign(this.rosterView, patch.roster);
        this.renderSidebar();
      },
      (gid) => this.openGenModal(gid, this.intelTab === 'roster' ? rosterList(this.s, this.rosterView) : undefined),
      (cityId) => {
        this.selected = cityId;
        this.openBooks('city');
        this.renderMapNow();
        this.renderBrief();
        this.renderCommands();
      },
      (defId) => this.openTreasureModal(defId, Object.values(TREASURES)),
    );
  }

  // ----- 宝物页签 -----

  private renderTreasuresTab(body: HTMLElement): void {
    renderTreasuresPanel(body, this.s, (defId) => this.openTreasureModal(defId, visibleTreasures(this.s)));
  }

  private renderDeedsTab(body: HTMLElement): void {
    renderDeedsPanel(body, this.s, this.unlockedAwards, this.meta);
  }

  // ---------- 武将详情 ----------

  private openGenModal(gid: string, roster?: readonly General[]): void {
    const g = this.s.generals[gid];
    if (!g) return;
    // 详情大肖像用原画：先预取预解码、就绪后再开弹窗，避免程序肖像先闪一帧再跳成原画
    if (portraitArtPending(g.id)) {
      void preloadPortraitArt(g.id).then(() => this.openGenModalDialog(gid, roster));
      return;
    }
    this.openGenModalDialog(gid, roster);
  }

  private openGenModalDialog(gid: string, roster?: readonly General[], existing?: HTMLElement): void {
    const s = this.s;
    const g = s.generals[gid];
    if (!g) return;
    const e = effStats(s, g);
    const isMine = g.faction === s.playerFaction && !g.captive;
    const fac = g.faction ? s.factions[g.faction] : null;
    const isAdvisorOf = !!g.faction && factionAdvisor(s, g.faction)?.id === g.id;
    const tr = equippedTreasure(s, g);
    const showPosting = !!fac && !g.dead && !g.captive && hasDebuted(s, g);
    const loc = !hasDebuted(s, g) ? `尚未登场 · ${debutDateText(g)}起可搜索登用` : g.dead
      ? '已阵亡'
      : g.captive
        ? `被俘，囚于${g.cityId ? s.cities[g.cityId].name : '?'}`
        : g.faction === null
          ? '江湖在野（可于本城搜索登用）'
          : g.cityId
            ? `驻${s.cities[g.cityId].name}`
            : '无驻地';

    const statRow = (label: string, base: number, v: number): string =>
      `<div class="gm-stat">
        <span class="gm-stat-k">${label}</span>
        <span class="gm-stat-bar"><span style="width:${Math.min(100, v)}%"></span></span>
        <span class="gm-stat-v">${v}${v > base ? `<em class="bonus">+${v - base}</em>` : ''}</span>
      </div>`;

    const skills = g.skills.length
      ? g.skills
          .map((id) => SKILLS[id])
          .filter(Boolean)
          .map((sk) => `<div class="gm-skill">${skillBadge(sk.id)}<span class="gm-skill-desc">${escapeHtml(sk.desc)}</span></div>`)
          .join('')
      : '<div class="note">未习特技。</div>';

    const rankDef = RANKS[g.rank] ?? RANKS.common;
    const inService = !!g.faction && !g.captive; // 在任且非囚虏：指挥与俸禄有效
    const infoRow = (k: string, v: string): string => `<span class="k">${k}</span><span class="v">${v}</span>`;

    // 五维雷达只展示当前值，加成统一在右侧数值旁标注
    const radarSvg = radarSVG({
      axes: [
        { label: '统率', value: e.lead },
        { label: '武力', value: e.war },
        { label: '智力', value: e.int },
        { label: '政治', value: e.pol },
        { label: '魅力', value: g.charm },
      ],
    });

    const overlay = existing ?? document.createElement('div');
    const modal = overlay.querySelector<HTMLElement>('.gen-modal') ?? document.createElement('div');
    modal.className = 'modal gen-modal';
    modal.innerHTML = `
        <div class="gm-head">
          <div class="gm-face" style="border-color:${fac ? fac.color : 'var(--ink-3)'}">${portraitSVG(g, { color: fac ? fac.color : null, mood: moodOf(g), art: true })}</div>
          <div class="gm-id">
            <div class="gm-name">${generalTitleHTML(g)}${!hasDebuted(s, g) ? '' : `<span class="gm-tag" style="color:${fac ? fac.color : 'var(--ink-2)'}">${fac ? escapeHtml(fac.name) : '在野'}${showPosting ? `｜${escapeHtml(loc)}` : ''}</span>`}${g.captive ? '<span class="gm-tag captive">被俘</span>' : ''}${isAdvisorOf ? '<span class="gm-tag">军师</span>' : ''}</div>
            <div class="gm-loc">${showPosting ? '' : escapeHtml(loc)}${showPosting && !isFactionLord(s, g) ? `忠诚 ${Math.max(0, g.loyalty)}` : ''}</div>
          </div>
          <button class="mini gm-close" id="btn-close-gen">×</button>
        </div>
        ${aptitudeHTML(g)}
        ${bioHTML(g, s)}
        <div class="gm-body">
          <div class="stats gm-info">
            ${isFactionLord(s, g) ? infoRow('身份', '主公') : infoRow('官职', g.faction ? rankBadge(g.rank) : '白身（未仕）')}
            ${infoRow('指挥', inService ? `上限 ${fmtTroops(commandCapOf(g))}` : '—')}
            ${infoRow('俸禄', inService ? `${rankDef.salary} 钱/月` : '—')}
            ${infoRow('功勋', `${g.merit}`)}
            ${infoRow('登场', debutDateText(g))}
          </div>
          <div class="gm-radar">
            <div class="gm-radar-svg">
              ${radarSvg}
            </div>
            <div class="gm-stats">
              ${statRow('统率', g.lead, e.lead)}
              ${statRow('武力', g.war, e.war)}
              ${statRow('智力', g.int, e.int)}
              ${statRow('政治', g.pol, e.pol)}
              ${statRow('魅力', g.charm, g.charm)}
            </div>
          </div>
        </div>
        <div class="gm-skills">${skills}</div>
        ${tr ? `<div class="gm-treasure">
          <span class="gm-tr-label">佩宝</span><span class="gm-tr-name ${RARITY[tr.rarity].cls}">${tr.name}</span><span class="gm-tr-desc">${tr.desc}</span>
          ${isMine ? '<button class="mini" id="btn-unequip-gm">卸下</button>' : ''}
        </div>` : ''}
        ${
          isMine
            ? `<div class="btnrow">
                <button id="btn-equip-gm">佩宝物</button>
                ${!g.acted && g.cityId && s.cities[g.cityId].owner === s.playerFaction ? '<button id="btn-move-gm">调任</button>' : ''}
                ${!g.dead && !g.captive && hasDebuted(s, g) && !isFactionLord(s, g) ? (s.factions[s.playerFaction].advisorId === g.id ? '<button id="btn-dismiss-advisor">免军师</button>' : isAdvisorOf ? '' : '<button id="btn-appoint-advisor">任军师</button>') : ''}
                <button id="btn-close-gen2" class="primary">关闭</button>
              </div>`
            : '<div class="btnrow"><button id="btn-close-gen2" class="primary">关闭</button></div>'
        }
      `;
    modal.scrollTop = 0;
    const close = (): void => overlay.remove();
    if (!existing) {
      overlay.className = 'overlay';
      const host = roster ? document.createElement('div') : overlay;
      host.append(modal);
      if (roster) overlay.append(host);
      this.els.overlayRoot.append(overlay);
      bindBackdropDismiss(overlay, close);
      if (roster) mountRosterNames(host, roster, gid, id => this.openGenModalDialog(id, undefined, overlay));
    }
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
    const ap = overlay.querySelector('#btn-appoint-advisor');
    if (ap) {
      ap.addEventListener('click', () => {
        const r = actAppointAdvisor(s, g.id);
        this.toast(r.msg);
        close();
        this.render();
      });
    }
    const dm = overlay.querySelector('#btn-dismiss-advisor');
    if (dm) {
      dm.addEventListener('click', () => {
        const r = actDismissAdvisor(s);
        this.toast(r.msg);
        close();
        this.render();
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
    bindBackdropDismiss(overlay, () => overlay.remove());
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
    bindBackdropDismiss(overlay, () => overlay.remove());
    overlay.querySelectorAll<HTMLElement>('.pick-row').forEach((row) => {
      row.addEventListener('click', () => {
        const r = actEquip(s, gid, row.dataset.def!);
        this.toast(r.msg);
        overlay.remove();
        this.render();
      });
    });
  }

  /** 宝物详情档案：左栏名录 + 右栏详情（效果/所属/来历典故），佩宝卸下在此办理 */
  private openTreasureModal(defId: string, list: readonly TreasureDef[], existing?: HTMLElement): void {
    const s = this.s;
    const def = TREASURES[defId];
    if (!def) return;
    const st = treasureStatus(s, defId);
    const mine = st.kind === 'stash' ? st.factionId === s.playerFaction : st.kind === 'held' && s.generals[st.generalId]?.faction === s.playerFaction;
    const overlay = existing ?? document.createElement('div');
    const modal = overlay.querySelector<HTMLElement>('.treasure-modal') ?? document.createElement('div');
    modal.className = 'modal treasure-modal';
    modal.innerHTML = `
      ${treasureDetailHTML(s, def)}
      <div class="btnrow">
        ${st.kind === 'stash' && mine ? '<button id="btn-td-equip" class="primary">佩给武将</button>' : ''}
        ${st.kind === 'held' && mine ? '<button id="btn-td-unequip">卸下归库</button>' : ''}
        <button id="btn-td-close" class="${mine ? '' : 'primary'}">关闭</button>
      </div>`;
    modal.scrollTop = 0;
    const close = (): void => overlay.remove();
    if (!existing) {
      overlay.className = 'overlay';
      const host = document.createElement('div');
      host.append(modal);
      overlay.append(host);
      this.els.overlayRoot.append(overlay);
      bindBackdropDismiss(overlay, close);
      mountTreasureNames(host, list, defId, (id) => this.openTreasureModal(id, list, overlay));
    }
    bindTreasureArt(overlay);
    overlay.querySelector('#btn-td-close')!.addEventListener('click', close);
    const eq = overlay.querySelector('#btn-td-equip');
    if (eq) {
      eq.addEventListener('click', () => {
        close();
        this.openEquipPicker(defId);
      });
    }
    const un = overlay.querySelector('#btn-td-unequip');
    if (un) {
      un.addEventListener('click', () => {
        const r = actUnequip(s, (st as { generalId: string }).generalId);
        this.toast(r.msg);
        close();
        this.render();
      });
    }
  }

  private showTreasureFound(def: TreasureDef): void {
    void showHighlights(this.els.overlayRoot, [treasureHighlight(def)]).then(() => this.syncSound());
  }

  // ---------- 交互 ----------

  private onCityClick(id: string): void {
    const s = this.s;
    if (this.acting || this.battling) return;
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

  /** 军令先演出步骤；条件不足则直接给出失败原因 */
  private onAction(act: string): void {
    if (this.acting || this.battling) return;
    const cid = this.selected;
    if (!cid) return;
    switch (act) {
      case 'visitors':
        openEncounterDialog({ root: this.els.overlayRoot, game: () => this.s,
          begin: (v, actorId) => { const r = beginEncounter(this.s, v.cityId, actorId); this.render(); return r; },
          choose: (v, service) => { const r = chooseEncounter(this.s, v.id, v.arrival, service); this.render(); return r; },
          locate: cityId => { this.selected = cityId; this.render(); this.focusCity(cityId); },
        });
        return;
      case 'attack':
        this.startAttack(cid);
        return;
      case 'reserve': {
        const overlay = document.createElement('div');
        overlay.className = 'overlay';
        overlay.innerHTML = `<div class="modal">${militiaDialogContent(this.s.cities[cid])}</div>`;
        this.els.overlayRoot.appendChild(overlay);
        overlay.querySelector('[data-militia-cancel]')!.addEventListener('click', () => overlay.remove());
        bindBackdropDismiss(overlay, () => overlay.remove());
        overlay.querySelector('[data-militia-confirm]')!.addEventListener('click', () => {
          overlay.remove();
          this.beginAction('reserve', cid);
        });
        return;
      }
      case 'train':
        this.openTrainDialog(cid);
        return;
      case 'manage':
        this.openBooks('city');
        return;
      case 'deeds':
        this.openBooks('deeds');
        return;
      case 'books':
        this.openBooks('gens');
        return;
      case 'ref':
        this.setRefDrawer(this.els.refDrawer.hidden);
        return;
      case 'sound':
        this.toggleSound();
        return;
    }
    this.beginAction(act, cid);
  }

  /** 起一行军令演出（act 可带参数，如 train:cav）；无法演出则直接结算 */
  private beginAction(act: string, cid: string): void {
    const play = ACTION_PLAY[act.split(':')[0]];
    if (!play) return;
    if (!this.canStageAction(act, cid)) {
      this.commitAction(act);
      return;
    }
    const actor = pickActor(this.s, cid, play.pref);
    if (!actor) {
      this.commitAction(act);
      return;
    }
    this.acting = { cityId: cid, act, generalId: actor.id, title: play.title, beats: play.beats, step: 0 };
    this.actionDialog = createActionDialog(this.els.overlayRoot, {
      actor: `${this.s.cities[cid].name} · ${actor.name}`, title: play.title,
      action: act.split(':')[0], beats: play.beats,
      art: cityScene(this.s.cities[cid], this.s.factions[this.s.playerFaction].color, 'action-city'),
    }, () => {
      this.stopActionPlay(); this.render();
      if (act === 'search' && activeEncounter(this.s)?.actorId) this.onAction('visitors');
    });
    this.showActionBeat();
    this.armActionBeat();
  }

  /** 训练：择兵种改练驻军（水兵唯江河之城可练） */
  private openTrainDialog(cid: string): void {
    const s = this.s;
    const c = s.cities[cid];
    if (!c) return;
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="modal">
        <h2>训练 · ${c.name}</h2>
        <div class="target-brief">
          每次耗钱100、粮100。操练提升士气（上限100）；改练调整兵种，比例随武将能力提高（水兵限江河城池）。<br/>
          现有构成：${TROOP_ORDER.map((t) => `${TROOP_TYPES[t].name} ${fmtTroops(c.mix[t])}`).join('、')}｜守地${TERRAINS[c.terrain].name}
        </div>
        <button class="troop-pick" data-troop="drill" ${c.morale >= 100 ? 'disabled' : ''}>操练驻军 · 士气 ${c.morale}/100</button>
        ${TROOP_ORDER.map((t) => {
          const banned = t === 'nav' && !canTrainNaval(c);
          const f = TERRAIN_MATRIX[t][c.terrain];
          return `<div class="pick-row troop-pick${banned ? ' disabled' : ''}" data-troop="${t}" title="${TROOP_TYPES[t].desc}">
            <span class="tr-kind-seal mix-seal-${t}">${TROOP_TYPES[t].name.charAt(0)}</span>
            <span class="gr-name">${TROOP_TYPES[t].name}</span>
            <span class="pick-cur">现有 ${fmtTroops(c.mix[t])}</span>
            <span class="gr-stats">守地系数 ×${f.toFixed(2)}</span>
            ${banned ? '<span class="captive-tag">非江河之城，不可练水兵</span>' : ''}
          </div>`;
        }).join('')}
        <div class="btnrow"><button id="btn-train-cancel">取消</button></div>
      </div>`;
    this.els.overlayRoot.appendChild(overlay);
    overlay.querySelector('#btn-train-cancel')!.addEventListener('click', () => overlay.remove());
    bindBackdropDismiss(overlay, () => overlay.remove());
    overlay.querySelectorAll<HTMLElement>('.troop-pick').forEach((row) => {
      row.addEventListener('click', () => {
        if (row.classList.contains('disabled')) return;
        overlay.remove();
        this.beginAction(`train:${row.dataset.troop}`, cid);
      });
    });
  }

  /** 寻宝无藏时不空演，搜索始终可遇到乡野事件 */
  private canStageAction(act: string, cityId: string): boolean {
    if (act === 'seektreasure' && hiddenTreasuresIn(this.s, cityId).length === 0) return false;
    return true;
  }

  /** 当前行事步骤，供军令台显示 */
  private commandProgress(): CommandProgress | null {
    const play = this.acting;
    if (!play) return null;
    const g = this.s.generals[play.generalId];
    const color = g.faction ? this.s.factions[g.faction].color : null;
    return {
      name: g.name,
      title: play.title,
      beat: play.beats[play.step] ?? play.beats[play.beats.length - 1],
      step: play.step,
      total: play.beats.length,
      faceHtml: avatarHTML(g, color, 42),
    };
  }

  /** 刷新军令台、城池状态和提示，不结算 */
  private showActionBeat(): void {
    this.root.classList.add('is-acting');
    this.els.toast.classList.remove('show');
    this.renderCommands();
    this.syncActionChrome();
  }

  /** 城池标记与底栏提示跟着手令走 */
  private syncActionChrome(): void {
    const progress = this.commandProgress();
    if (!progress || !this.acting) return;
    this.root.classList.add('is-acting');
    this.els.hint.textContent = `${progress.name} 奉令${progress.title} · ${progress.beat}`;
    this.svg.querySelectorAll('.city.working').forEach((node) => node.classList.remove('working'));
    this.svg.querySelector(`[data-cid="${this.acting.cityId}"]`)?.classList.add('working');
  }

  /** 当前步骤停留后再进入下一步 */
  private armActionBeat(): void {
    this.actTimer = window.setTimeout(() => {
      this.actTimer = null;
      this.advanceActionPlay();
    }, ACTION_BEAT_MS);
  }

  /** 推进行事步骤 */
  private advanceActionPlay(): void {
    if (!this.acting) return;
    const next = this.acting.step + 1;
    if (next >= this.acting.beats.length) {
      this.finishActionPlay();
      return;
    }
    this.acting.step = next;
    this.actionDialog?.step(next);
    this.showActionBeat();
    this.armActionBeat();
  }

  /** 步骤走完后只结算一次，回报停留在原弹窗内 */
  private finishActionPlay(): void {
    const act = this.acting?.act;
    if (!act) return;
    const result = this.commitAction(act, true);
    if (result) this.actionDialog?.reveal(result);
  }

  /** 撤下进行中的军令演出，不结算 */
  private stopActionPlay(): void {
    if (this.actTimer !== null) {
      clearTimeout(this.actTimer);
      this.actTimer = null;
    }
    this.actionDialog?.close();
    this.actionDialog = null;
    this.acting = null;
    this.root.classList.remove('is-acting');
    this.svg?.querySelectorAll('.city.working').forEach((node) => node.classList.remove('working'));
  }

  /** 结算一条军令并给出结果 */
  private commitAction(act: string, inDialog = false): ActionOutcome | void {
    const cid = this.selected;
    if (!cid) return;
    const s = this.s;
    const beforeHighlights = captureHighlights(s);
    const [base, arg] = act.split(':');
    let r;
    switch (base) {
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
      case 'reserve':
        r = actReserve(s, cid);
        break;
      case 'train':
        r = arg === 'drill' ? actDrill(s, cid) : actTrain(s, cid, (arg ?? '') as TroopTypeId);
        break;
      case 'search':
        r = actSearch(s, cid);
        break;
      case 'seektreasure': {
        const tr = actSearchTreasure(s, cid);
        if (inDialog) {
          this.render();
          this.refreshAwards();
          return { ok: tr.ok, message: tr.msg, highlights: collectHighlights(beforeHighlights, s) };
        }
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
    if (inDialog) {
      this.render();
      this.refreshAwards();
      return { ok: r.ok, message: r.msg, highlights: collectHighlights(beforeHighlights, s) };
    }
    if (r.ok) {
      if (r.msg.includes('搜索得') || r.msg.includes('归降')) sfx.success();
      else sfx.confirm();
      const fx = this.fxText(act, r);
      if (fx.text) this.floatOnMap(cid, fx.text, fx.cls);
    } else {
      sfx.fail();
    }
    this.toast(r.msg);
    this.render();
    this.refreshAwards();
    if (r.ok) void showHighlights(this.els.overlayRoot, collectHighlights(beforeHighlights, s)).then(() => this.syncSound());
  }

  /** 行动结果短榜书文案（城头浮字与侧栏浮字共用） */
  private fxText(act: string, r: { ok: boolean; msg: string }): { text: string; cls: string } {
    if (!r.ok) return { text: '', cls: '' };
    if (act.startsWith('train:')) {
      const t = TROOP_TYPES[act.slice(6) as TroopTypeId];
      return { text: t ? `练成${t.name}` : '训练', cls: 'good' };
    }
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
        const m = r.msg.match(/征兵 (\d+) 人/);
        if (m) text = `征兵 +${fmtTroops(Number(m[1]))}`;
        break;
      }
      case 'reserve': {
        const m = r.msg.match(/动员民兵 (\d+) 人/);
        if (m) {
          text = `民兵 +${fmtTroops(Number(m[1]))}`;
          cls = 'good';
        }
        break;
      }
      case 'search': {
        const m = r.msg.match(/搜索得 (\S+?)！/);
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
    const sourceIds = [from.id, ...target.neighbors.filter((n) => n !== from.id && s.cities[n].owner === from.owner && deployCap(s, n) > 0)];
    const defenseFormation = selectFormation(s, target, target.garrison, target.terrain, true);
    const defGens = formationMembers(s, { leader: defenseFormation.leader, deputy: defenseFormation.deputy }).sort((a, b) => effStats(s, b).war - effStats(s, a).war);
    const defChamp = defGens[0];
    const waterSources = sourceIds.filter((id) => s.cities[id].water.includes(targetId));

    const rows = sourceIds
      .map((id) => {
        const c = s.cities[id];
        const cap = deployCap(s, id);
        const max = Math.min(c.garrison, cap);
        const def = id === from.id ? Math.min(Math.round((c.garrison * 0.8) / 100) * 100, max) : 0;
        const terrain = routeTerrain(c, target);
        const notes = terrainNotes(c.mix, terrain);
        const formation = selectFormation(s, c, Math.max(1, def || max), terrain);
        const officers = availableOfficers(s, c);
        const seats: [keyof Formation, string][] = [['leader', '主将'], ['deputy', '副将'], ['strategist', '军师']];
        const tip = `来路地形：${TERRAINS[terrain].desc}${notes.length ? ` 本城之军：${notes.join('、')}。` : ''}`;
        return `
          <div class="force-row" data-city="${id}">
            <span class="fr-name" title="${escapeHtml(tip)}">${c.name}${id === from.id ? '（主）' : ''}${c.water.includes(targetId) ? '（水路）' : ''}<em class="fr-terrain">${TERRAINS[terrain].name}</em></span>
            <span class="fg ${cap < c.garrison ? 'warn-v' : ''}" title="出兵上限：城池依诸将官职，副城关隘港口依定额">驻军 ${fmtTroops(c.garrison)}｜可将 ${fmtTroops(cap)}</span>
            <input type="range" min="0" max="${max}" step="100" value="${def}" class="fs" />
            <span class="ft">${fmtTroops(def)}</span>
            <div class="formation-controls">${seats.map(([seat, label]) => `<label>${label}<select data-seat="${seat}" aria-label="${c.name}${label}"><option value="">空缺</option>${officers.map((g) => `<option value="${g.id}" ${formation[seat] === g.id ? 'selected' : ''}>${g.name} · ${g.skills.map((id) => SKILLS[id].name).join('/')}</option>`).join('')}</select></label>`).join('')}<small>主将/副将启用战技，军师启用谋略；出征占用行动。</small></div>
          </div>`;
      })
      .join('');

    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    const targetTier = tierOfCity(target);
    const fromTier = tierOfCity(from);
    const defNotes = terrainNotes(target.mix, target.terrain, 2);
    overlay.innerHTML = `
      <div class="modal">
        <h2>进攻 · ${target.name}（${nodeLabel(target)}）</h2>
        <div class="target-brief">
          守军：<b style="color:${target.owner ? s.factions[target.owner].color : 'var(--ink-2)'}">${target.owner ? s.factions[target.owner].name : '无主'}</b>
          ｜驻军 ${fmtTroops(target.garrison)}${target.reserve > 0 ? ` + 民兵 ${fmtTroops(target.reserve)}` : ''}｜城防 ${target.defense}｜士气 ${target.morale}｜人口 ${fmtPop(target.population)}<br/>
          守地<b>${TERRAINS[target.terrain].name}</b>：${TERRAINS[target.terrain].desc}${defNotes.length ? `（守军：${defNotes.join('、')}）` : ''}<br/>
          ${targetTier.wallBonus > 1 ? `${targetTier.name}城高墙厚：守军战力 +${Math.round((targetTier.wallBonus - 1) * 100)}%。<br/>` : ''}
          ${target.kind === 'pass' ? '关隘扼险：守军战力 +55%。<br/>' : ''}
          ${waterSources.length ? `水程进兵：自 ${waterSources.map((id) => s.cities[id].name).join('、')} 舟师浮海，唯水兵得利，余兵种苦于渡海（见各路地形签）。<br/>` : ''}
          ${target.kind === 'city' ? '攻城之时，弓兵箭雨压制（弓兵战力 +15%）。<br/>' : ''}
          ${fromTier.siegeName ? `本方器械：自 ${from.name} 出兵携${fromTier.siegeName}，攻城战力 +${Math.round((fromTier.siegeBonus - 1) * 100)}%。<br/>` : `${from.name}乃${nodeLabel(from)}，无攻城器械，攻城战力无加成。<br/>`}
          守将：${defGens.length ? defGens.slice(0, 3).map((g) => `${g.name}(武${effStats(s, g).war})`).join('、') : '无（乌合之众）'}
        </div>
        <fieldset class="battle-plans"><legend>作战方略</legend>${Object.entries(BATTLE_PLANS).map(([id, p]) => `<label><input type="radio" name="battle-plan" value="${id}" ${id === 'balanced' ? 'checked' : ''}/><b>${p.name}</b><small>${p.desc}</small></label>`).join('')}</fieldset>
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
        .map((sl) => { const row = sl.closest('.force-row')!; return { fromId: row.getAttribute('data-city')!, troops: Number(sl.value), formation: Object.fromEntries(Array.from(row.querySelectorAll<HTMLSelectElement>('[data-seat]')).map((select) => [select.dataset.seat!, select.value || undefined])) }; })
        .filter((f) => f.troops > 0);

    /** 读取本次出征战法 */
    const currentPlan = (): BattlePlan => overlay.querySelector<HTMLInputElement>('input[name="battle-plan"]:checked')!.value as BattlePlan;
    const updateEst = (): void => {
      const forces = currentForces();
      const total = forces.reduce((t, f) => t + f.troops, 0);
      goBtn.disabled = total === 0;
      if (total === 0) {
        estEl.innerHTML = '请至少为一城出兵';
        return;
      }
      const error = forces.map((f) => formationError(s, s.cities[f.fromId], f.formation!)).find(Boolean);
      if (error) { goBtn.disabled = true; estEl.textContent = error; return; }
      const preview = previewAttack(s, forces, target);
      const ratio = preview.ratio;
      let label: string;
      let cls: string;
      if (ratio >= 1.4) { label = '势如破竹（大优）'; cls = 'good'; }
      else if (ratio >= 1.05) { label = '占有优势'; cls = 'good'; }
      else if (ratio >= 0.85) { label = '势均力敌，胜负难料'; cls = 'mid'; }
      else { label = '以卵击石（明显劣势）'; cls = 'bad'; }
      estEl.innerHTML = `战力评估：<span class="${cls}">${label}</span>（计策期望约 ${ratio.toFixed(2)} 倍，未含单挑，非必胜）<br/>${[...preview.armies.flatMap((army) => armySkillNotes(s, army)), ...preview.lines].map(escapeHtml).join('<br/>')}`;
      const siege = resolveSiege({ attackers: total, defenders: target.garrison + target.reserve, ratio, defense: target.defense,
        attackerMorale: Math.round(forces.reduce((sum, f) => sum + s.cities[f.fromId].morale * f.troops, 0) / total), defenderMorale: target.morale, plan: currentPlan() });
      estEl.innerHTML += `<div class="siege-forecast"><b>推演 · ${siege.captured ? '有望破城' : '预计未能破城'}</b><span>最多六轮 · 基础伤亡约 ${fmtTroops(siege.attackerLoss)} · 城防预计余 ${siege.wall}</span><small>按计策期望推演，未含单挑及伤亡减免；实际结果以交锋为准。破墙后仍需击溃守军。</small></div>`;

    };

    overlay.querySelectorAll('[name="battle-plan"]').forEach((input) => input.addEventListener('change', updateEst));
    overlay.querySelectorAll('[data-seat]').forEach((select) => select.addEventListener('change', updateEst));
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
        .sort(
          (a, b) =>
            roughPower(s, s.cities[b], s.cities[b].garrison, routeTerrain(s.cities[b], target)) -
            roughPower(s, s.cities[a], s.cities[a].garrison, routeTerrain(s.cities[a], target)),
        )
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
    bindBackdropDismiss(overlay, () => overlay.remove());

    goBtn.addEventListener('click', () => {
      const forces = currentForces();
      const ck = overlay.querySelector<HTMLInputElement>('#ck-duel');
      const wantDuel = !!ck && ck.checked;
      overlay.remove();
      void this.executeAttack(forces, targetId, wantDuel, currentPlan());
    });

    updateEst();
  }

  private async executeAttack(forces: AttackForce[], targetId: string, wantDuel: boolean, plan: BattlePlan = 'balanced'): Promise<void> {
    if (this.acting || this.battling) return;
    this.battling = true;
    try {
      // 先舆图行军、后结算：兵马沿道路涌向城下，冲击之后才出战报
      const color = this.s.factions[this.s.playerFaction].color;
      sfx.whoosh();
      await animateMarch(this.svg, forces.map((f) => this.s.cities[f.fromId]), this.s.cities[targetId], color);
      const res = tryAttack(this.s, forces, targetId, wantDuel, plan);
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
            sealToast('威名远扬', `晋封 ${up.upTo} · 诸城得钱 ${fmtTroops(up.rewardGold)}`);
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
    } finally { this.battling = false; }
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
    await showBattlefield(this.els.overlayRoot, this.s, report);
    await this.showBattleReport(report);
    if (report.captured && report.attacker === this.s.playerFaction) {
      await showHighlights(this.els.overlayRoot, [cityHighlight(this.s, report.toId)]);
      this.syncSound();
    }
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
        div.innerHTML = entityText(text);
        logEl.appendChild(div);
        logEl.scrollTop = logEl.scrollHeight;
      };

      const cardA = overlay.querySelector<HTMLElement>('#dc-a')!;
      const cardB = overlay.querySelector<HTMLElement>('#dc-b')!;
      const spark = overlay.querySelector<HTMLElement>('#duel-spark')!;
      let prevA = maxA;
      let prevB = maxB;

      /** 一回合适放：攻方纵马突刺，守方受击撼动，兵刃处闪光；
       *  结构化事件驱动加重演出——暴击切镜、终结斩印、落空风声、格挡金音（规范见 docs/combat-fx-design.md） */
      const playRound = (r: DuelRound): void => {
        const ev = r.event;
        const atkIsA = ev ? ev.side === 'A' : r.text.startsWith(a.name);
        const atkCard = atkIsA ? cardA : cardB;
        const defCard = atkIsA ? cardB : cardA;
        const atkName = atkIsA ? a.name : b.name;
        const defName = atkIsA ? b.name : a.name;
        retriggerAnim(atkCard, atkIsA ? 'lunge-r' : 'lunge-l');
        const dmg = atkIsA ? prevB - r.hpB : prevA - r.hpA;
        const kind = ev?.kind ?? (dmg > 0 ? 'attack' : 'guard');
        if (dmg > 0) {
          retriggerAnim(defCard, 'hit');
          retriggerAnim(spark, 'spark');
          floatDamage(defCard, dmg, kind === 'crit' || ev?.fatal);
          if (kind === 'crit') critCutIn(atkName, dmg);
          else if (kind === 'heavy') sfx.clash(true);
          else sfx.clash();
          if (ev?.fatal) killCutIn(atkName, defName);
        } else if (kind === 'miss') {
          sfx.whoosh();
        } else if (kind === 'guard') {
          sfx.guardPing();
        }
        prevA = r.hpA;
        prevB = r.hpB;
        appendRound(r.text);
        setHp(0, r.hpA, maxA);
        setHp(1, r.hpB, maxB);
      };

      /** 回合停顿：普通不额外加拍；暴击与终结只多停一瞬让切镜可读，不做长过场 */
      const roundPause = (r: DuelRound): number => (r.event?.fatal ? 760 : r.event?.kind === 'crit' ? 640 : 520);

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
        bindBackdropDismiss(overlay, () => ok.click());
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
          await delay(roundPause(r));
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
                  `<div class="line-in ${l.includes('陷落') || l.includes('平定') ? 'cap' : ''}" style="animation-delay:${i * 160}ms">${entityText(l)}</div>`,
              )
              .join('')}
            <div style="margin-top:8px;color:var(--dim)">出兵：${fromNames} 共 ${fmtTroops(report.troops)} · ${report.captured ? '占领' : '撤离'}${toName}</div>
          </div>
          <div class="btnrow"><button id="btn-ok" class="primary">确定</button></div>
        </div>`;
      this.els.overlayRoot.appendChild(overlay);
      overlay.querySelector('#btn-ok')!.addEventListener('click', () => {
        overlay.remove();
        resolve();
      });
      bindBackdropDismiss(overlay, () => overlay.querySelector<HTMLButtonElement>('#btn-ok')!.click());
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
      inner += `<text class="march-troops" x="10" y="${sy + 13}">${fmtTroops(f.troops)} 兵</text>`;
      inner += `<circle class="march-dot" r="4.5"><animateMotion dur="1.5s" repeatCount="indefinite" path="${d}"/></circle>`;
    });
    inner += `<rect class="march-target-box" x="452" y="${ty - 20}" width="76" height="40" rx="4"/>`;
    inner += `<text class="march-target-name" x="490" y="${ty + 6}">${s.cities[report.toId].name}</text>`;
    if (report.captured) inner += `<circle class="march-impact" cx="490" cy="${ty}" r="26"/>`;
    return `<div class="march-wrap"><svg class="march-svg" viewBox="0 0 540 ${H}" aria-hidden="true">${inner}</svg></div>`;
  }

  // ---------- 回合与终局 ----------

  private async onEndTurn(): Promise<void> {
    if (this.acting || this.battling) return;
    if (this.els.overlayRoot.childElementCount > 0) return;
    if (activeEncounter(this.s)?.actorId) { this.onAction('visitors'); return; }
    sfx.drum();
    endTurn(this.s);
    this.cancelModeSilently();
    this.render();
    const s = this.s;
    const feel = ['风', '雨', '霜', '雪'][Math.min(3, Math.floor((s.month - 1) / 3))];
    turnBanner(`${s.year}年 · ${SEASON[s.month - 1]}${feel}`, '诸将点卯 · 月度结算');
    this.syncMeta();
    this.refreshAwards();
    const ev = rollEvent(this.s);
    if (ev) await this.showEventBanner(ev);
    this.checkEndgame();
  }

  private showEventBanner(ev: EventDef): Promise<void> {
    return mountEventBanner(this.els.overlayRoot, this.s, ev, (msg) => {
      if (msg) this.toast(msg);
      this.render();
      this.refreshAwards();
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
          sealToast('晋封', `${to} · 诸城得钱 ${fmtTroops(gold)}`);
          sfx.chime();
        }, 1100);
      }
    }
    this.syncMeta();
    this.renderTop();
    this.renderCampaign();
    this.renderCommands();
    this.renderSidebar();
    this.renderLog();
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
      this.showEndgame(true, '天下已定', `${s.factions[s.playerFaction].name}扫平群雄，一统山河！\n${s.year}年${s.month}月，历时 ${s.turnCount} 回合。`);
    } else if (s.winner === 'none') {
      this.showEndgame(false, '乱世烟尘', '群雄俱灭，江山无人收…');
    } else if (playerDefeated(s)) {
      this.showEndgame(false, '大势已去', '根基尽失，暂且退场。再来一局，卷土重来！');
    }
  }

  private showEndgame(win: boolean, title: string, body: string): void {
    mountEndgame(this.els.overlayRoot, win, title, body, () => this.resetGame());
  }

  private onNewGame(): void {
    if (this.els.overlayRoot.childElementCount > 0) return;
    if (!window.confirm('放弃当前战局，重新开始？')) return;
    this.resetGame();
  }

  private resetGame(): void {
    this.stopActionPlay();
    this.s = createNewGame(Date.now() % 2147483647, this.scenario);
    this.meta.runs += 1;
    saveMeta(this.meta);
    this.unlockedAwards = new Set();
    this.prevTotals = null;
    this.deltas.clear();
    this.mode = 'normal';
    this.tab = 'city';
    this.selected = null;
    this.attackFrom = null;
    this.moveGid = null;
    this.intelTab = 'roster';
    this.rosterView = { filter: 'all', query: '', sortKey: 'power', sortDir: 'desc' };
    this.logDom = [];
    this.render();
    this.focusCity('xuchang');
  }

  // ---------- 杂项 ----------

  private toast(msg: string): void {
    const t = this.els.toast;
    t.innerHTML = entityText(msg);
    t.classList.add('show');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }
}
