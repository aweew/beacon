/**
 * 战斗动画特效专项（规范：docs/combat-fx-design.md）：
 * 1) 核心层——单挑结构化事件与血量变化严格一致，暴击/终结/落空/重击均能产生；
 * 2) 演出层——暴击切镜、限流刀光、终结斩印、伤害飘字的 DOM 结构与自毁。
 * 运行：node --import tsx tools/combat-fx-check.ts
 */
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createNewGame } from '../src/core/engine';
import { simulateDuel } from '../src/core/battle';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// ---------- 1) 核心：结构化事件 ----------

const KINDS = new Set(['attack', 'heavy', 'crit', 'guard', 'taunt', 'miss']);
let sawCrit = false;
let sawFatal = false;
let sawMiss = false;
let sawHeavy = false;
let sawTaunt = false;
let rounds = 0;

for (let seed = 1; seed <= 60; seed++) {
  const s = createNewGame(seed);
  const gens = Object.values(s.generals).filter((g) => !g.dead);
  assert.ok(gens.length >= 2, `种子 ${seed} 应有至少两员武将`);
  const report = simulateDuel(s, gens[0], gens[1]);
  let prevA: number | null = null;
  let prevB: number | null = null;
  for (const r of report.rounds) {
    rounds++;
    const ev = r.event;
    assert.ok(ev, '每回合都应携带结构化事件');
    assert.ok(KINDS.has(ev.kind), `事件种类非法：${ev.kind}`);
    assert.ok(ev.side === 'A' || ev.side === 'B');
    assert.ok(Number.isInteger(ev.dmg) && ev.dmg >= 0, `伤害应为非负整数：${ev.dmg}`);
    if (prevA !== null) assert.equal(ev.side === 'A' ? prevB! - r.hpB : prevA! - r.hpA, ev.dmg, '事件伤害必须等于血量差');
    const foeHp = ev.side === 'A' ? r.hpB : r.hpA;
    assert.equal(Boolean(ev.fatal), foeHp <= 0 && ev.dmg > 0, 'fatal 只在该击打到力竭时成立');
    if (ev.kind === 'crit') { sawCrit = true; assert.ok(ev.dmg > 0); }
    if (ev.kind === 'heavy') sawHeavy = true;
    if (ev.kind === 'miss') { sawMiss = true; assert.equal(ev.dmg, 0); }
    if (ev.kind === 'taunt') sawTaunt = true;
    if (ev.fatal) sawFatal = true;
    prevA = r.hpA;
    prevB = r.hpB;
  }
  if (sawCrit && sawFatal && sawMiss && sawHeavy && sawTaunt) break;
}
assert.ok(rounds > 20, `回合样本过少：${rounds}`);
assert.ok(sawCrit, '60 局内应出现暴击');
assert.ok(sawFatal, '60 局内应出现终结一击');
assert.ok(sawMiss, '60 局内应出现重击落空');
assert.ok(sawHeavy, '60 局内应出现重击命中');
assert.ok(sawTaunt, '60 局内应出现搦战');
console.log(`ok  - 核心事件：${rounds} 回合全部携带一致的结构化事件（暴击/终结/落空/重击/搦战齐备）`);

// ---------- 2) 演出：切镜 DOM ----------

const dom = new JSDOM('<!doctype html><html><body><main></main></body></html>', { url: 'http://localhost/' });
const g = globalThis as Record<string, unknown>;
for (const name of ['window', 'document', 'HTMLElement', 'localStorage']) {
  g[name] = (dom.window as unknown as Record<string, unknown>)[name];
}

const { critCutIn, killCutIn, floatDamage, clearCombatFx } = await import('../src/ui/combat-fx');

critCutIn('夏侯惇', 38);
const layer = document.querySelector('.cf-crit');
assert.ok(layer, '暴击应挂出切镜层');
assert.ok(!layer!.classList.contains('mini'), '首次暴击是整幅切镜');
assert.ok(layer!.textContent!.includes('会心一击'), '切镜应含榜书「会心一击」');
assert.ok(layer!.textContent!.includes('夏侯惇'), '切镜应含攻击者姓名');
assert.ok(layer!.textContent!.includes('−38'), '切镜应含伤害数字');
assert.ok(layer!.querySelector('.cf-flash') && layer!.querySelectorAll('.cf-slash').length === 2, '切镜应含白闪与两道刀光');
assert.equal(layer!.getAttribute('aria-hidden'), 'true', '切镜层对读屏隐藏');

critCutIn('夏侯惇', 41);
assert.equal(document.querySelectorAll('.cf-crit:not(.mini)').length, 1, '限流窗口内不重播整幅切镜');
assert.ok(document.querySelector('.cf-crit.mini'), '限流窗口内的暴击退化为刀光');

killCutIn('夏侯惇', '曹性');
const kill = document.querySelector('.cf-kill');
assert.ok(kill, '终结一击应挂出斩印层');
assert.equal(kill!.querySelector('.cf-kill-stamp')!.textContent, '斬', '斩印应为「斬」字');
assert.ok(kill!.textContent!.includes('夏侯惇') && kill!.textContent!.includes('曹性'), '斩印应注明双方');

const card = document.createElement('div');
card.className = 'duel-card';
floatDamage(card, 38, true);
assert.ok(card.querySelector('.cf-dmg-float.crit'), '暴击伤害应飘朱色大数字');
floatDamage(card, 0);
assert.equal(card.querySelectorAll('.cf-dmg-float').length, 1, '零伤害不飘字');

await sleep(1000);
assert.equal(document.querySelectorAll('.cf-crit').length, 0, '切镜层播完自毁');
assert.equal(document.querySelectorAll('.cf-kill').length, 0, '斩印层播完自毁');
assert.equal(card.querySelectorAll('.cf-dmg-float').length, 0, '伤害飘字播完自毁');

// 再次暴击：上一层已清场，限流窗口也应已过或可重放
critCutIn('张辽', 55);
assert.ok(document.querySelector('.cf-crit'), '清场后可再次出切镜或刀光');
clearCombatFx();
assert.equal(document.querySelectorAll('.cf-crit').length, 0, 'clearCombatFx 即时清场');

console.log('ok  - 演出层：暴击切镜/限流刀光/终结斩印/伤害飘字结构与自毁全部通过');
console.log('combat-fx-check 全部通过');