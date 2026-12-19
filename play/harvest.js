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
