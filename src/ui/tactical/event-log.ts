/** 精简事件栏记录，兼容旧存档文案；原始军令反馈仍保留
 * @param messages 按时间排列的战术记录
 * @returns 可展示的重要事件
 */
export const visibleEvents = (messages: readonly string[]): string[] => messages.filter(message => {
  const text = message.replace(/^第 \d+ (?:回合|旬) · /, '');
  return !/移动 \d+ 格，余 \d+ 移动力$|待命整队，气力 \d+$/.test(text)
    && !/^(我军结束行动，敌军开始调动|我军行动开始)$/.test(text)
    && !/搜索无果(?:，再作打算。)?$/.test(text);
}).map(message => message
  .replace(/，可登用入仕，也可稍后再请。$/, '')
  .replace(/，兵粮归入城中$/, '')
  .replace(/；空城需相邻陆军入驻$/, '')
  .replace(/，税粮入库、俸禄结算，驻城武将恢复内政行动，技巧值 /, ' · 月结，技巧值 ')
);
