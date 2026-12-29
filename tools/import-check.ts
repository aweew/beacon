import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createTacticalGame } from '../src/core/tactical/world';
import { loadGame, saveGame, serialize } from '../src/core/tactical/state';

const dom = new JSDOM('<main></main>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) {
  (globalThis as Record<string, unknown>)[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
const { TacticalController } = await import('../src/ui/tactical/game');
const root = document.querySelector('main')!;
const controller = new TacticalController(root);
const input = root.querySelector<HTMLInputElement>('#tac-import')!;
const game = createTacticalGame(42);
game.game.year = 200;
const newer = serialize(game);
game.game.year = 190;
const older = serialize(game);

/** 从真实文件选择事件进入，读取完成时机由用例控制 */
const selectFile = (text: Promise<string>): void => {
  Object.defineProperty(input, 'files', { configurable: true, value: [{ size: 100, text: () => text }] });
  input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
};
/** 等待文件 Promise 的处理链完成 */
const flush = async (): Promise<void> => { await Promise.resolve(); await Promise.resolve(); };

let resolveOld!: (value: string) => void;
selectFile(new Promise(resolve => { resolveOld = resolve; }));
selectFile(Promise.resolve(newer));
await flush();
assert.match(root.querySelector('.tac-dialog')!.textContent!, /200年/);
resolveOld(older);
await flush();
assert.match(root.querySelector('.tac-dialog')!.textContent!, /200年/, '慢旧文件不能替换新文件的确认内容');
root.querySelector<HTMLButtonElement>('#tac-import-confirm')!.click();
assert.equal(loadGame(dom.window.localStorage)!.game.year, 200, '确认只导入最新选择');

let rejectOld!: (reason: Error) => void;
selectFile(new Promise((_, reject) => { rejectOld = reject; }));
selectFile(Promise.resolve(newer));
await flush();
const beforeError = root.innerHTML;
rejectOld(new Error('过期读取失败'));
await flush();
assert.equal(root.innerHTML, beforeError, '旧请求失败不得改写当前界面');

const staleConfirm = root.querySelector<HTMLButtonElement>('#tac-import-confirm')!;
selectFile(Promise.resolve('invalid json'));
await flush();
assert.equal(root.querySelector('.tac-dialog[open] #tac-import-confirm'), null, '新选择使旧确认弹窗失效');
assert.match(root.querySelector('#tac-hint')!.textContent!, /导入失败/, '当前文件错误仍正常提示');
const savedBefore = dom.window.localStorage.getItem('fhzl_tactical_v1_auto');
staleConfirm.click();
assert.equal(dom.window.localStorage.getItem('fhzl_tactical_v1_auto'), savedBefore, '旧确认按钮不得提交');

const invalidProgress = JSON.parse(newer);
invalidProgress.game.stats.recruits = '1';
selectFile(Promise.resolve(JSON.stringify(invalidProgress)));
await flush();
assert.match(root.querySelector('#tac-hint')!.textContent!, /导入失败.*统计/);
assert.equal(root.querySelector('.tac-dialog[open] #tac-import-confirm'), null);
assert.equal(dom.window.localStorage.getItem('fhzl_tactical_v1_auto'), savedBefore, '非法战绩导入失败不能覆盖当前档');

const invalidTreasure = JSON.parse(newer);
invalidTreasure.game.treasures[Object.keys(invalidTreasure.game.treasures)[0]] = null;
selectFile(Promise.resolve(JSON.stringify(invalidTreasure)));
await flush();
assert.match(root.querySelector('#tac-hint')!.textContent!, /导入失败.*宝物/);
assert.equal(root.querySelector('.tac-dialog[open] #tac-import-confirm'), null);
assert.equal(dom.window.localStorage.getItem('fhzl_tactical_v1_auto'), savedBefore, '损坏宝物导入不能覆盖当前档');

for (const scenario of ['heroes', 'classic'] as const) {
  const imported = createTacticalGame(42, scenario);
  selectFile(Promise.resolve(serialize(imported)));
  await flush();
  root.querySelector<HTMLButtonElement>('#tac-import-confirm')!.click();
  const links = [...root.querySelectorAll<HTMLAnchorElement>('.top-menu a')];
  assert.ok(links.every(link => !link.href.includes('mode=classic')), '设置中不再提供旧地图入口');
  assert.equal(root.querySelector('[data-scenario-switch]'), null);
  root.querySelector<HTMLButtonElement>('[data-ui="new"]')!.click();
  assert.equal(root.querySelector<HTMLInputElement>('input[name=scenario]:checked')?.value, 'heroes', '导入后新战役也默认英雄集结');
  root.querySelector<HTMLInputElement>(`input[name=scenario][value="${scenario}"]`)!.click();
  root.querySelector<HTMLButtonElement>('#tac-new-confirm')!.click();
  assert.equal(loadGame(dom.window.localStorage)!.game.scenario, scenario, '新战役使用手动选择的剧本');
}
saveGame(createTacticalGame(42, 'heroes'), dom.window.localStorage, '1');
root.querySelector<HTMLButtonElement>('[data-ui="load"]')!.click();
root.querySelector<HTMLButtonElement>('[data-slot="1"]')!.click();
root.querySelector<HTMLButtonElement>('[data-ui="new"]')!.click();
root.querySelector<HTMLButtonElement>('#tac-new-confirm')!.click();
assert.equal(loadGame(dom.window.localStorage)!.game.scenario, 'heroes', '新战役也继承手动读档剧本');

for (const replacement of ['new', 'load'] as const) for (const outcome of ['success', 'error'] as const) {
  let finish!: () => void;
  selectFile(new Promise((resolve, reject) => {
    finish = () => outcome === 'success' ? resolve(older) : reject(new Error('旧战局读取失败'));
  }));
  root.querySelector<HTMLButtonElement>(`[data-ui="${replacement}"]`)!.click();
  root.querySelector<HTMLButtonElement>(replacement === 'new' ? '#tac-new-confirm' : '[data-slot="1"]')!.click();
  const beforeCompletion = root.innerHTML;
  const savedReplacement = dom.window.localStorage.getItem('fhzl_tactical_v1_auto');
  finish();
  await flush();
  assert.equal(root.innerHTML, beforeCompletion, `${replacement}完成后旧导入${outcome}不能干扰新战局`);
  assert.equal(dom.window.localStorage.getItem('fhzl_tactical_v1_auto'), savedReplacement);
}

let finishAfterFailedLoad!: (value: string) => void;
selectFile(new Promise(resolve => { finishAfterFailedLoad = resolve; }));
root.querySelector<HTMLButtonElement>('[data-ui="load"]')!.click();
root.querySelector<HTMLButtonElement>('[data-slot="3"]')!.click();
assert.match(root.querySelector('.tac-dialog .tac-form-error')!.textContent!, /为空/);
finishAfterFailedLoad(newer);
await flush();
assert.match(root.querySelector('.tac-dialog')!.textContent!, /200年/, '失败的读档没有替换战局，应保留当前导入');

let resolveDisposed!: (value: string) => void;
selectFile(new Promise(resolve => { resolveDisposed = resolve; }));
controller.destroy();
const beforeDestroy = root.innerHTML;
resolveDisposed(older);
await flush();
assert.equal(root.innerHTML, beforeDestroy, '销毁后读取完成不得重新打开弹窗');
selectFile(Promise.resolve(older));
await flush();
assert.equal(root.innerHTML, beforeDestroy, '销毁时移除文件选择监听');

for (const requested of ['classic', 'heroes'] as const) for (const stored of ['classic', 'heroes'] as const) {
  const saved = createTacticalGame(42, stored);
  saved.game.year = 207;
  saved.game.cities.xuchang.gold = 12345;
  saveGame(saved, dom.window.localStorage);
  const rawBeforeMount = dom.window.localStorage.getItem('fhzl_tactical_v1_auto');
  const resumed = new TacticalController(root, requested);
  assert.equal(root.textContent!.includes('207年'), requested === stored, '同剧本自动恢复，跨剧本不能串档');
  assert.equal(dom.window.localStorage.getItem('fhzl_tactical_v1_auto'), rawBeforeMount, '挂载不会覆盖已有自动档');
  root.querySelector<HTMLButtonElement>('[data-ui="save"]')!.click();
  root.querySelector<HTMLButtonElement>('[data-slot="2"]')!.click();
  const manual = loadGame(dom.window.localStorage, '2')!;
  assert.equal(manual.game.scenario, requested);
  if (requested === stored) {
    assert.equal(manual.game.year, 207);
    assert.equal(manual.game.cities.xuchang.gold, 12345, '刷新后的实际战局保留城市资源');
  }
  resumed.destroy();
}

dom.window.localStorage.setItem('fhzl_tactical_v1_auto', '{broken');
const recovered = new TacticalController(root, 'heroes');
assert.match(root.querySelector('#tac-hint')!.textContent!, /未读取自动档/);
assert.equal(dom.window.localStorage.getItem('fhzl_tactical_v1_auto'), '{broken', '损坏档提示后保留原始内容');
recovered.destroy();
dom.window.close();
console.log('import-check: 异步导入、剧本切换、自动恢复与隔离、损坏档保护及销毁清理通过');
