import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { geographicGround, tileGeo } from '../src/core/tactical/geography';
import { CITY_MIN_SEP, createTacticalGame, deployTiles } from '../src/core/tactical/world';
import { applyCommand } from '../src/core/tactical/commands';
import { commandError } from '../src/core/tactical/commands';
import { attackHint, approachHexes, enterHint, moreBlock, moveHint, pendingView, strategyTargets } from '../src/core/tactical/hints';
import { advanceAi, advanceAiBatch, supplyConnected } from '../src/core/tactical/turn';
import { cloneState, deserialize, loadGame, saveGame, serialize } from '../src/core/tactical/state';
import { armyAt, isCityBesieged, distance, hexKey, hexPixel, neighbors, pixelToHex, reachable, terrainCost } from '../src/core/tactical/grid';
import { armyMp, attackPreview, canAttack, inAttackRange, damage, fireSpread, ignitionRate, resolveAttack, strategyChance, tacticCritical } from '../src/core/tactical/combat';
import { actInternal, effStats, factionAdvisor } from '../src/core/engine';
import { WEAPONS, type Army, type Command, type TacticalState } from '../src/core/tactical/types';

let checks = 0;
const check = (name: string, run: () => void) => { run(); checks++; console.log(`ok - ${name}`); };
const base = createTacticalGame(42);
const total = (s: TacticalState) => Object.values(s.game.cities).reduce((n, c) => n + c.garrison + c.reserve, 0) + Object.values(s.armies).reduce((n, a) => n + a.troops, 0);
const copy = () => deserialize(serialize(base));
const deploy = (s: TacticalState): TacticalState => {
  const city = s.game.cities.xuchang;
  const g = Object.values(s.game.generals).filter(g => g.cityId === city.id && !g.acted && g.faction === city.owner).sort((a, b) => b.lead - a.lead)[0];
  const command: Command = { type: 'deploy', cityId: city.id, officers: [g.id], troops: 1000, food: 60, weapon: 'spear', at: deployTiles(s, city.id, 'spear')[0] };
  const result = applyCommand(s, command);
  assert.equal(result.ok, true, result.message);
  return result.state;
};
const arena = (): TacticalState => {
  const s = deploy(copy());
  s.tiles = {};
  for (let q = 0; q < 12; q++) for (let r = 0; r < 10; r++) s.tiles[hexKey({ q, r })] = { q, r, ground: 'plain' };
  const a = Object.values(s.armies)[0]; a.mp = 4; a.q = 3; a.r = 4; a.troops = 3000; a.morale = 80;
  const g = Object.values(s.game.generals).find(g => g.faction && g.faction !== a.faction && !g.dead && !g.captive)!;
  g.cityId = null;
  const b: Army = { ...a, id: 'enemy', q: 4, r: 4, faction: g.faction!, officers: [g.id], home: 'wancheng' };
  s.armies[b.id] = b;
  return s;
};
check('敌军攻击暂停演出后，兵数、随机流与逐步结算一致', () => {
  const s = arena();
  s.phase = 'ai';
  s.aiPrepared = true;
  s.aiArmyIds = ['enemy'];
  const original = serialize(s);
  const single = advanceAi(s);
  const batch = advanceAiBatch(s, 1000, (prior, command) => {
    assert.equal(serialize(prior), original);
    return command.action === 'attack' || command.action === 'tactic';
  });
  assert.equal(batch.aiIndex, 1);
  assert.equal(serialize(batch), serialize(single));
  assert.equal(serialize(s), original);
});

check('野战战法只打部队，破门只打城防和设施，抛石兼用', () => {
  for (const weapon of ['spear', 'halberd', 'bow', 'horse', 'ship', 'ram', 'catapult'] as const) {
    const s = arena();
    const [a, b] = Object.values(s.armies);
    a.weapon = weapon;
    const at = { q: a.q + WEAPONS[weapon].min, r: a.r };
    Object.assign(b, at);
    const attack = { type: 'army', armyId: a.id, action: 'attack', at } as const;
    const tactic = { ...attack, action: 'tactic' } as const;
    const siege = weapon === 'ram' || weapon === 'catapult';
    s.facilities.target = { ...at, id: 'target', faction: b.faction, kind: 'tower', hp: 800, progress: 3, food: 0 };
    assert.equal(applyCommand(s, tactic).ok, weapon !== 'ram', '设施上优先命中部队');
    delete s.armies[b.id];
    assert.equal(applyCommand(s, tactic).ok, siege, weapon);
    delete s.facilities.target;
    const city = s.game.cities[b.home];
    city.owner = b.faction;
    city.defense = 100;
    s.tiles[hexKey(at)].cityId = city.id;
    s.cityHex[city.id] = at;
    const view = pendingView(s, attack);
    assert.equal(!!view.tactic, siege, weapon);
    assert.ok(applyCommand(s, attack).state.game.cities[city.id].defense < 100);
    const result = applyCommand(s, tactic);
    assert.equal(result.ok, siege, weapon);
    if (siege) {
      assert.ok(result.state.game.cities[city.id].defense < 100);
      assert.equal(result.state.armies[a.id].energy, a.energy - 20);
    } else {
      assert.match(result.message, /只能对敌方部队使用/);
      assert.ok(view.notes.includes(result.message));
      assert.equal(result.state, s);
      city.defense = 0;
      assert.equal(applyCommand(s, tactic).ok, false, '破城后守军仍属城池目标');
    }
  }
});
check('围攻只消耗实际出手部队的行动，目标消失立即停止', () => {
  const s = arena();
  const [leader, enemy] = Object.values(s.armies);
  const cmd = { type: 'army', armyId: leader.id, at: { q: 4, r: 4 }, action: 'surround' } as const;
  assert.equal(applyCommand(s, cmd).ok, false);
  const ally = s.armies.ally = { ...leader, id: 'ally', q: 5 };
  assert.equal(pendingView(s, { ...cmd, action: 'attack' }).attackers?.length, 2);
  const result = applyCommand(s, cmd);
  assert.ok(result.ok && !result.state.armies.ally.ap && !result.state.armies[leader.id].ap);
  assert.equal(result.state.game.stats.battles, s.game.stats.battles + 2);
  enemy.troops = 1;
  const early = applyCommand(s, cmd);
  assert.ok(early.ok && !early.state.armies.enemy && early.state.armies.ally.ap);
  ally.ap = false;
  assert.equal(applyCommand(s, cmd).ok, false);
});

check('围攻城池可接续破防，守军清零后不消耗后续部队行动', () => {
  const s = arena();
  const [leader, enemy] = Object.values(s.armies);
  const at = { q: 4, r: 4 };
  const city = s.game.cities[enemy.home];
  delete s.armies[enemy.id];
  s.tiles[hexKey(at)].cityId = city.id;
  s.cityHex[city.id] = at;
  city.owner = enemy.faction;
  city.defense = 1;
  city.reserve = 0;
  city.garrison = 1;
  city.mix = { inf: 1, cav: 0, arc: 0, nav: 0 };
  s.armies.second = { ...leader, id: 'second', q: 5 };
  s.armies.third = { ...leader, id: 'third', q: 4, r: 5 };
  const cmd = { type: 'army', armyId: leader.id, at, action: 'surround' } as const;
  const result = applyCommand(s, cmd);
  assert.ok(result.ok && !result.state.armies.second.ap && result.state.armies.third.ap);
  assert.equal(result.state.game.cities[city.id].garrison, 0);
  assert.equal(result.state.game.cities[city.id].owner, enemy.faction);
  assert.equal(applyCommand(result.state, { ...cmd, armyId: 'third' }).ok, false);
});

check('战绩只在实战结算，反击与击溃分别记功，百战三级提升伤害', () => {
  const s = arena();
  const [a, b] = Object.values(s.armies);
  const leader = s.game.generals[a.officers[0]], enemy = s.game.generals[b.officers[0]];
  leader.skills = [];
  const opponent = { ...b };
  const baseDamage = damage(s, a, opponent);
  attackPreview(s, a, b);
  assert.equal(leader.merit, 0);
  assert.equal(leader.battleRecord, undefined);
  assert.equal(leader.experience, undefined);
  resolveAttack(s, a, b, false);
  assert.equal(leader.experience?.training.spear, Math.min(1000, 3000 - b.troops));
  assert.equal(enemy.experience?.training.spear, Math.min(1000, 3000 - a.troops));
  assert.deepEqual(enemy.battleRecord, { battles: 1, victories: 0, captures: 0 });
  assert.deepEqual(leader.battleRecord, enemy.battleRecord);
  assert.equal(leader.merit, 1);
  assert.equal(enemy.merit, 1);
  a.troops = 3000; a.morale = 80; a.ap = true;
  b.troops = 1;
  leader.battleRecord = { battles: 17, victories: 0, captures: 0 };
  resolveAttack(s, a, b, false);
  assert.equal(leader.merit, 4);
  assert.deepEqual(leader.battleRecord, { battles: 18, victories: 1, captures: 0 });
  assert.ok(Math.abs(damage(s, a, opponent) - baseDamage * 1.06) <= 1);
});
check('事件只提醒我方受袭，同一回合去重，第三方交火照常结算', () => {
  const s = arena();
  const [mine, enemy] = Object.values(s.armies);
  s.messages = [];
  const player = s.game.playerFaction;
  s.game.playerFaction = Object.keys(s.game.factions).find(id => id !== player && id !== enemy.faction)!;
  enemy.ap = true; resolveAttack(s, enemy, mine, false);
  assert.ok(mine.troops < 3000 && enemy.troops < 3000);
  assert.deepEqual(s.messages, []);
  s.game.playerFaction = player;
  enemy.ap = true; resolveAttack(s, enemy, mine, false);
  enemy.ap = true; resolveAttack(s, enemy, mine, false);
  assert.equal(s.messages.length, 1);
  assert.match(s.messages[0], /队受袭$/);
  s.game.turnCount++;
  enemy.ap = true; resolveAttack(s, enemy, mine, false);
  assert.equal(s.messages.filter(m => m.endsWith('受袭')).length, 2);
});
check('兵临城下：开发与征兵减半，友军、远敌和溃军不影响', () => {
  for (const action of ['commerce', 'agriculture', 'defense', 'conscript'] as const) {
    for (const limited of [false, true]) {
      const safe = arena();
      const city = safe.game.cities.xuchang;
      const at = safe.cityHex[city.id];
      city.gold = 10000; city.food = 10000; city.garrison = 0; city.mix = { inf: 0, cav: 0, arc: 0, nav: 0 };
      city.commerce = limited ? 996 : 100;
      city.agriculture = limited ? 996 : 100;
      city.defense = 0;
      safe.armies.enemy.q = at.q + 2; safe.armies.enemy.r = at.r;
      assert.equal(isCityBesieged(safe, city.id), false);
      const siege = cloneState(safe);
      siege.armies.enemy.q = at.q + 1;
      assert.equal(isCityBesieged(siege, city.id), true);
      const command: Command = { type: 'internal', cityId: city.id, action };
      const normal = applyCommand(safe, command), reduced = applyCommand(siege, command);
      assert.ok(normal.ok, normal.message); assert.ok(reduced.ok, reduced.message);
      const key = action === 'conscript' ? 'garrison' : action;
      const gain = normal.state.game.cities[city.id][key] - city[key];
      const half = reduced.state.game.cities[city.id][key] - city[key];
      assert.equal(half, Math.floor(gain / 2));
      assert.match(reduced.message, action === 'conscript' ? /兵临城下，收益减半/ : /因城池被围，收益减半/);
      assert.equal(reduced.state.game.cities[city.id].gold, normal.state.game.cities[city.id].gold);
      assert.equal(reduced.state.game.cities[city.id].food, normal.state.game.cities[city.id].food);
      if (action === 'conscript') assert.equal(city.population - reduced.state.game.cities[city.id].population, half);
      siege.armies.enemy.troops = 0;
      assert.equal(isCityBesieged(siege, city.id), false);
      siege.armies.enemy.troops = 1000; siege.armies.enemy.faction = city.owner!;
      assert.equal(isCityBesieged(siege, city.id), false);
    }
  }
});
check('交互提示与规则一致：移动、攻击、入驻、待确认、更多', () => {
  const s = arena();
  s.game.month = 3;
  const a = Object.values(s.armies)[0];
  // 绿格：走得到停得下，文案写明格数、耗力与剩余
  const far = [...reachable(s, a)].find(([, r]) => r.path.length === 2)!;
  const hint = moveHint(s, a, s.tiles[far[0]]);
  assert.ok(hint.ok, hint.text);
  assert.ok(hint.text.includes('耗') && hint.text.includes('移动力') && hint.text.includes('还剩'));
  // 移动力不够：说明差多少，而不是生成一条会失败的军令
  a.mp = 1;
  const cost4 = [...reachable(s, a, 4)].find(([k, r]) => r.path.length && r.cost === 4 && !armyAt(s, s.tiles[k]))!;
  const poor = moveHint(s, a, s.tiles[cost4[0]]);
  assert.ok(!poor.ok && poor.text.includes('移动力') && poor.text.includes('还剩 1'), poor.text);
  // 敌军格：点它是攻击目标，不是移动目标
  const occ = moveHint(s, a, s.tiles[hexKey({ q: 4, r: 4 })]);
  assert.ok(!occ.ok && occ.text.includes('敌军'));
  // 走不到的远敌：亮出走近格；弩兵贴身射不了
  const s3 = arena();
  s3.game.month = 3;
  const a3 = Object.values(s3.armies)[0]; a3.mp = 6;
  const b3 = s3.armies.enemy; b3.q = 8; b3.r = 4;
  assert.ok(attackHint(s3, a3, { q: 8, r: 4 }).includes('亮格'));
  const appr = approachHexes(s3, a3, { q: 8, r: 4 });
  assert.ok(appr.length > 0 && appr.every(h => distance(h, b3) === 1));
  // 弩兵贴身保留弱近战（规则不变）：红圈与预览沿用 canAttack，伤亡照实写明
  const s4 = arena();
  const a4 = Object.values(s4.armies)[0]; a4.weapon = 'bow';
  assert.ok(canAttack(s4, a4, { q: 4, r: 4 }, false), '弩兵贴身仍可弱近战');
  const bowHint = pendingView(s4, { type: 'army', armyId: a4.id, action: 'attack', at: { q: 4, r: 4 } });
  assert.ok(bowHint.notes.join().includes('伤亡') && bowHint.tactic === null, '贴身弱近战预览伤亡且战法不可用');
  // 入驻提示：出兵点相邻己城，要么可入驻要么说明原因；隔格时指引先走到城边
  const s7 = deploy(copy());
  const a7 = Object.values(s7.armies)[0];
  const near = enterHint(s7, a7, s7.cityHex.xuchang);
  assert.ok(near.ok || near.text.includes('上限') || near.text.includes('守军'), near.text);
  const other = Object.values(s7.game.cities).find(c => c.id !== 'xuchang' && distance(a7, s7.cityHex[c.id]) >= 2)!;
  const farStep = enterHint(s7, a7, s7.cityHex[other.id]);
  assert.ok(!farStep.ok && farStep.text.includes('还差'), farStep.text);
  // 待确认视图：移动、普攻、待命共用同一句文案与确认键
  const s5 = arena();
  const a5 = Object.values(s5.armies)[0];
  const dest = [...reachable(s5, a5)].find(([k, r]) => r.path.length && !armyAt(s5, s5.tiles[k]))!;
  const mv = pendingView(s5, { type: 'army', armyId: a5.id, action: 'move', at: s5.tiles[dest[0]] });
  assert.ok(mv.title.includes('走到这里') && mv.confirmLabel === '出发', mv.title);
  const atk = pendingView(s5, { type: 'army', armyId: a5.id, action: 'attack', at: { q: 4, r: 4 } });
  assert.ok(atk.title.includes('普攻') && atk.notes.join().includes('伤亡') && atk.confirmLabel === '普通攻击', atk.title);
  const wait = pendingView(s5, { type: 'army', armyId: a5.id, action: 'wait' });
  assert.ok(wait.title.includes('待命') && wait.title.includes('气力') && wait.confirmLabel === '待命', wait.title);
  // 「更多」与 strategyTargets 逐格以 commandError 为准：无军师席时计略给出原因
  const s6 = arena();
  const a6 = Object.values(s6.armies)[0];
  assert.ok(moreBlock(s6, a6, 'fire')?.includes('军师'));
  for (const k of strategyTargets(s6, a6, { action: 'build' })) {
    assert.equal(commandError(s6, { type: 'army', armyId: a6.id, action: 'build', at: s6.tiles[k], facility: 'barrier' }), null);
  }
});

check('世界城市无重叠、所有道路落点有效', () => {
  assert.equal(CITY_MIN_SEP, 20);
  assert.equal(base.width, 400); assert.equal(base.height, 300);
  assert.equal(Object.keys(base.tiles).length, 400 * 300);
  assert.equal(new Set(Object.values(base.cityHex).map(hexKey)).size, Object.keys(base.game.cities).length);
  for (const c of Object.values(base.game.cities)) assert.equal(base.tiles[hexKey(base.cityHex[c.id])].cityId, c.id);
  // 二十格距离至少 720 世界像素，城群之间保留集结与绕行空间
  const placed = Object.values(base.cityHex);
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) assert.ok(distance(placed[i], placed[j]) >= CITY_MIN_SEP, `城池间距不足${CITY_MIN_SEP}格`);
});
check('出征真实抽兵、占用武将、总兵力守恒且原状态不变', () => {
  const before = serialize(base), s = deploy(base), a = Object.values(s.armies)[0];
  assert.equal(total(s), total(base)); assert.equal(serialize(base), before);
  assert.equal(s.game.generals[a.officers[0]].cityId, null);
  assert.equal(s.game.cities.xuchang.garrison, base.game.cities.xuchang.garrison - 1000);
  assert.equal(Object.values(s.game.cities.xuchang.mix).reduce((sum, n) => sum + n, 0), s.game.cities.xuchang.garrison);
  assert.equal(s.arsenals.xuchang.stock.spear, base.arsenals.xuchang.stock.spear - 1000);
});
check('非法兵额、重复军令和重复武将无副作用', () => {
  const s = deploy(copy()), a = Object.values(s.armies)[0], before = serialize(s);
  assert.equal(applyCommand(s, { type: 'army', armyId: a.id, action: 'wait' }, s.revision - 1).ok, false);
  const result = applyCommand(s, { type: 'deploy', cityId: 'xuchang', officers: [a.officers[0]], weapon: 'spear', troops: -1000, food: 50, at: a });
  assert.equal(result.ok, false); assert.equal(serialize(s), before);
});
check('冬季只折减恢复总额，逐格费用与预览扣点一致', () => {
  const s = arena(), a = Object.values(s.armies)[0];
  delete s.armies.enemy;
  const at = { q: 5, r: 4 };
  for (const month of [10, 11, 12, 1, 2, 3]) {
    s.game.month = month;
    const cost = 2;
    assert.equal(armyMp(s, a.faction, a.weapon, []), month === 10 || month === 3 ? 8 : 6);
    assert.equal(reachable(s, a).get(hexKey(at))?.cost, cost);
    assert.ok(!reachable(s, a, cost - 1).has(hexKey(at)));
    const moved = applyCommand(s, { type: 'army', armyId: a.id, action: 'move', at });
    assert.ok(moved.ok, moved.message);
    assert.equal(moved.state.armies[a.id].mp, a.mp - cost);
  }
});
check('进入普通控制区加耗；退出加一；敌占格不可走', () => {
  const s = arena(), a = Object.values(s.armies)[0]; a.q = 1; a.r = 4;
  s.game.month = 3;
  const range = reachable(s, a);
  assert.equal(range.get('3,4')?.cost, a.mp); assert.equal(range.has('4,4'), false);
  a.q = 3; assert.equal(reachable(s, a).get('2,4')?.cost, 2);
});
check('移动扣MP但保留攻击；占格与低水军适性须走桥', () => {
  const s = arena(), a = Object.values(s.armies)[0]; a.q = 1; a.r = 4;
  s.game.month = 3;
  s.tiles['2,4'].ground = 'water'; assert.equal(reachable(s, a).has('2,4'), false);
  s.tiles['2,4'].bridge = true;
  const r = applyCommand(s, { type: 'army', armyId: a.id, action: 'move', at: { q: 2, r: 4 } });
  assert.equal(r.ok, true); assert.equal(r.state.armies[a.id].ap, true); assert.equal(r.state.armies[a.id].mp, 3);
  assert.equal(applyCommand(r.state, { type: 'army', armyId: a.id, action: 'move', at: s.armies.enemy }).ok, false);
});
check('遁走按平地耗力，连续穿越控制区，预览与分次移动一致', () => {
  const s = arena(), a = Object.values(s.armies)[0];
  s.game.month = 3;
  a.officers = ['liubei'];
  a.q = 1;
  for (const ground of ['plain', 'forest', 'hill', 'mountain'] as const) {
    s.tiles['2,4'].ground = ground;
    assert.equal(reachable(s, a).get('2,4')?.cost, 1, ground);
  }
  assert.equal(reachable(s, a).get('3,4')?.cost, 2, '进入控制区不耗尽移动力');
  assert.equal(reachable(s, a).get('4,3')?.cost, 3, '可以连续穿越控制区');
  assert.equal(reachable(s, a).has('4,4'), false, '不能穿过敌军占格');
  assert.match(moveHint(s, a, { q: 3, r: 4 }).note!, /遁走/);
  assert.doesNotMatch(moveHint(s, a, { q: 3, r: 4 }).note!, /会停住/);
  const moved = applyCommand(s, { type: 'army', armyId: a.id, action: 'move', at: { q: 3, r: 4 } });
  assert.ok(moved.ok, moved.message);
  const nextArmy = moved.state.armies[a.id];
  assert.equal(nextArmy.mp, a.mp - 2);
  const leave = applyCommand(moved.state, { type: 'army', armyId: a.id, action: 'move', at: { q: 2, r: 4 } });
  assert.ok(leave.ok, leave.message);
  assert.equal(leave.state.armies[a.id].mp, a.mp - 3, '退出控制区没有额外消耗');
  s.game.month = 12;
  assert.equal(reachable(s, a).get('2,4')?.cost, 1, '冬季逐格费用不变');
});
check('遁走遵守席位、水陆、障碍和城池边界', () => {
  const s = arena(), a = Object.values(s.armies)[0];
  s.game.month = 3;
  delete s.armies.enemy;
  a.officers = ['caocao', 'liubei'];
  s.tiles['4,4'].ground = 'mountain';
  assert.equal(reachable(s, a).get('4,4')?.cost, 1, '副将也提供遁走');
  a.officers = ['caocao', 'guanyu', 'liubei'];
  assert.ok(reachable(s, a).get('4,4')!.cost > 1, '军师不提供遁走');
  a.officers = ['liubei'];
  a.weapon = 'catapult';
  assert.equal(reachable(s, a).has('4,4'), false, '器械不能翻越无路山地');
  s.tiles['4,4'].road = true;
  assert.equal(reachable(s, a).get('4,4')?.cost, 1);
  s.tiles['4,4'].ground = 'water';
  s.tiles['4,4'].road = false;
  assert.equal(reachable(s, a).has('4,4'), false, '器械不能涉水');
  a.weapon = 'ship';
  s.tiles[hexKey(a)].ground = 'water';
  assert.equal(reachable(s, a).get('4,4')?.cost, 1, '水军合法水格同样按一格耗力');
  assert.equal(reachable(s, a).has('3,5'), false, '舟师不能上岸');
  a.weapon = 'spear';
  s.tiles[hexKey(a)].ground = 'plain';
  s.tiles['4,4'].ground = 'plain';
  s.facilities.block = { id: 'block', kind: 'barrier', faction: a.faction, q: 4, r: 4, hp: 100, progress: 1, food: 0 };
  assert.equal(reachable(s, a).has('4,4'), false);
  delete s.facilities.block;
  s.tiles['4,4'].cityId = 'xuchang';
  assert.equal(reachable(s, a).has('4,4'), false);
});
check('刘备与姜维旧默认配技定向迁移，保留自定义并支持重复读档', () => {
  const s = copy();
  s.game.generals.liubei.skills = ['fumin', 'nashi'];
  s.game.generals.jiangwei.skills = ['zhengxun', 'xunliang'];
  const restored = deserialize(serialize(s));
  assert.deepEqual(restored.game.generals.liubei.skills, ['fumin', 'dunzou']);
  assert.deepEqual(restored.game.generals.jiangwei.skills, ['zhengxun', 'qimou']);
  assert.equal(serialize(deserialize(serialize(restored))), serialize(restored));
  s.game.generals.liubei.skills = ['nashi', 'guli'];
  s.game.generals.jiangwei.skills = ['qimou', 'shenji'];
  const customized = deserialize(serialize(s));
  assert.deepEqual(customized.game.generals.liubei.skills, ['nashi', 'guli']);
  assert.deepEqual(customized.game.generals.jiangwei.skills, ['qimou', 'shenji']);
});
check('平原行军最远，山地按三席最高兵装适性扣点，山路减耗且器械只走山路', () => {
  const s = arena(), a = Object.values(s.armies)[0];
  s.game.month = 3;
  delete s.armies.enemy;
  a.officers = ['caocao'];
  assert.equal(reachable(s, a).get('7,4')?.cost, 4);
  const hill = s.tiles['4,4'];
  hill.ground = 'mountain';
  assert.equal(reachable(s, a).get('4,4')?.cost, 3);
  assert.equal(reachable(s, a).has('7,4'), false);
  a.officers.push('guanyu');
  assert.equal(reachable(s, a).get('4,4')?.cost, 2);
  a.weapon = 'horse';
  assert.equal(reachable(s, a).get('4,4')?.cost, 4);
  hill.road = true;
  assert.equal(reachable(s, a).get('4,4')?.cost, 3);
  a.weapon = 'catapult';
  assert.equal(reachable(s, a).get('4,4')?.cost, 2);
  hill.road = false;
  assert.equal(reachable(s, a).has('4,4'), false);
});
check('涉水预览与结算一致，分次下令和恢复移动力都不能连续涉水', () => {
  const s = arena(), a = Object.values(s.armies)[0];
  s.game.month = 3;
  delete s.armies.enemy;
  a.officers = ['caocao'];
  const river = s.tiles['4,4'];
  river.ground = s.tiles['5,4'].ground = 'water';
  assert.equal(reachable(s, a).has('4,4'), false);
  a.officers.push('guanyu');
  assert.equal(reachable(s, a).get('4,4')?.cost, 3);
  a.officers.push('zhouyu');
  assert.match(moveHint(s, a, river).note ?? '', /水军适性 S/);
  assert.equal(reachable(s, a).get('5,3')?.cost, 2, '可绕行平原时选低耗路线');
  assert.match(moveHint(s, a, river).text, /耗 2 移动力/);
  const result = applyCommand(s, { type: 'army', armyId: a.id, action: 'move', at: river });
  assert.equal(result.ok, true, result.message);
  const moved = result.state.armies[a.id];
  assert.equal(moved.mp, 2);
  for (const mp of [2, 4]) {
    moved.mp = mp;
    for (const tile of neighbors(moved)) result.state.tiles[hexKey(tile)].ground = 'water';
    assert.equal(reachable(result.state, moved).size, 1);
  }
  result.state.tiles['5,4'].bridge = true;
  assert.equal(reachable(result.state, moved).get('5,4')?.cost, 1);
  a.weapon = 'supply';
  assert.equal(reachable(s, a).has('4,4'), false);
});
check('舟师按水军适性航行且不能上岸', () => {
  const s = arena(), a = Object.values(s.armies)[0];
  s.game.month = 3;
  delete s.armies.enemy;
  a.weapon = 'ship';
  a.mp = 5;
  for (const t of Object.values(s.tiles)) if (t.r === 4) t.ground = 'water';
  for (const [id, cost] of [['zhouyu', 1], ['guanyu', 2], ['caocao', 3], ['xiahoudun', 4]] as const) {
    a.officers = [id];
    const range = reachable(s, a);
    assert.equal(range.get('4,4')?.cost, cost);
    assert.equal(range.has('3,5'), false);
    assert.equal(range.has('8,4'), cost === 1);
  }
});
check('伤害预览不抽随机；枪兵推击改变位置并阻止反击', () => {
  const s = arena(), a = Object.values(s.armies)[0], b = s.armies.enemy, seed = s.game.rng.snapshot();
  s.game.generals[b.officers[0]].skills = []; // 普通守军，不携带抗推的步阵
  attackPreview(s, a, b, true); attackPreview(s, a, b, true); assert.equal(s.game.rng.snapshot(), seed);
  const result = applyCommand(s, { type: 'army', armyId: a.id, action: 'tactic', at: b });
  assert.equal(result.ok, true); assert.equal(result.state.armies.enemy.q, 5);
  assert.equal(result.state.armies[a.id].troops, a.troops); assert.equal(result.state.armies[a.id].energy, 80);
  assert.equal(result.state.armies[a.id].ap, false); assert.equal(result.state.armies[a.id].mp, 0);
});
check('推击遇阻不会重叠，普攻有反击且反击最多一次', () => {
  const s = arena(), a = Object.values(s.armies)[0], b = s.armies.enemy;
  s.tiles['5,4'].ground = 'water';
  const r = applyCommand(s, { type: 'army', armyId: a.id, action: 'tactic', at: b });
  assert.equal(r.state.armies.enemy.q, 4); assert.equal(r.state.armies.enemy.counter, false);
  assert.ok(r.state.armies[a.id].troops < a.troops);
  assert.equal(r.state.game.stats.battles, s.game.stats.battles + 1, '含敌方反击的军令只计一次主动进攻');
});
check('被推入火格时火备按军师席位减半，普通火伤保持不变', () => {
  for (const protectedByAdvisor of [false, true]) {
    const s = arena(), a = Object.values(s.armies)[0], b = s.armies.enemy;
    const helpers = Object.values(s.game.generals).filter(g => g.faction === b.faction && g.id !== b.officers[0] && !g.dead && !g.captive).slice(0, 2);
    assert.equal(helpers.length, 2);
    b.officers.push(...helpers.map(g => g.id));
    for (const id of b.officers) { s.game.generals[id].cityId = null; s.game.generals[id].skills = []; }
    s.game.generals[b.officers[protectedByAdvisor ? 2 : 0]].skills = ['huobei'];
    const command: Command = { type: 'army', armyId: a.id, action: 'tactic', at: b };
    const plain = applyCommand(s, command);
    assert.ok(plain.ok);
    const afterHit = plain.state.armies.enemy.troops;
    s.fires['5,4'] = { q: 5, r: 4, expires: s.turn + 2 };
    const burning = applyCommand(s, command);
    assert.ok(burning.ok);
    assert.equal(burning.state.armies.enemy.q, 5);
    assert.equal(afterHit - burning.state.armies.enemy.troops, Math.ceil(afterHit * .03 * (protectedByAdvisor ? .5 : 1)));
  }
});
check('弩兵射程、贴身弱攻、山地阻挡', () => {
  const s = arena(), a = Object.values(s.armies)[0], b = s.armies.enemy;
  a.weapon = 'bow'; b.q = 6;
  assert.equal(canAttack(s, a, b), true); s.tiles['5,4'].ground = 'mountain'; assert.equal(canAttack(s, a, b), false);
  b.q = 4; assert.equal(canAttack(s, a, b, true), false); assert.equal(canAttack(s, a, b), true);
});
check('攻击范围包含空地并遵守近远射程、山地及不可行动状态', () => {
  const s = arena(), a = Object.values(s.armies)[0];
  const empty = { q: 3, r: 5 }, distant = { q: 3, r: 6 };
  assert.equal(inAttackRange(s, a, empty), true);
  assert.equal(canAttack(s, a, empty), false, '射程内空格不能执行攻击');
  assert.equal(inAttackRange(s, a, a), false);
  assert.equal(inAttackRange(s, a, distant), false);
  a.weapon = 'bow';
  assert.equal(inAttackRange(s, a, distant), true);
  assert.equal(inAttackRange(s, a, empty), true, '弩兵允许贴身普攻');
  s.tiles[hexKey(empty)].ground = 'mountain';
  assert.equal(inAttackRange(s, a, distant), false);
  s.tiles[hexKey(empty)].ground = 'plain';
  a.ap = false;
  assert.equal(inAttackRange(s, a, distant), false);
  a.ap = true; a.morale = 0;
  assert.equal(inAttackRange(s, a, distant), false);
  a.morale = 80; a.weapon = 'supply';
  assert.equal(inAttackRange(s, a, empty), false);
});
check('部队与设施同格时按实际受击者判敌我，禁止借敌方设施攻击友军', () => {
  const s = arena(), a = Object.values(s.armies)[0], b = s.armies.enemy;
  const enemyFaction = b.faction;
  b.faction = a.faction;
  s.game.generals[b.officers[0]].faction = a.faction;
  s.facilities.target = { id: 'target', faction: enemyFaction, kind: 'depot', q: b.q, r: b.r, hp: 600, progress: 2, food: 0 };
  const before = serialize(s);
  for (const action of ['attack', 'tactic'] as const) {
    assert.equal(canAttack(s, a, b, action === 'tactic'), false, '友军脚下有敌方设施也不能攻击友军');
    const command: Command = { type: 'army', armyId: a.id, action, at: { q: b.q, r: b.r } };
    assert.ok(pendingView(s, command).error, '攻击确认卡应拒绝友军目标');
    const result = applyCommand(s, command);
    assert.equal(result.ok, false);
    assert.equal(result.state, s);
    assert.equal(serialize(s), before, '拒绝攻击不消耗行动、气力或随机流');
  }
  // 敌军占据己方设施仍是合法目标，只伤害部队，不伤害脚下设施
  b.faction = enemyFaction;
  s.game.generals[b.officers[0]].faction = enemyFaction;
  s.facilities.target.faction = a.faction;
  assert.equal(canAttack(s, a, b), true);
  const result = applyCommand(s, { type: 'army', armyId: a.id, action: 'attack', at: b });
  assert.ok(result.ok, result.message);
  assert.ok(result.state.armies[b.id].troops < b.troops);
  assert.deepEqual(result.state.facilities, s.facilities);
  // 无部队遮挡时继续按设施阵营判断
  delete s.armies[b.id];
  assert.equal(canAttack(s, a, b), false);
  s.facilities.target.faction = enemyFaction;
  assert.equal(canAttack(s, a, b), true);
});
check('入驻兵粮回城，无武将复制', () => {
  const s = deploy(copy()), a = Object.values(s.armies)[0], before = total(s);
  const r = applyCommand(s, { type: 'army', armyId: a.id, action: 'enter', at: s.cityHex.xuchang });
  assert.equal(r.ok, true, r.message); assert.equal(Object.keys(r.state.armies).length, 0); assert.equal(total(r.state), before);
  assert.equal(r.state.game.generals[a.officers[0]].cityId, 'xuchang');
});
check('英雄集结夷陵开局无主，读档后相邻陆军可直接入驻', () => {
  const s = deploy(deserialize(serialize(createTacticalGame(42, 'heroes'))));
  const army = Object.values(s.armies)[0];
  const target = s.cityHex.yiling;
  assert.equal(s.game.cities.yiling.owner, null);
  const at = neighbors(target).find(h => !s.tiles[hexKey(h)].cityId && s.tiles[hexKey(h)].ground !== 'water')!;
  army.q = at.q; army.r = at.r;
  const result = applyCommand(s, { type: 'army', armyId: army.id, action: 'enter', at: target });
  assert.ok(result.ok, result.message);
  assert.equal(result.state.game.cities.yiling.owner, army.faction);
});
check('城防破而守军未清不能占领；空城可以占领且不搬无关将领', () => {
  const s = deploy(copy()), a = Object.values(s.armies)[0], city = s.game.cities.wancheng;
  const at = neighbors(s.cityHex[city.id]).find(h => s.tiles[hexKey(h)] && !s.tiles[hexKey(h)].cityId)!;
  a.q = at.q; a.r = at.r; city.defense = 0;
  assert.equal(applyCommand(s, { type: 'army', armyId: a.id, action: 'enter', at: s.cityHex[city.id] }).ok, false);
  city.garrison = 0; city.reserve = 0; city.mix = { inf: 0, cav: 0, arc: 0, nav: 0 };
  const r = applyCommand(s, { type: 'army', armyId: a.id, action: 'enter', at: s.cityHex[city.id] });
  assert.equal(r.ok, true); assert.equal(r.state.game.cities.wancheng.owner, a.faction);
  assert.equal(r.state.game.cities.wancheng.garrison, 1000);
  assert.equal(r.state.game.generals[a.officers[0]].battleRecord?.captures, 1);
  assert.equal(s.game.generals[a.officers[0]].battleRecord, undefined);
});
check('战绩兼容旧档，保存后保留，异常计数拒绝读档', () => {
  const s = copy();
  const g = s.game.generals.caocao;
  assert.equal(g.battleRecord, undefined);
  g.battleRecord = { battles: 8, victories: 1, captures: 2 };
  assert.deepEqual(deserialize(serialize(s)).game.generals.caocao.battleRecord, g.battleRecord);
  g.battleRecord.victories = -1;
  assert.throws(() => deserialize(serialize(s)), /战绩/);
});
check('完整存档随机流恢复相同；损坏兵源/重复武将被拒绝', () => {
  const s = deploy(copy()); s.game.rng.next();
  const restored = deserialize(serialize(s)); assert.equal(restored.game.rng.next(), s.game.rng.next());
  const raw = JSON.parse(serialize(s)); raw.game.cities.xuchang.mix.inf++;
  assert.throws(() => deserialize(JSON.stringify(raw)));
});
check('旧档迁移：v1 密集布局读档即重铺，进度保留、部队设施落在合法地格', () => {
  const s = deploy(copy());
  const fireAt = neighbors(s.cityHex.xuchang).find(h => s.tiles[hexKey(h)] && !s.tiles[hexKey(h)].cityId)!;
  s.fires[hexKey(fireAt)] = { ...fireAt, expires: 9 };
  const legacy = JSON.parse(serialize(s)) as TacticalState & { version: number };
  legacy.version = 1;
  const migrated = deserialize(JSON.stringify(legacy));
  assert.equal(migrated.version, 7);
  assert.equal(migrated.width, 400); assert.equal(migrated.height, 300);
  assert.equal(migrated.game.year, s.game.year);
  assert.equal(migrated.game.cities.xuchang.mix.inf, s.game.cities.xuchang.mix.inf);
  const placed = Object.values(migrated.cityHex);
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) assert.ok(distance(placed[i], placed[j]) >= CITY_MIN_SEP, `迁移后城池间距不足${CITY_MIN_SEP}格`);
  assert.equal(Object.keys(migrated.fires).length, 0, '火势不随旧档迁移');
  for (const a of Object.values(migrated.armies)) {
    const t = migrated.tiles[hexKey(a)];
    assert.ok(t && !t.cityId, '部队必须迁至合法地格');
  }
  assert.equal(new Set(Object.values(migrated.armies).map(hexKey)).size, Object.keys(migrated.armies).length);
  assert.ok(migrated.messages.at(-1)?.includes('旧档迁移'));
});
check('城址保留剧本选址，道路经过区域地貌、跨水成桥', () => {
  const s = createTacticalGame(42);
  assert.equal(s.tiles[hexKey(s.cityHex.lingling)].ground, 'mountain', '零陵为山城');
  assert.equal(s.tiles[hexKey(s.cityHex.guiyang)].ground, 'forest', '桂阳为林城');
  assert.equal(s.tiles[hexKey(s.cityHex.changsha)].ground, 'plain', '长沙为平原城');
  assert.equal(s.tiles[hexKey(s.cityHex.jingxing)].ground, 'mountain', '虎牢关为山关');
  for (const { id: from, neighbors } of Object.values(s.game.cities)) for (const to of neighbors) {
    const a = hexPixel(s.cityHex[from]), b = hexPixel(s.cityHex[to]);
    let road = 0;
    for (let i = 0; i <= 100; i++) {
      const t = s.tiles[hexKey(pixelToHex(a.x + (b.x - a.x) * i / 100, a.y + (b.y - a.y) * i / 100))];
      if (!t || t.cityId) continue;
      assert.ok(t.road, `${from}—${to} 道路连续`);
      if (t.ground === 'water') assert.ok(t.bridge, '道路跨河形成桥');
      else if (t.base === 'plain') assert.ok(t.ground === 'plain' || t.ground === 'forest', '平原道路不长出山墙');
      road++;
    }
    assert.ok(road > 10);
  }
});
check('中国地貌：东部平原连续、四川盆地低平且四周有山', () => {
  for (const point of [[116, 37], [117, 33.5], [119.8, 32.3], [120.5, 31.3], [104.07, 30.67], [112.2, 30.2]] as const) {
    assert.equal(geographicGround(point), 'plain', `平原采样 ${point}`);
  }
  assert.equal(geographicGround([106.5, 30.5]), 'hill', '川东盆地保留低丘');
  for (const point of [[102.5, 30.7], [106, 33.6], [108.5, 31], [112.8, 38]] as const) {
    assert.equal(geographicGround(point), 'mountain', `盆缘与北方山脉 ${point}`);
  }
  assert.equal(geographicGround([118.5, 27]), 'hill', '福建保留丘陵');
  assert.equal(geographicGround([123, 30]), 'water', '东海为水域');
  for (const [name, bounds] of [['黄淮', [114, 116.5, 33.5, 36]], ['苏北', [118, 120, 32.5, 34.5]], ['长江下游', [119, 121, 30.5, 32]], ['成都', [103.8, 104.8, 30, 31.2]]] as const) {
    const tiles = Object.values(base.tiles).filter(t => {
      const [lon, lat] = tileGeo(t, base.width, base.height);
      return !t.cityId && !t.road && t.ground !== 'water' && lon >= bounds[0] && lon <= bounds[1] && lat >= bounds[2] && lat <= bounds[3];
    });
    const plains = tiles.filter(t => t.ground === 'plain').length;
    assert.ok(tiles.length > 20 && plains / tiles.length > .85, `${name}平原占比 ${plains}/${tiles.length}`);
  }
  const aroundChengdu = Object.values(base.tiles).filter(t => distance(t, base.cityHex.chengdu) <= 4 && !t.cityId && !t.road && t.ground !== 'water');
  assert.ok(aroundChengdu.filter(t => t.ground === 'plain').length / aroundChengdu.length > .85, '实际成都城周围以平原为主');
  const again = createTacticalGame(42, 'heroes');
  assert.deepEqual(again.cityHex, base.cityHex, '两个剧本共用稳定城址');
  assert.deepEqual(again.tiles, base.tiles, '两个剧本共用地貌，不受人物与势力影响');
});
check('v5 扩图迁移：城边部队与设施保持相对位置、随机与资源不变', () => {
  const s = deploy(copy());
  const a = Object.values(s.armies)[0];
  const original = serialize(s);
  const old = JSON.parse(original) as TacticalState;
  old.version = 5; old.width = 256; old.height = 192;
  // 模拟旧城整体在更小地图上的位置，部队和设施均靠城部署
  for (const city of Object.values(old.cityHex)) { city.q -= 12; city.r -= 8; }
  old.armies[a.id].q -= 12; old.armies[a.id].r -= 8;
  const site = neighbors(s.cityHex.xuchang).find(h => !armyAt(s, h) && s.tiles[hexKey(h)]?.ground !== 'water')!;
  old.facilities.camp = { ...site, q: site.q - 12, r: site.r - 8, id: 'camp', faction: a.faction, kind: 'camp', hp: 100, progress: 0, food: 30 };
  const migrated = deserialize(JSON.stringify(old));
  assert.deepEqual(migrated.cityHex, base.cityHex);
  assert.equal(hexKey(migrated.armies[a.id]), hexKey(a), '仍在原城相同方向的出征格');
  assert.equal(hexKey(migrated.facilities.camp), hexKey(site), '设施仍在原城旁');
  assert.ok(Number.isFinite(terrainCost(migrated.tiles[hexKey(migrated.armies[a.id])], migrated.armies[a.id])));
  assert.deepEqual(migrated.game.cities, s.game.cities);
  assert.equal(migrated.game.rng.snapshot(), s.game.rng.snapshot());
  assert.equal(migrated.armies[a.id].troops, a.troops);
  assert.equal(serialize(s), original, '迁移不修改源战局');
  assert.equal(serialize(deserialize(serialize(migrated))), serialize(migrated), 'v7 再读档不重复迁移');
});
check('扩图后自动档与三个手动档可同时保存，地格标记完整还原', () => {
  const dom = new JSDOM('', { url: 'http://localhost/', storageQuota: 5_000_000 });
  const s = deploy(copy());
  for (const slot of ['auto', '1', '2', '3']) saveGame(s, dom.window.localStorage, slot);
  for (const slot of ['auto', '1', '2', '3']) {
    const restored = loadGame(dom.window.localStorage, slot)!;
    assert.deepEqual(restored.tiles, s.tiles);
    assert.deepEqual(restored.armies, s.armies);
    assert.equal(restored.game.rng.snapshot(), s.game.rng.snapshot());
  }
  const raw = JSON.parse(dom.window.localStorage.getItem('fhzl_tactical_v1_auto')!);
  const first = raw.tiles.shift();
  assert.throws(() => deserialize(JSON.stringify(raw)), /地图地格编码无效/);
  raw.tiles.unshift(first);
  raw.tiles[0][0] = 99;
  assert.throws(() => deserialize(JSON.stringify(raw)), /地图地格编码无效/);
  dom.window.close();
});
check('未知版本存档被拒绝', () => {
  const raw = JSON.parse(serialize(base)); raw.version = 0;
  assert.throws(() => deserialize(JSON.stringify(raw)));
});
check('每回合完成一次月结，AI途中存档续跑完全一致', () => {
  let s = deploy(copy());
  const year = s.game.year;
  s.game.month = 11;
  for (let turn = 0; turn < 3; turn++) {
    s = applyCommand(s, { type: 'end' }).state;
    s = advanceAi(s);
    let restored = deserialize(serialize(s)), guard = 0;
    while (s.phase === 'ai' && guard++ < 600) { s = advanceAi(s); restored = advanceAi(restored); }
    assert.ok(guard < 600, 'AI 必须结束');
    assert.equal(serialize(s), serialize(restored));
    for (const c of Object.values(s.game.cities)) assert.equal(Object.values(c.mix).reduce((n, x) => n + x, 0), c.garrison);
    assert.equal(new Set(Object.values(s.armies).map(hexKey)).size, Object.keys(s.armies).length);
  }
  assert.equal(s.game.month, 2); assert.equal(s.game.year, year + 1); assert.equal(s.turn, 3);
});
check('晋升按累计功勋每月一级，仅限在任武将，己方晋升写入军报', () => {
  let s = copy();
  const officers = Object.values(s.game.generals).filter(g => g.faction === s.game.playerFaction);
  const free = Object.values(s.game.generals).find(g => !g.faction)!;
  const merits = [21, 22, 70, 70, 70];
  for (const [index, merit] of merits.entries()) {
    officers[index].rank = 'duwei';
    officers[index].merit = merit;
  }
  officers[3].captive = true;
  officers[4].rank = 'grand';
  s = applyCommand(s, { type: 'end' }).state;
  s = advanceAiBatch(s, 1000);
  assert.equal(s.phase, 'player');
  assert.deepEqual(officers.slice(0, 5).map(g => s.game.generals[g.id].rank),
    ['duwei', 'xiaowei', 'xiaowei', 'duwei', 'grand']);
  assert.equal(s.game.generals[free.id].rank, 'common');
  assert.equal(s.game.generals[officers[2].id].merit, 70);
  assert.ok(s.messages.some(line => line.includes(officers[1].name + '积功晋升校尉')));
});
check('文官靠政务积功，政治加成随官阶生效，重复操作不记功', () => {
  let s = copy();
  const g = Object.values(s.game.generals).find(g => g.name === '程昱')!;
  assert.equal(g.rank, 'civil-6');
  assert.equal(effStats(s.game, g).pol, g.pol + 6);
  g.merit = 67;
  assert.ok(actInternal(s.game, g.cityId!, 'commerce', g.id).ok);
  assert.equal(actInternal(s.game, g.cityId!, 'commerce', g.id).ok, false);
  assert.equal(g.merit, 70);
  s = advanceAiBatch(applyCommand(s, { type: 'end' }).state, 1000);
  const promoted = s.game.generals[g.id];
  assert.equal(promoted.rank, 'civil-7');
  assert.equal(effStats(s.game, promoted).pol, g.pol + 7);
});
check('文武高阶由主公任命，分设名额，满额、跳级、重复和敌将任命均被拒绝', () => {
  let s = copy();
  const [first, second, third] = Object.values(s.game.generals).filter(g => g.faction === s.game.playerFaction && g.id !== 'caocao');
  for (const g of [first, second, third]) Object.assign(g, { rank: 'civil-14', merit: 460, loyalty: 96 });
  third.rank = 'puluo';
  s = advanceAiBatch(applyCommand(s, { type: 'end' }).state, 1000);
  assert.equal(s.game.generals[first.id].rank, 'civil-14');
  const command = { type: 'promote', generalId: first.id, rankId: 'civil-15' } as const;
  assert.ok(commandError(s, { ...command, rankId: 'grand' }));
  assert.ok(commandError(s, { ...command, generalId: 'zhangjiao' }));
  const appointed = applyCommand(s, command);
  assert.ok(appointed.ok, appointed.message);
  s = appointed.state;
  assert.equal(s.game.generals[first.id].loyalty, 100);
  assert.ok(commandError(s, command));
  assert.match(commandError(s, { ...command, generalId: second.id })!, /名额已满/);
  assert.ok(applyCommand(s, { ...command, generalId: third.id, rankId: 'grand' }).ok);
  assert.equal(deserialize(serialize(s)).game.generals[first.id].rank, 'civil-15');
});
check('旧档晋阶不降低领兵能力，二次读档不重复迁移', () => {
  const old = copy();
  delete old.game.rankVersion;
  old.game.generals.caoren.rank = 'xiaowei';
  old.game.generals.caocao.rank = 'qianjiang';
  const loaded = deserialize(serialize(old));
  assert.equal(loaded.game.generals.caoren.rank, 'qianjiang');
  assert.equal(loaded.game.generals.caocao.rank, 'zhenjun');
  assert.equal(deserialize(serialize(loaded)).game.generals.caoren.rank, 'qianjiang');
});
check('月结俸禄只及诸将：主公忠诚不增不减', () => {
  let s = deploy(copy());
  s.game.cities.chenliu.garrison = 50000; // 重兵镇陈留，隔离战事
  const loyBefore = Object.fromEntries(['caocao', 'xiahuiyuan', 'caohong'].map((id) => [id, s.game.generals[id].loyalty]));
  s = applyCommand(s, { type: 'end' }).state;
  s = advanceAi(s);
  let guard = 0;
  while (s.phase === 'ai' && guard++ < 600) s = advanceAi(s);
  assert.ok(guard < 600, 'AI 必须结束');
  assert.equal(s.game.generals.caocao.loyalty, loyBefore.caocao, '月结：主公忠诚不增不减');
  assert.equal(s.game.generals.xiahuiyuan.loyalty, loyBefore.xiahuiyuan + 1, '月结：足俸诸将忠诚 +1');
  assert.equal(s.game.generals.caohong.loyalty, loyBefore.caohong + 1, '月结：足俸诸将忠诚 +1');
});
check('设施开工预付费用，施工不能被重复下令加速', () => {
  let s = deploy(copy()); const a = Object.values(s.armies)[0];
  const at = neighbors(a).find(h => s.tiles[hexKey(h)] && !s.tiles[hexKey(h)].cityId && s.tiles[hexKey(h)].ground !== 'water' && !armyAt(s, h))!;
  s.game.cities[a.home].gold = 1000;
  const command: Command = { type: 'army', armyId: a.id, action: 'build', at, facility: 'tower' };
  const result = applyCommand(s, command); assert.ok(result.ok, result.message); s = result.state;
  assert.equal(s.game.cities[a.home].gold, 600);
  assert.equal(Object.values(s.facilities)[0].progress, 0);
  s.armies[a.id].ap = true;
  const before = serialize(s);
  assert.match(applyCommand(s, command).message, /正在施工/);
  assert.equal(serialize(s), before);
});
check('鼓舞每目标每月一次，扰乱必须有军师且实际消耗气力', () => {
  const s = arena(), a = Object.values(s.armies)[0];
  const extras = Object.values(s.game.generals).filter(g => g.faction === a.faction && !a.officers.includes(g.id)).slice(0, 2);
  assert.equal(extras.length, 2);
  for (const g of extras) { g.cityId = null; a.officers.push(g.id); }
  extras[1].skills = ['qimou', 'huoji'];
  a.morale = 30;
  const rally: Command = { type: 'army', armyId: a.id, action: 'rally', at: a };
  const r = applyCommand(s, rally); assert.equal(r.ok, true); assert.equal(r.state.armies[a.id].morale, 40);
  r.state.armies[a.id].ap = true; assert.equal(applyCommand(r.state, rally).ok, false);
  const disrupt = applyCommand(s, { type: 'army', armyId: a.id, action: 'disrupt', at: s.armies.enemy });
  assert.equal(disrupt.ok, true); assert.equal(disrupt.state.armies[a.id].energy, 75);
  assert.equal(disrupt.state.armies[a.id].ap, false);
});
check('粮道被敌控制区截断；缺粮不产生负库存', () => {
  const s = arena(), a = Object.values(s.armies)[0];
  a.q = 1; a.r = 4; s.armies.enemy.q = 3; s.armies.enemy.r = 4;
  for (const t of Object.values(s.tiles)) if (t.r !== 4) t.ground = 'water';
  assert.equal(supplyConnected(s, a, { q: 6, r: 4 }), false);
  delete s.armies.enemy; assert.equal(supplyConnected(s, a, { q: 6, r: 4 }), true);
});
check('任免军师：所任覆盖自动推举，免职还归自动，他势力与未登场者不可任', () => {
  const s = copy(), before = serialize(s);
  assert.equal(factionAdvisor(s.game, 'cao')?.id, 'luzhi');
  assert.equal(applyCommand(s, { type: 'advisor', generalId: 'luzhi' }).ok, false);
  assert.equal(applyCommand(s, { type: 'advisor', generalId: 'huangfusong' }).ok, false);
  assert.equal(applyCommand(s, { type: 'advisor', generalId: 'xunyu' }).ok, false);
  assert.equal(applyCommand(s, { type: 'advisor', generalId: 'caocao' }).ok, false);
  assert.equal(applyCommand(s, { type: 'advisor', generalId: null }).ok, false);
  assert.equal(serialize(s), before);
  const r = applyCommand(s, { type: 'advisor', generalId: 'xiahoudun' });
  assert.equal(r.ok, true, r.message);
  assert.equal(r.state.game.factions.cao.advisorId, 'xiahoudun');
  assert.equal(factionAdvisor(r.state.game, 'cao')?.id, 'xiahoudun');
  assert.equal(applyCommand(r.state, { type: 'advisor', generalId: 'xiahoudun' }).ok, false);
  const d = applyCommand(r.state, { type: 'advisor', generalId: null });
  assert.equal(d.ok, true, d.message);
  assert.equal(d.state.game.factions.cao.advisorId, undefined);
  assert.equal(factionAdvisor(d.state.game, 'cao')?.id, 'luzhi');
});
check('伏兵掩护出击，无双横扫相邻敌军，护卫保护相邻友军免受夹击', () => {
  const s = arena(), [a, b] = Object.values(s.armies);
  s.game.generals[a.officers[0]].skills = ['wushuang', 'fubing'];
  s.game.generals[b.officers[0]].skills = [];
  s.tiles[hexKey(a)].ground = 'forest';
  const side = { ...b, id: 'side', r: 3, officers: ['dianwei'] };
  s.armies.side = side;
  s.armies.flank = { ...a, id: 'flank', q: 5 };
  assert.doesNotMatch(attackPreview(s, a, b), /夹击/);
  side.morale = 0;
  assert.match(attackPreview(s, a, b), /夹击/);
  side.morale = 80;
  assert.match(attackPreview(s, a, b), /伏兵.*无双/);
  resolveAttack(s, a, b, false);
  assert.ok(side.troops < 3000);
  assert.equal(a.troops, 3000);
  assert.equal(b.counter, true);
});
check('破阵可突破步阵，审势只在兵少时稳住阵位', () => {
  for (const fewer of [false, true]) {
    const s = arena(), [a, b] = Object.values(s.armies);
    s.game.generals[a.officers[0]].skills = ['pozhen'];
    b.officers = ['xuhuang', 'zhangfei', 'chengong'];
    if (fewer) b.troops--;
    assert.match(attackPreview(s, a, b, true), fewer ? /审势/ : /破阵/);
    resolveAttack(s, a, b, true);
    assert.equal(b.q, fewer ? 4 : 5);
  }
});
check('水袭封锁岸军反击，骁勇与奋威只在击溃主目标时触发', () => {
  const s = arena(), [a, b] = Object.values(s.armies);
  a.weapon = 'ship'; s.tiles[hexKey(a)].ground = 'water';
  s.game.generals[a.officers[0]].skills = ['shuixi'];
  b.q++;
  resolveAttack(s, a, b, false);
  assert.equal(b.counter, false);
  for (const lethal of [false, true]) {
    const trial = arena(), [attacker, target] = Object.values(trial.armies);
    trial.game.generals[attacker.officers[0]].skills = ['xiaoyong', 'fenwei'];
    trial.armies.near = { ...target, id: 'near', r: 3, officers: ['dianwei'] };
    if (lethal) target.troops = 1;
    resolveAttack(trial, attacker, target, true);
    assert.equal(attacker.energy, lethal ? 100 : 80);
    assert.equal(trial.armies.near.counter, !lethal);
  }
});
check('协谋只借邻队军师本人掌握的计略，消耗施计方行动', () => {
  const s = arena(), [a] = Object.values(s.armies);
  a.officers = ['guanyu', 'zhangfei', 'pangtong'];
  const ally = { ...a, id: 'ally', q: 2, officers: ['sunce', 'ganning', 'zhouyu'] };
  s.armies.ally = ally;
  const cmd: Command = { type: 'army', armyId: a.id, action: 'fire', at: { q: 3, r: 3 } };
  assert.equal(moreBlock(s, a, 'fire'), null);
  const r = applyCommand(s, cmd);
  assert.ok(r.ok, r.message);
  assert.ok(r.state.fires['3,3']);
  assert.ok(r.state.armies.ally.ap && !r.state.armies[a.id].ap);
  ally.disrupted = 1;
  assert.ok(commandError(s, cmd));
  ally.disrupted = 0; ally.q--;
  assert.ok(moreBlock(s, a, 'fire'));
});
check('固守抵御攻城战法，乡勇仅在有藏兵时射击第二支敌军', () => {
  const s = arena(), [a, b] = Object.values(s.armies);
  const c = s.game.cities.xuchang, officer = s.game.generals.caohong;
  Object.assign(officer, { cityId: c.id, faction: c.owner, debutYear: 180, skills: ['gushou', 'xiangyong'] });
  const at = { q: 5, r: 4 };
  s.tiles[hexKey(at)].cityId = c.id; s.cityHex[c.id] = at;
  c.defense = 300; b.weapon = 'ram';
  assert.match(attackPreview(s, b, at, true), /固守/);
  resolveAttack(s, b, at, true);
  assert.equal(c.defense, 200);
  delete s.armies[a.id];
  s.armies.second = { ...b, id: 'second', r: 5, weapon: 'horse' };
  s.phase = 'ai'; s.aiPrepared = true; s.aiArmyIds = [];
  c.reserve = 0;
  assert.equal(advanceAi(s).armies.second.troops, 3000);
  c.reserve = 100;
  assert.ok(advanceAi(s).armies.second.troops < 3000);
});
check('抚众保欠俸忠诚，赈济防断粮逃散，屯田春收只计一次', () => {
  const s = copy(), c = s.game.cities.xuchang;
  s.phase = 'ai'; s.aiPrepared = true; s.aiArmyIds = [];
  const g = s.game.generals.caohong, other = s.game.generals.xiahuiyuan;
  for (const officer of [g, other]) Object.assign(officer, { cityId: c.id, faction: c.owner, debutYear: 180, loyalty: 70, skills: [] });
  c.gold = c.food = 0; s.game.month = 1;
  const normal = advanceAi(s);
  assert.ok(normal.game.cities[c.id].garrison < c.garrison);
  assert.equal(normal.game.generals[g.id].loyalty, 67);
  g.skills = ['fuzhong', 'jizhen'];
  const protectedCity = advanceAi(s);
  assert.equal(protectedCity.game.cities[c.id].garrison, c.garrison);
  assert.equal(protectedCity.game.generals[other.id].loyalty, 70);
  s.game.month = 3; c.food = 10000; c.agriculture = 500;
  const ordinary = advanceAi(s).game.cities[c.id].food;
  g.skills = ['tuntian']; other.skills = ['tuntian'];
  assert.equal(advanceAi(s).game.cities[c.id].food, ordinary + 500);
});
check('横刀与喝阵按武力和兵种判定战法暴击，不叠加也不借用友将武力', () => {
  const s = arena(), [a, b] = Object.values(s.armies);
  a.officers = ['guanyu', 'zhangfei', 'zhouyu'];
  b.officers = ['caocao', 'xiahoudun'];
  const g = s.game.generals.guanyu, deputy = s.game.generals.zhangfei;
  for (const id of [...a.officers, ...b.officers]) {
    s.game.generals[id].skills = [];
    s.game.generals[id].war = 80;
  }
  g.war = 90;
  for (const weapon of ['spear', 'halberd', 'horse', 'bow', 'ship', 'catapult'] as const) {
    a.weapon = weapon;
    for (const id of ['hengdao', 'hezhen']) {
      g.skills = [];
      const ordinary = damage(s, a, b, true);
      const normalAttack = damage(s, a, b);
      g.skills = [id];
      const eligible = id === 'hengdao' || weapon === 'spear' || weapon === 'halberd';
      assert.equal(!!tacticCritical(s, a, b, true), eligible);
      assert.equal(tacticCritical(s, a, b, false), '');
      assert.equal(damage(s, a, b), normalAttack, '普攻不暴击');
      assert.ok(Math.abs(damage(s, a, b, true) - ordinary * (eligible ? 1.5 : 1)) <= 1);
    }
  }
  a.weapon = 'halberd';
  g.skills = ['hengdao'];
  deputy.war = 99;
  const single = damage(s, a, b, true);
  g.skills = ['hengdao', 'hezhen'];
  deputy.skills = ['hezhen']; deputy.war = 99;
  assert.equal(damage(s, a, b, true), single, '双特技、双武将都不叠加倍率');
  deputy.skills = [];
  for (const war of [79, 80]) {
    g.war = war;
    assert.equal(tacticCritical(s, a, b, true), '', '低于或等于敌军武力不暴击，也不能借友将武力');
  }
  g.war = 90;
  s.game.generals.xiahoudun.war = 90;
  assert.equal(tacticCritical(s, a, b, true), '', '敌方副将参与部队武力');
  s.game.generals.xiahoudun.war = 80;
  g.skills = [];
  s.game.generals.zhouyu.skills = ['hengdao', 'hezhen'];
  s.game.generals.zhouyu.war = 100;
  assert.equal(tacticCritical(s, a, b, true), '', '军师席不触发战将特技');
  deputy.skills = ['hezhen'];
  assert.equal(tacticCritical(s, a, b, true), '喝阵', '副将席可提供暴击');
});
check('战法暴击预览与实战一致，波及目标独立判断，原封反击效果取消', () => {
  for (const id of ['hengdao', 'hezhen']) {
    const s = arena(), [a, b] = Object.values(s.armies);
    const g = s.game.generals[a.officers[0]], enemy = s.game.generals[b.officers[0]];
    a.weapon = 'halberd'; g.skills = [id]; g.war = 99;
    enemy.skills = []; enemy.war = 80;
    const extra = { ...b, id: 'extra', q: 3, r: 5, officers: ['lvbu'] };
    s.game.generals.lvbu.war = 100;
    s.game.generals.lvbu.skills = [];
    s.armies.extra = extra;
    assert.equal(tacticCritical(s, a, extra, true), '');
    const before = serialize(s);
    assert.match(attackPreview(s, a, b, true), /暴击/);
    assert.match(attackPreview(s, a, b, true), /可能反击/);
    assert.doesNotMatch(attackPreview(s, a, b), /暴击|避反击/);
    assert.equal(serialize(s), before, '预览不修改随机源或战局');
    const primaryLoss = damage(s, a, b, true);
    const extraLoss = Math.round(damage(s, a, extra, true, true) * .5);
    const troops = b.troops, extraTroops = extra.troops;
    s.game.rng.range = () => 1;
    resolveAttack(s, a, b, true);
    assert.equal(troops - b.troops, primaryLoss);
    assert.equal(extraTroops - extra.troops, extraLoss);
    assert.ok(a.troops < 3000, '暴击后仍会受到正常反击');
    assert.ok(s.messages.some(line => line.includes('暴击')));
  }
});
check('破围只避开本次反击，猛烈能为后续友军封反击', () => {
  for (const id of ['powei', 'menglie']) {
    const s = arena(), [a, b] = Object.values(s.armies);
    const g = s.game.generals[a.officers[0]], enemy = s.game.generals[b.officers[0]];
    g.skills = [id]; enemy.skills = ['buzhen'];
    g.war = enemy.war = 85;
    assert.match(attackPreview(s, a, b), /可能反击/);
    enemy.war--; b.troops++;
    const seal = id === 'menglie';
    const before = serialize(s);
    assert.match(attackPreview(s, a, b, seal), /无反击/);
    assert.equal(serialize(s), before);
    resolveAttack(s, a, b, seal);
    assert.equal(a.troops, 3000);
    assert.equal(b.counter, !seal);
    assert.equal(b.q, 4);
  }
});
check('驰突追位避开火格，铁骑和锦帆普攻推敌，步阵可挡', () => {
  for (const id of ['chitu', 'tieqi', 'jinfan']) for (const blocked of [false, true]) {
    const s = arena(), [a, b] = Object.values(s.armies);
    a.weapon = id === 'jinfan' ? 'ship' : 'horse';
    s.game.generals[a.officers[0]].skills = [id];
    s.game.generals[b.officers[0]].skills = blocked && id !== 'chitu' ? ['buzhen'] : [];
    if (blocked && id === 'chitu') s.fires[hexKey(b)] = { q: b.q, r: b.r, expires: s.turn + 2 };
    resolveAttack(s, a, b, id === 'chitu');
    assert.equal(b.q, blocked && id !== 'chitu' ? 4 : 5);
    assert.equal(a.q, id === 'chitu' && !blocked ? 4 : 3);
  }
});
check('穿杨越山，连弩只波及射程内的相邻敌军', () => {
  const s = arena(), [a, b] = Object.values(s.armies);
  a.weapon = 'bow'; b.q++;
  s.tiles['4,4'].ground = 'mountain';
  const g = s.game.generals[a.officers[0]];
  g.skills = [];
  assert.equal(canAttack(s, a, b), false);
  g.skills = ['chuanyang', 'liannu'];
  assert.equal(canAttack(s, a, b), true);
  const other = { ...b, id: 'other', r: 3 };
  s.armies.other = other;
  assert.match(attackPreview(s, a, b), /连弩/);
  resolveAttack(s, a, b, false);
  assert.ok(other.troops < 3000 && other.troops > b.troops);
});
check('飞驰只在主将位免除脱离消耗，赤焰只引燃相邻可燃空地，明心优先于观星', () => {
  const s = arena(), [a, b] = Object.values(s.armies);
  a.officers = ['lvbu', 'guanyu', 'zhouyu'];
  b.officers = ['zhangfei', 'zhaoyun', 'zhugeliang'];
  const cost = reachable(s, a).get('2,4')!.cost;
  a.officers = ['guanyu', 'lvbu', 'zhouyu'];
  assert.equal(reachable(s, a).get('2,4')!.cost, cost + 1);
  s.tiles['5,4'].ground = 'water';
  s.tiles['4,5'].road = true;
  assert.equal(fireSpread(s, a, b).length, 3);
  assert.equal(ignitionRate(s, a, b), .03);
  s.game.generals.zhugeliang.skills = ['huobei'];
  assert.equal(ignitionRate(s, a, b), .015);
  s.game.generals.zhouyu.skills = ['guanxing', 'qimou'];
  s.game.generals.zhugeliang.int = 50;
  assert.equal(strategyChance(s, a, b, 'disrupt'), 0);
  assert.match(commandError(s, { type: 'army', armyId: a.id, action: 'disrupt', at: b })!, /识破/);
  s.game.generals.zhaoyun.skills = [];
  assert.equal(strategyChance(s, a, b, 'disrupt'), 1);
  s.game.generals.zhouyu.skills = ['shenji', 'qimou'];
  assert.equal(strategyChance(s, a, b, 'disrupt'), 1);
  s.game.generals.zhouyu.skills = ['shenji'];
  const disrupt: Command = { type: 'army', armyId: a.id, action: 'disrupt', at: b };
  assert.equal(commandError(s, disrupt), null);
  b.counter = false;
  assert.equal(commandError(s, disrupt), null);
  assert.equal(strategyChance(s, a, b, 'disrupt'), 1);
});
check('计略特技只判免疫、识破与必成，覆盖同智力和错误席位', () => {
  const s = arena(), [a, b] = Object.values(s.armies);
  a.officers = ['lvbu', 'guanyu', 'zhouyu'];
  b.officers = ['zhangfei', 'zhaoyun', 'zhugeliang'];
  for (const id of [...a.officers, ...b.officers]) s.game.generals[id].skills = [];
  s.game.generals.zhouyu.int = 90;
  s.game.generals.zhugeliang.int = 80;
  s.game.generals.zhouyu.skills = ['guanxing', 'shenji'];
  for (const action of ['fire', 'discord', 'disrupt'] as const) {
    assert.equal(strategyChance(s, a, b, action), 1);
    s.game.generals.zhaoyun.skills = ['mingxin'];
    assert.equal(strategyChance(s, a, b, action), 0);
    s.game.generals.zhaoyun.skills = [];
    s.game.generals.zhugeliang.skills = ['liaodi'];
    s.game.generals.zhugeliang.int = 90;
    assert.equal(strategyChance(s, a, b, action), 0);
    s.game.generals.zhugeliang.int = 91;
    assert.equal(strategyChance(s, a, b, action), 0);
    s.game.generals.zhugeliang.int = 80;
    assert.equal(strategyChance(s, a, b, action), 1);
  }
  s.game.generals.zhugeliang.skills = ['zhenxin'];
  assert.equal(strategyChance(s, a, b, 'discord'), 0);
  s.game.generals.zhugeliang.skills = ['guanxing'];
  s.game.generals.zhugeliang.int = 99;
  assert.equal(strategyChance(s, a, b, 'disrupt'), 1, '观星不再提供反制');
  b.immunity = 1;
  assert.equal(strategyChance(s, a, b, 'disrupt'), 0);
  b.immunity = 0;
  s.game.generals.zhouyu.skills = [];
  s.game.generals.lvbu.skills = ['guanxing', 'shenji'];
  assert.ok(strategyChance(s, a, b, 'disrupt') < 1, '军师特技不从战将席生效');
  s.game.generals.zhugeliang.skills = ['mingxin'];
  assert.ok(strategyChance(s, a, b, 'disrupt') > 0, '明心不从军师席生效');
});
check('疾行、丛战与燎原改变行军与火期', () => {
  const speed = arena(), sa = Object.values(speed.armies)[0];
  const baseMp = armyMp(speed, sa.faction, sa.weapon, sa.officers);
  speed.game.generals[sa.officers[0]].skills.push('jixing');
  assert.equal(armyMp(speed, sa.faction, sa.weapon, sa.officers), baseMp + 1);

  const woods = arena(), wa = Object.values(woods.armies)[0];
  woods.tiles['2,4'].ground = 'forest';
  const cost = reachable(woods, wa, 6).get('2,4')!.cost;
  woods.game.generals[wa.officers[0]].skills.push('congzhan');
  assert.equal(reachable(woods, wa, 6).get('2,4')!.cost, cost - 1);

  const fireSetup = (skills: string[]) => {
    const s = arena(), a = Object.values(s.armies)[0], b = s.armies.enemy;
    const extras = Object.values(s.game.generals).filter(g => g.faction === a.faction && !a.officers.includes(g.id)).slice(0, 2);
    a.officers.push(extras[0].id, extras[1].id);
    extras[1].skills = ['huoji', ...skills];
    const chance = strategyChance(s, a, b);
    const at = neighbors(a).find(h => s.tiles[hexKey(h)] && !s.tiles[hexKey(h)].cityId && !armyAt(s, h))!;
    const r = applyCommand(s, { type: 'army', armyId: a.id, action: 'fire', at });
    assert.equal(r.ok, true, r.message);
    return { chance, expires: Object.values(r.state.fires)[0].expires };
  };
  const normal = fireSetup([]); const inspired = fireSetup(['liaoyuan']);
  assert.equal(inspired.chance, normal.chance);
  assert.equal(inspired.expires, normal.expires + 1);
});
check('出征拒绝字符串坐标且不消耗兵粮政令', () => {
  const s = copy(), city = s.game.cities.xuchang;
  const officer = Object.values(s.game.generals).find(g => g.cityId === city.id && !g.acted && g.faction === city.owner)!;
  const at = deployTiles(s, city.id, 'spear')[0];
  const before = serialize(s);
  for (const axis of ['q', 'r'] as const) {
    const malformed = { ...at, [axis]: String(at[axis]) } as unknown as typeof at;
    const result = applyCommand(s, { type: 'deploy', cityId: city.id, officers: [officer.id], troops: 1000, food: 60, weapon: 'spear', at: malformed });
    assert.equal(result.ok, false, `${axis} 字符串不能通过格子键比较后写入部队`);
    assert.equal(result.state, s);
    assert.equal(serialize(s), before);
  }
});
check('训兵拒绝原型属性兵种且保持兵源资源不变', () => {
  const s = copy(), before = serialize(s);
  for (const troop of ['unknown', 'toString', 'constructor', '__proto__']) {
    const command = { type: 'internal', cityId: 'xuchang', action: 'train', troop } as Command;
    const result = applyCommand(s, command);
    assert.equal(result.ok, false, `${troop} 不是兵种`);
    assert.equal(result.state, s);
    assert.equal(serialize(s), before);
  }
  const result = applyCommand(s, { type: 'internal', cityId: 'xuchang', action: 'train', troop: 'cav' });
  assert.equal(result.ok, false, '统一兵员不再付费改练兵种');
  assert.equal(serialize(s), before);
});
console.log(`\n${checks} tactical checks passed`);
