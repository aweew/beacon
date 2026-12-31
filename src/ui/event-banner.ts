import { entityText } from './entity-text';
/**
 * 事件横幅母版：月度事件共用的整幅卷轴——插画铺满面板，下缘化入绢色承接跋文，
 * 题字钤印压在画上，跋文松烟墨字排在化绢处，画与跋一体不分层。
 * 插画打底 + 竖排榜书题字 + 朱红钤印 + 诗句位 + 卷草纹角饰，所有事件同一骨架，
 * 统一感即质感。入场编排（缓推镜头、金光扫题、逐字浮现、光尘）全部交给 CSS：
 * prefers-reduced-motion 下被全局规则压缩为静帧，交互不受动画影响，抉择始终即时可点。
 */
import { EventDef, applyEventChoice } from '../core/events';
import { GameState } from '../core/types';
import { escapeHtml } from './labels';
import { sfx } from './audio';
import { focusDialog } from './dialog-focus';

/** 场景画暂以现有军令场景充数；key-art 人物主视觉变体检成后只改这张表 */
const EVENT_ART: Record<string, string> = {
  harvest: 'agriculture',
  bandits: 'conscript',
  refugees: 'settle',
  scholar: 'enlist',
  rain: 'search',
  horses: 'train',
  bronze: 'treasure',
  soldiers_family: 'reserve',
  treasure_vein: 'treasure',
};

/** 诗句位：一句短引，竖排于题字之侧；缺省不显示 */
const EVENT_VERSE: Record<string, string> = {
  harvest: '甘泽所被 禾黍盈亩',
  bandits: '妖氛昼晦 王师临之',
  refugees: '流民如归 炊烟再起',
  scholar: '负笈而来 如鸟投林',
  rain: '好雨知时 万物发生',
  horses: '骏马贡至 嘶风向北',
  bronze: '宝鼎出现 于以吉祥',
  soldiers_family: '岂曰无衣 与子同裳',
  treasure_vein: '宝气贯夜 掘之必得',
};

/** 白话提要：一句说清「出了什么事、在决什么」，两问与两项抉择一一对应；史文另作注脚。
 *  措辞标准：中学生读一遍就懂，不用生僻字、不做半文半白 */
const EVENT_BRIEF: Record<string, string> = {
  harvest: '今年大丰收，各城粮仓都装满了。这些粮食是开仓发给百姓，还是卖掉换钱？',
  bandits: '贼人在边境抢劫州县。是派兵去剿灭，还是花钱把他们打发走？',
  refugees: '大量灾民拖家带口逃来边境。是开门收留、增加人口，还是不开门、省下粮食？',
  scholar: '有位很有名的读书人来投奔。是诚心招待、招揽人才，还是给笔钱送他走？',
  rain: '旱了很久，终于下雨，庄稼有救。是花钱祭天谢恩、提振农业，还是抓紧囤粮、防备荒年？',
  horses: '边地送来几十匹好马。是编进军队当骑兵，还是赏给将领、换他们忠心？',
  bronze: '农田里挖出一口铜鼎，都说这是吉兆。是向天下宣告、提升士气威望，还是卖掉换钱当军费？',
  soldiers_family: '连年打仗，士兵家里过得很苦，怨声越来越大。是发钱抚恤、稳住军心，还是先不管？',
  treasure_vein: '夜里观星，发现境内有座城下埋着宝贝。是挑个好日子挖出来，还是怕惊动它、先不动？',
};

const FALLBACK_ART = 'search';

/** 抉择序号印：甲乙丙丁，旧式签牌语 */
const MARKS = ['甲', '乙', '丙', '丁', '戊'];

/** 卷草纹角饰：一枚母版靠 CSS 翻转铺满四角 */
const CORNER = `<svg class="eb-corner" viewBox="0 0 46 46" aria-hidden="true" focusable="false">
  <path d="M45 2H14Q2 2 2 14v31" fill="none" stroke="currentColor" stroke-width="1.4"/>
  <path d="M45 7H16Q7 7 7 16v29" fill="none" stroke="currentColor" stroke-width=".8" opacity=".55"/>
  <path d="M12 12.5q-6.5 0-6.5 6.5 0 4 4 4t4-4q0-2.2-2-2.2" fill="none" stroke="currentColor" stroke-width="1.1"/>
  <circle cx="21" cy="7" r="1.5" fill="currentColor"/>
</svg>`;

/** 光尘：由事件 id 派生的确定性布局，同一事件每次开屏一致 */
const motes = (id: string): string =>
  Array.from({ length: 9 }, (_, i) => {
    const seed = (id.charCodeAt(i % id.length) * (i + 7) + i * 31) % 97;
    const left = 6 + ((seed * 13) % 88);
    const size = seed % 3 === 0 ? 3 : 2;
    return `<i style="left:${left}%;width:${size}px;height:${size}px;animation-duration:${7 + (seed % 5)}s;animation-delay:${-(seed % 7)}s"></i>`;
  }).join('');

/**
 * 挂出事件横幅并等待抉择。
 * @param overlayRoot 遮罩宿主（overlay 层）
 * @param s 当前战局，用于横幅上的纪年小签
 * @param ev 事件定义
 * @param onDone 抉择结算后的回调，收到一句结果文案
 */
export function mountEventBanner(
  overlayRoot: HTMLElement,
  s: GameState,
  ev: EventDef,
  onDone: (msg: string) => void,
): Promise<void> {
  return new Promise<void>((resolve) => {
    const art = EVENT_ART[ev.id] ?? FALLBACK_ART;
    const verse = EVENT_VERSE[ev.id];
    const brief = EVENT_BRIEF[ev.id];
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <section class="event-banner" role="dialog" aria-modal="true" aria-labelledby="eb-title">
        <div class="eb-art" style="background-image:url('/art/actions/${art}.jpg')">
          <div class="eb-shade" aria-hidden="true"></div>
          <div class="eb-motes" aria-hidden="true">${motes(ev.id)}</div>
        </div>
        <div class="eb-titleblock">
          <div class="eb-titlecol">
            <h1 class="eb-title" id="eb-title" aria-label="${escapeHtml(ev.title)}">${[...ev.title]
              .map((ch, i) => `<span class="eb-ch" style="--i:${i}" aria-hidden="true">${escapeHtml(ch)}</span>`)
              .join('')}</h1>
            <div class="eb-seal" aria-hidden="true">${escapeHtml(ev.title.slice(0, 1))}</div>
          </div>
          ${verse ? `<div class="eb-poem" aria-hidden="true">${escapeHtml(verse)}</div>` : ''}
        </div>
        <div class="eb-body">
          ${brief ? `<p class="eb-brief">${entityText(brief)}</p>` : ''}
          <p class="eb-desc">${entityText(ev.desc)}</p>
          <div class="eb-choices">
            ${ev.choices
              .map(
                (c, i) => `<button class="eb-choice event-choice" data-i="${i}" style="--i:${i}">
                  <span class="ebc-head"><i class="ebc-mark" aria-hidden="true">${MARKS[i] ?? i + 1}</i><b>${escapeHtml(c.label)}</b></span>
                  <span class="ebc-desc">${escapeHtml(c.desc)}</span>
                </button>`,
              )
              .join('')}
          </div>
          <div class="eb-hint">按 ${ev.choices.length > 1 ? `1 – ${ev.choices.length}` : '1'} 抉择</div>
        </div>
        ${CORNER}${CORNER}${CORNER}${CORNER}
      </section>`;
    const panel = overlay.querySelector<HTMLElement>('.event-banner')!;
    overlay.querySelectorAll<HTMLElement>('.eb-corner').forEach((el, i) => {
      el.classList.add(['tl', 'tr', 'bl', 'br'][i]);
    });
    overlayRoot.appendChild(overlay);
    focusDialog(panel);
    const buttons = [...overlay.querySelectorAll<HTMLButtonElement>('.eb-choice')];
    const choose = (b: HTMLButtonElement): void => {
      const msg = applyEventChoice(s, ev, Number(b.dataset.i));
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      sfx.confirm();
      onDone(msg);
      resolve();
    };
    buttons.forEach((b) => b.addEventListener('click', () => choose(b)));
    /** 数字键快选：1–n 对应抉择序号，带修饰键的组合不拦截 */
    const onKey = (e: KeyboardEvent): void => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const idx = Number(e.key) - 1;
      if (e.key >= '1' && e.key <= '9' && buttons[idx]) {
        e.preventDefault();
        choose(buttons[idx]);
      }
    };
    document.addEventListener('keydown', onKey);
  });
}
