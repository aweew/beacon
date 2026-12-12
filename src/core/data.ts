import { City, Faction, FactionId, General, GameState, SkillDef } from './types';
import { Rng } from './rng';

export const SKILLS: Record<string, SkillDef> = {
  wushuang: { id: 'wushuang', name: '无双', desc: '单挑中造成伤害 +25%' },
  liannu: { id: 'liannu', name: '连弩', desc: '攻城/野战进攻时战力 +12%' },
  huoji: { id: 'huoji', name: '火计', desc: '进攻时战力 +18%（领队智力均低于70则减半为 -5%）' },
  fubing: { id: 'fubing', name: '伏兵', desc: '守城时战力 +15%' },
  guli: { id: 'guli', name: '鼓舞', desc: '军队士气加成效果 +10%' },
};

interface CitySeed {
  id: string;
  name: string;
  x: number;
  y: number;
  size: number;
  owner: FactionId | null;
  commerce: number;
  agriculture: number;
  defense: number;
  gold: number;
  food: number;
  garrison: number;
  morale: number;
}

// 189年（中平六年）简版地图：15城
const CITY_SEEDS: CitySeed[] = [
  { id: 'zhuo', name: '邺', x: 470, y: 80, size: 4, owner: 'yuan', commerce: 380, agriculture: 420, defense: 160, gold: 1200, food: 2600, garrison: 10000, morale: 70 },
  { id: 'ye', name: '汲', x: 400, y: 175, size: 3, owner: 'yuan', commerce: 260, agriculture: 300, defense: 110, gold: 700, food: 1600, garrison: 7000, morale: 70 },
  { id: 'pingyuan', name: '平原', x: 545, y: 140, size: 3, owner: 'yuan', commerce: 240, agriculture: 280, defense: 100, gold: 600, food: 1500, garrison: 6000, morale: 68 },
  { id: 'beihai', name: '北海', x: 650, y: 185, size: 2, owner: 'kong', commerce: 220, agriculture: 240, defense: 80, gold: 500, food: 1200, garrison: 4000, morale: 60 },
  { id: 'chenliu', name: '陈留', x: 565, y: 262, size: 3, owner: 'cao', commerce: 300, agriculture: 340, defense: 120, gold: 800, food: 1800, garrison: 7000, morale: 75 },
  { id: 'xuchang', name: '许昌', x: 490, y: 325, size: 4, owner: 'cao', commerce: 360, agriculture: 400, defense: 150, gold: 1000, food: 2200, garrison: 8000, morale: 75 },
  { id: 'luoyang', name: '洛阳', x: 385, y: 250, size: 5, owner: 'dong', commerce: 520, agriculture: 430, defense: 260, gold: 3000, food: 5000, garrison: 15000, morale: 55 },
  { id: 'changan', name: '长安', x: 255, y: 262, size: 5, owner: 'dong', commerce: 460, agriculture: 380, defense: 230, gold: 2200, food: 3800, garrison: 12000, morale: 55 },
  { id: 'wancheng', name: '宛', x: 430, y: 395, size: 3, owner: 'dong', commerce: 280, agriculture: 300, defense: 120, gold: 800, food: 1600, garrison: 8000, morale: 55 },
  { id: 'xiaopei', name: '小沛', x: 665, y: 305, size: 3, owner: 'liu', commerce: 240, agriculture: 280, defense: 100, gold: 500, food: 1200, garrison: 5000, morale: 78 },
  { id: 'xiangyang', name: '襄阳', x: 420, y: 480, size: 4, owner: 'liubiao', commerce: 340, agriculture: 380, defense: 160, gold: 1000, food: 2200, garrison: 9000, morale: 68 },
  { id: 'hanzhong', name: '汉中', x: 190, y: 385, size: 3, owner: 'zhanglu', commerce: 240, agriculture: 300, defense: 130, gold: 600, food: 1500, garrison: 6000, morale: 65 },
  { id: 'chengdu', name: '成都', x: 110, y: 495, size: 4, owner: 'liuzhang', commerce: 380, agriculture: 450, defense: 150, gold: 1200, food: 2800, garrison: 8000, morale: 66 },
  { id: 'jianye', name: '建业', x: 745, y: 395, size: 3, owner: 'sun', commerce: 300, agriculture: 320, defense: 110, gold: 900, food: 1800, garrison: 7000, morale: 70 },
  { id: 'changsha', name: '长沙', x: 525, y: 555, size: 3, owner: 'sun', commerce: 260, agriculture: 320, defense: 100, gold: 700, food: 1600, garrison: 6000, morale: 70 },
];

const EDGE_PAIRS: [string, string][] = [
  ['zhuo', 'ye'],
  ['zhuo', 'pingyuan'],
  ['ye', 'pingyuan'],
  ['ye', 'luoyang'],
  ['pingyuan', 'beihai'],
  ['beihai', 'xiaopei'],
  ['chenliu', 'xuchang'],
  ['chenliu', 'luoyang'],
  ['chenliu', 'xiaopei'],
  ['xuchang', 'luoyang'],
  ['xuchang', 'wancheng'],
  ['luoyang', 'changan'],
  ['luoyang', 'wancheng'],
  ['changan', 'hanzhong'],
  ['wancheng', 'xiangyang'],
  ['xiangyang', 'changsha'],
  ['hanzhong', 'chengdu'],
  ['xiaopei', 'jianye'],
  ['jianye', 'changsha'],
];

interface GenSeed {
  id: string;
  name: string;
  faction: FactionId | null; // null = 在野
  lead: number;
  war: number;
  int: number;
  pol: number;
  skills: string[];
  loyalty?: number;
}

const GEN_SEEDS: GenSeed[] = [
  // 曹操（玩家）
  { id: 'caocao', name: '曹操', faction: 'cao', lead: 96, war: 72, int: 91, pol: 94, skills: ['guli'] },
  { id: 'xiahoudun', name: '夏侯惇', faction: 'cao', lead: 89, war: 90, int: 60, pol: 70, skills: ['fubing'] },
  { id: 'xiahuiyuan', name: '夏侯渊', faction: 'cao', lead: 86, war: 88, int: 52, pol: 48, skills: [] },
  { id: 'caoren', name: '曹仁', faction: 'cao', lead: 85, war: 84, int: 64, pol: 58, skills: [] },
  { id: 'xunyu', name: '荀彧', faction: 'cao', lead: 62, war: 40, int: 96, pol: 98, skills: [] },
  // 袁绍
  { id: 'yuanshao', name: '袁绍', faction: 'yuan', lead: 80, war: 68, int: 70, pol: 66, skills: [] },
  { id: 'yanliang', name: '颜良', faction: 'yuan', lead: 84, war: 90, int: 40, pol: 30, skills: [] },
  { id: 'wenchou', name: '文丑', faction: 'yuan', lead: 78, war: 92, int: 35, pol: 25, skills: [] },
  { id: 'tianfeng', name: '田丰', faction: 'yuan', lead: 68, war: 42, int: 90, pol: 88, skills: [] },
  { id: 'jushou', name: '沮授', faction: 'yuan', lead: 74, war: 50, int: 88, pol: 86, skills: [] },
  { id: 'chunyuqiong', name: '淳于琼', faction: 'yuan', lead: 70, war: 80, int: 40, pol: 30, skills: [] },
  // 刘备
  { id: 'liubei', name: '刘备', faction: 'liu', lead: 76, war: 72, int: 74, pol: 82, skills: ['guli'] },
  { id: 'guanyu', name: '关羽', faction: 'liu', lead: 95, war: 97, int: 78, pol: 62, skills: ['wushuang'] },
  { id: 'zhangfei', name: '张飞', faction: 'liu', lead: 86, war: 98, int: 42, pol: 30, skills: [] },
  // 董卓
  { id: 'dongzhuo', name: '董卓', faction: 'dong', lead: 60, war: 80, int: 50, pol: 30, skills: [], loyalty: 85 },
  { id: 'lvbu', name: '吕布', faction: 'dong', lead: 90, war: 100, int: 30, pol: 20, skills: ['wushuang'], loyalty: 65 },
  { id: 'huaxiong', name: '华雄', faction: 'dong', lead: 82, war: 88, int: 45, pol: 30, skills: ['liannu'], loyalty: 75 },
  { id: 'liru', name: '李儒', faction: 'dong', lead: 50, war: 30, int: 90, pol: 88, skills: [], loyalty: 80 },
  { id: 'xurong', name: '徐荣', faction: 'dong', lead: 74, war: 76, int: 55, pol: 42, skills: [], loyalty: 78 },
  // 刘表
  { id: 'liubiao', name: '刘表', faction: 'liubiao', lead: 62, war: 50, int: 76, pol: 80, skills: [] },
  { id: 'huangzhong', name: '黄忠', faction: 'liubiao', lead: 88, war: 94, int: 60, pol: 50, skills: ['liannu'] },
  { id: 'kuailiang', name: '蒯良', faction: 'liubiao', lead: 70, war: 72, int: 66, pol: 60, skills: [] },
  { id: 'caimao', name: '蔡瑁', faction: 'liubiao', lead: 68, war: 55, int: 72, pol: 66, skills: [] },
  // 孙坚
  { id: 'sunjian', name: '孙坚', faction: 'sun', lead: 88, war: 90, int: 64, pol: 62, skills: ['fubing'] },
  { id: 'sunce', name: '孙策', faction: 'sun', lead: 90, war: 92, int: 62, pol: 58, skills: ['wushuang'] },
  { id: 'huanggai', name: '黄盖', faction: 'sun', lead: 80, war: 84, int: 68, pol: 60, skills: [] },
  { id: 'chengpu', name: '程普', faction: 'sun', lead: 76, war: 76, int: 70, pol: 68, skills: [] },
  { id: 'handang', name: '韩当', faction: 'sun', lead: 74, war: 78, int: 56, pol: 52, skills: [] },
  // 刘璋
  { id: 'liuzhang', name: '刘璋', faction: 'liuzhang', lead: 40, war: 45, int: 50, pol: 58, skills: [] },
  { id: 'yanyan', name: '严颜', faction: 'liuzhang', lead: 78, war: 82, int: 55, pol: 45, skills: [] },
  { id: 'fazheng', name: '法正', faction: 'liuzhang', lead: 62, war: 35, int: 95, pol: 90, skills: ['huoji'] },
  // 张鲁
  { id: 'zhanglu', name: '张鲁', faction: 'zhanglu', lead: 55, war: 50, int: 70, pol: 72, skills: [] },
  { id: 'yangbai', name: '杨柏', faction: 'zhanglu', lead: 60, war: 62, int: 50, pol: 40, skills: [] },
  // 孔融
  { id: 'kongrong', name: '孔融', faction: 'kong', lead: 58, war: 48, int: 72, pol: 78, skills: [] },
  // 在野武将（可搜索登用）
  { id: 'zhaoyun', name: '赵云', faction: null, lead: 91, war: 95, int: 76, pol: 65, skills: [] },
  { id: 'xuchu', name: '许褚', faction: null, lead: 70, war: 92, int: 30, pol: 20, skills: [] },
  { id: 'dianwei', name: '典韦', faction: null, lead: 68, war: 93, int: 35, pol: 25, skills: [] },
  { id: 'zhangliao', name: '张辽', faction: null, lead: 92, war: 93, int: 74, pol: 70, skills: ['fubing'] },
  { id: 'taishici', name: '太史慈', faction: null, lead: 84, war: 89, int: 60, pol: 50, skills: ['liannu'] },
  { id: 'ganning', name: '甘宁', faction: null, lead: 82, war: 90, int: 58, pol: 40, skills: [] },
  { id: 'lidian', name: '李典', faction: null, lead: 78, war: 80, int: 72, pol: 66, skills: [] },
  { id: 'yujin', name: '于禁', faction: null, lead: 76, war: 78, int: 70, pol: 68, skills: [] },
  { id: 'pangde', name: '庞德', faction: null, lead: 80, war: 88, int: 52, pol: 38, skills: [] },
  { id: 'machao', name: '马超', faction: null, lead: 90, war: 96, int: 45, pol: 40, skills: [] },
  { id: 'weiyan', name: '魏延', faction: null, lead: 84, war: 87, int: 62, pol: 44, skills: [] },
];

const FACTION_SEEDS: Faction[] = [
  { id: 'cao', name: '曹操军', color: '#4f8fdd', isPlayer: true },
  { id: 'yuan', name: '袁绍军', color: '#d05353' },
  { id: 'dong', name: '董卓军', color: '#8a4fbd' },
  { id: 'liu', name: '刘备军', color: '#3fa66a' },
  { id: 'sun', name: '孙坚军', color: '#e0a13c' },
  { id: 'liubiao', name: '刘表军', color: '#4fb3c6' },
  { id: 'liuzhang', name: '刘璋军', color: '#a67c52' },
  { id: 'zhanglu', name: '张鲁军', color: '#b8a13c' },
  { id: 'kong', name: '孔融军', color: '#8f9aa8' },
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
      size: c.size,
      owner: c.owner,
      neighbors: [],
      commerce: c.commerce,
      agriculture: c.agriculture,
      defense: c.defense,
      gold: c.gold,
      food: c.food,
      garrison: c.garrison,
      morale: c.morale,
    };
  }
  for (const [a, b] of EDGE_PAIRS) {
    if (!cities[a] || !cities[b]) throw new Error(`未知城连接: ${a}-${b}`);
    cities[a].neighbors.push(b);
    cities[b].neighbors.push(a);
  }

  const factions: Record<FactionId, Faction> = {};
  for (const f of FACTION_SEEDS) factions[f.id] = { ...f };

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
      skills: [...g.skills],
      faction: g.faction,
      cityId: null,
      captive: false,
      loyalty: g.loyalty ?? 80,
      acted: false,
      dead: false,
    };
    if (g.faction) (byFaction[g.faction] ??= []).push(g.id);
  }
  for (const [fid, gids] of Object.entries(byFaction)) {
    const fCities = Object.values(cities).filter((c) => c.owner === fid);
    gids.forEach((gid, i) => {
      if (fCities.length === 0) throw new Error(`势力 ${fid} 无城池却有待分配武将`);
      generals[gid].cityId = fCities[i % fCities.length].id;
    });
  }

  const state: GameState = {
    rng,
    seed,
    year: 189,
    month: 1,
    turnCount: 0,
    cities,
    generals,
    factions,
    playerFaction: 'cao',
    log: [],
    winner: null,
  };
  state.log.push(
    { year: 189, month: 1, kind: 'event', text: '中平六年，董卓入洛阳，废立天子，山东群雄讨董之心暗涌。' },
    { year: 189, month: 1, kind: 'event', text: '你奉命起于曹操军，据许昌、陈留两城，当此乱世，何以图之？' },
  );
  return state;
}
