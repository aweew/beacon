import { GameState } from './types';
import { TREASURES } from './data';
import { addGarrisonMix, logLine, removeGarrisonMix } from './engine';
import { addPrestige } from './awards';

/** 事件抉择：label 按钮文案；apply 结算并返回一句结果文案 */
export interface EventChoice {
  label: string;
  desc: string;
  apply: (s: GameState) => string;
}

export interface EventDef {
  id: string;
  title: string;
  desc: string;
  choices: EventChoice[];
  /** 可选条件：不满足则不入池 */
  when?: (s: GameState) => boolean;
}

const myCities = (s: GameState) =>
  Object.values(s.cities).filter((c) => c.owner === s.playerFaction && c.kind === 'city');

const each = (s: GameState, fn: (c: ReturnType<typeof myCities>[number], i: number) => void): void => {
  myCities(s).forEach(fn);
};

/** 月度随机事件池：一事一抉择，抉择皆有两难或得失 */
export const EVENTS: EventDef[] = [
  {
    id: 'harvest',
    title: '岁稔年丰',
    desc: '是岁风调雨顺，境内禾黍盈亩，百姓相庆。',
    choices: [
      {
        label: '开仓放粮',
        desc: '各城粮 -200，人口与士气上涨',
        apply: (s) => {
          each(s, (c) => {
            c.food = Math.max(0, c.food - 200);
            c.morale = Math.min(100, c.morale + 5);
            c.population = Math.round(c.population * 1.08);
          });
          return '开仓之日，百姓扶老携幼而来，户口滋盛，军民感悦。';
        },
      },
      {
        label: '粜粮得钱',
        desc: '各城钱 +150，士气小降',
        apply: (s) => {
          each(s, (c) => {
            c.gold += 150;
            c.morale = Math.max(5, c.morale - 3);
          });
          return '粜粮得钱，府库稍实；然百姓窃窃，军心小动。';
        },
      },
    ],
  },
  {
    id: 'bandits',
    title: '贼寇扰边',
    desc: '黄巾余贼啸聚山林，抄掠县邑，边界骚然。',
    choices: [
      {
        label: '遣兵剿灭',
        desc: '各城驻军 -200，得所掠钱 +250，士气涨',
        apply: (s) => {
          each(s, (c) => {
            removeGarrisonMix(c, 200);
            c.gold += 250;
            c.morale = Math.min(100, c.morale + 3);
          });
          return '贼众溃散，尽收其掠资；将士用命，士气自倍。';
        },
      },
      {
        label: '出资遣散',
        desc: '各城钱 -150，花钱免灾',
        apply: (s) => {
          each(s, (c) => {
            c.gold = Math.max(0, c.gold - 150);
          });
          return '以钱粮遣散贼众，边界暂安，府库受损。';
        },
      },
    ],
  },
  {
    id: 'refugees',
    title: '流民入塞',
    desc: '中原流民扶老携幼，昼夜涌入塞下。',
    choices: [
      {
        label: '开关纳之',
        desc: '人口 +10%，各城粮 -100',
        apply: (s) => {
          each(s, (c) => {
            c.food = Math.max(0, c.food - 100);
            c.population = Math.round(c.population * 1.1);
          });
          return '流民得所，垦荒自效，户口渐充。';
        },
      },
      {
        label: '闭门固守',
        desc: '士气 -4，免耗粮',
        apply: (s) => {
          each(s, (c) => {
            c.morale = Math.max(5, c.morale - 4);
          });
          return '闭门辞民，城府得安，然旁观者心寒。';
        },
      },
    ],
  },
  {
    id: 'scholar',
    title: '名士来投',
    desc: '有中原名士弃冠而来，愿托身于门下。',
    choices: [
      {
        label: '执礼厚待',
        desc: '钱 -300/城，诸将忠诚大涨',
        apply: (s) => {
          each(s, (c) => {
            c.gold = Math.max(0, c.gold - 300);
          });
          for (const g of Object.values(s.generals)) {
            if (g.faction === s.playerFaction && !g.captive && !g.dead) {
              g.loyalty = Math.min(100, g.loyalty + 6);
            }
          }
          return '名至则众贤附，诸将见主公礼贤若此，莫不感励。';
        },
      },
      {
        label: '厚赠遣归',
        desc: '钱 -100/城，忠诚小涨',
        apply: (s) => {
          each(s, (c) => {
            c.gold = Math.max(0, c.gold - 100);
          });
          for (const g of Object.values(s.generals)) {
            if (g.faction === s.playerFaction && !g.captive && !g.dead) {
              g.loyalty = Math.min(100, g.loyalty + 2);
            }
          }
          return '赠金遣归，名士称谢而去；门下诸将亦感主公待士之礼。';
        },
      },
    ],
  },
  {
    id: 'rain',
    title: '时雨应期',
    desc: '连日亢晴，忽得时雨，禾苗勃然。',
    choices: [
      {
        label: '祭天酬民',
        desc: '钱 -200/城，农业 +5，士气 +6',
        apply: (s) => {
          each(s, (c) => {
            c.gold = Math.max(0, c.gold - 200);
            c.agriculture = Math.min(999, c.agriculture + 5);
            c.morale = Math.min(100, c.morale + 6);
          });
          return '随岁祈祷，甘雨随车；民知天恩，田野欢忭。';
        },
      },
      {
        label: '蓄粮备年',
        desc: '各城粮 +300',
        apply: (s) => {
          each(s, (c) => {
            c.food += 300;
          });
          return '乘时蓄积，仓廪充实，虽凶年不惧。';
        },
      },
    ],
  },
  {
    id: 'horses',
    title: '良马来献',
    desc: '边州献良马数十匹，皆马中骏马。',
    choices: [
      {
        label: '充入军骑',
        desc: '各城驻军 +300',
        apply: (s) => {
          each(s, (c) => {
            addGarrisonMix(c, 300, { inf: 0, cav: 300, arc: 0, nav: 0 }); // 良马入军，皆编为骑
          });
          return '良马入军，鼓行而前，兵威益壮。';
        },
      },
      {
        label: '赐诸将收心',
        desc: '武力最高诸将忠诚 +8',
        apply: (s) => {
          const mine = Object.values(s.generals).filter(
            (g) => g.faction === s.playerFaction && !g.captive && !g.dead,
          );
          if (!mine.length) return '麾下无人可赐，马匹充入军骑。';
          mine.sort((a, b) => b.war - a.war);
          for (const g of mine.slice(0, 3)) g.loyalty = Math.min(100, g.loyalty + 8);
          return `良马赐 ${mine.slice(0, 3).map((g) => g.name).join('、')}，诸将感悦。`;
        },
      },
    ],
  },
  {
    id: 'bronze',
    title: '宝鼎现世',
    desc: '有耕夫获铜鼎于野，众谓吉祥之兆。',
    choices: [
      {
        label: '布告天下',
        desc: '士气 +8/城，威望 +20',
        apply: (s) => {
          each(s, (c) => {
            c.morale = Math.min(100, c.morale + 8);
          });
          addPrestige(s, 20);
          return '祥瑞布告，四方闻风；将士知天命有所归，士气十倍。';
        },
      },
      {
        label: '鬻以充军',
        desc: '钱 +500/城',
        apply: (s) => {
          each(s, (c) => {
            c.gold += 500;
          });
          return '鬻鼎得钱，充作军资；然识者窃笑其陋。';
        },
      },
    ],
  },
  {
    id: 'soldiers_family',
    title: '军属困顿',
    desc: '连年作战，军属多有困顿，怨言渐起。',
    choices: [
      {
        label: '开仓赐帛',
        desc: '钱 -300/城，忠诚 +3',
        apply: (s) => {
          each(s, (c) => {
            c.gold = Math.max(0, c.gold - 300);
          });
          for (const g of Object.values(s.generals)) {
            if (g.faction === s.playerFaction && !g.captive && !g.dead) {
              g.loyalty = Math.min(100, g.loyalty + 3);
            }
          }
          return '家给户赐，将士无内顾之忧，皆愿效死。';
        },
      },
      {
        label: '权且忽略',
        desc: '忠诚 -3，士气 -3',
        apply: (s) => {
          for (const g of Object.values(s.generals)) {
            if (g.faction === s.playerFaction && !g.captive && !g.dead) {
              g.loyalty = Math.max(0, g.loyalty - 3);
            }
          }
          each(s, (c) => {
            c.morale = Math.max(5, c.morale - 3);
          });
          return '军属怨言上达，诸将虽不言，心实不悦。';
        },
      },
    ],
  },
  {
    id: 'treasure_vein',
    title: '宝气夜现',
    desc: '夜观星象，有宝气贯于境内某城，掘之当得宝。',
    when: (s) =>
      Object.values(s.cities).some(
        (c) => c.owner === s.playerFaction && Object.values(s.treasures).some((t) => t.holder.type === 'hidden' && t.holder.cityId === c.id),
      ),
    choices: [
      {
        label: '吉日掘之',
        desc: '必得一宝（该城埋藏）',
        apply: (s) => {
          const city = s.rng.pick(
            myCities(s).filter((c) =>
              Object.values(s.treasures).some((t) => t.holder.type === 'hidden' && t.holder.cityId === c.id),
            ),
          );
          const hidden = Object.values(s.treasures).filter(
            (t) => t.holder.type === 'hidden' && t.holder.cityId === city.id,
          );
          const hit = s.rng.pick(hidden);
          hit.holder = { type: 'stash', factionId: s.playerFaction };
          const def = TREASURES[hit.defId];
          return `于${city.name}掘得 ${def.name}（${def.desc}），已入府库。`;
        },
      },
      {
        label: '勿妄动',
        desc: '恐惊动土方，士气 +2',
        apply: (s) => {
          each(s, (c) => {
            c.morale = Math.min(100, c.morale + 2);
          });
          return '不欲劳民动众，但封存宝气所在，军民安堵。';
        },
      },
    ],
  },
];

/** 回合末掷事件：约三成几率，满足 when 者入池；无则 null */
export function rollEvent(s: GameState): EventDef | null {
  if (!s.rng.chance(0.3)) return null;
  const pool = EVENTS.filter((e) => !e.when || e.when(s));
  if (!pool.length) return null;
  const ev = s.rng.pick(pool);
  s.stats.events += 1;
  logLine(s, 'event', `【事件】${ev.title}：${ev.desc}`);
  return ev;
}

/** 应用抉择：结算并记日志，返回结果文案 */
export function applyEventChoice(s: GameState, ev: EventDef, idx: number): string {
  const ch = ev.choices[idx];
  if (!ch) return '';
  const msg = ch.apply(s);
  logLine(s, 'event', `【${ev.title}】${ch.label}：${msg}`);
  return msg;
}
