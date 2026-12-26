export const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export const d2=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export const near=(a,b,r)=>d2(a,b)<=r;
