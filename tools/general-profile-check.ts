import assert from 'node:assert/strict';
import { SPECIAL_CHARACTERS } from '../src/core/special-characters';
import { JSDOM } from 'jsdom';
import { createNewGame } from '../src/core/engine';
import { aptitudesOf, courtesyNameOf } from '../src/core/general-profile';
import { BIRTH_YEARS } from '../src/core/general-births';
import { GENERAL_BIOS, bioOf } from '../src/core/general-bios';
import { aptitudeHTML, bioHTML, courtesyNameHTML, generalTitleHTML } from '../src/ui/general-profile';

const game = createNewGame(42, 'heroes');
const classic = createNewGame(42);
// 历史生年是独立资料，玩法登场可早于历史出生，不据此改写生年
for (const [id, year] of Object.entries(BIRTH_YEARS)) {
  const general = classic.generals[id];
  assert.ok((general || Object.hasOwn(SPECIAL_CHARACTERS, id)) && year && Number.isInteger(year) && year > 0, id);
}
assert.match(bioHTML(classic.generals.caocao, classic), /155年生 · 29岁/);
assert.match(bioHTML(classic.generals.zhugeliang, classic), /181年生<\/small>/);
assert.match(bioHTML(classic.generals.jiangwei, classic), /202年生<\/small>/);
assert.match(bioHTML(game.generals.machao, game), /176年生<\/small>/);
assert.match(bioHTML(game.generals.diaochan, game), /生年不详/);
const guanyu = game.generals.guanyu;
const before = JSON.stringify(game);
assert.equal(courtesyNameOf(guanyu), '云长');
assert.equal(new JSDOM(generalTitleHTML(guanyu)).window.document.body.textContent, '关羽（云长）');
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
  assert.equal(new JSDOM(generalTitleHTML({ ...guanyu, id })).window.document.body.textContent, guanyu.name);
}
assert.equal(aptitudesOf(guanyu).spear, 'S');
assert.equal(aptitudesOf({ id: 'unknown', lead: 79, war: 79 }).spear, 'C');
assert.equal(aptitudesOf({ id: 'unknown', lead: 80, war: 0 }).spear, 'B');
assert.equal(aptitudesOf({ id: 'unknown', lead: 0, war: 80 }).horse, 'B');
assert.deepEqual(aptitudesOf({ ...guanyu, faction: null }), aptitudesOf(guanyu));
assert.equal(bioOf({ id: 'chuafeiyan' }), bioOf(game.generals.zhangyan));
assert.equal(bioOf({ id: 'zhuji' }), bioOf(game.generals.shiji));
assert.match(bioOf(guanyu), /斩颜良/);
assert.match(bioOf(game.generals['zhugeliang']), /隆中对/);
assert.ok(!Object.values(GENERAL_BIOS).some(b => /演义|游戏|正史|虚构|适性/.test(b)), '生平只叙述人物事迹，不标注来源或实力档位');
for (const id of ['unknown', 'toString', '__proto__']) assert.equal(bioOf({ id }), '', '未收录生平返回空串');
for (const g of Object.values(game.generals)) {
  const bio = bioOf(g);
  assert.ok(bio.length >= 10, `生平过短或缺失：${g.id}`);
  assert.ok(Object.hasOwn(GENERAL_BIOS, g.id), `生平必须按真实武将 ID 收录：${g.id}`);
  const doc = new JSDOM(aptitudeHTML(g) + courtesyNameHTML(g) + bioHTML(g)).window.document;
  assert.equal(doc.querySelectorAll('.aptitude-chip').length, 6);
  assert.equal(doc.querySelectorAll('.aptitude-chip svg[aria-hidden="true"]').length, 6);
  assert.ok([...doc.querySelectorAll('.aptitude-chip b')].every(el => /^[SABC]$/.test(el.textContent!)));
  assert.equal(doc.querySelectorAll('.general-courtesy').length, courtesyNameOf(g) ? 1 : 0);
  assert.equal(doc.querySelectorAll('.general-bio').length, 1, `每名武将展示一段生平：${g.id}`);
  assert.equal(doc.querySelector('.general-bio p')?.textContent, bio, '生平文本原样呈现且经转义');
  assert.ok(!doc.body.innerHTML.includes('<script'), '生平不得注入脚本');
}
assert.ok(Object.keys(GENERAL_BIOS).every(id => Object.hasOwn(game.generals, id) || Object.hasOwn(SPECIAL_CHARACTERS, id)), '生平表只包含普通武将和保留的特殊人物');
assert.equal(bioHTML({ ...guanyu, id: 'toString' }), '', '资料缺失不渲染生平空栏');
assert.equal(JSON.stringify(game), before, '资料展示不得修改游戏状态或旧档数据');
const recorded = Object.values(game.generals).filter(g => courtesyNameOf(g)).length;
console.log(`general profile passed: ${recorded}/${Object.keys(game.generals).length} 人表字、全员六类适性与生平、缺失隐藏、基础档边界、展示不修改状态`);
