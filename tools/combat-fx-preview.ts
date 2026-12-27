/**
 * 战斗演出预览页：复用真实 combat-fx 模块与单挑卡牌样式，供无头 Chrome 实拍切镜瞬间。
 * 页面不读写战局存档；触发函数挂在 window 上供 shot-combat-fx.mjs 调用。
 */
import '../src/ui/combat-fx.css';
import { critCutIn, killCutIn, floatDamage, clearCombatFx } from '../src/ui/combat-fx';

const host = document.querySelector<HTMLElement>('#combat-fx-preview')!;
host.innerHTML = `
  <h2>战斗演出预览（真实模块）</h2>
  <div class="duel-cards">
    <div class="duel-card" id="pv-a">
      <div class="gname">夏侯惇</div>
      <div class="gwar">武力 96</div>
      <div class="hpbar"><div class="hpfill" style="width: 62%"></div></div>
    </div>
    <div class="duel-vs">VS</div>
    <div class="duel-card" id="pv-b">
      <div class="gname">曹性</div>
      <div class="gwar">武力 68</div>
      <div class="hpbar"><div class="hpfill" style="width: 41%"></div></div>
    </div>
  </div>
  <p style="color:#6b6353">按钮触发与单挑演出同一套函数；本页仅用于目检，不入战局。</p>`;

const cardB = host.querySelector<HTMLElement>('#pv-b')!;
Object.assign(window, {
  pvCrit: (dmg = 38) => {
    cardB.classList.remove('hit');
    void cardB.offsetWidth;
    cardB.classList.add('hit');
    floatDamage(cardB, dmg, true);
    critCutIn('夏侯惇', dmg);
  },
  pvKill: () => {
    floatDamage(cardB, 57, true);
    killCutIn('夏侯惇', '曹性');
  },
  pvClear: clearCombatFx,
});