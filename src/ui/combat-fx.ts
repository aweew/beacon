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

/** 笔锋：起笔顿出钝头、行笔最重、收笔提成锐尾；上下缘同 x 对位，不自交 */
const BLADE_D = 'M30 92 C 140 74, 240 60, 350 52 C 460 44, 560 36, 650 34'
  + ' C 760 34, 860 36, 950 44 C 1040 50, 1120 56, 1185 64'
  + ' C 1120 62, 1040 66, 950 72 C 860 78, 760 82, 650 84 C 560 86, 460 90, 350 92'
  + ' C 240 96, 140 102, 36 108 Z';
/** 飞白：纸色细笔穿在锋肚里，笔毫分叉露纸；两笔一浓一淡，不洒在刀锋外 */
const DRY_D1 = 'M120 96 C 320 76, 520 62, 700 58 C 880 55, 1040 58, 1160 63';
const DRY_D2 = 'M300 78 C 500 62, 700 52, 900 52 C 1020 53, 1100 56, 1170 62';

let bladeSeq = 0;
/** 一笔墨刀：附晕染残影与锋内飞白；湍流滤镜让墨边微糙不像印刷体；clip 揭示由 CSS 负责 */
const blade = (cls: string): string => {
  const uid = `b${++bladeSeq}`;
  return `<svg class="cf-slash ${cls}" viewBox="0 0 1200 150" preserveAspectRatio="none" aria-hidden="true">`
    + `<defs><filter id="cf-rough-${uid}" x="-6%" y="-90%" width="112%" height="280%">`
    + `<feTurbulence type="fractalNoise" baseFrequency="0.04 0.09" numOctaves="2" seed="11" result="n"/>`
    + `<feDisplacementMap in="SourceGraphic" in2="n" scale="5"/>`
    + `</filter></defs>`
    + `<g filter="url(#cf-rough-${uid})">`
    + `<path class="cf-bleed" d="${BLADE_D}"/>`
    + `<path class="cf-blade" d="${BLADE_D}"/>`
    + `<path class="cf-dry d1" d="${DRY_D1}"/>`
    + `<path class="cf-dry d2" d="${DRY_D2}"/>`
    + `</g></svg>`;
};

/**
 * 暴击切镜（参考三国志 11 的刀光与鼓点，压缩到 ~750ms，视觉与事件横幅同族）：
 * 暖纸白闪 + 四缘晕墨 + 两笔交叠墨刀（交点溅墨）+ 右侧竖题签「会心一击」钤印
 * + 左侧楷体朱字伤害 + 整屏微震。减弱动效下退化为静帧；限流窗口内只留一道墨刀。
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
    <div class="cf-ink"></div>
    ${blade('s1')}
    ${blade('s2')}
    <i class="cf-splat p1"></i><i class="cf-splat p2"></i><i class="cf-splat p3"></i>
    <div class="cf-slip"><span class="cf-slip-text">会心一击</span><span class="cf-slip-seal">會</span></div>
    <div class="cf-hit"><span class="cf-name">${escapeHtml(name)}</span><b class="cf-dmg">−${dmg}</b></div>`;
  if (!still) el.classList.add('shake');
  critTimer = setTimeout(() => { el.remove(); if (critLayer === el) critLayer = null; }, 780);
}

/** 限流窗口内的轻量暴击：只闪一道墨刀与白闪，250ms 自毁 */
function miniSlash(): void {
  if (reducedMotion()) return;
  const el = makeLayer('cf-crit mini');
  el.innerHTML = `
    <div class="cf-flash"></div>
    ${blade('s1')}`;
  setTimeout(() => el.remove(), 280);
}

/**
 * 终结一击斩印：晕墨压屏 + 朱砂圆相一笔环 + 绢色楷体「斬」砸落 + 战果小字。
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
      <svg class="cf-enso" viewBox="0 0 200 200" aria-hidden="true">
        <circle class="cf-enso-ring" cx="100" cy="100" r="84"/>
        <circle class="cf-enso-dry" cx="100" cy="100" r="91"/>
      </svg>
      <span class="cf-kill-stamp">斬</span>
      <i class="cf-splat k1"></i><i class="cf-splat k2"></i>
    </div>
    <span class="cf-kill-text">${escapeHtml(killer)} 阵前斩落 ${escapeHtml(fallen)}</span>`;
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
