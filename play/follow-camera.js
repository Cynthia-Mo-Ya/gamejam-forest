// Ease changes in framing in the player's local axes. Mouse turns still
// rotate the entire rig immediately, independent of the frame rate.
export function cameraFollow(){
  let last,slideX=0,slideZ=0,shoulder=0,boom=1;
  const offset=[0,0,0,0,0,0];
  return (s,dt,position,aim,x,y,z,c,v,eye,reset=false)=>{
    const first=!last||reset||last.third!==s.thirdPerson||last.driving!==s.driving||
      Math.hypot(last.x-x,last.z-z)>4;
    const k=first?1:1-Math.exp(-dt*11);
    // Keep a small amount of motion in frame. Distance is bounded even
    // when a board is mounted or a low frame rate produces a large step.
    const dxStep=first?0:x-last.x,dzStep=first?0:z-last.z;
    const moving=Math.min(1,Math.hypot(dxStep,dzStep)/Math.max(.001,dt*3));
    const side=s.driving||s.shop?0:s.chase?.19:.48+.19*moving;
    if(first){slideX=slideZ=0;boom=1;shoulder=side}
    else{
      shoulder+=(side-shoulder)*(1-Math.exp(-dt*4.2));
      if(s.thirdPerson||s.skating!==last.skating){
        slideX-=dxStep;slideZ-=dzStep;
      }
      const decay=Math.exp(-dt*(s.thirdPerson&&!s.driving?7:11));
      const scale=Math.min(decay,(s.driving?.86:.48)/Math.max(.001,Math.hypot(slideX,slideZ)));
      slideX*=scale;slideZ*=scale;
    }
    last={x,z,skating:s.skating,third:s.thirdPerson,driving:s.driving};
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
      p.x+=slideX-(s.thirdPerson?shoulder*v:0);
      p.z+=slideZ+(s.thirdPerson?shoulder*c:0);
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
