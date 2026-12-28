/** 长枪步阵的单支枪与单名甲士，沿用图标稿的 64 × 64 坐标 */
const spear = '<path d="M0 0L5 12 2 15V41H-2V15L-5 12Z"/>';
const soldier = '<path d="M-10 11L-8 8Q-7 4-2 3L0 0 2 3Q7 4 8 8L10 11Z M-6 13H6L4 19H-4Z M-10 32V25L-5 21 0 24 5 21 10 25V32Z"/>';

/** 军令与导航图标：用三国策略游戏常见的实物剪影，小尺寸仍能认出铜钱、麦穗、人群、文士、头盔与持矛士兵 */
const paths = {
  save: '<path fill-rule="evenodd" d="M6.2 3.4h11.6v17.2H6.2V3.4zm2.2 3.8h7.2v1.5H8.4V7.2zm0 3.4h7.2v1.5H8.4v-1.5zm0 3.4h4.8v1.5H8.4V14z"/><circle cx="16.2" cy="16.6" r="2.2"/><circle cx="16.2" cy="16.6" r=".75" fill="none" stroke="currentColor" stroke-width="1.1"/>',
  archive: '<path d="M5.2 4.2h13.6l1.6 5.2H3.6L5.2 4.2z"/><path fill-rule="evenodd" d="M3.6 9.4h16.8v10.4H3.6V9.4zm5.8 3.8h5.2v2.2H9.4v-2.2z"/>',
  download: '<path d="M4.2 13.4h15.6v7.2H4.2v-7.2z"/><path d="M11 3.2h2v7.2h2.8L12 15.2 8.2 10.4H11V3.2z"/>',
  upload: '<path d="M4.2 13.4h15.6v7.2H4.2v-7.2z"/><path d="M11 15.2h2V8h2.8L12 3.2 8.2 8H11v7.2z"/>',
  landscape: '<path fill-rule="evenodd" d="M3.2 7.2h17.6v9.6H3.2V7.2zm2 1.8h13.6v6H5.2v-6z"/><path d="M18.4 10.6h1.2v2.8h-1.2z"/>',
  chronicle: '<path fill-rule="evenodd" d="M7.2 3.4h11.6v17.2H7.2A2.6 2.6 0 0 1 4.6 18V6A2.6 2.6 0 0 1 7.2 3.4zm2 4h7.2v1.4H9.2V7.4zm0 3.4h7.2v1.4H9.2v-1.4zm0 3.4h5v1.4h-5v-1.4z"/>',
  grain: '<path d="M12 1.5c-3.2 2.6-3.2 5.2 0 7.3 3.2-2.1 3.2-4.7 0-7.3zM4.2 5.5c4.2 0 6.5 2 6.5 5.5-4.2 0-6.5-2-6.5-5.5zM19.8 5.5c-4.2 0-6.5 2-6.5 5.5 4.2 0 6.5-2 6.5-5.5zM4.2 11.7c4.2 0 6.5 2 6.5 5.5-4.2 0-6.5-2-6.5-5.5zM19.8 11.7c-4.2 0-6.5 2-6.5 5.5 4.2 0 6.5-2 6.5-5.5z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M12 8v14"/>',
  settings: '<path fill-rule="evenodd" d="M10.4 2.6h3.2l.4 2.3c.6.2 1.2.5 1.7.9l2.2-.9 1.6 2.8-1.8 1.5c.1.4.2.8.2 1.2s-.1.8-.2 1.2l1.8 1.5-1.6 2.8-2.2-.9c-.5.4-1.1.7-1.7.9l-.4 2.3h-3.2l-.4-2.3c-.6-.2-1.2-.5-1.7-.9l-2.2.9-1.6-2.8 1.8-1.5A6 6 0 0 1 6.1 12c0-.4.1-.8.2-1.2L4.5 9.3l1.6-2.8 2.2.9c.5-.4 1.1-.7 1.7-.9l.4-2.3zM12 15.2A3.2 3.2 0 1 0 12 8.8a3.2 3.2 0 0 0 0 6.4z"/>',
  more: '<circle cx="6" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18" cy="12" r="1.7"/>',
  coin: '<path fill-rule="evenodd" d="M12 2.2a9.8 9.8 0 1 0 .01 0zM9.5 9.5h5v5h-5z"/>',
  city: '<path fill-rule="evenodd" d="M3.2 20.6V10.2h2.2V7.6h2.6v2.6h2.2V6.8h3.6v3.4h2.2V7.6h2.6v2.6H20.8v10.4H3.2zm7 0v-5.6h3.6v5.6h-3.6z"/><path d="M9.4 6.8V4.4h5.2v2.4H9.4z"/><path d="M11.2 4.4V2.6h1.6v1.8h-1.6z"/>',
  people: '<circle cx="9" cy="7.4" r="3"/><path d="M3.2 20.6v-2.4A5.8 5.8 0 0 1 14.8 17.8v2.8H3.2z"/><circle cx="16.6" cy="8.2" r="2.3"/><path d="M15.2 20.6v-2.1a4.4 4.4 0 0 1 5.6-4.1v6.2h-5.6z"/>',
  pop: '<circle cx="12" cy="6.5" r="3"/><circle cx="4.5" cy="9" r="2.4"/><circle cx="19.5" cy="9" r="2.4"/><path d="M7.2 20.5v-4.3a4.8 4.8 0 0 1 9.6 0v4.3H7.2zM1 19v-3a3.5 3.5 0 0 1 5.6-2.8 6.4 6.4 0 0 0-1 3.4V19H1zM23 19v-3a3.5 3.5 0 0 0-5.6-2.8 6.4 6.4 0 0 1 1 3.4V19H23z"/>',
  troops: `<g transform="scale(.375)">
    <g transform="translate(21 4) scale(.78)">${spear}</g>
    <g transform="translate(32 0) scale(.6)">${spear}</g>
    <g transform="translate(43 4) scale(.78)">${spear}</g>
    <g transform="translate(10 25) scale(.98)">${soldier}</g>
    <g transform="translate(32 25) scale(.98)">${soldier}</g>
    <g transform="translate(54 25) scale(.98)">${soldier}</g>
  </g>`,
  helmet: '<path d="M4.6 12.2c0-4.8 3.3-8 7.4-8s7.4 3.2 7.4 8H4.6z"/><path d="M2.4 12h19.2v2.5H2.4z"/><path d="M4.8 14.5h3.5v6.4c-2.1-.7-3.5-2.6-3.5-4.8v-1.6z"/><path d="M15.7 14.5h3.5v1.6c0 2.2-1.4 4.1-3.5 4.8v-6.4z"/><path d="M11.2 2.2h1.6v3.2h-1.6z"/>',
  general: '<path d="M11.2 6.4 12 3.4l.8 3c2.6.5 4.4 2.6 4.4 5.2H6.8c0-2.6 1.8-4.7 4.4-5.2z"/><path d="M6.2 11.4h11.6v1.8H6.2z"/><circle cx="12" cy="15.4" r="2.6"/><path d="M4.4 21.2c.8-3.4 3.8-5.2 7.6-5.2s6.8 1.8 7.6 5.2H4.4z"/>',
  energy: '<path fill-rule="evenodd" d="M12.4 2.4c.4 3.2 3.8 4.8 4.8 8.2.8 2.8-.6 6.2-3.6 7.6-3.4 1.6-7.2-.4-7.8-3.8-.5-2.8 1.2-5 2.8-6.8.3 2.2 1.4 3.2 2.6 3.2.3-2.6-.2-5.2 1.2-8.4zM12 13.4c1.3 1.2 1.3 2.8 0 4-1.3-1.2-1.3-2.8 0-4z"/>',
  book: '<path fill-rule="evenodd" d="M3.4 5.2c2.6-1.4 5.4-1.4 8.6.2 3.2-1.6 6-1.6 8.6-.2v14.2c-2.6-1.2-5.4-1.2-8.6.4-3.2-1.6-6-1.6-8.6-.4V5.2zm8 1h1.2v12.4h-1.2V6.2z"/>',
  treasure: '<path d="M3.2 9.8 6.2 4.8h11.6l3 5H3.2z"/><path d="M3.2 9.6h17.6v2.4H3.2z"/><path fill-rule="evenodd" d="M3.2 12h17.6v8H3.2v-8zm7.2 1.8h3.2v3.4h-3.2v-3.4z"/>',
  flag: '<path d="M5.4 2.8h1.8v18.4H5.4z"/><path d="M7.2 3.6h11.4l-2.6 4.2 2.6 4.2H7.2V3.6z"/>',
  award: '<path fill-rule="evenodd" d="M12 3.2a5.2 5.2 0 1 0 0 10.4 5.2 5.2 0 0 0 0-10.4zm0 2.4 1 2.4h2.6l-2.1 1.6.8 2.5L12 10.6 9.7 12.1l.8-2.5L8.4 8H11l1-2.4z"/><path d="M8.6 13.2 7 21.2l5-2.4 5 2.4-1.6-8H8.6z"/>',
  commerce: '<path fill-rule="evenodd" d="M3.4 4.2h17.2v15.6H3.4V4.2zm1.8 3h13.6v1.6H5.2V7.2zm0 4h13.6v1.6H5.2v-1.6zm0 4h13.6v1.6H5.2v-1.6z"/><circle cx="8.2" cy="8" r="1.2"/><circle cx="12" cy="8" r="1.2"/><circle cx="15.6" cy="12" r="1.2"/><circle cx="9.4" cy="16" r="1.2"/><circle cx="14.4" cy="16" r="1.2"/>',
  agriculture: '<path d="M11.2 21.2V9.4h1.6v11.8h-1.6z"/><path d="M12 10.2c-3.8-.4-6-2.8-6.2-6.8 4 .4 6.2 2.8 6.2 6.8z"/><path d="M12 13.6c3.8-.4 6-2.8 6.2-6.8-4 .4-6.2 2.8-6.2 6.8z"/><path d="M12 16.8c-3.2-.3-5.2-2.2-5.4-5.4 3.4.3 5.4 2.2 5.4 5.4z"/><path d="M7.4 21.2h9.2v1.4H7.4z"/>',
  defense: '<path d="M12 2.6 20.2 6v6.6c0 4.4-3.2 7.4-8.2 9.2C7 19.9 3.8 16.9 3.8 12.6V6L12 2.6z"/>',
  search: '<path fill-rule="evenodd" d="M10.4 3.4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm0 2.4a4.6 4.6 0 1 1 0 9.2 4.6 4.6 0 0 1 0-9.2z"/><path d="M15.2 14.6 20.6 20l-1.8 1.8-5.4-5.4 1.8-1.8z"/>',
  talent: '<path d="M8.6 2.2h6.8l1.8 3.2H6.8L8.6 2.2z"/><path d="M4.4 5.2h15.2v1.9H4.4z"/><path d="M2.4 5.4h2.4v1.5H2.4z"/><path d="M19.2 5.4h2.4v1.5h-2.4z"/><circle cx="12" cy="10.2" r="2.25"/><path d="M6 21.6c.6-4.4 2.9-6.4 6-6.4s5.4 2 6 6.4H6z"/><path d="M8.4 13.6h7.2v2.5H8.4z"/>',
  attack: '<path d="M6.4 6.4c0-2.6 1.9-4.4 4.2-4.4s4.2 1.8 4.2 4.4H6.4z"/><path d="M5 6.2h11.4v1.7H5z"/><circle cx="10.7" cy="10.2" r="1.9"/><path d="M5.4 21.2v-5.4c0-2.6 2.2-4.4 5.3-4.4s5.3 1.8 5.3 4.4v5.4H5.4z"/><path d="M18.6 2.2h1.8v19.2h-1.8z"/><path d="M19.5 1.6 16.4 7.6h6.2L19.5 1.6z"/>',
  locate: '<path fill-rule="evenodd" d="M12 2.4c3.6 0 6.4 2.8 6.4 6.3 0 4.6-6.4 12.9-6.4 12.9S5.6 13.3 5.6 8.7C5.6 5.2 8.4 2.4 12 2.4zm0 8.5a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z"/>',
  plus: '<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M5 12h14M12 5v14"/>',
  minus: '<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M5 12h14"/>',
  expand: '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M4.4 8.4V4.4h4M15.6 4.4h4v4M19.6 15.6v4h-4M8.4 19.6h-4v-4"/>',
  route: '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M5.2 17.4c3.4 0 3.6-4.6 6.8-4.6s3.4 4.4 6.6 4.4"/><circle cx="5.2" cy="17.4" r="2"/><circle cx="18.6" cy="8.2" r="2"/><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M18.6 10.2v5.2"/>',
  panel: '<path fill-rule="evenodd" d="M5.4 3.2h13.2v17.6H5.4V3.2zM8 7.2h8v1.6H8V7.2zm0 4h8v1.6H8v-1.6zm0 4h5.4v1.6H8v-1.6z"/>',
  barrier: '<path d="M3 7l2-4 2 4v14H3zm7 0 2-4 2 4v14h-4zm7 0 2-4 2 4v14h-4zM1 10h22v3H1zm0 6h22v2H1z"/>',
  tower: '<path fill-rule="evenodd" d="M12 1 1 8h22zM5 9h14v6H5zm3 1v3h3v-3zm5 0v3h3v-3zM3 15h18v2H3zm3 2h12l2 5h-6v-4h-4v4H4z"/>',
  camp: '<path d="m9 2 3 4 3-4 2 1-3.5 5L23 21h-8l-3-8-3 8H1l9.5-13L7 3z"/>',
  depot: '<path fill-rule="evenodd" d="M1 9 12 2l11 7v2H1zm3 3h16v9H4zm3 2v2h10v-2zm0 3v2h10v-2z"/>',
  water: '<path d="M12 1C10 5 4 11 4 15a8 8 0 0 0 16 0c0-4-6-10-8-14z"/>',
  disrupt: '<path d="M14 1 3 14h7l-1 9 12-14h-8z"/>',
  hourglass: '<path fill-rule="evenodd" d="M6.4 3.2h11.2v2.4L13.4 12l4.2 6.4v2.4H6.4v-2.4L10.6 12 6.4 5.6V3.2zm2.8 2.2h5.6L12 9.6 9.2 5.4zm0 13.2h5.6L12 14.4l-2.8 4.2z"/>',
  stamp: '<path d="M9 3.2h6v3.2H9z"/><path d="M11.1 6.4h1.8v3.2h-1.8z"/><path d="M5.6 9.6h12.8v7.2H5.6z"/><path d="M4.4 19.4h15.2v1.8H4.4z"/>',
  refresh: '<path d="M17.8 4.2v4.8h-4.8l1.8-1.8A5.2 5.2 0 1 0 17.2 15l2.1 1.4A7.6 7.6 0 1 1 16.2 5.4L17.8 4.2z"/>',
  sound: '<path d="M4.2 9.2h3.4L12.4 5v14l-4.8-4.2H4.2V9.2z"/><path d="M15.2 8.2c1.6 1.4 1.6 6.2 0 7.6l1.4 1.6c2.6-2.2 2.6-8.6 0-10.8l-1.4 1.6z"/><path d="M17.8 5.6c2.8 2.2 2.8 10.6 0 12.8l1.4 1.6c3.8-3 3.8-13 0-16l-1.4 1.6z"/>',
  muted: '<path d="M4.2 9.2h3.4L12.4 5v14l-4.8-4.2H4.2V9.2z"/><path d="m15.2 8.4 5.4 5.4-1.6 1.6-5.4-5.4 1.6-1.6zm5.4 0-1.6-1.6-5.4 5.4 1.6 1.6 5.4-5.4z"/>',
  close: '<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M6.2 6.2 17.8 17.8M17.8 6.2 6.2 17.8"/>',
  legend: '<path fill-rule="evenodd" d="M3.4 6.4 8.4 4.2l6.2 2.2 6-2.2v13.8l-6 2.2-6.2-2.2-5 2.2V6.4zm5-1v12.4h1.2V5.4H8.4zm6.2 2.2v12.4h1.2V7.6h-1.2z"/>',
  /* 战场军令：重檐、交剑、铺面与包铜盾 */
  pavilion: '<path d="M11 1h2v2q3 3 9 3l-2 2H4L2 6q6 0 9-3zM5 9h14l3 3H2zm0 4h3v6H5zm5 0h4v6h-4zm6 0h3v6h-3zM3 20h18l2 2H1z"/>',
  swords: '<path d="m2 2 4 1 12 13-2 2L3 6zm12 17 5-5 1.4 1.4-5 5zm3.6 0L19 17.6l3.8 3.8-1.4 1.4zM22 2l-1 4-6 6-3-3 6-6zM9 12l3 3-4 3-2-2zM4 15.4 5.4 14l5 5L9 20.4zm-3 6 4-4L6.5 19l-4 4z"/>',
  market: '<path fill-rule="evenodd" d="M2 3q10 2 20 0l-2 3H4zm3 4h14l4 5q-2 3-5 0-2 3-4 0-2 3-4 0-2 3-4 0-3 3-5 0zm-2 7h3v5h3v-4h6v4h3v-5h3v6h2v2H1v-2h2z"/>',
  shield: '<path fill-rule="evenodd" d="M12 1q5 3 10 3v7q0 8-10 12Q2 19 2 11V4q5 0 10-3zm0 3Q8 6 5 6v5q0 6 7 9 7-3 7-9V6q-3 0-7-2zm0 1v14q-6-3-6-8V7z"/>',
  /* 舆图题签：旌旗、帛书、编简、铜轮 */
  railBanner:
    '<path d="M4 22V6H2.8L5 1l2.2 5H6v16zM7 5C12 1 15 9 23 4l-4 6 3 4c-7 5-11-3-15 1z" fill-rule="evenodd"/><path d="M7 16c5-3 8 3 14 1-6 5-10-2-14 2z"/>',
  railScroll:
    '<path fill="none" stroke="currentColor" stroke-width="1.7" d="M6 4v16M18 4v16M8 8h8m-8 4h8m-8 4h5"/><path d="M2 2h20v3H2zm0 17h20v3H2z"/>',
  railSlips:
    '<path d="M3 4h3v16H3zm5-2h3v20H8zm5 0h3v20h-3zm5 2h3v16h-3zM1 7h22v1.5H1zm0 8.5h22V17H1z"/>',
  railGear:
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.5"/><path stroke="currentColor" stroke-width="1.8" d="M12 2v7m0 6v7M2 12h7m6 0h7M5 5l5 5m4 4 5 5M5 19l5-5m4-4 5-5"/><path fill-rule="evenodd" d="M8 8h8v8H8zm2.5 2.5v3h3v-3z"/>',
} as const;

export type IconName = keyof typeof paths;

/** 返回隐藏于辅助技术的 SVG，按钮名称由可见文字提供 */
export const icon = (name: IconName): string =>
  `<svg class="ui-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">${paths[name]}</svg>`;
