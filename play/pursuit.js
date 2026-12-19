import {glove} from './snap.js';
// Sound summons a ranger. Until the first alarm there are no actors on the map.
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const heading = (a,b) => Math.atan2(b.y-a.y,b.x-a.x);
const point = (x,y) => ({x,y});
const offset = (p,angle,d) => point(p.x+Math.cos(angle)*d,p.y+Math.sin(angle)*d);
export const howlSeconds=.72, swipeRecovery=1.12;
export const bearProfiles = {
  ranger: {speed:5.65, delay:.8, guard:3},
  heavy:  {speed:4.45, delay:1.1, guard:4},
  brush:  {speed:5.85, delay:.72, guard:2},
  river:  {speed:5.15, delay:.87, guard:3},
};
export const equipment = [
  {name:"空手",range:3.1,force:1,push:1.9,stun:1},
  {name:"剪刀",range:3.6,force:1,push:2.3,stun:1.15},
  {name:"短柄斧",range:3.7,force:2,push:3.5,stun:1.3},
  {name:"手锯",range:4,force:2,push:2.5,stun:1.75},
  {name:"油锯",range:4,force:2,push:3.5,stun:1.6,area:true},
  {name:"机械臂",range:5,force:3,push:6,stun:1.8},
  {name:glove.name,range:5.5,force:4,push:5,stun:2,area:true},
  {name:"电锯",range:3.9,force:2,push:2.5,stun:1.6},
];

export function createPursuit(s, blocked, say, respawn, safe, cue=()=>{}) {
  const profile=b=>bearProfiles[b.kind]||bearProfiles.ranger;
  function hide(b) {
    Object.assign(b,{
      visible:false, chasing:false, walking:false, x:b.homeX, y:b.homeY, yaw:0,
      stun:0, windup:0, lost:0, cooldown:0, retreat:0, hit:0, howl:0, path:[],
      repath:0, sprint:0, rest:5, guard:profile(b).guard,
    });
  }
  const trail=[];
  function reset() {
    trail.length=0;
    s.bears.forEach(hide);
    Object.assign(s,{chase:false,alerted:false,danger:Infinity,windup:0,invulnerable:0,alarm:0});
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
    // Pick a clear side or rear approach. Prefer the bear's own side of the forest.
    const candidates=[];
    for(const radius of [18,21,15])for(let i=0;i<24;i++){
      const angle=2*Math.PI*i/24;
      const pos=offset(s,angle,radius);
      if(blocked(pos.x,pos.y,false,true)||s.bears.some(other=>other.visible&&distance(pos,other)<5))continue;
      const behind=Math.cos(angle-s.yaw)<-.16;
      if(!clear(pos,s,true))continue;
      candidates.push({pos,score:(behind?0:22)+(s.driving?9*(1+Math.cos(angle-s.yaw)):0)+(clear(pos,s)?0:13)+Math.abs(18-radius)+distance(b,pos)*.12});
    }
    return candidates.sort((a,b)=>a.score-b.score)[0]?.pos;
  }
  // Use the actual calling bear even when a closer one is already pursuing.
  function call(b,name) {
    cue(name,{kind:b.kind,id:b.id,driving:s.driving,distance:distance(s,b),
      pan:.82*Math.sin(heading(s,b)-s.yaw)});
  }
  function alarm(engine=false) {
    if(engine&&(!s.alerted||safe(s)))return false;
    s.alerted=true;
    const active=s.bears.filter(b=>b.chasing);
    for(const b of active){b.lost=0;b.last=point(s.x,s.y)}
    if(active.length && (engine||s.alarm>0))return false;
    const reserves=s.bears.filter(b=>!b.visible).sort((a,b)=>distance(s,a)-distance(s,b));
    if(engine&&!reserves.length&&!active.length){
      const returning=s.bears.filter(b=>b.visible&&!b.chasing).sort((a,b)=>distance(a,s)-distance(b,s))[0];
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
        entry:pos,last:point(s.x,s.y)});
      s.chase=true;s.alarm=1.3;
      s.roars=(s.roars||0)+1;
      call(b,"alert");
      say((engine?"引擎声惊动护林熊！":"伐木警报！")+b.name+"正在赶来");
      return true;
    }
    return false;
  }
  function repel(b,push,stun,retreat=true) {
    if(stun>0)call(b,"bearHit");
    slide(b,heading(s,b),push);
    Object.assign(b,{windup:0,stun,howl:0,sprint:0,rest:5,hit:.3,walking:false,lost:0,path:[],cooldown:.5});
    if(retreat){b.chasing=false;b.retreat=4}
  }
  function strike(){
    const gear=equipment[s.axe];
    const victims=s.bears.filter(b=>b.visible&&b.chasing&&distance(s,b)<=gear.range&&clear(b,s))
      .sort((a,b)=>(b.windup>0)-(a.windup>0)||distance(s,a)-distance(s,b));
    if(!victims.length)return false;
    if(!gear.area)victims.length=1;
    const first=victims[0],counter=first.windup>0;
    s.strikeYaw=heading(s,first);
    for(const b of victims){
      const parry=b.windup>0;
      b.guard-=gear.force;
      repel(b,gear.push+(parry?2:0),gear.stun,parry||b.guard<=0);
    }
    say(gear.name+(counter?"反击成功！熊退走了":first.chasing?"击晕了"+first.name+"，快撤！":"击退了"+first.name));
    s.impacts=(s.impacts||0)+1;
    return true;
  }
  function tick(dt) {
    s.invulnerable=Math.max(0,s.invulnerable-dt);
    s.alarm=Math.max(0,s.alarm-dt);
    // Follow the truck's last clear wheel tracks around bends and trunks.
    // Foot pursuit instead ends when the ranger loses sight of the player.
    const hauling=s.driving&&s.cargo.length>0;
    if(!hauling)trail.length=0;
    else if(!trail.length||distance(trail.at(-1),s)>.85){
      trail.push(point(s.x,s.y));
      if(trail.length>48)trail.shift();
    }
    for(const b of s.bears) {
      if(!b.visible)continue;
      if(b.chasing&&b.entry&&safe(s)&&(s.driving||!safe(b.entry))){
        repel(b,0,0);say("到山腰了！甩掉追兵，去圆场交货");continue;
      }
      b.walking=false;
      for(const k of ["hit","stun","cooldown","howl","repath"])b[k]=Math.max(0,b[k]-dt);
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
      if(seen){b.last=point(s.x,s.y);b.lost=0}
      else if(hauling){
        b.lost=0;
        b.last=trail.findLast(p=>distance(b,p)>1.4&&clear(b,p))||point(s.x,s.y);
      }else b.lost+=dt;
      if(b.lost>2.35){
        repel(b,0,0);say("甩掉了"+b.name+"，可以继续干活了");continue;
      }
      if(s.pet==="dog" && d<3.7 && seen){
        cue("dog");repel(b,3,1.2);say("牧羊犬扑开了熊");continue;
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
        if(hauling&&d>2.1&&Math.cos(heading(b,s)-b.yaw)>.45){
          slide(b,b.yaw,Math.min(d-2.1,(b.pouncing?7.6:2.35)*dt));b.walking=true;
        }
        b.windup=Math.max(0,b.windup-dt);
        if(b.windup===0){
          b.cooldown=swipeRecovery;
          if(seen&&distance(b,s)<3.5&&!s.invulnerable){
            s.invulnerable=1.45;
            cue("hurt");s.hp--;s.truck.speed*=.38;
            if(s.hp<=0){respawn("被护林熊抓住，回到木屋复活");return}
            slide(b,heading(s,b),1.85);
            say("挨了一掌！还剩 "+s.hp+" 颗心");
          }else if(!s.invulnerable)say("躲过熊掌！");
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
      if(distance(b,goal)>.28&&d>1.95){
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
  return {alarm,strike,repel,tick,reset,status};
}
