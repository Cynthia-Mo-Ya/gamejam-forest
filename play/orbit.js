const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const delay=2.4;
export function face(s,heading){
  if(s.thirdPerson&&!s.driving){
    s.viewYaw=wrap(s.viewYaw+s.yaw-heading);
    if(Math.abs(s.viewYaw)>.02)s.orbitTime=delay;
  }
  s.yaw=heading;
}

// The movement axes stay put during a continuous key / stick gesture.
// Otherwise rotating the view would also curve a held W, and auto-alignment
// would steer a held A or S in a perpetual circle.
export function orbit(s,controls,forward,dt){
  const look=Number(controls.look)||0,turn=Number(controls.turn)||0;
  const right=Number(controls.right)||0;
  if(!s.thirdPerson&&!s.driving){
    s.moveBasis=null;s.viewYaw=s.orbitTime=0;
    s.yaw+=look+turn;
    return s.yaw+Math.atan2(right,forward);
  }
  if(look||controls.pitch||controls.orbiting){
    s.viewYaw=wrap(s.viewYaw+look);
    s.orbitTime=delay;
  }
  if(s.driving)s.moveBasis=null;
  else if(turn){
    // Explicit turn input (arrow keys, controller) steers the character.
    s.yaw+=turn;s.moveBasis=s.yaw;
    if(s.orbitTime)s.viewYaw=wrap(s.viewYaw-turn);
  }
  if(!s.driving&&(forward||right)){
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
