// Compact mountain road profile, mirrored exactly by scene/src/mountain.py.
// This is intentionally arithmetic-only: valley.js samples it about 260,000
// times while building terrain, so no object allocation is allowed here.
const {abs,cos,hypot,max,min,sin,PI}=Math;
const clamp=(v:number,a=0,b=1)=>max(a,min(b,v));
const smooth=(t:number)=>(t=clamp(t),t*t*(3-2*t));

// Dense samples round each switchback. Every adjacent pair has a continuous
// height. The route passes F, the R12 bend, R18 bend, T, and five shop pads.
export const mountainRoad=[
  [220,72,0],[228,72,.35],[232.6,72.8,.72],[236.5,75.5,1.36],[239.2,79.4,1.86],[240,84,2.1],
  [240,96,3.05],[240,108,4.06],[240,114,4.55],[240.2,116.4,4.63],[242.4,123,4.9],[249,129.6,5.18],[258,132,5.45],
  [267,129.6,5.72],[273.6,123,6.0],[275.8,116.4,6.22],[276,114,6.3],
  [276,102,7.42],[276,90,8.55],[276,82,9.3],[276,68,10.25],[276,52,11.28],[276,38,12.2],
  [276.2,35.7,12.28],[278.4,29,12.52],[285,22.4,12.8],[294,20,13.08],[303,22.4,13.37],[309.6,29,13.72],[311.8,35.7,14.0],[312,38,14.1],
  [312,60,15.2],[312,82,16.08],[312,102,16.9],[312,119,17.55],[312.2,121.35,17.62],[314.4,128,17.82],
  [321,134.6,18.18],[330,137,18.55],[339,134.6,18.85],[345.6,128,19.18],[347.8,121.35,19.48],[348,119,19.55],
  [348,102,19.7],[348,78,20.28],[348,54,20.8],[348,44,21.18],
  [348,42,21.27],[350,39,21.38],[354,36,21.5],[358,34,21.57],[362,34,21.6],
];
const seg=mountainRoad.slice(1).map((b,i)=>{
  const a=mountainRoad[i],dx=b[0]-a[0],dy=b[1]-a[1],q=dx*dx+dy*dy||1;
  return [a[0],a[1],a[2],dx,dy,b[2]-a[2],q];
});
const edge=4.5,fade=18;
const pads=[
  [276,82,12,14,9.3],[323,60,14,12,15.2],
  [326,102,15,14,16.9],[330,149,12,16,18.55],[360,102,14,12,19.7],[360,54,14,12,20.8],[362,34,14,11,21.6],
];
let metricDistance=Infinity,metricRoad=0,metricBlend=0;

// Each distance changes by at most half a diagonal from the cell centre.
// Keep every potential winner in spine order, including ties. Build just
// once for the mountain part of the 378 × 176 map. Outside it, scan all.
const cell=8,west=216,columns=21,rows=23;
const roadCells=Array.from({length:columns*rows},(_,index)=>{
  const x=west+(index%columns+.5)*cell,y=(Math.floor(index/columns)+.5)*cell;
  const distances=seg.map(([ax,ay,,dx,dy,,q])=>{
    const t=clamp(((x-ax)*dx+(y-ay)*dy)/q);
    return hypot(x-(ax+dx*t),y-(ay+dy*t));
  });
  const limit=min(...distances)+cell*Math.SQRT2+1e-9;
  return seg.filter((_,i)=>distances[i]<=limit);
});

function measureRoad(x:number,y:number){
  const i=Math.floor((x-west)/cell),j=Math.floor(y/cell);
  const candidates=i>=0&&i<columns&&j>=0&&j<rows?roadCells[j*columns+i]:seg;
  let nearest=Infinity,road=0;
  for(const [ax,ay,az,dx,dy,dz,q] of candidates){
    const t=clamp(((x-ax)*dx+(y-ay)*dy)/q),px=ax+dx*t,py=ay+dy*t;
    const d=hypot(x-px,y-py);
    if(d<nearest){nearest=d;road=az+dz*t;}
  }
  metricDistance=nearest;metricRoad=road;metricBlend=1-smooth((nearest-edge)/(fade-edge));
}

// First southbound straight. The eastern/left wheel track has real terrain
// ripples, while the western/right wheel track is a little smoother.
export function roadBump(x:number,y:number){
  const along=smooth((y-84)/4)*(1-smooth((y-107)/4));
  const left=smooth((x-238.5)/5.9),centre=smooth((x-236.5)/2.2)*(1-smooth((x-244.4)/2.2));
  return along*centre*left*(.28*sin((y-85)*PI/3.1)+.075*sin((y-85)*PI*.82));
}

export function elevation(x:number,y:number){
  if(x<=218)return 0;
  measureRoad(x,y);
  const distance=metricDistance,road=metricRoad,blend=metricBlend;
  // A low, continuous mountain blanket takes over gradually away from the
  // road. The closest section supplies the driving surface.
  const grain=1.05*sin(x*.105+y*.077)+.58*cos(y*.151-x*.041)+.34*sin((x+y)*.19);
  const blanket=1.35+.019*(x-218)+.018*(y-72)+grain;
  const bowl=(1-blend)*(1-smooth((distance-11)/27))*(1.7+.6*sin(y*.11-x*.06));
  let h=blanket*(1-blend)+road*blend+bowl+roadBump(x,y)*blend;
  // Flat foundations include a little forecourt on both sides of every door.
  for(const [px,py,rx,ry,z] of pads){
    const d=max(abs(x-px)/rx,abs(y-py)/ry);
    const hold=1-smooth((d-1)/.55);
    h+=(z-h)*hold;
  }
  // Blend from the flat forest floor at the map seam. F is part of that
  // transition, so its rounded elevation remains zero.
  return h*smooth((x-218)/12);
}

export function slope(x:number,y:number){
  const d=.5;
  return hypot(elevation(x+d,y)-elevation(x-d,y),elevation(x,y+d)-elevation(x,y-d))/(2*d);
}

// Curvature and bump are available to the vehicle suspension and cargo code.
// Curvature is an unsigned local second derivative in m/m².
export function roadRoughness(x:number,y:number){
  const d=.45;measureRoad(x,y);const distance=metricDistance,h=elevation(x,y);
  const xx=abs(elevation(x+d,y)-2*h+elevation(x-d,y))/(d*d);
  const yy=abs(elevation(x,y+d)-2*h+elevation(x,y-d))/(d*d);
  return {bump:roadBump(x,y),curvature:xx+yy,slope:slope(x,y),distance};
}
