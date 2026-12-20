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

  let html = `<div class="army-table-wrap" role="region" aria-label="天下势力对比" tabindex="0"><table class="army-table">
      <caption>天下势力</caption>
      <thead><tr><th scope="col">势力</th><th scope="col">城池</th><th scope="col">武将</th><th scope="col">兵力</th><th scope="col">人口</th></tr></thead><tbody>`;
  for (const r of rows) {
    html += `<tr class="${r.f.isPlayer ? 'me' : ''}">
      <th scope="row"><span class="dot" aria-hidden="true" style="background:${r.f.color}"></span> ${escapeHtml(r.f.name)}${r.f.isPlayer ? '<span class="army-own-label">我方</span>' : ''}</th><td>${r.nCity}</td><td>${r.nGen}</td>
      <td>${fmtTroops(r.troops)}</td><td>${fmtPop(r.pop)}</td>
    </tr>`;
  }
  html += '</tbody></table></div>';

  const mine = factionCities(s, s.playerFaction);
  html += `<div class="section-title">我方城池（${mine.length}）</div>`;
  if (!mine.length) html += '<p class="note">暂无我方城池，可在城池情报中查看天下据点。</p>';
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
  body.querySelectorAll<HTMLElement>('.mycity-row').forEach((row) => {
    row.addEventListener('click', () => onPickCity(row.dataset.cid!));
  });
}
