import {RoundedBoxGeometry} from '../../play/vendor/RoundedBoxGeometry.js';

export function snuggle({scene,bear,mobile,T}){
  const {sin,cos,PI,abs,exp}=Math,V=(...p)=>new T.Vector3(...p);
  const room=new T.Group();scene.add(room);room.position.set(-26,5,-49);
  const bed=scene.getObjectByName('Den_Bed');
  const plaid=bed.children.find(o=>o.material?.map).material;
  const mat=color=>new T.MeshLambertMaterial({color});
  function piece(geo,m,x,y,z){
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
  function height(x,z){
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
  piece(new T.TubeGeometry(new T.CatmullRomCurve3(seam),84,.105,16),mat(0xffdf9c),0,0,0);
  const base=[],part=name=>bear.getObjectByName(name);
  function save(o){base.push([o,o.quaternion.clone(),o.position.clone(),o.scale.clone()]);}
  const world=o=>o.getWorldPosition(V());
  function adjust(o,q){
    save(o);
    const parent=o.parent.getWorldQuaternion(new T.Quaternion());
    o.quaternion.premultiply(parent.clone().invert().multiply(q).multiply(parent));
  }
  function turn(name,a,axis=V(1,0,0)){
    adjust(part(name),new T.Quaternion().setFromAxisAngle(axis,a));
  }
  function point(name,child,dest){
    const o=part(name),p=world(o);
    adjust(o,new T.Quaternion().setFromUnitVectors(world(part(child)).sub(p).normalize(),dest.sub(p).normalize()));
  }
  function shoot(t,lens){
    save(bear);
    room.visible=true;bear.position.set(-26,6.065,-48.8);bear.scale.setScalar(.77);
    bear.rotation.set(-2.29,0,0);
    const flip=Math.max(0,1-((t-.91)/.36)**2)**2+Math.max(0,1-((t-2.5)/.33)**2)**2;
    turn('Neck',1.03);turn('Head',1.145+.037*cos(t*3.5)-.046*flip);
    turn('Head',-.095+.055*sin(2.4*t),V(0,1,0));
    turn('Head',-.06+.042*cos(t*2.4),V(0,0,1));
    const px=-26.078+.026*sin(2.4*t),py=5.892+.017*sin(3.6*t)+.016*flip,pz=-49.07;
    backlight.position.set(px+26,py-4.795,pz+48.86);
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
  function restore(){
    room.visible=mobile.g.visible=false;
    for(const [o,q,p,s] of base.reverse()){o.quaternion.copy(q);o.position.copy(p);o.scale.copy(s);}
    base.length=0;
  }
  return {shoot,restore};
}
