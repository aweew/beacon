import { GameState } from '../core/types';
import { fmtTroops } from '../core/battle';

export interface MapViewOptions {
  selectedId: string | null;
  targetIds: Set<string>; // 进攻模式下可点击的目标（敌/无主邻城）
  sourceIds: Set<string>; // 进攻模式下可会攻的友军城
  moveTargets: Set<string>; // 调任模式下可迁往的友军城
}

const NS = 'http://www.w3.org/2000/svg';

export function renderMap(
  svg: SVGSVGElement,
  s: GameState,
  opts: MapViewOptions,
  onCityClick: (id: string) => void,
): void {
  svg.innerHTML = '';

  // 道路（去重）
  const drawn = new Set<string>();
  for (const c of Object.values(s.cities)) {
    for (const n of c.neighbors) {
      const key = [c.id, n].sort().join('~');
      if (drawn.has(key)) continue;
      drawn.add(key);
      const o = s.cities[n];
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', String(c.x));
      line.setAttribute('y1', String(c.y));
      line.setAttribute('x2', String(o.x));
      line.setAttribute('y2', String(o.y));
      line.setAttribute('class', 'road');
      svg.appendChild(line);
    }
  }

  // 城池
  for (const c of Object.values(s.cities)) {
    const cls = ['city'];
    if (opts.selectedId === c.id) cls.push('selected');
    if (opts.targetIds.has(c.id)) cls.push('target');
    if (opts.sourceIds.has(c.id) || opts.moveTargets.has(c.id)) cls.push('source');
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', cls.join(' '));
    g.setAttribute('transform', `translate(${c.x},${c.y})`);

    const r = 11 + c.size * 2.5;
    const circle = document.createElementNS(NS, 'circle');
    circle.setAttribute('r', String(r));
    circle.setAttribute('fill', c.owner ? s.factions[c.owner].color : '#5a5148');
    g.appendChild(circle);

    // 城池规模内环
    if (c.size >= 4) {
      const ring = document.createElementNS(NS, 'circle');
      ring.setAttribute('r', String(r - 5));
      ring.setAttribute('class', 'size-ring');
      g.appendChild(ring);
    }

    const name = document.createElementNS(NS, 'text');
    name.setAttribute('class', 'city-name');
    name.setAttribute('y', String(r + 17));
    name.textContent = c.name;
    g.appendChild(name);

    const gar = document.createElementNS(NS, 'text');
    gar.setAttribute('class', 'city-garrison');
    gar.setAttribute('y', String(-r - 7));
    gar.textContent = fmtTroops(c.garrison);
    g.appendChild(gar);

    g.addEventListener('click', () => onCityClick(c.id));
    svg.appendChild(g);
  }
}