const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const delay=2.4;
export function stopTurning(s){
  s.turnGoal=null;
  s.turnRate=0;
}
export function face(s,heading){
  stopTurning(s);
  if(s.thirdPerson&&!s.driving&&!s.passenger){
    s.viewYaw=wrap(s.viewYaw+s.yaw-heading);
    if(Math.abs(s.viewYaw)>.02)s.orbitTime=delay;
  }
  s.yaw=heading;
}

// Exact critically damped spring on the shortest arc. Feet respond to the
// keys immediately, while the body and anything in its hands turn together.
function turnBody(s,dt){
  if(s.turnGoal==null)return;
  const error=wrap(s.turnGoal-s.yaw);
  const omega=30;
  const rate=(s.turnRate||0)*error>0?s.turnRate:0;
  const residual=(error+(omega*error-rate)*dt)*Math.exp(-omega*dt);
  if(Math.abs(residual)<.001||residual*error<=0){
    s.yaw+=error;
    stopTurning(s);
    return;
  }
  s.yaw+=error-residual;
  s.turnRate=(rate+omega*(omega*error-rate)*dt)*Math.exp(-omega*dt);
}

// The movement axes stay put during a continuous touch-stick gesture.
// Otherwise rotating the view would also curve a held W, and auto-alignment
// would steer a held A or S in a perpetual circle.
export function orbit(s,controls,forward,dt){
  const seated=s.driving||s.passenger;
  const look=Number(controls.look)||0,turn=Number(controls.turn)||0;
  const right=Number(controls.right)||0;
  if(controls.mouseLook&&s.thirdPerson&&!seated){
    // Keep world-space camera yaw independent of the avatar. Holding W
    // follows the mouse, and a long strafe can never rotate the camera.
    const view=s.yaw+s.viewYaw+look+turn;
    const moving=forward||right;
    const heading=moving?view+Math.atan2(right,forward):s.yaw+turn;
    s.moveBasis=null;
    s.orbitTime=0;
    if(moving||turn)s.turnGoal=heading;
    turnBody(s,dt);
    s.viewYaw=wrap(view-s.yaw);
    return heading;
  }
  stopTurning(s);
  if(!s.thirdPerson&&!seated){
    s.moveBasis=null;s.viewYaw=s.orbitTime=0;
    s.yaw+=look+turn;
    return s.yaw+Math.atan2(right,forward);
  }
  if(look||controls.pitch||controls.orbiting){
    s.viewYaw=wrap(s.viewYaw+look);
    s.orbitTime=delay;
  }
  if(seated)s.moveBasis=null;
  else if(turn){
    // During a map drag, rotate the stick basis by the swipe, not by
    // the swipe plus the thumb's current angle every frame.
    s.yaw+=turn;
    s.moveBasis=s.mapOpen&&s.moveBasis!=null?s.moveBasis+turn:s.yaw;
    if(s.mapOpen)s.viewYaw=0;
    else if(s.orbitTime)s.viewYaw=wrap(s.viewYaw-turn);
  }
  if(!seated&&(forward||right)){
    s.moveBasis??=s.yaw+s.viewYaw;
    const yaw=s.moveBasis+Math.atan2(right,forward);
    if(Math.abs(wrap(yaw-s.yaw))>1e-6)face(s,yaw);
  }else s.moveBasis=null;
  if(!controls.orbiting){
    s.orbitTime=Math.max(0,s.orbitTime-dt);
    if(!s.orbitTime){
      s.viewYaw*=Math.exp(-dt*2.35);
      if(Math.abs(s.viewYaw)<.001)s.viewYaw=0;
    }
  }
  return s.yaw;
}
