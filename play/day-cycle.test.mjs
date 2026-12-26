import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {dayPhases, dayPhase, phaseSeconds, fadeSeconds} from '../packages/gameplay/day-cycle.js';
import {sceneEffects} from './editor/runtime.js';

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

test('发布地图用场景光照作为白天，编辑器试玩仅跟随实时预览', () => {
  for (const playtest of [false, true]) {
    const {scene, renderer, sun} = lightingScene();
    const draft = {env:{...dayPhases[0].values, sunIntensity:3.5}, paint:{}, lamps:[]};
    const effects = sceneEffects(scene, renderer, draft, playtest);
    effects.update(0);
    assert.equal(sun.intensity, 3.5);
    effects.update(phaseSeconds);
    assert.equal(sun.intensity, playtest ? 3.5 : dayPhases[1].values.sunIntensity);
    if (playtest) effects.preview({env:{...draft.env, sunIntensity:2}, lamps:[]});
    effects.update(phaseSeconds * dayPhases.length);
    assert.equal(sun.intensity, playtest ? 2 : 3.5);
  }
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
