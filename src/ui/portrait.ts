import { FEMALE_GENERAL_IDS } from '../core/data';
import { BIRTH_YEARS } from '../core/general-births';
import { generalArchetype, type GeneralArchetype as Arch } from '../core/general-profile';
import { General } from '../core/types';
import { portraitAsset } from './art/manifest';
import { escapeHtml } from './labels';

/**
 * 武将头像：程序化生成的水墨风 SVG 肖像。
 * 头像分两档：名录、调度、单挑与成果演出等位置一律用本程序水墨肖像；
 * 战场主公头像与武将详情大肖像叠加已登记 AI 原画（portraitSVG 传 art: true），
 * 原画未登记或加载失败时同样回退本肖像。
 * 以武将 id 做确定性哈希——同一武将永远得到同一张脸；
 * 以四维属性定原型（猛将/儒将/文吏/群雄），决定幘巾、须髯与气度；
 * 哈希在脸型、鼻、眉眼口、首服、盔色、缨色、须式等维度各取一位，
 * 组合空间足够大，避免"千人一面"；
 * 名将会再叠加史载/演义特征表（SIGNATURES）——关羽面如重枣、美髯丹凤眼，
 * 张飞豹头环眼、虬髯怒眉，诸葛亮羽扇，夏侯惇眼罩等，一眼可辨。
 * 女将（female 标记）另走女式造型：长发垂肩、高髻步摇/双鬟垂带/女盔红缨，
 * 眉目口取秀气诸式，点花钿、缀金珰，一律无胡须。
 */

const INK = '#2b2418';
const GOLD = '#c9a35c';
const SEAL_RED = '#a83a26';
const BEARD_DARK = '#2c2416';
const BEARD_GRAY = '#6f6553';
const SKINS = ['#ddb084', '#d5a177', '#c38a60', '#b47751'] as const;
const SILKS = ['#c9bd9a', '#a9b8c6', '#c4b394', '#b7c2ad'] as const;
/** 抹额/巾帛布色：朱砂、玄青、石绿、赭石 */
const BANDS = ['#8a3324', '#3d3a33', '#44584a', '#6b4a2a'] as const;
/** 盔体材质：黑漆、铁灰、棕皮 */
const HELMS = ['#33302a', '#4e483a', '#5a4632'] as const;
/** 盔缨色：朱缨、青缨、无缨 */
const PLUMES = [SEAL_RED, '#3f5d4b', null] as const;
/** 女式发色：乌纱带墨 */
const HAIR = '#2f2a20';
/** 步摇/发带色：朱砂、泥金、玉色、黛紫 */
const ORNAMENTS = [SEAL_RED, GOLD, '#4f7a62', '#6b4a7a'] as const;

/**
 * 名将外貌特征（键与 data.ts 武将表 id 一致）。
 * 未列出的武将走属性原型 + 哈希脸谱；列入者在此叠加史载/演义形象，
 * 保证名将在任何界面下都一眼可辨、互不雷同。
 */
interface Signature {
  /** 面色改写：关羽面如重枣 */
  skin?: string;
  /** 脸型改写：wide 阔面（豹头） */
  face?: 'wide';
  /** 眼式改写：phoenix 丹凤眼 / round 环眼 / sharp 细目 */
  eyes?: 'phoenix' | 'round' | 'sharp';
  /** 眉式改写：grand 长眉入鬓 / wild 怒眉倒竖 / soft 慈眉 */
  brows?: 'grand' | 'wild' | 'soft';
  /** 须式改写：覆盖原型推导 */
  beard?: BeardKind;
  /** 须色改写：黄忠皓首 */
  beardColor?: string;
  /** 纶巾色改写：周瑜巾帻 */
  silk?: string;
  /** 大耳：刘备耳大且垂 */
  bigEars?: boolean;
  /** 眼罩：夏侯惇啖目 */
  eyepatch?: boolean;
  /** 肥硕体量：董卓 */
  fat?: boolean;
  /** 首服改写：yellowScarf 黄巾裹首（张角）/ wrap 褐巾裹首（刘备） */
  headgear?: 'yellowScarf' | 'wrap';
  /** 盔上雉羽：吕布 */
  pheasant?: boolean;
  /** 手持羽扇：诸葛亮 */
  fan?: boolean;
  /** 白毛领：马超（锦马超，西凉锦袍） */
  fur?: boolean;
}

const SIGNATURES: Record<string, Signature> = {
  sunhao: { eyes: 'sharp', brows: 'wild' },
  liubian: { eyes: 'round', brows: 'soft', beard: 'none' },
  xunchen: { eyes: 'sharp', brows: 'grand' },
  luji_jin: { brows: 'soft', eyes: 'phoenix' },
  weizi: { face: 'wide', brows: 'grand' },
  lizhen: { eyes: 'sharp', brows: 'wild' },
  yangfu: { beard: 'long', brows: 'grand' },
  xiahouhe: { eyes: 'sharp', brows: 'soft' },
  sunlv: { brows: 'soft', eyes: 'round' },
  caochong: { eyes: 'round', brows: 'soft', beard: 'none' },
  hanrong: { brows: 'grand', beard: 'long' },
  zhangmancheng: { headgear: 'yellowScarf', face: 'wide' },
  zhaohong: { headgear: 'yellowScarf', brows: 'wild' },
  pengtuo: { headgear: 'yellowScarf' },
  quyi: { eyes: 'sharp', fur: true },
  chendao: { brows: 'grand', fur: true },
  guansuo: { eyes: 'phoenix', brows: 'grand' },
  // 关羽：面如重枣，丹凤眼、卧蚕眉，汉寿亭侯美髯公
  guanyu: { skin: '#c2693f', eyes: 'phoenix', brows: 'grand', beard: 'long' },
  // 张飞：豹头环眼，燕颌虎须，声若巨雷
  zhangfei: { face: 'wide', eyes: 'round', brows: 'wild', skin: '#cf9a68' },
  // 诸葛亮：羽扇纶巾，后世孔明标准像
  zhugeliang: { fan: true },
  // 夏侯惇：拔矢啖目，独眼
  xiahoudun: { eyepatch: true },
  // 刘备：耳大且垂，褐巾裹首，慈眉
  liubei: { bigEars: true, brows: 'soft', headgear: 'wrap' },
  // 曹操：细眼长髯，雄武姿度
  caocao: { eyes: 'sharp', beard: 'long' },
  // 董卓：形貌肥硕，体重鸿杀
  dongzhuo: { fat: true },
  // 张角：大贤良师，黄巾为号
  zhangjiao: { headgear: 'yellowScarf' },
  // 吕布：束发金冠插雉羽
  lvbu: { pheasant: true },
  // 马超：锦马超，白袍毛领
  machao: { fur: true },
  // 赵云：少年骁将，白袍银枪，不事须髯
  zhaoyun: { beard: 'none' },
  // 黄忠：皓首老将，须髯如霜
  huangzhong: { beard: 'bushy', beardColor: '#ddd6c4' },
  // 张辽：威止逍遥桥的宿将，长髯垂胸
  zhangliao: { beard: 'long' },
  // 周瑜：雄姿英发的少年都督，无须、玉色巾帻
  zhouyu: { beard: 'none', silk: '#dfe3da' },
  // 回退肖像的造型分化，避免散列组合撞脸；以下为美术设计，并非史实外貌判断
  caoshuang: { face: 'wide', beard: 'mustache', brows: 'soft' },
  wangji: { eyes: 'sharp', beard: 'three', silk: '#879b87' },
  jianggan: { headgear: 'wrap', beard: 'goatee', brows: 'soft' },
  zhangyan: { headgear: 'wrap', beard: 'sideburns', eyes: 'round' },
};

/** 演义中常披甲临阵的将领，含兼具谋略的都督、守将 */
const ARMORED = new Set([
  'huojun', 'luoxian', 'huoyi', 'malong', 'taohuang', 'zhangte', 'zhangmancheng',
  'zhouyu', 'luxun', 'lukang', 'guohuai', 'chentai', 'wangji', 'caochun', 'caoren',
  'tianyu', 'zhuhuan', 'xiangchong', 'lvdai', 'zhangyi', 'xurong', 'madai', 'wangping',
  'chengyuanzhi', 'dengmao', 'caimao', 'zhonglimu', 'sunhe_wu', 'lvju', 'wuyi', 'litong',
]);

export type PortraitMood = 'normal' | 'captive' | 'free';

export interface PortraitOpts {
  /** 势力色：入袍服、背景晕染与边框 */
  color?: string | null;
  mood?: PortraitMood;
  /** 叠加已登记 AI 原画：仅武将详情大肖像启用，默认程序水墨肖像 */
  art?: boolean;
  /** 调度小像随战局年份调整须色，未传年份时使用登场造型 */
  year?: number;
}

export function moodOf(g: General): PortraitMood {
  if (g.captive) return 'captive';
  if (g.faction === null) return 'free';
  return 'normal';
}

/** FNV-1a：确定性哈希 */
function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export type BeardKind = 'none' | 'mustache' | 'goatee' | 'long' | 'bushy' | 'sideburns' | 'three';

/** 须式：原型定池，哈希取位——同原型内也须髯各异 */
function beardKindOf(g: General, arch: Arch, h: number): BeardKind {
  const r = (h >>> 17) % 5;
  if (arch === 'strategist') {
    return (['long', 'three', 'goatee', 'mustache', 'none'] as BeardKind[])[r];
  }
  if (arch === 'civil') {
    return (['goatee', 'three', 'none', 'mustache', 'long'] as BeardKind[])[r];
  }
  if (arch === 'champion') {
    if (g.war >= 95) return r === 0 ? 'bushy' : 'sideburns';
    return (['bushy', 'sideburns', 'mustache', 'goatee', 'none'] as BeardKind[])[r];
  }
  return (['bushy', 'sideburns', 'mustache', 'goatee', 'three'] as BeardKind[])[r];
}

function beardSvg(kind: BeardKind, color: string): string {
  const mustache = `<path d="M50 63.5 Q60 69.5 70 63.5 L70 65.8 Q60 71.8 50 65.8 Z" fill="${color}" stroke="${INK}" stroke-width="0.8" opacity="0.95"/>`;
  switch (kind) {
    case 'none':
      return '';
    case 'mustache':
      return mustache;
    case 'goatee':
      return `${mustache}<path d="M56.8 74 L60 83 L63.2 74 Z" fill="${color}" stroke="${INK}" stroke-width="0.8" opacity="0.95"/>`;
    case 'long':
      return `
        <path d="M48 68 Q45.5 84 60 94.5 Q74.5 84 72 68 Q60 78.5 48 68 Z" fill="${color}" stroke="${INK}" stroke-width="1.2"/>
        <path d="M55 74 Q56.5 84 60 89.5" fill="none" stroke="${INK}" stroke-width="0.9" opacity="0.3"/>
        <path d="M65 74 Q63.5 84 60 89.5" fill="none" stroke="${INK}" stroke-width="0.9" opacity="0.3"/>`;
    case 'bushy':
      return `
        <path d="M43 59 Q41.5 77 51.5 86.5 Q60 94 68.5 86.5 Q78.5 77 77 59 Q72 75.5 60 77.5 Q48 75.5 43 59 Z" fill="${color}" stroke="${INK}" stroke-width="1.2"/>
        <path d="M44.5 61 q-3.5 6 0.5 11" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M75.5 61 q3.5 6 -0.5 11" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M53 65 Q60 69.5 67 65" fill="none" stroke="${INK}" stroke-width="1" opacity="0.4"/>`;
    case 'sideburns':
      // 络腮胡：须脚沿颊而下，体量小于满髯
      return `
        <path d="M42 50 Q40 72 51 83 Q60 90 69 83 Q80 72 78 50 Q74 68 60 70 Q46 68 42 50 Z" fill="${color}" stroke="${INK}" stroke-width="1.2"/>
        <path d="M43 52 q-2 10 2 16 M77 52 q2 10 -2 16" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round"/>
        ${mustache}`;
    case 'three':
      // 三绺须：儒将常式，髭下三束
      return `
        ${mustache}
        <path d="M52.6 68 L55.2 77 L57.8 68 Z" fill="${color}" stroke="${INK}" stroke-width="0.9"/>
        <path d="M57.4 70 L60 80 L62.6 70 Z" fill="${color}" stroke="${INK}" stroke-width="0.9"/>
        <path d="M62.2 68 L64.8 77 L67.4 68 Z" fill="${color}" stroke="${INK}" stroke-width="0.9"/>`;
  }
}

/** 脸型六式：椭圆 / 圆 / 方颌 / 长窄 / 阔重 / 尖颐（ear 为耳距脸中线之半宽） */
const FACES = [
  { ear: 19.2, svg: (s: string) => `<ellipse cx="60" cy="55" rx="18.5" ry="21.5" fill="${s}" stroke="${INK}" stroke-width="1.8"/>` },
  { ear: 20.8, svg: (s: string) => `<ellipse cx="60" cy="56" rx="19.5" ry="20.5" fill="${s}" stroke="${INK}" stroke-width="1.8"/>` },
  { ear: 20.0, svg: (s: string) => `<path d="M41.5 45 Q41.5 33 60 33 Q78.5 33 78.5 45 L78.5 61 Q78.5 78 60 78.5 Q41.5 78 41.5 61 Z" fill="${s}" stroke="${INK}" stroke-width="1.8"/>` },
  { ear: 17.6, svg: (s: string) => `<path d="M44.5 44 Q44.5 32 60 32 Q75.5 32 75.5 44 L74.5 62 Q72 79.5 60 80 Q48 79.5 45.5 62 Z" fill="${s}" stroke="${INK}" stroke-width="1.8"/>` },
  { ear: 21.5, svg: (s: string) => `<path d="M39.5 46 Q39.5 32 60 32 Q80.5 32 80.5 46 L80 61 Q75 78.5 60 79 Q45 78.5 40 61 Z" fill="${s}" stroke="${INK}" stroke-width="1.8"/>` },
  { ear: 18.4, svg: (s: string) => `<path d="M42.5 45 Q42.5 33 60 33 Q77.5 33 77.5 45 Q77.5 63 60 81.5 Q42.5 63 42.5 45 Z" fill="${s}" stroke="${INK}" stroke-width="1.8"/>` },
];

/** 鼻四式：平直 / 蒜头 / 钩鼻 / 小结 */
function noseSvg(i: number, skin: string): string {
  return [
    `<path d="M60 55.5 L58.6 62 L61.8 62.4" fill="none" stroke="${INK}" stroke-width="1.3" opacity="0.75" stroke-linejoin="round"/>`,
    `<path d="M60 55 Q57.6 60.5 58.6 63.2 Q60 64.6 61.6 63.2 Q62.6 60.5 60 55 Z" fill="${skin}" stroke="${INK}" stroke-width="1.1"/>`,
    `<path d="M60.5 55.5 Q57 61 58.8 63.4 L62.6 62.8 Q61 59 61.6 55.5" fill="none" stroke="${INK}" stroke-width="1.3" opacity="0.75" stroke-linecap="round"/>`,
    `<path d="M58.6 61.6 L61.6 61.6" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round" opacity="0.8"/>`,
  ][i % 4];
}

/** 眉七式：凶斜 / 温弯 / 剑眉上挑 / 平直浓 / 细高 / 长眉入鬓 / 怒眉倒竖 */
function browSvg(style: string): string {
  switch (style) {
    case 'fierce':
      return `<path d="M45 46.5 L57 50.5" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
         <path d="M75 46.5 L63 50.5" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
    case 'calm':
      return `<path d="M46 48 Q51.5 44.5 57 47.5" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
         <path d="M74 48 Q68.5 44.5 63 47.5" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`;
    case 'soft':
      return `<path d="M46 48.5 Q51.5 45.5 57 48" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
         <path d="M74 48.5 Q68.5 45.5 63 48" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`;
    case 'sword':
      return `<path d="M46 49.5 L57 46" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>
         <path d="M74 49.5 L63 46" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`;
    case 'thick':
      return `<path d="M46 47.5 L57 47.8" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>
         <path d="M74 47.5 L63 47.8" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>`;
    case 'thin':
      return `<path d="M46.5 46.5 Q51.5 44.5 56.5 46.2" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>
         <path d="M73.5 46.5 Q68.5 44.5 63.5 46.2" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>`;
    case 'grand':
      return `<path d="M44 51.2 Q50 46.6 57.5 49.6" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>
         <path d="M76 51.2 Q70 46.6 62.5 49.6" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>`;
    default:
      // wild
      return `<path d="M44 45.5 L57.5 51" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
           <path d="M76 45.5 L62.5 51" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
           <path d="M58.4 46.5 L57.6 50.2 M61.6 46.5 L62.4 50.2" fill="none" stroke="${INK}" stroke-width="1.2" opacity="0.6" stroke-linecap="round"/>`;
  }
}

/** 目六式：凶斜 / 温杏仁 / 丹凤 / 环眼 / 细目 / 垂目 / 圆睁 */
function eyeSvg(style: string): string {
  switch (style) {
    case 'fierce':
      return `<path d="M47.5 54.4 L56.5 53.2" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
         <circle cx="52.4" cy="54.2" r="1.3" fill="${INK}"/>
         <path d="M72.5 54.4 L63.5 53.2" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
         <circle cx="67.6" cy="54.2" r="1.3" fill="${INK}"/>`;
    case 'calm':
      return `<path d="M47.5 54 Q52 50.8 56.5 54 Q52 56.8 47.5 54 Z" fill="#f3ead2" stroke="${INK}" stroke-width="1.1"/>
         <circle cx="52.2" cy="54" r="1.5" fill="${INK}"/>
         <path d="M72.5 54 Q68 50.8 63.5 54 Q68 56.8 72.5 54 Z" fill="#f3ead2" stroke="${INK}" stroke-width="1.1"/>
         <circle cx="67.8" cy="54" r="1.5" fill="${INK}"/>`;
    case 'phoenix':
      return `<path d="M47 55.4 Q52 52.9 57 54.7 Q52 56 47 55.4 Z" fill="${INK}"/>
         <path d="M47 55.4 L44.6 53.8" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>
         <path d="M73 55.4 Q68 52.9 63 54.7 Q68 56 73 55.4 Z" fill="${INK}"/>
         <path d="M73 55.4 L75.4 53.8" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>`;
    case 'round':
      return `<circle cx="52.2" cy="54" r="4" fill="#f3ead2" stroke="${INK}" stroke-width="1.5"/>
         <circle cx="52.2" cy="54" r="1.9" fill="${INK}"/>
         <circle cx="67.8" cy="54" r="4" fill="#f3ead2" stroke="${INK}" stroke-width="1.5"/>
         <circle cx="67.8" cy="54" r="1.9" fill="${INK}"/>`;
    case 'sharp':
      return `<path d="M47 54.6 L56.8 53" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/>
         <circle cx="52.4" cy="54" r="1.1" fill="${INK}"/>
         <path d="M73 54.6 L63.2 53" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/>
         <circle cx="67.6" cy="54" r="1.1" fill="${INK}"/>`;
    case 'droopy':
      return `<path d="M47.5 53.4 Q52 51.4 56.5 54.4 Q52 56.4 47.5 53.4 Z" fill="#f3ead2" stroke="${INK}" stroke-width="1.1"/>
         <circle cx="52.4" cy="54" r="1.4" fill="${INK}"/>
         <path d="M72.5 53.4 Q68 51.4 63.5 54.4 Q68 56.4 72.5 53.4 Z" fill="#f3ead2" stroke="${INK}" stroke-width="1.1"/>
         <circle cx="67.6" cy="54" r="1.4" fill="${INK}"/>`;
    default:
      // wide 圆睁
      return `<path d="M47 54.2 Q52 49.8 57 54.2 Q52 58.4 47 54.2 Z" fill="#f3ead2" stroke="${INK}" stroke-width="1.3"/>
         <circle cx="52" cy="54.2" r="1.9" fill="${INK}"/>
         <path d="M73 54.2 Q68 49.8 63 54.2 Q68 58.4 73 54.2 Z" fill="#f3ead2" stroke="${INK}" stroke-width="1.3"/>
         <circle cx="68" cy="54.2" r="1.9" fill="${INK}"/>`;
  }
}

/** 口五式：厉 / 温 / 平 / 抿 / 微噘 */
function mouthSvg(style: string): string {
  switch (style) {
    case 'fierce':
      return `<path d="M54 69.5 Q60 67 66 69.5" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`;
    case 'calm':
      return `<path d="M54.5 68.5 Q60 71 65.5 68.5" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`;
    case 'pursed':
      return `<path d="M56.8 69 Q60 67.8 63.2 69" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`;
    case 'thin':
      return `<path d="M55.5 69.4 Q60 70.6 64.5 69.4" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>`;
    default:
      return `<path d="M54.5 69 L65.5 69" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`;
  }
}

/** 黄巾裹首：张角等黄巾渠帅 */
function yellowScarfSvg(): string {
  return `
    <path d="M37 47 Q34 21 60 19 Q86 21 83 47 Q60 37 37 47 Z" fill="#d4a017" stroke="${INK}" stroke-width="1.8"/>
    <path d="M42 30 Q60 24 78 30" fill="none" stroke="${INK}" stroke-width="1.1" opacity="0.35"/>
    <path d="M45 38 Q60 32 75 38" fill="none" stroke="${INK}" stroke-width="1" opacity="0.28"/>
    <circle cx="82" cy="44" r="4.2" fill="#d4a017" stroke="${INK}" stroke-width="1.4"/>
    <path d="M84.5 47 q8 12 4 25" fill="none" stroke="#d4a017" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M80.5 48 q5 10 2 19" fill="none" stroke="#c8930f" stroke-width="2.6" stroke-linecap="round"/>`;
}

/** 布巾裹首：悍将/群力争锋，带侧结飘带，布色随哈希 */
function clothWrapSvg(color: string): string {
  return `
    <path d="M38 46 Q36 22 60 20 Q84 22 82 46 Q60 37 38 46 Z" fill="${color}" stroke="${INK}" stroke-width="1.8"/>
    <path d="M43 31 Q60 26 77 31" fill="none" stroke="${INK}" stroke-width="1" opacity="0.3"/>
    <circle cx="81" cy="43" r="4" fill="${color}" stroke="${INK}" stroke-width="1.4"/>
    <path d="M83.5 46 q7 11 3 23" fill="none" stroke="${color}" stroke-width="3.2" stroke-linecap="round"/>`;
}

/** 束发插簪：不冠不巾，顶髻横簪 */
function topknotSvg(): string {
  return `
    <path d="M45 34 Q46 24 60 23 Q74 24 75 34 Z" fill="#2f2a20" stroke="${INK}" stroke-width="1.4"/>
    <ellipse cx="60" cy="21" rx="7" ry="5.5" fill="#2f2a20" stroke="${INK}" stroke-width="1.4"/>
    <path d="M49 20 L71 17.5" stroke="#8a6a3a" stroke-width="2.2" stroke-linecap="round"/>`;
}

/** 盔后雉羽：吕布（画在盔前，羽根没入盔体） */
function pheasantPlumesSvg(): string {
  return `
    <path d="M52 26 Q43 12 29 4 Q33 15 42 24 Q47 28 52 26 Z" fill="#a5713c" stroke="${INK}" stroke-width="1.1"/>
    <path d="M68 26 Q77 12 91 4 Q87 15 78 24 Q73 28 68 26 Z" fill="#a5713c" stroke="${INK}" stroke-width="1.1"/>
    <path d="M45 16 L38 12.5 M48 20 L41 17.5 M75 16 L82 12.5 M72 20 L79 17.5" stroke="${INK}" stroke-width="0.8" opacity="0.45" fill="none"/>`;
}

/** 羽扇：诸葛亮（左下方执扇，不与右下角俘虏/在野印记相碰） */
function fanSvg(): string {
  return `
    <g>
      <ellipse cx="24" cy="62" rx="12" ry="16" transform="rotate(-12 24 62)" fill="#efe8d2" stroke="${INK}" stroke-width="1.4"/>
      <path d="M26 76 L17 53 M26 76 L23 47.5 M26 76 L31 50.5" fill="none" stroke="${INK}" stroke-width="0.8" opacity="0.4"/>
      <path d="M26 77 L28 97" stroke="#6b4a2a" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M28 97 q4 3.5 2 8.5" fill="none" stroke="${SEAL_RED}" stroke-width="2" stroke-linecap="round"/>
    </g>`;
}

/** 白毛领：马超（披于袍服护肩之上） */
function furCollarSvg(): string {
  return `
    <path d="M26 100 Q32 90 41 94 Q47 87 55 92 Q60 87 65 92 Q73 87 79 94 Q88 90 94 100 L94 108 Q60 96 26 108 Z" fill="#e9e3d3" stroke="${INK}" stroke-width="1.4"/>
    <path d="M38 97 q3 -3 6 0 M56 95 q3 -3 6 0 M74 97 q3 -3 6 0" fill="none" stroke="${INK}" stroke-width="0.8" opacity="0.35"/>`;
}

/** 盔体：dome+band+铆钉，缨色与材质由调用方传入 */
function helmetSvg(helm: string, plume: string | null, crest: boolean): string {
  return `
    ${crest ? `<path d="M60 21 L56.5 7 Q60 2.5 63.5 7 Z" fill="${GOLD}" stroke="${INK}" stroke-width="1.3"/>` : ''}
    <path d="M39 43 Q38 19 60 17 Q82 19 81 43 Z" fill="${helm}" stroke="${INK}" stroke-width="1.8"/>
    <rect x="35" y="41" width="50" height="6.5" rx="2.5" fill="#5b5443" stroke="${INK}" stroke-width="1.6"/>
    <circle cx="60" cy="27" r="2" fill="${GOLD}" opacity="0.9"/>
    <circle cx="48" cy="32.5" r="1.6" fill="${GOLD}" opacity="0.7"/>
    <circle cx="72" cy="32.5" r="1.6" fill="${GOLD}" opacity="0.7"/>
    ${
      plume
        ? crest
          ? `<path d="M62 12 Q76 5 87 12 Q76 11 68 17 Z" fill="${plume}" stroke="#7e2b1c" stroke-width="1"/>
      <path d="M62 15 Q72 12 80 18 Q71 17 66 21 Z" fill="#c2543a" stroke="#7e2b1c" stroke-width="0.8" opacity="0.9"/>`
          : `<path d="M61 15 Q70 10 78 14 Q70 14 65 18.5 Z" fill="${plume}" stroke="${INK}" stroke-width="0.9" opacity="0.9"/>`
        : ''
    }
    <path d="M39 43 L36 60 L43 57 L44 45 Z" fill="#5b5443" stroke="${INK}" stroke-width="1.4"/>
    <path d="M81 43 L84 60 L77 57 L76 45 Z" fill="#5b5443" stroke="${INK}" stroke-width="1.4"/>`;
}

function headgearSvg(arch: Arch, h: number, sig: Signature = {}): string {
  if (sig.headgear === 'yellowScarf') return yellowScarfSvg();
  if (sig.headgear === 'wrap') return clothWrapSvg('#6b4a2a');
  if (arch === 'civil') {
    // 展开双翅的正经纱帽
    return `
      <rect x="15" y="35" width="27" height="7" rx="3.5" fill="#33302a" stroke="${INK}" stroke-width="1.6"/>
      <rect x="78" y="35" width="27" height="7" rx="3.5" fill="#33302a" stroke="${INK}" stroke-width="1.6"/>
      <path d="M44 42 Q43 25 60 24 Q77 25 76 42 L76 45.5 L44 45.5 Z" fill="#33302a" stroke="${INK}" stroke-width="1.8"/>
      <path d="M52 25 Q60 16 68 25 Z" fill="#33302a" stroke="${INK}" stroke-width="1.4"/>
      <rect x="44" y="41" width="32" height="3.6" fill="${GOLD}" opacity="0.85"/>`;
  }
  if (arch === 'strategist') {
    // 纶巾：裹帛、侧结、飘带；巾色可被史载特征改写
    const silk = sig.silk ?? SILKS[(h >>> 5) % SILKS.length];
    const pin = (h & 8) === 0;
    return `
      <path d="M39 45 Q36 23 60 21 Q84 23 81 45 Q60 36 39 45 Z" fill="${silk}" stroke="${INK}" stroke-width="1.8"/>
      <path d="M45 31 Q60 26 75 31" fill="none" stroke="${INK}" stroke-width="1.1" opacity="0.4"/>
      <path d="M50 38 Q60 34 70 38" fill="none" stroke="${INK}" stroke-width="1" opacity="0.3"/>
      <circle cx="80" cy="43" r="4" fill="${silk}" stroke="${INK}" stroke-width="1.4"/>
      ${pin ? `<circle cx="80" cy="43" r="1.8" fill="${GOLD}"/>` : ''}
      <path d="M82.5 46 q7 12 3 24" fill="none" stroke="${silk}" stroke-width="3.4" stroke-linecap="round"/>
      <path d="M78.5 47 q4 10 1 18" fill="none" stroke="${silk}" stroke-width="2.6" stroke-linecap="round" opacity="0.9"/>`;
  }
  if (arch === 'champion') {
    // 猛将：盔制一律，材质与缨色随哈希
    return helmetSvg(HELMS[(h >>> 21) % HELMS.length], PLUMES[(h >>> 23) % PLUMES.length], true);
  }
  // 悍将/群雄四式：盔 / 抹额 / 布巾 / 束发插簪
  const variant = (h >>> 19) % 4;
  if (variant === 0) return helmetSvg(HELMS[(h >>> 21) % HELMS.length], PLUMES[(h >>> 23) % PLUMES.length], false);
  if (variant === 1) {
    const band = BANDS[(h >>> 25) % BANDS.length];
    return `
      <path d="M42 40 Q43 26 60 24 Q77 26 78 40 Z" fill="#2f2a20" stroke="${INK}" stroke-width="1.4"/>
      <rect x="39" y="38" width="42" height="9" rx="3" fill="${band}" stroke="${INK}" stroke-width="1.6"/>
      <circle cx="81" cy="42.5" r="4.4" fill="${band}" stroke="${INK}" stroke-width="1.4"/>
      <path d="M84.5 45.5 q9 7 7 19" fill="none" stroke="${band}" stroke-width="3" stroke-linecap="round"/>`;
  }
  if (variant === 2) return clothWrapSvg(BANDS[(h >>> 25) % BANDS.length]);
  return topknotSvg();
}

/** 女将长发：后发衬于袍后、两缕垂肩（画在袍服之前，自肩侧露出） */
function femaleHairBackSvg(): string {
  return `
    <path d="M37 46 Q32 72 39 99 L49 96 Q43 71 46 49 Z" fill="${HAIR}" stroke="${INK}" stroke-width="1.4"/>
    <path d="M83 46 Q88 72 81 99 L71 96 Q77 71 74 49 Z" fill="${HAIR}" stroke="${INK}" stroke-width="1.4"/>
    <path d="M36 52 Q34 22 60 19 Q86 22 84 52 Q84 68 77 76 L43 76 Q36 68 36 52 Z" fill="${HAIR}" stroke="${INK}" stroke-width="1.6"/>`;
}

/** 女式发盖：覆头顶、发际过额（各髻式共用底发） */
function femaleHairCapSvg(): string {
  return `<path d="M42 42 Q40 24 60 21 Q80 24 78 42 Q60 33 42 42 Z" fill="${HAIR}" stroke="${INK}" stroke-width="1.4"/>`;
}

/** 女将首服三式：武字原型——女盔红缨 / 束发金冠 / 抹额高髻；文职原型——高髻步摇 / 双鬟垂带 / 低髻垂绢 */
function femaleHeadgearSvg(arch: Arch, h: number): string {
  const orn = ORNAMENTS[(h >>> 27) % ORNAMENTS.length];
  const cap = femaleHairCapSvg();
  const martial = arch === 'champion' || arch === 'warrior';
  // 武字原型另取哈希位：避免女将们首服扎堆同一式
  const variant = (h >>> (martial ? 23 : 19)) % 3;
  if (martial) {
    if (variant === 0) return helmetSvg(HELMS[(h >>> 21) % HELMS.length], SEAL_RED, false);
    if (variant === 1) {
      // 束发金冠，冠侧红缨
      return `${cap}
        <ellipse cx="60" cy="16" rx="6.5" ry="5.5" fill="${HAIR}" stroke="${INK}" stroke-width="1.4"/>
        <rect x="49" y="24.5" width="22" height="6" rx="3" fill="${GOLD}" stroke="${INK}" stroke-width="1.4"/>
        <path d="M71 27 q9 -3 13 -11" fill="none" stroke="${SEAL_RED}" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M69 30.5 q7 -1 10 -6" fill="none" stroke="#c2543a" stroke-width="1.8" stroke-linecap="round"/>`;
    }
    // 抹额高髻：布带横抹额头，髻高于顶
    const band = BANDS[(h >>> 25) % BANDS.length];
    return `${cap}
      <ellipse cx="60" cy="16.5" rx="7.5" ry="6.5" fill="${HAIR}" stroke="${INK}" stroke-width="1.4"/>
      <path d="M42.5 38 Q60 30.5 77.5 38 L77.5 43.5 Q60 36.5 42.5 43.5 Z" fill="${band}" stroke="${INK}" stroke-width="1.4"/>`;
  }
  if (variant === 0) {
    // 高髻横簪，步摇垂于簪头之侧
    return `${cap}
      <ellipse cx="60" cy="16" rx="8.5" ry="7" fill="${HAIR}" stroke="${INK}" stroke-width="1.4"/>
      <path d="M48.5 15 L73 11.5" stroke="${GOLD}" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M73 12.5 q3.5 7 -0.5 12.5" fill="none" stroke="${orn}" stroke-width="1.2"/>
      <circle cx="72.3" cy="26" r="1.8" fill="${orn}" stroke="${INK}" stroke-width="0.7"/>`;
  }
  if (variant === 1) {
    // 双鬟垂带：两侧环髻，鬓带飘垂
    return `${cap}
      <ellipse cx="45.5" cy="21" rx="7" ry="6" fill="${HAIR}" stroke="${INK}" stroke-width="1.4"/>
      <ellipse cx="74.5" cy="21" rx="7" ry="6" fill="${HAIR}" stroke="${INK}" stroke-width="1.4"/>
      <path d="M45.5 27 q-4 8 -1 15 M45.5 27 q3 7 1.5 13" fill="none" stroke="${orn}" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M74.5 27 q4 8 1 15 M74.5 27 q-3 7 -1.5 13" fill="none" stroke="${orn}" stroke-width="1.8" stroke-linecap="round"/>`;
  }
  // 低髻垂绢：帛带自鬓侧垂落
  return `${cap}
    <ellipse cx="60" cy="19" rx="7.5" ry="6" fill="${HAIR}" stroke="${INK}" stroke-width="1.4"/>
    <path d="M44.5 30 q-6.5 13 -3.5 27" fill="none" stroke="${orn}" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M75.5 30 q6.5 13 3.5 27" fill="none" stroke="${orn}" stroke-width="2.2" stroke-linecap="round"/>`;
}

/** 金珰：女将耳珰，缀于耳垂之下 */
function earringSvg(earOff: number): string {
  return `
    <circle cx="${60 - earOff}" cy="63.6" r="1.5" fill="${GOLD}" stroke="${INK}" stroke-width="0.6"/>
    <circle cx="${60 + earOff}" cy="63.6" r="1.5" fill="${GOLD}" stroke="${INK}" stroke-width="0.6"/>`;
}

/** 生成武将 SVG 肖像（viewBox 120×120，外部以 CSS 控制尺寸） */
export function portraitSVG(g: General, opts: PortraitOpts = {}): string {
  const art = opts.art ? portraitAsset(g.id) : undefined;
  const h = hash(`${g.id}:${g.name}`);
  const sig = SIGNATURES[g.id] ?? {};
  // 武职造型独立于搜索事件的文武判定，避免高智统兵将领被画成文吏。
  const arch = ARMORED.has(g.id) ? 'champion' : generalArchetype(g);
  const mood = opts.mood ?? 'normal';
  const female = g.female === true || FEMALE_GENERAL_IDS.has(g.id);
  const skin = sig.skin ?? SKINS[(h >>> 6) % SKINS.length];
  const robe = opts.color ?? '#77705e';
  const trim = arch === 'champion' ? GOLD : '#d8cba6';
  const birth = BIRTH_YEARS[g.id];
  const year = Math.max(opts.year ?? g.debutYear, g.debutYear);
  const age = birth && year >= birth ? year - birth : undefined;
  const beardColor = sig.beardColor ?? (age !== undefined && age >= 50 ? BEARD_GRAY : BEARD_DARK);
  const beard = age !== undefined && age < 23 ? 'none' : sig.beard ?? beardKindOf(g, arch, h);
  const fierce = !female && g.war >= 85;
  const calm = female ? true : arch === 'civil' || arch === 'strategist';

  // 脸/鼻/眉/目/口：史载特征优先，否则哈希取式
  const faceIdx = sig.face === 'wide' ? 4 : (h >>> 1) % FACES.length;
  const face = sig.fat
    ? `<ellipse cx="60" cy="56" rx="22.5" ry="21.5" fill="${skin}" stroke="${INK}" stroke-width="1.8"/>`
    : FACES[faceIdx].svg(skin);
  // 女将不取蒜头鼻，只配秀气三式
  const nose = female ? noseSvg([0, 2, 3][(h >>> 4) % 3], skin) : noseSvg((h >>> 4) % 4, skin);
  const browStyle =
    sig.brows ??
    (female
      ? ['soft', 'thin', 'calm'][(h >>> 10) % 3]
      : fierce
        ? ['fierce', 'sword', 'thick'][(h >>> 10) % 3]
        : calm
          ? ['calm', 'thin'][(h >>> 10) % 2]
          : ['calm', 'sword', 'thick', 'thin'][(h >>> 10) % 4]);
  const brow = browSvg(browStyle);
  const eyeStyle =
    sig.eyes ??
    (female
      ? ['calm', 'round', 'phoenix', 'droopy'][(h >>> 8) % 4]
      : fierce
        ? ['fierce', 'wide', 'sharp'][(h >>> 8) % 3]
        : calm
          ? ['calm', 'droopy'][(h >>> 8) % 2]
          : ['calm', 'droopy', 'wide', 'round'][(h >>> 8) % 4]);
  const eye = eyeSvg(eyeStyle);
  const mouth = female
    ? mouthSvg(['calm', 'thin', 'pursed'][(h >>> 12) % 3])
    : mouthSvg(fierce ? 'fierce' : calm ? 'calm' : ['flat', 'pursed', 'thin'][(h >>> 12) % 3]);

  // 袍服与护肩
  const pauldrons =
    arch === 'champion'
      ? `<path d="M20 101 Q30 92 41 96 L38 105 Q29 101 23 106 Z" fill="${GOLD}" stroke="${INK}" stroke-width="1.5"/>
         <path d="M100 101 Q90 92 79 96 L82 105 Q91 101 97 106 Z" fill="${GOLD}" stroke="${INK}" stroke-width="1.5"/>`
      : '';

  const scar = !female && fierce && (h % 7) === 0
    ? `<path d="M70 46 L74 58" stroke="${SEAL_RED}" stroke-width="1.6" opacity="0.75" stroke-linecap="round"/>`
    : '';

  // 耳位随脸型外移（距脸中线的半宽）；大耳（刘备）放大
  // 耳位随脸型外移（距脸中线的半宽）；大耳（刘备）外扩放大，需露出脸缘
  const earOff = (sig.fat ? 22.5 : FACES[faceIdx].ear) + (sig.bigEars ? 1.8 : 0);
  const earRx = sig.bigEars ? 5.6 : 3.2;
  const earRy = sig.bigEars ? 10 : 5;

  // 袍服轮廓：董卓肥硕加宽
  const robePath = sig.fat
    ? 'M2 120 L12 96 Q60 76 108 96 L118 120 Z'
    : 'M12 120 L19 100 Q60 84 101 100 L108 120 Z';
  const neckPath = sig.fat
    ? 'M50 70 L50 90 L70 90 L70 70 Z'
    : 'M53 70 L53 90 L67 90 L67 70 Z';

  const moodMark =
    mood === 'captive'
      ? `<rect x="88" y="92" width="24" height="24" rx="4" fill="${SEAL_RED}" opacity="0.92"/>
         <text x="100" y="109.5" text-anchor="middle" font-size="15" fill="#f0e2c4">囚</text>`
      : mood === 'free'
        ? `<rect x="88" y="92" width="24" height="24" rx="4" fill="#5c6650" opacity="0.9"/>
           <text x="100" y="109.5" text-anchor="middle" font-size="15" fill="#e9e2c8">隐</text>`
        : '';

  return `<svg class="portrait-svg" viewBox="0 0 120 120" role="img" aria-label="${escapeHtml(g.name)}像" xmlns="http://www.w3.org/2000/svg">
    <rect width="120" height="120" rx="10" fill="${opts.color ?? '#e7dcbd'}"/>
    <path d="M10 22 q8 -10 18 -4 q-8 -1 -11 5 q-4 6 2 9" fill="none" stroke="${INK}" stroke-width="1.4" opacity="0.08"/>
    <path d="M110 98 q-8 10 -18 4 q8 1 11 -5 q4 -6 -2 -9" fill="none" stroke="${INK}" stroke-width="1.4" opacity="0.08"/>
    ${female ? femaleHairBackSvg() : ''}
    <path d="${neckPath}" fill="${skin}" stroke="${INK}" stroke-width="1.4"/>
    <path d="${robePath}" fill="${robe}" stroke="${INK}" stroke-width="2"/>
    <path d="${robePath}" fill="${INK}" opacity="0.16"/>
    ${pauldrons}
    ${sig.fur ? furCollarSvg() : ''}
    <path d="M49 91.5 L60 106 L71 91.5" fill="none" stroke="${trim}" stroke-width="4"/>
    <path d="M52.5 90 L60 100.5 L67.5 90" fill="none" stroke="${INK}" stroke-width="1.2" opacity="0.55"/>
    ${face}
    <ellipse cx="${60 - earOff}" cy="57" rx="${earRx}" ry="${earRy}" fill="${skin}" stroke="${INK}" stroke-width="1.4"/>
    <ellipse cx="${60 + earOff}" cy="57" rx="${earRx}" ry="${earRy}" fill="${skin}" stroke="${INK}" stroke-width="1.4"/>
    ${female ? earringSvg(earOff) : beardSvg(beard, beardColor)}
    ${brow}
    ${eye}
    ${
      sig.eyepatch
        ? `<path d="M72.8 50.6 L80.5 44.5" stroke="#26221a" stroke-width="2.6" stroke-linecap="round"/>
           <ellipse cx="67.8" cy="54.2" rx="6.6" ry="5.8" fill="#26221a" stroke="${INK}" stroke-width="1.2"/>`
        : ''
    }
    ${nose}
    ${mouth}
    ${scar}
    ${female && arch !== 'champion' && arch !== 'warrior' ? `<circle cx="60" cy="42" r="1.3" fill="${SEAL_RED}" opacity="0.85"/>` : ''}
    ${sig.pheasant ? pheasantPlumesSvg() : ''}
    ${female ? femaleHeadgearSvg(arch, h) : headgearSvg(arch, h, sig)}
    ${sig.fan ? fanSvg() : ''}
    ${art ? `<image style="filter:brightness(.94) saturate(1.1)" data-portrait-art="${escapeHtml(g.id)}" href="${escapeHtml(art.src)}" x="0" y="0" width="120" height="120" preserveAspectRatio="xMidYMid slice"/>` : ''}
    ${mood === 'captive' ? '<rect width="120" height="120" rx="10" fill="#3a3a3a" opacity="0.22"/>' : ''}
    ${moodMark}
    <rect class="portrait-frame" x="3.5" y="3.5" width="113" height="113" rx="8" fill="none" stroke="${INK}" stroke-width="1.6" opacity="0.4"/>
  </svg>`;
}

/** 带装裱边框的头像（列表、弹窗、单挑通用） */
export function avatarHTML(
  g: General,
  color: string | null,
  px: number,
  cls = '',
  mood: PortraitMood = moodOf(g),
  opts: PortraitOpts = {},
): string {
  return `<span class="avatar mood-${mood} ${cls}" style="width:${px}px;height:${px}px;--av:${color ?? 'var(--line)'}">${portraitSVG(g, { ...opts, color, mood })}</span>`;
}
