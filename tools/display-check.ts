import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { mountFullscreen } from '../src/ui/fullscreen';

/** 创建手机竖屏环境，弹窗方法仅模拟 DOM 状态 */
const createMobile = () => {
  const dom = new JSDOM('<details class="tac-menu" open><div></div></details>');
  const win = dom.window;
  win.innerWidth = 390;
  win.innerHeight = 844;
  win.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  win.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new win.Event('close')); };
  const menu = win.document.querySelector('div')!;
  return { dom, win, menu };
};

/** 等待按钮异步处理完成 */
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const mobile = createMobile();
mountFullscreen(mobile.menu);
const full = mobile.menu.querySelector<HTMLButtonElement>('[data-fullscreen]')!;
assert.equal(full.disabled, false);
assert.equal(full.textContent, '全屏使用方法');
full.click();
assert.ok(mobile.win.document.querySelector('dialog[open]')?.textContent?.includes('Safari'));
assert.ok(mobile.win.document.querySelector('dialog')?.textContent?.includes('导出存档'));
assert.equal(mobile.win.document.querySelector('details')!.open, false);
mobile.win.document.querySelector<HTMLButtonElement>('dialog button')!.click();
assert.equal(mobile.win.document.querySelector('dialog'), null);
full.click();
const helpDialog = mobile.win.document.querySelector<HTMLDialogElement>('dialog')!;
helpDialog.dispatchEvent(new mobile.win.MouseEvent('click', { clientX: -1, clientY: -1, bubbles: true }));
assert.equal(mobile.win.document.querySelector('dialog'), null, '遮罩关闭原生弹窗后执行 close 清理');
const landscape = mobile.menu.querySelector<HTMLButtonElement>('[data-landscape]')!;
landscape.click();
assert.ok(mobile.win.document.querySelector('dialog')?.textContent?.includes('竖排方向锁定'));
mobile.win.document.querySelector<HTMLButtonElement>('dialog button')!.click();
mobile.win.innerWidth = 844; mobile.win.innerHeight = 390;
mobile.win.dispatchEvent(new mobile.win.Event('resize'));
assert.equal(landscape.textContent, '横屏使用中');
mobile.dom.window.close();

for (const useWebkit of [false, true]) {
  const { dom, win, menu } = createMobile();
  const doc = win.document;
  let active: Element | null = null;
  let unlocks = 0;
  let shouldReject = false;
  const event = useWebkit ? 'webkitfullscreenchange' : 'fullscreenchange';
  Object.defineProperty(doc, useWebkit ? 'webkitFullscreenElement' : 'fullscreenElement', { get: () => active });
  Object.defineProperty(doc.documentElement, useWebkit ? 'webkitRequestFullscreen' : 'requestFullscreen', {
    value: async () => { active = doc.documentElement; doc.dispatchEvent(new win.Event(event)); },
  });
  Object.defineProperty(doc, useWebkit ? 'webkitExitFullscreen' : 'exitFullscreen', {
    value: async () => { active = null; doc.dispatchEvent(new win.Event(event)); },
  });
  Object.defineProperty(win.screen, 'orientation', { value: {
    lock: async (direction: string) => { assert.equal(direction, 'landscape'); if (shouldReject) throw new Error('unsupported'); },
    unlock: () => { unlocks++; },
  } });
  mountFullscreen(menu);
  const button = menu.querySelector<HTMLButtonElement>('[data-landscape]')!;
  const fullscreen = menu.querySelector<HTMLButtonElement>('[data-fullscreen]')!;
  button.click();
  assert.equal(fullscreen.disabled, true);
  await flush();
  assert.equal(button.textContent, '取消横屏锁定');
  assert.equal(fullscreen.textContent, '退出全屏');
  // 模拟系统退出全屏，应用只释放自身持有的方向锁。
  active = null; doc.dispatchEvent(new win.Event(event));
  assert.equal(unlocks, 1);
  assert.equal(button.textContent, '横屏');
  button.click(); await flush(); button.click();
  assert.equal(unlocks, 2);
  shouldReject = true;
  button.click(); await flush();
  assert.ok(doc.querySelector('dialog[open]'));
  assert.equal(button.disabled, false);
  dom.window.close();
}
console.log('display passed: mobile help, save guidance, rotation state, standard/WebKit fullscreen, direction lock/release/rejection');
