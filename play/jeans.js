// Each garment keeps its own model and skill ID regardless of rack order.
// The original body (0) has the spring move (1) without owning any garment.
export const jeans=[
  ['铁钳工装裤','屁股夹得紧，熊当场愣住。',90,2],
  ['龙卷喇叭裤','扭起胯来，围着你的熊统统靠边站。',240,3],
  ['漏气灯笼裤','后门一开，周围的熊全熏晕了。',480,4]
];
export const jeanStands=[-3,0,3];
export const repelMode=jeansId=>jeansId||1;
export const repelRange=[0,3.1,2.7,4.5,6];
