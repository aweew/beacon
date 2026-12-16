import { icon } from './icons';
import { MAP_HEIGHT, MAP_WIDTH } from '../core/geography';
import type { ScenarioId } from '../core/types';

export interface ShellEls {
  topinfo: HTMLElement;
  hint: HTMLElement;
  legend: HTMLElement;
  tabbar: HTMLElement;
  tabbody: HTMLElement;
  log: HTMLElement;
  toast: HTMLElement;
  overlayRoot: HTMLElement;
  tip: HTMLElement;
  campaign: HTMLElement;
  commands: HTMLElement;
  brief: HTMLElement;
  refDrawer: HTMLElement;
  mapwrap: HTMLElement;
  mapzoom: HTMLElement;
  mapWide: HTMLElement;
  svg: SVGSVGElement;
}

/** 挂载昼间军帐骨架：舆图为主、侧栏按需、底栏军令 */
export function mountShell(root: HTMLElement, scenario: ScenarioId = 'classic'): ShellEls {
  root.classList.add('wide-map');
  const scenarioHref = scenario === 'heroes' ? '?mode=classic' : '?mode=classic&scenario=heroes';
  root.innerHTML = `
    <div class="topbar">
      <div class="topinfo" id="topinfo"></div>
      <div class="topbtns">
        <button id="btn-books" class="icon-btn" title="打开名册" aria-label="打开名册">${icon('book')}</button>
        <details class="top-more" id="top-more">
          <summary title="更多选项" aria-label="更多选项">${icon('more')}</summary>
          <div class="top-menu">
            <div class="title">烽火逐鹿</div>
            <button id="btn-sound" title="音效开关">音</button>
            <button id="btn-new">${icon('refresh')}<span>新对局</span></button>
            <a href="${scenarioHref}">${scenario === 'heroes' ? '史实剧本' : '英雄集结'}</a>
            <a href="${scenario === 'heroes' ? '?scenario=heroes' : '?'}">${scenario === 'heroes' ? '战术模式' : '城市模式'}</a>
          </div>
        </details>
      </div>
    </div>
    <div class="hint" id="hint" role="status" aria-live="polite"></div>
    <div class="main">
      <div class="mapwrap">
        <div class="map-stage">
          <svg id="map" viewBox="0 0 ${MAP_WIDTH} ${MAP_HEIGHT}" preserveAspectRatio="xMidYMid meet"></svg>
          <div class="map-ref-drawer" id="map-ref-drawer" hidden>
            <details class="map-ref-section">
              <summary>势力分布<span>据点归属</span></summary>
              <div class="legend" id="legend"></div>
            </details>
            <details class="map-ref-section">
              <summary>舆图图例<span>据点与航路</span></summary>
              <div class="legend map-key">
                <span class="chip kind"><i class="kg g-city"></i><b>城池</b><span>可经营</span></span>
                <span class="chip kind"><i class="kg g-fort"></i><b>副城</b><span>输饷</span></span>
                <span class="chip kind"><i class="kg g-pass"></i><b>关隘</b><span>扼路</span></span>
                <span class="chip kind"><i class="kg g-port"></i><b>港口</b><span>通海</span></span>
                <span class="chip kind"><i class="kg g-water"></i><b>水程</b><span>奇袭</span></span>
              </div>
            </details>
            <details class="map-ref-section map-help">
              <summary>操作帮助</summary>
              <dl><div><dt>下达军令</dt><dd>点选城池，在底栏选择军令</dd></div><div><dt>查看舆图</dt><dd>滚轮缩放 · 拖动平移</dd></div><div><dt>取消选择</dt><dd>进攻或调任时按 Esc 退出</dd></div></dl>
            </details>
            <button id="map-ref-close" class="map-ref-close" title="收起参考" aria-label="收起舆图参考">${icon('close')}</button>
          </div>
        </div>
        <div class="map-heading"><span>${scenario === 'heroes' ? '英雄集结 · 群英毕至' : '中平元年 · 群雄并起'}</span><b>山河形势</b></div>
        <div class="campaign" id="campaign"></div>
        <div class="city-brief" id="city-brief" hidden></div>
        <div class="mapzoom" id="mapzoom" aria-label="舆图工具">
          <button id="zoom-in" title="放大">＋</button>
          <button id="zoom-out" title="缩小">－</button>
          <button id="zoom-reset" title="天下全览">${icon('expand')}<span>全览</span></button>
          <button id="zoom-home" title="定位选中城或许昌">${icon('locate')}<span>定位</span></button>
          <button id="map-routes" aria-pressed="false" title="显示全部道路">${icon('route')}<span>路网</span></button>
          <button id="map-wide" aria-pressed="true" title="收起或展开右侧名册">${icon('panel')}<span>详情</span></button>
        </div>
        <div class="command-deck" id="command-deck"></div>
        <div class="city-tip" id="city-tip" hidden></div>
      </div>
      <aside class="sidebar">
        <div class="tabbar" id="tabbar">
          <button data-tab="city" class="active">${icon('city')}<span>城池</span></button>
          <button data-tab="gens">${icon('people')}<span>武将</span></button>
          <button data-tab="intel">${icon('book')}<span>情报</span></button>
          <button data-tab="treasures">${icon('treasure')}<span>宝物</span></button>
          <button data-tab="army">${icon('flag')}<span>军情</span></button>
          <button data-tab="deeds">${icon('award')}<span>功业</span></button>
        </div>
        <div class="tabbody" id="tabbody"></div>
      </aside>
    </div>
    <details class="logwrap"><summary>军情实录 <span>展开战局纪要</span></summary><div class="log" id="log"></div></details>
    <div class="toast" id="toast" role="status" aria-live="polite"></div>
    <div id="overlay-root"></div>
  `;
  const get = (id: string) => root.querySelector<HTMLElement>('#' + id)!;
  return {
    topinfo: get('topinfo'),
    hint: get('hint'),
    legend: get('legend'),
    tabbar: get('tabbar'),
    tabbody: get('tabbody'),
    log: get('log'),
    toast: get('toast'),
    overlayRoot: get('overlay-root'),
    tip: get('city-tip'),
    campaign: get('campaign'),
    commands: get('command-deck'),
    brief: get('city-brief'),
    refDrawer: get('map-ref-drawer'),
    mapwrap: root.querySelector<HTMLElement>('.mapwrap')!,
    mapzoom: get('mapzoom'),
    mapWide: get('map-wide'),
    svg: root.querySelector<SVGSVGElement>('#map')!,
  };
}

export function setWideMap(root: HTMLElement, mapWide: HTMLElement, wide: boolean): void {
  root.classList.toggle('wide-map', wide);
  mapWide.setAttribute('aria-pressed', String(wide));
  mapWide.innerHTML = `${icon('panel')}<span>${wide ? '详情' : '收起'}</span>`;
}
