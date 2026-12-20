// Map metres, independent of the camera, player pose and animation clock.
const {atan2,cos,sin,hypot,min,max,PI}=Math;
const gap=(a,b)=>hypot(b.x-a.x,b.y-a.y);
const clamp=(v,limit)=>max(-limit,min(limit,v));
const angle=a=>atan2(sin(a),cos(a));

export function createPetFollow(canWalk=()=>true){
  const pet={x:0,y:0,yaw:0,speed:0};
  const trail=[],target={};
  let lastX,lastY,heading,side,stuck,order;
  const start={};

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
        order=job;
        Object.assign(start,pet);
        stuck=0;
      }
      const travel=job.travel??.38,remaining=min(.38,travel)-job.elapsed;
      const t=min(1,max(0,1-remaining/travel)),u=t*t*(3-2*t);
      const length=job.length??gap(start,job),along=length*u;
      const bend=job.via?gap(start,job.via):0;
      const a=along<bend?start:job.via??start,b=along<bend?job.via:job;
      const k=along<bend?along/bend:(along-bend)/max(.00001,length-bend);
      pet.x=t===1?job.x:a.x+(b.x-a.x)*k;
      pet.y=t===1?job.y:a.y+(b.y-a.y)*k;
      pet.speed=6*t*(1-t)*length/travel;
      // Look along the path, then finish turning to the bark before contact.
      const direction=atan2(b.y-a.y,b.x-a.x);
      const turn=min(1,max(0,remaining/.24))*min(1,length/.8);
      const yaw=job.yaw+angle(direction-job.yaw)*turn;
      pet.yaw+=clamp(angle(yaw-pet.yaw),14*dt);
      return pet;
    }

    const distance=gap(pet,s);
    if(order){
      // Keep the actual flank when dismissed, even if the owner turned
      // while the pet was cutting. A pet already close enough can just wait.
      const across=(pet.y-s.y)*cos(heading)-(pet.x-s.x)*sin(heading);
      if(Math.abs(across)>.1)side=across<0?-1:1;
      pet.speed=0;
      order=null;
    }
    // A little slack lets a stopped companion wait through short steps.
    const wait=!pet.speed&&distance>.72&&distance<1.32;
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
    pet.yaw+=clamp(angle(delta)*(1-Math.exp(-dt*(pet.speed?14:6))),14*dt);
    return pet;
  }
  return {step,reset(){lastX=null}};
}
