import * as T from '../../vendor/three.module.min.js';
import {part} from '../model.ts';

// Phase, ankle X, sole lift, ankle Z, toe angle. +X is the rider's left,
// +Z points toward the nose. The rear foot scoops the tail on a shove-it.
type Key=[number,number,number,number,number];
type Leg='Left'|'Right';
const flick:Key[]=[
  [.07,.07,.035,.25,-.51],[.14,.15,.08,.32,-.29],[.23,.27,.16,.33,-.12],
  [.37,.20,.22,.26,-.28],[.49,.14,.235,.22,-.47],[.65,.07,.18,.19,-.60],
];
const scoop:Key[]=[
  [.06,-.025,.035,-.26,-1.27],[.16,-.18,.16,-.33,-1.66],[.25,-.31,.225,-.22,-1.95],
  [.41,-.19,.285,-.125,-1.54],[.57,.05,.245,-.18,-1.12],[.68,.045,.18,-.23,-1.08],
];
const tricks:Record<string,Record<Leg,Key[]>>={
  kick:{Left:flick,Right:[
    [.07,-.01,.025,-.225,-1.24],[.16,-.016,.145,-.225,-1.16],[.26,-.024,.23,-.21,-1.20],
    [.46,-.028,.27,-.19,-1.28],[.65,-.014,.21,-.21,-1.24],
  ]},
  // Lead with the heel, then open the front knee away from the rolling deck.
  heel:{Left:[
    [.07,.01,.06,.24,-.41],[.17,-.12,.19,.28,.12],[.26,-.205,.255,.26,.39],
    [.41,.025,.32,.20,.18],[.55,.185,.295,.21,-.06],[.67,.105,.19,.19,-.38],
  ],Right:[
    [.07,.02,.045,-.20,-1.18],[.17,.08,.17,-.25,-1.08],[.32,.05,.24,-.29,-.93],
    [.53,-.12,.255,-.27,-1.47],[.67,-.08,.18,-.215,-1.38],
  ]},
  shove:{Left:[
    [.08,.055,.085,.16,-.64],[.17,.08,.185,.13,-.53],[.32,.15,.30,.11,-.38],
    [.49,.23,.265,.14,-.29],[.65,.115,.18,.22,-.56],
  ],Right:scoop},
  tre:{Left:flick,Right:scoop},
  // Both soles tuck close to the hips to clear the vertical nose and tail.
  dolphin:{Left:[
    [.08,.055,.09,.27,-.56],[.17,.095,.22,.32,-.41],[.30,.18,.36,.24,-.18],
    [.46,.21,.40,.13,-.22],[.63,.155,.36,.15,-.41],[.70,.08,.24,.18,-.56],
  ],Right:[
    [.08,-.036,.105,-.21,-1.27],[.17,-.095,.24,-.20,-1.25],[.30,-.14,.365,-.13,-1.13],
    [.46,-.16,.39,-.095,-1.19],[.63,-.125,.36,-.21,-1.31],[.70,-.06,.24,-.23,-1.28],
  ]},
  // On the half-flip, drop the toe toward the rail and lift it a second time.
  casper:{Left:[
    [.08,.105,.07,.225,-.43],[.17,.215,.17,.23,-.31],[.30,.235,.26,.18,-.15],
    [.45,.05,.145,.23,-.97],[.57,-.075,.29,.29,-1.16],[.67,.02,.205,.25,-.8],
  ],Right:[
    [.09,-.015,.09,-.23,-1.27],[.18,-.055,.185,-.25,-1.38],[.32,-.09,.215,-.23,-1.34],
    [.46,-.19,.33,-.25,-1.57],[.62,-.15,.2,-.29,-1.56],
  ]},
};
export const starts=new Map(Object.keys(tricks).map((id,i)=>[id,i]));

// Bake a two-foot stance once in the model's frame. Keep the idle motion
// above the waist, including the shoulder the log rests on. Local +Z is
// the nose of the board, and the Stand socket is level with the soles.
export function skateLegs(root:T.Object3D){
  const tracks:T.KeyframeTrack[]=[];
  const hips=part(root,'Hips'),up=new T.Vector3(0,1,0);
  const crouch=.065;
  // The imported Root bone maps local Z to model-space Y.
  const position=hips.position.clone();
  position.z-=crouch;
  tracks.push(new T.VectorKeyframeTrack('Hips.position',[0],position.toArray()));
  const orientation=(bone:T.Object3D)=>bone.getWorldQuaternion(new T.Quaternion());
  function leg(side:Leg,stance:[number,number,number,number],catchHeight:number){
    const thigh=part(root,side+'UpperLeg'),shin=part(root,side+'LowerLeg');
    const foot=part(root,side+'Foot');
    const hip=thigh.getWorldPosition(new T.Vector3());
    hip.y-=crouch;
    const base=foot.getWorldPosition(new T.Vector3()).y;
    const a=shin.position.length(),b=foot.position.length();
    const times=[],upperKeys=[],lowerKeys=[],footKeys=[];
    // Store each move in a one-second interval of the paused clip. The
    // jump clock seeks both knees and the board with the same phase.
    const catchPose=[.75,stance[0],catchHeight,stance[2],stance[3]];
    for(const [id,start] of starts)for(const [t,x,y,z,yaw] of [
      [0,...stance],...tricks[id][side],catchPose,[.85,...stance],
    ]){
      // Bend the knee toward the toes without stretching either leg.
      const ankle=new T.Vector3(x,base+y,z);
      const axis=ankle.clone().sub(hip),d=axis.length();
      const along=(d*d+a*a-b*b)/(2*d);
      axis.normalize();
      const turn=new T.Quaternion().setFromAxisAngle(up,yaw);
      const pole=new T.Vector3(0,0,1).applyQuaternion(turn).projectOnPlane(axis).normalize();
      const knee=hip.clone().addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
      function aim(bone:T.Object3D,direction:T.Vector3){
        const q=orientation(bone).premultiply(turn);
        return new T.Quaternion().setFromUnitVectors(up.clone().applyQuaternion(q),direction.normalize()).multiply(q);
      }
      const upper=aim(thigh,knee.clone().sub(hip)),lower=aim(shin,ankle.sub(knee));
      times.push(start+t);
      upperKeys.push(...orientation(hips).invert().multiply(upper).toArray());
      lowerKeys.push(...upper.invert().multiply(lower).toArray());
      footKeys.push(...lower.invert().multiply(turn).multiply(orientation(foot)).toArray());
    }
    for(const [bone,values] of [[thigh,upperKeys],[shin,lowerKeys],[foot,footKeys]] as const)
      tracks.push(new T.QuaternionKeyframeTrack(bone.name+'.quaternion',times,values));
  }
  leg('Left',[.04,0,.18,-.65],.10);
  leg('Right',[-.01,0,-.21,-1.24],.12);
  return new T.AnimationClip('SkateLegs',starts.size,tracks);
}
