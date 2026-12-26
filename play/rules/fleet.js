import {surface} from './travel.js';

// The starter board uses the same model IDs but has no showroom slot.
export const board={id:1,name:'滑板',note:'肩扛原木',speed:9,launch:16,scale:1.24};
// Height of the Stand socket in board.glb, shared by the grip and the camera.
export const deckHeight=.1379*board.scale;
export const fleet=[
  {id:3,name:'电动车',note:'木头挂两边，钻林子比熊还灵活。',speed:12,turn:1.9,launch:11},
  {id:4,name:'三轮车',note:'底盘低，木头抬抬屁股就能上车。',speed:10,turn:1.28,launch:8},
  {id:5,name:'小卡车',note:'高栏护着木头跑山路，过弯还挺灵。',speed:13,turn:1.45,launch:10},
  {id:6,name:'半挂',note:'车斗长得能开运动会，拐弯记得带上车尾。',speed:11,turn:.82,launch:6},
];
export const rides=Object.fromEntries([board,...fleet].map(v=>[v.id,v]));

// The three short vehicles face the street. The semi spans the rear bay
// with room behind its lowered gate for a running jump.
// Length and width cover the mesh up to head height.
// Offset is the footprint centre along the asset's local X axis.
const displays=[
  {id:3,tagSide:-1.42,dx:2.8,dy:3.15,degrees:-125,length:2.64,width:1.89,offset:-.42},
  {id:4,tagSide:-1.45,dx:3.7,dy:7.75,degrees:-125,length:4.1,width:1.53,offset:-.86},
  {id:5,tagSide:-1.62,dx:4,dy:-6.8,degrees:154,length:4.11,width:2.13,offset:-.13},
  {id:6,tagSide:1.78,dx:10.65,dy:5.8,degrees:90,length:12.18,width:2.63,offset:-1.88},
];
export function showroom(layout){
  const door=layout.nodes.V;
  // Keep a walkable approach point on the open side of each bay.
  return displays.map(({tagSide,...d})=>{
    const x=door.x+d.dx,y=door.y+d.dy,yaw=d.degrees*Math.PI/180;
    return {...d,x,y,yaw,base:surface(layout,x,y),
      tagX:x-tagSide*Math.sin(yaw),tagY:y+tagSide*Math.cos(yaw)};
  });
}
