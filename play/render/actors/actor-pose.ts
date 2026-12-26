import type {Skin} from '../model.ts';
import type {Object3D,Color} from 'three';
import type {PoseState} from '../../../packages/core/state.js';
import type {GameState,Place} from '../../../packages/simulation/state.ts';
import type {HandPose} from './hands.ts';

// Rendering accepts both the full local character and an interpolated peer.
// In particular, only the local carrier can read the physical log transform.
export type ActorPose=Readonly<Place & HandPose & Pick<PoseState,
  'hp'|'defeat'|'rescue'|'reaction'|'bearRecoil'|'trick'|'rideHome'|'passenger'|
  'carve'|'skating'|'skateSpeed'|'flip'|'skateYaw'|'vertical'|'jumpVelocity'|'air'|
  'running'|'onBed'|'onRock'|'mapOpen'|'paused'|'toolIdle'|'toolTime'|'driving'|
  'heldTree'|'stopCut'|'swingTool'|'riderYaw'|'throwTime'|'dodge'|'repelTime'|
  'repelSkill'|'repelYaw'|'shakeTime'|'jeans'|'impacts'|'clampReach'|'springReach'> &
  Partial<Pick<GameState,'mapPaused'|'thirdPerson'|'trees'|'bears'|'passengerTruck'>> & {
    approach?:GameState['approach']|boolean;
    carrying?:GameState['carrying']|{radius?:number;rotation?:never;axis?:never};
    truck?:{ride:number}|null;
    throwAim?:{charge:number}|null;
  }>;

export interface RecoilPose {
  x:number;z:number;lean:number;lag:number;lift:number;
  kick:number;land:number;falling:boolean;scissor:number;
}
export interface Actor {
  root:Object3D;
  body:Skin;
  color:Color;
  animate(dt:number,s:ActorPose,speed:number):RecoilPose|null;
}
