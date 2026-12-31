import { EQUIPMENT, EQUIPMENT_IDS, productionSpecialty } from '../../core/tactical/armaments';
import type { TacticalState, Weapon } from '../../core/tactical/types';
import { escapeHtml } from '../labels';

/** 仓库与订单在生产弹窗、城池详情共用，按实际数量显示 */
export const arsenalHTML = (s: TacticalState, cityId: string, production = false): string => {
  const arsenal = s.arsenals[cityId], c = s.game.cities[cityId];
  const rows = EQUIPMENT_IDS.map(id => `<span class="mix-chip">${EQUIPMENT[id].name} <b>${arsenal.stock[id].toLocaleString()}</b>${EQUIPMENT[id].unit}</span>`).join('');
  const order = arsenal.order;
  const specialty = productionSpecialty(c).map(id => EQUIPMENT[id].name).join('、');
  if (production) return `<section class="tac-arsenal production-stock" aria-label="兵装仓库">
    <div class="production-section-heading"><h2>选择兵装</h2><span>兵员 ${c.garrison.toLocaleString()} 人</span></div>
    <div class="production-stock-grid" role="group" aria-label="选择生产兵装">${EQUIPMENT_IDS.map(id => `<button type="button" data-production-weapon="${id}" aria-pressed="false"><span class="production-weapon-name">${EQUIPMENT[id].name}<i aria-hidden="true">✓</i></span><span class="production-stock-count">库存 <b>${arsenal.stock[id].toLocaleString()}</b> ${EQUIPMENT[id].unit}</span></button>`).join('')}</div>
    <p class="production-order" data-production-order><span>${order ? '正在督造' : '工坊待命'}</span>${order ? `生产中：${EQUIPMENT[order.weapon].name} ${order.amount}${EQUIPMENT[order.weapon].unit} · ${escapeHtml(s.game.generals[order.generalId].name)}督造 · 月末入库` : '本城暂无生产订单'}</p>
    <details class="production-rules"><summary>配给与产能说明</summary><p>${specialty ? `${specialty}产能每月增加一批。` : ''}枪、戟、弩、军马、舟具按人配给；冲车与投石车每队一台，辎重无需兵装。</p></details>
  </section>`;
  return `<section class="tac-arsenal" aria-label="兵装仓库"><div class="section-title">兵装仓库 · 统一兵员 ${c.garrison.toLocaleString()} 人</div><div class="mix-row">${rows}</div><p class="mix-hint">${specialty ? `${specialty}产能每月增加一批。` : ''}枪、戟、弩、军马、舟具按人配给，冲车与投石车每队一台；辎重无需兵装。</p><p class="mix-hint" data-production-order>${order ? `生产中：${EQUIPMENT[order.weapon].name} ${order.amount}${EQUIPMENT[order.weapon].unit} · ${escapeHtml(s.game.generals[order.generalId].name)}督造 · 月末入库` : '本城暂无生产订单'}</p></section>`;
};

/** 出征选项说明实际库存，不再展示出征即造的费用 */
export const equipmentLabel = (s: TacticalState, cityId: string, weapon: Weapon): string => weapon === 'supply'
  ? '无需兵装' : `库存 ${s.arsenals[cityId].stock[weapon]}${EQUIPMENT[weapon].unit}`;
