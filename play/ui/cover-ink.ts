// Whole lines on the 1625 × 875 handwriting sheet. Keep the writer's spacing,
// irregular baselines and soft shadows together, even on the narrower signs.
declare const __DOUYIN__:boolean;
const lines={
  solo:[867,212,694,208],
  party:[864,432,698,208],
  continue:[868,646,728,198],
  new:[36,218,772,204],
  create:[38,0,766,212],
  join:[882,9,726,201]
};

// Honey-coloured sawn wood, with wavy grain, a knot and short splits at the
// ends. Paint this once per plank so the grain stays fixed when the ink changes.
function surface(row:number){
  const canvas=document.createElement('canvas');
  canvas.width=1320;canvas.height=328;
  const ctx=canvas.getContext('2d')!;
  ctx.scale(4,4);
  const hue=ctx.createLinearGradient(0,0,2,82);
  hue.addColorStop(0,'#c6803b');
  hue.addColorStop(.14,'#ffcc79');
  hue.addColorStop(.3,'#eda853');
  hue.addColorStop(.61,'#f9b55e');
  hue.addColorStop(.78,'#ed9f4c');
  hue.addColorStop(1,'#8e4c1e');
  ctx.fillStyle=hue;ctx.fillRect(0,0,330,82);
  ctx.translate(164,41);ctx.rotate(-.024);
  let seed=294+row*1301;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const knot=row?113:-115;
  for(let i=0;i<108;i++){
    const y=rand()*94-47,w=rand()*3+.25,t=rand()*7;
    ctx.beginPath();
    for(let x=-170;x<=170;x+=3){
      const ripple=1.13*Math.sin(.047*x+t)+.7*Math.sin(.13*x+t);
      const around=Math.exp(-(((x-knot)/17)**2+((y-15)/9)**2));
      ctx.lineTo(x,y+ripple+around*(y-15)*1.6);
    }
    ctx.lineWidth=w;
    ctx.strokeStyle=i%3?'#fff0b20d':'#91400211';
    ctx.stroke();
  }
  for(let i=0;i<3;i++){
    ctx.beginPath();
    ctx.ellipse(knot,15,2+i*3.2,1+i*1.2,-.12,0,Math.PI*2);
    ctx.strokeStyle='#883d193b';ctx.lineWidth=1.3;ctx.stroke();
  }
  for(const side of [-1,1])for(let i=0;i<4;i++){
    const y=-28+16*i+rand()*8,x=side*(130-rand()*40);
    ctx.beginPath();
    ctx.moveTo(side*172,y-4);
    ctx.lineTo(side*130,y-1);
    ctx.lineTo(x,y+rand()*3);
    ctx.lineTo(side*137,y+1);
    ctx.lineTo(side*172,y+4);
    ctx.fillStyle='#8c411d82';ctx.fill();
  }
  return canvas;
}

function drawLine(ctx:CanvasRenderingContext2D,id:keyof typeof lines,width:number){
  const [x,y,w,h]=lines[id];
  const height=width*h/w;
  ctx.globalCompositeOperation='multiply';
  ctx.drawImage(document.querySelector<HTMLImageElement>('.rg-inscriptions')!,x,y,w,h,-width/2,-height/2,width,height);
}

// Keep the heading's accessible name while using the same ink as the bubble.
export function roomInk(heading:HTMLHeadingElement,id:'create'|'join'){
  const canvas=document.createElement('canvas');
  const [x,y,w,h]=lines[id];
  canvas.width=w;
  canvas.height=h;
  canvas.setAttribute('aria-hidden','true');
  const ctx=canvas.getContext('2d')!;
  ctx.drawImage(document.querySelector<HTMLImageElement>('.rg-inscriptions')!,x,y,w,h,0,0,w,h);
  // WebKit composites the rotated title separately from the paper. Use
  // the ink density as alpha so the sheet's white background never shows.
  const image=ctx.getImageData(0,0,w,h),p=image.data;
  for(let i=0;i<p.length;i+=4){
    p[i+3]=(250-p[i+1])*255/(250-36);
    p[i]=60;p[i+1]=36;p[i+2]=23;
  }
  ctx.putImageData(image,0,0);
  heading.setAttribute('aria-label',heading.textContent);
  canvas.textContent=heading.textContent;
  heading.replaceChildren(canvas);
}

export function plankInk(row:number){
  const canvas=surface(row);
  const ctx=canvas.getContext('2d')!;
  ctx.setTransform(1,0,0,1,648,164);
  ctx.rotate(-.024);
  if(row&&typeof __DOUYIN__!=='undefined'&&__DOUYIN__){
    ctx.font='174px DoudouKuaile, sans-serif';
    ctx.fillStyle='#432513';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillText('玩法帮助',0,3,714);
  }else drawLine(ctx,row?'party':'solo',714);
  return canvas;
}

// Draw the outline, coloured rim and inscription together at high resolution.
// The little tail points to the speaker without obscuring its eyes.
export function speechInk(canvas:HTMLCanvasElement,id:keyof typeof lines,row:number){
  canvas.width=1170;
  canvas.height=420;
  const ctx=canvas.getContext('2d')!;
  const shape=new Path2D('M 154 271 Q 100 311 18 304 Q 84 262 88 198 C 81 73 142 36 269 29 Q 609 11 965 26 C 1105 32 1148 85 1144 188 C 1140 319 1080 357 962 358 Q 614 371 307 363 Q 187 363 154 271 Z');
  ctx.lineJoin='round';
  ctx.lineWidth=14;
  ctx.strokeStyle='#371f16';
  for(const y of [23,0]){
    ctx.setTransform(1,0,0,1,0,y);
    ctx.fillStyle=y?(row?'#659edf':'#f47c54'):'#fff6da';
    ctx.fill(shape);
    ctx.stroke(shape);
  }
  ctx.setTransform(1,0,0,1,618,196);
  drawLine(ctx,id,813);
}
