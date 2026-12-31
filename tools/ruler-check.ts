import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createNewGame, factionCities } from '../src/core/engine';
import { createTacticalGame } from '../src/core/tactical/world';
import { loadGame } from '../src/core/tactical/state';
import { homeCity } from '../src/ui/tactical/rulers';

for (const scenario of ['classic', 'heroes'] as const) {
  const factions = Object.keys(createNewGame(undefined, scenario).factions);
  assert.equal(factions.length, scenario === 'heroes' ? 32 : 17);
  for (const id of factions) {
    const { game, realm } = createTacticalGame(undefined, scenario, id);
    const cities = factionCities(game, id);
    if (scenario === 'heroes') assert.equal(cities.length, ['cao', 'yuan'].includes(id) ? 2 : 1, id + '开局城数');
    assert.equal(game.playerFaction, id);
    assert.equal(homeCity(game)?.owner, id);
    assert.equal(cities.reduce((sum, city) => sum + city.gold, 0), 1500);
    if (id === 'liu') assert.equal(homeCity(game)?.id, scenario === 'heroes' ? 'jiangling' : 'xiaopei');
    assert.equal(game.stats.maxCities, cities.length);
    assert.equal(realm.ap, cities.length + 3);
    assert.ok(game.log.some(entry => entry.text.includes('你执掌' + game.factions[id].name)));
  }
}
assert.throws(() => createTacticalGame(1, 'classic', 'han'), /无法开局/);
assert.throws(() => createTacticalGame(1, 'classic', 'invalid'), /无法开局/);

const dom = new JSDOM('<main></main>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const name of ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node', 'HTMLInputElement']) {
  (globalThis as Record<string, unknown>)[name] = (dom.window as unknown as Record<string, unknown>)[name];
}
const { TacticalController } = await import('../src/ui/tactical/game');
const root = document.querySelector('main')!;
const storage = dom.window.localStorage;
/** 通过选将弹窗和设置菜单操作战局。 */
const click = (selector: string) => root.querySelector<HTMLElement>(selector)!.click();
const first = new TacticalController(root, undefined, 'choose');
/** 两个剧本和重开入口都只展示有君主的势力。 */
const checkChoices = (hasLvbu = false) => {
  assert.equal(root.querySelector('input[name=scenario]:checked')?.getAttribute('value'), hasLvbu ? 'heroes' : 'classic');
  assert.equal(root.querySelectorAll('dialog[open] input[name=ruler]').length, hasLvbu ? 32 : 17);
  assert.equal(!!root.querySelector('input[value=lvbu]'), hasLvbu);
  assert.equal(root.querySelector('input[value=han]'), null);
  assert.ok(root.querySelector('input[name=ruler]:checked'));
};
checkChoices(true);
click('input[value=classic]');
checkChoices();
click('input[value=liu]');
assert.equal(loadGame(storage), null);
click('#tac-new-confirm');
assert.equal(loadGame(storage)?.game.playerFaction, 'liu');
assert.equal(root.querySelector('.fac b')?.textContent, '刘备');
assert.equal(root.querySelector('.turn-stamp')?.textContent, '第1回合');
assert.ok(root.querySelector('.lord-portrait image[data-portrait-art]'));
assert.equal(root.querySelectorAll('.tac-command-sheet:not([hidden])').length, 0, '新局军令菜单默认收起');
click('[data-cat=city]');
assert.equal(root.querySelectorAll('#tac-group-city:not([hidden]) [data-internal]').length, 4);
click('[data-cat=city]');
assert.equal(root.querySelectorAll('#realm-city-list [data-city-thumbnail]').length, 2);
assert.equal(root.querySelector('[data-realm-city="xiaopei"] .realm-rank')?.textContent, '2级');
assert.equal(root.querySelector('[data-realm-city="xiapi"] .realm-rank')?.textContent, '1级');
assert.ok(root.querySelector('#tac-hint:empty'), '开局和续局不占用军情栏');
click('[data-ui=new]');
checkChoices(true);
assert.ok(root.querySelector('input[value=liu]:checked'));
click('input[value=lvbu]');
click('input[value=classic]');
checkChoices();
click('input[value=heroes]');
click('input[value=sun]');
click('footer [data-ui=close-dialog]');
assert.equal(loadGame(storage)?.game.playerFaction, 'liu');
assert.equal(loadGame(storage)?.game.scenario, 'classic');
assert.equal(window.location.search, '?scenario=classic');
first.destroy();
const resumed = new TacticalController(root, undefined, 'choose');
assert.equal(root.querySelector('dialog[open]'), null);
assert.equal(root.querySelector('.fac b')?.textContent, '刘备');
assert.ok(root.querySelector('#tac-hint:empty'), '开局和续局不占用军情栏');
click('[data-ui=new]');
click('input[value=classic]');
click('input[value=huangjin]');
click('#tac-new-confirm');
assert.equal(root.querySelector('.fac b')?.textContent, '张角');
assert.equal(loadGame(storage)?.game.playerFaction, 'huangjin');
resumed.destroy();
const heroes = new TacticalController(root, 'heroes', 'choose');
assert.ok(root.querySelector('dialog[open] a'));
assert.equal(loadGame(storage)?.game.playerFaction, 'huangjin');
checkChoices(true);
click('input[value=lvbu]');
click('#tac-new-confirm');
assert.equal(loadGame(storage)?.game.scenario, 'heroes');
assert.equal(loadGame(storage)?.game.playerFaction, 'lvbu');
assert.equal(root.querySelector('.fac b')?.textContent, '吕布');
assert.equal(window.location.search, '?scenario=heroes');
click('[data-ui=new]');
click('input[value=classic]');
checkChoices();
click('#tac-new-confirm');
assert.equal(loadGame(storage)?.game.scenario, 'classic');
assert.equal(window.location.search, '?scenario=classic');
heroes.destroy();
dom.window.close();
console.log('双剧本全部势力开局、重选、取消、自动续玩与剧本切换通过');
