import { addPrestige, newAwards, type AwardDef } from '../awards';
import { record } from './combat';
import type { TacticalState } from './types';

/**
 * 在战局事务内领取本局新功业，领取记录与威望、晋封恩赏一同存档
 * @param s 待提交的战局副本
 * @returns 本次新领取的功业
 */
export const settleAwards = (s: TacticalState): AwardDef[] => {
  const got: AwardDef[] = [];
  const claimed = new Set(s.claimedAwards);
  let pending = newAwards(s.game, claimed);
  // 晋封赏钱可能达成财富功业；每轮先记录领取，有限功业集合保证结算终止
  while (pending.length) {
    for (const award of pending) {
      claimed.add(award.id);
      s.claimedAwards.push(award.id);
      got.push(award);
      addPrestige(s.game, award.rewardPrestige);
      record(s, `功业达成：${award.name}，威望 +${award.rewardPrestige}`);
    }
    pending = newAwards(s.game, claimed);
  }
  return got;
};
