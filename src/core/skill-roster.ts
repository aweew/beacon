/** 人工按人物定位分组；配置展开后逐人覆盖，不按属性自动生成 */
export const GENERAL_SKILL_GROUPS: Record<string, string> = {
  buzhen: '刘贤 金旋 刘磐 宗宝 柳毅 夏侯惇 徐晃 于禁 皇甫嵩 朱儁 张郃 曹真 文聘 臧霸 牵招 孙礼 毌丘俭 陈泰 王基 张翼 廖化 关平 向宠 傅彤 傅佥 吴懿 吴班 刘璝 张卫 王匡 鲍信 夏侯尚 夏侯儒 朱灵 路昭 李通 王昶 王浑 司马伷 胡济 王含 孙据 全怿 胡轸 刘岱 种劭 王颀',
  tieqi: '马玩 阎行 马休 马超 庞德 公孙瓒 马腾 马岱 马云禄 曹彰 曹休 张绣 李傕 郭汜 张济 樊稠 牛辅 公孙度 公孙康 公孙渊 夏侯霸 曹纯 司马骏 公孙越 公孙范 蹋顿 轲比能 刘豹 袁熙',
  liannu: '黄忠 太史慈 韩当 孙尚香 曹性',
  zhouzhan: '蔡瑁 程普 朱治 周泰 凌操 徐盛 朱然 朱桓 王濬 黄祖 孙河 吕范 吕据 董袭 孙楷 丁封',
  shanxing: '邓艾 张嶷 贺齐 孟获 祝融 孟优 沙摩柯 雍闿 高定 张燕 冷苞 邓贤 李恢 兀突骨 木鹿大王 带来洞主 陈应 张牛角 北宫伯玉 李文侯 胡车儿',
  fubing: '张任 王平 夏侯渊 郭淮 黄权 孟达 马忠 赵累 吕岱 施绩 士徽 顾承',
  pozhen: '高顺 乐进 魏延 杜预 周处',
  shuixi: '甘宁 蒋钦 凌统 丁奉 潘璋',
  wushuang: '吕布',
  xiaoyong: '鲍隆 武安国 关羽 孙策 文丑 华雄 文鸯 王双 牛金 孙翊 刘封 关兴 张苞 诸葛尚 纪灵 曹肇 邓忠 田续 关银屏 吕玲绮 潘凤 邢道荣 侯成 宋宪 魏续 袁谭 袁尚 孙霸 孙奋 孙匡 陈武 陈表 留赞 朱异 祖茂',
  fenwei: '张飞 颜良',
  huwei: '典韦 许褚 曹昂 曹洪 周仓',
  guli: '曹操 孙权 袁绍 羊祜 陆抗 张辽',
  duanhou: '赵云',
  huoji: '黄盖 陆逊 周瑜',
  liaodi: '诸葛亮 司马懿 田丰 辛宪英 夏侯玄 桓范 司马攸 崔州平 吕凯 张表 杨仪 张琪瑛 陆瑁 陆胤 滕胤 潘濬 边章',
  qimou: '郭嘉 法正 钟会 司马师 司马昭 吕蒙 石广元 孟公威 吴质',
  lijian: '贾诩 李儒 张角 张春华 孙鲁班 许攸 贾充 何晏 贾南风 貂蝉 孙峻 孙綝 周鲂',
  zhenxin: '荀攸 鲁肃 蒋济 陆凯 张悌',
  xiemou: '庞统',
  huobei: '徐庶 程昱',
  shenshi: '成公英 沮授 陈宫 陈登 田豫 韩遂 马谡',
  gushou: '曹仁 郝昭 孙韶 孙桓 诸葛诞 李严 王必 王甫 蒋斌 王邑',
  xiangyong: '审配 严颜 张梁 孙仲 卜己 波才 程远志 邓茂 韩忠 张南 张宝 淳于琼 张勋 桥蕤 严白虎 杨奉 韩暹 郭太 杨柏 曹豹 雷薄 管亥 高升 严政 李乐 赵蒙 眭固 侯音',
  zhengxun: '卢植 姜维 全琮 黄崇 诸葛瞻 贾逵',
  muyong: '孙坚 文钦 董卓',
  kenzhi: '韩玄 王修 士武 杜畿 邓芝 徐邈 刘馥 陶谦 韩馥 孔伷 刘繇 钟离牧',
  tongshang: '糜竺 刘巴 糜芳 顾雍 步骘 袁术 石崇 张世平 苏双 士壹',
  zhulei: '满宠 刘晔',
  fumin: '刘度 刘备 刘虞 刘表 刘焉 刘璋 孙静 孙鲁育 大乔 小乔 吴夫人 卞夫人 甄宓 曹髦 刘谌 刘禅 士燮 曹芳 曹奂 刘琦 刘琮 孙登 孙和 骆统',
  jieliang: '荀彧 蒋琬 张昭 钟繇 陈群 司马孚 王肃 钟毓 裴秀 杜恕 顾谭 徐璆',
  fuzhong: '张鲁 费祎 董允 陈祗 臧洪 司马炎 曹丕 曹叡 曹爽 张纮 陈矫 孙乾 华歆 卫瓘 司马亮 樊建',
  jianxian: '孔融 陈珪 马良 阎象 阎圃 王累 山涛 张华 张温 许靖 许劭 庞德公 司马徽 刘毅',
  shanbian: '巩志 赵范 阳仪 简雍 伊籍 陈震 宗预 诸葛瑾 阚泽 王朗 辛毗 董昭 皇甫郦 李肃 蒋干 郭图 逢纪 杨弘 张肃 谯周 彭羕 黄皓 杨松 岑昏 笮融 许允 王沈 傅玄 王衍 刘伶 陈琳 阮瑀 秦宓 廖立 费诗 郤正 赵咨 沈珩 冯熙 蔡邕 张邈 张超 陈纪 刘艾 师纂 阮籍 刘琰',
  chabao: '张松 虞翻 周群 杨修 曹植 王粲 严畯 程秉 王戎 嵇康 向秀 应玚 徐干 刘桢 蔡琰 管辂 华佗 左慈 于吉 荀勖 陈寿 黄承彦 杜琼 尹默 李譔 诸葛果 黄月英',
  nashi: '王允 蒯良 蒯越 诸葛恪 诸葛绪',
};

export const GENERAL_SKILL_OVERRIDES: Record<string, string[]> = {
  关羽: ['hengdao', 'xiaoyong'], 张飞: ['hezhen', 'menglie'], 赵云: ['mingxin', 'duanhou'],
  马超: ['chitu', 'xiaoyong'], 黄忠: ['chuanyang', 'xiaoyong'], 吕布: ['feichi', 'wushuang'],
  甘宁: ['jinfan', 'shuixi'], 张辽: ['powei', 'guli'],
  周瑜: ['huoji', 'chiyan'], 诸葛亮: ['guanxing', 'qimou'], 司马懿: ['liaodi', 'gushou'],
  刘备: ['fumin', 'nashi'], 荀彧: ['jieliang', 'jianxian'], 张角: ['lijian', 'fuzhong'],
  皇甫嵩: ['buzhen', 'guli'], 朱儁: ['muyong'], 袁绍: ['nashi'],
  徐荣: ['buzhen'], 李典: ['buzhen'], 严纲: ['tieqi'], 田楷: ['buzhen'], 王凌: ['gushou'],
  夏侯渊: ['fubing', 'jixing'], 曹纯: ['tieqi', 'jixing'], 文鸯: ['xiaoyong', 'jixing'],
  王平: ['fubing', 'congzhan'], 祝融: ['shanxing', 'congzhan'],
  曹操: ['guli', 'jiezhi'], 陆抗: ['guli', 'jiezhi'], 羊祜: ['guli', 'jiezhi'], 曹真: ['buzhen', 'jiezhi'],
  颜良: ['fenwei', 'menglie'], 文丑: ['xiaoyong', 'menglie'], 典韦: ['huwei', 'menglie'],
  郭嘉: ['qimou', 'shenji'], 法正: ['qimou', 'shenji'], 荀攸: ['zhenxin', 'shenji'], 田丰: ['liaodi', 'shenji'],
  陆逊: ['huoji', 'liaoyuan'], 黄盖: ['huoji', 'liaoyuan'],
  曹仁: ['gushou', 'jianbi'], 郝昭: ['gushou', 'jianbi'], 于禁: ['buzhen', 'jianbi'], 严颜: ['xiangyong', 'jianbi'],
  邓芝: ['kenzhi', 'tuntian'], 杜畿: ['kenzhi', 'tuntian'], 徐邈: ['kenzhi', 'tuntian'], 蒋琬: ['jieliang', 'tuntian'],
  姜维: ['zhengxun', 'xunliang'], 卢植: ['zhengxun', 'xunliang'], 全琮: ['zhengxun', 'xunliang'], 黄崇: ['zhengxun', 'xunliang'],
  刘虞: ['fumin', 'jizhen'], 张鲁: ['fuzhong', 'jizhen'], 刘表: ['fumin', 'jizhen'], 士燮: ['fumin', 'jizhen'],
  简雍: ['shanbian', 'youlian'], 伊籍: ['shanbian', 'youlian'], 孙乾: ['shanbian', 'youlian'], 诸葛瑾: ['shanbian', 'youlian'],
  孔融: ['jianxian', 'qingyu'], 马良: ['jianxian', 'qingyu'], 山涛: ['jianxian', 'qingyu'], 许劭: ['jianxian', 'qingyu'],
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
