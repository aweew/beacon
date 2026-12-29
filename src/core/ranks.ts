import type { GameState, General, RankDef, RankId } from './types';

export type Career = 'military' | 'civil';

// 两条仕途共用功勋和月俸，名额按势力、官职独立计算。
// 武职标识、武职、文职、功勋、武职领兵、月俸、限额
const grades: [string, string, string, number, number, number, number?][] = [
  ['dubo', '都伯', '书佐', 0, 3000, 1],
  ['junsima', '军司马', '县丞', 5, 4000, 2],
  ['duwei', '都尉', '主簿', 12, 5000, 3],
  ['xiaowei', '校尉', '县令', 22, 6000, 4],
  ['pijiang', '裨将军', '别驾', 35, 7000, 5],
  ['qianjiang', '偏将军', '长史', 50, 8000, 6],
  ['zhonglang', '中郎将', '太守', 70, 9000, 7],
  ['yamen', '牙门将军', '刺史', 95, 10000, 8],
  ['zhenjun', '镇军将军', '尚书郎', 125, 12000, 9],
  ['zhengjun', '征军将军', '尚书', 160, 14000, 10],
  ['qianjun', '前将军', '侍中', 200, 16000, 11],
  ['wei', '卫将军', '尚书仆射', 250, 18000, 12],
  ['cheqi', '车骑将军', '尚书令', 310, 20000, 14, 4],
  ['puluo', '骠骑将军', '司徒', 380, 22000, 16, 2],
  ['grand', '大将军', '丞相', 460, 25000, 20, 1],
];

/** 生成同阶文武官职，文官领兵至多八千，每阶增加一点政治 */
const ladder = (career: Career): RankDef[] => grades.map(([id, military, civil, merit, cap, salary, limit], index) => ({
  id: career === 'civil' ? `civil-${index + 1}` : id,
  name: career === 'civil' ? civil : military,
  cap: career === 'civil' ? Math.min(8000, cap) : cap,
  politics: career === 'civil' ? index + 1 : 0,
  career, level: index + 1, merit, salary, limit,
}));

export const careers = { military: ladder('military'), civil: ladder('civil') };
const common: RankDef = { id: 'common', name: '白身', level: 0, cap: 0, salary: 0, merit: 0, politics: 0 };
export const RANK_LADDER = [common, ...careers.military];
export const RANKS: Record<RankId, RankDef> = Object.fromEntries([...RANK_LADDER, ...careers.civil].map(r => [r.id, r]));

/** 仅用基础能力定仕途，宝物与后续成长不改变路线 */
export const careerFor = (g: General): Career =>
  Math.max(g.int, g.pol) > Math.max(g.lead, g.war) ? 'civil' : 'military';

/** 初授最高六阶，武官看统率，文官取智力与政治较高者 */
export const initialRankFor = (person: General | number): RankId => {
  const career = typeof person === 'number' ? 'military' : careerFor(person);
  const value = typeof person === 'number' ? person : career === 'civil' ? Math.max(person.int, person.pol) : person.lead;
  const level = value >= 88 ? 6 : value >= 78 ? 4 : value >= 70 ? 3 : value >= 60 ? 2 : 1;
  return careers[career][level - 1].id;
};

/** 按本路线逐级迁转，白身须先入仕 */
export const nextRankOf = (id: RankId): RankDef | null => {
  const current = RANKS[id];
  return current?.career ? careers[current.career][current.level] ?? null : null;
};

/** 被俘期间保留官位，阵亡、离任或转投其他势力后释放 */
export const holdersOf = (game: GameState, faction: string, rank: RankDef): General[] =>
  Object.values(game.generals).filter(g => !g.dead && g.faction === faction && g.rank === rank.id);

/** 旧档按领兵能力向上匹配新阶梯，保留已取得的高阶武职和功勋 */
export const migrateRank = (g: General): RankId => {
  if (!g.faction) return 'common';
  if (g.rank === 'common') return initialRankFor(g);
  if (g.rank === 'qianjiang') return 'zhenjun';
  if (g.rank === 'xiaowei') return careers[careerFor(g)][5].id;
  if (g.rank === 'duwei') return careers[careerFor(g)][2].id;
  return g.rank;
};
