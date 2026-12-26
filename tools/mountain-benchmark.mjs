// Compare two self-contained height modules in the same Chrome process.
// From the project root, run node tools/mountain-benchmark.mjs 51627ef
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import layout from '../design/layout.json' with {type:'json'};

const revision=process.argv[2];
if(!/^[a-f0-9]{7,40}$/i.test(revision??''))throw Error('请提供要对照的提交哈希，例如 51627ef');
const before=execFileSync('git',['show',revision+':play/mountain.js'],{encoding:'utf8'});
const after=readFileSync(new URL('../packages/gameplay/mountain.js',import.meta.url),'utf8');
const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const result=await page.evaluate(async ({before,after,width,height})=>{
    async function load(source){
      const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
      try{return (await import(url)).elevation}finally{URL.revokeObjectURL(url)}
    }
    const old=await load(before),current=await load(after),grid=[];
    let unequal=0,first;
    function check(x,y){
      const a=old(x,y),b=current(x,y);
      if(a===b&&Number.isFinite(b))return;
      unequal++;
      first??={x,y,before:a,after:b};
    }
    for(let x=218.5;x<=width;x+=.5)for(let y=0;y<=height;y+=.5){
      grid.push([x,y]);
      check(x,y);
    }
    let seed=5123;
    const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
    for(let i=0;i<100000;i++)check(218+random()*(width-218),random()*height);
    const timings=[[],[]],sums=[0,0];
    for(let round=0;round<9;round++)for(const index of round%2?[1,0]:[0,1]){
      const elevation=index?current:old;
      let sum=0;
      const start=performance.now();
      for(const [x,y] of grid)sum+=elevation(x,y);
      timings[index].push(performance.now()-start);
      sums[index]+=sum;
    }
    const median=timings.map(times=>+times.sort((a,b)=>a-b)[4].toFixed(1));
    return {grid:grid.length,random:100000,unequal,first,median,sums};
  },{before,after,width:layout.width,height:layout.height});
  console.log('Chrome',browser.version(),revision,'→ 工作区');
  console.log('网格点',result.grid,'散点',result.random,'高度不一致',result.unequal);
  console.log('九轮网格采样中位数',result.median[0],'ms →',result.median[1],'ms');
  assert.equal(result.unequal,0,'首个差异 '+JSON.stringify(result.first));
  assert.equal(result.sums[0],result.sums[1]);
}finally{await browser.close()}
