import { entityText } from './entity-text';
import { sfx } from './audio';
import { openDialog } from './dialog-focus';
import { escapeHtml } from './labels';
import { icon, type IconName } from './icons';
import type { Highlight } from './highlights';
import { actionArt } from './art/action-art';

export const ACTION_BEAT_MS = 1100;

export interface ActionOutcome {
  ok: boolean;
  message: string;
  highlights: Highlight[];
  onEnlist?: (generalId: string) => void;
}

interface ActionScene {
  actor: string;
  title: string;
  action: string;
  beats: readonly string[];
  art: string;
}

const actionNarration: Partial<Record<string, readonly string[]>> = {
  search: ['晨雾初散，一行人轻骑出城。', '村口茶摊上，往来客商正谈论近事。', '暮鼓响起，城门前传来马蹄声。'],
  commerce: ['天刚放亮，街边铺户陆续开门。', '商队牵着驮马，沿长街缓缓入市。', '日暮收摊，店家清点着今日的进账。'],
  agriculture: ['春雨过后，田埂上还沾着湿泥。', '耕牛踏过水田，新渠引来活水。', '稻穗低垂，田间响起收割声。'],
  defense: ['晨光下，墙缝里的碎土簌簌落下。', '木架高起，夯土声响彻城头。', '守卒登上新砌的垛口，举目远望。'],
  settle: ['城门外，携家带口的百姓排起长队。', '热粥出锅，孩子们捧着碗围了过来。', '入夜，新搭的屋舍里亮起了灯火。'],
};

const actionIcons: Record<string, IconName> = {
  commerce: 'commerce', agriculture: 'agriculture', defense: 'city',
  settle: 'people', conscript: 'flag', reserve: 'flag', train: 'attack',
  search: 'talent', treasure: 'treasure', seektreasure: 'treasure', recruit: 'people', research: 'book',
};

/** 保留正负号并着色，先转义原文以免插入不可信标记
 * @param message 结算产生的纯文本
 */
export const formatActionResult = (message: string): string => entityText(message).replace(
  /([+＋−－-])\s*\d+(?:[,，]\d{3})*(?:\.\d+)?%?/g,
  value => `<strong class="action-delta ${/^[+＋]/.test(value) ? 'is-gain' : 'is-loss'}">${value}</strong>`,
);

/** 独立军令弹窗：步骤与结果共用同一画面，结果必须由玩家主动收起 */
export const createActionDialog = (root: HTMLElement, scene: ActionScene, onClose: () => void) => {
  const previous = document.activeElement;
  // 已验收的场景画覆盖矢量过程场景；图片缺失或加载失败时由 mountActionArtFallback 回退
  const art = actionArt(scene.action);
  const dialog = document.createElement('dialog');
  dialog.className = 'action-dialog';
  const narration = actionNarration[scene.action];
  dialog.classList.toggle('has-narration', !!narration);
  // 城名与军令名不再在弹窗左上角重复占位，读屏仍由 aria-label 交代谁在做哪条军令
  dialog.setAttribute('aria-label', `${scene.actor} · ${scene.title}`);
  dialog.setAttribute('aria-busy', 'true');
  const isJourney = ['search', 'treasure', 'seektreasure', 'recruit'].includes(scene.action);
  dialog.innerHTML = `<section class="action-content">
    <div class="action-scene ${isJourney ? 'action-journey' : 'action-work'}${art ? ' action-scene-art' : ''}" aria-hidden="true">
      <div class="action-scenery">${scene.art}</div>
      <div class="action-route"></div>
      <div class="action-worker">${icon(isJourney ? 'people' : actionIcons[scene.action] ?? 'book')}</div>
      <div class="action-milestones">${scene.beats.map(() => '<span></span>').join('')}</div>
      ${art ? `<img class="action-art-img" data-action-art src="${art}" alt="" />` : ''}
    </div>
    <ol class="action-steps">${scene.beats.map(beat => `<li>${entityText(beat)}</li>`).join('')}</ol>
    <div class="action-report" role="status" aria-live="polite"><p class="action-beat"></p></div>
  </section>`;
  root.append(dialog);
  // 淡入等图片真正就绪再播：预取命中时立即就绪，未命中也不会在加载完成前先露空场景再突现
  const artImg = dialog.querySelector<HTMLImageElement>('.action-art-img');
  if (artImg) {
    const markLoaded = (): void => artImg.classList.add('is-loaded');
    if (artImg.complete && artImg.naturalWidth > 0) markLoaded();
    else artImg.addEventListener('load', markLoaded, { once: true });
  }
  let isComplete = false;
  let isClosed = false;
  let hasRecruitChoice = false;

  /** 销毁时同样停止音效，恢复仍然存在的原操作焦点 */
  const close = (): void => {
    if (isClosed) return;
    isClosed = true;
    sfx.stopCelebration();
    dialog.remove();
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
  };
  /** 演出中禁止误触，结果出现后才接受关闭 */
  const dismiss = (): void => {
    if (!isComplete || isClosed) return;
    close();
    onClose();
  };
  dialog.addEventListener('click', event => {
    event.stopPropagation();
    if (hasRecruitChoice) return;
    // 原生 dialog 的遮罩点击也以 dialog 为 target，必须检查真实边界
    const rect = dialog.getBoundingClientRect();
    if (event.target !== dialog || event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom) dismiss();
  });
  dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.target instanceof Element && event.target.closest('button')) return;
    if (hasRecruitChoice && event.key !== 'Escape') return;
    if (['Enter', ' ', 'Escape'].includes(event.key)) { event.preventDefault(); if (!event.repeat) dismiss(); }
  });
  openDialog(dialog);
  // 固定弹框高度：打开时量得过程画面高度并锁定，出结果后外框不再变高闪动；
  // 结果更高时在框内滚动，不撑破也不回缩
  dialog.style.height = `${dialog.offsetHeight}px`;

  /** 阶段推进保留场景，人物移动、作业与进度同步变化 */
  const step = (index: number): void => {
    if (isClosed || isComplete) return;
    dialog.style.setProperty('--action-progress', String((index + 1) / scene.beats.length));
    dialog.dataset.step = String(index);
    dialog.querySelector('.action-beat')!.innerHTML = entityText(narration?.[index] ?? scene.beats[index]);
    dialog.querySelectorAll('.action-steps li').forEach((el, i) => {
      el.classList.toggle('done', i < index);
      el.classList.toggle('current', i === index);
      if (i === index) el.setAttribute('aria-current', 'step');
      else el.removeAttribute('aria-current');
    });
    dialog.querySelectorAll('.action-milestones span').forEach((el, i) => el.classList.toggle('on', i <= index));
    sfx.actionBeat(isJourney ? 'journey' : 'work', index);
  };

  /** 完整回报与新武将、宝物直接揭晓，绝不另起成果弹窗 */
  const reveal = (result: ActionOutcome): void => {
    if (isClosed || isComplete) return;
    isComplete = true;
    dialog.dataset.complete = 'true';
    dialog.setAttribute('aria-busy', 'false');
    hasRecruitChoice = !!result.onEnlist && result.highlights.some(item => item.generalId);
    dialog.classList.toggle('has-recruit-choice', hasRecruitChoice);
    dialog.classList.toggle('has-rewards', result.highlights.length > 0);
    const hasDiscoveryProfile = result.highlights.some(item => item.discoveryProfile);
    dialog.classList.toggle('has-discovery-profile', hasDiscoveryProfile);
    if (hasDiscoveryProfile) dialog.style.removeProperty('height');
    const report = result.message.replace(/^第\s*\d+\s*(?:回合|旬)\s*·\s*/, '');
    dialog.querySelector('.action-report')!.innerHTML = `${hasRecruitChoice ? '' : `${result.ok ? '' : '<p class="action-result-title">未能成事</p>'}<p class="action-result">${formatActionResult(report)}</p>`}
      ${result.highlights.map(item => item.discoveryProfile ?? `<div class="action-reward"><div class="action-reward-art">${item.art}</div><div class="action-reward-info"><h2>${entityText(item.name)}</h2>${item.profile ?? ''}<p>${entityText(item.detail)}</p><div class="action-stats">${item.stats.map(stat => `<span>${formatActionResult(stat)}</span>`).join('')}</div></div></div>`).join('')}
      ${hasRecruitChoice ? `<div class="action-result-actions"><button type="button" class="action-later">暂不登用</button>${result.highlights.filter(item => item.generalId).map(item => `<button type="button" class="action-enlist" data-enlist="${escapeHtml(item.generalId!)}">登用</button>`).join('')}</div>` : hasDiscoveryProfile ? '<footer class="action-result-actions tac-dialog-actions"><button type="button" class="action-dismiss tac-primary">知道了</button></footer>' : ''}`;
    if (hasDiscoveryProfile) {
      const actions = dialog.querySelector('.action-result-actions');
      if (actions) dialog.querySelector('.action-content')!.append(actions);
    }
    if (hasRecruitChoice || hasDiscoveryProfile) {
      const heading = dialog.querySelector<HTMLElement>('.discovery-heading h2, .action-reward h2')!;
      // 登用有独立操作区，按实际内容定高，避免沿用过程画面的矮窗口
      dialog.style.removeProperty('height');
      heading.classList.add('dialog-focus-root');
      heading.tabIndex = -1;
      heading.focus();
    }
    dialog.querySelectorAll<HTMLButtonElement>('[data-enlist]').forEach(button => {
      button.addEventListener('click', event => {
        event.stopPropagation();
        if (isClosed) return;
        const id = button.dataset.enlist!;
        dismiss();
        result.onEnlist?.(id);
      });
    });
    dialog.querySelector('.action-dismiss')?.addEventListener('click', event => { event.stopPropagation(); dismiss(); });
    dialog.querySelector('.action-later')?.addEventListener('click', event => { event.stopPropagation(); dismiss(); });
    dialog.querySelectorAll('.action-steps li').forEach(el => { el.className = 'done'; el.removeAttribute('aria-current'); });
    if (result.highlights.length) sfx.celebrate(result.highlights[0].kind);
    else if (result.ok) sfx.confirm();
    else sfx.fail();
  };
  step(0);
  return { step, reveal, close };
};
