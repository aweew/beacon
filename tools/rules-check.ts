/**
 * 规则校验（无头）：官职/指挥/俸禄/功勋迁转/魅力效果。
 * 运行：npx tsx tools/rules-check.ts
 */
import {
  actConscript,
  cityCommandCap,
  cityGenerals,
  citySalary,
  createNewGame,
  endTurn,
} from '../src/core/engine';
import { RANKS, initialRankFor } from '../src/core/data';
import { tryAttack } from '../src/core/battle';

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
  assert(s.generals.zhangfei.rank === 'xiaowei', '张飞（统86）初授校尉');
  assert(s.generals.xunyu.rank === 'duwei', '荀彧（统62）初授都尉');
  assert(s.generals.zhugeliang.rank === 'common', '在野诸葛亮为白身');
  assert(initialRankFor(90) === 'qianjiang' && initialRankFor(80) === 'xiaowei' && initialRankFor(50) === 'duwei', '授官阈值：88/78 分界');
  assert(RANKS.common.cap === 0 && RANKS.common.salary === 0, '白身无兵权、无俸禄');
}

// ---------- 指挥上限 = 城中诸将官职上限之和 ----------
{
  const s = createNewGame(42);
  const gens = cityGenerals(s, 'chenliu').filter((g) => g.faction === 'cao');
  const expect = gens.reduce((t, g) => t + RANKS[g.rank].cap, 0);
  assert(cityCommandCap(s, 'chenliu') === expect, '陈留指挥上限 = 守将上限之和');
  assert(cityCommandCap(s, 'chenliu') === 32000, '陈留开局上限 32000（偏将军+双校尉+都尉）');
  // 无将之城不能出兵
  for (const g of gens) g.cityId = 'xuchang';
  assert(cityCommandCap(s, 'chenliu') === 0, '无将之城指挥上限为 0');
}

// ---------- 出兵越界被拒 / 上限内可克城记功 ----------
{
  const s = createNewGame(42);
  s.cities.chenliu.garrison = 50000; // 抬高出兵额，令越界可测
  const cap = cityCommandCap(s, 'chenliu');
  const bad = tryAttack(s, [{ fromId: 'chenliu', troops: cap + 100 }], 'xiaopei', false);
  assert(!bad.ok && (bad.msg ?? '').includes('指挥上限'), '越界出兵被拒并提示指挥上限');
  const good = tryAttack(s, [{ fromId: 'chenliu', troops: cap }], 'xiaopei', false);
  assert(good.ok && good.report?.captured === true, '上限内出兵可克城');
  const merit = ['caocao', 'xiahuiyuan', 'caohong', 'xunyu'].reduce((t, id) => t + s.generals[id].merit, 0);
  assert(merit === 20, '克城之功：参战四将各 +5 功勋');
}

// ---------- 俸禄：足食则扣、欠俸伤忠诚且当月无增长 ----------
{
  const s = createNewGame(7);
  const c = s.cities.chenliu;
  const salary = citySalary(s, 'chenliu');
  assert(salary === 12, '陈留月俸 12 钱（偏5+校3+校3+都1）');
  c.gold = 1000;
  const polSum = cityGenerals(s, 'chenliu').reduce((t, g) => t + g.pol, 0);
  const income = Math.round(c.commerce / 20 + polSum / 40);
  const before = c.gold;
  endTurn(s);
  assert(c.gold === before + income - salary, '足俸：月入之后如数支俸');

  const s2 = createNewGame(7);
  const c2 = s2.cities.chenliu;
  c2.gold = 0;
  c2.commerce = 0; // 收入仅余政治补贴，不足以支俸
  const loyBefore = Object.fromEntries(cityGenerals(s2, 'chenliu').map((g) => [g.id, g.loyalty]));
  endTurn(s2);
  assert(s2.log.some((l) => l.text.includes('不能支俸')), '欠俸写入军情');
  assert(
    cityGenerals(s2, 'chenliu').every((g) => g.loyalty === loyBefore[g.id] - 3),
    '欠俸：驻将忠诚 -3 且当月无增长',
  );
}

// ---------- 功勋迁转：逐月进位，直至大将军 ----------
{
  const s = createNewGame(7);
  s.generals.xunyu.merit = 100;
  for (let i = 0; i < 4; i++) endTurn(s);
  assert(s.generals.xunyu.rank === 'grand', '功勋足额：四个月连迁至大将军');
  assert(s.log.some((l) => l.text.includes('积功迁')), '迁转写入军情');
}

// ---------- 魅力：募兵越多、忠诚增长越快 ----------
{
  const s = createNewGame(7);
  const c = s.cities.chenliu;
  c.gold = 1000;
  c.food = 1000;
  const g = s.generals.caohong;
  g.charm = 20;
  const r1 = actConscript(s, 'chenliu', 'caohong');
  assert(r1.ok && /募兵 (\d+) 人/.exec(r1.msg)?.[1] === '1402', '募兵数含魅力加成（魅力20 → 1402）');
  g.acted = false;
  g.charm = 100;
  const r2 = actConscript(s, 'chenliu', 'caohong');
  assert(r2.ok && /募兵 (\d+) 人/.exec(r2.msg)?.[1] === '1642', '魅力越高募兵越多（魅力100 → 1642）');

  const s2 = createNewGame(7);
  const g2 = s2.generals.caohong;
  g2.charm = 95;
  g2.loyalty = 50;
  endTurn(s2);
  assert(s2.generals.caohong.loyalty === 52, '魅力 ≥85：每月忠诚 +2');
}

console.log(failed === 0 ? '\n规则校验全部通过 ✔' : `\n有 ${failed} 项失败 ✘`);
process.exitCode = failed === 0 ? 0 : 1;