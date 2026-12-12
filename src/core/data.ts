import { City, Faction, FactionId, General, GameState, NodeKind, RankDef, RankId, SkillDef, TreasureDef, TreasureState } from './types';
import { Rng } from './rng';

export const SKILLS: Record<string, SkillDef> = {
  wushuang: { id: 'wushuang', name: '无双', desc: '单挑中造成伤害 +25%' },
  liannu: { id: 'liannu', name: '连弩', desc: '攻城/野战进攻时战力 +12%' },
  huoji: { id: 'huoji', name: '火计', desc: '进攻时战力 +18%（领队智力均低于70则减半为 -5%）' },
  fubing: { id: 'fubing', name: '伏兵', desc: '守城时战力 +15%' },
  guli: { id: 'guli', name: '鼓舞', desc: '军队士气加成效果 +10%' },
};

// ---------- 官职阶梯（汉末军职取通称；官职决定指挥上限与月俸） ----------

export const RANK_LADDER: RankDef[] = [
  { id: 'common', name: '白身', cap: 0, salary: 0, merit: 0 },
  { id: 'duwei', name: '都尉', cap: 5000, salary: 1, merit: 0 },
  { id: 'xiaowei', name: '校尉', cap: 8000, salary: 3, merit: 8 },
  { id: 'qianjiang', name: '偏将军', cap: 11000, salary: 5, merit: 20 },
  { id: 'puluo', name: 'puluo将军', cap: 15000, salary: 8, merit: 40 },
  { id: 'grand', name: '大将军', cap: 22000, salary: 14, merit: 70 },
];

export const RANKS: Record<RankId, RankDef> = Object.fromEntries(RANK_LADDER.map((r) => [r.id, r]));

/** 在任武将按统率定初授官职（在野为白身，登用时补授） */
export function initialRankFor(lead: number): RankId {
  if (lead >= 88) return 'qianjiang';
  if (lead >= 78) return 'xiaowei';
  return 'duwei';
}

/** 上一级官职（已至大将军 → null） */
export function nextRankOf(id: RankId): RankDef | null {
  const i = RANK_LADDER.findIndex((r) => r.id === id);
  return i >= 0 && i < RANK_LADDER.length - 1 ? RANK_LADDER[i + 1] : null;
}

// ---------- 宝物配表（名称与典故均为公有领域素材） ----------

export const TREASURES: Record<string, TreasureDef> = {
  qinglong: {
    id: 'qinglong', name: '青龙偃月刀', kind: 'blade', rarity: 'legend',
    effects: { war: 9, lead: 2 },
    desc: '武力+9 统率+2',
    lore: '重八十二斤，冷艳锯出鞘，天下武将莫不名寒。',
  },
  redhare: {
    id: 'redhare', name: '赤兔马', kind: 'horse', rarity: 'legend',
    effects: { war: 7, lead: 4 },
    desc: '武力+7 统率+4',
    lore: '人中吕布，马中赤兔。日行千里，追击无敌。',
  },
  yuxi: {
    id: 'yuxi', name: '传国玉玺', kind: 'jade', rarity: 'legend',
    effects: { pol: 7, int: 2 },
    desc: '政治+7 智力+2',
    lore: '受命于天，既寿永昌。得玺者，群雄讨之。',
  },
  heshibi: {
    id: 'heshibi', name: '和氏璧', kind: 'jade', rarity: 'legend',
    effects: { pol: 6 },
    desc: '政治+6',
    lore: '完整无缺，价值十五城，见者识其贵。',
  },
  yitian: {
    id: 'yitian', name: '倚天剑', kind: 'sword', rarity: 'epic',
    effects: { war: 7 },
    desc: '武力+7',
    lore: '倚天出鞘，专斩国贼。王允借之，董卓授首。',
  },
  shemao: {
    id: 'shemao', name: '丈八蛇矛', kind: 'spear', rarity: 'epic',
    effects: { war: 6 },
    desc: '武力+6',
    lore: '蛇矛并举，当阳桥上一喝，退曹家百万兵。',
  },
  hufu: {
    id: 'hufu', name: '虎符', kind: 'tally', rarity: 'epic',
    effects: { lead: 6 },
    desc: '统率+6',
    lore: '符分两半，合符乃可征发一军；兵权在握，威加三军。',
  },
  sunzi: {
    id: 'sunzi', name: '孙子兵法', kind: 'book', rarity: 'epic',
    effects: { int: 5, lead: 3 },
    desc: '智力+5 统率+3',
    lore: '兵者，诡道也。知彼知己，百战不殆。',
  },
  shezhou: {
    id: 'shezhou', name: '犀甲', kind: 'armor', rarity: 'epic',
    effects: { lead: 3, war: 3 },
    desc: '统率+3 武力+3',
    lore: '七层犀甲复合而成，箭石不能伤。',
  },
  qinggang: {
    id: 'qinggang', name: '青釭剑', kind: 'sword', rarity: 'rare',
    effects: { war: 5, pol: 3 },
    desc: '武力+5 政治+3',
    lore: '古之青釭，吹毛断发，历代表其锋锐。',
  },
  qingping: {
    id: 'qingping', name: '尉缭子', kind: 'book', rarity: 'rare',
    effects: { lead: 5 },
    desc: '统率+5',
    lore: '古之兵书，练兵治军之法，将兵者所当究心。',
  },
  luzhulu: {
    id: 'luzhulu', name: '夜光杯', kind: 'vessel', rarity: 'rare',
    effects: { pol: 3, int: 2 },
    desc: '政治+3 智力+2',
    lore: '白玉雕成，夜间发光，置酒于中，洞见毫发。',
  },
};

// 宝物埋藏地（未出土前藏于城中，攻占或可待来者）
const TREASURE_PLACEMENTS: [string, string][] = [
  ['yitian', 'luoyang'],
  ['heshibi', 'luoyang'],
  ['redhare', 'changan'],
  ['yuxi', 'changan'],
  ['hufu', 'zhuo'],
  ['qinglong', 'xuchang'],
  ['qinggang', 'chenliu'],
  ['sunzi', 'chengdu'],
  ['shezhou', 'wancheng'],
  ['shemao', 'xiangyang'],
  ['luzhulu', 'jianye'],
  ['qingping', 'changsha'],
];

interface CitySeed {
  id: string;
  name: string;
  x: number;
  y: number;
  kind: NodeKind;
  size: number;
  owner: FactionId | null;
  commerce: number;
  agriculture: number;
  defense: number;
  gold: number;
  food: number;
  garrison: number;
  morale: number;
  population: number;
  mainId?: string; // 副城：所属主城
  yieldGold?: number; // 副城：每月输饷入主城
  yieldFood?: number;
  linkId?: string; // 港口：靠附之城
  trade?: number; // 港口：每月贸易饷银
}

// 184年（中平元年·黄巾之乱）舆图：25 城 + 5 副城 + 4 关隘 + 3 港口
// 城池可经营可称雄；副城附主城输粮饷、主城陷则俱陷；关隘扼 roads、守者得城防之利；
// 港口通海水、行水路奇袭、贸饷银入靠附之城。
const CITY_SEEDS: CitySeed[] = [
  // ----- 冀州、河朔 -----
  { id: 'zhuo', name: '邺', x: 870, y: 150, kind: 'city', size: 4, owner: 'yuan', commerce: 380, agriculture: 420, defense: 160, gold: 1200, food: 2600, garrison: 10000, morale: 70, population: 150000 },
  { id: 'ji', name: '汲', x: 840, y: 270, kind: 'city', size: 3, owner: 'yuan', commerce: 260, agriculture: 300, defense: 110, gold: 700, food: 1600, garrison: 7000, morale: 70, population: 80000 },
  { id: 'pingyuan', name: '平原', x: 979, y: 207, kind: 'city', size: 3, owner: 'yuan', commerce: 240, agriculture: 280, defense: 100, gold: 600, food: 1500, garrison: 6000, morale: 68, population: 75000 },
  { id: 'nanpi', name: '南皮', x: 1035, y: 168, kind: 'city', size: 2, owner: null, commerce: 220, agriculture: 260, defense: 90, gold: 500, food: 1200, garrison: 2200, morale: 60, population: 50000 },
  { id: 'jinyang', name: '晋阳', x: 748, y: 104, kind: 'city', size: 3, owner: null, commerce: 250, agriculture: 290, defense: 120, gold: 620, food: 1450, garrison: 4800, morale: 60, population: 72000 },
  // ----- 青州、淮北 -----
  { id: 'beihai', name: '北海', x: 1120, y: 265, kind: 'city', size: 2, owner: 'kong', commerce: 220, agriculture: 240, defense: 80, gold: 500, food: 1200, garrison: 4000, morale: 60, population: 45000 },
  { id: 'langya', name: '琅琊', x: 1185, y: 335, kind: 'city', size: 2, owner: 'kong', commerce: 230, agriculture: 260, defense: 85, gold: 520, food: 1250, garrison: 4200, morale: 60, population: 48000 },
  { id: 'xiaopei', name: '小沛', x: 1030, y: 400, kind: 'city', size: 3, owner: 'liu', commerce: 240, agriculture: 280, defense: 100, gold: 500, food: 1200, garrison: 5000, morale: 78, population: 70000 },
  { id: 'xiapi', name: '下邳', x: 1092, y: 428, kind: 'city', size: 2, owner: 'liu', commerce: 230, agriculture: 270, defense: 90, gold: 520, food: 1250, garrison: 4500, morale: 75, population: 52000 },
  { id: 'shouchun', name: '寿春', x: 975, y: 480, kind: 'city', size: 3, owner: null, commerce: 260, agriculture: 300, defense: 120, gold: 650, food: 1500, garrison: 5000, morale: 60, population: 78000 },
  // ----- 豫州、司隶 -----
  { id: 'chenliu', name: '陈留', x: 930, y: 360, kind: 'city', size: 3, owner: 'cao', commerce: 300, agriculture: 340, defense: 120, gold: 800, food: 1800, garrison: 7000, morale: 75, population: 90000 },
  { id: 'xuchang', name: '许昌', x: 850, y: 450, kind: 'city', size: 4, owner: 'cao', commerce: 360, agriculture: 400, defense: 150, gold: 1000, food: 2200, garrison: 8000, morale: 75, population: 130000 },
  { id: 'luoyang', name: '洛阳', x: 760, y: 360, kind: 'city', size: 5, owner: 'han', commerce: 520, agriculture: 430, defense: 260, gold: 3000, food: 5000, garrison: 15000, morale: 55, population: 200000 },
  { id: 'changan', name: '长安', x: 619, y: 384, kind: 'city', size: 5, owner: 'han', commerce: 460, agriculture: 380, defense: 230, gold: 2200, food: 3800, garrison: 12000, morale: 55, population: 170000 },
  { id: 'anding', name: '安定', x: 468, y: 332, kind: 'city', size: 2, owner: null, commerce: 210, agriculture: 250, defense: 90, gold: 480, food: 1150, garrison: 2200, morale: 60, population: 46000 },
  // ----- 荆襄 -----
  { id: 'wancheng', name: '宛', x: 700, y: 470, kind: 'city', size: 3, owner: 'huangjin', commerce: 280, agriculture: 300, defense: 120, gold: 800, food: 1600, garrison: 8000, morale: 55, population: 85000 },
  { id: 'xiangyang', name: '襄阳', x: 800, y: 600, kind: 'city', size: 4, owner: 'huangjin', commerce: 340, agriculture: 380, defense: 160, gold: 1000, food: 2200, garrison: 9000, morale: 60, population: 120000 },
  { id: 'jiangling', name: '江陵', x: 788, y: 688, kind: 'city', size: 3, owner: null, commerce: 260, agriculture: 300, defense: 115, gold: 650, food: 1500, garrison: 5000, morale: 60, population: 76000 },
  { id: 'jiangxia', name: '夏口', x: 952, y: 652, kind: 'city', size: 3, owner: null, commerce: 270, agriculture: 310, defense: 120, gold: 680, food: 1550, garrison: 5200, morale: 60, population: 80000 },
  { id: 'changsha', name: '长沙', x: 862, y: 748, kind: 'city', size: 3, owner: 'sun', commerce: 260, agriculture: 320, defense: 100, gold: 700, food: 1600, garrison: 6000, morale: 70, population: 70000 },
  { id: 'lingling', name: '零陵', x: 886, y: 822, kind: 'city', size: 2, owner: null, commerce: 210, agriculture: 250, defense: 85, gold: 460, food: 1100, garrison: 2000, morale: 60, population: 42000 },
  // ----- 扬州、江东 -----
  { id: 'jianye', name: '建业', x: 1094, y: 516, kind: 'city', size: 3, owner: 'sun', commerce: 300, agriculture: 320, defense: 110, gold: 900, food: 1800, garrison: 7000, morale: 70, population: 75000 },
  { id: 'wu', name: '吴', x: 1175, y: 590, kind: 'city', size: 2, owner: 'sun', commerce: 240, agriculture: 280, defense: 90, gold: 560, food: 1300, garrison: 4500, morale: 70, population: 52000 },
  // ----- 益州、汉中、凉州 -----
  { id: 'hanzhong', name: '汉中', x: 528, y: 458, kind: 'city', size: 3, owner: 'zhanglu', commerce: 240, agriculture: 300, defense: 130, gold: 600, food: 1500, garrison: 6000, morale: 65, population: 80000 },
  { id: 'chengdu', name: '成都', x: 389, y: 592, kind: 'city', size: 4, owner: 'liuyan', commerce: 380, agriculture: 450, defense: 150, gold: 1200, food: 2800, garrison: 8000, morale: 66, population: 150000 },
  // ----- 副城：附主城、输粮饷、主城陷则俱陷 -----
  { id: 'xinye', name: '新野', x: 742, y: 524, kind: 'fort', size: 1, owner: 'huangjin', commerce: 0, agriculture: 0, defense: 70, gold: 0, food: 0, garrison: 1800, morale: 60, population: 0, mainId: 'wancheng', yieldGold: 90, yieldFood: 180 },
  { id: 'guandu', name: '官渡', x: 806, y: 404, kind: 'fort', size: 1, owner: 'cao', commerce: 0, agriculture: 0, defense: 75, gold: 0, food: 0, garrison: 1800, morale: 60, population: 0, mainId: 'xuchang', yieldGold: 100, yieldFood: 200 },
  { id: 'gongan', name: '公安', x: 908, y: 696, kind: 'fort', size: 1, owner: null, commerce: 0, agriculture: 0, defense: 65, gold: 0, food: 0, garrison: 1500, morale: 55, population: 0, mainId: 'jiangxia', yieldGold: 80, yieldFood: 160 },
  { id: 'xiao', name: '小邾', x: 996, y: 352, kind: 'fort', size: 1, owner: 'liu', commerce: 0, agriculture: 0, defense: 70, gold: 0, food: 0, garrison: 1600, morale: 60, population: 0, mainId: 'xiaopei', yieldGold: 85, yieldFood: 170 },
  { id: 'hefei', name: '合肥', x: 1035, y: 545, kind: 'fort', size: 1, owner: null, commerce: 0, agriculture: 0, defense: 70, gold: 0, food: 0, garrison: 1600, morale: 60, population: 0, mainId: 'shouchun', yieldGold: 85, yieldFood: 170 },
  // ----- 关隘：扼住道路，守者得城防之利 -----
  { id: 'hangu', name: '函谷关', x: 688, y: 368, kind: 'pass', size: 1, owner: null, commerce: 0, agriculture: 0, defense: 300, gold: 0, food: 0, garrison: 3000, morale: 60, population: 0 },
  { id: 'wuguan', name: '武关', x: 726, y: 412, kind: 'pass', size: 1, owner: null, commerce: 0, agriculture: 0, defense: 280, gold: 0, food: 0, garrison: 2600, morale: 60, population: 0 },
  { id: 'jiange', name: '剑阁', x: 452, y: 520, kind: 'pass', size: 1, owner: null, commerce: 0, agriculture: 0, defense: 320, gold: 0, food: 0, garrison: 3200, morale: 60, population: 0 },
  { id: 'jingxing', name: '井陉关', x: 812, y: 122, kind: 'pass', size: 1, owner: null, commerce: 0, agriculture: 0, defense: 280, gold: 0, food: 0, garrison: 2600, morale: 60, population: 0 },
  // ----- 港口：通海水、行水路、贸饷银 -----
  { id: 'zhifu', name: '之罘', x: 1085, y: 145, kind: 'port', size: 1, owner: null, commerce: 0, agriculture: 0, defense: 55, gold: 0, food: 0, garrison: 1500, morale: 60, population: 0, linkId: 'beihai', trade: 110 },
  { id: 'jingkou', name: '京口', x: 1150, y: 545, kind: 'port', size: 1, owner: null, commerce: 0, agriculture: 0, defense: 60, gold: 0, food: 0, garrison: 1600, morale: 60, population: 0, linkId: 'jianye', trade: 130 },
  { id: 'yuhang', name: '余杭', x: 1158, y: 706, kind: 'port', size: 1, owner: null, commerce: 0, agriculture: 0, defense: 55, gold: 0, food: 0, garrison: 1400, morale: 60, population: 0, linkId: 'wu', trade: 100 },
];

// 陆路：关隘串在路中（a—关—a? 即 a—关—b，无直达路），副城另接主城与路两端（不阻路）
const EDGE_PAIRS: [string, string][] = [
  ['zhuo', 'ji'],
  ['zhuo', 'pingyuan'],
  ['zhuo', 'jingxing'],
  ['jingxing', 'jinyang'],
  ['zhuo', 'luoyang'],
  ['ji', 'pingyuan'],
  ['ji', 'luoyang'],
  ['pingyuan', 'nanpi'],
  ['nanpi', 'beihai'],
  ['beihai', 'zhifu'],
  ['beihai', 'langya'],
  ['langya', 'xiaopei'],
  ['langya', 'xiao'],
  ['chenliu', 'xuchang'],
  ['chenliu', 'luoyang'],
  ['chenliu', 'xiaopei'],
  ['chenliu', 'shouchun'],
  ['xuchang', 'luoyang'],
  ['xuchang', 'guandu'],
  ['guandu', 'luoyang'],
  ['xuchang', 'wancheng'],
  ['changan', 'anding'],
  ['changan', 'hangu'],
  ['hangu', 'luoyang'],
  ['luoyang', 'wuguan'],
  ['wuguan', 'wancheng'],
  ['wancheng', 'xiangyang'],
  ['wancheng', 'xinye'],
  ['xinye', 'xiangyang'],
  ['xiangyang', 'jiangling'],
  ['xiangyang', 'jiangxia'],
  ['jiangling', 'jiangxia'],
  ['jiangling', 'chengdu'],
  ['jiangxia', 'changsha'],
  ['jiangxia', 'gongan'],
  ['gongan', 'changsha'],
  ['changsha', 'lingling'],
  ['changan', 'hanzhong'],
  ['hanzhong', 'jiange'],
  ['jiange', 'chengdu'],
  ['xiaopei', 'xiapi'],
  ['xiaopei', 'xiao'],
  ['xiapi', 'jianye'],
  ['shouchun', 'jianye'],
  ['shouchun', 'hefei'],
  ['hefei', 'jianye'],
  ['jianye', 'wu'],
  ['jianye', 'jingkou'],
  ['wu', 'yuhang'],
];

// 海水路：港口之间可水行奇袭（渲染为曲线水程）
const WATER_EDGES: [string, string][] = [
  ['zhifu', 'jingkou'],
  ['jingkou', 'yuhang'],
];

interface GenSeed {
  id: string;
  name: string;
  faction: FactionId | null; // null = 在野
  lead: number;
  war: number;
  int: number;
  pol: number;
  charm: number; // 魅力
  skills: string[];
  loyalty?: number;
}

// 武将总表：势力在编 + 在野贤才（可搜索登用）。
// 184 年为简化抽象：董卓、刘表等尚未起势，与其麾下皆置在野；
// 袁绍、孔融、孙坚等略提前据日后根基，以成逐鹿之局。
const GEN_SEEDS: GenSeed[] = [
  // ----- 曹操（玩家）：陈留、许昌 -----
  { id: 'caocao', name: '曹操', faction: 'cao', lead: 96, war: 72, int: 91, pol: 94, charm: 82, skills: ['guli'] },
  { id: 'xiahoudun', name: '夏侯惇', faction: 'cao', lead: 89, war: 90, int: 60, pol: 70, charm: 70, skills: ['fubing'] },
  { id: 'xiahuiyuan', name: '夏侯渊', faction: 'cao', lead: 86, war: 88, int: 52, pol: 48, charm: 62, skills: [] },
  { id: 'caoren', name: '曹仁', faction: 'cao', lead: 85, war: 84, int: 64, pol: 58, charm: 72, skills: ['fubing'] },
  { id: 'caohong', name: '曹洪', faction: 'cao', lead: 78, war: 82, int: 54, pol: 48, charm: 60, skills: [] },
  { id: 'caoxiu', name: '曹休', faction: 'cao', lead: 70, war: 74, int: 58, pol: 50, charm: 58, skills: [] },
  { id: 'xunyu', name: '荀彧', faction: 'cao', lead: 62, war: 40, int: 96, pol: 98, charm: 88, skills: [] },
  // ----- 汉室：洛阳、长安 -----
  { id: 'luzhi', name: '卢植', faction: 'han', lead: 74, war: 58, int: 86, pol: 82, charm: 85, skills: [] },
  { id: 'huangfusong', name: '皇甫嵩', faction: 'han', lead: 88, war: 80, int: 74, pol: 68, charm: 78, skills: [] },
  { id: 'zhujun', name: '朱儁', faction: 'han', lead: 84, war: 86, int: 72, pol: 66, charm: 76, skills: [] },
  // ----- 黄巾：宛、襄阳 -----
  { id: 'zhangjiao', name: '张角', faction: 'huangjin', lead: 52, war: 34, int: 92, pol: 88, charm: 90, skills: [] },
  { id: 'zhangbao', name: '张宝', faction: 'huangjin', lead: 64, war: 66, int: 52, pol: 42, charm: 62, skills: [] },
  { id: 'zhangliang', name: '张梁', faction: 'huangjin', lead: 66, war: 68, int: 50, pol: 40, charm: 58, skills: [] },
  { id: 'sunzhong', name: '孙仲', faction: 'huangjin', lead: 72, war: 78, int: 54, pol: 42, charm: 55, skills: [] },
  { id: 'bucai', name: '卜己', faction: 'huangjin', lead: 74, war: 80, int: 52, pol: 40, charm: 52, skills: [] },
  { id: 'bocai', name: '波才', faction: 'huangjin', lead: 78, war: 82, int: 54, pol: 40, charm: 60, skills: [] },
  { id: 'chengyuanzhi', name: '程远志', faction: 'huangjin', lead: 56, war: 64, int: 36, pol: 26, charm: 40, skills: [] },
  { id: 'dengmao', name: '邓茂', faction: 'huangjin', lead: 54, war: 62, int: 34, pol: 24, charm: 38, skills: [] },
  { id: 'hanzhong', name: '韩忠', faction: 'huangjin', lead: 66, war: 74, int: 50, pol: 38, charm: 50, skills: [] },
  { id: 'zhangnan', name: '张南', faction: 'huangjin', lead: 62, war: 70, int: 46, pol: 36, charm: 48, skills: [] },
  { id: 'zhoucang', name: '周仓', faction: 'huangjin', lead: 60, war: 72, int: 42, pol: 30, charm: 62, skills: [] },
  // ----- 袁绍 -----
  { id: 'yuanshao', name: '袁绍', faction: 'yuan', lead: 80, war: 68, int: 70, pol: 66, charm: 84, skills: [] },
  { id: 'yanliang', name: '颜良', faction: 'yuan', lead: 84, war: 90, int: 40, pol: 30, charm: 55, skills: [] },
  { id: 'wenchou', name: '文丑', faction: 'yuan', lead: 78, war: 92, int: 35, pol: 25, charm: 52, skills: [] },
  { id: 'tianfeng', name: '田丰', faction: 'yuan', lead: 68, war: 42, int: 90, pol: 88, charm: 65, skills: [] },
  { id: 'jushou', name: '沮授', faction: 'yuan', lead: 74, war: 50, int: 88, pol: 86, charm: 76, skills: [] },
  { id: 'chunyuqiong', name: '淳于琼', faction: 'yuan', lead: 70, war: 80, int: 40, pol: 30, charm: 45, skills: [] },
  { id: 'shenpei', name: '审配', faction: 'yuan', lead: 70, war: 62, int: 64, pol: 66, charm: 58, skills: [] },
  { id: 'fengji', name: '逢纪', faction: 'yuan', lead: 62, war: 40, int: 80, pol: 70, charm: 52, skills: [] },
  { id: 'xuyou', name: '许攸', faction: 'yuan', lead: 58, war: 44, int: 84, pol: 68, charm: 55, skills: [] },
  { id: 'guotu', name: '郭图', faction: 'yuan', lead: 60, war: 42, int: 78, pol: 62, charm: 50, skills: [] },
  // ----- 刘备 -----
  { id: 'liubei', name: '刘备', faction: 'liu', lead: 76, war: 72, int: 74, pol: 82, charm: 95, skills: ['guli'] },
  { id: 'guanyu', name: '关羽', faction: 'liu', lead: 95, war: 97, int: 78, pol: 62, charm: 82, skills: ['wushuang'] },
  { id: 'zhangfei', name: '张飞', faction: 'liu', lead: 86, war: 98, int: 42, pol: 30, charm: 42, skills: [] },
  { id: 'jianyong', name: '简雍', faction: 'liu', lead: 58, war: 40, int: 74, pol: 70, charm: 85, skills: [] },
  { id: 'mizhu', name: '糜竺', faction: 'liu', lead: 56, war: 46, int: 66, pol: 80, charm: 80, skills: [] },
  // ----- 孙坚 -----
  { id: 'sunjian', name: '孙坚', faction: 'sun', lead: 88, war: 90, int: 64, pol: 62, charm: 76, skills: ['fubing'] },
  { id: 'sunce', name: '孙策', faction: 'sun', lead: 90, war: 92, int: 62, pol: 58, charm: 88, skills: ['wushuang'] },
  { id: 'huanggai', name: '黄盖', faction: 'sun', lead: 80, war: 84, int: 68, pol: 60, charm: 68, skills: [] },
  { id: 'chengpu', name: '程普', faction: 'sun', lead: 76, war: 76, int: 70, pol: 68, charm: 72, skills: [] },
  { id: 'handang', name: '韩当', faction: 'sun', lead: 74, war: 78, int: 56, pol: 52, charm: 60, skills: [] },
  { id: 'zhuzhi', name: '朱治', faction: 'sun', lead: 70, war: 72, int: 64, pol: 60, charm: 66, skills: [] },
  // ----- 刘焉（益州）-----
  { id: 'liuyan', name: '刘焉', faction: 'liuyan', lead: 56, war: 50, int: 78, pol: 82, charm: 74, skills: [] },
  { id: 'liuzhang', name: '刘璋', faction: 'liuyan', lead: 40, war: 45, int: 50, pol: 58, charm: 50, skills: [] },
  { id: 'yanyan', name: '严颜', faction: 'liuyan', lead: 78, war: 82, int: 55, pol: 45, charm: 62, skills: [] },
  { id: 'fazheng', name: '法正', faction: 'liuyan', lead: 62, war: 35, int: 95, pol: 90, charm: 58, skills: ['huoji'] },
  { id: 'huangquan', name: '黄权', faction: 'liuyan', lead: 76, war: 72, int: 70, pol: 66, charm: 72, skills: [] },
  // ----- 张鲁 -----
  { id: 'zhanglu', name: '张鲁', faction: 'zhanglu', lead: 55, war: 50, int: 70, pol: 72, charm: 76, skills: [] },
  { id: 'yangbai', name: '杨柏', faction: 'zhanglu', lead: 60, war: 62, int: 50, pol: 40, charm: 50, skills: [] },
  // ----- 孔融 -----
  { id: 'kongrong', name: '孔融', faction: 'kong', lead: 58, war: 48, int: 72, pol: 78, charm: 88, skills: [] },
  // ----- 在野贤才（可搜索登用）-----
  // 曹营遗贤
  { id: 'zhangliao', name: '张辽', faction: null, lead: 92, war: 93, int: 74, pol: 70, charm: 74, skills: ['fubing'] },
  { id: 'zhanghe', name: '张郃', faction: null, lead: 88, war: 89, int: 72, pol: 64, charm: 64, skills: [] },
  { id: 'xuhuang', name: '徐晃', faction: null, lead: 86, war: 90, int: 58, pol: 46, charm: 70, skills: [] },
  { id: 'yuejin', name: '乐进', faction: null, lead: 80, war: 84, int: 56, pol: 48, charm: 58, skills: [] },
  { id: 'yujin', name: '于禁', faction: null, lead: 76, war: 78, int: 70, pol: 68, charm: 58, skills: [] },
  { id: 'lidian', name: '李典', faction: null, lead: 78, war: 80, int: 72, pol: 66, charm: 78, skills: [] },
  { id: 'pangde', name: '庞德', faction: null, lead: 80, war: 88, int: 52, pol: 38, charm: 60, skills: [] },
  { id: 'dianwei', name: '典韦', faction: null, lead: 68, war: 93, int: 35, pol: 25, charm: 50, skills: [] },
  { id: 'xuchu', name: '许褚', faction: null, lead: 70, war: 92, int: 30, pol: 20, charm: 46, skills: [] },
  { id: 'guojia', name: '郭嘉', faction: null, lead: 46, war: 28, int: 94, pol: 62, charm: 74, skills: [] },
  { id: 'xunyou', name: '荀攸', faction: null, lead: 60, war: 42, int: 90, pol: 86, charm: 76, skills: [] },
  { id: 'jiaxu', name: '贾诩', faction: null, lead: 68, war: 52, int: 95, pol: 70, charm: 70, skills: [] },
  { id: 'chengyu', name: '程昱', faction: null, lead: 64, war: 46, int: 88, pol: 76, charm: 60, skills: [] },
  { id: 'manchong', name: '满宠', faction: null, lead: 72, war: 58, int: 80, pol: 78, charm: 70, skills: [] },
  // 荆襄湘水之才
  { id: 'huangzhong', name: '黄忠', faction: null, lead: 88, war: 94, int: 60, pol: 50, charm: 66, skills: ['liannu'] },
  { id: 'weiyan', name: '魏延', faction: null, lead: 84, war: 87, int: 62, pol: 44, charm: 50, skills: [] },
  { id: 'liubiao', name: '刘表', faction: null, lead: 62, war: 50, int: 76, pol: 80, charm: 78, skills: [] },
  { id: 'kuailiang', name: '蒯良', faction: null, lead: 70, war: 72, int: 66, pol: 60, charm: 68, skills: [] },
  { id: 'kuaiyue', name: '蒯越', faction: null, lead: 66, war: 68, int: 64, pol: 56, charm: 72, skills: [] },
  { id: 'caimao', name: '蔡瑁', faction: null, lead: 68, war: 55, int: 72, pol: 66, charm: 60, skills: [] },
  // 卧龙凤雏与孔明师弟
  { id: 'zhugeliang', name: '诸葛亮', faction: null, lead: 90, war: 38, int: 98, pol: 95, charm: 90, skills: [] },
  { id: 'pangtong', name: '庞统', faction: null, lead: 72, war: 42, int: 92, pol: 68, charm: 45, skills: [] },
  { id: 'xushu', name: '徐庶', faction: null, lead: 60, war: 38, int: 92, pol: 72, charm: 68, skills: [] },
  { id: 'jiangwei', name: '姜维', faction: null, lead: 86, war: 84, int: 88, pol: 70, charm: 78, skills: [] },
  // 江东
  { id: 'zhouyu', name: '周瑜', faction: null, lead: 92, war: 72, int: 95, pol: 82, charm: 86, skills: ['huoji'] },
  { id: 'lvmeng', name: '吕蒙', faction: null, lead: 84, war: 80, int: 78, pol: 62, charm: 70, skills: [] },
  { id: 'luxun', name: '陆逊', faction: null, lead: 84, war: 58, int: 94, pol: 76, charm: 76, skills: [] },
  { id: 'taishici', name: '太史慈', faction: null, lead: 84, war: 89, int: 60, pol: 50, charm: 72, skills: ['liannu'] },
  { id: 'ganning', name: '甘宁', faction: null, lead: 82, war: 90, int: 58, pol: 40, charm: 58, skills: [] },
  { id: 'zhaoyun', name: '赵云', faction: null, lead: 91, war: 95, int: 76, pol: 65, charm: 80, skills: [] },
  { id: 'machao', name: '马超', faction: null, lead: 90, war: 96, int: 45, pol: 40, charm: 82, skills: [] },
  // 董卓旧部（184年皆在凉州未起）
  { id: 'dongzhuo', name: '董卓', faction: null, lead: 60, war: 80, int: 50, pol: 30, charm: 32, skills: [] },
  { id: 'lvbu', name: '吕布', faction: null, lead: 90, war: 100, int: 30, pol: 20, charm: 55, skills: ['wushuang'] },
  { id: 'huaxiong', name: '华雄', faction: null, lead: 82, war: 88, int: 45, pol: 30, charm: 52, skills: ['liannu'] },
  { id: 'liru', name: '李儒', faction: null, lead: 50, war: 30, int: 90, pol: 88, charm: 62, skills: [] },
  { id: 'xurong', name: '徐荣', faction: null, lead: 74, war: 76, int: 55, pol: 42, charm: 66, skills: [] },
  { id: 'gaoshun', name: '高顺', faction: null, lead: 74, war: 86, int: 46, pol: 34, charm: 62, skills: [] },
  // 河朔、颍川名士
  { id: 'gongsunzan', name: '公孙瓒', faction: null, lead: 82, war: 86, int: 54, pol: 46, charm: 66, skills: [] },
  { id: 'wangyun', name: '王允', faction: null, lead: 56, war: 44, int: 76, pol: 70, charm: 72, skills: [] },
  { id: 'chengong', name: '陈宫', faction: null, lead: 64, war: 50, int: 86, pol: 58, charm: 60, skills: [] },
  { id: 'simayi', name: '司马懿', faction: null, lead: 88, war: 60, int: 96, pol: 82, charm: 74, skills: [] },
];

// 矿物颜料系势力色：石青、黛紫（汉室）、雌黄（黄巾）、朱砂、赭石、磁青、藤黄、铅粉
const FACTION_SEEDS: Faction[] = [
  { id: 'cao', name: '曹操军', color: '#3e6d96', isPlayer: true },
  { id: 'han', name: '汉室', color: '#6b4a7a' },
  { id: 'huangjin', name: '黄巾军', color: '#d4a017' },
  { id: 'yuan', name: '袁绍军', color: '#a8402f' },
  { id: 'liu', name: '刘备军', color: '#40795c' },
  { id: 'sun', name: '孙坚军', color: '#bf7d2a' },
  { id: 'liuyan', name: '刘焉军', color: '#8f6b42' },
  { id: 'zhanglu', name: '张鲁军', color: '#a0862c' },
  { id: 'kong', name: '孔融军', color: '#7d8894' },
];

export function createGame(seed = 20261212): GameState {
  const rng = new Rng(seed);

  const cities: Record<string, City> = {};
  for (const c of CITY_SEEDS) {
    cities[c.id] = {
      id: c.id,
      name: c.name,
      x: c.x,
      y: c.y,
      kind: c.kind,
      size: c.size,
      owner: c.owner,
      neighbors: [],
      water: [],
      commerce: c.commerce,
      agriculture: c.agriculture,
      defense: c.defense,
      gold: c.gold,
      food: c.food,
      garrison: c.garrison,
      morale: c.morale,
      population: c.population,
      mainId: c.mainId,
      yieldGold: c.yieldGold,
      yieldFood: c.yieldFood,
      linkId: c.linkId,
      trade: c.trade,
    };
  }
  for (const [a, b] of EDGE_PAIRS) {
    if (!cities[a] || !cities[b]) throw new Error(`未知城连接: ${a}-${b}`);
    cities[a].neighbors.push(b);
    cities[b].neighbors.push(a);
  }
  for (const [a, b] of WATER_EDGES) {
    if (!cities[a] || !cities[b]) throw new Error(`未知水路连接: ${a}-${b}`);
    cities[a].neighbors.push(b);
    cities[b].neighbors.push(a);
    cities[a].water.push(b);
    cities[b].water.push(a);
  }
  // 配表自检：副城须附于城池，港口须靠附城池
  for (const c of Object.values(cities)) {
    if (c.kind === 'fort' && (!c.mainId || cities[c.mainId]?.kind !== 'city')) {
      throw new Error(`副城 ${c.id} 未附于城池`);
    }
    if (c.kind === 'port' && (!c.linkId || cities[c.linkId]?.kind !== 'city')) {
      throw new Error(`港口 ${c.id} 未靠附城池`);
    }
  }

  const factions: Record<FactionId, Faction> = {};
  for (const f of FACTION_SEEDS) factions[f.id] = { ...f };

  // 宝物：全部埋藏于配表指定城中，待搜索出土
  const treasures: Record<string, TreasureState> = {};
  for (const def of Object.values(TREASURES)) {
    treasures[def.id] = { defId: def.id, holder: { type: 'hidden', cityId: '' } };
  }
  for (const [defId, cityId] of TREASURE_PLACEMENTS) {
    if (!treasures[defId] || !cities[cityId]) throw new Error(`宝物埋藏配表有误: ${defId}-${cityId}`);
    treasures[defId].holder = { type: 'hidden', cityId };
  }

  // 武将按势力分配到该势力城池（轮流驻守）
  const generals: Record<string, General> = {};
  const byFaction: Record<string, string[]> = {};
  for (const g of GEN_SEEDS) {
    generals[g.id] = {
      id: g.id,
      name: g.name,
      lead: g.lead,
      war: g.war,
      int: g.int,
      pol: g.pol,
      charm: g.charm,
      skills: [...g.skills],
      faction: g.faction,
      cityId: null,
      captive: false,
      loyalty: g.loyalty ?? 80,
      acted: false,
      dead: false,
      rank: g.faction ? initialRankFor(g.lead) : 'common',
      merit: 0,
    };
    if (g.faction) (byFaction[g.faction] ??= []).push(g.id);
  }
  for (const [fid, gids] of Object.entries(byFaction)) {
    const fCities = Object.values(cities).filter((c) => c.owner === fid && c.kind === 'city');
    if (gids.length && fCities.length === 0) throw new Error(`势力 ${fid} 无城池却有待分配武将`);
    gids.forEach((gid, i) => {
      generals[gid].cityId = fCities[i % fCities.length].id;
    });
  }

  const state: GameState = {
    rng,
    seed,
    year: 184,
    month: 7,
    turnCount: 0,
    cities,
    generals,
    factions,
    playerFaction: 'cao',
    treasures,
    log: [],
    winner: null,
    stats: {
      battles: 0,
      captures: 0,
      duels: 0,
      duelWins: 0,
      duelKills: 0,
      recruits: 0,
      surrenders: 0,
      treasures: 0,
      legendTreasures: 0,
      events: 0,
      maxCities: 2,
    },
    prestige: 0,
  };
  state.log.push(
    { year: 184, month: 7, kind: 'event', text: '中平元年七月，巨鹿张角以太平道聚众起义，自称天公将军，弟张宝、张梁号地公、人公将军。皆以黄巾为标志，世称「黄巾」。州郡震动，贼众已据宛、襄阳，势倾荆豫。' },
    { year: 184, month: 7, kind: 'event', text: '京师震动，遣皇甫嵩、朱儁、卢植分兵讨贼，诏天下州郡募义兵。群雄并起之局，自此时始。' },
    { year: 184, month: 7, kind: 'event', text: '你奉命起于曹操军，据陈留、许昌两城。当此乱世，何以图之？' },
  );
  return state;
}
