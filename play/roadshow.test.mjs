import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {roadshowPlan} from './roadshow.js';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url),'utf8'));

test('每趟演出顺序和时机固定，但下一趟会重新抽取',()=>{
  const once=roadshowPlan(layout.edges.FT.path,0),again=roadshowPlan(layout.edges.FT.path,0),next=roadshowPlan(layout.edges.FT.path,1);
  assert.deepEqual(once,again);
  assert.deepEqual([...once.map(event=>event.kind)].sort(),['dog','sheep']);
  assert.ok(once.every(event=>event.delay>=0&&event.delay<.5));
  assert.ok(once.every(event=>Math.abs(event.side)>8.5),'演员在 14m 道路和护栏外侧');
  assert.notDeepEqual(once,next,'下一趟会换顺序或节奏');
});

test('短线道路仍给两种演出分开的位置',()=>{
  const plan=roadshowPlan([[0,0],[100,0]],7);
  assert.equal(plan.length,2);
  assert.ok(Math.abs(plan[0].point.x-plan[1].point.x)>20);
});
