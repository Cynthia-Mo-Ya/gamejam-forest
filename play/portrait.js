import * as T from './vendor/three.module.min.js';
import {skinColor} from './face-config.js';

// Project the ink in the rig's bind pose. The head and chest can then bend
// together without a floating decal or a second face on the back of the head.
export function bindFace(body,canvas){
  const {material,geometry}=body;
  geometry.computeBoundingBox();
  const height=geometry.boundingBox.max.y-geometry.boundingBox.min.y;
  const ink=new T.CanvasTexture(canvas);
  ink.colorSpace=T.SRGBColorSpace;

  // The waist already has a cutout for the jeans. Keep its shader patch.
  const previous=material.onBeforeCompile, key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+'-face';
  material.onBeforeCompile=(shader,renderer)=>{
    previous.call(material,shader,renderer);
    shader.uniforms.faceInk={value:ink};
    shader.uniforms.bodyHeight={value:height};
    shader.vertexShader='uniform float bodyHeight; varying vec3 faceUV;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
      #include <begin_vertex>
      faceUV.xy=vec2(.5,1.)+vec2(position.x,position.y-bodyHeight)/(.64*bodyHeight);
      faceUV.z=min(position.z/bodyHeight-.016,normal.z-.06);`);
    shader.fragmentShader='uniform sampler2D faceInk; varying vec3 faceUV;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
      #include <color_fragment>
      vec4 ink=texture2D(faceInk,faceUV.xy);
      diffuseColor.rgb=mix(diffuseColor.rgb,ink.rgb,ink.a*step(0.,faceUV.z));`);
  };
  material.needsUpdate=true;
  return (config,art)=>{
    art.drawFace(canvas,config);
    ink.needsUpdate=true;
    // Mutate the existing Color: the first-person mittens share it by reference.
    material.color.set(skinColor(config));
    return material.color.getHex();
  };
}
