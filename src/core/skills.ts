import type { General, SkillDef } from './types';

export const SKILL_CATEGORIES = ['兵种地形', '勇战统御', '谋略反制', '守御军备', '经营后勤', '人才探索'] as const;
export type SkillSeat = 'warrior' | 'strategist' | 'any' | 'action' | 'city';

/** 定义技能的作用域与数值，表现层直接读取同一份规则说明 */
const define = (id: string, name: string, category: number, seat: SkillSeat, value: number, desc: string): SkillDef =>
  ({ id, name, category: SKILL_CATEGORIES[category], seat, value, desc });

export const SKILLS: Record<string, SkillDef> = Object.fromEntries([
  define('hengdao', '横刀', 1, 'warrior', .12, '敌方有战将且关羽武力高于所有敌方战将时，城市战中本路战力 +12%，六角战中对敌军伤害 +12%'),
  define('hezhen', '喝阵', 1, 'warrior', .18, '城市战中，进攻时步兵战力 +18%。六角战中，枪兵、戟兵使用战法时对主目标部队伤害 +18%'),
  define('mingxin', '明心', 3, 'warrior', .20, '担任主将或副将时，敌军对本队施计成功率 -20%，最低5%'),
  define('chitu', '驰突', 0, 'warrior', .20, '城市战中，在平原或草地作战时骑兵战力 +20%。六角战中，骑兵突击对敌军伤害 +20%'),
  define('chuanyang', '穿杨', 0, 'warrior', .18, '城市战中，弓兵战力 +18%。六角战中，弩兵射击距离至少2格的敌军时伤害 +18%'),
  define('feichi', '飞驰', 0, 'warrior', .15, '城市战中，骑兵战力 +15%。六角战中，担任主将时离开敌军控制区不额外消耗移动力'),
  define('powei', '破围', 1, 'warrior', .15, '本路兵力少于交锋的敌军时，城市战中本路战力 +15%，六角战中对敌军伤害 +15%。守城藏兵计入兵力'),
  define('jinfan', '锦帆', 0, 'warrior', .18, '城市战中，江河或水路上的水兵战力 +18%。六角战中，舟师对敌军伤害 +18%'),
  define('guanxing', '观星', 2, 'strategist', .15, '担任军师且智力高于敌方时，己方施计成功率 +15%，敌方施计成功率 -15%，成功率限于5%至80%'),
  define('chiyan', '赤焰', 2, 'strategist', .06, '本人使用火计时，城市战中战力额外 +6%，最高20%。六角战中，点火时立即烧伤目标兵力的6%，后续火伤不变'),
  define('buzhen', '步阵', 0, 'warrior', .12, '城市战中，步兵战力 +12%，人数不变。六角战中，枪兵、戟兵对敌军伤害 +10%'),
  define('tieqi', '铁骑', 0, 'warrior', .20, '城市战中，平原或草地上的骑兵战力 +20%。六角战中，骑兵在平原上对敌军伤害 +15%'),
  define('liannu', '连弩', 0, 'warrior', .15, '城市战中，弓兵战力 +15%。六角战中，弩兵对敌军伤害 +12%'),
  define('zhouzhan', '舟战', 0, 'warrior', .18, '城市战中，江河或水路上的水兵战力 +18%。六角战中，舟师对敌军伤害 +10%'),
  define('shanxing', '山行', 0, 'warrior', .18, '城市战中，步兵在山地或丘陵作战时战力 +18%'),
  define('fubing', '伏兵', 0, 'warrior', .18, '城市战中，在森林或山地防守时，步兵和弓兵战力 +18%'),
  define('pozhen', '破阵', 0, 'warrior', .20, '城市战中，本路进攻时若步兵占比至少50%，敌军从城防获得的额外战力降低20%'),
  define('shuixi', '水袭', 0, 'warrior', .10, '城市战中，在江河或水路进攻时，若水兵占比至少50%，本路总战力 +10%'),
  define('wushuang', '无双', 1, 'warrior', .20, '单挑时，自己造成的伤害 +20%'),
  define('xiaoyong', '骁勇', 1, 'warrior', .08, '单挑时，自己的暴击率 +8%，上限从25%提高到30%'),
  define('fenwei', '奋威', 1, 'warrior', .05, '赢得单挑后，本方在这场战斗中的战力奖励从 +12% 提高到 +17%'),
  define('huwei', '护卫', 1, 'warrior', .15, '单挑时，自己受到的伤害 -15%'),
  define('guli', '整军', 1, 'any', 8, '城市战中，本路士气临时 +8。六角战中，待命时本队恢复5点士气。士气上限为100'),
  define('duanhou', '断后', 1, 'warrior', .12, '城市战中，未攻下目标时本路伤亡 -12%。六角战中，担任主将时离开敌军控制区少耗1点移动力'),
  define('huoji', '火计', 2, 'strategist', .10, '城市战中，进攻时施计成功，本路战力 +10%，在森林或江河改为 +16%。六角战中，可点火，通常燃烧2个月'),
  define('liaodi', '料敌', 2, 'strategist', .15, '担任军师时，敌军对本队施计成功率 -15%，最低5%'),
  define('qimou', '奇谋', 2, 'strategist', .12, '城市战中，智力胜过敌方军师（无军师时取战将最高智力）才可施计，成功后本路战力 +12%。六角战中，可扰乱敌军，使其移动力减半，暂时无法使用战法和计略'),
  define('lijian', '离间', 2, 'strategist', 10, '施计成功后，城市战中敌军本次交锋士气 -10，最低为5。六角战中，目标部队士气 -12'),
  define('zhenxin', '镇心', 2, 'strategist', .50, '敌军离间成功时，损失的士气减半。城市战只损失5点，六角战只损失6点'),
  define('xiemou', '协谋', 2, 'strategist', .04, '城市战中，火计或奇谋成功时，战力额外 +4%，最高20%。多路会攻时按本路兵力占比支援各路'),
  define('huobei', '火备', 2, 'strategist', .50, '城市战中，敌军火计带来的战力加成减半。六角战中，本队受到的火焰伤害减半'),
  define('shenshi', '审势', 2, 'strategist', .10, '城市战中，己方兵力少于敌军时可施计，成功后己方伤亡 -10%。守军兵力包含藏兵'),
  define('gushou', '固守', 3, 'warrior', .20, '城市战中，防守时城防带来的额外战力 +20%'),
  define('xiangyong', '乡勇', 3, 'warrior', .15, '城市战中，守城时藏兵战力 +15%，藏兵人数不变'),
  define('zhengxun', '整训', 3, 'action', .50, '训兵时，单次可改练的人数上限从驻军的40%提高到50%，费用不变'),
  define('muyong', '募勇', 3, 'action', .15, '征兵时，招募人数 +15%，最多招募本城人口的6%，且不能超过驻军上限'),
  define('kenzhi', '垦殖', 4, 'action', .25, '执行屯田时，农业增长量 +25%'),
  define('tongshang', '通商', 4, 'action', .25, '执行兴商时，商业增长量 +25%'),
  define('zhulei', '筑垒', 4, 'action', .25, '执行筑城时，城防增长量 +25%'),
  define('fumin', '抚民', 4, 'action', .20, '安民时，新增人口 +20%，费用不变'),
  define('jieliang', '节粮', 4, 'city', .10, '驻城时，驻军和藏兵每月耗粮 -10%。六角战中，随军出征也能使本队每月耗粮减少10%。同名特技不叠加'),
  define('fuzhong', '抚众', 4, 'city', 1, '城市战中，势力还有至少两座城且按时发俸时，本城武将每月忠诚额外 +1，主公除外'),
  define('jianxian', '荐贤', 5, 'action', .10, '搜索武将时，成功率 +10%，最高95%'),
  define('shanbian', '善辩', 5, 'action', .20, '劝降时，俘虏本次损失的忠诚增加20%'),
  define('chabao', '察宝', 5, 'action', .15, '寻宝时，成功率 +15%，最高90%'),
  define('nashi', '纳士', 5, 'action', 10, '亲自搜索或劝降成功时，新归附武将的初始忠诚 +10，最高100'),
  define('jixing', '疾行', 0, 'any', .05, '城市战中，在平原或草地进攻时本路战力 +5%。六角战中，本队移动力 +1，最高6点'),
  define('congzhan', '丛战', 0, 'warrior', .12, '在森林或丘陵作战时，城市战中步兵和弓兵战力 +12%，六角战中本队对敌军伤害 +12%'),
  define('jiezhi', '节制', 1, 'warrior', .15, '本人的带兵上限 +15%。六角战中，担任主将时生效，仍受部队人数上限限制'),
  define('menglie', '猛烈', 1, 'warrior', .10, '单挑时，重击落空率从25%降至8%，重击伤害 +10%。六角战中，战法对主要目标部队的伤害 +10%'),
  define('shenji', '神机', 2, 'strategist', .10, '担任军师时，主动施计的成功率 +10%，最高80%'),
  define('liaoyuan', '燎原', 2, 'strategist', .05, '本人使用火计时，城市战中战力额外 +5%，最高20%。六角战中，燃烧持续3个月，点火时伤害从目标兵力的3%提高到5%'),
  define('jianbi', '坚壁', 3, 'warrior', .10, '城市战中，守军伤亡 -10%。六角战中，本队受到的敌军攻击伤害 -10%'),
  define('tuntian', '屯田', 4, 'city', .20, '城市战中，驻城时，本城十月农业产粮 +20%，多人持有只生效一次'),
  define('xunliang', '训良', 4, 'action', .10, '训兵时，单次可改练的驻军比例 +10%。兼有整训时，最多可改练60%的驻军'),
  define('jizhen', '赈济', 4, 'city', .50, '城市战中，所在城池断粮时，驻军逃兵人数减半，多人持有只生效一次'),
  define('youlian', '游说', 5, 'action', .10, '劝降时，俘虏归降的概率 +10%，最高90%'),
  define('qingyu', '清誉', 5, 'action', .05, '搜索武将时，成功率 +5%，最高95%。搜索成功后，新归附武将的初始忠诚 +5'),
].map((skill) => [skill.id, skill]));

/** 读取本人技能数值，不持有时返回零 */
export const skillValue = (general: Pick<General, 'skills'> | undefined, id: string): number =>
  general?.skills.includes(id) ? SKILLS[id].value : 0;

/** 业务数值限定在合法范围 */
export const clampSkill = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
