import {random} from '../random.ts';
import {effects} from '../../gpu/effects.ts';
import * as T from '../../vendor/three.module.min.js';
import {paperWidth,paperHeight} from './paper-art.ts';

const {sin,cos,PI,abs,min,max}=Math;
const ratio=paperHeight/paperWidth;
// UVs follow the two creases painted on the original sheet.
const seams=[0,468/paperWidth,992/paperWidth,1];
const steps=32,cols=3*steps,rows=24;

// Pack a tile of pressed fibres into one linear texture: tangent normal in
// RGB and local ink absorption in A. All detail is fixed to the paper UVs.
function paperFibre(){
  const n=512,mask=n-1,heights=new Float32Array(n*n);
  const rand=random(3527);
  const at=(x:number,y:number)=>(x&mask)+n*(y&mask);
  for(let i=0;i<heights.length;i++)heights[i]=rand()-.5;
  for(let i=0;i<14500;i++){
    const angle=PI*rand(),dx=cos(angle),dy=sin(angle);
    const length=3+rand()**3*17,value=(rand()-.52)*2.5;
    const x=rand()*n,y=rand()*n;
    for(let j=0;j<length;j++){
      const bend=.72*sin(j*.32);
      heights[at(x+j*dx-bend*dy,y+j*dy+bend*dx)]+=value*sin(PI*j/length);
    }
  }
  const bytes=new Uint8ClampedArray(n*n*4);
  for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++,i++){
    const u=heights[at(x-1,y)]-heights[at(x+1,y)];
    const v=heights[at(x,y-1)]-heights[at(x,y+1)];
    const k=127/Math.sqrt(9+u*u+v*v);
    bytes[i*4]=128+k*u;bytes[i*4+1]=128+k*v;
    bytes[i*4+2]=128+k*3;bytes[i*4+3]=128+heights[i]*85;
  }
  const tex=new T.DataTexture(new Uint8Array(bytes.buffer),n,n);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(2.25,2.25*ratio);
  tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;
  tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
  return tex;
}

function parchment(map:T.Texture,grain:T.Texture,pointer:T.CanvasTexture,pin:T.Vector4){
  const mat=new T.MeshStandardMaterial({map,vertexColors:true,side:T.DoubleSide,alphaTest:.45,
    normalMap:paperFibre(),normalScale:new T.Vector2(.55,.55),roughness:.97,metalness:0});
  if(effects)return effects.paper(mat,grain,pointer,pin,paperWidth,paperHeight);
  mat.customProgramCacheKey=()=> 'valley-parchment';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.grain={value:grain};
    shader.uniforms.paperPointer={value:pointer};
    shader.uniforms.paperPin={value:pin};
    shader.fragmentShader='uniform sampler2D grain, paperPointer;\nuniform vec4 paperPin;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      // Inverse-rotate the ink in paper pixel space, before lighting and
      // crease shadows, so the arrow stays attached even on a turning leaf.
      vec2 offset=vec2(vMapUv.x,1.-vMapUv.y)*vec2(${paperWidth}.,${paperHeight}.)-paperPin.xy;
      vec2 localInk=mat2(paperPin.z,-paperPin.w,paperPin.w,paperPin.z)*offset;
      vec4 arrow=texture2D(paperPointer,.5+localInk*vec2(1.,-1.)/float(textureSize(paperPointer,0).x));
      diffuseColor.rgb=mix(diffuseColor.rgb,arrow.rgb,arrow.a);
      if (!gl_FrontFacing) diffuseColor.rgb = vec3(.80,.52,.235);
      vec3 pulp=texture2D(grain,vMapUv*vec2(1.6,1.)).rgb-.5;
      float fibre=texture2D(normalMap,vNormalMapUv).a-.5;
      diffuseColor.rgb*=1.+dot(pulp,vec3(.18,.32,.25))+.52*fibre;
    `).replace('#include <opaque_fragment>',`
      // Warm indirect scatter keeps thin paper readable in deep shade.
      // The standard lighting term still carries sun, rim and cast shadows.
      float facing=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      vec3 bounce=vec3(.50,.475,.435)*(.65+.35*facing);
      outgoingLight=.49*outgoingLight+diffuseColor.rgb*bounce;
      #include <opaque_fragment>
    `);
  };
  return mat;
}

// The front is one indexed mesh. Adjacent pages share both their hinge
// vertices and UVs, including during the staggered turns.
export function foldedSheet(map:T.Texture,grain:T.Texture,pointer:T.CanvasTexture){
  const geo=new T.PlaneGeometry(1,ratio,cols,rows);
  const {position:pos,uv}=geo.attributes;
  if(pos instanceof T.BufferAttribute)pos.setUsage(T.DynamicDrawUsage);
  const colors=new T.Float32BufferAttribute(new Float32Array(pos.count*3),3);
  geo.setAttribute('color',colors);
  const pin=new T.Vector4();
  const paper=new T.Mesh(geo,parchment(map,grain,pointer,pin));
  paper.name='FoldedPaperMap';paper.frustumCulled=false;
  paper.receiveShadow=paper.castShadow=true;
  const shape:{k:number;u:number;v:number;side:number;d:number;z:number;shade:number}[]=[];
  for(let i=0;i<=cols;i++){
    const panel=min(2,Math.floor(i/steps)),q=i/steps-panel;
    const u=T.MathUtils.lerp(seams[panel],seams[panel+1],q);
    const side=panel-1,hinge=side<0?seams[1]:seams[2];
    const d=side?abs(u-hinge):0;
    const crease=Math.exp(-min(abs(u-seams[1]),abs(u-seams[2]))*74);
    for(let j=0;j<=rows;j++){
      const k=i+(cols+1)*j,v=j/rows;
      uv.setXY(k,u,1-v);
      // Alternating valley and mountain folds, a sag between the hands
      // and rolled corners. Wrinkles are shallow enough to preserve ink.
      const edge=max(0,(abs(u-.5)-.371)/.129);
      const corner=edge*edge*(.012+.020*cos(v*6+side));
      const ripple=.003*sin(31*u+4*v)+.002*sin(54*u-12*v)+.0018*sin(20*v+6*u);
      const z=.012*sin(PI*q)*(panel===1?-1:1)+.008*crease+corner+ripple-.013*sin(PI*v);
      shape.push({k,u,v,side,d,z,shade:1-.21*crease-.10*edge});
    }
  }
  function fold(left:number,right:number){
    for(const {k,u,v,side,d,z,shade} of shape){
      const amount=side<0?left:right;
      const turn=side?(1-amount)*(side<0?2.82:3.05):0;
      const curl=sin(PI*amount);
      const angle=turn+curl*(.25*(v-.5)-.26*sin(PI*d*3));
      const light=shade*(1-(d ? .15*(1-amount)+.16*curl*sin(PI*d*3) : 0));
      pos.setXYZ(k,u-.5+side*d*(cos(angle)-1),(.5-v)*ratio,z-d*sin(angle));
      colors.setXYZ(k,light,light,light);
    }
    pos.needsUpdate=colors.needsUpdate=true;
    geo.computeVertexNormals();
  }
  return {paper,fold,pin};
}
