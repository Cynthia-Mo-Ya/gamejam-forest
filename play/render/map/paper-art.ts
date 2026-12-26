import type {Vector4} from 'three';
import type {Valley} from '../../data/valley.ts';
import type {MarkerState} from './paper-markers.ts';
import {crossings,passable} from '../../../packages/gameplay/travel.ts';
import {cableStops} from '../../../packages/gameplay/cable-plan.ts';
import {drawLogs,drawVehicles,trackMarkers,type paperMarkers} from './paper-markers.ts';

// Pixel coordinates in the supplied illustration. Only the pins move.
// The river bends and the town is compressed, so a single scale would
// put the two crossings, the cabin and the shops on different roads.
export const paperWidth=1594,paperHeight=987;

type Curve=[number,number][];
type Axis=[number,number|Curve][];

function between<T>(rows:[number,T][],t:number,value:(x:T)=>number){
  let i=1;
  while(i<rows.length-1&&rows[i][0]<t)i++;
  const a=rows[i-1],b=rows[i],k=(t-a[0])/(b[0]-a[0]);
  return value(a[1])*(1-k)+value(b[1])*k;
}
const identity=(x:number)=>x;
const interpolate=(rows:Curve,t:number)=>between(rows,Math.min(rows.at(-1)![0],Math.max(rows[0][0],t)),identity);

export function paperProjection(layout:Valley){
  const {U,M}=crossings(layout),{H,N,Q,X,J,W,T,L,V,I,Y,Z,O}=layout.nodes;
  const home=cableStops(layout)[1],junction=layout.nodes[0];
  // First locate the column on the sheet. The banks lean west as they
  // head south, and the road to the tool store curves back to the east.
  const east:Axis=[
    [0,[[0,163],[50,131],[85,97],[176,97]]],
    [H.x,[[0,235],[50,188],[H.y,132],[176,168]]],
    [home.x,[[0,265],[50,230],[home.y,179],[176,200]]],[W.x,274],[J.x,383],[Q.x,454],[N.x,478],[junction.x,532],[X.x,566],
    [M.x-M.halfLength-2.15,[[U.y,659],[M.y,611],[176,587]]],
    [U.x-U.halfLength,[[U.y,697],[M.y,680],[176,643]]],
    [U.x,[[U.y,746],[M.y,743],[176,689]]],
    [U.x+U.halfLength,[[U.y,796],[M.y,765],[176,742]]],
    [layout.nodes.F.x,[[U.y,836],[M.y,785],[176,814]]],
    [240,[[72,843],[114,868],[176,880]]],[258,945],[T.x,1050],
    [294,1136],[312,[[20,1176],[60,1189],[V.y,1237],[137,1256]]],
    [L.x,[[60,1255],[V.y,1292],[Y.y,1295]]],[Y.x,1310],
    [348,[[Z.y,1392],[I.y,1351],[137,1328]]],[Z.x,[[Z.y,1437],[I.y,1392]]],
    [O.x,[[O.y,1462],[Z.y,1447],[I.y,1413]]],[layout.width,[[0,1469],[O.y,1470],[65,1456],[176,1455]]],
  ];
  // At that column, interpolate the north/south distances between ink
  // landmarks. The deck centre lines follow the drawn arch and fallen log.
  const south:Axis=[
    [0,210],[20,[[100,302],[690,304],[800,299],[1136,368],[1462,271]]],
    [U.y,[[100,340],[478,371],[539,405],[578,420],[605,427],[630,429],[655,428],[672,430],[682,424],[690,406],[697,369],[724,353],[746,350],[771,352],[796,367],[908,338],[1136,378],[1462,299]]],
    [N.y,[[100,408],[420,424],[478,444],[509,454],[532,467],[549,472],[580,478],[659,464],[690,446],[802,427],[1050,440],[1190,387],[1255,384],[1392,398],[1437,429]]],
    [M.y,[[100,473],[454,507],[478,503],[505,511],[532,509],[550,507],[566,503],[590,524],[611,544],[648,535],[686,508],[750,464],[785,489],[950,466],[1050,480],[1230,442],[1255,417],[1392,461],[1440,462]]],
    [home.y,[[100,521],[179,515],[454,515],[539,518],[611,572],[785,559],[840,552],[1050,505],[1230,470],[1292,454],[1440,488]]],
    [H.y,[[100,547],[132,546],[270,523],[383,518],[520,549],[611,594],[880,575],[1050,537],[1230,495],[1292,462],[1440,502]]],
    [V.y,[[100,575],[274,532],[383,529],[537,574],[611,616],[660,625],[875,598],[1050,560],[1237,508],[1292,478],[1351,516],[1392,514]]],
    [132,[[100,686],[660,702],[870,628],[945,622],[1000,632],[1050,606],[1255,585],[1310,579],[1460,598]]],
    [Y.y,[[100,751],[650,741],[980,705],[1310,630],[1460,681]]],
    [layout.height,812],
  ];
  return (x:number,y:number)=>{
    const u=between(east,x,v=>typeof v==='number'?v:interpolate(v,y));
    return {x:u,y:between(south,y,v=>typeof v==='number'?v:interpolate(v,u))};
  };
}

// Keep the original transparent edges and lettering. The crossing event
// below uses the game's older 870 x 539 reference frame.
function inkMap(canvas:HTMLCanvasElement,image:HTMLImageElement,crossed:boolean){
  const ctx=canvas.getContext('2d')!;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,0,0);
  ctx.save();
  ctx.lineJoin=ctx.lineCap='round';
  const ink=(d:string,color:string,width:number,fill?:string)=>{
    const path=new Path2D(d);
    if(fill){ctx.fillStyle=fill;ctx.fill(path)}
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke(path);
  };
  // Carry the missing northwest approach from the north loading point
  // into the existing three strokes. All four meet at the same ink node.
  ink('M478 444 Q491 450 504 460 L516 471 532 487','#80683dc9',5.3);
  ink('M477 444 L491 451 M515 470 L526 480','#6c52339a',2.6);
  ink('M503 449 L496 464 M521 467 L512 478','#674931',2.9);
  ctx.scale(canvas.width/870,canvas.height/539);
  ink('M435 200 Q451 218 438 240 L428 267','#80683dbb',2);
  ink('M439 215 l8 -2 M432 244 l7 3','#6b513e',1.6);
  if(crossed){
    // The standing pine becomes a cut stump and a single fallen log.
    ink('M338 248 L347 248 356 266 356 295 347 308 330 308 320 294 327 281 325 274Z','#eed397',1,'#eed397');
    ink('M321 285 L333 297','#80683dbb',2);
    ink('M320 297 L327 292 337 294 351 286 361 287 L403 253 415 248 410 261 354 298 335 302Z','#553e28',2.2,'#97633a');
    ink('M339 296 Q366 287 402 259 M357 290 L382 275 M375 275 l-4 -8 M390 273 l7 1','#efba71',1.9);
    ink('M328 292 Q336 288 339 295 C343 303 333 309 327 302 Q324 297 328 292Z','#543c25',2,'#f4c57a');
    ink('M331 295 Q336 292 336 298 Q334 304 331 299','#945d31',1.5);
  }
  ctx.restore();
}

// Reserve the handwritten labels when placing offset vehicle badges.
const labels=[
  [175,550,78,37],[378,696,86,27],[1116,508,76,45],[1267,399,48,22],
  [1293,469,43,46],[1391,502,38,24],[1438,429,42,42],[1250,626,54,23],
  [532,487,39,31],[746,357,51,14],[684,511,47,33],
].map(([x,y,rx,ry])=>({x,y,rx,ry}));

export function createMapArt(layout:Valley,image:HTMLImageElement){
  const canvas=document.createElement('canvas');
  const markers=trackMarkers(layout,paperProjection(layout),labels);
  let crossed:boolean|undefined,parked:ReturnType<typeof paperMarkers>['vehicles']=[],
    markedLogs:ReturnType<typeof paperMarkers>['logs']=[];
  return {canvas,update(state:MarkerState,pin:Vector4){
    const {player,vehicles,logs}=markers(state);
    pin.set(player.x,player.y,Math.cos(player.heading),Math.sin(player.heading));
    // The pointer moves on the GPU. Upload paper only when the bridge
    // falls, a vehicle moves, or a sketch shifts to clear the pointer.
    const open=passable(layout,'M');
    if(crossed===open&&parked===vehicles&&markedLogs===logs)return false;
    const unchanged=crossed===open&&parked.length===vehicles.length&&vehicles.every((v,i)=>{
      const p=parked[i];
      return p.id===v.id&&p.x===v.x&&p.y===v.y&&p.badge.x===v.badge.x&&p.badge.y===v.badge.y;
    })&&markedLogs.length===logs.length&&logs.every((log,i)=>{
      const previous=markedLogs[i];
      return log.log===previous.log&&log.x===previous.x&&log.y===previous.y;
    });
    crossed=open;parked=vehicles;markedLogs=logs;
    if(unchanged)return false;
    // The image decodes while the cabin is being built. Allocate the
    // full-size drawing surface only once the player unfolds the map.
    if(canvas.width!==image.width||canvas.height!==image.height){
      canvas.width=image.width;canvas.height=image.height;
    }
    inkMap(canvas,image,open);
    const ctx=canvas.getContext('2d')!;
    ctx.save();
    ctx.scale(canvas.width/paperWidth,canvas.height/paperHeight);
    drawLogs(ctx,logs);
    drawVehicles(ctx,vehicles);
    ctx.restore();
    return true;
  }};
}
