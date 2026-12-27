import type {Shot} from './shot.ts';
import type {snuggle} from './snuggle.ts';
import * as T from '../vendor/three.module.min.js';
// The director's clock is three seconds behind the finished film here.
// Both lenses photograph the same live frame. Do not advance the simulation
// or touch the main camera between the forest and bedroom exposures.
export function splitTake({scene,camera,renderer,shadows,units}:Shot,bed:ReturnType<typeof snuggle>,
                          key:T.PointLight,compact=false){
  const den=new T.PerspectiveCamera().copy(camera,false);
  const sun=scene.children.find((o):o is T.DirectionalLight=>o instanceof T.DirectionalLight&&o.castShadow);
  if(compact)den.far=14;
  const ease=T.MathUtils.smoothstep;
  let width=0;
  function reset(){
    if(width)camera.clearViewOffset();
    width=0;
  }
  function frame(t:number){
    const enter=ease(t,17.5,17.84),fall=ease(t,18.6,19.45);
    width=enter*(718-48*fall);
    // WebGPU uploads a skeleton only once per frame. Keep the bear out
    // of the forest pass until the bedroom pose has been applied.
    units[1].visible=shadows[3].visible=false;
    const step=ease(t,18.52,18.79)*(1-ease(t,18.81,19.22));
    camera.fov+=enter*(17+4*fall+4*step);
    camera.setViewOffset(1600,900,width*.5+enter*(10-31*(1-fall)),0,1600,900);
  }
  function compose(c:CanvasRenderingContext2D,t:number){
    if(!width)return;
    if(!sun)throw Error('开场分屏缺少日光');
    const jump=ease(t,18.54,18.7),land=ease(t,19.38,19.57);
    const jolt=Math.max(0,1-((t-18.72)/.19)**2)**2;
    const thud=Math.max(0,1-((t-19.43)/.11)**2)**2;
    bed.startle(t,jump,jolt,thud);
    units[1].visible=true;
    key.position.set(-26.57,6.82,-47.8);key.intensity=10;
    // The sun's shadow camera tracked Doudou in the forest. Track the
    // bedroom for this exposure to keep daylight outside the den.
    sun.target.position.set(-26,5,-49);
    sun.position.set(-67,54,-17);
    const shake=.026*jolt+.043*thud;
    den.position.set(-26.22+shake*Math.cos(t*65),6.56+.1*jump+shake*Math.sin(t*72),-46.76-.23*jolt+.17*land);
    den.lookAt(-26,6.02+.14*jump,-49.48);
    den.rotateZ(.027-.046*jump+shake*Math.sin(t*58));
    den.fov=33+4*jump-4*jolt;
    den.updateProjectionMatrix();
    renderer.render(scene,den);

    const edge=1600-width,slant=Math.min(width*.14,87);
    c.save();c.beginPath();
    c.moveTo(edge+slant,0);c.lineTo(edge-slant,900);
    c.lineTo(1600,900);c.lineTo(1600,0);c.closePath();
    c.clip();
    c.drawImage(renderer.domElement,edge*.5,0,1600,900);
    c.restore();
    c.save();c.beginPath();
    c.moveTo(edge+slant,-1);c.lineTo(edge-slant,901);
    c.shadowColor='#251006a8';c.shadowBlur=13;
    c.lineWidth=13;c.strokeStyle='#321a0e';c.stroke();
    c.lineWidth=7;c.strokeStyle='#ffefbd';c.stroke();
    c.restore();
  }
  return {frame,compose,reset,dispose(){reset();den.dispose()},get active(){return width>0}};
}
