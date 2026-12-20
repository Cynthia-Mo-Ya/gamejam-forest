// Each garment keeps its own model and skill ID regardless of rack order.
// The original body (0) has the spring move (1) without owning any garment.
export const jeans=[
  ['铁钳工装裤','自动背对最近的熊，伸长夹住，夹晕它！',90,2],
  ['龙卷喇叭裤','撅起屁股转一圈，扫到哪只甩飞哪只！',240,3],
  ['漏气灯笼裤','放个屁，白烟跟着你跑，熊闻到就逃！',480,4]
];
export const jeanStands=[-3,0,3];
export const repelMode=jeansId=>jeansId||1;
export const repelRange=[0,3.1,2.7,4.5,6];
