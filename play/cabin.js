import * as T from './vendor/three.module.min.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';
import {batchRigid} from './batch.js';

const {cos,sin,PI}=Math;

// Everything stays close to a wall.  The open 6×6m centre and the east-door
// approach remain completely clear for spawning, turning and carrying logs.
const material=(color,rough=.72,metal=0)=>new T.MeshStandardMaterial({color,roughness:rough,metalness:metal});
const colors={
  pine:material(0x8a4f2d), pineHi:material(0xd79450), dark:material(0x43271f),
  brass:material(0xe1ac49,.27,.62), paper:material(0xf3dc9f), ink:material(0x25434a,.48),
  red:material(0xb94e32), green:material(0x315c4e), wool:material(0xb94c35,.91),
  cream:material(0xf2d3a2), steel:material(0x4a5b59,.38,.58), leather:material(0x55392b)
};
const part=(g,geo,mat,x,y,z,rot)=>{const o=new T.Mesh(geo,mat);o.position.set(x,y,z);if(rot)o.rotation.set(...rot);o.castShadow=o.receiveShadow=true;g.add(o);return o;};
const box=(g,mat,x,y,z,w,h,d,r=.05,rot)=>part(g,new RoundedBoxGeometry(w,h,d,2,r),mat,x,y,z,rot);
const ball=(g,mat,x,y,z,r)=>part(g,new T.SphereGeometry(r,10,7),mat,x,y,z);
const rod=(g,mat,a,b,r=.04)=>{
  const start=new T.Vector3(...a),end=new T.Vector3(...b),v=end.clone().sub(start);
  const o=part(g,new T.CylinderGeometry(r,r,v.length(),8),mat,...start.clone().add(end).multiplyScalar(.5));
  o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return o;
};

function bed(g){
  // North-west alcove, headboard against the wall.  Its foot stops before the
  // central rug, leaving a broad route from the east entry to every wall.
  box(g,colors.dark,-4.72,.36,-4.43,3.22,.30,1.88,.08);
  for(const x of [-6.02,-3.42])for(const z of [-5.14,-3.72])box(g,colors.dark,x,.18,z,.17,.36,.17,.04);
  box(g,colors.pine,-4.72,1.28,-5.30,3.38,1.86,.16,.06);
  box(g,colors.cream,-4.72,.61,-4.45,2.92,.27,1.59,.10);
  box(g,colors.red,-4.72,.79,-3.92,2.91,.29,.61,.07);
  for(const x of [-5.48,-4.0])box(g,colors.paper,x,.86,-5.0,1.06,.20,.48,.09);
  box(g,colors.green,-5.82,1.12,-5.17,.29,.31,.19,.04);
  ball(g,colors.brass,-5.82,1.33,-5.17,.07);
}

function mapDesk(g){
  // A narrow south-wall workbench filled with readable silhouettes.
  box(g,colors.pine,-2.72,1.03,4.50,4.28,.16,.73,.05);
  for(const x of [-4.55,-.89])for(const z of [4.22,4.78])box(g,colors.dark,x,.51,z,.14,1.02,.14,.03);
  box(g,colors.pine,-2.72,.43,4.84,3.76,.16,.20,.04);
  // map, rolled paper, closed logbook and compass
  box(g,colors.paper,-3.14,1.16,4.42,1.42,.027,.47,.018,[0,.10,0]);
  for(const x of [-4.06,-2.18])rod(g,colors.pine,[x,1.19,4.16],[x,1.19,4.69],.065);
  box(g,colors.leather,-1.36,1.18,4.42,.68,.10,.48,.03,[0,-.18,0]);
  ball(g,colors.brass,-.76,1.21,4.46,.15);ball(g,colors.ink,-.76,1.225,4.46,.094);
  box(g,colors.cream,-.24,1.22,4.47,.24,.18,.22,.03);
  rod(g,colors.ink,[-.16,1.37,4.47],[.04,1.51,4.47],.018);
  // wall shelf, tin mug, lamp and a pair of old boots below it
  box(g,colors.dark,-2.72,2.16,5.28,4.62,.15,.20,.03);
  for(const x of [-4.56,-2.72,-.89])box(g,colors.pineHi,x,2.42,5.18,.78,.42,.24,.04);
  ball(g,colors.steel,-4.18,2.25,5.01,.16);box(g,colors.red,-3.14,2.31,5.00,.39,.25,.21,.04);
  ball(g,colors.brass,-2.08,2.27,5.0,.14);rod(g,colors.brass,[-2.08,2.40,5.0],[-2.08,2.66,5.0],.025);
  for(const x of [-4.14,-3.67])box(g,colors.leather,x,.23,4.88,.34,.22,.68,.08);
}

function toolWall(g){
  // The west rack and its protruding tool handles share one collision box.
  box(g,colors.pine,-6.56,1.95,-.98,.16,3.46,6.34,.04);
  for(const z of [-3.1,-1.02,1.1])box(g,colors.pineHi,-6.42,2.38,z,.18,.13,1.42,.02);
  const hang=(z,head)=>{rod(g,colors.leather,[-6.35,1.28,z],[-6.35,3.20,z],.045);box(g,head,-6.35,3.36,z,.16,.47,.24,.03,[0,0,.28]);};
  hang(-2.72,colors.steel);hang(-1.18,colors.brass);hang(.38,colors.steel);
  box(g,colors.pine,-6.17,.56,2.55,.64,.82,1.13,.05);
  for(let i=0;i<4;i++)rod(g,colors.pineHi,[-6.43,.72,2.05+i*.31],[-5.91,.72,2.05+i*.31],.035);
  ball(g,colors.red,-6.02,1.36,2.17,.13);ball(g,colors.green,-6.02,1.36,2.73,.13);
}

function rug(g){
  const rug=part(g,new T.CylinderGeometry(2.63,2.63,.022,20),colors.wool,0,.018,.68,[0,0,0]);
  rug.scale.z=.64;
  const medallion=part(g,new T.CylinderGeometry(.72,.72,.026,16),colors.cream,0,.035,.68);
  medallion.scale.z=.64;
  for(const a of [0,PI/2,PI,PI*1.5]){
    const t=part(g,new T.BoxGeometry(.16,.022,.56),colors.red,cos(a)*1.34,.045,.68+sin(a)*.74,[0,-a,0]);
    t.rotation.y=-a;
  }
}

/** Furniture footprints live in cabin-collision.js. `ground` includes the floor. */
export function furnishCabin(scene,layout,ground){
  const [x0,y0,x1,y1]=layout.buildings_minxy_maxxy.cabin;
  const cx=(x0+x1)/2,cy=(y0+y1)/2,g=new T.Group();g.name='Cabin_Furnishings';
  g.position.set(cx-96,ground(cx,cy)+.012,cy-64);
  bed(g);mapDesk(g);toolWall(g);rug(g);
  // A small northern crate and stacked blankets complete the occupied feel
  // without encroaching on the east entry or the central spawn circle.
  box(g,colors.pine,4.88,.49,-4.55,1.12,.82,1.05,.06);
  for(const y of [.20,.60])rod(g,colors.pineHi,[4.27,y,-4.55],[5.49,y,-4.55],.035);
  box(g,colors.green,4.88,1.04,-4.55,.92,.25,.78,.08);
  scene.add(batchRigid(g));return g;
}
