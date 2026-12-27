import type {GameState} from '../../../packages/simulation/state.ts';
import type {motionHistory} from '../motion.ts';
import type {Guardian} from './bears.ts';
import type {bearTraces} from './bear-traces.ts';
import * as T from '../../vendor/three.module.min.js';

const {PI}=Math;

export function bearView(scene:T.Scene,units:Guardian[],spawn:(model:T.Object3D,x:number,y:number,height:number)=>void){
  const cargoRing=new T.RingGeometry(.91,1,48);
  const lane=new T.BufferGeometry();
  const arrows=[];
  for(const y of [-1.85,-2.62])for(const side of [-1,1]){
    const x=.71*side;
    arrows.push(x,y,0, 0,y-.4,0, x,y-.19,0, 0,y-.4,0, 0,y-.59,0, x,y-.19,0);
  }
  lane.setAttribute('position',new T.Float32BufferAttribute(arrows,3));
  // The hook ring and bow arrows alternate on the same mesh. Match the ring's
  // normal attribute so both use the same precompiled WebGL program.
  lane.computeVertexNormals();
  const telegraphs:T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>[]=units.map(()=>{
    const m=new T.Mesh(cargoRing,new T.MeshBasicMaterial({color:0xffb32e,transparent:true,opacity:.87,depthWrite:false,side:T.DoubleSide}));
    m.name='BearTelegraph';
    m.rotation.x=-PI/2;scene.add(m);return m;
  });
  function update(s:GameState,worldDt:number,photo:boolean,falling:boolean|null,
    motion:Pick<ReturnType<typeof motionHistory>,'sample'>,shadows:T.Object3D[],traces:ReturnType<typeof bearTraces>){
    traces.update();
    units.forEach((o,i)=>{
      const b=motion.sample(s.bears[i]),warning=telegraphs[i];
      o.visible=shadows[i+2].visible=b.visible;
      const bow=b.attack==='bow',hook=b.attack==='cargo'&&!b.rage;
      warning.visible=!photo&&o.visible&&!falling&&!b.rise&&b.windup>0&&(bow||hook);
      if(!o.visible)return;
      spawn(o,b.x,b.y,-.005+(b.launchHeight||0));spawn(shadows[i+2],b.x,b.y,.07);
      if(warning.visible){
        warning.geometry=bow?lane:cargoRing;
        warning.rotation.z=bow?PI/2-b.yaw:0;
        spawn(warning,b.x,b.y,.13);
        warning.scale.setScalar(bow?1:3.18-.5*b.windup);
        warning.material.color.setHex(hook?0xffb32e:b.rage?0xff2916:0xff643a);
      }
      o.rotation.y=PI/2-b.yaw;
      const toothY=b.drag&&b.plan?.kind==='intercept'?traces.tooth.get(b.plan.obstacle):undefined;
      o.userData.animate(worldDt,b,toothY==null?undefined:toothY-o.position.y);
    });
  }
  return {telegraphs,update};
}
