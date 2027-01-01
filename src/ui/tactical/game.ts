import { marchMode, marchReachable, MARCH_NAMES } from '../../core/tactical/mobility';
import { PROVINCES } from '../../core/provinces';
import { entityText } from '../entity-text';
import { EQUIPMENT, EQUIPMENT_IDS, equippedTroopLimit, productionCapacity, productionCost, productionOfficers } from '../../core/tactical/armaments';
import type { Equipment } from '../../core/tactical/types';
import { arsenalHTML, equipmentLabel } from './armaments';
import { militiaDialogContent } from '../militia-dialog';
import { openEncounterDialog } from '../encounter-dialog';
import { activeEncounter } from '../../core/encounters';
import { openRankPath } from './rank-path';
import { captureTurnReport, collectTurnEvents, mountTurnReport, type TurnReport } from './turn-report';
import { fmtNum } from '../../core/format';
import { debutDateText, hasDebuted } from '../../core/general-origins';
import { factionLord, homeCity, rulerChoices } from './rulers';
import { aptitudeHTML, bioHTML, courtesyNameHTML } from '../general-profile';
import { rankBadge, skillBadge } from '../general-badges';
import { captureHighlights, collectHighlights, discoveryHighlight, showHighlights } from '../highlights';
import { sfx } from '../audio';
import { openDialog } from '../dialog-focus';
import { mountDeploymentChoices } from './deployment-choices';
import { renderArmyDetail } from './army-detail';
import { visibleEvents } from './event-log';
import { ACTION_BEAT_MS, createActionDialog } from '../action-dialog';
import { DEVELOPMENT_COST, adviceAccuracy, searchAdvice, advisorFavor, advisorProvision, actEquip, actUnequip, createNewGame, commandCapOf, effStats, equippedTreasure, factionAdvisor, factionCities, factionGenerals, isFactionLord } from '../../core/engine';
import { fmtTroops } from '../../core/battle';
import { RANKS, SKILLS, TREASURES, tierOfCity } from '../../core/data';
import { advanceAiBatch, chooseArmyCommand, monthlyArmyFood, type DefenseOrder } from '../../core/tactical/turn';
import { applyCommand, commandError } from '../../core/tactical/commands';
import { armyName, canAttack } from '../../core/tactical/combat';
import { STRATEGY_NAMES, attackHint, enterHint, moreBlock, moveHint, pendingView } from '../../core/tactical/hints';
import { routeTo, HEX_SIZE, distance, armyAt, facilityAt, hexKey, hexPixel, pixelToHex, reachable } from '../../core/tactical/grid';
import { playDefense, playStrike, strikeDuration } from './strike';
import { cloneState, deserialize, loadGame, saveGame, serialize } from '../../core/tactical/state';
import { createTacticalGame, deploymentCap, deployOfficers, deployTiles, suggestDeployment, weaponAptitude } from '../../core/tactical/world';
import { TECHS, TECH_BRANCHES, apMax, buildCost, researchError, skillIncome, type TechId } from '../../core/tactical/tech';
import { FACILITIES, WEAPONS, type Army, type ArmyAction, type Command, type CommandResult, type FacilityKind, type Hex, type TacticalState, type Weapon } from '../../core/tactical/types';
import type { General, ScenarioId, TreasureDef } from '../../core/types';
import { escapeHtml, fmtPop, SEASON } from '../labels';
import { icon, type IconName } from '../icons';
import { avatarHTML, moodOf, portraitSVG } from '../portrait';
import { radarSVG } from '../radar';
import { renderCityDetail } from '../city-inspect';
import { cityArt } from '../art/city-art.generated';
import { cityScene } from '../art/atlas';
import { portraitArtPending, preloadPortraitArt } from '../art/manifest';
import { mountRosterNames, renderGensPanel, rosterList, type RosterView } from '../panels/roster';
import { renderIntelPanel, type IntelTab } from '../panels/intel';
import { renderTreasuresPanel } from '../panels/treasures';
import { bindTreasureArt, mountTreasureNames, treasureDetailHTML, treasureStatus, visibleTreasures } from '../treasure-detail';
import { loadMeta, renderDeedsPanel, saveMeta, type MetaRecord } from '../panels/deeds';
import { FAR_VIEW_WIDTH, PAN_MARGIN, SCENERY_VIEW_WIDTH, mapViewMetrics, GROUND_NAMES, commandArmy, renderTacticalMap, renderTacticalOverlay, type MapSelection, type Viewport } from './map';
import { playAct, planAct } from './act';
import { settlementLegend, settlementMarker, settlementMarkerArt } from './markers';
import { realmOverview } from './realm';
import { countUp, DeltaBadgeLayer } from '../fx';

/** 城池四档分别对应小、中、大、特大城池，非城据点直接展示类型 */
const CITY_RANK = { small: 1, medium: 2, large: 3, mega: 4 } as const;

/** 底部军令分类，通用功能独立放在地图右侧 */
type DeckCat = 'personnel' | 'city' | 'search' | 'military';
const DECK_CATS: [DeckCat, string, IconName][] = [
  ['personnel', '武将', 'helmet'],
  ['city', '政务', 'pavilion'],
  ['search', '搜索', 'search'],
  ['military', '军事', 'swords'],
];

/** 右栏内容：独立情报中心与当前势力的四个页签 */
type TacTab = 'city' | 'gens' | 'intel' | 'treasures' | 'deeds';

/** 目标卡和底栏使用相同的攻击选项，Enter 执行当前预览 */
const pendingButtons = (view: ReturnType<typeof pendingView>, mini = false): string => {
  const primary = `<button class="${mini ? 'mini' : 'tac-cc-ok'}" data-ui="confirm" ${view.error ? 'disabled' : ''}>${escapeHtml(view.confirmLabel)}${view.attackers ? '' : ' <kbd>Enter</kbd>'}</button>`;
  const style = mini ? ' class="mini"' : '';
  if (!view.attackers) return primary + `<button${style} data-ui="cancel">取消</button>`;
  const ready = view.attackers.length > 1;
  const tip = ready ? `${view.attackers.join('、')}依次普攻，出手各耗本月行动` : '至少两支己方部队能攻击此目标才可围攻';
  const surround = `<button${style} data-ui="surround" title="${escapeHtml(tip)}" ${ready ? '' : 'disabled'}>围攻${ready ? ` · ${view.attackers.length}队` : ''}</button>`;
  const alternate = view.tactic ? `<button${style} data-ui="pending-tactic">${escapeHtml(view.tactic.label)}</button>` : '';
  return view.attackMode === 'attack' ? primary + surround + alternate : alternate + surround + primary;
};

/** 天下全图为 0 级，单格放至最大时为 15 级 */
const MAX_ZOOM_LEVEL = 15;

/** 战术模式控制器：命令提交后保存与绘图，界面不结算伤亡；
 *  右栏与底栏沿用旧版舆图的页签侧栏、军令台与军情实录设计 */
export class TacticalController {
  private state: TacticalState;
  private selection: MapSelection = { army: null, city: null, pending: null, approach: null, more: null, threat: false };
  private view: Viewport = { x: 0, y: 0, w: 1150, h: 760 };
  private pendingRevision = 0;
  private march: { command: Command; revision: number; result: CommandResult; path: Hex[] } | null = null;

  /** 行军预选只改变地图与军令栏，自动档仍保留出发时的战局 */
  private get field(): TacticalState {
    return this.march?.result.state ?? this.state;
  }
  /** 当前展开建造二级菜单的部队 */
  private buildMenuArmyId: string | null = null;
  /** 移动后军令浮层的世界坐标，随地图平移缩放 */
  private armyMenu: { armyId: string; x: number; y: number } | null = null;
  private hoverKey: string | null = null;
  private attackRangeArmyId: string | null = null;
  private message = '';
  private saveMessage = '';
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private turnReport: TurnReport | null = null;
  private clearTurnReport: (() => void) | null = null;
  private paused = false;
  private disposed = false;
  private importRequest = 0;
  private drag: { x: number; y: number; view: Viewport; moved: boolean } | null = null;
  private dragMoved = false;
  private overlayEl: SVGGElement | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private pointerType = '';
  private pinchDistance = 0;
  private isPinching = false;
  private suppressMapClickUntil = 0;
  private pointerEntity: Hex | null = null;
  private pointerUi: HTMLElement | null = null;
  private tab: TacTab = 'city';
  private rosterView: RosterView = { isCompact: true, filter: 'all', query: '', sortKey: 'power', sortDir: 'desc' };
  private intelTab: IntelTab = 'cities';
  // 城池内政军令分类默认全部收起，点选分类后才展开
  private deckCat: DeckCat | null = null;
  private cityPeek: string | null = null;
  /** 非法点击的原因浮层：贴在目标格旁，与底栏同一句 */
  private toast: { at: Hex; text: string } | null = null;
  private prevCityResources: Record<string, number> | null = null;
  /** 同城增量徽记：复用资源 DOM，徽记跨重绘存续并合并淡入淡出 */
  private deltas = new DeltaBadgeLayer();
  /** 切换势力或城池时重建顶栏，隔离不同城池的数字动画 */
  private topinfoKey: string | null = null;
  private actCleanup: (() => void) | null = null;
  private actFx: SVGGElement | null = null;
  private meta: MetaRecord = loadMeta();
  private logDom: string[] = [];
  private svg!: SVGSVGElement;
  private mapDebug!: HTMLElement;
  private topinfo!: HTMLElement;
  private hint!: HTMLElement;
  private deck!: HTMLElement;
  private deckHtml = '';
  private floatCard!: HTMLElement;
  private tabbody!: HTMLElement;
  private logBody!: HTMLElement;
  private realmBody!: HTMLElement;
  private realmView: 'cities' | 'generals' | 'armies' = 'cities';
  private resizeObserver: ResizeObserver | null = null;
  private pendingZoom = 0;
  private lastZoomFrame = 0;
  private mapFrame: number | null = null;
  private renderedView: Viewport | null = null;

  constructor(private root: HTMLElement, scenario?: ScenarioId, opening: 'choose' | 'default' = 'default') {
    // 未指定剧本时优先续玩自动档，首次选君主默认英雄集结。
    const newScenario = scenario ?? (opening === 'choose' ? 'heroes' : 'classic');
    let needsChoice = opening === 'choose';
    let previousScenario: ScenarioId | undefined;
    try {
      const saved = loadGame(window.localStorage);
      if (saved && (!scenario || saved.game.scenario === scenario)) {
        this.state = saved;
        needsChoice = false;
      } else {
        previousScenario = saved?.game.scenario;
        this.state = createTacticalGame(undefined, newScenario);
      }
    } catch (error) {
      this.state = createTacticalGame(undefined, newScenario);
      this.saveMessage = `未读取自动档：${error instanceof Error ? error.message : '存储不可用'}。当前为新局，原档未覆盖。`;
    }
    this.view.w = this.defaultViewWidth();
    this.mount();
    this.resetBattleView();
    this.render();
    if (needsChoice) this.chooseRuler(true, previousScenario);
    else {
      this.scheduleAi();
      if (this.state.phase === 'player' && activeEncounter(this.state.game)?.actorId) this.openVisitors();
    }
  }

  /** 横屏初始取景兼顾相邻据点，超宽屏保留近景山林 */
  private defaultViewWidth = (): number => {
    const cellPixels = Math.min(64, Math.max(23, Math.min(window.innerWidth / 24, window.innerHeight / 11.8)));
    return Math.min(SCENERY_VIEW_WIDTH, window.innerWidth * Math.sqrt(3) * HEX_SIZE / cellPixels);
  };

  /** 挂载旧版舆图顶栏、持久 SVG、页签侧栏与军令台，重绘不会累积监听器 */
  private mount(): void {
    this.root.className = 'tactical-app';
    this.root.innerHTML = `<div class="topbar">
      <div class="topinfo" id="tac-topinfo"></div>
      <div class="topbtns">
        <button id="tac-btn-books" class="icon-btn" title="打开名册" aria-label="打开名册">${icon('book')}</button>
      </div>
    </div>
      <main class="tac-main"><section class="tac-map-area" aria-label="天下战场"><div class="tac-map-stage">
        <svg class="tac-map" aria-label="六角战术地图"></svg><div id="tac-map-debug" hidden></div><div class="tac-cmd-card" id="tac-cmd-card" hidden role="status"></div><aside class="tac-realm" id="tac-realm" aria-label="城池、武将与部队调度"><button type="button" class="tac-realm-toggle" data-ui="realm-toggle" aria-controls="tac-realm-body" aria-expanded="true" aria-label="收起调度面板" title="收起调度面板"><span class="tac-realm-toggle-label">调度</span><span class="tac-realm-chevron" aria-hidden="true"></span></button><div class="tac-realm-body" id="tac-realm-body"><div class="realm-switch" role="group" aria-label="调度列表类型"><button type="button" data-realm-view="cities" aria-controls="realm-city-panel">${icon('city')}城池</button><button type="button" data-realm-view="generals" aria-controls="realm-gen-panel">${icon('people')}武将</button><button type="button" data-realm-view="armies" aria-controls="realm-army-panel">${icon('flag')}部队</button></div><section id="realm-city-panel" aria-label="城池列表"><div class="realm-list" id="realm-city-list" aria-label="己方城池"></div></section><section id="realm-gen-panel" aria-label="武将列表" hidden><div class="realm-list" id="realm-gen-list" aria-label="己方武将"></div></section><section id="realm-army-panel" aria-label="部队列表" hidden><div class="realm-list" id="realm-army-list"></div></section></div></aside><details class="tac-events" id="tac-events" open><summary>${icon('chronicle')}事件 <span id="tac-events-sum"></span></summary><div class="log"><div id="tac-log"></div><div class="hint" id="tac-hint" role="status" aria-live="polite"></div></div></details><nav class="tac-rail" aria-label="战场快捷入口">
        <button class="tac-rail-button" data-ui="faction-toggle" aria-controls="tac-side" aria-expanded="false">${icon('railBanner')}<span>势力</span></button>
        <button class="tac-rail-button" data-ui="intel-toggle" aria-controls="tac-side" aria-expanded="false">${icon('railScroll')}<span>情报</span></button>
        <details class="tac-rail-menu" id="tac-functions">
          <summary aria-label="功能">${icon('railSlips')}<span>功能</span></summary>
          <div class="tac-function-sheet">
            <div class="tac-sheet-heading"><b>战场功能</b><button data-ui="rail-close" aria-label="收起功能">${icon('close')}</button></div>
            <div class="tac-rail-group" role="group" aria-label="势力管理">
              <button data-ui="resources">${icon('coin')}资源</button>
              <button data-ui="tech">${icon('defense')}技巧研究</button>
            </div>
            <div class="tac-rail-group" role="group" aria-label="地图工具">
              <button data-ui="zoom-in" title="放大地图">${icon('plus')}放大</button>
              <button data-ui="zoom-out" title="缩小地图">${icon('minus')}缩小</button>
              <button data-ui="focus" title="定位选中城池或部队">${icon('locate')}定位</button>
              <button data-ui="overview" title="天下全览">${icon('expand')}天下</button>
              <button data-ui="threat" aria-pressed="false" title="显示或隐藏敌军射程">敌射界<span class="tac-tool-switch" aria-hidden="true"></span></button>
            </div>
            <details class="tac-map-key"><summary>${icon('legend')}<span>地图图例</span></summary><div class="tac-key-body">${settlementLegend()}<div class="tac-key-factions"><span>● 己军</span><span>◆ 敌军</span></div><dl><div><dt><i class="tac-key-mark move" aria-hidden="true">2</i>可移动</dt><dd>绿格数字为移动力消耗</dd></div><div><dt><i class="tac-key-mark attack" aria-hidden="true"></i>可攻击</dt><dd>红圈内的敌军可直接攻击</dd></div><div><dt><i class="tac-key-mark enter" aria-hidden="true"></i>可进城</dt><dd>金圈城池可入驻或占领</dd></div><div><dt><i class="tac-key-mark approach" aria-hidden="true"></i>接近敌军</dt><dd>先走到青格，再攻击</dd></div><div><dt><i class="tac-key-mark threat" aria-hidden="true"></i>敌射界</dt><dd>开启「敌射界」后以虚线显示</dd></div></dl><p>州名与虚线州界固定，色块随据点归属变化；点击州名查看城池。分区为游戏地理示意。</p><p>点绿格移动，再选攻击、计略或待命。下令前可点「撤销移动」返回原位。</p></div></details>
          </div>
        </details>
        <details class="top-more tac-rail-menu" id="tac-top-more">
          <summary title="设置与存档" aria-label="设置">${icon('railGear')}<span>设置</span></summary>
          <div class="top-menu tac-function-sheet">
            <div class="tac-sheet-heading"><b>设置与存档</b><button data-ui="rail-close" aria-label="收起设置">${icon('close')}</button></div>
            <div class="tac-rail-group" data-display-options role="group" aria-label="显示与声音">
              <button data-ui="sound" aria-pressed="${!sfx.isMuted}">游戏音效<span class="tac-tool-switch" aria-hidden="true"></span></button>
              <button data-ui="map-debug" aria-controls="tac-map-debug" aria-pressed="false">地图层级<span class="tac-tool-switch" aria-hidden="true"></span></button>
              <button data-ui="roster-all" aria-pressed="${this.rosterView.filter === 'everyone'}">武将录显示在野和未登场武将<span class="tac-tool-switch" aria-hidden="true"></span></button>
            </div>
            <div class="tac-rail-group" role="group" aria-label="战役存档">
              <button data-ui="save">${icon('save')}保存</button>
              <button data-ui="load">${icon('archive')}读档</button>
              <button data-ui="export">${icon('download')}导出存档</button>
              <label class="tac-import">${icon('upload')}导入存档<input type="file" id="tac-import" accept="application/json,.json"/></label>
            </div>
            <div class="tac-rail-group" role="group" aria-label="其他操作">
              <button data-ui="help">${icon('book')}操作说明</button>
              <button data-ui="new">${icon('flag')}新战役</button>
            </div>
          </div>
        </details></nav></div><div class="command-deck tac-deck" aria-label="军令台"></div></section><aside class="sidebar tac-side" id="tac-side" aria-label="指挥面板"><div class="tabbar" role="group" aria-label="当前势力"><button data-tab="city" class="active">${icon('city')}<span>城池</span></button><button data-tab="gens">${icon('general')}<span>武将</span></button><button data-tab="treasures">${icon('treasure')}<span>宝物</span></button><button data-tab="deeds">${icon('award')}<span>功业</span></button></div><div class="tabbody" id="tac-tabbody"></div></aside></main>
      <dialog class="tac-dialog"></dialog>`;
    this.svg = this.root.querySelector('.tac-map')!;
    this.mapDebug = this.root.querySelector<HTMLElement>('#tac-map-debug')!;
    this.topinfo = this.root.querySelector('#tac-topinfo')!;
    this.hint = this.root.querySelector('#tac-hint')!;
    this.deck = this.root.querySelector('.tac-deck')!;
    this.floatCard = this.root.querySelector('#tac-cmd-card')!;
    this.tabbody = this.root.querySelector('#tac-tabbody')!;
    this.logBody = this.root.querySelector('#tac-log')!;
    this.realmBody = this.root.querySelector('#tac-realm-body')!;
    // 名册直达详情；右侧菜单与底部军令互斥，避免浮层叠压
    this.root.querySelector('#tac-btn-books')!.addEventListener('click', () => { this.tab = 'gens'; this.setPanelOpen(true); });
    this.root.addEventListener('click', this.handleMenuClick);
    this.root.addEventListener('click', this.handleClick);
    for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout']) this.floatCard.addEventListener(type, this.handleAttackRange);
    this.floatCard.addEventListener('scroll', this.positionBuildMenu);
    this.root.querySelector('#tac-import')!.addEventListener('change', this.importFile);
    this.svg.addEventListener('wheel', this.wheel, { passive: false });
    this.svg.addEventListener('pointerdown', this.pointerDown);
    this.svg.addEventListener('pointermove', this.pointerMove);
    this.svg.addEventListener('pointerup', this.pointerUp);
    this.svg.addEventListener('pointercancel', this.pointerUp);
    this.svg.addEventListener('lostpointercapture', this.pointerUp);
    window.addEventListener('blur', this.resetPointers);
    document.addEventListener('visibilitychange', this.resetPointers);
    this.svg.addEventListener('pointerover', this.pointerOver);
    this.svg.addEventListener('pointerleave', this.pointerLeave);
    this.svg.addEventListener('contextmenu', this.contextMenu);
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('resize', this.fitGeneralProfile);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.renderMap());
      this.resizeObserver.observe(this.svg);
    }
  }

  /** 收起互斥菜单与详情，独立监听以便销毁时完整移除 */
  private handleMenuClick = (event: MouseEvent): void => {
    const target = event.target as Element;
    this.root.querySelectorAll<HTMLDetailsElement>('.tac-rail-menu').forEach(menu => {
      if (!menu.contains(target) || target.closest('[data-ui]:not([aria-pressed]):not([data-ui="zoom-in"]):not([data-ui="zoom-out"])')) menu.open = false;
    });
    if (target.closest('.tac-events > summary')) this.closeDeck();
    if (target.closest('.tac-rail-menu > summary')) {
      this.root.querySelector('.tac-map-key[open]')?.removeAttribute('open');
      this.setPanelOpen(false);
      this.closeDeck();
    }
  };

  /** 释放定时器和全局事件，供测试或切换页面调用 */
  destroy(): void {
    this.disposed = true;
    this.clearTurnReport?.();
    if (this.mapFrame !== null) window.cancelAnimationFrame(this.mapFrame);
    this.mapFrame = null;
    this.clearAct();
    this.root.querySelector('.rank-path')?.remove();
    this.root.querySelector('.highlight-dialog')?.remove();
    sfx.stopCelebration();
    if (this.aiTimer) clearTimeout(this.aiTimer);
    window.removeEventListener('keydown', this.keyDown);
    window.removeEventListener('resize', this.fitGeneralProfile);
    this.root.removeEventListener('click', this.handleClick);
    for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout']) this.floatCard.removeEventListener(type, this.handleAttackRange);
    this.floatCard.removeEventListener('scroll', this.positionBuildMenu);
    this.root.removeEventListener('click', this.handleMenuClick);
    this.root.querySelector('#tac-import')?.removeEventListener('change', this.importFile);
    this.svg.removeEventListener('pointerdown', this.pointerDown);
    this.svg.removeEventListener('pointermove', this.pointerMove);
    this.svg.removeEventListener('pointerup', this.pointerUp);
    this.svg.removeEventListener('pointercancel', this.pointerUp);
    this.svg.removeEventListener('lostpointercapture', this.pointerUp);
    window.removeEventListener('blur', this.resetPointers);
    document.removeEventListener('visibilitychange', this.resetPointers);
    this.svg.removeEventListener('wheel', this.wheel);
    this.svg.removeEventListener('pointerover', this.pointerOver);
    this.svg.removeEventListener('pointerleave', this.pointerLeave);
    this.svg.removeEventListener('contextmenu', this.contextMenu);
    this.resizeObserver?.disconnect();
  }

  /** 保存失败独立显示，不把运行成功冒充落盘成功 */
  private save(slot = 'auto'): void {
    try { saveGame(this.state, window.localStorage, slot); this.saveMessage = slot === 'auto' ? '已自动保存' : `已保存到手动槽 ${slot}`; }
    catch (error) { this.saveMessage = `尚未保存：${error instanceof Error ? error.message : '存储失败'}，请导出存档`; }
  }

  /** 使用核心的独立结算副本展示落点、火伤、剩余移动力和射程 */
  private stageMarch(a: Army, at: Hex, message: string, pointer?: MouseEvent): void {
    if (!this.finishMarch()) return;
    const command: Command = { type: 'army', action: 'move', armyId: a.id, at };
    const result = applyCommand(this.state, command);
    if (!result.ok) { this.reject(at, result.message); return; }
    const route = reachable(this.state, a).get(hexKey(at))!;
    const rect = this.svg.getBoundingClientRect();
    const point = pointer && rect.width > 0 && rect.height > 0
      ? { x: this.view.x + (pointer.clientX - rect.left) * this.view.w / rect.width,
        y: this.view.y + (pointer.clientY - rect.top) * this.view.h / rect.height }
      : hexPixel(at);
    this.armyMenu = { armyId: a.id, ...point };
    this.march = { command, revision: this.state.revision, result, path: [a, ...route.path] };
    this.selection.pending = null; this.selection.approach = null;
    this.cityPeek = null; this.toast = null; this.hoverKey = null;
    this.clearAct();
    this.message = result.state.armies[a.id] ? message + ' · 请选择军令或待命' : '途中火势将使本队全军覆没，可撤销移动';
    this.render();
  }

  /** 下达下一条军令前只接收一次预选结果，战局已变化时停止后续操作 */
  private finishMarch(): boolean {
    const march = this.march;
    if (!march) return true;
    this.march = null;
    if (march.revision !== this.state.revision) {
      this.render();
      this.showCommandError('战局已变化，请重新选择落点');
      return false;
    }
    return this.resolveCommand(march.command, march.result, true);
  }

  /** 丢弃预选副本，恢复原位与原有移动力 */
  private undoMarch(): void {
    this.march = null; this.toast = null; this.hoverKey = null;
    this.selection.approach = null; this.cityPeek = null;
    this.armyMenu = null;
    this.message = '已撤销移动';
    this.render();
  }

  /** 提交一条军令并保留错误时的原始状态 */
  private commit(command: Command, revision?: number): boolean {
    if (this.root.querySelector('.action-dialog') || !this.finishMarch()) return false;
    if (command.type === 'end' && activeEncounter(this.state.game)?.actorId) {
      this.openVisitors();
      return false;
    }
    const result = applyCommand(this.state, command, revision);
    return this.resolveCommand(command, result);
  }

  /** 在战场中央说明军令受阻的原因，关闭后保留当前选择和菜单。 */
  private showCommandError = (reason: string, detail = ''): void => {
    sfx.fail();
    this.dialog(`<h1>军令无法执行</h1><p role="alert">${entityText(reason)}</p>
      ${detail ? `<p>${entityText(detail)}</p>` : ''}
      <footer class="tac-dialog-actions"><button class="tac-primary" data-ui="close-dialog">知道了</button></footer>`, 'tac-confirm-dialog tac-command-error');
  };

  /** 统一接收核心结算结果，更新存档、提示和演出 */
  private resolveCommand(command: Command, result: CommandResult, isStaged = false): boolean {
    if (!result.ok) {
      const city = command.type === 'internal' ? this.state.game.cities[command.cityId] : undefined;
      const balance = city ? `${city.name}现有 ${fmtNum(city.gold)} 金、${fmtNum(city.food)} 粮` : '';
      this.showCommandError(result.message, balance);
      return false;
    }
    const prior = this.state;
    const before = captureHighlights(prior.game);
    const highlights = collectHighlights(before, result.state.game);
    if (command.type === 'encounter') {
      this.acceptCommand(command, result);
    } else if (command.type === 'research' || command.type === 'produce') {
      // 研发与生产订单立即落档，生产入库由月末结算。
      this.acceptCommand(command, result);
      if (highlights.length) showHighlights(this.root, highlights);
      sfx.confirm();
    } else if (command.type === 'internal' || command.type === 'advisor') {
      this.clearAct();
      const discoveries = command.type === 'internal' && command.action === 'search'
        ? Object.values(result.state.game.generals).filter(g => g.faction === null && g.discovery?.factionId === prior.game.playerFaction && g.discovery.cityId === command.cityId && JSON.stringify(g.discovery) !== JSON.stringify(prior.game.generals[g.id]?.discovery)) : [];
      const plan = planAct(prior, command, result.message);
      const city = command.type === 'internal' ? prior.game.cities[command.cityId] : null;
      const scene = createActionDialog(this.root, {
        ...plan, action: command.type === 'internal' ? command.action : command.type,
        art: city ? cityScene(city, plan.color, 'action-city') : icon('book'),
      }, () => {
        this.clearAct();
        if (command.type === 'internal' && command.action === 'search' && activeEncounter(this.state.game)?.actorId) this.openVisitors();
      });
      const beatMs = command.type === 'internal' && ['commerce', 'agriculture'].includes(command.action) ? 750 : ACTION_BEAT_MS;
      const timers = plan.beats.slice(1).map((_, i) => setTimeout(() => scene.step(i + 1), (i + 1) * beatMs));
      timers.push(setTimeout(() => {
        // 核心返回独立战局。过程结束前，界面和自动档都保留原值。
        this.acceptCommand(command, result);
        scene.reveal({
          ok: true, message: result.message,
          highlights: [...discoveries.map(g => discoveryHighlight(g, result.state.game)), ...highlights],
          onEnlist: command.type === 'internal' && command.action === 'search'
            ? generalId => this.commit({ type: 'internal', action: 'enlist', cityId: command.cityId, generalId }) : undefined,
        });
      }, plan.beats.length * beatMs));
      this.actCleanup = () => { timers.forEach(clearTimeout); scene.close(); };
    } else {
      const fallen = this.prepareAct(prior, result.state);
      this.acceptCommand(command, result);
      if (!isStaged && command.type !== 'promote') this.playCommandAct(prior, command, result.message, fallen);
      if (highlights.length) showHighlights(this.root, highlights);
      else if (command.type === 'end') sfx.drum();
      else sfx.confirm();
    }
    return true;
  }

  /** 将成功的军令结果一次性写入战局、存档和界面 */
  private acceptCommand = (command: Command, result: CommandResult): void => {
    const prior = this.state;
    // 复用已有军情栏，空栏时只用顶栏和回合演出，避免切换阶段改变战场高度。
    this.message = command.type === 'end'
      ? (this.message ? '敌军行动中' : '')
      : result.message;
    if (command.type === 'end') {
      this.turnReport = captureTurnReport(prior);
      collectTurnEvents(this.turnReport, prior.messages, result.state.messages);
    }
    this.state = result.state; this.selection.pending = null;
    this.selection.approach = null; this.selection.more = null;
    this.cityPeek = null; this.toast = null;
    // 回合切换通常只在月末落盘，刚领取的功业和晋封奖励仍须即时保存
    if (command.type !== 'end' || prior.claimedAwards.length !== this.state.claimedAwards.length) this.save();
    // 行动结束时退出指挥，预选移动仍保留后续军令和撤销入口
    if (command.type === 'army') {
      const acted = this.state.armies[command.armyId];
      if (!acted?.ap && this.selection.army === command.armyId) this.selection.army = null;
      if (acted?.ap) this.message += this.attackTargets(acted).length ? '。可点攻击或红色目标' : acted.mp ? '。可继续移动' : '。暂无攻击目标，可待命';
      else if (acted && !acted.ap && Object.values(this.state.armies).some(x => x.faction === this.state.game.playerFaction && x.ap)) this.message += '。还有部队待命';
    }
    const game = this.state.game;
    this.meta.bestCities = Math.max(this.meta.bestCities, Object.values(game.cities).filter(c => c.owner === game.playerFaction).length);
    this.meta.bestPrestige = Math.max(this.meta.bestPrestige, game.prestige);
    saveMeta(this.meta);

    // 进入敌军阶段时仅在需要清除部队指挥范围时重绘地图
    this.render(command.type !== 'end' || !!this.selection.army);
    this.scheduleAi(command.type === 'end' ? 650 : 0);
  };

  /** 重绘前保留已被核心移除的棋子，供最后一次受击播放。 */
  private prepareAct(prior: TacticalState, next: TacticalState): Map<string, Element> {
    this.clearAct();
    const fallen = new Map<string, Element>();
    for (const army of Object.values(prior.armies)) {
      if (next.armies[army.id]) continue;
      const token = this.svg.querySelector(`.tac-army[data-army="${army.id}"]`);
      if (token) fallen.set(army.id, token);
    }
    return fallen;
  }

  /** 军令落定后补一段演出：状态已同步结算，这里只是让过程看得见 */
  private playCommandAct(prior: TacticalState, command: Command, message: string, fallen: Map<string, Element>): void {
    if (command.type === 'army' && command.action === 'wait') return;
    // 月结由天下大事承载，出征直接进入部队指挥。
    if (command.type === 'end' || command.type === 'deploy') return;
    const plan = planAct(prior, command, message, this.state);
    const stage = this.root.querySelector<HTMLElement>('.tac-map-stage');
    if (!stage || !this.svg) return;
    const strike = playStrike(stage, this.svg, prior, this.state, command, fallen);
    this.actCleanup = strike ?? playAct(stage, this.svg, plan);
    this.actFx = this.svg.querySelector<SVGGElement>('.tac-fx');
    if (strike) return;
    if (plan.at) this.positionAct(plan.at);
  }

  /** 行动说明贴近战场落点，避开左侧名册和底部军令 */
  private positionAct = (at: Hex): void => {
    const card = this.root.querySelector<HTMLElement>('.tac-map-stage .tac-act');
    if (card && this.view.w <= FAR_VIEW_WIDTH) {
      const p = hexPixel(at);
      const rect = this.svg.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const x = (p.x - this.view.x) / this.view.w * rect.width;
        const y = (p.y - this.view.y) / this.view.h * rect.height;
        card.style.left = `${Math.max(8, Math.min(rect.width - 190, x - 90))}px`;
        card.style.top = `${Math.max(8, Math.min(rect.height - 86, y + 42))}px`;
      }
    }
  };

  /** 撤下上一条军令的演出，避免连续下令时叠加 */
  private clearAct(): void {
    this.actCleanup?.();
    this.actCleanup = null;
    this.actFx = null;
  }

  /** 分批推进敌军，回到玩家阶段或战役结束后统一存档和刷新 */
  private scheduleAi(delay = 0): void {
    if (this.aiTimer || this.disposed || this.paused || this.state.phase !== 'ai' || this.state.game.winner) return;
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      if (this.paused || this.disposed || this.state.phase !== 'ai' || this.state.game.winner) return;
      try {
        // 批次定时器可能早于最后一帧触发，先结束旧演出，避免覆盖月末结算后的兵数。
        if (this.actFx) this.clearAct();
        // 城防与我军附近的敌方行军逐步演出，远方无关行动仍按批次推进。
        const replay: { prior?: TacticalState; command?: Command; defense?: DefenseOrder } = {};
        this.turnReport ??= captureTurnReport(this.state, true);
        const previousMessages = this.state.messages;
        this.state = advanceAiBatch(this.state, 12, (draft, order) => {
          const at = order.at;
          if (!at || !['move', 'attack', 'tactic', 'enter'].includes(order.action)) return false;
          const player = draft.game.playerFaction;
          const city = draft.game.cities[draft.tiles[hexKey(at)]?.cityId ?? ''];
          const actor = draft.armies[order.armyId];
          const nearby = order.action === 'move' && Object.values(draft.armies).some(a => a.faction === player &&
            (distance(a, actor) <= 6 || distance(a, at) <= 6));
          if (!nearby && armyAt(draft, at)?.faction !== player && city?.owner !== player && facilityAt(draft, at)?.faction !== player) return false;
          replay.prior = cloneState(draft, true);
          replay.command = { ...order, at: { q: at.q, r: at.r } };
          return true;
        }, (draft, order) => {
          if (!order.targets.some(id => draft.armies[id]?.faction === draft.game.playerFaction)) return false;
          replay.prior = cloneState(draft, true);
          replay.defense = order;
          return true;
        });
        collectTurnEvents(this.turnReport, previousMessages, this.state.messages);
        if (replay.prior && (replay.command || replay.defense)) {
          const fallen = this.prepareAct(replay.prior, this.state);
          const at = replay.defense?.at ?? (replay.command?.type === 'army' ? replay.command.at : undefined);
          if (at) {
            if (this.view.w > FAR_VIEW_WIDTH) this.view.w = this.defaultViewWidth();
            this.focus(at);
          }
          this.render();
          if (replay.defense) {
            const stage = this.root.querySelector<HTMLElement>('.tac-map-stage')!;
            this.actCleanup = playDefense(stage, this.svg, replay.prior, this.state, replay.defense, fallen);
            this.positionAct(replay.defense.at);
            this.actFx = this.svg.querySelector<SVGGElement>('.tac-fx');
            this.scheduleAi(1100);
          } else if (replay.command) {
            const plan = planAct(replay.prior, replay.command, '');
            this.playCommandAct(replay.prior, replay.command, `敌军${plan.title}`, fallen);
            this.scheduleAi(replay.command.type === 'army' && replay.command.action === 'move' ? 1960 : strikeDuration(replay.prior, this.state, replay.command));
          }
          return;
        }
        if (this.state.phase === 'ai' && !this.state.game.winner) {
          this.scheduleAi();
          return;
        }
        const important = visibleEvents(this.state.messages.slice(-12)).map(message => message.replace(/^第 \d+ 回合 · /, ''))
          .filter(message => !/^(我军|敌军开始|敌军正在|移动 |待命)/.test(message)).at(-1);
        this.message = this.state.game.winner
          ? this.state.messages.at(-1) ?? '战役结束'
          : (important ?? '我军行动');
        const turnTitle = this.root.querySelector('.tac-act-turn b');
        if (turnTitle && !this.state.game.winner) turnTitle.textContent = '军帐 · 我军行动';
        this.save();
        this.render();
        this.clearAct();
        this.clearTurnReport?.();
        if (!this.state.game.winner) this.clearTurnReport = mountTurnReport(this.root, this.state, this.turnReport);
        this.turnReport = null;
      } catch (error) { this.paused = true; this.message = `敌军行动暂停：${error instanceof Error ? error.message : '未知错误'}。可导出当前存档。`; this.render(); }
    }, delay);
  }

  /** 退出指挥，回到舆图浏览 */
  private clearSelection(): void {
    if (!this.finishMarch()) return;
    this.deckCat = null;
    this.selection.army = null; this.selection.city = null; this.selection.pending = null;
    this.selection.approach = null; this.selection.more = null;
    this.cityPeek = null; this.toast = null;
    this.render();
  }

  /** 点未行动己军进入指挥并就近显示军令；已行动己军显示详情 */
  private selectArmy(id: string, focus = false): void {
    if (id !== this.selection.army && !this.finishMarch()) return;
    this.deckCat = null;
    const a = this.field.armies[id];
    if (!a) return;
    if (id !== this.selection.army) this.armyMenu = null;
    this.selection.army = id; this.selection.city = null; this.selection.pending = null;
    this.selection.approach = null; this.selection.more = null;
    this.cityPeek = null; this.toast = null;
    if (focus) this.focus(a);
    if (a.faction === this.field.game.playerFaction) {
      if (!a.ap) this.armyMenu = null;
      if (!a.ap) this.openArmyDetail(a.id);
    }
  }

  /** 天下图为调度、右栏与底部军令留出阅读空间 */
  private overviewFrame = (rect = this.svg.getBoundingClientRect()) => {
    const width = rect.width || 956, height = rect.height || 440;
    const realm = this.root.querySelector('.tac-realm')?.getBoundingClientRect();
    const rail = this.root.querySelector('.tac-rail')?.getBoundingClientRect();
    const left = Math.min(width * .34, (realm?.width || 0) + 16);
    const right = Math.min(width * .15, (rail?.width || 0) + 24);
    const top = 32, bottom = Math.min(64, height * .2);
    return { width, height, left, top, availableWidth: Math.max(1, width - left - right), availableHeight: Math.max(1, height - top - bottom) };
  };

  /** 按实际地图尺寸和可读区域容纳全国，兼容旧档 */
  private overviewWidth(rect = this.svg.getBoundingClientRect()): number {
    const frame = this.overviewFrame(rect);
    const scale = Math.max((this.state.width * Math.sqrt(3) * HEX_SIZE + 120) / frame.availableWidth,
      (this.state.height * 1.5 * HEX_SIZE + 120) / frame.availableHeight);
    return scale * frame.width;
  }

  /** 天下视野置于菜单之间，给边缘势力题签保留余量 */
  private showOverview(): void {
    const frame = this.overviewFrame();
    this.view.w = this.overviewWidth();
    this.view.h = this.view.w * frame.height / frame.width;
    const scale = this.view.w / frame.width;
    this.view.x = (this.state.width - 1) * Math.sqrt(3) * HEX_SIZE / 2 - (frame.left + frame.availableWidth / 2) * scale;
    this.view.y = (this.state.height - 1) * 1.5 * HEX_SIZE / 2 - (frame.top + frame.availableHeight / 2) * scale;
    this.renderMap();
  }

  /** 定位时从战场中心让出底部两排军令占用的高度，手动拖动仍使用原始坐标 */
  private focus = (h: Hex): void => {
    const p = hexPixel(h);
    const { width, height } = this.svg.getBoundingClientRect();
    const inset = width && height ? Math.min(52, height * .14) * this.view.w / width : 0;
    this.view.x = p.x - this.view.w / 2;
    this.view.y = p.y - this.view.h / 2 + (this.selection.city ? inset : 0);
  };

  /** 14 级保持原来的 64px 格宽，15 级沿用同一倍率再放大一档 */
  private zoomScale(rect = this.svg.getBoundingClientRect()) {
    const overview = this.overviewWidth(rect);
    const referenceWidth = (rect.width || window.innerWidth) * Math.sqrt(3) * HEX_SIZE / 64;
    const step = Math.max(1, overview / referenceWidth) ** (1 / (MAX_ZOOM_LEVEL - 1));
    const closest = Math.min(overview, referenceWidth / step);
    const level = step > 1 ? Math.log(overview / this.view.w) / Math.log(step) : 0;
    return { overview, closest, step, level: Math.max(0, Math.min(MAX_ZOOM_LEVEL, level)) };
  }

  /** 与地图共用分层阈值，定位时的视野为 100% */
  private renderMapDebug(): void {
    if (this.mapDebug.hidden) return;
    const { scene, cellWidth, opacity } = mapViewMetrics(this.view);
    const { level } = this.zoomScale();
    const zoom = (this.defaultViewWidth() / this.view.w * 100).toFixed(1);
    const grid = opacity > 0 ? `${(opacity * 100).toFixed(1)}%` : '隐藏';
    this.mapDebug.textContent = `层级 ${Math.round(level)} / ${MAX_ZOOM_LEVEL} · ${scene}\n缩放 ${zoom}% · 视野宽 ${this.view.w.toFixed(1)}\n格宽 ${cellWidth.toFixed(1)}px · 格线 ${grid}`;
  }

  /** 根据当前视口绘制地图，范围层仅在本方行动时出现 */
  private renderMap(force = true, preview = false): void {
    if (!preview) { this.pendingZoom = 0; this.lastZoomFrame = 0; }
    if (this.mapFrame !== null) window.cancelAnimationFrame(this.mapFrame);
    this.mapFrame = null;
    if (this.disposed) return;
    const rect = this.svg.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const { overview, closest, level } = this.zoomScale(rect);
      const width = Math.max(closest, Math.min(this.view.w, overview));
      this.view.x += (this.view.w - width) / 2;
      this.view.w = width;
      this.view.level = level;
      const height = width * rect.height / rect.width;
      this.view.y += (this.view.h - height) / 2; this.view.h = height;
    }
    this.view.screenWidth = rect.width || undefined;
    this.renderMapDebug();
    this.root.classList.toggle('is-atlas', this.view.w > SCENERY_VIEW_WIDTH);
    this.svg.setAttribute('viewBox', `${this.view.x} ${this.view.y} ${this.view.w} ${this.view.h}`);
    const previous = this.renderedView;
    const prior = previous && mapViewMetrics(previous);
    const current = mapViewMetrics(this.view);
    const reuse = !force && previous && (previous.w === this.view.w || (
      preview && prior && Math.round(previous.level ?? 0) === Math.round(this.view.level ?? 0) &&
      prior.scene === current.scene && (prior.opacity > 0) === (current.opacity > 0)
    )) && (
      this.view.w > FAR_VIEW_WIDTH || (
        this.view.x >= previous.x - PAN_MARGIN && this.view.y >= previous.y - PAN_MARGIN &&
        this.view.x + this.view.w <= previous.x + previous.w + PAN_MARGIN &&
        this.view.y + this.view.h <= previous.y + previous.h + PAN_MARGIN
      )
    );
    if (reuse && current.opacity > 0) {
      // 复用地格的过渡帧也按当前倍率更新墨色，线宽和田畴随 viewBox 同步缩放。
      const grid = this.svg.querySelector('.tac-grid');
      const opacity = String(current.opacity);
      if (grid && grid.getAttribute('stroke-opacity') !== opacity) grid.setAttribute('stroke-opacity', opacity);
    }
    if (!reuse) {
      const playing = this.actFx?.parentNode === this.svg;
      this.svg.innerHTML = renderTacticalMap(this.field, this.selection, this.view, this.march?.path);
      this.renderedView = { ...this.view };
      // 演出图层独立于地图重绘：尺寸变化或再次渲染也不打断正在播放的军令
      if (playing && this.actFx) this.svg.appendChild(this.actFx);
      this.overlayEl = this.svg.querySelector('.tac-overlay');
      this.updateOverlay();
    }
    this.renderFloatCard();
  }

  /** 高频手势合并到下一帧，状态更新仍同步绘制，避免旧帧覆盖新军令 */
  private scheduleMapRender = (): void => {
    if (this.mapFrame !== null || this.disposed) return;
    this.mapFrame = window.requestAnimationFrame(time => {
      this.mapFrame = null;
      // 缩放途中优先只改 viewBox，停下时再按最终格宽重绘城名和格线。
      if (this.pendingZoom) {
        const remaining = this.pendingZoom;
        const elapsed = this.lastZoomFrame ? Math.min(32, time - this.lastZoomFrame) : 16;
        this.lastZoomFrame = time;
        const delta = Math.abs(remaining) < .01 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
          ? remaining : remaining * (1 - Math.exp(-elapsed / 42));
        this.pendingZoom -= delta;
        const before = this.view.w;
        this.scaleView(this.zoomScale().step ** delta);
        if (before === this.view.w) this.pendingZoom = 0;
      }
      this.renderMap(false, !!this.pendingZoom || this.pointers.size === 2);
      if (this.pendingZoom) this.scheduleMapRender();
    });
  };

  /** 目标旁的确认卡/原因浮层：待确认时贴结果与按钮，非法点击时贴原因。
   *  与底栏共用 pendingView 与 hints 的同一句文案；位置随缩放平移实时重算 */
  private renderFloatCard(): void {
    if (this.attackRangeArmyId) { this.attackRangeArmyId = null; this.updateOverlay(); }
    const card = this.floatCard;
    const pending = this.selection.pending;
    const toast = this.toast;
    const selected = commandArmy(this.field, this.selection);
    const menu = this.armyMenu?.armyId === this.selection.army ? this.armyMenu
      : selected ? { armyId: selected.id, ...hexPixel(selected) } : null;
    const army = menu ? this.field.armies[menu.armyId] : undefined;
    const showMenu = !!menu && !pending && !toast && (!!army || !!this.march);
    card.classList.toggle('tac-army-menu', showMenu);
    const anchor = pending?.type === 'army' ? pending.at ?? this.field.armies[pending.armyId] : toast?.at;
    if ((!anchor && !showMenu) || this.view.w > FAR_VIEW_WIDTH || this.disposed) { card.hidden = true; card.innerHTML = ''; return; }
    let html: string;
    if (showMenu) {
      const cmd = commandArmy(this.field, this.selection);
      html = `<b>${army ? escapeHtml(armyName(this.field, army)) + ` · 移动 ${army.mp} · ${marchMode(army) === 'normal' ? army.ap && army.morale > 0 && WEAPONS[army.weapon].attack ? '可攻击' : '不可攻击' : MARCH_NAMES[marchMode(army)]}` : '行军将全军覆没'}</b><div class="tac-army-menu-actions">${cmd ? this.armyCommandButtons(cmd) : ''}${army ? '' : '<button data-ui="confirm-loss">继续行军</button>'}${this.march ? '<button data-ui="undo-march">撤销移动</button>' : ''}</div>`;
    } else if (pending && pending.type === 'army' && !toast) {
      const view = pendingView(this.state, pending);
      const notes = view.notes.filter(Boolean).map(n => `<div class="tac-cc-note">${escapeHtml(n)}</div>`).join('');
      const cmd = commandArmy(this.field, this.selection);
      const cycle = view.attackers && cmd && this.attackTargets(cmd).length > 1
        ? '<button data-ui="attack">换目标</button>' : '';
      html = `<b>${escapeHtml(view.error ?? view.title)}</b>${notes}${view.error ? `<div class="tac-cc-note tac-cc-error">${escapeHtml(view.error)}</div>` : ''}<div class="tac-cc-btns">${cycle}${pendingButtons(view)}</div><div class="tac-cc-hint">${view.attackers ? '再点目标或按 Enter 执行预览，点空地取消' : '再点一次目标或按 Enter 生效'}</div>`;
    } else {
      html = `<div class="tac-cc-note">${entityText(toast!.text)}</div>`;
    }
    card.hidden = false;
    card.innerHTML = html;
    const rect = this.svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const p = showMenu ? menu! : hexPixel(anchor!);
    const sx = (p.x - this.view.x) / this.view.w * rect.width;
    const sy = (p.y - this.view.y) / this.view.h * rect.height;
    const scale = rect.width / this.view.w;
    card.style.maxHeight = `${Math.max(0, rect.height - 16)}px`;
    const w = card.offsetWidth || 232, h = card.offsetHeight || 116;
    const rightInset = showMenu ? 80 : 8;
    const left = Math.round(Math.max(8, Math.min(showMenu ? sx + 12 : sx - w / 2, Math.max(8, rect.width - w - rightInset))));
    const offset = showMenu ? 12 : HEX_SIZE * scale + 10;
    let top = Math.round(sy + offset);
    if (top + h > rect.height - 8) top = Math.round(sy - offset - h);
    card.style.left = `${left}px`; card.style.top = `${Math.max(8, Math.min(top, rect.height - h - 8))}px`;
    this.positionBuildMenu();
  }

  /** 建造选项贴一级菜单侧边展开，按地图边界换侧并限制高度 */
  private positionBuildMenu = (): void => {
    const options = this.floatCard.querySelector<HTMLElement>('.tac-build-options:not([hidden])');
    const trigger = this.floatCard.querySelector<HTMLElement>('[data-ui="build-menu"]');
    if (!options || !trigger || this.floatCard.hidden) return;
    const map = this.svg.getBoundingClientRect();
    if (map.width <= 0 || map.height <= 0) return;
    const parent = this.floatCard.getBoundingClientRect();
    const button = trigger.getBoundingClientRect();
    options.style.maxHeight = `${Math.max(0, map.height - 16)}px`;
    const width = options.offsetWidth;
    const openLeft = parent.right + 6 + width > map.right - 80;
    const left = openLeft ? parent.left - width - 6 : parent.right + 6;
    options.style.left = `${Math.max(map.left + 8, left)}px`;
    options.style.top = `${Math.max(map.top + 8, Math.min(button.top, map.bottom - options.offsetHeight - 8))}px`;
    const arrow = trigger.querySelector('.tac-submenu-arrow');
    if (arrow) arrow.textContent = openLeft ? '◂' : '▸';
  };

  /** 悬停/待确认军令的覆盖层单独重绘：鼠标移动不重建地格，避免掉帧 */
  private updateOverlay(): void {
    const showAttackRange = !!this.attackRangeArmyId && this.attackRangeArmyId === this.selection.army
      && !this.selection.pending && !!commandArmy(this.field, this.selection) && this.view.w <= FAR_VIEW_WIDTH;
    this.svg.classList.toggle('is-attack-range', showAttackRange);
    if (this.overlayEl) this.overlayEl.innerHTML = renderTacticalOverlay(this.field, this.selection, this.hoverKey, showAttackRange);
  }

  /** 绘制顶栏、即时军情、页签侧栏、军令台与军情实录 */
  private render(redrawMap = true): void {
    const s = this.state, game = s.game;
    if (this.selection.army && !s.armies[this.selection.army]) this.selection.army = null;
    if (this.armyMenu?.armyId !== this.selection.army) this.armyMenu = null;
    if (this.buildMenuArmyId !== this.selection.army) this.buildMenuArmyId = null;
    this.renderTopinfo();
    const feedback = this.message ? `<span class="tac-feedback">${entityText(this.message)}</span>` : '';
    const isWarning = this.saveMessage.startsWith('未读取') || this.saveMessage.startsWith('尚未保存');
    const saveStatus = this.saveMessage && this.saveMessage !== '已自动保存' ? `<small class="tac-save-status${isWarning ? ' is-warning' : ''}">${escapeHtml(this.saveMessage)}</small>` : '';
    this.hint.innerHTML = feedback + saveStatus;
    this.root.querySelector('[data-ui="threat"]')!.setAttribute('aria-pressed', String(this.selection.threat));
    if (redrawMap) this.renderMap();
    else this.renderFloatCard();
    this.renderSidebar();
    this.renderDeck();
    this.renderLog();
    this.renderRealm();
  }

  /** 军令与技巧归属势力，驻军和物资跟随当前选中的城池。 */
  private renderTopinfo(): void {
    const s = this.state, game = s.game;
    const f = game.factions[game.playerFaction];
    const city = this.selection.city ? game.cities[this.selection.city] : undefined;
    const lord = factionLord(game, f.id);
    const lordName = lord?.name ?? f.name.replace(/军$/, '');
    const phase = game.winner ? '战役结束' : s.phase === 'player' ? '' : '敌军行动中';
    const key = `${game.playerFaction}:${lord?.id}:${city?.id ?? ''}`;
    if (this.topinfoKey !== key) {
      this.topinfoKey = key;
      this.prevCityResources = null;
      this.topinfo.innerHTML = `
      <div class="realm-identity">
        <span class="lord-portrait" role="img" aria-label="主公${escapeHtml(lordName)}" style="--lord-color:${f.color}">${lord ? avatarHTML(lord, f.color, 72, '', moodOf(lord), { art: true }) : escapeHtml(lordName.slice(0, 1))}</span>
        <div class="realm-heading">
          <span class="date-line"><span class="fac"><b>${escapeHtml(lordName)}</b></span><span class="date-badge" aria-live="polite"></span></span>
          <span class="turn-stamp"></span>
          <span class="date-line realm-orders-line"><span class="realm-chip" data-res="ap" title="行动力：内政、出征各耗 1，每月回满">${icon('helmet')}<i>令</i><b>${s.realm.ap}/${apMax(s)}</b></span><button class="realm-chip" data-ui="tech" title="技巧值：每月入 ${skillIncome(s)}，点击研发科技">${icon('swords')}<i>技</i><b>${s.realm.skill}</b></button></span>
        </div>
      </div>
      ${city ? `<div class="realm-resources" role="group" aria-label="当前据点资源">
        <div class="resource-group" role="group" aria-label="据点与驻军">
          <span class="res resource-compact" title="当前据点"><span class="sr-only">城池</span><i class="ri">${icon('city')}</i><b data-res="city">${escapeHtml(city.name)}</b></span>
          <span class="res resource-compact" title="驻军"><span class="res-label">兵力</span><i class="ri">${icon('troops')}</i><b data-res="troops"></b></span>
        </div>
        ${city.kind === 'city' ? `<div class="resource-group" role="group" aria-label="钱粮与人口">
          <span class="res resource-compact" title="金钱"><span class="res-label">金钱</span><i class="ri gold">${icon('coin')}</i><b data-res="gold"></b></span>
          <span class="res resource-compact" title="粮草"><span class="res-label">粮草</span><i class="ri food">${icon('grain')}</i><b data-res="food"></b></span>
          <span class="res resource-compact" title="人口"><span class="res-label">人口</span><i class="ri pop">${icon('pop')}</i><b data-res="pop"></b></span>
        </div>` : ''}
      </div>` : ''}`;
      this.deltas.clear();
    }
    const setText = (selector: string, text: string): void => {
      const el = this.topinfo.querySelector(selector);
      if (el && el.textContent !== text) el.textContent = text;
    };
    setText('.turn-stamp', `第${game.turnCount + 1}回合`);
    const season = SEASON[game.month - 1];
    if (this.root.dataset.season !== season) this.root.dataset.season = season;
    setText('.date-badge', phase || `${game.year}年·${season}${game.month}月`);
    setText('.realm-chip[data-res="ap"] b', `${s.realm.ap}/${apMax(s)}`);
    setText('button[data-ui="tech"] b', `${s.realm.skill}`);
    const techBtn = this.topinfo.querySelector<HTMLElement>('button[data-ui="tech"]');
    if (techBtn) techBtn.title = `技巧值：每月入 ${skillIncome(s)}，点击研发科技`;
    // 数字滚动 + 增减徽记：与上一次渲染相比的变化淡入淡出在原有徽记上，不被顶栏重绘抹掉
    if (!city) return;
    const now = { troops: city.garrison, gold: city.gold, food: city.food, pop: city.population };
    const fmts: Record<string, (n: number) => string> = { troops: fmtTroops, gold: fmtTroops, food: fmtTroops, pop: fmtPop };
    for (const k of Object.keys(now) as (keyof typeof now)[]) {
      const b = this.topinfo.querySelector<HTMLElement>(`b[data-res="${k}"]`);
      if (!b) continue;
      const cur = now[k], prev = this.prevCityResources?.[k];
      const text = fmts[k](cur);
      if (b.textContent !== text) b.textContent = text;
      if (prev === undefined || prev === cur) continue;
      countUp(b, prev, cur, fmts[k]);
      const res = b.closest<HTMLElement>('.res');
      if (res) this.deltas.show(k, res, prev, cur, fmts[k]);
    }
    this.prevCityResources = now;
  }

  // ---------- 右栏：城池、武将、情报、宝物与功业 ----------

  private renderSidebar(): void {
    this.root.querySelector<HTMLElement>('.tac-side .tabbar')!.hidden = this.tab === 'intel';
    this.root.querySelectorAll<HTMLElement>('.tabbar [data-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === this.tab);
      b.setAttribute('aria-pressed', String(b.dataset.tab === this.tab));
    });
    const game = this.state.game;
    if (this.tab === 'city') {
      renderCityDetail(this.tabbody, game, this.selection.city, 'normal', (gid) => this.openTacGen(gid), () => {}, { allowMove: false, showNeighbors: false, militaryHTML: this.selection.city ? arsenalHTML(this.state, this.selection.city) : undefined });
      const city = this.selection.city ? game.cities[this.selection.city] : null;
      if (city) this.tabbody.insertAdjacentHTML('afterbegin', `<div class="city-art">${cityScene(city, city.owner ? game.factions[city.owner].color : '#819078', 'art-inspect')}</div>`);
    } else if (this.tab === 'gens') {
      renderGensPanel(this.tabbody, game, (gid) => this.openTacGen(gid));
    } else if (this.tab === 'intel') {
      renderIntelPanel(this.tabbody, game, this.intelTab, this.rosterView, (patch) => {
        if (patch.tab) this.intelTab = patch.tab;
        if (patch.roster) Object.assign(this.rosterView, patch.roster);
        this.renderSidebar();
      }, (gid) => this.openTacGen(gid, this.intelTab === 'roster' ? rosterList(game, this.rosterView) : undefined), (cid) => this.pickCity(cid), (defId) => this.openTacTreasure(defId, Object.values(TREASURES)), 'compact');
      if (this.intelTab === 'army') this.appendArmySection();
    } else if (this.tab === 'treasures') {
      renderTreasuresPanel(this.tabbody, game, (defId) => this.openTacTreasure(defId, visibleTreasures(game)));
    } else {
      renderDeedsPanel(this.tabbody, game, new Set(this.state.claimedAwards), this.meta);
    }
  }

  /** 势力情报追加战术模式特有的「我军部队」一览 */
  private appendArmySection(): void {
    const s = this.state, game = s.game;
    const myArmies = Object.values(s.armies).filter(a => a.faction === game.playerFaction);
    this.tabbody.querySelector<HTMLElement>('.intel-content')!.insertAdjacentHTML('beforeend', `<div class="section-title">我军部队（${myArmies.length} 支）</div>${
      myArmies.length
        ? myArmies.map(a => `<div class="mycity-row ${a.id === this.selection.army ? 'me' : ''}" data-select-army="${a.id}" title="点选指挥此队"><span class="mc-name">${a.ap ? '●' : '○'} ${escapeHtml(armyName(s, a))}</span><span class="mc-num">${WEAPONS[a.weapon].icon} ${a.troops.toLocaleString()}</span><span class="mc-morale ${a.morale < 40 ? 'warn-v' : ''}">气${a.morale}</span><span class="mc-food ${a.food < 300 ? 'warn-v' : ''}">粮${a.food}</span></div>`).join('')
        : '<div class="note">尚无在外部队，从己方城池快速出征。</div>'}`);
  }

  /** 情报点城：选中并聚焦该城 */
  private pickCity(cityId: string): void {
    if (!this.finishMarch()) return;
    this.closeDeck(); this.setPanelOpen(false);
    this.selection.city = cityId; this.selection.army = null; this.selection.pending = null;
    this.selection.approach = null; this.selection.more = null;
    this.cityPeek = null; this.toast = null;
    this.focus(this.state.cityHex[cityId]);
    this.renderCitySelection();
  }

  /** 主动选城时强调城名，敌方及无主据点同步展开只读详情 */
  private renderCitySelection = (): void => {
    this.render();
    const city = this.selection.city ? this.field.game.cities[this.selection.city] : undefined;
    if (city && city.owner !== this.field.game.playerFaction) {
      this.tab = 'city';
      this.setPanelOpen(true);
    }
    this.svg.querySelector('.art-city.selected')?.classList.add('city-picked');
    const label = this.topinfo.querySelector('[data-res="city"]');
    label?.animate?.([{ backgroundColor: '#f2cc91' }, { backgroundColor: 'transparent' }], 550);
    sfx.confirm();
  };

  /** 按部队、设施、城池顺序列出射程内目标，同格只预览一次 */
  private attackTargets(a: Army): Hex[] {
    const s = this.field;
    const targets = new Map<string, Hex>();
    for (const h of [...Object.values(s.armies), ...Object.values(s.facilities), ...Object.values(s.cityHex)]) {
      if (canAttack(s, a, h)) targets.set(hexKey(h), { q: h.q, r: h.r });
    }
    return [...targets.values()];
  }

  /** 多目标先由玩家选择，单目标直接预览；选择过程不消耗行动 */
  private previewAttack(): void {
    if (!this.finishMarch()) return;
    const a = commandArmy(this.state, this.selection);
    if (!a) return;
    const targets = this.attackTargets(a);
    this.selection.more = null; this.toast = null;
    if (!targets.length) {
      const reason = !WEAPONS[a.weapon].attack ? '辎重队不能攻击' : a.morale <= 0 ? '部队溃退，无法攻击'
        : '射程内暂无可攻击目标。' + (a.mp ? '点敌军查看可接近的位置' : '移动力已用完，可待命');
      this.render();
      this.showCommandError(reason);
      return;
    }
    if (targets.length === 1) { this.selectAttackTarget(a.id, targets[0]); return; }
    this.selection.pending = null;
    this.selection.approach = null;
    this.message = '请选择攻击目标';
    this.render();
    const rows = targets.map(at => {
      const army = armyAt(this.state, at), facility = facilityAt(this.state, at);
      const city = this.state.game.cities[this.state.tiles[hexKey(at)]?.cityId ?? ''];
      const name = army ? armyName(this.state, army) : facility ? FACILITIES[facility.kind].name : city.name;
      const faction = army?.faction ?? facility?.faction ?? city?.owner;
      const detail = army ? `${WEAPONS[army.weapon].name} · 兵力 ${fmtNum(army.troops)}`
        : facility ? `耐久 ${fmtNum(facility.hp)}` : `驻军 ${fmtNum(city.garrison + city.reserve)} · 城防 ${city.defense}`;
      return `<button data-attack-target="${hexKey(at)}"><span>${escapeHtml(name)}<small>${escapeHtml(faction ? this.state.game.factions[faction].name : '无主')} · ${at.q},${at.r}</small></span><span>${detail}</span></button>`;
    }).join('');
    const dialog = this.dialog(`<h1>选择攻击目标</h1><p>${escapeHtml(armyName(this.state, a))} · 选定后预览伤亡，再确认攻击</p><div class="tac-attack-targets">${rows}</div><footer class="tac-dialog-actions"><button data-ui="close-dialog">取消</button></footer>`, 'tac-attack-dialog');
    dialog.querySelectorAll<HTMLButtonElement>('[data-attack-target]').forEach(button => {
      button.addEventListener('click', () => {
        const [q, r] = button.dataset.attackTarget!.split(',').map(Number);
        this.closeDialog();
        this.selectAttackTarget(a.id, { q, r });
      });
    });
  }

  /** 重新校验选中的目标，镜头定位后进入原有攻击确认流程 */
  private selectAttackTarget = (armyId: string, at: Hex): void => {
    const army = commandArmy(this.state, this.selection);
    if (!army || army.id !== armyId) { this.showCommandError('部队已不可行动，请重新选择'); return; }
    const command: Command = { type: 'army', armyId, action: 'attack', at };
    const error = commandError(this.state, command);
    if (error) { this.showCommandError(error); return; }
    if (this.view.w > FAR_VIEW_WIDTH) this.view.w = this.defaultViewWidth();
    this.focus(at);
    this.preview(command);
  };

  /** 刷新军令台，仅在内容变化时更新，保留敌军推进期间的菜单与焦点 */
  private renderDeck(): void {
    const s = this.field, game = s.game;
    const a = this.selection.army ? s.armies[this.selection.army] : undefined;
    const c = this.selection.city ? game.cities[this.selection.city] : undefined;
    const own = a ? a.faction === game.playerFaction : false;
    const cmd = commandArmy(s, this.selection);
    const floating = !!cmd || this.armyMenu?.armyId === this.selection.army;
    const count = cmd ? this.attackTargets(cmd).length : 0;

    // 待确认预览：与目标旁浮层共用 pendingView 的同一句文案与按钮
    const pending = this.selection.pending;
    let preview = '';
    if (pending) {
      const view = pendingView(s, pending);
      const notes = view.notes.filter(Boolean).map(escapeHtml).join(' · ');
      const cycle = count > 1 && pending.type === 'army' && (pending.action === 'attack' || pending.action === 'tactic')
        ? '<button class="mini" data-ui="attack">换目标</button>' : '';
      preview = `<div class="command-preview"><span class="command-mode">${escapeHtml(view.error ?? view.title)}${notes ? ` · ${notes}` : ''}</span>${cycle}${pendingButtons(view, true)}</div>`;
    }

    let head: string, controls: string;
    if (this.march && !a) {
      head = floating ? '<div class="command-city"><b>行军将全军覆没</b></div>' : '<div class="command-city"><b>行军将全军覆没</b><button class="mini" data-ui="undo-march">撤销移动</button><button class="mini" data-ui="confirm-loss">继续行军</button></div>';
      controls = '';
    } else if (a) {
      head = '';
      if (!own) {
        controls = '';
      } else {
        const peek = this.cityPeek && game.cities[this.cityPeek]
          ? `<button class="mini tac-peek" data-ui="peek-city">${icon('city')}改看此城 · ${escapeHtml(game.cities[this.cityPeek].name)}</button>` : '';
        controls = peek;
      }
    } else if (c) {
      const mine = c.owner === game.playerFaction;
      const ready = deployOfficers(s, c.id).length;
      const canAct = s.phase === 'player' && !game.winner;
      if (!mine || c.kind !== 'city') {
        head = `<div class="command-city"><span class="command-seal">${mine ? '令' : '察'}</span><div><b>${escapeHtml(c.name)}</b>${mine ? '' : `<small>${c.owner ? '敌境侦察' : '无主据点'} · 不可下令</small>`}</div></div>`;
        controls = `<div class="command-mode">据点驻防<small>驻军 ${c.garrison.toLocaleString()}${c.reserve > 0 ? ` + 民兵 ${c.reserve.toLocaleString()}` : ''} · 城防 ${c.defense}</small></div>${mine ? '<button data-ui="produce" class="mini">兵装仓库</button><button data-ui="deploy" class="mini">编队出征</button>' : ''}`;
      } else {
        head = '';
        const internal = (action: 'commerce' | 'agriculture' | 'defense' | 'settle' | 'search' | 'treasure' | 'conscript' | 'reserve' | 'recruit', name: string, cost: string | { resource: 'gold' | 'food'; amount: number }, ic: IconName): string => {
          const desc = typeof cost === 'string' ? cost : `${cost.resource === 'gold' ? '钱' : '粮'}${cost.amount}`;
          const shortage = typeof cost !== 'string' && c[cost.resource] < cost.amount ? cost.resource : null;
          const error = commandError(s, { type: 'internal', cityId: c.id, action })
            ?? (ready === 0 ? '本城无待命武将，已行动武将下月恢复' : null);
          // 缺资源时保留点击反馈，实际军令仍由核心校验。
          const canClick = canAct && ready > 0 && s.realm.ap > 0 && (!error || shortage);
          const hint = error ?? (shortage ? `${shortage === 'gold' ? '钱' : '粮'}不足（需${desc}）` : desc);
          const detail = s.realm.ap < 1 ? '' : `<small${shortage ? ` data-shortage="${shortage}"` : ''}>${escapeHtml(desc)}</small>`;
          return `<button data-internal="${action}" ${canClick ? '' : 'disabled'} class="cmd-card" title="${escapeHtml(hint)}">${icon(ic)}<span class="cmd-tx"><b>${name}</b>${detail}</span></button>`;
        };
        const groups: Record<DeckCat, string> = {
          personnel: [
            `<button data-ui="discoveries" class="cmd-card" title="查看已发现、尚未登用的武将">${icon('people')}<span class="cmd-tx"><b>登用</b><small>待登用</small></span></button>`,
            internal('recruit', '劝降', '俘在押则可', 'flag'),
            `<button data-ui="advisor" ${canAct ? '' : 'disabled'} class="cmd-card" title="任免本势力军师">${icon('book')}<span class="cmd-tx"><b>军师</b><small>任免</small></span></button>`,
          ].join(''),
          city: [
            internal('commerce', '兴商', { resource: 'gold', amount: DEVELOPMENT_COST }, 'market'),
            internal('agriculture', '屯田', { resource: 'gold', amount: DEVELOPMENT_COST }, 'grain'),
            internal('defense', '修城', { resource: 'gold', amount: DEVELOPMENT_COST }, 'shield'),
            internal('settle', '安民', { resource: 'food', amount: 200 }, 'people'),
          ].join(''),
          search: [
            internal('search', '搜索', '免费', 'talent'),
            internal('treasure', '寻宝', { resource: 'gold', amount: 150 }, 'treasure'),
          ].join(''),
          military: [
            `<button data-ui="produce" class="cmd-card" title="查看库存、安排督造，月末入库">${icon('swords')}<span class="cmd-tx"><b>兵装生产</b><small>${s.arsenals[c.id].order ? '生产中' : '库存 / 督造'}</small></span></button>`,
            internal('conscript', '征兵', '钱200·粮150', 'flag'),
            `<button data-ui="train" ${canAct ? '' : 'disabled'} class="cmd-card" title="钱100·粮100 · 操练提升士气">${icon('defense')}<span class="cmd-tx"><b>训练</b><small>提升士气</small></span></button>`,
            internal('reserve', c.reserve > 0 ? '遣散民兵' : '征调民兵', c.reserve > 0 ? '返乡恢复生产' : '钱150·粮150', 'people'),
            `<button data-ui="quick-deploy" ${canAct && ready ? '' : 'disabled'} class="cmd-card primary" title="按推荐武将、兵装与兵力直接出征">${icon('attack')}<span class="cmd-tx"><b>快速出征</b><small>推荐编成</small></span></button>`,
            `<button data-ui="deploy" ${canAct && ready ? '' : 'disabled'} class="cmd-card" title="选择武将、兵装与兵力">${icon('attack')}<span class="cmd-tx"><b>自定义出征</b><small>手动编成</small></span></button>`,
          ].join(''),
        };
        const tabs = DECK_CATS.map(([id, label, ic]) => `<button type="button" id="tac-cat-${id}" data-cat="${id}" aria-controls="tac-group-${id}" aria-expanded="${this.deckCat === id}" class="${this.deckCat === id ? 'active' : ''}">${icon(ic)}<span>${label}</span></button>`).join('');
        const advice = this.deckCat === 'search' ? searchAdvice(game, c) : null;
        const counsel = advice ? `<div class="search-advice">${avatarHTML(advice.advisor, game.factions[game.playerFaction].color, 30)}
          <div class="search-advice-copy"><b><span>军师献策</span>${entityText(advice.advisor.name)}</b><p>${advice.search ? '此地或有贤才，宜搜索。' : '暂未听闻贤才。'}${advice.treasure ? '不妨寻宝。' : '暂缓寻宝。'}</p></div></div>` : '';
        const panels = DECK_CATS.map(([id]) => `<section class="tac-command-sheet" id="tac-group-${id}" aria-labelledby="tac-cat-${id}"${this.deckCat === id ? '' : ' hidden'}>${id === 'search' ? counsel : ''}<div class="command-group" data-cat="${id}"${this.deckCat === id ? '' : ' hidden'}>${groups[id]}</div></section>`).join('');
        controls = `<div class="command-ops"><nav class="command-tabs" aria-label="城池军令">${tabs}</nav>${panels}${preview}</div>`;
      }
    } else {
      head = '<button class="mini tac-home" data-ui="goto">返回己城</button>';
      controls = preview;
    }
    const canEndTurn = s.phase === 'player' && !game.winner;
    const isApExhausted = canEndTurn && s.realm.ap < 1;
    const endTurnHint = isApExhausted ? '行动力已用尽，结束回合后回满' : '结束回合';
    const endturn = `<button class="endturn${isApExhausted ? ' endturn-ready' : ''}" data-ui="end" title="${endTurnHint}" aria-label="${isApExhausted ? `结束回合：${endTurnHint}` : endTurnHint}" ${canEndTurn ? '' : 'disabled'}>${icon('stamp')}<span>结束回合</span>${isApExhausted ? '<i class="endturn-notice" aria-hidden="true">!</i>' : ''}</button>`;
    this.deck.classList.toggle('has-pending', !!pending);
    this.deck.classList.toggle('has-army', !!a && own);
    this.deck.classList.toggle('has-city-nav', !a && !!c && c.owner === game.playerFaction && c.kind === 'city');
    const html = `${head}${endturn}${controls}`;
    if (html === this.deckHtml) return;
    const openSheetId = this.deck.querySelector('.tac-command-sheet:not([hidden])')?.id;
    const scrollLeft = this.deck.querySelector('.tac-cmd-row')?.scrollLeft ?? 0;
    this.deck.innerHTML = html;
    const commands = this.deck.querySelector('.tac-cmd-row');
    if (commands && scrollLeft) commands.scrollLeft = scrollLeft;
    this.deckHtml = html;
    // 数据刷新不能重播入场动画，只有实际展开或切换分类时才播放
    const openSheet = this.deck.querySelector('.tac-command-sheet:not([hidden])');
    if (openSheet && openSheet.id !== openSheetId) openSheet.classList.add('is-entering');
  }

  /** 部队军令统一在地图浮层展示，保持目标与禁用规则一致 */
  private armyCommandButtons = (a: Army): string => {
    const count = this.attackTargets(a).length;
    if (marchMode(a) !== 'normal') return `<span class="tac-cc-note">${MARCH_NAMES[marchMode(a)]} · 余 ${a.mp} · 不可主动攻击</span><button data-ui="stop">${icon('hourglass')}结束行动</button>`;
    return `<button data-ui="attack" class="cmd-card${count ? ' ready' : ''}">${icon('attack')}<b>攻击${count ? ' ' + count : ''}</b></button>
      <button data-ui="wait" class="cmd-card" title="恢复气力，本月不能再走打">${icon('hourglass')}待命</button>${this.armyActions(a)}
      ${['spear', 'halberd'].includes(a.weapon) ? `<button data-ui="fortify">${icon('camp')}固守</button>` : ''}
      <button data-more="plan" title="设置跨轮目的地">${icon('flag')}路线计划</button>${a.destination ? `<button data-ui="continue-route">${icon('flag')}继续路线</button><button data-ui="cancel-plan">${icon('hourglass')}取消路线</button>` : ''}
      <button data-ui="auto-army" title="共用 AI 军令委任一步">${icon('general')}委任</button>`;
  };

  /** 建造收进二级菜单，补给与计略保持直接可选 */
  private armyActions(a: Army): string {
    const selected = this.selection.more;
    const facilities = (Object.keys(FACILITIES) as FacilityKind[]).map(id => {
      const f = FACILITIES[id];
      const total = buildCost(this.field, a.faction, f.cost);
      const info = `修筑${f.name} · ${total}金 · 工期${f.steps}个月`;
      return `<button class="mini" data-more="build" data-fac="${id}" aria-pressed="${selected?.facility === id}" title="${info}">${icon(id)}${f.name}<small class="tac-build-duration">${f.steps}月</small></button>`;
    }).join('');
    const actions: [ArmyAction, IconName, string][] = [['march', 'flag', '1.5 倍机动 · 安全区域 · 本轮不可攻击'], ['rush', 'flag', '2 倍机动 · 气力 −20 · 士气 −10 · 本轮不可攻击'], ['transfer', 'grain', '将本队携粮送给相邻友军或粮站；送粮队与接粮部队均结束本月行动']];
    if (a.officers[2]) actions.push(
      ['fire', 'energy', '20 气力 · 点燃地格'], ['discord', 'people', '20 气力 · 降敌军士气'],
      ['disrupt', 'disrupt', '25 气力 · 移动减半禁战法'], ['rally', 'flag', '20 气力 · 友军士气 +10'],
      ['extinguish', 'water', '不耗气力 · 扑灭邻格火焰'],
    );
    const buttons = actions.map(([action, symbol, info]) => {
      const name = STRATEGY_NAMES[action];
      const block = moreBlock(this.field, a, action);
      return `<button class="mini" data-more="${action}" aria-pressed="${selected?.action === action}" aria-disabled="${!!block}" title="${escapeHtml(block ?? name + ' · ' + info)}">${icon(symbol)}${name}</button>`;
    }).join('');
    const open = this.buildMenuArmyId === a.id;
    const build = moreBlock(this.field, a, 'build') ? '' : `<div class="tac-build-menu"><button class="mini" data-ui="build-menu" aria-expanded="${open}" aria-controls="tac-build-options">${icon('camp')}建造<span class="tac-submenu-arrow" aria-hidden="true">▸</span></button><div id="tac-build-options" class="tac-build-options" ${open ? '' : 'hidden'}>${facilities}</div></div>`;
    return build + buttons;
  }

  /** 攻击预览时按 A 在普攻与战法之间切换；气力士气不足时由核心说明原因 */
  private togglePendingTactic(): void {
    const pending = this.selection.pending;
    if (!pending || pending.type !== 'army' || !pending.at || (pending.action !== 'attack' && pending.action !== 'tactic')) return;
    const next: Command = { ...pending, action: pending.action === 'attack' ? 'tactic' : 'attack' };
    const error = commandError(this.state, next);
    if (error) { this.showCommandError(error); return; }
    this.preview(next);
  }

  /** 事件栏仅展示精简后的有效军情 */
  private renderLog(): void {
    const msgs = visibleEvents(this.state.messages.slice(-120));
    const isWarning = this.saveMessage.startsWith('未读取') || this.saveMessage.startsWith('尚未保存');
    const events = this.root.querySelector<HTMLDetailsElement>('#tac-events')!;
    const summary = events.querySelector('summary')!;
    const text = isWarning ? this.saveMessage : this.message || msgs.at(-1) || '';
    this.root.querySelector('#tac-events-sum')!.innerHTML = entityText(text);
    summary.title = text;
    summary.classList.toggle('is-warning', isWarning);
    // 已写入事件记录的结果不重复展示；操作引导和存档异常留在记录区内。
    const isRecorded = !!this.message && msgs.some(message => message === this.message || message.endsWith(' · ' + this.message));
    this.hint.classList.toggle('is-recorded', isRecorded);
    this.hint.hidden = (!this.message || isRecorded) && (!this.saveMessage || this.saveMessage === '已自动保存');
    if (isWarning) events.open = true;
    if (!this.hint.hidden) this.logBody.parentElement!.scrollTop = this.logBody.parentElement!.scrollHeight;
    if (this.logDom.length === msgs.length && this.logDom.every((m, i) => msgs[i] === m)) return;
    const continuous = msgs.length >= this.logDom.length && this.logDom.every((m, i) => msgs[i] === m);
    if (this.logDom.length && continuous) {
      for (const m of msgs.slice(this.logDom.length)) this.logBody.insertAdjacentHTML('beforeend', `<div class="entry log-in">${entityText(m)}</div>`);
      this.logDom = msgs;
      this.logBody.parentElement!.scrollTop = this.logBody.parentElement!.scrollHeight;
      return;
    }
    this.logBody.innerHTML = msgs.map(m => `<div class="entry">${entityText(m)}</div>`).join('');
    this.logDom = msgs;
    this.logBody.parentElement!.scrollTop = this.logBody.parentElement!.scrollHeight;
  }

  /** 保留当前调度视图，以置灰呈现不可行动项，全部条目仍可查看 */
  private renderRealm(): void {
    const s = this.state, game = s.game, fid = game.playerFaction;
    const { cities, generals } = realmOverview(s);
    const field = Object.values(s.armies).filter(a => a.faction === fid);
    this.realmBody.querySelectorAll<HTMLElement>('[data-realm-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.realmView === this.realmView)));
    this.realmBody.querySelector<HTMLElement>('#realm-city-panel')!.hidden = this.realmView !== 'cities';
    this.realmBody.querySelector<HTMLElement>('#realm-gen-panel')!.hidden = this.realmView !== 'generals';
    this.realmBody.querySelector('#realm-city-list')!.innerHTML = cities.length ? cities.map(({ city, ready, total, status, isReady }) => {
      const marker = settlementMarker(city);
      const tier = city.kind === 'city' ? tierOfCity(city).id : null;
      const thumbnail = tier && cityArt(tier, city.id);
      const rank = tier ? `${CITY_RANK[tier]}级` : marker.label;
      const symbol = `<svg class="realm-city-icon" viewBox="-18 -18 36 36" aria-hidden="true" focusable="false">${settlementMarkerArt(marker, 'currentColor', 'none')}</svg>`;
      return `<button class="realm-row${isReady ? '' : ' is-unavailable'}${city.id === this.selection.city ? ' active' : ''}" data-realm-city="${city.id}" aria-pressed="${city.id === this.selection.city}" aria-label="${escapeHtml(city.name)}，${marker.label}${tier ? rank : ''}，${status}，待命 ${ready}/${total} 将，兵 ${fmtTroops(city.garrison)}" title="${marker.label} · ${status} · 待命 ${ready}/${total} 将${city.kind !== 'city' ? ' · 仅出征' : ''}；点击定位城池">
        <span class="realm-city-name${city.name.length > 2 ? ' long-name' : ''}">
          ${thumbnail ? `<img data-city-thumbnail src="${thumbnail.src}" alt="">` : ''}${symbol}
          <b>${escapeHtml(city.name)}</b><span class="realm-rank">${rank}</span>
          <small class="realm-city-count">${ready}/${total}</small>
        </span>
        <small class="realm-garrison">${icon('troops')}${fmtTroops(city.garrison)}</small>
      </button>`;
    }).join('')
      : '<p class="realm-empty">暂无城池，可指挥部队夺城。</p>';
    this.realmBody.querySelector('#realm-gen-list')!.innerHTML = generals.length ? generals.map(({ general, armyId, cityId, hasActed, status, location }) =>
      `<button class="realm-row${hasActed ? ' is-acted' : ''}${armyId && armyId === this.selection.army ? ' active' : ''}" data-realm-gen="${general.id}" aria-label="${escapeHtml(general.name)}，${status}，${escapeHtml(location)}" title="${status} · ${armyId ? '定位并指挥所属部队' : cityId ? '定位所在城池' : '查看武将'}"><span class="realm-general-name"><span aria-hidden="true">${avatarHTML(general, game.factions[fid]?.color ?? null, 18, '', undefined, { year: game.year })}</span><b>${escapeHtml(general.name)}</b></span><small>${escapeHtml(location)}</small></button>`).join('')
      : '<p class="realm-empty">麾下暂无可列出的武将。</p>';
    this.realmBody.querySelector<HTMLElement>('#realm-army-panel')!.hidden = this.realmView !== 'armies';
    this.realmBody.querySelector('#realm-army-list')!.innerHTML = field.length ? field.map(a =>
      `<button class="realm-row${a.ap ? '' : ' is-unavailable'}${a.id === this.selection.army ? ' active' : ''}" data-select-army="${a.id}" aria-pressed="${a.id === this.selection.army}"><b>${escapeHtml(armyName(s, a))}</b><small>${fmtTroops(a.troops)}</small></button>`).join('')
      : '<p class="realm-empty">暂无在外部队，可从城池出征。</p>';
  }

  /** 打开我方资源明细，按当前战局汇总 */
  private resourcesDialog = (): void => {
    const s = this.state, game = s.game, fid = game.playerFaction;
    const mine = factionCities(game, fid);
    const sum = (fn: (c: (typeof mine)[number]) => number): number => mine.reduce((t, c) => t + fn(c), 0);
    const field = Object.values(s.armies).filter(a => a.faction === fid);
    const rows: [string, string][] = [
      ['金钱', fmtTroops(sum(c => c.gold))], ['粮草', fmtTroops(sum(c => c.food))], ['人口', fmtPop(sum(c => c.population))],
      ['城中兵力', fmtTroops(sum(c => c.garrison))], ['野战部队', `${field.length} 队 · ${fmtTroops(field.reduce((n, a) => n + a.troops, 0))}`],
      ['技巧值', `${s.realm.skill}（月入 ${skillIncome(s)}）`],
      ['已研科技', s.realm.techs.length ? s.realm.techs.map(id => TECHS[id].name).join('、') : '无'],
    ];
    this.dialog(`<h1>${icon('coin')}资源总览</h1><dl class="realm-res">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl><footer class="tac-dialog-actions"><button class="tac-primary" data-ui="tech">研发科技</button></footer>`, 'tac-resources-dialog');
  };

  /** 科技树按分支分行，每支三阶顺次展开 */
  private techDialog(): void {
    const s = this.state;
    const total = Object.values(TECHS).length;
    const tierName = ['一阶', '二阶', '三阶'];

    const branches = TECH_BRANCHES.map(([branch, label]) => {
      const branchTechs = Object.values(TECHS).filter(t => t.branch === branch).sort((a, b) => a.tier - b.tier);
      const doneCount = branchTechs.filter(t => s.realm.techs.includes(t.id)).length;
      const nodes = branchTechs.map(t => {
        const done = s.realm.techs.includes(t.id);
        const reason = done ? null : researchError(s, t.id);
        const locked = t.requires && !s.realm.techs.includes(t.requires);
        const state = done ? 'done' : locked ? 'locked' : reason ? 'insufficient' : 'ready';
        const status = { done: '✓ 已研', locked: '未解锁', insufficient: '技巧不足', ready: '研发' }[state];
        const action = state === 'ready'
          ? `<button data-tech="${t.id}" aria-label="研发${escapeHtml(t.name)}">${status}</button>`
          : `<span class="tech-state">${status}</span>`;
        return `<article class="tech-node tech-${state}" title="${escapeHtml(reason ?? status)}">
          <div class="tech-node-top"><span class="tech-tier">${tierName[t.tier - 1]}</span><b class="tech-name">${escapeHtml(t.name)}</b><span class="tech-cost">${t.cost} 技巧</span>${action}</div>
          <p class="tech-desc">${escapeHtml(t.desc)}${state === 'locked' && t.requires ? `<span class="tech-require">需${TECHS[t.requires].name}</span>` : ''}</p>
        </article>`;
      }).join('');
      return `<section class="tech-branch tech-branch-${branch}">
        <header class="tech-branch-head"><span class="tech-branch-name"><b>${escapeHtml(label)}</b><small>${doneCount}/${branchTechs.length}</small></span></header>
        <div class="tech-branch-nodes">${nodes}</div>
      </section>`;
    }).join('');

    this.dialog(`<header class="tech-header">
      <div class="tech-heading"><h1>${icon('book')}科技树</h1><p class="tac-muted" title="每座己城 3 点，军师智力每 20 加 1，研发太学再加 3">每月技巧 +${skillIncome(s)}</p></div>
      <div class="tech-skill-badge"><small>可用技巧</small><b>${s.realm.skill}</b><em>已研 ${s.realm.techs.length}/${total}</em></div>
    </header>
    <div class="tech-tree">
      <div class="tech-columns"><span>路线</span>${tierName.map(name => `<span>${name}</span>`).join('')}</div>
      ${branches}
    </div>`, 'tech-dialog');
  }

  /** 提交研发命令后原地刷新科技树 */
  private research(id: TechId): void {
    this.commit({ type: 'research', tech: id });
  }

  /** 待确认：结果贴在目标上——浮层与底栏共用 pendingView 的同一句文案；确认前仍由核心重新校验 */
  private preview(command: Command): void {
    if (!this.finishMarch()) return;
    this.selection.pending = command; this.pendingRevision = this.state.revision;
    this.selection.approach = null; this.selection.more = null; this.toast = null;
    const view = pendingView(this.state, command);
    this.message = view.error ? '' : view.title;
    this.render();
  }

  /** 非法点击在目标格旁说明原因，远景没有目标卡时改用弹窗。 */
  private reject(h: Hex, text: string): void {
    if (this.view.w > FAR_VIEW_WIDTH) { this.showCommandError(text); return; }
    this.toast = { at: h, text };
    this.message = '';
    this.render();
  }

  /** 绿格直接预选落点，其他军令沿用目标确认 */
  private selectHex(h: Hex, pointer?: MouseEvent): void {
    this.closeDeck();
    this.closeRail();
    this.setPanelOpen(false);
    if (this.march && hexKey(h) === hexKey(this.march.path[0])) { this.undoMarch(); return; }
    if (this.march && this.selection.army && !this.field.armies[this.selection.army]) { this.undoMarch(); return; }
    if (this.view.w > FAR_VIEW_WIDTH && !this.finishMarch()) return;
    const s = this.field;
    const other = armyAt(s, h), cityId = s.tiles[hexKey(h)]?.cityId;
    const cmd = commandArmy(s, this.selection);
    // 远观不下命令：点选即收近到能看清六角的距离，并进入指挥或情报
    if (this.view.w > FAR_VIEW_WIDTH) {
      this.view.w = this.defaultViewWidth(); this.focus(h);
      if (cmd && this.selection.more?.action === 'plan') { this.render(); this.selectHex(h, pointer); return; }
      this.selection.pending = null; this.selection.more = null; this.selection.approach = null;
      if (other && cmd && other.faction !== cmd.faction) {
        this.render(); this.selectHex(h, pointer); return;
      }
      if (other) {
        this.selectArmy(other.id);
      } else if (cityId) { this.selection.city = cityId; this.selection.army = null; this.renderCitySelection(); return; }
      this.render();
      if (other && other.faction !== s.game.playerFaction) this.openArmyDetail(other.id);
      return;
    }
    // 与待确认军令同格时第二次点击直接执行，省去去侧栏找确认按钮
    const pending = this.selection.pending;
    if (pending?.type === 'army' && pending.at && hexKey(pending.at) === hexKey(h)) { this.commit(pending, this.pendingRevision); return; }
    if (cmd) {
      // 计略与工事选目标：只接受这条命令的合法格，非法点击只说明原因
      if (this.selection.more) {
        const command: Command = { type: 'army', armyId: cmd.id, action: this.selection.more.action, at: h, facility: this.selection.more.facility };
        const error = commandError(s, command);
        if (!error) { this.preview(command); return; }
        this.reject(h, error); return;
      }
      if (other && other.faction === cmd.faction) { this.selectArmy(other.id); this.render(); return; }
      if (other) {
        // 敌军：射程内直接进攻击确认；打不到就亮出走近格，不先生成一条会失败的军令
        if (canAttack(s, cmd, h, false)) { this.preview({ type: 'army', armyId: cmd.id, action: 'attack', at: h }); return; }
        this.selection.pending = null;
        this.selection.approach = h;
        this.reject(h, attackHint(s, cmd, h));
        return;
      }
      if (cityId) {
        // 点城不再抢走部队：能入驻/占领进确认，打得了就进攻击确认，否则说明原因、部队仍选中
        const hint = enterHint(s, cmd, h);
        this.cityPeek = cityId;
        if (hint.ok) this.preview({ type: 'army', armyId: cmd.id, action: 'enter', at: h });
        else if (canAttack(s, cmd, h, false)) this.preview({ type: 'army', armyId: cmd.id, action: 'attack', at: h });
        else { this.selection.pending = null; this.reject(h, hint.text); }
        return;
      }
      const fac = facilityAt(s, h);
      if (fac && fac.faction !== cmd.faction && canAttack(s, cmd, h, false)) { this.preview({ type: 'army', armyId: cmd.id, action: 'attack', at: h }); return; }
      if (pending?.type === 'army' && (pending.action === 'attack' || pending.action === 'tactic')) {
        this.cancelPending();
        return;
      }
      // 空地：绿格即移动，否则说明原因
      const hint = moveHint(s, cmd, h);
      if (hint.ok && marchMode(cmd) !== 'normal') this.preview({ type: 'army', armyId: cmd.id, action: 'move', at: h });
      else if (hint.ok) this.stageMarch(cmd, h, [hint.text, hint.note].filter(Boolean).join(' · '), pointer);
      else { this.selection.pending = null; this.selection.approach = null; this.reject(h, hint.text); }
      return;
    }
    // 浏览态：点军队看情报、点城看经营；点空地仅收起浮层，保留当前上下文
    this.selection.pending = null; this.selection.more = null; this.selection.approach = null;
    this.cityPeek = null;
    if (other) {
      this.selectArmy(other.id);
      this.render();
      if (other.faction !== s.game.playerFaction) this.openArmyDetail(other.id);
      return;
    }
    if (cityId) { this.selection.city = cityId; this.selection.army = null; this.toast = null; this.renderCitySelection(); return; }
    const f = facilityAt(s, h);
    this.toast = null;
    this.message = f ? `${FACILITIES[f.kind].name} · 耐久 ${f.hp} · 库粮 ${f.food}` : '';
    this.render();
  }

  /** 查看部队资料，复用原生弹窗；关闭后保留地图选中与指挥状态 */
  private openArmyDetail(id: string): void {
    const a = this.field.armies[id];
    if (!a) return;
    if (a.faction !== this.field.game.playerFaction && a.officers.length) {
      this.openTacGenDialog(a.officers[0], a.officers.length > 1 ? a.officers.map(gid => this.field.game.generals[gid]) : undefined);
      return;
    }
    this.dialog(renderArmyDetail(this.field, a), 'tac-army-dialog art-profile-dialog');
  }

  /** 访客事务复用军令副本、校验与自动存档，不额外消耗政令行动力 */
  private openVisitors(): void {
    if (!this.finishMarch()) return;
    openEncounterDialog({ root: this.root, game: () => this.state.game,
      canAct: () => this.state.phase === 'player',
      begin: (v, actorId) => {
        const command: Command = { type: 'encounter', cityId: v.cityId, actorId };
        const r = applyCommand(this.state, command);
        if (r.ok) this.acceptCommand(command, r);
        return { ok: r.ok, msg: r.message };
      },
      choose: (v, service) => {
        const command: Command = { type: 'encounter', cityId: v.cityId, personId: v.id, arrival: v.arrival, service };
        const r = applyCommand(this.state, command);
        if (r.ok) this.acceptCommand(command, r);
        return { ok: r.ok, msg: r.message };
      },
      locate: cityId => { this.pickCity(cityId); },
    });
  }

  /** 可访问模态框，浏览器原生对话框负责焦点约束 */
  private dialog(content: string, className = ''): HTMLDialogElement {
    const dialog = this.root.querySelector<HTMLDialogElement>('.tac-dialog')!;
    dialog.className = `tac-dialog ${className}`.trim();
    dialog.innerHTML = `<button class="tac-dialog-close" data-ui="close-dialog" aria-label="关闭">×</button>${content}`;
    // 普通标题和科技树共用吸顶栏，人物和部队保留独立的图文题头
    const heading = dialog.querySelector(':scope > h1, :scope > .tech-header');
    if (heading) {
      const header = document.createElement('div');
      header.className = 'tac-dialog-header';
      header.append(heading, dialog.querySelector('.tac-dialog-close')!);
      dialog.prepend(header);
    }
    dialog.setAttribute('aria-label', dialog.querySelector('h1')?.textContent ?? '详情');
    openDialog(dialog);
    dialog.scrollTop = 0;
    return dialog;
  }

  /** 暂缓登用的贤才保留在存档内，城池失守或已被他人招募后不可登用 */
  private openDiscoveries = (): void => {
    const game = this.state.game;
    const candidates = Object.values(game.generals).filter(g => !g.dead && !g.captive && g.faction === null && hasDebuted(game, g) && g.discovery?.factionId === game.playerFaction && game.cities[g.discovery.cityId]?.owner === game.playerFaction);
    const dialog = this.dialog(`<h1>登用</h1><div class="discovery-list">${candidates.map(g => {
      const item = discoveryHighlight(g, game);
      return `<article class="discovery-candidate">
        <div class="discovery-candidate-portrait">${portraitSVG(g, { art: true, year: game.year })}</div>
        <div class="discovery-candidate-info">
          <header><h2>${entityText(g.name)}${courtesyNameHTML(g)}</h2><span class="discovery-candidate-city">${entityText(game.cities[g.discovery!.cityId].name)}</span></header>
          <dl class="discovery-candidate-stats">${[['统率', g.lead], ['武力', g.war], ['智力', g.int], ['政治', g.pol], ['魅力', g.charm]].map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
          ${aptitudeHTML(g)}
          <p class="discovery-candidate-detail">${entityText(item.detail)}</p>
          <div class="tac-dialog-actions"><button class="tac-primary" data-enlist="${escapeHtml(g.id)}" ${this.state.phase === 'player' && !game.winner && g.discovery!.enlistAttemptMonth !== game.year * 12 + game.month ? '' : 'disabled'}>${g.discovery!.enlistAttemptMonth === game.year * 12 + game.month ? '下月再访' : '登用'}</button></div>
        </div>
      </article>`;
    }).join('') || '<p>暂无待登用的贤才，可先搜索。</p>'}</div>`, 'discovery-dialog');
    dialog.querySelectorAll<HTMLButtonElement>('[data-enlist]').forEach(button => button.addEventListener('click', () => {
      if (button.disabled) return;
      const g = this.state.game.generals[button.dataset.enlist!];
      if (!g?.discovery) return;
      this.closeDialog();
      this.commit({ type: 'internal', action: 'enlist', cityId: g.discovery.cityId, generalId: g.id });
    }));
  };

  /** 武将详情：肖像、身份资料、兵种适性、生平、五维能力、本命特技与佩宝（战术模式只读查阅） */
  private openTacGen(gid: string, roster?: readonly General[]): void {
    const g = this.state.game.generals[gid];
    if (!g) return;
    // 详情大肖像用原画：先预取预解码、就绪后再开弹窗，避免程序肖像先闪一帧再跳成原画
    if (portraitArtPending(g.id)) {
      void preloadPortraitArt(g.id).then(() => this.openTacGenDialog(gid, roster));
      return;
    }
    this.openTacGenDialog(gid, roster);
  }

  private openTacGenDialog(gid: string, roster?: readonly General[], existing?: HTMLDialogElement): void {
    const game = this.state.game, g = game.generals[gid];
    if (!g) return;
    const e = effStats(game, g);
    const fac = g.faction ? game.factions[g.faction] : null;
    const tr = equippedTreasure(game, g);
    const pending = !hasDebuted(game, g);
    const deployed = Object.values(this.state.armies).some(army => army.officers.includes(g.id));
    const searchCity = game.cities[g.birthCityId]?.name ?? '未知';
    const loc = g.dead ? '阵亡' : g.captive ? `囚于${g.cityId ? game.cities[g.cityId].name : '?'}` : pending ? `${debutDateText(g)}登场 · ${searchCity}` : g.faction === null ? `在野 · ${searchCity}` : deployed ? '随军出征' : g.cityId ? `驻${game.cities[g.cityId].name}` : '无驻地';
    const isAdvisor = !!g.faction && factionAdvisor(game, g.faction)?.id === g.id;
    const isLord = isFactionLord(game, g);
    const serving = !g.dead && !g.captive && !pending && !!g.faction;
    // 早期存档中的在野武将可能已被月结误授官职。
    const officer = g.faction ? g : { ...g, rank: 'common' as const };
    const affiliation = !pending && fac ? `${fac.name}｜${loc}` : loc;
    const skills = g.skills.map(id => SKILLS[id]).filter(Boolean).map(sk => `<div class="art-general-skill">${skillBadge(sk.id)}<p>${escapeHtml(sk.desc)}</p></div>`).join('');
    const axes = [
      { label: '统率', value: e.lead, base: g.lead },
      { label: '武力', value: e.war, base: g.war },
      { label: '智力', value: e.int, base: g.int },
      { label: '政治', value: e.pol, base: g.pol },
      { label: '魅力', value: g.charm, base: g.charm },
    ];
    const hasBonus = axes.some(ax => ax.value > ax.base);
    const enemy = Object.values(this.field.armies).find(a => a.faction !== game.playerFaction && a.officers.includes(g.id));
    const profile = `<div class="art-general-profile">
    <aside class="art-general-portrait">
      <div class="art-general-portrait-frame">${avatarHTML(g, fac?.color ?? null, 120, '', moodOf(g), { art: true })}</div>
      ${bioHTML(g, game)}
    </aside>
    <div class="art-general-record">
      <div class="art-general-identity">
        <div class="art-general-name-row">
          <h1>${entityText(g.name)}${courtesyNameHTML(g)}</h1>
          <span class="art-general-kicker">${escapeHtml(affiliation)}</span>
        </div>
        <div class="art-general-tags">${enemy ? `<span class="art-general-role">敌方</span>${WEAPONS[enemy.weapon].name} · ${WEAPONS[enemy.weapon].tactic}` : `${isLord ? '' : rankBadge(officer.rank)}${isLord ? '<span class="art-general-role">主公</span>' : isAdvisor ? '<span class="art-general-role">军师</span>' : ''}<button class="rank-link" type="button">晋升路径 ›</button>`}</div>
      </div>
      <header class="art-general-heading"><dl class="art-general-facts">
          ${enemy ? `<div><dt>兵力</dt><dd>${enemy.troops.toLocaleString()}</dd></div>
          <div><dt>士气</dt><dd>${enemy.morale}</dd></div>
          <div><dt>气力</dt><dd>${enemy.energy}</dd></div>
          <div><dt>移动力</dt><dd>${enemy.ap ? enemy.mp : '已行动'}</dd></div>` : `
          <div><dt>忠诚</dt><dd>${serving && !isLord ? Math.max(0, g.loyalty) : '—'}</dd></div>
          <div><dt>功勋</dt><dd>${g.merit}</dd></div>
          <div><dt title="指挥上限">指挥</dt><dd>${commandCapOf(officer).toLocaleString('zh-CN')}<small>兵</small></dd></div>
          <div><dt title="官职月俸">月俸</dt><dd>${RANKS[officer.rank]?.salary ?? 0}<small>金</small></dd></div>`}
        </dl></header>
      ${aptitudeHTML(g)}
      <section class="art-general-ability" aria-label="五维能力">
        <div class="art-general-ability-body"><figure class="art-general-radar">${radarSVG({ axes })}${hasBonus ? '<figcaption><span>实线 · 实际</span><span>虚线 · 基础</span></figcaption>' : ''}</figure>
        <div class="art-general-stats">${axes.map(ax => `<div class="art-general-stat"><span>${ax.label}</span><b>${ax.value}${ax.value > ax.base ? `<em class="bonus">+${ax.value - ax.base}</em>` : ''}</b><span class="art-general-stat-track" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, ax.value))}%"></i></span></div>`).join('')}</div></div>
      </section>
      <section class="art-general-skills" aria-label="本命特技">${skills || '<p class="tac-muted">暂无本命特技</p>'}</section>
      ${tr ? `<section class="art-general-treasure" aria-label="佩戴宝物">${icon('treasure')}<div><span>佩戴宝物</span><b>${escapeHtml(tr.name)}</b><p>${escapeHtml(tr.desc)}</p></div></section>` : ''}
    </div></div>`;
    const dialog = existing ?? this.dialog(profile, 'art-general-dialog art-profile-dialog');
    dialog.classList.toggle('tac-army-dialog', !!enemy);
    if (existing) {
      dialog.querySelector('.art-general-profile')!.outerHTML = profile;
      dialog.setAttribute('aria-label', dialog.querySelector('h1')!.textContent!);
    } else if (roster) {
      mountRosterNames(dialog, roster, gid, id => this.openTacGenDialog(id, undefined, dialog));
    }
    dialog.querySelector('.rank-link')?.addEventListener('click', () => {
      openRankPath(this.root, this.state, officer, serving, rankId => {
        if (!this.commit({ type: 'promote', generalId: gid, rankId })) return;
        this.openTacGenDialog(gid, undefined, dialog);
        dialog.querySelector<HTMLElement>('.rank-link')?.focus();
      });
    });
    if (!pending && fac) {
      dialog.querySelector<HTMLElement>('.art-general-profile')?.style.setProperty('--general-faction', fac.color);
    }
    this.fitGeneralProfile();
  }

  /** 旋转屏幕或打开长列传、佩宝档案时，仅缩放超出安全区的内容，保留关闭按钮的触控尺寸 */
  private fitGeneralProfile = (): void => {
    const dialog = this.root.querySelector<HTMLDialogElement>('.art-general-dialog[open]');
    const profile = dialog?.querySelector<HTMLElement>('.art-general-profile');
    if (!dialog || !profile) return;
    profile.style.removeProperty('zoom');
    // 缩放会改变网格列宽和雷达图高度，按重排后的尺寸校正并预留像素取整余量
    let scale = 1;
    for (let pass = 0; pass < 2; pass++) {
      const height = profile.getBoundingClientRect().height;
      if (!dialog.clientHeight || height <= dialog.clientHeight + 0.5) break;
      scale *= (dialog.clientHeight - 8) / height;
      profile.style.zoom = String(scale);
    }
  };

  /** 佩宝 chooser：府库宝物指定武将佩戴，直接结算并提升版本 */
  private equipPicker(defId: string): void {
    const game = this.state.game, def = TREASURES[defId];
    if (!def) return;
    const cands = factionGenerals(game, game.playerFaction).filter((g) => !g.captive && !g.dead);
    if (!cands.length) { this.showCommandError('麾下无可佩戴的武将'); return; }
    const d = this.dialog(`<h1>将「${def.name}」佩给谁</h1><p>${entityText(def.desc)} · ${entityText(def.lore)}</p><div class="tac-slot-list">${cands.map((g) => {
      const e = effStats(game, g);
      const cur = equippedTreasure(game, g);
      return `<button data-equip-gid="${g.id}">${g.name} · 统${e.lead} 武${e.war} 智${e.int}${cur ? ` · 现佩 ${cur.name}` : ''}</button>`;
    }).join('')}</div>`);
    d.querySelectorAll<HTMLButtonElement>('[data-equip-gid]').forEach((b) => b.addEventListener('click', () => {
      const r = actEquip(game, b.dataset.equipGid!, defId);
      if (!r.ok) { this.showCommandError(r.msg); return; }
      this.message = r.msg; this.state.revision++; this.save(); this.closeDialog(); this.render();
    }));
  }

  /** 宝物详情档案：左栏名录 + 右栏详情（效果/所属/来历典故）；佩宝卸下在此办理 */
  private openTacTreasure(defId: string, list: readonly TreasureDef[], existing?: HTMLDialogElement): void {
    const game = this.state.game;
    const def = TREASURES[defId];
    if (!def) return;
    const st = treasureStatus(game, defId);
    const mine = st.kind === 'stash' ? st.factionId === game.playerFaction : st.kind === 'held' && game.generals[st.generalId]?.faction === game.playerFaction;
    const content = treasureDetailHTML(game, def, { canManage: mine });
    const dialog = existing ?? this.dialog(content, 'art-treasure-dialog art-profile-dialog roster-detail');
    if (existing) {
      // 保留名录的滚动位置和键盘焦点
      dialog.querySelector('.treasure-detail')!.outerHTML = content;
      dialog.setAttribute('aria-label', def.name);
    } else {
      mountTreasureNames(dialog, list, defId, (id) => this.openTacTreasure(id, list, dialog));
    }
    bindTreasureArt(dialog);
    dialog.querySelector<HTMLButtonElement>('[data-td="equip"]')?.addEventListener('click', () => {
      this.closeDialog();
      this.equipPicker(defId);
    });
    dialog.querySelector<HTMLButtonElement>('[data-td="unequip"]')?.addEventListener('click', () => {
      const r = actUnequip(game, (st as { generalId: string }).generalId);
      if (!r.ok) { this.showCommandError(r.msg); return; }
      this.message = r.msg; this.state.revision++; this.save(); this.closeDialog(); this.render();
    });
  }

  /** 操练只提升统一驻军士气，兵种在出征时按兵装选择 */
  private trainDialog = (): void => {
    if (!this.selection.city) return;
    const d = this.dialog(`<h1>训练</h1><p>每次钱100、粮100，至少1000驻军。操练提升士气，上限100。兵种由出征时选择的库存兵装决定。</p><button data-drill>操练驻军 · 士气 ${this.state.game.cities[this.selection.city].morale}/100</button>`);
    d.querySelector('[data-drill]')!.addEventListener('click', () => {
      this.closeDialog();
      this.commit({ type: 'internal', cityId: this.selection.city!, action: 'drill' });
    });
  };

  /** 查看库存并安排一批生产，实时预览产能、费用及军令受阻原因 */
  private productionDialog = (): void => {
    const cityId = this.selection.city;
    if (!cityId) return;
    const s = this.state, c = s.game.cities[cityId];
    const officers = productionOfficers(s, cityId);
    const dialog = this.dialog(`<h1><span class="production-city">${escapeHtml(c.name)}</span>兵装生产</h1>
      <form id="tac-production-form"><div class="production-layout">${arsenalHTML(s, cityId, true)}
      <section class="production-controls" aria-label="安排督造">
        <div class="production-section-heading"><h2>督造武将</h2><span>点选 · 可上下滑动</span></div>
        <div class="production-officers" role="group" aria-label="选择督造武将">${officers.length ? officers.map(g => `<button type="button" data-production-officer="${g.id}" aria-pressed="false"><span>${escapeHtml(g.name)}</span><small>政 ${effStats(s.game, g).pol}</small><i aria-hidden="true">✓</i></button>`).join('') : '<p>暂无待命武将，下月再来安排督造</p>'}</div>
        <div class="production-section-heading production-quantity-heading"><h2>生产数量</h2><span data-production-batch></span></div>
        <div class="production-stepper"><button type="button" data-production-step="-1" aria-label="减少一批">${icon('minus')}</button><output data-production-amount aria-live="polite"></output><button type="button" data-production-step="1" aria-label="增加一批">${icon('plus')}</button></div>
        <div class="production-presets"><button type="button" data-fill-equipment>补足一队</button><button type="button" data-full-production>本月满产</button><span data-production-capacity></span></div>
        <p class="production-consumption">月末入库 · 消耗 1 军令及武将本月行动</p>
      </section></div>
      <footer class="production-footer"><div><div data-production-preview aria-live="polite"></div><p class="tac-form-error" role="alert"></p></div><button type="submit" class="tac-primary">确认生产</button></footer></form>`, 'tac-production-dialog');
    const form = dialog.querySelector<HTMLFormElement>('form')!;
    let weapon: Equipment = c.kind === 'port' ? 'ship' : 'spear';
    let generalId = officers[0]?.id ?? '';
    let amount = Math.min(3000, productionCapacity(s, cityId, generalId, weapon));
    /** 当前点选状态构造生产军令，实际提交仍由核心校验 */
    const order = (): Extract<Command, { type: 'produce' }> => ({ type: 'produce', cityId, generalId, weapon, amount });
    /** 同步选中态、整批步进边界与费用；保留焦点和名册滚动位置 */
    const update = (): void => {
      const cmd = order(), def = EQUIPMENT[weapon];
      const cap = productionCapacity(s, cityId, generalId, weapon);
      const cost = amount > 0 ? productionCost(s, c.owner!, weapon, amount) : null;
      form.querySelector('[data-production-amount]')!.innerHTML = `<strong>${amount.toLocaleString()}</strong><span>${def.unit} ${def.name}</span>`;
      form.querySelector('[data-production-batch]')!.textContent = `每批 ${def.batch.toLocaleString()} ${def.unit}`;
      form.querySelector('[data-production-capacity]')!.textContent = `上限 ${cap.toLocaleString()} ${def.unit}`;
      form.querySelector('[data-production-preview]')!.innerHTML = `<strong>${cost === null ? '请选择数量' : `费用 ${cost.toLocaleString()} 金`}</strong><span>现有 ${c.gold.toLocaleString()} 金</span>`;
      for (const button of form.querySelectorAll<HTMLButtonElement>('[data-production-weapon]')) button.setAttribute('aria-pressed', String(button.dataset.productionWeapon === weapon));
      for (const button of form.querySelectorAll<HTMLButtonElement>('[data-production-officer]')) button.setAttribute('aria-pressed', String(button.dataset.productionOfficer === generalId));
      form.querySelector<HTMLButtonElement>('[data-production-step="-1"]')!.disabled = amount <= def.batch;
      form.querySelector<HTMLButtonElement>('[data-production-step="1"]')!.disabled = amount >= cap;
      const error = commandError(this.state, cmd);
      form.querySelector('.tac-form-error')!.textContent = error ?? '';
      form.querySelector<HTMLButtonElement>('[type="submit"]')!.disabled = !!error;
    };
    for (const button of form.querySelectorAll<HTMLButtonElement>('[data-production-weapon]')) button.addEventListener('click', () => {
      weapon = button.dataset.productionWeapon as Equipment;
      amount = Math.min(EQUIPMENT[weapon].batch === 1 ? 1 : 3000, productionCapacity(s, cityId, generalId, weapon));
      update();
    });
    for (const button of form.querySelectorAll<HTMLButtonElement>('[data-production-officer]')) button.addEventListener('click', () => {
      generalId = button.dataset.productionOfficer!;
      amount = Math.min(amount || EQUIPMENT[weapon].batch, productionCapacity(s, cityId, generalId, weapon));
      update();
    });
    for (const button of form.querySelectorAll<HTMLButtonElement>('[data-production-step]')) button.addEventListener('click', () => {
      const def = EQUIPMENT[weapon], cap = productionCapacity(s, cityId, generalId, weapon);
      amount = Math.min(cap, Math.max(def.batch, amount + Number(button.dataset.productionStep) * def.batch));
      update();
    });
    form.querySelector('[data-fill-equipment]')!.addEventListener('click', () => {
      const def = EQUIPMENT[weapon];
      const needed = Math.max(0, (def.batch === 1 ? 1 : 3000) - s.arsenals[cityId].stock[weapon]);
      amount = Math.min(productionCapacity(s, cityId, generalId, weapon), Math.ceil(needed / def.batch) * def.batch);
      update();
      if (!needed) form.querySelector('.tac-form-error')!.textContent = '库存已足够装备一队，无需补产';
    });
    form.querySelector('[data-full-production]')!.addEventListener('click', () => { amount = productionCapacity(s, cityId, generalId, weapon); update(); });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const cmd = order(), error = commandError(this.state, cmd);
      if (error) { dialog.querySelector('.tac-form-error')!.textContent = error; return; }
      this.closeDialog(); this.commit(cmd);
    });
    update();
  };

  /** 出征表单使用现存兵源、真实官职和三席 */
  private deployDialog(): void {
    const cityId = this.selection.city;
    if (!cityId || this.state.phase !== 'player') return;
    const s = this.state, city = s.game.cities[cityId], officers = deployOfficers(s, cityId), suggested = suggestDeployment(s, cityId);
    const options = officers.map(g => `<option value="${g.id}">${escapeHtml(g.name)}</option>`).join('');
    const dialog = this.dialog(`<h1>${escapeHtml(city.name)} · 编队出征</h1><form id="tac-deploy-form"><label class="tac-field">主将<select name="leader" required>${options}</select></label><label class="tac-field">副将<select name="deputy"><option value="">不配置</option>${options}</select></label><label class="tac-field">军师<select name="advisor"><option value="">不配置</option>${options}</select></label><label class="tac-field">兵装<select name="weapon">${Object.entries(WEAPONS).map(([id, w]) => `<option value="${id}" ${id === suggested?.weapon ? 'selected' : ''}>${w.name} · ${equipmentLabel(s, cityId, id as Weapon)}</option>`).join('')}</select></label><div class="tac-form-row"><label class="tac-field"><span>兵力 · <strong data-deployment-troops></strong> 人</span><input name="troops" type="range" aria-label="出征兵力" min="1000" max="${Math.max(1000, suggested?.troops ?? 1000)}" step="1" value="${Math.max(1000, suggested?.troops ?? 1000)}"/><small data-deployment-cap aria-live="polite"></small></label><label class="tac-field"><span>携粮 · <span data-food-days aria-live="polite"></span></span><input name="food" type="number" min="0" step="1" value="${Math.min(city.food, Math.ceil((suggested?.troops ?? 1000) / 100) * 6)}" required/></label></div><label class="tac-field">出城位置<select name="exit"></select></label><p class="tac-form-error" role="alert"></p><button type="submit" class="tac-primary tac-full">确认出征</button></form>`, 'tac-deploy-dialog');
    const form = dialog.querySelector<HTMLFormElement>('form')!;
    const leader = form.elements.namedItem('leader') as HTMLSelectElement;
    if (suggested) leader.value = suggested.officer.id;
    const weapon = form.elements.namedItem('weapon') as HTMLSelectElement;
    const exit = form.elements.namedItem('exit') as HTMLSelectElement;
    const update = (): void => { exit.innerHTML = deployTiles(this.state, cityId, weapon.value as Weapon).map(h => `<option value="${hexKey(h)}">${h.q}, ${h.r} · ${GROUND_NAMES[this.state.tiles[hexKey(h)].ground]}</option>`).join(''); };
    const supports = ['deputy', 'advisor'].map(name => form.elements.namedItem(name) as HTMLSelectElement);
    const troops = form.elements.namedItem('troops') as HTMLInputElement;
    const food = form.elements.namedItem('food') as HTMLInputElement;
    const foodHint = form.querySelector<HTMLElement>('[data-food-days]')!;
    /** 仅按携粮折算，每月按 30 天计，不预支沿途补给 */
    const updateFoodDays = (): void => {
      if (troops.disabled || !troops.validity.valid || !food.validity.valid || !Number.isSafeInteger(troops.valueAsNumber) || !Number.isSafeInteger(food.valueAsNumber)) {
        foodHint.textContent = '预计可支撑 — 天';
        return;
      }
      const monthly = monthlyArmyFood(s, {
        faction: s.game.playerFaction, troops: troops.valueAsNumber, weapon: weapon.value as Weapon,
        officers: [leader, ...supports].map(seat => seat.value).filter(Boolean),
      });
      const days = Math.floor(food.valueAsNumber * 30 / monthly);
      foodHint.textContent = `预计可支撑 ${days} 天`;
    };
    /** 滑动时同步人数与携粮天数 */
    const updateTroops = (): void => {
      form.querySelector<HTMLElement>('[data-deployment-troops]')!.textContent = troops.valueAsNumber.toLocaleString();
      troops.setAttribute('aria-valuetext', `${troops.value} 人`);
      updateFoodDays();
    };
    troops.addEventListener('input', updateTroops);
    food.addEventListener('input', updateFoodDays);
    form.addEventListener('change', updateFoodDays);
    updateFoodDays();
    /** 各席展示个人专长，编队上限按主将官职与三席最高适性计算 */
    const updateCap = (): void => {
      const selected = weapon.value as Weapon;
      const members = supports.filter(seat => seat.value).map(seat => s.game.generals[seat.value]);
      for (const seat of [leader, ...supports]) {
        for (const option of seat.options) {
          if (!option.value) continue;
          const g = s.game.generals[option.value];
          const grade = weaponAptitude(g, selected);
          const cap = seat === leader ? ` 上限${deploymentCap([g, ...members], selected)}` : '';
          const stats = effStats(s.game, g);
          option.textContent = `${g.name} · 统${stats.lead} 武${stats.war} 智${stats.int} · ${WEAPONS[selected].name}${grade ?? ''}${cap}`;
        }
      }
      const g = s.game.generals[leader.value];
      const hint = dialog.querySelector<HTMLElement>('[data-deployment-cap]')!;
      if (!g) {
        troops.min = '0'; troops.max = '0'; troops.value = '0'; troops.disabled = true;
        hint.textContent = '暂无可用主将'; updateTroops(); return;
      }
      const team = [g, ...members];
      const grade = weaponAptitude(team, selected);
      const bonus = grade === 'S' ? '（S +20%）' : grade && members.length ? `（编队${grade}）` : '';
      const limit = Math.min(deploymentCap(team, selected), equippedTroopLimit(s, cityId, selected));
      const previous = troops.valueAsNumber;
      troops.disabled = limit < 1000;
      troops.min = limit < 1000 ? '0' : '1000';
      troops.max = limit < 1000 ? '0' : String(limit);
      troops.value = limit < 1000 ? '0' : String(Math.min(limit, Math.max(1000, previous)));
      hint.textContent = limit < 1000 ? `可用 ${limit.toLocaleString()} 人，不足 1,000 人，无法出征` : `可出征 ${limit.toLocaleString()} 人 · 编队上限 ${deploymentCap(team, selected)}${bonus}`;
      updateTroops();
    };
    for (const seat of [leader, ...supports]) seat.addEventListener('change', updateCap);
    weapon.addEventListener('change', updateCap);
    weapon.addEventListener('change', update);
    updateCap();
    update();
    mountDeploymentChoices(form);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const value = (name: string): string => (form.elements.namedItem(name) as HTMLInputElement).value;
      // 空副将但有军师不压缩席位；需先选择副将，防止军师误入战将席
      if (!value('deputy') && value('advisor')) { dialog.querySelector('.tac-form-error')!.textContent = '配置军师时请先配置副将，以保持三席明确。'; return; }
      const [q, r] = value('exit').split(',').map(Number);
      const command: Command = { type: 'deploy', cityId, officers: [value('leader'), value('deputy'), value('advisor')].filter(Boolean), weapon: value('weapon') as Weapon, troops: Number(value('troops')), food: Number(value('food')), at: { q, r } };
      const error = commandError(this.state, command);
      if (error) { dialog.querySelector('.tac-form-error')!.textContent = error; return; }
      const id = `army-${this.state.nextId}`;
      this.closeDialog(); this.commit(command);
      if (this.state.armies[id]) { this.selectArmy(id, true); this.render(); }
    });
  }

  /** 关闭模态框 */
  private closeDialog(): void { const d = this.root.querySelector<HTMLDialogElement>('.tac-dialog')!; if (typeof d.close === 'function') d.close(); else d.removeAttribute('open'); }

  /** 任免军师：主公亲任本势力武将，覆盖「统率+智力」自动推举；免职还归自动 */
  private advisorDialog(): void {
    if (this.state.phase !== 'player' || this.state.game.winner) return;
    const s = this.state, game = s.game, fid = game.playerFaction;
    const cur = factionAdvisor(game, fid);
    const appointed = game.factions[fid].advisorId;
    const cands = factionGenerals(game, fid)
      .filter((g) => !g.captive && hasDebuted(game, g) && !isFactionLord(game, g))
      .sort((a, b) => {
        const ea = effStats(game, a), eb = effStats(game, b);
        return eb.lead + eb.int - (ea.lead + ea.int) || a.id.localeCompare(b.id);
      });
    const dialog = this.dialog(`<h1>势力军师</h1><p>现行军师：${cur ? `${entityText(cur.name)}（${appointed === cur.id ? '所任' : '自动推举'}）` : '无'}。${cur ? `访贤、寻宝判断准确率 ${Number((adviceAccuracy(game, cur) * 100).toFixed(1))}%。` : ''}军师使搜索、寻宝成功率 +${(advisorFavor(game, fid) * 100).toFixed(1)}%，十月每城依军师智力入粮 +${advisorProvision(game, fid)}。任的新军师即覆盖自动推举；免职还归自动。主公不可任为军师，亦不参与推举。</p><div class="tac-slot-list">${cands.map((g) => {
      const e = effStats(game, g);
      const isCurrent = cur?.id === g.id;
      return `<button data-advisor="${g.id}" ${isCurrent ? 'disabled' : ''}>${g.name} · 统${e.lead} 智${e.int}${isCurrent ? ' · 现行' : ''}</button>`;
    }).join('')}</div>${appointed ? '<button data-advisor-dismiss>免军师（还归自动推举）</button>' : ''}`);
    dialog.querySelectorAll<HTMLButtonElement>('[data-advisor]').forEach((b) =>
      b.addEventListener('click', () => { this.closeDialog(); this.commit({ type: 'advisor', generalId: b.dataset.advisor! }); }),
    );
    dialog.querySelector('[data-advisor-dismiss]')?.addEventListener('click', () => { this.closeDialog(); this.commit({ type: 'advisor', generalId: null }); });
  }

  /** 无城时仍可定位在外作战的己方部队。 */
  private focusSelection = (): void => {
    const { armies, cityHex, game } = this.field;
    const city = this.selection.city ?? homeCity(game)?.id;
    const target = this.selection.army ? armies[this.selection.army] : city ? cityHex[city]
      : Object.values(armies).find(a => a.faction === game.playerFaction);
    if (target) this.focus(target);
  };

  /** 首次进入和重新开局共用选择器，确认前保留原战局和自动档。 */
  private chooseRuler = (initial: boolean, previousScenario?: ScenarioId): void => {
    const { playerFaction } = this.state.game;
    let scenario: ScenarioId = initial ? this.state.game.scenario : 'heroes';
    const preview = initial ? this.state.game : createNewGame(undefined, scenario);
    const warning = this.saveMessage.startsWith('未读取') ? '自动档读取失败，开局将尝试覆盖原档。'
      : previousScenario ? '开局将替换另一剧本的自动档。' : initial ? '' : '开局将替换自动档，请先手动存档或导出。';
    const back = previousScenario ? `<a href="?scenario=${previousScenario}">返回原战局</a>` : '';
    const dialog = this.dialog(`<h1>新战役 · 选择君主</h1>
      <div class="scenario-options" role="radiogroup" aria-label="剧本">
        <label><input type="radio" name="scenario" value="classic" ${scenario === 'classic' ? 'checked' : ''}>史诗剧本</label>
        <label><input type="radio" name="scenario" value="heroes" ${scenario === 'heroes' ? 'checked' : ''}>英雄集结</label>
      </div>
      <div class="ruler-list" role="radiogroup" aria-label="君主">${rulerChoices(preview, playerFaction)}</div>
      <footer class="tac-dialog-actions">${warning ? `<small>${warning}</small>` : ''}
        ${initial ? back : '<button data-ui="close-dialog">取消</button>'}
        <button id="tac-new-confirm" class="tac-primary">开启新战役</button>
      </footer>`, 'tac-confirm-dialog ruler-dialog');
    if (initial) {
      dialog.querySelector('.tac-dialog-close')?.remove();
      dialog.oncancel = event => event.preventDefault();
    }
    const list = dialog.querySelector<HTMLElement>('.ruler-list')!;
    const options = dialog.querySelector('.scenario-options')!;
    dialog.querySelector('h1')!.after(options);
    options.addEventListener('change', event => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || (input.value !== 'classic' && input.value !== 'heroes')) return;
      scenario = input.value;
      const selected = list.querySelector<HTMLInputElement>('input:checked')?.value ?? playerFaction;
      list.innerHTML = rulerChoices(createNewGame(undefined, scenario), selected);
      list.scrollTop = 0;
    });
    dialog.querySelector('#tac-new-confirm')!.addEventListener('click', () => {
      const id = dialog.querySelector<HTMLInputElement>('input[name=ruler]:checked')?.value;
      if (!id || !dialog.open) return;
      const next = createTacticalGame(undefined, scenario, id);
      if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
      this.importRequest++;
      this.meta.runs++;
      this.meta.bestCities = Math.max(this.meta.bestCities, next.game.stats.maxCities);
      saveMeta(this.meta);
      this.state = next;
      this.resetBattleView();
      this.deckCat = null;
      this.root.querySelector<HTMLDetailsElement>('#tac-events')!.open = true;
      this.paused = false;
      this.message = '';
      this.save();
      // 刷新时按新剧本续玩，保留其他查询参数。
      const url = new URL(window.location.href);
      url.searchParams.delete('heroes');
      url.searchParams.set('scenario', scenario);
      if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url.href);
      dialog.oncancel = null;
      this.closeDialog();
      this.render();
    });
  };

  /** 切换战局后清理旧指挥态与演出，避免相同部队编号继承旧目标 */
  private resetBattleView(): void {
    this.clearTurnReport?.();
    this.clearTurnReport = null;
    this.turnReport = null;
    this.march = null;
    this.clearAct();
    this.selection = { army: null, city: homeCity(this.state.game)?.id ?? null, pending: null, approach: null, more: null, threat: this.selection.threat };
    this.deckCat = null;
    this.cityPeek = null; this.toast = null;
    this.hoverKey = null; this.topinfoKey = null;
    this.focusSelection();
  }

  /** 存档槽对话框，不覆盖其他槽 */
  private slots(load: boolean): void {
    const d = this.dialog(`<h1>${load ? '读取' : '保存'}战局</h1><p>手动档独立于自动档；读档将替换当前局面。</p><div class="tac-slot-list tac-saves">${[1, 2, 3].map(n => `<button data-slot="${n}">手动存档 ${n}</button>`).join('')}</div><p class="tac-form-error" role="alert"></p>`);
    d.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach(b => b.addEventListener('click', () => {
      if (load) {
        try {
          const state = loadGame(window.localStorage, b.dataset.slot!);
          if (!state) throw new Error('此存档槽为空');
          if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
          this.importRequest++;
          this.state = state; this.resetBattleView(); this.paused = false; this.message = '已恢复手动存档'; this.save();
        } catch (error) { d.querySelector('.tac-form-error')!.textContent = error instanceof Error ? error.message : '读档失败'; return; }
      } else this.save(b.dataset.slot!);
      this.closeDialog(); this.render(); this.scheduleAi();
    }));
  }

  /** 导入前完整校验；确认后才替换当前局面 */
  private importFile = async (event: Event): Promise<void> => {
    const input = event.target as HTMLInputElement, file = input.files?.[0];
    if (!file || this.disposed) return;
    const request = ++this.importRequest;
    input.value = '';
    if (this.root.querySelector('.tac-dialog[open] #tac-import-confirm')) this.closeDialog();
    try {
      if (file.size > 12_000_000) throw new Error('文件超过 12MB');
      const raw = await file.text();
      if (this.disposed || request !== this.importRequest) return;
      const state = deserialize(raw);
      const d = this.dialog(`<h1>导入战局</h1><p>${state.game.year}年${state.game.month}月。导入将替换当前局面。</p><footer class="tac-dialog-actions"><button data-ui="close-dialog">取消</button><button id="tac-import-confirm" class="tac-primary">确认导入</button></footer>`, 'tac-confirm-dialog');
      d.querySelector('#tac-import-confirm')!.addEventListener('click', () => {
        if (this.disposed || request !== this.importRequest) return;
        this.importRequest++;
        if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
        this.state = state; this.resetBattleView(); this.paused = false; this.message = '已导入战局'; this.save(); this.closeDialog(); this.render(); this.scheduleAi();
      });
    } catch (error) {
      if (this.disposed || request !== this.importRequest) return;
      this.message = `导入失败：${error instanceof Error ? error.message : '无效文件'}`; this.render();
    }
  };

  /** 快速出征：按自动建议的武将、兵装与兵力直接出征 */
  private quickDeploy(): void {
    const cityId = this.selection.city;
    if (!cityId || this.state.phase !== 'player') return;
    const s = this.state, city = s.game.cities[cityId], sug = suggestDeployment(s, cityId);
    if (!sug) { this.showCommandError('此城暂无可用武将、兵员或足够兵装，请先查看兵装库存。'); return; }
    const command: Command = { type: 'deploy', cityId, officers: sug.officers, weapon: sug.weapon, troops: sug.troops, food: Math.min(city.food, Math.ceil(sug.troops / 100) * 6), at: sug.at };
    const error = commandError(s, command);
    if (error) { this.showCommandError(`快速出征：${error}。请用自定义表单。`); return; }
    const id = `army-${s.nextId}`;
    this.commit(command);
    if (this.state.armies[id]) { this.selectArmy(id, true); this.render(); }
  }

  /** 委任单步共用 AI 军令，不自动结算整场战斗 */
  private autoArmy(): void {
    if (!this.finishMarch()) return;
    const a = this.selection.army ? this.state.armies[this.selection.army] : undefined;
    if (a && a.faction === this.state.game.playerFaction && this.state.phase === 'player') this.commit(chooseArmyCommand(this.state, a));
  }

  /** 有己方部队尚可行动时先确认，取消时保留行军预选与当前战局 */
  private requestEndTurn = (): void => {
    if (this.state.phase !== 'player' || this.state.game.winner) return;
    const field = this.field;
    const count = Object.values(field.armies).filter(a => a.faction === field.game.playerFaction && a.ap).length;
    if (!count) { this.commit({ type: 'end' }); return; }
    const dialog = this.dialog(`<h1>还有部队未行动</h1><p>尚有 ${count} 支部队未结束行动，确定结束本回合？</p>
      <footer class="tac-dialog-actions"><button data-ui="close-dialog">继续指挥</button><button class="tac-primary" data-end-turn-confirm>结束回合</button></footer>`, 'tac-confirm-dialog tac-end-turn-dialog');
    dialog.querySelector('[data-end-turn-confirm]')!.addEventListener('click', () => {
      this.closeDialog();
      this.commit({ type: 'end' });
    }, { once: true });
  };

  /** 轮选未行动部队并定位 */
  private nextArmy(): void {
    const list = Object.values(this.state.armies).filter(a => a.faction === this.state.game.playerFaction && a.ap);
    if (!list.length) { this.showCommandError('没有待行动的在外部队，可结束回合'); return; }
    const index = list.findIndex(a => a.id === this.selection.army);
    const a = list[(index + 1) % list.length];
    this.setPanelOpen(false); this.selectArmy(a.id, true); this.render();
  }

  /** 详情按需覆盖展开，返回地图后恢复完整操作空间 */
  private setPanelOpen = (open: boolean): void => {
    this.root.classList.toggle('tac-panel-open', open);
    const isIntel = this.tab === 'intel';
    this.root.querySelector('[data-ui="faction-toggle"]')?.setAttribute('aria-expanded', String(open && !isIntel));
    this.root.querySelector('[data-ui="intel-toggle"]')?.setAttribute('aria-expanded', String(open && isIntel));
    if (open) {
      this.closeDeck(); this.closeRail();
      this.renderSidebar();
      const selector = isIntel ? '.intel-tabs [aria-selected="true"]' : '.tabbar .active';
      this.root.querySelector<HTMLButtonElement>(`.tac-side ${selector}`)?.focus();
    }
  };

  /** 收起城市军令；键盘关闭时将焦点还给原分类 */
  private closeDeck = (restoreFocus = false): void => {
    const category = this.deckCat;
    if (!category) return;
    this.deckCat = null;
    this.renderDeck();
    if (restoreFocus) this.deck.querySelector<HTMLButtonElement>(`[data-cat="${category}"]`)?.focus();
  };

  /** 关闭右侧功能与设置，不改变已选中的地图对象 */
  private closeRail = (): void => {
    this.root.querySelectorAll<HTMLDetailsElement>('.tac-rail-menu').forEach(menu => { menu.open = false; });
  };

  /** 州域入口只移动镜头，不改变选城、部队或待执行军令
   * @param id 固定州域编号
   */
  private showProvince = (id: string): void => {
    const province = PROVINCES.find(item => item.id === id);
    const points = province?.cities.flatMap(city => this.state.cityHex[city] ? [hexPixel(this.state.cityHex[city])] : []);
    if (!points?.length) return;
    const x = points.reduce((sum, point) => sum + point.x, 0) / points.length;
    const y = points.reduce((sum, point) => sum + point.y, 0) / points.length;
    const { overview, step } = this.zoomScale();
    this.view.w = overview / step ** 5;
    const frame = this.overviewFrame();
    this.view.h = this.view.w * frame.height / frame.width;
    this.view.x = x - this.view.w * (frame.left + frame.availableWidth / 2) / frame.width;
    this.view.y = y - this.view.w * (frame.top + frame.availableHeight / 2) / frame.width;
    this.renderMap();
  };

  /** 所有按钮从稳定根节点代理 */
  private handleClick = (event: MouseEvent): void => {
    const el = event.target instanceof Element ? event.target : null;
    if (!el || el.closest('.highlight-dialog') || this.root.querySelector('.action-dialog')) return;
    if (this.svg.contains(el) && Date.now() < this.suppressMapClickUntil) return;
    const province = el.closest<SVGElement>('[data-province]');
    if (province) { if (this.dragMoved) { this.dragMoved = false; return; } this.showProvince(province.dataset.province!); return; }
    const token = el.closest<SVGGElement>('[data-army]');
    if (token) { const army = this.field.armies[token.dataset.army!]; if (army && !this.dragMoved) this.selectHex(army, event); return; }
    const tile = el.closest<SVGGElement>('[data-hex]');
    if (tile) { if (this.dragMoved) { this.dragMoved = false; return; } const [q, r] = tile.dataset.hex!.split(',').map(Number); this.selectHex({ q, r }, event); return; }
    const tabButton = el.closest<HTMLElement>('[data-tab]');
    if (tabButton) { this.tab = tabButton.dataset.tab as TacTab; this.renderSidebar(); return; }
    // 分类页签只在页签列表内匹配，避免军令卡片被所在分组容器的 data-cat 截获
    const catButton = el.closest<HTMLElement>('.command-tabs [data-cat]');
    if (catButton) {
      const category = catButton.dataset.cat as DeckCat;
      this.deckCat = this.deckCat === category ? null : category;
      if (this.deckCat) this.root.querySelector<HTMLDetailsElement>('#tac-events')!.open = false;
      this.closeRail();
      this.setPanelOpen(false); this.renderDeck();
      this.deck.querySelector<HTMLButtonElement>(`.command-tabs [data-cat="${category}"]`)?.focus();
      return;
    }
    const realmView = el.closest<HTMLElement>('[data-realm-view]')?.dataset.realmView;
    if (realmView === 'cities' || realmView === 'generals' || realmView === 'armies') {
      this.realmView = realmView; this.renderRealm(); return;
    }
    const realmCity = el.closest<HTMLElement>('[data-realm-city]');
    if (realmCity) { this.tab = 'city'; this.pickCity(realmCity.dataset.realmCity!); return; }
    const realmGen = el.closest<HTMLElement>('[data-realm-gen]');
    if (realmGen) {
      const gid = realmGen.dataset.realmGen!;
      const army = Object.values(this.state.armies).find(a => a.faction === this.state.game.playerFaction && a.officers.includes(gid));
      const cityId = this.state.game.generals[gid]?.cityId;
      if (!army && !(cityId && this.state.cityHex[cityId])) { this.openTacGen(gid); return; }
      if (this.view.w > FAR_VIEW_WIDTH) this.view.w = this.defaultViewWidth();
      if (army?.ap) { this.setPanelOpen(false); this.selectArmy(army.id, true); this.render(); }
      else if (army) { this.openArmyDetail(army.id); }
      else if (cityId) this.pickCity(cityId);
      return;
    }
    const techButton = el.closest<HTMLButtonElement>('[data-tech]');
    if (techButton && !techButton.disabled) { this.research(techButton.dataset.tech as TechId); return; }
    const armyButton = el.closest<HTMLElement>('[data-select-army]');
    if (armyButton) { const a = this.state.armies[armyButton.dataset.selectArmy!]; this.setPanelOpen(false); this.selectArmy(a.id, true); this.render(); return; }
    // 同一指令再点取消，点其他指令直接切换，不经过子菜单
    const actionButton = el.closest<HTMLButtonElement>('[data-more]');
    if (actionButton) {
      const a = commandArmy(this.field, this.selection);
      if (!a) return;
      const action = actionButton.dataset.more as ArmyAction;
      const facility = actionButton.dataset.fac as FacilityKind | undefined;
      if (action !== 'build') this.buildMenuArmyId = null;
      const block = moreBlock(this.field, a, action);
      if (block) { this.showCommandError(block); return; }
      if (!this.finishMarch()) return;
      const cancel = this.selection.more?.action === action && this.selection.more.facility === facility;
      this.selection.more = cancel ? null : { action, facility };
      this.selection.pending = null; this.selection.approach = null; this.toast = null;
      this.message = cancel ? '已取消指令' : `${actionButton.title} · ${action === 'plan' ? '点目的地' : '点紫色格'}，再点指令取消`;
      this.render(); return;
    }
    const internal = el.closest<HTMLButtonElement>('[data-internal]');
    if (internal?.disabled) return;
    if (internal && this.selection.city) {
      if (internal.dataset.internal === 'reserve') {
        const cityId = this.selection.city;
        const d = this.dialog(militiaDialogContent(this.state.game.cities[cityId], 'tactical'));
        d.querySelector('[data-militia-cancel]')!.addEventListener('click', () => this.closeDialog());
        d.querySelector('[data-militia-confirm]')!.addEventListener('click', () => {
          this.closeDialog();
          this.commit({ type: 'internal', cityId, action: 'reserve' });
        });
        return;
      }
      this.commit({ type: 'internal', cityId: this.selection.city, action: internal.dataset.internal as 'commerce' });
      return;
    }
    const button = el.closest<HTMLElement>('[data-ui]');
    if (button) this.handleUiButton(button);
  };

  /** 底栏、浮层与棋子上的按钮共用；地图内按钮由 pointerUp 经此代理 */
  private handleUiButton(button: HTMLElement): void {
    if ((button as HTMLButtonElement).disabled) return;
    if (['goto', 'save', 'export'].includes(button.dataset.ui ?? '') && !this.finishMarch()) return;
    switch (button.dataset.ui) {
      case 'realm-toggle': {
        const isCollapsed = button.getAttribute('aria-expanded') === 'true';
        this.realmBody.hidden = isCollapsed;
        button.closest('.tac-realm')?.classList.toggle('is-collapsed', isCollapsed);
        button.setAttribute('aria-expanded', String(!isCollapsed));
        const label = `${isCollapsed ? '展开' : '收起'}调度面板`;
        button.setAttribute('aria-label', label);
        button.title = label;
        break;
      }
      case 'build-menu': {
        const army = commandArmy(this.field, this.selection);
        if (!army) break;
        this.buildMenuArmyId = this.buildMenuArmyId === army.id ? null : army.id;
        this.render();
        this.root.querySelector<HTMLElement>('[data-ui="build-menu"]')?.focus();
        break;
      }
      case 'undo-march': this.undoMarch(); break;
      case 'sound': sfx.toggleMute(); button.setAttribute('aria-pressed', String(!sfx.isMuted)); break;
      case 'faction-toggle':
      case 'intel-toggle': {
        const open = button.getAttribute('aria-expanded') !== 'true';
        if (open) this.tab = button.dataset.ui === 'intel-toggle' ? 'intel' : 'city';
        this.setPanelOpen(open); break;
      }
      case 'discoveries': this.openDiscoveries(); break;
      case 'roster-all':
        this.rosterView.filter = this.rosterView.filter === 'everyone' ? 'all' : 'everyone';
        button.setAttribute('aria-pressed', String(this.rosterView.filter === 'everyone'));
        break;
      case 'rail-close': this.closeRail(); button.closest('.tac-rail-menu')?.querySelector<HTMLElement>('summary')?.focus(); break;
      case 'confirm': if (this.selection.pending) this.commit(this.selection.pending, this.pendingRevision); break;
      case 'cancel': this.cancelPending(); break;
      case 'surround':
      case 'pending-tactic': {
        const pending = this.selection.pending;
        if (pending?.type !== 'army' || (pending.action !== 'attack' && pending.action !== 'tactic')) break;
        const action = button.dataset.ui === 'surround' ? 'surround' : pending.action === 'attack' ? 'tactic' : 'attack';
        this.commit({ ...pending, action }, this.pendingRevision);
        break;
      }
      case 'attack': this.buildMenuArmyId = null; this.previewAttack(); break;
      // 待命无需选择目标，直接结算并退出指挥
      case 'fortify':
      case 'stop':
      case 'cancel-plan': {
        if (!this.finishMarch()) break;
        const cmd = commandArmy(this.state, this.selection);
        if (!cmd) break;
        const action = button.dataset.ui as 'fortify' | 'stop' | 'cancel-plan';
        if (action === 'fortify') this.preview({ type: 'army', armyId: cmd.id, action });
        else this.commit({ type: 'army', armyId: cmd.id, action });
        break;
      }
      case 'continue-route': {
        if (!this.finishMarch()) break;
        const cmd = commandArmy(this.state, this.selection);
        if (!cmd?.destination) break;
        if (cmd.food < monthlyArmyFood(this.state, cmd)) { this.showCommandError('携粮不足，路线暂停'); break; }
        const safe = marchReachable(this.state, cmd, 'march');
        const action = safe.size > 1 ? 'march' : 'move';
        const range = action === 'march' ? safe : reachable(this.state, cmd);
        const path = routeTo(this.state, { ...cmd, marchMode: action === 'march' ? 'march' : 'normal' }, cmd.destination)
          ?? routeTo(this.state, { ...cmd, marchMode: 'normal' }, cmd.destination);
        const at = path && [...path].reverse().find(h => range.has(hexKey(h)));
        if (!at) { this.showCommandError('敌情或道路变化，路线暂停；请重新选择目的地'); break; }
        this.preview({ type: 'army', armyId: cmd.id, action, at });
        break;
      }
      case 'wait': {
        const cmd = commandArmy(this.state, this.selection);
        if (cmd) this.commit({ type: 'army', armyId: cmd.id, action: 'wait' });
        break;
      }
      // 明确选择「改看此城」后再切换到城池内政
      case 'peek-city': if (this.cityPeek) this.pickCity(this.cityPeek); break;
      case 'confirm-loss': if (this.march && this.selection.army && !this.field.armies[this.selection.army]) this.finishMarch(); break;
      case 'deploy': this.deployDialog(); break;
      case 'advisor': this.advisorDialog(); break;
      case 'resources': this.resourcesDialog(); break;
      case 'tech': this.techDialog(); break;
      case 'quick-deploy': this.quickDeploy(); break;
      case 'army-detail': if (this.selection.army) this.openArmyDetail(this.selection.army); break;
      case 'close-dialog': this.closeDialog(); break;
      case 'end': this.requestEndTurn(); break;
      case 'next': this.nextArmy(); break;
      case 'pause': this.paused = !this.paused; this.render(); this.scheduleAi(); break;
      case 'auto-army': this.autoArmy(); break;
      case 'goto': this.selection.city = homeCity(this.state.game)?.id ?? null; this.selection.army = null; this.focusSelection(); this.render(); break;
      case 'tab-gens': this.tab = 'gens'; this.setPanelOpen(true); break;
      case 'tab-treasures': this.tab = 'treasures'; this.setPanelOpen(true); break;
      case 'zoom-in': this.zoom(1 / this.zoomScale().step); break;
      case 'zoom-out': this.zoom(this.zoomScale().step); break;
      case 'overview': this.showOverview(); break;
      case 'focus': this.view.w = this.defaultViewWidth(); this.view.h = 760; this.focusSelection(); this.renderMap(); break;
      case 'map-debug':
        this.mapDebug.hidden = !this.mapDebug.hidden;
        button.setAttribute('aria-pressed', String(!this.mapDebug.hidden));
        this.renderMapDebug();
        break;
      case 'threat': this.selection.threat = !this.selection.threat; this.render(); break;
      case 'save': this.slots(false); break;
      case 'load': this.slots(true); break;
      case 'produce': this.productionDialog(); break;
      case 'train': this.trainDialog(); break;
      case 'recruit': {
        if (!this.selection.city || this.state.phase !== 'player') break;
        this.commit({ type: 'internal', cityId: this.selection.city, action: 'recruit' });
        break;
      }
      case 'export': {
        const url = URL.createObjectURL(new Blob([serialize(this.state)], { type: 'application/json' }));
        const link = document.createElement('a'); link.href = url; link.download = `烽火逐鹿-${this.state.game.year}-${this.state.game.month}-${this.state.turn + 1}.json`; link.click(); URL.revokeObjectURL(url); break;
      }
      case 'new': this.chooseRuler(false); break;
      case 'help': this.dialog('<h1>亲自指挥每一支部队</h1><p>点未行动的己方部队直接下令。绿格移动，红圈攻击，金圈进城。移动后可攻击、使用战法或计略，也可直接待命。</p><ol><li>点一支己方部队；按 Tab 轮选下一队。绿格数字是移动消耗。</li><li>平原和桥每格耗 1 点。山地看全队最高兵种适性，骑兵多耗 1 点，器械和辎重只能走山路。舟师航行看水军适性，步骑水军适性达到 A 可涉水一格，随后须上岸或上桥。</li><li>点绿格预选落点，下一步操作前可点「撤销移动」、按 Esc 或右键返回原位。点「攻击」或红色目标预览伤亡，多个目标先从列表选择，点「换目标」可重新选择。点普通攻击、围攻或可用战法直接执行，A 键切换预览。围攻时能攻击该目标的己军依次普攻，出手各耗本月行动。点空地取消攻击预览，点金圈入驻或占领城。</li><li>打不到的敌军会亮出青格：先走到青格，再打他。弩兵邻格仅可弱近战。</li><li>军令菜单点「建造」展开设施，或直接点运粮补给、计略，再点紫色格选目标。障碍工期1个月，军营与粮站2个月，箭楼3个月；开工一次付清金钱并消耗本队当月行动，后续月结自动施工，完工后才生效，部队无需留守。运粮补给将本队携粮送给相邻友军或粮站，送粮队与接粮部队均结束本月行动。再点同一指令取消。</li><li>点待命立即恢复气力并结束本队行动；主动攻击或计略后本月不能再动。普通控制区每步加耗，交叉封锁或枪阵迫停。长途行军为 1.5 倍，急行军为 2 倍并耗 20 气力、10 士气；两者本轮不能攻击，急行军接敌即停。</li><li>军事菜单可生产兵装：消耗金钱、1军令和督造武将行动，月末入库。出征使用统一兵员和库存兵装，回城按剩余人数返还普通兵装，存活器械每队返还一台。城池失守时未完成订单作废，库存由占领方接收。</li><li>城防和守军清零后，相邻陆军点金圈即可占领。每回合一个月，在野武将按登场年月出现，四月收金，十月收粮，每月按驻兵耗粮、按官职发俸；部队携粮不足会掉士气和逃兵。</li></ol><p>手机：单指点选或拖图、双指缩放，确认卡就在目标格旁，移动后在落点旁选择下一步军令；点「详情」查看城池与武将。桌面：滚轮缩放、拖动平移；Enter 确认、Esc 逐级取消、A 切换战法、空格待命、Tab 下一队。</p><p>当前地图为抽象六角舆图，全图情报公开。连续六个月无城将败北。军师须配置在第三席；奇谋可扰乱敌军，神机扰乱必成，但不能突破识破和免疫。协谋可借用相邻友军军师的火计、离间和奇谋。</p>'); break;
    }
  };

  /** 缩放保持当前中心 */
  private scaleView(factor: number): void {
    const { overview, closest } = this.zoomScale();
    const width = Math.max(closest, Math.min(overview, this.view.w * factor)), ratio = width / this.view.w;
    this.view.x += (this.view.w - width) / 2; this.view.y += (this.view.h - this.view.h * ratio) / 2;
    this.view.w = width; this.view.h *= ratio;
  }
  /** 按钮仍按整档即时缩放 */
  private zoom(factor: number): void {
    this.scaleView(factor);
    this.renderMap();
  }
  /** 滚轮只在战场内拦截 */
  private wheel = (event: WheelEvent): void => {
    event.preventDefault();
    if (!event.deltaY || this.pointers.size) return;
    // 统一像素、行和页单位。限制尚未播放的缩放量，换向时立即丢弃旧方向的余量。
    const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? 100 : 1;
    const delta = event.deltaY * unit / (event.ctrlKey ? 100 : 400);
    if (delta * this.pendingZoom < 0) this.pendingZoom = 0;
    this.pendingZoom = Math.max(-.35, Math.min(.35, this.pendingZoom + delta));
    this.scheduleMapRender();
  };
  /** 切换应用或新一轮触摸开始时丢弃旧触点，不把中断的手势解释为点选。 */
  private resetPointers = (): void => {
    if (!this.pointers.size) return;
    this.pointers.clear();
    this.drag = null;
    this.pointerEntity = null;
    this.pointerUi = null;
    this.pinchDistance = 0;
    this.isPinching = false;
    this.suppressMapClickUntil = Date.now() + 700;
  };

  /** 拖拽阈值区分选格和平移 */
  private pointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    // 新主指针意味着上一轮同类触摸已结束。鼠标、笔和手指不能合成捏合手势。
    if (event.isPrimary || event.pointerType !== this.pointerType) this.resetPointers();
    if (this.pointers.size >= 2) return;
    this.pointerType = event.pointerType;
    if (this.mapFrame !== null) this.renderMap(false);
    const hit = event.target instanceof Element ? event.target.closest<SVGElement>('.tac-entity, .tac-far-city, .tac-hex') : null;
    const token = event.target instanceof Element ? event.target.closest<SVGElement>('[data-army]') : null;
    const army = token ? this.field.armies[token.dataset.army!] : undefined;
    const key = army ? hexKey(army) : hit?.dataset.hex;
    this.pointerEntity = key ? { q: Number(key.split(',')[0]), r: Number(key.split(',')[1]) } : null;
    // 触摸 SVG 内的按钮时，在抬起时处理
    this.pointerUi = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-ui]') : null;
    this.svg.setPointerCapture?.(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size === 2) { const [a, b] = [...this.pointers.values()]; this.pinchDistance = Math.hypot(b.x - a.x, b.y - a.y); this.drag = null; this.dragMoved = true; return; }
    this.dragMoved = false; this.drag = { x: event.clientX, y: event.clientY, view: { ...this.view }, moved: false };
  };
  /** 地图平移不提交游戏命令 */
  private pointerMove = (event: PointerEvent): void => {
    if (!this.pointers.has(event.pointerId)) return;
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()], distance = Math.hypot(b.x - a.x, b.y - a.y);
      // 与双指落下时的距离比较，越过阈值后才连续缩放。
      if (!this.isPinching && Math.abs(distance - this.pinchDistance) < 8) return;
      this.isPinching = true;
      if (this.pinchDistance > 0 && distance > 0) {
        // 双指靠得很近时限制距离比，避免交叉时倍率突变。
        const ratio = Math.max(.94, Math.min(1.06, (this.pinchDistance / distance) ** .7));
        this.scaleView(ratio);
        this.scheduleMapRender();
      }
      this.pinchDistance = distance; return;
    }
    if (!this.drag) return;
    const dx = event.clientX - this.drag.x, dy = event.clientY - this.drag.y;
    if (!this.drag.moved && Math.hypot(dx, dy) < 6) return;
    this.drag.moved = true; this.dragMoved = true;
    const rect = this.svg.getBoundingClientRect(), scale = Math.max(this.view.w / Math.max(1, rect.width), this.view.h / Math.max(1, rect.height));
    this.view.x = this.drag.view.x - dx * scale; this.view.y = this.drag.view.y - dy * scale;
    this.scheduleMapRender();
  };
  /** 完成平移，后续 click 不触发军令 */
  private pointerUp = (event: PointerEvent): void => {
    if (!this.pointers.has(event.pointerId)) return;
    if (event.type === 'lostpointercapture' && event.target !== this.svg) return;
    // 快速划动可能只有按下和抬起两帧，远景不能把这种划动当成点击放大。
    if (event.type === 'pointerup' && this.drag) this.pointerMove(event);
    if (this.mapFrame !== null || this.pointers.size === 2) this.renderMap(false);
    const tap = event.type === 'pointerup' && !!this.drag && !this.dragMoved;
    this.pointers.delete(event.pointerId);
    this.drag = null;
    this.pinchDistance = 0;
    this.isPinching = false;
    if (this.svg.hasPointerCapture?.(event.pointerId)) this.svg.releasePointerCapture(event.pointerId);
    // 在持久 SVG 上完成选格，避免触摸隐式捕获指向已被重绘移除的地格。
    this.suppressMapClickUntil = Date.now() + 700;
    if (tap) {
      if (this.pointerUi) { const ui = this.pointerUi; this.pointerUi = null; this.handleUiButton(ui); return; }
      const rect = this.svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const at = this.pointerEntity ?? pixelToHex(this.view.x + (event.clientX - rect.left) * this.view.w / rect.width,
        this.view.y + (event.clientY - rect.top) * this.view.h / rect.height);
      if (this.state.tiles[hexKey(at)]) this.selectHex(at, event);
    }
    this.pointerUi = null;
    // 双指缩放抬起一指后，剩余手指继续平移，不成为一次点击。
    if (this.pointers.size === 1) {
      const [point] = this.pointers.values();
      this.drag = { ...point, view: { ...this.view }, moved: true };
      this.dragMoved = true;
    }
  };
  /** 悬停或键盘聚焦攻击时显示当前部队射程，不提交军令 */
  private handleAttackRange = (event: Event): void => {
    if ('pointerType' in event && event.pointerType === 'touch') return;
    const leaving = event.type === 'pointerout' || event.type === 'focusout';
    const target = leaving ? (event as MouseEvent | FocusEvent).relatedTarget : event.target;
    const button = target instanceof Element ? target.closest('[data-ui="attack"]') : null;
    const armyId = button && this.floatCard.contains(button) && this.floatCard.classList.contains('tac-army-menu')
      ? commandArmy(this.field, this.selection)?.id ?? null : null;
    if (armyId === this.attackRangeArmyId) return;
    this.attackRangeArmyId = armyId;
    this.updateOverlay();
  };
  /** 悬停预览：选中部队时直接画出光标所在地格的路线 */
  private pointerOver = (event: PointerEvent): void => {
    if (this.drag || event.pointerType === 'touch') return;
    const el = event.target instanceof Element ? event.target.closest<SVGGElement>('[data-hex]') : null;
    const key = el?.dataset.hex ?? null;
    if (key !== this.hoverKey) { this.hoverKey = key; this.updateOverlay(); }
  };
  private pointerLeave = (): void => { if (this.hoverKey !== null) { this.hoverKey = null; this.updateOverlay(); } };
  /** 取消待执行军令，仍由当前部队接受指挥 */
  private cancelPending = (): void => {
    this.selection.pending = null;
    this.message = '已取消此军令';
    this.render();
  };

  /** 右键与 Esc 相同：先取消待确认军令，再取消目标选择，最后退出指挥 */
  private contextMenu = (event: MouseEvent): void => {
    event.preventDefault();
    if (this.march) { this.undoMarch(); return; }
    if (this.selection.pending) this.cancelPending();
    else if (this.selection.more) { this.selection.more = null; this.render(); }
    else this.clearSelection();
  };
  /** 键盘：Enter 确认、Esc 逐级退出、A 在普攻与战法间切换、Tab 下一队、空格待命 */
  private keyDown = (event: KeyboardEvent): void => {
    // 浏览器/系统组合键和输入法确认不作为地图军令
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.disposed || this.root.querySelector('dialog[open]') || event.target instanceof Element && event.target.matches('input,select,textarea')) return;
    if (event.key === 'Escape') {
      if (this.buildMenuArmyId) {
        this.buildMenuArmyId = null;
        this.render();
        this.root.querySelector<HTMLElement>('[data-ui="build-menu"]')?.focus();
        return;
      }
      const more = this.root.querySelector<HTMLDetailsElement>('.tac-rail-menu[open]');
      if (more?.open) { more.open = false; more.querySelector('summary')?.focus(); return; }
      if (this.deckCat) { this.closeDeck(true); return; }
      if (this.root.classList.contains('tac-panel-open')) { this.setPanelOpen(false); this.root.querySelector<HTMLButtonElement>(`[data-ui="${this.tab === 'intel' ? 'intel' : 'faction'}-toggle"]`)?.focus(); return; }
      if (this.march) { this.undoMarch(); return; }
      if (this.selection.pending) this.cancelPending();
      else if (this.selection.more) { this.selection.more = null; this.render(); }
      else this.clearSelection();
      return;
    }
    if (event.target instanceof Element && event.target.hasAttribute('data-province') && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); this.showProvince(event.target.getAttribute('data-province')!); return; }
    if (event.target instanceof Element && event.target.closest('button, summary, a, .tac-side')) return;
    if (event.key === 'Enter') {
      if (this.selection.pending) { event.preventDefault(); this.commit(this.selection.pending, this.pendingRevision); }
      else if (event.target instanceof Element && event.target.hasAttribute('data-hex')) { event.preventDefault(); const [q, r] = event.target.getAttribute('data-hex')!.split(',').map(Number); this.selectHex({ q, r }); }
      return;
    }
    if (event.key === 'Tab' && !event.shiftKey && !(event.target instanceof Element && event.target.hasAttribute('data-province')) && (event.target === document.body || this.svg.contains(event.target as Node))) { event.preventDefault(); this.nextArmy(); return; }
    // 不再用 M、A 切换模式；预览普攻时 A 改为切换战法
    if (event.key.toLowerCase() === 'a') {
      const pending = this.selection.pending;
      if (pending?.type === 'army' && (pending.action === 'attack' || pending.action === 'tactic')) { event.preventDefault(); this.togglePendingTactic(); }
      return;
    }
    if (event.key === ' ') {
      const cmd = commandArmy(this.state, this.selection);
      if (cmd) { event.preventDefault(); this.commit({ type: 'army', armyId: cmd.id, action: 'wait' }); }
    }
  };
}
