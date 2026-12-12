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
const { createNewGame } = await import('../src/core/engine');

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
const waitFor = async (fn: () => Element | null, ms = 5000): Promise<Element | null> => {
  const t0 = Date.now();
  for (;;) {
    const el = fn();
    if (el) return el;
    if (Date.now() - t0 > ms) return null;
    await new Promise((r) => setTimeout(r, 40));
  }
};
/** 月度事件弹窗（若出现）：选第一个抉择 */
const closeEventIfAny = async (): Promise<void> => {
  const btn = await waitFor(() => app.querySelector('.event-choice'), 300);
  if (btn) click(btn);
};
const app = w.document.getElementById('app')!;
new GameController(app);

// 初始状态
assert(app.querySelector('.title')?.textContent === '烽火逐鹿', '顶栏标题渲染');
const nodeCount = Object.keys(createNewGame().cities).length;
assert(app.querySelectorAll('.city').length === nodeCount, `地图渲染全部 ${nodeCount} 处据点`);
const nodes0 = Object.values(createNewGame().cities);
const nKind = (k: string): number => nodes0.filter((c) => c.kind === k).length;
const nWater = nodes0.reduce((t, c) => t + c.water.length, 0) / 2;
assert(app.querySelectorAll('.city.k-city').length === nKind('city'), `城池 ${nKind('city')} 处`);
assert(app.querySelectorAll('.city.k-fort').length === nKind('fort'), `副城 ${nKind('fort')} 处`);
assert(app.querySelectorAll('.city.k-pass').length === nKind('pass'), `关隘 ${nKind('pass')} 处`);
assert(app.querySelectorAll('.city.k-port').length === nKind('port'), `港口 ${nKind('port')} 处`);
assert(app.querySelectorAll('.water-route').length === nWater, `水程 ${nWater} 条`);
assert(app.querySelector('.sidebar')!.innerHTML.includes('点击地图上的城市'), '侧栏占位提示');
assert(app.querySelectorAll('.legend .chip').length > 0, '势力图例渲染');
const vb0 = app.querySelector('#map')!.getAttribute('viewBox');
click(app.querySelector('#zoom-in'));
assert(app.querySelector('#map')!.getAttribute('viewBox') !== vb0, '缩放按钮改变舆图视口');
click(app.querySelector('#zoom-reset'));
assert(app.querySelector('#map')!.getAttribute('viewBox') === vb0, '全览按钮复位视口');

// 点选己城许昌
const findCity = (name: string) =>
  Array.from(app.querySelectorAll<SVGGElement>('.city')).find(
    (el) => el.querySelector('.city-name')?.textContent === name,
  )!;
const xuchang = findCity('许昌');
assert(!!xuchang, '找到许昌节点');
// 关隘 / 港口 / 副城：据点面板按类型呈现，且无内政按钮
click(findCity('函谷关'));
assert(app.querySelector('.sidebar')!.innerHTML.includes('关隘'), '关隘详情显示类型');
assert(app.querySelector('.sidebar')!.innerHTML.includes('扼路'), '关隘面板显示扼路');
assert(app.querySelector('button[data-act="commerce"]') === null, '关隘无内政按钮');
click(findCity('京口'));
assert(app.querySelector('.sidebar')!.innerHTML.includes('港口'), '港口详情显示类型');
assert(app.querySelector('.sidebar')!.innerHTML.includes('贸易'), '港口面板显示贸易');
assert(app.querySelector('.sidebar')!.innerHTML.includes('水程'), '港口面板显示水程');
click(findCity('新野'));
assert(app.querySelector('.sidebar')!.innerHTML.includes('副城'), '副城详情显示类型');
assert(app.querySelector('.sidebar')!.innerHTML.includes('主城'), '副城面板显示主城');
click(xuchang);
assert(app.querySelector('.sidebar')!.innerHTML.includes('许昌'), '侧栏显示许昌详情');
assert(app.querySelector('button[data-act="commerce"]') !== null, '己方城出现内政按钮');
assert(app.querySelector('button[data-act="seektreasure"]') !== null, '己方城出现寻宝按钮');
assert(app.querySelector('button[data-act="settle"]') !== null, '己方城出现安民按钮');
assert(app.querySelector('.sidebar')!.innerHTML.includes('人口'), '城池面板显示人口');
assert(app.querySelector('.sidebar')!.innerHTML.includes('月俸'), '城池面板显示月俸支出');
assert(app.querySelector('.gen-name')?.textContent === '荀彧' || app.querySelector('.sidebar')!.innerHTML.includes('曹操'), '守将列表渲染');

// 寻宝（许昌埋有宝物，结果随机但必有反馈）
click(app.querySelector('button[data-act="seektreasure"]'));
assert(app.querySelector('.toast')!.textContent!.includes('掘'), '寻宝行动产生反馈');
const foundOk = app.querySelector('#btn-treasure-ok');
if (foundOk) {
  assert(app.querySelector('.treasure-found') !== null, '出土宝物演出弹窗');
  click(foundOk);
  assert(app.querySelector('.overlay') === null, '宝物弹窗可关闭');
}

// 发展商业
click(app.querySelector('button[data-act="commerce"]'));
assert(app.querySelector('.toast')!.textContent!.includes('商业'), '内政行动产生反馈');

// 音效开关：静音切换
const soundBtn = app.querySelector<HTMLElement>('#btn-sound');
assert(soundBtn !== null, '顶栏有音效开关');
const sound0 = soundBtn!.textContent;
click(soundBtn);
assert(soundBtn!.textContent !== sound0, '音效开关切换文案');
click(soundBtn);

// 悬停提示：pointerenter 浮出城池小签
const tip0 = app.querySelector<HTMLElement>('#city-tip');
xuchang.dispatchEvent(new w.Event('pointerenter'));
assert(tip0 !== null && !tip0!.hidden && tip0!.innerHTML.includes('许昌'), '悬停浮出城池小签');
xuchang.dispatchEvent(new w.Event('pointerleave'));
assert(tip0!.hidden, '移开隐藏小签');

// 结束回合
const before = app.querySelector('.topinfo')!.textContent;
click(app.querySelector('#btn-endturn'));
await closeEventIfAny();
assert(app.querySelector('.topinfo')!.textContent !== before, '结束回合推进日期');
assert(app.querySelector('.topinfo')!.textContent!.includes('民'), '顶栏显示人口资源');

// 页签：武将名录
click(app.querySelector('button[data-tab="gens"]'));
assert(app.querySelectorAll('.gen-row').length > 0, '武将页签名录渲染');
assert(app.querySelector('.gen-row .rank-tag') !== null, '名录行显示官职印');
click(app.querySelector('.gen-row'));
const gm = app.querySelector('.overlay .modal.gen-modal');
assert(gm !== null && gm!.innerHTML.includes('统率'), '武将详情弹窗打开');
assert(gm!.innerHTML.includes('佩宝'), '武将详情含佩宝栏');
assert(gm!.innerHTML.includes('官职') && gm!.innerHTML.includes('指挥') && gm!.innerHTML.includes('俸禄'), '武将详情含官职/指挥/俸禄栏');
assert(gm!.innerHTML.includes('魅力'), '武将详情含魅力属性条');
click(app.querySelector('#btn-close-gen2'));
assert(app.querySelector('.overlay') === null, '武将详情可关闭');

// 页签：宝物库
click(app.querySelector('button[data-tab="treasures"]'));
assert(app.querySelector('.sidebar')!.innerHTML.includes('府库'), '宝物页签渲染府库');

// 页签：军情
click(app.querySelector('button[data-tab="army"]'));
assert(app.querySelector('.army-table') !== null, '军情页签渲染势力表');
assert(app.querySelectorAll('.mycity-row').length >= 2, '军情列出我方城池');
// 页签：功业（成就/威望/留名堂）
click(app.querySelector('button[data-tab="deeds"]'));
assert(app.querySelector('.sidebar')!.innerHTML.includes('功业谱'), '功业页签渲染功业谱');
assert(app.querySelector('.sidebar')!.innerHTML.includes('留名堂'), '功业页签渲染留名堂');
assert(app.querySelectorAll('.award').length > 8, '功业谱列出成就');
assert(app.querySelector('.deeds-bar') !== null, '功业页签渲染威望进度条');
click(app.querySelector('button[data-tab="city"]'));

// 会攻流程：许昌 → 洛阳
click(app.querySelector('button[data-act="attack"]'));
assert(app.querySelector('.hint')!.textContent!.includes('进攻模式'), '进入进攻模式');
const luoyang = findCity('洛阳');
assert(luoyang.classList.contains('target'), '洛阳高亮为目标');
click(luoyang);
const modal = app.querySelector('.overlay .modal');
assert(modal !== null && modal.innerHTML.includes('进攻 · 洛阳'), '会攻面板打开');
assert(modal!.innerHTML.includes('势如破竹') || modal!.innerHTML.includes('战力评估'), '战力评估显示');
assert(modal!.innerHTML.includes('可将'), '会攻面板显示各城指挥上限');
click(app.querySelector('#btn-auto'));
click(app.querySelector('#btn-go'));
const reportTitle = await waitFor(() => app.querySelector('.overlay .modal h2'));
assert(reportTitle !== null, '战报弹窗出现');
console.log('    战报：', reportTitle?.textContent?.trim());
click(app.querySelector('#btn-ok'));
assert(app.querySelector('.overlay') === null, '战报关闭，无残留弹窗');

// 再推进 5 回合（AI 行动 + 月度结算；若触发事件则抉择）
for (let i = 0; i < 5; i++) {
  click(app.querySelector('#btn-endturn'));
  await closeEventIfAny();
}
assert(app.querySelector('.topinfo')!.textContent!.includes('月'), '多回合运行无异常');

console.log(failed === 0 ? '\n冒烟测试全部通过 ✔' : `\n有 ${failed} 项失败 ✘`);
process.exitCode = failed === 0 ? 0 : 1;
