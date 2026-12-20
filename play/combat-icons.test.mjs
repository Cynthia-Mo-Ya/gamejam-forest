import test from 'node:test';
import assert from 'node:assert/strict';
import {brokenHeart,springBadge} from './combat-icons.js';

test('Q 键和触屏顶开标记保留纸图小徽章的细边与可读轮廓，不含翅膀',()=>{
  for(const touch of [false,true]){
    const icon=springBadge(touch);
    assert.match(icon,/badge-outline/);assert.match(icon,/badge-cream/);
    assert.match(icon,/badge-lip/);assert.match(icon,/badge-glint/);
    assert.match(icon,touch?/class="push-hand"/:/class="key-q"/);
    assert.doesNotMatch(icon,/<use|wing|fin|star/i);
  }
});

test('三阶段心碎从小豁口到闪电裂口，最后两半真正错开',()=>{
  const stages=[1,2,3].map(brokenHeart);
  assert.match(stages[0],/heart-nick/);assert.match(stages[1],/heart-lightning/);
  assert.match(stages[2],/heart-left/);assert.match(stages[2],/heart-right/);
  assert.match(stages[2],/translate\(-3 0\)/);assert.match(stages[2],/translate\(3 0\)/);
  for(const heart of stages)assert.match(heart,/heart-depth/);
});
