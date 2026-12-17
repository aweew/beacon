import { GREAT_WALL, COAST, YANGTZE, YELLOW_RIVER, HAN, WEI, HUAI, MAP_WIDTH, MAP_HEIGHT, projectGeo, smoothPath, type GeoPoint } from '../core/geography';
import { City, GameState } from '../core/types';
import { garrisonCap, isFactionLord } from '../core/engine';
import { routeTerrain } from '../core/data';
import { TERRAINS } from '../core/units';
import { fmtNum } from '../core/format';
import { reducedMotion } from './fx';
import { cityBounds, landRoutePoints, pointAlongRoute, roadPath, selectionLinkPoints } from './map-routes';
import { layoutMapCities } from './map-layout';

const renderedCities = new WeakMap<SVGSVGElement, City[]>();

/** 获取当前城池显示位置，供定位与城头反馈共用 */
export const displayedCity = (svg: SVGSVGElement, city: City): City =>
  renderedCities.get(svg)?.find(node => node.id === city.id) ?? city;

export interface MapViewOptions {
  selectedId: string | null;
  showAllRoutes?: boolean;
  targetIds: Set<string>; // 进攻模式下可点击的目标（敌/无主邻城）
  sourceIds: Set<string>; // 进攻模式下可会攻的友军城
  moveTargets: Set<string>; // 调任模式下可迁往的友军城
  workingId?: string | null; // 正在行事的城
}

const NS = 'http://www.w3.org/2000/svg';

/** 地形装饰采用半尺寸局部坐标，整体放大至统一地图画布 */
const W = MAP_WIDTH / 2;
const H = MAP_HEIGHT / 2;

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

const COMPOUND_SURNAMES = ['公孙', '皇甫', '欧阳', '司马', '诸葛', '夏侯', '尉迟', '上官'];
const surnameOf = (name: string): string => COMPOUND_SURNAMES.find(s => name.startsWith(s)) ?? name.slice(0, 1);

/** 势力主公姓氏：优先在册主公，汉室无在册君主时按刘氏处理，其余回退势力名 */
const lordSurnameOf = (s: GameState, factionId: string): string => {
  const lord = Object.values(s.generals).find(g => g.faction === factionId && !g.dead && isFactionLord(s, g));
  return surnameOf(lord?.name ?? (factionId === 'han' ? '刘' : undefined) ?? s.factions[factionId]?.name.replace(/军$/, '') ?? '');
};

/** 给 SVG 元素加首尾循环的属性动画 */
function animateAttr(parent: Element, attr: string, values: string[], dur = '2.4s'): void {
  const a = document.createElementNS(NS, 'animate');
  a.setAttribute('attributeName', attr);
  a.setAttribute('values', [...values, values[0]].join(';'));
  a.setAttribute('dur', dur);
  a.setAttribute('repeatCount', 'indefinite');
  parent.appendChild(a);
}

/** 城头军旗：旗面平直不歪，写主公姓；用路径形变做波浪飘动，不靠左右伸缩 */
function appendFlag(g: SVGGElement, poleX: number, poleBottom: number, clothTop: number, w: number, h: number, color: string, surname: string, fontSize: number): void {
  const clothW = surname.length > 1 ? w + 8 : w;
  const left = poleX + 1.3, right = left + clothW, mid = left + clothW / 2, bottom = clothTop + h;
  const wave = [
    `M ${left} ${clothTop} Q ${mid} ${clothTop} ${right} ${clothTop} L ${right} ${bottom} Q ${mid} ${bottom} ${left} ${bottom} Z`,
    `M ${left} ${clothTop} Q ${mid} ${clothTop - 2} ${right} ${clothTop - 2} L ${right} ${bottom - 2} Q ${mid} ${bottom - 2} ${left} ${bottom} Z`,
    `M ${left} ${clothTop} Q ${mid} ${clothTop + 2} ${right} ${clothTop + 2} L ${right} ${bottom + 2} Q ${mid} ${bottom + 2} ${left} ${bottom} Z`,
  ];
  g.appendChild(el('line', { x1: poleX, y1: poleBottom, x2: poleX, y2: clothTop }, 'flag-pole'));
  g.appendChild(el('circle', { cx: poleX, cy: clothTop - 0.8, r: 1.2 }, 'flag-pole'));
  const cloth = el('path', { d: wave[0], fill: color }, 'flag');
  if (!reducedMotion()) animateAttr(cloth, 'd', wave);
  g.appendChild(cloth);
  const baseY = clothTop + h / 2 + fontSize * 0.35;
  const label = txt(mid, baseY, 'flag-name', surname);
  if (!reducedMotion()) animateAttr(label, 'y', [baseY, baseY - 2, baseY + 2].map(String));
  label.setAttribute('style', `font-size:${fontSize}px`);
  g.appendChild(label);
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

/** 旧山水装饰以二倍画布铺开，地理水系与城池共享经纬投影 */
const terrainPath = (points: GeoPoint[]): string => smoothPath(points.map((p) => {
  const xy = projectGeo(p);
  return { x: xy.x / 2, y: xy.y / 2 };
}));
const COAST_D = terrainPath(COAST);
// 只呈现与三国主要战场相连的河段，上游地理数据保留供后续剧本使用
const YELLOW_RIVER_D = terrainPath(YELLOW_RIVER.filter(([lon, lat]) => (lon >= 110 && lat <= 35.6) || lon >= 114.6));
const YANGTZE_D = terrainPath(YANGTZE.filter(([lon]) => lon >= 106.5));
const HAN_RIVER_D = terrainPath(HAN);
const WEI_RIVER_D = terrainPath(WEI);

/** 港口水程：三江口沿江东下至濡须口 */
export const waterRoutePoints = (a: City, b: City): { x: number; y: number }[] => {
  const key = [a.id, b.id].sort().join('~');
  const yangtze: GeoPoint[] = [
    [115.1,30.2],[115.4,30.28],[115.7,30.4],[116,30.55],[116.3,30.75],[116.6,30.95],
    [116.9,31.15],[117.1,31.3],[117.3,31.45],[117.45,31.55],
  ];
  const routes: Record<string, GeoPoint[]> = {
    'jingkou~sanjiangkou': yangtze,
  };
  const coords = routes[key];
  if (!coords) return [a, b];
  const middle = coords.map(projectGeo);
  if (a.id !== 'jingkou') middle.reverse();
  return [a, ...middle, b];
};

/** 航线绘制与水上行军复用 */
const waterCurve = (a: City, b: City): string => smoothPath(waterRoutePoints(a, b));

/** 绢底：纸色、颗粒噪点、陈渍、四角沉暗 */
function renderTerrain(svg: SVGElement, cities: City[]): void {
  // 装饰使用半尺寸坐标，碰撞检测统一换算到地图坐标
  const decorationClear = (x: number, y: number, rx: number, ry: number): boolean => cities.every(c => {
    const b = cityBounds(c, 16);
    return x + rx < b.left || x - rx > b.right || y + ry < b.top || y - ry > b.bottom;
  });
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
  vig.appendChild(el('stop', { offset: '100%', 'stop-color': '#4a3a1e', 'stop-opacity': '0.06' }));
  defs.appendChild(grain);
  defs.appendChild(soft);
  defs.appendChild(vig);
  svg.appendChild(defs);

  // 纸面铺出 viewBox 之外，letterbox 留白也是绢底
  svg.appendChild(el('rect', { x: -900, y: -500, width: W + 1800, height: H + 1000, fill: '#f3f4e5', filter: 'url(#grain)' }));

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
  const seaPath = `${COAST_D} L ${W + 200} ${H + 200} L ${W + 200} 0 Z`;
  deco.appendChild(el('path', { d: seaPath }, 'sea-fill'));
  deco.appendChild(el('path', { d: COAST_D }, 'sea-shoal'));
  deco.appendChild(el('path', { d: COAST_D }, 'coast'));

  // 海域文字随统一投影移动，避免扩图后落入内陆
  for (const [p, name] of [ [[119.6,38.7], '勃海'], [[123.5,34.5], '黄海'], [[123.5,28], '东海'] ] as [GeoPoint, string][]) {
    const xy = projectGeo(p);
    deco.appendChild(txt(xy.x / 2, xy.y / 2, 'sea-label', name));
  }

  // ---- 河：淡水痕铺底 + 浓线勾脊 ----
  const river = (d: string): void => {
    deco.appendChild(el('path', { d }, 'river river-wide'));
    deco.appendChild(el('path', { d }, 'river river-core'));
  };
  river(YELLOW_RIVER_D);
  river(YANGTZE_D);
  river(HAN_RIVER_D);
  river(WEI_RIVER_D);
  river(terrainPath(HUAI));
  // 水系题字沿实际投影落点，不复用旧画幅装饰坐标
  const geoLabel = (p: GeoPoint, cls: string, name: string): void => {
    const xy = projectGeo(p);
    deco.appendChild(txt(xy.x / 2, xy.y / 2, cls, name));
  };
  geoLabel([114.8,35.9], 'river-label', '黄河');
  geoLabel([115.9,29.4], 'river-label', '长江');
  geoLabel([111.4,31.5], 'river-label minor', '汉水');
  geoLabel([107.8,34.7], 'river-label minor', '渭水');
  geoLabel([117.8,33.3], 'river-label minor', '淮水');

  // 分段墙线与烽燧仅为地理背景，不参与道路和攻防判定
  for (const section of GREAT_WALL) {
    const d = terrainPath(section);
    deco.appendChild(el('path', { d }, 'great-wall-base'));
    deco.appendChild(el('path', { d, transform: 'translate(0,-2.5)' }, 'great-wall-parapet'));
    deco.appendChild(el('path', { d, transform: 'translate(0,-4)' }, 'great-wall-battlement'));
    section.forEach((p, i) => {
      if (i % 2 !== 0) return;
      const xy = projectGeo(p);
      const tower = el('g', { transform: `translate(${xy.x / 2},${xy.y / 2})` }, 'wall-beacon');
      tower.appendChild(el('path', { d: 'M -5 3 L -4 -6 L -4 -9 L -2 -9 L -2 -7 L 0 -7 L 0 -9 L 2 -9 L 2 -7 L 4 -7 L 4 -9 L 6 -9 L 6 -6 L 7 3 Z' }));
      tower.appendChild(el('path', { d: 'M 7 3 L 10 0 L 9 -8 L 6 -9 M -4 -5 L 6 -5 M 0 2 L 0 -2 L 2 -2 L 2 2', fill: 'none' }, 'beacon-detail'));
      deco.appendChild(tower);
    });
  }


  // ---- 山：淡赭铺底、墨线勾峰、一侧着暗、峰内斧劈皴 ----
  const ridge = (x: number, y: number, s: number, o: number): void => {
    if (!decorationClear(x * 2, y * 2 - 16 * s, 82 * s, 40 * s)) return;
    const g = el('g', { transform: `translate(${x},${y}) scale(${s})`, opacity: String(o) }, 'mountain');
    g.appendChild(el('path', { d: 'M -30 0.5 Q 0 3.5 37 0.5' }, 'ground'));
    g.appendChild(el('path', { d: 'M -37 1 Q -29 -3 -22 -11 Q -18 -16 -12 -12 Q -6 -10 1 -22 Q 5 -27 10 -20 Q 15 -12 19 -13 Q 25 -16 30 -7 Q 34 -1 40 2 Q 3 8 -37 1 Z' }, 'peak'));
    g.appendChild(el('path', { d: 'M 2 -21 Q 1 -10 11 -4 Q 18 0 30 2 Q 9 5 -1 1 Q 5 -8 2 -21' }, 'shade'));
    g.appendChild(el('path', { d: 'M -21 -10 Q -16 -7 -15 -2 M 10 -17 Q 11 -9 18 -5 M 24 -10 Q 26 -5 31 -2' }, 'cun'));
    deco.appendChild(g);
  };
  // 山脉沿秦岭、太行与巴山方向布置，避开河道与城市
  const mountainChains: GeoPoint[][] = [
    [[96,38.6],[97.5,38.2],[99,37.8],[100.5,37.4],[102,37]],
    [[108,42],[109.5,42.1],[111,42]],
    [[118,41.5],[119,41.7],[120,42]],
    [[97,31],[98,30.2],[99,29.4],[100,28.8]],
    [[106.1,33.8],[107,33.8],[108,33.7],[109,33.7],[110,33.8]],
    [[106.5,32.2],[107.3,32.1],[108.2,32]],
    [[113.5,35.8],[113.5,36.5],[113.6,37.2],[113.7,38]],
    [[109.5,31.3],[110.2,31.3]],
    [[102,29.8],[102.1,30.5],[102.2,31.2]],
    [[110,25.8],[111,25.5],[112,25.4],[113,25.5]],
  ];
  for (const chain of mountainChains) for (const p of chain) {
    const xy = projectGeo(p);
    ridge(xy.x / 2, xy.y / 2, .85, .46);
  }

  // ---- 林：墨点树 ----
  const tree = (x: number, y: number, s: number): void => {
    if (!decorationClear(x * 2, y * 2 - 16 * s, 18 * s, 18 * s)) return;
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
  tree(432, 296, 0.8); // 陇右川原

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
  const regions: [GeoPoint, string][] = [
    [[97.4,39.1],'河西'],[[99,34.5],'西羌'],[[108.5,40.4],'河套'],
    [[121,42],'辽西'],[[101.5,26],'南中'],[[112,23.8],'岭南'],[[116.8,26.3],'闽越'],
    [[113.9,22.6],'交州'],
    [[115,37.4],'冀州'],[[119,36.9],'青州'],[[104.8,37.1],'凉州'],
    [[107.2,35.6],'雍州'],[[114.3,33.5],'豫州'],[[103.8,31.5],'益州'],
    [[111,29],'荆州'],[[118,29.8],'扬州'],[[111.8,38.6],'并州'],[[116.2,39.2],'幽州'],
  ];
  for (const [p, name] of regions) {
    const xy = projectGeo(p);
    region(xy.x / 2, xy.y / 2, name);
  }

  // 不绘制矩形地理边界；纸面延伸至视口外，陆地不以直线封口

  // ---- 角印（海上收传印） ----
  const seal = el('g', { transform: `translate(${W - 90},${H - 90}) rotate(-3)` }, 'seal');
  seal.appendChild(el('rect', { x: -27, y: -27, width: 54, height: 54, rx: 4 }, 'seal-box'));
  seal.appendChild(el('rect', { x: -21, y: -21, width: 42, height: 42, rx: 2 }, 'seal-inner'));
  seal.appendChild(txt(0, -4, 'seal-char', '烽火'));
  seal.appendChild(txt(0, 14, 'seal-char', '逐鹿'));
  deco.appendChild(seal);

  svg.appendChild(deco);

  // 纸面保持连续，不再用矩形暗角遮罩制造地理切边
}

// ---------------------------------------------------------------------------
// 城池
// ---------------------------------------------------------------------------

/** 将地名刻在城墙或码头正面，匾额与建筑共用轮廓
 * @param y 匾额顶部（建筑局部坐标）
 * @param fontSize 刻字字号
 */
const wallInscription = (g: SVGGElement, name: string, y: number, fontSize = 13): void => {
  const width = name.length * fontSize + 8;
  g.appendChild(el('rect', { x: -width / 2, y, width, height: fontSize + 4 }, 'wall-plaque'));
  const label = txt(0, y + fontSize + 0.5, 'city-name wall-name', name);
  label.setAttribute('style', `font-size:${fontSize}px`);
  g.appendChild(label);
};

/** 城池等级外观参数：小/中/大/特大逐级递进（面宽墙高、垛口、砖痕、谯楼、角台、壁柱） */
interface CityLook {
  hw: number; // 城壁半宽
  wallH: number; // 墙高
  tooth: number; // 垛口齿宽
  gap: number; // 垛口间隙
  merlonH: number; // 垛口齿高
  bricks: number[]; // 砖痕在墙面的比例位置
  cornerTower: boolean; // 角台（大城起建）
  cornerW: number;
  cornerRise: number; // 角台高出墙头
  buttresses: number[]; // 壁柱横坐标
  tower: 0 | 1 | 2; // 谯楼：0 无（墙头短旗），1 单层，2 重檐
  gateW: number;
  gateH: number;
  plaqueSize: number; // 题额字号
  flagH: number; // 旗杆高出屋脊/墙头
}

const cityLookOf = (size: number): CityLook => {
  if (size >= 5) {
    // 特大：面宽墙高冠绝，重檐谯楼、四壁柱、高三道砖痕
    return {
      hw: 31.5, wallH: 37, tooth: 4.8, gap: 3.6, merlonH: 5.8,
      bricks: [0.34, 0.62, 0.86], cornerTower: true, cornerW: 9, cornerRise: 8,
      buttresses: [-22.7, -9.5, 9.5, 22.7], tower: 2,
      gateW: 7, gateH: 10.6, plaqueSize: 13, flagH: 13,
    };
  }
  if (size === 4) {
    // 大：角台初建、双壁柱、谯楼更高
    return {
      hw: 28, wallH: 34, tooth: 4.4, gap: 3.4, merlonH: 5.4,
      bricks: [0.38, 0.7], cornerTower: true, cornerW: 8, cornerRise: 6.5,
      buttresses: [-15.4, 15.4], tower: 1,
      gateW: 6.4, gateH: 10, plaqueSize: 12.5, flagH: 17,
    };
  }
  if (size === 3) {
    // 中：规制齐整的单层谯楼
    return {
      hw: 24.5, wallH: 31, tooth: 4.2, gap: 3.2, merlonH: 5,
      bricks: [0.38, 0.7], cornerTower: false, cornerW: 0, cornerRise: 0,
      buttresses: [], tower: 1,
      gateW: 5.8, gateH: 9.4, plaqueSize: 12, flagH: 17,
    };
  }
  // 小：斗之城邑，墙低无楼，墙头只竖短旗
  return {
    hw: 17 + size * 2, wallH: 28, tooth: 3.8, gap: 2.8, merlonH: 4.6,
    bricks: [0.55], cornerTower: false, cornerW: 0, cornerRise: 0,
    buttresses: [], tower: 0,
    gateW: 4 + size * 0.6, gateH: 7.6 + size * 0.6, plaqueSize: 11, flagH: 12,
  };
};

/** 城池字形：夯土城壁、门上题额、谯楼与军旗，四等城池外观逐级变化 */
function cityGlyph(g: SVGGElement, c: City, color: string | null, surname: string): void {
  const look = cityLookOf(c.size);
  const { hw, wallH } = look;
  const top = -wallH;

  g.appendChild(el('circle', { cx: 0, cy: -(wallH * 0.5) - 6, r: hw + 16 }, 'city-ring'));
  g.appendChild(el('ellipse', { cx: 0, cy: 5, rx: hw + 10, ry: 4.4 }, 'city-shadow'));

  // 城壁以势力色淡染，无主为素纸色
  const wall = color ? mix(color, '#efe5c8', 0.3) : '#efe5c8';
  const stone = (tag: string, attrs: Record<string, string | number>): SVGElement =>
    g.appendChild(el(tag, { ...attrs, fill: wall }, 'stone'));

  // 主墙（下宽上窄的夯土收分）与垛口
  stone('path', { d: `M ${-(hw + 3)} 0 L ${-hw} ${top} L ${hw} ${top} L ${hw + 3} 0 Z` });
  stone('path', { d: crenetop(-hw, top, hw * 2, look.tooth, look.gap, look.merlonH) });

  // 砖痕（随收分内收）：小城一道，中、大城两道，特大城三道
  for (const f of look.bricks) {
    const y = top + wallH * f;
    const half = hw + 3 * (1 - f) - 0.6;
    g.appendChild(el('line', { x1: -half, y1: y, x2: half, y2: y }, 'brick'));
  }

  // 壁柱（至房）：大城两道，特大城四道
  for (const bx of look.buttresses) {
    stone('rect', { x: bx - 1.3, y: top + 1.5, width: 2.6, height: wallH - 1.5 });
  }

  // 角台：大城起建，特角台略宽略高
  if (look.cornerTower) {
    const cw = look.cornerW;
    for (const tx of [-hw + 0.5, hw - 0.5 - cw]) {
      stone('rect', { x: tx, y: top - look.cornerRise, width: cw, height: wallH + look.cornerRise + 0.5 });
      stone('path', { d: crenetop(tx, top - look.cornerRise, cw, 2, 1.2, 2.6) });
    }
  }

  // 门洞
  const gw = look.gateW;
  const gh = look.gateH;
  g.appendChild(
    el('path', { d: `M ${-gw} 0 L ${-gw} ${-(gh - gw)} A ${gw} ${gw} 0 0 1 ${gw} ${-(gh - gw)} L ${gw} 0 Z` }, 'city-gate'),
  );

  // 飞檐（半展 S、基线 y、举高 R 的庑殿顶）
  const roof = (span: number, y: number, rise: number): SVGElement =>
    g.appendChild(
      el(
        'path',
        {
          d: `M ${-span} ${y} Q ${-span * 0.49} ${y - rise * 0.375} ${-span * 0.255} ${y - rise} L ${span * 0.255} ${y - rise} Q ${span * 0.49} ${y - rise * 0.375} ${span} ${y} Z`,
        },
        'roof',
      ),
    );

  // 谯楼：小城无楼，中城小城楼，大城谯楼，特大重檐；旗杆立于正脊（无楼时墙头）
  let ridge = top;
  if (look.tower === 1) {
    const mid = c.size === 3;
    const bodyW = mid ? 11 : 13;
    const bodyH = mid ? 7.5 : 9;
    const span = mid ? 9 : 11;
    const rise = mid ? 6.5 : 8;
    const towerTop = top - (mid ? 9 : 10.5);
    stone('rect', { x: -bodyW / 2, y: towerTop, width: bodyW, height: bodyH });
    roof(span, towerTop, rise);
    g.appendChild(el('circle', { cx: 0, cy: towerTop - rise - 1.2, r: 1.1 }, 'roof'));
    ridge = towerTop - rise;
  } else if (look.tower === 2) {
    const t1 = top - 10.5;
    stone('rect', { x: -8, y: t1, width: 16, height: 8 });
    roof(13, t1, 6.5);
    stone('rect', { x: -5, y: t1 - 12, width: 10, height: 6.5 });
    roof(9.5, t1 - 12, 6.5);
    g.appendChild(el('circle', { cx: 0, cy: t1 - 19.7, r: 1.1 }, 'roof'));
    ridge = t1 - 18.5;
  }
  // 军旗（无主不竖旗）
  if (color) appendFlag(g, 0, ridge, ridge - look.flagH - 4, 18, 15, color, surname, 11);

  // 驻军条（描边木槽 + 势力色填注）
  const barW = (hw + 3) * 2;
  const cap = Math.max(1, garrisonCap(c));
  const ratio = Math.max(0, Math.min(1, c.garrison / cap));
  g.appendChild(el('rect', { x: -(hw + 3), y: 6.5, width: barW, height: 5.2, rx: 1.2 }, 'gar-bg'));
  g.appendChild(
    el('rect', { x: -(hw + 3), y: 6.5, width: Math.round(barW * ratio), height: 5.2, rx: 1.2, fill: color ?? '#8a7a5c' }, 'gar-fill'),
  );
  g.appendChild(el('rect', { x: -(hw + 3), y: 6.5, width: barW, height: 5.2, rx: 1.2 }, 'gar-frame'));

  // 题额嵌于城门上方的墙身，门洞保留在下方
  wallInscription(g, c.name, -(gh + 3 + look.plaqueSize + 4), look.plaqueSize);
}

/** 副城字形：低垣寨墙 + 鹿角枪排 + 墙头小旗，规模小于城池 */
function fortGlyph(g: SVGGElement, c: City, color: string | null, surname: string): void {
  const hw = 18;
  const wallH = 23;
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
  if (color) appendFlag(g, 0, top, top - 18, 14, 12, color, surname, 9);
  const barW = (hw + 2) * 2;
  const cap = Math.max(1, garrisonCap(c));
  const ratio = Math.max(0, Math.min(1, c.garrison / cap));
  g.appendChild(el('rect', { x: -(hw + 2), y: 5.5, width: barW, height: 4.4, rx: 1.1 }, 'gar-bg'));
  g.appendChild(el('rect', { x: -(hw + 2), y: 5.5, width: Math.round(barW * ratio), height: 4.4, rx: 1.1, fill: color ?? '#8a7a5c' }, 'gar-fill'));
  g.appendChild(el('rect', { x: -(hw + 2), y: 5.5, width: barW, height: 4.4, rx: 1.1 }, 'gar-frame'));
  wallInscription(g, c.name, -22, 11);
}

/** 关隘字形：双峰夹道、一门扼险，门上小旗 */
function passGlyph(g: SVGGElement, c: City, color: string | null, surname: string): void {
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
  stone('rect', { x: -22, y: -24, width: 44, height: 24 });
  stone('path', { d: crenetop(-22, -24, 44, 3, 2.4, 3.4) });
  // 隘门
  g.appendChild(
    el('path', { d: 'M -4 0 L -4 -4.6 A 4 4 0 0 1 4 -4.6 L 4 0 Z' }, 'city-gate'),
  );
  if (color) appendFlag(g, 0, -11.5, -25, 14, 12, color, surname, 9);
  const barW = 52;
  const cap = Math.max(1, garrisonCap(c));
  const ratio = Math.max(0, Math.min(1, c.garrison / cap));
  g.appendChild(el('rect', { x: -barW / 2, y: 5.5, width: barW, height: 4.4, rx: 1.1 }, 'gar-bg'));
  g.appendChild(el('rect', { x: -barW / 2, y: 5.5, width: Math.round(barW * ratio), height: 4.4, rx: 1.1, fill: color ?? '#8a7a5c' }, 'gar-fill'));
  g.appendChild(el('rect', { x: -barW / 2, y: 5.5, width: barW, height: 4.4, rx: 1.1 }, 'gar-frame'));
  wallInscription(g, c.name, -22, 11);
}

/** 港口字形：栈桥泊船、桅帆波纹、门上小旗 */
function portGlyph(g: SVGGElement, c: City, color: string | null, surname: string): void {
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
  if (color) appendFlag(g, -2, -24, -36, 12, 11, color, surname, 8);
  // 港外波纹
  g.appendChild(el('path', { d: 'M 12 9 q 4 -3 8 0 q 4 3 8 0' }, 'wave'));
  g.appendChild(el('path', { d: 'M 14 13 q 3.5 -2.6 7 0' }, 'wave'));
  const barW = 44;
  const cap = Math.max(1, garrisonCap(c));
  const ratio = Math.max(0, Math.min(1, c.garrison / cap));
  g.appendChild(el('rect', { x: -barW / 2, y: 15, width: barW, height: 4.4, rx: 1.1 }, 'gar-bg'));
  g.appendChild(el('rect', { x: -barW / 2, y: 15, width: Math.round(barW * ratio), height: 4.4, rx: 1.1, fill: color ?? '#8a7a5c' }, 'gar-fill'));
  g.appendChild(el('rect', { x: -barW / 2, y: 15, width: barW, height: 4.4, rx: 1.1 }, 'gar-frame'));
  wallInscription(g, c.name, -3, 11);
}

interface SelectionRouteGraphic {
  d: string;
  isWater: boolean;
  pose: { x: number; y: number; angle: number } | null;
  label?: string; // 路线地形签（山地/江河/水路……）
}

/** 选中城到每一座邻城的示意路线，端点贴城标，箭镞指向邻城 */
const selectionRouteGraphics = (s: GameState, selectedId: string | null, cities: City[]): SelectionRouteGraphic[] => {
  const selected = selectedId ? s.cities[selectedId] : undefined;
  if (!selected) return [];
  const routes: SelectionRouteGraphic[] = [];
  for (const id of selected.neighbors) {
    const other = s.cities[id];
    if (!other) continue;
    const isWater = selected.water.includes(id);
    const points = isWater ? waterRoutePoints(selected, other) : selectionLinkPoints(selected, other, cities);
    if (points.length < 2) continue;
    routes.push({
      d: isWater ? smoothPath(points) : roadPath(points),
      isWater,
      pose: pointAlongRoute(isWater ? points : points.slice(1, -1), 0.62),
      label: TERRAINS[routeTerrain(selected, other)].name,
    });
  }
  return routes;
};

export function renderMap(
  svg: SVGSVGElement,
  s: GameState,
  opts: MapViewOptions,
  onCityClick: (id: string) => void,
  onCityHover?: (id: string | null, e: PointerEvent | null) => void,
): void {
  svg.innerHTML = '';
  const terrain = el('g', { transform: 'scale(2)' });
  const cities = layoutMapCities(Object.values(s.cities));
  s = { ...s, cities: Object.fromEntries(cities.map(c => [c.id, c])) };
  renderedCities.set(svg, cities);
  renderTerrain(terrain, cities);
  svg.appendChild(terrain);

  // 仅突出所选据点的真实邻接路线，保留淡底路网供全局判断
  const routeClass = (a: string, b: string): string =>
    a === opts.selectedId || b === opts.selectedId ? ' route-active'
      : opts.showAllRoutes ? ` route-visible${opts.selectedId ? ' route-context' : ''}` : ' route-muted';

  // 每条路的实色纸底覆盖前一条路，在交叉处留出断口，避免误读为路口
  const drawn = new Set<string>();
  for (const c of Object.values(s.cities)) {
    for (const n of c.neighbors) {
      if (c.water.includes(n)) continue;
      const key = [c.id, n].sort().join('~');
      if (drawn.has(key)) continue;
      drawn.add(key);
      const o = s.cities[n];
      const d = roadPath(landRoutePoints(c, o, cities));
      svg.appendChild(el('path', { d }, 'road-casing' + routeClass(c.id, n)));
      svg.appendChild(el('path', { d }, 'road' + routeClass(c.id, n)));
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
      svg.appendChild(el('path', { d }, 'water-route-wide' + routeClass(c.id, n)));
      svg.appendChild(el('path', { d }, 'water-route' + routeClass(c.id, n)));
    }
  }

  const selectionRoutes = selectionRouteGraphics(s, opts.selectedId, cities);

  // 进攻模式：自出兵城指向目标的钳形箭头（流动虚线 + 箭镞）
  if (opts.targetIds.size > 0 && opts.sourceIds.size > 0) {
    const arrows = el('g', { 'pointer-events': 'none' }, 'arrows-layer');
    for (const sId of opts.sourceIds) {
      const a = s.cities[sId];
      for (const tId of opts.targetIds) {
        if (!a.neighbors.includes(tId)) continue;
        const b = s.cities[tId];
        const isWater = a.water.includes(b.id);
        const route = isWater ? waterRoutePoints(a, b) : landRoutePoints(a, b, cities);
        if (route.length < 2) continue;
        arrows.appendChild(el('path', { d: isWater ? waterCurve(a, b) : roadPath(route) }, 'attack-line'));
        // 箭镞停在城外，避免道路接至城门后被城身遮住
        const end = pointAlongRoute(isWater ? route : route.slice(1, -1), 0.9);
        if (!end) continue;
        const head = el('path', { d: 'M 0 0 L -9 -4.5 L -9 4.5 Z' }, 'attack-head');
        head.setAttribute('transform', `translate(${end.x},${end.y}) rotate(${end.angle})`);
        arrows.appendChild(head);
      }
    }
    svg.appendChild(arrows);
  }

  if (selectionRoutes.length) {
    const links = el('g', { 'pointer-events': 'none' }, 'route-links');
    for (const route of selectionRoutes) {
      const routeGroup = el('g', {}, route.isWater ? 'route-selection is-water' : 'route-selection');
      links.appendChild(routeGroup);
      routeGroup.appendChild(el('path', { d: route.d }, 'route-link-casing'));
      routeGroup.appendChild(el('path', { d: route.d }, 'route-link'));
      if (!route.pose) continue;
      const head = el('path', { d: 'M 0 0 L -11 -4.2 L -11 4.2 Z' }, 'route-link-head');
      head.setAttribute('transform', `translate(${route.pose.x},${route.pose.y}) rotate(${route.pose.angle})`);
      routeGroup.appendChild(head);
      if (route.label) {
        const label = el(
          'text',
          {
            x: route.pose.x + Math.sin(route.pose.angle * Math.PI / 180) * 16,
            y: route.pose.y - Math.cos(route.pose.angle * Math.PI / 180) * 16,
            'text-anchor': 'middle', 'dominant-baseline': 'central',
          },
          'route-terrain-label',
        ) as unknown as SVGTextElement;
        label.textContent = route.label;
        routeGroup.appendChild(label);
      }
    }
    svg.appendChild(links);
  }

  // 城池
  for (const c of Object.values(s.cities)) {
    const cls = ['city', `k-${c.kind}`];
    if (opts.selectedId === c.id) cls.push('selected');
    if (opts.targetIds.has(c.id)) cls.push('target');
    if (opts.sourceIds.has(c.id) || opts.moveTargets.has(c.id)) cls.push('source');
    if (opts.workingId === c.id) cls.push('working');
    const g = el('g', { transform: `translate(${c.x},${c.y})`, 'data-cid': c.id, tabindex: 0, role: 'button', 'aria-label': `${c.name}，${c.owner ? s.factions[c.owner].name : '无主'}，驻军${c.garrison}`, 'aria-pressed': String(opts.selectedId === c.id) }, cls.join(' ')) as unknown as SVGGElement;
    const body = el('g', {}, 'city-body') as unknown as SVGGElement;

    const color = c.owner ? s.factions[c.owner].color : null;
    const surname = c.owner ? lordSurnameOf(s, c.owner) : '';
    if (c.kind === 'city') cityGlyph(body, c, color, surname);
    else if (c.kind === 'fort') fortGlyph(body, c, color, surname);
    else if (c.kind === 'pass') passGlyph(body, c, color, surname);
    else portGlyph(body, c, color, surname);

    g.addEventListener('click', () => onCityClick(c.id));
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onCityClick(c.id);
      }
    });
    if (onCityHover) {
      g.addEventListener('pointerenter', (e) => onCityHover(c.id, e as PointerEvent));
      g.addEventListener('pointerleave', () => onCityHover(null, null));
    }
    g.appendChild(body);
    if (c.kind === 'city') {
      g.appendChild(txt(0, 25, 'map-troops', `${c.owner ? s.factions[c.owner].name.replace('军', '') : '无主'} · ${fmtNum(c.garrison)}`));
    }
    svg.appendChild(g);
  }
}

/**
 * 舆图行军演出：各路兵马沿道路涌向目标城，末了城头一圈冲击光。
 * 返回 Promise，演出结束（或动画减弱偏好）后 resolve。
 */
export function animateMarch(
  svg: SVGSVGElement,
  froms: City[],
  to: City,
  color: string,
  ms = 950,
): Promise<void> {
  return new Promise((resolve) => {
    if (reducedMotion() || !froms.length) {
      resolve();
      return;
    }
    const displayed = renderedCities.get(svg);
    froms = froms.map(c => displayed?.find(node => node.id === c.id) ?? c);
    to = displayed?.find(node => node.id === to.id) ?? to;
    const g = el('g', { 'pointer-events': 'none' }, 'march-fx');
    froms.forEach((f, i) => {
      const d = f.water.includes(to.id) ? waterCurve(f, to) : roadPath(landRoutePoints(f, to, renderedCities.get(svg) ?? [...froms, to]));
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
