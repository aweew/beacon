import { trainingProgress } from './experience';
import type { General } from './types';

export type GeneralArchetype = 'champion' | 'warrior' | 'strategist' | 'civil';

/** 按人物基础属性判定文武原型，供头像和搜索事件共用 */
export const generalArchetype = (g: General): GeneralArchetype => {
  if (g.war >= 88 && g.lead >= 85) return 'champion';
  if (g.war >= 80) return 'warrior';
  if (g.int >= 82) return 'strategist';
  if (g.pol >= 78 && g.war < 70) return 'civil';
  if (g.lead >= 82) return 'champion';
  if (g.war >= 65) return 'warrior';
  if (g.int >= 65) return 'strategist';
  return 'civil';
};

export type AptitudeGrade = 'S' | 'A' | 'B' | 'C';
export type AptitudeType = 'horse' | 'halberd' | 'bow' | 'spear' | 'siege' | 'ship';
export type GeneralAptitudes = Record<AptitudeType, AptitudeGrade>;

/** 人物表字；沿用人物目录 ID，未收录者不以姓名、称号或推测补齐 */
const COURTESY_NAMES: Record<string, string> = {
  caocao: '孟德', liubei: '玄德', guanyu: '云长', zhangfei: '益德', zhaoyun: '子龙',
  machao: '孟起', huangzhong: '汉升', zhugeliang: '孔明', pangtong: '士元', xushu: '元直',
  jiangwei: '伯约', weiyan: '文长', fazheng: '孝直', jianyong: '宪和', mizhu: '子仲',
  sunjian: '文台', sunce: '伯符', sunquan: '仲谋', zhouyu: '公瑾', lusu: '子敬',
  lvmeng: '子明', luxun: '伯言', ganning: '兴霸', taishici: '子义', huanggai: '公覆',
  chengpu: '德谋', handang: '义公', zhuzhi: '君理', xusheng: '文向', dingfeng: '承渊',
  zhangliao: '文远', zhanghe: '儁乂', xuhuang: '公明', yuejin: '文谦', yujin: '文则',
  lidian: '曼成', xuchu: '仲康', pangde: '令明', xiahoudun: '元让', xiahuiyuan: '妙才',
  caoren: '子孝', caohong: '子廉', caochun: '子和', caopi: '子桓', caozhi: '子建',
  caozhang: '子文', caozhen: '子丹', caoang: '子脩', caorui: '元仲',
  xunyu: '文若', xunyou: '公达', guojia: '奉孝', jiaxu: '文和', chengyu: '仲德',
  simayi: '仲达', simashi: '子元', simazhao: '子上', simayan: '安世', manchong: '伯宁',
  liuye: '子扬', chenqun: '长文', zhongyao: '元常', dengai: '士载', zhonghui: '士季',
  yanxing: '彦明', wangxiu: '叔治', jinxuan: '元机',
  lvbu: '奉先', dongzhuo: '仲颖', yuanshao: '本初', yuanshu: '公路',
  liubiao: '景升', liuyan: '君郎', liuzhang: '季玉', kongrong: '文举',
  gongsunzan: '伯珪', gongsundu: '升济', shixie: '威彦', zhanglu: '公祺',
  taoqian: '恭祖', huangquan: '公衡', kuailiang: '子柔', kuaiyue: '异度', caimao: '德珪',
  // 汉末群雄
  luzhi: '子干', huangfusong: '义真', zhujun: '公伟', tianfeng: '元皓',
  chunyuqiong: '仲简', shenpei: '正南', fengji: '元图', xuyou: '子远', guotu: '公则',
  wangyun: '子师', chengong: '公台', kongzhou: '公绪', hanfu: '文节', liuyou: '正礼',
  zanghong: '子源', chendeng: '元龙', chengui: '汉瑜', mateng: '寿成', hansui: '文约',
  gongsunyuan: '文懿', liuyu: '伯安', wangkuang: '公节', baoxin: '允诚',
  caiyong: '伯喈', yuantan: '显思', yuanxi: '显奕', yuanshang: '显甫',
  zhangmiao: '孟卓', zhangchao: '孟高', huzhen: '文才', liudai: '公山',
  xuqiu: '孟玉',
  // 曹魏及西晋
  caoxiu: '文烈', caoshuang: '昭伯', caomao: '彦士', simafu: '叔达',
  duji: '伯侯', wanglang: '景兴', huaxin: '子鱼', xumiao: '景山', jiangji: '子通',
  dongzhao: '公仁', wangcan: '仲宣', yangxiu: '德祖', xinpi: '佐治', chenjiao: '季弼',
  wenpin: '仲业', zangba: '宣高', liufu: '元颖', tianyu: '国让', qianzhao: '子经',
  haozhao: '伯道', guohuai: '伯济', sunli: '德达', wangling: '彦云',
  zhugedan: '公休', guanqiujian: '仲恭', wenqin: '仲若', wenyang: '次骞',
  chentai: '玄伯', wangji: '伯舆', yanghu: '叔子', duyu: '元凯', wangjun: '士治',
  weiguan: '伯玉', jianggan: '子翼', xiahoushang: '伯仁', xiahouxuan: '太初',
  xiahouba: '仲权', xiahouru: '俊林', caofang: '兰卿', caohuan: '景明', caozhao: '长思',
  zhuling: '文博', litong: '文达', xuyun: '士宗', huanfan: '元则', jiakui: '梁道',
  jiachong: '公闾', heyan: '平叔', wangsu: '子雍', zhongyu: '稚叔', wangchang: '文舒',
  wanghun: '玄冲', wangrong: '濬冲', shantao: '巨源', ruanji: '嗣宗', jikang: '叔夜',
  xiangxiu: '子期', liuling: '伯伦', chenlin: '孔璋', ruanyu: '元瑜', yingyang: '德琏',
  xugan: '伟长', liuzhen: '公干', caiyan: '文姬', guanlu: '公明', huatuo: '元化',
  zuoci: '元放', simayou: '大猷', simaliang: '子翼', simazhou: '子将', simajun: '子臧',
  peixiu: '季彦', zhanghua: '茂先', xunxu: '公曾', liuyi: '仲雄', zhouchu: '子隐',
  shichong: '季伦', wangyan: '夷甫', dushu: '务伯', wangshen: '处道', fuxuan: '休奕',
  wuzhi: '季重',
  // 孙吴
  sunyi: '叔弼', sunshao: '公礼', sunhuan: '叔武', sunjing: '幼台',
  sunluban: '大虎', sunluyu: '小虎', zhangzhao: '子布', zhanghong: '子纲',
  zhoutai: '幼平', jiangqin: '公奕', lingtong: '公绩', panzhang: '文珪',
  zhuran: '义封', zhuhuan: '休穆', heqi: '公苗', quanzong: '子璜', guyong: '元叹',
  buzhi: '子山', kanze: '德润', yanfan: '曼才', chengbing: '德枢', yufan: '仲翔',
  zhugejin: '子瑜', zhugeke: '元逊', lukang: '幼节', lukai: '敬风', zhangti: '巨先',
  sundeng: '子高', sunhe: '子孝', sunba: '子威', sunfen: '子扬', sunjun: '子远',
  sunlin: '子通', sunkuang: '季佐', sunhe_wu: '伯海', lvfan: '子衡', lvdai: '定公',
  lvju: '世议', dongxi: '元代', chenwu: '子烈', chenbiao: '文奥', panjun: '承明',
  zhoufang: '子鱼', zhaozi: '德度', shenheng: '仲山', fengxi: '子柔', lumao: '子璋',
  lvyin: '承先', gutan: '子默', gucheng: '子直', zhangwen: '惠恕', luotong: '公绪',
  tengyin: '承嗣', liuzan: '正明', shiji: '公绪', zhonglimu: '子干', zhuyi: '季文',
  zhuji: '公绪', // 旧档中施绩的别名
  // 蜀汉及荆益人物
  mifang: '子方', sunqian: '公祐', yiji: '机伯', chenzhen: '孝起', guanxing: '安国',
  zhangyi: '伯恭', zhangni: '伯岐', wangping: '子均', liaohua: '元俭', zhouqun: '仲直',
  maliang: '季常', masu: '幼常', jiangwan: '公琰', feiyi: '文伟', dongyun: '休昭',
  liyan: '正方', mengda: '子度', chenzhi: '奉宗', zongyu: '德艳', dengzhi: '伯苗',
  zhugezhan: '思远', liushan: '公嗣', liuba: '子初', pengyang: '永年', qiaozhou: '允南',
  wuyi: '子远', wuban: '元雄', zhangsong: '子乔', zhangsu: '君矫',
  xujing: '文休', xushao: '子将', simahui: '德操', qinmi: '子敕', lihui: '德昂',
  lvkai: '季平', mazhong: '德信', zhangbiao: '伯达', yangyi: '威公', liaoli: '公渊',
  liuyan_shu: '威硕', feishi: '公举', duqiong: '伯瑜', yinmo: '思潜', lizhuan: '钦仲',
  xizheng: '令先', fanjian: '长元', chenshou: '承祚', wangfu: '国山', huji: '伟度',
};

/** 按人物目录 ID 配置专长，仅列出与基础档不同的兵种。S 级用于战术编队带兵加成。 */
const SPECIALTIES: Record<string, Partial<GeneralAptitudes>> = {
  caocao: { horse: 'A', halberd: 'A', bow: 'A', spear: 'A', siege: 'A', ship: 'B' }, // 曹操
  xiahoudun: { horse: 'S', halberd: 'A', spear: 'A', siege: 'B' }, // 夏侯惇
  xiahuiyuan: { horse: 'A', bow: 'S', spear: 'A', siege: 'B' }, // 夏侯渊
  caoren: { horse: 'A', halberd: 'S', spear: 'A', siege: 'A', ship: 'B' }, // 曹仁
  caohong: { horse: 'A', halberd: 'A' }, // 曹洪
  caoxiu: { horse: 'A', bow: 'A', ship: 'B' }, // 曹休
  xunyu: { halberd: 'B', bow: 'A', siege: 'A' }, // 荀彧
  luzhi: { halberd: 'B', bow: 'A', spear: 'A', siege: 'B' }, // 卢植
  huangfusong: { horse: 'A', halberd: 'A', bow: 'A', spear: 'A', siege: 'A' }, // 皇甫嵩
  zhujun: { halberd: 'A', spear: 'A', siege: 'A' }, // 朱儁
  zhangjiao: { bow: 'B', spear: 'B' }, // 张角
  zhangbao: { bow: 'B', spear: 'B' }, // 张宝
  zhangliang: { halberd: 'B', spear: 'B' }, // 张梁
  sunzhong: { halberd: 'B', spear: 'B' }, // 孙仲
  bucai: { spear: 'A' }, // 卜己
  bocai: { halberd: 'A' }, // 波才
  chengyuanzhi: { halberd: 'B', spear: 'B' }, // 程远志
  dengmao: { spear: 'B' }, // 邓茂
  hanzhong: { halberd: 'B', spear: 'B' }, // 韩忠
  zhangnan: { halberd: 'B', spear: 'B' }, // 张南
  zhoucang: { halberd: 'A', spear: 'B', ship: 'B' }, // 周仓
  yuanshao: { horse: 'A', bow: 'A', siege: 'B' }, // 袁绍
  yanliang: { horse: 'A', halberd: 'S', spear: 'A' }, // 颜良
  wenchou: { horse: 'A', halberd: 'A', spear: 'A' }, // 文丑
  tianfeng: { halberd: 'B', bow: 'A', spear: 'B', siege: 'A' }, // 田丰
  jushou: { horse: 'B', halberd: 'B', bow: 'A', spear: 'B', siege: 'A' }, // 沮授
  shenpei: { halberd: 'A', bow: 'A', spear: 'B', siege: 'A' }, // 审配
  liubei: { horse: 'B', halberd: 'B', bow: 'B', spear: 'A', siege: 'B', ship: 'B' }, // 刘备
  guanyu: { horse: 'A', halberd: 'A', spear: 'S', siege: 'B', ship: 'A' }, // 关羽
  zhangfei: { horse: 'A', halberd: 'A', spear: 'S', siege: 'B', ship: 'B' }, // 张飞
  sunjian: { horse: 'A', halberd: 'A', spear: 'S', siege: 'B', ship: 'A' }, // 孙坚
  sunce: { horse: 'A', spear: 'S', siege: 'B', ship: 'A' }, // 孙策
  huanggai: { halberd: 'A', bow: 'A', siege: 'B', ship: 'S' }, // 黄盖
  chengpu: { halberd: 'A', bow: 'B', spear: 'A', ship: 'A' }, // 程普
  handang: { horse: 'A', bow: 'A', spear: 'B', ship: 'A' }, // 韩当
  zhuzhi: { halberd: 'B', spear: 'B', ship: 'A' }, // 朱治
  yanyan: { halberd: 'A', bow: 'A', siege: 'B' }, // 严颜
  fazheng: { halberd: 'B', bow: 'A', siege: 'A' }, // 法正
  huangquan: { halberd: 'B', bow: 'B', spear: 'A', siege: 'B', ship: 'A' }, // 黄权
  yangbai: { halberd: 'B', spear: 'B' }, // 杨柏
  zhangliao: { horse: 'S', halberd: 'A', spear: 'A', siege: 'B' }, // 张辽
  zhanghe: { horse: 'A', halberd: 'A', spear: 'S', siege: 'B' }, // 张郃
  xuhuang: { horse: 'A', halberd: 'S', spear: 'A', siege: 'B' }, // 徐晃
  yuejin: { halberd: 'A', spear: 'S', siege: 'B' }, // 乐进
  yujin: { halberd: 'A', bow: 'A', spear: 'A', siege: 'B' }, // 于禁
  lidian: { halberd: 'A', bow: 'A', siege: 'B' }, // 李典
  pangde: { horse: 'S', bow: 'A', spear: 'A' }, // 庞德
  dianwei: { halberd: 'S', spear: 'A' }, // 典韦
  xuchu: { halberd: 'S', spear: 'A' }, // 许褚
  guojia: { horse: 'B', halberd: 'B', bow: 'S', siege: 'A' }, // 郭嘉
  xunyou: { halberd: 'B', bow: 'A', spear: 'B', siege: 'A' }, // 荀攸
  jiaxu: { horse: 'A', halberd: 'B', bow: 'A', spear: 'B', siege: 'A' }, // 贾诩
  chengyu: { halberd: 'A', bow: 'A', spear: 'B', siege: 'A' }, // 程昱
  manchong: { halberd: 'B', bow: 'A', spear: 'B', siege: 'A', ship: 'B' }, // 满宠
  huangzhong: { horse: 'A', bow: 'S', spear: 'A', ship: 'B' }, // 黄忠
  weiyan: { horse: 'A', halberd: 'A', spear: 'S', siege: 'B' }, // 魏延
  liubiao: { spear: 'B', ship: 'B' }, // 刘表
  kuailiang: { ship: 'B' }, // 蒯良
  kuaiyue: { bow: 'B', ship: 'B' }, // 蒯越
  caimao: { bow: 'B', spear: 'B', ship: 'A' }, // 蔡瑁
  shixie: { ship: 'B' }, // 士燮
  gongsundu: { horse: 'A' }, // 公孙度
  zhugeliang: { halberd: 'A', bow: 'A', spear: 'A', siege: 'S', ship: 'B' }, // 诸葛亮
  pangtong: { halberd: 'B', bow: 'A', spear: 'B', siege: 'S', ship: 'A' }, // 庞统
  xushu: { halberd: 'B', bow: 'A', spear: 'A', siege: 'A' }, // 徐庶
  jiangwei: { horse: 'A', bow: 'A', spear: 'S', siege: 'B' }, // 姜维
  zhouyu: { bow: 'A', siege: 'A', ship: 'S' }, // 周瑜
  lvmeng: { halberd: 'A', spear: 'A', siege: 'B', ship: 'S' }, // 吕蒙
  luxun: { bow: 'A', siege: 'A', ship: 'S' }, // 陆逊
  taishici: { horse: 'A', bow: 'S', spear: 'A', ship: 'A' }, // 太史慈
  ganning: { horse: 'A', halberd: 'A', bow: 'A', ship: 'S' }, // 甘宁
  zhaoyun: { horse: 'S', spear: 'S', ship: 'B' }, // 赵云
  machao: { horse: 'S', spear: 'A' }, // 马超
  dongzhuo: { horse: 'A', siege: 'B' }, // 董卓
  lvbu: { horse: 'S', halberd: 'S', bow: 'A' }, // 吕布
  huaxiong: { horse: 'A', halberd: 'A' }, // 华雄
  liru: { horse: 'B', bow: 'A', siege: 'A' }, // 李儒
  xurong: { horse: 'A', bow: 'B', spear: 'A' }, // 徐荣
  gaoshun: { halberd: 'S', spear: 'A', siege: 'A' }, // 高顺
  gongsunzan: { horse: 'S', bow: 'A' }, // 公孙瓒
  yangang: { horse: 'A' }, // 严纲
  tiankai: { horse: 'A', halberd: 'B', spear: 'B' }, // 田楷
  chengong: { horse: 'B', halberd: 'A', bow: 'A', spear: 'B', siege: 'A' }, // 陈宫
  simayi: { horse: 'A', halberd: 'A', bow: 'S', spear: 'A', siege: 'A', ship: 'B' }, // 司马懿
  caoang: { horse: 'B', spear: 'B' }, // 曹昂
  caopi: { horse: 'B', bow: 'B', ship: 'B' }, // 曹丕
  caozhang: { horse: 'S', halberd: 'A', bow: 'A' }, // 曹彰
  caozhen: { horse: 'A', halberd: 'A', siege: 'B' }, // 曹真
  caorui: { siege: 'B' }, // 曹叡
  simashi: { spear: 'A', siege: 'B' }, // 司马师
  simazhao: { siege: 'A' }, // 司马昭
  simayan: { ship: 'B' }, // 司马炎
  chenqun: { siege: 'A' }, // 陈群
  zhongyao: { halberd: 'B', siege: 'A' }, // 钟繇
  duji: { halberd: 'A' }, // 杜畿
  liuye: { bow: 'A', siege: 'S' }, // 刘晔
  jiangji: { bow: 'A', siege: 'B' }, // 蒋济
  wenpin: { halberd: 'A', spear: 'A', siege: 'B', ship: 'A' }, // 文聘
  zangba: { halberd: 'A', spear: 'A' }, // 臧霸
  liufu: { halberd: 'B', siege: 'A' }, // 刘馥
  tianyu: { horse: 'A', bow: 'A' }, // 田豫
  qianzhao: { horse: 'A' }, // 牵招
  haozhao: { halberd: 'A', bow: 'A', siege: 'S' }, // 郝昭
  wangshuang: { horse: 'A', spear: 'A' }, // 王双
  niujin: { halberd: 'A' }, // 牛金
  guohuai: { horse: 'A', halberd: 'A', bow: 'A', siege: 'B' }, // 郭淮
  sunli: { halberd: 'B', spear: 'B' }, // 孙礼
  wangling: { halberd: 'B' }, // 王凌
  zhugedan: { halberd: 'B', bow: 'B', spear: 'B', siege: 'B' }, // 诸葛诞
  guanqiujian: { horse: 'A' }, // 毌丘俭
  wenqin: { horse: 'A' }, // 文钦
  wenyang: { horse: 'S', spear: 'A' }, // 文鸯
  dengai: { horse: 'A', bow: 'A', spear: 'S', siege: 'A' }, // 邓艾
  zhonghui: { siege: 'A' }, // 钟会
  chentai: { horse: 'A', bow: 'A', spear: 'A', siege: 'B' }, // 陈泰
  wangji: { halberd: 'A', spear: 'A', siege: 'B', ship: 'B' }, // 王基
  yanghu: { halberd: 'A', spear: 'A', siege: 'A', ship: 'A' }, // 羊祜
  duyu: { siege: 'S', ship: 'A' }, // 杜预
  wangjun: { siege: 'A', ship: 'S' }, // 王濬
  sunquan: { siege: 'B', ship: 'A' }, // 孙权
  sunyi: { halberd: 'A', spear: 'A', ship: 'B' }, // 孙翊
  sunshao: { halberd: 'A', ship: 'B' }, // 孙韶
  sunhuan: { halberd: 'B', bow: 'B', spear: 'B', ship: 'B' }, // 孙桓
  sunjing: { ship: 'B' }, // 孙静
  sunshangxiang: { bow: 'S', ship: 'B' }, // 孙尚香
  zhangzhao: { bow: 'A', ship: 'B' }, // 张昭
  zhanghong: { siege: 'A', ship: 'B' }, // 张纮
  guyong: { siege: 'A', ship: 'B' }, // 顾雍
  lusu: { halberd: 'B', bow: 'A', siege: 'A', ship: 'S' }, // 鲁肃
  zhoutai: { halberd: 'S', ship: 'A' }, // 周泰
  jiangqin: { bow: 'A', ship: 'S' }, // 蒋钦
  lingcao: { spear: 'A', ship: 'A' }, // 凌操
  lingtong: { halberd: 'A', spear: 'A', ship: 'A' }, // 凌统
  xusheng: { halberd: 'A', bow: 'A', siege: 'A', ship: 'A' }, // 徐盛
  dingfeng: { halberd: 'A', spear: 'A', siege: 'B', ship: 'A' }, // 丁奉
  panzhang: { halberd: 'A', ship: 'A' }, // 潘璋
  zhuran: { halberd: 'A', bow: 'A', siege: 'B', ship: 'A' }, // 朱然
  zhuhuan: { halberd: 'A', spear: 'A', siege: 'B', ship: 'A' }, // 朱桓
  heqi: { spear: 'A', siege: 'B', ship: 'B' }, // 贺齐
  quanzong: { spear: 'B', ship: 'A' }, // 全琮
  buzhi: { ship: 'A' }, // 步骘
  zhugejin: { bow: 'A', ship: 'A' }, // 诸葛瑾
  zhugeke: { bow: 'B', spear: 'B', siege: 'A', ship: 'A' }, // 诸葛恪
  lukang: { halberd: 'A', bow: 'A', spear: 'A', siege: 'A', ship: 'S' }, // 陆抗
  lukai: { bow: 'A', spear: 'B', ship: 'A' }, // 陆凯
  zhangti: { spear: 'B', ship: 'B' }, // 张悌
  yuanshu: { spear: 'B' }, // 袁术
  jiling: { halberd: 'A', spear: 'A' }, // 纪灵
  zhangxun: { halberd: 'B', spear: 'B' }, // 张勋
  qiaorui: { halberd: 'B', spear: 'B' }, // 桥蕤
  liuyou: { ship: 'B' }, // 刘繇
  yanbaihu: { halberd: 'B', spear: 'B' }, // 严白虎
  zanghong: { halberd: 'B' }, // 臧洪
  chendeng: { halberd: 'A', bow: 'A', spear: 'B', siege: 'B', ship: 'A' }, // 陈登
  mifang: { ship: 'B' }, // 糜芳
  liufeng: { spear: 'A' }, // 刘封
  guanping: { halberd: 'A', spear: 'A', ship: 'B' }, // 关平
  guanxing: { horse: 'A', halberd: 'A', spear: 'A' }, // 关兴
  zhangbao_shu: { horse: 'A', spear: 'A' }, // 张苞
  zhangyi: { halberd: 'B', bow: 'B', spear: 'A' }, // 张翼
  zhangni: { bow: 'A', spear: 'A' }, // 张嶷
  wangping: { halberd: 'A', bow: 'A', spear: 'A', siege: 'B' }, // 王平
  liaohua: { halberd: 'B', bow: 'B', spear: 'A', ship: 'B' }, // 廖化
  mayunlu: { horse: 'A', spear: 'A' }, // 马云禄
  jiangwan: { siege: 'A', ship: 'B' }, // 蒋琬
  feiyi: { bow: 'A', siege: 'A' }, // 费祎
  dengzhi: { bow: 'A', spear: 'B' }, // 邓芝
  maliang: { bow: 'A', ship: 'B' }, // 马良
  masu: { bow: 'B' }, // 马谡
  madai: { horse: 'S', spear: 'A' }, // 马岱
  liyan: { halberd: 'A', bow: 'A', siege: 'A', ship: 'B' }, // 李严
  mengda: { halberd: 'B', bow: 'B', spear: 'B', ship: 'B' }, // 孟达
  xiangchong: { halberd: 'B', bow: 'B', spear: 'A' }, // 向宠
  futong: { halberd: 'B', spear: 'B' }, // 傅彤
  fuqian: { spear: 'A' }, // 傅佥
  huangchong: { spear: 'B' }, // 黄崇
  zhugezhan: { halberd: 'B', bow: 'B', spear: 'B', siege: 'B' }, // 诸葛瞻
  zhugeshang: { spear: 'A' }, // 诸葛尚
  menghuo: { halberd: 'A' }, // 孟获
  zhurong: { bow: 'S' }, // 祝融
  mengyou: { halberd: 'B', spear: 'B' }, // 孟优
  shamoke: { halberd: 'A' }, // 沙摩柯
  gaoding: { halberd: 'B', spear: 'B' }, // 高定
  yanxing: { horse: 'S', spear: 'A' }, // 阎行
  maxiu: { horse: 'A' }, // 马休
  mawan: { horse: 'A' }, // 马玩
  chenggongying: { horse: 'A' }, // 成公英
  wuanguo: { halberd: 'A' }, // 武安国
  liupan: { bow: 'B', spear: 'B' }, // 刘磐
  mateng: { horse: 'S' }, // 马腾
  hansui: { horse: 'S', bow: 'B', spear: 'B' }, // 韩遂
  lijue: { horse: 'A' }, // 李傕
  guosi: { horse: 'A' }, // 郭汜
  zhangji: { horse: 'A', spear: 'B' }, // 张济
  zhangxiu: { horse: 'A', spear: 'A' }, // 张绣
  fanchou: { horse: 'A', spear: 'B' }, // 樊稠
  niufu: { horse: 'A' }, // 牛辅
  zhangren: { halberd: 'A', bow: 'S', spear: 'A', siege: 'B' }, // 张任
  lengbao: { halberd: 'B', bow: 'B', spear: 'B' }, // 冷苞
  dengxian: { bow: 'B', spear: 'B' }, // 邓贤
  liugui: { halberd: 'B', spear: 'B', siege: 'B' }, // 刘璝
  wuyi: { spear: 'A', siege: 'B' }, // 吴懿
  wuban: { halberd: 'B', spear: 'B', ship: 'B' }, // 吴班
  zhangsong: { siege: 'B' }, // 张松
  zhangwei: { halberd: 'B', bow: 'B', spear: 'B' }, // 张卫
  gongsunkang: { horse: 'A', bow: 'B', spear: 'B' }, // 公孙康
  gongsunyuan: { horse: 'A', bow: 'B' }, // 公孙渊
  zhangyan: { halberd: 'A' }, // 张燕
  yangfeng: { horse: 'B', spear: 'B' }, // 杨奉
  hanxian: { halberd: 'B', spear: 'B' }, // 韩暹
  wangkuang: { spear: 'B' }, // 王匡
  baoxin: { horse: 'B', spear: 'B' }, // 鲍信
  xiahoushang: { spear: 'A', siege: 'B', ship: 'B' }, // 夏侯尚
  xiahouba: { horse: 'A', spear: 'A' }, // 夏侯霸
  xiahouru: { horse: 'B', halberd: 'B', bow: 'B' }, // 夏侯儒
  caochun: { horse: 'S' }, // 曹纯
  caozhao: { horse: 'B' }, // 曹肇
  caobao: { halberd: 'B', spear: 'B' }, // 曹豹
  zhuling: { horse: 'B', halberd: 'B', spear: 'A' }, // 朱灵
  luzhao: { spear: 'B' }, // 路昭
  wangbi: { halberd: 'B' }, // 王必
  litong: { horse: 'B', halberd: 'B', spear: 'A' }, // 李通
  jiakui: { halberd: 'A', bow: 'B', spear: 'B', siege: 'A', ship: 'B' }, // 贾逵
  wangchang: { halberd: 'A', siege: 'B', ship: 'B' }, // 王昶
  wanghun: { spear: 'A', siege: 'B', ship: 'B' }, // 王浑
  simazhou: { spear: 'B', ship: 'B' }, // 司马伷
  simajun: { horse: 'A', spear: 'B' }, // 司马骏
  zhouchu: { halberd: 'A', spear: 'A', ship: 'B' }, // 周处
  dengzhong: { spear: 'A' }, // 邓忠
  tianxu: { spear: 'B' }, // 田续
  wangqi: { spear: 'B' }, // 王颀
  liuqi: { ship: 'B' }, // 刘琦
  huangzu: { halberd: 'B', bow: 'A', ship: 'A' }, // 黄祖
  zumao: { halberd: 'B', spear: 'B', ship: 'B' }, // 祖茂
  lihui: { halberd: 'B', spear: 'B' }, // 李恢
  mazhong: { bow: 'A' }, // 马忠
  zhangbiao: { spear: 'B' }, // 张表
  yangyi: { siege: 'B' }, // 杨仪
  wangfu: { halberd: 'B' }, // 王甫
  zhaolei: { bow: 'B', spear: 'B', ship: 'B' }, // 赵累
  huji: { halberd: 'B', spear: 'B' }, // 胡济
  wanghan: { spear: 'B' }, // 王含
  jiangbin: { halberd: 'B' }, // 蒋斌
  guanyinping: { halberd: 'A', spear: 'A' }, // 关银屏
  huangyueying: { bow: 'A', siege: 'S' }, // 黄月英
  lvlingqi: { horse: 'A', halberd: 'A' }, // 吕玲绮
  wutugu: { halberd: 'S' }, // 兀突骨
  muludawang: { halberd: 'A' }, // 木鹿大王
  dailaidongzhu: { halberd: 'B', spear: 'B' }, // 带来洞主
  sunjun: { ship: 'B' }, // 孙峻
  sunju: { spear: 'B' }, // 孙据
  sunkai: { ship: 'A' }, // 孙楷
  sunhe_wu: { halberd: 'B', spear: 'B', ship: 'A' }, // 孙河
  lvfan: { bow: 'B', spear: 'B', ship: 'A' }, // 吕范
  lvdai: { ship: 'A' }, // 吕岱
  lvju: { ship: 'A' }, // 吕据
  dongxi: { halberd: 'A', ship: 'A' }, // 董袭
  chenwu: { halberd: 'A', spear: 'A', ship: 'B' }, // 陈武
  chenbiao: { spear: 'B', ship: 'B' }, // 陈表
  panjun: { ship: 'B' }, // 潘濬
  zhoufang: { bow: 'B', ship: 'B' }, // 周鲂
  lvyin: { ship: 'B' }, // 陆胤
  liuzan: { spear: 'A', ship: 'B' }, // 留赞
  shiji: { ship: 'A' }, // 施绩
  zhonglimu: { spear: 'B', ship: 'B' }, // 钟离牧
  zhuyi: { halberd: 'B', spear: 'B', ship: 'B' }, // 朱异
  zhuji: { ship: 'A' }, // 朱绩
  quanyi: { halberd: 'B', spear: 'B', ship: 'B' }, // 全怿
  dingfeng_wu: { halberd: 'B', spear: 'B', ship: 'A' }, // 丁封
  shiyi: { ship: 'B' }, // 士壹
  yuantan: { horse: 'B', spear: 'B' }, // 袁谭
  yuanxi: { horse: 'A' }, // 袁熙
  yuanshang: { horse: 'B', spear: 'B' }, // 袁尚
  gongsunyue: { horse: 'A', spear: 'B' }, // 公孙越
  gongsunfan: { horse: 'A' }, // 公孙范
  leibo: { halberd: 'B', spear: 'B' }, // 雷薄
  guanhai: { halberd: 'A' }, // 管亥
  gaosheng: { spear: 'B' }, // 高升
  chuafeiyan: { halberd: 'B', spear: 'B' }, // 旧档中张燕的别名
  chenying: { spear: 'B' }, // 陈应
  zhangniujiao: { halberd: 'B', spear: 'B' }, // 张牛角
  lile: { spear: 'B' }, // 李乐
  huzhen: { horse: 'A', halberd: 'B', spear: 'B' }, // 胡轸
  tadun: { horse: 'S', bow: 'A' }, // 蹋顿
  kebineng: { horse: 'S', bow: 'A' }, // 轲比能
  liubao: { horse: 'A', bow: 'B' }, // 刘豹
  beigongboyu: { horse: 'A', bow: 'B', spear: 'B' }, // 北宫伯玉
  bianzhang: { horse: 'A' }, // 边章
  liwenhou: { horse: 'A' }, // 李文侯
  panfeng: { halberd: 'B', spear: 'B' }, // 潘凤
  xingdaorong: { halberd: 'B', spear: 'B' }, // 邢道荣
  caoxing: { horse: 'B', bow: 'A' }, // 曹性
  houcheng: { horse: 'B', spear: 'B' }, // 侯成
  songxian: { horse: 'B', spear: 'B' }, // 宋宪
  weixu: { horse: 'B', spear: 'B' }, // 魏续
  liudai: { spear: 'B' }, // 刘岱
  hucheer: { halberd: 'B', spear: 'B' }, // 胡车儿
  suigu: { halberd: 'B', spear: 'B' }, // 眭固
  houyin: { halberd: 'B', spear: 'B' }, // 侯音
};

/** 返回人物表字，未收录时返回空串；旧存档同样从静态人物资料读取 */
export const courtesyNameOf = (g: Pick<General, 'id'>): string => Object.hasOwn(COURTESY_NAMES, g.id) ? COURTESY_NAMES[g.id] : '';

/** 统武决定陆战基础档，智力补弩兵、政治补器械，最后按人物专长覆盖；不受宝物、阵营和存档版本影响 */
export const baseAptitudesOf = (g: Pick<General, 'id' | 'lead' | 'war'> & Partial<Pick<General, 'int' | 'pol'>>): GeneralAptitudes => {
  const base: AptitudeGrade = Math.max(g.lead, g.war) >= 80 ? 'B' : 'C';
  return {
    horse: base, halberd: base, bow: (g.int ?? 0) >= 80 ? 'B' : base, spear: base,
    siege: (g.pol ?? 0) >= 80 ? 'B' : 'C', ship: 'C',
    ...SPECIALTIES[g.id],
  };
};

/** 各兵种独立晋级，属性成长和宝物不改变其他兵种的初始档位 */
export const aptitudesOf = (g: Parameters<typeof baseAptitudesOf>[0] & Pick<General, 'experience'>): GeneralAptitudes => {
  const grades = baseAptitudesOf(g);
  if (g.experience) {
    for (const type of Object.keys(g.experience.training) as AptitudeType[]) {
      grades[type] = trainingProgress(grades[type], g.experience.training[type] ?? 0).grade;
    }
  }
  return grades;
};
