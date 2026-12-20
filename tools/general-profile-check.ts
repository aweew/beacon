import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createNewGame } from '../src/core/engine';
import { aptitudesOf, courtesyNameOf } from '../src/core/general-profile';
import { aptitudeHTML, courtesyNameHTML } from '../src/ui/general-profile';

const game = createNewGame(42);
const guanyu = game.generals.guanyu;
const before = JSON.stringify(game);
assert.equal(courtesyNameOf(guanyu), '云长');
assert.equal(courtesyNameOf({ id: 'xusheng' }), '文向');
for (const [id, name] of Object.entries({
  xiahuiyuan: '妙才', caoxiu: '文烈', luzhi: '子干', huangfusong: '义真', zhujun: '公伟',
  tianfeng: '元皓', zhoutai: '幼平', jiangwan: '公琰', xiahoushang: '伯仁', caiyan: '文姬',
})) {
  assert.ok(game.generals[id], `表字必须匹配真实武将 ID：${id}`);
  assert.equal(courtesyNameOf(game.generals[id]), name);
  assert.equal(new JSDOM(courtesyNameHTML(game.generals[id])).window.document.body.textContent, `字 ${name}`);
}
for (const id of ['unknown', 'toString', '__proto__', 'dianwei', 'diaochan']) {
  assert.equal(courtesyNameOf({ id }), '');
  assert.equal(courtesyNameHTML({ ...guanyu, id }), '', '资料缺失不渲染表字占位');
}
assert.equal(aptitudesOf(guanyu).spear, 'S');
assert.equal(aptitudesOf({ id: 'unknown', lead: 79, war: 79 }).spear, 'C');
assert.equal(aptitudesOf({ id: 'unknown', lead: 80, war: 0 }).spear, 'B');
assert.equal(aptitudesOf({ id: 'unknown', lead: 0, war: 80 }).horse, 'B');
assert.deepEqual(aptitudesOf({ ...guanyu, faction: null }), aptitudesOf(guanyu));
for (const g of Object.values(game.generals)) {
  const doc = new JSDOM(aptitudeHTML(g) + courtesyNameHTML(g)).window.document;
  assert.equal(doc.querySelectorAll('.aptitude-chip').length, 6);
  assert.equal(doc.querySelectorAll('.aptitude-chip svg[aria-hidden="true"]').length, 6);
  assert.ok([...doc.querySelectorAll('.aptitude-chip b')].every(el => /^[SABC]$/.test(el.textContent!)));
  assert.equal(doc.querySelectorAll('.general-courtesy').length, courtesyNameOf(g) ? 1 : 0);
}
assert.equal(JSON.stringify(game), before, '资料展示不得修改游戏状态或旧档数据');
const recorded = Object.values(game.generals).filter(g => courtesyNameOf(g)).length;
console.log(`general profile passed: ${recorded}/${Object.keys(game.generals).length} 人表字、缺失隐藏、全员六类适性、基础档边界、展示不修改状态`);
