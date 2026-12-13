/** 战法同时改变杀伤、承伤与破城效率，没有无代价的最优选项 */
export const BATTLE_PLANS = {
  balanced: { name: '稳步推进', desc: '攻守均衡，逐步压制守军与城垣', attack: 1, exposure: 1, breach: 1 },
  assault: { name: '强攻破城', desc: '杀伤 +15% · 破城 +35% · 承伤 +25%', attack: 1.15, exposure: 1.25, breach: 1.35 },
  cautious: { name: '步步为营', desc: '承伤 −25% · 杀伤 −15% · 破城 −20%', attack: .85, exposure: .75, breach: .8 },
} as const;
export type BattlePlan = keyof typeof BATTLE_PLANS;
export interface SiegeRound {
  round: number;
  phase: string;
  attackers: number;
  defenders: number;
  attackerLoss: number;
  defenderLoss: number;
  wall: number;
  attackerMorale: number;
  defenderMorale: number;
  text: string;
}
export interface SiegeInput {
  attackers: number;
  defenders: number;
  ratio: number;
  defense: number;
  attackerMorale: number;
  defenderMorale: number;
  plan: BattlePlan;
}
/** 六轮城下交锋；双方用同一回合起点同时结算，预览与实战复用且不读取随机数 */
export const resolveSiege = (input: SiegeInput) => {
  const plan = BATTLE_PLANS[input.plan];
  let attackers = input.attackers;
  let defenders = input.defenders;
  let wall = Math.max(0, input.defense);
  let attackerMorale = input.attackerMorale;
  let defenderMorale = input.defenderMorale;
  let captured = defenders === 0 && attackers > 0;
  const rounds: SiegeRound[] = [];
  for (let round = 1; round <= 6 && attackers > 0 && !captured; round++) {
    const ratio = Math.max(.01, input.ratio * (attackers / Math.max(1, input.attackers)) / Math.max(.1, defenders / Math.max(1, input.defenders)));
    const attackerLoss = Math.min(attackers, Math.max(1, Math.round(input.attackers * .065 / Math.sqrt(ratio) * plan.exposure)));
    const defenderLoss = Math.min(defenders, Math.max(1, Math.round(input.defenders * .14 * ratio * plan.attack)));
    const breach = Math.max(1, Math.round((18 + input.attackers / 450) * Math.sqrt(ratio) * plan.breach));
    const wallDamage = Math.min(wall, breach);
    attackers -= attackerLoss;
    defenders -= defenderLoss;
    wall = Math.max(0, wall - breach);
    attackerMorale = Math.max(0, attackerMorale - Math.round(attackerLoss / Math.max(1, input.attackers) * 90));
    defenderMorale = Math.max(0, defenderMorale - Math.round(defenderLoss / Math.max(1, input.defenders) * 100));
    captured = attackers > 0 && (defenders === 0 || (wall === 0 && (defenders <= input.defenders * .45 || defenderMorale <= 15)));
    const retreat = !captured && (attackerMorale <= 15 || attackers <= input.attackers * .3 || round === 6);
    const phase = captured ? '破阵入城' : retreat ? '鸣金收兵' : wall === 0 ? '缺口争夺' : round === 1 ? '箭阵交锋' : '推进攻城';
    rounds.push({ round, phase, attackers, defenders, attackerLoss, defenderLoss, wall, attackerMorale, defenderMorale,
      text: captured ? '守阵失守，余部溃散，联军入城。' : retreat ? '进攻未能夺城，残军按原路撤回。' : wall === 0 ? '城垣已破，守军仍在抵抗，继续争夺缺口。' : `城垣受损 ${wallDamage}，两军继续交锋。` });
    if (retreat) break;
  }
  return { rounds, captured, attackerLoss: input.attackers - attackers, defenderLoss: input.defenders - defenders, wall };
};
