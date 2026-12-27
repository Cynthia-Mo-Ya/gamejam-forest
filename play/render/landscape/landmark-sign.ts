import * as T from '../../vendor/three.module.min.js';
import {woodAtlas} from '../town/building-atlas.ts';

// One sheet shared by both terminals and all five exterior shop boards.
const paint={
  valley:'#176355', summit:'#963b2d', tools:'#703921', pets:'#297263',
  denim:'#25476c', garage:'#20555a', prize:'#9d2e32'
};
const font='DoudouKuaile, "PingFang SC", "Microsoft YaHei", sans-serif';
type BoardKind=keyof typeof paint;
let material:T.MeshLambertMaterial|undefined,atlas:T.CanvasTexture<HTMLCanvasElement>|null=null;
const labels=new Map<BoardKind,string>();

function gondola(c:CanvasRenderingContext2D,x:number,y:number){
  c.save();c.translate(x,y);c.lineCap='round';
  const rect=(x:number,y:number,w:number,h:number,r:number,color:string)=>{
    c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
  };
  c.strokeStyle='#ffde8e';c.lineWidth=7;
  c.beginPath();c.moveTo(-105,-49);c.lineTo(100,-88);c.moveTo(0,-68);c.lineTo(0,-26);c.stroke();
  rect(-29,-74,58,12,6,'#ffedc7');
  rect(-77,-37,154,122,35,'#341c1a');
  rect(-76,-41,152,117,32,'#ffc566');
  rect(-68,-33,136,100,25,'#eb572a');
  for(const x of [-41,0,41])rect(x-17,-20,34,45,6,'#fff2c7');
  rect(-65,36,130,7,3,'#ffcd66');
  rect(-41,51,82,6,3,'#a3331e');
  c.restore();
}

// Keep the landscape behind the lettering in a single, low-contrast ink.
function landscape(c:CanvasRenderingContext2D,w:number,summit:boolean){
  c.save();c.beginPath();c.rect(42,18,w-84,204);c.clip();
  c.beginPath();c.moveTo(0,240);
  for(let i=0;i<=12;i++)c.lineTo(i*w/12,178-(i%2?0:44)-18*Math.cos(i*4));
  c.lineTo(w,240);c.fillStyle=summit?'#4b151542':'#002d2940';c.fill();
  if(!summit){
    c.fillStyle='#00291e5c';c.beginPath();
    for(let j=0;j<28;j++){
      const x=50+(w-100)*j/27,h=28+34*(.5+.5*Math.sin(j*2.3));
      for(let i=0;i<3;i++){
        const a=h*(.24+i*.085),b=227-i*h*.28;
        c.moveTo(x-a,b);c.lineTo(x,b-h*.63);c.lineTo(x+a,b);
      }
    }
    c.fill();
  }
  c.restore();
}

function printBoard(map:T.CanvasTexture<HTMLCanvasElement>,slot:number,kind:BoardKind,label:string,aspect:number){
  const c=map.image.getContext('2d')!,w=aspect*240,h=240;
  const station=kind==='valley'||kind==='summit';
  c.save();c.translate(slot%2*1024+8,Math.floor(slot/2)*256+8);c.scale(1008/w,1);
  c.fillStyle=paint[kind];c.fillRect(-10,-8,w+20,h+16);
  c.save();c.globalCompositeOperation='multiply';
  for(let j=0;j<2;j++)c.drawImage(woodAtlas().image,12,128*((slot+j)%4)+3,1000,123,0,j*120,w,120);
  c.restore();
  const shade=c.createLinearGradient(0,0,0,h);
  for(const [stop,color] of [[0,'#150d0aab'],[.12,'#170a0321'],[.6,'#fdda860b'],[1,'#210e084f']] as const)
    shade.addColorStop(stop,color);
  c.fillStyle=shade;c.fillRect(0,0,w,h);
  if(station)landscape(c,w,kind==='summit');
  const middle=w/2;
  c.lineJoin='round';c.lineCap='round';
  for(const s of [-1,1]){
    c.save();c.translate(middle,0);c.scale(s,1);
    // A pin stripe that follows the clipped ends of the routing.
    c.strokeStyle='#efbb68';c.lineWidth=4;
    c.beginPath();c.moveTo(-1,12);c.lineTo(middle-53,12);c.lineTo(middle-12,53);
    c.lineTo(middle-12,187);c.lineTo(middle-53,228);c.lineTo(-1,228);c.stroke();
    c.restore();
  }
  if(station)gondola(c,180,124);
  const center=middle+(station?111:0),room=w-(station?420:224);
  // Space the actual ink bounds. The handwritten 到 and 站 nearly touch
  // at the font's nominal advance, especially after painting the bevel.
  c.font='181px '+font;c.textAlign='left';c.textBaseline='alphabetic';
  const glyphs=Array.from(label,ch=>({ch,m:c.measureText(ch)}));
  const gap=glyphs.length<5?20:14;
  const width=glyphs.reduce((sum,{m})=>sum+m.actualBoundingBoxLeft+m.actualBoundingBoxRight+gap,-gap);
  const m=c.measureText(label),y=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
  c.translate(center,116);c.scale(Math.min(1.1,room/width),1);
  const ivory=c.createLinearGradient(0,-86,0,86);
  ivory.addColorStop(0,'#fffadf');ivory.addColorStop(1,'#ffe7aa');
  for(const [lift,ink,border] of [[11,'#2d1914',9],[6,'#ce823d',5],[0,ivory,2]] as const){
    c.fillStyle=c.strokeStyle=ink;c.lineWidth=border;
    let x=-width/2;
    for(const {ch,m} of glyphs){
      x+=m.actualBoundingBoxLeft;
      c.strokeText(ch,x,y+lift);c.fillText(ch,x,y+lift);
      x+=m.actualBoundingBoxRight+gap;
    }
  }
  c.restore();
  map.needsUpdate=true;
}

function finish(slot:number,kind:BoardKind,label:string,aspect:number){
  if(!material){
    if(typeof document!=='undefined'){
      const canvas=document.createElement('canvas');
      canvas.width=2048;canvas.height=1024;
      const c=canvas.getContext('2d')!;
      c.fillStyle='white';c.fillRect(1024,768,1024,256);
      atlas=new T.CanvasTexture(canvas);
      atlas.colorSpace=T.SRGBColorSpace;atlas.anisotropy=4;
    }
    material=new T.MeshLambertMaterial({map:atlas,vertexColors:true});
  }
  if(atlas&&labels.get(kind)!==label){
    printBoard(atlas,slot,kind,label,aspect);
    labels.set(kind,label);
  }
  return material;
}

// Solid, stepped profiles, recessed painted panel and two proud brass studs.
// Facing local +Z. The rear mounting surface is .10 heights behind the origin.
export function nameboard(kind:BoardKind,label:string,width:number,height:number){
  const slot=Object.keys(paint).indexOf(kind);
  const positions:number[]=[],colors:number[]=[],uv:number[]=[],indices:number[]=[];
  const color=new T.Color();
  // Compensate for the pet shop's north-facing eave.
  const light=kind==='pets'?2.39:1;
  function vertex([x,y,z]:number[],ink:number,face=false){
    positions.push(x,y,z);color.set(ink).multiplyScalar(light);colors.push(color.r,color.g,color.b);
    if(face)uv.push((slot%2*1024+512+1008*x/(width-height*.14))/2048,
      1-(Math.floor(slot/2)*256+128-240*y/(height*.86))/1024);
    else uv.push(.75,.125);
  }
  function profile(shape:(r:number,z:number)=>number[][],steps:number[][],face=false){
    let prev;
    for(const [layer,[r,z,ink]] of steps.entries()){
      const next=shape(r,z);
      if(prev)for(let i=0;i<prev.length;i++){
        const j=(i+1)%prev.length,b=positions.length/3;
        for(const p of [prev[i],prev[j],next[j],next[i]])vertex(p,ink);
        indices.push(b,b+1,b+2,b,b+2,b+3);
      }
      const b=positions.length/3;
      if(layer===0||layer===steps.length-1){
        const tint=layer===0?0x542918:face?0xffffff:0xffda7a;
        for(const p of next)vertex(p,tint,layer>0&&face);
        for(let i=2;i<next.length;i++){
          if(layer===0)indices.push(b,b+i,b+i-1);
          else indices.push(b,b+i-1,b+i);
        }
      }
      prev=next;
    }
  }
  profile((r,z)=>{
    const x=width/2-height*r,y=height*(.5-r),c=height*(.19-.63*r),d=height*z;
    return [[-x+c,-y],[x-c,-y],[x,-y+c],[x,y-c],[x-c,y],[-x+c,y],[-x,y-c],[-x,-y+c]].map(([u,v])=>[u,v,d]);
  },[[.026,-.1],[0,-.075,0x753a1c],[0,.041,0x8d4a29],[.024,.069,0xcb8142],
    [.039,.072,0xffc063],[.048,.083,0xffdf91],[.059,.082,0xffbd51],[.07,.052,0x552912]],true);
  for(const side of [-1,1])profile((r,z)=>Array.from({length:8},(_,j)=>{
    const a=j*Math.PI/4;
    return [side*(width*.5-.23*height)+r*height*Math.cos(a),r*height*Math.sin(a),height*z];
  }),[[.068,.051],[.056,.062,0x351c15],[.051,.088,0xcb7429],[.037,.101,0xffb446]]);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);geo.computeVertexNormals();
  const board=new T.Mesh(geo,finish(slot,kind,label,(width/height-.14)/.86));
  board.name='Nameboard_'+kind;board.userData.label=label;board.castShadow=true;
  return board;
}
