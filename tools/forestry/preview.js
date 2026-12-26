import * as T from '../../play/vendor/three.module.min.js';
import {GLTFLoader} from '../../play/vendor/GLTFLoader.js';
import {createArms,viewLean} from '../../play/render/actors/arms.ts';
import {logger} from '../../play/render/actors/logger.ts';
import playerData from '../../assets/characters/doudou.glb';
import {tool} from '../../play/render/equipment/tools.ts';
import {strokes,sawReleaseTime} from '../../packages/gameplay/harvest.ts';
import {glove,snapPose} from '../../packages/gameplay/snap.ts';
import {batchRigid} from '../../play/render/batch.ts';
import modelData from '../../assets/tools/forestry.glb';

const entries=[
  [0,'空手'],[1,'园艺剪',.21],[2,'短柄斧',.51],[3,'手锯',-.63],
  [7,'电锯',-.22],[4,'油锯',-.2],[5,'机械臂',.54],[glove.level,glove.name,.25]
];
const find=selector=>document.querySelector(selector);
const canvas=find('#model'),action=find('#action'),orbit=find('#orbit'),wield=find('#wield');
const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
const scene=new T.Scene(),inspect=new T.OrthographicCamera(-1,1,1,-1,.01,20);
const eyes=new T.PerspectiveCamera(70,1,.04,280),pivot=new T.Group();
const light=new T.DirectionalLight(0xfff5e5,2.4),fill=new T.DirectionalLight(0xf4fbff,1.1);
light.position.set(-1,1.6,3);fill.position.set(2,-.8,1);
scene.add(pivot,eyes,light,fill,new T.HemisphereLight(0xffffff,0xb7c2d7,1.55));
inspect.position.z=5;

async function setup(){
  const {scene:models}=await new GLTFLoader().parseAsync(modelData.buffer,'');
  const player=logger(await new GLTFLoader().parseAsync(playerData.buffer,''));
  const skin=player.color.set(find('#swatch').value);
  scene.add(player.root);
  player.root.rotation.y=Math.PI;
  const arms=createArms(player,models);
  const items=new Map();
  let active,first=false,playing=false,zoom=1,drag=null,started=0,frame=0,pitch=-.52;
  let width=192,height=132;
  renderer.setSize(width,height,false);

  function render(time=0){
    const seconds=playing?(time-started)/1000:0;
    const snapTime=active.level===glove.level&&playing?Math.max(0,glove.duration-(seconds%1.32)):0;
    const snap=active.level===glove.level?snapPose(snapTime):null;
    const swing=snap?.amount??(playing?Math.sin(Math.PI*Math.min(1,(seconds%1.32)/.94))**2:0);
    const aspect=width/height;
    eyes.visible=player.root.visible=first;
    pivot.visible=!first;
    if(first){
      eyes.aspect=aspect;eyes.updateProjectionMatrix();
      eyes.position.set(0,1.36,-viewLean(pitch));
      eyes.rotation.x=pitch;
      const profile=strokes[active.level],t=seconds%1.32;
      let remaining=.32*(1-Math.min(1,t/.94)),stroke=null;
      if(profile&&playing){
        const {duration,contact,saw}=profile;
        const cutTime=t-duration*contact;
        remaining=Math.max(0,duration-t);
        stroke={...profile,tool:active.level};
        if(saw&&cutTime>=0){
          const end=2*duration;
          Object.assign(stroke,{landed:true,cutTime:Math.min(cutTime,end),ending:cutTime>=end,frozen:contact});
          remaining=stroke.ending?Math.max(0,sawReleaseTime+end-cutTime):duration*(1-contact);
        }
      }
      arms(0,{axe:active.level,pitch,snapTime,stroke,repelTime:0,swing:playing?(snapTime||remaining):0,
        punchSide:Math.floor(seconds/1.32)%2?-1:1},0,0,seconds,aspect);
    }else{
      const half=Math.max(active.size.y,active.size.x/aspect)*.59/zoom;
      Object.assign(inspect,{left:-half*aspect,right:half*aspect,top:half,bottom:-half});
      inspect.updateProjectionMatrix();
      active.container.rotation.z=active.roll+([2,3].includes(active.level)?swing*.65:0);
      active.model.userData.swing(swing,seconds,snap?.release);
    }
    renderer.render(scene,first?eyes:inspect);
  }
  function update(time){
    render(time);
    if(playing)frame=requestAnimationFrame(update);
  }
  function play(enabled){
    cancelAnimationFrame(frame);
    playing=enabled;started=performance.now();
    action.textContent=playing?'停止动作':'播放动作';
    action.setAttribute('aria-pressed',playing);
    update(started);
  }
  function select(level,held){
    active=items.get(level);
    first=held||level===0;zoom=1;
    pivot.clear();
    if(level)pivot.add(active.container);
    pivot.rotation.set(-.21,-.32,0);
    for(const entry of items.values())entry.button.setAttribute('aria-pressed',entry===active);
    orbit.disabled=!level;orbit.setAttribute('aria-pressed',!first);wield.setAttribute('aria-pressed',first);
    find('#rotate').hidden=first;find('#color').hidden=!first;find('#look').hidden=!first;
    find('#name').textContent=active.name;
    canvas.style.cursor=first?'ns-resize':'grab';
    play(false);
  }
  for(const [level,name,roll] of entries){
    const container=new T.Group(),model=batchRigid(tool(level,models));
    const bounds=new T.Box3().setFromObject(model,true);
    model.position.sub(bounds.getCenter(new T.Vector3()));
    container.add(model);container.rotation.z=roll||0;
    const size=new T.Box3().setFromObject(container,true).getSize(new T.Vector3());
    const button=document.createElement('button'),icon=document.createElement('canvas');
    items.set(level,{level,name,container,model,roll,size,button});
    select(level,!level);
    icon.width=width;icon.height=height;
    icon.getContext('2d').drawImage(canvas,0,0);
    button.append(icon,name);
    button.onclick=()=>select(level,first);
    find('nav').append(button);
  }
  action.onclick=()=>play(!playing);
  orbit.onclick=()=>select(active.level,false);
  wield.onclick=()=>select(active.level,true);
  find('#swatch').oninput=event=>{skin.set(event.target.value);render(performance.now())};
  canvas.onpointerdown=event=>{
    drag={x:event.clientX,y:event.clientY,pitch:first?pitch:pivot.rotation.x,yaw:pivot.rotation.y};
    canvas.setPointerCapture(event.pointerId);
  };
  canvas.onlostpointercapture=()=>{drag=null};
  canvas.onpointermove=event=>{
    if(!drag)return;
    if(first)pitch=T.MathUtils.clamp(drag.pitch-(event.clientY-drag.y)*.005,-1.52,.75);
    else pivot.rotation.set(drag.pitch+(event.clientY-drag.y)*.012,drag.yaw+(event.clientX-drag.x)*.012,0);
    render(performance.now());
  };
  canvas.onwheel=event=>{
    if(first)return;
    event.preventDefault();
    zoom=T.MathUtils.clamp(zoom*Math.exp(-event.deltaY*.001),.55,2.5);
    render(performance.now());
  };
  const resize=()=>{
    width=Math.max(canvas.clientWidth,1);height=Math.max(canvas.clientHeight,1);
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    renderer.setSize(width,height,false);
    render(performance.now());
  };
  pitch=0;
  select(0,true);
  resize();
  new ResizeObserver(resize).observe(canvas);
}
setup().catch(error=>{find('#name').textContent='模型加载失败';console.error(error)});
