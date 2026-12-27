export type Hsv={h:number;s:number;v:number};

// Hue runs clockwise from red at three o'clock. Keep HSV while dragging so
// dimming to black and back doesn't lose the selected hue or saturation.
export function readColor(hex:string){
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const max=Math.max(r,g,b),range=max-Math.min(r,g,b);
  const sector=!range?0:max===r?(g-b)/range:max===g?2+(b-r)/range:4+(r-g)/range;
  return {h:(sector*60+360)%360,s:max?range/max:0,v:max/255};
}

export function colorHex({h,s,v}:Hsv){
  function channel(offset:number){
    const k=(offset+h/60)%6;
    const level=v*(1-s*Math.max(0,Math.min(k,4-k,1)));
    return Math.round(level*255).toString(16).padStart(2,'0');
  }
  return '#'+channel(5)+channel(3)+channel(1);
}

// The artwork and hit targets use the same inset, in lower-screen pixels.
export const inset=22;

export function wheelPoint(x:number,y:number,size:number){
  const radius=size/2-inset;
  const h=(Math.atan2(y,x)*180/Math.PI+360)%360;
  const s=Math.min(1,Math.hypot(x,y)/radius);
  return {h,s:s<.025?0:s};
}

export function brightnessAt(y:number,height:number){
  return Math.min(1,Math.max(0,.5-y/(height-2*inset)));
}
