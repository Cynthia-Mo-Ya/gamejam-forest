// Ease changes in framing in the player's local axes. Mouse turns still
// rotate the entire rig immediately, independent of the frame rate.
export function cameraFollow(){
  let last,slideX=0,slideZ=0,boom=1;
  const offset=[0,0,0,0,0,0];
  return (s,dt,position,aim,x,y,z,c,v,eye,reset=false)=>{
    const driving=!!(s.driving||s.passenger);
    const first=!last||reset||last.third!==s.thirdPerson||last.driving!==driving||
      Math.hypot(last.x-x,last.z-z)>4;
    const k=first?1:1-Math.exp(-dt*11);
    // Keep a small amount of motion in frame. Distance is bounded even
    // when a board is mounted or a low frame rate produces a large step.
    const dxStep=first?0:x-last.x,dzStep=first?0:z-last.z;
    if(first){slideX=slideZ=0;boom=1}
    else{
      if(s.thirdPerson||s.skating!==last.skating){
        slideX-=dxStep;slideZ-=dzStep;
      }
      const decay=Math.exp(-dt*(s.thirdPerson&&!driving?7:11));
      const scale=Math.min(decay,(driving?.86:.48)/Math.max(.001,Math.hypot(slideX,slideZ)));
      slideX*=scale;slideZ*=scale;
    }
    last={x,z,skating:s.skating,third:s.thirdPerson,driving};
    // Dampen the boom only along the view direction. Sideways inertia and
    // permanent shoulder offsets would move the player off the centre line.
    const glide=slideX*c+slideZ*v;
    function follow(p,i){
      const dx=p.x-x,dz=p.z-z;
      offset[i]+=(dx*c+dz*v-offset[i])*k;
      offset[i+1]+=(p.y-y-offset[i+1])*k;
      offset[i+2]+=(dz*c-dx*v-offset[i+2])*k;
      if(s.thirdPerson){
        p.x=x+c*offset[i]-v*offset[i+2];
        p.y=y+offset[i+1];
        p.z=z+v*offset[i]+c*offset[i+2];
      }
      p.x+=s.thirdPerson?glide*c:slideX;
      p.z+=s.thirdPerson?glide*v:slideZ;
    }
    follow(position,0);follow(aim,3);
    if(!s.thirdPerson)return;
    // Test the real shoulder-to-camera segment, including its lateral offset.
    // A trunk in front of a stopped skater must never retract the camera.
    const dx=position.x-x,dz=position.z-z,len=Math.hypot(dx,dz);
    if(len<.05)return;
    let limit=1;
    for(const tree of s.trees){
      if(tree.cut)continue;
      const ax=tree.x-s.x,az=tree.y-s.y;
      if(Math.abs(ax)>len+1.6||Math.abs(az)>len+1.6)continue;
      const along=(ax*dx+az*dz)/len;
      if(along<=0||along>len+1.3)continue;
      const lateral=Math.abs(ax*dz-az*dx)/len;
      const radius=.23+.34*(tree.scale||1);
      if(lateral>=radius+.85)continue;
      const u=Math.min(1,Math.max(0,(lateral-radius)/.85));
      const edge=Math.min(1,along/.64);
      const near=Math.max(.45,along-radius-.18)/len;
      limit=Math.min(limit,1-(1-near)*(1-u*u*(3-2*u))*edge*edge*(3-2*edge));
    }
    // A broad soft margin eases the boom in before contact and out after it.
    boom+=(limit-boom)*(first?1:1-Math.exp(-dt*(limit<boom?22:7)));
    position.x=x+dx*boom;position.z=z+dz*boom;
    position.y=eye+(position.y-eye)*Math.max(.28,boom);
  };
}

// Keep independent framing for walking, driving and the first-person lens.
// The existing follow rig smooths third-person distance before collision checks.
export function cameraZoom(camera){
  const normal=camera.fov,scales={walk:1,drive:1,first:1};
  return (dt,third,mounted,ride,delta,active)=>{
    const mode=!third?'first':mounted?'drive':'walk';
    const near=!third?.61:!mounted?.52:ride===6?.68:ride===5?.46:.33;
    let scale=active?Math.max(near,scales[mode]):1;
    if(active&&delta){
      scale=Math.min(third?1.85:1.34,Math.max(near,scale*Math.exp(delta)));
      scales[mode]=scale;
    }
    const target=third||scale===1?normal:Math.atan(Math.tan(normal*Math.PI/360)*scale)*360/Math.PI;
    if(target!==camera.fov){
      const k=third||!active||Math.abs(target-camera.fov)<.02?1:1-Math.exp(-dt*13);
      camera.fov+=(target-camera.fov)*k;
      camera.updateProjectionMatrix();
    }
    return third?scale:1;
  };
}

// Swing the boom up over the highest point along the sight line. A camera
// above the ground at its endpoint can still be behind an intervening ridge.
export function clearSlope(position,x,y,z,mapX,mapY,ground){
  const dx=position.x-x,dz=position.z-z,reach=Math.hypot(dx,dz);
  if(reach<.1)return;
  const height=position.y-y,steps=Math.ceil(reach/.75);
  let grade=height/reach;
  for(let i=1;i<=steps;i++){
    const t=i/steps;
    const rise=ground(mapX+dx*t,mapY+dz*t)-y;
    // Leave room above the turf for the rear wheels and the whole bed.
    grade=Math.max(grade,(rise-.08)*1.3/(reach*t)+.16);
  }
  if(grade<=height/reach)return;
  const horizontal=Math.hypot(reach,height)/Math.hypot(1,grade);
  position.x=x+dx*horizontal/reach;
  position.z=z+dz*horizontal/reach;
  position.y=y+horizontal*grade;
}
