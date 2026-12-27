import type {Barrier} from '../../../packages/gameplay/forest-sync.ts';
import {effects} from '../../gpu/effects.ts';
import * as T from '../../vendor/three.module.min.js';

const {sin,cos,abs,min,max,PI}=Math;
const {smoothstep}=T.MathUtils;

// Cut shallow planes into a rounded core, easing the lips like worn granite.
// The three colours and cuts belong to the bridge and do not change on reset.
const quarries:Record<string,[number,number]>={
  U:[0x958e83,.36],
  M:[0x948174,2.15],
  S:[0x7d8687,4.37]
};
function carve(radius:number,bridge:string){
  const [tint,seed]=quarries[bridge]??quarries.U;
  const cuts=Array.from({length:17},(_,i)=>{
    const y=(i+.5)*2/17-1,r=Math.sqrt(1-y*y),a=2.4*i+seed;
    return [r*cos(a),y,r*sin(a),.938+.034*sin(11.2*i+seed)];
  });
  const position:number[]=[],colour:number[]=[],geology:number[]=[],faces:number[]=[];
  const rgb=new T.Color();
  // Each ring revolves in the YZ plane. Keep both the outer envelope
  // (ground) and the centre line (middle rake tooth) of the actual mesh.
  const slices=80,rows=40;
  const outer=new Float32Array(slices),middle=new Float32Array(slices);
  for(let j=0;j<=rows;j++){
    const lat=PI*j/rows,x=cos(lat);
    for(let i=0;i<(j===0||j===rows?1:slices);i++){
      const a=2*PI*i/slices,y=sin(lat)*cos(a),z=sin(lat)*sin(a);
      const ridge=sin(x*4.9+z*3.8+seed)*cos(y*5.6+z*2.9);
      const flake=sin(14*x+5*y+seed)*sin(11*z-7*y+3*x);
      const bed=.86*y-.32*z+.36*x+.066*ridge+.022*flake+.1*sin(seed);
      const fault=.59*z+.67*x+.29*y+.067*sin(7*y+seed)+.016*flake-.25;
      const seam=1-smoothstep(abs(bed+.17),.005,.097);
      const split=(1-smoothstep(abs(fault),0,.078))*smoothstep(bed,-.64,.04);
      const moss=.89*y+.16*z+.17*cos(7*z+seed)*sin(4*x-3*y)+.108*ridge+.084*flake+.14*split;
      let r=1+.032*ridge+.012*flake+.013*sin(seed+8*z-4*y);
      for(const [u,v,w,d] of cuts){
        const dot=u*x+v*y+w*z;
        if(dot<.81)continue;
        const cap=d/dot+.007*ridge+.002*flake;
        r=min(r,cap)-max(0,.046-abs(r-cap))**2/.184;
      }
      r=radius*(r-.026*seam-.032*split+.021*smoothstep(moss,.42,.76));
      position.push(r*x,r*y,r*z);
      rgb.setHex(tint).multiplyScalar(1+.14*ridge+.075*flake-.26*seam-.32*split);
      colour.push(rgb.r,rgb.g,rgb.b);
      geology.push(bed,fault,moss);
      outer[i]=max(outer[i],r*sin(lat));
      if(j===rows/2)middle[i]=r;
    }
  }
  // Weld the longitude seam and poles. Normals are continuous as it rolls.
  const vertex=(j:number,i:number)=>j===0?0:j===rows?position.length/3-1:1+(j-1)*slices+i%slices;
  for(let j=0;j<rows;j++)for(let i=0;i<slices;i++){
    const a=vertex(j,i),b=vertex(j+1,i),c=vertex(j+1,i+1),d=vertex(j,i+1);
    if(j<rows-1)faces.push(a,b,c);
    if(j>0)faces.push(a,c,d);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colour,3));
  geo.setAttribute('geology',new T.Float32BufferAttribute(geology,3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return {geo,outer,middle};
}

export function granite(grain:T.Texture){
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.96});
  if(effects)return effects.granite(material,grain);
  material.customProgramCacheKey=()=> 'rolling-granite';
  material.onBeforeCompile=shader=>{
    shader.uniforms.grain={value:grain};
    const vary='varying vec3 rockPos, beds; varying float stoneY;\n';
    shader.vertexShader=vary+'attribute vec3 geology;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      rockPos=position;
      beds=geology;
      stoneY=(mat3(modelMatrix)*position).y;
    `);
    // Use the valley's tile in three object-space planes. Quartz, moss,
    // lichen and chips stay on the same side of the rock when it turns.
    shader.fragmentShader=vary+'uniform sampler2D grain;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 p=rockPos;
        vec3 weights=p*p/dot(p,p);
        vec4 stone=texture2D(grain,p.zy*.93)*weights.x+
          texture2D(grain,p.xz*.93)*weights.y+texture2D(grain,p.xy*.93)*weights.z;
        vec4 speck=texture2D(grain,vec2(p.x-.74*p.z,p.y+.62*p.z)*1.94);
        float strata=beds.x+(stone.r-.5)*.12+(stone.g-.5)*.072;
        float crack=beds.y+(stone.g-.5)*.13+(stone.b-.5)*.027;
        float edge=max(.002,fwidth(strata)*.75);
        float split=(1.-smoothstep(.002,.009+edge,abs(crack)))*smoothstep(-.62,.06,strata);
        float groove=(1.-smoothstep(.001,.011+edge,abs(strata+.17)))*smoothstep(.25,.6,stone.r);
        float vein=1.-smoothstep(.004,.015+edge,abs(strata-.137+.065*(stone.r-.5)));
        vein+=.6*(1.-smoothstep(.001,.006+edge,abs(strata-.085)));
        vein*=smoothstep(.34,.61,stone.g);
        float patchLevel=beds.z+(stone.r-.5)*.59+(stone.g-.5)*.47+(stone.b-.5)*.14+(speck.g-.5)*.15;
        float blur=.048+.55*fwidth(patchLevel);
        float moss=smoothstep(.575-blur,.575+blur,patchLevel);
        float lichen=smoothstep(.65,.72,speck.r+.24*(stone.b-.5))*smoothstep(.37,.58,stone.g);
        float lightness=.99+.71*(stone.r-.5)+.47*(stone.g-.5)+.24*(stone.b-.5)+.15*(speck.b-.5);
        vec3 base=diffuseColor.rgb*lightness*mix(vec3(.71,.81,.94),vec3(1.14,1.025,.92),smoothstep(.29,.65,stone.r));
        base*=.9+.1*smoothstep(-.19,-.15,strata);
        base=mix(base,vec3(.69,.58,.43),.56*vein);
        base*=1.-.52*max(split,groove);
        base=mix(base,vec3(.48,.42,.19),.76*lichen);
        vec3 cushion=mix(vec3(.043,.067,.022),vec3(.28,.37,.084),smoothstep(.39,.93,patchLevel+.74*(stone.g-.5)));
        base*=1.-.30*smoothstep(.42,.57,patchLevel);
        diffuseColor.rgb=mix(base,cushion*(.66+.68*speck.b),moss);
        diffuseColor.rgb*=.46+.54*smoothstep(-.76,-.5,stoneY);
        float relief=.004*stone.g+.001*speck.b+.004*smoothstep(.44,.76,patchLevel)
          -.002*smoothstep(.0,.035,.035-min(abs(crack),abs(strata+.17)));
      `).replace('#include <normal_fragment_maps>',`
        vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
        vec3 u=cross(dy,normal),v=cross(normal,dx);
        float area=dot(dx,u);
        vec3 slope=dFdx(relief)*u+dFdy(relief)*v;
        normal=normalize(normal-sign(area)*slope/max(abs(area),1e-8));
      `);
  };
  return material;
}

export function rollingStone(w:Barrier,material:T.Material){
  const {geo,outer,middle}=carve(w.radius,w.bridge);
  const mesh=new T.Mesh(geo,material);
  mesh.name='RollingStone_'+w.bridge;
  mesh.castShadow=mesh.receiveShadow=true;
  // The centre tooth reaches 1.60 m from the bear, 22 cm short of the axle.
  const stop=w.bridge==='S'?-.22:.22;
  let angle:number|undefined,base=0,top=0;
  function place(ground:number){
    const roll=w.roll||0;
    if(angle!==roll){
      angle=mesh.rotation.x=roll;
      base=top=0;
      let y0=middle[0]*cos(roll),z0=middle[0]*sin(roll);
      for(let i=1;i<=outer.length;i++){
        const k=i%outer.length,a=roll+2*PI*k/outer.length;
        const y=middle[k]*cos(a),z=middle[k]*sin(a);
        base=max(base,-outer[k]*cos(a));
        if((z0>stop)!==(z>stop))top=max(top,y0+(y-y0)*(stop-z0)/(z-z0));
        y0=y;z0=z;
      }
    }
    mesh.position.set(w.x-96,ground+base-.018,w.y-64);
    return mesh.position.y+top-.01;
  }
  return {mesh,place};
}
