import type {FaceArt} from './face-art.ts';
import type {Studio} from '../data/scene-types.ts';
import {preparePrograms} from '../render/compile-programs.ts';
import * as T from '../vendor/three.module.min.js';

export type Panel='top'|'bottom';
type Corner=[number,number];
const width=1527,height=1079;
const screens:Record<Panel,[number,Corner,Corner,Corner,Corner]>={
  top:[570,[641,99],[1220,86],[1235,431],[617,443]],
  bottom:[510,[390,604],[1046,580],[1125,919],[320,947]],
};

// One homography for the live LCD, DOM hit targets and relative drag motion.
// The four corners in studio.gd are in the original illustration's pixels.
export function panelTransform(layer:Panel){
  const [h,[x,y],[x1,y1],[x2,y2],[x3,y3]]=screens[layer];
  const a=x1-x2,b=y1-y2,c=x3-x2,d=y3-y2;
  const u=x-x1+x2-x3,v=y-y1+y2-y3,det=a*d-b*c;
  const g=(u*d-v*c)/det,k=(a*v-b*u)/det;
  const forward=new T.Matrix3().set(
    x1*(1+g)-x,x3*(1+k)-x,x,
    y1*(1+g)-y,y3*(1+k)-y,y,
    g,k,1);
  const back=forward.clone().invert();
  const [A,B,C,D,E,F]=forward.elements;
  const css='matrix3d('+[A/1000,B/1000,0,C/1000,D/h,E/h,0,F/h,0,0,1,0,x,y,0,1].join(',')+')';
  const point=(x:number,y:number)=>{
    const p=new T.Vector3(x,y,1).applyMatrix3(back);
    return [1000*p.x/p.z,h*p.y/p.z];
  };
  // display.gd gives each screen an extra ten pixels for the ink mask.
  const left=Math.min(x,x1,x2,x3)-10,top=Math.min(y,y1,y2,y3)-10;
  const w=Math.max(x,x1,x2,x3)+10-left,bh=Math.max(y,y1,y2,y3)+10-top;
  const unproject=back.clone().multiply(new T.Matrix3().set(w,0,left,0,bh,top,0,0,1));
  return {css,point,unproject,box:[left+w/2,top+bh/2,w,bh] as const,
    rectUV:new T.Vector4(left/width,top/height,w/width,bh/height)};
}

const vertexShader=`
  precision highp float;
  uniform mat4 projectionMatrix, modelViewMatrix;
  in vec3 position;
  in vec2 uv;
  out vec2 UV;
  void main(){
    UV=vec2(uv.x,1.-uv.y);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;

// Run the original canvas-item shader bodies. Godot sampler hints and uniform
// initializers belong to the texture/material setup on the WebGL side.
function glsl(source:string){
  return source.replace(/^(?:shader_type|render_mode)[^;]*;/gm,'')
    .replace(/^(uniform\s+\w+\s+\w+)\s*[:=][^;]*;/gm,'$1;')
    .replace(/\bfragment\s*\(/,'main(')
    .replace(/\bFRAGCOORD\b/g,'gl_FragCoord');
}

function displayShader({display,lens}:Studio['shaders']){
  // The model render target has bottom-left UVs and premultiplied edges.
  // Compose the original lens effect under the buttons at each LCD sample.
  const model=glsl(lens)
    .replace('void main()', 'vec4 lens(vec2 UV)')
    .replace('texture(TEXTURE,UV)','texture(avatar,vec2(UV.x,1.-UV.y))')
    .replace('model.rgb*model.a','model.rgb')
    .replace('COLOR=','return ');
  return `
    uniform sampler2D avatar;
    const vec2 TEXTURE_PIXEL_SIZE=1./vec2(920.,570.);
    ${model}
    vec4 panel(vec2 p);
    ${glsl(display).replace(/texture\(TEXTURE,/g,'panel(')}
    vec4 panel(vec2 p){
      vec4 controls=texture(TEXTURE,p);
      if(!upper||p.x<.04||p.x>.96)return controls;
      vec4 bean=lens(vec2((p.x-.04)/.92,p.y));
      return controls+vec4(bean.rgb*bean.a,bean.a)*(1.-controls.a);
    }`;
}

export function createHandheld(renderer:T.WebGLRenderer,assets:Pick<Studio,'shaders'> & Pick<FaceArt,'caseImage'|'coinImage'>,
  layers:Record<Panel|'keys'|'marquee',HTMLCanvasElement>,avatarTexture:T.Texture){
  const scene=new T.Scene(),camera=new T.OrthographicCamera(0,width,0,-height,.1,2);
  camera.position.z=1;
  const plane=new T.PlaneGeometry(),textures:T.Texture[]=[],materials:T.RawShaderMaterial[]=[];
  function texture(image:HTMLImageElement|HTMLCanvasElement,mipmaps=false){
    const map=new T.Texture(image);
    map.minFilter=mipmaps?T.LinearMipmapLinearFilter:T.LinearFilter;
    map.generateMipmaps=mipmaps;
    map.flipY=false;
    map.premultiplyAlpha=true;
    map.needsUpdate=true;
    textures.push(map);
    return map;
  }
  const art=texture(assets.caseImage),top=texture(layers.top),bottom=texture(layers.bottom);
  const keys=texture(layers.keys),letters=texture(layers.marquee);
  const {shaders}=assets;
  const full=[width/2,height/2,width,height] as const;
  const copy='void main(){ COLOR=texture(TEXTURE,UV); }';
  function layer<V extends Record<string,unknown>>([cx,cy,w,h]:readonly [number,number,number,number],
      source:string,values:V,tilt=0,premultipliedAlpha=false){
    const uniforms=Object.fromEntries(Object.entries(values).map(([name,value])=>[name,{value}])) as {[K in keyof V]:T.IUniform<V[K]>};
    const material=new T.RawShaderMaterial({
      glslVersion:T.GLSL3,vertexShader,depthTest:false,depthWrite:false,
      transparent:true,premultipliedAlpha,uniforms,
      fragmentShader:`
        precision highp float;
        precision highp sampler2D;
        in vec2 UV;
        out vec4 COLOR;
        uniform sampler2D TEXTURE;
        ${source}`
    });
    materials.push(material);
    const mesh=new T.Mesh(plane,material);
    mesh.position.set(cx,-cy,0);
    mesh.rotation.z=-tilt;
    mesh.scale.set(w,h,1);
    mesh.renderOrder=scene.children.length;
    scene.add(mesh);
    return uniforms;
  }

  layer(full,copy,{TEXTURE:art},0,true);
  const coin=layer([423,187.5,178,178],glsl(shaders.coin),{
    art:texture(assets.coinImage,true),extent:new T.Vector2(178,178),turn:new T.Vector2(),power:0,gleam:0
  });
  const marquee=layer([443,327,376,148],glsl(shaders.marquee),{
    TEXTURE:letters,art,origin:new T.Vector2(443,327),extent:new T.Vector2(376,148),tilt:-.034,elapsed:0
  },-.034);
  const display=displayShader(shaders);
  const panels=(['top','bottom'] as const).map(name=>{
    const {box,unproject,rectUV}=panelTransform(name),upper=name==='top';
    return layer(box,display,{TEXTURE:upper?top:bottom,case_art:art,avatar:avatarTexture,
      unproject,rect_uv:rectUV,upper,elapsed:0,zoom_amount:0,pixel_strength:1});
  });
  layer(full,copy,{TEXTURE:keys},0,true);
  // Keep the paper grain on the illustrated case, off the game behind it.
  layer(full,glsl(shaders.paper).replace('void main()', 'void paper()')+
    'void main(){ paper(); COLOR.a*=texture(TEXTURE,UV).a; }',{TEXTURE:art});

  return {
    prepare:()=>preparePrograms(renderer,scene,camera),
    render(seconds:number,dirty:boolean,zoom:number){
      if(dirty)top.needsUpdate=bottom.needsUpdate=keys.needsUpdate=true;
      const powered=seconds-1.46, t=Math.max(powered,0)%3.85;
      const idle=Math.max(0,(t-2.24)/(3.85-2.24)),tau=2*Math.PI;
      const angle=tau*T.MathUtils.smoothstep(t,0,2.24)+.28*Math.sin(tau*idle)*Math.sin(Math.PI*idle);
      coin.turn.value.set(Math.cos(angle),Math.sin(angle));
      coin.power.value=T.MathUtils.smoothstep(powered,0,.23);
      coin.gleam.value=3.2*T.MathUtils.smoothstep(idle,.1,.95)-1.6;
      marquee.elapsed.value=powered;
      for(const panel of panels){
        panel.elapsed.value=seconds;
        panel.zoom_amount.value=zoom;
      }
      renderer.setRenderTarget(null);
      renderer.render(scene,camera);
    },
    destroy(){
      for(const material of materials)material.dispose();
      for(const map of textures)map.dispose();
      plane.dispose();
    }
  };
}
