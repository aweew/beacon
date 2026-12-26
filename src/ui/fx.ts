/**
 * 演出辅助：浮动反馈、回合横幅等一次性动效。
 * 均为纯 DOM + CSS 动画，jsdom 下可安全挂载（动画自动失效不报错）。
 */

/** 浮动反馈文字（自下而上飘出淡出），如「商业 +12」「得 赵云！」 */
export function floatFx(host: HTMLElement, text: string, cls = ''): void {
  const el = document.createElement('div');
  el.className = `float-fx ${cls}`.trim();
  el.textContent = text;
  host.appendChild(el);
  window.setTimeout(() => el.remove(), 1700);
}

/** 回合推进横幅：整屏一抹横贯的隶书条幅 */
export function turnBanner(text: string, sub = ''): void {
  const el = document.createElement('div');
  el.className = 'turn-banner';
  el.innerHTML = `<span class="tb-text">${text}</span>${sub ? `<span class="tb-sub">${sub}</span>` : ''}`;
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), 1600);
}

/** 重新触发 CSS 动画：先移除类、强制回流、再加回 */
export function retriggerAnim(el: Element, cls: string): void {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}

export const reducedMotion = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** rAF 兜底：jsdom 等无全局 rAF 环境退化为 setTimeout */
const raf = (fn: (t?: number) => void): void => {
  const w = window as unknown as { requestAnimationFrame?: (f: (t?: number) => void) => number };
  if (typeof w.requestAnimationFrame === 'function') w.requestAnimationFrame(fn);
  else window.setTimeout(() => fn(performance.now()), 16);
};

let toastStack: HTMLElement | null = null;

/** 功业钤印横幅：朱印一字 + 榜书标题 + 小字，堆叠于顶栏之下 */
export function sealToast(main: string, sub = ''): void {
  if (!toastStack) {
    toastStack = document.createElement('div');
    toastStack.className = 'seal-stack';
    document.body.appendChild(toastStack);
  }
  const el = document.createElement('div');
  el.className = 'seal-toast';
  el.innerHTML = `<span class="st-seal">功</span><span class="st-body"><b>${main}</b>${sub ? `<i>${sub}</i>` : ''}</span>`;
  toastStack.appendChild(el);
  window.setTimeout(() => el.remove(), 3200);
}

/** 震屏：克城/受挫时舆图一撼 */
export function quake(host: HTMLElement): void {
  if (reducedMotion()) return;
  host.classList.remove('quaking');
  void host.offsetWidth;
  host.classList.add('quaking');
  window.setTimeout(() => host.classList.remove('quaking'), 500);
}

/** 数字滚动：el 内文本从 from 滚到 to，每帧以 fmt 格式化 */
interface NumberRoll { start: number; to: number; shown: number; fmt: (n: number) => string; t0: number; ms: number }
const numberRolls = new WeakMap<HTMLElement, NumberRoll>();

/** 数字滚动：el 内文本从 from 滚到 to，每帧以 fmt 格式化；
 *  滚动途中再次调用时从当前显示值平滑改道到新目标，不闪回旧值，也不叠加第二条滚动 */
export function countUp(el: HTMLElement, from: number, to: number, fmt: (n: number) => string, ms = 600): void {
  if (reducedMotion()) {
    numberRolls.delete(el);
    el.textContent = fmt(to);
    return;
  }
  const running = numberRolls.get(el);
  if (running && running.to === to) { running.fmt = fmt; return; }
  const start = running ? running.shown : from;
  if (start === to) { numberRolls.delete(el); el.textContent = fmt(to); return; }
  numberRolls.set(el, { start, to, shown: start, fmt, t0: performance.now(), ms });
  if (running) return; // 已有 rAF 循环在跑，每帧读取最新滚动记录即可
  const step = (t = performance.now()): void => {
    const roll = numberRolls.get(el);
    if (!roll) return;
    const p = Math.min(1, (t - roll.t0) / roll.ms);
    const eased = 1 - Math.pow(1 - p, 3);
    roll.shown = roll.start + (roll.to - roll.start) * eased;
    el.textContent = roll.fmt(Math.round(roll.shown));
    if (p < 1) raf(step);
    else if (numberRolls.get(el) === roll) { numberRolls.delete(el); el.textContent = roll.fmt(roll.to); }
  };
  raf(step);
}

/** 资源变动淡入后停留，连续结算只延长显示时间，淡出中也能平滑恢复 */
export const deltaBadge = (host: HTMLElement, text: string, up: boolean): { el: HTMLElement; extend: () => void } => {
  const el = document.createElement('span');
  el.className = `delta ${up ? 'up' : 'down'}`;
  el.textContent = text;
  const fadeMs = 800;
  el.style.setProperty('--delta-fade', `${fadeMs}ms`);
  host.appendChild(el);
  let timer: number;
  /** 从最近一次变化开始重新计时 */
  const extend = (): void => {
    window.clearTimeout(timer);
    el.classList.remove('fading');
    timer = window.setTimeout(() => {
      el.classList.add('fading');
      timer = window.setTimeout(() => el.remove(), fadeMs + 100);
    }, 2400);
  };
  extend();
  return { el, extend };
};

/** 顶栏同一资源在显示期间合并增减，重建顶栏或切换战局时清场 */
export class DeltaBadgeLayer {
  private live = new Map<string, { el: HTMLElement; anchor: number; extend: () => void }>();

  /** 合并或新开一枚徽记：prev 为本次变化前的值，anchor 为徽记诞生时的累计起点 */
  show(key: string, host: HTMLElement, prev: number, cur: number, fmt: (n: number) => string): void {
    const stale = this.live.get(key);
    if (stale && !stale.el.isConnected) this.live.delete(key);
    const entry = this.live.get(key);
    if (entry) {
      const delta = cur - entry.anchor;
      entry.el.textContent = `${delta >= 0 ? '+' : '-'}${fmt(Math.abs(delta))}`;
      entry.el.classList.toggle('up', delta >= 0);
      entry.el.classList.toggle('down', delta < 0);
      entry.extend();
      return;
    }
    const { el, extend } = deltaBadge(host, `${cur > prev ? '+' : '-'}${fmt(Math.abs(cur - prev))}`, cur > prev);
    this.live.set(key, { el, anchor: prev, extend });
  }

  /** 移除全部在飞徽记：换势力重建顶栏、读档导入新战局时调用，避免旧数字挂到新局面 */
  clear(): void {
    for (const entry of this.live.values()) entry.el.remove();
    this.live.clear();
  }
}

/** 舆图浮字：在指定宿主内 (x, y) 处飘出一句榜书 */
export function floatAt(host: HTMLElement, x: number, y: number, text: string, cls = ''): void {
  const el = document.createElement('div');
  el.className = `float-fx map-float ${cls}`.trim();
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.textContent = text;
  host.appendChild(el);
  window.setTimeout(() => el.remove(), 1700);
}
