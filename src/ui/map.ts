import { City, GameState } from '../core/types';
import { garrisonCap } from '../core/engine';
import { reducedMotion } from './fx';

export interface MapViewOptions {
  selectedId: string | null;
  targetIds: Set<string>; // 进攻模式下可点击的目标（敌/无主邻城）
  sourceIds: Set<string>; // 进攻模式下可会攻的友军城
  moveTargets: Set<string>; // 调任模式下可迁往的友军城
}

const NS = 'http://www.w3.org/2000/svg';

/** 画幅：与 data.ts 城池坐标同一坐标系（96–126°E / 26–41°N 简易投影） */
const W = 1440;
const H = 880;

function el(tag: string, attrs: Record<string, string | number>, cls?: string): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (cls) e.setAttribute('class', cls);
  return e;
}

function txt(x: number, y: number, cls: string, content: string): SVGElement {
  const t = el('text', { x, y }, cls);
  t.textContent = content;
  return t;
}

/** 势力色与纸色调和（t 为势力色占比），用于城壁淡染 */
function mix(hexA: string, hexB: string, t: number): string {
  const a = [1, 3, 5].map((i) => parseInt(hexA.slice(i, i + 2), 16));
  const b = [1, 3, 5].map((i) => parseInt(hexB.slice(i, i + 2), 16));
  const c = a.map((v, i) => Math.round(v * t + b[i] * (1 - t)));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** 城头垛口：自 x0 起、宽 width 的齿形路径 */
function crenetop(x0: number, top: number, width: number, tooth: number, gap: number, h: number): string {
  const n = Math.max(3, Math.floor((width + gap) / (tooth + gap)));
  const total = n * tooth + (n - 1) * gap;
  const sx = x0 + (width - total) / 2;
  let d = `M ${sx} ${top} L ${sx} ${top - h}`;
  for (let i = 0; i < n; i++) {
    const tx = sx + i * (tooth + gap);
    d += ` L ${tx + tooth} ${top - h} L ${tx + tooth} ${top}`;
    if (i < n - 1) d += ` L ${tx + tooth + gap} ${top}`;
  }
  return d + ' Z';
}

// ---------------------------------------------------------------------------
// 舆图地形
// ---------------------------------------------------------------------------

/** 海岸线：渤海湾—山东半岛—东南海岸（含长江口、杭州湾两处口岸） */
const COAST_D = [
  'M 1055 0',
  'C 1090 55, 1105 110, 1092 160',
  'C 1085 185, 1100 196, 1140 190',
  'C 1240 181, 1330 185, 1392 218',
  'C 1425 238, 1420 268, 1380 282',
  'C 1320 300, 1268 322, 1240 360',
  'C 1215 400, 1218 440, 1224 478',
  'C 1228 500, 1220 512, 1196 516',
  'C 1176 520, 1176 536, 1198 548',
  'C 1224 560, 1236 585, 1230 615',
  'C 1224 640, 1200 650, 1176 646',
  'C 1156 643, 1152 660, 1170 678',
  'C 1196 705, 1204 745, 1188 786',
  'C 1172 828, 1150 858, 1136 880',
].join(' ');

/** 河水（黄河）：上游→几字弯→南下→东流，北入渤海 */
const YELLOW_RIVER_D = [
  'M -20 368',
  'C 110 340, 235 330, 355 306',
  'C 438 290, 466 224, 488 154',
  'C 504 98, 540 58, 610 44',
  'C 660 34, 700 46, 704 94',
  'C 710 164, 698 250, 688 316',
  'C 700 340, 730 350, 768 346',
  'C 836 340, 884 342, 936 332',
  'C 1000 320, 1042 280, 1082 236',
  'C 1110 204, 1130 168, 1162 132',
].join(' ');

/** 江水（长江）：上游西来，南过长沙之北，东入海于建业东南 */
const YANGTZE_D = [
  'M -20 812',
  'C 90 792, 190 772, 300 758',
  'C 380 748, 450 736, 520 722',
  'C 600 706, 662 688, 730 670',
  'C 802 651, 862 642, 930 622',
  'C 986 606, 1022 592, 1066 578',
  'C 1112 563, 1162 552, 1218 542',
].join(' ');

/** 汉水：源于汉中以西，东南经襄阳，汇于江水 */
const HAN_RIVER_D = [
  'M 398 476',
  'C 455 492, 502 504, 548 518',
  'C 616 538, 668 562, 716 584',
  'C 762 605, 812 624, 868 640',
].join(' ');

/** 渭水：横贯八百里秦川，于东注河水 */
const WEI_RIVER_D = [
  'M 372 398',
  'C 460 386, 545 376, 616 368',
  'C 650 364, 674 354, 694 334',
].join(' ');

/** 水程曲线控制点：港口间海路绕半岛、沿海岸而行 */
const WATER_CTRL: Record<string, [number, number]> = {
  'jingkou~zhifu': [1480, 320],
  'jingkou~yuhang': [1260, 640],
};

function waterCurve(a: City, b: City): string {
  const key = [a.id, b.id].sort().join('~');
  const [cx, cy] = WATER_CTRL[key] ?? [(a.x + b.x) / 2, (a.y + b.y) / 2];
  return `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`;
}

/** 绢底：纸色、颗粒噪点、陈渍、四角沉暗 */
function renderTerrain(svg: SVGSVGElement): void {
  const defs = el('defs', {});
  const grain = el('filter', { id: 'grain', x: '0', y: '0', width: '100%', height: '100%' });
  grain.appendChild(el('feTurbulence', { type: 'fractalNoise', baseFrequency: '0.9', numOctaves: '2', seed: '11', result: 'n' }));
  grain.appendChild(
    el('feColorMatrix', {
      in: 'n',
      type: 'matrix',
      values: '0 0 0 0 0.30  0 0 0 0 0.24  0 0 0 0 0.15  0 0 0 0.055 0',
    }),
  );
  grain.appendChild(el('feComposite', { operator: 'over', in2: 'SourceGraphic' }));
  const soft = el('filter', { id: 'soft', x: '-60%', y: '-60%', width: '220%', height: '220%' });
  soft.appendChild(el('feGaussianBlur', { stdDeviation: '16' }));
  const vig = el('radialGradient', { id: 'vig', cx: '50%', cy: '46%', r: '75%' });
  vig.appendChild(el('stop', { offset: '55%', 'stop-color': '#4a3a1e', 'stop-opacity': '0' }));
  vig.appendChild(el('stop', { offset: '100%', 'stop-color': '#4a3a1e', 'stop-opacity': '0.2' }));
  defs.appendChild(grain);
  defs.appendChild(soft);
  defs.appendChild(vig);
  svg.appendChild(defs);

  // 纸面铺出 viewBox 之外，letterbox 留白也是绢底
  svg.appendChild(el('rect', { x: -900, y: -500, width: W + 1800, height: H + 1000, fill: '#e6dbba', filter: 'url(#grain)' }));

  const deco = el('g', { 'pointer-events': 'none' });

  // 陈渍
  const stain = (x: number, y: number, rx: number, ry: number, o: number): void => {
    const e = el('ellipse', { cx: x, cy: y, rx, ry, filter: 'url(#soft)' });
    e.setAttribute('fill', '#a89468');
    e.setAttribute('opacity', String(o));
    deco.appendChild(e);
  };
  stain(320, 180, 140, 58, 0.05);
  stain(262, 556, 110, 46, 0.09);
  stain(996, 116, 90, 40, 0.08);
  stain(420, 826, 120, 44, 0.09);
  stain(150, 352, 100, 44, 0.08);
  stain(640, 96, 130, 36, 0.06);

  // ---- 海：淡青平铺 + 近岸浅水 + 墨线海岸 ----
  const seaPath = `${COAST_D} L ${W} ${H} L ${W} 0 Z`;
  deco.appendChild(el('path', { d: seaPath }, 'sea-fill'));
  deco.appendChild(el('path', { d: COAST_D }, 'sea-shoal'));
  deco.appendChild(el('path', { d: COAST_D }, 'coast'));

  // 海中波纹
  const ripple = (x: number, y: number, s: number): void => {
    const g = el('g', { transform: `translate(${x},${y}) scale(${s})`, opacity: '0.4' });
    g.appendChild(el('path', { d: 'M -15 0 Q -7.5 -5 0 0 Q 7.5 5 15 0' }, 'wave'));
    g.appendChild(el('path', { d: 'M -9 7.5 Q -2.5 3 4 7.5' }, 'wave'));
    deco.appendChild(g);
  };
  ripple(1160, 62, 1);
  ripple(1392, 158, 0.85);
  ripple(1298, 336, 1.05);
  ripple(1352, 462, 0.9);
  ripple(1302, 622, 1);
  ripple(1244, 762, 0.85);
  ripple(1268, 838, 0.95);

  // 海中洲屿
  const island = (x: number, y: number, rx: number, ry: number, rot: number): void => {
    deco.appendChild(el('ellipse', { cx: x, cy: y, rx, ry, transform: `rotate(${rot} ${x} ${y})` }, 'island'));
  };
  island(1332, 374, 10, 4.4, -14);
  island(1254, 708, 6.5, 3, 8);

  // 海名
  deco.appendChild(txt(1148, 104, 'sea-label', '勃海'));
  deco.appendChild(txt(1352, 436, 'sea-label', '黄海'));
  deco.appendChild(txt(1300, 712, 'sea-label', '东海'));

  // ---- 河：淡水痕铺底 + 浓线勾脊 ----
  const river = (d: string): void => {
    deco.appendChild(el('path', { d }, 'river river-wide'));
    deco.appendChild(el('path', { d }, 'river river-core'));
  };
  river(YELLOW_RIVER_D);
  river(YANGTZE_D);
  river(HAN_RIVER_D);
  river(WEI_RIVER_D);
  deco.appendChild(txt(596, 26, 'river-label', '河水'));
  deco.appendChild(txt(492, 762, 'river-label', '江水'));
  deco.appendChild(txt(676, 592, 'river-label minor', '汉水'));
  deco.appendChild(txt(468, 366, 'river-label minor', '渭水'));

  // ---- 山：淡赭铺底、墨线勾峰、一侧着暗、峰内斧劈皴 ----
  const ridge = (x: number, y: number, s: number, o: number): void => {
    const g = el('g', { transform: `translate(${x},${y}) scale(${s})`, opacity: String(o) }, 'mountain');
    g.appendChild(el('path', { d: 'M -30 0.5 Q 0 3.5 37 0.5' }, 'ground'));
    // 主峰居后，前后相叠
    g.appendChild(el('path', { d: 'M -9 0 L 5 -27 L 19 0 Z' }, 'peak'));
    g.appendChild(el('path', { d: 'M 5 -27 L 19 0 L 8 0 Z' }, 'shade'));
    g.appendChild(el('path', { d: 'M -26 0 L -13 -19 L 0 0 Z' }, 'peak'));
    g.appendChild(el('path', { d: 'M -13 -19 L 0 0 L -5.5 0 Z' }, 'shade'));
    g.appendChild(el('path', { d: 'M 9 0 L 21 -15 L 33 0 Z' }, 'peak'));
    g.appendChild(el('path', { d: 'M 21 -15 L 33 0 L 24 0 Z' }, 'shade'));
    g.appendChild(el('path', { d: 'M -1 -8 q 2.5 4 0.8 8' }, 'cun'));
    g.appendChild(el('path', { d: 'M 17 -10 q 2.5 4 0.8 9' }, 'cun'));
    deco.appendChild(g);
  };
  // 祁连（河西走廊之南，淡墨远山）
  ridge(168, 168, 0.72, 0.5);
  ridge(238, 142, 0.72, 0.5);
  ridge(308, 122, 0.72, 0.5);
  // 陇山散峰
  ridge(96, 268, 0.55, 0.45);
  ridge(142, 306, 0.5, 0.4);
  // 阴山（河曲之北，淡墨）
  ridge(360, 84, 0.55, 0.4);
  ridge(424, 68, 0.5, 0.4);
  // 西极余岭（陇右之西，若有若无）
  ridge(56, 572, 0.5, 0.4);
  ridge(84, 632, 0.45, 0.4);
  // 秦岭（长安、洛阳之南，华夏南北之分）
  ridge(498, 440, 1, 0.9);
  ridge(562, 430, 1.05, 0.9);
  ridge(628, 438, 0.95, 0.9);
  ridge(694, 428, 1, 0.9);
  ridge(758, 436, 0.9, 0.9);
  ridge(822, 426, 0.85, 0.9);
  // 巴山（汉中之南）
  ridge(428, 578, 0.85, 0.8);
  ridge(488, 564, 0.8, 0.8);
  ridge(548, 574, 0.9, 0.8);
  ridge(606, 562, 0.75, 0.8);
  // 太行（冀州西缘，南北列峰）
  ridge(802, 112, 0.7, 0.85);
  ridge(796, 172, 0.75, 0.85);
  ridge(790, 232, 0.7, 0.85);
  ridge(786, 292, 0.65, 0.85);
  // 横断（益州之西，极淡）
  ridge(118, 642, 0.65, 0.55);
  ridge(140, 702, 0.6, 0.5);
  ridge(112, 762, 0.6, 0.5);
  ridge(148, 822, 0.55, 0.45);
  // 南岭（长沙之南，若有若无）
  ridge(420, 848, 0.55, 0.4);
  ridge(500, 840, 0.55, 0.4);
  ridge(580, 848, 0.55, 0.4);
  ridge(660, 840, 0.55, 0.4);
  ridge(740, 848, 0.55, 0.4);
  // 巫山（江陵以西，三峡叠嶂）
  ridge(620, 700, 0.8, 0.7);
  ridge(664, 686, 0.75, 0.65);
  ridge(580, 712, 0.7, 0.6);
  // 陇山余脉（安定之西）
  ridge(392, 300, 0.55, 0.45);
  ridge(352, 340, 0.5, 0.4);

  // ---- 林：墨点树 ----
  const tree = (x: number, y: number, s: number): void => {
    const g = el('g', { transform: `translate(${x},${y}) scale(${s})` });
    g.appendChild(el('path', { d: 'M 0 0 L 0 -8' }, 'tree-trunk'));
    g.appendChild(el('circle', { cx: 0, cy: -12, r: 4.6 }, 'tree-canopy'));
    g.appendChild(el('circle', { cx: -4.2, cy: -9, r: 3.6 }, 'tree-canopy'));
    g.appendChild(el('circle', { cx: 4.2, cy: -9.2, r: 3.4 }, 'tree-canopy'));
    deco.appendChild(g);
  };
  tree(478, 508, 1); // 秦岭余峰
  tree(508, 520, 0.85);
  tree(452, 524, 0.9);
  tree(298, 648, 1); // 蜀中
  tree(268, 668, 0.85);
  tree(322, 674, 0.9);
  tree(912, 652, 1); // 江南林泽
  tree(944, 674, 0.9);
  tree(896, 690, 0.85);
  tree(972, 694, 1);
  tree(930, 712, 0.8);
  tree(1004, 724, 0.9);
  tree(820, 792, 0.9); // 湘水之南
  tree(906, 786, 0.85);
  tree(986, 692, 0.9); // 夏口林泽
  tree(1014, 664, 0.85);
  tree(432, 296, 0.8); // 安定川原

  // ---- 云气（边徼 mist） ----
  const cloud = (x: number, y: number, s: number, o: number): void => {
    const p = el(
      'path',
      {
        d: 'M -22 8 q -9 -1 -8 -8 q 1 -7 10 -6 q 2 -10 13 -9 q 10 1 11 9 q 9 -1 10 6 q 1 7 -8 8 z',
        transform: `translate(${x},${y}) scale(${s})`,
        opacity: String(o),
      },
      'cloud',
    );
    deco.appendChild(p);
  };
  cloud(206, 66, 1.15, 0.16);
  cloud(66, 486, 0.9, 0.14);
  cloud(908, 44, 0.8, 0.13);

  // ---- 州名（淡墨榜书） ----
  const region = (x: number, y: number, name: string): void => {
    deco.appendChild(txt(x, y, 'region-name', name));
  };
  region(952, 84, '冀州');
  region(1166, 372, '青州');
  region(218, 248, '凉州');
  region(468, 306, '雍州');
  region(790, 540, '豫州');
  region(198, 668, '益州');
  region(592, 782, '荆州');
  region(1046, 646, '扬州');
  region(724, 60, '并州');
  region(1064, 96, '幽州');

  // ---- 舆图题签（左上竖榜） ----
  const cart = el('g', { transform: 'translate(34,30)' });
  cart.appendChild(el('rect', { x: 0, y: 0, width: 88, height: 264, rx: 3 }, 'cart-box'));
  cart.appendChild(el('rect', { x: 5, y: 5, width: 78, height: 254, rx: 2 }, 'cart-inner'));
  const chars = ['天', '下', '舆', '图'];
  chars.forEach((ch, i) => cart.appendChild(txt(44, 64 + i * 54, 'cart-char', ch)));
  cart.appendChild(el('rect', { x: 31, y: 231, width: 26, height: 26, rx: 2 }, 'cart-seal'));
  cart.appendChild(el('rect', { x: 34.5, y: 234.5, width: 19, height: 19, rx: 1 }, 'cart-seal-inner'));
  cart.appendChild(txt(44, 249, 'cart-seal-char', '珍'));
  deco.appendChild(cart);

  // ---- 画幅边框（双出界线） ----
  deco.appendChild(el('rect', { x: 14, y: 14, width: W - 28, height: H - 28 }, 'frame-outer'));
  deco.appendChild(el('rect', { x: 21, y: 21, width: W - 42, height: H - 42 }, 'frame-inner'));

  // ---- 角印（海上收传印） ----
  const seal = el('g', { transform: 'translate(1332,802) rotate(-3)' }, 'seal');
  seal.appendChild(el('rect', { x: -27, y: -27, width: 54, height: 54, rx: 4 }, 'seal-box'));
  seal.appendChild(el('rect', { x: -21, y: -21, width: 42, height: 42, rx: 2 }, 'seal-inner'));
  seal.appendChild(txt(0, -4, 'seal-char', '烽火'));
  seal.appendChild(txt(0, 14, 'seal-char', '逐鹿'));
  deco.appendChild(seal);

  svg.appendChild(deco);

  // 四角沉暗（压在城市之下，保持城郭鲜明）
  svg.appendChild(el('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#vig)', 'pointer-events': 'none' }));
}

// ---------------------------------------------------------------------------
// 城池
// ---------------------------------------------------------------------------

/** 城池字形：夯土城壁 + 垛口 + 门洞飞檐 + 谯楼 + 军旗 + 名牌，随规模变化 */
function cityGlyph(g: SVGGElement, c: City, color: string | null): void {
  const s = c.size;
  const hw = 14 + s * 4.4;
  const wallH = 11 + s * 2.4;
  const top = -wallH;

  g.appendChild(el('circle', { cx: 0, cy: -(wallH * 0.5) - 6, r: hw + 16 }, 'city-ring'));
  g.appendChild(el('ellipse', { cx: 0, cy: 5, rx: hw + 10, ry: 4.4 }, 'city-shadow'));

  // 城壁以势力色淡染，无主为素纸色
  const wall = color ? mix(color, '#efe5c8', 0.3) : '#efe5c8';
  const stone = (tag: string, attrs: Record<string, string | number>): SVGElement =>
    g.appendChild(el(tag, { ...attrs, fill: wall }, 'stone'));

  // 主墙（下宽上窄的夯土收分）与垛口
  stone('path', { d: `M ${-(hw + 3)} 0 L ${-hw} ${top} L ${hw} ${top} L ${hw + 3} 0 Z` });
  stone('path', { d: crenetop(-hw, top, hw * 2, 4.4, 3.4, 5.4) });

  // 砖痕两道（随收分内收）
  for (const f of [0.38, 0.7]) {
    const y = top + wallH * f;
    const half = hw + 3 * (1 - f) - 0.6;
    g.appendChild(el('line', { x1: -half, y1: y, x2: half, y2: y }, 'brick'));
  }

  // 规模大的城加角台
  if (s >= 4) {
    for (const tx of [-hw + 0.5, hw - 8.5]) {
      stone('rect', { x: tx, y: top - 6.5, width: 8, height: wallH + 7 });
      stone('path', { d: crenetop(tx, top - 6.5, 8, 2, 1.2, 2.6) });
    }
  }

  // 门洞与飞檐
  const gw = 5 + s * 0.6;
  const gh = 8.5 + s * 0.75;
  g.appendChild(
    el('path', { d: `M ${-gw} 0 L ${-gw} ${-(gh - gw)} A ${gw} ${gw} 0 0 1 ${gw} ${-(gh - gw)} L ${gw} 0 Z` }, 'city-gate'),
  );
  g.appendChild(
    el(
      'path',
      { d: `M ${-(gw + 4.5)} ${-(gh + 1)} Q 0 ${-(gh + 7.5)} ${gw + 4.5} ${-(gh + 1)} Q 0 ${-(gh + 3.4)} ${-(gw + 4.5)} ${-(gh + 1)} Z` },
      'roof',
    ),
  );

  // 谯楼
  const towerTop = top - 10.5;
  stone('rect', { x: -6.5, y: towerTop, width: 13, height: 9 });
  g.appendChild(
    el('path', { d: `M -11 ${towerTop} Q -5.4 ${towerTop - 3} -2.8 ${towerTop - 8} L 2.8 ${towerTop - 8} Q 5.4 ${towerTop - 3} 11 ${towerTop} Z` }, 'roof'),
  );
  g.appendChild(el('circle', { cx: 0, cy: towerTop - 9.2, r: 1.1 }, 'roof'));
  let flagBase = towerTop - 8;
  if (s >= 5) {
    // 重楼
    stone('rect', { x: -4.6, y: towerTop - 13.5, width: 9.2, height: 5.2 });
    g.appendChild(
      el('path', { d: `M -8.2 ${towerTop - 13.5} Q -4.2 ${towerTop - 15.6} -2.4 ${towerTop - 19.2} L 2.4 ${towerTop - 19.2} Q 4.2 ${towerTop - 15.6} 8.2 ${towerTop - 13.5} Z` }, 'roof'),
    );
    flagBase = towerTop - 19.2;
  }

  // 军旗（无主不竖旗）
  if (color) {
    g.appendChild(el('line', { x1: 0, y1: flagBase, x2: 0, y2: flagBase - 17 }, 'flag-pole'));
    g.appendChild(el('circle', { cx: 0, cy: flagBase - 17.8, r: 1.2 }, 'flag-pole'));
    g.appendChild(
      el(
        'path',
        {
          d: `M 1.3 ${flagBase - 17} C 7.5 ${flagBase - 16.2}, 13 ${flagBase - 14.2}, 17.5 ${flagBase - 12.2} C 13 ${flagBase - 10.2}, 7.5 ${flagBase - 8.4}, 1.3 ${flagBase - 7.6} Z`,
          fill: color,
        },
        'flag',
      ),
    );
  }

  // 驻军条（描边木槽 + 势力色填注）
  const barW = (hw + 3) * 2;
  const cap = Math.max(1, garrisonCap(c));
  const ratio = Math.max(0, Math.min(1, c.garrison / cap));
  g.appendChild(el('rect', { x: -(hw + 3), y: 6.5, width: barW, height: 5.2, rx: 1.2 }, 'gar-bg'));
  g.appendChild(
    el('rect', { x: -(hw + 3), y: 6.5, width: Math.round(barW * ratio), height: 5.2, rx: 1.2, fill: color ?? '#8a7a5c' }, 'gar-fill'),
  );
  g.appendChild(el('rect', { x: -(hw + 3), y: 6.5, width: barW, height: 5.2, rx: 1.2 }, 'gar-frame'));

  // 城名名牌（有主者以势力色勾边）
  const pw = c.name.length * 17.5 + 13;
  g.appendChild(
    el('rect', { x: -pw / 2, y: 17, width: pw, height: 23, rx: 3.5, stroke: color ?? '#8a7a5c' }, 'name-plate'),
  );
  g.appendChild(txt(0, 33.8, 'city-name', c.name));
}

/** 副城字形：低垣寨墙 + 鹿角枪排 + 望楼小旗，规模小于城池 */
function fortGlyph(g: SVGGElement, c: City, color: string | null): void {
  const hw = 15;
  const wallH = 9;
  const top = -wallH;
  g.appendChild(el('circle', { cx: 0, cy: -8, r: hw + 13 }, 'city-ring'));
  g.appendChild(el('ellipse', { cx: 0, cy: 4, rx: hw + 8, ry: 3.6 }, 'city-shadow'));
  const wall = color ? mix(color, '#efe5c8', 0.3) : '#efe5c8';
  const stone = (tag: string, attrs: Record<string, string | number>): SVGElement =>
    g.appendChild(el(tag, { ...attrs, fill: wall }, 'stone'));
  stone('path', { d: `M ${-(hw + 2)} 0 L ${-hw} ${top} L ${hw} ${top} L ${hw + 2} 0 Z` });
  stone('path', { d: crenetop(-hw, top, hw * 2, 3.2, 2.6, 4) });
  // 寨门
  g.appendChild(
    el('path', { d: 'M -3.4 0 L -3.4 -4.4 A 3.4 3.4 0 0 1 3.4 -4.4 L 3.4 0 Z' }, 'city-gate'),
  );
  // 鹿角枪排（寨墙内列桩）
  for (const px of [-10.5, -5.5, 5.5, 10.5]) {
    g.appendChild(el('line', { x1: px, y1: top - 0.5, x2: px + 1.6, y2: top - 6.5 }, 'piling'));
    g.appendChild(el('line', { x1: px + 3, y1: top - 0.5, x2: px + 1.4, y2: top - 6.5 }, 'piling'));
  }
  if (color) {
    g.appendChild(el('line', { x1: 0, y1: top - 4, x2: 0, y2: top - 14 }, 'flag-pole'));
    g.appendChild(
      el(
        'path',
        { d: `M 1 ${top - 13.6} C 5 ${top - 13}, 9 ${top - 11.6}, 12 ${top - 10.2} C 9 ${top - 8.8}, 5 ${top - 7.6}, 1 ${top - 7} Z`, fill: color },
        'flag',
      ),
    );
  }
  const barW = (hw + 2) * 2;
  const cap = Math.max(1, garrisonCap(c));
  const ratio = Math.max(0, Math.min(1, c.garrison / cap));
  g.appendChild(el('rect', { x: -(hw + 2), y: 5.5, width: barW, height: 4.4, rx: 1.1 }, 'gar-bg'));
  g.appendChild(el('rect', { x: -(hw + 2), y: 5.5, width: Math.round(barW * ratio), height: 4.4, rx: 1.1, fill: color ?? '#8a7a5c' }, 'gar-fill'));
  g.appendChild(el('rect', { x: -(hw + 2), y: 5.5, width: barW, height: 4.4, rx: 1.1 }, 'gar-frame'));
  const pw = c.name.length * 13.5 + 11;
  g.appendChild(el('rect', { x: -pw / 2, y: 14, width: pw, height: 19, rx: 3, stroke: color ?? '#8a7a5c' }, 'name-plate small'));
  g.appendChild(txt(0, 28.2, 'city-name small', c.name));
}

/** 关隘字形：双峰夹道、一门扼险，门上小旗 */
function passGlyph(g: SVGGElement, c: City, color: string | null): void {
  g.appendChild(el('circle', { cx: 0, cy: -12, r: 34 }, 'city-ring'));
  g.appendChild(el('ellipse', { cx: 0, cy: 3, rx: 30, ry: 3.8 }, 'city-shadow'));
  const wall = color ? mix(color, '#efe5c8', 0.3) : '#efe5c8';
  const stone = (tag: string, attrs: Record<string, string | number>): SVGElement =>
    g.appendChild(el(tag, { ...attrs, fill: wall }, 'stone'));
  // 左右崖峰
  g.appendChild(el('path', { d: 'M -32 1 L -19 -27 L -7 1 Z' }, 'pass-peak'));
  g.appendChild(el('path', { d: 'M -19 -27 L -7 1 L -13 1 Z' }, 'pass-shade'));
  g.appendChild(el('path', { d: 'M 7 1 L 19 -27 L 32 1 Z' }, 'pass-peak'));
  g.appendChild(el('path', { d: 'M 19 -27 L 32 1 L 25.5 1 Z' }, 'pass-shade'));
  // 连接两峰的隘墙与垛口
  stone('rect', { x: -13, y: -8, width: 26, height: 8 });
  stone('path', { d: crenetop(-13, -8, 26, 3, 2.4, 3.4) });
  // 隘门
  g.appendChild(
    el('path', { d: 'M -4 0 L -4 -4.6 A 4 4 0 0 1 4 -4.6 L 4 0 Z' }, 'city-gate'),
  );
  if (color) {
    g.appendChild(el('line', { x1: 0, y1: -11.5, x2: 0, y2: -21 }, 'flag-pole'));
    g.appendChild(
      el(
        'path',
        { d: `M 1 ${-20.6} C 5 ${-20}, 9 ${-18.6}, 12 ${-17.2} C 9 ${-15.8}, 5 ${-14.6}, 1 ${-14} Z`, fill: color },
        'flag',
      ),
    );
  }
  const barW = 52;
  const cap = Math.max(1, garrisonCap(c));
  const ratio = Math.max(0, Math.min(1, c.garrison / cap));
  g.appendChild(el('rect', { x: -barW / 2, y: 5.5, width: barW, height: 4.4, rx: 1.1 }, 'gar-bg'));
  g.appendChild(el('rect', { x: -barW / 2, y: 5.5, width: Math.round(barW * ratio), height: 4.4, rx: 1.1, fill: color ?? '#8a7a5c' }, 'gar-fill'));
  g.appendChild(el('rect', { x: -barW / 2, y: 5.5, width: barW, height: 4.4, rx: 1.1 }, 'gar-frame'));
  const pw = c.name.length * 13.5 + 11;
  g.appendChild(el('rect', { x: -pw / 2, y: 14, width: pw, height: 19, rx: 3, stroke: color ?? '#8a7a5c' }, 'name-plate small'));
  g.appendChild(txt(0, 28.2, 'city-name small', c.name));
}

/** 港口字形：栈桥泊船、桅帆波纹、门上小旗 */
function portGlyph(g: SVGGElement, c: City, color: string | null): void {
  g.appendChild(el('circle', { cx: 0, cy: -10, r: 28 }, 'city-ring'));
  g.appendChild(el('ellipse', { cx: 0, cy: 8, rx: 24, ry: 3.4 }, 'city-shadow'));
  // 栈桥平台与桩
  g.appendChild(el('rect', { x: -22, y: -2, width: 30, height: 4, rx: 1 }, 'dock'));
  for (const px of [-19, -10, -1, 6]) {
    g.appendChild(el('line', { x1: px, y1: 2, x2: px, y2: 8 }, 'piling'));
  }
  // 船 hull + 桅 + 帆
  g.appendChild(el('path', { d: 'M -14 6 Q -12 11 0 11 Q 12 11 14 6 L 10 6 Q 0 9 -10 6 Z' }, 'hull'));
  g.appendChild(el('line', { x1: -2, y1: 5, x2: -2, y2: -24 }, 'flag-pole'));
  g.appendChild(
    el('path', { d: 'M -1 -23 Q 9 -18 10 -6 Q 4 -9 -1 -8 Z' }, 'sail'),
  );
  if (color) {
    g.appendChild(el('line', { x1: -2, y1: -24, x2: -2, y2: -27 }, 'flag-pole'));
    g.appendChild(
      el(
        'path',
        { d: `M -1 ${-26.6} C 2.6 ${-26.2}, 6 ${-25.2}, 8.6 ${-24.2} C 6 ${-23.2}, 2.6 ${-22.2}, -1 ${-21.8} Z`, fill: color },
        'flag',
      ),
    );
  }
  // 港外波纹
  g.appendChild(el('path', { d: 'M 12 9 q 4 -3 8 0 q 4 3 8 0' }, 'wave'));
  g.appendChild(el('path', { d: 'M 14 13 q 3.5 -2.6 7 0' }, 'wave'));
  const barW = 44;
  const cap = Math.max(1, garrisonCap(c));
  const ratio = Math.max(0, Math.min(1, c.garrison / cap));
  g.appendChild(el('rect', { x: -barW / 2, y: 15, width: barW, height: 4.4, rx: 1.1 }, 'gar-bg'));
  g.appendChild(el('rect', { x: -barW / 2, y: 15, width: Math.round(barW * ratio), height: 4.4, rx: 1.1, fill: color ?? '#8a7a5c' }, 'gar-fill'));
  g.appendChild(el('rect', { x: -barW / 2, y: 15, width: barW, height: 4.4, rx: 1.1 }, 'gar-frame'));
  const pw = c.name.length * 13.5 + 11;
  g.appendChild(el('rect', { x: -pw / 2, y: 22, width: pw, height: 19, rx: 3, stroke: color ?? '#8a7a5c' }, 'name-plate small'));
  g.appendChild(txt(0, 36.2, 'city-name small', c.name));
}

export function renderMap(
  svg: SVGSVGElement,
  s: GameState,
  opts: MapViewOptions,
  onCityClick: (id: string) => void,
  onCityHover?: (id: string | null, e: PointerEvent | null) => void,
): void {
  svg.innerHTML = '';
  renderTerrain(svg);

  // 陆路（去重，水程另绘）：浅底官道 + 墨点中线
  const drawn = new Set<string>();
  for (const c of Object.values(s.cities)) {
    for (const n of c.neighbors) {
      if (c.water.includes(n)) continue;
      const key = [c.id, n].sort().join('~');
      if (drawn.has(key)) continue;
      drawn.add(key);
      const o = s.cities[n];
      svg.appendChild(el('line', { x1: c.x, y1: c.y, x2: o.x, y2: o.y }, 'road-casing'));
      svg.appendChild(el('line', { x1: c.x, y1: c.y, x2: o.x, y2: o.y }, 'road'));
    }
  }

  // 水程（港口之间）：淡青宽底 + 虚线航路
  const drawnW = new Set<string>();
  for (const c of Object.values(s.cities)) {
    for (const n of c.water) {
      const key = [c.id, n].sort().join('~');
      if (drawnW.has(key)) continue;
      drawnW.add(key);
      const d = waterCurve(c, s.cities[n]);
      svg.appendChild(el('path', { d }, 'water-route-wide'));
      svg.appendChild(el('path', { d }, 'water-route'));
    }
  }

  // 进攻模式：自出兵城指向目标的钳形箭头（流动虚线 + 箭镞）
  if (opts.targetIds.size > 0 && opts.sourceIds.size > 0) {
    const arrows = el('g', { 'pointer-events': 'none' }, 'arrows-layer');
    for (const sId of opts.sourceIds) {
      const a = s.cities[sId];
      for (const tId of opts.targetIds) {
        const b = s.cities[tId];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const x1 = a.x + ux * 34;
        const y1 = a.y + uy * 34;
        const x2 = b.x - ux * 42;
        const y2 = b.y - uy * 42;
        arrows.appendChild(el('line', { x1, y1, x2, y2 }, 'attack-line'));
        const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
        const head = el('path', { d: 'M 0 0 L -9 -4.5 L -9 4.5 Z' }, 'attack-head');
        head.setAttribute('transform', `translate(${x2},${y2}) rotate(${ang})`);
        arrows.appendChild(head);
      }
    }
    svg.appendChild(arrows);
  }

  // 城池
  for (const c of Object.values(s.cities)) {
    const cls = ['city', `k-${c.kind}`];
    if (opts.selectedId === c.id) cls.push('selected');
    if (opts.targetIds.has(c.id)) cls.push('target');
    if (opts.sourceIds.has(c.id) || opts.moveTargets.has(c.id)) cls.push('source');
    const g = el('g', { transform: `translate(${c.x},${c.y})`, 'data-cid': c.id }, cls.join(' ')) as unknown as SVGGElement;
    const body = el('g', {}, 'city-body') as unknown as SVGGElement;

    const color = c.owner ? s.factions[c.owner].color : null;
    if (c.kind === 'city') cityGlyph(body, c, color);
    else if (c.kind === 'fort') fortGlyph(body, c, color);
    else if (c.kind === 'pass') passGlyph(body, c, color);
    else portGlyph(body, c, color);

    g.addEventListener('click', () => onCityClick(c.id));
    if (onCityHover) {
      g.addEventListener('pointerenter', (e) => onCityHover(c.id, e as PointerEvent));
      g.addEventListener('pointerleave', () => onCityHover(null, null));
    }
    g.appendChild(body);
    svg.appendChild(g);
  }
}

/**
 * 舆图行军演出：各路兵马沿道路涌向目标城，末了城头一圈冲击光。
 * 返回 Promise，演出结束（或动画减弱偏好）后 resolve。
 */
export function animateMarch(
  svg: SVGSVGElement,
  froms: { x: number; y: number }[],
  to: { x: number; y: number },
  color: string,
  ms = 950,
): Promise<void> {
  return new Promise((resolve) => {
    if (reducedMotion() || !froms.length) {
      resolve();
      return;
    }
    const g = el('g', { 'pointer-events': 'none' }, 'march-fx');
    froms.forEach((f, i) => {
      const d = `M ${f.x} ${f.y} L ${to.x} ${to.y}`;
      g.appendChild(el('path', { d, stroke: color }, 'march-track'));
      for (let k = 0; k < 3; k++) {
        const dot = el('circle', { r: 4 }, 'march-dot');
        dot.setAttribute('fill', color);
        dot.appendChild(
          el('animateMotion', {
            dur: `${ms / 1000}s`,
            fill: 'freeze',
            path: d,
            begin: `${(k * 0.16 + i * 0.06).toFixed(2)}s`,
          }),
        );
        g.appendChild(dot);
      }
    });
    g.appendChild(el('circle', { cx: to.x, cy: to.y, r: 26 }, 'march-impact'));
    svg.appendChild(g);
    window.setTimeout(() => {
      g.remove();
      resolve();
    }, ms + 240);
  });
}
