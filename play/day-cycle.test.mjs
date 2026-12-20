import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {dayPhases, dayPhase, phaseSeconds, fadeSeconds, randomDayTime} from './day-cycle.js';
import {sceneEffects} from './editor/runtime.js';

test('五种开局各占两成，清晨到月夜每段四分钟，完整循环不漏段', () => {
  assert.deepEqual(dayPhases.map(p => p.name), ['清晨','晴空','默认','落日','月夜']);
  assert.equal(phaseSeconds, 240);
  assert.equal(fadeSeconds, 60);
  const starts = [0,0,0,0,0], duration = [0,0,0,0,0];
  for (let i = 0; i < 1000; i++) {
    const start = randomDayTime(() => i / 1000);
    assert.equal(start % phaseSeconds, 0);
    starts[dayPhase(start)]++;
  }
  for (let second = 0; second < 1200; second++) {
    duration[Math.floor(dayPhase(second))]++;
    assert.equal(dayPhase(second + 1200), dayPhase(second));
  }
  assert.deepEqual(starts, [200,200,200,200,200]);
  assert.deepEqual(duration, [240,240,240,240,240]);
});

test('每段最后一分钟平滑衔接下一种光照，月夜后回到清晨', () => {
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
    if (i === 4) assert.ok(sunDir.value.z < 0, '月夜转清晨时沿短弧越过正北');
    update(end - .001);
    const direction = sunDir.value.clone();
    update(end);
    assert.ok(direction.distanceTo(sunDir.value) < 1e-6);
    assert.equal(sun.intensity, to.sunIntensity);
    assert.equal(renderer.toneMappingExposure, to.exposure);
  }
});
