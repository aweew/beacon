import type { General, SkillDef } from './types';

export const SKILL_CATEGORIES = ['兵种地形', '勇战统御', '谋略反制', '守御军备', '经营后勤', '人才探索'] as const;
export type SkillSeat = 'warrior' | 'strategist' | 'any' | 'action' | 'city';
export const SKILL_SEAT_LABELS: Record<SkillSeat, string> = { warrior: '主将/副将', strategist: '军师', any: '任一战斗席位', action: '执行行动', city: '驻城月结' };

/** 定义技能的作用域与数值，表现层直接读取同一份规则说明 */
const define = (id: string, name: string, category: number, seat: SkillSeat, value: number, desc: string): SkillDef =>
  ({ id, name, category: SKILL_CATEGORIES[category], seat, value, desc });

export const SKILLS: Record<string, SkillDef> = Object.fromEntries([
  define('buzhen', '步阵', 0, 'warrior', .12, '步兵有效兵力 +12%'),
  define('tieqi', '铁骑', 0, 'warrior', .20, '平原、草地骑兵有效兵力 +20%'),
  define('liannu', '连弩', 0, 'warrior', .15, '弓兵有效兵力 +15%'),
  define('zhouzhan', '舟战', 0, 'warrior', .18, '江河、水路水兵有效兵力 +18%'),
  define('shanxing', '山行', 0, 'warrior', .18, '山地、丘陵步兵有效兵力 +18%'),
  define('fubing', '伏兵', 0, 'warrior', .18, '森林、山地防守时步兵与弓兵有效兵力 +18%'),
  define('pozhen', '破阵', 0, 'warrior', .20, '进攻且步兵占比至少50%，本路面对的城防额外加成降低20%'),
  define('shuixi', '水袭', 0, 'warrior', .10, '江河、水路进攻且水兵占比至少50%，本路战力 +10%'),
  define('wushuang', '无双', 1, 'warrior', .20, '本人单挑伤害 +20%'),
  define('xiaoyong', '骁勇', 1, 'warrior', .08, '本人单挑暴击率 +8个百分点，最高30%'),
  define('fenwei', '奋威', 1, 'warrior', .05, '本人单挑获胜，既有战力奖励额外 +5个百分点'),
  define('huwei', '护卫', 1, 'warrior', .15, '本人单挑承伤 -15%'),
  define('guli', '整军', 1, 'any', 8, '本路临时战斗士气 +8，不超过100'),
  define('duanhou', '断后', 1, 'warrior', .12, '进攻未克城时，本路基础伤亡 -12%'),
  define('huoji', '火计', 2, 'strategist', .10, '进攻计策：成功时本路战力 +10%，森林/江河 +16%；可被火备减半'),
  define('liaodi', '料敌', 2, 'strategist', .15, '敌方针对己方的计策成功率 -15个百分点'),
  define('qimou', '奇谋', 2, 'strategist', .12, '智力高于敌方谋略防御时可施计，成功时己方战力 +12%'),
  define('lijian', '离间', 2, 'strategist', 10, '计策成功时，对手本次交锋临时士气 -10，最低5'),
  define('zhenxin', '镇心', 2, 'strategist', .50, '所受离间临时士气损失减半'),
  define('xiemou', '协谋', 2, 'strategist', .04, '成功战力计策额外 +4个百分点；会攻支援按本路兵力占比折算，总计策增益不超过20%'),
  define('huobei', '火备', 2, 'strategist', .50, '敌方火计战力增益减半'),
  define('shenshi', '审势', 2, 'strategist', .10, '兵少于敌方时可施计，成功使己方基础伤亡 -10%'),
  define('gushou', '固守', 3, 'warrior', .20, '防守时城防数值提供的额外战力 +20%'),
  define('xiangyong', '乡勇', 3, 'warrior', .15, '守城藏兵有效兵力 +15%，不增加藏兵人数'),
  define('zhengxun', '整训', 3, 'action', .50, '训兵可转换人数由驻军40%提高至50%，费用不变'),
  define('muyong', '募勇', 3, 'action', .15, '征兵理论人数 +15%，仍受人口与驻军上限限制'),
  define('kenzhi', '垦殖', 4, 'action', .25, '农业行动增长量 +25%'),
  define('tongshang', '通商', 4, 'action', .25, '商业行动增长量 +25%'),
  define('zhulei', '筑垒', 4, 'action', .25, '修城行动增长量 +25%'),
  define('fumin', '抚民', 4, 'action', .20, '安民人口增长量 +20%，费用不变'),
  define('jieliang', '节粮', 4, 'city', .10, '本城驻军与藏兵月耗粮 -10%，同名不叠加'),
  define('fuzhong', '抚众', 4, 'city', 1, '正常发俸且非末城衰减时，本城武将月忠诚增长额外 +1'),
  define('jianxian', '荐贤', 5, 'action', .10, '访贤成功率 +10个百分点，最高95%'),
  define('shanbian', '善辩', 5, 'action', .20, '劝降削减俘虏忠诚的数值 +20%'),
  define('chabao', '察宝', 5, 'action', .15, '寻宝成功率 +15个百分点，最高90%'),
  define('nashi', '纳士', 5, 'action', 10, '本人访贤或劝降成功，新归附武将初始忠诚 +10，最高100'),
  define('jixing', '疾行', 0, 'any', .05, '六角战移动力 +1；城市战平原/草地进攻本路战力 +5%'),
  define('congzhan', '丛战', 0, 'warrior', .12, '森林/丘陵步、弓有效兵力 +12%；六角战该地形攻击伤害 +12%'),
  define('jiezhi', '节制', 1, 'warrior', .15, '本人指挥上限 +15%，城市出兵与六角出征皆适用'),
  define('menglie', '猛烈', 1, 'warrior', .10, '单挑重击不易落空且伤害 +10%；六角战法伤害 +10%'),
  define('shenji', '神机', 2, 'strategist', .10, '主动计策成功率 +10个百分点，仍受80%上限'),
  define('liaoyuan', '燎原', 2, 'strategist', .05, '与火计同席时火计增益最多 +5个百分点（总增益不超过20%）；六角火焰延至三旬且灼伤加重'),
  define('jianbi', '坚壁', 3, 'warrior', .10, '防守时本方兵损 -10%；六角防守受伤 -10%'),
  define('tuntian', '屯田', 4, 'city', .20, '驻城月结粮产 +20%'),
  define('xunliang', '训良', 4, 'action', .10, '执行训兵时转换比例额外 +10%，连同整训最多60%'),
  define('jizhen', '赈济', 4, 'city', .50, '驻城时粮尽逃兵 -50%'),
  define('youlian', '游说', 5, 'action', .10, '执行劝降时成功判定 +10个百分点，最高90%'),
  define('qingyu', '清誉', 5, 'action', .05, '访贤成功率 +5个百分点，归附者忠诚 +5'),
].map((skill) => [skill.id, skill]));

/** 读取本人技能数值，不持有时返回零 */
export const skillValue = (general: Pick<General, 'skills'> | undefined, id: string): number =>
  general?.skills.includes(id) ? SKILLS[id].value : 0;

/** 业务数值限定在合法范围 */
export const clampSkill = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
