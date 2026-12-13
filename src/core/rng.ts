/** 确定性随机数（mulberry32），便于回放与平衡性模拟 */
export class Rng {
  private s: number;

  constructor(seed: number) {
    this.s = (seed >>> 0) || 0x9e3779b9;
  }

  /** 存档保存随机流当前位置，预览不得调用 next */
  snapshot(): number {
    return this.s;
  }

  /** 恢复随机流，允许合法的零状态 */
  static restore(state: number): Rng {
    if (!Number.isInteger(state) || state < 0 || state > 0xffffffff) throw new Error('随机状态无效');
    const rng = new Rng(1);
    rng.s = state;
    return rng;
  }

  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }

  int(a: number, b: number): number {
    return Math.floor(this.range(a, b + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(arr: T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
}
