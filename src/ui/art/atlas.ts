import type { City } from '../../core/types';
import type { FacilityKind, Weapon } from '../../core/tactical/types';

/** 同一视角、笔触与光向的矢量母版；仅定义一次，地图按需引用 */
const terrain = `
<symbol id="art-mountain-0" viewBox="-24 -32 48 56">
  <path d="M-24 15Q-18 9-13-4L-7-17-3-13 3-29Q7-31 10-18L17-3 24 13Q5 24-24 15" fill="#a5b19d"/>
  <path d="M-23 14Q-15 5-9-12L-7-17-3-10 3-29 5-22 1-2 6 9 12 17" fill="#d9e2d7"/>
  <path d="M3-29L8-10 5-3 13 11 24 13M-7-17-11 3-17 11M-2-9-5 4 0 11" fill="none" stroke="#637d70" stroke-width=".8" stroke-linecap="round"/>
  <path d="M7-15 12-3M10-6 15 5M-12 5-8 1M8 12l8 3M-19 15q16 7 36 2" fill="none" stroke="#819582" stroke-width=".6"/>
</symbol>
<symbol id="art-mountain-1" viewBox="-24 -32 48 56">
  <path d="M-24 15-17 3-11-20-5-14 1 1 9-24 15-8 24 16Q1 23-24 15" fill="#a3b29e"/>
  <path d="M-24 15-17 3-11-20-9-8-13 1-7 11 0 17M1 8 9-24 10-9 7-1 13 12 20 18" fill="#d4dfd3"/>
  <path d="M-11-20-6-4-9 2-2 13M9-24l4 22 6 12M-18 13l7 3M2 18l12 2" fill="none" stroke="#6f8778" stroke-width=".8" stroke-linecap="round"/>
</symbol>
<symbol id="art-mountain-2" viewBox="-24 -32 48 56">
  <path d="M-24 15-19 4-13 1-6-25 0-29 7-10 13-13 24 15Q2 23-24 15" fill="#9eaf9b"/>
  <path d="M-24 15-13 1-6-25 0-29-3-9 1-4-4 3 7 15 18 18" fill="#dce4d8"/>
  <path d="M0-29 3-10 0-4 7 9M13-13 14 0 21 12M-6-18-10 1-6 8M-17 13l9 3M1 16l12 2" fill="none" stroke="#6c8475" stroke-width=".8"/>
</symbol>
<symbol id="art-hill-0" viewBox="-24 -24 48 48">
  <path d="M-24 13Q-17 8-13 0T-2-7Q5-6 8 3T24 14Q1 21-24 13" fill="#b3bea3"/>
  <path d="M-24 13Q-17 8-13 0T-2-7Q-7 0-6 5T4 16" fill="#d4dfcf"/>
  <path d="M-2-7Q0 0 8 6M-17 12q7 3 13 2M9 13l8 2" fill="none" stroke="#87987b" stroke-width=".7"/>
</symbol>
<symbol id="art-hill-1" viewBox="-24 -24 48 48">
  <path d="M-23 14Q-14-9-4 1Q3-19 13-2L24 14Q2 20-23 14" fill="#b5bea1"/>
  <path d="M-23 14Q-14-9-4 1L1 15M-4 5Q3-19 9-6L6 1 15 17" fill="#d6e0d0"/>
  <path d="M9-6 12 5 19 13M-15 10l10 3M4 16l8 1" stroke="#8e9c80" stroke-width=".7" fill="none"/>
</symbol>
<symbol id="art-hill-2" viewBox="-24 -24 48 48">
  <path d="M-24 15Q-19 1-12 2Q-3-12 6-5Q13-8 24 15Z" fill="#bac3a8"/>
  <path d="M-24 15Q-19 1-12 2Q-3-12 6-5Q-3 0 0 8L10 16" fill="#d9e2d3"/>
  <path d="M6-5 11 7 19 13M-16 12l8 2" stroke="#8a9d81" stroke-width=".7" fill="none"/>
</symbol>
<symbol id="art-tree" viewBox="-8 -20 16 27">
  <path d="M0-12V6M0-3-5-8M0-6 5-12" stroke="#696c50" stroke-width="1.1" fill="none"/>
  <path d="M-6-5Q-10-10-5-13Q-6-19 0-19Q6-20 6-14Q11-11 7-6Q5-3 0-5Q-4-2-6-5" fill="#718c71"/>
  <path d="M-6-5Q-10-10-5-13Q-6-19 0-19Q3-17 1-13Q-4-13-3-8Z" fill="#a4b297"/>
  <path d="M-7-7q6 3 13-1M-3-15l4-1" stroke="#526e5d" stroke-width=".6" fill="none"/>
</symbol>
<symbol id="art-pine" viewBox="-8 -24 16 31">
  <path d="M0-18V6" stroke="#6b7053" stroke-width="1"/>
  <path d="M0-23-5-13-2-14-8-5-3-6-8 1Q0 5 8 1L3-6 8-5 2-14 5-13Z" fill="#708a73"/>
  <path d="M0-23-5-13-2-14-8-5-3-6-8 1-1 0 0-12" fill="#9eaf90"/>
  <path d="M-6-5 0-3 6-5M-4-13 0-11 4-13" stroke="#556f5f" stroke-width=".6" fill="none"/>
</symbol>
<symbol id="art-forest-0" viewBox="-24 -32 48 56">
  <ellipse cx="0" cy="12" rx="21" ry="7" fill="#9eb094" opacity=".35"/>
  <use href="#art-tree" x="-16" y="-27" width="15" height="27"/><use href="#art-pine" x="-1" y="-30" width="16" height="31"/>
  <use href="#art-tree" x="-24" y="-17" width="17" height="30"/><use href="#art-tree" x="-9" y="-20" width="18" height="32"/><use href="#art-tree" x="7" y="-15" width="16" height="29"/>
</symbol>
<symbol id="art-forest-1" viewBox="-24 -32 48 56">
  <ellipse cx="0" cy="12" rx="20" ry="6" fill="#9eb094" opacity=".35"/>
  <use href="#art-pine" x="-17" y="-30" width="16" height="31"/><use href="#art-pine" x="0" y="-26" width="14" height="29"/>
  <use href="#art-tree" x="-21" y="-15" width="16" height="28"/><use href="#art-pine" x="-7" y="-24" width="18" height="35"/><use href="#art-tree" x="7" y="-14" width="16" height="28"/>
</symbol>
<symbol id="art-forest-2" viewBox="-24 -32 48 56">
  <ellipse cx="0" cy="12" rx="20" ry="6" fill="#9eb094" opacity=".35"/>
  <use href="#art-tree" x="-20" y="-27" width="19" height="32"/><use href="#art-tree" x="0" y="-29" width="17" height="31"/>
  <use href="#art-tree" x="-10" y="-17" width="19" height="33"/><use href="#art-pine" x="9" y="-17" width="13" height="30"/>
</symbol>
<symbol id="art-plain-0" viewBox="-24 -24 48 48"><path d="M-12 8l-2-4m2 4 2-6m-2 6 4-2M9-4l-1-3m1 3 2-4M-16 15q7 1 12-1M7 9l7 1" stroke="#a5b7a9" stroke-width=".7" fill="none"/></symbol>
<symbol id="art-plain-1" viewBox="-24 -24 48 48"><path d="M-13 3q6-2 10 0M4 11l-1-4m1 4 3-5m-3 5 5-1M10-9l5 1" stroke="#a5b7a9" stroke-width=".7" fill="none"/></symbol>
<symbol id="art-plain-2" viewBox="-24 -24 48 48"><path d="M-15 11q8 2 14 0M9 0l-2-3m2 3 2-5m-2 5 4-1" stroke="#a5b7a9" stroke-width=".7" fill="none"/></symbol>
<symbol id="art-water-0" viewBox="-24 -24 48 48"><path d="M-17 3q7-3 14 0t14 0M-7 10q7-2 14 0M5-10l9 1" fill="none" stroke="#e3ebe0" stroke-width=".8" opacity=".7"/></symbol>
<symbol id="art-water-1" viewBox="-24 -24 48 48"><path d="M-16-5q9-2 17 0M-6 7q7-3 14 0t12 0" fill="none" stroke="#e3ebe0" stroke-width=".8" opacity=".7"/></symbol>
<symbol id="art-water-2" viewBox="-24 -24 48 48"><path d="M-18 9q8-3 15 0M0-2q7-2 14 0M-12-11l9 1" fill="none" stroke="#e3ebe0" stroke-width=".8" opacity=".7"/></symbol>`;

/** 汉式单体建筑：前墙受光、侧墙背光、灰青瓦面 */
const house = (x: number, y: number, scale = 1): string => `<g transform="translate(${x} ${y}) scale(${scale})">
  <path d="M-9 0 3 4 10 0V-10L-9-14Z" fill="#b7b59d" stroke="#5d6d62" stroke-width=".7"/>
  <path d="M-9 0 3 4V-8L-9-12Z" fill="#dde2d5"/>
  <path d="M-13-12 0-20 15-13 4-6Z" fill="var(--city-roof, #637f75)" stroke="#495e55" stroke-width=".8"/>
  <path d="M-13-12 0-20 4-16-6-9Z" fill="#8d9e89"/>
  <path d="M-11-12 4-7 14-13M-7-13 4-9M-4-15l12 5M-1-17l12 5" fill="none" stroke="#cad0b3" stroke-width=".5"/>
  <path d="M-3 1V-5L0-4V2M6 0V-5" fill="#5f6b5c" stroke="#5f6b5c" stroke-width="1"/>
</g>`;

/** 城镇层次由规模决定；色旗与城名留给动态层 */
const town = (large: boolean): string => `
  <ellipse cx="0" cy="17" rx="35" ry="10" fill="#7f8e73" opacity=".2"/>
  <path d="M-33-4 2-20 33-5 0 13Z" fill="#c2c5a7" stroke="#7c8e78" stroke-width=".7"/>
  ${house(-13, -2, .65)}${house(15, -4, .7)}${house(0, -10, large ? 1.12 : .8)}
  ${large ? house(-2, -21, .65) + house(23, 3, .5) : ''}
  <path d="M-33-4 0 10 33-5V8L0 24-33 9Z" fill="var(--city-wall, #d1d9ca)" stroke="#687c6b" stroke-width="1"/>
  <path d="M0 10 33-5V8L0 24Z" fill="var(--city-wall-shade, #a6b09a)"/>
  <path d="M-33-4V-9l5 2v4l6 3v-4l5 2v4l6 3v-4l5 2v4l6 3v-4l5-2v4l6-3v-4l5-2v4l6-3v-4l5-2v4l6-3" fill="none" stroke="#687c6b" stroke-width="1.6"/>
  <path d="M-30 3 0 16 30 2M-28 8-17 13M8 16 28 7" fill="none" stroke="#a2ad92" stroke-width=".7"/>
  <path d="M-7 20V12q3-7 7-3v15Z" fill="#55675b"/>
  ${large ? house(-3, 8, .7) : ''}`;

// 汉式兜鍪、垂肩顿项与朱缨，步骑共用
const helmet = `
  <path d="M-4-6V-10Q-4-15 0-15Q5-14 5-9L4-5H-4Z" fill="#283636"/>
  <path d="M-2-10H4L3-6H0Z" fill="#edbc87"/>
  <path d="M-5-10Q-4-15 0-15L1-11 5-10Z" fill="#627274"/>
  <path d="M-5-10H5" stroke="#d4ae6a" stroke-width="1.2"/>
  <path d="M1-14Q1-19-4-18L-9-16Q-5-16-3-15Z" fill="#ae3924"/>`;

// 长矛朱缨与横戈
const lance = `<path d="M6 8V-22" stroke="#503723" stroke-width="1.6"/>
  <path d="M6-29 3.8-22 6-20 8-22Z" fill="#344746"/>
  <path d="M7-21Q3-21 1-15L7-18Z" fill="#bb4126"/>`;

// 枪兵直立持矛，戟兵以大盾掩身，弩兵单膝跪射
const infantry = {
  spear: `
    <path d="M-3 4-5 11H-2M2 4 4 11H7" fill="none" stroke="#282f2c" stroke-width="2.6"/>
    <path d="M-6-6H5L8 0 4 1 6 7-7 7-5 1-9 0Z" fill="currentColor" stroke="#293331"/>
    <path d="M-5-5H5L4 0 6 5H-6L-4 0Z" fill="#344342"/>
    <path d="M-4-4 0-1 4-4M-5 2H5M-5 4H5" fill="none" stroke="#98a39a" stroke-width=".9"/>
    <path d="M-5 0H5" stroke="#bc8e4b" stroke-width="1.5"/>
    ${helmet}${lance}`,
  halberd: `
    <path d="M-5 4-7 11H-4M2 4 6 11H9" fill="none" stroke="#282f2c" stroke-width="3"/>
    <path d="M-7-5Q0-10 7-5L10 1 5 2 7 7H-8Z" fill="#414b4e" stroke="#282f2c"/>
    ${helmet}
    <path d="M6 9V-23" stroke="#633f28" stroke-width="2"/>
    <path d="M6-29 8-23 7-21 15-23 12-18 7-17 5-14 4-22Z" fill="#2c4148"/>
    <path d="M-11-4-5-7 2-4V5L-5 10-11 5Z" stroke="#c39a55" stroke-width="1.6" fill="currentColor"/>
    <path d="M-5-5V8M-10 0H1" stroke="#273939" stroke-width="2"/>
    <circle cx="-5" r="2.4" fill="#e1b86a"/>`,
  bow: `
    <path d="M-4 3-9 9H0M-1 5 5 2 7 10H10" fill="none" stroke="#303937" stroke-width="3.6"/>
    <path d="M-10-10-6 4-2 3-6-11Z" fill="#70482a"/>
    <path d="M-10-9-12-16M-7-10-8-18" stroke="#976a42" stroke-width="1.8"/>
    <path d="M-7-2-1-4 4 4-5 8-9 6Z" fill="currentColor" stroke="#263b39"/>
    <g transform="translate(-2 3) scale(.9)">${helmet}</g>
    <path d="M-6 1 12-6M5-13Q12-6 11 2" fill="none" stroke="#593821" stroke-width="2.6"/>
    <path d="M5-13 1-2 11 2" stroke="#d3b477" fill="none"/>
    <path d="M-2-4 14-9" stroke="#303b37" stroke-width="1.4"/>`,
};

/** 地图单兵与部队详情共用相同兵装 */
const soldier = (kind: keyof typeof infantry, x: number, y: number): string =>
  `<g transform="translate(${x} ${y})">${infantry[kind]}</g>`;

/** 披风骑士与束鞍战马 */
const rider = (x: number, y: number): string => `<g transform="translate(${x} ${y})">
  <path d="M-8 3-12 11M-5 4-3 11M6 4 4 11M9 3 14 8" fill="none" stroke="#49382d" stroke-width="2.4"/>
  <path d="M-8 0Q-17-5-18 9L-11 3M5-2Q5-12 13-12L7 2" fill="#352d27"/>
  <path d="M-11 1Q-10-6 6-2L12-13 14-10 19-6 17-3 12-5 9 5Q-2 8-11 4Z" fill="#905739" stroke="#45392b" stroke-width="1.2"/>
  <path d="M-8-2H4V5H-8Z" fill="currentColor" stroke="#d0ad71"/>
  <g transform="translate(-2 -3)"><path d="M-4-6Q-8-7-17-1L-4 0" fill="currentColor"/>
    <path d="M-5-6H4L5 0H0L2 7H-1L-5 0Z" fill="#293939"/>
    ${helmet}<g transform="rotate(30 6 -5)">${lance}</g>
  </g>
</g>`;

/** 车轮母版 */
const wheel = (x: number, y: number): string => `<g transform="translate(${x} ${y})"><circle r="4" fill="#d7c6a1" stroke="#5e6551" stroke-width="1.3"/><path d="M-3 0h6M0-3v6" stroke="#5e6551" stroke-width=".8"/></g>`;

const units: Record<Weapon, string> = {
  spear: soldier('spear', -10, -5) + soldier('spear', 9, -3) + soldier('spear', -2, 12),
  halberd: soldier('halberd', -10, -5) + soldier('halberd', 9, -3) + soldier('halberd', -2, 12),
  bow: soldier('bow', -10, -5) + soldier('bow', 9, -3) + soldier('bow', -2, 12),
  horse: rider(-8, -4) + rider(5, 10),
  ram: `<path d="M-21 6 0-3 21 4 0 14Z" fill="#b6a27d" stroke="#5f6957"/><path d="M-18 7V-9L0-17 18-10V6" fill="#b9ae8c" stroke="#5f6957"/><path d="M-22-10 0-23 22-12 0-3Z" fill="currentColor" stroke="#4b6255"/><path d="M-15-8V3M15-8V4M-22 3 24 0" stroke="#675e43" stroke-width="3"/>${wheel(-13, 11)}${wheel(12, 11)}`,
  catapult: `<path d="M-21 10 1 0 22 7 1 18Z" fill="#ad9d76" stroke="#5c6652"/><path d="M-10 9 0-13 12 10M-4 10 6-14 18 9" fill="none" stroke="#6e7056" stroke-width="3"/><path d="M-13 1 14-24" stroke="#6b6248" stroke-width="3"/><path d="M9-23q7 6 12-3" fill="none" stroke="#5c5a44" stroke-width="2"/>${wheel(-13, 14)}${wheel(13, 13)}`,
  ship: `<path d="M-24 8Q0 15 24 3L16 17Q-4 26-22 14Z" fill="#9f8d68" stroke="#536b5d"/><path d="M-20 8 1 0 22 4 1 13Z" fill="#d0c2a0"/><path d="M1 11V-29" stroke="#5d644f" stroke-width="1.6"/><path d="M3-27q18 4 16 24L3-5Z" fill="#e8ddbb" stroke="#7e8d72"/><path d="M4-21l12 3M4-14l14 3" stroke="#b4b495" stroke-width=".7"/><path d="M-19 12-26 21M-10 15-16 24M10 15 6 23" stroke="#687760" stroke-width="1.2"/>`,
  supply: `<path d="M-20 2 1-8 22-1V12L0 22-20 13Z" fill="#c3b38c" stroke="#66725c"/><path d="M-20 2 0 11 22-1M0 11v11M-14 0v15M-7 4v14M8 7v11M16 3v12" fill="none" stroke="#899076"/><path d="M-17 1q1-14 8-9 6-12 12-3 10-5 14 9" fill="#d6c8a2" stroke="#8a9377"/>${wheel(-12, 17)}${wheel(13, 16)}`,
};

const structures: Record<string, string> = {
  'city-small': town(false),
  'city-medium': town(false) + house(-2, 5, .6),
  'city-large': town(true),
  'city-capital': town(true) + house(-25, -5, .52) + house(24, -4, .52) + house(0, -29, .65),
  fort: `<ellipse cy="15" rx="28" ry="8" fill="#819276" opacity=".2"/><path d="M-27-1 0-13 27 0 0 13Z" fill="#b7bc99"/>${house(1, -2, .8)}<path d="M-27-4V10L0 23 27 10V-3M-23-2v14M-18 0v14M-13 3v14M-8 5v14M-3 8v13M4 8v13M9 6v13M14 3v13M19 1v13M24-1v13" fill="none" stroke="#7f8163" stroke-width="2"/>`,
  pass: `<path d="M-37 17-26-12-19-22-9 10M12 13 20-22 29-7 38 18" fill="#a6b29c" stroke="#778f79" stroke-width=".8"/><path d="M-22-7 17-13 24 10-18 19Z" fill="#c1c3a4" stroke="#607761"/><path d="M-1 15V-1q4-5 8-1v14" fill="#526b59"/>${house(1, -9, .9)}`,
  port: `<path d="M-30 13 3-3 31 9 0 24Z" fill="#a8c5bd"/><path d="M-23 4 4-8 25 2-2 15Z" fill="#c9ba91" stroke="#7b8267"/><path d="M-18 7 9-5M-12 10 15-2M-6 13 21 1" stroke="#9a9878" stroke-width=".8"/>${house(-9, -6, .7)}<path d="M6 15q10 3 21-4l-4 9q-9 5-16 0Z" fill="#8b8362" stroke="#5a705c"/><path d="M17 15V-7l10 14H17" fill="#e4d8b5" stroke="#74816b"/>`,
  camp: `<path d="M-25 13 0-12 24 13 0 22Z" fill="#d8ccaa" stroke="#687b62"/><path d="M0-12V22L24 13Z" fill="currentColor" opacity=".65"/><path d="M-5 20V7L2 4V22" fill="#5e705a"/><path d="M0-12v-8" stroke="#62715a"/>`,
  tower: `${house(0, -15, .9)}<path d="M-8-15v34M7-11v34M-8 0 7 12M-8 13 7-2" stroke="#718065" stroke-width="2.4" fill="none"/>`,
  barrier: `<path d="M-23 7 23-9M-23 15 23-1M-18-2l9 21M-15 18-9-6M-2-8l9 21M1 12 7-12M14-14l9 21M17 6 23-18" stroke="#7f8061" stroke-width="2.4" fill="none"/>`,
  depot: `${house(-8, 3, .9)}${house(13, 9, .75)}<path d="M-24 14q-2-10 5-10t6 10q-6 5-11 0" fill="#d6c39a" stroke="#879273"/>`,
};

// 地图按兵力排阵，单兵轮廓只在图集中定义一次
const figureArt: Record<Weapon, string> = {
  ...infantry,
  horse: rider(0, 0),
  // 冲车甲士弓步顶推横木
  ram: `
    <path d="M-4 2-10 10M-3 2 3 4 5 11" fill="none" stroke="#313c39" stroke-width="3.5"/>
    <path d="M-9 4-4-6 2-6 4 1-4 7Z" fill="currentColor" stroke="#343e3b"/>
    <path d="M-5-3 0-6 7-2 4 4-5 2Z" fill="#485253"/>
    <path d="M0-4 9-2M-1 1H9" stroke="#d79c68" stroke-width="2.8"/>
    <path d="M-10-1H11" stroke="#6e4025" stroke-width="3.2"/>
    <g transform="translate(1 0) rotate(15)">${helmet}</g>`,
  // 投石手双臂举石
  catapult: `
    <path d="M-2 3-6 11M2 3 6 11" stroke="#40382c" stroke-width="3.5"/>
    <path d="M-5-5H5L7 6H-7Z" fill="currentColor" stroke="#343b37"/>
    <path d="M-4-3-8-9-6-16M4-3 8-9 6-16" fill="none" stroke="#c28554" stroke-width="3"/>
    <circle cy="-9" r="4.4" fill="#e9bc83"/>
    <path d="M-5-9Q0-17 5-9Z" fill="#81382b"/>
    <path d="M-7-16-5-21 2-23 7-19 6-14H-6Z" fill="#505959" stroke="#313c39"/>
    <path d="M-5-17-4-20 2-22" stroke="#adb2a3" fill="none" stroke-width="2"/>`,
  // 舟师束巾短衣，斜持长桨
  ship: `
    <path d="M-6 9-2 3H5L7 9" fill="none" stroke="#304751" stroke-width="3"/>
    <path d="M-6-6H5L7 5H-7Z" fill="#e1dcc1" stroke="#3c5455"/>
    <path d="M-5-5 1 0 5-5M-6 3H6" fill="none" stroke="currentColor" stroke-width="3"/>
    <circle cy="-10" r="4.5" fill="#e6b07c"/>
    <path d="M-6-10Q-3-19 5-13L6-10-5-11-10-6Z" fill="#2f5862"/>
    <path d="M-8 7 10-17" stroke="#654328" stroke-width="2.2"/>
    <path d="M-6 1-11 8-8 11-3 4Z" fill="#9a612f"/>`,
  // 辎重兵戴笠负粮
  supply: `
    <path d="M-2 3-5 11M2 3 6 11" stroke="#4b3e2b" stroke-width="3.5"/>
    <path d="M-3-6H5L8 5-3 7Z" fill="currentColor" stroke="#40392d"/>
    <path d="M-9-8Q-15 5-7 5H-2V-8Z" fill="#cb9b5d" stroke="#795533" stroke-width="1.5"/>
    <path d="M-11-2H-2" stroke="#775431" stroke-width="2"/>
    <circle cx="2" cy="-9" r="4.5" fill="#d69c68"/>
    <path d="M-8-10 2-18 11-10Z" fill="#e0b667" stroke="#7b592d" stroke-width="1.5"/>
    <path d="M8-3 10 11" stroke="#624226" stroke-width="1.8"/>`,
};
const figures = Object.entries(figureArt).map(([kind, svg]) => `<g id="art-figure-${kind}">${svg}</g>`).join('');

/** 地图 SVG 的资源定义，可供城市预览和验收页共用 */
export const artDefinitions = (): string => `<defs>${terrain}${figures}${Object.entries(units).map(([key, svg]) => `<symbol id="art-unit-${key}" viewBox="-32 -36 64 64">${svg}</symbol>`).join('')}${Object.entries(structures).map(([key, svg]) => `<symbol id="art-${key}" viewBox="-40 -48 80 80">${svg}</symbol>`).join('')}</defs>`;

/** 地图与详情共用建筑资源键，城级只影响外形与尺寸 */
export const structureKey = (city: Pick<City, 'kind' | 'size'>): string =>
  city.kind === 'city' ? city.size >= 5 ? 'city-capital' : city.size === 4 ? 'city-large' : city.size === 3 ? 'city-medium' : 'city-small' : city.kind;

export interface StructureFlagLayout { x: number; y: number; poleHeight: number; clothScale: number }

// 坐标与建筑母版共用 -40 -48 80 80 空间；落点略入屋脊，保证杆脚接实。
const structureFlags: Record<string, StructureFlagLayout> = {
  'city-small': { x: 0, y: -25.5, poleHeight: 29, clothScale: 1 },
  'city-medium': { x: 0, y: -25.5, poleHeight: 31, clothScale: 1.05 },
  'city-large': { x: -2, y: -33.5, poleHeight: 32, clothScale: 1.15 },
  'city-capital': { x: 0, y: -41.5, poleHeight: 34, clothScale: 1.2 },
  fort: { x: 1, y: -17.5, poleHeight: 26, clothScale: .9 },
  pass: { x: 1, y: -26.5, poleHeight: 29, clothScale: 1 },
  port: { x: -20, y: 3, poleHeight: 41, clothScale: .85 },
};

/** 依据实际建筑母版取旗杆落点与比例，供地图和美术联系表共用
 * @param city 据点类型与规模
 * @returns 建筑母版坐标中的旗杆布局
 */
export const structureFlagLayout = (city: Pick<City, 'kind' | 'size'>): StructureFlagLayout =>
  structureFlags[structureKey(city)];

/** 近景军阵按实际兵力由后向前排布。器械、舟船和辎重保留主轮廓，随兵力增减随行兵。 */
export const unitArt = (weapon: Weapon, troops: number, color: string): string => {
  const tier = troops < 1000 ? 0 : troops < 2000 ? 1 : troops < 4000 ? 2 : troops < 6000 ? 3 : 4;
  const hasVehicle = ['ram', 'catapult', 'ship', 'supply'].includes(weapon);
  const ranks = hasVehicle ? [[2], [4], [3, 3], [4, 4], [5, 5]][tier] : [[2], [2, 2], [3, 3], [3, 2, 3], [3, 4, 3]][tier];
  const scale = hasVehicle || weapon === 'horse' ? .155 : .22;
  const rows = ranks.map((count, row) => {
    const y = (hasVehicle ? -10.5 : -4.8) - (ranks.length - row - 1) * 3.4;
    const gap = hasVehicle ? 3.5 : count === 4 ? 4.6 : 5.8;
    return Array.from({ length: count }, (_, col) => {
      const x = (col - (count - 1) / 2) * gap - 1.3 + (row % 2 ? -.7 : .7);
      return `<use class="art-figure" href="#art-figure-${weapon}" transform="translate(${x} ${y}) scale(${scale})"/>`;
    }).join('');
  }).join('');
  const vehicle = hasVehicle ? `<use href="#art-unit-${weapon}" x="-8" y="-13" width="14" height="14"/>` : '';
  return `<g class="art-unit" color="${color}" pointer-events="none">${rows}${vehicle}</g>`;
};

/** 部队详情复用军阵母版，独立绘制以免依赖地图中的 SVG 定义
 * @param weapon 实际兵种
 * @param color 势力衣甲色
 * @returns 自包含的军阵插图
 */
export const armyScene = (weapon: Weapon, color: string): string =>
  `<svg class="tac-army-scene" viewBox="-42 -40 84 76" aria-hidden="true" focusable="false" style="color:${color}">
    <ellipse cy="23" rx="35" ry="10" fill="#788c6a" opacity=".15"/>${units[weapon]}
  </svg>`;

/** 设施与完成状态分离，进度依旧由文字准确显示 */
export const facilityArt = (kind: FacilityKind, x: number, y: number, color: string): string =>
  `<use href="#art-${kind}" x="${x - 28}" y="${y - 35}" width="56" height="56" style="color:${color}" pointer-events="none"/>`;

/** 城池详情与真实夺城演出共用场景，局部 ID 不与地图的母版冲突 */
export const cityScene = (city: Pick<City, 'kind' | 'size'>, color: string, prefix: string): string => {
  const key = structureKey(city);
  return `<svg class="art-city-scene" viewBox="0 0 360 120" aria-hidden="true" focusable="false">
    <defs><symbol id="${prefix}-town" viewBox="-40 -48 80 80">${structures[key]}</symbol></defs>
    <path d="M0 90Q45 61 91 77T188 70T290 66T360 75V120H0Z" fill="#dfe7dd"/>
    <path d="M0 89 28 66 42 76 63 44 98 87 112 77 140 94M241 96 273 69 285 80 317 52 360 90" fill="#c6d5c8"/>
    <path d="M26 89 63 44 57 77 77 91M293 94 317 52 313 79 332 97" fill="#d9e4d7"/>
    <path d="M0 108Q77 94 150 108T360 103" fill="none" stroke="#afbda1" stroke-width=".7"/>
    <use href="#${prefix}-town" x="119" y="-3" width="122" height="122"/>
    <path d="M202 48V14" stroke="#6c7b61" stroke-width="1.1"/><path d="M203 14l25 4-5 7-20 1Z" fill="${color}"/>
  </svg>`;
};
