import { RANKS, SKILLS } from '../core/data';
import type { RankId } from '../core/types';
import { escapeHtml } from './labels';
import { icon } from './icons';

/** 每项本命特技的独立纹样：实心剪影，缩小时仍能认出马、弩、船、火与城 */
const skillPaths: Record<string, string> = {
  hengdao: '<path d="M2 20 14 8l2 2L4 22zm10-14 9-4q2 9-5 12l1-4z"/>',
  hezhen: '<path d="M2 9h5l7-6v18l-7-6H2zm14-3 2-1q6 7 0 14l-2-1q5-6 0-12"/>',
  mingxin: '<path fill-rule="evenodd" d="M1 12Q12-4 23 12 12 28 1 12m6 0a5 5 0 1 0 10 0 5 5 0 1 0-10 0"/><circle cx="12" cy="12" r="3"/>',
  chitu: '<path d="M2 5l11 7L2 19l4-7zm9 0 11 7-11 7 4-7z"/>',
  chuanyang: '<path d="M2 11h15l-3-4 8 5-8 5 3-4H2zM6 2q12 4 8 8h-3Q9 5 6 2m0 20q12-4 8-8h-3q-2 5-5 8"/>',
  feichi: '<path d="M1 4q13 1 20 15l-8-3-6-2 6-1-9-3 6-1z"/>',
  dunzou: '<path d="M2 19 8 7l5 10 3-6 6 8H2zM3 3h13V1l6 4-6 4V7H3z"/>',
  powei: '<path d="M16 2h6v6l-2-2-9 9-2-2 9-9zM13 3v3A7 7 0 1 0 18 11h3A10 10 0 1 1 13 3"/>',
  jinfan: '<path d="M11 2v14H3zm2 2 8 12h-8zM2 18h20l-4 4H6z"/>',
  guanxing: '<path d="m10 3 2 7 7 2-7 2-2 7-2-7-7-2 7-2zm9-2 1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/>',
  chiyan: '<path d="M12 1q2 8-4 11l-2-5q-9 13 5 15-4-4 2-9l2 9Q27 16 12 1"/>',
  buzhen: '<path d="M4.4 3.6h6.2v8.2L7.5 14.4 4.4 11.8V3.6zm9 0h6.2v8.2L16.5 14.4 13.4 11.8V3.6z"/><path d="M6.6 14.4h1.8v6.2H6.6zm9 0h1.8v6.2h-1.8z"/>',
  tieqi: '<ellipse cx="11.2" cy="13.2" rx="6.4" ry="3.5"/><path d="M15.4 11.4 18.6 6.2l2 1.2-2.8 5.2z"/><path d="M18.4 5.4h3.4l.8 2.2-1.6 1.6h-2.4l-.2-3.8z"/><path d="M18.8 5.4 19.4 3l1.6 2.2z"/><path d="M5 12.4c-1.8.2-2.8 1.6-2.4 3.4h2c0-1.1.4-1.9 1.2-2.4z"/><rect x="6.2" y="15.6" width="1.8" height="5.2"/><rect x="9.2" y="15.8" width="1.8" height="5"/><rect x="12.4" y="15.6" width="1.8" height="5.2"/><rect x="15.2" y="15.2" width="1.8" height="5.6"/>',
  liannu: '<path d="M4.6 4.2c7.6 3.2 7.6 12.4 0 15.6l3.4-7.8L4.6 4.2z"/><path d="M8.2 11.2h11.2v1.8H8.2z"/><path d="M7.4 12.1h8.4v3.4H7.4z"/><path d="m16.8 8.6 3.8 3.5-3.8 3.5-1.3-1.3 2.3-2.2-2.3-2.2 1.3-1.3z"/>',
  zhouzhan: '<path d="M3.2 14.4 6.2 19.4h11.6l3-5H3.2z"/><path d="M11.2 4.2h1.6v10.2h-1.6z"/><path d="M12.8 4.6 19 12.2h-6.2V4.6z"/><path d="M3.2 20.6c1.6-1.2 3.2-1.2 4.8 0s3.2 1.2 4.8 0 3.2-1.2 4.8 0 2.4 1 3.4.4v1.6H3.2v-2z"/>',
  shanxing: '<path d="M2.4 20.4 9.2 6.6l4.2 8.2 2.8-5.4 5.4 11H2.4z"/>',
  fubing: '<path d="M4.2 13.4 7.6 5.6l3.4 7.8H4.2zm3.4 0v6.8H6.2v-6.8h1.4z"/><path d="M13.4 11.6 16.8 4.6l3.4 7H13.4zm3.4 0v4.2h-1.4v-4.2h1.4z"/><path fill-rule="evenodd" d="M11.2 18.6c2.4-3.2 7-3.2 9.4 0-2.4 3.2-7 3.2-9.4 0zm4.7 1.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z"/>',
  pozhen: '<path d="M3.2 6.6h6v5.2h-6V6.6zm11.6 5.6h6V17.4h-6v-5.2z"/><path d="m4.2 20.2 14.6-16 1.4 1.3L5.6 21.5 4.2 20.2z"/>',
  shuixi: '<path d="M3 16.4c1.8-1.8 3.6-1.8 5.4 0s3.6 1.8 5.4 0 3.6-1.8 5.4 0 2.4 1.2 3.4.4v2c-1 .8-1.8.6-3.4-.4-1.8-1.8-3.6-1.8-5.4 0s-3.6 1.8-5.4 0-3.6-1.8-5.4 0V16.4zm0 4c1.8-1.8 3.6-1.8 5.4 0s3.6 1.8 5.4 0 3.6-1.8 5.4 0 2.4 1.2 3.4.4v2c-1 .8-1.8.6-3.4-.4-1.8-1.8-3.6-1.8-5.4 0s-3.6 1.8-5.4 0-3.6-1.8-5.4 0v-2z"/><path d="M11.2 3.2h1.6v11.2h-1.6z"/><path d="m8.4 6.8 3.6-3.6 3.6 3.6-1.3 1.3L12 5.8 9.7 8.1 8.4 6.8z"/>',
  wushuang: '<path d="M7.6 20.8 16.6 6.6l2.3 1.4-9 14.2-2.3-1.4z"/><path d="M15.8 4.4 20.6 3.2l-.9 5-1.9-1.4-2-2.4z"/><circle cx="6.4" cy="20.8" r="1.6"/><path d="M16.4 20.8 7.4 6.6 5.1 8l9 14.2 2.3-1.4z"/><path d="M8.2 4.4 3.4 3.2l.9 5 1.9-1.4 2-2.4z"/><circle cx="17.6" cy="20.8" r="1.6"/>',
  xiaoyong: '<path d="M7.4 21 16.8 5.4l2.2 1.4L9.6 22.4 7.4 21z"/><path d="M16.2 3.8 20.8 2.6l-.8 4.8-1.8-1.4-2-2.2z"/><circle cx="6.6" cy="20.8" r="1.6"/>',
  fenwei: '<path d="M5.4 3.2h1.8v17.6H5.4z"/><path d="M7.2 4h11.6l-2.6 3.8 2.6 3.8H7.2V4z"/><path d="M11.2 13.4h1.6v7.4h-1.6z"/>',
  huwei: '<path fill-rule="evenodd" d="M12 2.8 20 6v6.4c0 4.2-3.1 7.1-8 8.8-4.9-1.7-8-4.6-8-8.8V6l8-3.2zM8.7 12.1l2.1 2.1 4.5-4.9 1.3 1.2-5.8 6.3-3.4-3.4 1.3-1.3z"/>',
  guli: '<ellipse cx="12" cy="7" rx="6.4" ry="2.5"/><path fill-rule="evenodd" d="M5.6 7v8.4c0 1.5 2.9 2.8 6.4 2.8s6.4-1.3 6.4-2.8V7c0 1.5-2.9 2.8-6.4 2.8S5.6 8.5 5.6 7zm0 4.2c0 1.5 2.9 2.8 6.4 2.8s6.4-1.3 6.4-2.8v1.5c0 1.5-2.9 2.8-6.4 2.8s-6.4-1.3-6.4-2.8v-1.5z"/>',
  duanhou: '<path d="M13.4 3.8h6.6v7.4c0 4.4-2.8 6.9-6.6 8.4V3.8z"/><path d="m10.4 8.2-5.4 4.4 5.4 4.4 1.2-1.4-3.6-3 3.6-3-1.2-1.4z"/><path d="M5.2 11.8h10.6v1.8H5.2z"/>',
  huoji: '<path fill-rule="evenodd" d="M12.4 2.6c.4 3.2 3.8 4.8 4.8 8.2.8 2.8-.6 6.2-3.6 7.6-3.4 1.6-7.2-.4-7.8-3.8-.5-2.8 1.2-5 2.8-6.8.3 2.2 1.4 3.2 2.6 3.2.3-2.6-.2-5.2 1.2-8.4zM12 13.4c1.3 1.2 1.3 2.8 0 4-1.3-1.2-1.3-2.8 0-4z"/>',
  liaodi: '<path fill-rule="evenodd" d="M12 5.2c5.2 0 8.8 4.4 8.8 6.8S17.2 18.8 12 18.8 3.2 14.4 3.2 12 6.8 5.2 12 5.2zm0 2.4a4.4 4.4 0 1 0 0 8.8 4.4 4.4 0 0 0 0-8.8zm0 2.2a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z"/>',
  qimou: '<path fill-rule="evenodd" d="M8 4.2h8l1.8 4.4L12 20.2 6.2 8.6 8 4.2zm.4 4.4h7.2v1.4H8.4V8.6zM11.3 8.6h1.4v10.2h-1.4V8.6z"/>',
  lijian: '<path d="M3.6 4.6h7.2v5.6H8.2L3.6 13.8V4.6z"/><path d="M13.2 10.8H20.4v6.6l-2.4-1.8h-4.8v-4.8z"/><path d="m14.8 3.2-2.6 5.8 3.4.8-3.4 8.8 1.6.6 3.4-8.8-3.4-.8 2.6-5.8-1.6-.6z"/>',
  zhenxin: '<path fill-rule="evenodd" d="M7.2 3.8h9.6v9.6H7.2V3.8zm2.8 3.2h4v1.4h-4V7zm0 2.8h4v1.4h-4V9.8z"/><path d="M11.2 13.4h1.6v6.2h-1.6z"/><path d="M8.2 19.4h7.6v1.6H8.2z"/>',
  xiemou: '<path d="M3.6 4.6h6.6v6.6H3.6V4.6zm10.2 8.2h6.6v6.6h-6.6v-6.6z"/><path d="M10.2 7.4h5.4v1.6h-3.8v3.2H10.2V7.4zm3.6 7.4H8.4v-3.2H10v1.6h3.8v1.6z"/>',
  huobei: '<path fill-rule="evenodd" d="M12 2.8 20 6v6.4c0 4.2-3.1 7.1-8 8.8-4.9-1.7-8-4.6-8-8.8V6l8-3.2zM12.3 7.2c.3 1.8 2.2 2.6 2.6 4.6.4 1.8-.6 3.6-2.4 4.2-2 .8-4.2-.4-4.6-2.4-.3-1.6.7-2.8 1.6-3.8.2 1.2.8 1.8 1.5 1.8.2-1.5-.1-3 .3-4.4z"/>',
  shenshi: '<path d="M11.2 3.4h1.6v16.8h-1.6z"/><path d="M5.2 20.2h13.6v1.6H5.2z"/><path d="M4.2 6.6h15.6v1.6H4.2z"/><path d="M6.4 8.2 3.2 15.2h6.4L6.4 8.2zm11.2 0-3.2 7h6.4l-3.2-7z"/>',
  gushou: '<path fill-rule="evenodd" d="M3.2 20.6V10.2h2.2V7.6h2.6v2.6h2.2V6.8h3.6v3.4h2.2V7.6h2.6v2.6H20.8v10.4H3.2zm7 0v-5.6h3.6v5.6h-3.6z"/><path d="M9.4 6.8V4.6h5.2v2.2H9.4z"/>',
  xiangyong: '<circle cx="8.4" cy="7" r="2.6"/><path d="M3.2 20.6v-3.2A5.4 5.4 0 0 1 13.8 16.6v4H3.2z"/><path d="M16.2 3.2h1.8v17.4h-1.8z"/><path d="M17.1 2.2 14.6 7.2h5L17.1 2.2z"/>',
  zhengxun: '<path d="M4.6 3.6h8.6L11.4 8l1.8 4.2H4.6V3.6z"/><path d="M4.6 12.2h1.8v8.4H4.6z"/><path d="M15.2 20.6V8.6l2.6-4.6 2.6 4.6v12H15.2z"/><path d="M15.2 12.4h5.2v1.6h-5.2z"/>',
  muyong: '<circle cx="9" cy="7.2" r="2.8"/><path d="M3.4 20.6v-3.2A5.6 5.6 0 0 1 14.6 16.8v3.8H3.4z"/><path d="M16.6 5.6h1.8v9.2h-1.8z"/><path d="M16.6 5.6h5.2l-1.4 2.2 1.4 2.2h-5.2V5.6z"/>',
  kenzhi: '<path d="M6.6 3.6h1.8v9.4L5.2 20.6 3.6 19.8 6.6 12.4V3.6z"/><path d="M8.4 12.4h5.4l4.4 7.6-1.6.9-3.8-6.7H8.4v-1.8z"/><path d="M12.6 4.2c3 .9 5.2 3 5.6 6.2l-1.7.3c-.3-2.4-1.9-4-4.3-4.8l.4-1.7z"/>',
  tongshang: '<path fill-rule="evenodd" d="M3.4 4.2h17.2v15.6H3.4V4.2zm1.8 3h13.6v1.6H5.2V7.2zm0 4h13.6v1.6H5.2v-1.6zm0 4h13.6v1.6H5.2v-1.6z"/><circle cx="8.2" cy="8" r="1.2"/><circle cx="12" cy="8" r="1.2"/><circle cx="15.6" cy="12" r="1.2"/><circle cx="9.4" cy="16" r="1.2"/><circle cx="14.4" cy="16" r="1.2"/>',
  zhulei: '<path fill-rule="evenodd" d="M3.2 12.8h17.6v7.6H3.2v-7.6zm0 3.8h17.6v1.4H3.2v-1.4zM9.2 12.8h1.4v3.8H9.2v-3.8zm5.6 3.8h1.4v3.8h-1.4v-3.8z"/><path d="m5.8 4.2 5.2 5.2-1.3 1.3L4.5 5.5 5.8 4.2zm3.2 5.2 6-6 1.3 1.3-6 6-1.3-1.3z"/>',
  fumin: '<circle cx="8.2" cy="7.2" r="2.6"/><path d="M3 20.4v-3A5.2 5.2 0 0 1 13.4 16.6v3.8H3z"/><path d="M16.4 20.6V12h1.6v8.6h-1.6z"/><path d="M17.2 12.2c-2.6-.3-4.2-2-4.4-4.8 2.8.3 4.4 2 4.4 4.8z"/><path d="M17.2 14.6c2.6-.3 4.2-2 4.4-4.8-2.8.3-4.4 2-4.4 4.8z"/>',
  jieliang: '<path fill-rule="evenodd" d="M8.2 6.6 5.6 3.4h4L12 6.4l2.4-3h4l-2.6 3.2c2.4.9 4 3 4 5.6v5.2c0 2.4-2.2 4.2-5.2 4.2H9.4c-3 0-5.2-1.8-5.2-4.2v-5.2c0-2.6 1.6-4.7 4-5.6zM8 13h8v1.8H8V13z"/>',
  fuzhong: '<circle cx="8.6" cy="7.2" r="2.7"/><path d="M3.2 20.4v-3A5.4 5.4 0 0 1 14 16.8v3.6H3.2z"/><circle cx="16.4" cy="8" r="2.1"/><path d="M15.2 20.4v-2.4a4 4 0 0 1 5.6-3.6v6H15.2z"/>',
  jianxian: '<path fill-rule="evenodd" d="M5.2 3.4h13.6v17.2H5.2V3.4zM8.2 7.6h7.6V9H8.2V7.6zm0 3.8h7.6v1.4H8.2v-1.4zm0 3.8h5v1.4h-5v-1.4z"/>',
  shanbian: '<path fill-rule="evenodd" d="M3.6 4.6h16.8v10.6H10.4L6.2 19.4v-4.2H3.6V4.6zm3.6 3.6h9.6v1.5H7.2V8.2zm0 3.2h6.6v1.5H7.2v-1.5z"/>',
  chabao: '<path fill-rule="evenodd" d="M12 2.6a9.4 9.4 0 1 0 .01 0zM9.4 9.4h5.2v5.2H9.4z"/>',
  nashi: '<path fill-rule="evenodd" d="M4 3.8h16v16.6H4V3.8zm4.2 16.6h7.6v-1.6H8.2v1.6zM12 6.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8zM8 16.8a4 4 0 0 1 8 0H8z"/>',
  jixing: '<path d="M3.6 16.8c3.4-6.8 6.6-3.4 8.8-7.6 1.6-3.2 4.4-3.8 7.6-2.2l-.8 1.6c-2.4-1.2-4.2-.8-5.4 1.6-2.6 5-6.2 1.8-8.8 7.4L3.6 16.8z"/><path d="M3.6 19.6h16.8v1.6H3.6z"/><path d="m14.4 5.6 4.2 3-4.2 3v-6z"/>',
  congzhan: '<path d="M3.8 18.8c2.8-6.6 5.8-2.6 8.2-7 2.4 4.6 5.6.6 8.2 5.4l-1.6.8c-2-3.6-4.4-.4-6.6-4.2-2.2 4.2-4.8.8-6.8 5.8l-1.4-.8z"/><path d="M4.8 20.2h14.4v1.6H4.8z"/><path d="M12 4.4 15 7.8 12 11.2 9 7.8 12 4.4z"/>',
  jiezhi: '<path d="M11.2 3.2h1.6v17.6h-1.6z"/><path d="M7.6 5.6h8.8l-1.8 2.8 1.8 2.8H7.6V5.6z"/><path d="M8.2 16.2h7.6v1.8H8.2z"/>',
  menglie: '<path d="M7.4 20.8 16.8 6.2l2.3 1.5-9.4 14.6-2.3-1.5z"/><path d="M16 4.2 20.8 3l-.9 5-1.9-1.4-2-2.4z"/><circle cx="6.2" cy="20.8" r="1.6"/><path d="M16.6 20.8 8.2 7.4 5.9 8.9l8.4 13.4 2.3-1.5z"/><path d="M8 5 3.2 3.8l.9 5 1.9-1.4 2-2.4z"/><circle cx="17.8" cy="20.8" r="1.6"/>',
  shenji: '<path d="M11.2 20.6V9.4h1.6v11.2h-1.6z"/><path d="M12 9.6c-4.8-1.2-7.2-4.4-6.6-7.6 4.4.6 6.6 3.6 6.6 7.6z"/><path d="M12 9.6c4.8-1.2 7.2-4.4 6.6-7.6-4.4.6-6.6 3.6-6.6 7.6z"/><path d="M8.8 20.4h6.4v1.6H8.8z"/>',
  liaoyuan: '<path fill-rule="evenodd" d="M12.4 2.2c.4 3.4 4.2 5.2 5.2 8.8.9 3-.6 6.6-3.8 8.1-3.6 1.7-7.6-.4-8.2-4-.5-3 1.3-5.3 3-7.2.3 2.4 1.4 3.4 2.8 3.4.3-2.8-.2-5.6 1-9.1zM12 13.6c1.4 1.3 1.4 3 0 4.2-1.4-1.2-1.4-2.9 0-4.2z"/>',
  jianbi: '<path fill-rule="evenodd" d="M3.2 20.6V9.4h2.8V6.4h3.2v3h5.6v-3h3.2v3H20.8v11.2H3.2zm7 0v-4.4h3.6v4.4h-3.6zM3.2 13.4h17.6v1.4H3.2v-1.4z"/>',
  tuntian: '<path d="M11.2 21.2V9.4h1.6v11.8h-1.6z"/><path d="M12 10.2c-3.8-.4-6-2.8-6.2-6.8 4 .4 6.2 2.8 6.2 6.8z"/><path d="M12 13.6c3.8-.4 6-2.8 6.2-6.8-4 .4-6.2 2.8-6.2 6.8z"/><path d="M12 16.8c-3.2-.3-5.2-2.2-5.4-5.4 3.4.3 5.4 2.2 5.4 5.4z"/><path d="M7.4 21.2h9.2v1.4H7.4z"/>',
  xunliang: '<path d="M4.6 3.6h8.6L11.4 8l1.8 4.2H4.6V3.6z"/><path d="M4.6 12.2h1.8v8.4H4.6z"/><path d="M15.2 20.6V8.6l2.6-4.6 2.6 4.6v12H15.2z"/><path d="M3.8 20.4h16.4v1.6H3.8z"/>',
  jizhen: '<circle cx="8" cy="7.2" r="2.5"/><path d="M3 20.4v-3A5.2 5.2 0 0 1 13.2 16.6v3.8H3z"/><path fill-rule="evenodd" d="M15.4 10.4 14 8.2h2.2l1.2 2 1.2-2h2.2l-1.4 2.2c1.3.6 2.2 1.8 2.2 3.2v3.2c0 1.4-1.2 2.4-2.8 2.4h-2.8c-1.6 0-2.8-1-2.8-2.4v-3.2c0-1.4.9-2.6 2.2-3.2zM15.6 14.4h4.4v1.4h-4.4v-1.4z"/>',
  youlian: '<path fill-rule="evenodd" d="M3.6 4.6h16.8v10.6H10.4L6.2 19.4v-4.2H3.6V4.6zm3.6 3.8h9.6v1.5H7.2V8.4zm0 3.2h6.6v1.5H7.2v-1.5z"/>',
  qingyu: '<path d="M11.2 20.8V4.4h1.6v16.4h-1.6z"/><path d="M12 8.4c-3.4-.2-5.4-2-5.6-5 3.4.2 5.4 2 5.6 5z"/><path d="M12 12.8c3.4-.2 5.4-2 5.6-5-3.4.2-5.4 2-5.6 5z"/><path d="M8.2 20.6h7.6v1.6H8.2z"/>',
};

const categoryTones: Record<string, string> = {
  兵种地形: 'terrain', 勇战统御: 'valor', 谋略反制: 'strategy',
  守御军备: 'guard', 经营后勤: 'economy', 人才探索: 'talent',
};

/** 渲染带独立图标的特技标签，未知 ID 不显示 */
export const skillBadge = (id: string): string => {
  const skill = SKILLS[id];
  if (!skill) return '';
  const glyph = skillPaths[id]
    ? `<svg class="ui-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">${skillPaths[id]}</svg>`
    : icon('book');
  return `<span class="skill skill-badge skill-${categoryTones[skill.category] ?? 'terrain'}" title="${escapeHtml(`${skill.category} · ${skill.desc}`)}"><span class="skill-emblem">${glyph}</span><span>${escapeHtml(skill.name)}</span></span>`;
};

/** 官职以印玺绶带显示，提示实际指挥上限与月俸 */
export const rankBadge = (id: RankId): string => {
  const rank = RANKS[id] ?? RANKS.common;
  return `<span class="rank-tag" title="${escapeHtml(`官职 · 本官指挥上限 ${rank.cap.toLocaleString('zh-CN')} · 月俸 ${rank.salary}`)}">${icon('stamp')}<span>${escapeHtml(rank.name)}</span></span>`;
};
