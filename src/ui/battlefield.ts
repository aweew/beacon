import { entityText } from './entity-text';
import type { BattleReport } from '../core/battle';
import { BATTLE_PLANS } from '../core/siege';
import { fmtNum } from '../core/format';
import type { GameState } from '../core/types';
import { escapeHtml } from './labels';
import { bindBackdropDismiss, focusDialog } from './dialog-focus';
import { retriggerAnim } from './fx';
import { sfx } from './audio';

/** 以军阵、箭线、城垣和旗帜呈现当前真实战斗快照 */
const fieldSVG = (attacking: number, defending: number, wall: number, breached: boolean): string => {
  /** 每侧最多24个兵俑标记，数量仅表达阵势，不作人数映射 */
  const soldiers = (side: 'attack' | 'defend', count: number): string => Array.from({ length: count > 0 ? 24 : 0 }, (_, i) => {
    const x = (side === 'attack' ? 120 : 570) + (i % 6) * 24;
    const y = 230 + Math.floor(i / 6) * 27;
    return `<g transform="translate(${x} ${y})" class="field-${side}"><circle cy="-12" r="4"/><path d="M-5-6h10l3 13H-8z M-4 7v9m8-9v9 M9-16v26"/></g>`;
  }).join('');
  return `<svg class="battlefield" viewBox="0 0 880 390" role="img" aria-label="攻方军阵在左，守方城垣在右${breached ? '，城垣已破' : ''}">
    <path d="M0 145L100 85 210 150 320 100 440 160 600 70 760 130 880 90V390H0Z" fill="#dce2d6"/>
    <path d="M0 215Q240 165 440 210T880 190V390H0Z" fill="#c7d0bb"/>
    <path d="M0 350Q320 260 880 350" fill="none" stroke="#ede6cf" stroke-width="68"/>
    <g fill="#758378" stroke="#46574e" stroke-width="2"><path d="M525 210V122h30v-16h20v16h35v-16h20v16h35v-16h20v16h35v-16h20v16h35v88Z"/>
    <path d="M510 215V95h55v120m170 0V95h55v120"/><path d="M500 95l38-30 38 30m150 0 36-30 38 30" fill="#344d47"/>
    <path d="M627 210v-47q23-35 46 0v47" fill="#273c37"/>
    ${breached ? '<path d="M600 122l16 35-23 18 20 35h-35l8-45-8-43" fill="#dce2d6" stroke="none"/>' : ''}</g>
    <path d="M145 202V104m0 2h76l-16 20 16 20h-76" fill="#466858" stroke="#29483c" stroke-width="3"/>
    <text x="166" y="134" fill="white" font-size="22">攻</text>
    <path d="M698 105V32m0 2h60l-12 18 12 18h-60" fill="#a75543" stroke="#743e32" stroke-width="3"/>
    <text x="714" y="60" fill="white" font-size="20">守</text>
    ${soldiers('attack', attacking)}${soldiers('defend', defending)}
    <g fill="none" stroke="#8b7658" stroke-width="2" stroke-dasharray="7 9"><path d="M275 228Q420 60 590 200"/><path d="M300 252Q440 90 615 215"/></g>
    <text x="440" y="375" text-anchor="middle" fill="#34473e" font-size="15">${breached ? '城垣缺口 · 争夺通道' : `城垣防御 ${wall}`} · 军阵为示意，人数以战况为准</text>
  </svg>`;
};

/** 战斗回放只读取已结算快照；暂停、快进和重播不会重复扣兵或重复发奖 */
export const showBattlefield = (root: HTMLElement, s: GameState, report: BattleReport): Promise<void> => new Promise((resolve) => {
  const overlay = document.createElement('div');
  overlay.className = 'overlay battle-overlay';
  const oldFocus = document.activeElement as HTMLElement | null;
  const target = s.cities[report.toId];
  overlay.innerHTML = `<section class="modal battle-modal" role="dialog" aria-modal="true" aria-labelledby="battle-title">
    <header class="battle-heading"><div><small>烽火逐鹿 / 城下交锋</small><h2 id="battle-title">${entityText(target.name)}之战</h2></div><span>${BATTLE_PLANS[report.plan].name} · 战斗回放</span></header>
    <div class="battle-sides"><div><small>进攻 · ${escapeHtml(s.factions[report.attacker].name)}</small><strong id="battle-atk"></strong><progress id="battle-atk-bar" max="${report.troops}"></progress></div><span class="battle-versus">对阵</span><div><small>防守 · ${escapeHtml(report.defender ? s.factions[report.defender].name : '无主守军')}</small><strong id="battle-def"></strong><progress id="battle-def-bar" max="${Math.max(1, report.initialDefenders)}"></progress></div></div>
    <div id="battle-scene"></div>
    <nav class="battle-timeline" aria-label="战斗轮次">${report.rounds.map((r, i) => `<button data-round="${i}">${String(r.round).padStart(2, '0')}<span>${r.phase}</span></button>`).join('')}</nav>
    <div class="battle-status" aria-live="polite"></div>
    <div class="battle-controls"><button id="battle-pause">暂停</button><button id="battle-speed">速度 ×1</button><button id="battle-replay">重播</button><button class="primary" id="battle-finish">查看战果</button></div>
  </section>`;
  root.appendChild(overlay);
  const dialog = overlay.querySelector<HTMLElement>('.battle-modal')!;
  let cursor = -1;
  let paused = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let speed = 1;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pauseButton = overlay.querySelector<HTMLButtonElement>('#battle-pause')!;
  /** 刷新当前回合数据及选中态 */
  const render = (): void => {
    const r = report.rounds[cursor];
    const a = r?.attackers ?? report.troops;
    const d = r?.defenders ?? report.initialDefenders;
    const wall = r?.wall ?? report.initialDefense;
    overlay.querySelector('#battle-atk')!.textContent = `${fmtNum(a)} 兵`;
    overlay.querySelector('#battle-def')!.textContent = `${fmtNum(d)} 兵`;
    overlay.querySelector<HTMLProgressElement>('#battle-atk-bar')!.value = a;
    overlay.querySelector<HTMLProgressElement>('#battle-def-bar')!.value = d;
    overlay.querySelector('#battle-scene')!.innerHTML = fieldSVG(a, d, wall, wall === 0);
    overlay.querySelector('.battle-status')!.innerHTML = r
      ? `<b>第 ${r.round} 轮 · ${r.phase}</b><span>本轮伤亡：攻 ${fmtNum(r.attackerLoss)} / 守 ${fmtNum(r.defenderLoss)} · 战斗士气 ${r.attackerMorale} / ${r.defenderMorale}</span><p>${entityText(r.text)}</p>`
      : `<b>两军列阵 · ${entityText(target.name)}</b><span>城防 ${wall} · ${report.forces.length} 路合兵</span><p>${report.initialDefenders ? '军阵已就位，即将展开城下交锋。' : '此地无守军，联军直接入驻。'}</p>`;
    overlay.querySelectorAll<HTMLButtonElement>('[data-round]').forEach((b) => b.setAttribute('aria-current', String(Number(b.dataset.round) === cursor)));
    pauseButton.textContent = paused ? '继续' : '暂停';
  };
  /** 按选定速度推进，末轮自动暂停 */
  const schedule = (): void => {
    clearTimeout(timer);
    if (paused) return;
    timer = setTimeout(() => {
      if (cursor < report.rounds.length - 1) cursor++;
      if (cursor >= report.rounds.length - 1) paused = true;
      render(); schedule();
      // 回合推进即一次交锋：战景轻撼 + 远雷般的交击声（减弱动效与静音自然降级）
      const scene = overlay.querySelector('#battle-scene');
      if (scene) {
        retriggerAnim(scene, 'impact');
        sfx.clash();
      }
    }, 1300 / speed);
  };
  pauseButton.onclick = () => { paused = !paused; render(); schedule(); };
  overlay.querySelector<HTMLButtonElement>('#battle-speed')!.onclick = (e) => { speed = speed === 1 ? 2 : 1; (e.currentTarget as HTMLButtonElement).textContent = `速度 ×${speed}`; schedule(); };
  overlay.querySelector<HTMLButtonElement>('#battle-replay')!.onclick = () => { cursor = -1; render(); schedule(); };
  overlay.querySelectorAll<HTMLButtonElement>('[data-round]').forEach((b) => { b.onclick = () => { cursor = Number(b.dataset.round); paused = true; render(); schedule(); }; });
  /** 关闭回放并恢复原焦点 */
  const finish = (): void => { clearTimeout(timer); overlay.remove(); oldFocus?.focus(); resolve(); };
  overlay.querySelector<HTMLButtonElement>('#battle-finish')!.onclick = finish;
  bindBackdropDismiss(overlay, finish);
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(); }
    if (e.key === 'Tab') {
      const buttons = Array.from(overlay.querySelectorAll<HTMLButtonElement>('button'));
      const first = buttons[0]; const last = buttons[buttons.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  render(); schedule(); focusDialog(dialog);
});
