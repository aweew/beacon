/** 人工按人物定位分组；配置展开后逐人覆盖，不按属性自动生成 */
export const GENERAL_SKILL_GROUPS: Record<string, string> = {
  buzhen: '夏侯惇 徐晃 于禁 皇甫嵩 朱儁 张郃 曹真 文聘 臧霸 牵招 孙礼 毌丘俭 陈泰 王基 张翼 廖化 关平 向宠 傅彤 傅佥 吴懿 吴班 刘璝 张卫 王匡 鲍信',
  tieqi: '马超 庞德 公孙瓒 马腾 马岱 马云禄 曹彰 曹休 张绣 李傕 郭汜 张济 樊稠 牛辅 公孙度 公孙康 公孙渊',
  liannu: '黄忠 太史慈 韩当 孙尚香',
  zhouzhan: '蔡瑁 程普 朱治 周泰 凌操 徐盛 朱然 朱桓 王濬',
  shanxing: '邓艾 张嶷 贺齐 孟获 祝融 孟优 沙摩柯 雍闿 高定 张燕 冷苞 邓贤',
  fubing: '张任 王平 夏侯渊 郭淮 黄权 孟达',
  pozhen: '高顺 乐进 魏延 杜预',
  shuixi: '甘宁 蒋钦 凌统 丁奉 潘璋',
  wushuang: '吕布',
  xiaoyong: '关羽 孙策 文丑 华雄 文鸯 王双 牛金 孙翊 刘封 关兴 张苞 诸葛尚 纪灵',
  fenwei: '张飞 颜良',
  huwei: '典韦 许褚 曹昂 曹洪 周仓',
  guli: '曹操 孙权 袁绍 羊祜 陆抗 张辽',
  duanhou: '赵云',
  huoji: '黄盖 陆逊 周瑜',
  liaodi: '诸葛亮 司马懿 田丰 辛宪英',
  qimou: '郭嘉 法正 钟会 司马师 司马昭 吕蒙',
  lijian: '贾诩 李儒 张角 张春华 孙鲁班 许攸',
  zhenxin: '荀攸 鲁肃 蒋济 陆凯 张悌',
  xiemou: '庞统',
  huobei: '徐庶 程昱',
  shenshi: '沮授 陈宫 陈登 田豫 韩遂 马谡',
  gushou: '曹仁 郝昭 孙韶 孙桓 诸葛诞 李严',
  xiangyong: '审配 严颜 张梁 孙仲 卜己 波才 程远志 邓茂 韩忠 张南 张宝 淳于琼 张勋 桥蕤 严白虎 杨奉 韩暹 郭太 杨柏',
  zhengxun: '卢植 姜维 全琮 黄崇 诸葛瞻',
  muyong: '孙坚 文钦 董卓',
  kenzhi: '杜畿 邓芝 徐邈 刘馥 陶谦 韩馥 孔伷 刘繇',
  tongshang: '糜竺 刘巴 糜芳 顾雍 步骘 袁术',
  zhulei: '满宠 刘晔',
  fumin: '刘备 刘虞 刘表 刘焉 刘璋 孙静 孙鲁育 大乔 小乔 吴夫人 卞夫人 甄宓 曹髦 刘谌 刘禅 士燮',
  jieliang: '荀彧 蒋琬 张昭 钟繇 陈群 司马孚',
  fuzhong: '张鲁 费祎 董允 陈祗 臧洪 司马炎 曹丕 曹叡 曹爽 张纮 陈矫 孙乾 华歆 卫瓘',
  jianxian: '孔融 陈珪 马良 阎象 阎圃 王累',
  shanbian: '简雍 伊籍 陈震 宗预 诸葛瑾 阚泽 王朗 辛毗 董昭 皇甫郦 李肃 蒋干 郭图 逢纪 杨弘 张肃 谯周 彭羕 黄皓 杨松 岑昏 笮融',
  chabao: '张松 虞翻 周群 杨修 曹植 王粲 严畯 程秉',
  nashi: '王允 蒯良 蒯越 诸葛恪 诸葛绪',
};

export const GENERAL_SKILL_OVERRIDES: Record<string, string[]> = {
  吕布: ['wushuang', 'tieqi'], 关羽: ['xiaoyong', 'buzhen'], 赵云: ['duanhou', 'huwei'],
  周瑜: ['huoji', 'zhouzhan'], 诸葛亮: ['liaodi', 'qimou'], 司马懿: ['liaodi', 'gushou'],
  刘备: ['fumin', 'nashi'], 荀彧: ['jieliang', 'jianxian'], 张角: ['lijian', 'fuzhong'],
  皇甫嵩: ['buzhen', 'guli'], 朱儁: ['muyong'], 张辽: ['guli', 'duanhou'], 袁绍: ['nashi'],
  孙乾: ['shanbian'], 徐荣: ['buzhen'], 李典: ['buzhen'], 严纲: ['tieqi'], 田楷: ['buzhen'], 王凌: ['gushou'],
};

const byName: Record<string, string[]> = {};
for (const [skill, names] of Object.entries(GENERAL_SKILL_GROUPS)) {
  for (const name of names.split(' ')) byName[name] = [skill];
}
Object.assign(byName, GENERAL_SKILL_OVERRIDES);

/** 新剧本武将必须显式配置，遗漏时立即报错 */
export const skillsForGeneral = (name: string): string[] => {
  const skills = byName[name];
  if (!skills) throw new Error(`武将未配特技：${name}`);
  return [...skills];
};
