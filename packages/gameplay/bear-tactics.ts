import type {BearCall} from '../core/sound-events.ts';
import type {Point} from '../core/math.ts';
import type {Geography} from '../core/geography.ts';
import type {Barrier,ForestState,Track} from './forest-sync.ts';

type Skill='circle'|'guard'|'cargo'|'shortcut'|'rake'|'pair';
type MemorySpot=Point & {trip:number};
export interface BearMemory {
  skills:Partial<Record<Skill,number>>;
  crossings:{bridge:string;trip:number}[];
  loads:MemorySpot[];
  trap?:MemorySpot;exit?:MemorySpot;intercept?:string;bridge?:string;
  freight?:number;felling?:number;barricades?:number;
}
interface Crossing extends Point {
  bridge:string;width:number;length:number;name:string;side:number;
  wood:Barrier;rock:Barrier;
}
type SimplePlan={kind:'caution'|'circle'|'flank'|'guard';target:Point;seconds:number};
type Plan=SimplePlan|{kind:'intercept';target:Point;seconds:number;road:Crossing;obstacle:Barrier;warning?:number};
type Tree=Point & {cut:boolean};
type Truck=Point & {ride:number;yaw:number;bend?:number};
type Gates=Partial<Record<number,{x:number}>>;

export interface TacticalBear extends Point {
  id:string;name:string;kind:string;yaw:number;
  walking:boolean;path:Point[];last?:Point|null;lost:number;
  memory:BearMemory;plan:Plan|null;probe:number;drag?:Crossing|null;
  ambush?:number;sample:number;tutorial?:boolean;
  tool:string;toolAction:string;toolProgress:number;
  lastTrack?:Point|null;noiseBurst?:Point|null;
  around?:{tree:Tree;yaw:number;rotation:number}|null;
  closing?:{log:object;far:number;noted?:boolean}|null;
}
interface TacticalState<B> extends Point,ForestState {
  bearTracks:Track[];bearTrackId?:number;bears:B[];
  driving:boolean;truck:(Truck & {speed:number})|null;carrying:object|null;
  cargo?:{loose?:boolean}[];drops?:(Point & {falling?:boolean})[];
  trees?:Tree[];nearbyTrees?(range:number):Tree[];
}
interface Signals<B> {
  gates:Gates;
  clear(a:Point,b:Point):boolean;
  moveTo(b:B,goal:Point,speed:number,dt:number,free:boolean):void;
  call(b:B,name:BearCall):void;
  say(text:string,seconds?:number):void;
}

// The roadside timber is present before the ranger learns how to move it.
// Coordinates are in map space. The same finite cylinder drives road,
// pedestrian and ranger collision and the rendered trunk.
export function blocksBarrier(state:Pick<ForestState,'bearBarriers'>,x:number,y:number,radius=.5){
  for(const wood of state.bearBarriers??[]){
    const dx=x-wood.x,dy=y-wood.y;
    const extent=wood.length/2+radius+wood.radius;
    if(Math.abs(dx)>extent||Math.abs(dy)>extent)continue;
    const up=Math.sin(wood.yaw),right=Math.cos(wood.yaw);
    const u=Math.max(-wood.length/2,Math.min(wood.length/2,dx*right+dy*up));
    if((dx-u*right)**2+(dy-u*up)**2<(radius+wood.radius)**2)return true;
  }
  return false;
}

const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const angle=(a:Point,b:Point)=>Math.atan2(b.y-a.y,b.x-a.x);
const step=(p:Point,a:number,d:number)=>({x:p.x+Math.cos(a)*d,y:p.y+Math.sin(a)*d});
const point=(p:Point)=>({x:p.x,y:p.y});
const known=(b:TacticalBear,name:Skill)=>b.memory.skills[name]!=null;
const tools:Record<string,[Skill,string]>={ranger:['circle','club'],brush:['guard','branch'],heavy:['cargo','hook'],river:['rake','rake']};
const labels:Record<Skill,string>={circle:'学会了反绕，换一棵树！',guard:'循着木屑找到了车尾',cargo:'盯上了露在外面的木头',shortcut:'记住了你常走的桥',rake:'会用木耙拖动枯木了',pair:'学会了呼唤同伴'};
export const freshMemory=():BearMemory=>({skills:{},crossings:[],loads:[]});

// Gate positions are provided by the caller, shared with cargo physics.
// Account for the fifth wheel: a turning trailer is not aligned with its cab.
export function rearPoint(t:Truck,gates:Gates,extra=0){
  const yaw=(t.yaw||0)-(t.ride===6?t.bend||0:0);
  return step(t,yaw,(gates[t.ride]?.x??-.85)-extra);
}

export function bearTactics<B extends TacticalBear>(s:TacticalState<B>,layout:Geography,{clear,moveTo,call,say,gates}:Signals<B>){
  // The fallen cedar is a first-arrival event and its narrow crown has no
  // shoulder for a bear to drag more obstacles onto. Only the built stone
  // bridge participates in the later bridge-side tactics.
  const roads=Object.entries(layout.crossings_width_length_name??{}).flatMap<Crossing>(([bridge,[width,length,name]])=>{
    if(bridge!=='U'||typeof width!=='number'||typeof length!=='number'||typeof name!=='string')return [];
    const p=layout.nodes?.[bridge];
    if(!p)return [];
    const x=p.x-length/2-11,side=1;
    return [{bridge,width,length,name,...point(p),side,
      wood:{type:'log',x,y:p.y+side*8.6,yaw:Math.PI/2,length:4.5,radius:.29,bridge,progress:0,active:false,owner:null},
      rock:{type:'rock',x:x+4.8,y:p.y+side*8.2,yaw:Math.PI/2,length:0,radius:.81,bridge,progress:0,active:false,owner:null}}];
  });
  const route=(key?:string)=>roads.find(r=>r.bridge===key);
  const turn=()=>s.trips||0;
  const recent=(n?:number)=>n!=null&&turn()-n<3;
  let learned=-1,trip=-1;
  s.bearTracks=[];
  s.bearBarriers=roads.flatMap(r=>[r.wood,r.rock]);
  for(const b of s.bears)b.memory??=freshMemory();

  function equip(b:B){
    const [key,tool]=tools[b.kind]??[];
    b.tool=key&&known(b,key)?tool:'';
    b.toolAction=b.tool?'carry':'';
    b.toolProgress=0;
  }
  function learn(b:B,key:Skill){
    if(!known(b,key)){
      if(learned===turn()||b.tutorial)return false;
      learned=turn();
      say(b.name+labels[key],2.4);
      call(b,'alert');
      b.probe=.65;
    }
    b.memory.skills[key]=turn();
    equip(b);
    return true;
  }
  function refresh(){
    if(trip===turn())return;
    trip=turn();
    for(const b of s.bears){
      const m=b.memory;
      for(const key of Object.keys(m.skills) as Skill[])if(!recent(m.skills[key]))delete m.skills[key];
      m.crossings=m.crossings.filter(p=>recent(p.trip));
      m.loads=m.loads.filter(p=>recent(p.trip));
      if(!recent(m.trap?.trip))delete m.trap;
      if(!recent(m.exit?.trip))delete m.exit;
      if(!known(b,'shortcut'))delete m.intercept;
      if(!known(b,'rake'))m.barricades=0;
      equip(b);
    }
  }
  function track(b:B){
    if(b.lastTrack&&dist(b.lastTrack,b)<1.55)return;
    b.lastTrack=point(b);
    s.bearTrackId=(s.bearTrackId||0)+1;
    s.bearTracks.push({id:s.bearTrackId,...b.lastTrack,yaw:b.yaw,life:16,kind:b.kind});
    if(s.bearTracks.length>64)s.bearTracks.shift();
  }
  function update(dt:number){
    refresh();
    for(const foot of s.bearTracks)foot.life-=dt;
    while(s.bearTracks[0]?.life<=0)s.bearTracks.shift();
    for(const r of roads)for(const w of [r.wood,r.rock]){
      if(w.owner!=null)continue;
      if(w.ttl!=null&&w.ttl>0){w.ttl-=dt;continue}
      if(w.progress>0&&!nearRoadwork(w))place(r,w,Math.max(0,w.progress-dt/2));
    }
  }
  function nearRoadwork(w:Barrier){
    return dist(s,w)<(s.driving?13:4)||s.truck&&dist(s.truck,w)<11;
  }
  function place(r:Crossing,w:Barrier,t:number){
    w.progress=t;
    w.active=t>0;
    w.y=r.y+r.side*(w.type==='rock'?8.2-7*t:8.6-5.8*t);
    if(w.type==='rock')w.roll=-r.side*7*t/w.radius;
  }
  function cancel(b:B){
    if(b.drag&&b.plan?.kind==='intercept'){
      const w=b.plan.obstacle;
      w.owner=null;w.ttl=9;b.drag=null;
    }
    b.plan=null;b.probe=0;
    b.toolAction=b.tool?'carry':'';
    b.toolProgress=0;
  }
  function begin(b:B,next:Plan){
    cancel(b);
    b.plan=next;
    b.path=[];b.probe=.62;b.lost=0;
    b.yaw=angle(b,next.target);
  }
  function plan(b:B,kind:SimplePlan['kind'],target:Point,seconds:number){
    begin(b,{kind,target,seconds});
  }
  function watchTree(b:B){
    const a=b.around;
    if(!a||a.tree.cut||dist(a.tree,s)>4.9){
      let tree,near=3.9;
      for(const t of s.nearbyTrees?.(near)??s.trees??[]){
        if(t.cut||Math.abs(t.x-s.x)>near)continue;
        const d=dist(s,t);
        if(d<near){tree=t;near=d}
      }
      b.around=tree?{tree,yaw:angle(tree,s),rotation:0}:null;
      return;
    }
    const yaw=angle(a.tree,s),delta=yaw-a.yaw;
    a.yaw=yaw;
    // Only count visible arcs between observations. Walking back over the
    // same arc cancels it; a discontinuity never counts as an extra lap.
    const arc=Math.atan2(Math.sin(delta),Math.cos(delta));
    if(Math.abs(arc)<2.7)a.rotation+=arc;
    else a.rotation=0;
    if(Math.abs(a.rotation)<(known(b,'circle')?1.5:4)*Math.PI||!learn(b,'circle'))return;
    const direction=Math.sign(a.rotation);
    const exit=step(a.tree,yaw+direction*1.55,Math.max(1.65,dist(s,a.tree)));
    a.rotation=0;
    plan(b,'circle',exit,2.4);
    say(b.name+'停下脚步，准备从另一侧抄过来！');
  }
  function watchTruck(b:B){
    const t=s.truck;
    if(!t||s.driving||Math.abs(t.speed)>.4||!s.carrying){
      b.closing=null;return;
    }
    const rear=rearPoint(t,gates,1.8),d=dist(s,rear);
    if(d>10||!clear(b,rear))return;
    if(b.closing?.log!==s.carrying)b.closing={log:s.carrying,far:d};
    const c=b.closing;
    c.far=Math.max(c.far,d);
    if(d>4||c.far-d<.55||c.noted)return;
    c.noted=true;
    const m=b.memory;
    m.loads=m.loads.filter(p=>dist(p,rear)<4);
    m.loads.push({...rear,trip:turn()});
    if(m.loads.length>2)m.loads.shift();
    if((known(b,'guard')||m.loads.length===2)&&learn(b,'guard')){
      plan(b,'guard',rear,6);
      say(b.name+'在闻车边的木屑，去别处制造声音');
    }
  }
  function watchCrossing(b:B){
    for(const r of roads){
      if(Math.abs(s.x-r.x)>r.length/2||Math.abs(s.y-r.y)>r.width/2)continue;
      const m=b.memory;
      if(m.crossings.some(p=>p.trip===turn()))return;
      m.crossings.push({bridge:r.bridge,trip:turn()});
      if(m.crossings.filter(p=>p.bridge===r.bridge).length<2)return;
      if(!learn(b,'shortcut'))return;
      m.bridge=r.bridge;
      if(m.intercept===r.bridge)learn(b,'rake');
    }
  }
  function rememberEscape(b:B){
    if((s.cargo?.length??0)<3||dist(b,s)>42||!clear(b,s))return;
    b.memory.freight=turn();
    if(recent(b.memory.felling))learn(b,'pair');
  }
  function watch(b:B,dt:number,seen:boolean){
    // Snapshots contain a measured location, never a reference to the
    // player, vehicle or pet that would keep following it beyond cover.
    if(b.sample>0){b.sample-=dt;return}
    b.sample=.08;
    const m=b.memory;
    let falls=0;
    if(!b.noiseBurst&&m.felling!==turn()){
      for(const log of s.drops??[]){
        if(log.falling&&dist(b,log)<30&&clear(b,log)&&++falls===3)break;
      }
    }
    if(falls>=3||b.noiseBurst&&dist(b,b.noiseBurst)<31&&clear(b,b.noiseBurst)){
      m.felling=turn();b.noiseBurst=null;
      if(recent(m.freight))learn(b,'pair');
    }
    if(!seen||b.plan)return;
    if(s.driving||s.carrying){
      // Keep the point where the loaded player was last seen leaving the
      // forest. A second ranger can hold that exit even after a course change.
      if(!m.exit||m.exit.trip!==turn()||s.x<150)m.exit={...point(s),trip:turn()};
    }
    if(b.kind==='ranger'&&!s.driving)watchTree(b);
    if(b.kind==='brush')watchTruck(b);
    if(b.kind==='heavy'&&s.driving&&s.truck&&Math.abs(s.truck.speed)>1&&s.cargo?.some(l=>l.loose)){
      if(!known(b,'cargo'))learn(b,'cargo');
      else m.skills.cargo=turn();
    }
    if(b.kind==='river'&&(s.driving||s.carrying))watchCrossing(b);
  }
  function shortcut(b:B){
    if(b.kind!=='river'||!known(b,'shortcut')||b.tutorial)return false;
    const r=route(b.memory.bridge);
    if(!r||b.ambush===turn())return false;
    b.ambush=turn();
    const rolling=known(b,'rake')&&(b.memory.barricades??0)%2===1;
    const marker=rolling?{x:r.rock.x,y:r.rock.y+r.side*1.82}:{x:r.wood.x-1.1,y:r.y+r.side*5.35};
    begin(b,{kind:'intercept',target:marker,seconds:18,road:r,obstacle:rolling?r.rock:r.wood});
    return true;
  }
  function answer(b:B,source:Point,exit?:Point){
    const m=b.memory;
    const goal=m.loads.at(-1)||m.exit||exit||step(source,0,8);
    plan(b,'flank',point(goal),Math.min(16,5+dist(b,goal)/7.7));
    say(b.name+'在远处应了一声，换条路走！');
  }
  function announce(b:B,source:Point,options:{total?:number}){
    if((options.total??0)>=3)b.noiseBurst=point(source);
    // Fresh audible work can pull a sentry away from an old loading site.
    if(b.plan&&dist(b.plan.target,source)>6)cancel(b);
    b.last=point(source);b.lost=0;
  }
  function drag(b:B,r:Crossing,w:Barrier,dt:number){
    const rolling=w.type==='rock';
    if(nearRoadwork(w)){
      cancel(b);
      return false;
    }
    const progress=Math.min(1,w.progress+dt/3.4);
    // The bear has to back up on the shoulder as it pulls. If a tree or
    // cliff blocks its paws the log stays where the rake last reached.
    const p=rolling?{x:w.x,y:r.y+r.side*(10.02-7*progress)}:
      {x:w.x-1.1,y:r.y+r.side*(5.35-5.8*progress)};
    if(!clear(b,p)){cancel(b);return false}
    b.walking=true;
    b.yaw=(rolling?-1:1)*r.side*Math.PI/2;
    b.x=p.x;b.y=p.y;
    b.toolAction=rolling?'push':'drag';b.toolProgress=progress;
    track(b);
    // Trigger contact sounds at distances travelled. A stunned ranger
    // cannot leave a looping sound behind if the tool stops mid-swing.
    const beats=rolling?14:10;
    const beat=(t:number)=>Math.floor(beats*(t+.021*Math.sin(4*Math.PI*t)));
    if(beat(progress)>beat(w.progress))call(b,rolling?'rollStone':'dragTimber');
    place(r,w,progress);
    if(progress>=1){
      b.memory.barricades=(b.memory.barricades||0)+1;
      cancel(b);
      say(r.name+'只封了半边，沿另一侧绕过去');
    }
    return true;
  }
  function perform(b:B,dt:number,seen:boolean){
    if(b.probe>0){
      b.probe=Math.max(0,b.probe-dt);
      return true;
    }
    if(b.drag&&b.plan?.kind==='intercept')return drag(b,b.drag,b.plan.obstacle,dt);
    const p=b.plan;
    if(!p)return false;
    p.seconds-=dt;
    const remaining=dist(b,p.target),near=remaining<.45;
    if(p.kind==='intercept'&&known(b,'rake')&&remaining<35){
      if(p.warning==null){
        p.warning=3;
        call(b,'windup');
        say(p.road.name+'前有熊，准备从另一侧绕行！',3);
      }else p.warning-=dt;
    }
    if(p.seconds<=0||near&&seen&&dist(b,s)<3.1&&p.kind!=='intercept'){
      cancel(b);return false;
    }
    if(!near){
      // A patrol must physically reach the road. It cannot deploy its
      // barricade from the far bank or through a missed interception.
      moveTo(b,p.target,p.kind==='intercept'?10.5:7.7,dt,clear(b,p.target));
      b.walking=true;
      track(b);
      return true;
    }
    if(p.kind==='intercept'){
      const r=p.road,w=p.obstacle,rolling=w.type==='rock';
      if(seen&&s.x>w.x+2){cancel(b);return false}
      b.memory.intercept=r.bridge;
      if((p.warning??0)>0)return true;
      if(known(b,'rake')&&!r.wood.active&&!r.rock.active&&!nearRoadwork(w)){
        b.drag=r;
        w.owner=b.id??b.kind;
        b.toolAction=rolling?'push':'drag';
        b.yaw=(rolling?-1:1)*r.side*Math.PI/2;
        call(b,rolling?'rollStone':'dragTimber');
        say(r.name+(rolling?'前有滚石，靠另一侧走！':'前有拖木声，靠另一侧走！'),3);
        return true;
      }
      if(seen&&dist(b,s)<16){cancel(b);return false}
      b.yaw=Math.PI;
      return true;
    }
    if(p.kind==='circle'||p.kind==='caution'){cancel(b);return false}
    b.yaw+=dt*1.5;
    if(b.tool==='branch'){
      b.toolAction='sweep';
      b.toolProgress=(b.toolProgress+dt*.78)%1;
    }
    return true;
  }
  return {equip,update,cancel,watch,shortcut,answer,announce,perform,rememberEscape,track,known,plan};
}
