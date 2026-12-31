import type { City } from '../core/types';
import { reserveCapOf } from '../core/engine';
import { escapeHtml } from './labels';

/** 两种模式共用征调民兵说明，在执行前展示代价与返乡规则 */
export const militiaDialogContent = (c: City, mode: 'classic' | 'tactical' = 'classic'): string => {
  const active = c.reserve > 0;
  const due = c.reserveUntil === undefined ? '三个月内' : `${Math.floor((c.reserveUntil - 1) / 12)}年${(c.reserveUntil - 1) % 12 + 1}月`;
  const heading = mode === 'tactical' ? 'h1' : 'h2';
  const actions = mode === 'tactical' ? 'tac-dialog-actions' : 'btnrow';
  const primary = mode === 'tactical' ? 'tac-primary' : 'primary';
  return `<${heading}>${active ? '遣散民兵' : '征调民兵'} · ${escapeHtml(c.name)}</${heading}>
    <div class="target-brief">${active
      ? `现有民兵 ${c.reserve.toLocaleString()} 人，${due}期满返乡。现在遣散可将存活民兵返还人口，恢复生产，不退还征调钱粮。`
      : `消耗钱150、粮150，从本城人口中临时征调至多 ${Math.min(reserveCapOf(c), Math.floor(c.population * .05)).toLocaleString()} 人。<br/>民兵仅守城，不能出征或改练，每月耗粮。服役三个月，可提前遣散。<br/>服役期间本地税粮收获减少20%，存活民兵遣散后返还人口。需中城池以上、人口至少30000。`}
    <br/>占用一名武将本月行动；战术模式另耗1行动力。</div>
    <footer class="${actions}"><button data-militia-cancel>取消</button><button class="${primary}" data-militia-confirm>${active ? '遣散返乡' : '确认征调'}</button></footer>`;
};
