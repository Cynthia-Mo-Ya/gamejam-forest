// Adapted from the supplied 响木谷场景编辑器.html. Uses the game's shared Three.js runtime.
import { Vector3, Vector2, Color, LinearToneMapping, MathUtils } from '../vendor/three.module.min.js';
import { effects } from '../gpu/effects.js';
import { daylight, presets } from '../../packages/gameplay/lighting-presets.js';

const skyFragment = `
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
}`,
  fogFragment = `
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
function patchHeightFog(scene, fog) {
  const patched = new WeakSet();
  function patch(material) {
    if (!material?.fog || material.isShaderMaterial || patched.has(material.onBeforeCompile)) return;
    const original = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + '|valley-height-fog';
    material.onBeforeCompile = function (shader, renderer) {
      original.call(this, shader, renderer);
      if (!shader.vertexShader.includes('#include <fog_vertex>') ||
          !shader.fragmentShader.includes('#include <fog_fragment>')) return;
      // The valley uses an exponential height integral. Replace the stock
      // depth varying on both sides so mobile linkers don't allocate it.
      shader.uniforms.valleyFog = fog;
      shader.vertexShader = shader.vertexShader
        .replace('#include <fog_pars_vertex>', 'varying vec3 valleyRay;')
        .replace('#include <fog_vertex>', 'valleyRay=mvPosition.xyz*mat3(viewMatrix);');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <fog_pars_fragment>', `
          varying vec3 valleyRay;
          uniform vec2 valleyFog;
          uniform vec3 fogColor;
          uniform float fogDensity;`)
        .replace('#include <fog_fragment>', fogFragment);
    };
    patched.add(material.onBeforeCompile);
    material.needsUpdate = true;
  }
  function visit({material}) {
    if (Array.isArray(material)) material.forEach(patch);
    else patch(material);
  }
  scene.traverse(visit);
  scene.addEventListener('childadded', ({child}) => child.traverse(visit));
}
function patchWater(o, e) {
  let t = o.getObjectByName('River_Current')?.material;
  if (!t) return;
  let r = t.onBeforeCompile;
  t.onBeforeCompile = function (s, a) {
    r.call(this, s, a);
    for (let i of ['zenith', 'sunDir', 'sunTint', 'sunlight']) s.uniforms[i] = e[i];
    ((s.uniforms.shoreSky = e.horizon),
      (s.fragmentShader =
        `uniform vec3 zenith,shoreSky,sunDir,sunTint; uniform float sunlight;
` +
        s.fragmentShader
          .replace('normalize(vec3(-41.,49.,32.))', 'sunDir')
          .replace('vec3(.44,.695,.836)', 'mix(shoreSky,zenith,.58)')
          .replace('vec3(1.,.874,.621)*shine', 'sunTint*sunlight*shine')
          .replace('vec3(.76,.955,.935)', 'mix(shoreSky,vec3(.76,.955,.935),min(1.,sunlight))')));
  };
}
function sceneLighting(scene, renderer) {
  let sky = scene.getObjectByName('SummerSky').material,
    sun = scene.children.find((c) => c.isDirectionalLight && c.castShadow),
    rim = scene.children.find((c) => c.isDirectionalLight && c !== sun),
    ambient = scene.children.find((c) => c.isHemisphereLight),
    direction = new Vector3(),
    fog = { value: new Vector2() },
    uniforms = sky.uniforms;
  Object.assign(uniforms, {
    zenith: { value: new Color() },
    horizon: { value: new Color() },
    sunDir: { value: direction },
    sunTint: { value: sun.color },
    cloudOpacity: { value: 1 },
    sunlight: { value: 1 },
  });
  if (effects) {
    effects.presetSky(sky, uniforms);
    scene.getObjectByName('River_Current')?.material.setLighting(uniforms);
    scene.fogNode = effects.heightFog(scene.fog, fog);
  } else {
    sky.fragmentShader = skyFragment;
    patchWater(scene, uniforms);
    patchHeightFog(scene, fog);
  }
  sky.needsUpdate = true;
  renderer.toneMapping = LinearToneMapping;
  function update() {
    sun.position.copy(sun.target.position).addScaledVector(direction, 76);
  }
  function apply(c) {
    let h = { ...daylight, ...c },
      d = MathUtils.degToRad(h.azimuth),
      B = MathUtils.degToRad(h.elevation);
    (direction.set(Math.sin(d) * Math.cos(B), Math.sin(B), -Math.cos(d) * Math.cos(B)),
      sun.color.set(h.sunColor),
      (sun.intensity = h.sunIntensity),
      ambient.color.set(h.ambientColor),
      ambient.groundColor.set(h.groundColor),
      (ambient.intensity = h.ambientIntensity),
      rim.color.copy(sun.color).lerp(ambient.color, 0.45),
      (rim.intensity = h.rimIntensity),
      (renderer.toneMappingExposure = h.exposure),
      uniforms.zenith.value.set(h.skyColor),
      uniforms.horizon.value.set(h.horizonColor),
      (uniforms.cloudOpacity.value = h.cloudOpacity),
      (uniforms.sunlight.value = Math.min(1.65, h.sunIntensity / 3.7)),
      scene.fog.color.set(h.fogColor),
      (scene.fog.density = h.fogEnabled ? h.fogDensity : 0),
      fog.value.set(h.fogHeight, h.fogFalloff),
      (sun.shadow.intensity = h.shadows ? h.shadowStrength : 0),
      (sun.shadow.bias = h.shadowBias),
      (sun.shadow.autoUpdate = !!h.shadows),
      (sun.shadow.needsUpdate = !!h.shadows),
      update());
  }
  return (apply(daylight), { apply: apply, update: update });
}
export { daylight, presets, sceneLighting };
