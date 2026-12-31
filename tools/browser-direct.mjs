import assert from 'node:assert/strict';
import {build} from 'esbuild';

export async function directRoom(browser,base){
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(14000);
  const errors=[],sockets=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('websocket',socket=>sockets.push(socket.url()));
  try{
    await page.goto(base+'/api/health');
    const bundle=await build({entryPoints:['play/lan/lan-socket.ts'],bundle:true,write:false,format:'iife',globalName:'testLan'});
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    await page.evaluate(()=>{
      window.peers=[];
      window.welcomes=[];
      window.moves=0;
      window.samples=0;
      window.RTCPeerConnection=class extends RTCPeerConnection {
        constructor(options){super(options);peers.push(this)}
        createDataChannel(label,options){
          const dc=super.createDataChannel(label,options);
          if(label==='valley-v1')this.reliable=dc;
          else{
            this.motion=dc;
            dc.addEventListener('message',e=>{
              if(JSON.parse(e.data).type==='motion')moves++;
              else window.wrongStream=true;
            });
          }
          return dc;
        }
        // A privacy-filtered browser can expose the protocol without either IP.
        async getStats(){
          return new Map([
            ['transport',{type:'transport',selectedCandidatePairId:'pair'}],
            ['pair',{localCandidateId:'local',remoteCandidateId:'remote'}],
            ['local',{protocol:'udp',address:'hidden.local'}],
            ['remote',{protocol:'udp'}]
          ]);
        }
      };
      window.replies=[];
      window.join=async mode=>{
        let id;
        const link=testLan.createRoomSocket(msg=>{
          if(msg.type==='clock')replies.push(msg.sent);
          if(msg.type==='welcome'){
            id=msg.playerId;
            welcomes.push({id,instance:msg.instance,key:msg.resumeKey,recovered:msg.recovery?.pilot.seq});
          }
          if(msg.type==='player_state_delta')samples++;
          if(msg.type==='player_join')window.teammate=msg.player.id;
          if(msg.type==='player_leave')window.departed=true;
        },unexpected=>{if(unexpected)window.lost=true},()=>id,{state:{}});
        link.traffic.enabled=true;
        if(mode==='create')window.link=link;
        else window.friend=link;
        window.stages=[];
        return link.connect({mode,room:'直连林场',name:'木匠'},text=>stages.push(text));
      };
    });
    await page.evaluate(()=>join('create'));
    const friend=await page.evaluate(()=>join('join'));
    await page.waitForFunction(id=>window.teammate===id,friend);
    await page.evaluate(()=>{
      for(let i=1;i<=20;i++)link.send({type:'clock',sent:i});
      friend.send({type:'clock',sent:21});
    });
    await page.waitForFunction(()=>replies.length>=21);
    assert.deepEqual(await page.evaluate(()=>replies.filter(n=>n!==21)),Array.from({length:20},(_,i)=>i+1));
    assert.equal(await page.evaluate(()=>peers.every(pc=>pc.connectionState==='connected')),true);
    assert.match(await page.evaluate(()=>link.traffic.report()),/WebRTC 直连/);
    for(const line of await page.evaluate(()=>[link,friend].map(c=>c.traffic.report().split('\n')[0]))){
      assert.match(line,/^WebRTC 直连 · IPv[46] · UDP$/);
      console.log('PASS masked browser addresses:',line);
    }
    assert.ok(await page.evaluate(()=>peers.every(p=>p.reliable.ordered&&!p.motion.ordered&&p.motion.maxRetransmits===0)));
    await page.evaluate(async()=>{
      for(let i=0;i<10;i++){
        for(let j=0;j<3;j++)link.input({forward:1});
        await new Promise(r=>setTimeout(r,50));
      }
    });
    await page.waitForFunction(()=>moves>0&&samples>0&&link.confirmedInput>=30);
    assert.ok(!await page.evaluate(()=>window.wrongStream));
    console.log('PASS unordered, zero retransmits for movement, reliable action acknowledgements');
    // Simulate a failed optional stream. Movement must continue over the
    // primary stream without reconnecting or replaying the previous sample.
    await page.evaluate(()=>peers[1].motion.close());
    await page.waitForFunction(()=>peers[1].motion.readyState==='closed');
    await page.evaluate(()=>{
      window.fallbackMoves=0;
      peers[1].reliable.addEventListener('message',event=>{
        if(JSON.parse(event.data).type==='motion')fallbackMoves++;
      });
    });
    await page.waitForFunction(()=>fallbackMoves>0);
    assert.ok(await page.evaluate(()=>!link.recovering&&!friend.recovering&&peers.length===2));
    console.log('PASS reliable fallback after motion stream closes');
    let disruptions=0;
    await page.route('**/api/direct',route=>++disruptions===1?route.abort():route.continue());
    await page.evaluate(()=>peers[0].reliable.close());
    await page.waitForFunction(()=>link.recovering&&document.querySelector('.rg-reconnect'));
    await page.waitForFunction(()=>welcomes.length===3&&!link.recovering);
    assert.equal(disruptions,2);
    await page.unroute('**/api/direct');
    assert.ok(await page.evaluate(()=>{
      const [old,,next]=welcomes;
      return old.id===next.id&&old.instance===next.instance&&old.key&&next.key!==old.key&&
        next.recovered===30&&link.nextInput===31&&!window.lost&&!window.departed&&!document.querySelector('.rg-reconnect');
    }));
    await page.evaluate(()=>{link.input({});link.flush()});
    await page.waitForFunction(()=>link.confirmedInput===31);
    assert.deepEqual((await (await fetch(base+'/api/rooms')).json()).rooms.map(r=>r.count),[2]);
    console.log('PASS recovered original player, rotated key, unchanged roster, resumed input sequence');
    await page.evaluate(()=>friend.disconnect());
    await page.waitForFunction(()=>window.departed);
    await page.evaluate(()=>{
      const pc=peers.at(-1);
      Object.defineProperty(pc,'connectionState',{value:'disconnected',configurable:true});
      pc.dispatchEvent(new Event('connectionstatechange'));
    });
    await page.waitForTimeout(300);
    assert.ok(await page.evaluate(()=>link.recovering&&!document.querySelector('.rg-reconnect')&&welcomes.length===3));
    await page.waitForFunction(()=>welcomes.length===4&&!link.recovering);
    assert.ok(await page.evaluate(()=>welcomes[3].recovered===31&&welcomes[3].id===welcomes[0].id));
    await page.evaluate(()=>link.disconnect());
    let attempts=0;
    await page.route('**/api/direct',route=>{attempts++;return route.abort()});
    assert.match(await page.evaluate(()=>join('create').catch(err=>err.message)),/直连失败/);
    assert.equal(attempts,2);
    assert.ok(await page.evaluate(()=>stages.some(s=>s.includes('重试中'))));
    await page.unroute('**/api/direct');
    attempts=0;
    await page.route('**/api/direct',route=>{attempts++;return route.fulfill({status:403})});
    assert.match(await page.evaluate(()=>join('create').catch(err=>err.message)),/邀请已失效/);
    assert.equal(attempts,1);
    await page.unroute('**/api/direct');
    attempts=0;
    await page.route('**/api/direct',route=>++attempts===1?route.abort():route.continue());
    await page.evaluate(()=>join('create'));
    assert.equal(attempts,2);
    assert.deepEqual(await page.evaluate(()=>stages.slice(-2)),['等待房间确认…','接收初始世界数据…']);
    const rooms=await (await fetch(base+'/api/rooms')).json();
    assert.deepEqual(rooms.rooms.map(r=>r.count),[1]);
    console.log('PASS one retry, no retry for expired invite, no duplicate join');
    await page.close();
    for(let i=0;i<50;i++){
      if(!(await (await fetch(base+'/api/rooms')).json()).rooms.length)break;
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    assert.deepEqual((await (await fetch(base+'/api/rooms')).json()).rooms,[]);
    assert.deepEqual(sockets,[]);
    assert.deepEqual(errors,[]);
    console.log('PASS WebRTC only, ordered delivery, leave and rejected negotiation');
  }finally{await page.close()}
}
