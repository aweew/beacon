import { hasDebuted } from '../../core/general-origins';
import { skillBadge } from '../general-badges';
/** 情报中心：旧版城市模式与战术模式共用的右栏页签（城池/武将录/宝物/特技/势力情报） */
import type { GameState, General } from '../../core/types';
import { SKILL_CATEGORIES } from '../../core/skills';
import { SKILLS, TREASURES } from '../../core/data';
import { factionAdvisor, factionGenerals } from '../../core/engine';
import { escapeHtml, RARITY } from '../labels';
import { renderCityIntel, type CityIntelView } from './city-intel';
import { renderArmyPanel } from './army';
import { renderRosterPanel, RosterView } from './roster';
import { bindTreasureArt, treasureArtHTML } from '../art/treasure-art';
import { sfx } from '../audio';

export type IntelTab = 'cities' | 'roster' | 'treasures' | 'skills' | 'army';

export interface IntelPatch { tab?: IntelTab; roster?: Partial<RosterView> }

/** 按增减方向突出特技数值 */
const formatSkillEffect = (description: string): string =>
  escapeHtml(description).replace(/[+-]?\d+(?:\.\d+)?%?|减半/g, (value: string, offset: number, text: string) => {
    const decreases = value.startsWith('-') || value === '减半' || text.endsWith('降低', offset);
    const tone = value.startsWith('+') ? 'increase' : decreases ? 'decrease' : 'limit';
    return `<strong class="skill-value is-${tone}">${value}</strong>`;
  });

/** 通过姓名打开持有该特技的武将详情。 */
const skillOwnerLink = (general: General): string =>
  `<button type="button" class="skill-owner" data-skill-owner="${escapeHtml(general.id)}">${escapeHtml(general.name)}</button>`;

/** 特技页签当前类别筛选（跨面板重绘保留；'' 表示全部） */
let skillCategory = '';

/** 按宿主面板保留检索条件，避免分类切换重建内容时丢失，也避免多实例互相串扰 */
const cityViews = new WeakMap<HTMLElement, CityIntelView>();

/** 情报中心页签：分类 chips + 对应内容；武将录子页复用共享名录组件 */
export function renderIntelPanel(
  body: HTMLElement,
  s: GameState,
  tab: IntelTab,
  roster: RosterView,
  onPatch: (patch: IntelPatch) => void,
  onOpenGen: (gid: string) => void,
  onPickCity: (cityId: string) => void,
  onOpenTreasure?: (defId: string) => void,
  layout: 'full' | 'compact' = 'full',
): void {
  const tabs: [IntelTab, string][] = [['cities', '城池'], ['roster', '武将录'], ['treasures', '宝物'], ['skills', '特技'], ['army', '势力情报']];
  body.innerHTML = `<div class="intel-tabs" role="tablist" aria-label="情报分类">${tabs.map(([id, label]) => `<button id="intel-tab-${id}" role="tab" aria-controls="intel-panel" aria-selected="${id === tab}" tabindex="${id === tab ? 0 : -1}" class="chip-btn ${id === tab ? 'on' : ''}" data-intel="${id}">${label}</button>`).join('')}</div><div id="intel-panel" class="intel-content" role="tabpanel" aria-labelledby="intel-tab-${tab}" tabindex="0"></div>`;
  const tabButtons = [...body.querySelectorAll<HTMLButtonElement>('[data-intel]')];
  tabButtons.forEach((button, index) => {
    button.addEventListener('click', () => {
      const hadFocus = body.ownerDocument.activeElement === button;
      onPatch({ tab: button.dataset.intel as IntelTab });
      if (hadFocus) body.querySelector<HTMLButtonElement>(`[data-intel="${button.dataset.intel}"]`)?.focus({ preventScroll: true });
    });
    button.addEventListener('keydown', (event) => {
      const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
        : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
      if (next < 0) return;
      event.preventDefault();
      tabButtons.forEach((item, i) => { item.tabIndex = i === next ? 0 : -1; });
      tabButtons[next].focus();
    });
  });
  const content = body.querySelector<HTMLElement>('.intel-content')!;
  if (tab === 'roster') {
    renderRosterPanel(content, s, roster, (patch) => {
      // 宿主会连同 intel-content 一起重建，在仍存在的外层恢复键盘焦点
      const active = body.ownerDocument.activeElement;
      const attribute = patch.sortKey ? 'data-rk' : 'data-rf';
      const value = content.contains(active) ? active?.getAttribute(attribute) : null;
      onPatch({ roster: patch });
      if (value) body.querySelector<HTMLButtonElement>(`[${attribute}="${value}"]`)?.focus({ preventScroll: true });
    }, onOpenGen);
  } else if (tab === 'cities') {
    if (layout === 'compact') return renderCityIntel(content, s, onPickCity, 'list');
    let view = cityViews.get(body);
    if (!view) {
      view = { query: '', filter: 'all' };
      cityViews.set(body, view);
    }
    renderCityIntel(content, s, onPickCity, view);
  } else if (tab === 'treasures') {
    // 旧档可能缺后增宝物的归属条目：按未出土展示，绝不让整页签渲染中断
    content.innerHTML = Object.values(TREASURES).map((tr) => {
      const holder = s.treasures[tr.id]?.holder;
      const status = !holder || holder.type === 'hidden' ? '尚未出土'
        : holder.type === 'stash' ? `${s.factions[holder.factionId]?.name ?? '某势力'}府库`
        : `${s.generals[holder.generalId]?.name ?? '某武将'}佩戴`;
      const text = `<span class="intel-treasure-text">
        <span class="intel-treasure-heading"><b>${tr.name} · ${RARITY[tr.rarity].label}</b><span>${escapeHtml(status)}</span></span>
        <span>${tr.desc}</span>
        <span class="intel-treasure-lore">${tr.lore}</span>
      </span>`;
      return onOpenTreasure
        ? `<button type="button" class="intel-entry intel-treasure" data-treasure="${tr.id}" aria-label="查看${tr.name}详情">${treasureArtHTML(tr, 48)}${text}</button>`
        : `<div class="intel-entry intel-treasure">${treasureArtHTML(tr, 48)}${text}</div>`;
    }).join('');
    bindTreasureArt(content);
    content.querySelectorAll<HTMLButtonElement>('button[data-treasure]').forEach((button) => {
      button.addEventListener('click', () => onOpenTreasure!(button.dataset.treasure!));
    });
  } else if (tab === 'skills') {
    if (skillCategory && !SKILL_CATEGORIES.includes(skillCategory as (typeof SKILL_CATEGORIES)[number])) skillCategory = '';
    const cats: string[] = ['', ...SKILL_CATEGORIES];
    if (layout === 'full') content.classList.add('intel-skills');
    const filters = layout === 'compact' ? '' : `<div class="filterbar skill-filter" role="group" aria-label="特技分类">${cats.map((c) => `<button class="chip-btn ${c === skillCategory ? 'on' : ''}" aria-pressed="${c === skillCategory}" data-skill-cat="${c}">${c || `全部（${Object.keys(SKILLS).length}）`}</button>`).join('')}</div>`;
    content.innerHTML = `${filters}<div id="skill-list" class="skill-list"></div>`;
    const skillList = content.querySelector<HTMLElement>('#skill-list')!;
    skillList.addEventListener('click', (event) => {
      const id = (event.target as Element).closest<HTMLElement>('[data-skill-owner]')?.dataset.skillOwner;
      if (id) onOpenGen(id);
    });
    /** 按当前类别展示特技效果与持有武将 */
    const renderSkills = (): void => {
      skillList.scrollTop = 0;
      skillList.innerHTML = Object.values(SKILLS)
        .filter((skill) => layout === 'compact' || !skillCategory || skill.category === skillCategory)
        .map((skill) => {
          const owners = Object.values(s.generals).filter((g) => g.skills.includes(skill.id));
          const debut = owners.filter((g) => hasDebuted(s, g)).map(skillOwnerLink).join('、');
          const pending = owners.filter((g) => !hasDebuted(s, g));
          const pendingHtml = pending.length
            ? `<details class="skill-owners-pending"><summary>未登场 <b>${pending.length}</b> 人</summary><p>${pending.map(skillOwnerLink).join('、')}</p></details>`
            : '';
          const activeHtml = debut ? `<span><span class="skill-meta-label">关联武将</span>${debut}</span>` : '';
          return `<article class="intel-entry skill-entry">
            <div class="skill-entry-heading">${skillBadge(skill.id)}<span>${escapeHtml(skill.category)}</span></div>
            <div class="skill-entry-body">
              <div class="skill-description">${formatSkillEffect(skill.desc)}</div>
              ${owners.length ? `<div class="skill-owners">${activeHtml}${pendingHtml}</div>` : ''}
            </div>
          </article>`;
        })
        .join('');
    };
    content.querySelectorAll<HTMLButtonElement>('[data-skill-cat]').forEach((button) => {
      button.addEventListener('click', () => {
        sfx.click();
        skillCategory = button.dataset.skillCat!;
        content.querySelectorAll('[data-skill-cat]').forEach((x) => {
          x.classList.toggle('on', x === button);
          x.setAttribute('aria-pressed', String(x === button));
        });
        renderSkills();
      });
    });
    renderSkills();
  } else {
    renderArmyPanel(content, s, onPickCity);
    content.insertAdjacentHTML(
      'beforeend',
      Object.values(s.factions)
        .map((f) => {
          const adv = factionAdvisor(s, f.id);
          const advTag = adv ? `${adv.name}（${f.advisorId === adv.id ? '所任' : '自动'}）` : '无';
          return `<details class="intel-entry"><summary>${f.name} · 军师 ${advTag} · 驻将名册</summary><p>${factionGenerals(s, f.id)
            .filter((g) => !g.captive)
            .map((g) => `${g.name}（${g.cityId ? s.cities[g.cityId].name : '无驻地'}）`)
            .join('、') || '暂无驻将'}</p></details>`;
        })
        .join(''),
    );
  }
}
