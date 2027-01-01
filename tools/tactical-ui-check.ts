import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { fmtNum } from '../src/core/format';
import { loadGame } from '../src/core/tactical/state';
import { HEX_SIZE, armyAt, distance, hexKey, hexPixel, neighbors, reachable } from '../src/core/tactical/grid';
import { enterHint, moveHint } from '../src/core/tactical/hints';
import { inAttackRange } from '../src/core/tactical/combat';
import { suggestDeployment } from '../src/core/tactical/world';
const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
const globals = globalThis as Record<string, unknown>;
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) globals[name] = (dom.window as unknown as Record<string, unknown>)[name];
const { TacticalController } = await import('../src/ui/tactical/game');
const app = dom.window.document.getElementById('app')!;
const controller = new TacticalController(app);
const click = (selector: string): void => {
  const el = app.querySelector(selector); assert.ok(el, `missing ${selector}`);
  el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
};
const esc = (): void => dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
assert.ok(app.textContent?.includes('许昌')); assert.ok(app.querySelectorAll('[data-hex]').length > 0);
assert.ok(app.querySelector('.tac-grid'), '近景未选军时也有棋盘');
assert.equal(app.querySelector('.realm-heading .fac')?.textContent, app.querySelector('.realm-heading .fac b')?.textContent);
assert.match(app.querySelector('.date-line > .fac + .date-badge')?.textContent ?? '', /^\d+年·[^·]+月$/);
// 日期与地图共用战役月份，换季无需额外操作
const calendar = controller as unknown as { state: import('../src/core/tactical/types').TacticalState; renderTopinfo(): void };
const startMonth = calendar.state.game.month;
for (const [index, season] of Array.from('冬冬春春春夏夏夏秋秋秋冬').entries()) {
  calendar.state.game.month = index + 1;
  calendar.renderTopinfo();
  assert.equal(app.dataset.season, season);
  assert.ok(app.querySelector('.date-line .date-badge')?.textContent?.endsWith(`${season}${index + 1}月`));
}
calendar.state.game.month = startMonth;
calendar.renderTopinfo();
// 一级菜单按固定顺序排列，每项军令只在对应分类出现一次
assert.deepEqual(Array.from(app.querySelectorAll('.command-tabs > button span'), label => label.textContent),
  ['武将', '政务', '搜索', '军事']);
for (const [category, actions] of Object.entries({
  personnel: ['discoveries', 'recruit', 'advisor'],
  search: ['search', 'treasure'],
  city: ['commerce', 'agriculture', 'defense', 'settle'],
  military: ['produce', 'conscript', 'train', 'reserve', 'quick-deploy', 'deploy'],
})) {
  click('#tac-cat-' + category);
  assert.equal(app.querySelector('#tac-cat-' + category)?.getAttribute('aria-expanded'), 'true');
  assert.equal(app.querySelectorAll('.tac-command-sheet:not([hidden])').length, 1);
  assert.deepEqual(Array.from(app.querySelectorAll<HTMLElement>('.tac-command-sheet:not([hidden]) button'),
    button => button.hasAttribute('data-encounter') ? 'encounter' : button.dataset.internal ?? button.dataset.ui), actions);
  if (category === 'search') {
    assert.ok(app.querySelector('#tac-group-search .search-advice + .command-group'));
    assert.ok(app.querySelector('[data-internal="search"]:enabled'));
  } else {
    assert.equal(app.querySelector('.search-advice'), null);
  }
  if (category === 'personnel') {
    // 自动推举的现任军师不可重复选择，其他武将仍可任命
    click('[data-ui="advisor"]');
    assert.ok(app.querySelector('[data-advisor="luzhi"]:disabled'));
    assert.ok(app.querySelector('[data-advisor="xiahoudun"]:enabled'));
    click('[data-ui="close-dialog"]');
  }
}
assert.equal(app.querySelector<HTMLElement>('#tac-group-city')!.hidden, true);
assert.equal(app.querySelector<HTMLElement>('#tac-group-military')!.hidden, false);
click('.command-tabs [data-cat="military"]');
assert.equal(app.querySelector<HTMLElement>('#tac-group-military')!.hidden, true, '再次点击分类收起');
click('.command-tabs [data-cat="city"]');
esc();
assert.equal(dom.window.document.activeElement?.id, 'tac-cat-city', 'Esc 归还分类焦点');
assert.ok(app.querySelector('[data-realm-city="xuchang"][aria-pressed="true"]'), '关闭菜单保留选城');
click('.command-tabs [data-cat="city"]');
click('.tac-hex[aria-label$=" 许昌"]');
assert.equal(app.querySelector<HTMLElement>('#tac-group-city')!.hidden, true, '点地图关闭二级菜单');
click('.command-tabs [data-cat="military"]');
click('[data-ui="intel-toggle"]');
assert.ok(app.classList.contains('tac-panel-open'));
assert.equal(app.querySelector<HTMLElement>('#tac-group-military')!.hidden, true);
assert.ok(app.querySelector('.tac-side .tabbar[hidden]'));
assert.ok(dom.window.document.activeElement?.matches('.intel-tabs [aria-selected="true"]'));
click('[data-ui="faction-toggle"]');
assert.ok(app.querySelector('[data-ui="intel-toggle"][aria-expanded="false"]'));
assert.ok(app.querySelector('[data-ui="faction-toggle"][aria-expanded="true"]'));
assert.equal(app.querySelector('.intel-tabs'), null);
assert.deepEqual(Array.from(app.querySelectorAll('.tabbar:not([hidden]) [data-tab]'), b => b.textContent), ['城池', '武将', '宝物', '功业']);
for (const tab of ['gens', 'treasures', 'deeds', 'city']) {
  click(`[data-tab="${tab}"]`);
  assert.ok(app.querySelector(`.tabbar [data-tab="${tab}"].active`));
}
assert.equal(app.querySelector('.tac-side input[type="search"]'), null);
assert.match(app.querySelector('.tac-side .tac-arsenal')!.textContent!, /兵装仓库/);
assert.doesNotMatch(app.querySelector('.tac-side')!.textContent, /邻城/);
esc();
assert.equal(dom.window.document.activeElement?.getAttribute('data-ui'), 'faction-toggle');
click('[data-ui="faction-toggle"]');
click('[data-ui="intel-toggle"]');
assert.ok(app.querySelector('[data-ui="faction-toggle"][aria-expanded="false"]'));
esc();
assert.ok(!app.classList.contains('tac-panel-open'));
assert.equal(dom.window.document.activeElement?.getAttribute('data-ui'), 'intel-toggle');
click('#tac-functions > summary');
assert.ok(app.querySelector<HTMLDetailsElement>('#tac-functions')!.open);
assert.equal(app.querySelector('[data-ui="tab-gens"]'), null, '名册已由情报中心提供');
assert.equal(app.querySelector('[data-ui="tab-treasures"]'), null, '宝物已由情报中心提供');
assert.ok(app.querySelector('[data-ui="resources"]'));
assert.equal(app.querySelector('[data-ui="tab-deeds"]'), null);
assert.ok(app.querySelector('[data-ui="tech"]'));
click('[data-ui="intel-toggle"]');
assert.ok(app.classList.contains('tac-panel-open'), '情报入口展开详情');
assert.ok(app.querySelector('.intel-tabs [data-intel="roster"]'));
assert.ok(app.querySelector('.intel-tabs [data-intel="treasures"]'));
assert.ok(app.querySelector('.intel-city-entry'));
assert.equal(app.querySelector('.intel-city-tools'), null);
click('[data-intel="skills"]');
assert.ok(app.querySelector('.skill-entry'));
assert.equal(app.querySelector('[data-skill-cat]'), null);
click('[data-intel="roster"]');
assert.equal(app.querySelector('.roster-toolbar'), null);
assert.doesNotMatch(app.querySelector('.roster-thead')!.textContent!, /#|武将|共\s*\d+\s*员/);
assert.equal(app.querySelectorAll('.roster-thead [data-rk]').length, 6);
const rosterToggle = '#tac-top-more [data-ui="roster-all"]';
assert.equal(app.querySelector(rosterToggle)!.getAttribute('aria-pressed'), 'false');
assert.equal(app.querySelector('.roster-row .rr-tag:not(.cap)'), null);
const defaultRosterSize = app.querySelectorAll('.roster-row').length;
assert.ok(defaultRosterSize > 0);
click('#tac-top-more > summary');
click(rosterToggle);
assert.equal(app.querySelector(rosterToggle)!.getAttribute('aria-pressed'), 'true');
click('[data-ui="intel-toggle"]');
assert.ok(app.querySelector('.roster-row .rr-tag.free'));
assert.ok(app.querySelector('.roster-row .rr-tag:not(.free, .cap)'));
click('[data-rk="war"]');
click('.roster-row:nth-child(2)');
const names = app.querySelectorAll<HTMLButtonElement>('.roster-names button');
assert.deepEqual(Array.from(names, b => b.dataset.rosterId),
  Array.from(app.querySelectorAll<HTMLElement>('.roster-row'), row => row.dataset.gid), '详情名单沿用全员排序');
assert.equal(names[1].getAttribute('aria-pressed'), 'true');
const findName = app.querySelector<HTMLInputElement>('.roster-find input')!;
findName.value = names[0].textContent!;
findName.dispatchEvent(new dom.window.Event('input'));
assert.equal(names[0].hidden, false);
assert.equal(names[1].hidden, true);
findName.value = '';
findName.dispatchEvent(new dom.window.Event('input'));
click('.roster-names button:first-child');
assert.equal(names[0].getAttribute('aria-pressed'), 'true');
assert.equal(names[1].getAttribute('aria-pressed'), 'false');
assert.ok(app.querySelector('.art-general-dialog h1')!.textContent!.startsWith(names[0].textContent!));
click('.art-general-dialog .tac-dialog-close');
click('#tac-top-more > summary');
click(rosterToggle);
click('[data-ui="intel-toggle"]');
assert.equal(app.querySelectorAll('.roster-row').length, defaultRosterSize);
assert.equal(app.querySelector('.roster-row .rr-tag:not(.cap)'), null);
click('[data-intel="cities"]');
esc();
click('#tac-functions > summary');
assert.ok(app.querySelector<HTMLDetailsElement>('#tac-functions')!.open);
click('#tac-top-more > summary');
assert.ok(!app.querySelector<HTMLDetailsElement>('#tac-functions')!.open, '功能与设置互斥');
const settings = app.querySelector<HTMLDetailsElement>('#tac-top-more')!;
for (const name of ['sound', 'map-debug']) {
  const selector = `#tac-top-more [data-ui="${name}"]`;
  const toggle = app.querySelector(selector)!;
  const initial = toggle.getAttribute('aria-pressed');
  click(selector);
  assert.ok(settings.open, '切换设置后保留菜单');
  assert.notEqual(toggle.getAttribute('aria-pressed'), initial);
  click(selector);
  assert.equal(toggle.getAttribute('aria-pressed'), initial);
}
click('#tac-top-more [data-ui="rail-close"]');
assert.ok(!settings.open);
assert.equal(dom.window.document.activeElement, settings.querySelector('summary'));
click('#tac-top-more > summary');
esc();
assert.ok(!settings.open);
click('[data-ui="new"]');
click('.tac-confirm-dialog .tac-dialog-actions [data-ui="close-dialog"]');
assert.equal(app.querySelector('.tac-dialog[open]'), null, '取消新战役应直接返回地图');
click('[data-ui="resources"]');
assert.equal(app.querySelectorAll('.realm-res dd').length, 7);
click('.tac-resources-dialog [data-ui="tech"]');
assert.ok(app.querySelector('.tech-dialog[open] .tac-dialog-header h1')?.textContent?.includes('科技树'));
click('.tac-dialog-header .tac-dialog-close');
click('#tac-cat-military');
click('#tac-group-military [data-ui="deploy"]');
assert.match(app.querySelector('option[value="ram"]')!.textContent!, /库存 1台/);
assert.match(app.querySelector('option[value="catapult"]')!.textContent!, /库存 1台/);
click('[data-ui="close-dialog"]');
const pricingState = (controller as unknown as { state: import('../src/core/tactical/types').TacticalState }).state;
const originalTechs = [...pricingState.realm.techs];
const originalMa = pricingState.game.generals.machao;
pricingState.game.generals.machao = { ...pricingState.game.generals.caoren, id: 'machao', name: '马超', rank: 'duwei', skills: [] };
pricingState.realm.techs = ['qiangnu', 'jinglian', 'pili'];
click('[data-ui="deploy"]');
assert.ok(!app.querySelector('.tac-deploy-dialog')!.textContent!.includes('主将率领 S 级对应兵种时'));
const leaderSelect = app.querySelector<HTMLSelectElement>('select[name=leader]')!;
const weaponSelect = app.querySelector<HTMLSelectElement>('select[name=weapon]')!;
weaponSelect.value = 'horse';
weaponSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
leaderSelect.value = 'machao';
leaderSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
assert.match(app.querySelector('[data-deployment-cap]')!.textContent!, /6000（S \+20%）/);
const foodDays = app.querySelector<HTMLElement>('[data-food-days]')!;
const troops = app.querySelector<HTMLInputElement>('input[name=troops]')!;
const food = app.querySelector<HTMLInputElement>('input[name=food]')!;
troops.value = '1000';
food.value = '60';
food.dispatchEvent(new dom.window.Event('input'));
assert.equal(foodDays.textContent, '预计可支撑 138 天', '骑兵月耗 13，按整天向下取整');
troops.value = '2000';
troops.dispatchEvent(new dom.window.Event('input'));
assert.equal(foodDays.textContent, '预计可支撑 69 天');
assert.equal(troops.type, 'range');
assert.equal(app.querySelector('[data-deployment-troops]')!.textContent, '2,000');
assert.equal(troops.getAttribute('aria-valuetext'), '2000 人');
food.value = '';
food.dispatchEvent(new dom.window.Event('input'));
assert.equal(foodDays.textContent, '预计可支撑 — 天');
food.value = '60';
food.dispatchEvent(new dom.window.Event('input'));
const deputySelect = app.querySelector<HTMLSelectElement>('select[name=deputy]')!;
leaderSelect.value = 'caoren';
deputySelect.value = 'machao';
deputySelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
assert.match(app.querySelector('[data-deployment-cap]')!.textContent!, /7200（S \+20%）/);
deputySelect.value = '';
deputySelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
assert.match(app.querySelector('[data-deployment-cap]')!.textContent!, /编队上限 6000/);
leaderSelect.value = 'machao';
weaponSelect.value = 'spear';
weaponSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
assert.match(app.querySelector('[data-deployment-cap]')!.textContent!, /编队上限 5000/);
assert.equal(foodDays.textContent, '预计可支撑 90 天', '切换枪兵后按月耗 20 计算');
pricingState.realm.techs.push('zhuanyun');
pricingState.game.generals.machao.skills = ['jieliang'];
leaderSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
assert.equal(foodDays.textContent, '预计可支撑 112 天', '转运与节粮叠加后月耗向上取整为 16');
assert.match(app.querySelector('option[value="ram"]')!.textContent!, /库存 1台/, '霹雳车不改变出征库存');
assert.match(app.querySelector('option[value="catapult"]')!.textContent!, /库存 1台/, '投石车出征无需再次付费');
// 兵源不足时禁用滑块；恢复兵源后允许出征，并收拢超出上限的人数。
const deploymentCity = pricingState.game.cities.xuchang;
const originalGarrison = deploymentCity.garrison;
deploymentCity.garrison = 999;
weaponSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
assert.equal(troops.disabled, true);
assert.equal(troops.value, '0');
assert.equal(app.querySelector<HTMLButtonElement>('#tac-deploy-form [type=submit]')!.disabled, true);
assert.equal(foodDays.textContent, '预计可支撑 — 天');
deploymentCity.garrison = 1501;
weaponSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
assert.equal(troops.disabled, false);
assert.equal(troops.value, '1000');
assert.equal(troops.max, '1501');
assert.equal(app.querySelector<HTMLButtonElement>('#tac-deploy-form [type=submit]')!.disabled, false);
troops.value = '1501';
troops.dispatchEvent(new dom.window.Event('input'));
assert.equal(app.querySelector('[data-deployment-troops]')!.textContent, '1,501');
deploymentCity.garrison = 1000;
weaponSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
assert.equal(troops.value, '1000');
assert.equal(troops.disabled, false);
deploymentCity.garrison = originalGarrison;
click('[data-ui="close-dialog"]');
pricingState.realm.techs = originalTechs;
pricingState.game.generals.machao = originalMa;
click('[data-ui="deploy"]');
const deployDialog = app.querySelector<HTMLDialogElement>('.tac-dialog')!;
deployDialog.getBoundingClientRect = () => ({ x: 20, y: 20, left: 20, top: 20, right: 500, bottom: 500, width: 480, height: 480, toJSON() {} });
const beforeDismiss = JSON.stringify(loadGame(dom.window.localStorage));
let cancelCount = 0;
deployDialog.addEventListener('cancel', () => { cancelCount++; });
click('.tac-dialog h1');
deployDialog.dispatchEvent(new dom.window.MouseEvent('click', { clientX: 30, clientY: 30, bubbles: true }));
assert.ok(deployDialog.open, '点击弹窗内容与内部留白保持打开');
deployDialog.querySelector('h1')!.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true }));
deployDialog.dispatchEvent(new dom.window.MouseEvent('click', { clientX: 1, clientY: 1, bubbles: true }));
assert.ok(deployDialog.open, '从弹窗内部拖到遮罩不关闭');
for (let i = 0; i < 2; i++) {
  deployDialog.dispatchEvent(new dom.window.MouseEvent('pointerdown', { clientX: 1, clientY: 1, bubbles: true }));
  deployDialog.dispatchEvent(new dom.window.MouseEvent('click', { clientX: 1, clientY: 1, bubbles: true }));
  assert.equal(deployDialog.open, false, '出征表单点击外部关闭');
  assert.equal(JSON.stringify(loadGame(dom.window.localStorage)), beforeDismiss, '关闭表单不提交出征');
  assert.equal(cancelCount, i + 1, '重复打开不重复绑定取消处理');
  click('[data-ui="deploy"]');
}
const form = app.querySelector<HTMLFormElement>('form')!;
assert.equal(dom.window.document.activeElement, deployDialog.querySelector('h1'), '弹窗初始焦点落在标题，关闭按钮不自动选中');
click('[aria-label="选择副将"]');
const picker = deployDialog.querySelector<HTMLElement>('.deployment-picker')!;
assert.ok(form.hidden && !picker.hidden, '候选列表独立呈现');
assert.ok(picker.querySelector('button[disabled]')?.textContent?.includes('已占其他席位'), '主将不能重复选为副将');
const search = picker.querySelector<HTMLInputElement>('input')!;
search.value = '不存在的武将';
search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
assert.ok(picker.textContent?.includes('没有匹配选项'), '搜索空结果有提示');
search.value = '曹仁';
search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
click('.deployment-options button');
assert.equal((form.elements.namedItem('deputy') as HTMLSelectElement).value, 'caoren', '点选后写回真实编成');
assert.ok(!form.hidden && picker.hidden, '点选后返回编成');
click('[aria-label="选择副将"]');
click('.deployment-options button');
assert.equal((form.elements.namedItem('deputy') as HTMLSelectElement).value, '', '可取消副将配置');
(form.elements.namedItem('troops') as HTMLInputElement).value = '1000';
(form.elements.namedItem('food') as HTMLInputElement).value = '60';
form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
let saved = loadGame(dom.window.localStorage)!;
assert.ok(saved); let army = Object.values(saved.armies)[0]; assert.ok(army);
click('[data-realm-view="generals"]');
click('[data-ui="overview"]');
click(`[data-realm-gen="${army.officers[0]}"]`);
assert.ok(app.querySelector(`[data-select-army="${army.id}"].active`), '定位出征武将所属部队');
assert.ok(!app.classList.contains('is-atlas') && !app.querySelector('dialog[open]'));
click('[data-realm-view="armies"]');
assert.equal(app.querySelector<HTMLElement>('#realm-army-panel')!.hidden, false);
click(`#realm-army-list [data-select-army="${army.id}"]`);
assert.ok(app.querySelector('#realm-army-list .active'), '部队列表可定位并指挥出征队伍');
click('[data-realm-view="cities"]');
assert.ok(app.querySelector(`[data-army="${army.id}"] .tac-army-selection`), '选中部队以军牌角标定位');
assert.equal(app.querySelector('.tac-fx-pulse'), null, '出征后脚下无扩散圆圈');
assert.equal(app.querySelector('.tac-act'), null, '出征直接进入指挥，不播放三步进度条');
// 出征后直接进入指挥态：不再选模式，绿格、棋子状态、待命/设施同时就位
assert.equal(app.querySelector('[data-ui="army-detail"]'), null, '选中部队不显示详情入口');
assert.equal(app.querySelector('.tac-deck .command-army'), null, '底栏不再重复显示部队信息');
assert.ok(app.querySelector('[data-ui="wait"]'), '部队操作菜单提供待命');
assert.ok(!app.querySelector('[data-ui="more-toggle"]'));
assert.equal(app.querySelectorAll('.tac-army-menu [data-fac]').length, 4);
for (const button of app.querySelectorAll('.tac-army-menu button')) {
  assert.ok(button.querySelector('svg.ui-icon[aria-hidden="true"]') && button.textContent?.trim(), '部队指令同时显示图标和名称');
}
assert.ok(app.querySelector('.tac-cost'), '指挥态直接铺出绿格与移动消耗数字');
assert.ok(app.querySelector('.tac-army-menu:not([hidden]) [data-ui="wait"]'), '选中未移动部队立即在地图显示军令');
assert.ok(app.querySelector('.tac-army-menu [data-ui="auto-army"]'), '委任与军令一起放在地图浮层');
assert.equal(app.querySelector('.tac-deck [data-ui="wait"], .tac-deck [data-ui="auto-army"], .tac-deck [data-ui="next"]'), null, '部队操作不留在底栏');
// 攻击悬停只预览射程，包含空格；移开或切换军令即恢复
const attackButton = app.querySelector('.tac-army-menu [data-ui="attack"]')!;
const rangeRevision = saved.revision;
attackButton.dispatchEvent(new dom.window.MouseEvent('pointerover', { bubbles: true }));
assert.ok(app.querySelector('.tac-map.is-attack-range'));
const expectedRange = Object.values(saved.tiles).filter(tile => inAttackRange(saved, army, tile)).map(hexKey).sort();
assert.ok(expectedRange.length > 0, '无敌军时仍有攻击范围');
assert.deepEqual([...app.querySelectorAll<SVGElement>('.tac-attack-range')].map(el => el.dataset.rangeHex).sort(), expectedRange);
assert.equal(loadGame(dom.window.localStorage)!.revision, rangeRevision, '悬停不提交行动');
attackButton.dispatchEvent(new dom.window.MouseEvent('pointerout', { bubbles: true, relatedTarget: app.querySelector('[data-ui="wait"]') }));
assert.equal(app.querySelector('.tac-attack-range, .tac-map.is-attack-range'), null, '移开攻击恢复移动范围');
attackButton.dispatchEvent(new dom.window.FocusEvent('focusin', { bubbles: true }));
assert.ok(app.querySelector('.tac-attack-range'), '键盘聚焦也显示射程');
attackButton.dispatchEvent(new dom.window.FocusEvent('focusout', { bubbles: true }));
assert.equal(app.querySelector('.tac-attack-range'), null);
assert.ok(app.querySelector(`[data-army="${army.id}"] .tac-army-token`), '出城后地图显示紧凑部队棋子');
assert.equal(app.querySelector('[data-ui="deselect"]'), null);
click(`[data-army="${army.id}"] .tac-army-token`);
assert.equal(app.querySelector('.tac-army-dialog[open]'), null, '重复点未行动的己军保持指挥');
assert.ok(app.querySelector('[data-ui="wait"]'));
const token = app.querySelector<SVGRectElement>(`[data-army="${army.id}"] .tac-army-token`)!;
/** 重新定位军令执行后重绘的行动印 */
const seal = () => app.querySelector(`[data-army="${army.id}"] .tac-army-action-seal`);
assert.equal(seal()?.textContent?.trim(), '未');
assert.equal(seal()?.querySelector('rect')?.getAttribute('fill'), '#197044');
assert.equal(token.parentElement?.querySelector('.tac-army-portrait .portrait-svg')?.getAttribute('aria-label'), `${saved.game.generals[army.officers[0]].name}像`);
assert.equal(token.parentElement?.getAttribute('font-weight'), '400');
assert.equal(token.parentElement?.querySelector('.tac-army-troops')?.textContent, String(army.troops));
assert.equal(token.parentElement?.querySelector('.tac-army-energy')?.getAttribute('aria-valuenow'), String(army.energy));
const tokenWidth = Number(token.getAttribute('width')) + Number(token.getAttribute('stroke-width'));
const tokenHeight = Number(token.getAttribute('height')) + Number(token.getAttribute('stroke-width'));
const armyPoint = hexPixel(army);
for (const neighbor of neighbors(army)) {
  const point = hexPixel(neighbor);
  assert.ok(Math.abs(point.x - armyPoint.x) > tokenWidth || Math.abs(point.y - armyPoint.y) > tokenHeight, '含选中描边的棋子与六个相邻格棋子均不重叠');
}
const selectedGrid = app.querySelector('.tac-grid')?.getAttribute('stroke-opacity');
assert.ok(selectedGrid);
esc();
assert.equal(app.querySelector('.tac-grid')?.getAttribute('stroke-opacity'), selectedGrid, '取消选军不改变同一缩放下的棋盘');
assert.ok(app.querySelector(`[data-army="${army.id}"] .tac-army-token`), '退出指挥后武将仍在地图');
assert.equal(app.querySelector('.tac-deck')?.textContent?.replace(/\s/g, ''), '返回己城结束回合');
assert.ok(loadGame(dom.window.localStorage)!.armies[army.id].ap, '退出指挥保留本队行动机会');
// 默认开局没有野外敌军，临时将已出征队伍作为敌方情报样本
const liveState = (controller as unknown as { state: typeof saved }).state;
const enemy = liveState.armies[army.id];
const originalFaction = enemy.faction;
const originalEnergy = enemy.energy;
const originalTroops = enemy.troops;
enemy.faction = Object.keys(saved.game.factions).find(id => id !== saved.game.playerFaction)!;
enemy.energy = 25;
enemy.troops = 4321;
click('[data-ui="zoom-in"]');
assert.equal(seal(), null, '敌军不显示行动印');
const enemyToken = app.querySelector(`[data-army="${army.id}"]`)!;
assert.equal(enemyToken.querySelector('.tac-army-troops')?.textContent, '4321');
assert.equal(enemyToken.querySelector('.tac-army-energy rect:last-child')?.getAttribute('width'), '8');
enemy.energy = originalEnergy;
enemy.troops = originalTroops;
click('[data-ui="zoom-out"]');
click(`[data-hex="${hexKey(enemy)}"]`);
assert.ok(app.querySelector('.tac-army-dialog[open]'), '浏览态点敌军直接弹出详情');
assert.ok(app.querySelector('.tac-army-dialog')?.textContent?.includes('敌方'));
assert.ok(!app.querySelector('.tac-deck .command-city'), '敌军资料不出现在底栏');
assert.ok(!app.textContent?.includes('先点自己的部队，再点它'), '移除敌军教学提示');
enemy.faction = originalFaction;
click('[data-ui="close-dialog"]');
esc();
// 浏览态点城进入经营；点空地不丢选择（Esc 或右键退出指挥）
click(`[data-hex="${hexKey(saved.cityHex.xuchang)}"]`);
assert.ok(app.querySelector('.tac-deck.has-city-nav .command-tabs'), '选中城池后显示军令分类');
assert.equal(app.querySelector('.art-city.selected .city-garrison')?.textContent, fmtNum(saved.game.cities.xuchang.garrison), '选中城池题签显示驻军');
assert.equal(app.querySelector('.tac-deck .command-city'), null, '左下角不重复显示己方城名');
assert.ok(app.querySelector('.command-tabs [data-cat].active') === null, '城池四类军令默认无一展开');
assert.ok(
  [...app.querySelectorAll<HTMLElement>('.command-group')].every(g => g.hidden),
  '默认不展开城市/搜索等任何内政军令分组',
);
const emptyKey = [...app.querySelectorAll('[data-hex].tac-hex')].map(el => el.getAttribute('data-hex')!).find(k => {
  const [q, r] = k.split(',').map(Number);
  const t = saved.tiles[k];
  return t && !t.cityId && !armyAt(saved, { q, r });
})!;
click(`[data-hex="${emptyKey}"]`);
assert.ok(app.querySelector('[data-realm-city="xuchang"][aria-pressed="true"]'), '浏览态点空地不丢城池选择');
click('[data-ui="intel-toggle"]');
click('[data-intel="army"]');
assert.equal(app.querySelector('.tabbar [data-tab="army"]'), null, '独立军情入口已收进情报中心');
assert.equal(app.querySelector('[data-intel="army"]')?.textContent, '势力情报');
assert.ok(app.querySelector('.intel-content .army-table'), '势力情报保留天下势力表');
assert.ok(app.querySelector('.intel-content details.intel-entry'), '势力情报保留军师与驻将名册');
assert.ok(app.querySelector(`.intel-content [data-select-army="${army.id}"]`), '势力情报列出我军部队');
click('[data-intel="cities"]');
assert.equal(app.querySelector('.intel-content [data-select-army]'), null, '切换情报分类后不残留部队列表');
click('[data-intel="army"]');
click('.intel-content .mycity-row[data-cid="xuchang"]');
assert.ok(app.querySelector('[data-realm-city="xuchang"][aria-pressed="true"]'), '势力情报仍可选择己方城池');
click(`[data-select-army="${army.id}"]`);
assert.ok(app.querySelector(`[data-army="${army.id}"] .tac-army-selection`), '选中部队后地图显示部队选中标记');
// 金圈与入驻判定一致：相邻己城可入驻时标金圈
const xuchangKey = hexKey(saved.cityHex.xuchang);
assert.equal(!!app.querySelector('.tac-gold'), enterHint(saved, saved.armies[army.id], saved.cityHex.xuchang).ok, '金圈与入驻判定一致');
// 点城不再抢走部队：能进城进确认，进不去说明原因，部队仍在指挥态
click(`[data-hex="${xuchangKey}"]`);
assert.ok(app.querySelector(`[data-army="${army.id}"] .tac-army-selection`), '点己城不抢走部队');
const farCity = Object.values(saved.game.cities).find(c => {
  const el = app.querySelector(`[data-hex="${hexKey(saved.cityHex[c.id])}"]`);
  return el && c.id !== 'xuchang' && distance(saved.armies[army.id], saved.cityHex[c.id]) >= 2;
});
assert.ok(farCity, '视野内找得到另一座城');
click(`[data-hex="${hexKey(saved.cityHex[farCity!.id])}"]`);
assert.ok(app.querySelector('.tac-cmd-card')?.textContent?.includes('还差'), '打不到的城说明先走到城边');
assert.ok(app.querySelector(`[data-army="${army.id}"] .tac-army-selection`), '点远城后部队仍选中');
assert.ok(!app.querySelector('.tac-deck .command-preview'), '点非法目标不生成军令');
// 指挥态点空地不退出：走不到的格子只说明原因，不生成军令、不丢选择
const badHex = [...app.querySelectorAll('[data-hex].tac-hex')].map(el => el.getAttribute('data-hex')!).map(k => {
  const [q, r] = k.split(',').map(Number); return { q, r };
}).find(h => {
  const t = saved.tiles[hexKey(h)];
  return t && !t.cityId && !armyAt(saved, h) && hexKey(h) !== hexKey(saved.armies[army.id]) && !moveHint(saved, saved.armies[army.id], h).ok;
});
assert.ok(badHex, '视野内找得到走不到的地格');
click(`[data-hex="${hexKey(badHex!)}"]`);
assert.ok(app.querySelector('.tac-cmd-card')?.textContent, '走不到的地格在目标旁说明原因');
assert.ok(!app.querySelector('.tac-deck .command-preview'), '非法移动不生成军令');
assert.ok(app.querySelector(`[data-army="${army.id}"] .tac-army-selection`), '非法点击后部队仍选中');

const destination = [...reachable(saved, saved.armies[army.id])].find(([key, reach]) => reach.path.length && !armyAt(saved, saved.tiles[key]))!;
assert.ok(destination);
// 悬停预览：未点击即显示路线
app.querySelector(`[data-hex="${destination[0]}"].tac-hex`)!.dispatchEvent(new dom.window.MouseEvent('pointerover', { bubbles: true }));
assert.ok(app.querySelector('.tac-hover-route'), '悬停可达格显示路线预览');
assert.equal(app.querySelector('.tac-hover-target')?.getAttribute('stroke'), null);
assert.ok(app.querySelector('.tac-hover-route')?.hasAttribute('stroke-dasharray'));
// 预选时棋子直接落位，移动本身不弹确认卡，不提前修改战局
const targetHex = `[data-hex="${destination[0]}"]`;
const atTarget = `${targetHex} [data-army="${army.id}"] .tac-army-token`;
click(targetHex);
assert.ok(app.querySelector(atTarget));
assert.ok(!app.querySelector('.tac-cmd-card')?.hasAttribute('hidden'));
assert.ok(app.querySelector('.tac-army-menu [data-ui="wait"]'));
assert.equal(app.querySelector('.tac-army-menu [data-ui="army-detail"]'), null, '移动后菜单不包含详情');
const marchAttack = app.querySelector('.tac-army-menu [data-ui="attack"]')!;
marchAttack.dispatchEvent(new dom.window.MouseEvent('pointerover', { bubbles: true }));
const movedArmy = { ...army, ...saved.tiles[destination[0]] };
assert.deepEqual([...app.querySelectorAll<SVGElement>('.tac-attack-range')].map(el => el.dataset.rangeHex).sort(),
  Object.values(saved.tiles).filter(tile => inAttackRange(saved, movedArmy, tile)).map(hexKey).sort(), '移动预选按新落点展示射程');
marchAttack.dispatchEvent(new dom.window.MouseEvent('pointerout', { bubbles: true }));

assert.equal(app.querySelector('.tac-deck [data-ui="wait"], .tac-deck [data-more], .tac-deck [data-ui="undo-march"]'), null);
assert.ok(!app.querySelector('.command-preview, [data-ui="confirm"]'));
assert.ok(app.querySelector('.tac-march-route')?.hasAttribute('stroke-dasharray'));
assert.ok(Number(app.querySelector('.tac-march-route')?.getAttribute('stroke-width')) < 2);
assert.ok(app.querySelector('[data-ui="attack"]') && app.querySelector('[data-ui="wait"]'));
assert.equal(hexKey(loadGame(dom.window.localStorage)!.armies[army.id]), hexKey(army));
assert.equal(hexKey(liveState.armies[army.id]), hexKey(army));
app.querySelector('.tac-map')!.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
assert.ok(!app.querySelector(atTarget));
click(targetHex);
esc();
assert.ok(!app.querySelector(atTarget));
click(targetHex);
click(atTarget);
assert.equal(app.querySelector('.tac-army-dialog[open], [data-ui="deselect"]'), null);
assert.ok(app.querySelector('[data-ui="attack"]') && app.querySelector('[data-ui="wait"]'));
assert.equal(app.querySelector('[data-ui="undo-march"]')?.textContent, '撤销移动');
click('[data-ui="undo-march"]');
assert.ok(!app.querySelector(atTarget));
assert.ok(app.querySelector('.tac-army-menu:not([hidden])'), '撤销移动后军令回到部队原位');
// 落点旁放置敌方军营，攻击从新位置发起。取消攻击不回滚已完成的行军。
const adjacentSite = neighbors(saved.tiles[destination[0]]).find(h => distance(h, army) > 1 && !liveState.tiles[hexKey(h)].cityId)!;
liveState.facilities['march-test'] = { ...adjacentSite, id: 'march-test', faction: Object.keys(saved.game.factions).find(id => id !== army.faction)!, kind: 'camp', hp: 100, progress: 1, food: 0 };
click(targetHex);
assert.ok(app.querySelector('[data-ui="attack"].ready'));
click('[data-ui="attack"]');
assert.match(app.querySelector('.tac-cmd-card')!.textContent!, /普攻 军营/);
assert.match(app.querySelector('.tac-cmd-card')!.textContent!, /普通攻击/);
assert.doesNotMatch(app.querySelector('.tac-cmd-card')!.textContent!, /出兵/);
assert.ok(!app.querySelector('.tac-cmd-card [data-ui="cancel"]'));
assert.ok(app.querySelector('.tac-cmd-card [data-ui="surround"]:disabled'));
assert.equal(app.querySelector('.tac-deck .command-preview'), null);
click(`[data-hex="${hexKey(army)}"]`);
assert.ok(!app.querySelector('.command-preview, .tac-march-route'));
saved = loadGame(dom.window.localStorage)!;
assert.equal(hexKey(saved.armies[army.id]), destination[0]);
assert.equal(saved.armies[army.id].mp, army.mp - destination[1].cost);
assert.equal(saved.armies[army.id].ap, true, '单纯移动不消耗本月行动');
assert.equal(seal()?.textContent?.trim(), '未');
assert.ok(app.querySelector(atTarget));
assert.ok(!app.querySelector('.tac-march-route, [data-ui="undo-march"]'));
delete (controller as unknown as { state: typeof saved }).state.facilities['march-test'];
// 建造默认收起，支持展开、Esc 收起和重新选择；补给保持直接可选
assert.ok(!app.querySelector('[data-more="fire"]'));
click('[data-more="transfer"]');
assert.ok(app.querySelector('[data-more="transfer"][aria-pressed="true"]'));
assert.equal(app.querySelector<HTMLElement>('#tac-build-options')!.hidden, true);
click('[data-ui="build-menu"]');
assert.equal(app.querySelector<HTMLElement>('#tac-build-options')!.hidden, false);
esc();
assert.equal(app.querySelector<HTMLElement>('#tac-build-options')!.hidden, true);
click('[data-ui="build-menu"]');
click('[data-fac="tower"]');
assert.ok(app.querySelector('[data-fac="tower"][aria-pressed="true"]'));
assert.match(app.querySelector('#tac-hint')!.textContent!, /箭楼 · 400金/);
const buildingState = (controller as unknown as { state: typeof saved }).state;
const buildingTechs = [...buildingState.realm.techs];
buildingState.realm.techs = ['chihou', 'bingfa', 'yingzhai'];
click('[data-fac="camp"]');
assert.match(app.querySelector<HTMLButtonElement>('[data-fac="tower"]')!.title, /240金/, '营寨后的箭楼显示开工总价');
assert.match(app.querySelector<HTMLButtonElement>('[data-fac="barrier"]')!.title, /60金/);
assert.match(app.querySelector<HTMLButtonElement>('[data-fac="camp"]')!.title, /180金/);
assert.match(app.querySelector<HTMLButtonElement>('[data-fac="depot"]')!.title, /180金/);
buildingState.realm.techs = buildingTechs;
click('[data-fac="camp"]');
assert.ok(!app.querySelector('.tac-army-menu [aria-pressed="true"]'), '再点同一设施取消选址');
click('[data-ui="attack"]');
assert.match(app.querySelector('.tac-command-error[open]')!.textContent!, /暂无可攻击目标/);
click('.tac-command-error .tac-primary');
// 移动力耗尽仍可攻击，换目标和取消都不应提交军令
const unit = buildingState.armies[army.id];
const originalMp = unit.mp;
unit.mp = 0;
const nearby = neighbors(unit).filter(h => !buildingState.tiles[hexKey(h)].cityId).slice(0, 2);
nearby.forEach((h, i) => {
  const id = 'test-' + i;
  buildingState.facilities[id] = { ...h, id, faction: Object.keys(buildingState.game.factions).find(id => id !== unit.faction)!, kind: i ? 'tower' : 'camp', hp: 100, progress: 1, food: 0 };
});
const targetRevision = buildingState.revision;
click('[data-ui="attack"]');
assert.ok(app.querySelector('.tac-attack-dialog[open]'));
assert.equal(app.querySelectorAll('[data-attack-target]').length, 2);
assert.equal((controller as unknown as { selection: { pending: unknown } }).selection.pending, null, '多个目标不能默认选中第一项');
assert.match(app.querySelector('.tac-attack-dialog')!.textContent!, /军营/);
assert.match(app.querySelector('.tac-attack-dialog')!.textContent!, /箭楼/);
click(`[data-attack-target="${hexKey(nearby[1])}"]`);
assert.match(app.querySelector('.tac-cmd-card')!.textContent!, /普攻 箭楼/);
click('.tac-cmd-card [data-ui="attack"]');
assert.ok(app.querySelector('.tac-attack-dialog[open]'));
click(`[data-attack-target="${hexKey(nearby[0])}"]`);
assert.match(app.querySelector('.tac-cmd-card')!.textContent!, /普攻 军营/);
click('.tac-cmd-card [data-ui="attack"]');
click('.tac-attack-dialog footer [data-ui="close-dialog"]');
assert.equal((controller as unknown as { selection: { pending: unknown } }).selection.pending, null, '取消换目标后不残留旧攻击');
assert.equal(buildingState.revision, targetRevision, '选择和取消不提交军令');
delete buildingState.facilities['test-1'];
click('[data-ui="attack"]');
assert.ok(!app.querySelector('.tac-attack-dialog[open]'), '单目标直接预览');
assert.match(app.querySelector('.tac-cmd-card')!.textContent!, /普攻 军营/);
esc();
assert.ok(unit.ap && buildingState.facilities['test-0'].hp === 100);
delete buildingState.facilities['test-0'];
delete buildingState.facilities['test-1'];
unit.mp = originalMp;
// 真实军令只在副本上结算，检查演出首帧、受击、取消和全灭。
{
  const { applyCommand } = await import('../src/core/tactical/commands');
  const { cloneState } = await import('../src/core/tactical/state');
  const { playStrike, strikeDuration } = await import('../src/ui/tactical/strike');
  const prior = cloneState(buildingState, true);
  const enemy = Object.values(prior.game.generals).find(g => g.faction && g.faction !== unit.faction)!;
  const attacker = prior.armies[unit.id];
  attacker.weapon = 'spear';
  attacker.energy = 100;
  prior.armies.enemy = { ...attacker, ...nearby[0], id: 'enemy', officers: [enemy.id], faction: enemy.faction!, troops: 4200, counter: true };
  const host = dom.window.document.createElement('div');
  dom.window.document.body.appendChild(host);
  for (const action of ['attack', 'tactic', 'attack'] as const) {
    const command = { type: 'army', armyId: unit.id, action, at: nearby[0] } as const;
    const result = applyCommand(prior, command);
    assert.ok(result.ok, result.message);
    const remaining = result.state.armies.enemy?.troops ?? 0;
    host.innerHTML = '<svg><g class="tac-army" data-army="enemy"><text class="tac-army-troops"></text></g></svg>';
    const svg = host.querySelector('svg')!;
    const token = svg.querySelector('g')!;
    const cancel = playStrike(host, svg, prior, result.state, command, remaining ? new Map() : new Map([['enemy', token]]))!;
    assert.equal(token.textContent, String(prior.armies.enemy.troops));
    assert.equal(svg.querySelector('.strike-loss')?.textContent, '−' + (prior.armies.enemy.troops - remaining));
    assert.equal(strikeDuration(prior, result.state, command), !remaining ? 1500 : action === 'tactic' ? 1200 : 800);
    assert.equal(!!svg.querySelector('.strike-seal'), !remaining);
    assert.equal(!!host.querySelector('.strike-banner'), action === 'tactic');
    if (action === 'tactic') {
      assert.equal(host.querySelector('.strike-banner b')?.textContent, '直刺推击');
      prior.armies.enemy.troops = 1;
    } else if (remaining) assert.match(svg.textContent!, /反击/);
    cancel();
    assert.equal(token.textContent, String(remaining));
    assert.ok(!host.querySelector('.strike, .strike-banner'));
    if (!remaining) assert.ok(!token.isConnected);
  }
  host.remove();
}
// 继续移动后点待命，一次点击完成移动和整队，自动退出指挥
const onward = [...reachable(buildingState, unit)].find(([key, reach]) => reach.path.length && !armyAt(buildingState, buildingState.tiles[key]))!;
click(`[data-hex="${onward[0]}"]`);
assert.ok(app.querySelector('.tac-march-route'));
click('[data-ui="wait"]');
assert.equal(app.querySelector('.tac-act, .tac-fx, .tac-army-selection'), null, '待命立即清除选中态，不播放读条或地图特效');
const afterMarch = loadGame(dom.window.localStorage)!;
assert.equal(hexKey(afterMarch.armies[army.id]), onward[0]);
assert.equal(afterMarch.revision, buildingState.revision + 2);
assert.equal(afterMarch.armies[army.id].ap, false);
assert.equal(app.querySelector('.tac-deck .command-preview'), null);
assert.equal(app.querySelector('[data-ui="deselect"]'), null);
assert.ok(app.querySelector('.tac-deck [data-ui="goto"]'), '待命后直接回到浏览态');
assert.equal(seal()?.textContent?.trim(), '完');
assert.equal(seal()?.querySelector('rect')?.getAttribute('fill'), '#646968');
assert.ok(app.querySelector('[data-ui="next"]') === null, '底栏不再放「下一队」按钮');
assert.ok(app.querySelector('.tac-deck > .endturn'), '结束本月朱印是底栏直接子元素');
// 已行动己军点地图或列表都直接查看详情，不显示操作菜单
click(`[data-army="${army.id}"] .tac-army-token`);
assert.ok(app.querySelector('.tac-army-dialog[open]'), '已行动部队点击直接显示详情');
assert.equal(app.querySelector('.tac-army-menu:not([hidden])'), null);
assert.equal(app.querySelector('.tac-deck .command-army'), null);
click('[data-ui="close-dialog"]');
click('[data-realm-view="armies"]');
click(`#realm-army-list [data-select-army="${army.id}"]`);
assert.ok(app.querySelector('.tac-army-dialog[open]'), '已行动部队列表点击直接显示详情');
click('[data-ui="close-dialog"]');
// 手动存档槽互不覆盖，读取恢复回合与军令
click('[data-ui="save"]'); click('[data-slot="1"]');
assert.ok(loadGame(dom.window.localStorage, '1'));
controller.destroy();
const restored = new TacticalController(app);
click('[data-ui="intel-toggle"]');
click('[data-intel="army"]');
assert.ok(app.textContent?.includes('我军部队'), '势力情报保留我军部队一览');
assert.ok(app.querySelector('.tabbar [data-tab="city"]'), '右栏保留城池页签');
assert.equal(loadGame(dom.window.localStorage)!.armies[army.id].ap, false);
assert.equal(seal()?.textContent?.trim(), '完');
assert.equal(seal()?.querySelector('rect')?.getAttribute('fill'), '#646968');
// 快速出征：默认选中许昌，点开军事分类后一键按核心建议出征
const preQuick = loadGame(dom.window.localStorage)!;
const preCount = Object.keys(preQuick.armies).length;
const sug = suggestDeployment(preQuick, 'xuchang');
assert.ok(sug, '首队出征后许昌仍有可出征武将');
click('.command-tabs [data-cat="military"]');
assert.ok(app.querySelector('.command-tabs [data-cat="military"]').classList.contains('active'), '点击军事页签后展开该分类');
assert.equal(app.querySelector<HTMLElement>('.command-group[data-cat="military"]')!.hidden, false, '军事分组显示');
const quickBtn = app.querySelector<HTMLButtonElement>('[data-ui="quick-deploy"]')!;
assert.ok(!quickBtn.disabled, '存在建议时快速出征可点击');
click('[data-ui="quick-deploy"]');
const postQuick = loadGame(dom.window.localStorage)!;
assert.equal(Object.keys(postQuick.armies).length, preCount + 1, '快速出征一键出一队');
const quickArmy = postQuick.armies[`army-${postQuick.nextId - 1}`];
assert.ok(quickArmy?.officers[0] === sug!.officer.id && quickArmy?.troops === sug!.troops, '快速出征使用建议武将与兵力');
assert.ok(app.querySelector('.tac-army-menu:not([hidden])'), '快速出征后立即在部队旁显示军令');
// 多支待行动部队也不显示下一队按钮，保留 Tab 快捷切换
const restoredState = (restored as unknown as { state: typeof postQuick }).state;
restoredState.armies[army.id].ap = true;
click(`[data-army="${quickArmy.id}"] .tac-army-token`);
assert.equal(app.querySelector('.tac-army-menu [data-ui="next"]'), null);
assert.equal(app.querySelector('.tac-deck [data-ui="next"]'), null);
app.querySelector('.tac-map')!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
assert.ok(app.querySelector(`[data-army="${army.id}"] .tac-army-selection`), 'Tab 切换选中部队');
assert.ok(app.querySelector('.tac-army-menu:not([hidden]) [data-ui="wait"]'), '切换部队后继续就近显示军令');
restoredState.armies[army.id].ap = false;
click(`[data-army="${quickArmy.id}"] .tac-army-token`);
// 不同屏幕比例下，天下视野必须包含整张地图
const svg = app.querySelector<SVGSVGElement>('.tac-map')!;
// jsdom 无原生触摸设备；捕获 API 另由真机验证。
svg.setPointerCapture = () => {};
svg.hasPointerCapture = () => false;
// 触摸序列在持久 SVG 上选格；拖动、取消、双指缩放不得生成军令。
svg.getBoundingClientRect = () => ({ width: 390, height: 400, x: 0, y: 0, top: 0, left: 0, right: 390, bottom: 400, toJSON: () => ({}) });
click('[data-ui="focus"]');
const touchDestination = [...reachable(postQuick, quickArmy)].find(([key, reach]) => reach.path.length && !armyAt(postQuick, postQuick.tiles[key]))!;
const point = hexPixel(postQuick.tiles[touchDestination[0]]);
const [vx, vy, vw, vh] = svg.getAttribute('viewBox')!.split(' ').map(Number);
const tx = (point.x - vx) / vw * 390, ty = (point.y - vy) / vh * 400;
/** 发送带身份信息的触摸指针事件 */
const pointer = (type: string, x: number, y: number, id = 1): void => {
  const event = new dom.window.MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: 'touch' } });
  svg.dispatchEvent(event);
};
pointer('pointerdown', tx, ty); pointer('pointerup', tx, ty);
assert.ok(app.querySelector(`[data-hex="${touchDestination[0]}"] [data-army="${quickArmy.id}"]`), '触摸预选落点');
assert.ok(app.querySelector('.tac-march-route'));
assert.ok(!app.querySelector('.command-preview'));
const touchMenu = app.querySelector<HTMLElement>('.tac-army-menu')!;
assert.ok(touchMenu && !touchMenu.hidden, '触摸移动后就近显示军令');
// 结束回合的提醒不提交预览移动，取消后仍可撤销
click('[data-ui="end"]');
assert.ok(app.querySelector('.tac-end-turn-dialog[open]'));
assert.equal(loadGame(dom.window.localStorage)!.phase, 'player');
assert.equal(hexKey(loadGame(dom.window.localStorage)!.armies[quickArmy.id]), hexKey(quickArmy));
click('.tac-end-turn-dialog .tac-dialog-actions [data-ui="close-dialog"]');
assert.ok(app.querySelector('.tac-march-route'), '继续指挥保留预选路径');
assert.equal(Number.parseFloat(touchMenu.style.left), Math.round(Math.max(8, Math.min(tx + 12, 390 - 232 - 80))), '浮层以触点定位并避开右侧功能栏');
assert.ok(Number.parseFloat(touchMenu.style.top) >= 8, '浮层不越过地图上缘');
click(`[data-hex="${touchDestination[0]}"]`);
assert.equal(hexKey(loadGame(dom.window.localStorage)!.armies[quickArmy.id]), hexKey(quickArmy), '合成 click 不重复执行触摸军令');
click('[data-ui="undo-march"]');
pointer('pointerdown', tx, ty); pointer('pointermove', tx + 40, ty); pointer('pointerup', tx + 40, ty);
assert.ok(!app.querySelector('.command-preview, .tac-march-route'), '拖动不生成军令');
pointer('pointerdown', tx, ty); pointer('pointercancel', tx, ty);
assert.ok(!app.querySelector('.command-preview, .tac-march-route'), '取消手势不生成军令');
pointer('pointerdown', 100, 100); pointer('pointerdown', 200, 100, 2);
pointer('pointermove', 240, 100, 2); pointer('pointerup', 240, 100, 2);
pointer('pointermove', 120, 100); pointer('pointerup', 120, 100);
assert.ok(!app.querySelector('.command-preview, .tac-march-route'), '双指缩放及剩余单指平移不生成军令');
assert.equal(app.querySelector('[data-ui="panel-toggle"]'), null);
assert.ok(!app.classList.contains('tac-panel-open'));
for (const [width, height] of [[956, 440], [667, 375], [1156, 740], [390, 400], [592, 280]]) {
  svg.getBoundingClientRect = () => ({ width, height, x: 0, y: 0, top: 0, left: 0, right: width, bottom: height, toJSON: () => ({}) });
  click('[data-ui="overview"]');
  const [x, y, w, h] = svg.getAttribute('viewBox')!.split(' ').map(Number);
  assert.ok(x <= -32 && y <= -32, '天下视野包含西北边界');
  assert.ok(x + w >= (saved.width - .5) * Math.sqrt(3) * HEX_SIZE + 32, '天下视野包含东界');
  assert.ok(y + h >= (saved.height - 1) * 1.5 * HEX_SIZE + 32, '天下视野包含南界');
}
// 敌军行动期间只提示阶段，结束后显示当月结算
const hadFeedback = !!app.querySelector('.tac-feedback');
click('[data-ui="end"]');
const readyCount = Object.values(loadGame(dom.window.localStorage)!.armies).filter(a => a.faction === postQuick.game.playerFaction && a.ap).length;
assert.ok(readyCount > 0);
assert.match(app.querySelector('.tac-end-turn-dialog')!.textContent!, new RegExp(`尚有 ${readyCount} 支部队`));
assert.equal(loadGame(dom.window.localStorage)!.phase, 'player', '首次点击不能进入敌军回合');
click('.tac-end-turn-dialog .tac-dialog-close');
assert.equal(app.querySelector('.tac-end-turn-dialog[open]'), null, '关闭提示取消结束回合');
click('[data-ui="end"]');
click('[data-end-turn-confirm]');
assert.equal(app.querySelector('.tac-end-turn-dialog[open]'), null);
const turnDeadline = Date.now() + 10000;
do {
  assert.equal(app.querySelector('.date-badge')!.textContent, '敌军行动中');
  assert.equal(app.querySelector('.tac-feedback')?.textContent, hadFeedback ? '敌军行动中' : undefined);
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.ok(Date.now() < turnDeadline, '敌军行动应正常结束');
} while (app.querySelector<HTMLButtonElement>('[data-ui="end"]')!.disabled);
assert.equal(loadGame(dom.window.localStorage)!.phase, 'player');
const summary = app.querySelector('.tac-feedback')!.textContent!;
assert.ok(loadGame(dom.window.localStorage)!.messages.some(line => /184年2月 · 月结，技巧值 \+\d+$/.test(line)));
assert.match(summary, /^(184年2月 · 月结，技巧值 \+\d+|.+传闻：.+来访，停留3个月，可派将拜访。)$/);
assert.ok(loadGame(dom.window.localStorage)!.messages.some(line => line.endsWith(summary)));
restored.destroy();
// 无己方部队、己方全部行动完毕时，敌方未行动部队不应触发提醒
for (const hasActedArmy of [false, true]) {
  dom.window.localStorage.clear();
  const direct = new TacticalController(app);
  const internals = direct as unknown as { state: import('../src/core/tactical/types').TacticalState; paused: boolean };
  internals.paused = true;
  internals.state.armies = Object.fromEntries(Object.entries(internals.state.armies).filter(([, a]) => a.faction !== internals.state.game.playerFaction));
  if (hasActedArmy) internals.state.armies[quickArmy.id] = { ...quickArmy, ap: false };
  click('[data-ui="end"]');
  assert.equal(app.querySelector('.tac-end-turn-dialog[open]'), null);
  assert.equal(internals.state.phase, 'ai', '无待行动己军时直接结束回合');
  direct.destroy();
}
dom.window.close();
console.log('tactical UI passed: 指挥态三层标记 → 点城不丢部队 → 非法点击只说明 → 虚线预选/撤回/衔接攻击 → 落点军令浮层 → 待命 → 存档读取 → 快速出征 → 触摸手势');
