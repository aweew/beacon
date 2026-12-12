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
export function countUp(el: HTMLElement, from: number, to: number, fmt: (n: number) => string, ms = 600): void {
  if (reducedMotion() || from === to) {
    el.textContent = fmt(to);
    return;
  }
  const t0 = performance.now();
  const step = (t = performance.now()): void => {
    const p = Math.min(1, (t - t0) / ms);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = fmt(Math.round(from + (to - from) * eased));
    if (p < 1) raf(step);
  };
  raf(step);
}

/** 增量徽记：+N 绿 / -N 朱，浮于资源牌内淡出 */
export function deltaBadge(host: HTMLElement, text: string, up: boolean): void {
  const el = document.createElement('span');
  el.className = `delta ${up ? 'up' : 'down'}`;
  el.textContent = text;
  host.appendChild(el);
  window.setTimeout(() => el.remove(), 1600);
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
