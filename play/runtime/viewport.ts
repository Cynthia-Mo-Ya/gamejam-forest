// Match the HUD's coarse-pointer media query everywhere, including the
// worker inputs, the cover and the opening. Geometry tests also run in Node.
export function touchScreen(win:Pick<Window,'matchMedia'>=globalThis){
  return !!win.matchMedia?.('(pointer:coarse)').matches;
}

// Work in CSS pixels until the drawing buffer is sized. The menu has its
// own supersampling floor and ceiling, but shares the phone's pixel budget.
export function renderScale(width:number,height:number,dpr:number,mobile:boolean,pixels:number,cover=false){
  const budget=cover?Math.min(3100000,pixels):pixels;
  const density=cover?Math.max(1.36,dpr):dpr;
  return Math.min(mobile?1.45:2,density,Math.sqrt(budget/(width*height)));
}
