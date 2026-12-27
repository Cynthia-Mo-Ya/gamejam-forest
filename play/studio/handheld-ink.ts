type Point=[number,number];
type Fill=string|CanvasGradient;
export type Pen=CanvasRenderingContext2D;
export const ink='#312b26',soft='#80786a',red='#f36748',gold='#ffcb4a',paper='#fffdf5';
export const navy='#233e47',aqua='#68b3ac',white='#ffffff';
export function canvas(width:number,height:number){
  const el=document.createElement('canvas');
  el.width=width;el.height=height;
  return el;
}

export function text(c:Pen,word:string,x:number,y:number,size:number,color=ink,outline=.4){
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
export function block(c:Pen,x:number,y:number,w:number,h:number,k:number,color:Fill){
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
export function rgb(color:string){
  return [1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
}
export function cap(c:Pen,w:number,h:number,fill:string,rim:string,k:number,edge:number){
  const x=-w/2,y=-h/2;
  const color=rgb(fill);
  const shade=(factor:number,bias:number)=>'rgb('+color.map(v=>Math.round(v*factor+bias)).join(',')+')';
  block(c,x,y+k,w,h,k,rim);
  block(c,x,y,w,h,k,rim);
  const iw=w-2*edge,ih=h-2*edge;
  block(c,x+edge,y+edge,iw,ih,k*.88,shade(.83,0));
  block(c,x+edge,y+edge,iw,ih-k,k*.88,fill);
  c.fillStyle=shade(.44,.56*255);
  c.fillRect(x+edge+k*1.8,y+edge,iw-k*3.6,k*.73);
}

export const check=['......##','.....###','....###.','##.###..','#####...','.###....','..#.....'];
export const arrow=['....##','...###','..###.','.###..','###...','.###..','..###.','...###','....##'];
export const dice=['.#########.','##.......##','#.##...##.#','#.##...##.#','#.........#','#....#....#','#.........#','#.##...##.#','#.##...##.#','##.......##','.#########.'];
export const lens=['..#####.....','.##...##....','##.....##...','#...#...#...','#.#####.#...','#...#...#...','##.....##...','.##...###...','..#####.##..','.........##.','..........##','...........#'];
export const minus=lens.map((row,i)=>i===3||i===5?'#.......#...':row);
export function pixels(c:Pen,rows:string[],x:number,y:number,k:number,color:string){
  c.beginPath();
  const left=x-rows[0].length*k/2,top=y-rows.length*k/2;
  for(let j=0;j<rows.length;j++)for(let i=0;i<rows[j].length;i++){
    if(rows[j][i]==='#')c.rect(left+i*k,top+j*k,k,k);
  }
  c.fillStyle=color;c.fill();
}
export function path(c:Pen,points:Point[],color:string,width:number){
  c.beginPath();c.moveTo(...points[0]);
  for(let i=1;i<points.length;i++)c.lineTo(...points[i]);
  c.strokeStyle=color;c.lineCap='round';c.lineJoin='round';c.lineWidth=width;c.stroke();
}
export function arc(c:Pen,x:number,y:number,r:number,color:Fill,width=0,start=0,end=2*Math.PI){
  c.beginPath();c.arc(x,y,r,start,end);
  if(width){c.strokeStyle=color;c.lineWidth=width;c.stroke()}
  else{c.fillStyle=color;c.fill()}
}
export function fillShape(c:Pen,points:Point[],color:string){
  c.beginPath();c.moveTo(...points[0]);
  for(let i=1;i<points.length;i++)c.lineTo(...points[i]);
  c.closePath();c.fillStyle=color;c.fill();
}
export function icon(c:Pen,name:string,x:number,y:number,scale:number,color=navy){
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
      const points:Point[]=[];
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
