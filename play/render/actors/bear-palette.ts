import type {MeshStandardMaterial} from 'three';
import {effects} from '../../gpu/effects.ts';
// Used by both the GLB exporter and the optional shared-texture Three.js path.
// Stops are in perceptual sRGB, before any scene lighting or color management.
type Coat={name:string;ramp:string[]|null;accent:number};
export const coats:Record<string,Coat> = {
  ranger: {name:'松针', ramp:null, accent:0},
  heavy: {name:'岩背', ramp:['090a0b','1e1d1e','333436','52575b','848988','b8bcbd'], accent:.34},
  brush: {name:'苔球', ramp:['180d09','482617','9f5c28','d69952','efc683','ffedd0'], accent:1},
  river: {name:'浪头', ramp:['0c101b','323b49','718193','abbaca','d6dfe5','f7fbff'], accent:.46},
};
const stops = [0,42,78,134,201,255];
const knots = Object.fromEntries(Object.entries(coats).map(([key,{ramp}])=>[key,
  ramp?.map(hex=>hex.match(/../g)!.map(value=>parseInt(value,16))) ?? null]));
const clamp = (x:number)=>Math.max(0,Math.min(1,x));
function smooth(a:number,b:number,x:number) {
  const f=clamp((x-a)/(b-a));
  return f*f*(3-2*f);
}

// In this coat the auburn hairs have a much smaller green share than the
// yellow chest chevron, amber eyes and ivory claws. Keep neutral nose and
// pupils, very dark recesses, red tongue and bright accents outside the ramp.
export function furWeight(r:number,g:number,b:number) {
  const span = r-b;
  if (span<=11 || r-g<=5 || r<=20) return 0;
  const warmth = (g-b)/span;
  return smooth(11,25,span)*smooth(5,17,r-g)*smooth(20,49,r)*smooth(.21,.37,span/r)*
    smooth(-.11,.07,warmth)*(1-smooth(.311,.405,warmth));
}

// The golden V and irises have a larger green fraction and higher chroma
// than the claws. The honey coat needs more value contrast at this marking.
const lift=[53,54,37];
function amberWeight(r:number,g:number,b:number) {
  const span=r-b;
  return span>45?smooth(45,87,span)*smooth(.337,.416,(g-b)/span)*smooth(53,83,g):0;
}

// RGB or RGBA. Preserve alpha, UV islands, anti-aliased feature boundaries,
// local contrast, and small color variations within the larger hair clumps.
export function shadeCoat(buffer:Uint8Array|Uint8ClampedArray,channels:3|4,kind:string) {
  const ramp=knots[kind];
  if (ramp===undefined) throw Error('Unknown coat '+kind);
  if (!ramp) return 0;
  let changed=0;
  for (let i=0;i<buffer.length;i+=channels) {
    const r=buffer[i],g=buffer[i+1],b=buffer[i+2], w=furWeight(r,g,b);
    const accent=coats[kind].accent*amberWeight(r,g,b);
    if (!w && !accent) continue;
    const t=.5*r+.35*g+.15*b;
    let k=0;
    while (k+2<stops.length && t>stops[k+1]) k++;
    const f=(t-stops[k])/(stops[k+1]-stops[k]);
    for (let j=0;j<3;j++) {
      const c=ramp[k][j]+f*(ramp[k+1][j]-ramp[k][j]);
      buffer[i+j]=Math.min(255,Math.round(buffer[i+j]*(1-w)+w*c+accent*lift[j]));
    }
    if (w>=.5) changed++;
  }
  return changed;
}

// The full game can load ranger.glb once. Clone its rig for each bear,
// then assign this function's return value to each skinned mesh. Color
// uniforms are private to each material; all GPU maps remain shared.
const glsl = `
uniform vec3 coatRamp[6];
uniform float coatAccent;
vec3 forestCoat(vec3 lin) {
  vec3 c = sRGBTransferOETF(vec4(max(lin,vec3(0.)),1.)).rgb*255.;
  float span = c.r-c.b;
  float h = (c.g-c.b)/max(span,1.);
  float w = smoothstep(11.,25.,span)*smoothstep(5.,17.,c.r-c.g)*smoothstep(20.,49.,c.r)*
    smoothstep(.21,.37,span/max(c.r,1.))*smoothstep(-.11,.07,h)*(1.-smoothstep(.311,.405,h));
  float amber = smoothstep(45.,87.,span)*smoothstep(.337,.416,h)*smoothstep(53.,83.,c.g);
  float t = dot(c,vec3(.5,.35,.15));
  vec3 outC = coatRamp[0];
  ${stops.slice(1).map((x,i)=>'outC += (coatRamp['+(i+1)+']-coatRamp['+i+'])*clamp((t-'+stops[i]+'.)/'+(x-stops[i])+'. ,0.,1.);').join('\n  ')}
  vec3 rgb = mix(c,outC,w) + amber*coatAccent*vec3(53.,54.,37.);
  return sRGBTransferEOTF(vec4(min(rgb/255.,vec3(1.)),1.)).rgb;
}`;
export function coatMaterial(source:MeshStandardMaterial,kind='ranger') {
  if (!Object.prototype.hasOwnProperty.call(coats,kind)) throw Error('Unknown coat '+kind);
  const material=source.clone();
  if (!knots[kind] || !source.map) return material;
  if(effects)return effects.coat(material,knots[kind],stops,coats[kind].accent);
  const ramp=new Float32Array(knots[kind].flat());
  material.customProgramCacheKey=()=>source.customProgramCacheKey()+'|forestCoat1';
  material.onBeforeCompile=(shader,renderer)=>{
    source.onBeforeCompile(shader,renderer);
    shader.uniforms.coatRamp={value:ramp};
    shader.uniforms.coatAccent={value:coats[kind].accent};
    shader.fragmentShader=glsl+'\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',
      '#include <map_fragment>\ndiffuseColor.rgb = forestCoat(diffuseColor.rgb);'
    );
  };
  return material;
}
