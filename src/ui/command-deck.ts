import { encounterButtonText } from './encounter-dialog';
import { icon, IconName } from './icons';
import { GameState } from '../core/types';
import { DEVELOPMENT_COST, developmentError, captivesIn, cityCommandCap, cityGenerals, garrisonCap } from '../core/engine';
import { tierOfCity } from '../core/data';
import { nextPrestigeTitle } from '../core/awards';
import { fmtTroops } from '../core/battle';
import { escapeHtml, nodeLabel } from './labels';

const commandIcons: Record<string, IconName> = {
  commerce: 'commerce', agriculture: 'agriculture', defense: 'defense', settle: 'people',
  conscript: 'flag', reserve: 'people', train: 'defense', search: 'talent', seektreasure: 'treasure',
  recruit: 'flag', attack: 'attack', manage: 'route', deeds: 'award', books: 'book', ref: 'legend',
};

export type CommandMode = 'normal' | 'attack' | 'move';

/** 军令分类：城市经营 / 访察搜索 / 军事 / 人事 / 君主 / 功能 */
export type DeckCat = 'city' | 'search' | 'military' | 'personnel' | 'lord' | 'func';

const catMeta: ReadonlyArray<[DeckCat, string, IconName]> = [
  ['city', '城市', 'city'],
  ['search', '搜索', 'talent'],
  ['military', '军事', 'attack'],
  ['personnel', '人事', 'people'],
  ['lord', '君主', 'award'],
  ['func', '功能', 'panel'],
];

/** 进行中的军令：谁在做、做到哪一步 */
export interface CommandProgress {
  name: string;
  title: string;
  beat: string;
  step: number;
  total: number;
  faceHtml: string;
}

export interface CommandDeckCtx {
  s: GameState;
  selected: string | null;
  mode: CommandMode;
  winner: boolean;
  progress: CommandProgress | null;
  cat: DeckCat | null;
  muted: boolean;
  onCommand: (act: string) => void;
  onCat: (cat: DeckCat) => void;
  onEndTurn: () => void;
  onCancel: () => void;
  onHome: () => void;
}

/** 行事进度的分段刻度 */
const stepMarks = (step: number, total: number): string =>
  Array.from({ length: total }, (_, i) => `<em class="${i <= step ? 'on' : ''}"></em>`).join('');

/** 单张军令卡片：图标与文字左右并排，尺寸统一 */
interface Act {
  id: string;
  name: string;
  desc: string;
  enabled: boolean;
  primary?: boolean;
  hint?: string;
  icon?: IconName;
}

const actCard = (a: Act, winner: boolean): string =>
  `<button data-command="${a.id}" ${a.enabled && !winner ? '' : 'disabled'} class="cmd-card${a.primary ? ' primary' : ''}" title="${a.hint ?? a.desc}"><span class="cmd-ic">${icon(a.icon ?? commandIcons[a.id] ?? 'flag')}</span><span class="cmd-tx"><b>${a.name}</b><small>${a.desc}</small></span></button>`;

/** 地图军令台：唯一下令入口，军令按分类收纳，右下角圆形结束回合 */
export function renderCommandDeck(el: HTMLElement, ctx: CommandDeckCtx): void {
  const { s, selected, mode, winner, progress, cat, muted, onCommand, onCat, onEndTurn, onCancel, onHome } = ctx;
  const endturn = `<button id="btn-endturn" class="endturn" title="结束回合" aria-label="结束回合">${icon('stamp')}</button>`;
  const c = selected ? s.cities[selected] : null;
  if (!c) {
    el.innerHTML = `<div class="command-empty"><span class="command-seal">令</span><div><b>坐镇中原</b><small>点选城池下达军令</small></div><button id="command-home">前往许昌</button></div>${endturn}`;
    el.querySelector('#command-home')!.addEventListener('click', onHome);
    el.querySelector('#btn-endturn')!.addEventListener('click', onEndTurn);
    return;
  }

  const mine = c.owner === s.playerFaction;
  const ready = cityGenerals(s, c.id).filter(
    (g) => !g.acted && !g.dead && !g.captive && g.faction === s.playerFaction,
  ).length;
  const caps = captivesIn(s, c.id).length;
  const canAttack =
    cityCommandCap(s, c.id) > 0 && c.neighbors.some((id) => s.cities[id].owner !== c.owner);
  const tier = tierOfCity(c);
  const nextTitle = nextPrestigeTitle(s);

  const groups: Record<DeckCat, Act[]> = {
    city: [
      { id: 'commerce', name: '兴商', desc: `钱${DEVELOPMENT_COST}`, hint: '商业+', enabled: ready > 0 && !developmentError(c, 'commerce') },
      { id: 'agriculture', name: '屯田', desc: `钱${DEVELOPMENT_COST}`, hint: '农业+', enabled: ready > 0 && !developmentError(c, 'agriculture') },
      { id: 'defense', name: '筑城', desc: `钱${DEVELOPMENT_COST}`, hint: `城防+·至${tier.defenseCap}`, enabled: ready > 0 && !developmentError(c, 'defense') },
      { id: 'settle', name: '安民', desc: '粮200', enabled: ready > 0 && c.food >= 200 },
    ],
    search: [
      { id: 'visitors', name: encounterButtonText(s), desc: '来访记录与线索', enabled: true, icon: 'talent' },
      { id: 'search', name: '搜索', desc: '免费', enabled: ready > 0 },
      { id: 'seektreasure', name: '寻宝', desc: '钱150', enabled: ready > 0 && c.gold >= 150 },
    ],
    military: [
      {
        id: 'conscript',
        name: '募兵',
        desc: '钱200·粮150',
        enabled: ready > 0 && c.gold >= 200 && c.food >= 150 && c.garrison < garrisonCap(c) && c.population >= 30000,
      },
      {
        id: 'reserve',
        name: '团练',
        desc: '钱150·粮150',
        hint: tier.reserveCap > 0 ? `藏兵${fmtTroops(tier.reserveCap)}·钱150·粮150` : '此城不可藏兵',
        enabled: ready > 0 && tier.reserveCap > 0 && c.reserve < tier.reserveCap && c.gold >= 150 && c.food >= 150 && c.population >= 30000,
      },
      {
        id: 'train',
        name: '训兵',
        desc: '钱100·粮100',
        hint: '改练兵种·钱100粮100',
        enabled: ready > 0 && c.gold >= 100 && c.food >= 100 && c.garrison >= 1000,
      },
      { id: 'attack', name: '出征', desc: '邻城会攻', enabled: canAttack, primary: true },
    ],
    personnel: [
      { id: 'recruit', name: '劝降', desc: caps > 0 ? `${caps}俘在押` : '无俘虏', enabled: caps > 0 && ready > 0 },
      { id: 'manage', name: '调任', desc: '守将调派', enabled: true, hint: '打开此城详情，调任守将' },
    ],
    lord: [
      {
        id: 'deeds',
        name: '晋封',
        desc: nextTitle ? `尚需 ${nextTitle.at - s.prestige} 威望` : '位极人臣',
        enabled: true,
        hint: '查看功业与晋封进度',
      },
    ],
    func: [
      { id: 'books', name: '名册', desc: '武将宝物一览', enabled: true, hint: '打开名册' },
      { id: 'ref', name: '舆图参考', desc: '势力与图例', enabled: true, hint: '展开势力分布、舆图图例与操作帮助' },
      { id: 'sound', name: '音效', desc: muted ? '已关闭' : '开启中', enabled: true, hint: muted ? '开启音效' : '关闭音效', icon: muted ? 'muted' : 'sound' },
    ],
  };

  let controls = '';
  if (progress) {
    controls = `<div class="command-process" aria-live="polite">${progress.faceHtml}<div><b>${escapeHtml(progress.name)} · ${escapeHtml(progress.title)}</b><small>${escapeHtml(progress.beat)}</small><span class="command-steps">${stepMarks(progress.step, progress.total)}</span></div></div>${endturn}`;
  } else if (mode !== 'normal') {
    controls = `<div class="command-mode">${mode === 'attack' ? '军令已下 · 点击朱色目标部署兵力' : '选择友方城池调任武将'}</div><button id="command-cancel">撤回军令</button>${endturn}`;
  } else if (mine && c.kind === 'city') {
    const tabs = catMeta
      .map(
        ([id, label, ic]) =>
          `<button type="button" role="tab" data-cat="${id}" aria-selected="${id === cat}" class="${id === cat ? 'active' : ''}">${icon(ic)}<span>${label}</span></button>`,
      )
      .join('');
    const panels = catMeta
      .map(
        ([id, label]) =>
          `<div class="command-group" role="tabpanel" aria-label="${label}" data-cat="${id}"${id === cat ? '' : ' hidden'}>${groups[id].map((a) => actCard(a, winner)).join('')}</div>`,
      )
      .join('');
    // 军令卡与结束回合同处一行：右侧圆钮与卡片垂直居中对齐，不随页签行上浮
    controls = `<div class="command-ops"><div class="command-tabs" role="tablist" aria-label="军令分类">${tabs}</div><div class="command-row"><div class="command-groups">${panels}</div>${endturn}</div></div>`;
  } else {
    controls = `<div class="command-mode">${mine ? '据点驻防' : '敌境侦察 · 邻城出征'}<small>${nodeLabel(c)} · 驻军 ${fmtTroops(c.garrison)}${c.reserve > 0 ? ` + 藏兵 ${fmtTroops(c.reserve)}` : ''} · 城防 ${c.defense}</small></div>${endturn}`;
  }

  el.innerHTML = `<div class="command-city"><span class="command-seal">${mine ? '令' : '察'}</span><div><b>${c.name}</b><small>${
    progress
      ? `${escapeHtml(progress.name)} 正在${escapeHtml(progress.title)}`
      : mine && c.kind === 'city'
        ? `待命 ${ready} 将 · 驻军 ${fmtTroops(c.garrison)}`
        : nodeLabel(c)
  }</small></div></div>${controls}`;

  el.querySelectorAll<HTMLButtonElement>('[data-command]').forEach((b) =>
    b.addEventListener('click', () => onCommand(b.dataset.command!)),
  );
  el.querySelectorAll<HTMLButtonElement>('.command-tabs [data-cat]').forEach((b) =>
    b.addEventListener('click', () => onCat(b.dataset.cat as DeckCat)),
  );
  el.querySelector('#command-cancel')?.addEventListener('click', onCancel);
  el.querySelector('#btn-endturn')!.addEventListener('click', onEndTurn);
}
