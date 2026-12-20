import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {startLanServer} from '../server/lan-server.mjs';
import {createSim} from './sim.js';
import {createLanNet} from './net.js';

const layout=JSON.parse(await fs.readFile(new URL('../design/layout.json',import.meta.url),'utf8'));
const waitFor=(check,label,limit=2500)=>new Promise((resolve,reject)=>{
  const start=Date.now(),tick=()=>{
    if(check())return resolve();
    if(Date.now()-start>limit)return reject(new Error(label+' 同步超时'));
    setTimeout(tick,15);
  };tick();
});

test('联机同步牛仔招式距离、白烟余时和熊受击反应字段',async()=>{
  const server=await startLanServer({port:0,host:'127.0.0.1',quiet:true});
  const url=`ws://127.0.0.1:${server.port}/ws`;
  const host=createSim(structuredClone(layout)),client=createSim(structuredClone(layout));
  const a=createLanNet(host),b=createLanNet(client);
  try{
    const ai=await a.connect({mode:'create',room:'DENIM',name:'房主',wsUrl:url});
    const bi=await b.connect({room:'DENIM',name:'队友',wsUrl:url});
    Object.assign(client.state,{x:43,y:79,jeans:2,repelSkill:4,repelTime:.63,repelYaw:.9,
      clampReach:2.04,springReach:1.72,gasLeft:2.68});
    await waitFor(()=>{
      b.tick(.06);
      const remote=a.peers.get(bi.playerId)?.target;
      return remote?.gasLeft>2.6;
    },'玩家状态');
    const remote=a.peers.get(bi.playerId).target;
    a.tick(.06);
    const current=a.peers.get(bi.playerId).current;
    assert.deepEqual([current.jeans,current.repelSkill],[2,4]);
    assert.deepEqual([remote.clampReach,remote.springReach,remote.gasLeft],[2.04,1.72,2.68]);

    const bear=host.state.bears[0];
    Object.assign(bear,{visible:true,denimHit:'spin',denimTime:.56,denimDuration:.8,
      denimYaw:1.14,launchHeight:.73,gasFlee:2.1,resist:1.8,hitFlee:2.7});
    await waitFor(()=>{
      a.tick(.07);b.tick(.07);client.step(.05,{});
      const synced=client.state.bears[0];
      return synced.denimHit==='spin'&&Math.abs(synced.denimYaw-1.14)<.01;
    },'熊状态');
    const synced=client.state.bears[0];
    assert.deepEqual([synced.denimDuration,synced.gasFlee,synced.resist,synced.hitFlee],[.8,2.1,1.8,2.7]);
    assert.ok(synced.launchHeight>.1);
    assert.equal(ai.isHost,true);
  }finally{
    a.disconnect();b.disconnect();await server.close();
  }
});
