import * as T from './vendor/three.module.min.js';

// A deliberately still landmark: it answers "where" at a glance without
// becoming a moving UI effect in the world.  Coordinates are simulation
// coordinates; the rendered valley is offset by (96,64).
const RADIUS=4.6,HEIGHT=132;
const staticMaterial=(color,opacity)=>new T.MeshBasicMaterial({
  color,transparent:true,opacity,depthWrite:false,depthTest:true,
  side:T.DoubleSide,fog:false,toneMapped:false
});

export function destinationLight(scene,ground){
  const column=new T.Group();
  column.name='DestinationBeacon';

  // Broad, translucent body; its bright rim is a separate fixed shell so it
  // stays legible against both forest and cliff rather than relying on motion.
  const body=new T.Mesh(new T.CylinderGeometry(RADIUS,RADIUS,HEIGHT,64,1,true),staticMaterial(0x28bfff,.16));
  body.name='BeaconBody';body.position.y=HEIGHT/2;body.renderOrder=90;
  const rim=new T.Mesh(new T.CylinderGeometry(RADIUS+.09,RADIUS+.09,HEIGHT,64,1,true),staticMaterial(0xb9ffff,.34));
  rim.name='BeaconRim';rim.position.y=HEIGHT/2;rim.renderOrder=91;
  const core=new T.Mesh(new T.CylinderGeometry(.42,.42,HEIGHT+2,32,1,true),staticMaterial(0xe7ffff,.72));
  core.name='BeaconCore';core.position.y=(HEIGHT+2)/2;core.renderOrder=92;

  // Concentric landing marks make the exact destination readable from above
  // and at ground level. They never spin, pulse, resize, or drift.
  const landing=new T.Mesh(new T.RingGeometry(RADIUS-.38,RADIUS,64),staticMaterial(0x82f8ff,.86));
  landing.name='BeaconLandingRing';landing.rotation.x=-Math.PI/2;landing.position.y=.025;landing.renderOrder=93;
  const center=new T.Mesh(new T.RingGeometry(.58,.76,40),staticMaterial(0xe8ffff,.92));
  center.name='BeaconCenterRing';center.rotation.x=-Math.PI/2;center.position.y=.035;center.renderOrder=94;
  column.add(body,rim,core,landing,center);scene.add(column);

  return s=>{
    const b=s.beacon;
    column.visible=!!b;
    if(!b)return;
    // Do not write to b: its 12-second lifetime is fully owned by simulation.
    // At close range fade only the translucent world marker, keeping view and
    // interaction space clear while leaving its geometry perfectly constant.
    const dist=Math.hypot(s.x-b.x,s.y-b.y);
    const near=T.MathUtils.smoothstep(dist,5,15);
    body.material.opacity=.16*(.16+.84*near);
    rim.material.opacity=.34*(.18+.82*near);
    core.material.opacity=.72*(.08+.92*near);
    landing.material.opacity=.86*(.38+.62*near);
    center.material.opacity=.92*(.5+.5*near);
    column.position.set(b.x-96,ground(b.x,b.y)+.03,b.y-64);
  };
}
