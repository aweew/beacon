import { createGame } from '../src/core/data';
import { createTacticalGame } from '../src/core/tactical/world';
import { FACILITIES, WEAPONS } from '../src/core/tactical/types';
import { artDefinitions, cityScene, structureFlagLayout, structureKey } from '../src/ui/art/atlas';
import { cityFlag } from '../src/ui/art/city-flag';
import type { City } from '../src/core/types';
import { MAP_PALETTE, mountArtFallback } from '../src/ui/art/manifest';
import { GROUND_NAMES, renderTacticalMap } from '../src/ui/tactical/map';
import { hexPixel } from '../src/core/tactical/grid';
import { portraitSVG } from '../src/ui/portrait';
import { cityHighlight, showHighlights } from '../src/ui/highlights';
import '../src/ui/highlights.css';
import '../src/ui/art/tokens.css';
import './art-preview.css';

const root = document.getElementById('art-preview')!;
const game = createGame();
const tactical = createTacticalGame();
const center = hexPixel(tactical.cityHex.xuchang);
const view = { x: center.x - 350, y: center.y - 225, w: 700, h: 450 };
const map = renderTacticalMap(tactical, { army: null, city: 'xuchang', pending: null, approach: null, more: null, threat: false }, view);

/** 联系表复用运行时的同一资源，不另画一套好看的演示素材 */
const sample = (label: string, key: string, color = '#567461'): string => `<figure><svg viewBox="-48 -50 96 100" style="color:${color}"><use href="#${key}" x="-40" y="-48" width="80" height="80"/></svg><figcaption>${label}</figcaption></figure>`;

/** 对照全部建筑的旗杆落点，沿用地图的建筑尺寸和旗帜布局 */
const flaggedSettlement = (kind: City['kind'], size: number, label: string): string => {
  const city = { kind, size }, width = kind === 'city' ? 53 + size * 4 : 62;
  return `<figure><svg viewBox="-40 -76 80 108" aria-label="${label}旗杆布局"><use href="#sheet-${structureKey(city)}" x="${-width / 2}" y="${-width * .6}" width="${width}" height="${width}"/><g transform="scale(${width / 80})">${cityFlag('#567461', kind === 'port' ? '公孙' : '刘', `preview-${kind}-${size}`, structureFlagLayout(city))}</g></svg><figcaption>${label}</figcaption></figure>`;
};

root.innerHTML = `
  <header><span class="eyebrow">烽火逐鹿 / 美术样板 01</span><h1>山河入卷，诸军列阵。</h1>
  <p>绢白 · 石绿 · 松烟 · 朱砂。以下母版与游戏共用；原画仅叠加在武将详情大肖像，名录与小头像为程序水墨肖像。</p>
  <nav><a href="/">进入战局</a><button id="preview-victory">查看夺城演出样例</button><button id="portrait-sheet">展开全部人物联系表</button></nav></header>
  <section><h2>战区 · 许昌</h2><p>实际剧本地形，只读观察，不读写存档。进入战局可验证移动和交战。</p><div class="map-preview"><svg class="tac-map" viewBox="${view.x} ${view.y} ${view.w} ${view.h}" role="img" aria-label="许昌战区美术样板">${map}</svg></div></section>
  <svg class="asset-definitions" aria-hidden="true">${artDefinitions().replaceAll('art-', 'sheet-')}</svg>
  <section id="settlement-flags"><h2>城头军旗 · 落点与比例</h2><p>小城、中城接主屋屋脊，大城、特大城接高楼；副城缩短旗杆，关隘接关楼，港口立于码头侧。</p><div class="asset-grid flag-grid">${flaggedSettlement('city', 2, '小城')}${flaggedSettlement('city', 3, '中城')}${flaggedSettlement('city', 4, '大城')}${flaggedSettlement('city', 5, '特大城')}${flaggedSettlement('fort', 1, '副城')}${flaggedSettlement('pass', 1, '关隘')}${flaggedSettlement('port', 1, '港口 · 复姓')}</div></section>
  <section><h2>地貌 · 同类三种变化</h2><div class="terrain-sheet">${Object.entries(MAP_PALETTE).map(([ground, color]) => `<div><h3>${GROUND_NAMES[ground as keyof typeof GROUND_NAMES]}</h3><div class="variants" style="background:${color}">${[0, 1, 2].map(v => sample(`变化 ${v + 1}`, `sheet-${ground}-${v}`)).join('')}</div></div>`).join('')}</div></section>
  <section><h2>军阵 · 八类兵装</h2><p>轮廓区分兵装，衣甲和军旗承载势力色。兵卒数量不对应真实兵力。</p><div class="asset-grid">${Object.entries(WEAPONS).map(([key, value]) => sample(value.name, `sheet-unit-${key}`)).join('')}</div></section>
  <section><h2>城池与工事</h2><div class="asset-grid">${[['city', 2, '小城'], ['city', 3, '中城'], ['city', 4, '大城'], ['city', 5, '特大城'], ['fort', 1, '副城'], ['pass', 1, '关隘'], ['port', 1, '港口']].map(([kind, size, name]) => sample(String(name), `sheet-${structureKey({ kind: kind as 'city' | 'fort' | 'pass' | 'port', size: Number(size) })}`)).join('')}${Object.entries(FACILITIES).map(([key, value]) => sample(value.name, `sheet-${key}`)).join('')}</div></section>
  <section><h2>人物 · 原画接入检查</h2><p>全员原画已登记（未登记或加载失败时回退程序肖像）。游戏内仅武将详情大肖像叠加原画，名录与调度小头像用程序水墨肖像；此处检查原画本身与各尺寸辨识度。</p><div class="portrait-grid">${['caocao', 'xiahoudun', 'caoren', 'zhangjiao'].map(id => `<figure>${portraitSVG(game.generals[id], { art: true })}<div class="portrait-sizes">${portraitSVG(game.generals[id], { art: true })}${portraitSVG(game.generals[id], { art: true })}</div><figcaption>${game.generals[id].name}</figcaption></figure>`).join('')}</div><div id="all-portraits" hidden></div></section>
  <section><h2>城池详情 · 演出共用母版</h2>${cityScene(game.cities.xuchang, game.factions[game.playerFaction].color, 'sheet-scene')}</section>`;

mountArtFallback(root);
root.querySelector('#preview-victory')!.addEventListener('click', () => {
  const item = cityHighlight(game, 'xuchang');
  void showHighlights(root, [{ ...item, title: '美术样例 · 不结算战果', detail: '此处仅预览夺城画面，不改变任何战局与归属。' }]);
});
root.querySelector<HTMLButtonElement>('#portrait-sheet')!.addEventListener('click', event => {
  const sheet = root.querySelector<HTMLElement>('#all-portraits')!;
  if (!sheet.innerHTML) sheet.innerHTML = Object.values(game.generals).map(g => `<figure>${portraitSVG(g, { art: true })}<figcaption>${g.name}</figcaption></figure>`).join('');
  sheet.hidden = !sheet.hidden;
  (event.currentTarget as HTMLButtonElement).textContent = sheet.hidden ? '展开全部人物联系表' : '收起全部人物联系表';
});
