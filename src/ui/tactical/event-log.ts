/** 精简事件栏记录，兼容旧存档文案；原始军令反馈仍保留
 * @param messages 按时间排列的战术记录
 * @returns 可展示的重要事件
 */
export const visibleEvents = (messages: readonly string[]): string[] => messages.map(message => message
  // 奇遇的候选人物与停留期限不作提前预告，保留同条记录中的收成和人才消息。
  .replace(/[^ ·。]*传闻：[^。]*来访，停留\d+个月，可派将拜访。/g, '')
  .replace(/[^ ·。]*已经离去，拜访机会结束。/g, '')
).filter(message => {
  const text = message.replace(/^第 \d+ (?:回合|旬) · /, '');
  return !!text.trim() && !/移动 \d+ 格，余 \d+ 移动力$|待命整队，气力 \d+$/.test(text)
    // 逐击数值仅用于军令即时反馈，旧档里的第三方交火也不再逐条显示
    && !/被推离阵位$|，伤亡 \d+$|反击，.+损失 \d+$|攻击设施，耐久余|，城防 −\d+，余|守军损失 \d+，剩余/.test(text)
    && !/队自.+出征，|队入驻.+，兵粮归入城中$/.test(text)
    && !/^(我军结束行动，敌军开始调动|我军行动开始)$/.test(text)
    && !/搜索无果(?:，再作打算。)?$/.test(text);
}).map(message => message
  .replace(/，可登用入仕，也可稍后再请。$/, '')
  .replace(/，兵粮归入城中$/, '')
  .replace(/，税粮入库、俸禄结算，驻城武将恢复内政行动，技巧值 /, ' · 月结，技巧值 ')
);
