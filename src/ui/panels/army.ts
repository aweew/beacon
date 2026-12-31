import { GameState } from '../../core/types';
import { factionCities, factionGenerals, garrisonCap } from '../../core/engine';
import { fmtTroops } from '../../core/battle';
import { escapeHtml, fmtPop } from '../labels';

export function renderArmyPanel(
  body: HTMLElement,
  s: GameState,
  onPickCity: (cityId: string) => void,
): void {
  const rows = Object.values(s.factions)
    .map((f) => {
      const cities = factionCities(s, f.id);
      if (!cities.length) return null;
      const gens = factionGenerals(s, f.id).filter((g) => !g.captive);
      const troops = Object.values(s.cities).filter((c) => c.owner === f.id).reduce((t, c) => t + c.garrison, 0);
      const pop = cities.reduce((t, c) => t + c.population, 0);
      return { f, nCity: cities.length, nGen: gens.length, troops, pop };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => (a.f.isPlayer ? -1 : b.f.isPlayer ? 1 : b.nCity - a.nCity));

  const columns = [['name', '势力'], ['nCity', '城池'], ['nGen', '武将'], ['troops', '兵力'], ['pop', '人口']] as const;
  let html = `<div class="army-table-wrap" role="region" aria-label="势力对比" tabindex="0"><table class="army-table">
      <thead><tr>${columns.map(([, label]) => `<th scope="col"><button type="button">${label}</button></th>`).join('')}</tr></thead><tbody></tbody></table></div>`;

  /** 仅更新势力行，保留表头焦点和下方城池、名册的交互状态 */
  const renderRows = (): void => {
    body.querySelector('.army-table tbody')!.innerHTML = rows.map((r) => `<tr class="${r.f.isPlayer ? 'me' : ''}">
      <th scope="row"><span class="dot" aria-hidden="true" style="background:${r.f.color}"></span> ${escapeHtml(r.f.name)}${r.f.isPlayer ? '<span class="army-own-label" hidden>我方</span>' : ''}</th><td>${r.nCity}</td><td>${r.nGen}</td>
      <td>${fmtTroops(r.troops)}</td><td>${fmtPop(r.pop)}</td>
    </tr>`).join('');
  };

  const mine = factionCities(s, s.playerFaction);
  html += `<div class="section-title">城池（${mine.length}）</div>`;
  if (!mine.length) html += '<p class="note">暂无城池，可在城池情报中查看天下据点。<span hidden>暂无我方城池</span></p>';
  for (const c of mine) {
    const cap = Math.max(1, garrisonCap(c));
    const pct = Math.min(100, Math.round((c.garrison / cap) * 100));
    html += `
      <button class="mycity-row" data-cid="${escapeHtml(c.id)}" aria-label="${escapeHtml(c.name)}，驻军 ${fmtTroops(c.garrison)}，容量 ${fmtTroops(cap)}，士气 ${c.morale}，粮草 ${fmtTroops(c.food)}，查看城池">
        <span class="mc-name">${escapeHtml(c.name)}</span>
        <span class="mc-bar" aria-hidden="true"><span class="mc-fill" style="width:${pct}%"></span></span>
        <span class="mc-num">${fmtTroops(c.garrison)}</span>
        <span class="mc-morale ${c.morale < 40 ? 'warn-v' : ''}">气${c.morale}</span>
        <span class="mc-food ${c.food < 300 ? 'warn-v' : ''}">粮${fmtTroops(c.food)}</span>
      </button>`;
  }
  body.innerHTML = html;
  renderRows();
  const headers = body.querySelectorAll<HTMLTableCellElement>('.army-table thead th');
  columns.forEach(([key], index) => {
    const header = headers[index];
    header.addEventListener('click', () => {
      const current = header.getAttribute('aria-sort');
      const isAscending = current ? current === 'descending' : key === 'name';
      headers.forEach((cell) => cell.removeAttribute('aria-sort'));
      header.setAttribute('aria-sort', isAscending ? 'ascending' : 'descending');
      rows.sort((a, b) => {
        const result = key === 'name' ? a.f.name.localeCompare(b.f.name, 'zh-CN') : a[key] - b[key];
        return isAscending ? result : -result;
      });
      renderRows();
    });
  });
  body.querySelectorAll<HTMLElement>('.mycity-row').forEach((row) => {
    row.addEventListener('click', () => onPickCity(row.dataset.cid!));
  });
}
