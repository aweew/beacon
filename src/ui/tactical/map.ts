import { garrisonCap, isFactionLord } from '../../core/engine';
import { HEX_SIZE, armyAt, distance, hexKey, hexPixel, pixelToHex, reachable } from '../../core/tactical/grid';
import { armyName, armyRange, canAttack } from '../../core/tactical/combat';
import { approachHexes, enterHint, strategyTargets } from '../../core/tactical/hints';
import { FACILITIES, WEAPONS, type Army, type ArmyAction, type Command, type FacilityKind, type Ground, type Hex, type TacticalState, type Tile } from '../../core/tactical/types';
import type { City } from '../../core/types';
import { escapeHtml } from '../labels';
import { portraitSVG } from '../portrait';
import { troopIconAttrs, weaponIconPaths } from '../general-profile';
import { cityFlag } from '../art/city-flag';
import { artDefinitions, facilityArt, structureFlagLayout, structureKey, unitArt } from '../art/atlas';
import { MAP_PALETTE } from '../art/manifest';
import { shorelineArt, terrainArt } from '../art/terrain';
import { settlementMarker, settlementMarkerArt } from './markers';

export interface Viewport { x: number; y: number; w: number; h: number }
/** 地图选择态：不再有所谓「移动/攻击模式」——选中己军即进入指挥态，
 *  绿格、红圈、金圈同时铺出；more 为「更多」里选定的计略/工事，approach 为点过但打不到的敌军 */
export interface MapSelection { army: string | null; city: string | null; pending: Command | null; approach: Hex | null; more: { action: ArmyAction; facility?: FacilityKind } | null; threat: boolean }
/** 指挥态部队：己方、我军阶段、本月还能行动；溃退部队仍在指挥态，但不铺红圈 */
export const commandArmy = (s: TacticalState, selection: MapSelection): Army | undefined => {
  const a = selection.army ? s.armies[selection.army] : undefined;
  return a && a.faction === s.game.playerFaction && s.phase === 'player' && !s.game.winner && a.ap ? a : undefined;
};
export const GROUND_NAMES = { plain: '平原', forest: '森林', hill: '丘陵', mountain: '山地', water: '水域' };
/** 六角顶点，采用尖顶布局 */
const polygon = (h: Hex): string => {
  const p = hexPixel(h);
  return Array.from({ length: 6 }, (_, i) => {
    const angle = Math.PI / 180 * (60 * i - 30);
    return `${(p.x + HEX_SIZE * Math.cos(angle)).toFixed(1)},${(p.y + HEX_SIZE * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
};

/** 按第一种颜色的占比调和势力色与底色 */
const mixColor = (hexA: string, hexB: string, t: number): string => {
  const a = [1, 3, 5].map(i => parseInt(hexA.slice(i, i + 2), 16));
  const b = [1, 3, 5].map(i => parseInt(hexB.slice(i, i + 2), 16));
  return '#' + a.map((v, i) => Math.round(v * t + b[i] * (1 - t)).toString(16).padStart(2, '0')).join('');
};

const COMPOUND_SURNAMES = ['公孙', '皇甫', '欧阳', '司马', '诸葛', '夏侯', '尉迟', '上官', '太史', '淳于', '毌丘', '钟离', '成公', '北宫'];
const surnameOf = (name: string): string => COMPOUND_SURNAMES.find(s => name.startsWith(s)) ?? name.slice(0, 1);

/** 取势力主公姓氏：优先在册主公，汉室无在册君主时按刘氏处理，其余回退势力名 */
const lordSurname = (s: TacticalState, factionId: string): string => {
  const game = s.game;
  const lord = Object.values(game.generals).find(g => g.faction === factionId && !g.dead && isFactionLord(game, g));
  return surnameOf(lord?.name ?? (factionId === 'han' ? '刘' : undefined) ?? game.factions[factionId]?.name.replace(/军$/, '') ?? '');
};

/** 城镇母版与动态旗色、主公姓、城名、驻军分层；实际点击仍绑定原地格 */
const cityEntity = (c: City, color: string | null, selected: boolean, x: number, y: number, surname: string): string => {
  const width = c.kind === 'city' ? 53 + c.size * 4 : 62;
  // 仅给地图上的建筑着色，保留城墙两面的明暗差。
  const tint = color ? ` style="--city-roof:${mixColor(color, '#637f75', .55)};--city-wall:${mixColor(color, '#d1d9ca', .24)};--city-wall-shade:${mixColor(color, '#a6b09a', .24)}"` : '';
  const ratio = Math.max(0, Math.min(1, c.garrison / Math.max(1, garrisonCap(c))));
  return `<g class="city art-city${selected ? ' selected' : ''}" transform="translate(${x} ${y})">
    <ellipse class="art-city-halo" cy="8" rx="35" ry="19" fill="none" stroke="${selected ? '#375d50' : 'none'}" stroke-width="1.7"/>
    <use${tint} href="#art-${structureKey(c)}" x="${-width / 2}" y="${-width * .6}" width="${width}" height="${width}" pointer-events="none"/>
    ${color ? `<g transform="scale(${width / 80})">${cityFlag(color, surname, c.id, structureFlagLayout(c))}</g>` : ''}

    <rect x="-25" y="20" width="50" height="18" rx="2" fill="#f5f8f3" stroke="#a9b8ac" stroke-width=".65"/>
    <text class="city-name wall-name" x="0" y="33" style="font-size:12px;fill:#344c3e">${escapeHtml(c.name)}</text>
    <rect x="-25" y="38" width="50" height="2.5" fill="#cbd6cd"/><rect x="-25" y="38" width="${50 * ratio}" height="2.5" fill="${color ?? '#82937b'}"/>
  </g>`;
};

/** 城池之间的路线：两城址直接相连的直线道路；跨桥Tiles的线段标桥面 */
const routeLayer = (s: TacticalState): { land: string; bridge: string } => {
  const seen = new Set<string>();
  let land = '', bridge = '';
  for (const c of Object.values(s.game.cities)) {
    for (const id of c.neighbors) {
      const key = c.id < id ? `${c.id}~${id}` : `${id}~${c.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const a = s.cityHex[c.id], b = s.cityHex[id];
      if (!a || !b) continue;
      const pa = hexPixel(a), pb = hexPixel(b);
      land += `M${pa.x.toFixed(1)} ${pa.y.toFixed(1)}L${pb.x.toFixed(1)} ${pb.y.toFixed(1)}`;
      // 桥面：直线跨越桥格的连续子段，两端各延半步恰好盖住桥身
      const steps = Math.max(2, Math.ceil(Math.hypot(pb.x - pa.x, pb.y - pa.y) / (HEX_SIZE * .5)));
      let run: { x: number; y: number } | null = null, prev: { x: number; y: number } | null = null;
      for (let i = 0; i <= steps; i++) {
        const p = { x: pa.x + (pb.x - pa.x) * i / steps, y: pa.y + (pb.y - pa.y) * i / steps };
        if (s.tiles[hexKey(pixelToHex(p.x, p.y))]?.bridge) run ??= prev ?? p;
        else if (run) { bridge += `M${run.x.toFixed(1)} ${run.y.toFixed(1)}L${p.x.toFixed(1)} ${p.y.toFixed(1)}`; run = null; }
        prev = p;
      }
      if (run && prev) bridge += `M${run.x.toFixed(1)} ${run.y.toFixed(1)}L${prev.x.toFixed(1)} ${prev.y.toFixed(1)}`;
    }
  }
  return { land, bridge };
};

/** 海程航线：港口址直接相连的直线航路，虚线叠淡水光 */
const seaLanes = (s: TacticalState): string => {
  const seen = new Set<string>();
  let wide = '', dash = '';
  for (const c of Object.values(s.game.cities)) {
    for (const id of c.water) {
      const key = [c.id, id].sort().join('~');
      if (seen.has(key)) continue;
      seen.add(key);
      const a = s.cityHex[c.id], b = s.cityHex[id];
      if (!a || !b) continue;
      const pa = hexPixel(a), pb = hexPixel(b);
      const seg = `M${pa.x.toFixed(1)} ${pa.y.toFixed(1)}L${pb.x.toFixed(1)} ${pb.y.toFixed(1)}`;
      wide += seg;
      dash += seg;
    }
  }
  return (wide ? `<path class="tac-sea-wide" d="${wide}"/>` : '') + (dash ? `<path class="tac-sea" d="${dash}"/>` : '');
};

const GROUND_COLORS = MAP_PALETTE;

/** 远观阈值：视野宽超过该值进入简绘层——地形按类合并为单条路径、城池与部队改为简记号，
 *  同屏节点从数万降到数百，缩放平移不掉帧；近观仍逐格装饰与交互 */
export const FAR_VIEW_WIDTH = 2200;
/** 再放大一档才显示山林草木，地表与水岸继续提供通行信息 */
export const SCENERY_VIEW_WIDTH = FAR_VIEW_WIDTH * .8;

/** 远观纹理淡出区间：视野宽越过 START 后单格纹理渐次淡出，至 FULL 只剩区域底色；
 *  纹理格缩到十余像素以下即沦为满屏噪点，底色仍保有州域地理轮廓与水系 */
const FAR_TEXTURE_FADE_START = 4000;
const FAR_TEXTURE_FADE_FULL = 7600;

const routeCache = new WeakMap<TacticalState, { land: string; bridge: string; sea: string }>();
// 全国 SVG 体积较大，只保留最近一次结果，避免缩放和改选累积整图副本
const farCache = new WeakMap<TacticalState, { key: string; html: string }>();

/** 由视口反推六角行列范围，只访问可见地格；保留城旗超出格子的绘制余量 */
export const visibleMapTiles = (s: TacticalState, view: Viewport): Tile[] => {
  const visible: Tile[] = [];
  const stepX = Math.sqrt(3) * HEX_SIZE, stepY = 1.5 * HEX_SIZE;
  const minR = Math.max(0, Math.floor((view.y - 110) / stepY));
  const maxR = Math.min(s.height - 1, Math.ceil((view.y + view.h + 110) / stepY));
  for (let r = minR; r <= maxR; r++) {
    const minQ = Math.max(-Math.floor(r / 2), Math.floor((view.x - 110) / stepX - r / 2));
    const maxQ = Math.min(s.width - 1 - Math.floor(r / 2), Math.ceil((view.x + view.w + 110) / stepX - r / 2));
    for (let q = minQ; q <= maxQ; q++) {
      const tile = s.tiles[`${q},${r}`];
      if (!tile) continue;
      // 逆投影向外取整后以正投影复核，避免浮点误差漏掉边界中心点
      const p = hexPixel(tile);
      if (p.x >= view.x - 110 && p.x <= view.x + view.w + 110 && p.y >= view.y - 110 && p.y <= view.y + view.h + 110) visible.push(tile);
    }
  }
  return visible;
};

/** 远观地格轮廓：顶点取整，缩略精度足够 */
const hexOutline = (p: { x: number; y: number }): string => {
  const w = 20.8, h = 12;
  return `M${Math.round(p.x + w)} ${Math.round(p.y - h)}L${Math.round(p.x)} ${Math.round(p.y - 24)}L${Math.round(p.x - w)} ${Math.round(p.y - h)}L${Math.round(p.x - w)} ${Math.round(p.y + h)}L${Math.round(p.x)} ${Math.round(p.y + 24)}L${Math.round(p.x + w)} ${Math.round(p.y + h)}Z`;
};

/** 远观地形分两层缓存：底色层（区域底色与全部水域）与纹理层（异于区域底色的单格），
 *  同类子路径合并，地形生成后不变，整局缓存 */
interface FarTerrainLayers { base: Record<Ground, string>; variant: Record<Ground, string> }
const farTerrainCache = new WeakMap<TacticalState, FarTerrainLayers>();

const farTerrainLayers = (s: TacticalState): FarTerrainLayers => {
  let layers = farTerrainCache.get(s);
  if (!layers) {
    const baseAcc: Record<Ground, string[]> = { plain: [], forest: [], hill: [], mountain: [], water: [] };
    const variantAcc: Record<Ground, string[]> = { plain: [], forest: [], hill: [], mountain: [], water: [] };
    for (const t of Object.values(s.tiles)) {
      const outline = hexOutline(hexPixel(t));
      // 水域恒随底色层；纹理层只收陆地中异于区域底色的地格
      const base = t.ground === 'water' ? 'water' : t.base ?? t.ground;
      baseAcc[base].push(outline);
      if (t.ground !== base) variantAcc[t.ground].push(outline);
    }
    const merged = (acc: Record<Ground, string[]>): Record<Ground, string> => ({ plain: acc.plain.join(''), forest: acc.forest.join(''), hill: acc.hill.join(''), mountain: acc.mountain.join(''), water: acc.water.join('') });
    layers = { base: merged(baseAcc), variant: merged(variantAcc) };
    farTerrainCache.set(s, layers);
  }
  return layers;
};

/** 道路与航路按战局状态缓存，远近景共用 */
const farRoutes = (s: TacticalState): { land: string; bridge: string; sea: string } => {
  let r = routeCache.get(s);
  if (!r) { r = { ...routeLayer(s), sea: seaLanes(s) }; routeCache.set(s, r); }
  return r;
};

/** 远观题名消重：天下视野下一座地格仅余数像素，中原城群挤作一团，逐城铺名会叠成不可读的墨团。
 *  先为全部记号预留占位框，再按优先级贪心落名——选中实体、己军、己城必先得名，
 *  其余名字与已落名字或记号相交即跳过；稀疏州域仍可整图读名。
 *  框尺寸随 u（记号缩放）同比放大，故随渲染档一并缓存，平移零重建。 */
interface FarLabel { hex: string; x: number; y: number; text: string; kind: 'city' | 'army'; labelOffset: number }
const farLabels = (s: TacticalState, selection: MapSelection, u: number): FarLabel[] => {
  interface Cand { pri: number; hex: string; x: number; y: number; text: string; kind: 'city' | 'army'; font: number; halfWidth: number; halfHeight: number; labelOffset: number }
  const cand: Cand[] = [];
  for (const c of Object.values(s.game.cities)) {
    const h = s.cityHex[c.id];
    if (!h) continue;
    const p = hexPixel(h);
    const pri = selection.city === c.id ? 0 : c.owner === s.game.playerFaction ? 10 + (6 - c.size) : 30 + (6 - c.size);
    const marker = settlementMarker(c), padding = selection.city === c.id ? 5 : 2;
    cand.push({ pri, hex: hexKey(h), x: p.x, y: p.y, text: c.name, kind: 'city', font: 11, halfWidth: marker.width + padding, halfHeight: marker.height + padding, labelOffset: marker.height + padding + 15 });
  }
  for (const a of Object.values(s.armies)) {
    const p = hexPixel(a);
    const text = armyName(s, a);
    cand.push({ pri: selection.army === a.id ? 0 : a.faction === s.game.playerFaction ? 5 : 40, hex: hexKey(a), x: p.x, y: p.y, text, kind: 'army', font: 10, halfWidth: 11, halfHeight: 11, labelOffset: 24 });
  }
  cand.sort((a, b) => a.pri - b.pri || a.x - b.x || a.y - b.y || a.hex.localeCompare(b.hex));
  const boxes: Array<[number, number, number, number]> = [];
  const hits = (x0: number, y0: number, x1: number, y1: number): boolean => boxes.some(b => x1 > b[0] && x0 < b[2] && y1 > b[1] && y0 < b[3]);
  for (const c of cand) boxes.push([c.x - c.halfWidth * u, c.y - c.halfHeight * u, c.x + c.halfWidth * u, c.y + c.halfHeight * u]);
  const placed: FarLabel[] = [];
  for (const c of cand) {
    // 名字落在记号正下方：字面宽约每字一个 em，另加描边余量；高按字面加行距
    const half = (c.text.length * c.font * u + 6 * u) / 2;
    const y0 = c.y + (c.labelOffset - c.font) * u, y1 = c.y + (c.labelOffset + 5) * u;
    if (c.pri > 0 && hits(c.x - half - 2 * u, y0 - 2 * u, c.x + half + 2 * u, y1 + 2 * u)) continue;
    boxes.push([c.x - half, y0, c.x + half, y1]);
    placed.push({ hex: c.hex, x: c.x, y: c.y, text: c.text, kind: c.kind, labelOffset: c.labelOffset });
  }
  return placed;
};

/** 远观底图：合并地形 + 道路航路 + 城池/部队简记号；按修订、选中态与视野宽度缓存 */
const renderFarMap = (s: TacticalState, selection: MapSelection, view: Viewport): string => {
  // 记号尺寸随视野宽缩放，保持天下视野下城池与部队仍可读
  const u = Math.max(1, view.w / 1100);
  const key = `${s.revision}|${selection.city ?? ''}|${selection.army ?? ''}|${view.w}`;
  const cache = farCache.get(s);
  let result = cache?.key === key ? cache.html : undefined;
  if (!result) {
    const terrain = farTerrainLayers(s);
    result = `<rect x="${-200}" y="${-200}" width="20000" height="20000" fill="${MAP_PALETTE.plain}"/>`;
    // 单格纹理随视野拉远淡出，露出其下的区域底色；中近距离纹理层全不透明，与逐格设色一致
    const fade = Math.max(0, Math.min(1, (view.w - FAR_TEXTURE_FADE_START) / (FAR_TEXTURE_FADE_FULL - FAR_TEXTURE_FADE_START)));
    for (const ground of ['plain', 'forest', 'hill', 'mountain', 'water'] as Ground[]) {
      if (terrain.base[ground]) result += `<path d="${terrain.base[ground]}" fill="${GROUND_COLORS[ground]}"/>`;
      if (terrain.variant[ground] && fade < 1) result += `<path d="${terrain.variant[ground]}" fill="${GROUND_COLORS[ground]}"${fade > 0 ? ` opacity="${(1 - fade).toFixed(2)}"` : ''}/>`;
    }
    const routes = farRoutes(s);
    // 线宽随视野拉远收细：天下视野下一格仅余数像素，定宽 5px 的路桥会粗过地格、糊成蛛网
    const k = Math.max(.32, Math.min(1, 2600 / view.w));
    if (routes.land) result += `<path class="tac-road-casing" style="stroke-width:${Math.max(2, 5 * k).toFixed(1)}px" d="${routes.land}"/><path class="tac-road" style="stroke-width:${Math.max(1, 2 * k).toFixed(1)}px" d="${routes.land}"/>`;
    if (routes.bridge) result += `<path class="tac-bridge" style="stroke-width:${Math.max(1.6, 5.5 * k).toFixed(1)}px" d="${routes.bridge}"/>`;
    result += routes.sea;
    for (const c of Object.values(s.game.cities)) {
      const h = s.cityHex[c.id], p = hexPixel(h), color = c.owner ? s.game.factions[c.owner].color : '#8a7a5c';
      const selected = selection.city === c.id;
      const marker = settlementMarker(c);
      result += `<g data-hex="${hexKey(h)}" class="tac-far-city" transform="translate(${Math.round(p.x)} ${Math.round(p.y)}) scale(${u})"><title>${escapeHtml(c.name)} · ${marker.label}</title><rect x="${-marker.width - 4}" y="${-marker.height - 4}" width="${marker.width * 2 + 8}" height="${marker.height * 2 + 8}" fill="transparent"/>${settlementMarkerArt(marker, color, mixColor(color, MAP_PALETTE.plain, .45), selected)}</g>`;
    }
    for (const a of Object.values(s.armies)) {
      const p = hexPixel(a), color = s.game.factions[a.faction].color, selected = selection.army === a.id;
      result += `<g data-hex="${hexKey(a)}" class="tac-far-city" transform="translate(${Math.round(p.x)} ${Math.round(p.y)})"><rect x="${(-9 * u).toFixed(1)}" y="${(-9 * u).toFixed(1)}" width="${(18 * u).toFixed(1)}" height="${(18 * u).toFixed(1)}" rx="${(3 * u).toFixed(1)}" fill="${selected ? '#344f42' : '#f2f6f2'}" stroke="${selected ? '#173e30' : color}" stroke-width="${((selected ? 3.5 : 2.5) * u).toFixed(1)}"/><text class="tac-far-icon" y="${(4 * u).toFixed(1)}" style="font-size:${(10 * u).toFixed(1)}px">${WEAPONS[a.weapon].icon}</text></g>`;
    }
    // 题名统一铺在记号之上：消重后的名字才落笔，且保留 data-hex 供点选与悬停命中
    for (const l of farLabels(s, selection, u)) {
      const font = l.kind === 'city' ? 11 : 10;
      result += `<text class="tac-far-name tac-far-city" data-hex="${l.hex}" x="${Math.round(l.x)}" y="${(l.y + l.labelOffset * u).toFixed(1)}" style="font-size:${(font * u).toFixed(1)}px;stroke-width:${(3 * u).toFixed(1)}px">${escapeHtml(l.text)}</text>`;
    }
    farCache.set(s, { key, html: result });
  }
  return result;
};

/** 预选路线与悬停路线共用细虚线，落点由棋子或浅色填充标识 */
const marchLine = (path: Hex[], className: string): string => {
  const points = path.map(h => {
    const p = hexPixel(h);
    return `${p.x},${p.y}`;
  }).join(' ');
  return `<polyline class="${className}" points="${points}" stroke="#285b48" stroke-width="1.25" stroke-dasharray="4 3" fill="none" pointer-events="none"/>`;
};

/** 渲染可视区地格与实体；图形只读取状态。近观逐格绘制，远观走简绘层 */
export const renderTacticalMap = (s: TacticalState, selection: MapSelection, view: Viewport, march?: Hex[]): string => {
  if (view.w > FAR_VIEW_WIDTH) return renderFarMap(s, selection, view) + '<g class="tac-overlay"></g>';
  const selected = selection.army ? s.armies[selection.army] : undefined;
  // 指挥态三层标记同时铺开：绿格是走、红圈是打、金圈是进城；「更多」选中时只留该命令的合法格
  const cmd = commandArmy(s, selection);
  const range = cmd && !selection.more ? reachable(s, cmd) : new Map();
  const moreTargets = cmd && selection.more ? strategyTargets(s, cmd, selection.more) : new Set<string>();
  const approachList = cmd && selection.approach && !selection.more && !selection.pending ? approachHexes(s, cmd, selection.approach) : [];
  const approachSet = new Set(approachList.map(hexKey));
  const approachKey = cmd && selection.approach && !selection.more ? hexKey(selection.approach) : null;
  const armies = Object.values(s.armies);
  const enemies = armies.filter(a => a.faction !== s.game.playerFaction);
  const occupants = new Map(armies.map(a => [hexKey(a), a]));
  const facilities = new Map(Object.values(s.facilities).map(f => [hexKey(f), f]));
  // 城池字形与军旗高出地格不少，可视区判定留出更大的余量
  const visible = visibleMapTiles(s, view);
  const colors = GROUND_COLORS;
  let result = `${artDefinitions()}<rect x="${view.x - 200}" y="${view.y - 200}" width="${view.w + 400}" height="${view.h + 400}" fill="${MAP_PALETTE.plain}"/>`;
  let objects = '', scenery = '', shores = '', markings = '';
  for (const tile of visible) {
    const key = hexKey(tile), p = hexPixel(tile), occupant = occupants.get(key), f = facilities.get(key);
    // 近景用地物轮廓表达陆地类型，统一绢底避免每棵树背后一块六角贴纸
    const surface = view.w > SCENERY_VIEW_WIDTH ? colors[tile.ground] : tile.ground === 'water' ? colors.water : colors.plain;
    const moving = range.has(key) && range.get(key)?.path.length && !occupant && !approachSet.has(key);
    const attacking = !!cmd && !selection.more && !approachSet.has(key) && canAttack(s, cmd, tile, false);
    const gold = !!cmd && !selection.more && !!tile.cityId && enterHint(s, cmd, tile).ok;
    const threat = selection.threat && enemies.some(e => distance(e, tile) <= armyRange(s, e));
    result += `<g data-hex="${key}" class="tac-hex" tabindex="0" role="button" aria-label="${GROUND_NAMES[tile.ground]} ${tile.q},${tile.r}${tile.cityId ? ` ${escapeHtml(s.game.cities[tile.cityId].name)}` : ''}${occupant ? ` ${escapeHtml(armyName(s, occupant))} ${occupant.troops}人` : ''}"><polygon points="${polygon(tile)}" fill="${surface}" class="tac-ground" stroke="${selected ? '#78846a' : surface}" stroke-opacity="${selected ? .24 : 1}" stroke-width="1"/>`;
    result += '</g>';
    if (view.w <= SCENERY_VIEW_WIDTH) scenery += terrainArt(tile);
    shores += shorelineArt(s, tile);
    if (moving) markings += `<polygon class="tac-move" points="${polygon(tile)}" fill="#477a66" fill-opacity=".2" stroke="#386a58" stroke-opacity=".7" stroke-dasharray="3 3"/><text x="${p.x}" y="${p.y + 4}" class="tac-cost">${range.get(key)!.cost}</text>`;
    if (approachSet.has(key)) markings += `<polygon class="tac-approach" points="${polygon(tile)}" fill="#3a7f8c" fill-opacity=".2" stroke="#2d6470" stroke-opacity=".85" stroke-dasharray="4 3"/>`;
    if (moreTargets.has(key)) markings += `<polygon class="tac-more-target" points="${polygon(tile)}" fill="#6b5b95" fill-opacity=".18" stroke="#5b4b85" stroke-opacity=".8" stroke-width="1.6"/>`;
    if (attacking || threat) markings += `<polygon class="${attacking ? 'tac-attack' : 'tac-threat'}" points="${polygon(tile)}" fill="#b24634" fill-opacity=".17" stroke="#a13f30" stroke-dasharray="${attacking ? '0' : '5 4'}"/>`;
    if (gold) markings += `<polygon class="tac-gold" points="${polygon(tile)}" fill="#d9a441" fill-opacity=".14" stroke="#b8862d" stroke-width="2.6"/>`;
    if (approachKey === key) markings += `<polygon class="tac-approach-mark" points="${polygon(tile)}" fill="none" stroke="#7d7d6d" stroke-width="2.4" stroke-dasharray="2 3"/>`;
    let entity = '';
    if (s.fires[key]) entity += `<g class="art-fire" transform="translate(${p.x} ${p.y})" pointer-events="none"><path d="M-8 10Q-15 0-4-13Q-6-3 1-5Q8-14 8-19Q23 3 11 13Z" fill="#b95b36"/><path d="M-2 10Q-5 3 2-5Q12 7 4 13Z" fill="#edbc77"/><text x="0" y="27" text-anchor="middle" font-size="9" fill="#8c3e2b">火</text></g>`;
    if (f) entity += `${facilityArt(f.kind, p.x, p.y, s.game.factions[f.faction].color)}<text x="${p.x}" y="${p.y + 25}" class="tac-small">${FACILITIES[f.kind].name} ${f.progress}/${FACILITIES[f.kind].steps} · ${f.hp}</text>`;
    if (tile.cityId) {
      const c = s.game.cities[tile.cityId];
      entity += cityEntity(c, c.owner ? s.game.factions[c.owner].color : null, selection.city === c.id, p.x, p.y, c.owner ? lordSurname(s, c.owner) : '');
    }
    if (occupant) {
      const color = s.game.factions[occupant.faction].color, isSel = occupant.id === selection.army, ours = occupant.faction === s.game.playerFaction;
      const general = s.game.generals[occupant.officers[0]];
      const surname = surnameOf(general.name);
      // 姓名与行动印共用首行，长姓名仅压缩横向间距，保持行高一致。
      const nameWidth = Math.min(general.name.length * 6.6, ours ? 14.3 : 21);
      const energy = Math.max(0, Math.min(100, occupant.energy));
      const action = occupant.ap ? '未行动' : '已行动';
      const status = ours ? ` · ${action} · 移动力 ${occupant.mp}` : '';
      // 上方为军阵与将旗，下方军牌保留完整兵数。行动印只对己方显示。
      entity += `<g class="tac-army${ours && !occupant.ap ? ' tac-spent' : ''}" data-army="${occupant.id}" data-general="${general.id}" transform="translate(${p.x} ${p.y})" text-anchor="middle" font-weight="400">
        <title>${ours ? '我军' : '敌军'} · ${escapeHtml(general.name)} · ${WEAPONS[occupant.weapon].name} · ${occupant.troops}人 · 气力 ${energy} · 士气 ${occupant.morale}${occupant.morale <= 0 ? ' · 溃退' : ''}${status}</title>
        <rect class="tac-army-token" x="-20" y="-18" width="40" height="35" fill="none" stroke="none" stroke-width="0"/>
        <ellipse cx="-1" cy="-2.3" rx="10" ry="2" fill="#435341" opacity=".16"/>
        ${unitArt(occupant.weapon, occupant.troops, color)}
        <g class="tac-army-banner">
          <path d="M8.4-1.8V-16.6" stroke="#715637" stroke-width=".8"/>
          <path d="M8.4-18.5 7.5-16.6 8.4-15.9 9.3-16.6Z" fill="#866337"/>
          <path d="M8.8-15.9C12-17.7 16-14.5 19.5-16.4Q18.3-10.4 19.5-4C16-2.1 12-5.3 8.8-3.5Z" fill="${color}"/>
          <path d="M8.8-15.2C12-17 16-13.8 19.4-15.7M8.8-4.2C12-6 16-2.8 19.4-4.7" fill="none" stroke="#f3dba4" stroke-width=".4"/>
          <path d="M8.8-15.9Q10-16.5 11.5-16.4V-4Q10-4.1 8.8-3.5Z" fill="#fff" opacity=".13"/>
          <text x="13.8" y="-9.9" dominant-baseline="central" font-family="Kaiti SC, STKaiti, serif" font-size="${surname.length > 1 ? 5.2 : 7.6}" fill="#fffae7">${surname.length > 1
            ? `<tspan x="13.8" y="-12.6">${escapeHtml(surname[0])}</tspan><tspan x="13.8" y="-7.2">${escapeHtml(surname[1])}</tspan>`
            : escapeHtml(surname)}</text>
        </g>
        <path d="M-17-1.7H17L19.5-.2V15L17 16.5H-17L-19.5 15V-.2Z" fill="${isSel ? '#e1efde' : '#faf6e8'}" stroke="${isSel ? '#527b60' : '#bdba9e'}" stroke-width=".65"/>
        <svg class="tac-army-portrait" x="-18.4" y="-.8" width="14.5" height="14.5" viewBox="0 0 120 120" aria-hidden="true">${portraitSVG(general)}</svg>
        <text class="tac-army-name" x="-3" y="2.9" dominant-baseline="central" text-anchor="start" font-size="6.6" textLength="${nameWidth}" lengthAdjust="spacingAndGlyphs" fill="#293b30">${escapeHtml(general.name)}</text>
        ${ours ? `<g class="tac-army-action-seal" aria-label="${action}" transform="translate(${nameWidth - 2.2} 2.9)">
          <rect x="0" y="-3.2" width="6.4" height="6.4" rx=".7" fill="${occupant.ap ? '#197044' : '#646968'}"/>
          <text x="3.2" y="0" dominant-baseline="central" font-size="5.5" fill="#fffdf0">${occupant.ap ? '未' : '完'}</text>
        </g>` : ''}
        <svg class="tac-army-weapon" x="-3" y="7.4" width="6.4" height="6.4" viewBox="0 0 24 24" ${troopIconAttrs(occupant.weapon)} color="#64795d" role="img" aria-label="${WEAPONS[occupant.weapon].name}">${weaponIconPaths(occupant.weapon)}</svg>
        <text class="tac-army-troops" x="4" y="10.6" dominant-baseline="central" text-anchor="start" font-size="5.8" fill="#2d4336" style="font-variant-numeric:tabular-nums">${occupant.troops}</text>
        <g class="tac-army-energy" role="meter" aria-label="气力" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${energy}">
          <rect x="-16" y="14.6" width="32" height="1.5" fill="#d2dfdc"/>
          <rect x="-16" y="14.6" width="${32 * energy / 100}" height="1.5" fill="#398eaa"/>
        </g>
      </g>`;
    }
    if (entity) objects += `<g data-hex="${key}" class="tac-entity" pointer-events="none">${entity}</g>`;
  }
  // 道路层垫在地格之上、实体之下：先浅描边，桥梁压上桥面，最后深色路面保持连贯；
  // 海程航路最后叠上，与沿海岸的陆路栈道区分
  result += `<g class="art-scenery" pointer-events="none">${scenery}${shores}</g><g class="art-ranges" pointer-events="none">${markings}</g>`;
  const routes = farRoutes(s);
  result += '<g pointer-events="none">';
  if (routes.land) result += `<path class="tac-road-casing" d="${routes.land}"/>`;
  if (routes.bridge) result += `<path class="tac-bridge" d="${routes.bridge}"/>`;
  if (routes.land) result += `<path class="tac-road" d="${routes.land}"/>`;
  result += routes.sea + '</g>';
  if (march) result += marchLine(march, 'tac-march-route');
  result += objects;
  return result + '<g class="tac-overlay"></g>';
};

/** 悬停路线与待确认军令的覆盖层：独立于地格层，鼠标移动只重绘这一小段 */
export const renderTacticalOverlay = (s: TacticalState, selection: MapSelection, hoverKey?: string | null): string => {
  const cmd = commandArmy(s, selection);
  const range = cmd && !selection.more && !selection.pending ? reachable(s, cmd) : new Map();
  let result = '';
  // 悬停预览：选中部队时直接画出光标所在地格的路线与目标框，不必先点击
  const pendingKey = selection.pending?.type === 'army' && selection.pending.at ? hexKey(selection.pending.at) : null;
  if (cmd && hoverKey && hoverKey !== pendingKey && range.size) {
    const [hq, hr] = hoverKey.split(',').map(Number);
    const route = range.get(hoverKey);
    if (route?.path.length && !armyAt(s, { q: hq, r: hr })) {
      result += marchLine([cmd, ...route.path], 'tac-hover-route');
      result += `<polygon class="tac-hover-target" points="${polygon({ q: hq, r: hr })}" fill="#386a58" fill-opacity=".16" pointer-events="none"/>`;
    }
  }
  if (selection.pending?.type === 'army' && selection.pending.at && selection.pending.action !== 'move') {
    result += `<polygon points="${polygon(selection.pending.at)}" fill="none" stroke="#173e30" stroke-width="1.5" pointer-events="none"/>`;
  }
  return result;
};
