import * as T from '../../vendor/three.module.min.js';
import {cutLog} from '../forest/timber.js';
import {roadFlag} from './road-flag.js';
import {placeProps} from '../../editor/runtime.js';
import {baleCenters,baleRise,rackAnchor,bendReflectors,roadFlags,slopeSigns} from '../../../packages/world/roadside-collision.js';

const {sin,cos,PI,abs}=Math, tau=2*PI;
const random=seed=>()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const iron=0x473a38, brass=0xf4ae54, cream=0xffe7aa, white=0xffffff;
const rect=(x,y,w,h)=>[[x,y+h],[x+w,y+h],[x+w,y],[x,y]];
const whiteUV=Array(4).fill([986,993]);

// Painted at startup. The cut face is a continuous spiral, and the sides are
// strands compressed around the roll. The two marks are pictures, not type.
function paint(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;
  const c=canvas.getContext('2d'),r=random(127);
  const fill=(color,...args)=>{c.fillStyle=color;c.fillRect(...args)};
  const line=(color,w,points)=>{
    c.beginPath();c.strokeStyle=color;c.lineWidth=w;
    for(const p of points)c.lineTo(...p);
    c.stroke();
  };
  const circle=(x,y,radius,color)=>{
    c.fillStyle=color;c.beginPath();c.arc(x,y,radius,0,tau);c.fill();
  };
  fill('white',0,0,1024,1024);
  c.lineCap='round';
  c.save();c.beginPath();c.rect(0,0,512,512);c.clip();
  fill('#efaa34',0,0,512,512);
  function curve(start,end,drift){
    const n=Math.ceil(60*(end-start));
    return Array.from({length:n+1},(_,i)=>{
      const a=start+(end-start)*i/n;
      const d=2+a*6.92+drift+sin(3*a+.24*a)*2+sin(7*a)*1.3;
      return [256+d*cos(a),256+d*sin(a)];
    });
  }
  for(const [offset,width,tint] of [[0,18,'#ca7622'],[-3,9,'#a55718'],[10,10,'#ffd35c'],[9,4,'#ffe599']])
    line(tint,width,curve(.08,41,offset));
  const straw=['#fff5b4','#ffde67','#98410c','#ffe594','#ea881c','#ffbb34'];
  for(let i=0;i<2700;i++){
    const a=40*Math.sqrt(r());
    line(straw[i%6]+'99',.8+r()*3.8,curve(a,a+(5+r()*56)/(a*7+10),r()*43-21));
  }
  circle(256,256,6,'#87431e');c.restore();
  fill('#efa52e',0,512,512,456);
  for(let i=0;i<1740;i++){
    const x=6+r()*500,y=512+r()*390;
    c.strokeStyle=straw[i%6]+(i<500?'6d':'aa');c.lineWidth=1+r()*(i<500?14:3);
    const h=9+r()*72,dx=r()*14-7;
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+dx*.6+3,y+h*.6,x+dx,y+h);c.stroke();
  }
  // Board grain and bark share a sheet but run in different directions.
  for(const bark of [false,true]){
    c.save();c.translate(512,bark?256:0);c.beginPath();c.rect(0,0,512,256);c.clip();
    fill(bark?'#b46a3e':'#f2debe',0,0,512,256);
    for(let j=0;j<235;j++){
      const p=r()*256,a=r()*464,n=1+r()*15;
      const pts=[];
      for(let i=0;i<25;i++){
        const x=a+i*n,y=p+3.4*sin(.033*x+p)+13*sin(p*.02)*Math.exp(-((x-241)**2)/3200);
        pts.push(bark?[y*2,x*.65]:[x,y]);
      }
      line(j%3?'#42191339':'#ffffef49',r()*(bark?12:4)+.55,pts);
    }
    if(!bark)for(let j=3;j>0;j--){
      c.beginPath();c.ellipse(236,152,j*12,j*3,.13,0,tau);c.fillStyle='#521e1388';c.fill();
    }
    c.restore();
  }
  fill('#f7cb87',512,512,256,256);
  for(let j=110;j>0;j-=11+r()*6){
    const ring=Array.from({length:97},(_,i)=>{
      const a=tau*i/96,d=j*(1+.043*sin(4*a)+.055*cos(3*a+j*.033));
      return [640+d*cos(a)+5-j*.05,639+d*sin(a)];
    });
    line('#d8863a',4,ring);line('#a35128',1.2,ring);
  }
  for(const a of [1.5,3.1,5.25])line('#713315',3,[125,106,99,72].map((d,i)=>[640+d*cos(a),640+d*sin(a)+i%2*4]));
  const ink='#472c22', gold='#ffc142';
  fill(gold,768,512,256,256);
  c.save();c.translate(893,645);c.rotate(-.48);
  fill(ink,-83,2,125,17);fill(ink,4,-40,44,51);fill(ink,42,-15,28,26);
  fill(gold,13,-32,24,17);fill(ink,-77,-23,72,20);
  for(const x of [-51,43]){circle(x,17,19,ink);circle(x,17,8,gold)}
  c.restore();
  line(ink,13,[[800,728],[986,630]]);
  // Three sawn logs and a pair of inward-facing chevrons.
  fill('#285651',512,768,490,198);
  for(const [x,y] of [[717,900],[797,900],[757,835]]){
    circle(x,y,43,ink);circle(x,y,35,'#ffe39b');circle(x,y,24,'#bf7136');
    circle(x,y,18,'#f5b960');circle(x,y,8,'#8a421d');
  }
  for(const k of [-1,1])for(const i of [0,1]){
    const x=757+k*(190-i*55);
    line('#ffe7ab',19,[[x,819],[x-k*36,865],[x,911]]);
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}

// One draw per sector. Coordinates in the builders are [east, elevation, south].
function batch(scene,name,material){
  const pos=[],uv=[],colors=[],index=[],c=new T.Color();
  function face(points,tint,patch=whiteUV,shade=1){
    const start=pos.length/3;
    c.set(tint).multiplyScalar(shade);
    for(let i=0;i<points.length;i++){
      const [x,h,y]=points[i];
      pos.push(x-96,h,y-64);uv.push(patch[i][0]/1024,1-patch[i][1]/1024);colors.push(c.r,c.g,c.b);
      if(i>1)index.push(start,start+i-1,start+i);
    }
  }
  function finish(shadow=true){
    const geo=new T.BufferGeometry();
    for(const [key,data,size] of [['position',pos,3],['color',colors,3],['uv',uv,2]])
      geo.setAttribute(key,new T.Float32BufferAttribute(data,size));
    geo.setIndex(index);geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,material);mesh.castShadow=shadow;mesh.receiveShadow=true;
    mesh.name='Roadside_'+name;scene.add(mesh);return mesh;
  }
  return {face,finish};
}

// Bevels and rope grooves are part of the roll's silhouette. Only the loose
// strands are culled when the camera moves out of walking distance.
function rolls(b,detail,ground){
  const r=random(813),n=32,palette=[0xffd153,0xffe6a3,0xffb92b,0xe38722];
  for(const [k,x] of baleCenters.entries()){
    // Match the longitudinal pitch of the bank without shifting either end.
    const h=ground(x,92)+.93,rise=baleRise(ground,x);
    const point=(a,d,z)=>{
      const radius=d*(1+.018*sin(5*a+k)+.013*cos(8*a)+.014*sin(3*a+2*z+k));
      return [x+radius*cos(a),h+rise*z+radius*sin(a),92+z];
    };
    const light=a=>.75+.24*sin(a);
    const bands=[[-1,.94],[-.93,1.025],[-.8,1.061],[-.69,1.03],[-.61,.99],[-.53,1.034],[-.41,1.067],
      [0,1.077],[.41,1.067],[.53,1.034],[.61,.99],[.69,1.03],[.8,1.061],[.93,1.025],[1,.94]];
    function wrap(profile,rope){
      for(let i=0;i<n;i++){
        const a=i*tau/n,u=(i+1)*tau/n;
        for(let j=1;j<profile.length;j++){
          const [s,rs]=profile[j-1],[t,rt,col]=profile[j];
          const patch=rope?whiteUV:rect(16+(1+s)*238,533+(n-i-1)*404/n,(t-s)*238,404/n);
          b.face([point(a,rs,s),point(a,rt,t),point(u,rt,t),point(u,rs,s)],col||white,patch,
            light(a)*(rope?1:.98-(rs<1?.18:0)));
        }
      }
    }
    wrap(bands,false);
    for(const sign of [-1,1]){
      const z=.61*sign,angle=1.86*k+sign*1.2;
      // A dark strap with two rolled hems and a braided centre.
      wrap([[-.086,1.024],[-.066,1.067,0x69361e],[-.047,1.076,0xf8ac58],
        [-.034,1.06,0x63351c],[.036,1.06,0x924924],[.048,1.076,0xe48832],[.067,1.067,0xf6b961],
        [.086,1.024,0x69361e]].map(([v,d,col])=>[v+z,d,col]),true);
      for(let j=0;j<68;j++){
        const a=j*tau/68;
        detail.face([point(a,1.064,z-.033),point(a+.031,1.064,z+.033),point(a+.065,1.064,z+.033),point(a+.035,1.064,z-.033)],0xd79242);
      }
      // Crossing knot and two free ends draped down the outside of the roll.
      const knotA=PI-.32-.08*sign-.16*k;
      function cord(points,radius){
        let prev;
        for(const [u,v,d] of points){
          const ring=[];
          for(let j=0;j<6;j++){
            const a=tau*j/6;
            ring.push(point(knotA+u,d+radius*cos(a),z+v+radius*sin(a)));
          }
          for(let j=0;prev&&j<6;j++){
            const l=(j+1)%6;
            detail.face([prev[j],prev[l],ring[l],ring[j]],j===1?0xd38935:0xa3622b);
          }
          prev=ring;
        }
        detail.face(prev,0xfbd17a,Array(6).fill(whiteUV[0]));
      }
      for(const side of [-1,1]){
        const ring=[];
        for(let j=0;j<=14;j++){
          const a=tau*j/14;
          ring.push([sin(a)*.078,side*(1-cos(a))*.101,1.11+.035*cos(a)+side*.032*sin(a)]);
        }
        cord(ring,.028);
        cord([[0,0,1.145],[.14,.07*side,1.14],[.29,.08*side,1.11],[.45+.058*side,.122*side,1.15]],.025);
      }
      // Corrugated binding, softened rim, and a slightly recessed core.
      const radial=[[0,.969],[.15,1.004],[.21,.989],[.32,1.009],[.4,.994],[.54,1.01],
        [.61,.994],[.72,1.01],[.79,.995],[.89,1.009],[.94,1]];
      const endPoint=(a,d,v)=>point(a,d,sign*(v+.013*sin(5*a+k)*d));
      const uv=(a,d)=>[256+250*cos(a+angle)*d,256+250*sin(a+angle)*d];
      for(let i=0;i<n;i++){
        const a=i*tau/n,u=(i+1)*tau/n;
        for(let j=1;j<radial.length;j++){
          const [d,v]=radial[j-1],[e,w]=radial[j];
          b.face([endPoint(a,d,v),endPoint(a,e,w),endPoint(u,e,w),endPoint(u,d,v)],white,
            [uv(a,d),uv(a,e),uv(u,e),uv(u,d)],.91+.15*e*sin(a));
        }
      }
      for(let j=0;j<112;j++){
        const a=tau*r(),d=j<52?.89+.06*r():.18+.7*r();
        const u=a+(.035+r()*.14)/d,drift=r()*.09-.02;
        const start=endPoint(a,d,.997),mid=endPoint((a+u)*.5,d+.5*drift,1.038);
        const edge=endPoint((a+u)*.5,d+.5*drift+.015+r()*.022,1.038);
        const tip=endPoint(u,d+drift,1.022+r()*.06);
        detail.face([start,mid,edge],palette[j%4]);detail.face([edge,mid,tip],palette[j%4]);
      }
    }
    // Tufts break the contour at both rolled edges and between the ties.
    for(let j=0;j<134;j++){
      const a=r()*tau,u=a+.045+r()*.17,z=(r()-.5)*1.93;
      if(abs(abs(z)-.61)<.105)continue;
      const d=abs(z)>.89?1.024:1.061;
      detail.face([point(a,d-.026,z),point(a+.07,d+.04,z+.027),point(u,d+.066,z+r()*.063),point(a+.07,d+.04,z)],palette[j%4]);
    }
  }
}

// Turned timber, painted collars, and cut ends use a common stepped profile.
function post(b,x,y,h,levels,n=8,angle=0){
  const p=(i,j)=>[x+cos(angle+(i+.5)*tau/n)*levels[j][1],h+levels[j][0],y+sin(angle+(i+.5)*tau/n)*levels[j][1]];
  const j=levels.length-1;
  for(let i=0;i<n;i++){
    for(let k=1;k<=j;k++){
      const col=levels[k][2],wood=levels[k][3];
      b.face([p(i,k-1),p(i,k),p(i+1,k),p(i+1,k-1)],col,
        wood?rect(528,6+58*(i%4),470,54):whiteUV,.94+.09*sin(i*5));
    }
    b.face([p(i,j),p(i+1,j),[x,h+levels[j][0],y]],levels[j][2]);
  }
}
function fencePost(b,x,y,h,top){
  post(b,x,y,h,[[-.19,.191],[.2,.187,0x683a23],[top-.24,.159,0xa96238,true],
    [top-.21,.177,iron],[top-.143,.177,0x554342],[top-.134,.16,brass],[top-.081,.16,0xaf6434],
    [top,.12,0xffcb78]],8);
}
// Rails run along a local axis, with chamfered edges lit separately.
function rail(b,x,y,h,length,height,depth,alongX,tint){
  const p=(u,v,w)=>[x+(alongX?u:w),h+v,y+(alongX?w:u)];
  const a=length/2,t=height/2,d=depth/2,r=Math.min(t,d)*.38;
  const profile=[[-t,-d+r],[-t+r,-d],[t-r,-d],[t,-d+r],[t,d-r],[t-r,d],[-t+r,d],[-t,d-r]];
  for(let i=0;i<8;i++){
    const l=profile[i],m=profile[(i+1)%8];
    b.face([p(-a,...l),p(a,...l),p(a,...m),p(-a,...m)],tint,rect(528,12+43*(i%5),455,41),
      [1,.90,1.08,1.08,1.18,.93,.87,.82][i]);
    for(const u of [-a,a])b.face([p(u,...l),p(u,...m),p(u,0,0)],0xc8864e);
  }
}
function fences(b){
  const r=random(881),seen=new Set();
  for(const [x,y,u,v] of [[10,81,33,81],[10,81,10,111],[10,111,42,111],[42,111,42,105]]){
    const n=Math.ceil(Math.hypot(u-x,v-y)/3.2),across=x!==u;
    for(let i=0;i<=n;i++){
      const a=x+(u-x)*i/n,d=y+(v-y)*i/n,key=a+','+d;
      if(!seen.has(key)){fencePost(b,a,d,0,1.42+r()*.09);seen.add(key)}
      for(const h of [.48,1.03]){
        const X=(u-x)/n,Z=(v-y)/n;
        if(i<n)rail(b,a+X*.5,d+Z*.5,h,Math.hypot(X,Z)-.19,.22,.139,across,0xdf9b56);
        for(const side of [-1,1]){
          const p=(s,t)=>[a+(across?s:side*.149),h+t,d+(across?side*.149:s)];
          b.face([p(-.042,0),p(0,.047),p(.042,0),p(0,-.047)],iron);
        }
      }
    }
  }
}

// Rounded, double-sided enamel boards with raised rims and through bolts.
function board(b,x,y,h,w,height,grade){
  const p=(u,v,d)=>[x+(grade?d:u),h+v,y+(grade?u:d)];
  const panel=(scale,depth)=>{
    const a=w*.5*scale,t=height*.5*scale,m=.108*scale;
    return [[-a,-t+m],[-a+m,-t],[a-m,-t],[a,-t+m],[a,t-m],[a-m,t],[-a+m,t],[-a,t-m]].map(([u,v])=>p(u,v,depth));
  };
  for(const sign of [-1,1]){
    let prev=panel(.945,0);
    for(const [k,d,col] of [[1,.106,iron],[.982,.132,brass],[.952,.144,cream],[.925,.145,iron],[.871,.143,iron],
      [.853,.138,grade?0xffc142:0x285651]]){
      const row=panel(k,d*sign);
      for(let i=0;i<8;i++){
        const j=(i+1)%8;
        b.face([prev[i],prev[j],row[j],row[i]],col);
      }
      prev=row;
    }
    const patch=grade?[896,640,122,122]:[757,866,237,92];
    const uv=pt=>[patch[0]+(grade?pt[2]-y:pt[0]-x)*patch[2]*2/(w*.853),patch[1]-(pt[1]-h)*patch[3]*2/(height*.853)];
    b.face(prev,white,prev.map(uv));
    for(const a of [-1,1])for(const t of [-1,1]){
      const bolt=(u,v)=>p(a*w*.369+u,t*height*.337+v,.146*sign);
      b.face([bolt(-.032,0),bolt(0,.032),bolt(.032,0),bolt(0,-.032)],grade?iron:brass);
    }
  }
}
function markers(b,ground){
  for(const [x,y] of slopeSigns){
    const h=ground(x,y)-.055,top=1.84;
    post(b,x,y,h,[[-.19,.15],[.23,.15,0x603919],[.42,.128,0x95542c,true],[.64,.132,cream],
      [.91,.128,0x8e4e26,true],[1.14,.129,cream],[top,.115,0x99552a,true],
      [top+.03,.15,iron],[top+.13,.15,brass],[top+.205,.077,cream]]);
    board(b,x,y,h+2.7,1.85,1.85,true);
  }
  for(let x=59;x<93;x+=3)for(const sign of [-1,1]){
    const y=(x<65?100:x<77?100-(x-65)/6:x<90?98+(x-77)*3/13:101)+sign*3.7;
    const h=ground(x,y)-.055;
    post(b,x,y,h,[[-.14,.125],[.13,.122,0x64381f],[.447,.107,0xa85f33,true],[.48,.12,iron],
      [.536,.119,0x423a35],[.667,.12,sign<0?0xff4b19:0xffeda7],[.7,.116,iron],[.755,.088,0xffcd7d]],7);
  }
}

function bendMarkers(make,layout,ground){
  // Keep the cream and orange bands visible from a low seat. Bake a batch
  // for each lane so the west-side signs don't keep both runs on screen.
  const lanes=new Map();
  const profile=[[-.14,.12],[.11,.116,iron],[.684,.099,0xa85f33,true],
    [.71,.119,iron],[.884,.117,cream],[1.043,.12,0xff591e],[1.087,.09,brass]];
  bendReflectors(layout,(x,y,angle,key)=>{
    if(!lanes.has(key))lanes.set(key,make('Bend_'+key));
    post(lanes.get(key),x,y,ground(x,y)-.055,profile,6,angle);
  });
  for(const batch of lanes.values())batch.finish();
}

function claw(b,ground){
  const x=46,y=42,h=ground(x,y)-.055,levels=[[-.25,1.201],[.21,1.128],[.61,1.035],[1.52,.963],[1.868,.929],[1.924,.885]];
  const shape=(a,t,r)=>[x+r*cos(a)*(1+.033*sin(7*a)),h+t,y+r*sin(a)*(1+.022*cos(5*a))];
  const topUV=a=>[640+120*cos(a),640+120*sin(a)];
  const n=32;
  for(let i=0;i<n;i++){
    const a=tau*i/n,u=tau*(i+1)/n;
    for(let k=1;k<levels.length;k++){
      const l=levels[k-1],s=levels[k];
      b.face([shape(a,...l),shape(a,...s),shape(u,...s),shape(u,...l)],k===5?0xf6af64:white,
        k===5?whiteUV:[[522+i*15,470-l[0]*99],[522+i*15,470-s[0]*99],[537+i*15,470-s[0]*99],[537+i*15,470-l[0]*99]],
        (.86+.12*sin(a*4)+.19*cos(a*13))*(k<2?.56:1));
    }
    b.face([shape(a,...levels[5]),shape(u,...levels[5]),[x,h+1.925,y]],white,[topUV(a),topUV(u),[640,640]]);
  }
  for(let j=0;j<8;j++){
    const a=j*tau/8,tip=shape(a,-.025,1.39+.069*sin(j*3));
    tip[1]=ground(tip[0],tip[2])-.11;
    const root=shape(a+.15,.82+.16*sin(j*2),.97),center=shape(a,.29,1.22);
    for(const side of [-1,1]){
      const base=shape(a+side*.23,-.28,1.16);
      b.face([root,base,center],0x894927,rect(547,288,130,192));
      b.face([center,base,tip],0x78381d);
    }
  }
  // Three torn strips of exposed sapwood follow the taper around the front.
  for(let j=-1;j<=1;j++){
    const p=(i,w,offset)=>{
      const f=i/11,t=.434+f*(1.28-.125*j*j)-j*.068;
      const a=PI/2-.286*j-.39*(f-.5)+.059*sin(f*PI)+w*(.04+.96*sin(PI*f)**.8)+.008*sin(i*3.6+j);
      const k=levels.findIndex(([v])=>v>=t),[l,r]=levels[k-1],[s,d]=levels[k];
      return shape(a,t,r+(d-r)*(t-l)/(s-l)+offset);
    };
    for(let i=0;i<11;i++)for(const [width,depth,col] of [[.116,.017,0x552211],[.095,.028,0xffab47],[.054,.035,0xffdb76],[.029,.042,0xab4923]])
      b.face([p(i,width,depth),p(i+1,width,depth),p(i+1,-width,depth),p(i,-width,depth)],col);
  }
}
function yard(b,scene,cx,cy,height){
  const source=cutLog('pine');source.updateMatrixWorld();
  const logs=[-.58,0,.58];
  source.traverse(part=>{
    if(!part.isMesh)return;
    const batch=new T.InstancedMesh(part.geometry,part.material,3);
    batch.name='Roadside_RackLogs';batch.castShadow=batch.receiveShadow=true;
    const transform=new T.Object3D(),m=new T.Matrix4();
    logs.forEach((log,i)=>{
      transform.position.set(cx-96,height+(i===1?.84:.55),cy+log-64);
      transform.scale.set(4.7/2.4,.24/.205,.24/.205);transform.rotation.x=i*1.6;transform.updateMatrix();
      batch.setMatrixAt(i,m.multiplyMatrices(transform.matrix,part.matrixWorld));
    });
    scene.add(batch);
  });
  for(const y of [cy-.9,cy+.9]){
    for(const x of [cx-2.6,cx+2.6])fencePost(b,x,y,0,2.5);
    rail(b,cx,y,1.86,5.4,.177,.17,true,0xb67339);
  }
  for(const x of [cx-1.83,cx+1.83]){
    rail(b,x,cy,.139,2.12,.34,.38,false,0x955635);
    rail(b,x,cy,.442,.55,.301,.38,false,0x8e542e);
  }
  fencePost(b,cx,cy+5.2,0,1.673);
  board(b,cx,cy+5.2,2.1,2.9,1.05,false);
}

export function roadside(scene,layout,names,ground){
  const material=new T.MeshLambertMaterial({map:paint(),vertexColors:true,side:T.DoubleSide});
  for(const [name,mesh] of Object.entries(names))
    if(/^(Home_Fences|Hay_Bales|Claw_Stump|Road_SlopeSigns|Cargo_Rack_log|Cargo_Yard_)/.test(name))mesh.visible=false;
  const make=name=>batch(scene,name,material);
  const hay=make('Bales'),loose=make('Straw');
  rolls(hay,loose,ground);
  const bales=hay.finish(),straw=loose.finish(false);
  const piles=placeProps(scene,layout,'hay',[bales,straw]).map(pile=>({
    pile,box:new T.Box3().setFromObject(pile),
    stalks:pile.children[1],center:pile.localToWorld(new T.Vector3(-26.65,0,28))
  }));
  const home=make('Fences');fences(home);home.finish();
  const signs=make('Markers');
  markers(signs,ground);
  const flags=roadFlags.map(([x,y])=>roadFlag(scene,signs,x,y,ground(x,y)-.055));
  signs.finish();
  bendMarkers(make,layout,ground);
  const stump=make('Claw');claw(stump,ground);
  placeProps(scene,layout,'stump',[stump.finish()]);
  const rack=make('Yard'),{x,y}=rackAnchor(layout),h=ground(x,y)-.055;
  yard(rack,scene,x,y,h);rack.finish().position.y=h;
  const update=(camera,time=0)=>{
    const p=camera.position;
    for(const {stalks,center} of piles)stalks.visible=(p.x-center.x)**2+(p.z-center.z)**2<28*28;
    for(const update of flags)update(camera,time);
  };
  const sun=scene.children.find(o=>o.isDirectionalLight&&o.castShadow);
  update.prepareView=(reflection,openings)=>{
    const cast=!reflection&&sun&&(sun.shadow.autoUpdate||sun.shadow.needsUpdate);
    const shade=cast?sun.shadow.getFrustum():null;
    for(const {pile,box} of piles){
      pile.visible=!openings||openings(box)||!!shade?.intersectsBox(box);
    }
  };
  return update;
}
