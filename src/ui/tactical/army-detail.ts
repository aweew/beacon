import { armyName } from '../../core/tactical/combat';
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
  const status = routed ? '溃退' : army.ap ? '可行动' : '已行动';
  const meters = [['士气', army.morale, 'flag'], ['气力', army.energy, 'energy']] as const;
  const leader = game.generals[army.officers[0]];
  const officers = army.officers.slice(1).map((id, index) => {
    const general = game.generals[id];
    return `<div>${general ? avatarHTML(general, faction.color, 36, '', undefined, { art: true }) : ''}<span>${['副将', '军师'][index] ?? '随军武将'}</span><strong>${escapeHtml(general?.name ?? '未配置')}</strong></div>`;
  }).join('');
  return `<article class="art-general-profile tac-army-profile" style="--general-faction:${escapeHtml(faction.color)}">
  <aside class="art-general-portrait">
    <div class="art-general-portrait-frame">${leader ? avatarHTML(leader, faction.color, 120, '', undefined, { art: true }) : armyScene(army.weapon, faction.color)}</div>
    <div class="tac-army-leader">主将<strong>${escapeHtml(leader?.name ?? '未配置')}</strong></div>
  </aside>
  <div class="art-general-record">
  <header class="art-general-identity">
    <div class="art-general-name-row"><h1>${escapeHtml(armyName(state, army))}</h1></div>
    <div class="art-general-tags"><span class="art-general-role${ours ? ' is-friendly' : ''}">${ours ? '己方' : '敌方'}</span>${icon('flag')}${escapeHtml(faction.name)}</div>
  </header>
  <div class="tac-army-weapon-line"><strong>${weapon.name}</strong>${weapon.tactic}</div>
  <dl class="tac-army-stats">
    <div><dt>${icon('helmet')}兵力</dt><dd>${army.troops.toLocaleString()}<small>人</small></dd></div>
    <div><dt>${icon('grain')}携粮</dt><dd>${army.food.toLocaleString()}</dd></div>
  </dl>
  <div class="tac-army-meters">${meters.map(([label, value, symbol]) => `<div class="tac-army-meter${label === '士气' && routed ? ' is-routed' : ''}"><div><span>${icon(symbol)}${label}</span><strong>${value}<small> / 100</small></strong></div><meter min="0" max="100" value="${Math.max(0, Math.min(100, value))}" aria-label="${label}">${value} / 100</meter></div>`).join('')}</div>
  <div class="tac-army-readiness"><span>${icon('route')}剩余移动力 <strong>${army.mp}</strong></span><span class="tac-army-action${routed ? ' is-routed' : ''}">${icon(routed ? 'flag' : army.ap ? 'attack' : 'hourglass')}${status}</span></div>
  ${officers ? `<section class="tac-army-officers" aria-label="随军武将">${officers}</section>` : ''}
  </div></article>`;
};
