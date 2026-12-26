// Logical pixels from DoudouFace/studio.gd. A single set of rectangles drives
// both the artwork and the hit targets on the two perspective displays.
import {bounds,expressionIds,skinColor,skins} from '../../packages/gameplay/face-config.js';
import {colorHex,inset} from './skin-palette.js';

const ink='#312b26',soft='#80786a',red='#f36748',gold='#ffcb4a',paper='#fffdf5';
const navy='#233e47',aqua='#68b3ac',white='#ffffff';
const labels={
  eyes:['斜眼','冷静','豆豆眼','瞪大眼','紧张','无辜','点点眼','翻白眼','眯眼笑'],
  nose:['无鼻','双鼻孔','长鼻','小狗鼻'],
  mouth:['嘟嘴','抿嘴','吐舌','微张','坏笑','小月牙','浅笑','小撇嘴'],
  skin:['红','橙红','橙','橙黄','黄','黄绿','绿','蓝绿','蓝','蓝紫','紫','紫红'],
};
const mouthFit=[40,50,58,43,61,34,45,27];
const sliderNames=['左右','上下','大小'];

function canvas(width,height){
  const el=document.createElement('canvas');
  el.width=width;el.height=height;
  return el;
}

function text(c,word,x,y,size,color=ink,outline=.4){
  c.font=size+'px DoudouKuaile';
  c.textAlign='center';
  // Kuaile.ttf has ascent 880, descent 120, and 1000 units per em.
  const baseline=y+.38*size;
  c.fillStyle=color;
  c.fillText(word,x,baseline);
  if(outline){
    c.save();
    c.lineJoin='round';
    // Canvas strokes expand on both sides. The illuminated marquee needs
    // thinner strokes before the LED shader applies its contrast boost.
    if(outline<0)c.globalCompositeOperation='destination-out';
    c.lineWidth=Math.abs(outline);
    c.strokeStyle=color;
    c.strokeText(word,x,baseline);
    c.restore();
  }
}

// Stepped bevels, icons and bitmap glyphs from ui/sketch.gd and ui/card.gd.
function block(c,x,y,w,h,k,color){
  c.beginPath();
  c.moveTo(x+2*k,y);
  c.lineTo(x+w-2*k,y);c.lineTo(x+w-2*k,y+k);
  c.lineTo(x+w-k,y+k);c.lineTo(x+w-k,y+2*k);
  c.lineTo(x+w,y+2*k);c.lineTo(x+w,y+h-2*k);
  c.lineTo(x+w-k,y+h-2*k);c.lineTo(x+w-k,y+h-k);
  c.lineTo(x+w-2*k,y+h-k);c.lineTo(x+w-2*k,y+h);
  c.lineTo(x+2*k,y+h);c.lineTo(x+2*k,y+h-k);
  c.lineTo(x+k,y+h-k);c.lineTo(x+k,y+h-2*k);
  c.lineTo(x,y+h-2*k);c.lineTo(x,y+2*k);
  c.lineTo(x+k,y+2*k);c.lineTo(x+k,y+k);
  c.lineTo(x+2*k,y+k);c.closePath();
  c.fillStyle=color;c.fill();
}
function rgb(color){
  return [1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
}
function cap(c,w,h,fill,rim,k,edge){
  const x=-w/2,y=-h/2;
  const color=rgb(fill);
  const shade=(factor,bias)=>'rgb('+color.map(v=>Math.round(v*factor+bias)).join(',')+')';
  block(c,x,y+k,w,h,k,rim);
  block(c,x,y,w,h,k,rim);
  const iw=w-2*edge,ih=h-2*edge;
  block(c,x+edge,y+edge,iw,ih,k*.88,shade(.83,0));
  block(c,x+edge,y+edge,iw,ih-k,k*.88,fill);
  c.fillStyle=shade(.44,.56*255);
  c.fillRect(x+edge+k*1.8,y+edge,iw-k*3.6,k*.73);
}

const check=['......##','.....###','....###.','##.###..','#####...','.###....','..#.....'];
const arrow=['....##','...###','..###.','.###..','###...','.###..','..###.','...###','....##'];
const dice=['.#########.','##.......##','#.##...##.#','#.##...##.#','#.........#','#....#....#','#.........#','#.##...##.#','#.##...##.#','##.......##','.#########.'];
const lens=['..#####.....','.##...##....','##.....##...','#...#...#...','#.#####.#...','#...#...#...','##.....##...','.##...###...','..#####.##..','.........##.','..........##','...........#'];
const minus=lens.map((row,i)=>i===3||i===5?'#.......#...':row);
function pixels(c,rows,x,y,k,color){
  c.beginPath();
  const left=x-rows[0].length*k/2,top=y-rows.length*k/2;
  for(let j=0;j<rows.length;j++)for(let i=0;i<rows[j].length;i++){
    if(rows[j][i]==='#')c.rect(left+i*k,top+j*k,k,k);
  }
  c.fillStyle=color;c.fill();
}
function path(c,points,color,width){
  c.beginPath();c.moveTo(...points[0]);
  for(let i=1;i<points.length;i++)c.lineTo(...points[i]);
  c.strokeStyle=color;c.lineCap='round';c.lineJoin='round';c.lineWidth=width;c.stroke();
}
function arc(c,x,y,r,color,width=0,start=0,end=2*Math.PI){
  c.beginPath();c.arc(x,y,r,start,end);
  if(width){c.strokeStyle=color;c.lineWidth=width;c.stroke()}
  else{c.fillStyle=color;c.fill()}
}
function fillShape(c,points,color){
  c.beginPath();c.moveTo(...points[0]);
  for(let i=1;i<points.length;i++)c.lineTo(...points[i]);
  c.closePath();c.fillStyle=color;c.fill();
}
function icon(c,name,x,y,scale,color=navy){
  c.save();c.translate(x,y);c.scale(scale,scale);
  switch(name){
    case 'eyes':
      for(const sign of [-1,1]){
        c.save();c.translate(sign*8,0);c.rotate(.09);c.scale(.72,1);
        arc(c,0,0,11,white);arc(c,0,0,11,color,3);arc(c,3,1,5,color);c.restore();
      }
      break;
    case 'nose':
      path(c,[[-2,-13],[-4,-6],[-9,1],[-9,4],[-5,6],[1,6],[3,9]],color,3.2);
      path(c,[[7,5],[10,3],[10,0]],color,3);
      break;
    case 'mouth':
      fillShape(c,[[-15,-6],[0,-4],[15,-6],[11,3],[5,10],[-4,10],[-12,2]],red);
      arc(c,0,-5,15,color,3,0,Math.PI);
      path(c,[[-16,-6],[-7,-4],[7,-4],[16,-6]],color,3);
      arc(c,0,11,8,color,2,3.6,5.83);
      break;
    case 'none':
      arc(c,0,0,12,color,2.7);path(c,[[-8,8],[8,-8]],color,2.7);
      break;
    case 'palette': {
      const points=[];
      for(let i=0;i<52;i++){
        const a=i*Math.PI/26,r=1-.51*Math.exp(-Math.pow((a-.46)/.42,2));
        points.push([16*Math.cos(a)*r,14*Math.sin(a)*r]);
      }
      fillShape(c,points,'#ffe4b5');c.strokeStyle=color;c.lineWidth=2.6;c.stroke();
      arc(c,1,5,2.25,color);arc(c,-9,2,3.1,red);
      arc(c,-5,-6,3.1,'#53aa83');arc(c,5,-6,3.1,'#4885cf');
      break;
    }
    case 'undo':
      arc(c,0,0,13,color,3.3,-1.42,3.95);
      path(c,[[-11,-18],[-10,-8],[-1,-8]],color,3.2);
      break;
    case 'check':
      path(c,[[-10,0],[-3,7],[11,-8]],color,4);
      break;
  }
  c.restore();
}

function option(c,w,h,hot,chosen,stamp){
  const active=hot||chosen;
  cap(c,w,h,chosen?'#ffdc68':hot?'#fff7c1':'#f9fff4',active?navy:'#568c87',6,active?5:3.6);
  if(chosen){
    const x=w/2-9,y=6-h/2;
    block(c,x-15,y-15,30,30,3,navy);
    pixels(c,check,x,y,2.8,white);
  }
  if(stamp)c.drawImage(stamp.image,-stamp.w/2,-stamp.h/2,stamp.w,stamp.h);
  else icon(c,'none',0,0,1.44,chosen?navy:soft);
}
function swatch(c,color,hot,chosen){
  const r=chosen||hot?26:24;
  if(chosen){
    block(c,-r-6,-r-6,2*r+12,2*r+12,7,navy);
    block(c,-r-2,-r-2,2*r+4,2*r+4,6,white);
  }
  cap(c,r*2,r*2,color,chosen?white:navy,5,3);
  if(chosen){
    const [r,g,b]=rgb(color);
    pixels(c,check,0,0,3.5,.2126*r+.7152*g+.0722*b>.56*255?ink:white);
  }
}
function paletteButton(c,hot,{face}){
  const custom=typeof face.skin==='string';
  cap(c,69,63,custom?face.skin:hot?gold:paper,navy,6,4);
  icon(c,'palette',-1,-3,1.34);
  if(custom){
    block(c,10,-38,30,30,3,navy);
    pixels(c,check,25,-23,2.8,white);
  }
}
function colorWheel(c,hot,{palette,face},{w}){
  const {h,s}=palette,r=w/2-inset,angle=h*Math.PI/180;
  arc(c,0,5,r+12,navy);
  arc(c,0,0,r+12,navy);
  arc(c,0,0,r+6,hot?gold:paper);
  const hue=c.createConicGradient(0,0,0);
  for(let i=0;i<=6;i++)hue.addColorStop(i/6,colorHex({h:i*60,s:1,v:1}));
  arc(c,0,0,r,hue);
  const saturation=c.createRadialGradient(0,0,0,0,0,r);
  saturation.addColorStop(0,white);
  saturation.addColorStop(1,'#ffffff00');
  arc(c,0,0,r,saturation);
  c.translate(r*s*Math.cos(angle),r*s*Math.sin(angle));
  arc(c,0,0,24,navy);arc(c,0,0,19,white);
  arc(c,0,0,13,navy);arc(c,0,0,10,skinColor(face));
}
function brightness(c,hot,{palette,face},{h}){
  const r=h/2-inset,shade=c.createLinearGradient(0,-r,0,r);
  shade.addColorStop(0,colorHex({...palette,v:1}));
  shade.addColorStop(1,'#000000');
  block(c,-43,-r-11,86,2*r+26,8,navy);
  block(c,-38,-r-6,76,2*r+12,6,paper);
  block(c,-32,-r,64,2*r,4,shade);
  c.translate(0,r*(1-2*palette.v));
  block(c,-60,-20,120,40,6,navy);
  block(c,-55,-15,110,30,4,hot?gold:paper);
  block(c,-35,-9,70,18,3,navy);
  c.fillStyle=skinColor(face);c.fillRect(-31,-5,62,10);
}
function colorPreview(c,{palette,face}){
  c.save();
  c.translate(699,101);cap(c,92,82,skinColor(palette),navy,10,5);
  c.translate(92,0);
  path(c,[[-21,0],[21,0]],navy,8);
  path(c,[[5,-15],[21,0],[5,15]],navy,8);
  c.translate(92,0);cap(c,92,82,skinColor(face),navy,10,5);
  c.restore();
  text(c,skinColor(face).toUpperCase(),791,193,40,navy);
}
function slider(c,w,hot,face,part,axis){
  const scale=axis===2;
  const value=Math.round(face[part][axis]*(scale?100:1));
  const max=Math.round(bounds[part][axis]*(scale?100:1)),min=scale?70:-max;
  const left=12-w/2,length=w-24,x=left+length*(value-min)/(max-min);
  c.fillStyle=navy;c.fillRect(left,-7,length,14);
  c.fillStyle=aqua;c.fillRect(left,-4,length,8);
  c.fillStyle=gold;c.fillRect(left,-4,x-left,8);
  c.save();c.translate(x,0);
  cap(c,36,36,hot?gold:paper,navy,4,3);
  c.restore();
  text(c,String(value)+(scale?'%':''),w/2+83,0,32);
}
function shellButton(c,id,hot,pressed,editing){
  const large=id==='tweak'||id==='confirm';
  if(hot){
    c.save();
    if(large){
      c.rotate(-.03);
      fillShape(c,[[-61,-31],[36,-31],[59,31],[-34,31]],'#ffc44399');
    }else{
      c.rotate(-.35);c.scale(1,.86);arc(c,0,0,20,'#ffc443aa');
    }
    c.restore();
  }
  if(pressed)c.translate(1,3);
  if(large){
    c.transform(1,-.035,.4,.94,0,0);
    text(c,id==='confirm'?'确认':editing?'返回':'微调',-.5,.8,32,ink,.55);
  }else{
    const [dx,dy]={'key-left':[-1,0],'key-right':[1,0],'key-up':[0,-1],'key-down':[0,1]}[id];
    c.transform(1,0,.36,.88,0,0);
    path(c,[[-7*dx-9*dy,-7*dy+9*dx],[7*dx,7*dy],[-7*dx+9*dy,-7*dy-9*dx]],ink,4.5);
  }
}

function decorations(top,bottom,state){
  if(state.notice){
    block(top,49,449,184,63,8,gold);
    text(top,state.notice,141,481,31);
  }else if(state.saved){
    block(top,49,449,184,63,8,navy);
    pixels(top,check,82,481,3,gold);
    text(top,'已保存',155,481,32,white);
  }
  if(state.palette){
    colorPreview(bottom,state);
    return;
  }
  if(state.editing){
    sliderNames.forEach((name,i)=>text(bottom,name,119,163+80*i,34,navy));
  }else{
    ['eyes','nose','mouth'].forEach((name,i)=>icon(bottom,name,75,89+121*i,1.68));
  }
  bottom.save();bottom.setLineDash([11,11]);
  path(bottom,state.editing?[[60,371],[931,371]]:[[53,395],[949,395]],aqua,3);
  bottom.restore();
}

export function visibleControl({mode},state){
  if(mode==='view')return !state.editing;
  return mode==='both'||mode===(state.palette?'palette':state.editing?'edit':'pick');
}

export function createHandheldArt(art){
  const top=canvas(1000,570),bottom=canvas(1000,510),keys=canvas(1527,1079),marquee=canvas(286,38);
  const contexts={top:top.getContext('2d'),bottom:bottom.getContext('2d'),keys:keys.getContext('2d')};
  text(marquee.getContext('2d'),'请选择进入豆豆谷的形象',143,18,25,white,-.45);
  const controls=[],draw=[];
  function add(layer,mode,id,label,x,y,w,h,paint){
    controls.push({layer,mode,id,label,x,y,w,h});
    draw.push(paint);
  }
  ['left','right'].forEach((id,i)=>{
    add('top','view',id,i?'右转':'左转',72+762*i,237,94,94,(c,hot)=>{
      cap(c,84,84,hot?gold:'#f4fff3',navy,9,5);
      if(i)c.scale(-1,1);
      pixels(c,arrow,0,0,5.1,navy);
    });
  });
  add('top','pick','dice','随机五官和肤色',59,41,100,100,(c,hot)=>{
    if(hot)block(c,-40,-40,80,80,8,'#ffea9b');
    pixels(c,dice,0,0,5.4,navy);
  });
  add('top','view','zoom','看近点',841,41,100,100,(c,hot,state)=>{
    if(hot)block(c,-40,-40,80,80,8,'#ffea9b');
    pixels(c,state.zoom?minus:lens,0,0,5.2,navy);
  });
  ['eyes','nose','mouth'].forEach((part,row)=>{
    const names=labels[part],step=834/names.length,gap=part==='nose'?19:11;
    names.forEach((label,slot)=>{
      const id=part==='nose'?slot+1:expressionIds[part][slot];
      const image=art.stamp(part,id);
      let stamp;
      if(image){
        const fit=part==='mouth'?[mouthFit[slot],54]:part==='eyes'?[63,69]:[78,62];
        const zoom=Math.min(fit[0]/image.width,fit[1]/image.height);
        stamp={image,w:image.width*zoom,h:image.height*zoom};
      }
      add('bottom','pick',part+'-'+id,label,120.5+step*slot+gap/2,42+121*row,step-gap,94,
        (c,hot,state,button)=>option(c,button.w,button.h,hot,state.face[part]===id,stamp));
    });
  });
  add('bottom','pick','palette','自定义肤色',24,396,96,100,paletteButton);
  skins.forEach((color,i)=>{
    add('bottom','pick','skin-'+(i+1),'肤色 '+labels.skin[i]+'色',120+69.5*i,407,69.5,78,
      (c,hot,state)=>swatch(c,color,hot,state.face.skin===i+1));
  });
  add('bottom','palette','wheel','色盘，左右调色相，上下调饱和度',42,43,420,420,colorWheel);
  add('bottom','palette','brightness','亮度',470,43,150,420,brightness);
  for(const [id,label,y] of [['color-cancel','取消',230],['color-apply','选好了',348]]){
    const apply=id==='color-apply';
    add('bottom','palette',id,label,638,y,306,116,(c,hot)=>{
      cap(c,298,94,apply?(hot?'#ffdb62':gold):(hot?'#fff3cd':paper),navy,9,5);
      icon(c,apply?'check':'undo',apply?-71:-54,0,apply?1.55:1.16);
      text(c,label,24,0,40,navy,apply?1.3:.4);
    });
  }
  const tabs=[['face','整张脸',''],['upper','眉眼','eyes'],['nose_transform','鼻子','nose'],['lower','嘴巴','mouth']];
  tabs.forEach(([part,label,symbol],i)=>{
    add('bottom','edit','tab-'+part,label,68+219*i,37,199,67,(c,hot,state)=>{
      cap(c,199,67,state.part===part?gold:hot?'#ffefcf':paper,navy,7,3.6);
      if(symbol)icon(c,symbol,0,0,1.51);
      else text(c,label,0,0,32,navy);
    });
  });
  sliderNames.forEach((name,i)=>{
    add('bottom','edit','slider-'+i,name,203,133+80*i,580,60,(c,hot,state)=>{
      slider(c,580,hot,state.face,state.part,i);
    });
  });
  for(const [id,label,glyph,x,w] of [['reset','重置本项','undo',62,257],['reset-all','全部重置','',345,257],['done','调好了','check',628,306]]){
    const primary=id==='done',size=primary?34:31;
    add('bottom','edit',id,label,x,394,w,69,(c,hot)=>{
      const fill=primary?(hot?'#ffdb62':gold):(hot?'#fff3cd':paper);
      cap(c,w,69,fill,navy,7,3.6);
      if(glyph){
        c.font=size+'px DoudouKuaile';
        icon(c,glyph,-.5*c.measureText(label).width-9,0,primary?1.13:.91);
      }
      text(c,label,glyph?18:0,0,size,navy,primary?1.3:.4);
    });
  }
  for(const [id,label,x,y] of [
    ['key-left','左转',1195,668],['key-right','右转',1342,666],
    ['key-up','看近点',1261,596],['key-down','看全身',1293,736],
    ['tweak','调整位置 (F2)',1268,849],['confirm','保存造型',1397,846]
  ]){
    const [w,h]=id.startsWith('key-')?[67,66]:[116,81];
    add('keys','both',id,label,x-w/2,y-h/2,w,h,(c,hot,state)=>shellButton(c,id,hot,state.pressed===id,state.editing||state.palette));
  }

  function paint(state){
    for(const c of Object.values(contexts))c.clearRect(0,0,c.canvas.width,c.canvas.height);
    decorations(contexts.top,contexts.bottom,state);
    controls.forEach((btn,i)=>{
      const {id,layer,x,y,w,h}=btn;
      if(!visibleControl(btn,state))return;
      const c=contexts[layer],hot=state.hover===id;
      c.save();
      c.translate(x+w/2,y+h/2);
      const scale=state.scales?.[id]??1;
      if(layer!=='keys'&&!id.startsWith('slider-')&&id!=='wheel'&&id!=='brightness')c.scale(scale,scale);
      if(state.focus===id&&!hot){
        if(id==='wheel')arc(c,0,0,w/2-2,red,4);
        else{
          c.strokeStyle=red;c.lineWidth=2;
          c.strokeRect(-w/2-5,-h/2-5,w+10,h+10);
        }
      }
      draw[i](c,hot,state,btn);
      c.restore();
    });
  }
  return {top,bottom,keys,marquee,controls,paint};
}
