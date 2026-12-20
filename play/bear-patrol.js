import {crossings,passable,riverX} from './travel.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

// Visit a stand of trees once, close enough to hear work on any of them.
// Keep stops in clear ground instead of aiming at the centre of a trunk.
function groveStops(trees,blocked,safe,hearing,start,exit,inYard){
  function listeningSpot(tree){
    // A tree inside the cabin fence can be heard from outside. A clear
    // spot next to its trunk may be on the wrong side of a long rail.
    const reach=inYard(tree)?hearing-1:2;
    for(let r=2;r<=reach;r++)for(let i=0;i<12;i++){
      const angle=i*Math.PI/6;
      const p={x:tree.x+r*Math.cos(angle),y:tree.y+r*Math.sin(angle)};
      if(!inYard(p)&&!blocked(p.x,p.y)&&!safe(p))return p;
    }
  }
  const stops=[];
  for(const tree of trees){
    if(stops.some(p=>distance(p,tree)<hearing-1))continue;
    const stop=listeningSpot(tree);
    if(stop)stops.push(stop);
  }
  const path=[];
  while(stops.length){
    const from=path.at(-1)??start;
    const next=stops.reduce((a,b)=>distance(a,from)<distance(b,from)?a:b);
    path.push(next);
    stops.splice(stops.indexOf(next),1);
  }
  // Untangle long backtracks left by nearest-first ordering. Reversing a
  // section keeps all the listening stops and only changes the two joins.
  if(exit)for(let i=0;i<path.length-1;i++)for(let j=i+1;j<path.length;j++){
    const a=path[i-1]??start,b=path[i],c=path[j],d=path[j+1]??exit;
    if(distance(a,c)+distance(b,d)<distance(a,b)+distance(c,d))
      path.splice(i,j-i+1,...path.slice(i,j+1).reverse());
  }
  return path;
}

// Follow the bends of the same lanes as the player. Keep the last few
// metres straight outside the parapets, even on the curved east approach.
function road(layout,key){
  const points=[];
  for(const [x,y] of layout.edges?.[key]?.path??[]){
    const p={x,y,transit:true};
    if(!points.length||distance(points.at(-1),p)>9)points.push(p);
  }
  return points;
}

export function patrolRounds(layout,blocked,safe,hearing){
  if(!layout.forest?.foothills?.length||!layout.trees?.length)return {};
  const nodes=layout.nodes,spans=crossings(layout);
  const [west,northEdge,east,southEdge]=layout.home_yard_minxy_maxxy??[];
  const inYard=p=>p.x>=west&&p.x<=east&&p.y>=northEdge&&p.y<=southEdge;
  const loadingArea=(nodes.B.x+nodes.N.x)/2;
  const groups={ranger:[],brush:[],heavy:[],river:[],north:[],south:[]};
  for(const t of layout.trees){
    if(t.protected||safe(t))continue;
    const north=t.y<nodes.M.y;
    if(t.x>riverX(layout,t.y))groups[north?'north':'south'].push(t);
    else if(t.x>loadingArea)groups[north?'heavy':'river'].push(t);
    else groups[t.y<nodes.W.y?'ranger':'brush'].push(t);
  }
  const woods=(key,from,exit)=>groveStops(groups[key],blocked,safe,hearing,from,exit,inYard);
  const {B,N,F,Q,X,J,C,A,K,W}=nodes, junction=nodes[0]??X;
  const {U,M}=spans;
  const end=(span,side)=>({x:span.x+side*(span.halfLength+5),y:span.y,transit:true});
  const stone=[end(U,-1),end(U,1)],trunk=[end(M,-1),end(M,1)];
  const northRoad=road(layout,'0U').filter(p=>p.x>junction.x&&p.x<stone[0].x-4);
  const eastRoad=road(layout,'UF').filter(p=>p.x>stone[1].x&&p.y>U.y+3);
  const back=[...eastRoad].reverse().concat(stone[1],stone[0]);
  const ranger=[C,...woods('ranger',C),A],brush=[K,...woods('brush',K),W];
  const north=woods('north',stone[1],F),south=woods('south',trunk[1],F);
  const westNorth=woods('heavy',trunk[0],B),westSouth=woods('river',X,J);

  // Resolve a crossing only upon reaching its fork. If the tree falls
  // during a crossing, finish the current leg instead of turning in water.
  return {
    *ranger(){yield* ranger},
    *brush(){yield* brush},
    *heavy(){
      yield B;yield N;yield junction;
      yield* northRoad;yield* stone;yield* north;yield F;
      if(passable(layout,'M'))yield* [trunk[1],trunk[0]];
      else yield* back;
      yield* westNorth;
    },
    *river(){
      yield Q;yield junction;
      if(passable(layout,'M')){
        yield X;yield* trunk;yield* south;
      }else{
        yield* northRoad;yield* stone;yield* eastRoad;yield F;
        yield* [...south].reverse();
      }
      yield F;yield* back;
      yield X;yield* westSouth;yield J;
    }
  };
}

// Local steering can keep picking the same dead end. Only when a patrol
// stalls, look far enough to backtrack around a whole fence. Keep the turns
// so the bear doesn't immediately steer back towards the blocked shortcut.
export function patrolBypass(start,goal,blocked){
  function open(a,b){
    const n=Math.ceil(distance(a,b)/.5);
    for(let i=1;i<=n;i++){
      const t=i/n;
      if(blocked(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t))return false;
    }
    return true;
  }
  if(blocked(goal.x,goal.y))return [];
  const queue=[{x:start.x,y:start.y,prev:null}],seen=new Set([0]);
  // Use a finer grid for small gaps beside the player. Bound the work
  // even when an editor change completely encloses a listening spot.
  const step=distance(start,goal)<12?1:2;
  const dirs=[[step,0],[-step,0],[0,step],[0,-step]];
  for(let i=0;i<queue.length&&i<4800;i++){
    const p=queue[i];
    if(distance(p,goal)<3&&open(p,goal)){
      const turns=[];
      let end=goal;
      for(let q=p;q.prev;q=q.prev){
        if(!open(q.prev,end)){turns.push({x:q.x,y:q.y});end=q}
      }
      return turns.reverse();
    }
    for(const [dx,dy] of dirs){
      const x=p.x+dx,y=p.y+dy,key=Math.round(x-start.x)+512*Math.round(y-start.y);
      if(seen.has(key))continue;
      const next={x,y,prev:p};
      if(!open(p,next))continue;
      seen.add(key);
      queue.push(next);
    }
  }
  return [];
}
