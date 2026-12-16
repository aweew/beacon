import { captureHighlights, collectHighlights, showHighlights } from '../highlights';
import { sfx } from '../audio';
import { advisorFavor, advisorProvision, actEquip, commandCapOf, effStats, equippedTreasure, factionAdvisor, factionCities, factionGenerals, isFactionLord } from '../../core/engine';
import { fmtTroops } from '../../core/battle';
import { newAwards } from '../../core/awards';
import { RANKS, SKILLS, TREASURES } from '../../core/data';
import { advanceAi, chooseArmyCommand } from '../../core/tactical/turn';
import { applyCommand, commandError } from '../../core/tactical/commands';
import { armyName, attackPreview, hasSkill, strategyChance } from '../../core/tactical/combat';
import { HEX_SIZE, armyAt, facilityAt, hexKey, hexPixel, pixelToHex, reachable } from '../../core/tactical/grid';
import { deserialize, loadGame, saveGame, serialize } from '../../core/tactical/state';
import { createTacticalGame, deployOfficers, deployTiles, suggestDeployment } from '../../core/tactical/world';
import { TECHS, TECH_BRANCHES, apMax, researchError, skillIncome, type TechId } from '../../core/tactical/tech';
import { FACILITIES, WEAPONS, type Army, type ArmyAction, type Command, type FacilityKind, type Hex, type TacticalState, type Weapon } from '../../core/tactical/types';
import type { ScenarioId } from '../../core/types';
import { escapeHtml, fmtPop, SEASON } from '../labels';
import { icon, type IconName } from '../icons';
import { avatarHTML, moodOf, portraitSVG } from '../portrait';
import { radarSVG } from '../radar';
import { renderCityDetail } from '../city-inspect';
import { renderGensPanel, type GensView, type RosterView } from '../panels/roster';
import { renderIntelPanel, type IntelTab } from '../panels/intel';
import { renderTreasuresPanel } from '../panels/treasures';
import { renderArmyPanel } from '../panels/army';
import { loadMeta, renderDeedsPanel, saveMeta, type MetaRecord } from '../panels/deeds';
import { GROUND_NAMES, renderTacticalMap, renderTacticalOverlay, type MapSelection, type Viewport } from './map';

const ACTIONS: [ArmyAction, string, string][] = [['move', '移动', 'M'], ['attack', '攻击', 'A'], ['tactic', '战法', 'T'], ['fire', '火计', ''], ['discord', '离间', ''], ['disrupt', '扰乱', ''], ['rally', '鼓舞', ''], ['extinguish', '灭火', ''], ['build', '修筑', 'B'], ['transfer', '交粮', ''], ['enter', '入驻 / 占领', ''], ['wait', '待命', 'Space']];

/** 军令台分类：城市经营 / 搜索 / 军事 / 人事 / 功能（与旧版军令台同一套卡片语汇） */
type DeckCat = 'city' | 'search' | 'military' | 'personnel' | 'func';
const DECK_CATS: [DeckCat, string, 'city' | 'search' | 'attack' | 'people' | 'panel'][] = [
  ['city', '城市', 'city'],
  ['search', '搜索', 'search'],
  ['military', '军事', 'attack'],
  ['personnel', '人事', 'people'],
  ['func', '功能', 'panel'],
];

/** 右栏页签：沿用旧版六签结构 */
type TacTab = 'city' | 'gens' | 'intel' | 'treasures' | 'army' | 'deeds';

/** 战术模式控制器：命令提交后保存与绘图，界面不结算伤亡；
 *  右栏与底栏沿用旧版舆图的页签侧栏、军令台与军情实录设计 */
export class TacticalController {
  private state: TacticalState;
  private scenario: ScenarioId;
  private selection: MapSelection = { army: null, city: 'xuchang', action: 'move', pending: null, threat: false };
  private view: Viewport = { x: 0, y: 0, w: 1150, h: 760 };
  private pendingRevision = 0;
  private hoverKey: string | null = null;
  private message = '选择城市出征或点选武将队；点目标预览路线，再按「执行」。单指拖图，双指缩放。';
  private saveMessage = '自动存档就绪';
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private paused = false;
  private quick = false;
  private disposed = false;
  private drag: { x: number; y: number; view: Viewport; moved: boolean } | null = null;
  private dragMoved = false;
  private overlayEl: SVGGElement | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchDistance = 0;
  private suppressMapClickUntil = 0;
  private pointerEntity: Hex | null = null;
  private facility: FacilityKind = 'barrier';
  private tab: TacTab = 'city';
  private gensView: GensView = { filter: 'mine', query: '' };
  private rosterView: RosterView = { filter: 'all', query: '', sortKey: 'power', sortDir: 'desc' };
  private intelTab: IntelTab = 'cities';
  private deckCat: DeckCat = 'city';
  private armyCat = '行动';
  private unlockedAwards = new Set<string>();
  private meta: MetaRecord = loadMeta();
  private logDom: string[] = [];
  private svg!: SVGSVGElement;
  private topinfo!: HTMLElement;
  private hint!: HTMLElement;
  private deck!: HTMLElement;
  private tabbody!: HTMLElement;
  private logBody!: HTMLElement;
  private realmBody!: HTMLElement;
  private realmTab: 'cities' | 'gens' | 'res' = 'cities';
  private resizeObserver: ResizeObserver | null = null;

  constructor(private root: HTMLElement, scenario: ScenarioId = 'classic') {
    this.scenario = scenario;
    try {
      const saved = scenario === 'heroes' ? null : loadGame(window.localStorage);
      if (saved && saved.game.scenario === scenario) {
        this.state = saved;
        this.scenario = saved.game.scenario;
      } else {
        this.state = createTacticalGame(undefined, scenario);
      }
    } catch (error) {
      this.state = createTacticalGame(undefined, scenario);
      this.saveMessage = `未读取自动档：${error instanceof Error ? error.message : '存储不可用'}。当前为新局，原档未覆盖。`;
    }
    this.view.w = this.defaultViewWidth();
    this.mount();
    this.focus(this.state.cityHex.xuchang);
    this.render();
    this.scheduleAi();
  }

  /** 默认视野宽度：以短边判断紧凑视口，横屏旋转后无需重载即按新取向取默认值。
   *  取值偏宽——格子在屏幕上更小、一屏容纳更多可操作地格；想细看用滚轮/＋放大。 */
  private defaultViewWidth(): number {
    if (Math.min(window.innerWidth, window.innerHeight) >= 520) return 1250;
    return window.innerWidth > window.innerHeight ? 780 : 500;
  }

  /** 挂载旧版舆图顶栏、持久 SVG、页签侧栏与军令台，重绘不会累积监听器 */
  private mount(): void {
    this.root.className = 'tactical-app';
    this.root.innerHTML = `<div class="topbar">
      <div class="topinfo" id="tac-topinfo"></div>
      <div class="topbtns">
        <button id="tac-btn-books" class="icon-btn" title="打开名册" aria-label="打开名册">${icon('book')}</button>
        <details class="top-more" id="tac-top-more">
          <summary title="更多选项" aria-label="更多选项">${icon('more')}</summary>
          <div class="top-menu">
            <div class="title">烽火逐鹿</div>
            <button data-ui="sound" aria-pressed="${!sfx.isMuted}">${sfx.isMuted ? '开启声音' : '关闭声音'}</button><button data-ui="save">保存</button>
            <button data-ui="load">读档</button>
            <button data-ui="export">导出存档</button>
            <label class="tac-import">导入存档<input type="file" id="tac-import" accept="application/json,.json"/></label>
            <button data-ui="help">操作说明</button>
            <button data-ui="new">新战役</button>
            <a href="?mode=classic${this.scenario === 'heroes' ? '&scenario=heroes' : ''}">旧版城市模式</a>
            <a href="?${this.scenario === 'heroes' ? '' : 'scenario=heroes'}">${this.scenario === 'heroes' ? '史实剧本' : '英雄集结'}</a>
          </div>
        </details>
      </div>
    </div>
      <div class="hint" id="tac-hint" role="status" aria-live="polite"></div>
      <main class="tac-main"><section class="tac-map-area" aria-label="天下战场"><div class="tac-map-stage"><svg class="tac-map" aria-label="六角战术地图"></svg><details class="tac-realm" id="tac-realm" open><summary>势力总览 <span id="tac-realm-sum"></span></summary><div class="tac-realm-tabs" role="tablist" aria-label="势力总览分类"><button data-realm="cities" role="tab">城池</button><button data-realm="gens" role="tab">武将</button><button data-realm="res" role="tab">资源</button></div><div class="tac-realm-body" id="tac-realm-body"></div></details><details class="tac-events" id="tac-events" open><summary>事件 <span id="tac-events-sum"></span></summary><div class="log" id="tac-log"></div></details><div class="tac-map-tools"><button class="tac-panel-toggle" data-ui="panel-toggle" aria-controls="tac-side" aria-expanded="false">详情</button><button data-ui="zoom-in" aria-label="放大">＋</button><button data-ui="zoom-out" aria-label="缩小">−</button><button data-ui="focus">定位</button><button data-ui="overview">天下</button><button data-ui="threat" aria-pressed="false">敌射界</button></div><div class="tac-map-key"><span>● 己军</span><span>◆ 敌军</span><span>实线：城池间道路 · 褐：桥</span><span>蓝虚线：海程</span><span>虚线：可达格 / 敌射界</span><span>数字：移动消耗</span></div></div><div class="command-deck tac-deck" aria-label="军令台"></div></section><aside class="sidebar tac-side" id="tac-side" aria-label="指挥面板"><button class="tac-panel-close" data-ui="panel-close">收起详情 · 返回地图</button><div class="tabbar" role="tablist" aria-label="右栏页签"><button data-tab="city" class="active">${icon('city')}<span>城池</span></button><button data-tab="gens">${icon('people')}<span>武将</span></button><button data-tab="intel">${icon('book')}<span>情报</span></button><button data-tab="treasures">${icon('treasure')}<span>宝物</span></button><button data-tab="army">${icon('flag')}<span>军情</span></button><button data-tab="deeds">${icon('award')}<span>功业</span></button></div><div class="tabbody" id="tac-tabbody"></div></aside></main>
      <dialog class="tac-dialog"></dialog>`;
    this.svg = this.root.querySelector('.tac-map')!;
    this.topinfo = this.root.querySelector('#tac-topinfo')!;
    this.hint = this.root.querySelector('#tac-hint')!;
    this.deck = this.root.querySelector('.tac-deck')!;
    this.tabbody = this.root.querySelector('#tac-tabbody')!;
    this.logBody = this.root.querySelector('#tac-log')!;
    this.realmBody = this.root.querySelector('#tac-realm-body')!;
    // 手机与矮屏横屏以地图为主，两块浮层默认收起
    if (window.matchMedia?.('(max-width:640px), (orientation:landscape) and (max-height:500px)').matches) {
      for (const id of ['#tac-realm', '#tac-events']) (this.root.querySelector(id) as HTMLDetailsElement).open = false;
    }
    // 顶栏名册直达右栏武将页签；「更多」菜单点外面即收起，与旧版舆图一致
    this.root.querySelector('#tac-btn-books')!.addEventListener('click', () => { this.tab = 'gens'; this.setPanelOpen(true); this.renderSidebar(); });
    const more = this.root.querySelector('#tac-top-more') as HTMLDetailsElement;
    this.root.addEventListener('click', (event) => {
      const target = event.target as Node;
      if (!more.contains(target) || (target instanceof Element && target.closest('[data-ui]'))) more.open = false;
    });
    this.root.addEventListener('click', this.handleClick);
    this.root.querySelector('#tac-import')!.addEventListener('change', this.importFile);
    this.svg.addEventListener('wheel', this.wheel, { passive: false });
    this.svg.addEventListener('pointerdown', this.pointerDown);
    this.svg.addEventListener('pointermove', this.pointerMove);
    this.svg.addEventListener('pointerup', this.pointerUp);
    this.svg.addEventListener('pointercancel', this.pointerUp);
    this.svg.addEventListener('pointerover', this.pointerOver);
    this.svg.addEventListener('pointerleave', this.pointerLeave);
    this.svg.addEventListener('contextmenu', this.contextMenu);
    window.addEventListener('keydown', this.keyDown);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.renderMap());
      this.resizeObserver.observe(this.svg);
    }
  }

  /** 释放定时器和全局事件，供测试或切换页面调用 */
  destroy(): void {
    this.disposed = true;
    this.root.querySelector('.highlight-dialog')?.remove();
    sfx.stopCelebration();
    if (this.aiTimer) clearTimeout(this.aiTimer);
    window.removeEventListener('keydown', this.keyDown);
    this.root.removeEventListener('click', this.handleClick);
    this.svg.removeEventListener('pointerdown', this.pointerDown);
    this.svg.removeEventListener('pointermove', this.pointerMove);
    this.svg.removeEventListener('pointerup', this.pointerUp);
    this.svg.removeEventListener('pointercancel', this.pointerUp);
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

  /** 提交一条军令并保留错误时的原始状态 */
  private commit(command: Command, revision = this.state.revision): void {
    const before = captureHighlights(this.state.game);
    const result = applyCommand(this.state, command, revision);
    this.message = result.message;
    if (result.ok) {
      this.state = result.state; this.selection.pending = null; this.save();
      // 本队行动完毕后若还有可行动部队，提示切换下一队
      if (command.type === 'army') {
        const acted = this.state.armies[command.armyId];
        if (acted && !acted.ap && Object.values(this.state.armies).some(x => x.faction === this.state.game.playerFaction && x.ap)) this.message += '。Tab 可指挥下一队';
      }
      const game = this.state.game;
      const got = newAwards(game, this.unlockedAwards);
      if (got.length) this.message += ` · 功业达成：${got.map(a => a.name).join('、')}`;
      this.meta.bestCities = Math.max(this.meta.bestCities, Object.values(game.cities).filter(c => c.owner === game.playerFaction).length);
      this.meta.bestPrestige = Math.max(this.meta.bestPrestige, game.prestige);
      saveMeta(this.meta);
    }
    this.render();
    if (result.ok) {
      const highlights = collectHighlights(before, this.state.game);
      if (highlights.length) showHighlights(this.root, highlights);
      else if (command.type === 'end') sfx.drum();
      else sfx.confirm();
    } else sfx.fail();
    this.scheduleAi();
  }

  /** 自动推进敌方时每步存档，玩家可暂停观看 */
  private scheduleAi(): void {
    if (this.aiTimer || this.disposed || this.paused || this.state.phase !== 'ai' || this.state.game.winner) return;
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      if (this.paused || this.disposed) return;
      try { this.state = advanceAi(this.state); this.message = this.state.messages.at(-1) ?? ''; this.save(); this.render(); this.scheduleAi(); }
      catch (error) { this.paused = true; this.message = `敌军行动暂停：${error instanceof Error ? error.message : '未知错误'}。可导出当前存档。`; this.render(); }
    }, this.quick ? 0 : 180);
  }

  /** 退出指挥选择后回到无网格的舆图浏览 */
  private clearSelection(): void {
    this.selection.army = null; this.selection.city = null; this.selection.pending = null;
    this.selection.action = 'move'; this.render();
  }

  /** 按实际地图尺寸和屏幕比例容纳全国，兼容旧档 */
  private overviewWidth(): number {
    const rect = this.svg.getBoundingClientRect();
    const ratio = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 1.5;
    return Math.max(this.state.width * Math.sqrt(3) * HEX_SIZE + 120, (this.state.height * 1.5 * HEX_SIZE + 120) * ratio);
  }

  /** 天下视野保持地图中心，宽高适应横竖屏 */
  private showOverview(): void {
    this.view.w = this.overviewWidth();
    this.view.x = (this.state.width - 1) * Math.sqrt(3) * HEX_SIZE / 2 - this.view.w / 2;
    this.view.y = (this.state.height - 1) * 1.5 * HEX_SIZE / 2 - this.view.h / 2;
    this.renderMap();
  }

  /** 聚焦实体所在坐标 */
  private focus(h: Hex): void { const p = hexPixel(h); this.view.x = p.x - this.view.w / 2; this.view.y = p.y - this.view.h / 2; }

  /** 根据当前视口绘制地图，范围层仅在本方行动时出现 */
  private renderMap(): void {
    const rect = this.svg.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const height = this.view.w * rect.height / rect.width;
      this.view.y += (this.view.h - height) / 2; this.view.h = height;
    }
    this.svg.setAttribute('viewBox', `${this.view.x} ${this.view.y} ${this.view.w} ${this.view.h}`);
    this.svg.innerHTML = renderTacticalMap(this.state, this.selection, this.view);
    this.overlayEl = this.svg.querySelector('.tac-overlay');
    this.updateOverlay();
  }

  /** 悬停/待确认军令的覆盖层单独重绘：鼠标移动不重建地格，避免掉帧 */
  private updateOverlay(): void {
    if (this.overlayEl) this.overlayEl.innerHTML = renderTacticalOverlay(this.state, this.selection, this.hoverKey);
  }

  /** 绘制顶栏、即时军情、页签侧栏、军令台与军情实录 */
  private render(): void {
    const s = this.state, game = s.game;
    if (this.selection.army && !s.armies[this.selection.army]) this.selection.army = null;
    this.renderTopinfo();
    this.hint.innerHTML = `<span>${escapeHtml(this.message)}</span><small>${escapeHtml(this.saveMessage)}</small>`;
    this.root.querySelector('[data-ui="threat"]')!.setAttribute('aria-pressed', String(this.selection.threat));
    this.renderMap();
    this.renderSidebar();
    this.renderDeck();
    this.renderLog();
    this.renderRealm();
  }

  /** 顶栏沿用旧版舆图中军帐横匾：主公身份、日期与己方钱粮人口一目了然 */
  private renderTopinfo(): void {
    const s = this.state, game = s.game;
    const f = game.factions[game.playerFaction];
    const mine = factionCities(game, game.playerFaction);
    const sum = (fn: (c: (typeof mine)[number]) => number): number => mine.reduce((t, c) => t + fn(c), 0);
    const lordName = f.name.replace(/军$/, '');
    const lord = Object.values(game.generals).find((general) => general.name === lordName);
    const xun = ['上', '中', '下'][s.turn % 3];
    const phase = game.winner ? '战役结束' : s.phase === 'player' ? '我军行动' : `敌军行动 ${s.aiIndex}/${s.aiArmyIds.length}`;
    this.topinfo.innerHTML = `
      <div class="realm-identity">
        <span class="lord-portrait" role="img" aria-label="主公${escapeHtml(lordName)}" style="--lord-color:${f.color}">${lord ? avatarHTML(lord, f.color, 44) : escapeHtml(lordName.slice(0, 1))}</span>
        <div class="realm-heading">
          <span class="fac"><b>${escapeHtml(lordName)}</b><small>主公</small></span>
          <span class="date-line"><span class="date-badge">${game.year}年 · ${SEASON[game.month - 1]}${game.month}月 · ${xun}旬 · ${phase}</span><span class="realm-chip" data-res="ap" title="行动力：内政、出征各耗 1，每旬回满"><i>令</i><b>${s.realm.ap}/${apMax(s)}</b></span><button class="realm-chip" data-ui="tech" title="技巧值：每月入 ${skillIncome(s)}，点击研发科技"><i>技</i><b>${s.realm.skill}</b></button></span>
        </div>
      </div>
      <div class="realm-resources" aria-label="我方资源总览">
        <div class="resource-group" role="group" aria-label="疆域与军力">
          <span class="res resource-compact" title="占有城池 / 天下城池"><span class="sr-only">城池</span><i class="ri">${icon('city')}</i><b>${mine.length}/${Object.values(game.cities).filter((x) => x.kind === 'city').length}</b></span>
          <span class="res resource-compact" title="总兵力"><span class="sr-only">兵力</span><i class="ri">${icon('attack')}</i><b>${fmtTroops(sum((c) => c.garrison))}</b></span>
        </div>
        <div class="resource-group" role="group" aria-label="钱粮与人口">
          <span class="res resource-compact" title="金钱"><span class="sr-only">金钱</span><i class="ri gold">${icon('coin')}</i><b>${fmtTroops(sum((c) => c.gold))}</b></span>
          <span class="res resource-compact" title="粮草"><span class="sr-only">粮草</span><i class="ri food">${icon('grain')}</i><b>${fmtTroops(sum((c) => c.food))}</b></span>
          <span class="res resource-compact" title="人口"><span class="sr-only">人口</span><i class="ri pop">${icon('people')}</i><b>${fmtPop(sum((c) => c.population))}</b></span>
        </div>
      </div>`;
  }

  // ---------- 右栏：旧版六签侧栏 ----------

  private renderSidebar(): void {
    this.root.querySelectorAll<HTMLElement>('.tabbar [data-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === this.tab);
    });
    const game = this.state.game;
    if (this.tab === 'city') {
      renderCityDetail(this.tabbody, game, this.selection.city, 'normal', (gid) => this.openTacGen(gid), () => {}, { allowMove: false });
    } else if (this.tab === 'gens') {
      renderGensPanel(this.tabbody, game, this.gensView, (patch) => { Object.assign(this.gensView, patch); this.renderSidebar(); }, (gid) => this.openTacGen(gid));
    } else if (this.tab === 'intel') {
      renderIntelPanel(this.tabbody, game, this.intelTab, this.rosterView, (patch) => {
        if (patch.tab) this.intelTab = patch.tab;
        if (patch.roster) Object.assign(this.rosterView, patch.roster);
        this.renderSidebar();
      }, (gid) => this.openTacGen(gid), (cid) => this.pickCity(cid));
    } else if (this.tab === 'treasures') {
      renderTreasuresPanel(this.tabbody, game, (defId) => this.equipPicker(defId), (msg) => { this.message = msg; this.render(); }, () => { this.state.revision++; this.save(); this.render(); });
    } else if (this.tab === 'army') {
      renderArmyPanel(this.tabbody, game, (cid) => this.pickCity(cid));
      this.appendArmySection();
    } else {
      renderDeedsPanel(this.tabbody, game, this.unlockedAwards, this.meta);
    }
  }

  /** 军情页签追加战术模式特有的「我军部队」一览 */
  private appendArmySection(): void {
    const s = this.state, game = s.game;
    const myArmies = Object.values(s.armies).filter(a => a.faction === game.playerFaction);
    this.tabbody.insertAdjacentHTML('beforeend', `<div class="section-title">我军部队（${myArmies.length} 支）</div>${
      myArmies.length
        ? myArmies.map(a => `<div class="mycity-row ${a.id === this.selection.army ? 'me' : ''}" data-select-army="${a.id}" title="点选指挥此队"><span class="mc-name">${a.ap ? '●' : '○'} ${escapeHtml(armyName(s, a))}</span><span class="mc-num">${WEAPONS[a.weapon].icon} ${a.troops.toLocaleString()}</span><span class="mc-morale ${a.morale < 40 ? 'warn-v' : ''}">气${a.morale}</span><span class="mc-food ${a.food < 300 ? 'warn-v' : ''}">粮${a.food}</span></div>`).join('')
        : '<div class="note">尚无在外部队，从己方城池快速出征。</div>'}`);
  }

  /** 情报/军情点城：选中并聚焦该城 */
  private pickCity(cityId: string): void {
    this.selection.city = cityId; this.selection.army = null; this.selection.pending = null;
    this.focus(this.state.cityHex[cityId]);
    this.render();
  }

  private renderDeck(): void {
    const s = this.state, game = s.game;
    const a = this.selection.army ? s.armies[this.selection.army] : undefined;
    const c = this.selection.city ? game.cities[this.selection.city] : undefined;
    const own = a ? a.faction === game.playerFaction : false;
    const active = !!a && own && s.phase === 'player' && a.ap && !game.winner;
    const endturn = `<button class="endturn" data-ui="end" title="结束本旬" aria-label="结束本旬" ${s.phase === 'player' && !game.winner ? '' : 'disabled'}>${icon('stamp')}</button>`;
    const side = `<div class="tac-deck-side">${a && own ? `<button data-ui="auto-army" ${active ? '' : 'disabled'} title="共用 AI 军令委任一步">委任</button>` : ''}<button data-ui="next" title="轮选未行动部队（Tab）">下一队</button>${s.phase === 'ai' ? `<button data-ui="pause">${this.paused ? '继续观看' : '暂停观看'}</button><button data-ui="speed">${this.quick ? '快速观看' : '正常速度'}</button>` : ''}</div>`;

    // 待确认军令预览：确认前仍由核心重新校验
    const pending = this.selection.pending;
    let preview = '';
    if (pending) {
      const error = commandError(s, pending);
      let text = '确认执行此军令';
      if (pending.type === 'army') {
        const army = s.armies[pending.armyId];
        if (pending.action === 'move' && pending.at) { const route = reachable(s, army).get(hexKey(pending.at)); text = `沿标示路径移动 ${route?.path.length ?? 0} 格，消耗 ${route?.cost ?? 0} 移动力。`; }
        else if (['attack', 'tactic'].includes(pending.action) && pending.at) text = attackPreview(s, army, pending.at, pending.action === 'tactic');
        else if (pending.action === 'disrupt' && pending.at) { const enemy = armyAt(s, pending.at); text = `扰乱成功率 ${enemy ? Math.round(strategyChance(s, army, enemy) * 100) : 0}% · 消耗 25 气力与本旬行动`; }
        else text = `${ACTIONS.find(([id]) => id === pending.action)?.[1] ?? '行动'}：消耗本旬行动，确认后生效。`;
      }
      preview = `<div class="command-preview"><span class="command-mode">${escapeHtml(error ?? text)}</span><button class="mini" data-ui="confirm" ${error ? 'disabled' : ''}>确认军令 <kbd>Enter</kbd></button><button class="mini" data-ui="cancel">取消</button></div>`;
    }

    let head: string, controls: string;
    if (a) {
      const g = game.generals[a.officers[0]];
      head = `<div class="command-city"><span class="command-seal">军</span><div><b>${escapeHtml(g.name)}队</b><small>${escapeHtml(game.factions[a.faction].name)} · ${WEAPONS[a.weapon].name}<br/>兵 ${a.troops.toLocaleString()} · 士气 ${a.morale} · 气力 ${a.energy}${a.routed ? ' · 溃退' : ''}</small></div></div>`;
      if (!own) {
        controls = `<div class="command-mode">敌军情报 · 点选己方部队可对其发动攻击<small>主将 ${escapeHtml(g.name)} · 兵 ${a.troops.toLocaleString()}</small></div>${endturn}`;
      } else {
        const cats: [string, IconName, ArmyAction[]][] = [
          ['行动', 'route', ['move', 'attack', 'wait', 'enter']],
          ['战法', 'flag', ['tactic', 'fire', 'discord', 'disrupt', 'rally', 'extinguish']],
          ['工事后方', 'defense', ['build', 'transfer']],
        ];
        const card = (action: ArmyAction): string => {
          const label = ACTIONS.find(([id]) => id === action)?.[1] ?? action;
          const key = ACTIONS.find(([id]) => id === action)?.[2] ?? '';
          const block = active ? this.actionBlock(s, a, action) : '本旬已行动或非我军阶段';
          const text = action === 'tactic' ? WEAPONS[a.weapon].tactic : label;
          return `<button data-action="${action}" ${active && !block ? '' : 'disabled'} class="cmd-card${this.selection.action === action ? ' on' : ''}" title="${escapeHtml(block ?? '点击后点选目标地格')}">${icon(ARMY_ICONS[action])}<span class="cmd-tx"><b>${escapeHtml(text)}</b><small>${key ? `<kbd>${key}</kbd> 快捷键` : '点格执行'}</small></span></button>`;
        };
        const tabs = cats.map(([label, ic]) => `<button type="button" role="tab" data-acat="${label}" aria-selected="${this.armyCat === label}" class="${this.armyCat === label ? 'active' : ''}">${icon(ic)}<span>${label}</span></button>`).join('');
        const groups = cats.map(([label, , actions]) => `<div class="command-group" role="tabpanel" aria-label="${label}" data-acat="${label}"${this.armyCat === label ? '' : ' hidden'}>${actions.map(card).join('')}</div>`).join('');
        // 军令卡与侧按钮、结束本旬同处一行：右侧控件与卡片垂直居中对齐，不随页签行上浮
        controls = `<div class="command-ops"><div class="command-tabs" role="tablist" aria-label="行动分类">${tabs}</div><div class="command-row"><div class="command-groups">${groups}${this.selection.action === 'build' ? `<label class="tac-deck-fac">设施<select id="tac-facility">${Object.entries(FACILITIES).map(([id, f]) => `<option value="${id}" ${id === this.facility ? 'selected' : ''}>${f.name} · ${f.cost}金 · ${f.steps}次行动</option>`).join('')}</select></label>` : ''}</div>${preview}${side}${endturn}</div></div>`;
      }
    } else if (c) {
      const mine = c.owner === game.playerFaction;
      const ready = deployOfficers(s, c.id).length;
      const canAct = s.phase === 'player' && !game.winner;
      head = `<div class="command-city"><span class="command-seal">${mine ? '令' : '察'}</span><div><b>${escapeHtml(c.name)}</b><small>${mine ? `待命 ${ready} 将 · 驻军 ${c.garrison.toLocaleString()}` : '敌境侦察 · 不可下令'}</small></div></div>`;
      if (!mine || c.kind !== 'city') {
        controls = `<div class="command-mode">据点驻防<small>驻军 ${c.garrison.toLocaleString()}${c.reserve > 0 ? ` + 藏兵 ${c.reserve.toLocaleString()}` : ''} · 城防 ${c.defense}</small></div>${endturn}`;
      } else {
        const internal = (action: 'commerce' | 'agriculture' | 'defense' | 'settle' | 'search' | 'treasure' | 'conscript' | 'reserve' | 'recruit', name: string, desc: string, ic: IconName, primary = false): string => {
          const error = commandError(s, { type: 'internal', cityId: c.id, action });
          return `<button data-internal="${action}" ${canAct && !error ? '' : 'disabled'} class="cmd-card${primary ? ' primary' : ''}" title="${escapeHtml(error ?? desc)}">${icon(ic)}<span class="cmd-tx"><b>${name}</b><small>${desc}</small></span></button>`;
        };
        const groups: Record<DeckCat, string> = {
          city: [internal('commerce', '兴商', '商业+', 'commerce'), internal('agriculture', '屯田', '农业+', 'agriculture'), internal('defense', '修城', '城防+', 'defense'), internal('settle', '安民', '粮200', 'people')].join(''),
          search: [internal('search', '访贤', '钱100', 'search'), internal('treasure', '寻宝', '钱150', 'treasure')].join(''),
          military: [
            internal('conscript', '募兵', '钱200·粮150', 'flag'),
            `<button data-ui="train" ${canAct ? '' : 'disabled'} class="cmd-card" title="钱100·粮100 · 改练兵种">${icon('defense')}<span class="cmd-tx"><b>训兵</b><small>改练兵种</small></span></button>`,
            internal('reserve', '藏兵', '钱150·粮150', 'people'),
            `<button data-ui="quick-deploy" ${canAct && ready ? '' : 'disabled'} class="cmd-card primary" title="按推荐武将、兵装与兵力直接出征">${icon('attack')}<span class="cmd-tx"><b>快速出征</b><small>推荐编成</small></span></button>`,
            `<button data-ui="deploy" ${canAct && ready ? '' : 'disabled'} class="cmd-card" title="自定义主将/副将/军师与兵装">${icon('attack')}<span class="cmd-tx"><b>自定义表单</b><small>细调编成</small></span></button>`,
          ].join(''),
          personnel: [internal('recruit', '劝降', '俘在押则可', 'flag'), `<button data-ui="advisor" ${canAct ? '' : 'disabled'} class="cmd-card" title="任免本势力军师">${icon('book')}<span class="cmd-tx"><b>军师</b><small>任免</small></span></button>`].join(''),
          func: [
            `<button data-ui="tab-gens" class="cmd-card" title="打开武将名录">${icon('people')}<span class="cmd-tx"><b>名册</b><small>武将宝物一览</small></span></button>`,
            `<button data-ui="tab-deeds" class="cmd-card" title="查看功业与晋封进度">${icon('award')}<span class="cmd-tx"><b>功业</b><small>晋封进度</small></span></button>`,
          ].join(''),
        };
        const tabs = DECK_CATS.map(([id, label, ic]) => `<button type="button" role="tab" data-cat="${id}" aria-selected="${this.deckCat === id}" class="${this.deckCat === id ? 'active' : ''}">${icon(ic)}<span>${label}</span></button>`).join('');
        const panels = DECK_CATS.map(([id, label]) => `<div class="command-group" role="tabpanel" aria-label="${label}" data-cat="${id}"${this.deckCat === id ? '' : ' hidden'}>${groups[id]}</div>`).join('');
        controls = `<div class="command-ops"><div class="command-tabs" role="tablist" aria-label="军令分类">${tabs}</div><div class="command-row"><div class="command-groups">${panels}</div>${preview}${side}${endturn}</div></div>`;
      }
    } else {
      head = `<div class="command-empty"><span class="command-seal">令</span><div><b>坐镇中原</b><small>点选城池或武将队下达军令</small></div><button class="mini" data-ui="goto">前往许昌</button></div>`;
      controls = `${preview}${side}${endturn}`;
    }
    this.deck.classList.toggle('has-pending', !!pending);
    this.deck.innerHTML = `${head}${controls}`;
    this.deck.querySelector('#tac-facility')?.addEventListener('change', e => { this.facility = (e.target as HTMLSelectElement).value as FacilityKind; this.selection.pending = null; });
  }

  /** 军情实录：旧版底栏木色日志条，战术军情逐条滑入 */
  private renderLog(): void {
    const msgs = this.state.messages.slice(-120);
    this.root.querySelector('#tac-events-sum')!.textContent = msgs.at(-1) ?? '';
    if (this.logDom.length && this.logDom.length === msgs.length && this.logDom[this.logDom.length - 1] === msgs[msgs.length - 1]) return;
    const start = msgs.length - this.logDom.length;
    const continuous = start >= 0 && this.logDom.every((m, i) => msgs[start + i] === m);
    if (this.logDom.length && continuous) {
      for (const m of msgs.slice(start + this.logDom.length)) this.logBody.insertAdjacentHTML('beforeend', `<div class="entry log-in">${escapeHtml(m)}</div>`);
      this.logDom = msgs.slice(start);
      this.logBody.scrollTop = this.logBody.scrollHeight;
      return;
    }
    this.logBody.innerHTML = msgs.map(m => `<div class="entry">${escapeHtml(m)}</div>`).join('');
    this.logDom = msgs;
    this.logBody.scrollTop = this.logBody.scrollHeight;
  }

  /** 左上势力总览：己方城池、武将与资源，点城池定位、点武将看详情 */
  private renderRealm(): void {
    const s = this.state, game = s.game, fid = game.playerFaction;
    const mine = factionCities(game, fid);
    const gens = factionGenerals(game, fid).filter(g => !g.captive && g.debutYear <= game.year);
    const sum = (fn: (c: (typeof mine)[number]) => number): number => mine.reduce((t, c) => t + fn(c), 0);
    const field = Object.values(s.armies).filter(a => a.faction === fid);
    this.root.querySelector('#tac-realm-sum')!.textContent = `${mine.length} 城 · ${gens.length} 将`;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-realm]')) b.setAttribute('aria-selected', String(b.dataset.realm === this.realmTab));
    let body: string;
    if (this.realmTab === 'cities') {
      body = mine.length ? mine.map(c => `<button class="realm-row${c.id === this.selection.city ? ' active' : ''}" data-realm-city="${c.id}"><b>${escapeHtml(c.name)}</b><span>兵 ${fmtTroops(c.garrison)}</span><span>金 ${fmtTroops(c.gold)}</span><span>粮 ${fmtTroops(c.food)}</span></button>`).join('')
        : '<p class="tac-muted">已无城池，尽快以部队夺城。</p>';
    } else if (this.realmTab === 'gens') {
      const where = (gid: string, cityId: string | null): string => {
        if (cityId) return game.cities[cityId]?.name ?? '';
        const a = field.find(x => x.officers.includes(gid));
        return a ? '出征' : '在外';
      };
      const sorted = [...gens].sort((x, y) => Number(x.acted) - Number(y.acted) || (y.lead + y.war + y.int + y.pol) - (x.lead + x.war + x.int + x.pol));
      body = sorted.length ? sorted.map(g => `<button class="realm-row" data-realm-gen="${g.id}"><b>${escapeHtml(g.name)}</b><span>${escapeHtml(where(g.id, g.cityId))}</span><span>统${g.lead} 武${g.war} 智${g.int}</span><span class="${g.acted ? 'tac-muted' : 'realm-ready'}">${g.acted ? '已行动' : '待命'}</span></button>`).join('')
        : '<p class="tac-muted">麾下暂无武将。</p>';
    } else {
      const rows: [string, string][] = [
        ['金钱', fmtTroops(sum(c => c.gold))], ['粮草', fmtTroops(sum(c => c.food))], ['人口', fmtPop(sum(c => c.population))],
        ['城中兵力', fmtTroops(sum(c => c.garrison))], ['野战部队', `${field.length} 队 · ${fmtTroops(field.reduce((n, a) => n + a.troops, 0))}`],
        ['行动力', `${s.realm.ap}/${apMax(s)}（每旬回满）`], ['技巧值', `${s.realm.skill}（月入 ${skillIncome(s)}）`],
        ['已研科技', s.realm.techs.length ? s.realm.techs.map(id => TECHS[id].name).join('、') : '无'],
      ];
      body = `<dl class="realm-res">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${escapeHtml(v)}</dd>`).join('')}</dl><button class="realm-tech-btn" data-ui="tech">研发科技</button>`;
    }
    this.realmBody.innerHTML = body;
  }

  /** 科技树：技巧为根，三支为干，每支三阶顺次展开 */
  private techDialog(): void {
    const s = this.state;
    const total = Object.values(TECHS).length;
    const glyph = { civil: '政', military: '兵', strategy: '谋' };
    const tierName = ['一阶', '二阶', '三阶'];

    const branches = TECH_BRANCHES.map(([branch, label]) => {
      const branchTechs = Object.values(TECHS).filter(t => t.branch === branch).sort((a, b) => a.tier - b.tier);
      const doneCount = branchTechs.filter(t => s.realm.techs.includes(t.id)).length;
      const progress = doneCount === branchTechs.length ? 'complete' : doneCount ? 'active' : 'idle';
      const nodes = branchTechs.map(t => {
        const done = s.realm.techs.includes(t.id);
        const reason = done ? null : researchError(s, t.id);
        const state = done ? 'done' : reason ? 'locked' : 'ready';
        const status = done ? '已研' : !reason ? '可研发' : reason.startsWith('技巧值不足') ? '技巧不足' : '未解锁';
        const requirement = reason && !reason.startsWith('技巧值不足') ? `<span class="tech-require">${escapeHtml(reason)}</span>` : '';
        return `<article class="tech-node tech-${state}">
          <div class="tech-node-top"><span class="tech-tier">${tierName[t.tier - 1]}</span><span class="tech-state">${status}</span></div>
          <b class="tech-name">${escapeHtml(t.name)}</b>
          <p class="tech-desc">${escapeHtml(t.desc)}</p>
          <div class="tech-node-foot"><span class="tech-cost">${t.cost}<small>技巧</small></span>${done ? '<span class="tech-tag">✓ 已研发</span>' : `<button data-tech="${t.id}" ${reason ? 'disabled' : ''} title="${escapeHtml(reason ?? '研发')}">研发</button>`}</div>
          ${requirement}
        </article>`;
      }).join('');
      return `<section class="tech-branch tech-branch-${branch} tech-branch-${progress}">
        <header class="tech-branch-head"><span class="tech-branch-glyph">${glyph[branch]}</span><span class="tech-branch-name"><b>${escapeHtml(label)}</b><small>${doneCount}/${branchTechs.length} 已研</small></span></header>
        <div class="tech-branch-nodes">${nodes}</div>
      </section>`;
    }).join('');

    this.dialog(`<header class="tech-header">
      <div class="tech-heading"><span class="tech-eyebrow">治学 · 传承</span><h1>科技树</h1><p class="tac-muted">每月入 ${skillIncome(s)} 点：每座己城 3 点，军师智力每 20 再加 1。每支须由浅入深依次研发。</p></div>
      <div class="tech-skill-badge"><small>可用技巧</small><b>${s.realm.skill}</b><em>已研 ${s.realm.techs.length}/${total}</em></div>
    </header>
    <div class="tech-board"><div class="tech-tree">
      <div class="tech-root"><span class="tech-root-seal">技</span><b>技巧根本</b><small>由根生枝</small></div>
      ${branches}
    </div>
    <footer class="tech-legend"><span><i class="tech-line done"></i>已研发</span><span><i class="tech-line ready"></i>可研发</span><span><i class="tech-line locked"></i>未解锁</span><em>由根生枝，逐级而进</em></footer></div>`, 'tech-dialog');
  }

  /** 提交研发命令后原地刷新科技树 */
  private research(id: TechId): void {
    this.commit({ type: 'research', tech: id });
    this.techDialog();
  }

  /** 命令确认面板，每次确认前仍由核心重新校验 */
  private preview(command: Command): void {
    this.selection.pending = command; this.pendingRevision = this.state.revision;
    this.message = commandError(this.state, command) ?? '检查路径和代价后，确认军令。';
    this.render();
  }

  /** 地图选择：优先正在执行的军令，其次单位与城池 */
  private selectHex(h: Hex): void {
    const s = this.state, a = this.selection.army ? s.armies[this.selection.army] : undefined;
    const other = armyAt(s, h), cityId = s.tiles[hexKey(h)]?.cityId;
    // 与待确认军令同格时第二次点击直接执行，省去去侧栏找确认按钮
    const pending = this.selection.pending;
    if (pending?.type === 'army' && pending.at && hexKey(pending.at) === hexKey(h)) { this.commit(pending, this.pendingRevision); return; }
    if (a && a.faction === s.game.playerFaction && s.phase === 'player' && a.ap) {
      if (this.selection.action !== 'move' || !other && !cityId) {
        this.preview({ type: 'army', armyId: a.id, action: this.selection.action, at: h, facility: this.facility }); return;
      }
      if (other && other.faction !== a.faction) { this.selection.action = 'attack'; this.preview({ type: 'army', armyId: a.id, action: 'attack', at: h }); return; }
    }
    this.selection.pending = null;
    if (other) { this.selection.army = other.id; this.selection.city = null; this.selection.action = 'move'; }
    else if (cityId) { this.selection.city = cityId; this.selection.army = null; }
    else {
      const f = facilityAt(s, h);
      this.message = `${GROUND_NAMES[s.tiles[hexKey(h)].ground]}${f ? ` · ${FACILITIES[f.kind].name} · 耐久 ${f.hp} · 库粮 ${f.food}` : ''}`;
      // 点空地取消选择：手机没有 Esc 与右键，这是退出指挥态的唯一入口；点到设施只查看信息、不清选择
      if (!f) { this.selection.army = null; this.selection.city = null; }
    }
    this.render();
  }

  /** 可访问模态框，浏览器原生对话框负责焦点约束 */
  private dialog(content: string, className = ''): HTMLDialogElement {
    const dialog = this.root.querySelector<HTMLDialogElement>('.tac-dialog')!;
    dialog.className = `tac-dialog ${className}`.trim();
    dialog.innerHTML = `<button class="tac-dialog-close" data-ui="close-dialog" aria-label="关闭">×</button>${content}`;
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    return dialog;
  }

  /** 武将详情：肖像、五维、特技与佩宝（战术模式只读查阅） */
  private openTacGen(gid: string): void {
    const game = this.state.game, g = game.generals[gid];
    if (!g) return;
    const e = effStats(game, g);
    const fac = g.faction ? game.factions[g.faction] : null;
    const tr = equippedTreasure(game, g);
    const loc = g.dead ? '阵亡' : g.captive ? `囚于${g.cityId ? game.cities[g.cityId].name : '?'}` : g.debutYear > game.year ? `${g.debutYear}年登场` : g.faction === null ? '江湖在野' : g.cityId ? `驻${game.cities[g.cityId].name}` : '无驻地';
    const isAdvisor = !!g.faction && factionAdvisor(game, g.faction)?.id === g.id;
    const bonus = (base: number, v: number): string => (v > base ? `${v}<em class="bonus">+${v - base}</em>` : `${v}`);
    const skills = g.skills.map((id) => SKILLS[id]).filter(Boolean).map((sk) => `<i class="skill" title="${sk.desc}">${sk.name}</i>`).join(' ') || '<span class="tac-muted">未习特技。</span>';
    this.dialog(`<h1>${escapeHtml(g.name)}</h1><div class="tac-gen-head">${portraitSVG(g, { color: fac ? fac.color : null, mood: moodOf(g) })}<div><small>${fac ? escapeHtml(fac.name) : '在野'}${g.captive ? ' · 被俘' : ''}${isAdvisor ? ' · 军师' : ''}</small><p>${loc} · ${RANKS[g.rank]?.name ?? '白身'}</p><p>${isFactionLord(game, g) ? '主公' : `忠诚 ${Math.max(0, g.loyalty)}`} · 功勋 ${g.merit}</p></div></div><div class="tac-gen-stats"><span>统率 ${bonus(g.lead, e.lead)}</span><span>武力 ${bonus(g.war, e.war)}</span><span>智力 ${bonus(g.int, e.int)}</span><span>政治 ${bonus(g.pol, e.pol)}</span><span>魅力 ${g.charm}</span></div><p>${skills}</p>${tr ? `<p class="tac-muted">佩宝：${tr.name} · ${tr.desc}</p>` : ''}${radarSVG({ axes: [{ label: '统率', value: e.lead }, { label: '武力', value: e.war }, { label: '智力', value: e.int }, { label: '政治', value: e.pol }, { label: '魅力', value: g.charm }] })}`);
  }

  /** 佩宝 chooser：府库宝物指定武将佩戴，直接结算并提升版本 */
  private equipPicker(defId: string): void {
    const game = this.state.game, def = TREASURES[defId];
    if (!def) return;
    const cands = factionGenerals(game, game.playerFaction).filter((g) => !g.captive && !g.dead);
    if (!cands.length) { this.message = '麾下无可佩戴的武将'; this.render(); return; }
    const d = this.dialog(`<h1>将「${def.name}」佩给谁</h1><p>${def.desc} · ${def.lore}</p><div class="tac-slot-list">${cands.map((g) => {
      const e = effStats(game, g);
      const cur = equippedTreasure(game, g);
      return `<button data-equip-gid="${g.id}">${g.name} · 统${e.lead} 武${e.war} 智${e.int}${cur ? ` · 现佩 ${cur.name}` : ''}</button>`;
    }).join('')}</div>`);
    d.querySelectorAll<HTMLButtonElement>('[data-equip-gid]').forEach((b) => b.addEventListener('click', () => {
      const r = actEquip(game, b.dataset.equipGid!, defId);
      this.message = r.msg; this.state.revision++; this.save(); this.closeDialog(); this.render();
    }));
  }

  /** 训兵兵种选择：水兵唯江河之城可练，由核心校验 */
  private trainDialog(): void {
    if (!this.selection.city || this.state.phase !== 'player') return;
    const d = this.dialog(`<h1>训兵 · 改练兵种</h1><p>费钱100粮100，至多四成驻军改练为目标兵种；水兵唯江河之滨可练。</p><div class="tac-slot-list">${([['inf', '步兵'], ['cav', '骑兵'], ['arc', '弓兵'], ['nav', '水兵']] as [string, string][]).map(([t, label]) => `<button data-train="${t}">${label}</button>`).join('')}</div>`);
    d.querySelectorAll<HTMLButtonElement>('[data-train]').forEach((b) => b.addEventListener('click', () => {
      this.closeDialog();
      this.commit({ type: 'internal', cityId: this.selection.city!, action: 'train', troop: b.dataset.train as 'inf' });
    }));
  }

  /** 出征表单使用现存兵源、真实官职和三席 */
  private deployDialog(): void {
    const cityId = this.selection.city;
    if (!cityId || this.state.phase !== 'player') return;
    const s = this.state, city = s.game.cities[cityId], officers = deployOfficers(s, cityId), suggested = suggestDeployment(s, cityId);
    const options = officers.map(g => `<option value="${g.id}">${escapeHtml(g.name)} · 统${g.lead} 武${g.war} 智${g.int} · 领兵${commandCapOf(g)}</option>`).join('');
    const dialog = this.dialog(`<h1>${escapeHtml(city.name)} · 编队出征</h1><p>每支部队单独占格、单独行动；留守武将可继续经营城池。</p><form id="tac-deploy-form"><label class="tac-field">主将<select name="leader" required>${options}</select></label><label class="tac-field">副将<select name="deputy"><option value="">不配置</option>${options}</select></label><label class="tac-field">军师<select name="advisor"><option value="">不配置</option>${options}</select></label><label class="tac-field">兵装<select name="weapon">${Object.entries(WEAPONS).map(([id, w]) => `<option value="${id}" ${id === suggested?.weapon ? 'selected' : ''}>${w.name} · 兵源 ${city.mix[w.source]}${w.cost ? ` · 器械 ${w.cost} 金` : ''}</option>`).join('')}</select></label><div class="tac-form-row"><label class="tac-field">兵力<input name="troops" type="number" min="1000" step="1" value="${Math.max(1000, suggested?.troops ?? 1000)}" required/></label><label class="tac-field">携粮<input name="food" type="number" min="0" step="1" value="${Math.min(city.food, Math.ceil((suggested?.troops ?? 1000) / 100) * 6)}" required/></label></div><label class="tac-field">出城位置<select name="exit"></select></label><p class="tac-form-error" role="alert"></p><button type="submit" class="tac-primary tac-full">确认出征</button></form>`);
    const form = dialog.querySelector<HTMLFormElement>('form')!;
    const leader = form.elements.namedItem('leader') as HTMLSelectElement;
    if (suggested) leader.value = suggested.officer.id;
    const weapon = form.elements.namedItem('weapon') as HTMLSelectElement;
    const exit = form.elements.namedItem('exit') as HTMLSelectElement;
    const update = (): void => { exit.innerHTML = deployTiles(this.state, cityId, weapon.value as Weapon).map(h => `<option value="${hexKey(h)}">${h.q}, ${h.r} · ${GROUND_NAMES[this.state.tiles[hexKey(h)].ground]}</option>`).join(''); };
    weapon.addEventListener('change', update); update();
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
      if (this.state.armies[id]) { this.selection = { ...this.selection, army: id, city: null, action: 'move', pending: null }; this.focus(this.state.armies[id]); this.render(); }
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
      .filter((g) => !g.captive && g.debutYear <= game.year)
      .sort((a, b) => {
        const ea = effStats(game, a), eb = effStats(game, b);
        return eb.lead + eb.int - (ea.lead + ea.int) || a.id.localeCompare(b.id);
      });
    const dialog = this.dialog(`<h1>势力军师</h1><p>现行军师：${cur ? `${cur.name}（${appointed === cur.id ? '所任' : '自动推举'}）` : '无'}。军师建议使访贤、寻宝成功率 +${(advisorFavor(game, fid) * 100).toFixed(1)}%，月结每城依军师智力入粮 +${advisorProvision(game, fid)}。任的新军师即覆盖自动推举；免职还归自动。</p><div class="tac-slot-list">${cands.map((g) => {
      const e = effStats(game, g);
      return `<button data-advisor="${g.id}" ${appointed === g.id ? 'disabled' : ''}>${g.name} · 统${e.lead} 智${e.int}${cur?.id === g.id ? ' · 现行' : ''}</button>`;
    }).join('')}</div>${appointed ? '<button data-advisor-dismiss>免军师（还归自动推举）</button>' : ''}`);
    dialog.querySelectorAll<HTMLButtonElement>('[data-advisor]').forEach((b) =>
      b.addEventListener('click', () => { this.closeDialog(); this.commit({ type: 'advisor', generalId: b.dataset.advisor! }); }),
    );
    dialog.querySelector('[data-advisor-dismiss]')?.addEventListener('click', () => { this.closeDialog(); this.commit({ type: 'advisor', generalId: null }); });
  }

  /** 存档槽对话框，不覆盖其他槽 */
  private slots(load: boolean): void {
    const d = this.dialog(`<h1>${load ? '读取' : '保存'}战局</h1><p>手动档独立于自动档；读档将替换当前局面。</p><div class="tac-slot-list">${[1, 2, 3].map(n => `<button data-slot="${n}">手动存档 ${n}</button>`).join('')}</div><p class="tac-form-error" role="alert"></p>`);
    d.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach(b => b.addEventListener('click', () => {
      if (load) {
        try {
          const state = loadGame(window.localStorage, b.dataset.slot!);
          if (!state) throw new Error('此存档槽为空');
          if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
          this.state = state; this.selection.pending = null; this.paused = false; this.message = '已恢复手动存档'; this.save();
        } catch (error) { d.querySelector('.tac-form-error')!.textContent = error instanceof Error ? error.message : '读档失败'; return; }
      } else this.save(b.dataset.slot!);
      this.closeDialog(); this.render(); this.scheduleAi();
    }));
  }

  /** 导入前完整校验；确认后才替换当前局面 */
  private importFile = async (event: Event): Promise<void> => {
    const input = event.target as HTMLInputElement, file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > 12_000_000) throw new Error('文件超过 12MB');
      const state = deserialize(await file.text());
      const d = this.dialog(`<h1>导入战局</h1><p>${state.game.year}年${state.game.month}月 · 第${state.turn + 1}旬。导入将替换当前局面。</p><button id="tac-import-confirm" class="tac-primary">确认导入</button>`);
      d.querySelector('#tac-import-confirm')!.addEventListener('click', () => {
        if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
        this.state = state; this.selection.pending = null; this.paused = false; this.save(); this.closeDialog(); this.render(); this.scheduleAi();
      });
    } catch (error) { this.message = `导入失败：${error instanceof Error ? error.message : '无效文件'}`; this.render(); }
    input.value = '';
  };

  /** 该部队不可用的行动及原因；禁用并给出原因，避免进入死路军令 */
  private actionBlock(s: TacticalState, a: Army, action: ArmyAction): string | null {
    if (a.morale <= 0 && !['move', 'enter', 'wait'].includes(action)) return '部队已溃退，只能移动、入驻或待命';
    const advisor = !!a.officers[2];
    if (!advisor && ['fire', 'discord', 'disrupt', 'rally', 'extinguish'].includes(action)) return '需要军师席';
    if (action === 'fire' && !hasSkill(s, a, 'huoji', 'advisor')) return '军师没有火计特技';
    if (action === 'discord' && !hasSkill(s, a, 'lijian', 'advisor')) return '军师没有离间特技';
    if (action === 'disrupt' && !hasSkill(s, a, 'qimou', 'advisor')) return '军师没有奇谋特技';
    if (action === 'tactic' && (a.energy < 20 || a.morale < 20 || a.disrupted > 0)) return '战法需要 20 气力、20 士气且未受扰乱';
    if (action === 'build' && a.weapon === 'ship') return '舟师不能修筑';
    if (action === 'transfer' && a.food <= 0) return '本队没有携带粮草';
    return null;
  }

  /** 快速出征：按自动建议的武将、兵装与兵力直接出征 */
  private quickDeploy(): void {
    const cityId = this.selection.city;
    if (!cityId || this.state.phase !== 'player') return;
    const s = this.state, city = s.game.cities[cityId], sug = suggestDeployment(s, cityId);
    if (!sug) { this.message = '此城暂无可用武将或兵源，请用自定义表单。'; this.render(); return; }
    const command: Command = { type: 'deploy', cityId, officers: [sug.officer.id], weapon: sug.weapon, troops: sug.troops, food: Math.min(city.food, Math.ceil(sug.troops / 100) * 6), at: sug.at };
    const error = commandError(s, command);
    if (error) { this.message = `快速出征：${error}。请用自定义表单。`; this.render(); return; }
    const id = `army-${s.nextId}`;
    this.commit(command);
    if (this.state.armies[id]) { this.selection = { ...this.selection, army: id, city: null, action: 'move', pending: null }; this.focus(this.state.armies[id]); this.render(); }
  }

  /** 委任单步共用 AI 军令，不自动结算整场战斗 */
  private autoArmy(): void {
    const a = this.selection.army ? this.state.armies[this.selection.army] : undefined;
    if (a && a.faction === this.state.game.playerFaction && this.state.phase === 'player') this.commit(chooseArmyCommand(this.state, a));
  }

  /** 轮选未行动部队并定位 */
  private nextArmy(): void {
    const list = Object.values(this.state.armies).filter(a => a.faction === this.state.game.playerFaction && a.ap);
    if (!list.length) { this.message = '没有待行动的在外部队，可结束本旬'; this.render(); return; }
    const index = list.findIndex(a => a.id === this.selection.army);
    const a = list[(index + 1) % list.length];
    this.setPanelOpen(false); this.selection.army = a.id; this.selection.city = null; this.selection.action = 'move'; this.selection.pending = null; this.focus(a); this.render();
  }

  /** 手机详情按需展开，返回地图后恢复完整操作空间 */
  private setPanelOpen = (open: boolean): void => {
    this.root.classList.toggle('tac-panel-open', open);
    this.root.querySelector('[data-ui="panel-toggle"]')?.setAttribute('aria-expanded', String(open));
  };

  /** 所有按钮从稳定根节点代理 */
  private handleClick = (event: MouseEvent): void => {
    const el = event.target instanceof Element ? event.target : null;
    if (!el || el.closest('.highlight-dialog')) return;
    if (this.svg.contains(el) && Date.now() < this.suppressMapClickUntil) return;
    const tile = el.closest<SVGGElement>('[data-hex]');
    if (tile) { if (this.dragMoved) { this.dragMoved = false; return; } const [q, r] = tile.dataset.hex!.split(',').map(Number); this.selectHex({ q, r }); return; }
    const tabButton = el.closest<HTMLElement>('[data-tab]');
    if (tabButton) { this.tab = tabButton.dataset.tab as TacTab; this.renderSidebar(); return; }
    // 分类页签只在页签列表内匹配，避免军令卡片被所在分组容器的 data-cat 截获
    const catButton = el.closest<HTMLElement>('.command-tabs [data-cat]');
    if (catButton) { this.deckCat = catButton.dataset.cat as DeckCat; this.render(); return; }
    const acatButton = el.closest<HTMLElement>('.command-tabs [data-acat]');
    if (acatButton) { this.armyCat = acatButton.dataset.acat!; this.render(); return; }
    const realmTab = el.closest<HTMLElement>('[data-realm]');
    if (realmTab) { this.realmTab = realmTab.dataset.realm as typeof this.realmTab; this.renderRealm(); return; }
    const realmCity = el.closest<HTMLElement>('[data-realm-city]');
    if (realmCity) { this.tab = 'city'; this.pickCity(realmCity.dataset.realmCity!); return; }
    const realmGen = el.closest<HTMLElement>('[data-realm-gen]');
    if (realmGen) { this.openTacGen(realmGen.dataset.realmGen!); return; }
    const techButton = el.closest<HTMLButtonElement>('[data-tech]');
    if (techButton && !techButton.disabled) { this.research(techButton.dataset.tech as TechId); return; }
    const armyButton = el.closest<HTMLElement>('[data-select-army]');
    if (armyButton) { const a = this.state.armies[armyButton.dataset.selectArmy!]; this.setPanelOpen(false); this.selection.army = a.id; this.selection.city = null; this.selection.action = 'move'; this.selection.pending = null; this.focus(a); this.render(); return; }
    const action = el.closest<HTMLButtonElement>('[data-action]');
    if (action && !action.disabled) {
      this.selection.action = action.dataset.action as ArmyAction; this.selection.pending = null;
      if (this.selection.action === 'wait' && this.selection.army) this.preview({ type: 'army', armyId: this.selection.army, action: 'wait' });
      else { this.message = `已选择${action.querySelector('b')?.textContent ?? ''}，请点击目标地格`; this.render(); }
      return;
    }
    const internal = el.closest<HTMLElement>('[data-internal]');
    if (internal && this.selection.city) { this.commit({ type: 'internal', cityId: this.selection.city, action: internal.dataset.internal as 'commerce' }); return; }
    const button = el.closest<HTMLElement>('[data-ui]');
    if (!button || (button as HTMLButtonElement).disabled) return;
    switch (button.dataset.ui) {
      case 'sound': sfx.toggleMute(); button.textContent = sfx.isMuted ? '开启声音' : '关闭声音'; button.setAttribute('aria-pressed', String(!sfx.isMuted)); break;
      case 'panel-toggle': this.setPanelOpen(!this.root.classList.contains('tac-panel-open')); break;
      case 'panel-close': this.setPanelOpen(false); break;
      case 'confirm': if (this.selection.pending) this.commit(this.selection.pending, this.pendingRevision); break;
      case 'cancel': this.selection.pending = null; this.selection.action = 'move'; this.render(); break;
      case 'deploy': this.deployDialog(); break;
      case 'advisor': this.advisorDialog(); break;
      case 'tech': this.techDialog(); break;
      case 'quick-deploy': this.quickDeploy(); break;
      case 'close-dialog': this.closeDialog(); break;
      case 'end': {
        const count = Object.values(this.state.armies).filter(a => a.faction === this.state.game.playerFaction && a.ap).length;
        if (count) { const d = this.dialog(`<h1>结束本旬？</h1><p>还有 ${count} 支部队可以行动。结束后敌军将移动、攻击，随后结算粮草。</p><button id="tac-end-confirm" class="tac-primary">仍然结束本旬</button>`); d.querySelector('#tac-end-confirm')!.addEventListener('click', () => { this.closeDialog(); this.commit({ type: 'end' }); }); }
        else this.commit({ type: 'end' });
        break;
      }
      case 'next': this.nextArmy(); break;
      case 'pause': this.paused = !this.paused; this.render(); this.scheduleAi(); break;
      case 'speed': this.quick = !this.quick; this.render(); break;
      case 'auto-army': this.autoArmy(); break;
      case 'goto': this.selection.city = 'xuchang'; this.selection.army = null; this.focus(this.state.cityHex.xuchang); this.render(); break;
      case 'tab-gens': this.tab = 'gens'; this.renderSidebar(); break;
      case 'tab-deeds': this.tab = 'deeds'; this.renderSidebar(); break;
      case 'zoom-in': this.zoom(.8); break;
      case 'zoom-out': this.zoom(1.25); break;
      case 'overview': this.showOverview(); break;
      case 'focus': this.view.w = this.defaultViewWidth(); this.view.h = 760; this.focus(this.selection.army ? this.state.armies[this.selection.army] : this.state.cityHex[this.selection.city ?? 'xuchang']); this.renderMap(); break;
      case 'threat': this.selection.threat = !this.selection.threat; this.render(); break;
      case 'save': this.slots(false); break;
      case 'load': this.slots(true); break;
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
      case 'new': {
        const d = this.dialog('<h1>开启新战役？</h1><p>当前自动存档将被替换。需要保留时先保存到手动槽或导出。</p><button id="tac-new-confirm" class="tac-primary">开启新战役</button>');
        d.querySelector('#tac-new-confirm')!.addEventListener('click', () => { if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; } this.meta.runs += 1; saveMeta(this.meta); this.state = createTacticalGame(undefined, this.scenario); this.selection.army = null; this.selection.city = 'xuchang'; this.selection.pending = null; this.paused = false; this.focus(this.state.cityHex.xuchang); this.save(); this.closeDialog(); this.render(); }); break;
      }
      case 'help': this.dialog('<h1>亲自指挥每一支部队</h1><ol><li>选择许昌或陈留，点军令台「快速出征」一键按推荐武将与兵力出征；细调用「自定义表单」。</li><li>点选武将队，悬停绿色范围内地格即预览路线与移动消耗；点击生成军令，再点同一格或按 Enter 执行。</li><li>直接点敌军可预览伤亡、推击和反击，也可先选攻击或战法再点目标。右键取消当前军令。</li><li>每旬可分段移动，主动行动后不能再移动。进入敌近战控制区立即停止。</li><li>城防和守军清零后，用相邻陆军执行“入驻 / 占领”。</li><li>三旬一月；驻城内政每将每月一次。部队携粮不足会掉士气和逃兵。</li></ol><p>手机单指点选或拖图、双指缩放；点击「详情」查看城池与武将，收起后返回地图；目标预览后按「执行」。桌面滚轮缩放，拖动地图平移；M 移动、A 攻击、T 战法、Tab 下一队、Enter 确认、Esc 取消。右栏六签查阅城池/武将/情报/宝物/军情/功业，底栏军令台下达军令。</p><p>当前地图为抽象六角舆图，全图情报公开。无城超过六旬将败北。军师须配置在第三席；火计需要火计特技，扰乱需要奇谋。</p>'); break;
    }
  };

  /** 缩放保持当前中心 */
  private zoom(factor: number): void {
    const width = Math.max(260, Math.min(this.overviewWidth(), this.view.w * factor)), ratio = width / this.view.w;
    this.view.x += (this.view.w - width) / 2; this.view.y += (this.view.h - this.view.h * ratio) / 2;
    this.view.w = width; this.view.h *= ratio; this.renderMap();
  }
  /** 滚轮只在战场内拦截 */
  private wheel = (event: WheelEvent): void => { event.preventDefault(); this.zoom(event.deltaY > 0 ? 1.12 : .89); };
  /** 拖拽阈值区分选格和平移 */
  private pointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    const entity = event.target instanceof Element ? event.target.closest<SVGElement>('.tac-entity, .tac-far-city') : null;
    const key = entity?.dataset.hex;
    this.pointerEntity = key ? { q: Number(key.split(',')[0]), r: Number(key.split(',')[1]) } : null;
    this.svg.setPointerCapture?.(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size === 2) { const [a, b] = [...this.pointers.values()]; this.pinchDistance = Math.hypot(b.x - a.x, b.y - a.y); this.drag = null; this.dragMoved = true; return; }
    this.dragMoved = false; this.drag = { x: event.clientX, y: event.clientY, view: { ...this.view }, moved: false };
  };
  /** 地图平移不提交游戏命令 */
  private pointerMove = (event: PointerEvent): void => {
    if (this.pointers.has(event.pointerId)) this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()], distance = Math.hypot(b.x - a.x, b.y - a.y);
      if (this.pinchDistance > 0 && distance > 0) this.zoom(this.pinchDistance / distance);
      this.pinchDistance = distance; return;
    }
    if (!this.drag) return;
    const dx = event.clientX - this.drag.x, dy = event.clientY - this.drag.y;
    if (!this.drag.moved && Math.hypot(dx, dy) < 6) return;
    this.drag.moved = true; this.dragMoved = true;
    const rect = this.svg.getBoundingClientRect(), scale = Math.max(this.view.w / Math.max(1, rect.width), this.view.h / Math.max(1, rect.height));
    this.view.x = this.drag.view.x - dx * scale; this.view.y = this.drag.view.y - dy * scale;
    this.renderMap();
  };
  /** 完成平移，后续 click 不触发军令 */
  private pointerUp = (event: PointerEvent): void => {
    const tracked = this.pointers.has(event.pointerId);
    const tap = tracked && !!this.drag && !this.dragMoved && event.type !== 'pointercancel';
    this.pointers.delete(event.pointerId);
    this.drag = null;
    this.pinchDistance = 0;
    if (this.svg.hasPointerCapture?.(event.pointerId)) this.svg.releasePointerCapture(event.pointerId);
    if (!tracked) return;
    // 在持久 SVG 上完成选格，避免触摸隐式捕获指向已被重绘移除的地格。
    this.suppressMapClickUntil = Date.now() + 700;
    if (tap) {
      const rect = this.svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const at = this.pointerEntity ?? pixelToHex(this.view.x + (event.clientX - rect.left) * this.view.w / rect.width,
        this.view.y + (event.clientY - rect.top) * this.view.h / rect.height);
      if (this.state.tiles[hexKey(at)]) this.selectHex(at);
    }
    // 双指缩放抬起一指后，剩余手指继续平移，不成为一次点击。
    if (this.pointers.size === 1) {
      const [point] = this.pointers.values();
      this.drag = { ...point, view: { ...this.view }, moved: true };
      this.dragMoved = true;
    }
  };
  /** 悬停预览：选中部队时直接画出光标所在地格的路线 */
  private pointerOver = (event: PointerEvent): void => {
    if (this.drag || event.pointerType === 'touch') return;
    const el = event.target instanceof Element ? event.target.closest<SVGGElement>('[data-hex]') : null;
    const key = el?.dataset.hex ?? null;
    if (key !== this.hoverKey) { this.hoverKey = key; this.updateOverlay(); }
  };
  private pointerLeave = (): void => { if (this.hoverKey !== null) { this.hoverKey = null; this.updateOverlay(); } };
  /** 右键：先取消待确认军令，无军令时取消选择 */
  private contextMenu = (event: MouseEvent): void => {
    event.preventDefault();
    if (this.selection.pending) { this.selection.pending = null; this.selection.action = 'move'; this.message = '已取消此军令'; this.render(); }
    else this.clearSelection();
  };
  /** 键盘与按钮共用相同的预览、提交路径 */
  private keyDown = (event: KeyboardEvent): void => {
    if (this.disposed || this.root.querySelector('dialog[open]') || event.target instanceof Element && event.target.matches('input,select,textarea')) return;
    if (event.key === 'Escape') {
      const more = this.root.querySelector('#tac-top-more') as HTMLDetailsElement | null;
      if (more?.open) { more.open = false; more.querySelector('summary')?.focus(); return; }
      if (this.selection.pending) { this.selection.pending = null; this.selection.action = 'move'; this.render(); } else this.clearSelection();
      return;
    }
    if (event.key === 'Enter') {
      if (this.selection.pending) { event.preventDefault(); this.commit(this.selection.pending, this.pendingRevision); }
      else if (event.target instanceof Element && event.target.hasAttribute('data-hex')) { event.preventDefault(); const [q, r] = event.target.getAttribute('data-hex')!.split(',').map(Number); this.selectHex({ q, r }); }
      return;
    }
    if (event.key === 'Tab' && !event.shiftKey && (event.target === document.body || this.svg.contains(event.target as Node))) { event.preventDefault(); this.nextArmy(); return; }
    const action = ({ m: 'move', a: 'attack', t: 'tactic', b: 'build', ' ': 'wait' } as Record<string, ArmyAction>)[event.key.toLowerCase()];
    if (action && this.selection.army) { event.preventDefault(); this.selection.action = action; this.selection.pending = null; if (action === 'wait') this.preview({ type: 'army', armyId: this.selection.army, action: 'wait' }); else this.render(); }
  };
}

/** 军令台行动卡片图标 */
const ARMY_ICONS: Record<ArmyAction, 'route' | 'attack' | 'hourglass' | 'flag' | 'grain' | 'people' | 'legend' | 'award' | 'refresh' | 'defense' | 'coin' | 'city'> = {
  move: 'route', attack: 'attack', wait: 'hourglass', tactic: 'flag', fire: 'grain', discord: 'people',
  disrupt: 'legend', rally: 'award', extinguish: 'refresh', build: 'defense', transfer: 'coin', enter: 'city',
};
