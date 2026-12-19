// Asset ids are stable even though electric (7) was added after gas (4).
export const damageByTool=[1,3,7,12,32,52,0,20];
// Time in seconds, blade contact as a fraction of the stroke, and
// working distance from the bark in metres. Ids follow the tool assets.
export const lockRange=5.5;
export const strokes={
  2:{duration:.44,contact:.43,reach:.86},
  3:{saw:true,duration:.42,contact:.39,reach:.87},
  7:{saw:true,duration:.38,contact:.41,reach:.96},
  4:{saw:true,duration:.42,contact:.41,reach:1.02},
  5:{duration:.35,contact:.42,reach:.82}
};
export const isSaw=level=>!!strokes[level]?.saw;
export const sawHoldTime=.16,sawReleaseTime=.15;
// Shared by the tree mesh, fixed stump and free rigid body.
export const stumpHeight=tree=>.36+.045*Math.sin((tree.index??0)*13);
export const timber={
  birch:{name:"白桦",value:10,noise:.36,hp:50,radius:.235},
  oak:{name:"橡树",value:16,noise:.44,hp:100,radius:.272},
  pine:{name:"云杉",value:24,noise:.52,hp:160,radius:.302},
  maple:{name:"红枫",value:36,noise:.69,hp:250,radius:.28}
};

// The prediction and the actual strike share durability, bonuses and noise.
export const redLine=.8,quietDelay=1.05,cooling=.30;
const tools=[
  ['空手','出拳'],['剪刀','合剪'],['短柄斧','劈砍'],['手锯','推拉'],
  ['油锯','连锯'],['机械臂','冲压'],['有限手套','打响指'],['电锯','连锯']
].map(([name,action],id)=>({name,action,cycle:strokes[id]?.duration??(id===6?.68:.23)}));
export const equipped=s=>tools[s.axe]??tools[0];
// Store order covers every authored tool id, including the free initial hand.
export const catalog=[
  ['空手','初始免费 · 不用工具也能慢慢砍',0,0],
  ['剪刀','免费 · 3 点伤害，安静利落',0,1],
  ['短柄斧','7 点伤害',8,2],['手锯','12 点伤害，按住推拉',16,3],
  ['油锯','32 点伤害，噪声更高',28,4],['机械臂','52 点伤害',42,5],
  ['有限手套','响指震倒附近树木',68,6],['电锯','20 点伤害，连续锯切',22,7]
];
export function nextHit(s,tree){
  const power=damageByTool[s.axe]+(['beaver','Woodpecker'].includes(s.pet)?1:0);
  const left=tree.wood.hp-tree.hits,damage=Math.min(left,power);
  const quiet=(s.pet==='cat'?.52:s.pet==='Maodie'?.5:1);
  const noise=tree.wood.noise*3*damage/tree.wood.hp*quiet*(s.velvet>0?.4:1);
  return {hits:tree.hits+damage,remaining:power?Math.ceil(left/power):0,
    level:Math.min(1,s.noise+noise),noise};
}
