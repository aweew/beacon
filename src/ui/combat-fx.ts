/**
 * 战斗演出特效：暴击切镜、终结斩印、伤害飘字。
 * 规范见 docs/combat-fx-design.md。全部为一次性 DOM + CSS 动画，播完自毁；
 * 切镜层 pointer-events:none 不拦截点击；jsdom 与减弱动效环境安全空转。
 */

import { reducedMotion } from './fx';
import { sfx } from './audio';
import { escapeHtml } from './labels';

/** 连续暴击限流窗口：窗口内再次暴击只放一道刀光，不重播整幅切镜 */
const CRIT_THROTTLE_MS = 900;
/** 负无穷起点：页面加载初期 performance.now() 很小的时候，首次暴击也必须是整幅切镜 */
let lastCritAt = -Infinity;
let critLayer: HTMLElement | null = null;
let critTimer: ReturnType<typeof setTimeout> | undefined;
let killLayer: HTMLElement | null = null;
let killTimer: ReturnType<typeof setTimeout> | undefined;

const makeLayer = (cls: string): HTMLElement => {
  const el = document.createElement('div');
  el.className = cls;
  el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);
  return el;
};

/**
 * 暴击切镜（参考三国志 11 的刀光与鼓点，压缩到 ~750ms）：
 * 白闪 + 对角刀光 + 朱色斜幅（榜书「会心一击」· 攻击者名 · 伤害）扫入扫出 + 整屏微震。
 * 减弱动效下退化为静态横幅静帧；限流窗口内退化为单道刀光。
 */
export function critCutIn(name: string, dmg: number): void {
  const now = performance.now();
  if (now - lastCritAt < CRIT_THROTTLE_MS) {
    miniSlash();
    return;
  }
  lastCritAt = now;
  sfx.critSting();
  if (critLayer) { clearTimeout(critTimer); critLayer.remove(); }
  const still = reducedMotion();
  const el = makeLayer(`cf-crit${still ? ' still' : ''}`);
  critLayer = el;
  el.innerHTML = `
    <div class="cf-flash"></div>
    <i class="cf-slash s1"></i>
    <i class="cf-slash s2"></i>
    <div class="cf-banner">
      <span class="cf-word">会心一击</span>
      <span class="cf-name">${escapeHtml(name)}</span>
      <span class="cf-dmg">−${dmg}</span>
    </div>`;
  if (!still) el.classList.add('shake');
  critTimer = setTimeout(() => { el.remove(); if (critLayer === el) critLayer = null; }, 780);
}

/** 限流窗口内的轻量暴击：只闪一道刀光与白闪，250ms 自毁 */
function miniSlash(): void {
  if (reducedMotion()) return;
  const el = makeLayer('cf-crit mini');
  el.innerHTML = `
    <div class="cf-flash"></div>
    <i class="cf-slash s1"></i>`;
  setTimeout(() => el.remove(), 280);
}

/**
 * 终结一击斩印：暗色帷帐压屏 + 朱印大字「斬」砸落 + 战果小字。
 * ~850ms 自毁；不阻塞结算流程。
 */
export function killCutIn(killer: string, fallen: string): void {
  sfx.killStamp();
  if (killLayer) { clearTimeout(killTimer); killLayer.remove(); }
  const still = reducedMotion();
  const el = makeLayer(`cf-kill${still ? ' still' : ''}`);
  killLayer = el;
  el.innerHTML = `
    <div class="cf-veil"></div>
    <div class="cf-kill-body">
      <span class="cf-kill-stamp">斬</span>
      <span class="cf-kill-text">${escapeHtml(killer)} 阵前斩落 ${escapeHtml(fallen)}</span>
    </div>`;
  killTimer = setTimeout(() => { el.remove(); if (killLayer === el) killLayer = null; }, 900);
}

/** 卡牌上飘出伤害数字：暴击用朱大字号，普通用墨色小字号 */
export function floatDamage(card: HTMLElement, dmg: number, crit = false): void {
  if (dmg <= 0) return;
  const el = document.createElement('span');
  el.className = `cf-dmg-float${crit ? ' crit' : ''}`;
  el.textContent = `−${dmg}`;
  card.appendChild(el);
  setTimeout(() => el.remove(), 950);
}

/** 清场：切换战局或关闭演出时移除在飞的切镜层 */
export function clearCombatFx(): void {
  clearTimeout(critTimer);
  clearTimeout(killTimer);
  critLayer?.remove();
  killLayer?.remove();
  critLayer = null;
  killLayer = null;
}
