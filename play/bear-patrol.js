import {crossings,riverX} from './travel.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

// Visit a stand of trees once, close enough to hear work on any of them.
// Keep stops in clear ground instead of aiming at the centre of a trunk.
function groveStops(trees,blocked,safe,hearing){
  const stops=[];
  for(const tree of trees){
    if(stops.some(p=>distance(p,tree)<hearing-1))continue;
    for(let i=0;i<12;i++){
      const angle=i*Math.PI/6;
      const p={x:tree.x+2*Math.cos(angle),y:tree.y+2*Math.sin(angle)};
      if(!blocked(p.x,p.y)&&!safe(p)){stops.push(p);break}
    }
  }
  return stops;
}

// Split the map between four residents. Two stay in the western woods while
// the other two use different bridges to reach the groves behind the river.
export function patrolRounds(layout,blocked,safe,hearing){
  if(!layout.forest?.foothills?.length||!layout.trees?.length)return {};
  const nodes=layout.nodes,spans=crossings(layout);
  const loadingArea=(nodes.B.x+nodes.N.x)/2;
  const groups={ranger:[],brush:[],heavy:[],river:[],north:[],south:[]};
  for(const t of layout.trees){
    if(safe(t))continue;
    const north=t.y<nodes.M.y;
    if(t.x>riverX(layout,t.y))groups[north?'north':'south'].push(t);
    else if(t.x>loadingArea)groups[north?'heavy':'river'].push(t);
    else groups[t.y<nodes.W.y?'ranger':'brush'].push(t);
  }
  function circuit(start,...sections){
    const path=[nodes[start]];
    for(const id of sections){
      if(spans[id]){
        // Approach on the centre line before committing to a crossing.
        const {x,y,halfLength}=spans[id],d=(halfLength+5)*Math.sign(x-path.at(-1).x);
        path.push({x:x-d,y},{x:x+d,y});
      }else if(nodes[id])path.push(nodes[id]);
      else{
        const stops=groveStops(groups[id],blocked,safe,hearing);
        while(stops.length){
          const from=path.at(-1);
          const next=stops.reduce((a,b)=>distance(a,from)<distance(b,from)?a:b);
          path.push(next);
          stops.splice(stops.indexOf(next),1);
        }
      }
    }
    return path;
  }
  return {
    ranger:circuit('C','ranger','A'),
    brush:circuit('K','brush','W'),
    heavy:circuit('B','N','U','north','F','M','heavy'),
    river:circuit('J','X','M','south','F','U','Q','river')
  };
}
