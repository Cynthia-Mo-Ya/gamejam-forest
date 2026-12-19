// Project onto a continuous polyline, then look ahead by metres instead of
// vertices. The curve samples are closer together on the tighter bends.
const clamp = t => Math.min(1,Math.max(0,t));
function lane(edges,ids) {
  const segments=[];
  let length=0;
  for(const id of ids){
    const edge=edges[id];
    if(!edge)continue;
    for(let i=1;i<edge.path.length;i++){
      const [x,y]=edge.path[i-1],[u,v]=edge.path[i];
      const dx=u-x,dy=v-y,m=Math.hypot(dx,dy);
      if(!m)continue;
      segments.push({x,y,dx,dy,m,start:length,width:edge.width});
      length+=m;
    }
  }
  return (p,lookAhead)=>{
    let d2=Infinity,at=0,half=0;
    for(const s of segments){
      const x=p.x-s.x,y=p.y-s.y;
      const t=clamp((x*s.dx+y*s.dy)/(s.m*s.m));
      const d=(x-t*s.dx)**2+(y-t*s.dy)**2;
      if(d<d2){d2=d;at=s.start+t*s.m;half=s.width/2}
    }
    const goal=Math.min(at+lookAhead,length);
    const s=segments.find(s=>s.start+s.m>=goal);
    if(!s)return null;
    const t=(goal-s.start)/s.m;
    return {x:s.x+t*s.dx,y:s.y+t*s.dy,edge:Math.sqrt(d2)-half,remaining:length-at};
  };
}
export function freight(layout){
  const {edges={},nodes={}}=layout;
  const north=lane(edges,['NU','UT']),south=lane(edges,['HW','WJ','JS','SG','GT']);
  function guide(p){
    // Aim closer through the last S bend and across the freight bridge.
    // A distant marker cuts the bend and turns the cab into the end rails.
    const nearBridge=nodes.U&&p.x>=nodes.U.x-42;
    const a=north(p,nearBridge?9:15),b=south(p,15);
    if(!a||!b)return null;
    const upper=a.edge<b.edge,route=upper?a:b;
    const bridge=upper?nodes.U:nodes.S;
    const off=p.x>nodes.N.x&&p.x<bridge.x-11&&route.edge>1;
    return {...route,off,label:route.remaining<24?'收木场交货':off?'回到车道提速':upper?'北线 · 穿过货桥':'南线 · 驶过浅滩'};
  }
  const spans=Object.entries(layout.crossings_width_length_name??{U:[14],M:[7],S:[16]});
  const crossing=(y,vehicle)=>spans.some(([id,[w]])=>nodes[id]&&(!vehicle||id!=='M')&&
    Math.abs(y-nodes[id].y)<=w/2-(vehicle?1.1:.48)+1e-8);
  const safe=p=>p.x>(p.y<72?nodes.U?.x:nodes.S?.x)+10;
  return {guide,crossing,safe};
}
