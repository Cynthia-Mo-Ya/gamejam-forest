import type {Point} from '../../packages/core/math.ts';

// Projection is local to a viewport. Rescue targets and bears belong to
// the simulation and may be frozen or replaced at the next snapshot.
export class ScreenMarkers {
  private positions=new WeakMap<object,Point>();

  get(actor:object):Readonly<Point>|undefined{
    return this.positions.get(actor);
  }
  hide(actor:object){
    this.positions.delete(actor);
  }
  project(actor:object,clip:Point & {z:number},marginX=1,marginY=1){
    if(!(clip.z>-1&&clip.z<1&&Math.abs(clip.x)<=marginX&&Math.abs(clip.y)<=marginY)){
      this.hide(actor);
      return;
    }
    let position=this.positions.get(actor);
    if(!position){
      position={x:0,y:0};
      this.positions.set(actor,position);
    }
    position.x=.5+.5*clip.x;
    position.y=.5-.5*clip.y;
  }
}
