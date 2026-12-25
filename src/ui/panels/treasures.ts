import { GameState } from '../../core/types';
import { actUnequip, equippedTreasure, factionGenerals, stashTreasuresOf } from '../../core/engine';
import { TREASURES } from '../../core/data';
import { escapeHtml, KIND_LABEL, RARITY } from '../labels';

export function renderTreasuresPanel(
  body: HTMLElement,
  s: GameState,
  onEquip: (defId: string) => void,
  onToast: (msg: string) => void,
  onRefresh: () => void,
): void {
  const stash = stashTreasuresOf(s, s.playerFaction);
  const held = factionGenerals(s, s.playerFaction)
    .map((g) => ({ g, tr: equippedTreasure(s, g) }))
    .filter((x) => x.tr);
  const total = Object.keys(TREASURES).length;
  const found = Object.values(s.treasures).filter((t) => t.holder.type !== 'hidden').length;

  let html = `<div class="treasures-panel"><div class="section-title">府库（${stash.length}）</div>`;
  if (!stash.length) html += '<div class="note">府库尚空。己城寻宝或俘将可得。</div>';
  for (const tr of stash) {
    const r = RARITY[tr.rarity];
    html += `
      <div class="treasure-card ${r.cls}">
        <div class="tc-head">
          <span class="tc-name">${tr.name}</span>
          <span class="tc-rar">${r.label}</span>
          <span class="tc-kind">${KIND_LABEL[tr.kind] ?? tr.kind}</span>
        </div>
        <div class="tc-desc">${tr.desc}</div>
        <div class="tc-lore">${tr.lore}</div>
        <button class="mini btn-equip" data-def="${tr.id}" aria-label="将${escapeHtml(tr.name)}佩给武将">佩给武将</button>
      </div>`;
  }

  html += `<div class="section-title">已佩（${held.length}）</div>`;
  if (!held.length) html += '<div class="note">尚无武将佩宝。</div>';
  for (const { g, tr } of held) {
    const r = RARITY[tr!.rarity];
    html += `
      <div class="held-row ${r.cls}">
        <span class="held-gen">${g.name}</span>
        <span class="held-tr">${tr!.name}</span>
        <span class="held-desc">${tr!.desc}</span>
        <button class="mini btn-unequip" data-gid="${g.id}" aria-label="为${escapeHtml(g.name)}卸下${escapeHtml(tr!.name)}">卸下</button>
      </div>`;
  }
  html += `<div class="note treasures-summary">天下宝物 ${total} 件，已出土 ${found} 件。</div></div>`;

  body.innerHTML = html;
  body.querySelectorAll<HTMLButtonElement>('button.btn-equip').forEach((b) => {
    b.addEventListener('click', () => onEquip(b.dataset.def!));
  });
  body.querySelectorAll<HTMLButtonElement>('button.btn-unequip').forEach((b) => {
    b.addEventListener('click', () => {
      const hadFocus = body.ownerDocument.activeElement === b;
      const treasure = equippedTreasure(s, s.generals[b.dataset.gid!]);
      const r = actUnequip(s, b.dataset.gid!);
      onToast(r.msg);
      onRefresh();
      if (hadFocus) {
        const selector = r.ok && treasure ? `[data-def="${treasure.id}"]` : `[data-gid="${b.dataset.gid}"]`;
        body.querySelector<HTMLButtonElement>(selector)?.focus({ preventScroll: true });
      }
    });
  });
}
