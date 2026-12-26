import {onSessionEnd} from '../runtime/session.ts';
import {expressionIds} from '../../packages/gameplay/face-config.ts';
import {buildInBatches} from '../runtime/loading-steps.ts';

// The two original sheets and the placement rules in DoudouFace/model/avatar.gd.
// Each row is a pixel crop, then width and centre Y in units of body height.
const eyes = [
  [74,391,205,93,.265,.209], [355,387,237,61,.255,.17458], [682,434,228,48,.249,.209],
  [1089,401,220,157,.231,.209], [1473,421,248,131,.25,.209], [1827,421,165,68,.205,.18167],
  [77,444,190,41,.206,.203], [374,374,258,174,.249,.183],
  [1141,389,282,124,.257,.195]
];
const mouths = [
  [357,115,87,75,.074,.333], [581,126,122,43,.121,.321], [797,121,217,81,.153,.331],
  [1175,162,73,23,.078,.321], [1415,170,242,64,.155,.321], [1871,181,45,37,.067,.321],
  [123,165,68,23,.084,.321], [481,166,26,18,.045,.321]
];
const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
const smooth = (a,b,value) => {
  const t = Math.min(1,Math.max(0,(value-a)/(b-a)));
  return t*t*(3-2*t);
};
const oval = (x,y,cx,cy,rx,ry) => 1-smooth(.96,1.05,Math.hypot((x-cx)/rx,(y-cy)/ry));

// The source paper is opaque. Preserve eye whites only within the
// outlines from ink.gdshaderinc, so all other gaps show the player's skin.
function band(points) {
  return (x,y) => {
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
const whites = {
  1:(x,y) => x<176 ? oval(x,y,121,453,42,26)*(1-smooth(466,469,y+(x-121)*.25))
                   : oval(x,y,230,445,45,23)*(1-smooth(454,456,y+(x-232)*.055)),
  4:(x,y) => Math.max(oval(x,y,1141,473,48,57),oval(x,y,1258,481,44,62)),
  5:(x,y) => Math.max(oval(x,y,1536,497,51,31),oval(x,y,1668,486,43,26)),
  8:(x,y) => left(x,y)+right(x,y),
  10:(x,y) => oval(x,y,1175,471,24,10)+squint(x,y)
};

function makeCanvas(width,height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function stamp(sheet,part,id,[sx,sy,w,h]) {
  const canvas = makeCanvas(w,h);
  const ctx = canvas.getContext('2d',{willReadFrequently:true});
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
const ellipse = (x,y,w,h) => (Math.hypot(x/w,y/h)-1)*Math.min(w,h);
const brush = d => 1-smooth(-.006,.006,d);
function noseStamp(id) {
  const canvas = makeCanvas(174,138), ctx = canvas.getContext('2d');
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

function loadSheet(url) {
  return new Promise((resolve,reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('表情屋图集加载失败'));
    image.src = url;
  });
}

// The JPEG has a continuous ink outline. Only the white paper connected to
// its outer corner is background. The LCDs and highlights stay opaque.
export function maskCasePaper(rgba,width) {
  const queue=new Uint32Array(rgba.length/4);
  let next=0,end=0;
  function visit(i) {
    if(rgba[i+3]!==255)return;
    const light=(rgba[i]+2*rgba[i+1]+rgba[i+2])/4;
    if(light>=190){
      rgba[i+3]=0;
      queue[end++]=i;
    }else if(light>58){
      // Remove the white matte from antialiased ink on the outside edge.
      const a=(255-light)/(255-55);
      for(let j=i;j<i+3;j++)rgba[j]=255-(255-rgba[j])/a;
      rgba[i+3]=255*a;
    }
  }
  const stride=width*4;
  visit(0);
  while(next<end){
    const i=queue[next++],column=i%stride;
    if(column)visit(i-4);
    if(column+4<stride)visit(i+4);
    if(i>=stride)visit(i-stride);
    if(i+stride<rgba.length)visit(i+stride);
  }
}

// The sketch also has white paper trapped *inside* the ink, notably along
// the lid, hinge and feet. Extend the case colours into those narrow gaps.
// Coordinates refer to the 1527 x 1079 drawing, before any display scaling.
export function toneCaseRim(rgba,width) {
  const stride=4*width,height=rgba.length/stride;
  const shell=[224,221,153],shadow=[174,168,99],ink=[50,48,51];
  function fill(i,tint) {
    if(!rgba[i+3])return;
    const r=rgba[i],g=rgba[i+1],b=rgba[i+2];
    const lo=Math.min(r,g,b),chroma=Math.max(r,g,b)-lo;
    // Only neutral paper, including its transition into the dark strokes.
    // Warm yellow brush highlights already have their own colour.
    const amount=smooth(54,126,lo)*(1-smooth(40,60,chroma));
    for(let c=0;c<3;c++)rgba[i+c]-=Math.max(0,rgba[i+c]-tint[c])*amount;
  }
  function edge(i,step,length,tint) {
    while(length&&rgba[i+3]===0){i+=step;length--}
    for(let n=0;n<Math.min(length,34);n++,i+=step)fill(i,tint);
  }
  for(let x=0;x<width;x++){
    edge(4*x,stride,height,shell);
    edge((height-1)*stride+4*x,-stride,height,ink);
  }
  for(let y=0;y<height;y++){
    const row=y*stride,tint=y>=1039?ink:y>=990?shadow:shell;
    edge(row,4,width,tint);
    edge(row+stride-4,-4,width,tint);
    if(y>=517&&y<=559)for(let x=0;x<width;x++)fill(row+4*x,shadow);
  }
}

function caseTexture(image) {
  const {width,height}=image;
  const canvas=makeCanvas(width,height),ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0);
  const pixels=ctx.getImageData(0,0,width,height);
  maskCasePaper(pixels.data,width);
  toneCaseRim(pixels.data,width);
  ctx.putImageData(pixels,0,0);
  return canvas;
}

export async function loadFaceArt(assets) {
  // Canvas lettering is stamped once, so load the original typeface first.
  // In a single-file game the font is already available as bytes. Avoid
  // passing its full base64 data URL through the CSS parser and loader.
  const source=typeof assets.font==='string'?`url("${assets.font}")`:assets.font;
  const font = new FontFace('DoudouKuaile',source);
  document.fonts.add(font);
  onSessionEnd(()=>document.fonts.delete(font));
  const [base,extra,caseImage,coinImage] = await Promise.all([
    loadSheet(assets.expressions),loadSheet(assets.extra),loadSheet(assets.handheld),loadSheet(assets.coin),font.load()
  ]);
  // The pixel masks and distance fields are independent. A slow device
  // can give the loader a turn between stamps without redrawing a sheet.
  function* prepare(){
    for(const [part,rows] of [['eyes',eyes],['mouth',mouths]]){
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
  const stamps={eyes:[],mouth:[],nose:[null]};
  await buildInBatches(prepare());

  function option(part,id) {
    return stamps[part][part==='nose' ? id-1 : expressionIds[part].indexOf(id)];
  }

  function drawFace(canvas,config,blink=0) {
    // Bind-space projection covers x = [-.32,.32], y = [0,.64] from the crown.
    if (canvas.width!==512 || canvas.height!==512) canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0,0,512,512);
    const [dx,dy,s] = config.face;
    function place(img,[px,py,ps],x,y,width,closedY) {
      // The playable rig wears jeans. Fit the original face above the highest
      // belt (30% from the crown) even when changing clothes after creation.
      // Keep drag offsets in thousandths of body height on both screens.
      const scale = .76*s, w = width*scale*ps, h = w*img.height/img.width;
      const cx = x*scale+(dx+px*s)/1000;
      const cy = .175+(y-.254)*scale+(dy+py*s)/1000;
      const left = clamp(cx-w/2,-.175,.175-w);
      const top = clamp(cy-h/2,.035,.295-h);
      if(blink){
        // Fold each custom feature towards its own resting line, including
        // faces whose eyes or mouth have been dragged away from the centre.
        const centre=800*(top+h/2)*(1-blink)+closedY*blink;
        const height=800*h*(1-blink);
        ctx.globalAlpha=1-blink*blink;
        ctx.drawImage(img,256+800*left*(1-blink/3),centre-height/2,800*w*(1-blink/3),height);
        ctx.globalAlpha=1;
      }else ctx.drawImage(img,256+800*left,800*top,800*w,800*h);
    }
    const e = expressionIds.eyes.indexOf(config.eyes), m = expressionIds.mouth.indexOf(config.mouth), n = config.nose-1;
    place(stamps.eyes[e],config.upper,0,eyes[e][5],eyes[e][4],108);
    if (n) {
      let x = 0, y = [0,.273,.247,.270][n], height = [0,.063,.088,.061][n];
      if (n===2 && e===1) { x=.017; y=.242; height=.123; }
      else if (n===1 && e===5) { x=.006; y=.262; }
      else if (e===3) {
        x=-.003;
        if (n!==2) { y=.274; height*=.93; }
      }
      place(stamps.nose[n],config.nose_transform,x,y,height*58/46,143);
    }
    place(stamps.mouth[m],config.lower,0,mouths[m][5],mouths[m][4],176);
  }
  return {drawFace,stamp:option,base,extra,caseImage:caseTexture(caseImage),coinImage,eyes,mouths};
}
