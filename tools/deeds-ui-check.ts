import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createNewGame } from '../src/core/engine';
import { AWARDS, PRESTIGE_TITLES } from '../src/core/awards';
import { renderDeedsPanel } from '../src/ui/panels/deeds';

const dom = new JSDOM('<main></main>');
const body = dom.window.document.querySelector('main')!;
const state = createNewGame(42);
const meta = { runs: 1, bestCities: 2, bestPrestige: 0 };
renderDeedsPanel(body, state, new Set(), meta);
assert.equal(body.querySelectorAll('.aw-desc').length, AWARDS.length);
for (const award of AWARDS) assert.ok(body.textContent!.includes(award.desc), '触屏可直接读到达成条件');
assert.equal(body.querySelectorAll('.aw-status').length, AWARDS.length);
assert.ok(body.querySelector('.aw-reward')!.textContent!.includes('奖励威望'));
for (const prestige of [0, 119, 120, 319, 320, 2799, 2800, 5000]) {
  state.prestige = prestige;
  const before = JSON.stringify(state);
  renderDeedsPanel(body, state, new Set(['first_battle']), meta);
  const bar = body.querySelector('[role="progressbar"]')!;
  const value = Number(bar.getAttribute('aria-valuenow'));
  assert.ok(value >= 0 && value <= 100);
  const next = PRESTIGE_TITLES.find(title => title.at > prestige);
  assert.ok(bar.getAttribute('aria-valuetext')!.includes(next ? `还差${(next.at - prestige).toLocaleString('en-US')}` : '已达最高称号'));
  assert.equal(body.querySelector('.award.on .aw-status')!.textContent, '已达成');
  assert.match(body.querySelector('.award.on .aw-reward')!.textContent!, /已获威望 \+20/);
  assert.equal(JSON.stringify(state), before);
}
dom.window.close();
console.log('deeds-ui-check: 条件与奖励可见、已达成状态、晋升临界值及最高称号、渲染只读通过');
