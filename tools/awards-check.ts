import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createTacticalGame, suggestDeployment } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { advanceAi } from '../src/core/tactical/turn';
import { neighbors } from '../src/core/tactical/grid';
import { deserialize, serialize, saveGame, loadGame } from '../src/core/tactical/state';

/** 隔离洛阳初始城防触发的固若金汤，单独验证其他功业的发放和连锁。 */
const awardFixture = () => {
  const state = createTacticalGame(42);
  state.game.cities.luoyang.defense = 199;
  return state;
};
const base = awardFixture();
base.game.stats.recruits = 1;
base.game.prestige = 100;
const original = serialize(base);
const gold = base.game.cities.xuchang.gold;
const first = applyCommand(base, { type: 'end' });
assert.ok(first.ok);
assert.equal(serialize(base), original, '奖励在事务副本中结算');
assert.equal(first.state.game.prestige, 125, '求贤威望奖励实际发放');
assert.equal(first.state.game.cities.xuchang.gold, gold + 350, '跨过州牧门槛时沿用晋封恩赏');
assert.deepEqual(first.state.claimedAwards, ['recruit_one']);

const cascade = awardFixture();
cascade.game.stats.recruits = 1;
cascade.game.prestige = 100;
for (const city of Object.values(cascade.game.cities)) if (city.owner === cascade.game.playerFaction) city.gold = 0;
cascade.game.cities.xuchang.gold = 9700;
const cascaded = applyCommand(cascade, { type: 'end' });
assert.ok(cascaded.ok);
assert.ok(cascaded.state.claimedAwards.includes('wealth_gold'), '晋封赏钱达到财富条件时同次军令结算新功业');
assert.equal(cascaded.state.game.prestige, 175, '求贤 25 与财富 50 奖励各发一次');
assert.equal(cascaded.state.messages.filter(message => message.includes('功业达成：粟腐钱贯')).length, 1);
assert.match(cascaded.message, /粟腐钱贯/, '同次军令提示包含连锁达成的功业');

const restored = deserialize(serialize(first.state));
restored.phase = 'player';
const second = applyCommand(restored, { type: 'end' });
assert.equal(second.state.game.prestige, 125, '读档后不重复领取');
assert.equal(second.state.game.cities.xuchang.gold, gold + 350);

const old = JSON.parse(original);
delete old.claimedAwards;
const migrated = deserialize(JSON.stringify(old));
assert.deepEqual(migrated.claimedAwards, [], '旧档尚未发放功业奖励，默认无领取记录');
assert.equal(applyCommand(migrated, { type: 'end' }).state.game.prestige, 125);
assert.deepEqual(createTacticalGame(42).claimedAwards, [], '新局重新计算功业');
for (const claimedAwards of [null, ['unknown'], ['recruit_one', 'recruit_one']]) {
  assert.throws(() => deserialize(JSON.stringify({ ...old, claimedAwards })), /功业/);
}

const winning = createTacticalGame(42);
for (const city of Object.values(winning.game.cities)) city.owner = winning.game.playerFaction;
winning.phase = 'ai'; winning.aiPrepared = true; winning.aiArmyIds = [];
const won = advanceAi(winning);
assert.equal(won.game.winner, won.game.playerFaction);
assert.ok(won.claimedAwards.includes('unity'), '月末胜利同样结算功业');
assert.equal(advanceAi(won), won, '终局不重复发奖');

const fresh = awardFixture(), suggestion = suggestDeployment(fresh, 'xuchang')!;
let fighting = applyCommand(fresh, { type: 'deploy', cityId: 'xuchang', officers: [suggestion.officer.id], weapon: 'ram', troops: 1000, food: 100, at: suggestion.at }).state;
const armyId = Object.keys(fighting.armies)[0];
const enemyFaction = Object.keys(fighting.game.factions).find(id => id !== fighting.game.playerFaction)!;
for (const prestige of [80, 100, 120]) for (const peak of [2, 7]) {
  const capturing = deserialize(serialize(fighting));
  capturing.game.prestige = prestige;
  capturing.game.stats.maxCities = peak;
  capturing.claimedAwards = ['first_city'];
  capturing.game.stats.captures = 1;
  const target = capturing.game.cities.wancheng;
  target.defense = 0; target.garrison = 0; target.reserve = 0;
  target.mix = { inf: 0, cav: 0, arc: 0, nav: 0 };
  const at = capturing.cityHex[target.id];
  Object.assign(capturing.armies[armyId], neighbors(at).find(h => capturing.tiles[`${h.q},${h.r}`] && !capturing.tiles[`${h.q},${h.r}`].cityId)!);
  const captured = applyCommand(capturing, { type: 'army', armyId, action: 'enter', at });
  assert.ok(captured.ok, captured.message);
  assert.equal(captured.state.game.prestige, prestige + 30);
  assert.equal(captured.state.game.stats.captures, 2);
  const ownedCities = Object.values(captured.state.game.cities).filter(city => city.kind === 'city' && city.owner === captured.state.game.playerFaction).length;
  assert.equal(captured.state.game.stats.maxCities, Math.max(peak, ownedCities), '占城时立即记录疆域峰值，无需等待月末');
  assert.equal(deserialize(serialize(captured.state)).game.stats.maxCities, Math.max(peak, ownedCities), '占城后立即存档保留峰值');
  for (const city of Object.values(captured.state.game.cities)) {
    const reward = prestige === 100 && city.owner === captured.state.game.playerFaction && city.kind === 'city' ? 350 : 0;
    assert.equal(city.gold, capturing.game.cities[city.id].gold + reward, '仅跨越称号门槛时为所属城市（含新占城市）发放晋封赏钱');
  }
}
for (let count = 1; count <= 20; count++) {
  Object.assign(fighting.armies[armyId], { q: 0, r: 0, ap: true, energy: 100 });
  fighting.tiles['0,0'] = { q: 0, r: 0, ground: 'plain' };
  fighting.tiles['1,0'] = { q: 1, r: 0, ground: 'plain' };
  fighting.facilities.target = { id: 'target', faction: enemyFaction, kind: 'depot', q: 1, r: 0, hp: 600, progress: 2, food: 0 };
  const command = { type: 'army', armyId, action: count % 2 ? 'attack' : 'tactic', at: { q: 1, r: 0 } } as const;
  const result = applyCommand(fighting, command);
  assert.ok(result.ok, result.message);
  assert.equal(result.state.game.stats.battles, count, '普攻与战法每次只累计一场主动进攻');
  assert.equal(fighting.game.stats.battles, count - 1, '事务原档统计不变');
  assert.equal(result.state.game.prestige, count < 20 ? 20 : 100, '首次进攻和第二十次进攻各领取一次功业');
  fighting = result.state;
  assert.equal(applyCommand(fighting, command).ok, false, '行动用尽不能重复计数');
}
assert.ok(fighting.claimedAwards.includes('first_battle'));
assert.ok(fighting.claimedAwards.includes('hundred_battles'));
fighting.phase = 'ai';
fighting.armies[armyId].faction = enemyFaction;
fighting.armies[armyId].ap = true;
fighting.facilities.target.faction = fighting.game.playerFaction;
const enemyAttack = applyCommand(fighting, { type: 'army', armyId, action: 'attack', at: { q: 1, r: 0 } }, fighting.revision, enemyFaction);
assert.ok(enemyAttack.ok);
assert.equal(enemyAttack.state.game.stats.battles, 20, '敌方进攻不计入玩家战绩');

const dom = new JSDOM('<main></main>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) {
  (globalThis as Record<string, unknown>)[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
const { TacticalController } = await import('../src/ui/tactical/game');
const root = document.querySelector('main')!;
saveGame(base, dom.window.localStorage);
const controller = new TacticalController(root);
root.querySelector<HTMLButtonElement>('[data-ui="end"]')!.click();
const saved = loadGame(dom.window.localStorage)!;
assert.equal(saved.game.prestige, 125, '实际军令界面保存奖励');
assert.deepEqual(saved.claimedAwards, ['recruit_one']);
controller.destroy();
saved.phase = 'player';
saveGame(saved, dom.window.localStorage);
const resumed = new TacticalController(root);
root.querySelector<HTMLButtonElement>('[data-tab="deeds"]')!.click();
assert.deepEqual([...root.querySelectorAll('.award.on .aw-name')].map(el => el.textContent), ['求贤'], '重建界面后功业钤印仍在');
assert.match(root.querySelector('.deeds-prestige')!.textContent!, /125/);
root.querySelector<HTMLButtonElement>('[data-ui="new"]')!.click();
root.querySelector<HTMLButtonElement>('#tac-new-confirm')!.click();
root.querySelector<HTMLButtonElement>('[data-tab="deeds"]')!.click();
assert.equal(root.querySelectorAll('.award.on').length, 0, '新局面板无上一局钤印');
resumed.destroy();
dom.window.close();
console.log('awards-check: 功业奖励、晋封、读档去重、旧档兼容、新局重置、无效记录与月末胜利通过');
