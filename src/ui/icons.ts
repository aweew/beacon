/** 统一的军令与导航线描图标，仅作文字标签的视觉辅助 */
const paths = {
  save: '<path d="M4 3h13l4 4v14H3V3h1Zm3 0v7h10V3M7 21v-7h10v7M14 5v3"/>',
  archive: '<path d="M3 4h18v4H3zM5 8v13h14V8M9 12h6"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  chronicle: '<path d="M6 3h14v18H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm0 0v15h14M9 7h7M9 11h7M9 15h4"/>',
  grain: '<path d="M12 22V7m0 0C9 5 10 3 12 2c2 1 3 3 0 5Zm0 5C8 12 5 10 5 6c4 0 7 2 7 6Zm0 0c4 0 7-2 7-6-4 0-7 2-7 6Zm0 6c-4 0-7-2-7-6 4 0 7 2 7 6Zm0 0c4 0 7-2 7-6-4 0-7 2-7 6Z"/>',
  settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="var(--art-paper-raised)"/><circle cx="15" cy="17" r="3" fill="var(--art-paper-raised)"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M9 9h6v6H9z"/>',
  city: '<path d="M3 21V8h4V4h3v4h4V4h3v4h4v13H3Zm7 0v-6h4v6M6 11h1m10 0h1"/>',
  people: '<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 4v3"/>',
  book: '<path d="M12 5C9 3 5 3 2 4v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1v15M5 8h4m6 0h4M5 12h4m6 0h4"/>',
  treasure: '<path d="m3 8 4-5h10l4 5-9 13L3 8Zm0 0h18M7 3l5 18 5-18"/>',
  flag: '<path d="M5 22V3c5-4 9 4 15 0v11c-6 4-10-4-15 0"/>',
  award: '<circle cx="12" cy="8" r="5"/><path d="m8 12-2 9 6-3 6 3-2-9"/>',
  commerce: '<path d="M3 10h18l-2-6H5l-2 6Zm1 0v10h16V10M9 20v-6h6v6M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/>',
  agriculture: '<path d="M12 22V4m0 6C6 10 4 7 4 3c5 0 8 3 8 7Zm0 6c6 0 8-3 8-7-5 0-8 3-8 7ZM3 21h18"/>',
  defense: '<path d="m12 2 8 3v6c0 5-4 8-8 11-4-3-8-6-8-11V5l8-3Zm0 5v9m-4-5h8"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M10 7v6m-3-3h6"/>',
  attack:
    '<path d="m13 19 6-6"/><path d="M14.5 17.5 3.586 6.586A2 2 0 0 1 3 5.172V3h2.172a2 2 0 0 1 1.414.586L17.5 14.5"/><path d="m14.828 6.172 2.586-2.586A2 2 0 0 1 18.828 3H21v2.172a2 2 0 0 1-.586 1.414l-2.586 2.586"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/><path d="m5 14 4 4"/><path d="m5 21-2-2"/><path d="M7.5 16.5 4 20"/>',
  locate: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  expand: '<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/>',
  route: '<circle cx="5" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 5h9a4 4 0 0 1 0 8H8a3 3 0 0 0 0 6h9"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  hourglass:
    '<path d="M6.4 2.6h11.2M6.4 21.4h11.2"/><path d="M8.2 2.6v3.1c0 2.2 3.8 4.1 3.8 6.3s-3.8 4.1-3.8 6.3v3.1M15.8 2.6v3.1c0 2.2-3.8 4.1-3.8 6.3s3.8 4.1 3.8 6.3v3.1"/><path d="M9.8 18.9 12 16.2l2.2 2.7"/>',
  stamp:
    '<circle cx="12" cy="6.6" r="3.1"/><path d="M12 9.7V13"/><path d="M6.8 13h10.4a1.8 1.8 0 0 1 1.8 1.8v2.7H5v-2.7A1.8 1.8 0 0 1 6.8 13Z"/><path d="M4.5 20.5h15"/>',
  refresh: '<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>',
  sound: '<path d="m3 9 4 0 5-5v16l-5-5H3V9Zm13-2a7 7 0 0 1 0 10m3-13a11 11 0 0 1 0 16"/>',
  muted: '<path d="m3 9 4 0 5-5v16l-5-5H3V9Zm13 0 6 6m0-6-6 6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  legend: '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15"/>',
} as const;

export type IconName = keyof typeof paths;

/** 返回隐藏于辅助技术的 SVG，按钮名称由可见文字提供 */
export const icon = (name: IconName): string =>
  `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[name]}</svg>`;
