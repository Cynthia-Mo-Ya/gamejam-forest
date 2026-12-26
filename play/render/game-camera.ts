import type {Controls} from '../../packages/core/controls.ts';
import type {GameState} from '../../packages/simulation/state.ts';
import type {Ground} from '../../packages/core/geography.ts';
import type {DisplayBed} from '../../packages/gameplay/tailgate.ts';
import type {denimPose} from '../../packages/gameplay/denim-action.ts';
import type {cabinMirror} from '../../packages/gameplay/cabin-mirror.ts';
import type {Valley} from '../data/valley.ts';
import * as T from '../vendor/three.module.min.js';
import {cameraFollow,cameraZoom,jumpView,trickLift,fallCamera,wakeCamera,clearSlope} from './follow-camera.ts';
import {rescueApex,rescueImpact} from '../../packages/gameplay/rescue.ts';
import {smooth} from '../../packages/gameplay/travel.ts';
import {viewLean} from './actors/arms.js';
import {shopCamera} from './town/shop-camera.ts';
import {deckHeight} from '../../packages/gameplay/fleet.ts';
import {displayDistance} from '../../packages/gameplay/tailgate.ts';
import {repelSkill} from '../../packages/gameplay/denim-action.ts';

const {sin,cos,hypot,PI}=Math;

type Mirror=NonNullable<ReturnType<typeof cabinMirror>>;
type Motion=Pick<MediaQueryList,'matches'>;
interface Stage {
  mounted?:T.Object3D|null;
  inside?:number[]|false;
  aboveRoof:boolean;
  z:number;
  bob:number;
  lunge:number;
  special:ReturnType<typeof denimPose>|null;
  fall:number;
  settle:number;
}

// Look and zoom follow the current input. The boom tracks the interpolated
// body and uses the same physical room bounds as actors and vehicle beds.
export function gameCamera(camera:T.PerspectiveCamera,layout:Valley,g:Ground,mirror:Mirror,
                           reducedMotion:Motion,displays:DisplayBed[]){
  const aim=new T.Vector3(),out=new T.Vector3();
  const frameShop=shopCamera(layout,g);
  const cabin=layout.buildings_minxy_maxxy.cabin;
  const [,north,east,south]=cabin;
  const followFrame=cameraFollow(),zoomFrame=cameraZoom(camera),frameWake=wakeCamera();
  let rescueFocus=0;

  function constrain(s:GameState,inside:Stage['inside'],aboveRoof:boolean,jumping:boolean){
    const dx=s.x-96,dz=s.y-64;
    // Shorten the smoothed camera boom along the sight line. Clamping
    // each axis separately would swivel the view near a wall or doorway.
    const cx=camera.position.x+96,cy=camera.position.z+64;
    let reach=1;
    // Shop portals and furniture have dedicated boom limits below.
    if(inside===cabin){
      const [w,n,,b]=cabin;
      // The west wall is .55 m thick, including the boards behind the bed.
      if(cx<s.x)reach=Math.min(reach,(s.x-w-.76)/(s.x-cx));
      if(cy<s.y)reach=Math.min(reach,(s.y-n-.4)/(s.y-cy));
      if(cy>s.y)reach=Math.min(reach,(b-.4-s.y)/(cy-s.y));
      camera.position.y=Math.min(camera.position.y,g(s.x,s.y)+2.6);
    }
    // Let the boom go through the cabin door in either direction.
    if(!aboveRoof&&(!jumping||inside===cabin)&&s.y>north&&s.y<south&&Math.max(s.x,cx)>east-3&&Math.min(s.x,cx)<east+3.4){
      if((inside===cabin&&cx>s.x)||(s.x>=east&&cx<s.x)){
        const crossing=s.y+(east-s.x)*(cy-s.y)/(cx-s.x);
        const open=smooth((.96-Math.abs(crossing-layout.nodes.H.y))/.22);
        const wall=inside===cabin?east-.4:east+.48;
        const limit=T.MathUtils.clamp((wall-s.x)/(cx-s.x),0,1);
        reach=Math.min(reach,T.MathUtils.lerp(limit,1,open));
      }
      // The wide attack shot can back into the open door beside the skateboard.
      // Keep it in front of the porch once the player has stepped clear.
      const porch=east+2.2;
      if(s.repelTime>0&&s.x>porch&&cx<porch){
        const limit=(s.x-porch)/(s.x-cx);
        const gap=Math.abs(s.y+(cy-s.y)*limit-layout.nodes.H.y);
        const avoid=smooth((s.x-porch)/1.2)*smooth((3-gap)/.5);
        reach=Math.min(reach,T.MathUtils.lerp(1,limit,avoid));
      }
      const passage=smooth((Math.max(s.x,cx)-east+3)/2.5)*smooth((east+3.4-cx)/1.3);
      camera.position.y=T.MathUtils.lerp(camera.position.y,Math.min(2.48,camera.position.y),passage);
    }
    if(reach<1){
      camera.position.x=dx+Math.max(0,reach)*(cx-s.x);
      camera.position.z=dz+Math.max(0,reach)*(cy-s.y);
    }
    if(inside===cabin&&Math.abs(camera.position.x+96-mirror.x)<mirror.width/2+.14){
      camera.position.z=Math.max(camera.position.z,mirror.y-64+mirror.depth/2+.10);
    }
    frameShop(camera.position,aim,s);
  }

  function frame(s:GameState,dt:number,controls:Controls,stage:Stage){
    const {mounted,inside,aboveRoof,z,bob,lunge,special,fall,settle}=stage;
    const photo=!!controls.photo,third=s.thirdPerson,far=third?1:0;
    const dx=s.x-96,dz=s.y-64,truck=s.truck,c=cos(s.yaw),v=sin(s.yaw);
    const roadPitch=mounted?.rotation.z??0;
    const freeView=!s.defeat&&!s.rescue&&!s.rideHome;
    const waking=s.defeat?.wake!=null;
    // Layer photo framing over the existing walk, vehicle and first-person
    // zoom settings without writing to any of those saved distances.
    const lens=photo?Math.tan(70*PI/360)/Math.tan((controls.fov??70)*PI/360):1;
    if(camera.zoom!==lens){camera.zoom=lens;camera.updateProjectionMatrix()}
    const zoom=zoomFrame(dt,third,!!mounted,s.ride,s.mapOpen||waking?0:controls.zoom??0,waking||freeView&&(third||!s.mapOpen));
    const lookYaw=s.yaw+(s.viewYaw||0),vx=cos(lookYaw),vz=sin(lookYaw);
    const orbitPitch=third?(s.pitch||0):0;
    // A higher angle lets the driver see past the near sidewall while placing logs.
    const jumping=jumpView(s);
    let loading=0;
    if(!jumping&&s.thirdPerson&&!mounted&&(!s.shop||s.shop==='V')){
      if(truck)loading=smooth((5-hypot(s.x-truck.x,s.y-truck.y))/2);
      for(const stand of displays)loading=Math.max(loading,smooth((3.5-displayDistance(s,stand))/2));
    }
    const back=far*(mounted?12.6:4.7-2*loading)*(1+.47*orbitPitch);
    const lift=far*(mounted?7.2:3.15+3.05*loading)*(1-.87*orbitPitch);
    // Leave some of the jump in frame instead of lifting the camera the
    // full distance with the board. First-person eyes stay on the rider.
    const follow=s.skating?deckHeight-trickLift(s):0;
    const eye=z+follow+(mounted?1.96:1.31+.37*far+bob*(s.running?.061:.033)-.22*lunge)-fall*(third?.25:.79);
    const pitch=(s.pitch||0)+(mounted?roadPitch*.53-.09:0);
    const lean=mounted||far?0:viewLean(pitch,s);
    camera.position.set(dx+(lean-back)*vx,eye+lift,dz+(lean-back)*vz);
    aim.set(dx+vx*(lean+4),eye+Math.tan(pitch)*4*(1-far)-far+orbitPitch*1.3,dz+vz*(lean+4));
    if(loading)aim.addScaledVector(out.set(vx,0,vz),-2.5*loading);
    // Use the same forward axis on foot, on the board and with a log.
    let windshield=0;
    if(third&&mounted&&mounted.userData.passengerSeat){
      // Orbiting around the front brings the windscreen into view. Keep
      // the wide chase framing behind the truck, especially with a trailer.
      windshield=smooth((.55-cos(s.viewYaw))/1.1);
      const [front,height]=mounted.userData.seat;
      const distance=(s.ride===6?4.1:s.ride===5?3.25:2.85)*Math.max(1,.88/camera.aspect);
      mounted.localToWorld(out.set(front,height+.39,0));
      aim.lerp(out,windshield);
      out.x-=distance*vx;out.z-=distance*vz;
      out.y=Math.max(out.y+.48-orbitPitch*1.65,g(out.x+96,out.z+64)+.55);
      camera.position.lerp(out,windshield);
    }
    if(third&&!mounted&&!s.chase){
      const distance=3.35*(1+.34*orbitPitch);
      camera.position.lerp(out.set(dx-distance*vx,eye+1.32-1.15*orbitPitch,dz-distance*vz),1-loading);
      aim.lerp(out.set(dx+vx*1.6,eye-.47+orbitPitch,dz+vz*1.6),1-loading);
    }
    if(zoom!==1){
      // Move both endpoints about the subject to preserve framing, including
      // the close view of the occupants when looking through the windshield.
      out.set(dx,z+(mounted?1.25:1),dz).lerp(aim,windshield);
      const amount=1-Math.max(zoom,.68*windshield);
      camera.position.lerp(out,amount);
      aim.lerp(out,amount);
    }
    if(third&&fall){
      aim.lerp(out.set(dx,z+.45,dz),fall*.72);
    }
    if(special&&third&&!inside&&repelSkill(s)!==4){
      const frame=special.bend*(repelSkill(s)===3?1:.45);
      camera.position.addScaledVector(out.set(-vx*2.4,2.2,-vz*2.4),frame);
      aim.lerp(out.set(dx,eye-.88,dz),frame*.78);
    }
    if(inside===cabin){
      const gap=s.y-mirror.y,side=s.x-mirror.x;
      if(third&&!mounted){
        // Move straight in above the head to keep both the player and
        // the reflected face centred as the gap closes.
        const blend=smooth((3.6-gap)/1.65)*smooth((2.25-Math.abs(side))/.98)*smooth((-vz-.56)/.36);
        const close=smooth((1.45-gap)/.95);
        const distance=1.48+.42*gap-.48*close;
        camera.position.lerp(out.set(dx-vx*distance,eye+.9,dz-vz*distance),blend);
        aim.lerp(out.set(dx+vx*gap,eye-.60+orbitPitch,dz+vz*gap),blend);
      }else if(Math.abs(side)<mirror.width/2+.2){
        camera.position.z=Math.max(camera.position.z,mirror.y-64+.21);
      }
    }
    // Leave headroom for the hang, then follow the seat down to contact.
    // With reduced motion use one wider framing throughout the rescue.
    const rescue=s.rescue??s.defeat?.rescuer;
    const impact=rescue?rescue.elapsed-rescueImpact:0;
    const high=!rescue?0:reducedMotion.matches?1:
      smooth(rescue.elapsed/rescueApex)*smooth((.06-impact)/.25);
    if(s.rescue){
      // Frame both players in profile, including the top of the jump.
      const r=s.rescue,side=sin(lookYaw-r.yaw)<0?-1:1;
      const close=reducedMotion.matches?0:smooth((impact+.26)/.29)*smooth((.84-impact)/.44);
      const angle=r.yaw+side*1.87,dist=(3.55-.92*close)*Math.max(1,1.08/camera.aspect);
      aim.set(r.x-96-1.04*cos(r.yaw),g(r.x,r.y)+(r.air||0)+1.1+.38*high-.18*close,r.y-64-1.04*sin(r.yaw));
      camera.position.set(aim.x-dist*cos(angle),aim.y+1.5-.25*close,aim.z-dist*sin(angle));
    }
    if(s.defeat&&!s.hp){
      // Follow the shoulders down. Match the slope under the length of
      // the body, keeping the contact shadow beneath the reclining torso.
      rescueFocus+=((s.defeat.rescuer?1:0)-rescueFocus)*(1-Math.exp(-dt*12));
      const focus=reducedMotion.matches?.55:settle;
      // Leave space beyond the crown for the soul's upward arc on phones.
      const narrow=Math.max(1,(.74+.1*rescueFocus)/camera.aspect);
      const close=reducedMotion.matches?0:smooth((s.defeat.elapsed-.16)/.55)*(1-rescueFocus);
      const radius=(2.65-.47*focus-.65*close+.46*rescueFocus+.5*high)*narrow;
      const shift=(camera.aspect<1?.63:.48)*focus+.17*close;
      const height=2.12+.36*focus-.23*close-(reducedMotion.matches?0:.22*rescueFocus)+.48*high;
      camera.position.set(dx-vx*radius-1.8*shift*c,z+height*narrow,dz-vz*radius-1.8*shift*v);
      const centre=T.MathUtils.lerp(shift,1.02,rescueFocus);
      aim.set(dx-centre*c,z+.85-.51*focus+.56*rescueFocus+.58*high,dz-centre*v);
      const slope=s.onBed||s.onRock?0:g(s.x-1.4*c,s.y-1.4*v)-g(s.x,s.y);
      fallCamera(s,camera.position,aim,camera.aspect,z,slope,reducedMotion.matches);
    }else rescueFocus=0;
    followFrame(s,dt,camera.position,aim,dx,z,dz,vx,vz,eye,!!s.rideHome||!!s.defeat||!!controls.reset);
    frameWake(s,dt,camera.position,aim,camera.aspect,z-(s.air||0),reducedMotion.matches);
    if(third&&freeView&&!inside&&!jumping&&s.x>=218)clearSlope(camera.position,dx,z,dz,s.x,s.y,g);
    if(far&&!mounted)constrain(s,inside,aboveRoof,jumping);
    camera.lookAt(aim);
    camera.getWorldDirection(out);
    return Math.atan2(out.z,out.x);
  }

  // Sample the horizon and board trails before the short impact offsets.
  // This prevents camera shake from rotating the direction of movement.
  function shake(s:GameState,photo:boolean,mounted:boolean,lunge:number,hit:number){
    const third=s.thirdPerson,freeView=!s.defeat&&!s.rescue&&!s.rideHome;
    const lookYaw=s.yaw+(s.viewYaw||0);
    const rescue=s.rescue??s.defeat?.rescuer,impact=rescue?rescue.elapsed-rescueImpact:0;
    if(!third&&!mounted)camera.rotateZ(-.11*lunge*sin(s.dodgeYaw-s.yaw));
    const recoil=s.bearRecoil;
    if(recoil&&freeView&&!photo&&!mounted&&!reducedMotion.matches){
      const age=1-recoil.left/recoil.duration;
      const kick=sin(PI*Math.min(1,age*1.8))*(1-age)**2;
      camera.rotateX((third?.017:.084)*kick);
      if(!third)camera.rotateZ(.052*sin(recoil.yaw-lookYaw)*kick);
    }
    if(hit){
      camera.position.y+=.13*hit*sin(hit*31);
      camera.rotateZ(.026*hit*sin(hit*27));
    }
    if(!reducedMotion.matches&&impact>0&&impact<.25){
      camera.position.y-=.12*sin(impact*PI*8)*(1-impact/.25)**2;
    }
  }
  return {frame,shake};
}
