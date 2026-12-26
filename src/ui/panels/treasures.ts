import { GameState } from '../../core/types';
import { TREASURES } from '../../core/data';
import { escapeHtml, KIND_LABEL, RARITY } from '../labels';
import { bindTreasureArt, treasureArtHTML } from '../art/treasure-art';
import { treasureStatus, visibleTreasures } from '../treasure-detail';

/** 宝物页签：图鉴目录（参照武将页布局），点击行打开详情档案（详情弹窗由宿主提供）。
 *  佩宝/卸宝等操作移入详情弹窗，这里只做浏览入口。 */
export function renderTreasuresPanel(
  body: HTMLElement,
  s: GameState,
  onOpen: (defId: string) => void,
): void {
  const list = visibleTreasures(s);
  const total = Object.keys(TREASURES).length;
  const found = Object.values(s.treasures).filter((t) => t.holder.type !== 'hidden').length;

  let html = '<div class="treasures-panel"><div class="treasure-catalog">';
  if (!list.length) html += '<div class="note">府库尚空、诸将未佩。己城寻宝或俘将可得。</div>';
  for (const tr of list) {
    const r = RARITY[tr.rarity];
    const st = treasureStatus(s, tr.id);
    const status = st.kind === 'stash'
      ? st.factionId === s.playerFaction ? '府库' : `${st.factionName}府库`
      : st.kind === 'held' ? `${st.generalName} 佩` : '—';
    html += `
      <button type="button" class="treasure-row ${r.cls}" data-def="${tr.id}" aria-label="查看${escapeHtml(tr.name)}详情">
        ${treasureArtHTML(tr, 44)}
        <span class="tr-main">
          <span class="tr-line1"><b class="tr-name">${escapeHtml(tr.name)}</b><span class="tc-rar">${r.label}</span><span class="tc-kind">${KIND_LABEL[tr.kind] ?? tr.kind}</span></span>
          <span class="tr-line2">${escapeHtml(tr.desc)} · ${escapeHtml(status)}</span>
        </span>
      </button>`;
  }
  html += `</div><div class="note treasures-summary">天下宝物 ${total} 件，已出土 ${found} 件。</div></div>`;

  body.innerHTML = html;
  bindTreasureArt(body);
  body.querySelectorAll<HTMLButtonElement>('button.treasure-row').forEach((b) => {
    b.addEventListener('click', () => onOpen(b.dataset.def!));
  });
}