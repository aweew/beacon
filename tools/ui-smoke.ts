/**
 * UI 冒烟测试（jsdom）：挂载控制器 → 点城 → 军令台内政 → 会攻 → 结束回合。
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
g.HTMLElement = w.HTMLElement;

const { GameController } = await import('../src/ui/game');
const { createNewGame } = await import('../src/core/engine');
const { radarSVG } = await import('../src/ui/radar');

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
w.localStorage.removeItem('fhzl_campaign_open_v1');
const controller = new GameController(app);

// 初始状态：默认宽图军帐
assert(app.querySelector('.title')?.textContent === '烽火逐鹿', '顶栏标题渲染');
assert(app.classList.contains('wide-map'), '默认宽图（侧栏收起）');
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
assert(app.querySelectorAll('.legend .chip').length > 0, '势力图例渲染');
const vb0 = app.querySelector('#map')!.getAttribute('viewBox');
click(app.querySelector('#zoom-in'));
assert(app.querySelector('#map')!.getAttribute('viewBox') !== vb0, '缩放按钮改变舆图视口');
click(app.querySelector('#zoom-reset'));
assert(app.querySelector('#map')!.getAttribute('viewBox') === '0 0 3840 2640', '全览按钮显示天下');
click(app.querySelector('#zoom-home'));
assert(app.querySelector('#map')!.getAttribute('viewBox') === vb0, '定位按钮回到中原战区');
assert(app.querySelectorAll('.great-wall-base').length === 3, '长城分段遗线渲染');
assert(app.querySelectorAll('.wall-beacon').length > 8, '长城烽燧标记渲染');
assert(app.querySelector('.frame-outer') === null, '舆图不再绘制矩形地理边框');
assert(app.querySelector('.campaign-badge') !== null && app.querySelector('.campaign-card') === null, '功业浮层默认收起为小徽记');
assert(app.querySelector('.campaign-badge')!.textContent!.includes('功业'), '小徽记展示官职与功业计数');
click(app.querySelector('#campaign-toggle'));
assert(app.querySelectorAll('.campaign-goal').length === 3, '展开功业徽记展示三个近期功业');
click(app.querySelector('#campaign-fold'));
assert(app.querySelector('.campaign-badge') !== null && app.querySelector('.campaign-card') === null, '收起功业卡回到小徽记');
click(app.querySelector('#map-routes'));
assert(app.querySelector('.route-visible') !== null, '路网开关展示全局道路');
click(app.querySelector('#map-routes'));
assert(app.querySelector('.route-visible') === null, '关闭全局路网恢复淡化');
click(app.querySelector('#map-wide'));
assert(!app.classList.contains('wide-map'), '详情展开侧栏');
click(app.querySelector('#map-wide'));
assert(app.classList.contains('wide-map'), '收起回到宽图');

// 点选据点：简卡 + 军令台（侧栏动作已移除）
const findCity = (name: string) =>
  Array.from(app.querySelectorAll<SVGGElement>('.city')).find(
    (el) => el.querySelector('.city-name')?.textContent === name,
  )!;
const xuchang = findCity('许昌');
assert(!!xuchang, '找到许昌节点');

click(findCity('函谷关'));
assert(app.querySelector('#city-brief')!.innerHTML.includes('函谷关'), '关隘简卡显示');
assert(app.querySelector('#city-brief')!.innerHTML.includes('关隘'), '关隘类型可见');
assert(app.querySelector('button[data-act="commerce"]') === null, '关隘无侧栏内政按钮');

click(findCity('濡须口'));
assert(app.querySelector('#city-brief')!.innerHTML.includes('濡须口'), '港口简卡显示');
assert(app.querySelector('#city-brief')!.innerHTML.includes('港口'), '港口类型可见');

click(findCity('新野'));
assert(app.querySelector('#city-brief')!.innerHTML.includes('新野'), '副城简卡显示');
assert(app.querySelector('#city-brief')!.innerHTML.includes('副城'), '副城类型可见');

click(xuchang);
assert(app.querySelector('#city-brief')!.innerHTML.includes('许昌'), '简卡显示许昌');
assert(app.querySelector('button[data-act]') === null, '侧栏不再提供行动按钮');
assert(app.querySelectorAll('[data-command]').length >= 8, '军令台提供兴商至出征等操作');
assert(app.querySelector('[data-command="settle"]') !== null, '军令台含安民');
assert(app.querySelector('[data-command="seektreasure"]') !== null, '军令台含寻宝');
assert(app.querySelector('.road.route-active') !== null, '选城突出相通路线');

// 军令台分类页签、统一卡片与圆形结束回合
assert(app.querySelector('.map-reference') === null, '底栏不再常驻势力分布/图例/帮助');
const drawer = app.querySelector<HTMLElement>('#map-ref-drawer')!;
assert(drawer.hidden, '宽屏舆图参考右列默认收起');
assert(app.querySelector('.topbar #btn-endturn') === null, '结束回合已离开顶栏');
assert(app.querySelector('#btn-endturn')!.closest('#command-deck') !== null, '结束回合位于军令台右下角');
assert(app.querySelector('#btn-endturn')!.classList.contains('endturn'), '结束回合为圆形图标按钮');
assert(app.querySelectorAll('.command-tabs [data-cat]').length === 6, '军令分为城市/搜索/军事/人事/君主/功能六类');
assert(app.querySelector('.command-tabs [data-cat].active') === null, '六类页签默认无一展开');
assert(
  [...app.querySelectorAll<HTMLElement>('.command-group')].every((g) => g.hidden),
  '默认不展开城市/搜索等任何军令分组',
);
assert(
  app.querySelectorAll('.cmd-card').length === app.querySelectorAll('[data-command]').length,
  '军令卡片统一为同一卡片样式',
);
click(app.querySelector('.command-tabs [data-cat="military"]'));
assert(app.querySelector('.command-tabs [data-cat="military"]').classList.contains('active'), '点击军事页签切换分类');
assert(app.querySelector<HTMLElement>('.command-group[data-cat="military"]')!.hidden === false, '军事分组显示');
assert(app.querySelector<HTMLElement>('.command-group[data-cat="city"]')!.hidden === true, '城市分组隐藏');
click(app.querySelector('.command-tabs [data-cat="func"]'));
click(app.querySelector('[data-command="ref"]'));
assert(!drawer.hidden, '功能页舆图参考按钮可展开右列');
assert(drawer.querySelector('.legend .chip') !== null, '参考列内势力分布照常渲染');
assert(
  drawer.querySelector('.map-ref-section')?.hasAttribute('open') === false,
  '势力分布小节默认收起，点按可手动展开',
);
click(app.querySelector('[data-command="ref"]'));
assert(drawer.hidden, '再次点击收起右列');
click(app.querySelector('[data-command="ref"]'));
click(app.querySelector('#map-ref-close'));
assert(drawer.hidden, '抽屉可收起');
// 工具条贴边几何：stub 尺寸后验证内联偏移（右列收起回到样式表贴边值，右列在时贴列左缘）
const svgEl = app.querySelector('#map')!;
const zoomEl = app.querySelector<HTMLElement>('#mapzoom')!;
const stubRect = (width: number, height: number) => (): DOMRect =>
  ({ width, height, top: 0, left: 0, right: width, bottom: height, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
svgEl.getBoundingClientRect = stubRect(1600, 800);
drawer.getBoundingClientRect = stubRect(340, 600);
w.dispatchEvent(new w.Event('resize'));
assert(zoomEl.style.right === '', '右列收起时工具条回到样式表贴边值');
click(app.querySelector('[data-command="ref"]'));
assert(zoomEl.style.right === '358px', '右列在时工具条贴列左缘');
click(app.querySelector('#map-ref-close'));
assert(zoomEl.style.right === '', '收起后工具条自动回右缘');
click(app.querySelector('[data-command="books"]'));
assert(!app.classList.contains('wide-map'), '功能页名册拉开侧栏');
click(app.querySelector('#map-wide'));
click(app.querySelector('.command-tabs [data-cat="city"]'));

click(app.querySelector('[data-command="agriculture"]'));
assert(app.querySelector('.command-process')?.textContent?.includes('屯田') === true, '屯田先走出行事步骤');
assert(app.querySelector('.action-dialog')?.textContent?.includes('丈量田亩') === true, '独立弹窗显示当前步骤');
assert(app.querySelector('.toast.show') === null, '步骤未完不结算');
assert(app.querySelector('.city.working .city-name')?.textContent === '许昌', '行事城池标为进行中');
const mid = await waitFor(() => {
  const el = app.querySelector('.action-steps .current');
  return el?.textContent?.includes('督民垦殖') ? el : null;
}, 3000);
assert(mid !== null, '屯田会从丈量推进到督民垦殖');
let toast = await waitFor(() => {
  const t = app.querySelector('.action-result');
  return t?.textContent?.includes('农业') ? t : null;
});
assert(toast !== null, '地图军令演完过程后反馈屯田');
assert(app.querySelector('.action-dialog[data-complete]') !== null, '结果停留在原弹窗');
click(app.querySelector('.action-result'));
assert(app.querySelector('.command-process') === null, '点击结果后回到军令');

click(app.querySelector('[data-command="seektreasure"]'));
assert(app.querySelector('.command-process')?.textContent?.includes('寻宝') === true, '寻宝先走出行事步骤');
toast = await waitFor(() => {
  const t = app.querySelector('.action-result');
  return t?.textContent?.includes('掘') ? t : null;
});
assert(toast !== null, '寻宝行动产生反馈');
assert(app.querySelector('.highlight-dialog') === null, '寻宝不另开成果弹窗');
click(app.querySelector('.action-result'));
assert(app.querySelector('.action-dialog') === null, '点击后关闭寻宝回报');

// 开局许昌两将已行动，推进一月后验证商业
click(app.querySelector('#btn-endturn'));
await closeEventIfAny();
// 界面操作测试固定钱粮，避免 AI 决策改变随机事件后耗尽府库
const fixture = controller as unknown as { s: import('../src/core/types').GameState; render(): void };
fixture.s.cities.xuchang.gold = 1000;
fixture.s.cities.xuchang.food = 1000;
fixture.render();
click(app.querySelector('[data-command="commerce"]'));
assert(app.querySelector('.action-dialog')?.textContent?.includes('清点市肆') === true, '兴商从清点市肆做起');
toast = await waitFor(() => {
  const t = app.querySelector('.action-result');
  return t?.textContent?.includes('商业') ? t : null;
});
assert(toast !== null, '内政行动产生反馈');
click(app.querySelector('.action-result'));

// 训练：内陆之城可改练骑兵，水兵不可练
click(app.querySelector('[data-command="train"]'));
assert(app.querySelector('.troop-pick') !== null, '训练弹出兵种选择');
const navPick = app.querySelector<HTMLElement>('.troop-pick[data-troop="nav"]');
assert(navPick?.classList.contains('disabled') === true, '内陆许昌不可练水兵');
click(app.querySelector('.troop-pick[data-troop="cav"]'));
assert(app.querySelector('.command-process')?.textContent?.includes('训练') === true, '训练先走出行事步骤');
const trainToast = await waitFor(() => {
  const t = app.querySelector('.action-result');
  return t?.textContent?.includes('改练为骑兵') ? t : null;
});
assert(trainToast !== null, '训练结算：改练为骑兵');
click(app.querySelector('.action-result'));

// 音效开关
const soundBtn = app.querySelector<HTMLElement>('#btn-sound');
assert(soundBtn !== null, '顶栏有音效开关');
const sound0 = soundBtn!.textContent;
click(soundBtn);
assert(soundBtn!.textContent !== sound0, '音效开关切换文案');
click(soundBtn);

// 悬停小签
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
assert(!!app.querySelector('.topinfo [data-res="pop"]')?.textContent?.trim(), '顶栏显示人口资源');

// 打开名册 / 详情
click(app.querySelector('#brief-more'));
assert(!app.classList.contains('wide-map'), '简卡详情拉开侧栏');
assert(app.querySelector('.sidebar')!.innerHTML.includes('许昌'), '侧栏显示许昌详情');
assert(app.querySelector('.inspect-bars') !== null, '城池详情用进度条呈现');
assert(app.querySelector('.sidebar')!.innerHTML.includes('人口') || app.querySelector('.ibar') !== null, '城池面板显示人口条');
assert(app.querySelector('.sidebar')!.innerHTML.includes('月俸'), '城池面板显示月俸支出');
assert(app.querySelector('.sidebar')!.innerHTML.includes('驻军构成'), '城池面板显示驻军构成');
assert(app.querySelector('.sidebar')!.innerHTML.includes('平原'), '城池面板显示选址地形');
assert(app.querySelector('.gen-name')?.textContent === '荀彧' || app.querySelector('.sidebar')!.innerHTML.includes('曹操'), '守将列表渲染');

// 页签：武将名录
click(app.querySelector('button[data-tab="gens"]'));
assert(app.querySelectorAll('.gen-row').length > 0, '武将页签名录渲染');
assert(app.querySelector('.gen-row .rank-tag') !== null, '名录行显示官职印');
click(app.querySelector('.gen-row'));
const gm = app.querySelector('.overlay .modal.gen-modal');
assert(gm !== null && gm!.innerHTML.includes('统率'), '武将详情弹窗打开');
assert(!gm!.querySelector('.gm-treasure') && !!gm!.querySelector('#btn-equip-gm'), '未佩宝时隐藏宝物栏并保留佩宝入口');
assert(gm!.innerHTML.includes('身份') && gm!.innerHTML.includes('主公') && gm!.innerHTML.includes('指挥') && gm!.innerHTML.includes('俸禄'), '主公详情含身份/指挥/俸禄栏');
assert(!/战绩|经验|兵种熟练度/.test(gm!.textContent!), '武将详情隐藏战绩和经验');
assert(gm!.innerHTML.includes('魅力'), '武将详情含魅力属性条');
assert(gm!.querySelector('.general-bio p')?.textContent?.length! > 20, '武将详情含生平简介');
click(gm);
assert(app.querySelector('.overlay') !== null, '点击弹窗内部留白不关闭');
gm!.dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true }));
click(app.querySelector('.overlay'));
assert(app.querySelector('.overlay') !== null, '从内容拖到遮罩不关闭');
click(app.querySelector('.overlay'));
assert(app.querySelector('.overlay') === null, '武将详情点击遮罩关闭');

// 页签：情报 / 武将录
click(app.querySelector('button[data-tab="intel"]'));
assert(app.querySelector('.roster-thead') !== null, '武将录渲染表头');
const rosterRows = (): HTMLElement[] => Array.from(app.querySelectorAll<HTMLElement>('.roster-row'));
const statVals = (key: string): number[] =>
  rosterRows().map((r) => Number(r.querySelector(`[data-stat="${key}"]`)!.textContent));
const isSorted = (vals: number[], dir: 'desc' | 'asc'): boolean =>
  vals.every((v, i) => i === 0 || (dir === 'desc' ? vals[i - 1] >= v : vals[i - 1] <= v));
const rows0 = rosterRows();
assert(rows0.length > 0, '武将录列出武将');
assert(app.querySelector('#roster-count')!.textContent === `共 ${rows0.length} 员`, '武将录计数与行数一致');
assert(isSorted(statVals('power'), 'desc'), '默认按综合战力降序排行');
assert(rows0[0].querySelector('.rr-rank.top1') !== null, '榜首有魁首印');
assert(rows0[0].querySelector('.rr-name b')!.textContent!.length > 0, '排行行显示武将名');
click(app.querySelector('button[data-rk="war"]'));
assert(isSorted(statVals('war'), 'desc'), '按武力降序排行');
assert(app.querySelector('button[data-rk="war"].on') !== null, '武力栏头高亮为当前排序');
click(app.querySelector('button[data-rk="war"]'));
assert(isSorted(statVals('war'), 'asc'), '再点武力栏头转为升序');
click(app.querySelector('button[data-rk="power"]'));
assert(isSorted(statVals('power'), 'desc'), '切回综合战力降序');
const rInput = app.querySelector<HTMLInputElement>('.gen-search')!;
rInput.value = '关';
rInput.dispatchEvent(new w.Event('input', { bubbles: true }));
const searchRows = rosterRows();
assert(searchRows.length > 0 && searchRows.every((r) => r.querySelector('.rr-name b')!.textContent!.includes('关')), '搜索按名字过滤');
click(searchRows[0]);
const rosterNames = app.querySelectorAll<HTMLButtonElement>('.roster-names button');
assert(rosterNames.length === searchRows.length, '详情名单保留姓名搜索结果');
click(app.querySelector('#btn-close-gen2'));
rInput.value = '';
rInput.dispatchEvent(new w.Event('input', { bubbles: true }));
click(app.querySelector('button[data-rf="free"]'));
const freeRows = rosterRows();
assert(freeRows.length > 0 && freeRows.every((r) => r.querySelector('.rr-tag.free') !== null), '在野筛选只余在野武将');
assert(freeRows.every((r) => r.getAttribute('title')?.includes('籍贯')), '在野名录标题显示出生城市');
click(app.querySelector('button[data-rf="all"]'));
click(rosterRows()[0]);
const gm2 = app.querySelector('.overlay .modal.gen-modal');
assert(gm2 !== null, '武将录点击行打开详情');
assert(!gm2!.querySelector('.gm-info')!.textContent!.includes('籍贯'), '武将详情不显示籍贯');
const radar = gm2!.querySelector('.gm-radar-svg svg');
assert(radar !== null, '详情含五维雷达图');
assert(['统率', '武力', '智力', '政治', '魅力'].every((k) => radar!.textContent!.includes(k)), '雷达图五轴齐备');
assert(radar!.querySelector('.radar-eff') !== null, '雷达图有实际值多边形');
const nextName = app.querySelector<HTMLButtonElement>('.roster-names button:nth-child(2)')!;
click(nextName);
assert(app.querySelector('.gm-name')!.textContent!.startsWith(nextName.textContent!), '点姓名原地切换武将详情');
click(app.querySelector('#btn-close-gen2'));
click(app.querySelector('button[data-rf="pending"]'));
assert(rosterRows().some((r) => r.dataset.gid === 'jiangwei'), '未登场筛选包含姜维');
click(app.querySelector('.roster-row[data-gid="jiangwei"]'));
assert(app.querySelector('.gm-loc')!.textContent!.includes('189年'), '未登场详情标注当前剧本登场年份');
assert(app.querySelector('.gm-loc')!.textContent!.includes('尚未登场'), '未登场详情不会显示在野可招募');
click(app.querySelector('#btn-close-gen2'));
click(app.querySelector('[data-intel="treasures"]'));
assert(app.querySelector('.intel-content')!.textContent!.includes('传国玉玺'), '宝物图鉴包含未出土宝物');
click(app.querySelector('[data-intel="skills"]'));
assert(app.querySelector('.intel-content')!.textContent!.includes('无双'), '技能图鉴显示技能说明');
assert(app.querySelectorAll('#skill-list .intel-entry').length === 59, '技能图鉴列出59项特技');
click(app.querySelector('[data-skill-cat="谋略反制"]'));
assert(app.querySelectorAll('#skill-list .intel-entry').length === 12, '技能分类筛选出12项谋略');

click(app.querySelector('[data-intel="army"]'));
assert(app.querySelector('.army-table') !== null && app.querySelector('details.intel-entry') !== null, '势力情报包含势力与驻将');
click(app.querySelector('[data-intel="cities"]'));
assert(app.querySelectorAll('[data-city]').length === nodeCount, '城池情报覆盖所有据点');
click(app.querySelector('[data-city="xuchang"]'));
assert(app.querySelector('button[data-tab="city"].active') !== null, '城池情报跳转经营页');
click(app.querySelector('button[data-tab="intel"]'));
click(app.querySelector('[data-intel="roster"]'));
click(app.querySelector('button[data-rf="all"]'));
const rsvg = radarSVG({
  axes: [
    { label: '统率', value: 90, base: 85 },
    { label: '武力', value: 80 },
    { label: '智力', value: 70 },
    { label: '政治', value: 60 },
    { label: '魅力', value: 50 },
  ],
});
assert(rsvg.includes('radar-base') && rsvg.includes('radar-eff'), '基础值与实际值不同时叠绘对照多边形');
assert((rsvg.match(/<tspan/g) ?? []).length === 10, '五轴标签各含名与值两行');

click(app.querySelector('button[data-tab="treasures"]'));
assert(app.querySelector('.sidebar')!.innerHTML.includes('府库'), '宝物页签渲染府库');

click(app.querySelector('button[data-tab="intel"]'));
click(app.querySelector('[data-intel="army"]'));
assert(app.querySelector('.tabbar [data-tab="army"]') === null, '侧栏不再显示独立军情入口');
assert(app.querySelector('[data-intel="army"]')!.textContent === '势力情报', '情报中心显示势力情报分类');
assert(app.querySelector('.army-table') !== null, '势力情报渲染势力表');
assert(app.querySelectorAll('.mycity-row').length >= 2, '势力情报列出我方城池');
click(app.querySelector('.intel-content .mycity-row'));
assert(app.querySelector('button[data-tab="city"].active') !== null, '势力情报点城仍可进入城池页');

click(app.querySelector('button[data-tab="deeds"]'));
assert(app.querySelector('.sidebar')!.innerHTML.includes('功业谱'), '功业页签渲染功业谱');
assert(app.querySelector('.sidebar')!.innerHTML.includes('留名堂'), '功业页签渲染留名堂');
assert(app.querySelectorAll('.award').length > 8, '功业谱列出成就');
assert(app.querySelector('.deeds-bar') !== null, '功业页签渲染威望进度条');

// 宽图下用军令台出征
click(app.querySelector('#map-wide'));
assert(app.classList.contains('wide-map'), '回到宽图出征');
click(xuchang);
click(app.querySelector('[data-command="attack"]'));
assert(app.querySelector('.hint')!.textContent!.includes('进攻模式'), '进入进攻模式');
const wancheng = findCity('宛城');
assert(wancheng.classList.contains('target'), '宛城高亮为目标');
const initial = createNewGame();
const sources = Array.from(app.querySelectorAll<SVGGElement>('.city.source')).map((el) => el.dataset.cid!);
const targets = Array.from(app.querySelectorAll<SVGGElement>('.city.target')).map((el) => el.dataset.cid!);
const validArrows = sources.reduce((n, id) => n + targets.filter((t) => initial.cities[id].neighbors.includes(t)).length, 0);
assert(app.querySelectorAll('.attack-line').length === validArrows, '出征箭头仅连接真实相邻据点');
click(wancheng);
const modal = app.querySelector('.overlay .modal');
assert(modal !== null && modal.innerHTML.includes('进攻 · 宛城'), '会攻面板打开');
assert(modal!.innerHTML.includes('势如破竹') || modal!.innerHTML.includes('战力评估'), '战力评估显示');
assert(modal!.innerHTML.includes('可将'), '会攻面板显示各城指挥上限');
assert(modal!.querySelectorAll('[data-seat]').length >= 3, '会攻面板显示三席选择器');
const firstRow = modal!.querySelector('.force-row')!;
const leaderSelect = firstRow.querySelector<HTMLSelectElement>('[data-seat="leader"]')!;
const deputySelect = firstRow.querySelector<HTMLSelectElement>('[data-seat="deputy"]')!;
const savedDeputy = deputySelect.value;
deputySelect.value = leaderSelect.value;
deputySelect.dispatchEvent(new w.Event('change', { bubbles: true }));
assert(app.querySelector<HTMLButtonElement>('#btn-go')!.disabled, '重复席位禁止发动进攻');
deputySelect.value = savedDeputy;
deputySelect.dispatchEvent(new w.Event('change', { bubbles: true }));
assert(!app.querySelector<HTMLButtonElement>('#btn-go')!.disabled, '修正编组后恢复出征');

click(app.querySelector('#btn-auto'));
click(app.querySelector('#btn-go'));
const battleFinish = await waitFor(() => app.querySelector('#battle-finish'));
assert(battleFinish !== null, '进攻后进入独立战场');
assert(app.querySelector('.battlefield') !== null, '战场展示军阵与城垣');
click(app.querySelector('[data-round="0"]'));
assert(app.querySelector('.battle-status')!.textContent!.includes('第 1 轮'), '可查看真实首轮伤亡');
click(app.querySelector('.battle-overlay'));
const reportTitle = await waitFor(() => app.querySelector('.overlay .modal h2'));
assert(reportTitle !== null, '遮罩关闭回放后战报弹窗正常出现');
console.log('    战报：', reportTitle?.textContent?.trim());
click(app.querySelector('.overlay'));
assert(app.querySelector('.overlay') === null, '遮罩关闭战报，无残留弹窗');

for (let i = 0; i < 5; i++) {
  click(app.querySelector('#btn-endturn'));
  await closeEventIfAny();
}
assert(app.querySelector('.topinfo')!.textContent!.includes('月'), '多回合运行无异常');

console.log(failed === 0 ? '\n冒烟测试全部通过 ✔' : `\n有 ${failed} 项失败 ✘`);
process.exitCode = failed === 0 ? 0 : 1;
