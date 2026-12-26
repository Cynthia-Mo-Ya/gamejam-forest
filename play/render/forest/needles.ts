import {effects} from '../../gpu/effects.ts';
import * as T from '../../vendor/three.module.min.js';
import {broadMap} from './broadleaf.ts';

// Small, offline cutout maps. Draw once at load, then let the GPU build mipmaps.
type Stroke=(x:number,y:number,dx:number,dy:number,width:number,tone:number)=>void;
type Painter=(ctx:CanvasRenderingContext2D,rand:()=>number,stroke:Stroke,gray:(level:number)=>string)=>void;
export function paint(size:number,draw:Painter) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const gray = (level:number) => `rgb(${level},${level},${level})`;
  let seed = 29;
  const rand = () => ((seed = Math.imul(seed,1664525) + 1013904223 >>> 0) / 4294967296);
  function stroke(x:number,y:number,dx:number,dy:number,width:number,tone:number) {
    const d = width / Math.hypot(dx,dy), wx = dy*d, wy = -dx*d;
    ctx.beginPath(); ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x+dx*.45+wx,y+dy*.45+wy,x+dx,y+dy);
    ctx.quadraticCurveTo(x+dx*.5-wx,y+dy*.5-wy,x,y);
    ctx.fillStyle=gray(tone); ctx.fill();
  }
  draw(ctx,rand,stroke,gray);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

// A branch painted from the central rib outward. Each side spray has a few
// different blunt ends, with negative space between the groups at its fringe.
function pineMap() {
  return paint(768,(ctx,rand,stroke,gray)=>{
    ctx.translate(384,763);ctx.scale(1.5,-1.5);
    function dab(x:number,y:number,dx:number,dy:number,w:number,value:number) {
      const l=Math.hypot(dx,dy), ax=w*dy/l, ay=-w*dx/l;
      ctx.beginPath();ctx.moveTo(x,y);
      ctx.quadraticCurveTo(x+.54*dx-ax,y+.54*dy-ay,x+dx-ax*.27,y+dy-ay*.27);
      ctx.lineTo(x+dx+ax*.18,y+dy+ay*.18);
      ctx.quadraticCurveTo(x+.51*dx+ax,y+.51*dy+ay,x,y);
      ctx.fillStyle=gray(value);ctx.fill();
    }
    stroke(0,-24,0,526,22,126);
    for(const sign of [-1,1])for(let i=0;i<8;i++) {
      const t=i/8,base=t*388+rand()*26;
      const x=sign*(182-62*t-42*t*t)*(.79+rand()*.28);
      const dy=Math.min(465-base,60+rand()*65);
      const v=182+30*rand()+t*23;
      dab(0,base,x,dy,56-24*t,v-10);
      for(let j=0;j<9;j++){
        const u=j/9;
        const bend=x*(.29+.29*rand());
        const h=dy*(.55+.55*rand());
        const sx=x*u*.79,sy=base+dy*.65*u;
        const tone=v+rand()*35-6;
        dab(sx,sy,bend,h,17+rand()*13,tone);
        dab(sx+sign*8,sy+9,bend*.75,h*.86,7+rand()*13,tone-9);
        if(rand()<.58)dab(sx*.97,sy,bend*.77,h*.89,8,tone+17);
      }
      dab(x*.5,base+dy*.47,x*.72,dy*.3,10+rand()*11,v+20);
      dab(x*.7,base+dy*.63,x*.52,dy*.62,17,v);
    }
    for(let i=0;i<9;i++){
      const x=(i-4)*9;
      dab(x*.4,335+rand()*35,x,140-Math.abs(x)*1.05,13+rand()*12,210+43*rand());
    }
  });
}

const barkMaps=new Map<boolean,T.CanvasTexture>();
export function barkTexture(birch=false) {
  if(barkMaps.has(birch)) return barkMaps.get(birch)!;
  const map = paint(512,(ctx,rand,stroke,gray)=>{
    ctx.fillStyle=gray(birch?246:213); ctx.fillRect(0,0,512,512);
    if(!birch) {
      // Overlapping, bevelled scales with a dark split down one edge. The
      // staggered joints and changing flake width break up the grain.
      for(let i=0;i<13;i++) {
        let y=-rand()*112;
        const x=i*512/13;
        while(y<512) {
          const h=95+rand()*136,w=34+rand()*14, v=185+rand()*49;
          const bend=(rand()-.5)*13;
          for(const px of [x,x-512]) for(const py of [y,y-512]) {
            if(px < -38 || py < -165) continue;
            ctx.save(); ctx.translate(px,py);
            ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(w*.8,-5);
            ctx.lineTo(w+bend,h*.38); ctx.lineTo(w*.8,h*.86);
            ctx.lineTo(w*.22,h); ctx.lineTo(-3,h*.84); ctx.lineTo(bend-2,h*.44);
            ctx.closePath(); ctx.fillStyle=gray(v);ctx.fill();
            stroke(-1,0,bend-1,h*.54,7,v-44);
            stroke(3,2,bend-1,h*.52,8,v+17);
            stroke(bend-1,h*.4,-bend,h*.46,7,v-47);
            ctx.restore();
          }
          y+=h*.97;
        }
      }
    }
    // Duplicate marks over the wrap boundaries to avoid a vertical seam.
    for(let i=0;i<72;i++) {
      const x=rand()*512,y=rand()*512;
      const w=rand()**3;
      const dx=birch ? 3+w*75 : (rand()-.5)*19,dy=birch ? rand()*6-3 : 15+w*188;
      const size=birch ? 3+w*rand()*17 : 5+rand()*w*11;
      const tone=birch ? (rand()<.21 ? 50+rand()*63:177+rand()*65) : 147+rand()*88;
      for(const a of [x,x>256?x-512:x+512]) for(const b of [y,y>256?y-512:y+512]) {
        if(a < -100 || a > 550 || b < -215 || b > 533) continue;
        stroke(a,b,dx,dy,size,tone);
      }
    }
    // The first visible half metre maps to canvas rows 335–432, including
    // the low cut left on a harvested birch.
    if(birch) for(let i=0;i<7;i++) {
      const x=i*72+3,y=363+(i*33)%58;
      stroke(x,y,51+rand()*18,4,8+rand()*8,82);
      stroke(x+15,y-8,32,-2,4,115);
    }
    for(let i=0;i<(birch?6:3);i++) {
      const x=40+(i%3)*151+rand()*85, y=birch && i>=4 ? 357+(i-4)*44 : 60+i*400/(birch?6:3)+rand()*25;
      const size=12+rand()*10;
      ctx.save(); ctx.translate(x,y); ctx.rotate(rand()*.4-.2);
      if(birch) {
        stroke(-size*3,0,size*6,-3,size*.97,85);
        stroke(-size*2,5,size*4,-4,size*.56,124);
      }
      for(const [scale,tone] of [[1.17,234],[1,132],[.78,205],[.52,105]]) {
        ctx.beginPath();ctx.ellipse(0,0,size*scale,size*scale*(birch?.64:1.54),0,0,Math.PI*2);
        ctx.fillStyle=gray(tone); ctx.fill();
      }
      stroke(0,2,6,size*2.5,6,120);
      ctx.restore();
    }
  });
  if(map) map.wrapS = map.wrapT = T.RepeatWrapping;
  if(map) barkMaps.set(birch,map);
  return map;
}

export function treeMaterials() {
  function leafMaterial(map:T.Texture|null):T.MeshLambertMaterial {
    const mat = new T.MeshLambertMaterial({map, vertexColors:true, side:T.DoubleSide, alphaTest:.36});
    // Both sides of a spray share its outward canopy normal, including the
    // underside seen from the forest floor. Inner needles are darkened in geometry.
    if(effects)return effects.leaves(mat);
    mat.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
        T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
    };
    return mat;
  }
  const wood = (birch:boolean) => new T.MeshLambertMaterial({map:barkTexture(birch),vertexColors:true});
  const leaves={pine:leafMaterial(pineMap()),
    birch:leafMaterial(broadMap('birch',paint)),maple:leafMaterial(broadMap('maple',paint)),oak:leafMaterial(broadMap('oak',paint))};
  return {leaves,birch:wood(true),wood:wood(false)};
}
