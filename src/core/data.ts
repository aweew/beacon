import { initEncounters } from './encounters';
import { SPECIAL_CHARACTERS } from './special-characters';
import { skillsForGeneral } from './skill-roster';
import { EXTRA_GENERALS } from './general-catalog';
import { HERO_GENERALS } from './hero-catalog';
import { birthCityOf, debutMonthOf, debutYearOf, hasDebuted } from './general-origins';
import { CITY_LOCATIONS, projectGeo } from './geography';
import { apportionMix, mixTotal, recruitBias } from './units';
import { City, CityTierDef, CityTierId, Faction, FactionId, General, GameState, NodeKind, ScenarioId, TerrainId, TreasureDef, TreasureState } from './types';
import { Rng } from './rng';
import { initialRankFor } from './ranks';

export { SKILLS } from './skills';
export { initialRankFor, nextRankOf, RANK_LADDER, RANKS } from './ranks';

// ---------- 城池等级（配表即内容）：规模定等级，等级定功能 ----------
// 小城池：仅可自守，无攻城器械、不可动员民兵；
// 中城池：动员民兵（3000）、云梯冲车；
// 大城池：民兵7000、井阑霹雳、城防愈固；
// 特大城池：民兵12000、攻具完备、城防加成最高，最难攻破。

export const CITY_TIERS: Record<CityTierId, CityTierDef> = {
  small: {
    id: 'small', name: '小城池',
    garrisonBase: 6000, reserveCap: 0, defenseCap: 400, recruitBase: 900,
    siegeName: '', siegeBonus: 1.0, wallBonus: 1.0,
    desc: '斗之城邑，仅可自守：无攻城器械，不可动员民兵，征募有限。',
  },
  medium: {
    id: 'medium', name: '中城池',
    garrisonBase: 11000, reserveCap: 3000, defenseCap: 480, recruitBase: 1150,
    siegeName: '云梯冲车', siegeBonus: 1.08, wallBonus: 1.05,
    desc: '可动员民兵三千，出战有云梯冲车之利。',
  },
  large: {
    id: 'large', name: '大城池',
    garrisonBase: 15500, reserveCap: 7000, defenseCap: 560, recruitBase: 1400,
    siegeName: '井阑霹雳', siegeBonus: 1.15, wallBonus: 1.12,
    desc: '民兵七千，井阑霹雳俱全，城垣高固，易守难攻。',
  },
  mega: {
    id: 'mega', name: '特大城池',
    garrisonBase: 19000, reserveCap: 12000, defenseCap: 650, recruitBase: 1650,
    siegeName: '土山云梯全套', siegeBonus: 1.22, wallBonus: 1.2,
    desc: '帝州雄城：民兵一万二千，攻具完备，城防冠绝天下，最难攻破。',
  },
};

/** 城池等级：城池按规模定级（size≥5 特大 / 4 大 / 3 中 / 其余小）；副城关隘港口皆按小城池待之 */
export function tierOfCity(c: Pick<City, 'kind' | 'size'>): CityTierDef {
  if (c.kind !== 'city') return CITY_TIERS.small;
  if (c.size >= 5) return CITY_TIERS.mega;
  if (c.size === 4) return CITY_TIERS.large;
  if (c.size === 3) return CITY_TIERS.medium;
  return CITY_TIERS.small;
}

// ---------- 宝物配表（名称与典故均为公有领域素材） ----------

export const TREASURES: Record<string, TreasureDef> = {
  qinglong: {
    id: 'qinglong', name: '青龙偃月刀', kind: 'blade', rarity: 'legend',
    effects: { war: 9, lead: 2 },
    desc: '武力+9 统率+2',
    lore: '重八十二斤，冷艳锯出鞘，天下武将莫不名寒。',
    story: '重八十二斤，刀身冷艳如新月。关羽得之，温酒斩华雄、袁绍阵前诛颜良，威震华夏。此刀随关羽转战荆州、水淹七军、生擒于禁，斫将如神；关羽败走麦城后神兵下落成谜，后世径称「关王刀」。',
  },
  redhare: {
    id: 'redhare', name: '赤兔马', kind: 'horse', rarity: 'legend',
    effects: { war: 7, lead: 4 },
    desc: '武力+7 统率+4 移动+2',
    lore: '人中吕布，马中赤兔。日行千里，追击无敌。',
    story: '董卓以此马笼络吕布，吕布乘之，天下无双；下邳白门楼布败，马归于曹操。曹操以赠关羽，羽念兄长刘备，虽受赐而不肯独乘——马中君子，古来一人而已。',
    move: 2,
  },
  yuxi: {
    id: 'yuxi', name: '传国玉玺', kind: 'jade', rarity: 'legend',
    effects: { pol: 7, int: 2 },
    desc: '政治+7 智力+2',
    lore: '受命于天，既寿永昌。得玺者，群雄讨之。',
    story: '孙坚于洛阳井中得玺，其后袁术挟之以称帝，旋即败亡，玺遂转于曹操之手。得之无益、失之无伤，而豪杰争之、血流漂杵——此玺盖天下之符号也。',
  },
  heshibi: {
    id: 'heshibi', name: '和氏璧', kind: 'jade', rarity: 'legend',
    effects: { pol: 6 },
    desc: '政治+6',
    lore: '完整无缺，价值十五城，见者识其贵。',
    story: '卞和得玉璞于楚山，先后献厉王、武王，玉人皆相为石，屡遭刖足；文王即位，和抱璞哭于山下，王使理其璞，果得美玉。后归赵国，秦赵相争，蔺相如奉璧入秦、完璧归赵——后世以「完璧」喻之。',
  },
  yitian: {
    id: 'yitian', name: '倚天剑', kind: 'sword', rarity: 'epic',
    effects: { war: 7 },
    desc: '武力+7',
    lore: '倚天出鞘，专斩国贼。王允借之，董卓授首。',
    story: '与青釭同出汉宫左藏，帝室之器。王允授之吕布，董卓既诛，剑归曹操；曹操常佩以行军，斩骄将、肃军纪，莫敢犯者。倚天出鞘，天下莫之能当。',
  },
  shemao: {
    id: 'shemao', name: '丈八蛇矛', kind: 'spear', rarity: 'epic',
    effects: { war: 6 },
    desc: '武力+6',
    lore: '蛇矛并举，当阳桥上一喝，退曹家百万兵。',
    story: '张飞益德以此矛随其转战：入川义释严颜、瓦口关智激张郃；当阳桥头据水断桥、瞋目横矛，疑兵有隙，独身断后。蛇矛所指，蜀汉旗帜也。',
  },
  hufu: {
    id: 'hufu', name: '虎符', kind: 'tally', rarity: 'epic',
    effects: { lead: 6 },
    desc: '统率+6',
    lore: '符分两半，合符乃可征发一军；兵权在握，威加三军。',
    story: '符分两半，右留京师、左付边将；使者持节而来，合符乃信，然后可以征发一军。魏王窃符以救邯郸，兵符所在，即兵权所在——得符者，威加三军。',
  },
  sunzi: {
    id: 'sunzi', name: '孙子兵法', kind: 'book', rarity: 'epic',
    effects: { int: 5, lead: 3 },
    desc: '智力+5 统率+3',
    lore: '兵者，诡道也。知彼知己，百战不殆。',
    story: '孙武以所著十三篇见吴王阖闾，试以妇人而斩队长，于是用为将。其书言兵之诡道、虚实、火势、九地，曹操为之作注，传之千载，兵家之宗也。',
  },
  shezhou: {
    id: 'shezhou', name: '犀甲', kind: 'armor', rarity: 'epic',
    effects: { lead: 3, war: 3 },
    desc: '统率+3 武力+3',
    lore: '七层犀甲复合而成，箭石不能伤。',
    story: '七层犀甲复合而压，箭石不能伤。汉制唯近侍宠将得赐；将军得此甲，三军恃之为胆。',
  },
  qinggang: {
    id: 'qinggang', name: '青釭剑', kind: 'sword', rarity: 'rare',
    effects: { war: 5, pol: 3 },
    desc: '武力+5 政治+3',
    lore: '古之青釭，吹毛断发，历代表其锋锐。',
    story: '曹操常佩此剑以征天下；后以赐夏侯恩。恩持之行于长坂坡，为赵云所夺——吹毛断发之锋，终归常山赵子龙。',
  },
  qingping: {
    id: 'qingping', name: '尉缭子', kind: 'book', rarity: 'rare',
    effects: { lead: 5 },
    desc: '统率+5',
    lore: '古之兵书，练兵治军之法，将兵者所当究心。',
    story: '旧题尉缭撰，言兵者顺天反时、因人举措，尤重治军：绳索之设、金鼓之令、刑德之柄。与孙子兵法并传，为历代将略所宗。',
  },
  luzhulu: {
    id: 'luzhulu', name: '夜光杯', kind: 'vessel', rarity: 'rare',
    effects: { pol: 3, int: 2 },
    desc: '政治+3 智力+2',
    lore: '白玉雕成，夜间发光，置酒于中，洞见毫发。',
    story: '白玉所雕，夜间自发微光，置酒其中，洞见毫发。传说出自西域、献于汉宫。王翰尝于宴上赋诗：「醉卧沙场君莫笑，古来征战几人回」，杯盏之间，见边塞之豪奢。',
  },
  dilu: {
    id: 'dilu', name: '的卢', kind: 'horse', rarity: 'epic',
    effects: { war: 3 },
    desc: '武力+3 移动+2 可涉江河',
    lore: '世传妨主，独能救主——檀溪一跃，若生羽翼。',
    story: '荆州名马，相传其相妨主。刘备曰：「吾未尝负马，马其负我乎？」爱之不舍。后襄阳之难，乘之夜走檀溪，溪广三丈、前后绝岸，备自料必死，的卢一鸣飞跃而上，若生羽翼——自是识者知「妨主」之妄。',
    move: 2,
    wade: true,
  },
  jueying: {
    id: 'jueying', name: '绝影', kind: 'horse', rarity: 'epic',
    effects: { war: 2 },
    desc: '武力+2 移动+2',
    lore: '曹操坐骑，行疾影不及，中三箭而不倒。',
    story: '操之坐骑，名曰「绝影」，言其行疾，追者虽见其影而不及。宛城之变，张绣反叛，流矢中绝影三处，马犹不却，负曹操出险。是役长子曹昂以己马与操、力战而死；绝影之疾，兼载父子之忠义。',
    move: 2,
  },
  zhuanghuangfeidian: {
    id: 'zhuanghuangfeidian', name: '爪黄飞电', kind: 'horse', rarity: 'rare',
    effects: { pol: 2 },
    desc: '政治+2 移动+1',
    lore: '毛带黄、蹄如踏电，曹操之名骥。',
    story: '河北名骥，毛色带黄、四蹄踏电，其行如飞，因以为名。后为曹操坐骑，常乘之以临军容、示声色。绝影难中救主，爪黄飞电从容入阵——名骏之风，各有其度。',
    move: 1,
  },
  hanxue: {
    id: 'hanxue', name: '汗血马', kind: 'horse', rarity: 'rare',
    effects: { lead: 2 },
    desc: '统率+2 移动+1',
    lore: '大宛天马，汗出如血，日行千里。',
    story: '大宛之天马，汗沟出血、色赤如血，故曰汗血。汉武帝伐大宛而得其种，作《西极天马歌》以宠之。其种日行千里，后世遂以「汗血」为骏马之代称。',
    move: 1,
  },
  yangyouji: {
    id: 'yangyouji', name: '养由基弓', kind: 'bow', rarity: 'legend',
    effects: { war: 4 },
    desc: '武力+4 弓射范围+1',
    lore: '养由基之弓，百步穿杨，矢无虚发。',
    story: '楚之王孙养由基，天下之善射者：去柳叶百步而射之，百发百中——「百步穿杨」之典即出于此。传此弓为历代弓者之神器。',
    range: 1,
  },
  zhugeliannu: {
    id: 'zhugeliannu', name: '诸葛连弩', kind: 'bow', rarity: 'epic',
    effects: { int: 4 },
    desc: '智力+4 弓射范围+1',
    lore: '一弩十矢俱发，其速如雨。',
    story: '诸葛亮以传统弩矢虽劲而发迟，遂损益其制为连弩：以铁为矢，矢长八寸，一弩十矢俱发，其疾如风雨。亮没之后，其法秘不外传，而「诸葛弩」之名满天下。',
    range: 1,
  },
  baodiao: {
    id: 'baodiao', name: '宝雕弓', kind: 'bow', rarity: 'rare',
    effects: { war: 3 },
    desc: '武力+3 弓射范围+1',
    lore: '雕弓宝饰，将出则张；弦响之处，无虚发。',
    story: '饰以金玉、刻以凤纹之弓，演义中每称「宝雕弓」。孙策与太史慈转战酣斗，慈尝一箭射中策之兜盔，弦不空发。良弓在手，将之胆也。',
    range: 1,
  },
  taipingyaoshu: {
    id: 'taipingyaoshu', name: '太平要术', kind: 'book', rarity: 'epic',
    effects: { int: 5, lead: 1 },
    desc: '智力+5 统率+1',
    lore: '天书三卷，代天宣化；若萌异心，必获恶报。',
    story: '张角本是不第秀才，因入山采药，遇一老人，碧眼童颜，以天书三卷授之，曰：「此名太平要术。汝得之，当代天宣化，普救世人。若萌异心，必获恶报。」言讫，化阵清风而去——乃南华老仙也。角得此书，晓夜功习，能呼风唤雨，号为太平道人。中平元年，疫气流行，角散施符水，为人治病，自称大贤良师；徒众日多，立三十六方，讹言「苍天已死，黄天当立」。后唐周告变，角星夜举兵，自称天公将军；四方百姓，裹黄巾从之，众四五万——黄巾之乱，肇于此书。',
  },
  dunjia: {
    id: 'dunjia', name: '遁甲天书', kind: 'book', rarity: 'epic',
    effects: { int: 4, war: 2 },
    desc: '智力+4 武力+2',
    lore: '地遁穿山透石，人遁飞剑取头。',
    story: '左慈于峨嵋山学道三十年，天雷震碎石壁，壁得天书三卷：上卷天遁，腾云跨风；中卷地遁，穿山透石；下卷人遁，云游四海，藏形变身，飞剑掷刀，取人首级。慈以书劝操退步随道，操不听。慈曰：「不然，贫道当飞剑取汝之头也。」操大怒，收慈于狱；拷之，慈齁齁熟睡，全无痛楚，大枷铁锁尽皆自落——神术如是，威之不能屈也。',
  },
  qingnangshu: {
    id: 'qingnangshu', name: '青囊书', kind: 'book', rarity: 'rare',
    effects: { int: 3, pol: 2 },
    desc: '智力+3 政治+2',
    lore: '神医之术，焚余一两叶。',
    story: '华佗，沛国谯郡人也。饮麻肺汤，令病者如醉死，则尖刀剖开其腹，涤净脏腑，以药线缝口，或一月或二十日即平复——神医也。曹操苦头风，佗曰：先饮麻肺汤，然后用利斧砍开脑袋，取出风涎；操大怒，收之下狱。贾诩谏曰：「似此良医，世罕其匹。」操叱曰：「正与吉平无异！」佗恨青囊书未传于世，修书付吴押狱；吴直至金城，问佗之妻取书还狱，佗检毕赠之。旬日，佗竟死狱中；吴归，见其妻焚书，全卷已烬，止余一两叶。妻曰：「纵然学得与华佗一般神妙，只落得死于牢中，要他何用？」于是青囊书不传于世，所传者止阉鸡猪等小法而已。',
  },
  mengdexinshu: {
    id: 'mengdexinshu', name: '孟德新书', kind: 'book', rarity: 'epic',
    effects: { int: 4, lead: 2 },
    desc: '智力+4 统率+2',
    lore: '仿孙子十三篇而作，一诵而焚。',
    story: '张松受刘璋之遣为使入许都；操见其人物猥琐，慢而不用。杨修于箧中取书一卷示松，曰：「此丞相酌古准今，仿《孙子》十三篇而作。」松笑曰：「此书吾蜀中三尺小童，亦能暗诵，何为『新书』？此是战国时无名氏所作，曹丞相盗窃以为己能。」遂从头至尾，朗诵一遍，并无一字差错。修大惊，述于操；操曰：「莫非古人与我暗合否？」令扯碎其书烧之。',
  },
  shuanggujian: {
    id: 'shuanggujian', name: '双股剑', kind: 'sword', rarity: 'epic',
    effects: { war: 6 },
    desc: '武力+6',
    lore: '镔铁千斤，昆仲双剑。',
    story: '玄德聚乡勇于桃园，器用缺乏；中山大商张世平、苏双赠良马、金银，兼镔铁千斤。玄德命良匠打造双股剑，关公造青龙偃月刀，重八十二斤，张飞造丈八点钢矛。虎牢关之役，三人战吕布不下，玄德掣双股剑，骤黄鬃马，刺斜里来助战——双剑之名，自此始。',
  },
  fangtianhuaji: {
    id: 'fangtianhuaji', name: '方天画戟', kind: 'spear', rarity: 'legend',
    effects: { war: 10 },
    desc: '武力+10',
    lore: '手持画戟，威风凛凛；天下无对。',
    story: '温明园宴上，董卓议废立，丁原推案大言斥之。时李儒见丁原背后一人，生得器宇轩昂，威风凛凛，手执方天画戟，怒目而视——此吕布也，天下初识其戟。虎牢关下，布举画戟望公孙瓒后心便刺，张飞大喝：「三姓家奴休走！」飞与关公轮战，布不下。后败于下邳，擒于白门楼；布叫曰：「缚太急，乞缓之！」操曰：「缚虎不得不急。」——方天画戟，诚天下无对；而终不免白门楼之缚。',
  },
  gudingdao: {
    id: 'gudingdao', name: '古锭刀', kind: 'blade', rarity: 'epic',
    effects: { war: 6 },
    desc: '武力+6',
    lore: '汜水关横古锭刀，开江东之业。',
    story: '孙坚为长沙太守。关东兵起讨卓，坚亦兴兵从之。汜水关之战，坚披烂银铠，里赤帻，横古锭刀，骑花鬃马，指关上骂曰：「助恶匹夫，何不早降！」其后攻襄阳，狂风折中军帅字旗竿，韩当劝班师，坚曰：「吾屡战屡胜，取襄阳只在旦夕；岂可因风折旗竿，遽尔罢兵！」单骑追入岘山，身中石箭，人马皆死于岘山之内；寿止三十七。——江东基业，肇于此刀。',
  },
  tengjia: {
    id: 'tengjia', name: '藤甲', kind: 'armor', rarity: 'epic',
    effects: { lead: 2, war: 2 },
    desc: '统率+2 武力+2 可涉江河',
    lore: '藤甲浸油，渡江不沉；惜逢盘蛇一炬。',
    story: '孟获求助于乌戈国王兀突骨。其人身长丈二，不食五谷，以生蛇恶兽为饭；身有鳞甲，刀箭不能侵。麾下三万军士，尽披藤甲——藤生山涧，采取浸油半年，取出晒干，晒干复浸，凡十余遍；穿在身上，渡江不沉，经水不湿，刀箭皆不能入，号为藤甲军。孔明令魏延屯桃花渡，连输十五阵，弃七寨，诱其入盘蛇谷；油柜车尽发火药干柴，地中药线皆着，满谷火光乱舞——但逢藤甲，无有不著。兀突骨并三万军，烧得互相拥抱，死于盘蛇谷中。',
    wade: true,
  },
  qixingbaodao: {
    id: 'qixingbaodao', name: '七星宝刀', kind: 'blade', rarity: 'epic',
    effects: { war: 6 },
    desc: '武力+6',
    lore: '刀列七星，孟德怀之刺卓；镜中返顾，献刀全身。',
    story: '曹操愤董卓之暴，亲佩七星宝刀求见董卓；抽刀欲刺，卓照镜返顾。操跪进曰：「有宝刀献于太师。」遂献刀以智免。刀列七星，几乎斩国贼之命。',
  },
  yushan: {
    id: 'yushan', name: '羽扇', kind: 'tally', rarity: 'epic',
    effects: { int: 6, lead: 3 },
    desc: '智力+6 统率+3',
    lore: '羽扇轻摇，谈笑用兵；纶巾岸帻，儒将风流。',
    story: '诸葛亮隐于隆中；先主三顾茅庐，孔明为陈形势，三分天下之策定于此。随之连吴、取蜀、定汉中，纶巾羽扇，所指即军令所在。——此扇非剑戟，然进退三军，谈笑而定。',
  },
  jiuding: {
    id: 'jiuding', name: '九鼎', kind: 'vessel', rarity: 'legend',
    effects: { pol: 5, lead: 4 },
    desc: '政治+5 统率+4',
    lore: '九鼎象九州，国家之器；在德不在鼎，鼎之轻重即天下之轻重。',
    story: '禹收九州之金铸九鼎，象九州之物；夏商周三代传袭，遂为国家之器。楚子问鼎之轻重，王孙满对曰：「在德不在鼎。」秦灭周，鼎入于秦；后一鼎沉于泗水——鼎之存亡，天命所系。',
  },
};

// 宝物埋藏地（未出土前藏于城中，攻占或可待来者）
const TREASURE_PLACEMENTS: [string, string][] = [
  ['yitian', 'luoyang'],
  ['heshibi', 'luoyang'],
  ['redhare', 'changan'],
  ['yuxi', 'changan'],
  ['hufu', 'zhuo'],
  ['qinglong', 'xuchang'],
  ['qinggang', 'chenliu'],
  ['sunzi', 'chengdu'],
  ['shezhou', 'wancheng'],
  ['shemao', 'xiangyang'],
  ['luzhulu', 'jianye'],
  ['qingping', 'changsha'],
  ['dilu', 'xiangyang'],
  ['jueying', 'wancheng'],
  ['zhuanghuangfeidian', 'zhuo'],
  ['hanxue', 'wuwei'],
  ['yangyouji', 'changsha'],
  ['zhugeliannu', 'hanzhong'],
  ['baodiao', 'xuzhou'],
  ['taipingyaoshu', 'julu'],
  ['shuanggujian', 'zhuoxian'],
  ['fangtianhuaji', 'xiapi'],
  ['mengdexinshu', 'xuchang'],
  ['qingnangshu', 'qiao'],
  ['gudingdao', 'changsha'],
  ['dunjia', 'chengdu'],
  ['tengjia', 'wuling'],
  ['qixingbaodao', 'luoyang'],
  ['yushan', 'xiangyang'],
  ['jiuding', 'changan'],
];

/** 宝物未出土时的埋藏城市（配表直书）：旧档缺少后增宝物配表时按此补齐 */
export const treasureBuriedCity = (defId: string): string | undefined =>
  TREASURE_PLACEMENTS.find(([id]) => id === defId)?.[1];

interface CitySeed {
  id: string;
  name: string;
  kind: NodeKind;
  size: number;
  owner: FactionId | null;
  terrain: TerrainId; // 选址地形（地理抽象，见 units.ts 地形表）
  commerce: number;
  agriculture: number;
  defense: number;
  gold: number;
  food: number;
  garrison: number;
  morale: number;
  population: number;
  mainId?: string; // 副城：所属主城
  yieldGold?: number; // 副城：月均产量，同主时四月输金、十月输粮入主城
  yieldFood?: number;
  linkId?: string; // 港口：靠附之城
  trade?: number; // 港口：四月贸易饷银（月均值）
}

// 名城筛选与典故依据见 docs/city-roster.md；采用跨时期通称，不复原单一年份行政区划
// 184年（中平元年·黄巾之乱）舆图：45 城 + 4 副城 + 5 关隘 + 2 港口
// 城池可经营可称雄；副城附主城输粮饷、主城陷则俱陷；关隘扼 roads、守者得城防之利；
// 港口通海水、行水路奇袭、贸饷银入靠附之城。
// terrain 为选址地形（地理抽象）：北方平原多骑、凉州草地、荆襄扬之水滨、关隘山地、岭南山林。
// 开局归属依州郡形胜与群雄根基：曹操守洛阳、函谷与虎牢，韩遂守长安与潼关，黄巾守武关；黄巾据巨鹿、东郡、宛襄；
// 袁绍河北、袁术淮南、陶谦徐州、刘表荆南、孙氏江东、刘焉益州、张鲁汉中，副城关隘港口随主城或所扼通道。
const CITY_SEEDS: CitySeed[] = [
  // ----- 冀州、河朔 -----
  { id: 'zhuo', name: '邺城', kind: 'city', size: 4, owner: 'yuan', terrain: 'plain', commerce: 380, agriculture: 420, defense: 160, gold: 1200, food: 2600, garrison: 10000, morale: 70, population: 150000 },
  { id: 'pingyuan', name: '平原', kind: 'city', size: 3, owner: 'yuan', terrain: 'plain', commerce: 240, agriculture: 280, defense: 100, gold: 600, food: 1500, garrison: 6000, morale: 68, population: 75000 },
  { id: 'nanpi', name: '南皮', kind: 'city', size: 2, owner: 'yuan', terrain: 'plain', commerce: 220, agriculture: 260, defense: 90, gold: 500, food: 1200, garrison: 2200, morale: 60, population: 50000 },
  { id: 'jinyang', name: '晋阳', kind: 'city', size: 3, owner: 'dongzhuo', terrain: 'hill', commerce: 250, agriculture: 290, defense: 120, gold: 620, food: 1450, garrison: 4800, morale: 60, population: 72000 },
  { id: 'julu', name: '巨鹿', kind: 'city', size: 2, owner: 'huangjin', terrain: 'plain', commerce: 220, agriculture: 260, defense: 95, gold: 520, food: 1250, garrison: 3500, morale: 62, population: 50000 },
  { id: 'puyang', name: '濮阳', kind: 'city', size: 3, owner: 'huangjin', terrain: 'plain', commerce: 270, agriculture: 300, defense: 115, gold: 650, food: 1500, garrison: 5200, morale: 60, population: 72000 },
  // ----- 幽燕、辽东 -----
  { id: 'zhuoxian', name: '涿县', kind: 'city', size: 3, owner: 'gongsunzan', terrain: 'plain', commerce: 260, agriculture: 300, defense: 125, gold: 650, food: 1500, garrison: 6000, morale: 65, population: 75000 },
  { id: 'xiangping', name: '襄平', kind: 'city', size: 2, owner: 'gongsundu', terrain: 'plain', commerce: 190, agriculture: 210, defense: 85, gold: 450, food: 1000, garrison: 2500, morale: 58, population: 42000 },
  { id: 'jixian', name: '蓟', kind: 'city', size: 3, owner: 'gongsunzan', terrain: 'plain', commerce: 260, agriculture: 300, defense: 125, gold: 650, food: 1500, garrison: 5000, morale: 65, population: 72000 },
  // ----- 青州、淮北 -----
  { id: 'beihai', name: '北海', kind: 'city', size: 2, owner: 'kong', terrain: 'plain', commerce: 220, agriculture: 240, defense: 80, gold: 500, food: 1200, garrison: 4000, morale: 60, population: 45000 },
  { id: 'xiaopei', name: '小沛', kind: 'city', size: 3, owner: 'liu', terrain: 'plain', commerce: 240, agriculture: 280, defense: 100, gold: 500, food: 1200, garrison: 5000, morale: 78, population: 70000 },
  { id: 'xiapi', name: '下邳', kind: 'city', size: 2, owner: 'liu', terrain: 'plain', commerce: 230, agriculture: 270, defense: 90, gold: 520, food: 1250, garrison: 4500, morale: 75, population: 52000 },
  { id: 'shouchun', name: '寿春', kind: 'city', size: 3, owner: 'yuanshu', terrain: 'river', commerce: 260, agriculture: 300, defense: 120, gold: 650, food: 1500, garrison: 5000, morale: 60, population: 78000 },
  { id: 'xuzhou', name: '徐州', kind: 'city', size: 3, owner: 'taoqian', terrain: 'plain', commerce: 320, agriculture: 360, defense: 140, gold: 850, food: 1900, garrison: 7000, morale: 60, population: 110000 },
  // ----- 豫州、司隶 -----
  { id: 'chenliu', name: '陈留', kind: 'city', size: 3, owner: 'cao', terrain: 'plain', commerce: 300, agriculture: 340, defense: 120, gold: 800, food: 1800, garrison: 7000, morale: 75, population: 90000 },
  { id: 'xuchang', name: '许昌', kind: 'city', size: 4, owner: 'cao', terrain: 'plain', commerce: 360, agriculture: 400, defense: 150, gold: 1000, food: 2200, garrison: 8000, morale: 75, population: 130000 },
  { id: 'qiao', name: '谯城', kind: 'city', size: 2, owner: 'yuanshu', terrain: 'plain', commerce: 230, agriculture: 270, defense: 95, gold: 540, food: 1300, garrison: 4000, morale: 60, population: 55000 },
  { id: 'luoyang', name: '洛阳', kind: 'city', size: 5, owner: 'cao', terrain: 'plain', commerce: 520, agriculture: 430, defense: 260, gold: 3000, food: 5000, garrison: 15000, morale: 55, population: 200000 },
  { id: 'changan', name: '长安', kind: 'city', size: 5, owner: 'hansui', terrain: 'plain', commerce: 460, agriculture: 380, defense: 230, gold: 2200, food: 3800, garrison: 12000, morale: 55, population: 170000 },
  { id: 'chencang', name: '陈仓', kind: 'city', size: 2, owner: 'zhanglu', terrain: 'hill', commerce: 220, agriculture: 260, defense: 110, gold: 520, food: 1300, garrison: 3800, morale: 62, population: 55000 },
  { id: 'hongnong', name: '潼关', kind: 'pass', size: 1, owner: 'hansui', terrain: 'mountain', commerce: 0, agriculture: 0, defense: 310, gold: 0, food: 0, garrison: 3200, morale: 60, population: 0 },
  // ----- 凉州、河西 -----
  { id: 'tianshui', name: '天水', kind: 'city', size: 3, owner: 'hansui', terrain: 'grass', commerce: 230, agriculture: 260, defense: 115, gold: 600, food: 1400, garrison: 6000, morale: 62, population: 62000 },
  { id: 'wuwei', name: '武威', kind: 'city', size: 2, owner: 'mateng', terrain: 'grass', commerce: 220, agriculture: 260, defense: 110, gold: 520, food: 1300, garrison: 3800, morale: 62, population: 55000 },
  // ----- 荆襄 -----
  { id: 'wancheng', name: '宛城', kind: 'city', size: 3, owner: 'huangjin', terrain: 'plain', commerce: 280, agriculture: 300, defense: 120, gold: 800, food: 1600, garrison: 8000, morale: 55, population: 85000 },
  { id: 'xiangyang', name: '襄阳', kind: 'city', size: 4, owner: 'huangjin', terrain: 'river', commerce: 340, agriculture: 380, defense: 160, gold: 1000, food: 2200, garrison: 9000, morale: 60, population: 120000 },
  { id: 'jiangling', name: '江陵', kind: 'city', size: 3, owner: 'liubiao', terrain: 'river', commerce: 260, agriculture: 300, defense: 115, gold: 650, food: 1500, garrison: 5000, morale: 60, population: 76000 },
  { id: 'jiangxia', name: '江夏', kind: 'city', size: 3, owner: 'liubiao', terrain: 'river', commerce: 270, agriculture: 310, defense: 120, gold: 680, food: 1550, garrison: 5200, morale: 60, population: 80000 },
  // 长江中上游：夷陵（彝陵，先主伐吴败于此）、赤壁（周瑜、刘备破曹操处）
  { id: 'yiling', name: '夷陵', kind: 'city', size: 2, owner: 'liubiao', terrain: 'river', commerce: 200, agriculture: 240, defense: 85, gold: 450, food: 1100, garrison: 3200, morale: 60, population: 45000 },
  { id: 'chibi', name: '赤壁', kind: 'city', size: 2, owner: 'liubiao', terrain: 'river', commerce: 180, agriculture: 220, defense: 80, gold: 400, food: 1000, garrison: 3000, morale: 58, population: 40000 },
  { id: 'changsha', name: '长沙', kind: 'city', size: 3, owner: 'sun', terrain: 'plain', commerce: 260, agriculture: 320, defense: 100, gold: 700, food: 1600, garrison: 6000, morale: 70, population: 70000 },
  { id: 'lingling', name: '零陵', kind: 'city', size: 2, owner: 'liubiao', terrain: 'mountain', commerce: 210, agriculture: 250, defense: 85, gold: 460, food: 1100, garrison: 2000, morale: 60, population: 42000 },
  // ----- 荆南四郡（长沙、零陵、桂阳、武陵）-----
  { id: 'guiyang', name: '桂阳', kind: 'city', size: 2, owner: 'liubiao', terrain: 'forest', commerce: 200, agriculture: 240, defense: 85, gold: 460, food: 1100, garrison: 3200, morale: 58, population: 45000 },
  { id: 'wuling', name: '武陵', kind: 'city', size: 2, owner: 'liubiao', terrain: 'plain', commerce: 210, agriculture: 260, defense: 90, gold: 500, food: 1200, garrison: 3500, morale: 58, population: 48000 },
  // ----- 扬州、江东 -----
  { id: 'jianye', name: '建业', kind: 'city', size: 3, owner: 'sun', terrain: 'river', commerce: 300, agriculture: 320, defense: 110, gold: 900, food: 1800, garrison: 7000, morale: 70, population: 75000 },
  { id: 'wu', name: '吴郡', kind: 'city', size: 2, owner: 'sun', terrain: 'plain', commerce: 240, agriculture: 280, defense: 90, gold: 560, food: 1300, garrison: 4500, morale: 70, population: 52000 },
  // ----- 东部：淮东、江南 -----
  { id: 'kuaiji', name: '会稽', kind: 'city', size: 2, owner: 'sun', terrain: 'river', commerce: 230, agriculture: 240, defense: 90, gold: 520, food: 1150, garrison: 3600, morale: 60, population: 50000 },
  // 江滨：柴桑（豫章郡，周瑜操练水军处）、庐江（庐江郡治舒县，周瑜故里）
  { id: 'chaisang', name: '柴桑', kind: 'city', size: 2, owner: 'sun', terrain: 'river', commerce: 240, agriculture: 280, defense: 90, gold: 550, food: 1300, garrison: 4200, morale: 62, population: 52000 },
  { id: 'lujiang', name: '庐江', kind: 'city', size: 2, owner: 'sun', terrain: 'hill', commerce: 230, agriculture: 270, defense: 90, gold: 520, food: 1250, garrison: 4000, morale: 60, population: 50000 },
  // ----- 岭南、南中 -----
  { id: 'longbian', name: '交趾', kind: 'city', size: 2, owner: 'shixie', terrain: 'river', commerce: 240, agriculture: 280, defense: 100, gold: 560, food: 1300, garrison: 4000, morale: 60, population: 55000 },
  { id: 'weixian', name: '建宁', kind: 'city', size: 2, owner: 'liuyan', terrain: 'hill', commerce: 150, agriculture: 170, defense: 75, gold: 380, food: 900, garrison: 2200, morale: 55, population: 35000 },
  // ----- 益州、汉中、凉州 -----
  { id: 'hanzhong', name: '汉中', kind: 'city', size: 3, owner: 'zhanglu', terrain: 'hill', commerce: 240, agriculture: 300, defense: 130, gold: 600, food: 1500, garrison: 6000, morale: 65, population: 80000 },
  { id: 'chengdu', name: '成都', kind: 'city', size: 4, owner: 'liuyan', terrain: 'plain', commerce: 380, agriculture: 450, defense: 150, gold: 1200, food: 2800, garrison: 8000, morale: 66, population: 150000 },
  { id: 'langzhong', name: '阆中', kind: 'city', size: 3, owner: 'liuyan', terrain: 'hill', commerce: 250, agriculture: 290, defense: 125, gold: 580, food: 1400, garrison: 4500, morale: 62, population: 68000 },
  { id: 'jiangzhou', name: '江州', kind: 'city', size: 2, owner: 'liuyan', terrain: 'river', commerce: 240, agriculture: 280, defense: 105, gold: 560, food: 1350, garrison: 4200, morale: 60, population: 60000 },
  { id: 'zitong', name: '梓潼', kind: 'city', size: 2, owner: 'liuyan', terrain: 'hill', commerce: 230, agriculture: 270, defense: 110, gold: 520, food: 1250, garrison: 4000, morale: 60, population: 50000 },
  { id: 'yongan', name: '白帝城', kind: 'city', size: 2, owner: 'liuyan', terrain: 'river', commerce: 220, agriculture: 260, defense: 110, gold: 520, food: 1200, garrison: 3800, morale: 60, population: 52000 },
  // ----- 副城：附主城、输粮饷、主城陷则俱陷 -----
  { id: 'xinye', name: '新野', kind: 'fort', size: 1, owner: 'huangjin', terrain: 'plain', commerce: 0, agriculture: 0, defense: 70, gold: 0, food: 0, garrison: 1800, morale: 60, population: 0, mainId: 'wancheng', yieldGold: 90, yieldFood: 180 },
  { id: 'guandu', name: '官渡', kind: 'fort', size: 1, owner: 'cao', terrain: 'plain', commerce: 0, agriculture: 0, defense: 75, gold: 0, food: 0, garrison: 1800, morale: 60, population: 0, mainId: 'xuchang', yieldGold: 100, yieldFood: 200 },
  { id: 'gongan', name: '公安', kind: 'fort', size: 1, owner: 'liubiao', terrain: 'plain', commerce: 0, agriculture: 0, defense: 65, gold: 0, food: 0, garrison: 1500, morale: 55, population: 0, mainId: 'jiangxia', yieldGold: 80, yieldFood: 160 },
  { id: 'hefei', name: '合肥', kind: 'fort', size: 1, owner: 'yuanshu', terrain: 'plain', commerce: 0, agriculture: 0, defense: 70, gold: 0, food: 0, garrison: 1600, morale: 60, population: 0, mainId: 'shouchun', yieldGold: 85, yieldFood: 170 },
  // ----- 关隘：扼住道路，守者得城防之利 -----
  { id: 'hangu', name: '函谷关', kind: 'pass', size: 1, owner: 'cao', terrain: 'mountain', commerce: 0, agriculture: 0, defense: 300, gold: 0, food: 0, garrison: 3000, morale: 60, population: 0 },
  { id: 'wuguan', name: '武关', kind: 'pass', size: 1, owner: 'huangjin', terrain: 'mountain', commerce: 0, agriculture: 0, defense: 280, gold: 0, food: 0, garrison: 2600, morale: 60, population: 0 },
  { id: 'jiange', name: '剑阁', kind: 'pass', size: 1, owner: 'zhanglu', terrain: 'mountain', commerce: 0, agriculture: 0, defense: 320, gold: 0, food: 0, garrison: 3200, morale: 60, population: 0 },
  { id: 'jingxing', name: '虎牢关', kind: 'pass', size: 1, owner: 'cao', terrain: 'mountain', commerce: 0, agriculture: 0, defense: 300, gold: 0, food: 0, garrison: 3000, morale: 60, population: 0 },
  // ----- 港口：通海水、行水路、贸饷银 -----
  { id: 'jingkou', name: '濡须口', kind: 'port', size: 1, owner: 'sun', terrain: 'river', commerce: 0, agriculture: 0, defense: 60, gold: 0, food: 0, garrison: 1600, morale: 60, population: 0, linkId: 'lujiang', trade: 130 },
  // 三江口：鄂县樊口，江分三支在此会合（演义水战要地）；江港无海水路，靠附江夏收贸易饷银
  { id: 'sanjiangkou', name: '三江口', kind: 'port', size: 1, owner: 'liubiao', terrain: 'river', commerce: 0, agriculture: 0, defense: 55, gold: 0, food: 0, garrison: 1500, morale: 60, population: 0, linkId: 'jiangxia', trade: 110 },
];

// 陆路按沿途据点分段连接，避免越过中间城池直达
const EDGE_PAIRS: [string, string][] = [
  // 名城主干：精简支点后接续道路，巴蜀经梓潼与白帝城出入
  ['beihai', 'xiaopei'],
  ['changsha', 'sanjiangkou'],
  ['lingling', 'longbian'],
  ['lingling', 'guiyang'],
  ['weixian', 'longbian'],
  ['tianshui', 'wuwei'],
  ['jiange', 'zitong'],
  ['zitong', 'chengdu'],
  ['jiangzhou', 'yongan'],
  ['yongan', 'yiling'],
  ['zhuo', 'pingyuan'],
  ['zhuo', 'jinyang'],
  ['pingyuan', 'nanpi'],
  ['nanpi', 'beihai'],
  ['chenliu', 'xuchang'],
  ['chenliu', 'guandu'],
  ['hangu', 'jingxing'],
  ['puyang', 'xiaopei'],
  ['xuchang', 'luoyang'],
  ['xuchang', 'guandu'],
  ['guandu', 'luoyang'],
  ['guandu', 'jingxing'],
  ['zhuo', 'guandu'],
  ['xuchang', 'wancheng'],
  ['chencang', 'tianshui'],
  ['hongnong', 'hangu'],
  ['hangu', 'luoyang'],
  ['hongnong', 'wuguan'],
  ['wuguan', 'xinye'],
  ['wancheng', 'xiangyang'],
  ['wancheng', 'xinye'],
  ['xinye', 'xiangyang'],
  ['xiangyang', 'jiangling'],
  ['xiangyang', 'jiangxia'],
  ['jiangling', 'jiangxia'],
  ['jiangzhou', 'gongan'],
  ['gongan', 'wuling'],
  ['changsha', 'lingling'],
  ['changan', 'hanzhong'],
  ['hanzhong', 'jiange'],
  ['xiaopei', 'xiapi'],
  ['xiapi', 'jianye'],
  ['shouchun', 'jianye'],
  ['lujiang', 'hefei'],
  ['hefei', 'jingkou'],
  ['jianye', 'wu'],
  ['lujiang', 'jingkou'],
  // ----- 扩充：幽燕辽东 -----
  ['zhuoxian', 'jinyang'],
  ['jixian', 'xiangping'],
  // ----- 扩充：荆南四郡、岭南 -----
  ['changsha', 'guiyang'],
  ['changsha', 'wuling'],
  ['jiangling', 'wuling'],
  // ----- 扩充：东部 -----
  ['shouchun', 'xuzhou'],
  ['wu', 'kuaiji'],
  // ----- 扩充：长江中下游——夷陵、赤壁、三江口、柴桑、庐江 -----
  ['yiling', 'jiangling'],
  ['jiangling', 'chibi'],
  ['chibi', 'jiangxia'],
  ['changsha', 'chibi'],
  ['jiangxia', 'shouchun'],
  ['jiangxia', 'sanjiangkou'],
  ['sanjiangkou', 'chaisang'],
  ['chaisang', 'hefei'],
  ['shouchun', 'lujiang'],
  ['jingkou', 'jianye'],
  // ----- 扩充：南中 -----
  ['chengdu', 'weixian'],
  // ----- 扩充：西面（关中通道） -----
  ['changan', 'chencang'],
  ['chencang', 'hanzhong'],
  ['luoyang', 'hongnong'],
  ['hongnong', 'changan'],
  // ----- 扩充：东面、南面、西南 -----
  ['chengdu', 'jiangzhou'],
  // ----- 补入要冲：幽蓟、黄巾故里、徐州、濮阳、谯、阆中、交趾 -----
  ['zhuoxian', 'jixian'],
  ['zhuo', 'julu'],
  ['julu', 'pingyuan'],
  ['xiaopei', 'xuzhou'],
  ['xuzhou', 'xiapi'],
  ['puyang', 'xuzhou'],
  ['zhuo', 'puyang'],
  ['puyang', 'chenliu'],
  ['chenliu', 'qiao'],
  ['qiao', 'shouchun'],
  ['qiao', 'xuzhou'],
  ['chengdu', 'langzhong'],
  ['langzhong', 'hanzhong'],
  ['langzhong', 'jiangzhou'],
];

// 独立水路须逐据点接续，暂不设置跨越柴桑、合肥的港口捷径
const WATER_EDGES: [string, string][] = [];

/** 道路地形配表（地理抽象）：key 为两城 id 排序后以 | 相连；水路恒为「水路」，不在此表 */
const EDGE_TERRAIN_SEEDS: [string, string, TerrainId][] = [
  ['beihai', 'xiaopei', 'plain'], // 北海通小沛
  ['changsha', 'sanjiangkou', 'river'], // 长沙经三江口接柴桑，不跨据点直连
  ['lingling', 'longbian', 'mountain'], // 岭南通交趾的战略抽象通道
  ['lingling', 'guiyang', 'forest'], // 按相邻据点接续
  ['weixian', 'longbian', 'mountain'], // 按相邻据点接续
  ['tianshui', 'wuwei', 'grass'], // 西凉与陇右
  ['jiange', 'zitong', 'mountain'], // 剑阁南下梓潼
  ['zitong', 'chengdu', 'plain'], // 梓潼入成都平原
  ['jiangzhou', 'yongan', 'river'], // 沿江东进白帝城
  ['yongan', 'yiling', 'river'], // 三峡连接白帝城与夷陵
  // 冀州、河朔：华北平原车马齐行；太行与虎牢山道险阻
  ['zhuo', 'pingyuan', 'plain'],
  ['zhuo', 'jinyang', 'mountain'],
  ['pingyuan', 'nanpi', 'plain'],
  // 青州、淮北：海滨官道与山东丘陵
  ['nanpi', 'beihai', 'plain'],
  // 豫州、司隶：中原四达；函谷、武关扼险，入关之道皆山
  ['chenliu', 'xuchang', 'plain'],
  ['chenliu', 'guandu', 'plain'], // 陈留南接官渡，中原平野
  ['hangu', 'jingxing', 'hill'], // 按相邻据点接续
  ['puyang', 'xiaopei', 'plain'], // 濮阳东出小沛，鲁豫平野
  ['xuchang', 'luoyang', 'plain'],
  ['xuchang', 'guandu', 'plain'],
  ['guandu', 'luoyang', 'plain'],
  ['guandu', 'jingxing', 'mountain'], // 官渡西趋虎牢关，关山险道
  ['zhuo', 'guandu', 'plain'], // 邺南趋官渡，河朔平野
  ['xuchang', 'wancheng', 'plain'],
  ['chencang', 'tianshui', 'grass'], // 长安经陈仓通陇右
  ['hongnong', 'hangu', 'mountain'], // 按相邻据点接续
  ['hangu', 'luoyang', 'mountain'],
  ['hongnong', 'wuguan', 'mountain'], // 按相邻据点接续
  ['wuguan', 'xinye', 'hill'], // 按相邻据点接续
  // 荆襄：宛郢平原，江陵、江夏、襄阳皆江滨
  ['wancheng', 'xiangyang', 'plain'],
  ['wancheng', 'xinye', 'plain'],
  ['xinye', 'xiangyang', 'plain'],
  ['xiangyang', 'jiangling', 'plain'],
  ['xiangyang', 'jiangxia', 'plain'],
  ['jiangling', 'jiangxia', 'plain'],
  ['jiangzhou', 'gongan', 'plain'],
  ['gongan', 'wuling', 'plain'],
  ['changsha', 'lingling', 'forest'], // 南林深阻
  // 益州、汉中：秦岭剑门之险
  ['changan', 'hanzhong', 'mountain'], // 秦岭栈道，险峻非常
  ['hanzhong', 'jiange', 'mountain'],
  // 徐州、扬州：淮泗津渡、江滨路口
  ['xiaopei', 'xiapi', 'plain'],
  ['xiapi', 'jianye', 'river'], // 逾淮而南
  ['shouchun', 'jianye', 'river'], // 渡江
  ['lujiang', 'hefei', 'plain'],
  ['hefei', 'jingkou', 'river'],
  ['jianye', 'wu', 'plain'],
  ['lujiang', 'jingkou', 'river'], // 濡须口江津
  // 扩充：幽燕辽东——燕山、辽西走廊
  ['zhuoxian', 'jinyang', 'mountain'], // 出蓟北度太行之阻，山险
  ['jixian', 'xiangping', 'plain'], // 按相邻据点接续
  // 扩充：荆南四郡、岭南——湘南林泽、南岭之险
  ['changsha', 'guiyang', 'forest'], // 湘东南林野深阻
  ['changsha', 'wuling', 'forest'], // 洞庭之阻林野
  ['jiangling', 'wuling', 'river'], // 自江陵渡江入武陵
  // 扩充：东部——淮东官道、江津、越地
  ['shouchun', 'xuzhou', 'plain'], // 寿春北出徐州，淮北平野
  ['wu', 'kuaiji', 'plain'], // 吴越故道
  // 扩充：南中——入南中之路，山路崎岖
  ['chengdu', 'weixian', 'mountain'], // 出石门，路出夷都，山险连亘
  // 扩充：西面——关中通道
  ['changan', 'chencang', 'plain'], // 关中通道西口
  ['chencang', 'hanzhong', 'mountain'], // 陈仓至汉中，秦岭山道
  ['luoyang', 'hongnong', 'hill'], // 东都西出潼关
  ['hongnong', 'changan', 'hill'], // 潼关至长安，与函谷道并行
  // 扩充：东面南面西南——淮泗、岭南、益州东
  ['chengdu', 'jiangzhou', 'hill'], // 成都平原东下，丘陵相次
  // 扩充：长江中下游——夷陵、赤壁、三江口、柴桑、庐江
  ['yiling', 'jiangling', 'plain'], // 夷陵至江陵，峡口出平野
  ['jiangling', 'chibi', 'river'], // 江南岸东下，赤壁在焉
  ['chibi', 'jiangxia', 'river'], // 顺流至江夏
  ['changsha', 'chibi', 'river'], // 湘水北出洞庭，入江至赤壁
  ['jiangxia', 'shouchun', 'hill'], // 江夏北出大别山，趋寿春
  ['jiangxia', 'sanjiangkou', 'river'], // 樊口三江之会
  ['sanjiangkou', 'chaisang', 'river'], // 循江而东，直至柴桑
  ['chaisang', 'hefei', 'river'], // 江淮逐城接续，经合肥至濡须口
  ['shouchun', 'lujiang', 'plain'], // 淮河南逾庐江，陂湖相间的
  ['jingkou', 'jianye', 'river'], // 濡须口渡江接建业
  // 补入要冲：幽蓟平原、河朔官道、淮泗、中原、蜀道与岭南
  ['zhuoxian', 'jixian', 'plain'], // 幽州治所，燕山南麓官道
  ['zhuo', 'julu', 'plain'], // 邺北趋巨鹿，河北平野
  ['julu', 'pingyuan', 'plain'], // 巨鹿东出平原
  ['xiaopei', 'xuzhou', 'plain'], // 沛泗之间，徐州平野
  ['xiapi', 'xuzhou', 'plain'], // 下邳西北通徐州
  ['puyang', 'xuzhou', 'plain'], // 濮阳东南趋徐州，河济平野
  ['zhuo', 'puyang', 'plain'], // 邺南趋濮阳，河朔官道
  ['chenliu', 'puyang', 'plain'], // 濮阳南接陈留
  ['chenliu', 'qiao', 'plain'], // 陈留东南至谯，涡水沿岸
  ['qiao', 'shouchun', 'river'], // 谯入寿春，涡淮水路
  ['qiao', 'xuzhou', 'plain'], // 谯东趋徐州，涡泗间平野
  ['chengdu', 'langzhong', 'hill'], // 成都北出巴西，丘陵相次
  ['hanzhong', 'langzhong', 'mountain'], // 汉中入阆中，米仓山道
  ['jiangzhou', 'langzhong', 'hill'], // 江州北上阆中，蜀中陵阜
];

/** 道路键：两城 id 排序归一，保证正反查同一条路 */
export const edgeKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

const EDGE_TERRAINS: Record<string, TerrainId> = Object.fromEntries(
  EDGE_TERRAIN_SEEDS.map(([a, b, t]) => [edgeKey(a, b), t]),
);

/** 两据点间路线的地形：水程为「水路」，陆路查配表（未配者按平原计） */
export function routeTerrain(a: City, b: City): TerrainId {
  if (a.water.includes(b.id)) return 'sea';
  return EDGE_TERRAINS[edgeKey(a.id, b.id)] ?? 'plain';
}

interface GenSeed {
  id: string;
  name: string;
  lead: number;
  war: number;
  int: number;
  pol: number;
  charm: number; // 魅力
  skills: string[];
  loyalty?: number;
  debutYear?: number;
  female?: boolean; // 女将标记
}

// 统率按演义中独立调度的规模与战绩分档。90 起为统筹多军的主帅，80 起为独当一面的将领。
// 诸葛亮南征、北伐兼顾粮道与进退，张辽守合肥以少破众。单骑战绩与献策分别计入武力、智力。
// 184 年为简化抽象：袁绍、孔融、孙坚、董卓、公孙瓒等略提前据日后根基；
// 刘表镇江夏、士燮守交趾、公孙度开辽东，各立一镇，以成逐鹿之局。
const GEN_SEEDS: GenSeed[] = [
  // ----- 曹操（玩家）：陈留、许昌 -----
  { id: 'caocao', name: '曹操', lead: 96, war: 72, int: 91, pol: 94, charm: 82, skills: ['guli'] },
  { id: 'xiahoudun', name: '夏侯惇', lead: 79, war: 90, int: 60, pol: 70, charm: 70, skills: ['fubing'] },
  { id: 'xiahuiyuan', name: '夏侯渊', lead: 82, war: 88, int: 52, pol: 48, charm: 62, skills: [] },
  { id: 'caoren', name: '曹仁', lead: 87, war: 84, int: 64, pol: 58, charm: 72, skills: ['fubing'] },
  { id: 'caohong', name: '曹洪', lead: 78, war: 82, int: 54, pol: 48, charm: 60, skills: [] },
  { id: 'caoxiu', debutYear: 196, name: '曹休', lead: 70, war: 74, int: 58, pol: 50, charm: 58, skills: [] },
  { id: 'xunyu', debutYear: 189, name: '荀彧', lead: 49, war: 40, int: 96, pol: 98, charm: 88, skills: [] },
  // ----- 朝廷将领：随开局驻地归属 -----
  { id: 'luzhi', name: '卢植', lead: 81, war: 58, int: 86, pol: 82, charm: 85, skills: [] },
  { id: 'huangfusong', name: '皇甫嵩', lead: 89, war: 80, int: 74, pol: 68, charm: 78, skills: [] },
  { id: 'zhujun', name: '朱儁', lead: 84, war: 86, int: 72, pol: 66, charm: 76, skills: [] },
  // ----- 黄巾：宛、襄阳 -----
  { id: 'zhangjiao', name: '张角', lead: 77, war: 34, int: 92, pol: 88, charm: 90, skills: [] },
  { id: 'zhangbao', name: '张宝', lead: 64, war: 66, int: 52, pol: 42, charm: 62, skills: [] },
  { id: 'zhangliang', name: '张梁', lead: 66, war: 68, int: 50, pol: 40, charm: 58, skills: [] },
  { id: 'sunzhong', name: '孙仲', lead: 72, war: 78, int: 54, pol: 42, charm: 55, skills: [] },
  { id: 'bucai', name: '卜己', lead: 74, war: 80, int: 52, pol: 40, charm: 52, skills: [] },
  { id: 'bocai', name: '波才', lead: 78, war: 82, int: 54, pol: 40, charm: 60, skills: [] },
  { id: 'chengyuanzhi', name: '程远志', lead: 56, war: 64, int: 36, pol: 26, charm: 40, skills: [] },
  { id: 'dengmao', name: '邓茂', lead: 54, war: 62, int: 34, pol: 24, charm: 38, skills: [] },
  { id: 'hanzhong', name: '韩忠', lead: 66, war: 74, int: 50, pol: 38, charm: 50, skills: [] },
  { id: 'zhangnan', name: '张南', lead: 62, war: 70, int: 46, pol: 36, charm: 48, skills: [] },
  { id: 'zhoucang', name: '周仓', lead: 53, war: 72, int: 42, pol: 30, charm: 62, skills: [] },
  // ----- 袁绍 -----
  { id: 'yuanshao', name: '袁绍', lead: 82, war: 68, int: 70, pol: 66, charm: 84, skills: [] },
  { id: 'yanliang', name: '颜良', lead: 69, war: 90, int: 40, pol: 30, charm: 55, skills: [] },
  { id: 'wenchou', name: '文丑', lead: 67, war: 92, int: 35, pol: 25, charm: 52, skills: [] },
  { id: 'tianfeng', debutYear: 184, name: '田丰', lead: 45, war: 42, int: 90, pol: 88, charm: 65, skills: [] },
  { id: 'jushou', debutYear: 184, name: '沮授', lead: 59, war: 50, int: 88, pol: 86, charm: 76, skills: [] },
  { id: 'chunyuqiong', name: '淳于琼', lead: 70, war: 80, int: 40, pol: 30, charm: 45, skills: [] },
  { id: 'shenpei', debutYear: 184, name: '审配', lead: 68, war: 62, int: 64, pol: 66, charm: 58, skills: [] },
  { id: 'fengji', debutYear: 184, name: '逢纪', lead: 43, war: 40, int: 80, pol: 70, charm: 52, skills: [] },
  { id: 'xuyou', debutYear: 184, name: '许攸', lead: 39, war: 44, int: 84, pol: 68, charm: 55, skills: [] },
  { id: 'guotu', debutYear: 184, name: '郭图', lead: 42, war: 42, int: 78, pol: 62, charm: 50, skills: [] },
  // ----- 刘备 -----
  { id: 'liubei', name: '刘备', lead: 86, war: 72, int: 74, pol: 82, charm: 95, skills: ['guli'] },
  { id: 'guanyu', name: '关羽', lead: 92, war: 97, int: 78, pol: 62, charm: 91, skills: ['wushuang'] },
  { id: 'zhangfei', name: '张飞', lead: 82, war: 98, int: 65, pol: 30, charm: 42, skills: [] },
  { id: 'jianyong', name: '简雍', lead: 39, war: 40, int: 74, pol: 70, charm: 85, skills: [] },
  { id: 'mizhu', debutYear: 184, name: '糜竺', lead: 43, war: 46, int: 66, pol: 80, charm: 80, skills: [] },
  // ----- 孙坚 -----
  { id: 'sunjian', name: '孙坚', lead: 88, war: 90, int: 64, pol: 62, charm: 76, skills: ['fubing'] },
  { id: 'sunce', debutYear: 193, name: '孙策', lead: 90, war: 92, int: 62, pol: 58, charm: 88, skills: ['wushuang'] },
  { id: 'huanggai', name: '黄盖', lead: 74, war: 84, int: 68, pol: 60, charm: 68, skills: [] },
  { id: 'chengpu', name: '程普', lead: 79, war: 76, int: 70, pol: 68, charm: 72, skills: [] },
  { id: 'handang', name: '韩当', lead: 74, war: 78, int: 56, pol: 52, charm: 60, skills: [] },
  { id: 'zhuzhi', debutYear: 184, name: '朱治', lead: 70, war: 72, int: 64, pol: 60, charm: 66, skills: [] },
  // ----- 刘焉（益州）-----
  { id: 'liuyan', name: '刘焉', lead: 72, war: 50, int: 78, pol: 82, charm: 74, skills: [] },
  { id: 'liuzhang', debutYear: 194, name: '刘璋', lead: 65, war: 45, int: 50, pol: 58, charm: 50, skills: [] },
  { id: 'yanyan', name: '严颜', lead: 78, war: 82, int: 55, pol: 45, charm: 62, skills: [] },
  { id: 'fazheng', debutYear: 196, name: '法正', lead: 51, war: 35, int: 95, pol: 90, charm: 58, skills: ['huoji'] },
  { id: 'huangquan', debutYear: 184, name: '黄权', lead: 76, war: 72, int: 70, pol: 66, charm: 72, skills: [] },
  // ----- 张鲁 -----
  { id: 'zhanglu', name: '张鲁', lead: 70, war: 50, int: 70, pol: 72, charm: 76, skills: [] },
  { id: 'yangbai', name: '杨柏', lead: 60, war: 62, int: 50, pol: 40, charm: 50, skills: [] },
  // ----- 孔融 -----
  { id: 'kongrong', name: '孔融', lead: 66, war: 48, int: 72, pol: 78, charm: 88, skills: [] },
  // ----- 各地文武-----
  // 曹营遗贤
  { id: 'zhangliao', debutYear: 187, name: '张辽', lead: 89, war: 93, int: 74, pol: 70, charm: 74, skills: ['fubing'] },
  { id: 'zhanghe', debutYear: 184, name: '张郃', lead: 85, war: 89, int: 72, pol: 64, charm: 64, skills: [] },
  { id: 'xuhuang', debutYear: 195, name: '徐晃', lead: 84, war: 90, int: 58, pol: 46, charm: 70, skills: [] },
  { id: 'yuejin', debutYear: 184, name: '乐进', lead: 75, war: 84, int: 56, pol: 48, charm: 58, skills: [] },
  { id: 'yujin', debutYear: 190, name: '于禁', lead: 80, war: 78, int: 70, pol: 68, charm: 58, skills: [] },
  { id: 'lidian', debutYear: 194, name: '李典', lead: 78, war: 80, int: 72, pol: 66, charm: 78, skills: [] },
  { id: 'pangde', debutYear: 184, name: '庞德', lead: 72, war: 88, int: 52, pol: 38, charm: 60, skills: [] },
  { id: 'dianwei', debutYear: 191, name: '典韦', lead: 51, war: 93, int: 35, pol: 25, charm: 50, skills: [] },
  { id: 'xuchu', debutYear: 193, name: '许褚', lead: 54, war: 92, int: 30, pol: 20, charm: 46, skills: [] },
  { id: 'guojia', debutYear: 196, name: '郭嘉', lead: 41, war: 28, int: 94, pol: 62, charm: 74, skills: [] },
  { id: 'xunyou', debutYear: 189, name: '荀攸', lead: 45, war: 42, int: 90, pol: 86, charm: 76, skills: [] },
  { id: 'jiaxu', name: '贾诩', lead: 55, war: 52, int: 95, pol: 70, charm: 70, skills: [] },
  { id: 'chengyu', debutYear: 184, name: '程昱', lead: 62, war: 46, int: 88, pol: 76, charm: 60, skills: [] },
  { id: 'manchong', debutYear: 190, name: '满宠', lead: 72, war: 58, int: 80, pol: 78, charm: 70, skills: [] },
  // 荆襄湘水之才
  { id: 'huangzhong', debutYear: 184, name: '黄忠', lead: 79, war: 94, int: 60, pol: 50, charm: 66, skills: ['liannu'] },
  { id: 'weiyan', debutYear: 209, name: '魏延', lead: 83, war: 87, int: 62, pol: 44, charm: 50, skills: [] },
  // ----- 刘表（江夏）-----
  { id: 'liubiao', name: '刘表', lead: 74, war: 50, int: 76, pol: 80, charm: 78, skills: [] },
  { id: 'kuailiang', name: '蒯良', lead: 47, war: 72, int: 66, pol: 60, charm: 68, skills: [] },
  { id: 'kuaiyue', name: '蒯越', lead: 48, war: 68, int: 64, pol: 56, charm: 72, skills: [] },
  { id: 'caimao', name: '蔡瑁', lead: 68, war: 55, int: 72, pol: 66, charm: 60, skills: [] },
  // ----- 士燮（交趾）、公孙度（辽东）-----
  { id: 'shixie', name: '士燮', lead: 72, war: 60, int: 78, pol: 82, charm: 84, skills: [] },
  { id: 'gongsundu', name: '公孙度', lead: 75, war: 70, int: 65, pol: 68, charm: 58, skills: [] },
  // 卧龙凤雏与孔明师弟
  { id: 'zhugeliang', debutYear: 207, name: '诸葛亮', lead: 99, war: 38, int: 100, pol: 97, charm: 98, skills: [] },
  { id: 'pangtong', debutYear: 210, name: '庞统', lead: 60, war: 42, int: 92, pol: 68, charm: 45, skills: [] },
  { id: 'xushu', debutYear: 201, name: '徐庶', lead: 58, war: 38, int: 92, pol: 72, charm: 68, skills: [] },
  { id: 'jiangwei', debutYear: 228, name: '姜维', lead: 91, war: 84, int: 88, pol: 70, charm: 78, skills: [] },
  // 江东
  { id: 'zhouyu', debutYear: 194, name: '周瑜', lead: 97, war: 72, int: 95, pol: 82, charm: 86, skills: ['huoji'] },
  { id: 'lvmeng', debutYear: 195, name: '吕蒙', lead: 90, war: 80, int: 78, pol: 62, charm: 70, skills: [] },
  { id: 'luxun', debutYear: 203, name: '陆逊', lead: 96, war: 58, int: 94, pol: 76, charm: 76, skills: [] },
  { id: 'taishici', debutYear: 186, name: '太史慈', lead: 76, war: 89, int: 60, pol: 50, charm: 72, skills: ['liannu'] },
  { id: 'ganning', debutYear: 194, name: '甘宁', lead: 75, war: 90, int: 58, pol: 40, charm: 58, skills: [] },
  { id: 'zhaoyun', debutYear: 191, name: '赵云', lead: 82, war: 95, int: 76, pol: 65, charm: 80, skills: [] },
  { id: 'machao', debutYear: 193, name: '马超', lead: 81, war: 96, int: 45, pol: 40, charm: 82, skills: [] },
  // ----- 董卓与并、凉诸将-----
  { id: 'dongzhuo', name: '董卓', lead: 79, war: 80, int: 50, pol: 30, charm: 32, skills: [] },
  { id: 'lvbu', debutYear: 184, name: '吕布', lead: 81, war: 100, int: 30, pol: 20, charm: 55, skills: ['wushuang'] },
  { id: 'huaxiong', debutYear: 184, name: '华雄', lead: 66, war: 88, int: 45, pol: 30, charm: 52, skills: ['liannu'] },
  { id: 'liru', debutYear: 184, name: '李儒', lead: 44, war: 30, int: 90, pol: 88, charm: 62, skills: [] },
  { id: 'xurong', debutYear: 184, name: '徐荣', lead: 80, war: 76, int: 55, pol: 42, charm: 66, skills: [] },
  { id: 'gaoshun', debutYear: 194, name: '高顺', lead: 82, war: 86, int: 46, pol: 34, charm: 62, skills: [] },
  // 河朔、颍川名士
  { id: 'gongsunzan', name: '公孙瓒', lead: 82, war: 86, int: 54, pol: 46, charm: 66, skills: [] },
  { id: 'yangang', name: '严纲', lead: 76, war: 84, int: 48, pol: 38, charm: 56, skills: [] },
  { id: 'tiankai', name: '田楷', lead: 72, war: 74, int: 50, pol: 46, charm: 56, skills: [] },
  { id: 'wangyun', name: '王允', lead: 56, war: 44, int: 76, pol: 70, charm: 72, skills: [] },
  { id: 'chengong', debutYear: 190, name: '陈宫', lead: 54, war: 50, int: 86, pol: 58, charm: 60, skills: [] },
  { id: 'simayi', debutYear: 208, name: '司马懿', lead: 95, war: 60, int: 96, pol: 82, charm: 74, skills: [] },
];

GEN_SEEDS.push(...EXTRA_GENERALS, ...HERO_GENERALS);

/** 旧档可能未记录女将标记，肖像按当前名册补认。 */
export const FEMALE_GENERAL_IDS: ReadonlySet<string> = new Set(GEN_SEEDS.filter(g => g.female).map(g => g.id));

/** 仅在英雄集结开局加入荆南四郡的专属人物 */
const JINGNAN_GENERALS: GenSeed[] = [
  { id: 'liudu', name: '刘度', lead: 64, war: 38, int: 57, pol: 64, charm: 60, skills: [] },
  { id: 'liuxian', name: '刘贤', lead: 59, war: 61, int: 55, pol: 48, charm: 53, skills: [] },
  { id: 'gongzhi', name: '巩志', lead: 51, war: 45, int: 68, pol: 63, charm: 54, skills: [] },
];

// 两剧本共用的开局班底。驻地决定初始阵营，籍贯仅决定日后在野时的搜索位置。
const OPENING_GARRISONS: Record<string, string[]> = {
  chenliu: ['caocao', 'xiahuiyuan', 'caohong', 'chengyu'], // 陈留 · 曹操、夏侯渊、曹洪、程昱
  xuchang: ['xiahoudun', 'caoren', 'caochun', 'yuejin'], // 许昌 · 夏侯惇、曹仁、曹纯、乐进
  luoyang: ['luzhi', 'wangyun', 'liuyu', 'caiyong'], // 洛阳 · 卢植、王允、刘虞、蔡邕
  changan: ['zhujun', 'zhongshao'], // 长安 · 朱儁、种劭
  chencang: ['huangfusong', 'huangfuli'], // 陈仓 · 皇甫嵩、皇甫郦
  qiao: ['xuqiu', 'liuai'], // 谯城 · 徐璆、刘艾
  julu: ['zhangjiao', 'bucai', 'hanzhong'], // 巨鹿 · 张角、卜己、韩忠
  puyang: ['zhangbao', 'bocai', 'zhangnan'], // 濮阳 · 张宝、波才、张南
  wancheng: ['zhangliang', 'chengyuanzhi', 'zhoucang'], // 宛城 · 张梁、程远志、周仓
  xiangyang: ['sunzhong', 'dengmao', 'gaosheng'], // 襄阳 · 孙仲、邓茂、高升
  zhuo: ['yuanshao', 'chunyuqiong', 'tianfeng', 'shenpei'], // 邺城 · 袁绍、淳于琼、田丰、审配
  pingyuan: ['yanliang', 'xuyou', 'guotu'], // 平原 · 颜良、许攸、郭图
  nanpi: ['wenchou', 'jushou', 'fengji'], // 南皮 · 文丑、沮授、逢纪
  xiaopei: ['liubei', 'zhangfei', 'sunqian'], // 小沛 · 刘备、张飞、孙乾
  xiapi: ['guanyu', 'jianyong'], // 下邳 · 关羽、简雍
  changsha: ['sunjian', 'zumao'], // 长沙 · 孙坚、祖茂
  jianye: ['chengpu', 'zhangzhao'], // 建业 · 程普、张昭
  wu: ['sunjing', 'wufuren'], // 吴郡 · 孙静、吴氏
  kuaiji: ['handang', 'yufan'], // 会稽 · 韩当、虞翻
  chaisang: ['huanggai', 'zhuzhi'], // 柴桑 · 黄盖、朱治
  lujiang: ['lvfan', 'sunhe_wu'], // 庐江 · 吕范、孙河
  chengdu: ['liuyan', 'wanglei'], // 成都 · 刘焉、王累
  weixian: ['lihui', 'lvkai'], // 建宁 · 李恢、吕凯
  langzhong: ['zhangren', 'dengxian'], // 阆中 · 张任、邓贤
  jiangzhou: ['yanyan', 'liugui'], // 江州 · 严颜、刘璝
  zitong: ['lengbao', 'huangquan'], // 梓潼 · 冷苞、黄权
  yongan: ['wuyi', 'zhangsong'], // 白帝城 · 吴懿、张松
  hanzhong: ['zhanglu', 'yangbai', 'zhangwei', 'yanpu'], // 汉中 · 张鲁、杨柏、张卫、阎圃
  beihai: ['kongrong', 'wuanguo', 'wangxiu', 'zongbao'], // 北海 · 孔融、武安国、王修、宗宝
  jinyang: ['dongzhuo', 'lvbu', 'liru', 'huaxiong', 'xurong', 'lijue', 'guosi', 'zhangji'], // 晋阳 · 董卓、吕布、李儒、华雄、徐荣、李傕、郭汜、张济
  wuwei: ['mateng', 'machao', 'madai', 'pangde', 'maxiu'], // 武威 · 马腾、马超、马岱、庞德、马休
  tianshui: ['hansui', 'yanxing', 'chenggongying', 'mawan'], // 天水 · 韩遂、阎行、成公英、马玩
  zhuoxian: ['gongsunzan', 'tiankai', 'gongsunyue'], // 涿县 · 公孙瓒、田楷、公孙越
  jixian: ['yangang', 'gongsunfan', 'tianyu'], // 蓟 · 严纲、公孙范、田豫
  jiangxia: ['liubiao', 'huangzu'], // 江夏 · 刘表、黄祖
  jiangling: ['caimao', 'kuailiang'], // 江陵 · 蔡瑁、蒯良
  yiling: ['wenpin', 'kuaiyue'], // 夷陵 · 文聘、蒯越
  chibi: ['liupan', 'yiji'], // 赤壁 · 刘磐、伊籍
  lingling: ['huangzhong', 'hanxuan'], // 零陵 · 黄忠、韩玄
  guiyang: ['zhaofan', 'baolong'], // 桂阳 · 赵范、鲍隆
  wuling: ['jinxuan', 'liuqi'], // 武陵 · 金旋、刘琦
  longbian: ['shixie', 'shiyi', 'shiwu'], // 交趾 · 士燮、士壹、士武
  xiangping: ['gongsundu', 'yangyi_liaodong', 'liuyi_liaodong'], // 襄平 · 公孙度、阳仪、柳毅
  shouchun: ['yuanshu', 'jiling', 'zhangxun', 'qiaorui', 'yanghong', 'yanshang'], // 寿春 · 袁术、纪灵、张勋、桥蕤、杨弘、阎象
  xuzhou: ['taoqian', 'caobao', 'mizhu', 'chendeng', 'chengui'], // 徐州 · 陶谦、曹豹、糜竺、陈登、陈珪
};

const FACTION_SEEDS: Faction[] = [
  { id: 'cao', name: '曹操军', color: '#3e6d96', isPlayer: true },
  { id: 'huangjin', name: '黄巾军', color: '#d4a017' },
  { id: 'yuan', name: '袁绍军', color: '#a8402f' },
  { id: 'liu', name: '刘备军', color: '#40795c' },
  { id: 'sun', name: '孙坚军', color: '#bf7d2a' },
  { id: 'liuyan', name: '刘焉军', color: '#8f6b42' },
  { id: 'zhanglu', name: '张鲁军', color: '#a0862c' },
  { id: 'kong', name: '孔融军', color: '#7d8894' },
  { id: 'dongzhuo', name: '董卓军', color: '#a54a72' },
  { id: 'mateng', name: '马腾军', color: '#b65625' },
  { id: 'hansui', name: '韩遂军', color: '#42738a' },
  { id: 'gongsunzan', name: '公孙瓒军', color: '#367e7c' },
  { id: 'liubiao', name: '刘表军', color: '#6a994e' },
  { id: 'shixie', name: '士燮军', color: '#3aa6b9' },
  { id: 'gongsundu', name: '公孙度军', color: '#5a63b2' },
  { id: 'yuanshu', name: '袁术军', color: '#c9743b' },
  { id: 'taoqian', name: '陶谦军', color: '#6f8fa8' },
];

/** 正文名称识别复用配表，包含两种剧本人物，不初始化战局 */
export const GENERAL_NAMES: readonly string[] = [...GEN_SEEDS, ...JINGNAN_GENERALS].map(g => g.name);
export const CITY_NAMES: readonly string[] = CITY_SEEDS.map(city => city.name);

export function createGame(seed = 20261212, scenario: ScenarioId = 'classic', playerFaction: FactionId = 'cao'): GameState {
  const rng = new Rng(seed);

  const cities: Record<string, City> = {};
  for (const c of CITY_SEEDS) {
    cities[c.id] = {
      id: c.id,
      name: c.name,
      ...projectGeo(CITY_LOCATIONS[c.id]),
      kind: c.kind,
      size: c.size,
      owner: c.owner,
      terrain: c.terrain,
      neighbors: [],
      water: [],
      commerce: c.commerce,
      agriculture: c.agriculture,
      defense: c.defense,
      gold: c.gold,
      food: c.food,
      garrison: c.garrison,
      mix: apportionMix(c.garrison, recruitBias(c)), // 初始驻军按选址与类型成军
      reserve: 0,
      morale: c.morale,
      population: c.population,
      mainId: c.mainId,
      yieldGold: c.yieldGold,
      yieldFood: c.yieldFood,
      linkId: c.linkId,
      trade: c.trade,
    };
  }
  for (const [a, b] of EDGE_PAIRS) {
    if (!cities[a] || !cities[b]) throw new Error(`未知城连接: ${a}-${b}`);
    cities[a].neighbors.push(b);
    cities[b].neighbors.push(a);
  }
  for (const [a, b] of WATER_EDGES) {
    if (!cities[a] || !cities[b]) throw new Error(`未知水路连接: ${a}-${b}`);
    cities[a].neighbors.push(b);
    cities[b].neighbors.push(a);
    cities[a].water.push(b);
    cities[b].water.push(a);
  }
  // 配表自检：副城须附于城池，港口须靠附城池；陆路须配地形；构成守恒
  for (const c of Object.values(cities)) {
    if (c.kind === 'fort' && (!c.mainId || cities[c.mainId]?.kind !== 'city')) {
      throw new Error(`副城 ${c.id} 未附于城池`);
    }
    if (c.kind === 'port' && (!c.linkId || cities[c.linkId]?.kind !== 'city')) {
      throw new Error(`港口 ${c.id} 未靠附城池`);
    }
    if (mixTotal(c.mix) !== c.garrison) {
      throw new Error(`城池 ${c.id} 初始构成与驻军不守恒`);
    }
  }
  for (const [a, b] of EDGE_PAIRS) {
    if (!EDGE_TERRAINS[edgeKey(a, b)]) throw new Error(`道路未配地形: ${a}-${b}`);
  }

  const factions: Record<FactionId, Faction> = {};
  for (const f of FACTION_SEEDS) factions[f.id] = { ...f };

  const garrisons = { ...OPENING_GARRISONS };
  if (scenario === 'heroes') {
    // 曹操、袁绍各守两城，其余势力的驻将随主公归并。
    const seats: Record<string, [owner: FactionId, officers: string[]]> = {
      xuchang: ['cao', ['caocao', ...garrisons.xuchang]],
      chenliu: ['cao', garrisons.chenliu.filter(id => id !== 'caocao')],
      julu: ['huangjin', [...garrisons.julu, ...garrisons.puyang, ...garrisons.wancheng, ...garrisons.xiangyang]],
      zhuo: ['yuan', [...garrisons.zhuo, ...garrisons.nanpi]],
      pingyuan: ['yuan', garrisons.pingyuan],
      jiangling: ['liu', [...garrisons.xiaopei, ...garrisons.xiapi]],
      chibi: ['sun', [...garrisons.changsha, ...garrisons.jianye, ...garrisons.wu, ...garrisons.kuaiji, ...garrisons.chaisang, ...garrisons.lujiang]],
      chengdu: ['liuyan', ['liuyan', 'liuzhang', 'wanglei', ...garrisons.langzhong, ...garrisons.jiangzhou,
        ...garrisons.zitong, ...garrisons.yongan, ...garrisons.weixian]],
      hanzhong: ['zhanglu', garrisons.hanzhong],
      beihai: ['kong', garrisons.beihai],
      jinyang: ['dongzhuo', garrisons.jinyang.filter(id => id !== 'lvbu' && id !== 'zhangji')],
      wuwei: ['mateng', garrisons.wuwei],
      tianshui: ['hansui', garrisons.tianshui],
      zhuoxian: ['gongsunzan', garrisons.zhuoxian],
      xiangyang: ['liubiao', ['liubiao', 'liuqi', ...garrisons.jiangling, ...garrisons.yiling]],
      longbian: ['shixie', garrisons.longbian],
      xiangping: ['gongsundu', garrisons.xiangping],
      shouchun: ['yuanshu', [...garrisons.shouchun, ...garrisons.qiao]],
      xuzhou: ['taoqian', garrisons.xuzhou.filter(id => id !== 'mizhu')],
    };
    const rivals: [city: string, name: string, color: string, lord: string, ...officers: string[]][] = [
      ['xiapi', '吕布', '#784b88', 'lvbu', 'zhangliao', 'gaoshun', 'chengong'],
      ['changsha', '韩玄', '#885d40', 'hanxuan', 'huangzhong', 'weiyan'],
      ['guiyang', '赵范', '#536b91', 'zhaofan', 'baolong', 'chenying'],
      ['wuling', '金旋', '#987127', 'jinxuan', 'gongzhi', 'shamoke'],
      ['lingling', '刘度', '#875270', 'liudu', 'liuxian', 'xingdaorong'],
      ['jiangzhou', '邓艾', '#346b84', 'dengai', 'dengzhong', 'shizhuan'],
      ['zitong', '钟会', '#705794', 'zhonghui', 'weiguan', 'hulie'],
      ['weixian', '孟获', '#9b482d', 'menghuo', 'zhurong', 'mengyou'],
      ['jianye', '刘繇', '#477b65', 'liuyou', 'zhangying', 'taishici'],
      ['wu', '严白虎', '#805443', 'yanbaihu', 'yanyu', 'shengxian'],
      ['lujiang', '刘勋', '#866527', 'liuxun', 'liuye', 'chenwu'],
      ['jiangxia', '黄祖', '#436389', 'huangzu', ...garrisons.chibi],
      ['wancheng', '张绣', '#924566', 'zhangxiu', 'zhangji', 'jiaxu', 'hucheer'],
      ['jixian', '刘虞', '#50668e', 'liuyu', ...garrisons.jixian],
      ['luoyang', '何进', '#a15335', 'hejin', 'luzhi', 'wangyun', 'caiyong', ...garrisons.changan, ...garrisons.chencang],
    ];
    for (const [city, name, color, lord, ...officers] of rivals) {
      factions[lord] = { id: lord, name: name + '军', color };
      seats[city] = [lord, [lord, ...officers]];
    }
    for (const city of Object.values(cities)) {
      if (city.kind !== 'city') continue;
      const seat = seats[city.id];
      if (seat) {
        [city.owner, garrisons[city.id]] = seat;
      } else {
        Object.assign(city, { owner: null, defense: 0, garrison: 0, mix: { inf: 0, cav: 0, arc: 0, nav: 0 } });
        delete garrisons[city.id];
      }
    }
    // 新增据点只配少量守军，主力仍留在许昌和邺城。
    for (const city of [cities.chenliu, cities.pingyuan]) {
      city.garrison = 3000;
      city.mix = apportionMix(city.garrison, recruitBias(city));
    }
    // 副城和港口随关联主城，洛阳、宛城周边关隘随新守军。
    for (const city of Object.values(cities)) {
      const parent = city.mainId ?? city.linkId;
      if (parent) city.owner = cities[parent].owner;
    }
    cities.hangu.owner = cities.jingxing.owner = 'hejin';
    cities.wuguan.owner = 'zhangxiu';
  } else {
    // 三国按年登场。马氏子侄尚年幼，调西凉将领马玩守武威，两镇各留三将。
    garrisons.wuwei = ['mateng', 'pangde', 'mawan'];
    garrisons.tianshui = garrisons.tianshui.filter(id => id !== 'mawan');
    garrisons.xuchang = garrisons.xuchang.filter(id => id !== 'caochun');
    garrisons.jixian = garrisons.jixian.filter(id => id !== 'tianyu');
    garrisons.wuling = ['jinxuan'];
    garrisons.xuzhou = garrisons.xuzhou.filter(id => id !== 'chendeng');
  }

  // 宝物：全部埋藏于配表指定城中，待搜索出土
  const treasures: Record<string, TreasureState> = {};
  for (const def of Object.values(TREASURES)) {
    treasures[def.id] = { defId: def.id, holder: { type: 'hidden', cityId: '' } };
  }
  for (const [defId, cityId] of TREASURE_PLACEMENTS) {
    if (!treasures[defId] || !cities[cityId]) throw new Error(`宝物埋藏配表有误: ${defId}-${cityId}`);
    treasures[defId].holder = { type: 'hidden', cityId };
  }

  // 先建立名册，再按开局驻地授官，未编入的武将按剧本分年在野。
  const generals: Record<string, General> = {};
  const seeds = scenario === 'heroes' ? [...GEN_SEEDS, ...JINGNAN_GENERALS] : GEN_SEEDS;
  for (const g of seeds) {
    // 仅新局排除特殊人物，读档仍保留原有武将及其归属
    if (Object.hasOwn(SPECIAL_CHARACTERS, g.id)) continue;
    if (generals[g.id]) throw new Error(`重复武将: ${g.id}`);
    const debutYear = debutYearOf(g.id, scenario, g.debutYear ?? 184);
    const civil = Math.max(g.int, g.pol) > Math.max(g.lead, g.war);
    const fighter = !civil && g.war >= g.lead + 6 && g.war >= 70;
    generals[g.id] = {
      id: g.id,
      name: g.name,
      debutYear,
      debutMonth: debutMonthOf(g.id, scenario),
      birthCityId: birthCityOf(g.id, scenario),
      lead: fighter ? Math.max(1, g.lead - 2) : g.lead,
      war: fighter && g.war < 99 ? Math.min(99, g.war + 2) : g.war,
      int: g.int,
      pol: civil ? Math.min(100, g.pol + 3) : Math.max(1, g.pol - 3),
      charm: g.charm,
      female: g.female,
      skills: skillsForGeneral(g.name, g.id),
      faction: null,
      cityId: null,
      captive: false,
      loyalty: g.loyalty ?? 80,
      acted: false,
      dead: false,
      rank: 'common',
      merit: 0,
    };
  }
  for (const [cityId, ids] of Object.entries(garrisons)) {
    const city = cities[cityId];
    if (city?.kind !== 'city' || !city.owner) throw new Error(`开局驻地无效：${cityId}`);
    for (const id of ids) {
      const g = generals[id];
      if (!g || g.cityId || !hasDebuted({ year: 184, month: 1 }, g)) throw new Error(`开局驻将缺失、重复或尚未登场：${id}`);
      g.faction = city.owner;
      g.cityId = cityId;
      g.rank = initialRankFor(g);
    }
  }

  const startingCities = Object.values(cities).filter(c => c.kind === 'city' && c.owner === playerFaction);
  if (!startingCities.length || !factions[playerFaction]) throw new Error('所选势力无法开局');
  // 各势力均分开局金，余数按城池顺序分配。
  for (const id of Object.keys(factions)) {
    const owned = Object.values(cities).filter(c => c.kind === 'city' && c.owner === id);
    owned.forEach((city, index) => {
      city.gold = Math.floor(1500 / owned.length) + Number(index < 1500 % owned.length);
    });
  }
  const state: GameState = {
    rng,
    seed,
    scenario,
    year: 184,
    month: 1,
    rankVersion: 2, turnCount: 0,
    cities,
    generals,
    factions,
    playerFaction,
    treasures,
    log: [],
    winner: null,
    stats: {
      battles: 0,
      captures: 0,
      duels: 0,
      duelWins: 0,
      duelKills: 0,
      recruits: 0,
      surrenders: 0,
      treasures: 0,
      legendTreasures: 0,
      events: 0,
      maxCities: startingCities.length,
    },
    prestige: 0,
  };
  state.log.push(
    { year: state.year, month: state.month, kind: 'event', text: scenario === 'heroes' ? '袁绍据邺城、平原。刘焉与刘璋守成都，邓艾据江州，钟会据梓潼，孟获据建宁。' : '中平元年正月，巨鹿张角以太平道聚众起义，自称天公将军，弟张宝、张梁号地公、人公将军。皆以黄巾为标志，世称「黄巾」。州郡震动，贼众已据巨鹿、濮阳、宛、襄阳，势倾冀荆。' },
    { year: state.year, month: state.month, kind: 'event', text: scenario === 'heroes' ? '孙坚驻赤壁，刘繇据建业，严白虎守吴郡，刘勋据庐江。' : '京师震动，遣皇甫嵩、朱儁、卢植分兵讨贼，诏天下州郡募义兵。群雄并起之局，自此时始。' },
    { year: state.year, month: state.month, kind: 'event', text: scenario === 'heroes' ? '张角据巨鹿，曹操守许昌、陈留，何进驻洛阳，张绣据宛城。刘表、黄祖、刘备分据襄阳、江夏、江陵。' : '马腾据武威，韩遂守天水、长安，董卓坐镇晋阳。公孙瓒显兵幽燕，袁绍据邺、袁术据寿春、谯城、陶谦守徐州，各据形胜，坐拥文武，伺时而动。' },
    { year: state.year, month: state.month, kind: 'event', text: scenario === 'heroes' ? '荆南四郡各自为政，韩玄据长沙，赵范守桂阳，金旋领武陵，刘度镇零陵。' : '刘表镇江夏而抚荆南，刘焉据成都，张鲁保汉中、陈仓，士燮守交趾，公孙度起辽东——群雄各拥土地，观天下之变。' },
    { year: state.year, month: state.month, kind: 'event', text: `你执掌${factions[playerFaction].name}，据${startingCities.map(c => c.name).join('、')}。当此乱世，何以图之？` },
  );
  if (scenario === 'heroes') {
    state.log.push({ year: state.year, month: state.month, kind: 'event', text: '英雄集结：吕布率张辽、高顺、陈宫据下邳。在野群英分批登场，可在对应势力的初始领地或活动地搜访。' });
  }
  initEncounters(state);
  return state;
}
