import { entityText } from './entity-text';
import type { GameState, General } from '../core/types';
import { SKILLS } from '../core/data';
import { aptitudeHTML, bioHTML, courtesyNameHTML } from './general-profile';
import { skillBadge } from './general-badges';
import { portraitSVG } from './portrait';
import { radarSVG } from './radar';
import { escapeHtml } from './labels';

/** 搜索名帖复用武将档案的资料与图形，只展示在野身份和登用线索
 * @param g 本次发现的武将
 * @param invitation 实际出面者与登用条件
 * @param game 当前战局，用于发现地和列传年龄
 */
export const discoveryProfileHTML = (g: General, invitation: string, game?: GameState): string => {
  const city = g.discovery && game?.cities[g.discovery.cityId];
  const axes = [
    { label: '统率', value: g.lead }, { label: '武力', value: g.war },
    { label: '智力', value: g.int }, { label: '政治', value: g.pol },
    { label: '魅力', value: g.charm },
  ];
  const skills = g.skills.map(id => SKILLS[id]).filter(Boolean);
  return `<article class="discovery-profile" aria-label="${escapeHtml(g.name)} · 搜索发现">
    <aside class="discovery-portrait">
      <div class="discovery-portrait-art">${portraitSVG(g, { art: true, year: game?.year })}</div>
      ${bioHTML(g, game)}
    </aside>
    <div class="discovery-record">
      <header class="discovery-heading">
        <div class="discovery-eyebrow"><span>访贤 · ${city ? entityText(city.name) : '搜索发现'}</span><span class="discovery-status">在野 · 待登用</span></div>
        <h2>${entityText(g.name)}${courtesyNameHTML(g)}</h2>
      </header>
      ${aptitudeHTML(g)}
      <section class="discovery-ability" aria-label="五维能力">
        <figure>${radarSVG({ axes })}</figure>
        <dl>${axes.map(axis => `<div><dt>${axis.label}</dt><dd>${axis.value}</dd><span aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, axis.value))}%"></i></span></div>`).join('')}</dl>
      </section>
      <section class="discovery-skills" aria-label="本命特技">${skills.map(skill => `<div>${skillBadge(skill.id)}<p>${escapeHtml(skill.desc)}</p></div>`).join('') || '<p>暂无本命特技</p>'}</section>
      ${invitation ? `<p class="discovery-invitation">${entityText(invitation)}</p>` : ''}
    </div>
  </article>`;
};
