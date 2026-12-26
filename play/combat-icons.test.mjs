import test from 'node:test';
import assert from 'node:assert/strict';
import {brokenHeart} from './ui/combat-icons.js';

test('三阶段心碎从小豁口到闪电裂口，最后两半真正错开',()=>{
  const stages=[1,2,3].map(brokenHeart);
  assert.match(stages[0],/heart-nick/);assert.match(stages[1],/heart-lightning/);
  assert.match(stages[2],/heart-left/);assert.match(stages[2],/heart-right/);
  assert.match(stages[2],/translate\(-3 0\)/);assert.match(stages[2],/translate\(3 0\)/);
  for(const heart of stages)assert.match(heart,/heart-depth/);
});
