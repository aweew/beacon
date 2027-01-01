import type { General, SkillDef } from './types';

export const SKILL_CATEGORIES = ['兵种地形', '勇战统御', '谋略反制', '守御军备', '经营后勤', '人才探索'] as const;
export type SkillSeat = 'warrior' | 'strategist' | 'any' | 'action' | 'city';

/** 机制型特技以 1 表示持有，数值型特技保留实际系数，表现层直接读取同一份规则说明 */
const define = (id: string, name: string, category: number, seat: SkillSeat, value: number, desc: string): SkillDef =>
  ({ id, name, category: SKILL_CATEGORIES[category], seat, value, desc });

export const SKILLS: Record<string, SkillDef> = Object.fromEntries([
  define('hengdao', '横刀', 1, 'warrior', 1, '对武力低于自己的武将发动战法时，必定暴击。'),
  define('hezhen', '喝阵', 1, 'warrior', 1, '对武力低于自己的武将发动枪兵、戟兵战法时，必定暴击。'),
  define('mingxin', '明心', 3, 'warrior', 1, '担任主将或副将时，本队免疫敌军计略。地面火焰仍会造成伤害。'),
  define('chitu', '驰突', 0, 'warrior', 1, '骑兵突击推开敌军后，立即跟进可通行且无火、无设施的原位。'),
  define('chuanyang', '穿杨', 0, 'warrior', 1, '弩兵可越山射击，敌军也无法借森林躲箭。'),
  define('feichi', '飞驰', 0, 'warrior', 1, '担任主将时，脱离敌军控制区不额外消耗移动力。'),
  define('dunzou', '遁走', 0, 'warrior', 1, '可通行地形按平地耗力，进出敌军控制区不减速、不停步。仍受水陆通行、占格与障碍限制。'),
  define('powei', '破围', 1, 'warrior', 1, '本队兵力少于目标时，近战出击不受反击。'),
  define('jinfan', '锦帆', 0, 'warrior', 1, '舟师贴身普攻也能推开敌军。'),
  define('guanxing', '观星', 2, 'strategist', 1, '对智力低于自己的敌军施计必成，免疫优先。'),
  define('chiyan', '赤焰', 2, 'strategist', 1, '军师用火计点燃敌军所在格时，火势蔓延至相邻的可燃空地。'),
  define('buzhen', '步阵', 0, 'warrior', 1, '枪兵、戟兵可抵挡推击。'),
  define('tieqi', '铁骑', 0, 'warrior', 1, '骑兵在平原普攻也能推开敌军。'),
  define('liannu', '连弩', 0, 'warrior', 1, '弩兵远射时，连带射中目标旁另一支可远射的敌军。'),
  define('zhouzhan', '舟战', 0, 'warrior', 1, '舟师按最高水军适性航行。'),
  define('shanxing', '山行', 0, 'warrior', 1, '步骑登山按最高兵种适性行军。'),
  define('fubing', '伏兵', 0, 'warrior', .18, '从森林或山地发起近战，敌军无法反击这次攻击。'),
  define('pozhen', '破阵', 0, 'warrior', .20, '枪兵、骑兵或舟师施展推击战法时，可突破步阵。'),
  define('shuixi', '水袭', 0, 'warrior', .10, '舟师从水面攻击岸上部队，使其本月无法反击。'),
  define('wushuang', '无双', 1, 'warrior', 1, '近战普攻时，横扫一支同时紧邻双方的敌军。'),
  define('xiaoyong', '骁勇', 1, 'warrior', 1, '战法击溃主目标时，返还本次战法消耗的气力。'),
  define('fenwei', '奋威', 1, 'warrior', .05, '主动攻击击溃主目标后，本队身边的敌军本月无法反击。'),
  define('huwei', '护卫', 1, 'warrior', 1, '本队未溃退时，相邻友军不会因被夹击而多受伤害。'),
  define('guli', '整军', 1, 'any', 8, '待命时，本队恢复 5 点士气。'),
  define('duanhou', '断后', 1, 'warrior', .12, '担任主将时，脱离敌军控制区少耗 1 点移动力。'),
  define('huoji', '火计', 2, 'strategist', .10, '军师可点燃地格，烧伤格内的部队。火势通常持续两个月。'),
  define('liaodi', '料敌', 2, 'strategist', 1, '识破智力不高于自己的敌军计略。地面火焰仍会造成伤害。'),
  define('qimou', '奇谋', 2, 'strategist', .12, '军师可扰乱敌军，使其下次行动移动力减半，无法使用战法和计略。'),
  define('lijian', '离间', 2, 'strategist', 10, '军师可离间敌军，成功后目标士气 -12。'),
  define('zhenxin', '镇心', 2, 'strategist', 1, '担任军师时，全队免疫离间。'),
  define('xiemou', '协谋', 2, 'strategist', .04, '担任军师时，可借用相邻友军军师的火计、离间和奇谋。友军须未溃退且未受扰乱。'),
  define('huobei', '火备', 2, 'strategist', .50, '担任军师时，本队受到的火焰伤害减半。'),
  define('shenshi', '审势', 2, 'strategist', .10, '担任军师时，部队受到兵力更多的敌军攻击，不会被击退。'),
  define('gushou', '固守', 3, 'warrior', .20, '驻守据点时，敌方战法对城墙的破坏与普攻相同。'),
  define('xiangyong', '乡勇', 3, 'warrior', .15, '驻守有民兵的据点时，守军可向另一支射程内的敌军放箭。'),
  define('zhengxun', '整训', 3, 'action', .50, '训练时，单次可改练的人数上限从驻军的40%提高到50%，费用不变'),
  define('muyong', '募勇', 3, 'action', .15, '征兵人数增加 15%。'),
  define('kenzhi', '垦殖', 4, 'action', 1, '执行屯田时同步收获一批军粮，无需等到秋收。'),
  define('tongshang', '通商', 4, 'action', 1, '兴商时同步收取一笔商税，无需等到税季。'),
  define('zhulei', '筑垒', 4, 'action', 1, '修城时，即使城池被围也能照常施工。'),
  define('fumin', '抚民', 4, 'action', .20, '安民时，新增人口增加 20%。'),
  define('jieliang', '节粮', 4, 'city', .10, '驻城时驻军和民兵每月耗粮 -10%，出征时本队享受同样效果。同名特技不叠加。'),
  define('fuzhong', '抚众', 4, 'city', 1, '驻城时，即使当月欠俸，城内友将也不会因此降低忠诚。'),
  define('jianxian', '荐贤', 5, 'action', 1, '访得人才时，优先引荐单项能力最高的在野武将。'),
  define('shanbian', '善辩', 5, 'action', .20, '劝降时，俘虏的忠诚下降幅度增加 20%。'),
  define('chabao', '察宝', 5, 'action', 1, '寻宝成功时，优先找到城中品级最高的宝物。'),
  define('nashi', '纳士', 5, 'action', 10, '搜索或劝降成功时，新归附武将的忠诚增加 10 点。'),
  define('jixing', '疾行', 0, 'any', .05, '本队每月移动力 +1；含名马等加成，上限为兵种基础的 1.5 倍。'),
  define('congzhan', '丛战', 0, 'warrior', 1, '枪兵、戟兵、弩兵和骑兵穿越森林与丘陵如履平地。'),
  define('jiezhi', '节制', 1, 'warrior', .15, '担任主将时，带兵上限提高 15%。'),
  define('menglie', '猛烈', 1, 'warrior', 1, '推击战法受阻时，主目标本月无法反击。'),
  define('shenji', '神机', 2, 'strategist', 1, '军师可施展扰乱，且必定成功，识破与免疫优先。'),
  define('liaoyuan', '燎原', 2, 'strategist', 1, '军师用火计点燃的地格多烧一个月。'),
  define('jianbi', '坚壁', 3, 'warrior', .10, '本队不会因被夹击而多受伤害。'),
  define('tuntian', '屯田', 4, 'city', .20, '驻城时，四月收税还可收获一批军粮。同名特技不叠加。'),
  define('xunliang', '训良', 4, 'action', .10, '训练时，单次可改练的驻军比例 +10%。兼有整训时，最多可改练60%的驻军'),
  define('jizhen', '赈济', 4, 'city', .50, '驻城时，断粮仍会降低士气，但驻军不会因断粮逃散。'),
  define('youlian', '游说', 5, 'action', 1, '劝降后若俘虏忠诚耗尽，必定归降。'),
  define('qingyu', '清誉', 5, 'action', .05, '搜索武将的成功率提高 5 个百分点，新归附武将的忠诚增加 5 点。'),
].map((skill) => [skill.id, skill]));

/** 读取本人技能数值，不持有时返回零 */
export const skillValue = (general: Pick<General, 'skills'> | undefined, id: string): number =>
  general?.skills.includes(id) ? SKILLS[id].value : 0;

/** 业务数值限定在合法范围 */
export const clampSkill = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
