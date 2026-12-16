import { garrisonCap } from '../../core/engine';
import { HEX_SIZE, armyAt, distance, facilityAt, hexKey, hexPixel, pixelToHex, reachable } from '../../core/tactical/grid';
import { armyName, canAttack } from '../../core/tactical/combat';
import { FACILITIES, WEAPONS, type ArmyAction, type Command, type Ground, type Hex, type TacticalState } from '../../core/tactical/types';
import type { City } from '../../core/types';
import { escapeHtml } from '../labels';
import { portraitSVG } from '../portrait';

export interface Viewport { x: number; y: number; w: number; h: number }
export interface MapSelection { army: string | null; city: string | null; action: ArmyAction; pending: Command | null; threat: boolean }
export const GROUND_NAMES = { plain: '平原', forest: '森林', hill: '丘陵', mountain: '山地', water: '水域' };
/** 六角顶点，采用尖顶布局 */
const polygon = (h: Hex): string => {
  const p = hexPixel(h);
  return Array.from({ length: 6 }, (_, i) => {
    const angle = Math.PI / 180 * (60 * i - 30);
    return `${(p.x + HEX_SIZE * Math.cos(angle)).toFixed(1)},${(p.y + HEX_SIZE * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
};

// ---------------------------------------------------------------------------
// 城池字形：与旧版舆图同一套外观——夯土城壁、垛口、砖痕、谯楼、军旗、驻军条与门上题额
// ---------------------------------------------------------------------------

/** 势力色与纸色调和（t 为势力色占比），用于城壁淡染 */
const mixColor = (hexA: string, hexB: string, t: number): string => {
  const a = [1, 3, 5].map((i) => parseInt(hexA.slice(i, i + 2), 16));
  const b = [1, 3, 5].map((i) => parseInt(hexB.slice(i, i + 2), 16));
  return '#' + a.map((v, i) => Math.round(v * t + b[i] * (1 - t)).toString(16).padStart(2, '0')).join('');
};

/** 城头垛口：自 x0 起、宽 width 的齿形路径 */
const crenetop = (x0: number, top: number, width: number, tooth: number, gap: number, h: number): string => {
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
};

/** 城池等级外观参数：小/中/大/特大逐级递进，与旧版一致 */
interface CityLook {
  hw: number; wallH: number; tooth: number; gap: number; merlonH: number;
  bricks: number[]; cornerTower: boolean; cornerW: number; cornerRise: number;
  buttresses: number[]; tower: 0 | 1 | 2; gateW: number; gateH: number;
  plaqueSize: number; flagH: number;
}
const cityLookOf = (size: number): CityLook => {
  if (size >= 5) return { hw: 31.5, wallH: 37, tooth: 4.8, gap: 3.6, merlonH: 5.8, bricks: [0.34, 0.62, 0.86], cornerTower: true, cornerW: 9, cornerRise: 8, buttresses: [-22.7, -9.5, 9.5, 22.7], tower: 2, gateW: 7, gateH: 10.6, plaqueSize: 13, flagH: 13 };
  if (size === 4) return { hw: 28, wallH: 34, tooth: 4.4, gap: 3.4, merlonH: 5.4, bricks: [0.38, 0.7], cornerTower: true, cornerW: 8, cornerRise: 6.5, buttresses: [-15.4, 15.4], tower: 1, gateW: 6.4, gateH: 10, plaqueSize: 12.5, flagH: 17 };
  if (size === 3) return { hw: 24.5, wallH: 31, tooth: 4.2, gap: 3.2, merlonH: 5, bricks: [0.38, 0.7], cornerTower: false, cornerW: 0, cornerRise: 0, buttresses: [], tower: 1, gateW: 5.8, gateH: 9.4, plaqueSize: 12, flagH: 17 };
  return { hw: 17 + size * 2, wallH: 28, tooth: 3.8, gap: 2.8, merlonH: 4.6, bricks: [0.55], cornerTower: false, cornerW: 0, cornerRise: 0, buttresses: [], tower: 0, gateW: 4 + size * 0.6, gateH: 7.6 + size * 0.6, plaqueSize: 11, flagH: 12 };
};

/** 题额：城门上方墙身嵌牌刻名 */
const wallPlaque = (name: string, y: number, fontSize: number): string => {
  const width = name.length * fontSize + 8;
  return `<rect class="wall-plaque" x="${-width / 2}" y="${y}" width="${width}" height="${fontSize + 4}"/><text class="city-name wall-name" x="0" y="${y + fontSize + 0.5}" style="font-size:${fontSize}px">${escapeHtml(name)}</text>`;
};

/** 驻军条：描边木槽 + 势力色填注 */
const garrisonBar = (c: City, color: string | null, y: number, barW: number, barH = 5.2): string => {
  const cap = Math.max(1, garrisonCap(c));
  const ratio = Math.max(0, Math.min(1, c.garrison / cap));
  return `<rect class="gar-bg" x="${-barW / 2}" y="${y}" width="${barW}" height="${barH}" rx="1.2"/><rect class="gar-fill" x="${-barW / 2}" y="${y}" width="${Math.round(barW * ratio)}" height="${barH}" rx="1.2" fill="${color ?? '#8a7a5c'}"/><rect class="gar-frame" x="${-barW / 2}" y="${y}" width="${barW}" height="${barH}" rx="1.2"/>`;
};

/** 飞檐（半展 S、基线 y、举高 rise 的庑殿顶） */
const roof = (span: number, y: number, rise: number): string =>
  `<path class="roof" d="M ${-span} ${y} Q ${-span * 0.49} ${y - rise * 0.375} ${-span * 0.255} ${y - rise} L ${span * 0.255} ${y - rise} Q ${span * 0.49} ${y - rise * 0.375} ${span} ${y} Z"/>`;

/** 军旗（无主不竖旗） */
const cityFlag = (color: string, ridge: number, flagH: number): string => {
  const poleTop = ridge - flagH;
  return `<line class="flag-pole" x1="0" y1="${ridge}" x2="0" y2="${poleTop}"/><circle class="flag-pole" cx="0" cy="${poleTop - 0.8}" r="1.2"/><path class="flag" d="M 1.3 ${poleTop} C 7.5 ${poleTop + 0.8}, 13 ${poleTop + 2.8}, 17.5 ${poleTop + 4.8} C 13 ${poleTop + 6.8}, 7.5 ${poleTop + 8.6}, 1.3 ${poleTop + 9.4} Z" fill="${color}"/>`;
};

/** 城池字形：四等城池外观逐级变化，与旧版 cityGlyph 同构 */
const cityGlyphMarkup = (c: City, color: string | null): string => {
  const look = cityLookOf(c.size);
  const { hw, wallH } = look;
  const top = -wallH;
  const wall = color ? mixColor(color, '#efe5c8', 0.3) : '#efe5c8';
  const stone = (tag: string, attrs: string): string => `<${tag} ${attrs} fill="${wall}" class="stone"/>`;
  let out = `<circle class="city-ring" cx="0" cy="${-(wallH * 0.5) - 6}" r="${hw + 16}"/><ellipse class="city-shadow" cx="0" cy="5" rx="${hw + 10}" ry="4.4"/>`;
  out += stone('path', `d="M ${-(hw + 3)} 0 L ${-hw} ${top} L ${hw} ${top} L ${hw + 3} 0 Z"`);
  out += stone('path', `d="${crenetop(-hw, top, hw * 2, look.tooth, look.gap, look.merlonH)}"`);
  for (const f of look.bricks) {
    const y = top + wallH * f, half = hw + 3 * (1 - f) - 0.6;
    out += `<line class="brick" x1="${-half}" y1="${y}" x2="${half}" y2="${y}"/>`;
  }
  for (const bx of look.buttresses) out += stone('rect', `x="${bx - 1.3}" y="${top + 1.5}" width="2.6" height="${wallH - 1.5}"`);
  if (look.cornerTower) {
    const cw = look.cornerW;
    for (const tx of [-hw + 0.5, hw - 0.5 - cw]) {
      out += stone('rect', `x="${tx}" y="${top - look.cornerRise}" width="${cw}" height="${wallH + look.cornerRise + 0.5}"`);
      out += stone('path', `d="${crenetop(tx, top - look.cornerRise, cw, 2, 1.2, 2.6)}"`);
    }
  }
  const gw = look.gateW, gh = look.gateH;
  out += `<path class="city-gate" d="M ${-gw} 0 L ${-gw} ${-(gh - gw)} A ${gw} ${gw} 0 0 1 ${gw} ${-(gh - gw)} L ${gw} 0 Z"/>`;
  let ridge = top;
  if (look.tower === 1) {
    const mid = c.size === 3;
    const bodyW = mid ? 11 : 13, bodyH = mid ? 7.5 : 9, span = mid ? 9 : 11, rise = mid ? 6.5 : 8;
    const towerTop = top - (mid ? 9 : 10.5);
    out += stone('rect', `x="${-bodyW / 2}" y="${towerTop}" width="${bodyW}" height="${bodyH}"`);
    out += roof(span, towerTop, rise);
    out += `<circle class="roof" cx="0" cy="${towerTop - rise - 1.2}" r="1.1"/>`;
    ridge = towerTop - rise;
  } else if (look.tower === 2) {
    const t1 = top - 10.5;
    out += stone('rect', `x="-8" y="${t1}" width="16" height="8"`);
    out += roof(13, t1, 6.5);
    out += stone('rect', `x="-5" y="${t1 - 12}" width="10" height="6.5"`);
    out += roof(9.5, t1 - 12, 6.5);
    out += `<circle class="roof" cx="0" cy="${t1 - 19.7}" r="1.1"/>`;
    ridge = t1 - 18.5;
  }
  if (color) out += cityFlag(color, ridge, look.flagH);
  out += garrisonBar(c, color, 6.5, (hw + 3) * 2);
  out += wallPlaque(c.name, -(gh + 3 + look.plaqueSize + 4), look.plaqueSize);
  return out;
};

/** 副城字形：低垣寨墙 + 鹿角枪排 + 望楼小旗 */
const fortGlyphMarkup = (c: City, color: string | null): string => {
  const hw = 18, wallH = 23, top = -wallH;
  const wall = color ? mixColor(color, '#efe5c8', 0.3) : '#efe5c8';
  const stone = (tag: string, attrs: string): string => `<${tag} ${attrs} fill="${wall}" class="stone"/>`;
  let out = `<circle class="city-ring" cx="0" cy="-8" r="${hw + 13}"/><ellipse class="city-shadow" cx="0" cy="4" rx="${hw + 8}" ry="3.6"/>`;
  out += stone('path', `d="M ${-(hw + 2)} 0 L ${-hw} ${top} L ${hw} ${top} L ${hw + 2} 0 Z"`);
  out += stone('path', `d="${crenetop(-hw, top, hw * 2, 3.2, 2.6, 4)}"`);
  out += `<path class="city-gate" d="M -3.4 0 L -3.4 -4.4 A 3.4 3.4 0 0 1 3.4 -4.4 L 3.4 0 Z"/>`;
  for (const px of [-10.5, -5.5, 5.5, 10.5]) {
    out += `<line class="piling" x1="${px}" y1="${top - 0.5}" x2="${px + 1.6}" y2="${top - 6.5}"/><line class="piling" x1="${px + 3}" y1="${top - 0.5}" x2="${px + 1.4}" y2="${top - 6.5}"/>`;
  }
  if (color) out += `<line class="flag-pole" x1="0" y1="${top - 4}" x2="0" y2="${top - 14}"/><path class="flag" d="M 1 ${top - 13.6} C 5 ${top - 13}, 9 ${top - 11.6}, 12 ${top - 10.2} C 9 ${top - 8.8}, 5 ${top - 7.6}, 1 ${top - 7} Z" fill="${color}"/>`;
  out += garrisonBar(c, color, 5.5, (hw + 2) * 2, 4.4);
  out += wallPlaque(c.name, -22, 11);
  return out;
};

/** 关隘字形：双峰夹道、一门扼险，门上小旗 */
const passGlyphMarkup = (c: City, color: string | null): string => {
  const wall = color ? mixColor(color, '#efe5c8', 0.3) : '#efe5c8';
  const stone = (tag: string, attrs: string): string => `<${tag} ${attrs} fill="${wall}" class="stone"/>`;
  let out = `<circle class="city-ring" cx="0" cy="-12" r="34"/><ellipse class="city-shadow" cx="0" cy="3" rx="30" ry="3.8"/>`;
  out += `<path class="pass-peak" d="M -32 1 L -19 -27 L -7 1 Z"/><path class="pass-shade" d="M -19 -27 L -7 1 L -13 1 Z"/><path class="pass-peak" d="M 7 1 L 19 -27 L 32 1 Z"/><path class="pass-shade" d="M 19 -27 L 32 1 L 25.5 1 Z"/>`;
  out += stone('rect', `x="-22" y="-24" width="44" height="24"`);
  out += stone('path', `d="${crenetop(-22, -24, 44, 3, 2.4, 3.4)}"`);
  out += `<path class="city-gate" d="M -4 0 L -4 -4.6 A 4 4 0 0 1 4 -4.6 L 4 0 Z"/>`;
  if (color) out += `<line class="flag-pole" x1="0" y1="-11.5" x2="0" y2="-21"/><path class="flag" d="M 1 ${-20.6} C 5 ${-20}, 9 ${-18.6}, 12 ${-17.2} C 9 ${-15.8}, 5 ${-14.6}, 1 ${-14} Z" fill="${color}"/>`;
  out += garrisonBar(c, color, 5.5, 52, 4.4);
  out += wallPlaque(c.name, -22, 11);
  return out;
};

/** 港口字形：栈桥泊船、桅帆波纹、门上小旗 */
const portGlyphMarkup = (c: City, color: string | null): string => {
  let out = `<circle class="city-ring" cx="0" cy="-10" r="28"/><ellipse class="city-shadow" cx="0" cy="8" rx="24" ry="3.4"/>`;
  out += `<rect class="dock" x="-22" y="-2" width="30" height="4" rx="1"/>`;
  for (const px of [-19, -10, -1, 6]) out += `<line class="piling" x1="${px}" y1="2" x2="${px}" y2="8"/>`;
  out += `<path class="hull" d="M -14 6 Q -12 11 0 11 Q 12 11 14 6 L 10 6 Q 0 9 -10 6 Z"/><line class="flag-pole" x1="-2" y1="5" x2="-2" y2="-24"/><path class="sail" d="M -1 -23 Q 9 -18 10 -6 Q 4 -9 -1 -8 Z"/>`;
  if (color) out += `<line class="flag-pole" x1="-2" y1="-24" x2="-2" y2="-27"/><path class="flag" d="M -1 ${-26.6} C 2.6 ${-26.2}, 6 ${-25.2}, 8.6 ${-24.2} C 6 ${-23.2}, 2.6 ${-22.2}, -1 ${-21.8} Z" fill="${color}"/>`;
  out += `<path class="wave" d="M 12 9 q 4 -3 8 0 q 4 3 8 0"/><path class="wave" d="M 14 13 q 3.5 -2.6 7 0"/>`;
  out += garrisonBar(c, color, 15, 44, 4.4);
  out += wallPlaque(c.name, -3, 11);
  return out;
};

/** 据点实体：按类型取旧版字形，锚点落在地格中心略下方 */
const cityEntity = (c: City, color: string | null, selected: boolean, x: number, y: number): string => {
  const glyph = c.kind === 'city' ? cityGlyphMarkup(c, color)
    : c.kind === 'fort' ? fortGlyphMarkup(c, color)
    : c.kind === 'pass' ? passGlyphMarkup(c, color)
    : portGlyphMarkup(c, color);
  return `<g class="city${selected ? ' selected' : ''}" transform="translate(${x.toFixed(1)} ${(y + 8).toFixed(1)})">${glyph}</g>`;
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

const GROUND_COLORS: Record<Ground, string> = { plain: '#dedfc8', forest: '#b2c5a6', hill: '#c7c3a0', mountain: '#a9ae9c', water: '#99bec7' };

/** 远观阈值：视野宽超过该值进入简绘层——地形按类合并为单条路径、城池与部队改为简记号，
 *  同屏节点从数万降到数百，缩放平移不掉帧；近观仍逐格装饰与交互 */
export const FAR_VIEW_WIDTH = 2200;

/** 远观纹理淡出区间：视野宽越过 START 后单格纹理渐次淡出，至 FULL 只剩区域底色；
 *  纹理格缩到十余像素以下即沦为满屏噪点，底色仍保有州域地理轮廓与水系 */
const FAR_TEXTURE_FADE_START = 4000;
const FAR_TEXTURE_FADE_FULL = 7600;

const routeCache = new WeakMap<TacticalState, { land: string; bridge: string; sea: string }>();
const farCache = new WeakMap<TacticalState, Map<string, string>>();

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

/** 远观道路与航路整局缓存 */
const farRoutes = (s: TacticalState): { land: string; bridge: string; sea: string } => {
  let r = routeCache.get(s);
  if (!r) { r = { ...routeLayer(s), sea: seaLanes(s) }; routeCache.set(s, r); }
  return r;
};

/** 远观题名消重：天下视野下一座地格仅余数像素，中原城群挤作一团，逐城铺名会叠成不可读的墨团。
 *  先为全部记号预留占位框，再按优先级贪心落名——选中实体、己军、己城必先得名，
 *  其余名字与已落名字或记号相交即跳过；稀疏州域仍可整图读名。
 *  框尺寸随 u（记号缩放）同比放大，故随渲染档一并缓存，平移零重建。 */
interface FarLabel { hex: string; x: number; y: number; text: string; kind: 'city' | 'army' }
const farLabels = (s: TacticalState, selection: MapSelection, u: number): FarLabel[] => {
  interface Cand { pri: number; hex: string; x: number; y: number; text: string; kind: 'city' | 'army'; font: number }
  const cand: Cand[] = [];
  for (const c of Object.values(s.game.cities)) {
    const h = s.cityHex[c.id];
    if (!h) continue;
    const p = hexPixel(h);
    const pri = selection.city === c.id ? 0 : c.owner === s.game.playerFaction ? 10 + (6 - c.size) : 30 + (6 - c.size);
    cand.push({ pri, hex: hexKey(h), x: p.x, y: p.y, text: c.name, kind: 'city', font: 11 });
  }
  for (const a of Object.values(s.armies)) {
    const p = hexPixel(a);
    const text = armyName(s, a);
    cand.push({ pri: selection.army === a.id ? 0 : a.faction === s.game.playerFaction ? 5 : 40, hex: hexKey(a), x: p.x, y: p.y, text, kind: 'army', font: 10 });
  }
  cand.sort((a, b) => a.pri - b.pri || a.x - b.x || a.y - b.y || a.hex.localeCompare(b.hex));
  const boxes: Array<[number, number, number, number]> = [];
  const hits = (x0: number, y0: number, x1: number, y1: number): boolean => boxes.some(b => x1 > b[0] && x0 < b[2] && y1 > b[1] && y0 < b[3]);
  for (const c of cand) boxes.push([c.x - 9 * u, c.y - 9 * u, c.x + 9 * u, c.y + 9 * u]); // 记号占位：城圈与军符均约 18u 见方
  const placed: FarLabel[] = [];
  for (const c of cand) {
    // 名字落在记号正下方：字面宽约每字一个 em，另加描边余量；高按字面加行距
    const half = (c.text.length * c.font * u + 6 * u) / 2;
    const y0 = c.y + (c.kind === 'city' ? 13 : 16) * u, y1 = y0 + (c.font + 6) * u;
    if (c.pri > 0 && hits(c.x - half - 2 * u, y0 - 2 * u, c.x + half + 2 * u, y1 + 2 * u)) continue;
    boxes.push([c.x - half, y0, c.x + half, y1]);
    placed.push({ hex: c.hex, x: c.x, y: c.y, text: c.text, kind: c.kind });
  }
  return placed;
};

/** 远观底图：合并地形 + 道路航路 + 城池/部队简记号；按选中态与视野档缓存，平移零重建 */
const renderFarMap = (s: TacticalState, selection: MapSelection, view: Viewport): string => {
  // 记号尺寸随视野宽缩放，保持天下视野下城池与部队仍可读
  const u = Math.max(1, view.w / 1100);
  const key = `${selection.city ?? ''}|${selection.army ?? ''}|${Math.round(view.w / 240)}`;
  let cache = farCache.get(s);
  if (!cache) { cache = new Map(); farCache.set(s, cache); }
  let result = cache.get(key);
  if (!result) {
    const terrain = farTerrainLayers(s);
    result = `<rect x="${-200}" y="${-200}" width="20000" height="20000" fill="#e9e7d8"/>`;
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
      result += `<g data-hex="${hexKey(h)}" class="tac-far-city" transform="translate(${Math.round(p.x)} ${Math.round(p.y)})"><circle r="${(9 * u).toFixed(1)}" fill="${selected ? '#344f42' : mixColor(color, '#efe5c8', .45)}" stroke="${selected ? '#173e30' : color}" stroke-width="${((selected ? 3.5 : 2) * u).toFixed(1)}"/></g>`;
    }
    for (const a of Object.values(s.armies)) {
      const p = hexPixel(a), color = s.game.factions[a.faction].color, selected = selection.army === a.id;
      result += `<g data-hex="${hexKey(a)}" class="tac-far-city" transform="translate(${Math.round(p.x)} ${Math.round(p.y)})"><rect x="${(-9 * u).toFixed(1)}" y="${(-9 * u).toFixed(1)}" width="${(18 * u).toFixed(1)}" height="${(18 * u).toFixed(1)}" rx="${(3 * u).toFixed(1)}" fill="${selected ? '#344f42' : '#f3eedb'}" stroke="${selected ? '#173e30' : color}" stroke-width="${((selected ? 3.5 : 2.5) * u).toFixed(1)}"/><text class="tac-far-icon" y="${(4 * u).toFixed(1)}" style="font-size:${(10 * u).toFixed(1)}px">${WEAPONS[a.weapon].icon}</text></g>`;
    }
    // 题名统一铺在记号之上：消重后的名字才落笔，且保留 data-hex 供点选与悬停命中
    for (const l of farLabels(s, selection, u)) {
      const font = l.kind === 'city' ? 11 : 10;
      result += `<text class="tac-far-name tac-far-city" data-hex="${l.hex}" x="${Math.round(l.x)}" y="${(l.y + (l.kind === 'city' ? 22 : 24) * u).toFixed(1)}" style="font-size:${(font * u).toFixed(1)}px;stroke-width:${(3 * u).toFixed(1)}px">${escapeHtml(l.text)}</text>`;
    }
    cache.set(key, result);
  }
  return result;
};

/** 渲染可视区地格与实体；图形只读取状态。近观逐格绘制，远观走简绘层 */
export const renderTacticalMap = (s: TacticalState, selection: MapSelection, view: Viewport): string => {
  if (view.w > FAR_VIEW_WIDTH) return renderFarMap(s, selection, view) + '<g class="tac-overlay"></g>';
  const army = selection.army ? s.armies[selection.army] : undefined;
  const mine = army?.faction === s.game.playerFaction && s.phase === 'player';
  const range = mine && selection.action === 'move' && army.ap ? reachable(s, army) : new Map();
  const enemies = Object.values(s.armies).filter(a => a.faction !== s.game.playerFaction);
  // 城池字形与军旗高出地格不少，可视区判定留出更大的余量
  const visible = Object.values(s.tiles).filter(t => {
    const p = hexPixel(t);
    return p.x >= view.x - 110 && p.x <= view.x + view.w + 110 && p.y >= view.y - 110 && p.y <= view.y + view.h + 110;
  });
  const colors = GROUND_COLORS;
  let result = `<defs><pattern id="tactical-paper" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 6h12M6 0v12" stroke="#657057" stroke-opacity=".025"/></pattern></defs><rect x="${view.x - 200}" y="${view.y - 200}" width="${view.w + 400}" height="${view.h + 400}" fill="#e9e7d8"/>`;
  let objects = '';
  for (const tile of visible) {
    const key = hexKey(tile), p = hexPixel(tile), occupant = armyAt(s, tile), f = facilityAt(s, tile);
    const moving = range.has(key) && range.get(key)?.path.length && !occupant;
    const attacking = mine && ['attack', 'tactic'].includes(selection.action) && canAttack(s, army, tile, selection.action === 'tactic');
    const threat = selection.threat && enemies.some(e => distance(e, tile) <= WEAPONS[e.weapon].max);
    result += `<g data-hex="${key}" class="tac-hex" tabindex="0" role="button" aria-label="${GROUND_NAMES[tile.ground]} ${tile.q},${tile.r}${tile.cityId ? ` ${escapeHtml(s.game.cities[tile.cityId].name)}` : ''}${occupant ? ` ${escapeHtml(armyName(s, occupant))} ${occupant.troops}人` : ''}"><polygon points="${polygon(tile)}" fill="${colors[tile.ground]}" class="tac-ground" stroke="${army ? '#78846a' : colors[tile.ground]}" stroke-opacity="${army ? .24 : 1}" stroke-width="1"/>`;
    if (!tile.cityId && !occupant && !tile.road) {
      if (tile.ground === 'forest') result += `<path d="M${p.x - 15} ${p.y + 7}l8 -19 8 19z M${p.x} ${p.y + 11}l7 -18 7 18z" fill="#647e5e" opacity=".65"/>`;
      if (tile.ground === 'hill' || tile.ground === 'mountain') result += `<path d="M${p.x - 20} ${p.y + 9}l14 -${tile.ground === 'mountain' ? 28 : 17} 11 15 8 -9 12 22" fill="#777f65" opacity=".45" stroke="#64705c"/>`;
      if (tile.ground === 'water') result += `<path d="M${p.x - 15} ${p.y}q8 -5 16 0t16 0" stroke="#e6f0e8" opacity=".5" fill="none"/>`;
    }
    if (moving) result += `<polygon points="${polygon(tile)}" fill="#477a66" fill-opacity=".2" stroke="#386a58" stroke-opacity=".7" stroke-dasharray="3 3"/><text x="${p.x}" y="${p.y + 4}" class="tac-cost">${range.get(key)!.cost}</text>`;
    if (attacking || threat) result += `<polygon points="${polygon(tile)}" fill="#b24634" fill-opacity=".17" stroke="#a13f30" stroke-dasharray="${attacking ? '0' : '5 4'}"/>`;
    let entity = '';
    if (s.fires[key]) entity += `<text x="${p.x}" y="${p.y + 6}" font-size="25" text-anchor="middle" fill="#ad4324">火</text>`;
    if (f) entity += `<rect x="${p.x - 15}" y="${p.y - 14}" width="30" height="26" rx="3" fill="#efe6cb" stroke="${s.game.factions[f.faction].color}" stroke-width="3"/><text x="${p.x}" y="${p.y + 5}" text-anchor="middle" font-size="13">${FACILITIES[f.kind].name[0]}</text><text x="${p.x}" y="${p.y + 24}" class="tac-small">${f.progress}/${FACILITIES[f.kind].steps} · ${f.hp}</text>`;
    if (tile.cityId) {
      const c = s.game.cities[tile.cityId];
      entity += cityEntity(c, c.owner ? s.game.factions[c.owner].color : null, selection.city === c.id, p.x, p.y);
    }
    if (occupant) {
      const color = s.game.factions[occupant.faction].color, selected = occupant.id === selection.army, ours = occupant.faction === s.game.playerFaction;
      const general = s.game.generals[occupant.officers[0]];
      entity += `<g class="tac-army" data-army="${occupant.id}" data-general="${general.id}"><ellipse cx="${p.x}" cy="${p.y + 15}" rx="24" ry="9" fill="#253b2d" opacity=".18"/><rect x="${p.x - 23}" y="${p.y - 31}" width="46" height="46" rx="5" fill="${ours ? '#f3eedb' : '#ecd8c7'}" stroke="${selected ? '#263f35' : color}" stroke-width="${selected ? 4 : 2}"/><g transform="translate(${p.x - 21} ${p.y - 29})">${portraitSVG(general, { color }).replace('<svg ', '<svg width="42" height="42" ')}</g><path d="M${p.x + 24} ${p.y + 12}v-46l19 4-19 12" fill="${color}" stroke="${color}" stroke-width="2"/><text x="${p.x + 32}" y="${p.y - 23}" text-anchor="middle" font-size="10" fill="#fff9e9">${WEAPONS[occupant.weapon].icon}</text><circle cx="${p.x + 19}" cy="${p.y + 11}" r="5" fill="${occupant.ap ? '#4c7f59' : '#8b8b79'}" stroke="#fff9e9"/><rect x="${p.x - 34}" y="${p.y + 19}" width="68" height="27" rx="3" fill="${selected ? '#344f42' : '#f5f0dd'}"/><text x="${p.x}" y="${p.y + 30}" class="tac-small" fill="${selected ? '#fff' : '#27382e'}">${escapeHtml(general.name)} · ${occupant.troops}</text><rect x="${p.x - 28}" y="${p.y + 36}" width="56" height="4" fill="#c9c6b2"/><rect x="${p.x - 28}" y="${p.y + 36}" width="${56 * occupant.morale / 100}" height="4" fill="${occupant.morale < 20 ? '#b44937' : '#638265'}"/></g>`;
    }
    result += '</g>';
    if (entity) objects += `<g data-hex="${key}" class="tac-entity" pointer-events="auto">${entity}</g>`;
  }
  // 道路层垫在地格之上、实体之下：先浅描边，桥梁压上桥面，最后深色路面保持连贯；
  // 海程航路最后叠上，与沿海岸的陆路栈道区分
  const routes = routeLayer(s);
  if (routes.land) result += `<path class="tac-road-casing" d="${routes.land}"/>`;
  if (routes.bridge) result += `<path class="tac-bridge" d="${routes.bridge}"/>`;
  if (routes.land) result += `<path class="tac-road" d="${routes.land}"/>`;
  result += seaLanes(s);
  result += objects;
  return result + '<g class="tac-overlay"></g>';
};

/** 悬停路线与待确认军令的覆盖层：独立于地格层，鼠标移动只重绘这一小段 */
export const renderTacticalOverlay = (s: TacticalState, selection: MapSelection, hoverKey?: string | null): string => {
  const army = selection.army ? s.armies[selection.army] : undefined;
  const mine = army?.faction === s.game.playerFaction && s.phase === 'player';
  const range = mine && selection.action === 'move' && army.ap ? reachable(s, army) : new Map();
  let result = '';
  // 悬停预览：选中部队时直接画出光标所在地格的路线与目标框，不必先点击
  const pendingKey = selection.pending?.type === 'army' && selection.pending.at ? hexKey(selection.pending.at) : null;
  if (hoverKey && hoverKey !== pendingKey && range.size) {
    const [hq, hr] = hoverKey.split(',').map(Number);
    const route = range.get(hoverKey);
    if (route?.path.length && !armyAt(s, { q: hq, r: hr })) {
      result += `<polyline class="tac-hover-route" points="${[army, ...route.path].map(h => { const q = hexPixel(h); return `${q.x},${q.y}`; }).join(' ')}" stroke="#386a58" stroke-width="3" stroke-dasharray="5 4" fill="none" opacity=".8" pointer-events="none"/><polygon class="tac-hover-target" points="${polygon({ q: hq, r: hr })}" fill="none" stroke="#386a58" stroke-width="2.5" pointer-events="none"/>`;
    }
  }
  if (selection.pending?.type === 'army' && selection.pending.at) {
    const target = selection.pending.at, p = hexPixel(target);
    result += `<polygon points="${polygon(target)}" fill="none" stroke="#173e30" stroke-width="4" stroke-dasharray="5 3" pointer-events="none"/>`;
    if (army && selection.pending.action === 'move') {
      const route = reachable(s, army).get(hexKey(target));
      if (route) result += `<polyline points="${[army, ...route.path].map(h => { const p = hexPixel(h); return `${p.x},${p.y}`; }).join(' ')}" stroke="#204b3a" stroke-width="4" stroke-dasharray="8 5" fill="none" pointer-events="none"/><circle cx="${p.x}" cy="${p.y}" r="6" fill="#204b3a" pointer-events="none"/>`;
    }
  }
  return result;
};
