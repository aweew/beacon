import { GameState } from '../../core/types';
import { factionCities, factionGenerals, garrisonCap } from '../../core/engine';
import { fmtTroops } from '../../core/battle';
import { fmtPop } from '../labels';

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

  let html = `<div class="section-title">天下势力</div>
    <table class="army-table">
      <tr><th></th><th>势力</th><th>城池</th><th>武将</th><th>兵力</th><th>人口</th></tr>`;
  for (const r of rows) {
    html += `<tr class="${r.f.isPlayer ? 'me' : ''}">
      <td><span class="dot" style="background:${r.f.color}"></span></td>
      <td>${r.f.name}</td><td>${r.nCity}</td><td>${r.nGen}</td>
      <td>${fmtTroops(r.troops)}</td><td>${fmtPop(r.pop)}</td>
    </tr>`;
  }
  html += '</table>';

  const mine = factionCities(s, s.playerFaction);
  html += `<div class="section-title">我方城池（${mine.length}）</div>`;
  for (const c of mine) {
    const cap = Math.max(1, garrisonCap(c));
    const pct = Math.min(100, Math.round((c.garrison / cap) * 100));
    html += `
      <div class="mycity-row" data-cid="${c.id}">
        <span class="mc-name">${c.name}</span>
        <span class="mc-bar"><span class="mc-fill" style="width:${pct}%"></span></span>
        <span class="mc-num">${fmtTroops(c.garrison)}</span>
        <span class="mc-morale ${c.morale < 40 ? 'warn-v' : ''}">气${c.morale}</span>
        <span class="mc-food ${c.food < 300 ? 'warn-v' : ''}">粮${fmtTroops(c.food)}</span>
      </div>`;
  }
  body.innerHTML = html;
  body.querySelectorAll<HTMLElement>('.mycity-row').forEach((row) => {
    row.addEventListener('click', () => onPickCity(row.dataset.cid!));
  });
}
