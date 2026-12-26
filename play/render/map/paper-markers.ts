import type {Point} from '../../../packages/core/math.ts';
import type {GameState} from '../../../packages/simulation/state.ts';
import type {Valley} from '../../data/valley.ts';
import {board} from '../../../packages/gameplay/fleet.ts';

export type MarkerState=Pick<GameState,'x'|'y'|'yaw'|'riderYaw'|'skateboard'|'skating'|'truck'|'driving'|'drops'>;
export type Extent=Pick<Valley,'width'|'height'>;
export type Project=(x:number,y:number)=>Point;
export type Label=Point&{rx:number;ry:number};
type Pen=CanvasRenderingContext2D;
type Vehicle=Point&{id:number;badge:Point};
interface Sketch {body:string;marks:string;paint:string;glass?:string;wheels:number[]}

const paper='#ffecbc',ink='#482f24',blue='#17498a',navy='#152942';
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const d=Math.SQRT1_2;
const directions=[[0,-1],[d,-d],[-d,-d],[1,0],[-1,0],[d,d],[-d,d],[0,1]];
const side=(a:Point,b:Point,p:Point)=>(p.y-a.y)*(b.x-a.x)-(p.x-a.x)*(b.y-a.y);
function visibleLog(log:MarkerState['drops'][number]){
  return !log.carrierId&&Number.isFinite(log.x)&&Number.isFinite(log.y);
}
function crosses(a:Point,b:Point,c:Point,d:Point){
  return side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0;
}

// The arrow is the sole marker for the current ride. Only parked vehicles
// need a sketch and a leader pointing back to their exact parking spot.
export function paperMarkers(layout:Extent,s:MarkerState,project:Project,labels:Label[]=[]){
  const yaw=s.riderYaw??s.yaw;
  // The original north arrow is fixed. Keep compass directions true even
  // where the hand-drawn road is exaggerated or bends around a label.
  const player=project(s.x,s.y);
  const anchors:(Point&{id:number})[]=[],vehicles:Vehicle[]=[];
  if(s.skateboard&&!s.skating)anchors.push({...project(s.skateboard.x,s.skateboard.y),id:board.id});
  if(s.truck&&!s.driving)anchors.push({...project(s.truck.x,s.truck.y),id:s.truck.ride});
  // A log leaves this list while it is on a shoulder or a vehicle. Keep every
  // loose log on the paper so a throw into brush, water or a ravine has a
  // reliable way back. Server rooms retain a carrierId until the holder drops
  // it, which avoids drawing the same log beneath a teammate.
  const logs=(s.drops??[]).filter(visibleLog)
    // A failed collision recovery can briefly leave a body outside the playable
    // rectangle. Keep its pin on the paper's nearest edge until physics brings
    // it back, instead of making the recovery cue disappear with the body.
    .map(log=>({...project(Math.max(0,Math.min(layout.width,log.x)),Math.max(0,Math.min(layout.height,log.y))),log}));

  const nw=project(0,0),se=project(layout.width,layout.height);
  for(const pin of anchors){
    let best=Infinity,position:Point|undefined;
    for(const length of [65,96,135,175,212])for(const [dx,dy] of directions){
      const badge={x:pin.x+dx*length,y:pin.y+dy*length};
      if(badge.x<nw.x||badge.x>se.x||badge.y<nw.y||badge.y>se.y)continue;
      // Prefer short leaders, then keep the drawings clear of the arrow,
      // other pins and one another, even when all three share one stop.
      let cost=length;
      if(distance(badge,player)<94)cost+=1000;
      if(labels.some(p=>Math.abs(badge.x-p.x)<p.rx+44&&Math.abs(badge.y-p.y)<p.ry+44))cost+=160;
      for(const other of anchors)if(other!==pin&&distance(badge,other)<52)cost+=1000;
      for(const other of vehicles){
        if(distance(badge,other.badge)<86)cost+=1000;
        if(crosses(pin,badge,other,other.badge))cost+=200;
      }
      if(cost<best){best=cost;position=badge}
    }
    vehicles.push({...pin,badge:position??{x:pin.x,y:pin.y}});
  }
  return {player:{...player,heading:yaw},vehicles,logs};
}

// A turn changes only the arrow uniform. Capture map coordinates, since the
// simulation updates the same player, board, truck and log objects in place.
export function trackMarkers(layout:Extent,project:Project,labels:Label[]=[]){
  let x:number,y:number,bx:number|undefined,by:number|undefined;
  let tx:number|undefined,ty:number|undefined,ride:number|undefined;
  let result:ReturnType<typeof paperMarkers>|undefined;
  const positions:number[]=[];
  function sameLogs(state:MarkerState,previous:ReturnType<typeof paperMarkers>){
    let i=0;
    for(const log of state.drops??[]){
      if(!visibleLog(log))continue;
      if(previous.logs[i]?.log!==log||positions[i*2]!==log.x||positions[i*2+1]!==log.y)return false;
      i++;
    }
    return i===previous.logs.length;
  }
  return (state:MarkerState)=>{
    const board=state.skating?null:state.skateboard,truck=state.driving?null:state.truck;
    if(result&&x===state.x&&y===state.y&&bx===board?.x&&by===board?.y&&
       tx===truck?.x&&ty===truck?.y&&ride===truck?.ride&&sameLogs(state,result)){
      result.player.heading=state.riderYaw??state.yaw;
      return result;
    }
    result=paperMarkers(layout,state,project,labels);
    x=state.x;y=state.y;bx=board?.x;by=board?.y;tx=truck?.x;ty=truck?.y;ride=truck?.ride;
    positions.length=result.logs.length*2;
    for(let i=0;i<result.logs.length;i++){
      const {log}=result.logs[i];
      positions[i*2]=log.x;positions[i*2+1]=log.y;
    }
    return result;
  };
}

// Opaque wax under loose, slightly overrun pen strokes. Use fixed paths
// rather than fresh jitter so the same ink stays put when the map reopens.
function pen(ctx:Pen,d:string,color:string,width:number,fill?:string){
  const path=new Path2D(d);
  if(fill){ctx.fillStyle=fill;ctx.fill(path)}
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke(path);
}
export function pointerArt(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d')!;
  ctx.lineCap=ctx.lineJoin='round';
  ctx.translate(canvas.width/2,canvas.height/2);
  const outline='M-23 -24 Q8 -13 37 0 Q5 11 -26 24 L-14 0 Q-17 -9 -23 -24 Z';
  pen(ctx,outline,paper,10,paper);
  pen(ctx,outline,navy,4,'#4687cb');
  pen(ctx,'M-18 17 L25 0 -9 4 11 -4 -13 -3 -6 -9 -15 -14',blue,5.5);
  pen(ctx,'M-27 -26 L9 -11 35 0 M-23 26 Q-17 16 -13 3 M8 10 L35 1',navy,2.5);
  pen(ctx,'M-14 -16 L6 -8 M-13 -11 L-5 -8','#c7eeff',2.6);
  pen(ctx,'M-4 0 Q-3 -6 2 -4 Q6 -2 4 2 Q1 6 -3 4Z',paper,2,paper);
  return canvas;
}

// The board, scooter, cargo trike, truck and tractor-trailer have different
// outlines. Their wheels and cabs use the same brown ink as the garage.
const sketches:Record<number,Sketch>={
  1:{
    body:'M-35 -12 Q-30 -7 -22 -7 L23 -8 Q31 -9 36 -14 Q35 0 24 2 L-24 3 Q-34 2 -35 -12Z',
    marks:'M-28 -5 Q-11 0 31 -5 M-27 4 L22 2 M-21 2 L-20 9 M18 1 L20 8',
    paint:'M-21 -3 L22 -4',wheels:[-20,20],
  },
  3:{
    body:'M-32 4 Q-29 -9 -17 -9 L-9 -6 -6 4 9 3 15 -18 Q24 -16 22 -3 L15 10 -14 10Z',
    marks:'M-27 -11 Q-17 -13 -8 -11 M18 -15 L14 -23 4 -22 M22 -5 L26 9 M17 -16 L25 -16',
    paint:'M-24 -3 L-14 -4 M13 4 L18 -8',wheels:[-21,25],
  },
  4:{
    body:'M-35 -18 L-6 -19 -3 3 10 4 16 -15 22 -13 17 9 -33 8Z',
    marks:'M-34 -3 L-7 -5 M-34 -13 L-4 -15 M17 -12 L13 -22 5 -22 M21 -9 L27 9',
    paint:'M-29 -8 L-10 -10 M-30 2 L-11 1',wheels:[-25,-10,26],
  },
  5:{
    body:'M-34 -13 Q-19 -11 1 -14 L2 0 7 -1 6 -21 21 -22 31 -10 33 9 -33 10Z',
    marks:'M-34 -2 L1 -3 M6 -3 L7 8 M-28 -14 L-29 -6 M-3 -14 L-3 -6 M29 2 L33 2',
    paint:'M-29 3 L0 2 M13 3 L26 2',glass:'M12 -16 L20 -17 26 -8 12 -7 Z',wheels:[-21,21],
  },
  6:{
    body:'M-38 -18 L5 -20 6 3 12 3 13 -14 27 -15 35 -6 37 9 -38 8Z',
    marks:'M-39 2 L4 0 M11 2 L12 9 M-28 -13 L-29 -3 M-22 -14 L-23 -4',
    paint:'M-15 -11 L0 -13 M-16 -5 L0 -7 M20 3 L32 2',glass:'M18 -10 L26 -10 30 -4 18 -3 Z',wheels:[-28,-13,5,27],
  },
};
function vehicle(ctx:Pen,{badge,id}:Vehicle){
  ctx.save();ctx.translate(badge.x,badge.y);ctx.rotate(id===board.id?-.27:-.09);
  const {body,marks,paint,glass,wheels}=sketches[id];
  const wheel='M-7 0 C-7 -10 7 -10 7 -1 C9 8 -5 11 -7 1Z';
  const tyres=(color:string,width:number,fill:string)=>{
    for(const x of wheels){
      ctx.save();ctx.translate(x,12);
      pen(ctx,wheel,color,width,fill);
      if(color===ink)pen(ctx,'M-2 0 L1 1',ink,3.5);
      ctx.restore();
    }
  };
  pen(ctx,body,paper,10,paper);tyres(paper,10,paper);
  pen(ctx,body,ink,4.2,'#ffbc45');
  pen(ctx,paint,'#db5b1c',5.4);
  pen(ctx,marks,ink,3.3);
  if(glass)pen(ctx,glass,ink,2.7,'#c8e7de');
  tyres(ink,4,paper);
  pen(ctx,'M-37 26 L-11 24 M-4 26 L26 23','#603d2a',2.8);
  ctx.restore();
}

export function drawVehicles(ctx:Pen,vehicles:Vehicle[]){
  ctx.save();ctx.lineCap=ctx.lineJoin='round';
  for(const {x,y,badge} of vehicles){
    const dx=badge.x-x,dy=badge.y-y;
    ctx.save();ctx.translate(x,y);
    const stem='M0 0 Q'+(dx*.46+dy*.09)+' '+(dy*.46-dx*.09)+' '+dx+' '+dy;
    pen(ctx,stem,paper,7);pen(ctx,stem,ink,3.7);
    const dot='M-7 -1 Q-6 -9 2 -7 Q10 -5 7 3 Q4 10 -5 6 Q-9 3 -7 -1Z';
    pen(ctx,dot,paper,10,paper);pen(ctx,dot,ink,3.8,'#f27d22');
    ctx.restore();
  }
  for(const pin of vehicles)vehicle(ctx,pin);
  ctx.restore();
}

// These small end-grain circles sit on the actual map position. Unlike the
// vehicle sketches they do not need a leader because a pile can span several
// metres and should still read as several recoverable logs.
export function drawLogs(ctx:Pen,logs:Point[]){
  ctx.save();ctx.lineCap=ctx.lineJoin='round';
  for(const {x,y} of logs){
    ctx.save();ctx.translate(x,y);
    pen(ctx,'M-9 0 Q-7 -9 1 -9 Q9 -7 9 1 Q7 9 -1 9 Q-9 7 -9 0Z',paper,7,paper);
    pen(ctx,'M-9 0 Q-7 -9 1 -9 Q9 -7 9 1 Q7 9 -1 9 Q-9 7 -9 0Z',ink,3.2,'#bc7139');
    pen(ctx,'M-4 -1 Q-3 -5 1 -5 Q5 -3 4 1 Q3 5 -1 5 Q-5 3 -4 -1Z','#f4c57a',2.2);
    ctx.restore();
  }
  ctx.restore();
}
