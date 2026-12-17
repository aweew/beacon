import { skillBadge } from '../general-badges';
/** 情报中心：旧版城市模式与战术模式共用的右栏页签（城池/武将录/宝物/技能/势力情报） */
import { GameState } from '../../core/types';
import { SKILL_CATEGORIES, SKILL_SEAT_LABELS } from '../../core/skills';
import { SKILLS, TREASURES } from '../../core/data';
import { cityGenerals, factionAdvisor, factionGenerals } from '../../core/engine';
import { fmtTroops } from '../../core/battle';
import { TROOP_ORDER, TROOP_TYPES, TERRAINS } from '../../core/units';
import { nodeLabel, RARITY } from '../labels';
import { renderArmyPanel } from './army';
import { renderRosterPanel, RosterView } from './roster';
import { sfx } from '../audio';

export type IntelTab = 'cities' | 'roster' | 'treasures' | 'skills' | 'army';

export interface IntelPatch { tab?: IntelTab; roster?: Partial<RosterView> }

/** 技能页签当前类别筛选（跨面板重绘保留；'' 表示全部） */
let skillCategory = '';

/** 情报中心页签：分类 chips + 对应内容；武将录子页复用共享名录组件 */
export function renderIntelPanel(
  body: HTMLElement,
  s: GameState,
  tab: IntelTab,
  roster: RosterView,
  onPatch: (patch: IntelPatch) => void,
  onOpenGen: (gid: string) => void,
  onPickCity: (cityId: string) => void,
): void {
  const tabs: [IntelTab, string][] = [['cities', '城池'], ['roster', '武将录'], ['treasures', '宝物'], ['skills', '技能'], ['army', '势力情报']];
  body.innerHTML = `<div class="section-title">情报中心</div><div class="intel-tabs" role="tablist" aria-label="情报分类">${tabs.map(([id, label]) => `<button role="tab" aria-selected="${id === tab}" class="chip-btn ${id === tab ? 'on' : ''}" data-intel="${id}">${label}</button>`).join('')}</div><div class="intel-content"></div>`;
  body.querySelectorAll<HTMLButtonElement>('[data-intel]').forEach((button) => {
    button.addEventListener('click', () => {
      onPatch({ tab: button.dataset.intel as IntelTab });
    });
  });
  const content = body.querySelector<HTMLElement>('.intel-content')!;
  if (tab === 'roster') {
    renderRosterPanel(content, s, roster, (patch) => onPatch({ roster: patch }), onOpenGen);
  } else if (tab === 'cities') {
    content.innerHTML = Object.values(s.cities).map((c) => `<button class="intel-entry" data-city="${c.id}"><b>${c.name} · ${nodeLabel(c)} · ${TERRAINS[c.terrain].name}</b><span>${c.owner ? s.factions[c.owner].name : '无主'} · 驻军 ${fmtTroops(c.garrison)}${c.reserve > 0 ? ` + 藏兵 ${fmtTroops(c.reserve)}` : ''} · 士气 ${c.morale}</span><span>钱 ${fmtTroops(c.gold)} · 粮 ${fmtTroops(c.food)} · 守将 ${cityGenerals(s, c.id).map((g) => g.name).join('、') || '无'} · ${TROOP_ORDER.map((t) => `${TROOP_TYPES[t].name}${fmtTroops(c.mix[t])}`).join(' ')}</span></button>`).join('');
    content.querySelectorAll<HTMLButtonElement>('[data-city]').forEach((button) => {
      button.addEventListener('click', () => onPickCity(button.dataset.city!));
    });
  } else if (tab === 'treasures') {
    content.innerHTML = Object.values(TREASURES).map((tr) => {
      const holder = s.treasures[tr.id].holder;
      const status = holder.type === 'hidden' ? '尚未出土' : holder.type === 'stash' ? `${s.factions[holder.factionId].name}府库` : `${s.generals[holder.generalId].name}佩戴`;
      return `<div class="intel-entry"><b>${tr.name} · ${RARITY[tr.rarity].label}</b><span>${tr.desc} · ${status}</span><span>${tr.lore}</span></div>`;
    }).join('');
  } else if (tab === 'skills') {
    if (skillCategory && !SKILL_CATEGORIES.includes(skillCategory as (typeof SKILL_CATEGORIES)[number])) skillCategory = '';
    const cats: string[] = ['', ...SKILL_CATEGORIES];
    content.innerHTML = `<div class="filterbar skill-filter"><span class="filter-label">特技类别</span>${cats.map((c) => `<button class="chip-btn ${c === skillCategory ? 'on' : ''}" data-skill-cat="${c}">${c || `全部（${Object.keys(SKILLS).length}）`}</button>`).join('')}</div><div id="skill-list"></div>`;
    const renderSkills = (): void => {
      content.querySelector('#skill-list')!.innerHTML = Object.values(SKILLS)
        .filter((skill) => !skillCategory || skill.category === skillCategory)
        .map((skill) => {
          const owners = Object.values(s.generals).filter((g) => g.skills.includes(skill.id));
          const debut = owners.filter((g) => g.debutYear <= s.year).map((g) => g.name).join('、') || '暂无';
          const pending = owners.filter((g) => g.debutYear > s.year);
          const pendingHtml = pending.length
            ? `<details class="skill-owners-pending"><summary>未登场 ${pending.length} 人</summary><p>${pending.map((g) => g.name).join('、')}</p></details>`
            : '';
          return `<div class="intel-entry"><b>${skillBadge(skill.id)} · ${skill.category}</b><span>生效位置：${SKILL_SEAT_LABELS[skill.seat]}</span><span>${skill.desc}</span><span>本命武将：${debut}${pendingHtml}</span></div>`;
        })
        .join('');
    };
    content.querySelectorAll<HTMLButtonElement>('[data-skill-cat]').forEach((button) => {
      button.addEventListener('click', () => {
        sfx.click();
        skillCategory = button.dataset.skillCat!;
        content.querySelectorAll('[data-skill-cat]').forEach((x) => x.classList.toggle('on', x === button));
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
