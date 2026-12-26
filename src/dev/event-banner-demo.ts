/**
 * 事件横幅演出演示页（仅开发调试，不进游戏主流程、不进生产构建）。
 * vite dev 下访问 /demo/event-banner.html：顶栏换事件、重播入场，
 * 数字键 1–N 抉择与游戏内完全一致（同一 mountEventBanner）。
 */
import '../styles.css';
import '../ui/event-banner.css';
import { createNewGame } from '../core/engine';
import { EVENTS, type EventDef } from '../core/events';
import { mountEventBanner } from '../ui/event-banner';
import type { GameState } from '../core/types';

const bar = document.getElementById('demo-bar');
const overlayRootEl = document.getElementById('overlay-root');
if (!bar || !overlayRootEl) throw new Error('演示页缺少挂载点');
const overlayRoot: HTMLElement = overlayRootEl;

/** 演示战局：只用于纪年小签与抉择结算，不落盘 */
const s: GameState = createNewGame(20261226);

bar.innerHTML = `
  <div class="row">
    <b>事件横幅 · 演出演示</b>
    <label>事件 <select id="ev"></select></label>
    <button id="replay" type="button">重播入场</button>
    <span class="note">数字键 1–N 抉择 · 本页仅开发调试用</span>
  </div>
  <div class="log" id="log"></div>`;

const select = bar.querySelector<HTMLSelectElement>('#ev')!;
const replay = bar.querySelector<HTMLButtonElement>('#replay')!;
const log = bar.querySelector<HTMLElement>('#log')!;

for (const ev of EVENTS) {
  const opt = document.createElement('option');
  opt.value = ev.id;
  opt.textContent = ev.title;
  select.appendChild(opt);
}

let current: EventDef = EVENTS[0];
/** 横幅开屏期间禁用顶栏，避免二次挂载残留旧键盘监听 */
let open = false;

const setEnabled = (on: boolean): void => {
  select.disabled = !on;
  replay.disabled = !on;
};

const advanceMonth = (): void => {
  s.month += 1;
  if (s.month > 12) {
    s.month = 1;
    s.year += 1;
  }
};

async function play(ev: EventDef): Promise<void> {
  current = ev;
  select.value = ev.id;
  overlayRoot.replaceChildren();
  advanceMonth();
  open = true;
  setEnabled(false);
  log.innerHTML = `已发军报：<em>${ev.title}</em> · ${s.year}年${s.month}月 —— 等待抉择`;
  await mountEventBanner(overlayRoot, s, ev, (msg) => {
    log.innerHTML = `「${ev.title}」结算：<em>${msg}</em> —— 可重播入场再观演出`;
  });
  open = false;
  setEnabled(true);
}

select.addEventListener('change', () => {
  if (open) return;
  const ev = EVENTS.find((e) => e.id === select.value);
  if (ev) void play(ev);
});
replay.addEventListener('click', () => {
  if (!open) void play(current);
});

void play(current);
