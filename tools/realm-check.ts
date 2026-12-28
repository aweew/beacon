import assert from 'node:assert/strict';
import { TREASURES, tierOfCity } from '../src/core/data';
import { mock } from 'node:test';
import { JSDOM } from 'jsdom';
import { createTacticalGame, suggestDeployment } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { realmOverview } from '../src/ui/tactical/realm';
import { serialize, loadGame } from '../src/core/tactical/state';
import { ACTION_BEAT_MS } from '../src/ui/action-dialog';

let state = createTacticalGame(42);
const original = serialize(state);
const initial = realmOverview(state);
assert.equal(serialize(state), original, '汇总不修改战局或随机数');
assert.ok(initial.cities.every(row => row.city.owner === state.game.playerFaction));
assert.ok(initial.generals.every(row => !row.general.dead && !row.general.captive && row.general.debutYear <= state.game.year));
const xuchang = initial.cities.find(row => row.city.id === 'xuchang')!;
assert.equal(xuchang.orders, Math.min(xuchang.ready, state.realm.ap));

// 开发失败保留原战局，成功按城池扣款一次，技能收益另计
for (const action of ['commerce', 'agriculture', 'defense'] as const) {
  const sample = createTacticalGame(42);
  const c = sample.game.cities.xuchang;
  for (const g of Object.values(sample.game.generals)) g.skills = [];
  const command = { type: 'internal', cityId: c.id, action } as const;
  c[action] = 50;
  c.gold = 99;
  const poor = applyCommand(sample, command);
  assert.equal(poor.ok, false);
  assert.match(poor.message, /钱不足/);
  assert.equal(poor.state, sample);
  c.gold = 100;
  const paid = applyCommand(sample, command);
  assert.ok(paid.ok, paid.message);
  assert.equal(paid.state.game.cities[c.id].gold, 0);
  assert.ok(paid.state.game.cities[c.id][action] > 50);
  assert.equal(paid.state.realm.ap, sample.realm.ap - 1);
  assert.doesNotMatch(paid.message, /费钱/);
  c[action] = action === 'defense' ? tierOfCity(c).defenseCap : 999;
  const capped = applyCommand(sample, command);
  assert.equal(capped.ok, false);
  assert.equal(capped.state, sample);
  assert.equal(c.gold, 100);
}

const internal = applyCommand(state, { type: 'internal', cityId: 'xuchang', action: 'commerce' });
assert.ok(internal.ok); state = internal.state;
const after = realmOverview(state);
assert.equal(after.cities.find(row => row.city.id === 'xuchang')!.ready, xuchang.ready - 1, '内政后剩余待命人数下降');
assert.ok(after.generals.at(-1)!.hasActed, '已行动武将排后');
const deployment = suggestDeployment(state, 'xuchang')!;
const deployed = applyCommand(state, { type: 'deploy', cityId: 'xuchang', officers: [deployment.officer.id], weapon: deployment.weapon, troops: deployment.troops, food: Math.ceil(deployment.troops / 100) * 3, at: deployment.at });
assert.ok(deployed.ok); state = deployed.state;
const army = Object.values(state.armies)[0];
// 许昌扩充驻将后，内政及出征各消耗一人，其余驻将仍可行动。
assert.equal(realmOverview(state).cities.find(row => row.city.id === 'xuchang')!.ready, xuchang.ready - 2);
for (const g of Object.values(state.game.generals)) if (g.cityId === 'xuchang') g.acted = true;
let overview = realmOverview(state);
assert.ok(state.game.generals[army.officers[0]].acted);
assert.equal(overview.generals.find(row => row.general.id === army.officers[0])!.isReady, true, '出征将领按部队行动状态判断');
assert.equal(overview.cities.find(row => row.city.id === 'xuchang')!.status, '已行动', '驻将均行动后城池置灰');
assert.notEqual(overview.cities[0].city.id, 'xuchang', '有待命武将的城池排前');
state.realm.ap = 0;
overview = realmOverview(state);
assert.ok(overview.cities.every(row => row.orders === 0 && !row.isReady), '共享政令用尽后各城无可用政令');
assert.ok(overview.generals.find(row => row.armyId === army.id)!.isReady, '政令用尽不阻止野战部队');
assert.equal(overview.generals.find(row => !row.armyId && !row.hasActed)!.status, '政令用尽');
army.ap = false;
overview = realmOverview(state);
assert.equal(overview.generals.find(row => row.armyId === army.id)!.status, '已行动');
state.phase = 'ai'; army.ap = true;
assert.ok(realmOverview(state).generals.every(row => !row.isReady), '敌军阶段不标为可行动');
state.phase = 'player'; state.realm.ap = 5;
const emptyCity = state.game.cities.qiao;
for (const g of Object.values(state.game.generals)) if (g.cityId === emptyCity.id) g.cityId = 'luoyang';
emptyCity.owner = state.game.playerFaction;
assert.equal(realmOverview(state).cities.find(row => row.city.id === emptyCity.id)!.status, '无驻将');
const future = Object.values(state.game.generals).find(g => g.debutYear > state.game.year)!;
future.faction = state.game.playerFaction;
assert.ok(!realmOverview(state).generals.some(row => row.general.id === future.id));

const dom = new JSDOM('<main></main>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) {
  (globalThis as Record<string, unknown>)[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
mock.timers.enable({ apis: ['setTimeout'] });
const { TacticalController } = await import('../src/ui/tactical/game');
const root = document.querySelector('main')!;
const controller = new TacticalController(root);
/** 通过列表和真实军令入口点击 */
const click = (selector: string): void => { const el = root.querySelector<HTMLElement>(selector); assert.ok(el, selector); el.click(); };
assert.ok(root.querySelector('#tac-realm'));
assert.equal(root.querySelector('[data-realm-filter], .realm-count, .realm-orders, .realm-state'), null, '精简面板不再显示筛选、统计与状态文案');
assert.ok(root.querySelectorAll('#realm-city-list button').length >= 2);
assert.equal(root.querySelector<HTMLElement>('#realm-gen-panel')!.hidden, true, '默认仅显示城池');
click('[data-realm-view="generals"]');
assert.equal(root.querySelector<HTMLElement>('#realm-city-panel')!.hidden, true, '切换武将后隐藏城池');
assert.equal(root.querySelector<HTMLElement>('#realm-gen-panel')!.hidden, false);
const generalCount = root.querySelectorAll('#realm-gen-list button').length;
click('[data-realm-view="cities"]');
click('[data-realm-city="xuchang"]');
assert.equal(root.querySelector('[data-realm-city="xuchang"]')!.getAttribute('aria-pressed'), 'true');
click('[data-cat="city"]'); click('[data-internal="commerce"]');
const saved = loadGame(dom.window.localStorage)!;
const ready = realmOverview(saved).cities.find(row => row.city.id === 'xuchang')!;
assert.match(root.querySelector('[data-realm-city="xuchang"]')!.getAttribute('title')!, new RegExp(`待命 ${ready.ready}/${ready.total}`));
assert.match(root.querySelector('[data-res="ap"]')!.textContent!, new RegExp(`${saved.realm.ap}/`), '政令继续由顶栏显示');
controller['state'].realm.ap = 0;
mock.timers.tick(ACTION_BEAT_MS * 3); click('.action-result');
click('[data-realm-view="generals"]');
assert.equal(root.querySelectorAll('#realm-gen-list button').length, generalCount, '行动后仍显示全部武将');
const actedGeneral = realmOverview(saved).generals.find(row => row.hasActed)!;
const actedRow = root.querySelector(`[data-realm-gen="${actedGeneral.general.id}"]`)!;
assert.ok(actedRow.classList.contains('is-acted'), '已行动武将置灰');
assert.match(actedRow.getAttribute('aria-label')!, /已行动/, '读屏保留行动状态');
assert.doesNotMatch(actedRow.textContent!, /已行动/, '列表不显示行动标签');
assert.equal(root.querySelectorAll('#realm-gen-list .is-acted').length,
  realmOverview(saved).generals.filter(row => row.hasActed).length, '政令用尽时仅已行动武将置灰');
click('[data-ui="overview"]');
click(`[data-realm-gen="${actedGeneral.general.id}"]`);
assert.equal(root.querySelector('dialog[open]'), null, '定位驻城时不弹出详情');
assert.equal(root.querySelector('[data-realm-city="xuchang"]')!.getAttribute('aria-pressed'), 'true');
assert.ok(!root.classList.contains('is-atlas'), '从天下视野返回近景');
click('[data-ui="faction-toggle"]');
click(`.tac-side [data-gid="${actedGeneral.general.id}"]`);
assert.ok(root.querySelector('.art-general-dialog[open]'), '势力面板可查看已行动武将详情');
const profile = root.querySelector('.art-general-dialog[open]')!;
assert.equal(profile.querySelector('.art-general-treasure'), null, '未佩宝时不渲染宝物栏');
assert.doesNotMatch(profile.textContent!, /本月[已未]行动/, '详情不显示月度行动提示');
assert.doesNotMatch(profile.textContent!, /战绩|经验|兵种熟练度/, '武将详情隐藏战绩和经验');
assert.equal(profile.querySelector('.art-general-columns'), null, '详情不使用旧分栏');
for (const sel of ['.general-aptitudes', '.general-bio', '.art-general-ability', '.art-general-skills']) {
  assert.ok(profile.querySelector(sel), `详情保留 ${sel}`);
}
assert.equal(root.querySelector('[data-realm-city="xuchang"]')!.getAttribute('aria-pressed'), 'true');
click('.art-general-dialog .tac-dialog-close');
const treasure = Object.values(controller['state'].game.treasures)[0]!;
treasure.holder = { type: 'held', generalId: actedGeneral.general.id };
click(`.tac-side [data-gid="${actedGeneral.general.id}"]`);
assert.equal(root.querySelector('.art-general-treasure b')?.textContent, TREASURES[treasure.defId].name);
assert.equal(root.querySelector('.art-general-treasure p')?.textContent, TREASURES[treasure.defId].desc);
controller.destroy(); mock.timers.reset(); dom.window.close();
console.log('realm-check: 己方归属、城池余量、排序、每月行动、零政令、空城、未登场、只读、分类切换、紧凑列表、行动后置灰与详情查看通过');
