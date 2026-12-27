import {random as sequence} from './random.ts';
type Pen=CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D;
import {factory,wages,job,cash,terms} from './recruit-lettering.ts';

export const posterWidth=1206,posterHeight=1737;
const forest='#304521',paper='#eab650',cream='#f6d58a';
const tau=Math.PI*2;

function coins(c:Pen){
  c.strokeStyle=forest;c.lineWidth=16;
  for(const x of [299,384]){
    c.beginPath();c.arc(x,380,60,0,tau);c.stroke();
    c.save();c.translate(x,380);c.beginPath();c.moveTo(-35,-35);
    for(let i=0;i<4;i++){
      c.quadraticCurveTo(0,-15,35,-35);
      c.rotate(Math.PI/2);
    }
    c.closePath();c.stroke();c.restore();
  }
}

function shoes(c:Pen){
  c.save();c.lineCap='round';c.lineJoin='round';
  function line(d:string,width=2,fill:string|null=null,color=forest){
    const p=new Path2D(d);
    if(fill){c.fillStyle=fill;c.fill(p)}
    c.lineWidth=width;c.strokeStyle=color;c.stroke(p);
    return p;
  }
  const sole=line('M890 1208L1006 1127Q1028 1159 1074 1200C1144 1266 1162 1332 1116 1384C1074 1432 995 1409 956 1339Z',6,'#465e29');
  c.save();c.clip(sole);c.translate(1038,1270);c.rotate(-.58);
  for(let y=-140;y<185;y+=16){
    for(let x=-115;x<115;x+=16){
      c.save();c.translate(x+(y%32===4?8:0),y);
      line('M-7 0Q0 -13 7 0Q0 13 -7 0L0 -3L7 0L0 3Z',1.45,null,'#899440');
      c.restore();
    }
  }
  c.restore();
  line('M972 1162C1012 1181 1085 1236 1112 1290Q1148 1370 1072 1399',3,null,'#879341');
  line('M683 1296C670 1246 703 1222 783 1146Q791 1084 828 1079C851 1032 894 1045 930 1003C967 960 997 965 1010 1009L1058 1085C1075 1130 1029 1152 984 1174C942 1194 921 1254 886 1298C829 1370 691 1378 683 1296Z',6,'#567c2a');
  line('M687 1255C678 1323 787 1345 856 1293C907 1256 919 1199 959 1177C991 1156 1054 1124 1046 1068M705 1220C694 1240 733 1263 762 1274Q823 1306 855 1293M972 1172C904 1171 818 1230 841 1156L871 1107Q880 1094 915 1091C982 1080 1022 1036 1001 988',3);
  line('M958 1174C909 1180 808 1238 834 1158L864 1104M1032 1047Q1053 1094 1014 1126M721 1205Q760 1176 788 1157',1.7);
  line('M854 1095Q837 1072 866 1053C891 1037 912 1039 941 1005C978 965 1004 982 999 1018Q988 1070 916 1080Q877 1083 867 1098Z',4,cream);
  c.setLineDash([6,5]);
  line('M927 1077C941 1048 937 1010 981 985M935 1077C947 1043 945 1008 987 988M692 1257C682 1322 795 1335 853 1286C903 1243 916 1196 951 1176M971 1166C1002 1141 1050 1121 1038 1063',2);
  c.setLineDash([]);
  line('M777 1156Q799 1109 832 1071Q851 1063 845 1089L812 1151Q795 1181 777 1167Z',3,'#657e2c');
  for(let i=0;i<3;i++){
    c.save();c.translate(794+i*16,1147-i*26);c.rotate(.62);
    line('M0 -17Q19 -16 13 3Q8 20 -5 16Q-17 13 -12 -3Q-10 -16 0 -17Z',2,'#567629');
    c.beginPath();c.ellipse(0,0,7,10,0,0,tau);c.stroke();
    c.fillStyle=forest;c.fillRect(-3,-4,5,8);c.restore();
  }
  c.restore();
}

// Uneven ink transfer and abrasion. The same seeded paper fibres cross the
// lettering and colour fields, so the dots stay fixed during the camera move.
function* distress(c:Pen,random:()=>number){
  const w=posterWidth,h=posterHeight;
  const image=c.getImageData(0,0,w,h),out=image.data,src=out.slice();
  const noise=new Float32Array(256*256);
  for(let i=0;i<noise.length;i++)noise[i]=random()-.5;
  function grain(x:number,y:number){
    const u=x|0,v=y|0,idx=((v<<8)+u)&65535;
    const a=noise[idx],b=noise[(idx+256)&65535];
    return a+(noise[(idx+1)&65535]-a)*(x-u)+(b-a+(noise[(idx+257)&65535]-b-noise[(idx+1)&65535]+a)*(x-u))*(y-v);
  }
  function row(y:number){
    for(let x=0;x<w;x++){
      const i=(y*w+x)*4,edge=Math.min(x,w-1-x,y,h-1-y);
      const pulp=grain(x/3,y/2),fibres=grain(x/9,y/8),cloud=grain(x/47,y/55),wash=grain(x/160,y/180);
      const rough=random()-.5;
      const dx=Math.round(pulp*1.8+fibres*1.8+rough*.8),dy=Math.round(grain(y/4,x/3)*1.9+rough*.8+fibres*1.5);
      const k=edge<5?i:i+4*(dx+dy*w);
      const worn=Math.max(0,1-edge/128);
      const fringe=Math.max(0,1-edge/42+fibres*.65+cloud*.45);
      const crease=Math.min(Math.abs(x-603),Math.abs(y-869));
      const value=rough*26+pulp*18+fibres*14+cloud*15+wash*17-worn*worn*31;
      const flake=rough*.84+pulp*.85+fibres*.54+cloud*.26+worn*.18+fringe*.24;
      const wear=Math.min(1,Math.max(0,(flake-.57)*5));
      const faded=src[k]<160?Math.min(1,wear+.035+worn*.065):.18*wear;
      out[i]=src[k]+(238-src[k])*faded+value;
      out[i+1]=src[k+1]+(188-src[k+1])*faded+value;
      out[i+2]=src[k+2]+(97-src[k+2])*faded+value*.76;
      // Exposed stock along split folds, especially at the torn margins.
      const split=crease<1.4+fibres*4+rough*2&&pulp>-.21;
      if(fringe>1.04||split){
        out[i]=221+value;out[i+1]=175+value;out[i+2]=104+value;
      }
      if(edge<fibres*3+rough*2||Math.min(x,w-1-x)+Math.min(y,h-1-y)<14+fibres*9)out[i+3]=0;
    }
  }
  for(let y=0;y<h;y++){
    if(y%16===0)yield;
    row(y);
  }
  return image;
}

function creases(c:Pen,random:()=>number){
  const w=posterWidth,h=posterHeight;
  function fold(x:number,y:number,angle:number,len:number,size:number){
    c.save();c.translate(x,y);c.rotate(angle);c.globalAlpha=size<.7 ? .47 : .82;
    const ridge=new Path2D();ridge.moveTo(0,0);
    let v=0;
    for(let i=2;i<len+3;i+=2){
      v=v*.85+(random()-.5)*1.8;
      ridge.lineTo(i,v);
    }
    for(const [width,offset,color] of [[21,3,'#79410b1c'],[9,1,'#77421245'],[5,-1,'#ffe4a186'],[2,2,'#63330f74'],[1.4,-2,'#ffe6acbd']] as const){
      c.save();c.translate(0,offset*size);c.strokeStyle=color;c.lineWidth=width*size;c.stroke(ridge);c.restore();
    }
    c.restore();
  }
  fold(0,869,0,w,1);fold(603,0,Math.PI/2,h,.93);
  for(const [x,y,a,l] of [[0,570,-.28,254],[606,385,-.14,144],[428,1058,.25,184],[943,869,.26,300],[0,1422,-.04,307],[603,1514,-.32,190],[26,0,1.91,195],[0,48,-.79,72],[1158,0,.84,98],[1199,1582,1.67,153],[0,327,-.63,117],[672,1736,-.61,107]])
    fold(x,y,a,l,.54);
  c.strokeStyle='#a5642266';c.lineWidth=10;c.strokeRect(4,4,w-8,h-8);
  c.strokeStyle='#ffedbd8c';c.lineWidth=3;c.strokeRect(11,11,w-22,h-22);
}

// Return the original bytes for transfer. Only the main canvas needs to
// upload the finished pixels, whether the worker succeeded or not.
export function* recruitPosterPixels(c:Pen){
  const random=sequence(3023);
  const w=posterWidth,h=posterHeight;
  c.save();c.lineJoin='round';
  c.fillStyle=paper;c.fillRect(0,0,w,h);
  c.fillStyle='#3b5f32';c.fillRect(17,17,1172,241);
  c.fillStyle='#4d7333';c.fill(new Path2D('M17 744L1189 319V807L17 1209Z'));
  c.fillStyle='#577933';c.fillRect(17,1441,1172,278);
  for(const [plate,color] of [[factory,paper],[wages,'#2b4221'],[job,cream],[cash,forest],[terms,'#304321']]){
    c.fillStyle=color;c.fill(new Path2D(plate),'evenodd');
  }
  coins(c);shoes(c);
  for(let i=0;i<670;i++){
    const x=random()*w,y=random()*h,r=1+random()**5*9;
    const stain=c.createRadialGradient(x,y,0,x,y,r);
    stain.addColorStop(0,'#6b2802a0');stain.addColorStop(.38,'#aa520d57');stain.addColorStop(1,'#ad591000');
    c.fillStyle=stain;c.fillRect(x-r,y-r,r*2,r*2);
  }
  // Flaked corners and a lifted strip at the lower fold.
  for(const d of [
    'M0 89L0 0H81L51 14L37 32L25 35Z',
    'M1206 63L1163 11L1128 0H1206Z',
    'M0 266L94 256L79 269L46 279L32 296L12 299L0 337Z',
    'M0 1417L27 1425L48 1410L66 1411L81 1430L113 1444H0Z',
    'M676 1737L713 1717L735 1693L768 1694L811 1712L829 1737Z'
  ]){
    const path=new Path2D(d);
    c.fillStyle='#b97b2d94';c.fill(path);
    c.strokeStyle='#fde3a488';c.lineWidth=3;c.stroke(path);
  }
  creases(c,random);
  const image=yield* distress(c,random);
  c.restore();
  return image;
}
