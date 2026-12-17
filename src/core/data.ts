import { skillsForGeneral } from './skill-roster';
import { EXTRA_GENERALS } from './general-catalog';
import { HERO_GENERALS } from './hero-catalog';
import { CITY_LOCATIONS, projectGeo } from './geography';
import { apportionMix, mixTotal, recruitBias } from './units';
import { City, CityTierDef, CityTierId, Faction, FactionId, General, GameState, NodeKind, RankDef, RankId, ScenarioId, TerrainId, TreasureDef, TreasureState } from './types';
import { Rng } from './rng';

export { SKILLS } from './skills';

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

// ---------- 城池等级（配表即内容）：规模定等级，等级定功能 ----------
// 小城池：仅可自守，无攻城器械、不可藏兵；
// 中城池：团练藏兵（3000）、云梯冲车；
// 大城池：藏兵7000、井阑霹雳、城防愈固；
// 特大城池：藏兵12000、攻具完备、城防加成最高，最难攻破。

export const CITY_TIERS: Record<CityTierId, CityTierDef> = {
  small: {
    id: 'small', name: '小城池',
    garrisonBase: 6000, reserveCap: 0, defenseCap: 400, recruitBase: 900,
    siegeName: '', siegeBonus: 1.0, wallBonus: 1.0,
    desc: '斗之城邑，仅可自守：无攻城器械，不可藏兵，征募有限。',
  },
  medium: {
    id: 'medium', name: '中城池',
    garrisonBase: 11000, reserveCap: 3000, defenseCap: 480, recruitBase: 1150,
    siegeName: '云梯冲车', siegeBonus: 1.08, wallBonus: 1.05,
    desc: '可团练藏兵三千，出战有云梯冲车之利。',
  },
  large: {
    id: 'large', name: '大城池',
    garrisonBase: 15500, reserveCap: 7000, defenseCap: 560, recruitBase: 1400,
    siegeName: '井阑霹雳', siegeBonus: 1.15, wallBonus: 1.12,
    desc: '藏兵七千，井阑霹雳俱全，城垣高固，易守难攻。',
  },
  mega: {
    id: 'mega', name: '特大城池',
    garrisonBase: 19000, reserveCap: 12000, defenseCap: 650, recruitBase: 1650,
    siegeName: '土山云梯全套', siegeBonus: 1.22, wallBonus: 1.2,
    desc: '帝州雄城：藏兵一万二千，攻具完备，城防冠绝天下，最难攻破。',
  },
};

/** 城池等级：城池按规模定级（size≥5 特大 / 4 大 / 3 中 / 其余小）；副城关隘港口皆按小城池待之 */
export function tierOfCity(c: Pick<City, 'kind' | 'size'>): CityTierDef {
  if (c.kind !== 'city') return CITY_TIERS.small;
  if (c.size >= 5) return CITY_TIERS.mega;
  if (c.size === 4) return CITY_TIERS.large;
  if (c.size === 3) return CITY_TIERS.medium;
  return CITY_TIERS.small;
}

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
  kind: NodeKind;
  size: number;
  owner: FactionId | null;
  terrain: TerrainId; // 选址地形（地理抽象，见 units.ts 地形表）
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

// 184年（中平元年·黄巾之乱）舆图：46 城 + 4 副城 + 5 关隘 + 2 港口
// 城池可经营可称雄；副城附主城输粮饷、主城陷则俱陷；关隘扼 roads、守者得城防之利；
// 港口通海水、行水路奇袭、贸饷银入靠附之城。
// terrain 为选址地形（地理抽象）：北方平原多骑、凉州草地、荆襄扬之水滨、关隘山地、岭南山林。
// 开局归属依州郡形胜与群雄根基：汉室守两京及函谷、潼关、武关、虎牢；黄巾据钜鹿、东郡、宛襄；
// 袁绍河北、袁术淮南、陶谦徐州、刘表荆南、孙氏江东、刘焉益州、张鲁汉中，副城关隘港口随主城或所扼通道。
const CITY_SEEDS: CitySeed[] = [
  // ----- 冀州、河朔 -----
  { id: 'zhuo', name: '邺城', kind: 'city', size: 4, owner: 'yuan', terrain: 'plain', commerce: 380, agriculture: 420, defense: 160, gold: 1200, food: 2600, garrison: 10000, morale: 70, population: 150000 },
  { id: 'pingyuan', name: '平原', kind: 'city', size: 3, owner: 'yuan', terrain: 'plain', commerce: 240, agriculture: 280, defense: 100, gold: 600, food: 1500, garrison: 6000, morale: 68, population: 75000 },
  { id: 'nanpi', name: '南皮', kind: 'city', size: 2, owner: 'yuan', terrain: 'plain', commerce: 220, agriculture: 260, defense: 90, gold: 500, food: 1200, garrison: 2200, morale: 60, population: 50000 },
  { id: 'jinyang', name: '晋阳', kind: 'city', size: 3, owner: 'dongzhuo', terrain: 'hill', commerce: 250, agriculture: 290, defense: 120, gold: 620, food: 1450, garrison: 4800, morale: 60, population: 72000 },
  { id: 'julu', name: '钜鹿', kind: 'city', size: 2, owner: 'huangjin', terrain: 'plain', commerce: 220, agriculture: 260, defense: 95, gold: 520, food: 1250, garrison: 3500, morale: 62, population: 50000 },
  { id: 'puyang', name: '濮阳', kind: 'city', size: 3, owner: 'huangjin', terrain: 'plain', commerce: 270, agriculture: 300, defense: 115, gold: 650, food: 1500, garrison: 5200, morale: 60, population: 72000 },
  // ----- 幽燕、辽东 -----
  { id: 'zhuoxian', name: '涿县', kind: 'city', size: 3, owner: 'gongsunzan', terrain: 'plain', commerce: 260, agriculture: 300, defense: 125, gold: 650, food: 1500, garrison: 6000, morale: 65, population: 75000 },
  { id: 'xiangping', name: '襄平', kind: 'city', size: 2, owner: 'gongsundu', terrain: 'plain', commerce: 190, agriculture: 210, defense: 85, gold: 450, food: 1000, garrison: 2500, morale: 58, population: 42000 },
  { id: 'jixian', name: '蓟', kind: 'city', size: 3, owner: 'gongsunzan', terrain: 'plain', commerce: 260, agriculture: 300, defense: 125, gold: 650, food: 1500, garrison: 5000, morale: 65, population: 72000 },
  // ----- 青州、淮北 -----
  { id: 'beihai', name: '北海', kind: 'city', size: 2, owner: 'kong', terrain: 'plain', commerce: 220, agriculture: 240, defense: 80, gold: 500, food: 1200, garrison: 4000, morale: 60, population: 45000 },
  { id: 'langya', name: '琅琊', kind: 'city', size: 2, owner: 'kong', terrain: 'hill', commerce: 230, agriculture: 260, defense: 85, gold: 520, food: 1250, garrison: 4200, morale: 60, population: 48000 },
  { id: 'xiaopei', name: '小沛', kind: 'city', size: 3, owner: 'liu', terrain: 'plain', commerce: 240, agriculture: 280, defense: 100, gold: 500, food: 1200, garrison: 5000, morale: 78, population: 70000 },
  { id: 'xiapi', name: '下邳', kind: 'city', size: 2, owner: 'liu', terrain: 'plain', commerce: 230, agriculture: 270, defense: 90, gold: 520, food: 1250, garrison: 4500, morale: 75, population: 52000 },
  { id: 'shouchun', name: '寿春', kind: 'city', size: 3, owner: 'yuanshu', terrain: 'river', commerce: 260, agriculture: 300, defense: 120, gold: 650, food: 1500, garrison: 5000, morale: 60, population: 78000 },
  { id: 'xuzhou', name: '徐州', kind: 'city', size: 3, owner: 'taoqian', terrain: 'plain', commerce: 320, agriculture: 360, defense: 140, gold: 850, food: 1900, garrison: 7000, morale: 60, population: 110000 },
  // ----- 豫州、司隶 -----
  { id: 'chenliu', name: '陈留', kind: 'city', size: 3, owner: 'cao', terrain: 'plain', commerce: 300, agriculture: 340, defense: 120, gold: 800, food: 1800, garrison: 7000, morale: 75, population: 90000 },
  { id: 'xuchang', name: '许昌', kind: 'city', size: 4, owner: 'cao', terrain: 'plain', commerce: 360, agriculture: 400, defense: 150, gold: 1000, food: 2200, garrison: 8000, morale: 75, population: 130000 },
  { id: 'qiao', name: '谯', kind: 'city', size: 2, owner: 'han', terrain: 'plain', commerce: 230, agriculture: 270, defense: 95, gold: 540, food: 1300, garrison: 4000, morale: 60, population: 55000 },
  { id: 'luoyang', name: '洛阳', kind: 'city', size: 5, owner: 'han', terrain: 'plain', commerce: 520, agriculture: 430, defense: 260, gold: 3000, food: 5000, garrison: 15000, morale: 55, population: 200000 },
  { id: 'changan', name: '长安', kind: 'city', size: 5, owner: 'han', terrain: 'plain', commerce: 460, agriculture: 380, defense: 230, gold: 2200, food: 3800, garrison: 12000, morale: 55, population: 170000 },
  { id: 'chencang', name: '陈仓', kind: 'city', size: 2, owner: 'han', terrain: 'hill', commerce: 220, agriculture: 260, defense: 110, gold: 520, food: 1300, garrison: 3800, morale: 62, population: 55000 },
  { id: 'hongnong', name: '潼关', kind: 'pass', size: 1, owner: 'han', terrain: 'mountain', commerce: 0, agriculture: 0, defense: 310, gold: 0, food: 0, garrison: 3200, morale: 60, population: 0 },
  // ----- 凉州、河西 -----
  { id: 'tianshui', name: '天水', kind: 'city', size: 3, owner: 'dongzhuo', terrain: 'grass', commerce: 230, agriculture: 260, defense: 115, gold: 600, food: 1400, garrison: 6000, morale: 62, population: 62000 },
  // ----- 荆襄 -----
  { id: 'wancheng', name: '宛城', kind: 'city', size: 3, owner: 'huangjin', terrain: 'plain', commerce: 280, agriculture: 300, defense: 120, gold: 800, food: 1600, garrison: 8000, morale: 55, population: 85000 },
  { id: 'xiangyang', name: '襄阳', kind: 'city', size: 4, owner: 'huangjin', terrain: 'river', commerce: 340, agriculture: 380, defense: 160, gold: 1000, food: 2200, garrison: 9000, morale: 60, population: 120000 },
  { id: 'jiangling', name: '江陵', kind: 'city', size: 3, owner: 'liubiao', terrain: 'river', commerce: 260, agriculture: 300, defense: 115, gold: 650, food: 1500, garrison: 5000, morale: 60, population: 76000 },
  { id: 'jiangxia', name: '夏口', kind: 'city', size: 3, owner: 'liubiao', terrain: 'river', commerce: 270, agriculture: 310, defense: 120, gold: 680, food: 1550, garrison: 5200, morale: 60, population: 80000 },
  // 长江中上游：夷陵（彝陵，先主伐吴败于此）、赤壁（周瑜、刘备破曹操处）
  { id: 'yiling', name: '夷陵', kind: 'city', size: 2, owner: 'liubiao', terrain: 'river', commerce: 200, agriculture: 240, defense: 85, gold: 450, food: 1100, garrison: 3200, morale: 60, population: 45000 },
  { id: 'chibi', name: '赤壁', kind: 'city', size: 2, owner: 'liubiao', terrain: 'river', commerce: 180, agriculture: 220, defense: 80, gold: 400, food: 1000, garrison: 3000, morale: 58, population: 40000 },
  { id: 'changsha', name: '长沙', kind: 'city', size: 3, owner: 'sun', terrain: 'plain', commerce: 260, agriculture: 320, defense: 100, gold: 700, food: 1600, garrison: 6000, morale: 70, population: 70000 },
  { id: 'lingling', name: '零陵', kind: 'city', size: 2, owner: 'liubiao', terrain: 'mountain', commerce: 210, agriculture: 250, defense: 85, gold: 460, food: 1100, garrison: 2000, morale: 60, population: 42000 },
  // ----- 荆南四郡（长沙、零陵、桂阳、武陵）-----
  { id: 'guiyang', name: '桂阳', kind: 'city', size: 2, owner: 'liubiao', terrain: 'forest', commerce: 200, agriculture: 240, defense: 85, gold: 460, food: 1100, garrison: 3200, morale: 58, population: 45000 },
  { id: 'wuling', name: '武陵', kind: 'city', size: 2, owner: 'liubiao', terrain: 'plain', commerce: 210, agriculture: 260, defense: 90, gold: 500, food: 1200, garrison: 3500, morale: 58, population: 48000 },
  // ----- 扬州、江东 -----
  { id: 'jianye', name: '建业', kind: 'city', size: 3, owner: 'sun', terrain: 'river', commerce: 300, agriculture: 320, defense: 110, gold: 900, food: 1800, garrison: 7000, morale: 70, population: 75000 },
  { id: 'wu', name: '吴郡', kind: 'city', size: 2, owner: 'sun', terrain: 'plain', commerce: 240, agriculture: 280, defense: 90, gold: 560, food: 1300, garrison: 4500, morale: 70, population: 52000 },
  // ----- 东部：淮东、江南 -----
  { id: 'guangling', name: '广陵', kind: 'city', size: 2, owner: 'taoqian', terrain: 'river', commerce: 250, agriculture: 260, defense: 95, gold: 560, food: 1250, garrison: 3800, morale: 60, population: 55000 },
  { id: 'kuaiji', name: '会稽', kind: 'city', size: 2, owner: 'sun', terrain: 'river', commerce: 230, agriculture: 240, defense: 90, gold: 520, food: 1150, garrison: 3600, morale: 60, population: 50000 },
  { id: 'yuzhang', name: '豫章', kind: 'city', size: 2, owner: 'sun', terrain: 'river', commerce: 220, agriculture: 260, defense: 90, gold: 520, food: 1200, garrison: 3800, morale: 60, population: 52000 },
  // 江滨：柴桑（豫章郡，周瑜操练水军处）、庐江（庐江郡治舒县，周瑜故里）
  { id: 'chaisang', name: '柴桑', kind: 'city', size: 2, owner: 'sun', terrain: 'river', commerce: 240, agriculture: 280, defense: 90, gold: 550, food: 1300, garrison: 4200, morale: 62, population: 52000 },
  { id: 'lujiang', name: '庐江', kind: 'city', size: 2, owner: 'sun', terrain: 'hill', commerce: 230, agriculture: 270, defense: 90, gold: 520, food: 1250, garrison: 4000, morale: 60, population: 50000 },
  // ----- 岭南、南中 -----
  { id: 'panyu', name: '番禺', kind: 'city', size: 3, owner: 'shixie', terrain: 'river', commerce: 280, agriculture: 300, defense: 110, gold: 750, food: 1500, garrison: 5500, morale: 62, population: 80000 },
  { id: 'longbian', name: '交趾', kind: 'city', size: 2, owner: 'shixie', terrain: 'river', commerce: 240, agriculture: 280, defense: 100, gold: 560, food: 1300, garrison: 4000, morale: 60, population: 55000 },
  { id: 'weixian', name: '建宁', kind: 'city', size: 2, owner: 'liuyan', terrain: 'hill', commerce: 150, agriculture: 170, defense: 75, gold: 380, food: 900, garrison: 2200, morale: 55, population: 35000 },
  // ----- 益州、汉中、凉州 -----
  { id: 'hanzhong', name: '汉中', kind: 'city', size: 3, owner: 'zhanglu', terrain: 'hill', commerce: 240, agriculture: 300, defense: 130, gold: 600, food: 1500, garrison: 6000, morale: 65, population: 80000 },
  { id: 'chengdu', name: '成都', kind: 'city', size: 4, owner: 'liuyan', terrain: 'plain', commerce: 380, agriculture: 450, defense: 150, gold: 1200, food: 2800, garrison: 8000, morale: 66, population: 150000 },
  { id: 'langzhong', name: '阆中', kind: 'city', size: 3, owner: 'liuyan', terrain: 'hill', commerce: 250, agriculture: 290, defense: 125, gold: 580, food: 1400, garrison: 4500, morale: 62, population: 68000 },
  { id: 'jiangzhou', name: '江州', kind: 'city', size: 2, owner: 'liuyan', terrain: 'river', commerce: 240, agriculture: 280, defense: 105, gold: 560, food: 1350, garrison: 4200, morale: 60, population: 60000 },
  // ----- 副城：附主城、输粮饷、主城陷则俱陷 -----
  { id: 'xinye', name: '新野', kind: 'fort', size: 1, owner: 'huangjin', terrain: 'plain', commerce: 0, agriculture: 0, defense: 70, gold: 0, food: 0, garrison: 1800, morale: 60, population: 0, mainId: 'wancheng', yieldGold: 90, yieldFood: 180 },
  { id: 'guandu', name: '官渡', kind: 'fort', size: 1, owner: 'cao', terrain: 'plain', commerce: 0, agriculture: 0, defense: 75, gold: 0, food: 0, garrison: 1800, morale: 60, population: 0, mainId: 'xuchang', yieldGold: 100, yieldFood: 200 },
  { id: 'gongan', name: '公安', kind: 'fort', size: 1, owner: 'liubiao', terrain: 'plain', commerce: 0, agriculture: 0, defense: 65, gold: 0, food: 0, garrison: 1500, morale: 55, population: 0, mainId: 'jiangxia', yieldGold: 80, yieldFood: 160 },
  { id: 'hefei', name: '合肥', kind: 'fort', size: 1, owner: 'yuanshu', terrain: 'plain', commerce: 0, agriculture: 0, defense: 70, gold: 0, food: 0, garrison: 1600, morale: 60, population: 0, mainId: 'shouchun', yieldGold: 85, yieldFood: 170 },
  // ----- 关隘：扼住道路，守者得城防之利 -----
  { id: 'hangu', name: '函谷关', kind: 'pass', size: 1, owner: 'han', terrain: 'mountain', commerce: 0, agriculture: 0, defense: 300, gold: 0, food: 0, garrison: 3000, morale: 60, population: 0 },
  { id: 'wuguan', name: '武关', kind: 'pass', size: 1, owner: 'han', terrain: 'mountain', commerce: 0, agriculture: 0, defense: 280, gold: 0, food: 0, garrison: 2600, morale: 60, population: 0 },
  { id: 'jiange', name: '剑阁', kind: 'pass', size: 1, owner: 'zhanglu', terrain: 'mountain', commerce: 0, agriculture: 0, defense: 320, gold: 0, food: 0, garrison: 3200, morale: 60, population: 0 },
  { id: 'jingxing', name: '虎牢关', kind: 'pass', size: 1, owner: 'han', terrain: 'mountain', commerce: 0, agriculture: 0, defense: 300, gold: 0, food: 0, garrison: 3000, morale: 60, population: 0 },
  // ----- 港口：通海水、行水路、贸饷银 -----
  { id: 'jingkou', name: '濡须口', kind: 'port', size: 1, owner: 'sun', terrain: 'river', commerce: 0, agriculture: 0, defense: 60, gold: 0, food: 0, garrison: 1600, morale: 60, population: 0, linkId: 'lujiang', trade: 130 },
  // 三江口：鄂县樊口，江分三支在此会合（演义水战要地）；江港无海水路，靠附夏口收贸易饷银
  { id: 'sanjiangkou', name: '三江口', kind: 'port', size: 1, owner: 'liubiao', terrain: 'river', commerce: 0, agriculture: 0, defense: 55, gold: 0, food: 0, garrison: 1500, morale: 60, population: 0, linkId: 'jiangxia', trade: 110 },
];

// 陆路：关隘串在路中（a—关—a? 即 a—关—b，无直达路），副城另接主城与路两端（不阻路）
const EDGE_PAIRS: [string, string][] = [
  ['zhuo', 'pingyuan'],
  ['zhuo', 'jinyang'],
  ['pingyuan', 'nanpi'],
  ['nanpi', 'beihai'],
  ['beihai', 'langya'],
  ['langya', 'xiaopei'],
  ['chenliu', 'xuchang'],
  ['chenliu', 'guandu'],
  ['jingxing', 'luoyang'],
  ['puyang', 'xiaopei'],
  ['xuchang', 'luoyang'],
  ['xuchang', 'guandu'],
  ['guandu', 'luoyang'],
  ['guandu', 'jingxing'],
  ['zhuo', 'guandu'],
  ['xuchang', 'wancheng'],
  ['changan', 'tianshui'],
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
  ['jiangxia', 'gongan'],
  ['gongan', 'changsha'],
  ['changsha', 'lingling'],
  ['changan', 'hanzhong'],
  ['hanzhong', 'jiange'],
  ['jiange', 'chengdu'],
  ['xiaopei', 'xiapi'],
  ['xiapi', 'jianye'],
  ['shouchun', 'jianye'],
  ['shouchun', 'hefei'],
  ['hefei', 'jianye'],
  ['jianye', 'wu'],
  ['guangling', 'jianye'],
  ['lujiang', 'jingkou'],
  // ----- 扩充：幽燕辽东 -----
  ['zhuoxian', 'jinyang'],
  ['zhuoxian', 'xiangping'],
  // ----- 扩充：荆南四郡、岭南 -----
  ['changsha', 'guiyang'],
  ['changsha', 'wuling'],
  ['jiangling', 'wuling'],
  ['lingling', 'panyu'],
  ['guiyang', 'panyu'],
  // ----- 扩充：东部 -----
  ['shouchun', 'xuzhou'],
  ['wu', 'kuaiji'],
  ['changsha', 'yuzhang'],
  // ----- 扩充：长江中下游——夷陵、赤壁、三江口、柴桑、庐江 -----
  ['yiling', 'jiangling'],
  ['jiangling', 'chibi'],
  ['chibi', 'jiangxia'],
  ['changsha', 'chibi'],
  ['jiangxia', 'shouchun'],
  ['jiangxia', 'sanjiangkou'],
  ['sanjiangkou', 'chaisang'],
  ['chaisang', 'yuzhang'],
  ['shouchun', 'lujiang'],
  ['lujiang', 'jianye'],
  // ----- 扩充：南中 -----
  ['chengdu', 'weixian'],
  // ----- 扩充：西面（关中通道） -----
  ['changan', 'chencang'],
  ['chencang', 'hanzhong'],
  ['luoyang', 'hongnong'],
  ['hongnong', 'changan'],
  // ----- 扩充：东面、南面、西南 -----
  ['chengdu', 'jiangzhou'],
  ['jiangling', 'jiangzhou'],
  // ----- 补入要冲：幽蓟、黄巾故里、徐州、濮阳、谯、阆中、交趾 -----
  ['zhuoxian', 'jixian'],
  ['zhuo', 'julu'],
  ['julu', 'pingyuan'],
  ['xiaopei', 'xuzhou'],
  ['xuzhou', 'xiapi'],
  ['puyang', 'xuzhou'],
  ['zhuo', 'puyang'],
  ['puyang', 'chenliu'],
  ['chenliu', 'qiao'],
  ['qiao', 'shouchun'],
  ['qiao', 'xuzhou'],
  ['chengdu', 'langzhong'],
  ['langzhong', 'hanzhong'],
  ['langzhong', 'jiangzhou'],
  ['panyu', 'longbian'],
];

// 海水路：港口之间可水行奇袭（渲染为曲线水程）
const WATER_EDGES: [string, string][] = [
  ['sanjiangkou', 'jingkou'],
];

/** 道路地形配表（地理抽象）：key 为两城 id 排序后以 | 相连；水路恒为「水路」，不在此表 */
const EDGE_TERRAIN_SEEDS: [string, string, TerrainId][] = [
  // 冀州、河朔：华北平原车马齐行；太行与虎牢山道险阻
  ['zhuo', 'pingyuan', 'plain'],
  ['zhuo', 'jinyang', 'mountain'],
  ['pingyuan', 'nanpi', 'plain'],
  // 青州、淮北：海滨官道与山东丘陵
  ['nanpi', 'beihai', 'plain'],
  ['beihai', 'langya', 'hill'],
  ['langya', 'xiaopei', 'plain'],
  // 豫州、司隶：中原四达；函谷、武关扼险，入关之道皆山
  ['chenliu', 'xuchang', 'plain'],
  ['chenliu', 'guandu', 'plain'], // 陈留南接官渡，中原平野
  ['jingxing', 'luoyang', 'hill'],
  ['puyang', 'xiaopei', 'plain'], // 濮阳东出小沛，鲁豫平野
  ['xuchang', 'luoyang', 'plain'],
  ['xuchang', 'guandu', 'plain'],
  ['guandu', 'luoyang', 'plain'],
  ['guandu', 'jingxing', 'mountain'], // 官渡西趋虎牢关，关山险道
  ['zhuo', 'guandu', 'plain'], // 邺南趋官渡，河朔平野
  ['xuchang', 'wancheng', 'plain'],
  ['changan', 'tianshui', 'grass'], // 关中通陇右，天水接姜维旧里
  ['changan', 'hangu', 'plain'], // 渭道通达
  ['hangu', 'luoyang', 'mountain'],
  ['luoyang', 'wuguan', 'mountain'],
  ['wuguan', 'wancheng', 'mountain'],
  // 荆襄：宛郢平原，江陵、夏口、襄阳皆江滨
  ['wancheng', 'xiangyang', 'plain'],
  ['wancheng', 'xinye', 'plain'],
  ['xinye', 'xiangyang', 'plain'],
  ['xiangyang', 'jiangling', 'plain'],
  ['xiangyang', 'jiangxia', 'plain'],
  ['jiangling', 'jiangxia', 'plain'],
  ['jiangling', 'chengdu', 'mountain'], // 出峡蜀道，崎岖连山
  ['jiangxia', 'gongan', 'plain'],
  ['gongan', 'changsha', 'plain'],
  ['changsha', 'lingling', 'forest'], // 南林深阻
  // 益州、汉中：秦岭剑门之险
  ['changan', 'hanzhong', 'mountain'], // 秦岭栈道，险峻非常
  ['hanzhong', 'jiange', 'mountain'],
  ['jiange', 'chengdu', 'mountain'],
  // 徐州、扬州：淮泗津渡、江滨路口
  ['xiaopei', 'xiapi', 'plain'],
  ['xiapi', 'jianye', 'river'], // 逾淮而南
  ['shouchun', 'jianye', 'river'], // 渡江
  ['shouchun', 'hefei', 'plain'],
  ['hefei', 'jianye', 'plain'],
  ['jianye', 'wu', 'plain'],
  ['guangling', 'jianye', 'river'], // 广陵渡江至建业
  ['lujiang', 'jingkou', 'river'], // 濡须口江津
  // 扩充：幽燕辽东——燕山、辽西走廊
  ['zhuoxian', 'jinyang', 'mountain'], // 出蓟北度太行之阻，山险
  ['zhuoxian', 'xiangping', 'plain'], // 辽西走廊车马可行
  // 扩充：荆南四郡、岭南——湘南林泽、南岭之险
  ['changsha', 'guiyang', 'forest'], // 湘东南林野深阻
  ['changsha', 'wuling', 'forest'], // 洞庭之阻林野
  ['jiangling', 'wuling', 'river'], // 自江陵渡江入武陵
  ['lingling', 'panyu', 'mountain'], // 南岭横亘，岭路险阻
  ['guiyang', 'panyu', 'mountain'], // 骑田岭之险，逾岭入广
  // 扩充：东部——淮东官道、江津、越地
  ['shouchun', 'xuzhou', 'plain'], // 寿春北出徐州，淮北平野
  ['wu', 'kuaiji', 'plain'], // 吴越故道
  ['changsha', 'yuzhang', 'forest'], // 湘赣丘林
  // 扩充：南中——入南中之路，山路崎岖
  ['chengdu', 'weixian', 'mountain'], // 出石门，路出夷都，山险连亘
  // 扩充：西面——关中通道
  ['changan', 'chencang', 'plain'], // 关中通道西口
  ['chencang', 'hanzhong', 'mountain'], // 陈仓至汉中，秦岭山道
  ['luoyang', 'hongnong', 'hill'], // 东都西出潼关
  ['hongnong', 'changan', 'hill'], // 潼关至长安，与函谷道并行
  // 扩充：东面南面西南——淮泗、岭南、益州东
  ['chengdu', 'jiangzhou', 'hill'], // 成都平原东下，丘陵相次
  ['jiangling', 'jiangzhou', 'river'], // 出峡东下，三峡水行
  // 扩充：长江中下游——夷陵、赤壁、三江口、柴桑、庐江
  ['yiling', 'jiangling', 'plain'], // 夷陵至江陵，峡口出平野
  ['jiangling', 'chibi', 'river'], // 江南岸东下，赤壁在焉
  ['chibi', 'jiangxia', 'river'], // 顺流至夏口
  ['changsha', 'chibi', 'river'], // 湘水北出洞庭，入江至赤壁
  ['jiangxia', 'shouchun', 'hill'], // 江夏北出大别山，趋寿春
  ['jiangxia', 'sanjiangkou', 'river'], // 樊口三江之会
  ['sanjiangkou', 'chaisang', 'river'], // 循江而东，直至柴桑
  ['chaisang', 'yuzhang', 'hill'], // 庐山南北，丘陵相次
  ['shouchun', 'lujiang', 'plain'], // 淮河南逾庐江，陂湖相间的
  ['lujiang', 'jianye', 'plain'], // 庐江至建业，陵坡官道
  // 补入要冲：幽蓟平原、河朔官道、淮泗、中原、蜀道与岭南
  ['zhuoxian', 'jixian', 'plain'], // 幽州治所，燕山南麓官道
  ['zhuo', 'julu', 'plain'], // 邺北趋钜鹿，河北平野
  ['julu', 'pingyuan', 'plain'], // 钜鹿东出平原
  ['xiaopei', 'xuzhou', 'plain'], // 沛泗之间，徐州平野
  ['xiapi', 'xuzhou', 'plain'], // 下邳西北通徐州
  ['puyang', 'xuzhou', 'plain'], // 濮阳东南趋徐州，河济平野
  ['zhuo', 'puyang', 'plain'], // 邺南趋濮阳，河朔官道
  ['chenliu', 'puyang', 'plain'], // 濮阳南接陈留
  ['chenliu', 'qiao', 'plain'], // 陈留东南至谯，涡水沿岸
  ['qiao', 'shouchun', 'river'], // 谯入寿春，涡淮水路
  ['qiao', 'xuzhou', 'plain'], // 谯东趋徐州，涡泗间平野
  ['chengdu', 'langzhong', 'hill'], // 成都北出巴西，丘陵相次
  ['hanzhong', 'langzhong', 'mountain'], // 汉中入阆中，米仓山道
  ['jiangzhou', 'langzhong', 'hill'], // 江州北上阆中，蜀中陵阜
  ['panyu', 'longbian', 'mountain'], // 番禺西入交趾，岭路险阻
];

/** 道路键：两城 id 排序归一，保证正反查同一条路 */
export const edgeKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

const EDGE_TERRAINS: Record<string, TerrainId> = Object.fromEntries(
  EDGE_TERRAIN_SEEDS.map(([a, b, t]) => [edgeKey(a, b), t]),
);

/** 两据点间路线的地形：水程为「水路」，陆路查配表（未配者按平原计） */
export function routeTerrain(a: City, b: City): TerrainId {
  if (a.water.includes(b.id)) return 'sea';
  return EDGE_TERRAINS[edgeKey(a.id, b.id)] ?? 'plain';
}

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
  debutYear?: number;
  female?: boolean; // 女将标记
}

// 武将总表：势力在编 + 在野贤才（可搜索登用）。
// 184 年为简化抽象：袁绍、孔融、孙坚、董卓、公孙瓒等略提前据日后根基；
// 刘表镇夏口、士燮守交趾、公孙度开辽东，各立一镇，以成逐鹿之局。
const GEN_SEEDS: GenSeed[] = [
  // ----- 曹操（玩家）：陈留、许昌 -----
  { id: 'caocao', name: '曹操', faction: 'cao', lead: 96, war: 72, int: 91, pol: 94, charm: 82, skills: ['guli'] },
  { id: 'xiahoudun', name: '夏侯惇', faction: 'cao', lead: 89, war: 90, int: 60, pol: 70, charm: 70, skills: ['fubing'] },
  { id: 'xiahuiyuan', name: '夏侯渊', faction: 'cao', lead: 86, war: 88, int: 52, pol: 48, charm: 62, skills: [] },
  { id: 'caoren', name: '曹仁', faction: 'cao', lead: 85, war: 84, int: 64, pol: 58, charm: 72, skills: ['fubing'] },
  { id: 'caohong', name: '曹洪', faction: 'cao', lead: 78, war: 82, int: 54, pol: 48, charm: 60, skills: [] },
  { id: 'caoxiu', debutYear: 190, name: '曹休', faction: 'cao', lead: 70, war: 74, int: 58, pol: 50, charm: 58, skills: [] },
  { id: 'xunyu', debutYear: 189, name: '荀彧', faction: 'cao', lead: 62, war: 40, int: 96, pol: 98, charm: 88, skills: [] },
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
  { id: 'tianfeng', debutYear: 189, name: '田丰', faction: 'yuan', lead: 68, war: 42, int: 90, pol: 88, charm: 65, skills: [] },
  { id: 'jushou', debutYear: 189, name: '沮授', faction: 'yuan', lead: 74, war: 50, int: 88, pol: 86, charm: 76, skills: [] },
  { id: 'chunyuqiong', name: '淳于琼', faction: 'yuan', lead: 70, war: 80, int: 40, pol: 30, charm: 45, skills: [] },
  { id: 'shenpei', debutYear: 189, name: '审配', faction: 'yuan', lead: 70, war: 62, int: 64, pol: 66, charm: 58, skills: [] },
  { id: 'fengji', debutYear: 189, name: '逢纪', faction: 'yuan', lead: 62, war: 40, int: 80, pol: 70, charm: 52, skills: [] },
  { id: 'xuyou', debutYear: 184, name: '许攸', faction: 'yuan', lead: 58, war: 44, int: 84, pol: 68, charm: 55, skills: [] },
  { id: 'guotu', debutYear: 189, name: '郭图', faction: 'yuan', lead: 60, war: 42, int: 78, pol: 62, charm: 50, skills: [] },
  // ----- 刘备 -----
  { id: 'liubei', name: '刘备', faction: 'liu', lead: 76, war: 72, int: 74, pol: 82, charm: 95, skills: ['guli'] },
  { id: 'guanyu', name: '关羽', faction: 'liu', lead: 95, war: 97, int: 78, pol: 62, charm: 82, skills: ['wushuang'] },
  { id: 'zhangfei', name: '张飞', faction: 'liu', lead: 86, war: 98, int: 42, pol: 30, charm: 42, skills: [] },
  { id: 'jianyong', name: '简雍', faction: 'liu', lead: 58, war: 40, int: 74, pol: 70, charm: 85, skills: [] },
  { id: 'mizhu', debutYear: 193, name: '糜竺', faction: 'liu', lead: 56, war: 46, int: 66, pol: 80, charm: 80, skills: [] },
  // ----- 孙坚 -----
  { id: 'sunjian', name: '孙坚', faction: 'sun', lead: 88, war: 90, int: 64, pol: 62, charm: 76, skills: ['fubing'] },
  { id: 'sunce', debutYear: 191, name: '孙策', faction: 'sun', lead: 90, war: 92, int: 62, pol: 58, charm: 88, skills: ['wushuang'] },
  { id: 'huanggai', name: '黄盖', faction: 'sun', lead: 80, war: 84, int: 68, pol: 60, charm: 68, skills: [] },
  { id: 'chengpu', name: '程普', faction: 'sun', lead: 76, war: 76, int: 70, pol: 68, charm: 72, skills: [] },
  { id: 'handang', name: '韩当', faction: 'sun', lead: 74, war: 78, int: 56, pol: 52, charm: 60, skills: [] },
  { id: 'zhuzhi', debutYear: 188, name: '朱治', faction: 'sun', lead: 70, war: 72, int: 64, pol: 60, charm: 66, skills: [] },
  // ----- 刘焉（益州）-----
  { id: 'liuyan', name: '刘焉', faction: 'liuyan', lead: 56, war: 50, int: 78, pol: 82, charm: 74, skills: [] },
  { id: 'liuzhang', debutYear: 194, name: '刘璋', faction: 'liuyan', lead: 40, war: 45, int: 50, pol: 58, charm: 50, skills: [] },
  { id: 'yanyan', name: '严颜', faction: 'liuyan', lead: 78, war: 82, int: 55, pol: 45, charm: 62, skills: [] },
  { id: 'fazheng', debutYear: 196, name: '法正', faction: 'liuyan', lead: 62, war: 35, int: 95, pol: 90, charm: 58, skills: ['huoji'] },
  { id: 'huangquan', debutYear: 194, name: '黄权', faction: 'liuyan', lead: 76, war: 72, int: 70, pol: 66, charm: 72, skills: [] },
  // ----- 张鲁 -----
  { id: 'zhanglu', name: '张鲁', faction: 'zhanglu', lead: 55, war: 50, int: 70, pol: 72, charm: 76, skills: [] },
  { id: 'yangbai', name: '杨柏', faction: 'zhanglu', lead: 60, war: 62, int: 50, pol: 40, charm: 50, skills: [] },
  // ----- 孔融 -----
  { id: 'kongrong', name: '孔融', faction: 'kong', lead: 58, war: 48, int: 72, pol: 78, charm: 88, skills: [] },
  // ----- 在野贤才（可搜索登用）-----
  // 曹营遗贤
  { id: 'zhangliao', debutYear: 188, name: '张辽', faction: null, lead: 92, war: 93, int: 74, pol: 70, charm: 74, skills: ['fubing'] },
  { id: 'zhanghe', debutYear: 184, name: '张郃', faction: null, lead: 88, war: 89, int: 72, pol: 64, charm: 64, skills: [] },
  { id: 'xuhuang', debutYear: 195, name: '徐晃', faction: null, lead: 86, war: 90, int: 58, pol: 46, charm: 70, skills: [] },
  { id: 'yuejin', debutYear: 189, name: '乐进', faction: null, lead: 80, war: 84, int: 56, pol: 48, charm: 58, skills: [] },
  { id: 'yujin', debutYear: 184, name: '于禁', faction: null, lead: 76, war: 78, int: 70, pol: 68, charm: 58, skills: [] },
  { id: 'lidian', debutYear: 190, name: '李典', faction: null, lead: 78, war: 80, int: 72, pol: 66, charm: 78, skills: [] },
  { id: 'pangde', debutYear: 190, name: '庞德', faction: null, lead: 80, war: 88, int: 52, pol: 38, charm: 60, skills: [] },
  { id: 'dianwei', debutYear: 191, name: '典韦', faction: null, lead: 68, war: 93, int: 35, pol: 25, charm: 50, skills: [] },
  { id: 'xuchu', debutYear: 197, name: '许褚', faction: null, lead: 70, war: 92, int: 30, pol: 20, charm: 46, skills: [] },
  { id: 'guojia', debutYear: 196, name: '郭嘉', faction: null, lead: 46, war: 28, int: 94, pol: 62, charm: 74, skills: [] },
  { id: 'xunyou', debutYear: 189, name: '荀攸', faction: null, lead: 60, war: 42, int: 90, pol: 86, charm: 76, skills: [] },
  { id: 'jiaxu', name: '贾诩', faction: null, lead: 68, war: 52, int: 95, pol: 70, charm: 70, skills: [] },
  { id: 'chengyu', debutYear: 192, name: '程昱', faction: null, lead: 64, war: 46, int: 88, pol: 76, charm: 60, skills: [] },
  { id: 'manchong', debutYear: 190, name: '满宠', faction: null, lead: 72, war: 58, int: 80, pol: 78, charm: 70, skills: [] },
  // 荆襄湘水之才
  { id: 'huangzhong', debutYear: 190, name: '黄忠', faction: null, lead: 88, war: 94, int: 60, pol: 50, charm: 66, skills: ['liannu'] },
  { id: 'weiyan', debutYear: 208, name: '魏延', faction: null, lead: 84, war: 87, int: 62, pol: 44, charm: 50, skills: [] },
  // ----- 刘表（夏口）-----
  { id: 'liubiao', name: '刘表', faction: 'liubiao', lead: 62, war: 50, int: 76, pol: 80, charm: 78, skills: [] },
  { id: 'kuailiang', name: '蒯良', faction: 'liubiao', lead: 70, war: 72, int: 66, pol: 60, charm: 68, skills: [] },
  { id: 'kuaiyue', name: '蒯越', faction: 'liubiao', lead: 66, war: 68, int: 64, pol: 56, charm: 72, skills: [] },
  { id: 'caimao', name: '蔡瑁', faction: 'liubiao', lead: 68, war: 55, int: 72, pol: 66, charm: 60, skills: [] },
  // ----- 士燮（交趾）、公孙度（辽东）-----
  { id: 'shixie', name: '士燮', faction: 'shixie', lead: 72, war: 60, int: 78, pol: 82, charm: 84, skills: [] },
  { id: 'gongsundu', name: '公孙度', faction: 'gongsundu', lead: 73, war: 70, int: 65, pol: 68, charm: 58, skills: [] },
  // 卧龙凤雏与孔明师弟
  { id: 'zhugeliang', debutYear: 207, name: '诸葛亮', faction: null, lead: 90, war: 38, int: 98, pol: 95, charm: 90, skills: [] },
  { id: 'pangtong', debutYear: 209, name: '庞统', faction: null, lead: 72, war: 42, int: 92, pol: 68, charm: 45, skills: [] },
  { id: 'xushu', debutYear: 201, name: '徐庶', faction: null, lead: 60, war: 38, int: 92, pol: 72, charm: 68, skills: [] },
  { id: 'jiangwei', debutYear: 228, name: '姜维', faction: null, lead: 86, war: 84, int: 88, pol: 70, charm: 78, skills: [] },
  // 江东
  { id: 'zhouyu', debutYear: 194, name: '周瑜', faction: null, lead: 92, war: 72, int: 95, pol: 82, charm: 86, skills: ['huoji'] },
  { id: 'lvmeng', debutYear: 198, name: '吕蒙', faction: null, lead: 84, war: 80, int: 78, pol: 62, charm: 70, skills: [] },
  { id: 'luxun', debutYear: 203, name: '陆逊', faction: null, lead: 84, war: 58, int: 94, pol: 76, charm: 76, skills: [] },
  { id: 'taishici', debutYear: 193, name: '太史慈', faction: null, lead: 84, war: 89, int: 60, pol: 50, charm: 72, skills: ['liannu'] },
  { id: 'ganning', debutYear: 194, name: '甘宁', faction: null, lead: 82, war: 90, int: 58, pol: 40, charm: 58, skills: [] },
  { id: 'zhaoyun', debutYear: 191, name: '赵云', faction: null, lead: 91, war: 95, int: 76, pol: 65, charm: 80, skills: [] },
  { id: 'machao', debutYear: 196, name: '马超', faction: null, lead: 90, war: 96, int: 45, pol: 40, charm: 82, skills: [] },
  // ----- 董卓（凉州系；后到的旧部按登场年以在野放出，不强复历史阵营）-----
  { id: 'dongzhuo', name: '董卓', faction: 'dongzhuo', lead: 60, war: 80, int: 50, pol: 30, charm: 32, skills: [] },
  { id: 'lvbu', debutYear: 189, name: '吕布', faction: null, lead: 90, war: 100, int: 30, pol: 20, charm: 55, skills: ['wushuang'] },
  { id: 'huaxiong', debutYear: 190, name: '华雄', faction: 'dongzhuo', lead: 82, war: 88, int: 45, pol: 30, charm: 52, skills: ['liannu'] },
  { id: 'liru', debutYear: 189, name: '李儒', faction: 'dongzhuo', lead: 50, war: 30, int: 90, pol: 88, charm: 62, skills: [] },
  { id: 'xurong', debutYear: 189, name: '徐荣', faction: 'dongzhuo', lead: 74, war: 76, int: 55, pol: 42, charm: 66, skills: [] },
  { id: 'gaoshun', debutYear: 196, name: '高顺', faction: null, lead: 74, war: 86, int: 46, pol: 34, charm: 62, skills: [] },
  // 河朔、颍川名士
  { id: 'gongsunzan', name: '公孙瓒', faction: 'gongsunzan', lead: 82, war: 86, int: 54, pol: 46, charm: 66, skills: [] },
  { id: 'yangang', name: '严纲', faction: 'gongsunzan', lead: 76, war: 84, int: 48, pol: 38, charm: 56, skills: [] },
  { id: 'tiankai', name: '田楷', faction: 'gongsunzan', lead: 72, war: 74, int: 50, pol: 46, charm: 56, skills: [] },
  { id: 'wangyun', name: '王允', faction: null, lead: 56, war: 44, int: 76, pol: 70, charm: 72, skills: [] },
  { id: 'chengong', debutYear: 192, name: '陈宫', faction: null, lead: 64, war: 50, int: 86, pol: 58, charm: 60, skills: [] },
  { id: 'simayi', debutYear: 208, name: '司马懿', faction: null, lead: 88, war: 60, int: 96, pol: 82, charm: 74, skills: [] },
];

// 寿春袁术、徐州陶谦各守一镇：名册中二人184年已登场，开局即在编
const OPENING_GENERAL_FACTIONS: Record<string, FactionId> = { yuanshu: 'yuanshu', taoqian: 'taoqian' };
GEN_SEEDS.push(...[...EXTRA_GENERALS, ...HERO_GENERALS].map((g) => ({ ...g, faction: OPENING_GENERAL_FACTIONS[g.id] ?? null })));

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
  { id: 'dongzhuo', name: '董卓军', color: '#a54a72' },
  { id: 'gongsunzan', name: '公孙瓒军', color: '#367e7c' },
  { id: 'liubiao', name: '刘表军', color: '#6a994e' },
  { id: 'shixie', name: '士燮军', color: '#3aa6b9' },
  { id: 'gongsundu', name: '公孙度军', color: '#5a63b2' },
  { id: 'yuanshu', name: '袁术军', color: '#c9743b' },
  { id: 'taoqian', name: '陶谦军', color: '#6f8fa8' },
];

export function createGame(seed = 20261212, scenario: ScenarioId = 'classic'): GameState {
  const rng = new Rng(seed);

  const cities: Record<string, City> = {};
  for (const c of CITY_SEEDS) {
    cities[c.id] = {
      id: c.id,
      name: c.name,
      ...projectGeo(CITY_LOCATIONS[c.id]),
      kind: c.kind,
      size: c.size,
      owner: c.owner,
      terrain: c.terrain,
      neighbors: [],
      water: [],
      commerce: c.commerce,
      agriculture: c.agriculture,
      defense: c.defense,
      gold: c.gold,
      food: c.food,
      garrison: c.garrison,
      mix: apportionMix(c.garrison, recruitBias(c)), // 初始驻军按选址与类型成军
      reserve: 0,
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
  // 配表自检：副城须附于城池，港口须靠附城池；陆路须配地形；构成守恒
  for (const c of Object.values(cities)) {
    if (c.kind === 'fort' && (!c.mainId || cities[c.mainId]?.kind !== 'city')) {
      throw new Error(`副城 ${c.id} 未附于城池`);
    }
    if (c.kind === 'port' && (!c.linkId || cities[c.linkId]?.kind !== 'city')) {
      throw new Error(`港口 ${c.id} 未靠附城池`);
    }
    if (mixTotal(c.mix) !== c.garrison) {
      throw new Error(`城池 ${c.id} 初始构成与驻军不守恒`);
    }
  }
  for (const [a, b] of EDGE_PAIRS) {
    if (!EDGE_TERRAINS[edgeKey(a, b)]) throw new Error(`道路未配地形: ${a}-${b}`);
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
    if (generals[g.id]) throw new Error(`重复武将: ${g.id}`);
    const debutYear = scenario === 'heroes' ? 184 : (g.debutYear ?? 184);
    const faction = debutYear <= 184 ? g.faction : null;
    generals[g.id] = {
      id: g.id,
      name: g.name,
      debutYear,
      lead: g.lead,
      war: g.war,
      int: g.int,
      pol: g.pol,
      charm: g.charm,
      female: g.female,
      skills: skillsForGeneral(g.name),
      faction,
      cityId: null,
      captive: false,
      loyalty: g.loyalty ?? 80,
      acted: false,
      dead: false,
      rank: faction ? initialRankFor(g.lead) : 'common',
      merit: 0,
    };
    if (faction) (byFaction[faction] ??= []).push(g.id);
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
    scenario,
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
    { year: 184, month: 7, kind: 'event', text: '中平元年七月，巨鹿张角以太平道聚众起义，自称天公将军，弟张宝、张梁号地公、人公将军。皆以黄巾为标志，世称「黄巾」。州郡震动，贼众已据钜鹿、濮阳、宛、襄阳，势倾冀荆。' },
    { year: 184, month: 7, kind: 'event', text: '京师震动，遣皇甫嵩、朱儁、卢植分兵讨贼，诏天下州郡募义兵。群雄并起之局，自此时始。' },
    { year: 184, month: 7, kind: 'event', text: '董卓起于凉州并州，公孙瓒显兵幽燕，袁绍据邺、袁术据寿春、陶谦守徐州，各据形胜，坐拥文武，伺时而动。' },
    { year: 184, month: 7, kind: 'event', text: '刘表镇夏口而抚荆南，刘焉据成都，张鲁保汉中，士燮守交趾，公孙度起辽东——群雄各拥土地，观天下之变。' },
    { year: 184, month: 7, kind: 'event', text: '你奉命起于曹操军，据陈留、许昌两城。当此乱世，何以图之？' },
  );
  if (scenario === 'heroes') {
    state.log.push({ year: 184, month: 7, kind: 'event', text: '英雄集结：天下群英不拘年份，皆于此时在野待聘。访贤可得三国名将与后世英豪。' });
  }
  return state;
}
