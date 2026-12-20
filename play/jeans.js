// Each garment keeps its own model and skill ID regardless of rack order.
// The original body (0) has the spring move (1) without owning any garment.
export const jeans=[
  ['铁钳工装裤','自动背对最近的熊，伸长夹住，夹晕它！',90,2],
  ['龙卷喇叭裤','撅起屁股转一圈，扫到哪只甩飞哪只！',240,3],
  ['漏气灯笼裤','身后喷出一团白烟，跟着你慢慢散开，熊闻到就逃！',480,4]
];
// Move numbers are keyboard slots. Touch uses the shorter action labels.
export const moves=[
  null,
  {name:'后弹顶开',touch:'顶开',garment:'开局自带'},
  {name:'铁钳夹晕',touch:'夹晕',garment:jeans[0][0]},
  {name:'旋转甩飞',touch:'甩飞',garment:jeans[1][0]},
  {name:'白烟驱熊',touch:'熏跑',garment:jeans[2][0]}
];
export const jeanStands=[-3,0,3];
export const repelMode=jeansId=>jeansId||1;
export const repelRange=[0,3.1,2.7,4.5,6];
