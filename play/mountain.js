// World metres, shared by the road surface, vehicles and camera. See also
// scene/src/mountain.py for the matching Blender export.
const {min,max,abs,sin,cos}=Math;
function ramp(a,b,x){
  const t=max(0,min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
}
const flatten=(y,c)=>c+(y-c)*ramp(8,24,abs(y-c));
function blend(x,bend){
  return ramp(12,48,x)*(1-bend)+ramp(-8,68,x)*bend;
}
const pads=[
  [320,96,13,35],[397,68,14,48],[397,148,14,54.8],
  [410,221,11,60.2],[457,144,14,66],[457,61,14,73.47],
];
export function elevation(x,y){
  if(x<=220)return 0;
  const a=4+.128*(max(76,min(y,184))-96);
  const b=35+.12*(96-flatten(max(54,min(y,180)),96));
  const c=48+.085*(flatten(flatten(max(54,min(y,180)),68),148)-68);
  const d=66+.09*(144-flatten(flatten(max(61,min(y,180)),61),144));
  const turn=ramp(173,205,y);
  let h=a*ramp(220,256,x)+(b-a)*blend(x-260,ramp(137,169,y))
    +(c-b)*blend(x-320,1-ramp(27,60,y))+(d-c)*blend(x-380,turn);
  for(const p of pads){
    const dist=max(abs(x-p[0]),abs(y-p[1]));
    if(dist<p[2]+10)h+=(p[3]-h)*(1-ramp(p[2],p[2]+10,dist));
  }
  const ridge=17+7*sin(y*.084+x*.07)+4*cos(y*.17);
  return h+ridge*ramp(470,512,x)+ramp(211,238,y)*(1-ramp(325,364,x))*10*ramp(220,260,x);
}
export function slope(x,y){
  if(x<220)return 0;
  return Math.hypot(elevation(x+.5,y)-elevation(x-.5,y),elevation(x,y+.5)-elevation(x,y-.5));
}
