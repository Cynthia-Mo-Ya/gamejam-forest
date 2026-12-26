import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {dayPhases, dayPhase, phaseSeconds, fadeSeconds} from '../packages/gameplay/day-cycle.ts';
import {sceneEffects} from './render/scene/scenery.ts';

test('从默认白天开始，依次经过落日和月夜，每段四分钟，十二分钟一轮', () => {
  assert.deepEqual(dayPhases.map(p => p.name), ['默认白天','落日','月夜']);
  assert.equal(phaseSeconds, 240);
  assert.equal(fadeSeconds, 60);
  assert.deepEqual([0, 240, 480, 720].map(dayPhase), [0, 1, 2, 0]);
  const duration = [0,0,0];
  for (let second = 0; second < 720; second++) {
    duration[Math.floor(dayPhase(second))]++;
    assert.equal(dayPhase(second + 720), dayPhase(second));
  }
  assert.deepEqual(duration, [240,240,240]);
});

function lightingScene() {
  const scene = new T.Scene(), renderer = {};
  const sun = new T.DirectionalLight(), sky = new T.Mesh(undefined, new T.ShaderMaterial());
  sun.castShadow = true;
  sky.name = 'SummerSky';
  scene.fog = new T.FogExp2();
  scene.add(sun, new T.DirectionalLight(), new T.HemisphereLight(), sky);
  return {scene, renderer, sun, sky};
}

test('场景配色只替代白天，落日、月夜和新一轮白天均由房间时钟控制', () => {
  for (const sunIntensity of [3.5, 2]) {
    const {scene, renderer, sun} = lightingScene();
    const data = {env:{...dayPhases[0].values, sunIntensity}, paint:{}, lamps:[]};
    const effects = sceneEffects(scene, renderer, data);
    const expected = [sunIntensity, dayPhases[1].values.sunIntensity, dayPhases[2].values.sunIntensity, sunIntensity];
    expected.forEach((intensity, i) => {
      effects.update(phaseSeconds * i);
      assert.equal(sun.intensity, intensity);
    });
    assert.equal(data.env.sunIntensity, sunIntensity);
  }
});

test('地图中可见的灯具只生成一次，关闭的灯具不参与渲染', () => {
  const {scene, renderer} = lightingScene();
  const lamp = {visible:true,p:[1,2,3],r:[0,0,0],s:[1,1,1],color:'#ffcc22',intensity:10,distance:8};
  const {update} = sceneEffects(scene, renderer, {env:dayPhases[0].values,paint:{},lamps:[
    {...lamp,kind:'point'},{...lamp,kind:'spot',angle:30,penumbra:0.5},{...lamp,visible:false}
  ]});
  for (const seconds of [0, 480, 721]) update(seconds);
  const lights = [];
  scene.traverse(o=>{ if (o.isPointLight || o.isSpotLight) lights.push(o) });
  assert.equal(lights.length,2);
  assert.ok(lights[0].isPointLight);
  assert.equal(lights[0].intensity,10);
  assert.equal(lights[1].angle,Math.PI/6);
  assert.equal(lights[1].target.parent,lights[1].parent);
  assert.deepEqual(lights[0].parent.position.toArray(),lamp.p);
});

test('每段最后一分钟平滑衔接下一种光照，月夜后回到默认白天', () => {
  const {scene, renderer, sun, sky} = lightingScene();
  const {update} = sceneEffects(scene, renderer);
  const {sunDir, zenith} = sky.material.uniforms;
  for (const [i, {values: from}] of dayPhases.entries()) {
    const to = dayPhases[(i + 1) % dayPhases.length].values;
    const end = (i + 1) * phaseSeconds;
    update(end - fadeSeconds);
    assert.equal(sun.intensity, from.sunIntensity);
    assert.equal(zenith.value.getHexString(), from.skyColor.slice(1));
    update(end - fadeSeconds / 2);
    assert.equal(sun.intensity, (from.sunIntensity + to.sunIntensity) / 2);
    assert.equal(scene.fog.density, (from.fogDensity + to.fogDensity) / 2);
    const middle = new T.Color(from.skyColor).lerp(new T.Color(to.skyColor), .5);
    assert.ok(zenith.value.equals(middle));
    const azimuth = Math.atan2(sunDir.value.x, -sunDir.value.z) * 180 / Math.PI + 360;
    assert.ok(Math.abs(azimuth - (from.azimuth + to.azimuth) / 2) < 1e-6);
    // The fade eases in and out, including the wrap back to daytime.
    assert.equal(dayPhase(end - fadeSeconds * .75), i + .15625);
    assert.equal(dayPhase(end - fadeSeconds * .25), i + .84375);
    update(end - .001);
    const direction = sunDir.value.clone();
    update(end);
    assert.ok(direction.distanceTo(sunDir.value) < 1e-6);
    assert.equal(sun.intensity, to.sunIntensity);
    assert.equal(renderer.toneMappingExposure, to.exposure);
  }
});

test('自定义白天跨过零度时沿短弧插值，夜间状态与下一轮开关互不污染',()=>{
  const {scene,renderer,sun}=lightingScene();
  const data={env:Object.freeze({azimuth:20,shadows:false,fogEnabled:false}),paint:{}};
  const {update}=sceneEffects(scene,renderer,data);
  const azimuth=()=>((Math.atan2(sun.position.x,-sun.position.z)*180/Math.PI)%360+360)%360;
  update(phaseSeconds-fadeSeconds/2);
  const destination=dayPhases[1].values.azimuth;
  const expected=(20+(destination-360-20)/2+360)%360;
  assert.ok(Math.abs(azimuth()-expected)<1e-6);
  assert.equal(scene.fog.density,0);
  assert.equal(sun.shadow.intensity,0);
  update(phaseSeconds);
  assert.equal(scene.fog.density,dayPhases[1].values.fogDensity);
  assert.equal(sun.shadow.intensity,dayPhases[1].values.shadowStrength);
  update(phaseSeconds*3);
  assert.equal(scene.fog.density,0);
  assert.equal(sun.shadow.intensity,0);
  assert.ok(Math.abs(azimuth()-20)<1e-6);
});
