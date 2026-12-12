import { GameState } from '../core/types';
import {
  actConscript,
  actInternal,
  actMove,
  actRecruit,
  actSearch,
  captivesIn,
  checkVictory,
  cityGenerals,
  createNewGame,
  endTurn,
  factionCities,
  garrisonCap,
  playerDefeated,
} from '../core/engine';
import { AttackForce, BattleReport, DuelReport, fmtTroops, roughPower, tryAttack } from '../core/battle';
import { SKILLS } from '../core/data';
import { renderMap } from './map';

type Mode = 'normal' | 'attack' | 'move';

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class GameController {
  private s: GameState;
  private root: HTMLElement;
  private mode: Mode = 'normal';
  private selected: string | null = null;
  private attackFrom: string | null = null;
  private moveGid: string | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private logLen = -1;

  private els: Record<string, HTMLElement> = {};
  private svg!: SVGSVGElement;

  constructor(root: HTMLElement) {
    this.root = root;
    this.s = createNewGame();
    this.buildDom();
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.cancelMode();
    });
    this.render();
  }

  // ---------- DOM 骨架 ----------

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="topbar">
        <div class="title">烽火逐鹿</div>
        <div class="topinfo" id="topinfo"></div>
        <div class="topbtns">
          <button id="btn-endturn" class="primary">结束回合</button>
          <button id="btn-new">新对局</button>
        </div>
      </div>
      <div class="hint" id="hint"></div>
      <div class="main">
        <div class="mapwrap">
          <svg id="map" viewBox="0 0 1000 620" preserveAspectRatio="xMidYMid meet"></svg>
          <div class="legend" id="legend"></div>
        </div>
        <aside class="sidebar" id="sidebar"></aside>
      </div>
      <div class="logwrap"><div class="log" id="log"></div></div>
      <div class="toast" id="toast"></div>
      <div id="overlay-root"></div>
    `;
    const get = (id: string) => this.root.querySelector<HTMLElement>('#' + id)!;
    this.els.topinfo = get('topinfo');
    this.els.hint = get('hint');
    this.els.legend = get('legend');
    this.els.sidebar = get('sidebar');
    this.els.log = get('log');
    this.els.toast = get('toast');
    this.els.overlayRoot = get('overlay-root');
    this.svg = this.root.querySelector<SVGSVGElement>('#map')!;
    get('btn-endturn').addEventListener('click', () => this.onEndTurn());
    get('btn-new').addEventListener('click', () => this.onNewGame());
  }

  // ---------- 渲染 ----------

  private render(): void {
    this.renderTop();
    this.renderHint();
    this.renderMapNow();
    this.renderSidebar();
    this.renderLegend();
    this.renderLog();
  }

  private renderTop(): void {
    const s = this.s;
    const f = s.factions[s.playerFaction];
    const mine = factionCities(s, s.playerFaction);
    const troops = mine.reduce((t, c) => t + c.garrison, 0);
    const gold = mine.reduce((t, c) => t + c.gold, 0);
    const food = mine.reduce((t, c) => t + c.food, 0);
    this.els.topinfo.innerHTML = `
      <span><b>${s.year}年${s.month}月</b></span>
      <span><span class="faction-dot" style="background:${f.color}"></span><b>${f.name}</b></span>
      <span>城池 <b>${mine.length}/${Object.keys(s.cities).length}</b></span>
      <span>总兵力 <b>${fmtTroops(troops)}</b></span>
      <span>钱 <b>${fmtTroops(gold)}</b></span>
      <span>粮 <b>${fmtTroops(food)}</b></span>
    `;
  }

  private renderHint(): void {
    let text = '点击城市查看详情；己方城可发展内政、搜索贤才、征兵、会攻邻城。';
    if (this.mode === 'attack') {
      text = '进攻模式：点击红色目标城市发起进攻（绿色虚线城可会攻），Esc 取消。';
    } else if (this.mode === 'move') {
      text = '调任模式：点击绿色虚线友城完成迁驻，Esc 取消。';
    }
    this.els.hint.textContent = text;
  }

  private renderMapNow(): void {
    const opts = {
      selectedId: this.selected,
      targetIds: new Set<string>(),
      sourceIds: new Set<string>(),
      moveTargets: new Set<string>(),
    };
    if (this.mode === 'attack' && this.attackFrom) {
      const from = this.s.cities[this.attackFrom];
      opts.sourceIds.add(from.id);
      for (const n of from.neighbors) {
        const o = this.s.cities[n];
        if (o.owner !== from.owner) opts.targetIds.add(n);
        else opts.sourceIds.add(n);
      }
    }
    if (this.mode === 'move' && this.moveGid) {
      const g = this.s.generals[this.moveGid];
      if (g && g.cityId) {
        for (const n of this.s.cities[g.cityId].neighbors) {
          if (this.s.cities[n].owner === this.s.playerFaction) opts.moveTargets.add(n);
        }
      }
    }
    renderMap(this.svg, this.s, opts, (id) => this.onCityClick(id));
  }

  private renderLegend(): void {
    const counts: Record<string, number> = {};
    for (const c of Object.values(this.s.cities)) {
      if (c.owner) counts[c.owner] = (counts[c.owner] ?? 0) + 1;
    }
    const rows = Object.values(this.s.factions)
      .map((f) => ({ f, n: counts[f.id] ?? 0 }))
      .filter((r) => r.n > 0)
      .sort((a, b) => (a.f.isPlayer ? -1 : b.f.isPlayer ? 1 : b.n - a.n));
    this.els.legend.innerHTML = rows
      .map(
        (r) =>
          `<span class="chip ${r.f.isPlayer ? 'me' : ''}"><span class="dot" style="background:${r.f.color}"></span>${r.f.name} ${r.n}城</span>`,
      )
      .join('');
  }

  private renderLog(): void {
    if (this.s.log.length === this.logLen) return;
    this.logLen = this.s.log.length;
    const el = this.els.log;
    el.innerHTML = this.s.log
      .map(
        (l) =>
          `<div class="entry ${l.kind}"><span class="date">${l.year}年${l.month}月</span>${escapeHtml(l.text)}</div>`,
      )
      .join('');
    el.scrollTop = el.scrollHeight;
  }

  private renderSidebar(): void {
    const sb = this.els.sidebar;
    const cid = this.selected;
    if (!cid || !this.s.cities[cid]) {
      sb.innerHTML =
        '<div class="placeholder">点击地图上的城市查看详情。<br><br>己方城市可：发展内政、搜索贤才、征兵、调任武将、会攻邻城。<br><br>提示：兵力不足时，可联合相邻友军城多路会攻。</div>';
      return;
    }
    const s = this.s;
    const c = s.cities[cid];
    const owner = c.owner ? s.factions[c.owner] : null;
    const isMine = c.owner === s.playerFaction;
    const gens = cityGenerals(s, cid);
    const caps = captivesIn(s, cid);
    const cap = garrisonCap(c);

    const stat = (k: string, v: string | number, warn = false) =>
      `<span class="k">${k}</span><span class="v ${warn ? 'warn-v' : ''}">${v}</span>`;

    let html = `
      <div class="city-head">
        <h2>${c.name}</h2>
        <span class="owner" style="color:${owner ? owner.color : '#888'}">${owner ? owner.name : '无主之地'}</span>
        <span class="size">${'★'.repeat(c.size)}</span>
      </div>
      <div class="stats">
        ${stat('商业', c.commerce)}${stat('农业', c.agriculture)}
        ${stat('城防', c.defense)}${stat('士气', c.morale, c.morale < 40)}
        ${stat('驻军', `${fmtTroops(c.garrison)} / ${fmtTroops(cap)}`, c.garrison < 1000)}
        ${stat('粮食', fmtTroops(c.food), c.food < 300)}
        ${stat('金钱', fmtTroops(c.gold))}${stat('邻城', c.neighbors.map((n) => s.cities[n].name).join('、'))}
      </div>
    `;

    if (gens.length) {
      html += `<div class="section-title">守将（${gens.length}）</div>`;
      for (const g of gens) {
        html += this.genRow(g, isMine);
      }
    } else {
      html += `<div class="note">此城无将镇守，钱粮自损，守军日溃。</div>`;
    }

    if (caps.length) {
      html += `<div class="section-title">俘虏（${caps.length}）</div>`;
      for (const g of caps) {
        html += `<div class="gen"><span class="gen-name">${g.name}</span><span class="gen-stats">统${g.lead} 武${g.war} 智${g.int} 政${g.pol}</span><span class="captive-tag">被俘 · 忠${Math.max(0, g.loyalty)}</span></div>`;
      }
    }

    if (isMine && this.mode === 'normal') {
      html += `
        <div class="actions">
          <button data-act="commerce" title="政治最高的武将执行，商业+">发展商业</button>
          <button data-act="agriculture" title="政治最高的武将执行，农业+（产粮）">发展农业</button>
          <button data-act="defense" title="政治最高的武将执行，城防+">修缮城防</button>
          <button data-act="conscript" title="耗粮150钱200，征兵上限见驻军条">征兵</button>
          <button data-act="search" title="智力最高的武将执行，耗钱100，可能发现在野贤才">搜索贤才</button>
          ${caps.length ? '<button data-act="recruit" title="尝试劝降城中俘虏">劝降俘虏</button>' : ''}
          <button data-act="attack" class="warn" style="flex-basis:100%">出城作战（会攻）</button>
        </div>
        <div class="note">每将每月一事；行动后变灰。相邻友军城可多路会攻。</div>
      `;
    } else if (!isMine) {
      html += `<div class="note">${owner ? '敌方城池。从相邻己方城进入「出城作战」方可进攻。' : '无主之城，就近出兵即可收复。'}</div>`;
    }

    sb.innerHTML = html;
    sb.querySelectorAll<HTMLButtonElement>('button[data-act]').forEach((b) => {
      b.addEventListener('click', () => this.onAction(b.dataset.act!));
    });
    sb.querySelectorAll<HTMLButtonElement>('button[data-movegen]').forEach((b) => {
      b.addEventListener('click', () => this.startMove(b.dataset.movegen!));
    });
  }

  private genRow(g: import('../core/types').General, isMine: boolean): string {
    const skills = g.skills
      .map((id) => SKILLS[id])
      .filter(Boolean)
      .map((sk) => `<i class="skill" title="${sk.desc}">${sk.name}</i>`)
      .join(' ');
    const moveBtn =
      isMine && !g.acted && this.mode === 'normal'
        ? `<button class="mini" data-movegen="${g.id}">调任</button>`
        : '';
    return `<div class="gen ${g.acted ? 'acted' : ''}">
      <span class="gen-name">${g.name}</span>
      <span class="gen-stats">统${g.lead} 武${g.war} 智${g.int} 政${g.pol}</span>
      ${skills}
      <span class="loyalty">忠${g.loyalty}${g.acted ? ' · 已行动' : ''}</span>
      ${moveBtn}
    </div>`;
  }

  // ---------- 交互 ----------

  private onCityClick(id: string): void {
    const s = this.s;
    if (this.mode === 'attack' && this.attackFrom) {
      const from = s.cities[this.attackFrom];
      if (id === this.attackFrom) {
        this.cancelMode();
        return;
      }
      if (from.neighbors.includes(id) && s.cities[id].owner !== from.owner) {
        this.openAttackDialog(id);
        return;
      }
      this.toast('请点击红色目标城市（须与出兵城相邻）');
      return;
    }
    if (this.mode === 'move' && this.moveGid) {
      const g = s.generals[this.moveGid];
      if (g.cityId && s.cities[g.cityId].neighbors.includes(id) && s.cities[id].owner === s.playerFaction) {
        const r = actMove(s, g.id, id);
        this.toast(r.msg);
        this.cancelMode();
        this.selected = id;
        this.render();
        return;
      }
      this.toast('请点击绿色虚线的友军城池');
      return;
    }
    this.selected = id;
    this.render();
  }

  private onAction(act: string): void {
    const cid = this.selected;
    if (!cid) return;
    const s = this.s;
    let r;
    switch (act) {
      case 'commerce':
        r = actInternal(s, cid, 'commerce');
        break;
      case 'agriculture':
        r = actInternal(s, cid, 'agriculture');
        break;
      case 'defense':
        r = actInternal(s, cid, 'defense');
        break;
      case 'conscript':
        r = actConscript(s, cid);
        break;
      case 'search':
        r = actSearch(s, cid);
        break;
      case 'recruit':
        r = actRecruit(s, cid);
        break;
      case 'attack':
        this.startAttack(cid);
        return;
      default:
        return;
    }
    this.toast(r.msg);
    this.render();
  }

  private startAttack(cid: string): void {
    const from = this.s.cities[cid];
    const hasTarget = from.neighbors.some((n) => this.s.cities[n].owner !== from.owner);
    if (!hasTarget) {
      this.toast('没有可攻击的邻城');
      return;
    }
    this.mode = 'attack';
    this.attackFrom = cid;
    this.selected = cid;
    this.render();
  }

  private startMove(gid: string): void {
    const g = this.s.generals[gid];
    if (!g || !g.cityId) return;
    this.mode = 'move';
    this.moveGid = gid;
    this.selected = g.cityId;
    this.render();
  }

  private cancelMode(): void {
    if (this.mode === 'normal') return;
    this.mode = 'normal';
    this.attackFrom = null;
    this.moveGid = null;
    this.render();
  }

  // ---------- 会攻面板 ----------

  private openAttackDialog(targetId: string): void {
    const s = this.s;
    const from = s.cities[this.attackFrom!];
    const target = s.cities[targetId];
    const sourceIds = [from.id, ...from.neighbors.filter((n) => s.cities[n].owner === from.owner)];
    const defGens = cityGenerals(s, targetId).sort((a, b) => b.war - a.war);
    const defChamp = defGens[0];

    const rows = sourceIds
      .map((id) => {
        const c = s.cities[id];
        const def = id === from.id ? Math.round((c.garrison * 0.8) / 100) * 100 : 0;
        return `
          <div class="force-row" data-city="${id}">
            <span>${c.name}${id === from.id ? '（主）' : ''}</span>
            <span class="fg">驻军 ${fmtTroops(c.garrison)}</span>
            <input type="range" min="0" max="${c.garrison}" step="100" value="${def}" class="fs" />
            <span class="ft">${fmtTroops(def)}</span>
          </div>`;
      })
      .join('');

    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="modal">
        <h2>进攻 · ${target.name}</h2>
        <div class="target-brief">
          守军：<b style="color:${target.owner ? s.factions[target.owner].color : '#aaa'}">${target.owner ? s.factions[target.owner].name : '无主'}</b>
          ｜驻军 ${fmtTroops(target.garrison)}｜城防 ${target.defense}｜士气 ${target.morale}<br/>
          守将：${defGens.length ? defGens.slice(0, 3).map((g) => `${g.name}(武${g.war})`).join('、') : '无（乌合之众）'}
        </div>
        <h3>出兵（可多路会攻）</h3>
        ${rows}
        <div class="btnrow" style="margin:8px 0 0">
          <button id="btn-auto" class="mini">自动会攻</button>
        </div>
        <div class="est" id="est"></div>
        ${
          defChamp
            ? `<div class="duel-check"><label><input type="checkbox" id="ck-duel" /> 阵前挑战单挑（对方主将 <b>${defChamp.name}</b>，武力 ${defChamp.war}；胜者战力+12%）</label></div>`
            : ''
        }
        <div class="btnrow">
          <button id="btn-go" class="primary">发动进攻</button>
          <button id="btn-cancel">取消</button>
        </div>
      </div>`;
    this.els.overlayRoot.appendChild(overlay);

    const sliders = Array.from(overlay.querySelectorAll<HTMLInputElement>('input.fs'));
    const estEl = overlay.querySelector<HTMLElement>('#est')!;
    const goBtn = overlay.querySelector<HTMLButtonElement>('#btn-go')!;

    const currentForces = (): AttackForce[] =>
      sliders
        .map((sl) => ({ fromId: sl.closest('.force-row')!.getAttribute('data-city')!, troops: Number(sl.value) }))
        .filter((f) => f.troops > 0);

    const updateEst = (): void => {
      const forces = currentForces();
      const total = forces.reduce((t, f) => t + f.troops, 0);
      goBtn.disabled = total === 0;
      if (total === 0) {
        estEl.innerHTML = '请至少为一城出兵';
        return;
      }
      let my = 0;
      for (const f of forces) {
        const c = s.cities[f.fromId];
        my += roughPower(s, c) * (f.troops / Math.max(1, c.garrison));
      }
      const ratio = my / Math.max(1, roughPower(s, target));
      let label: string;
      let cls: string;
      if (ratio >= 1.4) { label = '势如破竹（大优）'; cls = 'good'; }
      else if (ratio >= 1.05) { label = '占有优势'; cls = 'good'; }
      else if (ratio >= 0.85) { label = '势均力敌，胜负难料'; cls = 'mid'; }
      else { label = '以卵击石（明显劣势）'; cls = 'bad'; }
      estEl.innerHTML = `战力评估：<span class="${cls}">${label}</span>（约 ${ratio.toFixed(2)} 倍，仅供参考）`;
    };

    sliders.forEach((sl) => {
      sl.addEventListener('input', () => {
        sl.closest('.force-row')!.querySelector<HTMLElement>('.ft')!.textContent = fmtTroops(Number(sl.value));
        updateEst();
      });
    });

    overlay.querySelector('#btn-auto')!.addEventListener('click', () => {
      // 主城八成，至多两路援军各六成
      const aux = sourceIds
        .filter((id) => id !== from.id && s.cities[id].garrison >= 2500)
        .sort((a, b) => roughPower(s, s.cities[b]) - roughPower(s, s.cities[a]))
        .slice(0, 2);
      sliders.forEach((sl) => {
        const id = sl.closest('.force-row')!.getAttribute('data-city')!;
        const c = s.cities[id];
        const v = id === from.id ? 0.8 : aux.includes(id) ? 0.6 : 0;
        sl.value = String(Math.round((c.garrison * v) / 100) * 100);
        sl.closest('.force-row')!.querySelector<HTMLElement>('.ft')!.textContent = fmtTroops(Number(sl.value));
      });
      updateEst();
    });

    overlay.querySelector('#btn-cancel')!.addEventListener('click', () => overlay.remove());

    goBtn.addEventListener('click', () => {
      const forces = currentForces();
      const ck = overlay.querySelector<HTMLInputElement>('#ck-duel');
      const wantDuel = !!ck && ck.checked;
      overlay.remove();
      void this.executeAttack(forces, targetId, wantDuel);
    });

    updateEst();
  }

  private async executeAttack(forces: AttackForce[], targetId: string, wantDuel: boolean): Promise<void> {
    const res = tryAttack(this.s, forces, targetId, wantDuel);
    if (!res.ok || !res.report) {
      this.toast(res.msg ?? '进攻失败');
      this.render();
      return;
    }
    this.cancelModeSilently();
    this.selected = targetId;
    this.render();
    checkVictory(this.s);
    await this.presentBattle(res.report);
    this.render();
    this.checkEndgame();
  }

  private cancelModeSilently(): void {
    this.mode = 'normal';
    this.attackFrom = null;
    this.moveGid = null;
  }

  // ---------- 战斗 / 单挑演出 ----------

  private async presentBattle(report: BattleReport): Promise<void> {
    if (report.duel) {
      await this.showDuel(report.duel);
    }
    await this.showBattleReport(report);
  }

  private showDuel(d: DuelReport): Promise<void> {
    return new Promise<void>((resolve) => {
      const s = this.s;
      const a = s.generals[d.aId];
      const b = s.generals[d.bId];
      const maxA = Math.round(100 + a.war * 0.8);
      const maxB = Math.round(100 + b.war * 0.8);
      const overlay = document.createElement('div');
      overlay.className = 'overlay';
      overlay.innerHTML = `
        <div class="modal">
          <h2>阵 前 单 挑</h2>
          <div class="duel-cards">
            <div class="duel-card" id="dc-a">
              <div class="duel-face">${a.name.charAt(0)}</div>
              <div class="gname">${a.name}</div>
              <div class="gwar">武力 ${a.war}${a.skills.includes('wushuang') ? ' ·无双' : ''}</div>
              <div class="hpbar"><div class="hpfill" id="hp-a"></div></div>
            </div>
            <div class="duel-vs">VS</div>
            <div class="duel-card" id="dc-b">
              <div class="duel-face">${b.name.charAt(0)}</div>
              <div class="gname">${b.name}</div>
              <div class="gwar">武力 ${b.war}${b.skills.includes('wushuang') ? ' ·无双' : ''}</div>
              <div class="hpbar"><div class="hpfill" id="hp-b"></div></div>
            </div>
          </div>
          <div class="duel-log" id="duel-log"></div>
          <div class="duel-btns">
            <button id="duel-skip">跳过 ▎▎</button>
            <button id="duel-ok" class="primary" style="display:none">继续</button>
          </div>
        </div>`;
      this.els.overlayRoot.appendChild(overlay);

      const logEl = overlay.querySelector<HTMLElement>('#duel-log')!;
      const hpA = overlay.querySelector<HTMLElement>('#hp-a')!;
      const hpB = overlay.querySelector<HTMLElement>('#hp-b')!;
      let skipped = false;
      let i = 0;

      const setHp = (idx: number, hp: number, max: number): void => {
        const el = idx === 0 ? hpA : hpB;
        const pct = Math.max(0, (hp / max) * 100);
        el.style.width = pct + '%';
        el.classList.toggle('low', pct < 35);
      };
      setHp(0, maxA, maxA);
      setHp(1, maxB, maxB);

      const appendRound = (text: string): void => {
        const div = document.createElement('div');
        div.textContent = text;
        logEl.appendChild(div);
        logEl.scrollTop = logEl.scrollHeight;
      };

      const finish = (): void => {
        const outcome = document.createElement('div');
        outcome.className = 'outcome';
        outcome.textContent = d.outcomeText;
        logEl.appendChild(outcome);
        logEl.scrollTop = logEl.scrollHeight;
        if (d.winner !== 'draw') {
          overlay.querySelector(d.winner === 'A' ? '#dc-a' : '#dc-b')!.classList.add('winner');
          overlay.querySelector(d.winner === 'A' ? '#dc-b' : '#dc-a')!.classList.add('loser');
        }
        overlay.querySelector<HTMLButtonElement>('#duel-skip')!.style.display = 'none';
        const ok = overlay.querySelector<HTMLButtonElement>('#duel-ok')!;
        ok.style.display = '';
        ok.addEventListener('click', () => {
          overlay.remove();
          resolve();
        });
      };

      const step = async (): Promise<void> => {
        while (i < d.rounds.length) {
          if (skipped) {
            for (; i < d.rounds.length; i++) {
              const r = d.rounds[i];
              appendRound(r.text);
              setHp(0, r.hpA, maxA);
              setHp(1, r.hpB, maxB);
            }
            break;
          }
          const r = d.rounds[i];
          appendRound(r.text);
          setHp(0, r.hpA, maxA);
          setHp(1, r.hpB, maxB);
          i++;
          await delay(520);
        }
        finish();
      };

      overlay.querySelector('#duel-skip')!.addEventListener('click', () => {
        skipped = true;
      });
      void step();
    });
  }

  private showBattleReport(report: BattleReport): Promise<void> {
    return new Promise<void>((resolve) => {
      const s = this.s;
      const fromNames = report.forces.map((f) => s.cities[f.fromId].name).join('、');
      const toName = s.cities[report.toId].name;
      const overlay = document.createElement('div');
      overlay.className = 'overlay';
      overlay.innerHTML = `
        <div class="modal">
          <h2>${report.captured ? '克 复 其 城' : '攻 城 不 利'}</h2>
          <div class="lines">
            ${report.lines.map((l) => `<div class="${l.includes('陷落') || l.includes('平定') ? 'cap' : ''}">${escapeHtml(l)}</div>`).join('')}
            <div style="margin-top:8px;color:var(--dim);font-size:13px">出兵：${fromNames} 共 ${fmtTroops(report.troops)}</div>
          </div>
          <div class="btnrow"><button id="btn-ok" class="primary">确定</button></div>
        </div>`;
      this.els.overlayRoot.appendChild(overlay);
      overlay.querySelector('#btn-ok')!.addEventListener('click', () => {
        overlay.remove();
        resolve();
      });
    });
  }

  // ---------- 回合与终局 ----------

  private onEndTurn(): void {
    if (this.els.overlayRoot.childElementCount > 0) return;
    endTurn(this.s);
    this.cancelModeSilently();
    this.render();
    this.checkEndgame();
  }

  private checkEndgame(): void {
    const s = this.s;
    if (s.winner === s.playerFaction) {
      this.showEndgame(true, '天下已定', `${s.factions[s.playerFaction].name}扫平群雄，一统山河！<br/>${s.year}年${s.month}月，历时 ${s.turnCount} 回合。`);
    } else if (s.winner === 'none') {
      this.showEndgame(false, '乱世烟尘', '群雄俱灭，江山无人收…');
    } else if (playerDefeated(s)) {
      this.showEndgame(false, '大势已去', '根基尽失，暂且退场。再来一局，卷土重来！');
    }
  }

  private showEndgame(win: boolean, title: string, body: string): void {
    if (this.els.overlayRoot.childElementCount > 0) return;
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="modal">
        <div class="endgame ${win ? 'win' : 'lose'}">
          <h1>${title}</h1>
          <p>${body}</p>
          <button class="primary" id="btn-restart">再开一局</button>
        </div>
      </div>`;
    this.els.overlayRoot.appendChild(overlay);
    overlay.querySelector('#btn-restart')!.addEventListener('click', () => {
      overlay.remove();
      this.resetGame();
    });
  }

  private onNewGame(): void {
    if (this.els.overlayRoot.childElementCount > 0) return;
    if (!window.confirm('放弃当前战局，重新开始？')) return;
    this.resetGame();
  }

  private resetGame(): void {
    this.s = createNewGame(Date.now() % 2147483647);
    this.mode = 'normal';
    this.selected = null;
    this.attackFrom = null;
    this.moveGid = null;
    this.logLen = -1;
    this.render();
  }

  // ---------- 杂项 ----------

  private toast(msg: string): void {
    const t = this.els.toast;
    t.textContent = msg;
    t.classList.add('show');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (m) => {
    switch (m) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}