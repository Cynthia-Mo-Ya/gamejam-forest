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
const glow=new T.MeshStandardMaterial({color:0xffebbc,emissive:0xffbd58,emissiveIntensity:1.25});
function lamp(g,x,y,z){
  part(g,new T.CylinderGeometry(.13,.18,.08,12),colors.brass,x,y+.04,z);
  ball(g,colors.red,x,y+.16,z,.125);
  rod(g,colors.brass,[x,y+.18,z],[x,y+.48,z],.026);
  part(g,new T.CylinderGeometry(.16,.25,.29,12),glow,x,y+.56,z).castShadow=false;
  for(const [h,r] of [[.41,.255],[.71,.166]])
    part(g,new T.CylinderGeometry(r,r,.026,12),colors.brass,x,y+h,z);
  ball(g,colors.brass,x,y+.76,z,.045);
}

function bed(g){
  // A 3.25 m long bed gives the 1.6 m-tall Doudou room to sleep stretched
  // out. Its foot still stops short of the central rug and east-door route.
  box(g,colors.dark,-4.72,.36,-3.70,2.68,.30,3.25,.08);
  for(const x of [-6.02,-3.42])for(const z of [-5.18,-2.22])box(g,colors.dark,x,.18,z,.17,.36,.17,.04);
  box(g,colors.pine,-4.72,1.06,-5.39,2.84,1.54,.16,.06);
  for(const x of [-6.08,-3.36]){
    box(g,colors.dark,x,1.01,-5.38,.13,1.94,.19,.025);
    ball(g,colors.pineHi,x,2,-5.38,.105);
  }
  for(const y of [1.03,1.37,1.7])box(g,colors.pineHi,-4.72,y,-5.29,2.6,.046,.04,.012);
  box(g,colors.cream,-4.72,.61,-3.70,2.38,.27,2.96,.10);
  box(g,colors.red,-4.72,.79,-2.62,2.37,.29,.79,.07);
  for(const x of [-5.3,-4.14])box(g,colors.paper,x,.9,-4.86,1.04,.27,.62,.13,[-.17,0,0]);
  for(const z of [-4.28,-4.20,-3.22,-3.14])box(g,colors.green,-4.72,.747,z,2.28,.012,.037,.004);
  for(const z of [-2.83,-2.46])box(g,colors.cream,-4.72,.938,z,2.28,.012,.036,.003);
  for(let i=-3;i<=3;i++){
    box(g,colors.pineHi,-4.72+.32*i,.942,-2.62,.04,.01,.7,.004);
    box(g,colors.pineHi,-4.72+.32*i,.79,-2.224,.04,.21,.012,.004);
  }
  box(g,colors.pine,-2.78,.47,-4.73,.58,.88,.56,.05);
  box(g,colors.dark,-2.78,.76,-4.44,.49,.035,.035,.01);
  ball(g,colors.brass,-2.78,.62,-4.44,.039);
  lamp(g,-2.78,.91,-4.73);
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
  box(g,colors.dark,-2.72,.38,3.61,.72,.16,.56,.08);
  for(const x of [-2.98,-2.46])for(const z of [3.42,3.80])box(g,colors.dark,x,.18,z,.09,.38,.09,.02);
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
  for(let i=0;i<28;i++){
    const a=i*PI/14;
    part(g,new T.BoxGeometry(.24,.012,.18),colors.cream,cos(a)*2.32,.032,.68+sin(a)*1.48,[0,-a+.785,0]);
    if(i%2===0)part(g,new T.BoxGeometry(.22,.012,.22),colors.pineHi,cos(a)*1.42,.032,.68+sin(a)*.91,[0,-a+.785,0]);
  }
}

function readingNook(g){
  // South-east reading nook: outside the clear spawn circle and clear of the door.
  box(g,colors.leather,4.72,.39,2.62,1.45,.36,1.34,.15);
  box(g,colors.leather,4.72,1.05,3.13,1.45,.55,.30,.12);
  for(const x of [4.18,5.26])for(const z of [2.14,3.10])box(g,colors.dark,x,.18,z,.14,.35,.14,.03);
  box(g,colors.green,4.72,.67,2.37,1.07,.21,.88,.1);
  for(const x of [4.115,5.325])box(g,colors.leather,x,.77,2.55,.24,.49,1.13,.11);
  box(g,colors.red,4.72,1.02,2.79,.65,.48,.22,.11,[-.19,0,.08]);
  box(g,colors.pine,3.52,.50,3.15,.68,.86,.68,.07);
  box(g,colors.dark,3.52,.94,3.15,.51,.05,.51,.02);
  lamp(g,3.52,.97,3.15);
  // Recessed shelves with individually bound volumes and gilt spine labels.
  box(g,colors.dark,5.12,1.14,4.61,1.76,2.26,.09,.03);
  for(const x of [4.28,5.96])box(g,colors.pine,x,1.14,4.37,.12,2.26,.57,.025);
  for(const [i,y] of [.18,.87,1.56,2.24].entries()){
    box(g,colors.pineHi,5.12,y,4.37,1.83,.095,.59,.025);
    if(i===3)break;
    for(let k=0;k<7;k++){
      const x=4.48+.208*k,h=.36+.17*Math.abs(sin(5*k-2*i));
      const cover=[colors.red,colors.ink,colors.cream,colors.green][(k+3*i)%4];
      box(g,cover,x,y+.05+h/2,4.35,.185,h,.41,.015);
      box(g,colors.pineHi,x,y+h-.054,4.14,.148,.028,.014,.005);
    }
  }
  part(g,new T.CylinderGeometry(.21,.145,.3,10),colors.red,5.43,2.44,4.36);
  for(let i=-2;i<=2;i++){
    const leaf=ball(g,colors.green,5.43+i*.105,2.69+.05*cos(i),4.36+.08*sin(i),.16);
    leaf.scale.set(.55,1.5,.85);leaf.rotation.z=-.51*i;
  }
}

/** Furniture footprints live in cabin-collision.js. `ground` includes the floor. */
export function furnishCabin(scene,layout,ground){
  const [x0,y0,x1,y1]=layout.buildings_minxy_maxxy.cabin;
  const cx=(x0+x1)/2,cy=(y0+y1)/2,g=new T.Group();g.name='Cabin_Furnishings';
  g.position.set(cx-96,ground(cx,cy)+.012,cy-64);
  bed(g);mapDesk(g);toolWall(g);rug(g);readingNook(g);
  // A small northern crate and stacked blankets complete the occupied feel
  // without encroaching on the east entry or the central spawn circle.
  box(g,colors.pine,4.88,.49,-4.55,1.12,.82,1.05,.06);
  for(const y of [.20,.60])rod(g,colors.pineHi,[4.27,y,-4.55],[5.49,y,-4.55],.035);
  box(g,colors.green,4.88,1.04,-4.55,.92,.25,.78,.08);
  scene.add(batchRigid(g));return g;
}
