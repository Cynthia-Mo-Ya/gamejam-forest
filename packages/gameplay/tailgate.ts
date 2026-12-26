import type {Point} from '../core/math.ts';
import type {Geography} from '../core/geography.ts';
import {showroom} from './fleet.ts';
import {bridgeApproach,smooth,surface} from './travel.ts';

// GLB hinge in vehicle space (+X forward), panel length and half width.
// The semi's coordinates belong to the trailer, not the tractor.
interface Gate {x:number;length:number;width:number}
interface Deck {
  top:number;front:number;rear?:number;width?:number;
  seatTop?:number;seatFront?:number;rail?:number;lip?:number;hinge?:number;
}
type Chassis=Point & {yaw:number;bend?:number;speed?:number};
export type DisplayBed=ReturnType<typeof showroom>[number] & {
  c:number;v:number;up:number;rise:number;tailgate:number;
};
type GridCache=WeakMap<Geography,Map<number,number>>;
export const gates:Partial<Record<number,Gate>>&Record<4|5|6,Gate>={
  4:{x:-2.83,length:.627,width:.69},
  5:{x:-2.117,length:1.037,width:.87},
  6:{x:-7.872,length:1.416,width:1.25}
};

// Side panniers share the same bed, guard and end-stop centres with the
// render mesh. Keep 65.3 cm between rails for trunks up to 64 cm across.
export const scooterRack={
  x:-.42,side:.56,top:.43,length:1.78,rail:1.52,halfWidth:.354,
  rim:.725,innerRim:.66,stepTop:.68,stop:1.28,stopTop:.65,supports:[-.92,.08],
};
export const scooterRails:number[][]=[];
for(const sign of [-1,1]){
  const {x,side,top,length,rail,halfWidth,rim,innerRim,stop,stopTop,supports}=scooterRack;
  // The planks are close enough to support the smallest log as one bed.
  scooterRails.push([x,top-.03,sign*side,length,.06,.57]);
  for(const k of [-1,1]){
    const lip=k>0?rim:innerRim;
    scooterRails.push([x,(top+lip)/2,sign*(side+k*halfWidth),rail,lip-top,.055]);
    scooterRails.push([x+k*stop,(top+stopTop)/2,sign*side,.06,stopTop-top,.29]);
  }
  for(const a of supports)scooterRails.push([a,.34,sign*.5,.092,.068,.83]);
}

// Loan truck surfaces, in the same +X frame as the rigid-body boxes.
// The open gate's inner face is a small step above the bed.
export const truckDeck={top:.805,front:.795,rail:1.84,lip:.89,hinge:.803};
// In vehicle space: top is the supporting surface, lip the inner face
// of the folded panel. The scooter has a raised pillion but no gate.
type Seat=Required<Pick<Deck,'rear'|'width'|'seatTop'|'seatFront'>>;
type CargoDeck=Required<Pick<Deck,'rail'|'lip'|'hinge'>>;
export const decks:Record<number,Deck>&{3:Deck&Seat}&Record<4|5|6,Deck&CargoDeck>={
  3:{top:.926,front:-.41,rear:-.85,width:.18,seatTop:.812,seatFront:.10},
  4:{top:.536,front:-.173,rail:1.162,lip:.581,hinge:.536},
  5:truckDeck,
  6:{top:1.4715,front:1.443,rail:2.884,lip:1.526,hinge:1.47}
};

export function displayBeds(layout:Geography):Record<number,DisplayBed>{
  if(!layout.buildings_minxy_maxxy?.garage||!layout.nodes?.V)return {};
  const beds:Record<number,DisplayBed>={};
  for(const stand of showroom(layout)){
    if(!decks[stand.id])continue;
    beds[stand.id]={...stand,c:Math.cos(stand.yaw),v:Math.sin(stand.yaw),
      up:1,rise:0,tailgate:0};
  }
  return beds;
}

// Distance to the middle line of the actual loading area. A semi's
// tailgate is almost eight metres behind its origin at the fifth wheel.
export function displayDistance(player:Point,stand:Pick<DisplayBed,"id"|"x"|"y"|"c"|"v">){
  const {id,c,v}=stand,dx=player.x-stand.x,dy=player.y-stand.y;
  const a=dx*c+dy*v,deck=decks[id],gate=gates[id];
  const rear=gate?gate.x-gate.length:deck.rear!;
  return Math.hypot(dy*c-dx*v,Math.max(0,rear-a,a-deck.front));
}

export function truckPitch(layout:Geography,t:Chassis & {ride:number}){
  const {x,y,yaw}=t;
  const rear=t.ride===6?6:1,back=yaw-(t.ride===6?t.bend||0:0);
  const a=truckBase(layout,{x:x+Math.cos(yaw),y:y+Math.sin(yaw)});
  const b=truckBase(layout,{x:x-rear*Math.cos(back),y:y-rear*Math.sin(back)});
  return Math.atan2(a-b,1+rear);
}

function roadHeight(layout:Geography,x:number,y:number){
  return surface(layout,x,y)-.035*(1-bridgeApproach(layout,x,y))*(1-smooth((x-216)/4));
}

// Point sampling changes road segments instantly at an inside bend. At
// speed even a few centimetres launch the load. A quadratic B-spline has
// continuous slope and models the wheel footprint without delaying steering.
// Only sample static ground. The moving tree bridge must stay live.
const mountains:GridCache=new WeakMap(),ramps:GridCache=new WeakMap();
function supportedHeight(layout:Geography,x:number,y:number,spacing:number,tables:GridCache){
  let grid=tables.get(layout);
  if(!grid)tables.set(layout,grid=new Map());
  const u=x/spacing,v=y/spacing,i=Math.round(u),j=Math.round(v);
  const a=u-i,b=v-j;
  let height=0;
  for(let k=-1;k<=1;k++){
    const wx=k===0?.75-a*a:.5*(.5+k*a)**2;
    for(let l=-1;l<=1;l++){
      const key=(i+k)*65536+j+l;
      let h=grid.get(key);
      if(h===undefined){
        h=roadHeight(layout,(i+k)*spacing,(j+l)*spacing);
        grid.set(key,h);
      }
      const wy=l===0?.75-b*b:.5*(.5+l*b)**2;
      height+=h*wx*wy;
    }
  }
  return height;
}

export function truckBase(layout:Geography,{x,y}:Point){
  // The switchbacks use the mesh's half-metre grid. The sharp takeoff on
  // the southern road shares the weight across the length of the chassis.
  if(x>=218)return supportedHeight(layout,x,y,.5,mountains);
  if(x>216){
    const mix=smooth((x-216)/2);
    return roadHeight(layout,x,y)*(1-mix)+supportedHeight(layout,x,y,.5,mountains)*mix;
  }
  if(x>99&&x<123&&y>79&&y<120){
    const blend=smooth((x-99)/4)*(1-smooth((x-120)/3))*smooth((y-79)/8)*(1-smooth((y-114)/6));
    const support=supportedHeight(layout,x,y,1.5,ramps);
    return blend===1?support:support*blend+roadHeight(layout,x,y)*(1-blend);
  }
  return roadHeight(layout,x,y);
}

export function atRear(player:Point & {driving:boolean},vehicle:Chassis,id:number){
  const gate=gates[id];
  if(!gate||player.driving||Math.abs(vehicle.speed||0)>.05)return false;
  const yaw=vehicle.yaw-(id===6?vehicle.bend||0:0);
  const c=Math.cos(yaw),v=Math.sin(yaw),dx=player.x-vehicle.x,dz=player.y-vehicle.y;
  const back=gate.x-dx*c-dz*v,side=dz*c-dx*v;
  // Keep the panel down while someone is in the bed, including a jump
  // back out. Leaving the area or taking the wheel closes it as before.
  if(Math.abs(side)<=gate.width&&back>=gate.x-decks[id].front&&back<=0)return true;
  return back>-.75&&back<3.65&&Math.abs(side)<gate.width+1.25;
}

export function gateStep(progress:number,open:boolean,dt:number){
  return open?Math.min(1,progress+dt/.36):Math.max(0,progress-dt/.32);
}

export function gateAngle(progress:number){
  return Math.PI/2*progress*progress*(3-2*progress);
}
