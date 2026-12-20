import {effects} from './gpu/effects.js';
import {surface as groundHeight} from './travel.js';
import * as T from './vendor/three.module.min.js';
import {furnishDen,nightstands} from './den-props.js';
const {PI,sin,cos,abs,min,max,hypot}=Math,TAU=2*PI;
const random=seed=>()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const clamp=t=>min(1,max(0,t));
const origin=layout=>layout.nodes?.D??{x:70,y:15};

// Local coordinates are [east, south, half width, half depth, yaw, bottom,
// top]. These interlocking buttresses support the vault on three sides.
// The two front stones leave a south-facing opening about 5.5 m wide.
const walls=[
  [-5.62,1.74,2.25,2.72,-.18,-1.12,2.64],
  [-4.57,-1.62,2.46,2.31,.28,-1.32,3.44],
  [-2.61,-3.29,2.49,1.68,-.06,-1.64,3.91],
  [.51,-3.92,2.52,1.51,.04,-1.68,3.28],
  [3.29,-2.98,2.19,1.93,.21,-1.86,3.46],
  [5.41,-.99,2.21,2.64,-.25,-1.85,2.58],
  [5.78,2.13,2.22,2.57,.1,-1.58,2.21],
  [-4.23,3.74,1.42,1.32,.08,-.76,2.13],
  [4.34,3.55,1.43,1.26,-.09,-1.3,2.61],
  [-6.51,3.96,1.29,1.1,.19,-.85,1.22],
  [6.42,4.1,1.27,.96,-.14,-1.38,.66],
  [-3.14,4.32,.52,.67,.25,-.42,.64],
  [3.26,4.41,.67,.71,-.23,-.86,.53],
  [-2.32,-1.99,.78,.73,.27,-.68,.84],
  [2.25,-1.79,.81,.74,-.16,-.63,.68]
];
const vault=[
  [-5.23,1.23,2.28,3.39,.12,1.21,3.87],
  [5.28,.94,2.41,3.06,-.21,1.23,3.6],
  [-4.33,-1.54,2.21,2.61,.3,2.49,4.69],
  [3.78,-1.83,2.91,2.58,.05,2.04,4.38],
  [-.43,-2.28,4.02,2.41,-.07,2.63,5.38],
  [-3.94,2.29,2.08,2.61,-.21,2.04,4.05],
  [3.99,2.63,2.12,2.08,.24,1.92,4.74],
  [-.19,.22,3.82,3.31,.1,3.24,5.54],
  [-.22,3.02,3.26,1.89,.02,3.36,5.53],
  [-3.31,1.06,2.73,2.94,.25,3.43,5.71],
  [3.72,.73,2.32,2.54,-.31,3.19,5.27],
  [1.83,-1.25,2.81,2.81,.1,3.83,5.86],
  [-1.56,-.47,3.21,2.65,-.32,4.5,6.53],
  [.59,1.94,2.99,2.24,.18,4.52,6.37],
  [-1.63,2.89,2.08,1.31,-.08,5.26,6.88]
];
// The convex outer course is both a rendered ring and the collision contour.
const rim=[[1,.31],[.68,.88],[.14,1],[-.57,.94],[-.96,.52],[-1,-.37],
  [-.68,-.88],[-.09,-1],[.64,-.89],[.97,-.46]];
function outline([x,z,w,d,yaw]){
  return rim.map(([u,v])=>[x+w*u*cos(yaw)-d*v*sin(yaw),z+w*u*sin(yaw)+d*v*cos(yaw)]);
}
export function denObstacles(layout,add){
  const {x,y}=origin(layout);
  const base=groundHeight(layout,x,y)-.055;
  for(const [u,v,w,d,h] of nightstands){
    const side=add.polygon([[1,1],[-1,1],[-1,-1],[1,-1]].map(([a,b])=>[x+u+a*w/2,y+v+b*d/2]),'Den_Nightstand');
    side.hop=h;
    side.profile=(a,b)=>base+h-groundHeight(layout,a,b);
  }
  for(const row of walls){
    const face=add.polygon(outline(row).map(([u,v])=>[x+u,y+v]),'Den_Cave');
    if(row[6]<2){
      face.hop=row[6];
      face.profile=(u,v)=>base+row[6]-groundHeight(layout,u,v);
    }
  }
}

// Earth, sandstone, bark and plants share one vertex-colour draw and the
// valley noise tile. Warm reflected light reaches into the shaded interior.
function surface(grain){
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  if(!grain)return material;
  if(effects)return effects.cave(material,grain);
  material.customProgramCacheKey=()=> 'den-grain';
  material.onBeforeCompile=s=>{
    s.uniforms.denGrain={value:grain};
    s.vertexShader='attribute float finish; varying vec4 hollow;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nhollow=vec4(position,finish);');
    s.fragmentShader='uniform sampler2D denGrain; varying vec4 hollow;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 p=hollow.xyz;
      vec2 plane=vec2(p.x+.73*p.z,p.y+.16*p.x-.09*p.z);
      vec4 worn=texture2D(denGrain,plane*vec2(.13,.29)+p.xz*.08);
      vec4 flake=texture2D(denGrain,plane*.69+p.xz*.26);
      float bounce=(1.-smoothstep(-2.4,4.9,p.z))*(1.-smoothstep(2.9,4.68,abs(p.x)));
      float chamber=bounce*smoothstep(-4.8,-2.7,p.z)*(1.-smoothstep(3.,4.4,p.y));
      float depth=chamber*(.94+.12*worn.g);
      vec3 glow=p-vec3(1.22,.37,-1.78);
      vec3 glow2=p-vec3(-1.57,.27,-1.34);
      float amber=1./(1.+5.*dot(glow,glow))+1./(1.+6.*dot(glow2,glow2));
      vec3 light=p-vec3(2.316,1.19,-.48);
      float lantern=1./(1.+2.5*dot(light,light));
      vec3 wire=p-vec3(clamp(p.x,-2.25,2.25),2.06,-1.86+1.01*abs(p.x));
      amber+=2.05*lantern+.93/(1.+4.5*dot(wire,wire));
      if(hollow.w>1.5){
        float wood=texture2D(denGrain,vec2(p.x*.27,p.y*2.8+.37*worn.r)).g;
        diffuseColor.rgb*=.55+.88*wood+.12*flake.b;
      }else if(hollow.w>.5){
        float layer=p.y*.84+.18*p.x-.068*p.z+worn.r*.77+flake.g*.052;
        float seam=1.-smoothstep(.005,.042,abs(fract(layer)-.42));
        float stain=.61*(worn.r-.5)+.37*(worn.g-.5)+.31*(flake.g-.5)+.1*(flake.b-.5);
        diffuseColor.rgb*=1.+stain-seam*.27+.12*smoothstep(.48,.505,fract(layer));
        diffuseColor.rgb*=mix(vec3(.91,.78,.7),vec3(1.05,1.,.97),smoothstep(.34,.73,worn.g));
      }else if(hollow.w>.1){
        diffuseColor.rgb*=.76+.48*flake.g+.24*(worn.r-.5);
        vec2 edge=max(abs(p.xz)-vec2(1.34,1.5),vec2(0.));
        diffuseColor.rgb*=.28+.72*smoothstep(0.,.48,length(edge));
      }
      if(hollow.w>-.5){
        vec3 pigment=diffuseColor.rgb;
        diffuseColor.rgb*=mix(vec3(1.),vec3(.085,.19,.42),clamp(depth*1.21,0.,1.));
        // Three tapered gouges reveal fresh sandstone on the rear face.
        if(hollow.w>.5 && p.z<-1.95 && abs(p.x)<1.23){
          float h=(p.y-1.48)*1.29;
          float u=p.x-.33*h-.11*h*h+.067*(flake.b-.5);
          float scar=floor(.5+u/.304);
          float v=h+.18*scar+.05*(worn.r-.5);
          float inset=.074*(1.-v*v-.14*abs(scar))-abs(u-.304*scar);
          if(abs(scar)<1.5 && inset>0.){
            float edge=smoothstep(.008,.019,inset);
            diffuseColor.rgb=mix(vec3(.011,.006,.004),vec3(.28,.13,.057)*(.47+flake.g),edge);
          }
        }
        totalEmissiveRadiance+=vec3(.004,.007,.013)*depth
          +pigment*.019+vec3(.30,.084,.009)*amber*chamber;
      }else totalEmissiveRadiance+=diffuseColor.rgb*.66;
    `);
  };
  return material;
}

export function den(scene,layout,names,ground,grain,mobile){
  const old=names.Den_Cave;
  if(old)old.visible=false;
  const {x:cx,y:cz}=origin(layout),base=ground(cx,cz)-.055;
  const land=(x,z)=>ground(cx+x,cz+z)-.055-base;
  const r=random(409),pos=[],idx=[],color=[],finish=[],tint=new T.Color();
  function face(points,col,light=1,kind=0){
    const start=pos.length/3;
    tint.set(col).multiplyScalar(light);
    for(const [x,h,z] of points){
      pos.push(x,h,z);color.push(tint.r,tint.g,tint.b);finish.push(kind);
    }
    for(let i=2;i<points.length;i++)idx.push(start,start+i-1,start+i);
  }
  function join(a,b,col,light,kind){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      face([a[i],a[j],b[j],b[i]],col,light*(.94+.11*r()),kind);
    }
  }
  // Rounded leaves, low moss cushions and amber mushroom caps.
  function tuft(x,h,z,w,t,d,col,kind=0){
    const n=mobile?5:7;
    const ring=Array.from({length:n},(_,i)=>[x+w*cos(i*TAU/n),h+t*r()*.26,z+d*sin(i*TAU/n)]);
    for(let i=0;i<n;i++){
      const a=ring[i],b=ring[(i+1)%n];
      face([a,b,[x+w*.16,h+t,z]],col,.84+.22*r(),kind);
      face([a,b,[x,h-.66*t,z]],col,.64,kind);
    }
  }
  function fern(x,h,z,size){
    const a=r()*TAU;
    for(let i=0;i<(mobile?6:10);i++){
      const u=a+2.4*i,w=.08+.09*r(),l=.53+.6*r();
      const p=(d,t,v)=>[x+size*(d*cos(u)+v*sin(u)),h+t*size,z+size*(d*sin(u)-v*cos(u))];
      const start=p(0,-.08,0),tip=p(l*.83,l*(.21+.57*r()),.07),ridge=p(.41*l,.47*l,0);
      const col=[0x85a53d,0x537b37,0x779c38,0xa0b843][i%4];
      for(const s of [-1,1]){
        const edge=p(l*.37,l*.37,w*s);
        face([start,ridge,edge],col,.68);face([ridge,edge,tip],col,s>0?.96:1.19);
      }
    }
  }
  function fringe(x,h,z,length){
    let p=[x,h,z];
    for(let j=0;j<length;j++){
      const q=[p[0]+(r()-.5)*.12,p[1]-.158,p[2]+.024];
      face([p,q,[q[0]+.026,q[1],q[2]],[p[0]+.026,p[1],p[2]]],0x53642c);
      const s=j%2?-1:1,d=.095+r()*.097;
      const tip=[p[0]+s*d,p[1]-d*1.47,p[2]+.052],v=[p[0]+s*d*.46,p[1]-.085,p[2]+.113];
      const col=[0x688235,0x86a13e,0xb0b941][j%3];
      face([p,v,tip,[p[0]+s*d,p[1]-.042,p[2]+.031]],col);
      face([p,v,tip,q],col,.72);p=q;
    }
  }
  const sandstone=[0xb06542,0x9b5944,0xc5794c,0xa6613f,0xb86e47];
  function ledge(row,i){
    const [x,z,w,d,,bottom,top]=row,perimeter=outline(row),t=top-bottom;
    const col=sandstone[(i+2)%sandstone.length];
    // Vary the dip of each course. Wider basal facets and a narrower sunlit lip.
    const tilt=(r()-.5)*.32,bias=(r()-.5)*.19;
    const band=(e,scale,variation)=>perimeter.map(([u,v])=>{
      const k=scale*(1+(r()-.5)*variation);
      return [x+(u-x)*k,bottom+t*e+tilt*(u-x)/w+bias*(v-z)/d+.066*r(),z+(v-z)*k];
    });
    let prev=band(0,.72,.1);
    face(prev,col,.53,1);
    const levels=[[.16,.96,.074,.72],[.46,1,0,.9],[.8,.942,.086,1],[.966,.79,.129,1.11],[1,.55,.132,1.18]];
    for(const [e,scale,varn,tone] of levels){
      const ring=band(e,scale,varn);
      join(prev,ring,col,tone,1);
      prev=ring;
    }
    face(prev,col,1.13,1);
    // Moss follows the ledge corners. Flecks continue over the lip into ivy.
    if(top<.9||z<-.4||i%4===1)return;
    const count=mobile?5:9;
    for(let j=0;j<count;j++){
      const u=(j+.5)/count-.5;
      const a=x+w*u*1.35,b=z+d*(.66+.11*r()-.42*abs(u));
      const y=top+tilt*(a-x)/w+bias*(b-z)/d;
      tuft(a,y,b,w*(.13+.08*r()),.17+.16*r(),d*(.16+.12*r()),[0x6b8333,0x819539,0x546f2c][j%3]);
    }
    if(d>1.1&&i%2===0)fern(x,top+.09,z+.41*d,.64);
  }
  walls.forEach(ledge);vault.forEach((row,i)=>ledge(row,i+walls.length));

  // Recessed wall behind the overlapping stones keeps daylight out of the
  // joints, without closing the entrance or putting a flat disk at the mouth.
  let last;
  for(const [z,width] of [[-3.48,3.38],[-1.98,3.52],[-.22,3.91],[1.87,3.93],[3.94,3.61]]){
    const ring=[[-1,-1.4],[-.99,1.44],[-.83,2.41],[-.54,3.17],[-.27,3.59],[.12,3.75],
      [.55,3.36],[.85,2.37],[1,1.27],[1,-1.44]].map(([x,h])=>[x*width,h+.18*r(),z]);
    if(!last)face(ring,0x55392e,.64,1);
    else for(let j=1;j<ring.length;j++)face([last[j-1],last[j],ring[j],ring[j-1]],0x85452d,.72+.16*r(),1);
    last=ring;
  }

  // A worn apron with low, dark edges follows the existing ground. The paired
  // tracks lead through the opening and continue to the back of the cave.
  const width=z=>3.62+sin(z*2.7)*.19-.35*max(0,z-4.25);
  const soil=(x,z)=>land(x,z)+.071-.18*clamp(abs(x)-width(z)+1)-.163*clamp(z-9.2);
  const rows=mobile?23:38,cols=mobile?12:18;
  let previous;
  const dust=new T.Color(),warm=new T.Color(0xd69855);
  for(let j=0;j<=rows;j++){
    const z=-3.62+13.98*j/rows,row=[];
    const level=clamp((z+2)/8.71);
    dust.set(0x87523b).lerp(warm,level);
    for(let k=0;k<=cols;k++){
      const x=(k*2/cols-1)*width(z);
      row.push([x,soil(x,z),z]);
      if(j&&k)face([previous[k-1],previous[k],row[k],row[k-1]],dust,
        (.91+.11*r())*(1-.51*(abs(x)/width(z))**3),.3);
    }
    previous=row;
  }
  // Raised paw pads for the wooden crest, pressed prints for the trail.
  function paw(frame,size,col,depth=0){
    function pad(x,y,w,h,a){
      const n=mobile?8:13;
      const ring=(d,scale)=>Array.from({length:n},(_,j)=>{
        const theta=TAU*j/n,u=cos(theta)*w*scale,v=sin(theta)*h*scale;
        return frame((x+u*cos(a)-v*sin(a))*size,(y+u*sin(a)+v*cos(a))*size,d);
      });
      const top=ring(depth,.89);
      if(depth)join(ring(0,1),top,col,.79,0);
      face(top,col,1.03);
    }
    pad(0,-.171,.38,.236,0);
    for(const side of [-1,1]){
      pad(.39*side,.094,.112,.144,-side*.35);pad(.145*side,.224,.116,.165,-side*.19);
    }
  }
  for(let i=0;i<9;i++){
    const x=.32*sin(i*.62)+(i%2?.28:-.28),z=8.57-i*1.08,a=.19*sin(i*1.97);
    const frame=(u,v,d)=>{
      const px=x+u*cos(a)-v*sin(a),pz=z-u*sin(a)-v*cos(a);
      return [px,soil(px,pz)+.025+d,pz];
    };
    paw(frame,.54,0x79432a);
  }
  // Three thick sawn planks, iron hoops and a relief of the den's paw print.
  function sign(x,h,d){
    const frame=(u,v,t)=>[x+u-.035*v,h+v+.035*u,d+t];
    function plank(u,v,t,w,height,depth,col,kind=0){
      const a=w/2,b=height/2,edge=min(.073,b*.33);
      const layer=z=>[[-a,-b+edge],[-a+edge,-b],[a-edge,-b],[a,-b+edge],
        [a,b-edge],[a-edge,b],[-a+edge,b],[-a,b-edge]].map(([x,y])=>frame(u+x,v+y,t+z));
      const outer=layer(depth*.5);
      join(layer(-depth*.5),outer,col,.77,kind);
      face(outer,col,1,kind);face(layer(-depth*.5),col,.56,kind);
    }
    for(const s of [-1,1])plank(s*1.19,0,-.41,.29,1.92,1.15,0x65402b,2);
    for(const i of [-1,0,1])plank(.07*i,.638*i,0,3.89+.144*r(),.625,.32,i?0xa7582e:0x99451f,2);
    for(const s of [-1,1]){
      plank(s*1.52,0,.167,.204,1.91,.102,0x4c3831);
      for(const y of [-.69,.69])plank(s*1.52,y,.224,.111,.111,.067,0xffbd63);
      for(const j of [-1,1]){
        const p=(dx,dy)=>frame((1.04+dx)*s,dy*j,.174);
        face([p(.18,.009),p(.18,.165),p(-.185,.046),p(-.185,.009)],0xffbe60);
      }
    }
    paw((u,v,t)=>frame(u,v,.178+t),1.9,0xffbd54,.14);
  }
  sign(.06,4.99,5.016);
  for(const [x,h,z] of [[-3.88,3.93,4.7],[3.31,4.68,4.79],[-1.18,6.82,4.08],
    [4.97,2.11,4.7],[-5.64,2.5,4.42]]){
    for(let i=0;i<4;i++){
      const a=x+i*.185;
      tuft(a,h,z,.38,.25,.33,0x688333);
      fringe(a,h,z+.15,3+Math.floor(6*r()));
    }
  }
  // Small mineral rubble around the inner walls and along the apron edge.
  for(let i=0;i<(mobile?33:65);i++){
    const z=-1.27+r()*7.74,x=(i%2?1:-1)*(1.47+r()*1.37);
    const h=soil(x,z),size=.041+.166*r()**2;
    const ring=(w,t)=>Array.from({length:6},(_,k)=>{
      const a=k*PI/3+i;
      return [x+cos(a)*size*w,h+size*t,z+.76*sin(a)*size*w];
    });
    const gravel=[0xb17347,0x855534,0xbc8a57,0x895e45][i%4],cap=ring(.55,.41);
    join(ring(1,-.11),cap,gravel,.84,.3);face(cap,gravel,1.12,.3);
  }
  // Low whorls of conifer litter, nestled into the protected alcoves.
  for(const s of [-1,1])for(let j=0;j<(mobile?38:76);j++){
    const a=j*2.4,d=.73+r()*.41;
    const x=s*1.35+.85*d*cos(a),z=.42+.57*d*sin(a);
    const p=(angle,t)=>[x+t*cos(angle),soil(x,z)+.017+.048*r(),z+t*sin(angle)];
    const tone=[0xa85a2a,0xdd9238,0xc08129,0xd58b31,0xb36e32][j%5];
    face([p(a,.05),p(a+1.7,.27),p(a+3,.089),p(a-1.2,.161)],tone,.76+r()*.28,.3);
  }
  for(const [x,z,size] of [[-2.74,4.9,.78],[-4.25,5.14,1.05],[3.3,5.22,.89],[5.62,4.99,1.34],
    [-6.71,5.14,1.11],[-2.66,1.28,.98],[2.23,-.81,.9],[2.34,3.69,.54]]){
    fern(x,land(x,z),z,size);
  }
  // Inside, tiny warm caps catch the bounced light by the two flanks.
  for(const [x,z] of [[1.22,-1.78],[-1.57,-1.34],[-2.64,2.38],[2.55,4.59],[-3.33,5.13]]){
    for(let i=0;i<6;i++){
      const a=x+.32*cos(i*2.4),b=z+.31*sin(i*2.4),h=land(a,b),s=.1+.121*r();
      const ring=(l,w)=>Array.from({length:mobile?6:8},(_,j)=>{
        const theta=TAU*j/(mobile?6:8);
        return [a+s*(w*cos(theta)+.09*l),h+s*l,b+s*w*sin(theta)];
      });
      const lip=ring(1.68,1),crown=ring(2.21,.44),col=i%2?0xe6751d:0xfdae24;
      join(ring(-.38,.26),ring(1.54,.21),0xffda93,.96,0);
      join(ring(1.51,.17),lip,0xffd262,.95,0);
      join(lip,crown,col,.8,-1);face(crown,0xffda58,1,-1);
    }
  }
  const g=new T.BufferGeometry();
  for(const [key,arr,size] of [['position',pos,3],['color',color,3],['finish',finish,1]])
    g.setAttribute(key,new T.Float32BufferAttribute(arr,size));
  g.setIndex(idx);g.computeVertexNormals();
  const cave=new T.Mesh(g,surface(grain));
  cave.name='Hollow_Den';cave.position.set(cx-96,base,cz-64);
  cave.castShadow=cave.receiveShadow=true;scene.add(cave);
  furnishDen(cave,land,grain);
}
