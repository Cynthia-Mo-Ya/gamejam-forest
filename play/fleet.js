import {surface} from './travel.js';
// The starter board uses the same model IDs but has no showroom slot.
export const board={id:1,name:'滑板',note:'肩扛原木',capacity:1,speed:9,launch:16,scale:1.24};
// Height of the Stand socket in board.glb, shared by the grip and the camera.
export const deckHeight=.1379*board.scale;
export const fleet=[
  {id:3,name:'电动车',note:'后座捆木',capacity:2,speed:9,turn:1.9,launch:11},
  {id:4,name:'三轮车',note:'深斗载货',capacity:3,speed:8,turn:1.28,launch:8},
  {id:5,name:'小卡车',note:'后栏装木',capacity:3,speed:13,turn:1.45,launch:10},
  {id:6,name:'半挂',note:'长途重载',capacity:6,speed:11,turn:.82,launch:6},
];
export const rides=Object.fromEntries([board,...fleet].map(v=>[v.id,v]));

// The 18 x 24 m indoor garage keeps a 3 m aisle from the west door clear.
// tagX/tagY are deliberately on the free side of each exhibit: interaction
// may use those stable points without ever requiring a player to stand in a
// vehicle collider. The semi tag is set beside its long side.
const displays=[
  {id:3,rx:.52,ry:.17,degrees:0,length:1.8,width:.66,offset:-.02,tagRx:.52,tagRy:.24,tagH:1.22},
  {id:4,rx:.58,ry:.76,degrees:0,length:2.87,width:1.51,offset:-.25,tagRx:.58,tagRy:.835,tagH:1.35},
  {id:5,rx:.60,ry:.46,degrees:0,length:4.11,width:2.13,offset:-.13,tagRx:.60,tagRy:.53,tagH:1.55},
  {id:6,rx:.84,ry:.78,degrees:90,length:12.18,width:2.63,offset:-1.88,tagRx:.743,tagRy:.78,tagH:1.88},
];
export function showroom(layout){
  const bounds=layout.buildings_minxy_maxxy?.garage;
  const [x0,y0,x1,y1]=bounds??[layout.nodes.V.x,layout.nodes.V.y-12,layout.nodes.V.x+18,layout.nodes.V.y+12];
  const w=x1-x0,h=y1-y0;
  return displays.map(({rx,ry,tagRx,tagRy,...d})=>({
    ...d,base:surface(layout,x0+rx*w,y0+ry*h)+.004,x:x0+rx*w,y:y0+ry*h,yaw:d.degrees*Math.PI/180,
    tagX:x0+tagRx*w,tagY:y0+tagRy*h,tagH:d.tagH
  }));
}
