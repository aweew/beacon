/** 稳定优先队列：寻路只维护边界，不反复排序全部候选 */
export class MinHeap<T> {
  private items: T[] = [];
  constructor(private compare: (a: T, b: T) => number) {}
  /** 入队并向上恢复堆序 */
  push = (value: T): void => {
    let i = this.items.length;
    this.items.push(value);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.compare(this.items[parent], value) <= 0) break;
      this.items[i] = this.items[parent]; i = parent;
    }
    this.items[i] = value;
  };
  /** 取最优候选，空队列返回 undefined */
  pop = (): T | undefined => {
    const first = this.items[0], tail = this.items.pop();
    if (this.items.length && tail !== undefined) {
      let i = 0;
      while (i * 2 + 1 < this.items.length) {
        let child = i * 2 + 1;
        if (child + 1 < this.items.length && this.compare(this.items[child + 1], this.items[child]) < 0) child++;
        if (this.compare(tail, this.items[child]) <= 0) break;
        this.items[i] = this.items[child]; i = child;
      }
      this.items[i] = tail;
    }
    return first;
  };
}
