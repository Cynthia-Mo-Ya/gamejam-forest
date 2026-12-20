import {effects} from './gpu/effects.js';
import * as T from './vendor/three.module.min.js';
import {skinColor} from './face-config.js';

// Project the ink in the rig's bind pose. The head and chest can then bend
// together without a floating decal or a second face on the back of the head.
export function bindFace(body,canvas){
  const {geometry}=body;
  // A geometry bounding box also contains the stretched rescue shape.
  // Project the ink against the original vertices, even during a bounce.
  const bounds=new T.Box3().setFromBufferAttribute(geometry.attributes.position);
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
  function paint(config,art){
    art.drawFace(canvas,config);
    ink.needsUpdate=true;
    // Mutate the existing Color: the first-person mittens share it by reference.
    material.color.set(skinColor(config));
    return material.color.getHex();
  }
  paint.dispose=()=>ink.dispose();
  return paint;
}
