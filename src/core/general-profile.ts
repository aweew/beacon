import type { General } from './types';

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
  zhuji: '公绪',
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

/** 首版游戏化专长配置，不作为史实评价或战斗倍率 */
const SPECIALTIES: Record<string, Partial<GeneralAptitudes>> = {
  guanyu: { spear: 'S', halberd: 'A', horse: 'A', ship: 'A' },
  zhangfei: { spear: 'S', halberd: 'A' }, zhaoyun: { spear: 'S', horse: 'S' },
  machao: { horse: 'S', spear: 'A' }, lvbu: { horse: 'S', halberd: 'S', bow: 'A' },
  huangzhong: { bow: 'S' }, taishici: { bow: 'S', horse: 'A', ship: 'A' },
  zhangliao: { horse: 'S', halberd: 'A' }, zhanghe: { spear: 'A', horse: 'A' },
  xiahouyuan: { bow: 'S', horse: 'A' }, gongsunzan: { horse: 'S' },
  zhouyu: { ship: 'S', siege: 'A' }, lvmeng: { ship: 'S', halberd: 'A' },
  luxun: { ship: 'S', siege: 'A' }, ganning: { ship: 'S', bow: 'A' },
  huanggai: { ship: 'S' }, chengpu: { ship: 'A' }, handang: { ship: 'A', bow: 'A' },
  sunjian: { ship: 'A', spear: 'A' }, sunce: { ship: 'A', spear: 'S' },
  zhugeliang: { siege: 'S', bow: 'A' }, jiangwei: { spear: 'S', bow: 'A' },
  caocao: { siege: 'A', horse: 'A' }, liuye: { siege: 'S' },
};

/** 返回人物表字，未收录时返回空串；旧存档同样从静态人物资料读取 */
export const courtesyNameOf = (g: Pick<General, 'id'>): string => Object.hasOwn(COURTESY_NAMES, g.id) ? COURTESY_NAMES[g.id] : '';

/** 以基础统武给陆战通用档，名将专长覆盖；不受宝物、阵营和存档版本影响 */
export const aptitudesOf = (g: Pick<General, 'id' | 'lead' | 'war'>): GeneralAptitudes => {
  const base: AptitudeGrade = Math.max(g.lead, g.war) >= 80 ? 'B' : 'C';
  return { horse: base, halberd: base, bow: base, spear: base, siege: 'C', ship: 'C', ...SPECIALTIES[g.id] };
};
