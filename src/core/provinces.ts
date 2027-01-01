import type { GeoPoint } from './geography';

export interface Province { id: string; name: string; subtitle: string; label: GeoPoint; cities: readonly string[] }
/** 游戏固定州域：沿用汉末州名与现有据点，轮廓为玩法地图的概略分区，不随势力易主改变 */
export const PROVINCES: readonly Province[] = [
  { id: 'liang', name: '凉州', subtitle: '陇右', label: [102, 37.7], cities: ['wuwei', 'tianshui'] },
  { id: 'bing', name: '并州', subtitle: '晋阳', label: [110.7, 39], cities: ['jinyang'] },
  { id: 'you', name: '幽州', subtitle: '燕辽', label: [120, 41], cities: ['zhuoxian', 'jixian', 'xiangping'] },
  { id: 'ji', name: '冀州', subtitle: '河北', label: [114.7, 38], cities: ['zhuo', 'nanpi', 'julu'] },
  { id: 'qing', name: '青州', subtitle: '齐地', label: [119.5, 36.9], cities: ['pingyuan', 'beihai'] },
  { id: 'yan', name: '兖州', subtitle: '河济', label: [114.8, 35.6], cities: ['puyang', 'chenliu', 'guandu'] },
  { id: 'xu', name: '徐州', subtitle: '淮泗', label: [119.4, 33.9], cities: ['xiapi', 'xuzhou'] },
  { id: 'yu', name: '豫州', subtitle: '中原', label: [114.4, 32.8], cities: ['xuchang', 'qiao', 'xiaopei'] },
  { id: 'sili', name: '司隶', subtitle: '关洛', label: [109.2, 35.1], cities: ['luoyang', 'changan', 'chencang', 'hongnong', 'hangu', 'wuguan', 'jingxing'] },
  { id: 'yi', name: '益州', subtitle: '巴蜀', label: [103.4, 29.6], cities: ['hanzhong', 'chengdu', 'langzhong', 'jiangzhou', 'zitong', 'yongan', 'jiange', 'weixian'] },
  { id: 'jing', name: '荆州', subtitle: '荆襄', label: [111.8, 28.1], cities: ['wancheng', 'xiangyang', 'jiangling', 'jiangxia', 'yiling', 'chibi', 'changsha', 'lingling', 'guiyang', 'wuling', 'xinye', 'gongan', 'sanjiangkou'] },
  { id: 'yang', name: '扬州', subtitle: '江淮', label: [119.3, 28.8], cities: ['shouchun', 'jianye', 'wu', 'kuaiji', 'chaisang', 'lujiang', 'hefei', 'jingkou'] },
  { id: 'jiao', name: '交州', subtitle: '岭南', label: [109.7, 23], cities: ['longbian'] },
];
const byCity = new Map(PROVINCES.flatMap(province => province.cities.map(id => [id, province] as const)));
/** 查询据点的固定州域，未知据点不推断归属 */
export const provinceOfCity = (cityId: string): Province | undefined => byCity.get(cityId);
