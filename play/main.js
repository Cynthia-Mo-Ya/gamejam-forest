import {GLTFLoader} from './vendor/GLTFLoader.js';
import {makeWorld} from './world.js';
import {createSim} from './sim.js';
import {createHud} from './hud.js';
import {createMarket} from './market.js';
const canvas=document.querySelector('#view');
let audio;
function sound(bear=false,short=false){
  if(!audio)return;
  const time=audio.currentTime;
  for(let i=0;i<(bear?4:2);i++){
    const o=audio.createOscillator(),g=audio.createGain();
    o.type=bear?'sawtooth':'triangle';
    const at=time+i*.028,d=short?.29:bear?.95:.13;
    o.frequency.setValueAtTime(bear?68+i*8:220+i*300,at);
    o.frequency.exponentialRampToValueAtTime(bear?118+i*5:89,at+d*.22);
    o.frequency.exponentialRampToValueAtTime(bear?37+i:61,at+d);
    g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(bear?.048:.21,at+.012);
    g.gain.exponentialRampToValueAtTime(.0001,at+d);
    o.connect(g);g.connect(audio.destination);o.start(at);o.stop(at+d+.02);
  }
}
async function start(){
  const layout=await fetch('./design/layout.json').then(r=>r.json());
  const hud=createHud(canvas,layout),sim=createSim(layout),s=sim.state;
  const openMarket=createMarket(s,layout);
  const model=await new GLTFLoader().loadAsync('./scene/valley.glb');
  const draw=makeWorld(canvas,layout,model.scene,s);
  if(location.hostname==='127.0.0.1'&&location.search==='?test')window.testRun=sim;
  let last=performance.now(),started=false;
  document.querySelector('.rg-enter').addEventListener('click',()=>{
    started=true;
    try{audio=new AudioContext();audio.resume()}catch{}
  });
  function animate(now){
    const dt=Math.min(.06,(now-last)/1000);last=now;
    const c=hud.read();
    if(started&&!openMarket()&&!document.hidden){
      const {roars,snorts,impacts,swing}=s;
      sim.step(dt,c);
      if(s.roars>roars)sound(true);
      else if(s.snorts>snorts)sound(true,true);
      else if(s.impacts>impacts)sound(false,true);
      else if(swing<s.swing)sound();
      openMarket();hud.update(s);draw(dt,c,now/1000);
    }
    requestAnimationFrame(animate);
  }
  draw(0,{},0,true);hud.update(s);hud.ready();requestAnimationFrame(animate);
}
start().catch(e=>{
  console.error(e);
  const p=document.createElement('div');p.style='position:fixed;inset:30% 10% auto;padding:24px;background:#122b24;color:white;z-index:1000';
  p.textContent='加载失败，请用本地启动器打开，并确认浏览器已启用 WebGL 2。 '+e.message;
  document.body.append(p);
});
