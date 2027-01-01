import { entityText } from '../entity-text';
import type { TacticalState } from '../../core/tactical/types';
import { escapeHtml } from '../labels';
import { visibleEvents } from './event-log';
import { monthlyArmyFood } from '../../core/tactical/turn';
import { armyName } from '../../core/tactical/combat';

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
    population: cities.reduce((sum, city) => sum + city.population, 0),
    cityTroops: Object.fromEntries(cities.map(city => [city.id, city.garrison + city.reserve])),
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

/** 将实际变动写为带符号的完整数值 */
const signed = (value: number): string => `${value > 0 ? '+' : ''}${value.toLocaleString('zh-CN')}`;

/** 回合战报只展示实际收支、归属变化和当前需要处理的军情 */
export const renderTurnReport = (state: TacticalState, before: TurnReport): string => {
  const after = captureTurnReport(state);
  const events = [...new Set(visibleEvents(before.events).map(message => message
    .replace(/^第 \d+ (?:回合|旬) · /, '')
    .replace(/(?<!我方)(?:四月收金|十月收粮)(?:。|$)/g, '').trim()).filter(Boolean))];
  const ledger = events.join('\n');
  const income = ledger.match(/金钱收入 \+(\d+)，粮草收入 \+(\d+)；驻军实耗 (\d+) 粮，部队实耗 (\d+) 粮，缺粮 (\d+)；补给转运 (\d+)/);
  const salary = ledger.match(/俸禄实付 (\d+) 金，欠俸 (\d+) 金；人口 ([+-]\d+) 人/);
  const harvest = events.filter(message => /^我方(?:十月收粮|四月收金)/.test(message));
  const changes = Object.values(state.game.cities).filter(city => before.owners[city.id] !== city.owner).map(city => {
    const previous = before.owners[city.id];
    return `${city.name}：${previous ? state.game.factions[previous]?.name ?? previous : '无主'} → ${city.owner ? state.game.factions[city.owner]?.name ?? city.owner : '无主'}`;
  });
  const alerts: string[] = [];
  for (const city of Object.values(state.game.cities).filter(city => city.owner === state.game.playerFaction)) {
    if (city.food === 0 && city.garrison + city.reserve > 0) {
      const lost = before.owners[city.id] === city.owner ? (before.cityTroops[city.id] ?? 0) - city.garrison - city.reserve : 0;
      alerts.push(`${city.name}粮仓已空${lost > 0 ? `，本回合驻兵净减 ${lost} 人` : `，驻兵 ${city.garrison + city.reserve} 人`}，需补充粮草`);
    }
  }
  for (const army of Object.values(state.armies).filter(army => army.faction === state.game.playerFaction)) {
    const need = monthlyArmyFood(state, army);
    if (need > 0 && army.food < need) alerts.push(`${armyName(state, army)}携粮 ${army.food}，不足一月所需 ${need}，需接通粮道`);
  }
  if (salary && +salary[2] > 0) alerts.push(`本月欠俸 ${salary[2]} 金，需补充府库以稳定军心`);
  const news = events.filter(message => !/^我方(?:月结|十月收粮|四月收金)/.test(message)
    && !/月结，技巧值|烽火未息|逐鹿方长/.test(message));
  const metrics = [
    { label: '金钱', delta: after.gold - before.gold, total: after.gold, detail: income && salary ? `收入 ${income[1]} · 俸禄实付 ${salary[1]}` : '府库净变化' },
    { label: '城储粮草', delta: after.food - before.food, total: after.food, detail: income ? `入粮 ${income[2]} · 驻军耗粮 ${income[3]}` : '城储净变化' },
    { label: '总兵力', delta: after.troops - before.troops, total: after.troops, detail: '含驻军、民兵与在外部队' },
    { label: '人口', delta: after.population - before.population, total: after.population, detail: salary ? `自然增长 ${signed(+salary[3])}` : '所辖人口净变化' },
  ];
  const notes = [
    income && +income[4] > 0 ? `在外部队耗粮 ${income[4]}` : '',
    income && +income[6] > 0 ? `补给转运 ${income[6]}（转入部队携粮）` : '',
    after.skill !== before.skill ? `技巧 ${signed(after.skill - before.skill)}` : '',
  ].filter(Boolean);
  return `<div class="turn-report-painting" aria-hidden="true"></div>
    <header class="turn-report-heading"><span class="turn-report-date">${state.game.year} 年 · ${state.game.month} 月</span><h1>天下大事</h1><span class="turn-report-seal" aria-hidden="true">军报</span></header>
    <div class="turn-report-body" tabindex="0" aria-label="本月战报内容">
      <section class="turn-report-account"><h2>本月收支<span>较回合结束前</span></h2>
        <dl class="turn-report-metrics">${metrics.map(metric => `<div><dt>${metric.label}</dt><dd class="${metric.delta < 0 ? 'is-loss' : ''}">${signed(metric.delta)}<small>现有 ${metric.total.toLocaleString('zh-CN')}</small></dd><p>${metric.detail}</p></div>`).join('')}</dl>
        ${notes.length ? `<p class="turn-report-note">${escapeHtml(notes.join(' · '))}</p>` : ''}
        ${harvest.length ? `<div class="turn-report-harvest">${harvest.map(text => `<p>${entityText(text.replace(/^我方/, ''))}</p>`).join('')}</div>` : ''}
        ${before.isResumed ? '<p class="turn-report-note">仅统计恢复后的变化</p>' : ''}
      </section>
      ${alerts.length || changes.length || news.length ? `<section class="turn-report-dispatch">
        ${alerts.length ? `<h2 class="turn-report-urgent">急务 · ${alerts.length}</h2><ul class="turn-report-alerts">${alerts.map(text => `<li>${entityText(text)}</li>`).join('')}</ul>` : ''}
        ${changes.length ? `<h2>城池易手</h2><ul>${changes.map(text => `<li>${entityText(text)}</li>`).join('')}</ul>` : ''}
        ${news.length ? `<h2>军情纪要</h2><ul>${news.map(text => `<li>${entityText(text)}</li>`).join('')}</ul>` : ''}
      </section>` : ''}
    </div><footer class="tac-dialog-actions turn-report-actions"><span>阅毕收卷 · Esc 关闭</span><button class="tac-primary" data-close-report>继续行军</button></footer>`;
};

/** 展开月结画卷，显式收卷或点卷外关闭；阅读和滚动不会误触底层军令 */
export const mountTurnReport = (root: HTMLElement, state: TacticalState, report: TurnReport): (() => void) => {
  const document = root.ownerDocument;
  const banner = document.createElement('aside');
  banner.className = 'turn-report';
  banner.setAttribute('role', 'dialog');
  banner.setAttribute('aria-modal', 'true');
  const previousFocus = document.activeElement as HTMLElement | null;
  banner.setAttribute('aria-label', '天下大事');
  banner.innerHTML = renderTurnReport(state, report);
  const reducedMotion = document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const clouds = document.createElement('div');
  clouds.className = 'turn-clouds';
  clouds.setAttribute('aria-hidden', 'true');
  clouds.innerHTML = '<i class="turn-cloud-bank turn-cloud-left"></i><i class="turn-cloud-bank turn-cloud-right"></i><i class="turn-cloud-wisp"></i>';
  if (!reducedMotion) {
    root.append(clouds);
    banner.classList.add('turn-report-after-clouds');
  }
  root.append(banner);
  banner.querySelector<HTMLElement>('.turn-report-body')?.focus({ preventScroll: true });
  const cloudTimer = setTimeout(() => clouds.remove(), 1200);
  /** 收卷时同时释放计时器和全局监听 */
  const close = (): void => {
    clearTimeout(cloudTimer);
    clouds.remove();
    banner.remove();
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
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
    const target = event.target;
    if (event.type === 'keydown' || !(target instanceof document.defaultView!.Element) || !banner.contains(target) || target.closest('[data-close-report]')) close();
  };
  /** 支持键盘提前收卷 */
  const handleKey = (event: KeyboardEvent): void => {
    event.stopImmediatePropagation();
    if (event.key === 'Escape') dismiss(event);
    if (event.key === 'Tab') {
      event.preventDefault();
      const body = banner.querySelector<HTMLElement>('.turn-report-body')!;
      const button = banner.querySelector<HTMLElement>('[data-close-report]')!;
      (document.activeElement === button ? body : button).focus({ preventScroll: true });
    }
  };
  document.addEventListener('click', dismiss, true);
  document.addEventListener('pointerdown', blockPointer, true);
  document.addEventListener('keydown', handleKey, true);
  return close;
};
