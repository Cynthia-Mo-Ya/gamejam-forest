// Match the authored vehicle assets. The loan truck is the playable vehicle.
export const fleet=[
  {id:1,name:'滑板',note:'肩扛原木',capacity:0},
  {id:3,name:'电动车',note:'后座捆木',capacity:2},
  {id:4,name:'三轮车',note:'深斗载货',capacity:3},
  {id:5,name:'小卡车',note:'林场借用',capacity:3,speed:13,turn:1.45,launch:10},
  {id:6,name:'半挂',note:'长途重载',capacity:6},
];
export const rides=Object.fromEntries(fleet.map(v=>[v.id,v]));

// All five footprints fit on the garage terrace east of the road. Small
// vehicles flank the door. The two trucks use the open ends of the pad.
// Length and width cover the mesh up to head height (or the board stand).
// Offset is the footprint centre along the asset's local X axis.
const displays=[
  {id:1,dx:-2.25,dy:-2.08,degrees:164,length:1.26,width:.64,offset:0,lift:.73},
  {id:3,dx:-2.22,dy:-4.26,degrees:146,length:1.8,width:.66,offset:-.02},
  {id:4,dx:-2.85,dy:2.7,degrees:-159,length:2.87,width:1.51,offset:-.25},
  {id:5,dx:-3.05,dy:-8.5,degrees:107,length:4.11,width:2.13,offset:-.13},
  {id:6,dx:-.15,dy:9.45,degrees:-164,length:12.18,width:2.63,offset:-1.88},
];
export function showroom(layout){
  const door=layout.nodes.V;
  return displays.map(d=>({...d,x:door.x+d.dx,y:door.y+d.dy,yaw:d.degrees*Math.PI/180}));
}
