import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createTacticalGame } from '../src/core/tactical/world';
import { captureHighlights, collectHighlights, showHighlights } from '../src/ui/highlights';

const dom = new JSDOM('<button id="origin">搜索</button><main></main>', { url: 'http://localhost/' });
for (const name of ['window', 'document', 'HTMLElement', 'localStorage']) {
  (globalThis as Record<string, unknown>)[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
const s = createTacticalGame().game;
const before = captureHighlights(s);
assert.deepEqual(collectHighlights(before, s), [], '无成果不播放');
const general = Object.values(s.generals).find(g => !g.faction && !g.dead)!;
general.faction = s.playerFaction;
general.captive = true;
assert.deepEqual(collectHighlights(before, s), [], '俘获不能误报为招募');
general.captive = false;
const city = Object.values(s.cities).find(c => c.owner !== s.playerFaction)!;
city.owner = s.playerFaction;
const treasure = Object.values(s.treasures).find(t => t.holder.type === 'hidden')!;
treasure.holder = { type: 'stash', factionId: s.playerFaction };
const items = collectHighlights(before, s);
assert.deepEqual(items.map(i => i.kind), ['city', 'general', 'treasure']);
assert.ok(items[1].stats.includes(`武 ${general.war}`));
const after = captureHighlights(s);
assert.deepEqual(collectHighlights(after, s), [], '重绘、读档不重放已有成果');
const root = document.querySelector('main')!;
const origin = document.querySelector<HTMLButtonElement>('#origin')!;
origin.focus();
showHighlights(root, items);
assert.equal(root.querySelectorAll('dialog').length, 1);
showHighlights(root, items);
assert.equal(root.querySelectorAll('dialog').length, 1, '重复调用不叠层');
assert.ok(root.textContent?.includes(city.name));
root.querySelector<HTMLButtonElement>('.hl-next')!.click();
assert.ok(root.textContent?.includes(general.name));
root.querySelector('dialog')!.dispatchEvent(new dom.window.Event('cancel', { cancelable: true }));
assert.equal(root.children.length, 0, 'Esc 结束整组演出');
assert.equal(document.activeElement, origin, '关闭恢复焦点');
assert.deepEqual(captureHighlights(s), after, '揭晓不修改归属');
showHighlights(root, items.slice(2));
root.querySelector<HTMLButtonElement>('.hl-next')!.click();
assert.equal(root.children.length, 0, '末项确认关闭');
const dismissed = showHighlights(root, items);
root.querySelector('dialog')!.dispatchEvent(new dom.window.MouseEvent('click', { clientX: -1, clientY: -1, bubbles: true }));
await dismissed;
assert.equal(root.children.length, 0, '遮罩关闭整组演出并完成等待');
assert.equal(document.activeElement, origin, '遮罩关闭恢复焦点');
assert.deepEqual(captureHighlights(s), after, '遮罩关闭不修改成果归属');
console.log('highlights-check: 成果识别、俘虏边界、去重、关闭、焦点与只读验证通过');

const { sfx } = await import('../src/ui/audio');
const voices: { starts: number; stops: number }[] = [];
const audioParam = () => ({ setValueAtTime() {}, exponentialRampToValueAtTime() {} });
class MockAudioContext {
  state = 'running';
  currentTime = 0;
  destination = {};
  createOscillator() {
    const voice = { starts: 0, stops: 0 };
    voices.push(voice);
    return { frequency: audioParam(), connect() {}, disconnect() {}, start() { voice.starts++; }, stop() { voice.stops++; } };
  }
  createGain() { return { gain: audioParam(), connect() {}, disconnect() {} }; }
}
Object.defineProperty(dom.window, 'AudioContext', { value: MockAudioContext });
sfx.celebrate('city');
assert.ok(voices.length > 10 && voices.every(v => v.starts === 1), '庆功乐排程主旋律、低音与鼓点');
sfx.toggleMute();
assert.ok(voices.every(v => v.stops === 2), '静音立即停止全部排程音符');
const count = voices.length;
sfx.celebrate('general');
assert.equal(voices.length, count, '静音时不创建音源');
sfx.toggleMute();
sfx.celebrate('treasure');
sfx.stopCelebration();
assert.ok(voices.every(v => v.stops === 2), '跳过停止所有活动音源');
console.log('highlights-check: 音符排程、静音与跳过清理通过（模拟音频接口）');
