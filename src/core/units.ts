/**
 * 兵种与地形：配表即内容。
 *
 * 体系设计（规则与表现分离，全部数值在此配表，调平衡先动这里）：
 * - 兵种构成：各据点驻军分步/骑/弓/水四兵种，记于 City.mix；
 *   募兵按据点征募偏向入役，训练可改练兵种，损耗按构成比例折减，
 *   恒有「构成之和 = 驻军数」（增减员一律经 engine 的构成守恒助手）。
 * - 地形：每条道路与水路各有地形（data.ts EDGE_TERRAIN_SEEDS），
 *   每座据点选址各有地形（data.ts CITY_SEEDS.terrain）。
 *   攻方按「来路地形」、守方按「守地地形」查同一张系数矩阵——兵种 × 地形。
 * - 战力换算：有效兵力 = Σ 构成[兵种] × 系数[兵种][地形]；
 *   攻防战力公式（武将统武、士气、技能、器械、城防）不变，仅兵数输入换为有效兵力。
 * - 藏兵为乡勇团练，守城时一律按步兵计算。
 */
import { City, TerrainId, TroopMix, TroopTypeId } from './types';

/** 兵种展示顺序 */
export const TROOP_ORDER: TroopTypeId[] = ['inf', 'cav', 'arc', 'nav'];

export interface TroopTypeDef {
  id: TroopTypeId;
  name: string;
  desc: string; // 特征一句（UI 用）
}

export const TROOP_TYPES: Record<TroopTypeId, TroopTypeDef> = {
  inf: { id: 'inf', name: '步兵', desc: '军旅之本，诸地形皆可用；山地小利，森林稍受阻。' },
  cav: { id: 'cav', name: '骑兵', desc: '冲击突击，草地平原大利；山地森林水域大损。' },
  arc: { id: 'arc', name: '弓兵', desc: '远射压制，丘陵地利；攻城箭雨加成，森林受阻。' },
  nav: { id: 'nav', name: '水兵', desc: '如鱼得水，水路大利；登陆作战几乎无力。唯江河之城可练。' },
};

export interface TerrainDef {
  id: TerrainId;
  name: string;
  desc: string; // 地形一句（UI 用）
}

export const TERRAINS: Record<TerrainId, TerrainDef> = {
  plain: { id: 'plain', name: '平原', desc: '坦荡四达，车骑齐行，诸兵种无所不宜。' },
  grass: { id: 'grass', name: '草地', desc: '草莽丰茂，纵横无际，乃骑兵驰突之地。' },
  mountain: { id: 'mountain', name: '山地', desc: '峰峦阻险，道路崎岖；骑兵展布大困，步兵守险有利。' },
  forest: { id: 'forest', name: '森林', desc: '林密蔽日，队法难行；骑兵冲传受限，弓兵射界受遮。' },
  hill: { id: 'hill', name: '丘陵', desc: '冈峦起伏，据高观察；弓兵得势，骑兵稍逊。' },
  river: { id: 'river', name: '江河', desc: '江汉横隔，津渡需舟师；水兵游行自如，余兵种苦于越江。' },
  sea: { id: 'sea', name: '水路', desc: '洪波浩渺，舟师往还自如；陆军渡海仰攻，举步维艰。' },
};

/**
 * 兵种 × 地形战力系数矩阵（行兵种、列地形）。
 * 要义：草地利骑、水路利水、山险林密损骑、丘陵利弓、步兵持平、水兵登陆几乎无力。
 */
export const TERRAIN_MATRIX: Record<TroopTypeId, Record<TerrainId, number>> = {
  //        平原   草地   山地   森林   丘陵   江河   水路
  inf: { plain: 1.0, grass: 1.0, mountain: 1.05, forest: 0.95, hill: 1.0, river: 0.85, sea: 0.5 },
  cav: { plain: 1.1, grass: 1.25, mountain: 0.6, forest: 0.65, hill: 0.9, river: 0.75, sea: 0.3 },
  arc: { plain: 1.0, grass: 1.0, mountain: 0.95, forest: 0.85, hill: 1.1, river: 0.85, sea: 0.5 },
  nav: { plain: 0.5, grass: 0.5, mountain: 0.35, forest: 0.4, hill: 0.45, river: 0.75, sea: 1.3 },
};

/** 弓兵攻城压制：攻打城池（kind=city）时弓兵分量额外加成 */
export const ARC_SIEGE_BONUS = 1.15;

// ---------- 构成运算 ----------

export const emptyMix = (): TroopMix => ({ inf: 0, cav: 0, arc: 0, nav: 0 });

export const mixTotal = (m: TroopMix): number => m.inf + m.cav + m.arc + m.nav;

/** 最大余数法：把 n 份整数兵按权重分入各兵种，保证各项为整数且合计恰为 n */
export function apportionMix(n: number, weights: TroopMix): TroopMix {
  const out = emptyMix();
  const wTotal = mixTotal(weights);
  if (n <= 0 || wTotal <= 0) return out;
  let assigned = 0;
  const fracs: { t: TroopTypeId; frac: number }[] = [];
  for (const t of TROOP_ORDER) {
    const exact = (weights[t] / wTotal) * n;
    const floor = Math.floor(exact);
    out[t] = floor;
    assigned += floor;
    fracs.push({ t, frac: exact - floor });
  }
  fracs.sort((a, b) => b.frac - a.frac);
  let left = n - assigned;
  for (const f of fracs) {
    if (left <= 0) break;
    out[f.t] += 1;
    left -= 1;
  }
  return out;
}

/** 若干构成合并（同兵种相加） */
export function combineMixes(mixes: TroopMix[]): TroopMix {
  const out = emptyMix();
  for (const m of mixes) for (const t of TROOP_ORDER) out[t] += m[t];
  return out;
}

/** 征募偏向：新兵入役的兵种权重。港口舟师居半、关隘步弓为本，余随地形 */
export function recruitBias(c: Pick<City, 'kind' | 'terrain'>): TroopMix {
  if (c.kind === 'port') return { inf: 25, cav: 0, arc: 20, nav: 55 };
  if (c.kind === 'pass') return { inf: 60, cav: 5, arc: 35, nav: 0 };
  switch (c.terrain) {
    case 'grass':
      return { inf: 35, cav: 40, arc: 25, nav: 0 }; // 凉州畜牧之地，骑兵居四成
    case 'mountain':
      return { inf: 60, cav: 5, arc: 35, nav: 0 };
    case 'forest':
      return { inf: 50, cav: 10, arc: 40, nav: 0 };
    case 'hill':
      return { inf: 40, cav: 20, arc: 40, nav: 0 };
    case 'river':
      return { inf: 40, cav: 10, arc: 20, nav: 30 }; // 水滨之邑，舟师三成
    case 'sea':
      return { inf: 30, cav: 0, arc: 20, nav: 50 };
    default:
      return { inf: 45, cav: 25, arc: 30, nav: 0 };
  }
}

/** 某构成在某地形的平均系数（空构成按 1 计） */
export function terrainFactor(mix: TroopMix, terrain: TerrainId): number {
  const total = mixTotal(mix);
  if (total <= 0) return 1;
  let sum = 0;
  for (const t of TROOP_ORDER) sum += mix[t] * TERRAIN_MATRIX[t][terrain];
  return sum / total;
}

/**
 * 有效兵力：构成按地形系数折算。
 * @param mix 出兵城（或守城方）的兵种构成
 * @param troops 实际兵力（构成总量与之不等时按比例折算——出兵即携出兵城之构成比例）
 * @param terrain 来路地形（攻方）或守地地形（守方）
 * @param siege 攻城：弓兵分量另得压制加成
 */
export function effectiveTroops(mix: TroopMix, troops: number, terrain: TerrainId, siege = false): number {
  const total = mixTotal(mix);
  if (total <= 0) return troops;
  const scale = troops / total;
  let sum = 0;
  for (const t of TROOP_ORDER) {
    let f = TERRAIN_MATRIX[t][terrain];
    if (siege && t === 'arc') f *= ARC_SIEGE_BONUS;
    sum += mix[t] * scale * f;
  }
  return sum;
}

/** 构成对地形影响的提示文案（UI 用）：取影响显著且构成不小的兵种，至多 limit 条 */
export function terrainNotes(mix: TroopMix, terrain: TerrainId, limit = 3): string[] {
  const total = mixTotal(mix);
  if (total <= 0) return [];
  return TROOP_ORDER.map((t) => ({ t, f: TERRAIN_MATRIX[t][terrain], share: mix[t] / total }))
    .filter((x) => x.share >= 0.1 && Math.abs(x.f - 1) >= 0.05)
    .sort((a, b) => Math.abs(b.f - 1) * b.share - Math.abs(a.f - 1) * a.share)
    .slice(0, limit)
    .map((x) => `${TROOP_TYPES[x.t].name}${x.f > 1 ? '+' : ''}${Math.round((x.f - 1) * 100)}%`);
}

/** 可练水兵：唯江河地形的据点（港口临水而无将官坐镇，不与训练） */
export function canTrainNaval(c: Pick<City, 'kind' | 'terrain'>): boolean {
  return c.terrain === 'river';
}