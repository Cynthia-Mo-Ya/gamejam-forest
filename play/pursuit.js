// Sound summons a ranger. Until the first alarm there are no actors on the map.
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const heading = (a,b) => Math.atan2(b.y-a.y,b.x-a.x);
const point = (x,y) => ({x,y});
const offset = (p,angle,d) => point(p.x+Math.cos(angle)*d,p.y+Math.sin(angle)*d);
// A warning needs time to be understood. The ranger is visible at the edge
// of the forest, roars for a beat, and only then starts covering ground.
export const howlSeconds=1.12, swipeRecovery=1.12;
export const bearProfiles = {
  ranger: {speed:5.65, delay:.8},
  heavy:  {speed:4.45, delay:1.1},
  brush:  {speed:5.85, delay:.72},
  river:  {speed:5.15, delay:.87},
};
export function createPursuit(s, blocked, say, respawn, safe, cue=()=>{}) {
  const profile=b=>bearProfiles[b.kind]||bearProfiles.ranger;
  function hide(b) {
    Object.assign(b,{
      visible:false, chasing:false, walking:false, x:b.homeX, y:b.homeY, yaw:0,
      stun:0, windup:0, lost:0, cooldown:0, retreat:0, hit:0, howl:0, distract:0,
      launchHeight:0,flight:null,bracing:0,dogCalled:false,approaching:false,acquiring:false,acquireTime:0,bumps:0,ram:0,path:[],
      repath:0, sprint:0, rest:5,
    });
  }
  const trail=[];
  function reset() {
    trail.length=0;
    s.bears.forEach(hide);
    Object.assign(s,{
      chase:false,alerted:false,danger:Infinity,windup:0,invulnerable:0,alarm:0,
      approachTime:0,approachDistance:Infinity,approachDirection:0,approachName:""
    });
  }
  reset();
  // All displacement, including recoil, respects trunks, buildings and water.
  const clear=(a,b,ignoreTrees=false)=>{
    const steps=Math.ceil(distance(a,b)/.18);
    for(let i=1;i<=steps;i++) {
      if(b===s && i===steps)break;
      const p=i/steps;
      if(blocked(a.x+(b.x-a.x)*p,a.y+(b.y-a.y)*p,ignoreTrees,true))return false;
    }
    return true;
  };
  function slide(b,angle,amount) {
    const steps=Math.ceil(amount/.22);
    for(let i=0;i<steps;i++){
      const p=offset(b,angle,amount/steps);
      if(blocked(p.x,p.y,false,true))break;
      Object.assign(b,p);
    }
  }
  // Local breadth-first steering, only when line of sight is obstructed.
  // The search seeks a visible exit, so a single tree never needs a full route.
  function detour(b,goal) {
    const directions=[0,1,-1,2,-2,3,-3,4].map(n=>offset(point(0,0),heading(b,goal)+n*Math.PI/4,.78));
    const queue=[{x:b.x,y:b.y,prev:null}],visited=new Set([0]);
    let best=queue[0];
    for(let head=0;head<queue.length&&head<180;head++){
      const here=queue[head];
      if(distance(here,goal)<distance(best,goal))best=here;
      if(head && clear(here,goal)){best=here;break}
      for(const dir of directions){
        const x=here.x+dir.x,y=here.y+dir.y;
        const key=Math.round((x-b.x)*1.5)+256*Math.round((y-b.y)*1.5);
        if(visited.has(key))continue;
        visited.add(key);
        if(!blocked(x,y,false,true)&&!blocked((x+here.x)/2,(y+here.y)/2,false,true))
          queue.push({x,y,prev:here});
      }
    }
    const path=[];
    for(let p=best;p.prev;p=p.prev)path.push(point(p.x,p.y));
    return path.reverse();
  }
  function moveTo(b,goal,speed,dt,free) {
    if(free)b.path=[];
    else if(!b.path.length||b.repath<=0) {
      b.path=detour(b,goal);b.repath=.72;
    }
    const next=b.path[0]||goal;
    b.yaw=heading(b,next);
    const x=b.x,y=b.y;
    slide(b,b.yaw,Math.min(distance(b,next),speed*dt));
    if(b.x===x&&b.y===y&&distance(b,next)>.16){
      // A grazing ray can miss a trunk by centimetres. Step around the
      // contact normal and recalculate instead of running in place.
      for(const angle of [.56,-.56,1.15,-1.15,1.65,-1.65]){
        slide(b,b.yaw+angle,Math.min(.5,speed*dt));
        if(b.x!==x||b.y!==y)break;
      }
      b.repath=0;
    }
    if(distance(b,next)<.15)b.path.shift();
  }
  function entry(b) {
    // The first ranger is placed beyond the immediate play space. Keep it in
    // front or at a readable side of the player, never just behind their back.
    // It must still have a real walkable line to the player after the roar.
    const candidates=[];
    for(const radius of [28,25,31,24,20,18])for(let i=0;i<28;i++){
      // A forward arc gives a readable arrival even at a map edge. The
      // endpoints allow a side entry when the player faces the boundary.
      const angle=s.yaw+(-.46+.92*i/27)*Math.PI;
      const pos=offset(s,angle,radius);
      if(blocked(pos.x,pos.y,false,true)||s.bears.some(other=>other.visible&&distance(pos,other)<5))continue;
      if(!clear(pos,s,true))continue;
      const view=Math.cos(angle-s.yaw);
      // A tree-clear sightline is best. A blocked line is still valid because
      // the ranger can walk around the tree to the audible chop location.
      const sight=clear(pos,s);
      candidates.push({pos,score:(radius<24?90:0)+18*(1-view)+Math.abs(27-radius)+distance(b,pos)*.12+(sight?-35:0)});
    }
    return candidates.sort((a,b)=>a.score-b.score)[0]?.pos;
  }
  // Use the actual calling bear even when a closer one is already pursuing.
  function call(b,name) {
    cue(name,{kind:b.kind,id:b.id,driving:s.driving,distance:distance(s,b),
      pan:.82*Math.sin(heading(s,b)-s.yaw)});
  }
  function alarm(engine=false) {
    // Driving uphill is its own escalation: it never depends on having cut a
    // tree or loaded cargo. The simulation decides when the engine is on the
    // outbound leg; pursuit only rejects an alarm once the truck is safe.
    if(engine&&safe(s))return false;
    s.alerted=true;
    const active=s.bears.filter(b=>b.chasing);
    for(const b of active){b.lost=0;b.last=point(s.x,s.y)}
    if(active.length && (engine||s.alarm>0))return false;
    const reserves=s.bears.filter(b=>!b.visible).sort((a,b)=>distance(s,a)-distance(s,b));
    if(engine&&!reserves.length&&!active.length){
      const returning=s.bears.filter(b=>b.visible&&!b.chasing&&!b.stun).sort((a,b)=>distance(a,s)-distance(b,s))[0];
      if(returning){
        Object.assign(returning,{chasing:true,retreat:0,last:point(s.x,s.y),lost:0});
        s.chase=true;
      }
    }
    for(const b of reserves) {
      const pos=entry(b);
      if(!pos)break;
      hide(b);
      Object.assign(b,pos,{visible:true,chasing:true,howl:howlSeconds,yaw:heading(pos,s),
        entry:pos,last:point(s.x,s.y),approaching:true,acquiring:true,acquireTime:8.5});
      s.chase=true;s.alarm=1.3;
      s.approachTime=howlSeconds;
      s.approachDistance=distance(pos,s);
      s.approachDirection=heading(s,pos);
      s.approachName=b.name;
      s.roars=(s.roars||0)+1;
      call(b,"alert");
      say((engine?"引擎声惊动护林熊！":"伐木警报！")+b.name+"正在赶来");
      return true;
    }
    return false;
  }
  // A regular bump only buys space. The third bump ends this pursuit.
  function repel(b,push,stun) {
    if(stun>0)call(b,"bearHit");
    slide(b,heading(s,b),push);
    Object.assign(b,{windup:0,stun:Math.max(0,stun),howl:0,sprint:0,rest:5,walking:false,lost:0,path:[],cooldown:.72});
  }
  function launch(b,stun){
    repel(b,0,stun);
    b.bracing=0;
    b.flight={age:0,yaw:heading(s,b)};
  }
  function withdraw(b) {
    // Leaving pursuit must preserve the stagger that ended it.
    Object.assign(b,{chasing:false,windup:0,howl:0,sprint:0,walking:false,
      retreat:4,acquiring:false,acquireTime:0,lost:0,path:[]});
  }
  function tick(dt) {
    s.invulnerable=Math.max(0,s.invulnerable-dt);
    s.alarm=Math.max(0,s.alarm-dt);
    // Follow the truck's last clear wheel tracks around bends and trunks.
    // Foot pursuit instead ends when the ranger loses sight of the player.
    const hauling=s.driving;
    if(!hauling)trail.length=0;
    else if(!trail.length||distance(trail.at(-1),s)>.85){
      trail.push(point(s.x,s.y));
      if(trail.length>48)trail.shift();
    }
    s.approachTime=0;s.approachDistance=Infinity;s.approachName="";
    for(const b of s.bears) {
      if(!b.visible)continue;
      if(b.chasing&&b.entry&&safe(s)&&(s.driving||!safe(b.entry))){
        withdraw(b);say("到山腰了！甩掉追兵，去圆场交货");continue;
      }
      b.walking=false;
      for(const k of ["hit","stun","cooldown","howl","repath","distract","ram"])b[k]=Math.max(0,b[k]-dt);
      if(b.howl>0){
        b.approaching=true;
        if(b.chasing&&b.howl>s.approachTime){
          s.approachTime=b.howl;
          s.approachDistance=distance(b,s);
          s.approachDirection=heading(s,b);
          s.approachName=b.name;
        }
      }else b.approaching=false;
      if(b.flight){
        const f=b.flight,a=f.age/.36;
        f.age=Math.min(.36,f.age+dt);
        const t=f.age/.36;
        // Sweep the full path so trees, barriers and cliffs still block a launch.
        slide(b,f.yaw,5*((1-a)**2-(1-t)**2));
        b.launchHeight=4*.82*t*(1-t);
        if(t>=1)b.flight=null;
      }
      if(b.bracing>0){b.bracing=Math.max(0,b.bracing-dt);continue}
      if(b.stun||b.howl)continue;
      if(!b.chasing) {
        b.retreat-=dt;
        if(!b.entry||b.retreat<=0||distance(b,b.entry)<.7||distance(s,b)>25){hide(b);continue}
        if(distance(b,b.entry)>30)b.entry=offset(b,heading(b,b.entry),12);
        b.walking=true;
        moveTo(b,b.entry,4,dt,clear(b,b.entry));
        continue;
      }
      const d=distance(b,s);
      const seen=(hauling||d<26) && clear(b,s);
      // A tree can hide the initial spawn from both sides. First navigate to
      // the audible chop location. Once sight has been established, the
      // normal lost timer resumes, so circling a trunk still breaks pursuit.
      if(b.acquiring){
        // A single distant gap in the trees is not enough to call this a
        // sighting. Finish the run to the sound's local clearing first.
        if(seen&&d<8){
          b.acquiring=false;b.acquireTime=0;b.last=point(s.x,s.y);b.lost=0;
        }else{
          b.acquireTime=Math.max(0,b.acquireTime-dt);
          const nearSound=distance(b,b.last)<2.2;
          if(!nearSound&&b.acquireTime>0){
            b.walking=true;
            // This is the initial audible charge, so even the heavy ranger
            // runs at a legible but decisive pace through the forest.
            moveTo(b,b.last,Math.max(profile(b).speed,6.35),dt,false);
            continue;
          }
          b.acquiring=false;b.lost=0;
        }
      }
      if(seen){b.last=point(s.x,s.y);b.lost=0}
      else if(hauling){
        b.lost=0;
        b.last=trail.findLast(p=>distance(b,p)>1.4&&clear(b,p))||point(s.x,s.y);
      }else b.lost+=dt;
      if(b.lost>2.35){
        withdraw(b);say("甩掉了"+b.name+"，可以继续干活了");continue;
      }
      if(s.pet==="dog" && !b.dogCalled && d<3.7 && seen){
        // The dog gets one bark per encounter.  It turns the ranger aside for
        // a moment, without pushing, damaging or permanently locking it.
        b.dogCalled=true;b.distract=1.15;b.sprint=0;b.windup=0;
        cue("dog");say("牧羊犬吠叫引开了熊");continue;
      }
      if(b.distract){
        b.walking=true;
        slide(b,heading(b,s)+Math.PI,Math.min(.38,2.9*dt));
        continue;
      }
      // A loaded vehicle gives the ranger a few chances to sprint. At the
      // warning it commits to its current heading, so a turn can dodge it.
      if(hauling&&seen&&!b.windup){
        b.rest=Math.max(0,b.rest-dt);
        b.sprint=Math.max(0,b.sprint-dt);
        if(!b.rest&&d<9&&d>3.5){
          b.sprint=1.55;
          b.rest=6.5+profile(b).delay;
        }
      }else b.sprint=0;
      if(b.windup>0) {
        if(hauling&&d>2.45&&Math.cos(heading(b,s)-b.yaw)>.45){
          slide(b,b.yaw,Math.min(d-2.45,(b.pouncing?7.6:2.35)*dt));b.walking=true;
        }
        b.windup=Math.max(0,b.windup-dt);
        if(b.windup===0){
          b.cooldown=swipeRecovery;
          // A committed pounce has a readable dodge window.  A jump over
          // 65cm or one explicit dodge consumes the attempt and lets the bear
          // overshoot.  Regular grabs require a closer hit than before so the
          // player cannot be body-locked by a turning bear or truck camera.
          const reach=b.pouncing?3.08:2.66;
          const dodging=!s.driving&&((s.dodge??0)>0||!s.onBed&&(s.air??0)>.65);
          if(dodging){
            if((s.dodge??0)>0)s.dodge=0;
            slide(b,b.yaw,Math.min(1.7,Math.max(.5,d-1.1)));
            b.lost=.45;
            say("闪开了扑击！快拉开距离");
          }else if(seen&&distance(b,s)<reach&&!s.invulnerable){
            if(s.driving){
              // Windup preserves b.yaw. A sharp turn that leaves the truck
              // off that line is a readable vehicle-side dodge, not damage.
              if(Math.abs(Math.sin(heading(b,s)-b.yaw))>.58){
                slide(b,b.yaw,1.15);b.lost=.38;
                say('侧转闪过熊扑！趁它扑空拉开距离');
                continue;
              }
              // A truck is a solid moving obstacle, never a bear-sized
              // shortcut. Recoil before handling cargo, then leave the bear
              // facing its committed line long enough for a side turn.
              s.ramShake=.5;cue('ram');
              const hard=b.pouncing&&Math.abs(s.truck.speed)>6;
              s.truck.speed*=.42;
              b.ram=.42;b.lost=.26;b.sprint=0;
              slide(b,heading(s,b),Math.max(.75,reach-distance(b,s)+.7));
              // Low-speed contact shakes the cab but cannot eject cargo.
              if(!s.ramLost&&s.cargo?.length&&hard){
                s.ramLost=true;
                if(s.braced){
                  s.braced=false;say('北石桥加固货架挡住追撞 · 加固已消耗');
                }else if(s.belt>0){
                  s.belt--;say('绑带护住木料 · 绑带已消耗');
                }else{
                  const log=s.cargo.pop();
                  (s.drops??=[]).push(log);
                  log.ejected=true;
                  cue('drop');say('熊撞车厢！掉下一根木头，先甩开它再回来捡');
                }
              }else say('熊撞上车厢！向侧面转向，别让它贴住');
              continue;
            }
            s.invulnerable=1.45;
            cue("hurt");s.hp--;if(s.truck)s.truck.speed*=.38;
            if(s.hp<=0){respawn("被护林熊抓住，回到木屋复活");return}
            slide(b,heading(s,b),1.85);
            say("挨了一掌！还剩 "+s.hp+" 颗心");
          }else if(!s.invulnerable)say("擦身躲过熊掌！");
        }
        continue;
      }
      if(seen&&d<3.05&&!b.cooldown){
        b.yaw=heading(b,s);
        b.windup=profile(b).delay;b.pouncing=b.sprint>0;b.sprint=0;
        s.snorts=(s.snorts||0)+1;
        call(b,"windup");
        continue;
      }
      const goal=b.last||s;
      if(distance(b,goal)>.28&&d>(hauling?2.45:1.95)){
        b.walking=true;
        const pace=profile(b).speed;
        const speed=hauling?Math.max(pace,Math.min(18,Math.abs(s.truck.speed)+(b.sprint?4.5:.78*(d-6.2)))):pace;
        moveTo(b,goal,speed,dt,seen||clear(b,goal));
      }else b.yaw=heading(b,s)+Math.sin(b.lost*6)*.52;
    }
  }
  function status(){
    s.danger=Infinity;s.windup=0;
    for(const b of s.bears)if(b.visible&&b.chasing){
      s.danger=Math.min(s.danger,distance(b,s));
      s.windup=Math.max(s.windup,b.windup);
    }
    s.chase=s.danger<Infinity;
  }
  return {alarm,repel,launch,withdraw,tick,reset,status};
}
