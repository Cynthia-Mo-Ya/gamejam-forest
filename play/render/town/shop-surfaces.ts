import type {Patch} from './building-atlas.ts';
import type {Batch,Facade} from './building-batch.ts';

// The unused bottom strip of the existing carpentry sheet. White for tinting
// in the mesh, with a gutter around each face for the mip chain.
export const shakes:Patch[]=[[10,784,490,61],[10,854,490,61],[10,924,490,61]];
export const sheet:Patch=[528,785,211,214];
export function shopTiles(c:CanvasRenderingContext2D,rand:()=>number){
  const fill=(color:string|CanvasGradient,...args:Patch)=>{c.fillStyle=color;c.fillRect(...args)};
  c.save();
  for(const [x,y,w,h] of shakes){
    fill('#685244',x-5,y-4,w+10,h+9);
    for(let i=0;i<8;i++){
      const u=x+i*w/8,span=w/8,drop=rand()*4;
      const f=Math.floor(194+rand()*59);
      fill('rgb('+[f,f-7,f-14]+')',u+1,y-3,span-3,h+3-drop);
      for(let j=0;j<57;j++){
        fill(j%3?'#5124092d':'#fffbdf6d',u+2+rand()*(span-5),y-4+rand()*48,.6+rand()*2,rand()*22);
      }
      fill('#ffffe4b8',u+2,y+h-5-drop,span-5,2);
      fill('#29180791',u+span*.5,y+h-15,2,2);
    }
    const shade=c.createLinearGradient(0,y,0,y+h);
    shade.addColorStop(0,'#2913008c');shade.addColorStop(.45,'#54230213');shade.addColorStop(1,'#ffd09807');
    fill(shade,x-4,y-3,w+8,h+6);
  }
  const [x,y,w,h]=sheet;
  const tin=c.createLinearGradient(x,0,x+w,0);
  for(const [k,v] of [[0,'#91887e'],[.05,'#dad1c6'],[.2,'#fff'],[.74,'#ebe8e4'],[1,'#b7a393']] as const)tin.addColorStop(k,v);
  fill(tin,x-6,y-6,w+12,h+12);
  for(let j=0;j<270;j++){
    const u=x+w*rand(),v=y+h*rand();
    fill(j%3?'#582d161c':'#ffffff8f',u,v,rand()*7,.2+rand()*1.5);
    if(j<50)fill('#6e3b1e33',u,v,Math.min(26*rand(),w+x-u),.85);
  }
  for(let i=0;i<5;i++){
    const v=y+i*h/4;
    fill('#685c4d88',x-4,v-5,w+8,6);fill('#fff',x-4,v,w+8,3);
    for(const u of [x+10,x+w-10])fill('#553925',u,v-1,1.55,2);
  }
  c.restore();
}

// Each row has a physical lip and a shadowed undercut. Quads carry whole
// courses across the roof; individual shakes don't require separate meshes.
export function roofSkin(b:Batch,end:Facade,run:number,eave:number,rise:number,width:number,tint:number,shingled:boolean,center=0){
  const pitch=Math.atan2(rise,run),len=Math.hypot(run,rise);
  const rows=Math.ceil(len/.425),strips=Math.ceil(width/(shingled?3.1:2.65));
  const step=width/strips;
  for(const s of [-1,1]){
    const pos=(t:number,d:number,h:number)=>end.point(s*run*t,eave+rise*(1-t)+h,d+center);
    if(shingled){
      for(let i=0;i<rows;i++){
        const a=i/rows,z=(i+1)/rows;
        for(let j=0;j<strips;j++){
          const l=j*step-width/2,r=l+step;
          b.quad([pos(z,l,.214),pos(z,r,.214),pos(a,r,.159),pos(a,l,.159)],tint,shakes[(i+2*j)%3],.83+.31*b.r());
        }
        b.quad([pos(z,-width/2,.145),pos(z,width/2,.145),pos(z,width/2,.214),pos(z,-width/2,.214)],tint,undefined,.47);
      }
    }else{
      const h=.14/Math.cos(pitch);
      for(let i=0;i<strips;i++){
        const l=i*step-width/2,r=l+step;
        b.quad([pos(0,l,h),pos(1,l,h),pos(1,r,h),pos(0,r,h)],tint,sheet,.9+.17*b.r());
        for(let j=0;j<4;j++){
          const d=l+j*step*.25;
          b.quad([pos(0,d-.027,h),pos(1,d-.027,h),pos(1,d,h+.055),pos(0,d,h+.055)],tint,undefined,.86);
          b.quad([pos(0,d,h+.055),pos(1,d,h+.055),pos(1,d+.027,h),pos(0,d+.027,h)],tint,undefined,1.39);
        }
      }
    }
    // Fascia along the eaves and individual end-grain rafter tails.
    if(!center){
      end.box(s*run,eave-.025,0,.235,.35,width+.086,0x763e22,b.wood());
      end.box(s*run,eave+.105,0,.297,.072,width+.115,0xe9bc7f,b.wood());
    }
    for(let i=0;i<strips*3;i++){
      const v=(i+.5)*step/3-width/2;
      end.box(s*(run-.22),eave-.188,v+center,.604,.185,.154,0x9e5830,b.wood(),-s*pitch);
    }
  }
}

// Convex carvings on the upper facades. The side wall and bevel share each
// silhouette, including the slight ellipticity of a paw pad.
export function relief(b:Batch,face:Facade,u:number,y:number,d:number,w:number,h:number,depth:number,col:number,steps=16){
  const p=(i:number,r:number,z:number)=>face.point(u+r*w*Math.cos(Math.PI*2*i/steps),y+r*h*Math.sin(Math.PI*2*i/steps),d+z);
  const bevel=Math.min(depth*.48,Math.min(w,h)*.16);
  for(let j=0;j<steps;j++){
    b.quad([p(j,1,0),p(j+1,1,0),p(j+1,1,depth-bevel),p(j,1,depth-bevel)],col,undefined,.55);
    b.quad([p(j,1,depth-bevel),p(j+1,1,depth-bevel),p(j+1,.91,depth),p(j,.91,depth)],col,undefined,1.2*face.fill);
    if(!(j%2))b.quad([p(0,0,depth),p(j,.91,depth),p(j+1,.91,depth),p(j+2,.91,depth)],col,undefined,face.fill);
  }
}

// Louvres catch light at different angles. Keep them inside the original
// shutter and sill footprints rather than closing the window openings.
export function shutter(b:Batch,front:Facade,u:number,tint:number){
  front.box(u,2.05,.223,.395,1.482,.052,tint,b.wood(),0,.58);
  for(const s of [-1,1]){
    front.box(u+s*.172,2.05,.253,.047,1.482,.047,tint,b.wood(),0,1.22);
    front.box(u,2.05+s*.689,.254,.372,.089,.044,tint,b.wood(),0,1.18);
    front.panel(u,2.05+s*.603,.278,.344,.063,0x35261d);
    front.panel(u+s*.115,2.05+s*.603,.28,.028,.028,0xffbb4e);
  }
  for(let j=0;j<9;j++){
    const y=1.478+j*.124;
    b.quad([front.point(u-.15,y,.271),front.point(u+.15,y,.271),
      front.point(u+.15,y+.107,.244),front.point(u-.15,y+.107,.244)],tint,b.wood(),1.16+.23*b.r());
  }
}

export function flowerBox(b:Batch,f:Facade,u:number,tint:number,petals:number){
  f.box(u,.474,.475,1.354,.333,.405,0x985330,b.wood());
  f.box(u,.619,.54,1.339,.084,.49,tint,b.wood());
  f.top(u,.664,.529,1.215,.334,0x44291b);
  f.panel(u,.366,.684,1.347,.051,0x5e301c,b.wood());
  for(const s of [-1,1]){
    const x=u+s*.432;
    f.box(x,.457,.689,.086,.314,.044,0x3e3028);
    for(const y of [.373,.544])f.panel(x,y,.714,.036,.036,0xffba53);
  }
  for(let j=0;j<11;j++){
    const x=u+(j-5)*.106,y=.84+.139*b.r(),v=.414+b.r()*.202;
    const lean=.1*b.r()-.05;
    for(const s of [-1,1]){
      const p=(a:number,h:number,d:number)=>f.point(x+lean+s*a,h,v+d);
      b.quad([p(0,.66,.012),p(.102,.756,.059),p(.127,y-.042,0),p(.019,.789,-.018)],
        [0x61873f,0x3d7137,0x86a844][(j+s+1)%3]);
    }
    if(j%2===0)continue;
    f.panel(x,y/2+.329,v,.026,y-.65,0x598039);
    const p=(r:number,a:number,d:number)=>f.point(x+r*Math.sin(a),y+r*Math.cos(a),v+d);
    for(let i=0;i<5;i++){
      const a=(i+j*.4)*Math.PI*.4;
      b.quad([p(.013,a,.033),p(.066,a-.56,.021),p(.088,a,.015),p(.067,a+.56,.022)],
        j%4===1?petals:0xffefb7,undefined,1.32);
    }
    f.box(x,y,v+.042,.068,.066,.026,0xffac26,undefined,.66,1.16);
  }
}
