import {expressionIds} from '../../packages/gameplay/face-config.ts';
import {buildInBatches} from '../runtime/loading-steps.ts';

// The two original sheets and the placement rules in DoudouFace/model/avatar.gd.
// Each row is a pixel crop, then width and centre Y in units of body height.
type Crop=[x:number,y:number,width:number,height:number,scale:number,centerY:number];
export const eyes:Crop[] = [
  [74,391,205,93,.265,.209], [355,387,237,61,.255,.17458], [682,434,228,48,.249,.209],
  [1089,401,220,157,.231,.209], [1473,421,248,131,.25,.209], [1827,421,165,68,.205,.18167],
  [77,444,190,41,.206,.203], [374,374,258,174,.249,.183],
  [1141,389,282,124,.257,.195]
];
export const mouths:Crop[] = [
  [357,115,87,75,.074,.333], [581,126,122,43,.121,.321], [797,121,217,81,.153,.331],
  [1175,162,73,23,.078,.321], [1415,170,242,64,.155,.321], [1871,181,45,37,.067,.321],
  [123,165,68,23,.084,.321], [481,166,26,18,.045,.321]
];
export const clamp = (v:number,lo:number,hi:number) => Math.max(lo,Math.min(hi,v));
export const smooth = (a:number,b:number,value:number) => {
  const t = Math.min(1,Math.max(0,(value-a)/(b-a)));
  return t*t*(3-2*t);
};
const oval = (x:number,y:number,cx:number,cy:number,rx:number,ry:number) => 1-smooth(.96,1.05,Math.hypot((x-cx)/rx,(y-cy)/ry));

// The source paper is opaque. Preserve eye whites only within the
// outlines from ink.gdshaderinc, so all other gaps show the player's skin.
function band(points:number[]) {
  return (x:number,y:number) => {
    for (let i=3; i<points.length; i+=3) {
      if (x<points[i-3] || x>=points[i]) continue;
      const t = (x-points[i-3])/(points[i]-points[i-3]);
      const top = points[i-2]*(1-t)+points[i+1]*t;
      const bottom = points[i-1]*(1-t)+points[i+2]*t;
      return smooth(-1,1,Math.min(y-top,bottom-y));
    }
    return 0;
  };
}
const left = band([404,482,522, 420,467,538, 444,461,539, 460,467,526, 481,484,503]);
const right = band([529,458,480, 545,438,495, 562,423,506, 576,420,508, 595,439,509, 619,466,493]);
const squint = band([1289,470,481, 1319,452,480, 1365,452,472, 1397,476,484]);
const whites:Partial<Record<number,(x:number,y:number)=>number>> = {
  1:(x,y) => x<176 ? oval(x,y,121,453,42,26)*(1-smooth(466,469,y+(x-121)*.25))
                   : oval(x,y,230,445,45,23)*(1-smooth(454,456,y+(x-232)*.055)),
  4:(x,y) => Math.max(oval(x,y,1141,473,48,57),oval(x,y,1258,481,44,62)),
  5:(x,y) => Math.max(oval(x,y,1536,497,51,31),oval(x,y,1668,486,43,26)),
  8:(x,y) => left(x,y)+right(x,y),
  10:(x,y) => oval(x,y,1175,471,24,10)+squint(x,y)
};

export function makeCanvas(width:number,height:number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function stamp(sheet:HTMLImageElement,part:'eyes'|'mouth',id:number,[sx,sy,w,h]:Crop) {
  const canvas = makeCanvas(w,h);
  const ctx = canvas.getContext('2d',{willReadFrequently:true})!;
  ctx.drawImage(sheet,sx,sy,w,h,0,0,w,h);
  const image = ctx.getImageData(0,0,w,h), pixels = image.data;
  const mask = part==='eyes' ? whites[id] : null;
  for (let i=0; i<pixels.length; i+=4) {
    const x = sx+(i/4)%w+.5, y = sy+Math.floor(i/4/w)+.5;
    const white = mask ? mask(x,y) : 0;
    if (id<=6) {
      const v = pixels[i]/255;
      let ink = 1-smooth(.12,.806,v);
      // Remove the bridge from the eyebrow so a nose can be picked separately.
      if (part==='eyes' && id===2 && x<506) ink *= 1-smooth(430,433,y+.08*(x-499));
      pixels[i] = 255-226*ink;
      pixels[i+1] = 254-232*ink;
      pixels[i+2] = 247-226*ink;
      pixels[i+3] = 255*Math.max(ink,white*smooth(.885,.966,v));
    } else {
      // The second sheet includes tinted ink and a particularly pale small mouth.
      const base = Math.min(pixels[i],pixels[i+1],pixels[i+2]);
      const ink = smooth(.054,part==='mouth' && id===8 ? .40 : .68,1-base/255);
      const alpha = ink+white*(1-ink), t = alpha ? ink/alpha : 0;
      pixels[i] = 255+(1.6*(pixels[i]-base)-228)*t;
      pixels[i+1] = 254+(1.6*(pixels[i+1]-base)-233)*t;
      pixels[i+2] = 250+(1.6*(pixels[i+2]-base)-230)*t;
      pixels[i+3] = 255*alpha;
    }
  }
  ctx.putImageData(image,0,0);
  return canvas;
}

// Rasterize the three signed-distance brush shapes from nose.gdshaderinc once.
const ellipse = (x:number,y:number,w:number,h:number) => (Math.hypot(x/w,y/h)-1)*Math.min(w,h);
const brush = (d:number) => 1-smooth(-.006,.006,d);
function noseStamp(id:number) {
  const canvas = makeCanvas(174,138), ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(canvas.width,canvas.height), pixels = image.data;
  for (let i=0; i<pixels.length; i+=4) {
    const x = ((i/4)%174+.5-87)/138, y = (Math.floor(i/4/174)+.5-69)/138;
    let d, shine = 0;
    if (id===2) {
      const a=x+.284, b=y-.018, c=x-.263, e=y+.017;
      d = Math.min(ellipse(.84*a+.54*b,-.54*a+.84*b,.182,.079),
                   ellipse(.8*c-.6*e,.6*c+.8*e,.223,.096));
    } else if (id===3) {
      const lineY = Math.max(-.37,Math.min(.327,y)), t = (lineY+.37)/.697;
      const lineX = .116*(1-t)**3+.024*t*t;
      const q = x+.137;
      d = Math.min(Math.hypot(x-lineX,y-lineY)-.072+.036*t,
                   ellipse(q,y-.34-.11*q,.211,.081+.14*Math.max(-.211,Math.min(.211,q))));
    } else {
      const v = y-.055*x, top = -v-.23+.46*x*x;
      const side = .74*Math.hypot(x,.135)+.67*v-.296;
      const h = Math.max(.19-Math.abs(top-side),0)/.19;
      d = Math.max(top,side)+.0475*h*h;
      shine = brush(ellipse(x+.194,v+.106,.125,.048));
    }
    pixels[i] = 29+226*shine;
    pixels[i+1] = 22+229*shine;
    pixels[i+2] = 21+214*shine;
    pixels[i+3] = 255*brush(d);
  }
  ctx.putImageData(image,0,0);
  return canvas;
}

export async function prepareStamps(base:HTMLImageElement,extra:HTMLImageElement){
  // The pixel masks and distance fields are independent. A slow device
  // can give the loader a turn between stamps without redrawing a sheet.
  function* prepare(){
    for(const [part,rows] of [['eyes',eyes],['mouth',mouths]] as const){
      for(const [i,row] of rows.entries()){
        stamps[part].push(stamp(i<6 ? base : extra,part,expressionIds[part][i],row));
        yield;
      }
    }
    for(const id of [2,3,4]){
      stamps.nose.push(noseStamp(id));
      yield;
    }
  }
  const stamps:{eyes:HTMLCanvasElement[];mouth:HTMLCanvasElement[];nose:(HTMLCanvasElement|null)[]}={eyes:[],mouth:[],nose:[null]};
  await buildInBatches(prepare());

  return stamps;
}
