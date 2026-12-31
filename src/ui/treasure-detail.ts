import { entityText } from './entity-text';
/** 宝物图鉴共享模块：旧城市模式与战术模式共用的状态判定、详情正文与左栏名录。
 *  页面布局参照武将页：左侧宝物名录切换，右侧详情（效果 / 当前所属 / 来历典故）。 */
import { FactionId, GameState, StatKey, TreasureDef } from '../core/types';
import { TREASURES } from '../core/data';
import { escapeHtml, KIND_LABEL, RARITY } from './labels';
import { bindTreasureArt, treasureArtHTML } from './art/treasure-art';

/** 宝物当前所属：埋藏 / 府库 / 武将在佩 */
export type TreasureStatus =
  | { kind: 'hidden' }
  | { kind: 'stash'; factionId: FactionId; factionName: string }
  | { kind: 'held'; generalId: string; generalName: string };

export function treasureStatus(s: GameState, defId: string): TreasureStatus {
  const holder = s.treasures[defId]?.holder;
  if (!holder || holder.type === 'hidden') return { kind: 'hidden' };
  if (holder.type === 'stash') return { kind: 'stash', factionId: holder.factionId, factionName: s.factions[holder.factionId]?.name ?? '某势力' };
  return { kind: 'held', generalId: holder.generalId, generalName: s.generals[holder.generalId]?.name ?? '某武将' };
}

const RARITY_ORDER: Record<string, number> = { legend: 0, epic: 1, rare: 2 };

/** 玩家当前可见的宝物：本势力府库与己方武将所佩，按稀有度排序 */
export function visibleTreasures(s: GameState): TreasureDef[] {
  return Object.values(TREASURES)
    .filter((def) => {
      const holder = s.treasures[def.id]?.holder;
      if (!holder || holder.type === 'hidden') return false;
      if (holder.type === 'stash') return holder.factionId === s.playerFaction;
      return s.generals[holder.generalId]?.faction === s.playerFaction;
    })
    .sort((a, b) => (RARITY_ORDER[a.rarity] ?? 9) - (RARITY_ORDER[b.rarity] ?? 9)
      || (treasureStatus(s, a.id).kind === 'stash' ? 0 : 1) - (treasureStatus(s, b.id).kind === 'stash' ? 0 : 1)
      || a.name.localeCompare(b.name, 'zh-Hans-CN'));
}

const STAT_NAMES: Record<StatKey, string> = { lead: '统率', war: '武力', int: '智力', pol: '政治' };

/** 结构化效果清单：属性加成之外，名马的行军/涉水和良弓的射程单独列出 */
function effectRows(def: TreasureDef): string[] {
  const rows: string[] = [];
  for (const [key, value] of Object.entries(def.effects)) {
    if (value) rows.push(`${STAT_NAMES[key as StatKey]} +${value}`);
  }
  if (def.move) rows.push(`佩主所率部队行军移动 +${def.move}（名马之利，不受兵种移动上限约束）`);
  if (def.wade) rows.push(`佩主所率部队可涉水江河（视同水军适性 A）`);
  if (def.range) rows.push(`弩兵射击射程 +${def.range}（良弓利弩）`);
  return rows;
}

/** 详情正文（右栏）：图鉴画、名号稀有度、效果、当前所属、来历与典故 */
export function treasureDetailHTML(s: GameState, def: TreasureDef, tactical?: { canManage: boolean }): string {
  const r = RARITY[def.rarity];
  const st = treasureStatus(s, def.id);
  const owner = st.kind === 'hidden'
    ? '尚未出土，埋藏于天下某处'
    : st.kind === 'stash'
      ? st.factionId === s.playerFaction ? '存入本势力府库' : `存于${st.factionName}府库`
      : `${st.generalName} 佩带`;
  const effects = effectRows(def).map((row) => `<li>${escapeHtml(row)}</li>`).join('');
  const story = def.story ? `<section class="td-section"><h2>来历</h2><p>${entityText(def.story)}</p></section>` : '';
  const lore = `<section class="td-section"><h2>典故</h2><p>${entityText(def.lore)}</p></section>`;
  if (tactical) {
    const action = st.kind === 'stash' ? 'equip' : 'unequip';
    return `<div class="treasure-detail art-general-profile">
      <aside class="td-art">${treasureArtHTML(def, 320)}${lore}</aside>
      <div class="art-general-record">
        <header class="art-general-identity">
          <div class="art-general-name-row"><h1>${entityText(def.name)}</h1>
            <span class="art-general-kicker">${KIND_LABEL[def.kind] ?? def.kind}</span>
          </div>
          <div class="art-general-tags"><span class="rank-tag">${r.label}</span></div>
        </header>
        <div class="td-owner"><span>当前所属</span>${entityText(owner)}</div>
        <section class="td-section"><h2>佩戴效果</h2><ul>${effects}</ul></section>
        ${story}
        ${tactical.canManage ? `<footer class="tac-dialog-actions"><button class="tac-primary" data-td="${action}">${action === 'equip' ? '佩给武将' : '卸下归库'}</button></footer>` : ''}
      </div>
    </div>`;
  }
  return `<div class="treasure-detail ${r.cls}">
    <div class="td-art">${treasureArtHTML(def, 132)}</div>
    <div class="td-main">
      <div class="td-head">
        <h1>${entityText(def.name)}</h1>
        <span class="tc-rar">${r.label}</span>
        <span class="tc-kind">${KIND_LABEL[def.kind] ?? def.kind}</span>
      </div>
      <div class="td-owner"><span class="td-owner-k">当前所属</span><span class="td-owner-v">${entityText(owner)}</span></div>
      <div class="td-effects"><span class="td-block-k">效果</span><ul>${effects}</ul></div>
      ${story}
      ${lore}
    </div>
  </div>`;
}

/** 左栏宝物名录：参照 mountRosterNames 的交互（aria-pressed、方向键切换、滚动跟随）。
 *  名录随宿主传入的列表而定——宝物页签只列已出土之物，情报中心列全部。 */
export function mountTreasureNames(
  host: HTMLElement, list: readonly TreasureDef[], selectedId: string, onSelect: (defId: string) => void,
): void {
  host.querySelector('.roster-rail')?.remove();
  const rail = host.ownerDocument.createElement('div');
  rail.className = 'roster-rail';
  rail.innerHTML = `
    <div class="roster-names treasure-names" role="group" aria-label="切换宝物">
      ${list.map((tr, i) => `<button type="button" data-treasure-id="${escapeHtml(tr.id)}" data-position="${i + 1}"
        aria-pressed="${tr.id === selectedId}" tabindex="${tr.id === selectedId ? 0 : -1}">${escapeHtml(tr.name)}</button>`).join('')}
    </div>`;
  host.classList.add('roster-detail');
  host.prepend(rail);
  const names = rail.querySelector<HTMLElement>('.roster-names')!;
  const buttons = Array.from(names.querySelectorAll<HTMLButtonElement>('button'));
  let current = buttons.find((b) => b.dataset.treasureId === selectedId) ?? buttons[0];
  if (!current) return;
  current.scrollIntoView?.({ block: 'center' });
  const pick = (button: HTMLButtonElement): void => {
    if (button === current) return;
    names.querySelector<HTMLButtonElement>('[tabindex="0"]')?.setAttribute('tabindex', '-1');
    button.tabIndex = 0;
    current!.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    current = button;
    onSelect(button.dataset.treasureId!);
    button.scrollIntoView?.({ block: 'nearest' });
  };
  names.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (button) pick(button);
  });
  rail.addEventListener('keydown', (event) => {
    if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? index + 1
      : event.key === 'ArrowUp' ? index - 1
      : event.key === 'Home' ? 0
      : event.key === 'End' ? buttons.length - 1 : -1;
    const target = buttons[next];
    if (!target) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'nearest' });
    target.click();
  });
}

export { bindTreasureArt };