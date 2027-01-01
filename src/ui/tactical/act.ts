import { isMovementAction, marchReachable, movementMode } from '../../core/tactical/mobility';
import { hexKey, hexPixel } from '../../core/tactical/grid';
import { armyName } from '../../core/tactical/combat';
import { TECHS } from '../../core/tactical/tech';
import { FACILITIES, WEAPONS, type ArmyAction, type Command, type Hex, type TacticalState } from '../../core/tactical/types';
import { escapeHtml } from '../labels';
import { pickActor } from '../../core/engine';
import { sfx } from '../audio';
import { reducedMotion } from '../fx';

/** 军令演出的种类：行军、交锋、作业、内政、回合 */
type ActKind = 'move' | 'clash' | 'work' | 'civic' | 'turn';

export interface ActPlan {
  armyId?: string;
  actor: string;
  title: string;
  beats: string[];
  at: Hex | null;
  label: string;
  route: Hex[] | null;
  color: string;
  kind: ActKind;
}

const CIVIC: Record<string, { title: string; beats: string[] }> = {
  commerce: { title: '兴商', beats: ['清点市肆', '劝课商贾', '簿册入账'] },
  agriculture: { title: '屯田', beats: ['丈量田亩', '督民垦殖', '秋成入簿'] },
  defense: { title: '修城', beats: ['察看城垣', '征发民夫', '城防入簿'] },
  settle: { title: '安民', beats: ['开仓放粮', '招抚流民', '户口入籍'] },
  conscript: { title: '征兵', beats: ['张榜征兵', '点验壮丁', '编入部曲'] },
  reserve: { title: '征调民兵 / 遣散', beats: ['清点乡勇', '登记兵籍', '落实军令'] },
  drill: { title: '训练', beats: ['校阅驻军', '操练军阵', '提振士气'] },
  train: { title: '训练', beats: ['校阅部曲', '更易器械', '部阵成军'] },
  search: { title: '搜索', beats: ['巡访乡野', '探访人才与民情', '回城呈报见闻'] },
  treasure: { title: '寻宝', beats: ['按图寻迹', '掘地寻藏', '回报府中'] },
  enlist: { title: '登用', beats: ['以礼相请', '授予官职', '入仕效力'] },
  recruit: { title: '劝降', beats: ['开谕俘虏', '晓以利害', '听其去就'] },
};

const ARMY: Record<ArmyAction, { title: string; beats: string[]; kind: ActKind }> = {
  march: { title: '长途行军', beats: ['整队启行', '沿途行军', '驻步'], kind: 'move' },
  rush: { title: '急行军', beats: ['轻装疾进', '抢占位置', '驻步'], kind: 'move' },
  fortify: { title: '固守', beats: ['列阵守备'], kind: 'work' },
  stop: { title: '结束行动', beats: ['驻步'], kind: 'work' },
  plan: { title: '路线计划', beats: ['规划行程'], kind: 'work' },
  'cancel-plan': { title: '取消路线', beats: ['取消行程'], kind: 'work' },
  move: { title: '行军', beats: ['整队启行', '循路推进', '列阵到位'], kind: 'move' },
  attack: { title: '交锋', beats: ['鼓噪而进', '两军交锋', '胜负已分'], kind: 'clash' },
  surround: { title: '围攻', beats: ['各队就位', '合力进攻', '战果已定'], kind: 'clash' },
  tactic: { title: '战法', beats: ['军师运筹', '战法骤发', '胜负已分'], kind: 'clash' },
  enter: { title: '入城', beats: ['抵近城门', '整众入城', '府库交割'], kind: 'work' },
  wait: { title: '待命', beats: ['收兵扎营', '秣马歇息', '气力回复'], kind: 'work' },
  build: { title: '开工修筑', beats: ['勘定地形', '调集工料', '工地开工'], kind: 'work' },
  transfer: { title: '运粮补给', beats: ['清点粮车', '交接粮草', '入仓登册'], kind: 'work' },
  fire: { title: '火计', beats: ['暗布火具', '乘风纵火', '烟起敌阵'], kind: 'clash' },
  discord: { title: '离间', beats: ['散布流言', '动摇军心', '敌将生疑'], kind: 'clash' },
  disrupt: { title: '扰乱', beats: ['奇谋既定', '骤扰敌阵', '敌军失序'], kind: 'clash' },
  rally: { title: '鼓舞', beats: ['陈词激励', '士气复振', '军心可用'], kind: 'work' },
  extinguish: { title: '灭火', beats: ['取土覆压', '扑灭余焰', '烟火尽熄'], kind: 'work' },
};

/** 从一条已结算的军令里提炼演出：谁在做、做到哪几步、作用在哪个格子 */
export function planAct(before: TacticalState, command: Command, message: string, after?: TacticalState): ActPlan {
  const game = before.game;
  const color = game.factions[game.playerFaction].color;
  const label = message.length > 22 ? `${message.slice(0, 21)}…` : message;
  if (command.type === 'end') {
    return { actor: '军帐', title: '敌军回合', beats: ['我军收令', '敌军行动', '等待军报'], at: null, label, route: null, color, kind: 'turn' };
  }
  if (command.type === 'internal') {
    const play = CIVIC[command.action] ?? { title: '军令', beats: ['领令', '奉行', '回报'] };
    const visitor = command.action === 'search' ? pickActor(game, command.cityId, 'int', 'search') : null;
    return {
      actor: `${game.cities[command.cityId]?.name ?? '城池'}${visitor ? ` · ${visitor.name}奉命` : ''}`,
      title: play.title, beats: play.beats,
      at: before.cityHex[command.cityId] ?? null,
      label, route: null, color, kind: 'civic',
    };
  }
  if (command.type === 'produce') return { actor: game.generals[command.generalId].name, title: '兵装生产', beats: ['拨付钱粮', '安排督造', '月末入库'], at: before.cityHex[command.cityId], label, route: null, color, kind: 'civic' };
  if (command.type === 'research') {
    return { actor: '主公', title: `研发·${TECHS[command.tech]?.name ?? '科技'}`, beats: ['召集工匠', '考究图籍', '新法颁行'], at: null, label, route: null, color, kind: 'civic' };
  }
  if (command.type === 'promote') {
    return { actor: '主公', title: '晋升官职', beats: ['核定功勋', '颁下印信', '众将知悉'], at: null, label, route: null, color, kind: 'civic' };
  }
  if (command.type === 'advisor') {
    return { actor: '主公', title: command.generalId ? '任军师' : '免军师', beats: ['升帐议事', '颁下印信', '众将知悉'], at: null, label, route: null, color, kind: 'civic' };
  }
  if (command.type === 'deploy') {
    const g = game.generals[command.officers[0]];
    return {
      actor: g?.name ?? '我军', title: '出征',
      beats: ['点验兵马', '整队出城', '旗鼓启行'],
      at: command.at, label, route: null, color, kind: 'move',
    };
  }
  if (command.type === 'encounter') return { actor: '访客', title: '拜访', beats: ['拜访人物'], at: null, label, route: null, color, kind: 'move' };
  const play = ARMY[command.action];
  const a = before.armies[command.armyId];
  const actor = a ? armyName(before, a) : '我军';
  const factionColor = a ? game.factions[a.faction]?.color ?? color : color;
  let at = command.at ?? (a ? { q: a.q, r: a.r } : null);
  const steps = isMovementAction(command.action) && a && command.at
    ? marchReachable(before, a, movementMode(a, command.action)).get(hexKey(command.at))?.path ?? null
    : null;
  // 路线要含出发格，否则只走一步的军令画不出行进轨迹
  let route = steps && steps.length && a ? [{ q: a.q, r: a.r }, ...steps] : null;
  // 火格等途中事件可能提前停止，演出只走实际完成的路径。
  if (after && isMovementAction(command.action) && route) {
    const actual = after.armies[command.armyId];
    if (actual) {
      const end = route.findIndex(h => hexKey(h) === hexKey(actual));
      route = end >= 0 ? route.slice(0, end + 1) : null;
      at = { q: actual.q, r: actual.r };
    } else { route = null; at = null; }
  }
  return { armyId: a?.id, actor, title: play.title, beats: play.beats, at, label, route, color: factionColor, kind: play.kind };
}

/** 地图上的行军虚线与棋子：沿提交前的路线走一遍，落点后再交还地图 */
const fxRoute = (plan: ActPlan): string => {
  if (!plan.route || plan.route.length < 2 || !plan.at) return '';
  const points = plan.route.map((h) => hexPixel(h));
  const path = points.map((p, i) => `${i ? 'L' : 'M'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  return `<path class="tac-fx-route" d="${path}" stroke="${plan.color}"><animate attributeName="opacity" values="0;.9;.9;0" dur="1.1s" fill="freeze"/></path>`
    + `<circle class="tac-fx-runner" r="6" fill="${plan.color}"><animateMotion dur="0.9s" fill="freeze" path="${path}"/><animate attributeName="opacity" values="0;1;1;0" dur="1.1s" fill="freeze"/></circle>`;
};

/** 作用点的光晕与结果浮字：让数字变化之前先看到一次「正在办」 */
const fxTarget = (plan: ActPlan): string => {
  if (!plan.at) return '';
  const p = hexPixel(plan.at);
  const pulse = plan.kind === 'civic' ? '#b8862d' : plan.color;
  const ring = plan.kind === 'move' ? '' : `<circle class="tac-fx-pulse" cx="${p.x}" cy="${p.y}" r="8" fill="none" stroke="${pulse}" stroke-width="3">`
    + `<animate attributeName="r" from="8" to="38" dur="0.9s" repeatCount="2"/>`
    + `<animate attributeName="opacity" from=".85" to="0" dur="0.9s" repeatCount="2"/></circle>`;
  return ring + `<text class="tac-fx-label" x="${p.x}" y="${p.y - 40}" text-anchor="middle">${escapeHtml(plan.label)}<animate attributeName="opacity" values="0;1;1;0" dur="1.9s" fill="freeze"/></text>`;
};

const marks = (step: number, total: number): string =>
  Array.from({ length: total }, (_, i) => `<em class="${i <= step ? 'on' : ''}"></em>`).join('');

/**
 * 在地图上演出一条军令：步骤条逐拍推进，行军虚线沿路跑去，作用点先脉冲再浮出结果。
 * 状态已在调用处同步结算，本函数只负责一次性视觉反馈；返回的 cleanup 可提前撤下。
 */
export function playAct(host: HTMLElement, svg: SVGSVGElement, plan: ActPlan): () => void {
  const card = document.createElement('div');
  card.className = plan.kind === 'turn' ? 'tac-act tac-act-turn' : 'tac-act';
  card.innerHTML = `<b>${escapeHtml(plan.actor)} · ${escapeHtml(plan.title)}</b><span></span><i>${marks(0, plan.beats.length)}</i>`;
  host.appendChild(card);
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('class', 'tac-fx');
  g.innerHTML = fxRoute(plan) + fxTarget(plan);
  svg.appendChild(g);
  const still = reducedMotion();
  if (still) g.querySelectorAll('animate, animateMotion').forEach(node => node.remove());
  const token = plan.armyId ? svg.querySelector(`.tac-army[data-army="${plan.armyId}"]`) : null;
  let march: Animation | undefined;
  if (!still && plan.route?.length && token?.animate) {
    const end = hexPixel(plan.route.at(-1)!);
    march = token.animate(plan.route.map(at => {
      const p = hexPixel(at);
      return { translate: `${p.x - end.x}px ${p.y - end.y}px` };
    }), { duration: 900, easing: 'linear' });
  }

  const span = card.querySelector('span')!;
  const marksEl = card.querySelector('i')!;
  const timers: ReturnType<typeof setTimeout>[] = [];
  plan.beats.forEach((beat, i) => {
    timers.push(setTimeout(() => {
      span.textContent = beat;
      marksEl.innerHTML = marks(i, plan.beats.length);
    }, i * 420));
  });
  // 交锋类军令在「两军交锋」一拍落一声兵刃交击（静音与 jsdom 下自然静默）
  if (plan.kind === 'clash') {
    timers.push(setTimeout(() => sfx.clash(), 420));
  }
  const clear = (): void => {
    for (const t of timers) clearTimeout(t);
    march?.cancel();
    card.remove();
    g.remove();
  };
  timers.push(setTimeout(clear, plan.beats.length * 420 + 700));
  return clear;
}
