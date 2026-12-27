import type {Stage,Lens,Phone} from './shot.ts';
import {part as node,isSurface} from '../render/model.ts';
import * as T from '../vendor/three.module.min.js';
import {preparePrograms} from '../render/compile-programs.ts';
import {shadowPrograms} from '../render/world-loading.ts';
import {RoundedBoxGeometry} from '../vendor/RoundedBoxGeometry.js';

// This reverse shot is enclosed by the den. The phone adds a second
// point light, which would otherwise compile new variants of the terrain,
// cable, forest and their shadow casters behind the wall.
export function bedroomView(scene:T.Scene,roots:(T.Object3D|undefined)[]){
  const layer=2,added:T.Object3D[]=[];
  function include(o:T.Object3D){
    if(o.layers.isEnabled(layer))return;
    added.push(o);
    o.layers.enable(layer);
  }
  let active:T.Camera|null=null,mask:number;
  function restore(){
    if(active)active.layers.mask=mask;
    active=null;
  }
  return {
    enter(camera:T.Camera){
      if(!added.length){
        for(const root of roots)root?.traverse(include);
        // Keep mirror-only lights out of the film's shader variants.
        scene.traverse(o=>{if(o instanceof T.Light&&camera.layers.test(o.layers))include(o)});
      }
      restore();
      active=camera;
      mask=camera.layers.mask;
      camera.layers.set(layer);
    },
    restore,
    dispose(){
      restore();
      for(const o of added)o.layers.disable(layer);
      added.length=0;
    }
  };
}

export function snuggle({scene,bear,mobile}:Stage&{mobile:Phone}){
  const {sin,cos,PI,abs,exp}=Math,V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
  const room=new T.Group();scene.add(room);room.position.set(-26,5,-49);
  const bed=node(scene,'Den_Bed');
  const blanketMesh=bed.children.find(o=>isSurface(o)&&'map' in o.material&&o.material.map);
  if(!blanketMesh||!isSurface(blanketMesh))throw Error('熊窝缺少格纹棉被');
  const plaid=blanketMesh.material;
  const mat=(color:number)=>new T.MeshLambertMaterial({color});
  function piece(geo:T.BufferGeometry,m:T.Material,x:number,y:number,z:number){
    const obj=new T.Mesh(geo,m);room.add(obj);obj.position.set(x,y,z);
    obj.receiveShadow=obj.castShadow=true;return obj;
  }
  // Cool light from the display contrasts with the lantern over his shoulder.
  const backlight=new T.PointLight(0xb9e4ff,.31,1.4,1.56);
  room.add(backlight);
  const thread=mat(0xb95430);
  for(const side of [-1,1]){
    const pillow=piece(new RoundedBoxGeometry(1.46,.58,1.30,6,.285),mat(0xffe6af),.59*side,.67,-1.31);
    pillow.rotation.set(1.05,-side*.21,-side*.08);
    for(const dx of [.39,.44]){
      const stripe=piece(new RoundedBoxGeometry(.026,.014,.745,2,.006),thread,0,0,0);
      pillow.add(stripe);stripe.position.set(dx*side,.289,0);
    }
  }
  // Subdivide the entire comforter, including the flat parts. A rolled hem
  // and an eased crest over the knees keep its silhouette soft in profile.
  const blanket=piece(new T.BoxGeometry(2.92,.31,2.17,80,6,60),plaid,0,0,.56);
  const {position,uv}=blanket.geometry.attributes;
  function height(x:number,z:number){
    const side=1/(1+exp(9*(abs(x)-.884)));
    return .03+side*(.545-.18*z+.016*sin(3*z+x)+.03*sin(15*x+4*z)+.15*exp(-9*(z-.74)**2)-.058*exp(-11*(z+.18)**2))+.028*sin(7*x-2*z);
  }
  for(let i=0;i<position.count;i++){
    const v=V().fromBufferAttribute(position,i),b=v.clone().clamp(V(-1.31,-.005,-.935),V(1.31,.005,.935));
    const {x,y,z}=v.sub(b).setLength(.15).add(b);
    position.setXYZ(i,x,y+height(x,z+.56),z);
    uv.setXY(i,(x+.35*y)/1.12,(z+.53*y)/1.12);
  }
  blanket.geometry.computeVertexNormals();
  const seam=Array.from({length:29},(_,i)=>{
    const x=(i-14)*.099;return V(x,height(x,-.43)+.085,-.418);
  });
  const hem=piece(new T.TubeGeometry(new T.CatmullRomCurve3(seam),84,.105,16),mat(0xffdf9c),0,0,0);
  const base:[T.Object3D,T.Quaternion,T.Vector3,T.Vector3][]=[];
  const part=(name:string)=>node(bear,name);
  function save(o:T.Object3D){base.push([o,o.quaternion.clone(),o.position.clone(),o.scale.clone()]);}
  const world=(o:T.Object3D)=>o.getWorldPosition(V());
  function adjust(o:T.Object3D,q:T.Quaternion){
    save(o);
    const parent=o.parent!.getWorldQuaternion(new T.Quaternion());
    o.quaternion.premultiply(parent.clone().invert().multiply(q).multiply(parent));
  }
  function turn(name:string,a:number,axis=V(1,0,0)){
    adjust(part(name),new T.Quaternion().setFromAxisAngle(axis,a));
  }
  function point(name:string,child:string,dest:T.Vector3){
    const o=part(name),p=world(o);
    adjust(o,new T.Quaternion().setFromUnitVectors(world(part(child)).sub(p).normalize(),dest.sub(p).normalize()));
  }
  const den=scene.getObjectByName('Hollow_Den');
  const view=bedroomView(scene,[room,bear,mobile.g,den]);
  function shoot(t:number,lens:Lens,camera:T.PerspectiveCamera){
    view.enter(camera);
    save(bear);
    room.visible=true;bear.position.set(-26,6.065,-48.8);bear.scale.setScalar(.77);
    bear.rotation.set(-2.29,0,0);
    const flip=Math.max(0,1-((t-.91)/.36)**2)**2+Math.max(0,1-((t-2.5)/.33)**2)**2;
    turn('Neck',1.03);turn('Head',1.145+.037*cos(t*3.5)-.046*flip);
    turn('Head',-.095+.055*sin(2.4*t),V(0,1,0));
    turn('Head',-.06+.042*cos(t*2.4),V(0,0,1));
    const px=-26.078+.026*sin(2.4*t),py=5.892+.017*sin(3.6*t)+.016*flip,pz=-49.07;
    backlight.position.set(px+26,py-4.795,pz+48.86);
    backlight.visible=true;
    backlight.intensity=.31+.095*flip;
    scene.add(mobile.g);mobile.g.scale.setScalar(.59);
    mobile.g.position.set(px,py,pz);mobile.g.rotation.set(.39-.085*flip,PI+.09*sin(t*2),.09*sin(2.4*t));mobile.set(0,false);
    for(const side of [-1,1]){
      const key=side>0?'L':'R';
      const arm='UpperArm_'+key,fore='Forearm_'+key,paw='FrontPaw_'+key,claw='FrontClaw_'+key;
      const swipe=side>0?flip:0;
      point(arm,fore,V(-26+.56*side,5.852+.055*swipe,-49.46));
      point(fore,paw,V(px+.29*side,py-.055+.07*swipe,pz));
      point(paw,claw,V(px+.145*side,py-.024+.11*swipe,pz+.112-.154*swipe));

    }
    const p=t/3.3;
    lens([-25.45+.54*p,6.62+.098*p,-45.43-1.68*p],[-26,5.94+.024*p,-49.35],40-6*p,-.012+.022*p);
  }
  // The game model's irises are painted. Attach the sleeping creases
  // and wide-eyed double take directly to the head, in its local space.
  const eyes=new T.Group();part('Head').add(eyes);
  const closed=new T.Group(),wide=new T.Group();eyes.add(closed,wide);
  const fur=mat(0x2e2927),ink=new T.MeshBasicMaterial({color:0x160e0a});
  const white=new T.MeshBasicMaterial({color:0xffefc8});
  const orb=new T.SphereGeometry(1,24,16);
  function oval(parent:T.Object3D,m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number){
    const o=new T.Mesh(orb,m);parent.add(o);
    o.position.set(x,y,z);o.scale.set(w,h,d);return o;
  }
  for(const side of [-1,1]){
    oval(closed,fur,.151,.403,.161*side,.055,.032,.081).rotation.x=.29*side;
    const line=new T.CatmullRomCurve3([V(.154,.438,.095*side),V(.126,.442,.155*side),V(.147,.413,.222*side)]);
    closed.add(new T.Mesh(new T.TubeGeometry(line,16,.009,8),ink));
    oval(wide,white,.152,.436,.161*side,.082,.052,.078);
    oval(wide,ink,.151,.483,.161*side,.034,.013,.028);
    oval(wide,white,.163,.495,.151*side,.009,.005,.009);
  }
  function startle(t:number,jump:number,jolt:number,thud:number){
    save(bear);
    room.visible=eyes.visible=true;
    const open=T.MathUtils.smoothstep(t,18.54,18.609)*(1-T.MathUtils.smoothstep(t,19.02,19.18));
    closed.visible=t<18.57;wide.visible=open>.23;
    wide.scale.x=open*(1+.12*jolt);wide.position.x=.152*(1-wide.scale.x);
    wide.scale.y=.95+.05*open;
    // No phone glow in the split. Retain the one-light render programs.
    backlight.visible=false;
    const stir=Math.max(0,1-((t-18.24)/.094)**2)**2;
    const breath=.019*cos(4*t);
    const up=.16*jump+.089*jolt+.055*stir-.061*thud;
    save(blanket);save(hem);
    blanket.position.y=hem.position.y=.097+up+breath+.018*sin(15*t)*jolt;
    bear.position.set(-26,5.97+up+breath,-48.83+.06*jump);
    bear.scale.setScalar(.77);bear.rotation.set(-2.29,0,0);
    turn('Neck',1.08-.17*jump);
    turn('Head',1.345-.18*jump-.19*jolt+.075*thud);
    turn('Head',-.18*jump,V(0,1,0));
    turn('Head',-.21+.24*jump+.095*stir,V(0,0,1));
    turn('Jaw',.09+.27*jolt+.12*jump);
    for(const side of [-1,1]){
      const id=side>0?'L':'R';
      const a='UpperArm_'+id,f='Forearm_'+id,p='FrontPaw_'+id;
      const lift=.36*jolt+.15*jump+.04*stir+.08;
      point(a,f,V(-26+.58*side,5.84+lift,-49.42));
      point(f,p,V(-26+(.29+.18*jump)*side,5.86+lift,-49.12));
      point(p,'FrontClaw_'+id,V(-26+(.17+.31*jump)*side,5.76+1.6*lift,-48.78));
    }
  }
  function restore(){
    view.restore();
    room.visible=eyes.visible=mobile.g.visible=false;
    for(const [o,q,p,s] of base.reverse()){o.quaternion.copy(q);o.position.copy(p);o.scale.copy(s);}
    base.length=0;
  }
  // The phone adds a second point light for the close-up. Link WebGL
  // programs ahead of playback, before the soundtrack reaches the cut.
  // Use meshes only so the room light is counted exactly once. Projection
  // is synchronous, the driver can finish linking while the menu loads.
  let shadows:ReturnType<typeof shadowPrograms>|undefined;
  function prepare({renderer,camera}:{renderer:T.WebGLRenderer;camera:T.Camera}){
    const group=new T.Group(),meshes=new Set<T.Mesh>();
    const include=(o?:T.Object3D)=>o?.traverse(m=>{if(m instanceof T.Mesh)meshes.add(m)});
    const coat=bear.getObjectByName('GuardianCoat');
    for(const o of [room,mobile.g,coat,den])include(o);
    group.children.push(...meshes);
    const visible=room.visible;
    try{
      room.visible=true;
      const color=preparePrograms(renderer,group,camera,scene);
      // At the cut back outdoors, WebGL draws the first sun map before
      // updating the light list. It still has the close-up's two lamps.
      const casters=[room.children.find(o=>o instanceof T.Mesh),den,coat,scene.getObjectByName('Canyon_HardFaces'),
        scene.getObjectByName('Woodland_pine_wood_shadow')].filter((o):o is T.Mesh=>o instanceof T.Mesh);
      shadows=shadowPrograms(renderer,scene,camera,casters);
      return Promise.all([color,shadows.ready]);
    }finally{room.visible=visible}
  }
  return {shoot,startle,restore,eyes,room,plaid,prepare,dispose(){
    view.dispose();
    shadows?.dispose();
  }};
}
