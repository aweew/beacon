import type { DefenseOrder } from '../../core/tactical/turn';
import { armyName, surroundAttackers } from '../../core/tactical/combat';
import { armyAt, facilityAt, hexKey, hexPixel } from '../../core/tactical/grid';
import { WEAPONS, type Army, type Command, type Hex, type TacticalState } from '../../core/tactical/types';
import { portraitSVG } from '../portrait';
import { sfx } from '../audio';
import { reducedMotion } from '../fx';
import { fmtNum } from '../../core/format';
import { escapeHtml } from '../labels';

/** 敌军回合与画面共用时长，歼灭时留出落印时间。 */
export const strikeDuration = (before: TacticalState, after: TacticalState, command: Command): number => {
  if (Object.keys(before.armies).some(id => !after.armies[id])) return 1500;
  return command.type === 'army' && command.action === 'tactic' ? 1200 : 800;
};

interface Loss {
  at: Hex;
  end: Hex;
  name: string;
  from: number;
  to: number;
  army?: Army;
  counter?: boolean;
  garrison?: boolean;
}

/** 按实际结算差额展示群伤、推离、反击与破城，不重新计算伤害。 */
const losses = (before: TacticalState, after: TacticalState, at: Hex, actor: Army): Loss[] => {
  const rows: Loss[] = [];
  const target = armyAt(before, at);
  for (const army of Object.values(before.armies)) {
    const next = after.armies[army.id];
    const to = next?.troops ?? 0;
    if (to >= army.troops) continue;
    const row = { at: army, end: next ?? army, name: armyName(before, army), from: army.troops, to, army, counter: actor.faction === army.faction };
    if (army === target) rows.unshift(row);
    else rows.push(row);
  }
  if (target) return rows;
  const fort = facilityAt(before, at);
  if (fort) return [{ at, end: at, name: '耐久', from: fort.hp, to: after.facilities[fort.id]?.hp ?? 0 }];
  const city = before.game.cities[before.tiles[hexKey(at)].cityId ?? ''];
  if (city) {
    const next = after.game.cities[city.id];
    if (city.defense > next.defense) rows.push({ at, end: at, name: '城防', from: city.defense, to: next.defense });
    const from = city.garrison + city.reserve;
    if (from > next.garrison + next.reserve) rows.push({ at, end: at, name: '守军', from, to: next.garrison + next.reserve, garrison: true });
  }
  return rows;
};

/** 在两格连线上绘制随兵装变化的突刺、箭束或投石。 */
const trail = (army: Hex & Pick<Army, 'weapon'>, at: Hex, tactic: boolean): string => {
  if (!tactic && army.weapon !== 'bow' && army.weapon !== 'catapult') return '';
  const a = hexPixel(army), b = hexPixel(at);
  const dx = b.x - a.x, dy = b.y - a.y;
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  const arrow = '<path d="M-30 0H0M-7 -3L0 0L-7 3" fill="none" stroke="#fff6ce" stroke-width="2"/>';
  const shape = army.weapon === 'bow' ? (tactic ? [-5,0,5] : [0]).map(y => `<g transform="translate(0 ${y})">${arrow}</g>`).join('')
    : army.weapon === 'catapult' ? '<path d="M-32 0L0 -5V5Z" fill="#b39266"/><circle r="6" fill="#513b2f" stroke="#d7be8d" stroke-width="2"/>'
    : '<path d="M-39 0L-10 -4L6 0L-10 4Z" fill="#ab9062"/><path d="M-34 0L-8 -2L6 0L-8 2Z" fill="white"/>';
  return `<g transform="translate(${a.x} ${a.y}) rotate(${angle})"><g class="strike-flight" style="--range:${Math.hypot(dx,dy)}px">${shape}</g></g>`;
};

/** 命中点的刃光、火星和损失读数，反击另起一拍。 */
const impact = (row: Loss, tactic: boolean, index: number, delay: number, duration: number): string => {
  const p = hexPixel(row.at), end = hexPixel(row.end);
  const label = row.counter ? '反击 ' : row.army ? '' : row.name;
  const defeated = row.army && !row.to;
  const scale = defeated ? 1.25 : tactic && !row.counter ? 1 : .76;
  const stamp = defeated ? `<g transform="translate(${end.x} ${end.y}) rotate(-8)">
    <g class="strike-seal" style="--stamp:${delay + 310}ms"><rect x="-18" y="-10" width="36" height="20" rx="2" fill="#a13f30"/>
    <text text-anchor="middle" y="5" fill="#fff6de" font-size="13">歼灭</text></g></g>` : '';
  return `<g style="--hit:${delay}ms;--rise:${duration - delay}ms">
    <g transform="translate(${p.x} ${p.y}) scale(${scale})">
      <path class="strike-cut" d="M-26 12Q-6 -3 26 -13Q1 2 -26 12Z" fill="#fffbe3" stroke="${defeated ? '#ae532f' : '#90795a'}" stroke-width="1"/>
    </g>
    <g transform="translate(${end.x} ${end.y + (row.counter ? 32 : -22 - index * 11)})"><text class="strike-loss" text-anchor="middle">${label}−${row.from - row.to}</text></g>
    ${stamp}
  </g>`;
};

/** 仅改变棋子显示，下一条军令、销毁或自然结束时恢复准确数字。 */
export const playStrike = (host: HTMLElement, svg: SVGSVGElement, before: TacticalState, after: TacticalState, command: Command, fallen: Map<string, Element>): (() => void) | null => {
  if (command.type !== 'army' || !command.at || !['attack','surround','tactic'].includes(command.action)) return null;
  const at = command.at, actor = before.armies[command.armyId];
  const tactic = command.action === 'tactic';
  const attackers = command.action === 'surround' ? surroundAttackers(before, actor, at).filter(a => !after.armies[a.id]?.ap) : [actor];
  const rows = losses(before, after, at, actor);
  const duration = strikeDuration(before, after, command);
  const hitAt = tactic ? 320 : 200;
  const counterAt = tactic ? 580 : 400;
  const countMs = tactic ? 480 : 330;
  const card = document.createElement('div');
  if (tactic) {
    card.className = 'strike-banner';
    card.style.setProperty('--duration', duration + 'ms');
    card.innerHTML = `${portraitSVG(before.game.generals[actor.officers[0]], { art: true })}<span>${escapeHtml(armyName(before, actor))}</span><b>${WEAPONS[actor.weapon].tactic}</b>`;
    host.appendChild(card);
  }
  const layer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  layer.setAttribute('class', 'tac-fx strike');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.setProperty('--flight', hitAt + 'ms');
  for (const token of fallen.values()) layer.appendChild(token);
  layer.insertAdjacentHTML('beforeend', attackers.map(a => trail(a, at, tactic)).join('') + rows.map((row, i) => impact(row, tactic, i, row.counter ? counterAt : hitAt, duration)).join(''));
  svg.appendChild(layer);
  const still = reducedMotion();
  // 近战先蓄力再突进，远程只播放弹道。独立 translate 不覆盖地图的定位变换。
  const animations: Animation[] = [];
  if (!still) {
    const defeated = rows.find(row => row.army && !row.to);
    if (defeated && svg.animate) {
      animations.push(svg.animate([{ translate: '0px' }, { translate: '2px' }, { translate: '-1px' }, { translate: '0px' }],
        { duration: 150, delay: defeated.counter ? counterAt : hitAt }));
    }
    const target = hexPixel(at);
    for (const army of attackers) {
      if (army.weapon === 'bow' || army.weapon === 'catapult') continue;
      const token = svg.querySelector(`.tac-army[data-army="${army.id}"]`);
      if (!token?.animate) continue;
      const origin = hexPixel(army);
      const dx = target.x - origin.x, dy = target.y - origin.y;
      const reach = tactic ? .35 : .22;
      animations.push(token.animate([
        { translate: '0px 0px' },
        { translate: `${-dx * .07}px ${-dy * .07}px`, offset: .32 },
        { translate: `${dx*reach}px ${dy*reach}px`, offset: hitAt / (hitAt + 160) },
        { translate: '0px 0px' },
      ], { duration: hitAt + 160, easing: 'linear' }));
    }
  }
  const tracks = rows.map(row => {
    const start = hexPixel(row.at), end = hexPixel(row.end);
    const selector = row.army ? `.tac-army[data-army="${row.army.id}"]` : `.tac-entity[data-hex="${hexKey(at)}"]`;
    let token: Element | null = null, number: Element | null = null;
    return (ms: number) => {
      if ((row.army || row.garrison) && !token?.isConnected) {
        token = svg.querySelector(selector);
        number = token?.querySelector(row.army ? '.tac-army-troops' : '.city-garrison') ?? null;
      }
      const elapsed = ms - (row.counter ? counterAt : hitAt);
      const t = Math.min(1, Math.max(0, elapsed / countMs));
      const value = row.to + Math.round((row.from-row.to) * (1-t)**2);
      if (number && (row.army || row.garrison)) number.textContent = row.army ? String(value) : fmtNum(value);
      if (!token || !row.army) return;
      const push = Math.min(1, t*2);
      const shake = Math.sin(t * 24) * 2.5 * (1 - push);
      token.setAttribute('transform', `translate(${start.x+(end.x-start.x)*push+shake} ${start.y+(end.y-start.y)*push})`);
      if (!row.to) token.setAttribute('opacity', String(1-t));
    };
  });
  let frame = 0, hit = false, counter = false;
  /** 取消未完成的帧，确保旧动画不会回写到下一次军令。 */
  const clear = () => {
    if (!layer.parentNode) return;
    animations.forEach(animation => animation.cancel());
    if (frame) window.cancelAnimationFrame(frame);
    tracks.forEach(draw => draw(duration));
    layer.remove();
    card.remove();
  };
  const start = performance.now();
  /** 按同一时间轴驱动音效和兵数。 */
  const tick = () => {
    const ms = performance.now()-start;
    if (ms >= duration) { clear(); return; }
    if (!hit && ms >= hitAt) { hit = true; sfx.clash(); }
    if (!counter && ms >= counterAt && rows.some(row => row.counter)) { counter = true; sfx.clash(); }
    tracks.forEach(draw => draw(ms));
    frame = window.requestAnimationFrame(tick);
  };
  if (still || !window.requestAnimationFrame) {
    tracks.forEach(draw => draw(duration));
    sfx.clash();
    const timer = setTimeout(clear, duration);
    return () => { clearTimeout(timer); clear(); };
  }
  if (tactic) sfx.whoosh();
  tick();
  return clear;
};

/** 城防箭束与损失读数复用交锋演出，兵力只读取核心的实际结算结果 */
export const playDefense = (host: HTMLElement, svg: SVGSVGElement, before: TacticalState, after: TacticalState, order: DefenseOrder, fallen: Map<string, Element>): (() => void) => {
  const duration = 1100;
  const rows: Loss[] = order.targets.flatMap(id => {
    const army = before.armies[id];
    if (!army) return [];
    return [{ at: army, end: army, name: armyName(before, army), from: army.troops, to: after.armies[id]?.troops ?? 0, army }];
  });
  const card = document.createElement('div');
  card.className = 'tac-act';
  card.innerHTML = `<b>${escapeHtml(order.name)} · 放箭反击</b><span>${rows.map(row => `${escapeHtml(row.name)} −${row.from - row.to}`).join(' · ')}</span>`;
  host.appendChild(card);
  const layer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  layer.setAttribute('class', 'tac-fx strike defense-strike');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.setProperty('--flight', '240ms');
  for (const token of fallen.values()) layer.appendChild(token);
  layer.insertAdjacentHTML('beforeend', rows.map((row, i) => trail({ ...order.at, weapon: 'bow' }, row.at, false) + impact(row, false, i, 240, duration)).join(''));
  svg.appendChild(layer);
  const animations: Animation[] = [];
  const still = reducedMotion();
  for (const row of rows) {
    const token = svg.querySelector(`.tac-army[data-army="${row.army!.id}"]`);
    if (!still && token?.animate) animations.push(token.animate([
      { translate: '0px', opacity: 1 }, { translate: '3px', opacity: 1 }, { translate: '0px', opacity: row.to ? 1 : 0 },
    ], { delay: 240, duration: 380, fill: 'forwards' }));
  }
  const sound = setTimeout(() => sfx.clash(), 240);
  /** 清理城防动画和延迟音效，避免跨回合残留 */
  const clear = (): void => {
    clearTimeout(sound); clearTimeout(timer);
    animations.forEach(animation => animation.cancel());
    layer.remove(); card.remove();
  };
  const timer = setTimeout(clear, duration);
  return clear;
};
