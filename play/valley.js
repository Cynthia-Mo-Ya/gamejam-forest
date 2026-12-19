import {cliffs} from './cliffs.js';
import * as T from './vendor/three.module.min.js';

const {PI,sin,cos,hypot,abs,min,max}=Math;
const tau=PI*2;
const rnd=(seed)=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const clamp=x=>min(1,max(0,x));
const mix=(a,b,t)=>a+(b-a)*t;
function distances(layout){
  const roads=new Map();
  const cell=v=>Math.floor(v/12);
  const add=([x,y],[u,v],w)=>{
    const a=u-x,b=v-y;
    const pad=w+4;
    const segment=[x,y,a,b,1/(a*a+b*b),w];
    for(let i=cell(min(x,u)-pad);i<=cell(max(x,u)+pad);i++)
      for(let j=cell(min(y,v)-pad);j<=cell(max(y,v)+pad);j++){
        const k=i+64*j;
        if(!roads.has(k))roads.set(k,[]);
        roads.get(k).push(segment);
      }
  };
  Object.values(layout.edges).forEach(e=>e.path.slice(1).forEach((p,i)=>add(e.path[i],p,e.width/2)));
  for(const key of 'VILYZ'){
    const {x,y}=layout.nodes[key];add([layout.nodes.T.x,layout.nodes.T.y],[x,y],2.15);
  }
  return (x,y)=>{
    let d=1e4;
    for(const [a,b,dx,dy,t,r] of roads.get(cell(x)+64*cell(y))||[]){
      const u=x-a,v=y-b,l=clamp((u*dx+v*dy)*t);
      d=min(d,Math.sqrt((u-dx*l)**2+(v-dy*l)**2)-r);
    }
    return d;
  };
}
function gradientSky(scene){
  const mesh=new T.Mesh(new T.SphereGeometry(238,40,22),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,depthTest:true,
    vertexShader:'varying vec3 viewRay;void main(){viewRay=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:"varying vec3 viewRay;\nfloat hash(vec2 v){vec3 p=fract(v.xyx*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}\nfloat noise(vec2 p){\n vec2 a=floor(p),u=fract(p);u=u*u*(3.-2.*u);\n return mix(mix(hash(a),hash(a+vec2(1.,0.)),u.x),mix(hash(a+vec2(0.,1.)),hash(a+1.),u.x),u.y);\n}\nvoid main(){\n vec3 d=normalize(viewRay);\n float up=clamp(d.y,0.,1.);\n vec3 col=mix(vec3(1.,.865,.651),vec3(.146,.494,.797),smoothstep(-.08,.54,up));\n vec2 p=2.0*d.xz/(.12+up);\n float n=.62*noise(p)+.25*noise(2.5*p)+.13*noise(6.2*p);\n col=mix(col,vec3(1.,.977,.88),.9*smoothstep(.47,.67,n)*smoothstep(.015,.17,up));\n float s=max(dot(d,normalize(vec3(-.56,.76,-.37))),0.);\n gl_FragColor=vec4(col+vec3(1.,.75,.35)*pow(s,18.)*.46,1.);\n #include <colorspace_fragment>\n}\r\n"
  }));
  mesh.renderOrder=-100;scene.add(mesh);return mesh;
}
// This ground and every blade use vertex colour. No image maps or billboards.
function field(layout,ground){
  const lane=distances(layout),blocks=Object.values(layout.buildings_minxy_maxxy);
  const shade=new T.Color('#609f51'),sun=new T.Color('#91bd56'),straw=new T.Color('#e1b45e');
  const dirt=new T.Color('#e6ae70'),rut=new T.Color('#c08b51'),sand=new T.Color('#d4ae68');
  const grass=new T.Color(),soil=new T.Color();
  const sample={grass,soil};
  const smooth=t=>(t=clamp(t),t*t*(3-2*t));
  const banks=layout.river_axis;
  return (x,y)=>{
    let mid=banks[banks.length-1][0];
    for(let i=1;i<banks.length;i++)if(y<=banks[i][1]){
      const [a,b]=banks[i-1],[u,v]=banks[i];
      mid=mix(a,u,(y-b)/(v-b));break;
    }
    const d=abs(x-mid);
    const ford=smooth((y-93)/4)*smooth((109-y)/4);
    const town=x>layout.nodes.T.x-12&&x<layout.width-2&&y>21&&y<114;
    const cabin=x>=13&&x<=27&&y>=89&&y<=101;
    const bed=d<8.5?-(1-smooth((d-5.4)/2.6))*(1.56-ford*.74):
      town||cabin?0:ground(x,y)-.055;
    const wave=.25*sin(.49*x+.18*y)+.23*cos(.37*y-.15*x)+.11*sin(.86*y+.41*x)+.14*sin(1.82*x-.59*y);
    const fleck=.065*sin(x*3.52+sin(3*y))+.068*cos(4.1*y-.74*x);
    const edge=lane(x,y)+wave*.54+fleck*1.6;
    const verge=smooth((edge+.44)/1.32);
    const berm=smooth((d-7.4)/1.85);
    const pasture=clamp(.39+wave*.77+.17*sin(x*.11+y*.2)+fleck*.37+(y>86?.12:0));
    const body=.42+.17*sin(.71*x-.24*y)+.16*cos(.59*y+.32*x)+.1*sin(1.3*x+1.7*y)+fleck;
    const garden=town&&x<layout.width-4&&y>43&&y<104;
    const wall=blocks.some(b=>x>b[0]-.72&&x<b[2]+.72&&y>b[1]-.72&&y<b[3]+.72);
    const height=(.18+.80*smooth((body+.05)*1.65))*smooth((edge+.25)/1.08)*berm;
    grass.copy(shade).lerp(sun,smooth(pasture*1.77)).lerp(straw,smooth((pasture-.44)*1.95));
    grass.multiplyScalar(.91+.14*body+.28*fleck);
    const trail=Math.min(abs(edge+2.2),abs(edge+2.7));
    soil.copy(dirt).lerp(rut,.22*clamp(1-trail/.4)+.24*smooth(edge+1.25));
    if(d<8.9)soil.lerp(sand,1-berm);
    if(!wall)soil.lerp(grass,verge*berm*(garden?.35:.94));
    soil.multiplyScalar(1+.07*wave+fleck*.43-.29*height*verge);
    sample.y=bed;
    sample.cover=wall||garden||d<7.75?0:height;
    sample.edge=edge;
    return sample;
  };
}

function groundMesh(terrain,sample,{width,height}){
  // Half-metre samples give round road shoulders without projected textures.
  const geo=new T.PlaneGeometry(width,height,width*2,height*2).rotateX(-PI/2).translate(width/2-96,0,height/2-64);
  const pos=geo.attributes.position,colors=new Float32Array(pos.count*3);
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i)+96,y=pos.getZ(i)+64;
    const f=sample(x,y);
    pos.setY(i,f.y);
    f.soil.toArray(colors,3*i);
  }
  geo.setAttribute('color',new T.BufferAttribute(colors,3));
  geo.deleteAttribute('uv');
  geo.computeVertexNormals();
  // Geometry is already in world coordinates. Blender centres the base mesh
  // at the new valley midpoint, while the game retains its original origin.
  terrain.position.set(0,0,0);
  terrain.geometry.dispose();
  terrain.geometry=geo;
  terrain.material=new T.MeshLambertMaterial({vertexColors:true});
  terrain.receiveShadow=true;
}

// Near tufts have a central ridge, curled tips and two folded faces per leaf.
// The same seed keeps root positions stable as a clump swaps detail levels.
function tuft(level){
  const pos=[],color=[],norm=[],idx=[],r=rnd(238);
  const count=[34,22,12][level];
  function vertex(x,y,z,nx,nz,c,warmth){
    pos.push(x,y,z);
    norm.push(nx,1,nz);
    color.push(c*(1+warmth),c,c*(1-warmth*.7));
    return pos.length/3-1;
  }
  for(let i=0;i<count;i++){
    const angle=2.4*i+.64*r(),dist=.25*Math.sqrt(r());
    const ox=cos(angle)*dist,oz=sin(angle)*dist;
    const lean=angle+r()*1.4-.7,facing=lean+1.57+r()*1.8-.9;
    const dx=cos(lean),dz=sin(lean),wx=cos(facing),wz=sin(facing);
    const h=(.22+.29*r())*(1.16-dist*1.58),curl=(.066+r()*.23+dist*.72)*h;
    const w=(.009+r()*.013)*[1,1.28,1.65][level];
    const lum=.81+r()*.30,warmth=r()*.25-.12;
    const row=(t,j)=>{
      const f=t*t*(1.36-.36*t);
      const half=w*(1-.42*t-t*t*.58);
      const curve=curl*f+(j===0?.28*half:0);
      const x=ox+dx*curve+j*wx*half,z=oz+dz*curve+j*wz*half;
      const c=lum*(.42+.83*t+(.045*j));
      return vertex(x,t===0?-.074:h*t,z,.26*dx+.17*j*wx,.26*dz+.17*j*wz,c,warmth+t*.065);
    };
    const lo=row(0,-1);
    if(level===0){
      row(0,0);row(0,1);
      for(const t of [.43,.78]){
        const k=row(t,-1);row(t,0);row(t,1);
        for(let j=k;j<k+2;j++)idx.push(j-3,j-2,j,j,j-2,j+1);
      }
      const top=row(1,0);
      idx.push(top-3,top-2,top, top-2,top-1,top);
    }else{
      row(0,1);
      if(level===1){
        const k=row(.59,-1);row(.59,1);
        idx.push(lo,lo+1,k,k,lo+1,k+1,k,k+1,row(1,0));
      }else idx.push(lo,lo+1,row(1,0));
    }
  }
  const geometry=new T.BufferGeometry();
  for(const [key,values] of [['position',pos],['normal',norm],['color',color]])
    geometry.setAttribute(key,new T.Float32BufferAttribute(values,3));
  geometry.setIndex(idx);geometry.computeBoundingSphere();
  return geometry;
}

function meadow(scene,sample,{width,height}){
  const r=rnd(511),tiers=[tuft(0),tuft(1),tuft(2)],batches=[];
  const material=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true});
  const clock={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.uWind=clock;
    shader.vertexShader='uniform float uWind;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec2 base=instanceMatrix[3].xz;
      float wave=sin(dot(base,vec2(.54,.26))-uWind*1.65);
      float wind=.6+wave*.33+.25*sin(base.x*.93-base.y*.44-uWind*1.13);
      // Roots stay fixed while the tips bow together, independent of clump rotation.
      vec2 swing=vec2(.32,.13)*wind*pow(max(0.,position.y),2.);
      transformed.x+=dot(instanceMatrix[0].xz,swing);
      transformed.z+=dot(instanceMatrix[2].xz,swing);
    `);
    // Both sides of a blade scatter skylight from above.
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;',''));
  };
  const size=6,side=17,ob=new T.Object3D(),tint=new T.Color();
  for(let bx=0;bx<width;bx+=size)for(let by=0;by<height;by+=size){
    const mesh=new T.InstancedMesh(tiers[0],material,side*side);
    let n=0;
    for(let i=0;i<side;i++)for(let j=0;j<side;j++){
      const x=bx+size*(i+r())/side,y=by+size*(j+r())/side;
      if(x>width||y>height)continue;
      const f=sample(x,y);
      if(f.cover<.09||r()>Math.min(1,.62+f.cover))continue;
      const sx=.77+r()*.44;
      ob.position.set(x-96,f.y-.018,y-64);ob.rotation.y=r()*tau;
      ob.scale.set(sx,f.cover*(.79+.38*r()),sx);ob.updateMatrix();
      mesh.setMatrixAt(n,ob.matrix);
      tint.copy(f.grass).multiplyScalar(.9+r()*.22);
      mesh.setColorAt(n,tint);n++;
    }
    if(n){
      mesh.count=n;
      mesh.receiveShadow=true;
      mesh.computeBoundingSphere();
      mesh.name='Meadow_'+bx+'_'+by;
      scene.add(mesh);batches.push(mesh);
    }
  }
  return (camera,time)=>{
    clock.value=time;
    for(const mesh of batches){
      const c=mesh.boundingSphere.center;
      const d=(c.x-camera.position.x)**2+(c.z-camera.position.z)**2
        +Math.max(0,camera.position.y-c.y-2)**2;
      mesh.visible=d<33*33;
      if(mesh.visible)mesh.geometry=tiers[d<8*8?0:d<17*17?1:2];
    }
  };
}

// Reflector pairs follow the local normal so the next bend is visible from
// the chase camera, including the crest where the road itself falls away.
function guidePosts(scene,layout,ground){
  const posts=[];
  for(const key of ['NU','JS']){
    const {path,width}=layout.edges[key];
    for(let i=1;i<path.length-2;i+=2){
      const [x,y]=path[i],[a,b]=path[i-1],[u,v]=path[i+1];
      if(x>path.at(-1)[0]-14)break;
      const turn=Math.atan2(v-b,u-a);
      for(const side of [-1,1]){
        const d=side*(width/2+.62);
        const px=x-d*sin(turn),py=y+d*cos(turn);
        posts.push([px-96,ground(px,py),py-64,turn]);
      }
    }
  }
  const obj=new T.Object3D();
  for(const [color,h,w,dy] of [[0x553425,.73,.13,.33],[0xfff6ce,.35,.17,.84],[0xef5920,.16,.18,.92]]){
    const mesh=new T.InstancedMesh(new T.BoxGeometry(w,h,w),new T.MeshLambertMaterial({color}),posts.length);
    posts.forEach(([x,z,y,turn],i)=>{
      obj.position.set(x,z+dy,y);obj.rotation.y=-turn;obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);
    });
    mesh.castShadow=true;scene.add(mesh);
  }
}

export function sunlitValley(scene,layout,names,ground,renderer){
  const sky=gradientSky(scene);
  scene.fog=new T.FogExp2(0xffe4c5,.0092);
  const sun=new T.DirectionalLight(0xffe0b5,2.55);
  scene.add(new T.HemisphereLight(0xfff9ed,0xfbdcbb,1.48),sun,sun.target);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  sun.castShadow=true;
  const rim=new T.DirectionalLight(0xffecd6,.95);rim.position.set(24,18,46);scene.add(rim);
  const shadow=sun.shadow;
  const resolution=renderer.domElement.clientWidth<1280?1024:1536;
  shadow.mapSize.set(resolution,resolution);
  Object.assign(shadow.camera,{near:1,far:154,left:-32,right:32,top:32,bottom:-32});
  shadow.camera.updateProjectionMatrix();
  shadow.bias=-.0003;shadow.normalBias=.043;
  for(const [name,o] of Object.entries(names)){
    if(!o.isMesh)continue;
    if(/^(Ridge_|Roads_Outer|Foliage_Hedges|Grass_|Flowers_|Wildflowers|Understory)/.test(name))o.visible=false;
    if(/^(Building_|Bridge_|Detail_|Den_|Home_|Claw_|Vehicle_|Hive_)/.test(name))o.castShadow=true;
    o.receiveShadow=true;
  }
  const sample=field(layout,ground);
  groundMesh(names.Terrain_Valley,sample,layout);
  cliffs(scene,layout,distances(layout));
  guidePosts(scene,layout,ground);
  const sway=meadow(scene,sample,layout);
  return (camera,state,t=0)=>{
    sky.position.copy(camera.position);
    const sx=Math.round((state.x-96+cos(state.yaw)*5)*4)/4;
    const sz=Math.round((state.y-64+sin(state.yaw)*5)*4)/4;
    sun.position.set(sx-41,55,sz-28);sun.target.position.set(sx,0,sz);sway(camera,t);
  };
}
