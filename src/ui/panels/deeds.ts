import { GameState } from '../../core/types';
import { AWARDS, PRESTIGE_TITLES, nextPrestigeTitle, prestigeTitleOf } from '../../core/awards';
import { fmtNum } from '../../core/format';

/** 跨局留名堂（localStorage）：旧版城市模式与战术模式共用 */
export interface MetaRecord {
  runs: number;
  bestCities: number;
  bestPrestige: number;
}

const META_KEY = 'fhzl_meta_v1';

export function loadMeta(): MetaRecord {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (raw) return { runs: 0, bestCities: 0, bestPrestige: 0, ...JSON.parse(raw) };
  } catch {
    /* 忽略存储失败 */
  }
  return { runs: 0, bestCities: 0, bestPrestige: 0 };
}

export function saveMeta(m: MetaRecord): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(m));
  } catch {
    /* 忽略存储失败 */
  }
}

export function renderDeedsPanel(
  body: HTMLElement,
  s: GameState,
  unlocked: Set<string>,
  meta: MetaRecord,
): void {
  const title = prestigeTitleOf(s);
  const next = nextPrestigeTitle(s);
  const ladder = PRESTIGE_TITLES.map((t) => t.at);
  let lo = 0;
  let hi = ladder[ladder.length - 1];
  for (let i = 0; i < ladder.length; i++) {
    if (s.prestige >= ladder[i]) lo = ladder[i];
    if (s.prestige < ladder[i]) {
      hi = ladder[i];
      break;
    }
  }
  const pct = hi > lo ? Math.round(((s.prestige - lo) / (hi - lo)) * 100) : 100;

  body.innerHTML = `
    <div class="deeds-head">
      <div class="deeds-title">主公 · <b>${title}</b></div>
      <div class="deeds-prestige">威望 ${s.prestige}${next ? ` · 晋「${next.name}」需 ${next.at}` : ' · 位极人臣'}</div>
      <div class="deeds-bar"><span style="width:${Math.min(100, pct)}%"></span></div>
    </div>
    <div class="section-title">功业谱（${unlocked.size}/${AWARDS.length}）</div>
    <div class="award-grid">
      ${AWARDS.map((a) => {
        const on = unlocked.has(a.id);
        const pr = on ? null : a.progress?.(s);
        return `<div class="award ${on ? 'on' : ''}" title="${a.desc}">
          <span class="aw-seal">${a.icon}</span>
          <span class="aw-name">${a.name}</span>
          ${pr ? `<span class="aw-prog">${fmtNum(pr.cur)}/${fmtNum(pr.max)}</span>` : ''}
        </div>`;
      }).join('')}
    </div>
    <div class="deeds-meta">留名堂：历经 ${meta.runs} 局 · 最多 ${meta.bestCities} 城 · 最高威望 ${meta.bestPrestige}</div>
  `;
}
