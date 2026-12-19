// Time is in seconds. Noise is the fraction of the alarm meter added per
// contact on birch. The shop, gameplay and prediction tick use the same data.
export const tools = [
  {name:"园艺剪",action:"合剪",price:0,  cycle:.72, power:1, sound:.36},
  {name:"短柄斧",action:"劈砍",price:8,  cycle:.94, power:2, sound:.60},
  {name:"手锯",  action:"推拉",price:16, cycle:.56, power:2, sound:.32},
  {name:"油锯",  action:"连锯",price:28, cycle:.24, power:1, sound:.51},
  {name:"机械臂",action:"冲压",price:42, cycle:1.12,power:3, sound:.90},
  {name:"能量手套",action:"蓄能",price:68,cycle:.80, power:3, sound:.46},
];
export const contactPhase=.45;
export const redLine=.8;
export const quietDelay=1.05;
export const cooling=.30;
export const equipped=s=>tools[s.axe-1]??tools[0];
export const timber={
  birch:{name:"白桦",value:10,noise:1},oak:{name:"橡树",value:12,noise:1.2},
  pine:{name:"云杉",value:14,noise:1.45},maple:{name:"红枫",value:18,noise:1.9}
};
export function nextHit(s,tree){
  const tool=equipped(s);
  const power=tool.power+(s.pet==="beaver"?1:0);
  const noise=tool.sound*tree.wood.noise*(s.pet==="cat"?.52:1)*(s.velvet>0?.4:1);
  return {hits:Math.min(3,tree.hits+power),remaining:Math.ceil((3-tree.hits)/power),
    level:Math.min(1,s.noise+noise),noise};
}
export const catalog=tools.map(({name,action,price,cycle,power,sound})=>[
  name,action+" "+Math.ceil(3/power)+" 次 · 每次 "+cycle.toFixed(2)+" 秒 · 噪声 +"+Math.round(100*sound)+"%",price
]);
