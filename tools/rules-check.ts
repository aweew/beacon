/**
 * 规则校验（无头）：官职/指挥/俸禄/主公无忠诚/功勋迁转/魅力效果/兵种地形。
 * 运行：npx tsx tools/rules-check.ts
 */
import {
  advanceCalendar,
  actConscript,
  actTrain,
  addGarrisonMix,
  cityCommandCap,
  cityGenerals,
  citySalary,
  createNewGame,
  endTurn,
  freeGenerals,
  removeGarrisonMix,
  actSearch,
  actReserve,
  actRecruit,
  garrisonCap,
  actAppointAdvisor,
  actDismissAdvisor,
  advisorFavor,
  advisorProvision,
  factionAdvisor,
  isFactionLord,
  commandCapOf,
} from '../src/core/engine';
import { CITY_TIERS, RANKS, createGame, initialRankFor, routeTerrain, tierOfCity } from '../src/core/data';
import { GENERAL_ORIGINS } from '../src/core/general-origins';
import { TERRAIN_MATRIX, TROOP_ORDER, TROOP_TYPES, apportionMix, effectiveTroops, emptyMix, mixTotal, recruitBias, terrainFactor } from '../src/core/units';
import { GameState, TroopMix } from '../src/core/types';
import { generalPower, rosterStatOf, sortRoster, RosterSortKey } from '../src/core/roster';
import { applyDefenderLosses, defensePower, roughPower, tryAttack } from '../src/core/battle';

let failed = 0;
const assert = (cond: boolean, msg: string): void => {
  if (!cond) {
    failed++;
    console.error('FAIL:', msg);
  } else {
    console.log('ok  -', msg);
  }
};

// ---------- 官职初授 ----------
{
  const s = createNewGame(42);
  assert(s.generals.caocao.rank === 'qianjiang', '曹操（统96）初授偏将军');
  assert(s.generals.zhangfei.rank === 'xiaowei', '张飞（统80）初授校尉');
  assert(s.generals.xunyu.rank === 'common', '荀彧尚未登场，保持白身');
  assert(s.generals.zhugeliang.rank === 'common', '在野诸葛亮为白身');
  assert(initialRankFor(90) === 'qianjiang' && initialRankFor(80) === 'xiaowei' && initialRankFor(70) === 'duwei' && initialRankFor(60) === 'junsima' && initialRankFor(50) === 'dubo', '授官阈值：88/78/70/60 分界');
  assert(RANKS.common.cap === 0 && RANKS.common.salary === 0, '白身无兵权、无俸禄');
}

// ---------- 指挥上限 = 城中诸将官职上限之和 ----------
{
  const s = createNewGame(42);
  const gens = cityGenerals(s, 'chenliu').filter((g) => g.faction === 'cao');
  const expect = gens.reduce((t, g) => t + commandCapOf(g), 0);
  assert(cityCommandCap(s, 'chenliu') === expect, '陈留指挥上限 = 守将上限之和（含节制）');
  assert(cityCommandCap(s, 'chenliu') === 29200, '陈留开局上限 29200（偏将军节制 +15% + 双校尉 + 长史）');
  // 无将之城不能出兵
  for (const g of gens) g.cityId = 'xuchang';
  assert(cityCommandCap(s, 'chenliu') === 0, '无将之城指挥上限为 0');
}

// ---------- 出兵越界被拒 / 上限内可克城记功 ----------
{
  const s = createNewGame(42);
  s.cities.chenliu.garrison = 50000; // 抬高出兵额，令越界可测
  const cap = cityCommandCap(s, 'chenliu');
  const bad = tryAttack(s, [{ fromId: 'chenliu', troops: cap + 100 }], 'puyang', false);
  assert(!bad.ok && (bad.msg ?? '').includes('指挥上限'), '越界出兵被拒并提示指挥上限');
  const good = tryAttack(s, [{ fromId: 'chenliu', troops: cap }], 'puyang', false);
  assert(good.ok && good.report?.captured === true, '上限内出兵可克城');
  const merit = ['caocao', 'xiahuiyuan', 'caohong', 'chengyu'].reduce((t, id) => t + s.generals[id].merit, 0);
  assert(merit === 20, '克城之功：参战四将各 +5 功勋');
}

// ---------- 城池等级：分级 / 征兵民兵上限 / 器械 / 城防加成 ----------
{
  const s = createNewGame(42);
  const tierOf = (id: string) => tierOfCity(s.cities[id]);
  assert(tierOf('luoyang').id === 'mega' && tierOf('changan').id === 'mega', '洛阳长安为特大城池');
  assert(
    ['xuchang', 'zhuo', 'xiangyang', 'chengdu'].every((id) => tierOf(id).id === 'large'),
    '许昌邺襄阳成都为大城池',
  );
  assert(tierOf('chenliu').id === 'medium' && tierOf('jianye').id === 'medium', '陈留建业为中城池');
  assert(tierOf('nanpi').id === 'small' && tierOf('beihai').id === 'small' && tierOf('wu').id === 'small', '南皮北海吴为小城池');
  assert(tierOf('guandu').id === 'small' && tierOf('hangu').id === 'small' && tierOf('jingkou').id === 'small', '副城关隘港口按小城池待之');

  // 驻军上限基数、城防修筑上限、器械与城防加成皆随等级而增
  assert(
    CITY_TIERS.mega.garrisonBase > CITY_TIERS.large.garrisonBase &&
      CITY_TIERS.large.garrisonBase > CITY_TIERS.medium.garrisonBase &&
      CITY_TIERS.medium.garrisonBase > CITY_TIERS.small.garrisonBase,
    '驻军上限基数随城池等级递增',
  );
  assert(garrisonCap(s.cities.chenliu) === 12200 && garrisonCap(s.cities.nanpi) === 6900, '驻军上限 = 等级基数 + 城防×10（陈留12200、南皮6900）');
  assert(
    CITY_TIERS.mega.defenseCap > CITY_TIERS.large.defenseCap &&
      CITY_TIERS.large.defenseCap > CITY_TIERS.medium.defenseCap &&
      CITY_TIERS.medium.defenseCap > CITY_TIERS.small.defenseCap,
    '城防修筑上限随城池等级递增',
  );
  assert(CITY_TIERS.small.siegeName === '' && CITY_TIERS.small.siegeBonus === 1, '小城池无攻城器械');
  assert(
    CITY_TIERS.mega.siegeBonus > CITY_TIERS.large.siegeBonus &&
      CITY_TIERS.large.siegeBonus > CITY_TIERS.medium.siegeBonus,
    '攻城器械战力随城池等级递增',
  );
  assert(
    CITY_TIERS.mega.wallBonus > CITY_TIERS.large.wallBonus &&
      CITY_TIERS.large.wallBonus > CITY_TIERS.medium.wallBonus &&
      CITY_TIERS.medium.wallBonus > CITY_TIERS.small.wallBonus,
    '城防加成随城池等级递增（等级越高越难破）',
  );
}

// ---------- 民兵：小城池不可练，中城池可练且受上限约束 ----------
{
  const s = createNewGame(42);
  s.cities.beihai.owner = 'cao';
  s.generals.caocao.cityId = 'beihai';
  s.cities.beihai.gold = 1000;
  s.cities.beihai.food = 1000;
  const rSmall = actReserve(s, 'beihai', 'caocao');
  assert(!rSmall.ok && rSmall.msg.includes('不可动员民兵'), '小城池不可团练民兵');
  assert(s.cities.beihai.gold === 1000 && s.cities.beihai.food === 1000, '团练被拒不扣钱粮');

  s.generals.caocao.cityId = 'chenliu';
  s.cities.chenliu.gold = 1000;
  s.cities.chenliu.food = 1000;
  const rMed = actReserve(s, 'chenliu', 'caocao');
  assert(rMed.ok && s.cities.chenliu.reserve > 0, '中城池可团练民兵');
  assert(s.cities.chenliu.gold === 850 && s.cities.chenliu.food === 850, '团练费粮150、钱150');
  s.cities.chenliu.reserve = CITY_TIERS.medium.reserveCap;
  s.generals.caocao.acted = false;
  const rFull = actReserve(s, 'chenliu', 'caocao');
  assert(rFull.ok && s.cities.chenliu.reserve === 0, '已动员时再次执行遣散，不能重复增加民兵');
}

// ---------- 民兵守城：上阵战力与损失分配 ----------
{
  // 同种子同驻军：多 5000 民兵 ≈ 多五成守城战力（随机噪声相同）
  const s2 = createNewGame(9);
  const s3 = createNewGame(9);
  s2.cities.xuchang.garrison = 10000;
  s3.cities.xuchang.garrison = 10000;
  s3.cities.xuchang.reserve = 5000;
  const p2 = defensePower(s2, s2.cities.xuchang, 1);
  const p3 = defensePower(s3, s3.cities.xuchang, 1);
  assert(p3 > p2 * 1.4, '民兵自动上阵守城（5000 民兵 ≈ 战力 +50%）');

  // 守方损失：驻军先承伤，民兵承其外
  const s4 = createNewGame(9);
  const c4 = s4.cities.xuchang;
  c4.garrison = 6000;
  c4.reserve = 3000;
  applyDefenderLosses(c4, 8000);
  assert(c4.garrison === 0 && c4.reserve === 1000, '守方损失：驻军先承伤，民兵承其外');

  // 克城则民兵闻风而散
  const s5 = createNewGame(42);
  s5.cities.chenliu.garrison = 50000;
  s5.cities.puyang.reserve = 1000;
  const atk = tryAttack(s5, [{ fromId: 'chenliu', troops: cityCommandCap(s5, 'chenliu') }], 'puyang', false);
  assert(atk.ok && atk.report?.captured === true && s5.cities.puyang.reserve === 0, '克城时民兵闻风而散');
}

// ---------- 俸禄：足食则扣、欠俸伤忠诚且当月无增长 ----------
{
  const s = createNewGame(7);
  const c = s.cities.chenliu;
  const salary = citySalary(s, 'chenliu');
  assert(salary === 20, '陈留月俸 20 钱（偏6+校4+校4+长史6）');
  c.gold = 1000;
  const polSum = cityGenerals(s, 'chenliu').reduce((t, g) => t + g.pol, 0);
  const income = Math.round(c.commerce / 20 + polSum / 40) * 12 + Math.round(c.population * .012);
  s.month = 3;
  const before = c.gold;
  endTurn(s);
  assert(c.gold === before + income - salary, '四月收金之后如数支俸');

  const s2 = createNewGame(7);
  const c2 = s2.cities.chenliu;
  c2.gold = 5;
  const loyBefore = Object.fromEntries(cityGenerals(s2, 'chenliu').map((g) => [g.id, g.loyalty]));
  endTurn(s2);
  assert(c2.gold === 0, '欠俸时扣完余额');
  assert(s2.log.some((l) => l.text.includes('不能支俸')), '欠俸写入军情');
  assert(
    cityGenerals(s2, 'chenliu').filter((g) => g.id !== 'caocao').every((g) => g.loyalty === loyBefore[g.id] - 3),
    '欠俸：驻将忠诚 -3 且当月无增长',
  );
  assert(s2.generals.caocao.loyalty === loyBefore.caocao, '欠俸不改变主公忠诚');
}

// ---------- 主公无忠诚：不增不减、不挂印而去；被俘即沦为普通武将 ----------
{
  const s = createNewGame(7);
  const lord = s.generals.caocao;
  assert(isFactionLord(s, lord) && lord.cityId === 'chenliu', '开局认定曹操为曹操军主公，驻陈留');
  const loy = lord.loyalty;
  s.cities.chenliu.gold = 1000;
  s.cities.chenliu.food = 1000;
  endTurn(s);
  assert(s.generals.caohong.loyalty === loy + 1, '常月足俸：诸将忠诚 +1');
  assert(lord.loyalty === loy, '常月：主公忠诚不增');

  // 末城：诸将逐月 -3 乃至挂印而去，主公不衰减、不挂印而去
  const s3 = createNewGame(7);
  for (const city of Object.values(s3.cities)) {
    if (city.owner !== s3.playerFaction) { city.garrison = 0; city.mix = emptyMix(); }
  }
  s3.cities.wancheng.owner = 'huangjin';
  s3.cities.xiangyang.owner = 'huangjin';
  s3.cities.luoyang.owner = 'huangjin';
  s3.cities.xuchang.owner = 'huangjin'; // 曹操军只剩陈留一城，触发末城衰减
  s3.cities.xuchang.garrison = 0;
  s3.cities.xuchang.mix = emptyMix();
  s3.generals.caocao.loyalty = 5;
  s3.generals.caohong.loyalty = 5;
  for (let i = 0; i < 3; i++) endTurn(s3);
  assert(s3.generals.caohong.faction === null && s3.generals.caohong.rank === 'common', '末城忠诚归零：诸将挂印而去');
  assert(s3.generals.caocao.faction === 'cao' && s3.generals.caocao.loyalty === 5, '末城：主公不衰减、不挂印而去');

  // 被俘即失主公身份：可被劝降，归降后为新势力普通武将
  const s4 = createNewGame(7);
  const cap = s4.generals.caocao;
  cap.captive = true;
  cap.cityId = 'puyang'; // 陷于黄巾濮阳
  cap.loyalty = 40;
  assert(!isFactionLord(s4, cap), '被俘即不具主公身份');
  s4.rng.chance = () => true;
  const r = actRecruit(s4, 'puyang');
  assert(r.ok && cap.faction === 'huangjin' && !cap.captive && cap.loyalty === 70, '被俘主公可被劝降，归降后为普通武将');

  // 被俘主公忠诚归零则越狱归国，复为主公
  const s5 = createNewGame(7);
  const esc = s5.generals.caocao;
  esc.captive = true;
  esc.cityId = 'puyang';
  esc.loyalty = 1;
  s5.rng.chance = () => false; // 隔离 AI 劝降：只验月结越狱
  endTurn(s5);
  assert(!esc.captive && esc.cityId === 'chenliu' && esc.loyalty === 30 && isFactionLord(s5, esc), '被俘主公忠诚归零越狱归国，复为主公');
}

// ---------- 功勋迁转：逐月进位，四个月连迁四级 ----------
{
  const s = createNewGame(7);
  s.generals.caohong.rank = 'duwei';
  s.generals.caohong.merit = 100;
  // 此用例只验证升迁，隔离 AI 战争造成的俘虏/阵亡和官职变化：
  // 诸城归我方但留宛、襄阳与黄巾，避免触发一统判定使后续回合空转
  for (const city of Object.values(s.cities)) {
    if (city.owner !== s.playerFaction) { city.garrison = 0; city.mix = emptyMix(); }
  }
  s.cities.wancheng.owner = 'huangjin';
  s.cities.xiangyang.owner = 'huangjin';
  s.cities.chenliu.garrison = 40000; // 重兵镇陈留，纵有战事亦不会攻夺
  for (let i = 0; i < 4; i++) endTurn(s);
  assert(s.generals.caohong.rank === 'zhonglang', '功勋足额：都尉四个月连迁至中郎将');
  assert(s.log.some((l) => l.text.includes('积功迁')), '迁转写入军情');
}

// ---------- 统武影响征兵、魅力影响忠诚 ----------
{
  const s = createNewGame(7);
  const c = s.cities.chenliu;
  c.gold = 1000;
  c.food = 1000;
  const g = s.generals.caohong;
  g.lead = g.war = 20;
  const r1 = actConscript(s, 'chenliu', 'caohong');
  assert(r1.ok && /征兵 \d+ 人/.test(r1.msg), '低统武仍能征兵');
  g.acted = false;
  g.lead = g.war = 100;
  const r2 = actConscript(s, 'chenliu', 'caohong');
  assert(r2.ok && Number(r2.msg.match(/征兵 (\d+)/)?.[1]) - Number(r1.msg.match(/征兵 (\d+)/)?.[1]) === 560, '统武各增80，多募560');

  const s2 = createNewGame(7);
  const g2 = s2.generals.caohong;
  g2.charm = 95;
  g2.loyalty = 50;
  endTurn(s2);
  assert(s2.generals.caohong.loyalty === 52, '魅力 ≥85：每月忠诚 +2');
}

// ---------- 军师：自动推举 / 任免 / 建议与粮秣加成 ----------
{
  const s = createNewGame(42);
  // 自动推举：在册武将中「统率+智力」最高者（未登场、被俘、主公不参与）
  assert(factionAdvisor(s, 'cao')?.id === 'luzhi', '曹操军自动推举卢植为军师（主公曹操不参与，卢植统81+智86）');
  assert(factionAdvisor(s, 'huangjin')?.id === 'bocai', '黄巾军自动推举波才为军师（主公张角不参与）');
  assert(factionAdvisor(s, 'zhanglu')?.id === 'huangfusong', '张鲁军自动推举皇甫嵩');

  // 任免：所任覆盖自动推举；被俘期间自动顶上，复职后所任仍有效；免职还归自动
  assert(!actAppointAdvisor(s, 'caocao').ok, '主公不可任为军师');
  const ap = actAppointAdvisor(s, 'xiahoudun');
  assert(ap.ok && factionAdvisor(s, 'cao')?.id === 'xiahoudun', '主公可任军师，覆盖自动推举');
  s.generals.xiahoudun.captive = true;
  assert(factionAdvisor(s, 'cao')?.id === 'luzhi', '所任军师被俘期间自动推举顶上');
  s.generals.xiahoudun.captive = false;
  assert(factionAdvisor(s, 'cao')?.id === 'xiahoudun', '所任军师复职，所任仍有效');
  const dis = actDismissAdvisor(s);
  assert(dis.ok && !s.factions.cao.advisorId && factionAdvisor(s, 'cao')?.id === 'luzhi', '免军师还归自动推举');
  // 唯有主公可任免；未登场武将不可任
  assert(!actAppointAdvisor(s, 'huangfusong').ok, '他势力武将不得任为军师');
  assert(!actAppointAdvisor(s, 'xunyu').ok, '未登场武将不可任军师');
  assert(!actDismissAdvisor(s).ok, '未曾另任军师时免职被拒');

  // 建议：搜索、寻宝成功率按军师智力提升（智力/2000）
  const s2 = createNewGame(42);
  assert(Math.abs(advisorFavor(s2, 'cao') - 86 / 2000) < 1e-9, '军师建议加成 = 军师智力/2000（卢植智86）');
  actAppointAdvisor(s2, 'xiahoudun');
  assert(Math.abs(advisorFavor(s2, 'cao') - 60 / 2000) < 1e-9, '所任军师变更，建议加成随之（夏侯惇智60）');

  // 粮秣：十月每城按军师智力入粮（智力/10 四舍五入）；所任变更影响结算
  const isolate = (seed: number): GameState => {
    const t = createNewGame(seed);
    // 隔离 AI 战争：非玩家城尽撤驻军，只留宛、襄阳与黄巾免触一统判定
    for (const city of Object.values(t.cities)) {
      if (city.owner !== t.playerFaction) { city.garrison = 0; city.mix = emptyMix(); }
    }
    t.cities.wancheng.owner = 'huangjin';
    t.cities.xiangyang.owner = 'huangjin';
    return t;
  };
  const foodDelta = (t: GameState): number => {
    const c = t.cities.chenliu;
    t.month = 9;
    c.food = 5000;
    const before = c.food;
    endTurn(t);
    return c.food - before;
  };
  const s3 = isolate(7);
  const c3 = s3.cities.chenliu;
  const jieliang = cityGenerals(s3, 'chenliu').some((g) => g.faction === 'cao' && g.skills.includes('jieliang'));
  const upkeep = Math.ceil((c3.garrison + c3.reserve) / 150 * (jieliang ? .9 : 1));
  const agri = Math.round(c3.agriculture / 8);
  const populationFood = Math.round(c3.population * .012) * 2;
  assert(advisorProvision(s3, 'cao') === 108, '粮秣 = 智力/10 四舍五入（卢植智86 → 9 × 12）');
  assert(foodDelta(s3) === (agri + 9) * 12 + populationFood - upkeep, '十月入粮含军师粮秣（+108/城）');
  const s4 = isolate(7);
  actAppointAdvisor(s4, 'caohong');
  assert(advisorProvision(s4, 'cao') === 60 && foodDelta(s4) === (agri + 5) * 12 + populationFood - upkeep, '所任军师变更粮秣（曹洪智54 → +60/城）');
}

// ---------- 武将录：综合战力与排行 ----------
{
  const s = createNewGame(42);
  const alive = Object.values(s.generals).filter((g) => !g.dead);
  const by = (key: RosterSortKey, dir: 'asc' | 'desc') => sortRoster(s, alive, key, dir);

  // 综合战力 = 五维加权（统×1.2 武×1.2 智×1.0 政×0.9 魅×0.7），与配表公式一致
  const lvbu = s.generals.lvbu;
  assert(
    generalPower(s, lvbu) === Math.round(lvbu.lead * 1.2 + lvbu.war * 1.2 + lvbu.int * 1.0 + lvbu.pol * 0.9 + lvbu.charm * 0.7),
    '综合战力 = 五维加权求和',
  );
  // 宝物计入综合战力：佩赤兔（武+7 统+4）后提升约 13
  const p0 = generalPower(s, lvbu);
  s.treasures.redhare.holder = { type: 'held', generalId: 'lvbu' };
  const p1 = generalPower(s, lvbu);
  assert(p1 - p0 >= 13 && p1 - p0 <= 14, '佩宝计入综合战力（赤兔 → +13）');
  assert(rosterStatOf(s, lvbu, 'lead') === lvbu.lead + 4, '维度值含宝物加成（统率）');
  assert(rosterStatOf(s, lvbu, 'charm') === lvbu.charm, '魅力取基础值（宝物不加魅力）');
  s.treasures.redhare.holder = { type: 'hidden', cityId: 'changan' };

  // 排行按实际五维战力降序，人物配表调整不改变排序契约
  const top3 = by('power', 'desc').slice(0, 3).map((g) => g.id);
  assert(top3[0] === 'caocao', '综合战力榜首为曹操');
  const ranked = by('power', 'desc');
  assert(ranked.every((g, i) => i === 0 || generalPower(s, ranked[i - 1]) >= generalPower(s, g)), '综合战力按实际数值降序');
  // 武力排行：吕布武力 100 独占榜首；升序之末为吕布，最低值随扩展名录计算；
  // 同武力（张角/邓茂皆 34）先比综合战力，张角居前
  assert(by('war', 'desc')[0].id === 'lvbu', '武力降序榜首为吕布');
  const warAsc = by('war', 'asc');
  assert(warAsc[warAsc.length - 1].id === 'lvbu', '武力升序之末为吕布');
  assert(warAsc[0].war === Math.min(...alive.map((g) => g.war)), '武力升序之首为武力最低者');
  assert(
    warAsc.findIndex((g) => g.id === 'zhangjiao') < warAsc.findIndex((g) => g.id === 'dengmao'),
    '武力同分先比综合战力（张角先于邓茂）',
  );
  // 排序不改动入参
  const snapshot = alive.map((g) => g.id).join(',');
  by('power', 'desc');
  assert(alive.map((g) => g.id).join(',') === snapshot, '排序返回新数组，不改入参');
}

// 内政功业：阈值、归属、重复领取与晋封赏钱
{
  const { AWARDS, newAwards, addPrestige } = await import('../src/core/awards');
  const s = createNewGame();
  const fields = AWARDS.find((a) => a.id === 'strong_fields')!;
  const walls = AWARDS.find((a) => a.id === 'strong_walls')!;
  assert(walls.check(s), '曹操开局拥有高城防洛阳');
  s.cities.luoyang.defense = 199;
  s.cities.xuchang.agriculture = 499;
  assert(!fields.check(s), '屯田功业未达阈值不触发');
  s.cities.xuchang.agriculture = 500;
  assert(fields.check(s), '农业500达成屯田功业');
  s.cities.xuchang.defense = 200;
  assert(walls.check(s), '城防200达成筑城功业');
  assert(!newAwards(s, new Set(['strong_fields', 'strong_walls'])).some((a) => a.id.startsWith('strong_')), '已领取内政功业不会重复奖励');
  s.cities.xuchang.owner = 'yuan';
  assert(!fields.check(s) && !walls.check(s), '敌城发展不计入玩家功业');
  s.prestige = 100;
  const before = s.cities.chenliu.gold;
  const up = addPrestige(s, 35);
  assert(up.upTo === '州牧' && s.cities.chenliu.gold === before + 350, '功业威望跨阶晋封并发放城池赏钱');
}

// 地理坐标与航路方向回归
{
  const { MAP_WIDTH, MAP_HEIGHT } = await import('../src/core/geography');
  const { waterRoutePoints } = await import('../src/ui/map');
  const s = createNewGame();
  const { jingkou, jianye, wu, sanjiangkou } = s.cities;
  assert(jingkou.x < jianye.x && jingkou.y > jianye.y && jingkou.x < wu.x && jingkou.y < wu.y, '濡须口在建业西南、吴郡西北');
  assert(Object.values(s.cities).every((c) => c.x >= 0 && c.x <= MAP_WIDTH && c.y >= 0 && c.y <= MAP_HEIGHT), '全部据点落在扩大后的画布内');
  const outward = waterRoutePoints(jingkou, sanjiangkou);
  const homeward = waterRoutePoints(sanjiangkou, jingkou).reverse();
  assert(outward.length > 10 && outward.every((p, i) => p.x === homeward[i].x && p.y === homeward[i].y), '水程沿江往返共用同一路径');
  assert(outward[0] === jingkou && outward[outward.length - 1] === sanjiangkou, '水程精确衔接两端港口');
}

// 分年登场与出生城市：未登场者不参与开局驻守、搜索；跨年一次开放
{
  const s = createNewGame(123);
  const all = Object.values(s.generals);
  assert(all.length === 833, '三国保留833名普通武将，十七位特殊人物另行保留资料');
  const repeated = all.filter((g, i) => all.findIndex(other => other.name === g.name) !== i);
  assert(repeated.length === 1 && repeated[0].name === '徐氏' && all.filter(g => g.name === '徐氏').every(g => ['xushi', 'xufuren'].includes(g.id)), '仅两位徐氏同名，人物以独立 ID 区分');
  assert(new Set(all.map(g => g.id)).size === all.length, '人物 ID 无重复');
  assert(all.every((g) => Number.isInteger(g.debutYear) && g.debutYear >= 184 && g.debutYear <= 280), '登场年位于剧本时间范围');
  assert(all.every((g) => s.cities[g.birthCityId]?.kind === 'city'), '每名武将都有合法的出生城市');
  assert(s.generals.zhugeliang.birthCityId === 'xuzhou' && s.generals.jiangwei.birthCityId === 'tianshui', '琅邪阳都归徐州，天水冀县归天水');
  assert(all.every((g) => g.birthCityId === GENERAL_ORIGINS[g.id][0]), '三国剧本使用三国出生城市');
  const heroes = createGame(123, 'heroes');
  for (const game of [s, heroes]) {
    for (const [lordId, cityId] of [['mateng', 'wuwei'], ['hansui', 'tianshui'], ['dongzhuo', 'jinyang']]) {
      const lord = game.generals[lordId];
      assert(game.cities[cityId].owner === lordId && lord.faction === lordId, game.scenario + ' 西北各镇独立领城');
      assert(lord.cityId === cityId && isFactionLord(game, lord), lord.name + ' 开局以主公身份驻守本城');
    }
  }
  const heroGens = Object.values(heroes.generals);
  for (const game of [s, heroes]) {
    assert(game.month === 1 && game.log.every(l => l.year === game.year && l.month === 1), '新局与开场日志均始于正月');
    const { zhugeliang, zhangliao, dianwei, guojia } = game.generals;
    assert(zhugeliang.lead > zhangliao.lead && zhangliao.lead >= 85, '北伐主帅高于合肥名将');
    assert(dianwei.lead < 60 && guojia.lead < 60, '勇力与献策不直接换算为统率');
    assert(Object.values(game.generals).filter(g => g.lead >= 90).length <= 12, '顶级统率保持稀缺');
    assert(Object.values(game.generals).filter(g => isFactionLord(game, g)).every(g => g.lead >= 64), '各地君主有基本统兵能力');
  }
  assert(s.generals.machao.debutYear === 186 && !s.generals.machao.faction && heroes.generals.machao.faction === 'mateng', '马超在三国按年登场，英雄集结随马腾出阵');
  assert(heroes.scenario === 'heroes', '英雄集结剧本标识正确');
  assert(heroes.generals.mizhu.faction === null && heroes.generals.mizhu.cityId === null && freeGenerals(heroes, 'jiangling').includes(heroes.generals.mizhu), '英雄集结糜竺开局在江陵待聘');
  assert(!freeGenerals(heroes, 'xuzhou').includes(heroes.generals.mizhu), '英雄集结徐州不可搜访糜竺');
  assert(s.generals.mizhu.birthCityId === 'xiapi' && s.generals.mizhu.cityId === 'xuzhou' && s.generals.mizhu.faction === s.cities.xuzhou.owner, '三国糜竺保留下邳籍贯及徐州任职');
  // 全部在野名额放出前，每年均有新增人才；首年之后名将也持续登场。
  for (const game of [s, heroes]) {
    const wild = Object.values(game.generals).filter(g => !g.faction);
    const lastYear = Math.max(...wild.map(g => g.debutYear));
    assert(lastYear === (game.scenario === 'classic' ? 204 : 198), '控制全部人才开放所需年数');
    for (let year = 184; year <= lastYear; year++) {
      assert(wild.some(g => g.debutYear === year), game.scenario + ' ' + year + '年有新增在野人才');
    }
    for (const id of ['zhaoyun', 'guojia', 'zhouyu']) assert(game.generals[id].debutYear <= 186, id + ' 前两年可用');
    for (const id of ['simayi', 'pangtong']) assert(game.generals[id].debutYear <= 187, id + ' 前三年可用');
    for (const id of ['jiangwei', 'dengai', 'zhonghui']) assert(game.generals[id].debutYear <= 189, id + ' 五年内可用');
  }
  for (const game of [s, heroes]) {
    for (const g of Object.values(game.generals)) {
      assert(Number.isInteger(g.debutMonth) && g.debutMonth >= 1 && g.debutMonth <= 12, g.name + ' 登场月有效');
      assert(game.cities[g.birthCityId]?.kind === 'city', g.name + ' 搜访地有效');
      if (g.faction) assert(g.debutYear === 184 && g.debutMonth === 1, g.name + ' 驻将开局可用');
    }
  }
  for (const [owner, ids] of Object.entries({
    liu: ['zhaoyun', 'zhugeliang', 'jiangwei'], cao: ['xunyu', 'guojia', 'simayi'],
    yuan: ['zhanghe', 'yuanshang'],
    gongsundu: ['gongsunkang', 'gongsunyuan'], lvbu: ['houcheng', 'songxian', 'weixu'],
  })) {
    for (const id of ids) {
      const g = heroes.generals[id];
      assert(!g.faction && heroes.cities[g.birthCityId].owner === owner, id + ' 在代表势力范围内等待搜访');
    }
  }
  for (const [id, city] of Object.entries({ sunce: 'jianye', sunquan: 'jianye', zhouyu: 'lujiang', luxun: 'wu' })) {
    assert(!heroes.generals[id].faction && heroes.generals[id].birthCityId === city, id + ' 在江东活动地等待搜访');
  }
  assert(s.generals.zhugeliang.debutYear === 187, '三国诸葛亮仍于187年登场');
  // 江陵人才分年开放：年前不可搜访，正月开放且后续月份继续可用。
  for (const [year, ids] of [
    [185, ['mifang', 'ganfuren', 'mifuren']],
    [186, ['xushu', 'chenzhen', 'guanping', 'wangfu', 'zhaolei', 'huban']],
    [187, ['pangtong', 'liuyan_shu']],
    [188, ['zhugeliang']],
  ] as const) {
    const calendar = createGame(123, 'heroes');
    calendar.year = year - 1;
    calendar.month = 12;
    for (const id of ids) {
      const g = calendar.generals[id];
      assert(g.faction === null && g.birthCityId === 'jiangling', g.name + ' 在江陵待聘');
      assert(g.debutYear === year && g.debutMonth === 1, g.name + ' 按江陵年度批次登场');
      assert(!freeGenerals(calendar).includes(g), g.name + ' 年末尚不可搜访');
    }
    const event = advanceCalendar(calendar);
    for (const id of ids) {
      const g = calendar.generals[id];
      assert(event.includes(g.name) && freeGenerals(calendar, 'jiangling').includes(g), g.name + ' 正月播报并开放搜访');
    }
    const nextEvent = advanceCalendar(calendar);
    for (const id of ids) {
      const g = calendar.generals[id];
      assert(!nextEvent.includes(g.name) && freeGenerals(calendar, 'jiangling').includes(g), g.name + ' 次月仍可搜访且不重复播报');
    }
  }
  const beforeSunQuan = { ...heroes, year: 186, month: 12 };
  assert(!freeGenerals(beforeSunQuan).includes(heroes.generals.sunquan), '英雄集结孙权不早于所属批次');
  assert(advanceCalendar(beforeSunQuan).includes('孙权') && freeGenerals(beforeSunQuan, 'jianye').includes(heroes.generals.sunquan), '英雄集结孙权于187年正月开放，不受三国登场月限制');
  const calendar = createGame(123);
  for (const [id, year, month, harvest] of [
    ['sunquan', 188, 4, '四月收金'], ['liucong', 189, 8, ''], ['caomao', 198, 10, '十月收粮'],
  ] as const) {
    const g = calendar.generals[id];
    calendar.year = year;
    calendar.month = month - 1;
    assert(!freeGenerals(calendar).includes(g), g.name + ' 提前一个月不可搜索');
    const event = advanceCalendar(calendar);
    assert(event.includes(g.name) && event.includes(harvest), g.name + ' 登场与收获同时播报');
    assert(freeGenerals(calendar, g.birthCityId).includes(g), g.name + ' 当月可在本城搜索');
    assert(!advanceCalendar(calendar).includes(g.name) && freeGenerals(calendar).includes(g), g.name + ' 次月仍可搜索且不重复播报');
  }
  assert(heroGens.filter((g) => g.faction === null).length === 673, '英雄集结保留673名分年在野人才');
  assert(heroGens.some((g) => g.faction === null && g.debutYear > 184), '史诗剧本分批放出在野人物');
  assert(heroGens.some((g) => g.faction === null && g.debutYear <= 184 && g.birthCityId === 'xuchang'), '史诗许昌开局有本籍在野人才');
  assert(heroGens.every((g) => g.birthCityId === GENERAL_ORIGINS[g.id][1]), '史诗剧本使用史诗出生城市');
  assert(all.filter((g) => g.debutYear > s.year).every((g) => g.faction === null && g.cityId === null && g.rank === 'common'), '未登场武将没有驻地、势力与官职');
  assert(!freeGenerals(s).some((g) => ['zhugeliang', 'jiangwei', 'sunce'].includes(g.id)), '开局不能招募后期武将');
  const locals = freeGenerals(s, 'xuchang');
  assert(locals.length > 0 && locals.every((g) => g.birthCityId === 'xuchang'), '在野人才可按出生城市限定搜索池');
  s.year = 186;
  s.month = 12;
  s.generals.zhugeliang.dead = false;
  endTurn(s);
  assert(s.year === 187 && s.month === 1 && freeGenerals(s).some((g) => g.id === 'zhugeliang'), '跨入187年开放诸葛亮');
  assert(s.log.some((l) => l.text.includes('贤才出世') && l.text.includes('诸葛亮')), '跨年登场写入军情日志');
  const arrivals = s.log.filter((l) => l.text.includes('贤才出世')).length;
  endTurn(s);
  assert(s.log.filter((l) => l.text.includes('贤才出世')).length === arrivals, '同年不重复播报登场');
  const t = createNewGame(123);
  for (const g of Object.values(t.generals)) {
    if (g.faction === null && g.debutYear <= t.year) g.dead = true;
  }
  const gold = t.cities.xuchang.gold;
  t.rng.int = () => 99; // 固定空手而归事件，验证免费搜索
  assert(actSearch(t, 'xuchang').ok && t.cities.xuchang.gold === gold, '只剩未登场人才时仍可免费搜索事件');
  t.year = 189;
  assert(freeGenerals(t).some((g) => g.id === 'jiangwei'), '姜维在189年进入人才池');
  assert(t.generals.jiangwei.birthCityId !== 'xuchang' && !freeGenerals(t, 'xuchang').some((g) => g.id === 'jiangwei'), '姜维只在出生城市进入搜索池');
  assert(!freeGenerals(t).some((g) => g.id === 'lukang'), '未来人才仍不进入人才池');
}

// ---------- 兵种与地形：系数矩阵要义 ----------
{
  assert(TERRAIN_MATRIX.cav.grass > TERRAIN_MATRIX.cav.plain && TERRAIN_MATRIX.cav.grass >= 1.2, '草地大利骑兵（+25%）');
  assert(TERRAIN_MATRIX.cav.mountain <= 0.65 && TERRAIN_MATRIX.cav.forest <= 0.65, '山地森林大损骑兵');
  assert(
    TERRAIN_MATRIX.nav.sea >= 1.25 && TERRAIN_MATRIX.nav.sea === Math.max(...TROOP_ORDER.map((t) => TERRAIN_MATRIX[t].sea)),
    '水路独占其利：水兵水路系数最高',
  );
  assert(TERRAIN_MATRIX.nav.plain <= 0.55 && TERRAIN_MATRIX.nav.mountain <= 0.4, '水兵登陆几乎无力');
  assert(TERRAIN_MATRIX.arc.hill > 1 && TERRAIN_MATRIX.arc.forest < 1, '弓兵丘陵得势、森林受阻');
  assert(TERRAIN_MATRIX.inf.mountain > 1 && TERRAIN_MATRIX.inf.plain === 1, '步兵山地小利、诸地形持平');
  for (const t of TROOP_ORDER) {
    for (const terrain of Object.keys(TERRAIN_MATRIX[t]) as (keyof typeof TERRAIN_MATRIX.inf)[]) {
      const v = TERRAIN_MATRIX[t][terrain];
      assert(v > 0 && v <= 1.5, `系数皆正且有界：${TROOP_TYPES[t].name}×${terrain}=${v}`);
    }
  }
}

// ---------- 初始构成：守恒与地域特征 ----------
{
  const s = createNewGame(42);
  assert(
    Object.values(s.cities).every((c) => mixTotal(c.mix) === c.garrison),
    '初始构成守恒：构成之和 = 驻军',
  );
  const jk = s.cities.jingkou;
  assert(jk.mix.nav / jk.garrison >= 0.5, '港口舟师居半');
  const ad = s.cities.tianshui;
  assert(ad.mix.cav === Math.max(...TROOP_ORDER.map((t) => ad.mix[t])) && ad.mix.cav / ad.garrison >= 0.35, '草地天水骑兵最多');
  assert(s.cities.xiangyang.mix.nav > 0 && s.cities.chenliu.mix.nav === 0, '江陵之城有水兵、内陆陈留无水兵');
  assert(s.cities.hangu.mix.inf > s.cities.hangu.mix.cav, '关隘以步弓为本');
  // 征募偏向配表自洽：权重和为 100 的整数比
  for (const c of Object.values(s.cities)) {
    const bias = recruitBias(c);
    assert(mixTotal(bias) === 100, `征募偏向权重和为100：${c.id}`);
  }
}

// ---------- 道路地形配表 ----------
{
  const s = createNewGame(42);
  assert(!s.cities.sanjiangkou.neighbors.includes('jingkou') && !s.cities.sanjiangkou.water.includes('jingkou'), '三江口不得跨城直达濡须口');
  assert(routeTerrain(s.cities.zhuo, s.cities.jinyang) === 'mountain', '邺至晋阳为太行山道');
  assert(!s.cities.chenliu.neighbors.includes('jingxing'), '陈留不直连虎牢关');
  assert(routeTerrain(s.cities.chenliu, s.cities.guandu) === 'plain', '陈留至官渡为平原');
  assert(routeTerrain(s.cities.guandu, s.cities.jingxing) === 'mountain', '官渡至虎牢关为山道');
  assert(routeTerrain(s.cities.chenliu, s.cities.xuchang) === 'plain', '中原官道为平原');
  assert(routeTerrain(s.cities.lujiang, s.cities.jingkou) === 'river', '庐江至濡须口为江河');
  assert(routeTerrain(s.cities.lujiang, s.cities.jingkou) === routeTerrain(s.cities.jingkou, s.cities.lujiang), '路线地形双向一致');
}

// ---------- 构成运算：有效兵力与最大余数法 ----------
{
  const mix: TroopMix = { inf: 500, cav: 300, arc: 200, nav: 0 };
  const expect = (500 * 1.0 + 300 * 1.1 + 200 * 1.0) / 1000;
  assert(Math.abs(terrainFactor(mix, 'plain') - expect) < 1e-9, '平均系数 = 构成加权');
  assert(effectiveTroops(mix, 1000, 'grass') > effectiveTroops(mix, 1000, 'mountain'), '同一军在草地强于山地');
  assert(effectiveTroops(emptyMix(), 1000, 'mountain') === 1000, '空构成按常规兵力计');
  assert(effectiveTroops(mix, 1000, 'plain', true) > effectiveTroops(mix, 1000, 'plain'), '攻城弓兵压制提升有效兵力');
  const parts = apportionMix(1000, { inf: 1, cav: 1, arc: 1, nav: 1 });
  assert(mixTotal(parts) === 1000 && TROOP_ORDER.every((t) => Number.isInteger(parts[t])), '最大余数法：整数且守恒');
  assert(mixTotal(apportionMix(7, { inf: 45, cav: 25, arc: 30, nav: 0 })) === 7, '任意总数分摊守恒');
}

// ---------- 兵员增减守恒：征兵入役 / 抽减返还构成 / 良马入骑 ----------
{
  const s = createNewGame(42);
  const c = s.cities.xuchang;
  const g0 = c.garrison;
  addGarrisonMix(c, 1234);
  assert(c.garrison === g0 + 1234 && mixTotal(c.mix) === c.garrison, '增兵随构成守恒');
  const removed = removeGarrisonMix(c, 999);
  assert(mixTotal(removed) === 999 && mixTotal(c.mix) === c.garrison, '抽减守恒且返还构成');
  const c2 = s.cities.luoyang;
  const cavBefore = c2.mix.cav;
  addGarrisonMix(c2, 300, { inf: 0, cav: 300, arc: 0, nav: 0 }); // 良马来献事件
  assert(c2.mix.cav === cavBefore + 300 && mixTotal(c2.mix) === c2.garrison, '良马入军皆编为骑且守恒');
  removeGarrisonMix(c2, c2.garrison + 500);
  assert(c2.garrison === 0 && mixTotal(c2.mix) === 0, '抽减超过驻军则尽撤且守恒');
}

// ---------- 训练：江河练水、内陆禁水、钱粮与守恒 ----------
{
  const s = createNewGame(42);
  const c = s.cities.chenliu;
  c.gold = 1000;
  c.food = 1000;
  const noNaval = actTrain(s, 'chenliu', 'nav');
  assert(!noNaval.ok && noNaval.msg.includes('水兵'), '内陆之城不可练水兵');
  assert(c.gold === 1000 && c.food === 1000, '训练被拒不扣钱粮');
  const infBefore = c.mix.inf;
  const rCav = actTrain(s, 'chenliu', 'cav', 'caocao');
  assert(rCav.ok && c.mix.cav > 0 && c.mix.inf < infBefore, '训练可改练兵种（他兵种转出）');
  assert(c.gold === 900 && c.food === 900, '训练费钱100、粮100');
  assert(mixTotal(c.mix) === c.garrison, '训练后构成守恒');
  const jy = s.cities.jianye;
  const navBefore = jy.mix.nav;
  const rNaval = actTrain(s, 'jianye', 'nav');
  assert(rNaval.ok && jy.mix.nav > navBefore, '江河之城建业可练水兵');
  s.cities.nanpi.owner = 'cao';
  const noGen = actTrain(s, 'nanpi', 'inf');
  assert(!noGen.ok && noGen.msg.includes('无可用武将'), '无将之城训练被拒');
}

// ---------- 征兵入役依征募偏向 ----------
{
  const s = createNewGame(42);
  const c = s.cities.xiangyang;
  c.gold = 1000;
  c.food = 1000;
  const navBefore = c.mix.nav;
  const r = actConscript(s, 'xiangyang');
  assert(r.ok && c.mix.nav > navBefore, '江河之城征兵入役有水兵');
  assert(mixTotal(c.mix) === c.garrison, '征兵后构成守恒');
}

// ---------- 水路战力：舟师得利、登陆无力、骑兵利草地拙山地 ----------
{
  const s = createNewGame(9);
  const port = s.cities.jingkou;
  port.mix = { inf: 2500, cav: 0, arc: 2500, nav: 0 };
  const landPower = roughPower(s, port, 5000, 'sea');
  port.mix = { inf: 0, cav: 0, arc: 0, nav: 5000 };
  const seaPower = roughPower(s, port, 5000, 'sea');
  assert(seaPower > landPower * 2, '同为五千，舟师之军水路战力远过步弓之军');
  const ashore = roughPower(s, port, 5000, 'plain');
  assert(ashore < seaPower * 0.5, '舟师登陆几乎无力');
  const s2 = createNewGame(9);
  s2.cities.zhuo.mix = { inf: 0, cav: 10000, arc: 0, nav: 0 };
  const zhuo = s2.cities.zhuo;
  assert(
    roughPower(s2, zhuo, 10000, 'grass') > roughPower(s2, zhuo, 10000, 'mountain') * 1.8,
    '纯骑之军草地战力近山地两倍',
  );
}

// ---------- 会攻结算：构成继承、战报地形、守恒 ----------
{
  const s = createNewGame(42);
  s.cities.chenliu.garrison = 50000;
  s.cities.chenliu.mix = { inf: 25000, cav: 15000, arc: 10000, nav: 0 };
  const cap = cityCommandCap(s, 'chenliu');
  const atk = tryAttack(s, [{ fromId: 'chenliu', troops: cap }], 'puyang', false);
  assert(atk.ok && atk.report?.captured === true, '上限内出兵可克城（构成地形版）');
  assert(s.cities.chenliu.garrison === 50000 - cap && mixTotal(s.cities.chenliu.mix) === s.cities.chenliu.garrison, '出兵按比例抽减且守恒');
  const puyang = s.cities.puyang;
  assert(mixTotal(puyang.mix) === puyang.garrison && puyang.garrison > 0, '克城后驻军构成守恒');
  assert(puyang.mix.inf / puyang.garrison > 0.4, '克城驻军构成随联军（步居其半）');
  assert(atk.report?.lines.some((l) => l.includes('平原')), '战报载明来路地形战况');
  assert(atk.report?.lines.some((l) => /濮阳(守军)?凭平原(为守|城据守)/.test(l)), '战报载明守地地形');
}

// ---------- 模拟回归：AI 对打全程构成守恒 ----------
{
  const s = createNewGame(777);
  let ok = true;
  for (let i = 0; i < 24 && !s.winner; i++) {
    endTurn(s, { controlAllFactions: true });
    for (const c of Object.values(s.cities)) {
      if (mixTotal(c.mix) !== c.garrison) ok = false;
    }
  }
  assert(ok, 'AI 对打 24 回合全程构成守恒');
}

console.log(failed === 0 ? '\n规则校验全部通过 ✔' : `\n有 ${failed} 项失败 ✘`);
process.exitCode = failed === 0 ? 0 : 1;
