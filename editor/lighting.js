import * as T from '../play/vendor/three.module.min.js';

// Coordinates follow the map: north = -Z. All colors in the project file
// are sRGB hex; convert only at the Three.js boundary.
export const defaults = {
  sunColor:'#ffe3b7', sunIntensity:3.7, azimuth:72, elevation:38,
  ambientColor:'#c8e3ff', groundColor:'#ffc28b', ambientIntensity:1.14, rimIntensity:.31,
  skyColor:'#4298df', horizonColor:'#fff1d4', cloudOpacity:.82,
  fogEnabled:true, fogColor:'#ffe7cd', fogDensity:.007, fogHeight:5, fogFalloff:.035,
  shadows:true, shadowStrength:.93, shadowBias:-.00018, exposure:1
};

export const presets = [
  {name:'晴空', values:{...defaults}},
  {name:'清晨', values:{...defaults,
    sunColor:'#ffd394', sunIntensity:3.35, azimuth:103, elevation:16,
    ambientColor:'#d9f3ff', groundColor:'#dec4a4', ambientIntensity:1.1, rimIntensity:.2,
    skyColor:'#76bada', horizonColor:'#ffdeb5', cloudOpacity:.42,
    fogColor:'#d8e7df', fogDensity:.0205, fogHeight:4, fogFalloff:.12,
    shadowStrength:.81, exposure:1.05
  }},
  {name:'落日', values:{...defaults,
    sunColor:'#ff9d52', sunIntensity:4.3, azimuth:311, elevation:11,
    ambientColor:'#b4bdfc', groundColor:'#f59b86', ambientIntensity:.94, rimIntensity:.22,
    skyColor:'#62589b', horizonColor:'#ff995c', cloudOpacity:.72,
    fogColor:'#f8ad86', fogDensity:.014, fogHeight:8, fogFalloff:.045,
    shadowStrength:.89, exposure:1
  }},
  {name:'月夜', values:{...defaults,
    sunColor:'#aacfff', sunIntensity:1.19, azimuth:307, elevation:13,
    ambientColor:'#89aafa', groundColor:'#807bb6', ambientIntensity:.78, rimIntensity:.17,
    skyColor:'#111c47', horizonColor:'#425c91', cloudOpacity:.37,
    fogColor:'#445c83', fogDensity:.014, fogHeight:7, fogFalloff:.055,
    shadowStrength:.84, exposure:.9
  }}
];

// Keep the game's hand-painted cloud strip and its original projection.
const skyShader = `
varying vec3 ray;
uniform sampler2D clouds;
uniform vec3 zenith, horizon, sunTint, sunDir;
uniform float cloudOpacity, sunlight;

float stars(vec3 rayDir) {
  vec3 p=rayDir*91.;
  vec3 cell=fract(floor(p)*vec3(.1031,.1030,.0973));
  cell+=dot(cell,cell.yxz+33.33);
  float value=fract((cell.x+cell.y)*cell.z);
  float radius=length(fract(p)-.5);
  return smoothstep(.855,1.,value)*(1.-smoothstep(.025,.15,radius));
}

void main() {
  vec3 d=normalize(ray);
  float h=clamp(d.y,0.,1.);
  float facing=max(0.,dot(sunDir,d));
  float night=1.-smoothstep(.035,.28,dot(horizon,vec3(.21,.72,.07)));
  vec3 middle=mix(zenith,horizon*vec3(.38,.74,1.),.33);
  vec3 col=mix(horizon,middle,smoothstep(-.045,.33,h));
  col=mix(col,zenith,smoothstep(.15,.91,h));
  if(night>.01) col+=night*smoothstep(.08,.53,h)*stars(d)*vec3(.66,.79,1.);

  vec2 uv=vec2(.5+atan(d.z,d.x)*.159154943,asin(h)*.94);
  vec4 cloud=texture2D(clouds,uv);
  float weight=cloudOpacity*cloud.a*smoothstep(.055,.22,h)*(1.-smoothstep(.82,.98,h));
  vec3 litCloud=mix(horizon,sunTint,.38)+.14*zenith;
  vec3 tint=mix(litCloud,mix(horizon,zenith,.18)*1.6,night);
  col=mix(col,cloud.rgb*tint,weight);

  float disc=smoothstep(.99875,.9991,facing);
  float halo=.24*pow(facing,6.)+.58*pow(facing,50.);
  col+=sunTint*(halo+disc*(1.6+night))*sunlight*(1.-.76*weight);
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Fog density stays constant below the layer, then decays exponentially.
// Integrate over the whole ray so looking down from the mountains still
// reveals mist over the river. A zero falloff gives uniform distance fog.
const fogShader = `
#ifdef USE_FOG
{
  float start=(cameraPosition.y-valleyFog.x)*valleyFog.y;
  float end=start+valleyRay.y*valleyFog.y;
  float low=min(start,end), high=max(start,end);
  float integral=min(high,0.)-min(low,0.)+exp(-max(0.,low))-exp(-max(0.,high));
  float avg=high-low>.001 ? integral/(high-low) : exp(-max(0.,start));
  float depth=length(valleyRay)*fogDensity*mix(.16,1.,clamp(avg,0.,1.));
  gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,1.-exp(-depth*depth));
}
#endif`;

function installFog(scene, layer) {
  // Keep all existing tree, stone, water, grass and material hooks intact.
  // Scope shader changes to this scene instead of editing T.ShaderChunk.
  const installed=new WeakSet();
  function add(material) {
    if (!material?.fog || material.isShaderMaterial || installed.has(material.onBeforeCompile)) return;
    const original=material.onBeforeCompile, key=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>key+'|valley-height-fog';
    material.onBeforeCompile=function(shader, renderer) {
      original.call(this,shader,renderer);
      if (!shader.vertexShader.includes('#include <fog_vertex>') ||
          !shader.fragmentShader.includes('#include <fog_fragment>')) return;
      shader.uniforms.valleyFog=layer;
      // Transform the camera-relative point back to world axes. mvPosition
      // includes instancing and skinning, including the ground's animated grass.
      shader.vertexShader='varying vec3 valleyRay;\n'+shader.vertexShader.replace(
        '#include <fog_vertex>', 'valleyRay=mvPosition.xyz*mat3(viewMatrix);');
      shader.fragmentShader='varying vec3 valleyRay;uniform vec2 valleyFog;\n'+
        shader.fragmentShader.replace('#include <fog_fragment>',fogShader);
    };
    installed.add(material.onBeforeCompile);
    material.needsUpdate=true;
  }
  function visit(node) {
    if (Array.isArray(node.material)) node.material.forEach(add);
    else add(node.material);
  }
  scene.traverse(visit);
  // Nearby meadow patches and props can be added as the camera travels.
  scene.addEventListener('childadded',({child})=>child.traverse(visit));
}

// The game paints a fixed sunny sky into river reflections. Leave its
// current, foam and ripple calculation intact, but relight it with our sky.
function connectRiver(scene, uniforms) {
  const water=scene.getObjectByName('River_Current')?.material;
  if (!water) return;
  const build=water.onBeforeCompile;
  water.onBeforeCompile=function(shader, renderer) {
    build.call(this,shader,renderer);
    for (const key of ['zenith','sunDir','sunTint','sunlight']) shader.uniforms[key]=uniforms[key];
    shader.uniforms.shoreSky=uniforms.horizon;
    shader.fragmentShader='uniform vec3 zenith,shoreSky,sunDir,sunTint; uniform float sunlight;\n'+
      shader.fragmentShader
        .replace('normalize(vec3(-41.,49.,32.))','sunDir')
        .replace('vec3(.44,.695,.836)','mix(shoreSky,zenith,.58)')
        .replace('vec3(1.,.874,.621)*shine','sunTint*sunlight*shine')
        .replace('vec3(.76,.955,.935)','mix(shoreSky,vec3(.76,.955,.935),min(1.,sunlight))');
  };
}

export function createLighting(scene, renderer) {
  const sky=scene.getObjectByName('SummerSky').material;
  const sun=scene.children.find(o=>o.isDirectionalLight && o.castShadow);
  const rim=scene.children.find(o=>o.isDirectionalLight && o!==sun);
  const ambient=scene.children.find(o=>o.isHemisphereLight);
  const direction=new T.Vector3();
  const layer={value:new T.Vector2()};
  const uniforms=sky.uniforms;
  Object.assign(uniforms,{
    zenith:{value:new T.Color()}, horizon:{value:new T.Color()},
    sunDir:{value:direction}, sunTint:{value:sun.color},
    cloudOpacity:{value:1}, sunlight:{value:1}
  });
  sky.fragmentShader=skyShader;
  sky.needsUpdate=true;
  connectRiver(scene,uniforms);
  installFog(scene,layer);
  renderer.toneMapping=T.LinearToneMapping;

  // sunlitValley repositions the shadow target to follow the viewer. Reuse
  // that target and keep its camera depth centred for every sun direction.
  function update() {
    sun.position.copy(sun.target.position).addScaledVector(direction,76);
  }
  function apply(values) {
    const v={...defaults,...values};
    const az=T.MathUtils.degToRad(v.azimuth), el=T.MathUtils.degToRad(v.elevation);
    direction.set(Math.sin(az)*Math.cos(el),Math.sin(el),-Math.cos(az)*Math.cos(el));
    sun.color.set(v.sunColor);
    sun.intensity=v.sunIntensity;
    ambient.color.set(v.ambientColor);
    ambient.groundColor.set(v.groundColor);
    ambient.intensity=v.ambientIntensity;
    rim.color.copy(sun.color).lerp(ambient.color,.45);
    rim.intensity=v.rimIntensity;
    renderer.toneMappingExposure=v.exposure;

    uniforms.zenith.value.set(v.skyColor);
    uniforms.horizon.value.set(v.horizonColor);
    uniforms.cloudOpacity.value=v.cloudOpacity;
    uniforms.sunlight.value=Math.min(1.65,v.sunIntensity/3.7);
    scene.fog.color.set(v.fogColor);
    scene.fog.density=v.fogEnabled ? v.fogDensity : 0;
    layer.value.set(v.fogHeight,v.fogFalloff);
    sun.shadow.intensity=v.shadows ? v.shadowStrength : 0;
    sun.shadow.bias=v.shadowBias;
    sun.shadow.autoUpdate=!!v.shadows;
    sun.shadow.needsUpdate=!!v.shadows;
    update();
  }
  apply(defaults);
  return {apply,update};
}
