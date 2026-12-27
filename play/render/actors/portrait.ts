import type {FacePainter} from '../../studio/face-art.ts';
import type {Face} from '../../../packages/gameplay/face-config.ts';
import type {Skin} from '../model.ts';
import {effects} from '../../gpu/effects.ts';
import * as T from '../../vendor/three.module.min.js';
import {skinColor} from '../../../packages/gameplay/face-config.ts';
import {defeatExpression,drawDefeatFace} from './defeat-face.ts';

// Project the ink in the rig's bind pose. The head and chest can then bend
// together without a floating decal or a second face on the back of the head.
export function bindFace(body:Skin,canvas:HTMLCanvasElement){
  const {geometry}=body;
  // A geometry bounding box also contains the stretched rescue shape.
  // Project the ink against the original vertices, even during a bounce.
  const bounds=new T.Box3().setFromBufferAttribute(geometry.attributes.position as T.BufferAttribute);
  const height=bounds.max.y-bounds.min.y;
  const ink=new T.CanvasTexture(canvas);
  ink.colorSpace=T.SRGBColorSpace;
  // Soft bounced light under a cab roof. Apply it after the ink so that
  // the eyes and mouth retain their own colours in deep shade.
  const cabFill=body.userData.cabFill={value:0};

  // The waist already has a cutout for the jeans. Keep its shader patch.
  if(effects)body.material=effects.face(body.material,height,ink,cabFill);
  const {material}=body;
  if(!effects){
    const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>key+'-face';
    material.onBeforeCompile=(shader,renderer)=>{
      previous.call(material,shader,renderer);
      shader.uniforms.faceInk={value:ink};
      shader.uniforms.cabFill=cabFill;
      shader.uniforms.bodyHeight={value:height};
      shader.vertexShader='uniform float bodyHeight; varying vec3 faceUV;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>',`
        #include <begin_vertex>
        faceUV.xy=vec2(.5,1.)+vec2(position.x,position.y-bodyHeight)/(.64*bodyHeight);
        faceUV.z=min(position.z/bodyHeight-.016,normal.z-.06);`);
      shader.fragmentShader='uniform float cabFill; uniform sampler2D faceInk; varying vec3 faceUV;\n'+shader.fragmentShader.replace(
        '#include <color_fragment>',`
        #include <color_fragment>
        vec4 ink=texture2D(faceInk,faceUV.xy);
        diffuseColor.rgb=mix(diffuseColor.rgb,ink.rgb,ink.a*step(0.,faceUV.z));`).replace(
        '#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance+=cabFill*diffuseColor.rgb;');
    };
  }
  material.needsUpdate=true;
  // Use the same ink texture on local and remote rigs. A changed outfit or
  // face sent during a rescue must still be there when the player gets up.
  let face:Face,artwork:FacePainter|undefined,expression:ReturnType<typeof defeatExpression>=null;
  function refresh(){
    if(!artwork)return;
    if(expression)drawDefeatFace(canvas,expression,material.color,artwork,face);
    else artwork.drawFace(canvas,face);
    ink.needsUpdate=true;
  }
  body.userData.updateExpression=(s:Parameters<typeof defeatExpression>[0])=>{
    const next=defeatExpression(s);
    if(next?.waking===expression?.waking&&next?.t===expression?.t)return;
    expression=next;
    refresh();
  };
  function paint(config:Face,art:FacePainter){
    face=config;
    artwork=art;
    // Mutate the existing Color: the first-person mittens share it by reference.
    material.color.set(skinColor(config));
    refresh();
    return material.color.getHex();
  }
  paint.dispose=()=>ink.dispose();
  return paint;
}
