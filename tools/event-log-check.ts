import assert from 'node:assert/strict';
import { visibleEvents } from '../src/ui/tactical/event-log';

const routine = [
  '第 6 回合 · 夏侯渊队移动 3 格，余 2 移动力',
  '第 6 回合 · 夏侯渊队待命整队，气力 100',
  '第 6 回合 · 我军结束行动，敌军开始调动',
  '第 7 回合 · 我军行动开始',
  '第 7 回合 · 夏侯渊 搜索无果，再作打算。',
  '第 7 回合 · 夏侯渊 搜索无果',
];
const important = [
  '第 6 回合 · 夏侯渊队攻击敌军，伤亡 300',
  '第 6 回合 · 夏侯渊队扰乱成功，敌军下次行动移动减半、禁用战法',
  '第 6 回合 · 夏侯渊队断粮 1 个月，士气 70',
  '第 6 回合 · 刘虞 已登用，授 校尉，驻于许昌。',
];
assert.deepEqual(visibleEvents([]), []);
assert.deepEqual(visibleEvents(['第 6 旬 · 我军行动开始']), []);
assert.deepEqual(visibleEvents(routine), []);
assert.deepEqual(visibleEvents([...routine, ...important]), important);
const original = ['第 6 回合 · 夏侯渊 访得 刘虞，可登用入仕，也可稍后再请。'];
assert.deepEqual(visibleEvents(original), ['第 6 回合 · 夏侯渊 访得 刘虞']);
assert.ok(original[0].endsWith('也可稍后再请。'), '展示精简不修改原存档');
assert.deepEqual(visibleEvents(['第 6 回合 · 夏侯渊队占领许昌，兵粮归入城中']), ['第 6 回合 · 夏侯渊队占领许昌']);
assert.deepEqual(visibleEvents(['第 6 回合 · 184年2月，税粮入库、俸禄结算，驻城武将恢复内政行动，技巧值 +10']), ['第 6 回合 · 184年2月 · 月结，技巧值 +10']);
console.log('事件过滤与旧存档文案精简检查通过');
