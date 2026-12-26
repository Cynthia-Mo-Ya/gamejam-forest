import * as T from '../../vendor/three.module.min.js';
import {part} from '../model.ts';
import {landTime,wakeTiming} from '../../../packages/gameplay/defeat.ts';
import {rescueApex,rescueDive,rescueDuration,rescueImpact,rescueSquash} from '../../../packages/gameplay/rescue.ts';

// Hip travel in metres, then backwards tilt, thigh lift, knee bend, arm
// spread and reach in radians. The legs kick up just as the back hits.
export const prone=landTime*1.52;
export function knockdownClip(root:T.Object3D){
  // Only the rescue compression samples the final pose, kicking the
  // feet up and lifting the hands with the weight on the chest.
  const times=[0,.18,.36,.64,.86,1,1.14,1.38,1.52].map(t=>t*landTime);
  times.push(prone+1);
  const up=    [.660, .600, .685, .620, .490,     .375, .428, .386, .386, .386];
  const back=  [   0,  .06,  .19,  .39,  .55,      .62,  .66,  .68,  .68,  .68];
  const tilt=  [   0,  .22,  .35,  .72, 1.19,     1.67, 1.52, 1.69, 1.69, 1.69];
  const thigh= [   0,  .55,  .47,  .94, 1.41,     1.90, 1.97, 1.29, 1.29, 2.14];
  const bend=  [   0,  .99,  .65, 1.08, 1.02,      .78,  .62,  .56,  .56,  .32];
  const spread=[   0,  .49,  .97, 1.18,  .96,      .60,  .48,  .48,  .44,  .18];
  const reach= [   0,  .20,  .56,  .74,  .45,     -.25, -.04, -.45, -.48,  .33];
  const nod=   [   0, -.18,    0,    0,  .19,     -.10,  .06,    0,    0,  .10];
  return bodyClip(root,'Knockdown',{times,up,back,tilt,thigh,bend,spread,reach,nod});
}

// Lift the head off the pillow first. Fold at the hips, swing the legs
// over the edge and push off with both hands before unfolding to land.
export function wakeClip(root:T.Object3D){
  const {rise,seated,push,land,ready}=wakeTiming;
  const times=[0,rise,.62,.92,seated,push,push+.06,push+.17,land-.10,land,land+.06,land+.12,ready];
  const up=    [ .364, .364, .256, .112, .123, .184, .318, .540, .658, .603, .559, .637, .660];
  const back=Array(times.length).fill(0);
  const tilt=  [ 1.30, 1.29,  .86,  .15, -.12, -.30, -.28, -.06,  .02, -.16, -.23, -.12,    0];
  const thigh= [ 1.32, 1.36, 1.99, 1.92, 1.51, 1.42, 1.23, 1.05,  .46,  .44,  .60,  .30,    0];
  const bend=  [  .31,  .36,  .82,  .67, 1.19, 1.32, 1.42, 1.59,  .84,  .88, 1.16,  .58,    0];
  const spread=[  .30,  .24,  .39,  .28, -.16, -.12,  .10,  .87,  .72,  .14,  .21,  .15,  .09];
  const reach= [ -.22,  .18,  .64,  .16, -.42, -.52, -.54, -.10,  .36,  .40,  .48,  .26,  .03];
  const nod=   [  .08,  .35,  .42,  .24,  .12, -.03, -.06,  .12,  .21,  .05,  .16,  .08,    0];
  return bodyClip(root,'Wake',{times,up,back,tilt,thigh,bend,spread,reach,nod});
}

// Feet tuck on the way up and swing forward during the hang. The seat
// barely drifts at the apex, then accelerates through the last two keys.
export function rescueClip(root:T.Object3D){
  const apex=rescueApex,dive=rescueDive,hit=rescueImpact;
  const times= [   0,  .16,  .27,  .40, apex, (apex+dive)/2, dive, hit-.10, hit-.05,
    hit,hit+.07,hit+.22,hit+.41,hit+.53,hit+.67,hit+.84,hit+.97,rescueDuration];
  const up=    [.660, .435, 1.27, 1.94, 2.16, 2.21, 2.15, 1.98, 1.56, .760, .760, .760, .760, 1.27, 1.47, 1.11, .505, .660]
    .map((y,i)=>y-.23*rescueSquash(times[i]));
  const back=  [   0,  .12,  .04,    0,    0,    0,    0,    0,    0,    0,    0,    0,    0,  .01,  .03,  .06,  .07,    0];
  const tilt=  [   0, -.42, -.21,  .04,  .17,  .35,  .44,  .48,  .50,  .46,  .55,  .50,  .38,  .22, -.10, -.22, -.31,    0];
  const thigh= [   0, 1.03,  .82, 1.42, 1.81, 2.08, 2.27, 2.28, 2.20, 2.12, 2.29, 2.20, 2.04, 1.82, 1.19,  .85,  .71,    0];
  const bend=  [   0, 1.77, 1.26, 1.13,  .86,  .45,  .19,  .13,  .13,  .18,  .17,  .13,  .15,  .44, 1.24, 1.08, 1.42,    0];
  const spread=[   0,  .14, 1.04, 1.93, 2.21, 2.03, 1.75, 1.65, 1.54, 1.20, 1.27, 1.23, 1.26, 1.96, 1.58,  .97,  .34,    0];
  const reach= [   0, -.75,  .41,  .18,  .25,  .46,  .77,  .88,  .97, 1.13, 1.21, 1.25, 1.20,  .35,  .11,  .04,  .65,    0];
  const nod=   [   0,  .16, -.03,  .22,  .36,  .43,  .38,  .33,  .28,  .28,  .26,  .22,  .17,  .03, -.14, -.15,  .26,    0];
  return bodyClip(root,'Rescue',{times,up,back,tilt,thigh,bend,spread,reach,nod});
}

interface BodyClip {
  times:number[];up:number[];back:number[];tilt:number[];thigh:number[];
  bend:number[];spread:number[];reach:number[];nod:number[];splay?:number[];
}
function bodyClip(root:T.Object3D,name:string,{times,up,back,tilt,thigh,bend,spread,reach,nod,splay}:BodyClip){
  // Root maps local Y to forward and Z to up. Author rotations in the
  // model's axes, then convert each one through its parent's bind pose.
  const tracks:T.KeyframeTrack[]=[new T.VectorKeyframeTrack('Hips.position',times,up.flatMap((y,i)=>[0,-back[i],y]))];
  function joint(name:string,angles:(index:number)=>T.Vector3Tuple){
    const bone=part(root,name);
    if(!bone.parent)throw Error('关节未连接 '+name);
    const parent=bone.parent.getWorldQuaternion(new T.Quaternion()).invert();
    const bind=bone.getWorldQuaternion(new T.Quaternion());
    const keys=times.flatMap((_,i)=>{
      const q=new T.Quaternion().setFromEuler(new T.Euler(...angles(i),'YXZ'));
      return q.premultiply(parent).multiply(bind).toArray();
    });
    tracks.push(new T.QuaternionKeyframeTrack(name+'.quaternion',times,keys));
  }
  joint('Hips',i=>[-tilt[i],0,0]);
  joint('Head',i=>[nod[i],0,0]);
  for(const [side,k] of [['Left',1],['Right',-1]] as const){
    joint(side+'UpperLeg',i=>[tilt[i]-thigh[i],0,k*(splay?.[i]??bend[i]*.19)]);
    joint(side+'LowerLeg',i=>[bend[i],0,0]);
    joint(side+'UpperArm',i=>[0,-k*reach[i],k*spread[i]]);
    joint(side+'ForeArm',i=>[0,-k*reach[i]*.54,0]);
  }
  return new T.AnimationClip(name,-1,tracks);
}

// Handlebars, wheel, cab passenger, then scooter pillion. Tuck the
// pillion's feet onto the low inner rails, clear of a full load.
export function ridingClip(root:T.Object3D){
  const times=[0,1,2,3];
  const clip=bodyClip(root,'Rider',{
    times,up:[.66,.66,.66,.66],back:[0,0,0,0],tilt:[-.21,-.09,.05,.05],
    thigh:[1.43,1.46,1.48,1.52],bend:[1.22,1.22,1.62,1.66],splay:[.07,.23,.77,.42],
    spread:[0,0,0,0],reach:[0,0,0,0],nod:[-.17,-.07,.04,.04],
  });
  for(const side of ['Left','Right']){
    clip.tracks.push(new T.VectorKeyframeTrack(side+'LowerLeg.scale',times,[1,1.75,1, 1,1,1, 1,1,1, 1,1,1]));
  }
  return clip;
}
