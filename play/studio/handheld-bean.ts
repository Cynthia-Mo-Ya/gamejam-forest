import type {FaceArt} from './face-art.ts';
import type {Face} from '../../packages/gameplay/face-config.ts';
import type {Studio} from '../data/scene-types.ts';
import {nosePlacement} from './nose-placement.ts';
import {preparePrograms} from '../render/compile-programs.ts';
import * as T from '../vendor/three.module.min.js';
import {expressionIds,skinColor} from '../../packages/gameplay/face-config.ts';

// The illustrated handheld uses the original 390-triangle display mesh.
// Smooth coincident normals without changing the source geometry or topology.
export function displayMesh(source:T.BufferGeometry){
  const geometry=source.clone(),{position,normal}=geometry.attributes;
  const sums=new Map<string,T.Vector3>(),vertex=new T.Vector3(),v=new T.Vector3(),normals:T.Vector3[]=[];
  for(let i=0;i<position.count;i++){
    vertex.fromBufferAttribute(position,i).multiplyScalar(1000).round();
    const key=vertex.x+','+vertex.y+','+vertex.z;
    let sum=sums.get(key);
    if(!sum)sums.set(key,sum=new T.Vector3());
    normals.push(sum.add(v.fromBufferAttribute(normal,i)));
  }
  for(const value of sums.values())value.normalize();
  const data=new Float32Array(position.count*3);
  for(let i=0;i<normals.length;i++)normals[i].toArray(data,i*3);
  geometry.setAttribute('normal',new T.BufferAttribute(data,3));
  return geometry;
}

// Use the Godot shader bodies verbatim. VERTEX and NORMAL refer to model
// space in vertex() and view space in fragment(), just as in avatar.gd.
function material(shaders:Studio['shaders'],name:'body'|'outline',uniforms:Record<string,T.IUniform<unknown>>,side:T.Side){
  const source=shaders[name]
    .replace(/^(shader_type|render_mode).*$/gm,'')
    .replace(/#include "res:\/\/model\/(ink|nose)\.gdshaderinc"/g,(_,id)=>shaders[id])
    .replace(/^(uniform \w+ \w+)\s*[:=][^;]*;/gm,'$1;');
  const [header,vertex,fragment]=source.split(/void (?:vertex|fragment)\(\)\s*\{/);
  // The outline is flat ink. Only the body needs interpolated positions
  // and normals, which otherwise trigger linker diagnostics on mobile.
  const shaded=name==='body';
  const varyings=shaded?'varying vec3 viewVertex, viewNormal;\n':'';
  return new T.ShaderMaterial({
    uniforms,side,toneMapped:false,
    vertexShader:varyings+(header.match(/varying [^;]+;/g)||[]).join('\n')+`
      void main(){
        vec3 VERTEX=position, NORMAL=normal;
        ${vertex.slice(0,vertex.lastIndexOf('}'))}
        vec4 positionVS=modelViewMatrix*vec4(VERTEX,1.);
        ${shaded?'viewVertex=positionVS.xyz; viewNormal=normalize(normalMatrix*NORMAL);':''}
        gl_Position=projectionMatrix*positionVS;
      }`,
    fragmentShader:varyings+header+`
      void main(){
        ${shaded?'vec3 VERTEX=viewVertex, NORMAL=viewNormal;':''}
        vec3 ALBEDO;
        ${fragment.slice(0,fragment.lastIndexOf('}'))}
        gl_FragColor=vec4(ALBEDO,1.);
      }`
  });
}

function atlas(image:HTMLImageElement){
  const texture=new T.Texture(image);
  texture.flipY=false;
  texture.generateMipmaps=false;
  texture.minFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

function uniforms(art:FaceArt){
  return {
    atlas:{value:atlas(art.base)},extra_atlas:{value:atlas(art.extra)},
    brows:{value:new T.Vector4()},lips:{value:new T.Vector4()},
    eyes_box:{value:new T.Vector4()},mouth_box:{value:new T.Vector4()},nose_box:{value:new T.Vector4()},
    extra_eyes:{value:false},extra_mouth:{value:false},nose_id:{value:0},skin_rgb:{value:new T.Color()}
  };
}

function expression(u:ReturnType<typeof uniforms>,art:FaceArt,face:Face){
  const e=expressionIds.eyes.indexOf(face.eyes),m=expressionIds.mouth.indexOf(face.mouth),n=face.nose-1;
  const [dx,dy,s]=face.face;
  function place(box:T.IUniform<T.Vector4>,[px,py,ps]:Face['face'],x:number,y:number,w:number,h:number){
    box.value.set(x*s+(dx+px*s)*.001,.254+(y-.254)*s+(dy+py*s)*.001,w*s*ps,h*s*ps);
  }
  function sheet(region:T.IUniform<T.Vector4>,box:T.IUniform<T.Vector4>,part:Face['face'],row:FaceArt['eyes'][number]){
    region.value.fromArray(row);
    place(box,part,0,row[5],row[4],row[4]*row[3]/row[2]);
  }
  u.skin_rgb.value.set(skinColor(face)).convertLinearToSRGB();
  u.extra_eyes.value=e>=6;
  u.extra_mouth.value=m>=6;
  sheet(u.brows,u.eyes_box,face.upper,art.eyes[e]);
  sheet(u.lips,u.mouth_box,face.lower,art.mouths[m]);
  u.nose_id.value=n;
  const {x,y,width,height}=nosePlacement(e,n);
  place(u.nose_box,face.nose_transform,x,y,width,height);
}

export function createBean(renderer:T.WebGLRenderer,assets:Studio,art:FaceArt){
  const scene=new T.Scene(),rig=new T.Group();
  const width=920,height=570,unit=1.21496/510;
  const target=new T.WebGLRenderTarget(width,height,{samples:4});
  const camera=new T.OrthographicCamera(-width*unit/2,width*unit/2,height*unit/2,-height*unit/2,.1,10);
  const geometry=displayMesh(assets.geometry);
  const u=uniforms(art);
  const body=material(assets.shaders,'body',u,T.FrontSide);
  const outline=material(assets.shaders,'outline',{},T.BackSide);
  scene.add(rig);
  for(const mat of [body,outline]){
    const mesh=new T.Mesh(geometry,mat);
    // Native +Z is up and +Y is the face. Drop the GLB's import transform.
    mesh.matrixAutoUpdate=false;
    mesh.matrix.set(-.01,0,0,-.0325, 0,0,.01,.0378, 0,.01,0,0, 0,0,0,1);
    rig.add(mesh);
  }
  const clearColor=new T.Color();
  function render(face:Face,angle:number,zoom:number,bounce:number){
    expression(u,art,face);
    rig.rotation.y=angle;
    rig.scale.set(1+.028*bounce,1-.025*bounce,1+.025*bounce);
    camera.position.set(0,T.MathUtils.lerp(.6075,.924,zoom),4);
    camera.zoom=1/T.MathUtils.lerp(1,1/1.93,zoom);
    camera.updateProjectionMatrix();

    const previous=renderer.getRenderTarget(),alpha=renderer.getClearAlpha();
    const layer=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel();
    renderer.getClearColor(clearColor);
    try{
      renderer.setRenderTarget(target);
      renderer.setClearColor(0,0);
      if(!renderer.autoClear)renderer.clear();
      renderer.render(scene,camera);
    }finally{
      renderer.setRenderTarget(previous,layer,level);
      renderer.setClearColor(clearColor,alpha);
    }
  }
  function destroy(){
    u.atlas.value.dispose();u.extra_atlas.value.dispose();
    body.dispose();outline.dispose();geometry.dispose();target.dispose();
  }
  const prepare=()=>preparePrograms(renderer,scene,camera,scene,target);
  return {texture:target.texture,render,destroy,prepare};
}
