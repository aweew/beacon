import { commandCapOf } from '../../core/engine';
import { advanceAi, chooseArmyCommand } from '../../core/tactical/turn';
import { applyCommand, commandError } from '../../core/tactical/commands';
import { armyName, attackPreview, strategyChance } from '../../core/tactical/combat';
import { armyAt, facilityAt, hexKey, hexPixel, reachable } from '../../core/tactical/grid';
import { deserialize, loadGame, saveGame, serialize } from '../../core/tactical/state';
import { createTacticalGame, deployOfficers, deployTiles, suggestDeployment } from '../../core/tactical/world';
import { FACILITIES, WEAPONS, type ArmyAction, type Command, type FacilityKind, type Hex, type TacticalState, type Weapon } from '../../core/tactical/types';
import { escapeHtml } from '../labels';
import { portraitSVG } from '../portrait';
import { GROUND_NAMES, renderTacticalMap, type MapSelection, type Viewport } from './map';

const ACTIONS: [ArmyAction, string, string][] = [['move', '移动', 'M'], ['attack', '攻击', 'A'], ['tactic', '战法', 'T'], ['fire', '火计', ''], ['discord', '离间', ''], ['disrupt', '扰乱', ''], ['rally', '鼓舞', ''], ['extinguish', '灭火', ''], ['build', '修筑', 'B'], ['transfer', '交粮', ''], ['enter', '入驻 / 占领', ''], ['wait', '待命', 'Space']];

/** 战术模式控制器：命令提交后保存与绘图，界面不结算伤亡 */
export class TacticalController {
  private state: TacticalState;
  private selection: MapSelection = { army: null, city: 'xuchang', action: 'move', pending: null, threat: false };
  private view: Viewport = { x: 0, y: 0, w: 1150, h: 760 };
  private pendingRevision = 0;
  private message = '选择己方城市编队出征，或点击地图上的武将队。';
  private saveMessage = '自动存档就绪';
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private paused = false;
  private quick = false;
  private disposed = false;
  private drag: { x: number; y: number; view: Viewport; moved: boolean } | null = null;
  private dragMoved = false;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchDistance = 0;
  private facility: FacilityKind = 'barrier';
  private svg!: SVGSVGElement;
  private sidebar!: HTMLElement;
  private status!: HTMLElement;
  private resizeObserver: ResizeObserver | null = null;

  constructor(private root: HTMLElement) {
    try { this.state = loadGame(window.localStorage) ?? createTacticalGame(); }
    catch (error) { this.state = createTacticalGame(); this.saveMessage = `未读取自动档：${error instanceof Error ? error.message : '存储不可用'}。当前为新局，原档未覆盖。`; }
    this.view.w = this.defaultViewWidth();
    this.mount();
    this.focus(this.state.cityHex.xuchang);
    this.render();
    this.scheduleAi();
  }

  /** 默认视野宽度：手机竖屏近观、横屏兼顾横向战场、桌面/平板保持全局尺度。
   *  以短边判断紧凑视口，横屏旋转后无需重载即按新取向取默认值。 */
  private defaultViewWidth(): number {
    if (Math.min(window.innerWidth, window.innerHeight) >= 520) return 800;
    return window.innerWidth > window.innerHeight ? 560 : 360;
  }

  /** 挂载持久 SVG 与命令侧栏，重绘不会累积监听器 */
  private mount(): void {
    this.root.className = 'tactical-app';
    this.root.innerHTML = `<header class="tac-header"><a class="tac-brand" href="./">烽火逐鹿<small>武将战术 · 天下同图</small></a><div id="tac-date"></div><div class="tac-header-actions"><button data-ui="save">保存</button><button data-ui="load">读档</button><details class="tac-menu"><summary>更多</summary><div><button data-ui="export">导出存档</button><label class="tac-import">导入存档<input type="file" id="tac-import" accept="application/json,.json"/></label><button data-ui="help">操作说明</button><button data-ui="new">新战役</button><a href="?mode=classic">旧版城市模式</a></div></details></div></header>
      <main class="tac-main"><section class="tac-map-area" aria-label="天下战场"><svg class="tac-map" aria-label="六角战术地图"></svg><div class="tac-map-caption"><b>天下舆图</b><span>选将显网格 · 出城见武将</span></div><div class="tac-map-tools"><button data-ui="zoom-in" aria-label="放大">＋</button><button data-ui="zoom-out" aria-label="缩小">−</button><button data-ui="focus">定位</button><button data-ui="overview">天下</button><button data-ui="deselect" aria-label="取消选择武将或城池">取消选择</button><button data-ui="threat" aria-pressed="false">敌射界</button></div><div class="tac-map-key"><span>● 己军</span><span>◆ 敌军</span><span>虚线：可达格 / 敌射界</span><span>数字：移动消耗</span></div></section><aside class="tac-sidebar" aria-label="指挥面板"></aside></main>
      <footer class="tac-footer"><div class="tac-status" role="status" aria-live="polite"></div><div class="tac-footer-actions"><button data-ui="next">下一队 <kbd>Tab</kbd></button><button data-ui="pause" hidden>暂停观看</button><button data-ui="speed" hidden>正常速度</button><button class="tac-primary" data-ui="end">结束本旬</button></div></footer><dialog class="tac-dialog"></dialog>`;
    this.svg = this.root.querySelector('.tac-map')!;
    this.sidebar = this.root.querySelector('.tac-sidebar')!;
    this.status = this.root.querySelector('.tac-status')!;
    this.root.addEventListener('click', this.handleClick);
    this.root.querySelector('#tac-import')!.addEventListener('change', this.importFile);
    this.svg.addEventListener('wheel', this.wheel, { passive: false });
    this.svg.addEventListener('pointerdown', this.pointerDown);
    this.svg.addEventListener('pointermove', this.pointerMove);
    this.svg.addEventListener('pointerup', this.pointerUp);
    this.svg.addEventListener('pointercancel', this.pointerUp);
    window.addEventListener('keydown', this.keyDown);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.renderMap());
      this.resizeObserver.observe(this.svg);
    }
  }

  /** 释放定时器和全局事件，供测试或切换页面调用 */
  destroy(): void {
    this.disposed = true;
    if (this.aiTimer) clearTimeout(this.aiTimer);
    window.removeEventListener('keydown', this.keyDown);
    this.root.removeEventListener('click', this.handleClick);
    this.resizeObserver?.disconnect();
  }

  /** 保存失败独立显示，不把运行成功冒充落盘成功 */
  private save(slot = 'auto'): void {
    try { saveGame(this.state, window.localStorage, slot); this.saveMessage = slot === 'auto' ? '已自动保存' : `已保存到手动槽 ${slot}`; }
    catch (error) { this.saveMessage = `尚未保存：${error instanceof Error ? error.message : '存储失败'}，请导出存档`; }
  }

  /** 提交一条军令并保留错误时的原始状态 */
  private commit(command: Command, revision = this.state.revision): void {
    const result = applyCommand(this.state, command, revision);
    this.message = result.message;
    if (result.ok) { this.state = result.state; this.selection.pending = null; this.save(); }
    this.render(); this.scheduleAi();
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
    return Math.max(this.state.width * Math.sqrt(3) * 32 + 120, (this.state.height * 48 + 120) * ratio);
  }

  /** 天下视野保持地图中心，宽高适应横竖屏 */
  private showOverview(): void {
    this.view.w = this.overviewWidth();
    this.view.x = (this.state.width - 1) * Math.sqrt(3) * 16 - this.view.w / 2;
    this.view.y = (this.state.height - 1) * 24 - this.view.h / 2;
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
  }

  /** 绘制日期、部队详情与即时军情 */
  private render(): void {
    const s = this.state, game = s.game;
    if (this.selection.army && !s.armies[this.selection.army]) this.selection.army = null;
    this.root.querySelector('#tac-date')!.innerHTML = `<b>${game.year} 年 ${game.month} 月${['上', '中', '下'][s.turn % 3]}旬</b><span>${s.phase === 'player' ? '我军行动' : `敌军行动 ${s.aiIndex}/${s.aiArmyIds.length}`}${game.winner ? ' · 战役结束' : ''}</span>`;
    this.status.innerHTML = `<span>${escapeHtml(this.message)}</span><small>${escapeHtml(this.saveMessage)}</small>`;
    this.root.querySelector<HTMLButtonElement>('[data-ui="end"]')!.disabled = s.phase !== 'player' || !!game.winner;
    const pause = this.root.querySelector<HTMLButtonElement>('[data-ui="pause"]')!;
    pause.hidden = s.phase !== 'ai'; pause.textContent = this.paused ? '继续观看' : '暂停观看';
    const speed = this.root.querySelector<HTMLButtonElement>('[data-ui="speed"]')!;
    speed.hidden = s.phase !== 'ai'; speed.textContent = this.quick ? '快速观看' : '正常速度';
    this.root.querySelector('[data-ui="threat"]')!.setAttribute('aria-pressed', String(this.selection.threat));
    this.renderMap();
    const a = this.selection.army ? s.armies[this.selection.army] : undefined;
    const c = this.selection.city ? game.cities[this.selection.city] : undefined;
    if (a) {
      const g = game.generals[a.officers[0]], own = a.faction === game.playerFaction, active = own && s.phase === 'player' && a.ap && !game.winner;
      this.sidebar.innerHTML = `<div class="tac-detail-heading">${portraitSVG(g, { color: game.factions[a.faction].color })}<div><small>${escapeHtml(game.factions[a.faction].name)} · ${WEAPONS[a.weapon].name}</small><h1>${escapeHtml(g.name)}队</h1><span>${a.ap ? '● 尚可行动' : '○ 本旬已行动'}${a.morale === 0 ? ' · 溃退' : ''}</span></div></div><div class="tac-stats"><div><small>兵力</small><b>${a.troops.toLocaleString()}</b></div><div><small>移动</small><b>${a.mp} <i>/ ${WEAPONS[a.weapon].mp}</i></b></div><div><small>士气</small><b>${a.morale}</b></div><div><small>气力</small><b>${a.energy}</b></div><div><small>携粮</small><b>${a.food}</b></div><div><small>射程</small><b>${WEAPONS[a.weapon].min}–${WEAPONS[a.weapon].max}</b></div></div><p class="tac-officers">${a.officers.map((id, i) => `${['主将', '副将', '军师'][i]} ${escapeHtml(game.generals[id].name)}`).join(' · ')}</p>${own ? `<div class="tac-actions">${ACTIONS.map(([action, label, key]) => `<button data-action="${action}" ${active ? '' : 'disabled'} class="${this.selection.action === action ? 'active' : ''}">${action === 'tactic' ? WEAPONS[a.weapon].tactic : label}${key ? `<kbd>${key}</kbd>` : ''}</button>`).join('')}</div>${this.selection.action === 'build' ? `<label class="tac-field">设施<select id="tac-facility">${Object.entries(FACILITIES).map(([id, f]) => `<option value="${id}" ${id === this.facility ? 'selected' : ''}>${f.name} · ${f.cost}金 · ${f.steps}次行动</option>`).join('')}</select></label>` : ''}<button data-ui="auto-army" ${active ? '' : 'disabled'}>本队委任一步</button>` : '<p class="tac-muted">敌军情报 · 可选择己方部队对其发动攻击</p>'}<div id="tac-preview"></div>`;
    } else if (c) {
      const own = c.owner === game.playerFaction, ready = deployOfficers(s, c.id);
      this.sidebar.innerHTML = `<div class="tac-detail-heading"><div class="tac-city-seal">${c.kind === 'city' ? '城' : c.kind === 'port' ? '港' : '关'}</div><div><small>${c.owner ? escapeHtml(game.factions[c.owner].name) : '无主据点'}</small><h1>${escapeHtml(c.name)}</h1><span>${ready.length} 位武将可行动</span></div></div><div class="tac-stats"><div><small>驻军</small><b>${c.garrison.toLocaleString()}</b></div><div><small>城防</small><b>${c.defense}</b></div><div><small>金</small><b>${c.gold.toLocaleString()}</b></div><div><small>粮</small><b>${c.food.toLocaleString()}</b></div></div><p class="tac-officers">步 ${c.mix.inf} · 骑 ${c.mix.cav} · 弓 ${c.mix.arc} · 水 ${c.mix.nav}<br/>藏兵 ${c.reserve} · 士气 ${c.morale}</p>${own ? `<button class="tac-primary tac-full" data-ui="deploy" ${ready.length && s.phase === 'player' && !game.winner ? '' : 'disabled'}>编队出征</button><p class="tac-muted">选择武将和兵种，出城后在地图上逐格行军。</p>${c.kind === 'city' ? `<h2>城内军政 <small>每将每月一次</small></h2><div class="tac-actions">${[['agriculture', '屯田'], ['commerce', '兴商'], ['defense', '修城'], ['conscript', '征兵'], ['search', '访贤'], ['settle', '安民'], ['treasure', '寻宝'], ['reserve', '藏兵']].map(([action, label]) => `<button data-internal="${action}" ${s.phase === 'player' && !game.winner ? '' : 'disabled'}>${label}</button>`).join('')}</div><label class="tac-field">整训兵源<select id="tac-train-type"><option value="inf">步兵</option><option value="cav">骑兵</option><option value="arc">弓兵</option><option value="nav">水兵</option></select></label><button data-ui="train" ${s.phase === 'player' ? '' : 'disabled'}>执行训兵</button><button data-ui="recruit" ${s.phase === 'player' ? '' : 'disabled'}>劝降俘虏</button>` : ''}` : `<p class="tac-muted">将部队推进至射程内，先破城防，再清守军，最后用相邻陆军占领。</p>`}<div id="tac-preview"></div>`;
    } else this.sidebar.innerHTML = '<h1>天下战局</h1><p class="tac-muted">点选城池编军，点选武将率队行军。绿色虚线范围表示当前可抵达的位置。</p><div id="tac-preview"></div>';
    this.renderPreview();
    const myArmies = Object.values(s.armies).filter(a => a.faction === game.playerFaction);
    this.sidebar.insertAdjacentHTML('beforeend', `<section class="tac-roster"><h2>我军部队 <small>${myArmies.length} 支</small></h2>${myArmies.length ? myArmies.map(a => `<button data-select-army="${a.id}" class="${a.id === this.selection.army ? 'active' : ''}"><span>${a.ap ? '●' : '○'} ${escapeHtml(armyName(s, a))}</span><span>${WEAPONS[a.weapon].icon} ${a.troops}</span></button>`).join('') : '<p class="tac-muted">尚无在外部队，从己方城池编队出征。</p>'}</section><details class="tac-log" open><summary>军情纪要</summary>${s.messages.slice(-9).reverse().map(m => `<p>${escapeHtml(m)}</p>`).join('')}</details>`);
    this.sidebar.querySelector('#tac-facility')?.addEventListener('change', e => { this.facility = (e.target as HTMLSelectElement).value as FacilityKind; this.selection.pending = null; });
  }

  /** 命令确认面板，每次确认前仍由核心重新校验 */
  private renderPreview(): void {
    const target = this.sidebar.querySelector('#tac-preview');
    if (!target || !this.selection.pending) return;
    const command = this.selection.pending, error = commandError(this.state, command);
    let text = '确认执行此军令';
    if (command.type === 'army') {
      const a = this.state.armies[command.armyId];
      if (command.action === 'move' && command.at) { const route = reachable(this.state, a).get(hexKey(command.at)); text = `沿标示路径移动 ${route?.path.length ?? 0} 格，消耗 ${route?.cost ?? 0} 移动力。`; }
      else if (['attack', 'tactic'].includes(command.action) && command.at) text = attackPreview(this.state, a, command.at, command.action === 'tactic');
      else if (command.action === 'disrupt' && command.at) { const enemy = armyAt(this.state, command.at); text = `扰乱成功率 ${enemy ? Math.round(strategyChance(this.state, a, enemy) * 100) : 0}% · 消耗 25 气力与本旬行动`; }
      else text = `${ACTIONS.find(([id]) => id === command.action)?.[1] ?? '行动'}：消耗本旬行动，确认后生效。`;
    }
    target.innerHTML = `<div class="tac-preview"><b>${error ? '无法下令' : '军令预览'}</b><p>${escapeHtml(error ?? text)}</p><div><button class="tac-primary" data-ui="confirm" ${error ? 'disabled' : ''}>确认军令 <kbd>Enter</kbd></button><button data-ui="cancel">取消</button></div></div>`;
  }

  /** 预览下一条命令，固定预览时的版本 */
  private preview(command: Command): void {
    this.selection.pending = command; this.pendingRevision = this.state.revision;
    this.message = commandError(this.state, command) ?? '检查路径和代价后，确认军令。';
    this.render();
  }

  /** 地图选择：优先正在执行的军令，其次单位与城池 */
  private selectHex(h: Hex): void {
    const s = this.state, a = this.selection.army ? s.armies[this.selection.army] : undefined;
    const other = armyAt(s, h), cityId = s.tiles[hexKey(h)]?.cityId;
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
    }
    this.render();
  }

  /** 可访问模态框，浏览器原生对话框负责焦点约束 */
  private dialog(content: string): HTMLDialogElement {
    const dialog = this.root.querySelector<HTMLDialogElement>('.tac-dialog')!;
    dialog.innerHTML = `<button class="tac-dialog-close" data-ui="close-dialog" aria-label="关闭">×</button>${content}`;
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    return dialog;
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

  /** 委任单步共用 AI 军令，不自动结算整场战斗 */
  private autoArmy(): void {
    const a = this.selection.army ? this.state.armies[this.selection.army] : undefined;
    if (a && a.faction === this.state.game.playerFaction && this.state.phase === 'player') this.commit(chooseArmyCommand(this.state, a));
  }

  /** 轮选未行动部队并定位 */
  private nextArmy(): void {
    const list = Object.values(this.state.armies).filter(a => a.faction === this.state.game.playerFaction && a.ap);
    if (!list.length) { this.message = '没有待行动的在外部队'; this.render(); return; }
    const index = list.findIndex(a => a.id === this.selection.army);
    const a = list[(index + 1) % list.length];
    this.selection.army = a.id; this.selection.city = null; this.selection.action = 'move'; this.selection.pending = null; this.focus(a); this.render();
  }

  /** 所有按钮从稳定根节点代理 */
  private handleClick = (event: MouseEvent): void => {
    const el = event.target instanceof Element ? event.target : null;
    if (!el) return;
    const tile = el.closest<SVGGElement>('[data-hex]');
    if (tile) { if (this.dragMoved) { this.dragMoved = false; return; } const [q, r] = tile.dataset.hex!.split(',').map(Number); this.selectHex({ q, r }); return; }
    const armyButton = el.closest<HTMLElement>('[data-select-army]');
    if (armyButton) { const a = this.state.armies[armyButton.dataset.selectArmy!]; this.selection.army = a.id; this.selection.city = null; this.selection.action = 'move'; this.selection.pending = null; this.focus(a); this.render(); return; }
    const action = el.closest<HTMLButtonElement>('[data-action]');
    if (action && !action.disabled) {
      this.selection.action = action.dataset.action as ArmyAction; this.selection.pending = null;
      if (this.selection.action === 'wait' && this.selection.army) this.preview({ type: 'army', armyId: this.selection.army, action: 'wait' });
      else { this.message = `已选择${action.textContent}，请点击目标地格`; this.render(); }
      return;
    }
    const internal = el.closest<HTMLElement>('[data-internal]');
    if (internal && this.selection.city) { this.commit({ type: 'internal', cityId: this.selection.city, action: internal.dataset.internal as 'commerce' }); return; }
    const button = el.closest<HTMLElement>('[data-ui]');
    if (!button || (button as HTMLButtonElement).disabled) return;
    switch (button.dataset.ui) {
      case 'confirm': if (this.selection.pending) this.commit(this.selection.pending, this.pendingRevision); break;
      case 'cancel': this.selection.pending = null; this.selection.action = 'move'; this.render(); break;
      case 'deploy': this.deployDialog(); break;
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
      case 'zoom-in': this.zoom(.8); break;
      case 'zoom-out': this.zoom(1.25); break;
      case 'overview': this.showOverview(); break;
      case 'deselect': this.clearSelection(); break;
      case 'focus': this.view.w = this.defaultViewWidth(); this.view.h = 760; this.focus(this.selection.army ? this.state.armies[this.selection.army] : this.state.cityHex[this.selection.city ?? 'xuchang']); this.renderMap(); break;
      case 'threat': this.selection.threat = !this.selection.threat; this.render(); break;
      case 'save': this.slots(false); break;
      case 'load': this.slots(true); break;
      case 'train': if (this.selection.city) this.commit({ type: 'internal', cityId: this.selection.city, action: 'train', troop: (this.sidebar.querySelector('#tac-train-type') as HTMLSelectElement).value as 'inf' }); break;
      case 'recruit': {
        if (!this.selection.city || this.state.phase !== 'player') break;
        this.commit({ type: 'internal', cityId: this.selection.city, action: 'recruit' }); break;
      }
      case 'export': {
        const url = URL.createObjectURL(new Blob([serialize(this.state)], { type: 'application/json' }));
        const link = document.createElement('a'); link.href = url; link.download = `烽火逐鹿-${this.state.game.year}-${this.state.game.month}-${this.state.turn + 1}.json`; link.click(); URL.revokeObjectURL(url); break;
      }
      case 'new': {
        const d = this.dialog('<h1>开启新战役？</h1><p>当前自动存档将被替换。需要保留时先保存到手动槽或导出。</p><button id="tac-new-confirm" class="tac-primary">开启新战役</button>');
        d.querySelector('#tac-new-confirm')!.addEventListener('click', () => { if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; } this.state = createTacticalGame(); this.selection.army = null; this.selection.city = 'xuchang'; this.selection.pending = null; this.paused = false; this.focus(this.state.cityHex.xuchang); this.save(); this.closeDialog(); this.render(); }); break;
      }
      case 'help': this.dialog('<h1>亲自指挥每一支部队</h1><ol><li>选择许昌或陈留，编队出征。主将官职决定带兵上限。</li><li>点选武将队，点绿色范围内的地格预览路径，再确认移动。</li><li>选择攻击或战法，点敌军预览伤亡、推击和反击，再确认。</li><li>每旬可分段移动，主动行动后不能再移动。进入敌近战控制区立即停止。</li><li>城防和守军清零后，用相邻陆军执行“入驻 / 占领”。</li><li>三旬一月；驻城内政每将每月一次。部队携粮不足会掉士气和逃兵。</li></ol><p>滚轮缩放，拖动地图平移；M 移动、A 攻击、T 战法、Tab 下一队、Enter 确认、Esc 取消。</p><p>当前地图为抽象六角舆图，全图情报公开。无城超过六旬将败北。军师须配置在第三席；火计需要火计特技，扰乱需要奇谋。</p>'); break;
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
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size === 2) { const [a, b] = [...this.pointers.values()]; this.pinchDistance = Math.hypot(a.x - b.x, a.y - b.y); this.drag = null; this.dragMoved = true; return; }
    this.dragMoved = false; this.drag = { x: event.clientX, y: event.clientY, view: { ...this.view }, moved: false };
  };
  /** 地图平移不提交游戏命令 */
  private pointerMove = (event: PointerEvent): void => {
    if (this.pointers.has(event.pointerId)) this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()], distance = Math.hypot(a.x - b.x, a.y - b.y);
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
  private pointerUp = (event: PointerEvent): void => { this.pointers.delete(event.pointerId); this.drag = null; this.pinchDistance = 0; };
  /** 键盘与按钮共用相同的预览、提交路径 */
  private keyDown = (event: KeyboardEvent): void => {
    if (this.disposed || this.root.querySelector('dialog[open]') || event.target instanceof Element && event.target.matches('input,select,textarea')) return;
    if (event.key === 'Escape') { if (this.selection.pending) { this.selection.pending = null; this.selection.action = 'move'; this.render(); } else this.clearSelection(); return; }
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
