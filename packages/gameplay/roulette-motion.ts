// Measure the final descent in moving pockets. A half-integer is a brass
// divider, so the motion and sound agree on contact even when a frame drops.
const enter=.535,seat=.96,count=10,drag=1.42;
const slots=(t:number)=>count*(Math.max(0,seat-t)/(seat-enter))**drag;
export const dividerTimes=Array.from({length:count},(_,i)=>
  seat-(seat-enter)*((count-i-.5)/count)**(1/drag));

const {PI,sin}=Math,tau=2*PI;
const clamp=(t:number)=>Math.min(1,Math.max(0,t));
const smooth=(t:number)=>t*t*(3-2*t);
const track=1.201,bank=.201,cup=.821;
const ramp=.06,run=enter-ramp/2,drift=2.3,coast=drift/(1-ramp/2)**2;
const elapsed=(t:number)=>t<ramp?t*t/(2*ramp):t-ramp/2;

// Sample from absolute time so pausing, changing view and dropping frames
// never alter the landing. Rotor and pearl phase use the same positive axis.
export function wheelMotion(step:number,bed:number){
  const entrySpeed=step*count*drag/(seat-enter)-2*coast*(1-enter);
  const pose={angle:PI,rotor:0,radius:track,bottom:bank};
  let start:number|undefined,travel:number,landing:number,entryAngle:number,arc:number,launchRadius:number,launchHeight:number;
  function begin(index:number,offset=0){
    start=pose.rotor;
    // Keep both bodies in their last poses, including the rotor's full turns.
    const remainder=(PI+offset-index*step-start-1.5*tau)%tau;
    travel=1.5*tau+(remainder+tau)%tau;
    landing=PI+offset+tau*(Math.round((pose.angle-PI)/tau)-5);
    entryAngle=landing+step*count-coast*(1-enter)**2;
    arc=pose.angle-entryAngle;
    launchRadius=pose.radius;
    launchHeight=pose.bottom;
  }
  function roll(progress:number){
    if(start===undefined)return pose;
    const t=clamp(progress),time=elapsed(t),q=Math.max(0,1-time/run);
    const tail=coast*(1-ramp/2-time)**2;
    // The last fraction of the wheel turn is independent of the result.
    pose.rotor=start+travel-tail-(travel-drift)*q**2.3;
    if(t<enter){
      // Match both angular position and velocity at the first pocket.
      const tangent=entrySpeed*run;
      const launch=Math.min(t/.072,1),lift=1-smooth(launch);
      const drop=clamp((t-.39)/(enter-.39)),fall=smooth(drop);
      pose.angle=entryAngle+q*(tangent+(arc-tangent)*q);
      pose.radius=track+(launchRadius-track)*lift+(cup-track)*fall;
      pose.bottom=bank+(launchHeight-bank)*lift+(bed-bank)*fall
        +.28*(track-launchRadius)*sin(PI*launch)+.46*drop*drop*(1-drop);
      return pose;
    }
    // A short arc over each rib. Lose energy at each touch, then rock
    // radially inside the final cup with the wheel still coasting.
    const left=slots(t),phase=left%1,last=dividerTimes[count-1];
    const settle=smooth(clamp((t-last)/(1-last)));
    const wobble=.035*sin(4*PI*settle)*(1-settle)**2;
    pose.angle=landing+step*left-tail;
    pose.radius=cup+.012*sin(PI*left)*(left/count)+wobble;
    pose.bottom=bed+4*phase*(1-phase)*(.022+.006*left);
    return pose;
  }
  return {begin,roll};
}
