import * as T from '../../vendor/three.module.min.js';
import {effects} from '../../gpu/effects.ts';
import type {Skin} from '../model.ts';

export interface Cut {
  dye:number;hip:number;waist:number;cuff:number;edge:number;fade:number;
}

export function insetMask(body:Skin,wearing:{value:boolean}){
  if(effects)body.material=effects.inset(body.material,wearing);
  else{
    body.material.customProgramCacheKey=()=> 'doudou-denim-inset';
    body.material.onBeforeCompile=shader=>{
      shader.uniforms.wearingDenim=wearing;
      shader.vertexShader='attribute float denimInset; varying float covered;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\ncovered=denimInset;');
      shader.fragmentShader='uniform bool wearingDenim; varying float covered;\n'+shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(wearingDenim && covered>0.)discard;');
    };
  }
}

export function denimMaterial(id:number,cut:Cut){
  const {dye,waist,cuff,edge,fade}=cut;
  const mat=new T.MeshStandardMaterial({color:dye,roughness:.86,side:T.DoubleSide});
  if(effects)return effects.jeans(mat,id,cut);
  // Bind-space twill, rubbed edges and double seams. Fade the weave
  // under minification so the fabric doesn't shimmer on the run.
  mat.customProgramCacheKey=()=> 'doudou-jeans-'+id;
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec3 cutPoint; varying vec3 cloth;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\ncloth=cutPoint;');
    shader.fragmentShader='varying vec3 cloth;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float u=abs(cloth.x), y=cloth.y;
      float belt=${waist.toFixed(3)}-.12*cloth.z*cloth.z;
      float hem=${cuff.toFixed(3)};
      float top=belt-y, bottom=y-hem;
      float edge=${edge.toFixed(3)};
      float grit=cloth.x*.9+cloth.z*.74;
      float twill=grit*165.+y*223.;
      float thread=(.105*sin(twill*6.283)+.05*sin(1557.*y))*(1.-smoothstep(.18,.79,fwidth(twill)));
      float aa=max(.001,fwidth(y)*.7);
      if(top<0. || bottom<0.)discard;
      vec3 base=diffuseColor.rgb;
      float worn=smoothstep(.115,.365,-cloth.z)*(.65+.23*sin(23.*u-1.5)+.08*sin(127.*grit));
      diffuseColor.rgb=base*(.92+thread+worn*.49+.035*sin(421.*y+22.*sin(8.*grit)));
      float band=${id===2?'.091':'.057'};
      if(top<band) diffuseColor.rgb*=.67;
      if(top<band && abs(u-.18)<.013) diffuseColor.rgb=base*1.38;
      if(bottom<edge) diffuseColor.rgb=base*${fade.toFixed(2)}*(1.+thread);
      float line=min(abs(bottom-edge),min(abs(top-.009),abs(top-band)));
      if(cloth.z<-.19 && y> .616 && top>band){
        float back=abs(top-band-.048+.16*u);
        line=min(line,min(back,abs(u-.005)));
        diffuseColor.rgb*=.7+.3*smoothstep(.0,.018,min(u,back));
        ${id===2?`vec2 q=vec2(u-.148,y-.838);
        float pocket=max(abs(q.x)-.084,max(q.y-.088,-q.y-.083+.36*abs(q.x)));
        if(pocket<.0)diffuseColor.rgb=base*(1.17+thread);
        line=min(line,abs(pocket));`:''}
      }
      // Stretched stitches should still be thread-width on screen.
      float width=min(.0014,fwidth(line)*.65);
      float stitch=1.-smoothstep(width,width+min(aa,width+.0001),line);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.58,.36,.14),stitch*min(.77,.0035/aa));
    `);
  };
  return mat;
}
