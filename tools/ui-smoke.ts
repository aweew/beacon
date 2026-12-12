/**
 * UI 冒烟测试（jsdom）：挂载控制器 → 点城 → 内政 → 会攻 → 结束回合。
 * 运行：npx tsx tools/ui-smoke.ts
 */
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
  pretendToBeVisual: true,
  url: 'http://localhost/',
});
const w = dom.window as unknown as Window & typeof globalThis;
const g = globalThis as Record<string, unknown>;
g.window = w;
g.document = w.document;

const { GameController } = await import('../src/ui/game');

let failed = 0;
const assert = (cond: boolean, msg: string): void => {
  if (!cond) {
    failed++;
    console.error('FAIL:', msg);
  } else {
    console.log('ok  -', msg);
  }
};
const click = (el: Element | null): void => {
  el?.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
};
const app = w.document.getElementById('app')!;
new GameController(app);

// 初始状态
assert(app.querySelector('.title')?.textContent === '烽火逐鹿', '顶栏标题渲染');
assert(app.querySelectorAll('.city').length === 15, '地图渲染 15 座城');
assert(app.querySelector('.sidebar')!.innerHTML.includes('点击地图上的城市'), '侧栏占位提示');
assert(app.querySelectorAll('.legend .chip').length > 0, '势力图例渲染');

// 点选己城许昌
const findCity = (name: string) =>
  Array.from(app.querySelectorAll<SVGGElement>('.city')).find(
    (el) => el.querySelector('.city-name')?.textContent === name,
  )!;
const xuchang = findCity('许昌');
assert(!!xuchang, '找到许昌节点');
click(xuchang);
assert(app.querySelector('.sidebar')!.innerHTML.includes('许昌'), '侧栏显示许昌详情');
assert(app.querySelector('button[data-act="commerce"]') !== null, '己方城出现内政按钮');
assert(app.querySelector('.gen-name')?.textContent === '荀彧' || app.querySelector('.sidebar')!.innerHTML.includes('曹操'), '守将列表渲染');

// 发展商业
click(app.querySelector('button[data-act="commerce"]'));
assert(app.querySelector('.toast')!.textContent!.includes('商业'), '内政行动产生反馈');

// 结束回合
const before = app.querySelector('.topinfo')!.textContent;
click(app.querySelector('#btn-endturn'));
assert(app.querySelector('.topinfo')!.textContent !== before, '结束回合推进日期');

// 会攻流程：许昌 → 洛阳
click(app.querySelector('button[data-act="attack"]'));
assert(app.querySelector('.hint')!.textContent!.includes('进攻模式'), '进入进攻模式');
const luoyang = findCity('洛阳');
assert(luoyang.classList.contains('target'), '洛阳高亮为目标');
click(luoyang);
const modal = app.querySelector('.overlay .modal');
assert(modal !== null && modal.innerHTML.includes('进攻 · 洛阳'), '会攻面板打开');
assert(modal!.innerHTML.includes('势如破竹') || modal!.innerHTML.includes('战力评估'), '战力评估显示');
click(app.querySelector('#btn-auto'));
click(app.querySelector('#btn-go'));
const reportTitle = app.querySelector('.overlay .modal h2');
assert(reportTitle !== null, '战报弹窗出现');
console.log('    战报：', reportTitle?.textContent?.trim());
click(app.querySelector('#btn-ok'));
assert(app.querySelector('.overlay') === null, '战报关闭，无残留弹窗');

// 再推进 5 回合（AI 行动 + 月度结算）
for (let i = 0; i < 5; i++) click(app.querySelector('#btn-endturn'));
assert(app.querySelector('.topinfo')!.textContent!.includes('月'), '多回合运行无异常');

console.log(failed === 0 ? '\n冒烟测试全部通过 ✔' : `\n有 ${failed} 项失败 ✘`);
process.exitCode = failed === 0 ? 0 : 1;