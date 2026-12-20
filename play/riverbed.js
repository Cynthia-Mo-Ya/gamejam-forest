import {effects} from './gpu/effects.js';
import * as T from './vendor/three.module.min.js';
import {riverX,riverBed,waterLevel,smooth,crossings} from './travel.js';

const {cos,sin,PI,abs,min,max}=Math;
const rng=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);

// The GLB combines all the old ellipsoids, water and whitecaps into one mesh.
// Weld just the exposed peaks to recover each original stone's x/z and height.
export function riverStones(model,layout){
  if(!model)return [];
  const {index,attributes:{position:p}}=model.geometry;
  const peaks=new Map(),other=new Set(),stones=[];
  const key=i=>Math.round(p.getX(i)*10000)+','+Math.round(p.getZ(i)*10000);
  for(let j=0;j<index.count;j+=3){
    const tri=[index.getX(j),index.getX(j+1),index.getX(j+2)];
    const top=max(...tri.map(i=>p.getY(i)));
    if(top+model.position.y<waterLevel+.06)continue;
    for(const i of tri){
      if(p.getY(i)<top-.0001)other.add(key(i));
      else peaks.set(key(i),i);
    }
  }
  const rand=rng(131),offset=rng(885);
  const spans=Object.values(crossings(layout));
  for(const [id,i] of peaks){
    if(other.has(id))continue;
    let x=p.getX(i)+model.position.x+96,y=p.getZ(i)+model.position.z+64;
    const top=p.getY(i)+model.position.y;
    const radius=(top+.73)/.43;
    const angle=(rand()-.5)*2.8;
    // Move old source stones clear of every bridge mouth.  The GLB still
    // contains the former ford row, but no crossing is a ford any longer.
    for(const span of spans){
      const clearance=span.halfWidth+radius+.55;
      if(abs(y-span.y)>=clearance)continue;
      const ny=span.y+(Math.sign(y-span.y)||1)*(clearance+offset()*2.1);
      if(layout)x+=riverX(layout,ny)-riverX(layout,y);
      y=ny;
    }
    stones.push({x,y,angle,rx:radius,rz:radius*(.57+.28*rand()),top});
  }
  return stones;
}

// Keep detailed sampling local to the river, regardless of valley width.
// These same bounds map terrain shadows and the water's surface ripples.
export function riverBounds(layout){
  const xs=layout.river_axis.map(point=>point[0]);
  return [Math.floor(min(...xs))-10,Math.ceil(max(...xs))+10];
}
export function rowStep(y,mobile){
  return mobile&&(y<89||y>=113)?1:.5;
}

// Bake a shoreline mask once, shared by all stones. Red darkens the contact
// on the riverbed, green ripples where a rock sticks through the surface.
function shoreMask(stones,mobile,left,width,height){
  const w=mobile?256:512,h=w*4,bytes=new Uint8Array(w*h*2);
  for(const {x,y,rx,rz,angle,top} of stones){
    const cx=(x-left)*w/width,cy=y*h/height;
    const bound=Math.ceil(max(rx,rz)*1.68*max(w/width,h/height)+1),c=cos(angle),s=sin(angle);
    for(let v=max(0,Math.floor(cy-bound));v<min(h,cy+bound);v++){
      for(let u=max(0,Math.floor(cx-bound));u<min(w,cx+bound);u++){
        const dx=(u+.5-cx)*width/w,dz=(v+.5-cy)*height/h;
        const a=(dx*c+dz*s)/rx,b=(dz*c-dx*s)/rz;
        const d=Math.sqrt(a*a+b*b),i=2*(u+w*v);
        bytes[i]=max(bytes[i],255*(1-smooth((d-.61)/.98)));
        if(top>waterLevel+.019)bytes[i+1]=max(bytes[i+1],255*(1-smooth((d-.48)/1.1)));
      }
    }
  }
  const map=new T.DataTexture(bytes,w,h,T.RGFormat);
  map.minFilter=T.LinearMipMapLinearFilter;map.magFilter=T.LinearFilter;
  map.generateMipmaps=map.needsUpdate=true;
  return map;
}

function bedSampler(layout,mobile){
  // Match the diagonals of the triangulated terrain, including touch's
  // coarser north/south sampling. Small gravel hugs the slope at every vertex.
  const sample=(x,y)=>riverBed(abs(x-riverX(layout,y)),y,layout);
  return (x,y)=>{
    const dz=rowStep(y,mobile);
    const x0=Math.floor(x*2)*.5;
    const y0=Math.floor(y/dz)*dz;
    const u=(x-x0)*2,v=(y-y0)/dz;
    const e=sample(x0+.5,y0),s=sample(x0,y0+dz);
    return u+v<1 ? sample(x0,y0)*(1-u-v)+e*u+s*v:
      sample(x0+.5,y0+dz)*(u+v-1)+e*(1-v)+s*(1-u);
  };
}

// The large stones come first in the render batch. A separate builder with
// the same seed can reproduce just those surfaces without generating gravel.
function stoneBuilder(bed,mobile){
  const palette=[0x9f8975,0x84786c,0x728181,0xc7ae8c,0x696973,0x988470,0x857366,0xbc8054];
  const tone=new T.Color();
  const randShape=rng(205);
  return (b,positions,indices,colors)=>{
    const {x,y,angle,rx,rz,top,small}=b;
    const rand=rng(Math.floor(randShape()*4294967296));
    const floorY=bed(x,y);
    const c=cos(angle),s=sin(angle),bottom=min(floorY-.19*rx,top-rx*.91);
    const base=positions.length/3, n=small?(mobile?5:6):(mobile?10:14);
    // A tilted crown, worn shoulders, chipped rim and a deeply buried foot.
    const rings=small?[[.0,.67],[.64,1],[.97,.59]]:
      [[0,1.12],[.24,1.14],[.52,1],[.74,.93],[.89,.78],[.98,.55],[1,.22]];
    const skew=rand()*.33-.17,lean=rand()*.24-.12,slope=rand()*.34-.17;
    // Deep-water outcrops flare towards the riverbed. Keep the upper
    // outline intact so the waterline still matches the collision hull.
    const flare=small?0:min(1.28,max(0,(top-bottom)/rx-1.19)*.65);
    const power=.60+.33*rand();
    const shape=v=>Math.sign(v)*Math.pow(abs(v),power);
    const profile=Array.from({length:n},(_,j)=>{
      const a=(j+rand()*.34)*PI*2/n,r=.87+.24*rand();
      return [shape(cos(a))*r,shape(sin(a))*r,.86+.25*rand()];
    });
    // Consume the same random samples even when building faces without colour.
    const tint=palette[Math.floor(rand()*palette.length)];
    if(colors){
      tone.set(tint);
      if(b.ford)tone.lerp(new T.Color(0xc7996b),.36);
    }
    for(const [k,[t,r]] of rings.entries())for(let j=0;j<n;j++){
      const [u,v,variation]=profile[j];
      const foot=flare*(1-smooth((t-.05)/.72));
      const dx=(u*(r+foot)*(.965+.065*rand())+skew*(t-2.1*foot))*rx;
      const dz=(v*(r+.86*foot)*(.965+.065*rand())+lean*(t-2.2*foot))*rz;
      let h=bottom+(top-bottom)*t+rx*(slope*u*r+(.086*rand()-.043));
      const px=x+dx*c-dz*s,py=y+dz*c+dx*s;
      if(small)h+=(bed(px,py)-floorY)*(1-.48*t);
      else if(k===0)h=min(h,bed(px,py)-.08);
      positions.push(px-96,h,py-64);
      const f=variation*(.44+.66*t)*(.94+.12*rand());
      if(colors)colors.push(tone.r*f,tone.g*f,tone.b*f);
      if(k){
        const a=base+k*n+j,b=base+k*n+(j+1)%n;
        indices.push(a-n,a,b,b,b-n,a-n);
      }
    }
    if(colors&&b.paint?.all){
      const {tint,mix}=b.paint.all;
      const target=new T.Color(tint);
      for(let j=base*3;j<colors.length;j+=3){
        tone.fromArray(colors,j);
        const shade=(tone.r+tone.g+tone.b)/3;
        tone.lerp(target.clone().multiplyScalar(Math.min(1.6,.18+shade*4)),mix/100).toArray(colors,j);
      }
    }
    const last=base+(rings.length-1)*n;
    for(let i=1;i<n-1;i++)indices.push(last,last+i+1,last+i);
  };
}

export function riverRockFaces(layout,mobile,visit){
  const build=stoneBuilder(bedSampler(layout,mobile),mobile);
  for(const stone of layout.stones??[]){
    const positions=[],indices=[];
    build(stone,positions,indices);
    // Quantize to the render buffer before translating back to map metres.
    for(let i=0;i<positions.length;i+=3){
      positions[i]=Math.fround(positions[i])+96;
      positions[i+1]=Math.fround(positions[i+1]);
      positions[i+2]=Math.fround(positions[i+2])+64;
    }
    visit(stone,positions,indices);
  }
}

export function riverbed(scene,layout,grain,mobile){
  const banks=layout.stones??[],rand=rng(377),spans=Object.values(crossings(layout));
  const stones=[...banks],positions=[],colors=[],indices=[];
  const bed=bedSampler(layout,mobile);
  // Secondary cobbles gather around the original outcrops and in broken
  // patches on the bottom. Bridge mouths stay clear for wheels.
  function gravel(x,y,r){
    if(y<.2||y>layout.height-.2||abs(x-riverX(layout,y))>7.75)return;
    for(const span of spans)if(abs(y-span.y)<span.halfWidth+.7)r=min(.10,r*.44);
    const floor=bed(x,y),top=floor+r*(.47+.31*rand());
    stones.push({x,y,rx:r,rz:r*(.59+.34*rand()),angle:rand()*PI,top,small:true});
  }
  for(const b of banks){
    for(let k=0;k<9;k++){
      const a=rand()*PI*2,d=b.rx*(.87+rand()*.84);
      gravel(b.x+cos(a)*d,b.y+sin(a)*d,(.055+rand()**2*.28)*(.55+.57*b.rx));
    }
  }
  for(let k=0;k<175;k++){
    const z=rand()*layout.height,x=riverX(layout,z)+(rand()-.5)*13.6;
    for(let i=0;i<7;i++)gravel(x+(rand()-.5)*1.9,z+(rand()-.5)*2.33,
      .049+rand()**2*.208);
  }
  const [left,right]=riverBounds(layout);
  const mask=shoreMask(stones,mobile,left,right-left,layout.height);
  const uniforms={riverTime:{value:0},shore:{value:mask},grain:{value:grain},
    shoreRect:{value:new T.Vector3(left,right-left,layout.height)},
    shallow:{value:new T.Vector2(-100,-1)}};
  const build=stoneBuilder(bed,mobile);
  for(const b of stones)build(b,positions,indices,colors);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  const mat=new T.MeshLambertMaterial({vertexColors:true});
  mat.customProgramCacheKey=()=> 'river-stone';
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    const vary='varying vec3 cobble;\n';
    shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncobble=position;');
    shader.fragmentShader=vary+'uniform sampler2D grain;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 uv=vec2(cobble.x+.46*cobble.z,cobble.y+.36*cobble.z-.07*cobble.x);
        vec3 rock=texture2D(grain,uv*vec2(.44,.82)).rgb;
        float fault=cobble.y+.18*cobble.x-.09*cobble.z+.103*rock.r+.023*rock.g;
        float vein=abs(fract(fault*3.3)-.5);
        float strata=(1.-smoothstep(.009,.055,vein))*smoothstep(.43,.68,rock.r);
        float value=.996+.45*(rock.r-.5)+.23*(rock.g-.5)+.12*(rock.b-.5);
        diffuseColor.rgb*=value;
        diffuseColor.rgb+=vec3(.17,.135,.09)*strata;
        float wet=1.-smoothstep(-.69,-.61,cobble.y+.036*(rock.r-.5));
        diffuseColor.rgb*=mix(vec3(1.),vec3(.50,.61,.69),wet);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.043,.186,.174),.53*smoothstep(.70,1.5,-cobble.y));
      `).replace('#include <normal_fragment_maps>',`
        vec3 face=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        normal=normalize(mix(normal,face,.19)+vec3(.035*rock.g,.045*rock.b,.035*rock.r));
      `);
  };
  const rock=new T.Mesh(geo,effects?effects.cobbles(mat,grain):mat);
  rock.name='River_Cobbles';rock.receiveShadow=rock.castShadow=true;
  rock.userData.anchors=banks.length;rock.userData.stones=stones.length;
  scene.add(rock);
  return uniforms;
}
