import { armyMp, marchMode, MARCH_NAMES } from '../../core/tactical/mobility';
import { SKILLS } from '../../core/skills';
import { weaponAptitude } from '../../core/tactical/aptitude';
import { monthlyArmyFood } from '../../core/tactical/turn';
import { armyRange, armyName, combatStats } from '../../core/tactical/combat';
import { WEAPONS, type Army, type TacticalState } from '../../core/tactical/types';
import { armyScene } from '../art/atlas';
import { icon } from '../icons';
import { escapeHtml } from '../labels';
import { avatarHTML } from '../portrait';

/** 绘制真实部队情报，不改变地图选择或军令状态
 * @param state 当前战局
 * @param army 查看中的部队
 * @returns 包含军阵、状态与随军武将的弹窗内容
 */
export const renderArmyDetail = (state: TacticalState, army: Army): string => {
  const game = state.game;
  const faction = game.factions[army.faction];
  const weapon = WEAPONS[army.weapon];
  const ours = army.faction === game.playerFaction;
  const routed = army.morale <= 0;
  const status = routed ? '溃退' : army.fortified ? '固守' : marchMode(army) !== 'normal' ? `${MARCH_NAMES[marchMode(army)]} · 不可主动攻击` : army.ap ? '可行动' : '已行动';
  const meters = [['士气', army.morale, 'flag'], ['气力', army.energy, 'energy']] as const;
  const leader = game.generals[army.officers[0]];
  const monthlyFood = monthlyArmyFood(state, army);
  const days = monthlyFood > 0 ? Math.floor(Math.max(0, army.food) * 30 / monthlyFood) : null;
  const team = army.officers.map(id => game.generals[id]).filter(Boolean);
  const aptitude = weaponAptitude(team, army.weapon);
  const attributes = leader && team.length === army.officers.length ? combatStats(state, army) : null;
  const officers = army.officers.slice(1, 3).map((id, index) => {
    const general = game.generals[id];
    return general ? `<span>${['副将', '军师'][index]} <strong>${escapeHtml(general.name)}</strong></span>` : '';
  }).join('');
  const skills = [...new Set(team.flatMap((general, index) => general.skills.filter(id => {
    const seat = SKILLS[id]?.seat;
    return seat === 'any' || (seat === 'warrior' && index < 2) || (seat === 'strategist' && index === 2);
  })))].map(id => SKILLS[id]).filter(Boolean);
  return `<article class="art-general-profile tac-army-profile" style="--general-faction:${escapeHtml(faction.color)}">
  <aside class="art-general-portrait">
    <div class="art-general-portrait-frame">${leader ? avatarHTML(leader, faction.color, 120, '', undefined, { art: true }) : armyScene(army.weapon, faction.color)}</div>
  </aside>
  <div class="art-general-record">
  <header class="art-general-identity">
    <div class="art-general-name-row"><span class="tac-army-allegiance">${ours ? '己方' : '敌方'}</span><h1>${escapeHtml(armyName(state, army))}</h1></div>
    <div class="tac-army-readiness"><span class="tac-army-action${routed ? ' is-routed' : ''}">${icon(routed ? 'flag' : army.ap ? 'attack' : 'hourglass')}${status}</span></div>
  </header>
  <div class="tac-army-weapon-line"><strong>${weapon.name}${aptitude ? `[${aptitude}]` : ''}</strong><span class="tac-army-tactic">${weapon.tactic}</span>${weapon.max > 1 ? `<span>射程 ${weapon.min}–${armyRange(state, army)} 格</span>` : ''}${army.ap && !routed ? `<span>移动 ${army.mp} · 常规 ${armyMp(state, army.faction, army.weapon, army.officers)}</span>` : ''}</div>
  <dl class="tac-army-stats">
    <div><dt>${icon('troops')}兵力</dt><dd>${army.troops.toLocaleString()}<small>人</small></dd></div>
    <div class="tac-army-food${monthlyFood > 0 && army.food < monthlyFood ? ' is-routed' : ''}"><dt>${icon('grain')}粮草</dt><dd><strong>${days === null ? '无需耗粮' : `${days} 天`}</strong></dd></div>
  </dl>
  <div class="tac-army-meters">${meters.map(([label, value, symbol]) => `<div class="tac-army-meter${label === '士气' && routed ? ' is-routed' : ''}"><div><span>${icon(symbol)}${label}</span><strong>${value}</strong></div><meter min="0" max="100" value="${Math.max(0, Math.min(100, value))}" aria-label="${label}">${value} / 100</meter></div>`).join('')}</div>
  ${attributes ? `<dl class="tac-army-abilities" aria-label="部队战斗属性">${([['lead', '统率'], ['war', '武力'], ['int', '智力']] as const).map(([key, label]) => `<div><dt>${label}</dt><dd>${Math.round(attributes[key] * 10) / 10}</dd></div>`).join('')}</dl>` : ''}
  ${officers ? `<section class="tac-army-roster" aria-label="随军武将">${officers}</section>` : ''}
  ${skills.length ? `<section class="tac-army-skills" aria-label="部队特技">${skills.map(skill => `<details class="tac-army-skill"${skills.length === 1 ? ' open' : ''}><summary>${icon('book')}<strong>${escapeHtml(skill.name)}</strong></summary><p>${escapeHtml(skill.desc)}</p></details>`).join('')}</section>` : ''}
  </div></article>`;
};
