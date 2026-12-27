/**
 * 程序化音效：WebAudio 合成，无外部资源。
 * 浏览器无 AudioContext（如 jsdom）时全部静默，不报错。
 * 静音状态持久化于 localStorage。
 */

type ToneOpts = {
  f: number; // 起始频率
  t?: OscillatorType;
  dur?: number;
  gain?: number;
  at?: number; // 延迟秒
  to?: number; // 滑向频率
};

const MUTE_KEY = 'fhzl_mute';

class Sfx {
  private ctx: AudioContext | null = null;
  private voices = new Set<OscillatorNode>();
  private muted: boolean = (() => {
    try {
      return localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      return false;
    }
  })();

  get isMuted(): boolean {
    return this.muted;
  }

  /** 切换静音，返回切换后的状态 */
  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) this.stopCelebration();
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      /* 忽略存储失败 */
    }
    return this.muted;
  }

  private ac(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      const C = w.AudioContext ?? w.webkitAudioContext;
      if (!C) return null;
      try {
        this.ctx = new C();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  private tone(o: ToneOpts): void {
    const ctx = this.ac();
    if (!ctx) return;
    try {
      const { f, t = 'sine', dur = 0.15, gain = 0.06, at = 0, to } = o;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t0 = ctx.currentTime + at;
      osc.type = t;
      osc.frequency.setValueAtTime(f, t0);
      if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      this.voices.add(osc);
      osc.onended = () => { this.voices.delete(osc); osc.disconnect(); g.disconnect(); };
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    } catch {
      /* 忽略音频异常 */
    }
  }

  /** 停止已排程的音符，跳过或静音即时生效 */
  stopCelebration(): void {
    for (const voice of this.voices) { try { voice.stop(); } catch { /* 已结束 */ } }
    this.voices.clear();
  }

  /** 原创五声音阶短乐句：战鼓起势、主旋律揭晓、低音收束 */
  celebrate(kind: 'general' | 'city' | 'treasure'): void {
    this.stopCelebration();
    const melody = kind === 'city' ? [196, 294, 392, 440, 392, 587, 784] : kind === 'general' ? [294, 330, 392, 587, 440, 587, 784] : [523, 587, 784, 880, 1046, 880, 1046];
    melody.forEach((f, i) => {
      this.tone({ f, t: 'triangle', dur: i === 6 ? 1.3 : .45, gain: .055, at: .18 + i * .24 });
      this.tone({ f: f / 2, dur: .55, gain: .025, at: .18 + i * .24 });
    });
    [0, .48, .96, 1.44].forEach(at => this.tone({ f: 130, to: 45, dur: .3, gain: kind === 'city' ? .1 : .045, at }));
    if (kind === 'city') this.gong();
  }

  /** 轻点：木质感短音 */
  click(): void {
    this.tone({ f: 640, t: 'triangle', dur: 0.07, gain: 0.045, to: 240 });
  }

  /** 行事阶段的脚步与作业节奏，服从全局静音 */
  actionBeat(kind: 'journey' | 'work', step: number): void {
    const f = kind === 'journey' ? 294 + step * 49 : 180 + step * 40;
    this.tone({ f, t: 'triangle', dur: .16, gain: .035, to: f * .7 });
    this.tone({ f: f * 1.5, t: 'triangle', dur: .12, gain: .025, at: .32 });
    this.tone({ f: f * 2, dur: .24, gain: .018, at: .66 });
  }

  /** 确认／行动成功 */
  confirm(): void {
    this.tone({ f: 520, t: 'triangle', dur: 0.09, gain: 0.05 });
    this.tone({ f: 780, t: 'triangle', dur: 0.12, gain: 0.05, at: 0.07 });
  }

  /** 喜成：搜索／出土等 */
  success(): void {
    [523, 659, 784].forEach((f, i) => this.tone({ f, t: 'triangle', dur: 0.16, gain: 0.055, at: i * 0.08 }));
  }

  /** 受挫：低沉两跌 */
  fail(): void {
    this.tone({ f: 220, t: 'sine', dur: 0.2, gain: 0.06, to: 140 });
    this.tone({ f: 165, t: 'sine', dur: 0.25, gain: 0.05, at: 0.12, to: 110 });
  }

  /** 回合终结：战鼓两通 */
  drum(): void {
    this.tone({ f: 150, t: 'sine', dur: 0.22, gain: 0.12, to: 60 });
    this.tone({ f: 150, t: 'sine', dur: 0.22, gain: 0.1, to: 60, at: 0.18 });
  }

  /** 克城：锣 */
  gong(): void {
    this.tone({ f: 196, t: 'sine', dur: 1.1, gain: 0.09, to: 180 });
    this.tone({ f: 294, t: 'sine', dur: 0.9, gain: 0.05, to: 270, at: 0.02 });
    this.tone({ f: 392, t: 'sine', dur: 0.7, gain: 0.03, at: 0.05 });
  }

  /** 功业达成：钟磬 */
  chime(): void {
    this.tone({ f: 1046, t: 'sine', dur: 0.5, gain: 0.05 });
    this.tone({ f: 1568, t: 'sine', dur: 0.6, gain: 0.04, at: 0.09 });
  }

  /** 宝物出土：高音琶音 */
  sparkle(): void {
    [880, 1174, 1568, 2093].forEach((f, i) => this.tone({ f, t: 'sine', dur: 0.12, gain: 0.04, at: i * 0.06 }));
  }

  /** 行军：短促风声 */
  whoosh(): void {
    this.tone({ f: 300, t: 'sawtooth', dur: 0.25, gain: 0.025, to: 90 });
  }

  /** 兵刃交击：高频脆响 + 低频体感；heavy 版更低更沉 */
  clash(heavy = false): void {
    const base = heavy ? 1300 : 1750;
    this.tone({ f: base, t: 'triangle', dur: 0.09, gain: heavy ? 0.05 : 0.04, to: base * 0.55 });
    this.tone({ f: base * 1.5, t: 'triangle', dur: 0.06, gain: 0.022, at: 0.01 });
    this.tone({ f: heavy ? 110 : 140, t: 'sine', dur: 0.14, gain: heavy ? 0.09 : 0.055, to: 55 });
  }

  /** 暴击：交击之上再叠上扬 Sting 与鼓点，配合切镜起音 */
  critSting(): void {
    this.clash();
    this.tone({ f: 380, t: 'sawtooth', dur: 0.16, gain: 0.045, to: 1500 });
    this.tone({ f: 3100, t: 'sine', dur: 0.22, gain: 0.02, at: 0.05, to: 2400 });
    this.tone({ f: 150, t: 'sine', dur: 0.2, gain: 0.1, to: 60 });
    this.tone({ f: 150, t: 'sine', dur: 0.22, gain: 0.08, to: 55, at: 0.16 });
  }

  /** 格挡：短促双金音 */
  guardPing(): void {
    this.tone({ f: 900, t: 'triangle', dur: 0.07, gain: 0.035 });
    this.tone({ f: 1350, t: 'sine', dur: 0.09, gain: 0.025, at: 0.03 });
  }

  /** 终结一击：沉鼓砸落 + 锣尾 + 割裂声 */
  killStamp(): void {
    this.tone({ f: 110, t: 'sine', dur: 0.42, gain: 0.14, to: 38 });
    this.tone({ f: 2200, t: 'sawtooth', dur: 0.09, gain: 0.03, to: 300 });
    this.tone({ f: 196, t: 'sine', dur: 0.7, gain: 0.05, at: 0.1, to: 180 });
    this.tone({ f: 392, t: 'sine', dur: 0.5, gain: 0.03, at: 0.12 });
  }
}

export const sfx = new Sfx();
