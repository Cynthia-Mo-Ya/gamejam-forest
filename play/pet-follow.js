// Map metres, independent of the camera, player pose and animation clock.
const {atan2,cos,sin,hypot,min,max,PI}=Math;
const gap=(a,b)=>hypot(b.x-a.x,b.y-a.y);
const clamp=(v,limit)=>max(-limit,min(limit,v));

export function createPetFollow(canWalk=()=>true){
  const pet={x:0,y:0,yaw:0,speed:0};
  const trail=[],target={};
  let lastX,lastY,heading,side,stuck,order,startX,startY;

  function clear(from,to){
    const n=Math.ceil(gap(from,to)/.22);
    for(let i=1;i<=n;i++){
      if(!canWalk(from.x+(to.x-from.x)*i/n,from.y+(to.y-from.y)*i/n))return false;
    }
    return true;
  }

  function spawn(s){
    lastX=s.x;lastY=s.y;heading=s.yaw||0;
    stuck=pet.speed=0;order=null;trail.length=0;
    // Pick an open spot beside the player just once, including after travel.
    pet.x=s.x;pet.y=s.y;
    for(const turn of [1.62,-1.62,2.55,-2.55,.8,-.8,PI,0]){
      side=turn<0?-1:1;
      target.x=s.x+cos(heading+turn)*1.1;
      target.y=s.y+sin(heading+turn)*1.1;
      if(clear(s,target)){pet.x=target.x;pet.y=target.y;break}
    }
    pet.yaw=atan2(s.y-pet.y,s.x-pet.x);
  }

  function step(dt,s,job){
    const dx=s.x-lastX,dy=s.y-lastY,moved=hypot(dx,dy);
    if(lastX==null||moved>5)spawn(s);
    else if(dt<=0)return pet;
    else if(moved>.0001){
      // Choose the nearer flank on a U-turn. Turning in place has no effect.
      heading=atan2(dy,dx);
      const across=(pet.y-s.y)*cos(heading)-(pet.x-s.x)*sin(heading);
      if(side*across<-.4)side=-side;
      lastX=s.x;lastY=s.y;
    }
    if(!trail.length||gap(trail.at(-1),s)>.24){
      trail.push({x:s.x,y:s.y});
      if(trail.length>72)trail.shift();
    }
    if(job){
      if(order!==job){
        order=job;startX=pet.x;startY=pet.y;
        pet.speed=stuck=0;
      }
      // Reach the bark before the first animated hit, even on a slow frame.
      const t=min(1,job.elapsed/.38),u=t*t*(3-2*t);
      pet.x=startX+(job.x-startX)*u;
      pet.y=startY+(job.y-startY)*u;
      pet.yaw=job.yaw;
      return pet;
    }

    const distance=gap(pet,s);
    // A little slack lets a stopped companion wait through short steps.
    const wait=!order&&!pet.speed&&distance>.72&&distance<1.32;
    order=null;
    let next=target,stop=.055;
    if(!wait){
      const c=cos(heading),v=sin(heading);
      target.x=s.x-v*side*1.08-c*.04;
      target.y=s.y+c*side*1.08-v*.04;
      if(!clear(s,target)||!clear(pet,target)){
        // On narrow paths fall in behind. Follow the player's recent turns
        // around a tree or through a doorway instead of cutting the corner.
        next=s;stop=1.02;
        if(!clear(pet,s)){
          next=null;stop=0;
          for(let i=trail.length-1;i>=0;i--){
            const p=trail[i];
            if(gap(p,pet)>.05&&clear(pet,p)){next=p;break}
          }
        }
      }
    }
    if(!next){
      pet.speed=0;
      stuck+=dt;
      if(stuck>1&&distance>4)spawn(s);
      return pet;
    }
    stuck=0;
    const length=wait?0:gap(pet,next),remaining=max(0,length-stop);
    const desired=min(12,remaining*8);
    pet.speed+=clamp(desired-pet.speed,dt*48);
    const travel=min(remaining,pet.speed*dt);
    let yaw=atan2(s.y-pet.y,s.x-pet.x);
    if(travel>0){
      yaw=atan2(next.y-pet.y,next.x-pet.x);
      const x=pet.x+cos(yaw)*travel,y=pet.y+sin(yaw)*travel;
      // The frame may end on a corner between two path samples.
      if(canWalk(x,y)){pet.x=x;pet.y=y}
      else if(canWalk(x,pet.y))pet.x=x;
      else if(canWalk(pet.x,y))pet.y=y;
    }
    if(remaining-travel<.018)pet.speed=0;
    const delta=yaw-pet.yaw;
    pet.yaw+=atan2(sin(delta),cos(delta))*(1-Math.exp(-dt*(pet.speed?14:6)));
    return pet;
  }
  return {step,reset(){lastX=null}};
}
