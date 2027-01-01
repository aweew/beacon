import { entityText } from './entity-text';
import { aptitudeHTML, courtesyNameHTML } from './general-profile';
import { effStats, enlistActor, enlistChance } from '../core/engine';
import type { GameState, General, TreasureDef } from '../core/types';
import { SKILLS, TREASURES } from '../core/data';
import { portraitSVG } from './portrait';
import { escapeHtml } from './labels';
import { sfx } from './audio';
import { icon } from './icons';
import { focusDialog, openDialog } from './dialog-focus';
import { cityScene } from './art/atlas';
import { discoveryProfileHTML } from './discovery-profile';

export type Highlight = { discoveryProfile?: string; profile?: string; generalId?: string; kind: 'general' | 'city' | 'treasure'; title: string; name: string; detail: string; art: string; stats: string[] };

/** 仅记录已归属玩家的成果；不消费游戏随机数 */
export const captureHighlights = (s: GameState) => ({
  generals: new Set(Object.values(s.generals).filter(g => g.faction === s.playerFaction && !g.captive && !g.dead).map(g => g.id)),
  cities: new Set(Object.values(s.cities).filter(c => c.owner === s.playerFaction).map(c => c.id)),
  treasures: new Set(Object.values(s.treasures).filter(t => t.holder.type === 'stash' && t.holder.factionId === s.playerFaction || t.holder.type === 'held' && s.generals[t.holder.generalId]?.faction === s.playerFaction).map(t => t.defId)),
});

/** 夺城展示真实驻军和当前版图，不额外发放奖励 */
export const cityHighlight = (s: GameState, id: string): Highlight => ({
  kind: 'city', title: '旌旗所至 · 再下一城', name: s.cities[id].name,
  detail: '城头易帜，山河入我版图。', art: cityScene(s.cities[id], s.factions[s.playerFaction].color, 'art-victory'),
  stats: [`麾下据点 ${Object.values(s.cities).filter(c => c.owner === s.playerFaction).length}`, `城中驻军 ${s.cities[id].garrison}`],
});

/** 宝物信息沿用配表，揭晓不改变归属 */
export const treasureHighlight = (def: TreasureDef): Highlight => ({
  kind: 'treasure', title: '宝光乍现 · 奇珍入手', name: def.name, detail: def.lore,
  art: '<div class="hl-treasure" aria-hidden="true">宝</div>', stats: [def.desc],
});

/** 展示实际出面者与概率，预览不推进随机流 */
const enlistDetail = (s: GameState, g: General): string => {
  const actor = enlistActor(s, g.discovery!.cityId);
  return actor ? ` · ${actor.name}出面（魅${actor.charm}、智${effStats(s, actor).int}），登用成功率 ${(enlistChance(s, actor) * 100).toFixed(1)}%` : ' · 本城暂无武将可出面登用';
};

/** 搜索结果使用真实人物数据，发现不等于入仕
 * @param g 已发现的在野武将
 */
export const discoveryHighlight = (g: General, s?: GameState): Highlight => ({
  generalId: g.id, kind: 'general', title: '搜索发现 · 贤才在野', name: g.name,
  discoveryProfile: discoveryProfileHTML(g, s && g.discovery ? enlistDetail(s, g).replace(/^ · /, '') : '', s),
  profile: `${courtesyNameHTML(g)}${aptitudeHTML(g)}`,
  detail: g.skills.map(id => SKILLS[id]?.name ?? id).join(' · ') + (s && g.discovery ? enlistDetail(s, g) : ''), art: portraitSVG(g),
  stats: [`统 ${g.lead}`, `武 ${g.war}`, `智 ${g.int}`, `政 ${g.pol}`, `魅 ${g.charm}`],
});

/** 根据结算前后归属识别成果，俘虏不算新招募武将 */
export const collectHighlights = (before: ReturnType<typeof captureHighlights>, s: GameState): Highlight[] => {
  const after = captureHighlights(s);
  const items: Highlight[] = [];
  for (const id of after.cities) if (!before.cities.has(id)) items.push(cityHighlight(s, id));
  for (const id of after.generals) {
    if (before.generals.has(id)) continue;
    const g = s.generals[id];
    const peak = Math.max(g.lead, g.war, g.int, g.pol, g.charm);
    items.push({ discoveryProfile: discoveryProfileHTML(g, '', s, true), profile: `${courtesyNameHTML(g)}${aptitudeHTML(g)}`, kind: 'general', title: peak >= 90 ? '名将来投 · 如虎添翼' : '求贤得士 · 共赴大业', name: g.name,
      detail: g.skills.map(id => SKILLS[id]?.name ?? id).join(' · '), art: portraitSVG(g),
      stats: [`统 ${g.lead}`, `武 ${g.war}`, `智 ${g.int}`, `政 ${g.pol}`, `魅 ${g.charm}`] });
  }
  for (const id of after.treasures) if (!before.treasures.has(id) && TREASURES[id]) items.push(treasureHighlight(TREASURES[id]));
  return items;
};

/** 逐项揭晓成果；原生模态负责焦点隔离，关闭只结束演出 */
export const showHighlights = (root: HTMLElement, items: Highlight[]): Promise<void> => {
  if (!items.length || root.querySelector('.highlight-dialog')) return Promise.resolve();
  return new Promise<void>(resolve => {
    const previous = document.activeElement;
    const dialog = document.createElement('dialog');
    dialog.className = 'highlight-dialog';
    dialog.setAttribute('aria-label', '战果揭晓');
    root.append(dialog);
    let index = 0;
    /** 结束时停止本段配乐并恢复原操作焦点 */
    const close = (): void => {
      sfx.stopCelebration();
      dialog.remove();
      resolve();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
    /** 每个真实成果拥有独立入场节奏 */
    const reveal = (): void => {
      const item = items[index];
      dialog.innerHTML = `<section class="highlight hl-${item.kind}">
        <div class="hl-top"><span>捷报 · ${index + 1} / ${items.length}</span><button class="hl-sound" aria-label="切换庆功音效">${sfx.isMuted ? '开启声音' : '静音'}</button></div>
        <p class="hl-kicker">${escapeHtml(item.title)}</p><div class="hl-art">${item.art}</div>
        <h1>${entityText(item.name)}</h1>${item.profile ?? ''}<p class="hl-detail">${entityText(item.detail)}</p>
        <div class="hl-stats">${item.stats.map(stat => `<span>${escapeHtml(stat)}</span>`).join('')}</div>
        <button class="hl-next primary">${index < items.length - 1 ? '下一项战果' : '壮哉！继续征途'}</button><small>Enter 继续 · Esc 跳过演出</small>
      </section>`;
      dialog.querySelector<HTMLButtonElement>('.hl-next')!.onclick = () => { if (++index < items.length) reveal(); else close(); };
      dialog.querySelector<HTMLButtonElement>('.hl-sound')!.onclick = (event) => {
        sfx.toggleMute();
        (event.currentTarget as HTMLElement).textContent = sfx.isMuted ? '开启声音' : '静音';
        const soundButton = document.querySelector<HTMLElement>('[data-ui="sound"]');
        if (soundButton) {
          soundButton.innerHTML = `${icon(sfx.isMuted ? 'muted' : 'sound')}<span>${sfx.isMuted ? '开启声音' : '关闭声音'}</span>`;
          soundButton.setAttribute('aria-pressed', String(!sfx.isMuted));
        }
        if (!sfx.isMuted) sfx.celebrate(item.kind);
      };
      focusDialog(dialog);
      sfx.celebrate(item.kind);
    };
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('keydown', event => {
      if (event.target === dialog && event.key === 'Enter' && !event.repeat) {
        event.preventDefault();
        dialog.querySelector<HTMLButtonElement>('.hl-next')?.click();
      }
    });
    openDialog(dialog);
    reveal();
  });
};
