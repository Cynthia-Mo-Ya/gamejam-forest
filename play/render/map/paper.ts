import type {GameState} from '../../../packages/simulation/state.ts';
import type {Cue} from '../../../packages/core/sound-events.ts';
import type {CanWalk} from '../guides/ground-route.ts';
import type {Valley} from '../../data/valley.ts';
import {part} from '../model.ts';
import * as T from '../../vendor/three.module.min.js';
import {createMapArt,paperWidth,paperHeight} from './paper-art.ts';
import {pointerArt} from './paper-markers.ts';
import {foldedSheet} from './paper-material.ts';

const {sin,cos,PI,min,max}=Math;
const {smoothstep,lerp}=T.MathUtils;
const ratio=paperHeight/paperWidth;

export function turnCues(from:number,to:number,cue:Cue){
  if(from<.235&&to>=.235)cue('paperDraw');
  if(from<.65&&to>=.65)cue('paperTurn',-1);
  if(from<.765&&to>=.765)cue('paperTurn',1);
  if(from>.94&&to<=.94)cue('paperTurn',1);
  if(from>.79&&to<=.79)cue('paperFold');
  if(from>.43&&to<=.43)cue('paperStow');
}

// The prop and the camera both travel in the rider's frame (+Z forward,
// -X right). The ordinary follow camera keeps its own independent state.
export function paperMotion(camera:T.PerspectiveCamera,person:T.Object3D,sheet:ReturnType<typeof foldedSheet>,cue:Cue,canWalk:CanWalk){
  const {paper,fold}=sheet;
  const gaze=new T.Vector3(),eye=new T.Vector3(),point=new T.Vector3();
  const view=new T.Quaternion(),euler=new T.Euler();
  const pocket=part(person,'RightGlute');
  const normalNear=camera.near;
  const pose={paper,reach:0,take:0,twist:0,gripL:0,gripR:0,hold:0,lower:0};
  let phase=0,lower=0;
  paper.visible=false;
  function near(value:number){
    if(camera.near===value)return;
    camera.near=value;camera.updateProjectionMatrix();
  }
  return (s:GameState,dt:number,time:number,reduced=false,speed=0,bob=0)=>{
    const previous=phase;
    phase=s.mapOpen?min(1,phase+dt/(reduced?.42:1.04)):max(0,phase-dt/(reduced?.28:.59));
    if(!s.mapOpen&&(s.swing||s.rideHome||s.openMirror||s.defeat))phase=0;
    else if(phase!==previous)turnCues(previous,phase,cue);
    const p=phase;
    // The hand comes forward empty. Reveal the folded sheet between
    // the palms as they part, and hide it there again on the way back.
    paper.visible=p>.60;
    if(!p){lower=0;if(previous)near(normalNear);return null}
    const left=smoothstep(p,.64,.898),right=smoothstep(p,.758,1);
    if(previous!==p)fold(left,right);
    const open=smoothstep(p,.63,.985);
    const reading=smoothstep(p,.57,.92);
    const flutter=reduced?0:sin(time*1.8)*reading;
    // Drop the sheet below the horizon during a stride. Ease back to the
    // full-size reading position when the stick or movement keys are released.
    const walking=!s.driving&&!s.passenger&&(s.skating?s.skateSpeed>.1:speed>.02);
    lower=T.MathUtils.damp(lower,walking?1:0,12,dt);
    const moving=lower*reading;
    const step=reduced?0:moving*bob;
    const depth=.45,height=depth*2*Math.tan(camera.fov*PI/360);
    const width=height*min(1.015*camera.aspect,(.975-.36*moving)/ratio);
    const lift=-.003+.002*flutter-.187*height*moving+.004*step;
    // Keep the prop in the viewer’s hands when seated or mid-trick.
    const seated=s.driving||s.passenger||s.repelTime||s.flip||s.dodge||!person.visible||reduced;
    // Let the fingers overlap the corners unless space is too tight to
    // hold the sheet clear of a wall, a load or the dashboard.
    const yaw=s.riderYaw??s.yaw;
    const overlay=p>.94&&(seated||s.carrying||camera.aspect<1.25||
      !canWalk(s.x+depth*cos(yaw),s.y+depth*sin(yaw)));
    paper.material.depthFunc=overlay?T.AlwaysDepth:T.LessEqualDepth;
    paper.renderOrder=overlay?110:0;
    if(seated){
      near(normalNear);
      const show=smoothstep(p,.595,.88);
      paper.position.set(.37*(1-show),-.62*(1-show)+lift,-depth);
      paper.rotation.set(.62*(1-show),-.3*(1-show),-.6*(1-show));
      paper.scale.setScalar(lerp(.4,width,show));
      paper.position.applyQuaternion(camera.quaternion).add(camera.position);
      paper.quaternion.premultiply(camera.quaternion);
      paper.updateMatrixWorld(true);
      return null;
    }

    // Swing in from the existing orbit, following the right wrist past
    // the hip. Ease through the shoulder into the same eyes in both views.
    const third=s.thirdPerson,look=third?smoothstep(p,0,.365):smoothstep(p,0,.62);
    const shoulder=smoothstep(p,.385,.725),eyes=smoothstep(p,.67,.965);
    const seat=s.skating?-.065:0;
    eye.copy(camera.position);person.worldToLocal(eye);
    if(third){
      const radius=lerp(Math.hypot(eye.x,eye.z),1.53,look);
      const bearing=lerp(Math.atan2(eye.x,-eye.z),-.29,look);
      eye.set(radius*sin(bearing),lerp(eye.y,1.48+seat,look),-radius*cos(bearing));
      eye.lerp(point.set(-.52,1.44+seat,-.01),shoulder);
      eye.lerp(point.set(0,1.38+seat,.015),eyes);
      gaze.set(-.16,1+seat,-.19).lerp(point.set(-.295,1.19+seat,.50),shoulder);
      gaze.lerp(point.set(0,1.205+seat,.65),eyes);
    }else{
      eye.lerp(point.set(0,1.38+seat,.015),look);
      gaze.set(-.17*(1-eyes),1.205+seat-.13*(1-eyes),.65);
    }
    eye.y+=.014*step;
    gaze.y+=.014*step;
    camera.position.copy(person.localToWorld(eye));
    view.copy(camera.quaternion);
    camera.lookAt(person.localToWorld(gaze));
    camera.quaternion.slerp(view,1-look);
    // Clip the near side of the head as the camera enters first person.
    near(lerp(normalNear,.218,third?smoothstep(p,.62,.758)*(1-smoothstep(p,.83,.945)):0));
    camera.updateMatrixWorld();

    // Use the hidden centre panel as a moving grip target on the way
    // back to the hip. Follow the animated pelvis in the riding stance too.
    const pull=smoothstep(p,.205,.417),sweep=smoothstep(p,.37,.66);
    const front=smoothstep(p,.585,.867);
    pocket.getWorldPosition(paper.position);person.worldToLocal(paper.position);
    paper.position.x-=.04+.125*pull;
    paper.position.y+=-.087+.28*pull;
    paper.position.z-=.087+.19*pull;
    paper.position.lerp(point.set(-.45,1.075+seat,.39),sweep);
    paper.position.x-=.19*sin(PI*sweep);
    paper.position.y+=.06*sin(PI*sweep);
    paper.rotation.set(-.13-.31*sweep,PI+.25+.67*sin(PI*sweep),.28-.66*sweep,'YXZ');
    paper.position.applyQuaternion(person.quaternion).add(person.position);
    paper.quaternion.premultiply(person.quaternion);
    point.set(0,lift,-depth).applyQuaternion(camera.quaternion).add(camera.position);
    paper.position.lerp(point,front);
    view.setFromEuler(euler.set(-.08*moving,.006*flutter,-.004*flutter+.006*step)).premultiply(camera.quaternion);
    paper.quaternion.slerp(view,front);
    paper.scale.setScalar(lerp(.50,width,open));
    if(p>.60&&p<.675)paper.scale.y*=smoothstep(p,.60,.675);
    paper.updateMatrixWorld(true);
    pose.reach=smoothstep(p,0,.226);
    pose.take=smoothstep(p,.43,.735);
    pose.twist=smoothstep(p,.015,.25)*(1-smoothstep(p,.4,.655));
    pose.gripL=.19+.278*left;
    pose.gripR=.107+.358*right;
    pose.lower=moving;
    pose.hold=smoothstep(p,.30,.675);
    return pose;
  };
}

export function createPaper(scene:T.Scene,camera:T.PerspectiveCamera,person:T.Object3D,layout:Valley,
                            grain:T.Texture,cue:Cue,canWalk:CanWalk,paperArt:HTMLImageElement){
  const art=createMapArt(layout,paperArt);
  const map=new T.CanvasTexture(art.canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const pointer=new T.CanvasTexture(pointerArt());
  pointer.colorSpace=T.SRGBColorSpace;
  const sheet=foldedSheet(map,grain,pointer);
  scene.add(sheet.paper);
  const motion=paperMotion(camera,person,sheet,cue,canWalk);
  return (s:GameState,dt:number,time:number,reduced:boolean,speed:number,bob:number)=>{
    const pose=motion(s,dt,time,reduced,speed,bob);
    if(sheet.paper.visible&&art.update(s,sheet.pin))map.needsUpdate=true;
    return pose;
  };
}
