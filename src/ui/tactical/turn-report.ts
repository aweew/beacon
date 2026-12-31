import { entityText } from '../entity-text';
import type { TacticalState } from '../../core/tactical/types';
import { escapeHtml } from '../labels';
import { visibleEvents } from './event-log';
import { monthScroll } from './season';

/** 只保留月报需要的开局数值，不复制地形或影响核心结算 */
export const captureTurnReport = (state: TacticalState, isResumed = false) => {
  const fid = state.game.playerFaction;
  const cities = Object.values(state.game.cities).filter(city => city.owner === fid);
  const armies = Object.values(state.armies).filter(army => army.faction === fid);
  return {
    isResumed,
    gold: cities.reduce((sum, city) => sum + city.gold, 0),
    food: cities.reduce((sum, city) => sum + city.food, 0),
    troops: cities.reduce((sum, city) => sum + city.garrison + city.reserve, 0) + armies.reduce((sum, army) => sum + army.troops, 0),
    skill: state.realm.skill,
    owners: Object.fromEntries(Object.values(state.game.cities).map(city => [city.id, city.owner])),
    events: [] as string[],
  };
};

export type TurnReport = ReturnType<typeof captureTurnReport>;

/** 按批次收集新军情，避免有界日志在长回合中挤掉先前要闻 */
export const collectTurnEvents = (report: TurnReport, before: readonly string[], after: readonly string[]): void => {
  const known = new Set(before);
  report.events.push(...after.filter(message => !known.has(message)));
};

/** 月报展示真实净变化及本回合要闻；收成、换季合并展示，不另开横卷 */
export const renderTurnReport = (state: TacticalState, before: TurnReport): string => {
  const after = captureTurnReport(state);
  const scroll = monthScroll(state.game);
  const metrics = [['府库金钱', after.gold, before.gold], ['城储粮草', after.food, before.food],
    ['我方总兵力', after.troops, before.troops], ['技巧值', after.skill, before.skill]] as const;
  const changes = Object.values(state.game.cities).filter(city => before.owners[city.id] !== city.owner).map(city => {
    const previous = before.owners[city.id];
    return `${city.name}：${previous ? state.game.factions[previous]?.name ?? previous : '无主'} → ${city.owner ? state.game.factions[city.owner]?.name ?? city.owner : '无主'}`;
  });
  const events = [...new Set(visibleEvents(before.events).map(message => message
    .replace(/^第 \d+ (?:回合|旬) · /, '')
    .replace(/四月收金[。]?|十月收粮[。]?/g, '').trim())
    .filter(message => message && !/月结，技巧值/.test(message)))];
  const ownCities = Object.values(state.game.cities).filter(city => city.kind === 'city' && city.owner === state.game.playerFaction).length;
  const forces = new Set(Object.values(state.game.cities).filter(city => city.owner).map(city => city.owner));
  Object.values(state.armies).forEach(army => forces.add(army.faction));
  return `<h1>天下大事</h1><div class="turn-report-date">${state.game.year} 年 · ${state.game.month} 月 · 敌军行动结束</div>
    <div class="turn-report-body">
      ${scroll ? `<p class="turn-report-season">${escapeHtml(scroll.note)}</p>` : ''}
      <section><h2>我方月结</h2><dl class="turn-report-metrics">${metrics.map(([label, value, previous]) => {
        const delta = value - previous;
        return `<div><dt>${label}</dt><dd>${value.toLocaleString('zh-CN')}<span>${delta > 0 ? '+' : ''}${delta.toLocaleString('zh-CN')}</span></dd></div>`;
      }).join('')}</dl><p class="turn-report-note">${before.isResumed ? '从敌军阶段存档恢复，仅统计恢复后的变化与要闻。' : '与结束回合前相比的净变化。'}含收成、俸禄、耗粮、补给、战损和据点得失；城储粮草不含部队携粮。</p></section>
      <section><h2>天下局势</h2><p>现存 ${forces.size} 方势力 · 我方据有 ${ownCities} 座城池</p>
        ${changes.length ? `<ul>${changes.map(text => `<li>${entityText(text)}</li>`).join('')}</ul>` : '<p class="turn-report-note">本回合城池、关隘与港口归属未变。</p>'}</section>
      <section><h2>本回合要闻${events.length ? ` · ${events.length}` : ''}</h2>${events.length
        ? `<ul>${events.map(text => `<li>${entityText(text)}</li>`).join('')}</ul>`
        : '<p class="turn-report-note">本回合暂无新增军情与人物消息。</p>'}</section>
    </div><footer class="turn-report-hint">5 秒后自动收卷 · 点击任意位置关闭</footer>`;
};

/** 展开月结画卷；点击任意位置只收卷，避免误触底层军令，返回生命周期清理函数 */
export const mountTurnReport = (root: HTMLElement, state: TacticalState, report: TurnReport): (() => void) => {
  const document = root.ownerDocument;
  const banner = document.createElement('aside');
  banner.className = 'turn-report';
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-label', '天下大事');
  banner.innerHTML = renderTurnReport(state, report);
  root.append(banner);
  /** 收卷时同时释放计时器和全局监听 */
  const close = (): void => {
    clearTimeout(timer);
    banner.remove();
    document.removeEventListener('click', dismiss, true);
    document.removeEventListener('pointerdown', blockPointer, true);
    document.removeEventListener('keydown', handleKey, true);
  };
  /** 阻止底层地图在点击收卷前开始拖动或选中 */
  const blockPointer = (event: Event): void => { event.stopImmediatePropagation(); };
  /** 消费本次点击，收卷后下一次点击恢复正常操作 */
  const dismiss = (event: Event): void => {
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  };
  /** 支持键盘提前收卷 */
  const handleKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') dismiss(event);
  };
  const timer = setTimeout(close, 5000);
  document.addEventListener('click', dismiss, true);
  document.addEventListener('pointerdown', blockPointer, true);
  document.addEventListener('keydown', handleKey, true);
  return close;
};
