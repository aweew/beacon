/** 全局数量展示：完整整数，每三位使用英文逗号分隔 */
const numberFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/**
 * 展示兵力、钱粮、人口等完整数量，不缩写为 k、千或万
 * @param n 原始数量，沿用整数四舍五入规则
 * @returns 千分位数字，例如 5200 → "5,200"、1000000 → "1,000,000"
 */
export const fmtNum = (n: number): string => {
  if (!Number.isFinite(n)) return String(n);
  const v = Math.round(Math.abs(n));
  return numberFormatter.format(n < 0 && v !== 0 ? -v : v);
};
