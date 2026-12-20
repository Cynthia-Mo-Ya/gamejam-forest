import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {dayPhases, dayPhase, phaseSeconds, fadeSeconds, randomDayTime} from './day-cycle.js';
import {sceneEffects} from './editor/runtime.js';

test('默认白天、落日和月夜开局等概率，每段四分钟，十二分钟一轮', () => {
  assert.deepEqual(dayPhases.map(p => p.name), ['默认白天','落日','月夜']);
  assert.equal(phaseSeconds, 240);
  assert.equal(fadeSeconds, 60);
  const starts = [0,0,0], duration = [0,0,0];
  for (let i = 0; i < 3000; i++) {
    const start = randomDayTime(() => i / 3000);
    assert.equal(start % phaseSeconds, 0);
    starts[dayPhase(start)]++;
  }
  for (let second = 0; second < 720; second++) {
    duration[Math.floor(dayPhase(second))]++;
    assert.equal(dayPhase(second + 720), dayPhase(second));
  }
  assert.deepEqual(starts, [1000,1000,1000]);
  assert.deepEqual(duration, [240,240,240]);
});

test('每段最后一分钟平滑衔接下一种光照，月夜后回到默认白天', () => {
  const scene = new T.Scene(), renderer = {};
  const sun = new T.DirectionalLight(), sky = new T.Mesh(undefined, new T.ShaderMaterial());
  sun.castShadow = true;
  sky.name = 'SummerSky';
  scene.fog = new T.FogExp2();
  scene.add(sun, new T.DirectionalLight(), new T.HemisphereLight(), sky);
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
