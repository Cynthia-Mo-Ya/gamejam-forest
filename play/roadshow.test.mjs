import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {roadshowPlan,roadshowRoutePlan,roadshowCoverage} from './roadshow.js';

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

test('从收木场到五家店的道路都在演出覆盖内',()=>{
  const coverage=roadshowCoverage(layout.edges,3,91),again=roadshowCoverage(layout.edges,3,91);
  assert.deepEqual(coverage,again,'同一趟不会每帧重抽');
  assert.deepEqual([...new Set(coverage.events.map(event=>event.edge))],['FT','T1','12','23','34','45']);
  assert.equal(coverage.events.length,9);
  assert.ok(coverage.events.every(event=>Math.abs(event.side)>layout.edges[event.edge].width/2+2),'演员位于道路和护栏外');
  assert.ok(coverage.maxGap<65,'含收木场和店铺节点，任意兴趣点间隔不超过 65m');
  assert.ok(coverage.total>0&&coverage.events.every(event=>event.chainAt>=0&&event.chainAt<=coverage.total),'实际里程始终从当前布局道路重算');
});

test('整条路线有五种动物演出，下一趟改变节奏而不丢路段',()=>{
  const a=roadshowRoutePlan(layout.edges,0,15),b=roadshowRoutePlan(layout.edges,1,15);
  assert.deepEqual([...new Set(a.events.map(event=>event.kind))].sort(),['beaver','dog','geese','sheep','squirrel']);
  assert.deepEqual(a.events.map(event=>event.edge),b.events.map(event=>event.edge));
  assert.notDeepEqual(a.events,b.events);
});

test('缩图后的盘山和商街仍保持十秒内可见兴趣点',()=>{
  const edge=(path,width=12)=>({path,width});
  const compact={
    FT:edge([[224,72],[228,72],[240,84],[240,114],[276,114],[276,82]],14),
    T1:edge([[276,82],[276,38],[312,38],[312,60]]),
    12:edge([[312,60],[312,102]]),23:edge([[312,102],[330,137]]),
    34:edge([[330,137],[348,102]]),45:edge([[348,102],[348,54]])
  };
  const coverage=roadshowCoverage(compact,4,13);
  assert.deepEqual([...new Set(coverage.events.map(event=>event.edge))],['FT','T1','12','23','34','45']);
  assert.ok(coverage.maxGap<65,'缩图后保留收木场和店铺节点时，最大间隔低于 65m');
});
