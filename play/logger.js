import * as T from './vendor/three.module.min.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';

// A compact, toy-like logger built from rounded solids. He faces +Z so the
// existing world yaw convention and the hand-held tool offset stay unchanged.
const material=(color,metalness=0,roughness=.72)=>new T.MeshStandardMaterial({color,metalness,roughness});
const colors={
  skin:material(0xe7a071,0,.67), skinHi:material(0xf5b889,0,.62),
  hair:material(0x4d3028,0,.84), green:material(0x18806d,.08,.43),
  orange:material(0xde6136,0,.73), denim:material(0x245979,.05,.62),
  denimHi:material(0x4b86a0,.08,.48), leather:material(0x4a3029,.02,.72),
  sole:material(0x202927,.02,.72), brass:material(0xdca849,.65,.25),
  dark:material(0x263430,.04,.62), white:material(0xf3e7d2,0,.6)
};
const part=(group,geo,mat,x=0,y=0,z=0,rot=[])=>{
  const o=new T.Mesh(geo,mat);o.position.set(x,y,z);if(rot.length)o.rotation.set(...rot);
  o.castShadow=o.receiveShadow=true;group.add(o);return o;
};
const rounded=(g,mat,x,y,z,w,h,d,r=.06,rot=[])=>part(g,new RoundedBoxGeometry(w,h,d,3,r),mat,x,y,z,rot);
const ball=(g,mat,x,y,z,rx,ry,rz)=>{
  const o=part(g,new T.SphereGeometry(1,14,10),mat,x,y,z);o.scale.set(rx,ry,rz);return o;
};
const rod=(g,mat,a,b,r=.035)=>{
  const v=new T.Vector3(...b).sub(new T.Vector3(...a)),p=new T.Vector3(...a).add(new T.Vector3(...b)).multiplyScalar(.5);
  const o=part(g,new T.CylinderGeometry(r,r,v.length(),8),mat,p.x,p.y,p.z);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return o;
};

function boot(side){
  const g=new T.Group();g.name=`Logger_Boot_${side>0?'R':'L'}`;
  rounded(g,colors.leather,0,.16,.055,.30,.25,.49,.07);
  rounded(g,colors.sole,0,.058,.095,.33,.075,.54,.025);
  for(const y of [.145,.205])rod(g,colors.brass,[-.105,y,.225],[.105,y,.225],.011);
  return g;
}
function leg(side){
  const g=new T.Group();g.name=`Logger_Leg_${side>0?'R':'L'}`;
  // Hip pivots sit at the body base. All lower detail travels with this group.
  rounded(g,colors.denim,0,-.277,0,.31,.61,.34,.10);
  rounded(g,colors.denimHi,side*.115,-.10,.176,.055,.19,.023,.012);
  for(const y of [-.35,-.20])rod(g,colors.denimHi,[-.13,y,.18],[.13,y,.18],.009);
  const shoe=boot(side);shoe.position.set(0,-.77,.035);g.add(shoe);
  return g;
}
function arm(side){
  const g=new T.Group();g.name=`Logger_Arm_${side>0?'R':'L'}`;
  rounded(g,colors.orange,0,-.19,.005,.23,.40,.27,.09);
  // Dark cuff, wrist and mitten-shaped hand are readable from the chase view.
  rounded(g,colors.denim,0,-.405,.008,.245,.095,.28,.028);
  ball(g,colors.skin,0,-.505,.035,.125,.15,.135);
  for(const x of [-.047,.047])rounded(g,colors.skinHi,x,-.535,.132,.044,.062,.082,.018);
  return g;
}

export function logger(){
  const g=new T.Group();g.name='Logger';
  // Boots, legs and arms remain groups. batchRigid can merge their stationary
  // pieces while the group transforms remain available to the run animation.
  const leftLeg=leg(-1),rightLeg=leg(1),leftArm=arm(-1),rightArm=arm(1);
  leftLeg.position.set(-.17,.69,0);rightLeg.position.set(.17,.69,0);
  leftArm.position.set(-.38,1.33,0);rightArm.position.set(.38,1.33,0);
  g.add(leftLeg,rightLeg,leftArm,rightArm);

  // Rounded torso and bright orange work shirt over proper bib overalls.
  ball(g,colors.orange,0,1.35,0,.45,.52,.29);
  rounded(g,colors.orange,0,1.13,.03,.75,.49,.49,.16);
  rounded(g,colors.denim,0,1.18,.23,.48,.42,.13,.06);
  rounded(g,colors.denim,0,.94,.115,.60,.25,.31,.06);
  for(const side of [-1,1]){
    rod(g,colors.denimHi,[side*.30,1.53,.18],[side*.19,1.19,.275],.034);
    ball(g,colors.brass,side*.19,1.19,.29,.037,.037,.018);
  }
  rounded(g,colors.denimHi,0,.91,.275,.23,.08,.025,.009);
  for(const side of [-1,1])ball(g,colors.brass,side*.095,.91,.30,.021,.021,.012);
  rounded(g,colors.leather,0,.83,.02,.74,.065,.34,.018);
  rounded(g,colors.brass,0,.83,.207,.13,.11,.026,.018);

  // Crossed straps, a rear yoke and patch pockets face the chase camera.
  rounded(g,colors.denim,0,.846,-.079,.70,.298,.388,.108);
  for(const side of [-1,1]){
    rod(g,colors.denim,[side*.257,1.583,-.082],[-side*.172,1.025,-.306],.053);
    rod(g,colors.denim,[side*.257,1.583,-.082],[side*.30,1.53,.18],.053);
    ball(g,colors.brass,side*.154,1.043,-.329,.035,.035,.026);
    rounded(g,colors.denimHi,side*.158,.802,-.272,.217,.153,.045,.021);
    rod(g,colors.brass,[side*.067,.839,-.301],[side*.252,.839,-.301],.01);
  }
  // Neck, friendly stylised face, ears, hairline and a soft green cap.
  rounded(g,colors.skin,0,1.72,.01,.25,.18,.24,.06);
  ball(g,colors.skin,0,1.89,.025,.36,.38,.32);
  for(const side of [-1,1]){
    ball(g,colors.skinHi,side*.35,1.88,.025,.06,.105,.075);
    ball(g,colors.dark,side*.115,1.94,.302,.039,.052,.018);
    ball(g,colors.white,side*.115,1.951,.309,.019,.025,.012);
  }
  ball(g,colors.skinHi,0,1.82,.325,.09,.055,.035);
  ball(g,colors.hair,0,1.929,-.136,.354,.268,.244);
  for(let i=-2;i<=2;i++)ball(g,colors.hair,i*.106,1.82,-.244+.017*i*i,.106,.095,.124);
  ball(g,colors.green,0,2.125,.01,.37,.16,.34);
  ball(g,colors.green,0,2.049,.272,.345,.044,.249);
  rounded(g,colors.leather,0,2.079,-.337,.229,.049,.033,.014);
  ball(g,colors.brass,0,2.28,.014,.042,.029,.042);
  rounded(g,colors.brass,0,2.12,.335,.075,.075,.026,.008);

  const hips=[];
  for(const side of [-1,1]){
    const hip=new T.Group();hip.name="Denim";g.add(hip);
    ball(hip,colors.denim,0,0,0,.188,.19,.158);
    rounded(hip,colors.denimHi,0,.018,-.137,.172,.143,.041,.026);
    rod(hip,colors.brass,[-.074,.061,-.162],[.074,.061,-.162],.008);
    hips.push({hip,side});
  }
  // The seam opens out onto a dark fabric lining. Torn threads and the
  // expanding puffs share one moving outlet on the back of the jeans.
  const vent=new T.Group();vent.name="Denim_TornSeam";g.add(vent);
  const seam=new T.Group();vent.add(seam);
  ball(seam,colors.dark,0,0,0,.133,.098,.034);
  for(let i=0;i<17;i++){
    const a=i*Math.PI*2/17,b=a+.31,r=.12+.019*Math.sin(i*47);
    const x=Math.cos(a)*r,y=Math.sin(a)*r*.74;
    rod(seam,colors.denimHi,[x,y,-.02],[.133*Math.cos(b),.095*Math.sin(b),-.02],.023);
    rod(seam,colors.white,[x,y,-.027],[1.2*x,1.19*y,-.076-.023*Math.sin(i)],.007);
  }
  const clouds=Array.from({length:10},(_,i)=>{
    const m=new T.MeshBasicMaterial({color:[0xe6fb81,0xa7d263,0xcfe97d][i%3],transparent:true,depthWrite:false});
    const socket=new T.Group();vent.add(socket);
    const puff=ball(socket,m,0,0,0,1,1,1);puff.castShadow=puff.receiveShadow=false;
    return puff;
  });
  const clamp=v=>Math.max(0,Math.min(1,Number(v)||0));
  g.userData.animate=(time=0,moving=0,driving=false,air=0,running=false,state={})=>{
    const flex=Math.sin(Math.PI*(state.repelTime||0)/.72);
    for(const {hip,side} of hips){
      hip.position.set(side*(.16+(state.jeans===2?.175*flex:0)),.75,-.13-.19*flex);
      hip.scale.set(1+.47*flex,1+flex*.54,1+flex*(state.jeans===3?4:2));
    }
    const firing=state.jeans===4&&state.repelTime>0;
    vent.visible=firing;
    if(firing){
      const phase=1-state.repelTime/.72;
      vent.position.set(0,.78,-.32-.53*flex);
      seam.scale.setScalar(Math.min(1,flex*3.8));
      for(const [i,puff] of clouds.entries()){
        const t=clamp((phase-.085-i*.035)/.57);
        puff.visible=t>0&&t<1;
        puff.position.set(Math.sin(i*4.1)*.69*t,Math.cos(i*2.4)*t*.42+.28*t,-.065-2.6*t);
        puff.scale.setScalar(.045+t*(.55+.14*(i%3)));
        puff.material.opacity=.71*(1-t);
      }
    }
    const speed=driving?0:clamp(moving);
    const stride=Math.sin(time*(4.8+speed*(running?10.2:7.2)))*speed*(running?1.26:1);
    const lift=Math.abs(stride)*.035;
    leftLeg.rotation.x=stride*.72;rightLeg.rotation.x=-stride*.72;
    leftArm.rotation.x=-stride*.66;rightArm.rotation.x=stride*.66;
    leftArm.rotation.z=-.075-stride*.08;rightArm.rotation.z=.075+stride*.08;
    leftLeg.position.y=.69+lift;rightLeg.position.y=.69+lift;
    if(state.carrying){leftArm.rotation.x=-1.19;leftArm.rotation.z=-.33}
    if(state.swing>0)leftArm.rotation.x=-.63-1.07*Math.sin(Math.PI*state.swing/.32);
    g.rotation.z=stride*.018;
    g.rotation.x=running?.12:0;
    if(air>.05){
      leftLeg.rotation.x=-.85;rightLeg.rotation.x=.56;
      leftArm.rotation.x=.72;rightArm.rotation.x=-.95;
      leftArm.rotation.z=-.65;rightArm.rotation.z=.65;
      leftLeg.position.y+=.12;
    }
  };
  return g;
}
