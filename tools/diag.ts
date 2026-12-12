/**
 * 临时诊断：单局模拟，打印节奏与卡点（用完即删）。
 */
import { createNewGame, endTurn, factionCities } from '../src/core/engine';
import { battleStats } from '../src/core/battle';

const s = createNewGame(1777);
for (let t = 1; t <= 240 && !s.winner; t++) {
  endTurn(s, { controlAllFactions: true });
  if (t % 24 === 0) {
    const owned: Record<string, number> = {};
    for (const c of Object.values(s.cities)) {
      if (c.owner) owned[c.owner] = (owned[c.owner] ?? 0) + 1;
    }
    const free = Object.values(s.cities).filter((c) => !c.owner).length;
    console.log(
      `T${t} ${s.year}/${s.month} 攻击${battleStats.attempts} 克${battleStats.captures} |`,
      Object.entries(owned).map(([k, v]) => `${k}:${v}`).join(' '),
      `| 无主${free}`,
    );
  }
}
console.log('winner:', s.winner, 'turns:', s.turnCount);
const stuck = Object.values(s.cities)
  .filter((c) => c.owner)
  .map((c) => `${c.id}(${c.kind},${c.garrison})`)
  .join(' ');
console.log('owned:', stuck);
console.log(
  'pass owners:',
  Object.values(s.cities)
    .filter((c) => c.kind !== 'city')
    .map((c) => `${c.id}:${c.owner ?? '无'}`)
    .join(' '),
);