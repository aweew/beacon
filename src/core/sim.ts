/**
 * 无头平衡性模拟器：所有势力交给 AI 对打，统计胜局与节奏。
 * 用法：pnpm sim [局数，默认30]
 */
import { createNewGame, endTurn } from './engine';

const N = Number(process.argv[2] ?? '30');
const MAX_TURNS = 240;

const wins: Record<string, number> = {};
let turnsTotal = 0;
let finished = 0;

for (let i = 0; i < N; i++) {
  const s = createNewGame(1000 + i * 777);
  let t = 0;
  while (!s.winner && t < MAX_TURNS) {
    endTurn(s, { controlAllFactions: true });
    t++;
  }
  if (s.winner && s.winner !== 'none') {
    wins[s.winner] = (wins[s.winner] ?? 0) + 1;
    turnsTotal += t;
    finished++;
  }
}

const nameOf = (id: string) => {
  const names: Record<string, string> = {
    cao: '曹操', han: '汉室', huangjin: '黄巾', yuan: '袁绍', liu: '刘备',
    sun: '孙坚', liuyan: '刘焉', zhanglu: '张鲁', kong: '孔融',
    dongzhuo: '董卓', mateng: '马腾', hansui: '韩遂', gongsunzan: '公孙瓒',
    liubiao: '刘表', shixie: '士燮', gongsundu: '公孙度',
    yuanshu: '袁术', taoqian: '陶谦',
  };
  return names[id] ?? id;
};

console.log(`模拟 ${N} 局（全势力 AI，上限 ${MAX_TURNS} 回合）`);
const sorted = Object.entries(wins).sort((a, b) => b[1] - a[1]);
for (const [fid, n] of sorted) {
  console.log(`  ${nameOf(fid)}: ${n} 胜 (${((n / N) * 100).toFixed(0)}%)`);
}
console.log(`平均决胜回合: ${finished ? (turnsTotal / finished).toFixed(1) : '-'}，未分胜负: ${N - finished}`);
