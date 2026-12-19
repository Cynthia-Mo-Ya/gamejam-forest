// Use map coordinates here so walking, the camera and rendered water agree.
export const waterLevel=-.7;
export const smooth=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
const straight=[[131,-6],[131,134]];

export function riverX(layout,y){
  const banks=layout.river_axis??straight;
  for(let i=1;i<banks.length;i++){
    const [x0,y0]=banks[i-1],[x1,y1]=banks[i];
    if(y<=y1)return x0+(x1-x0)*(y-y0)/(y1-y0);
  }
  return banks.at(-1)[0];
}

export function riverBed(d,y){
  const ford=smooth((y-93)/4)*smooth((109-y)/4);
  return -(1-smooth((d-5.4)/2.6))*(1.56-ford*.74);
}

export function onBridge(x,y){
  return (Math.abs(y-51)<3.5&&Math.abs(x-134)<=9)||
         (Math.abs(y-72)<1.8&&Math.abs(x-128)<=9);
}

export function waterDepth(layout,x,y){
  const d=Math.abs(x-riverX(layout,y));
  return d>=7.2||onBridge(x,y)?0:Math.max(0,waterLevel-riverBed(d,y));
}

export const entrances={cabin:'H',tools:'L',pets:'Y',denim:'I',garage:'V',prize:'Z'};
export function rooms(layout){
  return Object.entries(layout.buildings_minxy_maxxy??{}).map(([key,bounds])=>{
    const id=entrances[key],door=layout.nodes[id];
    const [x0,y0,x1,y1]=bounds;
    const across=door.x===x0||door.x===x1;
    const h=key==='cabin'?.29:.328;
    const contains=(x,y,margin=0)=>x>x0+margin&&x<x1-margin&&y>y0+margin&&y<y1-margin;
    const floor=(x,y)=>{
      if(contains(x,y))return h;
      const dx=Math.abs(x-door.x),dy=Math.abs(y-door.y);
      if((across?dy:dx)>1.24||(across?dx:dy)>1.1)return 0;
      return .065+(h-.065)*smooth(1-(across?dx:dy)/1.1);
    };
    return {id,door,contains,floor};
  });
}

const {sin,cos,exp,hypot}=Math;
const floors=new WeakMap();
const active=(t,l,h,f)=>smooth((t-l)/f)*smooth((h-t)/f);
export function surface(layout,x,y) {
  if(onBridge(x,y))return .13;
  const d=Math.abs(x-riverX(layout,y));
  if(d<8.5)return riverBed(d,y)+.055;
  if((x>11&&x<29&&y>87&&y<103)||(x>148&&x<188&&y>44&&y<101)){
    if(!floors.has(layout))floors.set(layout,rooms(layout));
    for(const room of floors.get(layout)){
      const floor=room.floor(x,y);
      if(floor)return floor;
    }
  }
  if(x>142&&x<190&&y>21&&y<114)return .08;
  let h=1.28+.76*sin(x*.102+y*.085)+.5*cos(y*.178-x*.047);
  h+=3.95*exp(-(((x-32)/23)**2+((y-25)/17)**2))+2.2*exp(-(((x-69)/36)**2+((y-15)/12)**2));
  h*=.18+.82*smooth((hypot(x-84,y-70)-9)/10);
  const z=h*active(x,1,124,19)*active(y,0,82,12)*smooth((d-8)/7);
  const dy=y-(x<65?100:x<77?100-(x-65)/6:x<90?98+(x-77)*3/13:101);
  const hill=3.1*exp(-(((x-76)/6.4)**2))+.16*exp(-(((x-83)/4)**2))*sin((x-76)*2.1);
  const slope=active(x,54,96,9)*hill*(.27+.73*smooth((3.9-dy)/7.8))+active(x,111,117,3)*1.05*smooth((2.25-dy)/4.5);
  return z+slope*active(dy,-12,13,7)+.055;
}

// Share the same road edges between ground materials and footsteps.
export function distances(layout){
  const roads=[];
  const add=([x,y],[u,v],w)=>{
    const a=u-x,b=v-y;
    roads.push([x,y,a,b,1/(a*a+b*b),w]);
  };
  Object.values(layout.edges).forEach(e=>e.path.slice(1).forEach((p,i)=>add(e.path[i],p,e.width/2)));
  for(const key of 'VILYZ'){
    const {x,y}=layout.nodes[key];add([154,72],[x,y],2.15);
  }
  return (x,y)=>{
    let d=1e4, center=1e4;
    for(const [a,b,dx,dy,t,r] of roads){
      const u=x-a,v=y-b,l=Math.max(0,Math.min(1,(u*dx+v*dy)*t));
      const dist=Math.sqrt((u-dx*l)**2+(v-dy*l)**2);
      if(dist-r<d){d=dist-r;center=dist}
    }
    return [d,center];
  };
}
